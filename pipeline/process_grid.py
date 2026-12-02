"""NoticeMap — Earth Engine grid çıktısını uygulama verisine dönüştürür.

Girdi : noticemap_grid_raw.json, noticemap_boundary.json (Earth Engine'den)
Çıktı : data/grid.geojson, data/summary.json, data/boundary.geojson

Hesaplar (tamamı bu script'te, LLM sayı üretmez):
- Arazi örtüsü alanları (Dynamic World, 2017 & 2025)
- Karbon stoğu (IPCC Tier-1 benzeri temsili katsayılar, t C/ha) -> t CO2e
- Yağmur suyu akışı (SCS Eğri Numarası yöntemi, 50 mm tasarım yağışı)
- Yüzey sıcaklığı değişimi (Landsat 8/9 yaz ortalaması)
- Taşkın riski skoru (alçak kot + geçmiş taşkın izi + geçirimsiz yüzey)
"""
import json, math, sys, os

RAW = sys.argv[1] if len(sys.argv) > 1 else 'noticemap_grid_raw.json'
BND = sys.argv[2] if len(sys.argv) > 2 else 'noticemap_boundary.json'
OUT = sys.argv[3] if len(sys.argv) > 3 else 'data'
os.makedirs(OUT, exist_ok=True)

CLASSES = ['water', 'trees', 'grass', 'flooded_vegetation', 'crops',
           'shrub_and_scrub', 'built', 'bare', 'snow_and_ice']
TR = {'water': 'Su', 'trees': 'Ağaç', 'grass': 'Çayır', 'flooded_vegetation': 'Sulak alan',
      'crops': 'Tarım', 'shrub_and_scrub': 'Çalılık/mera', 'built': 'Yapılaşma',
      'bare': 'Çıplak toprak', 'snow_and_ice': 'Kar/buz'}
GREEN = {'trees', 'grass', 'flooded_vegetation', 'crops', 'shrub_and_scrub'}

# Temsili karbon stoğu (biyokütle + 0-30 cm toprak), t C / ha — IPCC 2006/2019 Tier-1
# varsayılanlarından yuvarlanmış, Akdeniz iklimi için. Prototip amaçlıdır.
CARBON = {'water': 0, 'trees': 150, 'grass': 60, 'flooded_vegetation': 250, 'crops': 55,
          'shrub_and_scrub': 75, 'built': 20, 'bare': 15, 'snow_and_ice': 0}
C_TO_CO2 = 44 / 12

# SCS Eğri Numarası (hidrolojik toprak grubu C, ortalama nem koşulu)
CN = {'water': 98, 'trees': 70, 'grass': 74, 'flooded_vegetation': 85, 'crops': 82,
      'shrub_and_scrub': 72, 'built': 94, 'bare': 89, 'snow_and_ice': 98}
P_MM = 50.0  # tasarım yağışı (mm, tek olay)


def runoff_mm(cn, p=P_MM):
    s = 25400 / cn - 254
    ia = 0.2 * s
    return 0.0 if p <= ia else (p - ia) ** 2 / (p - ia + s)


# --- UTM (zone 35N, WGS84) -> lon/lat
def utm_to_ll(x, y, zone=35):
    a, f, k0 = 6378137.0, 1 / 298.257223563, 0.9996
    e2 = f * (2 - f); ep2 = e2 / (1 - e2)
    x -= 500000.0
    m = y / k0
    mu = m / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256))
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    p1 = (mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu)
          + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu)
          + (151 * e1 ** 3 / 96) * math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * math.sin(8 * mu))
    n1 = a / math.sqrt(1 - e2 * math.sin(p1) ** 2)
    t1 = math.tan(p1) ** 2; c1 = ep2 * math.cos(p1) ** 2
    r1 = a * (1 - e2) / (1 - e2 * math.sin(p1) ** 2) ** 1.5
    d = x / (n1 * k0)
    lat = p1 - (n1 * math.tan(p1) / r1) * (d ** 2 / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * ep2) * d ** 4 / 24
                                           + (61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * ep2 - 3 * c1 ** 2) * d ** 6 / 720)
    lon = (d - (1 + 2 * t1 + c1) * d ** 3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * ep2 + 24 * t1 ** 2) * d ** 5 / 120) / math.cos(p1)
    lon0 = math.radians((zone - 1) * 6 - 180 + 3)
    return round(math.degrees(lon0 + lon), 6), round(math.degrees(lat), 6)


raw = json.load(open(RAW))
rows = raw['rows']


def class_areas(hist, area_ha):
    tot = sum(hist)
    if tot == 0:
        return {c: 0.0 for c in CLASSES}
    return {c: area_ha * hist[i] / tot for i, c in enumerate(CLASSES)}


def stats(areas):
    a = sum(areas.values())
    carbon = sum(areas[c] * CARBON[c] for c in CLASSES) * C_TO_CO2  # t CO2e
    runoff_m3 = sum(areas[c] * 10000 * runoff_mm(CN[c]) / 1000 for c in CLASSES)
    return {'area_ha': a, 'co2_t': carbon, 'runoff_m3': runoff_m3,
            'built_ha': areas['built'], 'green_ha': sum(areas[c] for c in GREEN),
            'wetland_ha': areas['flooded_vegetation'] + 0.0}


features, cells = [], []
for r in rows:
    ix, iy, area_ha, h17, h25, lst17, lst25, elev, low, flood = r
    if area_ha <= 0:
        continue
    a17, a25 = class_areas(h17, area_ha), class_areas(h25, area_ha)
    s17, s25 = stats(a17), stats(a25)
    dom = lambda a: max(a, key=a.get)
    d_lst = (lst25 - lst17) if lst17 > -900 and lst25 > -900 else None
    cell = {
        'id': f'{ix}_{iy}', 'area_ha': area_ha,
        'built17_pct': 100 * s17['built_ha'] / area_ha, 'built25_pct': 100 * s25['built_ha'] / area_ha,
        'd_built_ha': s25['built_ha'] - s17['built_ha'],
        'd_green_ha': s25['green_ha'] - s17['green_ha'],
        'd_wetland_ha': s25['wetland_ha'] - s17['wetland_ha'],
        'co2_17_t': s17['co2_t'], 'co2_25_t': s25['co2_t'], 'd_co2_t': s25['co2_t'] - s17['co2_t'],
        'runoff17_m3': s17['runoff_m3'], 'runoff25_m3': s25['runoff_m3'],
        'd_runoff_m3': s25['runoff_m3'] - s17['runoff_m3'],
        'lst17': lst17 if lst17 > -900 else None, 'lst25': lst25 if lst25 > -900 else None, 'd_lst': d_lst,
        'elev_m': elev, 'low_frac': low, 'flood_frac': flood,
        'dom17': TR[dom(a17)], 'dom25': TR[dom(a25)],
        'areas17': {TR[c]: round(v, 2) for c, v in a17.items() if v > 0.005},
        'areas25': {TR[c]: round(v, 2) for c, v in a25.items() if v > 0.005},
    }
    # Taşkın risk skoru (0-100): alçak kot %35, geçmiş taşkın izi %35, geçirimsiz yüzey %30
    cell['flood_risk'] = 100 * (0.35 * low + 0.35 * min(flood * 2, 1) + 0.30 * cell['built25_pct'] / 100)
    cell['risk_level'] = 'Yüksek' if cell['flood_risk'] >= 45 else 'Orta' if cell['flood_risk'] >= 25 else 'Düşük'
    cells.append(cell)
    x0, y0 = ix * 1000, iy * 1000
    ring = [utm_to_ll(x, y) for x, y in [(x0, y0), (x0 + 1000, y0), (x0 + 1000, y0 + 1000), (x0, y0 + 1000), (x0, y0)]]
    props = {k: (round(v, 2) if isinstance(v, float) else v) for k, v in cell.items()}
    props['center'] = utm_to_ll(x0 + 500, y0 + 500)
    features.append({'type': 'Feature', 'properties': props,
                     'geometry': {'type': 'Polygon', 'coordinates': [ring]}})

json.dump({'type': 'FeatureCollection', 'features': features},
          open(f'{OUT}/grid.geojson', 'w'), ensure_ascii=False)

# --- İlçe özeti
def total(key):
    return sum(c[key] for c in cells if c[key] is not None)

cls17 = {TR[c]: 0.0 for c in CLASSES}; cls25 = {TR[c]: 0.0 for c in CLASSES}
for r in rows:
    if r[2] <= 0: continue
    for c, v in class_areas(r[3], r[2]).items(): cls17[TR[c]] += v
    for c, v in class_areas(r[4], r[2]).items(): cls25[TR[c]] += v

lst_cells = [c for c in cells if c['d_lst'] is not None]
w = sum(c['area_ha'] for c in lst_cells)
lst17_mean = sum(c['lst17'] * c['area_ha'] for c in lst_cells) / w
lst25_mean = sum(c['lst25'] * c['area_ha'] for c in lst_cells) / w
built_new = [c for c in cells if c['d_built_ha'] > 0]
built_lst = [c for c in lst_cells if c['d_built_ha'] > 5]

summary = {
    'region': 'Menemen ilçesi (İzmir)', 'years': [2017, 2025], 'cells': len(cells),
    'area_ha': round(total('area_ha')),
    'classes_ha': {k: {'2017': round(cls17[k]), '2025': round(cls25[k]), 'fark': round(cls25[k] - cls17[k])}
                   for k in cls17 if cls17[k] + cls25[k] > 1},
    'built_ha': {'2017': round(cls17['Yapılaşma']), '2025': round(cls25['Yapılaşma'])},
    'built_change_pct': round(100 * (cls25['Yapılaşma'] - cls17['Yapılaşma']) / cls17['Yapılaşma'], 1),
    'green_loss_ha': round(-total('d_green_ha')),
    'wetland_change_ha': round(total('d_wetland_ha')),
    'co2_stock_t': {'2017': round(total('co2_17_t')), '2025': round(total('co2_25_t'))},
    'co2_change_t': round(total('d_co2_t')),
    'runoff_m3_50mm': {'2017': round(total('runoff17_m3')), '2025': round(total('runoff25_m3'))},
    'runoff_change_pct': round(100 * total('d_runoff_m3') / total('runoff17_m3'), 1),
    'lst_summer_mean_c': {'2017': round(lst17_mean, 1), '2025': round(lst25_mean, 1)},
    'lst_change_newly_built_cells_c': round(sum(c['d_lst'] for c in built_lst) / len(built_lst), 2) if built_lst else None,
    'lst_change_all_cells_c': round(lst25_mean - lst17_mean, 2),
    # Yeni yapılaşmanın getirdiği ek yüzey akışı: yapılaşan alan, önceki örtü yerine geçirimsiz yüzey
    'extra_runoff_new_built_m3_50mm': round(sum(max(c['d_built_ha'], 0) * 10000 * (runoff_mm(CN['built']) - runoff_mm(CN['crops'])) / 1000 for c in cells)),
    'runoff_mm_50mm': {'Yapılaşma': round(runoff_mm(CN['built']), 1), 'Tarım': round(runoff_mm(CN['crops']), 1), 'Ağaç': round(runoff_mm(CN['trees']), 1)},
    # Kentsel ısı adası: 2025'te yoğun yapılaşmış hücreler vs yeşil ağırlıklı hücreler
    'lst25_built_cells_c': round(sum(c['lst25'] for c in lst_cells if c['built25_pct'] > 50) / max(1, sum(1 for c in lst_cells if c['built25_pct'] > 50)), 1),
    'lst25_green_cells_c': round(sum(c['lst25'] for c in lst_cells if c['dom25'] in ('Ağaç',)) / max(1, sum(1 for c in lst_cells if c['dom25'] in ('Ağaç',))), 1),
    'high_risk_cells': sum(1 for c in cells if c['risk_level'] == 'Yüksek'),
    'built_in_high_risk_pct': round(100 * sum(c['built25_pct'] * c['area_ha'] for c in cells if c['risk_level'] == 'Yüksek')
                                    / 100 / max(1, sum(c['area_ha'] for c in cells if c['risk_level'] == 'Yüksek')), 1),
    'new_built_in_high_risk_ha': round(sum(c['d_built_ha'] for c in cells if c['risk_level'] == 'Yüksek' and c['d_built_ha'] > 0)),
    'top_built_cells': [c['id'] for c in sorted(cells, key=lambda c: -c['d_built_ha'])[:10]],
    'method': {
        'land_cover': 'Google Dynamic World V1, yıllık baskın sınıf (mode), 10 m',
        'lst': 'Landsat 8/9 C2 L2 ST_B10, Haziran–Ağustos bulutsuz ortalama (°C)',
        'flood': 'Global Flood Database (MODIS 2000–2018) taşkın izi + SRTM kot < 5 m',
        'carbon': 'Sınıf başına temsili karbon stoğu (t C/ha): ' + ', '.join(f'{TR[c]} {v}' for c, v in CARBON.items() if c != 'snow_and_ice') + '; CO2e = C × 44/12',
        'runoff': f'SCS Eğri Numarası, toprak grubu C, {P_MM:.0f} mm tasarım yağışı',
        'risk': 'Taşkın riski = 0.35×alçak kot oranı + 0.35×taşkın izi + 0.30×yapılaşma oranı (0–100)',
        'caveat': 'Prototip: katsayılar temsilidir, saha verisiyle kalibre edilmemiştir.'
    }
}
json.dump(summary, open(f'{OUT}/summary.json', 'w'), ensure_ascii=False, indent=1)

bnd = json.load(open(BND))
json.dump({'type': 'Feature', 'properties': {'name': 'Menemen'},
           'geometry': {'type': 'MultiPolygon', 'coordinates': bnd}},
          open(f'{OUT}/boundary.geojson', 'w'), ensure_ascii=False)
print(json.dumps(summary, ensure_ascii=False, indent=1))
