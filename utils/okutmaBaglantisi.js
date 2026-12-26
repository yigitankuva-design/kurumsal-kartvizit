const crypto = require('crypto');
const { pool } = require('../db');

const GECERLILIK_SANIYE = 120;

const ozet = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

// Token yalnızca mümessile döner, veritabanında özeti saklanır
async function okutmaTokeniUret(calisanId, eczaneId) {
  await pool.query(
    "DELETE FROM okutma_baglantilari WHERE calisan_id = $1 AND son_gecerlilik < NOW() - INTERVAL '1 day'",
    [calisanId]
  );
  const token = crypto.randomBytes(24).toString('base64url');
  await pool.query(
    `INSERT INTO okutma_baglantilari (token_ozeti, calisan_id, eczane_id, son_gecerlilik)
     VALUES ($1, $2, $3, NOW() + make_interval(secs => $4))`,
    [ozet(token), calisanId, eczaneId, GECERLILIK_SANIYE]
  );
  return token;
}

// Token tüketimi ve ziyaret kaydı tek sorguda: aynı anda gelen iki istekten yalnızca biri kayıt açar.
// Token geçersiz, kullanılmış, süresi dolmuş ya da başka eczaneye aitse null döner.
async function tokenleZiyaretKaydet({ token, calisanId, eczaneKod, not, konum }) {
  const sonuc = await pool.query(
    `WITH baglanti AS (
       UPDATE okutma_baglantilari b SET kullanilma_tarihi = NOW()
       FROM eczaneler e
       WHERE b.token_ozeti = $1 AND b.calisan_id = $2 AND b.kullanilma_tarihi IS NULL
         AND b.son_gecerlilik > NOW() AND e.id = b.eczane_id AND ($3::text IS NULL OR e.kod = $3)
       RETURNING e.id, e.ad, e.lat, e.lng
     ), kayit AS (
       INSERT INTO ziyaretler (calisan_id, eczane_id, temsilci_notu, lat, lng, tek_kullanimlik)
       SELECT $2, id, $4, $5, $6, true FROM baglanti
     )
     SELECT * FROM baglanti`,
    [ozet(token), calisanId, eczaneKod || null, not, konum?.lat ?? null, konum?.lng ?? null]
  );
  return sonuc.rows[0] || null;
}

module.exports = { GECERLILIK_SANIYE, okutmaTokeniUret, tokenleZiyaretKaydet };
