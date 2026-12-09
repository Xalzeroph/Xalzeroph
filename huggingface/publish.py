"""Publish the canonical generated GitHub profile as a static Hub Space."""

import json
import hashlib
from html import escape as esc
from urllib.parse import quote
import os
import subprocess
import tempfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

from huggingface_hub import CommitOperationAdd, CommitOperationDelete, HfApi, RepoFile

ROOT = Path(__file__).resolve().parent.parent
ADAPTER = Path(__file__).resolve().parent
OWNER = os.environ["PROFILE_USERNAME"]
SPACE = f"{OWNER}/{os.environ['HF_SPACE_NAME']}"


class References(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if not value or key not in ("src", "srcset"):
                continue
            for candidate in value.split(",") if key == "srcset" else [value]:
                path = urlsplit(candidate.strip().split()[0]).path
                if path.startswith("./assets/"):
                    self.paths.add(path[2:])


SECTIONS = {
    "en": ("Identity", "Knowledge", "Resources", "Relations", "Evolution", "Impact"),
    "zh": ("身份", "知识", "资源", "关系", "演化", "影响"),
}
KEYS = ("identity", "knowledge", "systems", "relations", "evolution", "impact")


def link(kind, id, label=None):
    url = "https://huggingface.co/" + ("" if kind == "models" else kind + "/") + quote(id, safe="/")
    return f'<a href="{esc(url, quote=True)}">{esc(label or id)}</a>'


def shared(brand):
    return (
        brand["hero"] + "\n" + brand["links"],
        brand["profile"] + "\n" + brand["philosophy"],
        brand["footer"],
    )


def render(source, view, lang):
    resources, hub, kinds = view["resources"], view["hub"], view["kinds"]
    t = lambda en, zh: zh if lang == "zh" else en
    names = t(("Models", "Datasets", "Spaces"), ("模型", "数据集", "Spaces"))
    hero, identity, footer = shared(source)
    sections = []
    topics = view["topics"]
    if topics:
        groups = {}
        for kind, label, count in topics:
            groups.setdefault(kind, []).append(
                f'<span class="topic">{esc(label)} <small>{count}</small></span>'
            )
        labels = {
            "pipeline_tag": t("Task", "任务"),
            "library_name": t("Library", "框架"),
            "sdk": "SDK",
            "task_categories": t("Task categories", "任务类别"),
            "task_ids": t("Specific tasks", "细分任务"),
            "language": t("Language", "语言"),
            "modality": t("Modality", "模态"),
            "format": t("Format", "格式"),
            "library": t("Library", "框架"),
            "license": t("License", "许可证"),
            "size_categories": t("Scale", "规模"),
        }
        body = "".join(
            f'<div class="topic-row"><b>{labels[kind]}</b><div>{"".join(chips)}</div></div>'
            for kind, chips in groups.items()
        )
        sections.append(
            (
                "knowledge",
                f'<p class="lead">{t("Research attributes from public Hub metadata.", "来自公开 Hub 元数据的研究属性。")}</p><div class="panel">{body}</div>',
            )
        )
    cards = []
    for kind, name in zip(kinds, names):
        entries = []
        for row in resources[kind]:
            metadata = [row[k] for k in ("pipeline_tag", "sdk", "library_name") if row.get(k)]
            for field, label in (
                ("downloads", t("downloads", "下载")),
                ("likes", t("likes", "点赞")),
            ):
                if isinstance(row.get(field), int):
                    metadata.append(f"{row[field]:,} {label}")
            tags = [tuple(fact) for fact in view["facts"][kind][row["id"]]]
            tokens = "".join(f'<span class="resource-tag">{esc(value)}</span>' for _, value in tags)
            if row.get("license") and ("license", row["license"]) not in tags:
                tokens += f'<span class="resource-tag">{esc(row["license"])}</span>'
            description = " ".join(row.get("description", "").split())
            entries.append(
                f'<li class="resource-card"><span class="resource-owner">{esc(row["id"].split("/")[0])}</span>{link(kind, row["id"], row["id"].split("/")[-1])}<p class="resource-description">{esc(description)}</p><div class="resource-tags">{tokens}</div><small>{esc(" · ".join(metadata))}</small></li>'
            )
        missing = kind[:-1] in hub["unavailable"]
        empty = f'<li class="muted">{t("Data unavailable", "数据暂不可用") if missing else t("No public resources", "暂无公开资源")}</li>'
        count = "—" if missing else str(len(entries))
        url = "https://huggingface.co/" + kind + "?author=" + quote(hub["author"])
        cards.append(
            f'<div class="hub-group" data-kind="{kind}"><h3><a href="{esc(url, quote=True)}">{name}</a> <span class="count">{count}</span></h3><ul>{"".join(entries) or empty}</ul></div>'
        )
    sections.append(
        (
            "systems",
            f'<p class="lead">{t("Public models, datasets and interactive applications.", "公开模型、数据集与交互应用。")}</p><div class="hub-grid panel">{"".join(cards)}</div>',
        )
    )
    edges = view["relationships"]
    if edges:
        body = "".join(
            f'<li>{link(a, b)}<span class="edge">→</span>{link(c, d)}</li>' for a, b, c, d in edges
        )
        sections.append(
            (
                "relations",
                f'<p class="lead">{t("Explicit model and dataset references.", "模型与数据集的显式引用关系。")}</p><ul class="relations panel">{body}</ul>',
            )
        )
    events = view["events"]
    if events:
        labels = {"created": t("Created", "创建"), "updated": t("Updated", "更新")}
        items = "".join(
            f'<li><time datetime="{esc(date)}">{esc(date[:10])}</time><span class="event-label">{labels[action]}</span>{link(kind, id)}</li>'
            for date, kind, id, action in events
        )
        sections.append(
            (
                "evolution",
                f'<p class="lead">{t("Creation and latest modification recorded by the Hub.", "Hub 记录的创建时间与最近修改时间。")}</p><ol class="timeline panel">{items}</ol>',
            )
        )
    metrics = []
    for kind, name in zip(kinds, names):
        fields = []
        for field, label in (
            ("downloads", t("Downloads", "下载量")),
            ("likes", t("Likes", "点赞量")),
        ):
            if field in view["metrics"][kind]:
                fields.append(
                    f"<div><strong>{view['metrics'][kind][field]:,}</strong><small>{label}</small></div>"
                )
        if fields:
            metrics.append(
                f'<div class="metric-group"><h3>{name}</h3><div class="metrics">{"".join(fields)}</div></div>'
            )
    if metrics:
        sections.append(
            (
                "impact",
                f'<p class="lead">{t("Current Hub counters, separately by resource type.", "按资源类型分别聚合的 Hub 当前统计。")}</p><div class="impact panel">{"".join(metrics)}</div>',
            )
        )
    sections.append(("identity", identity))
    order = {
        "systems": 0,
        "impact": 1,
        "evolution": 2,
        "knowledge": 3,
        "relations": 4,
        "identity": 5,
    }
    sections.sort(key=lambda s: order[s[0]])
    nav = (
        '<nav class="chapters" aria-label="Sections">'
        + "".join(f'<a href="#{key}">{SECTIONS[lang][KEYS.index(key)]}</a>' for key, _ in sections)
        + "</nav>"
    )
    chapters = [
        f'<section class="chapter" id="{key}"><h2 align="center">{i + 1:02d} · {SECTIONS[lang][KEYS.index(key)]}</h2>{body}</section>'
        for i, (key, body) in enumerate(sections)
    ]
    return "\n".join([hero, nav, *chapters, footer])


def materialize_assets(paths):
    """Fetch exactly the referenced assets in a partial checkout."""
    sparse = subprocess.run(
        ["git", "config", "--bool", "core.sparseCheckout"],
        cwd=ROOT, capture_output=True, text=True,
    )
    if paths and sparse.stdout.strip() == "true":
        subprocess.run(
            ["git", "sparse-checkout", "add", "--stdin"],
            cwd=ROOT, input="".join(f"/{path}\n" for path in sorted(paths)),
            text=True, check=True,
        )


def same_file(item, file):
    size = file.stat().st_size
    if item is None or item.size != size:
        return False
    with file.open("rb") as stream:
        if item.lfs:
            return hashlib.file_digest(stream, "sha256").hexdigest() == item.lfs.sha256
        digest = hashlib.sha1(f"blob {size}\0".encode())
        return hashlib.file_digest(stream, lambda: digest).hexdigest() == item.blob_id


def main():
    api = HfApi(token=os.environ["HF_TOKEN"])
    account = api.whoami()["name"]
    if account.casefold() != OWNER.casefold():
        raise SystemExit("HF_TOKEN is not owned by the intended publishing account")
    api.create_repo(SPACE, repo_type="space", space_sdk="static", exist_ok=True, private=False)
    view = json.loads((ROOT / "data/profile/hub-presentation.json").read_text(encoding="utf-8"))
    resources = view["resources"]
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    parser = References()
    with tempfile.TemporaryDirectory(prefix="hf-profile-") as tmp:
        out = Path(tmp)
        payload = {
            name: ADAPTER / name
            for name in ("README.md", "index.html", "profile.css", "profile.js")
        }
        brands = json.loads((ROOT / "data/profile/brand.json").read_text(encoding="utf-8"))
        for lang in ("en", "zh"):
            html = render(brands[lang], view, lang)
            parser.feed(html)
            name = f"profile.{lang}.html"
            (out / name).write_text(html, encoding="utf-8")
            payload[name] = out / name
        # The checked-out source files already own the canonical bytes.
        # Stage only newly generated HTML and JSON, never duplicate assets.
        materialize_assets(parser.paths)
        payload.update((path, ROOT / path) for path in sorted(parser.paths))
        (out / "hub.json").write_text(
            json.dumps(resources, ensure_ascii=False, sort_keys=True), encoding="utf-8"
        )
        print("Hub resources:", {kind: len(rows) for kind, rows in resources.items()}, flush=True)
        print(
            f"Publishing {len(parser.paths)} shared identity assets; {len(view['relationships'])} explicit relationships",
            flush=True,
        )
        payload["hub.json"] = out / "hub.json"
        info = api.space_info(SPACE)
        remote = {
            f.path: f
            for f in api.list_repo_tree(
                SPACE, repo_type="space", recursive=True, revision=info.sha,
            )
            if isinstance(f, RepoFile)
        }
        additions = {
            name: file for name, file in payload.items()
            if not same_file(remote.get(name), file)
        }
        obsolete = sorted(
            name for name in remote if name.startswith("assets/") and name not in payload
        )
        if "revision.txt" in remote and not obsolete and not additions:
            print("Published profile content unchanged; no upload or commit needed.", flush=True)
            return
        # Add changed files and delete only obsolete owned assets in one Hub
        # transaction. Unchanged assets never pass through the upload API.
        (out / "revision.txt").write_text(revision + "\n", encoding="utf-8")
        additions["revision.txt"] = out / "revision.txt"
        operations = [
            CommitOperationAdd(path_in_repo=name, path_or_fileobj=file)
            for name, file in sorted(additions.items())
        ] + [CommitOperationDelete(path_in_repo=name) for name in obsolete]
        print(json.dumps({
            "hubAdded": len(additions),
            "hubRemoved": len(obsolete),
            "hubRetained": len(payload) - len(additions) + 1,
            "hubUploadBytes": sum(file.stat().st_size for file in additions.values()),
        }), flush=True)
        result = api.create_commit(
            repo_id=SPACE,
            repo_type="space",
            operations=operations,
            parent_commit=info.sha,
            commit_message=f"Sync Hub-native profile {revision[:12]}",
        )
        print(result.commit_url, flush=True)
        info = api.space_info(SPACE)
        print(f"Space: {info.id}; SDK: {info.sdk}; public: {not info.private}", flush=True)


if __name__ == "__main__":
    main()
