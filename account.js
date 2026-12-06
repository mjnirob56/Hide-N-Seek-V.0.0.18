/* School Hide & Seek - account client (login, cloud save, stats). Created by NH Nirob.
   Shared by game.html and index.html. Works without the server too: the account, the last stats and the profile are cached on the device. */
(function (g) {
  'use strict';
  var API = 'https://school-hide-seek.onrender.com';
  var K = 'shs_acct';
  var A = { api: API, user: null, token: null, info: null, pending: null, _t: null, _ls: [] };
  var ls = function () { try { return g.localStorage; } catch (e) { return null; } };
  try { var j = JSON.parse(ls().getItem(K) || 'null'); if (j && j.token) { A.user = j.user; A.token = j.token; A.info = j.info || null; A.pending = j.pending || null; } } catch (e) { }
  var persist = function () { try { ls().setItem(K, JSON.stringify({ user: A.user, token: A.token, info: A.info, pending: A.pending })); } catch (e) { } };
  var fire = function () { A._ls.forEach(function (f) { try { f(A); } catch (e) { } }); };
  A.onchange = function (f) { A._ls.push(f); };
  A.isIn = function () { return !!A.token; };

  function call(path, method, body, timeout) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, to = ctl ? setTimeout(function () { ctl.abort(); }, timeout || 75000) : null;
    var h = { 'Content-Type': 'application/json' }; if (A.token) h.Authorization = 'Bearer ' + A.token;
    return g.fetch(A.api + path, { method: method || 'GET', headers: h, body: body ? JSON.stringify(body) : undefined, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (to) clearTimeout(to); return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); })
      .catch(function () { if (to) clearTimeout(to); return { ok: false, status: 0, j: { error: 'Server not reachable. It may be waking up - wait a minute and try again.' } }; });
  }
    var BK = 'shs_acct_bk';
  A.backup = function () { try { var b = JSON.parse(ls().getItem(BK) || 'null'); return b && b.user ? b : null; } catch (e) { return null; } };
  function adopt(j) { A.token = j.token || A.token; A.user = j.user; try { ls().setItem(BK, JSON.stringify({ user: j.user, profile: j.profile || {}, at: Date.now() })); } catch (e) { } A.info = { user: j.user, level: j.level, stats: j.stats, profile: j.profile, created: j.created, history: j.history || [] }; persist(); fire(); }

  A.register = function (user, pass, profile) { return call('/api/register', 'POST', { user: user, pass: pass, profile: profile || {} }).then(function (r) { if (r.ok) adopt(r.j); return r; }); };
  A.login = function (user, pass) { return call('/api/login', 'POST', { user: user, pass: pass }).then(function (r) { if (r.ok) adopt(r.j); return r; }); };
  // the server forgot this account (free hosting reset): create it again with the SAME name and the password just typed, from the copy on this device
  A.restore = function (user, pass) { var b = A.backup(); if (!b || String(b.user).toLowerCase() !== String(user).toLowerCase()) return Promise.resolve({ ok: false, status: 0, j: { error: 'No saved copy of this account on this device' } }); return A.register(b.user, pass, b.profile); };
  A.me = function () {
    if (!A.token) return Promise.resolve({ ok: false, status: 401, j: { error: 'Not logged in' } });
    return call('/api/me', 'GET').then(function (r) { if (r.ok) adopt(r.j); else if (r.status === 401) A.clear(); return r; });
  };
  A.clear = function () { A.token = null; A.user = null; A.info = null; A.pending = null; persist(); fire(); };
  A.logout = function () { var t = A.token; var p = t ? call('/api/logout', 'POST', {}, 8000) : Promise.resolve(); A.clear(); return p; };
  // debounced cloud save of the profile (name, look, face, settings). If the server is asleep it is kept and retried.
  A.push = function (profile, now) {
    if (!A.token) return Promise.resolve(null);
    A.pending = profile; persist();
    clearTimeout(A._t);
    if (now) return A.flush();
    A._t = setTimeout(A.flush, 3500); return Promise.resolve(null);
  };
  A.flush = function () {
    clearTimeout(A._t); if (!A.token || !A.pending) return Promise.resolve(null);
    var p = A.pending;
    return call('/api/profile', 'POST', { profile: p }).then(function (r) { if (r.ok) { if (A.pending === p) A.pending = null; adopt(r.j); } else if (r.status === 401) A.clear(); return r; });
  };
  A.top = function () { return call('/api/top', 'GET', null, 20000); };
  A.password = function (o, n) { return call('/api/password', 'POST', { old: o, pass: n }); };
  g.ACC = A;
  if (typeof module !== 'undefined') module.exports = A;
})(typeof window !== 'undefined' ? window : globalThis);
