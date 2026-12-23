// Voice typing writes the open project's own names: "agent brain.ts" becomes agentbrain.ts, "source slash main slash dev
// words dot ts" src/main/devwords.ts and "Nano ID" nanoid. A file is known by its ending, which has to be said. A package
// needs the same letters, or a capital on every part ("Choki Dar" for chokidar): that is how the model writes a name it
// doesn't know, and plain words sound like packages too ("just" and jest).
import { DIGITS, WORDS } from './devwords';

// How much of a name has to sound the same. Set by measuring spoken names, and 46,000 words of ordinary speech against the
// names of 40 projects: about one word in 60,000 is changed that shouldn't be.
const FILE = 0.86, PACKAGE = 0.9, FOLDER = 0.6;
const SHORTEST = 2.5; // in consonants, a vowel is a third of one: "ui" and "api" sound like too many words

const KNOWN = new Set(Object.keys(WORDS).map(w => w.toLowerCase())); // put right before: CLAUDE.md is no cloud.md

/* ----- How a name sounds ----- */

// Letters that are read alike become the same one, and every run of vowels an A or an E: "Tao Ri" and tauri are both "tArE".
const SPELLED: [RegExp, string][] = [
  [/[^a-z0-9]/g, ''], [/ph/g, 'f'], [/wh/g, 'w'], [/^[kg]n/, 'n'], [/sch/g, 'sk'], [/ch(?=[rl])|ck/g, 'k'], [/tch|ch|sh/g, '$'], [/th/g, 't'], [/qu/g, 'kw'], [/x/g, 'ks'],
  [/c(?=[eiy])/g, 's'], [/[cq]/g, 'k'], [/g(?=[eiy])/g, 'j'], [/z/g, 's'], [/(?<=[a-z]{2}[^aeiouy])e$/, ''],
  [/(?<![aeiouyw])[aouw][aeiouyw]*/g, 'A'], [/[eiy][aeiouyw]*/g, 'E'], [/(\D)\1+/g, '$1'],
];
const LIKE = ['bp', 'dt', 'gk', 'vf', 'mn', 'k$', 'j$', 's$', 'jg', 'lr'];
const vowel = (c: string): boolean => c === 'A' || c === 'E' || c === 'h';
const extra = (c: string): number => (vowel(c) ? 0.6 : 1.5);
const swap = (a: string, b: string): number => (a === b ? 0 : vowel(a) && vowel(b) ? 0.25 : LIKE.some(p => p.includes(a) && p.includes(b)) ? 0.5 : extra(a) + extra(b));

interface Sound { s: string; size: number }
function sound(name: string): Sound {
  const s = SPELLED.reduce((t, [from, to]) => t.replace(from, to), name.toLowerCase());
  return { s, size: [...s].reduce((n, c) => n + (vowel(c) ? 0.3 : 1), 0) };
}
// How much of two names sounds the same (an edit distance), 0 when that is less than the share `least`.
function alike(a: Sound, b: Sound, least: number): number {
  const all = Math.max(a.size, b.size), far = (1 - least) * all;
  if (Math.abs(a.size - b.size) > far) return 0;
  let row = [0];
  for (const c of b.s) row.push(row[row.length - 1] + extra(c));
  for (const c of a.s) {
    const next = [row[0] + extra(c)];
    for (let j = 0; j < b.s.length; j++) next.push(Math.min(row[j + 1] + extra(c), next[j] + extra(b.s[j]), row[j] + swap(c, b.s[j])));
    if (Math.min(...next) > far) return 0;
    row = next;
  }
  return row[b.s.length] > far ? 0 : all - row[b.s.length];
}

/* ----- The names in what was said ----- */

const letters = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const pieces = (s: string): number => s.split(/[-_/. ]+/).length;
const MARK = /^(?:underscore|dash|hyphen|dot)$/; // said for _ - and .
const ENDINGS = new Map([['css', 'scss'], ['view', 'vue'], ['tas', 'ts']]); // heard for the other one

/** `files` are paths from the project's folder, with slashes. What comes back puts a text's names right. */
export function projectNames(files: string[], packages: string[]): (text: string) => string {
  const endings = new Map<string, Map<string, { files: string[]; sound?: Sound }>>(); // ending → the letters before it → files
  for (const f of files) {
    const [, name = '', ending = ''] = /([^/]+)\.([^./]+)$/.exec(f) ?? [], k = letters(name), e = ending.toLowerCase();
    if (!k) continue;
    const named = endings.get(e) ?? new Map<string, { files: string[] }>(), same = named.get(k);
    if (same) same.files.push(f); else named.set(k, { files: [f] });
    endings.set(e, named);
  }
  // "@scope/name" is mostly said without the scope.
  const packs = [...new Set(packages.flatMap(p => [p, p.slice(p.lastIndexOf('/') + 1)]))].filter(p => letters(p).length > 3)
    .map(name => ({ name, letters: letters(name), sound: sound(name), pieces: pieces(name.replace(/^@/, '')) }));

  return text => {
    const words = [...text.matchAll(/[\p{L}\p{N}]+(?:['’]\p{L}+)?/gu)].map(m => ({ text: m[0], low: m[0].toLowerCase(), at: m.index, end: m.index + m[0].length }));
    const said = words.map(w => (w.low === 'slash' || MARK.test(w.low) ? '' : DIGITS.includes(w.low) ? `${DIGITS.indexOf(w.low)}` : w.text));
    const gap = (i: number) => text.slice(words[i].end, words[i + 1].at); // between word i and the next one
    const joined = (i: number) => /^(?: ?[-_/.\\]+| [-_/.\\]* ?)$/.test(gap(i)) || (gap(i) === '. ' && words[i].text.length === 1);
    const found: { at: number; end: number; to: string; value: number }[] = [];

    /* Files, from the ending back */
    for (let e = 1; e < words.length; e++) {
      const { low } = words[e], dot = words[e - 1].low === 'dot' && gap(e - 1) === ' ', last = e - (dot ? 2 : 1);
      const named = [low, ENDINGS.get(low) ?? ''].flatMap(x => endings.get(x) ?? []);
      if (!named.length || last < 0 || !(dot || /^ ?\.$/.test(gap(e - 1)))) continue;
      // In "dictate.test.js" the name goes on to the last ending.
      if (words[e + 1] && (gap(e) === '.' || (words[e + 1].low === 'dot' && words[e + 2] && endings.has(words[e + 2].low)))) continue;
      let best = { files: [] as string[], from: 0, value: 0 };
      for (let i = last, heard = ''; i >= 0 && last - i < 14 && (i === last || joined(i)); i--) {
        heard = said[i] + heard;
        if (!said[i]) continue;
        // Not from the middle of a name: "referral underscore test dot py" is no test.py. It can be _test.py.
        const inside = i > 0 && joined(i - 1) && (/[-_.]$/.test(gap(i - 1)) || MARK.test(words[i - 1].low)), k = letters(heard), h = sound(heard);
        for (const m of named) for (const [name, one] of m) {
          one.sound ??= sound(name);
          const fit = inside ? one.files.filter(f => /(?:^|\/)[_.][^/]*$/.test(f)) : one.files;
          const value = !fit.length ? 0 : k === name ? h.size + 2 : last - i < 7 && one.sound.size >= SHORTEST ? alike(h, one.sound, FILE) : 0;
          if (value > best.value) best = { files: fit, from: i, value };
        }
      }
      if (!best.value) continue;
      // The folders said before it, which also tell files of the same name apart.
      let to = '', at = 0;
      for (const f of best.files) {
        const folders = f.split('/'); let from = best.from, path = folders.pop()!;
        const marks = () => { while (/^[_.]/.test(path) && from && /^(?:underscore|dot)$/.test(words[from - 1].low)) from--; };
        for (marks(); from && folders.length; marks()) {
          const folder = folders[folders.length - 1], want = sound(folder === 'src' ? 'source' : folder); let i = from - 1, start = -1, most = 0;
          if (words[i].low === 'slash') i--; else if (!/[/\\]/.test(gap(i))) break;
          for (let heard = ''; i >= 0 && from - i < 10 && words[i].low !== 'slash'; i--) {
            heard = said[i] + heard;
            const value = !said[i] ? 0 : letters(heard) === letters(folder) ? 99 : alike(sound(heard), want, FOLDER);
            if (value > most) { most = value; start = i; }
            if (i && /[/\\]/.test(gap(i - 1))) break;
          }
          if (start < 0) break;
          from = start; path = `${folders.pop()}/${path}`;
        }
        if (!to || from < at || (from === at && text.slice(0, words[e].end).endsWith(path))) { to = path; at = from; }
      }
      const start = /^[_.]/.test(to) ? /[_.]*$/.exec(text.slice(0, words[at].at))!.index : words[at].at;
      found.push({ at: start, end: words[e].end, to, value: best.value + 100 });
    }

    /* Packages */
    const starts = (i: number) => !i || /[.?!:]\s+$|\n/.test(gap(i - 1)), capital = /\p{Lu}/u; // the capital that starts a sentence means nothing
    const named = words.map((w, i) => /\d/.test(w.text) || (capital.test(starts(i) ? w.text.slice(1) : w.text) && !/^I(?:['’]|$)/.test(w.text)));
    for (let i = 0; i < words.length; i++) for (let j = i, heard = '', all = true, some = false; j < words.length && said[j] && j < i + 5 && (j === i || joined(j - 1)); j++) {
      const own = words[j].text.replace(/['’]s$/, ''), at = words[i].at, end = words[j].at + own.length, was = text.slice(at, end);
      heard += own; some ||= named[j]; all &&= named[j] || (starts(j) && capital.test(own[0]));
      const k = letters(heard), h = sound(heard);
      for (const p of packs) {
        if (k === p.letters) {
          // Only a name in too many pieces is wrong: "Nano ID" is, "Electron Builder" and "DevTools" are fine as they are.
          const broken = pieces(was) > p.pieces;
          if (!broken || some || h.size > 4) found.push({ at, end, to: broken ? p.name : was, value: h.size + 2 });
        } else if (all && some && p.sound.size >= SHORTEST && p.pieces <= j - i + 1) {
          const value = alike(h, p.sound, PACKAGE);
          if (value) found.push({ at, end, to: p.name, value });
        }
      }
    }

    // What explains the most of what was said comes first.
    const taken: typeof found = [];
    for (const f of found.sort((a, b) => b.value - a.value)) if (!taken.some(t => t.at < f.end && t.end > f.at)) taken.push(f);
    for (const f of taken.sort((a, b) => b.at - a.at)) if (!KNOWN.has(text.slice(f.at, f.end).toLowerCase())) text = text.slice(0, f.at) + f.to + text.slice(f.end);
    return text;
  };
}

/* ----- The packages a project asks for ----- */

export const PACKAGE_FILE = /(?:^|\/)(?:package\.json|composer\.json|requirements\.txt|pyproject\.toml|Cargo\.toml|go\.mod|Gemfile|pubspec\.yaml)$/;
/** The packages one of those files names. Throws when it is JSON and broken. */
export function packagesIn(file: string, text: string): string[] {
  if (file.endsWith('.json')) {
    const j = JSON.parse(text) as Record<string, Record<string, string> | undefined>;
    return Object.keys({ ...j.dependencies, ...j.devDependencies, ...j.peerDependencies, ...j.optionalDependencies, ...j.require, ...j['require-dev'] }).filter(p => !p.startsWith('@types/'));
  }
  const names = (part: string, line: RegExp) => [...part.matchAll(line)].map(m => m[1]);
  if (file.endsWith('go.mod')) return names(text, /^(?:require )?[ \t]*(\S+) v\S+[ \t]*$/gm).map(p => p.replace(/\/v\d+$/, '')); // "// indirect" ones have more on the line
  if (file.endsWith('Gemfile')) return names(text, /^[ \t]*gem ["']([\w-]+)/gm);
  if (file.endsWith('.txt')) return names(text, /^([A-Za-z][\w-]*)/gm);
  // Only the parts about dependencies: "[dev-dependencies]", "dependencies = [" and "dependencies:".
  return text.split(/^(?=\[|[\w-]+:|[\w-]+ *= *\[)/m).filter(p => /^\S*dependencies\W/.test(p)).flatMap(p => names(p.slice(p.indexOf('\n')), /^(?:[ \t]*["']| {2})?([A-Za-z][\w-]*)/gm));
}
