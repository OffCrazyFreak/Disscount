import { afterEach, expect, it, vi } from "vitest";

import type { IStoreRow } from "../../pin-repository.js";
import { bipaHoursSource } from "../fetchers/retailers/bipa-hours-source.js";
import { petCentarHoursSource } from "../fetchers/retailers/pet-centar-hours-source.js";
import type { IHoursSource } from "../hours-source-types.js";
import { runChainSources } from "./chain-step.js";
import type { HoursRepository } from "./hours-repository.js";

const { hoursSources } = vi.hoisted(() => ({
  hoursSources: [] as IHoursSource[],
}));
vi.mock("../hours-sources.js", () => ({ hoursSources }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("saves a Bipa exception from the dated refresh on an ordinary weekday", async () => {
  hoursSources.splice(0, hoursSources.length, bipaHoursSource);
  vi.useFakeTimers();
  const now = new Date("2026-12-24T10:00:00Z");
  vi.setSystemTime(now);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        `<div class="entry-list__entries-col marker" data-lat="45.8" data-lng="16.03">
      <article><address>Ulica Dubrava 47<br>10000 Zagreb</address><ul>
      <li><span>pon - pet:</span>08:00-21:00</li><li><span>čet (24.12.):</span>08:00-17:00</li>
      </ul></article></div>`,
      ),
    ),
  );
  const saveOverlay = vi.fn();
  const repository = {
    readGate: vi
      .fn()
      .mockResolvedValue({ acceptedCount: null, rejectedInARow: 0 }),
    recordRun: vi.fn(),
    saveOverlay,
  } as unknown as HoursRepository;
  const store: IStoreRow = {
    chain: bipaHoursSource.chain,
    code: "10",
    address: "Ulica Dubrava 47",
    city: "Zagreb",
    zipcode: "10000",
    lat: null,
    lon: null,
    phone: null,
    pinSource: null,
    pinAddress: null,
    lastAttemptAt: null,
    geoapifyMissedAt: null,
  };

  await runChainSources(
    repository,
    "overlay",
    [store],
    () => false,
    new AbortController().signal,
  );

  expect(saveOverlay).toHaveBeenCalledWith(
    { chain: "bipa", code: "10" },
    [{ date: "2026-12-24", ranges: [{ opens: "08:00", closes: "17:00" }] }],
    [],
    now,
  );
});

it.each(["template", "overlay"] as const)(
  "withdraws a canceled January opening when Pet Centar still lists December (%s)",
  async (job) => {
    hoursSources.splice(0, hoursSources.length, petCentarHoursSource);
    vi.useFakeTimers();
    const now = new Date("2026-12-26T12:00:00Z");
    vi.setSystemTime(now);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          `<script>window.stores = [{
        address: "Obala Ivana Pavla II 15, 20000 Dubrovnik",
        radnoVreme: "Ponedjeljak-subota 8-21, nedjeljom zatvoreno.",
        location: { lat: 42.661, lng: 18.084 },
        data: {"default_sunday_hours":{"open":"09:00","close":"15:00"},"working_sundays":[{"date":"2026-12-27"}]}
        }];</script>`,
        ),
      ),
    );
    const saveStoreHours = vi.fn();
    const saveOverlay = vi.fn();
    const repository = {
      readGate: vi
        .fn()
        .mockResolvedValue({ acceptedCount: null, rejectedInARow: 0 }),
      recordRun: vi.fn(),
      saveStoreHours,
      saveOverlay,
    } as unknown as HoursRepository;
    const store: IStoreRow = {
      chain: "petcentar",
      code: "10",
      address: "Obala Ivana Pavla II 15",
      city: "Dubrovnik",
      zipcode: "20000",
      lat: null,
      lon: null,
      phone: null,
      pinSource: null,
      pinAddress: null,
      lastAttemptAt: null,
      geoapifyMissedAt: null,
    };

    await runChainSources(
      repository,
      job,
      [store],
      () => true,
      new AbortController().signal,
    );

    const [branch, dates, withdrawals] = saveOverlay.mock.calls[0] ?? [];
    expect(branch).toEqual({ chain: "petcentar", code: "10" });
    expect(withdrawals).toContain("2027-01-03");
    expect(withdrawals).not.toContain("2026-12-27");
    expect(dates).not.toContainEqual({ date: "2027-01-03", ranges: [] });
  },
);

it("keeps a Pet Centar opening and its original verification time through incomplete weekly refreshes", async () => {
  hoursSources.splice(0, hoursSources.length, petCentarHoursSource);
  vi.useFakeTimers();
  const firstSeen = new Date("2026-12-24T12:00:00Z");
  vi.setSystemTime(firstSeen);
  const page = (data: string) => `<script>window.stores = [{
    address: "Obala Ivana Pavla II 15, 20000 Dubrovnik",
    radnoVreme: "Ponedjeljak-subota 8-21, nedjeljom zatvoreno.",
    location: { lat: 42.661, lng: 18.084 },
    data: ${data}
    }];</script>`;
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          page(
            '{"default_sunday_hours":{"open":"09:00","close":"15:00"},"working_sundays":[{"date":"2026-12-27"}]}',
          ),
        ),
      )
      .mockResolvedValueOnce(new Response(page("{}")))
      .mockResolvedValueOnce(
        new Response(
          page('{"working_sundays":[{"date":"2026-12-27","open":"invalid"}]}'),
        ),
      ),
  );
  const saved = new Map<string, Date>();
  const saveStoreHours = vi.fn<HoursRepository["saveStoreHours"]>();
  const saveOverlay = vi.fn<HoursRepository["saveOverlay"]>(
    async (_store, days, withdrawn, verifiedAt) => {
      for (const date of withdrawn) saved.delete(date);
      for (const { date } of days) saved.set(date, verifiedAt);
    },
  );
  const repository = {
    readGate: vi
      .fn()
      .mockResolvedValue({ acceptedCount: null, rejectedInARow: 0 }),
    recordRun: vi.fn(),
    saveStoreHours,
    saveOverlay,
  } as unknown as HoursRepository;
  const store: IStoreRow = {
    chain: "petcentar",
    code: "10",
    address: "Obala Ivana Pavla II 15",
    city: "Dubrovnik",
    zipcode: "20000",
    lat: null,
    lon: null,
    phone: null,
    pinSource: null,
    pinAddress: null,
    lastAttemptAt: null,
    geoapifyMissedAt: null,
  };
  const refresh = () =>
    runChainSources(
      repository,
      "template",
      [store],
      () => true,
      new AbortController().signal,
    );

  await refresh();
  expect(saved.get("2026-12-27")).toEqual(firstSeen);
  vi.setSystemTime(new Date("2026-12-25T12:00:00Z"));
  await refresh();
  vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
  await refresh();

  expect(saved.get("2026-12-27")).toEqual(firstSeen);
  expect(saveStoreHours.mock.calls.map(([, hours]) => hours.dated)).toEqual([
    [],
    [],
    [],
  ]);
});
