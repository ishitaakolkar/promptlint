// Orchestration + scoring (TS port of analyzer.py + scoring.py).

import { parse } from "./parser";
import { RULES } from "./rules";
import {
  AnalysisResult,
  Category,
  CategoryScore,
  Issue,
  SEVERITY_WEIGHT,
  Severity,
} from "./types";

const clamp = (v: number) => Math.max(0, Math.min(100, v));

export function analyze(prompt: string): AnalysisResult {
  const parsed = parse(prompt);

  let issues: Issue[] = [];
  for (const rule of RULES) issues = issues.concat(rule.check(parsed));

  // Stable ordering: by source position, then severity (desc), then rule id.
  issues.sort((a, b) => {
    const pa = a.span ? a.span.start : 1_000_000;
    const pb = b.span ? b.span.start : 1_000_000;
    if (pa !== pb) return pa - pb;
    const wa = SEVERITY_WEIGHT[a.severity];
    const wb = SEVERITY_WEIGHT[b.severity];
    if (wa !== wb) return wb - wa;
    return a.ruleId.localeCompare(b.ruleId);
  });

  // Per-category penalties.
  const penalties: Record<Category, number> = {
    [Category.CLARITY]: 0,
    [Category.CONTEXT]: 0,
    [Category.CONSTRAINTS]: 0,
    [Category.STRUCTURE]: 0,
    [Category.SAFETY]: 0,
    [Category.RELIABILITY]: 0,
  };
  for (const issue of issues) penalties[issue.category] += SEVERITY_WEIGHT[issue.severity];

  const categoryScores: CategoryScore[] = (Object.values(Category) as Category[]).map(
    (category) => ({ category, score: clamp(100 - penalties[category]) })
  );
  const overallScore = Math.round(
    categoryScores.reduce((s, c) => s + c.score, 0) / categoryScores.length
  );

  // Deduplicated recommendations, order preserved.
  const seen = new Set<string>();
  const recommendations: string[] = [];
  for (const i of issues) {
    if (!seen.has(i.recommendation)) {
      seen.add(i.recommendation);
      recommendations.push(i.recommendation);
    }
  }

  const severityDistribution: Record<Severity, number> = {
    [Severity.INFO]: 0,
    [Severity.WARNING]: 0,
    [Severity.ERROR]: 0,
    [Severity.CRITICAL]: 0,
  };
  for (const i of issues) severityDistribution[i.severity] += 1;

  return { prompt, overallScore, categoryScores, issues, recommendations, severityDistribution };
}
