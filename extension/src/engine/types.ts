// Core types for the PromptLint engine (TypeScript port of the Python core).
// Kept dependency-free so it runs in the VS Code extension host and in tests.

export enum Severity {
  INFO = "INFO",
  WARNING = "WARNING",
  ERROR = "ERROR",
  CRITICAL = "CRITICAL",
}

// Steep weights so a single serious issue moves the score. Kept in lockstep
// with promptlint.models.Severity.weight.
export const SEVERITY_WEIGHT: Record<Severity, number> = {
  [Severity.INFO]: 2,
  [Severity.WARNING]: 8,
  [Severity.ERROR]: 18,
  [Severity.CRITICAL]: 35,
};

// A prompt can never score above this ceiling if it carries an issue of the
// given severity. Ordered most-serious first. Mirrors scoring.SEVERITY_CAPS.
export const SEVERITY_CAPS: Array<[Severity, number]> = [
  [Severity.CRITICAL, 40],
  [Severity.ERROR, 70],
];

export enum Category {
  CLARITY = "clarity",
  CONTEXT = "context",
  CONSTRAINTS = "constraints",
  STRUCTURE = "structure",
  SAFETY = "safety",
  RELIABILITY = "reliability",
}

export interface Span {
  start: number;
  end: number;
}

export interface Issue {
  ruleId: string;
  severity: Severity;
  category: Category;
  message: string;
  recommendation: string;
  span?: Span;
  matchedText?: string;
}

export interface ParsedPrompt {
  raw: string;
  instructions: string[];
  constraints: string[];
  objectives: string[];
  outputRequirements: string[];
  role: string | null;
  sections: string[];
  wordCount: number;
}

export interface CategoryScore {
  category: Category;
  score: number;
}

export interface AnalysisResult {
  prompt: string;
  overallScore: number;
  categoryScores: CategoryScore[];
  issues: Issue[];
  recommendations: string[];
  severityDistribution: Record<Severity, number>;
}
