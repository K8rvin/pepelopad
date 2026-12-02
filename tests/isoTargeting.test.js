import { describe, expect, it } from "vitest";
import {
  lookVectorFrom,
  collectInteractionTarget,
} from "../src/iso/systems/interactions.js";

// стаб ctx: мир без зданий/машин, курсор неактивен, взгляд вправо
function ctx(over = {}) {
  const base = {
    player: { x: 50, y: 50, dir: "right" },
    cam: { x: 50, y: 50 },
    W: 1280,
    H: 720,
    zoom: 2,
    mouse: { x: 0, y: 0, active: false },
    city: { cars: [], buildings: [] },
    loot: { opened: new Map() },
    mods: { lootBonus: 0 },
    veh: { inCar: null },
    npcs: [],
    survivors: [],
    camps: [],
    interactions: { objects: [], nearest: null },
    frameState: { insideB: null, windowNear: null, interaction: null },
    campaign: { context: () => ({}) },
  };
  return { ...base, ...over };
}

describe("lookVectorFrom", () => {
  it("без курсора — единичный вектор по направлению персонажа", () => {
    const v = lookVectorFrom(ctx());
    expect(v.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(v.y).toBeCloseTo(-Math.SQRT1_2, 6);
    const down = lookVectorFrom(ctx({ player: { x: 50, y: 50, dir: "down" } }));
    expect(down.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(down.y).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it("с активным курсором — вектор на точку прицела, нормированный", () => {
    // курсор правее центра экрана → взгляд вправо-вниз по экрану
    const c = ctx({ mouse: { x: 800, y: 360, active: true } });
    const v = lookVectorFrom(c);
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(1, 6);
    expect(v.x).toBeGreaterThan(0);
  });
});

describe("collectInteractionTarget: сбор кандидатов", () => {
  it("объект в 2.1 м попадает в цель, дальний — нет; nearest обновляется", () => {
    const near = {
      id: "radio1",
      x: 51,
      y: 50,
      action: "interact",
      kind: "radio",
    };
    const far = { id: "radio2", x: 60, y: 50, action: "interact" };
    const c = ctx({ interactions: { objects: [near, far], nearest: null } });
    const t = collectInteractionTarget(c, null);
    expect(t.kind).toBe("object");
    expect(t.value).toBe(near);
    expect(c.interactions.nearest).toBe(near);
  });

  it("скрытый NPC не кандидат, видимый рядом — кандидат", () => {
    const hidden = { id: "oleg", x: 51, y: 50, hidden: true };
    const visible = { id: "nina", x: 51.5, y: 50, hidden: false };
    const c = ctx({ npcs: [hidden, visible] });
    const t = collectInteractionTarget(c, null);
    expect(t.kind).toBe("npc");
    expect(t.value).toBe(visible);
  });

  it("обыск: пустой контейнер не кандидат, полный — кандидат", () => {
    const empty = { id: "dn0", x: 50.5, y: 50, fixedItems: [] };
    const full = { id: "dn1", x: 50.5, y: 50 };
    const c = ctx({
      loot: { opened: new Map([["dn1", [{ id: "can", n: 1 }]]]) },
    });
    expect(collectInteractionTarget(c, empty)).toBeNull();
    const t = collectInteractionTarget(c, full);
    expect(t.kind).toBe("loot");
    expect(t.key).toBe("loot:dn1");
  });

  it("машина: только вне машины; разбитая уступает исправной", () => {
    const wreck = {
      vid: 1,
      x: 50.5,
      y: 50,
      axis: "x",
      heading: 0,
      wreck: true,
    };
    const ok = { vid: 2, x: 51, y: 50, axis: "x", heading: 0, wreck: false };
    const c = ctx({ city: { cars: [wreck, ok] } });
    const t = collectInteractionTarget(c, null);
    expect(t.kind).toBe("car");
    expect(t.value).toBe(ok);
    const inCar = ctx({
      city: { cars: [wreck, ok] },
      veh: { inCar: ok },
    });
    expect(collectInteractionTarget(inCar, null)).toBeNull();
  });

  it("разбитое окно — кандидат, целое — нет", () => {
    const broken = { bid: 1, key: "S:4", x: 50.5, y: 50, broken: true };
    const c = ctx({ frameState: { insideB: null, windowNear: broken } });
    const t = collectInteractionTarget(c, null);
    expect(t.kind).toBe("window");
    expect(t.key).toBe("window:1:S:4");
    const intact = ctx({
      frameState: { insideB: null, windowNear: { ...broken, broken: false } },
    });
    expect(collectInteractionTarget(intact, null)).toBeNull();
  });

  it("точный курсор удерживает рацию, когда рядом движется NPC", () => {
    const radio = {
      id: "gas_radio",
      kind: "radio",
      x: 27.1,
      y: 101.45,
      action: "interact",
      spriteHeight: 1.65,
    };
    const oleg = { id: "oleg", x: 27.5, y: 101.95, hidden: false };
    const c = ctx({
      player: { x: 27.1, y: 101.55, dir: "right" },
      cam: { x: 27.1, y: 101.55 },
      zoom: 1,
      mouse: { x: 643.2, y: 305.6, active: true },
      npcs: [oleg],
      interactions: { objects: [radio], nearest: null },
    });
    for (const [x, y] of [
      [27.5, 101.95],
      [26.98, 101.54],
      [26.825, 101.4235],
    ]) {
      oleg.x = x;
      oleg.y = y;
      expect(collectInteractionTarget(c, null)?.key).toBe("object:gas_radio");
    }
  });

  it("гистерезис: прежняя цель удерживается при равных условиях", () => {
    const a = { id: "a", x: 51, y: 50, action: "interact" };
    const b = { id: "b", x: 51, y: 50, action: "interact" };
    const c = ctx({ interactions: { objects: [a, b], nearest: null } });
    const first = collectInteractionTarget(c, null);
    // искусственно ставим прежнюю цель b — при равных score она удержится
    c.frameState.interaction = { key: "object:b" };
    const second = collectInteractionTarget(c, null);
    expect(second.key).toBe("object:b");
    expect(first.key).toBe("object:a");
  });
});
