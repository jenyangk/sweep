import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SRC_DIR = fileURLToPath(new URL("../src", import.meta.url));

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      files.push(...walk(full));
    } else {
      files.push(full);
    }
  }
  return files;
}

describe("apps/cron DOM safety", () => {
  it("contains no innerHTML, insertAdjacentHTML, or html: anywhere in apps/cron/src", () => {
    const files = walk(SRC_DIR);
    assert.ok(files.length > 0);
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      assert.ok(!content.includes("innerHTML"), `Found innerHTML in ${file}`);
      assert.ok(!content.includes("insertAdjacentHTML"), `Found insertAdjacentHTML in ${file}`);
      assert.ok(!/\bhtml\s*:/.test(content), `Found html: in ${file}`);
    }
  });
});
