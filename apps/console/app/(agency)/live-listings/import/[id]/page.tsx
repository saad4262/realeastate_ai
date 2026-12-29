import { ImportDetail } from '@/components/imports/import-detail';
import { ListingImportFrame } from '@/components/imports/import-frame';
import { requireConsoleAccess } from '../../../../../lib/require-console-access';

/** One CSV import (docs/adr/0029): its data is loaded by core, as this person. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireConsoleAccess('agency');
  const { id } = await params;
  return (
    <ListingImportFrame base="/live-listings" here="IMPORT">
      <ImportDetail id={id} listingsHref="/live-listings" framed />
    </ListingImportFrame>
  );
}
