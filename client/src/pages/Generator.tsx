import { Sparkles } from 'lucide-react';
import { Workbench } from '../components/Workbench';

const EXAMPLES = [
  'Bro, enakku oru website create pannanum. Athula login system and AI voice assistant venum.',
  'Create a landing page for a local gym with class booking and WhatsApp contact.',
  'Build an Arduino automatic plant watering system with a soil moisture sensor and OLED display.',
  'Write a professional image prompt for a futuristic Chennai skyline at monsoon sunset.',
  'Make a production-ready prompt for an AI agent that summarizes long PDF reports.',
];

export default function GeneratorPage() {
  return (
    <Workbench
      moduleName="generator"
      endpoint="/ai/prompt/generate"
      title="Prompt Generator"
      subtitle="Turn a simple idea into a complete, professional AI prompt."
      icon={<Sparkles className="w-5 h-5" />}
      placeholder="Describe your idea in one sentence. Add details such as the platform, main features and who will use it."
      examples={EXAMPLES}
      resultLabel="Prompt Generator"
      submitLabel="Generate"
      minRows={6}
    />
  );
}
