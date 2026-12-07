"use client";

import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSearchStore } from "@/lib/store/search-store";

export function SearchButton({ modifier }: { modifier: string }) {
  const setOpen = useSearchStore((s) => s.setOpen);
  return (
    <Button variant="outline" onClick={() => setOpen(true)}>
      <Search />
      Search companies and meetings
      <kbd className="ml-1 rounded border bg-muted px-1 font-sans text-[0.625rem] font-medium text-muted-foreground">
        {modifier}K
      </kbd>
    </Button>
  );
}
