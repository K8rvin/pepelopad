import { ENCOUNTER_CARD_MAP, ENCOUNTER_CARDS } from "../data/encounters.js";
import { mulberry32 } from "../core/rng.js";
import { addItem, countItem, removeItem } from "./inventory.js";
import { applyStoryEffects } from "./story.js";

export const ENCOUNTER_SAVE_VERSION = 1;
export const ENCOUNTER_LIMITS = Object.freeze({
  minDistance: 24,
  maxDistance: 60,
  cancelDistance: 110,
  initialCooldown: 45,
  cooldownAfter: 75,
  retryDelay: 4,
});

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function finite(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function decay(value, dt) {
  const remaining = Math.max(0, value - dt);
  return remaining < 1e-9 ? 0 : remaining;
}

function validSeed(value) {
  return typeof value === "string" || Number.isFinite(value) ? value : 1;
}

function hash(value) {
  const text = String(value);
  let result = 2166136261;
  for (let i = 0; i < text.length; i++) {
    result ^= text.charCodeAt(i);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

function rngFor(state) {
  return mulberry32(hash(`${state.seed}:${state.serial + 1}:${state.attempt}`));
}

function playerFrom(ctx) {
  return (
    ctx?.player ||
    (Number.isFinite(ctx?.x) && Number.isFinite(ctx?.y) ? ctx : null)
  );
}

function districtFrom(ctx, player) {
  return ctx?.district ?? ctx?.region ?? player?.district ?? player?.region;
}

function timeFrom(ctx) {
  if (Number.isFinite(ctx?.tod)) return ctx.tod;
  if (Number.isFinite(ctx?.time)) return ctx.time;
  if (Number.isFinite(ctx?.time?.hour)) return ctx.time.hour;
  return ctx?.survival?.tod;
}

function hourMatches(range, hour) {
  if (!range) return true;
  if (!Number.isFinite(hour)) return false;
  const value = ((hour % 24) + 24) % 24;
  const from = ((range.from % 24) + 24) % 24;
  const to = ((range.to % 24) + 24) % 24;
  return from <= to ? value >= from && value < to : value >= from || value < to;
}

function questDone(ctx, id) {
  return (
    ctx?.quests?.done?.includes(id) ||
    ctx?.quests?.states?.[id] === "done" ||
    ctx?.completedQuests?.includes(id)
  );
}

function questActive(ctx, id) {
  return ctx?.quests?.states?.[id] === "active";
}

export function encounterConditionsMatch(card, ctx) {
  const player = playerFrom(ctx);
  const when = card.when || {};
  if (when.districts && !when.districts.includes(districtFrom(ctx, player)))
    return false;
  if (!hourMatches(when.time, timeFrom(ctx))) return false;
  if (when.questDone && !questDone(ctx, when.questDone)) return false;
  if (when.questActive && !questActive(ctx, when.questActive)) return false;
  if (when.questNotDone && questDone(ctx, when.questNotDone)) return false;
  if (when.flag && !ctx?.story?.flags?.[when.flag]) return false;
  if (when.notFlag && ctx?.story?.flags?.[when.notFlag]) return false;
  const noise = finite(ctx?.noise ?? player?.noise, 0);
  if (when.minNoise !== undefined && noise < when.minNoise) return false;
  if (when.maxNoise !== undefined && noise > when.maxNoise) return false;
  return true;
}

function cardCompleted(state, cardId) {
  const prefix = `encounter:${cardId}:`;
  return state.completed.some((id) => id.startsWith(prefix));
}

function cardAvailable(state, card, ctx) {
  return (
    !cardCompleted(state, card.id) &&
    finite(state.cooldowns.cards[card.id]) <= 0 &&
    encounterConditionsMatch(card, ctx)
  );
}

function pickCard(cards, rng) {
  const total = cards.reduce((sum, card) => sum + finite(card.weight, 1), 0);
  let roll = rng() * total;
  for (const card of cards) {
    roll -= finite(card.weight, 1);
    if (roll < 0) return card;
  }
  return cards[cards.length - 1];
}

function viewAngle(ctx, player) {
  if (Number.isFinite(ctx?.camera?.angle)) return ctx.camera.angle;
  if (Number.isFinite(ctx?.camera?.heading)) return ctx.camera.heading;
  if (Number.isFinite(player?.angle)) return player.angle;
  if (Number.isFinite(player?.heading)) return player.heading;
  return 0;
}

function insideBounds(point, bounds) {
  return (
    bounds &&
    point.x >= bounds.minX &&
    point.x <= bounds.maxX &&
    point.y >= bounds.minY &&
    point.y <= bounds.maxY
  );
}

function positionAllowed(point, ctx) {
  if (ctx?.canSpawnAt && !ctx.canSpawnAt(point)) return false;
  if (ctx?.isVisible?.(point)) return false;
  if (insideBounds(point, ctx?.camera?.visibleBounds)) return false;
  if (insideBounds(point, ctx?.camera?.bounds)) return false;
  return true;
}

function findPosition(state, ctx, card, rng) {
  const player = playerFrom(ctx);
  const facing = viewAngle(ctx, player);
  for (let i = 0; i < 18; i++) {
    const angle = facing + Math.PI + (rng() - 0.5) * Math.PI * 0.9;
    const distance =
      ENCOUNTER_LIMITS.minDistance +
      rng() * (ENCOUNTER_LIMITS.maxDistance - ENCOUNTER_LIMITS.minDistance);
    const point = {
      x: Math.round((player.x + Math.cos(angle) * distance) * 1000) / 1000,
      y: Math.round((player.y + Math.sin(angle) * distance) * 1000) / 1000,
      floor: finite(player.floor, 0),
    };
    const actualDistance = Math.hypot(point.x - player.x, point.y - player.y);
    if (
      actualDistance < ENCOUNTER_LIMITS.minDistance ||
      actualDistance > ENCOUNTER_LIMITS.maxDistance
    )
      continue;
    const toward = Math.atan2(point.y - player.y, point.x - player.x);
    if (Math.cos(toward - facing) > 0) continue;
    if (positionAllowed(point, ctx)) return point;
  }
  return null;
}

function materializeSpawns(active, descriptors) {
  return (descriptors || []).map((descriptor) => {
    const { at = [0, 0], ...data } = clone(descriptor);
    return {
      ...data,
      id: `${active.id}:${descriptor.id}`,
      localId: descriptor.id,
      encounterId: active.id,
      x: active.x + finite(at[0]),
      y: active.y + finite(at[1]),
      floor: active.floor,
    };
  });
}

function spawnEvent(active) {
  return {
    type: "spawn",
    encounter: clone(active),
    spawns: clone(active.spawns),
  };
}

function readyEvent(active) {
  return {
    type: "ready",
    encounter: clone(active),
    dialogue: clone(ENCOUNTER_CARD_MAP[active.cardId].dialogue),
  };
}

function setResolutionCooldown(state, card) {
  state.cooldowns.global = ENCOUNTER_LIMITS.cooldownAfter;
  state.cooldowns.cards[card.id] = finite(
    card.cooldown,
    ENCOUNTER_LIMITS.cooldownAfter,
  );
  state.scanIn = 0;
}

function scheduleAfter(state, active, choiceId, after) {
  if (!after || typeof after !== "object") return;
  state.scheduled.push({
    id: `${active.id}:after:${choiceId}`,
    cardId: active.cardId,
    choiceId,
    remaining: Math.max(0.1, finite(after.delay, 30)),
    message: after.message || null,
    effects: clone(after.effects || {}),
    spawns: materializeSpawns(active, after.spawn),
    marker: after.marker
      ? {
          x: active.x + finite(after.marker.at?.[0]),
          y: active.y + finite(after.marker.at?.[1]),
          name: after.marker.name || active.name,
        }
      : null,
  });
}

export function cancelEncounter(state, reason = "cancelled") {
  if (!state.active) return null;
  const active = state.active;
  const card = ENCOUNTER_CARD_MAP[active.cardId];
  state.active = null;
  setResolutionCooldown(state, card);
  state.attempt++;
  return {
    type: "cancel",
    encounterId: active.id,
    cardId: active.cardId,
    reason,
    despawn: active.spawns.map((spawn) => spawn.id),
  };
}

export function completeEncounter(state, outcome = {}) {
  if (!state.active || state.outcomes[state.active.id]) return null;
  const active = state.active;
  const card = ENCOUNTER_CARD_MAP[active.cardId];
  if (!state.completed.includes(active.id)) state.completed.push(active.id);
  state.outcomes[active.id] = {
    card: active.cardId,
    choiceId: outcome.choiceId || null,
    message: outcome.message || null,
    effects: clone(outcome.effects || {}),
  };
  state.active = null;
  setResolutionCooldown(state, card);
  state.attempt++;
  return {
    type: "complete",
    encounterId: active.id,
    cardId: active.cardId,
    outcome: clone(state.outcomes[active.id]),
  };
}

export function updateEncounters(state, dt, ctx = {}) {
  if (!(dt > 0) || !Number.isFinite(dt)) return [];
  state.elapsed += dt;
  state.cooldowns.global = decay(state.cooldowns.global, dt);
  state.scanIn = decay(state.scanIn, dt);
  for (const [id, value] of Object.entries(state.cooldowns.cards))
    state.cooldowns.cards[id] = decay(value, dt);
  const scheduledEvents = [];
  for (const scheduled of state.scheduled) {
    scheduled.remaining = decay(scheduled.remaining, dt);
    if (scheduled.remaining <= 0)
      scheduledEvents.push({ type: "scheduled", ...clone(scheduled) });
  }
  if (scheduledEvents.length) {
    const ids = new Set(scheduledEvents.map((event) => event.id));
    state.scheduled = state.scheduled.filter(
      (scheduled) => !ids.has(scheduled.id),
    );
    return scheduledEvents;
  }

  const player = playerFrom(ctx);
  if (state.active) {
    if (
      player &&
      Math.hypot(player.x - state.active.x, player.y - state.active.y) >
        ENCOUNTER_LIMITS.cancelDistance
    )
      return [cancelEncounter(state, "distance")];
    return [];
  }
  if (!player || state.cooldowns.global > 0 || state.scanIn > 0) return [];

  const eligible = ENCOUNTER_CARDS.filter((card) =>
    cardAvailable(state, card, ctx),
  );
  if (!eligible.length) {
    state.scanIn = ENCOUNTER_LIMITS.retryDelay;
    return [];
  }

  const rng = rngFor(state);
  const card = pickCard(eligible, rng);
  const position = findPosition(state, ctx, card, rng);
  if (!position) {
    state.attempt++;
    state.scanIn = ENCOUNTER_LIMITS.retryDelay;
    return [];
  }

  state.serial++;
  const active = {
    id: `encounter:${card.id}:${state.serial}`,
    cardId: card.id,
    name: card.name,
    status: "ready",
    x: position.x,
    y: position.y,
    floor: position.floor,
    createdAt: state.elapsed,
    spawns: [],
  };
  active.spawns = materializeSpawns(active, card.spawn);
  state.active = active;
  return [spawnEvent(active), readyEvent(active)];
}

function missingItems(inv, items) {
  const missing = {};
  for (const [id, n] of Object.entries(items || {})) {
    if (!Number.isInteger(n) || n <= 0 || countItem(inv, id) < n)
      missing[id] = Math.max(0, n - countItem(inv, id));
  }
  return missing;
}

function cloneInventory(inv) {
  return {
    ...inv,
    slots: inv.slots.map((slot) => (slot ? { ...slot } : null)),
  };
}

function preflightInventory(inv, effects) {
  if (!inv?.slots || !Number.isFinite(inv.size))
    return { ok: false, reason: "missing_inventory" };
  const missing = missingItems(inv, effects.takeItems);
  if (Object.keys(missing).length)
    return { ok: false, reason: "missing_items", missing };

  const simulated = cloneInventory(inv);
  for (const [id, n] of Object.entries(effects.takeItems || {}))
    removeItem(simulated, id, n);
  const unfit = {};
  for (const [id, n] of effects.items || []) {
    const left = addItem(simulated, id, n);
    if (left) unfit[id] = left;
  }
  if (Object.keys(unfit).length)
    return { ok: false, reason: "inventory_full", unfit };
  return { ok: true };
}

function contextProblem(effects, ctx) {
  if ((effects.flag || effects.flags) && !ctx.story?.flags)
    return "missing_story";
  if (effects.trust && !Array.isArray(ctx.camps)) return "missing_camps";
  if (effects.startQuest) {
    if (!ctx.quests || !ctx.questDefs) return "missing_quests";
    if (!ctx.questDefs.some((quest) => quest.id === effects.startQuest))
      return "unknown_quest";
  }
  return null;
}

export function chooseEncounter(state, choiceId, ctx = {}) {
  const active = state.active;
  if (!active) return { ok: false, reason: "no_active" };
  if (state.outcomes[active.id] || state.completed.includes(active.id))
    return { ok: false, reason: "already_completed", encounterId: active.id };
  const card = ENCOUNTER_CARD_MAP[active.cardId];
  const choice = card.dialogue.choices.find((entry) => entry.id === choiceId);
  if (!choice)
    return { ok: false, reason: "unknown_choice", encounterId: active.id };
  const effects = choice.effects || {};
  const problem = contextProblem(effects, ctx);
  if (problem) return { ok: false, reason: problem, encounterId: active.id };
  if (effects.items || effects.takeItems) {
    const inventory = preflightInventory(ctx.inv, effects);
    if (!inventory.ok)
      return { ...inventory, encounterId: active.id, choiceId };
  }

  const output = applyStoryEffects(ctx.story, effects, ctx);
  const commands = output.commands.map((command) => {
    if (command.type !== "follow") return command;
    const spawn = active.spawns.find(
      (entry) => entry.localId === command.id || entry.id === command.id,
    );
    return { ...command, id: spawn?.id || command.id };
  });
  if (effects.message)
    commands.push({ type: "message", text: effects.message });
  const consequenceSpawns = materializeSpawns(active, effects.spawn);
  const outcome = {
    choiceId,
    message: effects.message || null,
    effects: clone(effects),
  };
  const complete = completeEncounter(state, outcome);
  scheduleAfter(state, active, choiceId, effects.after);
  const events = [];
  if (consequenceSpawns.length)
    events.push({
      type: "spawn",
      encounterId: active.id,
      cause: "choice",
      choiceId,
      spawns: consequenceSpawns,
    });
  events.push(complete);
  return {
    ok: true,
    encounterId: active.id,
    cardId: active.cardId,
    choiceId,
    outcome: clone(state.outcomes[active.id]),
    commands,
    questResults: output.questResults,
    events,
  };
}

export function serializeEncounters(state) {
  return clone({
    version: ENCOUNTER_SAVE_VERSION,
    seed: state.seed,
    active: state.active,
    cooldowns: state.cooldowns,
    completed: state.completed,
    outcomes: state.outcomes,
    scheduled: state.scheduled,
    serial: state.serial,
    elapsed: state.elapsed,
    attempt: state.attempt,
    scanIn: state.scanIn,
  });
}

function validEncounterId(id) {
  if (typeof id !== "string") return null;
  const match = /^encounter:([a-z_]+):([1-9]\d*)$/.exec(id);
  if (!match || !ENCOUNTER_CARD_MAP[match[1]]) return null;
  return { cardId: match[1], serial: Number(match[2]) };
}

function restoreActive(data) {
  if (!data || typeof data !== "object") return null;
  const parsed = validEncounterId(data.id);
  if (!parsed || parsed.cardId !== data.cardId) return null;
  if (![data.x, data.y].every(Number.isFinite)) return null;
  const card = ENCOUNTER_CARD_MAP[parsed.cardId];
  const active = {
    id: data.id,
    cardId: parsed.cardId,
    name: card.name,
    status: "ready",
    x: data.x,
    y: data.y,
    floor: finite(data.floor, 0),
    createdAt: finite(data.createdAt, 0),
    spawns: [],
  };
  active.spawns = materializeSpawns(active, card.spawn);
  return active;
}

export function restoreEncounters(state, data) {
  state.active = null;
  state.cooldowns = { global: ENCOUNTER_LIMITS.initialCooldown, cards: {} };
  state.completed = [];
  state.outcomes = {};
  state.scheduled = [];
  state.serial = 0;
  state.elapsed = 0;
  state.attempt = 0;
  state.scanIn = 0;
  if (!data || typeof data !== "object") return [];
  state.seed = validSeed(data.seed);
  state.cooldowns.global = Math.max(
    0,
    finite(data.cooldowns?.global, ENCOUNTER_LIMITS.initialCooldown),
  );
  for (const card of ENCOUNTER_CARDS) {
    const value = data.cooldowns?.cards?.[card.id];
    if (Number.isFinite(value) && value > 0)
      state.cooldowns.cards[card.id] = value;
  }
  for (const id of Array.isArray(data.completed) ? data.completed : []) {
    const parsed = validEncounterId(id);
    if (parsed && !state.completed.includes(id)) {
      state.completed.push(id);
      state.serial = Math.max(state.serial, parsed.serial);
    }
  }
  if (data.outcomes && typeof data.outcomes === "object") {
    for (const [id, outcome] of Object.entries(data.outcomes)) {
      const parsed = validEncounterId(id);
      if (!parsed || !outcome || typeof outcome !== "object") continue;
      state.outcomes[id] = clone(outcome);
      if (!state.completed.includes(id)) state.completed.push(id);
      state.serial = Math.max(state.serial, parsed.serial);
    }
  }
  for (const saved of Array.isArray(data.scheduled) ? data.scheduled : []) {
    if (!saved || typeof saved.id !== "string") continue;
    const [encounterId, marker] = saved.id.split(":after:");
    const parsed = validEncounterId(encounterId);
    if (
      !parsed ||
      !marker ||
      !state.completed.includes(encounterId) ||
      !state.outcomes[encounterId]
    )
      continue;
    state.scheduled.push({
      id: saved.id,
      cardId: parsed.cardId,
      choiceId: String(saved.choiceId || marker),
      remaining: Math.max(0, finite(saved.remaining, 0)),
      message: saved.message || null,
      effects: clone(saved.effects || {}),
      spawns: clone(saved.spawns || []),
      marker: clone(saved.marker || null),
    });
  }
  state.serial = Math.max(state.serial, Math.floor(finite(data.serial, 0)));
  state.elapsed = Math.max(0, finite(data.elapsed, 0));
  state.attempt = Math.max(0, Math.floor(finite(data.attempt, 0)));
  state.scanIn = Math.max(0, finite(data.scanIn, 0));
  const active = restoreActive(data.active);
  if (
    active &&
    !state.completed.includes(active.id) &&
    !state.outcomes[active.id]
  ) {
    const parsed = validEncounterId(active.id);
    state.serial = Math.max(state.serial, parsed.serial);
    state.active = active;
    return [spawnEvent(active), readyEvent(active)];
  }
  return [];
}

export function createEncounters(seed = 1, saved = null) {
  const state = {
    seed: validSeed(seed),
    active: null,
    cooldowns: { global: ENCOUNTER_LIMITS.initialCooldown, cards: {} },
    completed: [],
    outcomes: {},
    scheduled: [],
    serial: 0,
    elapsed: 0,
    attempt: 0,
    scanIn: 0,
  };
  state.update = (dt, ctx) => updateEncounters(state, dt, ctx);
  state.choose = (choiceId, ctx) => chooseEncounter(state, choiceId, ctx);
  state.complete = (outcome) => completeEncounter(state, outcome);
  state.cancel = (reason) => cancelEncounter(state, reason);
  state.serialize = () => serializeEncounters(state);
  state.restore = (data) => restoreEncounters(state, data);
  if (saved) restoreEncounters(state, saved);
  return state;
}
