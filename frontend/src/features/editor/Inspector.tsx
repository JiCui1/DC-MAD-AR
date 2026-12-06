import { useEffect, useId, useState } from "react";
import type { Asset, Marker, Vec3 } from "../../api/types";
import { Button } from "../../components/ui";
import { type DraftAnchor, ONE, type TransformPatch, ZERO } from "./editorState";

interface InspectorProps {
  anchor: DraftAnchor;
  anchors: DraftAnchor[];
  assets: Asset[];
  markers: Marker[];
  onChange: (patch: TransformPatch) => void;
}

/** Numeric controls for the selected anchor. Mirrors the 3D gizmo. */
export function Inspector({ anchor, anchors, assets, markers, onChange }: InspectorProps) {
  const usedMarkers = new Set(anchors.filter((a) => a.key !== anchor.key).map((a) => a.marker));
  const modelId = useId();
  const markerId = useId();

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div>
          <label htmlFor={modelId} className="block text-xs font-medium text-zinc-600">
            Model
          </label>
          <select
            id={modelId}
            className="mt-1 h-9 w-full rounded-md border border-zinc-300 bg-white px-2 text-sm"
            value={anchor.assetId}
            onChange={(e) => onChange({ assetId: e.target.value, needsFit: true })}
          >
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.filename}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={markerId} className="block text-xs font-medium text-zinc-600">
            Marker
          </label>
          <select
            id={markerId}
            className="mt-1 h-9 w-full rounded-md border border-zinc-300 bg-white px-2 text-sm"
            value={anchor.marker}
            onChange={(e) => onChange({ marker: e.target.value })}
          >
            {markers.map((m) => (
              <option key={m.id} value={m.id} disabled={usedMarkers.has(m.id)}>
                {m.name}
                {usedMarkers.has(m.id) ? " (in use)" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      <VecField
        label="Position"
        unit="marker widths"
        value={anchor.position}
        step={0.05}
        onChange={(position) => onChange({ position })}
      />
      <VecField
        label="Rotation"
        unit="degrees"
        value={anchor.rotation}
        step={5}
        min={-360}
        max={360}
        onChange={(rotation) => onChange({ rotation })}
      />
      <VecField
        label="Scale"
        value={anchor.scale}
        step={0.05}
        min={0.001}
        onChange={(scale) => onChange({ scale })}
      />

      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="sm"
          className="flex-1"
          onClick={() => onChange({ needsFit: true })}
        >
          Fit to marker
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="flex-1"
          onClick={() => onChange({ position: ZERO, rotation: ZERO, scale: ONE })}
        >
          Reset
        </Button>
      </div>
    </div>
  );
}

interface VecFieldProps {
  label: string;
  unit?: string;
  value: Vec3;
  step: number;
  min?: number;
  max?: number;
  onChange: (v: Vec3) => void;
}

function VecField({ label, unit, value, step, min, max, onChange }: VecFieldProps) {
  return (
    <fieldset>
      <legend className="text-xs font-medium text-zinc-600">
        {label}
        {unit && <span className="font-normal text-zinc-400"> · {unit}</span>}
      </legend>
      <div className="mt-1 grid grid-cols-3 gap-1.5">
        {(["x", "y", "z"] as const).map((axis) => (
          <NumberInput
            key={axis}
            axis={axis}
            value={value[axis]}
            step={step}
            min={min}
            max={max}
            onCommit={(n) => onChange({ ...value, [axis]: n })}
          />
        ))}
      </div>
    </fieldset>
  );
}

const axisColor = { x: "text-red-500", y: "text-emerald-600", z: "text-blue-500" };

/**
 * A number box that lets the user type freely ("-", "0.", "") and commits
 * every complete, clamped number as they type. While focused it never
 * overwrites what the user is typing.
 */
function NumberInput({
  axis,
  value,
  step,
  min,
  max,
  onCommit,
}: {
  axis: "x" | "y" | "z";
  value: number;
  step: number;
  min?: number;
  max?: number;
  onCommit: (n: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);

  function onTextChange(raw: string) {
    setText(raw);
    if (!/^-?(\d+\.?\d*|\.\d+)$/.test(raw.trim())) return;
    const n = Math.min(
      max ?? Number.POSITIVE_INFINITY,
      Math.max(min ?? Number.NEGATIVE_INFINITY, Number(raw)),
    );
    if (n !== value) onCommit(n);
  }

  return (
    <label className="flex h-8 items-center rounded-md border border-zinc-300 bg-white pl-2 text-sm focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20">
      <span className={`w-3 text-xs font-semibold uppercase ${axisColor[axis]}`}>{axis}</span>
      <input
        type="number"
        inputMode="decimal"
        aria-label={axis}
        className="w-full min-w-0 bg-transparent px-1 tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        value={text}
        step={step}
        min={min}
        max={max}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onTextChange(e.target.value)}
      />
    </label>
  );
}
