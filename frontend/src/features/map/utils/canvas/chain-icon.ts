import { getChainLabel } from "@/utils/format/labels";

// Drawn at twice the CSS size and registered with pixelRatio 2, so logos stay sharp on high-density screens.
export const ICON_PIXEL_RATIO = 2;

// 36 CSS px: above WCAG 2.5.8's 24 px target with room for the logo to read.
const ICON_SIZE = 36 * ICON_PIXEL_RATIO;

const BORDER = 2 * ICON_PIXEL_RATIO;

const TILE_RADIUS = 8 * ICON_PIXEL_RATIO;

export function chainIconId(chain: string): string {
  return `chain-${chain}`;
}

/** The chain a style image id belongs to, or null for any other image. */
export function chainFromIconId(id: string): string | null {
  const prefix = chainIconId("");

  return id.startsWith(prefix) ? id.slice(prefix.length) || null : null;
}

export const SELECTED_FRAME_ID = "selected-frame";
export const SELECTED_STACK_FRAME_ID = "selected-stack-frame";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${src}`));
    image.src = src;
  });
}

function createCanvas(width: number, height = width) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");

  return context;
}

// Drawn with arcTo rather than roundRect, which Firefox only shipped in 112.
function roundedRect(
  context: CanvasRenderingContext2D,
  inset: number,
  width: number,
  height: number,
  radius: number,
) {
  const right = width - inset;
  const bottom = height - inset;

  context.beginPath();
  context.moveTo(inset + radius, inset);
  context.arcTo(right, inset, right, bottom, radius);
  context.arcTo(right, bottom, inset, bottom, radius);
  context.arcTo(inset, bottom, inset, inset, radius);
  context.arcTo(inset, inset, right, inset, radius);
  context.closePath();
}

function tile(
  context: CanvasRenderingContext2D,
  inset: number,
  radius: number,
) {
  roundedRect(context, inset, ICON_SIZE, ICON_SIZE, radius);
}

/** The dark rim keeps 3:1 contrast on any basemap (WCAG 1.4.11); a failed logo leaves the initial. */
export function renderChainIcon(
  chain: string,
  logo?: HTMLImageElement,
): ImageData {
  const context = createCanvas(ICON_SIZE);

  tile(context, BORDER / 2, TILE_RADIUS);
  context.fillStyle = "#ffffff";
  context.fill();

  if (logo) {
    context.save();
    tile(context, BORDER, TILE_RADIUS - BORDER / 2);
    context.clip();
    const inner = ICON_SIZE - BORDER * 2;
    const scale = Math.min(inner / logo.width, inner / logo.height);
    const width = logo.width * scale;
    const height = logo.height * scale;

    context.drawImage(
      logo,
      (ICON_SIZE - width) / 2,
      (ICON_SIZE - height) / 2,
      width,
      height,
    );
    context.restore();
  } else {
    context.fillStyle = "#1f2937";
    context.font = `bold ${ICON_SIZE / 2}px sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    const initial = getChainLabel(chain).charAt(0).toUpperCase();
    context.fillText(initial, ICON_SIZE / 2, ICON_SIZE / 2 + BORDER);
  }

  tile(context, BORDER / 2, TILE_RADIUS);
  context.lineWidth = BORDER;
  context.strokeStyle = "#1f2937";
  context.stroke();

  return context.getImageData(0, 0, ICON_SIZE, ICON_SIZE);
}

export async function loadChainIcon(chain: string) {
  try {
    const logo = await loadImage(`/store-chains/${chain}.png`);
    return renderChainIcon(chain, logo);
  } catch {
    // The initial stays in place if loading or drawing the logo fails.
    return undefined;
  }
}

const FRAME_STROKE = 4 * ICON_PIXEL_RATIO;

export function renderSelectedFrame(stack: boolean): ImageData {
  const width = (stack ? 68 : 48) * ICON_PIXEL_RATIO;
  const height = (stack ? 52 : 48) * ICON_PIXEL_RATIO;
  const context = createCanvas(width, height);

  roundedRect(context, FRAME_STROKE / 2, width, height, 12 * ICON_PIXEL_RATIO);
  context.lineWidth = FRAME_STROKE;
  context.strokeStyle = "#16a34a";
  context.stroke();

  return context.getImageData(0, 0, width, height);
}
