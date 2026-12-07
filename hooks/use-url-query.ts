"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";

// The search box and ?q= stay in step, so arriving with a ?q= that differs from
// what was typed here replaces it.
export function useUrlQuery(param = "q") {
  const fromUrl = useSearchParams().get(param) ?? "";
  const [query, setQueryState] = useState(fromUrl);
  const [synced, setSynced] = useState(fromUrl);
  if (fromUrl !== synced) {
    setSynced(fromUrl);
    setQueryState(fromUrl);
  }

  function setQuery(value: string) {
    const next = value.trim();
    setQueryState(value);
    setSynced(next);
    const params = new URLSearchParams(window.location.search);
    if (next) params.set(param, next);
    else params.delete(param);
    const search = params.toString();
    window.history.replaceState(
      null,
      "",
      search ? `?${search}` : window.location.pathname,
    );
  }

  return [query, setQuery] as const;
}
