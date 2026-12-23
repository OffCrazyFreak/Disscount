import { createElement, type ReactNode } from "react";
import { createTranslator } from "next-intl";
import { Link } from "react-email";

import type { IActionEmailProps } from "@/emails/components/action-email";
import type { ICodeEmailProps } from "@/emails/components/code-email";
import { DEFAULT_LOCALE, isLocale, type AppLocale } from "@/i18n/locales";
import type hrMessages from "@/i18n/messages/hr";
import { loadMessages } from "@/i18n/load-messages";
import {
  REAUTH_CODE_TTL_MINUTES,
  RESET_TOKEN_TTL_SECONDS,
} from "@/constants/auth/auth";
import { localePath } from "@/i18n/locale-path";
import { clientEnv } from "@/lib/env";

const APP_URL = clientEnv.NEXT_PUBLIC_APP_URL ?? "https://pingai.eu";

export type EmailKind =
  | "verification"
  | "passwordReset"
  | "setPassword"
  | "changeEmail"
  | "breachedPassword"
  | "accountExists"
  | "completeSignUp"
  | "passwordChanged"
  | "emailChanged";

interface IActionEmailValues {
  newEmail?: string;
  isEmailChange?: boolean;
}

// A null or unknown stored locale falls back to Croatian rather than failing a send.
function resolveLocale(value: unknown): AppLocale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

// better-auth does not type additionalFields inside its own hooks, so read it defensively.
export function userLocale(user: object | null | undefined): AppLocale {
  return resolveLocale(user && "locale" in user ? user.locale : undefined);
}

function linkTo(href: string) {
  return function renderLink(chunks: ReactNode) {
    return createElement(
      Link,
      { href, className: "break-all text-brand underline" },
      chunks,
    );
  };
}

function homeLink(locale: AppLocale) {
  return { link: linkTo(`${APP_URL}${localePath(locale, "/")}`) };
}

export async function buildActionEmail(
  locale: AppLocale,
  kind: EmailKind,
  url: string,
  values: IActionEmailValues = {},
): Promise<{ subject: string; props: IActionEmailProps }> {
  const messages = (await loadMessages(locale)) as typeof hrMessages;
  return actionEmailFrom(messages, locale, kind, url, values);
}

// Synchronous so the react-email preview can build PreviewProps from the catalogs.
export function actionEmailFrom(
  messages: typeof hrMessages,
  locale: AppLocale,
  kind: EmailKind,
  url: string,
  values: IActionEmailValues = {},
): { subject: string; props: IActionEmailProps } {
  const t = createTranslator({ locale, messages, namespace: "emails" });

  // Only the password links quote their lifetime; the others ignore the value.
  const timing = { minutes: RESET_TOKEN_TTL_SECONDS / 60 };

  const intro =
    kind === "changeEmail" || kind === "emailChanged"
      ? t.rich(`${kind}.intro`, {
          newEmail: values.newEmail ?? "",
          email: (chunks) =>
            createElement(
              "span",
              { className: "font-semibold text-gray-800" },
              chunks,
            ),
        })
      : t(`${kind}.intro`, timing);

  return {
    subject: t(`${kind}.subject`),
    props: {
      locale,
      preview: t(`${kind}.preview`, timing),
      heading: t(`${kind}.heading`),
      intro,
      buttonLabel: t(`${kind}.button`),
      buttonUrl: url,
      fallback: t.rich("layout.fallback", { url, link: linkTo(url) }),
      footnote:
        kind === "verification" && values.isEmailChange
          ? t("verification.footnoteEmailChange")
          : t(`${kind}.footnote`),
      footer: t.rich("layout.footer", homeLink(locale)),
    },
  };
}

export async function buildCodeEmail(
  locale: AppLocale,
  code: string,
): Promise<{ subject: string; props: ICodeEmailProps }> {
  const messages = (await loadMessages(locale)) as typeof hrMessages;
  return codeEmailFrom(messages, locale, code);
}

// Synchronous for the same reason as actionEmailFrom.
export function codeEmailFrom(
  messages: typeof hrMessages,
  locale: AppLocale,
  code: string,
): { subject: string; props: ICodeEmailProps } {
  const t = createTranslator({ locale, messages, namespace: "emails" });
  const timing = { minutes: REAUTH_CODE_TTL_MINUTES };

  return {
    subject: t("reauthCode.subject"),
    props: {
      locale,
      preview: t("reauthCode.preview", timing),
      heading: t("reauthCode.heading"),
      intro: t("reauthCode.intro", timing),
      code,
      footnote: t("reauthCode.footnote"),
      footer: t.rich("layout.footer", homeLink(locale)),
    },
  };
}
