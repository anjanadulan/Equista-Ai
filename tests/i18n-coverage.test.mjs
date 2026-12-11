import assert from "node:assert/strict"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"
import ts from "typescript"

const visibleProps = new Set([
  "aria-label",
  "aria-description",
  "aria-valuetext",
  "placeholder",
  "title",
  "alt",
  "label",
  "hint",
  "detail",
  "linkLabel",
  "description",
  "legend",
  "caption",
  "note",
  "confirmLabel",
  "cancelLabel",
  "pendingLabel",
  "message",
])

// These brand wordmark fragments and the documentation filename are displayed
// verbatim. CSS, routes, form values and JSX attributes outside visibleProps
// are structural, so they do not participate in the scan.
const verbatim = new Set([
  "EquistaAI",
  "equista",
  "ai",
  "NIBM",
  "PIN",
  "docs/analytics.md",
])
const hasCopy = (value) => /[A-Za-z]/.test(value) && !verbatim.has(value.trim())

async function tsxFiles(folder) {
  return (
    await Promise.all(
      (await readdir(folder, { withFileTypes: true })).map((entry) => {
        const path = new URL(
          entry.name + (entry.isDirectory() ? "/" : ""),
          folder
        )
        return entry.isDirectory()
          ? tsxFiles(path)
          : entry.name.endsWith(".tsx")
            ? [path]
            : []
      })
    )
  ).flat()
}

function visitVisibleExpression(node, check) {
  if (ts.isStringLiteralLike(node)) check(node, node.text)
  else if (ts.isTemplateExpression(node)) {
    check(
      node,
      [
        node.head.text,
        ...node.templateSpans.map((span) => span.literal.text),
      ].join("")
    )
  } else if (ts.isConditionalExpression(node)) {
    visitVisibleExpression(node.whenTrue, check)
    visitVisibleExpression(node.whenFalse, check)
  } else if (ts.isBinaryExpression(node)) {
    const operator = node.operatorToken.kind
    if (
      [
        ts.SyntaxKind.PlusToken,
        ts.SyntaxKind.QuestionQuestionToken,
        ts.SyntaxKind.BarBarToken,
      ].includes(operator)
    ) {
      visitVisibleExpression(node.left, check)
    }
    if (
      [
        ts.SyntaxKind.PlusToken,
        ts.SyntaxKind.QuestionQuestionToken,
        ts.SyntaxKind.BarBarToken,
        ts.SyntaxKind.AmpersandAmpersandToken,
      ].includes(operator)
    ) {
      visitVisibleExpression(node.right, check)
    }
  } else if (ts.isParenthesizedExpression(node))
    visitVisibleExpression(node.expression, check)
}

test("app and components do not render unlocalized JSX copy", async () => {
  const failures = []
  for (const folder of ["app", "components"]) {
    for (const file of await tsxFiles(
      new URL(`../${folder}/`, import.meta.url)
    )) {
      const source = ts.createSourceFile(
        file.pathname,
        await readFile(file, "utf8"),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX
      )
      const check = (node, text) => {
        if (!hasCopy(text)) return
        const { line, character } = source.getLineAndCharacterOfPosition(
          node.getStart(source)
        )
        failures.push(
          `${decodeURIComponent(file.pathname)}:${line + 1}:${character + 1} ${text.trim()}`
        )
      }
      function visit(node) {
        if (ts.isJsxText(node)) check(node, node.getText().trim())
        if (
          ts.isJsxAttribute(node) &&
          visibleProps.has(node.name.getText()) &&
          node.initializer &&
          ts.isStringLiteral(node.initializer)
        ) {
          check(node.initializer, node.initializer.text)
        }
        if (ts.isJsxExpression(node) && node.expression) {
          const parent = node.parent
          if (
            !ts.isJsxAttribute(parent) ||
            visibleProps.has(parent.name.getText())
          ) {
            visitVisibleExpression(node.expression, check)
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(source)
    }
  }
  assert.deepEqual(failures, [], "Move visible copy into the dictionaries")
})
