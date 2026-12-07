"""Resolve literal, repository-local module references without executing project code."""

import ast
import json
import posixpath
import subprocess
import sys
import tempfile
from collections import Counter, defaultdict
from functools import cache
from pathlib import Path, PurePosixPath

from tree_sitter import Language, Parser
import tree_sitter_javascript as js
import tree_sitter_typescript as ts
import tree_sitter_rust as rs

GRAMMARS = {
    ".js": js.language,
    ".jsx": js.language,
    ".mjs": js.language,
    ".cjs": js.language,
    ".ts": ts.language_typescript,
    ".tsx": ts.language_tsx,
    ".mts": ts.language_typescript,
    ".cts": ts.language_typescript,
    ".rs": rs.language,
}
EXTENSIONS = {*GRAMMARS, ".py", ".pyi"}
PARSERS = {ext: Parser(Language(factory())) for ext, factory in GRAMMARS.items()}


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], stderr=subprocess.PIPE)


def part(path):
    return path.split("/", 1)[0] if "/" in path else "."


def clean(path):
    return posixpath.normpath(path)


def module_key(path):
    p = PurePosixPath(path)
    return str(p.parent) if p.stem == "__init__" else str(p.with_suffix(""))


def resolve(paths, candidates):
    matches = {p for p in candidates if p in paths}
    return next(iter(matches)) if len(matches) == 1 else None


def file_candidates(prefix, suffixes):
    return [prefix + suffix for suffix in suffixes] + [
        prefix + "/index" + suffix for suffix in suffixes
    ]


def walk(root):
    stack = [root]
    while stack:
        node = stack.pop()
        yield node
        stack.extend(reversed(node.named_children))


def literal(node, data):
    if node is None or node.type != "string":
        return None
    raw = data[node.start_byte : node.end_byte].decode("utf-8", "replace")
    return raw[1:-1] if len(raw) >= 2 and raw[0] in "\"'" and "\\" not in raw else None


def scan(root, tree):
    paths = set(
        p
        for p in git(root, "ls-tree", "-r", "--name-only", "-z", tree)
        .decode("utf-8", "surrogateescape")
        .split("\0")
        if p
    )
    files = sorted(p for p in paths if PurePosixPath(p).suffix in EXTENSIONS)
    modules = defaultdict(set)
    roots = {""}
    roots.update(
        str(PurePosixPath(p).parent) for p in files if PurePosixPath(p).parent.name == "src"
    )
    roots.update(
        str(PurePosixPath(p).parent.parent)
        for p in files
        if PurePosixPath(p).name in ("__init__.py", "__init__.pyi")
        and str(PurePosixPath(p).parent.parent) not in ("", ".")
    )
    for p in files:
        if PurePosixPath(p).suffix not in (".py", ".pyi"):
            continue
        key = module_key(p)
        # Absolute names are resolved only if a single tracked target exists.
        modules[key.replace("/", ".")].add(p)
        # Only ancestors can be source roots; never scan unrelated roots.
        end = key.rfind("/")
        while end >= 0:
            if key[:end] in roots and end:
                modules[key[end + 1 :].replace("/", ".")].add(p)
            end = key.rfind("/", 0, end)
    edges = set()
    counts = defaultdict(Counter)

    def record(src, target, language):
        counts[language]["references"] += 1
        if target is not None:
            counts[language]["resolved"] += 1
            if target != src:
                edges.add((src, target, language))

    @cache
    def python_target(name):
        parts = name.split(".")
        while parts:
            candidates = modules.get(".".join(parts), set())
            if candidates:
                # Prefer implementation over its type stub only for the same module.
                implementations = {v for v in candidates if v.endswith(".py")}
                if len(implementations) == 1 and all(
                    v in implementations or v[:-1] in implementations for v in candidates
                ):
                    return next(iter(implementations))
                return next(iter(candidates)) if len(candidates) == 1 else None
            parts.pop()
        return None

    def py_relative(src, level, name):
        base = PurePosixPath(src).parent
        for _ in range(level - 1):
            if base == PurePosixPath("."):
                return None
            base = base.parent
        prefix = clean(str(base / name.replace(".", "/")))
        candidates = [clean(posixpath.join(prefix, "__init__.py"))]
        if name:
            candidates.append(prefix + ".py")
        return resolve(
            paths,
            candidates + [p + "i" for p in candidates if p not in paths],
        )

    def js_target(src, name):
        if not name.startswith(("./", "../")):
            return None
        prefix = clean(posixpath.join(posixpath.dirname(src), name))
        if prefix in paths:
            return prefix
        exts = (".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".mts", ".cts")
        if prefix.endswith((".js", ".jsx", ".mjs", ".cjs")):
            stem = str(PurePosixPath(prefix).with_suffix(""))
            return resolve(paths, [stem + ".ts", stem + ".tsx", stem + ".mts", stem + ".cts"])
        return resolve(paths, file_candidates(prefix, exts))

    def rust_base(src):
        p = PurePosixPath(src)
        return p.parent if p.name in ("lib.rs", "main.rs", "mod.rs") else p.with_suffix("")

    def rust_target(src, raw):
        items = raw.split("::")
        if not items or items[0] not in ("crate", "self", "super"):
            return None
        root = rust_base(src)
        if items[0] == "crate":
            candidates = [
                parent
                for parent in PurePosixPath(src).parents
                if str(parent / "lib.rs") in paths or str(parent / "main.rs") in paths
            ]
            if not candidates:
                return None
            root = candidates[0]
        elif items[0] == "super":
            root = root.parent
        items = items[1:]
        while items and items[0] == "super":
            root = root.parent
            items = items[1:]
        while items:
            if not all(v.isidentifier() for v in items):
                items.pop()
                continue
            prefix = str(root.joinpath(*items))
            target = resolve(paths, [prefix + ".rs", prefix + "/mod.rs"])
            if target:
                return target
            items.pop()
        return None

    for src in files:
        ext = PurePosixPath(src).suffix
        lang = (
            "Python"
            if ext in (".py", ".pyi")
            else "Rust"
            if ext == ".rs"
            else "TypeScript"
            if ext in (".ts", ".tsx", ".mts", ".cts")
            else "JavaScript"
        )
        counts[lang]["files"] += 1
        path = root / src
        if not path.is_file() or path.is_symlink():
            counts[lang]["unparsed"] += 1
            continue
        try:
            data = path.read_bytes()
            if lang == "Python":
                tree_ast = ast.parse(data, filename=src)
                for n in ast.walk(tree_ast):
                    if isinstance(n, ast.Import):
                        for alias in n.names:
                            record(src, python_target(alias.name), lang)
                    elif isinstance(n, ast.ImportFrom):
                        prefix = n.module or ""
                        for alias in n.names:
                            name = ".".join(v for v in (prefix, alias.name) if v)
                            target = (
                                py_relative(src, n.level, name) if n.level else python_target(name)
                            )
                            if target is None and (prefix or n.level):
                                target = (
                                    py_relative(src, n.level, prefix)
                                    if n.level
                                    else python_target(prefix)
                                )
                            record(src, target, lang)
            else:
                syntax = PARSERS[ext].parse(data).root_node
                if syntax.has_error:
                    counts[lang]["unparsed"] += 1
                for n in walk(syntax):
                    if n.has_error:
                        continue
                    if lang == "Rust":
                        if n.type == "mod_item" and n.child_by_field_name("body") is None:
                            name = n.child_by_field_name("name")
                            if name is not None:
                                p = str(
                                    rust_base(src) / data[name.start_byte : name.end_byte].decode()
                                )
                                record(src, resolve(paths, [p + ".rs", p + "/mod.rs"]), lang)
                        elif n.type == "use_declaration":
                            arg = n.child_by_field_name("argument")
                            if arg is not None:
                                raw = data[arg.start_byte : arg.end_byte].decode()
                                prefix = raw.split("{", 1)[0].rstrip(":").strip()
                                record(src, rust_target(src, prefix), lang)
                    elif n.type in ("import_statement", "export_statement"):
                        name = literal(n.child_by_field_name("source"), data)
                        if name is not None:
                            record(src, js_target(src, name), lang)
                    elif n.type == "call_expression":
                        fn = n.child_by_field_name("function")
                        args = n.child_by_field_name("arguments")
                        if (
                            fn is not None
                            and args is not None
                            and data[fn.start_byte : fn.end_byte] in (b"require", b"import")
                        ):
                            name = (
                                literal(args.named_children[0], data)
                                if args.named_children
                                else None
                            )
                            if name is not None:
                                record(src, js_target(src, name), lang)
        except (SyntaxError, UnicodeError, ValueError, OSError, RecursionError):
            counts[lang]["unparsed"] += 1
    partitions = Counter((part(a), part(b), lang) for a, b, lang in edges if part(a) != part(b))
    return {
        "tree": tree,
        "languages": {lang: dict(c) for lang, c in sorted(counts.items())},
        "edges": [{"source": a, "target": b, "language": lang} for a, b, lang in sorted(edges)],
        "partitions": [
            {"source": a, "target": b, "language": lang, "count": count}
            for (a, b, lang), count in sorted(partitions.items())
        ],
    }


def main():
    remote, commit, expected = sys.argv[1:]
    with tempfile.TemporaryDirectory(prefix="profile-source-") as tmp:
        root = Path(tmp) / "repo"
        # Fetch the exact snapshot used to enumerate the tree, not whatever
        # the branch happens to point to when this subprocess starts.
        subprocess.run(["git", "init", "--quiet", str(root)], check=True)
        git(root, "remote", "add", "origin", remote)
        git(root, "config", "remote.origin.promisor", "true")
        git(root, "config", "remote.origin.partialclonefilter", "blob:none")
        git(root, "fetch", "--quiet", "--depth=1", "--filter=blob:none", "--no-tags", "origin", commit)
        git(root, "update-ref", "--no-deref", "HEAD", commit)
        actual = git(root, "rev-parse", "HEAD^{tree}").decode().strip()
        if actual != expected:
            raise RuntimeError("fetched commit has a different tree from the requested snapshot")
        subprocess.run(
            [
                "git",
                "-C",
                str(root),
                "sparse-checkout",
                "set",
                "--no-cone",
                *["*" + ext for ext in sorted(EXTENSIONS)],
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        subprocess.run(
            ["git", "-C", str(root), "checkout", "--quiet", "HEAD"],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        print(json.dumps(scan(root, actual), ensure_ascii=True, separators=(",", ":")))


if __name__ == "__main__":
    main()
