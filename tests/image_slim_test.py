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

    def test_apply_backs_up_first_then_uploads_and_writes_guarded_sql_delete_refuses_paths_in_use(self):
        rows, files = world(); api = FakeApi(rows, files)
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(slim.main(['apply', '--replace-originals', '--out', d], env={'SLIM_URL': 'https://x.supabase.co'}, api=api), 0)
            self.assertEqual(api.removed, [], 'apply never deletes')
            z = zipfile.ZipFile([os.path.join(d, f) for f in os.listdir(d) if f.endswith('.zip')][0])
            self.assertIn(f'{slim.PRIVATE}/{P}/{I1}.jpg', z.namelist()); self.assertIn('rows-before.json', z.namelist())
            self.assertIn((slim.PUBLIC, f'{P}/{I1}-thumb.webp'), api.uploaded)
            sql = open(os.path.join(d, 'update-rows.sql')).read()
            self.assertIn(f"where id='{I1}' and thumbnail_path is not distinct from '{P}/{I1}-thumb.png'", sql)
            # Rows not updated yet: delete must refuse.
            with self.assertRaises(SystemExit): slim.main(['delete', '--out', d], env={'SLIM_URL': 'https://x.supabase.co'}, api=api)
            self.assertEqual(api.removed, [])
            for r in api.r:
                if r['id'] in (I1, I2): r.update(thumbnail_path=f'{P}/{r["id"]}-thumb.webp', public_path=f'{P}/{r["id"]}-thumb.webp', storage_path=f'{P}/{r["id"]}-thumb.webp')
            self.assertEqual(slim.main(['delete', '--out', d], env={'SLIM_URL': 'https://x.supabase.co'}, api=api), 0)
            self.assertEqual(slim.main(['verify', '--out', d], env={'SLIM_URL': 'https://x.supabase.co'}, api=api), 0)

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
        rows, files = world(); api = FakeApi(rows, files)
        with tempfile.TemporaryDirectory() as d:
            slim.main(['apply', '--out', d], env={'SLIM_URL': 'https://x.supabase.co'}, api=api)
            api.r[0].update(thumbnail_path=f'{P}/{I1}-thumb.webp', public_path=f'{P}/{I1}-thumb.webp')
            api.files[(slim.PRIVATE, f'{P}/old-unused.jpg')] = b'new content, longer than before'
            with self.assertRaises(SystemExit) as e: slim.main(['delete', '--out', d], env={'SLIM_URL': 'https://x.supabase.co'}, api=api)
            self.assertIn('備份後被換過', str(e.exception)); self.assertEqual(api.removed, [])

    def test_production_is_refused_without_consent_flag(self):
        with self.assertRaises(SystemExit) as e: slim.main(['plan'], env={'SLIM_URL': 'https://wlrwlqchlxehlvkyesnj.supabase.co', 'SLIM_APIKEY': 'x', 'SLIM_TOKEN': 'x'})
        self.assertIn('Jacky', str(e.exception))

if __name__ == '__main__': unittest.main()
