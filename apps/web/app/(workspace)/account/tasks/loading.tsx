import { Bar } from '../../../../components/skeletons';

/** § 10 — Scheduled tasks with its text removed: title, tabs, the New task box, then cards in the page's own grid. */
export default function TasksLoading() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-2 sm:px-8 lg:pt-8" aria-busy="true" aria-label="Loading your tasks">
      <Bar w="10rem" h="1.75rem" />
      <div className="mt-6">
        <Bar w="12rem" h="1.5rem" />
      </div>
      <div className="mb-6 mt-6 rounded-xl border border-line bg-card p-4" aria-hidden>
        <Bar w="6rem" h="1rem" />
        <div className="mt-2">
          <Bar w="60%" h="0.8125rem" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <section key={i} className="rounded-xl border border-line bg-card p-4" aria-hidden>
            <Bar w="50%" h="1rem" />
            <div className="mt-3">
              <Bar w="80%" h="0.8125rem" />
            </div>
            <div className="mt-3">
              <Bar w="65%" h="0.75rem" />
            </div>
            <div className="mt-4">
              <Bar w="100%" h="2rem" />
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
