import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchOwnSearchVersion = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cijene-api/server/own-prices", () => ({
  fetchOwnSearchVersion: () => fetchOwnSearchVersion(),
}));

beforeEach(() => {
  vi.resetModules();
  fetchOwnSearchVersion.mockReset();
});

describe("currentRebuild", () => {
  it("asks the backend at most once a minute", async () => {
    const { currentRebuild } =
      await import("@/lib/cijene-api/server/current-rebuild");
    fetchOwnSearchVersion
      .mockResolvedValueOnce({ data: { rebuiltAt: "a" } })
      .mockResolvedValueOnce({ data: { rebuiltAt: "b" } });

    expect(await currentRebuild(0)).toBe("a");
    expect(await currentRebuild(59_000)).toBe("a");
    expect(await currentRebuild(60_000)).toBe("b");
    expect(fetchOwnSearchVersion).toHaveBeenCalledTimes(2);
  });

  it("answers unknown when the backend fails, so the prices still load", async () => {
    const { currentRebuild } =
      await import("@/lib/cijene-api/server/current-rebuild");
    fetchOwnSearchVersion.mockRejectedValueOnce(new Error("down"));

    expect(await currentRebuild(0)).toBe("unknown");
  });
});
