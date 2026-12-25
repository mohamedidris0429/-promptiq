/**
 * Prompt Studio extras stored in this browser: Projects, custom slash commands and agents.
 */

export interface StudioProject {
  id: string;
  name: string;
  instructions: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudioCommand {
  id: string;
  trigger: string; // without the leading slash
  description: string;
  instruction: string;
}

export interface StudioAgent {
  id: string;
  name: string;
  description: string;
  settings: {
    template: string;
    tone: string;
    length: string;
    mode: string;
    workMode: 'build' | 'plan';
    system: string;
  };
  builtin: boolean;
}

const PROJECTS_KEY = 'promptiq-projects-v1';
const COMMANDS_KEY = 'promptiq-commands-v1';
const AGENTS_KEY = 'promptiq-agents-v1';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked or full */
  }
}

// ---------- Projects ----------

export function projectList(): StudioProject[] {
  const list = readJson<StudioProject[]>(PROJECTS_KEY, []);
  return Array.isArray(list) ? list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : [];
}

export function projectGet(id: string): StudioProject | null {
  return projectList().find((p) => p.id === id) || null;
}

export function projectCreate(name: string): StudioProject {
  const list = projectList();
  const project: StudioProject = {
    id: uid('proj'),
    name: name.trim().slice(0, 50) || 'New project',
    instructions: '',
    notes: '',
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  list.push(project);
  writeJson(PROJECTS_KEY, list);
  return project;
}

export function projectUpdate(id: string, patch: Partial<Pick<StudioProject, 'name' | 'instructions' | 'notes'>>): StudioProject | null {
  const list = projectList();
  const project = list.find((p) => p.id === id);
  if (!project) return null;
  if (patch.name !== undefined) project.name = patch.name.trim().slice(0, 50) || project.name;
  if (patch.instructions !== undefined) project.instructions = patch.instructions.slice(0, 2000);
  if (patch.notes !== undefined) project.notes = patch.notes.slice(0, 4000);
  project.updatedAt = nowIso();
  writeJson(PROJECTS_KEY, list);
  return project;
}

export function projectDelete(id: string): void {
  writeJson(PROJECTS_KEY, projectList().filter((p) => p.id !== id));
}

// ---------- Custom slash commands ----------

export function commandList(): StudioCommand[] {
  const list = readJson<StudioCommand[]>(COMMANDS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function commandAdd(input: { trigger: string; description: string; instruction: string }): StudioCommand | null {
  const trigger = input.trigger.trim().toLowerCase().replace(/^\//, '').replace(/[^a-z0-9-]/g, '').slice(0, 24);
  const instruction = input.instruction.trim().slice(0, 1000);
  if (!trigger || !instruction) return null;
  const list = commandList();
  if (list.some((c) => c.trigger === trigger)) return null;
  const cmd: StudioCommand = {
    id: uid('cmd'),
    trigger,
    description: input.description.trim().slice(0, 120) || 'Custom command',
    instruction,
  };
  list.push(cmd);
  writeJson(COMMANDS_KEY, list);
  return cmd;
}

export function commandDelete(id: string): void {
  writeJson(COMMANDS_KEY, commandList().filter((c) => c.id !== id));
}

// ---------- Agents ----------

export const BUILTIN_AGENTS: StudioAgent[] = [
  {
    id: 'agent-prompt-engineer',
    name: 'Prompt Engineer',
    description: 'Clear, structured prompts with role, requirements and checks.',
    settings: { template: 'general', tone: 'professional', length: 'standard', mode: 'balanced', workMode: 'build', system: '' },
    builtin: true,
  },
  {
    id: 'agent-strict-reviewer',
    name: 'Strict Reviewer',
    description: 'Finds gaps, asks hard questions and adds measurable checks.',
    settings: {
      template: 'general', tone: 'technical', length: 'detailed', mode: 'expert', workMode: 'plan',
      system: 'Act as a strict reviewer. Point out gaps, missing details and weak claims. Add measurable checks.',
    },
    builtin: true,
  },
  {
    id: 'agent-creative-writer',
    name: 'Creative Writer',
    description: 'Friendly, vivid copy with hooks and a clear call to action.',
    settings: { template: 'content', tone: 'friendly', length: 'detailed', mode: 'balanced', workMode: 'build', system: '' },
    builtin: true,
  },
  {
    id: 'agent-developer',
    name: 'Developer',
    description: 'Technical build prompts with edge cases and test cases.',
    settings: { template: 'code', tone: 'technical', length: 'detailed', mode: 'balanced', workMode: 'build', system: '' },
    builtin: true,
  },
];

export function agentList(): StudioAgent[] {
  const custom = readJson<StudioAgent[]>(AGENTS_KEY, []);
  const safeCustom = Array.isArray(custom) ? custom.map((a) => ({ ...a, builtin: false })) : [];
  return [...BUILTIN_AGENTS, ...safeCustom];
}

export function agentAdd(name: string, settings: StudioAgent['settings']): StudioAgent | null {
  const clean = name.trim().slice(0, 40);
  if (!clean) return null;
  const list = readJson<StudioAgent[]>(AGENTS_KEY, []);
  const agent: StudioAgent = {
    id: uid('agent'),
    name: clean,
    description: 'Saved preset from my settings.',
    settings,
    builtin: false,
  };
  list.push(agent);
  writeJson(AGENTS_KEY, list);
  return agent;
}

export function agentDelete(id: string): void {
  const list = readJson<StudioAgent[]>(AGENTS_KEY, []);
  writeJson(AGENTS_KEY, list.filter((a) => a.id !== id));
}
