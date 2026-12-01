"""Make light WebP copies of product images and shrink Supabase Storage, in safe separate steps.

Light copy: WebP, longest side 800 px or less, aimed at 100 KB or less. It replaces the heavy PNG
thumbnails (private product-images and public storefront-thumbnails). With --replace-originals the
row's original also points at the light copy, so the original can be removed after it is backed up.

Steps (each one can be stopped after):
  plan    list what would change and how many MB it saves; downloads nothing it does not need, writes nothing
  apply   back up every file that will later be removed (zip + sha256 list), upload the light copies,
          and write the SQL that points the rows at them (the SQL is run separately, by a person)
  verify  every row's files exist and the public light copies load
  delete  remove the old files listed by apply, refusing any path a row still uses

Signs in as a store admin (Storage policies decide what is allowed). Production is refused unless
SLIM_ALLOW_PRODUCTION=yes is set, which needs Jacky's consent first.
Env: SLIM_URL (https://<ref>.supabase.co), SLIM_APIKEY (publishable key), SLIM_TOKEN (admin access token).
"""
import argparse, hashlib, io, json, os, re, sys, urllib.error, urllib.parse, urllib.request, uuid, zipfile
from datetime import datetime, timezone

PRODUCTION = 'wlrwlqchlxehlvkyesnj'
PRIVATE, PUBLIC = 'product-images', 'storefront-thumbnails'
MAX_SIDE, TARGET = 800, 100 * 1024
THUMB_RE = re.compile(r'^([0-9a-f-]{36})/([0-9a-f-]{36})-thumb\.(webp|png)$', re.I)


class Api:
    def __init__(self, url, apikey, token, opener=urllib.request.urlopen):
        self.url, self.apikey, self.token, self.opener = url.rstrip('/'), apikey, token, opener

    def call(self, method, path, body=None, headers=None, raw=False):
        data = body if isinstance(body, (bytes, type(None))) else json.dumps(body).encode()
        h = {'apikey': self.apikey, 'Authorization': 'Bearer ' + self.token}
        if body is not None and not isinstance(body, bytes): h['Content-Type'] = 'application/json'
        h.update(headers or {})
        req = urllib.request.Request(self.url + path, data=data, method=method, headers=h)
        try:
            with self.opener(req, timeout=60) as r:
                out = r.read()
                return out if raw else (json.loads(out) if out else None)
        except urllib.error.HTTPError as e:
            raise RuntimeError(f'{method} {path.split("?")[0]} -> HTTP {e.code}') from None

    def rows(self):
        rows = self.call('GET', '/rest/v1/product_images?select=id,product_id,storage_path,thumbnail_path,public_path&order=id&limit=5000')
        # The API returns at most 1000 rows by default; a full page means the list may be cut short, so stop.
        if len(rows) >= 1000: raise RuntimeError('商品圖片超過 1000 筆，清單可能不完整，已停止')
        return rows

    def list(self, bucket):
        files, folders = [], ['']
        while folders:
            folder = folders.pop()
            for offset in range(0, 100000, 1000):
                page = self.call('POST', f'/storage/v1/object/list/{bucket}', {'prefix': folder, 'limit': 1000, 'offset': offset, 'sortBy': {'column': 'name', 'order': 'asc'}})
                for o in page:
                    path = (folder + '/' if folder else '') + o['name']
                    if o.get('id') is None: folders.append(path)
                    else: files.append({'bucket': bucket, 'path': path, 'size': int((o.get('metadata') or {}).get('size') or 0)})
                if len(page) < 1000: break
        return files

    def download(self, bucket, path):
        return self.call('GET', f'/storage/v1/object/authenticated/{bucket}/{quote(path)}', raw=True)

    def upload(self, bucket, path, data):
        try: self.call('POST', f'/storage/v1/object/{bucket}/{quote(path)}', data, {'Content-Type': 'image/webp', 'x-upsert': 'false'})
        except RuntimeError as e:
            if 'HTTP 409' not in str(e) and 'HTTP 400' not in str(e): raise
            if self.download(bucket, path) != data: raise RuntimeError(f'{bucket}/{path} already exists with different content') from None

    def remove(self, bucket, paths):
        for i in range(0, len(paths), 100):
            self.call('DELETE', f'/storage/v1/object/{bucket}', {'prefixes': paths[i:i + 100]})

    def public_ok(self, path):
        req = urllib.request.Request(f'{self.url}/storage/v1/object/public/{PUBLIC}/{quote(path)}', method='GET')
        try:
            with self.opener(req, timeout=60) as r: return r.status == 200 and r.headers.get('Content-Type', '').startswith('image/webp') and len(r.read()) > 0
        except urllib.error.HTTPError: return False


def quote(path): return '/'.join(urllib.parse.quote(p) for p in path.split('/'))


def light(data):
    from PIL import Image
    im = Image.open(io.BytesIO(data))
    im = im.convert('RGBA') if im.mode in ('P', 'LA', 'RGBA') else im.convert('RGB')
    for side in (MAX_SIDE, 640, 560):
        im.thumbnail((side, side), Image.LANCZOS)
        for quality in (80, 72, 64, 56, 48, 40):
            buf = io.BytesIO(); im.save(buf, 'WEBP', quality=quality, method=6)
            if buf.tell() <= TARGET: return buf.getvalue()
    return buf.getvalue()


def light_name(row):
    """<product>/<image>-thumb.webp, from the public or private thumbnail name (same image id)."""
    for p in (row.get('public_path'), row.get('thumbnail_path')):
        m = THUMB_RE.match(p or '')
        if m: return f'{m.group(1)}/{m.group(2)}-thumb.webp'
    return None


def is_static(p): return isinstance(p, str) and p.startswith('assets/')


def build_plan(rows, objects, replace_originals):
    size = {(o['bucket'], o['path']): o['size'] for o in objects}
    light_file = lambda b, p: bool(p) and p.endswith('.webp') and (b, p) in size and size[(b, p)] <= TARGET
    changes, used_after = [], set()
    for r in rows:
        name = light_name(r)
        heavy = bool(name) and not is_static(r['thumbnail_path']) and not all(light_file(b, p) for b, p in ((PRIVATE, r['thumbnail_path']), (PUBLIC, r['public_path'])) if p and not is_static(p))
        if heavy and any(size.get((b, name), 0) > TARGET for b in (PRIVATE, PUBLIC)):
            # The standard name already holds a heavy WebP: the light copy gets its own name, or it would never replace it.
            m = THUMB_RE.match(name)
            name = f"{m.group(1)}/{uuid.uuid5(uuid.NAMESPACE_URL, 'wujacky-light:' + name)}-thumb.webp"
        thumb_after = name if heavy else r['thumbnail_path']
        # With --replace-originals the original points at the private light copy, but only when that copy exists
        # (made by apply, or already there and light); otherwise the original is kept.
        swap_original = (replace_originals and r['storage_path'] and not is_static(r['storage_path']) and thumb_after
                         and r['storage_path'] != thumb_after and (heavy or light_file(PRIVATE, thumb_after)))
        if not heavy and not swap_original:
            for b, k in ((PRIVATE, 'storage_path'), (PRIVATE, 'thumbnail_path'), (PUBLIC, 'public_path')):
                if r[k]: used_after.add((b, r[k]))
            continue
        new = {'thumbnail_path': thumb_after, 'public_path': (name if heavy else r['public_path']) if r['public_path'] else None,
               'storage_path': thumb_after if swap_original else r['storage_path']}
        for b, k in ((PRIVATE, 'storage_path'), (PRIVATE, 'thumbnail_path'), (PUBLIC, 'public_path')):
            if new[k]: used_after.add((b, new[k]))
        changes.append({'id': r['id'], 'product_id': r['product_id'], 'old': {k: r[k] for k in new}, 'new': new, 'make_light': heavy})
    referenced_before = {(b, r[k]) for r in rows for b, k in ((PRIVATE, 'storage_path'), (PRIVATE, 'thumbnail_path'), (PUBLIC, 'public_path')) if r[k]}
    orphans = sorted(k for k in size if k not in referenced_before)
    remove = sorted({(b, c['old'][k]) for c in changes for b, k in ((PRIVATE, 'storage_path'), (PRIVATE, 'thumbnail_path'), (PUBLIC, 'public_path'))
                     if c['old'][k] and not is_static(c['old'][k]) and (b, c['old'][k]) not in used_after and (b, c['old'][k]) in size} | set(orphans))
    return {'changes': changes, 'orphans': [{'bucket': b, 'path': p, 'size': size[(b, p)]} for b, p in orphans],
            'remove': [{'bucket': b, 'path': p, 'size': size[(b, p)]} for b, p in remove],
            'remove_bytes': sum(size[k] for k in remove), 'total_bytes': sum(size.values()), 'objects': len(size)}


def sql_for(changes):
    q = lambda v: 'null' if v is None else "'" + str(v).replace("'", "''") + "'"
    lines = ['-- Generated by scripts/image-slim.py apply. Points rows at the light WebP copies; each update only', '-- applies if the row still has the old paths.', 'begin;']
    for c in changes:
        o, n = c['old'], c['new']
        lines.append(f"update public.product_images set thumbnail_path={q(n['thumbnail_path'])},public_path={q(n['public_path'])},storage_path={q(n['storage_path'])} "
                     f"where id={q(c['id'])} and thumbnail_path is not distinct from {q(o['thumbnail_path'])} and public_path is not distinct from {q(o['public_path'])} and storage_path is not distinct from {q(o['storage_path'])};")
    lines.append('commit;')
    return '\n'.join(lines) + '\n'


def summary(plan, light_bytes=None):
    mb = lambda b: f'{b / 1048576:.1f} MB'
    out = [f"現在：{plan['objects']} 個檔案、{mb(plan['total_bytes'])}",
           f"要做輕量版的商品圖：{sum(1 for c in plan['changes'] if c['make_light'])} 張",
           f"只替換原圖（已有輕量版）：{sum(1 for c in plan['changes'] if not c['make_light'])} 張",
           f"沒被商品用到的檔案：{len(plan['orphans'])} 個（{mb(sum(o['size'] for o in plan['orphans']))}）",
           f"之後可刪：{len(plan['remove'])} 個檔案、{mb(plan['remove_bytes'])}"]
    if light_bytes is not None:
        out += [f"新增輕量版（私人＋公開兩份）：{mb(light_bytes)}", f"淨省：{mb(plan['remove_bytes'] - light_bytes)}"]
    return '\n'.join(out)


def main(argv=None, env=os.environ, api=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('step', choices=['plan', 'apply', 'verify', 'delete'])
    ap.add_argument('--replace-originals', action='store_true')
    ap.add_argument('--out', default='image-slim-out', help='folder for the report, backup zip, SQL and delete list')
    a = ap.parse_args(argv)
    url = env.get('SLIM_URL', '')
    if PRODUCTION in url and env.get('SLIM_ALLOW_PRODUCTION') != 'yes':
        sys.exit('正式專案需要 Jacky 同意後設定 SLIM_ALLOW_PRODUCTION=yes 才能執行。')
    api = api or Api(url, env['SLIM_APIKEY'], env['SLIM_TOKEN'])
    os.makedirs(a.out, exist_ok=True)
    rows = api.rows()
    if a.step == 'verify':
        bad = []
        objects = {(o['bucket'], o['path']) for b in (PRIVATE, PUBLIC) for o in api.list(b)}
        for r in rows:
            for b, k in ((PRIVATE, 'storage_path'), (PRIVATE, 'thumbnail_path'), (PUBLIC, 'public_path')):
                p = r[k]
                if p and not is_static(p) and (b, p) not in objects: bad.append(f'{r["id"]} {k} 找不到 {b}/{p}')
            if r['public_path'] and not is_static(r['public_path']) and r['public_path'].endswith('.webp') and not api.public_ok(r['public_path']): bad.append(f'{r["id"]} 公開圖片讀不到')
        print(json.dumps({'rows': len(rows), 'problems': bad}, ensure_ascii=False))
        return 1 if bad else 0
    if a.step == 'delete':
        listing = json.load(open(os.path.join(a.out, 'delete-list.json'), encoding='utf8'))
        used = {(b, r[k]) for r in rows for b, k in ((PRIVATE, 'storage_path'), (PRIVATE, 'thumbnail_path'), (PUBLIC, 'public_path')) if r[k]}
        still = [f"{o['bucket']}/{o['path']}" for o in listing if (o['bucket'], o['path']) in used]
        if still: sys.exit('仍有商品使用，已停止，沒有刪任何檔案：' + ', '.join(still[:5]))
        now = {(o['bucket'], o['path']): o['size'] for bk in (PRIVATE, PUBLIC) for o in api.list(bk)}
        changed = [f"{o['bucket']}/{o['path']}" for o in listing if (o['bucket'], o['path']) in now and now[(o['bucket'], o['path'])] != o['size']]
        if changed: sys.exit('檔案在備份後被換過，已停止，沒有刪任何檔案：' + ', '.join(changed[:5]))
        for b in (PRIVATE, PUBLIC): api.remove(b, [o['path'] for o in listing if o['bucket'] == b])
        print(json.dumps({'deleted': len(listing), 'bytes': sum(o['size'] for o in listing)}))
        return 0
    objects = api.list(PRIVATE) + api.list(PUBLIC)
    plan = build_plan(rows, objects, a.replace_originals)
    if a.step == 'plan':
        json.dump(plan, open(os.path.join(a.out, 'plan.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
        print(summary(plan)); return 0
    # apply: back up first, then upload light copies, then write the SQL and the delete list.
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    zpath = os.path.join(a.out, f'image-backup-{stamp}.zip')
    listing = []
    with zipfile.ZipFile(zpath, 'w', zipfile.ZIP_STORED) as z:
        for o in plan['remove']:
            data = api.download(o['bucket'], o['path'])
            if len(data) != o['size']: raise RuntimeError(f"{o['bucket']}/{o['path']} 大小不符，已停止")
            z.writestr(f"{o['bucket']}/{o['path']}", data)
            listing.append({**o, 'sha256': hashlib.sha256(data).hexdigest()})
        z.writestr('rows-before.json', json.dumps(rows, ensure_ascii=False, indent=1))
        z.writestr('files.json', json.dumps(listing, indent=1))
    with zipfile.ZipFile(zpath) as z:  # read the backup back before anything else happens
        for o in listing:
            if hashlib.sha256(z.read(f"{o['bucket']}/{o['path']}")).hexdigest() != o['sha256']: raise RuntimeError('備份檔驗證失敗，已停止')
    light_bytes, sizes = 0, []
    for c in plan['changes']:
        if not c['make_light']: continue  # already light; only the original is replaced
        src = c['old']['public_path'] if c['old']['public_path'] and not is_static(c['old']['public_path']) else c['old']['thumbnail_path']
        bucket = PUBLIC if src == c['old']['public_path'] else PRIVATE
        data = light(api.download(bucket, src))
        api.upload(PRIVATE, c['new']['thumbnail_path'], data)
        if c['new']['public_path']: api.upload(PUBLIC, c['new']['public_path'], data)
        light_bytes += len(data) * (2 if c['new']['public_path'] else 1); sizes.append(len(data))
    open(os.path.join(a.out, 'update-rows.sql'), 'w', encoding='utf8').write(sql_for(plan['changes']))
    json.dump(listing, open(os.path.join(a.out, 'delete-list.json'), 'w', encoding='utf8'), indent=1)
    report = {'backup': zpath, 'backup_files': len(listing), 'changes': len(plan['changes']), 'light_count': len(sizes),
              'light_avg_kb': round(sum(sizes) / max(1, len(sizes)) / 1024, 1), 'light_max_kb': round(max(sizes or [0]) / 1024, 1),
              'remove_bytes': plan['remove_bytes'], 'light_bytes': light_bytes}
    json.dump(report, open(os.path.join(a.out, 'apply-report.json'), 'w'), indent=1)
    print(summary(plan, light_bytes)); print(json.dumps(report, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
