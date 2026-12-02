import { test, expect } from "@playwright/test";

test("дождь, холод, усталость и укрытие сохраняются через v8", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?new=1&intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.weather);
  await page.evaluate(() => {
    const c = window.__city;
    c.weather.rain = 1;
    c.weather.targetRain = 1;
    c.weather.fatigue = 80;
    c.weather.cold = 95;
  });
  await expect(page.locator("#hudWeather")).toContainText("Дождь");
  await expect(page.locator("#hudWeather")).toContainText("Усталость");
  await page.waitForFunction(() => window.__city.combat.playerHp < 100);
  await page.screenshot({ path: ".cache/weather_rain.png" });
  await page.evaluate(() => {
    const c = window.__city;
    const building = c.city.buildings.find(
      (b) => !b.locationId && b.floors === 1 && b.w > 10 && b.h > 9,
    );
    c.teleport(building.x + building.w / 2, building.y + building.h / 2);
  });
  await page.waitForFunction(() => window.__city.weather.cold < 90);
  const before = await page.evaluate(() => {
    const c = window.__city;
    c.save();
    return {
      rain: c.weather.rain,
      fatigue: c.weather.fatigue,
      cold: c.weather.cold,
    };
  });
  await page.goto("/?intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.weather);
  const after = await page.evaluate(() => ({
    rain: window.__city.weather.rain,
    fatigue: window.__city.weather.fatigue,
    cold: window.__city.weather.cold,
  }));
  expect(after.rain).toBeCloseTo(before.rain, 1);
  expect(after.fatigue).toBeCloseTo(before.fatigue, 1);
  expect(Math.abs(after.cold - before.cold)).toBeLessThan(2);
  expect(after.cold).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
