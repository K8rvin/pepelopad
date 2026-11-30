import { test, expect } from "@playwright/test";

test("заправка: F переливает бензин из рюкзака в бак рядом стоящей машины", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.veh);

  await page.evaluate(() => {
    const c = window.__city;
    const car = c.city.cars.find((k) => !k.wreck);
    car.fuel = 5;
    c.inv.slots.fill(null);
    c.inv.slots[0] = { id: "fuel", n: 3 };
    c.teleport(car.x + 2, car.y + 1);
  });
  await page.keyboard.press("KeyF");
  const after = await page.evaluate(() => {
    const c = window.__city;
    const car = c.city.cars.find((k) => !k.wreck);
    return { fuel: car.fuel, slot: c.inv.slots[0] };
  });
  expect(after.fuel).toBe(8); // 5 + 3 литра из рюкзака
  expect(after.slot).toBeNull();

  // бензина больше нет — повторное F не меняет бак
  await page.keyboard.press("KeyF");
  const again = await page.evaluate(
    () => window.__city.city.cars.find((k) => !k.wreck).fuel,
  );
  expect(again).toBe(8);
  expect(errors).toEqual([]);
});
