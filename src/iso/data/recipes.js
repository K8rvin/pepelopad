// Рецепты крафта (данные отдельно от механик).
export const STARTER_RECIPE_IDS = ["arrows", "knife", "medkit"];
export const LEGACY_RECIPE_IDS = [
  "arrows",
  "bandage",
  "medkit",
  "torch",
  "molotov",
  "bat",
  "knife",
];

export const RECIPES = [
  {
    id: "arrows",
    name: "Стрелы ×6",
    out: { id: "arrow", n: 6 },
    inputs: { wood: 2, scrap: 1 },
  },
  {
    id: "bandage",
    name: "Бинт",
    out: { id: "meds", n: 1 },
    inputs: { cloth: 2 },
    source: "journal_bandage",
    theme: "hospital",
  },
  {
    id: "medkit",
    name: "Аптечка",
    out: { id: "medkit", n: 1 },
    inputs: { meds: 1, cloth: 2 },
  },
  {
    id: "torch",
    name: "Факел",
    out: { id: "torch", n: 1 },
    inputs: { wood: 1, cloth: 1 },
    source: "journal_torch",
    theme: "residence",
  },
  {
    id: "molotov",
    name: "Коктейль Молотова",
    out: { id: "molotov", n: 1 },
    inputs: { fuel: 1, cloth: 1 },
    source: "journal_molotov",
    theme: "workshop",
  },
  {
    id: "bat",
    name: "Бита",
    out: { id: "bat", n: 1 },
    inputs: { wood: 2, cloth: 1 },
    source: "journal_bat",
    theme: "workshop",
  },
  {
    id: "knife",
    name: "Нож",
    out: { id: "knife", n: 1 },
    inputs: { scrap: 2, cloth: 1 },
  },
  {
    id: "meal",
    name: "Горячая еда",
    out: { id: "meal", n: 1 },
    inputs: { can: 1, water: 1 },
    station: "stove",
    source: "journal_meal",
    theme: "residence",
  },
];
