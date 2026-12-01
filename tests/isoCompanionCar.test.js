import { describe, expect, it } from "vitest";
import {
  updateSurvivors,
  healSurvivor,
  ridingSurvivor,
  activeCompanion,
} from "../src/iso/systems/survivors.js";
import { carCenter } from "../src/iso/world/cityGen.js";

function city() {
  return {
    zombies: [],
    buildings: [],
    buildingGrid: new Map(),
    solidGrid: new Map(),
    SIZE: 100,
  };
}
const car = () => ({ x: 50, y: 50, axis: "x", heading: 0, v: 0 });
const player = () => ({ x: 60, y: 60, floor: 0 });
const companion = (over = {}) => ({
  id: "nina",
  name: "Нина",
  x: 61,
  y: 60,
  floor: 0,
  hp: 60,
  maxHp: 60,
  state: "following",
  hidden: false,
  moving: false,
  ...over,
});

describe("спутник в машине (этап 104)", () => {
  it("следующий спутник автоматически садится в машину", () => {
    const s = companion();
    const events = updateSurvivors([s], city(), player(), [], 0.1, car());
    expect(s.state).toBe("riding");
    expect(s.hidden).toBe(true);
    expect(events.some((e) => e.type === "board")).toBe(true);
    expect(ridingSurvivor([s])).toBe(s);
  });

  it("пассажир едет в центре машины", () => {
    const s = companion({ state: "riding" });
    const c = car();
    updateSurvivors([s], city(), player(), [], 0.1, c);
    const cc = carCenter(c);
    expect(s.x).toBeCloseTo(cc.x, 5);
    expect(s.y).toBeCloseTo(cc.y, 5);
    expect(s.state).toBe("riding");
  });

  it("при высадке спутник выходит рядом и снова следует", () => {
    const s = companion({ state: "riding", hidden: true });
    const events = updateSurvivors([s], city(), player(), [], 0.1, null);
    expect(s.state).toBe("following");
    expect(s.hidden).toBe(false);
    expect(Math.hypot(s.x - 60, s.y - 60)).toBeLessThan(2);
    expect(events.some((e) => e.type === "alight")).toBe(true);
  });

  it("лечение восстанавливает HP спутника", () => {
    const s = companion({ hp: 20 });
    expect(healSurvivor(s, 30)).toBe(true);
    expect(s.hp).toBe(50);
    expect(healSurvivor(s, 30)).toBe(true);
    expect(s.hp).toBe(60); // не выше максимума
    expect(healSurvivor(s, 30)).toBe(false); // здоров
  });

  it("activeCompanion находит пассажира, следующего и ждущего рядом", () => {
    const rider = companion({ state: "riding" });
    expect(activeCompanion([rider], player())).toBe(rider);
    const follower = companion({ state: "following" });
    expect(activeCompanion([follower], player())).toBe(follower);
    const waiter = companion({ state: "waiting", x: 61, y: 60 });
    expect(activeCompanion([waiter], player())).toBe(waiter);
  });
});
