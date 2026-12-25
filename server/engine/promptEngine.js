import { runChat } from '../ai/router.js';
import { selectSkills, skillNames } from './skills.js';
import { detectIntent, extractRequirements, detectMissing, needsClarification, normalizeMode, normalizeLanguage } from './intent.js';
import { validateOutput } from './quality.js';
import { AppError } from '../errors.js';

const LANGUAGE_RULES = {
  auto: 'Reply in the same language the user used. If the user writes in Tamil, reply in Tamil. If the user writes in Tanglish (Tamil in Latin letters mixed with English), reply in Tanglish. Keep all technical terms, code, tool names and product names in English.',
  english: 'Reply in clear English. Keep code and tool names unchanged.',
  tamil: 'Reply in Tamil. Keep all technical terms, code, tool names and product names in English; do not translate them.',
  tanglish: 'Reply in Tanglish (Tamil language written in Latin letters, mixed with English technical words). Keep all technical terms in English.',
  hindi: 'Reply in Hindi. Keep all technical terms, code, tool names and product names in English.',
};

const MODE_RULES = {
  quick: 'EFFORT: Quick. Keep the answer compact. Use only the sections that matter for this request (typically 4-5 sections). The Optimized AI Prompt must still be complete and directly usable.',
  balanced: 'EFFORT: Balanced. Use the standard section set that fits the request. Be specific and practical.',
  expert: 'EFFORT: Expert. Be thorough and precise. Include constraints, edge cases, acceptance criteria, performance and security considerations where relevant.',
};

const GENERATOR_SECTIONS = `Use this section order when the request is a project or build request (skip sections that do not apply, and never add empty sections):
## 1. Understanding Your Idea
## 2. Project Overview
## 3. Requirement Analysis
## 4. Functional Requirements
## 5. Technical Requirements
## 6. Recommended Tools
## 7. Development Workflow
## 8. Optimized AI Prompt
## 9. Additional Suggestions
## 10. Limitations and Assumptions

For simple requests that are not projects (a question, a small task, a single prompt), do not force all ten sections. Give a short "Understanding", then the "Optimized AI Prompt", and only the sections that add value.
Section 8 must contain ONE ready-to-paste prompt inside a single fenced code block. It must be specific, complete and self-contained.`;

const TRANSFORM_RULES = {
  regenerate: 'The user asked to REGENERATE. Produce a fresh answer with a meaningfully different structure or angle. Keep the same requirements. Do not copy the previous output.',
  improve: 'The user asked to IMPROVE the previous output. Make it sharper, more specific, and better structured. Add missing constraints, output format details and quality criteria. Keep the core intent.',
  detailed: 'The user asked to MAKE IT MORE DETAILED. Expand every relevant section with concrete specifics, examples, steps, edge cases and acceptance criteria. Keep the Optimized AI Prompt complete.',
  simplify: 'The user asked to SIMPLIFY. Use shorter sentences and plain words. Keep the Optimized AI Prompt short but still usable. Remove non-essential sections.',
};

function baseSystemPrompt({ skills, language, mode, extra }) {
  return [
    'You are PROMPTIQ, a senior AI prompt engineer, software architect and technical planner.',
    'Your job: turn a user idea into a professional, accurate, usable result. Never invent facts, APIs, prices, versions or features that do not exist. If something is unknown, say so and mark it as an assumption.',
    'Rules:',
    '- Use clean Markdown with clear headings.',
    '- Distinguish clearly between user-provided facts, your recommendations, and assumptions.',
    '- Mark any unverified or time-sensitive information as UNVERIFIED.',
    '- Do not pad the answer with filler, disclaimers or repeated content.',
    `- ${LANGUAGE_RULES[language] || LANGUAGE_RULES.auto}`,
    `- ${MODE_RULES[mode] || MODE_RULES.balanced}`,
    extra || '',
    'ACTIVE SKILLS (apply these instructions):',
    ...skills.map((s) => `- [${s.name}] ${s.instruction}`),
  ].filter(Boolean).join('\n');
}

function contextBlock({ intent, reqs, missing }) {
  const lines = ['DETECTED CONTEXT (from rules, not from the AI):', `- Intent: ${intent.label} (confidence ${intent.confidence})`];
  if (reqs.features.length) lines.push(`- Features mentioned: ${reqs.features.join(', ')}`);
  if (reqs.tech.length) lines.push(`- Technologies mentioned: ${reqs.tech.join(', ')}`);
  if (reqs.platforms.length) lines.push(`- Platforms mentioned: ${reqs.platforms.join(', ')}`);
  if (missing.length) lines.push(`- Missing information (state reasonable assumptions in the output): ${missing.join('; ')}`);
  return lines.join('\n');
}

/** Main prompt generation entry. */
export async function generatePrompt({ input, mode, language, action = 'new', previousOutput = '', modelOverride }) {
  const text = String(input || '').trim();
  if (!text && !previousOutput) throw new AppError('Enter an idea or question first.', { code: 'EMPTY_INPUT' });
  if (action !== 'new' && !previousOutput) throw new AppError('There is no previous output to transform.', { code: 'NO_PREVIOUS_OUTPUT' });

  mode = normalizeMode(mode);
  language = normalizeLanguage(language || 'auto');

  const analysisSource = action === 'new' ? text : text || previousOutput;
  const intent = detectIntent(analysisSource);
  const reqs = extractRequirements(analysisSource);
  const missing = detectMissing(intent, reqs, 'generator');
  const skills = selectSkills(analysisSource);

  // Ask for clarification instead of guessing on very short requests.
  if (action === 'new' && needsClarification(intent, reqs, 'generator')) {
    return {
      needsClarification: true,
      questions: [
        'What exactly do you want to create or solve?',
        'Who will use it, or what is the main goal?',
        'Any must-have features, tools or preferences?',
      ],
      meta: { intent, skills: skillNames(skills), missing, language, mode },
    };
  }

  const system = baseSystemPrompt({ skills, language, mode, extra: GENERATOR_SECTIONS });
  let userContent;
  if (action === 'new') {
    userContent = `${contextBlock({ intent, reqs, missing })}\n\nUSER REQUEST:\n${text}\n\nProduce the PROMPTIQ response now.`;
  } else {
    userContent = [
      contextBlock({ intent, reqs, missing }),
      `ORIGINAL USER REQUEST:\n${text || '(same as previous)'}`,
      `PREVIOUS OUTPUT:\n${previousOutput}`,
      `TASK: ${TRANSFORM_RULES[action] || TRANSFORM_RULES.improve}`,
      action === 'simplify' ? '' : 'Keep the same section headings where they still apply.',
    ].filter(Boolean).join('\n\n');
  }

  const result = await runChat('prompt', {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: userContent },
    ],
    temperature: action === 'regenerate' ? 0.9 : 0.6,
    maxTokens: mode === 'quick' ? 2048 : 4096,
    modelOverride,
  });

  const { text: cleanText, quality } = validateOutput(result.text, { intent, moduleName: 'generator', skills });
  quality.missingInfo = missing;
  quality.assumptionsNote = missing.length
    ? 'Some details were missing. Check the "Limitations and Assumptions" section.'
    : 'All key details were provided.';

  return {
    needsClarification: false,
    output: cleanText,
    meta: {
      intent,
      skills: skillNames(skills),
      missing,
      language,
      mode,
      action,
      model: result.model,
      provider: result.providerName,
      usage: result.usage,
      quality,
    },
  };
}

/** Research assistant. AI has no live web access; the prompt says so honestly. */
export async function researchBrief({ input, mode, language, action = 'new', previousOutput = '', modelOverride }) {
  const text = String(input || '').trim();
  if (!text) throw new AppError('Enter a research topic or question first.', { code: 'EMPTY_INPUT' });
  mode = normalizeMode(mode);
  language = normalizeLanguage(language || 'auto');
  const intent = detectIntent(text);
  const skills = selectSkills(`${text} research analysis`);
  const system = baseSystemPrompt({
    skills,
    language,
    mode,
    extra: `You are acting as a Research Assistant. You have NO live web access. Never claim you searched the web or cite fake sources.
Use this structure (skip nothing that is relevant):
## 1. Research Question
## 2. Scope and Delimiters
## 3. Key Concepts and Definitions
## 4. Sub-Questions
## 5. Suggested Methodology
## 6. Key Considerations and Arguments
## 7. Evidence to Collect (source types and where to look)
## 8. Suggested Report Outline
## 9. Optimized Research Prompt
## 10. Limitations and Unverified Points
Section 9 must be one ready-to-paste research prompt in a fenced code block.`,
  });
  const userContent = action === 'new'
    ? `USER RESEARCH REQUEST:\n${text}\n\nProduce the research brief now.`
    : `ORIGINAL REQUEST:\n${text}\n\nPREVIOUS OUTPUT:\n${previousOutput}\n\nTASK: ${TRANSFORM_RULES[action] || TRANSFORM_RULES.improve}`;
  const result = await runChat('research', {
    messages: [{ role: 'system', content: system }, { role: 'user', content: userContent }],
    temperature: action === 'regenerate' ? 0.9 : 0.5,
    maxTokens: 4096,
    modelOverride,
  });
  const { text: cleanText, quality } = validateOutput(result.text, { intent, moduleName: 'research', skills });
  return {
    output: cleanText,
    meta: { intent, skills: skillNames(skills), language, mode, action, model: result.model, provider: result.providerName, usage: result.usage, quality },
  };
}
