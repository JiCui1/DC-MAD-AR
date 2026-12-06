import type { Asset, Marker } from "../../api/types";
import { MarkerImage } from "../../components/MarkerImage";
import { cx } from "../../components/ui";
import { TrashIcon } from "./AssetLibrary";
import type { DraftAnchor } from "./editorState";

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
    <section aria-labelledby="anchors-heading">
      <h2
        id="anchors-heading"
        className="text-xs font-semibold tracking-wide text-zinc-500 uppercase"
      >
        Placed on markers
      </h2>
      {anchors.length === 0 ? (
        <p className="mt-2 text-xs text-zinc-500">Use "Place" on a model to pin it to a marker.</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {anchors.map((a) => {
            const marker = markers.find((m) => m.id === a.marker);
            const asset = assets.find((x) => x.id === a.assetId);
            const selected = a.key === selectedKey;
            return (
              <li key={a.key}>
                <div
                  className={cx(
                    "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                    selected ? "bg-brand-50 ring-1 ring-brand-200" : "hover:bg-zinc-50",
                  )}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    aria-pressed={selected}
                    onClick={() => onSelect(a.key)}
                  >
                    {marker && (
                      <MarkerImage
                        patternUrl={marker.patternUrl}
                        size={28}
                        className="shrink-0 rounded-sm"
                      />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-zinc-800">
                        {marker?.name ?? a.marker}
                      </span>
                      <span className="block truncate text-xs text-zinc-500">
                        {asset?.filename ?? "Missing model"}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${marker?.name ?? "anchor"}`}
                    className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                    onClick={() => onRemove(a.key)}
                  >
                    <TrashIcon />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
