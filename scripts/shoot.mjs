// Visual check: node scripts/shoot.mjs [baseUrl] [outDir]
// Captures first viewport and full page at desktop and mobile sizes, plus demo states.
import { chromium } from "playwright";
import fs from "node:fs";

const base = process.argv[2] ?? "http://localhost:3000";
const out = process.argv[3] ?? ".impeccable/review";
fs.mkdirSync(out, { recursive: true });

const sizes = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };
// Home plus every experiment in content/experiments (templates starting with "_" skipped).
const pages = [
  ["home", "/"],
  ...fs
    .readdirSync("content/experiments")
    .filter((f) => f.endsWith(".mdx") && !f.startsWith("_"))
    .map((f) => [f.replace(/\.mdx$/, ""), `/experiments/${f.replace(/\.mdx$/, "")}`]),
];

const browser = await chromium.launch();
const errors = [];
for (const [sizeName, viewport] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: sizeName === "mobile", hasTouch: sizeName === "mobile" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${sizeName}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${sizeName} console: ${m.text()}`));
  for (const [name, path] of pages) {
    await page.goto(base + path, { waitUntil: "networkidle" });
    await page.waitForTimeout(2600); // let entrance races/samplers settle
    await page.screenshot({ path: `${out}/${sizeName}-${name}.png` });
    await page.screenshot({ path: `${out}/${sizeName}-${name}-full.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 0) errors.push(`${sizeName} ${name}: horizontal overflow ${overflow}px`);
  }
  // Interaction state: train the home demo for a moment.
  await page.goto(base + "/", { waitUntil: "networkidle" });
  // Press the home demo's primary action (its first button), whatever the featured demo is.
  const action = page.locator('[role="tabpanel"] figure button').first();
  if (await action.count()) await action.click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${sizeName}-home-action.png` });
  // Keyboard focus on tabs.
  await page.getByRole("tab").first().focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(2600);
  await page.screenshot({ path: `${out}/${sizeName}-home-tab3.png` });
  await ctx.close();
}
await browser.close();
console.log(errors.length ? "ISSUES:\n" + errors.join("\n") : "No page errors or overflow.");
