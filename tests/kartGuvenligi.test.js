require('dotenv').config();
const request = require('supertest');
const bcrypt = require('bcrypt');
const app = require('../app');
const { pool } = require('../db');
const { calisanTokenUret, firmaTokenUret } = require('../utils/jwt');
const { koordinatMetniOku, koordinatDogrula, mesafeMetre, konumKarsilastir } = require('../utils/konum');

describe('utils/konum', () => {
  test('koordinat metni okunur, bozuk değer null döner', () => {
    expect(koordinatMetniOku(' 41.0082, 28.9784 ')).toEqual({ lat: 41.0082, lng: 28.9784 });
    ['', 'Kadıköy', '41.0082', '95, 20', '41,0082, 28,9784', undefined].forEach(m => expect(koordinatMetniOku(m)).toBeNull());
    expect(koordinatDogrula('abc', '28')).toBeNull();
    expect(koordinatDogrula(0, 0)).toBeNull();
  });

  test('mesafe ve durum hesaplanır', () => {
    // 0,001 derece enlem yaklaşık 111 metredir
    expect(mesafeMetre({ lat: 41, lng: 29 }, { lat: 41.001, lng: 29 })).toBe(111);
    const eczane = { lat: 41, lng: 29 };
    expect(konumKarsilastir({ lat: 41.001, lng: 29 }, eczane)).toMatchObject({ durum: 'uygun', mesafe: 111 });
    expect(konumKarsilastir({ lat: 41.01, lng: 29 }, eczane).durum).toBe('uzak');
    expect(konumKarsilastir({ lat: null, lng: null }, eczane)).toMatchObject({ durum: 'konum_yok', mesafe: null });
    expect(konumKarsilastir({ lat: 41, lng: 29 }, { lat: null, lng: null }).durum).toBe('eczane_konumu_yok');
  });
});

describe('Okutma bağlantısı ve onaylı kopyalama', () => {
  let firmaId, digerId, calisanId, digerCalisanId, eczaneId, eczane2Id, agent, sahaAgent, token, firmaToken;
  const api = (yol, govde, t = token) => request(app).post('/api/mobil' + yol).set('Authorization', `Bearer ${t}`).send(govde);
  const ayar = (kolon, deger) => pool.query(`UPDATE firmalar SET ${kolon}=$1 WHERE id=$2`, [deger, firmaId]);

  beforeAll(async () => {
    const hash = await bcrypt.hash('test1234', 4);
    const firma = async (slug) => (await pool.query(
      `INSERT INTO firmalar (ad, slug, yetkili_email, yetkili_sifre_hash, paket) VALUES ($1, $1, $2, $3, 'kurumsal') RETURNING id`,
      [slug, slug + '@example.com', hash])).rows[0].id;
    const calisan = async (f, slug) => (await pool.query(
      `INSERT INTO calisanlar (firma_id, ad, soyad, slug, durum) VALUES ($1, 'Kg', 'Mümessil', $2, 'aktif') RETURNING id`, [f, slug])).rows[0].id;
    firmaId = await firma('kg-firma'); digerId = await firma('kg-diger');
    calisanId = await calisan(firmaId, 'kg-c1'); digerCalisanId = await calisan(firmaId, 'kg-c2');
    const eczane = async (ad, kod) => (await pool.query(
      `INSERT INTO eczaneler (firma_id, ad, kod, lat, lng) VALUES ($1, $2, $3, 41, 29) RETURNING id`, [firmaId, ad, kod])).rows[0].id;
    eczaneId = await eczane('KG Eczane', 'kgkod001'); eczane2Id = await eczane('KG İkinci', 'kgkod002');
    await pool.query(
      `INSERT INTO firma_kullanicilari (firma_id, ad, email, sifre_hash, rol) VALUES ($1, 'Saha', 'kg-saha@example.com', $2, 'sadece_saha')`, [firmaId, hash]);
    token = calisanTokenUret(calisanId); firmaToken = firmaTokenUret(firmaId);
    agent = request.agent(app);
    await agent.post('/giris').send({ giris_bilgisi: 'kg-firma@example.com', sifre: 'test1234' });
    sahaAgent = request.agent(app);
    await sahaAgent.post('/giris').send({ giris_bilgisi: 'kg-saha@example.com', sifre: 'test1234' });
  });
  afterAll(() => pool.query('DELETE FROM firmalar WHERE id = ANY($1)', [[firmaId, digerId]]));

  test('token bir kez geçer; aynı anda gelen iki istekten biri kayıt açar', async () => {
    const b = await api('/okutma-baglantisi', { eczane_kod: 'kgkod001' });
    expect(b.statusCode).toBe(201);
    const govde = { okutma_token: b.body.okutma_token, lat: 41.001, lng: 29 };
    const sonuclar = await Promise.all([api('/ziyaret-kaydet', govde), api('/ziyaret-kaydet', govde)]);
    expect(sonuclar.map(r => r.statusCode).sort()).toEqual([201, 409]);
    expect(sonuclar.find(r => r.statusCode === 201).body).toMatchObject({ konum_durumu: 'uygun', mesafe_metre: 111 });
    const z = await pool.query('SELECT tek_kullanimlik FROM ziyaretler WHERE eczane_id=$1', [eczaneId]);
    expect(z.rows).toEqual([{ tek_kullanimlik: true }]);
  });

  test('başkasının, başka eczanenin ve süresi dolan token reddedilir', async () => {
    const okutma_token = (await api('/okutma-baglantisi', { eczane_kod: 'kgkod001' })).body.okutma_token;
    expect((await api('/ziyaret-kaydet', { okutma_token }, calisanTokenUret(digerCalisanId))).statusCode).toBe(409);
    expect((await api('/ziyaret-kaydet', { okutma_token, eczane_kod: 'kgkod002' })).statusCode).toBe(409);
    await pool.query("UPDATE okutma_baglantilari SET son_gecerlilik = NOW() - INTERVAL '1 second' WHERE calisan_id=$1", [calisanId]);
    expect((await api('/ziyaret-kaydet', { okutma_token })).statusCode).toBe(409);
  });

  test('zorunlu değilken eski uygulama çalışır, zorunluyken reddedilir', async () => {
    const eski = await api('/ziyaret-kaydet', { eczane_kod: 'kgkod001', lat: 'abc', lng: '29' });
    expect(eski.statusCode).toBe(201);
    expect(eski.body.konum_durumu).toBe('konum_yok');
    await ayar('okutma_baglantisi_zorunlu', true);
    expect((await api('/ziyaret-kaydet', { eczane_kod: 'kgkod001' })).statusCode).toBe(409);
    await ayar('okutma_baglantisi_zorunlu', false);
  });

  test('onaylı kopyalama: talep, onay, tek yazım', async () => {
    await ayar('kart_kopyalama_onayli', true);
    const kart = { tip: 'musteri', id: eczaneId };
    expect((await api('/kart-yazma-izni', kart)).body.izin).toBe(true);
    expect((await api('/kart-yazildi', { ...kart, kilitli: false })).statusCode).toBe(200);
    // İlk yazımın ardından kilitleme onay istemez
    expect((await api('/kart-yazildi', { ...kart, kilitli: true })).statusCode).toBe(200);
    expect((await api('/kart-yazma-izni', kart)).body).toMatchObject({ izin: false, talep_durumu: null });
    expect((await api('/kart-yazildi', kart)).statusCode).toBe(409);
    const talep = await api('/kart-yazma-talebi', { ...kart, neden: 'Kart kırıldı' });
    expect(talep.body).toMatchObject({ izin: false, talep_durumu: 'beklemede' });

    expect((await agent.get('/?tab=raf')).text).toContain('Kart kırıldı');
    expect((await sahaAgent.get('/?tab=raf')).text).not.toContain('Kart kırıldı');
    const id = (await pool.query('SELECT id FROM kart_yazma_talepleri WHERE firma_id=$1', [firmaId])).rows[0].id;
    const durum = async () => (await pool.query('SELECT durum FROM kart_yazma_talepleri WHERE id=$1', [id])).rows[0].durum;
    await sahaAgent.post(`/kurumsal/kart-talebi/${id}/onayla`);
    expect(await durum()).toBe('beklemede');
    await agent.post(`/kurumsal/kart-talebi/${id}/onayla`);
    expect(await durum()).toBe('onaylandi');

    expect((await api('/kart-yazma-izni', kart)).body.izin).toBe(true);
    expect((await api('/kart-yazildi', kart)).statusCode).toBe(200);
    expect(await durum()).toBe('kullanildi');
    expect((await api('/kart-yazma-izni', kart)).body.izin).toBe(false);
  });

  test('saha rolü yazıldı işaretini kaldırarak onayı atlatamaz; firma yetkilisi onaysız yazar', async () => {
    const yazildi = async () => (await pool.query('SELECT musteri_karta_yazildi y FROM eczaneler WHERE id=$1', [eczaneId])).rows[0].y;
    await sahaAgent.post(`/kurumsal/eczane/${eczaneId}/kart-isaretle`).send({ tip: 'musteri', yazildi: 'false' });
    expect(await yazildi()).toBe(true);
    expect((await api('/kart-yazma-izni', { tip: 'musteri', id: eczaneId }, firmaToken)).body.izin).toBe(true);
    expect((await api('/kart-yazma-izni', { tip: 'musteri', id: eczaneId }, firmaTokenUret(digerId))).statusCode).toBe(403);
  });

  test('panel: konum kaydedilir, bozuk konum mevcut değeri silmez, ayarlar ve saha sekmesi görünür', async () => {
    const konum = async () => (await pool.query('SELECT lat, lng FROM eczaneler WHERE id=$1', [eczane2Id])).rows[0];
    await agent.post(`/kurumsal/eczane/${eczane2Id}/konum`).send({ konum: '39.9, 32.8' });
    expect(await konum()).toEqual({ lat: 39.9, lng: 32.8 });
    await agent.post(`/kurumsal/eczane/${eczane2Id}/konum`).send({ konum: 'Çankaya' });
    expect(await konum()).toEqual({ lat: 39.9, lng: 32.8 });
    await agent.post('/kurumsal/kart-guvenligi').send({ okutma_baglantisi_zorunlu: 'true' });
    const f = await pool.query('SELECT okutma_baglantisi_zorunlu z, kart_kopyalama_onayli k FROM firmalar WHERE id=$1', [firmaId]);
    expect(f.rows[0]).toEqual({ z: true, k: false });
    const saha = await agent.get('/?tab=saha');
    expect(saha.text).toContain('Konum kontrolü');
    expect(saha.text).toContain('111 m');
    expect((await agent.get('/kurumsal/ziyaretler-excel')).statusCode).toBe(200);
    expect((await agent.get('/kurumsal/rapor-excel')).statusCode).toBe(200);
  });
});
