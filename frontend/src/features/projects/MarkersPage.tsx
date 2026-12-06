import { useMe } from "../../api/auth";
import { useMarkers } from "../../api/projects";
import { AppHeader } from "../../app/layout";
import { MarkerImage } from "../../components/MarkerImage";
import { Alert, Button, FullPageSpinner } from "../../components/ui";

/** Printable sheet of every marker. Public, so viewers can print markers too. */
export function MarkersPage() {
  const { data: markers, isPending, error } = useMarkers();
  const { data: user } = useMe();

  return (
    <div className="min-h-full">
      {user && <AppHeader />}
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="no-print mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Print markers</h1>
            <p className="mt-1 max-w-xl text-sm text-zinc-500">
              Print at 100% scale on matte paper. Keep the white margin around each marker. Bigger
              markers are detected from further away; 8–10&nbsp;cm works well on a desk.
            </p>
          </div>
          <Button onClick={() => window.print()}>Print</Button>
        </div>
        {isPending ? (
          <FullPageSpinner />
        ) : error ? (
          <Alert>Couldn't load markers.</Alert>
        ) : (
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 print:grid-cols-2">
            {markers.map((m) => (
              <figure key={m.id} className="flex break-inside-avoid flex-col items-center gap-2">
                <MarkerImage patternUrl={m.patternUrl} size={260} margin={30} label={m.name} />
                <figcaption className="text-sm font-medium text-zinc-700">{m.name}</figcaption>
              </figure>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
