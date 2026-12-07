// Wire types for the Reflect AR API. This file mirrors backend/internal/httpapi/dto.go;
// change both together.

export interface User {
  id: string;
  email: string;
  emailVerified: boolean;
  createdAt: string;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Marker {
  id: string;
  name: string;
  patternUrl: string;
}

export interface Project {
  id: string;
  title: string;
  slug: string;
  trackingMode: "marker";
  published: boolean;
  shareUrl: string;
  /** Preview image (versioned URL), or null if none has been rendered yet. */
  thumbnailUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The account's usage against its limits (GET /api/usage). */
export interface Usage {
  projects: number;
  maxProjects: number;
  storageBytes: number;
  maxStorageBytes: number;
  maxUploadBytes: number;
  maxModelsPerProject: number;
}

export interface ProjectSummary extends Project {
  assetCount: number;
  anchorCount: number;
}

export interface Asset {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  url: string;
  createdAt: string;
}

export interface Anchor {
  id: string;
  assetId: string;
  marker: string;
  position: Vec3;
  rotation: Vec3; // Euler degrees
  scale: Vec3;
}

export interface ProjectDetail extends Project {
  assets: Asset[];
  anchors: Anchor[];
}

export interface PublicAnchor {
  id: string;
  marker: string;
  patternUrl: string;
  assetUrl: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
}

export interface PublicProject {
  title: string;
  slug: string;
  trackingMode: "marker";
  anchors: PublicAnchor[];
}

/** Anchor in a save request. `id` is optional: new anchors omit it or send a temporary one. */
export type AnchorInput = Omit<Anchor, "id"> & { id?: string };

export interface SaveProjectRequest {
  title: string;
  published: boolean;
  anchors: AnchorInput[];
}

// Errors

export type ErrorCode =
  | "validation"
  | "not_found"
  | "unauthenticated"
  | "invalid_token"
  | "email_not_verified"
  | "conflict"
  | "too_large"
  | "bad_request"
  | "rate_limited"
  | "forbidden"
  | "internal"
  | "network";

export interface ApiErrorBody {
  error: { code: ErrorCode; message: string; fields?: Record<string, string> };
}
