"""Publish the canonical generated GitHub profile as a static Hub Space."""
import json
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

def main():
    api = HfApi(token=os.environ["HF_TOKEN"])
    account = api.whoami()["name"]
    if account.casefold() != OWNER.casefold():
        raise SystemExit("HF_TOKEN is not owned by the intended publishing account")
    api.create_repo(SPACE, repo_type="space", space_sdk="static", exist_ok=True, private=False)
    public = HfApi(token=False)
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    parser = References()
    with tempfile.TemporaryDirectory(prefix="hf-profile-") as tmp:
        out = Path(tmp)
        for name in ("README.md", "index.html", "profile.css", "profile.js"):
            shutil.copyfile(ADAPTER / name, out / name)
        for lang, source in (("en", "README.md"), ("zh", "README.zh-CN.md")):
            html = (ROOT / source).read_text(encoding="utf-8")
            parser.feed(html)
            (out / f"profile.{lang}.html").write_text(html, encoding="utf-8")
        for path in sorted(parser.paths):
            dest = out / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / path, dest)
        (out / "revision.txt").write_text(revision + "\n", encoding="utf-8")
        def items(kind):
            return [{"id": x.id, **{k: v for k in ("downloads", "likes") if (v := getattr(x, k, None)) is not None}}
                    for x in getattr(public, "list_" + kind)(author=OWNER) if not getattr(x, "private", False)]
        kinds = ("models", "datasets", "spaces")
        with ThreadPoolExecutor(max_workers=len(kinds)) as pool:
            resources = dict(zip(kinds, pool.map(items, kinds)))
        (out / "hub.json").write_text(json.dumps(resources, ensure_ascii=False, sort_keys=True), encoding="utf-8")
        print(f"Publishing {revision[:12]}: {len(parser.paths)} canonical assets", flush=True)
        result = api.upload_folder(repo_id=SPACE, repo_type="space", folder_path=out,
                                   commit_message=f"Sync GitHub profile {revision[:12]}",
                                   delete_patterns=["assets/**"])
        print(result.commit_url, flush=True)
        info = api.space_info(SPACE)
        print(f"Space: {info.id}; SDK: {info.sdk}; public: {not info.private}", flush=True)

if __name__ == "__main__":
    main()
