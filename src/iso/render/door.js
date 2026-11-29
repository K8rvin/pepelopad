export function drawDoorLeaf(ctx, img) {
  ctx.fillStyle = "#241f18";
  ctx.fillRect(0, -74, 34, 74);
  ctx.fillStyle = "#5c5545";
  ctx.fillRect(-2, -76, 38, 2);
  ctx.fillRect(-2, -74, 2, 74);
  ctx.fillRect(34, -74, 2, 74);
  ctx.drawImage(img, 2, -72, 30, 70);
  ctx.fillRect(-2, 0, 38, 2);
}
