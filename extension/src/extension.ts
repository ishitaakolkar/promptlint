import * as vscode from "vscode";
import { analyze } from "./engine/analyzer";
import { suggestFix } from "./engine/fix";
import { AnalysisResult, Issue, Severity } from "./engine/types";

const SEVERITY_MAP: Record<Severity, vscode.DiagnosticSeverity> = {
  [Severity.INFO]: vscode.DiagnosticSeverity.Information,
  [Severity.WARNING]: vscode.DiagnosticSeverity.Warning,
  [Severity.ERROR]: vscode.DiagnosticSeverity.Error,
  [Severity.CRITICAL]: vscode.DiagnosticSeverity.Error,
};

const RUN_MANUAL = "manual";
const RUN_ON_SAVE = "onSave";
const RUN_ON_TYPE = "onType";
const DEBOUNCE_MS = 400;

let diagnostics: vscode.DiagnosticCollection;
let statusBar: vscode.StatusBarItem;
let debounceTimer: NodeJS.Timeout | undefined;

export function activate(context: vscode.ExtensionContext) {
  diagnostics = vscode.languages.createDiagnosticCollection("promptlint");
  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.command = "promptlint.analyze";
  context.subscriptions.push(diagnostics, statusBar);

  context.subscriptions.push(
    vscode.commands.registerCommand("promptlint.analyze", () => runAnalyze(true)),
    vscode.commands.registerCommand("promptlint.fix", () => runFix())
  );

  // Code action to apply the deterministic improvement.
  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider("*", new PromptLintActions(), {
      providedCodeActionKinds: PromptLintActions.kinds,
    })
  );

  // Automatic analysis. The manual command always runs; the listeners below
  // respect the configured run mode and file scoping.
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (runMode() === RUN_ON_SAVE || runMode() === RUN_ON_TYPE) analyzeDocument(doc, false);
    }),
    vscode.workspace.onDidOpenTextDocument((doc) => analyzeDocument(doc, false)),
    vscode.workspace.onDidChangeTextDocument((e) => onChange(e.document)),
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor) analyzeDocument(editor.document, false);
      else idleStatusBar();
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => diagnostics.delete(doc.uri))
  );

  // Analyze whatever is already open, and show the status bar from the start.
  if (vscode.window.activeTextEditor) {
    analyzeDocument(vscode.window.activeTextEditor.document, false);
  } else {
    idleStatusBar();
  }
}

export function deactivate() {
  if (debounceTimer) clearTimeout(debounceTimer);
  diagnostics?.dispose();
  statusBar?.dispose();
}

function config() {
  return vscode.workspace.getConfiguration("promptlint");
}

function runMode(): string {
  return config().get<string>("run", RUN_ON_SAVE);
}

/** Whether automatic analysis should touch this document. */
function isLintable(doc: vscode.TextDocument): boolean {
  if (doc.uri.scheme !== "file" && doc.uri.scheme !== "untitled") return false;
  if (config().get<boolean>("includeAllFiles", false)) return true;
  const languages = config().get<string[]>("languages", ["markdown", "plaintext"]);
  if (languages.includes(doc.languageId)) return true;
  // Always lint explicit prompt files regardless of language mapping.
  return /\.prompt(\.|$)/i.test(doc.fileName);
}

function onChange(doc: vscode.TextDocument) {
  // Edited text invalidates the squiggles immediately; don't leave stale spans.
  diagnostics.delete(doc.uri);
  if (runMode() !== RUN_ON_TYPE || !isLintable(doc)) {
    idleStatusBar();
    return;
  }
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => analyzeDocument(doc, false), DEBOUNCE_MS);
}

/** Analyze a document if it is in scope (used by the automatic listeners). */
function analyzeDocument(doc: vscode.TextDocument, notify: boolean) {
  if (!isLintable(doc)) {
    idleStatusBar();
    return;
  }
  const text = doc.getText();
  if (!text.trim()) {
    diagnostics.delete(doc.uri);
    idleStatusBar();
    return;
  }
  const result = analyze(text);
  publishDiagnostics(doc, result, 0);
  updateStatusBar(result);
  if (notify) showSummary(result);
}

/** The manual command: honours selection, ignores file scoping, and notifies. */
function runAnalyze(notify: boolean) {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showWarningMessage("PromptLint: open a file to analyze.");
    return;
  }

  const doc = editor.document;
  const selectionOnly = config().get<boolean>("analyzeSelectionOnly", false);

  let text: string;
  let baseOffset: number;
  if (selectionOnly && !editor.selection.isEmpty) {
    text = doc.getText(editor.selection);
    baseOffset = doc.offsetAt(editor.selection.start);
  } else {
    text = doc.getText();
    baseOffset = 0;
  }

  if (!text.trim()) {
    vscode.window.showWarningMessage("PromptLint: nothing to analyze.");
    return;
  }

  const result = analyze(text);
  publishDiagnostics(doc, result, baseOffset);
  updateStatusBar(result);
  if (notify) showSummary(result);
}

/** Apply the deterministic improved prompt to the document or selection. */
async function runFix() {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showWarningMessage("PromptLint: open a file to improve.");
    return;
  }
  const doc = editor.document;
  const hasSelection = !editor.selection.isEmpty;
  const range = hasSelection
    ? editor.selection
    : new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length));
  const text = doc.getText(range);
  if (!text.trim()) {
    vscode.window.showWarningMessage("PromptLint: nothing to improve.");
    return;
  }

  const { improved, applied, before, after } = suggestFix(text);
  if (applied.length === 0) {
    vscode.window.showInformationMessage(
      `PromptLint: no deterministic fixes to apply (score ${before.overallScore}/100).`
    );
    return;
  }

  const edit = new vscode.WorkspaceEdit();
  edit.replace(doc.uri, range, improved);
  await vscode.workspace.applyEdit(edit);
  vscode.window.showInformationMessage(
    `PromptLint: applied ${applied.length} improvement(s), score ${before.overallScore} → ${after.overallScore}.`
  );
}

function publishDiagnostics(
  doc: vscode.TextDocument,
  result: AnalysisResult,
  baseOffset: number
) {
  const diags: vscode.Diagnostic[] = result.issues.map((issue) => {
    const range = rangeForIssue(doc, issue, baseOffset);
    const diag = new vscode.Diagnostic(
      range,
      `${issue.message}\n→ ${issue.recommendation}`,
      SEVERITY_MAP[issue.severity]
    );
    diag.source = "PromptLint";
    diag.code = issue.ruleId;
    return diag;
  });
  diagnostics.set(doc.uri, diags);
}

function rangeForIssue(
  doc: vscode.TextDocument,
  issue: Issue,
  baseOffset: number
): vscode.Range {
  if (issue.span) {
    const start = doc.positionAt(baseOffset + issue.span.start);
    const end = doc.positionAt(baseOffset + issue.span.end);
    return new vscode.Range(start, end);
  }
  // No span (whole-prompt issue): anchor to the first line.
  const first = doc.lineAt(doc.positionAt(baseOffset).line);
  return first.range;
}

function updateStatusBar(result: AnalysisResult) {
  const icon =
    result.overallScore >= 80 ? "$(pass)" : result.overallScore >= 50 ? "$(warning)" : "$(error)";
  statusBar.text = `${icon} PromptLint ${result.overallScore}/100`;
  statusBar.tooltip = result.categoryScores
    .map((c) => `${c.category}: ${c.score}`)
    .join("  •  ");
  statusBar.show();
}

function idleStatusBar() {
  statusBar.text = "$(search) PromptLint";
  statusBar.tooltip = "Run PromptLint: Analyze Prompt";
  statusBar.show();
}

function showSummary(result: AnalysisResult) {
  const d = result.severityDistribution;
  const counts = `${d.CRITICAL} critical · ${d.ERROR} error · ${d.WARNING} warning · ${d.INFO} info`;
  if (result.issues.length === 0) {
    vscode.window.showInformationMessage(
      `PromptLint: score ${result.overallScore}/100 — no issues found.`
    );
  } else {
    vscode.window.showInformationMessage(
      `PromptLint: score ${result.overallScore}/100 — ${result.issues.length} issue(s): ${counts}. See Problems panel.`
    );
  }
}

/** Offers "Improve prompt" as a quick fix on PromptLint diagnostics. */
class PromptLintActions implements vscode.CodeActionProvider {
  static readonly kinds = [vscode.CodeActionKind.QuickFix];

  provideCodeActions(
    _doc: vscode.TextDocument,
    _range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext
  ): vscode.CodeAction[] {
    const ours = context.diagnostics.some((d) => d.source === "PromptLint");
    if (!ours) return [];
    const action = new vscode.CodeAction(
      "PromptLint: apply deterministic improvements",
      vscode.CodeActionKind.QuickFix
    );
    action.command = { command: "promptlint.fix", title: "PromptLint: Improve Prompt" };
    return [action];
  }
}
