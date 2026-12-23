#!/bin/bash
# fayozov.uz domen kuzatuvchisi (2026-12-01). cron har 5 daqiqada ishga tushiradi (/etc/cron.d/fayozov-domain).
#
# Bot (bot.js checkSite) domenga o'tishni o'zi qiladi — bu skript faqat haqiqiy SSL sertifikatini oladi:
# Cloudflare SSL «Full (strict)» rejimida o'zi imzolagan sertifikat bilan sayt 526 beradi. DNS eskiz.uz dan
# boshqa joyga (Cloudflare) o'tgach Let's Encrypt (webroot, http-01) sertifikati olinadi, nginx unga o'tkaziladi,
# adminga Telegram xabar yuboriladi va cron o'zini o'chiradi. Urinish ko'pi bilan 30 daqiqada bir (LE limiti).
# Log: /var/log/fayozov-domain.log
set -u
D=fayozov.uz
DIR=/var/www/fayozov.uz
LOG=/var/log/fayozov-domain.log
STAMP=/var/tmp/fayozov-domain.try
NGX=/etc/nginx/sites-available/fayozov.uz
LE=/etc/letsencrypt/live/$D
log() { echo "$(date '+%F %T') $*" >> "$LOG"; }
notify() {
  local tok admins
  tok=$(grep -m1 '^BOT_TOKEN=' "$DIR/.env" | cut -d= -f2-)
  admins=$(grep -m1 '^ADMIN_IDS=' "$DIR/.env" | cut -d= -f2- | tr ',' ' ')
  for a in $admins; do
    curl -s -m 15 -o /dev/null "https://api.telegram.org/bot$tok/sendMessage" \
      --data-urlencode "chat_id=$a" --data-urlencode "text=$1" >/dev/null 2>&1
  done
}
done_() { rm -f /etc/cron.d/fayozov-domain "$STAMP"; log "tayyor — cron o'chirildi"; exit 0; }

# Sertifikat allaqachon bor va nginx unga o'tgan — ish tugagan
if grep -q "$LE/fullchain.pem" "$NGX" 2>/dev/null; then done_; fi

A=$(dig +short A "$D" @1.1.1.1 | tr '\n' ' ')
NS=$(dig +short NS "$D" @1.1.1.1 | tr '\n' ' ')
if [ -z "$A" ] || echo "$NS" | grep -qi 'eskiz'; then exit 0; fi   # DNS hali o'tmagan — jim kutamiz

CODE=$(curl -s -m 15 -o /dev/null -w '%{http_code}' "https://$D/__fz")
# 30 daqiqada bir martadan ko'p urinmaymiz
if [ -f "$STAMP" ] && [ $(( $(date +%s) - $(stat -c %Y "$STAMP") )) -lt 1800 ]; then exit 0; fi
touch "$STAMP"
log "DNS o'tdi (NS: $NS A: $A), https://$D/__fz → $CODE — Let's Encrypt sertifikati so'ralmoqda"

if [ ! -f "$LE/fullchain.pem" ]; then
  if ! certbot certonly --webroot -w /var/www/letsencrypt -d "$D" -d "www.$D" \
      --non-interactive --agree-tos --register-unsafely-without-email --keep-until-expiring \
      --deploy-hook "systemctl reload nginx" >> "$LOG" 2>&1; then
    log "certbot muvaffaqiyatsiz (https kodi $CODE) — 30 daqiqadan keyin yana"
    exit 0
  fi
fi

cp "$NGX" "/var/tmp/fayozov.uz.nginx.bak"
sed -i "s|/etc/nginx/ssl/$D.crt|$LE/fullchain.pem|; s|/etc/nginx/ssl/$D.key|$LE/privkey.pem|" "$NGX"
if nginx -t >> "$LOG" 2>&1; then
  systemctl reload nginx
  log "nginx Let's Encrypt sertifikatiga o'tdi"
  notify "🔒 fayozov.uz uchun haqiqiy SSL sertifikati (Let's Encrypt) o'rnatildi. Cloudflare'da SSL rejimi «Full» yoki «Full (strict)» bo'lishi mumkin."
  done_
else
  cp "/var/tmp/fayozov.uz.nginx.bak" "$NGX"
  log "nginx -t xato — eski konfiguratsiya qaytarildi"
fi
