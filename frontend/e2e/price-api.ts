import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { BrowserContext, Route } from "@playwright/test";

const example = JSON.parse(
  readFileSync(join(__dirname, "../../contracts/offline-prices.json"), "utf8"),
) as { file: string };

export const POSITION = { latitude: 45.813, longitude: 15.977 };
const SQUARE = "458_114";

/** Product 7 of the shared example, at its lowest on offer in a Konzum store for 1.49 EUR. */
export const PRODUCT = { ean: "3850000000017", name: "Mlijeko Probno" };

const prices = Buffer.from(example.file, "base64");
const names = Buffer.from(`7\t${PRODUCT.ean}\t${PRODUCT.name}\tProba\t1\tl`);

function nameOf(content: Buffer): string {
  return createHash("sha256").update(content).digest("base64url").slice(0, 22);
}

const files = new Map([prices, names].map((file) => [nameOf(file), file]));

function manifest() {
  return {
    form: 1,
    version: `${new Date().toISOString().slice(0, 10)}|test`,
    names: [nameOf(names), names.length],
    squares: {
      [SQUARE]: { prices: [nameOf(prices), prices.length], names: null },
    },
  };
}

const directory = {
  stores: [
    {
      chain: "konzum",
      code: "1",
      type: null,
      address: "Probna ulica 1",
      city: "Zagreb",
      zipcode: "10000",
      phone: null,
      lat: POSITION.latitude,
      lon: POSITION.longitude,
      locationSource: null,
    },
  ],
  meta: { version: "test" },
  dguDate: null,
};

function answer(route: Route) {
  const { pathname } = new URL(route.request().url());
  const file = files.get(pathname.split("/").at(-1) ?? "");
  const headers = { "Access-Control-Allow-Origin": "*" };

  if (file) return route.fulfill({ body: file, headers });
  if (pathname.endsWith("/manifest-1.json"))
    return route.fulfill({ json: manifest(), headers });
  if (pathname === "/v1/stores")
    return route.fulfill({ json: directory, headers });

  return route.fulfill({ status: 404, headers });
}

/** Answers for the price API, whose address in this build leads nowhere; cut() ends them with the connection. */
export async function servePrices(context: BrowserContext) {
  let isCut = false;

  await context.route("https://prices-test.pingai.eu/**", (route) =>
    isCut ? route.abort("internetdisconnected") : answer(route),
  );

  return {
    async cut() {
      isCut = true;
      await context.setOffline(true);
    },
  };
}
