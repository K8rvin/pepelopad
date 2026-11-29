import { test, expect } from "@playwright/test";

test("палатки: увеличенный спрайт, проход сзади и отладочный контур", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.camps);
  await page.keyboard.press("KeyZ");
  await page.evaluate(() => {
    const c = window.__city;
    const camp = c.camps.find((item) => item.id === "park");
    c.teleport(camp.x - 4.8, camp.y - 5.2);
  });
  await page.waitForTimeout(700);
  await page.screenshot({ path: ".cache/camp_tent_behind.png" });

  await page.evaluate(() => {
    const c = window.__city;
    const camp = c.camps.find((item) => item.id === "park");
    c.teleport(camp.x - 1.9, camp.y - 0.8);
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: ".cache/camp_tent_front.png" });

  await page.keyboard.press("F8");
  await page.waitForTimeout(150);
  await page.screenshot({ path: ".cache/camp_tent_contours.png" });

  await page.evaluate(() => {
    const c = window.__city;
    const container = c.city.containers.find(
      (item) => !item.dead && item.kind !== "crate",
    );
    c.teleport(container.x, container.y + 1.8);
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".cache/dumpster_contour.png" });
  expect(errors).toEqual([]);
});

test("контейнер: заднее наложение скрыто, переднее остаётся видимым", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.campaign);
  await page.evaluate(() => {
    const c = window.__city;
    const container = c.city.containers.find(
      (item) => !item.dead && item.kind !== "crate",
    );
    for (const zombie of c.city.zombies) zombie.dead = true;
    c.teleport(container.x + 0.4, container.y - 0.8);
    document.getElementById("levelup").style.display = "none";
  });
  await page.waitForTimeout(250);
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    document.getElementById("pause").style.display = "none";
  });
  await page.screenshot({ path: ".cache/dumpster_behind_fixed.png" });

  await page.evaluate(() => {
    const c = window.__city;
    const container = c.city.containers.find(
      (item) => !item.dead && item.kind !== "crate",
    );
    c.teleport(container.x + 1.8, container.y + 1.8);
  });
  await page.screenshot({ path: ".cache/dumpster_front_fixed.png" });
  expect(errors).toEqual([]);
});

test("столб: новый спрайт, персонаж спереди виден, сзади перекрыт", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.campaign);
  await page.evaluate(() => {
    const c = window.__city;
    const lamp = c.city.lamps.find((item) => !item.dead);
    for (const zombie of c.city.zombies) zombie.dead = true;
    c.teleport(lamp.x, lamp.y + 0.8);
    document.getElementById("levelup").style.display = "none";
  });
  await page.waitForTimeout(250);
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    document.getElementById("pause").style.display = "none";
  });
  await page.screenshot({ path: ".cache/street_lamp_front.png" });
  await page.evaluate(() => {
    const c = window.__city;
    const lamp = c.city.lamps.find((item) => !item.dead);
    c.teleport(lamp.x, lamp.y - 0.8);
  });
  await page.screenshot({ path: ".cache/street_lamp_behind.png" });
  expect(errors).toEqual([]);
});

test("палатка: Громов и игрок сзади скрыты, спереди видны", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.npcs);
  await page.keyboard.press("KeyZ");
  await page.evaluate(() => {
    const c = window.__city;
    const camp = c.camps.find((item) => item.id === "motel");
    for (const zombie of c.city.zombies) zombie.dead = true;
    c.teleport(camp.x, camp.y + 4);
    document.getElementById("levelup").style.display = "none";
  });
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    document.getElementById("pause").style.display = "none";
  });
  await page.screenshot({ path: ".cache/camp_tent_gromov_behind_fixed.png" });

  await page.evaluate(() => {
    const c = window.__city;
    const camp = c.camps.find((item) => item.id === "motel");
    c.teleport(camp.x - 4.8, camp.y - 4);
  });
  await page.screenshot({ path: ".cache/camp_tent_player_behind_fixed.png" });

  await page.evaluate(() => {
    const c = window.__city;
    const camp = c.camps.find((item) => item.id === "motel");
    c.teleport(camp.x - 1.4, camp.y - 0.2);
  });
  await page.screenshot({ path: ".cache/camp_tent_player_front_fixed.png" });
  expect(errors).toEqual([]);
});

test("электрический шкаф: увеличенный спрайт рядом с персонажем", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.city);
  await page.keyboard.press("KeyZ");
  await page.evaluate(() => {
    const c = window.__city;
    const cabinet = c.city.electricCabinets.find((item) => !item.dead);
    for (const zombie of c.city.zombies) zombie.dead = true;
    c.teleport(cabinet.x + 1.4, cabinet.y + 0.2);
    document.getElementById("levelup").style.display = "none";
  });
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    document.getElementById("pause").style.display = "none";
  });
  await page.screenshot({ path: ".cache/electric_cabinet_large.png" });
  expect(errors).toEqual([]);
});
