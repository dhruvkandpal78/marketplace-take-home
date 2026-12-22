import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Tokenizer } from "@huggingface/tokenizers";
import { InferenceSession, Tensor } from "onnxruntime-node";
import { files, verified } from "./buyer-model-assets.mjs";

process.once("disconnect", () => process.exit(0));
const dir = process.argv[2];
if (!files.every(([, name, digest]) => verified(join(dir, name), digest)))
  throw Error("Buyer model asset verification failed");
const json = async (file) =>
  JSON.parse(await readFile(join(dir, file), "utf8"));
const tokenizer = new Tokenizer(
  await json("tokenizer.json"),
  await json("tokenizer_config.json"),
);
const session = await InferenceSession.create(join(dir, "model.onnx"), {
  intraOpNumThreads: 1,
  interOpNumThreads: 1,
  executionMode: "sequential",
  enableCpuMemArena: false,
});

function cosine(a, b) {
  return (
    a.reduce((dot, value, i) => dot + value * b[i], 0) /
    (Math.hypot(...a) * Math.hypot(...b))
  );
}

async function rank(texts) {
  const tokens = texts.map((text) => tokenizer.encode(text).ids.slice(0, 64));
  const length = Math.max(...tokens.map((row) => row.length));
  const dims = [tokens.length, length];
  const ids = new BigInt64Array(tokens.length * length);
  const mask = new BigInt64Array(ids.length);
  for (const [i, row] of tokens.entries()) {
    for (const [j, token] of row.entries()) {
      ids[i * length + j] = BigInt(token);
      mask[i * length + j] = 1n;
    }
  }
  const { last_hidden_state: output } = await session.run({
    input_ids: new Tensor("int64", ids, dims),
    attention_mask: new Tensor("int64", mask, dims),
    token_type_ids: new Tensor("int64", new BigInt64Array(ids.length), dims),
  });
  const hidden = output.dims[2];
  const averages = tokens.map((row, i) =>
    Array.from({ length: hidden }, (_, feature) => {
      let total = 0;
      for (let j = 0; j < row.length; j++)
        total += output.data[(i * length + j) * hidden + feature];
      return total / row.length;
    }),
  );
  output.dispose();
  const [question, ...facts] = averages;
  return facts.map((fact) => cosine(question, fact));
}

process.on("message", async (texts) => {
  try {
    process.send(await rank(texts));
  } catch {
    process.send(null);
  }
});
