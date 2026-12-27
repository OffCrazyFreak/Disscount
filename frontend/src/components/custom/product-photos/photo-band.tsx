import { Camera, Expand, RotateCw } from "lucide-react";

import { cn } from "@/lib/utils";

export type PhotoAction = "open" | "add" | "retry";

const ICONS = { open: Expand, add: Camera, retry: RotateCw };

interface IPhotoBandProps {
  /** "open" on a photo that opens the viewer, "add" on an empty tile that starts an upload. */
  action: PhotoAction;
  className?: string;
}

export default function PhotoBand({ action, className }: IPhotoBandProps) {
  const Icon = ICONS[action];

  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute inset-x-0 bottom-0 flex h-[30%] items-center justify-center bg-black/45 text-white",
        className,
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}
