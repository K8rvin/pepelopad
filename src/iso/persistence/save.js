import { restoreSkills } from "../systems/skills.js";
import { createStats } from "../systems/stats.js";
import { createQuests } from "../systems/quests.js";
import { syncBaseBuilding } from "../systems/base.js";
import { PITCH, GEN_VERSION } from "../world/cityGen.js";
import { LEGACY_RECIPE_IDS } from "../data/recipes.js";
import { ITEMS } from "../data/items.js";
import { professionDef } from "../systems/professions.js";
import { createEquipment } from "../systems/equipment.js";
import { createWeather, serializeWeather } from "../systems/weather.js";
import { serializeLearning, restoreLearning } from "../systems/learning.js";
import { normalizeWeaponUpgrades } from "../systems/weaponUpgrades.js";
import { ensureHeldWeapon } from "../systems/weaponOwnership.js";

const SKEY = "pepelopad_city_v8";
const OLD_KEYS = [
  "pepelopad_city_v7",
  "pepelopad_city_v6",
  "pepelopad_city_v5",
  "pepelopad_city_v4",
  "pepelopad_city_v3",
  "pepelopad_city_v2",
  "pepelopad_city_v1",
];

export function saveGame({
  city,
  player,
  combat,
  survival,
  inv,
  loot,
  quests,
  skills,
  equipment,
  learning,
  camps,
  base,
  story,
  stats,
  interactions,
  survivors,
  siege,
  map,
  veh,
  encounters,
  weather,
}) {
  const data = {
    v: 8,
    savedAt: Date.now(),
    genVersion: GEN_VERSION,
    seed: city.seed,
    nb: city.nb,
    survival: {
      day: survival.day,
      tod: survival.tod,
      hunger: survival.hunger,
      lastSiegeDay: survival.lastSiegeDay,
      bossDone: !!survival.bossDone,
    },
    combat: { playerHp: combat.playerHp, kills: combat.kills },
    player: {
      x: player.x,
      y: player.y,
      level: player.floor,
      torch: !!player.torch,
      torchT: player.torchT || 0,
      weapon: player.weapon || "bow",
      stamina: player.stamina ?? 100,
      exhausted: !!player.exhausted,
      infected: !!player.infected,
      infectionStage: player.infectionStage || 0,
      infectionT: player.infectionT || 0,
      wear: player.wear || { bat: 100, knife: 100, pistol: 100 },
      profession: player.profession || "drifter",
      weaponUpgrades: normalizeWeaponUpgrades(player.weaponUpgrades),
    },
    inv: inv.slots,
    instanceSeq: inv.nextInstanceId || 1,
    equipment: equipment
      ? {
          slots: Object.fromEntries(
            Object.entries(equipment.slots).map(([slot, item]) => [
              slot,
              item ? { ...item } : null,
            ]),
          ),
        }
      : null,
    reading: learning ? serializeLearning(learning) : null,
    opened: [...loot.opened.entries()],
    zombies: city.stream
      ? city.stream.captureDelta()
      : city.zombies.map((z, i) => ({
          id: z.uid || `z:g1:${i}`,
          x: z.x,
          y: z.y,
          hp: z.hp,
          dead: !!z.dead,
          type: z.type || "walker",
          level: z.floor || 0,
          questGroup: z.questGroup || null,
          siege: !!z.siege,
        })),
    cars: city.cars.map((c, i) => ({
      id: c.uid || `car:g1:${i}`,
      fuel: c.fuel,
      hp: c.hp,
      wreck: !!c.wreck,
      heading: c.heading,
      x: c.x,
      y: c.y,
      trunk: c.trunk ? c.trunk.slots : null,
    })),
    windows: [...city.brokenWindows.entries()].map(([k, v]) => [k, [...v]]),
    quests: quests
      ? quests.states
        ? {
            states: quests.states,
            stages: quests.stages,
            progress: quests.progress,
            done: quests.done,
            failed: quests.failed,
            rewarded: quests.rewarded,
            pendingRewards: quests.pendingRewards,
            tracked: quests.tracked,
            i: quests.i,
            prog: quests.prog,
          }
        : { i: quests.i, prog: quests.prog, done: quests.done }
      : null,
    skills: skills ? { skills: skills.skills, attrs: skills.attrs } : null,
    camps: camps ? camps.map((c) => ({ ...c })) : null,
    base: base
      ? {
          ...base,
          storage: { slots: base.storage.slots, size: base.storage.size },
        }
      : null,
    story: story?.home
      ? {
          flags: story.flags,
          clues: story.clues,
          seen: story.seen,
          projects: story.projects,
          ending: story.ending,
          markRelation: story.markRelation,
          generatorOn: story.generatorOn,
          generatorFuel: story.generatorFuel,
          home: { unlocked: story.home.unlocked, storage: story.home.storage },
        }
      : null,
    stats: stats ? { ...stats } : null,
    interactions: interactions
      ? interactions.objects.map((o) => ({
          id: o.id,
          done: !!o.done,
          unlocked: !!o.unlocked,
          uses: o.uses || 0,
        }))
      : null,
    survivors: survivors
      ? survivors.map((s) => ({
          id: s.id,
          name: s.name,
          sprite: s.sprite,
          encounterId: s.encounterId || null,
          x: s.x,
          y: s.y,
          level: s.floor || 0,
          hp: s.hp,
          state: s.state,
          campId: s.campId || null,
          walkPh: s.walkPh || 0,
        }))
      : null,
    siege: siege
      ? {
          active: !!siege.active,
          finished: !!siege.finished,
          wave: siege.phase === "respite" ? siege.wave + 1 : siege.wave,
          phase: "combat",
          gateHp: siege.gateHp,
          gateMaxHp: siege.gateMaxHp,
          attempts: siege.attempts || 0,
        }
      : null,
    map: map?.getState() || null,
    lastCarId: veh?.lastCar?.uid || null,
    encounters: encounters?.serialize() || null,
    weather: weather ? serializeWeather(weather) : null,
    wrecked: {
      lamps: city.lamps.map((l, i) => (l.dead ? i : -1)).filter((i) => i >= 0),
      fences: city.fences
        .map((f, i) => (f.dead ? i : -1))
        .filter((i) => i >= 0),
      containers: city.containers
        .map((c, i) => (c.dead ? i : -1))
        .filter((i) => i >= 0),
      barrels: city.barrels
        .map((b, i) => (b.dead ? i : -1))
        .filter((i) => i >= 0),
      benches: city.benches
        .map((b, i) => (b.dead ? i : -1))
        .filter((i) => i >= 0),
      tires: city.tires.map((t, i) => (t.dead ? i : -1)).filter((i) => i >= 0),
    },
  };
  const instanceCollections = [
    data.inv,
    ...data.opened.map(([, slots]) => slots),
    ...data.cars.map((car) => car.trunk || []),
  ];
  if (data.base) instanceCollections.push(data.base.storage.slots);
  if (data.story) instanceCollections.push(data.story.home.storage);
  for (const slots of instanceCollections)
    for (const item of slots.filter(Boolean)) {
      const match = /^gear:(\d+)$/.exec(item.instanceId || "");
      if (match)
        data.instanceSeq = Math.max(data.instanceSeq, Number(match[1]) + 1);
    }
  localStorage.setItem(SKEY, JSON.stringify(data));
  return data;
}

function migrate(data) {
  if (data.v === 1) {
    data.v = 2;
    data.quests = null;
  }
  if (data.v === 2) {
    data.v = 3;
    data.skills = null;
  }
  if (data.v === 3) {
    data.v = 4;
    data.zombies = [];
    data.cars = [];
    data.windows = [];
    data.opened = [];
    data.player = { x: PITCH + 42, y: PITCH + 42, level: 0 };
  }
  if (data.v === 4) {
    data.v = 5;
    data.opened = (data.opened || []).filter(
      ([id]) => !String(id).startsWith("int"),
    );
  }
  if (data.v === 5) {
    data.v = 6;
    data.quests = null;
    data.story = null;
    data.interactions = null;
    data.survivors = null;
    data.siege = null;
  }
  if (data.v === 6) {
    data.v = 7;
    for (const [index, zombie] of (data.zombies || []).entries())
      zombie.id ||= `z:g1:${index}`;
    for (const [index, car] of (data.cars || []).entries())
      car.id ||= `car:g1:${index}`;
  }
  if (data.v === 7) {
    data.v = 8;
    data.instanceSeq ||= 1;
    data.equipment ||= { slots: {} };
    data.reading ||= {
      pages: {},
      boosts: {},
      knownRecipes: [...LEGACY_RECIPE_IDS],
    };
  }
  return data;
}

export function normalizeSaveData(data) {
  try {
    const migrated = migrate(data);
    return migrated.v === 8 ? migrated : null;
  } catch {
    return null;
  }
}

export function loadGameData() {
  let raw = localStorage.getItem(SKEY);
  if (!raw)
    for (const key of OLD_KEYS) {
      raw = localStorage.getItem(key);
      if (raw) break;
    }
  if (!raw) return null;
  try {
    const data = normalizeSaveData(JSON.parse(raw));
    return data;
  } catch {
    return null;
  }
}

export function hasSave() {
  return !!(
    localStorage.getItem(SKEY) ||
    OLD_KEYS.some((key) => localStorage.getItem(key))
  );
}

export function deleteSave() {
  localStorage.removeItem(SKEY);
  for (const key of OLD_KEYS) localStorage.removeItem(key);
}

export function applySave(
  data,
  {
    city,
    player,
    combat,
    survival,
    inv,
    loot,
    quests,
    skills,
    equipment,
    learning,
    camps,
    base,
    story,
    stats,
    interactions,
    survivors,
    siege,
    map,
    veh,
    weather,
  },
) {
  // мировые дельты привязаны к индексам генерации: при несовпадении версии
  // раскладки (или старом сейве без штампа) мир остаётся свежесгенерированным,
  // прогресс игрока сохраняется; позицию сбрасывает main.js (этап 87)
  const worldOk = data.genVersion === GEN_VERSION;
  survival.day = data.survival.day;
  survival.tod = data.survival.tod;
  survival.hunger = data.survival.hunger;
  survival.lastSiegeDay = data.survival.lastSiegeDay;
  survival.bossDone = !!data.survival.bossDone;
  if (weather && data.weather)
    Object.assign(weather, createWeather(city.seed, data.weather));
  combat.playerHp = data.combat.playerHp;
  combat.kills = data.combat.kills;
  combat.dead = false;
  player.x = data.player.x;
  player.y = data.player.y;
  player.floor = data.player.level || 0;
  player.torch = !!data.player.torch;
  player.torchT = data.player.torchT || 0;
  player.weapon = data.player.weapon || "bow";
  player.stamina = data.player.stamina ?? 100;
  player.exhausted = !!data.player.exhausted;
  player.infected = !!data.player.infected;
  player.infectionStage = data.player.infectionStage || 0;
  player.infectionT = data.player.infectionT || 0;
  player.wear = data.player.wear || { bat: 100, knife: 100, pistol: 100 };
  player.profession = professionDef(data.player.profession).id;
  player.weaponUpgrades = normalizeWeaponUpgrades(data.player.weaponUpgrades);
  inv.slots = data.inv;
  inv.size = data.inv.length;
  inv.nextInstanceId = data.instanceSeq || 1;
  ensureHeldWeapon(player, inv);
  loot.opened = worldOk ? new Map(data.opened) : new Map();
  if (quests && data.quests) {
    if (data.quests.states) Object.assign(quests, createQuests(data.quests));
    else {
      quests.i = data.quests.i;
      quests.prog = data.quests.prog || {};
      quests.done = data.quests.done || [];
    }
  }
  if (skills) restoreSkills(skills, data.skills);
  if (equipment && data.equipment) {
    const restored = createEquipment();
    for (const slot of Object.keys(restored.slots)) {
      const item = data.equipment.slots?.[slot];
      if (!item || ITEMS[item.id]?.equipment?.slot !== slot) continue;
      restored.slots[slot] = {
        id: item.id,
        n: 1,
        instanceId: String(item.instanceId || `gear:loaded:${slot}`),
        condition: Math.max(
          0,
          Math.min(100, Number(item.condition ?? 100) || 0),
        ),
      };
    }
    equipment.slots = restored.slots;
    let sequence = inv.nextInstanceId || 1;
    for (const item of [
      ...inv.slots.filter(Boolean),
      ...Object.values(restored.slots).filter(Boolean),
    ]) {
      const match = /^gear:(\d+)$/.exec(item.instanceId || "");
      if (match) sequence = Math.max(sequence, Number(match[1]) + 1);
    }
    inv.nextInstanceId = sequence;
  }
  if (learning) restoreLearning(learning, data.reading);
  if (base && data.base) {
    Object.assign(base, data.base);
    base.storage = {
      slots: data.base.storage.slots,
      size: data.base.storage.size,
    };
    syncBaseBuilding(base, city);
  }
  if (story && data.story) {
    story.flags = data.story.flags || {};
    story.clues = data.story.clues || [];
    story.seen = data.story.seen || {};
    story.projects = data.story.projects || [];
    story.ending = data.story.ending || null;
    story.markRelation = data.story.markRelation || 0;
    story.generatorOn = !!data.story.generatorOn;
    story.generatorFuel = data.story.generatorFuel || 0;
    story.home = {
      unlocked: !!data.story.home?.unlocked,
      storage: data.story.home?.storage || new Array(8).fill(null),
    };
  }
  if (stats) Object.assign(stats, createStats(data.stats));
  if (camps && data.camps)
    for (const saved of data.camps) {
      const camp = camps.find((c) => c.id === saved.id);
      if (!camp) continue;
      camp.trust = saved.trust || 0;
      camp.upgrades = saved.upgrades || [];
      camp.stock = saved.stock || [];
      camp.request = saved.request || null;
      camp.rescued = saved.rescued || [];
      camp.usedServiceDay = saved.usedServiceDay || 0;
    }
  if (interactions && data.interactions)
    for (const saved of data.interactions) {
      const object = interactions.objects.find((o) => o.id === saved.id);
      if (!object) continue;
      object.done = !!saved.done;
      object.unlocked = !!saved.unlocked;
      object.uses = saved.uses || 0;
    }
  if (survivors && data.survivors)
    for (const saved of data.survivors) {
      let survivor = survivors.find((s) => s.id === saved.id);
      if (!survivor && saved.encounterId) {
        survivor = {
          id: saved.id,
          name: saved.name || "Выживший",
          sprite: saved.sprite || "survivor",
          encounterId: saved.encounterId,
          r: 0.32,
          maxHp: 60,
          moving: false,
        };
        survivors.push(survivor);
      }
      if (!survivor) continue;
      survivor.x = saved.x;
      survivor.y = saved.y;
      survivor.floor = saved.level || 0;
      survivor.hp = saved.hp;
      // пассажир не переживает загрузку вне машины — снова следует (этап 104)
      survivor.state = saved.state === "riding" ? "following" : saved.state;
      survivor.campId = saved.campId || null;
      survivor.walkPh = saved.walkPh || 0;
    }
  if (siege && data.siege) {
    siege.active = !!data.siege.active;
    siege.finished = !!data.siege.finished;
    siege.wave = data.siege.wave || 0;
    siege.phase = data.siege.phase || "idle";
    siege.gateHp = data.siege.gateHp ?? 100;
    siege.gateMaxHp = data.siege.gateMaxHp ?? 100;
    siege.attempts = data.siege.attempts || 0;
    siege.gate = null;
  }
  if (map && worldOk) map.restoreState(data.map);
  if (veh) {
    veh.lastCar = worldOk
      ? city.cars.find((car) => car.uid === data.lastCarId) || null
      : null;
  }
  if (worldOk) {
    if (city.stream) city.stream.restore(data.zombies || []);
    else
      for (const [i, saved] of (data.zombies || []).entries()) {
        const zombie = city.zombies[i];
        if (!zombie) continue;
        zombie.uid = saved.id || `z:g1:${i}`;
        zombie.x = saved.x;
        zombie.y = saved.y;
        zombie.hp = saved.hp;
        zombie.dead = saved.dead;
        zombie.type = saved.type || "walker";
        zombie.floor = saved.level || 0;
        zombie.questGroup = saved.questGroup || null;
        zombie.siege = !!saved.siege;
        zombie.tx = saved.x;
        zombie.ty = saved.y;
      }
    if (data.cars)
      data.cars.forEach((saved, i) => {
        let car = city.cars.find((item) => item.uid === saved.id);
        if (!car && String(saved.id).startsWith("encounter:")) {
          car = {
            uid: saved.id,
            vid: saved.id,
            x: saved.x,
            y: saved.y,
            axis: "x",
            v: 0,
            trunk: null,
          };
          city.cars.push(car);
        }
        if (!car && !String(saved.id).startsWith("encounter:"))
          car = city.cars[i];
        if (!car) return;
        car.uid = saved.id || car.uid || `car:g1:${i}`;
        car.fuel = saved.fuel;
        car.hp = saved.hp;
        car.wreck = !!saved.wreck;
        car.heading = saved.heading;
        car.x = saved.x;
        car.y = saved.y;
        if (saved.trunk)
          car.trunk = { slots: saved.trunk, size: saved.trunk.length };
      });
    if (data.windows)
      for (const [key, values] of data.windows)
        city.brokenWindows.set(Number(key), new Set(values));
    if (data.wrecked)
      for (const key of [
        "lamps",
        "fences",
        "containers",
        "barrels",
        "benches",
        "tires",
      ])
        for (const index of data.wrecked[key] || [])
          if (city[key][index]) city[key][index].dead = true;
  }
}
