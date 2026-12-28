import AnimatedIcon from "@/components/icons/animated-icon";

interface IGithubIconProps {
  size?: number;
  className?: string;
}

export default function GithubIcon({ size, className }: IGithubIconProps) {
  return (
    <AnimatedIcon
      size={size}
      className={className}
      hoverClassName="motion-safe:group-hover/icon:animate-icon-pulse"
    >
      <path
        d="M15 22v-4a4.8 4.8 0 0 0-1-3.5
           c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5
           .28-1.15.28-2.35 0-3.5
           0 0-1 0-3 1.5
           -2.64-.5-5.36-.5-8 0
           C6 2 5 2 5 2
           c-.3 1.15-.3 2.35 0 3.5
           A5.403 5.403 0 0 0 4 9
           c0 3.5 3 5.5 6 5.5
           -.39.49-.68 1.05-.85 1.65
           -.17.6-.22 1.23-.15 1.85v4"
        className="origin-center [transform-box:fill-box] motion-safe:group-hover/icon:animate-icon-wave"
      />
      <path
        d="M9 18c-4.51 2-5-2-7-2"
        className="origin-center [transform-box:fill-box] motion-safe:group-hover/icon:animate-icon-hand"
      />
    </AnimatedIcon>
  );
}
