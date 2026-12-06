// School Hide & Seek - online server (ws). Created by NH Nirob.
const http = require("http");
const { WebSocketServer } = require("ws");
const BOTS = ["Rafi","Tuli","Babu","Mitu","Jony","Lima","Raju","Nila","Sajib"];
const PUBLIC_WAIT = Number(process.env.PUBLIC_WAIT_MS) || 60000; // public match: wait this long for real players, then fill with bots
const FULL_DELAY = Number(process.env.PUBLIC_FULL_MS) || 3000; // public room is full of real players: short countdown, then start

// ================= ACCOUNTS (login, profile, saved data, stats) =================
const fs = require("fs");
const crypto = require("crypto");
const path = require("path");
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "accounts.json");
let DB = { users: {}, tokens: {} }; // users[name_lower] = {name, salt, hash, created, profile, stats}; tokens[token] = name_lower
// ---- PERMANENT STORAGE. Render FREE wipes the disk whenever the server sleeps/restarts, so accounts are also stored in a private GitHub repo
// (set GH_TOKEN + GH_REPO in Render). Without them the data lives only in a local file and is LOST on every restart.
const GHT = process.env.GH_TOKEN || "", GHR = process.env.GH_REPO || "", GHP = process.env.GH_PATH || "accounts.json", GHB = process.env.GH_BRANCH || "";
const GHA = (process.env.GH_API || "https://api.github.com").replace(/\/$/, ""), GHD = Number(process.env.GH_DEBOUNCE_MS) || 5000, GHRETRY = Number(process.env.GH_RETRY_MS) || 15000;
const GH_ON = !!(GHT && GHR);
let dbReady = false, dbDirty = false, ghSha = null, ghBusy = false, ghTimer = null;
const ghH = () => ({ Authorization: "Bearer " + GHT, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "shs-server" });
const ghUrl = () => GHA + "/repos/" + GHR + "/contents/" + GHP.split("/").map(encodeURIComponent).join("/");
async function ghGet() {
  const u = ghUrl() + (GHB ? "?ref=" + encodeURIComponent(GHB) : ""), r = await fetch(u, { headers: ghH() });
  if (r.status === 404) return { missing: true };
  if (!r.ok) throw new Error("GitHub GET " + r.status);
  const j = await r.json(); let txt;
  if (j.content && j.encoding === "base64") txt = Buffer.from(j.content, "base64").toString("utf8");
  else { const r2 = await fetch(u, { headers: Object.assign(ghH(), { Accept: "application/vnd.github.raw+json" }) }); if (!r2.ok) throw new Error("GitHub RAW " + r2.status); txt = await r2.text(); }
  return { sha: j.sha, txt };
}
async function ghPut(txt, retry) {
  const body = { message: "accounts " + new Date().toISOString(), content: Buffer.from(txt).toString("base64") };
  if (ghSha) body.sha = ghSha; if (GHB) body.branch = GHB;
  const r = await fetch(ghUrl(), { method: "PUT", headers: Object.assign({ "Content-Type": "application/json" }, ghH()), body: JSON.stringify(body) });
  if ((r.status === 409 || r.status === 422) && !retry) { const g = await ghGet(); ghSha = g.missing ? null : g.sha; return ghPut(txt, true); }
  if (!r.ok) throw new Error("GitHub PUT " + r.status);
  const j = await r.json(); ghSha = (j.content && j.content.sha) || ghSha;
}
async function ghFlush() {
  clearTimeout(ghTimer); ghTimer = null;
  if (!GH_ON || !dbReady || !dbDirty) return;
  if (ghBusy) { ghTimer = setTimeout(ghFlush, 1500); return; }
  ghBusy = true; dbDirty = false;
  try { await ghPut(JSON.stringify(DB)); }
  catch (e) { dbDirty = true; console.log("github save failed:", e.message, "- will retry"); ghTimer = setTimeout(ghFlush, GHRETRY); }
  finally { ghBusy = false; if (dbDirty && !ghTimer) ghTimer = setTimeout(ghFlush, GHD); }
}
const normDB = (d) => { d = d && typeof d === "object" ? d : {}; d.users = d.users || {}; d.tokens = d.tokens || {}; return d; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function loadDB() {
  let local = null;
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); local = normDB(JSON.parse(fs.readFileSync(DB_FILE, "utf8"))); } catch (e) { /* no local file */ }
  if (!GH_ON) { DB = local || normDB(null); dbReady = true; console.log("WARNING: GH_TOKEN/GH_REPO not set - accounts are stored on the local disk only and are LOST when the server restarts."); return; }
  for (let i = 0; ; i++) {
    try {
      const g = await ghGet();
      if (g.missing) { ghSha = null; DB = local || normDB(null); dbDirty = true; } else { ghSha = g.sha; DB = normDB(JSON.parse(g.txt)); }
      dbReady = true; console.log("Accounts loaded from GitHub: " + Object.keys(DB.users).length + " users"); if (dbDirty) ghTimer = setTimeout(ghFlush, 500); return;
    } catch (e) { console.log("github load failed:", e.message); await wait(Math.min(15000, 1500 * (i + 1))); } // never start empty and overwrite the saved accounts
  }
}
let dbT = null;
const writeLocal = () => { try { fs.mkdirSync(DATA_DIR, { recursive: true }); const tmp = DB_FILE + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(DB)); fs.renameSync(tmp, DB_FILE); } catch (e) { console.log("db save failed", e.message); } };
const saveDB = () => { dbDirty = true; clearTimeout(dbT); dbT = setTimeout(writeLocal, 400); if (GH_ON && !ghTimer) ghTimer = setTimeout(ghFlush, GHD); };
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, async () => { writeLocal(); try { if (GH_ON && dbReady && dbDirty) { dbDirty = false; await ghPut(JSON.stringify(DB)); } } catch (e) { console.log("final github save failed", e.message); } process.exit(0); });
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString("hex");
const newStats = () => ({ matches: 0, wins: 0, seekerMatches: 0, seekerWins: 0, hiderMatches: 0, hiderWins: 0, tags: 0, xp: 0 });
const levelOf = (xp) => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 40));
const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const cleanProfile = (p) => {
  p = p && typeof p === "object" ? p : {};
  const o = {};
  if (typeof p.name === "string") o.name = p.name.slice(0, 12);
  if (p.look && typeof p.look === "object") { const j = JSON.stringify(p.look); if (j.length < 1500) o.look = JSON.parse(j); }
  if (typeof p.face === "string" && p.face.length < 8000 && (p.face === "" || p.face.startsWith("data:image/"))) o.face = p.face;
  if (p.settings && typeof p.settings === "object") { const j = JSON.stringify(p.settings); if (j.length < 8000) o.settings = JSON.parse(j); }
  if (typeof p.avatar === "string") o.avatar = p.avatar.slice(0, 4);
  if (typeof p.glb === "number") o.glb = p.glb ? 1 : 0;
  return o;
};
const publicUser = (u) => ({ user: u.name, profile: u.profile || {}, stats: Object.assign(newStats(), u.stats || {}), level: levelOf((u.stats || {}).xp || 0), created: u.created, history: (u.history || []).slice(0, 30) });
const rate = new Map(); // ip -> [timestamps] ; 12 auth tries / 5 min
const limited = (ip) => { const n = Date.now(), a = (rate.get(ip) || []).filter((t) => n - t < 300000); a.push(n); rate.set(ip, a); return a.length > 12; };
function newToken(key) { const t = crypto.randomBytes(24).toString("hex"); DB.tokens[t] = key; const mine = Object.keys(DB.tokens).filter((k) => DB.tokens[k] === key); if (mine.length > 6) for (const k of mine.slice(0, mine.length - 6)) delete DB.tokens[k]; return t; }
const userFromReq = (req) => { const h = String(req.headers.authorization || ""); const t = h.startsWith("Bearer ") ? h.slice(7) : ""; const key = DB.tokens[t]; return key && DB.users[key] ? DB.users[key] : null; };
function api(req, res) {
  const url = new URL(req.url, "http://x");
  const J = (code, obj) => { res.writeHead(code, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
  if (req.method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" }); return res.end(); }
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  const body = (cb) => { let b = ""; req.on("data", (c) => { b += c; if (b.length > 40000) { req.destroy(); } }); req.on("end", () => { let d = {}; try { d = JSON.parse(b || "{}"); } catch (e) { return J(400, { error: "Bad request" }); } cb(d); }); };
  const p = url.pathname;
  if (p === "/api/health") return J(200, { ok: 1, persist: GH_ON ? "github" : "local-disk-only", ready: dbReady, users: Object.keys(DB.users).length });
  if (!dbReady) return J(503, { error: "Account server is starting. Try again in a moment." });
  if (p === "/api/top" && req.method === "GET") {
    const arr = Object.values(DB.users).map((u) => ({ name: u.name, xp: (u.stats || {}).xp || 0, wins: (u.stats || {}).wins || 0, matches: (u.stats || {}).matches || 0, avatar: (u.profile || {}).avatar || "" })).sort((a, b) => b.xp - a.xp).slice(0, 20).map((u) => Object.assign(u, { level: levelOf(u.xp) }));
    return J(200, { top: arr });
  }
  if (p === "/api/register" && req.method === "POST") return body((d) => {
    if (limited(ip)) return J(429, { error: "Too many attempts, wait a few minutes" });
    const name = String(d.user || "").trim(), key = name.toLowerCase();
    if (!NAME_RE.test(name)) return J(400, { error: "Username: 3-16 letters, numbers or _" });
    if (String(d.pass || "").length < 6 || String(d.pass).length > 64) return J(400, { error: "Password must be 6-64 characters" });
    if (DB.users[key]) return J(409, { error: "Username already taken" });
    const salt = crypto.randomBytes(16).toString("hex");
    DB.users[key] = { name, salt, hash: hashPw(d.pass, salt), created: Date.now(), profile: cleanProfile(d.profile), stats: newStats() };
    const token = newToken(key); saveDB(); J(200, Object.assign({ token }, publicUser(DB.users[key])));
  });
  if (p === "/api/login" && req.method === "POST") return body((d) => {
    if (limited(ip)) return J(429, { error: "Too many attempts, wait a few minutes" });
    const key = String(d.user || "").trim().toLowerCase(), u = DB.users[key];
    if (!u) return J(401, { error: "Account not found. The server may have been reset: register again, or restore this account from this device.", code: "nouser" });
    let ok = false; try { ok = crypto.timingSafeEqual(Buffer.from(hashPw(d.pass, u.salt), "hex"), Buffer.from(u.hash, "hex")); } catch (e) { }
    if (!ok) return J(401, { error: "Wrong username or password", code: "badpass" });
    const token = newToken(key); saveDB(); J(200, Object.assign({ token }, publicUser(u)));
  });
  if (p === "/api/me" && req.method === "GET") { const u = userFromReq(req); return u ? J(200, publicUser(u)) : J(401, { error: "Not logged in" }); }
  if (p === "/api/profile" && req.method === "POST") return body((d) => {
    const u = userFromReq(req); if (!u) return J(401, { error: "Not logged in" });
    u.profile = Object.assign(u.profile || {}, cleanProfile(d.profile)); saveDB(); J(200, publicUser(u));
  });
  if (p === "/api/logout" && req.method === "POST") { const h = String(req.headers.authorization || ""); delete DB.tokens[h.slice(7)]; saveDB(); return J(200, { ok: 1 }); }
  if (p === "/api/password" && req.method === "POST") return body((d) => {
    const u = userFromReq(req); if (!u) return J(401, { error: "Not logged in" });
    if (hashPw(d.old, u.salt) !== u.hash) return J(401, { error: "Old password is wrong" });
    if (String(d.pass || "").length < 6 || String(d.pass).length > 64) return J(400, { error: "Password must be 6-64 characters" });
    u.salt = crypto.randomBytes(16).toString("hex"); u.hash = hashPw(d.pass, u.salt); saveDB(); J(200, { ok: 1 });
  });
  return J(404, { error: "Not found" });
}
// match result -> stats (decided by the server, not by the client)
function recordResult(r, winner) {
  if (r.recorded) return; r.recorded = true;
  for (const x of r.roster || []) {
    if (x.bot) continue; const q = r.players.get(x.id); const key = q && q.acct; if (!key || !DB.users[key]) continue;
    const st = DB.users[key].stats = Object.assign(newStats(), DB.users[key].stats || {});
    const seeker = x.id === r.seeker, won = (winner === "s") === seeker;
    st.matches++; st.xp += 15; if (seeker) { st.seekerMatches++; if (won) st.seekerWins++; } else { st.hiderMatches++; if (won) st.hiderWins++; }
    if (won) { st.wins++; st.xp += 35; }
    const tg = (r.tags && r.tags[x.id]) || 0, before = st.xp - 15 - (won ? 35 : 0);
    st.xp += Math.min(40, tg) * 5; st.tags += tg;
    const u = DB.users[key]; u.history = u.history || [];
    u.history.unshift({ t: Date.now(), role: seeker ? "s" : "h", won: !!won, tags: tg, xp: st.xp - before, mode: (r.cfg && r.cfg.mode) || "classic", n: (r.roster || []).length, real: (r.roster || []).filter((q) => !q.bot).length });
    if (u.history.length > 30) u.history.length = 30;
  }
  saveDB();
}
const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) return api(req, res);
  res.writeHead(200, { "Access-Control-Allow-Origin": "*", "Content-Type": "text/plain" });
  res.end("School Hide & Seek server OK");
});
const wss = new WebSocketServer({ server });
const rooms = new Map();
let nid = 1;
const send = (ws, t, d) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t, d })); };
const pub = (r) => ({
  code: r.code, host: r.host, phase: r.phase,
  players: [...r.players.values()].map((p) => ({ id: p.id, name: p.name, ready: p.ready, look: p.look || null, av: p.av || "" })),
  bots: BOTS.slice(0, r.bots), cfg: r.cfg,
  pub: !!r.pub, left: r.pub && r.pd ? Math.max(0, r.pd - Date.now()) : 0,
});
const sync = (r) => { const m = pub(r); for (const p of r.players.values()) send(p.ws, "lobby", m); };
const all = (r, t, d, except) => { for (const p of r.players.values()) if (p.ws && p.ws !== except) send(p.ws, t, d); };

function removeLobby(r, p) {
  r.players.delete(p.id);
  if (!r.players.size) { clearTimeout(r.pt); rooms.delete(r.code); return; }
  if (r.host === p.id) r.host = r.players.keys().next().value;
  sync(r);
}
// ----- public matchmaking -----
const openPublic = () => { for (const r of rooms.values()) if (r.pub && r.phase === "lobby" && r.players.size < 8) return r; return null; };
const pubSchedule = (r, ms) => { clearTimeout(r.pt); r.pd = Date.now() + ms; r.pt = setTimeout(() => pubStart(r), ms); };
function pubStart(r) {
  clearTimeout(r.pt);
  if (!r.pub || r.phase !== "lobby" || !r.players.size) return;
  r.bots = Math.max(0, 8 - r.players.size); // not enough real players in time: bots fill every empty slot
  startMatch(r);
}
function startMatch(r) {
  clearTimeout(r.pt);
  r.pub = false; // after the match the room works like a normal private room (Play Again)
  if (r.players.size + r.bots < 5) r.bots = 5 - r.players.size;
  r.phase = "started";
  r.live = false;
  r.attached = new Set();
  r.dead = new Set();
  r.ended = null;
  r.roster = [...r.players.values()].map((p) => ({ id: p.id, name: p.name, bot: 0 }));
  for (let i = 0; i < r.bots; i++) r.roster.push({ id: "b" + i, name: BOTS[i], bot: 1 });
  all(r, "start", {});
  r.timer = setTimeout(() => go(r), 20000);
}
function go(r) {
  if (r.live) return;
  clearTimeout(r.timer);
  r.live = true;
  for (const p of [...r.players.values()]) if (!r.attached.has(p.id)) r.players.delete(p.id);
  r.roster = r.roster.filter((x) => x.bot || r.players.has(x.id));
  for (const x of r.roster) if (!x.bot) { const q = r.players.get(x.id); x.look = q && q.look; }
  if (!r.players.size) { rooms.delete(r.code); return; }
  r.host = r.players.keys().next().value;
  r.seeker = null;
  r.rps = {};
  all(r, "go", { roster: r.roster, host: r.host, cfg: r.cfg, rps: true });
  r.rt = setTimeout(() => finishRps(r), 7500);
}
function finishRps(r) {
  if (r.seeker || !r.roster) return;
  clearTimeout(r.rt);
  const ch = {};
  for (const x of r.roster) ch[x.id] = (!x.bot && r.rps && r.rps[x.id] != null) ? r.rps[x.id] : Math.floor(Math.random() * 3);
  const ids = r.roster.map((x) => x.id), set = [...new Set(ids.map((i) => ch[i]))];
  let cand = ids.slice(), tie = true;
  if (set.length === 2) {
    tie = false;
    const loser = (((set[0] - set[1] + 3) % 3) === 1) ? set[1] : set[0];
    cand = ids.filter((i) => ch[i] === loser);
  }
  const humans = new Set(r.roster.filter((x) => !x.bot).map((x) => x.id));
  let pool = cand;
  if (humans.size > 3) { const hc = cand.filter((i) => humans.has(i)); pool = hc.length ? hc : [...humans]; }
  r.seeker = pool[Math.floor(Math.random() * pool.length)];
  all(r, "rpsres", { seeker: r.seeker, ch, tie });
}
function drop(r, id) {
  r.players.delete(id);
  r.roster = (r.roster || []).filter((x) => x.id !== id);
  all(r, "left", { id });
  if (!r.players.size) { rooms.delete(r.code); return; }
  if (r.host === id) { r.host = r.players.keys().next().value; all(r, "host", { host: r.host }); }
  if (r.seeker === id && !r.ended) { r.ended = "h"; recordResult(r, "h"); all(r, "ev", { k: "end", w: "h" }); }
}
function resetToLobby(r) {
  r.phase = "lobby"; r.live = false; r.roster = null; r.seeker = null;
  r.dead = new Set(); r.ended = null; r.attached = new Set(); r.recorded = false; r.tags = {};
  for (const p of r.players.values()) {
    p.ready = false; p.back = true;
    clearTimeout(p.dt); clearTimeout(p.bt);
    p.bt = setTimeout(() => { if (!p.ws && r.players.get(p.id) === p) removeLobby(r, p); }, 90000);
  }
}
function leave(ws) {
  const r = ws.room;
  if (!r) return;
  ws.room = null;
  const p = r.players.get(ws.id);
  if (!p || p.ws !== ws) return;
  if (r.phase === "started") {
    p.ws = null;
    if (r.live) p.dt = setTimeout(() => { if (!p.ws && r.players.get(p.id) === p) drop(r, p.id); }, 30000);
    return;
  }
  if (p.back) { p.ws = null; return; }
  removeLobby(r, p);
}

const cleanLook = (l) => { if (!l || typeof l !== "object") return null; try { const j = JSON.stringify(l); if (j.length > 600) return null; const o = JSON.parse(j); for (const k of Object.keys(o)) { const v = o[k]; if (k === "ac") { if (!Array.isArray(v)) delete o.ac; else o.ac = v.filter((x) => typeof x === "string").slice(0, 8).map((x) => x.slice(0, 10)); } else if (typeof v !== "number" && typeof v !== "string") delete o[k]; else if (typeof v === "string") o[k] = v.slice(0, 10); } return o; } catch (e) { return null; } };
const acctOf = (tok) => { const key = DB.tokens[String(tok || "")]; return key && DB.users[key] ? key : null; };
wss.on("connection", (ws) => {
  ws.id = "p" + nid++;
  ws.room = null;
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });
  ws.on("message", (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.t === "ping") return;
    const d = m.d || {};
    if (m.t === "attach") {
      const r = rooms.get(String(d.code || "").toUpperCase());
      const p = r && r.players.get(d.id);
      if (!p || r.phase !== "started") return send(ws, "err", "Match not available");
      if (!r.live) {
        p.ws = ws; ws.id = d.id; ws.room = r;
        p.look = (d.look && typeof d.look === "object") ? d.look : undefined;
        if (acctOf(d.tok)) p.acct = acctOf(d.tok);
        r.attached.add(d.id);
        send(ws, "match", {});
        if (r.attached.size >= r.players.size) go(r);
      } else {
        clearTimeout(p.dt);
        p.ws = ws; ws.id = d.id; ws.room = r;
        send(ws, "resumed", { dead: [...r.dead], end: r.ended, host: r.host, seeker: r.seeker });
      }
      return;
    }
    if (m.t === "relobby") {
      const r = rooms.get(String(d.code || "").toUpperCase());
      const p = r && r.players.get(d.id);
      if (!p || r.phase !== "lobby") return send(ws, "err", "Room not available");
      clearTimeout(p.bt);
      p.back = false; p.ready = false; p.ws = ws; ws.id = d.id; ws.room = r;
      send(ws, "joined", { id: d.id });
      sync(r);
      return;
    }
    if (m.t === "public") {
      leave(ws);
      const name = String(d.name || "Player").slice(0, 12);
      let r = openPublic();
      if (!r) {
        let code; do { code = ""; for (let i = 0; i < 5; i++) code += "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]; } while (rooms.has(code));
        r = { code, host: null, phase: "lobby", pub: true, players: new Map(), bots: 0, cfg: { wx: "sunny", hw: 0, cyc: 0, mode: "classic" }, dead: new Set(), ended: null };
        rooms.set(code, r);
        pubSchedule(r, PUBLIC_WAIT);
      }
      ws.room = r;
      r.players.set(ws.id, { id: ws.id, name, ready: true, ws, acct: acctOf(d.tok), look: cleanLook(d.look), av: String(d.av || "").slice(0, 4) });
      if (!r.host) r.host = ws.id;
      if (r.players.size >= 8) pubSchedule(r, FULL_DELAY);
      send(ws, "joined", { id: ws.id });
      sync(r);
      return;
    }
    if (m.t === "create" || m.t === "join") {
      leave(ws);
      const code = String(d.code || "").toUpperCase().slice(0, 5);
      const name = String(d.name || "Player").slice(0, 12);
      let r = rooms.get(code);
      if (m.t === "create") {
        if (r) return send(ws, "err", "Code already in use, try again");
        r = { code, host: null, phase: "lobby", players: new Map(), bots: 0, cfg: { wx: "sunny", hw: 0, cyc: 0, mode: "classic" }, dead: new Set(), ended: null };
        rooms.set(code, r);
      } else {
        if (!r) return send(ws, "err", "Room " + code + " not found");
        if (r.phase !== "lobby") return send(ws, "err", "Match already started");
        if (r.players.size >= 8) return send(ws, "err", "Room is full");
        if (r.players.size + r.bots >= 8) r.bots--;
      }
      ws.room = r;
      r.players.set(ws.id, { id: ws.id, name, ready: !!r.pub, ws, acct: acctOf(d.tok), look: cleanLook(d.look), av: String(d.av || "").slice(0, 4) });
      if (!r.host) r.host = ws.id;
      if (r.pub && r.players.size >= 8) pubSchedule(r, FULL_DELAY);
      send(ws, "joined", { id: ws.id });
      sync(r);
      return;
    }
    const r = ws.room;
    if (!r) return;
    if (r.live) {
      if (m.t === "st") {
        if (d.id !== ws.id && !(ws.id === r.host && String(d.id).startsWith("b"))) d.id = ws.id;
        all(r, "st", d, ws);
      } else if (m.t === "ev") {
        if (d.k === "elim" && d.id) { r.dead.add(d.id); r.tags = r.tags || {}; if (r.seeker) r.tags[r.seeker] = (r.tags[r.seeker] || 0) + 1; }
        if (d.k === "rev" && d.id) r.dead.delete(d.id);
        if (d.k === "end" && !r.ended) { r.ended = d.w || "h"; recordResult(r, r.ended); }
        all(r, "ev", d, ws);
      } else if (m.t === "chat") {
        const text = String(d.text || "").slice(0, 120);
        if (!text) return;
        const me = r.players.get(ws.id);
        for (const q of r.players.values()) {
          if (!q.ws) continue;
          if (d.team && ((q.id === r.seeker) !== (ws.id === r.seeker))) continue;
          send(q.ws, "chat", { from: me ? me.name : "?", text, team: !!d.team });
        }
      } else if (m.t === "sig") {
        const q = r.players.get(d.to);
        if (q && q.ws) send(q.ws, "sig", { from: ws.id, s: d.s });
      } else if (m.t === "rps") {
        if (!r.seeker && r.rps) {
          r.rps[ws.id] = ((Number(d.c) % 3) + 3) % 3;
          if (r.roster.filter((x) => !x.bot).every((x) => r.rps[x.id] != null)) finishRps(r);
        }
      } else if (m.t === "again" && r.ended) {
        const me = r.players.get(ws.id);
        all(r, "again", { by: me ? me.name : "?" });
        resetToLobby(r);
      }
      return;
    }
    if (r.phase !== "lobby" || r.pub) return;
    const p = r.players.get(ws.id);
    if (m.t === "ready" && p) { p.ready = !!d.v; sync(r); }
    else if (m.t === "cfg" && ws.id === r.host) {
      r.cfg = {
        wx: ["sunny", "cloudy", "rainy", "foggy", "evening", "night"].includes(d.wx) ? d.wx : "sunny",
        hw: d.hw ? 1 : 0, cyc: d.cyc ? 1 : 0,
        mode: ["classic", "quick", "hardcore"].includes(d.mode) ? d.mode : "classic",
      };
      sync(r);
    } else if (m.t === "bots" && ws.id === r.host) {
      r.bots = Math.max(0, Math.min(8 - r.players.size, Math.floor(Number(d.n) || 0)));
      sync(r);
    } else if (m.t === "start" && ws.id === r.host && [...r.players.values()].every((x) => x.ready)) startMatch(r);
  });
  ws.on("close", () => leave(ws));
});
setInterval(() => {
  wss.clients.forEach((ws) => { if (!ws.isAlive) return ws.terminate(); ws.isAlive = false; ws.ping(); });
}, 25000);
server.listen(process.env.PORT || 2567);
console.log("Server listening");
loadDB();
