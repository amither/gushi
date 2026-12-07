#!/usr/bin/env python3
"""Build app/src/data/poems.json and docs/poem-checklist.md from scripts/poems/g*.txt.

Source format, one block per poem, one verse line per line:
    ## <book page>|<title>|<source as printed in the book>
Source is "朝代·作者", or just "汉乐府" / "《诗经》" / "" when the book gives no author.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'scripts' / 'poems'
OUT_JSON = ROOT / 'app' / 'src' / 'data' / 'poems.json'
OUT_MD = ROOT / 'docs' / 'poem-checklist.md'
GRADES = ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级', '课外必背']
EXPECTED = 169


def parse(path, grade):
    poems, cur = [], None
    for raw in path.read_text(encoding='utf-8').splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith('## '):
            page, title, source = (line[3:].split('|') + ['', '', ''])[:3]
            cur = {'page': int(page), 'title': title.strip(), 'grade': grade, 'lines': []}
            if '·' in source:
                cur['dynasty'], cur['author'] = source.strip().split('·', 1)
            else:
                cur['dynasty'], cur['author'] = '', source.strip()
            poems.append(cur)
        elif cur is None:
            raise ValueError(f'{path}: text before first header: {line}')
        else:
            cur['lines'].append(line)
    return poems


def read_gloss():
    gloss = {}
    for raw in (SRC / 'gloss.txt').read_text(encoding='utf-8').splitlines():
        if raw.strip():
            title, text = raw.split('|', 1)
            gloss[title.strip()] = text.strip()
    return gloss


def build():
    poems = []
    for i, grade in enumerate(GRADES, 1):
        poems += parse(SRC / f'g{i}.txt', grade)
    for n, p in enumerate(poems, 1):
        p['no'] = n
        p['id'] = f'p{n:03d}'
    gloss = read_gloss()
    for p in poems:
        p['gloss'] = gloss.pop(p['title'], '')
    if gloss:
        raise ValueError(f'gloss for unknown titles: {sorted(gloss)}')
    return poems


def validate(poems):
    errors = []
    if len(poems) != EXPECTED:
        errors.append(f'expected {EXPECTED} poems, got {len(poems)}')
    pages = [p['page'] for p in poems]
    if pages != sorted(pages) or len(set(pages)) != len(pages):
        errors.append('pages are not strictly increasing')
    for p in poems:
        if not p['title']:
            errors.append(f"page {p['page']}: empty title")
        if not p['gloss']:
            errors.append(f"page {p['page']} {p['title']}: no gloss")
        if not p['lines']:
            errors.append(f"page {p['page']} {p['title']}: no lines")
        for l in p['lines']:
            if re.search(r'[A-Za-z0-9\s]', l):
                errors.append(f"page {p['page']} {p['title']}: odd characters in {l!r}")
    return errors


def checklist(poems):
    out = ['# 古诗 169 首校对清单', '',
           '对照书的目录页和正文检查：篇目、作者、每个字。有误就改 `scripts/poems/g*.txt`，再运行 `python3 scripts/build_poems.py`。', '']
    grade = None
    for p in poems:
        if p['grade'] != grade:
            grade = p['grade']
            out += ['', f'## {grade}', '']
        who = f"{p['dynasty']}·{p['author']}" if p['dynasty'] else p['author']
        n = sum(len(re.findall(r'[一-鿿]', l)) for l in p['lines'])
        out.append(f"- [ ] {p['no']:>3}. P{p['page']} 《{p['title']}》 {who or '（书中无作者）'} · {len(p['lines'])}行 {n}字")
    return '\n'.join(out) + '\n'


def main():
    poems = build()
    errors = validate(poems)
    if errors:
        print('\n'.join(errors), file=sys.stderr)
        return 1
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(poems, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    OUT_MD.write_text(checklist(poems), encoding='utf-8')
    print(f'{len(poems)} poems -> {OUT_JSON.relative_to(ROOT)}, {OUT_MD.relative_to(ROOT)}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
