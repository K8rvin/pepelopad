import { test, expect } from "@playwright/test";

test("профессия: выбор, набор, эффект, панель и сейв", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?intro=0");
  await page.waitForFunction(() => window.__city?.player);
  await expect(page.locator("#menu")).toBeVisible();
  await page.locator('[data-profession="medic"]').click();
  await expect(page.locator(".profession-desc")).toContainText("+10 макс. HP");
  await page.locator("#mNew").click();
  const state = await page.evaluate(() => ({
    profession: window.__city.player.profession,
    hp: window.__city.combat.playerMaxHp,
    meds: window.__city.inv.slots
      .filter((slot) => slot?.id === "meds")
      .reduce((sum, slot) => sum + slot.n, 0),
  }));
  expect(state).toEqual({ profession: "medic", hp: 110, meds: 3 });
  await page.keyboard.press("KeyP");
  await expect(page.locator("#ui")).toContainText("Профессия: Медик");
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.__city.save());
  await page.goto("/");
  await page.waitForFunction(() => window.__city?.player);
  expect(
    await page.evaluate(() => ({
      profession: window.__city.player.profession,
      hp: window.__city.combat.playerMaxHp,
      meds: window.__city.inv.slots
        .filter((slot) => slot?.id === "meds")
        .reduce((sum, slot) => sum + slot.n, 0),
    })),
  ).toEqual(state);
  expect(errors).toEqual([]);
});
