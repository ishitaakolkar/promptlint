import * as vscode from "vscode";
import { analyze } from "./engine/analyzer";
import { AnalysisResult, Issue, Severity } from "./engine/types";

const SEVERITY_MAP: Record<Severity, vscode.DiagnosticSeverity> = {
  [Severity.INFO]: vscode.DiagnosticSeverity.Information,
  [Severity.WARNING]: vscode.DiagnosticSeverity.Warning,
  [Severity.ERROR]: vscode.DiagnosticSeverity.Error,
  [Severity.CRITICAL]: vscode.DiagnosticSeverity.Error,
};

let diagnostics: vscode.DiagnosticCollection;
let statusBar: vscode.StatusBarItem;

export function activate(context: vscode.ExtensionContext) {
  diagnostics = vscode.languages.createDiagnosticCollection("promptlint");
  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.command = "promptlint.analyze";
  context.subscriptions.push(diagnostics, statusBar);

  context.subscriptions.push(
    vscode.commands.registerCommand("promptlint.analyze", () => runAnalyze())
  );
}

export function deactivate() {
  diagnostics?.dispose();
  statusBar?.dispose();
}

function runAnalyze() {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showWarningMessage("PromptLint: open a file to analyze.");
    return;
  }

  const doc = editor.document;
  const selectionOnly = vscode.workspace
    .getConfiguration("promptlint")
    .get<boolean>("analyzeSelectionOnly", false);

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
  showSummary(result);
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
