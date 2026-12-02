import { countItem } from "./inventory.js";

export function ensureHeldWeapon(player, inv) {
  if (!player || typeof player !== "object") return null;
  if (["bow", "fists"].includes(player.weapon)) return null;
  if (countItem(inv, player.weapon) > 0) return null;
  const previous = player.weapon;
  player.weapon = "fists";
  return previous;
}
