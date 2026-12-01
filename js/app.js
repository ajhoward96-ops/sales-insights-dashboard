/* Sales Insights – app wiring (file loading, filters, rendering, sharing). */
(function () {
  const SI = window.SI;
  const $ = (s) => document.querySelector(s);
  const state = { deals: null, period: null, metric: "revenue", source: "", tables: {}, analysis: null };

  // ---------------------------------------------------------------- loading
  async function readFile(file) {
    const name = file.name.toLowerCase();
    if (/\.(xlsx|xls)$/.test(name)) {
      if (!window.XLSX) throw new Error("Excel support didn't load. Save the sheet as CSV and try again.");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      return XLSX.utils.sheet_to_json(ws, { defval: "", raw: true });
    }
    return SI.parseCSV(await file.text());
  }

  async function loadRows(rows, sourceLabel) {
    try {
      const { deals, skipped } = SI.normalize(rows);
      state.deals = deals;
      state.source = sourceLabel;
      const months = SI.months(deals);
      const fromHash = new URLSearchParams(location.hash.slice(1));
      state.period = months.includes(fromHash.get("period")) || fromHash.get("period") === "all" ? fromHash.get("period") : months.at(-1);
      if (SI.METRICS[fromHash.get("metric")]) state.metric = fromHash.get("metric");
      $("#error").textContent = "";
      $("#empty").hidden = true;
      $("#dash").hidden = false;
      document.body.classList.add("has-data");
      buildPeriodSelect(months);
      $("#dataset-label").textContent = `${sourceLabel} · ${deals.length.toLocaleString()} deals` + (skipped ? ` · ${skipped} rows skipped` : "");
      render();
      if (skipped) toast(`${skipped} rows were skipped (missing date/amount or still open).`);
    } catch (e) {
      showError(e.message);
    }
  }

  function showError(msg) {
    $("#dash").hidden = true;
    $("#empty").hidden = false;
    document.body.classList.remove("has-data");
    $("#error").textContent = "⚠ " + msg;
  }

  async function handleFile(file) {
    if (!file) return;
    try { await loadRows(await readFile(file), file.name); }
    catch (e) { showError(e.message || "Couldn't read that file."); }
  }

  async function loadSample() {
    try {
      const res = await fetch("sample-data/sales_deals_sample.csv");
      if (!res.ok) throw new Error();
      await loadRows(SI.parseCSV(await res.text()), "Sample data (fictional)");
    } catch {
      showError("Couldn't load the sample file. Open the dashboard from its web link, or upload sample-data/sales_deals_sample.csv.");
    }
  }

  $("#file-input").addEventListener("change", (e) => { handleFile(e.target.files[0]); e.target.value = ""; });
  const drop = $("#drop");
  ["dragenter", "dragover"].forEach((t) => document.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => document.addEventListener(t, (e) => { e.preventDefault(); if (t === "drop" || e.target === drop) drop.classList.remove("over"); }));
  document.addEventListener("drop", (e) => handleFile(e.dataTransfer.files[0]));

  // ---------------------------------------------------------------- filters
  function buildPeriodSelect(months) {
    const sel = $("#period");
    sel.innerHTML = [...months].reverse().map((m) => `<option value="${m}">${SI.monthLabel(m)}</option>`).join("") +
      `<option value="all">All months (${months.length})</option>`;
    sel.value = state.period;
  }
  $("#period").addEventListener("change", (e) => { state.period = e.target.value; render(); });
  $("#metric-seg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-metric]");
    if (b) setMetric(b.dataset.metric);
  });
  function setMetric(m) {
    state.metric = m;
    render();
  }

  // ---------------------------------------------------------------- render
  const metricVal = (r, m) => r[m];

  function render() {
    const a = (state.analysis = SI.analyze(state.deals, state.period));
    const m = state.metric, M = SI.METRICS[m];
    const compare = !!a.prevPeriod;
    const prevLabel = compare ? SI.monthLabel(a.prevPeriod) : "";
    history.replaceState(null, "", `#period=${state.period}&metric=${m}`);

    document.querySelectorAll("#metric-seg button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.metric === m)));
    $("#compare-note").textContent = compare ? `Compared with ${prevLabel}` : state.period === "all" ? "Totals across every month in the file" : "First month in the file – no comparison";

    // KPI tiles (click a tile to switch the metric)
    $("#kpis").innerHTML = Object.entries(SI.METRICS).map(([k, def]) => {
      const v = a.total[k], p = a.prevTotal ? a.prevTotal[k] : null;
      let delta = "";
      if (p !== null && p !== undefined) {
        const c = k === "winrate" ? v - p : SI.change(v, p);
        if (c !== null) {
          const up = c >= 0;
          const txt = k === "winrate" ? `${Math.abs(c * 100).toFixed(1)} pts` : `${Math.abs(c * 100).toFixed(0)}%`;
          delta = `<span class="${up ? "delta-up" : "delta-down"}">${up ? "▲" : "▼"} ${txt}</span> vs ${SI.monthLabel(a.prevPeriod, true)}`;
        }
      }
      return `<button class="kpi" data-kpi="${k}" aria-pressed="${k === m}">
        <span class="k-label">${def.label}</span>
        <span class="k-value">${SI.fmt(k, v)}</span>
        <span class="k-delta">${delta || "&nbsp;"}</span>
      </button>`;
    }).join("");

    // Executive summary + insight lists
    $("#exec-summary").textContent = SI.executiveSummary(a);
    $("#top-list").innerHTML = a.top.length
      ? a.top.map((x) => `<li><span class="badge good">✓ ${labelFor(x.kind)}</span><span>${esc(x.text)}</span></li>`).join("")
      : `<li><span class="empty-note">No standouts this period.</span></li>`;
    $("#attn-list").innerHTML = a.attention.length
      ? a.attention.map((x) => `<li><span class="badge ${x.severity}">${x.severity === "critical" ? "⛔ Act now" : "⚠ Watch"}</span><span>${esc(x.text)}</span></li>`).join("")
      : `<li><span class="empty-note">✓ Nothing flagged – everyone is on track.</span></li>`;
    $("#attn-count").textContent = a.attention.length;

    // Trend
    $("#trend-title").textContent = `${M.label} by month`;
    const trend = SI.trend(state.deals, a.months).map((t) => ({
      key: t.month, label: SI.monthLabel(t.month, true), full: SI.monthLabel(t.month), value: t[m],
      extra: [["Deals won", t.deals], ["Win rate", SI.pct(t.winrate)]],
    }));
    renderChart("trend", () => SI.lineChart($("#trend"), trend, {
      metric: m, selected: state.period, aria: `${M.label} by month`,
      onClick: (key) => { state.period = key; $("#period").value = key; render(); },
    }), () => SI.tableView($("#trend"), trend, [
      { label: "Month", get: (r) => r.full },
      { label: M.label, get: (r) => r.value, fmt: (v) => SI.fmt(m, v) },
      { label: "Deals won", get: (r) => r.extra[0][1] },
      { label: "Win rate", get: (r) => r.extra[1][1] },
    ]));

    // Breakdowns
    const share = (r) => (a.total.revenue ? SI.pct(r.revenue / a.total.revenue) : "–");
    const rowsFor = (list) => [...list]
      .map((r) => ({
        name: r.name, value: metricVal(r, m), prev: r.prev ? metricVal(r.prev, m) : 0, raw: r,
        quota: r.quota, attainment: r.attainment,
        extra: [["Deals won", r.deals], ["Win rate", SI.pct(r.winrate)], ["Avg deal", SI.money(r.avg)], ["Share of revenue", share(r)]],
      }))
      .sort((x, y) => y.value - x.value);

    const opts = { metric: m, compare, prevLabel };
    const tableCols = (first) => [
      { label: first, get: (r) => r.name },
      { label: "Revenue", get: (r) => r.raw.revenue, fmt: SI.money },
      { label: "Deals won", get: (r) => r.raw.deals },
      { label: "Avg deal", get: (r) => r.raw.avg, fmt: SI.money },
      { label: "Win rate", get: (r) => r.raw.winrate, fmt: (v) => SI.pct(v) },
      ...(compare ? [{ label: `${M.short} vs ${SI.monthLabel(a.prevPeriod, true)}`, get: (r) => (r.prev ? SI.signed(SI.change(r.value, r.prev)) : "new") }] : []),
    ];

    $("#region-title").textContent = `${M.label} by region`;
    const regionRows = rowsFor(a.regions);
    renderChart("region", () => SI.barChart($("#region"), regionRows, { ...opts, aria: `${M.label} by region` }),
      () => SI.tableView($("#region"), regionRows, tableCols("Region")));

    $("#product-title").textContent = `${M.label} by product`;
    const productRows = rowsFor(a.products);
    renderChart("product", () => SI.barChart($("#product"), productRows, { ...opts, aria: `${M.label} by product` }),
      () => SI.tableView($("#product"), productRows, tableCols("Product")));

    $("#rep-title").textContent = `${M.label} by sales rep`;
    const hasQuota = a.reps.some((r) => r.quota);
    const repRows = rowsFor(a.reps).map((r) => {
      if (r.attainment !== null && r.attainment !== undefined) {
        r.extra.unshift(["% of quota", SI.pct(r.attainment)]);
        if (r.attainment < SI.RULES.quotaBehind) r.flag = { severity: r.attainment < 0.6 ? "critical" : "warning", text: `${SI.pct(r.attainment)} of quota` };
        else if (r.attainment >= SI.RULES.quotaAhead) r.flag = { severity: "good", text: `${SI.pct(r.attainment)} of quota` };
      }
      const flagged = a.attention.find((x) => x.kind === "rep" && x.name === r.name);
      if (!r.flag && flagged) r.flag = { severity: flagged.severity, text: "needs attention" };
      return r;
    });
    $("#rep-legend").innerHTML = hasQuota && m === "revenue" ? `<span><i></i>Quota</span>` : "";
    renderChart("rep", () => SI.barChart($("#rep"), repRows, { ...opts, showQuota: m === "revenue", flagW: 130, aria: `${M.label} by sales rep` }),
      () => SI.tableView($("#rep"), repRows, [
        ...tableCols("Sales rep").slice(0, 1),
        ...(hasQuota ? [{ label: "% of quota", get: (r) => r.attainment, fmt: (v) => (v === null || v === undefined ? "–" : SI.pct(v)) }] : []),
        ...tableCols("Sales rep").slice(1),
      ]));

    $("#foot-info").textContent = `${state.source} · ${a.months.length} months · generated ${new Date().toLocaleDateString()}`;
  }

  const labelFor = (k) => ({ region: "Region", rep: "Rep", product: "Product", growth: "Growth" }[k] || "Team");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function renderChart(id, chartFn, tableFn) {
    (state.tables[id] ? tableFn : chartFn)();
    const b = document.querySelector(`[data-toggle="${id}"]`);
    if (b) b.textContent = state.tables[id] ? "Chart view" : "Table view";
  }

  // ---------------------------------------------------------------- actions
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("show"), 2200);
  }
  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch { toast("Copy failed – select the text and copy it manually."); }
  }
  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  document.addEventListener("click", (e) => {
    const menu = $("#share-menu");
    const t = e.target.closest("[data-action],[data-toggle],[data-kpi]");
    if (!t || t.dataset.action !== "share-menu") menu.classList.remove("open");
    if (!t) return;
    if (t.dataset.kpi) return setMetric(t.dataset.kpi);
    if (t.dataset.toggle) { state.tables[t.dataset.toggle] = !state.tables[t.dataset.toggle]; return render(); }
    const a = state.analysis;
    switch (t.dataset.action) {
      case "sample": return loadSample();
      case "share-menu": {
        const open = menu.classList.toggle("open");
        t.setAttribute("aria-expanded", String(open));
        return;
      }
      case "print": return window.print();
      case "download-md": return download(`sales-summary-${state.period}.md`, SI.summaryMarkdown(a));
      case "copy-summary": return copy(SI.executiveSummary(a), "Executive summary copied");
      case "copy-ai": return copy(SI.aiPrompt(a), "AI prompt copied – totals only, no row-level data");
      case "copy-link": return copy(location.href, "Link copied – teammates load their own file to see data");
    }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#share-menu").classList.remove("open"); });

  // Redraw charts at their real width when the window size changes.
  let resizeT;
  window.addEventListener("resize", () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => { if (state.deals) render(); }, 150);
  });

  window.SI.app = { state, loadRows, loadSample, render };
})();
