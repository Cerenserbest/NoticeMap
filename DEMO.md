# NoticeMap — Demo akışı (≈ 3 dakika)

Hazırlık: `baslat.command` ile uygulamayı aç, Uzman Paneli'nde sayfanın en üstünde bekle. İnternet bağlı olsun.

## 1. Problem (20 sn) — Uzman Paneli, KPI kartları
"Menemen'de 2017'den 2025'e yapılaşma %20 arttı: 1.334 hektar. Bunun bedeli: 1.493 hektar yeşil alan,
sazlık ve bataklıkların %69'u ve yaklaşık 98 bin ton CO₂ tutma kapasitesi. Bu değişim bugün kimse tarafından düzenli ölçülmüyor."

## 2. Harita (40 sn)
- Katman menüsünden **Yapılaşma değişimi** → "Kırmızı hücreler 8 yılda en çok betonlaşan 1 km²'lik alanlar."
- **Yaz yüzey sıcaklığı 2025** → "Yapılaşmış alanlar ağaçlık alanlardan yaklaşık 6 °C daha sıcak."
- **Taşkın riski** → Gediz Deltası'na bir hücre tıkla → sağ panelde 2017/2025 arazi grafiği.
- "Tüm veriler Sentinel-2 / Dynamic World, Landsat 8/9 ve Global Flood Database'den, Google Earth Engine'de hesaplandı."

## 3. Güvenilirlik (15 sn) — Doğrulama grafiği
"Sonuçları iki bağımsız uydu veri setiyle kontrol ettik: Google Dynamic World ve Esri. İkisi de aynı yönü gösteriyor."

## 4. Restorasyon senaryosu (30 sn)
Sulak alan kaydırıcısını %50 → %100'e çek: "Belediye kaybedilen sulak alanı geri kazanırsa bu kadar karbon geri gelir,
yağmur suyu akışı bu kadar azalır." → Belediyenin karar destek aracı.

## 5. YİDEP raporu (20 sn)
Rapor bölümüne in: "Sayılardan LLM otomatik rapor yazıyor — ama sayıları model üretmiyor, hepsi hesaplamadan geliyor.
Haftalar süren rapor hazırlığı saatlere iniyor." → Yazdır/PDF butonunu göster.

## 6. Vatandaş (40 sn)
Vatandaş sekmesi → **Süzbeyli** seç: "Yüksek taşkın riski, sade bir dille ve ne yapabileceğiyle."
**Ulus** seç: "+68 hektar yeni yapılaşma, 5 °C daha sıcak." → **Belediyeye bildir** → kısa bir not yaz → Gönder.
Uzman Paneli'ne dön, **Vatandaş bildirimleri** kartında bildirimi göster: "Vatandaş ile belediye aynı veri üzerinde buluşuyor."

## Kapanış (15 sn)
"Prototip 2017 ve 2025'i karşılaştırıyor; pilotta Menemen Belediyesi ile aylık otomatik izleme ve resmi mahalle sınırlarıyla çalışacak."

## Olası jüri soruları
- **Karbon nasıl hesaplandı?** Sınıf başına IPCC Tier-1 temelli temsili karbon stoğu × alan; saha kalibrasyonu pilot aşamasında.
- **Sıcaklık artışı yapılaşmadan mı?** İlçe genelindeki ~3 °C artışın çoğu yıllar arası hava farkı; yapılaşmanın etkisi aynı yıl içindeki ~6 °C yapılaşmış/ağaçlık farkıyla gösteriliyor.
- **Mahalle sınırları?** Prototipte 1 km grid + yaklaşık yerleşim noktaları; pilotta resmi mahalle sınırları.
- **Taşkın riski resmi mi?** Hayır; alçak kot + uydu taşkın izi + yapılaşma oranından türetilmiş gösterge.

## Demo öncesi temizlik
Denemede gönderilen bildirimleri silmek için tarayıcı konsolunda: `localStorage.removeItem('noticemap_reports')` ve sayfayı yenile.
