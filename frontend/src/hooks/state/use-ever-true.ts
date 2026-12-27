import { useState } from "react";

/** Stays true from the first time the value is, so what it mounts keeps its state and exit animation. */
export default function useEverTrue(value: boolean): boolean {
  const [everTrue, setEverTrue] = useState(value);
  if (value && !everTrue) setEverTrue(true);

  return value || everTrue;
}
