/**
 * What an agent's opening message offers to do, as the reference's lettered answers (2026-12-14). Pressing one sends
 * it, as if typed. Plain words only: the agent's figures come from the tools when it answers, never from here.
 */
const STARTERS: Record<string, readonly string[]> = {
  discovery: ['Show me homes I might like', 'Include homes not advertised for sale', 'Start from homes I have saved'],
  visual_search: ['Find homes that look like a photo on this site', 'Find a light-filled home with a big kitchen', 'What can you search by?'],
  opportunities: ['Show recent price reductions near me', 'Which homes have been listed a long time?', 'Asking prices below recent sales'],
  property_analyst: ['Explain a property from its records', 'What do the records say about one address?', 'What should I know before I inspect?'],
  suburb_insights: ['What has sold in a suburb lately?', 'Compare two suburbs for me', 'Which suburbs suit my budget?'],
  comparison: ['Compare two homes I have saved', 'Compare homes in one suburb', 'What trade-offs should I weigh?'],
  due_diligence: ['What should I check before I buy?', 'What do the records show for an address?', 'What should I ask the agent?'],
  development: ['What zone is a property in?', 'Could this block be subdivided?', 'What should I ask a town planner?'],
  affordability: ['What could I borrow?', 'Work out repayments for a price range', 'How much is stamp duty?'],
  renovation: ['What could a kitchen renovation involve?', 'What would updating a bathroom take?', 'Plan a renovation step by step'],
  inspection_planner: ['Plan my open homes for Saturday', 'Put my inspections in a sensible order', 'Add my open homes to my calendar'],
  smart_alerts: ['Tell me when a new home matches my search', 'Alert me to price drops', 'Which alerts do I have?'],
  tasks: ['Schedule a weekly search for new homes', 'Run a one-off research task', 'Which tasks do I have?'],
  immersive: ['What rooms does a floorplan show?', 'Find a home with a floorplan', 'Is there a 3D tour of a home?'],
  agent_messages: ['Ask an agent a question for me', 'Write an enquiry about a home', 'Ask when a home can be inspected'],
  nearby_places: ['What is near a home?', 'Which schools are close to an address?', 'How far is the nearest station?'],
  automation: ['Email me when a saved home changes price', 'Set up a rule for new listings', 'Which automations do I have?'],
};

const GENERIC = ['What can you do for me?', 'Show me an example', 'Where should I start?'];

export const agentStarters = (key: string): readonly string[] => STARTERS[key] ?? GENERIC;
