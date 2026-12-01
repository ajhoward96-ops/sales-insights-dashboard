/* Sales Insights – data layer (no DOM; also runs in Node for tests).
 * Parses CSV, maps flexible column names, and aggregates deals. */
(function (root) {
  const SI = (root.SI = root.SI || {});

  // Accepted header names for each field (lower-case, spaces/underscores ignored).
  const ALIASES = {
    date: ["closedate", "date", "orderdate", "closeddate", "dealdate", "saledate", "closed"],
    region: ["region", "territory", "area", "market", "country"],
    rep: ["salesrep", "rep", "salesperson", "owner", "dealowner", "accountexecutive", "ae", "seller", "agent"],
    product: ["product", "productname", "item", "plan", "sku", "productline"],
    amount: ["amount", "revenue", "dealvalue", "value", "sales", "total", "price", "dealamount", "arr"],
    status: ["status", "stage", "outcome", "dealstage", "result", "won"],
    quota: ["repmonthlyquota", "quota", "monthlyquota", "target", "monthlytarget"],
  };
  const REQUIRED = ["date", "region", "rep", "product", "amount"];
  const norm = (h) => String(h || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  /** RFC-4180-ish CSV parser (quotes, commas and newlines inside quotes). */
  function parseCSV(text) {
    text = text.replace(/^﻿/, "");
    const rows = [];
    let row = [], field = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') q = false;
        else field += c;
      } else if (c === '"') q = true;
      else if (c === "," || c === ";" || c === "\t") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); field = "";
        if (row.some((v) => v.trim() !== "")) rows.push(row);
        row = [];
      } else field += c;
    }
    row.push(field);
    if (row.some((v) => v.trim() !== "")) rows.push(row);
    if (!rows.length) return [];
    const headers = rows[0].map((h) => h.trim());
    return rows.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? "").trim()])));
  }

  /** Work out which column holds which field. Returns { map, missing }. */
  function detectColumns(headers) {
    const map = {};
    for (const [field, names] of Object.entries(ALIASES)) {
      const hit = headers.find((h) => names.includes(norm(h)));
      if (hit) map[field] = hit;
    }
    return { map, missing: REQUIRED.filter((f) => !map[f]) };
  }

  function parseDate(v) {
    if (v instanceof Date && !isNaN(v)) return v;
    if (typeof v === "number" && v > 20000 && v < 80000) { // Excel serial date
      return new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    }
    const s = String(v || "").trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/); // US style M/D/Y
    if (m) {
      const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
      return new Date(Date.UTC(y, +m[1] - 1, +m[2]));
    }
    const d = new Date(s);
    return isNaN(d) ? null : d;
  }

  const parseAmount = (v) => {
    if (typeof v === "number") return v;
    const n = parseFloat(String(v || "").replace(/[^0-9.\-]/g, ""));
    return isNaN(n) ? null : n;
  };

  function isWon(v) {
    if (v === undefined || v === null || v === "") return true; // no status column → treat as closed-won
    const s = String(v).toLowerCase();
    if (/lost|lose|closed\s*-?\s*lost|no|false|0|churn|cancel/.test(s) && !/won/.test(s)) return false;
    if (/won|win|closed|yes|true|1|paid|complete/.test(s)) return true;
    return null; // open / in progress → excluded
  }

  const monthKey = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthLabel = (k, short = false) => {
    const [y, m] = k.split("-").map(Number);
    const n = MONTH_NAMES[m - 1];
    return short ? `${n.slice(0, 3)} ${String(y).slice(2)}` : `${n} ${y}`;
  };

  /** Turn raw rows into clean deals. Returns { deals, skipped, columns }. */
  function normalize(rawRows) {
    if (!rawRows.length) throw new Error("The file has no data rows.");
    const { map, missing } = detectColumns(Object.keys(rawRows[0]));
    if (missing.length) {
      throw new Error(`Couldn't find column(s): ${missing.join(", ")}. ` +
        `Expected headers like close_date, region, sales_rep, product, amount (status optional).`);
    }
    const deals = [];
    let skipped = 0;
    for (const r of rawRows) {
      const date = parseDate(r[map.date]);
      const amount = parseAmount(r[map.amount]);
      const won = map.status ? isWon(r[map.status]) : true;
      if (!date || amount === null || won === null) { skipped++; continue; }
      deals.push({
        date, month: monthKey(date),
        region: String(r[map.region] || "Unknown").trim() || "Unknown",
        rep: String(r[map.rep] || "Unknown").trim() || "Unknown",
        product: String(r[map.product] || "Unknown").trim() || "Unknown",
        amount, won,
        quota: map.quota ? parseAmount(r[map.quota]) : null,
      });
    }
    if (!deals.length) throw new Error("No usable rows – check the date and amount columns.");
    return { deals, skipped, columns: map };
  }

  // ---------------------------------------------------------------- aggregation
  const METRICS = {
    revenue: { label: "Revenue", short: "Revenue", fmt: "money" },
    deals: { label: "Deals closed", short: "Deals won", fmt: "int" },
    avg: { label: "Average deal size", short: "Avg deal", fmt: "money" },
    winrate: { label: "Win rate", short: "Win rate", fmt: "pct" },
  };

  function stats(list) {
    let revenue = 0, won = 0, lost = 0;
    for (const d of list) {
      if (d.won) { revenue += d.amount; won++; } else lost++;
    }
    return {
      revenue, deals: won, lost,
      avg: won ? revenue / won : 0,
      winrate: won + lost ? won / (won + lost) : 0,
    };
  }

  function groupBy(list, key) {
    const m = new Map();
    for (const d of list) {
      const k = d[key];
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(d);
    }
    return m;
  }

  const months = (deals) => [...new Set(deals.map((d) => d.month))].sort();
  const prevMonth = (all, m) => { const i = all.indexOf(m); return i > 0 ? all[i - 1] : null; };

  /** Per-dimension rows for a period, with previous-period values for comparison. */
  function breakdown(deals, dim, period, allMonths) {
    const cur = period === "all" ? deals : deals.filter((d) => d.month === period);
    const pm = period === "all" ? null : prevMonth(allMonths, period);
    const prev = pm ? deals.filter((d) => d.month === pm) : [];
    const curG = groupBy(cur, dim), prevG = groupBy(prev, dim);
    const names = new Set([...curG.keys(), ...groupBy(deals, dim).keys()]);
    const nMonths = period === "all" ? allMonths.length : 1;
    return [...names].map((name) => {
      const s = stats(curG.get(name) || []);
      const p = pm ? stats(prevG.get(name) || []) : null;
      let quota = null;
      if (dim === "rep") {
        const q = deals.find((d) => d.rep === name && d.quota)?.quota;
        if (q) quota = q * nMonths;
      }
      return { name, ...s, prev: p, quota, attainment: quota ? s.revenue / quota : null };
    });
  }

  function trend(deals, allMonths) {
    const g = groupBy(deals, "month");
    return allMonths.map((m) => ({ month: m, ...stats(g.get(m) || []) }));
  }

  Object.assign(SI, {
    parseCSV, detectColumns, normalize, parseDate, isWon, stats, groupBy, breakdown, trend,
    months, prevMonth, monthLabel, monthKey, METRICS, ALIASES,
  });
})(typeof window !== "undefined" ? window : globalThis);
