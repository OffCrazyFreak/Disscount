import { PY_SPACE_RUN } from "./text.js";

/** A product's features: column indexes into the model's vocabulary with their tf-idf weights. */
export interface IFeatures {
  index: number[];
  value: number[];
}

interface IBlock {
  vocabulary: Map<string, number>;
  offset: number;
}

// scikit-learn's `char_wb` analyzer: each word padded with one space per side, n-grams of 2 to 5 code points that
// never cross words, and a word shorter than n counted once (it also ends the larger sizes for that word).
function charNgrams(text: string) {
  const grams: string[] = [];

  for (const word of text.split(PY_SPACE_RUN)) {
    if (word === "") continue;

    const padded = Array.from(` ${word} `);

    for (let n = 2; n <= 5; n++) {
      let offset = 0;
      grams.push(padded.slice(0, n).join(""));

      while (offset + n < padded.length) {
        offset++;
        grams.push(padded.slice(offset, offset + n).join(""));
      }

      if (offset === 0) break;
    }
  }

  return grams;
}

// The training script's word analyzer: tokens of `[a-z0-9_]{2,}`, then every pair of neighbours.
function wordNgrams(text: string) {
  const tokens = text.match(/[a-z0-9_]{2,}/g) ?? [];
  const pairs = tokens.slice(1).map((token, i) => `${tokens[i]} ${token}`);

  return [...tokens, ...pairs];
}

// Sublinear tf (1 + ln count) times idf, then L2 normalised within the block, as TfidfVectorizer does.
function addBlock(
  grams: string[],
  block: IBlock,
  idf: Float32Array,
  features: IFeatures,
) {
  const counts = new Map<number, number>();

  for (const gram of grams) {
    const column = block.vocabulary.get(gram);

    if (column !== undefined) {
      counts.set(
        column + block.offset,
        (counts.get(column + block.offset) ?? 0) + 1,
      );
    }
  }

  const columns = [...counts.keys()];
  const weights = columns.map(
    (column) => (Math.log(counts.get(column)!) + 1) * idf[column]!,
  );
  const norm = Math.sqrt(
    weights.reduce((sum, weight) => sum + weight * weight, 0),
  );

  for (const [i, column] of columns.entries()) {
    features.index.push(column);
    features.value.push(weights[i]! / norm);
  }
}

export function vectorize(
  text: string,
  char: IBlock,
  word: IBlock,
  idf: Float32Array,
): IFeatures {
  const lower = text.toLowerCase();
  const features: IFeatures = { index: [], value: [] };

  addBlock(charNgrams(lower), char, idf, features);
  addBlock(wordNgrams(lower), word, idf, features);

  return features;
}
