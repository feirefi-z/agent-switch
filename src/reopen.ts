import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { isRecord, mkdirPrivate, readJson, str, writeJsonAtomic } from "./fsutil.js";
import { isInside, stateRoot } from "./paths.js";
import type { Provider } from "./provider.js";

/**
 * Reopening a conversation as another account (`/switch` in Claude Code).
 *
 * A running Claude can't change accounts, but `agent-switch run` is still
 * there behind it. It gives each Claude it starts the path of a request file;
 * `/switch` writes the account and conversation there, and once that Claude
 * has exited normally, `run` starts it again with both.
 */

export const REOPEN_VARIABLE = "AGENT_SWITCH_REOPEN";

export interface Reopen {
  account: string;
  session: string;
}

function root(): string {
  return path.join(stateRoot(), "reopen");
}

/** A request file of its own for one `agent-switch run`. */
export function newRequestFile(): string {
  return path.join(root(), `${process.pid}-${randomBytes(4).toString("hex")}.json`);
}

/** Where this session's request goes, if an `agent-switch run` is waiting for one. */
export function requestFile(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const file = env[REOPEN_VARIABLE];
  return file && isInside(file, root()) ? file : undefined;
}

export function writeRequest(file: string, request: Reopen): void {
  mkdirPrivate(root());
  writeJsonAtomic(file, request);
}

/** Read a request and clear it, so it's only ever acted on once. */
export function takeRequest(file: string): Reopen | undefined {
  const data = readJson(file);
  fs.rmSync(file, { force: true });
  if (!isRecord(data) || !str(data.account)) return undefined;
  return { account: str(data.account), session: str(data.session) };
}

/** Whether a conversation was saved, so `--resume` will find it. */
export function hasConversation(provider: Provider, session: string): boolean {
  if (!/^[\w-]+$/.test(session)) return false;
  const projects = path.join(provider.primaryHome(), "projects");
  try {
    return fs.readdirSync(projects).some((dir) => fs.existsSync(path.join(projects, dir, `${session}.jsonl`)));
  } catch {
    return false;
  }
}

/** Claude's flags that take no value, so what follows them is the prompt. */
const SWITCHES = new Set([
  "--allow-dangerously-skip-permissions", "--ax-screen-reader", "--bare", "--brief", "--chrome", "--dangerously-skip-permissions",
  "--disable-slash-commands", "--exclude-dynamic-system-prompt-sections", "--ide", "--no-chrome", "--restricted", "--safe-mode",
  "--strict-mcp-config", "--verbose", "--continue", "-c", "--fork-session", "--tmux",
]);

/** Flags that take every word up to the next flag. */
const LISTS = new Set(["--add-dir", "--allowedTools", "--allowed-tools", "--betas", "--disallowedTools", "--disallowed-tools", "--file", "--mcp-config", "--tools"]);

/** Flags that choose which conversation to open, which is settled by now. */
const CHOOSERS = new Set([
  "--continue", "-c", "--resume", "-r", "--session-id", "--fork-session", "--from-pr", "--teleport", "--cloud", "--environment", "--worktree", "-w", "--tmux",
]);

/**
 * The arguments that reopen a conversation: the options Claude was started
 * with, minus the ones that chose a conversation and minus the first prompt,
 * which must not be sent again.
 */
export function reopenArgs(args: readonly string[], session?: string): string[] {
  const kept: string[] = [];
  for (let i = 0; i < args.length; ) {
    const arg = args[i++]!;
    if (arg === "--") break; // only the prompt follows
    if (!arg.startsWith("-")) continue; // the prompt
    const taken = [arg];
    const name = arg.split("=", 1)[0]!;
    if (name === arg && !SWITCHES.has(name)) {
      while (i < args.length && !args[i]!.startsWith("-")) {
        taken.push(args[i++]!);
        if (!LISTS.has(name)) break;
      }
    }
    if (!CHOOSERS.has(name)) kept.push(...taken);
  }
  return session ? ["--resume", session, ...kept] : kept;
}

/** Whether Claude was asked to print and quit, with nobody there to reopen for. */
export function isPrint(args: readonly string[]): boolean {
  const end = args.indexOf("--");
  return (end === -1 ? args : args.slice(0, end)).some((a) => a === "-p" || a === "--print");
}
