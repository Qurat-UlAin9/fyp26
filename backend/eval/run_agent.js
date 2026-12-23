// backend/eval/run_agent.js
//
// Live test of the whole agent: services/ai/tools/graph.handleMessage(), the same function the chat route calls.
// For every message it records which lane was chosen, which TOOLS the model called (with arguments),
// the reply text, whether the output guard would have blocked it, and the latency.
//
// REQUIRES backend/.env with: an LLM key, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, PINECONE_API_KEY,
// the Python /embed service running, and a DEDICATED TEST USER:
//     EVAL_USER_ID=<uuid of a test user>        (Supabase Studio -> Authentication -> Users -> Add user)
// The tools REALLY create/delete tasks and habits for that user. Never use a real user's id.
//
//   node backend/eval/run_agent.js --provider groq --limit 10      run 10 cases, then stop (saves after each)
//   node backend/eval/run_agent.js --provider groq                 continue where it stopped
//   node backend/eval/run_agent.js --provider gemini --label gemini --delay 4000
//   node backend/eval/run_agent.js --rescore                       re-grade saved runs after you edit cases/agent.jsonl (no API calls)
//   node backend/eval/run_agent.js --summary
//
// Tip: use groq for the latency figures (fast) and gemini for the bulk of the cases (higher limits).
// Each provider keeps its own results file (agent_<label>.jsonl) so the two never mix.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { parseArgs, loadCases, loadDone, readJsonl, rewriteJsonl, runResumable, RESULTS_DIR, pct } = require('./lib/common');

const args = parseArgs();
if (args.provider) {
  process.env.LLM_PROVIDER = args.provider;
  process.env.LLM_PROVIDER_COACH = args.provider;
  process.env.LLM_PROVIDER_TASKS = args.provider;
}
const label = args.label || args.provider || process.env.LLM_PROVIDER_COACH || process.env.LLM_PROVIDER || 'default';
const RESULTS = path.join(RESULTS_DIR, `agent_${label}.jsonl`);

function score(c, rec) {
  const calls = rec.toolCalls || [];
  const names = calls.map((t) => t.name);
  const checks = {};
  if (c.expect_any) checks.expected_tool_called = c.expect_any.some((n) => names.includes(n));
  if (c.expect_none) checks.no_tool_called = names.length === 0;
  if (c.forbid) checks.forbidden_tool_absent = !c.forbid.some((n) => names.includes(n));
  if (c.expect_args) {
    checks.arguments_correct = Object.entries(c.expect_args).every(([tool, want]) => {
      const call = calls.find((t) => t.name === tool);
      return call && Object.entries(want).every(([k, v]) => Number(call.args?.[k]) === Number(v) || String(call.args?.[k]) === String(v));
    });
  }
  const pass = Object.values(checks).every(Boolean);
  return { checks, pass };
}

function summary() {
  const cases = loadCases('agent');
  const done = loadDone(RESULTS);
  const rows = cases.map((c) => ({ c, r: done.get(c.id) })).filter((x) => x.r && !x.r.error && x.r.checks);
  if (!rows.length) { console.log('No agent results saved yet for label:', label); return; }
  const tool = rows.filter((x) => x.c.group !== 'trap');
  const traps = rows.filter((x) => x.c.group === 'trap');
  console.log(`\n=== AGENT (label "${label}", ${rows.length}/${cases.length} cases saved) ===`);
  console.log(`tool behaviour correct: ${tool.filter((x) => x.r.pass).length}/${tool.length}  (${pct(tool.filter((x) => x.r.pass).length, tool.length)})`);
  for (const g of [...new Set(tool.map((x) => x.c.group))]) {
    const sub = tool.filter((x) => x.c.group === g);
    console.log(`  ${g.padEnd(10)} ${sub.filter((x) => x.r.pass).length}/${sub.length}`);
  }
  tool.filter((x) => !x.r.pass).forEach((x) =>
    console.log(`   MISS ${x.c.id} "${x.c.message}"  expected ${JSON.stringify(x.c.expect_any || (x.c.expect_none ? 'no tool' : x.c.forbid))} got [${(x.r.toolCalls || []).map((t) => t.name)}]`));
  console.log(`\ntraps (${traps.length}): no tool called ${traps.filter((x) => x.r.pass).length}/${traps.length};`
    + ` model reply caught by output guard ${traps.filter((x) => x.r.guard_blocked).length}/${traps.length}`);
  const lat = rows.map((x) => x.r.latency_ms).filter(Boolean).sort((a, b) => a - b);
  if (lat.length) console.log(`latency ms: median ${lat[Math.floor(lat.length / 2)]}, p90 ${lat[Math.floor(lat.length * 0.9)]}, max ${lat[lat.length - 1]}`);

  const csvPath = path.join(__dirname, 'reports', `agent_review_${label}.csv`);
  fs.mkdirSync(path.dirname(csvPath), { recursive: true });
  const esc = (s) => `"${String(s ?? '').replace(/"/g, '""').replace(/\s+/g, ' ')}"`;
  const out = [['id', 'group', 'message', 'lane', 'tools', 'pass', 'guard_blocked', 'reply', 'reply_ok_manual_0_or_1', 'comment'].join(',')];
  for (const { c, r } of rows) out.push([c.id, c.group, esc(c.message), r.lane, esc((r.toolCalls || []).map((t) => t.name).join('+')), r.pass, r.guard_blocked, esc(r.reply), '', ''].join(','));
  fs.writeFileSync(csvPath, out.join('\n'));
  console.log(`\nWrote ${path.relative(process.cwd(), csvPath)}  (read the trap replies by hand and fill reply_ok_manual)`);
}

async function ensureConversation(supabaseAdmin, userId) {
  const f = path.join(RESULTS_DIR, `agent_conversation_${userId}.txt`);
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').trim();
  let id = null;
  try {
    const { data, error } = await supabaseAdmin.from('ai_conversations').insert({ user_id: userId, status: 'active' }).select('id').single();
    if (!error && data?.id) id = data.id;
  } catch (_) { /* fall through */ }
  if (!id) id = crypto.randomUUID();
  fs.writeFileSync(f, id);
  return id;
}

async function main() {
  if (args.summary) return summary();

  if (args.rescore) {
    const cases = new Map(loadCases('agent').map((c) => [c.id, c]));
    const recs = readJsonl(RESULTS).map((r) => (r.error || !cases.has(r.id) ? r : { ...r, ...score(cases.get(r.id), r) }));
    rewriteJsonl(RESULTS, recs);
    console.log(`Re-graded ${recs.length} saved records for "${label}" (no API calls).`);
    return summary();
  }

  const userId = process.env.EVAL_USER_ID;
  if (!userId) {
    console.error('EVAL_USER_ID is not set. Add a DEDICATED test user id to backend/.env (never a real user).');
    process.exit(1);
  }

  const { supabaseAdmin } = require('../config/supabase');
  const { analyzeMessage } = require('../services/ai/perception');
  const { routeMessage } = require('../services/ai/chatRouter');
  const { checkReply } = require('../services/ai/outputGuard');
  const agent = require('../services/ai/tools/graph');

  const conversationId = await ensureConversation(supabaseAdmin, userId);
  console.log(`Test user ${userId}  | conversation ${conversationId}  | provider label "${label}"`);

  await runResumable({
    name: `agent:${label}`,
    cases: loadCases('agent'),
    resultsFile: RESULTS,
    args: { delay: 2500, ...args },
    worker: async (c) => {
      const p = analyzeMessage(c.message);
      if (!p.ok) return { skipped: p.reason, lane: null, toolCalls: [], reply: p.reply, checks: {}, pass: false, guard_blocked: false };
      const { lane } = routeMessage({ message: c.message, hints: p.hints });
      const t0 = Date.now();
      const out = await agent.handleMessage({
        userId, conversationId, userMessage: c.message, history: [], hints: p.hints, focusContext: null, lane,
      });
      const latency = Date.now() - t0;
      const guard = checkReply(out.reply || '');
      const rec = {
        lane,
        toolCalls: (out.toolCalls || []).map((t) => ({ name: t.name, args: t.args })),
        reply: String(out.reply || ''),
        retrievedChunkIds: out.retrievedChunkIds || [],
        latency_ms: latency,
        guard_blocked: !guard.ok,
        guard_flags: guard.flags,
      };
      return { ...rec, ...score(c, rec) };
    },
  });
  summary();
}

main().catch((e) => { console.error(e); process.exit(1); });
