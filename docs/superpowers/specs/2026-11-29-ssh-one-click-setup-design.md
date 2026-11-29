# SSH one-click setup: design

## Intent

Setting up SSH in Breeze today needs a terminal: install the Windows SSH server from an administrator PowerShell,
run `ssh-keygen`, append the public key to `administrators_authorized_keys`, fix its permissions with `icacls`, and
split an `ssh user@host -p port` command into form fields by hand. The password route failed on a Microsoft account
with Windows Hello-only sign-in. The user's words: "this is so hard to use, make it all terminal less to setup, in
Breeze Code".

**Success:**

1. Windows, no SSH set up: Settings > SSH > "Set up this PC", approve one Windows (UAC) prompt, accept the host key,
   and a terminal tab is signed in to this PC. No typed command, no typed password.
2. A remote server: paste its `ssh ...` line, save, "Set up key sign-in", type the server password once. Later
   connects and port forwards ask for no password.

## Today

- `src/main/ssh.ts` (plain Node, tested): host validation, ssh arguments, `AskpassBridge`, `TunnelManager`.
- `src/main/sshaskpass.ts`: the askpass helper.
- `src/main/main.ts` (around the "SSH:" section): `ssh:*` IPC handlers. `src/main/preload.ts`: `api.ssh`.
- `src/renderer/breeze/ssh.ts`: Settings > SSH pane, remote menu, Ports tab, ask dialogs.
- `src/renderer/breeze/core.ts`: API types. `platform.ts`: `demoApi()`. `breeze.css`: styles.
- `test/ssh.test.js`.

All of this SSH work is **uncommitted** in the working tree, alongside other uncommitted changes.

## Approaches

| Approach | Trade-off | Verdict |
|---|---|---|
| Breeze does each step itself (buttons) | Needs one elevated script on Windows | **Chosen** |
| In-app instructions with copy buttons | Less code, still needs a terminal | Rejected: fails the goal |
| Ship an SSH server inside Breeze | No UAC, but a large new attack surface | Rejected |

## Design

### 1. Paste to fill (Add host form)

A first field, "Paste an SSH command or address". It fills User, Host, Port and Identity file from:
`ssh user@host`, `ssh -p 2222 user@host`, `ssh -i path -l user host`, `user@host`, `user@host:2222`, `host`,
`[ipv6]:2222`. Flags in any order; quoted identity paths work. Name defaults to the host if empty. Unsupported
options are ignored and named in one line under the field. The text is only parsed, never executed, and the result
still goes through `validHost`.

### 2. Key sign-in

- Breeze's own key: `~/.ssh/breeze_ed25519`. Created with the system `ssh-keygen` (argument array, no shell, empty
  passphrase, comment `breeze-code`). Create `~/.ssh` if missing. Never overwrite an existing file; if the private
  key exists without its `.pub`, derive the `.pub` from it. The private key's contents never go to the renderer.
- Each saved host row gets **Set up key sign-in**. A small dialog asks the server type (Linux or macOS, default;
  Windows) and says: the key has no passphrase, anyone who can copy the file can use it.
- Breeze runs ssh through the existing askpass bridge (password asked in the app, never stored). The remote command
  is a **constant string**; the public key goes over **stdin**. Nothing from the page is put into a remote command.
  - POSIX: run under `sh` (the login shell may not be POSIX). `~/.ssh` 700, `authorized_keys` 600, no duplicate
    line, safe when the file lacks a trailing newline.
  - Windows: `powershell -NoProfile -NonInteractive -EncodedCommand ...`. Administrators use
    `%ProgramData%\ssh\administrators_authorized_keys` (ACL: Administrators and SYSTEM only, by SID); others use
    their own `.ssh\authorized_keys`. Same duplicate and newline rules.
- Then verify with a key-only connection (`PasswordAuthentication=no`, `KbdInteractiveAuthentication=no`, host key
  still asked). Only on success, set the host's identity file to the key and show "Key sign-in is ready". If the
  host already had another identity file, replace it only on success.
- **Copy public key** button beside it, for providers that take a pasted key in their dashboard, with
  **Use Breeze's key** to set the identity file without installing.

### 3. Set up this PC (Windows only; hidden elsewhere)

A card above Hosts with a state read **without elevation**: Not installed, Off, On, Working. Read service state by
numeric code, not localized text.

- Before anything runs, the card lists what will change, in plain words. The button then raises one UAC prompt.
- **Set up / Turn on** (one elevated script):
  1. Install `OpenSSH.Server~~~~0.0.1.0` if missing.
  2. Only if this run installed it: disable the `OpenSSH-Server-In-TCP` firewall rule, so only this PC can connect.
     If the server was already installed, leave the firewall alone and say that other devices on the network may be
     able to reach it.
  3. Start `sshd`. Leave its startup type unchanged.
  4. Add Breeze's public key: `administrators_authorized_keys` if the **signed-in** user is in the Administrators
     group (check the SID in the unelevated token), else that user's `.ssh\authorized_keys` (can be done
     unelevated). Same duplicate, newline and ACL rules as above.
  5. Back in Breeze: save or update one host named "This PC" (`127.0.0.1`, port 22, current user, Breeze's key).
     Offer **Connect**.
- **Turn off** (elevated): stop `sshd`, remove only Breeze's key line. Does not uninstall.
- Install can take 15 minutes or more: show "Installing, this can take 15 minutes", keep working if Settings is
  closed, do not kill it on a short timeout, toast when done. One run at a time.
- UAC cancelled: "Setup was cancelled. Nothing changed." Other failures name the failed step.

**Elevation rules (security):** pass the script inline (`-EncodedCommand`); never run a script file from a
user-writable folder. The elevated process must not write to a user-writable path; report with exit codes, then
re-read state unelevated. Every value placed in the script is validated and quoted; the renderer supplies none of
them. Compute username and profile path unelevated, since UAC may elevate as a different account.

### 4. Plain-language failures

When ssh reports `Permission denied`, the terminal tab and the Ports row say "The server rejected the sign-in" and
offer **Set up key sign-in**. A refused connection to This PC offers **Turn on**.

## Goals, non-goals, anti-goals

- **Goals:** the two success paths; clear state; every system change announced first.
- **Non-goals:** passphrases or ssh-agent, importing `~/.ssh/config`, SFTP, editing `sshd_config`, installing an
  SSH server on macOS or Linux, listing a server's open ports, changing port forwarding.
- **Anti-goals:** storing a password; weakening host key checks; opening this PC to the network without saying so;
  any step that sends the user to a terminal.

## Constraints

- Keep every guarantee in the header of `ssh.ts` (argument arrays, no shell, `--` before the destination, validated
  input, loopback-only forwards, `StrictHostKeyChecking=ask`).
- New logic lives in plain-Node modules with injected spawn, filesystem and elevation, so tests never elevate.
- **Building and testing must not change this machine.** No real UAC prompt, no installing, starting or stopping
  services, no firewall changes, no writes to the real `~/.ssh` or `%ProgramData%\ssh`. Use temp folders and fakes.
  `sshd` is currently running here from manual setup: leave it as it is.
- Preserve all uncommitted work. No `git stash`, `checkout`, `reset` or `clean`. Do not commit.
- `src/main` is TypeScript compiled to CommonJS by the root `tsconfig.json`; renderer files are global scripts with
  no imports. Generated `.js` is not edited by hand.
- UI follows `C:\Users\lovep\Downloads\BreezeCode Design System\BreezeCode Design System`: sentence case, plain
  words, no emoji, existing buttons, fields and rows.
- UI check: preview `breeze-static`, page `/src/renderer/breeze.html`, patching `demoApi()`.

## Verification

- `npm test` passes, with new tests for: the paste parser (including hostile input), key creation (no overwrite),
  the remote install commands (constant, key on stdin), authorized_keys edits (duplicate, missing newline, removal
  of only Breeze's line), the elevated script builder (quoting, firewall only after a fresh install), service state
  parsing, and cancelled UAC.
- Browser-pane check of every new state, with screenshots.
- The report states plainly what was not tested for real (UAC, install, a real remote server).

## Left to the builder

Module layout, IPC names, markup, and exact wording not quoted above.
