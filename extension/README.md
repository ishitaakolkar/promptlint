# PromptLint — VS Code Extension

Static analysis for LLM prompts, right in your editor. Self-contained: the rule
engine is ported to TypeScript, so it runs entirely in the extension host — no
Python, no server, works offline.

## Features

- **Automatic analysis.** Lints on save by default. `promptlint.run` switches
  between `manual`, `onSave`, and `onType` (debounced). Stale diagnostics are
  cleared the moment you edit.
- **File scoping.** Auto-analysis targets `markdown`, `plaintext`, and any
  `*.prompt` file by default, so source files aren't flooded with findings.
  Widen with `promptlint.languages` or `promptlint.includeAllFiles`.
- Inline diagnostics in the Problems panel with the exact offending span
  underlined, the rule id as the code, and the recommendation in the message.
- **Improve Prompt** command (`promptlint.fix`) and a quick-fix code action that
  apply deterministic, rule-driven scaffolding and report the score change.
- Always-visible status-bar score (`✓ PromptLint 82/100`) with a per-category
  breakdown on hover.
- **Capped scoring:** a CRITICAL safety issue caps the overall score at 40 and
  an ERROR at 70, so a jailbreak can't score in the 90s.

The 10 built-in rules mirror the Python core (clarity, context, constraints,
structure, safety, reliability).

## Develop

```bash
cd extension
npm install
npm run compile      # or: npm run watch
npm test             # engine tests + shared-corpus parity (fixtures/corpus.json)
```

Press **F5** in VS Code (with this folder open) to launch an Extension
Development Host, then run **PromptLint: Analyze Prompt** on any file.

## Package / install

```bash
npm install -g @vscode/vsce
vsce package          # produces promptlint-0.1.0.vsix
code --install-extension promptlint-0.1.0.vsix
```

Publishing to the Marketplace uses `vsce publish` with a publisher account.

## Keeping in sync

The TS engine under `src/engine/` is a faithful port of the Python core. When a
rule changes in one, change it in the other. Both engines assert against the
same `fixtures/corpus.json`, so any drift in scores or fired rules fails the
tests on at least one side.
