import { test, expect } from "@playwright/test";

test("туман войны: стена скрывает врага и minimap не выдаёт его", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?new=1&intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.visibility);
  const result = await page.evaluate(() => {
    const c = window.__city;
    const building = c.city.buildings.find(
      (b) => !b.locationId && b.floors === 1 && b.w > 10 && b.h > 9,
    );
    const player = c.player;
    player.x = building.x + building.w / 2;
    player.y = building.y + building.h / 2;
    player.floor = 0;
    c.cam.x = player.x;
    c.cam.y = player.y;
    for (const zombie of c.city.zombies) zombie.dead = true;
    const hidden = c.spawn(building.x - 2, player.y, "walker");
    const visible = c.spawn(player.x + 1, player.y, "walker");
    c.visibility.update(player);
    const state = () => ({
      player,
      zombies: [hidden],
      visibility: c.visibility,
      camps: [],
      base: {},
      questTarget: null,
      sideQuestTarget: null,
      companion: null,
      car: null,
    });
    const draw = () => {
      c.map.update(1, state());
      c.map.update(1, state());
      return document.getElementById("minimap").toDataURL();
    };
    const withoutEnemy = draw();
    c.city.zombies.length = 0;
    const withoutAnyone = draw();
    c.city.zombies.push(hidden);
    const withHiddenEnemy = draw();
    c.visibility.setEnhanced(true);
    const withAssist = draw();
    c.visibility.setEnhanced(false);
    return {
      hiddenVisible: c.visibility.isVisible(hidden),
      visibleVisible: c.visibility.isVisible(visible),
      withoutEnemy,
      withoutAnyone,
      withHiddenEnemy,
      withAssist,
      visibleCells: c.visibility.cellCount,
    };
  });
  expect(result.hiddenVisible).toBe(false);
  expect(result.visibleVisible).toBe(true);
  expect(result.withoutAnyone).toBe(result.withoutEnemy);
  expect(result.withHiddenEnemy).toBe(result.withoutEnemy);
  expect(result.withAssist).not.toBe(result.withoutEnemy);
  expect(result.visibleCells).toBeGreaterThan(0);
  await page.screenshot({ path: ".cache/fog_of_war.png" });
  expect(errors).toEqual([]);
});
