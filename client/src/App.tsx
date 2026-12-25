import { Route, Routes, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import Dashboard from './pages/Dashboard';
import ArchitectPage from './pages/ProjectArchitect';
import ProjectBuilderPage from './pages/ProjectBuilder';
import GeneratorPage from './pages/Generator';
import PromptStudioPage from './pages/PromptStudio';
import PluginsPage from './pages/Plugins';
import VoiceAssistant from './pages/VoiceAssistant';
import ImageAnalyzer from './pages/ImageAnalyzer';
import { ProjectPlannerPage } from './pages/ProjectPlanner';
import ResearchPage from './pages/Research';
import PromptsLibrary from './pages/PromptsLibrary';
import ApiSettings, { DemoSettings } from './pages/ApiSettings';
import { useApp } from './context/AppContext';
import Help from './pages/Help';

function SettingsRoute() {
  const { staticPreview } = useApp();
  return staticPreview ? <DemoSettings /> : <ApiSettings />;
}

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/architect" element={<ArchitectPage />} />
        <Route path="/builder" element={<ProjectBuilderPage />} />
        <Route path="/studio" element={<PromptStudioPage />} />
        <Route path="/plugins" element={<PluginsPage />} />
        <Route path="/generator" element={<GeneratorPage />} />
        <Route path="/voice" element={<VoiceAssistant />} />
        <Route path="/image" element={<ImageAnalyzer />} />
        <Route path="/planner" element={<ProjectPlannerPage mode="planner" />} />
        <Route path="/app-planner" element={<ProjectPlannerPage mode="app" />} />
        <Route path="/research" element={<ResearchPage />} />
        <Route path="/history" element={<PromptsLibrary filter="history" />} />
        <Route path="/saved" element={<PromptsLibrary filter="saved" />} />
        <Route path="/settings" element={<SettingsRoute />} />
        <Route path="/help" element={<Help />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
