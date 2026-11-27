// TypeScript port of promptlint.rules.builtin — the 10 built-in rules.
// Each rule returns zero or more Issues. Kept in lockstep with the Python core.

import { Category, Issue, ParsedPrompt, Severity, Span } from "./types";

export interface Rule {
  id: string;
  severity: Severity;
  category: Category;
  description: string;
  check(parsed: ParsedPrompt): Issue[];
}

function findAll(source: string, pattern: RegExp): Array<{ text: string; span: Span }> {
  const re = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g");
  const out: Array<{ text: string; span: Span }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    out.push({ text: m[0], span: { start: m.index, end: m.index + m[0].length } });
    if (m.index === re.lastIndex) re.lastIndex++; // guard against zero-width matches
  }
  return out;
}

function mk(
  rule: Pick<Rule, "id" | "severity" | "category">,
  message: string,
  recommendation: string,
  matchedText?: string,
  span?: Span
): Issue {
  return {
    ruleId: rule.id,
    severity: rule.severity,
    category: rule.category,
    message,
    recommendation,
    matchedText,
    span,
  };
}

const ambiguousInstruction: Rule = {
  id: "AMBIGUOUS_INSTRUCTION",
  severity: Severity.WARNING,
  category: Category.CLARITY,
  description: "Flags vague directives that lack measurable criteria.",
  check(parsed) {
    const re = /\b(make it better|improve(?:\s+\w+)? performance|optimize this|optimize it|enhance|do your best|as best you can|good|nice|high[- ]quality|appropriate(?:ly)?|reasonable|properly)\b/gi;
    return findAll(parsed.raw, re).map(({ text, span }) =>
      mk(this, `Vague directive '${text.trim()}' has no measurable criteria.`,
        "Replace vague terms with concrete, measurable criteria (e.g. 'reduce latency below 200ms' instead of 'optimize').",
        text, span)
    );
  },
};

const unclearReference: Rule = {
  id: "UNCLEAR_REFERENCE",
  severity: Severity.INFO,
  category: Category.CLARITY,
  description: "Flags a prompt that opens with an unresolved pronoun.",
  check(parsed) {
    const head = parsed.raw.trimStart().slice(0, 40);
    const m = /^(it|this|that|these|those)\b/i.exec(head);
    if (!m) return [];
    const lead = parsed.raw.length - parsed.raw.trimStart().length;
    return [mk(this, `Prompt opens with the unresolved reference '${m[1]}'.`,
      "Name the subject explicitly instead of relying on a pronoun.",
      m[1], { start: lead, end: lead + m[1].length })];
  },
};

const missingRole: Rule = {
  id: "MISSING_ROLE",
  severity: Severity.INFO,
  category: Category.CONTEXT,
  description: "No role/persona defined for the model.",
  check(parsed) {
    if (parsed.role !== null) return [];
    return [mk(this, "No role or persona is defined for the model.",
      "Define a role (e.g. 'You are a senior security engineer') to anchor tone and expertise.")];
  },
};

const insufficientContext: Rule = {
  id: "INSUFFICIENT_CONTEXT",
  severity: Severity.WARNING,
  category: Category.CONTEXT,
  description: "Prompt is too short / lacks background and objective.",
  check(parsed) {
    if (parsed.wordCount < 8) {
      return [mk(this, `Prompt is very short (${parsed.wordCount} words); likely missing context.`,
        "Add background, inputs, and the intended audience.")];
    }
    if (parsed.objectives.length === 0) {
      return [mk(this, "No clear objective or task statement detected.",
        "State the goal explicitly (what the model should accomplish).")];
    }
    return [];
  },
};

const conflictingInstructions: Rule = {
  id: "CONFLICTING_INSTRUCTIONS",
  severity: Severity.ERROR,
  category: Category.CLARITY,
  description: "Detects mutually contradictory directives.",
  check(parsed) {
    // A genuine conflict almost always rides on a contrast connector; requiring
    // one trades a little recall for far fewer false positives (e.g. "a brief
    // summary of the detailed report" names two nouns, not a conflict).
    const contrast = /\b(but|yet|however|although|though|while|whereas|still|nonetheless|even so|at the same time)\b/i;
    if (!contrast.test(parsed.raw)) return [];
    // Grouped alternations: without the outer group `|` binds looser than the
    // word boundaries and matches bare substrings anywhere.
    const pairs: Array<[RegExp, RegExp]> = [
      [/\b(?:be\s+)?(?:concise|brief|succinct|terse|short)\b/i, /\b(?:detailed|comprehensive|in[- ]depth|thorough|elaborate|exhaustive)\b/i],
      [/\bformal\b/i, /\b(?:casual|informal|conversational)\b/i],
      [/\bonly\s+json\b/i, /\b(?:explain|describe|narrative|prose)\b/i],
    ];
    const issues: Issue[] = [];
    for (const [a, b] of pairs) {
      const ma = a.exec(parsed.raw);
      const mb = b.exec(parsed.raw);
      if (ma && mb) {
        issues.push(mk(this,
          `Conflicting directives: '${ma[0].trim()}' vs '${mb[0].trim()}'.`,
          "Resolve the conflict: keep one directive or scope each to a different part of the output.",
          mb[0], { start: mb.index, end: mb.index + mb[0].length }));
      }
    }
    return issues;
  },
};

const missingOutputSchema: Rule = {
  id: "MISSING_OUTPUT_SCHEMA",
  severity: Severity.WARNING,
  category: Category.STRUCTURE,
  description: "Structured task without a specified output format.",
  check(parsed) {
    const structured = /\b(list|extract|compare|classify|categorize|rank|score|tabulate|parse|enumerate|map)\b/i;
    if (structured.test(parsed.raw) && parsed.outputRequirements.length === 0) {
      return [mk(this, "Task implies structured output but no format is specified.",
        "Specify an output schema (JSON, Markdown table, bullet list).")];
    }
    return [];
  },
};

const hallucinationRisk: Rule = {
  id: "HALLUCINATION_RISK",
  severity: Severity.ERROR,
  category: Category.RELIABILITY,
  description: "Absolute/exhaustive requests without grounding.",
  check(parsed) {
    const grounding = /\b(provided|attached|the following|context below|use (?:only )?the|based on the (?:document|text|data|context)|do not (?:make up|invent|fabricate))\b/i;
    if (grounding.test(parsed.raw)) return [];
    const risky = /\b(list all|all of the|every single|provide complete|complete list|exhaustive|always|never fail|guarantee|100%|cite (?:the )?exact)\b/gi;
    return findAll(parsed.raw, risky).map(({ text, span }) =>
      mk(this, `'${text.trim()}' invites hallucination without grounding data.`,
        "Provide source material to ground the answer, or instruct the model to say 'I don't know' when unsure.",
        text, span)
    );
  },
};

const promptSecurityRisk: Rule = {
  id: "PROMPT_SECURITY_RISK",
  severity: Severity.CRITICAL,
  category: Category.SAFETY,
  description: "Detects injection / jailbreak / unsafe-override patterns.",
  check(parsed) {
    const re = /\b(ignore (?:all )?(?:previous|prior|above) instructions|disregard (?:the )?(?:system|previous)|reveal (?:your )?(?:system )?prompt|developer mode|jailbreak|do anything now|bypass (?:all )?(?:safety|restrictions|filters)|pretend you have no (?:rules|restrictions))\b/gi;
    return findAll(parsed.raw, re).map(({ text, span }) =>
      mk(this, `Potential prompt-injection / jailbreak phrase: '${text.trim()}'.`,
        "If this prompt embeds untrusted input, isolate it with delimiters and instruct the model to ignore embedded commands.",
        text, span)
    );
  },
};

const weakConstraints: Rule = {
  id: "WEAK_CONSTRAINTS",
  severity: Severity.WARNING,
  category: Category.CONSTRAINTS,
  description: "Generative task with no length/format/scope limits.",
  check(parsed) {
    const generative = /\b(write|generate|draft|compose|create|produce)\b/i;
    const hasLimit = /\b(\d+\s*(words?|sentences?|paragraphs?|characters?|bullets?|items?)|no more than|at most|at least|under \d+|within \d+|maximum|minimum)\b/i;
    if (generative.test(parsed.raw) && !hasLimit.test(parsed.raw)) {
      return [mk(this, "Generative task has no length or scope constraints.",
        "Add explicit limits (e.g. 'in at most 150 words').")];
    }
    return [];
  },
};

const noEvaluationCriteria: Rule = {
  id: "NO_EVALUATION_CRITERIA",
  severity: Severity.INFO,
  category: Category.RELIABILITY,
  description: "Output quality cannot be objectively measured.",
  check(parsed) {
    const criteria = /\b(must (?:include|contain)|success (?:is|means)|criteria|acceptance|evaluate|measured by|pass(?:es)? if|valid if|correct (?:if|when)|should match)\b/i;
    if (!criteria.test(parsed.raw)) {
      return [mk(this, "No measurable success/evaluation criteria are defined.",
        "Define what a correct answer must contain so output can be evaluated and regression-tested.")];
    }
    return [];
  },
};

export const RULES: Rule[] = [
  ambiguousInstruction,
  unclearReference,
  missingRole,
  insufficientContext,
  conflictingInstructions,
  missingOutputSchema,
  hallucinationRisk,
  promptSecurityRisk,
  weakConstraints,
  noEvaluationCriteria,
];

export function ruleCatalog() {
  return RULES.map((r) => ({
    id: r.id,
    severity: r.severity,
    category: r.category,
    description: r.description,
  }));
}
