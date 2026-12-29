import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const MAPLIBRE = join("node_modules", "maplibre-gl", "dist");

const PAGE = `<!doctype html><style>html,body,#map{margin:0;width:100%;height:100%}</style>
<link rel="stylesheet" href="/lib/maplibre-gl.css"><div id="map"></div>
<script type="module">
  import * as maplibregl from "/lib/maplibre-gl.mjs";
  maplibregl.setWorkerUrl("/lib/maplibre-gl-worker.mjs");
  const view = JSON.parse(decodeURIComponent(location.hash.slice(1)));
  const map = new maplibregl.Map({ container: "map", style: "/style.json", attributionControl: false, fadeDuration: 0, ...view });
  map.on("error", ({ error }) => { window.drawError ??= error.message; });
  map.once("idle", () => { window.isDrawn = true; });
</script>`;

/** The real map's own style, without names and icons, reading our tiles. */
async function loadLabelFreeStyle(origin) {
  const response = await fetch(STYLE_URL);
  if (!response.ok) throw new Error(`Map style failed with ${response.status}`);

  const style = await response.json();

  return JSON.stringify({
    ...style,
    sources: {
      openmaptiles: {
        type: "vector",
        tiles: [`${origin}/tiles/{z}/{x}/{y}`],
        maxzoom: 11,
      },
    },
    layers: style.layers.filter(
      (layer) =>
        layer.type !== "symbol" &&
        (!layer.source || layer.source === "openmaptiles"),
    ),
  });
}

function openTiles(source) {
  const statement = new DatabaseSync(source, { readOnly: true }).prepare(
    "SELECT tile_data FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?",
  );

  return function readTile(z, x, y) {
    // MBTiles counts rows from the south.
    return statement.get(z, x, 2 ** z - 1 - y)?.tile_data;
  };
}

export async function startTileServer(source) {
  const readTile = openTiles(source);
  let style = "";

  async function respond(request, response) {
    const [, folder, ...rest] = new URL(
      request.url,
      "http://localhost",
    ).pathname.split("/");

    if (folder === "") {
      response.writeHead(200, { "content-type": "text/html" }).end(PAGE);
    } else if (folder === "style.json") {
      response
        .writeHead(200, { "content-type": "application/json" })
        .end(style);
    } else if (folder === "lib") {
      const type = rest[0].endsWith(".css") ? "text/css" : "text/javascript";
      const file = await readFile(join(MAPLIBRE, rest[0]));
      response.writeHead(200, { "content-type": type }).end(file);
    } else if (folder === "tiles") {
      const tile = readTile(...rest.map(Number));
      if (tile) {
        response.writeHead(200, { "content-encoding": "gzip" }).end(tile);
      } else response.writeHead(204).end();
    } else response.writeHead(404).end();
  }

  const server = createServer((request, response) => {
    respond(request, response).catch((error) => {
      console.error("%s %s", request.url, error.message);
      response.writeHead(500).end();
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  const origin = `http://127.0.0.1:${server.address().port}`;
  style = await loadLabelFreeStyle(origin);

  return { origin, close: () => server.close() };
}
