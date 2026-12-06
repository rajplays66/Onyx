// Onyx cloud module: Firebase sign-in, products feed, synced wishlist, orders and reviews.
// Loaded as <script type="module" src="onyx-cloud.js"></script>. Public Firebase config is safe to ship (the Firestore rules protect the data).
(function () {
  if (window.__ONYX_MOCK) return; // tests install their own OnyxCloud
  const FB = window.ONYX_FIREBASE || {
    apiKey: "AIzaSyBst3QebP0992vFGYgFS-8bVwHQ38LEZKA",
    authDomain: "onyx-web-3e12c.firebaseapp.com",
    projectId: "onyx-web-3e12c",
    appId: "1:973799520648:web:47fac50420d413809ae23d"
  };
  const ADMINS = (window.ONYX_ADMIN_EMAILS || ["rajplays66@gmail.com"]).map(e => String(e).toLowerCase());
  const WL_KEY = "onyx_wishlist";
  const api = { enabled: true, user: null, error: null };
  let resolveReady; api.ready = new Promise(r => (resolveReady = r));
  const listeners = [];
  window.OnyxCloud = api;

  const clean = o => JSON.parse(JSON.stringify(o));
  const lsGet = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  api.isAdmin = () => !!(api.user && ADMINS.includes(String(api.user.email).toLowerCase()));
  api.onAuth = cb => { listeners.push(cb); if (api.ready.done) cb(api.user); };

  (async function init() {
    let fs, au, db, auth;
    try {
      const V = "10.12.2", B = "https://www.gstatic.com/firebasejs/" + V + "/";
      const [{ initializeApp }, f, a] = await Promise.all([import(B + "firebase-app.js"), import(B + "firebase-firestore.js"), import(B + "firebase-auth.js")]);
      fs = f; au = a;
      const app = initializeApp(FB);
      db = fs.getFirestore(app); auth = au.getAuth(app);
    } catch (err) {
      api.error = err; api.enabled = false; console.error("Onyx cloud failed to load", err);
      if (window.onyxDbError) window.onyxDbError(err);
      api.ready.done = true; resolveReady(api);
      document.dispatchEvent(new Event("onyx-cloud-ready"));
      return;
    }

    // ---------- products feed (only on pages that want it) ----------
    if (typeof window.onyxApplyProducts === "function") {
      fs.onSnapshot(fs.collection(db, "products"),
        s => window.onyxApplyProducts(s.docs.map(d => Object.assign({ id: d.id }, d.data()))),
        e => window.onyxDbError && window.onyxDbError(e));
    }

    // ---------- auth ----------
    api.signIn = () => au.signInWithPopup(auth, new au.GoogleAuthProvider());
    api.signOut = async () => {
      await au.signOut(auth);
      try { localStorage.removeItem("onyx_user"); } catch (e) {}
    };
    au.onAuthStateChanged(auth, async u => {
      api.user = u ? { uid: u.uid, email: u.email, name: u.displayName || (u.email || "").split("@")[0], photo: u.photoURL || "" } : null;
      if (u) {
        const cur = lsGet("onyx_user");
        if (!cur || String(cur.email).toLowerCase() !== String(u.email).toLowerCase()) {
          lsSet("onyx_user", { name: api.user.name, email: u.email, picture: api.user.photo, provider: "google" });
        }
      }
      api.ready.done = true; resolveReady(api);
      listeners.forEach(f => { try { f(api.user); } catch (e) {} });
      if (window.onyxAuthChanged) window.onyxAuthChanged(api.user ? { email: u.email, name: api.user.name } : null);
      document.dispatchEvent(new CustomEvent("onyx-cloud-auth", { detail: api.user }));
      if (u) syncWishlist();
    });

    // ---------- wishlist sync ----------
    const slim = l => (Array.isArray(l) ? l : []).slice(0, 100).map(i => {
      const x = Object.assign({}, i);
      if (typeof x.img === "string" && x.img.indexOf("data:") === 0) x.img = "";
      return x;
    });
    let pushTimer;
    api.pushWishlist = list => {
      if (!api.user) return Promise.resolve();
      clearTimeout(pushTimer);
      return new Promise(res => {
        pushTimer = setTimeout(async () => {
          try { await fs.setDoc(fs.doc(db, "users", api.user.uid), clean({ wishlist: slim(list), updatedAt: Date.now() })); } catch (e) { console.warn("wishlist push failed", e); }
          res();
        }, 400);
      });
    };
    async function syncWishlist() {
      const uid = api.user.uid, flag = "onyx_wl_synced_" + uid;
      try {
        const snap = await fs.getDoc(fs.doc(db, "users", uid));
        const cloud = snap.exists() ? snap.data().wishlist || [] : [];
        const local = lsGet(WL_KEY) || [];
        let merged;
        if (!localStorage.getItem(flag)) {
          const seen = new Set(); merged = [];
          cloud.concat(local).forEach(i => { if (i && i.id && !seen.has(i.id)) { seen.add(i.id); merged.push(i); } });
          try { localStorage.setItem(flag, "1"); } catch (e) {}
        } else merged = cloud;
        lsSet(WL_KEY, merged);
        if (merged.length !== cloud.length) await fs.setDoc(fs.doc(db, "users", uid), clean({ wishlist: slim(merged), updatedAt: Date.now() }));
        document.dispatchEvent(new Event("onyx-wishlist-changed"));
      } catch (e) { console.warn("wishlist sync failed", e); }
    }

    // ---------- orders ----------
    const mkCode = () => "ON-" + Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
    const byNew = (a, b) => (b.createdAt || 0) - (a.createdAt || 0);
    const mapDocs = s => s.docs.map(d => Object.assign({ id: d.id }, d.data()));
    api.createOrder = async o => {
      if (!api.user) throw new Error("Sign in first");
      const now = Date.now(), code = mkCode();
      const data = clean({
        uid: api.user.uid, email: api.user.email, code,
        name: String(o.name || "").slice(0, 80), phone: String(o.phone || "").slice(0, 25), address: String(o.address || "").slice(0, 300),
        productId: String(o.productId), productName: String(o.productName || "").slice(0, 120), price: String(o.price || "").slice(0, 30),
        qty: Math.max(1, Math.min(5, parseInt(o.qty, 10) || 1)), payMethod: String(o.payMethod || "later").slice(0, 12),
        txnId: String(o.txnId || "").slice(0, 40), note: String(o.note || "").slice(0, 300),
        status: "pending", stockApplied: false, createdAt: now, updatedAt: now, history: [{ s: "pending", ts: now }]
      });
      const ref = await fs.addDoc(fs.collection(db, "orders"), data);
      return { id: ref.id, code };
    };
    api.watchMyOrders = cb => {
      if (!api.user) { cb([]); return () => {}; }
      return fs.onSnapshot(fs.query(fs.collection(db, "orders"), fs.where("uid", "==", api.user.uid)), s => cb(mapDocs(s).sort(byNew)), e => { console.warn(e); cb([]); });
    };
    api.cancelMyOrder = o => fs.updateDoc(fs.doc(db, "orders", o.id), { status: "cancelled", updatedAt: Date.now(), history: (o.history || []).concat([{ s: "cancelled", ts: Date.now(), note: "Cancelled by customer" }]) });
    api.watchAllOrders = cb => fs.onSnapshot(fs.collection(db, "orders"), s => cb(mapDocs(s).sort(byNew)), e => { console.warn(e); cb([]); });
    api.updateOrder = async (o, status, note) => {
      const batch = fs.writeBatch(db), now = Date.now();
      const holds = ["confirmed", "shipped", "delivered"].includes(status);
      let stockApplied = !!o.stockApplied;
      if (holds !== stockApplied) {
        const pr = fs.doc(db, "products", o.productId), ps = await fs.getDoc(pr);
        if (ps.exists()) {
          const cur = Number(ps.data().stock) || 0, q = Number(o.qty) || 1;
          batch.update(pr, { stock: holds ? Math.max(0, cur - q) : cur + q });
          stockApplied = holds;
        }
      }
      batch.update(fs.doc(db, "orders", o.id), { status, stockApplied, updatedAt: now, history: (o.history || []).concat([clean({ s: status, ts: now, note: note || "" })]) });
      await batch.commit();
    };
    api.deleteOrder = id => fs.deleteDoc(fs.doc(db, "orders", id));

    // ---------- reviews ----------
    api.watchReviews = cb => fs.onSnapshot(fs.query(fs.collection(db, "reviews"), fs.where("status", "==", "approved")), s => cb(mapDocs(s)), e => { console.warn(e); cb([]); });
    api.watchAllReviews = cb => fs.onSnapshot(fs.collection(db, "reviews"), s => cb(mapDocs(s).sort(byNew)), e => { console.warn(e); cb([]); });
    api.saveReview = async r => {
      if (!api.user) throw new Error("Sign in first");
      const id = r.productId + "__" + api.user.uid, ref = fs.doc(db, "reviews", id), now = Date.now();
      const rating = Math.max(1, Math.min(5, parseInt(r.rating, 10) || 5)), text = String(r.text || "").slice(0, 600);
      const ex = await fs.getDoc(ref);
      if (ex.exists()) return fs.updateDoc(ref, { rating, text, updatedAt: now });
      const data = { productId: r.productId, uid: api.user.uid, name: shortName(api.user.name), rating, text, status: "approved", verified: !!r.orderId, createdAt: now };
      if (r.orderId) data.orderId = r.orderId;
      return fs.setDoc(ref, data);
    };
    function shortName(n) { const p = String(n || "Customer").trim().split(/\s+/); return (p[0] + (p[1] ? " " + p[1][0] + "." : "")).slice(0, 30); }
    api.deleteReview = id => fs.deleteDoc(fs.doc(db, "reviews", id));
    api.moderateReview = (id, patch) => fs.updateDoc(fs.doc(db, "reviews", id), clean(patch));

    // ---------- admin product tools (same as before) ----------
    window.onyxDB = {
      signIn: api.signIn, signOut: api.signOut,
      save: (data, id, merge) => id ? fs.setDoc(fs.doc(db, "products", id), clean(data), { merge: true }) : fs.addDoc(fs.collection(db, "products"), clean(data)),
      remove: id => fs.deleteDoc(fs.doc(db, "products", id)),
      seed: async list => { for (const p of list) { const { id, ...rest } = p; await fs.setDoc(fs.doc(db, "products", id), clean(rest)); } }
    };
    document.dispatchEvent(new Event("onyx-cloud-ready"));
  })();
})();
