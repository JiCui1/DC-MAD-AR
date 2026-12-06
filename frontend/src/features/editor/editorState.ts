// Editor state: a local copy of the project document that the user edits, plus
// the last saved copy (to compute "unsaved changes"). Pure functions only, so
// this file is easy to unit test (see editorState.test.ts).

import type { AnchorInput, Marker, ProjectDetail, SaveProjectRequest, Vec3 } from "../../api/types";

export interface DraftAnchor {
  /** Stable local key: the server ID for saved anchors, "new-N" for unsaved ones. */
  key: string;
  assetId: string;
  marker: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  /** Local only: scale/centre the model on the marker once it has loaded. */
  needsFit?: boolean;
}

export interface EditorDoc {
  title: string;
  published: boolean;
  anchors: DraftAnchor[];
}

export interface EditorState {
  doc: EditorDoc;
  saved: EditorDoc;
  selectedKey: string | null;
  nextTempId: number;
}

export type TransformPatch = Partial<
  Pick<DraftAnchor, "assetId" | "marker" | "position" | "rotation" | "scale" | "needsFit">
>;

export type EditorAction =
  | { type: "load"; project: ProjectDetail }
  | { type: "setTitle"; title: string }
  | { type: "setPublished"; published: boolean }
  | { type: "addAnchor"; assetId: string; marker: string }
  | { type: "removeAnchor"; key: string }
  | { type: "updateAnchor"; key: string; patch: TransformPatch }
  | { type: "select"; key: string | null }
  | { type: "assetDeleted"; assetId: string };

export const ZERO: Vec3 = { x: 0, y: 0, z: 0 };
export const ONE: Vec3 = { x: 1, y: 1, z: 1 };
const TEMP_PREFIX = "new-";

export function docFromProject(p: ProjectDetail): EditorDoc {
  return {
    title: p.title,
    published: p.published,
    anchors: p.anchors.map((a) => ({
      key: a.id,
      assetId: a.assetId,
      marker: a.marker,
      position: a.position,
      rotation: a.rotation,
      scale: a.scale,
    })),
  };
}

export function initEditorState(p: ProjectDetail): EditorState {
  const doc = docFromProject(p);
  return { doc, saved: doc, selectedKey: doc.anchors[0]?.key ?? null, nextTempId: 1 };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "load": {
      // Server state after a save. Keep the selection on the same marker
      // (markers are unique per project, and new anchors get real IDs on save).
      const doc = docFromProject(action.project);
      const selectedMarker = state.doc.anchors.find((a) => a.key === state.selectedKey)?.marker;
      const selected = doc.anchors.find((a) => a.marker === selectedMarker) ?? doc.anchors[0];
      return { ...state, doc, saved: doc, selectedKey: selected?.key ?? null };
    }
    case "setTitle":
      return withDoc(state, { ...state.doc, title: action.title });
    case "setPublished":
      return withDoc(state, { ...state.doc, published: action.published });
    case "addAnchor": {
      const key = `${TEMP_PREFIX}${state.nextTempId}`;
      const anchor: DraftAnchor = {
        key,
        assetId: action.assetId,
        marker: action.marker,
        position: ZERO,
        rotation: ZERO,
        scale: ONE,
        needsFit: true,
      };
      return {
        ...state,
        doc: { ...state.doc, anchors: [...state.doc.anchors, anchor] },
        selectedKey: key,
        nextTempId: state.nextTempId + 1,
      };
    }
    case "removeAnchor": {
      const anchors = state.doc.anchors.filter((a) => a.key !== action.key);
      const selectedKey =
        state.selectedKey === action.key ? (anchors[0]?.key ?? null) : state.selectedKey;
      return { ...state, doc: { ...state.doc, anchors }, selectedKey };
    }
    case "updateAnchor":
      return withDoc(state, {
        ...state.doc,
        anchors: state.doc.anchors.map((a) =>
          a.key === action.key ? { ...a, ...action.patch } : a,
        ),
      });
    case "select":
      return { ...state, selectedKey: action.key };
    case "assetDeleted": {
      // The server already removed the asset's anchors; mirror that in both copies.
      const drop = (d: EditorDoc) => ({
        ...d,
        anchors: d.anchors.filter((a) => a.assetId !== action.assetId),
      });
      const doc = drop(state.doc);
      const stillSelected = doc.anchors.some((a) => a.key === state.selectedKey);
      return {
        ...state,
        doc,
        saved: drop(state.saved),
        selectedKey: stillSelected ? state.selectedKey : (doc.anchors[0]?.key ?? null),
      };
    }
  }
}

function withDoc(state: EditorState, doc: EditorDoc): EditorState {
  return { ...state, doc };
}

/** The request body for PUT /api/projects/:id. */
export function toSaveRequest(doc: EditorDoc): SaveProjectRequest {
  return {
    title: doc.title,
    published: doc.published,
    anchors: doc.anchors.map(
      (a): AnchorInput => ({
        ...(a.key.startsWith(TEMP_PREFIX) ? {} : { id: a.key }),
        assetId: a.assetId,
        marker: a.marker,
        position: a.position,
        rotation: a.rotation,
        scale: a.scale,
      }),
    ),
  };
}

/** True when the document differs from the last saved version. */
export function isDirty(state: EditorState): boolean {
  return JSON.stringify(toSaveRequest(state.doc)) !== JSON.stringify(toSaveRequest(state.saved));
}

export function selectedAnchor(state: EditorState): DraftAnchor | undefined {
  return state.doc.anchors.find((a) => a.key === state.selectedKey);
}

/** First marker not used by any anchor, or undefined when all are taken. */
export function nextFreeMarker(doc: EditorDoc, markers: Marker[]): Marker | undefined {
  const used = new Set(doc.anchors.map((a) => a.marker));
  return markers.find((m) => !used.has(m.id));
}

/** Rounds to 3 decimals so gizmo output stays readable and diff-stable. */
export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function roundVec(v: Vec3): Vec3 {
  return { x: round3(v.x), y: round3(v.y), z: round3(v.z) };
}
