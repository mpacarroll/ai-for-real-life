// The Keep in Touch prompt builder (hq#1730): draftOpeners turns a person into up to three
// draft first lines. Every branch is pinned here, plus the house style every line must keep.
// Deterministic: today is injected, never read from the clock.
const assert = require("node:assert");
const test = require("node:test");
const K = require("./keepintouch.js");
const { demoPeople } = require("./fixtures.js");

const TODAY = "2026-11-09"; // a Monday
let n = 0;
const person = (raw) => K.normalizePerson(raw, () => `o${++n}`);
const open = (raw, today = TODAY) => K.draftOpeners(person(raw), today);
const HELLO = (f) => `Hi ${f}, you came to mind today. No need to reply fast, just saying hello.`;
const CATCH_UP = (f) => `Hi ${f}, want to catch up this week? A short call or a walk, whatever is easy.`;

test("openers: nothing known gives the two gentle fallbacks, by first name", () => {
  assert.deepStrictEqual(open({ name: "Alex Rivera" }), [HELLO("Alex"), CATCH_UP("Alex")]);
  assert.deepStrictEqual(open({ name: "Sam, from college" }), [HELLO("Sam"), CATCH_UP("Sam")]);
});

test("openers: a birthday today leads with happy birthday", () => {
  const out = open({ name: "Mom", dates: [{ kind: "birthday", date: "11-09" }] });
  assert.strictEqual(out[0], "Happy birthday, Mom. Hope today is a good one.");
  assert.strictEqual(out.length, 3);
});

test("openers: a birthday within two weeks names the weekday", () => {
  const out = open({ name: "Dana", dates: [{ kind: "birthday", date: "1990-11-11" }] });
  assert.strictEqual(out[0], "Your birthday is coming up Wed. Any plans?");
});

test("openers: a birthday more than two weeks out is left out", () => {
  const out = open({ name: "Dana", dates: [{ kind: "birthday", date: "11-24" }] });
  assert.deepStrictEqual(out, [HELLO("Dana"), CATCH_UP("Dana")]);
});

test("openers: an anniversary and any other date use their label", () => {
  const ann = open({ name: "Jo", dates: [{ kind: "anniversary", label: "Your anniversary", date: "2015-11-14" }] });
  assert.strictEqual(ann[0], "Your anniversary is coming up Sat. Thinking of you both.");
  const other = open({ name: "Jo", dates: [{ kind: "other", label: "The big move", date: "11-12" }] });
  assert.strictEqual(other[0], "The big move is coming up Thu. How are you feeling about it?");
});

test("openers: the nearest date wins when there are several", () => {
  const out = open({ name: "Kim", dates: [
    { kind: "other", label: "Graduation", date: "11-20" },
    { kind: "birthday", date: "11-10" },
  ] });
  assert.strictEqual(out[0], "Your birthday is coming up Tue. Any plans?");
});

test("openers: up to two topics, first letter lowered only for a plain word", () => {
  const out = open({ name: "Lee", topics: ["Her pottery class", "the garden", "A third topic"] });
  assert.deepStrictEqual(out, [
    "I was thinking about her pottery class. How is that going?",
    "I was thinking about the garden. How is that going?",
    HELLO("Lee"),
  ]);
  const acronym = open({ name: "Lee", topics: ["NASA tour"] });
  assert.strictEqual(acronym[0], "I was thinking about NASA tour. How is that going?");
});

test("openers: with no topics, the last logged note is recalled without its period", () => {
  const out = open({ name: "Pat", log: [{ date: "2026-10-01", note: "Started nights at the hospital." }] });
  assert.strictEqual(out[0], "Last time we talked about started nights at the hospital. Any news since?");
  const withTopic = open({ name: "Pat", topics: ["The new job"], log: [{ date: "2026-10-01", note: "Started nights." }] });
  assert.ok(!withTopic.some((l) => l.startsWith("Last time")), "topics take the place of the note");
});

test("openers: never more than three, and a date plus two topics fills them", () => {
  const out = open({ name: "Ray", dates: [{ kind: "birthday", date: "11-09" }], topics: ["Fishing", "The dog"] });
  assert.deepStrictEqual(out, [
    "Happy birthday, Ray. Hope today is a good one.",
    "I was thinking about fishing. How is that going?",
    "I was thinking about the dog. How is that going?",
  ]);
});

test("openers: the builder is pure and deterministic", () => {
  const p = person({ name: "Ana", topics: ["Spain trip"], dates: [{ kind: "birthday", date: "11-12" }] });
  const before = JSON.stringify(p);
  assert.deepStrictEqual(K.draftOpeners(p, TODAY), K.draftOpeners(p, TODAY));
  assert.strictEqual(JSON.stringify(p), before, "the person is not changed");
});

test("openers: every line for every sample person keeps house style", () => {
  for (const raw of demoPeople(TODAY)) {
    const lines = K.draftOpeners(person(raw), TODAY);
    assert.ok(lines.length >= 1 && lines.length <= 3, raw.name);
    for (const l of lines) {
      assert.ok(!/[—!]/.test(l), `no em dash or exclamation point: ${l}`);
      assert.ok(/[.?]$/.test(l), `ends as a sentence: ${l}`);
      assert.ok(!/\b(overdue|late|forgot|streak)\b/i.test(l), `guilt-free: ${l}`);
    }
  }
});

test("prepFor carries the same openers the builder makes", () => {
  const p = person({ name: "Ana", topics: ["Spain trip"] });
  assert.deepStrictEqual(K.prepFor(p, TODAY).openers, K.draftOpeners(p, TODAY));
});
