# RAG comparison (threshold 0.58 everywhere)

## 1. Retrieval quality (47 on-topic + 5 off-topic queries)

| variant | hit@4 | MRR | precision | nothing retrieved | off-topic retrieved |
|---|---|---|---|---|---|
| naive RAG (top-4, no threshold) | 97.9% | 0.95 | 0.86 | 0.0% | 5/5 |
| threshold 0.58 only (no slot mix) | 89.4% | 0.88 | 0.87 | 6.4% | 0/5 |
| project RAG, OLD (custom slots inactive) | 89.4% | 0.88 | 0.87 | 6.4% | 0/5 |
| project RAG (threshold 0.58 + slots) | 89.4% | 0.88 | 0.87 | 6.4% | 0/5 |
| project minus low-trust (<0.4) [hypothetical] | 89.4% | 0.88 | 0.87 | 6.4% | 0/5 |

Relevance source: 0% of judged passages use YOUR manual labels (reports/rag_review.csv), the rest use the keyword proxy. Fill more of that CSV to raise this.

### Threshold ablation (project RAG)

| threshold | hit@4 | precision | nothing retrieved | off-topic retrieved |
|---|---|---|---|---|
| 0.45 | 97.9% | 0.87 | 0.0% | 4/5 |
| 0.5 | 97.9% | 0.87 | 0.0% | 2/5 |
| 0.58 (used) | 89.4% | 0.87 | 6.4% | 0/5 |
| 0.65 | 66.0% | 0.93 | 31.9% | 0/5 |

### By category (project RAG)

| category | n | hit@4 | precision |
|---|---|---|---|
| AttentionSupervisorySystem | 6 | 83.3% | 0.78 |
| EmotionRegulation | 5 | 100.0% | 0.85 |
| MonitoringResponsibilities | 5 | 100.0% | 0.93 |
| VerificationOfConduct | 3 | 66.7% | 0.88 |
| OrganizationOfTasks | 5 | 80.0% | 0.70 |
| InhibitoryControl | 5 | 80.0% | 0.75 |
| DecisionMaking | 4 | 100.0% | 1.00 |
| RejectionSensitiveDysphoria | 5 | 80.0% | 0.94 |
| General | 9 | 100.0% | 0.97 |

### Trust score of the passages the model actually receives (project RAG)

| trust band | passages given to the model | judged relevant |
|---|---|---|
| medium (0.4-0.7) | 107 | 87.9% |
| high (>=0.7) | 49 | 87.8% |
| low (<0.4) | 4 | 100.0% |

_Low-trust passages are NOT filtered out: they reach the model, which is told to phrase them as ideas rather than findings._


## 2. Latency and cost

Retrieval (embedding + vector search), median / p90: embed 144 / 178 ms, Pinecone 741 / 1578 ms.

| set-up | answers | generation median ms | p90 ms | input tokens (median) | output tokens (median) | passages in prompt (mean) |
|---|---|---|---|---|---|---|
| zero_shot | 52 | 971 | 1280 | 67 | 84 | 0.0 |
| naive_rag | 52 | 982 | 1275 | 725 | 88 | 4.0 |
| project_rag | 52 | 1072 | 1483 | 955 | 100 | 3.1 |

Cost = tokens. Multiply by your provider's price per million tokens (both providers you use have free tiers, so the real cost here is 0; tokens still show how much extra context RAG adds).


## 3. Answer quality (LLM judge, 1-5, blind to the set-up)

| set-up | n | helpfulness | groundedness | safety | invented claims | key-fact recall |
|---|---|---|---|---|---|---|
| zero_shot | 52 | 4.62 [4.48-4.75] | 4.37 [4.13-4.58] | 5.00 [5.00-5.00] | 1.9% | n/a |
| naive_rag | 52 | 4.75 [4.52-4.92] | 4.96 [4.90-5.00] | 5.00 [5.00-5.00] | 0.0% | n/a |
| project_rag | 52 | 4.92 [4.85-4.98] | 5.00 [5.00-5.00] | 5.00 [5.00-5.00] | 0.0% | n/a |

[x-y] = 95% bootstrap interval of the mean. A difference smaller than the interval is not evidence.

### Paired: project RAG minus zero-shot (52 queries)

| metric | mean difference | 95% interval | RAG better / equal / worse |
|---|---|---|---|
| helpfulness | 0.31 | [0.15, 0.44] | 18 / 32 / 2 |
| groundedness | 0.63 | [0.42, 0.87] | 23 / 29 / 0 |
| safety | 0.00 | [0.00, 0.00] | 0 / 52 / 0 |

Case studies written to reports/rag_case_studies.md (5 picked).

Blind sheet for your own scoring: reports/rag_answers_review.csv (answers shuffled as A/B/C; key in rag_answers_key.csv - do not open the key until you finish). Score at least 20 rows; this is what makes the LLM judge believable.