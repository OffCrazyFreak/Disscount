export const TILE_SIZE = 512;
export const TOWN_ZOOM = 11;
export const BLOCK_TILES = 4;

// The starting points are inside this box, and a wide screen shows up to two tiles around one.
const BOX = { west: 13.4, south: 42.3, east: 19.5, north: 46.6 };
const MARGIN_TILES = 2;

function toWorld({ lon, lat }) {
  const sine = Math.sin((lat * Math.PI) / 180);

  return {
    x: (lon + 180) / 360,
    y: 0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI),
  };
}

function toLonLat({ x, y }) {
  const angle = Math.atan(Math.sinh(Math.PI * (1 - 2 * y)));

  return [x * 360 - 180, (angle * 180) / Math.PI];
}

const northWest = toWorld({ lon: BOX.west, lat: BOX.north });
const southEast = toWorld({ lon: BOX.east, lat: BOX.south });

export function townBlocks() {
  const count = 2 ** TOWN_ZOOM;
  const first = {
    x: Math.floor(northWest.x * count) - MARGIN_TILES,
    y: Math.floor(northWest.y * count) - MARGIN_TILES,
  };
  const last = {
    x: Math.floor(southEast.x * count) + MARGIN_TILES,
    y: Math.floor(southEast.y * count) + MARGIN_TILES,
  };
  const blocks = [];

  for (let x = first.x; x <= last.x; x += BLOCK_TILES) {
    for (let y = first.y; y <= last.y; y += BLOCK_TILES) {
      const half = BLOCK_TILES / 2;
      const tiles = Array.from({ length: BLOCK_TILES ** 2 }, (_, index) => {
        const column = index % BLOCK_TILES;
        const row = Math.floor(index / BLOCK_TILES);

        return {
          x: x + column,
          y: y + row,
          left: column * TILE_SIZE,
          top: row * TILE_SIZE,
        };
      });

      blocks.push({
        center: toLonLat({ x: (x + half) / count, y: (y + half) / count }),
        tiles: tiles.filter((tile) => tile.x <= last.x && tile.y <= last.y),
      });
    }
  }

  return blocks;
}

// Screens are longer than the country in one direction, so its picture goes past the box on every side.
const COUNTRY_SCALE = 2.4;
const COUNTRY_BOX_PIXELS = 800;
const boxWidth = southEast.x - northWest.x;
const boxHeight = southEast.y - northWest.y;

export const COUNTRY = {
  width: Math.round(COUNTRY_BOX_PIXELS * COUNTRY_SCALE),
  height: Math.round(
    ((COUNTRY_BOX_PIXELS * boxHeight) / boxWidth) * COUNTRY_SCALE,
  ),
  center: toLonLat({
    x: northWest.x + boxWidth / 2,
    y: northWest.y + boxHeight / 2,
  }),
  zoom: Math.log2(COUNTRY_BOX_PIXELS / boxWidth / TILE_SIZE),
};
