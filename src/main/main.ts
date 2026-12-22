// Electron main process for Breeze IDE: window, file system, search, terminal, git, agents, sign-in and Vibe Mode.
import { app, BrowserWindow, Menu, Notification, Tray, WebContentsView, webContents, clipboard, desktopCapturer, dialog, ipcMain, nativeImage, nativeTheme, net, powerMonitor, protocol, safeStorage, screen, session, shell } from 'electron';
import { spawn, execFile, execFileSync, exec } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as http from 'node:http';
import * as fs from 'node:fs';
const fsp = fs.promises;
import * as nodeModule from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import * as vm from 'node:vm';
import { LANG_KINDS, findTools, freshPath, toolEnv, runPlan, debugPlan, runSteps, ensureBuildIgnored, mergePath, installHint, installCmd, installUrl, unpacked } from './toolchains';
import { isFileUrl, resolveUnder, blockedRel, agentBlocked, safeGitArgs, shellCommand, autoCommand, readOnlyCommand, cleanEnv } from './guard';
import { AntigravityAgentService } from './antigravityAgentService.js';
import { parseGithubRemote, githubClient, GithubError, enrichPulls, MAX_COMMENT_LEN, trustedCommenter } from './github';
import { costOf } from './pricing';
import { codexLogFile, codexStep, codexTurnTokens, type CodexUsage } from './codexusage';
import { DSH_PATCH, dshArgs, dshEnv, dshFailure, dshProgram, dshReader } from './dsh';
import * as prconflict from './prconflict';
import { looksBinary } from './sniff';
import { readJson, writeAtomic } from './jsonfile';
import { Log, errorText } from './log';
import { isDocFile, docFileToText, textToDocFile, blankDocFile, officeMedia } from './officefile';
import { TeamCoordinator, claudeDenyArgs, opencodeDenyRules } from './team';
import { BoardCoordinator, BoardSet, folderId } from './board';
import { listChatLogs, readChatLog } from './agentlogs';
import { parseMentions, shortName } from './mentions';
import { LspManager, SERVERS, lspInstalls, findOnPath } from './lsp';
import { useCmd, neededInstalls, psScript } from './termshell';
import { Kernels } from './kernel';
import * as skillsLib from './skills';
import * as mcpLib from './mcp';
import { PREVIEW_SCHEME, PREVIEW_PRIVILEGES, createPreviewHandler } from './previewServer';
import { createLiveHandler } from './liveserver';
import { inspectRepo, isTrusted, gateGitArgs, gitReadOnly, trustEntries } from './gittrust';
import type { RepoRisk } from './gittrust';
import { normalizeQuestion, normalizePlan, QuestionDesk, NO_ANSWER, NO_APPROVAL } from './askuser';
import { BreezeMcpServer, BREEZE_TOOLS, BREEZE_MCP, MOVE_TO_FOLDER, DEVICE_TOOLS, BROWSER_TOOLS, WHITEBOARD_TOOLS } from './breezemcp';
import { Hands } from './hands';
import { toolVerdict } from './deviceguard';
import type { ToolReply, McpTool } from './breezemcp';
import * as core from './agentcore';
import { MemoryStore, scopeOf } from './agentmemory';
import { noteOpened, readMarker, movedPath, moveRecent, copyClaudeSessions, copyClaudeSession, moveLlmSessions } from './projectmove';
import { BrainStore, claudeCompactSummary, codexCompactions, droppedReplies, summaryKey, summaryChunks, summarizePrompt, SUMMARY_MAX_CHUNKS, BRAIN_TOOL_DEFS, BRAIN_DIR, formatSearch } from './secondbrain';
import type { ChatText } from './secondbrain';
import { memoryReport } from './memreport';
import { detectIntent } from './agentintent';
import { Dictation } from './dictate';
import { IMAGE_EXT, IMAGE_MAX_BYTES, imagePathsIn, imageRefusal, imageMime } from './agentimages';
import { parseTestOutput } from './testresults';
import { expandAbbr } from './emmet';
import { markdownBody } from './markdown';
import { DebugManager, killTree } from './debug';
import { PowerService } from './power';
import { AskpassBridge, TunnelManager, loadHosts, validHost, terminalArgs, sshProgram, MAX_HOSTS } from './ssh';
import type { SshHost, AskRequest } from './ssh';
import { LocalSetup, ensureBreezeKey, readBreezeKey, setUpKeySignIn, spawnRunner, withThisPc } from './sshsetup';
import type { AppUpdater } from 'electron-updater';
import type { Member } from './team';
import type { AgentMode } from './antigravityAgentService';
import type { ConflictSession } from './prconflict';
import type { AddressInfo } from 'node:net';
import type { WebContents } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import type { ChildProcess, ChildProcessWithoutNullStreams } from 'node:child_process';
import type { Tools, Tool, RunResult } from './toolchains';
import type { Bp } from './debugTypes';
import type { GdbBuild } from './debugGdb';
import type { McpServer } from './mcp';
import type { ServerSpec } from './lsp';
import { CopilotLs } from './copilotls';
import { WarmClaude } from './claudewarm';
import type { PowerState } from './power';

// JSON read from other programs' logs and streams (Claude Code, Codex, Ollama, GitHub). Its shape changes between
// versions, so it is read defensively and never trusted to have a field.
type Loose = any;

let autoUpdater: AppUpdater | null = null; // loaded by configureAutoUpdater: at the top it held every start up by 0.15s


// Dependencies and build output: not watched, listed or searched. `target` is Rust's and Maven's, `obj` .NET's.
const IGNORED_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'out', '.cache', '__pycache__', '.venv',
  'target', 'obj', 'coverage', '.gradle', '.turbo', '.svelte-kit', '.parcel-cache']);
// The editor draws only the lines in view, so big files open; past 5 MB (HL_MAX) they show uncoloured.
// shortcut: the scroll height is lines × line height, which Chromium caps near 33M px (~1.6M lines); a file with
// more lines can't scroll to its end. Raise only with a scroll model that isn't one tall spacer.
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i;
// Played from their file URL (streamed, so any size), never read in.
const VIDEO_FILE = /\.(mp4|m4v|webm|ogv|mov|mkv)$/i;
// Shown in Chromium's PDF viewer from their preview URL, never read in.
const PDF_FILE = /\.pdf$/i;
const MAX_LISTED_FILES = 10000;
const MAX_SEARCH_RESULTS = 500;

let win: BrowserWindow | null = null;
let root: string | null = null;          // absolute path of the open project folder
let solo = false;                        // root is only the folder of a file opened on its own (setRoot)
let watcher: { close(): void } | null = null;
let folderRestored = false; // start-up's own fs:restore is over, so opening a folder is the user's doing (setRoot)
let collabFilesChanged: ((rels: string[]) => void) | null = null; // set once collab sessions are registered (registerCollab)
let liveServer: http.Server | null = null;
let liveRoot: string | null = null;      // project root used by the local share server
const liveClients = new Set<http.ServerResponse>();
let termCwd = os.homedir();
const terms = new Map<number, ChildProcess>();  // id -> child process


/* ================= Application updates ================= */
// electron-builder writes app-update.yml from the `build.publish` configuration
// in package.json. electron-updater reads that file in a packaged application.
// Keep update checks out of development, where no update configuration exists.
function configureAutoUpdater() {
  if (!app.isPackaged) {
    console.info('[updater] Skipping update check in development.');
    return;
  }


  if (!autoUpdater) {
    try {
      ({ autoUpdater } = require('electron-updater') as typeof import('electron-updater'));
    } catch (error) {
      console.warn('[updater] Update check unavailable:', (error as Error)?.message || error);
      return;
    }
  }
  if (!autoUpdater) return;

  const updater: AppUpdater = autoUpdater;
  // The Mac build isn't signed with an Apple certificate, so macOS won't install an update over it: Breeze only
  // says there is one, and the button opens the releases page.
  const manual = process.platform === 'darwin';
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = !manual;

  // The download runs in the background: its progress shows on the taskbar button. If a download the user
  // started fails (network, or a release whose latest.yml doesn't match its installer) they are told instead of
  // left waiting; the automatic one on launch fails quietly and leaves the Update button for a retry.
  let downloading = false;
  let userStarted = false;
  updater.on('error', async (error: Error) => {
    // An unavailable release or network issue must not prevent the IDE opening.
    logError('update')(error);
    if (!downloading) return;
    downloading = false;
    win?.setProgressBar(-1);
    if (!userStarted) return;
    const { response } = await dialog.showMessageBox(win!, {
      type: 'error',
      title: 'Update failed',
      message: 'The update could not be downloaded.',
      detail: `${error?.message || error}\n\nYou can download the installer from the releases page instead.`,
      buttons: ['Open releases page', 'Close'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (response === 0) shell.openExternal('https://github.com/itsphatto/BreezeCode/releases/latest');
  });
  updater.on('download-progress', p => {
    const percent = Math.max(0, Math.min(100, p.percent));
    win?.setProgressBar(percent / 100);
    setUpdateState({ ...updateState, state: 'downloading', percent });
  });

  // Every launch checks, and a found update downloads on its own (no dialog), its progress on the taskbar button.
  // A failed download is tried again at the next launch.
  updater.on('update-available', info => {
    setUpdateState({ state: 'available', version: info.version, manual });
    if (!manual) startDownload(false);
  });
  // A finished download restarts into the new version once nothing would be lost (restartWhenSafe, layout.ts), or
  // installs silently when Breeze closes first (autoInstallOnAppQuit).
  updater.on('update-downloaded', info => {
    downloading = false;
    win?.setProgressBar(-1);
    setUpdateState({ state: 'ready', version: info.version });
  });

  const startDownload = (byUser: boolean) => {
    if (updateState.state !== 'available' || downloading) return;
    userStarted = byUser;
    downloading = true;
    win?.setProgressBar(2); // indeterminate until the first progress event
    setUpdateState({ ...updateState, state: 'downloading', percent: 0 });
    updater.downloadUpdate().catch(error => {
      logError('update download')(error);
      downloading = false;
      win?.setProgressBar(-1);
      setUpdateState({ ...updateState, state: 'available' });
    });
  };
  startUpdateDownload = () => manual ? openInBrowser('https://github.com/itsphatto/BreezeCode/releases/latest') : startDownload(true);
  // Silent (/S): the update is unattended, so no NSIS "Installing, please wait" window appears;
  // the installer swaps the files in the background and relaunches Breeze into the new version.
  installUpdate = () => {
    if (updateState.state === 'ready' && !terms.size) updater.quitAndInstall(true, true);
  };

  updater.checkForUpdates().catch(logError('update check'));
}

// Where an update stands: idle, available, downloading (with percent) or ready. manual: macOS, where the titlebar
// button opens the releases page.
interface UpdateState { state: string; version?: string; percent?: number; manual?: boolean }
let updateState: UpdateState = { state: 'idle' };
let startUpdateDownload = () => {};
let installUpdate = () => {};
function setUpdateState(next: UpdateState): void {
  updateState = next;
  win?.webContents.send('update:state', updateState);
}



// A development run gets its own data directory, so it doesn't share the installed app's
// single-instance lock (below) and quit as soon as it starts while the installed app is open.
if (!app.isPackaged) app.setPath('userData', `${app.getPath('userData')}-dev`);

// Keep Chromium's cache in this app's own per-user data directory. The shared
// temp directory can be locked by another process on Windows, which prevents
// Chromium from creating its disk and GPU caches.
const SESSION_DATA = path.join(app.getPath('userData'), 'session-data');
fs.mkdirSync(SESSION_DATA, { recursive: true });
app.setPath('sessionData', SESSION_DATA);
const log = new Log(path.join(app.getPath('userData'), 'breeze.log'));

// Explorer's "Open with Breeze Code" starts the app with the file or folder after the app's own arguments.
// The first one that exists wins; Chromium's switches (and a development run's ".") are skipped.
function launchTarget(argv: string[], cwd: string = process.cwd()): { abs: string; isDir: boolean } | null {
  for (const arg of argv.slice(app.isPackaged ? 1 : 2)) {
    if (arg.startsWith('-') || arg.startsWith('breeze:')) continue;
    const abs = path.resolve(cwd, arg);
    try { return { abs, isDir: fs.statSync(abs).isDirectory() }; } catch { /* not a path */ }
  }
  return null;
}
// What the page has yet to open from the command line: set at launch, or by a second launch while running.
let launch: { abs: string; isDir: boolean } | null = launchTarget(process.argv);
// A folder opens as the project. A file opens in the project it is already part of (the open or last one),
// or else on its own: its folder is the root, but the tree shows only the open files (solo), not the folder.
function placeLaunch(target: { abs: string; isDir: boolean }, current: string | null, currentSolo = false): { dir: string; file: string | null; solo: boolean } {
  if (target.isDir) return { dir: target.abs, file: null, solo: false };
  const rel = current ? path.relative(current, target.abs) : '';
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return { dir: current!, file: rel.split(path.sep).join('/'), solo: currentSolo };
  return { dir: path.dirname(target.abs), file: path.basename(target.abs), solo: true };
}
async function openLaunch(current: string | null, currentSolo: boolean) {
  if (!launch) return null;
  const { dir, file, solo: alone } = placeLaunch(launch, current, currentSolo);
  launch = null;
  return { ...(await setRoot(dir, alone)), open: file, launched: true };
}

// A second copy would fight the first over those caches ("Unable to move the cache: Access is denied"),
// so it focuses the running window and exits before Chromium opens them.
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', (_e, argv, cwd) => {
  if (!win) return;
  showMain(); // still behind the launch splash: skip straight to the app
  if (win.isMinimized()) win.restore();
  win.focus();
  const invite = inviteFrom(argv);
  if (invite) { collab.invite(invite); return; }
  const target = launchTarget(argv, cwd);
  if (!target) return;
  launch = target;
  // The page asks first about unsaved files when this switches folders, then takes it with fs:openLaunch.
  win.webContents.send('fs:launchRequest', placeLaunch(target, root).dir);
});

// Logs a failure from work nobody waits for. A page load that a redirect or reload replaced isn't one.
const logError = (where: string) => (err: any) => {
  if (err?.code === 'ERR_ABORTED') return;
  console.error(`[breeze] ${where}:`, err?.message ?? err);
  log.write(`${where}: ${err?.message ?? err}`);
};
// An error nothing caught. Breeze keeps running (chats and unsaved files live in the page), but says so once in a
// while, since what failed may be left half done. Before there is a window there is nothing to keep, so it quits.
let crashToldAt = 0;
process.on('uncaughtException', err => {
  log.write(`CRASH ${errorText(err)}`);
  if ((err as NodeJS.ErrnoException).code === 'EPIPE') return; // whoever read the console has gone
  if (!win) { dialog.showErrorBox('Breeze Code can’t start', `${err.message}\n\nDetails are in ${log.file}`); app.exit(1); return; }
  if (crashToldAt && Date.now() - crashToldAt < 10 * 60_000) return;
  crashToldAt = Date.now();
  dialog.showMessageBox(win, {
    type: 'error', title: 'Breeze Code', message: 'Something went wrong in Breeze Code.',
    detail: `${err.message}\n\nYou can keep working. Save your files, and restart Breeze if something stops responding.`,
    buttons: ['Keep working', 'Show log file'], defaultId: 0, cancelId: 0, noLink: true,
  }).then(r => { if (r.response === 1) shell.showItemInFolder(log.file); }, () => {});
});
process.on('unhandledRejection', err => { console.error(err); log.write(`UNHANDLED ${errorText(err)}`); });
app.on('child-process-gone', (_e, d) => { if (d.reason !== 'clean-exit' && d.reason !== 'killed') log.write(`PROCESS GONE ${d.type} ${d.name ?? ''} ${d.reason} code=${d.exitCode}`); });
// Opens an https link in the user's browser.
// Web pages, plus dev servers on this computer (a terminal's http://localhost:5173/); never file: or other schemes.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0']);
function openInBrowser(url: string): void {
  let u: URL;
  try { u = new URL(url); } catch { return; }
  if (u.protocol === 'https:' || (u.protocol === 'http:' && LOCAL_HOSTS.has(u.hostname))) shell.openExternal(u.href).catch(logError('openExternal'));
}

/* ================= The box browser's webviews ================= */
const BROWSER_PARTITION = 'persist:breeze-browser';
const isBrowserUrl = (url: string): boolean => /^https?:\/\//i.test(url);
// A site may go anywhere on the web; a link that opens a new window opens in the same tab instead. Other schemes
// (file:, the app's own pages, custom protocols) are refused. The session asks for no permissions on the user's behalf.
app.on('web-contents-created', (_e, wc) => {
  if (wc.getType() !== 'webview') return;
  wc.setWindowOpenHandler(({ url }) => {
    if (isBrowserUrl(url)) wc.loadURL(url).catch(logError('webview open'));
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (!isBrowserUrl(url)) e.preventDefault(); });
  wc.on('will-redirect', (e, url) => { if (!isBrowserUrl(url)) e.preventDefault(); });
});
app.whenReady().then(() => {
  const ses = session.fromPartition(BROWSER_PARTITION);
  ses.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'fullscreen' || permission === 'clipboard-sanitized-write'));
  ses.setPermissionCheckHandler((_wc, permission) => permission === 'fullscreen' || permission === 'clipboard-sanitized-write');
}).catch(logError('browser session'));

/* ================= Persisted main-process state ================= */
const statePath = () => path.join(app.getPath('userData'), 'breeze-state.json');
// What breeze-state.json keeps between runs. Other keys (window and sign-in settings) live beside these.
interface AppState { lastRoot: string | null; recent: string[]; recentAt?: Record<string, number | null>; [key: string]: any }
// Read from disk once, then kept in memory: it was read and parsed on each of dozens of calls. Only this process writes
// it (saveState updates the copy too). Callers get their own copy, so changing what they got never changes the cache.
let stateCache: AppState | null = null;
let stateHeld: Record<string, unknown> = {}; // changes made while the file couldn't be read: added once it can be, never saved over it
function loadState(): AppState {
  if (!stateCache) {
    let read: unknown;
    // A file that's held (a virus scan) isn't cached as empty: it's read again next time.
    try { read = readJson(statePath()); } catch { return { lastRoot: null, recent: [], ...stateHeld }; }
    stateCache = { ...(read && typeof read === 'object' ? (read as AppState) : { lastRoot: null, recent: [] }), ...stateHeld };
    stateHeld = {};
  }
  return structuredClone(stateCache);
}
function saveState(patch: Record<string, unknown>) {
  const cur = loadState();
  if (!stateCache) { Object.assign(stateHeld, patch); return { ...cur, ...patch }; }
  // Limits, usage and the like are saved on every turn or poll with the same value: no disk write then.
  if (Object.keys(patch).every(k => JSON.stringify(cur[k]) === JSON.stringify(patch[k]) && (k in cur || patch[k] === undefined))) return cur;
  const s = { ...cur, ...patch };
  stateCache = structuredClone(s);
  try { writeAtomic(statePath(), JSON.stringify(s, null, 2)); } catch (e) { logError('saving settings')(e); }
  return s;
}

/* ================= Power saver ================= */
// On battery or on low-end hardware (power.ts) the page drops its blur, looping animations and idle timers
// (data-power="saver": breeze.css, renderer power.ts). Settings → General → Performance picks Auto, Always on or Off.
const power = new PowerService({ mode: loadState().powerMode, cpus: os.cpus().length, totalMem: os.totalmem() });
// Windows "Animation effects" off makes Chromium report prefers-reduced-motion: reduce. Breeze plays every animation
// anyway, except under the power saver, where the system's choice stands. The switch can only be set before the app
// is ready and the battery can only be read after, so a battery run is known from how the last run ended.
if (!power.state().saver && loadState().powerSaverLast !== true) app.commandLine.appendSwitch('force-prefers-no-reduced-motion');
// RAM: Chromium keeps a spare renderer process warm for the next page (tens of MB, always), and the back-forward
// cache keeps whole pages alive after navigating away. Breeze opens few pages, so neither pays for itself.
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess,BackForwardCache');
function applyPower(s: PowerState): void {
  if (loadState().powerSaverLast !== s.saver) saveState({ powerSaverLast: s.saver });
  if (win && !win.isDestroyed()) win.webContents.send('power:changed', s);
}
power.onChange(applyPower);
handle('power:get', () => power.state());
handle('power:setMode', (_e, mode) => {
  const s = power.setMode(mode);
  saveState({ powerMode: s.mode });
  return s;
});

/* ================= Window ================= */
// The app icon on the taskbar, window and dock.
const ROOT = path.join(__dirname, '..', '..'); // project root: assets, runtime, .env and breeze.config.json live here
const APP_ICON = path.join(ROOT, 'assets', 'brand', 'Icon.png');
// Developer mode flips it: a white tile with the blue wind.
const APP_ICON_DEV = path.join(ROOT, 'assets', 'brand', 'IconDev.png');
// The one page the window may show. Anything else (a file dropped onto the window, a link) would run with the
// preload bridge, which can run commands, so the window never navigates away from it.
const APP_PAGE = path.join(ROOT, 'src', 'renderer', 'breeze.html');

// Only Breeze's own page may use the main process: not another page in the window, not a frame inside it.
// The page's arguments arrive untyped (`any`): each handler checks what it uses, since the page is not trusted.
type IpcHandler = (e: IpcMainInvokeEvent, ...args: any[]) => unknown;
function handle(channel: string, fn: IpcHandler): void {
  ipcMain.handle(channel, (e, ...args) => {
    const frame = e.senderFrame;
    if (!frame || frame.parent || !isFileUrl(frame.url, APP_PAGE)) throw new Error('Breeze only answers its own window');
    return fn(e, ...args);
  });
}

// The launch intro (launch.html) plays on the program's very first start only, in its own see-through, click-through window, so the sky pops out
// over the desktop itself. Only a transparent window shows the desktop unblurred, and a transparent window
// can't be resized, so the app window is a normal one: it loads hidden behind the splash and takes over at
// LAUNCH_HANDOFF (win:launchWait, then win:launchShow), fading in straight onto the welcome.
const SPLASH_PAGE = path.join(ROOT, 'src', 'renderer', 'launch.html');
const LAUNCH_HANDOFF = 900; // ms: popped open and still to the eye (launch.css); the app window gets ready behind it
// No saved state yet: Breeze has never run here. Read before start-up saves any.
let firstStart = !fs.existsSync(statePath());
// Drawing the sky for the first time stalls the splash for about half a second, which would swallow the pop. So it draws
// too faint to see (launch.css) until that stall is over and two frames have come after it. With no stall (a fast
// machine) ten good frames in a row do, and 1.5s is the most it waits.
const SPLASH_GO = `new Promise(done => {
  const t0 = performance.now();
  let last = t0, good = 0, stalled = false;
  requestAnimationFrame(function frame() {
    const now = performance.now();
    good = now - last < 40 ? good + 1 : 0;
    stalled ||= now - last > 120;
    last = now;
    if (good < (stalled ? 2 : 10) && now - t0 < 1500) { requestAnimationFrame(frame); return; }
    document.documentElement.classList.add('go');
    done();
  });
})`;
let splash: BrowserWindow | null = null;
let splashStart = 0;
let splashShown: Promise<void> = Promise.resolve();

// The same holiday list as the page's (greetings.ts), keyed by month-day.
const HOLIDAYS: Record<string, string> = { '1-1': 'newyear', '2-14': 'valentine', '4-1': 'aprilfools', '10-31': 'halloween', '12-25': 'christmas' };
function holidayToday(): string | null {
  const d = new Date();
  return HOLIDAYS[`${d.getMonth() + 1}-${d.getDate()}`] ?? null;
}

function createSplash(bounds: Electron.Rectangle) {
  splash = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    title: 'Breeze Code',
    icon: APP_ICON,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // No setIgnoreMouseEvents here: on Windows it turns the window into an opaque layered one and the desktop stops
  // showing through. The splash can't take focus, so a click on it simply does nothing.
  splash.webContents.on('will-navigate', e => e.preventDefault());
  // The intro always opens on the signature sky, whatever the theme; only a holiday swaps in the day's colours
  // (launch.css). The page runs no scripts of its own, so the day is set from here, before its first frame shows.
  const day = holidayToday();
  const sp = splash;
  if (day) {
    sp.webContents.once('dom-ready', () => {
      splash?.webContents.executeJavaScript(`document.documentElement.dataset.holiday = ${JSON.stringify(day)}`).catch(logError('splash'));
    });
  }
  sp.on('closed', () => { splash = null; });
  // The hand-off counts from when the pop starts; a splash that never paints doesn't hold the app back.
  splashShown = new Promise<void>(done => {
    sp.once('ready-to-show', () => {
      splash?.show();
      sp.webContents.executeJavaScript(SPLASH_GO).catch(logError('splash')).finally(() => { splashStart = Date.now(); done(); });
    });
    setTimeout(done, 3000);
  });
  sp.loadFile(SPLASH_PAGE).catch(logError('splash'));
}

// The hand-off is two steps. win:launchShow puts the app window up still see-through over the splash, so it draws its
// first frames unseen (a slow machine would otherwise stutter through the fade); win:launchFade then fades it in, the
// intro dissolving into the app, and closes the splash.
const LAUNCH_FADE = 300; // ms
// Started by the system at sign-in for agentic tasks' tray: the window stays hidden until opened from the tray.
let startHidden = process.argv.includes('--breeze-tray');
function revealMain(): void {
  if (!win || win.isVisible() || startHidden) return;
  if (splash) {
    win.setOpacity(0);
    setTimeout(fadeMain, 4000); // a page that never says it's ready still shows
  }
  win.show();
}
// Resolves once the fade is done. The splash's drifting light holds still meanwhile (the page does the same), so
// neither window redraws while the system cross-fades them.
function fadeMain(): Promise<void> | undefined {
  const s = splash, w = win;
  splash = null;
  if (!s || !w) return;
  s.webContents.insertCSS('*, *::before, *::after { animation-play-state: paused !important; }').catch(logError('splash'));
  const t0 = Date.now();
  return new Promise<void>(done => {
    const tick = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / LAUNCH_FADE);
      if (!w.isDestroyed()) w.setOpacity(k * k * (3 - 2 * k)); // ease-in-out
      if (k < 1) return;
      clearInterval(tick);
      if (!s.isDestroyed()) s.destroy();
      done();
    }, 16);
  });
}
function showMain(): void {
  revealMain();
  fadeMain();
}

// The page waits here until the intro has played through, then gets how long it has been running, so it can match
// the sky's drifting light before it shows. null: no splash (a later start, a reload), so nothing to hand over.
handle('win:launchWait', async () => {
  if (!splash) return null;
  await splashShown;
  const left = LAUNCH_HANDOFF - (Date.now() - splashStart);
  if (splashStart && left > 0) await new Promise(done => setTimeout(done, left));
  return splashStart ? Date.now() - splashStart : 0;
});
// Once per window, and says whether it did: a reload mustn't bring back a window the user has hidden to the tray.
let launchShown = false;
handle('win:launchShow', () => {
  if (launchShown) return false;
  launchShown = true;
  revealMain();
  return true;
});
handle('win:launchFade', () => fadeMain());

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false, // shown once the page is ready (win:launchShow), or at the launch hand-off
    title: 'Breeze Code',
    icon: APP_ICON,
    backgroundColor: '#1d1d1f',
    titleBarStyle: 'hidden', // the page draws its own window buttons (platform.ts); macOS keeps its traffic lights
    trafficLightPosition: { x: 14, y: 15 }, // macOS: centred in the 45px title bar
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Breeze's own clicks and chimes: without this Chromium can hold the audio back until a gesture, and
      // suspends it again when idle, so some sounds were silently dropped.
      autoplayPolicy: 'no-user-gesture-required',
      // An Agent Board box's browser shows websites in <webview>s (boxbrowser.ts), locked down in will-attach-webview.
      webviewTag: true,
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: [`--breeze-version=${app.getVersion()}`],
    },
  });

  showTaskbarIcon(win);
  launchShown = false;
  if (firstStart && !startHidden) createSplash(win.getBounds());
  firstStart = false;
  // However the page fares, the app window shows in the end.
  setTimeout(showMain, LAUNCH_HANDOFF + 5000);
  win.loadFile(APP_PAGE).catch(logError('loadFile'));
  // Maximizing by any route (the button, a double-click on the title bar, Win+Up, a snap) swaps the button's icon.
  const sendMaximized = () => win?.webContents.send('win:maximized', win!.isMaximized());
  win.on('maximize', sendMaximized);
  win.on('unmaximize', sendMaximized);

  // Open external links in the system browser, never inside the app. The one window the page may open itself is the
  // terminal popped out of the IDE (popOutTerminal, terminal.ts): a blank page the IDE moves its own terminal into, so
  // the same sessions keep running and printing there.
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (url === 'about:blank' && frameName === 'breeze-terminal') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 900, height: 560, minWidth: 420, minHeight: 240,
          title: 'Terminal - Breeze Code', icon: APP_ICON, backgroundColor: '#1d1d1f', autoHideMenuBar: true,
          titleBarStyle: 'hidden', // the IDE draws its window buttons into the terminal's header (layout.ts)
        },
      };
    }
    openInBrowser(url);
    return { action: 'deny' };
  });
  win.webContents.on('did-create-window', (child, { frameName }) => {
    child.setMenu(null);
    if (frameName === 'breeze-terminal') {
      termPopupWin = child;
      const sendTermMaximized = () => win?.webContents.send('win:termMaximized', child.isMaximized());
      child.on('maximize', sendTermMaximized);
      child.on('unmaximize', sendTermMaximized);
      child.on('closed', () => { if (termPopupWin === child) termPopupWin = null; });
    }
    showTaskbarIcon(child);
    child.webContents.setWindowOpenHandler(({ url }) => { openInBrowser(url); return { action: 'deny' }; });
    child.webContents.on('will-navigate', e => e.preventDefault());
    const closeChild = () => { if (!child.isDestroyed()) child.close(); };
    win?.once('closed', closeChild);
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!isFileUrl(url, APP_PAGE)) e.preventDefault();
  });
  // The box browser's webviews: a web page and nothing more. No preload, no Node, sandboxed, in their own session,
  // and only http(s) addresses (or a blank page) to start from.
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.nodeIntegrationInSubFrames = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
    prefs.webSecurity = true;
    params.partition = BROWSER_PARTITION;
    if (!isBrowserUrl(params.src) && params.src !== 'about:blank') e.preventDefault();
  });
  // A reload or crash drops the renderer's terminal state, so nothing may keep running for it.
  win.webContents.on('did-start-navigation', (_e, _url, _inPlace, isMainFrame) => {
    if (!isMainFrame) return;
    killAllTerms();
    // The popped-out terminal is a page the IDE drew; reloaded, the IDE can't take it back, so it closes.
    if (termPopupWin && !termPopupWin.isDestroyed()) termPopupWin.close();
  });
  // A crashed page comes back by itself: chats still working in main reattach to it (agent:live). Not in a loop.
  let lastCrash = 0;
  win.webContents.on('render-process-gone', (_e, d) => {
    killAllTerms();
    if (d.reason !== 'clean-exit') log.write(`PAGE GONE ${d.reason} code=${d.exitCode}`);
    if (d.reason === 'clean-exit' || Date.now() - lastCrash < 10_000) return;
    lastCrash = Date.now();
    win?.webContents.reload();
  });
  // Errors on the page, which nothing else would see in an installed copy.
  win.webContents.on('console-message', e => { if (e.level === 'error') log.write(`page: ${e.message.slice(0, 2000)} (${e.sourceId.split('/').pop()}:${e.lineNumber})`); });
  watchHangs(win);
  // Terminal windows belong to this one: they close with it.
  // With the agentic-tasks tray up, closing hides the window: schedules and triggers keep running.
  win.on('close', e => { hideToTray(e); });
  win.on('closed', () => { win = null; vibeView = null; splash?.destroy(); stopWatching(); stopLiveServer(); killAllTerms(); for (const t of termWins.values()) t.win.close(); });
}

// A frozen page (long-running JavaScript) writes what it was doing to breeze.log in the user data folder: when it
// froze, the JavaScript call stack at that moment, and the renderer's memory. After 10 seconds it asks whether to
// wait or reload; a reload crashes the stuck renderer, and render-process-gone above brings the page back, with
// chats still running in main reattaching to it.
const hangLog = (line: string) => log.write(line);
function watchHangs(w: BrowserWindow): void {
  let since = 0;
  let asked: ReturnType<typeof setTimeout> | null = null;
  w.webContents.on('unresponsive', async () => {
    if (since) return;
    since = Date.now();
    const pid = w.webContents.getOSProcessId();
    const mem = app.getAppMetrics().find(m => m.pid === pid)?.memory;
    hangLog(`UNRESPONSIVE pid=${pid} workingSetMB=${mem ? Math.round(mem.workingSetSize / 1024) : '?'} url=${w.webContents.getURL()}`);
    // Resolves only once JavaScript is running in the frame; a timeout keeps a stuck promise from holding anything.
    const stack = await Promise.race([
      w.webContents.mainFrame.collectJavaScriptCallStack().catch(e => `stack error: ${e?.message ?? e}`),
      new Promise<string>(r => setTimeout(() => r('stack: timed out'), 5000)),
    ]);
    hangLog(`STACK\n${stack ?? 'stack: unavailable (no Document-Policy include-js-call-stacks-in-crash-reports)'}`);
    asked = setTimeout(async () => {
      asked = null;
      if (!since || w.isDestroyed()) return;
      const { response } = await dialog.showMessageBox(w, {
        type: 'warning', buttons: ['Wait', 'Reload window'], defaultId: 0, cancelId: 0, noLink: true,
        title: 'Breeze Code', message: 'Breeze Code is not responding.',
        detail: `What it was doing is saved in ${log.file}. Reloading keeps running chats, but unsaved edits may be lost.`,
      });
      if (response === 1 && since && !w.isDestroyed()) { hangLog('RELOAD by user'); w.webContents.forcefullyCrashRenderer(); }
    }, 10_000);
  });
  w.webContents.on('responsive', () => {
    if (!since) return;
    hangLog(`RESPONSIVE after ${((Date.now() - since) / 1000).toFixed(1)}s`);
    since = 0;
    if (asked) { clearTimeout(asked); asked = null; }
  });
  w.webContents.on('render-process-gone', () => { since = 0; if (asked) { clearTimeout(asked); asked = null; } });
}
// collectJavaScriptCallStack only works on pages that opt in with this Document-Policy header.
// Best effort: without it the log still has the time and memory, only not the stack.
function allowHangStacks(): void {
  try {
    session.defaultSession.webRequest.onHeadersReceived({ urls: ['file:///*'] }, (d, cb) => {
      cb({ responseHeaders: { ...d.responseHeaders, 'Document-Policy': ['include-js-call-stacks-in-crash-reports'] } });
    });
  } catch (e) { logError('hang stacks')(e); }
}

// An app opened from Finder or the Dock gets only /usr/bin:/bin:…, so Homebrew, npm and the agent CLIs would be
// missing. Ask the user's login shell for its PATH once, before anything is looked up or started.
function adoptShellPath(): void {
  if (process.platform !== 'darwin') return;
  try {
    // An interactive shell ignores SIGTERM, so a start-up file that hangs needs SIGKILL.
    const out = execFileSync(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "__BZ__%s__BZ__" "$PATH"'],
      { encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'ignore'] });
    const found = /__BZ__(.*?)__BZ__/.exec(out)?.[1];
    if (found) process.env.PATH = mergePath(found, process.env.PATH, 'darwin');
  } catch (e) { logError('shell PATH')(e); }
}

// Windows draws the taskbar button from the app's user model id, which in development is electron.exe, so the
// button showed Electron's atom instead of Breeze. setAppDetails points that id at our icon; it wants an .ico,
// so one is written once (a PNG inside an ICO wrapper) into the user data folder.
function showTaskbarIcon(w: BrowserWindow, icon = APP_ICON): void {
  if (!isWin) return;
  try {
    const png = nativeImage.createFromPath(icon).resize({ width: 256, height: 256, quality: 'best' }).toPNG();
    const ico = path.join(app.getPath('userData'), `${path.basename(icon, '.png')}.ico`);
    if (!fs.existsSync(ico) || fs.statSync(ico).mtimeMs < fs.statSync(icon).mtimeMs) {
      const head = Buffer.alloc(22);
      head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); // ICO, one image
      head.writeUInt8(0, 6); head.writeUInt8(0, 7); // 0 = 256 px
      head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); // planes, bits per pixel
      head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
      fs.writeFileSync(ico, Buffer.concat([head, png]));
    }
    w.setIcon(nativeImage.createFromBuffer(png));
    // The window gets its own id: with the process id (electron.exe's path in development) Windows looks the
    // icon up from that exe. A separate id plus the relaunch icon makes the taskbar button use ours.
    w.setAppDetails({ appId: app.isPackaged ? 'com.breeze.ide' : 'com.breeze.ide.dev', appIconPath: ico, appIconIndex: 0, relaunchDisplayName: 'Breeze Code' });
  } catch (e) { logError('taskbar icon')(e); }
}

// The preview is served from its own scheme (previewServer.js): a sandboxed frame can't load file:// pages' assets.
protocol.registerSchemesAsPrivileged([{ scheme: PREVIEW_SCHEME, privileges: PREVIEW_PRIVILEGES }]);

async function startApp() {
  await app.whenReady();
  protocol.handle(PREVIEW_SCHEME, createPreviewHandler(resolveIn));
  fsp.rm(UNDO_DIR, { recursive: true, force: true }).catch(logError('undo dir')); // last session's undo copies
  // The menu bar is drawn in HTML; the native one would only duplicate it. macOS is the exception: without an app
  // and an Edit menu, Cmd+Q, Cmd+C and Cmd+V do nothing there.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
  adoptShellPath();
  if (process.platform === 'darwin') app.dock?.setIcon(APP_ICON);
  // Windows only shows notifications (Vibe Mode's "your code is ready") for an app with a user model id.
  if (isWin) app.setAppUserModelId(app.isPackaged ? 'com.breeze.ide' : process.execPath);
  power.watch(powerMonitor); // on-battery / on-ac reach the page live
  applyPower(power.state());
  allowHangStacks();
  createWindow();
  try { await getTools(); } catch (e) { logError('toolchains')(e); }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
  configureAutoUpdater();
}
startApp().catch(logError('startup'));

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/* ================= Paths ================= */
// resolveUnder (guard.js) refuses anything that leaves the folder, by `..` or through a link.
function resolveIn(rel = '') {
  if (!root) throw new Error('No folder is open');
  return resolveUnder(root, rel);
}
const relTo = (base: string, abs: string) => path.relative(base, abs).split(path.sep).join('/');
const toRel = (abs: string) => relTo(root!, abs);
// Breeze Space chats work here when no project folder is open.
function boxDir() {
  const dir = path.join(app.getPath('documents'), 'Breeze Space');
  // The folder used to be called Breeze Box: chats started there keep their files.
  const old = path.join(app.getPath('documents'), 'Breeze Box');
  if (fs.existsSync(old) && !fs.existsSync(dir)) { try { fs.renameSync(old, dir); } catch { /* in use: start a new folder, the old one stays */ } }
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
// "No Folder": the Agent Board opened without a project. The agents need somewhere to work and the chats somewhere to
// be filed, so it is a folder in Breeze's own app data, out of the person's way; the page names it "No Folder"
// (setRoot's name). It is kept off the Recent list (fs:recent, setRoot).
const noFolderPath = () => path.join(app.getPath('userData'), 'board-chats');
function noFolderDir() {
  const dir = noFolderPath();
  // It was Documents/Breeze/No Folder at first: moved here, its project id goes with it, so its chats follow (followMove).
  const old = path.join(app.getPath('documents'), 'Breeze', 'No Folder');
  if (fs.existsSync(old) && !fs.existsSync(dir)) {
    try { fs.renameSync(old, dir); fs.rmdirSync(path.dirname(old)); } catch { /* in use, or Documents/Breeze has more in it */ }
  }
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
const isNoFolder = (dir: string) => samePath(dir, noFolderPath());

// While others are in the host's session, leaving the shared folder ends it for them, so it asks first. False: stay.
async function mayLeaveFolder(dir: string | null): Promise<boolean> {
  const n = collab.guests();
  if (!n || !win || !root || (dir && samePath(root, dir))) return true;
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning', title: 'End the session?',
    message: `${n === 1 ? 'Someone is' : `${n} people are`} in your session.`,
    detail: `Leaving ${path.basename(root)} ends the session for everyone. Edits that aren't saved yet in files you don't have open are lost.`,
    buttons: ['End session and leave', 'Stay'], defaultId: 1, cancelId: 1, noLink: true,
  });
  return response === 0;
}
const STAYED = 'You stayed in the shared folder';
// alone: a file was opened on its own, so the page's tree shows only the open files, not this whole folder.
async function setRoot(dir: string, alone = false, asked = false) {
  const st = await fsp.stat(dir);
  if (!st.isDirectory()) throw new Error('Not a folder');
  if (!asked && !(await mayLeaveFolder(dir))) throw new Error(STAYED);
  if (root !== dir) { stopLiveServer(); stopTeams(); lsp.stopAll(); kernels.stopAll(); closeAllDocs(); stopDebug(); }
  // Not at start-up: an invite link may have joined a session before the last folder is back.
  if (folderRestored && (!root || !samePath(root, dir))) collab.folderChanged();
  root = dir;
  solo = alone;
  termCwd = dir;
  const movedFrom = followMove(dir);
  openBrainFolder(dir);
  watchAwayBoards();
  const saved = loadState();
  const noFolder = isNoFolder(dir);
  const recent = noFolder ? (saved.recent || []) : [dir, ...(saved.recent || []).filter((r: string) => r !== dir)].slice(0, 10);
  // When each recent folder was last opened, for the Home screen's "2h ago".
  const recentAt = Object.fromEntries(recent.map((r: string) => [r, r === dir ? Date.now() : saved.recentAt?.[r] ?? null]));
  saveState({ lastRoot: dir, lastSolo: alone, recent, recentAt });
  startWatching();
  // Worktrees a crash left behind from resolving a pull request's conflicts in this folder.
  for (const [id, c] of conflictSessions) if (path.resolve(c.session.repoDir) === path.resolve(dir)) conflictSessions.delete(id); // pruned just below
  // A Resolve started right after waits for this (conflictPrunes), so the prune can't remove its fresh worktree.
  const prune = Promise.resolve().then(() => prconflict.pruneConflicts({ run: runGitIn, hooksDir: noHooksDir(), repoDir: dir, worktreesDir: conflictWorktrees() })).catch(() => {}).finally(() => { if (conflictPrunes.get(dir) === prune) conflictPrunes.delete(dir); });
  conflictPrunes.set(dir, prune);
  return { root: dir, name: noFolder ? 'No Folder' : path.basename(dir), ...(alone ? { solo: true } : {}), ...(noFolder ? { noFolder: true } : {}), ...(movedFrom.length ? { movedFrom } : {}) };
}

// The folder was renamed or moved since it was last opened (projectmove.ts): what Breeze kept under the old paths
// follows it here. The page moves its own chats and settings when setRoot's answer carries `movedFrom`.
// breeze-state.json's `projects` (project id -> path) is where this install last saw each project.
function followMove(dir: string): string[] {
  const st = loadState();
  const projects: Record<string, string> = st.projects && typeof st.projects === 'object' ? st.projects : {};
  const { id, moved } = noteOpened(dir, k => (typeof projects[k] === 'string' ? projects[k] : undefined));
  if (id && projects[id] !== dir) saveState({ projects: { ...projects, [id]: dir } });
  const step = (what: string, run: () => unknown) => { try { run(); } catch (e) { logError(`moving ${what}`)(e); } };
  for (const from of moved) {
    step('second brain', () => secondBrain.moveFolder(from, dir));
    step('agent memory', () => agentMemory.moveScope(from, dir));
    step('Claude Code sessions', () => copyClaudeSessions(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects'), from, dir));
    step('local agent sessions', () => moveLlmSessions(LLM_SESSION_DIR, from, dir));
    step('agent tasks', () => {
      let n = 0;
      for (const t of agentCore.list()) { const p = movedPath(t.project, from, dir); if (p) { t.project = p; n++; } }
      if (n) saveTasks(agentCore.list());
    });
    step('recent folders', () => { const s2 = loadState(); saveState(moveRecent(s2.recent || [], s2.recentAt, from, dir)); });
  }
  return moved;
}

// The Agent Board's side bar lists chats by folder. For each folder it names, this says whether it is still there:
// one that was renamed (same parent, its .breezecode/project.json id found next door) is followed like one opened
// at its new path, so its chats, second brain and sessions move; one that can't be found is reported as gone.
const folderScans = new Map<string, string | null>(); // old path -> where it was found next door (null: nowhere), for this session
const stillThere = (p: string) => fsp.stat(p).then(() => true, () => false);
handle('folders:check', async (_e, list) => {
  const paths = (Array.isArray(list) ? list : []).filter((p): p is string => typeof p === 'string' && p.length > 0 && path.isAbsolute(p)).slice(0, 200);
  const projects: Record<string, string> = (() => { const p = loadState().projects; return p && typeof p === 'object' ? p : {}; })();
  const moved: [string, string][] = [], gone: string[] = [];
  for (const old of paths) {
    if (await stillThere(old)) { folderScans.delete(old); continue; }
    let to = folderScans.get(old) ?? null;
    if (to && !(await stillThere(to))) to = null;
    if (!to && !folderScans.has(old)) {
      const id = Object.keys(projects).find(k => typeof projects[k] === 'string' && scopeOf(projects[k]) === scopeOf(old));
      if (id) {
        try {
          for (const e of (await fsp.readdir(path.dirname(old), { withFileTypes: true })).slice(0, 2000)) {
            const dir = path.join(path.dirname(old), e.name);
            if (e.isDirectory() && readMarker(dir)?.id === id) { to = dir; break; }
          }
        } catch { /* the parent is gone too */ }
      }
      if (!to) folderScans.set(old, null); // not looked for again until Breeze restarts
    }
    if (to) {
      try { followMove(to); moved.push([old, to]); folderScans.delete(old); continue; } catch (err) { logError('following a renamed folder')(err); }
    }
    gone.push(old);
  }
  return { moved, gone };
});

/* ================= Watching ================= */
// Watches `dir` and everything in it through the Rust engine (the project engine, searchEngine), which drops
// IGNORED_DIRS before they reach Electron, or through fs.watch when the engine can't. `changed(rel)` hears each changed
// path ('/' between parts); `lost(err)` is called once if the watch ends on its own. Neither is called after close().
function watchFolder(dir: string, changed: (rel: string) => void, lost: (err: Error) => void): { close(): void } {
  let closed = false;
  let stop: (() => void) | null = null;
  const end = (err: Error) => { if (closed) return; closed = true; stop?.(); lost(err); };
  const viaNode = () => {
    try {
      const w = fs.watch(dir, { recursive: true }, (_type: string, file: string | null) => {
        if (file && !closed) changed(String(file).split(path.sep).join('/'));
      });
      stop = () => w.close();
      w.on('error', end);
    } catch (err) { end(err as Error); }
  };
  searchEngine().watch(dir, [...IGNORED_DIRS], { changed: paths => { if (!closed) for (const p of paths) changed(p); }, lost: end })
    .then(s => { if (closed) s(); else stop = s; }, () => { if (!closed) viaNode(); });
  return { close: () => { closed = true; stop?.(); } };
}
function startWatching(retried = false): void {
  stopWatching();
  let pending = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  const w = watchFolder(root!, rel => {
    // Build output and dependencies change in bursts nobody is looking at (the file list skips them too).
    if (rel.split('/').some(part => IGNORED_DIRS.has(part))) return;
    if (rel === BRAIN_DIR || rel.startsWith(`${BRAIN_DIR}/`)) return; // Breeze's own writes to the second brain
    boards.find(root)?.diskChanged(rel); // a box's shell command may have written it (the board tells whose)
    pending.add(rel);
    clearTimeout(timer);
    timer = setTimeout(() => {
      const changed = [...pending];
      win?.webContents.send('fs:changed', changed);
      if (root) for (const rel of changed.slice(0, 20)) agentTrigger({ kind: 'save', project: root, path: rel });
      notifyLiveClients(changed);
      collabFilesChanged?.(changed); // a new, changed or deleted file reaches session guests
      pending = new Set();
    }, 60);
  }, err => {
    if (watcher !== w) return;
    stopWatching();
    // Try once more (a busy disk, a renamed folder or an engine that stopped can end a watch), then tell the user.
    // Some file systems can't be watched at all; Refresh still works.
    if (!retried && root) setTimeout(() => { if (root && !watcher) startWatching(true); }, 1000);
    else watchLost(err);
  });
  watcher = w;
}
function watchLost(err: any): void {
  logError('watch')(err);
  win?.webContents.send('fs:watchLost', err?.message ?? String(err));
}
function stopWatching() { watcher?.close(); watcher = null; }

/* ================= Live Share ================= */
// A deliberately small local-only static server (liveserver.ts). Files are read on each request, so browser refreshes
// always see the current on-disk project state; connected pages receive a reload event after edits.
const LIVE_PORT = 2026;
const LIVE_URL = `http://127.0.0.1:${LIVE_PORT}/`;
function notifyLiveClients(changed: string[]): void {
  if (!liveClients.size) return;
  const body = `data: ${JSON.stringify({ changed })}\n\n`;
  for (const res of liveClients) res.write(body);
}
function stopLiveServer() {
  for (const res of liveClients) {
    try { res.end(); } catch {}
  }
  liveClients.clear();
  if (liveServer) {
    try {
      if (typeof liveServer.closeAllConnections === 'function') {
        liveServer.closeAllConnections();
      }
    } catch {}
    try {
      liveServer.close();
    } catch {}
  }
  liveServer = null;
  liveRoot = null;
}
async function findLiveIndex(dir: string | null = root): Promise<string | null> {
  if (!dir) return null;
  let entries: fs.Dirent[];
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return null; }
  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const index = entries.find(entry => entry.isFile() && entry.name === 'index.html');
  if (index) return path.join(dir, index.name);
  for (const entry of entries) {
    if (!entry.isDirectory() || IGNORED_DIRS.has(entry.name)) continue;
    const nested: string | null = await findLiveIndex(path.join(dir, entry.name));
    if (nested) return nested;
  }
  return null;
}
// The address to open: the index.html's folder under the server address.
async function liveIndexUrl() {
  const base = LIVE_URL;
  const index = await findLiveIndex();
  return index ? new URL(`${relTo(root!, index).replace(/index\.html$/, '')}`, base).href : base;
}
async function hasLiveIndex() {
  return !!(await findLiveIndex());
}
async function startLiveServer() {
  const index = await findLiveIndex();
  if (!index) throw new Error('Live Share needs an index.html file in the project');
  liveRoot = root;
  if (!liveServer) {
    const serve = createLiveHandler({
      port: LIVE_PORT, root: () => liveRoot,
      addClient: res => { liveClients.add(res); res.on('close', () => liveClients.delete(res)); },
    });
    const server = liveServer = http.createServer((req, res) => { void serve(req, res); });
    await new Promise<void>((resolve, reject) => {
      const fail = (err: Error) => { liveServer?.off('listening', ready); liveServer = null; reject(err); };
      const ready = () => { liveServer?.off('error', fail); resolve(); };
      server.once('error', fail);
      server.once('listening', ready);
      server.listen(LIVE_PORT, '127.0.0.1');
    });
  }
  const url = await liveIndexUrl();
  openInBrowser(url);
  return { url, running: true };
}

/* ================= File system IPC ================= */
// Folders first, then names A–Z.
function byDirThenName(a: { dir: boolean; name: string }, b: { dir: boolean; name: string }): number {
  if (a.dir !== b.dir) return a.dir ? -1 : 1;
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
}

handle('fs:openFolder', async () => {
  const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  return setRoot(r.filePaths[0]);
});

// Asks where to create a new project folder (its name is typed in the dialog), creates it and opens it.
handle('fs:createFolder', async () => {
  const r = await dialog.showSaveDialog(win!, {
    title: 'Create a new project', buttonLabel: 'Create',
    defaultPath: path.join(app.getPath('documents'), 'my-breeze-project'),
    properties: ['createDirectory', 'showOverwriteConfirmation'],
  });
  if (r.canceled || !r.filePath) return null;
  if (fs.existsSync(r.filePath)) {
    const inside = await fsp.readdir(r.filePath).catch(() => ['(a file)']);
    if (inside.length) throw new Error(`${path.basename(r.filePath)} already exists and isn't empty — pick another name`);
  }
  if (!(await mayLeaveFolder(r.filePath))) return null;
  await fsp.mkdir(r.filePath, { recursive: true });
  return setRoot(r.filePath, false, true);
});

// Opens one file. Inside the open project it opens there; anywhere else its folder becomes the project, as when a
// file is opened from Explorer.
handle('fs:openFile', async () => {
  const r = await dialog.showOpenDialog(win!, { properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const { dir, file, solo: alone } = placeLaunch({ abs: r.filePaths[0], isDir: false }, root, solo);
  return { ...(await setRoot(dir, alone)), open: file, launched: true };
});

// Saves a file written in an untitled tab: asks where (the name it was given comes filled in), writes its text there
// and opens it the same way. The dialog itself asks before replacing a file that already exists.
handle('fs:newFile', async (_e, name, text) => {
  const r = await dialog.showSaveDialog(win!, {
    title: 'Save the new file', buttonLabel: 'Save',
    defaultPath: path.join(root ?? app.getPath('documents'), path.basename(String(name || 'untitled.txt'))),
    properties: ['createDirectory', 'showOverwriteConfirmation'],
  });
  if (r.canceled || !r.filePath) return null;
  const { dir, file, solo: alone } = placeLaunch({ abs: r.filePath, isDir: false }, root, solo);
  if (!(await mayLeaveFolder(dir))) return null;
  const body = String(text ?? '');
  if (isDocFile(r.filePath)) await fsp.writeFile(r.filePath, body.trim() ? textToDocFile(r.filePath, body, null) : blankDocFile(r.filePath));
  else await fsp.writeFile(r.filePath, body, 'utf8');
  return { ...(await setRoot(dir, alone, true)), open: file, launched: true };
});

handle('fs:restore', async () => {
  const { lastRoot, lastSolo } = loadState();
  try {
    try { const opened = await openLaunch(lastRoot, !!lastSolo); if (opened) return opened; } catch (e) { logError('open from Explorer')(e); }
    if (!lastRoot) return null;
    try { return await setRoot(lastRoot, !!lastSolo); } catch { saveState({ lastRoot: null }); return null; }
  } finally { folderRestored = true; }
});

handle('fs:openLaunch', () => openLaunch(root, solo));

handle('fs:closeFolder', async () => {
  if (!(await mayLeaveFolder(null))) return false;
  collab.folderChanged();
  root = null; solo = false; termCwd = os.homedir(); stopWatching(); stopLiveServer(); stopTeams(); watchAwayBoards(); lsp.stopAll(); kernels.stopAll(); closeAllDocs(); stopDebug(); saveState({ lastRoot: null });
  return true;
});

// Opens "No Folder" (noFolderDir) as the project: Home's Agent Board button, with no project of the person's own.
handle('fs:openNoFolder', () => setRoot(noFolderDir()));

// Async: a recent folder on a sleeping network drive or an unplugged disk made the sync check hang the whole main process.
handle('fs:recent', async () => {
  const st = loadState();
  return Promise.all((st.recent || []).filter(p => !isNoFolder(p)).map(async p => ({ path: p, name: path.basename(p), openedAt: st.recentAt?.[p] ?? null, missing: !(await fsp.access(p).then(() => true, () => false)) })));
});

handle('fs:forgetRecent', (_e, dir) => {
  const st = loadState();
  const recentAt = { ...st.recentAt };
  delete recentAt[dir];
  saveState({ recent: (st.recent || []).filter(r => r !== dir), recentAt });
});

// Clones a Git repository (Home's Clone Repository): asks which folder to put it in, clones it into a new subfolder
// named after the repository, and opens that. Only https, ssh and git@host:path addresses; nothing that git could
// read as an option or a local or helper-run transport. A github.com clone carries the signed-in GitHub account's
// token as an auth header (through the environment, so it isn't in the process list or saved in .git/config), so
// private repositories work too.
const CLONE_URL = /^(https?:\/\/[^\s]+|ssh:\/\/[^\s]+|[\w.-]+@[\w.-]+:[^\s]+)$/i;
handle('fs:clone', async (_e, url) => {
  url = typeof url === 'string' ? url.trim() : '';
  if (!CLONE_URL.test(url) || url.startsWith('-')) throw new Error('That doesn\'t look like a repository address. Try https://github.com/owner/repo');
  const name = (url.replace(/[/\\]+$/, '').split(/[/:]/).pop() || '').replace(/\.git$/i, '').replace(/[/\\:*?"<>|]/g, '-').replace(/^\.+$/, '') || 'repository';
  const r = await dialog.showOpenDialog(win!, {
    title: `Where should ${name} go?`, buttonLabel: 'Clone here',
    defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const taken = async (d: string) => fs.existsSync(d) && (await fsp.readdir(d).catch(() => ['(a file)'])).length > 0;
  let dir = path.join(r.filePaths[0], name);
  let n = 2;
  while (await taken(dir)) dir = path.join(r.filePaths[0], `${name} (${n++})`);
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  if (/^https:\/\/github\.com\//i.test(url)) {
    const { accounts, active } = accountsState();
    const acct = accounts.find(a => accountId(a) === active && a.provider === 'GitHub') || accounts.find(a => a.provider === 'GitHub');
    const token = acct && await githubToken(accountId(acct));
    if (token) {
      const basic = Buffer.from(`x-access-token:${token}`).toString('base64');
      Object.assign(env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader', GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}` });
    }
  }
  const bin = await gitBin();
  await new Promise<void>((res, rej) => {
    execFile(bin, safeGitArgs(['clone', '--', url, dir]), { cwd: r.filePaths[0], windowsHide: true, timeout: 10 * 60 * 1000, env },
      (err, _out, stderr) => {
        if (!err) return res();
        const msg = (stderr || err.message).trim().split('\n').filter(l => l && !l.startsWith('Cloning into')).pop() || err.message;
        rej(new Error(msg.replace(/^fatal:\s*/, '')));
      });
  });
  // A fresh clone brings no config or hooks from the remote: whatever it has came from the user's own git (templates,
  // git-lfs), so it is trusted as it is now. Anything added later asks.
  try { const risk = await inspectRepo(inspectGit, dir); if (risk && !risk.unreadable && risk.items.length) trustRepo(risk); } catch (e) { logError('clone trust')(e); }
  return setRoot(dir);
});

handle('fs:openRecent', async (_e, dir) => {
  if (typeof dir === 'string' && isNoFolder(dir)) return setRoot(noFolderDir()); // a "No Folder" chat opened from another folder's board
  if (!(loadState().recent || []).includes(dir)) throw new Error('Unknown folder');
  return setRoot(dir);
});

handle('fs:readDir', async (_e, rel) => {
  const entries = await fsp.readdir(resolveIn(rel), { withFileTypes: true });
  return entries.map(d => ({ name: d.name, dir: d.isDirectory() })).sort(byDirThenName);
});

handle('fs:readFile', async (_e, rel) => {
  const abs = resolveIn(rel);
  const st = await fsp.stat(abs);
  // Images are shown from their file URL, so only their size is needed here.
  if (IMAGE_FILE.test(abs)) return { image: true, size: st.size };
  if (VIDEO_FILE.test(abs)) return { video: true, size: st.size };
  // Word, PowerPoint, Excel and PDF files open as their source (officefile.ts); a PDF it can't read opens in the viewer.
  if (isDocFile(abs) && st.size <= MAX_FILE_BYTES) {
    const text = docFileToText(abs, await fsp.readFile(abs));
    if (text != null) return { text, size: st.size, docFile: true };
  }
  if (PDF_FILE.test(abs)) return { pdf: true, size: st.size };
  // Over the limit: a text file opens in the engine, but a binary one (an archive, a disk image) gets the binary note.
  // Only the first few KB are read to tell which.
  if (st.size > MAX_FILE_BYTES) return (await looksBinary(abs)) ? { binary: true, size: st.size } : { tooLarge: true, size: st.size };
  const buf = await fsp.readFile(abs);
  if (buf.subarray(0, 8000).includes(0)) return { binary: true, size: st.size };
  return { text: buf.toString('utf8'), size: st.size };
});

handle('fs:writeFile', async (_e, rel, text) => {
  const abs = resolveIn(rel);
  // An Office file keeps its pictures and other binary parts from the file as it is on disk.
  if (isDocFile(abs)) return fsp.writeFile(abs, textToDocFile(abs, String(text), await fsp.readFile(abs).catch(() => null)));
  await fsp.writeFile(abs, text, 'utf8');
});
handle('fs:docMedia', async (_e, rel) => officeMedia(await fsp.readFile(resolveIn(rel))));

handle('fs:createFile', async (_e, rel) => {
  const abs = resolveIn(rel);
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  // A new Word, Excel, PowerPoint or PDF file starts as a blank document its app opens, not as nothing.
  await fsp.writeFile(abs, isDocFile(abs) ? blankDocFile(abs) : '', { flag: 'wx' });
});

handle('fs:createDir', async (_e, rel) => {
  await fsp.mkdir(resolveIn(rel), { recursive: false });
});

handle('fs:rename', async (_e, from, to) => {
  const src = resolveIn(from), dest = resolveIn(to);
  // A case-only rename (foo.js → Foo.js) finds the file itself at the new name on Windows and macOS.
  if (fs.existsSync(dest) && !(await sameFile(src, dest))) throw new Error('Something with that name already exists');
  await fsp.rename(src, dest);
});
// Explorer's Copy then Paste: a file or a whole folder, never over something that's already there.
handle('fs:copy', async (_e, from, to) => {
  const src = resolveIn(from), dest = resolveIn(to);
  if (dest === src || dest.startsWith(src + path.sep)) throw new Error("A folder can't be pasted inside itself");
  if (fs.existsSync(dest)) throw new Error('Something with that name already exists');
  await fsp.cp(src, dest, { recursive: true, errorOnExist: true, force: false });
});
// Opens the system file manager with the item selected.
handle('fs:reveal', (_e, rel) => { shell.showItemInFolder(resolveIn(rel)); });
async function sameFile(a: string, b: string): Promise<boolean> {
  try {
    const [x, y] = await Promise.all([fsp.stat(a, { bigint: true }), fsp.stat(b, { bigint: true })]);
    return x.dev === y.dev && x.ino === y.ino;
  } catch { return false; }
}

// Deleting moves to the Recycle Bin / Trash so it can be undone. With `keep`, a copy goes to UNDO_DIR first and
// its id comes back, so Ctrl+Z can put it back (Electron can't restore from the Recycle Bin itself).
// shortcut: a huge folder is copied in full before it's deleted; skip the copy above some size if that gets slow.
const UNDO_DIR = path.join(app.getPath('userData'), 'deleted');
handle('fs:trash', async (_e, rel, keep) => {
  if (!rel) throw new Error('Refusing to delete the project folder');
  const abs = resolveIn(rel);
  const id = keep ? crypto.randomUUID() : null;
  if (id) await fsp.cp(abs, path.join(UNDO_DIR, id), { recursive: true });
  await shell.trashItem(abs);
  return id;
});
handle('fs:untrash', async (_e, id, rel) => {
  if (!/^[0-9a-f-]{36}$/.test(String(id))) throw new Error('Nothing to restore');
  const dest = resolveIn(rel);
  if (fs.existsSync(dest)) throw new Error('Something with that name already exists');
  await fsp.cp(path.join(UNDO_DIR, id), dest, { recursive: true, errorOnExist: true, force: false });
});

handle('fs:fileUrl', (_e, rel) => {
  const base = root || boxDir();
  return pathToFileURL(resolveUnder(base, rel)).href;
});

handle('fs:previewUrl', (_e, rel) => {
  resolveIn(rel); // throws when no folder is open or the path leaves the project
  const segments = String(rel).replaceAll('\\', '/').split('/').map(encodeURIComponent).join('/');
  return `${PREVIEW_SCHEME}://project/${segments}`;
});

// Every file under `dir`, skipping build output and dependencies. Folders are read in parallel.
// `budget`: how many more files the whole walk still wants. Folders opened after it runs out aren't read, so a huge
// project stops at the cap instead of being walked to the end and cut. Past the cap, which files make it in depends on
// which folders the disk answered first.
async function listFiles(dir: string, budget = { left: MAX_LISTED_FILES }): Promise<string[]> {
  if (budget.left <= 0) return [];
  let entries: fs.Dirent[];
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return []; } // unreadable folder: skip it
  const files = entries.filter(d => d.isFile()).map(d => path.join(dir, d.name));
  budget.left -= files.length;
  const subdirs = entries.filter(d => d.isDirectory() && !IGNORED_DIRS.has(d.name)).map(d => path.join(dir, d.name));
  const nested = await Promise.all(subdirs.map(d => listFiles(d, budget)));
  return files.concat(...nested).slice(0, MAX_LISTED_FILES);
}

const IMPORT_MAX_BYTES = 50 * 1024 * 1024;
// A dropped file arrives as bytes, so Breeze never reads a path the page names. Never overwrites: a taken name gets " (1)".
handle('fs:import', async (_e, dirRel, name, data) => {
  if (!(data instanceof Uint8Array)) throw new Error('Nothing to save');
  if (data.byteLength > IMPORT_MAX_BYTES) throw new Error(`${path.basename(String(name))} is larger than 50 MB`);
  const base = root || boxDir();
  const target = resolveUnder(base, path.join(String(dirRel || ''), String(name)));
  if (path.relative(base, target).split(path.sep).some(p => /^(?:\.git|git~1)[. ]*$/i.test(p))) throw new Error('Files can’t be dropped into the .git folder');
  await fsp.mkdir(path.dirname(target), { recursive: true });
  const { dir, name: stem, ext } = path.parse(target);
  for (let n = 0; ; n++) {
    const candidate = n ? path.join(dir, `${stem} (${n})${ext}`) : target;
    try { await fsp.writeFile(candidate, data, { flag: 'wx' }); return path.relative(base, candidate).split(path.sep).join('/'); }
    catch (err) { if ((err as NodeJS.ErrnoException).code !== 'EEXIST' || n > 999) throw err; }
  }
});




// A pasted image has no file of its own for an agent to read. It is kept in the temp folder, never in the project, and
// stashes older than a week are removed the next time one is made.
const STASH_DIR = () => path.join(app.getPath('temp'), 'breeze-attachments');
const STASH_TTL = 7 * 24 * 3600e3;
async function pruneStash() {
  let names: string[] = [];
  try { names = await fsp.readdir(STASH_DIR()); } catch { return; }
  await Promise.all(names.map(async n => {
    const p = path.join(STASH_DIR(), n);
    try { if (Date.now() - (await fsp.stat(p)).mtimeMs > STASH_TTL) await fsp.rm(p, { recursive: true, force: true }); } catch { /* in use or gone */ }
  }));
}
handle('fs:stashAttachment', async (_e, name, data) => {
  if (!(data instanceof Uint8Array)) throw new Error('Nothing to attach');
  if (data.byteLength > IMPORT_MAX_BYTES) throw new Error(`${path.basename(String(name))} is larger than 50 MB`);
  const safe = path.basename(String(name || 'attachment')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 120) || 'attachment';
  void pruneStash();
  const dir = path.join(STASH_DIR(), crypto.randomUUID());
  await fsp.mkdir(dir, { recursive: true });
  const target = path.join(dir, safe);
  await fsp.writeFile(target, data);
  return { path: target, url: pathToFileURL(target).href };
});

// The file list and Find in Files run in the Rust engine (walk and grep ops), in a process of their own so a long search
// never holds up a large document. When the engine can't answer (not built, stopped, an error), the JS walk and search
// below give the same result, so neither ever breaks.
handle('fs:listFiles', async () => {
  const base = resolveIn('');
  try { return await searchEngine().walk(base, [...IGNORED_DIRS], MAX_LISTED_FILES); }
  catch { return (await listFiles(base)).map(toRel); }
});

handle('fs:search', async (_e, query, matchCase, regex, filter) => {
  const base = resolveIn('');
  if (!query) return [];
  if (regex || filter) {
    const inFilter = brain.searchFilter(filter);
    return agentSearch(String(query), !!matchCase, !!regex, brain.lineMatcher(query, { regex: !!regex, caseSensitive: !!matchCase }), base, rel => !inFilter(rel));
  }
  if (typeof query === 'string') {
    try { return await searchEngine().grep(base, [...IGNORED_DIRS], MAX_LISTED_FILES, query, !!matchCase, MAX_SEARCH_RESULTS); }
    catch { /* fall back to the JS search */ }
  }
  return searchProject(query, matchCase, base);
});

// The agent's file tools use the same engine: the files under `dir` as `/` paths from it (list_files with a pattern, the
// project map), or the JS walk's when the engine can't answer.
async function projectFiles(dir: string): Promise<string[]> {
  try { return await searchEngine().walk(dir, [...IGNORED_DIRS], MAX_LISTED_FILES); }
  catch { return (await listFiles(dir)).map(f => relTo(dir, f)); }
}
// search_files: the engine walks, `skip` filters the walk here (path filter, blocked files), and the engine searches the
// rest in order, plain text or a JS regex. When the engine can't answer (not built, an older build, an error, or a regex
// it can't run with JS's meaning) `find`, the JS matcher, searches instead, so the result never changes.
async function agentSearch(query: string, matchCase: boolean, regex: boolean, find: (line: string) => number, base: string, skip: (rel: string) => boolean): Promise<SearchHit[]> {
  try {
    const eng = searchEngine();
    const files = (await eng.walk(base, [...IGNORED_DIRS], MAX_LISTED_FILES)).filter(r => !skip(r));
    return await eng.grepFiles(base, files, query, matchCase, regex, MAX_SEARCH_RESULTS);
  } catch {
    return searchFiles(find, base, skip);
  }
}

// A file's text if it is small and not binary, else null.
async function readSearchable(abs: string): Promise<string | null> {
  try {
    const st = await fsp.stat(abs);
    if (st.size > 1024 * 1024) return null;
    const buf = await fsp.readFile(abs);
    return buf.subarray(0, 8000).includes(0) ? null : buf.toString('utf8');
  } catch {
    return null; // deleted or locked while searching
  }
}
// `find(line)` gives the column of a match, or -1.
interface SearchHit { path: string; line: number; col: number; text: string }
function searchText(text: string, rel: string, find: (line: string) => number, results: SearchHit[]): void {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length && results.length < MAX_SEARCH_RESULTS; i++) {
    const col = find(lines[i]);
    if (col !== -1) results.push({ path: rel, line: i, col, text: lines[i].slice(0, 300) });
  }
}
async function searchProject(query: string, matchCase: boolean, base: string = resolveIn(''), skip: (rel: string) => boolean = () => false): Promise<SearchHit[]> {
  if (!query) return [];
  const needle = matchCase ? query : query.toLowerCase();
  return searchFiles(line => (matchCase ? line : line.toLowerCase()).indexOf(needle), base, skip);
}
// Reads files a batch at a time and stops once there are enough results. `skip(rel)` leaves files out.
async function searchFiles(find: (line: string) => number, base: string, skip: (rel: string) => boolean): Promise<SearchHit[]> {
  const files = (await listFiles(base)).filter(f => !skip(relTo(base, f)));
  const results: SearchHit[] = [];
  const batch = async (start: number): Promise<void> => {
    if (start >= files.length || results.length >= MAX_SEARCH_RESULTS) return;
    const texts = await Promise.all(files.slice(start, start + 32).map(readSearchable));
    texts.forEach((text, k) => { if (text != null) searchText(text, relTo(base, files[start + k]), find, results); });
    await batch(start + 32);
  };
  await batch(0);
  return results;
}

/* ================= Text engine (large files) ================= */
// The page reaches large files through the Rust engine (engine.js) by document id. The page is sandboxed, so each
// path goes through resolveIn, each id must be one this session opened, and each argument is checked (docargs.js).
import * as docargs from './docargs';
import { DocRegistry } from './docregistry';
import { Engine } from './engine';
let engine: Engine | null = null; // created on the first doc:open
const docs = new DocRegistry(); // the ids the page may use
const engineExe = () => unpacked(path.join(ROOT, 'runtime', process.platform === 'win32' ? 'breeze-engine.exe' : 'breeze-engine'));
function textEngine(): Engine {
  if (!engine) {
    engine = new Engine({
      exe: engineExe(),
      journalDir: path.join(app.getPath('userData'), 'engine-journal'),
    });
    // A dead engine has lost every document: the page is told, so it can open again what it shows.
    engine.on('down', () => { docs.clear(); win?.webContents.send('doc:down'); });
  }
  return engine;
}
// The id the page sent, if it is valid and open.
function openDocId(id: unknown): number {
  const doc = docargs.docId(id);
  if (!docs.isOpen(doc)) throw new Error("That file isn't open");
  return doc;
}
// Root change or folder close: the documents belong to the old folder. Closing is best effort and nothing waits for it.
function closeAllDocs() {
  const ids = docs.clear();
  if (engine?.running) for (const doc of ids) engine.request('close', { doc }).catch(() => {});
}
handle('doc:open', async (_e, rel) => {
  if (typeof rel !== 'string') throw new Error('Bad request');
  const abs = resolveIn(rel);
  const generation = docs.generation;
  const reply = await textEngine().request('open', { path: abs });
  if (!docs.record(abs, reply.doc, generation)) {
    // The folder changed (or the engine stopped) while the file was opening: it is not this page's to use any more.
    if (engine?.running) engine.request('close', { doc: reply.doc }).catch(() => {});
    throw new Error("That file isn't open");
  }
  return reply;
});
handle('doc:lines', (_e, id, first, count) => {
  const doc = openDocId(id);
  return textEngine().request('lines', { doc, first: docargs.docLine(first), count: docargs.docCount(count) });
});
handle('doc:edit', (_e, id, start, end, text, kind) => {
  const doc = openDocId(id);
  return textEngine().request('edit', { doc, start: docargs.docPos(start), end: docargs.docPos(end), text: docargs.docText(text), kind: docargs.docKind(kind) });
});
handle('doc:undo', (_e, id) => textEngine().request('undo', { doc: openDocId(id) }));
handle('doc:redo', (_e, id) => textEngine().request('redo', { doc: openDocId(id) }));
handle('doc:text', (_e, id, start, end) => {
  const doc = openDocId(id);
  return textEngine().request('text', { doc, start: docargs.docPos(start), end: docargs.docPos(end) });
});
handle('doc:find', (_e, id, query, matchCase, from, backward) => {
  const doc = openDocId(id);
  return textEngine().request('find', { doc, query: docargs.docQuery(query), matchCase: matchCase === true, from: docargs.docPos(from), backward: backward === true });
});
handle('doc:count', (_e, id, query, matchCase) => {
  const doc = openDocId(id);
  return textEngine().request('count', { doc, query: docargs.docQuery(query), matchCase: matchCase === true });
});
handle('doc:findAll', (_e, id, query, matchCase, limit) => {
  const doc = openDocId(id);
  return textEngine().request('findAll', { doc, query: docargs.docQuery(query), matchCase: matchCase === true, limit: docargs.docHitLimit(limit) });
});
handle('doc:replaceAll', (_e, id, query, matchCase, replacement) => {
  const doc = openDocId(id);
  return textEngine().request('replaceAll', { doc, query: docargs.docQuery(query), matchCase: matchCase === true, with: docargs.docText(replacement) });
});
handle('doc:lint', (_e, id, kind) => textEngine().request('lint', { doc: openDocId(id), kind: docargs.docLintKind(kind) }));
handle('doc:hlDefine', (_e, lexers) => textEngine().request('hlDefine', { lexers: docargs.docLexers(lexers) }));
handle('doc:tokens', (_e, id, lexer, first, count, exact) => textEngine().request('tokens',
  { doc: openDocId(id), lexer: docargs.docLexer(lexer), first: docargs.docLine(first), count: docargs.docCount(count), exact: exact === true }));
handle('doc:save', (_e, id) => textEngine().request('save', { doc: openDocId(id) }));
handle('doc:changed', (_e, id) => textEngine().request('changed', { doc: openDocId(id) }));
handle('doc:reload', (_e, id) => textEngine().request('reload', { doc: openDocId(id) }));
handle('doc:close', async (_e, id) => {
  const doc = openDocId(id);
  await textEngine().request('close', { doc });
  docs.forget(doc);
});
// The same engine program for fs:listFiles, fs:search, the agents' file tools, folder watching (watchFolder) and the second
// brain's links, without a crash journal (it holds no documents).
let projectEngine: Engine | null = null;
function searchEngine(): Engine {
  if (!projectEngine) projectEngine = new Engine({ exe: engineExe(), journalDir: '', args: [] });
  return projectEngine;
}
app.on('will-quit', () => { engine?.stop(); projectEngine?.stop(); });

/* ================= Syntax check (JavaScript / TypeScript) ================= */
// V8 compiles the code into a function that is never called, so this only finds syntax errors.
// Returns { ok: true }, the first error as { line, col, len, msg, eof } (0-based), or null when it can't tell.
const MODULE_SYNTAX = [/^[ \t]*import\s*[\w$*{'"]/m, /^[ \t]*export\b/m, /\bimport\.meta\b/];
const MODULE_WRAP = '(async function(){"use strict";';
const blank = (s: string) => s.replaceAll(/[^\n]/g, ' ');

// The end of an `import … from '…'` or `export … from '…'` statement starting at `from`, or -1.
function statementEnd(code: string, from: number): number {
  let i = from;
  const brace = code.indexOf('{', i);
  const quote = code.slice(i).search(/["']/) + i;
  if (brace !== -1 && brace < quote) i = code.indexOf('}', brace) + 1;
  const q = code.slice(i).search(/["']|;|\n\s*\n/);
  if (q === -1 || !/["']/.test(code[i + q])) return i; // `export { a, b };` with no module
  const open = i + q, close = code.indexOf(code[open], open + 1);
  if (close === -1) return -1;
  let end = close + 1;
  const attrs = /^\s*(?:with|assert)\s*\{[^}]*\}/.exec(code.slice(end));
  if (attrs) end += attrs[0].length;
  return code[end] === ';' ? end + 1 : end;
}
// Blank out import/export syntax (same length, same lines) so module code parses inside a function.
function moduleAsScript(code: string): string {
  const chars = [...code];
  const wipe = (from: number, to: number) => { for (let k = from; k < to; k++) if (chars[k] !== '\n') chars[k] = ' '; };
  if (code.startsWith('#!')) wipe(0, code.indexOf('\n') === -1 ? code.length : code.indexOf('\n'));
  for (const m of code.matchAll(/^[ \t]*import\b(?![ \t]*[.(])/gm)) {
    const end = statementEnd(code, m.index! + m[0].length);
    if (end > 0) wipe(m.index!, end);
  }
  for (const m of code.matchAll(/^[ \t]*export[ \t]*(?=[*{])/gm)) {
    const end = statementEnd(code, m.index! + m[0].length);
    if (end > 0) wipe(m.index!, end);
  }
  return chars.join('')
    .replaceAll(/\bimport\.meta\b/g, 'Object.meta')
    .replaceAll(/^([ \t]*)export[ \t]+default\b/gm, (m: string, ind: string) => ind + 'void' + ' '.repeat(m.length - ind.length - 4))
    .replaceAll(/^[ \t]*export[ \t]+(?=(?:async[ \t]+)?function\b|class\b|const\b|let\b|var\b)/gm, blank);
}

// V8 and Node's TypeScript stripper both report "<file>:LINE", the source line(s), then a row of carets.
interface SyntaxInfo { line: number; col: number; len: number; msg: string; eof: boolean }
function syntaxError(e: Error, code: string, shift: number): SyntaxInfo | null {
  const rows = String(e.stack || '').split('\n');
  const line = Number(rows[0].slice(rows[0].lastIndexOf(':') + 1)) - 1;
  if (!Number.isInteger(line) || line < 0) return null;
  const caret = rows.slice(1, 6).find(r => r.trim() && /^\^+$/.test(r.trim())) || '';
  const lines = code.split('\n');
  const eof = line >= lines.length || /end of input/i.test(e.message);
  if (line >= lines.length) return { line: lines.length - 1, col: lines.at(-1)!.length, len: 1, msg: 'Unexpected end of input', eof };
  const col = Math.max(0, caret.indexOf('^') - (line === 0 ? shift : 0));
  return { line, col, len: Math.max(1, caret.trim().length), msg: e.message, eof };
}
// Types are blanked out in place (same positions); enums and namespaces need a real compiler, so those return null.
function stripTypes(code: string): { src?: string; error?: SyntaxInfo | null } {
  try { return { src: nodeModule.stripTypeScriptTypes(code, { mode: 'strip' }) }; }
  catch (e) { return { error: (e as NodeJS.ErrnoException).code === 'ERR_INVALID_TYPESCRIPT_SYNTAX' ? syntaxError(e as Error, code, 0) : null }; }
}
function syntaxCheck(code: string, ext: string): { ok: true } | SyntaxInfo | null | undefined {
  let src = code;
  if (/^[mc]?ts$/.test(ext)) {
    const r = stripTypes(code);
    if (!r.src) return r.error;
    src = r.src;
  }
  const isModule = /^m[jt]s$/.test(ext) || MODULE_SYNTAX.some(re => re.test(src));
  if (isModule) src = `${MODULE_WRAP}${moduleAsScript(src)}\n})`;
  try {
    vm.compileFunction(src, [], { filename: 'check' });
    return { ok: true };
  } catch (e) {
    if (!(e instanceof SyntaxError)) return null;
    if (e.message === "Unexpected token '<'" && /^[mc]?js$/.test(ext)) return null; // probably JSX in a .js file
    return syntaxError(e, code, isModule ? MODULE_WRAP.length : 0);
  }
}
handle('lint:check', (_e, code, ext) => (typeof code === 'string' && code.length <= 400000 ? syntaxCheck(code, String(ext)) : null));

/* ================= Terminal ================= */
let nextTermId = 1;
handle('term:cwd', () => termCwd);

const unquote = (s: string) => (s.length > 1 && (s[0] === '"' || s[0] === "'") && s.at(-1) === s[0] ? s.slice(1, -1) : s);
// "cd somewhere" changes the terminal's folder instead of running in a shell that exits right away. Returns null for
// any other command, { error } for a folder that isn't there, or { cwd } with the new folder.
function changeDir(command: string, from: string): { cwd?: string; error?: string } | null {
  const t = command.trim();
  if (!/^cd(?:\s|$)/i.test(t) || /[;|\n]|&&/.test(t)) return null; // "cd x && npm start" is the shell's to run
  const arg = unquote(t.slice(2).trim());
  // ~ and ~/… are the home folder, as in a shell (cmd.exe has no ~, but nobody means a folder named "~").
  const home = arg === '~' || /^~[\\/]/.test(arg) ? path.join(os.homedir(), arg.slice(1)) : arg;
  const target = home ? path.resolve(from, home) : os.homedir();
  if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
    return { error: process.platform === 'win32' ? `The system cannot find the path specified: ${target}` : `cd: no such directory: ${target}` };
  }
  return { cwd: target };
}
// Runs one command line in a shell, streaming its output to `send` and its exit code to `onExit`.
async function spawnCommand(command: string, cwd: string, send: (text: string) => void, onExit: (code: number | null) => void): Promise<ChildProcess> {
  const { tools, pathValue } = await getTools();
  const env = toolEnv(process.env, [...tools.binDirs, ...agentDirs()], process.platform, pathValue);
  env.FORCE_COLOR = '1';
  env.NPM_CONFIG_COLOR = 'always';
  let child: ChildProcessWithoutNullStreams;
  const shellPath = tools.pwsh?.path || 'powershell.exe';
  const installs = process.platform === 'win32'
    ? neededInstalls(command, program => program === 'python' && tools.python ? true
      // WindowsApps holds Store stubs: a python.exe there that only opens the Store
      : !!findOnPath([program], program === 'python' ? pathValue.split(';').filter(d => !/\\WindowsApps\\?$/i.test(d)).join(';') : pathValue))
    : [];
  if (process.platform !== 'win32' || (!installs.length && useCmd(command, /pwsh(?:\.exe)?$/i.test(shellPath)))) {
    child = spawn(command, { shell: true, cwd, env, windowsHide: true });
  } else {
    child = spawn(shellPath, ['-NoLogo', '-NoProfile', '-Command', psScript(command, installs)], { cwd, env, windowsHide: true });
    if (installs.length) child.once('close', () => { toolsPromise = null; }); // look for the new program next time
  }
  child.stdin.on('error', ignoreEpipe);
  // Decoded as a stream, so a character split across two chunks stays whole.
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', send);
  child.stderr.on('data', send);
  child.on('error', err => send(`${err.message}\n`));
  child.on('close', onExit);
  return child;
}
// `cwd`: a terminal with a folder of its own (an Agent board box's); its "cd" is answered with the new folder and
// leaves the main terminal's where it was.
handle('term:run', async (_e, command, cwd) => {
  const own = typeof cwd === 'string' && cwd && fs.existsSync(cwd) && fs.statSync(cwd).isDirectory() ? cwd : null;
  const cd = changeDir(command, own ?? termCwd);
  if (cd) { if (cd.cwd && !own) termCwd = cd.cwd; return cd; }
  const id = nextTermId++;
  const child = await spawnCommand(command, own ?? termCwd,
    chunk => win?.webContents.send('term:data', id, chunk),
    code => { terms.delete(id); win?.webContents.send('term:exit', id, code); });
  terms.set(id, child);
  return { id };
});
handle('term:write', (_e, id, text) => {
  const stdin = terms.get(id)?.stdin;
  if (stdin?.writable) stdin.write(String(text));
});

/* ----- SSH: saved hosts, terminal tabs and port forwards (ssh.ts) ----- */
// Hosts live in breeze-state.json and are checked again when read. The page names a host by id; its fields never
// reach ssh without passing validHost. ssh's questions (host keys, passwords) come back through AskpassBridge and are
// asked in the page (ssh:ask); answers are passed on, never kept.
const sshHosts = (): SshHost[] => loadHosts(loadState().sshHosts);
const sshHostById = (id: unknown): SshHost | undefined => sshHosts().find(h => h.id === id);
let nextSshAsk = 1;
const sshAsks = new Map<number, (answer: string | null) => void>();
const SSH_ASK_WAIT = 3 * 60 * 1000;
function askSshUser(q: AskRequest): Promise<string | null> {
  if (!win || win.isDestroyed()) return Promise.resolve(null);
  const id = nextSshAsk++;
  return new Promise(res => {
    const timer = setTimeout(() => { sshAsks.delete(id); res(null); }, SSH_ASK_WAIT);
    sshAsks.set(id, a => { clearTimeout(timer); sshAsks.delete(id); res(a); });
    if (win!.isMinimized()) win!.restore();
    win!.focus();
    win!.webContents.send('ssh:ask', { id, ...q });
  });
}
const askpass = new AskpassBridge({
  dir: path.join(app.getPath('userData'), 'ssh'),
  exec: process.execPath,
  helper: path.join(__dirname, 'sshaskpass.js'),
  ask: askSshUser,
});
const tunnels = new TunnelManager({
  spawn, program: sshProgram(),
  env: label => askpass.env(label),
  release: token => askpass.release(token),
  changed: list => win?.webContents.send('ssh:tunnels', list),
});
handle('ssh:hosts', () => sshHosts());
handle('ssh:saveHost', (_e, input) => {
  const r = validHost(input);
  if (!r.ok) return { error: r.error };
  const list = sshHosts();
  const at = list.findIndex(h => h.id === r.value.id);
  if (at >= 0) list[at] = r.value;
  else if (list.length >= MAX_HOSTS) return { error: `At most ${MAX_HOSTS} hosts` };
  else list.push(r.value);
  saveState({ sshHosts: list });
  return { hosts: list };
});
handle('ssh:removeHost', (_e, id) => {
  const list = sshHosts().filter(h => h.id !== id);
  saveState({ sshHosts: list });
  return list;
});
handle('ssh:pickIdentity', async () => {
  const r = await dialog.showOpenDialog(win!, { title: 'Choose an identity file', defaultPath: path.join(os.homedir(), '.ssh'), properties: ['openFile', 'showHiddenFiles'] });
  return r.canceled ? null : r.filePaths[0] ?? null;
});
// A terminal tab running ssh: its output and exit arrive as term:data and term:exit, like any command's.
handle('ssh:connect', async (_e, hostId) => {
  const h = sshHostById(hostId);
  if (!h) return { error: 'That host is no longer saved' };
  const { env, token } = await askpass.env(h.name);
  const id = nextTermId++;
  const child = spawn(sshProgram(), terminalArgs(h), { env: { ...process.env, ...env }, windowsHide: true, shell: false });
  child.stdin.on('error', ignoreEpipe);
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  const send = (chunk: string) => win?.webContents.send('term:data', id, chunk);
  child.stdout.on('data', send);
  child.stderr.on('data', send);
  child.on('error', err => send(`${err.message}\n`));
  child.on('close', code => { askpass.release(token); terms.delete(id); win?.webContents.send('term:exit', id, code); });
  terms.set(id, child);
  return { id, name: h.name };
});
handle('ssh:answer', (_e, id, answer) => { sshAsks.get(id)?.(typeof answer === 'string' ? answer.slice(0, 4096) : null); });
handle('ssh:forward', async (_e, hostId, localPort, remotePort) => {
  const h = sshHostById(hostId);
  if (!h) return { error: 'That host is no longer saved' };
  return tunnels.start(h, localPort, remotePort);
});
handle('ssh:tunnels', () => tunnels.list());
handle('ssh:stopTunnel', (_e, id) => tunnels.stop(id));

/* ----- SSH set-up without a terminal (sshsetup.ts): Breeze's key, key sign-in on a host, and this PC ----- */
// The page names a host by id and a server type from two words; nothing it sends reaches a command or a script.
// Only the public half of Breeze's key ever comes back to the page.
const setupRun = spawnRunner(spawn);
const sshKeygen = () => sshProgram(process.platform, process.env, undefined, 'ssh-keygen');
const sysExe = (...p: string[]) => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', ...p);
const localUser = (() => { try { return os.userInfo().username; } catch { return process.env.USERNAME ?? ''; } })();
function saveHosts(list: SshHost[]): SshHost[] {
  saveState({ sshHosts: list });
  win?.webContents.send('ssh:hosts', list);
  return list;
}
const localSsh = new LocalSetup({
  platform: process.platform, run: setupRun, home: os.homedir(), user: localUser, baseEnv: process.env,
  programs: { ssh: sshProgram(), keygen: sshKeygen(), powershell: sysExe('WindowsPowerShell', 'v1.0', 'powershell.exe'), whoami: sysExe('whoami.exe') },
  askEnv: label => askpass.env(label), release: token => askpass.release(token),
  saveThisPc: keyPath => {
    const list = withThisPc(sshHosts(), localUser, keyPath);
    if (list.length > MAX_HOSTS) throw new Error(`At most ${MAX_HOSTS} hosts`);
    saveHosts(list);
  },
  changed: s => win?.webContents.send('ssh:localState', s),
});
// Breeze's public key (made first when `create` is true), for Copy public key.
handle('ssh:keyInfo', async (_e, create) => {
  if (create !== true) { const k = readBreezeKey(os.homedir()); return k ? { publicKey: k.publicKey, keyPath: k.keyPath } : {}; }
  const k = await ensureBreezeKey({ home: os.homedir(), run: setupRun, keygen: sshKeygen() });
  return k.ok ? { publicKey: k.publicKey, keyPath: k.keyPath } : { error: k.error };
});
// Use Breeze's key: the host's identity file becomes Breeze's key, nothing is installed anywhere.
handle('ssh:useKey', async (_e, hostId) => {
  const h = sshHostById(hostId);
  if (!h) return { error: 'That host is no longer saved' };
  const k = await ensureBreezeKey({ home: os.homedir(), run: setupRun, keygen: sshKeygen() });
  if (!k.ok) return { error: k.error };
  return { hosts: saveHosts(sshHosts().map(x => (x.id === h.id ? { ...x, identity: k.keyPath } : x))) };
});
const keySetups = new Set<string>();
handle('ssh:setupKey', async (_e, hostId, kind) => {
  const h = sshHostById(hostId);
  if (!h) return { error: 'That host is no longer saved' };
  if (kind !== 'posix' && kind !== 'windows') return { error: 'Choose the server type' };
  if (keySetups.has(h.id)) return { error: 'Key sign-in is already being set up for this host' };
  keySetups.add(h.id);
  try {
    const r = await setUpKeySignIn({ host: h, kind, run: setupRun, program: sshProgram(), keygen: sshKeygen(), home: os.homedir(), askEnv: label => askpass.env(label), release: token => askpass.release(token), baseEnv: process.env });
    if (!r.ok) return { error: r.error, rejected: r.rejected ?? false };
    // Only now, after a key-only sign-in worked, does the host's identity file change.
    return { ok: true, hosts: saveHosts(sshHosts().map(x => (x.id === h.id ? { ...x, identity: r.identity } : x))) };
  } finally { keySetups.delete(h.id); }
});
// This PC (Windows): the state is read unelevated; set up and turn off run in the background (an install can take
// 15 minutes or more) and report through ssh:localDone, so closing Settings changes nothing.
handle('ssh:local', () => localSsh.state());
handle('ssh:localSetup', () => {
  if (localSsh.busy) return { error: 'Set-up is already running' };
  void localSsh.setup().then(r => win?.webContents.send('ssh:localDone', { action: 'setup', ...r }));
  return { started: true };
});
handle('ssh:localOff', () => {
  if (localSsh.busy) return { error: 'Set-up is already running' };
  void localSsh.off().then(r => win?.webContents.send('ssh:localDone', { action: 'off', ...r }));
  return { started: true };
});
// Every forward and pending question ends with the app.
app.on('before-quit', () => { tunnels.stopAll(); for (const done of sshAsks.values()) done(null); });
app.on('will-quit', () => { tunnels.stopAll(); askpass.close(); });

/* ----- Terminal windows ----- */
// Terminal → New Terminal Window: a window of its own with only a terminal in it (termwin.html). Each one keeps its
// own folder (starting in the open project) and its own commands, which stop when it closes. Its page gets a
// narrower bridge (termPreload.js) and may only use the tw: channels.
const TERM_PAGE = path.join(ROOT, 'src', 'renderer', 'termwin.html');
interface TermState { win: BrowserWindow; cwd: string; procs: Map<number, ChildProcess> }
const termWins = new Map<number, TermState>(); // webContents id -> its window, folder and running programs
function openTermWindow() {
  const w = new BrowserWindow({
    width: 980,
    height: 640,
    minWidth: 420,
    minHeight: 240,
    show: false,
    title: 'Terminal - Breeze Code',
    icon: APP_ICON,
    backgroundColor: glassOn ? '#00000000' : themeBg, // the main window's theme, or see-through under Glass
    titleBarStyle: 'hidden', // the page draws its own window buttons; macOS keeps its traffic lights
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'termPreload.js') },
  });
  const wcId = w.webContents.id;
  const st: TermState = { win: w, cwd: root || termCwd, procs: new Map() };
  termWins.set(wcId, st);
  showTaskbarIcon(w);
  if (glassOn) setWindowGlass(w, true).catch(logError('terminal glass'));
  const stopAll = () => { for (const c of st.procs.values()) killTree(c); st.procs.clear(); };
  w.once('ready-to-show', () => w.show());
  w.loadFile(TERM_PAGE).catch(logError('terminal window'));
  const sendTwMaximized = () => { if (!w.isDestroyed()) w.webContents.send('tw:maximized', w.isMaximized()); };
  w.on('maximize', sendTwMaximized);
  w.on('unmaximize', sendTwMaximized);
  w.webContents.setWindowOpenHandler(({ url }) => { openInBrowser(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { if (!isFileUrl(url, TERM_PAGE)) e.preventDefault(); });
  w.webContents.on('did-start-navigation', (_e, _url, _inPlace, isMainFrame) => { if (isMainFrame) stopAll(); });
  w.webContents.on('render-process-gone', stopAll);
  w.on('closed', () => { stopAll(); termWins.delete(wcId); });
}
// Only a terminal window's own page may use these, and each call acts on that window's terminal.
function handleTerm(channel: string, fn: (st: TermState, ...args: any[]) => unknown): void {
  ipcMain.handle(channel, (e, ...args) => {
    const frame = e.senderFrame, st = termWins.get(e.sender.id);
    if (!st || !frame || frame.parent || !isFileUrl(frame.url, TERM_PAGE)) throw new Error('Breeze only answers its own window');
    return fn(st, ...args);
  });
}
handle('win:newTerminal', () => openTermWindow());
// The composer's mic: local Whisper (dictate.ts). The page records; main downloads whisper.cpp once and transcribes.
let dictation: Dictation | null = null;
const dictator = () => (dictation ??= new Dictation(path.join(app.getPath('userData'), 'whisper')));
handle('dictate:status', () => ({ supported: dictator().supported, ready: dictator().ready() }));
handle('dictate:install', e => dictator().ensure((done, total) => {
  if (!e.sender.isDestroyed()) e.sender.send('dictate:progress', { done, total });
}));
handle('dictate:transcribe', (_e, wav: unknown) => {
  if (!(wav instanceof Uint8Array)) throw new Error('That recording can’t be read');
  return dictator().transcribe(wav);
});
handleTerm('tw:new', () => openTermWindow());
handleTerm('tw:info', async st => ({ cwd: st.cwd, platform: process.platform, user: `${os.userInfo().username}@${os.hostname()}`, sys: await termSysInfo() }));
// The facts the terminal window's welcome banner lists beside the logo (termwin.ts), like neofetch.
async function termSysInfo(): Promise<[string, string][]> {
  const fmtUptime = (s: number) => {
    const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
    return [d && `${d} day${d > 1 ? 's' : ''}`, h && `${h} hour${h > 1 ? 's' : ''}`, `${m} min${m === 1 ? '' : 's'}`].filter(Boolean).join(', ');
  };
  const mib = (b: number) => `${Math.round(b / 1048576)}MiB`;
  const cpus = os.cpus();
  const cpu = cpus.length ? `${cpus[0].model.trim().replace(/\s+/g, ' ')} (${cpus.length})` : '';
  const shellName = process.platform === 'win32' ? 'PowerShell' : '/bin/sh';
  let gpu = '';
  try {
    const info = await Promise.race([app.getGPUInfo('complete'), new Promise(done => setTimeout(() => done(null), 1500))]) as { gpuDevice?: { deviceString?: string; active?: boolean }[] } | null;
    const devs = (info?.gpuDevice ?? []).filter(g => g.deviceString);
    gpu = (devs.find(g => g.active) ?? devs[0])?.deviceString ?? '';
  } catch { /* no GPU details on this system */ }
  const { width, height } = screen.getPrimaryDisplay().size;
  // On Linux os.version() is the kernel's build string ("#1 SMP PREEMPT_DYNAMIC …"); the distro names itself in os-release.
  let osName = os.version();
  if (process.platform === 'linux') {
    try { osName = /^PRETTY_NAME="?([^"\n]*)"?$/m.exec(fs.readFileSync('/etc/os-release', 'utf8'))?.[1] || 'Linux'; } catch { osName = 'Linux'; }
  }
  const rows: [string, string][] = [
    ['OS', `${osName} ${os.arch()}`],
    ['Kernel', os.release()],
    ['Uptime', fmtUptime(os.uptime())],
    ['Shell', shellName],
    ['Resolution', `${width}x${height}`],
    ['Terminal', `Breeze Code ${app.getVersion()}`],
    ['CPU', cpu],
    ['GPU', gpu],
    ['Memory', `${mib(os.totalmem() - os.freemem())} / ${mib(os.totalmem())}`],
  ];
  return rows.filter(([, v]) => v);
}
handleTerm('tw:run', async (st, command) => {
  const cmd = String(command ?? '');
  const cd = changeDir(cmd, st.cwd);
  if (cd) { if (cd.cwd) st.cwd = cd.cwd; return cd; }
  const id = nextTermId++;
  const wc = st.win.webContents;
  const child = await spawnCommand(cmd, st.cwd,
    chunk => { if (!wc.isDestroyed()) wc.send('tw:data', id, chunk); },
    code => { st.procs.delete(id); if (!wc.isDestroyed()) wc.send('tw:exit', id, code); });
  if (st.win.isDestroyed()) { killTree(child); return { error: 'Closed' }; }
  st.procs.set(id, child);
  return { id };
});
handleTerm('tw:write', (st, id, text) => {
  const stdin = st.procs.get(id)?.stdin;
  if (stdin?.writable) stdin.write(String(text));
});
handleTerm('tw:kill', (st, id) => { const c = st.procs.get(id); if (c) killTree(c); });
handleTerm('tw:minimize', st => st.win.minimize());
handleTerm('tw:toggleMaximize', st => { st.win.isMaximized() ? st.win.unmaximize() : st.win.maximize(); });
handleTerm('tw:close', st => st.win.close());
handleTerm('tw:isMaximized', st => st.win.isMaximized());

// Compilers and Python found on this PC (memoised; `force` looks again, e.g. after the user installs one).
const ignoreEpipe = () => { /* the program exited before reading its input */ };
const probe = (file: string, args: string[]) => new Promise<RunResult>(res => {
  execFile(file, args, { windowsHide: true, timeout: 4000 }, (err, stdout) => {
    let code: number | null = 0;
    if (err) {
      code = typeof err.code === 'number' ? err.code : null;
    }
    res({ code, stdout: String(stdout || '') });
  });
});
// lstat, not existsSync: Store app-execution aliases (WindowsApps\python.exe) fail existsSync
const exists = (p: string) => { try { fs.lstatSync(p); return true; } catch { return false; } };
// Expands one `*` in the last path segment that has one.
function glob(pattern: string): string[] {
  const parts = pattern.split(/[\\/]/);
  const i = parts.findIndex(p => p.includes('*'));
  if (i === -1) return [pattern];
  const parent = parts.slice(0, i).join(path.sep);
  const re = new RegExp('^' + parts[i].split('*').map(x => x.replaceAll(/\W/g, String.raw`\$&`)).join('.*') + '$', 'i');
  try {
    return fs.readdirSync(parent).filter(n => re.test(n)).map(n => [parent, n, ...parts.slice(i + 1)].join(path.sep));
  } catch { return []; }
}
let toolsPromise: Promise<{ tools: Tools; pathValue: string }> | null = null;
function getTools(force = false): Promise<{ tools: Tools; pathValue: string }> {
  if (!toolsPromise || force) {
    const p = toolsPromise = (async () => {
      const inheritedKey = Object.keys(process.env).find(k => k.toLowerCase() === 'path');
      const pathValue = mergePath(await freshPath(process.platform, probe), inheritedKey ? process.env[inheritedKey] : '', process.platform);
      const tools = await findTools({ platform: process.platform, pathValue, env: process.env, exists, glob, run: probe });
      return { tools, pathValue };
    })();
    p.catch(() => { if (toolsPromise === p) toolsPromise = null; }); // don't keep a failed lookup
  }
  return toolsPromise!;
}

/* ================= Language servers ================= */
// TypeScript 7's compiler is also its language server (`tsc --lsp --stdio`), so JS and TS work out of the box.
// It is a native program that reads its lib.*.d.ts files from its own folder, so the installer copies that folder
// into resources/typescript (package.json extraResources), outside the app's archive.
const TSC_EXE = path.join(
  app.isPackaged ? path.join(process.resourcesPath, 'typescript') : path.join(ROOT, 'node_modules', '@typescript', `typescript-${process.platform}-${process.arch}`, 'lib'),
  process.platform === 'win32' ? 'tsc.exe' : 'tsc');
async function lspEnv() {
  const { tools, pathValue } = await getTools();
  return toolEnv(process.env, [...tools.binDirs, ...agentDirs()], process.platform, pathValue);
}
// Renaming an imported name renames it everywhere, rather than adding "as newName" to the import.
// The hints are only worked out when the editor asks for them (typeHints).
const TS_PREFS = {
  preferences: { useAliasesForRenames: false },
  inlayHints: { variableTypes: { enabled: true }, parameterTypes: { enabled: true }, functionLikeReturnTypes: { enabled: true } },
};
const TS_SETTINGS = { 'js/ts': TS_PREFS, typescript: TS_PREFS, javascript: TS_PREFS };
// Pyright on its own checks types at "standard" and imports from whatever python is on the PATH. VS Code (Pylance)
// starts with type checking off and imports from the project's virtual environment, so do the same: a folder with
// its own pyrightconfig.json or [tool.pyright] still gets the checks it asks for (Pyright lets those win).
function pythonSettings(dir: string | null): Record<string, unknown> {
  const analysis = { typeCheckingMode: 'off' };
  const win = process.platform === 'win32';
  const venvPython = dir && ['.venv', 'venv', 'env']
    .map(v => path.join(dir, v, win ? 'Scripts' : 'bin', win ? 'python.exe' : 'python'))
    .find(exists);
  // Pyright asks for whole sections ("python", "basedpyright") and reads `analysis` inside them.
  return {
    python: venvPython ? { pythonPath: venvPython, analysis } : { analysis },
    basedpyright: { analysis },
  };
}
async function findServer(kind: string): Promise<ServerSpec | null> {
  if (kind === 'ts') return exists(TSC_EXE) ? { cmd: TSC_EXE, args: ['--lsp', '--stdio'], settings: TS_SETTINGS } : null;
  const settings = kind === 'python' ? pythonSettings(root) : undefined;
  const env = await lspEnv();
  const pathValue = env[Object.keys(env).find(k => k.toLowerCase() === 'path') ?? 'PATH'];
  for (const s of SERVERS[kind] ?? []) {
    const bin = findOnPath([s.bin], pathValue);
    if (!bin) continue;
    // npm installs servers as .cmd shims, which only run through cmd.exe; shellCommand allows plain arguments only.
    if (/\.(cmd|bat)$/i.test(bin)) return { cmd: shellCommand(bin, s.args), args: [], shell: true, init: s.init, settings };
    return { cmd: bin, args: s.args, init: s.init, settings };
  }
  return null;
}
const lsp = new LspManager({
  findServer, env: lspEnv,
  onDiagnostics: (rel, diags, lines) => win?.webContents.send('lsp:diagnostics', rel, diags, lines),
});
const lspPos = (line: unknown, character: unknown) => ({ line: Number(line) | 0, character: Number(character) | 0 });
// Every file goes through resolveIn first: the servers only ever hear about files inside the open folder.
handle('lsp:open', (_e, rel, text) => { resolveIn(rel); lsp.setRoot(root); return lsp.open(rel, String(text)); });
handle('lsp:change', (_e, rel, change) => {
  resolveIn(rel);
  const edit = change && typeof change === 'object' ? { start: Number(change.start) | 0, end: Number(change.end) | 0, text: String(change.text) } : null;
  return lsp.change(rel, edit && edit.start >= 0 && edit.end >= edit.start ? edit : String(change));
});
handle('lsp:close', (_e, rel) => lsp.close(rel));
handle('lsp:completion', (_e, rel, line, ch, prefix) => lsp.completion(rel, lspPos(line, ch), String(prefix ?? '').slice(0, 200)));
handle('lsp:hover', (_e, rel, line, ch) => lsp.hover(rel, lspPos(line, ch)));
handle('lsp:definition', (_e, rel, line, ch) => lsp.definition(rel, lspPos(line, ch)));
handle('lsp:references', (_e, rel, line, ch) => lsp.references(rel, lspPos(line, ch)));
handle('lsp:rename', (_e, rel, line, ch, name) => lsp.rename(rel, lspPos(line, ch), String(name)));
// Refactorings and organize imports: list the actions of some kinds for a range, then apply one by its id.
handle('lsp:codeActions', (_e, rel, sl, sc, el, ec, only) => {
  resolveIn(rel);
  const kinds = (Array.isArray(only) ? only : []).map(String).filter(k => /^[\w.]+$/.test(k));
  return lsp.codeActions(rel, { start: lspPos(sl, sc), end: lspPos(el, ec) }, kinds);
});
handle('lsp:format', (_e, rel, tabSize, spaces) => { resolveIn(rel); return lsp.format(rel, Math.min(8, Math.max(1, Number(tabSize) | 0)), spaces !== false); });
handle('lsp:signature', (_e, rel, line, ch) => { resolveIn(rel); return lsp.signature(rel, lspPos(line, ch)); });
handle('lsp:typeHints', (_e, rel) => { resolveIn(rel); return lsp.typeHints(rel); });
handle('lsp:symbols', (_e, rel) => { resolveIn(rel); return lsp.symbols(rel); });
handle('lsp:applyCodeAction', (_e, id) => lsp.applyCodeAction(Number(id) | 0));
app.on('will-quit', () => lsp.stopAll());

// Notebook kernels (kernel.js): one Python per open notebook, running in the notebook's folder with the Python F5 uses.
const kernels = new Kernels({
  script: unpacked(path.join(ROOT, 'runtime', 'breeze_kernel.py')),
  python: async () => {
    const { tools, pathValue } = await getTools();
    return { cmd: tools.python?.path || 'python', env: toolEnv(process.env, [...tools.binDirs, ...agentDirs()], process.platform, pathValue) };
  },
});
kernels.on('message', (nb, msg) => win?.webContents.send('nb:message', nb, msg));
kernels.on('state', (nb, state) => win?.webContents.send('nb:state', nb, state));
handle('nb:run', (_e, rel, id, code) => {
  const abs = resolveIn(rel);
  return kernels.run(rel, path.dirname(abs), String(id), String(code));
});
handle('nb:stop', (_e, rel) => kernels.stop(String(rel)));
app.on('will-quit', () => kernels.stopAll());

// Runs a source file Breeze knows how to run (toolchains.runPlan) in the open folder, streaming into the terminal under one id.
let activeRun: { id: number; cancel: () => void } | null = null;
const SOURCE_FILE = /\.(?:c|cc|cpp|cxx|cs|java|py|rs|[cm]?js|[cm]?ts|[jt]sx|lua|php|sql|go|rb|kts?|swift|dart|zig|scala|sc|exs?|hs|r|pl|groovy|sh|bash|zsh|ps1|bat|cmd)$/i;
// The nearest project file (a .csproj, a Cargo.toml) in the file's folder or a folder above it, without leaving the open project.
function nearestProject(abs: string, isProject: (name: string) => boolean): string | null {
  for (let dir = path.dirname(abs); ; dir = path.dirname(dir)) {
    let names: string[] = [];
    try { names = fs.readdirSync(dir).filter(name => isProject(name)).sort((a, b) => a.localeCompare(b)); } catch { /* unreadable: keep looking up */ }
    if (names.length) return path.join(dir, names[0]);
    if (path.relative(root!, dir) === '' || dir === path.dirname(dir)) return null;
  }
}
// What running or debugging a .jsx/.tsx file needs besides Node: the bundled TypeScript compiler, and the folder of the
// package.json the file belongs to (its output goes in that folder's build/jsx, where node_modules is found).
function jsxOpts(abs: string): { tsc: string | null; jsRoot: string | null } {
  if (!/\.[jt]sx$/i.test(abs)) return { tsc: null, jsRoot: null };
  const pkg = nearestProject(abs, n => n === 'package.json');
  return { tsc: exists(TSC_EXE) ? TSC_EXE : null, jsRoot: pkg ? path.dirname(pkg) : null };
}
handle('run:file', async (_e, rel) => {
  if (activeRun) return { error: 'A program is still running — press Ctrl+C to stop it' };
  if (!root) return { error: 'Open a folder first' };
  const claim = activeRun = { id: 0, cancel() { /* still starting */ } };
  const fail = (error: string) => {
    if (activeRun === claim) {
      activeRun = null;
    }
    return { error };
  };
  try {
    const abs = resolveIn(rel);
    // gcc can't read inside the packaged app's asar archive; the header is unpacked next to it.
    const stdioHeader = unpacked(path.join(ROOT, 'runtime', 'breeze_stdio.h'));
    let { tools, pathValue } = await getTools();
    const opts = {
      csproj: /\.cs$/i.test(abs) ? nearestProject(abs, n => /\.csproj$/i.test(n)) : null,
      cargoToml: /\.rs$/i.test(abs) ? nearestProject(abs, n => n === 'Cargo.toml') : null,
      goMod: /\.go$/i.test(abs) ? nearestProject(abs, n => n === 'go.mod') : null,
      ...jsxOpts(abs),
    };
    let plan = runPlan(abs, tools, process.platform, stdioHeader, opts);
    if (plan.error && SOURCE_FILE.test(abs)) {
      ({ tools, pathValue } = await getTools(true));
      plan = runPlan(abs, tools, process.platform, stdioHeader, opts);
    }
    if (plan.error || !plan.steps) return fail(plan.error ?? '');
    const steps = plan.steps; // a const, so the callbacks below keep the narrowing
    if (steps.length > 1) fs.mkdirSync(path.join(steps[0].cwd!, 'build'), { recursive: true }); // gcc and rustc won't create it
    if (steps.length > 1) { try { ensureBuildIgnored(root!); } catch { /* .gitignore is a nicety */ } }
    if (activeRun !== claim) return { error: 'Cancelled' }; // the window reloaded while this was starting
    const id = claim.id = nextTermId++;
    const send = (text: string) => win?.webContents.send('term:data', id, text);
    // Start after the reply is sent, so the renderer knows the id before the first output arrives.
    setImmediate(() => {
      if (activeRun !== claim) return; // cancelled (window reloaded) before it started
      try {
        const { cancel } = runSteps(steps, {
          spawn,
          // Output is piped, not a TTY: ask for colour like term:run does (Python 3.13+ colours tracebacks on FORCE_COLOR).
          env: { ...toolEnv(process.env, tools.binDirs, process.platform, pathValue), FORCE_COLOR: '1' },
          onStart: step => send(`${step.cwd}> ${step.display}\n`),
          onData: send,
          onChild: child => { terms.set(id, child); child.stdin!.on('error', ignoreEpipe); },
          onDone: (code, ms) => {
            terms.delete(id);
            if (activeRun === claim) activeRun = null;
            const outcome = code === null ? 'stopped' : `exited with code ${code}`;
            send(`${outcome} · ${(ms / 1000).toFixed(1)}s\n`);
            win?.webContents.send('term:exit', id, code);
          },
        });
        claim.cancel = cancel;
      } catch (err) {
        if (activeRun === claim) activeRun = null;
        send((err as Error).message + '\n');
        win?.webContents.send('term:exit', id, 1);
      }
    });
    // Where the program runs (a Cargo project's folder, say): relative paths in its errors resolve there.
    return { id, cwd: steps[0].cwd };
  } catch (err) {
    return fail((err as Error).message);
  }
});

handle('term:kill', (_e, id) => {
  const c = terms.get(id);
  if (c) killTree(c); // the whole tree first, then stop the run from starting its next step
  if (activeRun?.id === id) activeRun!.cancel();
});
// Completes the last word of a terminal line to a file or folder in the terminal's folder.
handle('term:complete', async (_e, word) => {
  const w = unquote(String(word || ''));
  const cut = Math.max(w.lastIndexOf('/'), w.lastIndexOf('\\')) + 1;
  const dirPart = w.slice(0, cut), start = w.slice(cut).toLowerCase();
  let entries: fs.Dirent[];
  try { entries = await fsp.readdir(path.resolve(termCwd, dirPart || '.'), { withFileTypes: true }); } catch { return []; } // no such folder
  return entries
    .filter(d => d.name.toLowerCase().startsWith(start))
    .map(d => ({ name: d.name, dir: d.isDirectory() }))
    .sort(byDirThenName)
    .slice(0, 60)
    .map(d => ({ text: dirPart + d.name + (d.dir ? '/' : ''), dir: d.dir }));
});
function killAllTerms() {
  for (const c of terms.values()) killTree(c);
  terms.clear();
  for (const done of sshAsks.values()) done(null); // nobody is left to answer ssh's questions
  killDebug(); // a reloaded or closed window has nobody left to drive the debug session, and the app may be exiting
  if (activeRun) { activeRun.cancel(); activeRun = null; }
}

/* ================= Debugger ================= */
// One session at a time (debug.js). Its events go to the page as `debug:event`; every file the page names goes
// through resolveIn first, so the debugger only ever hears about files inside the open folder.
const debug = new DebugManager();
debug.on('event', ev => win?.webContents.send('debug:event', ev));
function stopDebug() { debug.stop().catch(() => { /* already gone */ }); }
// On the way out nothing waits for stop() (its tree kill comes after a disconnect), so the tree is killed at once.
function killDebug() { debug.killNow(); }
app.on('before-quit', killDebug);

// C# debugging uses netcoredbg (Samsung, MIT): one on the PATH, or the copy Breeze downloads into its data folder.
// The download is a pinned release, checked against its SHA-256 before it is unpacked.
const NETCOREDBG_BASE = 'https://github.com/Samsung/netcoredbg/releases/download/3.2.0-1092/';
// Keyed by `${platform}-${arch}`; the release has no Intel Mac or 32-bit builds.
const NETCOREDBG: Record<string, { file: string; sha256: string }> = {
  'win32-x64': { file: 'netcoredbg-win64.zip', sha256: '3c410a45fa502415203a94fcb88654af65bf8e3dac158a5527a722e7a6b9274a' },
  'darwin-arm64': { file: 'netcoredbg-osx-arm64.zip', sha256: 'f4fa33b3ff874910cc184b4bb3b9c56d0abdf5c6521cee0b144d7c6e4a6e59ea' },
  'linux-x64': { file: 'netcoredbg-linux-amd64.tar.gz', sha256: '080eb3b2d2152465f599d3b33d1ee6e747794e11cc0a3773ec689f5e5f2c5afa' },
  'linux-arm64': { file: 'netcoredbg-linux-arm64.tar.gz', sha256: '065ff49badec8a695dbea2de6ab6a330c774a191e426a217ab8cc05250627ccb' },
};
const netcoredbgDir = () => path.join(app.getPath('userData'), 'netcoredbg');
function findNetcoredbg(pathValue: string | undefined) {
  const own = path.join(netcoredbgDir(), 'netcoredbg', process.platform === 'win32' ? 'netcoredbg.exe' : 'netcoredbg');
  return exists(own) ? own : findOnPath(['netcoredbg'], pathValue);
}
let netcoredbgInstall: Promise<string> | null = null;
handle('debug:installNetcoredbg', () => {
  const pick = NETCOREDBG[`${process.platform}-${process.arch}`];
  if (!pick) throw new Error('Install netcoredbg from github.com/Samsung/netcoredbg');
  netcoredbgInstall ??= (async () => {
    const res = await fetch(NETCOREDBG_BASE + pick.file);
    if (!res.ok) throw new Error(`The download failed (${res.status})`);
    const archive = Buffer.from(await res.arrayBuffer());
    if (crypto.createHash('sha256').update(archive).digest('hex') !== pick.sha256) throw new Error("The download didn't match the expected file, so it wasn't used");
    const dir = netcoredbgDir();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, pick.file);
    fs.writeFileSync(file, archive);
    // Windows 10+ and macOS ship a bsdtar that reads zip; Linux gets a .tar.gz.
    const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || String.raw`C:\Windows`, 'System32', 'tar.exe') : 'tar';
    await new Promise<void>((resolve, reject) => execFile(tar, ['-xf', file, '-C', dir], { windowsHide: true }, e => (e ? reject(new Error(`Couldn't unpack netcoredbg: ${e.message}`)) : resolve())));
    fs.rmSync(file, { force: true });
    const exe = findNetcoredbg('');
    if (!exe) throw new Error("netcoredbg wasn't in the download");
    if (process.platform !== 'win32') fs.chmodSync(exe, 0o755);
    return exe;
  })().finally(() => { netcoredbgInstall = null; });
  return netcoredbgInstall;
});
// A breakpoint list from the page: whole lines only, text fields as strings.
function cleanBps(list: unknown): Bp[] {
  if (!Array.isArray(list)) return [];
  return list.filter(b => b && Number.isInteger(b.line) && b.line > 0).map((b): Bp => {
    const bp: Bp = { line: b.line, enabled: b.enabled !== false };
    for (const k of ['condition', 'hitCondition', 'logMessage'] as const) if (typeof b[k] === 'string' && b[k].trim()) bp[k] = b[k];
    return bp;
  });
}
handle('debug:start', async (_e, rel, opts) => {
  const file = resolveIn(rel);
  const o = opts && typeof opts === 'object' ? opts : {};
  // Breakpoint files arrive project-relative; one that leaves the project is dropped.
  const breakpoints: Record<string, Bp[]> = {};
  if (o.breakpoints && typeof o.breakpoints === 'object') {
    for (const [f, list] of Object.entries(o.breakpoints)) {
      let abs: string;
      try { abs = resolveIn(f); } catch { continue; }
      breakpoints[abs] = cleanBps(list);
    }
  }
  let { tools, pathValue } = await getTools();
  // Delve may have been installed since the tools were looked up (the debug page's Install runs it): look again.
  if (/\.go$/i.test(file) && (!tools.dlv || !tools.go)) ({ tools, pathValue } = await getTools(true));
  const env = toolEnv(process.env, [...tools.binDirs, ...agentDirs()], process.platform, pathValue);
  if (/\.py$/i.test(file)) env.PYTHONUTF8 = '1'; // as F5 does, so print("café ✓") survives a pipe on a non-UTF-8 code page
  const node = /\.(?:[cm]?js|[cm]?ts|[jt]sx)$/i.test(file) ? await which('node', pathValue) : null;
  // C, C++ and Rust are built for the debugger first (toolchains.debugPlan); the build runs inside the session.
  let build: GdbBuild | null = null, buildError: string | null = null;
  if (/\.(?:c|cpp|cc|cxx|rs)$/i.test(file)) {
    const headers = { stdioHeader: unpacked(path.join(ROOT, 'runtime', 'breeze_stdio.h')), debugHeader: unpacked(path.join(ROOT, 'runtime', 'breeze_debug.h')) };
    const plan = debugPlan(file, tools, process.platform, headers, { cargoToml: /\.rs$/i.test(file) ? nearestProject(file, n => n === 'Cargo.toml') : null });
    if (plan.error) buildError = plan.error; else build = plan as GdbBuild;
    if (build) { try { ensureBuildIgnored(root!); } catch { /* .gitignore is a nicety */ } }
  }
  await debug.start({
    root: root!, file, env, build: build ?? undefined, buildError: buildError ?? undefined,
    gdb: tools.gdb?.path || 'gdb',
    java: tools.java?.path || 'java',
    javac: tools.java ? path.join(path.dirname(tools.java.path), process.platform === 'win32' ? 'javac.exe' : 'javac') : 'javac',
    dotnet: tools.dotnet?.path || 'dotnet',
    netcoredbg: findNetcoredbg(pathValue) ?? undefined,
    dlv: tools.dlv?.path || 'dlv',
    go: tools.go?.path ?? null,
    goMod: /\.go$/i.test(file) ? nearestProject(file, n => n === 'go.mod') : null,
    hookSrc: unpacked(path.join(ROOT, 'runtime', 'BreezeDebugHook')),
    hookDir: path.join(app.getPath('userData'), 'debug-hook'),
    project: /\.cs$/i.test(file) ? nearestProject(file, n => /\.csproj$/i.test(n)) : null,
    python: tools.python?.path || 'python',
    node: node || 'node',
    ...jsxOpts(file),
    stopOnEntry: !!o.stopOnEntry,
    breakpoints: o.breakpoints ? breakpoints : undefined,
    exceptions: ['none', 'uncaught', 'all'].includes(o.exceptions) ? o.exceptions : undefined,
  });
});
handle('debug:stop', () => debug.stop());
handle('debug:restart', () => {
  // A session from an earlier folder isn't restarted into this one.
  if (debug.last && (!root || path.resolve(debug.last.root) !== path.resolve(root))) throw new Error('The debugger is not running');
  return debug.restart();
});
handle('debug:pause', () => debug.pause());
handle('debug:continue', () => debug.continue());
handle('debug:step', (_e, kind) => debug.step(String(kind)));
handle('debug:runTo', (_e, rel, line) => debug.runTo(resolveIn(rel), Number(line) | 0));
handle('debug:setBreakpoints', (_e, rel, bps) => debug.setBreakpoints(resolveIn(rel), cleanBps(bps)));
handle('debug:exceptions', (_e, mode) => debug.setExceptions(String(mode)));
handle('debug:scopes', (_e, frameId) => debug.scopes(Number(frameId) | 0));
handle('debug:children', (_e, ref) => debug.children(Number(ref) | 0));
handle('debug:evaluate', (_e, expr, frameId, context) => debug.evaluate(String(expr), frameId == null ? undefined : Number(frameId) | 0, ['watch', 'repl', 'hover'].includes(context) ? context : 'repl'));
handle('debug:setValue', (_e, ref, name, value) => debug.setValue(Number(ref) | 0, String(name), String(value)));
handle('debug:stdin', (_e, text) => debug.stdin(String(text)));

/* ================= Tool & agent detection ================= */
const HOME = os.homedir();
const APPDATA = process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming');
const LOCALAPPDATA = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local');
const isWin = process.platform === 'win32';

interface AgentDef { id: string; name: string; vendor: string; commands: string[]; url: string; paths: () => string[] }
const AGENTS: AgentDef[] = [
  {
    id: 'antigravity', name: 'Antigravity', vendor: 'Google DeepMind', commands: ['agy', 'antigravity'],
    url: 'https://antigravity.google/',
    paths: () => isWin ? [
      path.join(LOCALAPPDATA, 'agy', 'bin', 'agy.exe'),
      path.join(HOME, '.gemini', 'antigravity-cli', 'bin', 'agy.cmd'),
      path.join(APPDATA, 'npm', 'agy.cmd'),
      path.join(LOCALAPPDATA, 'Programs', 'Antigravity IDE', 'bin', 'antigravity-ide.cmd'),
      path.join(HOME, '.gemini', 'antigravity-ide', 'bin', 'agentapi.bat'),
      path.join(LOCALAPPDATA, 'Programs', 'Antigravity IDE', 'Antigravity IDE.exe'),
    ] : [
      path.join(HOME, '.gemini', 'antigravity-cli', 'bin', 'agy'),
      '/usr/local/bin/agy',
      '/opt/homebrew/bin/agy',
      path.join(HOME, '.gemini', 'antigravity-ide', 'bin', 'agentapi'),
      '/Applications/Antigravity IDE.app/Contents/MacOS/Antigravity IDE',
    ],
  },
  {
    id: 'codex', name: 'Codex', vendor: 'OpenAI', commands: ['codex'],
    url: 'https://developers.openai.com/codex/cli',
    paths: () => isWin ? [path.join(APPDATA, 'npm', 'codex.cmd')] : ['/usr/local/bin/codex', '/opt/homebrew/bin/codex'],
  },
  {
    id: 'claude', name: 'Claude', vendor: 'Anthropic', commands: ['claude'],
    url: 'https://claude.com/claude-code',
    paths: () => isWin ? [
      path.join(HOME, '.local', 'bin', 'claude.exe'),
      path.join(APPDATA, 'npm', 'claude.cmd'),
    ] : [path.join(HOME, '.local', 'bin', 'claude'), path.join(HOME, '.claude', 'local', 'claude'), '/usr/local/bin/claude', '/opt/homebrew/bin/claude'],
  },
  {
    id: 'opencode', name: 'OpenCode', vendor: 'SST', commands: ['opencode'],
    url: 'https://opencode.ai/',
    paths: () => isWin ? [path.join(APPDATA, 'npm', 'opencode.cmd')] : [path.join(HOME, '.opencode', 'bin', 'opencode'), '/usr/local/bin/opencode', '/opt/homebrew/bin/opencode'],
  },
  {
    id: 'copilot', name: 'GitHub Copilot', vendor: 'GitHub', commands: ['copilot'],
    url: 'https://github.com/features/copilot/cli',
    paths: () => isWin ? [path.join(APPDATA, 'npm', 'copilot.cmd')] : ['/usr/local/bin/copilot', '/opt/homebrew/bin/copilot'],
  },
  {
    id: 'dsh', name: 'DeepSeek CLI (Harness)', vendor: 'DeepSeek · developer preview', commands: ['dsh'],
    url: 'https://github.com/deepseek-ai/deepseek-harness',
    paths: () => isWin ? [path.join(APPDATA, 'npm', 'dsh.cmd')] : ['/usr/local/bin/dsh', '/opt/homebrew/bin/dsh'],
  },
];
// OpenCode names models provider/model (openrouter/~anthropic/claude-opus-latest), so they need more than SAFE_MODEL allows.
const OPENCODE_MODEL = /^[\w.:~-]+\/[\w.:~/-]{1,120}$/;
// Asked once and shared, like Antigravity's: `opencode models` lists every provider's models and takes a moment.
let cachedOpencodeModels: Promise<string[]> | null = null;
function opencodeModels(bin: string): Promise<string[]> {
  cachedOpencodeModels ??= new Promise(res => {
    const opts = { windowsHide: true, timeout: 20000, maxBuffer: 4 << 20 };
    const done = (err: Error | null, stdout: string) => res(err ? [] : stdout.split(/\r?\n/).map(s => s.trim()).filter(m => OPENCODE_MODEL.test(m)));
    if (/\.(?:cmd|bat)$/i.test(bin)) exec(shellCommand(bin, ['models']), opts, done);
    else execFile(bin, ['models'], opts, done);
  });
  return cachedOpencodeModels;
}
// Claude Code takes these aliases for --model; "default" leaves the choice to its own settings.
const CLAUDE_MODELS = ['default', 'fable', 'opus', 'sonnet', 'haiku'];
// An older Claude Code has no fable alias, so it's offered only when this one's --help names it.
function claudeOffersFable(bin: string): Promise<boolean> {
  return new Promise(res => {
    exec(`"${bin}" --help`, { windowsHide: true, timeout: 8000 }, (err, stdout) => res(!err && /\bfable\b/i.test(stdout)));
  });
}
const agentBins = new Map<string, string>(); // agent id -> executable found by the last scan
// Folders of the agents found off PATH, so the Terminal panel can run them by name.
const agentDirs = () => [...new Set([...agentBins.values()].filter(b => !b.endsWith('.app')).map(b => path.dirname(b)))];

// Asked once and shared: `agy models` can take seconds, and a second scan shouldn't start another.
let cachedAntigravityModels: Promise<string[]> | null = null;
function antigravityModels(bin: string): Promise<string[]> {
  const defaults = AntigravityAgentService.DEFAULT_MODELS;
  cachedAntigravityModels ??= AntigravityAgentService.getAvailableModelsAsync(bin)
    .catch(() => [...defaults])
    .then(models => {
      // shortcut: the built-in list means agy didn't answer (slow or not signed in yet at startup), so ask again next
      // time rather than keep it all session: it lacks newer models a busy one could hand its turn to
      if (models.join() === defaults.join()) cachedAntigravityModels = null;
      return models;
    });
  return cachedAntigravityModels;
}
// Antigravity models that were busy or out of quota, and when each may be tried again. Every run skips them for the
// next free model in agy's list, and goes back to the picked one once it's free.
const agyBusyUntil = new Map<string, number>();
const agyFree = (model: string) => (agyBusyUntil.get(model) ?? 0) <= Date.now();

// `pathValue` searches the PATH as it is now (getTools reads it fresh), so a tool installed since Breeze started is found.
function which(cmd: string, pathValue?: string): Promise<string | null> {
  return new Promise<string | null>(res => {
    const env = pathValue ? toolEnv(process.env, [], process.platform, pathValue) : process.env;
    execFile(isWin ? 'where' : 'which', [cmd], { windowsHide: true, timeout: 4000, env }, (err, stdout) => {
      if (err) { res(null); return; }
      const hits = stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      // On Windows prefer the runnable shim (.cmd/.exe) over the extension-less sh script npm also writes.
      res((isWin && hits.find(h => /\.(?:cmd|exe|bat)$/i.test(h))) || hits[0] || null);
    });
  });
}

// "git version 2.45.1.windows.1" → "2.45.1"
function versionIn(text: string): string | null {
  const token = text.split(/[^\d.]+/).find(t => /^\d+\.\d+/.test(t));
  return token ? token.split('.').slice(0, 3).filter(Boolean).join('.') : null;
}
function versionOf(bin: string): Promise<string | null> {
  // Launching a GUI app's .exe would open its window, so only ask CLIs for a version.
  if (bin.endsWith('.app') || (isWin && /\.exe$/i.test(bin) && !/(?:codex|claude|copilot|git|node)\.exe$/i.test(bin))) return Promise.resolve(null);
  return new Promise<string | null>(res => {
    exec(`"${bin}" --version`, { windowsHide: true, timeout: 8000 }, (err, stdout) => res(err ? null : versionIn(stdout)));
  });
}

// The one terminal command that installs a missing agent, or null where there is none (Antigravity ships as an app).
function agentInstallCmd(id: string, platform: string): string | null {
  if (id === 'claude') return 'npm install -g @anthropic-ai/claude-code';
  if (id === 'codex') return 'npm install -g @openai/codex';
  if (id === 'opencode') return 'npm install -g opencode-ai';
  if (id === 'copilot') return 'npm install -g @github/copilot';
  if (id === 'dsh') return 'npm install -g @deepseek-ai/dsh';
  if (id !== 'local') return null;
  if (platform === 'win32') return 'winget install Ollama.Ollama';
  if (platform === 'darwin') return 'brew install ollama';
  return null;
}

async function locate(commands: string[], paths: string[]): Promise<string | null> {
  const found = await Promise.all(commands.map(c => which(c))); // (not `.map(which)`: that passed the index as the PATH)
  return found.find(Boolean) || paths.find(p => p && fs.existsSync(p)) || null;
}

async function detectAgent(a: AgentDef) {
  let bin = await locate(a.commands, a.paths());
  // VS Code puts a `copilot` launcher on PATH that only says the CLI isn't installed: no version means not found.
  const copilotVersion = a.id === 'copilot' && bin ? await versionOf(bin) : null;
  if (a.id === 'copilot' && !copilotVersion) bin = null;
  if (bin) agentBins.set(a.id, bin);
  else agentBins.delete(a.id);

  let models: string[] = [];
  let version: string | null = null;

  if (a.id === 'codex') {
    const cm = codexModels();
    // Only what Codex's own list names: it is the signed-in account's, so a model its plan lacks is never offered.
    const saved = loadState().codexModel;
    models = cm;
    version = models.includes(saved) ? saved : models[0] ?? null;
    if (saved && version && saved !== version) saveState({ codexModel: version }); // runs must use the one shown
  } else if (a.id === 'antigravity') {
    models = bin ? await antigravityModels(bin) : [...AntigravityAgentService.DEFAULT_MODELS];
    version = loadState().antigravityModel || models[0] || 'claude-sonnet-4-6';
  } else if (a.id === 'claude') {
    // "default" stays a valid --model value for old saved picks, but the picker offers only named models.
    const fable = !!bin && await claudeOffersFable(bin) && await claudeHasFable();
    models = CLAUDE_MODELS.filter(m => m !== 'default' && (fable || m !== 'fable'));
    const saved = loadState().claudeModel;
    version = models.includes(saved) ? saved : 'opus';
  } else if (a.id === 'opencode') {
    models = bin ? await opencodeModels(bin) : [];
    const saved = loadState().opencodeModel;
    version = models.includes(saved) ? saved : models[0] ?? null;
  } else if (a.id === 'copilot') {
    version = copilotVersion; // Copilot picks its model and effort from its own settings (/model)
  } else if (bin && a.id !== 'dsh') { // dsh picks its own model, and `version` is shown as the model
    version = await versionOf(bin);
  }

  return { id: a.id, name: a.name, vendor: a.vendor, url: a.url, found: !!bin, path: bin, version, models, install: bin ? null : agentInstallCmd(a.id, process.platform) };
}

// `force` (the Rescan buttons) looks for the compilers again; otherwise the lookup made at startup is reused.
handle('sys:detect', async (_e, force) => {
  const agents: Record<string, unknown>[] = await Promise.all(AGENTS.map(detectAgent));
  // The API agents (a local LLM server, Gemini, OpenRouter, DeepSeek) speak the OpenAI API instead of being a CLI.
  for (const id of LLM_PROVIDER_IDS) {
    const p = LLM_PROVIDERS[id];
    let llm = await llmConfig(id, id === 'local').catch(() => null);
    // A saved local server may have been closed since: it only counts as found while it answers and still has the
    // model. A cloud agent counts from its saved key, so being offline doesn't hide it (a run checks it).
    if (llm && id === 'local') llm = await llmReachable(llm).then(() => llm, () => null);
    agents.push({
      id, name: p.name, vendor: p.vendor, url: p.getUrl, api: true, found: !!llm?.model, path: llm?.url ?? null, version: llm?.model ?? null,
      models: llm?.models ?? [], install: llm ? null : agentInstallCmd(id, process.platform),
      ...(p.needsKey ? { keyUrl: p.keyUrl, sub: p.sub, billedBy: p.billedBy } : {}),
      ...(id === 'local' ? { off: !!loadState().llmOff } : {}),
    });
  }
  // Gemini sits right after Antigravity, Google's other agent.
  const gi = agents.findIndex(a => a.id === 'gemini');
  if (gi >= 0) agents.splice(agents.findIndex(a => a.id === 'antigravity') + 1, 0, ...agents.splice(gi, 1));
  const { tools: found, pathValue } = await getTools(!!force);
  const tools: Record<string, unknown>[] = await Promise.all([['git', 'Git'], ['node', 'Node.js']].map(async ([cmd, name]) => {
    const bin = await which(cmd, pathValue);
    return { id: cmd, name, found: !!bin, version: bin ? await versionOf(bin) : null, hint: bin ? null : installHint(cmd, process.platform), cmd: bin ? null : installCmd(cmd, process.platform), url: bin ? null : installUrl(cmd, process.platform) };
  }));
  const optionalTools: [string, string, Tool | null, string][] = [['cc', 'C/C++', found.cc, 'c'], ['python', 'Python', found.python, 'py'], ['dotnet', 'C#', found.dotnet, 'cs'], ['java', 'Java', found.java, 'java'], ['rust', 'Rust', found.rustc, 'rs'], ['cargo', 'Cargo', found.cargo, 'rs'], ['maven', 'Maven', found.mvn, 'mvn'], ['lua', 'Lua', found.lua, 'lua'], ['php', 'PHP', found.php, 'php'], ['sqlite', 'SQLite', found.sqlite, 'sql'],
    ['go', 'Go', found.go, 'go'], ['dlv', 'Delve (Go debugger)', found.dlv ?? null, 'dlv'], ['ruby', 'Ruby', found.ruby, 'rb'], ['kotlin', 'Kotlin', found.kotlinc, 'kt'], ['swift', 'Swift', found.swiftc, 'swift'],
    ['dart', 'Dart', found.dart, 'dart'], ['zig', 'Zig', found.zig, 'zig'], ['scala', 'Scala', found.scala, 'scala'], ['elixir', 'Elixir', found.elixir, 'ex'],
    ['haskell', 'Haskell', found.runghc, 'hs'], ['r', 'R', found.rscript, 'r'], ['perl', 'Perl', found.perl, 'pl'], ['groovy', 'Groovy', found.groovy, 'groovy'],
    ['bash', 'Bash', found.bash, 'sh'], ['zsh', 'Zsh', found.zsh, 'zsh'], ['powershell', 'PowerShell', found.pwsh, 'ps']];
  for (const [id, name, t, kind] of optionalTools) {
    tools.push({ id, name, found: !!t, version: t ? versionIn(t.version) : null, optional: true, hint: t ? null : installHint(kind, process.platform), cmd: t ? null : installCmd(kind, process.platform), url: t ? null : installUrl(kind, process.platform) });
  }
  // Language servers, looked for the same way findServer does. TypeScript's comes with Breeze, so it isn't listed.
  const env = await lspEnv();
  const lspPath = env[Object.keys(env).find(k => k.toLowerCase() === 'path') ?? 'PATH'];
  const servers = lspInstalls(process.platform).map(({ kind, name, cmd, url }) => {
    const found = (SERVERS[kind] ?? []).some(s => findOnPath([s.bin], lspPath));
    return { id: `lsp-${kind}`, name, found, version: null, optional: true, hint: found ? null : cmd ?? url, cmd: found ? null : cmd, url: found ? null : url };
  });
  return { agents, tools, servers, platform: process.platform };
});

/* ================= Window & shell IPC ================= */
handle('update:get', () => updateState);
handle('update:download', () => startUpdateDownload());
handle('update:install', () => installUpdate());
// "What's new" after an update: this version's notes from its GitHub release (tag v<version>), the same notes the
// release page shows. null when offline or the release has no notes; the renderer then tries again next launch.
handle('update:notes', async () => {
  const version = app.getVersion();
  try {
    const r = await net.fetch(`https://api.github.com/repos/itsphatto/BreezeCode/releases/tags/v${encodeURIComponent(version)}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Breeze-Code' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return null;
    const rel = await r.json() as { body?: unknown; name?: unknown; html_url?: unknown };
    const body = typeof rel.body === 'string' ? rel.body.trim() : '';
    if (!body) return null;
    return {
      version,
      name: typeof rel.name === 'string' && rel.name ? rel.name : `Breeze Code ${version}`,
      html: markdownBody(body),
      url: typeof rel.html_url === 'string' ? rel.html_url : '',
    };
  } catch (error) {
    logError('release notes')(error);
    return null;
  }
});
handle('sys:openExternal', (_e, url) => openInBrowser(url));
// Opens a terminal running one of the tools list's install commands; anything else is refused.
handle('sys:runCommand', async (_e, cmd) => {
  if (typeof cmd !== 'string') return false;
  const command = cmd.trim();
  const allowed = [
    ...['git', 'node', 'c', 'py', 'cs', 'java', 'rs', 'mvn', 'lua', 'php', 'sql', 'dlv', ...LANG_KINDS].map(kind => installCmd(kind, process.platform)),
    ...['claude', 'codex', 'opencode', 'copilot', 'dsh', 'local'].map(id => agentInstallCmd(id, process.platform)),
    ...lspInstalls(process.platform).map(i => i.cmd),
  ].filter(Boolean) as string[];
  if (!allowed.includes(command)) return false;
  const escaped = command.replaceAll(/[\\"]/g, String.raw`\$&`);
  if (process.platform === 'win32') {
    const comspec = process.env.ComSpec || path.join(process.env.SystemRoot || String.raw`C:\Windows`, 'System32', 'cmd.exe');
    spawn(comspec, ['/c', 'start', 'cmd.exe', '/k', command], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('/usr/bin/osascript', ['-e', `tell application "Terminal" to do script "${escaped}"`], { detached: true, stdio: 'ignore' }).unref();
  } else {
    const term = linuxTerminal(command);
    if (!term) return false;
    const child = spawn(term.file, term.args, { detached: true, stdio: 'ignore' });
    child.on('error', logError('install terminal'));
    child.unref();
  }
  return true;
});
// Linux has no one terminal: Debian's x-terminal-emulator alternative first, then the desktops' own (Ptyxis is
// Fedora's, Console is GNOME's), then common standalone ones. Each runs the command in sh and waits for Enter, so the
// install's output stays readable. Null when none is installed (the page then shows the command to run by hand).
function linuxTerminal(command: string): { file: string; args: string[] } | null {
  const script = `${command}; printf '\\nPress Enter to close. '; read _`;
  const sh = ['sh', '-c', script];
  const candidates: [string, string[]][] = [
    ['x-terminal-emulator', ['-e', ...sh]],
    ['ptyxis', ['--', ...sh]],
    ['gnome-terminal', ['--', ...sh]],
    ['kgx', ['--', ...sh]],
    ['konsole', ['-e', ...sh]],
    ['xfce4-terminal', ['-x', ...sh]],
    ['mate-terminal', ['-x', ...sh]],
    ['lxterminal', ['-e', ...sh]],
    ['tilix', ['-e', ...sh]],
    ['alacritty', ['-e', ...sh]],
    ['kitty', sh],
    ['foot', sh],
    ['wezterm', ['start', '--', ...sh]],
    ['xterm', ['-e', ...sh]],
  ];
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(d => path.isAbsolute(d));
  for (const [name, args] of candidates) {
    for (const dir of dirs) {
      const file = path.join(dir, name);
      try { fs.accessSync(file, fs.constants.X_OK); return { file, args }; } catch { /* not in this folder */ }
    }
  }
  return null;
}
// Full access: build mode runs with no guard. Agents may reach files outside the project, .env files and .git,
// Claude skips every permission check and Codex leaves its sandbox. Off until the user turns it on (Settings → Agents).
const fullAccess = () => loadState().agentFullAccess === true;
handle('agent:fullAccess', (_e, on) => {
  if (typeof on === 'boolean' && on !== fullAccess()) {
    saveState({ agentFullAccess: on });
    for (const h of [...rcHosts.values()]) if (h.runId === null) rcClose(h); // waiting between turns, started with the old setting
  }
  return fullAccess();
});
// Skills view: the agents' skills (removed to the Recycle Bin) and Claude Code's plugins (turned on or off).
const skillDirs = () => ({
  claudeHome: process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'),
  codexHome: process.env.CODEX_HOME || path.join(os.homedir(), '.codex'),
  agentsHome: path.join(os.homedir(), '.agents'),
  geminiHome: path.join(os.homedir(), '.gemini'),
  root,
});
// Skills are shared by every agent: each listing first links any new skill into the agents that don't have it.
handle('skills:list', async () => {
  await skillsLib.shareSkills(skillDirs()).catch(logError('skills'));
  return skillsLib.listSkills(skillDirs());
});
handle('skills:read', (_e, file) => skillsLib.readSkill(file, skillDirs()));
handle('skills:remove', async (_e, dir) => {
  if (!skillsLib.removableSkill(dir, skillDirs())) throw new Error('Breeze can only remove a skill from an agent’s skills folder');
  if (await skillsLib.unlinkSkill(path.resolve(dir), skillDirs())) await shell.trashItem(path.resolve(dir));
  return true;
});
// MCP servers connected in Breeze (handed to Claude Code runs), and the ones Claude Code has set up itself.
const claudeJsonPath = () => (process.env.CLAUDE_CONFIG_DIR ? path.join(process.env.CLAUDE_CONFIG_DIR, '.claude.json') : path.join(os.homedir(), '.claude.json'));
handle('mcp:list', () => ({
  builtIn: mcpLib.builtInServers(BREEZE_TOOLS),
  breeze: ((loadState().mcpServers ?? []) as McpServer[]).map(s => ({ name: s.name, type: s.type, detail: mcpLib.serverDetail(s) })),
  claude: mcpLib.claudeConfigured({ claudeJson: claudeJsonPath(), root: root ?? undefined }),
}));
handle('mcp:add', (_e, input) => {
  const servers: McpServer[] = loadState().mcpServers ?? [];
  const s = mcpLib.normalizeServer(input, servers);
  saveState({ mcpServers: [...servers, s] });
  return { name: s.name, type: s.type, detail: mcpLib.serverDetail(s) };
});
handle('mcp:remove', (_e, name) => {
  saveState({ mcpServers: ((loadState().mcpServers ?? []) as McpServer[]).filter(s => s.name !== name) });
  return true;
});
handle('skills:setPlugin', async (_e, id, on) => {
  const { plugins } = await skillsLib.listSkills(skillDirs());
  if (!plugins.some(p => p.id === id && !p.synced)) throw new Error('No such plugin (a synced plugin is managed by your Claude account)');
  return skillsLib.setPluginEnabled(skillDirs().claudeHome, id, on);
});
handle('agent:setModel', async (_e, { agent, model, effort }) => {
  if (agent === 'codex') {
    const nextState: Record<string, unknown> = { codexModel: model || null };
    if (effort !== undefined) nextState.codexEffort = effort || null;
    saveState(nextState);
    return true;
  }
  if (agent === 'antigravity') {
    const nextState: Record<string, unknown> = { antigravityModel: model || null };
    if (effort !== undefined) nextState.antigravityEffort = effort || null;
    saveState(nextState);
    return true;
  }
  if (agent === 'claude') {
    const nextState: Record<string, unknown> = { claudeModel: CLAUDE_MODELS.includes(model) ? model : null };
    if (effort !== undefined) nextState.claudeEffort = effort || null;
    saveState(nextState);
    return true;
  }
  if (agent === 'opencode') {
    const nextState: Record<string, unknown> = { opencodeModel: typeof model === 'string' && OPENCODE_MODEL.test(model) ? model : null };
    if (effort !== undefined) nextState.opencodeEffort = effort || null;
    saveState(nextState);
    return true;
  }
  return false;
});
// The model card's mode toggles: Claude's fast mode and ultracode, Codex's persistent mode (GPT Astra 6.3).
const AGENT_MODES: Record<string, string> = { 'claude.fast': 'claudeFast', 'claude.ultracode': 'claudeUltracode', 'codex.persistent': 'codexPersistent' };
handle('agent:setMode', async (_e, { agent, mode, on }) => {
  const key = AGENT_MODES[`${agent}.${mode}`];
  if (!key) return false;
  saveState({ [key]: !!on });
  return true;
});
handle('agent:modes', async () => {
  const st = loadState();
  return Object.fromEntries(Object.entries(AGENT_MODES).map(([k, s]) => [k, !!st[s]]));
});
handle('live:status', async () => ({ available: await hasLiveIndex(), running: !!liveServer, url: await liveIndexUrl() }));
handle('live:start', () => startLiveServer());
handle('live:stop', async () => {
  stopLiveServer();
  return { available: await hasLiveIndex(), running: false, url: await liveIndexUrl() };
});
handle('win:reload', () => win?.webContents.reload());
handle('win:devtools', () => win?.webContents.toggleDevTools());
handle('win:memory', () => memoryReport());
handle('win:showLog', () => {
  log.write(`Breeze Code ${app.getVersion()} on ${process.platform} ${process.getSystemVersion()} ${process.arch}`); // so there is a file, and it says which version
  shell.showItemInFolder(log.file);
});
// File → Exit while a chat's agent works closes the window instead: Breeze quits once it's done (hideToTray).
handle('win:quit', () => (chatsWorking() && win ? win.close() : app.quit()));
// The window's own background follows Settings → Appearance.
const THEME_BG: Record<string, string> = { dark: '#1d1d1f', contrast: '#000000', light: '#ffffff' };
let themeBg = THEME_BG.light, glassOn = false, themeName = 'light';
// The system's frosted material is tinted light or dark by the OS theme; while Glass is on it follows Breeze's theme.
const tintGlass = () => { nativeTheme.themeSource = glassOn ? (themeName === 'light' ? 'light' : 'dark') : 'system'; };
handle('win:theme', (_e, theme) => {
  if (!THEME_BG[theme]) return;
  themeBg = THEME_BG[theme];
  themeName = theme;
  if (glassOn) tintGlass();
  if (glassOn) return; // glass keeps the windows see-through
  if (win) win.setBackgroundColor(themeBg);
  for (const t of termWins.values()) if (!t.win.isDestroyed()) t.win.setBackgroundColor(themeBg);
});
// Windows 10 (and Windows 11 before 22H2) has no backgroundMaterial, so the blur is asked of the window manager
// directly: SetWindowCompositionAttribute with the blur-behind accent (3; 0 turns it off). Breeze has no native module,
// so a short PowerShell makes the call. Blur-behind, not the acrylic accent: on Windows 10 acrylic makes dragging and
// resizing the window lag. Resolves whether the call took.
const BLUR_CS = `using System; using System.Runtime.InteropServices;
public static class BreezeBlur {
  [StructLayout(LayoutKind.Sequential)] struct Accent { public int State, Flags; public uint Color; public int Anim; }
  [StructLayout(LayoutKind.Sequential)] struct Data { public int Attr; public IntPtr Ptr; public int Size; }
  [DllImport("user32.dll")] static extern int SetWindowCompositionAttribute(IntPtr hwnd, ref Data data);
  public static int Set(long hwnd, int state) {
    var a = new Accent { State = state, Flags = 2 };
    int size = Marshal.SizeOf(a); IntPtr p = Marshal.AllocHGlobal(size);
    try { Marshal.StructureToPtr(a, p, false); var d = new Data { Attr = 19, Ptr = p, Size = size }; return SetWindowCompositionAttribute(new IntPtr(hwnd), ref d); }
    finally { Marshal.FreeHGlobal(p); }
  }
}`;
function windowsBlur(w: BrowserWindow, on: boolean): Promise<boolean> {
  const handle = w.getNativeWindowHandle();
  const hwnd = handle.length >= 8 ? handle.readBigUInt64LE(0) : BigInt(handle.readUInt32LE(0));
  const script = `Add-Type -TypeDefinition @'\n${BLUR_CS}\n'@\nexit ([int]([BreezeBlur]::Set(${hwnd}, ${on ? 3 : 0}) -eq 0))`;
  return new Promise(resolve => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, timeout: 20_000 }, err => resolve(!err)));
}
// Appearance → Glass: the system blurs and tints whatever is behind the window (acrylic on Windows 11 22H2+, a blur on
// older Windows, vibrancy on macOS) and the page draws its panels see-through over it. Returns false where the system
// can't (Linux, or a Windows call that failed).
// Asks the system for (or drops) the frosted material behind one window. Resolves whether it took.
async function setWindowGlass(w: BrowserWindow, on: boolean): Promise<boolean> {
  if (process.platform === 'win32') {
    const build = Number(process.getSystemVersion().split('.')[2]); // backgroundMaterial needs Windows 11 22H2 (22621)
    if (build >= 22621) w.setBackgroundMaterial(on ? 'acrylic' : 'none');
    else if (!(await windowsBlur(w, on)) && on) return false;
  } else if (process.platform === 'darwin') {
    w.setVibrancy(on ? 'under-window' : null);
  } else {
    return false;
  }
  if (w.isDestroyed()) return false; // closed while PowerShell ran
  w.setBackgroundColor(on ? '#00000000' : themeBg);
  return true;
}
handle('win:glass', async (_e, on) => {
  if (!win) return false;
  on = on === true;
  if (!(await setWindowGlass(win, on)) && on) return false;
  if (!win) return false;
  glassOn = on;
  tintGlass();
  // Terminal windows follow: their page turns see-through from the same setting (termwin.ts).
  for (const t of termWins.values()) if (!t.win.isDestroyed()) setWindowGlass(t.win, on).catch(logError('terminal glass'));
  return true;
});
// Glass keeps its text readable over whatever is behind the window (settings.ts tuneGlass). The page watches the
// display through a small, slow capture stream of its own and reads brightness from it; main only says which display
// the window is on (as a capture source) and where on it the window's content is, as fractions of the display. null
// where it isn't offered: Windows 10 only (Windows 11's acrylic and macOS's vibrancy tint the backdrop themselves,
// and macOS would ask for the Screen Recording permission), and not while the window is hidden.
const screenSources = new Map<string, string>(); // display id → capture source id; looked up once (it takes ~0.4s)
handle('win:backdropWhere', async () => {
  const visible = () => !!win && glassOn && !win.isMinimized() && win.isVisible();
  if (process.platform !== 'win32' || Number(process.getSystemVersion().split('.')[2]) >= 22000 || !visible()) return null;
  const displays = screen.getAllDisplays();
  if (screenSources.size !== displays.length || displays.some(d => !screenSources.has(String(d.id)))) {
    screenSources.clear();
    const found = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).catch(() => []);
    for (const s of found) screenSources.set(s.display_id || String(displays[0].id), s.id);
  }
  if (!win || !visible()) return null;
  const b = win.getContentBounds(), d = screen.getDisplayMatching(b), source = screenSources.get(String(d.id));
  if (!source) return null;
  return { source, x: (b.x - d.bounds.x) / d.bounds.width, y: (b.y - d.bounds.y) / d.bounds.height, w: b.width / d.bounds.width, h: b.height / d.bounds.height };
});
// Appearance → Custom background: the picture is copied into the app's own folder (so moving or deleting the original
// is fine) and the page reads it from there. Returns its file URL, or null if the picker was cancelled.
const BACKDROP_TYPES = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif']);
const BACKDROP_MAX = 40 * 1024 * 1024;
handle('win:pickBackdrop', async () => {
  const r = await dialog.showOpenDialog(win!, {
    title: 'Choose a background picture', buttonLabel: 'Use picture', defaultPath: app.getPath('pictures'),
    filters: [{ name: 'Pictures', extensions: [...BACKDROP_TYPES].map(e => e.slice(1)) }], properties: ['openFile'],
  });
  const src = r.filePaths[0];
  if (r.canceled || !src) return null;
  const ext = path.extname(src).toLowerCase();
  if (!BACKDROP_TYPES.has(ext)) throw new Error('Pick a PNG, JPG, WebP, GIF, BMP or AVIF picture.');
  if ((await fsp.stat(src)).size > BACKDROP_MAX) throw new Error('That picture is over 40 MB. Pick a smaller one.');
  const dir = path.join(app.getPath('userData'), 'backdrop');
  await fsp.mkdir(dir, { recursive: true });
  for (const old of await fsp.readdir(dir).catch(() => [] as string[])) await fsp.rm(path.join(dir, old), { force: true }).catch(() => undefined);
  const dest = path.join(dir, `background-${Date.now()}${ext}`); // a new name each time, so the page never shows a cached one
  await fsp.copyFile(src, dest);
  return { url: pathToFileURL(dest).href, name: path.basename(src) };
});
// Developer mode swaps the window, taskbar and dock icon for the flipped one, and back.
handle('win:devIcon', (_e, on) => {
  const icon = on ? APP_ICON_DEV : APP_ICON;
  if (win) isWin ? showTaskbarIcon(win, icon) : win.setIcon(icon);
  if (process.platform === 'darwin') app.dock?.setIcon(icon);
});
// The page's own minimize, maximize and close buttons.
handle('win:minimize', () => win?.minimize());
handle('win:toggleMaximize', () => { if (win) win.isMaximized() ? win.unmaximize() : win.maximize(); });
handle('win:close', () => win?.close());
handle('win:isMaximized', () => !!win?.isMaximized());
// The same buttons on the popped-out terminal's window (Terminal → ... → Pop out Terminal), which the IDE's page draws.
let termPopupWin: BrowserWindow | null = null;
// Ctrl+R (Cmd+R) reloads from every Breeze window. The IDE's page handles it itself (commands.ts, which keeps a rebound
// key working); here it's the other pages that have the keyboard: a terminal window reloads itself, the Vibe Mode
// feed reloads its feed, and the popped-out terminal (a page of the IDE's) reloads the IDE.
app.on('web-contents-created', (_e, wc) => {
  wc.on('before-input-event', (e, input) => {
    const mod = process.platform === 'darwin' ? input.meta : input.control;
    if (input.type !== 'keyDown' || !mod || input.alt || input.shift || input.key.toLowerCase() !== 'r') return;
    if (wc.getType() === 'webview' || wc.getType() === 'remote' || wc === win?.webContents || wc.getURL().startsWith('devtools://')) return;
    e.preventDefault();
    if (termPopupWin && !termPopupWin.isDestroyed() && wc === termPopupWin.webContents) win?.webContents.reload();
    else wc.reload();
  });
});
handle('win:termPopup', (_e, action) => {
  const w = termPopupWin;
  if (!w || w.isDestroyed()) return;
  if (action === 'minimize') w.minimize();
  else if (action === 'toggleMaximize') w.isMaximized() ? w.unmaximize() : w.maximize();
});
handle('win:edit', (_e, role) => {
  const wc = win?.webContents;
  if (wc && ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'].includes(role)) wc[role as 'undo']();
});

/* ================= Secrets (encrypted with the OS keychain) ================= */
const secretsPath = () => path.join(app.getPath('userData'), 'breeze-secrets.json');
// Throws when the file is there but can't be read, so setSecret never saves over sign-ins it didn't see.
function readSecrets(): Record<string, string> {
  const all = readJson(secretsPath());
  return all && typeof all === 'object' ? all as Record<string, string> : {};
}
// Linux without a secret store (no GNOME Keyring, KWallet or KeePassXC running: minimal window managers, WSL,
// servers) has no OS key to encrypt with. Breeze then uses Chromium's built-in key, as VS Code and Chrome do there:
// the file is only obscured, so it is also kept readable by this user alone (0600). Windows and macOS always have one.
// (Chromium picks the store from the desktop; on Sway or i3 with GNOME Keyring, `--password-store=gnome-libsecret`
// uses it. Breeze doesn't force that switch: with no Secret Service running it leaves no way to save at all.)
let secretsPlain = false;
function secretsReady(): boolean {
  if (safeStorage.isEncryptionAvailable()) return true;
  if (process.platform !== 'linux' || secretsPlain) return false;
  secretsPlain = true;
  console.warn('[secrets] No Linux secret store (GNOME Keyring, KWallet or KeePassXC) was found. Sign-in tokens are kept in', secretsPath(), 'readable by this user only, without OS encryption.');
  safeStorage.setUsePlainTextEncryption(true);
  return safeStorage.isEncryptionAvailable();
}
function getSecret(name: string): string | null {
  let enc: string | undefined;
  try { enc = readSecrets()[name]; } catch (e) { logError('reading sign-ins')(e); return null; }
  if (!enc || !secretsReady()) return null;
  try { return safeStorage.decryptString(Buffer.from(enc, 'base64')); } catch { return null; }
}
function setSecret(name: string, value: string | null | undefined): void {
  const all = readSecrets();
  if (value == null) delete all[name];
  else {
    if (!secretsReady()) throw new Error('Secure storage is not available on this computer');
    all[name] = safeStorage.encryptString(value).toString('base64');
  }
  writeAtomic(secretsPath(), JSON.stringify(all), 0o600);
  if (process.platform !== 'win32') { try { fs.chmodSync(secretsPath(), 0o600); } catch { /* best effort on an odd file system */ } }
}

/* ================= LLM APIs (Ollama, LM Studio or any OpenAI-compatible server; Gemini; OpenRouter; DeepSeek) ================= */
import { LLM_PROVIDERS, LLM_PROVIDER_IDS, isLlmAgent, filterModels, defaultModel, contextWindow, friendlyError, extraHeaders, keyCheckPath, refreshedEntry, keepsReasoning, withoutThinkingBody, agentBody, effortBody, type LlmProviderId, type ModelList } from './llmproviders';
// The usual addresses of Ollama and LM Studio, tried when nothing is configured yet.
const LLM_DEFAULTS = ['http://127.0.0.1:11434/v1', 'http://127.0.0.1:1234/v1'];
// The server address without trailing slashes.
function llmBase(url: unknown): string {
  const s = String(url || '').trim();
  let end = s.length;
  while (end > 0 && s[end - 1] === '/') end--;
  return s.slice(0, end);
}
const llmHeaders = (key?: string | null): Record<string, string> => (key ? { Authorization: `Bearer ${key}` } : {});
// HTTP statuses that mean the key, quota or credits are the problem: retrying without streaming or tools won't help.
const LLM_ACCOUNT_STATUS = new Set([401, 402, 403, 429]);
const accountError = (err: unknown): boolean => LLM_ACCOUNT_STATUS.has(Number((err as { status?: number })?.status));

async function llmModels(provider: LlmProviderId, url: unknown, key: string | null | undefined, timeout = 5000): Promise<ModelList> {
  const r = await fetch(`${llmBase(url)}/models`, { headers: { ...llmHeaders(key), ...extraHeaders(provider) }, signal: AbortSignal.timeout(timeout) });
  const j: Loose = await r.json().catch(() => ({}));
  if (!r.ok) throw friendlyError(provider, r.status, j);
  return filterModels(provider, j);
}
// One API agent's saved setup. Ollama (`local`) keeps its own state keys (llmUrl…, secret llmKey) and, with `probe`,
// is otherwise found at the first usual address that answers (it is then saved). The cloud providers are saved
// under llmProviders[id], with their key in the secrets file; they count as set up once a key and model are saved.
interface LlmConfig { provider: LlmProviderId; url: string; model?: string | null; models: string[]; contexts: Record<string, number>; key: string | null }
async function llmConfig(provider: LlmProviderId, probe?: boolean): Promise<LlmConfig | null> {
  const s = loadState();
  if (provider !== 'local') {
    const saved = s.llmProviders?.[provider];
    const key = getSecret(LLM_PROVIDERS[provider].keySecret);
    if (!saved?.model || !key) return null;
    return { provider, url: LLM_PROVIDERS[provider].url!, model: saved.model, models: saved.models || [], contexts: saved.contexts || {}, key };
  }
  if (s.llmUrl) return { provider, url: s.llmUrl, model: s.llmModel, models: s.llmModels || [], contexts: {}, key: getSecret('llmKey') };
  if (!probe || s.llmOff) return null;
  const answers = await Promise.all(LLM_DEFAULTS.map(u => llmModels('local', u, null, 700).then(({ models }) => ({ url: u, models }), () => null)));
  const hit = answers.find(Boolean);
  if (!hit) return null;
  saveState({ llmUrl: hit.url, llmModel: hit.models[0], llmModels: hit.models });
  return { provider, url: hit.url, model: hit.models[0], models: hit.models, contexts: {}, key: null };
}

// Checks that the saved server still answers and still has the chosen model (the user may have closed or unloaded
// it). A cloud provider's own answer (a bad key, no quota) is passed on; only a network failure gets the generic text.
async function llmReachable(cfg: LlmConfig): Promise<string[]> {
  const name = LLM_PROVIDERS[cfg.provider].name;
  let fresh: ModelList;
  try { fresh = await llmModels(cfg.provider, cfg.url, cfg.key, cfg.provider === 'local' ? 2500 : 8000); }
  catch (err) {
    if (cfg.provider === 'local') throw new Error('The local LLM server is not running. Start Ollama or LM Studio again, or choose another agent.');
    if ((err as { status?: number }).status) throw err;
    throw new Error(`Couldn't reach ${name}. Check your internet connection.`);
  }
  const { models } = fresh;
  // A cloud provider adds and drops models over time: the saved list (the Setup picker's) follows what it offers now.
  if (cfg.provider !== 'local') {
    const saved = loadState().llmProviders?.[cfg.provider];
    const next = saved?.model ? refreshedEntry(saved, fresh, cfg.provider) : null;
    if (next) saveLlmProvider(cfg.provider, next);
    // The saved model was dropped and moved: this run uses the new one too.
    if (next && cfg.model === saved?.model && next.model !== saved.model) cfg.model = next.model;
  }
  if (cfg.model && !models.includes(cfg.model)) {
    throw new Error(cfg.provider === 'local'
      ? `${cfg.model} is no longer loaded on the local LLM server. Load it again or pick another model.`
      : `${name} no longer offers ${cfg.model}. Pick another model in Settings → Run Setup Again.`);
  }
  return models;
}

// With no address, the usual local addresses are tried with the key.
async function llmFind(key: string): Promise<{ url: string; models: string[] }> {
  const errors: Error[] = [];
  for (const u of LLM_DEFAULTS) {
    try { return { url: u, models: (await llmModels('local', u, key, 1500)).models }; } catch (err) { errors.push(err as Error); }
  }
  const answered = errors.find(e => !/fetch failed|timeout|aborted|ECONNREFUSED/i.test(e.message));
  throw answered || new Error('No local LLM server is running. Start Ollama or LM Studio, then connect again.');
}
function llmProvider(provider: unknown): LlmProviderId {
  if (!isLlmAgent(provider)) throw new Error('Unknown model provider');
  return provider;
}
// A cloud provider's saved entry, changed without touching the others'.
function saveLlmProvider(provider: LlmProviderId, entry: { model: string; models: string[]; contexts: Record<string, number> } | null): void {
  const all = { ...(loadState().llmProviders || {}) };
  if (entry) all[provider] = entry; else delete all[provider];
  saveState({ llmProviders: all });
}
handle('llm:connect', async (_e, provider, url, key) => {
  const id = llmProvider(provider);
  key = String(key || '').trim();
  if (id !== 'local') {
    const p = LLM_PROVIDERS[id];
    if (!key) throw new Error(`Paste your ${p.name} API key first`);
    const { models, contexts } = await llmModels(id, p.url, key);
    // Where the model list doesn't need a key, a separate call checks it, so a typo fails here and not mid-run.
    const check = keyCheckPath(id);
    if (check) {
      const r = await fetch(`${p.url}${check}`, { headers: { ...llmHeaders(key), ...extraHeaders(id) }, signal: AbortSignal.timeout(5000) });
      if (!r.ok) throw friendlyError(id, r.status, await r.json().catch(() => ({})));
    }
    const model = defaultModel(id, models);
    setSecret(p.keySecret, key);
    saveLlmProvider(id, { model, models, contexts });
    return { url: p.url, model, models };
  }
  url = llmBase(url);
  if (!url) ({ url } = await llmFind(key));
  if (!/^https?:\/\/[^\s/]+/i.test(url)) throw new Error('Enter the server address, for example http://localhost:11434/v1');
  const { models } = await llmModels('local', url, key);
  setSecret('llmKey', key || null);
  saveState({ llmUrl: url, llmModel: models[0], llmModels: models, llmOff: false });
  return { url, model: models[0], models };
});
handle('llm:setModel', (_e, provider, model, effort) => {
  const id = llmProvider(provider);
  if (id === 'gemini' && effort !== undefined) saveState({ geminiEffort: effortArg(effort) }); // the only API agent with an effort (effortBody)
  if (id !== 'local') {
    const saved = loadState().llmProviders?.[id];
    if (!saved || !(saved.models || []).includes(model)) throw new Error(`${LLM_PROVIDERS[id].name} doesn't offer that model`);
    saveLlmProvider(id, { ...saved, model });
    return;
  }
  if (!(loadState().llmModels || []).includes(model)) throw new Error('That model is not on the server');
  saveState({ llmModel: model });
});
// Forget the provider. For Ollama, also stop looking for a server until the user connects again.
handle('llm:disconnect', (_e, provider) => {
  const id = llmProvider(provider);
  setSecret(LLM_PROVIDERS[id].keySecret, null);
  if (id !== 'local') return saveLlmProvider(id, null);
  saveState({ llmUrl: null, llmModel: null, llmModels: null, llmOff: true });
});

/* ================= Emmet ================= */
// Expands an abbreviation to a snippet with ${N} fields, or null when there is nothing to expand.
handle('emmet:expand', (_e, abbr, syntax) => expandAbbr(String(abbr).slice(0, 500), syntax));

/* ================= Agents ================= */
// Every run streams normalized events to the renderer:
// session · text · plan · tool · file · note · error · done
// One agent run in progress: its process (or service), and what stopRun needs to stop it. Other fields are set by startRun.
interface Run { agent?: string; child?: ChildProcess; service?: { stop(): Promise<unknown> }; onStopped?: () => void; abort?: AbortController; stopped?: boolean; [key: string]: Loose }
const runs = new Map<number, Run>();
let nextRun = 1;
// A chat run's events, kept so a page that reloaded or crashed takes the run back (agent:live) and shows it again.
interface LiveRun { runId: number; agent: string; mode: string; box: boolean; chat: string; events: Loose[]; done: boolean }
const liveRuns = new Map<number, LiveRun>();
const LIVE_MAX = 50_000; // shortcut: a run past this many events stops recording, so a reload shows it cut short; trim text deltas if that bites
const chatsWorking = () => [...liveRuns.values()].filter(r => !r.done).length;
function sendEvent(runId: number | string, ev: Loose): void {
  const live = liveRuns.get(Number(runId));
  if (live && ev?.t !== 'draft' && live.events.length < LIVE_MAX) live.events.push(ev); // drafts are big and only preview a write
  if (live && ev?.t === 'done') {
    live.done = true;
    setTimeout(() => liveRuns.delete(live.runId), 60_000); // a page reloading right now still gets its ending
    chatRunEnded();
  }
  win?.webContents.send('agent:event', runId, ev);
}
// A team run's events go through its coordinator first, which hides the claim pass and enforces ownership.
// A dropped team keeps the runs still going until their done, so a team stopped by a folder change hears them end.
const teamOf = new Map<number, { team: TeamCoordinator | BoardCoordinator; done: boolean }>(); // runId -> its team or board
// A shell command starting or ending (`end`), for a board run only: the board blames a file the command names and
// the folder watcher sees change on that box. Nothing for the chat (its `tool` line shows the command).
let shellSeq = 0; // ids for the Local LLM's commands
function shellEvent(runId: number, id: string, command?: string): void {
  if (teamOf.get(runId)?.team instanceof BoardCoordinator) emit(runId, command === undefined ? { t: 'shell', id, end: true } : { t: 'shell', id, command });
}
function emit(runId: number, ev: Loose): void {
  watchImages(runId, ev);
  noteFolderMove(runId, ev);
  if (ev?.t === 'done' && ev.tokens) addUsage(runs.get(runId)?.agent, ev.tokens);
  // An agentic task's step runs show in Breeze Space's chat like any run. Its planning run stays out of the chat
  // (the plan card shows the result), except a question it asks, which needs an answer.
  const tc = taskRuns.get(runId);
  if (tc?.mode === 'plan') {
    if (ev?.t === 'question' || ev?.t === 'question-end') win?.webContents.send('agent:task', { type: 'question', taskId: tc.taskId, ev });
    tc.onEvent(ev);
    return;
  }
  if (tc) {
    sendEvent(runId, ev?.t === 'text' && typeof ev.text === 'string' ? { ...ev, text: core.stripStepMarkers(ev.text) } : ev);
    tc.onEvent(ev);
    return;
  }
  const entry = teamOf.get(runId);
  if (entry) {
    if (ev?.t === 'done') {
      entry.done = true;
      if (teams.get(entry.team.id) !== entry.team) teamOf.delete(runId);
    }
    if (entry.team.observe(runId, ev)) return;
  }
  sendEvent(runId, ev);
}
// The folder a run's paths are shown from: a board box's own folder, which another folder may have been opened over.
const runFolder = (runId: number): string | null => { const t = teamOf.get(runId)?.team; return t instanceof BoardCoordinator ? t.root : root; };
const relOut = (p: string | null | undefined, runId: number): string => {
  const from = runFolder(runId);
  if (!p || !from) return p || '';
  const r = path.relative(from, path.resolve(from, p));
  return r.startsWith('..') ? p : r.split(path.sep).join('/');
};
const SAFE_ID = /^[\w-]{6,80}$/;

// `opts.team` ({ coordinator, agentId }) only ever comes from a TeamCoordinator, never from the renderer.
function launchRun(opts: Loose): number {
  const runId = nextRun++;
  if (opts?.team) teamOf.set(runId, { team: opts.team.coordinator, done: false });
  startRun(runId, opts).catch((err: Error) => {
    emit(runId, { t: 'error', text: err.message });
    emit(runId, { t: 'done', ok: false });
    runs.delete(runId);
  });
  return runId;
}
// A stopped run that is still going always ends with a done (teams wait for it).
function stopRun(runId: number | string): void {
  runId = Number(runId);
  const r = runs.get(runId);
  if (!r) return;
  r.stopped = true;
  questions.cancelRun(runId); // a question it was waiting on is closed, unanswered
  if (r.service) r.service.stop().then(r.onStopped, r.onStopped); // the service drops its exit event once stopped
  if (r.child) killTree(r.child);
  r.abort?.abort();
}
handle('agent:run', (_e, opts) => {
  const chat = chatKeyOf(opts?.chat);
  brainPrompt(opts?.taskBase || root || (opts?.box ? boxDir() : null), opts?.prompt, chat);
  const runId = launchRun({ ...opts, team: null });
  if (chat) {
    runChat.set(runId, chat);
    liveRuns.set(runId, { runId, agent: String(opts?.agent ?? ''), mode: String(opts?.mode ?? 'build'), box: !!opts?.box, chat, events: [], done: false });
  }
  return runId;
});
handle('agent:live', () => [...liveRuns.values()]);
// One user message in Claude Code's stream-json input.
const claudeUserLine = (text: string) => `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } })}\n`;
// A message sent while the agent works, added to the task it is on. Only Claude Code takes one mid-task, and only
// before its turn ends; false tells the page to queue it as the next message instead.
handle('agent:steer', (_e, runId, text) => {
  const r = runs.get(Number(runId));
  const msg = String(text ?? '').trim();
  if (!msg || !r || r.stopped || r.agent !== 'claude' || !r.steerable || !r.child?.stdin?.writable) return false;
  r.child.stdin.write(claudeUserLine(msg.slice(0, 100_000)));
  rcHostOfRun(Number(runId))?.sent.push(msg.slice(0, 100_000));
  return true;
});

/* ----- Remote Control: a Claude Code chat also open in the Claude app and on claude.ai ----- */
// Settings → Agents → Remote Control (on unless turned off). A chat's Claude Code process then stays open between
// turns, so the Claude app can reach it: what is said in Breeze shows there, and a message sent from the phone starts
// a turn here (agent:remote tells the page, which shows it in the chat). Print mode ignores --remote-control, so it is
// turned on with a control request on stdin. Without a claude.ai subscription sign-in that request fails, and the chat
// runs one process per turn as before.
interface RcHost {
  chat: string; key: string; base: string; mode: string; box: boolean; pick: Run['pick'];
  child: ChildProcess; run: Run; runId: number | null; mcpRun: number; ctx: StreamCtx;
  session: string | null; reqId: string; on: boolean; failed: boolean; sent: string[]; used: number;
}
const rcHosts = new Map<string, RcHost>(); // chat key -> its open process
const RC_MAX_HOSTS = 3; // each open chat costs a Claude Code process; the least recently used idle one closes first
let rcRefused = false; // Claude Code refused Remote Control (no subscription sign-in): not asked again until restart
const rcAnnounced = new Set<string>(); // chats told this session that they are open in the Claude app
const rcCtx = (): StreamCtx => ({ done: false, lastError: '', stderr: '', lastText: '' });
const rcKey = (mode: string, pick: Run['pick'], base: string) => JSON.stringify([mode, pick?.model ?? null, pick?.effort ?? null, base, loadState().claudeModel ?? null, loadState().claudeEffort ?? null, !!loadState().claudeFast, !!loadState().claudeUltracode, fullAccess()]);
const rcHostOfRun = (runId: number): RcHost | undefined => [...rcHosts.values()].find(h => h.runId === runId);
const rcText = (content: unknown): string => typeof content === 'string' ? content
  : Array.isArray(content) ? content.map((c: Loose) => (c?.type === 'text' && typeof c.text === 'string' ? c.text : c?.type === 'image' ? '[image]' : '')).filter(Boolean).join('\n') : '';
// An idle process is ended by closing its input; one in a turn is stopped like any run.
function rcClose(host: RcHost): void {
  if (rcHosts.get(host.chat) === host) rcHosts.delete(host.chat);
  if (host.runId !== null) { stopRun(host.runId); return; }
  host.child.stdin?.end();
  const kill = setTimeout(() => killTree(host.child), 5000);
  host.child.once('close', () => clearTimeout(kill));
}
function rcTrim(): void {
  const idle = [...rcHosts.values()].filter(h => h.runId === null).sort((a, b) => a.used - b.used);
  while (rcHosts.size > RC_MAX_HOSTS && idle.length) rcClose(idle.shift()!);
}
// Hands a chat's open process the new turn, or returns false when it has none that fits (a new one is started).
function rcReuse(runId: number, run: Run, chat: string, key: string, session: string | null | undefined, mode: string, prompt: string): boolean {
  const host = rcHosts.get(chat);
  if (!host) return false;
  if (host.runId !== null || host.key !== key || !session || host.session !== session || !host.child.stdin?.writable) { rcClose(host); return false; }
  breezeMcp.move(host.mcpRun, runId);
  Object.assign(host, { runId, run, mcpRun: runId, ctx: rcCtx(), used: Date.now() });
  run.child = host.child;
  run.steerable = true;
  const text = claudeTurnPrompt(mode, `${STEPS_NOTE}\n\n${prompt}`); // as cliArgs words a new process's first turn
  host.sent.push(text);
  host.child.stdin.write(claudeUserLine(text));
  return true;
}
// A message from the Claude app while the chat is idle: it becomes a run of its own, which the page takes on.
function rcRemoteTurn(host: RcHost, text: string): void {
  const runId = nextRun++;
  const run: Run = { agent: 'claude', child: host.child, abort: undefined, stopped: false, team: null, pick: host.pick, steerable: false };
  runs.set(runId, run);
  imageRuns.set(runId, { base: host.base, agent: 'claude', pending: '', shown: new Set() });
  runChat.set(runId, host.chat);
  liveRuns.set(runId, { runId, agent: 'claude', mode: host.mode, box: host.box, chat: host.chat, events: [], done: false });
  breezeMcp.move(host.mcpRun, runId);
  Object.assign(host, { runId, run, mcpRun: runId, ctx: rcCtx(), used: Date.now() });
  win?.webContents.send('agent:remote', { runId, chat: host.chat, agent: 'claude', mode: host.mode, text });
}
// The turn is over (its result came): its done goes out now, and the process waits for the next message.
function rcEndTurn(host: RcHost): void {
  const runId = host.runId, ctx = host.ctx;
  if (runId === null) return;
  host.runId = null;
  host.run.steerable = false;
  host.used = Date.now();
  runs.delete(runId); // first, as when a process ends: Claude's tokens are counted from its own logs, not from done
  questions.cancelRun(runId);
  if (ctx.done) emit(runId, ctx.final ?? { t: 'done', ok: true, tokens: ctx.tokens });
  else { emit(runId, { t: 'error', text: ctx.lastError || 'Claude Code stopped with an error' }); emit(runId, { t: 'done', ok: false }); }
}
// Lines only a kept-open process has. True when the line is handled here and is not part of a turn.
function rcLine(host: RcHost, d: Loose): boolean {
  if (d?.type === 'control_response' && d.response?.request_id === host.reqId) {
    if (d.response.subtype === 'success') {
      host.on = true;
      const url = String(d.response.response?.session_url ?? '');
      if (host.runId !== null && !rcAnnounced.has(host.chat)) {
        rcAnnounced.add(host.chat);
        emit(host.runId, { t: 'note', text: `Remote Control is on: this chat is also in the Claude app${/^https:\/\/claude\.ai\//.test(url) ? ` and at ${url}` : ''}.` });
      }
    } else {
      host.failed = rcRefused = true;
      if (host.runId === null) rcClose(host);
    }
    return true;
  }
  if (d?.type === 'system' && d.subtype === 'init' && d.session_id) host.session = String(d.session_id);
  if (d?.type === 'system' && d.subtype === 'bridge_state') return true;
  const content = d?.message?.content;
  const said = d?.type === 'user' && !d.parent_tool_use_id && !d.isCompactSummary && !d.isMeta && !d.isSynthetic
    && !(Array.isArray(content) && content.some((c: Loose) => c?.type === 'tool_result'));
  if (said) {
    const text = rcText(d.message?.content);
    const mine = host.sent.indexOf(text);
    if (mine !== -1) { host.sent.splice(mine, 1); return true; } // ours, read back (--replay-user-messages)
    if (!text) return true;
    if (host.runId === null) rcRemoteTurn(host, text);
    else emit(host.runId, { t: 'note', text: `From the Claude app: ${text}` });
    return true;
  }
  // Claude answering with no turn open: a message from the app that was not read back. Its turn starts unnamed.
  if (host.runId === null && d?.type === 'assistant') rcRemoteTurn(host, '');
  return host.runId === null;
}
handle('agent:remoteControl', (_e, on) => {
  if (on) { rcRefused = false; return true; }
  for (const h of [...rcHosts.values()]) if (h.runId === null) rcClose(h);
  return true;
});
app.on('before-quit', () => { for (const h of rcHosts.values()) killTree(h.child); rcHosts.clear(); });

/* ----- Agent usage: tokens each agent used this month, and how much of its plan is left ----- */
// Tokens come from Claude's and Codex's own logs (below) and, for other agents, from each finished run in Breeze.
// Plan limits are only what the agents report themselves: asked live with each one's saved sign-in, else Claude's
// last stream (rate_limit_event) and Codex's session logs. Antigravity reports neither, a local model has no limit.
const usageMonth = () => new Date().toISOString().slice(0, 7);
function addUsage(agent: string | undefined, tokens: number): void {
  if (!agent) return;
  const s = loadState(), all = s.usage || {};
  const cur = all[agent]?.month === usageMonth() ? all[agent] : { month: usageMonth(), tokens: 0 };
  // Each day's total too (the last 30 kept), for Home's Agent graph; agents that keep no logs of their own have only this.
  const today = new Date().toISOString().slice(0, 10), cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const days: Record<string, number> = Object.fromEntries(Object.entries({ ...(s.usageDays?.[agent] || {}) }).filter(([d]) => d >= cutoff)) as Record<string, number>;
  days[today] = (days[today] || 0) + tokens;
  saveState({
    usage: { ...all, [agent]: { month: cur.month, tokens: cur.tokens + tokens } },
    usageDays: { ...(s.usageDays || {}), [agent]: days },
    usageLast: { ...(s.usageLast || {}), [agent]: Date.now() },
  });
}
const windowLabel = (min: number) => (({ 300: '5-hour', 10080: 'Weekly', 43200: 'Monthly' }) as Record<number, string>)[min] || `${Math.round(min / 60)}-hour`;
// A window whose reset time has passed is empty again until the agent next reports.
const limitWindow = (label: string, usedPct: number, resetsAt?: number | null) =>
  resetsAt && resetsAt * 1000 < Date.now() ? { label, used: 0, resetsAt: null } : { label, used: Math.min(100, Math.max(0, usedPct)), resetsAt: resetsAt || null };
const FABLE_WEEK = 'Weekly (Fable)';
const CLAUDE_WINDOWS: Record<string, string> = { five_hour: '5-hour', seven_day: 'Weekly', seven_day_overage_included: FABLE_WEEK, seven_day_opus: 'Weekly (Opus)', seven_day_sonnet: 'Weekly (Sonnet)' };
// The last numbers seen, from a Breeze run (rate_limit_event: utilization 0–1, resetsAt in seconds) or the live ask
// below. Only a fallback: they go stale as soon as Claude is used anywhere else.
function claudeLimits() {
  const w = loadState().claudeLimits || {};
  return Object.entries<Loose>(w).filter(([, v]) => typeof v?.utilization === 'number')
    .map(([k, v]) => limitWindow(CLAUDE_WINDOWS[k] || k.replace(/_/g, ' '), v.utilization * 100, v.resetsAt));
}
// Live numbers, the same ones Claude's own usage page shows (utilization in percent, resets_at as a date), asked for
// with the sign-in Claude Code saved on this computer. The token is only ever sent to Anthropic; Breeze keeps nothing.
// At most once a minute, or as long as the server asks; null when it can't, with `why` saying so in Settings
// (signed out, an expired token Claude Code hasn't refreshed yet, offline).
let claudeLive: { next: number; windows: ReturnType<typeof limitWindow>[] | null; why: string | null } = { next: 0, windows: null, why: null };
const claudeLiveFailed = (why: string) => { claudeLive.why = why; return (claudeLive.windows = null); };
async function claudeLiveLimits() {
  if (Date.now() < claudeLive.next) return claudeLive.windows;
  claudeLive.next = Date.now() + 60_000;
  try {
    const file = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), '.credentials.json');
    const readAuth = async () => JSON.parse(await fs.promises.readFile(file, 'utf8')).claudeAiOauth;
    let auth = await readAuth();
    // Claude Code only refreshes its token when it runs, so an idle day leaves an expired one; `claude auth status`
    // makes it refresh (and save) its own token, so Breeze never touches the refresh token.
    const bin = agentBins.get('claude');
    if (auth?.expiresAt && auth.expiresAt < Date.now() + 60_000 && bin) {
      await new Promise(res => (/\.(?:cmd|bat)$/i.test(bin)
        ? exec(shellCommand(bin, ['auth', 'status']), { windowsHide: true, timeout: 15000 }, res)
        : execFile(bin, ['auth', 'status'], { windowsHide: true, timeout: 15000 }, res)));
      auth = await readAuth();
    }
    const token = auth?.accessToken;
    if (!token) return claudeLiveFailed('Sign in to Claude Code to see its plan limits');
    const res = await net.fetch('https://api.anthropic.com/api/oauth/usage', {
      headers: { Authorization: `Bearer ${token}`, 'anthropic-beta': 'oauth-2025-04-20' },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 429) {
      claudeLive.next = Date.now() + Math.max(60, Number(res.headers.get('retry-after')) || 0) * 1000;
      return claudeLiveFailed('Claude is limiting how often its plan limits are read. Trying again soon');
    }
    if (res.status === 401 || res.status === 403) return claudeLiveFailed('Claude Code\'s sign-in can\'t read plan limits. Sign in to it again');
    if (!res.ok) return claudeLiveFailed('Claude couldn\'t send its plan limits. Trying again soon');
    const d = await res.json();
    // Fable's week has no field of its own in this reply: it is a row of limits[] (percent 0–100), named by the server.
    const fable = Array.isArray(d?.limits) && d.limits.find((l: Loose) => l?.kind === 'weekly_scoped' && /fable/i.test(l.scope?.model?.display_name || ''));
    if (d) d.seven_day_overage_included = typeof fable?.percent === 'number' ? { utilization: fable.percent, resets_at: fable.resets_at } : undefined;
    const shown = Object.keys(CLAUDE_WINDOWS).filter(k => typeof d?.[k]?.utilization === 'number');
    if (!shown.length) return claudeLiveFailed('Claude sent no plan limits for this account');
    const resets = (k: string) => (d[k].resets_at ? Date.parse(d[k].resets_at) / 1000 : null);
    saveState({ claudeLimits: Object.fromEntries(shown.map(k => [k, { utilization: d[k].utilization / 100, resetsAt: resets(k) }])) });
    claudeLive.why = null;
    return (claudeLive.windows = shown.map(k => limitWindow(CLAUDE_WINDOWS[k], d[k].utilization, resets(k))));
  } catch { return claudeLiveFailed('Couldn\'t reach Claude to read its plan limits. Trying again soon'); }
}
// The last line of a log that passes `test`. Logs are appended to, so it is near the end: only the last 256 KB are read
// (then 2 MB, 16 MB...), not a session log of tens of MB on every Codex turn.
function lastLogLine(file: string, test: (line: string) => boolean): string | undefined {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    for (let want = 256 * 1024; ; want *= 8) {
      const len = Math.min(want, size), buf = Buffer.allocUnsafe(len);
      const lines = buf.toString('utf8', 0, fs.readSync(fd, buf, 0, len, size - len)).split('\n');
      if (len < size) lines.shift(); // starts mid-line
      const hit = lines.reverse().find(test);
      if (hit || len === size) return hit;
    }
  } finally { fs.closeSync(fd); }
}
// lastLogLine without blocking the main process: for logs read once per event, not on a hot path that needs it sync.
async function lastLogLineAsync(file: string, test: (line: string) => boolean): Promise<string | undefined> {
  const fh = await fsp.open(file, 'r');
  try {
    const { size } = await fh.stat();
    for (let want = 256 * 1024; ; want *= 8) {
      const len = Math.min(want, size), buf = Buffer.allocUnsafe(len);
      const { bytesRead } = await fh.read(buf, 0, len, size - len);
      const lines = buf.toString('utf8', 0, bytesRead).split('\n');
      if (len < size) lines.shift(); // starts mid-line
      const hit = lines.reverse().find(test);
      if (hit || len === size) return hit;
    }
  } finally { await fh.close(); }
}
// The newest Codex session log (sessions/YYYY/MM/DD/rollout-*.jsonl) holds the latest rate_limits it was sent.
// Async, each file stat'ed once: the sort used to stat both files on every comparison, blocking the main process.
async function codexLimits() {
  try {
    let dir = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions');
    for (let depth = 0; depth < 3; depth++) {
      const sub = (await fsp.readdir(dir)).filter(n => /^\d+$/.test(n)).sort().pop();
      if (!sub) return [];
      dir = path.join(dir, sub);
    }
    const logs = await Promise.all((await fsp.readdir(dir)).filter(n => n.endsWith('.jsonl'))
      .map(async n => ({ file: path.join(dir, n), at: (await fsp.stat(path.join(dir, n))).mtimeMs })));
    const file = logs.sort((a, b) => b.at - a.at)[0]?.file;
    const line = file && await lastLogLineAsync(file, l => l.includes('"rate_limits"'));
    const r = line && JSON.parse(line).payload?.rate_limits;
    return [r?.primary, r?.secondary].filter(w => typeof w?.used_percent === 'number')
      .map(w => limitWindow(windowLabel(w.window_minutes), w.used_percent, w.resets_at));
  } catch { return []; }
}
// How full a Codex chat's context window is, from its session log: the last request's tokens out of the model's
// window, as Codex's own status line counts them.
function codexTokenInfo(thread: string): Loose {
  try {
    const file = codexLogFile(path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions'), thread);
    const line = file && lastLogLine(file, l => l.includes('"token_count"') && l.includes('"last_token_usage"'));
    return line ? JSON.parse(line).payload?.info : null;
  } catch { return null; } // no log, or one being written: no number this turn
}
function codexContext(thread: string): { used: number; window: number } | null {
  const info = codexTokenInfo(thread);
  const used = info?.last_token_usage?.total_tokens, window = info?.model_context_window;
  return typeof used === 'number' && typeof window === 'number' && window > 0 ? { used, window } : null;
}
// Live numbers, the ones Codex's /status shows, asked for with the ChatGPT sign-in Codex saved on this computer (sent
// only to OpenAI), so they show without running Codex. At most once a minute; null when it can't (signed in with an API
// key, a token Codex hasn't refreshed, offline), and the last session log's numbers stand in.
let codexLive: { next: number; windows: ReturnType<typeof limitWindow>[] | null; why: string | null } = { next: 0, windows: null, why: null };
const codexLiveFailed = (why: string) => { codexLive.why = why; return (codexLive.windows = null); };
async function codexLiveLimits() {
  if (Date.now() < codexLive.next) return codexLive.windows;
  codexLive.next = Date.now() + 60_000;
  try {
    const file = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'auth.json');
    const t = JSON.parse(await fs.promises.readFile(file, 'utf8')).tokens;
    if (!t?.access_token) return codexLiveFailed('Sign in to Codex with ChatGPT to see its plan limits');
    const res = await net.fetch('https://chatgpt.com/backend-api/wham/usage', {
      headers: { Authorization: `Bearer ${t.access_token}`, ...(t.account_id ? { 'ChatGPT-Account-Id': t.account_id } : {}) },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401 || res.status === 403) return codexLiveFailed('Codex\'s sign-in has expired. Run Codex once to refresh it');
    if (!res.ok) return codexLiveFailed('Codex couldn\'t send its plan limits. Trying again soon');
    const r = (await res.json())?.rate_limit;
    const shown = [r?.primary_window, r?.secondary_window].filter(w => typeof w?.used_percent === 'number')
      .map(w => limitWindow(windowLabel(Math.round((w.limit_window_seconds || 0) / 60)), w.used_percent, w.reset_at));
    if (!shown.length) return codexLiveFailed('Codex sent no plan limits for this account');
    codexLive.why = null;
    return (codexLive.windows = shown);
  } catch { return codexLiveFailed('Couldn\'t reach Codex to read its plan limits. Trying again soon'); }
}
// Claude Code and Codex log every session on disk, whether it ran in Breeze or not, so their monthly tokens come from
// those logs: input (cached or not) plus output, the same total Codex reports. Logs only grow, so each is read on from
// where the last read stopped (just past a whole line), a few MB at a time so IPC (terminal output, file reads) gets a
// turn between pieces: a 35 MB log parsed in one go held the main process for up to 400 ms, and the logs reach 800 MB a month.
const LOG_PIECE = 4 * 1024 * 1024;
const logCache = new Map<string, { month: string; offset: number; state: Loose }>(); // `kind:file` -> how far it's read, what its lines added up to
async function recentLogs(dir: string, depth: number, since: number): Promise<string[]> {
  const out: string[] = [];
  for (const e of await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [] as fs.Dirent[])) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && depth > 0) out.push(...await recentLogs(p, depth - 1, since));
    else if (e.isFile() && e.name.endsWith('.jsonl') && ((await fs.promises.stat(p).catch(() => null))?.mtimeMs ?? 0) >= since) out.push(p);
  }
  return out;
}
async function readLog<T>(kind: string, file: string, init: () => T, add: (state: T, line: string, month: string) => void): Promise<T | null> {
  const month = usageMonth(), key = `${kind}:${file}`;
  const fh = await fs.promises.open(file, 'r').catch(() => null);
  if (!fh) return null;
  try {
    const { size } = await fh.stat();
    let c = logCache.get(key);
    // shortcut: a log rewritten in place to the same size or larger isn't noticed; the agents only ever append to theirs.
    if (!c || c.month !== month || size < c.offset) logCache.set(key, (c = { month, offset: 0, state: init() }));
    for (let want = LOG_PIECE; c.offset < size;) {
      const buf = Buffer.allocUnsafe(Math.min(want, size - c.offset));
      const { bytesRead } = await fh.read(buf, 0, buf.length, c.offset);
      const end = bytesRead ? buf.lastIndexOf(10, bytesRead - 1) + 1 : 0; // just past the last whole line
      if (!end) { if (!bytesRead || c.offset + bytesRead >= size) break; want *= 2; continue; } // a line longer than the piece, or one still being written
      for (const line of buf.toString('utf8', 0, end).split('\n')) add(c.state, line, month);
      c.offset += end;
      want = LOG_PIECE;
    }
    return c.state as T;
  } finally {
    await fh.close();
  }
}
const monthStart = () => Date.parse(`${usageMonth()}-01T00:00:00Z`);
// Claude repeats a message's usage on each of its lines and a resumed chat copies earlier ones, so each message id counts once.
async function claudeTokens() {
  const base = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
  const byMsg = new Map<string, number>();
  for (const file of await recentLogs(base, 3, monthStart())) {
    const msgs = await readLog('claude', file, () => new Map<string, number>(), (m, line, month) => {
      if (!line.includes('"usage"')) return;
      try {
        const d = JSON.parse(line), u = d.message?.usage;
        if (!u || !d.message.id || d.timestamp?.slice(0, 7) !== month) return;
        m.set(d.message.id, (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.output_tokens || 0));
      } catch { /* not a whole JSON line */ }
    });
    for (const [id, n] of msgs ?? []) byMsg.set(id, n);
  }
  return [...byMsg.values()].reduce((a, b) => a + b, 0);
}
// Has any Claude Code session ever run on Fable? Remembered once seen, so it holds after old logs are gone; until then
// each check only reads what the logs that changed since the last one gained.
let fableLogsRead = 0;
async function claudeUsedFable() {
  if (loadState().claudeUsedFable) return true;
  const base = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
  const since = fableLogsRead;
  fableLogsRead = Date.now();
  for (const file of await recentLogs(base, 3, since)) {
    const fable = await readLog('fable', file, () => ({ seen: false }), (s, line) => { s.seen ||= line.includes('"model":"claude-fable'); }).catch(() => null);
    if (!fable?.seen) continue;
    saveState({ claudeUsedFable: true });
    return true;
  }
  return false;
}
// Can this account run Fable? Claude's usage reply lists a Fable week only for plans that include it; when no live reply
// comes (offline, signed out, rate-limited) the last saved one decides. A past Fable session doesn't count: plans change.
async function claudeHasFable() {
  const live = await claudeLiveLimits();
  return live ? live.some(w => w.label === FABLE_WEEK) : !!loadState().claudeLimits?.seven_day_overage_included;
}
// A Codex session keeps a running total; this month's share is its last total less the last one from before the month.
async function codexTokens() {
  const base = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions');
  let sum = 0;
  for (const file of await recentLogs(base, 4, monthStart())) {
    const s = await readLog('codex', file, () => ({ before: 0, last: 0 }), (s, line, month) => {
      if (!line.includes('"token_count"')) return;
      try {
        const d = JSON.parse(line), t = d.payload?.info?.total_token_usage?.total_tokens;
        if (typeof t !== 'number') return;
        if (d.timestamp?.slice(0, 7) < month) s.before = t; else s.last = t;
      } catch { /* not a whole JSON line */ }
    });
    sum += s ? Math.max(0, s.last - s.before) : 0;
  }
  return sum;
}
let usageJob: Promise<Loose> | null = null;
async function agentUsage() {
  const month = usageMonth();
  const usage: Record<string, number> = Object.fromEntries(Object.entries<Loose>(loadState().usage || {}).map(([id, u]) => [id, u.month === month ? u.tokens : 0]));
  // The logs include Breeze's own runs; Breeze's count stays as a floor in case an agent logs somewhere else.
  usage.claude = Math.max(usage.claude || 0, await claudeTokens());
  usage.codex = Math.max(usage.codex || 0, await codexTokens());
  const claude = (await claudeLiveLimits()) ?? claudeLimits();
  const codex = (await codexLiveLimits()) ?? await codexLimits();
  return { usage, limits: { claude: await claudeUsedFable() ? claude : claude.filter(w => w.label !== FABLE_WEEK), codex }, notes: { claude: claudeLive.why, codex: codex.length ? null : codexLive.why } };
}
handle('agent:usage', () => (usageJob ??= agentUsage().finally(() => { usageJob = null; })));

/* ----- Agent history: the last 30 days, a day at a time, for Home's Agent tab ----- */
// Per agent: each day's tokens by kind (input, output, cache writes, cache reads; "other" where the kind isn't known)
// and what they would cost at API prices (pricing.js), how many tools it called and when it was last used. Claude and
// Codex from their own logs (any run, in Breeze or not), which name the model, so they are priced; other agents from
// Breeze's own runs (addUsage), which only know a total. `unpriced`: tokens from a model with no known price.
const HISTORY_DAYS = 30;
const histCache = new Map<string, { key: string; data: Loose }>(); // file -> its parsed data
const dayOf = (ts: unknown): string | null => (typeof ts === 'string' ? ts.slice(0, 10) : null);
async function readHistLog(file: string, parse: (lines: string[]) => Loose): Promise<Loose> {
  const st = await fs.promises.stat(file).catch(() => null);
  if (!st) return null;
  const key = `${st.mtimeMs}:${st.size}`;
  if (histCache.get(file)?.key === key) return histCache.get(file)!.data;
  const data = parse((await fs.promises.readFile(file, 'utf8')).split('\n'));
  histCache.set(file, { key, data });
  return data;
}
const emptyDay = () => ({ input: 0, output: 0, cacheWrite: 0, cacheRead: 0, other: 0, cost: 0 });
type DayTotals = Record<string, number>;
const partTokens = (p: DayTotals) => (p.input || 0) + (p.output || 0) + (p.cacheWrite || 0) + (p.cacheRead || 0);
function addDay(days: Record<string, DayTotals>, date: string, part: DayTotals): void {
  const d = days[date] ??= emptyDay();
  for (const k of Object.keys(part)) d[k] += part[k] || 0;
}
// Each message id once (Claude repeats a message's usage on several lines, and a resumed chat copies earlier ones).
async function claudeHistory(since: number) {
  const base = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
  const byMsg = new Map<string, Loose>();
  for (const file of await recentLogs(base, 3, since)) {
    const msgs = await readHistLog(file, lines => {
      const m = new Map<string, Loose>();
      for (const line of lines) {
        if (!line.includes('"usage"')) continue;
        try {
          const d = JSON.parse(line), u = d.message?.usage;
          if (!u || !d.message.id || !d.timestamp) continue;
          const tools = Array.isArray(d.message.content) ? d.message.content.filter((c: Loose) => c?.type === 'tool_use').length : 0;
          const prev = m.get(d.message.id);
          const part = { input: u.input_tokens || 0, output: u.output_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0, cacheRead: u.cache_read_input_tokens || 0 };
          const cost = costOf(d.message.model, { ...part, cacheWrite1h: u.cache_creation?.ephemeral_1h_input_tokens || 0 }, { fast: u.speed === 'fast' });
          m.set(d.message.id, { at: d.timestamp, tools: Math.max(tools, prev?.tools || 0), part, cost });
        } catch { /* a line still being written */ }
      }
      return m;
    });
    for (const [id, v] of msgs ?? []) byMsg.set(id, v);
  }
  const days: Record<string, DayTotals> = {}, from = new Date(since).toISOString().slice(0, 10);
  let tools = 0, last = 0, unpriced = 0;
  for (const v of byMsg.values()) {
    const day = dayOf(v.at);
    if (!day || day < from) continue;
    addDay(days, day, { ...v.part, cost: v.cost ?? 0 });
    if (v.cost === null) unpriced += partTokens(v.part);
    tools += v.tools;
    last = Math.max(last, Date.parse(v.at) || 0);
  }
  return { days, tools, last, priced: true, unpriced };
}
// A Codex session logs a running total; each step's growth goes to the day it was logged on.
async function codexHistory(since: number) {
  const base = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions');
  const days: Record<string, DayTotals> = {}, from = new Date(since).toISOString().slice(0, 10);
  let tools = 0, last = 0, unpriced = 0;
  for (const file of await recentLogs(base, 4, since)) {
    const r = await readHistLog(file, lines => {
      const steps: Loose[] = [];
      let prev: Loose = null, calls: string[] = [], model: string | null = null;
      for (const line of lines) {
        try {
          if (line.includes('"turn_context"')) {
            const d = JSON.parse(line);
            if (d.type === 'turn_context' && d.payload?.model) model = d.payload.model;
            continue;
          }
          if (line.includes('"function_call"') || line.includes('"custom_tool_call"')) {
            const d = JSON.parse(line);
            if (/^(function_call|custom_tool_call)$/.test(d.payload?.type || '')) calls.push(d.timestamp);
            continue;
          }
          if (!line.includes('"token_count"')) continue;
          const d = JSON.parse(line), t = d.payload?.info?.total_token_usage;
          if (typeof t?.total_tokens !== 'number') continue;
          const step: Loose = { at: d.timestamp, ...codexStep(t, prev) };
          step.cost = costOf(model, step);
          steps.push(step);
          prev = t;
        } catch { /* a line still being written */ }
      }
      return { steps, calls };
    });
    for (const s of r?.steps ?? []) {
      const day = dayOf(s.at);
      if (!day || day < from) continue;
      addDay(days, day, { input: s.input, output: s.output, cacheRead: s.cacheRead, cost: s.cost ?? 0 });
      if (s.cost === null) unpriced += partTokens(s);
      last = Math.max(last, Date.parse(s.at) || 0);
    }
    tools += (r?.calls ?? []).filter((t: string) => (dayOf(t) || '') >= from).length;
  }
  return { days, tools, last, priced: true, unpriced };
}
async function agentHistory() {
  const since = Date.now() - (HISTORY_DAYS - 1) * 86_400_000;
  const from = new Date(since).toISOString().slice(0, 10);
  const s = loadState();
  const out: Record<string, Loose> = {};
  for (const [id, byDay] of Object.entries<Record<string, number>>(s.usageDays || {})) {
    const days: Record<string, DayTotals> = {};
    for (const [d, n] of Object.entries(byDay)) if (d >= from) addDay(days, d, { other: n });
    out[id] = { days, tools: 0, last: s.usageLast?.[id] || 0, priced: false, unpriced: 0 };
  }
  // The logs cover Breeze's own runs of Claude and Codex too, so theirs replace Breeze's count.
  const [claude, codex] = await Promise.all([claudeHistory(since).catch(() => null), codexHistory(since).catch(() => null)]);
  if (claude) out.claude = claude;
  if (codex) out.codex = codex;
  return { from, days: HISTORY_DAYS, agents: out };
}
let historyJob: Promise<Loose> | null = null;
handle('agent:history', () => (historyJob ??= agentHistory().finally(() => { historyJob = null; })));
// Chats from Claude Code's and Codex's own logs (agentlogs.ts), for the Agent Board's side bar.
let chatLogsJob: Promise<Loose> | null = null;
handle('agent:chatLogs', () => (chatLogsJob ??= listChatLogs().finally(() => { chatLogsJob = null; })));
handle('agent:chatLog', (_e, agent, session) => readChatLog(agent, session));
handle('agent:stop', (_e, runId) => stopRun(runId));

/* ----- Agent teams: one prompt split between several agents, each owning its own files ----- */
const teams = new Map<string, TeamCoordinator>(); // teamId -> TeamCoordinator
const teamTimers = new Map<string, NodeJS.Timeout>(); // teamId -> the timer that drops it
const TEAM_TTL_MS = 30 * 60 * 1000;
const CLAIM_MS = 60 * 1000;
const MAX_TASK = 20000;
const TEAM_FINISHED = 'That team has finished.';
const teamDeps = { startRun: launchRun, stopRun, emit: sendEvent, setTimeout, clearTimeout };

// dsh can't be told which files are another agent's, as Claude and OpenCode can, so it works alone.
const DSH_SOLO = 'DeepSeek CLI works on its own for now. Use another agent in a team or on the board.';
// The agents a prompt can mention: the CLI agents the last scan found, and each API agent once it is set up.
async function teamAgents() {
  const llms = await Promise.all(LLM_PROVIDER_IDS.map(async id => ({ id, name: LLM_PROVIDERS[id].name, found: !!(await llmConfig(id, false).catch(() => null))?.model })));
  return [...AGENTS.map(a => ({ id: a.id, name: a.name, found: agentBins.has(a.id) })), ...llms];
}
function dropTeam(id: string): void {
  const t = teams.get(id);
  if (!t) return;
  clearTimeout(teamTimers.get(id));
  teamTimers.delete(id);
  teams.delete(id);
  t.stop();
  for (const [runId, entry] of teamOf) if (entry.team === t && entry.done) teamOf.delete(runId);
}
// A team and its snapshot go after 30 minutes, but not while one of its runs is still going.
function expireTeam(id: string): void {
  const t = teams.get(id);
  if ([...teamOf.values()].some(e => e.team === t && !e.done)) teamTimers.set(id, setTimeout(() => expireTeam(id), TEAM_TTL_MS));
  else dropTeam(id);
}
function stopTeams() {
  for (const id of [...teams.keys()]) dropTeam(id);
}
const isPlainObject = (o: unknown) => Object.prototype.toString.call(o) === '[object Object]';

/* ----- Agent board: boxes of agents running side by side, one owner per file, blocked edits relayed ----- */
// Opening another folder doesn't stop them: each folder keeps its board, and its boxes' runs (the ones a relay or a
// queued message starts later too) work in that folder, whichever one is open by then (taskBase).
const boards = new BoardSet(dir => new BoardCoordinator({ id: crypto.randomUUID(), root: dir, deps: { startRun: o => launchRun({ ...o, taskBase: dir }), stopRun, emit: sendEvent, setTimeout, clearTimeout } }));
const BOX_KEY = /^box(?:[1-9]|1\d|2[0-4])$/; // 24 of them: board.ts BOARD_KEYS
function openBoard(): BoardCoordinator {
  if (!root) throw new Error('Open a folder first');
  return boards.open(root);
}
// The open folder's watcher tells its board what changed on disk. A board left working in another folder has its own.
const boardWatchers = new Map<string, { close(): void }>();
function watchAwayBoards(): void {
  const away = new Map(boards.all().filter(b => !root || folderId(b.root) !== folderId(root)).map(b => [folderId(b.root), b]));
  for (const [id, w] of [...boardWatchers]) if (!away.has(id)) { w.close(); boardWatchers.delete(id); }
  for (const [id, b] of away) {
    if (boardWatchers.has(id)) continue;
    // If it can't be watched, only what a shell command writes goes unseen.
    const w = watchFolder(b.root, rel => {
      if (rel && !rel.split('/').some(part => IGNORED_DIRS.has(part) || part === BRAIN_DIR)) b.diskChanged(rel);
    }, () => { if (boardWatchers.get(id) === w) boardWatchers.delete(id); });
    boardWatchers.set(id, w);
  }
}
const boxKeyOf = (k: unknown): string => {
  if (typeof k !== 'string' || !BOX_KEY.test(k)) throw new Error('That box does not exist.');
  return k;
};
handle('board:open', () => {
  const b = openBoard();
  return { boardId: b.id, owners: { ...b.owners } };
});
handle('board:run', async (_e, o) => {
  const boxKey = boxKeyOf(o?.boxKey);
  const agent = (await teamAgents()).find(a => a.id === o?.agent);
  if (!agent?.found) throw new Error('That agent was not found on this computer.');
  if (agent.id === 'dsh') throw new Error(DSH_SOLO);
  if (typeof o.prompt !== 'string' || !o.prompt.trim()) throw new Error('Tell the agent what to do first.');
  const session = typeof o.session === 'string' && SAFE_ID.test(o.session) ? o.session : null;
  const runId = boards.forRun(typeof o.root === 'string' ? o.root : null, root).startBox(boxKey, { agent: agent.id, name: `${shortName(agent)} · ${boxKey.slice(3)}`, prompt: o.prompt.slice(0, MAX_TASK), session, pick: boardPick(o, agent.id) });
  const chat = chatKeyOf(o?.chat);
  if (chat) runChat.set(Number(runId), chat);
  return runId;
});
// A box's model and effort, when it picked its own: a plain model name (it reaches a command line; a local model
// never does, and runLocal only takes one its server lists) and a known effort.
function boardPick(o: Loose, agent: string): { model?: string; effort?: string } | null {
  const pick: { model?: string; effort?: string } = {};
  const m = o?.model;
  if (typeof m === 'string' && (isLlmAgent(agent) ? m.length > 0 && m.length <= 200 : (agent === 'opencode' ? OPENCODE_MODEL : SAFE_MODEL).test(m))) pick.model = m;
  if (typeof o?.effort === 'string' && effortArg(o.effort)) pick.effort = o.effort;
  return pick.model || pick.effort ? pick : null;
}
handle('board:stop', (_e, k) => { boards.stopBox(boxKeyOf(k)); });
handle('board:stopAll', () => { boards.find(root)?.stopAll(); });
handle('board:release', (_e, p) => { if (typeof p === 'string') boards.find(root)?.release(p); });
handle('board:owners', () => ({ ...(boards.find(root)?.owners ?? {}) }));
handle('board:clearBox', (_e, k) => { boards.clearBox(boxKeyOf(k), root); watchAwayBoards(); });

handle('team:parse', async (_e, text) => parseMentions(String(text ?? ''), await teamAgents()));
handle('team:claim', async (_e, o) => {
  const agents = await teamAgents();
  if (!root) throw new Error('Open a folder first');
  const list = o?.members;
  if (!Array.isArray(list) || list.length < 2 || list.length > 4) throw new Error('A team needs 2 to 4 agents.');
  if (o.shared != null && typeof o.shared !== 'string') throw new Error('The shared part of the prompt must be text.');
  const members: Member[] = [];
  for (const m of list) {
    const agent = agents.find(a => a.id === m?.agentId);
    if (!agent?.found) throw new Error('That agent was not found on this computer.');
    if (agent.id === 'dsh') throw new Error(DSH_SOLO);
    if (members.some(x => x.agentId === agent.id)) throw new Error('Each agent can only be on a team once.');
    if (typeof m.task !== 'string') throw new Error('Every agent on a team needs a task.');
    const session = typeof m.session === 'string' && SAFE_ID.test(m.session) ? m.session : undefined;
    members.push({ agentId: agent.id, name: shortName(agent), task: m.task.slice(0, MAX_TASK), session });
  }
  const id = crypto.randomUUID();
  const team = new TeamCoordinator({ id, root, shared: (o.shared ?? '').slice(0, MAX_TASK), members, deps: teamDeps });
  teams.set(id, team);
  teamTimers.set(id, setTimeout(() => expireTeam(id), TEAM_TTL_MS));
  return { teamId: id, ...await team.claim({ timeoutMs: CLAIM_MS }) };
});
handle('team:start', (_e, o) => {
  const team = teams.get(o?.teamId);
  if (!team) throw new Error(TEAM_FINISHED);
  const owners = o.owners ?? {};
  const exclude = o.exclude ?? [];
  const member = (a: string) => team.members.some(m => m.agentId === a);
  if (!isPlainObject(owners) || !Object.values<string>(owners).every(a => member(a))) throw new Error('Each file must belong to an agent on this team.');
  if (!Array.isArray(exclude) || !exclude.every(member)) throw new Error('Only an agent on this team can be left out.');
  if (team.members.every(m => exclude.includes(m.agentId))) throw new Error('A team needs at least one agent.');
  return team.start(owners, { exclude });
});
handle('team:stop', (_e, teamId) => dropTeam(teamId));
handle('team:undo', (_e, o) => {
  const team = teams.get(o?.teamId);
  if (!team) throw new Error(TEAM_FINISHED);
  return team.undo(o.path);
});

// `model`: set when a busy model handed this turn over (see handOff), over the picked one.
interface RunParams { mode: string; prompt: string; session?: string | null; base: string; model?: string }
async function runAntigravity(runId: number, run: Run, { mode, prompt, session, base, model: handedTo }: RunParams): Promise<void> {
  const bin = agentBins.get('antigravity');
  const st = loadState();
  const picked = run.pick?.model || st.antigravityModel || 'claude-sonnet-4-6';
  const effort = run.pick?.effort || st.antigravityEffort || 'high';
  const modelList = () => (bin ? antigravityModels(bin) : Promise.resolve([...AntigravityAgentService.DEFAULT_MODELS]));
  // A model that was busy a moment ago would only fail again, so a new run starts on the next free one.
  const model = handedTo || (agyFree(picked) ? picked : (await modelList()).find(agyFree) ?? picked);
  if (run.stopped) { runs.delete(runId); emit(runId, { t: 'done', ok: false, stopped: true }); return; }
  emit(runId, { t: 'model', agent: 'antigravity', model }); // a busy one is skipped or handed over
  if (model !== picked && !handedTo) emit(runId, { t: 'note', text: `${picked} is busy or out of quota, so Antigravity is using ${model} until it's free.` });

  const service = new AntigravityAgentService({
    executablePath: bin || undefined,
    cwd: base,
    mode: mode as AgentMode,
    model,
    effort,
    sessionId: session ?? undefined,
    prompt,
    autoOpenAuth: false,
    fullAccess: mode === 'build' && fullAccess(),
  });

  run.service = service;
  let lastText = '';
  let doneEmitted = false;
  // A stopped run ends here once: from 'exit', or from stopRun when the stopped service never sends 'exit'.
  let stopEnded = false;
  run.onStopped = () => {
    if (stopEnded || doneEmitted) return;
    stopEnded = true;
    runs.delete(runId);
    emit(runId, { t: 'done', ok: false, stopped: true });
  };

  let convId = session || '';
  let worked = false; // a tool ran or a reply came: whoever takes over carries on in this conversation
  let busy = ''; // agy's "no capacity" or "quota reached", held back while another model may take the turn over
  let handedOff = false;
  // The turn goes on in Antigravity with the next free model, instead of ending on the busy one.
  const handOff = async (): Promise<void> => {
    handedOff = true;
    run.service = undefined; // this service is done: a Stop from now on is the next run's
    run.child = undefined;
    run.onStopped = undefined;
    const models = await modelList();
    const until = Date.now() + (AntigravityAgentService.busyForMs(busy) ?? 0);
    for (const m of AntigravityAgentService.busyModels(model, busy, models)) agyBusyUntil.set(m, until);
    const next = models.find(agyFree);
    if (next) {
      emit(runId, { t: 'note', text: `${model} ${/quota/i.test(busy) ? 'is out of quota' : 'is busy'}, so Antigravity carries on with ${next}.` });
      const turn = worked && convId ? { session: convId, prompt: 'Carry on from where you stopped.' } : { session, prompt };
      void runAntigravity(runId, run, { mode, base, ...turn, model: next });
      return;
    }
    // Every model is busy or out of quota: the turn ends with agy's reason
    runs.delete(runId);
    if (run.stopped) { emit(runId, { t: 'done', ok: false, stopped: true }); return; }
    emit(runId, { t: 'note', text: busy });
    if (mode === 'plan' && lastText) emit(runId, { t: 'plan', text: lastText });
    emit(runId, { t: 'done', ok: false });
  };

  service.on('output', ev => {
    if (run.stopped || handedOff) return;
    if (ev.type === 'auth-required') {
      emit(runId, { t: 'auth', text: ev.text, url: ev.raw?.url, command: ev.raw?.command });
      service.triggerExternalAuth().catch(logError('auth'));
      return;
    }
    if (ev.type === 'session' && ev.id) convId = ev.id;
    if (ev.type === 'tool' || ev.type === 'file' || (ev.type === 'text' && ev.text)) worked = true;
    // The service's note for a failed turn starts "Antigravity: " (agy's own reason)
    if (ev.type === 'note' && ev.text?.startsWith('Antigravity: ') && AntigravityAgentService.busyForMs(ev.text) != null) {
      busy = ev.text;
      return;
    }
    if (ev.type === 'text' && ev.text) {
      lastText = ev.text;
    }
    if (ev.type === 'plan' && ev.text) {
      lastText = ev.text;
    }
    if (ev.type === 'done') {
      if (busy) { void handOff(); return; } // busy is only ever set by a failed turn
      doneEmitted = true;
      if (mode === 'plan' && lastText) {
        emit(runId, { t: 'plan', text: lastText });
      }
    }
    emit(runId, {
      t: ev.type,
      id: ev.id, // the conversation id on 'session': without it the next message can't resume and starts over
      text: ev.text,
      kind: ev.kind,
      label: ev.label,
      path: ev.path ? relOut(ev.path, runId) : undefined,
      ok: ev.ok,
    });
  });

  service.on('auth-required', auth => {
    if (run.stopped) return;
    emit(runId, { t: 'auth', text: auth.rawText, url: auth.url, command: auth.command });
    service.triggerExternalAuth(auth.url).catch(logError('auth'));
  });

  service.on('error', err => {
    if (run.stopped || handedOff) return;
    emit(runId, { t: 'error', text: err.message });
  });

  service.on('exit', (code, signal) => {
    if (handedOff) return; // the run goes on in the next model's service
    runs.delete(runId);
    if (run.stopped) {
      run.onStopped?.();
    } else if (!doneEmitted) {
      if (mode === 'plan' && lastText) {
        emit(runId, { t: 'plan', text: lastText });
      }
      emit(runId, { t: 'done', ok: code === 0 });
    }
  });

  try {
    await service.start();
    run.child = service.getChildProcess() ?? undefined;
  } catch (err) {
    if (!run.stopped) {
      emit(runId, { t: 'error', text: (err as Error).message });
      emit(runId, { t: 'done', ok: false });
    }
    runs.delete(runId);
  }
}
// The CLI name for a Breeze effort level: Codex and Claude Code call "Extra" "xhigh"; "Max" is "max" (Claude Code,
// OpenCode, agy). Codex has nothing above xhigh, so its Max is xhigh (codexEffort).
const EFFORT_ARGS: Record<string, string> = { low: 'low', medium: 'medium', high: 'high', extra: 'xhigh', max: 'max' };
const codexEffort = (effort: string) => (effort === 'max' ? 'xhigh' : effort);
const CODEX_ASTRA = 'gpt-6.3-astra';
const PERSIST_NOTE = '<breeze>Persistent mode is on: keep working until the whole request is done and checked. Do not stop to ask or to report part-way unless you are truly blocked.</breeze>';
const effortArg = (effort: unknown) => EFFORT_ARGS[String(effort || '').toLowerCase()] || null;
// Command-line flags for a CLI agent, and the prompt it reads from stdin.
// What to start an agent CLI with: its arguments, what it reads on stdin, and the files this run created.
interface CliSpec { args: string[]; prompt?: string; deny?: string[]; mcpFile?: string | null; env?: Record<string, string>; settings?: Record<string, unknown> }
interface StreamCtx { limitResetsAt?: number; ms?: number; dsh?: ReturnType<typeof dshReader>; done: boolean; lastError: string; stderr: string; lastText: string; writes?: Map<string, string>; shells?: Set<string>; retryModel?: (errText: string) => boolean; retry?: string; session?: string; tokens?: number; final?: Loose; ctxUsed?: number; ctxWindow?: number; codexBefore?: CodexUsage | null; subagents?: Set<string>; subSaid?: Set<string>; subModels?: Map<string, string>; model?: string }
const STEPS_NOTE = '<breeze>If this request takes more than one step, call the update_steps tool (from the breeze MCP server) with your whole list of steps before you start, and again as each step starts and finishes, so the user sees a checklist in the chat.</breeze>';
// `breezeUrl`: this run's address on Breeze's own MCP server (ask_user and the rest), or null when it couldn't start.
function cliArgs(agent: string, mode: string, prompt: string, session: string | null | undefined, team: Loose, shell: boolean, pick?: { model?: string; effort?: string } | null, breezeUrl?: string | null): CliSpec {
  // The step card: the tool's own description and the server's instructions alone don't get it used (seen with Haiku),
  // so each turn says it too.
  if (breezeUrl && (agent === 'claude' || agent === 'codex')) prompt = `${STEPS_NOTE}\n\n${prompt}`;
  if (agent === 'claude') return claudeArgs(mode, prompt, session, team, shell, pick, breezeUrl);
  if (agent === 'opencode') return opencodeArgs(mode, prompt, session, team, pick);
  if (agent === 'copilot') return copilotArgs(mode, prompt, session);
  if (agent === 'dsh') return dshSpec(mode, prompt, session);
  const build = mode === 'build';
  const sandbox = !build ? 'read-only' : fullAccess() ? 'danger-full-access' : 'workspace-write';
  const args = ['exec', '--json', '-s', sandbox, '--skip-git-repo-check'];
  const st = loadState();
  const model = pick?.model ?? st.codexModel;
  if (model && SAFE_MODEL.test(model)) args.push('-m', model);
  // Persistent mode (GPT Astra 6.3 only): keeps going until the whole task is done instead of stopping to check in.
  if (st.codexPersistent && model === CODEX_ASTRA) prompt = `${PERSIST_NOTE}\n\n${prompt}`;
  const effort = effortArg(pick?.effort ?? st.codexEffort);
  // Unquoted: Codex reads a -c value that is not valid TOML as a plain string, and quotes can't pass the npm shim's shell.
  if (effort) args.push('-c', `model_reasoning_effort=${codexEffort(effort)}`);
  // Breeze's own tools. A question waits for the user, so its time limit is a day, not Codex's usual minute.
  if (breezeUrl) args.push('-c', `mcp_servers.${BREEZE_MCP}.url=${breezeUrl}`, '-c', `mcp_servers.${BREEZE_MCP}.tool_timeout_sec=86400`);
  if (session) args.push('resume', session);
  args.push('-');
  if (build) return { args, prompt };
  const ask = mode === 'plan' ? 'Make a short numbered plan for this request. Do not change any files yet.' : 'Answer without changing any files.';
  return { args, prompt: `${ask}\n\n${prompt}` };
}
// Claude Code in print mode: one JSON event per line. Build mode may edit files and run commands without asking
// (with full access, every permission check is off); ask and plan modes can read and search but every tool that
// changes files is switched off.
const NO_SESSION = /No conversation found with session ID|session "[\w-]+" does not exist/i; // Claude's wording, then dsh's
// Claude Code on Windows runs commands with PowerShell as well as Bash.
const CLAUDE_SHELL_TOOLS = ['Bash', 'PowerShell'];
const CLAUDE_WRITE_TOOLS = ['Edit', 'MultiEdit', 'Write', 'NotebookEdit', ...CLAUDE_SHELL_TOOLS];
// Also withheld from agent:ask, on top of the write tools: everything that reads local files or reaches the network.
const CLAUDE_ASK_DENIED = ['Read', 'Grep', 'Glob', 'WebFetch', 'WebSearch'];
// On a team, build mode also denies editing what a teammate owns (rule paths are relative to the project root).
// Those rules can't pass through a shell (`shell`: an npm .cmd shim), so they come back as `deny` for a settings file.
function claudeArgs(mode: string, prompt: string, session: string | null | undefined, team: Loose, shell: boolean, pick?: { model?: string; effort?: string } | null, breezeUrl?: string | null): CliSpec {
  const build = mode === 'build';
  const full = build && fullAccess();
  // --input-format stream-json: the prompt is the first of its messages on stdin, and a message sent while it works
  // (agent:steer) is added to the task it is on.
  const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-mode', full ? 'bypassPermissions' : build ? 'acceptEdits' : 'default'];
  // MCP servers connected in Breeze, and Breeze's own. Print mode can't ask, so in build mode their tools are allowed
  // up front. Breeze's own only ask, show and look, so every mode gets them.
  const mcpFile = mcpConfigFile(shell, breezeUrl);
  if (mcpFile) args.push('--mcp-config', mcpFile);
  const mcpTools = mcpFile ? ((loadState().mcpServers ?? []) as McpServer[]).map(s => `mcp__${s.name}`) : [];
  const ownTools = mcpFile && breezeUrl ? [`mcp__${BREEZE_MCP}`] : [];
  if (!build) args.push('--disallowedTools', ...CLAUDE_WRITE_TOOLS);
  if (!build && ownTools.length) args.push('--allowedTools', ...ownTools);
  else if (build && !full) args.push('--allowedTools', ...CLAUDE_SHELL_TOOLS, ...ownTools, ...mcpTools); // print mode can't ask, so commands would otherwise be refused
  const deny = build && team ? claudeDenyArgs(team.coordinator.owners, team.agentId) : [];
  if (deny.length && !shell) args.push('--disallowedTools', ...deny);
  const st = loadState();
  const model = pick?.model ?? st.claudeModel;
  if (model && model !== 'default' && CLAUDE_MODELS.includes(model)) args.push('--model', model);
  const effort = effortArg(pick?.effort ?? st.claudeEffort);
  if (effort) args.push('--effort', effort);
  // Fast mode (the lightning toggle) and ultracode (the </> toggle) from the model card. Ultracode is a settings key
  // with no flag of its own, so it goes in the run's settings file (startRun).
  if (st.claudeFast) args.push('--fast-mode', 'on');
  const settings = st.claudeUltracode ? { ultracode: true } : undefined;
  if (session) args.push('--resume', session);
  // Sends a subagent's words along with its tool calls, for its own chat. A variable, not the flag: an older Claude Code ignores it.
  const env = { CLAUDE_CODE_FORWARD_SUBAGENT_TEXT: '1' };
  if (build) return deny.length && shell ? { args, prompt, deny, mcpFile, env, settings } : { args, prompt, mcpFile, env, settings };
  return { args, prompt: claudeTurnPrompt(mode, prompt), mcpFile, env, settings };
}
// Ask and plan modes say so with each message, as well as denying the write tools.
function claudeTurnPrompt(mode: string, prompt: string): string {
  if (mode === 'build') return prompt;
  const ask = mode === 'plan' ? 'Make a short numbered plan for this request. Do not change any files yet.' : 'Answer without changing any files.';
  return `${ask}\n\n${prompt}`;
}
// OpenCode's `run`: one JSON event per line. Ask and plan modes use its read-only "plan" agent; with full access, build
// mode also approves what OpenCode would otherwise ask about. An unknown --variant is ignored, so the effort passes as is.
// On a team or board, build mode is denied editing teammates' files through OpenCode's inline config (an env var, so no shell).
function opencodeArgs(mode: string, prompt: string, session: string | null | undefined, team: Loose, pick?: { model?: string; effort?: string } | null): CliSpec {
  const build = mode === 'build';
  const deny = build && team ? opencodeDenyRules(team.coordinator.owners, team.agentId) : {};
  const env = Object.keys(deny).length ? { OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission: { edit: deny } }) } : undefined;
  const args = ['run', '--format', 'json', '--agent', build ? 'build' : 'plan'];
  if (build && fullAccess()) args.push('--auto');
  const st = loadState();
  const model = pick?.model ?? st.opencodeModel;
  if (model && OPENCODE_MODEL.test(model)) args.push('-m', model);
  const effort = effortArg(pick?.effort ?? st.opencodeEffort);
  if (effort) args.push('--variant', effort === 'xhigh' ? 'max' : effort);
  if (session) args.push('-s', session);
  if (build) return { args, prompt, env };
  const ask = mode === 'plan' ? 'Make a short numbered plan for this request. Do not change any files yet.' : 'Answer without changing any files.';
  return { args, prompt: `${ask}\n\n${prompt}` };
}
// GitHub Copilot CLI: the prompt is piped in, and --output-format json prints one session event per line. Build mode
// allows every tool and path; ask and plan modes may read and search, but writing files and running commands are denied.
const COPILOT_READ_ONLY = ['--deny-tool=write', '--deny-tool=shell'];
function copilotArgs(mode: string, prompt: string, session: string | null | undefined): CliSpec {
  const build = mode === 'build';
  const args = ['--output-format', 'json', '--no-ask-user', ...(build && fullAccess() ? ['--allow-all'] : ['--allow-all-tools', ...(build ? [] : COPILOT_READ_ONLY)])];
  if (session) args.push(`--resume=${session}`);
  if (build) return { args, prompt };
  const ask = mode === 'plan' ? 'Make a short numbered plan for this request. Do not change any files yet.' : 'Answer without changing any files.';
  return { args, prompt: `${ask}\n\n${prompt}` };
}
function dshSpec(mode: string, prompt: string, session: string | null | undefined): CliSpec {
  const patch = path.join(app.getPath('userData'), 'dsh-breeze.yml');
  fs.writeFileSync(patch, DSH_PATCH);
  let dshEnvFile = '';
  try { dshEnvFile = fs.readFileSync(path.join(process.env.DSH_HOME || path.join(HOME, '.dsh'), '.env'), 'utf8'); } catch { /* none */ }
  const args = dshArgs({ mode, full: fullAccess(), patch, session });
  const env = dshEnv(process.env, getSecret(LLM_PROVIDERS.deepseek.keySecret), dshEnvFile);
  if (mode === 'build') return { args, prompt, env };
  const ask = mode === 'plan' ? 'Make a short numbered plan for this request. Do not change any files yet.' : 'Answer without changing any files.';
  return { args, prompt: `${ask}\n\n${prompt}`, env };
}
// A Claude Code settings file holding a team member's deny rules, for `--settings`. Null when its path can't
// pass through the shell (a user name with a space, say) or it can't be written.
function teamSettingsFile(runId: number, deny: string[] | undefined, extra?: Record<string, unknown>): string | null {
  const file = path.join(os.tmpdir(), `breeze-team-${runId}-${crypto.randomBytes(6).toString('hex')}.json`).replaceAll('\\', '/');
  try { shellCommand('', [file]); } catch { return null; }
  try { fs.writeFileSync(file, JSON.stringify({ ...extra, ...(deny ? { permissions: { deny } } : {}) }), { flag: 'wx', mode: 0o600 }); } catch { return null; }
  return file;
}
function dropSettingsFile(run: Run): void {
  for (const f of [run.settingsFile, run.mcpFile]) if (f) fs.rm(f, { force: true }, () => { /* best effort */ });
  run.settingsFile = null;
  run.mcpFile = null;
}
// The MCP servers connected in Breeze, for one Claude Code run, in a file only this user can read (env values and
// headers may hold keys). Through an npm shim's shell the path must be a plain argument, as with the settings file.
function mcpConfigFile(shell: boolean, breezeUrl?: string | null): string | null {
  const servers: McpServer[] = loadState().mcpServers ?? [];
  if (!servers.length && !breezeUrl) return null;
  const file = path.join(os.tmpdir(), `breeze-mcp-${crypto.randomBytes(6).toString('hex')}.json`).replaceAll('\\', '/');
  if (shell) { try { shellCommand('', [file]); } catch { return null; } }
  try { fs.writeFileSync(file, JSON.stringify(mcpLib.claudeMcpConfig(servers, breezeUrl)), { flag: 'wx', mode: 0o600 }); } catch { return null; }
  return file;
}
const NO_BLOCK_NOTE = 'Claude can\'t be blocked from teammates\' files on this computer, so Breeze will undo any edit it makes to them instead.';
// What each Claude Code tool call looks like in the chat.
const CLAUDE_TOOLS: Record<string, (i: Loose, rel: (p: string) => string) => string[]> = {
  Read: (i, rel) => ['read', `Read ${rel(i.file_path)}`],
  Edit: (i, rel) => ['edit', `Edited ${rel(i.file_path)}`, i.file_path],
  MultiEdit: (i, rel) => ['edit', `Edited ${rel(i.file_path)}`, i.file_path],
  Write: (i, rel) => ['edit', `Wrote ${rel(i.file_path)}`, i.file_path],
  NotebookEdit: (i, rel) => ['edit', `Edited ${rel(i.notebook_path)}`, i.notebook_path],
  Bash: i => ['run', `$ ${i.command}`],
  PowerShell: i => ['run', `PS> ${i.command}`],
  Grep: i => ['search', `Searched for ${i.pattern}`],
  Glob: i => ['search', `Listed ${i.pattern}`],
  WebSearch: i => ['web', `Searched the web for ${i.query}`],
  WebFetch: i => ['web', `Read ${i.url}`],
  TodoWrite: () => ['todo', 'Updated its to-do list'],
};
// An agent's to-do list as the chat's step card draws it: each step's text and where it stands.
type TodoStatus = 'pending' | 'in_progress' | 'completed';
const todoStatus = (s: unknown): TodoStatus => (s === 'completed' || s === 'in_progress' ? s : 'pending');
// Claude Code's TodoWrite and OpenCode's todowrite: `{ content, status }`; Codex's todo_list: `{ text, completed }`.
function emitTodos(runId: number, list: unknown): void {
  if (!Array.isArray(list)) return;
  const todos = list.map((x: Loose) => ({
    text: String(x?.content ?? x?.text ?? '').trim(),
    status: typeof x?.completed === 'boolean' ? (x.completed ? 'completed' : 'pending') : todoStatus(x?.status),
  })).filter(x => x.text);
  if (todos.length) emit(runId, { t: 'todo', todos });
}
// Claude Code's tools that start a subagent ("Task" before Claude Code 2, "Agent" since). Each is a row in the step
// card, working until its tool_result comes back (or, for one left running in the background, its notification).
const CLAUDE_SUBAGENT_TOOLS = new Set(['Task', 'Agent']);
// One piece of an assistant message: text for the chat, or a tool call shown as a line (and the file it touched).
// `sub`: the subagent (its tool call's id) the message came from. Its files still count, but its words and tool lines
// go to its own chat, opened from the step card; the main agent reports what it found.
function claudeContent(runId: number, c: Loose, ctx: StreamCtx, sub?: string): void {
  if (sub && c.type === 'text') {
    if (!c.text?.trim()) return;
    (ctx.subSaid ??= new Set()).add(sub);
    emit(runId, { t: 'subagent', id: sub, kind: 'text', text: c.text });
    return;
  }
  if (c.type === 'text' && c.text?.trim()) {
    ctx.lastText = c.text;
    emit(runId, { t: 'text', text: c.text });
    return;
  }
  if (c.type !== 'tool_use') return;
  // Breeze's own tool: what it does shows in the chat itself. ToolSearch is Claude Code looking that tool up.
  if (String(c.name).startsWith(`mcp__${BREEZE_MCP}__`) || c.name === 'ToolSearch') return;
  if (c.name === 'TodoWrite') { if (!sub) emitTodos(runId, c.input?.todos); return; } // drawn as the step card, not a line
  if (CLAUDE_SUBAGENT_TOOLS.has(c.name) && c.id) {
    (ctx.subagents ??= new Set()).add(c.id);
    emit(runId, { t: 'subagent', id: c.id, text: String(c.input?.description ?? '').trim(), note: String(c.input?.prompt ?? ''), running: true, model: String(c.input?.model ?? '') });
    return;
  }
  const [kind, label, file] = CLAUDE_TOOLS[c.name]?.(c.input || {}, p => relOut(p, runId)) ?? ['tool', c.name];
  emit(runId, sub ? { t: 'subagent', id: sub, kind, label } : { t: 'tool', kind, label });
  if (CLAUDE_SHELL_TOOLS.includes(c.name) && c.id) {
    (ctx.shells ??= new Set()).add(c.id);
    shellEvent(runId, c.id, String(c.input?.command ?? ''));
  }
  if (!file) return;
  // A new file's whole text is in the call, before Claude writes it: the editor opens it and types it in.
  const created = c.name === 'Write' && typeof c.input?.content === 'string' && !fs.existsSync(path.resolve(runFolder(runId) || HOME, file));
  if (created) emit(runId, { t: 'draft', path: relOut(file, runId), text: c.input.content });
  emit(runId, { t: 'file', path: relOut(file, runId), created });
  if (c.id) (ctx.writes ??= new Map()).set(c.id, relOut(file, runId)); // its tool_result says whether the write landed
}
// The model a subagent's replies say it runs on, sent once (it can differ from the main chat's and from the alias it was
// started with). The page shows it on the subagent's chat.
function subagentModel(runId: number, id: string, model: unknown, ctx: StreamCtx): void {
  const m = String(model ?? '');
  if (!m || ctx.subModels?.get(id) === m) return;
  (ctx.subModels ??= new Map()).set(id, m);
  emit(runId, { t: 'subagent', id, model: m });
}
// A subagent finished. Its report is added to its chat only when its own words weren't sent as it worked.
function endSubagent(runId: number, id: string, ctx: StreamCtx, ok: boolean, report: string): void {
  if (!ctx.subagents?.delete(id)) return;
  emit(runId, { t: 'subagent', id, running: false, ok, text: ok && ctx.subSaid?.has(id) ? '' : report.trim() });
}
// The result of a call that names a file: `written` once the change is on disk, `refused` when it failed (on a
// board, a deny list that kept Claude out of a teammate's file). The `file` event above came before the write.
function claudeToolResults(runId: number, d: Loose, ctx: StreamCtx): void {
  const content = d.message?.content;
  if (!Array.isArray(content)) return;
  for (const c of content) {
    // One started in the background answers at once; its task_notification says when it is really done.
    if (c?.type === 'tool_result' && d.tool_use_result?.status !== 'async_launched') endSubagent(runId, c.tool_use_id, ctx, !c.is_error, toolResultText(c.content));
    // A command's output may name a picture it made, or hold test results: both show in the chat.
    if (c?.type === 'tool_result' && ctx.shells?.delete(c.tool_use_id)) { shellEvent(runId, c.tool_use_id); commandOutput(runId, toolResultText(c.content)); }
    if (c?.type !== 'tool_result' || !ctx.writes?.has(c.tool_use_id)) continue;
    const file = ctx.writes.get(c.tool_use_id)!;
    ctx.writes.delete(c.tool_use_id);
    emit(runId, c.is_error ? { t: 'refused', path: file } : { t: 'written', path: file });
  }
}
function claudeResult(runId: number, d: Loose, ctx: StreamCtx, mode: string): void {
  if (d.is_error || d.subtype !== 'success') {
    // Reported when the process exits (streamCli): the reason may only be on stderr, and a stale
    // session gets one retry as a fresh chat there.
    ctx.lastError = d.result || (d.errors || []).join('\n') || '';
    return;
  }
  ctx.done = true;
  const text = d.result || ctx.lastText;
  if (mode === 'plan' && text) emit(runId, { t: 'plan', text });
  // Done is sent when the process ends (streamCli): a message added mid-task can take it through one more turn, and
  // the tokens of every turn count.
  ctx.tokens = (ctx.tokens || 0) + (d.usage?.input_tokens || 0) + (d.usage?.output_tokens || 0);
  ctx.ms = (ctx.ms || 0) + (Number(d.duration_ms) || 0); // the Done line's time, every turn of this run added up
  ctx.final = { t: 'done', ok: true, tokens: ctx.tokens, ...(ctx.ms ? { ms: ctx.ms } : {}) };
}
// How full the chat's context window is: the last request's whole prompt (cached parts too) and its reply, out of the
// model's window: 1M tokens for current Claude models, 200k for Haiku. The result names the real window and corrects it.
const claudeWindow = (model: unknown) => {
  const id = String(model ?? '');
  return /haiku/i.test(id) && !/\[1m\]|-1m\b/i.test(id) ? 200_000 : 1_000_000;
};
function claudeContextUse(runId: number, d: Loose, ctx: StreamCtx): void {
  const u = d.message?.usage;
  if (!u) return;
  const used = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.output_tokens || 0);
  if (!used || used === ctx.ctxUsed) return;
  ctx.ctxUsed = used;
  ctx.ctxWindow ??= claudeWindow(d.message?.model);
  emit(runId, { t: 'ctx', used, window: ctx.ctxWindow });
}
function claudeContextWindow(runId: number, d: Loose, ctx: StreamCtx): void {
  const wins = Object.values<Loose>(d.modelUsage || {}).map(m => Number(m?.contextWindow) || 0).filter(n => n > 0);
  if (!wins.length) return;
  ctx.ctxWindow = Math.max(...wins);
  if (ctx.ctxUsed) emit(runId, { t: 'ctx', used: ctx.ctxUsed, window: ctx.ctxWindow });
}
// Claude Code can change model on its own (its default, a fallback when one is out): each reply names the one it used.
function claudeModel(runId: number, id: unknown, ctx: StreamCtx): void {
  const model = /^claude-(fable|opus|sonnet|haiku)/.exec(String(id ?? ''))?.[1];
  if (!model || ctx.model === model) return;
  ctx.model = model;
  emit(runId, { t: 'model', agent: 'claude', model });
}
function claudeEvent(runId: number, d: Loose, ctx: StreamCtx, mode: string): void {
  if (d.type === 'system' && d.subtype === 'init' && d.session_id) emit(runId, { t: 'session', id: d.session_id });
  else if (d.type === 'system' && d.subtype === 'compact_boundary') brainFromClaude(runBase(runId), d.session_id, chatsOf(runId));
  else if (d.type === 'system' && d.subtype === 'task_notification') { if (d.tool_use_id) endSubagent(runId, d.tool_use_id, ctx, d.status === 'completed', String(d.summary ?? '')); }
  else if (d.type === 'user' && d.isCompactSummary) brainTake(runBase(runId), brainText(d.message?.content), 'claude', chatsOf(runId));
  else if (d.type === 'assistant' && d.parent_tool_use_id) { subagentModel(runId, d.parent_tool_use_id, d.message?.model, ctx); for (const c of d.message?.content || []) claudeContent(runId, c, ctx, d.parent_tool_use_id); }
  else if (d.type === 'assistant') { claudeModel(runId, d.message?.model, ctx); claudeContextUse(runId, d, ctx); for (const c of d.message?.content || []) claudeContent(runId, c, ctx); }
  else if (d.type === 'user') claudeToolResults(runId, d, ctx);
  else if (d.type === 'result') { claudeContextWindow(runId, d, ctx); claudeResult(runId, d, ctx, mode); }
  else if (d.type === 'rate_limit_event') {
    const info = d.rate_limit_info;
    if (info?.unifiedWindows) saveState({ claudeLimits: info.unifiedWindows });
    // A refused request names when the limit lifts (seconds); the page uses it to continue by itself.
    if (info?.status === 'rejected' && Number(info.resetsAt) > 0) ctx.limitResetsAt = Number(info.resetsAt) * 1000;
  }
}

// Codex's config may name a model the signed-in account can't use (e.g. a ChatGPT plan without API models).
// Breeze then retries once with the best model from Codex's own model list and keeps using it.
const SAFE_MODEL = /^[\w.:-]{1,64}$/;
const MODEL_REFUSED = /model[^\n]{0,80}(?:is not supported|does not exist|not found|unsupported|not available)/i;
function codexModels(): string[] {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(HOME, '.codex', 'models_cache.json'), 'utf8'));
    return (j.models || []).filter((m: Loose) => m.visibility !== 'hide' && SAFE_MODEL.test(m.slug || ''))
      .sort((a: Loose, b: Loose) => (a.priority ?? 99) - (b.priority ?? 99)).map((m: Loose) => m.slug);
  } catch { return []; }
}
function codexFallback(errText: string): string | null {
  const refused = /'([\w.:-]+)' model|model '([\w.:-]+)'|model `([\w.:-]+)`/i.exec(errText);
  const bad = refused?.slice(1).find(Boolean);
  return codexModels().find(m => m !== bad && m !== loadState().codexModel) || null;
}

// Agents work in the open project; Breeze Space chats may also run without one, in the Breeze Space folder.
// `pick`: a model and effort for this run only, over the agent's saved ones (an Agent board box's own).
async function startRun(runId: number, { agent, mode, prompt, session, box, team, pick, taskBase, chat, remote }: { agent: string; mode: string; prompt: string; session?: string | null; box?: boolean; team?: Loose; pick?: { model?: string; effort?: string } | null; taskBase?: string | null; chat?: unknown; remote?: unknown }): Promise<void> {
  // An agentic task runs in its own project folder, which need not be the one open on screen.
  const base = taskBase || root || (box ? boxDir() : null);
  if (!base) throw new Error('Open a folder first');
  if (session && !SAFE_ID.test(session)) session = null;
  const run: Run = { agent, child: undefined, abort: undefined, stopped: false, team: team || null, pick: pick || null };
  runs.set(runId, run);
  imageRuns.set(runId, { base, agent, pending: '', shown: new Set() });
  if (isLlmAgent(agent)) return runLocal(runId, run, { mode, prompt, session, base }, agent); // has the brain as tools
  prompt = withBrainNote(prompt, base, session);
  prompt = await withSkillsNote(prompt, agent, session);
  if (agent === 'antigravity') return runAntigravity(runId, run, { mode, prompt, session, base });
  const bin = agentBins.get(agent);
  if (!bin) throw new Error('That agent was not found on this computer. Rescan from Settings → Run Setup Again.');
  const shell = /\.(?:cmd|bat)$/i.test(bin);
  const direct = agent === 'dsh' ? dshProgram(bin, shell ? await which('node') : null, fs.existsSync) : null;
  if (agent === 'dsh' && !direct) { runs.delete(runId); throw new Error('DeepSeek CLI needs Node.js 24.9 or newer. Install it, then run: npm install -g @deepseek-ai/dsh'); }
  // Breeze's own MCP server. A run still starts without it; the agent then has no way to ask or show.
  const hasMcp = await breezeMcp.listen().then(() => true, () => false);
  if (run.stopped) { runs.delete(runId); emit(runId, { t: 'done', ok: false, stopped: true }); return; }
  // Remote Control: a plain chat (not a team, board or agentic task) keeps its Claude Code process open between turns.
  const chatKey = chatKeyOf(chat);
  const hosted = agent === 'claude' && remote === true && !rcRefused && !!chatKey && !team && !taskBase && !taskRuns.has(runId);
  const hostKey = rcKey(mode, run.pick, base);
  const open = chatKey ? rcHosts.get(chatKey) : undefined;
  if (open && !hosted) rcClose(open);
  else if (open && rcReuse(runId, run, chatKey!, hostKey, session, mode, prompt)) return; // the chat's open process took the turn
  const launch = () => {
    dropSettingsFile(run);
    const cli = cliArgs(agent, mode, prompt, session, run.team, shell, run.pick, hasMcp ? breezeMcp.open(runId) : null);
    run.mcpFile = cli.mcpFile ?? null;
    const rc = hosted && !rcRefused; // a retry after Claude Code refused Remote Control runs without it
    if (rc) cli.args.push('--replay-user-messages'); // our own messages read back, told apart from the app's
    if (cli.deny || cli.settings) {
      run.settingsFile = teamSettingsFile(runId, cli.deny, cli.settings);
      if (run.settingsFile) cli.args.push('--settings', run.settingsFile);
      else if (cli.deny && !run.noBlockNoted) { run.noBlockNoted = true; emit(runId, { t: 'note', text: NO_BLOCK_NOTE }); } // the coordinator still undoes it
    }
    // The prompt goes through stdin, so it never reaches a shell command line. Only fixed flags,
    // a validated model name and a validated session id do (npm .cmd shims need a shell on Windows).
    // Claude Code's MCP time limit is raised to a day: a question waits for the user.
    // PWD too: OpenCode takes its folder from PWD before the real one, so the one Breeze was started from would win.
    const opts = { cwd: base, windowsHide: true, env: { MCP_TOOL_TIMEOUT: '86400000', ...process.env, PWD: base, ...(cli.env || {}) } };
    let child: ChildProcess;
    try {
      if (direct) child = spawn(direct.command, [...direct.first, ...cli.args], opts);
      else child = shell ? spawn(shellCommand(bin, cli.args), { ...opts, shell: true }) : spawn(bin, cli.args, opts);
    } catch (err) { dropSettingsFile(run); breezeMcp.close(runId); throw err; }
    run.child = child;
    child.stdin!.on('error', () => { /* the agent exited before reading its prompt; its output says why */ });
    let host: RcHost | undefined;
    if (rc) {
      host = { chat: chatKey!, key: hostKey, base, mode, box: !!box, pick: run.pick, child, run, runId, mcpRun: runId, ctx: rcCtx(), session: session ?? null, reqId: `rc-${runId}`, on: false, failed: false, sent: [cli.prompt ?? ''], used: Date.now() };
      rcHosts.set(host.chat, host);
      rcTrim();
      child.stdin!.write(`${JSON.stringify({ type: 'control_request', request_id: host.reqId, request: { subtype: 'remote_control', enabled: true } })}\n`);
    }
    if (agent === 'claude') {
      // Its first message; stdin stays open for more until its turn ends (streamCli), or with Remote Control, until the
      // chat's process is closed (rcClose).
      child.stdin!.write(claudeUserLine(cli.prompt ?? ''));
      run.steerable = true;
    } else child.stdin!.end(cli.prompt ?? undefined);
    if (agent === 'dsh') emit(runId, { t: 'note', text: 'Starting DeepSeek CLI. This can take half a minute.' });
    // A resumed Codex thread reports its running total: what it had before this turn is noted before Codex adds to it.
    // null: a new thread. undefined: resumed but its log can't be read, so this turn shows no count.
    const codexBefore: CodexUsage | null | undefined = agent === 'codex' && session ? codexTokenInfo(session)?.total_token_usage : null;
    streamCli(runId, run, child, CLI_EVENTS[agent] ?? codexEvent, mode, retryModel, codexBefore, host);
  };
  // A retry starts from the close listener, so a failed launch there ends the run instead of throwing.
  const relaunch = () => {
    runs.set(runId, run);
    try { launch(); } catch (err) {
      runs.delete(runId);
      emit(runId, { t: 'error', text: (err as Error).message });
      emit(runId, { t: 'done', ok: false });
    }
    return true;
  };
  // Called once when Codex refuses its configured model, or Claude Code can't find the chat to resume.
  let retried = false;
  const retryModel = (errText: string): boolean => {
    if (!retried && (agent === 'claude' || agent === 'dsh') && session && NO_SESSION.test(errText)) {
      retried = true;
      session = null;
      emit(runId, { t: 'note', text: `${agent === 'dsh' ? 'DeepSeek CLI' : 'Claude'} couldn’t find the earlier conversation, so this message starts a new one.` });
      return relaunch();
    }
    const model = !retried && agent === 'codex' ? codexFallback(errText) : null;
    if (!model) return false;
    retried = true;
    if (run.pick?.model) run.pick.model = model;
    else saveState({ codexModel: model });
    emit(runId, { t: 'model', agent, model });
    emit(runId, { t: 'note', text: `Codex can't use the model in its settings with your account, so Breeze switched it to ${model}.` });
    return relaunch();
  };
  launch();
}
// Parses one JSON event per line from the agent's stdout.
// `host`: a Claude Code process kept open for Remote Control, which runs one turn after another, each its own run.
function streamCli(runId: number, run: Run, child: ChildProcess, parse: (runId: number, d: Loose, ctx: StreamCtx, mode: string) => void, mode: string, retryModel: (errText: string) => boolean, codexBefore?: CodexUsage | null, host?: RcHost): void {
  const own: StreamCtx = { done: false, lastError: '', stderr: '', lastText: '', retryModel, codexBefore };
  if (host) host.ctx = own;
  const ctxNow = () => host?.ctx ?? own;
  let buf = '';
  const line = (text: string) => {
    if (!text) return;
    let d: Loose;
    const ctx = ctxNow();
    try { d = JSON.parse(text); } catch { ctx.stderr += text + '\n'; return; } // not JSON: keep it for the error message
    if (host && rcLine(host, d)) return;
    const id = host ? host.runId! : runId, cur = ctxNow(); // rcLine may have started a turn from the app
    try { parse(id, d, cur, mode); } catch (err) { cur.stderr += `${(err as Error).message}\n`; }
    if (run.agent !== 'claude' || d?.type !== 'result') return;
    // With Remote Control on, the turn ends here and the process waits for the next message.
    if (host && !host.failed) { rcEndTurn(host); return; }
    // Claude's turn is over: close its input so it exits once anything already sent is answered. Nothing more can be
    // added after this; the page queues it for the next message instead.
    if (host && rcHosts.get(host.chat) === host) rcHosts.delete(host.chat);
    const r = host?.run ?? run;
    if (r.steerable) { r.steerable = false; child.stdin?.end(); }
  };
  // Decoded as a stream, so a character split across two chunks stays whole.
  child.stdout!.setEncoding('utf8');
  child.stderr!.setEncoding('utf8');
  child.stdout!.on('data', (chunk: string) => {
    // The newline is looked for only in the new chunk: one line (a big tool result) can be many MB, and splitting all
    // that's buffered on every chunk is quadratic.
    let from = 0;
    for (let i = chunk.indexOf('\n'); i !== -1; i = chunk.indexOf('\n', from)) { line((buf + chunk.slice(from, i)).trim()); buf = ''; from = i + 1; }
    buf += chunk.slice(from);
  });
  child.stderr!.on('data', (chunk: string) => { const ctx = ctxNow(); ctx.stderr = (ctx.stderr + chunk).slice(-4000); });
  child.on('error', err => { ctxNow().lastError = err.message; });
  child.on('close', code => {
    dropSettingsFile(run);
    if (host) {
      if (rcHosts.get(host.chat) === host) rcHosts.delete(host.chat);
      breezeMcp.close(host.mcpRun);
      if (host.runId === null) return; // closed between turns: nothing was waiting on it
    }
    // A kept-open process ends the turn it is on, which may be a later one than it started with.
    const id = host ? host.runId! : runId, ctx = ctxNow(), r = host ? host.run : run;
    if (host) host.runId = null;
    runs.delete(id);
    breezeMcp.close(id);
    deviceAnswers.delete(id);
    browserAnswers.delete(id);
    questions.cancelRun(id);
    if (!ctx.done && !ctx.retry && NO_SESSION.test(ctx.lastError + ctx.stderr)) ctx.retry = ctx.lastError + ctx.stderr;
    if (ctx.retry && !r.stopped && id === runId && ctx.retryModel?.(ctx.retry)) return;
    if (ctx.done) { if (ctx.final) emit(id, ctx.final); return; }
    if (r.stopped) { emit(id, { t: 'done', ok: false, stopped: true }); return; }
    // Copilot's JSON has no end-of-turn event of its own: a clean exit ends its turn.
    if (run.agent === 'copilot' && code === 0) {
      if (mode === 'plan' && ctx.lastText) emit(id, { t: 'plan', text: ctx.lastText });
      emit(id, { t: 'done', ok: true, tokens: ctx.tokens });
      return;
    }
    emit(id, { t: 'error', resetsAt: ctx.limitResetsAt, text: ctx.lastError || (run.agent === 'dsh' && dshFailure(ctx.stderr)) || ctx.stderr.trim().split('\n').slice(-6).join('\n') || `The agent exited with code ${code}` });
    emit(id, { t: 'done', ok: false });
  });
}

function codexError(msg: string): string {
  try { const j = JSON.parse(msg); return j.error?.message || j.message || msg; } catch { return msg; } // plain text already
}
const CHANGE_VERB: Record<string, string> = { add: 'Created', delete: 'Deleted' };
const CODEX_ITEMS: Record<string, (runId: number, it: Loose, ctx: StreamCtx) => void> = {
  agent_message: (runId, it, ctx) => { if (it.text) { ctx.lastText = it.text; emit(runId, { t: 'text', text: it.text }); } },
  command_execution: (runId, it) => {
    if (it.id) shellEvent(runId, String(it.id));
    const exit = it.exit_code ? `  (exit ${it.exit_code})` : '';
    emit(runId, { t: 'tool', kind: 'run', label: `$ ${it.command}${exit}` });
    commandOutput(runId, it.aggregated_output); // a picture it made, test results
  },
  file_change: (runId, it) => {
    for (const ch of it.changes || []) {
      emit(runId, { t: 'tool', kind: 'edit', label: `${CHANGE_VERB[ch.kind] || 'Edited'} ${relOut(ch.path, runId)}` });
      // Codex reports a change once it is on disk (`written`): the editor replays it from the committed text.
      emit(runId, { t: 'file', path: relOut(ch.path, runId), created: ch.kind === 'add', written: true });
    }
  },
  mcp_tool_call: (runId, it) => { if (it.server !== BREEZE_MCP) emit(runId, { t: 'tool', kind: 'tool', label: `${it.server}: ${it.tool}` }); },
  web_search: (runId, it) => emit(runId, { t: 'tool', kind: 'web', label: `Searched the web for ${it.query}` }),
  todo_list: (runId, it) => emitTodos(runId, it.items),
  // Codex's warning about a model it has no metadata for is noise to the user.
  error: (runId, it) => { if (it.message && !/^Model metadata for/i.test(it.message)) emit(runId, { t: 'note', text: it.message }); },
};
function codexEvent(runId: number, d: Loose, ctx: StreamCtx, mode: string): void {
  if (d.type === 'thread.started') { ctx.session = d.thread_id; emit(runId, { t: 'session', id: d.thread_id }); }
  else if (d.type === 'item.started' && d.item?.type === 'command_execution' && d.item.id) shellEvent(runId, String(d.item.id), String(d.item.command ?? ''));
  else if (d.type === 'item.completed' && d.item) CODEX_ITEMS[d.item.type]?.(runId, d.item, ctx);
  else if ((d.type === 'item.started' || d.type === 'item.updated') && d.item?.type === 'todo_list') emitTodos(runId, d.item.items);
  else if (d.type === 'error') ctx.lastError = codexError(d.message || '');
  else if (d.type === 'turn.failed') {
    const text = codexError(d.error?.message || ctx.lastError || 'The turn failed');
    // A refused model gets one retry with another model once the process exits (see streamCli).
    if (MODEL_REFUSED.test(text) && ctx.retryModel && !ctx.retry) { ctx.retry = text; return; }
    ctx.done = true;
    emit(runId, { t: 'error', text });
    emit(runId, { t: 'done', ok: false });
  } else if (d.type === 'turn.completed') {
    ctx.done = true;
    if (mode === 'plan' && ctx.lastText) emit(runId, { t: 'plan', text: ctx.lastText });
    const ctxUse = ctx.session ? codexContext(ctx.session) : null;
    if (ctxUse) emit(runId, { t: 'ctx', ...ctxUse });
    if (ctx.session) void brainFromCodex(runBase(runId), ctx.session, chatsOf(runId));
    emit(runId, { t: 'done', ok: true, tokens: ctx.codexBefore === undefined ? 0 : codexTurnTokens(d.usage, ctx.codexBefore) });
  }
}

// OpenCode reports each tool once it has finished, and each step's tokens; its last step ends with a reason other than tool-calls.
const OPENCODE_EDITS = new Set(['write', 'edit', 'patch', 'multiedit']);
function opencodeTool(runId: number, p: Loose): void {
  const input = p.state?.input || {};
  if (p.tool === 'bash') emit(runId, { t: 'tool', kind: 'run', label: `$ ${input.command ?? ''}` });
  else if (OPENCODE_EDITS.has(p.tool) && input.filePath) {
    const created = p.tool === 'write' && p.state?.metadata?.exists === false;
    emit(runId, { t: 'tool', kind: 'edit', label: `${created ? 'Created' : 'Edited'} ${relOut(input.filePath, runId)}` });
    if (p.state?.status === 'completed') emit(runId, { t: 'file', path: relOut(input.filePath, runId), created, written: true });
  } else if (p.tool === 'webfetch' || p.tool === 'websearch') emit(runId, { t: 'tool', kind: 'web', label: p.state?.title || 'Searched the web' });
  else if (p.tool === 'todowrite') emitTodos(runId, input.todos);
  else emit(runId, { t: 'tool', kind: 'tool', label: p.state?.title || String(p.tool ?? 'tool') });
}
function opencodeEvent(runId: number, d: Loose, ctx: StreamCtx, mode: string): void {
  if (d.sessionID && !ctx.session) { ctx.session = d.sessionID; emit(runId, { t: 'session', id: d.sessionID }); }
  const p = d.part || {};
  if (d.type === 'text' && p.text) { ctx.lastText = p.text; emit(runId, { t: 'text', text: p.text }); }
  else if (d.type === 'tool_use') opencodeTool(runId, p);
  else if (d.type === 'error') ctx.lastError = d.error?.data?.message || d.error?.message || d.error?.name || 'OpenCode ran into an error';
  else if (d.type === 'step_finish') {
    ctx.tokens = (ctx.tokens || 0) + (p.tokens?.input || 0) + (p.tokens?.output || 0);
    if (p.reason === 'tool-calls' || ctx.done) return;
    ctx.done = true;
    if (mode === 'plan' && ctx.lastText) emit(runId, { t: 'plan', text: ctx.lastText });
    emit(runId, { t: 'done', ok: true, tokens: ctx.tokens });
  }
}

function dshEvent(runId: number, d: Loose, ctx: StreamCtx, mode: string): void {
  ctx.dsh ??= dshReader((p?: string | null) => relOut(p, runId));
  for (const ev of ctx.dsh(d, mode)) {
    if (ev.t === 'lastError') ctx.lastError = ev.text;
    else if (ev.t === 'output') commandOutput(runId, ev.text);
    else if (ev.t === 'todos') emitTodos(runId, ev.todos);
    else {
      if (ev.t === 'done') ctx.done = true;
      emit(runId, ev);
    }
  }
}
// Copilot CLI's JSON lines are its session events, `{ type, data }`. A tool starts with its name and arguments and
// completes with `success`, so an edit's file is reported once the write landed.
const COPILOT_EDITS = /^(?:create|edit|write|str_replace)/i;
function copilotTool(runId: number, x: Loose, ctx: StreamCtx): void {
  let input: Loose = x.arguments ?? {};
  if (typeof input === 'string') { try { input = JSON.parse(input); } catch { input = {}; } }
  const name = String(x.toolName ?? 'tool');
  if (typeof input.command === 'string') emit(runId, { t: 'tool', kind: 'run', label: `$ ${input.command}` });
  else if (COPILOT_EDITS.test(name) && typeof input.path === 'string') {
    const rel = relOut(input.path, runId);
    emit(runId, { t: 'tool', kind: 'edit', label: `${name === 'create' ? 'Created' : 'Edited'} ${rel}` });
    if (x.toolCallId) (ctx.writes ??= new Map()).set(String(x.toolCallId), rel);
  } else if (/web|fetch|search/i.test(name)) emit(runId, { t: 'tool', kind: 'web', label: input.url || input.query || 'Searched the web' });
  else if (x.mcpServerName !== BREEZE_MCP) emit(runId, { t: 'tool', kind: 'tool', label: x.mcpServerName ? `${x.mcpServerName}: ${x.mcpToolName ?? name}` : name });
}
function copilotEvent(runId: number, d: Loose, ctx: StreamCtx): void {
  const x = d.data || {};
  if (d.type === 'session.start' && x.sessionId && !ctx.session) { ctx.session = x.sessionId; emit(runId, { t: 'session', id: x.sessionId }); }
  else if (d.type === 'assistant.message' && x.content) { ctx.lastText = x.content; emit(runId, { t: 'text', text: x.content }); }
  else if (d.type === 'tool.execution_start') copilotTool(runId, x, ctx);
  else if (d.type === 'tool.execution_complete' && ctx.writes?.has(String(x.toolCallId))) {
    const file = ctx.writes.get(String(x.toolCallId))!;
    ctx.writes.delete(String(x.toolCallId));
    if (x.success) emit(runId, { t: 'file', path: file, written: true });
  } else if (d.type === 'assistant.usage') ctx.tokens = (ctx.tokens || 0) + (x.inputTokens || 0) + (x.outputTokens || 0);
  else if (d.type === 'session.error') ctx.lastError = x.message || 'Copilot ran into an error';
}
const CLI_EVENTS: Record<string, (runId: number, d: Loose, ctx: StreamCtx, mode: string) => void> = { claude: claudeEvent, codex: codexEvent, opencode: opencodeEvent, copilot: copilotEvent, dsh: dshEvent };

/* ----- Local LLM agent loop (OpenAI-style function calling over the project folder) ----- */
// Keeping token use down: the first message carries a map of the project (so the model doesn't explore it
// call by call), files are read as windows of numbered lines, edits send only the changed snippet, and every
// request is fitted to the model's context by agentbrain.compactHistory. Repeated calls and endless loops stop early.
import * as brain from './agentbrain';
const llmSessions = new Map<string, brain.ChatMessage[]>(); // session id -> chat messages (earlier turns already settled)
// Chats are kept on disk too, so one picks up where it left off after Breeze restarts. The newest few are kept.
const LLM_SESSION_DIR = path.join(app.getPath('userData'), 'llm-sessions');
const LLM_SESSIONS_KEPT = 50;
const STREAM_MS = 60; // at most one text update this often while a reply streams
const llmSessionFile = (sid: string) => path.join(LLM_SESSION_DIR, `${sid}.json`);
// The chat's messages, or null when there is none for this folder.
function loadLlmSession(sid: string, base: string): brain.ChatMessage[] | null {
  if (llmSessions.has(sid)) return llmSessions.get(sid)!;
  try {
    const saved = JSON.parse(fs.readFileSync(llmSessionFile(sid), 'utf8'));
    if (saved.base !== base || !Array.isArray(saved.messages) || saved.messages[0]?.role !== 'system') return null;
    llmSessions.set(sid, saved.messages);
    return saved.messages;
  } catch { return null; }
}
async function saveLlmSession(sid: string, base: string, messages: brain.ChatMessage[]): Promise<void> {
  await fsp.mkdir(LLM_SESSION_DIR, { recursive: true });
  await fsp.writeFile(llmSessionFile(sid), JSON.stringify({ base, messages }));
  const names = (await fsp.readdir(LLM_SESSION_DIR)).filter(n => n.endsWith('.json'));
  if (names.length <= LLM_SESSIONS_KEPT) return;
  const dated = await Promise.all(names.map(async n => ({ n, t: (await fsp.stat(path.join(LLM_SESSION_DIR, n)).catch(() => null))?.mtimeMs ?? 0 })));
  dated.sort((a, b) => b.t - a.t);
  await Promise.all(dated.slice(LLM_SESSIONS_KEPT).map(({ n }) => fsp.rm(path.join(LLM_SESSION_DIR, n), { force: true })));
}
const LLM_TOOLS = [
  // Each definition goes with every request, so a description says what the tool does once, in few words; when to
  // use it is the system prompt's job.
  { name: 'list_files', description: 'List files and folders under a folder, two levels deep. Folders end with "/". With pattern, find files by name at any depth instead.', parameters: { type: 'object', properties: { path: { type: 'string', description: '"." for the project root' }, pattern: { type: 'string', description: 'A name or glob: "vite.config.js", "*.test.ts"' } } } },
  { name: 'read_file', description: `Read numbered lines of a text file, ${brain.READ_LINES} unless end_line says otherwise, or look at a picture. Read only what you need.`, parameters: { type: 'object', properties: { path: { type: 'string' }, start_line: { type: 'integer', description: 'From 1' }, end_line: { type: 'integer' } }, required: ['path'] } },
  { name: 'search_files', description: 'Find matching lines across the project, plain text unless regex is true. Find code with it before reading files.', parameters: { type: 'object', properties: { query: { type: 'string' }, path: { type: 'string', description: 'A folder ("src") or file pattern ("src/**/*.ts")' }, regex: { type: 'boolean' }, case_sensitive: { type: 'boolean' }, context: { type: 'integer', description: 'Lines to show around each match' } }, required: ['query'] } },
  { name: 'edit_file', description: 'Replace one exact snippet in a file. old_text must appear exactly once, unless replace_all is set: copy it from read_file without the line numbers.', parameters: { type: 'object', properties: { path: { type: 'string' }, old_text: { type: 'string' }, new_text: { type: 'string' }, replace_all: { type: 'boolean', description: 'Change every place old_text appears' } }, required: ['path', 'old_text', 'new_text'] } },
  { name: 'write_file', description: 'Create a file, or replace a whole file, with its full contents. To change part of a file use edit_file.', parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } },
  { name: 'delete_file', description: 'Delete a file or an empty folder. It goes to the Recycle Bin.', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } },
  { name: 'move_file', description: 'Move or rename a file or folder. new_path must not exist.', parameters: { type: 'object', properties: { path: { type: 'string' }, new_path: { type: 'string' } }, required: ['path', 'new_path'] } },
  { name: 'run_command', description: 'Run a shell command in the project folder and get its output. The user may have to OK it. It stops after 2 minutes unless timeout_minutes says more; a server or watcher goes in the background.', parameters: { type: 'object', properties: { command: { type: 'string' }, timeout_minutes: { type: 'integer', description: 'Up to 10' }, background: { type: 'boolean', description: 'Keep it running and return its first output; read more with command_output. It stops when you finish.' } }, required: ['command'] } },
  { name: 'command_output', description: 'Read what a background command printed since you last looked, or stop it.', parameters: { type: 'object', properties: { id: { type: 'string' }, wait_seconds: { type: 'integer', description: 'Wait up to this long (at most 60) for new output' }, stop: { type: 'boolean' } }, required: ['id'] } },
  { name: 'web_fetch', description: 'Read a web page (docs, an issue, an API) as text, 10,000 characters at a time. The user may have to OK it.', parameters: { type: 'object', properties: { url: { type: 'string' }, start: { type: 'integer', description: 'Where to go on in a long page' } }, required: ['url'] } },
  { name: 'web_search', description: 'Search the web; returns titles, addresses and snippets. The user may have to OK it.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'ask_user', description: 'Ask the user one question and wait for the answer.', parameters: { type: 'object', properties: { question: { type: 'string' }, options: { type: 'array', description: '2 to 4 choices; the user can also type one', items: { type: 'object', properties: { label: { type: 'string' }, description: { type: 'string' } }, required: ['label'] } }, multi_select: { type: 'boolean' } }, required: ['question'] } },
  { name: 'propose_plan', description: 'Show the user your plan and wait for their OK before changing files.', parameters: { type: 'object', properties: { plan: { type: 'string', description: 'Short numbered list of changes, file by file' } }, required: ['plan'] } },
  { name: 'update_steps', description: 'Show your steps as a checklist in the chat. For any request with more than one step, call it first with the whole list, then again as each step starts and finishes. Send the whole list every time.', parameters: { type: 'object', properties: { steps: { type: 'array', items: { type: 'object', properties: { text: { type: 'string', description: 'A short step' }, status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] } }, required: ['text', 'status'] } } }, required: ['steps'] } },
  { name: 'capture_preview', description: 'Screenshot a page of the project as the Preview pane shows it, and show it to the user. Use it to check a page you built or changed.', parameters: { type: 'object', properties: { page: { type: 'string', description: 'An .html or .md file; index.html by default' }, width: { type: 'integer', description: 'Pixels; 1280 by default' }, height: { type: 'integer' } } } },
  { name: 'check_artifact', description: 'Run an artifact the way the chat will show it, in its frame (760×475) and opened large (1000×700), and get both screenshots and its console. The user doesn\'t see them.', parameters: { type: 'object', properties: { language: { type: 'string', enum: ['html', 'svg', 'mermaid'] }, code: { type: 'string', description: 'The whole artifact, as it will go in your reply' } }, required: ['language', 'code'] } },
  { name: 'show_image', description: 'Show the user a picture from the project (png, jpg, gif, webp, svg) in the chat.', parameters: { type: 'object', properties: { path: { type: 'string' }, caption: { type: 'string', description: 'One short line' } }, required: ['path'] } },
  ...BRAIN_TOOL_DEFS.map(t => ({ name: t.name, description: t.description, parameters: t.schema })),
].map(fn => ({ type: 'function', function: fn }));
const WRITE_TOOLS = new Set(['edit_file', 'write_file', 'delete_file', 'move_file', 'run_command']);
const LIST_MAX = 200;
const COMMAND_MS = 2 * 60 * 1000;
const COMMAND_OUT_MAX = 8000; // characters of output the model gets back; the end is kept, where errors show

// Each tool works inside ctx.base: the open project, or the Breeze Space folder. Secrets (.env…) and the .git
// folder are off limits: what the model reads goes to the LLM server, and git's config and hooks run commands.
// With full access none of that applies: any path on the computer is fair.
// What the local agent's tools share for one run.
interface LlmCtx {
  runId: number; base: string; full: boolean; allowAll?: boolean; touched: Set<string>; team?: Loose; signal?: AbortSignal;
  drafts: Map<string, Loose>; mode: string; seen: Map<string, number>; turn: number; toolNames: string[]; cfg: LlmConfig;
  noStream?: boolean; noTools?: boolean; attached?: string[]; jobs: Map<string, AgentJob>; [key: string]: Loose;
}
function agentPath(ctx: LlmCtx, rel: unknown): string {
  if (ctx.full) return path.resolve(ctx.base, String(rel ?? ''));
  const abs = resolveUnder(ctx.base, rel as string);
  const why = agentBlocked(ctx.base, abs);
  if (why) throw new Error(why);
  return abs;
}
// What the user attached may sit outside the project: a pasted file waits in Breeze's temp folder, a dropped one
// keeps its own path (ctx.attached, from the message's attachment lines). The read tools open those in every mode.
function agentReadPath(ctx: LlmCtx, rel: unknown): string {
  const abs = path.resolve(ctx.base, String(rel ?? ''));
  const under = (dir: string) => { const r = path.relative(dir, abs); return !r.startsWith('..') && !path.isAbsolute(r); };
  if (!ctx.full && (under(STASH_DIR()) || (ctx.attached ?? []).some(p => under(p) && !blockedRel(path.relative(p, abs))))) return abs;
  return agentPath(ctx, rel);
}
// On a team, a write to a teammate's file is refused before it lands. A file no one owns becomes this agent's.
async function checkTeamWrite(ctx: LlmCtx, rel: string): Promise<void> {
  if (!ctx.team) return;
  const { coordinator, agentId } = ctx.team;
  const owner = await coordinator.foreignOwner(agentId, rel);
  if (!owner) return;
  emit(ctx.runId, { t: 'crossing', path: rel, agent: agentId, owner, blocked: true });
  coordinator.blocked?.(agentId, owner, rel);
  const name = coordinator.members.find((m: Member) => m.agentId === owner)?.name || owner;
  throw new Error(`That file belongs to ${name} on this team. Leave it and mention what you need in your final message.`);
}
// A command can read secrets or reach past the project, so run_command asks the user first. Full access, plain
// checks and builds (guard.autoCommand) and "Allow all" for the rest of the run skip the question. In Ask and Plan
// mode only git commands that read skip it. A web request (kind 'web', the address or search as `command`) asks
// the same way, since a URL can carry what the model read out of the project; its "Allow all" is separate.
const pendingAsks = new Map<string, (answer: string) => void>(); // ask id -> answer function
async function mayRun(ctx: LlmCtx, command: string, kind: 'command' | 'web' = 'command'): Promise<boolean> {
  const readMode = ctx.mode !== 'build';
  const flag = kind === 'web' ? 'allowWeb' : 'allowAll';
  if (ctx.full || ctx[flag]) return true;
  if (kind === 'command' && (readMode ? readOnlyCommand(command) : autoCommand(command, { packageChanged: ctx.touched.has('package.json') }))) return true;
  const id = crypto.randomUUID();
  const hint = kind === 'command' && readMode ? 'Files can’t change in this mode, but a command still can.' : undefined;
  const answer = await new Promise<string>(resolve => {
    const done = (a: string) => { pendingAsks.delete(id); ctx.signal?.removeEventListener('abort', deny); resolve(a); };
    const deny = () => done('deny'); // stopping the run says no
    pendingAsks.set(id, done);
    ctx.signal?.addEventListener('abort', deny, { once: true });
    emit(ctx.runId, { t: 'approve', id, command, kind, ...(hint ? { hint } : {}) });
  });
  if (answer === 'all') ctx[flag] = true;
  return answer !== 'deny';
}
handle('agent:answer', (_e, id, answer) => pendingAsks.get(String(id))?.(['once', 'all'].includes(answer) ? answer : 'deny'));

/* ----- Questions for the user, and Breeze's own MCP server ----- */
// Any agent can ask the user a question: a card with a button per option and a box for another answer ('question'
// event, answered through agent:reply). The local model calls ask_user as one of its tools; Claude Code and Codex
// run as command lines that can't prompt, so they reach the same card through the MCP server Breeze hosts (breezemcp.ts).
const questions = new QuestionDesk();
// propose_plan is the same card with the plan in it: Approve, or a box to ask for changes.
async function askUser(runId: number, input: unknown, signal?: AbortSignal, plan = false): Promise<string> {
  const q = plan ? normalizePlan(input) : normalizeQuestion(input);
  if (!runs.has(runId)) return plan ? NO_APPROVAL : NO_ANSWER;
  // A team's claim pass shows nothing in the chat, so nobody would see the question.
  const entry = teamOf.get(runId);
  if (entry && (entry.team as Loose).runs?.get(runId)?.phase === 'claim') return 'Nobody can answer right now. Use your best judgment.';
  return questions.ask(runId, q, ev => emit(runId, ev), signal);
}
handle('agent:reply', (_e, id, reply) => questions.answer(String(id), reply && typeof reply === 'object' ? reply : null));
const BREEZE_TOOL_FNS: Record<string, (runId: number, args: Loose, signal: AbortSignal) => Promise<ToolReply>> = {
  ask_user: async (runId, args, signal) => ({ text: await askUser(runId, args, signal) }),
  propose_plan: async (runId, args, signal) => ({ text: await askUser(runId, args, signal, true) }),
  update_steps: async (runId, args) => { emitTodos(runId, args.steps); return { text: 'The steps are on screen.' }; },
  show_image: async (runId, args) => ({ text: showImage(runId, args.path, args.caption) }),
  // The agent sees the screenshot too, so it can check its own work.
  capture_preview: async (runId, args, signal) => {
    const shot = await capturePreview(runId, args, signal);
    return { text: shot.text, images: [{ data: shot.png.toString('base64'), mimeType: 'image/png' }] };
  },
  check_artifact: async (runId, args, signal) => {
    const r = await checkArtifact(runId, args, signal);
    return { text: r.text, images: r.shots.map(x => ({ data: x.png.toString('base64'), mimeType: 'image/png' })) };
  },
  move_to_folder: async (runId, args) => moveToFolder(runId, args),
};

/* ----- An Agent Board chat moving to another folder (move_to_folder) ----- */
// "Create a folder in Documents and move me there": the folder is made now, and once the reply ends the page files the
// chat under it and opens it on the board ('move' event, board.ts moveBoxChat). Claude Code resumes a session only from
// the folder it began in, so that one session is copied over when the run ends (its log is complete by then).
const folderMoves = new Map<number, { from: string; to: string; agent: string }>();
const runSessions = new Map<number, string>(); // run id -> the session it reported, for the copy
// A No Folder chat works in app data, so "in Documents" would be a guess (it may be redirected to OneDrive): told where they are.
const movingTool = () => ({ ...MOVE_TO_FOLDER, description: `${MOVE_TO_FOLDER.description} The user's Documents folder is ${app.getPath('documents')}, Desktop is ${app.getPath('desktop')}, home is ${os.homedir()}.` });
const boardRunFolder = (runId: number): string | null => { const t = teamOf.get(runId)?.team; return t instanceof BoardCoordinator ? t.root : null; };
async function moveToFolder(runId: number, args: Loose): Promise<ToolReply> {
  const from = boardRunFolder(runId);
  if (!from) throw new Error('Only an Agent Board chat can move to another folder.');
  let raw = String(args?.path ?? '').trim().replace(/^["']|["']$/g, '');
  if (!raw) throw new Error("path is empty. Give the folder's full path.");
  if (raw === '~' || /^~[\\/]/.test(raw)) raw = path.join(os.homedir(), raw.slice(1));
  if (!path.isAbsolute(raw)) throw new Error(`${raw} is not a full path. Give the whole path, such as ${path.join(app.getPath('documents'), 'my-project')}.`);
  const dir = path.resolve(raw);
  const rel = path.relative(app.getPath('userData'), dir); // on another drive: a whole path, so not inside
  const inApp = rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  if (isNoFolder(dir) || inApp) throw new Error("That folder is Breeze's own. Pick a folder of the user's.");
  if (samePath(dir, from)) throw new Error('This chat is in that folder already.');
  const st = await fsp.stat(dir).catch(() => null);
  if (st && !st.isDirectory()) throw new Error(`${dir} is a file, not a folder.`);
  if (!st) await fsp.mkdir(dir, { recursive: true });
  // On the Recent list, so the page may open it (fs:openRecent opens only folders it knows).
  const s = loadState();
  saveState({ recent: [dir, ...(s.recent || []).filter((r: string) => !samePath(r, dir))].slice(0, 10) });
  folderMoves.set(runId, { from, to: dir, agent: imageRuns.get(runId)?.agent ?? runs.get(runId)?.agent ?? '' });
  emit(runId, { t: 'tool', kind: 'tool', label: `${st ? 'Moves' : 'Created a folder and moves'} this chat to ${dir}` });
  emit(runId, { t: 'move', path: dir });
  return { text: `${st ? 'The folder exists' : `Created ${dir}`}. When this reply ends, Breeze opens ${dir} on the Agent Board and this chat carries on there: the user's next message runs in that folder. End your reply now with a short line saying where they are going. Don't start work for the new folder in this turn.` };
}
function noteFolderMove(runId: number, ev: Loose): void {
  if (ev?.t === 'session' && typeof ev.id === 'string') runSessions.set(runId, ev.id);
  if (ev?.t !== 'done') return;
  const mv = folderMoves.get(runId), session = runSessions.get(runId);
  folderMoves.delete(runId);
  runSessions.delete(runId);
  if (!mv || !session || !SAFE_ID.test(session) || mv.agent !== 'claude') return;
  try { copyClaudeSession(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects'), mv.from, mv.to, session); }
  catch (e) { logError("moving a chat's session")(e); }
}

/* ----- Pictures the agent shows the user ----- */
// A picture the agent wrote, named in its reply or a command's output, or asked to show (show_image) appears in the
// chat ('image' event) and opens in the lightbox the user's attachments use. Only files inside the project, never
// .env or .git, unless Full access is on. Screenshots Breeze takes for an agent live in the attachment stash.
// Kept apart from `runs`: a local run leaves `runs` before its last reply is checked for pictures.
interface ImageRun { base: string; agent: string; pending: string; shown: Set<string> }
const imageRuns = new Map<number, ImageRun>();
const MAX_RUN_IMAGES = 12;
function showImage(runId: number, ref: unknown, caption?: unknown): string {
  const ir = imageRuns.get(runId);
  if (!ir) throw new Error('That run has ended.');
  const raw = String(ref ?? '').trim();
  if (!raw) throw new Error('path is empty. Give the path of a picture in the project.');
  const abs = path.resolve(ir.base, raw.startsWith('file:') ? fileURLToPath(raw) : raw);
  const why = imageRefusal(ir.base, abs, { full: fullAccess(), extra: [STASH_DIR()] });
  if (why) throw new Error(why);
  let st: fs.Stats;
  try { st = fs.statSync(abs); } catch { throw new Error(`There is no file at ${raw}.`); }
  if (!st.isFile()) throw new Error(`${raw} is a folder, not a picture.`);
  if (st.size > IMAGE_MAX_BYTES) throw new Error(`${raw} is larger than 20 MB, too big to show.`);
  // The time it was saved is in the address, so a picture drawn again shows again (and not from the cache).
  const url = `${pathToFileURL(abs).href}?v=${Math.round(st.mtimeMs)}`;
  const name = path.basename(abs);
  if (ir.shown.has(url)) return `${name} is already showing in the chat.`;
  if (ir.shown.size >= MAX_RUN_IMAGES) throw new Error(`Only ${MAX_RUN_IMAGES} pictures can show in one reply.`);
  ir.shown.add(url);
  // A picture in the open project can open in the editor from its name.
  const rel = root && ir.base === root && !relTo(root, abs).startsWith('..') ? relTo(root, abs) : '';
  emit(runId, { t: 'image', url, name, path: rel, caption: String(caption ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) });
  return `The user can see ${rel || name} in the chat now.`;
}
// A path in some text that isn't a picture the agent may show is just text: nothing to say about it.
function imagesIn(runId: number, text: unknown): void {
  for (const p of imagePathsIn(text)) { try { showImage(runId, p); } catch { /* not one to show */ } }
}
// Every agent's events pass through here (emit). A reply is checked once it has finished streaming, that is when
// the next event comes; an image file the agent wrote shows once it is on disk.
function watchImages(runId: number, ev: Loose): void {
  const ir = imageRuns.get(runId);
  if (!ir || !ev || ev.t === 'image') return;
  if (ev.t === 'text') {
    const text = String(ev.text ?? '');
    if (ir.pending && !text.startsWith(ir.pending)) imagesIn(runId, ir.pending); // a new message, not more of the last
    ir.pending = text;
    return;
  }
  if (ir.pending) { const text = ir.pending; ir.pending = ''; imagesIn(runId, text); }
  // Claude reports a file before writing it ('written' follows); Codex and the local model once it is written.
  const written = ev.t === 'written' || (ev.t === 'file' && (ev.written || isLlmAgent(ir.agent)));
  if (written && IMAGE_EXT.test(String(ev.path ?? ''))) { try { showImage(runId, ev.path); } catch { /* deleted, or off limits */ } }
  if (ev.t === 'done') { imageRuns.delete(runId); runChat.delete(runId); }
}
// A command's output: a picture it names shows, and test results in it become a result card ('tests' event).
// A failure's file is kept only when it is in the open project, so clicking it opens the file at that line.
function commandOutput(runId: number, text: unknown): void {
  imagesIn(runId, text);
  const report = parseTestOutput(text);
  if (!report) return;
  const ir = imageRuns.get(runId);
  for (const f of report.failures) {
    const abs = f.file && ir && root && ir.base === root ? path.resolve(root, f.file) : null;
    const rel = abs ? relTo(root!, abs) : '';
    if (abs && rel && !rel.startsWith('..') && !path.isAbsolute(rel) && !agentBlocked(root!, abs) && fs.existsSync(abs)) f.file = rel;
    else { delete f.file; delete f.line; }
  }
  const { skipped, ...counts } = report; // `skipped` on an event is a team's list of files
  if (report.failures.length && ir?.base) agentTrigger({ kind: 'testFail', project: ir.base, text: report.failures.map(f => f.name ?? '').join('\n') });
  emit(runId, { t: 'tests', ...counts, skippedCount: skipped });
}

/* ----- Screenshots of the preview ----- */
// capture_preview loads a page of the project the way the Preview pane does (breeze-preview://, previewServer.ts) in
// a hidden window, and takes a picture of it. The picture is kept in the attachment stash, never in the project,
// and shows in the chat (showImage). The window can't open others or navigate away, and closes right after.
const CAPTURE_SIZE = { width: 1280, height: 800 };
const CAPTURE_LOAD_MS = 15000;
const CAPTURE_SETTLE_MS = 500; // fonts and first animations
const PAGE_FILE = /\.(?:html?|md|markdown)$/i;
function defaultPreviewPage(): string | null {
  try { return fs.readdirSync(root!).find(n => /^index\.html?$/i.test(n)) ?? fs.readdirSync(root!).find(n => /\.html?$/i.test(n)) ?? null; } catch { return null; }
}
const clampSize = (v: unknown, lo: number, hi: number, dflt: number) => Number.isFinite(Number(v)) && Number(v) > 0 ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : dflt;
async function capturePreview(runId: number, args: Loose, signal?: AbortSignal): Promise<{ text: string; png: Buffer }> {
  const ir = imageRuns.get(runId);
  if (!ir) throw new Error('That run has ended.');
  if (!root || ir.base !== root) throw new Error('The preview shows pages of the open project, and this run\'s project is not the one open now.');
  const page = String(args?.page ?? '').trim().replace(/^\.[\\/]/, '') || defaultPreviewPage();
  if (!page) throw new Error('There is no index.html in the project. Give page: the HTML or Markdown file to show.');
  if (!PAGE_FILE.test(page)) throw new Error('page must be an .html or .md file in the project.');
  const abs = resolveIn(page); // throws when it leaves the project
  if (!fullAccess()) { const why = agentBlocked(root, abs); if (why) throw new Error(why); }
  if (!fs.existsSync(abs)) throw new Error(`There is no file at ${page}.`);
  const rel = relTo(root, abs);
  const width = clampSize(args?.width, 320, 2560, CAPTURE_SIZE.width), height = clampSize(args?.height, 240, 2000, CAPTURE_SIZE.height);
  emit(runId, { t: 'tool', kind: 'read', label: `Took a screenshot of ${rel}` });
  const w = new BrowserWindow({ show: false, width, height, useContentSize: true, paintWhenInitiallyHidden: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  const stop = () => { if (!w.isDestroyed()) w.destroy(); };
  signal?.addEventListener('abort', stop, { once: true });
  try {
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', e => e.preventDefault());
    w.webContents.setAudioMuted(true);
    const url = `${PREVIEW_SCHEME}://project/${rel.split('/').map(encodeURIComponent).join('/')}`;
    await Promise.race([
      w.loadURL(url).catch(() => { /* a page that fails to load part of itself still shows */ }),
      new Promise(r => setTimeout(r, CAPTURE_LOAD_MS)),
    ]);
    await new Promise(r => setTimeout(r, CAPTURE_SETTLE_MS));
    if (w.isDestroyed()) throw new Error('The run was stopped.');
    const png = (await w.webContents.capturePage()).toPNG();
    if (!png.length) throw new Error('The screenshot came out empty.');
    void pruneStash();
    const dir = path.join(STASH_DIR(), crypto.randomUUID());
    await fsp.mkdir(dir, { recursive: true });
    const file = path.join(dir, `preview-${path.basename(rel).replace(/\.[^.]+$/, '')}.png`);
    await fsp.writeFile(file, png);
    showImage(runId, file, `Preview of ${rel}`);
    return { text: `Took a ${width}×${height} screenshot of ${rel}; the user can see it in the chat. It is saved at ${file} (outside the project).`, png };
  } finally {
    signal?.removeEventListener('abort', stop);
    stop();
  }
}

/* ----- Checking an artifact ----- */
// check_artifact runs an artifact the way the chat will (the breeze-preview://artifact/ loader and its policy) in
// hidden windows, in the chat's frame and opened large, and gives the agent both pictures, the console, and whether
// the page outgrows its frame, so a model that can't see pictures still learns something. The user sees only that it
// was checked: the artifact itself shows once it is in the reply.
const ARTIFACT_VIEWS = [{ label: 'In the chat', width: 760, height: 475 }, { label: 'Opened large', width: 1000, height: 700 }]; // breeze.css .artifact-frame, .artifact-modal
const ARTIFACT_SETTLE_MS = 2000; // CDN scripts, fonts and an animation's first frames
const ARTIFACT_VIEW_MS = 20000; // a page that never lets go (an endless loop) gets this long
interface ArtifactShot { label: string; png: Buffer; width: number; height: number; page: number[]; blank: boolean }
async function artifactShot(view: typeof ARTIFACT_VIEWS[number], code: string, kind: string, logs: Set<string>, signal?: AbortSignal): Promise<ArtifactShot> {
  const w = new BrowserWindow({ show: false, width: view.width, height: view.height, useContentSize: true, paintWhenInitiallyHidden: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  const stop = () => { if (!w.isDestroyed()) w.destroy(); };
  signal?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, ARTIFACT_VIEW_MS);
  try {
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', e => e.preventDefault());
    w.webContents.setAudioMuted(true);
    w.webContents.on('console-message', e => { if (!/Electron Security Warning/.test(e.message)) logs.add(`${e.level}: ${e.message.slice(0, 300)}`); });
    await Promise.race([w.loadURL(`${PREVIEW_SCHEME}://artifact/`), new Promise(r => setTimeout(r, CAPTURE_LOAD_MS))]);
    // The chat's frame posts the same message (agents.ts). A dialog would stall the hidden window, so they answer at once.
    await w.webContents.executeJavaScript(`alert = confirm = prompt = () => undefined; postMessage(${JSON.stringify({ artifact: code, kind })}, '*');`);
    await new Promise(r => setTimeout(r, ARTIFACT_SETTLE_MS));
    const page = await w.webContents.executeJavaScript('[document.documentElement.scrollWidth, document.documentElement.scrollHeight]') as number[];
    const img = await w.webContents.capturePage();
    const bmp = img.resize({ width: 48 }).toBitmap();
    return { label: view.label, png: img.toPNG(), width: view.width, height: view.height, page, blank: bmp.every((v, i) => v === bmp[i % 4]) };
  } catch (err) {
    if (signal?.aborted) throw new Error('The run was stopped.');
    if (w.isDestroyed()) throw new Error(`${view.label}, the page didn't finish drawing within ${ARTIFACT_VIEW_MS / 1000} seconds: a script may never stop (an endless loop?).`);
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
    stop();
  }
}
async function checkArtifact(runId: number, args: Loose, signal?: AbortSignal): Promise<{ text: string; shots: ArtifactShot[] }> {
  const code = String(args?.code ?? '');
  if (!code.trim()) throw new Error('code is empty. Give the whole artifact, as it will go in your reply.');
  const lang = String(args?.language ?? '').toLowerCase();
  const kind = ['html', 'svg', 'mermaid'].includes(lang) ? lang : /^\s*<svg\b/i.test(code) ? 'svg' : 'html';
  // The chat runs only these (mdcore.ts artifactKind); anything else shows as code.
  if (kind === 'html' && !/<(?:!doctype|html|body)\b/i.test(code)) throw new Error('This isn\'t a whole page, so the chat would show it as code instead of running it. Start it with <!doctype html>.');
  if (kind === 'svg' && !/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg\b/i.test(code)) throw new Error('An SVG artifact has to start with <svg.');
  emit(runId, { t: 'tool', kind: 'read', label: 'Checked how the artifact looks in the chat' });
  const logs = new Set<string>();
  const shots = await Promise.all(ARTIFACT_VIEWS.map(v => artifactShot(v, code, kind, logs, signal)));
  const notes = shots.flatMap(s => [
    ...(s.blank ? [`${s.label}, nothing visible drew: the whole frame is one colour.`] : []),
    ...(s.page[1] > s.height + 1 ? [`${s.label}, the page is ${s.page[1]}px tall in a ${s.height}px frame, so the rest is cut off or has to scroll.`] : []),
    ...(s.page[0] > s.width + 1 ? [`${s.label}, the page is ${s.page[0]}px wide in a ${s.width}px frame, so it scrolls sideways.`] : []),
  ]);
  const text = `Ran it the way the chat does. Attached: ${shots.map(s => `${s.label.toLowerCase()} (${s.width}×${s.height})`).join(', then ')}.\n`
    + `Console: ${logs.size ? [...logs].join('\n') : 'nothing logged'}${notes.length ? `\n${notes.join('\n')}` : ''}`;
  return { text, shots };
}

// The text of a Claude Code tool result, which is a string or a list of parts.
const toolResultText = (content: unknown): string => typeof content === 'string' ? content
  : Array.isArray(content) ? content.map(p => (p?.type === 'text' ? String(p.text ?? '') : '')).join('\n') : '';
const breezeMcp = new BreezeMcpServer({
  call: (runId, name, args, signal) => {
    if (BRAIN_TOOL_FNS[name]) return BRAIN_TOOL_FNS[name](runId, args);
    if (AGENT_TOOL_FNS[name]) return AGENT_TOOL_FNS[name](runId, args);
    if (!runs.has(runId)) throw new Error('That run has ended.');
    if (DEVICE_TOOL_NAMES.has(name)) return deviceCall(runId, name, args, signal);
    if (BROWSER_TOOL_NAMES.has(name)) return browserCall(runId, name, args, signal);
    if (WHITEBOARD_TOOL_NAMES.has(name)) return whiteboardCall(runId, name, args);
    return BREEZE_TOOL_FNS[name](runId, args, signal);
  },
  // Every run can search and add to its folder's second brain; agentic tasks also get the task and memory tools.
  // An Agent Board chat can also move itself, and the user, to another folder.
  extra: runId => [...BRAIN_MCP_TOOLS, ...(taskRuns.has(runId) ? AGENT_TOOLS : []), ...(boardRunFolder(runId) ? [movingTool()] : []), ...(deviceOffered(runId) ? DEVICE_TOOLS : []), ...(taskRuns.has(runId) ? [] : [...BROWSER_TOOLS, ...WHITEBOARD_TOOLS])],
});

/* ----- Device Control: Claude chats see the screen and use the mouse and keyboard ----- */
// Off until the user turns it on (Settings → Agents → Claude Code). Then a Claude chat gets screen_capture and the
// mouse and keyboard tools, and the first one it calls in a reply asks the user first. The breeze-hands sidecar
// (hands.ts) does the clicking; deviceguard.ts refuses secrets in typed text and asks about card numbers. Agentic
// tasks never get these tools: they may run with nobody there to say yes.
const DEVICE_TOOL_NAMES = new Set(DEVICE_TOOLS.map(t => t.name));
const deviceOn = () => loadState().deviceControl === true;
handle('agent:deviceControl', (_e, on) => {
  if (typeof on === 'boolean') { saveState({ deviceControl: on }); if (!on) hands?.kill(); }
  return deviceOn();
});
const deviceOffered = (runId: number) => deviceOn() && !taskRuns.has(runId) && runs.get(runId)?.agent === 'claude';
let hands: Hands | null = null;
const handsNow = () => (hands ??= new Hands(unpacked(path.join(ROOT, 'runtime', isWin ? 'breeze-hands.exe' : 'breeze-hands'))));
const deviceAnswers = new Map<number, boolean>(); // run id -> whether the user let this reply use the device
const ALLOW_DEVICE = 'Allow for this reply';
const SHOT_MAX = 1280; // the picture's long edge: big enough to read, small enough that the model sees it unscaled
// The main screen in the hands' own coordinates, and the size of the picture the agent's x and y refer to.
async function deviceFrame(): Promise<{ w: number; h: number; pw: number; ph: number }> {
  const r = await handsNow().request('size');
  const w = Number(r.width), h = Number(r.height), s = Math.min(1, SHOT_MAX / Math.max(w, h));
  return { w, h, pw: Math.round(w * s), ph: Math.round(h * s) };
}
// The user is watching this chat and allowed this reply, so it runs at Auto: only the floor (secrets, cards) applies.
async function guardTyping(runId: number, name: string, args: Loose, signal: AbortSignal, passwordField = false): Promise<void> {
  const verdict = toolVerdict(name, args, { level: 'auto', unattended: false, passwordField });
  if (verdict.kind === 'block') throw new Error(verdict.why);
  if (verdict.kind === 'ask') {
    const a = await askUser(runId, { question: `${verdict.why} Type it?`, options: [{ label: 'Type it' }, { label: "Don't" }] }, signal);
    if (!a.startsWith('The user chose: "Type it"')) throw new Error('The user said no to typing that.');
  }
}
async function deviceCall(runId: number, name: string, args: Loose, signal: AbortSignal): Promise<ToolReply> {
  if (!deviceOn()) throw new Error('Device Control is off in Breeze Settings. Ask the user to do it, or to turn it on.');
  if (!deviceAnswers.has(runId)) {
    const a = await askUser(runId, { question: 'Let Claude see your screen and use your mouse and keyboard for this reply?', options: [
      { label: ALLOW_DEVICE, description: 'Until this reply ends. Stop the reply to take control back.' }, { label: "Don't allow" }] }, signal);
    deviceAnswers.set(runId, a.startsWith(`The user chose: ${JSON.stringify(ALLOW_DEVICE)}`));
  }
  if (!deviceAnswers.get(runId)) throw new Error("The user didn't allow screen, mouse and keyboard control in this reply. Don't call these tools again in it.");
  await guardTyping(runId, name, args, signal);
  const f = await deviceFrame();
  if (name === 'screen_capture') {
    const found = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: f.pw, height: f.ph } });
    const main = found.find(x => x.display_id === String(screen.getPrimaryDisplay().id)) ?? found[0];
    if (!main || main.thumbnail.isEmpty()) throw new Error("Breeze couldn't capture the screen. On macOS, allow Breeze under Screen Recording in System Settings.");
    const size = main.thumbnail.getSize();
    return { text: `The main screen, ${size.width}×${size.height}. Give x and y in this picture's pixels.`, images: [{ data: main.thumbnail.toJPEG(80).toString('base64'), mimeType: 'image/jpeg' }] };
  }
  const at = () => ({ x: Math.round(Number(args.x) * f.w / f.pw), y: Math.round(Number(args.y) * f.h / f.ph) });
  const h = handsNow();
  // Stopping the reply ends the hands process, which stops whatever it was doing.
  const stop = () => h.kill();
  signal.addEventListener('abort', stop, { once: true });
  try {
    if (name === 'mouse_click') await h.request('click', { ...at(), button: args.button ?? 'left', double: args.double === true });
    else if (name === 'mouse_move') await h.request('move', at());
    else if (name === 'mouse_scroll') { await h.request('move', at()); await h.request('scroll', { dy: Number(args.dy ?? 0), dx: Number(args.dx ?? 0) }); }
    else if (name === 'key_type') await h.request('type', { text: String(args.text ?? '') });
    else if (name === 'key_press') await h.request('key', { keys: String(args.keys ?? '') });
  } finally { signal.removeEventListener('abort', stop); }
  return { text: 'Done. Take a screen_capture to see the result.' };
}

/* ----- The side browser: agents see and use the globe pane beside the chat ----- */
// The renderer (boxbrowser.ts) owns the pane and the webview; window.breezeAgentBrowser says where it is. Pictures are
// taken of the host window's stage area, so they hold the user's marker drawing and the agent's pointer too; clicks and
// keys go to the page's own webContents. Like Device Control, the first call in a reply asks the user.
const BROWSER_TOOL_NAMES = new Set(BROWSER_TOOLS.map(t => t.name));
const browserAnswers = new Map<number, boolean>();
const ALLOW_BROWSER = 'Allow for this reply';
interface BrowserStatus { ok: boolean; error?: string; id: number; url: string; title: string; rect: { x: number; y: number; w: number; h: number }; strokes: number }
const inBrowser = <T>(js: string): Promise<T> => {
  if (!win || win.isDestroyed()) throw new Error('Breeze has no window open.');
  return win.webContents.executeJavaScript(js) as Promise<T>;
};
const browserStatus = (): Promise<BrowserStatus> => inBrowser<BrowserStatus>('window.breezeAgentBrowser.status()');
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
// The picture's size for a stage of w×h, and so how its pixels map back to the page's.
const browserPicture = (w: number, h: number) => { const s = Math.min(1, SHOT_MAX / Math.max(w, h)); return { w: Math.round(w * s), h: Math.round(h * s) }; };
async function browserCall(runId: number, name: string, args: Loose, signal: AbortSignal): Promise<ToolReply> {
  if (!browserAnswers.has(runId)) {
    const a = await askUser(runId, { question: 'Let the agent use the side browser for this reply? It stays signed in to the sites you use there.', options: [
      { label: ALLOW_BROWSER, description: 'Until this reply ends. Stop the reply to take control back.' }, { label: "Don't allow" }] }, signal);
    browserAnswers.set(runId, a.startsWith(`The user chose: ${JSON.stringify(ALLOW_BROWSER)}`));
  }
  if (!browserAnswers.get(runId)) throw new Error("The user didn't allow the side browser in this reply. Don't call these tools again in it.");
  const who = (runs.get(runId)?.agent ?? 'Agent').replace(/^./, c => c.toUpperCase());
  if (name === 'browser_open') {
    const url = String(args.url ?? '').trim();
    if (!isBrowserUrl(url)) throw new Error('Give an http or https address.');
    const before = await browserStatus();
    if (!before.ok) throw new Error(before.error);
    await inBrowser(`window.breezeAgentBrowser.open(${JSON.stringify(url)})`);
    await wait(500);
    const end = Date.now() + 20_000;
    for (;;) {
      const st = await browserStatus();
      const wc = st.ok && st.id ? webContents.fromId(st.id) : null;
      if (wc && !wc.isLoading() && wc.getURL() !== 'about:blank') return { text: `Opened ${wc.getURL()} ("${wc.getTitle()}"). Take a browser_screenshot to see it.` };
      if (Date.now() > end) return { text: 'Still loading after 20 seconds. Take a browser_screenshot to see how far it got.' };
      await wait(250);
    }
  }
  const st = await browserStatus();
  if (!st.ok) throw new Error(st.error);
  const pic = browserPicture(st.rect.w, st.rect.h);
  if (name === 'browser_screenshot') {
    if (!win) throw new Error('Breeze has no window open.');
    const r = st.rect;
    const img = await win.webContents.capturePage({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.w), height: Math.round(r.h) });
    if (img.isEmpty()) throw new Error("Breeze couldn't capture the browser pane. Is the window minimised?");
    const ink = st.strokes ? ` The user has drawn ${st.strokes} marker stroke${st.strokes === 1 ? '' : 's'} on it (the pink lines): they are pointing at something.` : '';
    return { text: `${st.url ? `${st.url} ("${st.title}")` : 'No website is open in the browser.'} Picture ${pic.w}×${pic.h}; give x and y in its pixels.${ink}`, images: [{ data: img.resize({ width: pic.w, height: pic.h }).toJPEG(80).toString('base64'), mimeType: 'image/jpeg' }] };
  }
  const wc = st.id ? webContents.fromId(st.id) : null;
  if (!wc || wc.isDestroyed()) throw new Error('The browser tab is not showing a website. Use browser_open first.');
  if (name === 'browser_read') {
    const text = String(await wc.executeJavaScript('document.body ? document.body.innerText : ""')).slice(0, 20_000);
    return { text: `${st.url}\n\n${text || '(no text)'}` };
  }
  const x = Math.round(Number(args.x) * st.rect.w / pic.w), y = Math.round(Number(args.y) * st.rect.h / pic.h);
  const point = Number.isFinite(x) && Number.isFinite(y);
  if (point) await inBrowser(`window.breezeAgentBrowser.cursor(${x}, ${y}, ${name === 'browser_click'}, ${JSON.stringify(who)})`);
  if (name === 'browser_draw') {
    const fx = st.rect.w / pic.w, fy = st.rect.h / pic.h;
    const strokes = (Array.isArray(args.strokes) ? args.strokes : []).slice(0, 20).map((st: unknown) =>
      (Array.isArray(st) ? st : []).slice(0, 200).map((q: Loose) => [Math.round(Number(q?.x) * fx), Math.round(Number(q?.y) * fy)] as [number, number])
        .filter(q => Number.isFinite(q[0]) && Number.isFinite(q[1]))).filter((pts: unknown[]) => pts.length);
    const color = typeof args.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(args.color) ? args.color : undefined;
    if (!strokes.length && args.clear !== true) throw new Error('Give strokes, or clear.');
    const first = strokes[0]?.[0];
    if (first) { await inBrowser(`window.breezeAgentBrowser.cursor(${first[0]}, ${first[1]}, false, ${JSON.stringify(who)})`); await wait(450); }
    await inBrowser(`window.breezeAgentBrowser.draw(${JSON.stringify(strokes)}, ${JSON.stringify(color)}, ${args.clear === true})`);
    return { text: `Drew ${strokes.length} stroke${strokes.length === 1 ? '' : 's'}. Take a browser_screenshot to check it.` };
  }
  if (name === 'browser_click') {
    if (!point) throw new Error('x and y are needed.');
    await wait(450); // the pointer glides there first
    wc.focus();
    wc.sendInputEvent({ type: 'mouseMove', x, y });
    for (let n = 1; n <= (args.double === true ? 2 : 1); n++) {
      wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: n });
      wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: n });
    }
  } else if (name === 'browser_scroll') {
    if (!point) throw new Error('x and y are needed.');
    wc.sendInputEvent({ type: 'mouseWheel', x, y, deltaX: -Number(args.dx ?? 0) * 100, deltaY: -Number(args.dy ?? 0) * 100, canScroll: true });
  } else if (name === 'browser_type') {
    const password = await wc.executeJavaScript('document.activeElement instanceof HTMLInputElement && document.activeElement.type === "password"') === true;
    await guardTyping(runId, 'key_type', args, signal, password);
    wc.focus();
    await wc.insertText(String(args.text ?? '').slice(0, 4000));
  } else if (name === 'browser_key') {
    const parts = String(args.keys ?? '').split('+').map(k => k.trim()).filter(Boolean);
    const key = parts.pop();
    if (!key) throw new Error('keys is empty.');
    const mods = parts.map(m => ({ ctrl: 'control', cmd: 'meta', win: 'meta', super: 'meta' } as Record<string, string>)[m.toLowerCase()] ?? m.toLowerCase());
    const code = ({ esc: 'Escape', return: 'Enter', space: 'Space', arrowup: 'Up', arrowdown: 'Down', arrowleft: 'Left', arrowright: 'Right', up: 'Up', down: 'Down', left: 'Left', right: 'Right', del: 'Delete', pgup: 'PageUp', pgdn: 'PageDown' } as Record<string, string>)[key.toLowerCase()]
      ?? (key.length === 1 ? key : key.replace(/^./, c => c.toUpperCase()));
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: code, modifiers: mods as never });
    if (key.length === 1 && !mods.some(m => m === 'control' || m === 'alt' || m === 'meta')) wc.sendInputEvent({ type: 'char', keyCode: key, modifiers: mods as never });
    wc.sendInputEvent({ type: 'keyUp', keyCode: code, modifiers: mods as never });
  }
  await wait(300);
  return { text: 'Done. Take a browser_screenshot to see the result.' };
}

/* ----- The whiteboard: agents look at it and draw on it (whiteboard.ts holds the board) ----- */
const WHITEBOARD_TOOL_NAMES = new Set(WHITEBOARD_TOOLS.map(t => t.name));
const WB_PICTURE_MAX = 8 * 1024 * 1024;
async function whiteboardCall(runId: number, name: string, args: Loose): Promise<ToolReply> {
  if (name === 'whiteboard_view') {
    const v = await inBrowser<{ png: string; x: number; y: number; w: number; h: number; scale: number; objects: unknown[]; count: number }>('window.breezeWhiteboard.view(1400)');
    const list = v.count ? `Objects${v.count > v.objects.length ? ` (first ${v.objects.length} of ${v.count})` : ''}: ${JSON.stringify(v.objects)}` : 'The board is empty. Start at x 0, y 0.';
    return { text: `The whiteboard. The picture shows board area x ${v.x} to ${v.x + v.w}, y ${v.y} to ${v.y + v.h}; one board unit is ${v.scale.toFixed(2)} pixel(s). ${list}`, images: [{ data: v.png.replace(/^data:image\/png;base64,/, ''), mimeType: 'image/png' }] };
  }
  if (name === 'whiteboard_clear') { await inBrowser('window.breezeWhiteboard.clear()'); return { text: 'The whiteboard is empty.' }; }
  if (name === 'whiteboard_update') {
    const n = await inBrowser<number>(`window.breezeWhiteboard.update(${JSON.stringify(Array.isArray(args.changes) ? args.changes : [])})`);
    return { text: `Changed ${n} object${n === 1 ? '' : 's'}. Take a whiteboard_view to check.` };
  }
  // whiteboard_add: a picture is read from the project here, under the same rules as show_image.
  const list: Loose[] = (Array.isArray(args.objects) ? args.objects : []).slice(0, 100);
  for (const o of list) {
    if (o?.type !== 'image') continue;
    const ir = imageRuns.get(runId);
    if (!ir) throw new Error('That run has ended.');
    const abs = path.resolve(ir.base, String(o.path ?? ''));
    const why = imageRefusal(ir.base, abs, { full: fullAccess(), extra: [STASH_DIR()] });
    if (why) throw new Error(why);
    let st: fs.Stats;
    try { st = fs.statSync(abs); } catch { throw new Error(`There is no file at ${o.path}.`); }
    if (!st.isFile() || st.size > WB_PICTURE_MAX) throw new Error(`${o.path} isn't a picture under 8 MB.`);
    const ext = path.extname(abs).slice(1).toLowerCase();
    o.image = `data:image/${ext === 'svg' ? 'svg+xml' : ext === 'jpg' ? 'jpeg' : ext};base64,${fs.readFileSync(abs).toString('base64')}`;
    delete o.path;
  }
  const ids = await inBrowser<string[]>(`window.breezeWhiteboard.add(${JSON.stringify(list)})`);
  return { text: ids.length ? `Added ${ids.length}: ${ids.join(', ')}. Take a whiteboard_view to check.` : 'Nothing was added: each object needs a valid type and what it needs (see the tool description).' };
}

/* ================= Agentic tasks in Breeze Space ================= */
// agentcore.ts is the brain (plan → steps → check → retry, the queue, schedules, trigger limits); this is its
// wiring. Breeze Space sends a message here when agentintent.ts reads it as a task. Each step is an ordinary agent
// run (startRun) in the task's own folder whose events reach Space's chat like any run; the planning run stays out
// of the chat (its result shows as the plan card). Questions use the chat's own cards (QuestionDesk), answered
// through agent:reply. Tasks and memory live in userData.
/* ----- Second brain: each folder's memory, from what agents' compactions said (secondbrain.ts) ----- */
// Claude Code reports a compaction in its stream and writes the summary to its session log; Codex writes it to its
// rollout log; Breeze's local loop drops old replies to fit. Antigravity reports nothing. Each project keeps its own in
// <project>/.breezecode (brain.json, and brain.md for any agent to read), private to this computer; userData keeps
// what was seen and the brains of folders that can't be written.
// Its links (every memory compared with every other) are worked out by the Rust engine when the page or an agent asks,
// and when the brain is saved.
const secondBrain = new BrainStore(path.join(app.getPath('userData'), 'second-brain.json'), process.platform, {
  writeDelay: 1500,
  linker: (input, maxPerNode, minJaccard) => searchEngine().links(input.mems, input.fileIds, maxPerNode, minJaccard),
  // Saving (links, brain.json, brain.md) happens in the engine too. While quitting the engine is already stopped, so the
  // last save starts one of its own for that one request.
  saver: {
    save: req => searchEngine().request('brainSave', req),
    saveSync: req => {
      const out = execFileSync(engineExe(), [], { input: `${JSON.stringify({ ...req, id: 1, op: 'brainSave' })}\n`, windowsHide: true, timeout: 20_000, maxBuffer: 1 << 20 });
      const reply = JSON.parse(out.toString('utf8').split('\n')[0]);
      if (!reply?.ok) throw new Error(String(reply?.error ?? 'The engine could not save the second brain'));
    },
  },
});
app.on('will-quit', () => secondBrain.flush());
// Opening a folder makes its .breezecode, kept out of git through the repository's own .git/info/exclude (the
// project's .gitignore is left alone). Not a repository, or no git: nothing to keep it out of.
function openBrainFolder(dir: string): void {
  if (!secondBrain.open(dir)) return;
  void (async () => {
    const out = (await runGitIn(dir, ['rev-parse', '--git-path', 'info/exclude'])).trim();
    if (!out) return;
    const file = path.resolve(dir, out);
    const had = await fsp.readFile(file, 'utf8').catch(() => '');
    if (had.split(/\r?\n/).some(l => l.trim() === `${BRAIN_DIR}/` || l.trim() === BRAIN_DIR)) return;
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.appendFile(file, `${had && !had.endsWith('\n') ? '\n' : ''}# Breeze Code's second brain, private to this computer\n${BRAIN_DIR}/\n`);
  })().catch(() => { /* not a repository */ });
}
// A new chat is told where the brain is as text, so an agent without Breeze's tools (or one that prefers files) can
// read it too. Only when there is something in it, and only once per chat (a resumed one was told already).
function withBrainNote(prompt: string, base: string, session: string | null | undefined): string {
  if (session || !prompt.trim() || prompt.trim().startsWith('/')) return prompt;
  if (!secondBrain.open(base) || !secondBrain.count(base)) return prompt;
  return `${prompt}\n\n(This project's second brain, what earlier chats here learned, is in ${BRAIN_DIR}/brain.md. Read it when it would help.)`;
}
// A new chat's first message also lists the skills the agent can't find by itself (skills.ts), after linking the
// user's skills into every agent's folder, so each picks the skill a task needs without being told to.
async function withSkillsNote(prompt: string, agent: string, session: string | null | undefined): Promise<string> {
  if (session || !prompt.trim() || prompt.trim().startsWith('/')) return prompt;
  await skillsLib.shareSkills(skillDirs()).catch(logError('skills'));
  const note = skillsLib.skillsNote(await skillsLib.listSkills(skillDirs()).catch(() => ({ skills: [], plugins: [] })), agent);
  return note ? `${prompt}\n\n${note}` : prompt;
}
const runBase = (runId: number): string | null => imageRuns.get(runId)?.base ?? null;
const brainText = (content: unknown): string => typeof content === 'string' ? content
  : Array.isArray(content) ? content.map((c: Loose) => (typeof c?.text === 'string' ? c.text : '')).join('\n') : '';
const brainChanged = (folder: string) => { if (win && !win.isDestroyed()) win.webContents.send('brain:changed', { folder }); };
// The page's chat a run belongs to, so what the run adds to the second brain goes when that chat is deleted.
const runChat = new Map<number, string>();
const chatKeyOf = (v: unknown) => (typeof v === 'string' && v && v.length <= 200 ? v : undefined);
const chatsOf = (runId: number) => { const c = runChat.get(runId); return c ? [c] : undefined; };
// True when the summary is new to this folder (and is now kept).
function brainTake(folder: string | null, summary: string | null, agent: string, chats?: string[]): boolean {
  if (!folder || !summary?.trim() || secondBrain.seen(summaryKey(`${folder}\n${summary}`))) return false;
  if (secondBrain.addSummary(folder, summary, agent, undefined, chats)) brainChanged(folder);
  return true;
}
function brainFacts(folder: string | null, texts: string[], agent: string, chats?: string[]): void {
  if (!folder) return;
  const fresh = texts.filter(t => !secondBrain.seen(summaryKey(`${folder}\n${t}`)));
  if (fresh.length && secondBrain.addFacts(folder, fresh, agent, undefined, chats)) brainChanged(folder);
}
// The lines of an agent's session log holding every one of `has` (only the last, read from the end, when `last`). The
// engine's second process reads them, so a log of tens of MB never passes through here; without the engine, read here.
async function logLines(file: string, has: string[], last: boolean): Promise<string[]> {
  try { return await searchEngine().logLines(file, has, last); } catch { /* not built, or it failed: read here */ }
  const test = (l: string) => has.every(h => l.includes(h));
  if (last) { const l = await lastLogLineAsync(file, test); return l === undefined ? [] : [l]; }
  return (await fsp.readFile(file, 'utf8')).split('\n').filter(test);
}
// The summary lands in the session log just after the stream says so: looked for a few times.
function brainFromClaude(folder: string | null, session: unknown, chats?: string[], tries = 4): void {
  if (!folder || typeof session !== 'string' || !SAFE_ID.test(session)) return;
  setTimeout(async () => {
    // Session logs reach tens of MB: only the end is read (the summary is the newest), by the engine.
    let summary: string | null = null;
    try {
      const projects = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(HOME, '.claude'), 'projects');
      for (const dir of await fsp.readdir(projects)) {
        const f = path.join(projects, dir, `${session}.jsonl`);
        if (!(await stillThere(f))) continue;
        summary = claudeCompactSummary(await logLines(f, ['isCompactSummary'], true));
        break;
      }
    } catch { /* no log yet */ }
    if (!brainTake(folder, summary, 'claude', chats) && tries > 1) brainFromClaude(folder, session, chats, tries - 1);
  }, 1500);
}
// Codex's rollout log is filed under the day the thread started.
// Every compaction is wanted, so the whole log is scanned, by the engine: only the compaction lines come back.
async function brainFromCodex(folder: string | null, thread: string, chats?: string[]): Promise<void> {
  if (!folder || !SAFE_ID.test(thread)) return;
  try {
    const base = path.join(process.env.CODEX_HOME || path.join(HOME, '.codex'), 'sessions');
    for (let back = 0; back < 7; back++) {
      const d = new Date(Date.now() - back * 86_400_000);
      const dir = path.join(base, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
      const name = (await fsp.readdir(dir).catch(() => [] as string[])).find(n => n.endsWith(`${thread}.jsonl`));
      if (!name) continue;
      for (const s of codexCompactions(await logLines(path.join(dir, name), ['"compacted"'], false))) brainTake(folder, s, 'codex', chats);
      return;
    }
  } catch { /* no log, or one being written */ }
}
handle('brain:graph', (_e, folder) => (typeof folder === 'string' && folder ? secondBrain.graphAsync(folder) : { nodes: [], links: [] }));
handle('brain:remove', (_e, folder, id) => {
  if (typeof folder !== 'string' || typeof id !== 'string') return false;
  const ok = secondBrain.remove(folder, id);
  if (ok) brainChanged(folder);
  return ok;
});
// Agents read and add to the second brain: Claude Code and Codex through Breeze's MCP server, the local loop as
// its own tools (LLM_TOOLS). Both only ever see the folder the run works in.
const BRAIN_MCP_TOOLS: McpTool[] = BRAIN_TOOL_DEFS.map(t => ({ name: t.name, description: t.description, inputSchema: t.schema,
  ...(t.name === 'second_brain_search' ? { annotations: { readOnlyHint: true } } : {}) }));
async function brainSearchTool(runId: number, folder: string | null, a: Loose): Promise<string> {
  if (!folder) throw new Error('This run has no project folder.');
  const query = String(a?.query ?? '').trim();
  if (!query) throw new Error('Say what to look for.');
  emit(runId, { t: 'tool', kind: 'read', label: `Searched the second brain for ${query.slice(0, 60)}` });
  return formatSearch(await secondBrain.searchAsync(folder, query, Number(a?.limit) || 8));
}
function brainRememberTool(runId: number, folder: string | null, a: Loose, agent: string): string {
  if (!folder) throw new Error('This run has no project folder.');
  const m = secondBrain.remember(folder, String(a?.text ?? ''), a?.kind, a?.related, agent, undefined, chatsOf(runId));
  brainChanged(folder);
  emit(runId, { t: 'tool', kind: 'tool', label: 'Added to the second brain' });
  return `Remembered as [${m.id}] (${m.kind}).`;
}
const BRAIN_TOOL_FNS: Record<string, (runId: number, args: Loose) => Promise<ToolReply>> = {
  second_brain_search: async (runId, a) => ({ text: await brainSearchTool(runId, runBase(runId), a) }),
  second_brain_remember: async (runId, a) => ({ text: brainRememberTool(runId, runBase(runId), a, runs.get(runId)?.agent ?? 'agent') }),
};
// Every prompt sent to an agent, read by Breeze itself (no model, no tokens). Slash commands are skipped.
function brainPrompt(folder: string | null, prompt: unknown, chat?: string): void {
  if (!folder || typeof prompt !== 'string' || !prompt.trim() || prompt.trim().startsWith('/')) return;
  brainFacts(folder, [prompt.slice(0, 4000)], 'you', chat ? [chat] : undefined);
}
// Summarize: the user's agent reads the folder's chats (only what it hasn't read before) and its bullets become
// memories, kept with the chats they came from. It costs tokens: pressed on the page, which shows
// brain:summarizePlan's estimate and asks first, and for one chat each time it finishes a reply (brain:syncChat).
// A folder's summaries run one at a time, so no part of a chat is read twice.
const brainQueue = new Map<string, Promise<unknown>>();
function brainQueued<T>(folder: string, job: () => Promise<T>): Promise<T> {
  const key = folder.toLowerCase();
  const next = (brainQueue.get(key) ?? Promise.resolve()).catch(() => {}).then(job);
  brainQueue.set(key, next);
  const clear = () => { if (brainQueue.get(key) === next) brainQueue.delete(key); };
  next.then(clear, clear);
  return next;
}
// `min`: less new text than this waits for more (a card's "✓ Kept" isn't worth a request).
async function brainSummarizeNew(folder: string, chats: ChatText[], maxChunks: number, progress: boolean, min = 0): Promise<{ added: number; requests: number }> {
  const fresh = secondBrain.newText(folder, chats);
  if (!fresh.length || fresh.reduce((n, c) => n + c.text.length, 0) < min) return { added: 0, requests: 0 };
  const agent = await defaultCommitAgent();
  if (!agent) throw new Error('No AI agent is available to summarize');
  const chunks = summaryChunks(fresh).slice(0, maxChunks);
  const base = fs.existsSync(folder) ? folder : root || boxDir();
  let added = 0;
  try {
    for (let i = 0; i < chunks.length; i++) {
      if (progress) win?.webContents.send('brain:progress', { folder, done: i, total: chunks.length });
      const reply = await COMMIT_WRITERS[agent](base, summarizePrompt(chunks[i].text), undefined, undefined, true);
      added += secondBrain.addSummary(folder, String(reply ?? ''), agent, undefined, Object.keys(chunks[i].upTo));
      secondBrain.markRead(folder, chunks[i].upTo);
      brainChanged(folder);
    }
  } finally {
    if (progress) win?.webContents.send('brain:progress', { folder, done: chunks.length, total: chunks.length });
  }
  return { added, requests: chunks.length };
}
function brainChats(chats: unknown): ChatText[] {
  if (!Array.isArray(chats)) return [];
  let total = 0;
  const out: ChatText[] = [];
  for (const c of chats as Loose[]) {
    if (typeof c?.key !== 'string' || typeof c?.text !== 'string' || !c.text.trim()) continue;
    total += c.text.length;
    if (total > 20_000_000) break;
    out.push({ key: c.key.slice(0, 200), title: String(c.title ?? '').slice(0, 200), text: c.text });
  }
  return out;
}
handle('brain:summarizePlan', async (_e, folder, chats) => {
  if (typeof folder !== 'string' || !folder) throw new Error('No folder');
  const fresh = secondBrain.newText(folder, brainChats(chats));
  const chunks = summaryChunks(fresh);
  const used = chunks.slice(0, SUMMARY_MAX_CHUNKS);
  const agent = await defaultCommitAgent();
  // Read in, plus the prompt and about 1k tokens of bullets back, per request.
  const tokens = Math.ceil(used.reduce((n, c) => n + c.text.length, 0) / 4) + used.length * 1300;
  return { chats: fresh.length, requests: used.length, more: chunks.length > used.length, tokens, agent };
});
handle('brain:summarize', async (_e, folder, chats) => {
  if (typeof folder !== 'string' || !folder) throw new Error('No folder');
  const list = brainChats(chats);
  return brainQueued(folder, () => brainSummarizeNew(folder, list, SUMMARY_MAX_CHUNKS, true));
});
// A chat that just finished a reply, in the background: one request at most (more waits for its next reply).
handle('brain:syncChat', (_e, folder, chat) => {
  if (typeof folder !== 'string' || !folder) return;
  const list = brainChats([chat]);
  if (list.length) brainQueued(folder, () => brainSummarizeNew(folder, list, 1, false, 400)).catch(() => { /* no agent, or it failed: the next reply tries again */ });
});
handle('brain:forgetChats', (_e, keys) => {
  if (!Array.isArray(keys)) return 0;
  const scopes = secondBrain.forgetChats(keys.filter((k): k is string => typeof k === 'string'));
  for (const s of scopes) brainChanged(s);
  return scopes.length;
});

const AGENT_TASKS_FILE = () => path.join(app.getPath('userData'), 'agent-tasks.json');
const agentMemory = new MemoryStore(path.join(app.getPath('userData'), 'agent-memory.json'));
// Agents that can run a task: they reach Breeze's MCP server, so they get the task and memory tools.
// Antigravity, OpenCode and the local model can't, so Space switches to one of these first.
const AGENTIC_AGENTS = ['claude', 'codex'];
// Runs a task started: runId -> what reads their events. Their MCP connection gets the task and memory tools.
interface TaskCollector { taskId: string; mode: 'plan' | 'build'; onEvent(ev: Loose): void }
const taskRuns = new Map<number, TaskCollector>();
const taskOfRun = (runId: number) => agentCore.get(taskRuns.get(runId)?.taskId ?? '');
const TASK_ASK_RUN = -1; // the run id task questions are filed under: no real run, so no run's end closes them
// The question cards for a task's own questions, and what each answer means.
const TASK_PICK = { ok: 'Approve', run: 'Run it', retry: 'Try again', skip: 'Skip step', stop: 'Stop task' };
function taskQuestion(q: { kind: 'plan' | 'step' | 'stuck'; text: string }) {
  const opt = (label: string, description = '') => ({ label, description });
  if (q.kind === 'plan') return { question: 'Approve this plan?', options: [opt(TASK_PICK.ok)], multiSelect: false, plan: q.text };
  if (q.kind === 'step') return { question: `Run the next step? ${q.text}`.slice(0, 600), options: [opt(TASK_PICK.run), opt(TASK_PICK.skip), opt(TASK_PICK.stop, 'Cancel the whole task')], multiSelect: false };
  return { question: `The task is stuck. ${q.text}`.slice(0, 600), options: [opt(TASK_PICK.retry, 'Type a hint below to help it'), opt(TASK_PICK.skip), opt(TASK_PICK.stop, 'Cancel the whole task')], multiSelect: false };
}
function taskAnswer(kind: 'plan' | 'step' | 'stuck', reply: { picked?: unknown; other?: unknown } | null): core.Answer {
  if (!reply) return { approve: false, cancel: true }; // closed, Not approved, or the task stopped
  const picked = Array.isArray(reply.picked) ? reply.picked.map(String) : [];
  const other = typeof reply.other === 'string' ? reply.other.trim().slice(0, 2000) : '';
  if (picked.includes(TASK_PICK.stop)) return { approve: false, cancel: true };
  if (kind === 'plan') return picked.includes(TASK_PICK.ok) ? { approve: true } : other ? { approve: false, feedback: other } : { approve: false, cancel: true };
  if (picked.includes(TASK_PICK.skip)) return { approve: false };
  return { approve: true, feedback: other || undefined }; // Run it / Try again, or only a typed hint
}
const taskTitle = (t: core.Task) => (t.goal.length > 60 ? `${t.goal.slice(0, 59)}…` : t.goal);

function agentNotify(body: string): void {
  try { if (Notification.isSupported()) new Notification({ title: 'Breeze', body, icon: APP_ICON }).show(); } catch { /* no notifications here */ }
}
function loadTasks(): core.Task[] {
  try { const j = readJson(AGENT_TASKS_FILE()) as Loose; return Array.isArray(j?.tasks) ? j.tasks : []; }
  catch (e) { logError('reading agent tasks')(e); tasksUnread = true; return []; }
}
let tasksUnread: boolean; // the saved tasks couldn't be read: kept as .bak before the file is first written again
let tasksSaveTimer: ReturnType<typeof setTimeout> | undefined;
function saveTasks(tasks: core.Task[]): void {
  // Saved a moment later, so a burst of step updates writes the file once.
  clearTimeout(tasksSaveTimer);
  tasksSaveTimer = setTimeout(() => {
    try {
      if (tasksUnread) { fs.copyFileSync(AGENT_TASKS_FILE(), `${AGENT_TASKS_FILE()}.bak`); tasksUnread = false; }
      writeAtomic(AGENT_TASKS_FILE(), JSON.stringify({ tasks }, null, 1));
    } catch (e) { logError('agent tasks')(e); }
  }, 200);
}
const sendTask = (msg: Loose) => { if (win && !win.isDestroyed()) win.webContents.send('agent:task', msg); };

const agentCore: core.AgentCore = new core.AgentCore({
  now: Date.now,
  memory: task => agentMemory.promptBlock(task.goal, task.project),
  save: saveTasks,
  changed: task => { sendTask({ type: 'update', task }); refreshTray(); },
  notify: (task, text) => {
    // A notification only when nobody is looking at the window: the Agent screen shows it otherwise.
    if (!win || win.isDestroyed() || !win.isVisible() || !win.isFocused()) agentNotify(`${taskTitle(task)}: ${text}`);
    sendTask({ type: 'notify', id: task.id, text });
  },
  ask: (task, q, signal) => questions.askReply(TASK_ASK_RUN, taskQuestion(q), ev => sendTask({ type: 'question', taskId: task.id, ev }), signal)
    .then(reply => taskAnswer(q.kind, reply)),
  run: (task, prompt, mode, signal) => new Promise<core.RunResult>(resolve => {
    // A project that was moved or deleted can't be worked in: the task fails with the reason instead of running elsewhere.
    if (!fs.existsSync(task.project)) { resolve({ ok: false, text: `The project folder ${task.project} is gone.` }); return; }
    let lastText = '', planText = '', errText = '';
    let sid: string | null = task.session ?? null;
    let runId = 0;
    const onAbort = () => stopRun(runId);
    const collector: TaskCollector = {
      taskId: task.id,
      mode,
      onEvent(ev) {
        if (ev?.t === 'text') lastText = String(ev.text ?? '');
        else if (ev?.t === 'plan') planText = String(ev.text ?? '');
        else if (ev?.t === 'session' && ev.id) sid = String(ev.id);
        else if (ev?.t === 'error') errText = String(ev.text ?? '');
        else if (ev?.t === 'done') {
          taskRuns.delete(runId);
          signal.removeEventListener('abort', onAbort);
          const text = (mode === 'plan' ? planText || lastText : lastText) || '';
          resolve({ ok: ev.ok !== false && !ev.stopped && !errText, text: errText ? `${text}\n${errText}`.trim() : text, stopped: ev.stopped === true, session: sid });
        }
      },
    };
    // launchRun gives the id before startRun's first await, so the collector is in place before any event.
    runId = nextRun;
    taskRuns.set(runId, collector);
    const got = launchRun({ agent: task.agent, mode: mode === 'plan' ? 'plan' : 'build', prompt, session: task.session ?? null, team: null, taskBase: task.project });
    if (got !== runId) { taskRuns.delete(runId); runId = got; taskRuns.set(runId, collector); }
    sendTask({ type: 'run-start', taskId: task.id, runId, mode, agent: task.agent, step: task.steps.find(s => s.status === 'running')?.id ?? null });
    signal.addEventListener('abort', onAbort, { once: true });
  }),
}, loadTasks());

/* ----- Task and memory tools, for task runs only (breezeMcp `extra`) ----- */
const AGENT_TOOLS: McpTool[] = [
  { name: 'task_update', description: 'Tell Breeze whether the step you are on is finished. Call it once at the end of the step, after checking your work.',
    inputSchema: { type: 'object', properties: { done: { type: 'boolean', description: 'true when the step is finished and checked' }, note: { type: 'string', description: 'One line: what you did, or why it failed' } }, required: ['done'] } },
  { name: 'task_note', description: 'Add one line to the task’s log, for the user to read: progress worth knowing about.',
    inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, annotations: { readOnlyHint: true } },
  { name: 'git_status', description: 'The task project’s git branch and changed files (git status --short --branch).',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'remember', description: 'Keep one short, lasting fact about the user or this project for later tasks (a preference, a convention, where something lives). Never keys, passwords or file contents.',
    inputSchema: { type: 'object', properties: { fact: { type: 'string' }, global: { type: 'boolean', description: 'true when it is about the user, not just this project' } }, required: ['fact'] } },
  { name: 'recall', description: 'Look up facts remembered about the user and this project.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } } }, annotations: { readOnlyHint: true } },
  { name: 'forget', description: 'Forget remembered facts that contain this text (this project and the user’s only).',
    inputSchema: { type: 'object', properties: { match: { type: 'string' } }, required: ['match'] } },
];
const AGENT_TOOL_FNS: Record<string, (runId: number, args: Loose) => Promise<ToolReply>> = {
  async task_update(runId, a) {
    const t = taskOfRun(runId);
    if (!t) throw new Error('This run is not part of an agentic task.');
    agentCore.mark(t.id, a.done === true, String(a.note ?? ''));
    return { text: a.done === true ? 'Noted: step finished.' : 'Noted: step not finished.' };
  },
  async task_note(runId, a) {
    const t = taskOfRun(runId);
    if (!t) throw new Error('This run is not part of an agentic task.');
    agentCore.note(t.id, String(a.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 300));
    return { text: 'Added to the task log.' };
  },
  async git_status(runId) {
    const t = taskOfRun(runId);
    if (!t) throw new Error('This run is not part of an agentic task.');
    const out = await runGitIn(t.project, ['status', '--short', '--branch']); // through the trust gate, like Breeze's own calls
    return { text: out.trim().slice(0, 8000) || 'Nothing changed.' };
  },
  async remember(runId, a) {
    const t = taskOfRun(runId);
    const m = agentMemory.add(String(a.fact ?? ''), a.global === true ? null : t?.project ?? null);
    sendTask({ type: 'memory' });
    return { text: `Remembered: ${m.text}` };
  },
  async recall(runId, a) {
    const found = agentMemory.recall(String(a.query ?? ''), taskOfRun(runId)?.project ?? null);
    return { text: found.length ? found.map(m => `- ${m.text}`).join('\n') : 'Nothing remembered about that yet.' };
  },
  async forget(runId, a) {
    const n = agentMemory.forget(String(a.match ?? ''), taskOfRun(runId)?.project ?? null);
    if (n) sendTask({ type: 'memory' });
    return { text: n ? `Forgot ${n} fact${n === 1 ? '' : 's'}.` : 'Nothing matched.' };
  },
};

/* ----- Breeze Space's requests ----- */
// A task's folder must be one Breeze knows (the open folder or the recent list) or 'box', the Breeze Space folder,
// never any path the page sends.
const knownProjects = (): string[] => [...new Set([root, ...(loadState().recent || [])].filter((p): p is string => typeof p === 'string' && !!p))];
const samePath = (a: string, b: string) => (isWin ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b));
handle('agent:task:classify', (_e, text) => detectIntent(String(text ?? '').slice(0, 8000)));
handle('agent:task:list', () => ({ tasks: agentCore.list(), running: agentCore.running() }));
handle('agent:task:create', (_e, input) => {
  const i = (input && typeof input === 'object' ? input : {}) as Loose;
  const project = i.project === 'box' ? boxDir() : knownProjects().find(p => samePath(p, String(i.project ?? '')));
  if (!project) throw new Error('Open a folder in Breeze first, or use the Breeze Space folder.');
  const agent = String(i.agent ?? '');
  if (!AGENTIC_AGENTS.includes(agent)) throw new Error('Agentic tasks need Claude Code or Codex.');
  if (!agentBins.has(agent)) throw new Error('That agent isn’t set up on this computer.');
  // Device Control isn't part of this build, so no task asks for it.
  return agentCore.create({ goal: String(i.goal ?? ''), project, agent, control: i.control, device: false, schedule: i.schedule, trigger: i.trigger });
});
handle('agent:task:action', (_e, id, action, delta) => {
  const tid = String(id ?? '');
  if (!agentCore.get(tid)) return false;
  if (action === 'run') agentCore.runNow(tid);
  else if (action === 'pause') agentCore.pause(tid);
  else if (action === 'cancel') agentCore.cancel(tid);
  else if (action === 'remove') { agentCore.remove(tid); sendTask({ type: 'removed', id: tid }); }
  else if (action === 'move') agentCore.reorder(tid, Number(delta) || 0);
  else return false;
  return true;
});
handle('agent:task:stopAll', () => agentCore.stopAll());
handle('agent:memory:list', () => agentMemory.list().map(m => ({ ...m, project: m.scope === 'global' ? null : m.scope })));
handle('agent:memory:remove', (_e, id) => { const ok = agentMemory.remove(String(id ?? '')); if (ok) sendTask({ type: 'memory' }); return ok; });
handle('agent:memory:clear', () => { agentMemory.clear(); sendTask({ type: 'memory' }); return true; });

// Schedules: checked every minute, and once at launch so a run missed while Breeze was closed fires once.
setInterval(() => agentCore.tick(), 60000).unref();
app.whenReady().then(() => setTimeout(() => agentCore.tick(), 5000)).catch(logError('agent tick'));
// Triggers. A file saved in the open project fires 'save'; a run's failing tests fire 'testFail' for its project; a new
// commit fires 'commit' and a new pull request comment 'prComment' (both polled below, only while a task waits on one).
function agentTrigger(ev: core.TriggerEvent): void {
  try { agentCore.trigger(ev, samePath); } catch (e) { logError('agent trigger')(e); }
}
// The projects whose waiting tasks have a trigger of `kind`.
const triggerProjects = (kind: core.TriggerKind): string[] => [...new Set(agentCore.list().filter(t => t.status === 'waiting' && t.trigger?.kind === kind).map(t => t.project))];
// Commits: the newest reflog entry of each such project, every 15 s. A new entry made by a commit (not a checkout,
// reset or pull) fires, with the commit's subject as the text a match is checked against. The first look only records.
const seenHead = new Map<string, string>();
setInterval(() => {
  const projects = triggerProjects('commit');
  for (const p of [...seenHead.keys()]) if (!projects.includes(p)) seenHead.delete(p);
  for (const project of projects) {
    runGitIn(project, ['reflog', '-1', '--format=%H%x00%gs%x00%s', 'HEAD']).then(out => {
      const [hash, how = '', subject = ''] = out.trim().split('\0');
      if (!hash) return;
      const was = seenHead.get(project);
      seenHead.set(project, `${hash}\0${how}`);
      if (was != null && was !== `${hash}\0${how}` && how.startsWith('commit')) agentTrigger({ kind: 'commit', project, text: subject });
    }, () => { /* not a repository yet, or no commits */ });
  }
}, 15000).unref();
// Pull request comments: each such project's GitHub repository, every 2 minutes, for comments made since the last
// look (the first look only starts the clock). The signed-in account's own comments don't fire, so a task that replies
// on a pull request doesn't set itself off, and neither do comments from anyone who can't push to the repository.
const prCommentsSince = new Map<string, string>();
setInterval(() => {
  const projects = triggerProjects('prComment');
  for (const p of [...prCommentsSince.keys()]) if (!projects.includes(p)) prCommentsSince.delete(p);
  for (const project of projects) void pollPrComments(project).catch(logError('pr comment trigger'));
}, 120000).unref();
async function pollPrComments(project: string): Promise<void> {
  const since = prCommentsSince.get(project), now = new Date().toISOString();
  if (!since) { prCommentsSince.set(project, now); return; }
  let url: string;
  try { url = (await runGitIn(project, ['remote', 'get-url', 'origin'])).trim(); } catch { return; }
  const remote = parseGithubRemote(url);
  const { accounts, active } = accountsState();
  const acct = accounts.find(a => accountId(a) === active && a.provider === 'GitHub') || accounts.find(a => a.provider === 'GitHub');
  const token = acct && await githubToken(accountId(acct));
  if (!remote || !token) return;
  const comments = await githubClient({ token, fetch: fetch as unknown as GhFetchFn }).pullCommentsSince(remote.owner, remote.repo, since);
  prCommentsSince.set(project, now); // only once the look worked: a failed one is tried again from the same time
  const mine = String(acct.login || '').toLowerCase();
  for (const c of comments) {
    if (c.createdAt && c.createdAt < since) continue; // edited since, not new
    if (mine && String(c.author || '').toLowerCase() === mine) continue;
    if (!trustedCommenter(c.association)) continue; // only people who can push to the repo start a task
    agentTrigger({ kind: 'prComment', project, text: `${c.url}\n${c.author}: ${c.body}` });
  }
}

/* ----- Tray: Breeze keeps running for agentic tasks when its window is closed ----- */
// Only while a task needs it (one running, queued, waiting for you, or a schedule or trigger waiting) and the user
// hasn't switched it off (agent:setTray). Anyone who never starts a task never sees it: closing still quits.
let tray: Tray | null = null;
let trayWanted = false;
let quitting = false;
app.on('before-quit', () => { quitting = true; });
const tasksNeedTray = () => agentCore.list().some(t => ['planning', 'awaiting', 'queued', 'running'].includes(t.status) || (t.status === 'waiting' && !!(t.schedule || t.trigger)));
function refreshTray(): void {
  syncTray();
  if (!tray) return;
  const running = agentCore.list().filter(t => agentCore.running().includes(t.id));
  const items: Electron.MenuItemConstructorOptions[] = [
    { label: 'Open Breeze', click: () => showFromTray() },
    { type: 'separator' },
    ...(running.length
      ? running.map(t => ({ label: taskTitle(t), submenu: [{ label: 'Pause', click: () => agentCore.pause(t.id) }, { label: 'Cancel', click: () => agentCore.cancel(t.id) }] }))
      : [{ label: 'No tasks running', enabled: false }]),
    { type: 'separator' },
    { label: 'Stop all tasks', enabled: running.length > 0, click: () => agentCore.stopAll() },
    { label: 'Quit Breeze', click: () => { quitting = true; app.quit(); } },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(items));
  const chats = chatsWorking();
  if (chats) items.splice(2, 0, { label: `${chats} chat${chats === 1 ? '' : 's'} still working`, enabled: false });
  tray.setToolTip(running.length ? `Breeze · ${running.length} task${running.length === 1 ? '' : 's'} running` : chats ? `Breeze · finishing ${chats} chat${chats === 1 ? '' : 's'}` : 'Breeze Code');
}
function showFromTray(): void {
  startHidden = false;
  if (!win || win.isDestroyed()) { createWindow(); return; }
  win.show();
  win.focus();
}
// Puts the tray icon up or takes it down to match the setting and the tasks. refreshTray fills its menu.
function syncTray(): void {
  const on = (trayWanted && tasksNeedTray()) || (hiddenForChats && chatsWorking() > 0);
  if (on && !tray) {
    try {
      tray = new Tray(nativeImage.createFromPath(APP_ICON).resize({ width: 16, height: 16, quality: 'best' }));
      tray.on('click', showFromTray);
      refreshTray();
    } catch (e) { logError('tray')(e); tray = null; }
  } else if (!on && tray) { tray.destroy(); tray = null; }
  if (!tray && startHidden) showFromTray(); // no tray to open it from: show the window
}
// The last chat run that kept a closed window alive is done: Breeze quits, after the page has saved the reply.
function chatRunEnded(): void {
  if (!hiddenForChats || chatsWorking()) { if (tray) refreshTray(); return; }
  hiddenForChats = false;
  if (win && !win.isDestroyed() && !win.isVisible() && !(trayWanted && tasksNeedTray())) setTimeout(() => { if (!win?.isVisible() && !chatsWorking()) { quitting = true; app.quit(); } }, 2000);
  else syncTray();
}
function setTray(on: boolean): void {
  trayWanted = on;
  syncTray();
}
// Closing the window hides it to the tray instead, while the tray is on or a chat's agent is still working (Breeze
// then quits once the last one is done). Returns true when it hid.
let hiddenForChats = false;
function hideToTray(e: Electron.Event): boolean {
  if (quitting || !win) return false;
  const chats = chatsWorking();
  if (chats) { hiddenForChats = true; syncTray(); refreshTray(); }
  if (!tray) return false;
  e.preventDefault();
  win.hide();
  if (chats) {
    try { if (Notification.isSupported()) new Notification({ title: 'Breeze is finishing your chat', body: 'The agent keeps working from the tray, and Breeze closes when it’s done.', icon: APP_ICON }).show(); } catch { /* fine */ }
  } else if (!loadState().trayToldOnce) {
    saveState({ trayToldOnce: true });
    try { if (Notification.isSupported()) new Notification({ title: 'Breeze is still running', body: 'Your agentic tasks keep going from the tray. Quit from the tray icon.', icon: APP_ICON }).show(); } catch { /* fine */ }
  }
  return true;
}
handle('agent:setTray', (_e, on, startWithSystem) => {
  setTray(on === true);
  // Start with Windows/macOS: hidden, straight to the tray.
  if (typeof startWithSystem === 'boolean' && (isWin || process.platform === 'darwin')) {
    try { app.setLoginItemSettings({ openAtLogin: startWithSystem && on === true, args: ['--breeze-tray'] }); } catch (e) { logError('login item')(e); }
  }
  return { tray: !!tray, startWithSystem: (isWin || process.platform === 'darwin') ? app.getLoginItemSettings({ args: ['--breeze-tray'] }).openAtLogin : false };
});
// While a write_file call is still arriving, a file that doesn't exist yet opens in the editor and its text types
// in as the model writes it ('draft' events). Only new files: rewriting a whole file would flicker.
const DRAFT_MS = 80;
function draftWrites(ctx: LlmCtx, calls: brain.ToolCall[]): void {
  for (const call of calls) {
    if (call?.function?.name !== 'write_file') continue;
    const rel = brain.partialString(call.function.arguments, 'path');
    const content = rel?.done && brain.partialString(call.function.arguments, 'content');
    if (!content) continue;
    let d = ctx.drafts.get(rel.text);
    if (!d) ctx.drafts.set(rel.text, d = { out: draftTarget(ctx, rel.text), at: 0, sent: null });
    if (!content.done && Date.now() - d.at < DRAFT_MS) continue;
    d.at = Date.now();
    const { text } = content;
    d.out.then((out: string | null) => {
      if (!out || text === d.sent) return;
      d.sent = text;
      emit(ctx.runId, { t: 'draft', path: out, text });
    });
  }
}
// Where a draft shows, or null: a path the agent can't write, a file that exists, or a teammate's file.
async function draftTarget(ctx: LlmCtx, rel: string): Promise<string | null> {
  try {
    const abs = agentPath(ctx, rel);
    if (fs.existsSync(abs)) return null;
    if (ctx.team && await ctx.team.coordinator.foreignOwner(ctx.team.agentId, relTo(ctx.base, abs))) return null;
    return relOut(abs, ctx.runId);
  } catch { return null; }
}
// A command the local agent runs: both streams as they come (the end kept), what the agent has seen of them, and
// how it ended (code stays undefined while it runs).
interface AgentJob { id: string; command: string; child: ChildProcess; out: string; total: number; read: number; code?: number | null; error?: string; done: Promise<void> }
const pause = (ms: number) => new Promise<void>(res => setTimeout(res, ms));
function startJob(ctx: LlmCtx, command: string): AgentJob {
  const shellId = `sh_${++shellSeq}`;
  shellEvent(ctx.runId, shellId, command);
  const child = spawn(command, { cwd: ctx.base, shell: true, windowsHide: true, env: ctx.full ? process.env : cleanEnv(process.env) });
  const job: AgentJob = { id: shellId, command, child, out: '', total: 0, read: 0, done: Promise.resolve() };
  const add = (d: Buffer | string) => { const t = String(d); job.total += t.length; job.out = (job.out + t).slice(-COMMAND_OUT_MAX * 2); };
  child.stdout?.on('data', add);
  child.stderr?.on('data', add);
  job.done = new Promise<void>(resolve => {
    const end = (code: number | null) => { if (job.code !== undefined) return; job.code = code; shellEvent(ctx.runId, shellId); resolve(); };
    child.on('error', err => { job.error = err.message; end(null); });
    child.on('close', code => end(code));
  });
  return job;
}
const jobStatus = (job: AgentJob) => (job.error ? `Couldn't start it: ${job.error}` : job.code === null ? 'It was stopped.' : `Exit code ${job.code}.`);
// What the job printed since the agent last looked, the end kept when it is more than fits.
function jobOutput(ctx: LlmCtx, job: AgentJob): string {
  const kept = job.total - job.out.length; // characters that no longer fit in job.out
  let text = job.out.slice(Math.max(0, job.read - kept));
  job.read = job.total;
  if (text.length > COMMAND_OUT_MAX) text = `…${text.slice(-COMMAND_OUT_MAX)}`;
  commandOutput(ctx.runId, text); // a picture it made, test results
  return text;
}
// What a tool hands back: text, or text and a picture for the model to look at (wireMessages sends it).
type ToolOut = string | { text: string; images: brain.Picture[] };
const PICTURE_MAX = 5 * 1024 * 1024; // the largest picture most providers take
// A png, jpg, gif or webp file as a picture for the model, or why it can't be one. svg is text: read_file reads it.
async function pictureOf(abs: string, label: string): Promise<brain.Picture | string> {
  if (!IMAGE_EXT.test(abs) || /\.svg$/i.test(abs)) return 'Not a picture.';
  const st = await fsp.stat(abs);
  if (st.size > PICTURE_MAX) return 'It is a picture larger than 5 MB, too big to look at.';
  return { data: (await fsp.readFile(abs)).toString('base64'), mime: imageMime(abs), label };
}
// web_fetch: a page's text a part at a time. Breeze says who it is; a site that turns that away isn't for it.
const WEB_PART = 10000; // characters of a page per call
const webAgent = () => `BreezeCode/${app.getVersion()} (+https://breezecode.site)`;
const webSignal = (ctx: LlmCtx) => AbortSignal.any([AbortSignal.timeout(20000), ...(ctx.signal ? [ctx.signal] : [])]);
// web_search goes to the Brave Search API with the user's own key (secret braveKey, Settings → Agents → API keys).
const BRAVE_SEARCH = 'https://api.search.brave.com/res/v1/web/search';
async function braveSearch(key: string, query: string, signal: AbortSignal, count = 8): Promise<Loose> {
  const r = await fetch(`${BRAVE_SEARCH}?${new URLSearchParams({ q: query, count: String(count) })}`, { headers: { Accept: 'application/json', 'X-Subscription-Token': key }, signal });
  const j: Loose = await r.json().catch(() => ({}));
  if (r.ok) return j;
  if (r.status === 401 || r.status === 403 || r.status === 422) throw new Error('Brave rejected the search key. Check it at api-dashboard.search.brave.com.');
  if (r.status === 429) throw new Error('Brave’s search limit is used up for now. Wait a moment, or check the plan at api-dashboard.search.brave.com.');
  throw new Error(String(j?.error?.detail || j?.message || `Brave Search answered with status ${r.status}`));
}
handle('web:searchKey', () => !!getSecret('braveKey'));
// Saving checks the key with one search, so a typo fails here and not in the middle of a run. Empty forgets it.
handle('web:setSearchKey', async (_e, key) => {
  const k = String(key ?? '').trim();
  if (!k) { setSecret('braveKey', null); return false; }
  await braveSearch(k, 'Breeze Code', AbortSignal.timeout(8000), 1);
  setSecret('braveKey', k);
  return true;
});
async function bodyText(r: Response, max: number): Promise<string> {
  const chunks: Buffer[] = [];
  let n = 0;
  if (r.body) for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) { chunks.push(Buffer.from(c)); n += c.length; if (n >= max) break; }
  return Buffer.concat(chunks).toString('utf8');
}
const LLM_TOOL_FNS: Record<string, (ctx: LlmCtx, a: Loose) => Promise<ToolOut>> = {
  ask_user: (ctx, a) => askUser(ctx.runId, a, ctx.signal),
  propose_plan: (ctx, a) => askUser(ctx.runId, a, ctx.signal, true),
  update_steps: async (ctx, a) => { emitTodos(ctx.runId, a.steps); return 'The steps are on screen.'; },
  // agentPath keeps the file tools' rules (inside the project, no .env or .git) before showImage checks it again.
  // The model sees the screenshot too, when it can take pictures (wireMessages), so it can check its own work.
  capture_preview: (ctx, a) => capturePreview(ctx.runId, a, ctx.signal).then(shot => ({ text: `${shot.text} It is attached below, so you can check it.`, images: [{ data: shot.png.toString('base64'), mime: 'image/png', label: `The screenshot of ${a.page || 'index.html'}:` }] })),
  check_artifact: (ctx, a) => checkArtifact(ctx.runId, a, ctx.signal).then(r => ({ text: r.text, images: r.shots.map(x => ({ data: x.png.toString('base64'), mime: 'image/png', label: `${x.label}:` })) })),
  async web_fetch(ctx, a) {
    let url: URL;
    try { url = new URL(String(a.url ?? '').trim()); } catch { throw new Error('url is not a web address. Give the whole address, starting with https://'); }
    if (!/^https?:$/.test(url.protocol)) throw new Error('Only http and https addresses can be fetched.');
    if (!await mayRun(ctx, url.href, 'web')) return 'The user chose not to open this address. Don\'t try it again: carry on without it.';
    emit(ctx.runId, { t: 'tool', kind: 'read', label: `Read ${url.host}${url.pathname === '/' ? '' : url.pathname}` });
    const r = await fetch(url, { headers: { 'User-Agent': webAgent(), Accept: 'text/html,text/plain,application/json;q=0.9,*/*;q=0.5' }, signal: webSignal(ctx) });
    const type = r.headers.get('content-type') || '';
    if (type && !/text|json|xml|javascript/i.test(type)) return `${r.url} is ${type.split(';')[0]}, not text, so it can't be read.`;
    const raw = await bodyText(r, 2 * 1024 * 1024);
    const { title, text } = /html/i.test(type) || /^\s*<(!doctype|html)/i.test(raw) ? brain.htmlText(raw) : { title: '', text: raw };
    const start = Math.max(0, Math.floor(Number(a.start) || 0));
    const more = start + WEB_PART < text.length ? `\n(more: web_fetch with start=${start + WEB_PART}; the page has ${text.length} characters)` : '';
    return `${r.url} (status ${r.status})${title ? `\n${title}` : ''}\n\n${text.slice(start, start + WEB_PART) || '(no text)'}${more}`;
  },
  show_image: (ctx, a) => { agentPath(ctx, a.path); return Promise.resolve(showImage(ctx.runId, a.path, a.caption)); },
  second_brain_search: (ctx, a) => brainSearchTool(ctx.runId, ctx.base, a),
  second_brain_remember: (ctx, a) => Promise.resolve(brainRememberTool(ctx.runId, ctx.base, a, runs.get(ctx.runId)?.agent ?? 'local')),
  async list_files(ctx, a) {
    const dir = agentReadPath(ctx, a.path || '.');
    emit(ctx.runId, { t: 'tool', kind: 'read', label: `${a.pattern ? `Found ${a.pattern} in` : 'Listed'} ${a.path && a.path !== '.' ? a.path : 'the project'}` });
    // A pattern finds files by name at any depth; a bare name ("vite.config.js") matches it in any folder.
    if (a.pattern) {
      const p = String(a.pattern);
      const match = brain.pathFilter(/[*?{/\\]/.test(p) ? p : `**/${p}`);
      const inside = !relTo(ctx.base, dir).startsWith('..') && !path.isAbsolute(relTo(ctx.base, dir));
      const found = (await projectFiles(dir)).map(r => (inside ? relTo(ctx.base, path.join(dir, r)) : r))
        .filter(r => match(r) && (ctx.full || !blockedRel(r)));
      if (!found.length) return `No files match ${p}.`;
      return found.slice(0, LIST_MAX).join('\n') + (found.length > LIST_MAX ? `\n… ${found.length - LIST_MAX} more; use a narrower pattern` : '');
    }
    const out: string[] = [];
    const walk = async (d: string, indent: string, level: number): Promise<void> => {
      let entries: fs.Dirent[];
      try { entries = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
      entries.sort((x, y) => Number(y.isDirectory()) - Number(x.isDirectory()) || x.name.localeCompare(y.name));
      for (const e of entries) {
        if (out.length >= LIST_MAX) return;
        if (e.isDirectory() && IGNORED_DIRS.has(e.name)) continue;
        out.push(`${indent}${e.name}${e.isDirectory() ? '/' : ''}`);
        if (e.isDirectory() && level < 1) await walk(path.join(d, e.name), `${indent}  `, level + 1);
      }
    };
    await walk(dir, '', 0);
    if (!out.length) return 'Empty folder.';
    return out.join('\n') + (out.length >= LIST_MAX ? '\n… more entries; list a subfolder' : '');
  },
  async web_search(ctx, a) {
    const query = String(a.query ?? '').trim();
    if (!query) throw new Error('query is empty.');
    const key = getSecret('braveKey');
    if (!key) throw new Error('Web search needs a Brave Search key, in Settings → Agents → API keys.');
    if (!await mayRun(ctx, `Search the web for: ${query}`, 'web')) return 'The user chose not to search the web for this. Don\'t try it again: carry on without it.';
    emit(ctx.runId, { t: 'tool', kind: 'search', label: `Searched the web for ${query}` });
    return brain.searchList(await braveSearch(key, query, webSignal(ctx)));
  },
  async read_file(ctx, a) {
    const abs = agentReadPath(ctx, a.path);
    await fsp.stat(abs); // a missing file comes back as an error the model can read
    const rel = relTo(ctx.base, abs);
    const range = a.start_line > 1 || a.end_line ? ` (lines ${a.start_line || 1}–${a.end_line || ''})` : '';
    emit(ctx.runId, { t: 'tool', kind: 'read', label: `Read ${rel}${range}` });
    if (IMAGE_EXT.test(abs) && !/\.svg$/i.test(abs)) {
      const pic = await pictureOf(abs, `The picture ${rel}:`);
      return typeof pic === 'string' ? `${rel}: ${pic}` : { text: `${rel} is a picture (${Math.ceil(Buffer.byteLength(pic.data, 'base64') / 1024)} KB). It is attached below.`, images: [pic] };
    }
    const text = await readSearchable(abs);
    if (text == null) return 'Not a readable text file (binary, or larger than 1 MB).';
    return brain.readRange(text, rel, a.start_line, a.end_line);
  },
  async search_files(ctx, a) {
    const find = brain.lineMatcher(a.query, { regex: !!a.regex, caseSensitive: !!a.case_sensitive });
    const inPath = brain.pathFilter(a.path);
    const where = a.path && a.path !== '.' ? ` in ${a.path}` : '';
    emit(ctx.runId, { t: 'tool', kind: 'search', label: `Searched for ${a.query}${where}` });
    const skip = (rel: string) => !inPath(rel) || (!ctx.full && !!blockedRel(rel));
    const hits = await agentSearch(String(a.query ?? ''), !!a.case_sensitive, !!a.regex, find, ctx.base, skip);
    const lines = new Map<string, string[]>(); // the files whose hits get lines around them
    if (Number(a.context) > 0) {
      for (const p of new Set(hits.slice(0, 40).map(h => h.path))) {
        const text = await readSearchable(path.join(ctx.base, p));
        if (text != null) lines.set(p, text.split(/\r?\n/));
      }
    }
    return brain.formatHits(hits, 40, a, p => lines.get(p));
  },
  // The shell's output, both streams as they came. The whole process tree stops at the time limit (2 minutes, or
  // timeout_minutes up to 10) or when the run is stopped. With background set it keeps running, read through
  // command_output, until it ends, the agent stops it, or the run is over.
  async run_command(ctx, a) {
    const command = String(a.command ?? '').trim();
    if (!command) throw new Error('command is empty.');
    if (!await mayRun(ctx, command)) {
      emit(ctx.runId, { t: 'tool', kind: 'note', label: `Didn’t run $ ${command}` });
      return 'The user chose not to run this command. Don\'t run it again: carry on without it, or say in your final message what you needed it for.';
    }
    emit(ctx.runId, { t: 'tool', kind: 'run', label: `$ ${command}` });
    const job = startJob(ctx, command);
    if (a.background === true) {
      ctx.jobs.set(job.id, job);
      await Promise.race([job.done, pause(3000)]); // its first lines, or how it failed
      const first = jobOutput(ctx, job).trim() || '(no output yet)';
      return job.code === undefined
        ? `Started ${job.id} in the background. It stops when you finish your answer. Read more with command_output.\n${first}`
        : `${job.id} ended at once: ${jobStatus(job)}\n${first}`;
    }
    const minutes = Math.min(10, Math.max(1, Math.round(Number(a.timeout_minutes) || COMMAND_MS / 60000)));
    let timedOut = false;
    const stop = () => killTree(job.child);
    const timer = setTimeout(() => { timedOut = true; stop(); }, minutes * 60000);
    ctx.signal?.addEventListener('abort', stop, { once: true });
    await job.done;
    clearTimeout(timer);
    ctx.signal?.removeEventListener('abort', stop);
    const body = jobOutput(ctx, job);
    return `${timedOut ? `Stopped after ${minutes} minute${minutes > 1 ? 's' : ''}.` : jobStatus(job)}\n${body.trim() || '(no output)'}`;
  },
  // A background command's output since the agent last looked: at once, or after waiting up to wait_seconds for more.
  async command_output(ctx, a) {
    const job = ctx.jobs.get(String(a.id ?? ''));
    if (!job) throw new Error(`There is no background command ${a.id}. The id comes from run_command with background set.`);
    emit(ctx.runId, { t: 'tool', kind: 'read', label: `${a.stop ? 'Stopped' : 'Checked'} $ ${job.command}` });
    if (a.stop === true && job.code === undefined) {
      killTree(job.child);
      await Promise.race([job.done, pause(5000)]);
    } else {
      const until = Date.now() + Math.min(60, Math.max(0, Number(a.wait_seconds) || 0)) * 1000;
      while (job.code === undefined && job.total === job.read && Date.now() < until && !ctx.signal?.aborted) await pause(250);
    }
    const body = jobOutput(ctx, job).trim() || '(nothing new)';
    return `${job.code === undefined ? `${job.id} is still running.` : `${job.id} ${a.stop ? 'was stopped' : 'has ended'}: ${jobStatus(job)}`}\n${body}`;
  },
  async edit_file(ctx, a) {
    const abs = agentPath(ctx, a.path);
    const rel = relTo(ctx.base, abs);
    await checkTeamWrite(ctx, rel);
    const before = await fsp.readFile(abs, 'utf8');
    const { text, line, count } = brain.applyEdit(before, a.old_text, a.new_text, a.replace_all === true);
    // The editor switches to the file first, showing it as it is now, so the change then types out in front of the user.
    emit(ctx.runId, { t: 'opening', path: relOut(abs, ctx.runId), text: before });
    await fsp.writeFile(abs, text, 'utf8');
    ctx.touched.add(rel);
    emit(ctx.runId, { t: 'tool', kind: 'edit', label: `Edited ${rel}` });
    emit(ctx.runId, { t: 'file', path: relOut(abs, ctx.runId) });
    return count > 1 ? `Edited ${rel}: ${count} places, the first at line ${line}.` : `Edited ${rel} at line ${line}.`;
  },
  async write_file(ctx, a) {
    const abs = agentPath(ctx, a.path);
    await checkTeamWrite(ctx, relTo(ctx.base, abs));
    const content = String(a.content ?? '');
    const created = !fs.existsSync(abs);
    // Rewriting a file: the editor shows it as it was first, then the new text types over it (a new file's tab
    // opens empty from its draft).
    if (!created) {
      const before = await fsp.readFile(abs, 'utf8').catch(() => null);
      if (before != null) emit(ctx.runId, { t: 'opening', path: relOut(abs, ctx.runId), text: before });
    }
    await fsp.mkdir(path.dirname(abs), { recursive: true });
    await fsp.writeFile(abs, content, 'utf8');
    ctx.touched.add(relTo(ctx.base, abs));
    emit(ctx.runId, { t: 'tool', kind: 'edit', label: `Wrote ${relTo(ctx.base, abs)}` });
    emit(ctx.runId, { t: 'file', path: relOut(abs, ctx.runId), created });
    return `Saved ${relTo(ctx.base, abs)} (${content.split('\n').length} lines).`;
  },
  // Files only: a folder may hold a teammate's files. The Recycle Bin keeps it, so the user can undo it.
  async delete_file(ctx, a) {
    const abs = agentPath(ctx, a.path);
    const rel = relTo(ctx.base, abs);
    if (!rel) throw new Error('That is the project folder itself.');
    // A folder goes only once it is empty, so one call never bins a whole tree.
    if ((await fsp.stat(abs)).isDirectory() && (await fsp.readdir(abs)).length) throw new Error(`${rel} is a folder with files in it. Delete the files one at a time, then the empty folder.`);
    await checkTeamWrite(ctx, rel);
    await shell.trashItem(abs);
    ctx.touched.add(rel);
    emit(ctx.runId, { t: 'tool', kind: 'edit', label: `Deleted ${rel}` });
    emit(ctx.runId, { t: 'file', path: relOut(abs, ctx.runId) });
    return `Deleted ${rel} (it is in the Recycle Bin).`;
  },
  async move_file(ctx, a) {
    const from = agentPath(ctx, a.path), to = agentPath(ctx, a.new_path);
    const fromRel = relTo(ctx.base, from), toRel = relTo(ctx.base, to);
    if (!fromRel || !toRel) throw new Error('The project folder itself can’t be moved.');
    await fsp.stat(from);
    // Only a change of case may land on a name that exists (Windows sees it as the same file).
    if (from.toLowerCase() !== to.toLowerCase() && fs.existsSync(to)) throw new Error(`${toRel} already exists. Pick another name, or delete it first.`);
    await checkTeamWrite(ctx, fromRel);
    await checkTeamWrite(ctx, toRel);
    await fsp.mkdir(path.dirname(to), { recursive: true });
    await fsp.rename(from, to);
    ctx.touched.add(fromRel).add(toRel);
    emit(ctx.runId, { t: 'tool', kind: 'edit', label: `Moved ${fromRel} to ${toRel}` });
    emit(ctx.runId, { t: 'file', path: relOut(from, ctx.runId) });
    emit(ctx.runId, { t: 'file', path: relOut(to, ctx.runId) });
    return `Moved ${fromRel} to ${toRel}.`;
  },
};
async function llmTool(ctx: LlmCtx, call: brain.ToolCall): Promise<ToolOut> {
  const name = call.function?.name ?? '';
  const fn = LLM_TOOL_FNS[name];
  if (!fn) throw new Error(`There is no tool called ${name}. Use one of: ${ctx.toolNames.join(', ')}.`);
  // Ask and Plan mode keep run_command: mayRun lets only git commands that read through without the user's OK.
  if (WRITE_TOOLS.has(name) && name !== 'run_command' && ctx.mode !== 'build') throw new Error('This is read-only mode, so files can’t be changed. Describe the change instead.');
  let args: Loose;
  try { args = JSON.parse(call.function!.arguments || '{}'); } catch { throw new Error('The arguments were not valid JSON. Call the tool again with a JSON object.'); }
  if (WRITE_TOOLS.has(name)) ctx.seen.clear(); // files changed, so reading them again is fair
  else {
    const key = brain.callKey(name, args);
    if (ctx.seen.has(key) && ctx.turn - ctx.seen.get(key)! <= 2) return 'You just made this exact call and its result is above. Use it, or try something different.';
    ctx.seen.set(key, ctx.turn);
  }
  return fn(ctx, args);
}
// Runs a reply's tool calls in order. Reads and searches next to each other run together; a change runs alone,
// after the calls before it and before the ones after it (a later call may read what it wrote).
async function runToolCalls(ctx: LlmCtx, calls: brain.ToolCall[]): Promise<brain.ChatMessage[]> {
  const reply = async (call: brain.ToolCall): Promise<brain.ChatMessage> => {
    let out: ToolOut;
    try { out = await llmTool(ctx, call); } catch (err) { out = `Error: ${(err as Error).message}`; }
    return typeof out === 'string' ? { role: 'tool', tool_call_id: call.id, content: out } : { role: 'tool', tool_call_id: call.id, content: out.text, images: out.images };
  };
  const out: brain.ChatMessage[] = [];
  for (let i = 0; i < calls.length;) {
    let j = i;
    while (j < calls.length && !WRITE_TOOLS.has(calls[j].function?.name ?? '')) j++;
    if (j === i) j++;
    out.push(...await Promise.all(calls.slice(i, j).map(reply)));
    i = j;
  }
  return out;
}
const LLM_MODE_NOTE: Record<string, string> = {
  // Every chat runs in build mode now, so this doesn't presume a change: a question or an artifact needs none.
  build: 'Build mode: you can change files and run commands. For a change, use edit_file (write_file only for new files) and run_command to build or test it, then say what you changed.',
  plan: 'Plan mode: files can’t change; run_command runs git commands that only read, anything else waits for the user’s OK. Look at the code you need, then reply with a short numbered plan of the changes.',
  ask: 'Ask mode: files can’t change; run_command runs git commands that only read, anything else waits for the user’s OK. Answer the question directly.',
};
// Claude Code-style prompt (agentbrain.systemPrompt) plus the CLAUDE.md / AGENTS.md files the user wrote for Claude and Codex.
// Reliability rules adapted from the Gravitas skill (MIT, github.com/udaysharmadev/Gravitas).
function llmSystemPrompt(base: string, budget: number): { prompt: string; imported: string[] } {
  // The user's files get at most a third of the context, so a small local model still has room to work.
  const instructions = brain.readInstructions(base, skillDirs(), Math.min(12000, Math.floor(budget * 3.5 / 3)));
  const prompt = brain.systemPrompt({
    project: path.basename(base), base, platform: `${process.platform} (${os.type()} ${os.release()})`,
    shell: process.platform === 'win32' ? 'cmd.exe' : '/bin/sh', date: new Date().toISOString().slice(0, 10), instructions,
  });
  return { prompt, imported: instructions.map(i => i.label.split(' (')[0]) };
}
async function llmPost(cfg: LlmConfig, body: Loose, signal: AbortSignal | undefined): Promise<Loose> {
  const r = await fetch(`${cfg.url}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...llmHeaders(cfg.key), ...extraHeaders(cfg.provider) },
    body: JSON.stringify(body),
    signal,
  });
  const j: Loose = await r.json().catch(() => ({}));
  if (!r.ok) throw friendlyError(cfg.provider, r.status, j);
  return j;
}
// One reply as it is written. `onDelta(text, thinking)` hears the text so far, and whether the model has been
// thinking in a separate field (Ollama, LM Studio and llama.cpp send it as reasoning or reasoning_content).
// Returns the same shape as a reply that wasn't streamed.
async function llmStream(cfg: LlmConfig, body: Loose, signal: AbortSignal | undefined, onDelta?: (text: string, thinking: boolean, calls: brain.ToolCall[]) => void): Promise<Loose> {
  const r = await fetch(`${cfg.url}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...llmHeaders(cfg.key), ...extraHeaders(cfg.provider) },
    body: JSON.stringify({ ...body, stream: true, stream_options: { include_usage: true } }),
    signal,
  });
  if (!r.ok) {
    const j: Loose = await r.json().catch(() => ({}));
    throw friendlyError(cfg.provider, r.status, j);
  }
  if (!/event-stream/i.test(r.headers.get('content-type') || '')) return r.json(); // it answered in one piece
  const decoder = new TextDecoder();
  const reader = brain.replyReader(onDelta, () => `call_${crypto.randomUUID().slice(0, 8)}`);
  for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) reader.push(decoder.decode(chunk, { stream: true }));
  return reader.end();
}
// Replies stream when the server can; one that can't (or can't with tools) gets the whole reply at once.
// Some local models can't call tools at all; they still answer, just without looking at files.
async function llmRequest(ctx: Partial<LlmCtx> & { cfg: LlmConfig }, body: Loose, signal?: AbortSignal, onDelta?: (text: string, thinking: boolean, calls: brain.ToolCall[]) => void): Promise<Loose> {
  const post = async (b: Loose): Promise<Loose> => {
    if (ctx.noStream) return llmPost(ctx.cfg, b, signal);
    try {
      return await llmStream(ctx.cfg, b, signal, onDelta);
    } catch (err) {
      // A tool refusal is handled below; a key, quota or credit problem would only fail again.
      if (signal?.aborted || accountError(err) || /tool|image|vision/i.test((err as Error).message)) throw err;
      ctx.noStream = true;
      return llmPost(ctx.cfg, b, signal);
    }
  };
  if (ctx.noTools || !body.tools) return post({ ...body, tools: undefined });
  try {
    return await post(body);
  } catch (err) {
    if (accountError(err) || !/tool/i.test((err as Error).message)) throw err;
    ctx.noTools = true;
    if (ctx.runId !== undefined) emit(ctx.runId, { t: 'note', text: `${ctx.cfg.model} can't use tools, so it answers without looking at your files.` });
    return post({ ...body, tools: undefined });
  }
}
// A reply that is only a tool call written as text ({"name": "read_file", "arguments": {...}}), possibly fenced,
// becomes real tool calls. Anything else (prose, other JSON, unknown tool names) is left alone.
function textToolCalls(text: unknown, toolNames: string[]): brain.ToolCall[] | null {
  const body = String(text ?? '').trim().replace(/^```[\w-]*\s*\n?/, '').replace(/\n?```$/, '').trim();
  if (!/^[[{]/.test(body)) return null;
  let parsed: Loose;
  try { parsed = JSON.parse(body); } catch { return null; }
  const list = Array.isArray(parsed) ? parsed : [parsed];
  const calls: brain.ToolCall[] = [];
  for (const c of list) {
    const fn = c?.function ?? c;
    const args = fn?.arguments ?? fn?.parameters ?? {};
    if (typeof fn?.name !== 'string' || !toolNames.includes(fn.name) || args === null || typeof args === 'number') return null;
    calls.push({ id: `call_${crypto.randomUUID().slice(0, 8)}`, type: 'function', function: { name: fn.name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } });
  }
  return calls.length ? calls : null;
}
const LLM_MAX_TURNS = 24;
const LLM_REPLY_RESERVE = 1500; // tokens left free for the model's own reply
// The provider's context window (see contextWindow); `llmContext` in the saved state overrides a local server's guess.
function llmBudget(cfg: LlmConfig): number {
  const window = contextWindow(cfg.provider, { url: cfg.url, model: cfg.model, contexts: cfg.contexts, override: Number(loadState().llmContext) || undefined });
  return Math.max(1500, window - LLM_REPLY_RESERVE - brain.tokensOf(JSON.stringify(LLM_TOOLS)));
}
// Reasoning models (Qwen 3, DeepSeek R1…) put their thinking in <think> tags: it is neither shown nor kept.
const withoutThinking = (s: unknown) => String(s ?? '').replace(/<think>[\s\S]*?(?:<\/think>|$)/g, '').trim();
async function executeLlmTurns(ctx: LlmCtx, run: Run, ask: (tools: boolean) => Promise<brain.ToolCall[] | null | void>, messages: brain.ChatMessage[]): Promise<void> {
  for (let n = 0; n < LLM_MAX_TURNS && !run.stopped; n++) {
    ctx.turn = n;
    const calls = await ask(true);
    if (!calls) break;
    messages.push(...await runToolCalls(ctx, calls));
    if (n === LLM_MAX_TURNS - 1 && !run.stopped) {
      emit(ctx.runId, { t: 'note', text: `${ctx.cfg.model} used ${LLM_MAX_TURNS} steps, so Breeze asked it to answer with what it found.` });
      messages.push({ role: 'user', content: 'You have used many steps. Stop using tools and answer now with what you found.' });
      await ask(false);
    }
  }
}

async function runLocal(runId: number, run: Run, { mode, prompt, session, base }: RunParams, provider: LlmProviderId): Promise<void> {
  let cfg = await llmConfig(provider, false);
  if (!cfg?.model) {
    throw new Error(provider === 'local' ? 'Connect a local LLM server first (Settings → Run Setup Again).'
      : `Connect ${LLM_PROVIDERS[provider].name} first (Settings → Run Setup Again).`);
  }
  // An Agent board box's own model, when the server has it.
  if (run.pick?.model && cfg.models?.includes(run.pick.model)) cfg = { ...cfg, model: run.pick.model };
  await llmReachable(cfg);
  emit(runId, { t: 'model', agent: provider, model: cfg.model! }); // a model the provider dropped was moved just now
  const sid = session && loadLlmSession(session, base) ? session : crypto.randomUUID();
  const fresh = !llmSessions.has(sid);
  const budget = llmBudget(cfg);
  // Settings → Agents → Instructions come with a chat's first message only (teams.ts): they go in the system prompt,
  // which compactHistory never trims, and the message keeps its attachment lines at the top (attachedPaths).
  const own = fresh ? /^<user-instructions>\n[\s\S]*?\n<\/user-instructions>\n\n/.exec(prompt)?.[0] ?? '' : '';
  prompt = prompt.slice(own.length);
  const messages: brain.ChatMessage[] = llmSessions.get(sid) || (() => {
    const { prompt: system, imported } = llmSystemPrompt(base, budget);
    if (imported.length) emit(runId, { t: 'note', text: `Following your instructions from ${imported.join(', ')}` });
    return [{ role: 'system', content: own ? `${system}\n\n${own.trim()}` : system }];
  })();
  llmSessions.set(sid, messages);
  emit(runId, { t: 'session', id: sid, model: cfg.model });
  const files = await projectFiles(base);
  const map = fresh ? `Project map:\n${brain.projectMap(files, Math.min(2400, Math.floor(budget * 0.8)))}\n\n` : '';
  // Pictures the user attached go with their message; the attachment line keeps the path for read_file later.
  const pictures: brain.Picture[] = [];
  for (const p of brain.attachedPaths(prompt).map(q => path.resolve(base, q))) {
    const pic = IMAGE_EXT.test(p) ? await pictureOf(p, `The attached picture ${path.basename(p)}:`).catch(() => null) : null;
    if (pic && typeof pic !== 'string') pictures.push(pic);
  }
  messages.push({ role: 'user', content: `${map}${prompt}\n\n(${LLM_MODE_NOTE[mode] ?? LLM_MODE_NOTE.ask})`, ...(pictures.length ? { images: pictures } : {}) });
  const idle = new Set(brain.idleTools(mode, files, secondBrain.count(base) > 0, !!getSecret('braveKey')));
  const tools = LLM_TOOLS.filter(t => (mode === 'build' || !WRITE_TOOLS.has(t.function.name) || t.function.name === 'run_command') && !idle.has(t.function.name));
  run.abort = new AbortController();
  const full = mode === 'build' && fullAccess();
  const ctx: LlmCtx = { runId, base, cfg, mode, full, signal: run.abort.signal, team: run.team, noTools: false, noStream: false, allowAll: false, seen: new Map(), touched: new Set(), drafts: new Map(), jobs: new Map(), attached: messages.filter(m => m.role === 'user').flatMap(m => brain.attachedPaths(m.content).map(p => path.resolve(base, p))), turn: 0, toolNames: tools.map(t => t.function.name) };
  const started = Date.now();
  let tokens = 0, lastText = '';
  // One request; only the assistant's text and tool calls are kept (servers add extra fields), and its thinking where
  // the provider needs it back.
  const ask = async (withTools: boolean) => {
    const fitted = brain.compactHistory(messages, budget);
    // Replies dropped to fit go to the folder's second brain, so what they said isn't lost.
    if (fitted.length < messages.length) brainFacts(base, droppedReplies(messages, fitted), provider, chatsOf(runId));
    const body: Loose = { model: cfg.model, messages: brain.wireMessages(brain.reasoningFor(fitted, keepsReasoning(provider)), !ctx.noImages), ...agentBody(provider), stream: false, ...effortBody(provider, effortArg(run.pick?.effort ?? loadState().geminiEffort)) };
    // command_output joins the tools once something runs in the background.
    if (withTools) body.tools = ctx.jobs.size ? tools : tools.filter(t => t.function.name !== 'command_output');
    // The text shows as it is written. Thinking isn't shown, only how long it took.
    const sent = Date.now();
    let shown = '', shownAt = 0, thought = false, noted = false;
    const noteThought = () => {
      if (noted || !thought) return;
      noted = true;
      const s = Math.round((Date.now() - sent) / 1000);
      if (s >= 2) emit(runId, { t: 'note', text: `Thought for ${s}s` });
    };
    ctx.drafts.clear(); // a file written last step exists now, so it isn't a draft any more
    const onDelta = (raw: string, thinking: boolean, calls: brain.ToolCall[]) => {
      if (calls?.length) draftWrites(ctx, calls);
      thought ||= thinking || raw.includes('<think>');
      const visible = withoutThinking(raw);
      if (!visible) return;
      noteThought();
      if (withTools && /^(?:```[\w-]*\s*)?[[{]/.test(visible)) return; // maybe a tool call written as text: run, not shown
      if (visible === shown || Date.now() - shownAt < STREAM_MS) return;
      shown = visible;
      shownAt = Date.now();
      emit(runId, { t: 'text', text: visible });
    };
    let j: Loose;
    try {
      j = await llmRequest(ctx, body, run.abort!.signal, onDelta);
    } catch (err) {
      // A model that can't take pictures says so in its error: send the words without them, from now on.
      if (ctx.noImages || !brain.hasPictures(fitted) || accountError(err) || !/image|vision|multimodal|modalit/i.test((err as Error).message)) throw err;
      ctx.noImages = true;
      emit(runId, { t: 'note', text: `${cfg.model} can't take pictures, so Breeze leaves them out.` });
      j = await llmRequest(ctx, { ...body, messages: brain.wireMessages(fitted, false) }, run.abort!.signal, onDelta);
    }
    tokens += j.usage?.total_tokens || 0;
    const msg = j.choices?.[0]?.message;
    if (!msg) throw new Error('The model returned no answer');
    thought ||= String(msg.content ?? '').includes('<think>');
    noteThought();
    let text = withoutThinking(msg.content);
    let calls = msg.tool_calls?.length ? msg.tool_calls : null;
    // Small models often print the call as JSON text instead of using the tool API: run it rather than show it.
    if (!calls && withTools) {
      calls = textToolCalls(text, ctx.toolNames);
      if (calls) text = '';
    }
    messages.push({ role: 'assistant', content: text, ...(keepsReasoning(provider) ? { reasoning_content: msg.reasoning_content ?? '' } : {}), ...(calls ? { tool_calls: calls } : {}) });
    if (text) { lastText = text; emit(runId, { t: 'text', text }); }
    return calls;
  };
  try {
    await executeLlmTurns(ctx, run, ask, messages);
  } catch (err) {
    if (!run.stopped) throw err; // stopping aborts the request
  } finally {
    for (const job of ctx.jobs.values()) if (job.code === undefined) killTree(job.child); // background commands end with the run
    // Later turns keep the conversation, not this turn's raw tool output.
    messages.splice(0, messages.length, ...brain.settle(messages));
    saveLlmSession(sid, base, messages).catch(logError('llm session'));
  }
  runs.delete(runId);
  if (run.stopped) { emit(runId, { t: 'done', ok: false, stopped: true }); return; }
  if (mode === 'plan' && lastText) emit(runId, { t: 'plan', text: lastText });
  emit(runId, { t: 'done', ok: true, ms: Date.now() - started, tokens });
}

/* ================= Git ================= */
// Git runs from its full path: the usual install folders first, then wherever PATH finds it.
let gitPath: string | null = null;
async function gitBin() {
  if (gitPath) return gitPath;
  const known = isWin
    ? [path.join(process.env.ProgramFiles || String.raw`C:\Program Files`, 'Git', 'cmd', 'git.exe'), path.join(LOCALAPPDATA, 'Programs', 'Git', 'cmd', 'git.exe')]
    : ['/usr/bin/git', '/usr/local/bin/git', '/opt/homebrew/bin/git'];
  gitPath = known.find(p => fs.existsSync(p)) || await which('git');
  if (!gitPath) throw new Error('Git is not installed. Get it from https://git-scm.com/downloads');
  return gitPath;
}
/* ----- Trusting a repository's own settings and hooks (gittrust.ts) ----- */
// breeze-state.json's `gitTrust`: repository (its common git folder) -> the fingerprint of the risky settings and hooks
// the user trusted. Changed ones ask again. Kept in app state, never inside the repository.
const gitTrustStore = (): Record<string, string> => {
  const t = loadState().gitTrust;
  return t && typeof t === 'object' ? t : {};
};
// Only rev-parse and config, which run nothing, look at a repository.
async function inspectGit(cwd: string, args: string[]): Promise<string> {
  const bin = await gitBin();
  return new Promise<string>((res, rej) => {
    execFile(bin, ['-c', 'core.fsmonitor=false', ...args], {
      cwd, windowsHide: true, timeout: 20000, maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' },
    }, (err, stdout, stderr) => {
      if (!err) return res(stdout);
      rej(Object.assign(new Error((stderr || err.message).trim()), { stderr }));
    });
  });
}
/// A status refresh makes several git calls at once: they share one look for a moment. A call that may run something
// (not gitReadOnly) always looks afresh, nested repositories included; reads never go into those (safeGitArgs).
const repoRisks = new Map<string, { at: number; risk: Promise<RepoRisk | null> }>();
function repoRisk(cwd: string, fresh = false): Promise<RepoRisk | null> {
  const hit = repoRisks.get(cwd);
  if (!fresh && hit && Date.now() - hit.at < 2000) return hit.risk;
  const risk = inspectRepo(inspectGit, cwd, { nested: fresh });
  repoRisks.set(cwd, { at: Date.now(), risk });
  risk.catch(() => repoRisks.delete(cwd));
  return risk;
}
// The arguments every git call Breeze makes runs with: safeGitArgs, plus, in a repository that isn't trusted, its
// programs switched off for a call that only reads, or a refusal (UNTRUSTED) for anything else.
async function gitGate(cwd: string, args: string[]): Promise<string[]> {
  const risk = await repoRisk(cwd, !gitReadOnly(args));
  return gateGitArgs(args, { risk, store: gitTrustStore(), hooksDir: noHooksDir() });
}
// Trusts the repository and every nested one in the look, as they are now.
function trustRepo(risk: RepoRisk): void {
  saveState({ gitTrust: { ...gitTrustStore(), ...Object.fromEntries(trustEntries(risk)) } });
  repoRisks.clear();
}
// One fingerprint for everything a Trust answer covers.
const trustFingerprint = (risk: RepoRisk) => crypto.createHash('sha256').update(JSON.stringify(trustEntries(risk))).digest('hex');
// What the Source Control page shows before a git action: whether this folder's repository (or one nested in it)
// needs the user's OK, and why.
handle('git:trustInfo', async () => {
  if (!root) return { needed: false };
  const risk = await repoRisk(resolveIn(''), true);
  const store = gitTrustStore();
  if (!risk || isTrusted(risk, store)) return { needed: false };
  const all = [risk, ...(risk.nested ?? [])];
  const bad = all.find(r => r.unreadable);
  const items = all.filter(r => !isTrusted(r, store, false)).flatMap(r => r.items);
  return {
    needed: true, fingerprint: trustFingerprint(risk),
    unreadable: bad ? `${bad.path ? `${bad.path}: ` : ''}${bad.unreadable}` : null,
    items: items.slice(0, 50).map(i => ({ kind: i.kind, where: i.where, name: i.name, detail: i.kind === 'hook' ? '' : i.detail.slice(0, 300) })),
    more: Math.max(0, items.length - 50),
  };
});
// Trusts exactly what the user was shown: settings that changed since are refused, to be reviewed again.
handle('git:trust', async (_e, fingerprint) => {
  const risk = await repoRisk(resolveIn(''), true);
  if (!risk) return true;
  const bad = [risk, ...(risk.nested ?? [])].find(r => r.unreadable);
  if (bad) throw new Error(`Breeze couldn't read the git settings of ${bad.path || 'this repository'}: ${bad.unreadable}`);
  if (typeof fingerprint !== 'string' || fingerprint !== trustFingerprint(risk)) throw new Error('This repository\'s git settings or hooks changed while you were reviewing them. Review them again.');
  trustRepo(risk);
  return true;
});

async function git(args: string[], { input, timeout = 60000 }: { input?: string | null; timeout?: number } = {}): Promise<string> {
  const bin = await gitBin();
  const cwd = resolveIn('');
  const gated = await gitGate(cwd, args);
  return new Promise<string>((res, rej) => {
    const child = execFile(bin, gated, {
      cwd, windowsHide: true, timeout, maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' },
    }, (err, stdout, stderr) => (err ? rej(new Error((stderr || err.message).trim())) : res(stdout)));
    if (input != null) child.stdin!.end(input);
  });
}
const checkPaths = (paths: unknown) => (Array.isArray(paths) ? paths : [paths]).map(p => { resolveIn(p); return p; });
const HASH = /^[0-9a-f]{4,40}$/i;

// "## main...origin/main [ahead 1, behind 2]" → branch, upstream, ahead and behind.
function parseBranchHeader(head: string): { hasCommits?: boolean; branch: string; upstream?: string; ahead?: number; behind?: number } {
  if (head.startsWith('No commits yet on ')) return { hasCommits: false, branch: head.slice(18) };
  let rest = head, track = '';
  const bracket = rest.lastIndexOf(' [');
  if (bracket !== -1 && rest.endsWith(']')) {
    track = rest.slice(bracket + 2, -1);
    rest = rest.slice(0, bracket);
  }
  const [branch, upstream = ''] = rest.split('...');
  const count = (word: string) => Number(new RegExp(String.raw`${word} (\d+)`).exec(track)?.[1] || 0);
  return { branch: branch === 'HEAD (no branch)' ? 'detached' : branch, upstream, ahead: count('ahead'), behind: count('behind') };
}
// An ignored path ("!! dir/"), relative to the open folder with forward slashes and no trailing slash.
function ignoredPath(rel: string): string {
  let clean = rel.replaceAll('\\', '/');
  while (clean.endsWith('/')) clean = clean.slice(0, -1);
  return clean;
}
// One "XY path" entry: an ignored path or a changed file, unless it lies outside the open folder.
interface GitStatus { branch: string; upstream: string; ahead: number; behind: number; files: { path: string; x: string; y: string }[]; ignored: string[] }
function addStatusEntry(res: GitStatus, e: string, top: string, currentRoot: string): void {
  const x = e[0], y = e[1];
  const rel = path.relative(currentRoot, path.join(top, e.slice(3)));
  if (rel.startsWith('..')) return;
  if (x !== '!' || y !== '!') { res.files.push({ path: rel.split(path.sep).join('/'), x, y }); return; }
  const clean = ignoredPath(rel);
  if (clean) res.ignored.push(clean);
}
function parseGitStatusPorcelain(out: string, top: string, currentRoot: string): GitStatus {
  const res: GitStatus = { branch: '', upstream: '', ahead: 0, behind: 0, files: [], ignored: [] };
  const parts = out.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const e = parts[i];
    if (e.startsWith('## ')) Object.assign(res, parseBranchHeader(e.slice(3)));
    else if (e) {
      addStatusEntry(res, e, top, currentRoot);
      // A rename or copy is followed by its old path as the next entry, which isn't a change of its own.
      if (e[0] === 'R' || e[0] === 'C') i++;
    }
  }
  return res;
}

handle('git:status', async () => {
  if (!root) return { repo: false };
  // All three at once; outside a repository the first fails and the others are dropped.
  const status = git(['status', '--porcelain=v1', '-b', '-z', '--untracked-files=all', '--ignored=matching']);
  const remoteList = git(['remote']).catch(() => '');
  status.catch(() => undefined); // awaited below only inside a repository
  let top: string;
  try { top = (await git(['rev-parse', '--show-toplevel'])).trim(); } catch { return { repo: false }; } // not a repository
  const [out, remotes] = await Promise.all([status, remoteList]);
  const parsed = parseGitStatusPorcelain(out, top, root);
  // Files changed on the upstream branch that are not pulled yet (known since the last fetch).
  const incoming = parsed.behind && parsed.upstream
    ? (await git(['diff', '--name-only', '-z', '--relative', 'HEAD...@{u}']).catch(() => '')).split('\0').filter(Boolean)
    : [];
  return { repo: true, ...parsed, incoming, hasCommits: true, hasRemote: !!remotes.trim() };
});

// The log with file stats takes a while on a big history, and git status asks for it after every file change.
// It only changes when a ref moves (or the "2 hours ago" times age), so it's kept until then.
let gitLogCache: { key: string; at: number; value: Loose } = { key: '', at: 0, value: null };
const GIT_LOG_FRESH_MS = 60_000;
handle('git:log', async () => {
  const [head, refs] = await Promise.all([
    git(['rev-parse', 'HEAD']).then(s => s.trim(), () => ''),
    git(['for-each-ref', '--format=%(objectname) %(refname)']).catch(() => ''),
  ]);
  const key = `${root}\n${head}\n${refs}`;
  if (gitLogCache.value && gitLogCache.key === key && Date.now() - gitLogCache.at < GIT_LOG_FRESH_MS) return gitLogCache.value;
  // The stamp tells the renderer it got the same log again, so it keeps the graph it already drew.
  const value = { ...(await readGitLog(head)), stamp: Date.now() };
  gitLogCache = { key, at: Date.now(), value };
  return value;
});
// The whole history, but only what the graph rows show: a commit's files and full message come from git:show when
// it is hovered or opened, as --numstat over every commit is what made a long history slow.
async function readGitLog(head: string) {
  let out: string;
  try {
    out = await git(['log', '--all', '--topo-order', '--format=%x1e%H%x1f%P%x1f%an%x1f%ar%x1f%D%x1f%s']);
  } catch {
    return { head: null, commits: [] };
  }
  const commits = [];
  for (const r of out.split('\x1e')) {
    const [hash, parents, author, when, refs, subject] = r.trim().split('\x1f');
    if (!hash) continue;
    commits.push({
      hash,
      parents: parents ? parents.split(' ').filter(Boolean) : [],
      author,
      when,
      refs: refs ? refs.split(', ').filter(Boolean) : [],
      subject: subject || ''
    });
  }
  return { head, commits };
}

handle('git:show', async (_e, hash) => {
  if (!HASH.test(hash)) throw new Error('Bad commit id');
  const out = await git(['show', '--numstat', '--format=%H%x1f%an%x1f%ae%x1f%ar%x1f%B%x1e', hash]);
  const [header, stats = ''] = out.split('\x1e');
  const [full, author, email, when, body] = header.split('\x1f');
  const files = stats.trim().split('\n').filter(Boolean).map(l => {
    const [a, d, ...p] = l.split('\t');
    return { path: p.join('\t'), added: a === '-' ? 0 : Number(a), removed: d === '-' ? 0 : Number(d) };
  });
  return { hash: full, author, email, when, message: (body || '').trim(), files };
});

// One file's commits, newest first, following it across renames.
handle('git:fileLog', async (_e, rel) => {
  checkPaths(rel);
  const out = await git(['log', '--follow', '-n', '200', '--format=%x1e%H%x1f%an%x1f%ar%x1f%s', '--', rel]);
  return out.split('\x1e').filter(r => r.trim()).map(r => {
    const [hash, author, when, subject] = r.trim().split('\x1f');
    return { hash, author, when, subject: subject || '' };
  });
});
// What one commit changed in one file (the path it had then is found by --follow's log, so the whole commit is shown
// when the file was renamed in it).
handle('git:fileShow', async (_e, hash, rel) => {
  if (!HASH.test(hash)) throw new Error('Bad commit id');
  checkPaths(rel);
  const out = await git(['show', '--no-color', '--format=', hash, '--', rel]);
  return out.trim() ? out : git(['show', '--no-color', '--format=', hash]);
});

/* ----- GitHub pull requests ----- */
// A client for the open folder's GitHub remote, using the signed-in GitHub account (the active one when it is
// GitHub, else the first GitHub account). Failures come back as { error } so callers can tell the user why.
interface GhCtx { client: ReturnType<typeof githubClient>; url: string; owner: string; repo: string }
type GhFetchFn = NonNullable<Parameters<typeof githubClient>[0]['fetch']>;
async function githubFor(): Promise<GhCtx | { error: string }> {
  let url: string;
  try { url = (await git(['remote', 'get-url', 'origin'])).trim(); } catch { return { error: 'no-remote' }; }
  const remote = parseGithubRemote(url);
  if (!remote) return { error: 'not-github' };
  const { accounts, active } = accountsState();
  const acct = accounts.find(a => accountId(a) === active && a.provider === 'GitHub') || accounts.find(a => a.provider === 'GitHub');
  const token = acct && await githubToken(accountId(acct));
  if (!token) return { error: 'signed-out' };
  return { client: githubClient({ token, fetch: fetch as unknown as GhFetchFn }), url, ...remote };
}
// Runs fn({ client, owner, repo, url }) and wraps the outcome as { ok, data } or { ok, error, message } (plus resetAt,
// epoch seconds or null, on a 'rate-limit'). Never rejects.
type GhResult<T> = { ok: true; data: T; error?: undefined; message?: undefined; resetAt?: undefined } | { ok: false; error: string; message?: string; resetAt?: number | null; data?: undefined };
async function ghCall<T>(fn: (gh: GhCtx) => Promise<T>): Promise<GhResult<T>> {
  try {
    const gh = await githubFor();
    if ('error' in gh) return { ok: false, error: gh.error };
    return { ok: true, data: await fn(gh) };
  } catch (e) {
    if (e instanceof GithubError) return { ok: false, error: e.code, message: e.message, ...(e.code === 'rate-limit' ? { resetAt: e.resetAt ?? null } : {}) };
    return { ok: false, error: 'http', message: (e as Error).message };
  }
}
// The renderer's arguments are checked before anything is asked of GitHub.
const GH_INVALID = { ok: false, error: 'invalid', message: 'Invalid request' };
const prNumberOk = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;
const SHA40 = /^[0-9a-f]{40}$/i;
const MERGE_METHODS = ['merge', 'squash', 'rebase'];
const PR_TTL = 30000;
const prCache = new Map<string, { at: number; data: Loose }>(); // `owner/repo/base` -> its pulls
// data.partial: null, or 'rate-limit' / 'reauth' when asking for each pull request's details stopped early.
/* ----- GitHub contributions: the signed-in account's last year, for Home's graph ----- */
// Only for the active account, and only when it is a GitHub one. Kept for ten minutes per account, so going back
// and forth to Home doesn't ask GitHub each time.
const CONTRIB_LEVELS = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const contribCache = new Map(); // account id -> { at, data }
// year: a calendar year to show instead of the last twelve months (null).
handle('gh:contributions', async (_e, year) => {
  if (year != null && !(Number.isInteger(year) && year >= 2008 && year <= 9999)) return GH_INVALID;
  const { accounts, active } = accountsState();
  const acct = accounts.find(a => accountId(a) === active);
  if (acct?.provider !== 'GitHub') return { ok: false, error: 'not-github' };
  const id = accountId(acct);
  const key = `${id}:${year ?? ''}`;
  const hit = contribCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return { ok: true, data: hit.data };
  const token = await githubToken(id);
  if (!token) return { ok: false, error: 'signed-out' };
  const query = 'query($from: DateTime, $to: DateTime) { viewer { login contributionsCollection(from: $from, to: $to) { contributionYears contributionCalendar { totalContributions weeks { contributionDays { date contributionCount contributionLevel } } } } } }';
  const variables = year == null ? {} : { from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z` };
  try {
    const r = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'Breeze-IDE' },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return { ok: false, error: r.status === 401 ? 'signed-out' : 'http', message: `GitHub answered ${r.status}` };
    const j = await r.json();
    const coll = j.data?.viewer?.contributionsCollection;
    const cal = coll?.contributionCalendar;
    if (!cal) return { ok: false, error: 'http', message: j.errors?.[0]?.message || 'No contribution data' };
    const data = {
      login: j.data.viewer.login,
      total: cal.totalContributions,
      year: year ?? null,
      years: coll.contributionYears ?? [],
      weeks: cal.weeks.map((w: Loose) => w.contributionDays.map((d: Loose) => ({ date: d.date, count: d.contributionCount, level: (CONTRIB_LEVELS as Record<string, number>)[d.contributionLevel] ?? 0 }))),
    };
    contribCache.set(key, { at: Date.now(), data });
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: 'network', message: (e as Error).message };
  }
});

handle('gh:prs', async (_e, base, force) => {
  if (typeof base !== 'string' || !base) return GH_INVALID;
  return ghCall(async ({ client, owner, repo }) => {
    const key = `${owner}/${repo}/${base}`;
    const hit = prCache.get(key);
    if (!force && hit && Date.now() - hit.at < PR_TTL) return hit.data;
    const { pulls, partial } = await enrichPulls(client, owner, repo, await client.listPulls(owner, repo, base));
    const data = { owner, repo, pulls, partial };
    prCache.set(key, { at: Date.now(), data }); // a partial one too: asking again at once would only hit the same limit
    return data;
  });
});
handle('gh:pr', async (_e, n) => (prNumberOk(n) ? ghCall(({ client, owner, repo }) => client.getPull(owner, repo, n)) : GH_INVALID));
handle('gh:prCommits', async (_e, n) => (prNumberOk(n) ? ghCall(({ client, owner, repo }) => client.pullCommits(owner, repo, n)) : GH_INVALID));
handle('gh:prFiles', async (_e, n) => (prNumberOk(n) ? ghCall(({ client, owner, repo }) => client.pullFiles(owner, repo, n)) : GH_INVALID));
handle('gh:commit', async (_e, sha) => (typeof sha === 'string' && SHA40.test(sha) ? ghCall(({ client, owner, repo }) => client.getCommit(owner, repo, sha)) : GH_INVALID));
handle('gh:repo', () => ghCall(({ client, owner, repo }) => client.getRepo(owner, repo)));
handle('gh:merge', async (_e, n, method, sha) => {
  if (!prNumberOk(n) || !MERGE_METHODS.includes(method) || typeof sha !== 'string' || !SHA40.test(sha)) return GH_INVALID;
  return ghCall(async ({ client, owner, repo }) => {
    const out = await client.mergePull(owner, repo, n, { method, sha });
    // The merged pull request is gone from its base's list; drop this repository's cached lists (the base is part of the key).
    if (out.merged) for (const k of prCache.keys()) if (k.startsWith(`${owner}/${repo}/`)) prCache.delete(k);
    return out;
  });
});
handle('gh:comments', async (_e, n) => (prNumberOk(n) ? ghCall(({ client, owner, repo }) => client.listComments(owner, repo, n)) : GH_INVALID));
handle('gh:comment', async (_e, n, body) => {
  if (!prNumberOk(n) || typeof body !== 'string' || !body.trim() || body.length > MAX_COMMENT_LEN) return GH_INVALID;
  return ghCall(({ client, owner, repo }) => client.addComment(owner, repo, n, body));
});
handle('gh:approve', async (_e, n, sha) => {
  if (!prNumberOk(n) || (sha !== undefined && (typeof sha !== 'string' || !SHA40.test(sha)))) return GH_INVALID;
  return ghCall(({ client, owner, repo }) => client.approvePull(owner, repo, n, sha));
});
handle('gh:close', async (_e, n) => {
  if (!prNumberOk(n)) return GH_INVALID;
  return ghCall(async ({ client, owner, repo }) => {
    const out = await client.closePull(owner, repo, n);
    // A closed pull request is gone from its base's list, as a merged one is.
    if (out.closed) for (const k of prCache.keys()) if (k.startsWith(`${owner}/${repo}/`)) prCache.delete(k);
    return out;
  });
});
/* ----- Resolving a pull request's conflicts (in a separate worktree, see prconflict.js) ----- */
const conflictSessions = new Map<string, { session: ConflictSession; pushTo?: string }>(); // session id -> its session
const conflictPrunes = new Map(); // repo folder -> the prune of leftover worktrees that is running for it
const conflictStarts = new Map(); // `repo folder|number` -> the start in progress, so two quick clicks share one
const conflictWorktrees = () => path.join(app.getPath('userData'), 'pr-worktrees');
// The empty folder every git call in a conflict worktree uses as core.hooksPath, so no hook from the pull request (or
// the repository) runs there. Emptied if anything ever got into it. pruneConflicts never removes it: it only takes
// folders named after a repository.
function noHooksDir() {
  const dir = path.join(conflictWorktrees(), '.no-hooks');
  let names = null;
  try { names = fs.readdirSync(dir); } catch { /* not made yet */ }
  if (names && names.length) fs.rmSync(dir, { recursive: true, force: true });
  if (!names || names.length) fs.mkdirSync(dir, { recursive: true });
  return dir;
}
// prconflict's run(cwd, args, input?): git's stdout, or a rejection with the exit code on .code and the output on .stdout / .stderr.
async function runGitIn(cwd: string, args: string[], input?: string): Promise<string> {
  const bin = await gitBin();
  const gated = await gitGate(cwd, args); // a conflict worktree shares its repository's config, and its trust
  return new Promise<string>((res, rej) => {
    const child = execFile(bin, gated, {
      cwd, windowsHide: true, timeout: 120000, maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' },
    }, (err, stdout, stderr) => {
      if (!err) return res(stdout);
      const e: Error & { code?: unknown; stdout?: string; stderr?: string } = new Error((stderr || err.message).trim());
      e.code = err.code; e.stdout = stdout; e.stderr = stderr;
      rej(e);
    });
    if (input != null) child.stdin!.end(input);
  });
}
const conflictSession = (id: string) => {
  const s = conflictSessions.get(id);
  if (!s) throw new Error('This conflict session has ended');
  return s;
};
const GH_START_COPY: Record<string, string> = {
  'signed-out': 'Sign in with GitHub to resolve conflicts', reauth: 'Your GitHub sign-in expired',
  'not-github': 'This repository isn\'t on GitHub', 'no-remote': 'No origin remote',
};
// Only the pull request's number comes from the renderer. Its branches and where it lives are asked of GitHub for the
// open folder's origin, and the branch is pushed back there: origin, or the fork's own URL (SSH when origin is SSH).
handle('git:prConflictStart', async (_e, n) => {
  if (!Number.isInteger(n) || n <= 0) throw new Error('Bad pull request number');
  const repoDir = resolveIn('');
  await conflictPrunes.get(repoDir);
  const key = `${repoDir}|${n}`;
  for (const c of conflictSessions.values()) if (c.session.repoDir === repoDir && c.session.number === n) return c.session; // already open
  let starting = conflictStarts.get(key);
  if (!starting) {
    starting = (async () => {
      const res = await ghCall(async ({ client, owner, repo, url }) => ({ pr: await client.getPull(owner, repo, n), owner, repo, url }));
      if (!res.ok) {
        if (res.error === 'rate-limit') throw new Error(`GitHub's rate limit was reached${res.resetAt ? `. Try again after ${new Date(res.resetAt * 1000).toLocaleTimeString()}` : ''}`);
        throw new Error(GH_START_COPY[res.error] || res.message || 'Couldn\'t load the pull request from GitHub');
      }
      const { pr, owner, repo, url } = res.data;
      const base = pr.base, headRef = pr.head.ref, headRepo = pr.head.repo;
      if (headRepo == null) throw new Error('The source repository no longer exists');
      if (typeof headRepo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(headRepo)) throw new Error('Bad repository name');
      for (const name of [base, headRef]) {
        // Names come from the pull request, which anyone can open: only what git accepts as a branch name, and nothing that reads as an option.
        const ok = typeof name === 'string' && !!name && !name.startsWith('-') && await runGitIn(repoDir, ['check-ref-format', '--branch', name]).then(() => true, () => false);
        if (!ok) throw new Error('That branch name isn\'t valid');
      }
      const sameRepo = headRepo.toLowerCase() === `${owner}/${repo}`.toLowerCase();
      const ssh = /^(?:git@|ssh:\/\/)/i.test(url);
      const pushTo = sameRepo ? 'origin' : ssh ? `git@github.com:${headRepo}.git` : `https://github.com/${headRepo}.git`;
      const session = await prconflict.startConflict({ run: runGitIn, hooksDir: noHooksDir(), repoDir, worktreesDir: conflictWorktrees(), number: n, base, headRef });
      conflictSessions.set(session.id, { session, pushTo });
      return session;
    })().finally(() => conflictStarts.delete(key));
    conflictStarts.set(key, starting);
  }
  return starting;
});
// Resolves to { ok: true }, or { ok: false, stage, message } when git failed: stage 'commit' (nothing was committed;
// the resolution can still change) or 'push' (it is committed in the worktree, and finishing again only pushes).
// Rejects for an ended session or a resolution that doesn't fit the session.
handle('git:prConflictFinish', async (_e, id, results) => {
  const { session, pushTo } = conflictSession(id);
  if (!Array.isArray(results)) throw new Error('Bad resolution');
  const kinds = new Map(session.files.map(f => [f.path, f.kind]));
  const clean = results.map(r => {
    if (!r || typeof r.path !== 'string') throw new Error('Bad resolution');
    if (kinds.get(r.path) === 'binary') {
      if (!['ours', 'theirs', 'delete'].includes(r.choice)) throw new Error('Bad resolution');
      return { path: r.path, choice: r.choice };
    }
    if (!(r.text === null || typeof r.text === 'string')) throw new Error('Bad resolution');
    return { path: r.path, text: r.text };
  });
  // Only the conflicted files, each once: a path such as the worktree's own .git file would redirect the commit and push.
  if (clean.length !== kinds.size || new Set(clean.map(r => r.path)).size !== clean.length || !clean.every(r => kinds.has(r.path))) {
    throw new Error('These files don\'t belong to this conflict');
  }
  try {
    await prconflict.finishConflict({ run: runGitIn, hooksDir: noHooksDir(), session, results: clean, pushTo });
  } catch (e) {
    const err = e as { stage?: string; message?: string } | null;
    return { ok: false, stage: err && err.stage === 'push' ? 'push' : 'commit', message: String(err?.message || e) };
  }
  conflictSessions.delete(id);
  prCache.clear(); // the pull request's head moved, and so may its mergeable state
  return { ok: true };
});
handle('git:prConflictAbort', async (_e, id) => {
  const { session } = conflictSession(id);
  await prconflict.abortConflict({ run: runGitIn, hooksDir: noHooksDir(), repoDir: session.repoDir, session });
  conflictSessions.delete(id);
});
handle('git:diff', (_e, rel, staged) => git(['diff', '--no-color', ...(staged ? ['--cached'] : []), '--', ...checkPaths(rel)]));
handle('git:init', () => git(['init']));
// A file as of the last commit, for the editor's change marks. null: nothing to compare with (no repository,
// or a file git ignores). '' for a file the last commit doesn't have yet, so all of it reads as new.
handle('git:headText', async (_e, rel) => {
  checkPaths(rel);
  try { await git(['rev-parse', '--is-inside-work-tree']); } catch { return null; }
  try { return await git(['show', `HEAD:./${rel}`]); } catch { /* not committed */ }
  try { await git(['check-ignore', '-q', '--', rel]); return null; } catch { return ''; }
});
handle('git:stage', (_e, paths) => git(['add', '-A', '--', ...checkPaths(paths)]));
handle('git:unstage', (_e, paths, hasCommits) => {
  const p = checkPaths(paths);
  return hasCommits ? git(['restore', '--staged', '--', ...p]) : git(['rm', '--cached', '-r', '-q', '--', ...p]);
});
// A .gitignore line does nothing for a file git already tracks: it has to leave the index too. The file stays on disk.
// True when something was tracked and has now been dropped from the index.
handle('git:untrack', async (_e, rel) => {
  const [p] = checkPaths(rel);
  if (!(await git(['ls-files', '-z', '--', p])).includes('\0')) return false;
  await git(['rm', '--cached', '-r', '-q', '--', p]);
  return true;
});
// Discarding untracked files moves them to the Recycle Bin rather than deleting them.
handle('git:discard', async (_e, files) => {
  const tracked = files.filter((f: Loose) => !f.untracked).map((f: Loose) => f.path);
  const untracked: string[] = files.filter((f: Loose) => f.untracked).map((f: Loose) => f.path);
  checkPaths([...tracked, ...untracked]);
  await Promise.all(untracked.map((p: string) => shell.trashItem(resolveIn(p))));
  if (tracked.length) await git(['restore', '--worktree', '--', ...tracked]);
});
handle('git:commit', async (_e, message, all) => {
  if (!String(message || '').trim()) throw new Error('Write a message for this checkpoint first');
  if (all) await git(['add', '-A']);
  await git(['commit', '-F', '-'], { input: message });
  return (await git(['rev-parse', '--short', 'HEAD'])).trim();
});
handle('git:branches', async () => {
  const out = await git(['branch', '--format=%(refname:short)']).catch(() => '');
  return out.split('\n').map(s => s.trim()).filter(Boolean);
});
handle('git:switch', async (_e, name, create, from) => {
  await git(['check-ref-format', '--branch', name]);
  if (from && !HASH.test(from)) throw new Error('Bad commit id');
  return git(create ? ['switch', '-c', name, ...(from ? [from] : [])] : ['switch', name]);
});

handle('git:deleteBranch', async (_e, name) => {
  const names = (await git(['branch', '--format=%(refname:short)'])).split('\n').map(s => s.trim()).filter(Boolean);
  if (!names.includes(String(name))) throw new Error('That branch no longer exists');
  const current = (await git(['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => '')).trim();
  if (name === current) throw new Error("You can't delete the branch you're on. Switch to another branch first.");
  return git(['branch', '-D', '--', name]);
});

handle('git:sync', async (_e, op) => {
  const opts = { timeout: 120000 };
  if (op === 'fetch') return git(['fetch', '--all', '--prune'], opts);
  if (op === 'pull') return git(['pull', '--ff-only'], opts);
  if (op === 'push') {
    const upstream = await git(['rev-parse', '--abbrev-ref', '@{u}']).catch(() => '');
    return git(upstream ? ['push'] : ['push', '-u', 'origin', 'HEAD'], opts);
  }
  throw new Error('Unknown sync operation');
});

// The first agent that can write a commit message when none is picked: installed CLIs first, then the API agents,
// a free local model before a cloud one that may be billed.
async function defaultCommitAgent() {
  for (const id of ['antigravity', 'codex', 'claude']) if (agentBins.get(id)) return id;
  for (const id of LLM_PROVIDER_IDS) if (await llmConfig(id, id === 'local').catch(() => null)) return id;
  return null;
}
// Agents tend to wrap the message in a code fence or quotes; the commit box wants the bare text.
function cleanCommitText(text: unknown, fallback: string): string {
  let clean = String(text || '').trim();
  if (clean.startsWith('```') && clean.endsWith('```')) clean = clean.replace(/^```[a-z]*\n?/, '').replace(/\n?```$/, '').trim();
  const quoted = (clean.startsWith('"') && clean.endsWith('"')) || (clean.startsWith("'") && clean.endsWith("'"));
  if (quoted) clean = clean.slice(1, -1).trim();
  return clean || fallback;
}
// What the writers make of an agent's reply: the commit box wants cleanCommitText; a plain question (agent:ask) wants the
// reply as it came, only trimmed, so a code block in it survives.
const rawReply = (text: unknown, fallback: string) => String(text || '').trim() || fallback;
// Runs an agent CLI with the prompt on stdin and resolves with whatever `finish` makes of its whole output.
function runCommitCli(bin: string, args: string[], base: string, prompt: string, finish: (out: string) => string, onLine?: (line: string) => void): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const child = /\.(?:cmd|bat)$/i.test(bin)
      ? spawn(shellCommand(bin, args), { cwd: base, windowsHide: true, env: { ...process.env, PWD: base }, shell: true })
      : spawn(bin, args, { cwd: base, windowsHide: true, env: { ...process.env, PWD: base } }); // PWD: see startRun
    let out = '';
    let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      out += chunk;
      if (!onLine) return;
      let from = 0; // newlines looked for in the new chunk only, as in streamCli
      for (let i = chunk.indexOf('\n'); i !== -1; i = chunk.indexOf('\n', from)) { onLine(buf + chunk.slice(from, i)); buf = ''; from = i + 1; }
      buf += chunk.slice(from);
    });
    child.stdin.on('error', () => { /* exited early; close reports it */ });
    child.stdin.end(prompt);
    child.on('close', () => { try { resolve(finish(out)); } catch (e) { reject(e); } });
    child.on('error', reject);
  });
}
// Each writer below runs its agent once with the prompt, read-only. `ask` returns the raw reply (see rawReply) and throws
// when there is none; without it the reply is cleaned up as a commit message, with a stand-in where one existed.
function antigravityCommitMsg(base: string, prompt: string, model?: string, effort?: string, ask?: boolean): Promise<string> {
  const tidy = ask ? rawReply : cleanCommitText;
  const service = new AntigravityAgentService({
    executablePath: agentBins.get('antigravity') || undefined,
    cwd: base,
    mode: 'ask', // runs agy with `--mode plan` (read-only, never `--mode auto`): the most restrictive it has, questions included
    model: model || 'gemini-3.8-flash-low',
    effort: undefined, // No forced effort requirement: every model (Claude, Flash, Opus, GPT-OSS) runs without conflict
    prompt,
    autoOpenAuth: false,
  });
  return new Promise((resolve, reject) => {
    let resultText = '';
    let note = '';
    service.on('output', ev => {
      if (ev.type === 'note' && ev.text) note = ev.text.split('\n')[0];
      if (ev.type !== 'text' || !ev.text) return;
      // A finished JSON turn carries the whole reply; plain-text output arrives one line at a time.
      if (ev.raw || !resultText) resultText = ev.text;
      else resultText = `${resultText}\n${ev.text}`;
    });
    service.on('error', reject);
    // No reply is an error, with what it ran into (a tool it wasn't allowed to use, say), not a stand-in message:
    // the renderer then writes one from the file list and says why.
    service.on('exit', code => {
      const clean = tidy(resultText, '');
      if (clean) resolve(clean);
      else reject(new Error(note || `Antigravity wrote no message (exit code ${code})`));
    });
    service.start().catch(reject);
  });
}
async function localCommitMsg(provider: LlmProviderId, base: string, prompt: string, model?: string, effort?: string, ask?: boolean): Promise<string> {
  const cfg = await llmConfig(provider, provider === 'local').catch(() => null);
  if (!cfg) throw new Error(`${LLM_PROVIDERS[provider].name} is not connected`);
  const body = {
    model: model || cfg.model,
    messages: [
      { role: 'system', content: ask
        ? 'You are a careful senior engineer. Follow the format and length limits in the request exactly.'
        : 'You write detailed Git commit messages: a Conventional Commits subject line (at most 72 characters) followed by a blank line and one specific bullet per distinct change, naming the files, components or behaviour affected. Follow the format and rules in the request exactly. Output ONLY the commit message without quotes, code fences or explanations.' },
      { role: 'user', content: prompt }
    ],
    temperature: 0.2,
    stream: false,
    ...(ask ? {} : withoutThinkingBody(provider)) // a commit message doesn't need thinking
  };
  const j = await llmRequest({ base, cfg }, body);
  const text = withoutThinking(j.choices?.[0]?.message?.content || '');
  if (!ask) return cleanCommitText(text, 'chore: update files');
  const reply = rawReply(text, '');
  if (!reply) throw new Error('The local model wrote no reply');
  return reply;
}
function codexCommitMsg(base: string, prompt: string, model?: string, effort?: string, ask?: boolean): Promise<string> {
  const tidy = ask ? rawReply : cleanCommitText;
  const bin = agentBins.get('codex');
  if (!bin) throw new Error('Codex was not found');
  // Only a model this Codex offers (its own list): signed in with ChatGPT it refuses the API ones, gpt-4o among them,
  // and every message came back as the stand-in. The smallest it offers suits a commit message.
  const offered = codexModels();
  const smallest = offered.find(m => /mini/i.test(m)) || offered.at(-1);
  const targetModel = (offered.length && !offered.includes(model as string) ? smallest : model) || 'gpt-4o-mini';
  // `-s read-only` (no writes, no network from commands) is the most restrictive mode `codex exec` has, for questions too: it has no
  // switch to turn its file-reading tools off.
  const args = ['exec', '--json', '-s', 'read-only', '--skip-git-repo-check', '-m', targetModel];
  if (effortArg(effort) && /^(o1|o3|o4)/i.test(targetModel)) args.push('-c', `model_reasoning_effort=${codexEffort(effortArg(effort)!)}`);
  let message = '';
  let failed = '';
  const onLine = (l: string) => {
    try {
      const ev = JSON.parse(l);
      if (ev.type === 'item.completed' && ev.item?.type === 'agent_message' && ev.item?.text) message = ev.item.text;
      if (ev.type === 'turn.failed' || ev.type === 'error') failed = ev.error?.message || ev.message || failed;
    } catch { /* not a JSON event */ }
  };
  // No reply is an error with Codex's reason (the renderer then writes a message from the file list), not a stand-in.
  const finish = () => {
    const clean = tidy(message, '');
    if (clean) return clean;
    let why = failed;
    try { why = JSON.parse(failed).error?.message || why; } catch { /* plain text */ }
    throw new Error(why || 'Codex wrote no message');
  };
  return runCommitCli(bin, args, base, prompt, finish, onLine);
}
function claudeCommitMsg(base: string, prompt: string, model?: string, effort?: string, ask?: boolean): Promise<string> {
  const bin = agentBins.get('claude');
  if (!bin) throw new Error('Claude was not found');
  const targetModel = model && CLAUDE_MODELS.includes(model) && model !== 'default' ? model : 'haiku';
  // A question (the Duel) can carry code from someone else's fork, so it also gets no tool that reads the project or the web.
  // The user's pick of "default" means Claude's own default model; a commit message still uses the cheap one for it, a question doesn't.
  const modelArgs = ask && model === 'default' ? [] : ['--model', targetModel];
  const args = ['-p', '--output-format', 'json', ...modelArgs, '--disallowedTools', ...CLAUDE_WRITE_TOOLS, ...(ask ? CLAUDE_ASK_DENIED : [])];
  const finish = (out: string) => {
    let text: unknown;
    try { text = JSON.parse(out).result; } catch { text = out; }
    if (!ask) return cleanCommitText(text, 'chore: update project');
    const reply = rawReply(text, '');
    if (!reply) throw new Error('Claude wrote no reply');
    return reply;
  };
  return runCommitCli(bin, args, base, prompt, finish);
}
function opencodeCommitMsg(base: string, prompt: string, model?: string, _effort?: string, ask?: boolean): Promise<string> {
  const bin = agentBins.get('opencode');
  if (!bin) throw new Error('OpenCode was not found');
  // The read-only "plan" agent: it can look at the project but not change it.
  const args = ['run', '--format', 'json', '--agent', 'plan', ...(model && OPENCODE_MODEL.test(model) ? ['-m', model] : [])];
  const finish = (out: string) => {
    const text = out.split('\n').map(l => { try { return JSON.parse(l); } catch { return null; } })
      .filter(ev => ev?.type === 'text' && ev.part?.text).map(ev => ev.part.text).at(-1) ?? '';
    if (!ask) return cleanCommitText(text, 'chore: update project');
    const reply = rawReply(text, '');
    if (!reply) throw new Error('OpenCode wrote no reply');
    return reply;
  };
  return runCommitCli(bin, args, base, prompt, finish);
}
// Copilot with --silent prints only its reply, as plain text. A question (the Duel) also gets nothing that reads files or the web.
function copilotCommitMsg(base: string, prompt: string, _model?: string, _effort?: string, ask?: boolean): Promise<string> {
  const bin = agentBins.get('copilot');
  if (!bin) throw new Error('GitHub Copilot was not found');
  const args = ['--silent', '--no-ask-user', ...COPILOT_READ_ONLY, ...(ask ? ['--deny-tool=read', '--deny-tool=url'] : [])];
  const finish = (out: string) => {
    if (!ask) return cleanCommitText(out, 'chore: update project');
    const reply = rawReply(out, '');
    if (!reply) throw new Error('GitHub Copilot wrote no reply');
    return reply;
  };
  return runCommitCli(bin, args, base, prompt, finish);
}
const COMMIT_WRITERS: Record<string, (base: string, prompt: string, model?: string, effort?: string, ask?: boolean) => Promise<string>> = { copilot: copilotCommitMsg, antigravity: antigravityCommitMsg, local: (...a) => localCommitMsg('local', ...a), gemini: (...a) => localCommitMsg('gemini', ...a), openrouter: (...a) => localCommitMsg('openrouter', ...a), deepseek: (...a) => localCommitMsg('deepseek', ...a), codex: codexCommitMsg, claude: claudeCommitMsg, opencode: opencodeCommitMsg };
// dsh takes too long to start for a one-shot question, so DeepSeek's API answers for it. Never another company's agent:
// the user picked DeepSeek.
async function writerFor(agent: string | null | undefined): Promise<string | null | undefined> {
  if (agent !== 'dsh') return agent;
  if (await llmConfig('deepseek').catch(() => null)) return 'deepseek';
  throw new Error("DeepSeek CLI can't do this yet. Add a DeepSeek API key or pick another agent.");
}
handle('git:genCommitMsg', async (_e, { agent, prompt, model, effort }) => {
  const base = root;
  if (!base) throw new Error('Open a folder first');
  const id = await writerFor(agent) || await defaultCommitAgent();
  const writer = id ? COMMIT_WRITERS[id] : undefined;
  if (!writer) throw new Error(`Unsupported agent: ${agent}`);
  return agent && id !== agent ? writer(base, prompt) : writer(base, prompt, model, effort); // the model picked was the other agent's
});
// A one-shot, read-only question to the user's agent (the conflict Duel): the same writers, but the reply comes back as it
// was, not cleaned up as a commit message. Its own channel, so commit-message changes never reach it.
handle('agent:ask', async (_e, { agent, prompt, model, effort } = {}) => {
  const base = root || boxDir(); // naming a Breeze Space chat needs no folder open
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 200000) throw new Error('The prompt must be text, up to 200,000 characters');
  if (agent !== undefined && agent !== null && agent !== 'dsh' && !Object.hasOwn(COMMIT_WRITERS, agent)) throw new Error(`Unsupported agent: ${agent}`);
  const id = await writerFor(agent) || await defaultCommitAgent();
  if (!id) throw new Error('No AI agent is available');
  return agent && id !== agent ? COMMIT_WRITERS[id](base, prompt, undefined, undefined, true) : COMMIT_WRITERS[id](base, prompt, model, effort, true);
});

/* ================= AI code suggestions ================= */
// Ghost text in the editor, as GitHub Copilot draws it in VS Code. The renderer picks the agent (Copilot when it is
// installed, else the default agent, or the one chosen in Settings → Agents) and builds the prompt; this runs it once,
// with no tools, and returns its reply as it came. A newer request stops Copilot's older one: only the latest matters.
let aiCompleteChild: ReturnType<typeof spawn> | null = null;
const warmClaude = new WarmClaude();
app.on('will-quit', () => warmClaude.stop());
function copilotComplete(base: string, prompt: string, model: string | undefined): Promise<string> {
  const bin = agentBins.get('copilot');
  if (!bin) throw new Error('GitHub Copilot was not found');
  const args = ['--silent', '--no-ask-user', '--no-custom-instructions', ...COPILOT_READ_ONLY, '--deny-tool=read', '--deny-tool=url', '--model', model || 'auto'];
  aiCompleteChild?.kill();
  return new Promise<string>((resolve, reject) => {
    const child = /\.(?:cmd|bat)$/i.test(bin)
      ? spawn(shellCommand(bin, args), { cwd: base, windowsHide: true, env: { ...process.env, PWD: base }, shell: true })
      : spawn(bin, args, { cwd: base, windowsHide: true, env: { ...process.env, PWD: base } });
    aiCompleteChild = child;
    let out = '', err = '';
    const timer = setTimeout(() => child.kill(), 30000);
    child.stdout!.setEncoding('utf8');
    child.stdout!.on('data', (chunk: string) => { out += chunk; });
    child.stderr!.setEncoding('utf8');
    child.stderr!.on('data', (chunk: string) => { err += chunk; });
    child.stdin!.on('error', () => { /* exited early; close reports it */ });
    child.stdin!.end(prompt);
    child.on('close', code => {
      clearTimeout(timer);
      if (aiCompleteChild === child) aiCompleteChild = null;
      // A failed run prints its reason ("Model … is not available") where the reply would go: never pass it on as code.
      const why = `${err}\n${out}`.split('\n').map(l => l.trim()).filter(Boolean).at(-1);
      if (child.killed) reject(new Error('Stopped'));
      else if (code !== 0) reject(new Error(why?.replace(/^Execution failed:\s*/i, '') || `GitHub Copilot exited with code ${code}`));
      else resolve(out.replace(/\s+$/, ''));
    });
    child.on('error', e => { clearTimeout(timer); reject(e); });
  });
}
const warmClaudeModel = (m: string | undefined) => m && CLAUDE_MODELS.includes(m) && m !== 'default' ? m : 'haiku';
// Starts Claude Code's suggestion process as soon as the user starts typing, so the first suggestion doesn't also wait
// the two or three seconds it takes to start. Nothing for other agents.
handle('ai:warm', (_e, { agent, model } = {}) => {
  if (agent !== 'claude') return;
  const bin = agentBins.get('claude');
  if (bin) warmClaude.warm(bin, warmClaudeModel(typeof model === 'string' ? model.trim().slice(0, 120) : undefined), root || boxDir());
});
handle('ai:complete', async (_e, { agent, model, prompt } = {}) => {
  const base = root || boxDir();
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 60000) throw new Error('The prompt must be text, up to 60,000 characters');
  if (typeof agent !== 'string' || (agent !== 'dsh' && !Object.hasOwn(COMMIT_WRITERS, agent))) throw new Error(`Unsupported agent: ${agent}`);
  const m = typeof model === 'string' && model.trim() ? model.trim().slice(0, 120) : undefined;
  if (agent === 'copilot') return copilotComplete(base, prompt, m);
  // Claude Code: one warm process (claudewarm.ts), under a second a suggestion instead of five or more.
  if (agent === 'claude') {
    const bin = agentBins.get('claude');
    if (!bin) throw new Error('Claude was not found');
    return warmClaude.ask(bin, warmClaudeModel(m), base, prompt);
  }
  const id = await writerFor(agent);
  if (!id) throw new Error('No AI agent is available');
  return COMMIT_WRITERS[id](base, prompt, id === agent ? m : undefined, undefined, true);
});
// GitHub Copilot's language server (copilotls.ts): fast ghost text, the way VS Code gets it. Its own GitHub sign-in.
const copilotLs = new CopilotLs({
  version: app.getVersion(),
  root: () => root || HOME,
  onAuth: a => win?.webContents.send('copilot:auth', a),
});
app.on('will-quit', () => copilotLs.stop());
handle('copilot:status', async () => {
  if (!copilotLs.installed) return { installed: false, status: 'NotInstalled' };
  const a = await copilotLs.status().catch((e: unknown) => ({ status: 'Error', user: undefined, error: e instanceof Error ? e.message : String(e) }));
  return { installed: true, ...a };
});
handle('copilot:signIn', () => copilotLs.signIn());
handle('copilot:signOut', () => copilotLs.signOut());
handle('copilot:inline', async (_e, o = {}) => {
  if (!root || typeof o.text !== 'string' || o.text.length > 2_000_000) return null;
  const file = resolveIn(String(o.path ?? ''));
  return copilotLs.inline({
    file, text: o.text, position: { line: Number(o.line) | 0, character: Number(o.character) | 0 },
    tabSize: Number(o.tabSize) || 4, insertSpaces: o.insertSpaces !== false, automatic: o.automatic !== false,
  });
});
handle('copilot:accepted', (_e, command) => copilotLs.accepted(command));
handle('copilot:models', () => copilotLs.models());
handle('copilot:setModel', (_e, id) => copilotLs.setModel(typeof id === 'string' ? id.slice(0, 120) : ''));
// The models this Copilot CLI offers, read from `copilot help config` once (its `model` entry lists them, one per line).
let copilotModelList: Promise<string[]> | null = null;
handle('ai:copilotModels', () => {
  const bin = agentBins.get('copilot');
  if (!bin) return [];
  copilotModelList ??= runCommitCli(bin, ['help', 'config'], root || boxDir(), '', out => out).then(text => {
    const at = text.indexOf('`model`:');
    if (at < 0) return [];
    const list: string[] = [];
    for (const line of text.slice(at).split('\n').slice(1)) {
      const m = /^\s*-\s*"([^"]+)"\s*$/.exec(line);
      if (!m) break;
      list.push(m[1]);
    }
    return list;
  }).catch(() => { copilotModelList = null; return []; });
  return copilotModelList;
});

/* ================= Sign in with GitHub / Google ================= */
// Client ids come from breeze.config.json in the project root, or from environment variables.
// A .env in the project root fills in environment variables; ones already set in the shell win.
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* no .env */ }
function authConfig() {
  let file: Loose = {};
  try { file = JSON.parse(fs.readFileSync(path.join(ROOT, 'breeze.config.json'), 'utf8')); } catch { /* not configured */ }
  return {
    github: { clientId: process.env.BREEZE_GITHUB_CLIENT_ID || file.github?.clientId || '' },
    google: {
      clientId: process.env.BREEZE_GOOGLE_CLIENT_ID || file.google?.clientId || '',
      clientSecret: process.env.BREEZE_GOOGLE_CLIENT_SECRET || file.google?.clientSecret || '',
    },
  };
}
let authAbort: AbortController | null = null;
const authEmit = (ev: Loose) => win?.webContents.send('auth:event', ev);
const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((res, rej) => {
  const t = setTimeout(res, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); rej(new Error('cancelled')); }, { once: true });
});

// Every account signed in on this computer is remembered; one of them is active.
// A signed-in account (GitHub or Google), as saved in the state file.
interface Account { provider: string; login: string; [key: string]: Loose }
const accountId = (u: Account) => `${u.provider}:${u.login}`;
function accountsState(): { accounts: Account[]; active: string | null } {
  const s = loadState();
  const accounts: Account[] = s.accounts || (s.user ? [s.user] : []);
  return { accounts, active: s.user ? accountId(s.user) : null };
}
function addAccount(user: Account): void {
  const { accounts } = accountsState();
  saveState({ user, accounts: [...accounts.filter(a => accountId(a) !== accountId(user)), user] });
}
// A saved sign-in and, for GitHub, its renewal details.
function forgetSignIn(id: string): void {
  setSecret(`token:${id}`, null);
  setSecret(`ghrefresh:${id}`, null);
  setSecret(`google:${id}`, null);
}
// Google: the access token (about an hour) and the refresh token, kept apart from `token:` so nothing that wants a
// GitHub token ever gets a Google one. Only collab sessions use it (the relay checks who you are with it).
interface GoogleSaved { access: string; refresh: string | null; expiresAt: number | null }
function saveGoogleToken(id: string, tok: Loose, keepRefresh: string | null = null): void {
  if (!tok?.access_token) return;
  const saved: GoogleSaved = {
    access: tok.access_token,
    refresh: tok.refresh_token || keepRefresh, // a renewal answer leaves the refresh token out: keep the old one
    expiresAt: tok.expires_in ? Date.now() + tok.expires_in * 1000 : null,
  };
  setSecret(`google:${id}`, JSON.stringify(saved));
}
// The Google account's access token, renewed first when it has expired or is about to. One renewal at a time.
const googleRefreshing = new Map<string, Promise<string | null>>();
async function googleToken(id: string): Promise<string | null> {
  let saved: GoogleSaved | null = null;
  try { saved = JSON.parse(getSecret(`google:${id}`) || 'null'); } catch { /* none saved */ }
  if (!saved?.access) return null; // signed in before Breeze kept Google tokens: a new sign-in is needed
  if (!saved.expiresAt || saved.expiresAt > Date.now() + 5 * 60 * 1000) return saved.access;
  if (!saved.refresh) return null;
  if (!googleRefreshing.has(id)) {
    const { clientId, clientSecret } = authConfig().google;
    const refresh = saved.refresh;
    googleRefreshing.set(id, (async () => {
      try {
        const r = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ client_id: clientId, ...(clientSecret ? { client_secret: clientSecret } : {}), grant_type: 'refresh_token', refresh_token: refresh }),
          signal: AbortSignal.timeout(15000),
        });
        const t = await r.json();
        if (t.access_token) { saveGoogleToken(id, t, refresh); return t.access_token as string; }
        if (t.error === 'invalid_grant') setSecret(`google:${id}`, null); // revoked or expired: sign in again
        return null;
      } catch { return null; } finally { googleRefreshing.delete(id); }
    })());
  }
  return googleRefreshing.get(id)!;
}
// GitHub can hand out user tokens that expire after eight hours, with a refresh token (good for six months) to get
// the next one. Both are kept, so the sign-in lasts as long as Breeze is used at least every six months.
function saveGithubToken(id: string, tok: Loose): void {
  setSecret(`token:${id}`, tok.access_token);
  setSecret(`ghrefresh:${id}`, tok.refresh_token ? JSON.stringify({
    refresh: tok.refresh_token,
    expiresAt: tok.expires_in ? Date.now() + tok.expires_in * 1000 : null,
  }) : null);
}
// The GitHub account's token, renewed first when it has expired or is about to. One renewal at a time per account:
// a refresh token works only once.
const ghRefreshing = new Map();
async function githubToken(id: string): Promise<string | null> {
  const token = getSecret(`token:${id}`);
  let meta = null;
  try { meta = JSON.parse(getSecret(`ghrefresh:${id}`) || 'null'); } catch { /* none saved */ }
  if (!meta?.refresh || (meta.expiresAt && meta.expiresAt > Date.now() + 5 * 60 * 1000)) return token;
  if (!ghRefreshing.has(id)) {
    const { clientId } = authConfig().github; // a device-flow token renews without the client secret
    ghRefreshing.set(id, (async () => {
      try {
        const r = await fetch('https://github.com/login/oauth/access_token', {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ client_id: clientId, grant_type: 'refresh_token', refresh_token: meta.refresh }),
          signal: AbortSignal.timeout(15000),
        });
        const t = await r.json();
        if (t.access_token) { saveGithubToken(id, t); return t.access_token; }
        // The refresh token itself is gone (unused for six months, or revoked): a new sign-in is needed.
        if (t.error === 'bad_refresh_token') { forgetSignIn(id); return null; }
        return token; // GitHub didn't answer properly: try the old token, and renew again next time
      } catch { return token; } finally { ghRefreshing.delete(id); }
    })());
  }
  return ghRefreshing.get(id);
}
handle('auth:user', () => loadState().user || null);
// /user only shows a public email; /user/emails (the user:email scope) has the primary one even when it's private.
async function githubEmail(token: string, signal?: AbortSignal): Promise<string | null> {
  try {
    const r = await fetch('https://api.github.com/user/emails', {
      signal, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'Breeze-IDE' },
    });
    if (!r.ok) return null;
    const list = await r.json();
    return (list.find((e: Loose) => e.primary) || list.find((e: Loose) => e.verified) || list[0])?.email || null;
  } catch { return null; }
}
// GitHub accounts signed in before Breeze asked /user/emails: look their email up once per run.
const emailLookedUp = new Set();
async function fillAccountEmails() {
  const missing = accountsState().accounts.filter(a => a.provider === 'GitHub' && !a.email && !emailLookedUp.has(accountId(a)));
  if (!missing.length) return;
  const found = new Map();
  await Promise.all(missing.map(async a => {
    emailLookedUp.add(accountId(a));
    const token = await githubToken(accountId(a));
    const email = token && await githubEmail(token);
    if (email) found.set(accountId(a), email);
  }));
  if (!found.size) return;
  const s = loadState(), { accounts } = accountsState();
  const withEmail = (a: Account) => (found.has(accountId(a)) ? { ...a, email: found.get(accountId(a)) } : a);
  saveState({ accounts: accounts.map(withEmail), user: s.user ? withEmail(s.user) : s.user });
}
handle('auth:accounts', async () => { await fillAccountEmails(); return accountsState(); });
handle('auth:switch', async (_e, id) => {
  const user = accountsState().accounts.find(a => accountId(a) === id);
  if (!user) throw new Error('That account is no longer signed in');
  saveState({ user });
  return user;
});
// Signs the active account out and switches to the next one, if any.
handle('auth:signOut', async () => {
  const { accounts, active } = accountsState();
  const rest = accounts.filter(a => accountId(a) !== active);
  const user = rest[0] || null;
  if (active) forgetSignIn(active);
  saveState({ accounts: rest, user });
  return user;
});
// Forgets one remembered account (and its saved sign-in). Removing the active one switches to the next.
handle('auth:remove', async (_e, id) => {
  const { accounts, active } = accountsState();
  if (!accounts.some(a => accountId(a) === id)) throw new Error('That account is no longer signed in');
  const rest = accounts.filter(a => accountId(a) !== id);
  const user = id === active ? rest[0] || null : loadState().user || null;
  forgetSignIn(id);
  saveState({ accounts: rest, user });
  return user;
});
handle('auth:cancel', () => { authAbort?.abort(); authAbort = null; });
handle('auth:start', (_e, provider) => {
  const cfg = authConfig();
  if (provider === 'GitHub' && !cfg.github.clientId) return { error: 'not-configured' };
  if (provider === 'Google' && !cfg.google.clientId) return { error: 'not-configured' };
  authAbort?.abort();
  const ac = new AbortController();
  authAbort = ac;
  (provider === 'GitHub' ? githubSignIn(cfg.github, ac.signal) : googleSignIn(cfg.google, ac.signal))
    .then(user => { addAccount(user); authEmit({ t: 'done', user }); }) // the new sign-in becomes the active account
    .catch(err => { if (!ac.signal.aborted) authEmit({ t: 'error', text: err.message }); })
    .finally(() => { if (authAbort === ac) authAbort = null; });
  return { started: true };
});

// GitHub device flow: the user types a short code on github.com; no client secret needed.
async function githubSignIn({ clientId }: { clientId: string }, signal: AbortSignal): Promise<Loose> {
  const post = async (url: string, body: Loose) => (await fetch(url, {
    method: 'POST', signal,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })).json();
  const dc = await post('https://github.com/login/device/code', { client_id: clientId, scope: 'read:user user:email repo' }); // repo: pull requests, and cloning or pushing private repositories
  if (dc.error) throw new Error(dc.error_description || dc.error);
  clipboard.writeText(dc.user_code); // here, not in the page: the browser opening next takes focus, and an unfocused page can't write the clipboard
  authEmit({ t: 'code', provider: 'GitHub', code: dc.user_code, uri: dc.verification_uri });
  openInBrowser(dc.verification_uri);
  const deadline = Date.now() + (dc.expires_in || 900) * 1000;
  // Ask GitHub every few seconds until the user has entered the code.
  const poll = async (interval: number): Promise<Loose> => {
    if (Date.now() > deadline) throw new Error('The code expired. Try again.');
    await sleep(interval, signal);
    const t = await post('https://github.com/login/oauth/access_token', {
      client_id: clientId, device_code: dc.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    });
    if (t.access_token) return t;
    if (t.error === 'slow_down') return poll(interval + 5000);
    if (t.error === 'authorization_pending') return poll(interval);
    throw new Error(t.error_description || t.error);
  };
  const tok = await poll((dc.interval || 5) * 1000);
  const token = tok.access_token;
  const ur = await fetch('https://api.github.com/user', {
    signal, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'Breeze-IDE' },
  });
  if (!ur.ok) throw new Error('GitHub signed you in but did not share your profile. Try again.');
  const u = await ur.json();
  const user = { provider: 'GitHub', name: u.name || u.login, login: u.login, email: u.email || await githubEmail(token, signal), avatar: u.avatar_url || null };
  saveGithubToken(accountId(user), tok);
  return user;
}

// Google: authorization code + PKCE through a one-shot loopback server on 127.0.0.1.
// The page the browser lands on after Google: Breeze's look, with Unbounded headings and Instrument Sans text.
const PAGE_ICON = {
  ok: '<path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  fail: '<path d="M12 7.5v5.5M12 16.5v.01" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
};
// The Breeze IDE wordmark is inlined so the one-shot server needs no asset route.
let wordmarkUri: string | null = null;
function wordmarkSrc() {
  if (wordmarkUri === null) {
    try { wordmarkUri = `data:image/png;base64,${fs.readFileSync(path.join(ROOT, 'assets', 'brand', 'BreezeCode.png')).toString('base64')}`; } catch { wordmarkUri = ''; }
  }
  return wordmarkUri;
}
// The tab Google lands on after sign-in: the design system's tokens and type, on the signature sky (launch.css).
// The swirl, inlined as SVG (fill: currentColor) for the same reason.
let swirlSvg: string | null = null;
function swirlMarkup() {
  if (swirlSvg === null) {
    try { swirlSvg = fs.readFileSync(path.join(ROOT, 'assets', 'brand', 'Agent.svg'), 'utf8').replace('<svg ', '<svg aria-hidden="true" '); } catch { swirlSvg = ''; }
  }
  return swirlSvg;
}
function googleRedirectPage(ok: boolean): string {
  const title = ok ? 'You’re signed in' : 'Sign-in didn’t finish';
  const text = ok ? 'Breeze Code has your account now. You can close this tab.' : 'Nothing was changed. Close this tab and try again from Breeze Code.';
  const logo = wordmarkSrc();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Breeze Code</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500&family=Instrument+Sans:wght@400..700&display=swap" rel="stylesheet">
<style>
  :root { color-scheme: light; --bg: #ffffff; --raised: #ffffff; --line-hi: #d0d0d0; --line-strong: #858585; --text: #141414; --text-2: #505050;
    --blue: #005eff; --blue-hover: #004ee0; --on-blue: #ffffff; --tone: ${ok ? '#0f7a41' : '#c9272d'}; --tone-soft: ${ok ? '#e6f5ec' : '#fdecec'};
    --shadow-pop: 0 16px 40px -14px rgba(0,0,0,.24); --sky-fade: 1; }
  * { box-sizing: border-box; corner-shape: squircle; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; color: var(--text); font: 400 13px/20px "Instrument Sans", "Google Sans", "Segoe UI", system-ui, sans-serif;
    background:
      linear-gradient(to bottom, var(--bg) 30%, color-mix(in srgb, var(--bg) 70%, transparent) 62%, transparent 100%),
      radial-gradient(60% 55% at 12% 8%, #b9dcff 0%, transparent 70%),
      radial-gradient(55% 60% at 92% 96%, #a9d1fb 0%, transparent 70%),
      radial-gradient(45% 40% at 18% 92%, #7a5cff 0%, transparent 70%),
      linear-gradient(125deg, #8fc3ff 0%, #2f6bff 34%, #1f4dff 55%, #3d7bff 78%, #9cc9f7 100%) fixed; }
  .card { width: min(400px, 100%); display: grid; justify-items: center; gap: 8px; padding: 32px 24px 24px; text-align: center; border-radius: 18px;
    border: 1px solid var(--line-hi); background: var(--raised); box-shadow: var(--shadow-pop); animation: open .4s cubic-bezier(.32,.72,0,1); }
  .card > * { animation: words .3s .12s cubic-bezier(.32,.72,0,1) both; }
  .badge { width: 40px; height: 40px; margin-bottom: 8px; border-radius: 12px; display: grid; place-items: center; color: var(--tone); background: var(--tone-soft); }
  .swirl { width: 48px; height: 42px; margin-bottom: 8px; color: var(--text); }
  .swirl svg { display: block; width: 100%; height: 100%; }
  .badge path { stroke-dasharray: 20; stroke-dashoffset: 20; animation: draw .4s .35s ease-out forwards; }
  h1 { margin: 0; font: 500 22px/30px Unbounded, "Google Sans", "Instrument Sans", sans-serif; letter-spacing: -.015em; }
  p { margin: 0; color: var(--text-2); text-wrap: pretty; }
  .btn { display: inline-flex; align-items: center; justify-content: center; height: 32px; margin-top: 16px; padding: 0 12px; border-radius: 12px;
    background: var(--blue); color: var(--on-blue); font-weight: 500; text-decoration: none; transition: background .15s ease; }
  .btn:hover { background: var(--blue-hover); }
  .btn:focus-visible { outline: 2px solid var(--line-strong); outline-offset: 2px; }
  .brand { margin-top: 16px; }
  .brand img { display: block; height: 16px; width: auto; opacity: .6; }
  .brand img { filter: invert(1); }
  @keyframes open { from { opacity: 0; transform: translateY(8px) scale(.98); } }
  @keyframes words { from { opacity: 0; } }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  @media (prefers-reduced-motion: reduce) { *, *::before { animation: none !important; } .badge path { stroke-dashoffset: 0; } }
</style></head><body>
<main class="card">
  ${ok && swirlMarkup() ? `<div class="swirl">${swirlMarkup()}</div>` : `<div class="badge"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">${ok ? PAGE_ICON.ok : PAGE_ICON.fail}</svg></div>`}
  <h1>${title}</h1>
  <p>${text}</p>
  ${ok ? '<a class="btn" href="breeze://">Back to Breeze Code</a>' : ''}
  <div class="brand">${logo ? `<img src="${logo}" alt="Breeze Code">` : 'Breeze Code'}</div>
</main></body></html>`;
}
function waitForGoogleCode({ clientId, challenge, state }: { clientId: string; challenge: string; state: string }, signal: AbortSignal): Promise<{ code: string; redirect: string }> {
  return new Promise((res, rej) => {
    let redirect = '';
    const server = http.createServer((req, resp) => {
      const u = new URL(req.url!, 'http://127.0.0.1');
      if (u.pathname !== '/') { resp.writeHead(404).end(); return; }
      const ok = u.searchParams.get('state') === state && u.searchParams.get('code');
      resp.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(googleRedirectPage(!!ok));
      server.close();
      if (ok) res({ code: u.searchParams.get('code')!, redirect });
      else rej(new Error(u.searchParams.get('error') || 'Sign-in did not finish'));
    });
    server.listen(0, '127.0.0.1', () => {
      redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      auth.search = new URLSearchParams({
        client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: 'openid email profile',
        // offline + consent: Google hands out a refresh token every time, so a collab session can renew the hour-long token.
        access_type: 'offline', code_challenge: challenge, code_challenge_method: 'S256', state, prompt: 'select_account consent',
      }).toString();
      openInBrowser(auth.href);
      authEmit({ t: 'waiting', provider: 'Google' });
    });
    signal.addEventListener('abort', () => { server.close(); rej(new Error('cancelled')); }, { once: true });
  });
}
async function googleSignIn({ clientId, clientSecret }: { clientId: string; clientSecret?: string }, signal: AbortSignal): Promise<Loose> {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');
  const { code, redirect } = await waitForGoogleCode({ clientId, challenge, state }, signal);
  const tr = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code, client_id: clientId, ...(clientSecret ? { client_secret: clientSecret } : {}),
      code_verifier: verifier, redirect_uri: redirect, grant_type: 'authorization_code',
    }),
  });
  const tok = await tr.json();
  if (!tr.ok) throw new Error(tok.error_description || tok.error || 'Google did not accept the sign-in');
  const ur = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { signal, headers: { Authorization: `Bearer ${tok.access_token}` } });
  if (!ur.ok) throw new Error('Google signed you in but did not share your profile. Try again.');
  const u = await ur.json();
  const user = { provider: 'Google', name: u.name || u.email, login: u.email, email: u.email || null, avatar: u.picture || null };
  saveGoogleToken(accountId(user), tok);
  return user;
}

/* ================= Vibe Mode: social feeds ================= */
// Feeds live in their own browser session (persist:vibe), apart from the app. Signing in happens on the
// site itself in a Breeze window; Breeze only checks whether a sign-in cookie exists.
const VIBE_PARTITION = 'persist:vibe';
interface VibeSite { name: string; url: string; cookie: [string, string]; domains: string[] }
const VIBE_SITES: Record<string, VibeSite> = {
  instagram: { name: 'Instagram Reels', url: 'https://www.instagram.com/reels/', cookie: ['instagram.com', 'sessionid'], domains: ['instagram.com'] },
  facebook: { name: 'Facebook Reels', url: 'https://www.facebook.com/reel/', cookie: ['facebook.com', 'c_user'], domains: ['facebook.com'] },
};
let vibeView: WebContentsView | null = null;
let vibeSessionReady = false;
function vibeSite(id: string): VibeSite {
  const site = Object.hasOwn(VIBE_SITES, id) ? VIBE_SITES[id] : null;
  if (!site) throw new Error('Unknown feed');
  return site;
}
// Some sites refuse sign-in from embedded browsers, so the feed session presents a plain Chrome user agent.
function vibeSession() {
  const ses = session.fromPartition(VIBE_PARTITION);
  if (!vibeSessionReady) {
    const ua = ses.getUserAgent().split(' ').filter(t => !t.startsWith('Electron/') && !t.startsWith(`${app.getName()}/`)).join(' ');
    ses.setUserAgent(ua);
    // Fullscreen video is fine; cameras, microphones, location and notifications are not.
    ses.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'fullscreen'));
    vibeSessionReady = true;
  }
  return ses;
}
// The same Chrome, presenting as Chrome on an Android phone (keeps the real version number).
const mobileUserAgent = (ua: string) => ua.replace(/\([^)]*\)/, '(Linux; Android 14; Pixel 8)').replace(/ Safari\//, ' Mobile Safari/');
const feedPrefs = () => ({ session: vibeSession(), sandbox: true, contextIsolation: true, nodeIntegration: false });
// Feed pages may only load https; links that open new windows load in place.
function guardFeed(wc: WebContents): void {
  wc.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) wc.loadURL(url).catch(logError('feed popup'));
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith('https://')) e.preventDefault(); });
}
// Instagram's desktop Reels page sizes its cards to the media instead of the
// embedded view.  In a phone-shaped Vibe frame that leaves enough space for a
// second reel to peek through below the current one.  Keep the page's actual
// reel cards viewport-sized and make its scroll areas snap between them.
function keepInstagramReelsFullscreen(wc: WebContents): void {
  wc.once('did-finish-load', () => {
    if (!wc.getURL().startsWith('https://www.instagram.com/')) return;
    wc.executeJavaScript(`(() => {
      const viewport = () => Math.max(document.documentElement.clientHeight, window.innerHeight);
      const containsOneVideo = el => el.querySelectorAll('video').length === 1;
      const reelCard = video => {
        let el = video.parentElement;
        let fallback = null;
        while (el && el !== document.body) {
          if (containsOneVideo(el)) {
            fallback = el;
            if (el.matches('article')) return el;
            const parent = el.parentElement;
            if (parent && parent.querySelectorAll('video').length > 1) return el;
          }
          el = el.parentElement;
        }
        return fallback;
      };
      const apply = () => {
        for (const video of document.querySelectorAll('video')) {
          const card = reelCard(video);
          if (!card) continue;
          card.style.minHeight = viewport() + 'px';
          card.style.scrollSnapAlign = 'start';
          card.style.scrollSnapStop = 'always';
          for (let el = card.parentElement; el && el !== document.body; el = el.parentElement) {
            const style = getComputedStyle(el);
            if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
              el.style.scrollSnapType = 'y mandatory';
              break;
            }
          }
        }
      };
      apply();
      let scheduled = false;
      new MutationObserver(() => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => { scheduled = false; apply(); });
      }).observe(document.documentElement, { childList: true, subtree: true });
      addEventListener('resize', apply, { passive: true });
    })()`).catch(logError('reels layout'));
  });
}
async function signedIn(id: string): Promise<boolean> {
  const [domain, name] = vibeSite(id).cookie;
  const cookies = await vibeSession().cookies.get({ domain, name });
  return cookies.length > 0;
}

handle('vibe:status', async () => {
  const ids = Object.keys(VIBE_SITES);
  const states = await Promise.all(ids.map(signedIn));
  return Object.fromEntries(ids.map((id, i) => [id, states[i]]));
});
// Feed pages scroll without the default scrollbar.
const hideScrollbars = (wc: WebContents) => wc.on('dom-ready', () => {
  wc.insertCSS('::-webkit-scrollbar { display: none !important; } html { scrollbar-width: none !important; }').catch(logError('feed css'));
});
// Signing in to a feed: the site opens in a rounded view inside the Breeze window, over the renderer's blurred
// backdrop (renderer passes the frame's bounds). Resolves with the sign-in state once the renderer closes it.
let connectView: WebContentsView | null = null;
let connectDone: (() => void) | null = null;
function closeConnect() {
  if (connectView) {
    win?.contentView.removeChildView(connectView);
    connectView.webContents.close();
    connectView = null;
  }
  const done = connectDone; connectDone = null; done?.();
}
handle('vibe:connect', (_e, id, bounds) => {
  const site = vibeSite(id);
  if (!win) return false;
  closeConnect();
  connectView = new WebContentsView({ webPreferences: feedPrefs() });
  connectView.setBorderRadius(14);
  connectView.setBackgroundColor('#1d1d1f');
  guardFeed(connectView.webContents);
  hideScrollbars(connectView.webContents);
  win.contentView.addChildView(connectView);
  connectView.setBounds(toBounds(bounds));
  connectView.webContents.loadURL(site.url).catch(logError('connect'));
  return new Promise(resolve => { connectDone = () => signedIn(id).then(resolve, () => resolve(false)); });
});
handle('vibe:connectBounds', (_e, bounds) => connectView?.setBounds(toBounds(bounds)));
handle('vibe:connectClose', () => closeConnect());
// Forgets the site's sign-in by removing its cookies from the feed session.
handle('vibe:disconnect', async (_e, id) => {
  const ses = vibeSession();
  const lists = await Promise.all(vibeSite(id).domains.map(domain => ses.cookies.get({ domain })));
  await Promise.all(lists.flat().map(c => ses.cookies.remove(`https://${(c.domain ?? '').replace(/^\./, '')}${c.path}`, c.name)));
});
const toBounds = (b: Loose) => ({ x: Math.round(b.x), y: Math.round(b.y), width: Math.max(1, Math.round(b.width)), height: Math.max(1, Math.round(b.height)) });
// Lays the live feed over the renderer's 9:16 frame.
handle('vibe:show', (_e, id, bounds) => {
  const site = vibeSite(id);
  if (!win) return;
  if (!vibeView) {
    vibeView = new WebContentsView({ webPreferences: feedPrefs() });
    vibeView.setBorderRadius(16);
    vibeView.setBackgroundColor('#1d1d1f');
    guardFeed(vibeView.webContents);
    hideScrollbars(vibeView.webContents);
    win.contentView.addChildView(vibeView);
  }
  vibeView.setBounds(toBounds(bounds));
  // In a phone-shaped frame the desktop Reels pages shrink the video into a small card with empty space around it;
  // as a phone browser they get their full-bleed mobile layout. Only the feed view does this, not the sign-in window.
  vibeView.webContents.setUserAgent(mobileUserAgent(vibeSession().getUserAgent()));
  if (id === 'instagram') keepInstagramReelsFullscreen(vibeView.webContents);
  vibeView.webContents.loadURL(site.url).catch(logError('feed'));
});
handle('vibe:bounds', (_e, bounds) => vibeView?.setBounds(toBounds(bounds)));
handle('vibe:mute', (_e, muted) => vibeView?.webContents.setAudioMuted(!!muted));
// Closing the view also stops its video and sound.
handle('vibe:hide', () => {
  if (!vibeView) return;
  win?.contentView.removeChildView(vibeView);
  vibeView.webContents.close();
  vibeView = null;
});

/* ================= Discord Rich Presence ================= */
// Talks to the Discord app on this computer. It needs the id of a Discord application (made once at
// https://discord.com/developers/applications); the id is public, not a secret.
import { DiscordRpc, DiscordPresence } from './discord';
const DEFAULT_DISCORD_CLIENT_ID = '';
function discordClientId() {
  let file: Loose = {};
  try { file = JSON.parse(fs.readFileSync(path.join(ROOT, 'breeze.config.json'), 'utf8')); } catch { /* not configured */ }
  return String(process.env.BREEZE_DISCORD_CLIENT_ID || file.discord?.clientId || DEFAULT_DISCORD_CLIENT_ID).trim();
}
const discord = new DiscordPresence(() => new DiscordRpc(discordClientId()), { onError: logError('discord') });
// Language icons Discord fetches itself (PNG, square, same look as the Java cup in IntelliJ's presence).
const DISCORD_ICON_URL = (key: string) => `https://raw.githubusercontent.com/leonardssh/vscord/main/assets/icons/${key}.png`;
// The corner badge is a link too, so it shows without uploading art to the Discord application.
const DISCORD_LOGO_URL = 'https://breezecode.site/favicon-192.png';
// Developer mode's flipped logo, straight from the repository (it shows once IconDev.png is on main).
const DISCORD_DEV_LOGO_URL = 'https://raw.githubusercontent.com/itsphatto/BreezeCode/main/assets/brand/IconDev.png';
// The button under the presence card.
const DISCORD_GET_URL = 'https://breezecode.site';
const discordText = (s: unknown, max = 120) => (typeof s === 'string' && s.trim() ? s.trim().slice(0, max) : undefined);
handle('discord:set', async (_e, a) => {
  if (!/^\d{15,22}$/.test(discordClientId())) throw new Error('Discord presence needs a Discord application id. Add "discord": { "clientId": "…" } to breeze.config.json or set BREEZE_DISCORD_CLIENT_ID.');
  // With a language icon it takes the big picture and the Breeze logo sits in its corner, like other editors.
  const icon = typeof a?.icon === 'string' && /^[a-z0-9][a-z0-9-]{0,29}$/.test(a.icon) ? a.icon : null;
  const logo = a?.dev ? DISCORD_DEV_LOGO_URL : DISCORD_LOGO_URL;
  const images = icon
    ? { largeImageKey: DISCORD_ICON_URL(icon), largeImageText: discordText(a?.lang) || icon, smallImageKey: logo, smallImageText: 'Breeze Code' }
    : { largeImageKey: a?.dev ? DISCORD_DEV_LOGO_URL : 'breeze', largeImageText: 'Breeze Code' };
  const user = await discord.set({
    details: discordText(a?.details), state: discordText(a?.state), startTimestamp: Number(a?.start) || undefined, ...images,
    buttons: [{ label: 'Get Breeze Code', url: DISCORD_GET_URL }],
  });
  return { user: user?.global_name || user?.username || null };
});
handle('discord:clear', async () => { discord.clear(); });
app.on('before-quit', () => discord.close());

/* ================= Collaborative sessions ================= */
// Share the open folder with other Breeze users through the relay (relay/, collab.relayUrl), or join someone's session
// from a breeze://join/<id> link. The session logic is in collabmain.ts and collabsession.ts.
import { registerCollab, inviteFrom } from './collabmain';
function collabRelayUrl(): string {
  let file: Loose = {};
  try { file = JSON.parse(fs.readFileSync(path.join(ROOT, 'breeze.config.json'), 'utf8')); } catch { /* not configured */ }
  return String(process.env.BREEZE_COLLAB_RELAY_URL || file.collab?.relayUrl || '').trim();
}
const collab = registerCollab({
  handle, win: () => win, root: () => root, relayUrl: collabRelayUrl, ignoredDirs: IGNORED_DIRS,
  // The relay checks the token with GitHub or Google and keeps only the public profile.
  signIn: async () => {
    const u = loadState().user as Account | undefined;
    if (!u) return null;
    if (u.provider === 'Google') {
      const token = await googleToken(accountId(u));
      if (!token) return null;
      return { provider: 'google', token, user: { provider: 'google', login: String(u.login).toLowerCase(), name: u.name || u.login, avatar: u.avatar || '' } };
    }
    if (u.provider !== 'GitHub') return null;
    const token = await githubToken(accountId(u));
    if (!token) return null;
    return { provider: 'github', token, user: { provider: 'github', login: u.login, name: u.name || u.login, avatar: u.avatar || '' } };
  },
});
collabFilesChanged = collab.filesChanged;
// Versions up to 1.2.9 left a debug log of every session message in the temp folder, with no limit on its size.
fs.rm(path.join(os.tmpdir(), 'breeze-collab.log'), { force: true }, () => {});
// breeze:// links open Breeze (the installer registers the scheme too; this covers dev runs and portable copies).
if (process.defaultApp) app.setAsDefaultProtocolClient('breeze', process.execPath, [path.resolve(process.argv[1] ?? '.')]);
else app.setAsDefaultProtocolClient('breeze');
{
  const startInvite = inviteFrom(process.argv);
  if (startInvite) collab.invite(startInvite);
}
app.on('open-url', (e, url) => {
  const id = inviteFrom([url]);
  if (!id) return;
  e.preventDefault();
  collab.invite(id);
  if (win) { showMain(); win.focus(); }
});
