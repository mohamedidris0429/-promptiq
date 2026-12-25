import { ClipboardList, Rocket } from 'lucide-react';
import { Workbench } from '../components/Workbench';
import { Select } from '../components/ui';
import { useApp } from '../context/AppContext';

const PROJECT_EXAMPLES = [
  'A college bus tracking system with a driver app, student app and admin dashboard.',
  'A smart irrigation controller using ESP32 and a soil moisture sensor for a small farm.',
  'An offline-first billing app for a small grocery shop with GST invoices.',
];

const APP_EXAMPLES = [
  'Build a full-stack notes app with React, Express and SQLite. Users can sign up, log in and create, edit and delete notes with tags.',
  'Build a food delivery website with React frontend, Node.js backend, MySQL database, restaurant menu, cart and order tracking.',
];

export function ProjectPlannerPage({ mode = 'planner' }: { mode?: 'planner' | 'app' }) {
  const { prefs, savePrefs, toast } = useApp();
  const isApp = mode === 'app';

  return (
    <Workbench
      key={mode}
      moduleName={isApp ? 'app' : 'planner'}
      endpoint="/ai/planner/plan"
      title={isApp ? 'App Development Planner' : 'Project Planner'}
      subtitle={isApp
        ? 'Application Development Mode: a staged build guide (Frontend → Backend → Integration) with code, testing steps and common mistakes.'
        : 'Generate a complete 19-section project plan: problem, features, architecture, database, API, security, testing and deployment.'}
      icon={isApp ? <Rocket className="w-5 h-5" /> : <ClipboardList className="w-5 h-5" />}
      placeholder={isApp
        ? 'Describe the website or application you want to build. Include the platform, main features and any tools you prefer.'
        : 'Describe your project idea, the problem it solves and who will use it. Example: "A smart attendance system for a school using RFID cards."'}
      examples={isApp ? APP_EXAMPLES : PROJECT_EXAMPLES}
      resultLabel={isApp ? 'App Development Planner' : 'Project Planner'}
      submitLabel={isApp ? 'Create Build Guide' : 'Create Project Plan'}
      minRows={6}
      extraPayload={isApp ? { appDevLevel: prefs?.appDevLevel || 'beginner' } : {}}
      extraControls={isApp ? () => (
        <label className="block">
          <span className="block text-xs font-medium text-slate-300 mb-1.5">Guide level</span>
          <Select
            value={prefs?.appDevLevel || 'beginner'}
            onChange={async (e) => {
              try { await savePrefs({ appDevLevel: e.target.value as 'beginner' | 'advanced' }); }
              catch { toast('Could not save the level preference.', 'error'); }
            }}
            aria-label="Guide level"
          >
            <option value="beginner">Beginner Mode — explains every step and where to run it</option>
            <option value="advanced">Advanced Mode — concise, with architecture and edge cases</option>
          </Select>
        </label>
      ) : undefined}
    />
  );
}

export default function PlannerRoute() {
  return <ProjectPlannerPage mode="planner" />;
}

export function AppPlannerRoute() {
  return <ProjectPlannerPage mode="app" />;
}
