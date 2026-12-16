#!/usr/bin/env python3
"""Import the recovered Kreativ Sound archive into the static website.

Usage: python3 scripts/import-historical-archive.py /path/to/kreativsound-recovery
The source recovery stays untouched. Only verified media and decoded writing are
published; raw archived HTML and recovery logs remain in the preservation copy.
"""
import collections
import hashlib
import json
import mimetypes
import re
import shutil
import sys
import urllib.parse
from pathlib import Path

if len(sys.argv) != 2:
    raise SystemExit(__doc__)
source = Path(sys.argv[1]).resolve()
root = Path(__file__).resolve().parents[1]
public = root / 'public/assets/history'
(public / 'images').mkdir(parents=True, exist_ok=True)
(public / 'audio').mkdir(parents=True, exist_ok=True)
(public / 'sounds').mkdir(parents=True, exist_ok=True)
(public / 'manuals').mkdir(parents=True, exist_ok=True)

def load(name):
    return json.loads((source / name).read_text(encoding='utf-8'))

def url_key(url):
    p = urllib.parse.urlsplit(url)
    host = (p.hostname or '').lower().removeprefix('www.')
    return host, urllib.parse.unquote(p.path).lower(), p.query

def http_url(url):
    try:
        p = urllib.parse.urlsplit(url)
        return url if p.scheme in ('http', 'https') and p.netloc else None
    except ValueError:
        return None

def copy_asset(file, digest, folder, ext):
    path = source / file
    data_hash = hashlib.sha256(path.read_bytes()).hexdigest()
    if data_hash != digest:
        raise ValueError(f'Checksum failed: {file}')
    ext = ext.lower() if re.fullmatch(r'\.[a-zA-Z0-9]{1,6}', ext) else ''
    destination = public / folder / (digest[:24] + ext)
    if destination.exists():
        if hashlib.sha256(destination.read_bytes()).hexdigest() != digest:
            raise ValueError(f'Destination collision: {destination}')
    else:
        shutil.copyfile(path, destination)
    return '/assets/history/' + folder + '/' + destination.name

records = [json.loads(line) for line in (source / 'fetches.jsonl').read_text().splitlines()]
images = {}
for r in records:
    if r['status'] != 'recovered' or r['kind'] != 'asset' or not r.get('content_type', '').lower().startswith('image/'):
        continue
    if r['original'].endswith('/images/net/tcmboom.jpg'):
        continue  # This archived image did not match its original capture digest.
    images.setdefault(url_key(r['original']), r)

posts = []
for post in load('posts.json'):
    image_list = []
    seen_images = set()
    for img in post.get('images', []):
        url = img.get('url', '')
        record = images.get(url_key(url))
        if not record or record['sha256'] in seen_images:
            continue
        content_type = record.get('content_type', '').split(';', 1)[0].lower()
        extension = mimetypes.guess_extension(content_type) or Path(urllib.parse.urlsplit(url).path).suffix
        if extension == '.jpe':
            extension = '.jpg'
        asset_url = copy_asset(record['file'], record['sha256'], 'images', extension)
        image_list.append({'url': asset_url, 'alt': img.get('alt') or img.get('label') or ('Image from ' + (post.get('title') or 'a recovered entry'))})
        seen_images.add(record['sha256'])
    refs = []
    for ref in post.get('links', []) + post.get('embedded_media', []):
        url = http_url(ref.get('url', ''))
        if url and not any(existing['url'] == url for existing in refs):
            refs.append({'url': url, 'label': ref.get('label') or url})
    sources = []
    for ref in post.get('sources', []):
        url = http_url(ref.get('wayback_url', ''))
        if url and not any(existing['url'] == url for existing in sources):
            sources.append({'url': url, 'capture': ref.get('capture', '')})
    posts.append({
        'id': post['id'], 'date': post['date'], 'title': post.get('title') or 'News update',
        'kind': post['kind'], 'text': post['text'], 'images': image_list,
        'links': refs, 'sources': sources,
        'comments': [{'author': c.get('author') or 'Unattributed', 'text': c.get('text', '')} for c in post.get('comments', []) if c.get('text')],
    })
posts.sort(key=lambda x: (x['date'], x['id']))

sounds = []
for item in load('media-catalog.json'):
    if item['type'] not in ('mp3', 'zip', 'refill'):
        continue
    for number, f in enumerate(item['files'], 1):
        ext = {'mp3': '.mp3', 'zip': '.zip', 'refill': '.rfl'}[item['type']]
        if not f.get('validated'):
            raise ValueError(f'Unvalidated media: {f["file"]}')
        folder = 'audio' if item['type'] == 'mp3' else 'sounds'
        sounds.append({
            'name': item['name'] + (f' (version {number})' if len(item['files']) > 1 else ''),
            'type': item['type'], 'url': copy_asset(f['file'], f['sha256'], folder, ext),
            'bytes': f['bytes'], 'source': item['sources'][0]['wayback_url'],
            'note': 'Guest ReFill by Raapie / Leida, preserved from the original guest collection.' if item['name'].lower() == 'all-sub.zip' else '',
            'members': [m['name'] for m in f.get('zip_members', [])],
        })
for item in load('derived-artifacts.json'):
    if item.get('type') == 'mp3':
        asset = '/assets/audio/abyss-pro-53-demo.mp3'
        existing = root / 'public' / asset.lstrip('/')
        if not existing.exists() or hashlib.sha256(existing.read_bytes()).hexdigest() != item['sha256']:
            asset = copy_asset(item['file'], item['sha256'], 'audio', '.mp3')
        sounds.append({'name': item['name'], 'type': 'mp3', 'url': asset, 'bytes': item['bytes'],
                       'source': item['source_url'], 'note': 'Original demo from the current Kreativ Sound site.', 'members': []})
    elif 'partial release' in item['name']:
        sounds.append({'name': item['name'], 'type': 'partial',
                       'url': copy_asset(item['file'], item['sha256'], 'sounds', '.zip'),
                       'bytes': item['bytes'], 'source': item['source']['resolved_url'],
                       'note': '30 complete RX2 loops salvaged from a truncated original ZIP; this is a partial reconstruction.',
                       'members': []})
    elif item.get('member') == 'all-SUB.rfl':
        sounds.append({'name': item['name'], 'type': 'refill',
                       'url': copy_asset(item['file'], item['sha256'], 'sounds', '.rfl'),
                       'bytes': item['bytes'], 'source': item['source']['wayback_url'],
                       'note': 'Guest ReFill by Raapie / Leida, extracted from the recovered ZIP.', 'members': []})

manuals = []
third_party_manuals = {'mark-veil-propellerheads-guide-to-abbey-road-keys-extract.pdf',
                       'roger-nichols-inspector-manual.pdf', 'fxpointaudio-nubi-spinner-le-manual.pdf'}
for item in load('manuals.json'):
    for number, f in enumerate(item['files'], 1):
        if not (source / f['file']).read_bytes().startswith(b'%PDF-'):
            raise ValueError(f'Invalid PDF: {f["file"]}')
        origin = next((x['wayback_url'] for x in item['sources'] if x['file'] == f['file']), item['sources'][0]['wayback_url'])
        third_party = item['name'].lower() in third_party_manuals
        manuals.append({'name': item['name'] + (f' (version {number})' if len(item['files']) > 1 else ''),
                        'url': origin if third_party else copy_asset(f['file'], f['sha256'], 'manuals', '.pdf'),
                        'source': origin, 'external': third_party})

captures = []
for doc in load('documents.json'):
    url = http_url(doc.get('resolved_url', ''))
    if url:
        captures.append({'title': doc.get('title') or doc.get('original', 'Archived page'),
                         'original': doc.get('original', ''), 'capture': doc.get('timestamp', ''), 'url': url})
captures.sort(key=lambda x: (x['capture'], x['original']))

headlines = [{'title': item['title'], 'source': item['source']['wayback_url']} for item in load('journal-headlines.json')]
forum = [{'title': item['title'], 'date': item.get('displayed_date') or '',
          'source': item['source']['wayback_url']} for item in load('reasonstation-post-index.json')]
missing = []
for item in load('sounds.json'):
    if item['status'] == 'recovered':
        continue
    missing.append({'label': ', '.join(item.get('labels', [])) or item['url'],
                    'url': item['url'], 'status': item['status']})

result = {'entries': posts, 'sounds': sounds, 'journalHeadlines': headlines,
          'forumIndex': forum, 'missingSounds': missing, 'manuals': manuals, 'captures': captures,
          'notes': {'scope': 'Recovered writing, images, demos and sound releases from historical Kreativ Sound sites and Reasonstation.',
                    'dates': 'Dates are preserved as displayed in the original sources; time zones were not inferred.'}}
path = root / 'src/data/historical-archive.json'
path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({'entries': len(posts), 'images': sum(len(p['images']) for p in posts),
                  'soundFiles': len(sounds), 'soundTypes': dict(collections.Counter(s['type'] for s in sounds)),
                  'missingSoundReferences': len(missing), 'manualVersions': len(manuals), 'sourceCaptures': len(captures), 'dataBytes': path.stat().st_size}, indent=2))
