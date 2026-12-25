import { POPUP_METADATA, toPopup } from '../to-popup';

export const metadata = POPUP_METADATA;

/** Opens the sign-in popup over the home page (see ../to-popup.ts). */
export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return toPopup('signup', searchParams);
}
