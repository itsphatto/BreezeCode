// Pure text logic for AI code suggestions (aicomplete.ts): what to send the agent around the caret, and the code to
// show from what it answers. No DOM, no globals from other files.

const AI_BEFORE = 6000;   // characters of the file sent before the caret
const AI_AFTER = 2000;    // and after it
const AI_MAX_LINES = 16;  // a longer answer is cut to this many lines
const AI_CURSOR = '<CURSOR>';

// The code around `pos`, cut at whole lines so the model never sees half a line at either edge.
function aiCompleteContext(text: string, pos: number): { before: string; after: string } {
  let from = Math.max(0, pos - AI_BEFORE);
  if (from > 0) { const nl = text.indexOf('\n', from); from = nl < 0 || nl >= pos ? from : nl + 1; }
  let to = Math.min(text.length, pos + AI_AFTER);
  if (to < text.length) { const nl = text.lastIndexOf('\n', to); to = nl > pos ? nl : to; }
  return { before: text.slice(from, pos), after: text.slice(pos, to) };
}

function aiCompletePrompt(o: { path: string; lang: string; before: string; after: string }): string {
  const note = aiCursorNote(aiLangKind(o.path), o.before, o.after);
  return [
    'You are a code completion engine, like GitHub Copilot inline suggestions in VS Code.',
    `Complete the code at ${AI_CURSOR} in the file below. Do not use any tools.`,
    'Reply with ONLY the text to insert at the cursor: no explanation, no markdown, no code fences, and do not repeat any code that is already before or after the cursor.',
    'Keep the file\'s indentation and style, and make the line valid code for its language. Prefer finishing the current line or statement; a few lines are fine when a block is clearly being started.',
    'Never reply with prose about the task: when unsure, give your best guess from the file.',
    ...(note ? [note] : []),
    '',
    `File: ${o.path}${o.lang ? ` (${o.lang})` : ''}`,
    '<code>',
    `${o.before}${AI_CURSOR}${o.after}`,
    '</code>',
  ].join('\n');
}

/* ----- Syntax around the caret ----- */
// The file's kind, from its extension (rs, py, ts…): which comments, quotes and string forms it has.
function aiLangKind(path: string): string {
  const m = /\.([A-Za-z0-9]+)$/.exec(path);
  return m ? m[1].toLowerCase() : '';
}
const AI_HASH_COMMENTS = new Set(['py', 'pyw', 'rb', 'sh', 'bash', 'zsh', 'ps1', 'r', 'pl', 'pm', 'toml', 'yaml', 'yml', 'ex', 'exs', 'nim', 'cr', 'jl', 'coffee', 'mk', 'dockerfile']);
const AI_TEMPLATE_STRINGS = new Set(['js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx', 'vue', 'svelte']);
const AI_PAIRS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

interface AiScan { quote: string | null; comment: boolean; stack: string[]; errors: number }
// Walks code the way the language reads it: strings (with escapes), comments, and ( [ { against ) ] }. `errors`
// counts closers with nothing to close, strings cut off by a line end, and a `;` right before a `)` or `]` outside a
// for loop's header; `stack` is what is still open at the end ('${' for code inside a string: JavaScript's `${…}`,
// Python's f"{…}", where a lone } in the string's text is an error).
// Rust's lifetimes ('a) are not strings, so in Rust a ' opens one only as a char literal ('x', '\n').
function aiScan(code: string, kind: string): AiScan {
  const s: AiScan = { quote: null, comment: false, stack: [], errors: 0 };
  const hash = AI_HASH_COMMENTS.has(kind), template = AI_TEMPLATE_STRINGS.has(kind), forLoop = /\bfor\s*\(/.test(code);
  let fmt = false; // the open string is a Python f-string
  const back: { quote: string; fmt: boolean }[] = []; // the string to go back to at each '${' on the stack
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (s.comment) { if (c === '\n') s.comment = false; continue; }
    if (s.quote) {
      if (c === '\\') { i++; continue; }
      if (c === s.quote) { s.quote = null; fmt = false; continue; }
      const open = s.quote === '`' && c === '$' && code[i + 1] === '{' ? 2 : fmt && c === '{' ? (code[i + 1] === '{' ? -1 : 1) : 0;
      if (open > 0) { back.push({ quote: s.quote, fmt }); s.stack.push('${'); s.quote = null; fmt = false; i += open - 1; continue; }
      if (open < 0) { i++; continue; } // {{ is a brace in an f-string's text
      if (fmt && c === '}') { if (code[i + 1] === '}') i++; else s.errors++; continue; }
      if (c === '\n' && s.quote !== '`' && kind !== 'py') { s.errors++; s.quote = null; fmt = false; } // a string can't run on (py: triple quotes)
      continue;
    }
    if (c === '/' && code[i + 1] === '/' && !hash) { s.comment = true; continue; }
    if (c === '#' && hash) { s.comment = true; continue; }
    const quote = c === '"' || (c === '`' && (template || kind === 'go' || kind === 'md')) || (c === "'" && kind !== 'rs');
    if (quote) { s.quote = c; fmt = kind === 'py' && /(?:^|[^\w])[rRbB]?[fF][rR]?$/.test(code.slice(Math.max(0, i - 3), i)); continue; }
    if (c === "'") { const lit = /^'(?:\\.[^']*|[^'\\])'/.exec(code.slice(i)); if (lit) i += lit[0].length - 1; continue; } // Rust
    if (c === ';' && !forLoop && /^\s*[)\]]/.test(code.slice(i + 1))) s.errors++;
    if (c === '(' || c === '[' || c === '{') s.stack.push(c);
    else if (c === '}' && s.stack.at(-1) === '${') { s.stack.pop(); const b = back.pop()!; s.quote = b.quote; fmt = b.fmt; }
    else if (c === ')' || c === ']' || c === '}') { if (s.stack.at(-1) === AI_PAIRS[c]) s.stack.pop(); else s.errors++; }
  }
  return s;
}
// How far from valid a stretch of code is: broken pairs and strings count most, brackets left open count once (a line
// may open a block, so only comparing two versions of the same line says anything).
function aiBadness(code: string, kind: string): number {
  const s = aiScan(code, kind);
  return s.errors * 2 + (s.quote ? 2 : 0) + s.stack.length;
}
// A line for the prompt about where the caret is, when it matters: in a string, in a comment, or before closers.
function aiCursorNote(kind: string, before: string, after: string): string {
  const line = before.slice(before.lastIndexOf('\n') + 1);
  const s = aiScan(line, kind);
  if (s.comment) return 'The cursor is inside a comment: continue the comment in plain words.';
  if (s.quote) {
    const what = s.quote === '`' ? 'template string' : s.quote === '"' ? 'double-quoted string' : 'single-quoted string';
    const interp = s.quote !== '`' && AI_TEMPLATE_STRINGS.has(kind) ? ' In JavaScript and TypeScript, ${…} does not work in it: join values with + instead.' : '';
    return `The cursor is inside a ${what}: reply with the rest of the string's text.${interp}`;
  }
  const rest = after.slice(0, (after.indexOf('\n') + 1 || after.length + 1) - 1);
  if (rest.trim()) return `The line goes on after the cursor with \`${rest.trim()}\`. If the statement needs more after those characters (such as a semicolon), reply with them too, then the rest.`;
  return '';
}

/* ----- From a reply to a suggestion ----- */
// A reply that talks about the task instead of being code ("I can't tell what goes here…"). Not judged inside a
// string or a comment, where words are what belongs.
function aiLooksLikeProse(text: string): boolean {
  const first = text.trim().split('\n')[0];
  // A bare sentence where code goes (`Hello, World!` without its quotes).
  if (!text.includes('\n') && /^[A-Z][^()[\]{}=;:<>"'`]* [^()[\]{}=;:<>"'`]*[.!?]$/.test(first)) return true;
  if (!/^(I|I'm|I am|I'll|Sorry|Unfortunately|Here|Based|Without|It (seems|looks|appears)|There (is|are|isn't)|The (cursor|code|file|completion)|This (is|code|file)|No (completion|code|suggestion)|Nothing|Cannot|Can't)\b/i.test(first)) return false;
  return /\b(can't|cannot|unable|not sure|unclear|leaving|infer|enough context|no (obvious|clear)|completion|cursor|would|should)\b/i.test(text) && /[a-z]{2,} [a-z]{2,} [a-z]{2,}/i.test(first);
}
// How the inserted text joins what is left of the line after the caret (`tail`: closers such as `)` or `")`), picked
// by which leaves the brackets and strings in the best shape: kept after it, replacing it (the reply wrote the
// closers itself, maybe with a `;` after), or with the reply's last characters dropped where they repeat the start of
// the tail (`Hello"` before `")`). Ties keep the tail: it is the user's text.
// `skip`: how many characters of the tail the suggestion replaces (0: none, tail.length: all of it).
function aiJoinTail(linePrefix: string, insert: string, tail: string, kind: string): { text: string; skip: number } {
  if (!tail.trim()) return { text: insert, skip: 0 };
  const lead = tail.length - tail.trimStart().length, t = tail.trimStart();
  // In order of preference when they leave the line equally valid: the user's tail is kept unless the reply wrote it.
  const options: { text: string; skip: number }[] = [];
  // `"Listening on " + port + "` before `");`: the empty string it reopens goes, and so does the tail's quote.
  const reopen = /\s*\+\s*(["'])$/.exec(insert);
  if (reopen && t.startsWith(reopen[1])) options.push({ text: insert.slice(0, reopen.index), skip: lead + 1 });
  for (let k = Math.min(insert.length, t.length); k > 0; k--) {
    if (insert.endsWith(t.slice(0, k))) { // the reply ends with the start of the tail (`Hello"` before `")`)
      const cut = insert.slice(0, insert.length - k);
      if (cut.trim()) options.push({ text: cut, skip: 0 });
      break;
    }
  }
  options.push({ text: insert, skip: 0 });
  // Replacing the tail's first k characters: the reply wrote those itself, maybe with more after (`" + port` before `");`).
  for (let k = 1; k <= t.length; k++) options.push({ text: insert, skip: lead + k });
  // A `;` the reply put before the closers (`age;` before `)`) goes after them.
  if (/;\s*$/.test(insert) && !t.includes(';')) options.push({ text: `${insert.replace(/;\s*$/, '')}${t.trimEnd()};`, skip: tail.length });
  let best = options[0], bestScore = Infinity;
  for (const o of options) {
    const sc = aiBadness(linePrefix + o.text + tail.slice(o.skip), kind);
    if (sc < bestScore) { best = o; bestScore = sc; }
  }
  return best;
}
// The model sometimes starts its reply with the last few characters before the caret again (`vec![` after `vec![`).
// That start goes, when it is at least three characters long and begins at a word or symbol boundary.
function aiDropEcho(linePrefix: string, insert: string): string {
  for (let k = Math.min(linePrefix.length, insert.length, 40); k >= 3; k--) {
    const end = linePrefix.slice(linePrefix.length - k);
    if (!end.trim() || !insert.startsWith(end)) continue;
    const before = linePrefix[linePrefix.length - k - 1];
    if (before === undefined || !/[\w$]/.test(before) || !/[\w$]/.test(end[0])) return insert.slice(k);
  }
  return insert;
}
// The suggestion for the caret at `pos` from an agent's reply: what to insert there and up to where it replaces
// (the closers after the caret, when the reply wrote them again). Null when there is nothing worth showing.
function aiSuggestion(text: string, pos: number, reply: string, kind: string): { text: string; end: number } | null {
  const ls = text.lastIndexOf('\n', pos - 1) + 1;
  const nl = text.indexOf('\n', pos), le = nl < 0 ? text.length : nl;
  const linePrefix = text.slice(ls, pos), rest = text.slice(pos, le);
  const after = text.slice(pos, pos + AI_AFTER);
  const inWords = (() => { const s = aiScan(linePrefix, kind); return !!s.quote || s.comment; })();
  let insert = aiCompleteClean(reply, linePrefix, rest.trim() ? after.slice(rest.length) : after);
  if (!insert || (!inWords && aiLooksLikeProse(insert))) return null;
  if (!inWords) insert = aiDropEcho(linePrefix, insert);
  const joined = aiJoinTail(linePrefix, insert, rest.trim() ? rest : '', kind);
  insert = joined.text.replace(/\s+$/, '');
  if (!insert.trim() || (joined.skip && insert.trim() === rest.slice(0, joined.skip).trim())) return null; // nothing, or the tail again
  return { text: insert, end: pos + joined.skip };
}

// The code to insert, from the agent's reply. `linePrefix` is the caret's line up to the caret; `after` is the text
// after the caret. Fences, an echoed line start and lines that repeat what already follows are taken out.
function aiCompleteClean(reply: string, linePrefix: string, after: string): string {
  let s = String(reply ?? '').replace(/\r\n?/g, '\n');
  const fence = /```[\w+#.-]*[^\S\n]*\n([\s\S]*?)(?:\n```|$)/.exec(s);
  if (fence) s = fence[1];
  s = s.replace(/^<code>\n?/, '').replace(/\n?<\/code>\s*$/, '').split(AI_CURSOR).join('');
  if (!s.trim()) return '';
  // The model often writes the whole line again; only the part after the caret is new.
  const typed = linePrefix.trimStart();
  if (typed) {
    const lead = s.length - s.trimStart().length;
    if (s.slice(lead).startsWith(typed)) s = s.slice(lead + typed.length);
  } else if (linePrefix && s.startsWith(linePrefix)) s = s.slice(linePrefix.length); // the indentation the caret already sits after
  let lines = s.split('\n');
  // Lines at the end that are the same as the next lines already in the file (a closing brace, say) are dropped.
  const next = after.split('\n').map(l => l.trim()).filter(Boolean);
  for (let k = 0; lines.length > 1 && k < next.length && lines[lines.length - 1].trim() === next[k]; k++) lines.pop();
  while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop();
  lines = lines.slice(0, AI_MAX_LINES);
  const out = lines.join('\n').replace(/\s+$/, '');
  // Nothing but whitespace, or text the caret is already sitting in front of: no suggestion.
  if (!out.trim() || (after.trimStart() && after.trimStart().startsWith(out.trim()))) return '';
  return out;
}

// The text offset of an LSP line and character (UTF-16 units, as JavaScript strings count), clamped to the line.
function aiOffsetAt(text: string, line: number, character: number): number {
  let at = 0;
  for (let l = 0; l < line; l++) {
    const nl = text.indexOf('\n', at);
    if (nl < 0) return text.length;
    at = nl + 1;
  }
  const end = text.indexOf('\n', at);
  return Math.min(at + Math.max(0, character), end < 0 ? text.length : end);
}

// Copilot's language server sends text that replaces start..end, usually the whole line the caret is on. As ghost
// text that is the part after the caret: what to insert at `pos`, and up to where it replaces (the line's trailing
// spaces, say). Null when the text doesn't go on from what is already typed.
function aiFromRange(text: string, pos: number, start: number, end: number, insert: string): { text: string; end: number } | null {
  if (start > pos || end < pos) return null;
  const typed = text.slice(start, pos);
  if (!insert.startsWith(typed)) return null;
  let rest = insert.slice(typed.length);
  const tail = text.slice(pos, end);
  if (tail.trim()) {
    if (!rest.endsWith(tail)) return null;
    rest = rest.slice(0, rest.length - tail.length);
    end = pos;
  }
  rest = rest.replace(/\s+$/, '');
  return rest.trim() ? { text: rest, end } : null;
}

// What the ghost shows: the first line, and how many more Tab puts in when there are more.
function aiGhostText(suggestion: string): string {
  const lines = suggestion.split('\n');
  return lines.length > 1 ? `${lines[0]}  … +${lines.length - 1} line${lines.length > 2 ? 's' : ''} (Tab)` : lines[0];
}

/* ----- Typing through a suggestion, and answers seen before ----- */
// The suggestion still showing after the user typed more of it (VS Code's typing through the ghost): `prev` was shown
// in `prevValue` at `prev.pos`; now the text is `value` with the caret at `caret`. Still fits when what was typed since
// is exactly the start of the suggestion. The editor may have closed a bracket or quote it opened (`(` adds `)`): that
// fits too when the suggestion goes on with that closer right after. Null once it no longer fits, or nothing is left.
function aiTypeThrough(prevValue: string, prev: { pos: number; end: number; text: string }, value: string, caret: number): { pos: number; end: number; text: string } | null {
  const typed = value.slice(prev.pos, caret);
  if (!typed || caret <= prev.pos || !prev.text.startsWith(typed) || typed.length >= prev.text.length) return null;
  if (value.slice(0, prev.pos) !== prevValue.slice(0, prev.pos)) return null;
  const rest = prev.text.slice(typed.length), after = value.slice(caret), was = prevValue.slice(prev.pos);
  if (after === was) return { pos: caret, end: caret + (prev.end - prev.pos), text: rest };
  // One closer put in after the caret by the editor, which the suggestion also writes (later on): it replaces it.
  const auto = after.length - was.length === 1 && after.slice(1) === was ? after[0] : '';
  if (auto && /[)\]}"'`]/.test(auto) && rest.includes(auto) && rest !== auto) return { pos: caret, end: caret + 1 + (prev.end - prev.pos), text: rest };
  return null;
}

// Answers kept for the same spot: the same file, the same code up to the caret (its last stretch) and the same line
// after it. Backspacing and typing it again, or undo, then shows the suggestion at once, without asking again.
const AI_CACHE_MAX = 64;
function aiCacheKey(path: string, value: string, pos: number): string {
  const nl = value.indexOf('\n', pos);
  return `${path}\n${pos}\n${value.slice(Math.max(0, pos - 1500), pos)}\u0000${value.slice(pos, nl < 0 ? value.length : nl)}`;
}
class AiCache<T> {
  private map = new Map<string, T>();
  get(key: string): T | undefined {
    const v = this.map.get(key);
    if (v !== undefined) { this.map.delete(key); this.map.set(key, v); } // the newest at the end
    return v;
  }
  set(key: string, v: T): void {
    this.map.delete(key);
    this.map.set(key, v);
    while (this.map.size > AI_CACHE_MAX) this.map.delete(this.map.keys().next().value as string);
  }
  clear(): void { this.map.clear(); }
}
