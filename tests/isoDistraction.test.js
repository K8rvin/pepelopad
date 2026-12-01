import { describe, expect, it } from "vitest";
import {
  createCombat,
  updateCombat,
  throwStone,
} from "../src/iso/systems/combat.js";
import { spawnZombie } from "../src/iso/systems/actors.js";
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

describe("отвлекающий бросок (этап 103)", () => {
  it("бросок тратит камень и создаёт летящий снаряд без огня", () => {
    const c = city();
    const C = createCombat();
    const inv = createInventory(4);
    addItem(inv, "stone", 2);
    const ok = throwStone(C, player(), { x: 58, y: 50 }, inv, c);
    expect(ok).toBe(true);
    expect(countItem(inv, "stone")).toBe(1);
    expect(C.throwables.length).toBe(1);
    expect(C.throwables[0].id).toBe("stone");
    expect(C.fires.length).toBe(0);
  });

  it("приземление шумит и уводит зомби к точке броска, не к игроку", () => {
    const c = city();
    const z = spawnZombie(c, 58, 50, "walker");
    const C = createCombat();
    const inv = createInventory(4);
    addItem(inv, "stone", 1);
    throwStone(C, player(), { x: 58, y: 50 }, inv, c);
    updateCombat(C, c, player(), { x: 58, y: 50 }, 1, 0);
    expect(C.throwables.length).toBe(0);
    expect(C.fires.length).toBe(0); // без огня/урона
    expect(z.alertT).toBeGreaterThan(0);
    expect(z.tx).toBeCloseTo(58, 1);
    expect(z.dead).toBe(false);
  });

  it("без камней броска нет", () => {
    const c = city();
    const C = createCombat();
    const inv = createInventory(4);
    expect(throwStone(C, player(), { x: 58, y: 50 }, inv, c)).toBe(false);
    expect(C.throwables.length).toBe(0);
  });
});
