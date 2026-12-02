import { describe, expect, it } from "vitest";
import { createCity } from "../src/iso/world/cityGen.js";
import {
  buildBuildingGrid,
  solidInteriorAt,
} from "../src/iso/world/interiors.js";
import { suburbInterior } from "../src/iso/world/suburbInterior.js";

const DIMENSIONS = [
  [8, 11],
  [9, 8],
  [11, 9],
  [13, 8],
  [8, 8],
  [10, 10],
  [15, 12],
];

function house(id, w = 11, h = 9) {
  return {
    id,
    x: 0,
    y: 0,
    w,
    h,
    floors: 1,
    style: "house",
    doorU: Math.round(w / 2),
  };
}

function reachablePoints(b, it) {
  const city = { buildings: [b], brokenWindows: new Map(), buildingGrid: null };
  buildBuildingGrid(city);
  const step = 0.25;
  const maxX = Math.floor(b.w / step) - 2;
  const maxY = Math.floor(b.h / step) - 2;
  const start = [Math.round(it.doorU / step), Math.round((b.h - 0.75) / step)];
  const key = (x, y) => `${x},${y}`;
  const queue = [start];
  const visited = new Set([key(...start)]);
  for (let head = 0; head < queue.length; head++) {
    const [ix, iy] = queue[head];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const x = ix + dx;
      const y = iy + dy;
      const k = key(x, y);
      if (x < 2 || y < 2 || x > maxX || y > maxY || visited.has(k)) continue;
      if (solidInteriorAt(city, b.x + x * step, b.y + y * step, 0.35)) continue;
      visited.add(k);
      queue.push([x, y]);
    }
  }
  return { points: queue, step };
}

function checkHouse(b) {
  const it = suburbInterior(b);
  const { points, step } = reachablePoints(b, it);
  const label = `${b.id} ${b.w}x${b.h} ${it.archetype}`;
  expect(it.doorU, label).toBe(b.doorU);
  expect(
    it.rooms.some((room) => room.role === "kitchen"),
    label,
  ).toBe(true);
  expect(
    it.rooms.some((room) => room.role === "living"),
    label,
  ).toBe(true);

  const ids = new Set();
  for (const room of it.rooms) {
    const reachable = points.some(
      ([ix, iy]) =>
        ix * step > room.x1 &&
        ix * step < room.x2 &&
        iy * step > room.y1 &&
        iy * step < room.y2,
    );
    expect(reachable, `${label}: комната ${room.id}`).toBe(true);
    for (const door of room.doors)
      for (const item of it.furniture) {
        if (item.decorative) continue;
        const blocked =
          door.x > item.x - 0.5 &&
          door.x < item.x + item.w + 0.5 &&
          door.y > item.y - 0.5 &&
          door.y < item.y + item.h + 0.5;
        expect(blocked, `${label}: ${item.kind} в двери ${room.id}`).toBe(
          false,
        );
      }
  }
  for (const container of it.containers) {
    expect(ids.has(container.id), `${label}: ${container.id}`).toBe(false);
    ids.add(container.id);
    const reachable = points.some(
      ([ix, iy]) =>
        Math.hypot(ix * step - container.x, iy * step - container.y) <= 1.55,
    );
    expect(reachable, `${label}: контейнер ${container.id}`).toBe(true);
  }
}

describe("архетипы пригородных интерьеров", () => {
  it("seed выбирает пять разных планировок и тематических наборов мебели", () => {
    const interiors = Array.from({ length: 40 }, (_, id) =>
      suburbInterior(house(id)),
    );
    const byType = new Map(interiors.map((it) => [it.archetype, it]));
    expect([...byType.keys()].sort()).toEqual(
      ["abandoned", "compact", "family", "long", "shelter"].sort(),
    );
    const signatures = new Set(
      [...byType.values()].map((it) =>
        JSON.stringify({
          rooms: it.rooms.map((room) => [
            room.id,
            room.x1,
            room.y1,
            room.x2,
            room.y2,
            room.doors,
          ]),
          walls: it.walls,
          furniture: it.furniture.map((item) => item.kind),
        }),
      ),
    );
    expect(signatures.size).toBe(5);
    expect(
      byType.get("compact").rooms.some((room) => room.role === "hall"),
    ).toBe(true);
    expect(
      byType.get("long").rooms.some((room) => room.role === "utility"),
    ).toBe(true);
    expect(
      byType.get("family").rooms.some((room) => room.role === "master"),
    ).toBe(true);
    expect(
      byType
        .get("abandoned")
        .furniture.some((item) => item.kind === "decor_papers"),
    ).toBe(true);
    expect(
      byType.get("shelter").furniture.filter((item) => item.kind === "bed")
        .length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      byType.get("shelter").furniture.filter((item) => item.kind === "crate")
        .length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("маленькие размеры исключают небезопасно тесные архетипы", () => {
    const short = new Set(
      Array.from(
        { length: 40 },
        (_, id) => suburbInterior(house(id, 9, 8)).archetype,
      ),
    );
    const narrow = new Set(
      Array.from(
        { length: 40 },
        (_, id) => suburbInterior(house(id, 8, 11)).archetype,
      ),
    );
    expect(short.has("long")).toBe(false);
    expect(short.size).toBe(4);
    expect(narrow.has("family")).toBe(false);
    expect(narrow.size).toBe(4);
  });

  it("планировка и стабильные ID контейнеров детерминированы", () => {
    for (const [w, h] of DIMENSIONS)
      for (let id = 0; id < 20; id++) {
        const b = house(id, w, h);
        const a = suburbInterior(b);
        expect(a).toEqual(suburbInterior(b));
        expect(a.containers.map((container) => container.id)).toEqual(
          suburbInterior(b).containers.map((container) => container.id),
        );
      }
  });

  it("большая выборка createCity и размеров проходима с player r=0.35", () => {
    let checked = 0;
    for (const seed of [3, 11, 23, 47])
      for (const generated of createCity(seed, 4).buildings) {
        if (
          generated.locationId ||
          generated.poi ||
          (generated.style !== "house" && generated.style !== "brick")
        )
          continue;
        checkHouse({ ...generated, x: 0, y: 0 });
        checked++;
      }
    for (const [w, h] of DIMENSIONS)
      for (let id = 1000; id < 1040; id++) {
        checkHouse(house(id, w, h));
        checked++;
      }
    expect(checked).toBeGreaterThan(600);
  }, 20000);
});
