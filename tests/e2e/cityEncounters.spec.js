import { test, expect } from "@playwright/test";

async function prepareEncounter(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?new=1&intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.encounters);
  await page.evaluate(() => {
    const c = window.__city;
    c.quests.states = {};
    c.quests.done = ["m01"];
    const building = c.city.buildings.find(
      (b) => !b.locationId && b.floors === 1 && b.w > 10 && b.h > 9,
    );
    c.teleport(building.x + building.w / 2, building.y + building.h / 2);
    c.encounters.cooldowns.global = 0;
    c.encounters.scanIn = 0;
    c.give("scrap", 2);
  });
  await page.waitForFunction(
    () => window.__city.encounters.active?.cardId === "locked_survivor",
    null,
    { timeout: 12000 },
  );
  return errors;
}

async function talk(page) {
  await page.evaluate(() => {
    const c = window.__city;
    const npc = c.npcs.find((n) => n.encounterId === c.encounters.active.id);
    c.teleport(npc.x, npc.y + 0.4);
  });
  await page.keyboard.press("KeyE");
  await page.waitForFunction(
    () => !!window.__city.campaign.dialogue.conversation,
  );
  await page.keyboard.press("KeyE");
  await expect(page.locator("#dlg .dlg-choices")).toBeVisible();
}

test("встреча: цена, последствия, спутник и запрет повторной награды", async ({
  page,
}) => {
  const errors = await prepareEncounter(page);
  const spawned = await page.evaluate(() => ({
    distance: Math.hypot(
      window.__city.encounters.active.x - window.__city.player.x,
      window.__city.encounters.active.y - window.__city.player.y,
    ),
    npcs: window.__city.npcs.filter((n) => n.encounterId).length,
  }));
  expect(spawned.distance).toBeGreaterThanOrEqual(24);
  expect(spawned.npcs).toBe(1);
  await talk(page);
  const before = await page.evaluate(() => ({
    scrap: window.__city.inv.slots.find((s) => s?.id === "scrap")?.n,
    cans: window.__city.inv.slots
      .filter((s) => s?.id === "can")
      .reduce((sum, s) => sum + s.n, 0),
    trust: window.__city.camps.find((c) => c.id === "park").trust,
  }));
  await page
    .locator("#dlg button")
    .filter({ hasText: "Подделать замок" })
    .click();
  const resolved = await page.evaluate(() => {
    const c = window.__city;
    return {
      completed: c.encounters.completed.length,
      scrap: c.inv.slots.find((s) => s?.id === "scrap")?.n,
      cans: c.inv.slots
        .filter((s) => s?.id === "can")
        .reduce((sum, s) => sum + s.n, 0),
      trust: c.camps.find((camp) => camp.id === "park").trust,
      followers: c.survivors.filter(
        (s) => s.encounterId && s.state === "following",
      ).length,
      zombies: c.city.zombies.filter(
        (z) => z.questGroup === c.encounters.completed[0],
      ).length,
      dialogue: c.campaign.dialogue.conversation,
    };
  });
  expect(resolved.completed).toBe(1);
  expect(resolved.scrap).toBe(before.scrap - 1);
  expect(resolved.cans).toBe(before.cans + 1);
  expect(resolved.trust).toBe(before.trust + 5);
  expect(resolved.followers).toBe(1);
  expect(resolved.zombies).toBe(3);
  expect(resolved.dialogue).toBeNull();

  await page.evaluate(() => window.__city.save());
  await page.goto("/?intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.encounters);
  const restored = await page.evaluate(() => ({
    active: window.__city.encounters.active,
    completed: window.__city.encounters.completed.length,
    followers: window.__city.survivors.filter(
      (s) => s.encounterId && s.state === "following",
    ).length,
    dynamicNpcs: window.__city.npcs.filter((n) => n.encounterId).length,
  }));
  expect(restored).toEqual({
    active: null,
    completed: 1,
    followers: 1,
    dynamicNpcs: 0,
  });
  expect(errors).toEqual([]);
});

test("активная встреча восстанавливается без дублей NPC и зомби", async ({
  page,
}) => {
  const errors = await prepareEncounter(page);
  const before = await page.evaluate(() => {
    const c = window.__city;
    const id = c.encounters.active.id;
    c.save();
    return id;
  });
  await page.goto("/?intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.encounters?.active);
  const restored = await page.evaluate((id) => {
    const c = window.__city;
    return {
      id: c.encounters.active.id,
      npcs: c.npcs.filter((n) => n.encounterId === id).length,
      zombies: c.city.zombies.filter((z) => z.questGroup === id).length,
    };
  }, before);
  expect(restored).toEqual({ id: before, npcs: 1, zombies: 1 });
  await talk(page);
  await page
    .locator("#dlg button")
    .filter({ hasText: "вернусь с инструментом" })
    .click();
  expect(await page.evaluate(() => window.__city.encounters.active)).toBeNull();
  expect(errors).toEqual([]);
});

test("отложенное последствие переживает сейв и применяется один раз", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?new=1&intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.encounters);
  await page.evaluate(() => {
    const c = window.__city;
    c.quests.states = {};
    c.quests.done = ["m01", "m02"];
    const building = c.city.buildings.find(
      (b) => !b.locationId && b.floors === 1 && b.w > 10 && b.h > 9,
    );
    c.teleport(building.x + building.w / 2, building.y + building.h / 2);
    for (const id of [
      "locked_survivor",
      "marauder_cache",
      "radio_call",
      "barricaded_house",
      "lost_companion",
      "trader_request",
      "false_safety",
    ])
      c.encounters.cooldowns.cards[id] = 10000;
    c.encounters.cooldowns.global = 0;
    c.encounters.scanIn = 0;
    c.give("meds", 2);
  });
  await page.waitForFunction(
    () => window.__city.encounters.active?.cardId === "injured_motorist",
  );
  await talk(page);
  const trustBefore = await page.evaluate(
    () => window.__city.camps.find((camp) => camp.id === "motel").trust,
  );
  await page
    .locator("#dlg button")
    .filter({ hasText: "Перевязать рану" })
    .click();
  expect(
    await page.evaluate(() => window.__city.encounters.scheduled),
  ).toHaveLength(1);
  const trustImmediate = await page.evaluate(
    () => window.__city.camps.find((camp) => camp.id === "motel").trust,
  );
  expect(trustImmediate).toBe(trustBefore + 5);
  await page.evaluate(() => window.__city.save());
  await page.goto("/?intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.encounters);
  expect(
    await page.evaluate(() => window.__city.encounters.scheduled),
  ).toHaveLength(1);
  await page.evaluate(() => {
    window.__city.encounters.scheduled[0].remaining = 0.2;
  });
  await page.waitForFunction(
    () => window.__city.story.flags.enc_motorist_returned,
  );
  expect(
    await page.evaluate(() => ({
      trust: window.__city.camps.find((camp) => camp.id === "motel").trust,
      scheduled: window.__city.encounters.scheduled.length,
      followers: window.__city.survivors.filter((s) => s.encounterId).length,
    })),
  ).toEqual({ trust: trustImmediate + 2, scheduled: 0, followers: 1 });
  expect(errors).toEqual([]);
});

test("ремонт машины: цена, пассажир, поездка и restore по UID", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?new=1&intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.encounters);
  await page.evaluate(() => {
    const c = window.__city;
    c.quests.states = {};
    c.quests.done = ["m01", "m02"];
    const building = c.city.buildings.find(
      (b) => !b.locationId && b.floors === 1 && b.w > 10 && b.h > 9,
    );
    c.teleport(building.x + building.w / 2, building.y + building.h / 2);
    for (const id of [
      "locked_survivor",
      "marauder_cache",
      "radio_call",
      "barricaded_house",
      "lost_companion",
      "trader_request",
      "false_safety",
    ])
      c.encounters.cooldowns.cards[id] = 10000;
    c.encounters.cooldowns.global = 0;
    c.encounters.scanIn = 0;
    c.give("part", 2);
    c.give("fuel", 2);
  });
  await page.waitForFunction(
    () => window.__city.encounters.active?.cardId === "injured_motorist",
  );
  await talk(page);
  await page
    .locator("#dlg button")
    .filter({ hasText: "Починить машину" })
    .click();
  const repaired = await page.evaluate(() => {
    const c = window.__city;
    const id = `${c.encounters.completed[0]}:restored_car`;
    const car = c.city.cars.find((item) => item.uid === id);
    c.teleport(car.x + 1, car.y + 0.5);
    return { id, fuel: car.fuel, wreck: car.wreck };
  });
  expect(repaired.fuel).toBe(8);
  expect(repaired.wreck).toBe(false);
  await page.keyboard.press("KeyE");
  await page.waitForFunction(
    (id) => window.__city.veh.inCar?.uid === id,
    repaired.id,
  );
  await page.waitForFunction(() =>
    window.__city.survivors.some((s) => s.encounterId && s.state === "riding"),
  );
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(700);
  await page.keyboard.up("KeyW");
  const before = await page.evaluate(() => {
    const c = window.__city;
    const car = c.veh.inCar;
    car.v = 0;
    c.save();
    return { x: car.x, y: car.y };
  });
  await page.goto("/?intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.encounters);
  const after = await page.evaluate((id) => {
    const c = window.__city;
    const cars = c.city.cars.filter((car) => car.uid === id);
    return {
      count: cars.length,
      x: cars[0]?.x,
      y: cars[0]?.y,
      fuel: cars[0]?.fuel,
      wreck: cars[0]?.wreck,
      follower: c.survivors.some(
        (s) => s.encounterId && s.state === "following",
      ),
    };
  }, repaired.id);
  expect(after.count).toBe(1);
  expect(after.x).toBeCloseTo(before.x, 1);
  expect(after.y).toBeCloseTo(before.y, 1);
  expect(after.fuel).toBeLessThan(8);
  expect(after.wreck).toBe(false);
  expect(after.follower).toBe(true);
  expect(errors).toEqual([]);
});
