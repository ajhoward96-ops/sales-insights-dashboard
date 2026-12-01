/* Sales Insights – insight engine (no DOM).
 * Finds top performers and areas needing attention, and writes a plain-language
 * executive summary. Runs entirely in the browser: no data leaves the page. */
(function (root) {
  const SI = root.SI;

  // Thresholds that decide what counts as "needs attention". Tune here.
  const RULES = {
    quotaBehind: 0.8,       // rep below 80% of quota
    quotaAhead: 1.1,        // rep above 110% of quota → top performer note
    dropPct: -0.15,         // region/product/rep down 15%+ vs last month
    growPct: 0.15,          // up 15%+ vs last month
    lowWinRateGap: 0.12,    // win rate 12+ points below the team
    minDealsForWinRate: 5,  // ignore win rate on tiny samples
  };

  const money = (v) => {
    const a = Math.abs(v);
    const s = a >= 1e6 ? `$${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M` : a >= 1e3 ? `$${(a / 1e3).toFixed(a >= 1e5 ? 0 : 1)}K` : `$${Math.round(a)}`;
    return (v < 0 ? "−" : "") + s;
  };
  const pct = (v, digits = 0) => `${(v * 100).toFixed(digits)}%`;
  const change = (cur, prev) => (prev ? (cur - prev) / prev : null);
  const signed = (c) => (c === null ? "" : `${c >= 0 ? "+" : "−"}${Math.abs(c * 100).toFixed(0)}%`);

  function fmt(metric, v) {
    const f = SI.METRICS[metric].fmt;
    if (f === "money") return money(v);
    if (f === "pct") return pct(v);
    return Math.round(v).toLocaleString("en-US");
  }

  /** Main analysis for a period ("YYYY-MM" or "all"). */
  function analyze(deals, period) {
    const allMonths = SI.months(deals);
    const pm = period === "all" ? null : SI.prevMonth(allMonths, period);
    const cur = period === "all" ? deals : deals.filter((d) => d.month === period);
    const total = SI.stats(cur);
    const prevTotal = pm ? SI.stats(deals.filter((d) => d.month === pm)) : null;

    const regions = SI.breakdown(deals, "region", period, allMonths).filter((r) => r.deals + r.lost > 0 || r.prev);
    const reps = SI.breakdown(deals, "rep", period, allMonths).filter((r) => r.deals + r.lost > 0 || r.prev);
    const products = SI.breakdown(deals, "product", period, allMonths).filter((r) => r.deals + r.lost > 0 || r.prev);
    const by = (list, k) => [...list].sort((a, b) => b[k] - a[k]);

    const top = [], attention = [];

    // ---- top performers
    const topRegion = by(regions, "revenue")[0];
    if (topRegion && topRegion.revenue > 0) {
      top.push({ kind: "region", name: topRegion.name,
        text: `${topRegion.name} led all regions with ${money(topRegion.revenue)} (${pct(topRegion.revenue / total.revenue)} of revenue).` });
    }
    const topRep = by(reps, "revenue")[0];
    if (topRep && topRep.revenue > 0) {
      top.push({ kind: "rep", name: topRep.name,
        text: `${topRep.name} was the top rep with ${money(topRep.revenue)} from ${topRep.deals} deals` +
          (topRep.attainment ? ` (${pct(topRep.attainment)} of quota).` : ".") });
    }
    const topProduct = by(products, "revenue")[0];
    if (topProduct && topProduct.revenue > 0) {
      top.push({ kind: "product", name: topProduct.name,
        text: `${topProduct.name} drove the most revenue: ${money(topProduct.revenue)} (${pct(topProduct.revenue / total.revenue)} of the total).` });
    }
    if (pm) {
      const growers = [...regions, ...products]
        .map((r) => ({ r, c: change(r.revenue, r.prev?.revenue) }))
        .filter((x) => x.c !== null && x.c >= RULES.growPct && x.r.prev.revenue > total.revenue * 0.03)
        .sort((a, b) => b.c - a.c);
      const g0 = growers.find((x) => x.r.name !== topRegion?.name && x.r.name !== topProduct?.name);
      if (g0) growers[0] = g0;
      if (g0) {
        top.push({ kind: "growth", name: growers[0].r.name,
          text: `${growers[0].r.name} is the fastest grower, up ${Math.abs(growers[0].c * 100).toFixed(0)}% on last month.` });
      }
    }
    reps.filter((r) => r !== topRep && r.attainment && r.attainment >= RULES.quotaAhead)
      .sort((a, b) => b.attainment - a.attainment).slice(0, 2)
      .forEach((r) => top.push({ kind: "rep", name: r.name, text: `${r.name} beat quota at ${pct(r.attainment)}.` }));

    // ---- areas needing attention
    const teamWin = total.winrate;
    for (const r of by(reps, "revenue").reverse()) {
      const reasons = [];
      if (r.attainment !== null && r.attainment < RULES.quotaBehind) reasons.push(`at ${pct(r.attainment)} of quota`);
      const n = r.deals + r.lost;
      if (n >= RULES.minDealsForWinRate && teamWin - r.winrate >= RULES.lowWinRateGap) {
        reasons.push(`win rate ${pct(r.winrate)} vs team ${pct(teamWin)}`);
      }
      const c = change(r.revenue, r.prev?.revenue);
      if (c !== null && c <= RULES.dropPct * 2 && r.prev.revenue > 0) reasons.push(`revenue down ${Math.abs(c * 100).toFixed(0)}% vs last month`);
      if (reasons.length) {
        attention.push({ kind: "rep", name: r.name, severity: reasons.length > 1 || (r.attainment ?? 1) < 0.6 ? "critical" : "warning",
          text: `${r.name} is falling behind: ${reasons.join(", ")}.` });
      }
    }
    if (pm) {
      for (const r of regions) {
        const c = change(r.revenue, r.prev?.revenue);
        if (c !== null && c <= RULES.dropPct) {
          attention.push({ kind: "region", name: r.name, severity: c <= -0.3 ? "critical" : "warning",
            text: `${r.name} revenue fell ${Math.abs(c * 100).toFixed(0)}% vs last month (${money(r.prev.revenue)} → ${money(r.revenue)}).` });
        }
      }
      for (const r of products) {
        const c = change(r.revenue, r.prev?.revenue);
        if (c !== null && c <= RULES.dropPct && r.prev.revenue > total.revenue * 0.05) {
          attention.push({ kind: "product", name: r.name, severity: "warning",
            text: `${r.name} sales dropped ${Math.abs(c * 100).toFixed(0)}% vs last month.` });
        }
      }
      if (prevTotal && teamWin - prevTotal.winrate <= -0.05) {
        attention.push({ kind: "team", name: "Team", severity: "warning",
          text: `Team win rate slipped from ${pct(prevTotal.winrate)} to ${pct(teamWin)}.` });
      }
    }
    attention.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1));

    return { period, prevPeriod: pm, months: allMonths, total, prevTotal, regions, reps, products, top, attention };
  }

  /** Plain-language executive summary (4–6 sentences) for the monthly report. */
  function executiveSummary(a) {
    const when = a.period === "all" ? `Across ${a.months.length} months (${SI.monthLabel(a.months[0])} – ${SI.monthLabel(a.months.at(-1))})`
      : `In ${SI.monthLabel(a.period)}`;
    const t = a.total, p = a.prevTotal;
    const s = [];
    let first = `${when}, the team closed ${t.deals} deals worth ${money(t.revenue)}`;
    if (p) {
      const c = change(t.revenue, p.revenue);
      first += c === null ? "." : `, ${c >= 0 ? "up" : "down"} ${Math.abs(c * 100).toFixed(0)}% from ${SI.monthLabel(a.prevPeriod)}.`;
    } else first += ".";
    s.push(first);
    s.push(`The average deal was ${money(t.avg)} and the win rate was ${pct(t.winrate)}.`);

    const tr = a.top.find((x) => x.kind === "region");
    const tp = a.top.find((x) => x.kind === "product");
    const trep = a.top.find((x) => x.kind === "rep");
    if (tr && tp) s.push(`${tr.name} was the strongest region and ${tp.name} was the biggest product.`);
    if (trep) s.push(trep.text.replace(" was the top rep with", " led the team with"));
    const g = a.top.find((x) => x.kind === "growth");
    if (g) s.push(g.text);

    if (a.attention.length) {
      const items = a.attention.slice(0, 3).map((x) => x.text.replace(/\.$/, ""));
      s.push(`Needs attention: ${items.join("; ")}.`);
    } else {
      s.push("No major risks this period – every rep is on track and no region declined.");
    }
    return s.join(" ");
  }

  /** Aggregated-only prompt for an AI assistant (no row-level data is included). */
  function aiPrompt(a) {
    const line = (r) => `${r.name}: revenue ${money(r.revenue)}, ${r.deals} won, avg ${money(r.avg)}, win rate ${pct(r.winrate)}` +
      (r.prev ? `, last month ${money(r.prev.revenue)}` : "") + (r.attainment ? `, quota ${pct(r.attainment)}` : "");
    return [
      `You are helping a sales manager write the monthly report. Using ONLY the aggregated figures below,`,
      `write a 5-sentence executive summary in plain language, then 3 bullet-point recommendations.`,
      ``,
      `Period: ${a.period === "all" ? "all months" : SI.monthLabel(a.period)}${a.prevPeriod ? ` (compared with ${SI.monthLabel(a.prevPeriod)})` : ""}`,
      `Team: revenue ${money(a.total.revenue)}, ${a.total.deals} deals won, avg ${money(a.total.avg)}, win rate ${pct(a.total.winrate)}`,
      ``, `By region:`, ...a.regions.map(line),
      ``, `By rep:`, ...a.reps.map(line),
      ``, `By product:`, ...a.products.map(line),
      ``, `Flags found by the dashboard:`, ...a.attention.map((x) => `- ${x.text}`),
    ].join("\n");
  }

  function summaryMarkdown(a) {
    const title = a.period === "all" ? "All months" : SI.monthLabel(a.period);
    return [
      `# Sales Performance – ${title}`, "",
      `## Executive summary`, executiveSummary(a), "",
      `## Key numbers`,
      `| Revenue | Deals won | Avg deal | Win rate |`, `|---|---|---|---|`,
      `| ${money(a.total.revenue)} | ${a.total.deals} | ${money(a.total.avg)} | ${pct(a.total.winrate)} |`, "",
      `## Top performers`, ...a.top.map((x) => `- ${x.text}`), "",
      `## Needs attention`, ...(a.attention.length ? a.attention.map((x) => `- ${x.severity === "critical" ? "🔴" : "🟠"} ${x.text}`) : ["- Nothing flagged."]), "",
      `_Generated by the Sales Insights Dashboard – processed locally in the browser._`,
    ].join("\n");
  }

  Object.assign(SI, { analyze, executiveSummary, aiPrompt, summaryMarkdown, fmt, money, pct, change, signed, RULES });
})(typeof window !== "undefined" ? window : globalThis);
