// Checks for what the page sends the text engine (main.js "doc:" channels). The page is untrusted, so every value is
// checked here before it reaches the engine. Each function returns a clean value or throws Error('Bad request').
const MAX_INT = 2 ** 31 - 1;
const MAX_COUNT = 5000;
const MAX_TEXT = 52428800; // UTF-16 code units (string length): 50 Mi units, which is 100 MiB in memory at 2 bytes each
const MAX_QUERY = 1000;
const MAX_HITS = 20000;
const KINDS = ['type', 'delete', 'paste', 'other'];

const bad = () => new Error('Bad request');
const int = (v: unknown, min: number, max: number): number => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw bad();
  return v;
};

const docId = (v: unknown) => int(v, 1, MAX_INT);
const docLine = (v: unknown) => int(v, 0, MAX_INT);
const docCount = (v: unknown) => int(v, 0, MAX_COUNT);
// Only line and col are copied, so nothing else the page attached travels on.
function docPos(v: unknown): { line: number; col: number } {
  if (!v || typeof v !== 'object') throw bad();
  const p = v as { line?: unknown; col?: unknown };
  return { line: docLine(p.line), col: docLine(p.col) };
}
function docText(v: unknown): string {
  if (typeof v !== 'string' || v.length > MAX_TEXT) throw bad();
  return v;
}
function docQuery(v: unknown): string {
  if (typeof v !== 'string' || v.length < 1 || v.length > MAX_QUERY || /[\r\n]/.test(v)) throw bad();
  return v;
}
function docKind(v: unknown): string {
  if (typeof v !== 'string' || !KINDS.includes(v)) throw bad();
  return v;
}
// How many hits findAll may return: the engine stops at 20,000 whatever it is asked.
const docHitLimit = (v: unknown) => int(v, 1, MAX_HITS);
// The checks the engine's lint runs (engine/src/lint).
const LINT_KINDS = ['json', 'jsonc', 'css', 'scss', 'less', 'html', 'xml', 'py', 'java', 'rs', 'js', 'jsx'];
function docLintKind(v: unknown): string {
  if (typeof v !== 'string' || !LINT_KINDS.includes(v)) throw bad();
  return v;
}

// The page's syntax lexers (languages.ts HL_SOURCES): names, regex sources and flags, copied field by field.
const LEXER_NAME = /^[a-z_]{1,24}$/;
const MAX_LEXERS = 64;
const MAX_SOURCE = 65536;
function docLexer(v: unknown): string {
  if (typeof v !== 'string' || !LEXER_NAME.test(v)) throw bad();
  return v;
}
function docLexers(v: unknown): Record<string, { source: string; flags: string; incremental: boolean }> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad();
  const entries = Object.entries(v);
  if (entries.length > MAX_LEXERS) throw bad();
  const out: Record<string, { source: string; flags: string; incremental: boolean }> = {};
  for (const [name, d] of entries) {
    const { source, flags, incremental } = (d ?? {}) as { source?: unknown; flags?: unknown; incremental?: unknown };
    if (typeof source !== 'string' || source.length > MAX_SOURCE) throw bad();
    if (typeof flags !== 'string' || !/^[gimsy]{0,5}$/.test(flags) || typeof incremental !== 'boolean') throw bad();
    out[docLexer(name)] = { source, flags, incremental };
  }
  return out;
}

export { docId, docPos, docLine, docCount, docText, docQuery, docKind, docHitLimit, docLintKind, docLexer, docLexers };
