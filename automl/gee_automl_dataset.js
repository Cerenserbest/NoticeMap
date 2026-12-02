// NoticeMap — AutoML veri seti: kentsel yayılma (yapılaşma) tahmini, Menemen
// Her nokta için T0 yılındaki özellikler + T1 yılında yapılaşmış mı (etiket).
// Dönemler: 2017→2021 (eğitim), 2021→2025 (test), 2025→2029 (tahmin; etiket yok)
var district = ee.FeatureCollection('FAO/GAUL/2015/level2').filter(ee.Filter.eq('ADM2_NAME', 'Menemen'));
var aoi = district.geometry();
var utm30 = ee.Projection('EPSG:32635').atScale(30);
Map.centerObject(aoi, 11);

var N_POINTS = 40000;
var pts = ee.FeatureCollection.randomPoints({region: aoi, points: N_POINTS, seed: 42, maxError: 10})
  .map(function (f) {
    var c = f.geometry().coordinates();
    return f.set({lon: c.get(0), lat: c.get(1)});
  });

// --- Yıldan bağımsız (statik) özellikler
var dem = ee.Image('USGS/SRTMGL1_003');
var slope = ee.Terrain.slope(dem);
var water = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('occurrence').gt(50).unmask(0);
var distWater = water.reproject(utm30).fastDistanceTransform(512, 'pixels', 'squared_euclidean').sqrt().multiply(30);
var flood = ee.ImageCollection('GLOBAL_FLOOD_DB/MODIS_EVENTS/V1').select('flooded').filterBounds(aoi).max().unmask(0);
var menemen = ee.FeatureCollection([ee.Feature(ee.Geometry.Point([27.0698, 38.6088]))]);
var izmir = ee.FeatureCollection([ee.Feature(ee.Geometry.Point([27.1287, 38.4622]))]); // Bayraklı/Karşıyaka çekirdeği
var distMenemen = menemen.distance(60000);
var distIzmir = izmir.distance(80000);
var staticImg = dem.rename('elev').addBands(slope.rename('slope'))
  .addBands(distWater.rename('dist_water')).addBands(flood.rename('flood'))
  .addBands(distMenemen.rename('dist_menemen')).addBands(distIzmir.rename('dist_izmir'));

// --- Yıla bağlı özellikler
function dwYear(y) {
  return ee.ImageCollection('GOOGLE/DYNAMICWORLD/V1').filterBounds(aoi)
    .filterDate(y + '-01-01', (y + 1) + '-01-01');
}
function dwLabel(y) { return dwYear(y).select('label').reduce(ee.Reducer.mode()).rename('lc'); }
function lst(y) {
  var c = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2');
  if (y >= 2022) c = c.merge(ee.ImageCollection('LANDSAT/LC09/C02/T1_L2'));
  return c.filterBounds(aoi).filterDate(y + '-06-01', y + '-09-01').map(function (img) {
    var qa = img.select('QA_PIXEL');
    var m = qa.bitwiseAnd(1 << 3).eq(0).and(qa.bitwiseAnd(1 << 4).eq(0));
    return img.select('ST_B10').multiply(0.00341802).add(149).subtract(273.15).updateMask(m);
  }).mean().rename('lst');
}
function ndvi(y) {
  return ee.ImageCollection('COPERNICUS/S2_HARMONIZED').filterBounds(aoi)
    .filterDate(y + '-05-01', y + '-09-01').filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 20))
    .map(function (i) { return i.normalizedDifference(['B8', 'B4']); }).median().rename('ndvi');
}
function features(y0) {
  var lc = dwLabel(y0);
  var built = lc.eq(6).rename('built0');
  var built30 = built.reproject(utm30);
  var probs = dwYear(y0).select(['built', 'trees', 'crops', 'water', 'flooded_vegetation']).mean()
    .rename(['p_built', 'p_trees', 'p_crops', 'p_water', 'p_wetland']);
  var nb = function (r, name) {
    return built30.reduceNeighborhood({reducer: ee.Reducer.mean(), kernel: ee.Kernel.circle(r, 'meters')})
      .rename(name);
  };
  var distBuilt = built30.fastDistanceTransform(256, 'pixels', 'squared_euclidean').sqrt().multiply(30).rename('dist_built');
  return lc.addBands(built).addBands(probs)
    .addBands(nb(150, 'built_150m')).addBands(nb(500, 'built_500m')).addBands(nb(1500, 'built_1500m'))
    .addBands(distBuilt).addBands(lst(y0)).addBands(ndvi(y0)).addBands(staticImg);
}

function period(y0, y1) {
  var img = features(y0);
  if (y1) img = img.addBands(dwLabel(y1).eq(6).rename('built1'));
  img = img.unmask(-999); // maskeli pikseller (bulut vb.) satırı düşürmesin
  return img.sampleRegions({collection: pts, scale: 10, tileScale: 8, geometries: false})
    .map(function (f) { return f.set({y0: y0, y1: y1 || -1}); });
}

var COLS = ['lon', 'lat', 'y0', 'y1', 'lc', 'built0', 'p_built', 'p_trees', 'p_crops', 'p_water', 'p_wetland',
  'built_150m', 'built_500m', 'built_1500m', 'dist_built', 'lst', 'ndvi',
  'elev', 'slope', 'dist_water', 'flood', 'dist_menemen', 'dist_izmir'];

var sets = {
  'noticemap_train_2017_2021': period(2017, 2021),
  'noticemap_test_2021_2025': period(2021, 2025),
  'noticemap_predict_2025': period(2025, null)
};
Object.keys(sets).forEach(function (name) {
  var fc = sets[name];
  var cols = name.indexOf('predict') >= 0 ? COLS : COLS.concat(['built1']);
  fc.getDownloadURL('CSV', cols, name, function (url, err) {
    print('URL_' + name, url || err);
  });
});
print('POINTS', pts.size());
Map.addLayer(pts.limit(2000), {color: 'ff00ff'}, 'örnek noktalar');
