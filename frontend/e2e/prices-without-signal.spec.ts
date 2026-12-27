import { type BrowserContext, expect, type Page, test } from "@playwright/test";

import { POSITION, PRODUCT, servePrices } from "./price-api";

/** True once the background download is complete; only looks, as opening the database first would create it empty. */
function holdsPrices(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const name = "pingai-offline-prices";
    const databases = await indexedDB.databases();
    if (!databases.some((database) => database.name === name)) return false;

    return new Promise<boolean>((resolve, reject) => {
      const opening = indexedDB.open(name);

      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const database = opening.result;
        const held = database
          .transaction("files")
          .objectStore("files")
          .count("held");

        held.onsuccess = () => {
          database.close();
          resolve(held.result > 0);
        };
      };
    });
  });
}

/** Opens the app, waits for the download of nearby prices and cuts the connection. */
async function goOfflineWithPrices(context: BrowserContext, page: Page) {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation(POSITION);
  const prices = await servePrices(context);
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));

  await page.goto("/");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect.poll(() => holdsPrices(page), { timeout: 45_000 }).toBe(true);
  await prices.cut();

  return errors;
}

test("a product never opened before shows nearby prices without a connection", async ({
  context,
  page,
}) => {
  const errors = await goOfflineWithPrices(context, page);

  await page.goto(`/products/${PRODUCT.ean}`);

  await expect(page.getByRole("heading", { name: PRODUCT.name })).toBeVisible();
  await expect(page.getByText(/Prikazujemo spremljene cijene/)).toBeVisible();
  await expect(page.getByText(/1,49/).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("a search finds nearby products without a connection", async ({
  context,
  page,
}) => {
  const errors = await goOfflineWithPrices(context, page);

  await page.goto("/products?q=mlijeko");

  await expect(page.getByText(PRODUCT.name).first()).toBeVisible();
  await expect(page.getByText(/Prikazujemo spremljene cijene/)).toBeVisible();
  await expect(page.getByText(/1,49/).first()).toBeVisible();
  expect(errors).toEqual([]);
});
