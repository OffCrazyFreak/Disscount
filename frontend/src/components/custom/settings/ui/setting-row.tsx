"use client";

import { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface ISettingRowProps {
  label: ReactNode;
  description?: ReactNode;
  control: ReactNode;
  destructive?: boolean;
  className?: string;
  /** Names the control: `${id}-label` and `${id}-description` for its aria attributes. */
  id?: string;
}

// Group several under `divide-y` for the occasional-divider look.
export default function SettingRow({
  label,
  description,
  control,
  destructive = false,
  className,
  id,
}: ISettingRowProps) {
  return (
    <div className={cn("flex items-center justify-between gap-2", className)}>
      <div className="space-y-1">
        <p
          id={id && `${id}-label`}
          className={cn(
            "text-sm font-medium",
            destructive && "text-destructive",
          )}
        >
          {label}
        </p>
        {description && (
          <p
            id={id && `${id}-description`}
            className="text-xs text-muted-foreground"
          >
            {description}
          </p>
        )}
      </div>

      <div className="shrink-0">{control}</div>
    </div>
  );
}
