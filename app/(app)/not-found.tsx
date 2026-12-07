import Link from "next/link";
import { headers } from "next/headers";
import { Button } from "@/components/ui/button";
import { NotFoundMessage } from "@/components/not-found-message";
import { SearchButton } from "@/components/search/SearchButton";
import { modifierLabelFor } from "@/lib/shortcuts";

export default async function NotFound() {
  const headerList = await headers();
  const platform =
    headerList.get("sec-ch-ua-platform") ?? headerList.get("user-agent") ?? "";

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <NotFoundMessage>
        <SearchButton modifier={modifierLabelFor(platform)} />
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link href="/meetings" />}
        >
          Meetings
        </Button>
        <Button nativeButton={false} render={<Link href="/c" />}>
          Back to your canvases
        </Button>
      </NotFoundMessage>
    </div>
  );
}
