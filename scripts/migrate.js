require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_PUBLIC_URL || process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function migrate() {
  const migrations = [
    `CREATE TABLE IF NOT EXISTS bayiler (
      id            SERIAL PRIMARY KEY,
      ad            TEXT NOT NULL,
      slug          TEXT UNIQUE NOT NULL,
      logo_url      TEXT,
      marka_rengi   TEXT DEFAULT '#1a73e8',
      email         TEXT UNIQUE NOT NULL,
      sifre_hash    TEXT NOT NULL,
      aktif         BOOLEAN DEFAULT true,
      created_at    TIMESTAMP DEFAULT NOW()
    )`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS bayi_id INTEGER REFERENCES bayiler(id) ON DELETE SET NULL`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS instagram TEXT`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS twitter TEXT`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS youtube TEXT`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS website TEXT`,
    `CREATE TABLE IF NOT EXISTS link_tiklama (
      id          SERIAL PRIMARY KEY,
      calisan_id  INTEGER REFERENCES calisanlar(id) ON DELETE CASCADE,
      tip         TEXT NOT NULL,
      created_at  TIMESTAMP DEFAULT NOW()
    )`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS whatsapp TEXT`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS tiktok TEXT`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS sahibinden TEXT`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS hurriyet_emlak TEXT`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS adres TEXT`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS google_yorum_link TEXT`,
    `ALTER TABLE bayiler ADD COLUMN IF NOT EXISTS kredi_bakiyesi INTEGER DEFAULT 0`,
    `CREATE TABLE IF NOT EXISTS odemeler (
      id                  SERIAL PRIMARY KEY,
      bayi_id             INTEGER REFERENCES bayiler(id) ON DELETE CASCADE,
      paytr_merchant_oid  TEXT UNIQUE NOT NULL,
      kredi_miktari       INTEGER NOT NULL,
      tutar               NUMERIC(10,2) NOT NULL,
      durum               TEXT DEFAULT 'beklemede',
      created_at          TIMESTAMP DEFAULT NOW(),
      onaylanma_tarihi    TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS kredi_hareketleri (
      id           SERIAL PRIMARY KEY,
      bayi_id      INTEGER REFERENCES bayiler(id) ON DELETE CASCADE,
      tip          TEXT NOT NULL,
      miktar       INTEGER NOT NULL,
      aciklama     TEXT,
      firma_id     INTEGER REFERENCES firmalar(id) ON DELETE SET NULL,
      odeme_id     INTEGER REFERENCES odemeler(id) ON DELETE SET NULL,
      created_at   TIMESTAMP DEFAULT NOW()
    )`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS kullanici_adi TEXT UNIQUE`,
    `ALTER TABLE bayiler ADD COLUMN IF NOT EXISTS kullanici_adi TEXT UNIQUE`,
    `ALTER TABLE bayiler ADD COLUMN IF NOT EXISTS abonelik_bitis_tarihi DATE`,
    `CREATE TABLE IF NOT EXISTS eczaneler (
      id          SERIAL PRIMARY KEY,
      firma_id    INTEGER REFERENCES firmalar(id) ON DELETE CASCADE,
      ad          TEXT NOT NULL,
      adres       TEXT,
      kod         TEXT UNIQUE NOT NULL,
      created_at  TIMESTAMP DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS raf_okutmalar (
      id          SERIAL PRIMARY KEY,
      eczane_id   INTEGER REFERENCES eczaneler(id) ON DELETE CASCADE,
      created_at  TIMESTAMP DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS raf_tiklamalar (
      id          SERIAL PRIMARY KEY,
      eczane_id   INTEGER REFERENCES eczaneler(id) ON DELETE CASCADE,
      tip         TEXT NOT NULL,
      created_at  TIMESTAMP DEFAULT NOW()
    )`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS katalog_url TEXT`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS website TEXT`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS instagram TEXT`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS linkedin TEXT`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS twitter TEXT`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS youtube TEXT`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS tiktok TEXT`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS whatsapp TEXT`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS giris_email TEXT UNIQUE`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS giris_sifre_hash TEXT`,
    `CREATE TABLE IF NOT EXISTS ziyaretler (
      id          SERIAL PRIMARY KEY,
      calisan_id  INTEGER REFERENCES calisanlar(id) ON DELETE CASCADE,
      eczane_id   INTEGER REFERENCES eczaneler(id) ON DELETE CASCADE,
      created_at  TIMESTAMP DEFAULT NOW()
    )`,
    `ALTER TABLE eczaneler ADD COLUMN IF NOT EXISTS eczaci_kod TEXT UNIQUE`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS eczaci_baslik TEXT`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS eczaci_metin TEXT`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS eczaci_pdf_url TEXT`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS eczaci_video_url TEXT`,
    `CREATE TABLE IF NOT EXISTS eczaci_okutmalar (
      id          SERIAL PRIMARY KEY,
      eczane_id   INTEGER REFERENCES eczaneler(id) ON DELETE CASCADE,
      created_at  TIMESTAMP DEFAULT NOW()
    )`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS karta_yazildi BOOLEAN DEFAULT false`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS kart_kilitli BOOLEAN DEFAULT false`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS kart_yazma_tarihi TIMESTAMP`,
    `ALTER TABLE eczaneler ADD COLUMN IF NOT EXISTS musteri_karta_yazildi BOOLEAN DEFAULT false`,
    `ALTER TABLE eczaneler ADD COLUMN IF NOT EXISTS musteri_kart_kilitli BOOLEAN DEFAULT false`,
    `ALTER TABLE eczaneler ADD COLUMN IF NOT EXISTS musteri_kart_yazma_tarihi TIMESTAMP`,
    `ALTER TABLE eczaneler ADD COLUMN IF NOT EXISTS eczaci_karta_yazildi BOOLEAN DEFAULT false`,
    `ALTER TABLE eczaneler ADD COLUMN IF NOT EXISTS eczaci_kart_kilitli BOOLEAN DEFAULT false`,
    `ALTER TABLE eczaneler ADD COLUMN IF NOT EXISTS eczaci_kart_yazma_tarihi TIMESTAMP`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS onayli BOOLEAN DEFAULT true`,
    `ALTER TABLE eczaneler ADD COLUMN IF NOT EXISTS onayli BOOLEAN DEFAULT true`,
    `ALTER TABLE raf_okutmalar ADD COLUMN IF NOT EXISTS ip_hash TEXT`,
    `CREATE TABLE IF NOT EXISTS eczaci_tiklamalar (
      id          SERIAL PRIMARY KEY,
      eczane_id   INTEGER REFERENCES eczaneler(id) ON DELETE CASCADE,
      tip         TEXT NOT NULL,
      created_at  TIMESTAMP DEFAULT NOW()
    )`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS katalog_guncelleme_tarihi TIMESTAMP`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS son_gorulen_katalog_tarihi TIMESTAMP`,
    `ALTER TABLE ziyaretler ADD COLUMN IF NOT EXISTS temsilci_notu TEXT`,
    `ALTER TABLE eczaneler DROP COLUMN IF EXISTS yonetici_notu`,
    `ALTER TABLE eczaneler ADD COLUMN IF NOT EXISTS durum TEXT DEFAULT 'aktif'`,
    `CREATE TABLE IF NOT EXISTS urunler (
      id          SERIAL PRIMARY KEY,
      firma_id    INTEGER REFERENCES firmalar(id) ON DELETE CASCADE,
      ad          TEXT NOT NULL,
      aciklama    TEXT,
      foto_url    TEXT,
      pdf_url     TEXT,
      sira        INTEGER DEFAULT 0,
      aktif       BOOLEAN DEFAULT true,
      created_at  TIMESTAMP DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS urun_tiklamalar (
      id          SERIAL PRIMARY KEY,
      urun_id     INTEGER REFERENCES urunler(id) ON DELETE CASCADE,
      eczane_id   INTEGER REFERENCES eczaneler(id) ON DELETE CASCADE,
      created_at  TIMESTAMP DEFAULT NOW()
    )`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS amiri_id INTEGER REFERENCES calisanlar(id) ON DELETE SET NULL`,
    `ALTER TABLE calisanlar ADD COLUMN IF NOT EXISTS ekip_yoneticisi BOOLEAN DEFAULT false`,
    `ALTER TABLE ziyaretler ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION`,
    `ALTER TABLE ziyaretler ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION`,
    `CREATE TABLE IF NOT EXISTS indirim_kodlari (
      id                  SERIAL PRIMARY KEY,
      firma_id            INTEGER REFERENCES firmalar(id) ON DELETE CASCADE,
      eczane_id           INTEGER REFERENCES eczaneler(id) ON DELETE CASCADE,
      kod                 TEXT UNIQUE NOT NULL,
      yuzde               INTEGER NOT NULL,
      cerez_id            TEXT NOT NULL,
      kullanildi          BOOLEAN DEFAULT false,
      olusturulma_tarihi  TIMESTAMP DEFAULT NOW(),
      kullanilma_tarihi   TIMESTAMP
    )`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS indirim_aktif BOOLEAN DEFAULT false`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS indirim_yuzdesi INTEGER DEFAULT 5`,
    `CREATE TABLE IF NOT EXISTS islem_gecmisi (
      id          SERIAL PRIMARY KEY,
      firma_id    INTEGER REFERENCES firmalar(id) ON DELETE CASCADE,
      islem       TEXT NOT NULL,
      hedef_tip   TEXT,
      hedef_id    INTEGER,
      aciklama    TEXT,
      created_at  TIMESTAMP DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS firma_kullanicilari (
      id          SERIAL PRIMARY KEY,
      firma_id    INTEGER REFERENCES firmalar(id) ON DELETE CASCADE,
      ad          TEXT NOT NULL,
      email       TEXT NOT NULL,
      sifre_hash  TEXT NOT NULL,
      rol         TEXT NOT NULL CHECK (rol IN ('tam_yetkili', 'sadece_calisan', 'sadece_saha')),
      created_at  TIMESTAMP DEFAULT NOW(),
      UNIQUE (firma_id, email)
    )`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS tema_renk TEXT DEFAULT '#c8a84b'`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS tema_isik_seviyesi INTEGER DEFAULT 50`,
    `ALTER TABLE urunler ADD COLUMN IF NOT EXISTS silindi_mi BOOLEAN DEFAULT false`,
    `ALTER TABLE eczaneler ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION`,
    `ALTER TABLE eczaneler ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION`,
    `ALTER TABLE ziyaretler ADD COLUMN IF NOT EXISTS tek_kullanimlik BOOLEAN DEFAULT false`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS okutma_baglantisi_zorunlu BOOLEAN DEFAULT false`,
    `ALTER TABLE firmalar ADD COLUMN IF NOT EXISTS kart_kopyalama_onayli BOOLEAN DEFAULT false`,
    `CREATE TABLE IF NOT EXISTS okutma_baglantilari (
      id                  SERIAL PRIMARY KEY,
      token_ozeti         TEXT UNIQUE NOT NULL,
      calisan_id          INTEGER NOT NULL REFERENCES calisanlar(id) ON DELETE CASCADE,
      eczane_id           INTEGER NOT NULL REFERENCES eczaneler(id) ON DELETE CASCADE,
      son_gecerlilik      TIMESTAMP NOT NULL,
      kullanilma_tarihi   TIMESTAMP,
      created_at          TIMESTAMP DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS kart_yazma_talepleri (
      id                  SERIAL PRIMARY KEY,
      firma_id            INTEGER NOT NULL REFERENCES firmalar(id) ON DELETE CASCADE,
      tip                 TEXT NOT NULL CHECK (tip IN ('calisan', 'musteri', 'eczaci')),
      hedef_id            INTEGER NOT NULL,
      isteyen_calisan_id  INTEGER REFERENCES calisanlar(id) ON DELETE SET NULL,
      neden               TEXT,
      durum               TEXT NOT NULL DEFAULT 'beklemede' CHECK (durum IN ('beklemede', 'onaylandi', 'reddedildi', 'kullanildi')),
      created_at          TIMESTAMP DEFAULT NOW(),
      karar_tarihi        TIMESTAMP
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS kart_yazma_talepleri_tek_bekleyen ON kart_yazma_talepleri (tip, hedef_id) WHERE durum = 'beklemede'`,
  ];

  for (const sql of migrations) {
    try {
      await pool.query(sql);
      console.log('OK:', sql.trim().slice(0, 60));
    } catch (err) {
      console.error('HATA:', err.message);
    }
  }
  await pool.end();
  console.log('\nMigration tamamlandı.');
}

migrate();
