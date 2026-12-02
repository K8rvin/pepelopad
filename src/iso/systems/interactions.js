import { createStoryObjects } from "../world/storyLocations.js";
import { addItem, countItem, removeItem } from "./inventory.js";
import { applyStoryEffects, conditionMatches } from "./story.js";
import { openTrunk, nearestCar } from "./vehicles.js";
import { DOCUMENTS } from "../data/documents.js";
import { w2s } from "../core/geo.js";
import { screenToWorld } from "./combat.js";
import { getInterior } from "../world/interiors.js";
import { campNear } from "./camps.js";
import { containerItems } from "./loot.js";

function copyInventory(inv) {
  return { ...inv, slots: inv.slots.map((s) => (s ? { ...s } : null)) };
}

function fits(inv, items) {
  const copy = copyInventory(inv);
  return items.every(([id, n]) => addItem(copy, id, n) === 0);
}

export function createInteractions(city, saved = null) {
  const objects = createStoryObjects(city);
  for (const state of saved || []) {
    const object = objects.find((o) => o.id === state.id);
    if (!object) continue;
    object.done = !!state.done;
    object.unlocked = !!state.unlocked;
    object.uses = state.uses || 0;
  }
  return { objects, nearest: null };
}

export function objectAvailable(object, ctx) {
  if (object.uses > 0 && object.repeat && DOCUMENTS[object.id]) return true;
  if (object.done && !object.repeat) return false;
  return conditionMatches(object.when, ctx);
}

const POINTER_PICK_RADIUS = 48;

export function chooseInteraction(
  candidates,
  x,
  y,
  look = null,
  previousKey = null,
) {
  const pointed = candidates.filter(
    (candidate) =>
      Number.isFinite(candidate.screenDistance) &&
      candidate.screenDistance <= POINTER_PICK_RADIUS,
  );
  const pool = pointed.length ? pointed : candidates;
  let best = null;
  let bestScore = Infinity;
  for (const candidate of pool) {
    const dx = candidate.x - x,
      dy = candidate.y - y;
    const distance = Math.hypot(dx, dy);
    let score = pointed.length ? candidate.screenDistance : distance;
    if (!pointed.length && look && distance > 1e-6) {
      const dot = (dx * look.x + dy * look.y) / distance;
      score = (dot < 0.5 ? 1000 : 0) + (1 - dot) * 2 + distance * 0.15;
    }
    if (!pointed.length && Number.isFinite(candidate.screenDistance))
      score += candidate.screenDistance / 100;
    if (candidate.key === previousKey) score -= pointed.length ? 2 : 0.12;
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

// look — единичный вектор взгляда: объект в конусе взгляда (±60°) важнее
// просто ближайшего; без look — прежнее поведение по дистанции
export function nearestInteraction(
  interactions,
  x,
  y,
  ctx,
  radius = 2.1,
  look = null,
) {
  const candidates = interactions.objects.flatMap((object) => {
    if (object.action === "none" || !objectAvailable(object, ctx)) return [];
    if (Math.hypot(object.x - x, object.y - y) >= radius) return [];
    return [
      {
        key: `object:${object.id}`,
        value: object,
        x: object.x,
        y: object.y,
      },
    ];
  });
  return chooseInteraction(candidates, x, y, look)?.value || null;
}

export function performInteraction(interactions, object, ctx) {
  const output = { ok: false, events: [], questResults: [], commands: [] };
  if (!object || !objectAvailable(object, ctx)) return output;
  if (
    object.action === "toggleGenerator" &&
    !ctx.story.generatorOn &&
    ctx.story.generatorFuel <= 0 &&
    countItem(ctx.inv, "fuel") < 1
  ) {
    output.commands.push({ type: "missing", items: { fuel: 1 } });
    return output;
  }
  const cost = Object.entries(object.cost || {});
  if (!cost.every(([id, n]) => countItem(ctx.inv, id) >= n)) {
    output.commands.push({ type: "missing", items: object.cost });
    return output;
  }
  const grant = object.action === "loadVehicle" ? [] : object.items || [];
  if (grant.length && !fits(ctx.inv, grant)) {
    output.commands.push({ type: "full" });
    return output;
  }

  let vehicle = null;
  let trunk = null;
  if (object.repairVehicle || object.action === "loadVehicle") {
    vehicle = ctx.city.cars.find(
      (car) => car.storyId === (object.repairVehicle || "story_van"),
    );
    if (!vehicle) return output;
  }
  if (object.action === "loadVehicle") {
    openTrunk(vehicle);
    trunk = vehicle.trunk;
    const items = Object.entries(object.items || {});
    if (!items.every(([id, n]) => countItem(ctx.inv, id) >= n)) {
      output.commands.push({ type: "missing", items: object.items });
      return output;
    }
    if (!fits(trunk, items)) {
      output.commands.push({ type: "trunkFull" });
      return output;
    }
    for (const [id, n] of items) {
      removeItem(ctx.inv, id, n);
      addItem(trunk, id, n);
    }
    output.commands.push({ type: "vehicleLoaded", vehicle });
  }

  for (const [id, n] of cost) removeItem(ctx.inv, id, n);
  for (const [id, n] of grant) {
    addItem(ctx.inv, id, n);
    output.events.push({ type: "collect", data: { id, n } });
  }
  if (object.repairVehicle) {
    vehicle.wreck = false;
    vehicle.hp = 100;
    vehicle.fuel = Math.max(vehicle.fuel || 0, 6);
    vehicle.v = 0;
    output.commands.push({ type: "rebuildWorld" });
  }
  object.uses++;
  if (!object.repeat) object.done = true;
  if (object.unlock) object.unlocked = true;

  const effects = applyStoryEffects(
    ctx.story,
    { flag: object.flag, clue: object.clue, project: object.project },
    ctx,
  );
  output.questResults.push(...effects.questResults);
  output.commands.push(...effects.commands);
  if (object.noise)
    output.commands.push({ type: "noise", radius: object.noise });
  if (object.spawnGroup)
    output.commands.push({ type: "spawnGroup", id: object.spawnGroup });
  if (object.message)
    output.commands.push({ type: "message", text: object.message });

  if (object.action === "homeStorage")
    output.commands.push({ type: "homeStorage" });
  else if (object.action === "sleep") output.commands.push({ type: "sleep" });
  else if (object.action === "startSiege")
    output.commands.push({ type: "startSiege" });
  else if (object.action === "toggleGenerator") {
    if (!ctx.story.generatorOn && ctx.story.generatorFuel <= 0) {
      removeItem(ctx.inv, "fuel", 1);
      ctx.story.generatorFuel = 1;
    }
    ctx.story.generatorOn = !ctx.story.generatorOn;
    output.commands.push({ type: "generator", on: ctx.story.generatorOn });
  }

  const eventType = ["repair", "build", "loadVehicle"].includes(object.action)
    ? object.action === "loadVehicle"
      ? "load"
      : object.action
    : "interact";
  if (!["homeStorage", "sleep", "toggleGenerator"].includes(object.action))
    output.events.push({ type: eventType, data: { target: object.id } });
  if (DOCUMENTS[object.id])
    output.commands.push({ type: "readDocument", id: object.id });
  output.ok = true;
  return output;
}

// Единичный вектор взгляда: от курсора (если активен) или от направления
// персонажа. Перенесено из main.js (этап 90) без изменения поведения.
export function lookVectorFrom(ctx) {
  const { mouse, cam, W, H, zoom, player } = ctx;
  if (mouse.active) {
    const camS = w2s(cam.x, cam.y);
    const a = screenToWorld(mouse.x, mouse.y, camS, W, H, zoom);
    const dx = a.x - player.x,
      dy = a.y - player.y;
    const n = Math.hypot(dx, dy) || 1;
    return { x: dx / n, y: dy / n };
  }
  const v = {
    right: [1, -1],
    left: [-1, 1],
    down: [1, 1],
    up: [-1, -1],
  }[player.dir || "right"];
  return { x: v[0] * Math.SQRT1_2, y: v[1] * Math.SQRT1_2 };
}

// Сбор кандидатов взаимодействия и выбор цели (взгляд/курсор/гистерезис).
// ctx: player, cam, W, H, zoom, mouse, city, loot, mods, veh, npcs, survivors,
// camps, interactions, frameState, campaign. Перенесено из main.js (этап 90).
export function collectInteractionTarget(ctx, nearC) {
  const {
    player,
    cam,
    W,
    H,
    zoom,
    mouse,
    city,
    loot,
    mods,
    veh,
    npcs,
    survivors,
    camps,
    interactions,
    frameState,
    campaign,
  } = ctx;
  function storyVoiceNearby(npc) {
    for (const lock of city.storyLocks || []) {
      const object = interactions.objects.find((o) => o.id === lock.id);
      if (!object || object.unlocked) continue;
      const building = city.buildings.find((b) => b.id === lock.buildingId);
      if (!building) continue;
      const x = building.x + (lock.x1 + lock.x2) / 2;
      const y = building.y + (lock.y1 + lock.y2) / 2;
      if (
        Math.hypot(npc.x - x, npc.y - y) < 2 &&
        Math.hypot(player.x - x, player.y - y) < 2.2
      )
        return true;
    }
    return false;
  }

  const candidates = [];
  const add = (kind, value, key = `${kind}:${value.id}`) => {
    if (
      ctx.visibility &&
      ["npc", "survivor", "car", "object", "loot"].includes(kind) &&
      !ctx.visibility.isVisible(value, player.floor || 0) &&
      !(kind === "npc" && storyVoiceNearby(value))
    )
      return;
    const height =
      kind === "npc" || kind === "survivor"
        ? 1
        : kind === "loot" || kind === "window"
          ? 0.5
          : kind === "object" && value.kind === "radio"
            ? value.spriteHeight || 0.55
            : kind === "object" && value.kind === "door"
              ? 1
              : 0;
    const point = w2s(value.x, value.y, height);
    const camS = w2s(cam.x, cam.y);
    const screenDistance = mouse.active
      ? Math.hypot(
          (point.x - camS.x) * zoom + W / 2 - mouse.x,
          (point.y - camS.y) * zoom + H / 2 - mouse.y,
        )
      : null;
    candidates.push({
      kind,
      value,
      key,
      x: value.x,
      y: value.y,
      screenDistance,
    });
  };
  for (const object of interactions.objects)
    if (
      object.action !== "none" &&
      objectAvailable(object, campaign.context()) &&
      Math.hypot(object.x - player.x, object.y - player.y) < 2.1
    )
      add("object", object);
  for (const npc of npcs)
    if (!npc.hidden && Math.hypot(npc.x - player.x, npc.y - player.y) < 2.2)
      add("npc", npc);
  if (!nearC)
    for (const survivor of survivors)
      if (
        !survivor.hidden &&
        survivor.state === "stranded" &&
        Math.hypot(survivor.x - player.x, survivor.y - player.y) < 2.2
      )
        add("survivor", survivor);
  if (nearC) {
    const contents = loot.opened.has(nearC.id)
      ? loot.opened.get(nearC.id)
      : containerItems(nearC, mods.lootBonus);
    if (contents.some((s) => s)) add("loot", nearC, `loot:${nearC.id}`);
  }
  if (!veh.inCar) {
    const car =
      nearestCar(city, player.x, player.y, 3, (item) => !item.wreck) ||
      nearestCar(city, player.x, player.y, 3);
    if (car) add("car", car, `car:${car.vid}`);
  }
  const ib = frameState.insideB;
  const stairs = ib && getInterior(city, ib).stairs;
  if (stairs) {
    const value = {
      id: ib.id,
      x: ib.x + stairs.x + stairs.w / 2,
      y: ib.y + stairs.y + stairs.h / 2,
      building: ib,
    };
    if (Math.hypot(player.x - value.x, player.y - value.y) < 2.2)
      add("stairs", value, `stairs:${ib.id}`);
  }
  const window = frameState.windowNear;
  if (window?.broken)
    add(
      "window",
      { ...window, id: `${window.bid}:${window.key}` },
      `window:${window.bid}:${window.key}`,
    );
  if (!candidates.length && !veh.inCar) {
    const camp = campNear(camps, player.x, player.y);
    if (camp) add("camp", camp);
  }
  frameState.interaction = chooseInteraction(
    candidates,
    player.x,
    player.y,
    lookVectorFrom(ctx),
    frameState.interaction?.key,
  );
  interactions.nearest =
    frameState.interaction?.kind === "object"
      ? frameState.interaction.value
      : null;
  return frameState.interaction;
}
