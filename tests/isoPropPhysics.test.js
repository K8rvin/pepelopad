import { describe, expect, it } from "vitest";
import {
  createCity,
  buildSolidIndex,
  solidHitAt,
} from "../src/iso/world/cityGen.js";
import { createCamps } from "../src/iso/systems/camps.js";
import { createBase } from "../src/iso/systems/base.js";
import { createInteractions } from "../src/iso/systems/interactions.js";
import { moveActor } from "../src/iso/systems/actors.js";
import { getInterior } from "../src/iso/world/interiors.js";
import { actorDepth, carDepth } from "../src/iso/render/renderer.js";
import {
  CONTAINER_FOOTPRINTS,
  STORY_FOOTPRINTS,
} from "../src/iso/data/propPhysics.js";

function fixture() {
  const city = createCity(11, 9);
  const camps = createCamps(city);
  const base = createBase();
  city.camps = camps;
  city.base = base;
  city.storyObjects = createInteractions(city).objects;
  buildSolidIndex(city);
  return { city, camps, base };
}

function solids(city) {
  return [...new Set([...city.solidGrid.values()].flatMap((cell) => cell))];
}

describe("физические контуры объектов", () => {
  it("палатки лагеря блокируют полотно, но не создают стену на растяжках", () => {
    const { city, camps } = fixture();
    const camp = camps.find((c) => c.id === "park");
    const tent = { x: camp.x - 3.2, y: camp.y - 2.2 };
    expect(solidHitAt(city, tent.x, tent.y - 1.4, 0.35)?.kind).toBe("tent");
    expect(solidHitAt(city, tent.x + 2.7, tent.y + 1.2, 0.35)).toBeNull();
    expect(solidHitAt(city, tent.x - 2.7, tent.y + 1.2, 0.35)).toBeNull();
  });

  it("мусорные контейнеры и деревянные ящики используют разные размеченные основания", () => {
    const { city } = fixture();
    const all = solids(city);
    for (const container of city.containers.filter((c) => !c.dead)) {
      const footprint =
        CONTAINER_FOOTPRINTS[container.kind] || CONTAINER_FOOTPRINTS.dumpster;
      const body = all.find((s) => s.ref === container && s.kind === "prop");
      expect(body, container.id || container.kind).toMatchObject({
        x: container.x + footprint[0],
        y: container.y + footprint[1],
        w: footprint[2],
        h: footprint[3],
      });
    }
  });

  it("машина уступает переднему актёру и не меняет его собственную глубину", () => {
    const car = { x: 18, y: 81.9, axis: "x" };
    const city = {};
    const behind = { x: 25.3, y: 70, r: 0.35 };
    const front = { x: 23, y: 82.5, r: 0.35 };
    expect(actorDepth(city, behind)).toBeLessThan(
      carDepth(city, car, [behind]),
    );
    expect(actorDepth(city, front)).toBeCloseTo(front.x + front.y + 0.01, 8);
    expect(carDepth(city, car, [front])).toBeLessThan(actorDepth(city, front));
  });

  it("контейнер и актёр используют собственные координаты без boost", () => {
    const city = {};
    const container = { x: 50, y: 40 };
    const behind = { x: 50.4, y: 39.2 };
    const front = { x: 50.4, y: 40.8 };
    expect(actorDepth(city, behind)).toBeLessThan(actorDepth(city, container));
    expect(actorDepth(city, front)).toBeGreaterThan(
      actorDepth(city, container),
    );
  });

  it("палатка перекрывает игрока сзади и не перекрывает спереди", () => {
    const { city, camps } = fixture();
    const camp = camps.find((c) => c.id === "motel");
    const tent = { x: camp.x - 3.2, y: camp.y - 2.2, r: 1 };
    const behind = { x: tent.x - 1.6, y: tent.y - 1.8, r: 0.35 };
    const front = { x: tent.x + 1.8, y: tent.y + 2, r: 0.35 };
    expect(actorDepth(city, tent)).toBeGreaterThan(actorDepth(city, behind));
    expect(actorDepth(city, front)).toBeGreaterThan(actorDepth(city, tent));
  });

  it("задняя палатка перекрывает Громова на его исходной позиции", () => {
    const { city, camps } = fixture();
    const camp = camps.find((c) => c.id === "motel");
    const tent = { x: camp.x + 2.6, y: camp.y - 3, r: 1 };
    const gromov = { x: camp.x, y: camp.y - 5, r: 0.35 };
    expect(actorDepth(city, tent)).toBeGreaterThan(actorDepth(city, gromov));
  });

  it("у каждого лагеря есть две палатки, два ящика и костёр", () => {
    const { city, camps } = fixture();
    const all = solids(city);
    for (const kind of ["tent", "campCrate"])
      expect(all.filter((s) => s.kind === kind)).toHaveLength(camps.length * 2);
    expect(all.filter((s) => s.kind === "campFire")).toHaveLength(camps.length);
  });

  it("объёмные сюжетные объекты твёрдые, документы и мелочи проходимы", () => {
    const { city } = fixture();
    const all = solids(city);
    for (const object of city.storyObjects) {
      const expected =
        !!STORY_FOOTPRINTS[object.kind] && object.action !== "toggleGenerator";
      const actual = all.some(
        (s) => s.ref === object && s.kind === `story:${object.kind}`,
      );
      expect(actual, object.id).toBe(expected);
    }
  });

  it("рация стоит по центру полки на высоте столешницы", () => {
    const { city } = fixture();
    const radio = city.storyObjects.find((o) => o.id === "gas_radio");
    const building = city.buildings.find((b) => b.id === radio.buildingId);
    const shelf = getInterior(city, building).furniture.find(
      (f) => f.kind === "shelf",
    );
    expect(radio.x).toBeCloseTo(building.x + shelf.x + shelf.w / 2, 8);
    expect(radio.y).toBeCloseTo(building.y + shelf.y + shelf.h / 2, 8);
    expect(radio.spriteHeight).toBeGreaterThanOrEqual(1.6);
    expect(radio.depthBias).toBeGreaterThan(0);
  });

  it("скрытый сюжетный объект не оставляет невидимой стены", () => {
    const { city } = fixture();
    const object = city.storyObjects.find(
      (o) => o.id === "gas_practice_target",
    );
    object.visible = true;
    expect(solidHitAt(city, object.x, object.y - 0.15, 0.35)?.ref).toBe(object);
    object.visible = false;
    expect(solidHitAt(city, object.x, object.y - 0.15, 0.35)?.ref).not.toBe(
      object,
    );
  });

  it("движение сохраняет скольжение вдоль края палатки", () => {
    const { city, camps } = fixture();
    const camp = camps.find((c) => c.id === "park");
    const actor = { x: camp.x - 6.25, y: camp.y - 1.95, r: 0.35 };
    const startX = actor.x;
    const startY = actor.y;
    moveActor(city, actor, 0.5, 0);
    expect(actor.x).toBe(startX);
    moveActor(city, actor, 0, 0.4);
    expect(actor.y).toBeGreaterThan(startY);
  });

  it("построенная грядка базы получает контур после перестройки", () => {
    const { city, base } = fixture();
    const building = city.buildings.find(
      (b) => !b.locationId && !b.poi && b.floors === 1,
    );
    base.founded = true;
    base.buildingId = building.id;
    base.structures = ["garden"];
    buildSolidIndex(city);
    const x = building.x + building.doorU + 1.8;
    const y = building.y + building.h + 1.3;
    expect(
      solids(city).some(
        (s) => s.kind === "garden" && s.x === x - 0.55 && s.y === y - 0.45,
      ),
    ).toBe(true);
  });
});
