import { describe, expect, it } from "vitest";
import {
  createWeather,
  restWeather,
  serializeWeather,
  updateWeather,
  weatherModifiers,
} from "../src/iso/systems/weather.js";
import { createSurvival, useConsumable } from "../src/iso/systems/survival.js";
import { addItem, createInventory } from "../src/iso/systems/inventory.js";
import { createCombat } from "../src/iso/systems/combat.js";

function update(weather, dt, options = {}) {
  const survival = options.survival || createSurvival();
  const player = options.player || {};
  const combat = options.combat || createCombat();
  updateWeather(weather, survival, player, combat, dt, options);
  return combat;
}

describe("погода, холод и усталость", () => {
  it("одинаковые seed и время дают одинаковый дождь", () => {
    const a = createWeather(17);
    const b = createWeather(17);
    const survival = createSurvival();
    survival.day = 3;
    survival.tod = 14;
    update(a, 1, { survival });
    update(b, 1, { survival });
    expect(a.targetRain).toBe(b.targetRain);
    expect(a.rain).toBeCloseTo(b.rain);
  });

  it("укрытие и insulation уменьшают холод", () => {
    const base = createWeather(11);
    const cold = (options) => {
      const weather = createWeather(11);
      update(weather, 0, options);
      weather.rain = 1;
      weather.targetRain = 1;
      update(weather, 40, options);
      return weather.cold;
    };
    const night = createSurvival();
    night.tod = 0;
    const exposed = cold({ survival: night });
    const clothed = cold({ survival: night, insulation: 12 });
    const inside = cold({ survival: night, inside: true });
    expect(exposed).toBeGreaterThan(95);
    expect(clothed).toBeLessThan(exposed * 0.55);
    expect(inside).toBe(0);
  });

  it("усталость замедляет и снижает восстановление стамины", () => {
    const weather = createWeather(11, { fatigue: 90 });
    expect(weatherModifiers(weather).speedK).toBeCloseTo(0.91);
    expect(weatherModifiers(weather).staminaK).toBeCloseTo(0.68);
    expect(weatherModifiers(createWeather()).speedK).toBe(1);
  });

  it("сильный холод наносит урон и может быть смертельным", () => {
    const weather = createWeather(11, { cold: 100 });
    const combat = createCombat();
    update(weather, 1, { combat });
    expect(combat.playerHp).toBeLessThan(100);
    combat.playerHp = 0.05;
    weather.cold = 100;
    update(weather, 1, { combat });
    expect(combat.dead).toBe(true);
  });

  it("чтение отдыхает, сон полностью снимает усталость и холод", () => {
    const weather = createWeather(11, { fatigue: 80, cold: 50 });
    restWeather(weather, false, 10);
    expect(weather.fatigue).toBe(76.5);
    restWeather(weather, true);
    expect(weather.fatigue).toBe(0);
    expect(weather.cold).toBe(0);
  });

  it("сейв сохраняет только нормализованные значения", () => {
    const weather = createWeather(11, { rain: 0.7, fatigue: 45, cold: 20 });
    const restored = createWeather(99, serializeWeather(weather));
    expect(restored.rain).toBe(0.7);
    expect(restored.fatigue).toBe(45);
    expect(restored.cold).toBe(20);
  });
});

describe("вода и горячая еда", () => {
  it("вода восстанавливает стамину и снижает усталость", () => {
    const inv = createInventory(4);
    addItem(inv, "water", 1);
    const player = { stamina: 20 };
    const weather = createWeather(11, { fatigue: 60 });
    const survival = createSurvival();
    const combat = createCombat();
    const message = useConsumable(
      survival,
      combat,
      inv,
      "water",
      (id, n) => {
        const slot = inv.slots.find((s) => s?.id === id);
        if (!slot || slot.n < n) return false;
        slot.n -= n;
        return true;
      },
      player,
      null,
      weather,
    );
    expect(message).toContain("−20 усталости");
    expect(player.stamina).toBe(50);
    expect(weather.fatigue).toBe(40);
    expect(inv.slots[0].n).toBe(0);
  });

  it("горячая еда согревает и немного снимает усталость", () => {
    const inv = createInventory(2);
    addItem(inv, "meal", 1);
    const weather = createWeather(11, { fatigue: 50, cold: 60 });
    const survival = createSurvival();
    survival.hunger = 30;
    useConsumable(
      survival,
      createCombat(),
      inv,
      "meal",
      () => true,
      {},
      null,
      weather,
    );
    expect(survival.hunger).toBe(95);
    expect(weather.cold).toBe(35);
    expect(weather.fatigue).toBe(42);
  });
});
