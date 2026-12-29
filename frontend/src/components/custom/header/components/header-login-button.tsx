import { LogIn } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { openModalUrl } from "@/lib/modal/modal-navigation";

interface IHeaderLoginButtonProps {
  compact: boolean;
}

export default function HeaderLoginButton({
  compact,
}: IHeaderLoginButtonProps) {
  const t = useTranslations("shell");

  if (compact) {
    return (
      <Button
        variant="primary"
        size="icon-sm"
        aria-label={t("header.login")}
        className="rounded-full"
        onClick={() => openModalUrl({ name: "login" })}
      >
        <LogIn aria-hidden="true" />
      </Button>
    );
  }

  return (
    <Button
      variant="primary"
      effect="gradientSlideShow"
      icon={LogIn}
      iconPlacement="left"
      // The size "lg" from md up, in CSS because this button is in the server's HTML.
      className="min-w-fit rounded-full md:h-11 md:px-8"
      onClick={() => openModalUrl({ name: "login" })}
    >
      {t("header.login")}
    </Button>
  );
}
