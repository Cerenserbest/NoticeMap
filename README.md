# NoticeMap — prototip

Menemen ilçesi (İzmir) için 2017–2025 uydu tabanlı arazi değişimi, karbon, taşkın ve ısı analizi.

## Çalıştırma
- **Mac:** `baslat.command` dosyasına çift tıklayın (ilk seferde "Aç" onayı isteyebilir).
- **Terminal:** bu klasörde `python3 -m http.server 8000` → tarayıcıda http://localhost:8000
- Harita altlığı ve grafik kütüphaneleri internetten yüklenir; demo sırasında internet bağlantısı gerekir.

## Ekranlar
- **Uzman Paneli:** KPI'lar, katman seçilebilir 1 km grid haritası, hücre detayı, arazi örtüsü grafikleri,
  Esri–Dynamic World doğrulaması, yerleşim tablosu, uydu kanıtı, YİDEP raporu (LLM ile yazılmış, sayılar hesaplamadan).
- **Vatandaş:** Mahalle seç veya haritaya tıkla → sade risk kartı ve öneriler.

## Veri hattı (`pipeline/`)
1. `gee_noticemap_grid.js` — Google Earth Engine (proje: greentech-menemen): Dynamic World 2017/2025,
   Landsat 8/9 yüzey sıcaklığı, SRTM kot, Global Flood Database → 1 km grid istatistikleri.
2. `process_grid.py` — karbon stoğu (temsili IPCC Tier-1 katsayıları), SCS eğri numarası ile yüzey akışı,
   taşkın risk skoru → `data/grid.geojson`, `data/summary.json`.
3. `gee_menemen_dynamicworld.js` — Gediz Deltası pilot alanı için Dynamic World doğrulaması (Esri ile karşılaştırma).

Sınırlılıklar: katsayılar temsilidir; yerleşim konumları yaklaşıktır; resmi taşkın haritası değildir.

## AutoML ile 2029 tahmini (`automl/`)
Soru: bugün yapılaşmamış bir nokta önümüzdeki 4 yılda yapılaşacak mı?
- `gee_automl_dataset.js` — Earth Engine'de Menemen'den 40.000 rastgele nokta; arazi sınıfı olasılıkları, çevre yapılaşma oranı,
  uzaklıklar, kot/eğim, taşkın izi, yüzey sıcaklığı, NDVI.
- `noticemap_automl.ipynb` — Google Colab not defteri. Zamansal doğrulama: eğitim 2017→2021, test 2021→2025, tahmin 2025→2029.
  AutoML araçları: **AutoGluon** ve **FLAML**; taban çizgisi: lojistik regresyon; ayrıca üç modelin hibrit birleştirmesi.
- `sonuclar/` — model karşılaştırması, özellik önemi, `tahmin_2029.csv` ve grafikler.
- `pipeline/add_prediction.py` — tahmini 1 km grid'e ve mahallelere aktarır (harita katmanı "2029 yapılaşma olasılığı").

| Model | ROC-AUC | PR-AUC |
|---|---|---|
| Lojistik regresyon (taban) | 0,921 | 0,281 |
| Random Forest | 0,917 | 0,271 |
| XGBoost | 0,922 | 0,241 |
| KNN | 0,886 | 0,256 |
| MLP | 0,926 | 0,265 |
| AutoGluon | 0,924 | 0,275 |
| FLAML | 0,911 | 0,234 |
| Hibrit: üç modelin ortalaması | 0,927 | 0,287 |
| Hibrit: LR + AutoGluon | 0,927 | 0,295 |
| Hibrit: stacking | 0,928 | 0,291 |
| Hibrit: MLP + AutoGluon | 0,929 | 0,282 |

Tüm sonuçlar: `automl/sonuclar/model_karsilastirma_genis.csv`. Makale şekilleri: `automl/makale_sekilleri/`.

Tek başına AutoML, basit taban modeli belirgin şekilde geçemedi: yapılaşmayı en çok belirleyen bilgi noktanın çevresinde zaten yapı olup olmaması.
Modellerin hibrit birleştirilmesi (sıralama ortalaması ve stacking) ise tek modellerin hepsinden daha iyi sonuç verdi. Stacking ağırlıkları eğitim verisinden
ayrılan %20'lik doğrulama kümesinde öğrenildi; test dönemi (2021→2025) hiçbir seçimde kullanılmadı.

## Ekip — ListCrafty
Ceren Serbest · Yaren Ay · Bersu Güneş
