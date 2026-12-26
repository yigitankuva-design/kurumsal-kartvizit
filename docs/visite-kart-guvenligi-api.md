# Visite uygulaması: kart güvenliği uçları

Yayına almadan **önce** `node scripts/migrate.js` çalıştırılmalıdır; yeni kolonlar yoksa ziyaret kaydı hata verir.
Tüm uçlar `POST /api/mobil/...`, `Authorization: Bearer <token>` ister. İki ayar da varsayılan olarak kapalıdır
(panel → Raf Kartları → Kart Güvenliği); kapalıyken eski uygulama aynen çalışır.

## Ziyaret kaydı
1. Kart okutulunca: `okutma-baglantisi` `{ eczane_kod }` → `{ okutma_token, gecerlilik_saniye: 120, eczaneAdi }`
2. Kaydederken: `ziyaret-kaydet` `{ okutma_token, not?, lat?, lng? }` → `{ eczaneAdi, konum_durumu, mesafe_metre }`

`409`: token kullanılmış ya da süresi dolmuş, kart yeniden okutulmalı.
`konum_durumu`: `uygun` (250 m içinde), `uzak`, `konum_yok`, `eczane_konumu_yok`.

## Karta yazma
1. Yazmadan **önce**: `kart-yazma-izni` `{ tip: calisan|musteri|eczaci, id }` → `{ izin, talep_durumu }`
2. `izin: false` ise karta yazılmaz; `kart-yazma-talebi` `{ tip, id, neden? }` ile yönetici onayı istenir.
3. Yazımdan sonra `kart-yazildi` `{ tip, id, kilitli }`. Her onay 7 gün geçerlidir ve tek yazım içindir; `409` onaysız yazım demektir.

## Sınırlar
- Kartların adresi sabittir. Adresi bilen biri uygulama dışından token isteyebilir; konum karşılaştırmasıyla birlikte değerlendirilmelidir.
- Onay, Visite üzerinden yapılan yazımı denetler. Başka bir NFC uygulamasıyla yapılan kopyayı engelleyemez.
