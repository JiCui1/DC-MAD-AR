import { X } from "lucide-react";
import type { Asset, Marker } from "@/api/types";
import { MarkerImage } from "@/components/MarkerImage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DraftAnchor } from "./editorState";
import { PanelSection } from "./PanelSection";

interface AnchorListProps {
  anchors: DraftAnchor[];
  assets: Asset[];
  markers: Marker[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onRemove: (key: string) => void;
}

/** The marker ↔ model pairings in the project. */
export function AnchorList({
  anchors,
  assets,
  markers,
  selectedKey,
  onSelect,
  onRemove,
}: AnchorListProps) {
  return (
    <PanelSection title={`Placed · ${anchors.length}/${markers.length}`}>
      {anchors.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Use "Place" on a model to pin it to a marker.
        </p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {anchors.map((a) => {
            const marker = markers.find((m) => m.id === a.marker);
            const asset = assets.find((x) => x.id === a.assetId);
            const selected = a.key === selectedKey;
            return (
              <li
                key={a.key}
                className={cn(
                  "group flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors",
                  selected ? "bg-muted" : "hover:bg-muted/60",
                )}
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  aria-pressed={selected}
                  onClick={() => onSelect(a.key)}
                >
                  {marker && (
                    <MarkerImage
                      patternUrl={marker.patternUrl}
                      size={32}
                      className="shrink-0 rounded-sm ring-1 ring-border"
                    />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {marker?.name ?? a.marker}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {asset?.filename ?? "Missing model"}
                    </span>
                  </span>
                </button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Remove ${marker?.name ?? "anchor"}`}
                  className="text-muted-foreground focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                  onClick={() => onRemove(a.key)}
                >
                  <X />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </PanelSection>
  );
}
