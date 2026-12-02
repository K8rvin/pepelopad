import { WEAPON_UPGRADES } from "../data/weaponUpgrades.js";
import { ITEMS } from "../data/items.js";
import { weaponDef } from "../data/weapons.js";
import { countItem, removeItem } from "./inventory.js";

export function normalizeWeaponUpgrades(saved) {
  return Object.fromEntries(
    Object.keys(WEAPON_UPGRADES)
      .filter((id) => saved?.[id] === true)
      .map((id) => [id, true]),
  );
}

export function weaponStats(player, id = player?.weapon) {
  const base = weaponDef(id);
  const upgrade = WEAPON_UPGRADES[id];
  if (!upgrade || !player?.weaponUpgrades?.[id]) return base;
  return { ...base, ...upgrade.stats, name: upgrade.name };
}

export function weaponUpgradeStatus(player, id, inv, context = null) {
  const upgrade = WEAPON_UPGRADES[id];
  if (!player || typeof player !== "object")
    return { ok: false, reason: "Персонаж недоступен" };
  if (!upgrade)
    return { ok: false, reason: "Для этого оружия нет модификации" };
  if (player?.weaponUpgrades?.[id])
    return { ok: false, reason: "Модификация уже установлена" };
  if (countItem(inv, id) < 1)
    return { ok: false, reason: `Нужен предмет: ${weaponDef(id).name}` };
  if (!context?.workbench)
    return { ok: false, reason: "Нужно стоять рядом с верстаком" };
  const missing = Object.entries(upgrade.cost)
    .filter(([item, count]) => countItem(inv, item) < count)
    .map(
      ([item, count]) =>
        `${ITEMS[item]?.name || item} ${countItem(inv, item)}/${count}`,
    );
  if (missing.length)
    return { ok: false, reason: `Не хватает: ${missing.join(", ")}` };
  return { ok: true, reason: "" };
}

export function upgradeWeapon(player, id, inv, context = null) {
  const status = weaponUpgradeStatus(player, id, inv, context);
  if (!status.ok) return status;
  const upgrade = WEAPON_UPGRADES[id];
  for (const [item, count] of Object.entries(upgrade.cost))
    removeItem(inv, item, count);
  player.weaponUpgrades = normalizeWeaponUpgrades(player.weaponUpgrades);
  player.weaponUpgrades[id] = true;
  return { ok: true, reason: "", upgrade };
}
