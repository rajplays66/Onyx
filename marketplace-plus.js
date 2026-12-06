/* Onyx marketplace upgrade. Loads after the main products.html script and builds on its functions. */
(function () {
  'use strict';
  let REV = [], MYORD = [], ALLORD = [], ALLREV = [];
  let cloudUser = null, cloudOn = false;
  const F = { stock: false, rated: false, tags: [] };
  let adminTab = 'products', ordFilter = 'all', ordQ = '', rvRating = 5, openId = null, unsubs = [];
  const C = () => window.OnyxCloud;
  const toast = (m, i) => { if (typeof showToast === 'function') showToast(m, i || 'fa-check-circle'); };
  const $ = id => document.getElementById(id);
  const STATUS = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];

  // ---------- rating helpers ----------
  const stats = pid => {
    const l = REV.filter(r => r.productId === pid && r.status !== 'hidden');
    return { count: l.length, avg: l.length ? l.reduce((s, r) => s + (Number(r.rating) || 0), 0) / l.length : 0 };
  };
  const stars = n => { const r = Math.round(n); return '<span class="stars">' + '★'.repeat(r) + '<i>' + '★'.repeat(5 - r) + '</i></span>'; };
  const fmtDate = ts => ts ? new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const fmtTime = ts => ts ? new Date(ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const prod = id => getProducts().find(p => p.id === id);

  // ---------- discovery: filters, sort, NEW tag, rating row ----------
  const _vis = visibleProducts;
  visibleProducts = function () {
    return _vis().filter(p => {
      if (F.stock && !(Number(p.stock) > 0)) return false;
      if (F.rated && stats(p.id).avg < 4) return false;
      if (F.tags.length && !F.tags.every(t => (p.tags || []).includes(t))) return false;
      return true;
    });
  };
  const _sort = sortList;
  sortList = function (list) {
    if (sortBy === 'rated') return list.slice().sort((a, b) => stats(b.id).avg - stats(a.id).avg || stats(b.id).count - stats(a.id).count);
    if (sortBy === 'reviews') return list.slice().sort((a, b) => stats(b.id).count - stats(a.id).count);
    return _sort(list);
  };
  const sel = $('mkSort');
  if (sel && !sel.querySelector('[value=rated]')) sel.insertAdjacentHTML('beforeend', '<option value="rated">Top rated</option><option value="reviews">Most reviewed</option>');

  const _card = cardHTML;
  cardHTML = function (p, i) {
    let h = _card(p, i);
    const s = stats(p.id);
    const row = `<div class="rate-row">${s.count ? stars(s.avg) + ' ' + s.avg.toFixed(1) + ' (' + s.count + ')' : 'No reviews yet'}</div>`;
    h = h.replace(/(<div class="product-name">[\s\S]*?<\/div>)/, '$1' + row);
    if (p.createdAt && Date.now() - p.createdAt < 14 * 86400000) h = h.replace('<div class="product-category">', '<div class="product-category"><span class="new-tag">NEW</span> ');
    return h;
  };
  const _rp = renderProducts;
  renderProducts = function () { _rp(); renderFilterBar(); };

  function renderFilterBar() {
    let bar = $('mkFBar');
    if (!bar) {
      const anchor = $('productFilters'); if (!anchor) return;
      bar = document.createElement('div'); bar.id = 'mkFBar';
      anchor.parentNode.insertBefore(bar, anchor.nextSibling);
      bar.addEventListener('click', e => {
        const b = e.target.closest('.fchip'); if (!b) return;
        const f = b.dataset.f;
        if (f === 'stock') F.stock = !F.stock;
        else if (f === 'rated') F.rated = !F.rated;
        else if (f === 'clear') { F.stock = false; F.rated = false; F.tags = []; }
        else if (f === 'tag') { const t = b.dataset.t; F.tags = F.tags.includes(t) ? F.tags.filter(x => x !== t) : F.tags.concat(t); }
        renderProducts();
      });
    }
    const pool = _vis().filter(p => p.section === currentSection);
    const tagCount = {};
    pool.forEach(p => (p.tags || []).forEach(t => tagCount[t] = (tagCount[t] || 0) + 1));
    const tags = Object.keys(tagCount).sort((a, b) => tagCount[b] - tagCount[a]).slice(0, 8);
    if (!pool.length || currentSection === 'games') { bar.innerHTML = ''; return; }
    const any = F.stock || F.rated || F.tags.length;
    bar.innerHTML = `<button class="fchip ${F.stock ? 'on' : ''}" data-f="stock">In stock</button><button class="fchip ${F.rated ? 'on' : ''}" data-f="rated">4+ stars</button>` +
      tags.map(t => `<button class="fchip ${F.tags.includes(t) ? 'on' : ''}" data-f="tag" data-t="${esc(t)}">${esc(t)}</button>`).join('') +
      (any ? '<button class="fchip clr" data-f="clear">Clear filters</button>' : '');
  }

  // open detail when tapping the name, description or rating
  document.addEventListener('click', e => {
    const t = e.target.closest('.product-name,.product-desc,.rate-row'); if (!t) return;
    const card = t.closest('.product-card'); if (card) openDetail(card.dataset.id);
  });

  // ---------- account bar ----------
  function renderAcct() {
    let box = $('mkAcct');
    if (!box) {
      const anchor = document.querySelector('.mk-search'); if (!anchor) return;
      box = document.createElement('div'); box.id = 'mkAcct';
      (anchor.closest('div') || anchor).parentNode.insertBefore(box, (anchor.closest('div') || anchor));
    }
    if (!cloudOn || !C() || !C().enabled) { box.style.display = 'none'; return; }
    box.style.display = '';
    box.innerHTML = cloudUser
      ? `<span>Signed in as <b>${esc(cloudUser.name)}</b></span><span class="acts"><a class="mkbtn" href="order-tracking.html"><i class="fas fa-box"></i> My orders (${MYORD.length})</a><a class="mkbtn" href="wishlist.html"><i class="fas fa-heart"></i> Wishlist</a><button class="mkbtn" onclick="mkSignOut()">Sign out</button></span>`
      : `<span>Sign in to sync your wishlist, track orders and leave reviews.</span><span class="acts"><button class="mkbtn pri" onclick="mkSignIn()"><i class="fab fa-google"></i> Sign in with Google</button></span>`;
  }
  window.mkSignIn = () => C().signIn().catch(e => toast('Sign-in failed: ' + (e.code || e.message), 'fa-exclamation-circle'));
  window.mkSignOut = () => C().signOut();

  // ---------- detail sheet ----------
  function ensureDetail() {
    if ($('pdModal')) return;
    document.body.insertAdjacentHTML('beforeend', '<div id="pdOverlay"></div><div id="pdModal" role="dialog" aria-modal="true"></div>');
    $('pdOverlay').addEventListener('click', closeDetail);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDetail(); });
  }
  window.closeDetail = function () {
    openId = null;
    $('pdModal') && $('pdModal').classList.remove('open');
    $('pdOverlay') && $('pdOverlay').classList.remove('open');
    if (/^#p=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  };
  window.openDetail = function (id) {
    if (!prod(id)) return;
    ensureDetail(); openId = id; rvRating = 5;
    renderDetail(); $('pdModal').scrollTop = 0;
    $('pdOverlay').classList.add('open'); $('pdModal').classList.add('open');
    try { history.replaceState(null, '', '#p=' + id); } catch (e) {}
  };
  function myDeliveredOrder(pid) { return MYORD.find(o => o.productId === pid && o.status === 'delivered'); }
  function renderDetail() {
    const p = prod(openId); if (!p) return;
    const s = stats(p.id), inStock = Number(p.stock) > 0;
    const sub = SUB_BY_ID[p.sub];
    const revs = REV.filter(r => r.productId === p.id).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const mine = cloudUser && revs.find(r => r.uid === cloudUser.uid);
    const related = visibleProducts().filter(x => x.id !== p.id && x.section === p.section && (!p.sub || x.sub === p.sub)).slice(0, 3);
    if (mine && !$('rvText')) rvRating = mine.rating;
    let form;
    if (!cloudOn || !C() || !C().enabled) form = '';
    else if (!cloudUser) form = `<button class="mkbtn pri" id="pdIn" onclick="mkSignIn()"><i class="fab fa-google"></i> Sign in to write a review</button>`;
    else form = `<div class="olab">${mine ? 'Edit your review' : 'Your rating'}${myDeliveredOrder(p.id) ? ' · <span class="vbadge">Verified buyer</span>' : ''}</div>
        <div id="starPick">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="${n <= rvRating ? 'on' : ''}" onclick="mkPickStar(${n})" aria-label="${n} stars">★</button>`).join('')}</div>
        <textarea class="mkin" id="rvText" maxlength="600" placeholder="Share your experience (optional)">${esc(mine ? mine.text : '')}</textarea>
        <div style="display:flex;gap:8px"><button class="mkbtn pri" id="rvSave" onclick="mkSaveReview()">${mine ? 'Update review' : 'Post review'}</button>${mine ? '<button class="mkbtn danger" onclick="mkDelReview()">Delete</button>' : ''}</div>`;
    $('pdModal').innerHTML = `<button class="pd-close" onclick="closeDetail()" aria-label="Close"><i class="fas fa-times"></i></button>
      ${p.img ? `<img class="pd-img" src="${esc(p.img)}" alt="${esc(p.name)}" onerror="this.remove()">` : ''}
      <h2>${esc(p.name)}</h2>
      <div class="rate-row" style="cursor:default">${s.count ? stars(s.avg) + ' ' + s.avg.toFixed(1) + ' · ' + s.count + ' review' + (s.count > 1 ? 's' : '') : 'No reviews yet'}</div>
      <div class="olab">${p.section === 'saas' ? 'SaaS Kit' : (sub ? sub.label : 'Tech')} · ${inStock ? Number(p.stock) + ' in stock' : 'Sold out'}</div>
      <div class="pd-price">${p.price ? esc(p.price) + ' <span class="olab">BDT · one-time</span>' : '<span class="olab">Ask for price</span>'}</div>
      <p class="pd-desc">${esc(p.desc)}</p>
      ${p.tags && p.tags.length ? `<div class="product-tags">${p.tags.map(t => `<span class="product-tag">${esc(t)}</span>`).join('')}</div>` : ''}
      <div class="pd-actions">
        ${inStock ? `<button class="buy-btn" onclick="closeDetail();openBuyModal('${esc(p.id)}')"><i class="fas fa-bag-shopping"></i> ${p.price ? 'Buy' : 'Order'}</button>` : '<button class="buy-btn soldout" type="button">Sold out</button>'}
        ${p.demo ? `<a class="mkbtn" href="${esc(p.demo)}" target="_blank" rel="noopener"><i class="fas fa-eye"></i> Live demo</a>` : ''}
        <button class="mkbtn" onclick="mkWish('${esc(p.id)}')"><i class="${isWishlisted(p.id) ? 'fas' : 'far'} fa-heart"></i> ${isWishlisted(p.id) ? 'Saved' : 'Save'}</button>
        <button class="mkbtn" onclick="mkShare('${esc(p.id)}')"><i class="fas fa-share-nodes"></i> Share</button>
      </div>
      <div class="pd-sec"><h3>Reviews</h3>
        ${s.count ? `<div class="sumbox"><b>${s.avg.toFixed(1)}</b><div>${stars(s.avg)}<div class="olab">${s.count} review${s.count > 1 ? 's' : ''}</div></div></div>` : ''}
        <div id="revList">${revs.length ? revs.map(r => `<div class="rev"><div class="rt"><span>${esc(r.name)} ${r.verified ? '<span class="vbadge">✓ Verified buyer</span>' : ''}</span><span>${fmtDate(r.createdAt)}</span></div>${stars(r.rating)}${r.text ? `<p>${esc(r.text)}</p>` : ''}${r.reply ? `<div class="reply"><b>Onyx:</b> ${esc(r.reply)}</div>` : ''}</div>`).join('') : '<p class="olab">Be the first to review this product.</p>'}</div>
        <div style="margin-top:12px">${form}</div>
      </div>
      ${related.length ? `<div class="pd-sec"><h3>You may also like</h3><div class="rel">${related.map(x => `<button class="mkbtn" onclick="openDetail('${esc(x.id)}')">${esc(x.name)}</button>`).join('')}</div></div>` : ''}`;
  }
  window.mkPickStar = n => { rvRating = n; const t = $('rvText') ? $('rvText').value : ''; renderDetail(); if ($('rvText')) $('rvText').value = t; };
  window.mkSaveReview = async () => {
    const btn = $('rvSave'); btn.disabled = true;
    const d = myDeliveredOrder(openId);
    try { await C().saveReview({ productId: openId, rating: rvRating, text: $('rvText').value.trim(), orderId: d ? d.id : '' }); toast('Review saved', 'fa-star'); if (window.onyxTrack) onyxTrack('activity', 'Reviewed ' + (prod(openId) || {}).name, 'fa-star'); }
    catch (e) { toast('Could not save: ' + (e.code || e.message), 'fa-exclamation-circle'); btn.disabled = false; }
  };
  window.mkDelReview = async () => { if (!confirm('Delete your review?')) return; try { await C().deleteReview(openId + '__' + cloudUser.uid); toast('Review deleted', 'fa-trash'); } catch (e) { toast('Could not delete', 'fa-exclamation-circle'); } };
  window.mkWish = id => {
    const p = prod(id), sub = SUB_BY_ID[p.sub];
    toggleWishlist(id, p.name, p.price || '', p.section === 'saas' ? 'fa-layer-group' : (sub ? sub.icon : 'fa-box'), p.section === 'saas' ? 'SaaS Kit' : (sub ? sub.label : 'Tech'), (p.desc || '').slice(0, 110), p.img && p.img.indexOf('data:') !== 0 ? p.img : '');
    renderDetail();
  };
  window.mkShare = async id => {
    const url = location.origin + location.pathname + '#p=' + id, p = prod(id);
    if (navigator.share) { try { await navigator.share({ title: p.name, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('Link copied', 'fa-link'); } catch (e) { prompt('Copy this link', url); }
  };

  // ---------- order modal ----------
  let od = { method: 'later', qty: 1 };
  window.openBuyModal = function (id) {
    const p = prod(id); if (!p) return;
    od = { id, method: 'later', qty: 1 };
    renderOrder();
    $('buyModal').classList.add('open'); $('buyOverlay').classList.add('open');
  };
  function closeBuy() { $('buyModal').classList.remove('open'); $('buyOverlay').classList.remove('open'); }
  window.mkCloseBuy = closeBuy;
  function renderOrder() {
    const p = prod(od.id), m = $('buyModal'); if (!p) return;
    const keep = k => { const el = $(k); return el ? el.value : ''; };
    const v = { name: keep('oName'), phone: keep('oPhone'), addr: keep('oAddr'), txn: keep('oTxn') };
    if (!cloudOn || !C() || !C().enabled) { m.innerHTML = `<div class="buy-modal-handle"></div><h3>${esc(p.name)}</h3><p class="olab">Orders are temporarily unavailable. Please <a href="contact.html" style="color:#ffd700">contact Raj</a> to buy.</p><button class="mkbtn" onclick="mkCloseBuy()">Close</button>`; return; }
    if (!cloudUser) { m.innerHTML = `<div class="buy-modal-handle"></div><h3>${esc(p.name)}</h3><p class="olab" style="margin:10px 0 16px">Sign in with Google to place your order. You'll be able to track it and review the product afterwards.</p><button class="mkbtn pri" onclick="mkSignIn()"><i class="fab fa-google"></i> Sign in with Google</button> <button class="mkbtn" onclick="mkCloseBuy()">Cancel</button>`; return; }
    const unit = priceNum(p), max = Math.max(1, Math.min(5, Number(p.stock) || 1));
    od.qty = Math.min(od.qty, max);
    const total = unit !== null ? '৳' + (unit * od.qty).toLocaleString('en-US') : 'Price confirmed after you order';
    const num = od.method === 'bkash' ? BKASH_NUM : od.method === 'nagad' ? NAGAD_NUM : '';
    m.innerHTML = `<div class="buy-modal-handle"></div><h3>${esc(p.name)}</h3>
      <div class="bm-price ${unit === null ? 'small' : ''}" id="bmPrice">${esc(total)}</div>
      <input class="mkin" id="oName" placeholder="Your name" value="${esc(v.name || cloudUser.name)}" autocomplete="name">
      <input class="mkin" id="oPhone" type="tel" inputmode="tel" placeholder="Phone number (required)" value="${esc(v.phone)}" autocomplete="tel">
      ${p.section === 'tech' ? `<textarea class="mkin" id="oAddr" placeholder="Delivery address">${esc(v.addr)}</textarea>` : ''}
      <div class="olab">Quantity</div><select class="mkin" id="oQty" onchange="od_q(this.value)">${Array.from({ length: max }, (_, i) => `<option ${i + 1 === od.qty ? 'selected' : ''}>${i + 1}</option>`).join('')}</select>
      <div class="olab">Payment</div>
      <div class="mth">${[['bkash', 'bKash'], ['nagad', 'Nagad'], ['later', 'Decide later']].map(([k, l]) => `<button type="button" data-m="${k}" class="${od.method === k ? 'on' : ''}" onclick="od_m('${k}')">${l}</button>`).join('')}</div>
      ${od.method !== 'later' ? `<div class="pay-steps">${num ? `Send <b>${esc(total)}</b> to <b>${esc(num)}</b> (tap to copy) then paste the transaction ID below.` : 'Payment number coming soon. You can still place the order and pay after Raj confirms it.'}</div>${num ? `<button class="mkbtn" onclick="copyNumber('${od.method}')"><i class="fas fa-copy"></i> Copy number</button>` : ''}<input class="mkin" id="oTxn" placeholder="Transaction ID (optional)" value="${esc(v.txn)}" style="margin-top:10px">` : ''}
      <div class="omsg" id="oMsg"></div>
      <button class="mkbtn pri" id="oSend" style="width:100%;justify-content:center;min-height:48px" onclick="od_submit()">Place order</button>
      <button class="mkbtn" style="width:100%;justify-content:center;margin-top:8px" onclick="mkCloseBuy()">Cancel</button>`;
  }
  window.od_q = q => { od.qty = parseInt(q, 10) || 1; renderOrder(); };
  window.od_m = k => { od.method = k; renderOrder(); };
  window.od_submit = async () => {
    const p = prod(od.id), msg = $('oMsg'), phone = $('oPhone').value.replace(/[\s-]/g, '');
    if (!/^\+?\d{10,15}$/.test(phone)) { msg.textContent = 'Enter a valid phone number.'; return; }
    const addr = $('oAddr') ? $('oAddr').value.trim() : '';
    if (p.section === 'tech' && addr.length < 8) { msg.textContent = 'Enter your delivery address.'; return; }
    const btn = $('oSend'); btn.disabled = true; btn.textContent = 'Placing order...';
    try {
      const r = await C().createOrder({ name: $('oName').value.trim() || cloudUser.name, phone, address: addr, productId: p.id, productName: p.name, price: p.price || '', qty: od.qty, payMethod: od.method, txnId: $('oTxn') ? $('oTxn').value.trim() : '' });
      if (window.onyxTrack) onyxTrack('activity', 'Ordered ' + p.name, 'fa-bag-shopping');
      $('buyModal').innerHTML = `<div class="buy-modal-handle"></div><div class="okbox"><i class="fas fa-circle-check" style="font-size:2rem;color:#6fe39a"></i><h3>Order placed</h3><div class="oc">${esc(r.code)}</div><p class="olab">Raj will confirm it shortly. Track it any time from My orders.</p></div><a class="mkbtn pri" href="order-tracking.html" style="width:100%;justify-content:center;min-height:48px">Track my order</a><button class="mkbtn" style="width:100%;justify-content:center;margin-top:8px" onclick="mkCloseBuy()">Done</button>`;
    } catch (e) { msg.textContent = 'Could not place order: ' + (e.code || e.message); btn.disabled = false; btn.textContent = 'Place order'; }
  };

  // ---------- wishlist sync hooks ----------
  const _sw = saveWishlist;
  saveWishlist = function (list) { _sw(list); if (C() && C().pushWishlist) C().pushWishlist(list); };
  document.addEventListener('onyx-wishlist-changed', () => {
    document.querySelectorAll('[data-wishlist-id]').forEach(b => updateWishlistBtn(b.getAttribute('data-wishlist-id'), isWishlisted(b.getAttribute('data-wishlist-id'))));
    if (openId) renderDetail();
  });

  // ---------- admin ----------
  const money = o => { const u = priceNum({ price: o.price }); return u === null ? 0 : u * (Number(o.qty) || 1); };
  const _ra = renderAdmin;
  renderAdmin = function () {
    _ra();
    const body = $('adminBody');
    if (!body || !DB_ENABLED || !cloudUser || !isAdmin()) return;
    const tabs = `<div class="atabs">${[['products', 'Products'], ['orders', 'Orders'], ['reviews', 'Reviews'], ['summary', 'Summary']].map(([k, l]) => `<button class="${adminTab === k ? 'on' : ''}" onclick="setAdminTab('${k}')">${l}${k === 'orders' && pendingCount() ? '<sup>' + pendingCount() + '</sup>' : ''}</button>`).join('')}</div>`;
    if (adminTab === 'products') body.insertAdjacentHTML('afterbegin', tabs);
    else body.innerHTML = tabs + (adminTab === 'orders' ? ordersHTML() : adminTab === 'reviews' ? reviewsAdminHTML() : summaryHTML());
    const fab = $('adminFab');
    if (fab) { fab.style.position = 'fixed'; let b = fab.querySelector('.fab-badge'); if (pendingCount()) { if (!b) { b = document.createElement('span'); b.className = 'fab-badge'; fab.appendChild(b); } b.textContent = pendingCount(); } else if (b) b.remove(); }
  };
  const pendingCount = () => ALLORD.filter(o => o.status === 'pending').length;
  window.setAdminTab = t => { adminTab = t; renderAdmin(); };

  const _ral = renderAdminList;
  renderAdminList = function () {
    _ral();
    const rows = document.querySelectorAll('#adminProductList .admin-row'), list = getProducts();
    rows.forEach((row, i) => {
      const p = list[i]; if (!p) return;
      row.querySelector('.admin-actions').insertAdjacentHTML('beforeend', `<button class="admin-mini" onclick="mkToggle('${esc(p.id)}')">${p.published === false ? 'Show' : 'Hide'}</button><button class="admin-mini" onclick="mkDup('${esc(p.id)}')">Copy</button>`);
    });
  };
  window.mkToggle = async id => { const p = prod(id); try { await window.onyxDB.save({ published: p.published === false }, id, true); adminToast(p.published === false ? 'Product is now visible' : 'Product hidden'); } catch (e) { adminToast('Failed', 'fa-exclamation-circle'); } };
  window.mkDup = async id => { const { id: _, ...rest } = prod(id); rest.name += ' (copy)'; rest.published = false; rest.createdAt = Date.now(); try { await window.onyxDB.save(rest); adminToast('Copied as hidden draft', 'fa-copy'); } catch (e) { adminToast('Failed', 'fa-exclamation-circle'); } };

  function ordersHTML() {
    const q = ordQ.toLowerCase();
    const list = ALLORD.filter(o => (ordFilter === 'all' || o.status === ordFilter) && (!q || [o.code, o.name, o.phone, o.email, o.productName].join(' ').toLowerCase().includes(q)));
    const chips = ['all'].concat(STATUS).map(s => `<button class="fchip ${ordFilter === s ? 'on' : ''}" onclick="mkOrdF('${s}')">${s}${s === 'all' ? ' (' + ALLORD.length + ')' : ' (' + ALLORD.filter(o => o.status === s).length + ')'}</button>`).join('');
    return `<div class="admin-box"><div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">${chips}</div>
      <input class="mkin" id="ordSearch" placeholder="Search code, name, phone, product" value="${esc(ordQ)}" oninput="mkOrdQ(this.value)">
      <button class="admin-mini" onclick="mkCsv()">Export CSV</button></div><div id="ordList" style="margin-top:12px">${ordCards(list)}</div>`;
  }
  function ordCards(list) {
    if (!list.length) return '<p class="olab" style="padding:14px">No orders here.</p>';
    return list.map(o => {
      const nxt = { pending: [['confirmed', 'Confirm', 1], ['cancelled', 'Cancel']], confirmed: [['shipped', 'Shipped', 1], ['delivered', 'Delivered'], ['cancelled', 'Cancel']], shipped: [['delivered', 'Delivered', 1], ['cancelled', 'Cancel']], delivered: [['confirmed', 'Reopen']], cancelled: [['pending', 'Reopen']] }[o.status] || [];
      return `<div class="ocard"><div class="top"><b>${esc(o.code)}</b><span class="sbadge s-${esc(o.status)}">${esc(o.status)}</span></div>
        <div class="row"><b>${esc(o.productName)}</b> × ${Number(o.qty)} ${o.price ? '· ৳' + money(o).toLocaleString('en-US') : ''}</div>
        <div class="row">${esc(o.name)} · <a href="tel:${esc(o.phone)}" style="color:#ffd700">${esc(o.phone)}</a> · <a href="mailto:${esc(o.email)}" style="color:#ffd700">${esc(o.email)}</a></div>
        ${o.address ? `<div class="row">📍 ${esc(o.address)}</div>` : ''}
        <div class="row">Pay: ${esc(o.payMethod)}${o.txnId ? ' · TxnID ' + esc(o.txnId) : ''} · ${fmtTime(o.createdAt)}</div>
        <div class="btns">${nxt.map(([s, l, pri]) => `<button class="admin-mini ${pri ? 'pri' : ''} ${s === 'cancelled' ? 'del' : ''}" onclick="mkOrdAct('${esc(o.id)}','${s}')">${l}</button>`).join('')}<button class="admin-mini del" onclick="mkOrdDel('${esc(o.id)}')">Delete</button></div></div>`;
    }).join('');
  }
  window.mkOrdF = f => { ordFilter = f; renderAdmin(); };
  window.mkOrdQ = q => { ordQ = q; const l = $('ordList'); if (l) l.innerHTML = ordCards(ALLORD.filter(o => (ordFilter === 'all' || o.status === ordFilter) && (!q || [o.code, o.name, o.phone, o.email, o.productName].join(' ').toLowerCase().includes(q.toLowerCase())))); };
  window.mkOrdAct = async (id, st) => {
    const o = ALLORD.find(x => x.id === id);
    if (st === 'cancelled' && !confirm('Cancel this order?')) return;
    try { await C().updateOrder(o, st); adminToast('Order ' + st, 'fa-check'); } catch (e) { adminToast('Failed: ' + (e.code || e.message), 'fa-exclamation-circle'); }
  };
  window.mkOrdDel = async id => { if (!confirm('Delete this order permanently?')) return; try { await C().deleteOrder(id); } catch (e) { adminToast('Failed', 'fa-exclamation-circle'); } };
  window.mkCsv = () => {
    const cols = ['code', 'status', 'productName', 'qty', 'price', 'name', 'phone', 'email', 'address', 'payMethod', 'txnId'];
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const csv = [cols.concat('created').join(',')].concat(ALLORD.map(o => cols.map(c => q(o[c])).concat(q(new Date(o.createdAt).toISOString())).join(','))).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'onyx-orders.csv'; a.click();
  };

  function reviewsAdminHTML() {
    if (!ALLREV.length) return '<p class="olab" style="padding:14px">No reviews yet.</p>';
    return ALLREV.map(r => `<div class="ocard"><div class="top"><b>${esc((prod(r.productId) || {}).name || r.productId)}</b><span class="sbadge ${r.status === 'hidden' ? 's-cancelled' : 's-delivered'}">${esc(r.status)}</span></div>
      <div class="row">${stars(r.rating)} · ${esc(r.name)} ${r.verified ? '<span class="vbadge">✓ verified</span>' : ''} · ${fmtDate(r.createdAt)}</div>
      ${r.text ? `<div class="row">${esc(r.text)}</div>` : ''}${r.reply ? `<div class="row" style="color:#ffd700">Reply: ${esc(r.reply)}</div>` : ''}
      <div class="btns"><button class="admin-mini" onclick="mkRvHide('${esc(r.id)}')">${r.status === 'hidden' ? 'Show' : 'Hide'}</button><button class="admin-mini" onclick="mkRvReply('${esc(r.id)}')">Reply</button><button class="admin-mini del" onclick="mkRvDel('${esc(r.id)}')">Delete</button></div></div>`).join('');
  }
  window.mkRvHide = id => { const r = ALLREV.find(x => x.id === id); return C().moderateReview(id, { status: r.status === 'hidden' ? 'approved' : 'hidden' }); };
  window.mkRvReply = id => { const r = ALLREV.find(x => x.id === id); const t = prompt('Your public reply', r.reply || ''); if (t !== null) return C().moderateReview(id, { reply: t.slice(0, 300) }); };
  window.mkRvDel = id => { if (confirm('Delete this review?')) return C().deleteReview(id); };

  function summaryHTML() {
    const cnt = s => ALLORD.filter(o => o.status === s).length;
    const sold = ALLORD.filter(o => ['confirmed', 'shipped', 'delivered'].includes(o.status));
    const rev = sold.reduce((s, o) => s + money(o), 0);
    const by = {}; sold.forEach(o => by[o.productName] = (by[o.productName] || 0) + Number(o.qty));
    const best = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const low = getProducts().filter(p => Number(p.stock) <= 2);
    const avg = ALLREV.filter(r => r.status === 'approved');
    const box = (n, l) => `<div class="sbox"><b>${n}</b><span>${l}</span></div>`;
    return `<div class="sgrid">${box(ALLORD.length, 'Total orders')}${box(cnt('pending'), 'Pending')}${box('৳' + rev.toLocaleString('en-US'), 'Sales (confirmed+, priced items)')}${box(avg.length ? (avg.reduce((s, r) => s + r.rating, 0) / avg.length).toFixed(1) : '-', 'Avg rating (' + avg.length + ')')}</div>
      <div class="admin-box"><h3 style="color:#ffd700;font-size:.95rem">Best sellers</h3>${best.length ? best.map(([n, q]) => `<div class="row" style="margin:4px 0">${esc(n)} <b>×${q}</b></div>`).join('') : '<span class="olab">No sales yet.</span>'}
      <h3 style="color:#ffd700;font-size:.95rem;margin-top:16px">Low stock</h3>${low.length ? low.map(p => `<div class="row" style="margin:4px 0">${esc(p.name)} <b>${Number(p.stock) || 0} left</b></div>`).join('') : '<span class="olab">All stocked.</span>'}</div>`;
  }

  // ---------- wire to cloud ----------
  function subscribe() {
    unsubs.forEach(f => { try { f(); } catch (e) {} }); unsubs = [];
    const c = C(); if (!c || !c.enabled) return;
    unsubs.push(c.watchReviews(l => { REV = l; renderProducts(); if (openId) renderDetail(); }));
    if (cloudUser) unsubs.push(c.watchMyOrders(l => { MYORD = l; renderAcct(); if (openId) renderDetail(); }));
    else { MYORD = []; }
    if (cloudUser && c.isAdmin()) {
      unsubs.push(c.watchAllOrders(l => { ALLORD = l; if ($('adminPanel').classList.contains('open')) renderAdmin(); else renderAdmin(); }));
      unsubs.push(c.watchAllReviews(l => { ALLREV = l; if (adminTab === 'reviews') renderAdmin(); }));
    } else { ALLORD = []; ALLREV = []; }
  }
  document.addEventListener('onyx-cloud-ready', () => {
    cloudOn = true;
    const c = C();
    c.onAuth(u => { cloudUser = u; subscribe(); renderAcct(); if (openId) renderDetail(); if ($('buyModal').classList.contains('open') && od.id) renderOrder(); });
    renderAcct();
  }, { once: true });
  renderAcct();

  // deep link #p=<id>
  let deep = (location.hash.match(/^#p=(.+)$/) || [])[1];
  const _apply = window.onyxApplyProducts;
  window.onyxApplyProducts = function (l) { _apply(l); if (deep && prod(deep)) { const d = deep; deep = null; openDetail(d); } if (openId) renderDetail(); };
  if (deep && PRODUCTS && prod(deep)) { const d = deep; deep = null; openDetail(d); }
})();
