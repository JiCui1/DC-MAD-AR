import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, uploadFile } from "./client";
import type {
  Asset,
  Marker,
  ProjectDetail,
  ProjectSummary,
  SaveProjectRequest,
  Usage,
} from "./types";

export const projectKeys = {
  all: ["projects"] as const,
  list: () => [...projectKeys.all, "list"] as const,
  detail: (id: string) => [...projectKeys.all, "detail", id] as const,
  usage: () => ["usage"] as const,
};

/** Project count and storage used, against the account's limits. */
export function useUsage() {
  return useQuery({
    queryKey: projectKeys.usage(),
    queryFn: ({ signal }) => api<Usage>("/usage", { signal }),
  });
}

/** Refreshes the dashboard list and the usage numbers after a change that affects both. */
function invalidateListAndUsage(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: projectKeys.list() }),
    qc.invalidateQueries({ queryKey: projectKeys.usage() }),
  ]);
}

export function useMarkers() {
  return useQuery({
    queryKey: ["markers"],
    queryFn: ({ signal }) => api<Marker[]>("/markers", { signal }),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useProjects() {
  return useQuery({
    queryKey: projectKeys.list(),
    queryFn: ({ signal }) => api<ProjectSummary[]>("/projects", { signal }),
  });
}

export function useProject(id: string) {
  return useQuery({
    queryKey: projectKeys.detail(id),
    queryFn: ({ signal }) => api<ProjectDetail>(`/projects/${id}`, { signal }),
  });
}

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (title: string) =>
      api<ProjectDetail>("/projects", { method: "POST", body: { title } }),
    onSuccess: (p) => {
      qc.setQueryData(projectKeys.detail(p.id), p);
      return invalidateListAndUsage(qc);
    },
  });
}

export function useDeleteProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/projects/${id}`, { method: "DELETE" }),
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: projectKeys.detail(id) });
      return invalidateListAndUsage(qc);
    },
  });
}

export function useSaveProject(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (doc: SaveProjectRequest) =>
      api<ProjectDetail>(`/projects/${id}`, { method: "PUT", body: doc }),
    onSuccess: (p) => {
      qc.setQueryData(projectKeys.detail(id), p);
      return qc.invalidateQueries({ queryKey: projectKeys.list() });
    },
  });
}

export function useUploadAsset(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ file, onProgress }: { file: File; onProgress?: (f: number) => void }) =>
      uploadFile<Asset>(`/projects/${projectId}/assets`, file, onProgress),
    onSuccess: (asset) => {
      qc.setQueryData<ProjectDetail>(projectKeys.detail(projectId), (p) =>
        p ? { ...p, assets: [...p.assets, asset] } : p,
      );
      return invalidateListAndUsage(qc);
    },
  });
}

export function useDeleteAsset(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (assetId: string) =>
      api<void>(`/projects/${projectId}/assets/${assetId}`, { method: "DELETE" }),
    onSuccess: (_d, assetId) => {
      // The server also deletes anchors that used the asset.
      qc.setQueryData<ProjectDetail>(projectKeys.detail(projectId), (p) =>
        p
          ? {
              ...p,
              assets: p.assets.filter((a) => a.id !== assetId),
              anchors: p.anchors.filter((a) => a.assetId !== assetId),
            }
          : p,
      );
      return invalidateListAndUsage(qc);
    },
  });
}

/** Replaces the project's preview PNG, or removes it when given null. */
export function useUpdateThumbnail(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (png: Blob | null) => {
      const path = `/projects/${projectId}/thumbnail`;
      if (!png) {
        await api<void>(path, { method: "DELETE" });
        return null;
      }
      const res = await api<{ thumbnailUrl: string | null }>(path, { method: "PUT", body: png });
      return res.thumbnailUrl;
    },
    onSuccess: (thumbnailUrl) => {
      qc.setQueryData<ProjectDetail>(projectKeys.detail(projectId), (p) =>
        p ? { ...p, thumbnailUrl } : p,
      );
      return qc.invalidateQueries({ queryKey: projectKeys.list() });
    },
  });
}
