"""Publish the canonical generated GitHub profile as a static Hub Space."""
import json
import re
from collections import Counter
from html import escape as esc
from urllib.parse import quote
import os
import shutil
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

from huggingface_hub import HfApi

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
            for candidate in (value.split(",") if key == "srcset" else [value]):
                path = urlsplit(candidate.strip().split()[0]).path
                if path.startswith("./assets/"):
                    self.paths.add(path[2:])

KINDS = ("models", "datasets", "spaces")
SECTIONS = {"en": ("Identity", "Knowledge", "Resources", "Relations", "Evolution", "Impact"),
            "zh": ("身份", "知识", "资源", "关系", "演化", "影响")}
KEYS = ("identity", "knowledge", "systems", "relations", "evolution", "impact")
FIELDS = {"models": ("pipeline_tag", "library_name", "downloads", "likes", "tags", "created_at", "last_modified"),
          "datasets": ("downloads", "likes", "tags", "created_at", "last_modified"),
          "spaces": ("sdk", "models", "datasets", "likes", "tags", "created_at", "last_modified")}
SEMANTIC = {"task_categories", "task_ids", "language", "modality", "format", "library", "license", "size_categories"}
PARAGRAPHS = re.compile(r"<p(?:\s[^>]*)?>.*?</p>", re.S)
DETAILS = re.compile(r"<details(?:\s[^>]*)?>.*?</details>", re.S)

def collect(public, kind):
    rows = []
    for info in getattr(public, "list_" + kind)(author=OWNER, full=True):
        if getattr(info, "private", False) or (kind == "spaces" and info.id.casefold() == SPACE.casefold()):
            continue
        row = {"id": info.id, "kind": kind}
        for field in FIELDS[kind]:
            value = getattr(info, field, None)
            if value is not None:
                row[field] = value.isoformat() if hasattr(value, "isoformat") else value
        rows.append(row)
    return sorted(rows, key=lambda row: row["id"].casefold())

def link(kind, id, label=None):
    url = "https://huggingface.co/" + ("" if kind == "models" else kind + "/") + quote(id, safe="/")
    return f'<a href="{esc(url,quote=True)}">{esc(label or id)}</a>'

def shared(source):
    paragraphs = PARAGRAPHS.findall(source)
    identity = source.split('<a name="identity"></a>',1)[1].split('<a name="knowledge"></a>',1)[0]
    blocks = PARAGRAPHS.findall(DETAILS.sub("",identity))
    hero = next(p for p in paragraphs if "/hero-" in p)
    footer = next(p for p in paragraphs if "/footer-" in p)
    social = next(p for p in blocks if "/link-" in p)
    meaning = next(p for p in DETAILS.findall(identity) if "/identity-meaning-" in p)
    pet = next(p for p in blocks if "profile-maodie-pixel.svg" in p)
    return hero, "\n".join([*(p for p in blocks if "<img" not in p),social,meaning,pet]), footer

def facts(row):
    tags = {(field,row[field]) for field in ("pipeline_tag","library_name","sdk") if row.get(field)}
    for tag in row.get("tags",[]):
        prefix,sep,value = tag.partition(":")
        if sep and prefix in SEMANTIC and value:
            tags.add((prefix,value))
    return tags

def relationships(rows):
    edges = set()
    for row in rows:
        for kind in ("models","datasets"):
            for target in row.get(kind,[]) or []:
                if isinstance(target,str):
                    edges.add((row["kind"],row["id"],kind,target))
        for tag in row.get("tags",[]):
            prefix,_,target = tag.partition(":")
            if prefix == "dataset" and "/" in target:
                edges.add((row["kind"],row["id"],"datasets",target))
            if prefix == "base_model":
                target = target.rsplit(":",1)[-1]
                if "/" in target:
                    edges.add((row["kind"],row["id"],"models",target))
    return sorted(edges)

def render(source, resources, lang):
    t = lambda en,zh: zh if lang == "zh" else en
    names = t(("Models","Datasets","Spaces"),("模型","数据集","Spaces"))
    hero,identity,footer = shared(source)
    rows = [row for kind in KINDS for row in resources[kind]]
    sections = [("identity",identity)]
    topics = Counter(fact for row in rows for fact in facts(row))
    if topics:
        groups = {}
        for (kind,label),count in sorted(topics.items()):
            groups.setdefault(kind,[]).append(f'<span class="topic">{esc(label)} <small>{count}</small></span>')
        labels = {"pipeline_tag":t("Task","任务"),"library_name":t("Library","框架"),"sdk":"SDK","task_categories":t("Task categories","任务类别"),"task_ids":t("Specific tasks","细分任务"),"language":t("Language","语言"),"modality":t("Modality","模态"),"format":t("Format","格式"),"library":t("Library","框架"),"license":t("License","许可证"),"size_categories":t("Scale","规模")}
        body = "".join(f'<div class="topic-row"><b>{labels[kind]}</b><div>{"".join(chips)}</div></div>' for kind,chips in groups.items())
        sections.append(("knowledge",f'<p class="lead">{t("Research attributes from public Hub metadata.","来自公开 Hub 元数据的研究属性。")}</p><div class="panel">{body}</div>'))
    cards = []
    for kind,name in zip(KINDS,names):
        entries = []
        for row in resources[kind]:
            metadata = [row[k] for k in ("pipeline_tag","sdk","library_name") if row.get(k)]
            for field,label in (("downloads",t("downloads","下载")),("likes",t("likes","点赞"))):
                if isinstance(row.get(field),int):
                    metadata.append(f'{row[field]:,} {label}')
            entries.append(f'<li>{link(kind,row["id"],row["id"].split("/")[-1])}<small>{esc(" · ".join(metadata))}</small></li>')
        empty = f'<li class="muted">{t("No public resources","暂无公开资源")}</li>'
        cards.append(f'<div class="hub-group"><h3>{name} <span class="count">{len(entries)}</span></h3><ul>{"".join(entries) or empty}</ul></div>')
    sections.append(("systems",f'<p class="lead">{t("Public models, datasets and interactive applications.","公开模型、数据集与交互应用。")}</p><div class="hub-grid panel">{"".join(cards)}</div>'))
    edges = relationships(rows)
    if edges:
        body = "".join(f'<li>{link(a,b)}<span class="edge">→</span>{link(c,d)}</li>' for a,b,c,d in edges)
        sections.append(("relations",f'<p class="lead">{t("Explicit model and dataset references.","模型与数据集的显式引用关系。")}</p><ul class="relations panel">{body}</ul>'))
    events = []
    for row in rows:
        created,updated = row.get("created_at"),row.get("last_modified")
        if created:
            events.append((created,row,t("Created","创建")))
        if updated and updated != created:
            events.append((updated,row,t("Updated","更新")))
    if events:
        items = "".join(f'<li><time datetime="{esc(date)}">{esc(date[:10])}</time><span class="event-label">{label}</span>{link(row["kind"],row["id"])}</li>' for date,row,label in sorted(events,key=lambda e:e[0],reverse=True))
        sections.append(("evolution",f'<p class="lead">{t("Creation and latest modification recorded by the Hub.","Hub 记录的创建时间与最近修改时间。")}</p><ol class="timeline panel">{items}</ol>'))
    metrics = []
    for kind,name in zip(KINDS,names):
        fields = []
        for field,label in (("downloads",t("Downloads","下载量")),("likes",t("Likes","点赞量"))):
            values = [r[field] for r in resources[kind] if isinstance(r.get(field),int)]
            if values:
                fields.append(f'<div><strong>{sum(values):,}</strong><small>{label}</small></div>')
        if fields:
            metrics.append(f'<div class="metric-group"><h3>{name}</h3><div class="metrics">{"".join(fields)}</div></div>')
    if metrics:
        sections.append(("impact",f'<p class="lead">{t("Current Hub counters, separately by resource type.","按资源类型分别聚合的 Hub 当前统计。")}</p><div class="impact panel">{"".join(metrics)}</div>'))
    nav = '<nav class="chapters" aria-label="Sections">'+ "".join(f'<a href="#{key}">{SECTIONS[lang][KEYS.index(key)]}</a>' for key,_ in sections)+'</nav>'
    chapters = [f'<section class="chapter" id="{key}"><h2 align="center">{i+1:02d} · {SECTIONS[lang][KEYS.index(key)]}</h2>{body}</section>' for i,(key,body) in enumerate(sections)]
    return "\n".join([hero,nav,*chapters,footer])

def main():
    api = HfApi(token=os.environ["HF_TOKEN"])
    account = api.whoami()["name"]
    if account.casefold() != OWNER.casefold():
        raise SystemExit("HF_TOKEN is not owned by the intended publishing account")
    api.create_repo(SPACE, repo_type="space", space_sdk="static", exist_ok=True, private=False)
    public = HfApi(token=False)
    with ThreadPoolExecutor(max_workers=len(KINDS)) as pool:
        resources = dict(zip(KINDS,pool.map(lambda kind: collect(public,kind),KINDS)))
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    parser = References()
    with tempfile.TemporaryDirectory(prefix="hf-profile-") as tmp:
        out = Path(tmp)
        for name in ("README.md", "index.html", "profile.css", "profile.js"):
            shutil.copyfile(ADAPTER / name, out / name)
        for lang, source in (("en", "README.md"), ("zh", "README.zh-CN.md")):
            html = render((ROOT / source).read_text(encoding="utf-8"), resources, lang)
            parser.feed(html)
            (out / f"profile.{lang}.html").write_text(html, encoding="utf-8")
        for path in sorted(parser.paths):
            dest = out / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / path, dest)
        (out / "revision.txt").write_text(revision + "\n", encoding="utf-8")
        (out / "hub.json").write_text(json.dumps(resources, ensure_ascii=False, sort_keys=True), encoding="utf-8")
        print("Hub resources:", {kind:len(rows) for kind,rows in resources.items()}, flush=True)
        print(f"Publishing {len(parser.paths)} shared identity assets; {len(relationships([r for rows in resources.values() for r in rows]))} explicit relationships",flush=True)
        result = api.upload_folder(repo_id=SPACE, repo_type="space", folder_path=out,
                                   commit_message=f"Sync Hub-native profile {revision[:12]}",
                                   delete_patterns=["assets/**"])
        print(result.commit_url, flush=True)
        info = api.space_info(SPACE)
        print(f"Space: {info.id}; SDK: {info.sdk}; public: {not info.private}", flush=True)

if __name__ == "__main__":
    main()
