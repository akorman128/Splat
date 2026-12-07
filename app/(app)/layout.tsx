import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/sidebar/ConversationList";
import { SessionWatcher } from "@/components/session-watcher";
import { SearchPalette } from "@/components/search/SearchPalette";
import { connectedSources } from "@/lib/meetings/sources";
import { modifierLabelFor } from "@/lib/shortcuts";
import {
  SIDEBAR_COLLAPSED_COOKIE,
  parseCollapsedSections,
} from "@/lib/sidebar-sections";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const user = await currentUser();
  if (!user) {
    redirect("/login");
  }

  const [
    { data: conversations },
    { data: folders },
    { data: connections },
    cookieStore,
    headerList,
  ] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, title, updated_at, share_token, folder_id")
      .order("updated_at", { ascending: false }),
    supabase.from("folders").select("id, name").order("name"),
    supabase.from("meeting_connections").select("source"),
    cookies(),
    headers(),
  ]);
  const platform =
    headerList.get("sec-ch-ua-platform") ?? headerList.get("user-agent") ?? "";

  return (
    <SidebarProvider>
      <SessionWatcher />
      <AppSidebar
        conversations={conversations ?? []}
        folders={folders ?? []}
        collapsed={parseCollapsedSections(
          cookieStore.get(SIDEBAR_COLLAPSED_COOKIE)?.value,
        )}
        email={user.email ?? "account"}
        modifier={modifierLabelFor(platform)}
      />
      <SearchPalette connected={connectedSources(connections)} />
      <main className="relative flex h-dvh flex-1 flex-col overflow-hidden">
        <SidebarTrigger className="absolute left-2 top-2 z-50" />
        {children}
      </main>
    </SidebarProvider>
  );
}
