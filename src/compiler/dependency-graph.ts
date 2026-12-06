import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { hash } from '../core/hash.ts';

/** Traverse source imports and local resources using the TypeScript parser. */
export async function moduleClosure(
  entry: URL,
  excluded: ReadonlySet<string> = new Set(),
): Promise<Map<string, string>> {
  const sources = new Map<string, string>();
  async function visit(url: URL): Promise<void> {
    if (excluded.has(url.href) || sources.has(url.href)) return;
    sources.set(url.href, '');
    const source = await readFile(url, 'utf8');
    sources.set(url.href, hash(source));
    const dependencies = new Set<string>();
    if (/\.(?:mjs|js|ts)$/.test(url.pathname)) {
      const tree = ts.createSourceFile(url.pathname, source, ts.ScriptTarget.Latest, true);
      function inspect(node: ts.Node): void {
        if (
          (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)
        ) {
          const specifier = node.moduleSpecifier.text;
          if (specifier.startsWith('.')) dependencies.add(specifier);
        }
        if (
          ts.isCallExpression(node) &&
          node.expression.kind === ts.SyntaxKind.ImportKeyword &&
          node.arguments.length === 1 &&
          ts.isStringLiteral(node.arguments[0]) &&
          node.arguments[0].text.startsWith('.')
        ) {
          dependencies.add(node.arguments[0].text);
        }
        if (
          ts.isNewExpression(node) &&
          node.expression.getText(tree) === 'URL' &&
          node.arguments?.length === 2
        ) {
          const [resource, base] = node.arguments;
          if (
            ts.isStringLiteral(resource) &&
            base.getText(tree) === 'import.meta.url' &&
            /^\.\.?\//.test(resource.text) &&
            /\.(?:json|py)$/.test(resource.text)
          )
            dependencies.add(resource.text);
        }
        ts.forEachChild(node, inspect);
      }
      inspect(tree);
    } else if (url.pathname.endsWith('.py')) {
      // Internal Python modules use relative imports within profile_atelier.
      for (const match of source.matchAll(/^from\s+\.([a-z_][\w.]*)\s+import\s+/gm))
        dependencies.add('./' + match[1].replaceAll('.', '/') + '.py');
    }
    await Promise.all([...dependencies].map((dependency) => visit(new URL(dependency, url))));
  }
  await visit(entry);
  return sources;
}

export async function rendererSignature(
  entry: URL,
  excluded?: ReadonlySet<string>,
): Promise<string> {
  const sources = await moduleClosure(entry, excluded);
  const root = new URL('../../', import.meta.url).href;
  return hash(
    JSON.stringify(
      [...sources]
        .map(([url, digest]) => [url.startsWith(root) ? url.slice(root.length) : url, digest])
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );
}
