import { Bar } from '../../../../../components/skeletons';

/** § 10 — one task with its text removed: the way back, its name and line, then the report. */
export default function TaskLoading() {
  return (
    <main className="px-4 pb-16 pt-2 sm:px-8 lg:pt-8" aria-busy="true" aria-label="Loading this task">
      <div className="mx-auto max-w-3xl">
        <Bar w="8rem" h="0.8125rem" />
        <div className="mt-3">
          <Bar w="14rem" h="1.5rem" />
        </div>
        <div className="mt-2">
          <Bar w="10rem" h="0.875rem" />
        </div>
        <section className="mt-6 rounded-2xl border border-line bg-card p-5" aria-hidden>
          <Bar w="40%" h="1rem" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="mt-4">
              <Bar w="100%" h="0.8125rem" />
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
