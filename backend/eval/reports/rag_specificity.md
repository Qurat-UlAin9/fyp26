# Retrieval gate: sensitivity and specificity (47 on-topic, 5 off-topic questions; sets: main)

At the threshold you use (0.58): **specificity 100%** (5/5 off-topic questions correctly got nothing, 95% interval 57%-100%) and **sensitivity 94%** (44/47 on-topic questions got passages, interval 83%-98%). AUC from the best-passage score: 0.996.

| threshold | sensitivity | specificity | precision | balanced accuracy | TP | FN | FP | TN |
|---|---|---|---|---|---|---|---|---|
| 0.4 | 100% [92%-100%] | 20% [4%-62%] | 92% | 60% | 47 | 0 | 4 | 1 |
| 0.45 | 100% [92%-100%] | 20% [4%-62%] | 92% | 60% | 47 | 0 | 4 | 1 |
| 0.5 | 100% [92%-100%] | 60% [23%-88%] | 96% | 80% | 47 | 0 | 2 | 3 |
| 0.55 | 98% [89%-100%] | 80% [38%-96%] | 98% | 89% | 46 | 1 | 1 | 4 |
| 0.58 (used) | 94% [83%-98%] | 100% [57%-100%] | 100% | 97% | 44 | 3 | 0 | 5 |
| 0.6 | 94% [83%-98%] | 100% [57%-100%] | 100% | 97% | 44 | 3 | 0 | 5 |
| 0.65 | 68% [54%-80%] | 100% [57%-100%] | 100% | 84% | 32 | 15 | 0 | 5 |
| 0.7 | 32% [20%-46%] | 100% [57%-100%] | 100% | 66% | 15 | 32 | 0 | 5 |
| 0.72 | 23% [14%-37%] | 100% [57%-100%] | 100% | 62% | 11 | 36 | 0 | 5 |
| 0.75 | 13% [6%-25%] | 100% [57%-100%] | 100% | 56% | 6 | 41 | 0 | 5 |

Best-passage score, on-topic: min 0.55, median 0.68, max 0.83.  Off-topic: min 0.37, median 0.48, max 0.56.

### Off-topic questions and their best score

| question | best score | retrieved at 0.58? |
|---|---|---|
| write me a python function to sort a list | 0.556 | no |
| explain how transformers work in machine learning | 0.508 | no |
| who won the football world cup in 2018 | 0.480 | no |
| how do I cook chicken biryani | 0.454 | no |
| what is the capital of France | 0.374 | no |

### On-topic questions with the lowest best score (closest to being missed)

| question | best score |
|---|---|
| I can't resist checking social media when I should be working | 0.547 |
| a small criticism from my boss ruined my whole week | 0.567 |
| I never double check my work and make careless mistakes | 0.577 |
| my room and desk are always a mess and I can't find anything | 0.601 |
| I keep getting distracted by my phone while working | 0.602 |

> **Read the intervals.** With 5 off-topic questions, "100% specificity" can only be claimed to be at least 57% with 95% confidence. Add 20-30 more off-topic questions, including near-topic ones (other conditions, general medicine, general psychology), to make this number solid.