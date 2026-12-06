import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { Link } from "react-router";
import { useMe } from "../../api/auth";
import { Alert, Button, buttonClass } from "../../components/ui";

interface SharePanelProps {
  shareUrl: string;
  published: boolean;
  hasAnchors: boolean;
  publishing: boolean;
  onPublishChange: (published: boolean) => void;
}

/** Publish toggle, share link, QR code and marker printing. */
export function SharePanel({
  shareUrl,
  published,
  hasAnchors,
  publishing,
  onPublishChange,
}: SharePanelProps) {
  const { data: user } = useMe();
  const [copied, setCopied] = useState(false);
  const canPublish = user?.emailVerified ?? false;

  async function copy() {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="w-80 space-y-4 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Publish</h3>
          <p className="text-xs text-zinc-500">
            {published
              ? "Anyone with the link can view this project."
              : "Only you can see this project."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={published}
          aria-label="Published"
          disabled={publishing || (!published && !canPublish)}
          onClick={() => onPublishChange(!published)}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
            published ? "bg-brand-600" : "bg-zinc-300"
          }`}
        >
          <span
            className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${
              published ? "translate-x-5.5" : "translate-x-0.5"
            }`}
          />
        </button>
      </div>

      {!canPublish && !published && (
        <Alert tone="info">Confirm your email address to publish.</Alert>
      )}
      {published && !hasAnchors && (
        <Alert tone="info">Place a model on a marker so viewers have something to see.</Alert>
      )}

      {published && (
        <>
          <div className="flex justify-center rounded-lg bg-white p-3 ring-1 ring-zinc-200">
            <QRCodeSVG value={shareUrl} size={160} marginSize={1} />
          </div>
          <div className="flex gap-2">
            <input
              readOnly
              value={shareUrl}
              aria-label="Share link"
              className="h-8 min-w-0 flex-1 rounded-md border border-zinc-300 bg-zinc-50 px-2 text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button size="sm" variant="secondary" onClick={copy}>
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <a
            href={shareUrl}
            target="_blank"
            rel="noreferrer"
            className={buttonClass("secondary", "sm", "w-full")}
          >
            Open viewer
          </a>
        </>
      )}
      <p className="text-xs text-zinc-500">
        Viewers point their phone camera at a printed marker.{" "}
        <Link to="/markers" target="_blank" className="font-medium text-brand-700 hover:underline">
          Print markers
        </Link>
      </p>
    </div>
  );
}
