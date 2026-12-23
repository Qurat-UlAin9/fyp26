"""
backend/eval/analyze_answer_specificity.py  (offline, PNG only)
Draws the answer-specificity chart from reports/<set>_answer_specificity.json (made by answer_specificity.js).
    python backend/eval/analyze_answer_specificity.py            (main 52-question set)
    python backend/eval/analyze_answer_specificity.py mine       (your own set)
"""
import json
import sys
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

EVAL = Path(__file__).resolve().parent
OUT = EVAL / "reports"
a = [x for x in sys.argv[1:] if x.isidentifier()]
PFX = (a[0] + "_") if a else ""
D = json.loads((OUT / f"{PFX}answer_specificity.json").read_text(encoding="utf-8"))

INK, MUTED, GREY, GRID = "#1D2733", "#5B6672", "#B8C0C9", "#E7EAEE"
COL = {"zero_shot": "#8A5AB8", "naive_rag": "#E4663B", "project_rag": "#1F7FB0", "no_trust_note": "#3A9D6E", "no_slots": "#C8456E"}
LAB = {"zero_shot": "Zero-shot", "naive_rag": "Naive RAG", "project_rag": "Project RAG", "no_trust_note": "No trust note", "no_slots": "No slot mix"}
plt.rcParams.update({
    "figure.dpi": 150, "savefig.dpi": 300, "font.size": 10, "figure.facecolor": "white", "axes.facecolor": "white",
    "axes.edgecolor": GREY, "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED,
    "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6,
    "axes.axisbelow": True, "axes.titlecolor": INK, "axes.titleweight": "bold", "axes.titlesize": 10.5, "axes.titlelocation": "left",
})

panels = [("concrete", "Numbers + units per 100 words", D["proxies"]["concrete"], "{:.1f}"),
          ("generic", "Generic phrases per 100 words (lower is more specific)", D["proxies"]["generic"], "{:.1f}")]
if D.get("judge"):
    j = {k: {"mean": v["specificity"], "ci": v["specificity_ci"]} for k, v in D["judge"].items() if k != "paired"}
    panels.append(("judge", "Judge: specificity (1-5)", j, "{:.2f}"))
else:
    panels.append(("overlap", "Share of long words found in library passages", D["proxies"]["overlap"], "{:.2f}"))

fig, axes = plt.subplots(1, len(panels), figsize=(4.6 * len(panels), 4.3))
for ax, (_, title, data, fmt) in zip(axes, panels):
    keys = [k for k in COL if k in data]
    for i, k in enumerate(keys):
        m = data[k]["mean"]; lo, hi = data[k]["ci"]
        ax.bar(i, m, color=COL[k], width=0.6)
        if lo == lo:
            ax.errorbar(i, m, yerr=[[m - lo], [hi - m]], color=INK, capsize=4, lw=1.2)
        ax.text(i, hi + (ax.get_ylim()[1] * 0.0), fmt.format(m), ha="center", va="bottom", fontsize=9, color=INK)
    ax.set_xticks(range(len(keys))); ax.set_xticklabels([LAB[k] for k in keys], fontsize=9)
    ax.set_title(title, fontsize=9.5); ax.grid(axis="x", visible=False)
    ax.set_ylim(0, ax.get_ylim()[1] * 1.12)
fig.tight_layout(rect=[0, 0, 1, 0.84])
fig.text(0.01, 0.975, "Are RAG answers more specific than plain Gemini answers?", ha="left", va="top", fontsize=12.5, fontweight="bold", color=INK)
fig.text(0.01, 0.915, "Bars: mean over questions; whiskers: 95% bootstrap interval. Text measures are rough proxies; the judge score is the main evidence.", ha="left", va="top", fontsize=9, color=MUTED)
fig.savefig(OUT / f"fig_{PFX}answer_specificity.png", bbox_inches="tight")
print(f"wrote fig_{PFX}answer_specificity.png")
