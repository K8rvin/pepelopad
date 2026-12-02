import { describe, expect, it } from "vitest";
import { PUBLICATIONS } from "../src/iso/data/publications.js";
import { SKILLS, SKILL_XP_BASE } from "../src/iso/data/skills.js";
import {
  createLearning,
  pauseReading,
  restoreLearning,
  resumeReading,
  serializeLearning,
  startReading,
  updateReading,
} from "../src/iso/systems/learning.js";
import { createSkills, gainXp, xpToNext } from "../src/iso/systems/skills.js";

function finish(learning, id) {
  const publication = PUBLICATIONS[id];
  return updateReading(
    learning,
    publication.pageCount * learning.active.secondsPage,
  );
}

describe("данные изданий", () => {
  it("есть книга каждого существующего навыка и все параметры обучения", () => {
    const books = Object.values(PUBLICATIONS).filter((p) => p.type === "skill");
    expect(books.map((p) => p.skillId).sort()).toEqual(
      Object.keys(SKILLS).sort(),
    );
    for (const book of books) {
      expect(book.pageCount).toBeGreaterThan(0);
      expect(book.secondsPage).toBe(1);
      expect(book.minLevel).toBeGreaterThanOrEqual(0);
      expect(book.maxLevel).toBeGreaterThanOrEqual(book.minLevel);
      expect(book.multiplier).toBeGreaterThan(1);
      expect(book.xpBudget).toBeGreaterThan(0);
    }
  });

  it("журналы содержат четыре существующих рецепта и новый meal", () => {
    const recipes = Object.values(PUBLICATIONS)
      .filter((p) => p.type === "recipe")
      .map((p) => p.recipeId);
    expect(recipes.sort()).toEqual(
      ["bandage", "bat", "meal", "molotov", "torch"].sort(),
    );
    expect(
      Object.values(PUBLICATIONS).every((p) => p.type !== "entertainment"),
    ).toBe(true);
  });
});

describe("чтение", () => {
  it("создаёт независимое состояние без активного runtime", () => {
    expect(createLearning()).toEqual({
      pages: {},
      boosts: {},
      knownRecipes: new Set(),
      active: null,
    });
  });

  it("полный путь: start → interrupt → resume → complete → practice", () => {
    const learning = createLearning();
    const skills = createSkills();
    expect(startReading(learning, "book_archery", true)).toEqual({
      type: "readingStarted",
      id: "book_archery",
      safe: true,
      secondsPage: 1,
      warning: null,
    });

    expect(updateReading(learning, 0.25)).toBeNull();
    expect(learning.pages.book_archery).toBe(0.25);
    expect(updateReading(learning, 1, { threat: true })).toEqual({
      type: "readingInterrupted",
      id: "book_archery",
      reason: "threat",
    });
    expect(learning.active.paused).toBe(true);
    expect(updateReading(learning, 100)).toBeNull();
    expect(learning.pages.book_archery).toBe(0.25);

    expect(resumeReading(learning)).toEqual({
      type: "readingResumed",
      id: "book_archery",
    });
    const completed = updateReading(learning, 11.75);
    expect(completed.type).toBe("skillBookCompleted");
    expect(completed.skillId).toBe("archery");
    expect(completed.consume).toBe(false);
    expect(learning.active).toBeNull();
    expect(learning.pages.book_archery).toBe(12);
    expect(skills.skills.archery).toEqual({ xp: 0, level: 0 });

    gainXp(skills, "archery", 10, learning);
    expect(skills.skills.archery.xp).toBe(20);
    expect(skills.attrs.agility.xp).toBe(5);
    expect(skills.attrs.perception.xp).toBe(5);
    expect(learning.boosts.archery.xpBudget).toBe(230);
  });

  it("дробные страницы на улице идут вдвое медленнее", () => {
    const learning = createLearning();
    const started = startReading(learning, "book_melee");
    expect(started).toMatchObject({
      safe: false,
      secondsPage: 2,
      warning: "unsafe",
    });
    updateReading(learning, 0.5);
    expect(learning.pages.book_melee).toBe(0.25);
    updateReading(learning, 0.5);
    expect(learning.pages.book_melee).toBe(0.5);
  });

  it.each([
    ["threat", { threat: true }],
    ["pain", { pain: true }],
    ["hunger", { hunger: true }],
    ["movement", { moving: true }],
    ["manual", { cancel: true }],
  ])("update сообщает причину прерывания %s", (reason, context) => {
    const learning = createLearning();
    startReading(learning, "book_survival", true);
    updateReading(learning, 0.5);
    expect(updateReading(learning, 1, context)).toEqual({
      type: "readingInterrupted",
      id: "book_survival",
      reason,
    });
    expect(learning.pages.book_survival).toBe(0.5);
  });

  it("ручной pause и повторный resume не дублируют события", () => {
    const learning = createLearning();
    expect(pauseReading(learning)).toBeNull();
    startReading(learning, "book_crafting", true);
    expect(pauseReading(learning)).toMatchObject({ reason: "manual" });
    expect(pauseReading(learning)).toBeNull();
    expect(resumeReading(learning)).not.toBeNull();
    expect(resumeReading(learning)).toBeNull();
  });

  it("нельзя начать второе издание или неизвестный ID", () => {
    const learning = createLearning();
    expect(startReading(learning, "unknown")).toBeNull();
    expect(startReading(learning, "book_driving", true)).not.toBeNull();
    expect(startReading(learning, "book_driving", true)).toBeNull();
  });
});

describe("множитель практики", () => {
  it("бюджет ограничивает только бонусный skill XP, attrs получают исходную базу", () => {
    const learning = createLearning();
    const skills = createSkills();
    startReading(learning, "book_archery", true);
    finish(learning, "book_archery");
    learning.boosts.archery.multiplier = 3;
    learning.boosts.archery.xpBudget = 15;

    gainXp(skills, "archery", 20, learning);
    expect(skills.skills.archery).toEqual({ xp: 10, level: 1 });
    expect(skills.attrs.agility.xp).toBe(10);
    expect(skills.attrs.perception.xp).toBe(10);
    expect(learning.boosts.archery).toBeUndefined();

    gainXp(skills, "archery", 1, learning);
    expect(skills.skills.archery.xp).toBe(11);
    expect(skills.attrs.agility.xp).toBe(10.5);
  });

  it("уровни ниже и выше диапазона не бустятся и не тратят бюджет", () => {
    const learning = createLearning();
    const skills = createSkills();
    startReading(learning, "book_medicine", true);
    finish(learning, "book_medicine");
    Object.assign(learning.boosts.medicine, { minLevel: 2, maxLevel: 3 });

    gainXp(skills, "medicine", 10, learning);
    expect(skills.skills.medicine.xp).toBe(10);
    expect(learning.boosts.medicine.xpBudget).toBe(240);

    skills.skills.medicine.level = 4;
    gainXp(skills, "medicine", 10, learning);
    expect(skills.skills.medicine.xp).toBe(20);
    expect(learning.boosts.medicine.xpBudget).toBe(240);

    skills.skills.medicine.level = 3;
    gainXp(skills, "medicine", 10, learning);
    expect(skills.skills.medicine.xp).toBe(40);
    expect(learning.boosts.medicine.xpBudget).toBe(230);
  });

  it("без learning сохраняется прежнее точное поведение", () => {
    const before = createSkills();
    const after = createSkills();
    expect(gainXp(before, "athletics", 100)).toEqual(
      gainXp(after, "athletics", 100, createLearning()),
    );
    expect(after).toEqual(before);
  });
});

describe("журналы рецептов", () => {
  it("открывает рецепт, а дубликат возвращает consumption и +5 crafting XP", () => {
    const learning = createLearning();
    const skills = createSkills();
    startReading(learning, "journal_meal", true);
    expect(finish(learning, "journal_meal")).toEqual({
      type: "recipeLearned",
      id: "journal_meal",
      recipeId: "meal",
      consume: true,
    });
    expect(learning.knownRecipes.has("meal")).toBe(true);
    expect(skills.skills.crafting.xp).toBe(0);

    startReading(learning, "journal_meal", true);
    const duplicate = finish(learning, "journal_meal");
    expect(duplicate).toEqual({
      type: "recipeDuplicate",
      id: "journal_meal",
      recipeId: "meal",
      xp: { skill: "crafting", amount: 5 },
      consume: true,
    });
    gainXp(skills, duplicate.xp.skill, duplicate.xp.amount, learning);
    expect(skills.skills.crafting.xp).toBe(5);
    expect(skills.attrs.strength.xp).toBe(2.5);
    expect(learning.knownRecipes.size).toBe(1);
  });
});

describe("сохранение обучения", () => {
  it("сохраняет прогресс и известные ID, но не active", () => {
    const learning = createLearning();
    startReading(learning, "book_archery", true);
    updateReading(learning, 2.5);
    pauseReading(learning, "pain");
    learning.knownRecipes.add("meal");
    learning.boosts.crafting = {
      multiplier: 2,
      xpBudget: 100,
      minLevel: 0,
      maxLevel: 4,
    };
    learning.boosts.melee = { xpBudget: Infinity };
    learning.boosts.unknown = { xpBudget: 100 };
    learning.knownRecipes.add("unknown");

    const data = serializeLearning(learning);
    expect(data).toEqual({
      pages: { book_archery: 2.5 },
      boosts: {
        crafting: { multiplier: 2, xpBudget: 100, minLevel: 0, maxLevel: 4 },
      },
      knownRecipes: ["meal"],
    });
    expect(data.active).toBeUndefined();
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);

    const restored = createLearning(data);
    expect(restored.pages.book_archery).toBe(2.5);
    expect(restored.boosts.crafting).toEqual(data.boosts.crafting);
    expect(restored.knownRecipes).toEqual(new Set(["meal"]));
    expect(restored.active).toBeNull();
  });

  it("restore отсекает неизвестные ID и повреждённые значения", () => {
    const learning = createLearning();
    learning.active = { id: "book_melee" };
    restoreLearning(learning, {
      pages: {
        book_archery: -5,
        book_melee: 999,
        book_crafting: "3",
        unknown: 4,
      },
      boosts: {
        archery: {
          multiplier: 999,
          xpBudget: 99999,
          minLevel: -20,
          maxLevel: 100,
        },
        melee: { multiplier: 2, xpBudget: -1 },
        crafting: { multiplier: 2, xpBudget: "100" },
        unknown: { multiplier: 100, xpBudget: 100 },
      },
      knownRecipes: ["meal", "unknown", "meal"],
      active: { id: "book_melee" },
    });

    expect(learning.pages).toEqual({ book_melee: 12 });
    expect(learning.boosts).toEqual({
      archery: {
        multiplier: PUBLICATIONS.book_archery.multiplier,
        xpBudget: PUBLICATIONS.book_archery.xpBudget,
        minLevel: PUBLICATIONS.book_archery.minLevel,
        maxLevel: PUBLICATIONS.book_archery.maxLevel,
      },
    });
    expect(learning.knownRecipes).toEqual(new Set(["meal"]));
    expect(learning.active).toBeNull();
  });

  it("null сбрасывает состояние без исключения", () => {
    const learning = createLearning();
    learning.knownRecipes.add("bat");
    expect(restoreLearning(learning, null)).toBe(learning);
    expect(learning).toEqual(createLearning());
  });
});

describe("интеграционные границы обучения", () => {
  it("стартовые рецепты не теряются при сериализации", () => {
    const learning = createLearning();
    learning.knownRecipes = new Set(["arrows", "knife", "medkit"]);
    const restored = createLearning(serializeLearning(learning));
    expect([...restored.knownRecipes].sort()).toEqual([
      "arrows",
      "knife",
      "medkit",
    ]);
  });

  it("завершённую книгу нельзя перечитывать ради нового бюджета", () => {
    const learning = createLearning();
    startReading(learning, "book_archery", true);
    finish(learning, "book_archery");
    const boost = learning.boosts.archery.xpBudget;
    expect(startReading(learning, "book_archery", true).type).toBe(
      "alreadyRead",
    );
    expect(learning.active).toBeNull();
    expect(learning.boosts.archery.xpBudget).toBe(boost);
  });

  it("усиление заканчивается на границе уровня даже за один большой прирост", () => {
    const skills = createSkills();
    const learning = createLearning();
    learning.boosts.archery = {
      multiplier: 2,
      xpBudget: 1000,
      minLevel: 0,
      maxLevel: 0,
    };
    const required = xpToNext(0, SKILL_XP_BASE);
    gainXp(skills, "archery", required * 2, learning);
    expect(skills.skills.archery.level).toBe(1);
    expect(skills.skills.archery.xp).toBeCloseTo(required * 1.5);
    expect(learning.boosts.archery.xpBudget).toBeCloseTo(1000 - required / 2);
  });
});
