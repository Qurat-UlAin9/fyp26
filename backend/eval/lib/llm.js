// backend/eval/lib/llm.js
// One place for "give me a chat model" in the eval scripts: gemini / groq come from the app, "openrouter" is eval-only.
//   .env for openrouter:  OPENROUTER_API_KEY=...   OPENROUTER_MODEL=<model id>

function getModel(provider, { temperature = 0.3, maxTokens = 1500 } = {}) {
  if (String(provider || '').toLowerCase() === 'openrouter') {
    const key = process.env.OPENROUTER_API_KEY, model = process.env.OPENROUTER_MODEL;
    if (!key || !model) throw new Error('Set OPENROUTER_API_KEY and OPENROUTER_MODEL in backend/.env');
    return {
      async invoke(messages) {
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens }),
        });
        const body = await res.text();
        if (!res.ok) { const e = new Error(`OpenRouter ${res.status}: ${body.slice(0, 300)}`); e.status = res.status; throw e; }
        const d = JSON.parse(body);
        return { content: d.choices?.[0]?.message?.content || '', usage_metadata: { input_tokens: d.usage?.prompt_tokens, output_tokens: d.usage?.completion_tokens } };
      },
    };
  }
  if (provider) { process.env.LLM_PROVIDER = provider; process.env.LLM_PROVIDER_COACH = provider; }
  return require('../../services/ai/llmProvider').createChatModel({ temperature, maxTokens, purpose: 'coach' });
}

// reasoning models print their thinking first; keep only the final answer
const stripThinking = (t) => String(t).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

function extractJson(text) {
  const m = stripThinking(text).match(/\{[\s\S]*\}/);
  if (!m) throw new Error('model returned no JSON');
  return JSON.parse(m[0]);
}

module.exports = { getModel, stripThinking, extractJson };
