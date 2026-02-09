export type LetterGrade = "A" | "B" | "C" | "D" | "F";

export interface ScoreResult {
  score: number;
  grade: LetterGrade;
  components: {
    waste: number;
    scope: number;
    retries: number;
    efficiency: number;
  };
  weights: {
    waste: number;
    scope: number;
    retries: number;
    efficiency: number;
  };
}
