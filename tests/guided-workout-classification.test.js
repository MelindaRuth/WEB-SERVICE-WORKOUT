const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const readProjectFile = (file) =>
  fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("seed and additive migration classify every plank exercise as timed", () => {
  const seed = readProjectFile("sql/seed.sql");
  const migration = readProjectFile("scripts/migrate.js");

  assert.match(seed, /\(3,\s*'Plank',\s*'core',\s*'timed'/);
  assert.match(seed, /UPDATE `exercises`\s+SET `mode_latihan` = 'timed'\s+WHERE LOWER\(`nama_latihan`\) LIKE '%plank%'/i);
  assert.match(
    migration.replace(/\\`/g, "`"),
    /UPDATE `exercises`\s+SET `mode_latihan` = 'timed'\s+WHERE LOWER\(`nama_latihan`\) LIKE '%plank%'/i
  );
});
