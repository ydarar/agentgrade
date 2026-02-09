import { motion } from "framer-motion";
import type { Grade } from "@/lib/types";

interface GradeChipProps {
  id: string;
  grade: Grade;
  color: string;
  size?: "sm" | "lg";
}

export function GradeChip({ id, grade, color, size = "sm" }: GradeChipProps) {
  return (
    <motion.span
      layoutId={`grade-${id}`}
      className={`grade-letter grade-glow font-display inline-block ${
        size === "lg" ? "text-[64px] leading-[0.95]" : "text-lg"
      }`}
      style={{ color }}
    >
      {grade}
    </motion.span>
  );
}
