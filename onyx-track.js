// Onyx activity tracker: records which tools a signed-in user opens and what they do,
// so the Dashboard can show it. Data stays in this browser (localStorage), per account.
(function () {
  function user() { try { return JSON.parse(localStorage.getItem('onyx_user') || 'null'); } catch (e) { return null; } }
  function key(name) { var u = user(); return u && u.email ? 'onyx_' + name + '_' + String(u.email).toLowerCase() : null; }
  function read(k) { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { return []; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function tool(label, href, icon) {
    var k = key('recent'); if (!k) return;
    var list = read(k), now = Date.now(), hit = null;
    for (var i = 0; i < list.length; i++) if (list[i].label === label) { hit = list[i]; break; }
    if (hit) { hit.last = now; hit.count = (hit.count || 0) + 1; hit.href = href || hit.href; hit.icon = icon || hit.icon; }
    else list.push({ label: label, href: href || '', icon: icon || 'fa-wrench', count: 1, last: now });
    list.sort(function (a, b) { return b.last - a.last; });
    write(k, list.slice(0, 30));
  }
  function activity(text, icon) {
    var k = key('activity'); if (!k) return;
    var list = read(k), now = Date.now();
    if (list.length && list[0].text === text && now - list[0].ts < 30000) return;   // skip rapid duplicates
    list.unshift({ text: text, icon: icon || 'fa-circle', ts: now });
    write(k, list.slice(0, 150));
  }
  window.onyxTrack = function (type, label, href, icon) {
    try {
      if (type === 'tool') tool(label, href, icon);
      else activity(label, icon);
    } catch (e) {}
  };

  // pages that count as "tools"
  var PAGES = {
    'syncro-chat.html': ['Syncro AI', 'fa-robot'],
    'products.html': ['Marketplace', 'fa-store'],
    'order-tracking.html': ['Order Tracking', 'fa-truck-fast'],
    'wishlist.html': ['Wishlist', 'fa-heart'],
    'reviews.html': ['Reviews', 'fa-star'],
    'faq.html': ['FAQ', 'fa-circle-question']
  };
  try {
    var u = user(); if (!u || !u.email) return;
    var file = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (!sessionStorage.getItem('onyxSignedLogged:' + u.email)) {
      sessionStorage.setItem('onyxSignedLogged:' + u.email, '1');
      activity('Signed in', 'fa-right-to-bracket');
    }
    var p = PAGES[file];
    if (p) { tool(p[0], file, p[1]); activity('Opened ' + p[0], p[1]); }
  } catch (e) {}
})();
