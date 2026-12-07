"""Builds the offline dictionary in data/dict/ from Open English WordNet (JSON edition).

Usage (from the project root):
    python tools/build_dictionary.py tools/.cache/english-wordnet-2025-json.zip

Output:
    data/dict/<shard>.json  one file per first two letters of the word ("ru.json" holds "run", "rule", ...)
    data/dict/meta.json     source, license, word count and the list of shards

Word record (kept short because the files are downloaded to phones):
    {
      "p": "ɹʌn",                       pronunciation (IPA), optional
      "s": [[pos, definition, examples, synonyms, antonyms], ...],   senses; empty lists at the end are dropped
      "f": ["run"]                      this word is an irregular form of these base words, optional
    }
pos is one of n (noun), v (verb), a (adjective), r (adverb).

The script uses only the Python standard library.
"""

import json
import re
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent.parent / "data" / "dict"
MAX_EXAMPLES = 2
MAX_SYNONYMS = 8
# WordNet marks adjective satellites as "s"; readers only need "adjective".
POS_MAP = {"n": "n", "v": "v", "a": "a", "s": "a", "r": "r"}
# The same pronunciation list sometimes repeats values with different variety tags.
SOURCE = {
    "name": "Open English WordNet 2025",
    "url": "https://en-word.net/",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
}


def shard_key(word):
    """First two letters of the lowercased word; anything else becomes "_" (must match js/dictionary.js)."""
    letters = [c if "a" <= c <= "z" else "_" for c in word.lower()[:2]]
    return "".join(letters).ljust(2, "_")


def load_json_files(archive, predicate):
    data = {}
    for name in archive.namelist():
        if predicate(name):
            data.update(json.loads(archive.read(name)))
    return data


def trim_trailing_empty(values):
    while values and values[-1] in ([], "", None):
        values.pop()
    return values


def build(zip_path):
    archive = zipfile.ZipFile(zip_path)
    entries = load_json_files(archive, lambda n: n.startswith("entries-"))
    synsets = load_json_files(archive, lambda n: re.match(r"^(noun|verb|adj|adv)\.", n))

    # sense id -> lemma, needed to turn antonym sense ids back into words
    lemma_of_sense = {}
    for lemma, by_pos in entries.items():
        for entry in by_pos.values():
            for sense in entry.get("sense", []):
                lemma_of_sense[sense["id"]] = lemma

    words = {}
    forms = defaultdict(set)  # irregular form -> base words
    for lemma, by_pos in entries.items():
        key = lemma.lower()
        record = words.setdefault(key, {"p": None, "s": []})
        for entry in by_pos.values():
            if not record["p"] and entry.get("pronunciation"):
                record["p"] = entry["pronunciation"][0]["value"]
            for form in entry.get("form", []):
                if form.lower() != key:
                    forms[form.lower()].add(key)
            for sense in entry.get("sense", []):
                synset = synsets.get(sense["synset"])
                if not synset:
                    continue
                pos = POS_MAP.get(synset.get("partOfSpeech"), "n")
                definition = (synset.get("definition") or [""])[0]
                examples = [e if isinstance(e, str) else e.get("text", "") for e in synset.get("example", [])][:MAX_EXAMPLES]
                synonyms = [m for m in synset.get("members", []) if m.lower() != key][:MAX_SYNONYMS]
                antonyms = sorted({lemma_of_sense[a] for a in sense.get("antonym", []) if a in lemma_of_sense})
                record["s"].append(trim_trailing_empty([pos, definition, examples, synonyms, antonyms]))

    for form, bases in forms.items():
        words.setdefault(form, {"p": None, "s": []})["f"] = sorted(bases)

    shards = defaultdict(dict)
    for word, record in words.items():
        compact = {k: v for k, v in record.items() if v}
        if compact:
            shards[shard_key(word)][word] = compact

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for old in OUT_DIR.glob("*.json"):
        old.unlink()
    total_bytes = 0
    for key, shard in shards.items():
        text = json.dumps(shard, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
        (OUT_DIR / f"{key}.json").write_text(text, encoding="utf-8")
        total_bytes += len(text.encode("utf-8"))
    meta = {**SOURCE, "words": len(words), "bytes": total_bytes, "shards": sorted(shards)}
    (OUT_DIR / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(words):,} words in {len(shards)} shards, {total_bytes / 1_048_576:.1f} MB")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    build(sys.argv[1])
