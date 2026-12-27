import { Children, type CSSProperties, type ReactNode } from "react";

import {
  itemTagFor,
  type RevealContainerTag,
  type RevealItemTag,
} from "@/components/custom/animation/reveal-elements";

interface IStaggerChildrenProps {
  children: ReactNode;
  className?: string;
  distance?: number;
  stagger?: number;
  duration?: number;
  as?: RevealContainerTag;
  itemAs?: RevealItemTag;
}

/** CSS only, so server-rendered content shows before any script has run. */
export function StaggerChildren({
  children,
  className,
  distance = 8,
  stagger = 0.05,
  duration = 0.25,
  as: Container = "div",
  itemAs,
}: IStaggerChildrenProps) {
  const Item = itemTagFor(Container, itemAs);

  return (
    <Container className={className}>
      {Children.toArray(children).map((child, index) => (
        <Item
          key={index}
          className="animate-stagger-in motion-reduce:animate-none"
          style={
            {
              "--stagger-distance": `${distance}px`,
              animationDuration: `${duration}s`,
              animationDelay: `${index * stagger}s`,
            } as CSSProperties
          }
        >
          {child}
        </Item>
      ))}
    </Container>
  );
}
