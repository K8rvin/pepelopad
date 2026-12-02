import { test, expect } from "@playwright/test";

async function boot(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?new=1&intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.city?.stream);
  return errors;
}

test("стриминг не дублирует и не воскрешает зомби при A→B→A", async ({
  page,
}) => {
  const errors = await boot(page);
  const initial = await page.evaluate(() => {
    const c = window.__city;
    const target = [...c.city.stream.catalog.values()].find(
      (z) => Math.hypot(z.x - c.player.x, z.y - c.player.y) > 180,
    );
    return {
      active: c.city.zombies.length,
      total: c.city.stream.catalog.size,
      start: { x: c.player.x, y: c.player.y },
      target: { id: target.id, x: target.x, y: target.y },
    };
  });
  expect(initial.total).toBeGreaterThan(initial.active);
  expect(initial.active).toBeLessThan(100);

  await page.evaluate((target) => {
    const c = window.__city;
    c.teleport(target.x, target.y);
    const zombie = c.city.stream.getById(target.id);
    zombie.hp = 0;
    zombie.dead = true;
  }, initial.target);
  await page.evaluate(
    (start) => window.__city.teleport(start.x, start.y),
    initial.start,
  );
  expect(
    await page.evaluate(
      (id) => window.__city.city.stream.active.has(id),
      initial.target.id,
    ),
  ).toBe(false);
  await page.evaluate(
    (target) => window.__city.teleport(target.x, target.y),
    initial.target,
  );

  const returned = await page.evaluate((id) => {
    const matches = window.__city.city.zombies.filter((z) => z.uid === id);
    return {
      count: matches.length,
      dead: matches[0]?.dead,
      hp: matches[0]?.hp,
      total: window.__city.city.stream.catalog.size,
    };
  }, initial.target.id);
  expect(returned).toEqual({
    count: 1,
    dead: true,
    hp: 0,
    total: initial.total,
  });
  expect(errors).toEqual([]);
});

test("дальний сейв восстанавливает весь каталог, динамические ID и машину по UID", async ({
  page,
}) => {
  const errors = await boot(page);
  const before = await page.evaluate(() => {
    const c = window.__city;
    const target = [...c.city.stream.catalog.values()].find(
      (z) => Math.hypot(z.x - c.player.x, z.y - c.player.y) > 180,
    );
    c.teleport(target.x, target.y);
    for (const active of c.city.zombies) active.dead = true;
    const zombie = c.city.stream.getById(target.id);
    zombie.hp = 37;
    const dynamic = c.spawn(target.x + 3, target.y + 2, "runner");
    dynamic.dead = true;
    const car = c.city.cars[0];
    car.x = target.x + 8;
    car.y = target.y + 6;
    car.heading = 1.25;
    car.wreck = true;
    c.save();
    const saved = JSON.parse(localStorage.getItem("pepelopad_city_v8"));
    return {
      x: target.x,
      y: target.y,
      staticId: target.id,
      dynamicId: dynamic.uid,
      carId: car.uid,
      total: c.city.stream.catalog.size,
      savedTotal: saved.zombies.length,
      savedStatic: saved.zombies.some((z) => z.id === target.id && z.hp === 37),
      savedDynamic: saved.zombies.some((z) => z.id === dynamic.uid),
      bytes: JSON.stringify(saved).length,
    };
  });
  expect(before.savedTotal).toBeLessThan(before.total);
  expect(before.savedStatic).toBe(true);
  expect(before.savedDynamic).toBe(true);

  await page.goto("/?intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.city?.stream);
  const after = await page.evaluate((before) => {
    const c = window.__city;
    const car = c.city.cars.find((item) => item.uid === before.carId);
    const dynamic = c.city.stream.getById(before.dynamicId);
    const spawned = c.spawn(c.player.x + 2, c.player.y + 2, "walker");
    return {
      x: c.player.x,
      y: c.player.y,
      total: c.city.stream.catalog.size,
      active: c.city.zombies.length,
      staticHp: c.city.stream.getById(before.staticId).hp,
      dynamicType: dynamic.type,
      dynamicCount: c.city.zombies.filter((z) => z.uid === before.dynamicId)
        .length,
      nextId: spawned.uid,
      car: car && {
        x: car.x,
        y: car.y,
        heading: car.heading,
        wreck: car.wreck,
      },
    };
  }, before);
  expect(after.x).toBeCloseTo(before.x, 1);
  expect(after.y).toBeCloseTo(before.y, 1);
  expect(after.total).toBe(before.total + 1);
  expect(after.active).toBeLessThan(after.total);
  expect(after.staticHp).toBe(37);
  expect(after.dynamicType).toBe("runner");
  expect(after.dynamicCount).toBe(1);
  expect(after.nextId).not.toBe(before.dynamicId);
  expect(after.car).toEqual({
    x: before.x + 8,
    y: before.y + 6,
    heading: 1.25,
    wreck: true,
  });
  expect(errors).toEqual([]);
});

test("осада продолжается у ворот, когда игрок далеко", async ({ page }) => {
  const errors = await boot(page);
  const started = await page.evaluate(() => {
    const c = window.__city;
    c.quests.states = { m15: "active" };
    c.quests.stages.m15 = 2;
    c.story.flags.generator_repaired = true;
    c.campaign.sync();
    const object = c.interactions.objects.find(
      (o) => o.id === "motel_siege_start",
    );
    const result = c.campaign.interact(object);
    const gate = c.siege.gate;
    const ids = c.city.zombies
      .filter((z) => z.questGroup === "motel_siege_1")
      .map((z) => z.uid);
    c.teleport(gate.x > c.city.SIZE / 2 ? 20 : c.city.SIZE - 20, 20);
    return { ok: result.ok, ids, gate: { x: gate.x + gate.w / 2, y: gate.y } };
  });
  expect(started.ok).toBe(true);
  expect(started.ids.length).toBeGreaterThan(0);
  await page.waitForTimeout(600);
  const pinned = await page.evaluate(({ ids, gate }) => {
    const c = window.__city;
    const wave = c.city.zombies.filter((z) => ids.includes(z.uid));
    for (const z of wave) {
      z.x = gate.x;
      z.y = gate.y;
      z.attackCd = 1;
    }
    return {
      active: wave.length,
      phase: c.siege.phase,
      allNearGate: wave.every(
        (z) => Math.hypot(z.x - gate.x, z.y - gate.y) < 128,
      ),
    };
  }, started);
  expect(pinned).toEqual({
    active: started.ids.length,
    phase: "combat",
    allNearGate: true,
  });
  await page.waitForFunction(
    () => window.__city.siege.gateHp < window.__city.siege.gateMaxHp,
  );
  expect(await page.evaluate(() => window.__city.siege.phase)).toBe("combat");
  expect(errors).toEqual([]);
});
