// The composer's mic: speech to text on this PC, with Cohere Transcribe 2 (Apache-2.0) run by transcribe.cpp (MIT).
// Breeze downloads the model into its data folder on first use (pinned by SHA-256); after that nothing leaves the PC.
import { utilityProcess } from 'electron';
import type { UtilityProcess } from 'electron';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { devWords } from './devwords';

interface Pinned { url: string; sha256: string; size: number }
// The 2B model at 4 bits: as accurate as the full one (1.38% of words wrong against 1.35% on LibriSpeech), a third of the size.
const MODEL: Pinned & { file: string } = {
  url: 'https://huggingface.co/handy-computer/cohere-transcribe-2.0-gguf/resolve/c5ee570b152bafdede71a08da15a10526d889209/cohere-transcribe-2.0-Q4_K_M.gguf',
  file: 'cohere-transcribe-2.0-Q4_K_M.gguf', sha256: '27ce7f9d9a69bf00353e8d69a17a4a79f070fad993a3e836ab76514589da8890', size: 1404711296,
};
const LET_GO_MS = 5 * 60_000;

export type DictateProgress = (done: number, total: number) => void;
interface Heard { text: string; words: { text: string; t0Ms: number; t1Ms: number }[] }

export class Dictation {
  private install: Promise<void> | null = null;
  private host: UtilityProcess | null = null;
  private letGo: NodeJS.Timeout | undefined;
  private waiting = new Map<number, { resolve: (heard: Heard) => void; reject: (e: Error) => void }>();
  private lastId = 0;
  constructor(private readonly dir: string) {}

  get supported(): boolean { return process.platform === 'win32' && process.arch === 'x64'; }
  private get modelPath(): string { return path.join(this.dir, MODEL.file); }
  ready(): boolean { return this.supported && fs.existsSync(this.modelPath); }

  // Downloads the model if it is missing. One install at a time; a second call joins the first.
  ensure(progress: DictateProgress): Promise<void> {
    if (!this.supported) return Promise.reject(new Error('Voice typing runs on Windows x64 for now'));
    if (this.ready()) return Promise.resolve();
    fs.mkdirSync(this.dir, { recursive: true });
    this.install ??= download(MODEL, this.modelPath, n => progress(n, MODEL.size))
      // fetch only says "terminated" or "fetch failed"
      .catch(e => { throw e instanceof TypeError ? new Error('The connection broke off. Try again: the download goes on from there.') : e; })
      .finally(() => { this.install = null; });
    return this.install;
  }

  // 16 kHz mono in; out come its text and how many milliseconds of it that covers, which is less than all of it when there
  // is `more` to come. Tried twice before what was said is given up.
  async transcribe(pcm: Float32Array, more: boolean): Promise<{ text: string; ms: number }> {
    if (!this.ready()) throw new Error('Voice typing isn’t set up yet');
    const kept = wholeSentences(await this.write(pcm, more).catch(() => this.write(pcm, more)), pcm.length / 16);
    return { ...kept, text: devWords(kept.text) };
  }
  private write(pcm: Float32Array, more: boolean): Promise<Heard> {
    const host = this.warm(), id = ++this.lastId;
    return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject }); host.postMessage({ id, pcm, more }); });
  }

  // The model runs in a process of its own (voicehost.mts), so a crash there doesn't take the app along. Loading it takes
  // a second or two, so the page asks for it as the mic opens. Five minutes without a word to or from it ends it: that
  // gives back its 1.5 GB of memory, and frees a recording it is stuck on.
  warm(): UtilityProcess {
    if (this.host) { this.letGo?.refresh(); return this.host; }
    // A packaged app keeps the engine outside the asar (package.json asarUnpack), where Windows can load it.
    const lib = path.join(path.dirname(require.resolve('@transcribe-cpp/win32-x64-cpu-vulkan/package.json')), 'transcribe.dll').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
    // More than four threads made it no faster.
    const threads = Math.max(1, Math.min(4, os.availableParallelism() - 1));
    const host = this.host = utilityProcess.fork(path.join(__dirname, 'voicehost.mjs'), [this.modelPath, String(threads)], { serviceName: 'Breeze voice typing', env: { ...process.env, TRANSCRIBE_LIBRARY: lib } });
    this.letGo = setTimeout(() => host.kill(), LET_GO_MS);
    host.on('message', ({ id, heard, error }: { id: number; heard: Heard; error?: string }) => {
      this.letGo?.refresh();
      const w = this.waiting.get(id);
      this.waiting.delete(id);
      if (error) w?.reject(new Error(`Transcription failed: ${error}`)); else w?.resolve(heard);
    });
    host.on('exit', () => {
      clearTimeout(this.letGo);
      this.host = null;
      for (const w of this.waiting.values()) w.reject(new Error('Voice typing stopped unexpectedly. Try again.'));
      this.waiting.clear();
    });
    return host;
  }
}

// What can be kept of a recording that goes on: the text up to its last finished sentence or, without one, up to the longest
// gap between two words of its second half. The rest is heard again with what follows. The very last word doesn't count: it
// may end like a sentence only because the recording stops there. Without words (nothing follows) all of it is kept.
// shortcut: Japanese and Chinese come as one long word, so they are cut wherever the stretch ends; cut them in a pause once
// people dictate long texts in them.
export function wholeSentences({ text, words }: Heard, ms: number): { text: string; ms: number } {
  const gap = (i: number) => words[i + 1].t0Ms - words[i].t1Ms;
  let at = -1;
  for (let i = 0; i < words.length - 1; i++) if (/\p{STerm}["”’»)]?$/u.test(words[i].text) && !/^\p{Ll}/u.test(words[i + 1].text)) at = i;
  if (at < 0) for (let i = 0; i < words.length - 1; i++) if (words[i].t1Ms > ms / 2 && (at < 0 || gap(i) > gap(at))) at = i;
  if (at < 0) return { text, ms };
  let end = 0;
  for (const w of words.slice(0, at + 1)) end = Math.max(end, text.indexOf(w.text, end) + w.text.length); // never back, should a word be spelled differently in `text`
  return { text: text.slice(0, end), ms: (words[at].t1Ms + words[at + 1].t0Ms) / 2 };
}

// Streams to <dest>.part while hashing, going on from what an earlier try left there; only a file whose hash matches is
// moved into place.
export async function download(pin: Pinned, dest: string, onBytes: (n: number) => void): Promise<void> {
  const part = `${dest}.part`;
  let hash = crypto.createHash('sha256'), n = 0;
  if (fs.existsSync(part)) for await (const b of fs.createReadStream(part)) { hash.update(b); n += b.length; }
  if (n < pin.size) {
    const res = await fetch(pin.url, n ? { headers: { Range: `bytes=${n}-` } } : {});
    if (!res.ok || !res.body) throw new Error(`The download failed (${res.status})`);
    if (n && res.status !== 206) { hash = crypto.createHash('sha256'); n = 0; } // it sends the whole file again
    const out = await fs.promises.open(part, n ? 'a' : 'w');
    try {
      let last = 0;
      for await (const b of res.body) {
        hash.update(b);
        await out.writeFile(b);
        n += b.length;
        if (n - last > 512 * 1024) { last = n; onBytes(n); }
      }
    } finally { await out.close(); }
  }
  if (hash.digest('hex') !== pin.sha256) {
    fs.rmSync(part, { force: true });
    throw new Error("The download didn't match the expected file, so it wasn't used");
  }
  fs.renameSync(part, dest);
}
