import { describe, expect, it } from "vitest";
import { nextWeaponIndex } from "../src/iso/core/input.js";
import { ensureHeldWeapon } from "../src/iso/systems/weaponOwnership.js";
import {
  addItem,
  createInventory,
  removeItem,
} from "../src/iso/systems/inventory.js";

describe("колесико оружия: циклический перебор имеющегося", () => {
  const owned = ["bow", "bat", "knife"];

  it("вперёд и назад по кругу", () => {
    expect(nextWeaponIndex(owned, 0, 1)).toBe(1);
    expect(nextWeaponIndex(owned, 2, 1)).toBe(0);
    expect(nextWeaponIndex(owned, 0, -1)).toBe(2);
    expect(nextWeaponIndex(owned, 1, -1)).toBe(0);
  });

  it("текущего оружия нет в списке (не подобрано): вперёд — первое, назад — последнее", () => {
    expect(nextWeaponIndex(owned, -1, 1)).toBe(0);
    expect(nextWeaponIndex(owned, -1, -1)).toBe(2);
  });

  it("один предмет: всегда он", () => {
    expect(nextWeaponIndex(["bow"], 0, 1)).toBe(0);
    expect(nextWeaponIndex(["bow"], 0, -1)).toBe(0);
    expect(nextWeaponIndex(["bow"], -1, 1)).toBe(0);
  });
});

describe("владение активным оружием", () => {
  it("лук и кулаки не требуют предмета", () => {
    const inv = createInventory(2);
    expect(ensureHeldWeapon({ weapon: "bow" }, inv)).toBeNull();
    expect(ensureHeldWeapon({ weapon: "fists" }, inv)).toBeNull();
    expect(ensureHeldWeapon(null, inv)).toBeNull();
  });

  it("только потеря последней копии переводит на кулаки, не стирая улучшение", () => {
    const inv = createInventory(3);
    const player = {
      weapon: "bat",
      weaponUpgrades: { bat: true },
      wear: { bat: 42 },
    };
    addItem(inv, "bat", 2);
    removeItem(inv, "bat", 1);
    expect(ensureHeldWeapon(player, inv)).toBeNull();
    expect(player.weapon).toBe("bat");
    removeItem(inv, "bat", 1);
    expect(ensureHeldWeapon(player, inv)).toBe("bat");
    expect(player).toMatchObject({
      weapon: "fists",
      weaponUpgrades: { bat: true },
      wear: { bat: 42 },
    });
  });

  it("расход последнего камня, Молотова или удаление пистолета тоже безопасны", () => {
    for (const id of ["stone", "molotov", "pistol"]) {
      const inv = createInventory(2);
      const player = { weapon: id };
      addItem(inv, id, 1);
      expect(ensureHeldWeapon(player, inv)).toBeNull();
      removeItem(inv, id, 1);
      expect(ensureHeldWeapon(player, inv)).toBe(id);
      expect(player.weapon).toBe("fists");
    }
  });
});
