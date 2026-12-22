import { hubWorkforce } from '@repo/core/live-hub';
import { WorkforcePage } from '@/components/live-hub/workforce';
import s from '@/components/live-hub/live-hub.module.css';
import { getConsoleDb } from '@/lib/db';
import { requireConsoleAccess } from '@/lib/require-console-access';

export const dynamic = 'force-dynamic';

/** LIVE HUB → Your AI Workforce (mock ai-workforce-2.html): the six agents from today's events and the switches. */
export default async function LiveHubWorkforce() {
  const { actor } = await requireConsoleAccess('agency');
  const now = new Date();
  const workforce = await hubWorkforce(getConsoleDb(), actor, now);
  return (
    <div className={s.content}>
      {workforce ? (
        <WorkforcePage agents={workforce.agents} now={now} timeZone={workforce.timeZone} mayPause={workforce.mayPause} />
      ) : (
        <>
          <div className={s.pageHeadText}>
            <h1 className={s.h1}>Your AI Workforce</h1>
          </div>
          <div className={s.panel}>
            <p className={s.empty}>Your role does not show the agency&apos;s automatic work.</p>
          </div>
        </>
      )}
    </div>
  );
}
