//# combines Pinecone results + Postgres full-text fallback
/**
 * Things to know for your defense
Privacy: promoted examples contain real user text. Mention anonymization or user consent in your report, or only promote after removing names.
Evaluation: you can compare 👍 rate before and after, split by prompt_version_id, using the SQL I gave earlier.
Contamination guard: the exemplar block tells the model to copy tone only, and exemplars live in their own namespace. knowledgeTool.js queries the default namespace, so it can never retrieve them. That also means Phase 4 (RAG self-expansion) is mostly covered by this design.
 */