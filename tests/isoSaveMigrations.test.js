import { describe, expect, it, beforeEach } from "vitest";
import {
  saveGame,
  loadGameData,
  applySave,
  hasSave,
  deleteSave,
  normalizeSaveData,
} from "../src/iso/persistence/save.js";
import { createSurvival } from "../src/iso/systems/survival.js";
import { createInventory, addItem } from "../src/iso/systems/inventory.js";
import { createSkills, gainXp } from "../src/iso/systems/skills.js";
import { createStats } from "../src/iso/systems/stats.js";
import { createLoot } from "../src/iso/systems/loot.js";
import {
  createCity,
  buildSolidIndex,
  PITCH,
  GEN_VERSION,
} from "../src/iso/world/cityGen.js";
import { createEquipment, equip } from "../src/iso/systems/equipment.js";
import { createLearning } from "../src/iso/systems/learning.js";
import { LEGACY_RECIPE_IDS } from "../src/iso/data/recipes.js";

// localStorage-мок (node-окружение vitest), как в isoSkills.test.js
function mockStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

function emptyCity(seed = 11) {
  const city = createCity(seed, 1);
  city.buildings.length = 0;
  city.buildingGrid = new Map();
  city.cars.length = 0;
  city.zombies.length = 0;
  city.trees.length = 0;
  city.bushes.length = 0;
  city.stumps.length = 0;
  city.branches.length = 0;
  city.lamps.length = 0;
  city.fences.length = 0;
  city.containers.length = 0;
  city.barrels.length = 0;
  city.tires.length = 0;
  buildSolidIndex(city);
  return city;
}

function worldStub(city) {
  return {
    city,
    player: {
      x: 20,
      y: 30,
      floor: 0,
      torch: false,
      torchT: 0,
      weapon: "bow",
      stamina: 100,
      exhausted: false,
      infected: false,
    },
    combat: { playerHp: 80, kills: 1, dead: false },
    survival: createSurvival(),
    inv: createInventory(24),
    loot: createLoot(city),
    quests: null,
    skills: createSkills(),
    camps: null,
    base: null,
    story: null,
    stats: createStats(null),
    interactions: null,
    survivors: null,
    siege: null,
  };
}

// валидное тело текущей схемы (как пишет saveGame), версия переопределяется в тестах;
// старые и текущий ключи убираем, чтобы loadGameData читал именно подложенный старый сейв
function saveBody() {
  const data = saveGame(worldStub(emptyCity()));
  localStorage.removeItem("pepelopad_city_v6");
  localStorage.removeItem("pepelopad_city_v7");
  localStorage.removeItem("pepelopad_city_v8");
  return data;
}

beforeEach(() => mockStorage());

describe("миграции старых версий", () => {
  it("v1 → v6: квесты и навыки сбрасываются, мир и позиция обнуляются", () => {
    const body = saveBody();
    body.v = 1;
    body.quests = { i: 3, prog: {}, done: ["a"] };
    body.skills = { skills: {}, attrs: {} };
    body.zombies = [{ x: 1, y: 2, hp: 3, dead: false }];
    localStorage.setItem("pepelopad_city_v1", JSON.stringify(body));
    const data = loadGameData();
    expect(data.v).toBe(8);
    expect(data.quests).toBeNull();
    expect(data.skills).toBeNull();
    // v3 → v4 сбрасывает мировые дельты и teleport к спавну
    expect(data.zombies).toEqual([]);
    expect(data.cars).toEqual([]);
    expect(data.windows).toEqual([]);
    expect(data.opened).toEqual([]);
    expect(data.player).toEqual({ x: PITCH + 42, y: PITCH + 42, level: 0 });
    // v5 → v6 обнуляет сюжетные подсистемы
    expect(data.story).toBeNull();
    expect(data.interactions).toBeNull();
    expect(data.survivors).toBeNull();
    expect(data.siege).toBeNull();
    // прогресс выживания сохраняется
    expect(data.survival.day).toBe(1);
    expect(data.combat.playerHp).toBe(80);
  });

  it("v3 → v6: мировые дельты сбрасываются, позиция у спавна", () => {
    const body = saveBody();
    body.v = 3;
    body.player = { x: 99, y: 99, level: 2 };
    body.zombies = [{ x: 1, y: 2, hp: 3, dead: false }];
    body.cars = [{ fuel: 10, hp: 50, heading: 0, x: 1, y: 2, trunk: null }];
    localStorage.setItem("pepelopad_city_v3", JSON.stringify(body));
    const data = loadGameData();
    expect(data.v).toBe(8);
    expect(data.player.x).toBeCloseTo(PITCH + 42, 6);
    expect(data.player.y).toBeCloseTo(PITCH + 42, 6);
    expect(data.zombies).toEqual([]);
    expect(data.cars).toEqual([]);
  });

  it("v4 → v6: opened фильтруется от int-контейнеров, мир сохраняется", () => {
    const body = saveBody();
    body.v = 4;
    body.opened = [
      ["int_5", [{ id: "can", n: 1 }]],
      [3, [{ id: "scrap", n: 2 }]],
      ["dn7", []],
    ];
    body.zombies = [{ x: 1, y: 2, hp: 3, dead: false }];
    localStorage.setItem("pepelopad_city_v4", JSON.stringify(body));
    const data = loadGameData();
    expect(data.v).toBe(8);
    expect(data.opened).toEqual([
      [3, [{ id: "scrap", n: 2 }]],
      ["dn7", []],
    ]);
    expect(data.zombies).toHaveLength(1);
  });

  it("v5 → v6: сюжет/квесты/выжившие/осада обнуляются, навыки живут", () => {
    const body = saveBody();
    body.v = 5;
    body.skills = { skills: { archery: { xp: 10, level: 1 } }, attrs: {} };
    body.story = { flags: { a: 1 }, home: { unlocked: true, storage: [] } };
    body.quests = { i: 2, prog: {}, done: [] };
    body.survivors = [{ id: "nina", x: 1, y: 2, hp: 50, state: "idle" }];
    body.siege = { active: true, wave: 2 };
    body.survival.day = 6;
    localStorage.setItem("pepelopad_city_v5", JSON.stringify(body));
    const data = loadGameData();
    expect(data.v).toBe(8);
    expect(data.story).toBeNull();
    expect(data.quests).toBeNull();
    expect(data.survivors).toBeNull();
    expect(data.siege).toBeNull();
    expect(data.skills.skills.archery.level).toBe(1);
    expect(data.survival.day).toBe(6);

    const world = worldStub(emptyCity());
    applySave(data, world);
    expect(world.skills.skills.archery.level).toBe(1);
    expect(world.skills.skills.archery.xp).toBe(10);
    expect(world.survival.day).toBe(6);
  });

  it("неизвестная версия: loadGameData возвращает null", () => {
    const body = saveBody();
    body.v = 99;
    localStorage.setItem("pepelopad_city_v6", JSON.stringify(body));
    expect(loadGameData()).toBeNull();
  });

  it("битый JSON в v6 не откатывается к старым ключам (текущее поведение)", () => {
    localStorage.setItem(
      "pepelopad_city_v1",
      JSON.stringify({ ...saveBody(), v: 1 }),
    );
    localStorage.setItem("pepelopad_city_v6", "{битый json");
    expect(loadGameData()).toBeNull();
  });

  it("hasSave видит старые ключи, deleteSave чистит все", () => {
    expect(hasSave()).toBe(false);
    localStorage.setItem("pepelopad_city_v2", "{}");
    expect(hasSave()).toBe(true);
    deleteSave();
    expect(hasSave()).toBe(false);
    expect(localStorage.getItem("pepelopad_city_v2")).toBeNull();
  });
});

describe("сейв v8: round-trip мировых дельт и прогресса", () => {
  it("зомби, машины, снесённые пропсы, окна и обыск восстанавливаются", () => {
    const city = createCity(11, 1);
    const z = city.zombies[0]; // индекс в сейве = индекс в генерации
    z.x = 10;
    z.y = 12;
    z.hp = 13;
    z.type = "runner";
    z.questGroup = "g1";
    z.siege = true;
    const car = city.cars[0];
    car.x = 7;
    car.y = 8;
    car.heading = 1.25;
    car.fuel = 12;
    car.hp = 66;
    city.lamps[0].dead = true;
    city.containers[0].dead = true;
    city.brokenWindows.set(1, new Set(["S:4"]));
    const world = worldStub(city);
    world.loot.opened.set("dn0", [{ id: "can", n: 1 }]);
    saveGame(world);

    // эмуляция перезагрузки: мир заново сгенерирован тем же seed
    const fresh = createCity(11, 1);
    const z2 = fresh.zombies[0];
    z2.hp = 70;
    z2.x = 99;
    z2.type = "walker";
    fresh.cars[0].x = 0;
    fresh.cars[0].fuel = 99;
    const world2 = worldStub(fresh);
    applySave(loadGameData(), world2);
    expect(z2.hp).toBe(13);
    expect(z2.x).toBeCloseTo(10, 6);
    expect(z2.type).toBe("runner");
    expect(z2.questGroup).toBe("g1");
    expect(z2.siege).toBe(true);
    expect(z2.tx).toBeCloseTo(10, 6);
    expect(fresh.cars[0].x).toBeCloseTo(7, 6);
    expect(fresh.cars[0].heading).toBeCloseTo(1.25, 6);
    expect(fresh.cars[0].fuel).toBe(12);
    expect(fresh.cars[0].hp).toBe(66);
    expect(fresh.lamps[0].dead).toBe(true);
    expect(fresh.containers[0].dead).toBe(true);
    expect([...fresh.brokenWindows.get(1)]).toEqual(["S:4"]);
    expect(world2.loot.opened.get("dn0")).toEqual([{ id: "can", n: 1 }]);
  });

  it("игрок, выживание, инвентарь, навыки и статистика переживают сейв", () => {
    const city = emptyCity();
    const world = worldStub(city);
    world.player.weapon = "bat";
    world.player.torch = true;
    world.player.torchT = 5;
    world.player.stamina = 42;
    world.player.exhausted = true;
    world.player.infected = true;
    world.survival.day = 6;
    world.survival.tod = 21.5;
    world.survival.hunger = 55;
    world.survival.lastSiegeDay = 4;
    world.survival.bossDone = true;
    world.combat.playerHp = 37;
    world.combat.kills = 12;
    world.stats.deaths = 2;
    world.stats.distance = 123.4;
    addItem(world.inv, "can", 3);
    addItem(world.inv, "bat", 1);
    gainXp(world.skills, "archery", 500);
    saveGame(world);

    const world2 = worldStub(emptyCity());
    applySave(loadGameData(), world2);
    expect(world2.player.weapon).toBe("bat");
    expect(world2.player.torch).toBe(true);
    expect(world2.player.torchT).toBe(5);
    expect(world2.player.stamina).toBe(42);
    expect(world2.player.exhausted).toBe(true);
    expect(world2.player.infected).toBe(true);
    expect(world2.survival.day).toBe(6);
    expect(world2.survival.tod).toBeCloseTo(21.5, 6);
    expect(world2.survival.hunger).toBe(55);
    expect(world2.survival.lastSiegeDay).toBe(4);
    expect(world2.survival.bossDone).toBe(true);
    expect(world2.combat.playerHp).toBe(37);
    expect(world2.combat.kills).toBe(12);
    expect(world2.combat.dead).toBe(false);
    expect(world2.stats.deaths).toBe(2);
    expect(world2.stats.distance).toBeCloseTo(123.4, 6);
    expect(world2.inv.slots.some((s) => s?.id === "can" && s.n === 3)).toBe(
      true,
    );
    expect(world2.skills.skills.archery.level).toBe(3); // 40+120+200=360 ≤ 500
    expect(world2.skills.skills.archery.xp).toBe(140);
  });

  it("saveGame возвращает данные и пишет ключ v8", () => {
    const world = worldStub(emptyCity());
    const data = saveGame(world);
    expect(data.v).toBe(8);
    expect(localStorage.getItem("pepelopad_city_v8")).toBeTruthy();
    expect(loadGameData().seed).toBe(11);
  });
});

describe("genVersion: совместимость раскладки мира (этап 87)", () => {
  it("saveGame штампует текущую версию генерации", () => {
    const data = saveGame(worldStub(emptyCity()));
    expect(data.genVersion).toBe(GEN_VERSION);
  });

  it("чужая версия: прогресс сохраняется, мировые дельты не восстанавливаются", () => {
    const city = createCity(11, 1);
    city.zombies[0].hp = 13;
    city.cars[0].fuel = 12;
    city.lamps[0].dead = true;
    city.brokenWindows.set(1, new Set(["S:4"]));
    const world = worldStub(city);
    world.loot.opened.set("dn0", [{ id: "can", n: 1 }]);
    world.survival.day = 4;
    world.skills.skills.archery.level = 2;
    const data = saveGame(world);
    data.genVersion = GEN_VERSION + 999;
    localStorage.removeItem("pepelopad_city_v8");
    localStorage.setItem("pepelopad_city_v6", JSON.stringify(data));

    const fresh = createCity(11, 1);
    const world2 = worldStub(fresh);
    applySave(loadGameData(), world2);
    expect(world2.survival.day).toBe(4);
    expect(world2.skills.skills.archery.level).toBe(2);
    expect(fresh.zombies[0].hp).not.toBe(13);
    expect(fresh.cars[0].fuel).not.toBe(12);
    expect(fresh.lamps[0].dead).toBeFalsy();
    expect(fresh.brokenWindows.has(1)).toBe(false);
    expect(world2.loot.opened.size).toBe(0);
  });

  it("старый сейв без штампа ведёт себя как несовпадение версии", () => {
    const city = createCity(11, 1);
    city.zombies[0].hp = 13;
    const data = saveGame(worldStub(city));
    delete data.genVersion;
    localStorage.removeItem("pepelopad_city_v8");
    localStorage.setItem("pepelopad_city_v6", JSON.stringify(data));
    const fresh = createCity(11, 1);
    applySave(loadGameData(), worldStub(fresh));
    expect(fresh.zombies[0].hp).not.toBe(13);
  });
});

describe("сейв v8: RPG, обучение и облачная миграция", () => {
  it("v7 сохраняет прежний набор рецептов и нормализуется из облака", () => {
    const body = saveBody();
    body.v = 7;
    body.reading = null;
    localStorage.setItem("pepelopad_city_v7", JSON.stringify(body));
    const loaded = loadGameData();
    expect(loaded.v).toBe(8);
    expect(loaded.reading.knownRecipes.sort()).toEqual(
      [...LEGACY_RECIPE_IDS].sort(),
    );
    const cloud = normalizeSaveData({ ...body, v: 7 });
    expect(cloud.v).toBe(8);
    expect(cloud.reading.knownRecipes).toContain("molotov");
  });

  it("конкретный экземпляр одежды и прогресс чтения переживают загрузку", () => {
    const world = worldStub(emptyCity());
    world.equipment = createEquipment();
    world.learning = createLearning();
    addItem(world.inv, "jacket", 1);
    expect(equip(world.inv, world.equipment, 0, 24)).toBe(true);
    world.equipment.slots.outer.condition = 73;
    world.learning.pages.book_archery = 5.5;
    world.learning.boosts.archery = {
      multiplier: 2,
      xpBudget: 120,
      minLevel: 0,
      maxLevel: 4,
    };
    world.learning.knownRecipes = new Set(["arrows", "meal"]);
    const data = saveGame(world);

    const fresh = worldStub(emptyCity());
    fresh.equipment = createEquipment();
    fresh.learning = createLearning();
    applySave(data, fresh);
    expect(fresh.equipment.slots.outer).toMatchObject({
      id: "jacket",
      condition: 73,
      instanceId: world.equipment.slots.outer.instanceId,
    });
    expect(fresh.learning.pages.book_archery).toBe(5.5);
    expect(fresh.learning.boosts.archery.xpBudget).toBe(120);
    expect([...fresh.learning.knownRecipes].sort()).toEqual(["arrows", "meal"]);
    expect(fresh.inv.nextInstanceId).toBeGreaterThan(
      world.equipment.slots.outer.instanceId.endsWith(":1") ? 1 : 0,
    );
  });
});

describe("динамические машины встреч", () => {
  it("restore создаёт машину по UID, не перезаписывая старый индекс", () => {
    const body = saveBody();
    const id = "encounter:injured_motorist:1:restored_car";
    body.cars.push({
      id,
      fuel: 6,
      hp: 87,
      wreck: false,
      heading: 1.5,
      x: 33,
      y: 44,
      trunk: [{ id: "can", n: 2 }],
    });
    const fresh = worldStub(emptyCity());
    applySave(body, fresh);
    const car = fresh.city.cars.find((item) => item.uid === id);
    expect(car).toMatchObject({
      vid: id,
      fuel: 6,
      hp: 87,
      heading: 1.5,
      x: 33,
      y: 44,
    });
    expect(car.trunk.slots[0]).toEqual({ id: "can", n: 2 });
    expect(fresh.city.cars).toHaveLength(1);
  });
});

describe("сейв v8: модификации оружия", () => {
  it("сохраняет только известные модификации и безопасно читает старый сейв", () => {
    const world = worldStub(emptyCity());
    world.player.weaponUpgrades = { bat: true, pistol: true, unknown: true };
    const data = saveGame(world);
    expect(data.player.weaponUpgrades).toEqual({ bat: true, pistol: true });
    const fresh = worldStub(emptyCity());
    applySave(data, fresh);
    expect(fresh.player.weaponUpgrades).toEqual({ bat: true, pistol: true });

    delete data.player.weaponUpgrades;
    const legacy = worldStub(emptyCity());
    applySave(data, legacy);
    expect(legacy.player.weaponUpgrades).toEqual({});
  });

  it("при загрузке недоступное оружие заменяется кулаками без потери модификации", () => {
    const data = saveBody();
    data.player.weapon = "bat";
    data.player.weaponUpgrades = { bat: true };
    data.inv = [];
    const world = worldStub(emptyCity());
    applySave(data, world);
    expect(world.player.weapon).toBe("fists");
    expect(world.player.weaponUpgrades).toEqual({ bat: true });

    data.inv = [{ id: "bat", n: 1 }];
    const armed = worldStub(emptyCity());
    applySave(data, armed);
    expect(armed.player.weapon).toBe("bat");
  });
});
