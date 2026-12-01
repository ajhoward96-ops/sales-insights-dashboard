# 📊 Sales Insights Dashboard

An AI-assisted sales dashboard for monthly review meetings. Upload the team's deals spreadsheet and you instantly see **which regions are winning, which reps are falling behind and which products drive revenue**, along with a plain-language **executive summary** ready to paste into the monthly report.

### 👉 **[Open the dashboard](https://ajhoward96-ops.github.io/sales-insights-dashboard/)** 👈
Click **Try sample data** to see it in action, or upload your own CSV / Excel file.

![Dashboard](docs/screenshots/2-dashboard.png)

---

## ✅ What it does (task requirements)

| Requirement | How the dashboard handles it |
|---|---|
| **Summarize by region, rep and product** | Ranked bar charts for each, a month-by-month trend line, and KPI tiles (revenue, deals closed, average deal size, win rate) with change vs last month. |
| **Highlight top performers & areas needing attention** | The insight engine lists **Top performers** (top region, rep and product, fastest grower, reps beating quota) and **Needs attention**, labelled ⛔ *Act now* or ⚠ *Watch* (reps under 80% of quota, win rate well below the team, regions or products down 15%+ vs last month, a team win-rate slide). Reps also get a quota marker and a % of quota label on their bar. |
| **Plain-language executive summary** | 4–7 sentences written automatically for the selected month, e.g. *"In November 2026, the team closed 62 deals worth $464K, up 2% from October 2026… Needs attention: Jordan Lee is falling behind: at 62% of quota…"*. Use **Copy**, or **Download summary (.md)**. |
| **Switch between metrics** | One toggle (or click a KPI tile) switches every chart between **Revenue · Deals closed · Average deal size · Win rate**. A period picker selects any month or **All months**. |
| **Data must remain private** | The spreadsheet is read **inside your browser** with JavaScript. It is never uploaded, there's no backend or database, and nothing loads from third-party sites (all code, including the Excel reader, is in this repo). The optional *AI prompt* copies **totals only**, with no deal-level rows, for pasting into ChatGPT or Claude if you want a polished write-up. |
| **Easily shareable** | Hosted on GitHub Pages: the team just opens the link and loads their file. **Share →** Print / Save as PDF, download the summary, copy the executive summary, or copy a link that opens the same month and metric. |

## 🧠 How the "AI-assisted" part works
- **In-browser insight engine** (`js/insights.js`): rule-based analysis that ranks every dimension, compares with last month, checks quota attainment and win rates, and turns the findings into sentences. It runs offline and gives the same answer every time, so the numbers in the summary always match the charts.
- **Optional AI polish:** *Share → Copy AI prompt* builds a prompt with the aggregated figures and flags (no raw rows) that you can paste into an AI assistant for a longer narrative or recommendations, without exposing customer-level data.
- Flag thresholds live in one place (`SI.RULES` in `js/insights.js`), so a sales manager can tune what "falling behind" means.

## 📁 Your spreadsheet
CSV, TSV or Excel (.xlsx). Column names are matched flexibly:

| Field | Headers that work | |
|---|---|---|
| Close date | `close_date`, `date`, `order_date` | required |
| Region | `region`, `territory`, `market` | required |
| Sales rep | `sales_rep`, `rep`, `owner`, `salesperson` | required |
| Product | `product`, `plan`, `item` | required |
| Amount | `amount`, `revenue`, `deal_value` | required |
| Status | `status`, `stage` (Won / Lost; open deals are skipped) | optional, enables win rate |
| Quota | `rep_monthly_quota`, `quota`, `target` | optional, enables % of quota |

## 🧪 Sample dataset & tests
- `sample-data/sales_deals_sample.csv`: 857 **fictional** deals (June–November 2026, 4 regions, 10 reps, 5 products), made by `scripts/generate_sample.py` with patterns for the dashboard to find: EMEA grows every month, APAC slips in Oct–Nov, Enterprise drives the most revenue, Priya Shah is the standout, and Jordan Lee is falling behind.
- `node --test tests/`: 14 tests covering CSV parsing, flexible headers, date formats, won/lost/open statuses, totals adding up across region / rep / product, finding the planted patterns, the summary's content and length, and that the AI prompt contains no row-level data.
- Tested in headless Chrome: sample data, Excel upload, a wrong file (clear error message), every metric, all-months view, table views, tooltips, phone layout and dark mode, with no console errors.

| Upload screen | Hover details | Win rate view |
|---|---|---|
| ![](docs/screenshots/1-upload.png) | ![](docs/screenshots/3-rep-tooltip.png) | ![](docs/screenshots/4-win-rate.png) |

## 🗂 Project structure
```
index.html                 dashboard page
css/style.css              layout, light/dark themes, print styles
js/data.js                 CSV parsing, column detection, aggregation (no DOM, tested in Node)
js/insights.js             top performers, attention flags, executive summary, AI prompt
js/charts.js               lightweight SVG charts with tooltips + table views
js/app.js                  file loading, filters, rendering, sharing
vendor/xlsx.full.min.js    SheetJS (Apache-2.0), bundled locally to read Excel files
sample-data/               fictional test dataset
scripts/generate_sample.py dataset generator
tests/test.mjs             automated tests
```

## ▶️ Run locally
Any static server works, e.g. `python -m http.server`, then open http://localhost:8000. Opening `index.html` directly also works for uploads. Only the *Try sample data* button needs a server.

*Built with vibe coding tools (Claude).*
