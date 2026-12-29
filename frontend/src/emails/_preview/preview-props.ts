import {
  actionEmailFrom,
  codeEmailFrom,
  type EmailKind,
} from "@/lib/email/email-copy";
import type { AppLocale } from "@/i18n/locales";
import hr from "@/i18n/messages/hr";
import en from "@/i18n/messages/en";
import it from "@/i18n/messages/it";
import sl from "@/i18n/messages/sl";
import de from "@/i18n/messages/de";

// Change this to preview every email in another language; the underscore keeps the folder out of the preview sidebar.
export const PREVIEW_LOCALE: AppLocale = "hr";

export const CATALOGS = { hr, en, it, sl, de } as Record<AppLocale, typeof hr>;

const PREVIEW_URLS: Record<EmailKind, string> = {
  verification: "https://pingai.eu/api/auth/verify-email?token=preview",
  passwordReset: "https://pingai.eu/reset-password?token=preview",
  setPassword: "https://pingai.eu/reset-password?token=preview",
  changeEmail: "https://pingai.eu/api/auth/verify-email?token=preview",
  newAddress: "https://pingai.eu/api/auth/verify-email?token=preview",
  breachedPassword: "https://pingai.eu/reset-password?token=preview",
  accountExists: "https://pingai.eu/?modal=login",
  completeSignUp: "https://pingai.eu/reset-password?token=preview",
  passwordChanged: "https://pingai.eu/?modal=settings/sigurnost",
  emailChanged: "https://pingai.eu/?modal=contact",
};

export function previewProps(kind: EmailKind, locale = PREVIEW_LOCALE) {
  return actionEmailFrom(CATALOGS[locale], locale, kind, PREVIEW_URLS[kind], {
    newEmail: "nova.adresa@example.com",
  }).props;
}

export function codePreviewProps(locale = PREVIEW_LOCALE) {
  return codeEmailFrom(CATALOGS[locale], locale, "482915").props;
}
