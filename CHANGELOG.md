# Changelog

## 0.6.0 (2026-12-18)

- `/switch <account>` in Claude Code: then `/exit`, and the same conversation reopens as that account. `agent-switch setup` adds it (run it again after upgrading) and `setup --undo` removes it; a `/switch` of your own is left alone.
- Order your accounts: `agent-switch order work personal`, or ↑ and ↓ on the page. Near a limit, the first account in your order that isn't close to its own limit is suggested (or switched to in auto mode), and `use next` follows the same order. Without an order nothing changes: the account with the most room comes first. `order --reset` goes back to that.
- Editors: `agent-switch setup` connects Zed's Claude Agent too (macOS and Linux). It sets `agent_servers."claude-acp".env.CLAUDE_CODE_EXECUTABLE` in Zed's settings to a script that starts your `claude` as the account you picked. Comments and layout are kept, the original is backed up, an executable you set yourself is never overwritten, and `setup --undo` restores the file exactly. Zed is skipped, with the reason, when Claude Agent isn't installed there or `claude` is older than 2.1.327.

## 0.5.0 (2026-11-06)

- Editors: `agent-switch setup` connects VS Code, VS Code Insiders, Cursor, Windsurf and VSCodium (macOS and Linux). It sets the Claude Code extension's `claudeCode.claudeProcessWrapper` to a small script that starts the extension's own claude as the account you picked. `settings.json` comments and layout are kept, the original is backed up, and a wrapper you set yourself is never overwritten. `setup --undo` reverses it.
- The page's banner and `doctor` report which editors are connected.
- New hidden command `agent-switch wrap <claude> [args]`, which the editor wrapper runs. It prints nothing to stdout and passes every signal on.

## 0.4.0 (2026-11-06)

- `agent-switch setup` connects `claude` in your terminal by itself: it adds a guarded, marked line to your shell's startup file (zsh, bash, fish, PowerShell) and `setup --undo` removes it. Symlinked dotfiles stay symlinks.
- The page shows a **Connect claude** banner until that's done, and `add` and `use` offer it once in the terminal.
- `doctor` and `status --json` report whether `claude` is connected.

## 0.3.0 (2026-11-05)

- `agent-switch ui`: a local page to see limits and to add, switch, rename and remove accounts. It's only a display: every action runs an `agent-switch` command.
- `add --events` and `login --events` report sign-in progress as `@@agent-switch <event> <detail>` lines (the sign-in link, the code prompt, `done` or `error`) and read a pasted code from stdin, for UIs.
- `use`, `rename`, `remove` and `mode` take `--json`.

## 0.2.0 (2026-11-05)

Cross-platform: Linux, macOS and Windows.

- macOS: logins are read from the Keychain, where Claude Code keeps one entry per account folder. Removing an account deletes its entry. Running sessions are detected before a remove.
- Windows: junctions for shared folders, PowerShell `shell-init`, npm `claude.cmd` shims run through Node, private-window sign-in with installed browsers. State lives under `%LOCALAPPDATA%`.
- Sign-in now happens in the account's final folder (macOS keys logins by folder path). Interrupted v0.1 sign-ins are still recovered.
- Removing an account unlinks its links before deleting, so it can never reach into `~/.claude`.
- `add` asks for a name when none is given.
- Install with Homebrew: `brew install galawaydude/tap/agent-switch`.

## 0.1.0 (2026-11-05)

First release. Claude Code on Linux.

- Several Claude subscriptions on one machine. Added accounts get their own login and share everything else with `~/.claude`.
- `add` signs in through a private browser window; `login` signs an account in again; `adopt` and `import omarchy` take over existing logins in place.
- `use`, `rename`, `remove`, `list`.
- `run` and `shell-init`: `claude` starts as the active account. Nested sessions keep their parent's account, and a hand-set `CLAUDE_CONFIG_DIR` is respected.
- `status`: every account's session, weekly and model-scoped limits with reset times.
- Switching policy: `manual` warns and names the account with room, `auto` moves new sessions there. `check --notify` runs it from a timer.
- `doctor` checks the whole setup.
- Never refreshes or copies OAuth tokens. All state files are private and written atomically under a lock.
