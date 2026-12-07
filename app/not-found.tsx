import Link from "next/link";
import { Button } from "@/components/ui/button";
import { NotFoundMessage } from "@/components/not-found-message";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col">
      <NotFoundMessage>
        <Button nativeButton={false} render={<Link href="/" />}>
          Go home
        </Button>
      </NotFoundMessage>
    </main>
  );
}
