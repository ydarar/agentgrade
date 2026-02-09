"use client";

import { LayoutGroup, MotionConfig } from "framer-motion";

interface MotionRootProps {
  children: React.ReactNode;
}

export function MotionRoot({ children }: MotionRootProps) {
  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup id="workbench-grade-layout">{children}</LayoutGroup>
    </MotionConfig>
  );
}
