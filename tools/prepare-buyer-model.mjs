import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { origin, files, verified } from "../lib/buyer-model-assets.mjs";

const hostedBuild = process.argv.includes("--hosted");
if (hostedBuild && process.env.RELAY_HOSTED_DEMO !== "yes") process.exit(0);
const directory = ".local/buyer-model";

try {
  if (
    !files.every(([, name, digest]) => verified(join(directory, name), digest))
  ) {
    mkdirSync(directory, { recursive: true });
    const temporary = mkdtempSync(".local/buyer-model-download-");
    try {
      for (const [remote, name, digest] of files) {
        const target = join(temporary, name);
        execFileSync(
          "curl",
          [
            "--fail",
            "--silent",
            "--show-error",
            "--location",
            "--proto",
            "=https",
            "--proto-redir",
            "=https",
            "--connect-timeout",
            "10",
            "--max-time",
            "30",
            "--max-filesize",
            "25000000",
            "--output",
            target,
            origin + "/" + remote,
          ],
          { stdio: "inherit" },
        );
        if (!verified(target, digest))
          throw Error("Buyer model checksum mismatch");
      }
      for (const [, name] of files) {
        renameSync(join(temporary, name), join(directory, name));
      }
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
  }
  console.log("Prepared pinned Ask Relay model assets.");
} catch (error) {
  console.warn(
    "Could not prepare Ask Relay model assets. Listing evidence remains available.",
  );
  // A build can still ship the deterministic path. An explicit preparation
  // request must surface its failure to the operator.
  if (!hostedBuild) throw error;
}
