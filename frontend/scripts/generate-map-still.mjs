// Draws public/map-still, the label-free pictures shown while the real map loads.
// OpenFreeMap's terms forbid collecting its tiles, so they come from our own OpenStreetMap build.
//
// Usage: node scripts/generate-map-still.mjs <area.mbtiles> <new folder>
// docs/MAP.md says how to build area.mbtiles.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";

import { startTileServer } from "./lib/map-still-server.mjs";
import {
  BLOCK_TILES,
  COUNTRY,
  TILE_SIZE,
  TOWN_ZOOM,
  townBlocks,
} from "./lib/map-still-grid.mjs";

const PARALLEL_PAGES = 3;
const WEBP = { quality: 72, effort: 6, smartSubsample: true };

const [source, target] = process.argv.slice(2);
if (!source || !target) {
  console.error(
    "Usage: node scripts/generate-map-still.mjs <area.mbtiles> <new folder>",
  );
  process.exit(1);
}

const server = await startTileServer(source);
const browser = await chromium.launch({
  args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});

async function openPage(size, scale = 1) {
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: scale,
  });

  return context.newPage();
}

async function draw(page, view) {
  await page.goto(
    `${server.origin}/#${encodeURIComponent(JSON.stringify(view))}`,
  );
  await page.reload();
  await page.waitForFunction(() => window.isDrawn, null, { timeout: 60_000 });

  // The map counts as drawn even when its squares failed to load.
  const error = await page.evaluate(() => window.drawError);
  if (error) throw new Error(`Drawing failed: ${error}`);

  return page.screenshot();
}

async function drawTownBlocks(blocks) {
  const side = BLOCK_TILES * TILE_SIZE;
  const page = await openPage({ width: side, height: side });

  for (let block = blocks.pop(); block; block = blocks.pop()) {
    const picture = await draw(page, { center: block.center, zoom: TOWN_ZOOM });

    for (const tile of block.tiles) {
      mkdirSync(join(target, String(tile.x)), { recursive: true });
      await sharp(picture)
        .extract({
          left: tile.left,
          top: tile.top,
          width: TILE_SIZE,
          height: TILE_SIZE,
        })
        .webp(WEBP)
        .toFile(join(target, String(tile.x), `${tile.y}.webp`));
    }
  }
}

async function drawCountry() {
  const { width, height, center, zoom } = COUNTRY;
  const page = await openPage({ width, height });

  await sharp(await draw(page, { center, zoom }))
    .webp(WEBP)
    .toFile(join(target, "croatia.webp"));
}

try {
  mkdirSync(target, { recursive: true });
  const blocks = townBlocks();
  console.log(`Drawing ${blocks.length} blocks and the country`);

  await Promise.all([
    drawCountry(),
    ...Array.from({ length: PARALLEL_PAGES }, () => drawTownBlocks(blocks)),
  ]);
} finally {
  await browser.close();
  server.close();
}
