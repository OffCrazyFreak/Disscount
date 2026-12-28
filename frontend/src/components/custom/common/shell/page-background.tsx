import { cn } from "@/lib/utils";

interface IPageBackgroundProps {
  className?: string;
}

/** The dotted paper behind every page. */
export default function PageBackground({ className }: IPageBackgroundProps) {
  return (
    <div aria-hidden="true" className={cn("absolute inset-0 -z-10", className)}>
      <div className="absolute inset-0 bg-[url('/pattern.webp')] bg-repeat" />
      <div className="absolute inset-0 [background:radial-gradient(100%_100%_at_50%_50%,transparent_0%,#ffffff_60%)]" />
      <div className="absolute inset-0 [background:linear-gradient(90deg,rgba(255,255,255,0.9)_0%,rgba(255,255,255,0.0)_30%,rgba(255,255,255,0.0)_70%,rgba(255,255,255,0.9)_100%)]" />
    </div>
  );
}
