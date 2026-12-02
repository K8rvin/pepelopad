import { describe, expect, it } from "vitest";
import {
  containerItems,
  createLoot,
  registerInterior,
} from "../src/iso/systems/loot.js";
import { RECIPES, STARTER_RECIPE_IDS } from "../src/iso/data/recipes.js";

const CLOTHING = [
  "cap",
  "jacket",
  "hoodie",
  "pants",
  "gloves",
  "boots",
  "watch",
  "backpack",
];
const BOOKS = [
  "book_archery",
  "book_melee",
  "book_crafting",
  "book_medicine",
  "book_survival",
  "book_scavenging",
  "book_athletics",
  "book_driving",
];
const PUBLICATION_CONTAINERS = [
  "shelf",
  "bookcase",
  "nightstand",
  "fridge",
  "sink",
  "crate",
  "wardrobe",
];

function findLoot(theme, kind, itemId) {
  for (let i = 0; i < 2000; i++) {
    const container = {
      id: `test_${theme}_${kind}_${itemId}_${i}`,
      kind,
      theme,
    };
    const items = containerItems(container);
    if (items.some((item) => item.id === itemId)) {
      expect(containerItems(container)).toEqual(items);
      return items;
    }
  }
  throw new Error(`Не найден ${itemId}: ${theme}/${kind}`);
}

describe("тематический лут интерьеров", () => {
  it("registerInterior назначает тему по locationId и poi", () => {
    const loot = createLoot({ containers: [], barrels: [] });
    const cases = [
      [{ id: 1, locationId: "motel" }, "motel"],
      [{ id: 2, locationId: "workshop" }, "workshop"],
      [{ id: 3, poi: "Больница" }, "hospital"],
      [{ id: 4, poi: "Школа" }, "school"],
      [{ id: 5 }, "residence"],
    ];
    for (const [building, theme] of cases) {
      registerInterior(loot, building, {
        containers: [
          { id: `container_${building.id}`, kind: "shelf", x: 1, y: 2 },
        ],
      });
      expect(loot.interior.get(building.id)[0].theme).toBe(theme);
    }
  });

  it("вся одежда выпадает и в шкафах, и в комодах", () => {
    for (const id of CLOTHING)
      for (const kind of ["wardrobe", "dresser"]) {
        const items = findLoot("residence", kind, id);
        expect(items.find((item) => item.id === id).n).toBe(1);
      }
  });

  it("все книги выпадают на полках, в книжных шкафах и тумбочках", () => {
    for (const id of BOOKS)
      for (const kind of ["shelf", "bookcase", "nightstand"])
        findLoot("residence", kind, id);
  });

  it("журнал каждого нестартового рецепта находится в его теме", () => {
    const unknown = RECIPES.filter(
      (recipe) => !STARTER_RECIPE_IDS.includes(recipe.id),
    );
    for (const recipe of unknown) {
      const found = PUBLICATION_CONTAINERS.some((kind) => {
        for (let i = 0; i < 200; i++) {
          const container = {
            id: `source_${recipe.id}_${kind}_${i}`,
            kind,
            theme: recipe.theme,
          };
          if (
            containerItems(container).some((item) => item.id === recipe.source)
          )
            return true;
        }
        return false;
      });
      expect(found, `${recipe.source} (${recipe.theme})`).toBe(true);
    }
  });

  it("оружейные детали находятся в обычных ящиках и мастерской", () => {
    findLoot("residence", "crate", "weapon_part");
    findLoot("workshop", "crate", "weapon_part");
  });

  it("fixedItems не проходят через RNG и сохраняются при регистрации", () => {
    const fixedItems = [
      ["can", 2],
      ["wood", 3],
    ];
    const direct = {
      id: "fixed_tutorial",
      kind: "wardrobe",
      theme: "hospital",
      fixedItems,
    };
    const expected = [
      { id: "can", n: 2 },
      { id: "wood", n: 3 },
    ];
    expect(containerItems(direct)).toEqual(expected);

    const loot = createLoot({ containers: [], barrels: [] });
    registerInterior(
      loot,
      { id: 9, poi: "Больница" },
      {
        containers: [{ ...direct, x: 0, y: 0 }],
      },
    );
    expect(containerItems(loot.interior.get(9)[0])).toEqual(expected);
  });
});
