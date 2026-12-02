// Таблицы лута: [itemId, min, max, шанс]. Порядок строк задаёт порядок seeded RNG.
const BOOK_LOOT = [
  ["book_archery", 1, 1, 0.05],
  ["book_melee", 1, 1, 0.05],
  ["book_crafting", 1, 1, 0.045],
  ["book_medicine", 1, 1, 0.04],
  ["book_survival", 1, 1, 0.05],
  ["book_scavenging", 1, 1, 0.05],
  ["book_athletics", 1, 1, 0.045],
  ["book_driving", 1, 1, 0.04],
];

const CLOTHING_LOOT = [
  ["cap", 1, 1, 0.16],
  ["jacket", 1, 1, 0.1],
  ["hoodie", 1, 1, 0.12],
  ["pants", 1, 1, 0.14],
  ["gloves", 1, 1, 0.16],
  ["boots", 1, 1, 0.12],
  ["watch", 1, 1, 0.06],
  ["backpack", 1, 1, 0.04],
];

export const LOOT_TABLES = {
  dumpster: [
    ["scrap", 1, 4, 0.8],
    ["cloth", 1, 3, 0.6],
    ["wood", 1, 3, 0.5],
    ["can", 1, 2, 0.35],
    ["meds", 1, 1, 0.2],
    ["arrow", 2, 6, 0.4],
    ["stone", 1, 3, 0.5],
  ],
  barrel: [
    ["fuel", 1, 3, 0.5],
    ["scrap", 1, 2, 0.5],
    ["part", 1, 1, 0.25],
  ],
  fridge: [
    ["can", 1, 3, 0.9],
    ["can", 1, 2, 0.4],
    ["meds", 1, 1, 0.15],
    ["water", 1, 2, 0.65],
  ],
  wardrobe: [
    ["cloth", 1, 3, 0.8],
    ["meds", 1, 1, 0.35],
    ["part", 1, 1, 0.2],
    ["knife", 1, 1, 0.12],
  ],
  shelf: [
    ["wood", 1, 2, 0.6],
    ["scrap", 1, 2, 0.5],
    ["part", 1, 1, 0.3],
    ["can", 1, 1, 0.35],
  ],
  crate: [
    ["scrap", 1, 2, 0.6],
    ["wood", 1, 2, 0.5],
    ["fuel", 1, 1, 0.2],
    ["bat", 1, 1, 0.1],
    ["ammo", 2, 6, 0.25],
    ["pistol", 1, 1, 0.06],
  ],
  sink: [
    ["can", 1, 2, 0.55],
    ["cloth", 1, 2, 0.55],
    ["meds", 1, 1, 0.2],
    ["water", 1, 2, 0.8],
  ],
  nightstand: [
    ["cloth", 1, 2, 0.55],
    ["meds", 1, 1, 0.3],
    ["part", 1, 1, 0.15],
  ],
  dresser: [
    ["cloth", 1, 3, 0.8],
    ["meds", 1, 1, 0.25],
  ],
  bookcase: BOOK_LOOT,
};

// Поздние добавки идут после всех прежних таблиц, не меняя их seeded RNG.
export const POST_LOOT_TABLES = {
  crate: [["weapon_part", 1, 1, 0.12]],
};

// Общие добавки идут после исходных строк LOOT_TABLES.
export const INTERIOR_LOOT_TABLES = {
  wardrobe: CLOTHING_LOOT,
  dresser: CLOTHING_LOOT,
  shelf: BOOK_LOOT,
  nightstand: BOOK_LOOT,
};

export const THEMED_LOOT_TABLES = {
  residence: {
    fridge: [["journal_meal", 1, 1, 0.14]],
    sink: [["journal_meal", 1, 1, 0.08]],
    shelf: [
      ["journal_meal", 1, 1, 0.06],
      ["journal_torch", 1, 1, 0.08],
    ],
    bookcase: [
      ["journal_meal", 1, 1, 0.05],
      ["journal_torch", 1, 1, 0.06],
    ],
    nightstand: [["journal_torch", 1, 1, 0.08]],
  },
  hospital: {
    shelf: [
      ["book_medicine", 1, 1, 0.16],
      ["book_survival", 1, 1, 0.08],
      ["journal_bandage", 1, 1, 0.24],
    ],
    bookcase: [
      ["book_medicine", 1, 1, 0.2],
      ["book_survival", 1, 1, 0.08],
      ["journal_bandage", 1, 1, 0.2],
    ],
    nightstand: [
      ["book_medicine", 1, 1, 0.12],
      ["journal_bandage", 1, 1, 0.18],
    ],
    wardrobe: [["journal_bandage", 1, 1, 0.08]],
  },
  school: {
    shelf: [
      ["book_athletics", 1, 1, 0.18],
      ["book_scavenging", 1, 1, 0.12],
      ["book_survival", 1, 1, 0.1],
      ["journal_bat", 1, 1, 0.1],
    ],
    bookcase: [
      ["book_athletics", 1, 1, 0.2],
      ["book_archery", 1, 1, 0.12],
      ["book_scavenging", 1, 1, 0.12],
      ["journal_bat", 1, 1, 0.1],
    ],
    nightstand: [["book_athletics", 1, 1, 0.12]],
    crate: [["journal_bat", 1, 1, 0.12]],
  },
  workshop: {
    shelf: [
      ["book_crafting", 1, 1, 0.2],
      ["book_driving", 1, 1, 0.18],
      ["book_melee", 1, 1, 0.08],
      ["journal_molotov", 1, 1, 0.18],
      ["journal_bat", 1, 1, 0.16],
      ["journal_torch", 1, 1, 0.1],
    ],
    bookcase: [
      ["book_crafting", 1, 1, 0.2],
      ["book_driving", 1, 1, 0.18],
      ["journal_molotov", 1, 1, 0.14],
      ["journal_bat", 1, 1, 0.12],
    ],
    crate: [
      ["journal_molotov", 1, 1, 0.12],
      ["journal_bat", 1, 1, 0.14],
      ["journal_torch", 1, 1, 0.08],
      ["weapon_part", 1, 1, 0.18],
    ],
    barrel: [["journal_molotov", 1, 1, 0.08]],
  },
  motel: {
    fridge: [["journal_meal", 1, 1, 0.18]],
    sink: [["journal_meal", 1, 1, 0.12]],
    shelf: [
      ["book_survival", 1, 1, 0.14],
      ["book_scavenging", 1, 1, 0.12],
      ["journal_meal", 1, 1, 0.12],
      ["journal_torch", 1, 1, 0.12],
    ],
    bookcase: [
      ["book_survival", 1, 1, 0.14],
      ["book_scavenging", 1, 1, 0.12],
      ["journal_meal", 1, 1, 0.1],
      ["journal_torch", 1, 1, 0.1],
    ],
    nightstand: [
      ["book_survival", 1, 1, 0.1],
      ["journal_meal", 1, 1, 0.1],
      ["journal_torch", 1, 1, 0.1],
    ],
  },
};
