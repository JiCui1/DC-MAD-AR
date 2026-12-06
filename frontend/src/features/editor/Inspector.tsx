import { RotateCcw, Scan } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { Asset, Marker, Vec3 } from "@/api/types";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { type DraftAnchor, ONE, type TransformPatch, ZERO } from "./editorState";
import { PanelSection } from "./PanelSection";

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
    <div className="flex flex-col gap-6">
      <PanelSection title="Placement">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={modelId} className="text-xs text-muted-foreground">
              Model
            </Label>
            <Select
              value={anchor.assetId}
              onValueChange={(assetId) => onChange({ assetId, needsFit: true })}
            >
              <SelectTrigger id={modelId} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {assets.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.filename}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={markerId} className="text-xs text-muted-foreground">
              Marker
            </Label>
            <Select value={anchor.marker} onValueChange={(marker) => onChange({ marker })}>
              <SelectTrigger id={markerId} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {markers.map((m) => (
                  <SelectItem key={m.id} value={m.id} disabled={usedMarkers.has(m.id)}>
                    {m.name}
                    {usedMarkers.has(m.id) && (
                      <span className="text-muted-foreground">(in use)</span>
                    )}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </PanelSection>

      <Separator />

      <PanelSection title="Transform">
        <div className="flex flex-col gap-4">
          <VecField
            label="Position"
            hint="marker widths"
            value={anchor.position}
            step={0.05}
            onChange={(position) => onChange({ position })}
          />
          <VecField
            label="Rotation"
            hint="degrees"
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
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" onClick={() => onChange({ needsFit: true })}>
              <Scan /> Fit to marker
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onChange({ position: ZERO, rotation: ZERO, scale: ONE })}
            >
              <RotateCcw /> Reset
            </Button>
          </div>
        </div>
      </PanelSection>
    </div>
  );
}

interface VecFieldProps {
  label: string;
  hint?: string;
  value: Vec3;
  step: number;
  min?: number;
  max?: number;
  onChange: (v: Vec3) => void;
}

function VecField({ label, hint, value, step, min, max, onChange }: VecFieldProps) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{label}</span>
        {hint && <span> · {hint}</span>}
      </legend>
      <div className="grid grid-cols-3 gap-1.5">
        {(["x", "y", "z"] as const).map((axis) => (
          <NumberInput
            key={axis}
            label={`${label} ${axis}`}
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

const axisColor = {
  x: "text-red-500 dark:text-red-400",
  y: "text-emerald-600 dark:text-emerald-400",
  z: "text-blue-500 dark:text-blue-400",
};

/**
 * A number box that lets the user type freely ("-", "0.", "") and commits
 * every complete, clamped number as they type. While focused it never
 * overwrites what the user is typing.
 */
function NumberInput({
  label,
  axis,
  value,
  step,
  min,
  max,
  onCommit,
}: {
  label: string;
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
    <label
      className={cn(
        "flex h-8 items-center rounded-md border border-input bg-background pl-2 text-sm shadow-xs transition-colors",
        "focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
      )}
    >
      <span className={cn("w-3 text-[11px] font-semibold uppercase", axisColor[axis])}>{axis}</span>
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        className="w-full min-w-0 bg-transparent px-1 font-mono text-[13px] tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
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
