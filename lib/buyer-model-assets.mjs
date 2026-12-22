import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const version = "826711e54e001c83835913827a843d8dd0a1def9";
export const origin =
  "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/" +
  version;
export const files = [
  [
    "onnx/model_quint8_avx2.onnx",
    "model.onnx",
    "b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21",
  ],
  [
    "tokenizer.json",
    "tokenizer.json",
    "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037",
  ],
  [
    "tokenizer_config.json",
    "tokenizer_config.json",
    "acb92769e8195aabd29b7b2137a9e6d6e25c476a4f15aa4355c233426c61576b",
  ],
];

export function verified(file, digest) {
  try {
    return (
      createHash("sha256").update(readFileSync(file)).digest("hex") === digest
    );
  } catch {
    return false;
  }
}
