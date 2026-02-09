"use client";

import { animate } from "framer-motion";
import { useEffect, useState } from "react";

interface CountUpProps {
  value: number;
  format?: (value: number) => string;
  duration?: number;
  delay?: number;
  className?: string;
}

export function CountUp({ value, format, duration = 0.8, delay = 0, className }: CountUpProps) {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    const controls = animate(0, value, {
      duration,
      delay,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        setDisplayValue(Math.round(latest * 100) / 100);
      }
    });

    return () => controls.stop();
  }, [delay, duration, value]);

  return <span className={className}>{format ? format(displayValue) : String(displayValue)}</span>;
}
