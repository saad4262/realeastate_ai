import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';

/** ADR 0144: the Agency & Team page's shape while it loads — header, four stat cards, a table. */
export default function Loading() {
  const bar = (width: string, height = 12) => <span style={{ display: 'block', width, height, borderRadius: 6, background: 'var(--container)' }} />;
  return (
    <div className={`${f.root} ${w.page}`} aria-busy="true" aria-label="Loading the team">
      <div className={w.head}>{bar('280px', 28)}</div>
      <div className={w.stats}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={w.stat}>
            <span className={w.statIcon} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
              {bar('60%')}
              {bar('30%', 22)}
            </div>
          </div>
        ))}
      </div>
      <div className={w.card} style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i}>{bar(`${90 - i * 8}%`)}</span>
        ))}
      </div>
    </div>
  );
}
