// Help → Memory Usage: how much RAM each part of Breeze holds right now.
// Electron's own processes come from app.getAppMetrics(), named by the window or view they draw.
// Everything else Breeze started (agent CLIs, language servers, the engine, terminals) comes from the OS process
// list: every descendant of the main process, summed per direct child so an agent and its helpers count as one.
import { app, webContents } from 'electron';
import { execFile } from 'node:child_process';
import * as path from 'node:path';

export interface MemRow { group: 'electron' | 'child'; label: string; mb: number; pids: number[]; }
export interface MemReport { totalMb: number; rows: MemRow[]; childrenKnown: boolean; }

// One line of the OS process list. kb: resident memory (Windows: working set).
export interface ProcRow { pid: number; ppid: number; name: string; kb: number; cmd?: string; }

const mb = (kb: number) => Math.round(kb / 1024);

// Processes under root, keyed by the root's direct child each one hangs off.
export function childTrees(rows: ProcRow[], root: number): Map<number, ProcRow[]> {
  const kids = new Map<number, ProcRow[]>();
  for (const r of rows) {
    if (r.pid === r.ppid) continue;
    const list = kids.get(r.ppid);
    if (list) list.push(r); else kids.set(r.ppid, [r]);
  }
  const out = new Map<number, ProcRow[]>();
  for (const top of kids.get(root) ?? []) {
    const tree: ProcRow[] = [];
    const stack = [top];
    const seen = new Set<number>();
    while (stack.length) {
      const p = stack.pop()!;
      if (seen.has(p.pid)) continue;
      seen.add(p.pid);
      tree.push(p);
      stack.push(...(kids.get(p.pid) ?? []));
    }
    out.set(top.pid, tree);
  }
  return out;
}

// A short name for a child process: its program, plus the script it runs when the program is node.
// Only the file name is kept, so tokens or paths in the arguments never show.
export function procLabel(p: ProcRow): string {
  const name = p.name.replace(/\.exe$/i, '');
  if (!/^(node|bun|deno|python\d*)$/i.test(name) || !p.cmd) return name;
  const script = p.cmd.match(/[^\s"']+\.(?:m?js|cjs|ts|py)\b/i)?.[0];
  return script ? `${name} (${path.basename(script)})` : name;
}

function osProcesses(): Promise<ProcRow[]> {
  return new Promise(resolve => {
    if (process.platform === 'win32') {
      const ps = 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,WorkingSetSize,CommandLine | ConvertTo-Json -Compress';
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 15000, maxBuffer: 64 * 1024 * 1024 }, (err, stdout) => {
        if (err) return resolve([]);
        try {
          const raw = JSON.parse(stdout);
          const list: any[] = Array.isArray(raw) ? raw : [raw];
          resolve(list.map(r => ({ pid: r.ProcessId, ppid: r.ParentProcessId, name: String(r.Name ?? ''), kb: Number(r.WorkingSetSize ?? 0) / 1024, cmd: r.CommandLine ?? undefined })));
        } catch { resolve([]); }
      });
    } else {
      execFile('ps', ['-A', '-o', 'pid=,ppid=,rss=,comm=,args='], { timeout: 15000, maxBuffer: 64 * 1024 * 1024 }, (err, stdout) => {
        if (err) return resolve([]);
        const rows: ProcRow[] = [];
        for (const line of stdout.split('\n')) {
          const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s*(.*)$/);
          if (m) rows.push({ pid: +m[1], ppid: +m[2], kb: +m[3], name: path.basename(m[4]), cmd: m[5] });
        }
        resolve(rows);
      });
    }
  });
}

// Names for renderer processes: the page each one draws.
function rendererNames(): Map<number, string> {
  const names = new Map<number, string>();
  for (const wc of webContents.getAllWebContents()) {
    if (wc.isDestroyed()) continue;
    const pid = wc.getOSProcessId();
    const type = wc.getType();
    let what: string;
    try {
      const u = new URL(wc.getURL());
      what = u.protocol === 'file:' ? path.basename(u.pathname) : (u.host || u.protocol.replace(':', ''));
    } catch { what = wc.getTitle() || 'blank'; }
    const label = type === 'webview' ? `Browser tab: ${what}` : type === 'window' ? `Window: ${what}` : `${type}: ${what}`;
    const prev = names.get(pid);
    names.set(pid, prev ? `${prev} + ${label}` : label);
  }
  return names;
}

const TYPE_NAMES: Record<string, string> = { Browser: 'Main process', GPU: 'GPU process', Utility: 'Utility', Tab: 'Renderer', Zygote: 'Zygote', Sandbox_helper: 'Sandbox helper' };

export async function memoryReport(): Promise<MemReport> {
  const names = rendererNames();
  const electronPids = new Set<number>();
  const rows: MemRow[] = [];
  for (const m of app.getAppMetrics()) {
    electronPids.add(m.pid);
    const kb = m.memory.privateBytes ?? m.memory.workingSetSize;
    const base = TYPE_NAMES[m.type] ?? m.type;
    const label = m.type === 'Tab' ? (names.get(m.pid) ?? 'Renderer') : m.name ? `${base}: ${m.name}` : base;
    rows.push({ group: 'electron', label, mb: mb(kb), pids: [m.pid] });
  }
  const procs = await osProcesses();
  for (const [, tree] of childTrees(procs, process.pid)) {
    const own = tree.filter(p => !electronPids.has(p.pid));
    if (own.length === 0) continue;
    const kb = own.reduce((s, p) => s + p.kb, 0);
    const extra = own.length > 1 ? ` + ${own.length - 1} helper${own.length > 2 ? 's' : ''}` : '';
    rows.push({ group: 'child', label: procLabel(own[0]) + extra, mb: mb(kb), pids: own.map(p => p.pid) });
  }
  rows.sort((a, b) => b.mb - a.mb);
  return { totalMb: rows.reduce((s, r) => s + r.mb, 0), rows, childrenKnown: procs.length > 0 };
}
