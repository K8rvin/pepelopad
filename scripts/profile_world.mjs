// Профиль живого мира: старт, районы, интерьер, осада, возврат и загрузка.
// Использование: при запущенном dev-сервере node scripts/profile_world.mjs [url]
import { chromium } from "playwright";

const url = process.argv[2] || "http://127.0.0.1:5173/?new=1&intro=0";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));

async function ready() {
  await page.waitForFunction(() => window.__city?.city?.stream, null, {
    timeout: 120000,
  });
  await page.waitForTimeout(400);
}

async function sample(label, frames = 60) {
  const result = await page.evaluate(
    ({ label, frames }) =>
      new Promise((resolve) => {
        const c = window.__city;
        const values = [];
        const tick = () => {
          values.push(c.frameMs());
          if (values.length < frames) return requestAnimationFrame(tick);
          const sorted = [...values].sort((a, b) => a - b);
          resolve({
            label,
            median: sorted[Math.floor(sorted.length * 0.5)],
            p95: sorted[Math.floor(sorted.length * 0.95)],
            max: Math.max(...values),
            activeZombies: c.city.zombies.length,
            catalogZombies: c.city.stream.catalog.size,
            chunks: c.R.chunkCache.size,
            bakeQueue: c.bakeQueueSize(),
            heap: performance.memory?.usedJSHeapSize || null,
          });
        };
        requestAnimationFrame(tick);
      }),
    { label, frames },
  );
  console.log(JSON.stringify(result));
}

await page.goto(url);
await ready();
await sample("start");
const start = await page.evaluate(() => ({
  x: window.__city.player.x,
  y: window.__city.player.y,
}));
for (const [fx, fy] of [
  [0.25, 0.25],
  [0.75, 0.25],
  [0.75, 0.75],
  [0.25, 0.75],
]) {
  await page.evaluate(
    ({ fx, fy }) => {
      const c = window.__city;
      c.teleport(c.city.SIZE * fx, c.city.SIZE * fy);
    },
    { fx, fy },
  );
  await page.waitForTimeout(350);
  await sample(`district_${fx}_${fy}`, 45);
}
await page.evaluate(() => {
  const c = window.__city;
  const building = c.city.buildings.find(
    (b) => !b.locationId && b.floors === 1 && b.w > 10 && b.h > 9,
  );
  c.teleport(building.x + building.w / 2, building.y + building.h / 2);
});
await page.waitForTimeout(350);
await sample("interior", 45);
await page.evaluate(() => {
  const c = window.__city;
  c.quests.states = { m15: "active" };
  c.quests.stages.m15 = 2;
  c.story.flags.generator_repaired = true;
  c.campaign.sync();
  const object = c.interactions.objects.find(
    (o) => o.id === "motel_siege_start",
  );
  c.campaign.interact(object);
  c.teleport(c.siege.gate.x + 4, c.siege.gate.y + 4);
});
await page.waitForTimeout(350);
await sample("siege", 45);
await page.evaluate((start) => window.__city.teleport(start.x, start.y), start);
await page.waitForTimeout(350);
await sample("return", 45);
const save = await page.evaluate(() => {
  window.__city.save();
  return JSON.stringify(localStorage.getItem("pepelopad_city_v8")).length;
});
console.log(JSON.stringify({ label: "save_bytes", bytes: save }));
await page.goto(url.replace("new=1&", ""));
await ready();
await sample("loaded", 45);
console.log(JSON.stringify({ label: "errors", errors }));
await browser.close();
