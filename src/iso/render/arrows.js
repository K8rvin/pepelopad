export function arrowSpritePose(dx, dy, zoom = 1) {
  const vx = (dx - dy) * 32;
  const vy = (dx + dy) * 16;
  const length = Math.hypot(vx, vy) || 1;
  const ux = vx / length;
  const uy = vy / length;
  const arrowLength = 32 * zoom;
  const tipOffset = arrowLength * 0.505;
  return {
    ux,
    uy,
    angle: Math.atan2(uy, ux) + Math.PI / 4,
    size: arrowLength * (256 / 300),
    x: -ux * tipOffset,
    y: -uy * tipOffset,
  };
}

export function drawArrowSprite(ctx, image, x, y, dx, dy, zoom) {
  if (!image) return 0;
  const pose = arrowSpritePose(dx, dy, zoom);
  ctx.save();
  ctx.translate(x + pose.x, y + pose.y);
  ctx.rotate(pose.angle);
  ctx.drawImage(image, -pose.size / 2, -pose.size / 2, pose.size, pose.size);
  ctx.restore();
  return 1;
}
