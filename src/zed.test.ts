import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { claude } from "./claude.js";
import { connectEditors, disconnectEditors, editorStatus, parseJsonc, zedWrapperPath } from "./editors.js";
import { beginLogin, registerLogin } from "./homes.js";
import { use } from "./registry.js";
import { fakeLogin, sandbox } from "./test-helpers.js";
import { getPath, removePath, setPath } from "./jsonc.js";
import { atLeast, withoutZedExecutable, withZedExecutable, zedExecutable } from "./zed.js";

const posix = process.platform !== "win32";
const W = "/state/bin/claude-zed";
const KEYS = ["agent_servers", "claude-acp", "env", "CLAUDE_CODE_EXECUTABLE"];
let home: string;

beforeEach(() => {
  home = sandbox();
  delete process.env.AGENT_SWITCH_CLAUDE_BIN;
});

/** Like a Zed settings file with the Claude Agent installed from the registry. */
const ZED = `// Zed settings
//
// For information on how to configure Zed, see the docs.
{
  "agent_servers": {
    "claude-acp": {
      "default_config_options": {
        "model": "opus",
      },
      "type": "registry"
    }
  },
  "theme": {
    "mode": "system",
    "dark": "Ayu Dark",
  },
}
`;

// ------------------------------------------------------------ settings.json

test("the executable is set in Zed's settings without disturbing them", () => {
  const next = withZedExecutable(ZED, W)!;
  assert.equal(zedExecutable(next), W);
  assert.match(next, /\/\/ For information/, "comments survive");
  const after = parseJsonc(next) as any;
  const before = parseJsonc(ZED) as any;
  assert.deepEqual(after.theme, before.theme);
  assert.equal(after.agent_servers["claude-acp"].type, "registry");
  assert.deepEqual(after.agent_servers["claude-acp"].default_config_options, { model: "opus" });
  assert.match(next, /\n {6}"env": \{\n {8}"CLAUDE_CODE_EXECUTABLE": /, "indentation is matched");
});

test("other environment variables are kept, and an old value is replaced in place", () => {
  const text = '{ "agent_servers": { "claude-acp": { "type": "registry", "env": { "A": "1", "CLAUDE_CODE_EXECUTABLE": "/old" } } } }';
  const next = withZedExecutable(text, W)!;
  assert.deepEqual(getPath(next, ["agent_servers", "claude-acp", "env"]), { A: "1", CLAUDE_CODE_EXECUTABLE: W });
});

test("paths are created in empty and sparse files", () => {
  for (const text of ["", "{}", "{\n}\n", '{ "a": [1, { "b": "}" }] }', "{\n  // only a comment\n}"]) {
    const next = setPath(text, KEYS, W);
    assert.ok(next, `edited: ${JSON.stringify(text)}`);
    assert.equal(getPath(next!, KEYS), W);
  }
});

test("a file that can't be edited safely is left alone", () => {
  for (const text of ["[1]", "{ broken", '{ "agent_servers": [] }', '{ "agent_servers": { "claude-acp": "x" } }']) {
    assert.equal(setPath(text, KEYS, W), undefined, text);
  }
});

test("removing the executable keeps the rest, and drops an env it emptied", () => {
  const back = withoutZedExecutable(withZedExecutable(ZED, W)!);
  assert.equal(back, ZED, "the file comes back exactly as it was");
  assert.match(back, /For information/);
  const kept = removePath('{ "agent_servers": { "claude-acp": { "env": { "A": "1", "CLAUDE_CODE_EXECUTABLE": "x" } } } }', KEYS);
  assert.deepEqual(getPath(kept, ["agent_servers", "claude-acp", "env"]), { A: "1" });
});

test("versions compare numerically", () => {
  assert.ok(atLeast("2.1.351", "2.1.327"));
  assert.ok(atLeast("2.1.327", "2.1.327"));
  assert.ok(atLeast("3.0.0", "2.1.327"));
  assert.ok(!atLeast("2.1.99", "2.1.327"));
});

// ------------------------------------------------------------ connecting

function zedSettings(text: string): string {
  const dir = path.join(home, ".config", "zed");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "settings.json");
  fs.writeFileSync(file, text);
  return file;
}

/** A stand-in for the user's claude: reports its version, or how it was started. */
function fakeClaude(version = "2.1.351"): string {
  const file = path.join(home, "claude");
  fs.writeFileSync(
    file,
    `#!/bin/sh\n[ "$1" = "--version" ] && { echo "${version} (Claude Code)"; exit 0; }\necho "home=\${CLAUDE_CONFIG_DIR-unset} args=$*"\nexit 7\n`,
    { mode: 0o755 },
  );
  process.env.AGENT_SWITCH_CLAUDE_BIN = file;
  return file;
}

const cleanEnv = () => {
  const env: NodeJS.ProcessEnv = { ...process.env, AGENT_SWITCH_NO_CHECK: "1", AGENT_SWITCH_NO_NOTIFY: "1" };
  for (const key of ["CLAUDE_CONFIG_DIR", "OMARCHY_AGENT_CLAUDE_HOME", "AGENT_SWITCH_ACCOUNT", "AGENT_SWITCH_CLAUDE_BIN"]) delete env[key];
  return env;
};

test("setup connects Zed's Claude Agent, which then starts as the active account", { skip: !posix }, () => {
  fakeLogin(path.join(home, ".claude"), { accountId: "uuid-main", email: "me@work.com" });
  const pending = beginLogin(claude, "Personal");
  fakeLogin(pending, { accountId: "uuid-personal", email: "me@home.com" });
  const personal = registerLogin(claude, pending, "Personal").home;
  use(claude, "personal");
  fakeClaude();
  const file = zedSettings(ZED);

  assert.deepEqual(connectEditors().connected, ["Zed"]);
  assert.equal(zedExecutable(fs.readFileSync(file, "utf8")), zedWrapperPath());
  assert.ok(fs.existsSync(`${file}.agent-switch-backup`));
  assert.deepEqual(connectEditors().already, ["Zed"]);

  // The adapter runs it with claude's own arguments.
  const result = spawnSync(zedWrapperPath(), ["--output-format", "stream-json"], { encoding: "utf8", env: cleanEnv() });
  assert.equal(result.stdout, `home=${personal} args=--output-format stream-json\n`);
  assert.equal(result.status, 7);

  assert.deepEqual(disconnectEditors(), ["Zed"]);
  assert.deepEqual(parseJsonc(fs.readFileSync(file, "utf8")), parseJsonc(ZED));
  assert.equal(fs.existsSync(zedWrapperPath()), false);
});

test("Zed without the Claude Agent installed is skipped, untouched", { skip: !posix }, () => {
  fakeClaude();
  const file = zedSettings('{ "theme": "One Dark" }');
  const result = connectEditors();
  assert.match(result.skipped[0]!.reason, /install Claude Agent/);
  assert.equal(fs.readFileSync(file, "utf8"), '{ "theme": "One Dark" }');
  assert.ok(editorStatus()[0]!.blocked);
});

test("Zed is skipped when claude is too old for its adapter", { skip: !posix }, () => {
  fakeClaude("2.1.100");
  const file = zedSettings(ZED);
  assert.match(connectEditors().skipped[0]!.reason, /2\.1\.327 or newer/);
  assert.equal(fs.readFileSync(file, "utf8"), ZED);
});

test("Zed with its own executable is left alone", { skip: !posix }, () => {
  fakeClaude();
  const own = withZedExecutable(ZED, "/my/claude")!;
  const file = zedSettings(own);
  assert.match(connectEditors().skipped[0]!.reason, /its own wrapper/);
  assert.deepEqual(disconnectEditors(), []);
  assert.equal(fs.readFileSync(file, "utf8"), own);
});

test("if agent-switch is uninstalled, Zed's wrapper still starts claude", { skip: !posix }, () => {
  fakeClaude();
  zedSettings(ZED);
  connectEditors();
  const script = fs.readFileSync(zedWrapperPath(), "utf8").replace(/^cli=.*$/m, "cli='/nonexistent/agent-switch'");
  fs.writeFileSync(zedWrapperPath(), script);
  const result = spawnSync(zedWrapperPath(), ["x"], { encoding: "utf8", env: cleanEnv() });
  assert.equal(result.stdout, "home=unset args=x\n");
});
