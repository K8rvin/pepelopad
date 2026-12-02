import { test, expect } from "@playwright/test";

test("карта: фильтры, метки, pan/zoom, поиск, tooltip и исследование", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.map);

  await page.locator("#minimap").click();
  await expect(page.locator("#bigmap")).toBeVisible();
  await expect(page.locator("#bigmapSearch")).toBeVisible();

  const threats = page.locator("#bigmapFilter-threats");
  await threats.click();
  await expect(threats).toHaveAttribute("aria-pressed", "false");
  await threats.click();
  await expect(threats).toHaveAttribute("aria-pressed", "true");

  await page.locator("#bigmapCv").click({ position: { x: 850, y: 360 } });
  await expect(page.locator("#bigmapMarkerForm")).toBeVisible();
  await expect(page.locator("#bigmapMarkerName")).toHaveValue("Моя метка");
  await page.locator("#bigmapMarkerName").fill("Схрон у школы");
  await expect
    .poll(() => page.evaluate(() => window.__city.map.getMarker()?.name))
    .toBe("Схрон у школы");
  const markerBeforePan = await page.evaluate(() =>
    window.__city.map.getMarker(),
  );

  const beforePan = await page
    .locator("#bigmapCv")
    .evaluate((c) => c.toDataURL());
  await page.mouse.move(850, 410);
  await page.mouse.down();
  await page.mouse.move(940, 450, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(() => page.locator("#bigmapCv").evaluate((c) => c.toDataURL()))
    .not.toBe(beforePan);
  expect(await page.evaluate(() => window.__city.map.getMarker())).toEqual(
    markerBeforePan,
  );

  await page.mouse.wheel(0, -180);
  await page.locator("#bigmapZoomOut").click();
  await page.locator("#bigmapZoomIn").click();
  await page.locator("#bigmapMarkerDelete").click();
  await expect(page.locator("#bigmapMarkerForm")).toBeHidden();
  expect(await page.evaluate(() => window.__city.map.getMarker())).toBeNull();

  await page.locator("#bigmapSearch").fill("Больница");
  const hospital = page
    .locator("#bigmapSearchResults button[data-poi-id]")
    .first();
  await expect(hospital).toBeVisible();
  await hospital.click();
  await expect(page.locator("#bigmapSearchResults")).toBeEmpty();
  await page.mouse.move(640, 360);
  await expect(page.locator("#bigmapTooltip")).toBeVisible();
  await expect(page.locator("#bigmapTooltipName")).toHaveText("Больница");
  await expect(page.locator("#bigmapTooltipMeta")).toContainText("м");

  await page.locator("#bigmapCenterPlayer").click();
  await page.locator("#bigmapFit").click();
  await page.locator("#bigmapClose").click();
  await expect(page.locator("#bigmap")).toBeHidden();

  const exploredBefore = await page.evaluate(
    () => window.__city.map.getState().explored.length,
  );
  await page.evaluate(() => {
    const c = window.__city;
    c.teleport(c.city.SIZE / 2, c.city.SIZE / 2);
  });
  await expect
    .poll(() =>
      page.evaluate(() => window.__city.map.getState().explored.length),
    )
    .toBeGreaterThan(exploredBefore);
  expect(errors).toEqual([]);
});

test("карта: метка, исследование и последняя машина сохраняются", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?new=1&intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.map);
  await page.evaluate(() => {
    const c = window.__city;
    c.map.setMarker({
      x: c.city.SIZE / 2,
      y: c.city.SIZE / 2,
      name: "Безопасный дом",
    });
    const car = c.city.cars[0];
    c.teleport(car.x + 1.5, car.y + 2.5);
  });
  await page.keyboard.press("KeyE");
  await page.waitForFunction(() => !!window.__city.veh.inCar);
  await page.keyboard.press("KeyE");
  await page.waitForFunction(() => !window.__city.veh.inCar);
  const before = await page.evaluate(() => {
    const c = window.__city;
    c.teleport(c.city.SIZE / 2, c.city.SIZE / 2);
    c.map.update(0.2, {
      player: c.player,
      camps: c.camps,
      base: c.base,
      zombies: c.city.zombies,
    });
    c.save();
    return {
      map: c.map.getState(),
      carId: c.veh.lastCar.uid,
    };
  });

  await page.goto("/?intro=0&nb=9");
  await page.waitForFunction(() => window.__city?.map);
  const after = await page.evaluate(() => ({
    map: window.__city.map.getState(),
    carId: window.__city.veh.lastCar?.uid,
  }));
  expect(after.map.marker).toEqual(before.map.marker);
  expect(after.map.explored).toEqual(before.map.explored);
  expect(after.carId).toBe(before.carId);
  expect(errors).toEqual([]);
});
