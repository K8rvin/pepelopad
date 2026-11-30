// Пространственный индекс твёрдых тел и коллизии (этап 94: вынесено из
// cityGen.js). Владелец данных — city.solidGrid; здания в сетку не входят
// (их стены проверяет solidInteriorAt). Габариты машин и AABB по курсу — здесь.
import { distToSeg, solidInteriorAt } from "./interiors.js";
import {
  BASE_FOOTPRINTS,
  CAMP_FOOTPRINTS,
  CONTAINER_FOOTPRINTS,
  STORY_FOOTPRINTS,
  TENT_FOOTPRINT,
  VEGETATION_FOOTPRINTS,
} from "../data/propPhysics.js";

// пространственный индекс твёрдых тел (коллизии за O(1))
export const SOLID_CELL = 16;

// габариты машины: длина вдоль курса, ширина поперёк
export const CAR_LEN = 4.4,
  CAR_WID = 1.8;

// AABB по курсу (квантование до доминирующей оси; турнтейбл-рендер плавный)
export function carDims(car) {
  const h = car.heading ?? (car.axis === "x" ? 0 : Math.PI / 2);
  return Math.abs(Math.cos(h)) >= Math.abs(Math.sin(h))
    ? { w: CAR_LEN, h: CAR_WID }
    : { w: CAR_WID, h: CAR_LEN };
}

export function carCenter(car) {
  const { w, h } = carDims(car);
  return { x: car.x + w / 2, y: car.y + h / 2 };
}

function addSolid(city, x, y, w, h, kind, ref = null, points = null) {
  const body = { x, y, w, h, kind, ref, points };
  const cells = [];
  const x0 = Math.floor(x / SOLID_CELL),
    x1 = Math.floor((x + w) / SOLID_CELL);
  const y0 = Math.floor(y / SOLID_CELL),
    y1 = Math.floor((y + h) / SOLID_CELL);
  for (let cy = y0; cy <= y1; cy++)
    for (let cx = x0; cx <= x1; cx++) {
      const k = cx + "," + cy;
      if (!city.solidGrid.has(k)) city.solidGrid.set(k, []);
      city.solidGrid.get(k).push(body);
      cells.push(k);
    }
  if (kind === "car" && ref) ref._solidCells = cells;
  return cells;
}

export function syncCarSolid(city, car) {
  for (const key of car._solidCells || []) {
    const cell = city.solidGrid.get(key);
    if (!cell) continue;
    const rest = cell.filter((solid) => solid.ref !== car);
    if (rest.length) city.solidGrid.set(key, rest);
    else city.solidGrid.delete(key);
  }
  const { w, h } = carDims(car);
  addSolid(city, car.x, car.y, w, h, "car", car);
}

function addFootprint(city, object, footprint, kind) {
  if (!footprint) return;
  if (Array.isArray(footprint[0])) {
    const points = footprint.map(([x, y]) => [object.x + x, object.y + y]);
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]);
    addSolid(
      city,
      Math.min(...xs),
      Math.min(...ys),
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys),
      kind,
      object,
      points,
    );
  } else {
    const [dx, dy, w, h] = footprint;
    addSolid(city, object.x + dx, object.y + dy, w, h, kind, object);
  }
}

function pointInPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i],
      [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

function polygonHit(x, y, r, points) {
  if (pointInPolygon(x, y, points)) return true;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    if (distToSeg(x, y, a[0], a[1], b[0], b[1]) < r) return true;
  }
  return false;
}
export function buildSolidIndex(city) {
  city.solidGrid = new Map();
  // здания НЕ в сетке: их стены проверяет solidInteriorAt (фасад с дверью + перегородки)
  for (const c of city.cars) {
    const { w, h } = carDims(c);
    addSolid(city, c.x, c.y, w, h, "car", c);
  }
  for (const t of city.trees)
    addSolid(city, t.x - 0.4, t.y - 0.4, 0.8, 0.8, "tree", t);
  for (const l of city.lamps)
    if (!l.dead)
      addSolid(city, l.x - 0.275, l.y - 0.275, 0.55, 0.55, "lamp", l);
  for (const f of city.fences)
    if (!f.dead)
      addSolid(
        city,
        f.x0,
        f.y0 - (f.axis === "x" ? 0.05 : 0),
        f.axis === "x" ? f.x1 - f.x0 : 0.1,
        f.axis === "x" ? 0.1 : f.y1 - f.y0,
        "fence",
        f,
      );
  for (const p of city.bushes)
    if (!p.dead) addFootprint(city, p, VEGETATION_FOOTPRINTS.bush, "bush");
  for (const p of city.stumps)
    if (!p.dead) addFootprint(city, p, VEGETATION_FOOTPRINTS.stump, "stump");
  for (const p of city.branches)
    if (!p.dead) addFootprint(city, p, VEGETATION_FOOTPRINTS.branch, "branch");
  // мелкие сбиваемые машиной объекты
  for (const station of city.gasStations || []) {
    for (const pump of station.pumps)
      addSolid(city, pump.x - 0.35, pump.y - 0.3, 0.7, 0.6, "fuelPump", pump);
    for (const [x, y] of [
      [station.x, station.y],
      [station.x + station.w, station.y],
      [station.x, station.y + station.h],
      [station.x + station.w, station.y + station.h],
    ])
      addSolid(city, x - 0.15, y - 0.15, 0.3, 0.3, "canopyPillar", station);
  }
  for (const p of city.containers)
    if (!p.dead)
      addFootprint(
        city,
        p,
        CONTAINER_FOOTPRINTS[p.kind] || CONTAINER_FOOTPRINTS.dumpster,
        "prop",
      );
  for (const p of city.barrels)
    if (!p.dead) addSolid(city, p.x - 0.3, p.y - 0.3, 0.6, 0.6, "prop", p);
  for (const p of city.benches)
    if (!p.dead) addSolid(city, p.x - 0.8, p.y - 0.3, 1.6, 0.6, "prop", p);
  for (const p of city.tires)
    if (!p.dead) addSolid(city, p.x - 0.4, p.y - 0.3, 0.8, 0.6, "prop", p);
  for (const stop of city.busStops || [])
    addSolid(city, stop.x - 1.3, stop.y - 0.5, 2.6, 1, "busStop", stop);
  for (const box of city.mailboxes || [])
    if (!box.dead)
      addSolid(city, box.x - 0.25, box.y - 0.25, 0.5, 0.5, "prop", box);
  for (const cart of city.shoppingCarts || [])
    if (!cart.dead)
      addSolid(city, cart.x - 0.35, cart.y - 0.3, 0.7, 0.6, "prop", cart);
  for (const sign of city.roadSigns || [])
    if (!sign.dead)
      addSolid(city, sign.x - 0.15, sign.y - 0.15, 0.3, 0.3, "prop", sign);
  for (const cabinet of city.electricCabinets || [])
    if (!cabinet.dead)
      addSolid(
        city,
        cabinet.x - 0.4,
        cabinet.y - 0.3,
        0.8,
        0.6,
        "prop",
        cabinet,
      );
  for (const barrier of city.barriers || [])
    addSolid(
      city,
      barrier.x - 0.8,
      barrier.y - 0.3,
      1.6,
      0.6,
      "barrier",
      barrier,
    );
  for (const pile of city.trashPiles || [])
    if (!pile.dead)
      addSolid(city, pile.x - 0.35, pile.y - 0.25, 0.7, 0.5, "prop", pile);
  for (const board of city.billboards || [])
    addSolid(city, board.x - 1.2, board.y - 0.35, 2.4, 0.7, "billboard", board);
  for (const camp of city.camps || []) {
    for (const [ox, oy] of [
      [-3.2, -2.2],
      [2.6, -3],
    ])
      addFootprint(
        city,
        { x: camp.x + ox, y: camp.y + oy, campId: camp.id },
        TENT_FOOTPRINT,
        "tent",
      );
    for (const [ox, oy] of [
      [-2.2, 2],
      [3, 1.6],
    ])
      addFootprint(
        city,
        { x: camp.x + ox, y: camp.y + oy, campId: camp.id },
        CAMP_FOOTPRINTS.crate,
        "campCrate",
      );
    addFootprint(city, camp, CAMP_FOOTPRINTS.fire, "campFire");
  }
  for (const object of city.storyObjects || []) {
    if (object.action === "toggleGenerator") continue;
    addFootprint(
      city,
      object,
      STORY_FOOTPRINTS[object.kind],
      `story:${object.kind}`,
    );
  }
  const base = city.base;
  if (base?.founded) {
    if (base.buildingId !== undefined && base.buildingId !== null) {
      const building = city.buildings.find((b) => b.id === base.buildingId);
      const gardens = base.structures.filter((id) => id === "garden").length;
      if (building)
        for (let i = 0; i < gardens; i++)
          addFootprint(
            city,
            {
              x: building.x + building.doorU + 1.8 + i * 1.4,
              y: building.y + building.h + 1.3,
            },
            BASE_FOOTPRINTS.garden,
            "garden",
          );
    } else {
      addFootprint(city, base, BASE_FOOTPRINTS.flag, "flag");
      const barricades = base.structures.filter(
        (id) => id === "barricade",
      ).length;
      for (let i = 0; i < barricades * 3; i++) {
        const angle = (i / (barricades * 3)) * Math.PI * 2;
        addFootprint(
          city,
          { x: base.x + Math.cos(angle) * 5, y: base.y + Math.sin(angle) * 5 },
          STORY_FOOTPRINTS.barricade,
          "baseBarricade",
        );
      }
      const housing = base.structures.filter((id) => id === "housing").length;
      for (let i = 0; i < housing; i++)
        addFootprint(
          city,
          { x: base.x - 3 + i * 3, y: base.y - 3 },
          TENT_FOOTPRINT,
          "tent",
        );
      const gardens = base.structures.filter((id) => id === "garden").length;
      for (let i = 0; i < gardens; i++)
        addFootprint(
          city,
          { x: base.x + 3, y: base.y - 2 + i * 2 },
          BASE_FOOTPRINTS.garden,
          "garden",
        );
      if (base.structures.includes("storage"))
        addFootprint(
          city,
          { x: base.x + 2, y: base.y + 2 },
          STORY_FOOTPRINTS.cache,
          "baseStorage",
        );
    }
  }
  const gate = city.siegeGate;
  if (gate?.active && gate.hp > 0)
    addSolid(city, gate.x, gate.y, gate.w, gate.h, "gate", gate);
}

// первое твёрдое тело в точке (для сноса машиной нужен kind/ref)
export function solidHitAt(
  city,
  x,
  y,
  r,
  excludeRef = null,
  level = 0,
  throughBroken = false,
) {
  if (solidInteriorAt(city, x, y, r, level, throughBroken))
    return { kind: "wall" };
  const x0 = Math.floor((x - r) / SOLID_CELL),
    x1 = Math.floor((x + r) / SOLID_CELL);
  const y0 = Math.floor((y - r) / SOLID_CELL),
    y1 = Math.floor((y + r) / SOLID_CELL);
  for (let cy = y0; cy <= y1; cy++)
    for (let cx = x0; cx <= x1; cx++) {
      const cell = city.solidGrid.get(cx + "," + cy);
      if (!cell) continue;
      for (const s of cell) {
        if (excludeRef && s.ref === excludeRef) continue;
        if (s.ref?.visible === false) continue;
        if (s.points) {
          if (polygonHit(x, y, r, s.points)) return s;
        } else if (s.kind === "tree") {
          if (Math.hypot(x - (s.x + 0.4), y - (s.y + 0.4)) < 0.5 + r) return s;
        } else if (
          x > s.x - r &&
          x < s.x + s.w + r &&
          y > s.y - r &&
          y < s.y + s.h + r
        )
          return s;
      }
    }
  return null;
}

export function solidRectAt(
  city,
  x,
  y,
  r,
  excludeRef = null,
  level = 0,
  throughBroken = false,
) {
  return !!solidHitAt(city, x, y, r, excludeRef, level, throughBroken);
}
