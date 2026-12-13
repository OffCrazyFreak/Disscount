import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { vectorize } from "./features.js";
import { productText, type IProductRow } from "./text.js";

interface IModelFile {
  version: string;
  charFeatures: number;
  wordFeatures: number;
  classes: string[];
  intercepts: number[];
  scales: number[];
  combining: [number, number][];
}

export interface IGuess {
  type: string;
  probability: number;
}

export interface ITypeModel {
  version: string;
  guess(row: IProductRow, count: number): IGuess[];
}

// The model the worker ships: our TF-IDF and linear classifier from the #844 labelling run, exported with
// export_model.py there (int8 weights per type, pruned below 0.05). Replaced at training milestones only (owner).
export const TYPE_MODEL_VERSION = "v142k-2026-12-12";

const MODEL_DIR = new URL(
  `../../models/${TYPE_MODEL_VERSION}/`,
  import.meta.url,
);

function read(dir: URL, name: string) {
  return gunzipSync(readFileSync(new URL(name, dir)));
}

function vocabulary(dir: URL, name: string, size: number) {
  const terms = read(dir, name).toString("utf8").split("\n");

  if (terms.length !== size) {
    throw new Error(
      `${name} has ${terms.length} terms, model.json says ${size}`,
    );
  }

  return new Map(terms.map((term, column) => [term, column]));
}

// A copy of the bytes: the decompressed Buffer may sit at an offset no typed array of this width can start at.
function typed<T>(bytes: Buffer, View: new (buffer: ArrayBuffer) => T) {
  return new View(Uint8Array.from(bytes).buffer);
}

export function loadTypeModel(dir: URL = MODEL_DIR): ITypeModel {
  const file = JSON.parse(
    readFileSync(new URL("model.json", dir), "utf8"),
  ) as IModelFile;
  const char = {
    vocabulary: vocabulary(dir, "char-vocab.txt.gz", file.charFeatures),
    offset: 0,
  };
  const word = {
    vocabulary: vocabulary(dir, "word-vocab.txt.gz", file.wordFeatures),
    offset: file.charFeatures,
  };
  const idf = typed(read(dir, "idf.f32.gz"), Float32Array);
  const start = typed(read(dir, "weights-start.u32.gz"), Uint32Array);
  const typeOf = typed(read(dir, "weights-class.u16.gz"), Uint16Array);
  const weight = typed(read(dir, "weights-value.i8.gz"), Int8Array);

  // One-vs-rest sigmoids divided by their sum, as scikit-learn's SGDClassifier(log_loss).predict_proba computes them.
  function probabilities(row: IProductRow) {
    const features = vectorize(
      productText(row, file.combining),
      char,
      word,
      idf,
    );
    const scores = Float64Array.from(file.intercepts);

    for (const [i, column] of features.index.entries()) {
      for (let at = start[column]!; at < start[column + 1]!; at++) {
        const type = typeOf[at]!;
        scores[type]! += features.value[i]! * file.scales[type]! * weight[at]!;
      }
    }

    const sigmoids = scores.map((score) => 1 / (1 + Math.exp(-score)));
    const total = sigmoids.reduce((sum, p) => sum + p, 0);

    return sigmoids.map((p) => (total === 0 ? 1 / sigmoids.length : p / total));
  }

  return {
    version: file.version,
    guess(row, count) {
      const p = probabilities(row);

      return [...p.keys()]
        .sort((a, b) => p[b]! - p[a]! || a - b)
        .slice(0, count)
        .map((type) => ({ type: file.classes[type]!, probability: p[type]! }));
    },
  };
}
