import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { DIR, TRUTH } from "./fixtures";

async function enter(page: Page) {
  await page.goto("/analyze");
}

async function setUp(page: Page, file: string, { view = "Side-on", slow = "No", style = "Pace" } = {}) {
  await enter(page);
  await page.locator("input[type=file]").setInputFiles(join(DIR, file));
  await expect(page.getByRole("heading", { name: "About this delivery" })).toBeVisible();
  for (const name of ["Right arm", style, view, slow]) await page.getByText(name, { exact: true }).click();
  await page.getByRole("button", { name: "Find the delivery" }).click();
  await expect(page.getByRole("heading", { name: "Check the two frames" })).toBeVisible();
}

async function chooseFrames(page: Page, start: number, end: number) {
  await page.getByLabel("Release (F1) frame number").fill(String(start));
  await page.getByRole("button", { name: "Confirm this release frame" }).click();
  await page.getByLabel("Arrival (F2) frame number").fill(String(end));
  await page.getByRole("button", { name: "Confirm this arrival frame" }).click();
}

const chosenFrame = async (page: Page, name: string) =>
  Number((await page.getByRole("button", { name: new RegExp(`^${name}`) }).innerText()).match(/: (\d+)/)![1]);

async function toResults(page: Page) {
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Working" })).toBeVisible();
}

test("manual frames give the worked example, save it, and send nothing anywhere", async ({ page }) => {
  const requests: { url: string; method: string }[] = [];
  const blocked: string[] = [];
  page.on("request", (r) => requests.push({ url: r.url(), method: r.method() }));
  page.on("console", (m) => {
    if (/Content Security Policy/i.test(m.text())) blocked.push(m.text());
  });

  await setUp(page, "noball.mp4");
  await expect(page.getByText("The ball could not be tracked.")).toBeVisible();
  await expect(page.getByText("The automatic frames are not reliable")).toBeVisible();
  await expect(page.getByTestId("speed")).toHaveCount(0);

  await chooseFrames(page, 10, 41);
  await expect(page.getByTestId("speed")).toContainText("128.9");
  await expect(page.getByTestId("range")).toContainText("121.5–136.8");

  // Arrow keys step one frame and the speed follows.
  await page.getByRole("button", { name: "Forward 1 frame", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("speed")).not.toContainText("128.9");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("speed")).toContainText("128.9");

  await toResults(page);
  await expect(page.getByText("80.1 mph")).toBeVisible();
  await page.getByRole("button", { name: "Save result" }).click();
  await expect(page.getByText("Saved to your history")).toBeVisible();

  expect(requests.filter((r) => r.method !== "GET")).toEqual([]);
  expect(requests.filter((r) => r.url.includes("/api/"))).toEqual([]);
  expect(requests.filter((r) => !r.url.startsWith("http://localhost:3100") && !/^(blob|data):/.test(r.url))).toEqual([]);
  expect(blocked).toEqual([]);

  await page.goto("/history");
  await expect(page.getByRole("heading", { name: "128.9 km/h" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export as JSON" }).click();
  const data = JSON.parse(readFileSync(await (await download).path(), "utf8"));
  expect(data.deliveries).toHaveLength(1);
  expect(data.deliveries[0]).toMatchObject({ schemaVersion: 1, timing: { startFrame: 10, endFrame: 41, manuallyAdjusted: true } });
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Press again to delete" }).click();
  await expect(page.getByText("No saved deliveries yet.")).toBeVisible();
});

for (const file of ["delivery.webm", "delivery.mp4"]) {
  test(`finds the ball in ${file}, then measures length from marks`, async ({ page }) => {
    await setUp(page, file);
    const start = await chosenFrame(page, "Release");
    const end = await chosenFrame(page, "Arrival");
    // With nobody for pose tracking to find, release cannot be tied to a hand.
    expect(Math.abs(end - TRUTH.arrival)).toBeLessThanOrEqual(2);
    expect(start).toBeLessThanOrEqual(TRUTH.release + 1);
    await chooseFrames(page, TRUTH.release, TRUTH.arrival);
    await page.getByRole("button", { name: "Continue" }).click();

    const canvas = page.getByRole("img", { name: /Tap to place point/ });
    await expect(canvas).toBeVisible();
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    const k = box.width / TRUTH.width;
    // Crease marks along a level pitch from x=60 to x=900.
    for (const s of [0, 1.22, 18.9, 20.12]) {
      await canvas.click({ position: { x: (60 + (s / 20.12) * 840) * k, y: 450 * k } });
    }
    await expect(page.getByText("Marks look consistent")).toBeVisible();
    await page.getByRole("button", { name: "Use these marks" }).click();

    await expect(page.getByTestId("length")).toContainText("from the batter's stumps");
    await expect(page.getByText("Distance (from your pitch marks)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  });
}

test("a slow-motion clip is timed from the capture rate and implausible speeds are flagged", async ({ page }) => {
  await setUp(page, "slowmo.webm", { slow: "Yes, all of it" });
  await chooseFrames(page, 22, 62);
  await expect(page.getByText("This is outside 30–165 km/h")).toBeVisible();
  await toResults(page);
  await expect(page.getByText("40 ÷ 240 = 0.1667 s")).toBeVisible();
});

test("No remote coaching endpoint is exposed", async ({ request }) => {
  const response = await request.post("/api/coach", { multipart: { metrics: "{}" } });
  expect([404, 405]).toContain(response.status());
});

test("rotation metadata is applied before analysis", async ({ page }) => {
  await enter(page);
  await page.locator("input[type=file]").setInputFiles(join(DIR, "rotated.mp4"));
  await expect(page.getByText("540 × 960,")).toBeVisible();
});

test("an undecodable video gets a clear explanation", async ({ page }) => {
  await enter(page);
  await page.locator("input[type=file]").setInputFiles(join(DIR, "hevc.mp4"));
  await expect(page.getByRole("alert").filter({ hasText: "cannot decode" })).toContainText("H.264");
  await page.locator("input[type=file]").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(page.getByRole("alert").filter({ hasText: "MP4, MOV or WebM" })).toBeVisible();
});

test("fits a 360 px wide phone at every step", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const fits = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  for (const path of ["/", "/guide", "/privacy", "/history"]) {
    await page.goto(path);
    await fits();
  }
  await setUp(page, "noball.mp4");
  await fits();
  await chooseFrames(page, 10, 41);
  await page.getByRole("button", { name: "Continue" }).click();
  await fits();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByRole("button", { name: "Save result" }).click();
  await fits();
});
