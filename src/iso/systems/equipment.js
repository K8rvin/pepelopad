import { ITEMS } from "../data/items.js";
import { addItem, resizeInventory } from "./inventory.js";

export const EQUIPMENT_SLOTS = [
  "head",
  "outer",
  "body",
  "legs",
  "gloves",
  "feet",
  "accessory",
  "backpack",
];

export function createEquipment() {
  return {
    slots: Object.fromEntries(EQUIPMENT_SLOTS.map((slot) => [slot, null])),
  };
}

function copyInventory(inv) {
  return {
    ...inv,
    nextInstanceId: inv.nextInstanceId ?? 1,
    slots: inv.slots.map((stack) => (stack ? { ...stack } : null)),
  };
}

function copyEquipment(equipment) {
  return {
    ...equipment,
    slots: Object.fromEntries(
      EQUIPMENT_SLOTS.map((slot) => [
        slot,
        equipment.slots[slot] ? { ...equipment.slots[slot] } : null,
      ]),
    ),
  };
}

function setCapacity(inv, capacity) {
  if (capacity > inv.size) {
    resizeInventory(inv, capacity);
    return;
  }
  if (capacity < inv.size) {
    inv.slots.length = capacity;
    inv.size = capacity;
  }
}

function tailIsEmpty(inv, capacity) {
  for (let i = capacity; i < inv.slots.length; i++)
    if (inv.slots[i]) return false;
  return true;
}

function targetCapacity(baseCapacity, equipment) {
  const base = Number.isFinite(baseCapacity) ? Math.floor(baseCapacity) : 24;
  return Math.max(0, base + equipmentMods(equipment).carrySlots);
}

function commit(inv, equipment, nextInv, nextEquipment) {
  inv.slots = nextInv.slots;
  inv.size = nextInv.size;
  inv.nextInstanceId = nextInv.nextInstanceId;
  equipment.slots = nextEquipment.slots;
}

export function equipmentCapacity(baseCapacity, equipment) {
  return targetCapacity(baseCapacity, equipment || createEquipment());
}

export function equip(inv, equipment, index, baseCapacity = 24) {
  if (!equipment?.slots || !Number.isInteger(index)) return false;
  const stack = inv.slots[index];
  const def = stack && ITEMS[stack.id]?.equipment;
  if (
    !def ||
    !EQUIPMENT_SLOTS.includes(def.slot) ||
    stack.n !== 1 ||
    index >= inv.size
  )
    return false;

  const nextInv = copyInventory(inv);
  const nextEquipment = copyEquipment(equipment);
  const instance = {
    ...nextInv.slots[index],
    n: 1,
    instanceId:
      nextInv.slots[index].instanceId ?? `gear:${nextInv.nextInstanceId++}`,
    condition: nextInv.slots[index].condition ?? 100,
  };
  const previous = nextEquipment.slots[def.slot];
  nextInv.slots[index] = null;
  nextEquipment.slots[def.slot] = instance;

  const capacity = targetCapacity(baseCapacity, nextEquipment);
  if (!tailIsEmpty(nextInv, capacity)) return false;
  setCapacity(nextInv, capacity);
  if (previous && addItem(nextInv, previous.id, 1, previous) > 0) return false;

  commit(inv, equipment, nextInv, nextEquipment);
  return true;
}

export function unequip(inv, equipment, slot, baseCapacity = 24) {
  if (!EQUIPMENT_SLOTS.includes(slot) || !equipment?.slots?.[slot])
    return false;
  const nextInv = copyInventory(inv);
  const nextEquipment = copyEquipment(equipment);
  const instance = nextEquipment.slots[slot];
  nextEquipment.slots[slot] = null;

  const capacity = targetCapacity(baseCapacity, nextEquipment);
  if (!tailIsEmpty(nextInv, capacity)) return false;
  setCapacity(nextInv, capacity);
  if (addItem(nextInv, instance.id, 1, instance) > 0) return false;

  commit(inv, equipment, nextInv, nextEquipment);
  return true;
}

export function equipmentMods(equipment) {
  let speedK = 1;
  let carrySlots = 0;
  let defense = 1;
  let insulation = 0;
  if (equipment?.slots) {
    for (const slot of EQUIPMENT_SLOTS) {
      const instance = equipment.slots[slot];
      const def = instance && ITEMS[instance.id]?.equipment;
      if (!def || def.slot !== slot) continue;
      const condition = Math.max(
        0,
        Math.min(100, Number(instance.condition ?? 100) || 0),
      );
      if (Number.isFinite(def.speedK)) speedK *= def.speedK;
      if (Number.isFinite(def.carrySlots)) carrySlots += def.carrySlots;
      if (Number.isFinite(def.insulation)) insulation += def.insulation;
      if (Number.isFinite(def.defense))
        defense -= Math.max(0, def.defense) * (condition / 100);
    }
  }
  return {
    speedK: Math.max(0.75, Math.min(1.15, speedK)),
    carrySlots: Math.max(0, Math.floor(carrySlots)),
    defense: Math.max(0.6, Math.min(1, defense)),
    insulation,
  };
}

export function damageEquipment(equipment, amount = 1) {
  if (!equipment?.slots || !(amount > 0)) return;
  for (const slot of EQUIPMENT_SLOTS) {
    const instance = equipment.slots[slot];
    const def = instance && ITEMS[instance.id]?.equipment;
    if (!def || !(def.defense > 0)) continue;
    instance.condition = Math.max(0, (instance.condition ?? 100) - amount);
  }
}
