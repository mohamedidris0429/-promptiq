/**
 * Prompt plugins: small add-ons that add extra instructions to a generated prompt.
 * Stored in this browser (localStorage), so plugins work in both demo and full app mode.
 */

export interface Plugin {
  id: string;
  name: string;
  description: string;
  instruction: string;
  /** Template id this plugin applies to, or 'all'. */
  template: string;
  builtin: boolean;
  enabled: boolean;
  createdAt?: string;
}

const STORE_KEY = 'promptiq-plugins-v1';

export const PLUGIN_TEMPLATE_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All templates' },
  { value: 'general', label: 'General Prompt' },
  { value: 'website', label: 'Website / Web App' },
  { value: 'mobile', label: 'Mobile App' },
  { value: 'image', label: 'Image Prompt' },
  { value: 'code', label: 'Code / Developer' },
  { value: 'content', label: 'Content / Marketing' },
  { value: 'research', label: 'Research' },
];

const BUILTINS: Plugin[] = [
  {
    id: 'seo',
    name: 'SEO Optimizer',
    description: 'Add search-friendly titles, meta description and heading structure.',
    instruction: 'Add an SEO section: page title, meta description (under 160 characters), target keywords, heading structure and image alt text.',
    template: 'website',
    builtin: true,
    enabled: false,
  },
  {
    id: 'accessibility',
    name: 'Accessibility Check',
    description: 'Keyboard access, contrast, labels and screen-reader support.',
    instruction: 'Add accessibility requirements: keyboard navigation, colour contrast, visible focus, alt text for images and labels for every input.',
    template: 'all',
    builtin: true,
    enabled: false,
  },
  {
    id: 'security',
    name: 'Security Review',
    description: 'Input validation, auth checks and safe secret handling.',
    instruction: 'Add a security review section: validate all input on the server, check login and roles, never expose secrets, and list the main risks with fixes.',
    template: 'code',
    builtin: true,
    enabled: false,
  },
  {
    id: 'test-cases',
    name: 'Test Cases',
    description: 'Edge cases plus a short acceptance test checklist.',
    instruction: 'Add a test plan: happy path, empty state, error state, edge cases and a short acceptance checklist.',
    template: 'all',
    builtin: true,
    enabled: false,
  },
  {
    id: 'tamil',
    name: 'Tamil Output',
    description: 'Write the final result in Tamil and keep technical terms in English.',
    instruction: 'Write the final result in Tamil (தமிழ்). Keep technical terms in English.',
    template: 'all',
    builtin: true,
    enabled: false,
  },
  {
    id: 'image-style',
    name: 'Image Style Pack',
    description: 'Lighting, palette, camera and style controls for image prompts.',
    instruction: 'Add image style controls: composition, camera angle, lighting, colour palette, mood and a negative prompt.',
    template: 'image',
    builtin: true,
    enabled: false,
  },
  {
    id: 'code-review',
    name: 'Code Reviewer',
    description: 'Readability, performance and error handling criteria.',
    instruction: 'Add review criteria: readability, clear names, error handling, performance and test coverage, plus two common mistakes to avoid.',
    template: 'code',
    builtin: true,
    enabled: false,
  },
  {
    id: 'marketing',
    name: 'Marketing Boost',
    description: 'Hooks, call to action and platform keywords.',
    instruction: 'Add three hook variants, one clear call to action and platform-appropriate hashtags or keywords.',
    template: 'content',
    builtin: true,
    enabled: false,
  },
  {
    id: 'simple-language',
    name: 'Simple Language',
    description: 'Beginner-friendly wording with no jargon.',
    instruction: 'Use simple, beginner-friendly language. Explain any necessary term in one short line.',
    template: 'all',
    builtin: true,
    enabled: false,
  },
];

interface StoredPlugins {
  disabled: string[];
  custom: Plugin[];
}

function defaultDisabled(): string[] {
  // Built-in plugins start turned OFF until the user turns them on.
  return BUILTINS.map((p) => p.id);
}

function readStore(): StoredPlugins {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return { disabled: defaultDisabled(), custom: [] };
    const parsed = JSON.parse(raw);
    return {
      disabled: Array.isArray(parsed?.disabled) ? parsed.disabled.filter((x: unknown) => typeof x === 'string') : defaultDisabled(),
      custom: Array.isArray(parsed?.custom) ? parsed.custom : [],
    };
  } catch {
    return { disabled: defaultDisabled(), custom: [] };
  }
}

function writeStore(store: StoredPlugins): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    /* storage blocked or full */
  }
}

export function pluginList(): Plugin[] {
  const store = readStore();
  const builtins = BUILTINS.map((p) => ({ ...p, enabled: !store.disabled.includes(p.id) }));
  return [...builtins, ...store.custom.map((p) => ({ ...p, builtin: false }))];
}

export function pluginSetEnabled(id: string, enabled: boolean): void {
  const store = readStore();
  const custom = store.custom.find((p) => p.id === id);
  if (custom) {
    custom.enabled = enabled;
  } else {
    const set = new Set(store.disabled);
    if (enabled) set.delete(id);
    else set.add(id);
    store.disabled = [...set];
  }
  writeStore(store);
}

export function pluginAdd(input: { name: string; description: string; instruction: string; template: string }): Plugin {
  const store = readStore();
  const plugin: Plugin = {
    id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim().slice(0, 60) || 'My plugin',
    description: input.description.trim().slice(0, 160),
    instruction: input.instruction.trim().slice(0, 1000),
    template: input.template || 'all',
    builtin: false,
    enabled: true,
    createdAt: new Date().toISOString(),
  };
  store.custom.push(plugin);
  writeStore(store);
  return plugin;
}

export function pluginUpdate(id: string, patch: Partial<Pick<Plugin, 'name' | 'description' | 'instruction' | 'template'>>): boolean {
  const store = readStore();
  const plugin = store.custom.find((p) => p.id === id);
  if (!plugin) return false;
  if (patch.name !== undefined) plugin.name = patch.name.trim().slice(0, 60) || plugin.name;
  if (patch.description !== undefined) plugin.description = patch.description.trim().slice(0, 160);
  if (patch.instruction !== undefined) plugin.instruction = patch.instruction.trim().slice(0, 1000);
  if (patch.template !== undefined) plugin.template = patch.template || 'all';
  writeStore(store);
  return true;
}

export function pluginDelete(id: string): void {
  const store = readStore();
  store.custom = store.custom.filter((p) => p.id !== id);
  writeStore(store);
}

export function pluginTemplateLabel(template: string): string {
  return PLUGIN_TEMPLATE_FILTERS.find((t) => t.value === template)?.label || 'All templates';
}

/** Instructions of enabled plugins that match the active template. */
export function pluginInstructions(plugins: Plugin[], template: string): string[] {
  return plugins
    .filter((p) => p.enabled && (p.template === 'all' || p.template === template))
    .map((p) => p.instruction.trim())
    .filter(Boolean);
}
