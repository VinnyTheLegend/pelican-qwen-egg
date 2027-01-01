const MAX_WAITING = 3;
const MAX_HISTORY_CHARS = 6000;
const TIMEOUT_MS = 180_000;

export class BusyError extends Error {}

/** Talks to the model one request at a time and remembers recent messages per channel. */
export function createChat({ baseUrl, apiKey, systemPrompt, timeoutMs = TIMEOUT_MS }) {
  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const histories = new Map();
  let tail = Promise.resolve();
  let pending = 0;

  async function request(channelId, prompt) {
    const history = trimHistory([
      ...(histories.get(channelId) ?? []),
      { role: 'user', content: prompt },
    ]);

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: 'qwen',
        messages: [{ role: 'system', content: systemPrompt }, ...history],
        max_tokens: 512,
        // Qwen's recommended settings for general chat without thinking.
        temperature: 0.7,
        top_p: 0.8,
        top_k: 20,
        min_p: 0,
        presence_penalty: 1.5,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new Error(`Model API returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }

    const answer = (await response.json()).choices?.[0]?.message?.content?.trim();
    if (!answer) throw new Error('Model API returned an empty reply');

    histories.set(channelId, [...history, { role: 'assistant', content: answer }]);
    return answer;
  }

  return function ask(channelId, prompt) {
    if (pending > MAX_WAITING) return Promise.reject(new BusyError('Queue is full'));
    pending++;
    const result = tail.then(() => request(channelId, prompt)).finally(() => pending--);
    tail = result.catch(() => {});
    return result;
  };
}

/** Drops the oldest messages to fit the limit. Always keeps the newest, and starts on a user message. */
export function trimHistory(messages, maxChars = MAX_HISTORY_CHARS) {
  let total = 0;
  let start = messages.length - 1;
  for (let i = messages.length - 1; i >= 0; i--) {
    total += messages[i].content.length;
    if (total > maxChars) break;
    if (messages[i].role === 'user') start = i;
  }
  return messages.slice(start);
}

/** Splits text to fit Discord's message limit, at a line break or space where possible. */
export function splitMessage(text, limit = 2000) {
  const parts = [];
  let rest = text;
  while (rest.length > limit) {
    let cut = rest.lastIndexOf('\n', limit);
    if (cut < limit / 2) cut = rest.lastIndexOf(' ', limit);
    if (cut < limit / 2) cut = limit;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}
