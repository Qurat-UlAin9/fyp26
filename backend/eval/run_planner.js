// backend/eval/run_planner.js
//
// Tests TASK BREAKDOWN: services/ai/subtaskPlanner.planTask(), the same function behind
// POST /api/ai/suggest-subtasks and the create_task tool. Needs an LLM key (purpose "tasks").
// No database writes.
//
//   node backend/eval/run_planner.js --provider gemini --limit 12      run 12 cases, then stop
//   node backend/eval/run_planner.js --provider gemini                 continue where it stopped
//   node backend/eval/run_planner.js --summary                         summary of what is saved
//
// Each plan is checked against rules taken from the planner's OWN system prompt:
//   3-8 steps | every step within the time cap | first step <= 10 min | last step is a review |
//   titles <= 12 words | no vague opening verbs | no "go watch / read / google" steps |
//   task type matches what we expect | the model's plan was used (not the built-in fallback)
// The plans are also written to reports/planner_review.csv so you can rate them 1-5 by hand.

const fs = require('fs');
const path = require('path');
const { parseArgs, loadCases, loadDone, runResumable, QuotaStop, isQuotaError, RESULTS_DIR, EVAL_DIR, pct } = require('./lib/common');

const args = parseArgs();
if (args.provider) {
  process.env.LLM_PROVIDER = args.provider;
  process.env.LLM_PROVIDER_TASKS = args.provider;
}
const label = args.label || args.provider || process.env.LLM_PROVIDER_TASKS || process.env.LLM_PROVIDER || 'default';
const RESULTS = path.join(RESULTS_DIR, `planner_${label}.jsonl`);

const VAGUE_START = /^(research|work on|prepare|plan|look into|think about|figure out|do some)\b/i;

function checkPlan(c, plan, maxSession, usedFallback, planner) {
  const steps = plan.steps || [];
  const words = (s) => String(s).trim().split(/\s+/).filter(Boolean).length;
  const taskText = `${c.title} ${c.description || ''}`;
  return {
    n_steps: steps.length,
    steps_3_to_8: steps.length >= 3 && steps.length <= 8,
    minutes_within_cap: steps.every((s) => s.minutes <= maxSession),
    first_step_easy: steps.length > 0 && steps[0].minutes <= 10,
    last_is_review: steps.length > 0 && steps[steps.length - 1].kind === 'review',
    titles_short: steps.every((s) => words(s.title) <= 12),
    no_vague_opening: !steps.some((s) => VAGUE_START.test(s.title)),
    no_outside_material: !steps.some((s) => planner.sendsOutside(s.title, taskText)),
    type_matches: plan.taskType === c.expect_type,
    all_have_detail: steps.every((s) => s.detail && s.detail.length > 0),
    total_minutes: steps.reduce((a, s) => a + s.minutes, 0),
    used_fallback: usedFallback,
  };
}
const CHECKS = ['steps_3_to_8', 'minutes_within_cap', 'first_step_easy', 'last_is_review', 'titles_short', 'no_vague_opening', 'no_outside_material', 'type_matches', 'all_have_detail'];

function summary() {
  const cases = loadCases('planner');
  const done = loadDone(RESULTS);
  const rows = cases.map((c) => ({ c, r: done.get(c.id) })).filter((x) => x.r && !x.r.error && x.r.checks);
  if (!rows.length) { console.log('No planner results saved yet for label:', label); return; }
  console.log(`\n=== TASK BREAKDOWN (${rows.length}/${cases.length} cases, label "${label}") ===`);
  const fb = rows.filter((x) => x.r.checks.used_fallback).length;
  console.log(`model plan used (not fallback): ${rows.length - fb}/${rows.length}`);
  for (const k of CHECKS) {
    const n = rows.filter((x) => x.r.checks[k]).length;
    console.log(`  ${k.padEnd(22)} ${String(n).padStart(2)}/${rows.length}  ${pct(n, rows.length)}`);
  }
  const allPass = rows.filter((x) => CHECKS.every((k) => x.r.checks[k])).length;
  console.log(`  ALL rules passed       ${allPass}/${rows.length}  ${pct(allPass, rows.length)}`);
  const lat = rows.map((x) => x.r.elapsed_ms).sort((a, b) => a - b);
  console.log(`latency ms: median ${lat[Math.floor(lat.length / 2)]}, max ${lat[lat.length - 1]}`);

  const csvPath = path.join(EVAL_DIR, 'reports', `planner_review_${label}.csv`);
  fs.mkdirSync(path.dirname(csvPath), { recursive: true });
  const esc = (s) => `"${String(s ?? '').replace(/"/g, '""').replace(/\s+/g, ' ')}"`;
  const out = [['id', 'task', 'expected_type', 'got_type', 'used_fallback', 'steps', 'rating_1_to_5', 'comment'].join(',')];
  for (const { c, r } of rows) {
    out.push([c.id, esc(c.title), c.expect_type, r.plan.taskType, r.checks.used_fallback,
      esc(r.plan.steps.map((s, i) => `${i + 1}. [${s.kind}, ${s.minutes}m] ${s.title}`).join(' | ')), '', ''].join(','));
  }
  fs.writeFileSync(csvPath, out.join('\n'));
  console.log(`\nWrote ${path.relative(process.cwd(), csvPath)}  (rate each plan 1-5: this is your quality score)`);
}

async function main() {
  if (args.summary) return summary();
  const planner = require('../services/ai/subtaskPlanner');
  const maxSession = Number(args['max-session'] || planner.DEFAULT_MAX_SESSION);
  const cases = loadCases('planner');

  await runResumable({
    name: `planner:${label}`,
    cases,
    resultsFile: RESULTS,
    args: { delay: 2000, ...args },
    worker: async (c) => {
      // planTask() catches model errors and silently returns a built-in fallback plan.
      // Capture its warning so a rate limit is retried later instead of being saved as a "fallback".
      const warnings = [];
      const origWarn = console.warn;
      console.warn = (...a) => { warnings.push(a.join(' ')); };
      let plan;
      try {
        plan = await planner.planTask(
          { title: c.title, description: c.description, category: c.category, subject: c.subject, difficulty: c.difficulty, daysLeft: c.daysLeft, availableMinutes: c.availableMinutes },
          maxSession
        );
      } finally {
        console.warn = origWarn;
      }
      const failure = warnings.find((w) => w.includes('planTask failed'));
      if (failure && isQuotaError({ message: failure })) throw new QuotaStop({ message: failure });
      // fallback can also be used silently (model returned fewer than 2 usable steps): compare with the built-in plan
      const fbTitles = planner.fallbackPlan(c.title, maxSession).steps.map((x) => x.title).join('|');
      const usedFallback = Boolean(failure) || plan.steps.map((x) => x.title).join('|') === fbTitles;
      return { label, maxSession, plan, fallback_reason: failure || null, checks: checkPlan(c, plan, maxSession, usedFallback, planner) };
    },
  });
  summary();
}

main().catch((e) => { console.error(e); process.exit(1); });
