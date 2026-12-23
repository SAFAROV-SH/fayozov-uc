// Fayozov UC sayti — GiftOl dizaynida, kutubxonasiz, ikonkalar Font Awesome. API: api/* (cookie sessiya, POST'da x-fz: 1)
// Sahifalar: home (bosh menyu) · uc · bal (hisobim) · ord (buyurtmalar) · hist (tarix). Pastki menyu: Bosh menyu, Hisobim, Buyurtmalar.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var S = { me: null, packs: [], services: [], bot: 'FayozovUc_Bot', page: 'home', prev: 'home' };
  var num = function (n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };
  var som = function (n) { return num(n) + " so'm"; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var fa = function (name, cls) { return '<i class="fa-solid fa-' + name + (cls ? ' ' + cls : '') + '"></i>'; };
  var TIERS = [120, 240, 445, 720, 900]; // GiftOl'dagi kabi
  var ucImg = function (uc) { return 'img/uc/' + (TIERS.filter(function (t) { return uc > t; }).length + 1) + '.webp'; };
  // Xizmat ikonkasi va rangi (Font Awesome); nomdagi emoji saytda ko'rsatilmaydi
  var SVC = { korea: ['won-sign', 'red'], prime: ['crown', 'gold'], growth: ['arrow-trend-up', 'green'], pop: ['fire', 'orange'], clan: ['shield-halved', 'purple'] };
  var svcIcon = function (key) { return SVC[key] || ['screwdriver-wrench', 'blue']; };
  var svcName = function (s) { return String(s.name || '').replace(/^[^\p{L}\p{N}]+/u, ''); };

  function api(path, body, raw) {
    var opt = { credentials: 'same-origin', headers: {} };
    if (body) { opt.method = 'POST'; opt.headers['x-fz'] = '1'; if (raw) opt.body = body; else { opt.headers['content-type'] = 'application/json'; opt.body = JSON.stringify(body); } }
    return fetch('api/' + path, opt).then(function (r) {
      return r.json().catch(function () { return { error: "Server bilan aloqa yo'q" }; }).then(function (j) {
        if (r.status === 401) { showLogin(j.login); throw new Error(''); }
        if (!r.ok || j.error) { var e = new Error(j.error || 'Xatolik'); e.code = j.code; throw e; }
        return j;
      });
    });
  }
  var tt;
  function toast(msg, kind) {
    var ic = kind === 'err' ? fa('circle-exclamation') : kind === 'ok' ? fa('circle-check') : '';
    $('toast').innerHTML = '<div class="toast glass ' + (kind || '') + '">' + ic + ' ' + esc(msg) + '</div>';
    clearTimeout(tt); tt = setTimeout(function () { $('toast').innerHTML = ''; }, 3200);
  }
  function fail(e) { if (e && e.message) toast(e.message, 'err'); }

  // ── Sheet (GiftOl: overlay + pastdan chiqadigan oyna) ──
  var poll;
  function openSheet(html) {
    closeSheet(true);
    var o = document.createElement('div'); o.className = 'overlay'; o.id = 'ov';
    var s = document.createElement('div'); s.className = 'sheet'; s.id = 'sh'; s.innerHTML = '<div class="grip"></div><div id="shb">' + html + '</div>';
    o.onclick = function () { closeSheet(); };
    document.body.appendChild(o); document.body.appendChild(s);
  }
  function closeSheet(now) {
    clearTimeout(poll);
    var o = $('ov'), s = $('sh');
    if (!o) return;
    if (now) { o.remove(); s.remove(); return; }
    o.classList.add('closing'); s.classList.add('closing');
    setTimeout(function () { o.remove(); s.remove(); }, 230);
  }
  var body = function (html) { var b = $('shb'); if (b) b.innerHTML = html; };
  var result = function (kind, icon, title, text) { return '<div class="result"><div class="ic ' + kind + '">' + fa(icon) + '</div><h2>' + title + '</h2><p>' + text + '</p></div>'; };

  // ── Holat va navigatsiya ──
  var PAGES = ['home', 'uc', 'bal', 'ord', 'hist'];
  var TAB = { home: 'home', uc: 'home', bal: 'bal', hist: 'bal', ord: 'ord' };
  // Kirish sahifasi (2026-12-01, GiftOl'dagidek): Telegram Login Widget — bir bosishda kirish (faqat fayozov.uz da), pastida bot orqali kirish
  var widgetDone = false;
  function loginWidget() {
    if (widgetDone) return; widgetDone = true;
    fetch('api/config', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (c) {
      if (c.bot) { $('loginBot').textContent = '@' + c.bot; $('loginBtn').href = 'https://t.me/' + c.bot + '?start=login'; }
      if (!c.widget) return;
      var s = document.createElement('script');
      s.src = 'https://telegram.org/js/telegram-widget.js?22'; s.async = true;
      s.setAttribute('data-telegram-login', c.bot);
      s.setAttribute('data-size', 'large');
      s.setAttribute('data-radius', '14');
      s.setAttribute('data-request-access', 'write');
      s.setAttribute('data-auth-url', location.origin + '/auth');
      $('tgWidget').replaceChildren(s); $('tgWidget').hidden = false;
    }).catch(function () {});
  }
  function showLogin(link) {
    loginWidget();
    if (link) $('loginBtn').href = link;
    $('p-login').hidden = false; $('tabs').hidden = true; $('balBtn').hidden = true; $('backBtn').hidden = true;
    PAGES.forEach(function (p) { $('p-' + p).hidden = true; });
  }
  function go(p) {
    if (p === 'top') return topupSheet(0);
    if (PAGES.indexOf(p) < 0) p = 'home';
    if (p !== S.page) S.prev = S.page;
    S.page = p;
    PAGES.forEach(function (x) { $('p-' + x).hidden = x !== p; });
    [].forEach.call(document.querySelectorAll('.tab'), function (b) { b.classList.toggle('active', b.dataset.p === TAB[p]); });
    $('backBtn').hidden = !(p === 'uc' || p === 'hist');
    $('balBtn').hidden = p === 'home'; // bosh menyuda balans bannerda ko'rinadi
    if (p === 'uc') loadPacks();
    if (p === 'ord') loadOrders();
    if (p === 'bal') loadOrders(true);
    if (p === 'hist') loadHistory();
    window.scrollTo(0, 0);
    history.replaceState(null, '', p === 'home' ? './' : '#' + p);
  }
  function setBal(b) { S.me.user.balance = b; $('bal').textContent = som(b); $('bal2').innerHTML = $('bcBal').innerHTML = num(b) + " <small>so'm</small>"; }
  function refreshMe() {
    return api('me').then(function (j) {
      S.me = j; setBal(j.user.balance);
      $('pend').hidden = !j.pending.n; $('pendT').textContent = j.pending.n + ' ta chek tekshirilmoqda · ' + som(j.pending.sum);
      // Banner: ID, buyurtmalar soni; o'ng chip — tekshirilayotgan chek bo'lsa summasi, bo'lmasa Tarix
      $('bcId').textContent = j.user.id; $('bcOrd').textContent = num(j.orders) + ' ta';
      var side = $('bcSide');
      if (j.pending.n) { side.dataset.go = 'bal'; side.innerHTML = fa('hourglass-half') + som(j.pending.sum) + ' kutilmoqda'; }
      else { side.dataset.go = 'hist'; side.innerHTML = fa('clock-rotate-left') + 'Tarix'; }
      return j;
    });
  }

  // ── UC ──
  function renderPacks() {
    $('packs').innerHTML = S.packs.map(function (p) {
      return '<div class="uc-card' + (p.ok ? '' : ' off') + '" data-uc="' + p.uc + '">' + (p.ok ? '' : '<span class="soon">Tez orada</span>') +
        '<div class="uc-art"><img src="' + ucImg(p.uc) + '" alt="" loading="lazy" decoding="async"></div>' +
        '<div class="uc-amt">' + num(p.uc) + ' <span>UC</span></div><div class="uc-price">' + som(p.price) + '</div>' +
        '<button class="btn uc-btn">' + (p.ok ? 'Sotib olish' : "Zaxirada yo'q") + '</button></div>';
    }).join('');
  }
  function loadPacks() { return api('packs').then(function (j) { S.packs = j.packs; renderPacks(); }).catch(fail); }
  function ucSheet(p) {
    if (!p.ok) return toast(num(p.uc) + " UC hozir zaxirada yo'q — tez orada qo'shiladi", 'err');
    var last = localStorage.getItem('fz_pid') || '';
    openSheet('<div class="uc-head"><img src="' + ucImg(p.uc) + '" alt=""><div><div class="uc-head-t">' + num(p.uc) + ' UC</div><div class="uc-head-p">' + som(p.price) + '</div></div></div>' +
      '<label class="field"><span>O\'yinchi ID</span><input class="input" id="pid" inputmode="numeric" placeholder="masalan 5123456789" value="' + esc(last) + '" autocomplete="off"></label>' +
      '<div id="nick"></div><div class="foot" style="margin-top:-6px">ID o\'yinda profilingizda, nikingiz ostida yozilgan.</div>' +
      '<div class="summary"><div class="line"><span>Paket</span><b>' + num(p.uc) + ' UC</b></div><div class="line"><span>Balans</span><b>' + som(S.me.user.balance) + '</b></div><div class="line total"><span>Jami</span><b>' + som(p.price) + '</b></div></div>' +
      '<button class="btn gold cta" id="ucGo">ID\'ni tekshirish</button>');
    var checked = null;
    $('pid').addEventListener('input', function () { checked = null; $('nick').innerHTML = ''; $('ucGo').textContent = "ID'ni tekshirish"; });
    $('ucGo').onclick = function () {
      var id = $('pid').value.replace(/\s+/g, ''), b = this;
      if (!/^\d{5,15}$/.test(id)) return toast('ID faqat raqamlardan iborat (5–15 ta)', 'err');
      if (checked !== id) {
        b.disabled = true; b.innerHTML = '<div class="spin"></div>';
        $('nick').innerHTML = '<div class="recipient wait"><div class="spin"></div>Tekshirilmoqda...</div>';
        return api('check', { playerId: id }).then(function (j) {
          checked = id; localStorage.setItem('fz_pid', id);
          $('nick').innerHTML = j.name ? '<div class="recipient">' + fa('user', 'ok') + ' <b>' + esc(j.name) + '</b></div>' : '<div class="recipient wait">Nikni tekshirib bo\'lmadi — ID to\'g\'riligiga ishonch hosil qiling</div>';
          b.textContent = S.me.user.balance >= p.price ? 'Sotib olish · ' + som(p.price) : "Balans yetmaydi — to'ldirish";
        }).catch(function (e) { $('nick').innerHTML = '<div class="recipient err">' + esc(e.message) + '</div>'; b.textContent = "ID'ni tekshirish"; }).then(function () { b.disabled = false; });
      }
      if (S.me.user.balance < p.price) return topupSheet(p.price - S.me.user.balance);
      b.disabled = true; b.innerHTML = '<div class="spin"></div>';
      api('uc', { uc: p.uc, playerId: id }).then(function (j) { setBal(S.me.user.balance - p.price); track(j.order); })
        .catch(function (e) { fail(e); b.disabled = false; b.textContent = 'Sotib olish · ' + som(p.price); if (e.code === 'stock') loadPacks(); });
    };
  }
  function track(id) {
    var view = function (o) {
      var close = '<button class="btn tint" id="okBtn">Yopish</button>';
      if (o.status === 'done') return result('ok', 'check', o.kind === 'uc' ? 'UC yuborildi!' : 'Bajarildi!', o.kind === 'uc' ? num(o.uc) + ' UC → ' + esc(o.player_id) + (o.player_name ? ' (' + esc(o.player_name) + ')' : '') + '<br>O\'yinga kirib tekshiring' : esc(o.title)) + close;
      if (o.status === 'refunded') return result('back', 'rotate-left', 'Bekor qilindi', som(o.refunded) + ' balansingizga qaytarildi. Sababi botda yozildi.') + close;
      if (o.status === 'check' || o.status === 'manual') return result('wait', 'hourglass-half', 'Buyurtma #' + o.id + ' qabul qilindi', (o.kind === 'uc' ? 'Biroz kechikmoqda — admin tekshirmoqda.' : 'Admin tez orada bajaradi.') + ' Natija botda xabar qilinadi.') + close;
      return '<div class="result"><div class="spin big-spin"></div><h2>UC yuborilmoqda...</h2><p>Buyurtma #' + o.id + ' · odatda bir necha soniya</p></div>';
    };
    var tick = function () {
      api('order?id=' + id).then(function (j) {
        body(view(j.order));
        if (j.order.status === 'processing') poll = setTimeout(tick, 2500);
        else { refreshMe(); var ok = $('okBtn'); if (ok) ok.onclick = function () { closeSheet(); }; }
      }).catch(function () { poll = setTimeout(tick, 4000); });
    };
    body(view({ id: id, status: 'processing' })); tick();
  }

  // ── Admin orqali xizmatlar (bosh menyuda kartochkalar) ──
  function loadServices() {
    return api('services').then(function (j) {
      S.services = j.services; S.bot = j.bot || S.bot;
      $('svcs').innerHTML = j.services.length ? j.services.map(function (s) {
        var ic = svcIcon(s.key);
        var min = s.variants.length ? Math.min.apply(null, s.variants.map(function (v) { return v.price; })) : 0;
        return '<button class="svc-card" data-k="' + esc(s.key) + '"><span class="qi ' + ic[1] + '">' + fa(ic[0]) + '</span>' +
          '<span class="t">' + esc(svcName(s)) + '</span><span class="s">' + (min ? som(min) + ' dan' : 'Narxi — admin orqali') + '</span></button>';
      }).join('') : '<div class="empty wide">' + fa('screwdriver-wrench', 'e') + '<br>Xizmatlar tez orada qo\'shiladi</div>';
    }).catch(fail);
  }
  function svcSheet(key) {
    var s = S.services.filter(function (x) { return x.key === key; })[0];
    if (!s) return;
    var ic = svcIcon(key);
    var head = '<div class="detail-head"><div class="qi big ' + ic[1] + '">' + fa(ic[0]) + '</div><div class="t">' + esc(svcName(s)) + '</div></div><p class="svc-info">' + esc(s.info) + '</p>';
    if (!s.variants.length) { // narxi yo'q — bot orqali admin bilan
      return openSheet(head + '<div class="note">Narx va muddatni admin aytadi. Tugmani bosing — botda kerakli ma\'lumotni yozasiz, admin javob beradi.</div>' +
        '<a class="btn tg-btn cta" style="max-width:none" href="https://t.me/' + esc(S.bot) + '?start=svc_' + esc(key) + '"><i class="fa-brands fa-telegram"></i>Telegram orqali buyurtma</a>');
    }
    var sel = s.variants[0];
    openSheet(head + '<div class="plans" id="vars">' + s.variants.map(function (v, n) {
      return '<button class="plan' + (n ? '' : ' on') + '" data-i="' + v.i + '"><span class="radio"></span><span class="m">' + esc(v.name) + '</span><span class="pr">' + som(v.price) + '</span></button>';
    }).join('') + '</div>' +
      '<label class="field mt"><span>' + esc(s.ask) + '</span><textarea class="input" id="det"></textarea></label>' +
      '<div class="summary"><div class="line"><span>Balans</span><b>' + som(S.me.user.balance) + '</b></div><div class="line total"><span>Jami</span><b id="svSum"></b></div></div>' +
      '<button class="btn gold cta" id="svGo"></button>');
    var paint = function () {
      $('svSum').textContent = som(sel.price);
      $('svGo').textContent = S.me.user.balance >= sel.price ? 'Buyurtma berish · ' + som(sel.price) : "Balans yetmaydi — to'ldirish";
    };
    paint();
    $('vars').onclick = function (e) {
      var b = e.target.closest('.plan'); if (!b) return;
      [].forEach.call(this.children, function (x) { x.classList.toggle('on', x === b); });
      sel = s.variants.filter(function (v) { return v.i === Number(b.dataset.i); })[0]; paint();
    };
    $('svGo').onclick = function () {
      if (S.me.user.balance < sel.price) return topupSheet(sel.price - S.me.user.balance);
      var d = $('det').value.trim(), b = this;
      if (!d) return toast("Kerakli ma'lumotni yozing", 'err');
      b.disabled = true; b.innerHTML = '<div class="spin"></div>';
      api('svc', { key: key, i: sel.i, details: d }).then(function (j) { setBal(S.me.user.balance - sel.price); track(j.order); })
        .catch(function (e) { fail(e); b.disabled = false; paint(); });
    };
  }

  // ── Balans (to'ldirish oynasi) ──
  function topupSheet(need) {
    var p = S.me.pay;
    if (!p.card) return openSheet('<div class="detail-head"><div class="t">Balansni to\'ldirish</div></div><div class="note">To\'lov usuli hali sozlanmagan — admin bilan bog\'laning.</div>');
    openSheet('<div class="detail-head"><div class="t">Balansni to\'ldirish</div></div>' +
      '<label class="field"><span>Summa</span><input class="input" id="amt" inputmode="numeric" placeholder="kamida ' + num(p.min) + '" value="' + (need ? num(Math.max(need, p.min)) : '') + '" autocomplete="off"></label>' +
      '<div class="chips" id="amtChips">' + [50000, 100000, 200000, 500000].map(function (a) { return '<button type="button" class="chip" data-a="' + a + '">' + num(a) + '</button>'; }).join('') + '</div>' +
      '<div class="paycard"><div class="l">Shu kartaga o\'tkazing</div><div class="no"><code id="cardNo">' + esc(p.card) + '</code><button class="chip" id="copyCard">' + fa('copy') + ' Nusxa</button></div><div class="l">' + esc(p.name || '') + '</div></div>' +
      '<div class="field mt"><span>To\'lov cheki (skrinshot)</span><label class="file" id="fileBox"><input type="file" id="file" accept="image/*,application/pdf">' + fa('image') + '<span id="fileName">Rasmni tanlang</span></label></div>' +
      '<button class="btn cta" id="topBtn">Chekni yuborish</button><div class="foot center">Admin chekni tasdiqlagach pul balansingizga tushadi va botda xabar keladi.</div>');
    $('amtChips').onclick = function (e) { var b = e.target.closest('button'); if (b) $('amt').value = num(b.dataset.a); };
    $('amt').oninput = function () { var v = this.value.replace(/\D/g, ''); this.value = v ? num(v) : ''; };
    $('copyCard').onclick = function () { var t = p.card.replace(/\s/g, ''); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('Karta raqami nusxalandi', 'ok'); }, function () { toast(t); }); };
    $('file').onchange = function () { var f = this.files[0]; $('fileName').textContent = f ? f.name : 'Rasmni tanlang'; $('fileBox').classList.toggle('has', !!f); };
    $('topBtn').onclick = function () {
      var amt = Number($('amt').value.replace(/\D/g, '')), f = $('file').files[0], b = this;
      if (!(amt >= p.min)) return toast('Summa kamida ' + som(p.min), 'err');
      if (!f) return toast('Chek rasmini tanlang', 'err');
      if (f.size > 8 * 1024 * 1024) return toast('Fayl 8 MB dan katta', 'err');
      var fd = new FormData(); fd.append('amount', String(amt)); fd.append('file', f);
      b.disabled = true; b.innerHTML = '<div class="spin"></div>';
      api('topup', fd, true).then(function () {
        body(result('ok', 'check', 'Chek yuborildi', 'Admin tasdiqlagach ' + som(amt) + ' balansingizga tushadi.') + '<button class="btn tint" id="okBtn">Yopish</button>');
        $('okBtn').onclick = function () { closeSheet(); }; refreshMe(); loadOrders(true);
      }).catch(function (e) { fail(e); b.disabled = false; b.textContent = 'Chekni yuborish'; });
    };
  }

  // ── Buyurtmalar, to'ldirishlar, tarix ──
  var ST = { done: ['done', 'Bajarildi'], processing: ['processing', 'Yuborilmoqda'], check: ['check', 'Tekshirilmoqda'], manual: ['manual', 'Bajarilmoqda'], refunded: ['refunded', 'Qaytarildi'], pending: ['pending', 'Tekshirilmoqda'], ok: ['done', 'Tasdiqlandi'], rejected: ['rejected', 'Rad etildi'] };
  var badge = function (st) { var s = ST[st] || [st, st]; return '<span class="badge b-' + s[0] + '">' + s[1] + '</span>'; };
  var date = function (t) { var d = new Date(t * 1000); return ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + ' ' + d.toTimeString().slice(0, 5); };
  var empty = function (icon, text) { return '<div class="empty">' + fa(icon, 'e') + '<br>' + text + '</div>'; };
  function loadOrders(onlyTops) {
    api('orders').then(function (j) {
      $('tops').innerHTML = j.topups.length ? j.topups.map(function (t) {
        return '<div class="cell"><span class="oi topup">' + fa('credit-card') + '</span><span class="grow"><span class="t">To\'ldirish #' + t.id + '</span><span class="s">' + date(t.created_at) + '</span></span><span class="r"><span class="amt plus">+' + som(t.amount) + '</span>' + badge(t.status) + '</span></div>';
      }).join('') : '<div class="empty">Hali to\'ldirish yo\'q</div>';
      if (onlyTops) return;
      $('orders').innerHTML = j.orders.length ? j.orders.map(function (o) {
        return '<div class="cell"><span class="oi stars"><img class="pic" src="' + (o.kind === 'uc' ? ucImg(o.uc) : 'img/pubg.webp') + '" alt=""></span><span class="grow"><span class="t ellip">' + esc(o.title.replace(/^[^\p{L}\p{N}]+/u, '')) + '</span><span class="s ellip">' +
          (o.player_id ? 'ID ' + esc(o.player_id) + (o.player_name ? ' · ' + esc(o.player_name) : '') : esc(o.details || '')) + ' · ' + date(o.created_at) + '</span></span><span class="r"><span class="amt">' + som(o.price) + '</span>' + badge(o.status) + '</span></div>';
      }).join('') : empty('box-open', 'Hali buyurtma yo\'q');
    }).catch(fail);
  }
  var HR = { topup: ['arrow-down', 'topup', "Balans to'ldirildi"], order: ['bag-shopping', 'out', 'Buyurtma'], refund: ['rotate-left', 'task', 'Qaytarildi'], admin: ['user-shield', 'task', 'Admin tuzatishi'] };
  function loadHistory() {
    api('history').then(function (j) {
      $('hist').innerHTML = j.items.length ? j.items.map(function (h) {
        var r = HR[h.reason] || ['circle', 'task', h.reason];
        var t = (h.reason === 'order' || h.reason === 'refund') && h.title ? (h.reason === 'refund' ? 'Qaytarildi · ' : '') + h.title.replace(/^[^\p{L}\p{N}]+/u, '') : r[2];
        return '<div class="cell"><span class="oi ' + r[1] + '">' + fa(r[0]) + '</span><span class="grow"><span class="t ellip">' + esc(t) + '</span><span class="s">' + (h.ref ? '#' + h.ref + ' · ' : '') + date(h.created_at) + '</span></span>' +
          '<span class="r"><span class="amt ' + (h.amount > 0 ? 'plus' : 'minus') + '">' + (h.amount > 0 ? '+' : '−') + som(Math.abs(h.amount)) + '</span></span></div>';
      }).join('') : empty('clock-rotate-left', 'Hali harakat yo\'q');
    }).catch(fail);
  }

  // ── Hodisalar ──
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
  $('packs').addEventListener('click', function (e) { var c = e.target.closest('.uc-card'); if (c) ucSheet(S.packs.filter(function (p) { return p.uc === Number(c.dataset.uc); })[0]); });
  $('svcs').addEventListener('click', function (e) { var b = e.target.closest('.svc-card'); if (b) svcSheet(b.dataset.k); });
  $('tabs').addEventListener('click', function (e) { var b = e.target.closest('.tab'); if (b) go(b.dataset.p); });
  $('backBtn').onclick = function () { go(S.page === 'hist' && S.prev === 'bal' ? 'bal' : 'home'); };
  $('balBtn').onclick = function () { go('bal'); };
  $('topOpen').onclick = function () { topupSheet(0); };
  $('histOpen').onclick = function () { go('hist'); };
  $('pend').onclick = function () { go('bal'); };
  $('logout').onclick = function () { api('logout', {}).then(function () { showLogin(); }).catch(fail); };
  var themeIcon = function () { $('theme').innerHTML = fa(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'); };
  themeIcon();
  $('theme').onclick = function () { var t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); themeIcon(); };
  window.addEventListener('scroll', function () { $('hdr').classList.toggle('scrolled', window.scrollY > 4); }, { passive: true });

  var err = new URLSearchParams(location.search).get('e');
  if (err) { toast(err === 'expired' ? 'Kirish havolasi eskirgan — botda /start bosing' : "Kirishda xatolik — botda /start bosib qayta urinib ko'ring", 'err'); history.replaceState(null, '', './' + location.hash); }
  refreshMe().then(function (j) {
    var u = j.user;
    $('hello').textContent = 'Xush kelibsiz'; $('uname').textContent = u.name || 'Fayozov UC';
    $('ava').innerHTML = u.photo ? '<img src="' + esc(u.photo) + '" alt="">' : esc((u.name || '?').charAt(0).toUpperCase());
    if (!u.photo) $('ava').style.background = 'linear-gradient(180deg, #ffcc4d, #ff9f0a)';
    $('balBtn').hidden = false; $('tabs').hidden = false; $('p-login').hidden = true;
    go(location.hash.slice(1) || 'home');
    loadServices();
  }).catch(function () {});
})();
