import { useEffect, useRef } from "react";
import { drawMarker, usePattern } from "@/lib/patt";
import { cn } from "@/lib/utils";

interface MarkerImageProps {
  patternUrl: string;
  /** Rendered width/height in CSS pixels. */
  size: number;
  /** White quiet zone around the marker, in CSS pixels. */
  margin?: number;
  className?: string;
  label?: string;
}

/** Draws a printable AR marker from its .patt file. */
export function MarkerImage({ patternUrl, size, margin = 0, className, label }: MarkerImageProps) {
  const { data: grid, isError } = usePattern(patternUrl);
  const ref = useRef<HTMLCanvasElement>(null);
  const total = size + margin * 2;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !grid) return;
    // Render at device resolution (and at least 2×) so prints stay crisp.
    const scale = Math.max(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(total * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawMarker(ctx, grid, size, margin);
  }, [grid, size, margin, total]);

  if (isError) {
    return (
      <div
        className={cn(
          "flex items-center justify-center bg-muted text-xs text-muted-foreground",
          className,
        )}
        style={{ width: total, height: total }}
      >
        Unavailable
      </div>
    );
  }
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label ?? "AR marker"}
      className={cn(!grid && "animate-pulse bg-muted", className)}
      style={{ width: total, height: total }}
    />
  );
}
