import type { HubAgentStatus } from '@repo/core/live-hub';
import s from './live-hub.module.css';

/** The design's status chip and progress colour for each agent state. */
export const STATUS: Record<HubAgentStatus, { label: string; chip: string; fill: string }> = {
  working: { label: 'Working', chip: s.toneOk!, fill: s.fillOk! },
  sleeping: { label: 'Sleeping', chip: s.toneQuiet!, fill: s.fillQuiet! },
  awaiting: { label: 'Awaiting Approval', chip: s.toneBlue!, fill: s.fillBlue! },
  paused: { label: 'Paused', chip: s.toneWarn!, fill: s.fillWarn! },
};
