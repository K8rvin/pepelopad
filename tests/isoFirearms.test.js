import { describe, expect, it } from "vitest";
import { createCombat, fireGun } from "../src/iso/systems/combat.js";
import { spawnZombie } from "../src/iso/systems/actors.js";
import { WEAPONS } from "../src/iso/data/weapons.js";
import {
  createInventory,
  addItem,
  countItem,
} from "../src/iso/systems/inventory.js";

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
const player = () => ({ x: 50, y: 50, floor: 0 });

describe("огнестрел (этап 101)", () => {
  it("выстрел тратит патрон, наносит урон зомби на линии и даёт трассер", () => {
    const c = city();
    const z = spawnZombie(c, 55, 50, "walker");
    const C = createCombat();
    const inv = createInventory(4);
    addItem(inv, "ammo", 3);
    const fired = fireGun(
      C,
      player(),
      { x: 60, y: 50 },
      inv,
      c,
      WEAPONS.pistol,
    );
    expect(fired).toBe(true);
    expect(countItem(inv, "ammo")).toBe(2);
    expect(z.hp).toBeLessThan(70);
    expect(C.tracers.length).toBe(1);
    expect(C.gunCd).toBeGreaterThan(0);
  });

  it("без патронов выстрела нет (индикатор «нет боеприпасов»)", () => {
    const c = city();
    spawnZombie(c, 55, 50, "walker");
    const C = createCombat();
    const inv = createInventory(4);
    const fired = fireGun(
      C,
      player(),
      { x: 60, y: 50 },
      inv,
      c,
      WEAPONS.pistol,
    );
    expect(fired).toBe(false);
    expect(C.noArrowsT).toBeGreaterThan(0);
    expect(C.tracers.length).toBe(0);
  });

  it("кулдаун не даёт стрелять каждый кадр", () => {
    const c = city();
    spawnZombie(c, 55, 50, "walker");
    const C = createCombat();
    const inv = createInventory(4);
    addItem(inv, "ammo", 5);
    expect(fireGun(C, player(), { x: 60, y: 50 }, inv, c, WEAPONS.pistol)).toBe(
      true,
    );
    expect(fireGun(C, player(), { x: 60, y: 50 }, inv, c, WEAPONS.pistol)).toBe(
      false,
    );
    expect(countItem(inv, "ammo")).toBe(4);
  });

  it("громкий выстрел тревожит зомби в радиусе шума", () => {
    const c = city();
    const z = spawnZombie(c, 58, 52, "walker"); // вне линии огня, но в радиусе
    const C = createCombat();
    const inv = createInventory(4);
    addItem(inv, "ammo", 1);
    fireGun(C, player(), { x: 60, y: 50 }, inv, c, WEAPONS.pistol);
    expect(z.alertT).toBeGreaterThan(0);
  });

  it("убивает зомби с малого HP (урон 45)", () => {
    const c = city();
    const z = spawnZombie(c, 55, 50, "walker");
    z.hp = 40;
    const C = createCombat();
    const inv = createInventory(4);
    addItem(inv, "ammo", 1);
    fireGun(C, player(), { x: 60, y: 50 }, inv, c, WEAPONS.pistol);
    expect(z.dead).toBe(true);
    expect(C.kills).toBe(1);
  });
});
