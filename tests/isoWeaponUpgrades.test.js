import { describe, expect, it } from "vitest";
import { WEAPONS } from "../src/iso/data/weapons.js";
import {
  normalizeWeaponUpgrades,
  upgradeWeapon,
  weaponStats,
  weaponUpgradeStatus,
} from "../src/iso/systems/weaponUpgrades.js";
import {
  addItem,
  countItem,
  createInventory,
} from "../src/iso/systems/inventory.js";
import {
  createCombat,
  fireGun,
  meleeAttack,
} from "../src/iso/systems/combat.js";
import { spawnZombie } from "../src/iso/systems/actors.js";

function inventoryWith(id) {
  const inv = createInventory(12);
  addItem(inv, id, 1);
  addItem(inv, "weapon_part", 3);
  addItem(inv, "scrap", 3);
  addItem(inv, "wood", 2);
  addItem(inv, "cloth", 2);
  return inv;
}

function combatCity() {
  return {
    zombies: [],
    buildings: [],
    buildingGrid: new Map(),
    solidGrid: new Map(),
    SIZE: 100,
    trainingTargets: [],
  };
}

describe("модификации оружия", () => {
  it("не меняет базовые данные без установленной модификации", () => {
    expect(weaponStats(null, "bat")).toBe(WEAPONS.bat);
    expect(weaponStats({}, "knife")).toBe(WEAPONS.knife);
    expect(
      weaponStats({ weapon: "bat", weaponUpgrades: { bat: true } }).dmg,
    ).toBe(36);
    expect(WEAPONS.bat.dmg).toBe(26);
    expect(normalizeWeaponUpgrades({ bat: true, unknown: true })).toEqual({
      bat: true,
    });
  });

  it("требует оружие, верстак и ресурсы без потерь при отказе", () => {
    const player = { weapon: "bat", weaponUpgrades: {} };
    const inv = inventoryWith("bat");
    const before = structuredClone(inv.slots);
    expect(upgradeWeapon(null, "bat", inv, { workbench: true }).ok).toBe(false);
    expect(inv.slots).toEqual(before);
    expect(upgradeWeapon(player, "bow", inv, { workbench: true }).ok).toBe(
      false,
    );
    expect(upgradeWeapon(player, "bat", inv, {}).reason).toContain("верстак");
    expect(inv.slots).toEqual(before);
    expect(upgradeWeapon(player, "bat", inv, { workbench: true }).ok).toBe(
      true,
    );
    expect(countItem(inv, "weapon_part")).toBe(2);
    expect(countItem(inv, "scrap")).toBe(1);
    expect(countItem(inv, "wood")).toBe(2);
    const upgraded = structuredClone(inv.slots);
    expect(upgradeWeapon(player, "bat", inv, { workbench: true }).ok).toBe(
      false,
    );
    expect(inv.slots).toEqual(upgraded);
    expect(player.weaponUpgrades.bat).toBe(true);

    const unowned = { weaponUpgrades: {} };
    const empty = createInventory(4);
    addItem(empty, "weapon_part", 3);
    expect(
      upgradeWeapon(unowned, "knife", empty, { workbench: true }).reason,
    ).toContain("Нужен предмет");
    expect(countItem(empty, "weapon_part")).toBe(3);

    const poorPlayer = { weaponUpgrades: {} };
    const poorInv = createInventory(3);
    addItem(poorInv, "bat", 1);
    addItem(poorInv, "scrap", 2);
    const poorBefore = structuredClone(poorInv.slots);
    expect(
      upgradeWeapon(poorPlayer, "bat", poorInv, { workbench: true }).reason,
    ).toContain("Оружейная деталь 0/1");
    expect(poorInv.slots).toEqual(poorBefore);
    expect(poorPlayer.weaponUpgrades).toEqual({});
  });

  it("бита сильнее, но шумнее; модификация реально меняет удар", () => {
    const player = { x: 50, y: 50, weapon: "bat", weaponUpgrades: {} };
    const inv = inventoryWith("bat");
    expect(upgradeWeapon(player, "bat", inv, { workbench: true }).ok).toBe(
      true,
    );
    const city = combatCity();
    const zombie = spawnZombie(city, 51, 50, "walker");
    const listener = spawnZombie(city, 58.5, 50, "walker");
    const combat = createCombat();
    meleeAttack(combat, player, { x: 52, y: 50 }, city, weaponStats(player));
    expect(zombie.hp).toBe(70 - 36);
    expect(listener.alertT).toBeGreaterThan(0);
    expect(combat.meleeCd).toBe(0.65);
    player.wear = { bat: 0 };
    combat.meleeCd = 0;
    meleeAttack(combat, player, { x: 52, y: 50 }, city, weaponStats(player));
    expect(zombie.hp).toBe(16);
  });

  it("нож становится быстрее, пистолет тише ценой урона", () => {
    const knifePlayer = { weapon: "knife", weaponUpgrades: {} };
    expect(
      upgradeWeapon(knifePlayer, "knife", inventoryWith("knife"), {
        workbench: true,
      }).ok,
    ).toBe(true);
    expect(weaponStats(knifePlayer).cd).toBeLessThan(WEAPONS.knife.cd);
    const knifeCombat = createCombat();
    meleeAttack(
      knifeCombat,
      { x: 50, y: 50 },
      { x: 52, y: 50 },
      combatCity(),
      weaponStats(knifePlayer),
    );
    expect(knifeCombat.meleeCd).toBeCloseTo(0.26);

    const player = {
      x: 50,
      y: 50,
      weapon: "pistol",
      wear: {},
      weaponUpgrades: {},
    };
    const inv = inventoryWith("pistol");
    addItem(inv, "ammo", 1);
    expect(
      weaponUpgradeStatus(player, "pistol", inv, { workbench: true }).ok,
    ).toBe(true);
    expect(upgradeWeapon(player, "pistol", inv, { workbench: true }).ok).toBe(
      true,
    );
    const weapon = weaponStats(player);
    expect(weapon.dmg).toBe(36);
    expect(weapon.noise).toBe(8);
    const city = combatCity();
    const zombie = spawnZombie(city, 55, 50, "walker");
    const listener = spawnZombie(city, 58.5, 50, "walker");
    expect(
      fireGun(createCombat(), player, { x: 60, y: 50 }, inv, city, weapon),
    ).toBe(true);
    expect(zombie.hp).toBe(34);
    expect(listener.alertT || 0).toBe(0);
    expect(countItem(inv, "ammo")).toBe(0);
  });
});
