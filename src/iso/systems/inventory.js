// Инвентарь: сетка слотов со стаками. Владелец состояния — этот модуль.
import { ITEMS } from "../data/items.js";

export function createInventory(slots = 24) {
  return {
    slots: new Array(slots).fill(null),
    size: slots,
    nextInstanceId: 1,
  }; // элемент: {id, n}; экипировка также хранит instanceId и condition
}

export function countItem(inv, id) {
  let n = 0;
  for (const s of inv.slots) if (s && s.id === id) n += s.n;
  return n;
}

function gearInstance(inv, id, sourceInstance) {
  inv.nextInstanceId ??= 1;
  const instanceId =
    sourceInstance?.instanceId ?? `gear:${inv.nextInstanceId++}`;
  return {
    ...sourceInstance,
    id,
    n: 1,
    instanceId,
    condition: sourceInstance?.condition ?? 100,
  };
}

// добавить; возвращает не влезшее количество
export function addItem(inv, id, n = 1, sourceInstance = null) {
  const def = ITEMS[id];
  if (!def) return n;
  let left = n;
  if (def.equipment) {
    for (let i = 0; i < inv.size && left > 0; i++) {
      if (inv.slots[i]) continue;
      inv.slots[i] = gearInstance(inv, id, sourceInstance);
      sourceInstance = null;
      left--;
    }
    return left;
  }
  // сначала досыпать в существующие стаки
  for (const s of inv.slots) {
    if (!s || s.id !== id || s.n >= def.stack) continue;
    const take = Math.min(def.stack - s.n, left);
    s.n += take;
    left -= take;
    if (!left) return 0;
  }
  // потом новые слоты
  for (let i = 0; i < inv.size && left > 0; i++) {
    if (inv.slots[i]) continue;
    const take = Math.min(def.stack, left);
    inv.slots[i] = { id, n: take };
    left -= take;
  }
  return left;
}

// вырастить рюкзак (Сила): новые пустые слоты в конец; существующие не трогаем
export function resizeInventory(inv, size) {
  if (size <= inv.size) return;
  while (inv.slots.length < size) inv.slots.push(null);
  inv.size = size;
}

export function splitStack(inv, index) {
  const stack = inv.slots[index];
  if (!stack || stack.n < 2) return -1;
  const target = inv.slots.findIndex((slot, i) => i < inv.size && !slot);
  if (target < 0) return -1;
  const moved = Math.floor(stack.n / 2);
  stack.n -= moved;
  inv.slots[target] = { ...stack, n: moved };
  return target;
}

export function removeItem(inv, id, n = 1) {
  let left = n;
  for (let i = inv.size - 1; i >= 0 && left > 0; i--) {
    const s = inv.slots[i];
    if (!s || s.id !== id) continue;
    const take = Math.min(s.n, left);
    s.n -= take;
    left -= take;
    if (!s.n) inv.slots[i] = null;
  }
  return left === 0;
}
