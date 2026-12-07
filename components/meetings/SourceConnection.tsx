"use client";

import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/query/api";
import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { SOURCE_LABELS, type MeetingSource } from "@/lib/meetings/sources";

const ABOUT: Record<
  MeetingSource,
  { docs: string; note: string; revokes: boolean }
> = {
  granola: {
    docs: "https://docs.granola.ai/help-center/sharing/integrations/mcp",
    note: "Transcripts need a paid Granola plan. ",
    revokes: true,
  },
  circleback: {
    docs: "https://circleback.ai/docs/mcp",
    note: "Splat asks Circleback for read access only. ",
    revokes: false,
  },
};

export function SourceConnection({
  source,
  connected,
  email,
  error,
  returnTo,
}: {
  source: MeetingSource;
  connected: boolean;
  email: string | null;
  error: string | null;
  returnTo: string;
}) {
  const router = useRouter();
  const label = SOURCE_LABELS[source];
  const disconnect = useMutation({
    mutationFn: () =>
      apiFetch(`/api/sources/${source}/connection`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(
        `${label} disconnected`,
        ABOUT[source].revokes
          ? undefined
          : {
              description: `Splat forgot its sign-in, but ${label} offers no way for Splat to revoke the access it granted. Remove Splat in ${label} if it's listed there.`,
            },
      );
      router.refresh();
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Label className="text-base">{label}</Label>
          <a
            href={ABOUT[source].docs}
            target="_blank"
            rel="noopener noreferrer"
            title={`How Splat connects to ${label}`}
            aria-label={`How Splat connects to ${label} (opens in a new tab)`}
            className="rounded-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ExternalLink className="size-3.5" />
          </a>
        </div>
        {connected && (
          <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            <CheckCircle2 className="size-3.5 shrink-0 text-green-600" />
            <span className="truncate">
              Connected{email ? ` · ${email}` : ""}
            </span>
          </span>
        )}
      </div>
      <div className="flex gap-2">
        {connected ? (
          <Button
            variant="outline"
            disabled={disconnect.isPending}
            onClick={() => disconnect.mutate()}
          >
            {disconnect.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              "Disconnect"
            )}
          </Button>
        ) : (
          <Button
            nativeButton={false}
            render={
              <a
                href={`/api/sources/${source}/connect?returnTo=${encodeURIComponent(returnTo)}`}
              />
            }
          >
            Sign in with {label}
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">
        Imports meeting transcripts to listen back to. {ABOUT[source].note}The
        sign-in is encrypted at rest and only ever used inside server route
        handlers.
      </p>
    </div>
  );
}
