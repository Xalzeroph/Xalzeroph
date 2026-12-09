import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { hash } from '../core/hash.ts';

interface SourceModule {
  readonly digest: string;
  readonly dependencies: readonly string[];
}

export type ModuleCache = Map<string, Promise<SourceModule>>;

const sourceRoots = ['src/', 'python/', 'assets/'].map(
  (directory) => new URL('../../' + directory, import.meta.url).href,
);

async function readModule(url: URL): Promise<SourceModule> {
  const source = await readFile(url, 'utf8');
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
          /\.(?:json|py)$/.test(resource.text) &&
          // Runtime snapshot and receipt locations are not source modules.
          sourceRoots.some((root) => new URL(resource.text, url).href.startsWith(root))
        )
          dependencies.add(resource.text);
      }
      ts.forEachChild(node, inspect);
    }
    inspect(tree);
  } else if (url.pathname.endsWith('.py')) {
    // Internal Python modules use relative imports within profile_atelier.
    for (const match of source.matchAll(/^from\s+(\.+)([a-z_][\w.]*)\s+import\s+/gm))
      dependencies.add('../'.repeat(match[1].length - 1) + './' + match[2].replaceAll('.', '/') + '.py');
    for (const match of source.matchAll(/Path\(__file__\)\.with_name\(["']([^"']+\.c)["']\)/g))
      dependencies.add('./' + match[1]);
  }
  return { digest: hash(source), dependencies: [...dependencies] };
}

/** Share module analysis across independent dependency closures. */
export async function moduleClosure(
  entry: URL,
  excluded: ReadonlySet<string> = new Set(),
  cache: ModuleCache = new Map(),
): Promise<Map<string, string>> {
  const sources = new Map<string, string>();
  async function visit(url: URL): Promise<void> {
    if (excluded.has(url.href) || sources.has(url.href)) return;
    sources.set(url.href, '');
    let pending = cache.get(url.href);
    if (!pending) {
      pending = readModule(url);
      cache.set(url.href, pending);
    }
    const module = await pending;
    sources.set(url.href, module.digest);
    await Promise.all(module.dependencies.map((dependency) => visit(new URL(dependency, url))));
  }
  await visit(entry);
  return sources;
}

export async function rendererSignature(
  entry: URL,
  excluded?: ReadonlySet<string>,
  cache?: ModuleCache,
): Promise<string> {
  // The locale registry describes runtime projections, not renderer code.
  // Each localized recipe carries the selected locale's own fingerprint;
  // adding another projection must not invalidate unrelated products.
  const runtimeInputs = new Set(excluded);
  runtimeInputs.add(new URL('../presentation/locales.json', import.meta.url).href);
  const sources = await moduleClosure(entry, runtimeInputs, cache);
  const root = new URL('../../', import.meta.url).href;
  return hash(
    JSON.stringify(
      [...sources]
        .map(([url, digest]) => [url.startsWith(root) ? url.slice(root.length) : url, digest])
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );
}
