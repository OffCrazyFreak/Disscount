import AnimatedIcon from "@/components/icons/animated-icon";

interface ILinkedInIconProps {
  size?: number;
  className?: string;
}

export default function LinkedInIcon({ size, className }: ILinkedInIconProps) {
  return (
    <AnimatedIcon
      size={size}
      className={className}
      hoverClassName="motion-safe:group-hover/icon:animate-icon-pulse"
    >
      <path
        d="M16 8a6 6 0 0 1 6 6v7h-4v-7
           a2 2 0 0 0-2-2
           2 2 0 0 0-2 2v7h-4v-7
           a6 6 0 0 1 6-6z"
        pathLength={1}
        className="motion-safe:group-hover/icon:animate-icon-draw"
      />
      <rect
        width="4"
        height="12"
        x="2"
        y="9"
        pathLength={1}
        className="motion-safe:group-hover/icon:animate-icon-draw"
      />
      <circle
        cx="4"
        cy="4"
        r="2"
        pathLength={1}
        className="motion-safe:group-hover/icon:animate-icon-draw"
      />
    </AnimatedIcon>
  );
}
