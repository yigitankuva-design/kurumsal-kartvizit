const { pool } = require('../db');

const ONAY_GECERLILIK_GUN = 7;

const KART_TIPLERI = {
  calisan: { tablo: 'calisanlar', on: '', ad: "ad || ' ' || soyad" },
  musteri: { tablo: 'eczaneler', on: 'musteri_', ad: 'ad' },
  eczaci: { tablo: 'eczaneler', on: 'eczaci_', ad: 'ad' },
};

async function kartGetir(tip, id) {
  const { tablo, on, ad } = KART_TIPLERI[tip];
  const sonuc = await pool.query(
    `SELECT k.firma_id, ${ad.replace(/\b(ad|soyad)\b/g, 'k.$1')} AS ad, k.${on}karta_yazildi AS yazildi, k.${on}kart_kilitli AS kilitli,
            f.bayi_id, f.kart_kopyalama_onayli AS onay_gerekli
     FROM ${tablo} k JOIN firmalar f ON f.id = k.firma_id WHERE k.id = $1`,
    [id]
  );
  return sonuc.rows[0] || null;
}

async function kartiYazildiIsaretle(tip, id, kilitli) {
  const { tablo, on } = KART_TIPLERI[tip];
  await pool.query(
    `UPDATE ${tablo} SET ${on}karta_yazildi = true, ${on}kart_kilitli = $1, ${on}kart_yazma_tarihi = NOW() WHERE id = $2`,
    [kilitli, id]
  );
}

const GECERLI_ONAY = `tip = $1 AND hedef_id = $2 AND durum = 'onaylandi'
  AND karar_tarihi > NOW() - INTERVAL '${ONAY_GECERLILIK_GUN} days'`;

// Bekleyen talep ya da kullanılmamış geçerli onay; yoksa null
async function acikTalepGetir(tip, id) {
  const sonuc = await pool.query(
    `SELECT id, durum FROM kart_yazma_talepleri
     WHERE (tip = $1 AND hedef_id = $2 AND durum = 'beklemede') OR (${GECERLI_ONAY})
     ORDER BY durum = 'onaylandi' DESC LIMIT 1`,
    [tip, id]
  );
  return sonuc.rows[0] || null;
}

async function talepAc({ firmaId, tip, id, isteyenCalisanId = null, neden = null }) {
  await pool.query(
    `INSERT INTO kart_yazma_talepleri (firma_id, tip, hedef_id, isteyen_calisan_id, neden)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (tip, hedef_id) WHERE durum = 'beklemede' DO NOTHING`,
    [firmaId, tip, id, isteyenCalisanId, neden]
  );
  return acikTalepGetir(tip, id);
}

// Her onay bir yazım içindir. Kullanılacak onay yoksa false döner.
async function onayiKullan(tip, id) {
  const sonuc = await pool.query(
    `UPDATE kart_yazma_talepleri SET durum = 'kullanildi'
     WHERE id = (SELECT id FROM kart_yazma_talepleri WHERE ${GECERLI_ONAY} ORDER BY karar_tarihi LIMIT 1 FOR UPDATE)
       AND durum = 'onaylandi'
     RETURNING id`,
    [tip, id]
  );
  return sonuc.rows.length > 0;
}

async function bekleyenTalepler(firmaId) {
  const sonuc = await pool.query(
    `SELECT t.id, t.tip, t.neden, t.created_at,
            COALESCE(e.ad, c.ad || ' ' || c.soyad) AS kart_adi,
            i.ad || ' ' || i.soyad AS isteyen
     FROM kart_yazma_talepleri t
     LEFT JOIN eczaneler e ON t.tip <> 'calisan' AND e.id = t.hedef_id
     LEFT JOIN calisanlar c ON t.tip = 'calisan' AND c.id = t.hedef_id
     LEFT JOIN calisanlar i ON i.id = t.isteyen_calisan_id
     WHERE t.firma_id = $1 AND t.durum = 'beklemede' ORDER BY t.created_at`,
    [firmaId]
  );
  return sonuc.rows;
}

module.exports = {
  ONAY_GECERLILIK_GUN, KART_TIPLERI, kartGetir, kartiYazildiIsaretle, acikTalepGetir, talepAc, onayiKullan, bekleyenTalepler,
};
