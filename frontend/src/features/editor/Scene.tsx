// The 3D editing canvas. Shows the selected anchor's model standing on its
// marker exactly as the AR viewer will place it: the marker is a 1×1 square in
// the XZ plane, +Y points up out of the marker, rotations are Euler XYZ degrees.

import { Grid, OrbitControls, TransformControls, useGLTF } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useTheme } from "next-themes";
import { Component, type ReactNode, Suspense, useEffect, useMemo, useState } from "react";
import { Box3, CanvasTexture, type Group, MathUtils, SRGBColorSpace, Vector3 } from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { Vec3 } from "@/api/types";
import { markerCanvas, usePattern } from "@/lib/patt";
import { roundVec, type TransformPatch } from "./editorState";

export type GizmoMode = "translate" | "rotate" | "scale";

interface SceneProps {
  modelUrl?: string;
  patternUrl?: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  needsFit: boolean;
  mode: GizmoMode;
  onChange: (patch: TransformPatch) => void;
}

const gridColors = {
  light: { cell: "#e2e3ea", section: "#b9bbc9" },
  dark: { cell: "#2a2b38", section: "#454760" },
};

export function Scene(props: SceneProps) {
  const { resolvedTheme } = useTheme();
  const grid = gridColors[resolvedTheme === "light" ? "light" : "dark"];
  return (
    <Canvas
      frameloop="demand"
      camera={{ position: [1.8, 1.6, 2.2], fov: 45, near: 0.01, far: 200 }}
      dpr={[1, 2]}
    >
      <hemisphereLight args={["#ffffff", "#bbbbbb", 1.2]} />
      <directionalLight position={[3, 5, 2]} intensity={1.6} />
      <MarkerPlane patternUrl={props.patternUrl} />
      <Grid
        infiniteGrid
        cellSize={0.1}
        sectionSize={1}
        cellColor={grid.cell}
        sectionColor={grid.section}
        fadeDistance={14}
        position={[0, -0.002, 0]}
      />
      {props.modelUrl && (
        <ModelErrorBoundary key={props.modelUrl}>
          <Suspense fallback={<LoadingCube />}>
            <EditableModel {...props} modelUrl={props.modelUrl} />
          </Suspense>
        </ModelErrorBoundary>
      )}
      <OrbitControls makeDefault target={[0, 0.3, 0]} maxDistance={40} />
    </Canvas>
  );
}

function EditableModel({
  modelUrl,
  position,
  rotation,
  scale,
  needsFit,
  mode,
  onChange,
}: SceneProps & { modelUrl: string }) {
  const gltf = useGLTF(modelUrl);
  const [group, setGroup] = useState<Group | null>(null);
  const object = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);

  // Bounds of the untransformed model, for "fit to marker".
  const bounds = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    return new Box3().setFromObject(gltf.scene);
  }, [gltf.scene]);

  useEffect(() => {
    if (needsFit) onChange({ ...fitToMarker(bounds), needsFit: false });
  }, [needsFit, bounds, onChange]);

  function commit() {
    if (!group) return;
    onChange({
      position: roundVec(group.position),
      rotation: roundVec({
        x: MathUtils.radToDeg(group.rotation.x),
        y: MathUtils.radToDeg(group.rotation.y),
        z: MathUtils.radToDeg(group.rotation.z),
      }),
      scale: roundVec(group.scale),
    });
  }

  return (
    <>
      <group
        ref={setGroup}
        position={[position.x, position.y, position.z]}
        rotation={[
          MathUtils.degToRad(rotation.x),
          MathUtils.degToRad(rotation.y),
          MathUtils.degToRad(rotation.z),
        ]}
        scale={[scale.x, scale.y, scale.z]}
      >
        <primitive object={object} />
      </group>
      {group && <TransformControls object={group} mode={mode} size={0.8} onMouseUp={commit} />}
    </>
  );
}

/** Uniform scale + offset so the model fits within the marker and stands on it. */
export function fitToMarker(bounds: Box3): Pick<TransformPatch, "position" | "scale" | "rotation"> {
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(maxDim) || maxDim <= 0) return {};
  const s = 1 / maxDim;
  return {
    scale: roundVec({ x: s, y: s, z: s }),
    position: roundVec({ x: -center.x * s, y: -bounds.min.y * s, z: -center.z * s }),
    rotation: { x: 0, y: 0, z: 0 },
  };
}

function MarkerPlane({ patternUrl }: { patternUrl?: string }) {
  const { data: grid } = usePattern(patternUrl);
  const texture = useMemo(() => {
    if (!grid) return null;
    const t = new CanvasTexture(markerCanvas(grid, 512));
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [grid]);
  useEffect(() => () => texture?.dispose(), [texture]);

  return (
    <group rotation={[-Math.PI / 2, 0, 0]}>
      {/* the sheet of paper around the marker */}
      <mesh position={[0, 0, -0.001]}>
        <planeGeometry args={[1.5, 1.5]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
      <mesh>
        <planeGeometry args={[1, 1]} />
        {texture ? <meshBasicMaterial map={texture} /> : <meshBasicMaterial color="#27272a" />}
      </mesh>
    </group>
  );
}

function LoadingCube() {
  return (
    <mesh position={[0, 0.15, 0]}>
      <boxGeometry args={[0.3, 0.3, 0.3]} />
      <meshStandardMaterial color="#737373" wireframe />
    </mesh>
  );
}

class ModelErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) {
      return (
        <mesh position={[0, 0.15, 0]}>
          <boxGeometry args={[0.3, 0.3, 0.3]} />
          <meshStandardMaterial color="#dc2626" wireframe />
        </mesh>
      );
    }
    return this.props.children;
  }
}
