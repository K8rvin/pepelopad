import { test, expect } from "@playwright/test";

test("анимация удара: только кадры персонажа, без процедурных следов", async ({
  page,
}) => {
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.spawn, null, {
    timeout: 30000,
  });
  expect(await page.evaluate(() => window.__city.getMeleeStyle())).toBe(
    "weapon",
  );
  const attackFrames = await page.evaluate(async () => {
    const url = performance
      .getEntriesByType("resource")
      .find((entry) => entry.name.includes("/src/iso/render/assets.js"))?.name;
    const { SPRTEX } = await import(url);
    return {
      knife: SPRTEX.survivor_knife_attack?.naturalWidth || 0,
      bat: SPRTEX.survivor_bat_attack?.naturalWidth || 0,
    };
  });
  expect(attackFrames.knife).toBeGreaterThan(0);
  expect(attackFrames.bat).toBeGreaterThan(0);
  await page.evaluate(() => {
    window.__city.give("knife", 1);
    window.__city.give("bat", 1);
  });
  const captureSwing = async (path) => {
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      document.getElementById("pause").style.display = "none";
      window.__city.combat.swingT = 0.12;
    });
    await page.screenshot({ path });
    await page.evaluate(() => {
      document.getElementById("pause").style.display = "";
    });
    await page.keyboard.press("Escape");
  };
  const swingShot = async (path) => {
    await page.mouse.move(900, 300);
    await page.mouse.down();
    await page.waitForTimeout(70);
    await captureSwing(path);
    await page.mouse.up();
    await page.waitForTimeout(350);
  };
  await page.keyboard.press("Digit3");
  await page.mouse.move(900, 300);
  await page.mouse.down();
  await page.waitForTimeout(70);
  expect(await page.evaluate(() => window.__city.combat.swingWeapon)).toBe(
    "knife",
  );
  expect(await page.evaluate(() => window.__city.combat.swingRange)).toBe(1.4);
  await captureSwing(".cache/melee_knife.png");
  await page.mouse.up();
  await page.waitForTimeout(350);
  await page.mouse.move(300, 300);
  await page.mouse.down();
  await page.waitForTimeout(70);
  await captureSwing(".cache/melee_knife_left.png");
  await page.mouse.up();
  await page.waitForTimeout(350);
  await page.keyboard.press("Digit2");
  await swingShot(".cache/melee_bat.png");
  expect(await page.evaluate(() => window.__city.combat.swingWeapon)).toBe(
    "bat",
  );
  expect(await page.evaluate(() => window.__city.combat.swingRange)).toBe(1.8);
  await page.keyboard.press("F7");
  expect(await page.evaluate(() => window.__city.getMeleeStyle())).toBe("arc");
  await swingShot(".cache/melee_bat_clean.png");
  await page.keyboard.press("F7");
  expect(await page.evaluate(() => window.__city.getMeleeStyle())).toBe(
    "weapon",
  );
});
