import { test, expect } from "@playwright/test";

async function waitForFists(page) {
  await page.waitForFunction(() => window.__city.player.weapon === "fists");
  await expect(page.locator("#hudWeapons")).toContainText("Кулаки");
}

test("потеря последнего оружия: drop, склады, последний камень и старый сейв", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.inv);
  await page.evaluate(() => {
    const c = window.__city;
    c.inv.slots.fill(null);
    c.give("bat", 1);
    c.player.weaponUpgrades.bat = true;
  });
  await page.keyboard.press("Digit2");
  await page.keyboard.press("KeyI");
  await page.locator('.slot[data-slot="0"]').click();
  await page.locator('button[data-act="drop"]').click();
  await waitForFists(page);
  expect(
    await page.evaluate(() => window.__city.player.weaponUpgrades.bat),
  ).toBe(true);
  await page.keyboard.press("KeyE");

  await page.evaluate(() => {
    const c = window.__city;
    c.give("knife", 1);
    const car = c.city.cars.find((item) => !item.wreck);
    c.teleport(car.x, car.y);
  });
  await page.keyboard.press("Digit3");
  await page.keyboard.press("KeyT");
  await expect(page.locator("#ui")).toContainText("Багажник");
  await page.locator('.slot[data-side="inv"][data-slot="0"]').click();
  await waitForFists(page);
  expect(
    await page.evaluate(() =>
      window.__city.city.cars.some((car) =>
        car.trunk?.slots.some((slot) => slot?.id === "knife"),
      ),
    ),
  ).toBe(true);
  await page.keyboard.press("KeyE");

  await page.evaluate(() => {
    const c = window.__city;
    c.base.founded = true;
    c.give("bat", 1);
  });
  await page.keyboard.press("Digit2");
  await page.keyboard.press("KeyV");
  await expect(page.locator("#ui")).toContainText("Склад базы");
  await page.locator('.slot[data-side="inv"][data-slot="0"]').click();
  await waitForFists(page);
  expect(
    await page.evaluate(() =>
      window.__city.base.storage.slots.some((slot) => slot?.id === "bat"),
    ),
  ).toBe(true);
  await page.keyboard.press("KeyE");

  await page.evaluate(() => {
    const c = window.__city;
    c.give("pistol", 1);
    c.story.home.unlocked = true;
  });
  await page.keyboard.press("Digit5");
  await page.evaluate(() => window.__city.ui.openHome());
  await page.locator('.slot[data-side="inv"][data-slot="0"]').click();
  await waitForFists(page);
  expect(
    await page.evaluate(() =>
      window.__city.story.home.storage.some((slot) => slot?.id === "pistol"),
    ),
  ).toBe(true);
  await page.keyboard.press("KeyE");

  await page.evaluate(() => window.__city.give("stone", 1));
  await page.keyboard.press("Digit6");
  await page.mouse.click(760, 360);
  await page.waitForFunction(
    () =>
      window.__city.player.weapon === "fists" &&
      !window.__city.inv.slots.some((slot) => slot?.id === "stone"),
  );

  await page.evaluate(() => {
    const c = window.__city;
    window.__fistsTarget = c.spawn(c.player.x + 1, c.player.y, "walker");
  });
  const point = await page.evaluate(() => {
    const c = window.__city;
    const target = window.__fistsTarget;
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
    .poll(() => page.evaluate(() => window.__fistsTarget.hp))
    .toBe(63);

  await page.evaluate(() => {
    window.__city.save();
    const key = "pepelopad_city_v8";
    const data = JSON.parse(localStorage.getItem(key));
    data.player.weapon = "bat";
    data.player.weaponUpgrades = { bat: true };
    data.inv = [];
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.goto("/");
  await page.waitForFunction(() => window.__city?.player);
  expect(
    await page.evaluate(() => ({
      weapon: window.__city.player.weapon,
      upgraded: window.__city.player.weaponUpgrades.bat,
    })),
  ).toEqual({ weapon: "fists", upgraded: true });
  expect(errors).toEqual([]);
});
