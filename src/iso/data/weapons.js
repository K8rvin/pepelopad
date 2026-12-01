// Оружие (данные отдельно от механик). Лук — дальнее (натяжение ЛКМ),
// ближние — удар по клику ЛКМ дугой перед игроком. Кулаки — без предмета.
// Молотов — бросок по дуге и временная огненная зона в точке разрыва.
// dmg — базовый урон, range — м, cd — с, noise — радиус шума м, knock — отброс м.
export const MELEE_ARC = 0.9;
export const MELEE_TARGET_RADIUS = 0.35;
export const MELEE_SWING_TIME = 0.22;

export const WEAPONS = {
  bow: { id: "bow", name: "Лук", kind: "ranged", icon: "🏹" },
  molotov: {
    id: "molotov",
    name: "Коктейль Молотова",
    kind: "throwable",
    icon: "🔥",
    range: 12,
    speed: 14,
    cd: 0.8,
    noise: 14,
    impactDmg: 20,
    radius: 2.5,
    duration: 8,
    tick: 0.5,
    burnDmg: 8,
  },
  bat: {
    id: "bat",
    name: "Бита",
    kind: "melee",
    icon: "🏏",
    dmg: 26,
    range: 1.8,
    cd: 0.55,
    noise: 7,
    knock: 0.5,
  },
  knife: {
    id: "knife",
    name: "Нож",
    kind: "melee",
    icon: "🔪",
    dmg: 16,
    range: 1.4,
    cd: 0.32,
    noise: 3,
    knock: 0.2,
  },
  // отвлекающий бросок (этап 103): камень шумит в точке приземления, уводя
  // зомби от игрока. Без урона/огня — дешёвый инструмент стелса.
  stone: {
    id: "stone",
    name: "Камень",
    kind: "throwable",
    icon: "🪨",
    range: 10,
    speed: 12,
    cd: 0.6,
    noise: 10,
    distraction: true,
  },
  // огнестрел (этап 101): hitscan по клику, тратит патроны, громкий шум —
  // цена огневой мощи. Дальний бой без натяжения (в отличие от лука).
  pistol: {
    id: "pistol",
    name: "Пистолет",
    kind: "gun",
    icon: "🔫",
    dmg: 45,
    range: 18,
    cd: 0.35,
    noise: 16,
    knock: 0.3,
    ammo: "ammo",
  },
};

export const FISTS = {
  id: "fists",
  name: "Кулаки",
  kind: "melee",
  icon: "✊",
  dmg: 7,
  range: 1.2,
  cd: 0.5,
  noise: 2,
  knock: 0.15,
};

export function weaponDef(id) {
  return WEAPONS[id] || FISTS;
}

export const NPC_WEAPONS = {
  baton: {
    id: "baton",
    name: "Дубинка",
    kind: "melee",
    dmg: 12,
    range: 1.6,
    cd: 0.9,
    noise: 4,
    knock: 0.35,
  },
  axe: {
    id: "axe",
    name: "Топор",
    kind: "melee",
    dmg: 16,
    range: 1.55,
    cd: 1.1,
    noise: 5,
    knock: 0.4,
  },
  crowbar: {
    id: "crowbar",
    name: "Лом",
    kind: "melee",
    dmg: 11,
    range: 1.6,
    cd: 0.85,
    noise: 4,
    knock: 0.3,
  },
  hammer: {
    id: "hammer",
    name: "Молоток",
    kind: "melee",
    dmg: 10,
    range: 1.4,
    cd: 0.95,
    noise: 3,
    knock: 0.25,
  },
  knife: {
    id: "knife",
    name: "Нож",
    kind: "melee",
    dmg: 7,
    range: 1.25,
    cd: 0.65,
    noise: 2,
    knock: 0.15,
  },
};

export function npcWeaponDef(id) {
  return NPC_WEAPONS[id] || null;
}

export const THROWABLE_ITEMS = ["molotov", "stone"];

// ближнее оружие, которым можно владеть через предмет инвентаря
export const MELEE_ITEMS = ["bat", "knife"];

// огнестрел, которым можно владеть через предмет инвентаря (этап 101)
export const GUN_ITEMS = ["pistol"];
