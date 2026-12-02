import { test, expect } from "@playwright/test";

test("экипировка, книга, журнал рецепта и сейв v8 работают вместе", async ({
  page,
}) => {
  test.setTimeout(45000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?new=1&intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.equipment);
  await page.evaluate(() => {
    const c = window.__city;
    for (const z of c.city.zombies) z.dead = true;
    for (const id of [
      "jacket",
      "backpack",
      "boots",
      "book_archery",
      "journal_meal",
    ])
      c.give(id, 1);
    c.give("can", 1);
    c.give("water", 1);
  });

  async function wear(id) {
    const index = await page.evaluate(
      (id) => window.__city.inv.slots.findIndex((slot) => slot?.id === id),
      id,
    );
    await page.locator(`.slot[data-slot="${index}"]`).click();
    await page.locator('button[data-act="wear"]').click();
  }

  await page.keyboard.press("KeyI");
  await wear("jacket");
  await wear("backpack");
  await wear("boots");
  const equipped = await page.evaluate(() => ({
    slots: window.__city.equipment.slots,
    size: window.__city.inv.size,
  }));
  expect(equipped.slots.outer.id).toBe("jacket");
  expect(equipped.slots.backpack.id).toBe("backpack");
  expect(equipped.slots.feet.id).toBe("boots");
  expect(equipped.size).toBe(32);
  await page.keyboard.press("Escape");

  await page.evaluate(() => {
    const c = window.__city;
    const z = c.spawn(c.player.x + 0.2, c.player.y, "walker");
    z.winding = true;
    z.hitDelay = 0.01;
    z.attackTarget = "player";
    z.attackCd = 0;
  });
  await page.waitForFunction(
    () => window.__city.equipment.slots.outer.condition < 100,
  );
  expect(
    await page.evaluate(() => window.__city.equipment.slots.feet.condition),
  ).toBe(99);

  await page.evaluate(() => {
    const c = window.__city;
    const bed = c.interactions.objects.find(
      (object) => object.action === "sleep",
    );
    c.teleport(bed.x, bed.y + 0.5);
    c.combat.hurtFlash = 0;
  });
  async function read(id) {
    await page.keyboard.press("KeyI");
    const index = await page.evaluate(
      (id) => window.__city.inv.slots.findIndex((slot) => slot?.id === id),
      id,
    );
    await page.locator(`.slot[data-slot="${index}"]`).click();
    await page.locator('button[data-act="read"]').click();
    await expect(page.locator("#reading")).toBeVisible();
  }

  await read("book_archery");
  await page.waitForFunction(
    () => window.__city.learning.pages.book_archery > 1,
  );
  const timeBefore = await page.evaluate(() => window.__city.survival.tod);
  await page.keyboard.down("KeyW");
  await page.waitForFunction(() => window.__city.learning.active?.paused);
  await page.keyboard.up("KeyW");
  const interrupted = await page.evaluate(() => ({
    page: window.__city.learning.pages.book_archery,
    tod: window.__city.survival.tod,
  }));
  expect(interrupted.tod).toBeGreaterThan(timeBefore);
  await page.locator('[data-reading="resume"]').click();
  await page.waitForFunction(
    () => !!window.__city.learning.boosts.archery,
    null,
    {
      timeout: 16000,
    },
  );
  expect(
    await page.evaluate(() => window.__city.learning.pages.book_archery),
  ).toBeGreaterThan(interrupted.page);
  await page.evaluate(() => window.__city.gainXp("archery", 10));
  expect(
    await page.evaluate(() => ({
      xp: window.__city.skills.skills.archery.xp,
      budget: window.__city.learning.boosts.archery.xpBudget,
    })),
  ).toEqual({ xp: 20, budget: 230 });

  await read("journal_meal");
  await page.waitForFunction(
    () => window.__city.learning.knownRecipes.has("meal"),
    null,
    {
      timeout: 8000,
    },
  );
  expect(
    await page.evaluate(() =>
      window.__city.inv.slots.some((slot) => slot?.id === "journal_meal"),
    ),
  ).toBe(false);
  await page.evaluate(async () => {
    const c = window.__city;
    const { getInterior } = await import("/src/iso/world/interiors.js");
    for (const building of c.city.buildings) {
      if (building.locationId || building.floors !== 1) continue;
      const stove = getInterior(c.city, building).furniture.find(
        (item) => item.kind === "stove" && !item.decorative,
      );
      if (!stove) continue;
      c.teleport(
        building.x + stove.x + stove.w / 2,
        building.y + stove.y + stove.h / 2,
      );
      break;
    }
  });
  await page.keyboard.press("KeyC");
  await page.locator('button.craft[data-id="meal"]').click();
  expect(
    await page.evaluate(() =>
      window.__city.inv.slots.some((slot) => slot?.id === "meal"),
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await page.screenshot({ path: ".cache/rpg_equipment.png" });

  const before = await page.evaluate(() => {
    const c = window.__city;
    c.save();
    return {
      jacket: { ...c.equipment.slots.outer },
      pages: c.learning.pages.book_archery,
      budget: c.learning.boosts.archery.xpBudget,
      size: c.inv.size,
    };
  });
  await page.goto("/?intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.learning);
  const after = await page.evaluate(() => ({
    jacket: window.__city.equipment.slots.outer,
    pages: window.__city.learning.pages.book_archery,
    budget: window.__city.learning.boosts.archery.xpBudget,
    size: window.__city.inv.size,
    knownMeal: window.__city.learning.knownRecipes.has("meal"),
    active: window.__city.learning.active,
    saveVersion: JSON.parse(localStorage.getItem("pepelopad_city_v8")).v,
  }));
  expect(after.jacket).toEqual(before.jacket);
  expect(after.pages).toBe(before.pages);
  expect(after.budget).toBe(before.budget);
  expect(after.size).toBe(before.size);
  expect(after.knownMeal).toBe(true);
  expect(after.active).toBeNull();
  expect(after.saveVersion).toBe(8);
  expect(errors).toEqual([]);
});
