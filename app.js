"use strict";
/* Pasapalabra de la cena.
   No hay servidor propio: los móviles se hablan por un servidor público de mensajes (MQTT).
   Un móvil administrador lleva la partida (el "motor"); el otro administrador le manda órdenes
   y toma el relevo solo si el primero deja de dar señales. */
const BROKERS = ["wss://broker.hivemq.com:8884/mqtt", "wss://broker.emqx.io:8084/mqtt", "wss://test.mosquitto.org:8081/mqtt"];
const PREFIX = "pasacena/v1";
const PARAMS = new URLSearchParams(location.search);
const app = document.getElementById("app");
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rand = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => "abcdefghjkmnpqrstuvwxyz23456789"[x % 31]).join("");
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const clean = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
const matches = (text, answer) => answer.split("/").some(a => norm(a) === norm(text));
const mmss = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
const count = (str, ch) => str.split(ch).length - 1;

let myId = store.get("pc-id");
if (!myId) { myId = rand(10); store.set("pc-id", myId); }

/* ---------- conexión ---------- */
let mq = null, connected = false;
function connect(bi, topics, onMsg, onUp) {
  mq = mqtt.connect(PARAMS.get("broker") || BROKERS[bi], { clientId: "pc_" + rand(12), clean: true, keepalive: 20, reconnectPeriod: 2000, connectTimeout: 8000 });
  mq.on("connect", () => { connected = true; mq.subscribe(topics, { qos: 1 }); onUp(); });
  mq.on("close", () => { connected = false; onUp(); });
  mq.on("error", () => {});
  mq.on("message", (topic, buf, packet) => {
    let d; try { d = JSON.parse(buf.toString()); } catch { return; }
    if (d && typeof d === "object") onMsg(topic, d, packet.retain);
  });
}
function publish(topic, data, retain) {
  if (!mq || !connected) return false;
  mq.publish(topic, JSON.stringify(data), { qos: 1, retain: !!retain });
  return true;
}

/* ---------- piezas de pantalla ---------- */
const letters = (S, t) => ROSCOS[S.rosco[t]].letras;
const question = S => letters(S, S.turn)[S.cur[S.turn]];
function roscoHTML(S, t, clock) {
  const L = letters(S, t);
  return `<div class="rosco t${t}">` + L.map((l, i) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / L.length;
    return `<i class="s${S.st[t][i]}${i === S.cur[t] && S.ph === "play" ? " cur" : ""}" style="left:${(50 + 44 * Math.cos(a)).toFixed(2)}%;top:${(50 + 44 * Math.sin(a)).toFixed(2)}%">${l[0]}</i>`;
  }).join("") + `<div class="mid"><b>${esc(S.names[t])}</b><span data-clock>${mmss(clock)}</span></div></div>`;
}
const scoreHTML = S => `<div class="score">` + [0, 1].map(t =>
  `<div class="t${t} ${S.ph === "play" && S.turn === t ? "turn" : ""}"><b>${esc(S.names[t])}</b><span>${count(S.st[t], "1")} ✓ · ${count(S.st[t], "2")} ✗</span><p class="mute" ${S.ph === "play" && S.turn === t ? "data-clock" : ""}>${mmss(S.time[t])}</p></div>`).join("") + `</div>`;
const questionHTML = (q, extra = "") => `<div class="card q"><p class="letter">${q[1] === "E" ? "Empieza por" : "Contiene la"} ${q[0]}</p><p class="def">${esc(q[2])}</p>${extra}</div>`;
function endHTML(S) {
  const key = t => [count(S.st[t], "1"), -count(S.st[t], "2"), S.time[t]];
  const a = key(0), b = key(1), i = a.findIndex((v, k) => v !== b[k]);
  const title = i < 0 ? "¡Empate!" : `¡Gana ${esc(S.names[a[i] > b[i] ? 0 : 1])}!`;
  return `<h1>${title}</h1>` + scoreHTML(S) + [0, 1].map(t => `<div class="card t${t}"><h2>${esc(S.names[t])}</h2><p class="mute">` +
    letters(S, t).map((l, k) => `${["·", "✓", "✗"][S.st[t][k]]} <b>${l[0]}</b> ${esc(l[3].split("/")[0])}`).join("<br>") + `</p></div>`).join("");
}
function qrHTML(url) {
  const q = qrcode(0, "M"); q.addData(url); q.make();
  return `<div class="qr">${q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}</div><p class="url">${esc(url)}</p>`;
}
/* compara pantallas sin contar el reloj, que se actualiza aparte */
const still = h => h.replace(/(data-clock>)[^<]*/g, "$1");
const link = hash => location.origin + location.pathname + location.search + hash;

/* ================= ADMINISTRADOR ================= */
function startAdmin(room, bi, key) {
  const T = `${PREFIX}/${room}`, SKEY = "pc-state-" + room;
  const fresh = () => ({ v: 1, term: 0, rev: 0, host: myId, ph: "lobby", names: ["Grupo 1", "Grupo 2"], rosco: [0, 1], dur: 150,
    turn: 0, run: false, time: [150, 150], cur: [0, 0], st: ROSCOS.slice(0, 2).map(r => "0".repeat(r.letras.length)),
    q: 0, pend: null, lead: [null, null], sug: [[], []], members: [0, 0], msg: "" });
  let S = store.get(SKEY) || fresh();
  let engine = false, lastOther = 0, openedAt = 0, lastTick = Date.now(), lastSent = 0, recvAt = Date.now();
  let showQR = "", history = [], players = {};

  /* ---- quién lleva la partida ---- */
  const newer = d => d.term > S.term || (d.term === S.term && (d.host !== S.host ? d.host > S.host : d.rev > S.rev));
  function onState(d, retained) {
    if (d.v !== 1 || d.host === myId) return;
    if (!newer(d)) return;
    if (!retained) lastOther = Date.now();
    S = d; recvAt = Date.now(); engine = false; history = []; store.set(SKEY, S); render();
  }
  function takeOver() {
    engine = true; S.term++; S.host = myId; S.run = false;
    changed();
  }
  function changed() {
    S.rev++;
    for (const t of [0, 1]) {
      const l = S.lead[t];
      if (l) l.on = isOn(l.id);
      S.members[t] = Object.values(players).filter(p => p.team === t && Date.now() - p.at < 15000).length;
    }
    store.set(SKEY, S); send(); render();
  }
  function send() { lastSent = Date.now(); publish(`${T}/state`, S, true); }
  const isOn = id => !!players[id] && Date.now() - players[id].at < 15000;

  /* ---- reglas ---- */
  const left = t => S.time[t] > 0 && S.st[t].includes("0");
  function snapshot() { history.push(JSON.stringify([S.ph, S.turn, S.time, S.cur, S.st])); if (history.length > 40) history.shift(); }
  function newQuestion() { S.q++; S.pend = null; S.sug = [[], []]; }
  function advance(t) {
    const n = S.st[t].length;
    for (let k = 1; k <= n; k++) { const i = (S.cur[t] + k) % n; if (S.st[t][i] === "0") { S.cur[t] = i; return; } }
  }
  function passTurn() {
    S.run = false;
    if (left(1 - S.turn)) S.turn = 1 - S.turn;
    else if (!left(S.turn)) { S.ph = "end"; }
  }
  function resolve(kind) { // "1" acierto, "2" fallo, "0" pasapalabra
    if (S.ph !== "play") return;
    snapshot();
    const t = S.turn, i = S.cur[t], q = question(S), resume = S.run || !!S.pend;
    S.st[t] = S.st[t].slice(0, i) + kind + S.st[t].slice(i + 1);
    advance(t);
    S.msg = `${q[0]}: ${kind === "1" ? "¡correcto!" : kind === "2" ? "fallo, era " + q[3].split("/")[0] : "pasapalabra"}`;
    if (kind === "1" && left(t)) S.run = resume; else passTurn();
    newQuestion(); changed();
  }

  const actions = {
    start() {
      S.ph = "play"; S.turn = 0; S.run = false; S.cur = [0, 0]; S.msg = "";
      S.st = S.rosco.map(r => "0".repeat(ROSCOS[r].letras.length));
      S.time = [S.dur, S.dur]; history = []; newQuestion();
    },
    begin() { if (S.ph === "play" && left(S.turn) && !S.pend) { S.run = true; S.msg = ""; } },
    pause() { S.run = false; },
    ok() { resolve("1"); }, ko() { resolve("2"); }, pasa() { resolve("0"); },
    undo() {
      const p = history.pop(); if (!p) return;
      [S.ph, S.turn, S.time, S.cur, S.st] = JSON.parse(p); S.run = false; S.msg = "Corregido por el administrador"; newQuestion();
    },
    end() { snapshot(); S.ph = "end"; S.run = false; S.pend = null; },
    lobby() { S.ph = "lobby"; S.run = false; S.pend = null; },
    name(a) { S.names[a.t] = clean(a.name, 24) || "Grupo " + (a.t + 1); },
    rosco(a) { if (S.ph !== "lobby" || !ROSCOS[a.r]) return; if (S.rosco[1 - a.t] === a.r) S.rosco[1 - a.t] = S.rosco[a.t]; S.rosco[a.t] = a.r;
      S.st = S.rosco.map(r => "0".repeat(ROSCOS[r].letras.length)); S.cur = [0, 0]; },
    dur(a) { if (S.ph === "lobby" && a.s >= 30 && a.s <= 600) { S.dur = a.s; S.time = [a.s, a.s]; } },
    unlead(a) { S.lead[a.t] = null; }
  };
  function doCmd(name, arg) { if (actions[name]) { actions[name](arg || {}); changed(); } }
  function cmd(name, arg) { // desde los botones de este móvil
    if (engine) doCmd(name, arg);
    else publish(`${T}/adm/${key}`, { name, arg, q: S.q });
  }

  /* ---- mensajes de los jugadores ---- */
  function onPlayer(d) {
    if (typeof d.id !== "string") return;
    const t = d.team === 0 || d.team === 1 ? d.team : null, name = clean(d.name, 16);
    if (!name) return;
    if (d.t === "bye") delete players[d.id];
    else players[d.id] = { team: t, name, at: Date.now() };
    if (!engine) return;
    const lead = t === null ? null : S.lead[t];
    let ch = false;
    for (const k of [0, 1]) if (S.lead[k] && S.lead[k].id === d.id && (k !== t || d.t === "bye")) { S.lead[k] = null; ch = true; }
    if (d.t === "lead" && t !== null && (!lead || lead.id === d.id || !isOn(lead.id))) { S.lead[t] = { id: d.id, name, on: true }; ch = true; }
    const mine = t !== null && S.lead[t] && S.lead[t].id === d.id;
    const inTurn = mine && S.ph === "play" && S.turn === t && S.run && d.q === S.q;
    if (d.t === "sug" && t !== null && S.ph === "play" && d.q === S.q && clean(d.text, 40)) {
      S.sug[t] = S.sug[t].filter(s => norm(s.text) !== norm(d.text)).concat({ name, text: clean(d.text, 40) }).slice(-12); ch = true;
    }
    if (d.t === "pasa" && inTurn) return resolve("0");
    if (d.t === "ans" && inTurn && clean(d.text, 40)) {
      if (matches(d.text, question(S)[3])) return resolve("1");
      S.pend = { text: clean(d.text, 40) }; S.run = false; ch = true; // decide el administrador
    }
    if (d.t === "tname" && mine && S.ph === "lobby") { actions.name({ t, name: d.name2 }); ch = true; }
    const n = [0, 1].map(k => Object.values(players).filter(p => p.team === k && Date.now() - p.at < 15000).length);
    if (ch || n[0] !== S.members[0] || n[1] !== S.members[1]) changed();
  }

  connect(bi, [`${T}/state`, `${T}/up`, `${T}/adm/${key}`], (topic, d, retained) => {
    if (topic === `${T}/state`) onState(d, retained);
    else if (topic === `${T}/up`) onPlayer(d);
    else if (engine && !retained && (d.q === S.q || !["ok", "ko", "pasa"].includes(d.name))) doCmd(d.name, d.arg);
  }, () => { if (connected) openedAt = Date.now(); render(); });

  setInterval(() => {
    const now = Date.now(), dt = (now - lastTick) / 1000; lastTick = now;
    if (dt > 4) { engine = false; openedAt = now; } // el móvil estuvo dormido: escuchar antes de mandar
    if (!connected) return;
    if (!engine) {
      // Si nadie más da señales, este móvil lleva la partida.
      const wait = S.host === myId ? 2000 : 6000;
      if (now - openedAt > wait && now - lastOther > 6000) takeOver();
    } else {
      if (S.ph === "play" && S.run) {
        S.time[S.turn] = Math.max(0, S.time[S.turn] - dt);
        if (S.time[S.turn] === 0) { snapshot(); S.msg = `Tiempo agotado para ${S.names[S.turn]}`; passTurn(); newQuestion(); changed(); }
      }
      if (now - lastSent > 1000) changed();
    }
    paintClock();
  }, 200);
  const clockNow = () => S.time[S.turn] - (!engine && S.run ? (Date.now() - recvAt) / 1000 : 0);
  function paintClock() { if (S.ph === "play") document.querySelectorAll("[data-clock]").forEach(e => e.textContent = mmss(clockNow())); }

  /* ---- pantalla ---- */
  let painted = "";
  function render() {
    if (document.activeElement && document.activeElement.matches("input,select")) return; // no pisar lo que se escribe
    const status = !connected ? "Conectando…" : engine ? "Este móvil lleva la partida" : "Copiloto: el otro administrador lleva la partida";
    let h = `<p class="mute center">Administrador · sala <b>${room}</b><br>${status}</p>`;
    if (S.ph === "lobby") {
      h += `<h1>Preparar partida</h1>` + [0, 1].map(t => `<div class="card t${t}"><h2 style="color:var(--c)">Grupo ${t + 1}</h2>
        <input data-name="${t}" maxlength="24" value="${esc(S.names[t])}" aria-label="Nombre del grupo">
        <div class="row"><select data-rosco="${t}" aria-label="Rosco">${ROSCOS.map((r, i) => `<option value="${i}" ${S.rosco[t] === i ? "selected" : ""}>${esc(r.nombre)}</option>`).join("")}</select></div>
        <p class="mute">${S.members[t]} conectado(s) · ${S.lead[t] ? "responde: <b>" + esc(S.lead[t].name) + "</b>" : "sin responsable"}</p>
        ${S.lead[t] ? `<button data-unlead="${t}">Quitar responsable</button>` : ""}</div>`).join("") +
        `<div class="card"><h2>Tiempo por grupo</h2><select id="dur">${[60, 90, 120, 150, 180, 240].map(s => `<option value="${s}" ${S.dur === s ? "selected" : ""}>${mmss(s)}</option>`).join("")}</select></div>
        <button class="big gold" data-cmd="start">Empezar partida</button>`;
    } else if (S.ph === "play") {
      const q = question(S);
      h += scoreHTML(S) + `<div class="small-ring">${roscoHTML(S, S.turn, clockNow())}</div>` + (S.msg ? `<p class="center">${esc(S.msg)}</p>` : "") +
        questionHTML(q, `<p>Respuesta: <b>${esc(q[3].split("/").join(" / "))}</b></p>`);
      if (S.pend) h += `<div class="card center"><p>Han respondido:</p><h1>«${esc(S.pend.text)}»</h1><p class="mute">No coincide exactamente. ¿La das por buena?</p></div>`;
      else h += S.run ? `<button class="big" data-cmd="pause">⏸ Pausar reloj</button>` : `<button class="big gold" data-cmd="begin">▶ Empieza ${esc(S.names[S.turn])}</button>`;
      h += `<div class="row"><button class="ok" data-cmd="ok">✓ Correcta</button><button class="ko" data-cmd="ko">✗ Fallo</button></div>
        <button class="big" data-cmd="pasa">Pasapalabra</button>
        <div class="row"><button data-cmd="undo">↩ Deshacer</button><button data-cmd="end" data-ask="¿Terminar la partida?">Terminar</button><button data-cmd="lobby" data-ask="¿Volver a preparar? Se pierde esta partida.">Reiniciar</button></div>`;
    } else h += endHTML(S) + `<button class="big gold" data-cmd="lobby">Nueva partida</button>`;
    h += `<div class="row"><button data-qr="play">QR jugadores</button><button data-qr="adm">Enlace 2.º admin</button></div>`;
    const open = showQR || (S.ph === "lobby" ? "play" : "");
    if (open === "play") h += `<div class="card center"><h2>Jugadores</h2>${qrHTML(link(`#s=${room}-${bi}`))}</div>`;
    if (open === "adm") h += `<div class="card center"><h2>Segundo administrador</h2><p class="mute">Que no lo vean los jugadores: enseña las respuestas.</p>${qrHTML(link(`#a=${room}-${bi}-${key}`))}</div>`;
    if (still(h) !== painted) { painted = still(h); app.innerHTML = h; } // repintar solo si cambia, para no perder toques
    paintClock();
  }
  app.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.qr) { showQR = showQR === b.dataset.qr ? "" : b.dataset.qr; render(); }
    else if (b.dataset.unlead) cmd("unlead", { t: +b.dataset.unlead });
    else if (b.dataset.cmd && (!b.dataset.ask || confirm(b.dataset.ask))) cmd(b.dataset.cmd);
  });
  app.addEventListener("change", e => {
    const d = e.target.dataset, v = e.target.value; e.target.blur();
    if (d.name) cmd("name", { t: +d.name, name: v });
    else if (d.rosco) cmd("rosco", { t: +d.rosco, r: +v });
    else if (e.target.id === "dur") cmd("dur", { s: +v });
    render();
  });
  render();
}

/* ================= JUGADOR ================= */
function startPlayer(room, bi) {
  const T = `${PREFIX}/${room}`;
  let S = null, recvAt = 0, shown = "", rosterQ = -1, topPainted = "", wantLead = 0;
  let me = store.get("pc-me") || { name: "", team: null };
  if (me.room !== room) me.team = null;
  const msg = (t, extra) => publish(`${T}/up`, Object.assign({ t, id: myId, name: me.name, team: me.team, q: S && S.q }, extra));
  const save = () => store.set("pc-me", Object.assign(me, { room }));
  const isLead = () => !!(S && me.team !== null && S.lead[me.team] && S.lead[me.team].id === myId);
  const clockNow = () => S.time[S.turn] - (S.run ? (Date.now() - recvAt) / 1000 : 0);

  connect(bi, [`${T}/state`], (topic, d) => {
    if (d.v !== 1 || (S && (d.term < S.term || (d.term === S.term && d.host === S.host && d.rev < S.rev)))) return;
    S = d; recvAt = Date.now(); render();
  }, () => { if (connected && me.name && me.team !== null) msg("hi"); render(); });
  setInterval(() => { if (me.name && me.team !== null) msg("hi"); render(); }, 4000);
  // Si el aviso de "soy responsable" se pierde por el camino, se repite un par de veces.
  setInterval(() => { if (wantLead && S && me.team !== null) { const l = S.lead[me.team]; if (l && l.on) wantLead = 0; else { wantLead--; msg("lead"); } } }, 1500);
  setInterval(() => { if (S && S.ph === "play") document.querySelectorAll("[data-clock]").forEach(e => e.textContent = mmss(clockNow())); }, 200);
  addEventListener("pagehide", () => msg("bye"));

  function render() {
    if (!S) { app.innerHTML = `<h1>Pasapalabra</h1><p class="center">${connected ? "Esperando al administrador…" : "Conectando…"}</p>`; shown = ""; return; }
    if (!me.name || me.team === null) {
      const key = "join" + S.names.join("|");
      if (shown !== key) {
        const typed = $("nm") ? $("nm").value : me.name;
        shown = key;
        app.innerHTML = `<h1>Únete</h1><div class="card"><input id="nm" maxlength="16" placeholder="Tu nombre" value="${esc(typed)}" aria-label="Tu nombre">
          <p class="mute">Elige tu grupo:</p>${[0, 1].map(t => `<button class="big t${t}" style="border-color:var(--c)" data-team="${t}">${esc(S.names[t])}</button>`).join("")}</div>`;
      }
      return;
    }
    // La estructura solo se rehace al cambiar de pantalla, para no borrar lo que se está escribiendo.
    const t = me.team, lead = isLead(), key = [S.ph, t, lead].join();
    if (shown !== key) {
      shown = key; rosterQ = S.q;
      app.innerHTML = `<p class="center mute" id="who"></p><div id="top"></div>` +
        (S.ph !== "end" ? `<div class="card" id="box"><div id="leadInfo"></div>
          ${S.ph === "play" ? `<div class="chips" id="sugs"></div>
          <form id="form"><div class="row"><input id="ans" autocomplete="off" autocapitalize="none" maxlength="40" placeholder="${lead ? "Respuesta del grupo" : "Tu sugerencia"}" aria-label="Respuesta"><button class="gold narrow">${lead ? "Enviar" : "Sugerir"}</button></div></form>
          ${lead ? `<button class="big" id="pasa">Pasapalabra</button>` : ""}` : ""}
          ${S.ph === "lobby" && lead ? `<form id="tform"><div class="row"><input id="tname" maxlength="24" placeholder="Nombre del grupo" aria-label="Nombre del grupo"><button class="narrow">Guardar</button></div></form>` : ""}</div>` : "") +
        `<p class="center"><button id="change">Cambiar de grupo</button></p>`;
    }
    if (rosterQ !== S.q) { rosterQ = S.q; if ($("ans")) $("ans").value = ""; }
    $("who").innerHTML = `${esc(me.name)} · <b class="t${t}" style="color:var(--c)">${esc(S.names[t])}</b>${lead ? " · respondes tú" : ""}${connected ? "" : " · sin conexión"}`;
    let top = "";
    if (S.ph === "lobby") top = `<h1>¡Dentro!</h1><p class="center">Esperando a que empiece la partida.</p>`;
    else if (S.ph === "end") top = endHTML(S);
    else {
      const mine = S.turn === t;
      top = scoreHTML(S) + roscoHTML(S, S.turn, clockNow()) + (S.msg ? `<p class="center">${esc(S.msg)}</p>` : "") +
        `<p class="center"><b>${mine ? "¡Os toca!" : "Juega " + esc(S.names[S.turn])}</b></p>` +
        (S.pend ? `<p class="center">Respuesta «${esc(S.pend.text)}»: decide el administrador…</p>` : "") +
        (S.run || S.pend ? questionHTML(question(S)) : `<p class="center mute">La pregunta aparece cuando arranque el reloj.</p>`);
    }
    if (topPainted !== still(top) || !$("top").firstChild) { topPainted = still(top); $("top").innerHTML = top; }
    if (S.ph === "end") return;
    const l = S.lead[t];
    const info = lead ? `<p class="mute">Eres quien envía la respuesta. <button id="drop">Dejarlo</button></p>`
      : l && l.on ? `<p class="mute">Responde <b>${esc(l.name)}</b>.</p>` : `<button class="big gold" id="claim">Responder yo por el grupo</button>`;
    if ($("leadInfo").innerHTML !== info) $("leadInfo").innerHTML = info;
    if (S.ph !== "play") return;
    const sugs = S.sug[t].map(s => lead ? `<button type="button" data-sug="${esc(s.text)}">${esc(s.text)}<small>${esc(s.name)}</small></button>`
      : `<span class="chip">${esc(s.text)} <span class="mute">${esc(s.name)}</span></span>`).join("");
    if ($("sugs").innerHTML !== sugs) $("sugs").innerHTML = sugs;
    const active = S.turn === t && S.run;
    $("form").querySelector("button").disabled = !active;
    if (lead) $("pasa").disabled = !active;
  }
  app.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.team) {
      const name = clean($("nm").value, 16); if (!name) { $("nm").focus(); return; }
      me.name = name; me.team = +b.dataset.team; save(); msg("hi"); render();
    } else if (b.id === "claim") { wantLead = 3; msg("lead"); }
    else if (b.id === "drop") { // salir del grupo y volver a entrar libera el puesto
      wantLead = 0; const t = me.team; me.team = null; msg("hi"); me.team = t; msg("hi");
    } else if (b.id === "pasa") msg("pasa");
    else if (b.id === "change") { msg("bye"); me.team = null; save(); shown = ""; render(); }
    else if (b.dataset.sug !== undefined) $("ans").value = b.dataset.sug;
  });
  app.addEventListener("submit", e => {
    e.preventDefault();
    if (e.target.id === "tform") { msg("tname", { name2: $("tname").value }); $("tname").value = ""; return; }
    const text = clean($("ans").value, 40); if (!text) return;
    if (msg(isLead() ? "ans" : "sug", { text })) $("ans").value = "";
  });
  render();
}

/* ---------- arranque ---------- */
function route() {
  let m;
  if ((m = location.hash.match(/^#a=([a-z0-9]{5})-([0-2])-([a-z0-9]{12})$/))) return startAdmin(m[1], +m[2], m[3]);
  if ((m = location.hash.match(/^#s=([a-z0-9]{5})-([0-2])$/))) return startPlayer(m[1], +m[2]);
  const last = store.get("pc-admin");
  app.innerHTML = `<h1>Pasapalabra de la cena</h1><p class="center">Para jugar, escanea el QR que enseña el administrador.</p>
    ${last ? `<button class="big gold" id="resume">Seguir mi partida</button>` : ""}
    <div class="card"><h2>Soy administrador</h2><p class="mute">Crea una sala nueva. Si no conecta, prueba con otro servidor.</p>
    <select id="srv" aria-label="Servidor">${BROKERS.map((b, i) => `<option value="${i}">Servidor ${i + 1}</option>`).join("")}</select>
    <button class="big" id="create">Crear sala</button></div>`;
  if (last) $("resume").onclick = () => location.hash = last;
  $("create").onclick = () => { const h = `#a=${rand(5)}-${$("srv").value}-${rand(12)}`; store.set("pc-admin", h); location.hash = h; };
}
addEventListener("hashchange", () => location.reload());
route();
