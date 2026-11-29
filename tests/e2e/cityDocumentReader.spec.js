import { test, expect } from "@playwright/test";

async function openRegistry(page) {
  await page.keyboard.press("KeyE");
  await page.waitForFunction(
    () => document.getElementById("reader").style.display === "flex",
    null,
    { timeout: 10000 },
  );
}

test("документ: чтение, пауза, повторное открытие и журнал после сейва", async ({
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
    const nina = c.survivors.find((s) => s.id === "nina");
    nina.state = "rescued";
    nina.campId = "motel";
    c.campaign.sync();
    const object = c.interactions.objects.find(
      (o) => o.id === "motel_registry",
    );
    c.teleport(object.x, object.y + 0.8);
  });

  await openRegistry(page);
  await expect(page.locator("#reader h2")).toHaveText("Регистрационная книга");
  await expect(page.locator("#reader .reader-text")).toContainText(
    "Номер 9 — пусто",
  );
  await page.screenshot({ path: ".cache/document_reader.png" });
  const stageAfterFirst = await page.evaluate(
    () => window.__city.quests.stages.m06,
  );
  const before = await page.evaluate(() => ({
    x: window.__city.player.x,
    y: window.__city.player.y,
  }));
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(250);
  await page.keyboard.up("KeyW");
  expect(
    await page.evaluate(() => ({
      x: window.__city.player.x,
      y: window.__city.player.y,
    })),
  ).toEqual(before);
  await page.keyboard.press("KeyE");
  await expect(page.locator("#reader")).toBeHidden();

  await openRegistry(page);
  expect(await page.evaluate(() => window.__city.quests.stages.m06)).toBe(
    stageAfterFirst,
  );
  await page.keyboard.press("Escape");
  await expect(page.locator("#reader")).toBeHidden();
  await page.evaluate(() => window.__city.save());
  await page.goto("/?nb=9");
  await page.waitForFunction(() => window.__city?.campaign);
  expect(
    await page.evaluate(() =>
      window.__city.story.clues.includes("empty_rooms"),
    ),
  ).toBe(true);

  await page.keyboard.press("KeyJ");
  await page.locator('button[data-read="motel_registry"]').click();
  await expect(page.locator("#reader h2")).toHaveText("Регистрационная книга");
  await expect(page.locator("#reader .reader-text")).toContainText(
    "свободных мест нет",
  );
  await page.keyboard.press("Escape");
  await expect(page.locator("#reader")).toBeHidden();
  expect(errors).toEqual([]);
});
