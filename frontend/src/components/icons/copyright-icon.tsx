import AnimatedIcon from "@/components/icons/animated-icon";

interface ICopyrightIconProps {
  size?: number;
  className?: string;
}

export default function CopyrightIcon({
  size,
  className,
}: ICopyrightIconProps) {
  return (
    <AnimatedIcon
      size={size}
      className={className}
      hoverClassName="motion-safe:group-hover/icon:animate-icon-spin"
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        pathLength={1}
        className="motion-safe:group-hover/icon:animate-icon-draw"
      />
      <path
        d="M14.83 14.83a4 4 0 1 1 0-5.66"
        pathLength={1}
        className="motion-safe:group-hover/icon:animate-icon-draw"
      />
    </AnimatedIcon>
  );
}
