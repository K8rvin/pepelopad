import { PROFESSIONS } from "../data/professions.js";

export function professionDef(id) {
  return (
    PROFESSIONS.find((profession) => profession.id === id) || PROFESSIONS[0]
  );
}

export function applyProfessionMods(mods, id) {
  const profession = professionDef(id);
  const effects = profession.mods || {};
  return {
    ...mods,
    maxHp: Math.max(50, mods.maxHp + (effects.maxHp || 0)),
    healBonus: mods.healBonus + (effects.healBonus || 0),
    craftBonus: mods.craftBonus + (effects.craftBonus || 0),
    fuelK: Math.max(0.5, mods.fuelK * (effects.fuelK ?? 1)),
    lootBonus: mods.lootBonus + (effects.lootBonus || 0),
    carrySlots: mods.carrySlots + (effects.carrySlots || 0),
    speedK: Math.max(0.75, mods.speedK * (effects.speedK ?? 1)),
  };
}
