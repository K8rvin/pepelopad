import { test, expect } from "@playwright/test";

async function strikeWalker(page) {
  await page.evaluate(() => {
    const c = window.__city;
    window.__upgradedTarget = c.spawn(c.player.x + 1, c.player.y, "walker");
  });
  await page.keyboard.press("Digit2");
  const point = await page.evaluate(() => {
    const c = window.__city;
    const target = window.__upgradedTarget;
    const { W, H, zoom } = c.view();
    return {
      x: (target.x - target.y - (c.cam.x - c.cam.y)) * 32 * zoom + W / 2,
      y:
        (target.x + target.y - (c.cam.x + c.cam.y)) * 16 * zoom +
        H / 2 -
        0.9 * 32 * zoom,
    };
  });
  await page.mouse.click(point.x, point.y);
  await expect
    .poll(() => page.evaluate(() => window.__upgradedTarget.hp))
    .toBe(34);
}

test("оружейная деталь: верстак, модификация, реальный урон и сейв", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.inv);
  await page.evaluate(async () => {
    const c = window.__city;
    const { getInterior } = await import("/src/iso/world/interiors.js");
    const building = c.city.buildings.find(
      (item) => item.locationId === "workshop",
    );
    const workbench = getInterior(c.city, building).furniture.find(
      (item) => item.kind === "base_workbench",
    );
    c.teleport(
      building.x + workbench.x + workbench.w / 2,
      building.y + workbench.y + workbench.h / 2 + 1.2,
    );
    c.inv.slots.fill(null);
    c.give("bat", 1);
    c.give("weapon_part", 1);
    c.give("scrap", 3);
    c.player.wear.bat = 50;
  });
  await page.keyboard.press("KeyI");
  await page.locator('.slot[data-slot="0"]').click();
  const upgrade = page.locator('button[data-act="upgrade"]');
  await expect(upgrade).toBeEnabled();
  await expect(page.locator(".item-actions")).toContainText("Урон 26 → 36");
  await page.screenshot({ path: ".cache/weapon_upgrade_workbench.png" });
  await upgrade.click();
  expect(
    await page.evaluate(() => {
      const c = window.__city;
      return {
        upgraded: c.player.weaponUpgrades.bat,
        parts: c.inv.slots.find((slot) => slot?.id === "weapon_part")?.n || 0,
        scrap: c.inv.slots.find((slot) => slot?.id === "scrap")?.n || 0,
        wear: c.player.wear.bat,
      };
    }),
  ).toEqual({ upgraded: true, parts: 0, scrap: 1, wear: 50 });
  await page.keyboard.press("KeyE");
  await strikeWalker(page);
  expect(await page.evaluate(() => window.__city.player.wear.bat)).toBe(49);
  await page.evaluate(() => window.__city.save());
  await page.goto("/");
  await page.waitForFunction(() => window.__city?.player);
  expect(
    await page.evaluate(() => ({
      upgraded: window.__city.player.weaponUpgrades.bat,
      wear: window.__city.player.wear.bat,
      cameraReady:
        window.__city.cam.x === window.__city.player.x &&
        window.__city.cam.y === window.__city.player.y,
    })),
  ).toEqual({ upgraded: true, wear: 49, cameraReady: true });
  await strikeWalker(page);
  expect(errors).toEqual([]);
});
