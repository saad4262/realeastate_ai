import type { GlyphName, IconName } from './icons';

/** Each skill's icon, in the sidebar and on the Agents page. A plain module: a server page cannot read a client one's objects. */
const AGENT_ICONS: Record<string, IconName> = {
  property_search: 'search',
  property_analyst: 'home',
  comparison: 'dots',
  property_monitor: 'chart',
  suburb_insights: 'pin',
  nearby_places: 'pin',
  due_diligence: 'doc',
  development: 'land',
  affordability: 'bolt',
  renovation: 'home',
  inspection_planner: 'calendar',
  inspection_notes: 'doc',
  immersive: 'gallery',
  discovery: 'eye',
  visual_search: 'gallery',
  opportunities: 'bolt',
  smart_alerts: 'bell',
  tasks: 'hub',
  automation: 'bolt',
  buyer_assistant: 'bot',
  personal_profile: 'user',
  agent_messages: 'mail',
};

export const agentIcon = (key: string): IconName => AGENT_ICONS[key] ?? 'sparkle';

/** The reference's own symbol where it has one, for the sidebar. */
const AGENT_GLYPHS: Record<string, GlyphName> = { comparison: 'apps', property_monitor: 'newsstand', property_search: 'search' };
export const agentGlyph = (key: string): GlyphName | null => AGENT_GLYPHS[key] ?? null;
