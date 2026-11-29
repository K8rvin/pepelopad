import { test, expect } from "@playwright/test";

test("мотель: регистрационная книга отображается отдельным ассетом", async ({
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
    c.quests.stages = { m06: 2 };
    c.quests.done = defs
      .filter((q) => q.kind === "main" && q.id < "m06")
      .map((q) => q.id);
    c.story.flags.room9_open = true;
    const nina = c.survivors.find((s) => s.id === "nina");
    nina.state = "rescued";
    nina.campId = "motel";
    c.campaign.sync();
    const object = c.interactions.objects.find(
      (o) => o.id === "motel_registry",
    );
    c.teleport(object.x - 1.2, object.y + 1.4);
    c.cam.x = c.player.x;
    c.cam.y = c.player.y;
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: ".cache/motel_registry.png" });
  expect(
    await page.evaluate(
      () =>
        window.__city.interactions.objects.find(
          (o) => o.id === "motel_registry",
        )?.visible,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
