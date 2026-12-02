import { test, expect } from "@playwright/test";

test("boot не ждёт furniture, ensure догружает группу без повторных request", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  let furnitureRequests = 0;
  let groupRequests = 0;
  let releaseFurniture;
  const furnitureGate = new Promise((resolve) => {
    releaseFurniture = resolve;
  });

  page.on("request", (request) => {
    if (/\/assets\/gen\/(furn_|decor_)/.test(request.url())) groupRequests++;
  });
  await page.route("**/assets/gen/furn_*.png", async (route) => {
    furnitureRequests++;
    await furnitureGate;
    await route.continue();
  });

  await page.goto("/?new=1&intro=0&nb=9");
  await page.waitForFunction(
    () => window.__city?.peek && !document.getElementById("loading"),
  );
  await expect.poll(() => furnitureRequests).toBe(22);

  const before = await page.evaluate(async () => {
    const moduleUrl = performance
      .getEntriesByType("resource")
      .find(
        (entry) => new URL(entry.name).pathname === "/src/iso/render/assets.js",
      )?.name;
    const assets = await import(moduleUrl || "/src/iso/render/assets.js");
    window.__assetStreaming = assets;
    return {
      status: assets.assetGroupStatus("furniture"),
      sameSprites: assets.SPRTEX === window.__city.SPRTEX,
      core:
        assets.SPRTEX.tree?.naturalWidth > 0 &&
        assets.SPRTEX.zombie?.naturalWidth > 0 &&
        assets.SPRTEX.portrait_gg?.naturalWidth > 0,
      fallback: !!assets.SPRTEX.furn_chair,
    };
  });
  expect(before.status.total).toBe(31);
  expect(before.sameSprites).toBe(true);
  expect(before.status.loaded).toBeLessThan(31);
  expect(before.status.pending).toBeGreaterThan(0);
  expect(before.core).toBe(true);
  expect(before.fallback).toBe(true);

  releaseFurniture();
  const loaded = await page.evaluate(async () => {
    const assets = window.__assetStreaming;
    window.__furniturePromise = assets.ensureAssetGroup("furniture");
    await window.__furniturePromise;
    return {
      status: assets.assetGroupStatus("furniture"),
      chair: assets.SPRTEX.furn_chair?.naturalWidth > 0,
    };
  });
  expect(loaded.status).toEqual({ loaded: 31, total: 31, pending: 0 });
  expect(loaded.chair).toBe(true);
  await expect.poll(() => groupRequests).toBe(31);

  const repeated = await page.evaluate(async () => {
    const assets = window.__assetStreaming;
    const again = assets.ensureAssetGroup("furniture");
    const samePromise = again === window.__furniturePromise;
    await again;
    return samePromise;
  });
  expect(repeated).toBe(true);
  await page.waitForTimeout(100);
  expect(groupRequests).toBe(31);
  expect(furnitureRequests).toBe(22);
  expect(errors).toEqual([]);
});
