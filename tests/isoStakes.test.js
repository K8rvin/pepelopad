import { describe, it, expect } from "vitest";
import {
  createSurvival,
  updateSurvival,
  nightInflux,
  useConsumable,
} from "../src/iso/systems/survival.js";
import { createCombat } from "../src/iso/systems/combat.js";
import {
  createInventory,
  addItem,
  countItem,
} from "../src/iso/systems/inventory.js";
import { repairCar } from "../src/iso/systems/vehicles.js";

const city = { zombies: [], buildings: [], SIZE: 100, solidGrid: new Map() };

describe("ставки выживания", () => {
  it("голод на нуле точит HP (истощение)", () => {
    const S = createSurvival();
    S.tod = 12;
    S.hunger = 0;
    const C = createCombat();
    const p = { infected: false };
    updateSurvival(S, C, p, city, createInventory(4), 1);
    expect(C.playerHp).toBeLessThan(100);
  });
  it("инфекция точит HP, бинт замедляет, антибиотики лечат (этап 100)", () => {
    const S = createSurvival();
    S.tod = 12;
    S.hunger = 100;
    const C = createCombat();
    const p = { infected: true, infectionStage: 1, infectionT: 0 };
    updateSurvival(S, C, p, city, createInventory(4), 1);
    expect(C.playerHp).toBeLessThan(100);
    const inv = createInventory(4);
    const remove = (i, n) => {
      const s = inv.slots.find((s) => s && s.id === i);
      if (s) s.n -= n;
      return true;
    };
    addItem(inv, "meds", 1);
    const msg = useConsumable(S, C, inv, "meds", remove, p);
    expect(p.infected).toBe(true); // бинт не лечит, только замедляет
    expect(p.infectionStage).toBe(1);
    expect(msg).toContain("замедлена");
    addItem(inv, "antibiotics", 1);
    const msg2 = useConsumable(S, C, inv, "antibiotics", remove, p);
    expect(p.infected).toBe(false);
    expect(msg2).toContain("вылечена");
  });

  it("инфекция прогрессирует в продвинутую стадию со временем", () => {
    const S = createSurvival();
    S.tod = 12;
    S.hunger = 100;
    const C = createCombat();
    const p = { infected: true, infectionStage: 1, infectionT: 0 };
    updateSurvival(S, C, p, city, createInventory(4), 50);
    expect(p.infectionStage).toBe(2);
  });
  it("сытость без инфекции не точит HP днём", () => {
    const S = createSurvival();
    S.tod = 12;
    S.hunger = 100;
    const C = createCombat();
    C.playerHp = 50;
    updateSurvival(S, C, { infected: false }, city, createInventory(4), 1);
    expect(C.playerHp).toBeGreaterThanOrEqual(50); // регенерация, не урон
  });
});

describe("ремонт машины", () => {
  it("деталь чинит остов (+40 ресурса)", () => {
    const car = { hp: 0, wreck: true };
    const inv = createInventory(4);
    addItem(inv, "part", 1);
    const ok = repairCar(
      car,
      (id) => countItem(inv, id),
      (id, n) => {
        const s = inv.slots.find((s) => s && s.id === id);
        if (s) s.n -= n;
      },
    );
    expect(ok).toBe(1);
    expect(car.hp).toBe(40);
    expect(car.wreck).toBe(false);
  });
  it("без детали не чинит", () => {
    const car = { hp: 10, wreck: false };
    const inv = createInventory(4);
    const ok = repairCar(
      car,
      (id) => countItem(inv, id),
      () => {},
    );
    expect(ok).toBe(0);
    expect(car.hp).toBe(10);
  });
});

describe("ночные угрозы не пропускаются (этап 97)", () => {
  const nightCity = () => ({
    zombies: [],
    buildings: [],
    SIZE: 100,
    solidGrid: new Map(),
  });
  const player = { x: 50, y: 50, infected: false };

  it("nightInflux спавнит группу и отмечает день; до 5-го дня без Матки", () => {
    const c = nightCity();
    const S = createSurvival();
    S.day = 2;
    nightInflux(S, c, player);
    expect(S.lastSiegeDay).toBe(2);
    expect(c.zombies.length).toBeGreaterThan(0);
    expect(S.pendingBoss).toBeNull();
    expect(S.bossDone).toBe(false);
  });

  it("на 5-й день nightInflux ставит Матку (pendingBoss + bossDone)", () => {
    const c = nightCity();
    const S = createSurvival();
    S.day = 5;
    nightInflux(S, c, player);
    expect(S.bossDone).toBe(true);
    expect(S.pendingBoss).toBeTruthy();
  });

  it("окно 21:00 срабатывает один раз за день (защита от двойного притока)", () => {
    const c = nightCity();
    const S = createSurvival();
    S.day = 2;
    S.tod = 21.05;
    const C = createCombat();
    updateSurvival(S, C, player, c, createInventory(4), 0);
    const first = c.zombies.length;
    expect(first).toBeGreaterThan(0);
    updateSurvival(S, C, player, c, createInventory(4), 0);
    expect(c.zombies.length).toBe(first);
  });
});
