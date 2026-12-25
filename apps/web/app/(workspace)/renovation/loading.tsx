import { WebShell } from '../../../components/web-shell';
import { portalFonts } from '../../portal-fonts';
import { Bar } from '../../../components/skeletons';

/** § 10 — the Renovation page with its text removed: title, the three steps, the form card, the plan and the quotes. */
export default function RenovationLoading() {
  return (
    <WebShell bare>
      <main data-skin="portal" data-page="tool" className={`${portalFonts} min-h-screen bg-canvas px-6 pb-16 pt-6 text-[14px]`} aria-busy="true" aria-label="Loading the renovation planner">
        <div className="mx-auto w-full max-w-[920px]">
        <Bar w="14rem" h="2.25rem" />
        <div className="mt-2">
          <Bar w="60%" h="1rem" />
        </div>
        <div className="mt-5 grid grid-cols-3 gap-2" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[3.25rem] rounded-xl border border-line bg-card" />
          ))}
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]" aria-hidden>
          <div className="h-[28rem] rounded-xl border border-line bg-card p-5">
            <Bar w="40%" h="0.875rem" />
            <div className="mt-3">
              <Bar w="100%" h="8rem" />
            </div>
          </div>
          <div>
            {[9, 6].map((h, i) => (
              <div key={i} className="mb-4 rounded-xl border border-line bg-card p-5" style={{ height: `${h}rem` }}>
                <Bar w="30%" h="0.75rem" />
              </div>
            ))}
          </div>
        </div>
      </div>
      </main>
    </WebShell>
  );
}
