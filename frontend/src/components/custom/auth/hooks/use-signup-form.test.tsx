import { act } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { useSignupForm } from "@/components/custom/auth/hooks/use-signup-form";
import { server } from "@/test/msw-server";
import { renderHookWithProviders } from "@/test/render";

const ENTRY = {
  email: "ana@example.com",
  password: "correct horse battery staple",
  confirmPassword: "correct horse battery staple",
};

function answerRegisterWith(status: number, error: string) {
  server.use(
    http.post("*/api/account/register", () =>
      HttpResponse.json({ error }, { status }),
    ),
  );
}

async function submit() {
  // formState is a proxy that tracks only what a render reads, so the hook reads errors the way the form does.
  const { result } = renderHookWithProviders(() => {
    const signup = useSignupForm();

    return { ...signup, errors: signup.form.formState.errors };
  });
  await act(() => result.current.onSubmit(ENTRY));

  return result.current.errors.root?.message;
}

describe("useSignupForm", () => {
  it("tells a visitor past the sign-up limit to wait", async () => {
    answerRegisterWith(429, "too_many_requests");

    expect(await submit()).toBe("Previše pokušaja, pričekaj malo");
  });

  it("keeps the input hint for any other refusal", async () => {
    answerRegisterWith(400, "invalid_input");

    expect(await submit()).toBe("Provjeri unesene podatke.");
  });
});
