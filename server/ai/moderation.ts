import { callLlm, type AiProviderName } from './providers.js';

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  provider: AiProviderName;
}

const ABUSIVE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(idiot|moron|stupid\s+bastard|dumbass|asshole|bastard|bitch|slut|whore|cunt|motherfucker|fucker|fucking\s+idiot|fuck\s+you|stfu|shut\s+the\s+fuck|dickhead|prick|loser\s+die)\b/i, reason: 'Abusive or offensive language' },
  { pattern: /\b(kill\s+yourself|kys|go\s+die|i\s+will\s+kill|bomb\s+the|shoot\s+them|rape|murder\s+you)\b/i, reason: 'Violent threat or self-harm encouragement' },
  { pattern: /\b(nigger|nigga|faggot|fag|retard|chink|paki|kike|spic|terrorist\s+scum)\b/i, reason: 'Hate speech or slur' },
  { pattern: /\b(fix\s+the\s+match\s+scam|buy\s+crypto|free\s+bitcoin|click\s+here\s+http|telegram\s+@)\b/i, reason: 'Spam or promotional scam' },
  { pattern: /\b(bc|mc|bhenchod|madarchod|chutiya|harami|kutta|gaandu|bsdk|randi)\b/i, reason: 'Abusive slang' },
];

export function normalizeLeetspeak(text: string): string {
  return text
    .toLowerCase()
    .replace(/@/g, 'a')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/\$/g, 's')
    .replace(/5/g, 's')
    .replace(/\*/g, '')
    .replace(/(.)\1{2,}/g, '$1$1');
}

export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Message cannot be empty.', provider: 'grounded-engine' };
  }

  const normalized = normalizeLeetspeak(trimmed);

  // Instant deterministic block for clear abuse, slurs, threats, or spam
  for (const rule of ABUSIVE_PATTERNS) {
    if (rule.pattern.test(trimmed) || rule.pattern.test(normalized)) {
      return { allowed: false, reason: rule.reason, provider: 'grounded-engine' };
    }
  }

  // Optional LLM semantic moderation for subtle harassment/toxicity when API key is configured
  const llm = await callLlm({
    systemPrompt:
      'You are a strict content moderator for a live cricket fan chat. Reply ONLY with valid JSON: {"allowed": true} or {"allowed": false, "reason": "short reason"}. Block hate speech, personal attacks, profanity, threats, harassment, or spam. Allow enthusiastic cricket banter, criticism of tactics/shots, and predictions.',
    userPrompt: `Message: ${JSON.stringify(trimmed)}`,
    temperature: 0,
    maxTokens: 50,
    timeoutMs: 3000,
  });

  if (llm) {
    try {
      const jsonMatch = llm.text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as { allowed?: boolean; reason?: string };
        if (parsed.allowed === false) {
          return {
            allowed: false,
            reason: parsed.reason || 'Flagged by AI moderation for violating community guidelines.',
            provider: llm.provider,
          };
        }
        return { allowed: true, provider: llm.provider };
      }
    } catch {
      // Fall through cleanly to allow benign text already cleared by deterministic rules
    }
  }

  return { allowed: true, provider: 'grounded-engine' };
}
