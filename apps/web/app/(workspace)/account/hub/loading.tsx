import { Bar } from '../../../../components/skeletons';

/** § 10 — a Property Hub tab with its text removed: the heading row, then three split cards. The tabs stay (layout). */
export default function PropertyHubLoading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="mb-3 flex items-center justify-between">
        <Bar w="10rem" h="1.25rem" />
        <Bar w="7rem" h="2rem" />
      </div>
      <div className="grid gap-3" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex overflow-hidden rounded-xl border border-line-subtle bg-card">
            <div className="grid w-48 gap-2 bg-sunken/70 p-4">
              <Bar w="40%" h="0.75rem" />
              <Bar w="80%" h="1.25rem" />
              <Bar w="60%" h="0.875rem" />
            </div>
            <div className="grid flex-1 gap-2 p-4">
              <Bar w="70%" h="1rem" />
              <Bar w="45%" h="0.875rem" />
              <Bar w="30%" h="0.875rem" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
