'use client';

import { useOptimistic, useTransition } from 'react';
import { Icon } from '../../../../components/icons';
import { setFavouriteAgentAction } from './actions';

/** The heart on an agent's card: fills the moment it is pressed; the server decides, and a refusal puts it back. */
export function FavouriteButton({ skillKey, name, favourite }: { skillKey: string; name: string; favourite: boolean }) {
  const [shown, setShown] = useOptimistic(favourite);
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      aria-pressed={shown}
      aria-label={shown ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          setShown(!shown);
          await setFavouriteAgentAction(skillKey, !shown);
        })
      }
      className={`grid size-8 cursor-pointer place-items-center rounded-full border-0 bg-card p-0 shadow-sm transition-colors hover:text-brand disabled:opacity-70 ${shown ? 'text-brand' : 'text-ink-soft'}`}
    >
      <Icon name="heart" className={`size-4 ${shown ? '[&_path]:fill-current' : ''}`} />
    </button>
  );
}
