import { buildingAtPoint, getInterior } from "./interiors.js";

export function stationAt(city, player, kind) {
  const building = buildingAtPoint(city, player.x, player.y);
  if (!building) return null;
  const interior = getInterior(city, building);
  const furnitureKind = kind === "workbench" ? "base_workbench" : kind;
  for (const item of interior.furniture || []) {
    if (item.kind !== furnitureKind || item.decorative) continue;
    const x = building.x + item.x + item.w / 2;
    const y = building.y + item.y + item.h / 2;
    if (Math.hypot(player.x - x, player.y - y) <= 2.2)
      return { kind, x, y, building };
  }
  return null;
}
