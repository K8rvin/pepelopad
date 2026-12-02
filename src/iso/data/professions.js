export const PROFESSIONS = [
  {
    id: "drifter",
    name: "Бродяга",
    desc: "Без льгот и штрафов. Только опыт и найденное снаряжение.",
    kit: [],
    mods: {},
  },
  {
    id: "medic",
    name: "Медик",
    desc: "+10 макс. HP, +12 лечения, но −2% скорости. В запасе два бинта.",
    kit: [["meds", 2]],
    mods: { maxHp: 10, healBonus: 12, speedK: 0.98 },
  },
  {
    id: "mechanic",
    name: "Механик",
    desc: "+8% бонусного крафта, −15% расхода топлива, +2 слота; −2% скорости. Детали и металлолом.",
    kit: [
      ["part", 2],
      ["scrap", 2],
    ],
    mods: { craftBonus: 0.08, fuelK: 0.85, carrySlots: 2, speedK: 0.98 },
  },
  {
    id: "scout",
    name: "Разведчик",
    desc: "+5% скорости и +6% поиска, но −10 макс. HP. Стрелы и камни.",
    kit: [
      ["arrow", 6],
      ["stone", 2],
    ],
    mods: { speedK: 1.05, lootBonus: 0.06, maxHp: -10 },
  },
];
