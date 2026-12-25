import type { Language, Mode } from './api';

export const LANGUAGE_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'auto', label: 'Language: Auto (match my input)' },
  { value: 'english', label: 'English' },
  { value: 'tamil', label: 'தமிழ் (Tamil)' },
  { value: 'tanglish', label: 'Tanglish (Tamil + English)' },
  { value: 'hindi', label: 'हिन्दी (Hindi)' },
];

export const MODE_OPTIONS: Array<{ value: Mode; label: string; hint: string }> = [
  { value: 'quick', label: 'Quick', hint: 'Short, only the needed sections' },
  { value: 'balanced', label: 'Balanced', hint: 'Standard detailed result' },
  { value: 'expert', label: 'Expert', hint: 'Deep, with edge cases and criteria' },
];
