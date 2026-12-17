import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { claude } from "./claude.js";
import { commandFile, commandInstalled, installCommand, removeCommand } from "./command.js";
import { beginLogin, registerLogin } from "./homes.js";
import { load } from "./registry.js";
import { isPrint, reopenArgs } from "./reopen.js";
import { fakeLogin, sandbox } from "./test-helpers.js";

const CLI = fileURLToPath(new URL("./cli.js", import.meta.url));
const SESSION = "11111111-2222-3333-4444-555555555555";
let home: string;

beforeEach(() => {
  home = sandbox();
  fakeLogin(path.join(home, ".claude"), { accountId: "uuid-main", email: "me@work.com" });
  const pending = beginLogin(claude, "Personal");
  fakeLogin(pending, { accountId: "uuid-personal", email: "me@home.com" });
  registerLogin(claude, pending, "Personal");
  fs.mkdirSync(path.join(home, ".claude", "projects", "-work"), { recursive: true });
  fs.writeFileSync(path.join(home, ".claude", "projects", "-work", `${SESSION}.jsonl`), "{}\n");
});

function cleanEnv(extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const key of ["CLAUDE_CONFIG_DIR", "OMARCHY_AGENT_CLAUDE_HOME", "AGENT_SWITCH_ACCOUNT", "AGENT_SWITCH_REOPEN"]) delete env[key];
  return { ...env, AGENT_SWITCH_NO_CHECK: "1", AGENT_SWITCH_NO_NOTIFY: "1", ...extra };
}

/**
 * Run a stand-in `claude` that reports its account and arguments, and types
 * the next of `switches` ("" for none) into /switch before it exits.
 */
function run(args: string[], switches: string[], options: { session?: string; exit?: number } = {}) {
  const dir = path.join(home, "bin", "node_modules", "fake");
  fs.mkdirSync(dir, { recursive: true });
  const script = path.join(dir, "cli.js");
  const left = path.join(home, "switches.json");
  fs.writeFileSync(left, JSON.stringify(switches));
  fs.writeFileSync(
    script,
    `const fs = require("fs"), { spawnSync } = require("child_process");
console.log(process.env.AGENT_SWITCH_ACCOUNT + ": " + process.argv.slice(2).join(" "));
const [next, ...rest] = JSON.parse(fs.readFileSync(${JSON.stringify(left)}, "utf8"));
fs.writeFileSync(${JSON.stringify(left)}, JSON.stringify(rest));
if (next) {
  const r = spawnSync(process.execPath, [${JSON.stringify(CLI)}, "reopen", "--session=${options.session ?? SESSION}"], { input: next + "\\n", encoding: "utf8" });
  console.log("> " + (r.stdout + r.stderr).trim());
}
process.exit(${options.exit ?? 0});
`,
  );
  let bin = path.join(home, "bin", "claude");
  if (process.platform === "win32") {
    bin += ".cmd";
    fs.writeFileSync(bin, `@ECHO off\r\n"%_prog%"  "%dp0%\\node_modules\\fake\\cli.js" %*\r\n`);
  } else fs.writeFileSync(bin, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 });
  const result = spawnSync(process.execPath, [CLI, "run", "--", ...args], { env: cleanEnv({ AGENT_SWITCH_CLAUDE_BIN: bin }), encoding: "utf8" });
  return { status: result.status, lines: result.stdout.trim().split("\n"), err: result.stderr };
}

test("/switch then /exit reopens the same conversation as the other account", () => {
  const { status, lines, err } = run(["--model", "opus", "fix the bug"], ["Personal"]);
  assert.equal(status, 0);
  assert.equal(lines[0], "main: --model opus fix the bug");
  assert.match(lines[1]!, /^> Switched to Personal .*Type \/exit/);
  assert.equal(lines[2], `personal: --resume ${SESSION} --model opus`);
  assert.equal(lines.length, 3);
  assert.match(err, /reopening the conversation as Personal/);
  assert.equal(load(claude).active, "personal", "new sessions follow too");
  assert.deepEqual(fs.readdirSync(path.join(process.env.AGENT_SWITCH_STATE_DIR!, "reopen")), [], "nothing left behind");
});

test("it can switch again, and back", () => {
  const { lines } = run([], ["personal", "main"]);
  assert.deepEqual(lines.filter((l) => !l.startsWith(">")), ["main: ", `personal: --resume ${SESSION}`, `main: --resume ${SESSION}`]);
});

test("no switch, or a Claude that didn't exit normally, reopens nothing", () => {
  assert.deepEqual(run([], []).lines, ["main:"]);
  const killed = run([], ["personal"], { exit: 129 });
  assert.equal(killed.status, 129);
  assert.equal(killed.lines.length, 2);
});

test("an unknown or signed-out account changes nothing", () => {
  const unknown = run([], ["nobody; touch x"]);
  assert.match(unknown.lines[1]!, /No Claude account named "nobody; touch x"/);
  assert.equal(unknown.lines.length, 2);
  fs.rmSync(path.join(load(claude).accounts[1]!.home, ".credentials.json"));
  const out = run([], ["personal"]);
  assert.match(out.lines[1]!, /isn't signed in, so nothing changed/);
  assert.equal(out.lines.length, 2);
  assert.equal(load(claude).active, "main");
});

test("a conversation that was never saved starts fresh instead of failing", () => {
  assert.equal(run(["--verbose"], ["personal"], { session: "99999999-0000-0000-0000-000000000000" }).lines[2], "personal: --verbose");
});

test("without agent-switch run behind it, /switch says how to continue", () => {
  const result = spawnSync(process.execPath, [CLI, "reopen", `--session=${SESSION}`], { env: cleanEnv({}), input: "personal\n", encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.match(result.stdout, new RegExp(`claude --resume ${SESSION}`));
});

test("reopenArgs keeps options and drops the prompt and the choice of conversation", () => {
  const args = (line: string) => reopenArgs(line.split(" "), "id").join(" ");
  assert.equal(args("--permission-mode auto --allowed-tools Read Edit --verbose hello"), "--resume id --permission-mode auto --allowed-tools Read Edit --verbose");
  assert.equal(args("-c --model opus"), "--resume id --model opus");
  assert.equal(args("--resume old --fork-session -w tree --settings=x.json"), "--resume id --settings=x.json");
  assert.equal(args("--disallowed-tools Bash -- do it"), "--resume id --disallowed-tools Bash");
  assert.ok(isPrint(["-p", "hi"]));
  assert.ok(!isPrint(["--", "-p"]));
});

test("setup adds /switch for every account once, and undo removes it", () => {
  const file = commandFile(claude);
  assert.equal(installCommand(claude).state, "added");
  assert.equal(installCommand(claude).state, "already");
  assert.ok(fs.existsSync(path.join(load(claude).accounts[1]!.home, "skills", "switch", "SKILL.md")), "added accounts share it");
  fs.appendFileSync(file, "old\n");
  assert.equal(installCommand(claude).state, "updated");
  assert.equal(removeCommand(claude), true);
  assert.equal(fs.existsSync(path.dirname(file)), false);
  assert.equal(removeCommand(claude), false);
});

test("a /switch of someone's own is left alone", () => {
  const file = commandFile(claude);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "mine");
  assert.equal(installCommand(claude).state, "skipped");
  assert.equal(removeCommand(claude), false);
  assert.equal(fs.readFileSync(file, "utf8"), "mine");
  fs.rmSync(path.dirname(file), { recursive: true });
  fs.mkdirSync(path.join(home, ".claude", "commands"), { recursive: true });
  fs.writeFileSync(path.join(home, ".claude", "commands", "switch.md"), "mine");
  assert.equal(installCommand(claude).state, "skipped");
  assert.equal(commandInstalled(claude), false);
});
