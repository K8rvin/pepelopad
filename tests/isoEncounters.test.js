import { describe, expect, it } from "vitest";
import {
  ENCOUNTER_CARDS,
  ENCOUNTER_CARD_MAP,
} from "../src/iso/data/encounters.js";
import {
  createEncounters,
  ENCOUNTER_LIMITS,
  encounterConditionsMatch,
} from "../src/iso/systems/encounters.js";
import {
  addItem,
  countItem,
  createInventory,
} from "../src/iso/systems/inventory.js";
import { ITEMS } from "../src/iso/data/items.js";
import { ZTYPES } from "../src/iso/data/zombies.js";
import { ALL_QUESTS } from "../src/iso/data/quests.js";
import { CAMPS } from "../src/iso/data/camps.js";

const REQUIRED_CARDS = [
  "locked_survivor",
  "injured_motorist",
  "marauder_cache",
  "radio_call",
  "barricaded_house",
  "lost_companion",
  "trader_request",
  "false_safety",
];
const QUEST_IDS = new Set(ALL_QUESTS.map((quest) => quest.id));
const CAMP_IDS = new Set(CAMPS.map((camp) => camp.id));
const STOCK = [
  "wood",
  "scrap",
  "cloth",
  "can",
  "meds",
  "fuel",
  "part",
  "arrow",
  "ammo",
  "battery",
  "antibiotics",
  "molotov",
];

function context(overrides = {}) {
  const inv = createInventory(60);
  for (const id of STOCK) addItem(inv, id, 30);
  return {
    player: { x: 100, y: 80, floor: 0, angle: 0, noise: 0.2 },
    camera: { angle: 0 },
    district: "residential",
    tod: 12,
    noise: 0.2,
    inv,
    quests: {
      done: ["m01", "m02", "m03", "m04", "m05"],
      states: {},
      pendingRewards: [],
    },
    questDefs: ALL_QUESTS,
    story: { flags: {} },
    camps: [
      { id: "park", trust: 10 },
      { id: "motel", trust: 10 },
      { id: "school", trust: 10 },
    ],
    ...overrides,
  };
}

function suitableContext(card, overrides = {}) {
  const from = card.when.time.from;
  const to = card.when.time.to;
  const tod = from <= to ? (from + to) / 2 : (from + 1) % 24;
  return context({
    district: card.when.districts[0],
    tod,
    noise: card.when.minNoise ?? 0.2,
    ...overrides,
  });
}

function forceCard(state, cardId, overrides = {}) {
  const card = ENCOUNTER_CARD_MAP[cardId];
  for (const other of ENCOUNTER_CARDS)
    if (other.id !== cardId) state.cooldowns.cards[other.id] = 10000;
  state.cooldowns.global = 0;
  state.scanIn = 0;
  const ctx = suitableContext(card, overrides);
  const events = state.update(0.1, ctx);
  expect(events.map((event) => event.type)).toEqual(["spawn", "ready"]);
  expect(state.active?.cardId).toBe(cardId);
  return { ctx, events, active: state.active };
}

function descriptors(card) {
  return [
    ...card.spawn,
    ...card.dialogue.choices.flatMap((choice) => choice.effects.spawn || []),
  ];
}

describe("данные карточек встреч", () => {
  it("содержит весь первый набор, русские тексты и валидные ссылки", () => {
    expect(ENCOUNTER_CARDS.map((card) => card.id)).toEqual(
      expect.arrayContaining(REQUIRED_CARDS),
    );
    expect(new Set(ENCOUNTER_CARDS.map((card) => card.id)).size).toBe(
      ENCOUNTER_CARDS.length,
    );
    for (const card of ENCOUNTER_CARDS) {
      expect(card.name).toMatch(/[А-Яа-яЁё]/);
      expect(QUEST_IDS.has(card.when.questDone)).toBe(true);
      expect(card.dialogue.title).toMatch(/[А-Яа-яЁё]/);
      expect(card.dialogue.lines.length).toBeGreaterThanOrEqual(2);
      for (const line of card.dialogue.lines)
        expect(line).toMatch(/[А-Яа-яЁё]/);
      for (const descriptor of descriptors(card)) {
        expect(["npc", "object", "zombie", "loot", "car"]).toContain(
          descriptor.kind,
        );
        expect(descriptor.id).toBeTruthy();
        expect(descriptor.at).toHaveLength(2);
        if (descriptor.kind === "npc")
          expect(descriptor.name).toMatch(/[А-Яа-яЁё]/);
        if (descriptor.kind === "zombie")
          expect(ZTYPES[descriptor.zombieType]).toBeTruthy();
        for (const [id] of descriptor.items || [])
          expect(ITEMS[id]).toBeTruthy();
      }
    }
  });

  it("каждая карточка имеет решения с риском и проверяемым последствием", () => {
    for (const card of ENCOUNTER_CARDS) {
      expect(card.dialogue.choices.length).toBeGreaterThanOrEqual(2);
      const ids = new Set();
      for (const choice of card.dialogue.choices) {
        expect(ids.has(choice.id)).toBe(false);
        ids.add(choice.id);
        expect(choice.text).toMatch(/[А-Яа-яЁё]/);
        expect(choice.risk).toMatch(/[А-Яа-яЁё]/);
        const effects = choice.effects;
        expect(effects).toBeTruthy();
        expect(
          effects.flag ||
            effects.message ||
            effects.items ||
            effects.follow ||
            effects.spawn,
        ).toBeTruthy();
        for (const [id, n] of effects.items || []) {
          expect(ITEMS[id]).toBeTruthy();
          expect(n).toBeGreaterThan(0);
        }
        for (const [id, n] of Object.entries(effects.takeItems || {})) {
          expect(ITEMS[id]).toBeTruthy();
          expect(n).toBeGreaterThan(0);
        }
        if (effects.trust) expect(CAMP_IDS.has(effects.trust.camp)).toBe(true);
        if (effects.startQuest)
          expect(QUEST_IDS.has(effects.startQuest)).toBe(true);
        if (effects.follow)
          expect(card.spawn.some((spawn) => spawn.id === effects.follow)).toBe(
            true,
          );
      }
    }
  });
});

describe("детерминированный выбор и появление", () => {
  it("одинаковый seed повторяет карточку, serial, позицию и дескрипторы", () => {
    const a = createEncounters(7341);
    const b = createEncounters(7341);
    const ctxA = context();
    const ctxB = context();
    const eventsA = a.update(45, ctxA);
    const eventsB = b.update(45, ctxB);
    expect(eventsA).toEqual(eventsB);
    expect(a.active).toEqual(b.active);
    expect(a.active.id).toMatch(/^encounter:[a-z_]+:1$/);
    expect(a.serialize()).toEqual(b.serialize());
  });

  it("не создаёт встречи на старте и возвращает spawn/ready только один раз", () => {
    const state = createEncounters(9);
    const ctx = context();
    expect(state.update(0, ctx)).toEqual([]);
    expect(state.update(44.9, ctx)).toEqual([]);
    expect(state.active).toBeNull();
    const events = state.update(0.1, ctx);
    expect(events.map((event) => event.type)).toEqual(["spawn", "ready"]);
    expect(events[1].dialogue.choices.length).toBeGreaterThanOrEqual(2);
    const id = state.active.id;
    expect(state.update(1000, ctx)).toEqual([]);
    expect(state.active.id).toBe(id);
    expect(state.completed).toEqual([]);
  });

  it("якорь каждой карточки находится на 24–60 м и не перед камерой", () => {
    for (const cardId of REQUIRED_CARDS) {
      const state = createEncounters(42);
      const { ctx, active } = forceCard(state, cardId);
      const distance = Math.hypot(
        active.x - ctx.player.x,
        active.y - ctx.player.y,
      );
      expect(distance).toBeGreaterThanOrEqual(ENCOUNTER_LIMITS.minDistance);
      expect(distance).toBeLessThanOrEqual(ENCOUNTER_LIMITS.maxDistance);
      const toward = Math.atan2(
        active.y - ctx.player.y,
        active.x - ctx.player.x,
      );
      expect(Math.cos(toward - ctx.camera.angle)).toBeLessThanOrEqual(0);
      for (const spawn of active.spawns) {
        expect(spawn.id).toBe(`${active.id}:${spawn.localId}`);
        expect(spawn.encounterId).toBe(active.id);
      }
    }
  });

  it("не обходит видимость и отсутствие подходящей точки", () => {
    const state = createEncounters(42);
    const ctx = context({
      isVisible: () => true,
      canSpawnAt: () => true,
    });
    expect(state.update(45, ctx)).toEqual([]);
    expect(state.active).toBeNull();
    expect(state.update(100, ctx)).toEqual([]);
    expect(state.active).toBeNull();

    const blocked = createEncounters(42);
    const blockedCtx = context({ canSpawnAt: () => false });
    expect(blocked.update(45, blockedCtx)).toEqual([]);
    expect(blocked.active).toBeNull();
  });
});

describe("условия, кулдауны и единственная активная встреча", () => {
  it("проверяет район, время, квест и шум, включая ночной диапазон", () => {
    const card = ENCOUNTER_CARD_MAP.radio_call;
    const ctx = suitableContext(card);
    expect(encounterConditionsMatch(card, ctx)).toBe(true);
    expect(encounterConditionsMatch(card, { ...ctx, district: "park" })).toBe(
      false,
    );
    expect(encounterConditionsMatch(card, { ...ctx, tod: 12 })).toBe(false);
    expect(
      encounterConditionsMatch(card, {
        ...ctx,
        quests: { ...ctx.quests, done: ["m01"] },
      }),
    ).toBe(false);
    expect(encounterConditionsMatch(card, { ...ctx, tod: 2 })).toBe(true);
    expect(encounterConditionsMatch(card, { ...ctx, tod: 23 })).toBe(true);

    const noisy = ENCOUNTER_CARD_MAP.marauder_cache;
    const noisyCtx = suitableContext(noisy, { noise: 0 });
    expect(encounterConditionsMatch(noisy, noisyCtx)).toBe(false);
    expect(encounterConditionsMatch(noisy, { ...noisyCtx, noise: 0.3 })).toBe(
      true,
    );
  });

  it("не выбирает карточку при неподходящих условиях района и квеста", () => {
    const state = createEncounters(11);
    const ctx = suitableContext(ENCOUNTER_CARD_MAP.locked_survivor, {
      district: "commercial",
    });
    for (const card of ENCOUNTER_CARDS)
      state.cooldowns.cards[card.id] = card.id === "locked_survivor" ? 0 : 1000;
    expect(state.update(45, ctx)).toEqual([]);
    expect(state.active).toBeNull();
    expect(state.update(4, { ...ctx, district: "residential" })).toHaveLength(
      2,
    );
  });

  it("отмена запускает кулдаун, а serial не используется повторно", () => {
    const state = createEncounters(12);
    const { ctx, active } = forceCard(state, "locked_survivor");
    const event = state.cancel("npc_dead");
    expect(event).toMatchObject({
      type: "cancel",
      encounterId: active.id,
      reason: "npc_dead",
    });
    expect(event.despawn).toEqual(active.spawns.map((spawn) => spawn.id));
    expect(state.active).toBeNull();
    expect(state.completed).toEqual([]);
    expect(state.update(239, ctx)).toEqual([]);
    expect(state.update(1, ctx)).toEqual([]);
    expect(state.update(3, ctx)).toHaveLength(2);
    expect(state.active.id).toBe("encounter:locked_survivor:2");
  });

  it("уход далеко отменяет активную встречу без результата и награды", () => {
    const state = createEncounters(12);
    const { ctx, active } = forceCard(state, "locked_survivor");
    ctx.player.x += ENCOUNTER_LIMITS.cancelDistance + 1;
    const events = state.update(0.1, ctx);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "cancel", reason: "distance" });
    expect(state.outcomes[active.id]).toBeUndefined();
    expect(state.completed).toEqual([]);
  });
});

describe("решения и атомарная цена", () => {
  it("все решения всех карточек завершаются последствием и не повторяются", () => {
    for (const card of ENCOUNTER_CARDS) {
      for (const choice of card.dialogue.choices) {
        const state = createEncounters(99);
        const { ctx, active } = forceCard(state, card.id);
        const result = state.choose(choice.id, ctx);
        expect(result.ok, `${card.id}:${choice.id}`).toBe(true);
        expect(state.active).toBeNull();
        expect(state.completed).toEqual([active.id]);
        expect(state.outcomes[active.id].choiceId).toBe(choice.id);
        expect(result.events.at(-1).type).toBe("complete");
        expect(
          result.commands.length > 0 ||
            result.events.some((event) => event.type === "spawn") ||
            Object.keys(ctx.story.flags).length > 0,
        ).toBe(true);
        const saved = JSON.stringify(state.serialize());
        expect(state.choose(choice.id, ctx)).toEqual({
          ok: false,
          reason: "no_active",
        });
        expect(JSON.stringify(state.serialize())).toBe(saved);
      }
    }
  });

  it("списывает цену, выдаёт награду и применяет story effects один раз", () => {
    const state = createEncounters(5);
    const { ctx, active } = forceCard(state, "trader_request");
    const antibiotics = countItem(ctx.inv, "antibiotics");
    const parts = countItem(ctx.inv, "part");
    const fuel = countItem(ctx.inv, "fuel");
    const trust = ctx.camps.find((camp) => camp.id === "motel").trust;
    const result = state.choose("rare_trade", ctx);
    expect(result.ok).toBe(true);
    expect(countItem(ctx.inv, "antibiotics")).toBe(antibiotics - 1);
    expect(countItem(ctx.inv, "part")).toBe(parts + 3);
    expect(countItem(ctx.inv, "fuel")).toBe(fuel + 4);
    expect(ctx.camps.find((camp) => camp.id === "motel").trust).toBe(trust + 6);
    expect(ctx.story.flags.enc_trader_rare_request).toBe(true);
    expect(result.commands.at(-1)).toMatchObject({ type: "message" });
    expect(state.outcomes[active.id].effects.takeItems).toEqual({
      antibiotics: 1,
    });
  });

  it("follow возвращает стабильный ID заспавненного NPC", () => {
    const state = createEncounters(5);
    const { ctx, active } = forceCard(state, "lost_companion");
    const result = state.choose("feed_companion", ctx);
    expect(result.commands).toContainEqual({
      type: "follow",
      id: `${active.id}:companion`,
    });
  });

  it("при нехватке ресурсов не выдаёт награду и не закрывает встречу", () => {
    const state = createEncounters(5);
    const { ctx, active } = forceCard(state, "radio_call");
    ctx.inv = createInventory(4);
    addItem(ctx.inv, "part", 0);
    const arrows = countItem(ctx.inv, "arrow");
    const result = state.choose("boost_radio", ctx);
    expect(result).toMatchObject({ ok: false, reason: "missing_items" });
    expect(result.missing.part).toBe(1);
    expect(countItem(ctx.inv, "arrow")).toBe(arrows);
    expect(ctx.story.flags.enc_radio_triangulated).toBeUndefined();
    expect(state.active.id).toBe(active.id);
    expect(state.completed).toEqual([]);
    expect(state.outcomes).toEqual({});

    addItem(ctx.inv, "part", 1);
    expect(state.choose("boost_radio", ctx).ok).toBe(true);
    expect(countItem(ctx.inv, "arrow")).toBe(arrows + 5);
  });

  it("полный рюкзак отклоняет выбор до списания, флага и награды", () => {
    const state = createEncounters(5);
    const { ctx, active } = forceCard(state, "false_safety");
    ctx.inv = createInventory(1);
    addItem(ctx.inv, "stone", 10);
    const before = JSON.stringify(ctx.inv);
    const result = state.choose("take_bait", ctx);
    expect(result).toMatchObject({
      ok: false,
      reason: "inventory_full",
      unfit: { can: 2 },
    });
    expect(JSON.stringify(ctx.inv)).toBe(before);
    expect(ctx.story.flags.enc_false_safety_bait).toBeUndefined();
    expect(state.active.id).toBe(active.id);
    expect(state.outcomes).toEqual({});
  });

  it("проверка места учитывает слот, освобождаемый ценой", () => {
    const state = createEncounters(5);
    const { ctx } = forceCard(state, "locked_survivor");
    ctx.inv = createInventory(1);
    addItem(ctx.inv, "scrap", 1);
    const result = state.choose("pick_lock", ctx);
    expect(result.ok).toBe(true);
    expect(countItem(ctx.inv, "scrap")).toBe(0);
    expect(countItem(ctx.inv, "can")).toBe(1);
  });

  it("неизвестный выбор не меняет состояние", () => {
    const state = createEncounters(5);
    const { ctx } = forceCard(state, "locked_survivor");
    const before = state.serialize();
    expect(state.choose("not_a_choice", ctx)).toMatchObject({
      ok: false,
      reason: "unknown_choice",
    });
    expect(state.serialize()).toEqual(before);
  });
});

describe("сохранение и повторные визиты", () => {
  it("восстанавливает активную встречу с теми же ID и без нового serial", () => {
    const original = createEncounters(81);
    const { active } = forceCard(original, "barricaded_house");
    const saved = JSON.parse(JSON.stringify(original.serialize()));
    const restored = createEncounters(999);
    const events = restored.restore(saved);
    expect(events.map((event) => event.type)).toEqual(["spawn", "ready"]);
    expect(restored.seed).toBe(81);
    expect(restored.active).toEqual(active);
    expect(restored.serial).toBe(original.serial);
    expect(restored.update(10, context())).toEqual([]);
    expect(original.update(10, context())).toEqual([]);
    expect(restored.serialize()).toEqual(original.serialize());
  });

  it("completed/outcomes переживают сейв и запрещают повторную карточку", () => {
    const original = createEncounters(81);
    const { ctx, active } = forceCard(original, "injured_motorist");
    expect(original.choose("bandage_motorist", ctx).ok).toBe(true);
    const restored = createEncounters(1, original.serialize());
    expect(restored.completed).toEqual([active.id]);
    expect(restored.outcomes[active.id].choiceId).toBe("bandage_motorist");
    restored.cooldowns.global = 0;
    restored.cooldowns.cards.injured_motorist = 0;
    restored.scanIn = 0;
    expect(
      restored.update(
        1000,
        suitableContext(ENCOUNTER_CARD_MAP.injured_motorist),
      ),
    ).toEqual([expect.objectContaining({ type: "scheduled" })]);
    expect(restored.active).toBeNull();
    expect(restored.completed).toEqual([active.id]);
  });

  it("outcome без completed всё равно блокирует повторную награду", () => {
    const state = createEncounters(81);
    const events = state.restore({
      seed: 81,
      serial: 4,
      outcomes: {
        "encounter:false_safety:4": {
          card: "false_safety",
          choiceId: "take_bait",
        },
      },
    });
    expect(events).toEqual([]);
    expect(state.completed).toEqual(["encounter:false_safety:4"]);
    expect(state.serial).toBe(4);
  });

  it("не восстанавливает активную встречу, если её outcome уже записан", () => {
    const state = createEncounters(81);
    const { ctx, active } = forceCard(state, "injured_motorist");
    state.choose("bandage_motorist", ctx);
    const saved = state.serialize();
    saved.active = active;
    const restored = createEncounters(81);
    expect(restored.restore(saved)).toEqual([]);
    expect(restored.active).toBeNull();
    expect(restored.completed).toEqual([active.id]);
  });

  it("внешнее complete идемпотентно, а смерть NPC не затрагивает кампанию", () => {
    const state = createEncounters(81);
    const { ctx, active } = forceCard(state, "locked_survivor");
    const quests = JSON.stringify(ctx.quests);
    const story = JSON.stringify(ctx.story);
    state.cancel("npc_dead");
    expect(JSON.stringify(ctx.quests)).toBe(quests);
    expect(JSON.stringify(ctx.story)).toBe(story);
    expect(state.complete()).toBeNull();

    const second = createEncounters(82);
    const { active: secondActive } = forceCard(second, "locked_survivor");
    const event = second.complete({ choiceId: "external" });
    expect(event.type).toBe("complete");
    expect(second.complete()).toBeNull();
    expect(second.completed).toHaveLength(1);
    expect(second.outcomes[secondActive.id]).toBeTruthy();
  });

  it("отбрасывает повреждённые и неизвестные записи", () => {
    const state = createEncounters(4);
    expect(
      state.restore({
        seed: 4,
        active: { id: "encounter:unknown:1", cardId: "unknown" },
        completed: ["bad", "encounter:unknown:2"],
        outcomes: { bad: { choiceId: "bad" } },
      }),
    ).toEqual([]);
    expect(state.active).toBeNull();
    expect(state.completed).toEqual([]);
    expect(state.outcomes).toEqual({});
  });
});

describe("отложенные последствия", () => {
  it("сохраняются после выбора, переживают restore и применяются один раз", () => {
    const state = createEncounters(99);
    const { ctx } = forceCard(state, "injured_motorist");
    const result = state.choose("bandage_motorist", ctx);
    expect(result.ok).toBe(true);
    expect(state.scheduled).toHaveLength(1);
    expect(state.scheduled[0].remaining).toBe(45);
    expect(state.update(44, ctx)).toEqual([]);

    const restored = createEncounters(1, state.serialize());
    expect(restored.scheduled).toHaveLength(1);
    const events = restored.update(2, ctx);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "scheduled",
      cardId: "injured_motorist",
      choiceId: "bandage_motorist",
      effects: {
        flag: "enc_motorist_returned",
        trust: { camp: "motel", n: 2 },
      },
    });
    expect(restored.scheduled).toEqual([]);
    expect(restored.update(2, ctx)).toEqual([]);
    expect(restored.completed).toEqual([result.encounterId]);
  });

  it("радиозов получает отложенную новую метку продолжения", () => {
    const choice = ENCOUNTER_CARD_MAP.radio_call.dialogue.choices.find(
      (entry) => entry.id === "answer_radio",
    );
    expect(choice.effects.after.delay).toBeGreaterThan(0);
    expect(choice.effects.after.marker.name).toBe("Второй радиосигнал");
  });
});
