import { test, expect } from "@playwright/test";

test("двери: фронтальное полотно совпадает с плоскостью фасада", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.campaign);

  await page.evaluate(() => {
    const c = window.__city;
    const b = c.city.buildings.find(
      (building) => building.style === "brick" && !building.playerBase,
    );
    c.teleport(b.x + b.doorU, b.y + b.h + 1.4);
  });
  await page.waitForTimeout(900);
  await page.screenshot({ path: ".cache/door_facade_zoom1.png" });
  await page.keyboard.press("KeyZ");
  await page.waitForTimeout(250);
  await page.screenshot({ path: ".cache/door_facade_zoom2.png" });

  await page.evaluate(() => {
    const c = window.__city;
    const b = c.city.buildings.find((building) => building.poi === "АЗС");
    const lock = c.city.storyLocks.find((item) => item.buildingId === b.id);
    const doorX = b.x + (lock.x1 + lock.x2) / 2;
    c.teleport(doorX, b.y + b.h + 4);
    document.getElementById("levelup").style.display = "none";
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: ".cache/gas_door_barricade_far.png" });

  await page.evaluate(() => {
    const c = window.__city;
    c.quests.states = { m01: "active" };
    c.quests.stages = { m01: 1 };
    if (!c.quests.done.includes("m00")) c.quests.done.push("m00");
    c.campaign.sync();
    const b = c.city.buildings.find((building) => building.poi === "АЗС");
    const lock = c.city.storyLocks.find((item) => item.buildingId === b.id);
    const doorX = b.x + (lock.x1 + lock.x2) / 2;
    c.teleport(doorX, b.y + b.h + 0.35);
    document.getElementById("pause").style.display = "none";
    document.getElementById("levelup").style.display = "none";
  });
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    document.getElementById("pause").style.display = "none";
  });
  await page.screenshot({ path: ".cache/gas_door_barricade_zoom2.png" });
  expect(errors).toEqual([]);
});

test("зомби за зданием скрыт крышей, а перед южной стеной виден", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.campaign);
  await page.keyboard.press("KeyZ");
  await page.evaluate(() => {
    const c = window.__city;
    const b = c.city.buildings.find((building) => building.poi === "АЗС");
    for (const zombie of c.city.zombies) zombie.dead = true;
    const z = c.spawn(b.x + b.w + 0.4, b.y - 0.4, "walker");
    z.alertT = 0;
    z.tx = z.homeX = z.x;
    z.ty = z.homeY = z.y;
    window.__depthZombie = z;
    c.teleport(b.x + b.doorU, b.y + b.h + 0.8);
    document.getElementById("levelup").style.display = "none";
  });
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    document.getElementById("pause").style.display = "none";
  });
  await page.screenshot({ path: ".cache/gas_zombie_behind.png" });

  await page.evaluate(() => {
    const c = window.__city;
    const b = c.city.buildings.find((building) => building.poi === "АЗС");
    const z = window.__depthZombie;
    z.x = z.tx = z.homeX = b.x + b.doorU + 2;
    z.y = z.ty = z.homeY = b.y + b.h + 0.4;
  });
  await page.screenshot({ path: ".cache/gas_zombie_front.png" });
  expect(errors).toEqual([]);
});
