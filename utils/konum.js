// Ziyaret konumunu eczane konumuyla karşılaştırır. Sonuç yalnızca bilgi amaçlıdır,
// ziyareti engellemez: kapalı alanda telefon konumu onlarca metre sapabilir.
const UYGUN_MESAFE_METRE = 250;
const DUNYA_YARICAPI_METRE = 6371000;

const KONUM_ETIKETLERI = {
  uygun: 'Konum uygun',
  uzak: 'Eczaneden uzak',
  konum_yok: 'Konum yok',
  eczane_konumu_yok: 'Eczane konumu girilmemiş',
};

function sayiyaCevir(deger) {
  if (deger === undefined || deger === null || String(deger).trim() === '') return null;
  const sayi = Number(deger);
  return Number.isFinite(sayi) ? sayi : null;
}

// Geçersiz ya da eksik koordinatta null döner; 0,0 cihazların "konum yok" değeridir.
function koordinatDogrula(lat, lng) {
  const latSayi = sayiyaCevir(lat);
  const lngSayi = sayiyaCevir(lng);
  if (latSayi === null || lngSayi === null) return null;
  if (Math.abs(latSayi) > 90 || Math.abs(lngSayi) > 180) return null;
  if (latSayi === 0 && lngSayi === 0) return null;
  return { lat: latSayi, lng: lngSayi };
}

// Google Haritalar'dan kopyalanan "41.0082, 28.9784" biçimini okur
function koordinatMetniOku(metin) {
  const eslesme = String(metin || '').trim().match(/^(-?\d{1,3}(?:\.\d+)?)\s*[,;]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  return eslesme ? koordinatDogrula(eslesme[1], eslesme[2]) : null;
}

function mesafeMetre(a, b) {
  const radyan = (derece) => (derece * Math.PI) / 180;
  const dLat = radyan(b.lat - a.lat);
  const dLng = radyan(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(radyan(a.lat)) * Math.cos(radyan(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * DUNYA_YARICAPI_METRE * Math.asin(Math.min(1, Math.sqrt(h))));
}

function konumKarsilastir(ziyaret, eczane) {
  const ziyaretKonumu = koordinatDogrula(ziyaret.lat, ziyaret.lng);
  const eczaneKonumu = koordinatDogrula(eczane.lat, eczane.lng);
  let durum;
  let mesafe = null;
  if (!ziyaretKonumu) durum = 'konum_yok';
  else if (!eczaneKonumu) durum = 'eczane_konumu_yok';
  else {
    mesafe = mesafeMetre(ziyaretKonumu, eczaneKonumu);
    durum = mesafe <= UYGUN_MESAFE_METRE ? 'uygun' : 'uzak';
  }
  return { durum, mesafe, etiket: KONUM_ETIKETLERI[durum] };
}

module.exports = { UYGUN_MESAFE_METRE, koordinatDogrula, koordinatMetniOku, mesafeMetre, konumKarsilastir };
