# Dünya Hızlı ve Yıldırım Satranç Şampiyonası 2026 · canlı takip

İstanbul'daki şampiyonayı (26–30 Aralık 2026) Türkçe yayınla yan yana izlemek için hazırlanmış, bağımsız bir hayran
sitesi. Kasım ve Aralık 2026'daki Gukesh – Sindarov maçının sayfası da duruyor: `?tour=qfkdt8mn`, ya da maçın
bir oyununa giden eski bağlantılar (`?parti=3&hamle=24`).

## Çok masalı turnuvada

- **Kesintisiz yayın.** Tahta, Oyunlar, Türk oyuncular, Favoriler, Sıralama ve Program arasında geçerken yayın devam eder.
- **Sıralama.** Hızlı ve yıldırımda açık ve kadınlar için Chess-Results'ın yayımladığı son tur sıralaması ve eşitlik bozma sırası gösterilir. Canlı puan, bu toplama yalnızca sonraki turlarda biten oyunları ekler. Eşit puanlılar canlı listede aynı sıradadır. Resmî liste henüz gelmediyse yayındaki oyunlar kullanılır. Eksik tur varken geçici sıra verilmez.
- **Oyuncu puanları.** Tahtada ve oyun listesinde adın yanındaki yeşil sayı o turdaki toplam puandır. Oyun sürerken yalnız biten oyunlar sayılır. Eski bir oyunu açtığında sonraki turların puanları eklenmez. Kesinleşmeyen veya gizlenen puan gösterilmez.
- **Oyuncu sonuçları.** Tahtada veya eşleşmelerde oyuncunun adına dokun. Açılan pencerede her tur için rakibin adını ve Elo puanını, taş rengini, masa numarasını ve sonucu görebilirsin. Elo puanı oyunun kaydından alınır. Kayıtta yoksa aynı turnuvanın puan tablosu veya başlangıç listesi kullanılır. Bir oyuna dokununca tahtada açılır. Pencereyi kapatırsan kaldığın konuma dönersin. Tüm turlar için Sıralama'dan oyuncuyu seç.
- **Program.** Beş günlük [FIDE programı](https://worldrapidandblitz.fide.com/schedule) İstanbul saatine göre gösterilir. İlgili turnuvanın yayımlanmış turuna dokunarak eşleşmeleri açabilirsin.
- **Türk oyuncular:** iki turnuvadaki bütün Türk oyuncular ve o turdaki masaları tek yerde.
- **Oyunlar:** turnuva, tur ve masa seçimi; küçük tahtalar ya da liste; oyuncu arama; yalnızca süren oyunlar.
- **Favoriler:** en çok 16 oyuncu. Yıldızlar bu tarayıcıda saklanır, ertesi gün de durur. Arama Türkçe harf, büyük küçük harf ve ad soyad sırası aramaz: "yagiz", "gurel ediz", "nepo".
- **Hızlı geçiş:** üst çubuğun altındaki sırada takip ettiğin oyunlar durur; puan ve saat orada görünür, tek dokunuşla o oyuna geçersin.
- **Uyarılar:** başka bir oyunu izlerken bir favorinin oyunu dönerse sağ altta küçük bir not çıkar. 30 saniyede en çok bir not gelir, kendi kaybolur, Favoriler'den ya da Ayarlar'dan kapatılır. Duraklattığın oyunlar için uyarı çıkmaz.
- **Kendi takip eder:** yeni tur başlayınca izlediğin oyuncunun yeni masasına geçmeyi önerir. Yayın gün içinde kanalın canlı yayınıdır, günler arasında son yayının kaydı.

Güncelleme için tarih ve saatler `src/lib/programme.ts`, resmî turnuva numaraları `api/standings.js` ve `src/usePublished.ts` içindedir. Sıralama iki dakika önbellekte kalır.

Yıllık bakım: turnuvanın Lichess kimliği ve başlangıç günü `src/config.ts` içinde (`EVENT_TOUR_ID`, `EVENT_STARTS_AT`);
başlangıç listeleri `scripts/build-roster.mjs` ile kurulur. Bir önceki yılın turnuvasıyla denemek için `?tour=eh5vhBX4`.

## Özellikler

- **Canlı tahta:** hamleler Lichess yayınının push akışından gelir (anahtar ve sunucu gerekmez). Hamle sırası kimdeyse onun saatinin yanında, o hamlede düşündüğü süre ileri doğru sayar.
- **Yayın paneli:** Chess.com Türkçe, Chess.com (EN) ve FIDE YouTube yayınları açılır listeden seçilir. Videonun altındaki küçük çubuğu sürükleyerek videoya ya da altındaki panele (Stockfish ve hamleler) daha çok yer verebilirsin; video, sütunun genişliğinin izin verdiği kadar büyür. Altındaki panel küçülmez: Stockfish hatları ve hamleler hep görünür, pencere kısaysa sağ taraf aşağı doğru uzar ve sayfa kayar; tahta kayarken yerinde kalır. Çift tıklayınca otomatiğe döner. Geniş ekranda soldaki bölümü yanındaki küçük okla kapatabilirsin; tahta ve video o yeri alır, kapatılan bölümün içeriği sekmelere geçer.
- **Stockfish:** önce Lichess bulut değerlendirmesi, bulunamazsa tarayıcıda çalışan Stockfish. Yayının altındaki ilk sekme Stockfish'tir ve açık gelir: üstte hatlar, altında oyunun hamleleri (numara, Beyaz, Siyah) durur; her hatta puan, oynayacağı hamle ve devamı görünür. Kazanma şansı tahtanın solundadır. İyi hamle sayısı bire ya da ikiye indiğinde hangileri olduğunu ve sıradaki seçeneğin neye mal olacağını söyler.
- **Türkçe notasyon:** Ş V K F A (İngilizce notasyona geçilebilir).
- **Spoilersız izleme:** tahtayı duraklat, sonra hamle hamle ya da otomatik oynatarak yetiş; sonuç, skor ve yayın gizli kalır.
- **Benzer oyunlar:** pozisyonun usta oyunlarında kaç kez oynandığı, yenilik hamlesi ve önceki oyunların devamını tahtada önizleme.
- **Grafikler:** değerlendirme grafiği, kritik anlar ve hamle süreleri. Hamle süreleri yayındaki gerçek saat verisinden hesaplanır; süresi bilinmeyen hamle için çubuk çizilmez, tahmin de yürütülmez.
- **Kim kazanır?** Kazanma, beraberlik ve kaybetme yüzdeleri bir formülden değil, gerçek oyunlardan gelir: 2600 ve üstü oyuncuların 8.754 klasik oyununda aynı değerlendirmedeki konumların nasıl bittiğine bakılır. Dört piyon öndeki taraf bu yüzden yüzde 100 değil, yüzde 93 civarında görünür ([docs/WIN-CHANCE.md](docs/WIN-CHANCE.md)). Bir taraf kazanıyorsa Stockfish kartı bunu oyuncunun adıyla söyler. Hamle kalitesi (yanlışlık, hata, büyük hata) de gösterilir.

- **Tahtada kendi hamlelerin:** ana tahtada, canlı konumdan ya da önceki bir hamleden, kurallı her hamleyi deneyebilirsin. Motor senin konumunu izler, oyun arkada devam eder. "Canlı konuma dön", son hamle düğmesi ya da yukarı ok seni canlı konuma geri getirir.
- **Hamleyi tahmin et:** tahmin modu tahtanın solundaki kartta durur (dar ekranda Tahmin sekmesinde): sıradaki hamleyi listeden seç ya da yaz; hamle oynanınca tuttu mu görürsün. Tahtada yaptığın hamleler analizdir, tahmin sayılmaz. Tahmin edene kadar o karttaki usta ve motor bilgileri gizlenir. Bu bilgiler iki ayrı şeydir: usta oyunlarında o pozisyonda neyin kaç kez oynandığı ve motorun en güçlü bulduğu hamleler. İkisi de olasılık değildir.
- **Model tahmini (yalnızca maç sayfasında):** tahtanın altında sitenin kendi modeli, sıradaki oyuncunun en olası bulduğu üç hamleyi yüzdeleriyle, geri kalanını "Diğer hamleler" olarak gösterir; dördü birlikte 100 eder. Payı yüzde birin altında kalan hamle "0" değil "<1 %" olarak yazılır. Model dört şeye bakar: hamlenin tahtadaki özellikleri, 2600 ve üstü oyuncuların 10.761 klasik oyununda o konumda ne oynandığı (açılış teorisi, ilk 12 hamle), oyuncunun kendi oyunları (bu maçın önceki oyunları dahil) ve Stockfish'in o hamle hakkında ne dediği. Stockfish'in kötü bulduğu ya da hiç listelemediği hamlenin payı çok düşer; ne kadar düşeceği iki oyuncunun 2025 oyunlarından ölçüldü. 2026'nın ilk sekiz ayındaki 83 oyunun 4.240 hamlesinde ilk tercihi yüzde 58, ilk üç tercihi yüzde 86 tuttu; Stockfish'siz sürümde yüzde 37 ve yüzde 61 idi. Stockfish kapalıysa kart Stockfish'siz tahmini gösterir. Maçta geride ya da önde olmanın hamlelere etkisi Dünya Kupası'nın iki oyunluk eşleşmelerinden ölçüldü; çok küçük çıktı. Tahmin modu açık olsa da hemen görünür.
- **Tahtayı çevir ve paylaş:** tahtanın yanında boş yer varsa iki düğme orada, küçük bir bölmede durur; yer yoksa tahtanın altındadır. Paylaş düğmesi ekrandaki oyunun o hamlesine giden bağlantıyı kopyalar (maçta `?parti=3&hamle=24`, turnuvada turun ve oyunun Lichess kimliğiyle `?oyun=…&hamle=24`). Bağlantıda bunlardan başka hiçbir şey olmaz. Tarayıcı kopyalamaya izin vermezse bağlantı seçili olarak gösterilir, elle kopyalarsın. Maçta aynı turda birden çok tahta olan günlerde (eşitlik bozma) bağlantı hangi tahtayı gösterdiğini söyleyemeyeceği için düğme gösterilmez.
- **Maçı kendi takip eder:** yeni oyun başlayınca kısa bir duyurudan sonra o oyuna geçer (sen tahtada kendi hamlelerine bakarken geçmez); her günün yayınını kanalın canlı yayın listesinden kendi bulur. Üstteki şeritte maç skoru ve her oyun için bir kare vardır; tüm oyunların listesi bir düğme uzaklıktadır.
- **Klavye:** ← ve → hamle hamle ilerler, ↑ ya da End canlı konuma döner, Home ilk konuma gider, F tahtayı çevirir. Videoya tıkladıktan sonra tahtaya ya da sayfada herhangi bir yere tıklaman yeter, ok tuşları yine tahtayı oynatır.

## İstatistik

Site, hangi özelliklerin kullanıldığını görmek için çerezsiz ve anonim istatistik tutabilir (PostHog, AB sunucuları).
`VITE_POSTHOG_KEY` tanımlı değilse hiçbir şey yüklenmez ve gönderilmez. Kurulum, gönderilen olaylar ve gizlilik ayrıntıları:
[docs/ANALYTICS.md](docs/ANALYTICS.md).

## Testler

```bash
npm test
```

Tarayıcıda elle çalıştırılan denemeler `tests/e2e/` altında, sonuçları [docs/TEST-EVIDENCE.md](docs/TEST-EVIDENCE.md) içinde.
Barındırma ve `ozgurakanay.com/satranc/` sayfası: [docs/INTEGRATION.md](docs/INTEGRATION.md).
Tahmin panelinin ne gösterip ne göstermediği: [docs/PREDICTION.md](docs/PREDICTION.md).
Model tahmini, verisi, yöntemi ve sınırları: [docs/PREDICTOR.md](docs/PREDICTOR.md); ölçümlerin tamamı: [docs/PREDICTOR-V3-REPORT.md](docs/PREDICTOR-V3-REPORT.md) ve bir önceki sürüm için [docs/PREDICTOR-REPORT.md](docs/PREDICTOR-REPORT.md); ölçümden önce yazılan plan: [docs/PREDICTOR-V2-PROTOCOL.md](docs/PREDICTOR-V2-PROTOCOL.md). Modeli yeniden kurmak için önce `node scripts/train-predictor.mjs`, sonra `node scripts/train-predictor.mjs --final` (ikisi yaklaşık 16 dakika). Yalnızca kayıtlı seçimden ölçmek için `node scripts/train-predictor.mjs --measure-frozen` (bir dakikadan az).
Tasarım yönü: [.impeccable.md](.impeccable.md).
Canlı akış, Lichess'in istek sınırları ve reddedilen bağlantılar için öneri: [docs/LIVE-FEED.md](docs/LIVE-FEED.md).

## Geliştirme

```bash
npm install
npm run dev
```

```bash
npm run build
```

Başka bir Lichess yayınında denemek için adrese `?tour=<turnuvaId>&round=<turId>` eklenebilir.

## Veri ve lisans

Hamleler ve saatler [Lichess Broadcast API](https://lichess.org/api#tag/Broadcasts) üzerinden gelir.
Tahta [chessground](https://github.com/lichess-org/chessground), kurallar
[chessops](https://github.com/niklasf/chessops), motor [Stockfish.js](https://github.com/nmrugg/stockfish.js).
Bu bileşenler GPL-3.0 lisanslı olduğu için proje de GPL-3.0-or-later ile yayımlanır.
Başlıktaki yazı tipi [Fraunces](https://github.com/undercasetype/Fraunces)'tir (SIL Open Font License 1.1);
dosyaları sitenin kendisinden yüklenir. Üst çubuktaki at simgesi bu site için çizildi.

FIDE, Chess.com veya Lichess ile bir bağlantısı yoktur.
