import { test, expect } from "@playwright/test";

test("огнестрел: хоткей 5, выстрел тратит патроны и ранит зомби", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.inv);

  await page.evaluate(() => {
    const c = window.__city;
    c.inv.slots.fill(null);
    c.give("pistol", 1);
    c.give("ammo", 5);
  });
  await page.keyboard.press("Digit5");
  expect(await page.evaluate(() => window.__city.player.weapon)).toBe("pistol");

  // зомби перед игроком; считаем его экранную позицию для клика
  const target = await page.evaluate(() => {
    const c = window.__city;
    const p = c.player;
    const z = c.spawn(p.x + 5, p.y, "walker");
    z.alertT = 0;
    const { W, H, zoom } = c.view();
    const camS = { x: (c.cam.x - c.cam.y) * 32, y: (c.cam.x + c.cam.y) * 16 };
    const zs = { x: (z.x - z.y) * 32, y: (z.x + z.y) * 16 };
    return {
      x: (zs.x - camS.x) * zoom + W / 2,
      y: (zs.y - camS.y) * zoom + H / 2 - 0.9 * 32 * zoom,
      hp: z.hp,
    };
  });
  await page.mouse.click(target.x, target.y);
  await page.waitForTimeout(120);

  const after = await page.evaluate(() => {
    const c = window.__city;
    const z = c.city.zombies.find((k) => !k.dead && k.hp < 70);
    return {
      ammo: c.inv.slots.find((s) => s && s.id === "ammo")?.n ?? 0,
      hurt: !!z,
      tracers: c.combat.tracers.length,
    };
  });
  expect(after.ammo).toBe(4);
  expect(after.hurt).toBe(true);
  expect(errors).toEqual([]);
});
