import { test, expect } from "@playwright/test";

test("настройки доступности применяются и сохраняются", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  await page.goto("/?new=1&intro=0");
  await page.waitForFunction(() => window.__city?.menu);
  await page.keyboard.press("Escape");
  await page.locator("#pSettings").click();
  await page.locator('input[data-set="textScale"]').evaluate((input) => {
    input.value = "130";
    input.dispatchEvent(new Event("input"));
  });
  await page.locator('input[data-set="shake"]').uncheck();
  await page.locator('input[data-set="contrast"]').check();
  await expect(page.locator("body")).toHaveClass(/high-contrast/);
  expect(
    await page.evaluate(() =>
      document.documentElement.style.getPropertyValue("--text-scale"),
    ),
  ).toBe("1.3");
  expect(await page.evaluate(() => window.__city.settings.shake)).toBe(false);

  await page.reload();
  await page.waitForFunction(() => window.__city?.settings);
  expect(
    await page.evaluate(() => ({
      scale: window.__city.settings.textScale,
      shake: window.__city.settings.shake,
      contrast: window.__city.settings.contrast,
      body: document.body.classList.contains("high-contrast"),
    })),
  ).toEqual({ scale: 1.3, shake: false, contrast: true, body: true });
  expect(errors).toEqual([]);
});
