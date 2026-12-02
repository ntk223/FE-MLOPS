import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { findForbiddenUiTerms } from '../src/content/advisor-copy';

// Add worker-owned static copy sources here after they migrate their page copy.
const STATIC_COPY_SOURCES = ['src/content/advisor-copy.ts'];
export function runCopyForbiddenTests(): void {
  for (const path of STATIC_COPY_SOURCES) {
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    function visit(node: ts.Node): void {
      if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'FORBIDDEN_UI_TERMS') return;
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
        // Property keys and import paths are identifiers, not displayed copy.
        if ((ts.isPropertyAssignment(node.parent) && node.parent.name === node) || ts.isImportDeclaration(node.parent)) return;
        assert.deepStrictEqual(findForbiddenUiTerms(node.text), [], `${path}: ${node.text}`);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
}
