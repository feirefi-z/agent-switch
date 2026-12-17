/** Reading and editing JSON with comments and trailing commas (editor settings files), keeping their layout. */

/** Parse JSON with comments and trailing commas, the way VS Code does. */
export function parseJsonc(text: string): unknown {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === "/" && text[i + 1] === "/") {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end - 1;
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 1;
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1") || "{}");
}


function skipSpace(text: string, i: number): number {
  while (i < text.length) {
    const c = text[i]!;
    if (/\s/.test(c)) i++;
    else if (c === "/" && text[i + 1] === "/") {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end + 1;
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 2;
    } else break;
  }
  return i;
}

function skipString(text: string, i: number): number {
  let j = i + 1;
  while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
  if (j >= text.length) throw new Error("unterminated string");
  return j + 1;
}

/** The end of the value starting at i. */
function skipValue(text: string, i: number): number {
  const c = text[i];
  if (c === '"') return skipString(text, i);
  if (c === "{" || c === "[") {
    let depth = 0;
    for (let j = i; j < text.length; ) {
      const d = text[j]!;
      if (d === '"') {
        j = skipString(text, j);
        continue;
      }
      if (d === "/" && (text[j + 1] === "/" || text[j + 1] === "*")) {
        j = skipSpace(text, j);
        continue;
      }
      if (d === "{" || d === "[") depth++;
      else if (d === "}" || d === "]") {
        depth--;
        if (depth === 0) return j + 1;
      }
      j++;
    }
    throw new Error("unterminated object");
  }
  let j = i;
  while (j < text.length && !/[\s,}\]/]/.test(text[j]!)) j++;
  if (j === i) throw new Error("missing value");
  return j;
}

interface Member {
  key: string;
  keyStart: number;
  valueStart: number;
  valueEnd: number;
}

/** The members of the object whose `{` is at open, and its closing brace. */
function members(text: string, open: number): { list: Member[]; close: number } {
  const list: Member[] = [];
  let i = skipSpace(text, open + 1);
  while (text[i] !== "}") {
    if (text[i] !== '"') throw new Error("expected a key");
    const keyEnd = skipString(text, i);
    const key = JSON.parse(text.slice(i, keyEnd)) as string;
    let j = skipSpace(text, keyEnd);
    if (text[j] !== ":") throw new Error("expected a colon");
    j = skipSpace(text, j + 1);
    const valueEnd = skipValue(text, j);
    list.push({ key, keyStart: i, valueStart: j, valueEnd });
    i = skipSpace(text, valueEnd);
    if (text[i] === ",") i = skipSpace(text, i + 1);
    else if (text[i] !== "}") throw new Error("expected a comma");
  }
  return { list, close: i };
}

function lineIndent(text: string, at: number): string {
  const start = text.lastIndexOf("\n", at - 1) + 1;
  return /^[ \t]*/.exec(text.slice(start))![0];
}

/** Follow keys from the top-level object; each step's member, or undefined from the first one missing. */
function walk(text: string, keys: string[]): { opens: number[]; found: (Member | undefined)[] } {
  const root = skipSpace(text, 0);
  if (text[root] !== "{") throw new Error("not an object");
  const opens = [root];
  const found: (Member | undefined)[] = [];
  for (const key of keys) {
    const open = opens[opens.length - 1]!;
    const member = members(text, open).list.find((m) => m.key === key);
    found.push(member);
    if (!member) break;
    if (found.length < keys.length) {
      if (text[member.valueStart] !== "{") throw new Error(`${key} is not an object`);
      opens.push(member.valueStart);
    }
  }
  return { opens, found };
}

/** Read the value at a key path from JSON-with-comments text. */
export function getPath(text: string, keys: string[]): unknown {
  try {
    const { found } = walk(text, keys);
    const last = found[keys.length - 1];
    return last ? parseJsonc(text.slice(last.valueStart, last.valueEnd)) : undefined;
  } catch {
    return undefined;
  }
}

/** Set a string at a key path, creating objects on the way, keeping comments and layout. */
export function setPath(text: string, keys: string[], value: string): string | undefined {
  try {
    if (!text.trim()) text = "{}\n";
    const unit = /\n([ \t]+)"/.exec(text)?.[1] ?? "  ";
    const { opens, found } = walk(text, keys);
    let next: string;
    const missing = found.findIndex((m) => !m);
    if (missing === -1) {
      const last = found[keys.length - 1]!;
      next = text.slice(0, last.valueStart) + JSON.stringify(value) + text.slice(last.valueEnd);
    } else {
      const open = opens[missing]!;
      const base = lineIndent(text, open);
      const indent = base + unit;
      let literal = JSON.stringify(value);
      for (let k = keys.length - 1; k > missing; k--) {
        const inner = indent + unit.repeat(k - missing);
        literal = `{\n${inner}${JSON.stringify(keys[k])}: ${literal}\n${inner.slice(unit.length)}}`;
      }
      const member = `${indent}${JSON.stringify(keys[missing])}: ${literal}`;
      const { list, close } = members(text, open);
      if (list.length) {
        const after = list[list.length - 1]!.valueEnd;
        next = `${text.slice(0, after)},\n${member}${text.slice(after)}`;
      } else if (!text.slice(open + 1, close).trim()) {
        next = `${text.slice(0, open + 1)}\n${member}\n${base}${text.slice(close)}`;
      } else {
        next = `${text.slice(0, open + 1)}\n${member},${text.slice(open + 1)}`;
      }
    }
    return getPath(next, keys) === value ? next : undefined;
  } catch {
    return undefined;
  }
}

function removeMember(text: string, member: Member): string {
  let start = member.keyStart;
  while (start > 0 && /[ \t]/.test(text[start - 1]!)) start--;
  if (text[start - 1] === "\n") start--;
  let end = member.valueEnd;
  while (end < text.length && /[ \t]/.test(text[end]!)) end++;
  if (text[end] === ",") end++;
  else {
    // The last member: take the comma before it instead, if nothing but space sits between.
    const comma = text.slice(0, start).search(/,\s*$/);
    if (comma !== -1) start = comma;
  }
  return text.slice(0, start) + text.slice(end);
}

/** Remove the member at a key path, and its parent object if that leaves it empty. */
export function removePath(text: string, keys: string[]): string {
  try {
    const { opens, found } = walk(text, keys);
    const last = found[keys.length - 1];
    if (!last) return text;
    let next = removeMember(text, last);
    const parent = walk(next, keys.slice(0, -1));
    const holder = parent.found[keys.length - 2];
    if (holder && opens.length > 1 && !members(next, holder.valueStart).list.length) next = removeMember(next, holder);
    return next;
  } catch {
    return text;
  }
}

