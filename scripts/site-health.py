"""Measure HTML transfer time separately from browser rendering."""
import concurrent.futures, json, sys, time
from xml.etree import ElementTree
from urllib.request import urlopen
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from lxml import html

origin = 'https://ptaorg.com/'
urls = [e.text for e in ElementTree.parse('sitemap.xml').findall('.//{*}loc')]
assert urls and all(u.startswith(origin) for u in urls)
errors = []
titles = {}
linked = set()
for u in urls:
    path = unquote(u[len(origin):]) + ('index.html' if u.endswith('/') else '')
    doc = html.fromstring(Path(path).read_text())
    graphs = doc.xpath('//script[@type="application/ld+json"]/text()')
    if not graphs:
        errors.append([u, 'missing JSON-LD'])
    for graph in graphs:
        try:
            json.loads(graph)
        except ValueError:
            errors.append([u, 'invalid JSON-LD'])
    for href in doc.xpath('//main//a/@href'):
        target = urlsplit(urljoin(u, href))
        if target.hostname == 'ptaorg.com':
            path_only = target.path[:-10] if target.path.endswith("/index.html") else target.path
            dest = origin + path_only.lstrip("/")
            if dest != u:
                linked.add(dest)
    title = doc.xpath('//head/title/text()')
    if len(title) != 1 or not title[0].strip() or title[0] in titles:
        errors.append([u, 'title'])
    elif title:
        titles[title[0]] = u
    for query in ['//meta[@name="description"]/@content','//h1','//html/@lang']:
        if len(doc.xpath(query)) != 1:
            errors.append([u, query])
    if doc.xpath('//link[@rel="canonical"]/@href') != [u]:
        errors.append([u, 'canonical'])
    if doc.xpath('//img[not(@alt)]'):
        errors.append([u, 'alt'])
errors.extend([u, 'no incoming main link'] for u in urls if u not in linked)
print('Metadata and structure', len(urls), 'issues', len(errors), errors[:10])
if '--offline' in sys.argv:
    sys.exit(bool(errors))

def measure(url):
    for attempt in range(2):
        try:
            start = time.monotonic()
            with urlopen(url, timeout=15) as r:
                size = len(r.read())
                if not size or r.status != 200:
                    raise ValueError('invalid response')
                return dict(url=url, seconds=round(time.monotonic()-start,3), bytes=size)
        except Exception as exc:
            if attempt:
                return dict(url=url, error=str(exc))
            time.sleep(2)

if '--daily' in sys.argv:
    urls = [origin+p for p in ('','journal.html','explore.html','board-responses.html')]
with concurrent.futures.ThreadPoolExecutor(6) as pool:
    rows = list(pool.map(measure, urls))
Path('health.json').write_text(json.dumps(rows, indent=2))
failed = [r for r in rows if 'error' in r]
times = sorted(r['seconds'] for r in rows if 'seconds' in r)
print('HTML GET', len(rows), 'failed', len(failed), failed[:10])
if times:
    print('median/p95/max seconds', times[len(times)//2], times[int(.95*len(times))], times[-1])
    print('Largest HTML', sorted(rows,key=lambda r:-r.get('bytes',0))[:5])
sys.exit(bool(errors or failed or (times and times[int(.95*len(times))] > 5)))
