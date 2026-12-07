import { Box, ExternalLink, Link2, MoreHorizontal, PencilLine, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { useCreateProject, useDeleteProject, useProjects, useUsage } from "@/api/projects";
import type { ProjectSummary, Usage } from "@/api/types";
import { ConfirmDialog } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { formatBytes, formatRelative } from "@/lib/format";
import { Notice } from "../auth/shared";

export function ProjectsPage() {
  const { data: projects, isPending, error } = useProjects();
  const { data: usage } = useUsage();
  const create = useCreateProject();
  const atLimit = usage !== undefined && usage.projects >= usage.maxProjects;
  const navigate = useNavigate();

  function onCreate() {
    create.mutate("", {
      onSuccess: (p) => navigate(`/projects/${p.id}`),
      onError: (err) => toast.error(errorMessage(err)),
    });
  }

  const newButton = (label: string) => (
    <Button onClick={onCreate} disabled={create.isPending || atLimit}>
      {create.isPending ? <Spinner /> : <Plus />}
      {label}
    </Button>
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Each project is one AR experience: 3D models pinned to printable markers.
          </p>
          {usage && <UsageLine usage={usage} />}
        </div>
        {projects && projects.length > 0 && (
          <div className="flex flex-col items-end gap-1.5">
            {newButton("New project")}
            {atLimit && (
              <p className="text-xs text-muted-foreground">
                Project limit reached. Delete one to create another.
              </p>
            )}
          </div>
        )}
      </div>

      {isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-52 rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <Notice tone="error">{errorMessage(error)}</Notice>
      ) : projects.length === 0 ? (
        <Empty className="border border-dashed bg-background">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Box />
            </EmptyMedia>
            <EmptyTitle>No projects yet</EmptyTitle>
            <EmptyDescription>
              Upload a 3D model, pin it to a marker, and share it as an AR experience.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{newButton("Create your first project")}</EmptyContent>
        </Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ProjectCard({ project: p }: { project: ProjectSummary }) {
  const del = useDeleteProject();
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function copyLink() {
    await navigator.clipboard.writeText(p.shareUrl);
    toast.success("Share link copied");
  }

  return (
    <li>
      <Card className="group relative gap-0 overflow-hidden p-0 transition-shadow hover:shadow-md">
        <div className="flex aspect-[16/9] items-center justify-center overflow-hidden border-b bg-linear-to-b from-muted/20 to-muted/70 text-muted-foreground">
          {p.thumbnailUrl ? (
            <img
              src={p.thumbnailUrl}
              alt=""
              loading="lazy"
              className="size-full object-contain transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <Box className="size-10 stroke-1 transition-transform group-hover:scale-105" />
          )}
        </div>
        <div className="flex flex-col gap-1.5 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="truncate font-medium">
              <Link to={`/projects/${p.id}`} className="after:absolute after:inset-0">
                {p.title}
              </Link>
            </h2>
            <StatusBadge published={p.published} />
          </div>
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>
              {p.assetCount} {p.assetCount === 1 ? "model" : "models"} · {p.anchorCount}{" "}
              {p.anchorCount === 1 ? "marker" : "markers"} · {formatRelative(p.updatedAt)}
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="relative z-10 -mr-1"
                  aria-label={`Actions for ${p.title}`}
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem asChild>
                  <Link to={`/projects/${p.id}`}>
                    <PencilLine /> Open editor
                  </Link>
                </DropdownMenuItem>
                {p.published && (
                  <>
                    <DropdownMenuItem onSelect={copyLink}>
                      <Link2 /> Copy share link
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <a href={p.shareUrl} target="_blank" rel="noreferrer">
                        <ExternalLink /> Open viewer
                      </a>
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirmOpen(true)}>
                  <Trash2 /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </Card>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete "${p.title}"?`}
        description="The project and its uploaded models will be permanently deleted. Anyone with the share link will lose access."
        confirmLabel="Delete project"
        onConfirm={() =>
          del.mutate(p.id, {
            onSuccess: () => toast.success(`Deleted "${p.title}"`),
            onError: (err) => toast.error(errorMessage(err)),
          })
        }
      />
    </li>
  );
}

/** "2 of 3 projects · 140 MB of 250 MB used", in amber once a limit is reached. */
function UsageLine({ usage }: { usage: Usage }) {
  const full = (used: number, max: number) =>
    used >= max ? "font-medium text-amber-700 dark:text-amber-400" : undefined;
  return (
    <p className="mt-2 font-mono text-xs text-muted-foreground">
      <span className={full(usage.projects, usage.maxProjects)}>
        {usage.projects} of {usage.maxProjects} projects
      </span>
      {" · "}
      <span className={full(usage.storageBytes, usage.maxStorageBytes)}>
        {formatBytes(usage.storageBytes)} of {formatBytes(usage.maxStorageBytes)} used
      </span>
    </p>
  );
}

/** Live projects get a green "Published" pill; drafts a neutral grey one. */
function StatusBadge({ published }: { published: boolean }) {
  return published ? (
    <Badge className="shrink-0 gap-1.5 border-emerald-600/20 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/20 dark:text-emerald-400">
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      Published
    </Badge>
  ) : (
    <Badge variant="secondary" className="shrink-0 gap-1.5 text-muted-foreground">
      <span className="size-1.5 rounded-full bg-current opacity-60" aria-hidden />
      Draft
    </Badge>
  );
}
