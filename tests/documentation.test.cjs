const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { root } = require("./load.cjs");

test("documentation links and preview images resolve inside the repository", () => {
  for (const dir of [root, path.join(root, "docs")]) {
    for (const file of fs.readdirSync(dir).filter(n => /\.(md|html)$/.test(n))) {
      const body = fs.readFileSync(path.join(dir, file), "utf8");
      for (const match of body.matchAll(/(?:\]\(|(?:href|src)=")([^)"\s]+)/g)) {
        const link = match[1].split("#")[0];
        if (!link || link.startsWith("https://")) continue;
        const target = path.resolve(dir, link);
        assert.ok(target.startsWith(root + path.sep) && fs.existsSync(target), file + " → " + link);
      }
    }
  }
});

test("every gallery control opens its own example", () => {
  const html = fs.readFileSync(path.join(root, "docs/index.html"), "utf8");
  const ids = [...html.matchAll(/aria-controls="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, 6);
  for (const id of ids) {
    assert.ok(html.includes('<figure id="' + id + '"'));
    assert.ok(html.includes('src="images/' + id + '.png"'));
  }
});
