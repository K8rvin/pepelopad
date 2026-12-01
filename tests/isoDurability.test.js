import { describe, expect, it } from "vitest";
import {
  createCombat,
  meleeAttack,
  fireGun,
} from "../src/iso/systems/combat.js";
import { spawnZombie } from "../src/iso/systems/actors.js";
import { WEAPONS } from "../src/iso/data/weapons.js";
import { createInventory, addItem } from "../src/iso/systems/inventory.js";

function city() {
  return {
    zombies: [],
    buildings: [],
    buildingGrid: new Map(),
    solidGrid: new Map(),
    SIZE: 100,
    trainingTargets: [],
  };
}

describe("прочность оружия (этап 102)", () => {
  it("ближний удар изнашивает оружие на 1", () => {
    const c = city();
    spawnZombie(c, 51, 50, "walker");
    const C = createCombat();
    const p = { x: 50, y: 50, floor: 0, wear: { bat: 100 } };
    meleeAttack(C, p, { x: 52, y: 50 }, c, WEAPONS.bat);
    expect(p.wear.bat).toBe(99);
  });

  it("сломанное ближнее оружие бьёт вполовину", () => {
    const c = city();
    const z = spawnZombie(c, 51, 50, "walker");
    const C = createCombat();
    const p = { x: 50, y: 50, floor: 0, wear: { bat: 0 } };
    meleeAttack(C, p, { x: 52, y: 50 }, c, WEAPONS.bat);
    // 26 / 2 = 13 урона вместо 26
    expect(z.hp).toBe(70 - 13);
  });

  it("выстрел изнашивает пистолет; сломанный бьёт вполовину", () => {
    const c = city();
    const z = spawnZombie(c, 55, 50, "walker");
    const C = createCombat();
    const inv = createInventory(4);
    addItem(inv, "ammo", 2);
    const p = { x: 50, y: 50, floor: 0, wear: { pistol: 1 } };
    fireGun(C, p, { x: 60, y: 50 }, inv, c, WEAPONS.pistol);
    expect(p.wear.pistol).toBe(0);
    expect(z.hp).toBe(70 - 45); // ещё исправен (wear был 1)
    const z2 = spawnZombie(c, 55, 52, "walker");
    C.gunCd = 0;
    fireGun(C, p, { x: 60, y: 52 }, inv, c, WEAPONS.pistol);
    expect(z2.hp).toBe(70 - 23); // сломан: 45 / 2 = 22.5 → 23
  });

  it("кулаки не изнашиваются (нет предмета)", () => {
    const c = city();
    spawnZombie(c, 51, 50, "walker");
    const C = createCombat();
    const p = { x: 50, y: 50, floor: 0, wear: { bat: 100 } };
    meleeAttack(C, p, { x: 52, y: 50 }, c, {
      id: "fists",
      dmg: 7,
      range: 1.2,
      cd: 0.5,
      noise: 2,
      knock: 0.15,
    });
    expect(p.wear.bat).toBe(100);
    expect(p.wear.fists).toBeUndefined();
  });
});
