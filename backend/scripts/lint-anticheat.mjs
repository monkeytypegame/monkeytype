// Lints the private anticheat module when it's cloned into
// src/anticheat/private. That folder is gitignored, which oxlint skips by
// default, hence --no-ignore. Does nothing when the folder is missing.
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const dir = "src/anticheat/private";

if (!existsSync(dir)) process.exit(0);

const { status } = spawnSync(
  "oxlint",
  [
    dir,
    "--type-aware",
    "--type-check",
    "--no-ignore",
    ...process.argv.slice(2),
  ],
  { stdio: "inherit", shell: true },
);
process.exit(status ?? 1);
