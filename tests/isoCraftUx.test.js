import { describe, expect, it } from "vitest";
import {
  addItem,
  createInventory,
  splitStack,
} from "../src/iso/systems/inventory.js";
import { canCraft, craft, craftStatus } from "../src/iso/systems/craft.js";
import { RECIPES } from "../src/iso/data/recipes.js";

const arrows = RECIPES.find((recipe) => recipe.id === "arrows");

describe("UX инвентаря и крафта", () => {
  it("разделяет стак с сохранением метаданных и не трогает полный рюкзак", () => {
    const inv = createInventory(2);
    inv.slots[0] = { id: "can", n: 5, instanceId: "stack:1" };
    const target = splitStack(inv, 0);
    expect(target).toBe(1);
    expect(inv.slots).toEqual([
      { id: "can", n: 3, instanceId: "stack:1" },
      { id: "can", n: 2, instanceId: "stack:1" },
    ]);
    expect(splitStack(inv, 0)).toBe(-1);
    expect(inv.slots[0].n).toBe(3);
  });

  it("создаёт предмет и сообщает о недостающих ресурсах", () => {
    const inv = createInventory(24);
    addItem(inv, "wood", 2);
    expect(canCraft(inv, arrows)).toBe(false);
    expect(craftStatus(inv, arrows).reason).toContain("Металлолом 0/1");
    addItem(inv, "scrap", 1);
    expect(craft(inv, arrows)).toBe(true);
    expect(inv.slots.find((s) => s?.id === "arrow")).toEqual({
      id: "arrow",
      n: 6,
    });
  });

  it("не тратит ресурсы, если результат не помещается", () => {
    const inv = createInventory(4);
    inv.slots = [
      { id: "wood", n: 20 },
      { id: "scrap", n: 20 },
      { id: "arrow", n: 40 },
      { id: "can", n: 10 },
    ];
    const before = structuredClone(inv.slots);
    expect(canCraft(inv, arrows)).toBe(false);
    expect(craftStatus(inv, arrows).reason).toContain("места");
    expect(craft(inv, arrows)).toBe(false);
    expect(inv.slots).toEqual(before);
  });

  it("бонусный выход тоже атомарен", () => {
    const recipe = {
      id: "single_arrow",
      out: { id: "arrow", n: 1 },
      inputs: { wood: 1 },
    };
    const inv = createInventory(3);
    inv.slots = [
      { id: "wood", n: 20 },
      { id: "arrow", n: 39 },
      { id: "can", n: 10 },
    ];
    expect(canCraft(inv, recipe)).toBe(true);
    expect(craft(inv, recipe, 1, () => 0)).toBe(false);
    expect(inv.slots).toEqual([
      { id: "wood", n: 20 },
      { id: "arrow", n: 39 },
      { id: "can", n: 10 },
    ]);
  });

  it("неизвестный рецепт имеет понятную причину отказа", () => {
    const inv = createInventory(24);
    addItem(inv, "wood", 2);
    addItem(inv, "scrap", 1);
    expect(canCraft(inv, arrows, new Set())).toBe(false);
    expect(craftStatus(inv, arrows, new Set()).reason).toBe(
      "Рецепт ещё не найден",
    );
    expect(craft(inv, arrows, 0, null, new Set())).toBe(false);
  });
});
