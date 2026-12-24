import WeeklyEmail, {
  type IWeeklyEmailProps,
} from "@/emails/components/weekly-email";
import { weeklyPreviewProps } from "@/emails/_preview/weekly-email";

// Preview-only, as in verification-email.tsx.
export default function WeeklyDigestEmailPreview(props: IWeeklyEmailProps) {
  return <WeeklyEmail {...props} />;
}

WeeklyDigestEmailPreview.PreviewProps = weeklyPreviewProps();
