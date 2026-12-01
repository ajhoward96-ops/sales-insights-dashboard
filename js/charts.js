/* Sales Insights – tiny SVG chart kit (horizontal ranked bars + line trend).
 * Thin marks, 4px rounded data-ends anchored at the baseline, recessive grid,
 * hover tooltips on every mark, and a table view for each chart. */
(function (root) {
  const SI = root.SI;
  const NS = "http://www.w3.org/2000/svg";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------------------------------------------------------------- tooltip
  const tip = () => document.getElementById("tooltip");
  function showTip(html, evt) {
    const t = tip();
    t.innerHTML = html;
    t.hidden = false;
    const pad = 14, w = t.offsetWidth, h = t.offsetHeight;
    let x = evt.clientX + pad, y = evt.clientY + pad;
    if (x + w > window.innerWidth - 8) x = evt.clientX - w - pad;
    if (y + h > window.innerHeight - 8) y = evt.clientY - h - pad;
    t.style.left = x + "px"; t.style.top = y + "px";
  }
  const hideTip = () => { tip().hidden = true; };
  const tipRows = (rows) => rows.map(([k, v, cls]) => `<div class="tr ${cls || ""}"><span>${esc(k)}</span><span>${v}</span></div>`).join("");

  // Path for a bar with 4px rounded corners on the data end only (left edge sits on the baseline).
  function barPath(x, y, w, h, r = 4) {
    if (w <= 0) return "";
    r = Math.min(r, w, h / 2);
    return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
  }

  // Axis max = 4 × a round step (1, 1.5, 2, 2.5, 3, 4, 5 × 10ⁿ) so every gridline is a clean number.
  function niceMax(v) {
    if (v <= 0) return 1;
    const raw = v / 4, p = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10]) if (m * p >= raw) return 4 * m * p;
    return 40 * p;
  }

  /**
   * Ranked horizontal bars.
   * rows: [{ name, value, prev, quota, flag: {text, severity}, extra: [[label, value], ...] }]
   */
  function barChart(el, rows, opts) {
    const { metric, compare, prevLabel } = opts;
    const fmt = (v) => SI.fmt(metric, v);
    const W = Math.max(320, Math.round(el.clientWidth || 640));
    const narrow = W < 520;
    const labelW = narrow ? 96 : 132, valueW = 74, deltaW = compare ? 58 : 0, flagW = narrow ? 0 : opts.flagW || 0;
    const rowH = 30, barH = 14, top = 4;
    const plotX = labelW, plotW = W - labelW - valueW - deltaW - flagW - 8;
    const H = top + rows.length * rowH + 4;
    const max = niceMax(Math.max(...rows.map((r) => Math.max(r.value, r.quota || 0)), 0));
    const sx = (v) => (v / max) * plotW;

    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", opts.aria || "bar chart");
    let html = "";
    // recessive gridlines at quarter steps
    for (let i = 1; i <= 4; i++) {
      const x = plotX + (plotW * i) / 4;
      html += `<line class="gridline" x1="${x}" x2="${x}" y1="${top}" y2="${H - 4}"/>`;
    }
    html += `<line class="axis" x1="${plotX}" x2="${plotX}" y1="${top}" y2="${H - 4}"/>`;

    rows.forEach((r, i) => {
      const y = top + i * rowH;
      const by = y + (rowH - barH) / 2;
      const maxCh = narrow ? 12 : 18;
      const name = r.name.length > maxCh ? r.name.slice(0, maxCh - 1) + "…" : r.name;
      html += `<g class="row" data-i="${i}">`;
      html += `<rect class="track" x="${plotX}" y="${by}" width="${plotW}" height="${barH}" rx="3" opacity=".55"/>`;
      html += `<path class="bar" d="${barPath(plotX, by, sx(r.value), barH)}"/>`;
      if (r.quota && opts.showQuota) {
        const qx = plotX + sx(r.quota);
        html += `<line class="quota" x1="${qx}" x2="${qx}" y1="${by - 4}" y2="${by + barH + 4}"/>`;
      }
      html += `<text class="lbl" x="${labelW - 10}" y="${y + rowH / 2 + 4}" text-anchor="end">${esc(name)}</text>`;
      const vx = plotX + plotW + 8;
      html += `<text class="val" x="${vx + valueW - 6}" y="${y + rowH / 2 + 4}" text-anchor="end">${fmt(r.value)}</text>`;
      if (compare) {
        const c = r.prev ? SI.change(r.value, r.prev) : null;
        const txt = c === null ? "new" : `${c >= 0 ? "▲" : "▼"} ${Math.abs(c * 100).toFixed(0)}%`;
        const cls = c === null ? "" : c >= 0 ? "up" : "down";
        html += `<text class="delta ${cls}" x="${vx + valueW + deltaW - 6}" y="${y + rowH / 2 + 4}" text-anchor="end">${txt}</text>`;
      }
      if (r.flag && flagW) {
        const icon = r.flag.severity === "good" ? "✓" : "⚠";
        html += `<text class="flag ${r.flag.severity}" x="${W - 2}" y="${y + rowH / 2 + 4}" text-anchor="end">${icon} ${esc(r.flag.text)}</text>`;
      }
      // hit target: the whole row, bigger than the mark
      html += `<rect class="hit" x="0" y="${y}" width="${W}" height="${rowH}"/>`;
      html += `</g>`;
    });
    svg.innerHTML = html;

    svg.querySelectorAll(".row").forEach((g) => {
      const r = rows[+g.dataset.i];
      const lines = [[SI.METRICS[metric].label, fmt(r.value), "cur"]];
      if (compare && r.prev !== undefined) lines.push([prevLabel, r.prev ? fmt(r.prev) : "–"]);
      (r.extra || []).forEach((e) => lines.push(e));
      const html = `<b>${esc(r.name)}</b>${tipRows(lines)}`;
      g.addEventListener("mousemove", (e) => showTip(html, e));
      g.addEventListener("mouseleave", hideTip);
    });
    el.replaceChildren(svg);
  }

  /** Line chart for the monthly trend. points: [{ key, label, value, extra }] */
  function lineChart(el, points, opts) {
    const { metric, selected } = opts;
    const fmt = (v) => SI.fmt(metric, v);
    const W = Math.max(320, Math.round(el.clientWidth || 1000)), H = 240, padL = 62, padR = 28, padT = 22, padB = 30;
    const pw = W - padL - padR, ph = H - padT - padB;
    const max = niceMax(Math.max(...points.map((p) => p.value)) * 1.08);
    const n = points.length;
    const sx = (i) => padL + (n === 1 ? pw / 2 : (i / (n - 1)) * pw);
    const sy = (v) => padT + ph - (v / max) * ph;
    const step = n > 1 ? pw / (n - 1) : pw;

    let html = "";
    for (let i = 0; i <= 4; i++) {
      const v = (max * i) / 4, y = sy(v);
      html += `<line class="gridline" x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}"/>`;
      html += `<text x="${padL - 10}" y="${y + 4}" text-anchor="end">${fmt(v)}</text>`;
    }
    const selIdx = points.findIndex((p) => p.key === selected);
    if (selIdx >= 0) {
      const bw = Math.min(step, 140);
      const bx = Math.max(padL - 8, Math.min(sx(selIdx) - bw / 2, W - padR + 8 - bw));
      html += `<rect class="sel-band" x="${bx}" y="${padT - 8}" width="${bw}" height="${ph + 8}" rx="6"/>`;
    }
    const d = points.map((p, i) => `${i ? "L" : "M"}${sx(i)},${sy(p.value)}`).join("");
    html += `<path class="area" d="${d}L${sx(n - 1)},${sy(0)}L${sx(0)},${sy(0)}Z"/>`;
    html += `<path class="line" d="${d}"/>`;
    html += `<line class="cross" id="cross" x1="0" x2="0" y1="${padT}" y2="${padT + ph}" visibility="hidden"/>`;
    points.forEach((p, i) => {
      html += `<circle class="dot ${i === selIdx ? "sel" : ""}" cx="${sx(i)}" cy="${sy(p.value)}" r="${i === selIdx ? 6 : 4.5}"/>`;
      html += `<text x="${sx(i)}" y="${H - 8}" text-anchor="middle" ${i === selIdx ? 'class="lbl"' : ""}>${esc(p.label)}</text>`;
    });
    if (selIdx >= 0) {
      const p = points[selIdx];
      html += `<text class="val" x="${sx(selIdx)}" y="${sy(p.value) - 12}" text-anchor="middle">${fmt(p.value)}</text>`;
    }
    // hover columns (hit targets span the full height)
    points.forEach((p, i) => {
      html += `<rect class="hit col" data-i="${i}" x="${sx(i) - step / 2}" y="${padT}" width="${step}" height="${ph + padB}"/>`;
    });

    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", opts.aria || "trend chart");
    svg.innerHTML = html;
    const cross = svg.querySelector("#cross");
    svg.querySelectorAll(".col").forEach((c) => {
      const i = +c.dataset.i, p = points[i];
      const prev = points[i - 1];
      const ch = prev ? SI.change(p.value, prev.value) : null;
      const lines = [[SI.METRICS[metric].label, fmt(p.value), "cur"]];
      if (ch !== null) lines.push(["vs previous month", `<span class="${ch >= 0 ? "delta-up" : "delta-down"}">${ch >= 0 ? "▲" : "▼"} ${Math.abs(ch * 100).toFixed(0)}%</span>`]);
      (p.extra || []).forEach((e) => lines.push(e));
      const tipHtml = `<b>${esc(p.full || p.label)}</b>${tipRows(lines)}`;
      c.addEventListener("mousemove", (e) => {
        cross.setAttribute("x1", sx(i)); cross.setAttribute("x2", sx(i)); cross.setAttribute("visibility", "visible");
        showTip(tipHtml, e);
      });
      c.addEventListener("mouseleave", () => { cross.setAttribute("visibility", "hidden"); hideTip(); });
      if (opts.onClick) { c.style.cursor = "pointer"; c.addEventListener("click", () => opts.onClick(p.key)); }
    });
    el.replaceChildren(svg);
  }

  /** Accessible table view. columns: [{label, get, fmt}] */
  function tableView(el, rows, columns) {
    const head = columns.map((c) => `<th>${esc(c.label)}</th>`).join("");
    const body = rows.map((r) => `<tr>${columns.map((c) => `<td>${c.fmt ? c.fmt(c.get(r)) : esc(c.get(r))}</td>`).join("")}</tr>`).join("");
    el.innerHTML = `<table class="data"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  }

  Object.assign(SI, { barChart, lineChart, tableView, hideTip });
})(window);
