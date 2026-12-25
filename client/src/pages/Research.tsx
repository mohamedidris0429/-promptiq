import { BookOpenText } from 'lucide-react';
import { Workbench } from '../components/Workbench';

const EXAMPLES = [
  'Impact of AI voice assistants on small businesses in Tamil Nadu.',
  'Compare SQLite and PostgreSQL for a local-first desktop application.',
  'Research how speech recognition handles Tamil-English code-switching.',
];

export default function ResearchPage() {
  return (
    <Workbench
      moduleName="research"
      endpoint="/ai/research"
      title="Research Assistant"
      subtitle="Build a structured research plan, sub-questions and a ready-to-use research prompt. The AI has no live web access, so sources must be verified by you."
      icon={<BookOpenText className="w-5 h-5" />}
      placeholder="Enter a research topic, question or problem statement. Example: 'How do Tamil-English code-switching speakers use voice assistants?'"
      examples={EXAMPLES}
      resultLabel="Research Assistant"
      submitLabel="Create Research Brief"
      minRows={5}
    />
  );
}
