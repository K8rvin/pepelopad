import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ITEMS } from "../src/iso/data/items.js";
import { ZTYPES } from "../src/iso/data/zombies.js";
import { WEAPONS } from "../src/iso/data/weapons.js";
import {
  addItem,
  countItem,
  createInventory,
  removeItem,
} from "../src/iso/systems/inventory.js";
import {
  createEquipment,
  damageEquipment,
  equip,
  EQUIPMENT_SLOTS,
  equipmentCapacity,
  equipmentMods,
  unequip,
} from "../src/iso/systems/equipment.js";
import {
  createCombat,
  initCombat,
  updateCombat,
} from "../src/iso/systems/combat.js";
import { appearanceTokens } from "../src/iso/render/equipment.js";

const gear = {
  test_head: {
    slot: "head",
    defense: 0.2,
    speedK: 1.2,
    insulation: 2,
    appearance: { token: "helmet", color: "#123456" },
  },
  test_head_alt: { slot: "head", defense: 0.1, appearance: "cap" },
  test_outer: { slot: "outer", defense: 0.3, speedK: 0.95 },
  test_body: { slot: "body", defense: 0.1, speedK: 0.5 },
  test_legs: { slot: "legs", defense: 0.05 },
  test_gloves: { slot: "gloves", defense: 0.05 },
  test_feet: { slot: "feet", speedK: 1.05 },
  test_accessory: { slot: "accessory", insulation: 1 },
  test_backpack: {
    slot: "backpack",
    carrySlots: 4,
    appearance: ["backpack", "bedroll"],
  },
  test_small_backpack: { slot: "backpack", carrySlots: 2 },
};

const originals = new Map();
beforeEach(() => {
  for (const [id, equipment] of Object.entries(gear)) {
    originals.set(id, ITEMS[id]);
    ITEMS[id] = { name: id, stack: 1, equipment };
  }
});

afterEach(() => {
  for (const [id, original] of originals) {
    if (original) ITEMS[id] = original;
    else delete ITEMS[id];
  }
  originals.clear();
});

function snapshot(inv, equipment) {
  return structuredClone({ inv, equipment });
}

describe("экипировка: экземпляры и слоты", () => {
  it("addItem создаёт отдельные экземпляры и сохраняет обычные стаки", () => {
    const inv = createInventory(3);
    expect(addItem(inv, "test_head", 2)).toBe(0);
    expect(inv.slots[0]).toMatchObject({ n: 1, condition: 100 });
    expect(inv.slots[1]).toMatchObject({ n: 1, condition: 100 });
    expect(inv.slots[0].instanceId).not.toBe(inv.slots[1].instanceId);
    expect(inv.nextInstanceId).toBe(3);
    addItem(inv, "can", 4);
    expect(inv.slots[2]).toEqual({ id: "can", n: 4 });
  });

  it("не расходует ID на предмет, который не поместился", () => {
    const inv = createInventory(1);
    expect(addItem(inv, "test_head", 2)).toBe(1);
    expect(inv.nextInstanceId).toBe(2);
    expect(countItem(inv, "test_head")).toBe(1);
  });

  it.each(EQUIPMENT_SLOTS)("надевает и снимает слот %s", (slot) => {
    const id = `test_${slot}`;
    const inv = createInventory(2);
    const equipment = createEquipment();
    addItem(inv, id, 1);
    const original = { ...inv.slots[0] };

    expect(equip(inv, equipment, 0, 2)).toBe(true);
    expect(equipment.slots[slot]).toEqual(original);
    expect(inv.slots.filter(Boolean)).toHaveLength(0);
    expect(inv.size).toBe(2 + (gear[id].carrySlots || 0));

    expect(unequip(inv, equipment, slot, 2)).toBe(true);
    expect(equipment.slots[slot]).toBeNull();
    expect(inv.slots[0]).toEqual(original);
    expect(inv.size).toBe(2);
  });

  it("отклоняет предмет без equipment без изменения состояния", () => {
    const inv = createInventory(1);
    const equipment = createEquipment();
    addItem(inv, "can", 1);
    const before = snapshot(inv, equipment);
    expect(equip(inv, equipment, 0, 1)).toBe(false);
    expect(snapshot(inv, equipment)).toEqual(before);
  });

  it("заменяет вещь в полном инвентаре без потери экземпляра", () => {
    const inv = createInventory(1);
    const equipment = createEquipment();
    addItem(inv, "test_head", 1);
    const old = { ...inv.slots[0], condition: 63 };
    inv.slots[0].condition = 63;
    expect(equip(inv, equipment, 0, 1)).toBe(true);
    addItem(inv, "test_head_alt", 1);
    const replacement = { ...inv.slots[0] };

    expect(equip(inv, equipment, 0, 1)).toBe(true);
    expect(equipment.slots.head).toEqual(replacement);
    expect(inv.slots[0]).toEqual(old);
    expect(inv.nextInstanceId).toBe(3);
  });

  it("не снимает вещь в полный инвентарь", () => {
    const inv = createInventory(1);
    const equipment = createEquipment();
    addItem(inv, "test_head", 1);
    equip(inv, equipment, 0, 1);
    addItem(inv, "can", 1);
    const before = snapshot(inv, equipment);
    expect(unequip(inv, equipment, "head", 1)).toBe(false);
    expect(snapshot(inv, equipment)).toEqual(before);
  });

  it("сохраняет condition и instanceId через повторные переносы", () => {
    const inv = createInventory(1);
    const equipment = createEquipment();
    addItem(inv, "test_head", 1);
    inv.slots[0].condition = 71;
    const original = { ...inv.slots[0] };

    equip(inv, equipment, 0, 1);
    damageEquipment(equipment);
    expect(equipment.slots.head.condition).toBe(70);
    unequip(inv, equipment, "head", 1);
    expect(inv.slots[0]).toEqual({ ...original, condition: 70 });
    equip(inv, equipment, 0, 1);
    expect(equipment.slots.head.instanceId).toBe(original.instanceId);
    expect(equipment.slots.head.condition).toBe(70);
  });
});

describe("экипировка: ёмкость рюкзака", () => {
  it("учитывает свободные слоты нового рюкзака", () => {
    const inv = createInventory(2);
    const equipment = createEquipment();
    addItem(inv, "test_backpack", 1);
    addItem(inv, "can", 1);
    expect(equip(inv, equipment, 0, 2)).toBe(true);
    expect(inv.size).toBe(6);
    expect(equipmentCapacity(2, equipment)).toBe(6);
    expect(addItem(inv, "wood", 1)).toBe(0);
    expect(inv.slots[0]).toEqual({ id: "wood", n: 1 });
    expect(addItem(inv, "scrap", 1)).toBe(0);
    expect(inv.slots[2]).toEqual({ id: "scrap", n: 1 });
  });

  it("атомарно отказывает при занятом хвосте уменьшаемого рюкзака", () => {
    const inv = createInventory(2);
    const equipment = createEquipment();
    addItem(inv, "test_backpack", 1);
    equip(inv, equipment, 0, 2);
    addItem(inv, "test_small_backpack", 1);
    for (const id of ["wood", "scrap", "cloth", "can", "fuel"])
      addItem(inv, id, 1);
    const before = snapshot(inv, equipment);

    expect(equip(inv, equipment, 0, 2)).toBe(false);
    expect(snapshot(inv, equipment)).toEqual(before);
    expect(unequip(inv, equipment, "backpack", 2)).toBe(false);
    expect(snapshot(inv, equipment)).toEqual(before);

    removeItem(inv, "fuel", 1);
    removeItem(inv, "can", 1);
    expect(equip(inv, equipment, 0, 2)).toBe(true);
    expect(inv.size).toBe(4);
    expect(countItem(inv, "test_backpack")).toBe(1);
    expect(equipment.slots.backpack.id).toBe("test_small_backpack");
  });
});

describe("экипировка: модификаторы и износ", () => {
  it("condition влияет на защиту, speedK и ёмкость ограничены правилами", () => {
    const equipment = createEquipment();
    equipment.slots.head = {
      id: "test_head",
      n: 1,
      instanceId: "h",
      condition: 50,
    };
    equipment.slots.body = {
      id: "test_body",
      n: 1,
      instanceId: "b",
      condition: 100,
    };
    equipment.slots.backpack = {
      id: "test_backpack",
      n: 1,
      instanceId: "p",
      condition: 0,
    };
    expect(equipmentMods(equipment)).toEqual({
      speedK: 0.75,
      carrySlots: 4,
      defense: 0.8,
      insulation: 2,
    });

    equipment.slots.body = null;
    expect(equipmentMods(equipment).speedK).toBe(1.15);
    equipment.slots.head.condition = 0;
    expect(equipmentMods(equipment).defense).toBe(1);
  });

  it("суммарная защита не опускает множитель ниже 0.60", () => {
    const equipment = createEquipment();
    equipment.slots.head = {
      id: "test_head",
      n: 1,
      instanceId: "h",
      condition: 100,
    };
    equipment.slots.outer = {
      id: "test_outer",
      n: 1,
      instanceId: "o",
      condition: 100,
    };
    equipment.slots.body = {
      id: "test_body",
      n: 1,
      instanceId: "b",
      condition: 100,
    };
    expect(equipmentMods(equipment).defense).toBe(0.6);
  });

  it("укус изнашивает только защитные вещи", () => {
    const equipment = createEquipment();
    equipment.slots.head = {
      id: "test_head",
      n: 1,
      instanceId: "h",
      condition: 1,
    };
    equipment.slots.backpack = {
      id: "test_backpack",
      n: 1,
      instanceId: "p",
      condition: 80,
    };
    damageEquipment(equipment);
    damageEquipment(equipment);
    expect(equipment.slots.head.condition).toBe(0);
    expect(equipment.slots.backpack.condition).toBe(80);
  });

  it("render-pass получает appearance tokens, а не ID предметов", () => {
    const equipment = createEquipment();
    equipment.slots.head = { id: "test_head", n: 1, instanceId: "h" };
    equipment.slots.backpack = {
      id: "test_backpack",
      n: 1,
      instanceId: "p",
    };
    expect(appearanceTokens(equipment)).toEqual([
      { slot: "backpack", token: "backpack", color: "#55523d" },
      { slot: "backpack", token: "bedroll", color: "#55523d" },
      { slot: "head", token: "helmet", color: "#123456" },
    ]);
    expect(appearanceTokens(createEquipment())).toEqual([]);
  });
});

function battle(equipment, infected = true, seed = 19) {
  initCombat(seed);
  const C = createCombat();
  const player = { x: 50, y: 50, floor: 0, r: 0.35, infected };
  const zombie = {
    x: 50,
    y: 50,
    floor: 0,
    type: "walker",
    hp: 70,
    dead: false,
    winding: true,
    hitDelay: 0,
    attackTarget: "player",
  };
  const city = {
    SIZE: 100,
    zombies: [zombie],
    buildings: [],
    buildingGrid: new Map(),
    solidGrid: new Map(),
  };
  updateCombat(
    C,
    city,
    player,
    { x: 50, y: 50 },
    0.01,
    0,
    false,
    null,
    [],
    [],
    equipment,
  );
  return { C, player };
}

describe("экипировка: бой", () => {
  it("защита действует на укус, а пустое состояние нейтрально", () => {
    const plain = battle(null);
    const neutral = battle(createEquipment());
    const equipment = createEquipment();
    equipment.slots.outer = {
      id: "test_outer",
      n: 1,
      instanceId: "o",
      condition: 100,
    };
    const armored = battle(equipment);
    const rawDamage = 100 - plain.C.playerHp;

    expect(neutral.C.playerHp).toBe(plain.C.playerHp);
    expect(armored.C.playerHp).toBe(100 - Math.round(rawDamage * 0.7));
    expect(equipment.slots.outer.condition).toBe(99);
  });

  it("укус наносит минимум 1 урон", () => {
    const damage = ZTYPES.walker.dmg;
    ZTYPES.walker.dmg = 1;
    try {
      const seed = Array.from({ length: 30 }, (_, seed) => seed).find(
        (seed) => 100 - battle(null, true, seed).C.playerHp === 2,
      );
      expect(seed).toBeDefined();
      const equipment = createEquipment();
      equipment.slots.outer = {
        id: "test_outer",
        n: 1,
        instanceId: "o",
        condition: 100,
      };
      expect(battle(equipment, true, seed).C.playerHp).toBe(99);
    } finally {
      ZTYPES.walker.dmg = damage;
    }
  });

  it("защита не меняет огонь и брос инфекции", () => {
    const plain = battle(null, false);
    const equipment = createEquipment();
    equipment.slots.outer = {
      id: "test_outer",
      n: 1,
      instanceId: "o",
      condition: 100,
    };
    const armored = battle(equipment, false);
    expect(armored.player.infected).toBe(plain.player.infected);
    expect(armored.player.infectionStage).toBe(plain.player.infectionStage);

    const burn = (withEquipment) => {
      const C = createCombat();
      const player = { x: 50, y: 50, floor: 0 };
      const city = { zombies: [], buildings: [] };
      C.fires.push({
        x: 50,
        y: 50,
        floor: 0,
        radius: 2,
        t: 0,
        duration: 2,
        nextTick: 0,
      });
      updateCombat(
        C,
        city,
        player,
        { x: 50, y: 50 },
        0.01,
        0,
        false,
        null,
        [],
        [],
        withEquipment ? equipment : null,
      );
      return C.playerHp;
    };
    const condition = equipment.slots.outer.condition;
    expect(burn(true)).toBe(burn(false));
    expect(burn(false)).toBe(100 - WEAPONS.molotov.burnDmg);
    expect(equipment.slots.outer.condition).toBe(condition);
  });
});
