import { test, expect } from "@playwright/test";

test("отвлекающий бросок: хоткей 6, камень шумит и уводит зомби", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.inv);

  await page.evaluate(() => {
    const c = window.__city;
    c.inv.slots.fill(null);
    c.give("stone", 3);
  });
  await page.keyboard.press("Digit6");
  expect(await page.evaluate(() => window.__city.player.weapon)).toBe("stone");

  const target = await page.evaluate(() => {
    const c = window.__city;
    const p = c.player;
    const z = c.spawn(p.x + 6, p.y, "walker");
    z.alertT = 0;
    z.questGroup = "dtest";
    const { W, H, zoom } = c.view();
    const camS = { x: (c.cam.x - c.cam.y) * 32, y: (c.cam.x + c.cam.y) * 16 };
    const zs = { x: (z.x - z.y) * 32, y: (z.x + z.y) * 16 };
    return {
      x: (zs.x - camS.x) * zoom + W / 2,
      y: (zs.y - camS.y) * zoom + H / 2,
    };
  });
  await page.mouse.click(target.x, target.y);
  await page.waitForTimeout(900); // полёт + приземление

  const after = await page.evaluate(() => {
    const c = window.__city;
    const z = c.city.zombies.find((k) => k.questGroup === "dtest");
    return {
      stone: c.inv.slots.find((s) => s && s.id === "stone")?.n ?? 0,
      alert: z?.alertT ?? 0,
      fires: c.combat.fires.length,
    };
  });
  expect(after.stone).toBe(2);
  expect(after.alert).toBeGreaterThan(0);
  expect(after.fires).toBe(0);
  expect(errors).toEqual([]);
});
