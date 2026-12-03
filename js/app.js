/* NoticeMap — prototip arayüz. Veriler data/ klasöründeki önceden hesaplanmış dosyalardan okunur. */
const C = { ink: '#1f2a1f', green: '#2f5d3a', green2: '#4f8a4b', brown: '#6b4a2b', yellow: '#e2b33c', red: '#b8432f', muted: '#6d7166' };
const fmt = (n, d = 0) => (n === null || n === undefined || isNaN(n)) ? '–' :
  Number(n).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const sign = (n, d = 0) => (n > 0 ? '+' : '') + fmt(n, d);

let GRID, SUMMARY, PLACES, REPORT, COMPARE;
let expertMap, citizenMap, gridLayer, citizenGrid, cellChart, highlight, citizenMarker;

// ---------- Renk skalaları
const LAYERS = {
  d_built_ha:  { label: 'Yapılaşma değişimi (ha)', stops: [[-5, '#4f8a4b'], [0, '#f3efe4'], [5, '#e2b33c'], [15, '#b8432f'], [35, '#5c1f14']] },
  p2029_pct:   { label: '2029 yapılaşma olasılığı (%)', stops: [[0, '#f3efe4'], [2, '#e8d9a8'], [5, '#e2b33c'], [15, '#b8432f'], [35, '#5c1f14']] },
  built25_pct: { label: 'Yapılaşma oranı 2025 (%)', stops: [[0, '#f3efe4'], [10, '#e8d9a8'], [30, '#c99a52'], [60, '#8a5a2e'], [90, '#3d2614']] },
  flood_risk:  { label: 'Taşkın riski (0–100)', stops: [[0, '#e3eedc'], [20, '#bcd5e6'], [40, '#5d9bc9'], [60, '#1f5f99'], [80, '#0b2f55']] },
  lst25:       { label: 'Yaz yüzey sıcaklığı 2025 (°C)', stops: [[36, '#2f6b4f'], [41, '#9cc27a'], [45, '#f2d36b'], [48, '#e07b39'], [52, '#a3261b']] },
  d_co2_t:     { label: 'Karbon stoğu değişimi (t CO₂e)', stops: [[-4000, '#5c1f14'], [-1500, '#b8432f'], [-300, '#e2b33c'], [0, '#f3efe4'], [1500, '#2f5d3a']] },
  d_green_ha:  { label: 'Yeşil alan değişimi (ha)', stops: [[-30, '#5c1f14'], [-10, '#b8432f'], [-2, '#e2b33c'], [0, '#f3efe4'], [10, '#2f5d3a']] },
};
function hex2rgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function colorFor(layer, v) {
  const s = LAYERS[layer].stops;
  if (v === null || v === undefined || isNaN(v)) return '#cccccc';
  if (v <= s[0][0]) return s[0][1];
  for (let i = 1; i < s.length; i++) {
    if (v <= s[i][0]) {
      const t = (v - s[i - 1][0]) / (s[i][0] - s[i - 1][0]);
      const a = hex2rgb(s[i - 1][1]), b = hex2rgb(s[i][1]);
      return `rgb(${a.map((x, k) => Math.round(x + (b[k] - x) * t)).join(',')})`;
    }
  }
  return s[s.length - 1][1];
}
function renderLegend(layer) {
  const s = LAYERS[layer].stops;
  const grad = s.map((st, i) => `${st[1]} ${(i / (s.length - 1)) * 100}%`).join(',');
  document.getElementById('legend').innerHTML =
    `<span>${LAYERS[layer].label}</span><span>${fmt(s[0][0])}</span>
     <div class="bar" style="background:linear-gradient(90deg,${grad})"></div><span>${fmt(s[s.length - 1][0])}+</span>`;
}

// ---------- Yükleme
async function load() {
  const get = p => fetch(p).then(r => { if (!r.ok) throw new Error(p); return r.json(); });
  [GRID, SUMMARY, PLACES, REPORT, COMPARE] = await Promise.all([
    get('data/grid.geojson'), get('data/summary.json'), get('data/mahalleler.json'),
    get('data/report.json'), get('data/esri_dw_karsilastirma.json')]);
  const BOUNDARY = await get('data/boundary.geojson');
  initTabs();
  renderKPIs();
  initExpertMap(BOUNDARY);
  renderClassChart();
  renderValidChart();
  renderAutoML();
  renderPlaceTable();
  renderReport();
  initCitizen(BOUNDARY);
  initScenario();
  initNotify();
}

function initTabs() {
  document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + btn.dataset.view));
    setTimeout(() => { expertMap.invalidateSize(); citizenMap.invalidateSize(); citizenMap.fitBounds(citizenGrid.getBounds(), { padding: [10, 10] }); }, 80);
  }));
}

// ---------- KPI kartları
function renderKPIs() {
  const s = SUMMARY;
  const wet17 = s.classes_ha['Sulak alan']['2017'], wet25 = s.classes_ha['Sulak alan']['2025'];
  const k = [
    ['Yapılaşma artışı', sign(s.built_ha['2025'] - s.built_ha['2017']) + ' ha', `%${fmt(s.built_change_pct, 1)} · ${fmt(s.built_ha['2017'])} → ${fmt(s.built_ha['2025'])} ha`, 'earth'],
    ['Kaybedilen yeşil alan', fmt(s.green_loss_ha) + ' ha', 'tarım, mera, ağaç, sulak alan (net)', 'warn'],
    ['Sulak alan kaybı', '%' + fmt(100 * (wet17 - wet25) / wet17), `${fmt(wet17)} → ${fmt(wet25)} ha sazlık/bataklık`, 'bad'],
    ['Karbon yutağı kaybı', fmt(-s.co2_change_t / 1000, 1) + ' bin t', 'CO₂e · tahmini stok değişimi', 'bad'],
    ['Ek yağmur suyu akışı', fmt(s.extra_runoff_new_built_m3_50mm / 1000) + ' bin m³', '50 mm yağışta, yeni yapılaşmadan', 'warn'],
    ['Kentsel ısı adası', '+' + fmt(s.lst25_built_cells_c - s.lst25_green_cells_c, 1) + ' °C', `yapılaşmış ${fmt(s.lst25_built_cells_c, 1)} °C · ağaçlık ${fmt(s.lst25_green_cells_c, 1)} °C`, 'warn'],
    ['Yüksek taşkın riski', fmt(s.high_risk_cells) + ' km²', `bu alanda ${fmt(s.new_built_in_high_risk_ha)} ha yeni yapılaşma`, 'bad'],
  ];
  document.getElementById('kpis').innerHTML = k.map(([l, v, sub, cls]) =>
    `<div class="kpi ${cls}"><div class="label">${l}</div><div class="value">${v}</div><div class="sub">${sub}</div></div>`).join('');
}

// ---------- Uzman haritası
function baseMap(id) {
  const m = L.map(id, { zoomControl: true, zoomSnap: 0.25, scrollWheelZoom: false }).setView([38.62, 27.04], 11);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Altlık © Esri', maxZoom: 16 }).addTo(m);
  m.createPane('labels'); m.getPane('labels').style.zIndex = 650; m.getPane('labels').style.pointerEvents = 'none';
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
    pane: 'labels', maxZoom: 16 }).addTo(m);
  return m;
}
function initExpertMap(boundary) {
  expertMap = baseMap('mapExpert');
  const sel = document.getElementById('layerSelect');
  const style = f => ({ weight: 0.4, color: '#ffffff', fillOpacity: 0.78, fillColor: colorFor(sel.value, f.properties[sel.value]) });
  gridLayer = L.geoJSON(GRID, {
    style,
    onEachFeature: (f, l) => {
      l.on('click', () => showCell(f.properties, l));
      l.bindTooltip(() => `${LAYERS[sel.value].label}: <b>${fmt(f.properties[sel.value], 1)}</b>`, { sticky: true });
    }
  }).addTo(expertMap);
  L.geoJSON(boundary, { style: { color: C.brown, weight: 2.5, fill: false } }).addTo(expertMap);
  PLACES.forEach(p => L.circleMarker([p.lat, p.lon], { radius: 3, color: C.ink, weight: 1, fillColor: '#fff', fillOpacity: 1 })
    .bindTooltip(p.name, { permanent: false }).on('click', () => focusPlace(p)).addTo(expertMap));
  setTimeout(() => { expertMap.invalidateSize(); expertMap.fitBounds(gridLayer.getBounds(), { padding: [10, 10] }); }, 200);
  sel.addEventListener('change', () => { gridLayer.setStyle(style); renderLegend(sel.value); });
  renderLegend(sel.value);
}

function nearestPlace(lon, lat) {
  let best = null, bd = 1e9;
  PLACES.forEach(p => { const d = Math.hypot((p.lon - lon) * 87, (p.lat - lat) * 111); if (d < bd) { bd = d; best = p; } });
  return { place: best, km: bd };
}

function showCell(p, layer) {
  if (highlight) gridLayer.resetStyle(highlight);
  highlight = layer;
  layer.setStyle({ weight: 3, color: C.ink });
  const np = nearestPlace(p.center[0], p.center[1]);
  document.getElementById('cellDetail').innerHTML = `
    <p style="margin:0 0 8px"><b>Hücre ${p.id}</b> · en yakın yerleşim: <b>${np.place.name}</b> (${fmt(np.km, 1)} km)
      · <span class="badge ${p.risk_level}">${p.risk_level} taşkın riski</span></p>
    <div class="detail-grid">
      <div><b>%${fmt(p.built17_pct, 0)} → %${fmt(p.built25_pct, 0)}</b><span>yapılaşma oranı</span></div>
      <div><b>${sign(p.d_built_ha, 1)} ha</b><span>yeni yapılaşma</span></div>
      <div><b>${sign(p.d_green_ha, 1)} ha</b><span>yeşil alan değişimi</span></div>
      <div><b>${sign(p.d_co2_t)} t</b><span>CO₂e stok değişimi</span></div>
      <div><b>${fmt(p.lst25, 1)} °C</b><span>yaz yüzey sıcaklığı 2025</span></div>
      <div><b>${sign(p.d_runoff_m3)} m³</b><span>akış değişimi (50 mm)</span></div>
      <div><b>%${fmt(p.p2029_pct, 1)}</b><span>2029 yapılaşma olasılığı (AutoML)</span></div>
      <div><b>${p.exp_new_ha === null || p.exp_new_ha === undefined ? '–' : '+' + fmt(p.exp_new_ha, 1)} ha</b><span>beklenen yeni yapılaşma 2025→2029</span></div>
    </div>`;
  const labels = [...new Set([...Object.keys(p.areas17), ...Object.keys(p.areas25)])];
  if (cellChart) cellChart.destroy();
  cellChart = new Chart(document.getElementById('cellChart'), {
    type: 'bar',
    data: { labels, datasets: [
      { label: '2017', data: labels.map(l => p.areas17[l] || 0), backgroundColor: '#c9b48f' },
      { label: '2025', data: labels.map(l => p.areas25[l] || 0), backgroundColor: C.green2 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { y: { title: { display: true, text: 'ha' } } } }
  });
}

function focusPlace(p) {
  expertMap.setView([p.lat, p.lon], 13);
  let best = null, bd = 1e9;
  gridLayer.eachLayer(l => { const c = l.feature.properties.center;
    const d = Math.hypot((c[0] - p.lon) * 87, (c[1] - p.lat) * 111); if (d < bd) { bd = d; best = l; } });
  if (best) showCell(best.feature.properties, best);
}

// ---------- Grafikler
function renderClassChart() {
  const cls = SUMMARY.classes_ha;
  const labels = Object.keys(cls).filter(k => cls[k]['2017'] + cls[k]['2025'] > 50);
  new Chart(document.getElementById('classChart'), {
    type: 'bar',
    data: { labels, datasets: [
      { label: '2017', data: labels.map(l => cls[l]['2017']), backgroundColor: '#c9b48f' },
      { label: '2025', data: labels.map(l => cls[l]['2025']), backgroundColor: C.green2 }] },
    options: { plugins: { legend: { position: 'bottom' },
      tooltip: { callbacks: { afterLabel: c => c.datasetIndex === 1 ? `fark: ${sign(cls[c.label].fark)} ha` : '' } } },
      scales: { y: { title: { display: true, text: 'hektar' } } } }
  });
}
function renderValidChart() {
  const rows = COMPARE.karsilastirma.filter(r => r.esri_fark_ha !== null && r.sinif !== 'Çayır');
  new Chart(document.getElementById('validChart'), {
    type: 'bar',
    data: { labels: rows.map(r => r.sinif), datasets: [
      { label: 'Google Dynamic World', data: rows.map(r => r.dw_fark_ha), backgroundColor: C.green2 },
      { label: 'Esri Land Cover', data: rows.map(r => r.esri_fark_ha), backgroundColor: C.yellow }] },
    options: { indexAxis: 'y', plugins: { legend: { position: 'bottom' } },
      scales: { x: { title: { display: true, text: '2017→2025 değişim (ha)' } } } }
  });
}

// ---------- AutoML (2029 tahmini) model kartı
const FEAT_TR = { p_built: 'Yapı olasılığı (noktanın kendisi)', built_150m: 'Çevrede yapılaşma (150 m)', built_500m: 'Çevrede yapılaşma (500 m)',
  built_1500m: 'Çevrede yapılaşma (1,5 km)', p_crops: 'Tarım olasılığı', dist_built: 'En yakın yapıya uzaklık', dist_menemen: 'Menemen merkezine uzaklık',
  dist_izmir: 'İzmir merkezine uzaklık', p_water: 'Su olasılığı', dist_water: 'Suya uzaklık', ndvi: 'Bitki örtüsü (NDVI)', lst: 'Yüzey sıcaklığı' };
function renderAutoML() {
  const a = SUMMARY.automl;
  const el = document.getElementById('automlCard');
  if (!a) { document.getElementById('automlSection').style.display = 'none'; return; }
  const best = Math.max(...a.models.map(m => m['PR-AUC']));
  const rows = a.models.map(m => `<tr class="${m['PR-AUC'] === best ? 'best' : ''} ${m.model.startsWith('Hibrit') ? 'hyb' : ''}"><td>${m.model}</td><td>${fmt(m['ROC-AUC'], 3)}</td><td>${fmt(m['PR-AUC'], 3)}</td><td>${fmt(m['en iyi F1'], 3)}</td></tr>`).join('');
  el.classList.remove('muted');
  el.innerHTML = `
    <div class="detail-grid">
      <div><b>~${fmt(a.exp_new_built_ha_2029)} ha</b><span>beklenen brüt yeni yapılaşma 2025→2029</span></div>
      <div><b>${fmt(a.points_used)}</b><span>tahmin noktası (bugün yapılaşmamış)</span></div>
    </div>
    <table class="mini"><thead><tr><th>Model</th><th>ROC-AUC</th><th>PR-AUC</th><th>F1</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="hyb-note"><b>Hibrit birleştirme:</b> Lojistik regresyon, AutoGluon ve FLAML'ın tahminleri birleştirildiğinde tek modellerin hepsinden daha iyi sonuç alındı.
    Birleştirme ağırlıkları ve <i>stacking</i> modeli, eğitim verisinden ayrılan %20'lik doğrulama kümesinde öğrenildi; test dönemine dokunulmadı.</div>
    <p class="note">Eğitim: ${a.train} · Test: ${a.test} (modeller bu yılları görmedi) · Tahmin: ${a.predict}. Noktaların yalnızca ~%2'si 4 yılda yapılaştığı için asıl ölçü PR-AUC'dir (rastgele tahmin ≈ 0,02).
    Haritadaki “2029 yapılaşma olasılığı” katmanı AutoGluon modeliyle üretilmiştir.</p>`;
  const f = a.top_features;
  new Chart(document.getElementById('featChart'), {
    type: 'bar',
    data: { labels: f.map(x => FEAT_TR[x[0]] || x[0]), datasets: [{ label: 'Önem (PR-AUC düşüşü)', data: f.map(x => x[1]), backgroundColor: C.brown }] },
    options: { indexAxis: 'y', plugins: { legend: { display: false } } }
  });
}

// ---------- Yerleşim tablosu
const COLS = [
  ['name', 'Yerleşim', v => v], ['d_built_ha', 'Yeni yapılaşma (ha)', v => sign(v, 1)],
  ['built25_pct', 'Yapılaşma 2025', v => '%' + fmt(v)], ['d_green_ha', 'Yeşil değişim (ha)', v => sign(v, 1)],
  ['d_co2_t', 'CO₂e (t)', v => sign(v)], ['lst25', 'Yaz LST (°C)', v => fmt(v, 1)],
  ['flood_risk', 'Taşkın riski', (v, r) => `<span class="badge ${r.risk_level}">${r.risk_level}</span> ${fmt(v)}`]];
let sortKey = 'd_built_ha', sortDir = -1;
function renderPlaceTable() {
  const rows = [...PLACES].sort((a, b) => (a[sortKey] > b[sortKey] ? 1 : -1) * sortDir);
  const t = document.getElementById('placeTable');
  t.innerHTML = `<thead><tr>${COLS.map(c => `<th data-k="${c[0]}">${c[1]}${c[0] === sortKey ? (sortDir < 0 ? ' ▼' : ' ▲') : ''}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr data-n="${r.name}">${COLS.map(c => `<td>${c[2](r[c[0]], r)}</td>`).join('')}</tr>`).join('')}</tbody>`;
  t.querySelectorAll('th').forEach(th => th.onclick = () => {
    sortDir = th.dataset.k === sortKey ? -sortDir : -1; sortKey = th.dataset.k; renderPlaceTable(); });
  t.querySelectorAll('tbody tr').forEach(tr => tr.onclick = () => {
    focusPlace(PLACES.find(x => x.name === tr.dataset.n));
    document.getElementById('mapExpert').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}

// ---------- Rapor
function renderReport() {
  const r = REPORT;
  document.getElementById('reportBody').innerHTML =
    `<h3 style="margin-top:0;color:var(--ink);font-size:18px">${r.title}</h3><p class="subtitle">${r.subtitle}</p>
     <p class="gen">${r.generated_by}</p>` +
    r.sections.map(s => `<h3>${s.heading}</h3>${s.body ? `<p>${s.body}</p>` : ''}${s.items ? `<ul>${s.items.map(i => `<li>${i}</li>`).join('')}</ul>` : ''}`).join('');
  document.getElementById('methodList').innerHTML = Object.values(SUMMARY.method).map(m => `<li>${m}</li>`).join('');
}

// ---------- Vatandaş ekranı
function initCitizen(boundary) {
  citizenMap = baseMap('mapCitizen');
  citizenGrid = L.geoJSON(GRID, {
    style: f => ({ weight: 0.3, color: '#fff', fillOpacity: 0.55, fillColor: colorFor('flood_risk', f.properties.flood_risk) }),
    onEachFeature: (f, l) => l.on('click', e => citizenFromCell(f.properties, e.latlng))
  }).addTo(citizenMap);
  L.geoJSON(boundary, { style: { color: C.brown, weight: 2.5, fill: false } }).addTo(citizenMap);
  setTimeout(() => { citizenMap.invalidateSize(); citizenMap.fitBounds(citizenGrid.getBounds(), { padding: [10, 10] }); }, 200);
  const sel = document.getElementById('placeSelect');
  PLACES.forEach(p => sel.insertAdjacentHTML('beforeend', `<option value="${p.name}">${p.name}</option>`));
  sel.addEventListener('change', () => {
    const p = PLACES.find(x => x.name === sel.value); if (!p) return;
    citizenMap.setView([p.lat, p.lon], 13);
    setCitizenMarker([p.lat, p.lon]);
    renderCitizenCard(p.name, p, `Seçilen yerleşim ve çevresindeki ~3 km'lik alan (${p.cells.length} hücre)`);
  });
}
function setCitizenMarker(ll) {
  if (citizenMarker) citizenMarker.remove();
  citizenMarker = L.marker(ll).addTo(citizenMap);
}
function citizenFromCell(p, latlng) {
  setCitizenMarker(latlng);
  const np = nearestPlace(latlng.lng, latlng.lat);
  document.getElementById('placeSelect').value = '';
  renderCitizenCard(`${np.place.name} yakını`, p, `Tıkladığınız 1 km²'lik alan · en yakın yerleşim ${np.place.name} (${fmt(np.km, 1)} km)`);
}

function renderCitizenCard(title, d, scope) {
  const S = SUMMARY;
  const riskText = {
    'Yüksek': 'Bu bölge alçak kotta ve geçmişte uydu tarafından taşkın izi kaydedilmiş. Yoğun yağışlarda su baskını ihtimali ilçe ortalamasının üzerinde.',
    'Orta': 'Bölgede taşkına açık alçak alanlar veya geçmiş taşkın izleri bulunuyor. Yoğun yağışlarda dikkatli olunmalı.',
    'Düşük': 'Uydu verilerine göre bölgede belirgin bir taşkın izi veya alçak kot yok.'
  }[d.risk_level];
  const heatDiff = d.lst25 - S.lst25_green_cells_c;
  const facts = [
    ['b', '▲', d.d_built_ha > 0.5 ? `<b>${sign(d.d_built_ha, 1)} hektar</b> yeni yapılaşma (2017→2025). Yapılaşma oranı <b>%${fmt(d.built17_pct)} → %${fmt(d.built25_pct)}</b>.` : `2017'den bu yana belirgin yeni yapılaşma yok. Yapılaşma oranı <b>%${fmt(d.built25_pct)}</b>.`],
    [d.d_green_ha < 0 ? 'r' : 'g', '♣', d.d_green_ha < 0
      ? `<b>${fmt(-d.d_green_ha, 1)} hektar</b> yeşil alan (tarım, mera, ağaç, sulak alan) kaybedildi.`
      : `Yeşil alan korunmuş görünüyor (${sign(d.d_green_ha, 1)} ha).`],
    ['y', '☀', `2025 yazında ortalama yüzey sıcaklığı <b>${fmt(d.lst25, 1)} °C</b>` +
      (heatDiff > 1 ? ` — ilçedeki ağaçlık alanlardan <b>${fmt(heatDiff, 1)} °C</b> daha sıcak.` : ' — ilçedeki ağaçlık alanlara yakın.')],
    ['g', 'C', d.d_co2_t < 0 ? `Arazi değişimi nedeniyle tahmini <b>${fmt(-d.d_co2_t)} ton CO₂e</b> karbon tutma kapasitesi kaybı.`
      : `Karbon tutma kapasitesinde kayıp tespit edilmedi (${sign(d.d_co2_t)} t CO₂e).`],
  ];
  if (d.p2029_pct !== null && d.p2029_pct !== undefined) {
    const lvl = d.p2029_pct >= 10 ? 'r' : d.p2029_pct >= 4 ? 'y' : 'g';
    facts.push([lvl, '⌛', `Yapay zekâ tahmini: bugün yapılaşmamış arazinin <b>%${fmt(d.p2029_pct, 1)}</b>'inin 2029'a kadar yapılaşması bekleniyor` +
      (d.exp_new_ha > 0.5 ? ` (yaklaşık <b>${fmt(d.exp_new_ha, 1)} hektar</b>).` : '.') +
      (lvl === 'r' ? ' Bu, ilçe ortalamasının belirgin şekilde üzerinde.' : '')]);
  }
  const tips = d.risk_level === 'Yüksek'
    ? ['Bodrum ve zemin katta değerli eşya bulundurmayın; su tahliyesini kontrol edin.', 'Belediyenin taşkın uyarılarını takip edin, konut alırken/kiralarken taşkın geçmişini sorun.', 'Bahçe ve avlularda geçirimli zemin tercih edin.']
    : d.built25_pct > 40
      ? ['Sıcak günlerde gölgeli yürüyüş rotalarını ve serin saatleri tercih edin.', 'Sokak ağaçlandırması ve yeşil alan taleplerinizi belediyeye iletin.', 'Çatı/balkonda bitki ve açık renkli yüzeyler ısıyı azaltır.']
      : ['Bölgenizdeki tarım ve yeşil alanların korunması karbon tutumu için önemli.', 'Yeni imar ve yapılaşma planlarını belediyenin açık meclis duyurularından takip edin.', 'Yağmur suyunu toplayıp bahçe sulamasında kullanabilirsiniz.'];
  document.getElementById('citizenCard').innerHTML = `
    <div class="cc-title">${title}</div><div class="muted" style="font-size:13px">${scope}</div>
    <div class="cc-risk ${d.risk_level}"><div><div class="muted" style="font-size:12px">Taşkın riski</div>
      <div class="big">${d.risk_level}</div></div><div style="font-size:13.5px">${riskText}</div></div>
    <ul class="cc-facts">${facts.map(f => `<li><span class="ico ${f[0]}">${f[1]}</span><span>${f[2]}</span></li>`).join('')}</ul>
    <div class="cc-tips"><h4>Ne yapabilirsin?</h4><ul>${tips.map(t => `<li>${t}</li>`).join('')}</ul></div>
    <button class="btn notify" id="notifyOpen">📣 Belediyeye bildir</button>
    <p class="note">Bu bilgiler uydu verileriyle otomatik hesaplanmıştır ve tahminidir. Resmi taşkın haritası değildir.</p>`;
  CURRENT_PLACE = title;
  document.getElementById('notifyOpen').onclick = openNotify;
}

load().catch(err => {
  document.body.insertAdjacentHTML('afterbegin',
    `<div style="background:#b8432f;color:#fff;padding:12px 20px">Veri yüklenemedi: ${err.message}. Uygulamayı <b>baslat.command</b> ile (yerel sunucu üzerinden) açın.</div>`);
  console.error(err);
});


// ---------- Restorasyon senaryosu
function initScenario() {
  const S = SUMMARY;
  const wetLost = S.classes_ha['Sulak alan']['2017'] - S.classes_ha['Sulak alan']['2025'];
  const builtNew = S.built_ha['2025'] - S.built_ha['2017'];
  document.getElementById('wetLostHa').textContent = fmt(wetLost);
  document.getElementById('builtNewHa').textContent = fmt(builtNew);
  const k = 44 / 12;
  const upd = () => {
    const w = +wetSlider.value / 100, p = +permSlider.value / 100, tr = +treeSlider.value / 100;
    wetVal.textContent = wetSlider.value; permVal.textContent = permSlider.value; treeVal.textContent = treeSlider.value;
    const wetHa = wetLost * w;
    const co2 = wetHa * (250 - 15) * k + S.built_ha['2025'] * tr * 40 * k;
    const runoff = builtNew * p * 10000 * (34.7 - 16.0) / 1000 + S.built_ha['2025'] * tr * 10000 * (34.7 - 16.0) / 1000;
    const heat = tr * (S.lst25_built_cells_c - S.lst25_green_cells_c);
    document.getElementById('scenOut').innerHTML = `
      <div><b>${fmt(co2 / 1000, 1)} bin t</b><span>ek CO₂e karbon stoğu (uzun vadede)<br>≈ ${fmt(co2 / 4.6)} otomobilin 1 yıllık emisyonu</span></div>
      <div><b>${fmt(runoff / 1000)} bin m³</b><span>50 mm yağışta daha az yüzey akışı</span></div>
      <div><b>−${fmt(heat, 1)} °C</b><span>yapılaşmış alanlarda tahmini yaz yüzey sıcaklığı düşüşü</span></div>`;
  };
  [wetSlider, permSlider, treeSlider].forEach(s => s.addEventListener('input', upd));
  upd();
}

// ---------- Vatandaş bildirimleri (prototip: localStorage)
let CURRENT_PLACE = '';
function loadReports() { try { return JSON.parse(localStorage.getItem('noticemap_reports') || '[]'); } catch (e) { return []; } }
function saveReports(r) { try { localStorage.setItem('noticemap_reports', JSON.stringify(r)); } catch (e) {} }
let REPORTS_MEM = null;
function getReports() { if (REPORTS_MEM === null) REPORTS_MEM = loadReports(); return REPORTS_MEM; }
function renderReports() {
  const r = getReports();
  document.getElementById('repCount').textContent = `${r.length} bildirim`;
  document.getElementById('reportsList').innerHTML = r.length ? r.slice().reverse().map(x =>
    `<div class="rep-item"><b>${x.type}</b> · ${x.place}<div>${x.text || '<i class="muted">açıklama yok</i>'}</div><div class="meta">${x.time}</div></div>`).join('')
    : 'Henüz bildirim yok. Vatandaş ekranındaki “Belediyeye bildir” butonuyla gönderilen bildirimler burada görünür.';
}
function openNotify() {
  document.getElementById('notifyPlace').textContent = 'Konum: ' + CURRENT_PLACE;
  document.getElementById('notifyText').value = '';
  document.getElementById('notifyModal').classList.add('open');
}
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2600); }
function initNotify() {
  const m = document.getElementById('notifyModal');
  document.getElementById('notifyCancel').onclick = () => m.classList.remove('open');
  m.addEventListener('click', e => { if (e.target === m) m.classList.remove('open'); });
  document.getElementById('notifySend').onclick = () => {
    const r = getReports();
    r.push({ place: CURRENT_PLACE, type: notifyType.value, text: notifyText.value.trim(),
             time: new Date().toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }) });
    saveReports(r); renderReports(); m.classList.remove('open');
    toast('Bildiriminiz alındı. Teşekkürler! Belediye uzman paneline iletildi.');
  };
  renderReports();
}
