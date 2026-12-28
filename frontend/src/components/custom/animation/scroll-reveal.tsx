"use client";

import {
  Children,
  useRef,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";

import {
  itemTagFor,
  type RevealContainerTag,
  type RevealItemTag,
} from "@/components/custom/animation/reveal-elements";
import { useRevealOnView } from "@/hooks/viewport/use-reveal-on-view";

type RevealPreset = "rise" | "pop" | "swing";

interface IScrollRevealProps {
  children: ReactNode;
  className?: string;
  preset?: RevealPreset;
  stagger?: number;
  amount?: number;
  as?: RevealContainerTag;
  itemAs?: RevealItemTag;
}

// Children cross the client boundary, so the copy stays server-rendered.
export function ScrollReveal({
  children,
  className,
  preset = "rise",
  stagger = 0.1,
  amount = 0.3,
  as: Container = "div",
  itemAs,
}: IScrollRevealProps) {
  const ref = useRef<HTMLElement>(null);
  const phase = useRevealOnView(ref, amount);
  const Item = itemTagFor(Container, itemAs);

  return (
    <Container
      ref={ref as RefObject<never>}
      className={className}
      data-reveal={phase}
    >
      {Children.toArray(children).map((child, index) => (
        <Item
          key={index}
          className={`reveal-item reveal-${preset}`}
          style={{ "--reveal-delay": `${index * stagger}s` } as CSSProperties}
        >
          {child}
        </Item>
      ))}
    </Container>
  );
}
