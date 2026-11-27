# Changelog

All notable changes to the PromptLint extension are documented here.

## [0.1.0]

### Added
- **Automatic analysis.** Lints on save by default; `promptlint.run` switches
  between `manual`, `onSave`, and `onType` (debounced).
- **File scoping.** Automatic analysis targets `markdown` and `plaintext` plus
  any `*.prompt` file by default (`promptlint.languages`,
  `promptlint.includeAllFiles`), so source files are not flooded with findings.
- **Improve Prompt command** (`promptlint.fix`) and a quick-fix code action that
  apply deterministic, rule-driven improvements to a prompt and report the
  score change.
- Always-visible status-bar score with an idle state before the first run.

### Changed
- **Rebalanced scoring.** A CRITICAL safety issue now caps the overall score at
  40 and an ERROR at 70, so prompt-injection and clearly broken prompts can no
  longer score in the 90s.
- `CONFLICTING_INSTRUCTIONS` now requires a contrast connector, removing false
  positives such as "a brief summary of the detailed report".
- Stale diagnostics are cleared immediately on edit instead of lingering with
  outdated offsets.

### Fixed
- Role detection no longer treats phrases like "as a result," as a persona.
