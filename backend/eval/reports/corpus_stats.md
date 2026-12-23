# Knowledge base and test-set statistics

- Chunks in the index files: **668** from **124** source documents/files
- Chunk length (words): mean 257.1, median 300.0, min 54, max 300

### By origin

| origin | chunks | share |
|---|---|---|
| paper chunks | 487 | 73% |
| custom strategies | 181 | 27% |

### By source type

| source type | chunks | share |
|---|---|---|
| curated_strategy | 162 | 24% |
| expert_consensus_statement | 83 | 12% |
| dissertation | 76 | 11% |
| clinical_guideline | 70 | 10% |
| unknown | 59 | 9% |
| network_meta_analysis | 48 | 7% |
| narrative_review | 44 | 7% |
| meta_analysis | 37 | 6% |
| systematic_review_meta_analysis | 35 | 5% |
| guideline_synthesis | 31 | 5% |
| applied_practitioner_commentary | 13 | 2% |
| psychology_lens | 5 | 1% |
| motivation | 5 | 1% |

### By category

| category | chunks | share |
|---|---|---|
| behavioral_strategy | 110 | 16% |
| exercise | 85 | 13% |
| college_student_consensus | 83 | 12% |
| emotion_regulation | 81 | 12% |
| executive_function_interventions | 76 | 11% |
| diagnosis_treatment_guideline | 70 | 10% |
| unclassified | 50 | 7% |
| habit_formation | 35 | 5% |
| diagnostic_practice_synthesis | 31 | 5% |
| behavioral_therapy | 18 | 3% |
| misinformation_correction_school_practice | 13 | 2% |
| coping_strategy | 6 | 1% |
| psychology_lens | 5 | 1% |
| motivation | 5 | 1% |

### By trust band

| trust band | chunks | share |
|---|---|---|
| high (>=0.7) | 433 | 65% |
| medium (0.4-0.7) | 219 | 33% |
| low (<0.4) | 16 | 2% |

### Test queries

- 52 queries, mean length 9.2 words; types: {'wellbeing': 38, 'subject': 9, 'offtopic': 5}
- by category: {'AttentionSupervisorySystem': 6, 'EmotionRegulation': 5, 'MonitoringResponsibilities': 5, 'VerificationOfConduct': 3, 'OrganizationOfTasks': 5, 'InhibitoryControl': 5, 'DecisionMaking': 4, 'RejectionSensitiveDysphoria': 5, 'General': 9, 'OffTopic': 5}

Note: counts come from the chunk files on disk. If you added or removed vectors in Pinecone by hand, the index can differ slightly.