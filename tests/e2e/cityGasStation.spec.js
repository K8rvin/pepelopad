import { test, expect } from "@playwright/test";

test("АЗС: навес, две колонки, двор и постоянное чучело", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.campaign);
  await page.evaluate(() => {
    const c = window.__city;
    const station = c.city.gasStations[0];
    for (const zombie of c.city.zombies) zombie.dead = true;
    c.teleport(station.x + station.w / 2, station.y + station.h + 4);
    document.getElementById("levelup").style.display = "none";
  });
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    const c = window.__city;
    const station = c.city.gasStations[0];
    c.cam.x = station.x + station.w / 2;
    c.cam.y = station.y + 2;
    document.getElementById("pause").style.display = "none";
  });
  await page.screenshot({ path: ".cache/gas_station_canopy.png" });
  expect(
    await page.evaluate(() => {
      const target = window.__city.interactions.objects.find(
        (o) => o.id === "gas_practice_target",
      );
      return target.visible;
    }),
  ).toBe(true);
  expect(errors).toEqual([]);
});
