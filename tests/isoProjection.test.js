import { describe, expect, it } from "vitest";
import {
  screenToWorld,
  screenToGround,
  FLIGHT_H,
} from "../src/iso/systems/combat.js";
import { w2s } from "../src/iso/core/geo.js";
import { ZTYPES } from "../src/iso/data/zombies.js";

// прямая проекция рендера: мир → экран с камерой и зумом
function toScreen(p, camS, W, H, zoom, wz) {
  const s = w2s(p.x, p.y, wz);
  return {
    mx: (s.x - camS.x) * zoom + W / 2,
    my: (s.y - camS.y) * zoom + H / 2,
  };
}

const POINTS = [
  { x: 10, y: 20 },
  { x: 0, y: 0 },
  { x: 137.5, y: 42.25 },
  { x: -5, y: 80 },
];

describe("инверсия проекции: combat использует константы geo.js", () => {
  it("screenToWorld точно инвертирует проекцию на высоте полёта стрелы", () => {
    for (const zoom of [1, 2, 3]) {
      const camS = { x: 120, y: -40 },
        W = 1280,
        H = 720;
      for (const p of POINTS) {
        const { mx, my } = toScreen(p, camS, W, H, zoom, FLIGHT_H);
        const back = screenToWorld(mx, my, camS, W, H, zoom);
        expect(back.x).toBeCloseTo(p.x, 9);
        expect(back.y).toBeCloseTo(p.y, 9);
      }
    }
  });

  it("screenToGround точно инвертирует проекцию на земле", () => {
    for (const zoom of [1, 2, 3]) {
      const camS = { x: -300, y: 250 },
        W = 800,
        H = 600;
      for (const p of POINTS) {
        const { mx, my } = toScreen(p, camS, W, H, zoom, 0);
        const back = screenToGround(mx, my, camS, W, H, zoom);
        expect(back.x).toBeCloseTo(p.x, 9);
        expect(back.y).toBeCloseTo(p.y, 9);
      }
    }
  });

  it("fallback HP зомби равен walker.hp из данных (бывшие 70)", () => {
    expect(ZTYPES.walker.hp).toBe(70);
  });
});
