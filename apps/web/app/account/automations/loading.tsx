import { WebShell } from '../../../components/web-shell';
import { Bar } from '../../../components/skeletons';

/** § 10 — Automations with its text removed: back link, title, line, the two counts, then the two sections. */
export default function AutomationsLoading() {
  return (
    <WebShell account={{ signedIn: true }}>
      <main className="mx-auto w-full max-w-3xl pb-16 pt-8" aria-busy="true" aria-label="Loading your automations">
        <Bar w="7rem" h="0.875rem" />
        <div className="mt-3">
          <Bar w="10rem" h="1.875rem" />
        </div>
        <div className="mt-2">
          <Bar w="80%" h="0.9375rem" />
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2" aria-hidden>
          {[0, 1].map((i) => (
            <div key={i} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-4">
              <span className="size-10 flex-none rounded-xl bg-brand-soft" />
              <Bar w="60%" h="1.25rem" />
            </div>
          ))}
        </div>
        {[0, 1].map((i) => (
          <section key={i} className="mt-10" aria-hidden>
            <div className="flex items-center gap-3">
              <span className="size-10 flex-none rounded-xl bg-brand-soft" />
              <Bar w="14rem" h="1.25rem" />
            </div>
            <div className="mt-4 rounded-2xl border border-line bg-card p-5">
              <Bar w="50%" h="1rem" />
              <div className="mt-2">
                <Bar w="80%" h="0.875rem" />
              </div>
            </div>
          </section>
        ))}
      </main>
    </WebShell>
  );
}
