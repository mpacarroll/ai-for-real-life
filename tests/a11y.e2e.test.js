// Accessibility guard (hq#1730): axe-core, WCAG 2.1 A and AA plus best practices, on every page
// and every Keep in Touch tab, at phone and desktop widths, light and dark. Fails on any
// violation. Fix the page, never the test. Skips only when Playwright or axe-core is missing.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const { serve } = require("./serve");

let chromium, axeSource;
try { ({ chromium } = require("playwright")); } catch (e) { chromium = null; }
try { axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"); } catch (e) { axeSource = null; }
const skip = (!chromium && "playwright not installed") || (!axeSource && "axe-core not installed (npm install)");

const TODAY = "2026-11-09";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"];
const VIEWS = [{ width: 390, height: 844 }, { width: 1280, height: 900 }];
const SCHEMES = ["light", "dark"];

// Each state: a path and the steps that put the page in it.
const STATES = [
  { name: "home", path: "/" },
  { name: "tool first visit", path: `/tool/?today=${TODAY}` },
  { name: "tool this week, sample people", path: `/tool/?today=${TODAY}`, demo: true },
  { name: "tool people tab", path: `/tool/?today=${TODAY}`, demo: true, tab: "#tab-people" },
  { name: "tool person detail", path: `/tool/?today=${TODAY}`, demo: true, tab: "#tab-people", open: true },
  { name: "tool dates tab", path: `/tool/?today=${TODAY}`, demo: true, tab: "#tab-dates" },
  { name: "tool your data tab", path: `/tool/?today=${TODAY}`, demo: true, tab: "#tab-data" },
];

async function audit(page) {
  await page.addScriptTag({ content: axeSource });
  return page.evaluate((tags) => window.axe.run(document, { runOnly: { type: "tag", values: tags } }), TAGS);
}

function describe(v) {
  return v.map((x) => `${x.id} (${x.impact}): ${x.help}\n    ` +
    x.nodes.slice(0, 4).map((n) => n.target.join(" ")).join("\n    ")).join("\n  ");
}

test("axe finds no violations on any page, in a browser", { skip }, async (t) => {
  const srv = await serve();
  const origin = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch();
  try {
    for (const scheme of SCHEMES) {
      for (const view of VIEWS) {
        const ctx = await browser.newContext({ viewport: view, colorScheme: scheme });
        const page = await ctx.newPage();
        page.setDefaultTimeout(5000);
        await page.route(/micksfairdinkumai|mpacarroll\.github\.io/, (r) => r.abort());
        for (const s of STATES) {
          await t.test(`${s.name}, ${view.width}px, ${scheme}`, async () => {
            await page.goto(origin + s.path);
            await page.evaluate(() => localStorage.clear());
            await page.reload();
            if (s.demo) await page.click("#start-demo");
            if (s.tab) await page.click(s.tab);
            if (s.open) await page.locator(".person-open").first().click();
            const r = await audit(page);
            assert.strictEqual(r.violations.length, 0, `axe violations:\n  ${describe(r.violations)}`);
          });
        }
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    srv.close();
  }
});
