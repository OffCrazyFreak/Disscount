"use client";

import { Component, ReactNode } from "react";

import {
  isChunkLoadError,
  reloadAfterChunkLoadError,
} from "@/lib/pwa/chunk-load-recovery";

interface IMapErrorBoundaryProps {
  /** `isCodeMissing` when the map did not download, rather than fail in this browser. */
  renderFallback: (isCodeMissing: boolean) => ReactNode;
  children: ReactNode;
}

interface IMapErrorBoundaryState {
  failed: boolean;
  isCodeMissing: boolean;
}

/** MapLibre 6 throws from its constructor without WebGL2; a class because only a class can catch. */
export default class MapErrorBoundary extends Component<
  IMapErrorBoundaryProps,
  IMapErrorBoundaryState
> {
  state: IMapErrorBoundaryState = { failed: false, isCodeMissing: false };

  static getDerivedStateFromError(error: unknown): IMapErrorBoundaryState {
    return { failed: true, isCodeMissing: isChunkLoadError(error) };
  }

  componentDidCatch(error: unknown) {
    // A stale MapLibre chunk after a deploy is caught here before the route boundary could recover it.
    if (reloadAfterChunkLoadError(error)) return;

    console.warn("[map] could not start", error);
  }

  render() {
    const { failed, isCodeMissing } = this.state;

    return failed
      ? this.props.renderFallback(isCodeMissing)
      : this.props.children;
  }
}
