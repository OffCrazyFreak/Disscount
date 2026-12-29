"use client";

import dynamic from "next/dynamic";

import StillCart from "@/app/[locale]/(root)/components/sections/hero/still-cart";
import useIsPreloaded from "@/hooks/runtime/use-is-preloaded";
import { useFinePointer } from "@/hooks/viewport/use-fine-pointer";
import { useReducedMotionSafe } from "@/hooks/viewport/use-reduced-motion-safe";

function loadInteractiveCart() {
  return import("@/app/[locale]/(root)/components/sections/hero/interactive-hero-cart");
}

const InteractiveHeroCart = dynamic(loadInteractiveCart, {
  ssr: false,
  loading: StillCart,
});

/** Only a mouse makes the cart follow, so phones never download what that needs. */
export default function HeroCart() {
  const isFinePointer = useFinePointer();
  const isReducedMotion = useReducedMotionSafe();
  const isInteractive = isFinePointer && !isReducedMotion;
  const isPreloaded = useIsPreloaded(loadInteractiveCart, isInteractive);

  return isInteractive && isPreloaded ? <InteractiveHeroCart /> : <StillCart />;
}
