import * as fs from "node:fs";
import * as path from "node:path";
import type { Provider } from "./provider.js";
import { selfCommand } from "./setup.js";

/**
 * `/switch` inside Claude Code: a skill in the primary home, which every
 * account shares. Its command runs before anything is sent to the model, so
 * it still works for an account that's at its limit.
 */

const MARKER = "Written by `agent-switch setup`";
const END = "AGENT_SWITCH_ACCOUNT_NAME";

export function commandFile(provider: Provider): string {
  return path.join(provider.primaryHome(), "skills", "switch", "SKILL.md");
}

/**
 * The account's name goes in as a quoted here-document: Claude Code puts what
 * was typed into the command as it is, and there the shell can't run it.
 */
export function commandText(): string {
  const self = selfCommand("bash");
  return `---
description: Switch this conversation to another Claude account
argument-hint: "[account]"
disable-model-invocation: true
allowed-tools: Bash(${self} reopen:*)
---

<!-- ${MARKER}; \`agent-switch setup --undo\` removes it. -->

\`\`\`!
${self} reopen --session=\${CLAUDE_SESSION_ID} <<'${END}'
$ARGUMENTS
${END}
\`\`\`

agent-switch has already done this. Repeat its message above to the user, word for word, and do nothing else.
`;
}

export interface CommandSetup {
  state: "added" | "updated" | "already" | "skipped";
  reason?: string;
}

function read(file: string): string | undefined {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}

/** Whether \`/switch\` in Claude Code is ours. */
export function commandInstalled(provider: Provider): boolean {
  return read(commandFile(provider))?.includes(MARKER) ?? false;
}

export function installCommand(provider: Provider): CommandSetup {
  const file = commandFile(provider);
  const own = path.join(provider.primaryHome(), "commands", "switch.md");
  const current = read(file);
  if (fs.existsSync(own) || (current === undefined ? fs.existsSync(path.dirname(file)) : !current.includes(MARKER))) {
    return { state: "skipped", reason: "you already have a /switch command of your own" };
  }
  const text = commandText();
  if (current === text) return { state: "already" };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return { state: current === undefined ? "added" : "updated" };
}

/** Take our /switch back out; returns whether there was one. */
export function removeCommand(provider: Provider): boolean {
  if (!commandInstalled(provider)) return false;
  const file = commandFile(provider);
  fs.rmSync(file);
  try {
    fs.rmdirSync(path.dirname(file)); // only if nothing else is in it
  } catch {
    // someone keeps files there
  }
  return true;
}
