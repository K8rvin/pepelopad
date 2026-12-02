import { test, expect } from "@playwright/test";

test("горячая еда требует плиту и воду; воду можно выпить", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?new=1&intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.learning);
  await page.evaluate(() => {
    const c = window.__city;
    c.learning.knownRecipes.add("meal");
    c.give("can", 1);
    c.give("water", 1);
  });
  await page.keyboard.press("KeyC");
  await expect(page.locator("#ui")).toContainText("Нужна кухонная плита рядом");
  expect(await page.locator('button.craft[data-id="meal"]').isDisabled()).toBe(
    true,
  );
  await page.keyboard.press("Escape");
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
  await page.evaluate(() => {
    const c = window.__city;
    c.give("water", 1);
    c.weather.fatigue = 70;
    c.player.stamina = 20;
  });
  await page.keyboard.press("KeyI");
  const waterIndex = await page.evaluate(() =>
    window.__city.inv.slots.findIndex((slot) => slot?.id === "water"),
  );
  await page.locator(`.slot[data-slot="${waterIndex}"]`).click();
  await page.locator('button[data-act="use"]').click();
  const after = await page.evaluate(() => ({
    fatigue: window.__city.weather.fatigue,
    stamina: window.__city.player.stamina,
  }));
  expect(after.fatigue).toBeGreaterThan(49);
  expect(after.fatigue).toBeLessThan(50.5);
  expect(after.stamina).toBeGreaterThan(50);
  expect(after.stamina).toBeLessThan(51);
  expect(errors).toEqual([]);
});
