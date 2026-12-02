import { describe, it, expect, vi, afterEach } from "vitest";
import {
  worldToMap,
  mapToWorld,
  clampView,
  createMap,
} from "../src/iso/ui/map.js";

function fakeContext() {
  return new Proxy(
    {},
    {
      get: (target, key) => {
        if (key === "measureText")
          return (text) => ({ width: String(text).length * 7 });
        return target[key] || (() => {});
      },
      set: (target, key, value) => {
        target[key] = value;
        return true;
      },
    },
  );
}

class FakeElement {
  constructor(tagName = "div", ownerDocument = null) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.style = {};
    this.dataset = {};
    this.children = [];
    this.hidden = false;
    this.value = "";
    this.width = 800;
    this.height = 600;
    this.clientWidth = 800;
    this.clientHeight = 600;
    this.offsetWidth = 120;
    this.offsetHeight = 48;
    this.listeners = new Map();
    this.elements = new Map();
    this.context = this.tagName === "CANVAS" ? fakeContext() : null;
  }

  set innerHTML(html) {
    this.elements.clear();
    const idPattern = /<(\w+)[^>]*\bid="([^"]+)"[^>]*>/g;
    for (const match of html.matchAll(idPattern)) {
      const el = new FakeElement(match[1], this.ownerDocument);
      this.elements.set(match[2], el);
    }
  }

  querySelector(selector) {
    return this.elements.get(selector.slice(1)) || null;
  }

  getContext() {
    return this.context;
  }

  getBoundingClientRect() {
    return { left: 0, top: 0, width: 800, height: 600 };
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }

  setAttribute(name, value) {
    this[name] = value;
  }

  append(...children) {
    this.children.push(...children);
  }
}

function mapFixture() {
  const ownerDocument = {
    createElement: (tag) => new FakeElement(tag, ownerDocument),
  };
  const bigRoot = new FakeElement("div", ownerDocument);
  const minimapCanvas = new FakeElement("canvas", ownerDocument);
  const city = {
    SIZE: 160,
    nb: 2,
    buildings: [
      { id: 1, x: 14, y: 14, w: 20, h: 12, poi: "АЗС" },
      { id: 2, x: 90, y: 90, w: 18, h: 16 },
    ],
  };
  return {
    map: createMap({ minimapCanvas, bigRoot, city }),
    bigRoot,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("проекция карты", () => {
  const view = { cx: 100, cy: 200, scale: 2, w: 400, h: 300 };
  it("центр вида → центр экрана", () => {
    expect(worldToMap(100, 200, view)).toEqual({ x: 200, y: 150 });
  });
  it("worldToMap/mapToWorld — обратные", () => {
    const p = worldToMap(130, 240, view);
    const w = mapToWorld(p.x, p.y, view);
    expect(w.x).toBeCloseTo(130);
    expect(w.y).toBeCloseTo(240);
  });
  it("clampView: масштаб и центр в границах", () => {
    const v = clampView(
      { cx: -50, cy: 9999, scale: 100, w: 400, h: 300 },
      1458,
    );
    expect(v.cx).toBe(0);
    expect(v.cy).toBe(1458);
    expect(v.scale).toBe(0.3);
    const v2 = clampView(
      { cx: 10, cy: 10, scale: 0.0001, w: 400, h: 300 },
      1458,
    );
    expect(v2.scale).toBe(0.002);
  });
});

describe("состояние карты", () => {
  it("setMarker нормализует координаты и имя, getMarker возвращает копию", () => {
    vi.stubGlobal("addEventListener", vi.fn());
    const { map } = mapFixture();
    expect(map.getMarker()).toBeNull();
    map.setMarker({ x: -10, y: 999, name: "  Схрон  " });
    expect(map.getMarker()).toEqual({ x: 0, y: 160, name: "Схрон" });
    const copy = map.getMarker();
    copy.name = "Изменение снаружи";
    expect(map.getMarker().name).toBe("Схрон");
    map.setMarker({ x: 20, y: 30 });
    expect(map.getMarker().name).toBe("Моя метка");
    map.setMarker(null);
    expect(map.getMarker()).toBeNull();
  });

  it("исследование растёт при закрытой большой карте и восстанавливается", () => {
    vi.stubGlobal("addEventListener", vi.fn());
    vi.stubGlobal("innerWidth", 800);
    vi.stubGlobal("innerHeight", 600);
    const { map } = mapFixture();
    expect(map.isOpen()).toBe(false);
    map.update(0, { player: { x: 8, y: 8, face: 1, dir: "right" } });
    const initial = map.getState().explored.length;
    expect(initial).toBeGreaterThan(0);
    map.update(0, { player: { x: 104, y: 104, face: -1, dir: "left" } });
    const saved = map.getState();
    expect(saved.version).toBe(1);
    expect(saved.explored.length).toBeGreaterThan(initial);
    map.setMarker({ x: 40, y: 50, name: "Встреча" });
    saved.marker = map.getMarker();

    const restored = mapFixture().map;
    restored.restoreState(saved);
    expect(restored.getState()).toEqual(saved);
    saved.explored.length = 0;
    expect(restored.getState().explored.length).toBeGreaterThan(0);
    restored.restoreState({ marker: null, explored: [] });
    expect(restored.getState()).toEqual({
      version: 1,
      marker: null,
      explored: [],
    });
  });

  it("динамические слои принимают optional car и остальные сущности", () => {
    vi.stubGlobal("addEventListener", vi.fn());
    const { map } = mapFixture();
    expect(() =>
      map.update(0.2, {
        player: { x: 20, y: 20, face: 1, dir: "down" },
        car: { x: 24, y: 28, w: 3, h: 6 },
        companion: { x: 21, y: 22, name: "Аня" },
        base: { x: 30, y: 30, founded: true },
        camps: [],
        zombies: [{ x: 22, y: 22, alerted: true }],
        questTarget: { x: 14, y: 14, w: 20, h: 12 },
        sideQuestTarget: { x: 90, y: 90, w: 18, h: 16 },
      }),
    ).not.toThrow();
  });
});
