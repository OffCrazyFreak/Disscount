import { stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

import { createMemoryStore } from "../../test/memory-store.js";
import { STORAGE_LIMIT_BYTES } from "./r2.js";
import { readUploadBudget, StorageLimitError } from "./upload-budget.js";

const path = fileURLToPath(import.meta.url);
const { size } = await stat(path);

it("counts a retry only once and checks the second file against the remaining room", async () => {
  const store = createMemoryStore();
  store.sizes.set("other", STORAGE_LIMIT_BYTES - 2 * size - 1);
  store.sizes.set("history", size);
  const files = [
    { key: "history", path },
    { key: "rejects", path },
  ];

  const fits = await readUploadBudget(store);
  await expect(fits(files)).resolves.toBeUndefined();

  store.sizes.set("one-more", 1);
  const full = await readUploadBudget(store);
  await expect(full(files)).rejects.toThrow(StorageLimitError);
});

it("cannot use space a later replacement would free", async () => {
  const store = createMemoryStore();
  store.sizes.set("other", STORAGE_LIMIT_BYTES - 3 * size);
  store.sizes.set("rejects", 2 * size);
  const check = await readUploadBudget(store);

  await expect(
    check([
      { key: "history", path },
      { key: "rejects", path },
    ]),
  ).rejects.toThrow(StorageLimitError);
});

it("rejects two new files that fit only individually", async () => {
  const store = createMemoryStore();
  store.sizes.set("other", STORAGE_LIMIT_BYTES - 2 * size + 1);
  const check = await readUploadBudget(store);
  const history = { key: "history", path };
  const rejects = { key: "rejects", path };

  await expect(check([history])).resolves.toBeUndefined();
  await expect(check([rejects])).resolves.toBeUndefined();
  await expect(check([history, rejects])).rejects.toThrow(StorageLimitError);
});
