// NoticeMap — Menemen ilçesi, 1 km grid: arazi örtüsü (Dynamic World), yüzey sıcaklığı (Landsat 8/9),
// kot (SRTM) ve geçmiş taşkın (Global Flood Database), 2017 vs 2025
var district = ee.FeatureCollection('FAO/GAUL/2015/level2')
  .filter(ee.Filter.eq('ADM2_NAME', 'Menemen'));
var aoi = district.geometry();
print('DISTRICT_COUNT', district.size(), 'AREA_KM2', aoi.area(100).divide(1e6));
Map.centerObject(aoi, 11);
Map.addLayer(ee.Image().paint(district, 0, 2), {palette: ['ff0000']}, 'Menemen');

var utm = ee.Projection('EPSG:32635').atScale(1000);
var grid = aoi.coveringGrid(utm).map(function (f) {
  var c = f.geometry().centroid(1).transform('EPSG:32635', 1).coordinates();
  return f.setGeometry(f.geometry().intersection(aoi, 1))
          .set('ix', ee.Number(c.get(0)).divide(1000).floor(),
               'iy', ee.Number(c.get(1)).divide(1000).floor());
});
print('CELLS', grid.size());

// --- Dynamic World yıllık baskın sınıf
function dw(year) {
  return ee.ImageCollection('GOOGLE/DYNAMICWORLD/V1').filterBounds(aoi)
    .filterDate(year + '-01-01', (year + 1) + '-01-01').select('label')
    .reduce(ee.Reducer.mode()).rename('dw' + year);
}
var dwImg = dw(2017).addBands(dw(2025));

// --- Landsat yüzey sıcaklığı (Haziran–Ağustos ortalaması, °C)
function lst(year) {
  var cols = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2');
  if (year >= 2022) cols = cols.merge(ee.ImageCollection('LANDSAT/LC09/C02/T1_L2'));
  return cols.filterBounds(aoi).filterDate(year + '-06-01', year + '-09-01')
    .map(function (img) {
      var qa = img.select('QA_PIXEL');
      var mask = qa.bitwiseAnd(1 << 3).eq(0).and(qa.bitwiseAnd(1 << 4).eq(0));
      return img.select('ST_B10').multiply(0.00341802).add(149).subtract(273.15).updateMask(mask);
    }).mean().rename('lst' + year);
}
var elev = ee.Image('USGS/SRTMGL1_003').rename('elev');
var flood = ee.ImageCollection('GLOBAL_FLOOD_DB/MODIS_EVENTS/V1').select('flooded')
  .filterBounds(aoi).max().unmask(0).rename('flood');
var cont = lst(2017).addBands(lst(2025)).addBands(elev)
  .addBands(elev.lt(5).rename('low')).addBands(flood);

Map.addLayer(lst(2025).clip(aoi), {min: 25, max: 50, palette: ['313695', 'ffffbf', 'a50026']}, 'LST 2025', false);

// --- Hücre başına istatistik
var withHist = dwImg.reduceRegions({collection: grid, reducer: ee.Reducer.frequencyHistogram(),
                                    scale: 10, tileScale: 8});
var withAll = cont.reduceRegions({collection: withHist, reducer: ee.Reducer.mean(),
                                  scale: 30, tileScale: 8});

var KEYS = ee.List.sequence(0, 8).map(function (k) { return ee.Number(k).format('%d'); });
function histList(h) {
  h = ee.Dictionary(ee.Algorithms.If(h, h, {}));
  return KEYS.map(function (k) { return ee.Number(h.get(k, 0)).round(); });
}
function r(x, n) { return ee.Number(ee.Algorithms.If(x, x, -999)).multiply(Math.pow(10, n)).round().divide(Math.pow(10, n)); }

var rows = withAll.map(function (f) {
  return ee.Feature(null, {row: ee.List([
    f.get('ix'), f.get('iy'),
    ee.Number(f.geometry().area(1)).divide(1e4).round(),
    histList(f.get('dw2017')), histList(f.get('dw2025')),
    r(f.get('lst2017'), 1), r(f.get('lst2025'), 1),
    r(f.get('elev'), 1), r(f.get('low'), 3), r(f.get('flood'), 3)
  ])});
}).aggregate_array('row');

print('GRID_JSON', ee.String.encodeJSON(rows));
print('BOUNDARY_JSON', ee.String.encodeJSON(aoi.simplify(50).coordinates()));
