const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const { pool } = require('../db');
const { bayiTokenUret, calisanTokenUret, firmaTokenUret, firmaTokenDogrula } = require('../utils/jwt');
const { createJsonLimiter } = require('../middleware/rateLimiter');
const { requireBayiToken, requireCalisanToken, requireFirmaToken } = require('../middleware/tokenAuth');
const { uploadMiddleware } = require('../middleware/upload');
const { koordinatDogrula, konumKarsilastir } = require('../utils/konum');
const { GECERLILIK_SANIYE, okutmaTokeniUret, tokenleZiyaretKaydet } = require('../utils/okutmaBaglantisi');
const { KART_TIPLERI, kartGetir, kartiYazildiIsaretle, acikTalepGetir, talepAc, onayiKullan } = require('../utils/kartKopyalama');
const { islemKaydet } = require('../utils/islemGecmisi');
const { calisanAltZinciriIdleri, amiriGecerliMi } = require('../utils/hiyerarsi');
const {
  profilOlustur,
  GecersizProfilHatasi,
  AbonelikSuresiDolmusHatasi,
} = require('../services/musteriService');

const fotoUpload = uploadMiddleware('calisanlar');
const mobilProfilLimiter = createJsonLimiter('Çok fazla işlem yaptınız. Lütfen biraz sonra tekrar deneyin.');
const kartYazildiLimiter = createJsonLimiter('Çok fazla işlem yaptınız. Lütfen biraz sonra tekrar deneyin.');

function fotoUploadGuvenliJson() {
  return (req, res, next) => {
    const [multerMw, isleMw] = fotoUpload.single('foto');
    const hataYakala = (err) => {
      console.error(err);
      res.status(400).json({ ok: false, error: err.message || 'Fotoğraf yüklenemedi.' });
    };
    multerMw(req, res, (err) => {
      if (err) return hataYakala(err);
      isleMw(req, res, (err2) => {
        if (err2) return hataYakala(err2);
        next();
      });
    });
  };
}

const mobilGirisLimiter = createJsonLimiter('Çok fazla deneme yaptınız. Lütfen 15 dakika sonra tekrar deneyin.');

router.post('/giris', mobilGirisLimiter, async (req, res) => {
  const { giris_bilgisi, sifre } = req.body;
  if (!giris_bilgisi || !sifre) {
    return res.status(400).json({ ok: false, error: 'E-posta/kullanıcı adı ve şifre zorunlu.' });
  }
  try {
    const result = await pool.query(
      'SELECT * FROM bayiler WHERE (LOWER(email) = LOWER($1) OR LOWER(kullanici_adi) = LOWER($1)) AND aktif = true',
      [giris_bilgisi]
    );
    if (!result.rows.length) {
      return res.status(401).json({ ok: false, error: 'E-posta/kullanıcı adı veya şifre hatalı.' });
    }
    const bayi = result.rows[0];
    const eslesme = await bcrypt.compare(sifre, bayi.sifre_hash);
    if (!eslesme) {
      return res.status(401).json({ ok: false, error: 'E-posta/kullanıcı adı veya şifre hatalı.' });
    }
    const token = bayiTokenUret(bayi.id);
    res.json({ ok: true, token, bayi: { id: bayi.id, ad: bayi.ad } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

const temsilciGirisLimiter = createJsonLimiter('Çok fazla deneme yaptınız. Lütfen 15 dakika sonra tekrar deneyin.');

router.post('/temsilci-giris', temsilciGirisLimiter, async (req, res) => {
  const { giris_email, sifre } = req.body;
  if (!giris_email || !sifre) {
    return res.status(400).json({ ok: false, error: 'Giriş e-postası ve şifre zorunlu.' });
  }
  try {
    const result = await pool.query("SELECT * FROM calisanlar WHERE LOWER(giris_email) = LOWER($1) AND durum != 'silindi'", [giris_email]);
    if (!result.rows.length || !result.rows[0].giris_sifre_hash) {
      return res.status(401).json({ ok: false, error: 'Giriş e-postası veya şifre hatalı.' });
    }
    const calisan = result.rows[0];
    const eslesme = await bcrypt.compare(sifre, calisan.giris_sifre_hash);
    if (!eslesme) {
      return res.status(401).json({ ok: false, error: 'Giriş e-postası veya şifre hatalı.' });
    }
    const token = calisanTokenUret(calisan.id);
    res.json({ ok: true, token, calisan: { id: calisan.id, ad: calisan.ad, soyad: calisan.soyad, firmaId: calisan.firma_id, ekipYoneticisi: calisan.ekip_yoneticisi } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

const firmaGirisLimiter = createJsonLimiter('Çok fazla deneme yaptınız. Lütfen 15 dakika sonra tekrar deneyin.');

router.post('/firma-giris', firmaGirisLimiter, async (req, res) => {
  const { giris_bilgisi, sifre } = req.body;
  if (!giris_bilgisi || !sifre) {
    return res.status(400).json({ ok: false, error: 'E-posta/kullanıcı adı ve şifre zorunlu.' });
  }
  try {
    const result = await pool.query(
      'SELECT * FROM firmalar WHERE LOWER(yetkili_email) = LOWER($1) OR LOWER(kullanici_adi) = LOWER($1)',
      [giris_bilgisi]
    );
    if (!result.rows.length || !result.rows[0].yetkili_sifre_hash) {
      return res.status(401).json({ ok: false, error: 'E-posta/kullanıcı adı veya şifre hatalı.' });
    }
    const firma = result.rows[0];
    const eslesme = await bcrypt.compare(sifre, firma.yetkili_sifre_hash);
    if (!eslesme) {
      return res.status(401).json({ ok: false, error: 'E-posta/kullanıcı adı veya şifre hatalı.' });
    }
    const token = firmaTokenUret(firma.id);
    res.json({ ok: true, token, firma: { id: firma.id, ad: firma.ad } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

const girisTekLimiter = createJsonLimiter('Çok fazla deneme yaptınız. Lütfen 15 dakika sonra tekrar deneyin.');

router.post('/giris-tek', girisTekLimiter, async (req, res) => {
  const { giris_bilgisi, sifre } = req.body;
  if (!giris_bilgisi || !sifre) {
    return res.status(400).json({ ok: false, error: 'E-posta/kullanıcı adı ve şifre zorunlu.' });
  }
  try {
    // 1) Temsilci (calisanlar.giris_email)
    const calisanRes = await pool.query(
      "SELECT * FROM calisanlar WHERE LOWER(giris_email) = LOWER($1) AND durum != 'silindi'",
      [giris_bilgisi]
    );
    if (calisanRes.rows.length && calisanRes.rows[0].giris_sifre_hash) {
      const calisan = calisanRes.rows[0];
      if (await bcrypt.compare(sifre, calisan.giris_sifre_hash)) {
        const token = calisanTokenUret(calisan.id);
        return res.json({
          ok: true,
          rol: 'temsilci',
          token,
          calisan: { id: calisan.id, ad: calisan.ad, soyad: calisan.soyad, firmaId: calisan.firma_id, ekipYoneticisi: calisan.ekip_yoneticisi },
        });
      }
    }
    // 2) Firma (firmalar.yetkili_email | kullanici_adi)
    const firmaRes = await pool.query(
      'SELECT * FROM firmalar WHERE LOWER(yetkili_email) = LOWER($1) OR LOWER(kullanici_adi) = LOWER($1)',
      [giris_bilgisi]
    );
    if (firmaRes.rows.length && firmaRes.rows[0].yetkili_sifre_hash) {
      const firma = firmaRes.rows[0];
      if (await bcrypt.compare(sifre, firma.yetkili_sifre_hash)) {
        const token = firmaTokenUret(firma.id);
        return res.json({ ok: true, rol: 'firma', token, firma: { id: firma.id, ad: firma.ad } });
      }
    }
    return res.status(401).json({ ok: false, error: 'E-posta/kullanıcı adı veya şifre hatalı.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.get('/firma/calisanlarimiz', requireFirmaToken, async (req, res) => {
  try {
    const firmaResult = await pool.query('SELECT id, ad, slug FROM firmalar WHERE id = $1', [req.firmaId]);
    if (!firmaResult.rows.length) {
      return res.status(404).json({ ok: false, error: 'Firma bulunamadı.' });
    }
    const calisanlarResult = await pool.query(
      "SELECT * FROM calisanlar WHERE firma_id = $1 AND onayli = true AND durum != 'silindi' ORDER BY created_at DESC",
      [req.firmaId]
    );
    res.json({ ok: true, firma: firmaResult.rows[0], calisanlar: calisanlarResult.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.get('/firma/eczanelerimiz', requireFirmaToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, ad, adres, kod, eczaci_kod, musteri_karta_yazildi, musteri_kart_kilitli, eczaci_karta_yazildi, eczaci_kart_kilitli FROM eczaneler WHERE firma_id = $1 AND onayli = true AND durum = 'aktif' ORDER BY created_at DESC`,
      [req.firmaId]
    );
    res.json({ ok: true, eczaneler: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.get('/musteriler', requireBayiToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT f.id, f.ad, f.slug, COUNT(c.id) FILTER (WHERE c.onayli) as calisan_sayisi
       FROM firmalar f LEFT JOIN calisanlar c ON c.firma_id = f.id
       WHERE f.bayi_id = $1 GROUP BY f.id ORDER BY f.created_at DESC`,
      [req.bayiId]
    );
    res.json({ ok: true, musteriler: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.get('/musteriler/:firmaId/calisanlar', requireBayiToken, async (req, res) => {
  try {
    const firmaResult = await pool.query(
      'SELECT id, ad, slug FROM firmalar WHERE id = $1 AND bayi_id = $2',
      [req.params.firmaId, req.bayiId]
    );
    if (!firmaResult.rows.length) {
      return res.status(404).json({ ok: false, error: 'Müşteri bulunamadı.' });
    }
    const calisanlarResult = await pool.query(
      "SELECT * FROM calisanlar WHERE firma_id = $1 AND onayli = true AND durum != 'silindi' ORDER BY created_at DESC",
      [req.params.firmaId]
    );
    res.json({ ok: true, firma: firmaResult.rows[0], calisanlar: calisanlarResult.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.get('/abonelik', requireBayiToken, async (req, res) => {
  try {
    const result = await pool.query('SELECT abonelik_bitis_tarihi FROM bayiler WHERE id = $1', [req.bayiId]);
    if (!result.rows.length) {
      return res.status(404).json({ ok: false, error: 'Bayi bulunamadı.' });
    }
    const bitis = result.rows[0].abonelik_bitis_tarihi;
    const aktif = !bitis || new Date(bitis) >= new Date();
    res.json({ ok: true, abonelikBitisTarihi: bitis, aktif });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.post('/profil-olustur', requireBayiToken, mobilProfilLimiter, fotoUploadGuvenliJson(), async (req, res) => {
  try {
    const sonuc = await profilOlustur(req.bayiId, req.body, req.file?.location || null);
    const siteUrl = process.env.SITE_URL || 'https://www.nfckartify.com.tr';
    res.status(201).json({
      ok: true,
      firmaId: sonuc.firmaId,
      url: `${siteUrl}/${sonuc.firmaSlug}/${sonuc.calisanSlug}`,
    });
  } catch (err) {
    if (err instanceof GecersizProfilHatasi) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    if (err instanceof AbonelikSuresiDolmusHatasi) {
      return res.status(403).json({ ok: false, error: err.message });
    }
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

const okutmaBaglantisiLimiter = createJsonLimiter('Çok fazla işlem yaptınız. Lütfen biraz sonra tekrar deneyin.');

// Mümessilin kendi firmasına ait eczaneyi bulur; bulunamazsa cevabı yazar ve null döner
async function ziyaretEczanesiGetir(req, res) {
  const calisanResult = await pool.query(
    'SELECT c.firma_id, f.okutma_baglantisi_zorunlu FROM calisanlar c JOIN firmalar f ON f.id = c.firma_id WHERE c.id = $1',
    [req.calisanId]
  );
  if (!calisanResult.rows.length) {
    res.status(401).json({ ok: false, error: 'Çalışan bulunamadı.' });
    return null;
  }
  const eczaneResult = await pool.query('SELECT id, firma_id, ad, lat, lng FROM eczaneler WHERE kod = $1', [req.body.eczane_kod]);
  if (!eczaneResult.rows.length) {
    res.status(404).json({ ok: false, error: 'Eczane bulunamadı.' });
    return null;
  }
  const eczane = eczaneResult.rows[0];
  if (eczane.firma_id !== calisanResult.rows[0].firma_id) {
    res.status(403).json({ ok: false, error: 'Bu eczaneye ziyaret kaydedemezsiniz.' });
    return null;
  }
  return { eczane, baglantiZorunlu: calisanResult.rows[0].okutma_baglantisi_zorunlu };
}

// Kart okutulunca ziyaret kaydı için bir kez geçerli, kısa süreli token verir
router.post('/okutma-baglantisi', requireCalisanToken, okutmaBaglantisiLimiter, async (req, res) => {
  if (!req.body.eczane_kod) {
    return res.status(400).json({ ok: false, error: 'Eczane kodu zorunlu.' });
  }
  try {
    const bulunan = await ziyaretEczanesiGetir(req, res);
    if (!bulunan) return;
    const token = await okutmaTokeniUret(req.calisanId, bulunan.eczane.id);
    res.status(201).json({
      ok: true, okutma_token: token, gecerlilik_saniye: GECERLILIK_SANIYE, eczaneAdi: bulunan.eczane.ad,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.post('/ziyaret-kaydet', requireCalisanToken, mobilProfilLimiter, async (req, res) => {
  const { eczane_kod, okutma_token, lat, lng } = req.body;
  if (!eczane_kod && !okutma_token) {
    return res.status(400).json({ ok: false, error: 'Eczane kodu zorunlu.' });
  }
  const not = req.body.not?.trim() || null;
  const konum = koordinatDogrula(lat, lng);
  try {
    let eczane;
    if (okutma_token) {
      eczane = await tokenleZiyaretKaydet({
        token: okutma_token, calisanId: req.calisanId, eczaneKod: eczane_kod, not, konum,
      });
      if (!eczane) {
        return res.status(409).json({ ok: false, error: 'Okutma bağlantısı kullanılmış veya süresi dolmuş. Kartı yeniden okutun.' });
      }
    } else {
      const bulunan = await ziyaretEczanesiGetir(req, res);
      if (!bulunan) return;
      if (bulunan.baglantiZorunlu) {
        return res.status(409).json({ ok: false, error: 'Firmanız tek kullanımlık okutma bağlantısı istiyor. Uygulamayı güncelleyip kartı yeniden okutun.' });
      }
      eczane = bulunan.eczane;
      await pool.query(
        'INSERT INTO ziyaretler (calisan_id, eczane_id, temsilci_notu, lat, lng) VALUES ($1, $2, $3, $4, $5)',
        [req.calisanId, eczane.id, not, konum?.lat ?? null, konum?.lng ?? null]
      );
    }
    const karsilastirma = konumKarsilastir(konum || {}, eczane);
    res.status(201).json({
      ok: true, eczaneAdi: eczane.ad, konum_durumu: karsilastirma.durum, mesafe_metre: karsilastirma.mesafe,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.get('/ziyaretlerim', requireCalisanToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT e.ad AS eczane_adi, z.created_at, z.temsilci_notu
       FROM ziyaretler z JOIN eczaneler e ON e.id = z.eczane_id
       WHERE z.calisan_id = $1
       ORDER BY z.created_at DESC`,
      [req.calisanId]
    );
    res.json({ ok: true, ziyaretler: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.get('/eczanelerim', requireCalisanToken, async (req, res) => {
  try {
    const calisanResult = await pool.query('SELECT firma_id FROM calisanlar WHERE id = $1', [req.calisanId]);
    if (!calisanResult.rows.length) {
      return res.status(401).json({ ok: false, error: 'Çalışan bulunamadı.' });
    }
    const result = await pool.query(
      `SELECT id, ad, adres, kod, eczaci_kod, musteri_karta_yazildi, musteri_kart_kilitli, eczaci_karta_yazildi, eczaci_kart_kilitli FROM eczaneler WHERE firma_id = $1 AND onayli = true AND durum = 'aktif' ORDER BY created_at DESC`,
      [calisanResult.rows[0].firma_id]
    );
    res.json({ ok: true, eczaneler: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.get('/ekibim', requireCalisanToken, async (req, res) => {
  try {
    const kontrol = await pool.query('SELECT ekip_yoneticisi FROM calisanlar WHERE id = $1', [req.calisanId]);
    if (!kontrol.rows.length) return res.status(401).json({ ok: false, error: 'Çalışan bulunamadı.' });
    if (!kontrol.rows[0].ekip_yoneticisi) return res.status(403).json({ ok: false, error: 'Bu ekranı görüntüleme yetkiniz yok.' });

    const altIdler = await calisanAltZinciriIdleri(req.calisanId);
    if (!altIdler.length) return res.json({ ok: true, ekip: [] });

    const result = await pool.query(
      `SELECT c.id, c.ad, c.soyad,
              COUNT(z.id) AS toplam_ziyaret,
              MAX(z.created_at) AS son_ziyaret
       FROM calisanlar c
       LEFT JOIN ziyaretler z ON z.calisan_id = c.id
       WHERE c.id = ANY($1)
       GROUP BY c.id, c.ad, c.soyad
       ORDER BY c.ad, c.soyad`,
      [altIdler]
    );
    res.json({
      ok: true,
      ekip: result.rows.map(r => ({
        id: r.id, ad: r.ad, soyad: r.soyad,
        toplam_ziyaret: Number(r.toplam_ziyaret),
        son_ziyaret: r.son_ziyaret,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.get('/ekibim/:calisanId/ziyaretler', requireCalisanToken, async (req, res) => {
  try {
    const gecerli = await amiriGecerliMi(req.calisanId, req.params.calisanId);
    if (!gecerli) return res.status(403).json({ ok: false, error: 'Bu kişinin ziyaretlerini görüntüleme yetkiniz yok.' });

    const result = await pool.query(
      `SELECT e.ad AS eczane_adi, z.created_at, z.temsilci_notu, z.lat, z.lng,
              z.tek_kullanimlik, e.lat AS eczane_lat, e.lng AS eczane_lng
       FROM ziyaretler z JOIN eczaneler e ON e.id = z.eczane_id
       WHERE z.calisan_id = $1
       ORDER BY z.created_at DESC`,
      [req.params.calisanId]
    );
    res.json({
      ok: true,
      ziyaretler: result.rows.map(({ eczane_lat, eczane_lng, ...z }) => {
        const karsilastirma = konumKarsilastir(z, { lat: eczane_lat, lng: eczane_lng });
        return { ...z, konum_durumu: karsilastirma.durum, mesafe_metre: karsilastirma.mesafe };
      }),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.get('/ekip-ozeti', requireCalisanToken, async (req, res) => {
  try {
    const kontrol = await pool.query('SELECT ekip_yoneticisi FROM calisanlar WHERE id = $1', [req.calisanId]);
    if (!kontrol.rows.length) return res.status(401).json({ ok: false, error: 'Çalışan bulunamadı.' });
    if (!kontrol.rows[0].ekip_yoneticisi) return res.status(403).json({ ok: false, error: 'Yetkiniz yok.' });

    const altIdler = await calisanAltZinciriIdleri(req.calisanId);
    if (!altIdler.length) return res.json({ ok: true, bugunki_ziyaret_sayisi: 0, ziyaret_yapmayan_sayisi: 0 });

    const bugunkuSonuc = await pool.query(
      `SELECT COUNT(*) AS sayi FROM ziyaretler WHERE calisan_id = ANY($1) AND created_at >= CURRENT_DATE`,
      [altIdler]
    );
    const yapmayanSonuc = await pool.query(
      `SELECT COUNT(*) AS sayi FROM calisanlar
       WHERE id = ANY($1) AND id NOT IN (
         SELECT DISTINCT calisan_id FROM ziyaretler WHERE calisan_id = ANY($1) AND created_at >= CURRENT_DATE
       )`,
      [altIdler]
    );
    res.json({
      ok: true,
      bugunki_ziyaret_sayisi: Number(bugunkuSonuc.rows[0].sayi),
      ziyaret_yapmayan_sayisi: Number(yapmayanSonuc.rows[0].sayi),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

async function tokenSahibiCoz(token) {
  let payload;
  try {
    payload = firmaTokenDogrula(token);
  } catch {
    return null;
  }
  if (payload.firmaId != null) {
    return { tur: 'firma', firmaId: payload.firmaId };
  }
  if (payload.calisanId != null) {
    const c = await pool.query('SELECT firma_id FROM calisanlar WHERE id = $1', [payload.calisanId]);
    return c.rows.length ? { tur: 'calisan', firmaId: c.rows[0].firma_id, calisanId: payload.calisanId } : null;
  }
  if (payload.bayiId != null) {
    return { tur: 'bayi', bayiId: payload.bayiId };
  }
  return null;
}

// tip + id ile gelen kartı bulur, token sahibinin yetkisini doğrular, req.kart / req.sahip doldurur
async function kartYetkisi(req, res, next) {
  const { tip, id } = req.body;
  if (!id || !Object.hasOwn(KART_TIPLERI, tip)) {
    return res.status(400).json({ ok: false, error: 'tip ve id zorunlu.' });
  }
  const [bearerTip, token] = (req.headers.authorization || '').split(' ');
  if (bearerTip !== 'Bearer' || !token) {
    return res.status(401).json({ ok: false, error: 'Giriş gerekli.' });
  }
  try {
    const sahip = await tokenSahibiCoz(token);
    if (!sahip) {
      return res.status(401).json({ ok: false, error: 'Oturum geçersiz veya süresi dolmuş.' });
    }
    const kart = await kartGetir(tip, id);
    if (!kart) {
      return res.status(404).json({ ok: false, error: 'Kayıt bulunamadı.' });
    }
    const yetkili = sahip.tur === 'bayi' ? kart.bayi_id === sahip.bayiId : kart.firma_id === sahip.firmaId;
    if (!yetkili) return res.status(403).json({ ok: false, error: 'Yetkiniz yok.' });
    req.sahip = sahip;
    // Firma yetkilisi zaten onay veren kişidir, kendi yazımı için onay aranmaz
    req.kart = { ...kart, tip, id: Number(id), onayGerekli: kart.onay_gerekli && kart.yazildi && sahip.tur !== 'firma' };
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
}

const kartIzinLimiter = createJsonLimiter('Çok fazla işlem yaptınız. Lütfen biraz sonra tekrar deneyin.');

// Uygulama karta yazmadan ÖNCE sorar. talep_durumu: null | beklemede | onaylandi
router.post('/kart-yazma-izni', kartIzinLimiter, kartYetkisi, async (req, res) => {
  const { tip, id, onayGerekli } = req.kart;
  try {
    const talep = onayGerekli ? await acikTalepGetir(tip, id) : null;
    res.json({ ok: true, izin: !onayGerekli || talep?.durum === 'onaylandi', talep_durumu: talep?.durum || null });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.post('/kart-yazma-talebi', kartIzinLimiter, kartYetkisi, async (req, res) => {
  const { tip, id, firma_id, onayGerekli } = req.kart;
  if (!onayGerekli) return res.json({ ok: true, izin: true, talep_durumu: null });
  try {
    const talep = await acikTalepGetir(tip, id) || await talepAc({
      firmaId: firma_id, tip, id, isteyenCalisanId: req.sahip.calisanId,
      neden: String(req.body.neden || '').trim().slice(0, 300) || null,
    });
    res.json({ ok: true, izin: talep?.durum === 'onaylandi', talep_durumu: talep?.durum || null });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.post('/kart-yazildi', kartYazildiLimiter, kartYetkisi, async (req, res) => {
  const kilitli = req.body.kilitli === true || req.body.kilitli === 'true';
  const { tip, id, ad, firma_id } = req.kart;
  // Uygulama yazımdan sonra kilitlemeyi ayrı bildirir; kilitleme yeni bir kopya değildir
  const sadeceKilitleme = req.kart.yazildi && !req.kart.kilitli && kilitli;
  try {
    if (req.kart.onayGerekli && !sadeceKilitleme && !(await onayiKullan(tip, id))) {
      await islemKaydet(firma_id, 'onaysiz_kart_yazimi', tip, id, ad);
      return res.status(409).json({ ok: false, error: 'Bu kart daha önce yazılmış. Yeniden yazmak için yönetici onayı gerekli.' });
    }
    await kartiYazildiIsaretle(tip, id, kilitli);
    if (req.kart.yazildi && !sadeceKilitleme) {
      await islemKaydet(firma_id, 'kart_yeniden_yazildi', tip, id, ad);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.get('/katalog-durumu', requireCalisanToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT f.katalog_guncelleme_tarihi, c.son_gorulen_katalog_tarihi
       FROM calisanlar c JOIN firmalar f ON f.id = c.firma_id
       WHERE c.id = $1`,
      [req.calisanId]
    );
    if (!result.rows.length) return res.status(401).json({ ok: false, error: 'Çalışan bulunamadı.' });
    const { katalog_guncelleme_tarihi, son_gorulen_katalog_tarihi } = result.rows[0];
    const yeniKatalogVar = katalog_guncelleme_tarihi !== null && (
      son_gorulen_katalog_tarihi === null ||
      new Date(katalog_guncelleme_tarihi) > new Date(son_gorulen_katalog_tarihi)
    );
    res.json({ ok: true, yeni_katalog_var: yeniKatalogVar, katalog_guncelleme_tarihi });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

router.post('/katalog-gorundu', requireCalisanToken, async (req, res) => {
  try {
    await pool.query(
      `UPDATE calisanlar SET son_gorulen_katalog_tarihi = (SELECT katalog_guncelleme_tarihi FROM firmalar WHERE id = calisanlar.firma_id)
       WHERE id = $1`,
      [req.calisanId]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sunucu hatası.' });
  }
});

module.exports = router;
