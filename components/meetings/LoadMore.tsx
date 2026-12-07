"use client";

import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";

export function LoadMore({
  hasMore,
  loading,
  onLoad,
}: {
  hasMore: boolean;
  loading: boolean;
  onLoad: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || !hasMore || loading) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onLoad();
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, onLoad]);

  if (!hasMore && !loading) return null;
  return (
    <div
      ref={ref}
      className="flex justify-center py-3 text-muted-foreground"
      aria-hidden={!loading}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
    </div>
  );
}
