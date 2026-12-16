/**
 * What an agent's opening message offers to do, as the reference's lettered answers (2026-12-14). Pressing one sends
 * it, as if typed. Plain words only: the agent's figures come from the tools when it answers, never from here.
 */
const STARTERS: Record<string, readonly string[]> = {
  // New search itself, in a chat reopened without its last offers.
  guide: ['What sold in a suburb lately?', 'What could I borrow?', 'Show me homes I might like'],
  discovery: ['Show me homes I might like', 'Include homes not advertised for sale', 'Every morning at 6, send me the new homes in a suburb'],
  visual_search: ['Find homes that look like a photo on this site', 'Find a light-filled home with a big kitchen', 'What can you search by?'],
  opportunities: ['Show recent price reductions near me', 'Which homes have been listed a long time?', 'Asking prices below recent sales'],
  property_analyst: ['Explain a property from its records', 'What do the records say about one address?', 'What should I know before I inspect?'],
  suburb_insights: ['What has sold in a suburb lately?', 'Compare two suburbs for me', 'Every Monday, tell me what sold in a suburb'],
  comparison: ['Compare two homes I have saved', 'Compare homes in one suburb', 'What trade-offs should I weigh?'],
  due_diligence: ['What should I check before I buy?', 'What do the records show for an address?', 'What should I ask the agent?'],
  development: ['What zone is a property in?', 'Could this block be subdivided?', 'What should I ask a town planner?'],
  affordability: ['What could I borrow?', 'Work out repayments for a price range', 'How much is stamp duty?'],
  renovation: ['What could a kitchen renovation involve?', 'What would updating a bathroom take?', 'Plan a renovation step by step'],
  inspection_planner: ['Plan my open homes for Saturday', 'Put my inspections in a sensible order', 'Add my open homes to my calendar'],
  tasks: ['Every Monday at 7 am, send me the new homes in a suburb', 'Every Friday, compare the 5 cheapest homes in a suburb and tell me what sold there', 'Tell me when a home on my shortlist drops its price'],
  immersive: ['What rooms does a floorplan show?', 'Find a home with a floorplan', 'Is there a 3D tour of a home?'],
  agent_messages: ['Ask an agent a question for me', 'Write an enquiry about a home', 'Ask when a home can be inspected'],
  nearby_places: ['What is near a home?', 'Which schools are close to an address?', 'How far is the nearest station?'],
  property_monitor: ['What has changed at the addresses I watch?', 'Watch an address for me', 'Tell me when a watched address changes price'],
  inspection_notes: ['Which homes do I have notes on?', 'Where do I add notes from an inspection?', 'How do I get a summary of my notes?'],
  personal_profile: ['What do you know about what I like?', 'Where does my profile come from?', 'How do I change it?'],
};

const GENERIC = ['What can you do for me?', 'Show me an example', 'Where should I start?'];

export const agentStarters = (key: string): readonly string[] => STARTERS[key] ?? GENERIC;
