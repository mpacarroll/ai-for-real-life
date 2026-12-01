// The shared Mick tool shell (hq#1730): one stylesheet and one script for every page,
// no inline copies, and the newsletter form's logic pinned without a browser or a network.
const assert = require("node:assert");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const SHELL = require("../assets/mc-shell.js");

const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
// Every page the site serves. A new tool page goes in TOOLS.
const TOOLS = ["tool/index.html"];
const PAGES = ["index.html", ...TOOLS];
const shellRef = (page, file) => path.posix.relative(path.posix.dirname(page), `assets/${file}`);
const scripts = (html) => [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);

for (const page of PAGES) {
  const html = read(page);

  test(`${page} loads the shared shell script once, last, and has no inline copy`, () => {
    const src = scripts(html);
    assert.strictEqual(src.filter((s) => s.endsWith("mc-shell.js")).length, 1);
    assert.strictEqual(src[src.length - 1], shellRef(page, "mc-shell.js"));
    assert.ok(!/join\.micksfairdinkumai\.com/.test(html), "the subscribe endpoint lives only in the shell");
    assert.ok(!/<script>\s*\(function\(\)\{\s*var f=document\.querySelector\('\.mc-form'\)/.test(html));
  });

  test(`${page} has one main landmark, one h1, and a named newsletter section`, () => {
    assert.strictEqual((html.match(/<main\b/g) || []).length, 1);
    assert.strictEqual((html.match(/<h1\b/g) || []).length, 1);
    assert.match(html, /<section class="mc-cta" aria-labelledby="mc-cta-h">\s*<h2 id="mc-cta-h">/);
  });

  test(`${page} keeps house style: no em dashes, no exclamation points in copy`, () => {
    const text = html.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<script[\s\S]*?<\/script>/g, "")
      .replace(/<!--[\s\S]*?-->/g, "").replace(/<!doctype[^>]*>/i, "");
    assert.ok(!/—|&mdash;|\\u2014/.test(html), "no em dash anywhere in the page");
    assert.ok(!/!/.test(text.replace(/<[^>]+>/g, "")), "no exclamation point in visible text");
  });
}

for (const page of TOOLS) {
  test(`${page} links the shared stylesheet before its own styles`, () => {
    const html = read(page);
    const link = html.indexOf(`<link rel="stylesheet" href="${shellRef(page, "mc-shell.css")}">`);
    assert.ok(link > 0, "links mc-shell.css");
    assert.ok(link < html.indexOf("<style>"), "the shell comes first so the page can refine it");
    assert.ok(!/@font-face|--char:#2b2e33|\.mc-top::after/.test(html), "no inline copy of the shell CSS");
  });
}

test("the shell stylesheet carries the house look and resolves its fonts", () => {
  const css = read("assets/mc-shell.css");
  for (const sel of [".mc-top", ".mc-bar", ".mc-cta", ".mc-form", ".btn", ".sr-only", "prefers-color-scheme:dark"]) {
    assert.ok(css.includes(sel), `has ${sel}`);
  }
  for (const m of css.matchAll(/url\("([^"]+)"\)/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, "assets", m[1])), `font ${m[1]} exists`);
  }
});

test("isEmail accepts a plain address and rejects the rest", () => {
  assert.ok(SHELL.isEmail("you@example.com"));
  assert.ok(SHELL.isEmail("  you@example.com  "));
  for (const bad of ["", "you", "you@", "you@example", "a b@c.d", null, undefined]) assert.ok(!SHELL.isEmail(bad), String(bad));
});

test("planSubmit rejects a bad address, quietly drops a bot, and sends the rest", () => {
  assert.deepStrictEqual(SHELL.planSubmit("nope", "", "x"), { action: "reject", message: "Please enter a valid email." });
  assert.deepStrictEqual(SHELL.planSubmit("a@b.co", "filled by a bot", "x"), { action: "pretend", message: SHELL.MSG.done });
  assert.deepStrictEqual(SHELL.planSubmit(" a@b.co ", "", "keep-in-touch"),
    { action: "send", message: SHELL.MSG.sending, body: { email: "a@b.co", source: "keep-in-touch" } });
});

test("resultMessage reads the server's answer", () => {
  assert.deepStrictEqual(SHELL.resultMessage({ ok: true }), { ok: true, message: "Thanks, you’re on the list." });
  assert.deepStrictEqual(SHELL.resultMessage({ ok: false, error: "Too many tries." }), { ok: false, message: "Too many tries." });
  assert.deepStrictEqual(SHELL.resultMessage(null), { ok: false, message: "Something went wrong. Try again." });
});

test("every shell message keeps house style", () => {
  for (const m of Object.values(SHELL.MSG)) assert.ok(!/[—!]/.test(m), m);
});

// A stand-in form, so wire() runs its real flow without a DOM.
function fakeForm(email, honeypot = "") {
  const msg = { textContent: "" }, btn = { disabled: false };
  let onSubmit;
  const f = {
    email: { value: email }, website: { value: honeypot }, dataset: { source: "test" },
    querySelector: (s) => (s === ".mc-msg" ? msg : btn),
    addEventListener: (_, fn) => { onSubmit = fn; },
  };
  return { f, msg, btn, submit: () => onSubmit({ preventDefault() {} }) };
}
const tick = () => new Promise((r) => setImmediate(r));

test("wire posts the address once and thanks the reader", async () => {
  const calls = [];
  const form = fakeForm("you@example.com");
  SHELL.wire(form.f, (url, opts) => { calls.push([url, JSON.parse(opts.body)]); return Promise.resolve({ json: () => Promise.resolve({ ok: true }) }); });
  form.submit();
  assert.strictEqual(form.msg.textContent, SHELL.MSG.sending);
  assert.strictEqual(form.btn.disabled, true);
  await tick(); await tick();
  assert.deepStrictEqual(calls, [[SHELL.ENDPOINT, { email: "you@example.com", source: "test" }]]);
  assert.strictEqual(form.msg.textContent, SHELL.MSG.done);
  assert.strictEqual(form.f.email.value, "");
});

test("wire sends nothing for a bad address or a bot, and recovers from a network failure", async () => {
  let sent = 0;
  const never = () => { sent++; return Promise.reject(new Error("offline")); };
  const bad = fakeForm("nope"); SHELL.wire(bad.f, never); bad.submit();
  const bot = fakeForm("a@b.co", "x"); SHELL.wire(bot.f, never); bot.submit();
  assert.strictEqual(sent, 0);
  assert.strictEqual(bad.msg.textContent, SHELL.MSG.invalid);
  assert.strictEqual(bot.msg.textContent, SHELL.MSG.done);
  const down = fakeForm("a@b.co"); SHELL.wire(down.f, never); down.submit();
  await tick(); await tick();
  assert.strictEqual(down.msg.textContent, SHELL.MSG.offline);
  assert.strictEqual(down.btn.disabled, false);
});
