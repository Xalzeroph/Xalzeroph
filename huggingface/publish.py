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


# Only publish locales for which the compiler has committed a brand projection.
# A source registration can reach main before its generated snapshot.
BRANDS = json.loads((ROOT / "data/profile/brand.json").read_text(encoding="utf-8"))
LOCALES = [
    locale for locale in json.loads((ROOT / "src/presentation/locales.json").read_text(encoding="utf-8"))
    if locale["locale"] in BRANDS
]
for locale in LOCALES:
    messages = json.loads((ROOT / "src/presentation/messages" / (locale["locale"] + ".json")).read_text(encoding="utf-8"))
    hub = {}
    for key, value in messages.items():
        if not key.startswith("hub."):
            continue
        target = hub
        parts = key.split(".")[1:]
        for part in parts[:-1]:
            target = target.setdefault(part, {})
        target[parts[-1]] = value
    locale["hub"] = hub
LOCALE_BY_ID = {locale["locale"]: locale for locale in LOCALES}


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
    messages = LOCALE_BY_ID[lang]["hub"]
    names = [messages["kinds"][kind] for kind in kinds]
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
            "pipeline_tag": messages["task"],
            "library_name": messages["library"],
            "sdk": "SDK",
            "task_categories": messages["taskCategories"],
            "task_ids": messages["taskIds"],
            "language": messages["language"],
            "modality": messages["modality"],
            "format": messages["format"],
            "library": messages["library"],
            "license": messages["license"],
            "size_categories": messages["scale"],
        }
        body = "".join(
            f'<div class="topic-row"><b>{labels[kind]}</b><div>{"".join(chips)}</div></div>'
            for kind, chips in groups.items()
        )
        sections.append(
            (
                "knowledge",
                f'<p class="lead">{messages["researchAttributes"]}</p><div class="panel">{body}</div>',
            )
        )
    cards = []
    for kind, name in zip(kinds, names):
        entries = []
        for row in resources[kind]:
            metadata = [row[k] for k in ("pipeline_tag", "sdk", "library_name") if row.get(k)]
            for field, label in (
                ("downloads", messages["downloads"]),
                ("likes", messages["likes"]),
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
        empty = f'<li class="muted">{messages["unavailable"] if missing else messages["empty"]}</li>'
        count = "—" if missing else str(len(entries))
        url = "https://huggingface.co/" + kind + "?author=" + quote(hub["author"])
        cards.append(
            f'<div class="hub-group" data-kind="{kind}"><h3><a href="{esc(url, quote=True)}">{name}</a> <span class="count">{count}</span></h3><ul>{"".join(entries) or empty}</ul></div>'
        )
    sections.append(
        (
            "systems",
            f'<p class="lead">{messages["publicResources"]}</p><div class="hub-grid panel">{"".join(cards)}</div>',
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
                f'<p class="lead">{messages["relationships"]}</p><ul class="relations panel">{body}</ul>',
            )
        )
    events = view["events"]
    if events:
        labels = {"created": messages["created"], "updated": messages["updated"]}
        items = "".join(
            f'<li><time datetime="{esc(date)}">{esc(date[:10])}</time><span class="event-label">{labels[action]}</span>{link(kind, id)}</li>'
            for date, kind, id, action in events
        )
        sections.append(
            (
                "evolution",
                f'<p class="lead">{messages["eventDescription"]}</p><ol class="timeline panel">{items}</ol>',
            )
        )
    metrics = []
    for kind, name in zip(kinds, names):
        fields = []
        for field, label in (
            ("downloads", messages["downloadsTotal"]),
            ("likes", messages["likesTotal"]),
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
                f'<p class="lead">{messages["metricsDescription"]}</p><div class="impact panel">{"".join(metrics)}</div>',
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
        + "".join(f'<a href="#{key}">{messages["sections"][key]}</a>' for key, _ in sections)
        + "</nav>"
    )
    chapters = [
        f'<section class="chapter" id="{key}"><h2 align="center">{i + 1:02d} · {messages["sections"][key]}</h2>{body}</section>'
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
            for name in ("README.md", "profile.css", "profile.js")
        }
        config = json.dumps(LOCALES, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
        index = (ADAPTER / "index.html").read_text(encoding="utf-8").replace(
            '<script id="profile-locales" type="application/json"></script>',
            f'<script id="profile-locales" type="application/json">{config}</script>',
        )
        (out / "index.html").write_text(index, encoding="utf-8")
        payload["index.html"] = out / "index.html"
        for locale in LOCALES:
            lang = locale["locale"]
            html = render(BRANDS[lang], view, lang)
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
