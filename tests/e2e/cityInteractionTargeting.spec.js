import { test, expect } from "@playwright/test";

test("курсор выбирает рацию вместо более близкого Олега, без двойной подписи", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.campaign);
  await page.keyboard.press("KeyZ");
  await page.evaluate(() => {
    const c = window.__city;
    c.quests.states = { m01: "active" };
    c.quests.stages = { m01: 4 };
    c.quests.done = ["m00"];
    c.story.flags.oleg_free = true;
    const door = c.interactions.objects.find((o) => o.id === "gas_door");
    door.unlocked = true;
    c.campaign.sync();
    c.give("battery", 1);
    const radio = c.interactions.objects.find((o) => o.id === "gas_radio");
    const oleg = c.npcs.find((n) => n.id === "oleg");
    c.teleport(radio.x, radio.y + 0.1);
    oleg.x = c.player.x + 0.4;
    oleg.y = c.player.y + 0.4;
    oleg.hidden = false;
    oleg.tx = oleg.x;
    oleg.ty = oleg.y;
    oleg.snapNext = false;
    window.__targetRadio = radio;
    document.getElementById("levelup").style.display = "none";
  });
  const point = await page.evaluate(() => {
    const c = window.__city;
    const radio = window.__targetRadio;
    return {
      x: (radio.x - radio.y - (c.cam.x - c.cam.y)) * 32 + 640,
      y:
        (radio.x + radio.y - (c.cam.x + c.cam.y)) * 16 +
        360 -
        (radio.spriteHeight || 0.55) * 32,
    };
  });
  await page.mouse.move(point.x, point.y);
  await page.waitForFunction(
    () => window.__city.interactions.nearest?.id === "gas_radio",
  );
  await page.screenshot({ path: ".cache/radio_targeting.png" });
  await page.keyboard.press("KeyE");
  await page.waitForFunction(() => window.__targetRadio.done, undefined, {
    timeout: 5000,
  });
  expect(await page.evaluate(() => window.__city.story.flags.mark_radio)).toBe(
    true,
  );
  expect(
    await page.evaluate(() => window.__city.campaign.dialogue.conversation),
  ).toBeNull();
  expect(errors).toEqual([]);
});

test("учебный манекен: ассет рядом с АЗС и не исчезает после обучения", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.campaign);
  await page.keyboard.press("KeyZ");
  await page.evaluate(() => {
    const c = window.__city;
    c.quests.states = { m00: "active" };
    c.quests.stages = { m00: 4 };
    c.campaign.sync();
    const target = c.interactions.objects.find(
      (o) => o.id === "gas_practice_target",
    );
    c.teleport(target.x, target.y + 2.2);
    document.getElementById("levelup").style.display = "none";
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".cache/training_dummy.png" });
  await page.evaluate(() => {
    const c = window.__city;
    c.quests.states = { m01: "active" };
    c.quests.stages = { m01: 1 };
    c.quests.done = ["m00"];
    c.campaign.sync();
  });
  expect(
    await page.evaluate(
      () =>
        window.__city.interactions.objects.find(
          (o) => o.id === "gas_practice_target",
        ).visible,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
