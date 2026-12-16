'use server';

import { consumerSkill, listConsumerSkills, SCHEDULING_SKILLS } from '@repo/core/consumer-skills';
import { ensureConsumerAccount } from './account';
import { getWebDb } from './db';

/** The switches the Settings window shows, for whoever is signed in; null when nobody is. One read. */
export type SettingsSkills = { key: string; name: string; description: string; on: boolean }[];

export async function settingsSkillsAction(): Promise<SettingsSkills | null> {
  const user = await ensureConsumerAccount();
  if (!user) return null;
  const skills = await listConsumerSkills(getWebDb(), { userId: user.id });
  return skills
    .filter((s) => s.status !== 'planned')
    .map((s) => ({ key: s.key, name: s.key === 'tasks' ? 'Scheduled tasks' : consumerSkill(s.key).name, description: s.description, on: s.chosen }))
    // What runs by itself first, as it is one thing to the buyer (ADR 0122).
    .sort((a, b) => Number(SCHEDULING_SKILLS.has(b.key as never)) - Number(SCHEDULING_SKILLS.has(a.key as never)));
}
