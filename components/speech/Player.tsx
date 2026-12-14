"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Loader2, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { SPEEDS, type useSectionPlayer } from "./useSectionPlayer";

type SectionPlayer = ReturnType<typeof useSectionPlayer>;

function ownsKeys(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest('input, textarea, select, [role="dialog"]') !== null)
  );
}

export function usePassageRefs(player: SectionPlayer) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const { current, status } = player;
  const playing = status === "playing" || status === "loading";

  useEffect(() => {
    if (playing) {
      refs.current[current]?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
    }
  }, [current, playing]);

  return (index: number) => (el: HTMLButtonElement | null) => {
    refs.current[index] = el;
  };
}

export function usePlayerKeys(player: SectionPlayer, enabled: boolean) {
  const { changeSpeed, next, previous, toggle } = player;
  useEffect(() => {
    if (!enabled) return;
    function handle(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (ownsKeys(event.target)) return;
      if (event.key === " ") {
        // Space on a passage or a control would otherwise click it, and
        // clicking a passage restarts it rather than pausing.
        if (
          event.target instanceof HTMLElement &&
          event.target.closest("button, a") &&
          !event.target.closest("[data-player]")
        ) {
          return;
        }
        event.preventDefault();
        toggle();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        previous();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        next();
      } else if (event.key === ">" || event.key === "<") {
        event.preventDefault();
        changeSpeed(event.key === ">" ? 1 : -1);
      }
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [enabled, changeSpeed, next, previous, toggle]);
}

// Headphone buttons and the lock screen drive the same controls.
export function useMediaSession(
  player: SectionPlayer,
  enabled: boolean,
  metadata: { title: string; artist: string; album: string },
) {
  const { next, pause, previous, resume, status } = player;
  const active = status !== "idle";
  const { title, artist, album } = metadata;

  useEffect(() => {
    if (!("mediaSession" in navigator) || !enabled) return;
    const session = navigator.mediaSession;
    session.setActionHandler("play", resume);
    session.setActionHandler("pause", pause);
    session.setActionHandler("previoustrack", previous);
    session.setActionHandler("nexttrack", next);
    return () => {
      for (const action of [
        "play",
        "pause",
        "previoustrack",
        "nexttrack",
      ] as const) {
        session.setActionHandler(action, null);
      }
    };
  }, [enabled, next, pause, previous, resume]);

  useEffect(() => {
    if (!("mediaSession" in navigator) || !active) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist,
      album,
    });
  }, [active, title, artist, album]);
}

export function SpeechKeyNotice({ reason }: { reason: string }) {
  return (
    <p className="rounded-lg border p-3 text-sm text-muted-foreground">
      {reason} Add an OpenRouter key in{" "}
      <Link href="/settings" className="text-foreground underline">
        Settings
      </Link>{" "}
      to listen.
    </p>
  );
}

export function Passage({
  ref,
  label,
  text,
  current,
  progress,
  disabled,
  onPlay,
}: {
  ref: (el: HTMLButtonElement | null) => void;
  label?: React.ReactNode;
  text: string;
  current: boolean;
  progress: number;
  disabled: boolean;
  onPlay: () => void;
}) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled}
      aria-current={current ? "true" : undefined}
      onClick={onPlay}
      className={cn(
        "relative w-full overflow-hidden rounded-lg px-3 py-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 enabled:hover:bg-muted/60",
        current && "bg-muted enabled:hover:bg-muted",
      )}
    >
      {label}
      <span className="mt-0.5 block text-sm leading-relaxed">{text}</span>
      {current && (
        <span
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-primary transition-transform"
          style={{ transform: `scaleX(${progress})` }}
        />
      )}
    </button>
  );
}

export function PlayerBar({
  player,
  count,
  canPlay,
  children,
}: {
  player: SectionPlayer;
  count: number;
  canPlay: boolean;
  children: React.ReactNode;
}) {
  const { current, status, toggle, next, previous, speed, setSpeed } = player;
  const playing = status === "playing" || status === "loading";

  return (
    <div data-player className="border-t bg-background px-6 py-3">
      <div className="mx-auto flex w-full max-w-2xl items-center gap-3">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            title="Previous section (←)"
            disabled={!canPlay}
            onClick={previous}
          >
            <SkipBack />
            <span className="sr-only">Previous section</span>
          </Button>
          <Button
            size="icon-lg"
            className="rounded-full"
            title={playing ? "Pause (Space)" : "Play (Space)"}
            disabled={!canPlay}
            onClick={toggle}
          >
            {status === "loading" ? (
              <Loader2 className="animate-spin" />
            ) : playing ? (
              <Pause />
            ) : (
              <Play />
            )}
            <span className="sr-only">{playing ? "Pause" : "Play"}</span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title="Next section (→)"
            disabled={!canPlay || current >= count - 1}
            onClick={next}
          >
            <SkipForward />
            <span className="sr-only">Next section</span>
          </Button>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="w-12 tabular-nums"
                title="Playback speed (< and >)"
              />
            }
          >
            {speed}×<span className="sr-only">Playback speed</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start">
            <DropdownMenuRadioGroup
              value={speed}
              onValueChange={(value) => {
                if (typeof value === "number") setSpeed(value);
              }}
            >
              {SPEEDS.map((value) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  {value}×
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {children}
        </p>
      </div>
    </div>
  );
}
