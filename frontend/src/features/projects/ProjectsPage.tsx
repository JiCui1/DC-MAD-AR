import { Link, useNavigate } from "react-router";
import { errorMessage } from "../../api/client";
import { useCreateProject, useDeleteProject, useProjects } from "../../api/projects";
import type { ProjectSummary } from "../../api/types";
import { Alert, Button, Card, FullPageSpinner } from "../../components/ui";
import { formatRelative } from "../../lib/format";

export function ProjectsPage() {
  const { data: projects, isPending, error } = useProjects();
  const create = useCreateProject();
  const navigate = useNavigate();

  function onCreate() {
    create.mutate("", { onSuccess: (p) => navigate(`/projects/${p.id}`) });
  }

  return (
    <div>
      <div className="mb-8 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Your projects</h1>
        <Button onClick={onCreate} loading={create.isPending}>
          New project
        </Button>
      </div>
      {create.isError && (
        <div className="mb-4">
          <Alert>{errorMessage(create.error)}</Alert>
        </div>
      )}
      {isPending ? (
        <FullPageSpinner />
      ) : error ? (
        <Alert>{errorMessage(error)}</Alert>
      ) : projects.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <h2 className="text-lg font-semibold">No projects yet</h2>
          <p className="max-w-sm text-sm text-zinc-500">
            A project is one AR experience: a set of 3D models, each pinned to a printable marker.
          </p>
          <Button onClick={onCreate} loading={create.isPending} className="mt-2">
            Create your first project
          </Button>
        </Card>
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

  function onDelete() {
    if (
      window.confirm(`Delete "${p.title}"? Its models will be removed too. This can't be undone.`)
    ) {
      del.mutate(p.id);
    }
  }

  return (
    <li>
      <Card className="group relative flex h-full flex-col p-5 transition-shadow hover:shadow-md">
        <div className="flex items-start justify-between gap-2">
          <h2 className="truncate font-semibold">
            <Link to={`/projects/${p.id}`} className="after:absolute after:inset-0">
              {p.title}
            </Link>
          </h2>
          <span
            className={
              p.published
                ? "shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700"
                : "shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600"
            }
          >
            {p.published ? "Published" : "Draft"}
          </span>
        </div>
        <p className="mt-2 text-sm text-zinc-500">
          {p.assetCount} {p.assetCount === 1 ? "model" : "models"} · {p.anchorCount}{" "}
          {p.anchorCount === 1 ? "marker" : "markers"}
        </p>
        <div className="mt-auto flex items-center justify-between pt-6 text-xs text-zinc-400">
          <span>Edited {formatRelative(p.updatedAt)}</span>
          <Button
            variant="ghost"
            size="sm"
            className="relative z-10 text-red-600 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
            loading={del.isPending}
            onClick={onDelete}
          >
            Delete
          </Button>
        </div>
        {del.isError && <p className="mt-2 text-xs text-red-600">{errorMessage(del.error)}</p>}
      </Card>
    </li>
  );
}
