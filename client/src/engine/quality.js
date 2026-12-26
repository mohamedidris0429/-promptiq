/** Output quality validation. Deterministic checks on the AI output. */

const DUPLICATE_LINE_MIN = 20;

export function normalizeWhitespace(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Close an unclosed code fence so the output renders correctly. */
function fixCodeFences(text) {
  const count = (text.match(/^```/gm) || []).length;
  if (count % 2 === 1) return text + '\n```';
  return text;
}

export function validateOutput(raw, { intent, moduleName, skills }) {
  const issues = [];
  let text = normalizeWhitespace(raw);
  const fixed = fixCodeFences(text);
  if (fixed !== text) {
    issues.push({ level: 'info', message: 'Closed an unclosed code block.' });
    text = fixed;
  }

  const lower = text.toLowerCase();
  if (text.length < 120) issues.push({ level: 'warning', message: 'Output is short. Try "Make More Detailed".' });

  // Duplicate line check
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l.length >= DUPLICATE_LINE_MIN);
  const seen = new Set();
  let dupes = 0;
  for (const l of lines) {
    if (seen.has(l)) dupes++;
    else seen.add(l);
  }
  if (dupes > 2) issues.push({ level: 'warning', message: `Found ${dupes} repeated lines. Consider regenerating.` });

  // Required section check for prompt-module outputs
  if (moduleName === 'generator') {
    const hasPromptSection = /optimized ai prompt|final prompt|optimized prompt|prompt:/i.test(text);
    if (!hasPromptSection) {
      issues.push({ level: 'warning', message: 'No clearly labeled "Optimized AI Prompt" section was found.' });
    }
  }

  // Unverified / absolute claims
  const absolute = /\b(guaranteed|100% (secure|safe|accurate)|always works|never fails|unlimited free|completely free forever)\b/i.test(lower);
  if (absolute) issues.push({ level: 'info', message: 'Output contains absolute claims. Verify them before you use them.' });

  // Contradiction heuristics
  if (/\b(beginner)\b/i.test(lower) && /\b(expert[- ]only|advanced only)\b/i.test(lower)) {
    issues.push({ level: 'info', message: 'Output mixes beginner and expert-only guidance. Check the target level.' });
  }
  if (/\bno backend\b/i.test(lower) && /\b(database|login required|authentication required)\b/i.test(lower)) {
    issues.push({ level: 'info', message: 'Possible contradiction: "no backend" with database or login features.' });
  }

  // Version numbers / facts cannot be verified by this check
  const hasUrls = /https?:\/\//.test(text);
  const hasLatest = /\b(latest version|current price|as of \d{4}|newest model)\b/i.test(text);
  let unverified = false;
  if (hasLatest) {
    unverified = true;
    issues.push({ level: 'info', message: 'Time-sensitive facts are unverified. Confirm versions and prices on official sources.' });
  }

  // Overall score: 100 minus penalties
  let score = 100;
  for (const i of issues) score -= i.level === 'warning' ? 15 : 5;
  score = Math.max(0, Math.min(100, score));

  return {
    text,
    quality: {
      score,
      issues,
      verifiedFacts: false,
      unverifiedClaims: unverified,
      intent: intent?.label || null,
      skills: (skills || []).map((s) => s.name),
    },
  };
}
