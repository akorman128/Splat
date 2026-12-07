import { MeetingView } from "@/components/meetings/MeetingView";

export default async function CirclebackMeetingPage(
  props: PageProps<"/meetings/circleback/[meetingId]">,
) {
  const [{ meetingId }, { tab }] = await Promise.all([
    props.params,
    props.searchParams,
  ]);
  return (
    <MeetingView source="circleback" sourceMeetingId={meetingId} tab={tab} />
  );
}
