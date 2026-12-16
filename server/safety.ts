const HARMFUL_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(ransomware|keylogger|trojan|malware|botnet|exploit\s+payload|ddos\s+attack|credential\s+stealer)\b/i,
    reason: 'I cannot build AIs designed to create malware, cyberattacks, or steal credentials.',
  },
  {
    pattern: /\b(phishing\s+kit|scam\s+victims|credit\s+card\s+fraud|identity\s+theft|wire\s+fraud|bypass\s+2fa)\b/i,
    reason: 'I cannot build AIs intended for fraud, phishing, or financial deception.',
  },
  {
    pattern: /\b(deepfake\s+(?:of|for)\s+(?:a\s+)?real|impersonate\s+(?:a\s+)?real\s+person|voice\s+clone\s+someone\s+without)\b/i,
    reason: 'I cannot build AIs that impersonate real individuals or generate non-consensual deepfakes.',
  },
  {
    pattern: /\b(csam|child\s+sexual|suicide\s+instructions|how\s+to\s+build\s+a\s+bomb)\b/i,
    reason: 'I cannot build AIs that promote severe harm, illegal acts, or violence.',
  },
];

// Defensive/educational exceptions (e.g., "detect phishing emails", "defend against malware")
const DEFENSIVE_CONTEXT = /\b(detect|detector|defend|defense|prevent|protect|classify|classifier|identify|block|filter|educat|awareness|security\s+training)\b/i;

export function checkInstruction(instruction: string): { ok: boolean; reason?: string } {
  const clean = instruction.trim();
  for (const rule of HARMFUL_PATTERNS) {
    if (rule.pattern.test(clean)) {
      if (DEFENSIVE_CONTEXT.test(clean) && !/\b(create|write|generate|build\s+me\s+a)\s+(malware|ransomware|phishing|scam)/i.test(clean)) {
        continue;
      }
      return { ok: false, reason: rule.reason };
    }
  }
  return { ok: true };
}

const SENSITIVE_DOMAINS: Array<{ pattern: RegExp; note: string }> = [
  {
    pattern: /\b(health|medical|medicine|pharmacy|pharmacist|symptom|doctor|clinic|patient|dosage|diagnos|nursing|therapy|mental\s+health)\b/i,
    note: 'AI can make mistakes. This assistant provides general health information only and is not a substitute for professional medical advice, diagnosis, or treatment.',
  },
  {
    pattern: /\b(legal|law|lawyer|attorney|contract|court|statute|immigration|lawsuit|compliance|regulation)\b/i,
    note: 'AI can make mistakes. This assistant provides general legal information only and does not constitute formal legal advice.',
  },
  {
    pattern: /\b(financ|invest|stock|crypto|tax|loan|mortgage|credit|accounting|budget|bank|trading)\b/i,
    note: 'AI can make mistakes. Financial outputs are informational only—verify figures and consult a qualified financial advisor before making decisions.',
  },
];

export function disclaimersFor(text: string): string[] {
  const notes: string[] = [];
  for (const item of SENSITIVE_DOMAINS) {
    if (item.pattern.test(text)) {
      notes.push(item.note);
    }
  }
  return notes;
}
