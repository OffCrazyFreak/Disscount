import { ReactNode } from "react";
import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Img,
  Preview,
  Section,
  Tailwind,
  Text,
  pixelBasedPreset,
} from "react-email";

import { appUrl } from "@/lib/env";

const COLORS = {
  // As in the app, the owner accepts white on it below AA; hex, because email clients cannot parse oklch.
  primary: "#2ec50d",
  // For green words on white, where it clears WCAG AA at 5.0:1.
  brand: "#15803d",
};

interface IEmailLayoutProps {
  locale: string;
  preview: string;
  heading: string;
  subheading?: string | null;
  footer: ReactNode;
  children: ReactNode;
}

/** The frame of every email: the green header, the cards the children bring, and a footer with links to the app. */
export default function EmailLayout({
  locale,
  preview,
  heading,
  subheading,
  footer,
  children,
}: IEmailLayoutProps) {
  return (
    <Html lang={locale}>
      <Tailwind
        config={{
          presets: [pixelBasedPreset],
          theme: { extend: { colors: COLORS } },
        }}
      >
        <Head />
        <Body lang={locale} className="bg-gray-100 px-2 font-sans">
          <Preview>{preview}</Preview>

          <Container className="mx-auto my-4 max-w-xl">
            <Section className="rounded-2xl bg-primary px-5 py-5 text-center">
              {/* The wordmark's font shows in no Gmail, so it is a picture; its alt text keeps the look without one. */}
              <Img
                src={`${appUrl()}/email/logo-white.png`}
                width="160"
                height="45"
                alt="pingai"
                className="inline-block text-2xl font-bold text-white"
              />

              <Heading
                as="h1"
                className="m-0 mt-3 text-xl leading-7 font-bold text-white"
              >
                {heading}
              </Heading>

              {subheading && (
                <Text className="m-0 mt-1 text-base text-white">
                  {subheading}
                </Text>
              )}
            </Section>

            {children}

            <Section className="px-4 py-5 text-center">
              <Text className="m-0 text-xs text-gray-600">{footer}</Text>

              <Text className="m-0 mt-2 text-xs text-gray-600">
                {`© ${new Date().getUTCFullYear()} PingAI`}
              </Text>
            </Section>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
}
