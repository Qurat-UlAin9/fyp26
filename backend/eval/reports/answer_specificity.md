# Answer specificity

## A. Text measures (no model used)

| measure | zero_shot | project_rag |
|---|---|---|
| words per answer | 71.6 [68.0-75.2] | 88.4 [84.0-92.8] |
| numbers + units per 100 words | 0.3 [0.1-0.5] | 0.2 [0.1-0.4] |
| step/sequence words per 100 words | 0.8 [0.5-1.1] | 0.5 [0.3-0.8] |
| generic phrases per 100 words (lower = more specific) | 0.1 [0.0-0.2] | 0.3 [0.2-0.4] |
| share of long words found in library passages | 0.202 [0.164-0.243] | 0.432 [0.395-0.467] |

### Paired: project RAG minus zero-shot (same question)

| measure | mean difference | 95% interval | RAG higher / equal / lower |
|---|---|---|---|
| words per answer | 16.750 | [11.442, 22.096] | 39 / 1 / 12 |
| numbers + units per 100 words | -0.060 | [-0.232, 0.123] | 7 / 37 / 8 |
| step/sequence words per 100 words | -0.277 | [-0.660, 0.092] | 12 / 24 / 16 |
| generic phrases per 100 words (lower = more specific) | 0.162 | [-0.001, 0.315] | 13 / 34 / 5 |
| share of long words found in library passages | 0.231 | [0.185, 0.279] | 39 / 0 / 5 |

_These counts are rough proxies: a long answer can score higher just by being long (see the words row), and "overlap" only says the answer uses vocabulary from the library, not that it is correct._

## B. LLM judge

Not run yet. Add `--judge --provider groq --delay 6000` to score specificity 1-5 with a model.