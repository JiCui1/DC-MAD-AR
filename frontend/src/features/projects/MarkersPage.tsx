import { Printer } from "lucide-react";
import { useMe } from "@/api/auth";
import { useMarkers } from "@/api/projects";
import { AppHeader } from "@/app/layout";
import { FullPageSpinner } from "@/components/common";
import { MarkerImage } from "@/components/MarkerImage";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Notice } from "../auth/shared";

/** Printable sheet of every marker. Public, so viewers can print markers too. */
export function MarkersPage() {
  const { data: markers, isPending, error } = useMarkers();
  const { data: user } = useMe();

  return (
    <div className="min-h-full bg-muted/30 print:bg-white">
      {user && <AppHeader />}
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="no-print mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Markers</h1>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">
              Print at 100% scale on matte paper and keep the white margin around each marker.
              Larger markers are detected from further away; 8–10&nbsp;cm works well on a desk.
            </p>
          </div>
          <Button onClick={() => window.print()}>
            <Printer /> Print
          </Button>
        </div>
        {isPending ? (
          <FullPageSpinner />
        ) : error ? (
          <Notice tone="error">Couldn't load markers.</Notice>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-2">
            {markers.map((m) => (
              <Card
                key={m.id}
                className="break-inside-avoid print:border-0 print:bg-white print:text-black print:shadow-none"
              >
                <CardContent className="flex flex-col items-center gap-3">
                  <MarkerImage patternUrl={m.patternUrl} size={220} margin={24} label={m.name} />
                  <span className="text-sm font-medium">{m.name}</span>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
