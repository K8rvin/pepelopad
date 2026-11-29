import { test, expect } from "@playwright/test";

test("мотель: дверь №9 стоит во внутреннем проёме и исчезает после открытия", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.campaign);
  await page.evaluate(() => {
    const c = window.__city;
    const defs = c.campaign.context().questDefs;
    c.quests.states = { m06: "active" };
    c.quests.stages = { m06: 1 };
    c.quests.done = defs
      .filter((q) => q.kind === "main" && q.id < "m06")
      .map((q) => q.id);
    c.story.flags.oleg_free = true;
    c.story.flags.room9_force = true;
    const nina = c.survivors.find((s) => s.id === "nina");
    nina.state = "rescued";
    nina.campId = "motel";
    const motel = c.camps.find((camp) => camp.id === "motel");
    if (!motel.rescued.includes("nina")) motel.rescued.push("nina");
    c.campaign.sync();
    const object = c.interactions.objects.find((o) => o.id === "motel_room9");
    c.teleport(object.x, object.y + 1.2);
    c.cam.x = c.player.x;
    c.cam.y = c.player.y;
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: ".cache/motel_room9_locked.png" });
  await page.keyboard.press("KeyZ");
  await page.waitForTimeout(250);
  await page.screenshot({ path: ".cache/motel_room9_locked_zoom2.png" });
  await page.keyboard.press("KeyZ");
  expect(
    await page.evaluate(
      () =>
        window.__city.interactions.objects.find((o) => o.id === "motel_room9")
          ?.unlocked || false,
    ),
  ).toBe(false);

  await page.keyboard.press("KeyE");
  await page.waitForFunction(
    () =>
      window.__city.interactions.objects.find((o) => o.id === "motel_room9")
        ?.unlocked,
    null,
    { timeout: 10000 },
  );
  expect(
    await page.evaluate(
      () =>
        window.__city.interactions.objects.find((o) => o.id === "motel_room9")
          ?.unlocked,
    ),
  ).toBe(true);
  await page.screenshot({ path: ".cache/motel_room9_open.png" });
  expect(errors).toEqual([]);
});
