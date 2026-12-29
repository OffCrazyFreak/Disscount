import { ReactNode } from "react";
import { Section, Text } from "react-email";

import EmailCard from "@/emails/components/email-card";
import EmailLayout from "@/emails/components/email-layout";

export interface ICodeEmailProps {
  locale: string;
  preview: string;
  heading: string;
  intro: string;
  code: string;
  footnote: string;
  footer: ReactNode;
}

// A one-time code to type back into the app, so there is no button to click.
export default function CodeEmail({
  locale,
  preview,
  heading,
  intro,
  code,
  footnote,
  footer,
}: ICodeEmailProps) {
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

        <Section className="mb-5 rounded-xl bg-gray-100 py-4 text-center">
          <Text className="m-0 font-mono text-3xl font-bold tracking-widest text-gray-900">
            {code}
          </Text>
        </Section>

        <Text className="m-0 text-xs text-gray-600">{footnote}</Text>
      </EmailCard>
    </EmailLayout>
  );
}
