import type { ReactNode } from "react";

import { StaggerChildren } from "@/components/custom/animation/stagger-children";

interface IAnimatedGroupProps {
  children: ReactNode;
  className?: string;
}

export function AnimatedGroup({ children, className }: IAnimatedGroupProps) {
  return (
    <StaggerChildren
      className={className}
      distance={20}
      stagger={0.1}
      duration={0.3}
    >
      {children}
    </StaggerChildren>
  );
}
