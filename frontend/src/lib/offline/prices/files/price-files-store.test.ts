import { beforeEach, expect, it, vi } from "vitest";

import { readPriceFile } from "@/lib/offline/prices/files/price-files-store";

const database = vi.hoisted(() => ({ opened: 0, get: vi.fn() }));

vi.mock("idb-keyval", () => ({
  createStore: () => `connection ${++database.opened}`,
  get: database.get,
}));

const FILE = { isPacked: false, content: new Uint8Array([1, 2]).buffer };

beforeEach(() => {
  database.get.mockReset();
});

it("opens the database again when the phone closed it in the background", async () => {
  database.get
    .mockRejectedValueOnce(new DOMException("lost", "InvalidStateError"))
    .mockResolvedValueOnce(FILE);

  expect(await readPriceFile("a")).toEqual(new Uint8Array([1, 2]));

  const [first, second] = database.get.mock.calls.map(([, store]) => store);
  expect(second).not.toBe(first);
});

it("passes on what a new connection cannot mend", async () => {
  database.get.mockImplementation(async () => {
    throw new Error("damaged");
  });

  await expect(readPriceFile("a")).rejects.toThrow("damaged");
  expect(database.get).toHaveBeenCalledTimes(1);
});
