// PinShare ランキングの共有ページ。設計＝docs/growth/share-url-design.md
// 置き場＝公式サイト（ookami-company）の /pinshare/r/。直すときはここ（pinshare_android の docs/growth/share-page/）を正にして、試験を通してから写す
// 決まり：文字は必ず textContent で入れる（innerHTML を使わない）／通信先は Firestore だけ／何も保存しない（クッキー・localStorage なし）
(function () {
  'use strict';
  var PROJECT = 'pinshare-32af1';
  var API_KEY = ''; // 鍵なしで読める（2026-11-30 に本番で確認＝pinshare-ios の tools/rules-test/live_share.py）。鍵は入れない
  var IOS = 'https://apps.apple.com/app/apple-store/id6794821444?pt=129215816&ct=share_all_top5_s&mt=8';
  var PLAY = 'https://play.google.com/store/apps/details?id=com.tujitani.pinshare_flutter&referrer=';
  var ID_RE = /^[A-Za-z0-9_-]{32,64}$/; // ルールと同じ形

  function $(id) { return document.getElementById(id); }
  function show(id) {
    ['loading', 'board', 'closed', 'failed'].forEach(function (x) { $(x).hidden = (x !== id); });
    $('cta').hidden = (id === 'loading' || id === 'failed');
  }

  // URL から ID を取る。「#」のあと（サーバーに送られない）が正。「?s=」でも受ける（# を落とすアプリ向け）
  function shareId() {
    var h = (location.hash || '').replace(/^#/, '').replace(/^s=/, '');
    if (ID_RE.test(h)) return h;
    var q = new URLSearchParams(location.search).get('s') || '';
    return ID_RE.test(q) ? q : null;
  }

  // 流入の印：ID そのものはストアに渡さない。ID の SHA-256 の先頭10文字だけ（元の ID には戻せない）
  function refOf(id) {
    if (!(window.crypto && crypto.subtle)) return Promise.resolve('');
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(id)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf).slice(0, 5), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    }).catch(function () { return ''; });
  }

  function setStoreLinks(ref) {
    var r = 'utm_source=share&utm_medium=web&utm_campaign=share_all_top5_s' + (ref ? '&utm_content=' + ref : '');
    $('ios').href = IOS;
    $('android').href = PLAY + encodeURIComponent(r);
    var ua = navigator.userAgent || '';
    var isAndroid = /Android/i.test(ua);
    var isApple = /iPhone|iPad|iPod/i.test(ua);
    // 自動では飛ばさない（LINE や Instagram の中のブラウザで失敗するため）。自分の OS のボタンを上・色つきにするだけ
    if (isAndroid) { $('android').classList.add('primary'); $('cta').insertBefore($('android'), $('ios')); }
    else if (isApple) { $('ios').classList.add('primary'); }
    else { $('ios').classList.add('primary'); }
  }

  function str(f) { return f && typeof f.stringValue === 'string' ? f.stringValue : ''; }
  function num(f) {
    if (!f) return null;
    if (f.integerValue != null) return Number(f.integerValue);
    if (typeof f.doubleValue === 'number') return f.doubleValue;
    return null;
  }

  function render(doc) {
    var f = doc.fields || {};
    var exp = f.expiresAt && f.expiresAt.timestampValue ? new Date(f.expiresAt.timestampValue) : null;
    if (!exp || isNaN(exp) || exp <= new Date()) { show('closed'); return; }
    var values = (f.items && f.items.arrayValue && f.items.arrayValue.values) || [];
    var items = values.map(function (v) {
      var m = (v.mapValue && v.mapValue.fields) || {};
      return { rank: num(m.rank), name: str(m.name), score: num(m.score), area: str(m.area), genre: str(m.genre) };
    }).filter(function (it) { return it.name && it.rank >= 1; })
      .sort(function (a, b) { return a.rank - b.rank; }).slice(0, 5);
    if (!items.length) { show('closed'); return; }

    var title = str(f.title) || 'グルメランキング';
    $('title').textContent = title;
    document.title = title + ' | PinShare';
    var ol = $('items');
    ol.textContent = '';
    items.forEach(function (it) {
      var li = document.createElement('li');
      var rank = document.createElement('div'); rank.className = 'rank'; rank.textContent = it.rank + '位';
      var body = document.createElement('div'); body.className = 'body';
      var name = document.createElement('div'); name.className = 'name'; name.textContent = it.name;
      body.appendChild(name);
      var metaText = [it.area, it.genre].filter(Boolean).join('・');
      if (metaText) { var meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = metaText; body.appendChild(meta); }
      li.appendChild(rank); li.appendChild(body);
      if (it.score != null) { var s = document.createElement('div'); s.className = 'score'; s.textContent = it.score.toFixed(1); li.appendChild(s); }
      ol.appendChild(li);
    });
    $('note').textContent = '作った人が、行ったお店を比べて付けた順位です。このページは ' +
      (exp.getMonth() + 1) + '月' + exp.getDate() + '日まで見られます。';
    show('board');
  }

  function load(id) {
    show('loading');
    var url = 'https://firestore.googleapis.com/v1/projects/' + PROJECT +
      '/databases/(default)/documents/rankShares/' + encodeURIComponent(id) + (API_KEY ? '?key=' + API_KEY : '');
    fetch(url, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }).then(function (res) {
      // 期限切れ（403）と、無い・消した（404）は同じ文にする（どちらかを外から区別させない）
      if (res.status === 403 || res.status === 404) { show('closed'); return null; }
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    }).then(function (doc) { if (doc) render(doc); })
      .catch(function () { show('failed'); });
  }

  var id = shareId();
  setStoreLinks('');
  if (!id) { show('closed'); return; }
  refOf(id).then(setStoreLinks);
  $('retry').addEventListener('click', function () { load(id); });
  load(id);
})();
