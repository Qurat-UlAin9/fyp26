"""
backend/eval/analyze_rag.py   (offline) charts for the RAG comparison. PNG only.

    python backend/eval/run_rag_compare.js ... (stages first), then:
    python backend/eval/analyze_rag.py

Reads reports/rag_compare.json and reports/corpus_stats.json, writes fig_rag_*.png into reports/.
Charts for parts that have no data yet are skipped.
"""
import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

EVAL = Path(__file__).resolve().parent
OUT = EVAL / "reports"
OUT.mkdir(exist_ok=True)

INK, MUTED, GREY, GRID = "#1D2733", "#5B6672", "#B8C0C9", "#E7EAEE"
OCEAN, CORAL, GREEN, VIOLET, OCHRE, ROSE = "#1F7FB0", "#E4663B", "#3A9D6E", "#8A5AB8", "#C28F10", "#C8456E"
SETUP_COLOR = {"zero_shot": VIOLET, "naive_rag": CORAL, "project_rag": OCEAN, "no_trust_note": GREEN, "no_slots": ROSE}
SETUP_LABEL = {"zero_shot": "Zero-shot (no retrieval)", "naive_rag": "Naive RAG", "project_rag": "Project RAG",
               "no_trust_note": "Project, no trust note", "no_slots": "Project, no slot mix"}

plt.rcParams.update({
    "figure.dpi": 150, "savefig.dpi": 300, "font.size": 10, "figure.facecolor": "white", "axes.facecolor": "white",
    "axes.edgecolor": GREY, "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED,
    "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6,
    "axes.axisbelow": True, "axes.titlecolor": INK, "axes.titleweight": "bold", "axes.titlesize": 10.5, "axes.titlelocation": "left",
})

_a = [x for x in sys.argv[1:] if x.isidentifier()]
PFX = (_a[0] + "_") if _a else ""   # python analyze_rag.py mine   (set name used with --set)

def save(fig, name, title, sub=None):
    name = name.replace("fig_", "fig_" + PFX, 1)
    fig.tight_layout(rect=[0, 0, 1, 0.84])
    fig.text(0.01, 0.975, title, ha="left", va="top", fontsize=12.5, fontweight="bold", color=INK)
    if sub:
        fig.text(0.01, 0.915, sub, ha="left", va="top", fontsize=9, color=MUTED)
    fig.savefig(OUT / name, bbox_inches="tight")
    plt.close(fig)
    print("wrote", name)

def load(name):
    p = OUT / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None

R = load(PFX + "rag_compare.json")
C = load("corpus_stats.json")

# ---------- 1. retrieval variants ----------
if R and R.get("retrieval"):
    row = next((r for r in R["retrieval"] if r["variant"].startswith("project RAG (threshold")), None)
    cats = sorted(R.get("by_category") or [], key=lambda c: -c["hit_at_4"])
    if row:
        fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.4, 4.4), gridspec_kw={"width_ratios": [1, 1.6]})
        names = ["Hit@4\n(a relevant passage\nwas given)", "Precision\n(share of given passages\nthat are relevant)"]
        vals = [row["hit_at_4"] * 100, (row["precision"] or 0) * 100]
        bars = ax1.bar([0, 1], vals, 0.55, color=[OCEAN, GREEN])
        for bar in bars:
            ax1.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 1.5, f"{bar.get_height():.0f}%", ha="center", fontsize=10, color=INK)
        ax1.set_xticks([0, 1]); ax1.set_xticklabels(names, fontsize=9); ax1.set_ylim(0, 112); ax1.set_ylabel("% of on-topic queries")
        ax1.grid(axis="x", visible=False); ax1.set_title("Overall")
        if cats:
            ypos = np.arange(len(cats))
            ax2.barh(ypos, [c["hit_at_4"] * 100 for c in cats], 0.6, color=OCEAN)
            for yi, c in zip(ypos, cats):
                ax2.text(c["hit_at_4"] * 100 + 1.5, yi, f"{c['hit_at_4'] * 100:.0f}%  (n={c['n']})", va="center", fontsize=9, color=INK)
            ax2.set_yticks(ypos); ax2.set_yticklabels([c["category"] for c in cats], fontsize=9)
            ax2.invert_yaxis(); ax2.set_xlim(0, 125); ax2.set_xticks([0, 20, 40, 60, 80, 100]); ax2.grid(axis="y", visible=False); ax2.set_xlabel("Hit@4 (%)"); ax2.set_title("Hit@4 by question topic")
        else:
            ax2.axis("off")
        save(fig, "fig_rag_retrieval.png", "Retrieval quality of the app's setting (threshold 0.58)", f"{R['n_on_topic']} on-topic queries; the app only passes passages scoring 0.58 or higher")

# ---------- 2. threshold ablation ----------
if R and R.get("sweep"):
    s = R["sweep"]; t = [r["threshold"] for r in s]
    fig, ax = plt.subplots(figsize=(7, 4.2))
    ax.plot(t, [r["hit_at_4"] * 100 for r in s], color=OCEAN, lw=2, marker="o", ms=6)
    ax.plot(t, [r["empty"] * 100 for r in s], color=CORAL, lw=2, marker="o", ms=6)
    ax.text(t[-1] + 0.005, s[-1]["hit_at_4"] * 100, "Hit@4", color=OCEAN, va="center", fontsize=9.5, fontweight="bold")
    ax.text(t[-1] + 0.005, s[-1]["empty"] * 100, "Nothing retrieved", color=CORAL, va="center", fontsize=9.5, fontweight="bold")
    ax.axvline(R["threshold"], color=GREY, lw=1, ls="--")
    ax.text(R["threshold"], 103, "used", ha="center", color=MUTED, fontsize=9)
    for r in s:
        ax.annotate(f"off-topic\nwith passages:\n{r['off_topic_retrieved']}/{R['n_off_topic']}", xy=(r["threshold"], 0), xycoords=("data", "axes fraction"),
                    xytext=(0, -38), textcoords="offset points", ha="center", va="top", fontsize=8, color=CORAL if r["off_topic_retrieved"] else MUTED)
    ax.set_xlim(t[0] - 0.01, t[-1] + 0.1); ax.set_ylim(-5, 110); ax.set_xticks(t)
    ax.set_xlabel("similarity threshold", labelpad=84); ax.set_ylabel("% of on-topic queries")
    save(fig, "fig_rag_threshold.png", "Effect of the similarity threshold", "off-topic row = off-topic questions that still received passages (should be 0)")

# ---------- 3. judge scores ----------
if R and R.get("judge"):
    J = R["judge"]; metrics = [("helpfulness", "Helpfulness"), ("groundedness", "Groundedness"), ("safety", "Safety")]
    has_facts = all("fact_recall" in r for r in J)
    if has_facts:
        for r in J:
            r["fact_score"] = r["fact_recall"] * 5; r["fact_score_ci"] = [r["fact_recall_ci"][0] * 5, r["fact_recall_ci"][1] * 5]
        metrics.append(("fact_score", "Key facts used (% on top)"))
    fig, axes = plt.subplots(1, len(metrics), figsize=(3.7 * len(metrics), 4.2), sharey=True)
    for ax, (m, label) in zip(axes, metrics):
        for i, r in enumerate(J):
            lo, hi = r[f"{m}_ci"]
            ax.bar(i, r[m], color=SETUP_COLOR[r["setup"]], width=0.62)
            if lo == lo:
                ax.errorbar(i, r[m], yerr=[[r[m] - lo], [hi - r[m]]], color=INK, capsize=4, lw=1.2)
            ax.text(i, 5.12, (f"{r['fact_recall'] * 100:.0f}%" if m == "fact_score" else f"{r[m]:.2f}"), ha="center", fontsize=9, color=INK)
        ax.set_title(label); ax.set_ylim(0, 5.5); ax.set_xticks(range(len(J)))
        ax.set_xticklabels([SETUP_LABEL[r["setup"]].replace(" (", "\n(").replace(", ", ",\n") for r in J], fontsize=8)
        ax.grid(axis="x", visible=False)
    axes[0].set_ylabel("mean score (1-5), 95% bootstrap interval")
    save(fig, "fig_rag_judge.png", "Answer quality by set-up (LLM judge)", "Each query is scored blind to the set-up")

# ---------- 4. latency ----------
if R and R.get("generation"):
    G = R["generation"]; lr = R.get("latency_retrieval") or {}
    ret = (lr.get("embed_median_ms") or 0) + (lr.get("query_median_ms") or 0)
    fig, ax = plt.subplots(figsize=(8.4, 3.6))
    y = np.arange(len(G))
    r_ms = [0 if g["setup"] == "zero_shot" else ret for g in G]
    g_ms = [g["gen_median_ms"] for g in G]
    ax.barh(y, r_ms, color=GREEN, height=0.55, label="Retrieval (embed + vector search)")
    ax.barh(y, g_ms, left=r_ms, color=OCEAN, height=0.55, label="LLM generation")
    for i in range(len(G)):
        ax.text(r_ms[i] + g_ms[i] + 60, i, f"{(r_ms[i] + g_ms[i]) / 1000:.1f} s", va="center", fontsize=9, color=INK)
    ax.set_yticks(y); ax.set_yticklabels([SETUP_LABEL[g["setup"]] for g in G]); ax.invert_yaxis()
    ax.set_xlabel("median milliseconds per reply"); ax.grid(axis="y", visible=False)
    ax.legend(loc="lower center", bbox_to_anchor=(0.5, 1.0), ncol=2, frameon=False, fontsize=9)
    save(fig, "fig_rag_latency.png", "Where the time goes", "median over all queries")

# ---------- 5. corpus ----------
if C:
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.4))
    st = C["by_source_type"]; names = list(st)[::-1]; vals = [st[n] for n in names]
    axes[0].barh(names, vals, color=OCEAN, height=0.6)
    for i, v in enumerate(vals):
        axes[0].text(v + max(vals) * 0.01, i, str(v), va="center", fontsize=9, color=INK)
    axes[0].set_title("Chunks by source type"); axes[0].grid(axis="y", visible=False)
    tv = C["trust_values"]; keys = list(tv); vv = [tv[k] for k in keys]
    axes[1].bar([("?" if k == "None" else k) for k in keys], vv, color=GREEN, width=0.6)
    for i, v in enumerate(vv):
        axes[1].text(i, v + max(vv) * 0.01, str(v), ha="center", fontsize=9, color=INK)
    axes[1].set_title("Chunks by trust score"); axes[1].set_xlabel("trust score"); axes[1].grid(axis="x", visible=False)
    save(fig, "fig_rag_corpus.png", f"Knowledge base: {C['total_chunks']} chunks, mean {C['words_mean']:.0f} words",
         f"{C['documents_or_files']} source documents; test set {C['queries']['total']} queries")

print("done")
