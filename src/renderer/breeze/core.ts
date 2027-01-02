/* Breeze Code — renderer logic.
   Files, search, terminal and agent detection are real in the desktop app (main.js + preload.js).
   Opened in a plain browser, a small in-memory demo project stands in for the disk.
   Agent conversations, checkpoints and collaboration are still simulated.

   The renderer is the files in this folder, one per feature, loaded in order as classic scripts by breeze.html
   (after editcore.js and codeview.js). They share one global scope: no imports or exports. Code that runs while a
   file loads can only use what that file and the ones before it declare; that includes a promise callback (.then, or
   code after an await) started during loading, which can run before the next file does. Event handlers, timers and
   anything run from boot() in init.ts can use every file. This file holds the shared types and helpers. */

/* ================= Types ================= */
type TimeoutId = ReturnType<typeof setTimeout>;
type IntervalId = ReturnType<typeof setInterval>;
type AgentKey = 'assistant' | 'planner' | 'builder';
type AgentStatus = 'idle' | 'working' | 'waiting' | 'done';

interface Agent {
  name: string;
  letter: string;
  tint: string;   // colour class suffix, see .tint-* in breeze.css
  model: string;
  status: AgentStatus;
  task: string;
  used: number;
  agentId?: string;   // the agent (Codex, Claude Code…) that last took this role; the card wears its name and logo
}
interface User { name: string; provider: string; login?: string; email?: string | null; avatar?: string | null; }
type AgentMode = 'plan' | 'build' | 'ask';
// 'tests': test results from a command's output (main/testresults.ts); a failure's file is in the project.
interface TestFailure { name: string; error: string; file?: string; line?: number; }
// 'image': a picture the agent shows (`url` a file address, `path` set when it is in the open project).
// An agent's question for the user (the 'question' event) and what its card sends back; null means skipped.
interface AskOption { label: string; description?: string; }
interface AskReply { picked: string[]; other: string; }
interface AgentEvent { resetsAt?: number; t: 'session' | 'approve' | 'question' | 'question-end' | 'image' | 'tests' | 'draft' | 'opening' | 'text' | 'plan' | 'tool' | 'file' | 'note' | 'error' | 'done' | 'auth' | 'auth-required' | 'crossing' | 'team-done' | 'relay' | 'written' | 'refused' | 'ctx' | 'todo' | 'subagent' | 'move' | 'model'; id?: string; model?: string; text?: string; kind?: string; label?: string; path?: string; hint?: string; ok?: boolean; stopped?: boolean; cost?: number; ms?: number; tokens?: number; url?: string; command?: string; agent?: string; owner?: string; blocked?: boolean; created?: boolean; written?: boolean; error?: string; teamId?: string; changed?: string[]; notes?: Record<string, Record<string, string>>; skipped?: string[]; from?: string; to?: string; diff?: string; note?: string; question?: string; options?: AskOption[]; multiSelect?: boolean; plan?: string; name?: string; caption?: string; runner?: string; passed?: number; failed?: number; skippedCount?: number; failures?: TestFailure[]; used?: number; window?: number; todos?: { text: string; status: 'pending' | 'in_progress' | 'completed' }[]; running?: boolean; }
// Agent teams: one prompt, several agents building in parallel (main process: team.js).
// Skills view (main/skills.js): a skill is a folder with a SKILL.md; `id` is that folder.
interface AgentSkill { id: string; file: string; folder: string; name: string; description: string; agent: string; scope: 'user' | 'plugin' | 'synced' | 'builtin'; removable: boolean; plugin?: string; agents?: string[]; }
// `synced`: from the user's Claude account, which turns it on and off (no switch here).
interface AgentPlugin { id: string; name: string; marketplace: string; version: string; description: string; enabled: boolean; synced: boolean; skills: AgentSkill[]; }
// MCP servers (main/mcp.js): `breeze` ones are connected here and handed to Claude Code runs; `claude` ones are
// set up in Claude Code itself (scope user, local or project) and only shown.
interface McpServer { name: string; type: 'stdio' | 'http'; detail: string; scope?: 'user' | 'local' | 'project'; }
// `builtIn`: Breeze's own server, which every run gets and nobody can disconnect.
interface McpList { breeze: McpServer[]; claude: McpServer[]; builtIn?: McpServer[]; }
interface McpInput { name: string; type: 'stdio' | 'http'; command?: string; env?: string; url?: string; headers?: string; }
// A skill's `agents`: every agent that has it (Breeze links each skill into every agent's folder).
interface SkillList { skills: AgentSkill[]; plugins: AgentPlugin[]; }
interface TeamParse { shared: string; tasks: { agentId: string; text: string }[]; unknown: string[]; }
interface TeamClaimResult { teamId: string; claims: Record<string, string[]>; clashes: { path: string; agents: string[] }[]; failed: string[]; sessions: Record<string, string>; }
interface AuthEvent { t: 'code' | 'waiting' | 'done' | 'error'; provider?: string; code?: string; uri?: string; user?: User; text?: string; }
interface GitFile { path: string; x: string; y: string; }
interface GitStatus { repo: boolean; branch?: string; upstream?: string; ahead?: number; behind?: number; incoming?: string[]; hasCommits?: boolean; hasRemote?: boolean; files?: GitFile[]; ignored?: string[]; }
interface GitCommit { hash: string; parents: string[]; author: string; when: string; refs: string[]; subject: string; }
interface GitCommitDetail { hash: string; author: string; email: string; when: string; message: string; files: { path: string; added: number; removed: number }[]; }
// GitHub pull requests (main/github.js). Every call resolves to a GhResult and never rejects; `error` is a GithubError
// code ('reauth', 'forbidden', 'not-found', 'not-mergeable', 'head-changed', 'rate-limit', 'http'), why there is no
// GitHub to ask ('signed-out', 'not-github', 'no-remote'), or 'invalid' for arguments main refused. A 'rate-limit'
// carries resetAt: when the limit lifts, in epoch seconds (null when GitHub didn't say).
interface GhPull {
  number: number; title: string; author: string; avatar: string;
  head: { ref: string; label: string; sha: string; repo: string | null };
  base: string; draft: boolean; commits?: number;
  mergeable: boolean | null; mergeableState: string; // 'clean', 'dirty' (conflicts), 'blocked', 'unknown'…
  url: string; createdAt: string;
}
interface GhCommit { sha: string; message: string; author: string; avatar: string | null; date: string | null; }
interface GhComment { id: number; author: string; avatar: string | null; body: string; createdAt: string | null; url: string; }
interface GhFile { path: string; previous: string | null; status: string; additions: number; deletions: number; patch: string | null; }
type GhResult<T> = { ok: true; data: T } | { ok: false; error: string; message?: string; resetAt?: number | null };
// A year of GitHub contributions: weeks run Sunday to Saturday (the first and last can be short); level is 0–4.
// year: the calendar year shown, or null for the last twelve months; years: every year the account has contributions in, newest first.
interface GhContributions { login: string; total: number; year: number | null; years: number[]; weeks: { date: string; count: number; level: number }[][]; }
// partial: asking GitHub for each pull request's details stopped early (a rate limit or an expired sign-in), so some
// rows may still read "checking".
interface GhPullList { owner: string; repo: string; pulls: GhPull[]; partial?: 'rate-limit' | 'reauth' | null; }

// A pull request's conflicts being resolved in a separate worktree (main/prconflict.js). For a 'text' file `ours` is the
// pull request's version, `theirs` the base branch's; null means that side deleted it. `merged` is the file with
// conflict markers. A 'binary' file (not UTF-8 text) is never decoded: ours, theirs and merged are null, hasOurs /
// hasTheirs say which sides have it, and it is resolved by keeping one side or deleting it.
interface ConflictFile {
  path: string; kind: 'text' | 'binary';
  ours: string | null; theirs: string | null; merged: string | null;
  hasOurs: boolean; hasTheirs: boolean;
}
interface ConflictSession { id: string; number: number; base: string; headRef: string; clean: boolean; files: ConflictFile[]; }
// Main's gittrust.ts: what in a repository's own config and hooks can run programs. needed false: nothing to ask.
interface GitTrustItem { kind: 'config' | 'hook'; where: string; name: string; detail: string }
interface GitTrustInfo { needed: boolean; fingerprint?: string; unreadable?: string | null; items?: GitTrustItem[]; more?: number }
// A text file's result (null deletes it), or a binary file's choice.
type ConflictResult = { path: string; text: string | null } | { path: string; choice: 'ours' | 'theirs' | 'delete' };
// How finishing went: stage 'commit' means nothing was committed (the page stays editable), 'push' that the resolution
// is committed in the worktree and finishing again only retries the push.
type ConflictFinish = { ok: true } | { ok: false; stage: 'commit' | 'push'; message: string };

interface DirEntry { name: string; dir: boolean; }
interface FileRead { text?: string; docFile?: boolean; binary?: boolean; tooLarge?: boolean; image?: boolean; video?: boolean; pdf?: boolean; size: number; }
type NbMessage = { id: string } & (
  | { type: 'stream'; name: string; text: string }
  | { type: 'display' | 'result'; data: Record<string, string> }
  | { type: 'error'; ename: string; evalue: string; traceback: string[] }
  | { type: 'done'; count?: number });
interface Diag { line: number; col: number; len: number; msg: string; sev?: number; } // sev 2: a warning
type SyntaxResult = { ok: true } | (Diag & { eof?: boolean }) | null;
// `movedFrom`: where the folder was before it was renamed or moved, since it was last opened (main's projectmove.ts).
// solo: a file was opened on its own; root is just its folder, so the tree lists only the open files.
// noFolder: the "No Folder" folder (main's noFolderDir), opened by Home's Agent Board button.
interface RootInfo { root: string; name: string; solo?: boolean; noFolder?: boolean; movedFrom?: string[]; }
// A folder opened from Explorer's "Open with Breeze Code", with the file that was right-clicked (project-relative).
interface LaunchInfo extends RootInfo { open: string | null; launched: true; }
interface SearchHit { path: string; line: number; col: number; text: string; }
interface DetectedAgent { id: string; name: string; vendor: string; url: string; found: boolean; path: string | null; version: string | null; api?: boolean; models?: string[]; install?: string | null;
  // A cloud API agent (Gemini, OpenRouter, DeepSeek): where to get a key, the Setup card's line, and who bills the usage.
  keyUrl?: string; sub?: string; billedBy?: string | null;
  off?: boolean; } // the user removed the local server: Breeze doesn't look for it until it is connected again
// Tokens each agent used this month (counted by Breeze), and the plan windows the agent itself reports (percent used).
interface LimitWindow { label: string; used: number; resetsAt: number | null; }
interface AgentUsage { usage: Record<string, number>; limits: Record<string, LimitWindow[]>; notes: Record<string, string | null>; }
// The last days of each agent's tokens by kind ("other" when the kind isn't known), its tool calls and last use (ms).
// cost: what the day's tokens would cost at API list prices (USD); 0 for an agent that isn't `priced`. unpriced: tokens
// from a model with no known price, left out of the cost.
interface TokenDay { input: number; output: number; cacheWrite: number; cacheRead: number; other: number; cost?: number; }
interface ChatLogInfo { agent: 'claude' | 'codex'; session: string; title: string; at: number; cwd: string | null }
interface ChatLogMsg { role: 'user' | 'agent'; text: string; at: number }
interface AgentHistory { from: string; days: number; agents: Record<string, { days: Record<string, TokenDay>; tools: number; last: number; priced?: boolean; unpriced?: number }>; }
interface Completion { text: string; dir: boolean; }
interface DetectedTool { id: string; name: string; found: boolean; version: string | null; optional?: boolean; hint?: string | null; cmd?: string | null; url?: string | null; }
interface Detection { agents: DetectedAgent[]; tools: DetectedTool[]; servers?: DetectedTool[]; platform: string; demo?: boolean; }
interface Rect { x: number; y: number; width: number; height: number; }
interface DiscordActivity { details?: string; state?: string; start?: number; icon?: string; lang?: string; dev?: boolean; }
interface RecentFolder { path: string; name: string; place?: string; file?: boolean; openedAt?: number | null; missing?: boolean; }
interface LiveStatus { available: boolean; running: boolean; url: string; }

// Language server answers (main/lsp.js).
interface LspOpen { available: boolean; install?: string | null; error?: string; }
interface LspCompletion { label: string; kind: number; detail: string; sort: string; filter: string; insert: string; from: { line: number; character: number } | null; }
interface LspLocation { path: string | null; file: string; line: number; col: number; len: number; text?: string; }
interface LspEdit { start: { line: number; character: number }; end: { line: number; character: number }; text: string; }
// Something a file declares (a class, a function…), and how deep it sits in the others. Lines and columns from 0.
interface LspSymbol { name: string; kind: number; line: number; col: number; len: number; depth: number; parent: string; }
// The call the caret is in; start and end mark the parameter being typed in `label`. `more`: other overloads.
interface LspSignature { label: string; start: number; end: number; doc: string; more: number; }
// A code action offered by the server; `disabled` says why it can't run here.
interface LspAction { id: number; title: string; kind: string; disabled: string | null; preferred: boolean; }
// What a code action changes: edits per file, files to create first, and changes left out (outside the folder).
interface LspFileEdits { edits: Record<string, LspEdit[]>; create: string[]; skipped: number; }

// The debugger (main/debug.js): one session, Python or JavaScript/TypeScript.
interface Bp { line: number; enabled: boolean; condition?: string; hitCondition?: string; logMessage?: string; } // line is 1-based
interface DebugFrame { id: number; name: string; file: string | null; line: number; col: number; } // file project-relative, null for internals
interface DebugValue { name: string; value: string; type: string; ref: number; } // ref > 0 = expandable
type DebugState = 'starting' | 'running' | 'paused' | 'stopped';
type DebugEvent =
  | { type: 'state'; state: DebugState }
  | { type: 'paused'; reason: string; frames: DebugFrame[]; exception?: string }
  | { type: 'output'; stream: 'stdout' | 'stderr' | 'console'; text: string }
  | { type: 'breakpoints'; file: string; lines: number[] } // verified lines
  | { type: 'exited'; code: number | null }
  | { type: 'error'; message: string; hint?: 'install-debugpy' | 'install-dlv' | 'install-go' | 'node-too-old' | 'not-found'; python?: string }; // python: the interpreter missing debugpy
interface DebugStartOptions { stopOnEntry?: boolean; breakpoints?: Record<string, Bp[]>; exceptions?: 'none' | 'uncaught' | 'all'; }

// The titlebar Update button's state, sent by main.js's updater.
interface UpdateState { state: 'idle' | 'available' | 'downloading' | 'ready'; version?: string; percent?: number; manual?: boolean; }

// The text engine's large-file documents (main.js "doc:" channels). Positions are 0-based; col counts UTF-16 units.
interface DocPos { line: number; col: number }
interface DocState { rev: number; lines: number; dirty: boolean }
interface DocLine { text: string; len: number }
interface DocOpen extends DocState { doc: number; bytes: number; eol: '\n' | '\r\n'; readOnly: boolean; recovered: boolean }
type DocKind = 'type' | 'delete' | 'paste' | 'other';

type PowerMode = 'auto' | 'on' | 'off';
interface PowerInfo { mode: PowerMode; saver: boolean; onBattery: boolean; lowEnd: boolean; reason: 'forced' | 'battery' | 'lowend' | null }

/* Agentic tasks in Breeze Space (main.ts "Agentic tasks", agentcore.ts): a task, its steps, and what Space hears. */
type AgentControl = 'ask' | 'plan' | 'auto' | 'full';
type AgentTaskStatus = 'planning' | 'awaiting' | 'queued' | 'running' | 'paused' | 'waiting' | 'done' | 'failed' | 'cancelled';
type AgentSchedule = { kind: 'daily'; at: string } | { kind: 'every'; hours: number };
type AgentTriggerKind = 'save' | 'commit' | 'testFail' | 'prComment';
interface AgentStep { id: number; title: string; detail?: string; status: 'todo' | 'running' | 'done' | 'failed' | 'skipped'; tries: number; note?: string }
interface AgentTask {
  id: string; goal: string; project: string; agent: string; control: AgentControl; device: boolean;
  steps: AgentStep[]; status: AgentTaskStatus; log: { at: number; text: string }[];
  createdAt: number; updatedAt: number; order: number;
  schedule?: AgentSchedule | null; trigger?: { kind: AgentTriggerKind; match?: string } | null;
  nextRunAt?: number | null; lastRunAt?: number | null; unattended?: boolean; error?: string | null;
}
// project: an open or recent folder, or 'box' for the Breeze Space folder.
interface AgentTaskInput { goal: string; project: string; agent: string; control: AgentControl; schedule?: AgentSchedule | null; trigger?: { kind: AgentTriggerKind; match?: string } | null }
interface AgentIntent { agentic: boolean; goal: string; schedule: AgentSchedule | null; trigger: { kind: AgentTriggerKind; match?: string } | null; why: string }
// Second brain (main secondbrain.ts): a folder's memories and the links between them.
type BrainKind = 'fact' | 'decision' | 'task' | 'file';
interface BrainNode { id: string; kind: BrainKind; text: string; at: number; agent: string; hits: number }
interface BrainGraph { nodes: BrainNode[]; links: { a: string; b: string; w: number }[] }
interface BrainChat { key: string; title: string; text: string }
interface AgentMemoryItem { id: string; scope: string; project: string | null; text: string; at: number; used: number }
type AgentTaskMsg =
  | { type: 'update'; task: AgentTask }
  | { type: 'removed'; id: string }
  | { type: 'notify'; id: string; text: string }
  | { type: 'question'; taskId: string; ev: AgentEvent }
  | { type: 'run-start'; taskId: string; runId: number; mode: 'plan' | 'build'; agent: string; step: number | null }
  | { type: 'memory' };

interface SshHost { id: string; name: string; user: string; host: string; port: number; identity: string }
interface SshTunnel { id: number; hostId: string; hostName: string; localPort: number; remotePort: number; url: string; state: 'starting' | 'open' | 'failed'; error?: string }
interface SshAsk { id: number; kind: 'confirm' | 'secret'; prompt: string; label: string }
// This PC's SSH server (main sshsetup.ts), read without elevation. supported is false off Windows.
interface SshLocalState {
  supported: boolean; state?: 'missing' | 'off' | 'on' | 'working' | 'unknown';
  startType?: 'auto' | 'manual' | 'disabled' | 'other' | null; admin?: boolean; user?: string; hasKey?: boolean;
  busy?: 'setup' | 'off' | null; installing?: boolean;
}
interface SshLocalDone { action: 'setup' | 'off'; ok: boolean; cancelled?: boolean; message?: string; error?: string; freshInstall?: boolean; firewallNote?: boolean; verified?: boolean; note?: string }

interface MemRow { group: 'electron' | 'child'; label: string; mb: number; pids: number[]; }
interface MemReport { totalMb: number; rows: MemRow[]; childrenKnown: boolean; }
type CollabRole = 'edit' | 'read';
interface CollabFail { error: string; code: string }
type CopiedInvite = { id: string; link: string } & ({ state: 'open'; host: { name: string; avatar: string } | null } | { state: 'ended' | 'unknown' | 'offline' });
interface CollabParticipant { peer: string; name: string; login: string; avatar: string; color: string; role: CollabRole | 'host' }
interface CollabUser { provider: string; login: string; name: string; avatar: string }
interface CollabEntry { path: string; size: number; openable: boolean; dir?: true }
type CollabStatus = 'waiting' | 'joined' | 'denied' | 'kicked' | 'host-gone' | 'host-back' | 'ended' | 'failed';
type CollabEvent =
  | { type: 'join-request'; peer: string; user: CollabUser }
  | { type: 'join-gone'; peer: string }
  | { type: 'participants'; list: CollabParticipant[]; me: string | null }
  | { type: 'where'; list: { peer: string; rel: string | null }[] }
  | { type: 'status'; status: CollabStatus; detail?: string }
  | { type: 'role'; role: CollabRole }
  | { type: 'tree'; entries: CollabEntry[] }
  | { type: 'remote-edit'; rel: string; edits: TextEdit[]; ack: number }
  | { type: 'file-gone'; rel: string; why: 'too-big' | 'moved' | 'deleted'; moved: string | null }
  | { type: 'shared'; list: string[] }
  | { type: 'notice'; text: string }
  | { type: 'cursors'; rel: string; list: RemoteCaret[] }
  | { type: 'invite' };
interface BreezeApi {
  version?: string;
  platform?: string;
  fs: {
    openFolder(): Promise<RootInfo | null>;
    createFolder(): Promise<RootInfo | null>;
    // Clones the repository into the cloneInto folder and opens it.
    clone(url: string): Promise<RootInfo>;
    /** The folder clones go into; pick asks for another one first. */
    cloneInto(pick?: boolean): Promise<{ path: string; name: string }>;
    openFile(): Promise<LaunchInfo | null>;
    newFile(name: string, text: string): Promise<LaunchInfo | null>;
    restore(): Promise<RootInfo | LaunchInfo | null>;
    openLaunch(): Promise<LaunchInfo | null>;
    onLaunchRequest(cb: (dir: string) => void): () => void;
    /** False: the user is hosting a session and chose to stay. */
    closeFolder(): Promise<boolean>;
    // Which of these folders are gone, and which were renamed (and are now where): the board's side bar follows them.
    checkFolders(paths: string[]): Promise<{ moved: [string, string][]; gone: string[] }>;
    recent(files?: boolean): Promise<RecentFolder[]>;
    openRecent(path: string): Promise<RootInfo | LaunchInfo>;
    openNoFolder(): Promise<RootInfo>;
    forgetRecent(dir: string): Promise<void>;
    readDir(rel: string): Promise<DirEntry[]>;
    readFile(rel: string): Promise<FileRead>;
    writeFile(rel: string, text: string): Promise<void>;
    createFile(rel: string): Promise<void>;
    createDir(rel: string): Promise<void>;
    rename(from: string, to: string): Promise<void>;
    copy(from: string, to: string): Promise<void>;
    reveal(rel: string): Promise<void>;
    trash(rel: string, keep?: boolean): Promise<string | null>;
    untrash(id: string, rel: string): Promise<void>;
    listFiles(): Promise<string[]>;
    search(query: string, matchCase: boolean, regex?: boolean, filter?: string): Promise<SearchHit[]>;
    fileUrl(rel: string): Promise<string>;
    previewUrl(rel: string): Promise<string>;
    // An Office file's pictures, for its document view: part name → data URL.
    docMedia(rel: string): Promise<Record<string, string>>;
    onChange(cb: (paths: string[]) => void): () => void;
    onWatchLost(cb: (reason: string) => void): () => void;
    importFile(dir: string, name: string, data: Uint8Array): Promise<string>;
    // Keeps a pasted attachment in the temp folder (outside the project) and says where.
    stashAttachment(name: string, data: Uint8Array): Promise<{ path: string; url: string }>;
  };
  debug: {
    // Resolves once the program is running (or the attempt is over); failures arrive as `error` events.
    start(rel: string, opts?: DebugStartOptions): Promise<void>;
    stop(): Promise<void>;
    restart(): Promise<void>;
    pause(): Promise<void>;
    continue(): Promise<void>;
    step(kind: 'over' | 'into' | 'out'): Promise<void>;
    runTo(rel: string, line: number): Promise<void>;
    setBreakpoints(rel: string, bps: Bp[]): Promise<void>;
    exceptions(mode: 'none' | 'uncaught' | 'all'): Promise<void>;
    scopes(frameId: number): Promise<DebugValue[]>;
    children(ref: number): Promise<DebugValue[]>;
    evaluate(expr: string, frameId: number | undefined, context: 'watch' | 'repl' | 'hover'): Promise<DebugValue>;
    setValue(ref: number, name: string, value: string): Promise<DebugValue>;
    stdin(text: string): Promise<boolean>;
    // Downloads netcoredbg (for C#) into Breeze's data folder; resolves with its path.
    installNetcoredbg(): Promise<string>;
    onEvent(cb: (ev: DebugEvent) => void): () => void;
  };
  lint: { check(code: string, ext: string): Promise<SyntaxResult>; };
  // Notebook kernels: replies to run() arrive as messages named by the request's id.
  nb: {
    run(rel: string, id: string, code: string): Promise<void>;
    stop(rel: string): Promise<void>;
    onMessage(cb: (rel: string, msg: NbMessage) => void): () => void;
    onState(cb: (rel: string, state: 'idle' | 'busy' | 'dead') => void): () => void;
  };
  // Collaborative sessions (collab.ts, main collabmain.ts). Failures come back as { error, code }.
  collab: {
    share(): Promise<CollabFail | { sessionId: string; link: string; httpsLink: string; shared: string[]; cutAt?: number }>;
    approve(peer: string, role: CollabRole | null): Promise<void>;
    setRole(peer: string, role: CollabRole): Promise<void>;
    kick(peer: string): Promise<void>;
    end(): Promise<void>;
    join(link: string): Promise<CollabFail | { sessionId: string }>;
    /** The invite on the clipboard, and whether its session is still going ('unknown': the relay is too old to say). */
    copied(): Promise<CopiedInvite | null>;
    leave(): Promise<void>;
    open(rel: string): Promise<CollabFail | { text: string }>;
    close(rel: string): Promise<void>;
    save(rel: string): Promise<void>;
    create(rel: string, dir: boolean): Promise<void>;
    /** A guest's rename (moved: the new path) or delete (null). */
    move(rel: string, moved: string | null): Promise<void>;
    edit(rel: string, edits: readonly TextEdit[], seen: number): Promise<void>;
    cursor(rel: string | null, anchor: number, head: number): Promise<void>;
    state(): Promise<{ mode: 'host' | 'guest' | null; participants: CollabParticipant[] | null; shared: string[] | null }>;
    pendingInvite(): Promise<string | null>;
    docText(rel: string): Promise<string | null>;
    reply(id: number, value: unknown): Promise<void>;
    on(cb: (ev: CollabEvent) => void): () => void;
    onBufferRequest(cb: (r: { id: number; rel: string }) => void): () => void;
    onSaveRequest(cb: (r: { id: number; rel: string }) => void): () => void;
    onMoveRequest(cb: (r: { id: number; rel: string; moved: string | null; isDir: boolean; who: string }) => void): () => void;
  };
  doc: {
    open(rel: string): Promise<DocOpen>;
    lines(id: number, first: number, count: number): Promise<DocState & { items: DocLine[] }>;
    edit(id: number, start: DocPos, end: DocPos, text: string, kind: DocKind): Promise<DocState & { caret: DocPos }>;
    undo(id: number): Promise<DocState & { caret?: DocPos; none?: true }>;
    redo(id: number): Promise<DocState & { caret?: DocPos; none?: true }>;
    text(id: number, start: DocPos, end: DocPos): Promise<DocState & { text: string }>;
    find(id: number, query: string, matchCase: boolean, from: DocPos, backward: boolean): Promise<DocState & { hit: (DocPos & { len: number }) | null }>;
    count(id: number, query: string, matchCase: boolean): Promise<DocState & { count: number; capped: boolean }>;
    // Every hit from the top, as a flat [line, col, line, col, ...] list; `len` is the query's length.
    findAll(id: number, query: string, matchCase: boolean, limit: number): Promise<DocState & { hits: number[]; len: number; capped: boolean }>;
    // Every hit replaced as one undoable edit in the engine; `count`: how many.
    replaceAll(id: number, query: string, matchCase: boolean, replacement: string): Promise<DocState & { count: number }>;
    // The quick structural checks (languages.ts lintKind names `kind`); `skipped` when the text is past LINT_MAX.
    lint(id: number, kind: string): Promise<DocState & { diags: Diag[]; skipped?: true }>;
    // The page's lexers (languages.ts HL_SOURCES) for this engine process; `failed`: the ones it can't run.
    hlDefine(lexers: Record<string, { source: string; flags: string; incremental: boolean }>): Promise<{ failed: string[] }>;
    // Colour tokens (absolute UTF-16 offsets) covering lines first..first+count; `skipped` past HL_MAX.
    tokens(id: number, lexer: string, first: number, count: number, exact: boolean): Promise<DocState & { starts: number[]; kinds: (string | null)[]; skipped?: true }>;
    save(id: number): Promise<DocState & { bytes: number }>;
    changed(id: number): Promise<DocState & { changed: boolean }>;
    reload(id: number): Promise<DocOpen>;
    close(id: number): Promise<void>;
    // The engine stopped and every open document is gone: open again what is shown.
    onDown(cb: () => void): () => void;
  };
  lsp: {
    open(rel: string, text: string): Promise<LspOpen>;
    // The whole new text, or one edit in offsets of the text sent before.
    change(rel: string, change: string | { start: number; end: number; text: string }): Promise<void>;
    close(rel: string): Promise<void>;
    completion(rel: string, line: number, ch: number, prefix?: string): Promise<LspCompletion[]>;
    hover(rel: string, line: number, ch: number): Promise<string | null>;
    definition(rel: string, line: number, ch: number): Promise<LspLocation[]>;
    references(rel: string, line: number, ch: number): Promise<LspLocation[]>;
    rename(rel: string, line: number, ch: number, name: string): Promise<Record<string, LspEdit[]>>;
    // The refactorings (or other code actions) of the kinds in `only` for a range; then what one of them changes.
    codeActions(rel: string, sl: number, sc: number, el: number, ec: number, only: string[]): Promise<LspAction[]>;
    applyCodeAction(id: number): Promise<LspFileEdits>;
    // Both fail with a reason when the file's server can't.
    format(rel: string, tabSize: number, insertSpaces: boolean): Promise<LspEdit[]>;
    symbols(rel: string): Promise<LspSymbol[]>;
    signature(rel: string, line: number, ch: number): Promise<LspSignature | null>;
    typeHints(rel: string): Promise<{ line: number; text: string }[]>;
    // A file's errors and warnings from its server, for the text that had `lines` lines.
    onDiagnostics(cb: (rel: string, diags: Diag[], lines: number) => void): () => void;
  };
  term: {
    cwd(): Promise<string>;
    run(command: string, cwd?: string): Promise<{ id?: number; cwd?: string; error?: string }>;
    kill(id: number): Promise<void>;
    write(id: number, text: string): Promise<void>;
    complete(word: string): Promise<Completion[]>;
    warm(): Promise<void>; // a line is about to be typed: have a shell ready for it
    onData(cb: (id: number, chunk: string) => void): () => void;
    onExit(cb: (id: number, code: number | null) => void): () => void;
  };
  run: { file(rel: string): Promise<{ id?: number; cwd?: string; error?: string }>; };
  // SSH through the system's ssh (main ssh.ts): saved hosts, terminal tabs, and forwards bound to 127.0.0.1.
  ssh: {
    hosts(): Promise<SshHost[]>;
    saveHost(host: Partial<SshHost>): Promise<{ hosts?: SshHost[]; error?: string }>;
    removeHost(id: string): Promise<SshHost[]>;
    pickIdentity(): Promise<string | null>;
    connect(id: string): Promise<{ id?: number; name?: string; error?: string }>;
    answer(id: number, answer: string | null): Promise<void>;
    forward(id: string, localPort: number, remotePort: number): Promise<{ tunnel?: SshTunnel; error?: string }>;
    tunnels(): Promise<SshTunnel[]>;
    stopTunnel(id: number): Promise<SshTunnel[]>;
    onAsk(cb: (q: SshAsk) => void): () => void;
    onTunnels(cb: (list: SshTunnel[]) => void): () => void;
    // Breeze's own key (~/.ssh/breeze_ed25519): only its public line comes here; `create` makes it first.
    keyInfo(create?: boolean): Promise<{ publicKey?: string; keyPath?: string; error?: string }>;
    useKey(id: string): Promise<{ hosts?: SshHost[]; error?: string }>;
    // Installs Breeze's key on the host (its password asked once), checks a key-only sign-in, then sets the host's key.
    setupKey(id: string, kind: 'posix' | 'windows'): Promise<{ ok?: boolean; hosts?: SshHost[]; error?: string; rejected?: boolean }>;
    local(): Promise<SshLocalState>;
    localSetup(): Promise<{ started?: boolean; error?: string }>;
    localOff(): Promise<{ started?: boolean; error?: string }>;
    onHosts(cb: (list: SshHost[]) => void): () => void;
    onLocalState(cb: (s: SshLocalState) => void): () => void;
    onLocalDone(cb: (r: SshLocalDone) => void): () => void;
  };
  update: { get(): Promise<UpdateState>; download(): Promise<void>; install(): Promise<void>; onState(cb: (s: UpdateState) => void): () => void; };
  sys: { detect(force?: boolean): Promise<Detection>; openExternal(url: string): Promise<void>; runCommand(cmd: string): Promise<boolean>; getPathForFile?(file: File): string; };
  live: { status(): Promise<LiveStatus>; start(): Promise<LiveStatus>; stop(): Promise<LiveStatus>; };
  // A local LLM server (Ollama, LM Studio or anything OpenAI-compatible).
  // An empty url makes the desktop app look for Ollama or LM Studio at their usual addresses.
  llm: { connect(provider: string, url: string, key: string): Promise<{ url?: string; model: string; models: string[] }>; setModel(provider: string, model: string, effort?: string): Promise<void>; disconnect(provider: string): Promise<void>; };
  // The local agent's web search: whether a Brave Search key is saved; saving one checks it first, empty forgets it.
  web: { searchKey(): Promise<boolean>; setSearchKey(key: string | null): Promise<boolean>; };
  // Emmet abbreviation expansion; the snippet uses ${N} / ${N:placeholder} fields, or null when nothing expands.
  emmet: { expand(abbr: string, syntax: string): Promise<string | null>; };
  // Discord Rich Presence through the Discord app on this computer.
  discord: { set(activity: DiscordActivity): Promise<{ user: string | null }>; clear(): Promise<void>; };
  agent: {
    // `remote`: Remote Control is on (Settings → Agents), so a Claude Code chat stays open in the Claude app.
    run(opts: { agent: string; mode: AgentMode; prompt: string; session: string | null; chat?: string; remote?: boolean }): Promise<number>;
    // A message is being typed: its agent starts now, so Enter only has to hand it over.
    ready(opts: { agent: string; folder: string; session: string | null; chat?: string; remote?: boolean; boxKey?: string; model?: string; effort?: string }): Promise<void>;
    remoteControl(on: boolean): Promise<boolean>;
    // Full access (Settings → Agents): kept by main, like Device Control below.
    fullAccess(on?: boolean): Promise<boolean>;
    // Device Control (Settings → Agents): on or off, kept by main. With no argument it only reads it.
    deviceControl(on?: boolean): Promise<boolean>;
    // A turn a message from the Claude app started in a chat that is open in Breeze.
    onRemote(cb: (r: { runId: number; chat: string; agent: string; mode: AgentMode; text: string }) => void): () => void;

    stop(runId: number): Promise<void>;
    // Chat runs main still has (going, or done in the last minute), each with every event it sent: a reloaded page takes them back.
    live(): Promise<{ runId: number; agent: string; mode: AgentMode; box: boolean; chat: string; events: AgentEvent[]; done: boolean }[]>;
    steer(runId: number, text: string): Promise<boolean>; // adds a message to the running task; false: queue it instead
    answer(id: string, answer: 'once' | 'all' | 'deny'): Promise<void>;
    // The answer to an agent's question; false when it had already stopped waiting.
    reply(id: string, reply: AskReply | null): Promise<boolean>;
    setModel(agent: string, model: string, effort?: string): Promise<boolean>;
    // The model card's mode toggles ('claude.fast', 'claude.ultracode', 'codex.persistent'), kept by main.
    setMode(agent: string, mode: string, on: boolean): Promise<boolean>;
    modes(): Promise<Record<string, boolean>>;
    usage(): Promise<AgentUsage>;
    history(): Promise<AgentHistory>;
    // Chats from Claude Code's and Codex's own logs (main/agentlogs.ts), newest first; one of them's messages.
    chatLogs(): Promise<ChatLogInfo[]>;
    chatLog(agent: string, session: string): Promise<ChatLogMsg[] | null>;
    // One question to the user's agent, read-only; its reply as it came (no commit-message clean-up).
    ask(opts: { agent: string; prompt: string; model?: string; effort?: string }): Promise<string>;
    // AI code suggestions: the agent's reply to a completion prompt (aicompletecore.ts), as it came. Copilot's model
    // list for Settings → Agents, empty when Copilot isn't installed.
    complete(opts: { agent: string; prompt: string; model?: string }): Promise<string>;
    warm(opts: { agent: string; model?: string }): Promise<void>;
    copilotModels(): Promise<string[]>;
    // GitHub Copilot's language server (main/copilotls.ts). status: OK, NotSignedIn, NotAuthorized, NotInstalled…
    copilotStatus(): Promise<{ installed: boolean; status: string; user?: string; error?: string }>;
    copilotSignIn(): Promise<{ status: string; user?: string; userCode?: string; verificationUri?: string; expiresIn?: number }>;
    copilotSignOut(): Promise<{ status: string; user?: string }>;
    // The suggestion's text replaces line/character start..end of the file (often the whole caret line).
    copilotInline(opts: { path: string; text: string; line: number; character: number; tabSize: number; insertSpaces: boolean; automatic: boolean }):
      Promise<{ text: string; start: { line: number; character: number }; end: { line: number; character: number }; command: unknown } | null>;
    copilotAccepted(command: unknown): Promise<void>;
    copilotLsModels(): Promise<{ id: string; name: string }[]>; // completion models; needs the sign-in
    copilotSetModel(id: string): Promise<void>;                 // '' for Copilot's default
    onCopilotAuth(cb: (a: { status: string; user?: string }) => void): () => void;
    onEvent(cb: (runId: number, ev: AgentEvent) => void): () => void;
  };
  mcp: {
    list(): Promise<McpList>;
    add(input: McpInput): Promise<McpServer>;
    remove(name: string): Promise<boolean>;
  };
  skills: {
    list(): Promise<SkillList>;
    read(file: string): Promise<string>;
    remove(dir: string): Promise<boolean>;
    setPlugin(id: string, on: boolean): Promise<boolean>;
  };
  team: {
    parse(text: string): Promise<TeamParse>;
    claim(opts: { shared: string; members: { agentId: string; task: string; session: string | null }[] }): Promise<TeamClaimResult>;
    start(opts: { teamId: string; owners: Record<string, string>; exclude?: string[] }): Promise<Record<string, number>>;
    stop(teamId: string): Promise<void>;
    undo(opts: { teamId: string; path: string }): Promise<void>;
  };
  board: {
    open(): Promise<{ boardId: string; owners: Record<string, string> }>;
    run(opts: { boxKey: string; agent: string; prompt: string; session: string | null; root?: string; model?: string; effort?: string; chat?: string }): Promise<number>;
    stop(boxKey: string): Promise<void>;
    stopAll(): Promise<void>;
    release(path: string): Promise<void>;
    owners(): Promise<Record<string, string>>;
    clearBox(boxKey: string): Promise<void>;
  };
  git: {
    status(): Promise<GitStatus>;
    log(): Promise<{ head: string | null; commits: GitCommit[]; stamp?: number }>;
    show(hash: string): Promise<GitCommitDetail>;
    diff(rel: string | string[], staged: boolean): Promise<string>;
    fileLog(rel: string): Promise<{ hash: string; author: string; when: string; subject: string }[]>;
    fileShow(hash: string, rel: string): Promise<string>;
    headText(rel: string): Promise<string | null>;
    init(): Promise<unknown>;
    stage(paths: string[]): Promise<unknown>;
    unstage(paths: string[], hasCommits: boolean): Promise<unknown>;
    untrack(rel: string): Promise<boolean>;
    discard(files: { path: string; untracked: boolean }[]): Promise<void>;
    commit(message: string, all: boolean): Promise<string>;
    branches(): Promise<string[]>;
    switchTo(name: string, create: boolean, from?: string): Promise<unknown>;
    sync(op: 'fetch' | 'pull' | 'push'): Promise<unknown>;
    deleteBranch(name: string): Promise<unknown>;
    genCommitMsg(opts: { agent: string; prompt: string; model?: string; effort?: string }): Promise<string>;
    // Main asks GitHub for the pull request's branches and where it lives; only its number is sent.
    prConflictStart(n: number): Promise<ConflictSession>;
    // Rejects only for an ended session or a resolution that doesn't fit it; git failures resolve to { ok: false, stage }.
    prConflictFinish(id: string, results: ConflictResult[]): Promise<ConflictFinish>;
    prConflictAbort(id: string): Promise<void>;
    // A repository whose own git settings or hooks can run programs needs the user's OK before Breeze runs git there.
    trustInfo(): Promise<GitTrustInfo>;
    trust(fingerprint: string): Promise<boolean>;
  };
  gh: {
    prs(base: string, force?: boolean): Promise<GhResult<GhPullList>>;
    pr(n: number): Promise<GhResult<GhPull>>;
    prCommits(n: number): Promise<GhResult<GhCommit[]>>;
    prFiles(n: number): Promise<GhResult<GhFile[]>>;
    commit(sha: string): Promise<GhResult<GhFile[]>>;
    repo(): Promise<GhResult<{ allowMerge: boolean; allowSquash: boolean; allowRebase: boolean }>>;
    merge(n: number, method: 'merge' | 'squash' | 'rebase', sha: string): Promise<GhResult<{ merged: boolean; message: string }>>;
    // The pull request's conversation (its issue comments), adding one, and closing it without merging.
    comments(n: number): Promise<GhResult<GhComment[]>>;
    comment(n: number, body: string): Promise<GhResult<GhComment>>;
    close(n: number): Promise<GhResult<{ closed: boolean }>>;
    approve(n: number, sha?: string): Promise<GhResult<{ approved: boolean }>>;
    // The signed-in account's last year of contributions; error 'not-github' when it isn't a GitHub one.
    contributions(year?: number | null): Promise<GhResult<GhContributions>>;
  };
  auth: {
    user(): Promise<User | null>;
    start(provider: string): Promise<{ started?: boolean; error?: string }>;
    cancel(): Promise<void>;
    signOut(): Promise<void>;
    onEvent(cb: (ev: AuthEvent) => void): () => void;
  };
  // The composer's mic: a speech model in main. install() downloads it once (progress in bytes), warm() loads it ahead, transcribe() takes 16 kHz mono
  // and says how much of it its text covers: not all, when there is more to come.
  dictate: {
    status(): Promise<{ supported: boolean; ready: boolean }>;
    install(): Promise<void>;
    warm(): Promise<void>;
    transcribe(pcm: Float32Array, more: boolean): Promise<{ text: string; ms: number }>;
    onProgress(cb: (p: { done: number; total: number }) => void): () => void;
  };
  win: { reload(): Promise<void>; toggleDevTools(): Promise<void>; memory(): Promise<MemReport | null>; showLog(): Promise<void>; quit(): Promise<void>; edit(role: string): Promise<void>; theme(t: Theme): Promise<void>; devIcon(on: boolean): Promise<void>;
    glass(on: boolean): Promise<boolean>; // false: this system can't draw a see-through window
    backdropWhere(): Promise<{ source: string; x: number; y: number; w: number; h: number } | null>; // the window's display (a capture source) and its place on it, in fractions; null: not offered here
    pickBackdrop(): Promise<{ url: string; name: string } | null>;
    minimize(): Promise<void>; toggleMaximize(): Promise<void>; close(): Promise<void>; isMaximized(): Promise<boolean>;
    newTerminal(): Promise<void>;
    onMaximized(cb: (maximized: boolean) => void): () => void;
    termPopup(action: 'minimize' | 'toggleMaximize'): Promise<void>; // the popped-out terminal's window (layout.ts)
    onTermMaximized(cb: (maximized: boolean) => void): () => void;
    launchWait(): Promise<number | null>; launchShow(): Promise<boolean>; launchFade(): Promise<void>; };
  agentTask: {
    classify(text: string): Promise<AgentIntent>;
    list(): Promise<{ tasks: AgentTask[]; running: string[] }>;
    create(input: AgentTaskInput): Promise<AgentTask>;
    action(id: string, action: 'run' | 'pause' | 'cancel' | 'remove' | 'move', delta?: number): Promise<boolean>;
    stopAll(): Promise<number>;
    memory(): Promise<AgentMemoryItem[]>;
    forget(id: string): Promise<boolean>;
    clearMemory(): Promise<boolean>;
    setTray(on: boolean, startWithSystem?: boolean): Promise<{ tray: boolean; startWithSystem: boolean }>;
    onEvent(cb: (msg: AgentTaskMsg) => void): () => void;
  };
  brain: {
    graph(folder: string): Promise<BrainGraph>;
    remove(folder: string, id: string): Promise<boolean>;
    onChange(cb: (msg: { folder: string }) => void): () => void;
    summarizePlan(folder: string, chats: BrainChat[]): Promise<{ chats: number; requests: number; more: boolean; tokens: number; agent: string | null }>;
    summarize(folder: string, chats: BrainChat[]): Promise<{ added: number; requests: number }>;
    syncChat(folder: string, chat: BrainChat): Promise<void>;
    forgetChats(keys: string[]): Promise<number>;
    onProgress(cb: (msg: { folder: string; done: number; total: number }) => void): () => void;
  };
  // Power saver (power.ts): main decides when it is on and tells the page of every change.
  power: { get(): Promise<PowerInfo>; setMode(mode: PowerMode): Promise<PowerInfo>; onChange(cb: (info: PowerInfo) => void): () => void; };
}
interface Window { breeze?: BreezeApi; }

/* ================= Helpers ================= */
// Pages of windows the IDE has moved some of its own elements into (the popped-out terminal, terminal.ts). Looking
// something up on the page also looks there, so code keeps finding those elements by id wherever they are.
const elsewhere: Document[] = [];
function $<T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document): T {
  let el = r.querySelector(s);
  if (!el && r === document) for (const d of elsewhere) if ((el = d.querySelector(s))) break;
  return el as T;
}
function $$<T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document): T[] {
  const all = [...r.querySelectorAll<T>(s)];
  if (r === document) for (const d of elsewhere) all.push(...d.querySelectorAll<T>(s));
  return all;
}
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const esc = (s: string): string => s.replaceAll(/[&<>]/g, c => ESCAPES[c]);
const escAttr = (s: string): string => esc(s).replaceAll('"', '&quot;');
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const baseName = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const dirName = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const joinPath = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const forceReflow = (el: HTMLElement): number => el.offsetWidth;
// IPC errors arrive as "Error invoking remote method 'x': Error: message" — keep only the message.
const errMsg = (e: unknown): string => {
  const text = e instanceof Error ? e.message : String(e);
  return text.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '');
};
// Folders first, then names A–Z.
const byDirThenName = (a: DirEntry, b: DirEntry): number => {
  if (a.dir !== b.dir) return a.dir ? -1 : 1;
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
};

function toast(text: string): void {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = text;
  $('#toastRoot .toast:not(.error)')?.remove();
  $('#toastRoot').append(t);
  sfx.play('ping');
  setTimeout(() => closeToast(t), 2600);
}
function closeToast(t: HTMLElement): void { t.classList.add('out'); setTimeout(() => t.remove(), 200); }
// Something went wrong: it stays until closed, and can be copied. The same one again isn't shown twice; the oldest goes
// once there are more than three.
function toastError(text: string): void {
  const root = $('#toastRoot');
  $$('.toast.error:not(.out)', root).find(x => x.dataset.text === text)?.remove();
  const t = document.createElement('div');
  t.className = 'toast error';
  t.setAttribute('role', 'alert');
  t.dataset.text = text;
  t.innerHTML = `${svgIcon('alert', 14)}<span class="toast-text">${esc(text)}</span><button class="icon-btn" type="button" data-t="copy" title="Copy" aria-label="Copy the message">${svgIcon('copy', 14)}</button><button class="icon-btn" type="button" data-t="close" title="Close" aria-label="Close the message">${svgIcon('x', 14)}</button>`;
  t.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-t]');
    if (b?.dataset.t === 'close') closeToast(t);
    else if (b) void navigator.clipboard.writeText(text).then(() => setIcon(b, 'check'), () => { /* it can still be selected */ });
  };
  root.prepend(t);
  $$('.toast.error:not(.out)', root)[3]?.remove();
  sfx.play('ping');
}
// Windows' "Animation effects" is off. breeze.css cuts its own animations to 1ms; the ones made here go the same way, so
// their onfinish still comes, and a loop plays once.
const stillQuery = matchMedia('(prefers-reduced-motion: reduce)');
const stillMotion = (): boolean => stillQuery.matches;
const smoothScroll = (): ScrollBehavior => (stillMotion() ? 'instant' : 'smooth');
const animateEl = Element.prototype.animate;
Element.prototype.animate = function (frames, options) {
  if (!stillMotion()) return animateEl.call(this, frames, options);
  return animateEl.call(this, frames, { ...(typeof options === 'number' ? {} : options), duration: 1, delay: 0, endDelay: 0, iterations: 1 });
};
// Springs for el.animate(), which can't read a CSS variable: the same curves as --spring and --spring-bounce in
// breeze.css (test/springs.test.js keeps them in step).
const SPRING = 'linear(0, .024, .084, .169, .268, .372, .476, .575, .665, .746, .816, .875, .923, .962, .991, 1.013, 1.029, 1.039, 1.044, 1.046, 1.045, 1.043, 1.039, 1.035, 1.03, 1.025, 1.021, 1.016, 1.012, 1.009, 1.006, 1.004, 1.002, 1.001, 1, .999, .998, .998, .998, .998, 1)';
const SPRING_BOUNCE = 'linear(0, .037, .13, .259, .404, .552, .691, .814, .917, .998, 1.057, 1.096, 1.118, 1.126, 1.123, 1.112, 1.097, 1.079, 1.06, 1.042, 1.026, 1.013, 1.002, .994, .989, .985, .984, .984, .985, .987, .99, .992, .994, .996, .998, 1, 1.001, 1.001, 1.002, 1.002, 1)';
// Changes a label's text with a quick fade-in, and lets its box grow or shrink to the new width instead of jumping.
function swapText(el: HTMLElement, text: string): void {
  if (el.textContent === text) return;
  if (!el.isConnected || el.closest('.hidden')) { el.textContent = text; return; } // out of sight: nothing to measure or animate
  const from = el.getBoundingClientRect().width;
  el.textContent = text;
  el.getAnimations().forEach(a => { if (a.id === 'swap') a.cancel(); });
  const fade = el.animate([{ opacity: 0, filter: 'blur(3px)', transform: 'translateY(2px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 360, easing: SPRING });
  fade.id = 'swap';
  const to = el.getBoundingClientRect().width;
  if (Math.abs(from - to) < 1 || getComputedStyle(el).display === 'inline') return;
  const { overflow, whiteSpace } = el.style;
  el.style.overflow = 'hidden';
  el.style.whiteSpace = 'nowrap';
  const size = el.animate([{ width: `${from}px` }, { width: `${to}px` }], { duration: 450, easing: SPRING });
  size.id = 'swap';
  const done = () => { el.style.overflow = overflow; el.style.whiteSpace = whiteSpace; };
  size.onfinish = done; size.oncancel = done;
}
// Sets a count's text and rolls its number like an odometer: up when it grew, down when it shrank. Text around the
// number ("steps", "↓") just changes. Plain text again once it settles (before saveChat's 400 ms, so chats never keep the roll).
function rollCount(el: HTMLElement, text: string): void {
  const prev = el.querySelector('.roll') ? el.dataset.rollTo ?? '' : el.textContent ?? '';
  if (prev === text) return;
  el.dataset.rollTo = text;
  const a = prev.match(/\d+/), b = text.match(/\d+/);
  if (!a || !b || a[0] === b[0] || !el.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = text; return; }
  const up = Number(b[0]) > Number(a[0]);
  const from = el.getBoundingClientRect().width;
  const roll = document.createElement('span');
  roll.className = 'roll';
  const next = roll.appendChild(document.createElement('span'));
  next.textContent = b[0];
  const old = roll.appendChild(document.createElement('span'));
  old.className = 'roll-old';
  old.ariaHidden = 'true';
  old.textContent = a[0];
  el.replaceChildren(text.slice(0, b.index), roll, text.slice(b.index! + b[0].length));
  const opts = { duration: 320, easing: SPRING_BOUNCE };
  next.animate([{ transform: `translateY(${up ? 100 : -100}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], opts)
    .onfinish = () => { if (el.contains(roll)) el.textContent = text; };
  old.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${up ? -100 : 100}%)`, opacity: 0 }], { ...opts, fill: 'forwards' });
  // A wider number (9 → 10) grows its pill instead of jumping.
  const to = el.getBoundingClientRect().width;
  if (Math.abs(from - to) >= 1 && getComputedStyle(el).display !== 'inline') el.animate([{ width: `${from}px` }, { width: `${to}px` }], { duration: 320, easing: SPRING });
}
// Starts async work without waiting for it; a failure shows until it is closed.
function background(work: Promise<unknown>): void {
  work.catch(e => toastError(errMsg(e)));
}
// document.startViewTransition for the page's morphs. Its `ready` rejects whenever the transition is skipped, which is
// expected: another one started, the page was hidden, or two pages carried the same view-transition-name for a moment
// during back-to-back screen swaps ("Transition was aborted because of invalid state"). The change still happens, just
// without the animation, so that rejection is caught here rather than surfacing as an unhandled error.
function startMorph(update: () => unknown): ViewTransition {
  const t = document.startViewTransition(update as () => Promise<void>);
  t.ready.catch(() => { /* skipped: the change is made without the animation */ });
  return t;
}

const store = {
  get<T>(key: string, fallback: T): T {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v) as T; } catch { return fallback; }
  },
  set(key: string, value: unknown): boolean {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; /* storage blocked or full */ }
  },
  del(key: string): void {
    try { localStorage.removeItem(key); } catch { /* storage blocked */ }
  },
};

// Unsent text in a message box stays until it is sent: saved as it is typed, and put back after a restart, another
// page or a trip to another folder. A send empties the box without an input event, so it calls saveDraft itself.
// `key` is read at each save, so a box whose folder changes files its text under the new one.
const draftKeys = new WeakMap<HTMLTextAreaElement, () => string>();
function saveDraft(ta: HTMLTextAreaElement): void {
  const key = draftKeys.get(ta)?.();
  if (!key) return;
  if (ta.value.trim()) store.set(key, ta.value); else store.del(key);
}
function restoreDraft(ta: HTMLTextAreaElement): void {
  const key = draftKeys.get(ta)?.();
  if (!key) return;
  ta.value = store.get<string>(key, '');
  ta.dispatchEvent(new Event('input', { bubbles: true })); // grows the box and draws its highlight, as typing does
}
function keepDraft(ta: HTMLTextAreaElement, key: () => string): void {
  draftKeys.set(ta, key);
  ta.addEventListener('input', () => saveDraft(ta));
  // After every script has wired its own input handlers (the height, the highlight layer).
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => restoreDraft(ta));
  else restoreDraft(ta);
}

// True while a panel sash is being dragged (layout.ts). Fitting that measures as it goes (the tab strip, the agent bar)
// waits for the drag to end: each measure re-lays out the whole IDE, several times a frame. It runs again on
// 'sashdragend'.
const sashDragging = (): boolean => document.documentElement.classList.contains('sash-dragging');

/* ================= Appearance ================= */
// Set as early as the page's scripts run, so the window comes up in the chosen colours (Settings → Look).
type Theme = 'dark' | 'contrast' | 'light';
const THEME_IDS: Theme[] = ['dark', 'contrast', 'light'];
const savedTheme = store.get<string>('breeze.theme', 'light');
let theme: Theme = THEME_IDS.find(t => t === savedTheme) ?? 'dark';
document.documentElement.dataset.theme = theme;
// The code font size in px (editors, the debugger's source). The line height follows it.
const CODE_SIZE_MIN = 10, CODE_SIZE_MAX = 24, CODE_SIZE_DEFAULT = 14;
let codeSize = clamp(Math.round(Number(store.get<number>('breeze.codeSize', CODE_SIZE_DEFAULT)) || CODE_SIZE_DEFAULT), CODE_SIZE_MIN, CODE_SIZE_MAX);
// Settings → Look. [id, label, CSS family stack]; the id is the stored value. Every code font ships
// with Breeze (assets/fonts, @font-face in breeze.css and termwin.css); Google Sans Code is the default. Of the
// interface fonts the first three ship too; the rest are system fonts, offered only when installed (fontInstalled).
type FontChoice = [string, string, string];
const CODE_FONTS: FontChoice[] = [
  ['google-sans-code', 'Google Sans Code', '"Google Sans Code", "Google Sans", Consolas, monospace'],
  ['jetbrains-mono', 'JetBrains Mono', '"JetBrains Mono", "Google Sans Code", Consolas, monospace'],
  ['fira-code', 'Fira Code', '"Fira Code", "Google Sans Code", Consolas, monospace'],
  ['cascadia-code', 'Cascadia Code', '"Cascadia Code", "Google Sans Code", Consolas, monospace'],
  ['geist-mono', 'Geist Mono', '"Geist Mono", "Google Sans Code", Consolas, monospace'],
  ['source-code-pro', 'Source Code Pro', '"Source Code Pro", "Google Sans Code", Consolas, monospace'],
];
const UI_FONTS: FontChoice[] = [
  ['instrument-sans', 'Instrument Sans', '"Instrument Sans", "Google Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'],
  ['google-sans', 'Google Sans', '"Google Sans", "Instrument Sans", "Segoe UI", sans-serif'],
  ['inter', 'Inter', 'Inter, "Instrument Sans", "Segoe UI", sans-serif'],
  ['system-ui', 'System default', '"Segoe UI Variable Text", "Segoe UI Variable", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'],
  ['segoe-ui', 'Segoe UI Variable', '"Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", sans-serif'],
  ['roboto', 'Roboto', 'Roboto, "Segoe UI", sans-serif'],
];
const pickFont = (list: FontChoice[], id: unknown): FontChoice => list.find(f => f[0] === id) ?? list[0];
let codeFont = pickFont(CODE_FONTS, store.get<string>('breeze.codeFont', CODE_FONTS[0][0]))[0];
let uiFont = pickFont(UI_FONTS, store.get<string>('breeze.uiFont', UI_FONTS[0][0]))[0];
// A system font is installed when text in it measures differently from every generic fallback.
const fontProbe = document.createElement('canvas').getContext('2d');
function fontInstalled(family: string): boolean {
  if (!fontProbe) return true;
  const text = 'mmmmmmmmmmlli10OO@#';
  return ['monospace', 'sans-serif', 'serif'].some(base => {
    fontProbe.font = `40px ${base}`;
    const w0 = fontProbe.measureText(text).width;
    fontProbe.font = `40px "${family}", ${base}`;
    return fontProbe.measureText(text).width !== w0;
  });
}
function showFonts(): void {
  const root = document.documentElement.style;
  root.setProperty('--font-code', pickFont(CODE_FONTS, codeFont)[2]);
  root.setProperty('--font-ui', pickFont(UI_FONTS, uiFont)[2]);
}
showFonts();

/* ----- Redrawing lists: only the rows that changed ----- */
// Replacing a whole list (the code window per keystroke, the file tree per file change) makes the browser style
// and lay out every row again. Instead each row keeps the
// html it was drawn from; rows whose html is unchanged stay, new ones are made, and old ones nobody wants go.
// Rows are matched by html in order, so lines that slid up or down (Enter, scrolling) are kept and not redrawn.
const drawnHtml = new WeakMap<Element, string>();
const rowMaker = document.createElement('template');
function patchRows(el: HTMLElement, rows: string[]): void {
  const old = Array.from(el.children);
  const free = new Map<string, number[]>(); // html → old row indexes, in order
  old.forEach((n, i) => {
    const h = drawnHtml.get(n);
    if (h !== undefined) { const at = free.get(h); if (at) at.push(i); else free.set(h, [i]); }
  });
  const used = new Set<number>();
  let lastOld = -1;
  const nodes: (Element | undefined)[] = rows.map(h => {
    const at = free.get(h);
    if (!at?.length) return undefined;
    // Prefer the first match after the last row kept, so a run of lines that slid keeps its order.
    let k = at.findIndex(i => i > lastOld);
    if (k < 0) k = 0;
    const i = at.splice(k, 1)[0];
    used.add(i); lastOld = i;
    return old[i];
  });
  const fresh = rows.filter((_, j) => !nodes[j]);
  if (fresh.length === rows.length) { // nothing to keep: one parse is quickest
    el.innerHTML = rows.join('');
    Array.from(el.children).forEach((n, j) => drawnHtml.set(n, rows[j]));
    return;
  }
  rowMaker.innerHTML = fresh.join('');
  const made = Array.from(rowMaker.content.children);
  let m = 0;
  rows.forEach((h, j) => { if (!nodes[j]) { nodes[j] = made[m++]; drawnHtml.set(nodes[j]!, h); } });
  old.forEach((n, i) => { if (!used.has(i)) n.remove(); });
  let cur = el.firstElementChild;
  for (const n of nodes as Element[]) {
    if (n === cur) cur = cur.nextElementSibling;
    else el.insertBefore(n, cur);
  }
}
// Overlay boxes (guides, squiggles, find hits) by position: only the ones that changed are swapped, since re-inserting
// every box on each keystroke made the browser restyle and re-lay out all of them.
function patchBoxes(el: HTMLElement, boxes: Element[]): void {
  boxes.forEach((d, i) => {
    const old = el.children[i];
    if (!old) el.append(d);
    else if (!old.isEqualNode(d)) old.replaceWith(d);
  });
  while (el.children.length > boxes.length) el.lastElementChild!.remove();
}
// Setting textContent always swaps the text node (and re-lays it out), even to the same words.
function putText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}
// A row changed by hand (the current line's highlight, a folder's chevron) no longer matches its html, so it is never kept.
const forgetRow = (n: Element | undefined) => { if (n) drawnHtml.delete(n); };
