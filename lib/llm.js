import Anthropic from '@anthropic-ai/sdk';

let client = null;
function getClient() {
  if (!client) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error('ANTHROPIC_API_KEY missing (or start with MOCK=1 for the offline demo)');
    }
    client = new Anthropic();
  }
  return client;
}

// Main model: the reading and the context message. Fast model: the short agent-to-agent back-and-forth.
const MAIN = () => process.env.LLM_MODEL || 'claude-sonnet-5-5';
const FAST = () => process.env.FAST_LLM_MODEL || 'claude-haiku-5-5';

// Ask the model for a JSON object. Robust against stray text around the JSON.
// noThink: for short, latency-critical calls. Sonnet 5.5 turns thinking off with "between_tools";
// Haiku 5.5 accepts "disabled" (both only at effort high or below, so we send low).
function noThinkParams(model) {
  if (/sonnet-5-5/.test(model)) return { thinking: { type: 'between_tools' }, output_config: { effort: 'low' } };
  if (/haiku-5-5|sonnet-5$|opus-5$/.test(model)) return { thinking: { type: 'disabled' }, output_config: { effort: 'low' } };
  return { output_config: { effort: 'low' } };
}

export async function llmJson(system, user, { maxTokens = 1200, fast = false, label = 'llm', noThink = false } = {}) {
  const model = fast ? FAST() : MAIN();
  const t0 = Date.now();
  const res = await getClient().messages.create({
    model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: user }],
    ...(noThink ? noThinkParams(model) : {}),
  });
  console.log(new Date().toISOString().slice(11, 19), `[llm] ${label} ${model} ${Date.now() - t0}ms`);
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const json = firstObject(text);
  if (!json) throw new Error('Model returned no JSON: ' + text.slice(0, 200));
  return JSON.parse(json);
}

// The first balanced {...} in the text (ignores braces inside strings and anything after it).
function firstObject(text) {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}
