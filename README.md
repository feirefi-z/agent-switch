# agent-switch

Use several Claude Code subscriptions on one machine, and switch between them in a click.

- **Switch accounts.** Pick which subscription new `claude` sessions start as.
- **See every account's limits** at a glance, with when they reset.
- **Never hit the wall.** Near a limit, it warns you, or moves new sessions to an account with room.
- **One setup.** All accounts share your history, settings, skills, plugins, MCP servers and `CLAUDE.md`. Only the login differs.

Works on macOS, Linux and Windows.

## Quick start

**1. Install**

```sh
brew install feirefi-z/tap/agent-switch
```

Installed it from `galawaydude/tap` before? Run `brew untap galawaydude/tap` first; the tap moved.

No Homebrew? With Node 20+:

```sh
npm install -g https://github.com/feirefi-z/agent-switch/releases/latest/download/agent-switch.tgz
```

You also need [Claude Code](https://docs.claude.com/claude-code), signed in as usual. That login becomes your **Main** account.

**2. Connect `claude`**

```sh
agent-switch setup
```

This connects Claude Code in your terminal **and in VS Code, Cursor, Windsurf, VSCodium and Zed** to the account you pick. For the terminal it adds one line to your shell's startup file; for each editor it sets one option in its settings. Then open a new terminal, and start a new Claude conversation in your editor. It also adds `/switch` to Claude Code. `agent-switch setup --undo` takes it all back out. If you skip this step, the page offers a **Connect claude** button.

**3. Open it**

```sh
agent-switch ui
```

A page opens in your browser. Click **+ Add account**, give it a name, and sign in to your other subscription in the private window that opens. Then click **Use** on whichever account you want, and `claude` starts as that account from then on.

Something not working? Run `agent-switch doctor`.

## Everyday use

**The page** (`agent-switch ui`) shows every account with its limits. From there you can:
- **Use** an account: new `claude` sessions start as it. Sessions already running stay put.
- **+ Add account**, **Rename**, **Remove**, or **Sign in again** when a login has lapsed.
- Choose **Warn me** or **Switch for me** for when the active account nears its limit, and at what percentage.
- Move accounts **↑** or **↓** to say which one to prefer when the active account nears its limit. Until you do, it's the one with the most room.

Close it with **Stop** at the bottom, or Ctrl+C in the terminal.

**Prefer the terminal?** The same things as commands:

```sh
agent-switch status            # every account's limits
agent-switch use personal      # new sessions start as Personal
agent-switch use next          # cycle to the next account
agent-switch add Work          # sign in to another subscription
agent-switch mode auto 90      # switch automatically at 90%
agent-switch order work main   # near a limit, prefer Work, then Main (--reset to undo)
agent-switch run --as main     # one session as another account, without switching
```

**In the middle of a conversation?** Type `/switch personal` in Claude Code, then `/exit`: the same conversation reopens as Personal, and new sessions use it too. Claude says the conversation belongs to another account: choose **Copy to … and continue** (not **Change login**, which replaces that account's sign-in). `/switch` alone takes the next account. It works even when the account you're on has hit its limit. In an editor, start a new conversation after `/switch` instead.

`asw` is a short alias for `agent-switch`. Accounts can be named by id, name or email.

## Good to know

- **Sign in to new accounts in the private window.** A normal window would quietly reuse the account you're already signed in to. If the wrong window opens, use the page's **Open the sign-in page** link in a private window yourself.
- **Don't log out of Claude Code** to add an account. Logging out revokes the saved login.
- **Running sessions never move.** Switching only affects sessions you start afterwards. `/switch` is no exception: it waits for you to exit, then starts Claude again.
- **Editors:** VS Code, Cursor, Windsurf, VSCodium and Zed follow your choice once `agent-switch setup` has connected them (macOS and Linux). In Zed, install Claude Agent from its agent registry first; Zed then runs your own `claude`, which needs to be 2.1.327 or newer. JetBrains IDEs run Claude in their built-in terminal, so the terminal hook should cover them. The Claude desktop app has its own sign-in, separate from Claude Code, so it's out of scope. On Windows, editors keep using your Main account for now.
- **`claude` always starts.** If agent-switch can't decide (no network, broken state), it warns and starts Claude Code as usual.
- **Paused numbers are normal.** Accounts you haven't used for a while show their last-known limits until a session runs as them: `agent-switch run --as <name>` refreshes them.
- **Your logins stay where Claude Code keeps them**: the Keychain on macOS, and a file in each account's folder elsewhere. agent-switch never copies or refreshes login tokens.

## How it works

agent-switch is a launcher, not a proxy. It never sits between Claude Code and Anthropic.

- Each added account gets its own folder, which holds only its login. Everything else links back to `~/.claude`.
- The `claude` shell function starts the real Claude Code with `CLAUDE_CONFIG_DIR` pointed at the account you picked.
- In VS Code-family editors, the Claude Code extension's `claudeCode.claudeProcessWrapper` setting points at a small script that does the same for the extension's own copy of Claude.
- In Zed, the Claude Agent's `agent_servers."claude-acp".env.CLAUDE_CODE_EXECUTABLE` points at a similar script that starts your `claude` through agent-switch.
- Limits come from the same Anthropic endpoint Claude Code's `/usage` reads.
- The page is only a display: every click runs an `agent-switch` command. It's reachable only from your own machine, behind a one-time link.

More detail is in [docs/DESIGN.md](docs/DESIGN.md).

## Reference

<details>
<summary>All commands</summary>

| Command | What it does |
|---|---|
| `ui [--port <n>] [--no-open]` | Open the page |
| `status [--refresh] [--json]` | Limits for every account |
| `list [--json]` | Show accounts |
| `use [account\|next]` | Choose the account new sessions use |
| `add [name]` | Sign in to another subscription |
| `login <account>` | Sign an account in again |
| `rename <account> <name>` | Rename an account |
| `remove <account>` | Forget an account and delete its folder |
| `mode [manual\|auto] [threshold]` | Warn or switch automatically near a limit |
| `check [--notify] [--quiet]` | Refresh limits and apply the switching rule (for cron) |
| `run [--as <account>] [-- args]` | Start Claude Code (what the `claude` function calls) |
| `setup [--undo]` | Connect `claude` in your terminal and editors |
| `shell-init [bash\|zsh\|fish\|powershell]` | Print the `claude` shell function |
| `adopt <dir> [name]` | Register a config folder that's already signed in |
| `doctor` | Check the setup |

</details>

<details>
<summary>Platform notes</summary>

| | Logins | Shared setup | Notes |
|---|---|---|---|
| macOS | Keychain, one entry per account folder | symlinks | Removing an account also deletes its Keychain entry |
| Linux | `.credentials.json` in each account folder | symlinks | |
| Windows | `.credentials.json` in each account folder | junctions for folders, symlinks for files | File symlinks need Developer Mode; `doctor` says which files aren't shared without it. Quit Claude before removing an account |

State lives in `~/.local/state/agent-switch`, or `%LOCALAPPDATA%\agent-switch` on Windows.

</details>

<details>
<summary>Environment variables</summary>

| Variable | Effect |
|---|---|
| `AGENT_SWITCH_BROWSER` | Command that opens a URL in a private window, for signing in |
| `AGENT_SWITCH_STATE_DIR` | Where account folders and caches live |
| `AGENT_SWITCH_NO_CHECK` | Skip the limit check when starting `claude` |
| `AGENT_SWITCH_NO_NOTIFY` | Never send desktop notifications |
| `AGENT_SWITCH_CLAUDE_BIN` | Use this `claude` binary instead of the one on `PATH` |

</details>

<details>
<summary>Develop</summary>

```sh
git clone https://github.com/feirefi-z/agent-switch && cd agent-switch
npm install
npm test          # builds, then runs the tests against a sandboxed home folder
node dist/cli.js help
```

To release, raise `version` in `package.json` and add a matching `## <version>` section to `CHANGELOG.md`. Once that's on `main`, the release is published with its notes and package, and Homebrew picks it up within the hour.

</details>

## Roadmap

- More agents: Codex, Grok and others.

## License

MIT
