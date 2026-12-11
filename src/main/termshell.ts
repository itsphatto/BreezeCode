// How the terminal runs a line on Windows: PowerShell (the prompt says PS), cmd.exe for lines written in cmd's syntax,
// and, if the user says yes, a winget install first when the program the line needs isn't on this PC.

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

// The script handed to PowerShell -Command.
function psScript(command: string, installs: string[]): string {
  return [
    "$ProgressPreference = 'SilentlyContinue'",
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    ...installs.flatMap(i => [
      // not Read-Host: the answer arrives on stdin, from the terminal's input line
      `Write-Host -NoNewline '${i.split(' ')[4]} is not installed. Download and install it with winget, accepting its license? [Y/n] '`,
      // Enter alone is yes; no input at all (null: the pipe closed) is not
      "$a = [Console]::In.ReadLine(); if ($null -eq $a -or $a -notmatch '^\\s*(y(es)?)?\\s*$') { Write-Host 'Cancelled, nothing was downloaded.'; exit 1 }",
      i, 'if ($LASTEXITCODE) { exit $LASTEXITCODE }',
    ]),
    ...(installs.length ? [REFRESH_PATH] : []),
    // npm.ps1 and friends are refused under Windows' default script policy; their .cmd twins aren't.
    "foreach ($n in 'npm','npx','pnpm','yarn') { if (Get-Command \"$n.cmd\" -ErrorAction Ignore) { Set-Alias $n \"$n.cmd\" } }",
    command,
    // -Command alone turns every failure into exit code 1
    'if (-not $?) { if ($LASTEXITCODE) { exit $LASTEXITCODE }; exit 1 }',
  ].join('\n');
}

export { useCmd, neededInstalls, psScript };
