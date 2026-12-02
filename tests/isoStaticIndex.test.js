import { describe, expect, it } from "vitest";
import { createCity } from "../src/iso/world/cityGen.js";
import {
  queryBuildings,
  queryObjects,
  queryTrees,
} from "../src/iso/world/staticIndex.js";

const CH = 8;
const bounds = (ax, ay) => ({ x0: ax, y0: ay, x1: ax + CH, y1: ay + CH });

function scanBuildings(city, ax, ay) {
  return city.buildings.filter(
    (b) =>
      !(
        b.x + b.w + 4 < ax ||
        b.y + b.h + 4 < ay ||
        b.x - 1 > ax + CH ||
        b.y - 1 > ay + CH
      ),
  );
}

function scanTrees(city, ax, ay) {
  return city.trees.filter(
    (t) => !(t.x < ax || t.x >= ax + CH || t.y < ay || t.y >= ay + CH),
  );
}

describe("пространственный индекс статических объектов", () => {
  it("совпадает с полным сканом createCity для каждого чанка", () => {
    const city = createCity(11, 4);
    const last = Math.ceil(city.SIZE / CH) + 1;
    for (let cy = -2; cy <= last; cy++)
      for (let cx = -2; cx <= last; cx++) {
        const ax = cx * CH;
        const ay = cy * CH;
        expect(
          queryBuildings(city, bounds(ax, ay), { min: 4, max: 1 }),
          `здания чанка ${cx},${cy}`,
        ).toEqual(scanBuildings(city, ax, ay));
        expect(
          queryTrees(city, bounds(ax, ay)),
          `деревья чанка ${cx},${cy}`,
        ).toEqual(scanTrees(city, ax, ay));
      }
  });

  it("точечные коллекции совпадают с полным сканом видимой области", () => {
    const city = createCity(11, 4);
    const view = { x0: 20, y0: 30, x1: 100, y1: 110 };
    for (const type of ["lamps", "containers", "bushes", "benches"]) {
      const expected = city[type].filter(
        (object) =>
          object.x >= view.x0 &&
          object.x <= view.x1 &&
          object.y >= view.y0 &&
          object.y <= view.y1,
      );
      expect(queryObjects(city, type, view), type).toEqual(expected);
    }
  });

  it("не дублирует объекты на границах ячеек и сохраняет порядок", () => {
    const buildings = [
      { x: 15, y: 15, w: 2, h: 2 },
      { x: 16, y: 16, w: 16, h: 16 },
      { x: 31, y: 31, w: 2, h: 2 },
    ];
    const trees = [
      { x: 16, y: 16 },
      { x: 16, y: 15.5 },
      { x: 32, y: 16 },
    ];
    const city = { buildings, trees };
    const foundBuildings = queryBuildings(city, {
      x0: 0,
      y0: 0,
      x1: 40,
      y1: 40,
    });
    const foundTrees = queryTrees(city, { x0: 0, y0: 0, x1: 32, y1: 32 });
    expect(foundBuildings).toEqual(buildings);
    expect(new Set(foundBuildings).size).toBe(buildings.length);
    expect(foundTrees).toEqual(trees.slice(0, 2));
    expect(new Set(foundTrees).size).toBe(2);
  });

  it("сохраняет включительные границы зданий и полуоткрытые границы деревьев", () => {
    const city = {
      buildings: [
        { id: "max-edge", x: -6, y: 0, w: 2, h: 1 },
        { id: "max-out", x: -6.001, y: 0, w: 2, h: 1 },
        { id: "min-edge", x: 9, y: 0, w: 1, h: 1 },
        { id: "min-out", x: 9.001, y: 0, w: 1, h: 1 },
      ],
      trees: [
        { id: "start", x: 0, y: 0 },
        { id: "end", x: CH, y: 0 },
      ],
    };
    expect(
      queryBuildings(city, bounds(0, 0), { min: 4, max: 1 }).map((b) => b.id),
    ).toEqual(["max-edge", "min-edge"]);
    expect(queryTrees(city, bounds(0, 0)).map((tree) => tree.id)).toEqual([
      "start",
    ]);
  });
});
