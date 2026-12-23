"""
backend/eval/analyze_specificity.py  (offline, PNG only)
Reads reports/rag_specificity.json (made by rag_specificity.js) and draws:
  left : sensitivity and specificity against the threshold (with 95% bands)
  right: ROC curve of the retrieval gate, with the threshold you use marked
    python backend/eval/analyze_specificity.py
"""
import json
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

EVAL = Path(__file__).resolve().parent
OUT = EVAL / "reports"
D = json.loads((OUT / "rag_specificity.json").read_text(encoding="utf-8"))

INK, MUTED, GREY, GRID = "#1D2733", "#5B6672", "#B8C0C9", "#E7EAEE"
OCEAN, CORAL, GREEN = "#1F7FB0", "#E4663B", "#3A9D6E"
plt.rcParams.update({
    "figure.dpi": 150, "savefig.dpi": 300, "font.size": 10, "figure.facecolor": "white", "axes.facecolor": "white",
    "axes.edgecolor": GREY, "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED,
    "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6,
    "axes.axisbelow": True, "axes.titlecolor": INK, "axes.titleweight": "bold", "axes.titlesize": 10.5, "axes.titlelocation": "left",
})
T = D["table"]; t = [r["threshold"] for r in T]; used = D["threshold"]
fig, (a, b) = plt.subplots(1, 2, figsize=(11, 4.4))

sens = [r["sensitivity"] * 100 for r in T]; spec = [r["specificity"] * 100 for r in T]
a.fill_between(t, [r["sens_ci"][0] * 100 for r in T], [r["sens_ci"][1] * 100 for r in T], color=OCEAN, alpha=0.12, lw=0)
a.fill_between(t, [r["spec_ci"][0] * 100 for r in T], [r["spec_ci"][1] * 100 for r in T], color=CORAL, alpha=0.12, lw=0)
a.plot(t, sens, color=OCEAN, lw=2, marker="o", ms=5)
a.plot(t, spec, color=CORAL, lw=2, marker="o", ms=5)
a.axvline(used, color=GREY, lw=1, ls="--"); a.text(used, 104, "used", ha="center", color=MUTED, fontsize=9)
a.text(0.68, 12, "Sensitivity", color=OCEAN, fontsize=10, fontweight="bold", ha="center")
a.text(t[-1], 103, "Specificity", color=CORAL, fontsize=10, fontweight="bold", ha="right")
a.set_ylim(0, 112); a.set_xlabel("similarity threshold"); a.set_ylabel("%")
a.set_title("Sensitivity and specificity by threshold")

roc = D["roc"]
b.plot([p["fpr"] for p in roc], [p["tpr"] for p in roc], color=GREEN, lw=2, drawstyle="steps-post")
b.plot([0, 1], [0, 1], color=GREY, lw=1, ls="--")
u = D["used"]
b.scatter([1 - u["specificity"]], [u["sensitivity"]], s=60, color=INK, zorder=5)
b.annotate(f"threshold {used}", (1 - u["specificity"], u["sensitivity"]), xytext=(12, -22), textcoords="offset points", fontsize=9, color=INK)
b.text(0.97, 0.06, f"AUC = {D['auc']:.2f}", ha="right", fontsize=11, fontweight="bold", color=GREEN)
b.set_xlim(-0.02, 1.02); b.set_ylim(0, 1.04)
b.set_xlabel("false positive rate (1 - specificity)"); b.set_ylabel("true positive rate (sensitivity)")
b.set_title("ROC of the retrieval gate")

fig.tight_layout(rect=[0, 0, 1, 0.84])
fig.text(0.01, 0.975, "Does the retrieval gate stay quiet when it should?", ha="left", va="top", fontsize=12.5, fontweight="bold", color=INK)
fig.text(0.01, 0.915, f"{D['n_pos']} on-topic questions (should get passages) and {D['n_neg']} off-topic (should get none). Shaded bands: 95% interval. Decision: best passage score >= threshold", ha="left", va="top", fontsize=9, color=MUTED)
fig.savefig(OUT / "fig_rag_specificity.png", bbox_inches="tight")
print("wrote fig_rag_specificity.png")
