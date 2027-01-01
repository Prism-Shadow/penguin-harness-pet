import { useEffect, useState } from "react";
import { localDay } from "./usage.js";

/** Refresh daily rewards at local midnight, including after a suspended tab resumes. */
export function usePetDay() {
  const [day, setDay] = useState(() => localDay(new Date()));
  useEffect(() => {
    let timer: number;
    const sync = () => {
      window.clearTimeout(timer);
      const now = new Date();
      setDay(localDay(now));
      const next = new Date(now);
      next.setHours(24, 0, 0, 0);
      timer = window.setTimeout(sync, Math.max(1, next.getTime() - now.getTime()));
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pageshow", sync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pageshow", sync);
    };
  }, []);
  return day;
}
