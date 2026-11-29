import { w2s } from "../core/geo.js";

function polygon(ctx, points, color, toX, toY) {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index) ctx.lineTo(toX(point.x), toY(point.y));
    else ctx.moveTo(toX(point.x), toY(point.y));
  });
  ctx.closePath();
  ctx.fill();
}

export function drawFuelPump(ctx, pump, toX, toY, zoom) {
  const { x, y } = pump;
  const ground = w2s(x, y);
  ctx.fillStyle = "rgba(16,20,26,0.35)";
  ctx.beginPath();
  ctx.ellipse(toX(ground.x), toY(ground.y), 14 * zoom, 6 * zoom, 0, 0, 7);
  ctx.fill();
  polygon(
    ctx,
    [
      w2s(x - 0.35, y - 0.3, 1.25),
      w2s(x + 0.35, y - 0.3, 1.25),
      w2s(x + 0.35, y + 0.3, 1.25),
      w2s(x - 0.35, y + 0.3, 1.25),
    ],
    "#a49c83",
    toX,
    toY,
  );
  polygon(
    ctx,
    [
      w2s(x - 0.35, y + 0.3, 1.25),
      w2s(x + 0.35, y + 0.3, 1.25),
      w2s(x + 0.35, y + 0.3, 0.1),
      w2s(x - 0.35, y + 0.3, 0.1),
    ],
    "#777561",
    toX,
    toY,
  );
  polygon(
    ctx,
    [
      w2s(x + 0.35, y - 0.3, 1.25),
      w2s(x + 0.35, y + 0.3, 1.25),
      w2s(x + 0.35, y + 0.3, 0.1),
      w2s(x + 0.35, y - 0.3, 0.1),
    ],
    "#595d50",
    toX,
    toY,
  );
  const display = w2s(x, y + 0.31, 0.92);
  ctx.fillStyle = "#263b3b";
  ctx.fillRect(
    toX(display.x) - 5 * zoom,
    toY(display.y) - 4 * zoom,
    10 * zoom,
    6 * zoom,
  );
  ctx.fillStyle = "#9eb8a3";
  ctx.fillRect(
    toX(display.x) - 3 * zoom,
    toY(display.y) - 2 * zoom,
    6 * zoom,
    2 * zoom,
  );
  const hose = w2s(x + 0.45, y + 0.15, 0.8);
  ctx.strokeStyle = "#242824";
  ctx.lineWidth = 1.5 * zoom;
  ctx.beginPath();
  ctx.arc(toX(hose.x), toY(hose.y), 7 * zoom, -1.2, 1.5);
  ctx.stroke();
}

export function drawGasPillar(ctx, x, y, toX, toY, zoom) {
  const ground = w2s(x, y);
  const top = w2s(x, y, 2.7);
  ctx.strokeStyle = "#696b61";
  ctx.lineWidth = 4 * zoom;
  ctx.beginPath();
  ctx.moveTo(toX(ground.x), toY(ground.y));
  ctx.lineTo(toX(top.x), toY(top.y));
  ctx.stroke();
  ctx.fillStyle = "#55584f";
  ctx.fillRect(
    toX(ground.x) - 5 * zoom,
    toY(ground.y) - 2 * zoom,
    10 * zoom,
    4 * zoom,
  );
}

export function drawGasCanopy(ctx, station, toX, toY, zoom) {
  const { x, y, w, h } = station;
  const z = 2.7;
  ctx.save();
  ctx.globalAlpha = 0.78;
  polygon(
    ctx,
    [w2s(x, y, z), w2s(x + w, y, z), w2s(x + w, y + h, z), w2s(x, y + h, z)],
    "#b7b4a2",
    toX,
    toY,
  );
  polygon(
    ctx,
    [
      w2s(x, y + h, z),
      w2s(x + w, y + h, z),
      w2s(x + w, y + h, z - 0.45),
      w2s(x, y + h, z - 0.45),
    ],
    "#7d3f32",
    toX,
    toY,
  );
  polygon(
    ctx,
    [
      w2s(x + w, y, z),
      w2s(x + w, y + h, z),
      w2s(x + w, y + h, z - 0.45),
      w2s(x + w, y, z - 0.45),
    ],
    "#8d8c7d",
    toX,
    toY,
  );
  const label = w2s(x + w / 2, y + h, z - 0.2);
  ctx.font = `bold ${11 * zoom}px monospace`;
  ctx.textAlign = "center";
  ctx.fillStyle = "#f0e6c8";
  ctx.fillText("АЗС", toX(label.x), toY(label.y) + 3 * zoom);
  ctx.textAlign = "left";
  ctx.restore();
}
