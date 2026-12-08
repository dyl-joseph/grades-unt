import { createCipheriv, pbkdf2Sync } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { test as base, expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import type { EncryptedCourse } from "../src/lib/encryptedData";

const test = base.extend({
  launchOptions: [async ({ browserName, launchOptions }, runWithLaunchOptions) => {
    if (process.platform !== "darwin" || browserName !== "firefox") {
      await runWithLaunchOptions(launchOptions);
      return;
    }

    const firefoxDataDir = await mkdtemp(join(tmpdir(), "unt-scroll-firefox-"));
    try {
      await runWithLaunchOptions({
        ...launchOptions,
        env: {
          ...process.env,
          ...launchOptions.env,
          MOZ_APP_DATA: firefoxDataDir,
          MOZ_LOCAL_APP_DATA: firefoxDataDir,
        },
      });
    } finally {
      await rm(firefoxDataDir, { recursive: true, force: true });
    }
  }, { scope: "worker" }],
});

const course: EncryptedCourse = {
  prefix: "CSCE", number: "1010", title: "DISCOVERING CS",
  sections: Array.from({ length: 60 }, (_, index) => ({
    sectionNumber: String(index + 1).padStart(3, "0"),
    instructor: { firstName: "Scroll", lastName: "Fixture" },
    year: index < 30 ? "2026" : "2025", term: index < 30 ? "Spring" : "Fall",
    grades: { A: 20, B: 10, C: 5, D: 2, F: 1, P: 0, NP: 0, W: 1, I: 0 },
  })),
};
const salt = Buffer.alloc(16, 1);
const iv = Buffer.alloc(12, 2);
const cipher = createCipheriv("aes-256-gcm", pbkdf2Sync("scroll-regression-fixture", salt, 1000, 32, "sha256"), iv);
const blob = Buffer.concat([cipher.update(JSON.stringify(course)), cipher.final(), cipher.getAuthTag()]);

async function expectPaintedChart(page: Page, chart: Locator, testInfo: TestInfo, name: string) {
  await expect(chart.locator(".recharts-bar-rectangle").first()).toBeVisible();
  await expect.poll(async () => {
    const bounds = await chart.boundingBox();
    const viewport = page.viewportSize();
    if (!bounds || !viewport) return 0;

    const left = Math.max(0, Math.floor(bounds.x));
    const top = Math.max(0, Math.floor(bounds.y));
    const right = Math.min(viewport.width, Math.ceil(bounds.x + bounds.width));
    const bottom = Math.min(viewport.height, Math.ceil(bounds.y + bounds.height));
    if (left >= right || top >= bottom) return 0;

    const clip = name === "theme-switched-at-bottom"
      ? { x: 0, y: 0, ...viewport }
      : { x: left, y: top, width: right - left, height: bottom - top };
    const image = PNG.sync.read(await page.screenshot({ clip, path: testInfo.outputPath(`${name}.png`) }));
    const scale = image.width / clip.width;
    const firstX = Math.max(0, Math.ceil((bounds.x - clip.x) * scale));
    const firstY = Math.max(0, Math.ceil((bounds.y - clip.y) * scale));
    const lastX = Math.min(image.width, (bounds.x + bounds.width - clip.x) * scale);
    const lastY = Math.min(image.height, (bounds.y + bounds.height - clip.y) * scale);
    let greenPixels = 0;
    for (let y = firstY; y < lastY; y++) {
      for (let x = firstX; x < lastX; x++) {
        const offset = (y * image.width + x) * 4;
        if (image.data[offset] === 34 && image.data[offset + 1] === 197 && image.data[offset + 2] === 94) greenPixels++;
      }
    }
    return greenPixels;
  }, { message: "The current viewport must paint this chart's green A bar", timeout: 10_000 }).toBeGreaterThan(100);
}

async function expectFloatingSupportLink(page: Page, where: string) {
  const link = page.getByRole("link", { name: "Support us on Ko-fi" });
  await expect(link, `Ko-fi link must be fully in the viewport ${where}`).toBeInViewport({ ratio: 1 });
  const onTop = await link.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
  });
  expect(onTop, `Ko-fi link must not be covered ${where}`).toBe(true);
}

for (const colorScheme of ["dark", "light"] as const) {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    test(`${colorScheme} ${viewport.width}: sections and charts survive deep scrolling`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: "no-preference" });
      await page.route("**/encrypted/**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith("manifest.json")) {
          await route.fulfill({ json: [{ id: "scroll.bin", tokens: ["CSCE 1010", "Fixture,Scroll"], preview: course }] });
        } else if (path.endsWith(".meta.json")) {
          await route.fulfill({ json: { salt: salt.toString("base64"), iv: iv.toString("base64"), iterations: 1000 } });
        } else {
          await route.fulfill({ body: blob, contentType: "application/octet-stream" });
        }
      });
      await page.goto("/course/CSCE/1010");
      const cards = page.locator(".section-card");
      await expect(cards).toHaveCount(60);
      await expect(page.locator("body > canvas, .starfield-layer")).toHaveCount(0);
      await expectPaintedChart(page, page.locator(".recharts-wrapper").first(), testInfo, "initial");
      expect(await page.evaluate(() => scrollY)).toBe(0);
      await expectFloatingSupportLink(page, "at the top of the page");
      for (const [step, index] of [0, 29, 59, 10, 59, 0].entries()) {
        const card = cards.nth(index);
        await card.scrollIntoViewIfNeeded();
        await expect(card).toBeInViewport();
        await expectPaintedChart(page, card.locator(".recharts-wrapper"), testInfo, `scroll-${step}-section-${index}`);
        const unobscured = await card.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          const x = rect.left + rect.width / 2;
          const y = Math.min(innerHeight - 10, Math.max(100, rect.top + rect.height / 2));
          return element.contains(document.elementFromPoint(x, y));
        });
        expect(unobscured).toBe(true);
      }
      const last = cards.last();
      await last.scrollIntoViewIfNeeded();
      await page.getByRole("button", { name: /Switch to (light|dark) mode/ }).click();
      await expectPaintedChart(page, last.locator(".recharts-wrapper"), testInfo, "theme-switched-at-bottom");
      await page.waitForFunction(() => !(CSS.supports("selector(:active-view-transition)") && document.documentElement.matches(":active-view-transition")));
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await expect.poll(() => page.evaluate(() => Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 1)).toBe(true);
      await expectFloatingSupportLink(page, "after scrolling to the bottom");
      await page.getByRole("link", { name: "UNT Grades", exact: true }).click();
      await expect(page.locator(".home-page")).toBeVisible();
      await expect(page.locator("body > canvas")).toHaveCount(1);
      await page.goBack();
      await expect(cards).toHaveCount(60);
      await expect(page.locator("body > canvas, .starfield-layer")).toHaveCount(0);
      await last.scrollIntoViewIfNeeded();
      await expectPaintedChart(page, last.locator(".recharts-wrapper"), testInfo, "returned-to-course");
    });
  }
}
