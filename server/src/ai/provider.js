// Configurable LLM provider. complete() resolves to the model's text or throws.
const DEFAULT_MODELS = { gemini: 'gemini-3.5-flash-lite', groq: 'openai/gpt-oss-20b' };

export class ProviderError extends Error {
  constructor(message, status, retryAfterMs) {
    super(message);
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

async function post(url, headers, body, timeoutMs) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  // Response bodies are not echoed: they can contain request details.
  if (!res.ok) {
    const retryAfter = Number(res.headers.get('retry-after')) * 1000 || undefined;
    throw new ProviderError(`LLM request failed with status ${res.status}`, res.status, retryAfter);
  }
  return res.json();
}

const adapters = {
  async gemini({ key, model, system, user, json, timeoutMs }) {
    const data = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { 'x-goog-api-key': key },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: 4096, ...(json && { responseMimeType: 'application/json' }) },
      },
      timeoutMs,
    );
    return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
  },

  async groq({ key, model, system, user, json, timeoutMs, maxTokens = 1024 }) {
    const data = await post(
      'https://api.groq.com/openai/v1/chat/completions',
      { Authorization: `Bearer ${key}` },
      {
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        // Kept small: the limit counts towards the provider's token quotas.
        max_completion_tokens: maxTokens,
        ...(model.includes('gpt-oss') && { reasoning_effort: 'low' }),
        ...(json && { response_format: { type: 'json_object' } }),
      },
      timeoutMs,
    );
    return data.choices?.[0]?.message?.content;
  },
};

export function createProvider({ provider, geminiKey, groqKey, model }) {
  const key = { gemini: geminiKey, groq: groqKey }[provider];
  const available = Boolean(key);

  return {
    name: available ? provider : 'none',
    available,
    async complete({ system, user, json = false, timeoutMs = 4000, maxTokens }) {
      if (!available) throw new ProviderError('No LLM provider configured');
      const text = await adapters[provider]({
        key,
        model: model || DEFAULT_MODELS[provider],
        system,
        user,
        json,
        timeoutMs,
        maxTokens,
      });
      if (!text) throw new ProviderError('LLM returned no text');
      return text;
    },
  };
}

/** Parses a JSON object, tolerating code fences around it. */
export function parseJson(text) {
  return JSON.parse(text.replace(/^\s*```(?:json)?|```\s*$/g, ''));
}
