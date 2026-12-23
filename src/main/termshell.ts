// How the terminal runs a line on Windows: PowerShell (the prompt says PS), cmd.exe for lines written in cmd's syntax,
// and, if the user says yes, a winget install first when the program the line needs isn't on this PC.
import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import * as os from 'node:os';

// Lines PowerShell would misread: %VAR%, `set X=`, switches like `dir /b`, `where node`.
const CMD_ONLY = /%\w+%|^\s*set\s+\w+=|^\s*(?:dir|del|erase|copy|move|ren|rd|rmdir|type)\s(?:.*\s)?\/[a-z?]\b|^\s*where\s+[\w.-]+\s*$/i;

// `modern`: PowerShell 7, which has && and || (Windows PowerShell 5.1 doesn't).
function useCmd(command: string, modern: boolean): boolean {
  return CMD_ONLY.test(command) || (!modern && /&&|\|\|/.test(command));
}

// Program → [what has to be on the PATH, winget package, extra winget arguments]. Python's installer leaves the PATH
// alone unless told, and then `pip` still wouldn't be found.
const PYTHON: [string, string, string] = ['python', 'Python.Python.3.13', ' --override "/quiet PrependPath=1"'];
const NODE: [string, string, string] = ['node', 'OpenJS.NodeJS.LTS', ''];
const PACKAGES: Record<string, [string, string, string]> = {
  node: NODE, npm: NODE, npx: NODE,
  python: PYTHON, python3: PYTHON, pip: PYTHON, pip3: PYTHON,
  git: ['git', 'Git.Git', ''],
  cargo: ['cargo', 'Rustlang.Rustup', ''], rustc: ['cargo', 'Rustlang.Rustup', ''],
  go: ['go', 'GoLang.Go', ''],
  dotnet: ['dotnet', 'Microsoft.DotNet.SDK.10', ''],
  mvn: ['mvn', 'Apache.Maven', ''],
};

// PowerShell takes a quarter of a second to start, cmd.exe a tenth of that. A line that is one of these programs and plain
// words, paths or "quoted text" means the same to both, so it goes to cmd.exe.
const PLAIN_PROGRAMS = new Set([...Object.keys(PACKAGES), 'pnpm', 'yarn', 'bun', 'deno', 'java', 'javac', 'docker', 'gh']);
const PLAIN_LINE = /^[ \t]*([\w-]+)(?:\.exe|\.cmd)?((?:[ \t]+(?:[\w.:=@/\\+-]+|"(?:[^"$`%\r\n]*[^"$`%\\\r\n])?"))*)[ \t]*$/; // a \ before the last quote would escape it
// The line for cmd.exe, or null when it is PowerShell's to run. `find` looks the program up on the PATH: cmd.exe itself
// looks in the folder it runs in first, where a project could keep a git.exe of its own. `chcp`: that program's full path.
// Its UTF-8 is what psScript sets too: .NET programs, for one, write in the console's code page.
function plainLine(command: string, cwd: string, chcp: string, find: (program: string) => string | null): string | null {
  const [, program = '', rest = ''] = PLAIN_LINE.exec(command) ?? [];
  if (!PLAIN_PROGRAMS.has(program.toLowerCase()) || /^[\\/]{2}/.test(cwd)) return null; // cmd.exe can't run in a network folder
  const file = find(program);
  return file && /^[a-z]:[^%"]*\.(?:exe|cmd|bat)$/i.test(file) ? `"${chcp}" 65001>nul & "${file}"${rest}` : null;
}

// The winget installs a line needs first. Only the program that starts each part of the line counts.
function neededInstalls(command: string, has: (program: string) => boolean): string[] {
  const out = new Set<string>();
  for (const part of command.split(/&&|\|\||[;|\n]/)) {
    const word = /^\s*([\w-]+)(?:\.exe|\.cmd)?(?=\s|$)/i.exec(part)?.[1].toLowerCase() ?? '';
    if (!Object.hasOwn(PACKAGES, word)) continue;
    const [program, id, extra] = PACKAGES[word];
    if (!has(program)) out.add(`winget install -e --id ${id} --accept-source-agreements --accept-package-agreements${extra}`);
  }
  return [...out];
}

const REFRESH_PATH = "$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') + ';' + $env:Path";

const PS_SETUP = ["$ProgressPreference = 'SilentlyContinue'", '[Console]::OutputEncoding = [Text.Encoding]::UTF8'];
// npm.ps1 and friends are refused under Windows' default script policy; their .cmd twins aren't.
const PS_ALIASES = "foreach ($n in 'npm','npx','pnpm','yarn') { if (Get-Command \"$n.cmd\" -ErrorAction Ignore) { Set-Alias $n \"$n.cmd\" } }";
// -Command alone turns every failure into exit code 1
const PS_EXIT = 'if (-not $?) { if ($LASTEXITCODE) { exit $LASTEXITCODE }; exit 1 }';

// The script handed to PowerShell -Command.
function psScript(command: string, installs: string[]): string {
  return [
    ...PS_SETUP,
    ...installs.flatMap(i => [
      // not Read-Host: the answer arrives on stdin, from the terminal's input line
      `Write-Host -NoNewline '${i.split(' ')[4]} is not installed. Download and install it with winget, accepting its license? [Y/n] '`,
      // Enter alone is yes; no input at all (null: the pipe closed) is not
      "$a = [Console]::In.ReadLine(); if ($null -eq $a -or $a -notmatch '^\\s*(y(es)?)?\\s*$') { Write-Host 'Cancelled, nothing was downloaded.'; exit 1 }",
      i, 'if ($LASTEXITCODE) { exit $LASTEXITCODE }',
    ]),
    ...(installs.length ? [REFRESH_PATH] : []),
    PS_ALIASES,
    command,
    PS_EXIT,
  ].join('\n');
}

// What a PowerShell started ahead of its line runs. It sets itself up, makes a first list (loading what that takes is a
// good part of a first line's time) and writes a dot: ready. Then it waits for handOver's folder and line, and reads not a
// byte past them: what comes next is for the program the line starts.
const PS_WAIT = [...PS_SETUP, PS_ALIASES, '$null = Get-ChildItem -ErrorAction Ignore | Select-Object -First 1 | Out-String', `Invoke-Expression (& {
  try {
    $in = [Console]::OpenStandardInput(); [Console]::Write('.')
    $read = { param($n) $b = [byte[]]::new($n); for ($k = 0; $k -lt $n; $k += $r) { if (($r = $in.Read($b, $k, $n - $k)) -le 0) { exit } }; [Text.Encoding]::UTF8.GetString($b) }
    $folder, $line = (& $read ([int](& $read 8))) -split "\`n", 2
    Set-Location -LiteralPath $folder -ErrorAction Stop; [Environment]::CurrentDirectory = $folder
    $null = [scriptblock]::Create($line)
  } catch { [Console]::Error.WriteLine($_.Exception.GetBaseException().Message); exit 1 }
  $line + "\`n" + '${PS_EXIT}'
})`].join('\n');
function handOver(command: string, cwd: string): Buffer {
  const text = Buffer.from(`${cwd}\n${command}`);
  return Buffer.concat([Buffer.from(String(text.length).padStart(8, '0')), text]);
}

// Keeps one PowerShell waiting for the terminal's next line, which then takes 0.05 s instead of the 0.4 s or more that
// starting one takes. It closes by itself when Breeze is gone.
class WarmShell {
  private kept: { child: ChildProcessWithoutNullStreams; key: string; ready: boolean } | null = null;
  private works = true; // until one ends before its dot (a locked-down PowerShell): every line starts its own then

  warm(file: string, env: NodeJS.ProcessEnv): void {
    const key = file + JSON.stringify(env);
    if (!this.works || this.kept?.key === key) return;
    this.stop();
    // In the home folder: a folder with a program waiting in it can't be renamed or deleted.
    const child = spawn(file, ['-NoLogo', '-NoProfile', '-Command', PS_WAIT], { cwd: os.homedir(), env, windowsHide: true });
    const kept = { child, key, ready: false };
    this.kept = kept;
    setTimeout(() => { if (this.kept === kept) this.stop(); }, 10 * 60_000).unref();
    child.stdout.once('data', () => { kept.ready = true; });
    const ended = () => {
      if (!kept.ready && !child.killed) this.works = false;
      if (this.kept === kept) this.kept = null;
    };
    child.once('error', ended);
    child.once('close', ended);
  }

  // The waiting one, if it is ready and was started with this program and these settings.
  take(file: string, env: NodeJS.ProcessEnv): ChildProcessWithoutNullStreams | null {
    const kept = this.kept;
    if (!kept?.ready || kept.key !== file + JSON.stringify(env)) return null;
    this.kept = null;
    return kept.child;
  }

  stop(): void {
    this.kept?.child.kill();
    this.kept = null;
  }
}

export { useCmd, plainLine, neededInstalls, psScript, handOver, WarmShell };
