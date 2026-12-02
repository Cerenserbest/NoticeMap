// Menemen & Gediz Deltası — Dynamic World ile arazi örtüsü değişimi (2017 vs 2025)
// Esri Land Cover Explorer'daki görünümle aynı kutu (merkez 26.98E, 38.62N; ~44 x 16 km)
var aoi = ee.Geometry.Rectangle([26.7265, 38.5466, 27.2335, 38.6934]);
Map.centerObject(aoi, 11);
Map.addLayer(ee.Image().paint(aoi, 0, 2), {palette: ['ff0000']}, 'Çalışma alanı');

var CLASSES = ['water', 'trees', 'grass', 'flooded_vegetation', 'crops',
               'shrub_and_scrub', 'built', 'bare', 'snow_and_ice'];
var PALETTE = ['419bdf', '397d49', '88b053', '7a87c6', 'e49635',
               'dfc35a', 'c4281b', 'a59b8f', 'b39fe1'];

// Bir yılın baskın sınıf (mode) haritası
function yearMap(year) {
  return ee.ImageCollection('GOOGLE/DYNAMICWORLD/V1')
    .filterBounds(aoi)
    .filterDate(year + '-01-01', (year + 1) + '-01-01')
    .select('label')
    .reduce(ee.Reducer.mode())
    .rename('label')
    .clip(aoi);
}

// Sınıf başına alan (hektar)
function areaByClass(img) {
  var areaHa = ee.Image.pixelArea().divide(10000).addBands(img);
  var groups = ee.List(areaHa.reduceRegion({
    reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'cls'}),
    geometry: aoi, scale: 10, maxPixels: 1e10, tileScale: 4
  }).get('groups'));
  return ee.Dictionary.fromLists(
    groups.map(function (g) { return ee.List(CLASSES).get(ee.Number(ee.Dictionary(g).get('cls')).int()); }),
    groups.map(function (g) { return ee.Number(ee.Dictionary(g).get('sum')).round(); })
  );
}

var y1 = 2017, y2 = 2025;
var m1 = yearMap(y1), m2 = yearMap(y2);
var vis = {min: 0, max: 8, palette: PALETTE};
Map.addLayer(m1, vis, 'Dynamic World ' + y1);
Map.addLayer(m2, vis, 'Dynamic World ' + y2);

// Yapılaşmaya dönüşen alanlar (önceden built olmayan -> built)
var newBuilt = m1.neq(6).and(m2.eq(6)).selfMask();
Map.addLayer(newBuilt, {palette: ['ff00ff']}, 'Yeni yapılaşma ' + y1 + '→' + y2);

var a1 = areaByClass(m1), a2 = areaByClass(m2);
print('RESULT_' + y1, a1);
print('RESULT_' + y2, a2);

// Yeni yapılaşma neyin üzerine geldi? (önceki sınıfa göre hektar)
var fromCls = ee.List(ee.Image.pixelArea().divide(10000).addBands(m1).updateMask(newBuilt)
  .reduceRegion({reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'cls'}),
                 geometry: aoi, scale: 10, maxPixels: 1e10, tileScale: 4}).get('groups'));
var fromList = fromCls.map(function (g) {
  g = ee.Dictionary(g);
  return ee.List([ee.List(CLASSES).get(ee.Number(g.get('cls')).int()), ee.Number(g.get('sum')).round()]);
});
print('RESULT_NEWBUILT_FROM', fromList);

// Tek satır JSON çıktı (kopyalamak için)
print(ee.String.encodeJSON(ee.Dictionary({y2017: a1, y2025: a2, newBuiltFrom: fromList})));
