import { describe, expect, it } from "vitest";
import { PROFESSIONS } from "../src/iso/data/professions.js";
import {
  applyProfessionMods,
  professionDef,
} from "../src/iso/systems/professions.js";
import { NEUTRAL_MODS } from "../src/iso/systems/skills.js";
import { ITEMS } from "../src/iso/data/items.js";

describe("профессии персонажа", () => {
  it("бродяга и неизвестная профессия не меняют модификаторы", () => {
    expect(applyProfessionMods(NEUTRAL_MODS, "drifter")).toEqual(NEUTRAL_MODS);
    expect(applyProfessionMods(NEUTRAL_MODS, "unknown")).toEqual(NEUTRAL_MODS);
    expect(professionDef("unknown").id).toBe("drifter");
  });

  it("медик усиливает лечение и HP ценой скорости", () => {
    const mods = applyProfessionMods(NEUTRAL_MODS, "medic");
    expect(mods.maxHp).toBe(110);
    expect(mods.healBonus).toBe(12);
    expect(mods.speedK).toBeCloseTo(0.98);
  });

  it("механик улучшает крафт, машину и ёмкость", () => {
    const mods = applyProfessionMods(NEUTRAL_MODS, "mechanic");
    expect(mods.craftBonus).toBeCloseTo(0.08);
    expect(mods.fuelK).toBeCloseTo(0.85);
    expect(mods.carrySlots).toBe(26);
  });

  it("разведчик быстрее и находит больше, но уязвимее", () => {
    const mods = applyProfessionMods(NEUTRAL_MODS, "scout");
    expect(mods.speedK).toBeCloseTo(1.05);
    expect(mods.lootBonus).toBeCloseTo(0.06);
    expect(mods.maxHp).toBe(90);
  });

  it("стартовые наборы содержат только существующие предметы", () => {
    for (const profession of PROFESSIONS)
      for (const [id, count] of profession.kit) {
        expect(ITEMS[id]).toBeTruthy();
        expect(count).toBeGreaterThan(0);
      }
  });
});
