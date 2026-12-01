"""Unit tests for scripts/image-slim.py (run by tests/image-slim.test.mjs)."""
import importlib.util, io, json, os, sys, unittest, zipfile, tempfile
spec = importlib.util.spec_from_file_location('slim', os.path.join(os.path.dirname(__file__), '..', 'scripts', 'image-slim.py'))
slim = importlib.util.module_from_spec(spec); spec.loader.exec_module(slim)
P, I1, I2, I3 = '50000000-0000-4000-8000-000000000001', '7e570000-0000-4000-8000-000000000001', '7e570000-0000-4000-8000-000000000002', '7e570000-0000-4000-8000-000000000003'

def png(w=1200, h=900):
    from PIL import Image
    import random
    random.seed(1); im = Image.new('RGB', (w, h))
    im.putdata([(random.randrange(256), (x * 7) % 256, (x * 3) % 256) for x in range(w * h)])
    b = io.BytesIO(); im.save(b, 'PNG'); return b.getvalue()

class FakeApi:
    def __init__(self, rows, files): self.r, self.files, self.removed, self.uploaded = rows, files, [], {}
    def rows(self): return json.loads(json.dumps(self.r))
    def list(self, bucket): return [{'bucket': b, 'path': p, 'size': len(d)} for (b, p), d in self.files.items() if b == bucket]
    def download(self, b, p): return self.files[(b, p)]
    def upload(self, b, p, d): self.uploaded[(b, p)] = d; self.files[(b, p)] = d
    def remove(self, b, paths): self.removed += [(b, p) for p in paths]; [self.files.pop((b, p)) for p in paths]
    def public_ok(self, p): return (slim.PUBLIC, p) in self.files
    def update_row(self, row_id, old, new):
        for r in self.r:
            if r['id'] == row_id and all(r[k] == v for k, v in old.items()): r.update(new); return 1
        return 0

def world():
    heavy = png()
    rows = [{'id': I1, 'product_id': P, 'storage_path': f'{P}/{I1}.jpg', 'thumbnail_path': f'{P}/{I1}-thumb.png', 'public_path': f'{P}/{I1}-thumb.png'},
            {'id': I2, 'product_id': P, 'storage_path': f'{P}/{I2}.jpg', 'thumbnail_path': f'{P}/{I2}-thumb.webp', 'public_path': f'{P}/{I2}-thumb.webp'},
            {'id': I3, 'product_id': P, 'storage_path': 'assets/products/a.webp', 'thumbnail_path': 'assets/products/a.webp', 'public_path': 'assets/products/a.webp'}]
    files = {(slim.PRIVATE, f'{P}/{I1}.jpg'): b'o' * 900000, (slim.PRIVATE, f'{P}/{I1}-thumb.png'): heavy, (slim.PUBLIC, f'{P}/{I1}-thumb.png'): heavy,
             (slim.PRIVATE, f'{P}/{I2}.jpg'): b'p' * 800000, (slim.PRIVATE, f'{P}/{I2}-thumb.webp'): b'w' * 40000, (slim.PUBLIC, f'{P}/{I2}-thumb.webp'): b'w' * 40000,
             (slim.PRIVATE, f'{P}/old-unused.jpg'): b'x' * 1000}
    return rows, files

class Tests(unittest.TestCase):
    def test_light_copy_is_webp_800px_and_100kb(self):
        from PIL import Image
        out = slim.light(png(2000, 1500)); im = Image.open(io.BytesIO(out))
        self.assertEqual(im.format, 'WEBP'); self.assertLessEqual(max(im.size), 800); self.assertLessEqual(len(out), 100 * 1024)

    def test_plan_lists_heavy_images_orphans_and_originals_only_with_the_flag(self):
        rows, files = world(); objs = FakeApi(rows, files).list(slim.PRIVATE) + FakeApi(rows, files).list(slim.PUBLIC)
        p = slim.build_plan(rows, objs, False)
        self.assertEqual([c['id'] for c in p['changes']], [I1])
        self.assertEqual({o['path'] for o in p['orphans']}, {f'{P}/old-unused.jpg'})
        self.assertEqual({(o['bucket'], o['path']) for o in p['remove']}, {(slim.PRIVATE, f'{P}/{I1}-thumb.png'), (slim.PUBLIC, f'{P}/{I1}-thumb.png'), (slim.PRIVATE, f'{P}/old-unused.jpg')})
        p = slim.build_plan(rows, objs, True)
        self.assertEqual([c['id'] for c in p['changes']], [I1, I2], 'the original of an image that already has a light copy is replaced too')
        self.assertIn((slim.PRIVATE, f'{P}/{I2}.jpg'), {(o['bucket'], o['path']) for o in p['remove']})
        self.assertNotIn((slim.PRIVATE, f'{P}/{I2}-thumb.webp'), {(o['bucket'], o['path']) for o in p['remove']}, 'a light copy still in use is kept')
        self.assertFalse(any('assets/' in o['path'] for o in p['remove']), 'images shipped with the website are never touched')

    def test_backup_is_read_only_apply_needs_it_and_updates_rows_delete_needs_drive_confirmation(self):
        rows, files = world(); api = FakeApi(rows, files); env = {'SLIM_URL': 'https://x.supabase.co'}
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(SystemExit) as e: slim.main(['apply', '--replace-originals', '--out', d], env=env, api=api)
            self.assertIn('先執行 backup', str(e.exception)); self.assertEqual(api.uploaded, {})
            before = json.dumps(api.r, sort_keys=True); files_before = dict(api.files)
            self.assertEqual(slim.main(['backup', '--replace-originals', '--out', d], env=env, api=api), 0)
            self.assertEqual(json.dumps(api.r, sort_keys=True), before); self.assertEqual(api.files, files_before); self.assertEqual(api.uploaded, {}, 'backup writes nothing')
            rep = json.load(open(os.path.join(d, 'backup-report.json')))
            self.assertEqual(rep['files'], 5); self.assertEqual(len(rep['zip_sha256']), 64)
            z = zipfile.ZipFile(rep['zip']); self.assertIn(f'{slim.PRIVATE}/{P}/{I1}.jpg', z.namelist()); self.assertIn('rows-before.json', z.namelist())
            self.assertEqual(slim.main(['apply', '--replace-originals', '--out', d], env=env, api=api), 0)
            self.assertEqual(api.removed, [], 'apply never deletes')
            self.assertIn((slim.PUBLIC, f'{P}/{I1}-thumb.webp'), api.uploaded)
            r1 = next(r for r in api.r if r['id'] == I1); self.assertEqual(r1['storage_path'], f'{P}/{I1}-thumb.webp')
            self.assertIn(f"thumbnail_path='{P}/{I1}-thumb.png'", open(os.path.join(d, 'restore-rows.sql')).read(), 'undo SQL keeps the old paths')
            with self.assertRaises(SystemExit) as e: slim.main(['delete', '--out', d], env=env, api=api)
            self.assertIn('Google Drive', str(e.exception)); self.assertEqual(api.removed, [])
            self.assertEqual(slim.main(['delete', '--backup-in-drive', '--out', d], env=env, api=api), 0)
            self.assertEqual(slim.main(['verify', '--out', d], env=env, api=api), 0)

    def test_apply_stops_when_new_images_are_not_in_the_backup(self):
        rows, files = world(); api = FakeApi(rows, files); env = {'SLIM_URL': 'https://x.supabase.co'}
        with tempfile.TemporaryDirectory() as d:
            slim.main(['backup', '--out', d], env=env, api=api)
            api.files[(slim.PRIVATE, f'{P}/{I1}-thumb.png')] = png(900, 700)  # changed after the backup
            with self.assertRaises(SystemExit) as e: slim.main(['apply', '--out', d], env=env, api=api)
            self.assertIn('重新 backup', str(e.exception)); self.assertEqual(api.uploaded, {})

    def test_login_asks_in_the_terminal_and_keeps_the_password_out_of_output_and_files(self):
        sent = {}
        class R:
            def __init__(self, body): self.body = body
            def __enter__(self): return self
            def __exit__(self, *a): pass
            def read(self): return self.body
        def opener(req, timeout=60): sent['body'] = req.data; sent['url'] = req.full_url; return R(json.dumps({'access_token': 'tok'}).encode())
        out = io.StringIO(); old = sys.stdout; sys.stdout = out
        try: tok = slim.login('https://x.supabase.co', 'pk', ask=lambda p: 'admin@test.invalid', secret=lambda p: 'pw-not-printed', opener=opener)
        finally: sys.stdout = old
        self.assertEqual(tok, 'tok'); self.assertIn('/auth/v1/token?grant_type=password', sent['url'])
        self.assertNotIn('pw-not-printed', out.getvalue())

    def test_heavy_webp_under_the_standard_name_gets_a_new_light_name(self):
        rows = [{'id': I1, 'product_id': P, 'storage_path': f'{P}/{I1}.jpg', 'thumbnail_path': f'{P}/{I1}-thumb.webp', 'public_path': f'{P}/{I1}-thumb.webp'}]
        files = {(slim.PRIVATE, f'{P}/{I1}.jpg'): b'o' * 900000, (slim.PRIVATE, f'{P}/{I1}-thumb.webp'): b'h' * 400000, (slim.PUBLIC, f'{P}/{I1}-thumb.webp'): b'h' * 400000}
        api = FakeApi(rows, files); p = slim.build_plan(rows, api.list(slim.PRIVATE) + api.list(slim.PUBLIC), True)
        c = p['changes'][0]
        self.assertTrue(c['make_light']); self.assertNotEqual(c['new']['thumbnail_path'], f'{P}/{I1}-thumb.webp')
        self.assertTrue(slim.THUMB_RE.match(c['new']['public_path']), 'still allowed by the public bucket policy')
        self.assertEqual(c['new']['storage_path'], c['new']['thumbnail_path'])
        self.assertIn((slim.PUBLIC, f'{P}/{I1}-thumb.webp'), {(o['bucket'], o['path']) for o in p['remove']}, 'the heavy WebP is removed')

    def test_original_is_kept_when_there_is_no_private_light_copy_to_point_at(self):
        rows = [{'id': I1, 'product_id': P, 'storage_path': f'{P}/{I1}.jpg', 'thumbnail_path': None, 'public_path': f'{P}/{I1}-thumb.webp'}]
        files = {(slim.PRIVATE, f'{P}/{I1}.jpg'): b'o' * 900000, (slim.PUBLIC, f'{P}/{I1}-thumb.webp'): b'w' * 50000}
        api = FakeApi(rows, files); p = slim.build_plan(rows, api.list(slim.PRIVATE) + api.list(slim.PUBLIC), True)
        self.assertEqual(p['changes'], []); self.assertEqual(p['remove'], [])

    def test_delete_stops_when_a_file_changed_after_the_backup(self):
        rows, files = world(); api = FakeApi(rows, files); env = {'SLIM_URL': 'https://x.supabase.co'}
        with tempfile.TemporaryDirectory() as d:
            slim.main(['backup', '--out', d], env=env, api=api); slim.main(['apply', '--out', d], env=env, api=api)
            api.files[(slim.PRIVATE, f'{P}/old-unused.jpg')] = b'new content, longer than before'
            with self.assertRaises(SystemExit) as e: slim.main(['delete', '--backup-in-drive', '--out', d], env=env, api=api)
            self.assertIn('備份後被換過', str(e.exception)); self.assertEqual(api.removed, [])

    def test_production_is_refused_without_consent_flag(self):
        with self.assertRaises(SystemExit) as e: slim.main(['plan'], env={'SLIM_URL': 'https://wlrwlqchlxehlvkyesnj.supabase.co', 'SLIM_APIKEY': 'x', 'SLIM_TOKEN': 'x'})
        self.assertIn('Jacky', str(e.exception))

if __name__ == '__main__': unittest.main()
