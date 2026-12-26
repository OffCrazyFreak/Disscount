"use client";

import type { ComponentProps } from "react";
import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface IStepPair {
  primary: number;
  secondary: number;
}

/** The id, aria and blur props FormControl and react-hook-form hand the field go to the real input. */
type FieldInputProps = Pick<
  ComponentProps<"input">,
  | "id"
  | "ref"
  | "name"
  | "onBlur"
  | "aria-describedby"
  | "aria-invalid"
  | "aria-required"
>;

interface IStepperNumberInputProps extends FieldInputProps {
  value: string;
  onChange: (value: string) => void;
  steps: IStepPair;
  min: number;
  max: number;
  integer?: boolean;
  placeholder?: string;
  /** Only with no visible label, because aria-label replaces the name, so speech would miss the field. */
  ariaLabel?: string;
  className?: string;
}

function formatStepAmount(amount: number) {
  const value = `${amount}`;

  return value.startsWith("0.") ? value.slice(1) : value;
}

// Buttons clamp to min/max; typing may go out of range, and the owning form's zod schema blocks an invalid submission.
export function StepperNumberInput({
  value,
  onChange,
  steps,
  min,
  max,
  integer = false,
  placeholder,
  ariaLabel,
  className,
  ...fieldProps
}: IStepperNumberInputProps) {
  const t = useTranslations("common");
  const parsed = Number.parseFloat(value);
  const current = Number.isFinite(parsed) ? parsed : 0;

  function step(delta: number) {
    // A number typed or saved above the limit must not fall when more is asked for.
    if (delta > 0 && current >= max) return;

    const next = Math.min(max, Math.max(min, current + delta));
    onChange(integer ? `${Math.round(next)}` : `${Number(next.toFixed(2))}`);
  }

  function renderStep(amount: number, sign: 1 | -1) {
    const isSecondary = amount === steps.secondary;

    return (
      <Button
        type="button"
        size="icon"
        variant={isSecondary ? "outline" : "primary"}
        // A bare ".5" reads poorly aloud, so the label formats the amount through ICU.
        aria-label={
          sign > 0
            ? t("stepper.increase", { amount })
            : t("stepper.decrease", { amount })
        }
        className={cn(
          "shrink-0 rounded-full text-lg font-bold",
          isSecondary
            ? "hidden size-14 sm:flex sm:size-14"
            : "size-13 sm:size-10",
        )}
        onClick={() => step(sign * amount)}
      >
        {amount === 1 ? (
          sign > 0 ? (
            <Plus />
          ) : (
            <Minus />
          )
        ) : (
          <>
            {sign > 0 ? "+" : "-"}
            {formatStepAmount(amount)}
          </>
        )}
      </Button>
    );
  }

  return (
    <div className={cn("flex items-center gap-4 mx-auto my-2", className)}>
      {renderStep(steps.secondary, -1)}
      {renderStep(steps.primary, -1)}

      <Input
        {...fieldProps}
        type="number"
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.value)}
        className="text-center w-20 sm:w-40"
      />

      {renderStep(steps.primary, 1)}
      {renderStep(steps.secondary, 1)}
    </div>
  );
}
