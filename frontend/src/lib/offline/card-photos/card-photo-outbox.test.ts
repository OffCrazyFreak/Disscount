import { QueryClient } from "@tanstack/react-query";
import { AxiosError, type AxiosResponse } from "axios";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { trackPurge } from "@/lib/offline/cache/purge-gate";
import type { DigitalCardRequest } from "@/lib/api/types";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";

const db = new Map<string, unknown>();
const queued = vi.hoisted((): IQueuedChange[] => []);
vi.mock("@/lib/offline/queue/queue-state", () => ({
  getQueuedChanges: () => queued,
}));
vi.mock("@/lib/offline/queue/queue-store", () => ({
  readQueuedChanges: async () => queued,
  readOutcome: vi.fn(),
}));
const upload = vi.fn();
const removePhoto = vi.fn();
const setCache = vi.fn();

vi.mock("idb-keyval", () => ({
  createStore: () => "store",
  get: async (key: string) => db.get(key),
  set: async (key: string, value: unknown) => void db.set(key, value),
  del: async (key: string) => void db.delete(key),
  delMany: async (list: string[]) => list.forEach((key) => db.delete(key)),
  keys: async () => [...db.keys()],
}));
vi.mock("@/lib/offline/card-photos/idb-transactions", () => ({
  deleteIf: async (
    key: string,
    _store: unknown,
    matches: (v: unknown) => boolean,
  ) => {
    if (matches(db.get(key))) db.delete(key);
  },
  replaceIf: async (
    key: string,
    _store: unknown,
    matches: (v: unknown) => boolean,
    replacement: unknown,
  ) => {
    if (!matches(db.get(key))) return;
    if (replacement === undefined) db.delete(key);
    else db.set(key, replacement);
  },
  swap: async (
    key: string,
    _store: unknown,
    update: (previous: unknown) => unknown,
  ) => {
    const previous = db.get(key);
    const value = update(previous);
    if (value === undefined) db.delete(key);
    else db.set(key, value);
    return previous;
  },
}));
vi.mock("@/lib/api/digital-cards/photo-queries", () => ({
  uploadCardPhoto: (...args: unknown[]) => upload(...args),
  deleteCardPhoto: async () => removePhoto(),
}));
vi.mock("@/lib/api/digital-cards/photo-cache", () => ({
  setCardPhotoInCache: (...args: unknown[]) => setCache(...args),
}));
vi.mock("@/lib/offline/cache/cache-identity", () => ({
  getCacheIdentity: () => "user",
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const {
  countQueuedCardPhotos,
  discardPhotosOfRefusedSave,
  discardQueuedCardPhoto,
  enqueueCardPhoto,
  enqueueCardPhotoRemoval,
  replayCardPhotoOutbox,
  sendQueuedCardPhoto,
  trackLiveCardSubmit,
  whenCardPhotoReplayIdle,
} = await import("@/lib/offline/card-photos/card-photo-outbox");

const client = new QueryClient();
function photo(name: string) {
  return new Blob([name], { type: "image/webp" });
}

function rejectWith(status: number) {
  return new AxiosError("x", "ERR", undefined, undefined, {
    status,
    data: {},
  } as AxiosResponse);
}

const EIGHT_DAYS_MS = 8 * 24 * 60 * 60 * 1000;

describe("sendQueuedCardPhoto", () => {
  beforeEach(() => {
    db.clear();
    upload.mockReset();
    setCache.mockReset();
  });

  it("reports a newer choice's rejection to its own waiting caller", async () => {
    let finishFirst: (value: unknown) => void = () => undefined;
    let markStarted: () => void = () => undefined;
    const started = new Promise<void>((ok) => (markStarted = ok));
    upload
      .mockImplementationOnce(() => {
        markStarted();
        return new Promise((ok) => (finishFirst = ok));
      })
      .mockRejectedValueOnce(rejectWith(413));

    const first = (await enqueueCardPhoto("card", "front", photo("a")))?.nonce;
    const firstSend = sendQueuedCardPhoto(client, "card", "front");
    await started;

    const removal = (await enqueueCardPhotoRemoval("card", "front"))?.nonce;
    const removalSend = sendQueuedCardPhoto(client, "card", "front");

    const replacement = (await enqueueCardPhoto("card", "front", photo("b")))
      ?.nonce;
    const replacementSend = sendQueuedCardPhoto(client, "card", "front");

    finishFirst({ slot: "front", sha256: "a" });

    expect(await firstSend).toMatchObject({ outcome: "sent", nonce: first });
    expect(await removalSend).toMatchObject({ nonce: replacement });
    expect((await removalSend).nonce).not.toBe(removal);
    expect(await replacementSend).toMatchObject({
      outcome: "dropped",
      nonce: replacement,
    });
    expect(setCache).not.toHaveBeenCalled();
    expect(db.size).toBe(0);
  });

  it("drops a refused photo, so it is never sent again", async () => {
    upload.mockRejectedValueOnce(rejectWith(413));

    await enqueueCardPhoto("card", "front", photo("a"));
    expect((await sendQueuedCardPhoto(client, "card", "front")).outcome).toBe(
      "dropped",
    );

    expect(db.size).toBe(0);
    await sendQueuedCardPhoto(client, "card", "front");
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("puts the sent photo in the cache when no newer choice is waiting", async () => {
    upload.mockResolvedValueOnce({ slot: "front", sha256: "a" });

    const nonce = (await enqueueCardPhoto("card", "front", photo("a")))?.nonce;

    expect(await sendQueuedCardPhoto(client, "card", "front")).toMatchObject({
      outcome: "sent",
      nonce,
    });
    expect(setCache).toHaveBeenCalledWith(client, "card", "front", {
      slot: "front",
      sha256: "a",
    });
  });

  it("drops a photo queued more than a week ago, without sending it", async () => {
    const queuedAt = Date.now();
    await enqueueCardPhoto("card", "front", photo("a"));
    vi.spyOn(Date, "now").mockReturnValue(queuedAt + EIGHT_DAYS_MS);

    const result = await sendQueuedCardPhoto(client, "card", "front");

    vi.restoreAllMocks();
    expect(result.outcome).toBe("dropped");
    expect(upload).not.toHaveBeenCalled();
    expect(db.size).toBe(0);
  });

  it("keeps a photo whose card has not reached the server when asked to", async () => {
    upload.mockRejectedValueOnce(rejectWith(404));

    await enqueueCardPhoto("card", "front", photo("a"));
    const result = await sendQueuedCardPhoto(client, "card", "front", true);

    expect(result.outcome).toBe("kept");
    expect(db.size).toBe(1);
  });
});

describe("discardQueuedCardPhoto", () => {
  beforeEach(() => db.clear());

  it("puts back the photo that a refused save had replaced", async () => {
    const earlier = await enqueueCardPhoto("card", "front", photo("a"));
    const later = await enqueueCardPhoto("card", "front", photo("b"));

    await discardQueuedCardPhoto("card", "front", later!);

    expect(db.get("user:card:front")).toMatchObject({
      nonce: earlier?.nonce,
      op: "put",
    });
  });

  it("leaves a newer choice queued meanwhile alone", async () => {
    const refused = await enqueueCardPhoto("card", "front", photo("a"));
    const newer = await enqueueCardPhotoRemoval("card", "front");

    await discardQueuedCardPhoto("card", "front", refused!);

    expect(db.get("user:card:front")).toMatchObject({ nonce: newer?.nonce });
  });
});

describe("enqueueCardPhoto", () => {
  beforeEach(() => db.clear());

  it("drops a photo read before a purge of the same account", async () => {
    const queued = enqueueCardPhoto("card", "front", photo("a"));
    trackPurge(Promise.resolve());

    expect(await queued).toBeUndefined();
    expect(db.size).toBe(0);
  });
});

describe("countQueuedCardPhotos", () => {
  beforeEach(() => db.clear());

  it("counts waiting uploads and removals of the signed-in account only", async () => {
    vi.stubGlobal("indexedDB", {});
    await enqueueCardPhoto("card", "front", photo("a"));
    await enqueueCardPhotoRemoval("card", "back");
    db.set("other:card:front", {});

    expect(await countQueuedCardPhotos()).toBe(2);
  });

  it("counts nothing when the store cannot be read", async () => {
    vi.stubGlobal("indexedDB", {});
    await enqueueCardPhoto("card", "front", photo("a"));
    const idb = await import("idb-keyval");
    vi.spyOn(idb, "keys").mockRejectedValueOnce(new Error("blocked"));

    expect(await countQueuedCardPhotos()).toBe(0);
  });
});

describe("replayCardPhotoOutbox", () => {
  beforeEach(() => {
    db.clear();
    upload.mockReset();
    queued.length = 0;
  });

  it("leaves a photo for a card whose save is still on its way", async () => {
    // The replay skips a browser without IndexedDB, and idb-keyval is mocked here.
    vi.stubGlobal("indexedDB", {});
    queued.push({
      id: "save",
      identity: "user",
      lane: "cards",
      order: "1",
      queuedAt: Date.now(),
      status: "pending",
      change: {
        kind: "cardPut",
        cardId: "card",
        data: {} as DigitalCardRequest,
      },
    });

    await enqueueCardPhoto("card", "front", photo("a"));
    await replayCardPhotoOutbox(new QueryClient(), (key) => key);

    expect(upload).not.toHaveBeenCalled();
    expect(db.has("user:card:front")).toBe(true);
  });

  it("waits for confirmation even if the submitting tab kept its card only in memory", async () => {
    vi.stubGlobal("indexedDB", {});
    await enqueueCardPhoto("card", "front", photo("a"), undefined, "memory");
    await replayCardPhotoOutbox(client, (key) => key);
    expect(upload).not.toHaveBeenCalled();
    await enqueueCardPhoto("another", "front", photo("b"));
    await replayCardPhotoOutbox(client, (key) => key);
    expect(upload).toHaveBeenCalledOnce();
    upload.mockClear();
    const { readOutcome } = await import("@/lib/offline/queue/queue-store");
    vi.mocked(readOutcome)
      .mockResolvedValueOnce("sent")
      .mockResolvedValueOnce("sent");
    await replayCardPhotoOutbox(client, (key) => key);
    expect(upload).toHaveBeenCalledOnce();
  });

  it("leaves a photo whose form is still open, even once its save was refused", async () => {
    vi.stubGlobal("indexedDB", {});
    await enqueueCardPhoto("card", "front", photo("a"), undefined, "save-1");
    const end = trackLiveCardSubmit("save-1");

    await replayCardPhotoOutbox(new QueryClient(), (key) => key);

    expect(upload).not.toHaveBeenCalled();
    expect(db.has("user:card:front")).toBe(true);
    end();
  });
});

describe("discardPhotosOfRefusedSave", () => {
  beforeEach(() => db.clear());

  it("restores the earlier choice from disk even after two later saves are refused", async () => {
    const first = await enqueueCardPhoto(
      "card",
      "front",
      photo("a"),
      undefined,
      "first",
    );
    await enqueueCardPhotoRemoval("card", "front", "second");
    await enqueueCardPhoto("card", "front", photo("b"), undefined, "third");
    await discardPhotosOfRefusedSave("card", "second");
    await discardPhotosOfRefusedSave("card", "third");
    expect(db.get("user:card:front")).toMatchObject({
      nonce: first?.nonce,
      op: "put",
    });
  });

  it("drops the photos queued with a refused save and keeps other cards' and other saves'", async () => {
    await enqueueCardPhoto("card-1", "front", photo("a"), undefined, "save-1");
    await enqueueCardPhotoRemoval("card-1", "back", "save-1");
    await enqueueCardPhoto("card-1", "icon", photo("b"), undefined, "save-2");
    await enqueueCardPhoto("card-2", "front", photo("c"), undefined, "save-1");

    await discardPhotosOfRefusedSave("card-1", "save-1");

    expect([...db.keys()].sort()).toEqual([
      "user:card-1:icon",
      "user:card-2:front",
    ]);
  });

  it("waits for another tab to finish preparing a refused photo", async () => {
    const gate = Promise.withResolvers<void>();
    const request = vi.fn(async (_key: string, run: () => Promise<void>) => {
      await gate.promise;
      return run();
    });
    vi.stubGlobal("navigator", { locks: { request } });
    try {
      const cleanup = discardPhotosOfRefusedSave("card-1", "late");
      await enqueueCardPhoto("card-1", "front", photo("a"), undefined, "late");
      gate.resolve();
      await cleanup;
      expect(request).toHaveBeenCalledWith(
        "pingai-photo-write:late",
        expect.any(Function),
      );
      expect(db.has("user:card-1:front")).toBe(false);
    } finally {
      gate.resolve();
      vi.unstubAllGlobals();
    }
  });

  it("cleans up a refused live submit before its queue entry disappears", async () => {
    await enqueueCardPhoto("card-1", "front", photo("a"), undefined, "save-1");
    const end = trackLiveCardSubmit("save-1");

    await discardPhotosOfRefusedSave("card-1", "save-1");
    expect(db.has("user:card-1:front")).toBe(false);

    end();
  });
});

describe("whenCardPhotoReplayIdle", () => {
  beforeEach(() => db.clear());
  afterEach(() => vi.unstubAllGlobals());

  it("waits for a replay the same online event starts a moment later", async () => {
    vi.stubGlobal("indexedDB", {});
    let finishUpload = () => {};
    upload.mockImplementationOnce(
      () => new Promise((resolve) => (finishUpload = () => resolve(null))),
    );
    await enqueueCardPhoto("card-1", "front", photo("a"));

    let idle = false;
    void whenCardPhotoReplayIdle().then(() => (idle = true));
    void replayCardPhotoOutbox(new QueryClient(), (key) => key);
    await vi.waitFor(() => expect(upload).toHaveBeenCalled());
    expect(idle).toBe(false);

    finishUpload();
    await vi.waitFor(() => expect(idle).toBe(true));
  });

  it("resolves only once a running replay has sent its photos", async () => {
    vi.stubGlobal("indexedDB", {});
    let finishUpload = () => {};
    upload.mockImplementationOnce(
      () => new Promise((resolve) => (finishUpload = () => resolve(null))),
    );
    await enqueueCardPhoto("card-1", "front", photo("a"));
    const queryClient = new QueryClient();

    void replayCardPhotoOutbox(queryClient, (key) => key);
    let idle = false;
    void whenCardPhotoReplayIdle().then(() => (idle = true));
    await vi.waitFor(() => expect(upload).toHaveBeenCalled());
    expect(idle).toBe(false);

    finishUpload();
    await vi.waitFor(() => expect(idle).toBe(true));
  });
});

describe("a refused card photo", () => {
  beforeEach(() => {
    db.clear();
    upload.mockReset();
    vi.mocked(toast.error).mockClear();
    vi.stubGlobal("indexedDB", {});
  });

  it("recovers a previous upload after a restart between refusal and cleanup", async () => {
    const { readOutcome } = await import("@/lib/offline/queue/queue-store");
    await enqueueCardPhoto("card", "front", photo("a"));
    await enqueueCardPhoto("card", "front", photo("b"), undefined, "refused");
    vi.mocked(readOutcome).mockResolvedValueOnce("refused");
    upload.mockResolvedValueOnce({ slot: "front", sha256: "a" });
    await replayCardPhotoOutbox(new QueryClient(), (key) => key);
    expect(upload).toHaveBeenCalledOnce();
    expect(db.size).toBe(0);
  });

  it("keeps the previous pending upload when the replacement is too large", async () => {
    const original = await enqueueCardPhoto("card", "front", photo("a"));
    await enqueueCardPhoto("card", "front", photo("b"));
    upload.mockRejectedValueOnce(rejectWith(413));
    await replayCardPhotoOutbox(new QueryClient(), (key) => key);
    expect(db.get("user:card:front")).toMatchObject({ nonce: original?.nonce });
  });

  it("is told once by the replay and dropped", async () => {
    upload.mockRejectedValueOnce(rejectWith(413));
    await enqueueCardPhoto("card", "front", photo("a"));

    await replayCardPhotoOutbox(new QueryClient(), (key) => key);
    await replayCardPhotoOutbox(new QueryClient(), (key) => key);

    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(db.size).toBe(0);
  });

  it("left by an earlier build is dropped without a word", async () => {
    await enqueueCardPhoto("card", "front", photo("a"));
    db.set("user:card:front", {
      ...(db.get("user:card:front") as object),
      status: "failed",
    });

    await replayCardPhotoOutbox(new QueryClient(), (key) => key);

    expect(toast.error).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
    expect(db.size).toBe(0);
  });
});

describe("a card photo whose card is gone", () => {
  beforeEach(() => {
    db.clear();
    upload.mockReset();
  });

  it("accepts a removal when the photo has already gone", async () => {
    vi.stubGlobal("indexedDB", {});
    vi.mocked(toast.error).mockClear();
    removePhoto.mockRejectedValueOnce(rejectWith(404));
    await enqueueCardPhotoRemoval("card", "front");
    await replayCardPhotoOutbox(client, (key) => key);
    expect(toast.error).not.toHaveBeenCalled();
    expect(db.size).toBe(0);
  });

  it("reports a lost upload once when the card no longer exists", async () => {
    vi.stubGlobal("indexedDB", {});
    vi.mocked(toast.error).mockClear();
    upload.mockRejectedValueOnce(rejectWith(404));
    await enqueueCardPhoto("card", "front", photo("a"));

    await replayCardPhotoOutbox(client, (key) => key);
    await replayCardPhotoOutbox(client, (key) => key);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(
      "offline.photoSendFailed",
      expect.anything(),
    );
    expect(db.size).toBe(0);
  });
});
