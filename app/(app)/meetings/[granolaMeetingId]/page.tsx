import { MeetingView } from "@/components/meetings/MeetingView";

export default async function GranolaMeetingPage(
  props: PageProps<"/meetings/[granolaMeetingId]">,
) {
  const [{ granolaMeetingId }, { tab }] = await Promise.all([
    props.params,
    props.searchParams,
  ]);
  return (
    <MeetingView source="granola" sourceMeetingId={granolaMeetingId} tab={tab} />
  );
}
