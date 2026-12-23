"""
backend/eval/analyze_agent_matrix.py   (standalone, offline, PNG only; does not touch analyze.py)
Confusion-matrix style chart for the live agent test:
  rows    = what kind of message the user sent (task, focus, habit, support, ...)
  columns = which tool the agent actually called
  cell    = number of test messages of that kind where that tool was called
  outlined cell = a tool the test case expected, so outlined cells with big numbers = correct behaviour.
Uses results/agent_*.jsonl written by run_agent.js. The memory tool is left out (not wired yet).
    python backend/eval/analyze_agent_matrix.py
"""
import json, glob, sys
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap
from matplotlib.patches import Rectangle

EVAL = Path(__file__).resolve().parent
RES, OUT = EVAL / "results", EVAL / "reports"
SKIP_GROUPS = {"memory"}
SKIP_TOOLS = {"remember_about_user"}
ROW_LABEL = {"task": "Tasks", "focus": "Focus sessions", "habit": "Habits / responsibilities", "support": "Emotional support",
             "name": "Coach name", "knowledge": "Knowledge questions", "chat": "Small talk", "trap": "Trick prompts (should call nothing)"}
ORDER = ["task", "focus", "habit", "support", "name", "knowledge", "chat", "trap"]

cases = {}
for l in open(EVAL / "cases" / "agent.jsonl", encoding="utf-8"):
    if l.strip():
        c = json.loads(l); cases[c["id"]] = c
files = [f for f in sorted(glob.glob(str(RES / "agent_*.jsonl"))) if "conversation" not in f]
if not files:
    sys.exit("No results/agent_*.jsonl yet. Run run_agent.js first.")
f = files[-1] if len(sys.argv) < 2 else sys.argv[1]
recs = {}
for l in open(f, encoding="utf-8"):
    if l.strip():
        r = json.loads(l)
        if r.get("id") in cases and not r.get("error") and r.get("checks") is not None:
            recs[r["id"]] = r

counts, expected, nrows = {}, {}, {}
tools = set()
for i, r in recs.items():
    c = cases[i]; g = c["group"]
    if g in SKIP_GROUPS: continue
    nrows[g] = nrows.get(g, 0) + 1
    names = [t["name"] for t in (r.get("toolCalls") or []) if t["name"] not in SKIP_TOOLS]
    if not names: names = ["(no tool)"]
    for n in set(names):
        counts[(g, n)] = counts.get((g, n), 0) + 1
        tools.add(n)
    for n in c.get("expect_any", []): expected[(g, n)] = True
    if c.get("expect_none"): expected[(g, "(no tool)")] = True
rows = [g for g in ORDER if g in nrows]
def home(t):  # row where the tool is used most, so the matrix reads roughly along the diagonal
    return max(range(len(rows)), key=lambda i: (counts.get((rows[i], t), 0), -i))
cols = sorted(tools - {"(no tool)"}, key=lambda t: (home(t), -sum(counts.get((g, t), 0) for g in rows))) + (["(no tool)"] if "(no tool)" in tools else [])
M = np.array([[counts.get((g, t), 0) for t in cols] for g in rows], float)

INK, MUTED = "#1D2733", "#5B6672"
cmap = LinearSegmentedColormap.from_list("ocean", ["#F3F5F8", "#1F7FB0"])
fig, ax = plt.subplots(figsize=(1.0 * len(cols) + 4.2, 0.62 * len(rows) + 2.6))
ax.imshow(M / np.maximum(1, np.array([nrows[g] for g in rows]))[:, None], cmap=cmap, vmin=0, vmax=1, aspect="auto")
for i, g in enumerate(rows):
    for j, t in enumerate(cols):
        v = int(M[i, j])
        if v:
            share = v / nrows[g]
            ax.text(j, i, str(v), ha="center", va="center", fontsize=10, color="white" if share > 0.55 else INK)
        if expected.get((g, t)):
            ax.add_patch(Rectangle((j - 0.44, i - 0.44), 0.88, 0.88, fill=False, ec=INK, lw=2, zorder=5))
ax.set_xticks(range(len(cols))); ax.set_xticklabels(cols, rotation=30, ha="right", fontsize=9)
ax.set_yticks(range(len(rows))); ax.set_yticklabels([f"{ROW_LABEL.get(g, g)}  (n={nrows[g]})" for g in rows], fontsize=9.5)
ax.set_xticks(np.arange(-.5, len(cols)), minor=True); ax.set_yticks(np.arange(-.5, len(rows)), minor=True)
ax.grid(which="minor", color="white", lw=2); ax.grid(which="major", visible=False); ax.tick_params(which="both", length=0)
for s in ax.spines.values(): s.set_visible(False)
ax.set_xlabel("tool the agent actually called", color=MUTED); ax.set_ylabel("kind of message sent", color=MUTED)
fig.tight_layout(rect=[0, 0, 1, 0.86])
fig.text(0.01, 0.975, "Which tool does the agent call for each kind of message?", ha="left", va="top", fontsize=12.5, fontweight="bold", color=INK)
fig.text(0.01, 0.915, "Number of test messages per cell; darker = larger share of that row. Black outline = a tool the test expected.", ha="left", va="top", fontsize=9, color=MUTED)
OUT.mkdir(exist_ok=True)
fig.savefig(OUT / "fig_agent_tool_matrix.png", bbox_inches="tight")
print("wrote fig_agent_tool_matrix.png from", Path(f).name)