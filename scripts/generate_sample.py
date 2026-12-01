"""Generate a realistic, FAKE SaaS deals dataset (Jun–Nov 2026) with built-in patterns.

Run:  python scripts/generate_sample.py   →  sample-data/sales_deals_sample.csv

How it works: each rep has a performance level (share of quota they usually hit) and a
win rate. Each region has a month-by-month trend. For every rep and month we set a
revenue target = quota × performance × region trend × small noise, then create won deals
(by product mix) until that target is reached, plus lost deals that match the win rate.

Patterns the dashboard should discover:
  * EMEA grows every month and is the top region.
  * APAC slips hard in October and November (volume and win rate).
  * Enterprise drives the most revenue; Analytics Add-on is the fastest-growing product (its share rises each month).
  * Jordan Lee (North America) is falling behind: ~60% of quota, low win rate.
  * Priya Shah (EMEA) is the standout rep.
All names and numbers are invented.
"""
import csv
import datetime as dt
import random
from pathlib import Path

random.seed(2026)

# rep: (region, monthly quota, performance vs quota, win rate)
REPS = {
    "Alex Morgan":    ("North America", 50000, 1.04, 0.44),
    "Jordan Lee":     ("North America", 50000, 0.60, 0.24),
    "Sam Rivera":     ("North America", 48000, 0.97, 0.42),
    "Priya Shah":     ("EMEA",          48000, 1.30, 0.55),
    "Lukas Becker":   ("EMEA",          45000, 1.06, 0.45),
    "Chloé Martin":   ("EMEA",          45000, 1.00, 0.43),
    "Kenji Tanaka":   ("APAC",          45000, 1.02, 0.43),
    "Mei Chen":       ("APAC",          42000, 0.95, 0.41),
    "Lucas Silva":    ("LATAM",         36000, 1.01, 0.42),
    "Valentina Ruiz": ("LATAM",         36000, 0.96, 0.40),
}
REGION_TREND = {  # multiplier per month, Jun..Nov
    "North America": [1.00, 1.02, 0.99, 1.02, 1.00, 1.03],
    "EMEA":          [0.86, 0.92, 0.99, 1.07, 1.16, 1.26],
    "APAC":          [1.03, 1.05, 1.07, 1.04, 0.84, 0.70],
    "LATAM":         [0.96, 1.00, 1.00, 1.03, 1.05, 1.07],
}
APAC_WINRATE_DROP = [0, 0, 0, 0, 0.07, 0.11]
# product: (typical deal size, base mix weight)
PRODUCTS = {
    "Starter":          (2400, 0.26),
    "Professional":     (7800, 0.30),
    "Enterprise":       (21000, 0.17),
    "Analytics Add-on": (5200, 0.15),
    "Support Plus":     (3400, 0.12),
}
MONTHS = [(2026, m) for m in range(6, 12)]


def pick_product(month_index):
    weights = [w * (1 + 0.12 * month_index) if p == "Analytics Add-on" else w for p, (_, w) in PRODUCTS.items()]
    return random.choices(list(PRODUCTS), weights)[0]


def deal_amount(product, boost=1.0):
    size = PRODUCTS[product][0]
    return max(500, round(random.gauss(size, size * 0.15) * boost, -1))


rows = []
for mi, (year, month) in enumerate(MONTHS):
    days = (dt.date(year + (month == 12), month % 12 + 1, 1) - dt.date(year, month, 1)).days
    for rep, (region, quota, perf, win_rate) in REPS.items():
        target = quota * perf * REGION_TREND[region][mi] * random.uniform(0.95, 1.05)
        if region == "APAC":
            win_rate -= APAC_WINRATE_DROP[mi]
        boost = 1.08 if rep == "Priya Shah" else 1.0
        # draw deals by product mix, then scale amounts so the month lands on target
        weights = [w * (1 + 0.12 * mi) if p == "Analytics Add-on" else w for p, (_, w) in PRODUCTS.items()]
        expected = sum(PRODUCTS[p][0] * w for p, w in zip(PRODUCTS, weights)) / sum(weights)
        n_won = max(2, round(target / expected))
        won = [(p, deal_amount(p, boost)) for p in (pick_product(mi) for _ in range(n_won))]
        scale = target / sum(a for _, a in won)
        won = [(p, max(500, round(a * scale, -1))) for p, a in won]
        n_lost = round(len(won) * (1 - win_rate) / win_rate)
        lost = [(p, deal_amount(p)) for p in (pick_product(mi) for _ in range(n_lost))]
        for status, deals in (("Won", won), ("Lost", lost)):
            for product, amount in deals:
                rows.append({
                    "close_date": dt.date(year, month, random.randint(1, days)).isoformat(),
                    "region": region, "sales_rep": rep, "product": product,
                    "status": status, "amount": int(amount), "rep_monthly_quota": quota,
                })

rows.sort(key=lambda r: (r["close_date"], r["sales_rep"]))
for i, r in enumerate(rows, 1):
    r["deal_id"] = f"D-{i:05d}"
fields = ["deal_id", "close_date", "region", "sales_rep", "product", "status", "amount", "rep_monthly_quota"]
out = Path(__file__).resolve().parents[1] / "sample-data" / "sales_deals_sample.csv"
with out.open("w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=fields)
    w.writeheader()
    w.writerows(rows)
print(f"wrote {len(rows)} deals → {out}")
