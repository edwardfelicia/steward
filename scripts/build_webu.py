#!/usr/bin/env python3
"""Build optional 66-book WEB Updated offline packs from the publisher's USFX ZIP.

Use only official eBible.org/public-domain WEB Updated source. The publisher's
engwebu edition contains deuterocanonical books; those are excluded by our
existing 66-book BSB manifest. Generated text is never rewritten or AI-sourced.
This build runs in GitHub Actions, not in browsers or Firestore.
"""
from __future__ import annotations
import argparse
import hashlib
import io
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime, timezone
from pathlib import Path

SOURCE = "https://ebible.org/Scriptures/engwebu_usfx.zip"
CODES = [
    "GEN","EXO","LEV","NUM","DEU","JOS","JDG","RUT","1SA","2SA","1KI","2KI",
    "1CH","2CH","EZR","NEH","EST","JOB","PSA","PRO","ECC","SNG",
    "ISA","JER","LAM","EZK","DAN","HOS","JOL","AMO","OBA","JON",
    "MIC","NAM","HAB","ZEP","HAG","ZEC","MAL","MAT","MRK","LUK",
    "JHN","ACT","ROM","1CO","2CO","GAL","EPH","PHP","COL","1TH",
    "2TH","1TI","2TI","TIT","PHM","HEB","JAS","1PE","2PE",
    "1JN","2JN","3JN","JUD","REV"
]
SKIP = {"f","fe","ef","x","note","footnote","crossref","fig","figure","sidebar","periph"}

def local_tag(element):
    return element.tag.rsplit("}",1)[-1].lower()

def parse_verse_number(value):
    match = re.match(r"^(\d+)",str(value or "").strip())
    return int(match.group(1)) if match else 0

def read_official_zip(filename=None):
    if filename:
        binary=Path(filename).read_bytes()
    else:
        request=urllib.request.Request(SOURCE,headers={"User-Agent":"Steward-Bible-Importer/1.0"})
        with urllib.request.urlopen(request,timeout=45) as response:
            binary=response.read(15_000_001)
    if len(binary)>15_000_000: raise ValueError("Publisher ZIP exceeded 15 MB size limit.")
    with zipfile.ZipFile(io.BytesIO(binary)) as z:
        choices=[f for f in z.infolist() if f.filename.lower().endswith((".xml",".usfx"))]
        if not choices: raise ValueError("Official USFX ZIP did not contain XML.")
        best=max(choices,key=lambda f:f.file_size)
        if best.file_size>35_000_000: raise ValueError("USFX XML too large.")
        raw=z.read(best)
    return raw,hashlib.sha256(binary).hexdigest()

def scripture_text(root,canon):
    data={}
    index={code:canon[i] for i,code in enumerate(CODES)}
    for node in root.iter():
        if local_tag(node)!="book": continue
        code=(node.get("id") or node.get("code") or "").upper()
        if code not in index: continue
        expected=index[code]
        chapter=0
        verse=0
        verses={}
        def write_text(text):
            nonlocal chapter,verse
            if chapter<=0 or verse<=0 or text is None: return
            verses.setdefault((chapter,verse),[]).append(text)
        def walk(element):
            nonlocal chapter,verse
            tag=local_tag(element)
            if tag in SKIP: return
            if tag=="c":
                chapter=parse_verse_number(element.get("id") or element.get("number"))
                verse=0
            if tag=="v":
                verse=parse_verse_number(element.get("id") or element.get("number"))
            write_text(element.text)
            for child in element:
                walk(child)
                write_text(child.tail)
        walk(node)
        rows=[]
        for c in range(1,expected["chapters"]+1):
            present={v:" ".join("".join(chunks).split()) for (c2,v),chunks in verses.items() if c2==c}
            if not present: raise ValueError(f"Missing chapter {expected['name']} {c} in WEB Updated source.")
            if max(present)>190: raise ValueError(f"Unexpected verse numbering in {expected['name']} {c}.")
            rows.append([present.get(v,"") for v in range(1,max(present)+1)])
        data[expected["name"]]=rows
    return data

def build(root_path,filename=None):
    source_manifest=json.loads((root_path/"assets/bibles/manifest.json").read_text(encoding="utf8"))
    canon=source_manifest["books"]
    if len(CODES)!=66 or len(canon)!=66: raise ValueError("Canonical catalog must contain 66 books.")
    raw,digest=read_official_zip(filename)
    data=scripture_text(ET.fromstring(raw),canon)
    if len(data)!=66: raise ValueError(f"Expected 66 canonical books, found {len(data)}.")
    if sum(len(v) for v in data.values())!=1189: raise ValueError("Missing expected 1189 chapters.")
    verse_count=sum(sum(bool(t) for t in chapter) for chapters in data.values() for chapter in chapters)
    if verse_count<29000: raise ValueError(f"Too few verses in publisher source: {verse_count}.")
    target=root_path/"assets/bibles"
    target.mkdir(parents=True,exist_ok=True)
    groups={}
    manifest=[]
    for book in canon:
        filename="webu-"+Path(book["file"]).stem.split("-")[-1]+".json"
        groups.setdefault(filename,[]).append({"name":book["name"],"chapters":data[book["name"]]})
        manifest.append({"index":book["index"],"name":book["name"],"abbrev":book["abbrev"],
            "chapters":book["chapters"],"file":"assets/bibles/"+filename})
    for path,books in groups.items():
        (target/path).write_text(json.dumps({"id":"WEB","books":books},ensure_ascii=False,separators=(",",":")),encoding="utf8")
    info={"code":"WEB","name":"World English Bible Updated (66-book Protestant selection)",
        "source":"eBible.org World English Bible Updated; public domain. Only the 66 Protestant books are included.",
        "sourceUrl":SOURCE,"sourceSha256":digest,
        "sourceEdition":"engwebu","generatedOn":datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "license":"Public domain; World English Bible is an eBible.org trademark.",
        "offline":True,"books":manifest}
    (target/"webu-manifest.json").write_text(json.dumps(info,ensure_ascii=False,indent=2),encoding="utf8")
    print("WEB Updated:",len(data),"books;",sum(len(v) for v in data.values()),"chapters;",
        verse_count,"verses;",len(groups),"packs; source",digest)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--root",default=".",help="Repository root")
    parser.add_argument("--zip",help="Optional local publisher USFX ZIP for testing")
    args=parser.parse_args()
    build(Path(args.root),args.zip)
