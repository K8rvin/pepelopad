import { describe, expect, it } from "vitest";
import {
  LEGACY_RECIPE_IDS,
  RECIPES,
  STARTER_RECIPE_IDS,
} from "../src/iso/data/recipes.js";
import {
  INTERIOR_LOOT_TABLES,
  LOOT_TABLES,
  THEMED_LOOT_TABLES,
} from "../src/iso/data/loot.js";
import { CAMPS } from "../src/iso/data/camps.js";
import { buy } from "../src/iso/systems/camps.js";
import { craft } from "../src/iso/systems/craft.js";
import {
  addItem,
  countItem,
  createInventory,
} from "../src/iso/systems/inventory.js";

const THEMES = ["residence", "hospital", "school", "workshop", "motel"];

function journalLootIds() {
  const groups = [
    LOOT_TABLES,
    INTERIOR_LOOT_TABLES,
    ...Object.values(THEMED_LOOT_TABLES),
  ];
  return new Set(
    groups
      .flatMap((tables) => Object.values(tables).flat())
      .map(([id]) => id)
      .filter((id) => id.startsWith("journal_")),
  );
}

describe("рецепты как находки", () => {
  it("стартеры и legacy-набор содержат только существующие рецепты", () => {
    expect(STARTER_RECIPE_IDS).toEqual(["arrows", "knife", "medkit"]);
    expect(LEGACY_RECIPE_IDS).toEqual([
      "arrows",
      "bandage",
      "medkit",
      "torch",
      "molotov",
      "bat",
      "knife",
    ]);
    const ids = new Set(RECIPES.map((recipe) => recipe.id));
    expect(
      [...STARTER_RECIPE_IDS, ...LEGACY_RECIPE_IDS].every((id) => ids.has(id)),
    ).toBe(true);
  });

  it("каждый нестартовый рецепт имеет тематический журнал-источник", () => {
    const lootJournals = journalLootIds();
    const campJournals = new Set(
      CAMPS.flatMap((camp) => camp.stock)
        .map((stock) => stock.id)
        .filter((id) => id.startsWith("journal_")),
    );
    const unknown = RECIPES.filter(
      (recipe) => !STARTER_RECIPE_IDS.includes(recipe.id),
    );
    expect(unknown.length).toBeGreaterThan(0);
    for (const recipe of unknown) {
      expect(recipe.source).toBe(`journal_${recipe.id}`);
      expect(THEMES).toContain(recipe.theme);
      expect(lootJournals).toContain(recipe.source);
      expect(campJournals).toContain(recipe.source);
    }
    expect(lootJournals).toEqual(
      new Set(unknown.map((recipe) => recipe.source)),
    );
  });

  it("горячая еда готовится из тушёнки и соблюдает knownRecipes", () => {
    const recipe = RECIPES.find((entry) => entry.id === "meal");
    expect(recipe.inputs).toEqual({ can: 1 });
    const inv = createInventory(4);
    addItem(inv, "can", 1);
    expect(craft(inv, recipe, 0, null, new Set())).toBe(false);
    expect(countItem(inv, "can")).toBe(1);
    expect(craft(inv, recipe, 0, null, new Set(["meal"]))).toBe(true);
    expect(countItem(inv, "can")).toBe(0);
    expect(countItem(inv, "meal")).toBe(1);
  });

  it("полный рюкзак отклоняет покупку до списания ресурсов и склада", () => {
    const inv = createInventory(2);
    inv.slots = [
      { id: "cloth", n: 20 },
      { id: "wood", n: 20 },
    ];
    const camp = {
      trust: 0,
      stock: [{ id: "meds", n: 1, cost: { cloth: 2 }, minTrust: 0 }],
    };
    const before = structuredClone(inv.slots);
    expect(buy(camp, inv, 0)).toBe(false);
    expect(inv.slots).toEqual(before);
    expect(camp.stock[0].n).toBe(1);
  });
});
