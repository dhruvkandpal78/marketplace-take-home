import { existsSync } from "node:fs";
import { join } from "node:path";
import { fork } from "node:child_process";

const directory = join(process.cwd(), ".local", "buyer-model");
export const buyerModel = "all-MiniLM-L6-v2";
let worker;
let busy = false;
let unavailableUntil = 0;

// The web process never loads the native runtime. One child handles one request
// at a time so slow starts and bursts can fall back immediately.
export async function rankBuyerSources(question, sources) {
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
    return await new Promise((resolve, reject) => {
      const complete = (scores) => {
        cleanup();
        if (scores) resolve(scores);
        else reject(new Error("Model inference unavailable"));
      };
      const failed = () => complete(null);
      const timer = setTimeout(failed, cold ? 4000 : 1200);
      function cleanup() {
        clearTimeout(timer);
        current.off("message", complete);
        current.off("error", failed);
        current.off("exit", failed);
      }
      current.once("message", complete);
      current.once("error", failed);
      current.once("exit", failed);
      current.send([question, ...sources.map(({ text }) => text)], (error) => {
        if (error) failed();
      });
    });
  } catch {
    const stopped = worker;
    worker = undefined;
    unavailableUntil = Date.now() + 30000;
    stopped?.kill("SIGKILL");
    return null;
  } finally {
    busy = false;
  }
}
