// Крафт: проверка и выполнение рецептов. Состояние — инвентарь игрока.
import { countItem, removeItem, addItem } from "./inventory.js";
import { ITEMS } from "../data/items.js";

export function craftStatus(inv, recipe, knownRecipes = null, context = null) {
  if (knownRecipes && !knownRecipes.has(recipe.id))
    return { ok: false, reason: "Рецепт ещё не найден" };
  if (recipe.station && context?.station !== recipe.station)
    return { ok: false, reason: "Нужна кухонная плита рядом" };
  const missing = Object.entries(recipe.inputs)
    .filter(([id, n]) => countItem(inv, id) < n)
    .map(([id, n]) => `${ITEMS[id]?.name || id} ${countItem(inv, id)}/${n}`);
  if (missing.length)
    return { ok: false, reason: `Нужно: ${missing.join(", ")}` };
  const trial = { ...inv, slots: inv.slots.map((s) => (s ? { ...s } : null)) };
  for (const [id, n] of Object.entries(recipe.inputs)) removeItem(trial, id, n);
  if (addItem(trial, recipe.out.id, recipe.out.n) > 0)
    return { ok: false, reason: "Недостаточно места в рюкзаке" };
  return { ok: true, reason: "" };
}

export function canCraft(inv, recipe, knownRecipes = null, context = null) {
  return craftStatus(inv, recipe, knownRecipes, context).ok;
}

// возвращает true, если создано. bonusChance — шанс бонусного выхода (+1 ед.)
// от навыка крафта; roll — seeded RNG вызывающей стороны (не Math.random).
export function craft(
  inv,
  recipe,
  bonusChance = 0,
  roll = null,
  knownRecipes = null,
  context = null,
) {
  if (!canCraft(inv, recipe, knownRecipes, context)) return false;
  const trial = { ...inv, slots: inv.slots.map((s) => (s ? { ...s } : null)) };
  for (const [id, n] of Object.entries(recipe.inputs)) removeItem(trial, id, n);
  let n = recipe.out.n;
  if (bonusChance > 0 && roll && roll() < bonusChance) n++;
  if (addItem(trial, recipe.out.id, n) > 0) return false;
  inv.slots = trial.slots;
  return true;
}
