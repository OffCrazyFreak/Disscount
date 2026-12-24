import { ReactNode } from "react";
import { Text } from "react-email";

import EmailButton from "@/emails/components/email-button";
import EmailCard from "@/emails/components/email-card";
import EmailLayout from "@/emails/components/email-layout";

export interface IActionEmailProps {
  locale: string;
  preview: string;
  heading: string;
  intro: ReactNode;
  buttonLabel: string;
  buttonUrl: string;
  fallback: ReactNode;
  footnote: string;
  footer: ReactNode;
}

export default function ActionEmail({
  locale,
  preview,
  heading,
  intro,
  buttonLabel,
  buttonUrl,
  fallback,
  footnote,
  footer,
}: IActionEmailProps) {
  return (
    <EmailLayout
      locale={locale}
      preview={preview}
      heading={heading}
      footer={footer}
    >
      <EmailCard>
        <Text className="m-0 mb-5 text-base leading-relaxed text-gray-700">
          {intro}
        </Text>

        <EmailButton href={buttonUrl} label={buttonLabel} />

        <Text className="m-0 mt-5 mb-4 text-xs text-gray-600">{fallback}</Text>

        <Text className="m-0 text-xs text-gray-600">{footnote}</Text>
      </EmailCard>
    </EmailLayout>
  );
}
