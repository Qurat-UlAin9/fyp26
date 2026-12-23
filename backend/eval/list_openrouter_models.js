// backend/eval/list_openrouter_models.js
//
// Finds models you can use as the judge, straight from OpenRouter's live list.
//
//   node backend/eval/list_openrouter_models.js                    free models only
//   node backend/eval/list_openrouter_models.js --cheap            the 25 cheapest PAID models (with price)
//   node backend/eval/list_openrouter_models.js --search qwen      only ids/names containing "qwen" (free + paid)
//   node backend/eval/list_openrouter_models.js --test <model-id>  sends one tiny request with your key to check it works
//
// Models are sorted with the biggest context window first. Prices are USD per 1 million tokens.

const path = require('path');
try { require('dotenv').config({ path: path.join(__dirname, '..', '.env') }); } catch (_) {}

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const val = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };

const perM = (x) => (Number(x) * 1e6);
const fmt = (x) => (Number.isFinite(x) ? (x === 0 ? 'free' : `$${x.toFixed(x < 0.1 ? 3 : 2)}`) : '?');

async function test(id) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return console.error('OPENROUTER_API_KEY is not set in backend/.env');
  const t0 = Date.now();
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: id, max_tokens: 400, temperature: 0, messages: [{ role: 'user', content: 'Reply with only this JSON: {"ok": true}' }] }),
  });
  const body = await res.text();
  console.log(`HTTP ${res.status}  (${Date.now() - t0} ms)`);
  try {
    const d = JSON.parse(body);
    if (d.error) return console.log('ERROR:', JSON.stringify(d.error).slice(0, 400));
    console.log('Reply:', JSON.stringify(d.choices?.[0]?.message?.content ?? '').slice(0, 300));
    console.log('Tokens:', d.usage);
    console.log(res.ok ? '\nThis model works with your key. Put its id in OPENROUTER_MODEL.' : '');
  } catch { console.log(body.slice(0, 400)); }
}

async function main() {
  if (val('test')) return test(val('test'));
  const res = await fetch('https://openrouter.ai/api/v1/models');
  if (!res.ok) throw new Error(`Could not read the model list: HTTP ${res.status}`);
  const all = (await res.json()).data || [];
  const rows = all.map((m) => ({
    id: m.id, name: m.name, ctx: m.context_length || 0,
    pin: perM(m.pricing?.prompt), pout: perM(m.pricing?.completion),
    thinking: /r1|reason|think/i.test(`${m.id} ${m.name}`) || (m.supported_parameters || []).includes('include_reasoning'),
    batch: /batch/i.test(`${m.id} ${m.name}`),
  })).filter((r) => !r.batch);

  const q = (val('search') || '').toLowerCase();
  let list = rows.filter((r) => !q || `${r.id} ${r.name}`.toLowerCase().includes(q));
  let title;
  if (flag('cheap')) {
    list = list.filter((r) => r.pin > 0 && r.ctx >= 8000).sort((a, b) => (a.pin + a.pout) - (b.pin + b.pout)).slice(0, 25);
    title = '25 cheapest paid models';
  } else if (!q) {
    list = list.filter((r) => r.pin === 0 && r.pout === 0).sort((a, b) => b.ctx - a.ctx);
    title = 'FREE models';
  } else {
    list = list.sort((a, b) => b.ctx - a.ctx).slice(0, 40);
    title = `models matching "${q}"`;
  }
  console.log(`\n${title}: ${list.length}  (of ${all.length} on OpenRouter)\n`);
  if (!list.length) console.log('Nothing found. Try --cheap to see inexpensive paid models.');
  for (const r of list) {
    console.log(`${r.id}\n    ${r.name} | context ${Math.round(r.ctx / 1000)}k | in ${fmt(r.pin)} out ${fmt(r.pout)} per 1M tokens${r.thinking ? ' | thinking model' : ''}`);
  }
  console.log('\nNext: node backend/eval/list_openrouter_models.js --test <model-id>   (checks it works with your key)');
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
