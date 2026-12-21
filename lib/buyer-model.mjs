import { existsSync } from "node:fs";
import { join } from "node:path";
import { fork } from "node:child_process";

const directory = join(process.cwd(), ".local", "buyer-model");
export const buyerModel = "all-MiniLM-L6-v2";
let worker;
let busy = false;
let unavailableUntil = 0;

// The web process never loads the native runtime. One child handles one request
// at a time. A buyer can fall back before that inference slot is released.
export async function rankBuyerSources(question, sources, { seller = false } = {}) {
  if (busy || Date.now() < unavailableUntil) return null;
  if (!existsSync(join(directory, "model.onnx"))) return null;
  try {
    busy = true;
    const cold = !worker;
    if (cold) {
      worker = fork(
        join(process.cwd(), "lib", "buyer-model-worker.mjs"),
        [directory],
        {
          stdio: ["ignore", "ignore", "ignore", "ipc"],
          execArgv: [],
          env: { NODE_ENV: "production" },
        },
      );
      worker.unref();
      worker.channel?.unref();
      const started = worker;
      // Keep late worker errors from terminating the web process.
      started.on("error", () => {});
      started.once("exit", () => {
        if (worker === started) worker = undefined;
      });
    }
    const current = worker;
    return await new Promise((resolve) => {
      const buyerTimer = seller
        ? undefined
        : setTimeout(() => resolve(null), cold ? 4000 : 1200);
      const timer = setTimeout(() => failed("timeout"), cold ? 12000 : 5000);

      let settled = false;

      function complete(scores) {
        if (settled) return;
        if (!scores) return failed("inference");
        cleanup();
        resolve(scores);
      }
      function failed(reason) {
        if (settled) return;
        cleanup();
        stopWorker(reason);
        resolve(null);
      }
      const failedWorker = () => failed("worker");
      function cleanup() {
        settled = true;
        clearTimeout(timer);
        current.off("message", complete);
        clearTimeout(buyerTimer);
        current.off("error", failedWorker);
        current.off("exit", failedWorker);
        busy = false;
      }
      current.once("message", complete);
      current.once("error", failedWorker);
      current.once("exit", failedWorker);
      try {
        current.send([question, ...sources.map(({ text }) => text)], (error) => {
          if (error) failedWorker();
        });
      } catch {
        failedWorker();
      }
    });
  } catch {
    stopWorker("worker");
    busy = false;
    return null;
  }
}

function stopWorker(reason) {
  const stopped = worker;
  worker = undefined;
  unavailableUntil = Date.now() + 30000;
  stopped?.kill("SIGKILL");
  if (process.env.RELAY_HOSTED_DEMO === "yes")
    console.warn("Relay model unavailable:", reason);
}
