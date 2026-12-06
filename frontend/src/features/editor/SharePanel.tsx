import { Check, Copy, ExternalLink, Printer } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useId, useState } from "react";
import { Link } from "react-router";
import { useMe } from "@/api/auth";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";

interface SharePanelProps {
  shareUrl: string;
  published: boolean;
  hasAnchors: boolean;
  publishing: boolean;
  onPublishChange: (published: boolean) => void;
}

/** Publish toggle, share link, QR code and marker printing. Rendered inside a popover. */
export function SharePanel({
  shareUrl,
  published,
  hasAnchors,
  publishing,
  onPublishChange,
}: SharePanelProps) {
  const { data: user } = useMe();
  const [copied, setCopied] = useState(false);
  const switchId = useId();
  const canPublish = user?.emailVerified ?? false;

  async function copy() {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor={switchId}>Publish to web</Label>
          <p className="text-xs text-muted-foreground">
            {published
              ? "Anyone with the link can view this project."
              : "Only you can see this project."}
          </p>
        </div>
        <Switch
          id={switchId}
          aria-label="Published"
          checked={published}
          disabled={publishing || (!published && !canPublish)}
          onCheckedChange={onPublishChange}
        />
      </div>

      {!canPublish && !published && (
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          Confirm your email address to publish.
        </p>
      )}
      {published && !hasAnchors && (
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          Place a model on a marker so viewers have something to see.
        </p>
      )}

      {published && (
        <>
          <div className="flex justify-center rounded-lg border bg-white p-4">
            <QRCodeSVG value={shareUrl} size={148} marginSize={0} />
          </div>
          <InputGroup>
            <InputGroupInput
              readOnly
              value={shareUrl}
              aria-label="Share link"
              className="font-mono text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-xs" aria-label="Copy link" onClick={copy}>
                {copied ? <Check /> : <Copy />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <Button asChild variant="outline" className="w-full">
            <a href={shareUrl} target="_blank" rel="noreferrer">
              <ExternalLink /> Open viewer
            </a>
          </Button>
        </>
      )}

      <Separator />
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>Viewers point their camera at a printed marker.</span>
        <Button asChild variant="ghost" size="sm" className="shrink-0">
          <Link to="/markers" target="_blank">
            <Printer /> Markers
          </Link>
        </Button>
      </div>
    </div>
  );
}
