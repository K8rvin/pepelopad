import { describe, expect, it, beforeEach } from "vitest";
import {
  createCity,
  buildSolidIndex,
  solidRectAt,
  PITCH,
  POIS,
} from "../src/iso/world/cityGen.js";
import {
  actorDepth,
  actorInFrontOfBuilding,
  buildingDepth,
  exteriorDoorDepth,
  occludesPlayer,
} from "../src/iso/render/renderer.js";
import { tileAt } from "../src/iso/world/cityGen.js";
import { T_GRASS, T_SIDEWALK } from "../src/iso/render/tiles.js";
import {
  saveGame,
  loadGameData,
  applySave,
} from "../src/iso/persistence/save.js";
import { createSkills, gainXp } from "../src/iso/systems/skills.js";
import { createInventory } from "../src/iso/systems/inventory.js";
import { createLoot } from "../src/iso/systems/loot.js";
import { createSurvival } from "../src/iso/systems/survival.js";

function mockStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

describe("пригород: одноэтажная застройка без заборов", () => {
  const city = createCity(11, 9);

  it("все здания одноэтажные (двухэтажки — поздний этап)", () => {
    expect(city.buildings.length).toBeGreaterThan(50);
    for (const b of city.buildings) expect(b.floors).toBe(1);
  });

  it("заборов нет вообще: открытые газоны и школьный двор", () => {
    expect(city.fences).toEqual([]);
  });

  it("POI-кварталы на месте (квесты не ломаются)", () => {
    for (const key of Object.keys(POIS)) {
      const [bk, bl] = key.split(",").map(Number);
      const bx0 = bk * PITCH + 11,
        by0 = bl * PITCH + 11;
      const poi = city.buildings.find(
        (b) =>
          b.poi && b.x >= bx0 && b.x < bx0 + 62 && b.y >= by0 && b.y < by0 + 62,
      );
      if (POIS[key] === "park") continue; // парк без зданий
      expect(poi, `POI ${POIS[key]} в ${key}`).toBeTruthy();
    }
  });

  it("есть дома со стилем house и кирпичные; машины на подъездных дорожках", () => {
    expect(city.buildings.some((b) => b.style === "house")).toBe(true);
    expect(city.buildings.some((b) => b.style === "brick")).toBe(true);
    // машины внутри квартала (не на уличной сетке) — подъездные дорожки
    const inBlock = city.cars.filter((c) => {
      const rx = c.x % PITCH,
        ry = c.y % PITCH;
      return rx > 11 && rx < 73 && ry > 11 && ry < 73;
    });
    expect(inBlock.length).toBeGreaterThan(5);
  });

  it("деревья и кусты только на траве, не на дорогах и тротуарах", () => {
    for (const t of city.trees)
      expect(tileAt(city, t.x, t.y), `дерево ${t.x},${t.y}`).toBe(T_GRASS);
    expect(city.bushes.length).toBeGreaterThan(0);
    for (const b of city.bushes)
      expect(tileAt(city, b.x, b.y), `куст ${b.x},${b.y}`).toBe(T_GRASS);
    expect(city.stumps.length).toBeGreaterThan(0);
    for (const s of city.stumps)
      expect(tileAt(city, s.x, s.y), `пень ${s.x},${s.y}`).toBe(T_GRASS);
    expect(city.branches.length).toBeGreaterThan(0);
    for (const b of city.branches)
      expect(tileAt(city, b.x, b.y), `ветка ${b.x},${b.y}`).toBe(T_GRASS);
  });

  it("остановки и почтовые ящики размещены на свободных тротуарах", () => {
    expect(city.busStops.length).toBeGreaterThan(0);
    for (const stop of city.busStops)
      expect(tileAt(city, stop.x, stop.y)).toBe(T_SIDEWALK);
    expect(city.mailboxes.length).toBeGreaterThan(0);
    for (const box of city.mailboxes)
      expect(tileAt(city, box.x, box.y)).toBe(T_SIDEWALK);
    expect(city.shoppingCarts.length).toBeGreaterThan(0);
    for (const cart of city.shoppingCarts)
      expect(tileAt(city, cart.x, cart.y)).toBe(T_SIDEWALK);
    expect(city.roadSigns.length).toBeGreaterThan(0);
    for (const sign of city.roadSigns)
      expect(tileAt(city, sign.x, sign.y)).toBe(T_SIDEWALK);
    expect(city.electricCabinets.length).toBeGreaterThan(0);
    for (const cabinet of city.electricCabinets)
      expect(tileAt(city, cabinet.x, cabinet.y)).toBe(T_SIDEWALK);
    expect(city.barriers.length).toBeGreaterThan(0);
    for (const barrier of city.barriers)
      expect(tileAt(city, barrier.x, barrier.y)).toBe(T_SIDEWALK);
    expect(city.trashPiles.length).toBeGreaterThan(0);
    for (const pile of city.trashPiles)
      expect(tileAt(city, pile.x, pile.y)).toBe(T_SIDEWALK);
  });

  it("билборды стоят на траве и используют все состояния", () => {
    expect(city.billboards.length).toBeGreaterThanOrEqual(3);
    expect(new Set(city.billboards.map((b) => b.v))).toEqual(
      new Set([0, 1, 2]),
    );
    for (const board of city.billboards)
      expect(tileAt(city, board.x, board.y)).toBe(T_GRASS);
  });

  it("детерминированность по сиду", () => {
    const a = createCity(23, 5),
      b = createCity(23, 5);
    expect(JSON.stringify(a.buildings)).toBe(JSON.stringify(b.buildings));
    expect(JSON.stringify(a.cars)).toBe(JSON.stringify(b.cars));
  });

  it("спавн не внутри здания и проходим", () => {
    const sx = PITCH + 42,
      sy = PITCH + 42;
    for (const b of city.buildings)
      expect(sx > b.x && sx < b.x + b.w && sy > b.y && sy < b.y + b.h).toBe(
        false,
      );
    buildSolidIndex(city);
    expect(solidRectAt(city, sx, sy, 0.35)).toBe(false);
  });
});

describe("видимость: здание фейдится, когда прячет игрока", () => {
  const b = { x: 10, y: 10, w: 10, h: 8, floors: 1 };

  it("игрок за северной стеной — здание перекрывает", () => {
    expect(occludesPlayer(b, 15, 6)).toBe(true);
    expect(occludesPlayer(b, 12, 9)).toBe(true);
  });

  it("игрок перед южной/восточной стеной — не фейдим (актёр поверх)", () => {
    expect(occludesPlayer(b, 15, 22)).toBe(false);
    expect(occludesPlayer(b, 25, 15)).toBe(false);
  });

  it("игрок далеко за зданием (выше крыши на экране) — не фейдим", () => {
    expect(occludesPlayer(b, 15, -20)).toBe(false);
  });

  it("игрок сбоку вне экрана спрайта — не фейдим", () => {
    expect(occludesPlayer(b, 40, 12)).toBe(false);
  });
});

describe("глубина актёра относительно фасада", () => {
  const b = { id: 0, x: 10, y: 10, w: 10, h: 8, floors: 1 };
  const city = {
    buildingGrid: new Map([["0,0", [b]]]),
    solidGrid: new Map(),
  };
  const depth = (x, y) => actorDepth(city, { x, y, r: 0.35 });
  const buildingCorner = b.x + b.w + b.y + b.h;

  it("северо-восточний задний сектор не получает восточный boost и не выходит на крышу", () => {
    expect(depth(20.6, 8.5)).toBeLessThan(buildingCorner);
    expect(depth(24, 5)).toBeLessThan(buildingCorner);
  });

  it("прямая пара здание-игрок сохраняет фасад перед персонажем снаружи", () => {
    const building = { x: 34, y: 63, w: 13, h: 8 };
    expect(actorInFrontOfBuilding(building, { x: 41, y: 72.4 })).toBe(true);
    expect(actorInFrontOfBuilding(building, { x: 48, y: 62 })).toBe(false);
  });

  it("перед стенами здание уступает актёру без общего boost", () => {
    for (const actor of [
      { x: 20.6, y: 14, r: 0.35 },
      { x: 15, y: 18.6, r: 0.35 },
    ]) {
      expect(actorDepth(city, actor)).toBeCloseTo(actor.x + actor.y + 0.01, 8);
      expect(buildingDepth(city, b, [actor])).toBeLessThan(
        actorDepth(city, actor),
      );
    }
  });

  it("передний уличный предмет не исчезает за фасадом", () => {
    const container = { x: 15, y: 18.8 };
    expect(buildingDepth(city, b, [container])).toBeLessThan(
      actorDepth(city, container),
    );
  });

  it("дверь не перекрывает игрока перед фасадом, но перекрывает за зданием", () => {
    const front = { x: 15, y: 18.6, r: 0.35 };
    const behind = { x: 15, y: 8.5, r: 0.35 };
    const frontDepth = actorDepth(city, front);
    const behindDepth = actorDepth(city, behind);
    expect(exteriorDoorDepth(b, front, frontDepth)).toBeLessThan(frontDepth);
    expect(exteriorDoorDepth(b, behind, behindDepth)).toBeGreaterThan(
      behindDepth,
    );
  });
});

describe("сейв v8: миграции карты и интерьеров", () => {
  beforeEach(() => mockStorage());

  const saveState = () => {
    const city = createCity(11, 3);
    return {
      city,
      player: { x: 5, y: 6, floor: 0 },
      combat: { playerHp: 90, kills: 3, dead: false },
      survival: createSurvival(),
      inv: createInventory(24),
      loot: createLoot(city),
      quests: { i: 1, prog: { a: 2 }, done: ["m1"] },
      skills: createSkills(),
    };
  };

  it("v3 → v8: мировые дельты и позиция сброшены, прогресс сохранён", () => {
    const st = saveState();
    gainXp(st.skills, "archery", 500);
    const data = saveGame(st);
    localStorage.removeItem("pepelopad_city_v8");
    data.v = 3;
    data.zombies = [{ x: 1, y: 2, hp: 70, dead: false }];
    data.cars = [{ fuel: 10, hp: 100, heading: 0, x: 3, y: 4 }];
    data.windows = [["1", ["S:4.3"]]];
    data.opened = [["dn0", [{ id: "can", n: 1 }]]];
    data.player = { x: 500, y: 500, level: 2 };
    localStorage.setItem("pepelopad_city_v3", JSON.stringify(data));
    const loaded = loadGameData();
    expect(loaded.v).toBe(8);
    expect(loaded.zombies).toEqual([]);
    expect(loaded.cars).toEqual([]);
    expect(loaded.windows).toEqual([]);
    expect(loaded.opened).toEqual([]);
    expect(loaded.player).toEqual({ x: PITCH + 42, y: PITCH + 42, level: 0 });
    const fresh = saveState();
    applySave(loaded, fresh);
    expect(fresh.skills.skills.archery.level).toBe(
      st.skills.skills.archery.level,
    );
    expect(fresh.quests.done).toEqual(["m1"]);
    expect(fresh.player.x).toBe(PITCH + 42);
  });

  it("v4 → v8: старые индексные интерьерные ID отфильтрованы, мировой лут сохранён", () => {
    const st = saveState();
    const data = saveGame(st);
    localStorage.removeItem("pepelopad_city_v8");
    data.v = 4;
    data.opened = [
      ["int0_0", [{ id: "meds", n: 1 }]],
      ["dn0", [{ id: "can", n: 2 }]],
      ["br0", [{ id: "fuel", n: 1 }]],
    ];
    localStorage.setItem("pepelopad_city_v4", JSON.stringify(data));
    const loaded = loadGameData();
    expect(loaded.v).toBe(8);
    expect(loaded.opened.map(([id]) => id)).toEqual(["dn0", "br0"]);
    expect(loaded.inv).toEqual(st.inv.slots);
    expect(loaded.quests).toBeNull();
    const fresh = saveState();
    applySave(loaded, fresh);
    expect(fresh.loot.opened.has("int0_0")).toBe(false);
    expect(fresh.loot.opened.get("dn0")).toEqual([{ id: "can", n: 2 }]);
  });
});
