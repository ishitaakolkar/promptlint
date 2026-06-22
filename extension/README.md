# PromptLint — VS Code Extension

Static analysis for LLM prompts, right in your editor. Self-contained: the rule
engine is ported to TypeScript, so it runs entirely in the extension host — no
Python, no server, works offline.

## Features

- **PromptLint: Analyze Prompt** command (Command Palette).
- Inline diagnostics in the Problems panel with the exact offending span
  underlined, the rule id as the code, and the recommendation in the message.
- Status-bar score (`✓ PromptLint 82/100`) with per-category breakdown on hover.
- Optional `promptlint.analyzeSelectionOnly` setting to lint just the selection.

The 10 built-in rules mirror the Python core (clarity, context, constraints,
structure, safety, reliability).

## Develop

```bash
cd extension
npm install
npm run compile      # or: npm run watch
npm test             # 12 engine parity tests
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
rule changes in one, change it in the other; the parity tests guard behaviour.
