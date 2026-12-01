import { test, expect } from "@playwright/test";

test("прочность: износ в HUD и ремонт оружия металлоломом", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.inv);

  await page.evaluate(() => {
    const c = window.__city;
    c.inv.slots.fill(null);
    c.give("bat", 1);
    c.give("scrap", 2);
    c.player.wear.bat = 50;
  });
  await page.keyboard.press("Digit2"); // взять биту
  await page.waitForTimeout(150);
  // HUD показывает износ
  expect(await page.locator("#hudWeapons").textContent()).toContain(
    "износ 50%",
  );

  // ремонт через инвентарь: клик по бите → кнопка «Починить»
  await page.keyboard.press("KeyI");
  await page.locator('.slot[data-slot="0"]').click();
  await page.locator('button[data-act="repair"]').click();
  await page.waitForTimeout(120);

  const after = await page.evaluate(() => {
    const c = window.__city;
    return {
      wear: c.player.wear.bat,
      scrap: c.inv.slots.find((s) => s && s.id === "scrap")?.n ?? 0,
    };
  });
  expect(after.wear).toBe(100);
  expect(after.scrap).toBe(1);
  expect(errors).toEqual([]);
});
