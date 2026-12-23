# Fayozov UC: bot va sayt

@FayozovUc_Bot va https://fayozov.uz. Ikkalasi bitta jarayon: `bot.js` botni yuritadi va `site.js` orqali saytni `127.0.0.1:3701` da ochadi.

- UC avtomatik yetkaziladi (Kokos Activator kodlari orqali).
- Korea UC, Prime Plus, Growth Pack, Populyarnost, 10 Lvl Clan: admin orqali.
- Balans: karta o'tkazmasi + chek rasmi, admin tasdiqlaydi.

| Joy | Nima |
|---|---|
| `bot.js` | Bot, buyurtmalar, balans, admin panel, baza jadvallari |
| `site.js` | Sayt serveri, kirish, API |
| `web/` | Saytning ko'rinishi |
| `img/`, `art/` | Bot rasmlari va banner manbasi |
| `deploy/` | nginx sozlamasi, eski domen kuzatuvchisi (`domain-watch.sh`, yangi serverda kerak emas) |

## Yangi serverga qo'yish

Kerak: Node.js 20+, MySQL 8, nginx, pm2.

**1. Kod**

```bash
git clone https://github.com/SAFAROV-SH/fayozov-uc.git /var/www/fayozov.uz
cd /var/www/fayozov.uz
npm ci
```

**2. Baza** (parolni o'zingiz o'ylab toping)

```sql
CREATE DATABASE fayozovuc CHARACTER SET utf8mb4;
CREATE USER 'fayozovuc'@'localhost' IDENTIFIED BY 'PAROL';
GRANT ALL ON fayozovuc.* TO 'fayozovuc'@'localhost';
```

Jadvallarni bot o'zi yaratadi. Eski ma'lumot (foydalanuvchilar, narxlar, /start posti) kerak bo'lsa, eski serverdan olingan nusxani yuklang: `mysql fayozovuc < fayozovuc.sql`.

**3. Sozlama**

```bash
cp .env.example .env && chmod 600 .env && nano .env
```

`BOT_TOKEN`, `KOKOS_KEY`, `ADMIN_IDS` eski serverdagi `.env` dan, `DB_PASS` esa 2-qadamdagi parol.

**4. Eski serverdagi botni to'xtating**, keyin yangisini yoqing. Bitta token bilan ikki bot birga ishlay olmaydi (`409 Conflict`).

```bash
pm2 stop FayozovUC && pm2 save                  # ESKI serverda
pm2 start bot.js --name FayozovUC && pm2 save   # YANGI serverda
pm2 logs FayozovUC                              # "@FayozovUc_Bot ishga tushdi"
```

**5. Domen va nginx**

```bash
mkdir -p /etc/nginx/ssl /var/www/letsencrypt
openssl req -x509 -nodes -newkey rsa:2048 -days 3650 -subj "/CN=fayozov.uz" \
  -keyout /etc/nginx/ssl/fayozov.uz.key -out /etc/nginx/ssl/fayozov.uz.crt
cp deploy/nginx.conf /etc/nginx/sites-available/fayozov.uz
ln -s /etc/nginx/sites-available/fayozov.uz /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
```

Cloudflare'da `fayozov.uz` va `www` A yozuvlarini yangi server IP'siga o'zgartiring, SSL rejimi «Full». «Full (strict)» uchun haqiqiy sertifikat (certbot) kerak.

**6. Tekshirish**

`curl https://fayozov.uz/__fz` va `curl http://127.0.0.1:3701/__fz` bir xil javob berishi kerak. Bot buni har 2 daqiqada o'zi tekshiradi: mos kelmaguncha «Saytni ochish» tugmasi eski `giftol.uz/fayozovuc/` manziliga olib boradi, shuning uchun DNS'ni darhol o'zgartiring. Keyin botda /start bosib, saytga kirib ko'ring.

## Eslatma

- Qayta ishga tushirishdan oldin yuborilayotgan buyurtma yo'qligini tekshiring: `SELECT id FROM orders WHERE status = 'processing'`.
- Onlayn to'lov (WLCM) bu kodga hali qo'shilmagan. Ulash qo'llanmasi: https://github.com/SAFAROV-SH/wlcm-ulash
