import { spawn, spawnSync } from "node:child_process";
if (process.env.RELAY_HOSTED_DEMO !== "yes" || !process.env.DATABASE_URL ||
    (process.env.RELAY_VISITOR_PASSWORD || "").length < 20 ||
    (process.env.RELAY_SELLER_PASSWORD || "").length < 20) {
  throw Error("Configure the hosted demo database and separate access/seller passwords");
}
const seeded = spawnSync(process.execPath, ["seed.mjs"], { stdio: "inherit" });
if (seeded.status !== 0) process.exit(seeded.status ?? 1);
const server = spawn(process.execPath, [
  "node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", process.env.PORT || "10000"
], { stdio: "inherit" });
const worker = spawn(process.execPath, ["worker.mjs"], { stdio: "inherit" });
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  server.kill("SIGTERM");
  worker.kill("SIGTERM");
  setTimeout(() => process.exit(code), 1500).unref();
  process.exitCode = code;
}
for (const child of [server, worker]) {
  child.on("exit", code => stop(code || 1));
  child.on("error", () => stop(1));
}
process.on("SIGTERM", () => stop(0));
process.on("SIGINT", () => stop(0));
