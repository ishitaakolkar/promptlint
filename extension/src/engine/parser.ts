// TypeScript port of promptlint.parser — heuristic, deterministic.

import { ParsedPrompt } from "./types";

const SENTENCE_SPLIT = /(?<=[.!?])\s+|\n+/;
const LIST_MARKER = /^\s*(?:[-*•]|\d+[.)])\s+/;

const ROLE_PATTERNS: RegExp[] = [
  /you are (?:an?\s+)?([^.\n]{3,60})/i,
  /act as (?:an?\s+)?([^.\n]{3,60})/i,
  /as an? ([^,.\n]{3,60})[,.]/i,
];

// Phrases like "as a result," match the loose role pattern but name no persona.
const ROLE_STOPWORDS = new Set([
  "result", "matter", "rule", "consequence", "example", "reminder", "follows",
  "shown", "mentioned", "described", "noted", "always", "usual", "whole",
  "group", "team", "part", "side", "bonus",
]);

const CONSTRAINT_KEYWORDS = [
  "must", "should", "do not", "don't", "never", "only", "at most",
  "at least", "no more than", "limit", "maximum", "minimum", "within", "exactly",
];

const OUTPUT_KEYWORDS = [
  "json", "markdown", "table", "csv", "xml", "yaml", "bullet", "list",
  "format", "schema", "respond with", "return", "output",
];

const OBJECTIVE_KEYWORDS = [
  "goal", "objective", "your task", "the task is", "in order to", "so that",
  "summarize", "generate", "write", "create", "analyze", "classify",
  "extract", "translate", "explain", "describe", "compare", "draft",
  "compose", "review", "rewrite", "evaluate", "identify",
];

const IMPERATIVE_START =
  /^(write|create|generate|summarize|analyze|explain|list|provide|make|build|describe|translate|classify|extract|compare|give|produce|draft|review|find|identify|ensure|use|format|return)\b/i;

function segments(raw: string): string[] {
  const out: string[] = [];
  for (const chunk of raw.split(SENTENCE_SPLIT)) {
    const cleaned = chunk.replace(LIST_MARKER, "").trim();
    if (cleaned) out.push(cleaned);
  }
  return out;
}

export function parse(raw: string): ParsedPrompt {
  const parsed: ParsedPrompt = {
    raw,
    instructions: [],
    constraints: [],
    objectives: [],
    outputRequirements: [],
    role: null,
    sections: raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean),
    wordCount: raw.split(/\s+/).filter(Boolean).length,
  };

  for (const pat of ROLE_PATTERNS) {
    const m = pat.exec(raw);
    if (m) {
      const candidate = m[1].trim();
      const firstWord = candidate.toLowerCase().split(/\s+/)[0] ?? "";
      if (ROLE_STOPWORDS.has(firstWord)) continue;
      parsed.role = candidate;
      break;
    }
  }

  for (const seg of segments(raw)) {
    const low = seg.toLowerCase();
    const isInstruction = IMPERATIVE_START.test(seg) || seg.endsWith(":");

    if (CONSTRAINT_KEYWORDS.some((k) => low.includes(k))) parsed.constraints.push(seg);
    if (OUTPUT_KEYWORDS.some((k) => low.includes(k))) parsed.outputRequirements.push(seg);
    if (OBJECTIVE_KEYWORDS.some((k) => low.includes(k))) parsed.objectives.push(seg);
    if (isInstruction) parsed.instructions.push(seg);
  }

  return parsed;
}
