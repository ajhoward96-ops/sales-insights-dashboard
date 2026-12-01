// Run with:  node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = vm.createContext({});
for (const f of ["js/data.js", "js/insights.js"]) vm.runInContext(fs.readFileSync(new URL("../" + f, import.meta.url), "utf8"), ctx);
const SI = ctx.SI;
const csv = fs.readFileSync(new URL("../sample-data/sales_deals_sample.csv", import.meta.url), "utf8");
const { deals } = SI.normalize(SI.parseCSV(csv));
const nov = SI.analyze(deals, "2026-11");
const all = SI.analyze(deals, "all");

test("CSV parser handles quotes, commas and blank lines", () => {
  const rows = SI.parseCSV('a,b,c\n"x, y","he said ""hi""",3\n\n4,5,6\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].a, "x, y");
  assert.equal(rows[0].b, 'he said "hi"');
});

test("flexible column names are recognised", () => {
  const { map, missing } = SI.detectColumns(["Order Date", "Territory", "Salesperson", "Product Name", "Revenue", "Stage"]);
  assert.equal(missing.length, 0);
  assert.equal(map.rep, "Salesperson");
  assert.equal(map.status, "Stage");
});

test("missing required columns give a clear error", () => {
  assert.throws(() => SI.normalize([{ name: "a", score: 1 }]), /Couldn't find column/);
});

test("won / lost / open statuses", () => {
  assert.equal(SI.isWon("Closed Won"), true);
  assert.equal(SI.isWon("Lost"), false);
  assert.equal(SI.isWon("Closed Lost"), false);
  assert.equal(SI.isWon("Negotiation"), null); // open deals are excluded
});

test("dates in several formats", () => {
  assert.equal(SI.monthKey(SI.parseDate("2026-11-05")), "2026-11");
  assert.equal(SI.monthKey(SI.parseDate("11/05/2026")), "2026-11");
  assert.equal(SI.monthKey(SI.parseDate(46331)), "2026-11"); // Excel serial date
});

test("sample data loads cleanly", () => {
  assert.ok(deals.length > 500);
  assert.equal(JSON.stringify(SI.months(deals)), JSON.stringify(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]));
});

test("metrics add up", () => {
  const s = SI.stats(deals.filter((d) => d.month === "2026-11"));
  const won = deals.filter((d) => d.month === "2026-11" && d.won);
  assert.equal(s.deals, won.length);
  assert.equal(s.revenue, won.reduce((n, d) => n + d.amount, 0));
  assert.ok(Math.abs(s.avg - s.revenue / s.deals) < 1e-6);
  const regionSum = nov.regions.reduce((n, r) => n + r.revenue, 0);
  assert.equal(regionSum, nov.total.revenue, "regions sum to the total");
  assert.equal(nov.reps.reduce((n, r) => n + r.revenue, 0), nov.total.revenue, "reps sum to the total");
  assert.equal(nov.products.reduce((n, r) => n + r.revenue, 0), nov.total.revenue, "products sum to the total");
});

test("finds the planted patterns: top region, rep and product", () => {
  assert.equal(nov.top.find((x) => x.kind === "region").name, "EMEA");
  assert.equal(nov.top.find((x) => x.kind === "rep").name, "Priya Shah");
  assert.equal(all.top.find((x) => x.kind === "product").name, "Enterprise");
});

test("flags the rep who is falling behind and the slipping region", () => {
  assert.ok(nov.attention.some((x) => x.name === "Jordan Lee" && x.severity === "critical"));
  assert.ok(nov.attention.some((x) => x.kind === "region" && x.name === "APAC"));
  assert.ok(all.attention.some((x) => x.name === "Jordan Lee"));
  assert.ok(!nov.attention.some((x) => x.name === "Priya Shah"), "top rep is not flagged");
});

test("EMEA grows every month (sample data sanity)", () => {
  const emea = SI.trend(deals.filter((d) => d.region === "EMEA"), SI.months(deals)).map((t) => t.revenue);
  assert.ok(emea.at(-1) > emea[0] * 1.3);
});

test("executive summary is short, plain and mentions the key facts", () => {
  const s = SI.executiveSummary(nov);
  const sentences = s.split(/(?<=\.)\s+(?=[A-Z])/);
  assert.ok(sentences.length >= 4 && sentences.length <= 7, `${sentences.length} sentences`);
  for (const must of ["November 2026", "EMEA", "Priya Shah", "Jordan Lee", "win rate"]) assert.ok(s.includes(must), must);
  assert.ok(!/\+\d|undefined|NaN/.test(s), "no stray signs or NaN");
});

test("AI prompt contains totals only – no row-level data", () => {
  const p = SI.aiPrompt(nov);
  assert.ok(!/D-\d{5}/.test(p), "no deal IDs");
  assert.ok(!/2026-\d\d-\d\d/.test(p), "no individual close dates");
  assert.ok(p.includes("By rep:"));
});

test("every metric formats", () => {
  for (const m of Object.keys(SI.METRICS)) assert.ok(SI.fmt(m, nov.total[m]).length > 0);
  assert.equal(SI.money(2660000), "$2.66M");
  assert.equal(SI.money(79700), "$79.7K");
});

test("first month has no comparison; all-months view works", () => {
  const jun = SI.analyze(deals, "2026-06");
  assert.equal(jun.prevPeriod, null);
  assert.ok(SI.executiveSummary(jun).startsWith("In June 2026"));
  assert.ok(SI.executiveSummary(all).startsWith("Across 6 months"));
});
