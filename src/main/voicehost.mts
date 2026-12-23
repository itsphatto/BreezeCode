// Voice typing's own process (dictate.ts starts it): loads the speech model once, then turns recordings into text, one
// at a time.
import { OutputTruncated, TranscribeModel } from 'transcribe-cpp';
import type { Session } from 'transcribe-cpp';

const [file, threads] = process.argv.slice(2);
let session: Promise<Session> | null = null;
// The processor only: a graphics card is faster, but its first run compiles for half a minute and drivers vary. A load
// that failed (no memory left) is tried again for the next recording.
const load = () => session ??= TranscribeModel.load(file, { backend: 'cpu' }).then(m => m.createSession({ nThreads: Number(threads) }))
  .catch(e => { session = null; throw e; });
load().catch(() => { /* the recording that needs it says so */ });

async function write(pcm: Float32Array, more: boolean) {
  // Out of a second of near-silence the model makes up a "Thank you."; filled up to three seconds it writes nothing.
  const x = new Float32Array(Math.max(pcm.length, 3 * 16000));
  x.set(pcm);
  // No language: it tells the 14 it knows apart by itself. 'clean' leaves out "um", repeats and false starts.
  const { text, words } = await (await load()).run(x, { transcriptStyle: 'clean', timestamps: more ? 'word' : 'none' })
    .catch(e => { if (e instanceof OutputTruncated && e.partialResult) return e.partialResult; throw e; });
  return { text: text.trim(), words };
}

let last: Promise<void> = Promise.resolve();
process.parentPort.on('message', ({ data: { id, pcm, more } }: { data: { id: number; pcm: Float32Array; more: boolean } }) => {
  last = last.then(() => write(pcm, more)).then(heard => process.parentPort.postMessage({ id, heard }), (e: Error) => process.parentPort.postMessage({ id, error: e.message }));
});
