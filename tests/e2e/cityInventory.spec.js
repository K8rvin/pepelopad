import { test, expect } from "@playwright/test";

async function prepareInventory(page) {
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.ui);
  await page.evaluate(() => {
    const c = window.__city;
    c.inv.slots.fill(null);
    c.inv.slots[7] = { id: "medkit", n: 2 };
    c.inv.slots[8] = { id: "knife", n: 1 };
    c.inv.slots[9] = { id: "can", n: 2 };
    c.combat.playerHp = 40;
  });
  await page.keyboard.press("KeyI");
}

async function expectNoHorizontalOverflow(page) {
  const sizes = await page.locator("#ui .panel").evaluate((panel) => ({
    panelClient: panel.clientWidth,
    panelScroll: panel.scrollWidth,
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
  }));
  expect(sizes.panelScroll).toBeLessThanOrEqual(sizes.panelClient);
  expect(sizes.document).toBeLessThanOrEqual(sizes.viewport);
}

test("рюкзак: название и действия под сеткой, закрытие и реальные действия", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await prepareInventory(page);

  const selected = page.locator('.slot[data-slot="7"]');
  await expect(selected).toBeVisible();
  const icon = await selected.locator("img.ic").boundingBox();
  expect(icon.width).toBeGreaterThanOrEqual(35);
  await selected.click();
  const actions = page.locator("#ui .item-actions");
  await expect(actions).toBeVisible();
  await expect(actions.locator(".item-name")).toHaveText("Аптечка");
  await expect(actions.locator(".item-count")).toHaveText("Количество: 2");
  await expect(page.locator("#ui .ctxmenu")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: ".cache/inventory_actions.png" });

  await selected.click();
  await expect(actions).toHaveCount(0);
  await selected.click();
  await page.locator("#ui .panel h3").click();
  await expect(actions).toHaveCount(0);
  await expect(page.locator("#ui")).toBeVisible();

  await selected.click();
  await page.keyboard.press("Escape");
  await expect(actions).toHaveCount(0);
  await expect(page.locator("#ui")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#ui")).toBeHidden();

  await page.keyboard.press("KeyI");
  await selected.click();
  await actions.locator('button[data-act="use"]').click();
  await expect(actions).toHaveCount(0);
  expect(
    await page.evaluate(() => ({
      hp: window.__city.combat.playerHp,
      medkits: window.__city.inv.slots[7]?.n,
    })),
  ).toEqual({ hp: 100, medkits: 1 });

  await page.locator('.slot[data-slot="8"]').click();
  await actions.locator('button[data-act="equip"]').click();
  await expect(actions).toHaveCount(0);
  expect(await page.evaluate(() => window.__city.player.weapon)).toBe("knife");

  await page.locator('.slot[data-slot="9"]').click();
  await actions.locator('button[data-act="drop"]').click();
  await expect(actions).toHaveCount(0);
  expect(await page.evaluate(() => window.__city.inv.slots[9])).toBeNull();
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("рюкзак: адаптивная сетка без горизонтального скролла", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.setViewportSize({ width: 360, height: 640 });
  await prepareInventory(page);
  await page.evaluate(() => {
    window.__city.inv.slots[23] = { id: "medkit", n: 1 };
    window.__city.ui.render();
  });
  await page.locator('.slot[data-slot="23"]').click();
  await expect(page.locator("#ui .item-name")).toHaveText("Аптечка");
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: ".cache/inventory_mobile.png" });

  await page.setViewportSize({ width: 320, height: 640 });
  // resize-событие страницы асинхронно: ждём, пока canvas подстроится под
  // новый viewport, иначе замер ловит старую ширину (flaky на быстрой машине)
  await page.waitForFunction(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  await expect(page.locator("#ui .item-actions")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("рюкзак и крафт: сортировка, разделение стака, поиск и фильтр", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await prepareInventory(page);
  await page.locator("#invSort").selectOption("name");
  expect(
    await page
      .locator(".slot[data-slot]")
      .evaluateAll((slots) => slots.map((slot) => Number(slot.dataset.slot))),
  ).toEqual([7, 8, 9]);

  await page.locator('.slot[data-slot="7"]').click();
  await page.locator('button[data-act="split"]').click();
  expect(
    await page.evaluate(() =>
      window.__city.inv.slots
        .filter((slot) => slot?.id === "medkit")
        .map((slot) => slot.n),
    ),
  ).toEqual([1, 1]);

  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    window.__city.give("wood", 2);
    window.__city.give("scrap", 1);
  });
  await page.keyboard.press("KeyC");
  await page.locator("#craftSearch").fill("дерево");
  await expect(page.locator("#ui .loot-row")).not.toHaveCount(0);
  await expect(page.locator("#ui .loot-list")).not.toContainText("Аптечка");
  await page.locator("#craftSearch").fill("стрел");
  await expect(page.locator("#ui .loot-row")).toHaveCount(1);
  await page.locator("#craftAvailable").check();
  await expect(page.locator("#ui .loot-row")).toHaveCount(1);
  await page.locator('button.craft[data-id="arrows"]').click();
  expect(
    await page.evaluate(() => ({
      arrows: window.__city.inv.slots.find((slot) => slot?.id === "arrow")?.n,
      wood: window.__city.inv.slots.some((slot) => slot?.id === "wood"),
      scrap: window.__city.inv.slots.some((slot) => slot?.id === "scrap"),
    })),
  ).toEqual({ arrows: 6, wood: false, scrap: false });
  await expect(page.locator("#craftAvailable")).toBeChecked();
  await expect(page.locator("#ui .loot-list")).toContainText(
    "Ничего не найдено",
  );
  expect(errors).toEqual([]);
});
