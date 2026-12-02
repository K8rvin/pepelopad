export const WEAPON_UPGRADES = {
  bat: {
    name: "Утяжелённая бита",
    desc: "Урон 26 → 36, перезарядка 0,55 → 0,65 с, шум 7 → 9 м.",
    cost: { weapon_part: 1, scrap: 2 },
    stats: { dmg: 36, cd: 0.65, noise: 9 },
  },
  knife: {
    name: "Балансировка ножа",
    desc: "Перезарядка 0,32 → 0,26 с. Урон и шум не меняются.",
    cost: { weapon_part: 1, scrap: 2 },
    stats: { cd: 0.26 },
  },
  pistol: {
    name: "Самодельный глушитель",
    desc: "Урон 45 → 36, шум 16 → 8 м. Дальность и расход патронов не меняются.",
    cost: { weapon_part: 1, scrap: 2 },
    stats: { dmg: 36, noise: 8 },
  },
};
