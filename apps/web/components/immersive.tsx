import { PROVIDER_NAME, type ListingExtras } from '@repo/core/media';
import { pausedConsumerSkills } from '@repo/core/consumer-skills/catalog';
import { DetailSection } from './listing-detail';
import { HideIfSkillOff } from './hide-if-skill-off';
import { Icon } from './icons';

/**
 * Immersive Property AI on a listing (ADR 0080, C9 decisions 2–3; mock docs/mocks/consumer-media-land.html#immersive):
 * the agent's floorplans, video and 3D tour as they published them, as links. Nothing renders when the listing has none.
 */
export function Immersive({ extras }: { extras: ListingExtras | null }) {
  if (!extras || pausedConsumerSkills().has('immersive')) return null;
  const { floorplans, videos, tours } = extras;
  if (!floorplans.length && !videos.length && !tours.length) return null;
  return (
    <HideIfSkillOff skill="immersive">
      <DetailSection id="floorplan" title="Floorplans and tours">
        {/* As the design: one link per item. The player opens on the provider's own page, so nothing third-party loads until clicked. */}
        <ul className="m-0 mt-3 grid list-none gap-2 p-0">
          {[
            ...floorplans.map((f, i) => ({ key: f.id, href: f.url, label: floorplans.length > 1 ? `Floorplan ${i + 1}` : 'Floorplan' })),
            ...videos.map((v) => ({ key: v.mediaId, href: v.embed, label: `Video · ${PROVIDER_NAME[v.provider]}` })),
            ...tours.map((t) => ({ key: t.mediaId, href: t.embed, label: `3D tour · ${PROVIDER_NAME[t.provider]}` })),
          ].map((m) => (
            <li key={m.key}>
              <a href={m.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-body-md text-info hover:underline">
                <Icon name="floorplan" className="size-[18px]" />
                {m.label}
              </a>
            </li>
          ))}
        </ul>
      </DetailSection>
    </HideIfSkillOff>
  );
}
