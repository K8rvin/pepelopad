import { mkCanvas } from "../core/geo.js";

export function getGlowSprite(R, img, width, height, zoom) {
  let sizes = R.glowCache.get(img);
  if (!sizes) {
    sizes = new Map();
    R.glowCache.set(img, sizes);
  }
  const key = `${width}x${height}@${zoom}`;
  if (sizes.has(key)) return sizes.get(key);
  const pad = Math.ceil(8 * zoom + 4);
  const canvas = mkCanvas(width + pad * 2, height + pad * 2);
  const ctx = canvas.getContext("2d");
  ctx.filter = `drop-shadow(0 0 ${5 * zoom}px rgba(255,178,62,1))`;
  ctx.drawImage(img, pad, pad, width, height);
  const sprite = { canvas, pad };
  sizes.set(key, sprite);
  return sprite;
}
