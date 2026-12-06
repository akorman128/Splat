"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SkillDialog, type SkillTarget } from "@/components/skills/SkillDialog";
import { cn } from "@/lib/utils";
import { modifierLabel } from "@/lib/shortcuts";
import type { SkillSummary } from "@/lib/types";

export function SkillPicker({
  skills,
  attached,
  onToggle,
}: {
  skills: SkillSummary[];
  attached: SkillSummary[];
  onToggle: (skill: SkillSummary, on: boolean) => void;
}) {
  const [target, setTarget] = useState<SkillTarget | null>(null);

  useEffect(() => {
    if (target) return;

    function handle(event: KeyboardEvent) {
      if (!event.shiftKey || event.altKey || !(event.metaKey || event.ctrlKey)) {
        return;
      }
      if (event.key.toLowerCase() !== "s") return;
      if (document.querySelector('[data-slot="dialog-content"][data-open]')) return;
      event.preventDefault();
      setTarget({ kind: "new" });
    }

    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [target]);

  const attachedIds = new Set(attached.map((s) => s.id));

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              title="Skills — reusable instructions (or type / in the prompt)"
              className={cn(
                "font-normal",
                attached.length > 0
                  ? "text-foreground"
                  : "text-muted-foreground",
              )}
            />
          }
        >
          <Sparkles />
          {attached.length > 0 ? attached.length : null}
          <span className="sr-only">Skills</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="w-60">
          {skills.length === 0 ? (
            <p className="px-1.5 py-1 text-xs text-muted-foreground">
              No skills yet — save one to reuse it with{" "}
              <span className="font-mono">/</span>.
            </p>
          ) : (
            <>
              <DropdownMenuGroup>
                <DropdownMenuLabel>Use with this prompt</DropdownMenuLabel>
                {skills.map((skill) => (
                  <DropdownMenuCheckboxItem
                    key={skill.id}
                    checked={attachedIds.has(skill.id)}
                    onCheckedChange={(on) => onToggle(skill, on)}
                  >
                    <span className="truncate">{skill.name}</span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <Pencil />
                  Edit a skill
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-52">
                  {skills.map((skill) => (
                    <DropdownMenuItem
                      key={skill.id}
                      onClick={() =>
                        setTarget({ kind: "edit", skillId: skill.id })
                      }
                    >
                      <span className="truncate">{skill.name}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </>
          )}
          <DropdownMenuItem onClick={() => setTarget({ kind: "new" })}>
            <Plus />
            New skill
            <DropdownMenuShortcut>{modifierLabel()}⇧S</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <SkillDialog
        target={target}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
      />
    </>
  );
}
