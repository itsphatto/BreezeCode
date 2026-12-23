// The thread that reads the agents' own logs (usagelogs.ts, agentlogs.ts), and logsCall, how the main process asks it.
// The same file is both sides: the main process imports it, and starts it again as a worker.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { UsageLogs, type LogHistory } from './usagelogs';
import { listChatLogs, readChatLog } from './agentlogs';

interface LogOps {
  usage(month: string, since: number, everFable: boolean): Promise<{ claude: number; codex: number; fable: boolean }>;
  history(since: number): Promise<{ claude: LogHistory; codex: LogHistory }>;
  chatLogs(): ReturnType<typeof listChatLogs>;
  chatLog(agent: unknown, session: unknown): ReturnType<typeof readChatLog>;
}

let worker: Worker | null = null, lastId = 0;
const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
// `keep`: the file the totals are kept in between runs. The thread starts on the first call, and again if it ever dies.
export function logsCall<K extends keyof LogOps>(keep: string, op: K, ...args: Parameters<LogOps[K]>): ReturnType<LogOps[K]> {
  if (!worker) {
    const w = worker = new Worker(__filename, { workerData: { breezeLogs: keep } });
    w.unref(); // never holds up quitting
    w.on('message', ({ id, value, error }) => {
      const p = waiting.get(id);
      waiting.delete(id);
      if (error === undefined) p?.resolve(value); else p?.reject(new Error(error));
    });
    const gone = (why: string) => {
      if (worker !== w) return;
      worker = null;
      for (const p of waiting.values()) p.reject(new Error(why));
      waiting.clear();
    };
    w.on('error', e => gone(e.message));
    w.on('exit', () => gone('The log reader stopped'));
  }
  const id = ++lastId;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ id, op, args });
  }) as ReturnType<LogOps[K]>;
}

if (!isMainThread && workerData?.breezeLogs) {
  const usage = new UsageLogs(workerData.breezeLogs);
  const ops: LogOps = { usage: (...a) => usage.usage(...a), history: since => usage.history(since), chatLogs: listChatLogs, chatLog: readChatLog };
  parentPort!.on('message', async ({ id, op, args }: { id: number; op: keyof LogOps; args: [never, never, never] }) => {
    try { parentPort!.postMessage({ id, value: await ops[op](...args) }); }
    catch (e) { parentPort!.postMessage({ id, error: (e as Error)?.message ?? String(e) }); }
  });
}
