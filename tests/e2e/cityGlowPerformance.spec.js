import { test, expect } from "@playwright/test";

test("подсветка двери: кэшированное свечение без торможения и с рабочим открытием", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.campaign);
  await page.evaluate(() => {
    const c = window.__city;
    c.quests.states = { m00: "active" };
    c.quests.stages = { m00: 1 };
    c.campaign.sync();
    const crate = c.loot.containers.find((o) => o.id === "gas_training_wood");
    c.teleport(crate.x, crate.y + 1.2);
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".cache/crate_cached_glow.png" });
  await page.evaluate(() => {
    const c = window.__city;
    c.quests.states = { m01: "active" };
    c.quests.stages = { m01: 1 };
    if (!c.quests.done.includes("m00")) c.quests.done.push("m00");
    c.campaign.sync();
    const object = c.interactions.objects.find((o) => o.id === "gas_door");
    c.teleport(object.x, object.y + 1.2);
  });
  await page.waitForTimeout(500);

  const stats = await page.evaluate(() => {
    return new Promise((resolve) => {
      const intervals = [];
      const start = performance.now();
      let last = start;
      function frame(t) {
        intervals.push(t - last);
        last = t;
        if (t - start < 2500) requestAnimationFrame(frame);
        else
          resolve({
            intervals,
            queue: window.__city.bakeQueueSize(),
          });
      }
      requestAnimationFrame(frame);
    });
  });
  const sorted = [...stats.intervals].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length * 0.5)];
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  console.log("cached glow:", {
    frames: sorted.length,
    median,
    p95,
    queue: stats.queue,
  });
  expect(median).toBeLessThan(50);
  expect(p95).toBeLessThan(100);
  expect(stats.queue).toBe(0);
  await page.screenshot({ path: ".cache/gas_door_cached_glow.png" });

  await page.keyboard.press("KeyE");
  await page.waitForFunction(
    () =>
      window.__city.interactions.objects.find((o) => o.id === "gas_door")
        ?.unlocked,
    undefined,
    { timeout: 5000 },
  );
  expect(errors).toEqual([]);
});
