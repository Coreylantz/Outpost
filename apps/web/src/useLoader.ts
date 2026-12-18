import { useLayoutEffect, useState } from "react";

const delayMs = 300;
const minimumMs = 400;

export function useLoader(pending: boolean) {
  const [phase, setPhase] = useState<"hidden" | "minimum" | "elapsed">("hidden");

  useLayoutEffect(() => {
    if (phase === "hidden" && pending) {
      const timer = setTimeout(() => setPhase("minimum"), delayMs);
      return () => clearTimeout(timer);
    }
  }, [phase, pending]);

  useLayoutEffect(() => {
    if (phase !== "minimum") return;
    const timer = setTimeout(() => setPhase("elapsed"), minimumMs);
    return () => clearTimeout(timer);
  }, [phase]);

  if (phase === "elapsed" && !pending) setPhase("hidden");
  return phase !== "hidden";
}
