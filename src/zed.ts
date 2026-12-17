import { spawnSync } from "node:child_process";
import * as path from "node:path";
import { userHome } from "./paths.js";
import { getPath, removePath, setPath } from "./jsonc.js";
import { platform } from "./platform.js";

/**
 * Zed runs Claude in its agent panel through the Claude Agent ACP adapter
 * ("claude-acp" in Zed's agent registry). The adapter starts the Claude CLI
 * named by CLAUDE_CODE_EXECUTABLE when it is set, and Zed passes
 * `agent_servers."claude-acp".env` from its settings to the adapter. So
 * agent-switch sets that variable to a script that runs
 * `agent-switch wrap <your claude>`.
 */

export const AGENT = "claude-acp";
export const VARIABLE = "CLAUDE_CODE_EXECUTABLE";
const PATH = ["agent_servers", AGENT, "env", VARIABLE];

/** The oldest Claude Code the adapter accepts in CLAUDE_CODE_EXECUTABLE. */
export const MIN_CLAUDE = "2.1.327";

/** Zed's settings.json, where Zed keeps it on this OS (not Windows: no script wrappers there). */
export function zedSettingsFile(): string | undefined {
  switch (platform()) {
    case "darwin":
      return path.join(userHome(), ".config", "zed", "settings.json");
    case "win32":
      return undefined;
    default:
      return path.join(process.env.FLATPAK_XDG_CONFIG_HOME || process.env.XDG_CONFIG_HOME || path.join(userHome(), ".config"), "zed", "settings.json");
  }
}

// ----------------------------------------------------------------- Zed itself

/** Whether Zed's settings have the Claude Agent from its registry (or a custom one by that id). */
export function hasClaudeAgent(text: string): boolean {
  const agent = getPath(text, ["agent_servers", AGENT]);
  return agent !== null && typeof agent === "object";
}

export function zedExecutable(text: string): string | undefined {
  const value = getPath(text, PATH);
  return typeof value === "string" ? value : undefined;
}

export function withZedExecutable(text: string, file: string): string | undefined {
  return setPath(text, PATH, file);
}

export function withoutZedExecutable(text: string): string {
  return removePath(text, PATH);
}

/** Whether a version string is at least another (major.minor.patch). */
export function atLeast(version: string, min: string): boolean {
  const a = version.split(".").map(Number);
  const b = min.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
}

/** The Claude Code version a binary reports, if it says. */
export function claudeVersion(binary: string): string | undefined {
  try {
    const result = spawnSync(binary, ["--version"], { encoding: "utf8", timeout: 10_000 });
    return /(\d+\.\d+\.\d+)/.exec(result.stdout ?? "")?.[1];
  } catch {
    return undefined;
  }
}
