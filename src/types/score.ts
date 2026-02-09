export type LetterGrade = "A" | "B" | "C" | "D" | "F";

export interface ScoreWeights {
  waste: number;
  scope: number;
  retry: number;
  efficiency: number;
}

export interface ScoreComponents {
  waste: number;
  scope: number;
  retry: number;
  efficiency: number;
}

export interface ScoreResult extends ScoreComponents {
  overall: number;
  grade: LetterGrade;
  weights: ScoreWeights;
}
