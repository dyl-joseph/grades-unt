// Runs `node --import tsx --test` on the given glob patterns, and fails when no
// file matches them, so a glob the shell mangled can't pass silently.
// The patterns go to Node without a shell, so cmd.exe and sh behave the same.
// They are passed as patterns, not expanded paths: Node reads every argument as
// a glob, so a path like app/[id]/route.test.ts would match nothing and be skipped.
import { glob } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const patterns = process.argv.slice(2);
let matched = 0;
for (const pattern of patterns) for await (const _ of glob(pattern)) matched++;
if (matched === 0) {
  console.error(`No test files matched: ${patterns.join(" ")}`);
  process.exit(1);
}

const run = spawnSync(process.execPath, ["--import", "tsx", "--test", ...patterns], { stdio: "inherit" });
process.exit(run.status ?? 1);
