import { config } from '../config.js';

export type AiProviderName = 'gemini' | 'groq' | 'openrouter' | 'grounded-engine';

export function getActiveAiProvider(): AiProviderName {
  if (config.geminiApiKey) return 'gemini';
  if (config.groqApiKey) return 'groq';
  if (config.openRouterApiKey) return 'openrouter';
  return 'grounded-engine';
}

interface GenerateOptions {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export async function callLlm(options: GenerateOptions): Promise<{ text: string; provider: AiProviderName } | null> {
  const provider = getActiveAiProvider();
  if (provider === 'grounded-engine') return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 6000);
  const temperature = options.temperature ?? 0.3;
  const maxTokens = options.maxTokens ?? 180;

  try {
    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: options.systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: options.userPrompt }] }],
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
          },
        }),
      });
      if (!res.ok) {
        console.warn(`[ai] ${provider} returned HTTP ${res.status}; falling back to grounded-engine.`);
        return null;
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return text ? { text, provider: 'gemini' } : null;
    }

    if (provider === 'groq') {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.groqApiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: config.groqModel,
          temperature,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: options.systemPrompt },
            { role: 'user', content: options.userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        console.warn(`[ai] ${provider} returned HTTP ${res.status}; falling back to grounded-engine.`);
        return null;
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim();
      return text ? { text, provider: 'groq' } : null;
    }

    if (provider === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.openRouterApiKey}`,
          'HTTP-Referer': 'https://krikbuzz.live',
          'X-Title': 'Krikbuzz Live',
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: config.openRouterModel,
          temperature,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: options.systemPrompt },
            { role: 'user', content: options.userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        console.warn(`[ai] ${provider} returned HTTP ${res.status}; falling back to grounded-engine.`);
        return null;
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim();
      return text ? { text, provider: 'openrouter' } : null;
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
