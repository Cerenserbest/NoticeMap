"""AutoML 2029 tahminini (automl/sonuclar/tahmin_2029.csv) 1 km grid hücrelerine ve
mahallelere aktarır; model metriklerini summary.json'a ekler."""
import csv, json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, 'automl', 'sonuclar')
grid = json.load(open(os.path.join(ROOT, 'data', 'grid.geojson')))
places = json.load(open(os.path.join(ROOT, 'data', 'mahalleler.json')))
summary = json.load(open(os.path.join(ROOT, 'data', 'summary.json')))

cells = []
for f in grid['features']:
    xs = [c[0] for c in f['geometry']['coordinates'][0]]; ys = [c[1] for c in f['geometry']['coordinates'][0]]
    cells.append((min(xs), max(xs), min(ys), max(ys), f['properties']))
B = 0.02
buckets = {}
for c in cells:
    for i in range(int(c[0] // B), int(c[1] // B) + 1):
        for j in range(int(c[2] // B), int(c[3] // B) + 1):
            buckets.setdefault((i, j), []).append(c)

acc = {}
n_pts = 0
with open(os.path.join(RES, 'tahmin_2029.csv')) as fh:
    for r in csv.DictReader(fh):
        x, y, p = float(r['lon']), float(r['lat']), float(r['p_2029'])
        for c in buckets.get((int(x // B), int(y // B)), []):
            if c[0] <= x < c[1] and c[2] <= y < c[3]:
                a = acc.setdefault(c[4]['id'], [0.0, 0]); a[0] += p; a[1] += 1; n_pts += 1
                break

tot_exp = 0.0
for f in grid['features']:
    p = f['properties']
    a = acc.get(p['id'])
    free_ha = p['area_ha'] * (1 - p['built25_pct'] / 100)
    if a and a[1] >= 3:
        mp = a[0] / a[1]
        p['p2029_pct'] = round(100 * mp, 1)
        p['exp_new_ha'] = round(mp * free_ha, 1)
        tot_exp += mp * free_ha
    else:
        p['p2029_pct'] = None if free_ha > 1 else 0.0
        p['exp_new_ha'] = None if free_ha > 1 else 0.0
byid = {f['properties']['id']: f['properties'] for f in grid['features']}
for pl in places:
    cs = [byid[c] for c in pl['cells'] if c in byid and byid[c]['exp_new_ha'] is not None]
    free = sum(c['area_ha'] * (1 - c['built25_pct'] / 100) for c in cs)
    exp = sum(c['exp_new_ha'] for c in cs)
    pl['exp_new_ha'] = round(exp, 1)
    pl['p2029_pct'] = round(100 * exp / free, 1) if free > 0 else 0.0

models = list(csv.DictReader(open(os.path.join(RES, 'model_karsilastirma.csv'))))
fi = list(csv.DictReader(open(os.path.join(RES, 'ozellik_onemi.csv'))))
summary['automl'] = {
    'exp_new_built_ha_2029': round(tot_exp),
    'points_used': n_pts,
    'models': [{k: (v if k == 'model' else round(float(v), 3)) for k, v in m.items()} for m in models],
    'top_features': [[r[''], round(float(r['importance']), 4)] for r in fi[:6]],
    'train': '2017 özellikleri → 2021 etiketi', 'test': '2021 özellikleri → 2025 etiketi', 'predict': '2025 özellikleri → 2029',
}
json.dump(grid, open(os.path.join(ROOT, 'data', 'grid.geojson'), 'w'), ensure_ascii=False)
json.dump(places, open(os.path.join(ROOT, 'data', 'mahalleler.json'), 'w'), ensure_ascii=False, indent=1)
json.dump(summary, open(os.path.join(ROOT, 'data', 'summary.json'), 'w'), ensure_ascii=False, indent=1)
vals = sorted(f['properties']['p2029_pct'] for f in grid['features'] if f['properties']['p2029_pct'] is not None)
print('noktalar', n_pts, 'hücre', len(acc), 'beklenen yeni yapı ha', round(tot_exp), 'p2029 % dağılım', vals[len(vals)//2], vals[int(len(vals)*.9)], vals[-1])
print(sorted(((pl['exp_new_ha'], pl['name']) for pl in places), reverse=True)[:6])
