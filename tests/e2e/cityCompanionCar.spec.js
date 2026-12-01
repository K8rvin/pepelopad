import { test, expect } from "@playwright/test";

test("спутник садится в машину跟随 и выходит следом", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.survivors);

  // делаем спутника следующим и сажаем игрока в машину
  await page.evaluate(() => {
    const c = window.__city;
    const s = c.survivors[0];
    s.state = "following";
    s.hidden = false;
    s.x = c.player.x + 1;
    s.y = c.player.y;
    c.veh.inCar = c.city.cars[0];
  });
  await page.waitForTimeout(250);
  const riding = await page.evaluate(() => {
    const c = window.__city;
    return { state: c.survivors[0].state, passenger: c.hud };
  });
  expect(riding.state).toBe("riding");
  expect(await page.locator("#hud").textContent()).toContain("Пассажир");

  // высадка — спутник снова следует
  await page.evaluate(() => {
    window.__city.veh.inCar = null;
  });
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => window.__city.survivors[0].state)).toBe(
    "following",
  );
  expect(errors).toEqual([]);
});

test("лечение спутника клавишей L тратит бинт", async ({ page }) => {
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.survivors);
  await page.evaluate(() => {
    const c = window.__city;
    const s = c.survivors[0];
    s.state = "following";
    s.hidden = false;
    s.hp = 20;
    s.x = c.player.x + 1;
    s.y = c.player.y;
    c.inv.slots.fill(null);
    c.give("meds", 2);
  });
  await page.keyboard.press("KeyL");
  await page.waitForTimeout(120);
  const after = await page.evaluate(() => {
    const c = window.__city;
    return {
      hp: c.survivors[0].hp,
      meds: c.inv.slots.find((s) => s && s.id === "meds")?.n ?? 0,
    };
  });
  expect(after.hp).toBe(50);
  expect(after.meds).toBe(1);
});
