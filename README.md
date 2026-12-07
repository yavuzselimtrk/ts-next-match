# ts-next-match

Trabzonspor fikstür sayfası: sıradaki maçları gösteren statik web sayfası.

**Teknoloji:** HTML, CSS, JavaScript  
**Canlı:** https://yavuzselimtrk.github.io/ts-next-match/


## Otomatik fikstür

- GitHub Actions, TFF'nin Süper Lig sayfasını altı saatte bir kontrol eder ve sonraki sekiz maçın tarih ve saatlerini `data/fixtures.json` dosyasına yazar. Repo ana dalındaki **Actions → Trabzonspor fikstürünü güncelle → Run workflow** ile elle de tetiklenebilir.
- GitHub Pages, JSON'u doğrudan ana daldan okur; veri değiştikçe siteyi yeniden dağıtmak gerekmez. Uzak dosya erişilemezse son eldeki kayıt kullanılır ve sayfada ne zaman kontrol edildiği gösterilir.
- Başlama saati belli değilse varsayılan saat gösterilmez. Maç saati ve geri sayım Türkiye saatine göredir. Kupa ve Avrupa maçları bu beslemeye dahil değildir.
- Yerelde `python3 scripts/update_fixtures.py` ile veriyi yenileyin, ardından `python3 -m http.server 8000` ile sayfayı açın.
