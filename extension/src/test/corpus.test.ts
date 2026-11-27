// Golden-corpus parity test.
//
// Asserts the TypeScript engine against fixtures/corpus.json, the same file the
// Python core checks (tests/test_corpus.py). The two implementations therefore
// cannot silently drift apart.

import { test } from "node:test";
import assert from "node:assert";
import * as fs from "node:fs";
import * as path from "node:path";
import { analyze } from "../engine/analyzer";
import { Severity } from "../engine/types";

interface Case {
  prompt: string;
  overall_score: number;
  rule_ids: string[];
  severity_distribution: Record<string, number>;
}

// Compiled location: out/test/corpus.test.js -> repo root is three up.
const corpusPath = path.resolve(__dirname, "..", "..", "..", "fixtures", "corpus.json");
const cases: Case[] = JSON.parse(fs.readFileSync(corpusPath, "utf-8")).cases;

for (const c of cases) {
  test(`corpus: ${c.prompt.slice(0, 40)}`, () => {
    const r = analyze(c.prompt);
    assert.strictEqual(r.overallScore, c.overall_score, `score for "${c.prompt}"`);
    assert.deepStrictEqual(
      [...new Set(r.issues.map((i) => i.ruleId))].sort(),
      c.rule_ids,
      `rule ids for "${c.prompt}"`
    );
    const dist: Record<string, number> = {
      [Severity.INFO]: 0,
      [Severity.WARNING]: 0,
      [Severity.ERROR]: 0,
      [Severity.CRITICAL]: 0,
    };
    for (const i of r.issues) dist[i.severity] += 1;
    assert.deepStrictEqual(dist, c.severity_distribution, `severity dist for "${c.prompt}"`);
  });
}
