import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { ProviderKeyList } from "@/components/settings/ProviderKeyList";
import { SourceConnection } from "@/components/meetings/SourceConnection";
import { MEETING_SOURCES } from "@/lib/meetings/sources";
import { WebSearchSetting } from "@/components/settings/WebSearchSetting";
import { HighlightColorSetting } from "@/components/settings/HighlightColorSetting";
import { asHighlightColor } from "@/lib/highlights/palette";

export default async function SettingsPage(props: PageProps<"/settings">) {
  const user = await currentUser();
  if (!user) {
    redirect("/login");
  }

  const supabase = await createClient();
  const [{ data: profile }, { data: connections }, searchParams] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("web_search, highlight_color")
        .maybeSingle(),
      supabase.from("meeting_connections").select("source, email"),
      props.searchParams,
    ]);

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Manage the provider API keys your prompts run against, the Granola and
        Circleback accounts meetings are imported from, and how new prompts
        behave.
      </p>
      <ProviderKeyList />
      {MEETING_SOURCES.map((source) => {
        const connection = connections?.find((c) => c.source === source);
        const error = searchParams[`${source}_error`];
        return (
          <SourceConnection
            key={source}
            source={source}
            connected={connection !== undefined}
            email={connection?.email ?? null}
            error={typeof error === "string" ? error : null}
            returnTo="/settings"
          />
        );
      })}
      <WebSearchSetting userId={user.id} initialOn={profile?.web_search ?? true} />
      <HighlightColorSetting
        userId={user.id}
        initialColor={asHighlightColor(profile?.highlight_color)}
      />
    </div>
  );
}
