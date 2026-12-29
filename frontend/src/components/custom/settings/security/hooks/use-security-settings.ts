"use client";

import { useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { useUser } from "@/context/user-context";
import {
  buildCredentialsSchema,
  CredentialsFormValues,
} from "@/components/custom/settings/security/credentials-schema";
import { useCredentialsSubmit } from "@/components/custom/settings/security/hooks/use-credentials-submit";
import { useLinkedAccounts } from "@/components/custom/settings/security/hooks/use-linked-accounts";
import { usePasswordRecovery } from "@/components/custom/settings/security/hooks/use-password-recovery";
import { useReauth } from "@/components/custom/settings/security/hooks/use-reauth";

export function useSecuritySettings(active: boolean) {
  const { user } = useUser();
  const currentEmail = user?.email ?? "";

  const { query, haveAccountsFailed, accounts, hasPassword, reauthMethod } =
    useLinkedAccounts(active);
  const hasLinkedSocial = accounts.some((a) => a.providerId !== "credential");

  const schema = useMemo(
    () => buildCredentialsSchema(hasPassword),
    [hasPassword],
  );

  const form = useForm<CredentialsFormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: {
      email: currentEmail,
      newPassword: "",
      currentPassword: "",
    },
  });

  // reset, as resetField skips unregistered fields; keepDirtyValues here so footer Reset still discards.
  useEffect(() => {
    form.reset(
      { email: currentEmail, newPassword: "", currentPassword: "" },
      { keepDirtyValues: true, keepDirty: true },
    );
  }, [currentEmail, form]);

  const reauth = useReauth(reauthMethod);

  const { submit } = useCredentialsSubmit({
    hasPassword,
    currentEmail,
    form,
    reauth,
    onChanged: query.refetch,
  });

  // Lifted so the label-row trigger and the notice below the form share state.
  const recovery = usePasswordRecovery();

  return {
    status: query.status,
    haveAccountsFailed,
    recovery,
    reauth,
    accounts,
    hasPassword,
    hasLinkedSocial,
    canEditEmail: hasPassword && !hasLinkedSocial,
    form,
    submit,
    reload: query.refetch,
  };
}

export type SecuritySettings = ReturnType<typeof useSecuritySettings>;
