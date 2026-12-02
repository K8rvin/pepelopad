import { test, expect } from "@playwright/test";

test("сейв с чужой версией генерации: прогресс жив, мир и позиция сброшены", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.city);
  const spawn = await page.evaluate(() => {
    const c = window.__city;
    c.survival.day = 4;
    c.city.zombies[0].hp = 13;
    return { x: c.player.x, y: c.player.y };
  });
  await page.evaluate(() => {
    const c = window.__city;
    c.teleport(c.player.x + 60, c.player.y + 60);
    c.save();
  });
  // патчим сейв до скриптов приложения: pagehide старой страницы успевает
  // перезаписать localStorage автосейвом, поэтому правка внутри evaluate
  // не дожила бы до перезагрузки
  await page.addInitScript(() => {
    const raw = localStorage.getItem("pepelopad_city_v8");
    if (!raw) return;
    const data = JSON.parse(raw);
    data.genVersion = 999;
    localStorage.setItem("pepelopad_city_v8", JSON.stringify(data));
  });
  await page.goto("/");
  await page.waitForFunction(() => window.__city?.city);
  const after = await page.evaluate(() => {
    const c = window.__city;
    return {
      x: c.player.x,
      y: c.player.y,
      day: c.survival.day,
      hp: c.city.zombies[0].hp,
    };
  });
  expect(after.x).toBeCloseTo(spawn.x, 1);
  expect(after.y).toBeCloseTo(spawn.y, 1);
  expect(after.day).toBe(4); // прогресс сохранён
  expect(after.hp).not.toBe(13); // мир перегенерирован
  expect(errors).toEqual([]);
});
