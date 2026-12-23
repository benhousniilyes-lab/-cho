'use strict';
/* ===== Parties entre amis, un téléphone par personne =====
   L'hôte tient la partie : il reçoit les réponses et envoie l'état à tous.
   Chaque appareil, hôte compris, affiche cet état avec partyDraw.
   Un jeu de PG décrit : start, next (étape suivante), check (valide une réponse),
   close (tout le monde a répondu) et draw (affichage de chaque étape). */
const PG = {};
let R = null;
function party(kind, name, o) {
  stop(); closeLive();
  const r = R = { kind, game: PG[kind], name, o, seq: 0, phase: 'lobby', d: {}, players: new Map() };
  live = { conns: new Set(), votes: new Map(), status: 'Ouverture du salon…', hello: partyState, refresh: () => { if (R === r && r.phase === 'lobby') partyPush(); },
    recv: (d, c) => { if (R === r) { c.pid = d.id; partyIn(d.id, d); } },
    bye: c => { const p = r.players.get(c.pid); if (live && R === r && p && ![...live.conns].some(x => x.pid === c.pid)) { p.off = true; partyPush(); partyCheck(); } } };
  screen(`${bar(name)}<div class="blind" id="bt"></div>`, () => { clearTimeout(r.timer); clearInterval(r.beat); clearInterval(rclock); R = null; rk = ''; stop(); });
  // Un téléphone verrouillé ou fermé ne prévient pas toujours : sans nouvelles depuis 12 s, on n'attend plus ce joueur
  r.beat = setInterval(() => { let gone = false; r.players.forEach((p, id) => { if (id !== me && !p.off && Date.now() - p.seen > 12000) p.off = gone = true; }); if (gone) { partyPush(); partyCheck(); } }, 2000);
  openRoom(); partyPush();
}
const partyState = () => ({ pt: 1, kind: R.game.id, name: R.name, phase: R.phase, seq: R.seq, asks: !!R.asks, ...R.d,
  players: [...R.players].map(([id, p]) => ({ id, name: p.name, score: p.score, pts: p.pts, done: p.in !== undefined, off: !!p.off, out: !!p.out })) });
function partyPush() { if (!R || !live) return; const s = partyState(); send(s); partyDraw(s, a => partyIn(me, a), true); }
/* pts = points gagnés à cette étape, ajoutés au score */
/* asks = cette étape attend une réponse des joueurs ; secs = temps limite */
function phase(name, d = {}, asks = false, secs = 0, pts = null) {
  clearTimeout(R.timer); R.phase = name; R.seq++; R.d = d; R.asks = asks; R.players.forEach(p => { p.in = undefined; p.pts = pts?.get(p.id) || 0; p.score += p.pts; });
  if (secs) { R.d.secs = secs; R.start = Date.now(); R.timer = setTimeout(() => partyClose(), secs * 1000 + 500); }
  partyPush();
}
const gains = () => new Map([...R.players.values()].map(p => [p.id, p.in || 0]));
const active = () => [...R.players.values()].filter(p => !p.off && !p.out);
const lead = ids => { const n = new Map(); ids.forEach(i => n.set(i, (n.get(i) || 0) + 1)); const m = Math.max(...n.values()), best = [...n.keys()].filter(k => n.get(k) === m); return { id: pickOne(best), tie: best.length > 1 }; };
function partyIn(id, d) {
  let p = R.players.get(id); if (p) p.seen = Date.now();
  if (typeof d.name === 'string') {
    if (!p) { if (R.players.size >= 50) return; R.players.set(id, p = { id, score: 0, pts: 0, seen: Date.now() }); if (R.phase !== 'lobby') R.game.late?.(p); }
    p.name = d.name.trim().slice(0, 20) || 'Anonyme'; p.off = false; return partyPush();
  }
  if (!p) return;
  if (p.off) { p.off = false; partyPush(); }
  if (!R.asks || d.q !== R.seq || p.in !== undefined || p.out) return;
  const v = R.game.check(d.v, p); if (v === undefined) return;
  p.in = v; partyPush(); partyCheck();
}
function partyCheck() { if (!R?.asks) return; const a = active(); if (R.game.ready ? R.game.ready() : a.length && a.every(p => p.in !== undefined)) partyClose(); }
function partyClose() { if (R?.asks) { R.asks = false; clearTimeout(R.timer); R.game.close(); } }
acts.pclose = partyClose;
acts.pnext = () => {
  if (!R) return;
  if (R.phase === 'lobby') { if (!R.players.size) return toast('Entre au moins ton pseudo pour commencer.'); R.game = PG[R.kind]; R.players.forEach(p => { p.score = 0; p.pts = 0; p.out = false; }); R.game.start(); }
  else R.game.next();
};
acts.pagain = () => { R.game = PG[R.kind]; phase('lobby'); };
acts.pend = () => R.game.end();
acts.rroom = () => { openRoom(); partyPush(); };

/* ===== Affichage commun ===== */
let rk = '', rsend = null, rclock, rstate = null, sent = null;
const names = l => l.map(esc).join(', ');
function partyDraw(s, out, host) {
  const box = $('#bt'); if (!box) return;
  rsend = out; rstate = s; const mine = s.players.find(p => p.id === me), key = [s.kind, s.phase, s.seq, !!mine].join('-');
  if (mine?.off && !host) out({ hi: 1 });
  const on = s.players.filter(p => !p.off && !p.out), rw = s.asks && !PG[s.kind].turns ? `${on.filter(p => p.done).length} sur ${on.length} ont répondu` : '';
  if (s.phase !== 'lobby' && rk === key && $('#rw')) { $('#rw').textContent = rw; const sc = $('#rs'); if (sc) sc.innerHTML = scoreList(s); return; }
  rk = key; sent = null; clearInterval(rclock);
  const join = mine ? '' : `<form class="row" data-form="rname" style="flex-wrap:nowrap;margin:12px 0"><input name="n" maxlength="20" placeholder="Ton pseudo" aria-label="Ton pseudo" value="${esc($('#bt [name=n]')?.value ?? read('arene-name', ''))}" required><button class="b y">Entrer</button></form>`;
  const btn = (l, a = 'pnext', c = 'y') => host ? `<button class="b ${c}" data-act="${a}">${l}</button>` : '', next = l => host ? btn(l) : '<p class="mute">L’hôte lance la suite.</p>';
  if (s.phase === 'lobby') {
    stop();
    box.innerHTML = `${host ? `<div class="panel" style="text-align:left">${invite('rroom')}</div>` : `<h2>${esc(s.name)}</h2>`}<p>${PG[s.kind].rule}</p><p>${mine ? '<b>Tu es dans la partie.</b>' : 'Choisis ton pseudo pour jouer.'}</p>${join}<h2>${s.players.length} joueur${s.players.length > 1 ? 's' : ''}</h2><ul class="sc">${s.players.map(p => `<li><span>${esc(p.name)}</span>${p.off ? '<span class="mute">déconnecté</span>' : ''}</li>`).join('')}</ul>${next('Lancer la partie')}`;
    return;
  }
  lookup = []; const v = PG[s.kind].draw(s, { mine, host, next, btn });
  if (!v.keep) stop();
  box.innerHTML = `${v.html}${join}<p id="rw" class="mute" role="status">${rw}</p>${s.asks && !v.noclose ? btn(v.closeLabel || 'Ne plus attendre', 'pclose', '') : ''}${v.score ? `<div id="rs">${scoreList(s)}</div>` : ''}${s.phase === 'end' ? `<div class="under">${btn('Rejouer ensemble', 'pagain')}<button class="b" data-act="home">Accueil</button></div>` : ''}`;
  markPlay(); scrollTo(0, 0);
  if (v.auto) play(v.auto).then(ok => { if (ok) v.played?.(); });
  if (s.secs && s.asks) { const end = Date.now() + s.secs * 1000, t = () => { const c = $('#bt .clock'); if (!c) return clearInterval(rclock); c.textContent = Math.max(0, Math.ceil((end - Date.now()) / 1000)); }; t(); rclock = setInterval(t, 200); }
}
const scoreList = s => `<ul class="sc">${[...s.players].sort((a, b) => b.score - a.score).map(p => `<li><span>${esc(p.name)}${p.off ? ' <span class="mute">(déconnecté)</span>' : ''}</span><b>${s.phase === 'rev' && p.pts ? `+${+p.pts}, ` : ''}${PG[s.kind].unit ? PG[s.kind].unit(p) : +p.score}</b></li>`).join('')}</ul>`;
acts.rname = f => { write('arene-name', f.get('n')); rk = ''; rsend({ name: f.get('n') }); };
/* Envoi d'une réponse simple : on la marque et on bloque les autres boutons */
function answer(v) { if (sent !== null || !rstate) return false; sent = v; rsend({ q: rstate.seq, v }); return true; }
acts.pans = (v, b) => { if (!rstate.players.some(p => p.id === me)) return toast('Entre ton pseudo pour jouer.'); if (sent !== null) return; b.classList.add('chosen'); document.querySelectorAll('#bt [data-act=pans]').forEach(x => x.disabled = true); answer(+v); };
const thin = t => ({ id: t.id, t: t.t, a: t.a, c: t.c, p: t.p });
const choices = l => `<div class="ans">${l.map(o => `<button data-act="pans" data-v="${+o.id}"><b>${esc(o.t)}</b><small>${esc(o.a)}</small></button>`).join('')}</div>`;
const song = t => `<img class="reveal" src="${esc(t.c)}" alt=""><h2 style="margin-top:0">${esc(t.t)}</h2><p>${esc(t.a)}</p>`;
const podium = s => { const m = Math.max(...s.players.map(p => p.score)), w = s.players.filter(p => p.score === m); return `<h2 class="ask">${m > 0 ? names(w.map(p => p.name)) : 'Personne'}</h2><p>${w.length > 1 && m > 0 ? 'gagnent à égalité' : 'gagne la partie'}</p>`; };

/* ===== Blind test ===== */
PG.blind = { id: 'blind', rule: 'Le plus rapide marque le plus.',
  start() { R.q = shuffle(R.o.tracks).slice(0, R.o.n); R.i = -1; this.next(); },
  next() {
    const t = R.q[++R.i]; if (!t) return phase('end');
    phase('q', { i: R.i, n: R.q.length, t: { id: t.id, p: t.p }, opts: shuffle([t, ...shuffle(R.o.tracks.filter(x => x.id !== t.id)).slice(0, 3)]).map(thin) }, true, R.o.secs);
  },
  check(v) { return typeof v === 'number' ? (v === R.q[R.i].id ? 100 + Math.round(100 * Math.max(0, 1 - (Date.now() - R.start) / 1000 / R.o.secs)) : 0) : undefined; },
  close() { phase('rev', { i: R.i, n: R.q.length, t: thin(R.q[R.i]) }, false, 0, gains()); },
  draw(s, u) {
    if (s.phase === 'q') return { html: `<p>Extrait ${s.i + 1} sur ${s.n}</p><div class="clock">${+s.secs}</div>${u.mine ? choices(s.opts) : ''}`, auto: s.t };
    if (s.phase === 'rev') return { keep: true, score: true, html: `<p>Extrait ${s.i + 1} sur ${s.n}</p>${song(s.t)}${u.mine ? `<p><b>${u.mine.pts ? 'Bien joué !' : 'Raté.'}</b></p>` : ''}${u.next(s.i + 1 < s.n ? 'Extrait suivant' : 'Voir le classement')}` };
    return { html: podium(s), score: true };
  } };
const roomBlind = (g, n, secs) => party('blind', g.name, { tracks: g.tracks, n, secs });

/* ===== Tournoi : tout le monde vote, la majorité décide ===== */
PG.cup = { id: 'cup', rule: 'À chaque duel, tout le monde vote. La majorité décide, et on tire au sort en cas d’égalité.',
  start() { R.g = { id: uid(), kind: 'cup', name: R.name, from: R.o.from }; makeCup(R.g, shuffle(R.o.tracks)); saveGame(R.g); this.next(); },
  next() {
    const x = next(R.g); if (!x) { const w = champ(R.g); return phase('end', { w: thin(w) }); }
    [x.a, x.b].forEach(t => preview(t).catch(() => {})); phase('q', { stage: stage(R.g, x.r), a: thin(x.a), b: thin(x.b), left: R.g.rounds.slice(1).flat().filter(w => w === -1).length }, true);
  },
  check: v => v === 0 || v === 1 ? v : undefined,
  close() {
    const x = next(R.g), who = [[], []]; R.players.forEach(p => { if (p.in !== undefined) who[p.in].push(p.name); });
    const [a, b] = [who[0].length, who[1].length], w = a === b ? Math.round(Math.random()) : a > b ? 0 : 1;
    R.g.rounds[x.r + 1][x.m] = R.g.rounds[x.r][2 * x.m + w]; R.g.log.push([x.r, x.m]); saveGame(R.g);
    phase('rev', { stage: stage(R.g, x.r), a: thin(x.a), b: thin(x.b), who, w, tie: a === b, last: !next(R.g) });
  },
  draw(s, u) {
    if (s.phase === 'end') return { html: `<div class="champ">${pic(s.w)}<div><p style="font-weight:700">Vainqueur</p><div class="big">${esc(s.w.t)}</div><p>${esc(s.w.a)}</p></div></div>` };
    lookup = [s.a, s.b]; const rev = s.phase === 'rev';
    const side = (t, c, i) => `<section class="side ${c} ${rev && s.w === i ? 'on' : ''}" ${rev && s.w !== i ? 'style="opacity:.45"' : ''}>${pic(t)}<h2 class="big" style="margin:0">${esc(t.t)}</h2><p class="art">${esc(t.a)}</p><div class="fill"></div>${rev ? `<div class="tally">${s.who[i].length}</div><p style="margin:0">${names(s.who[i])}</p>` : `<button class="b pl" data-play="${+t.id}"></button>${u.mine ? `<button class="b pick" data-act="pans" data-v="${i}">Voter</button>` : ''}`}</section>`;
    return { html: `<p>${esc(s.stage)}${rev ? '' : `, encore ${+s.left} duel${s.left > 1 ? 's' : ''}`}</p><div class="duel">${side(s.a, 'r', 0)}${side(s.b, 'l', 1)}</div>${rev ? `<p>${s.tie ? 'Égalité, tirage au sort : ' : ''}<b>${esc((s.w ? s.b : s.a).t)}</b> passe.</p>${u.next(s.last ? 'Voir le vainqueur' : 'Duel suivant')}` : ''}`, closeLabel: 'Clore le vote' };
  } };

/* ===== Tier list : chacun note, le groupe fait la moyenne ===== */
PG.tier = { id: 'tier', rule: 'Chacun donne sa lettre à chaque titre. La moyenne du groupe fait la tier list.',
  start() { R.q = shuffle(R.o.tracks.slice(0, R.o.n)); R.i = -1; R.g = { id: uid(), kind: 'tier', name: R.name + ', entre amis', tracks: R.q, place: {} }; this.next(); },
  next() { const t = R.q[++R.i]; if (!t) return this.end(); phase('q', { i: R.i, n: R.q.length, t: thin(t) }, true); },
  check: v => Number.isInteger(v) && v >= 0 && v < 5 ? v : undefined,
  close() {
    const v = [...R.players.values()].filter(p => p.in !== undefined), t = R.q[R.i], k = v.length ? Math.round(v.reduce((n, p) => n + p.in, 0) / v.length) : -1;
    if (k >= 0) { R.g.place[t.id] = [TIERS[k][0], Date.now()]; saveGame(R.g); }
    phase('rev', { i: R.i, n: R.q.length, t: thin(t), k, votes: v.map(p => [p.name, p.in]) });
  },
  end() { phase('end', { rows: TIERS.map(([k]) => R.q.filter(t => R.g.place[t.id]?.[0] === k).map(t => ({ t: t.t, c: t.c }))) }); },
  draw(s, u) {
    const let_ = i => `<b class="lt" style="background:${TIERS[i]?.[1]}">${TIERS[i]?.[0]}</b>`;
    if (s.phase === 'end') return { html: `<h2>La tier list du groupe</h2><div style="text-align:left">${s.rows.map((r, i) => `<div class="tier"><span class="lt">${TIERS[i][0]}</span><div class="pool">${r.map(t => `<div class="chip">${pic(t)}<span>${esc(t.t)}</span></div>`).join('')}</div></div>`.replace('class="lt"', `class="lt" style="background:${TIERS[i][1]}"`)).join('')}</div>` };
    lookup = [s.t]; const head = `<p>Titre ${s.i + 1} sur ${s.n}</p>${song(s.t)}`, end = s.i + 1 < s.n ? u.btn('Terminer maintenant', 'pend', '') : '';
    if (s.phase === 'q') return { auto: s.t, html: `${head}<button class="b" data-play="${+s.t.id}"></button>${u.mine ? `<div class="letters">${TIERS.map(([k, c], i) => `<button data-act="pans" data-v="${i}" style="background:${c}" aria-label="Noter ${k}">${k}</button>`).join('')}</div>` : ''}` };
    return { keep: true, html: `${head}<p>${s.k >= 0 ? `Le groupe dit ${let_(s.k)}` : 'Aucun vote, titre non classé.'}</p><ul class="sc">${s.votes.map(([n, v]) => `<li><span>${esc(n)}</span>${let_(v)}</li>`).join('')}</ul><div class="under">${u.next(s.i + 1 < s.n ? 'Titre suivant' : 'Voir la tier list')}${end}</div>` };
  } };

/* ===== Un seul tube : le groupe garde un titre par tirage, puis finale ===== */
PG.hit = { id: 'hit', rule: 'À chaque tirage, chacun garde un titre. Le plus choisi va en finale.',
  start() { R.q = shuffle(R.o.pool).slice(0, 10); R.i = -1; R.kept = []; this.next(); },
  async next() {
    const what = R.q[++R.i], r = R; if (what === undefined) return this.end();
    phase('load', { what: String(what) }); const seq = R.seq; let l = [];
    try { l = (await hitList(R.o.kind, what)).map(x => toTrack(x)); } catch { }
    if (R !== r || R.seq !== seq) return;
    if (l.length < 2) { R.fails = (R.fails || 0) + 1; if (R.fails > 3) { R.fails = 0; return phase('fail'); } return this.next(); }
    R.fails = 0; R.list = l; phase('q', { what: String(what), i: R.i, n: R.q.length, list: l.map(thin) }, true);
  },
  check: v => R.list.some(t => t.id === v) ? v : undefined,
  close() {
    const v = [...R.players.values()].filter(p => p.in !== undefined); let win = null, tie = false;
    if (v.length) { const b = lead(v.map(p => p.in)); win = R.list.find(t => t.id === b.id); tie = b.tie; if (!R.kept.some(t => t.id === win.id)) R.kept.push(win); }
    phase('rev', { what: String(R.q[R.i]), i: R.i, n: R.q.length, kept: R.kept.length, t: win && thin(win), tie, votes: v.map(p => [p.name, R.list.find(t => t.id === p.in).t]) });
  },
  end() { if (R.kept.length < 2) return phase('fail'); R.o.tracks = R.kept; R.game = PG.cup; R.game.start(); },
  draw(s, u) {
    if (s.phase === 'load') return { html: `<h2 class="ask">${esc(s.what)}</h2><p class="mute">Chargement des titres…</p>` };
    if (s.phase === 'fail') return { html: `<p>Pas assez de titres pour une finale, ou Deezer ne répond pas.</p>${u.btn('Revenir au salon', 'pagain')}` };
    const head = `<p>Tirage ${s.i + 1} sur ${s.n}</p><h2 class="ask" style="margin-top:0">${esc(s.what)}</h2>`;
    if (s.phase === 'q') { lookup = s.list; return { html: `${head}<ul class="list" style="text-align:left">${s.list.map(t => item(t, `<button class="b sq" data-play="${+t.id}"></button>${u.mine ? `<button class="b" data-act="pans" data-v="${+t.id}">Garder</button>` : ''}`)).join('')}</ul>` }; }
    return { html: `${head}${s.t ? `${song(s.t)}<p>${s.tie ? 'Égalité, tirage au sort. ' : ''}Il va en finale.</p>` : '<p>Aucun vote sur ce tirage.</p>'}<ul class="sc">${s.votes.map(([n, t]) => `<li><span>${esc(n)}</span><span>${esc(t)}</span></li>`).join('')}</ul><div class="under">${u.next(s.i + 1 < s.n ? 'Tirage suivant' : 'Lancer la finale')}${s.kept > 1 && s.i + 1 < s.n ? u.btn(`Finale avec ${+s.kept} titres`, 'pend', '') : ''}</div>` };
  } };

/* ===== Chaîne de feats : chacun son tour, trois vies ===== */
PG.feat = { id: 'feat', turns: true, rule: 'Chacun son tour, cite un artiste qui a un morceau avec le précédent. Trois erreurs et tu es éliminé.',
  unit: p => p.out ? 'éliminé' : `${+p.score} vie${p.score > 1 ? 's' : ''}`,
  late(p) { p.out = true; p.score = 0; },
  async start() {
    const r = R; R.players.forEach(p => p.score = 3); R.turn = -1; R.many = R.players.size > 1; phase('load'); const seq = R.seq; let a = null;
    try { a = await findArtist(pickOne(R.o.starts)); } catch { }
    if (R !== r || R.seq !== seq) return; if (!a) return phase('fail');
    R.chain = [{ id: a.id, name: a.name, img: a.picture_medium }]; this.turn('');
  },
  turn(msg) {
    const l = [...R.players.values()], alive = l.filter(p => !p.out && !p.off);
    if (alive.length < (R.many ? 2 : 1)) return phase('end', { win: R.many ? alive[0]?.name || '' : '', chain: R.chain.map(x => x.name), msg });
    do R.turn = (R.turn + 1) % l.length; while (l[R.turn].out || l[R.turn].off);
    const c = R.chain.at(-1); R.now = l[R.turn].id; phase('turn', { cur: c, who: l[R.turn].name, pid: R.now, chain: R.chain.map(x => x.name), msg }, true, R.o.secs);
  },
  check: (v, p) => p.id === R.now && typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : undefined,
  ready: () => { const p = R.players.get(R.now); return !p || p.off || p.in !== undefined; },
  async close() {
    const p = R.players.get(R.now), q = p.in, r = R, cur = R.chain.at(-1), miss = m => { p.score--; if (p.score <= 0) p.out = true; this.turn(m + (p.out ? ` ${p.name} est éliminé.` : ` ${p.name} perd une vie.`)); };
    if (q === undefined) return p.off ? this.turn(`${p.name} s’est déconnecté.`) : miss('Pas de réponse.');
    phase('check', { cur, who: p.name, q }); const seq = R.seq, ok = () => R === r && R.seq === seq;
    try {
      const a = await findArtist(q); if (!ok()) return;
      if (!a) return miss(`« ${q} » est introuvable.`);
      if (R.chain.some(x => x.id === a.id)) return miss(`${a.name} est déjà dans la chaîne.`);
      const t = await common(cur, a); if (!ok()) return;
      if (!t) return miss(`Aucun morceau trouvé entre ${cur.name} et ${a.name}.`);
      R.chain.push({ id: a.id, name: a.name, img: a.picture_medium }); this.turn(`Oui : ${cur.name} et ${a.name}, « ${t.title} ».`);
    } catch { if (ok()) { R.turn--; this.turn('Deezer ne répond pas, on rejoue ce tour.'); } }
  },
  next() { R.game = PG[R.kind]; phase('lobby'); },
  draw(s, u) {
    if (s.phase === 'load') return { html: '<p class="mute">Tirage de l’artiste…</p>' };
    if (s.phase === 'fail') return { html: `<p>Deezer ne répond pas.</p>${u.btn('Revenir au salon', 'pagain')}` };
    const chain = s.chain ? `<h2>La chaîne</h2><div class="row">${s.chain.map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div>` : '';
    if (s.phase === 'end') return { html: `<p>${esc(s.msg)}</p><h2 class="ask">${s.win ? esc(s.win) : `${s.chain.length - 1} feats`}</h2><p>${s.win ? 'gagne la partie' : 'enchaînés'}</p>${chain}`, score: true };
    const head = `<img class="reveal" src="${esc(s.cur.img)}" alt=""><p>Qui a un morceau avec</p><h2 class="ask" style="margin-top:0">${esc(s.cur.name)}</h2>`;
    if (s.phase === 'check') return { html: `${head}<p>${esc(s.who)} propose <b>${esc(s.q)}</b>. Vérification…</p>`, score: true };
    return { score: true, closeLabel: 'Passer ce joueur', html: `<p role="status">${esc(s.msg)}</p>${s.secs ? `<div class="clock" style="font-size:64px;margin:0">${+s.secs}</div>` : ''}${head}${s.pid === me ? `<p><b>À toi de jouer !</b></p><form class="row" data-form="pfeat" style="flex-wrap:nowrap"><input name="q" placeholder="Nom de l’artiste" aria-label="Nom de l’artiste" autocomplete="off" maxlength="60" required><button class="b y">Valider</button></form>` : `<p>Au tour de <b>${esc(s.who)}</b></p>`}${chain}` };
  } };
acts.pfeat = f => { answer(String(f.get('q'))); };

/* ===== Une seconde : chacun écoute et avance à son rythme ===== */
let Y = null;
PG.sec = { id: 'sec', rule: 'Même titre pour tous, une seconde au départ. Moins tu en écoutes, plus tu marques.',
  start() { R.q = secRounds(R.o.lists); R.i = -1; this.next(); },
  next() { const x = R.q[++R.i]; if (!x) return phase('end'); phase('q', { i: R.i, n: R.q.length, who: x.t.who, t: { id: x.t.id, p: x.t.p }, opts: shuffle([x.t, ...shuffle(x.from.filter(t => t.id !== x.t.id)).slice(0, 3)]).map(thin) }, true); },
  check: v => Number.isInteger(v) && v >= 0 && v <= LEN.length ? v : undefined,
  close() { phase('rev', { i: R.i, n: R.q.length, t: thin(R.q[R.i].t) }, false, 0, gains()); },
  draw(s, u) {
    if (s.phase === 'q') { clearTimeout(Y?.cut); Y = { s, step: 0, out: [] }; return { html: `<p>Titre ${s.i + 1} sur ${s.n}</p><h2 style="margin:12px 0 0">${esc(s.who)}</h2><div id="ys">${u.mine ? secBoard() : ''}</div>` }; }
    clearTimeout(Y?.cut);
    if (s.phase === 'rev') return { auto: s.t, score: true, html: `<p>Titre ${s.i + 1} sur ${s.n}</p>${song(s.t)}${u.next(s.i + 1 < s.n ? 'Titre suivant' : 'Voir le classement')}` };
    return { html: podium(s), score: true };
  } };
const secBoard = (m = '') => `<div class="clock">${LEN[Y.step]} s</div><div class="steps">${LEN.map((_, i) => `<i class="${i <= Y.step ? 'on' : ''}"></i>`).join('')}</div><button class="b y" data-act="yplay">Écouter</button><p>${m}</p><div class="ans">${Y.s.opts.map(o => `<button data-act="yans" data-v="${+o.id}" ${Y.out.includes(o.id) ? 'disabled class="ko"' : ''}><b>${esc(o.t)}</b></button>`).join('')}</div><button class="b" data-act="ymore">${Y.step < LEN.length - 1 ? 'Entendre plus' : 'Donner ma langue au chat'}</button>`;
acts.yplay = async () => { const y = Y, st = y.step; clearTimeout(y.cut); if (await play(y.s.t) && y === Y && y.step === st && !y.done) y.cut = setTimeout(stop, LEN[st] * 1000); };
function yDone(p) { Y.done = true; clearTimeout(Y.cut); stop(); $('#ys').innerHTML = `<div class="clock">+${p}</div><p>${p ? 'Trouvé !' : 'Raté.'} On attend les autres.</p>`; answer(p); }
acts.ymore = () => { clearTimeout(Y.cut); stop(); if (++Y.step >= LEN.length) return yDone(0); $('#ys').innerHTML = secBoard(); acts.yplay(); };
acts.yans = v => {
  if (Y.done) return; if (+v === Y.s.t.id) return yDone(LEN.length - Y.step);
  Y.out.push(+v); clearTimeout(Y.cut); stop();
  if (Y.out.length >= 3 || ++Y.step >= LEN.length) return yDone(0);
  $('#ys').innerHTML = secBoard('Ce n’est pas ça.'); acts.yplay();
};

/* ===== Quel son pour… : chacun choisit en secret, puis on vote ===== */
let yfound = [];
PG.situ = { id: 'situ', rule: 'Chacun choisit un son en secret, puis vote pour celui d’un autre. Mieux à trois ou plus.',
  start() { R.q = R.o.list; R.i = -1; this.next(); },
  next() { const x = R.q[++R.i]; if (!x || R.i >= 10) return phase('end'); R.songs = null; phase('pick', { x, i: R.i }, true); },
  end() { phase('end'); },
  check(v, p) {
    if (R.songs) return Number.isInteger(v) && R.songs[v] && R.songs[v].pid !== p.id ? v : undefined;
    if (!v || typeof v !== 'object' || !Number.isInteger(v.id)) return undefined;
    const s = x => String(x ?? '').slice(0, 200); return { id: v.id, t: s(v.t), a: s(v.a), c: /^https:\/\//.test(v.c) ? s(v.c) : '', p: '' };
  },
  ready: () => { const a = active(), can = R.songs ? a.filter(p => R.songs.some(s => s.pid !== p.id)) : a; return can.length > 0 && can.every(p => p.in !== undefined); },
  close() {
    if (!R.songs) {
      R.songs = shuffle([...R.players.values()].filter(p => p.in).map(p => ({ ...p.in, pid: p.id, by: p.name })));
      if (R.songs.length > 1) return phase('vote', { x: R.q[R.i], songs: R.songs.map(({ by, ...s }) => s) }, true);
    }
    const n = R.songs.map(() => 0); R.players.forEach(p => { if (Number.isInteger(p.in)) n[p.in]++; });
    phase('rev', { x: R.q[R.i], songs: R.songs.map((s, i) => ({ ...s, n: n[i] })).sort((a, b) => b.n - a.n) }, false, 0, new Map(R.songs.map((s, i) => [s.pid, n[i]])));
  },
  draw(s, u) {
    if (s.phase === 'end') return { html: podium(s), score: true };
    const head = `<p>Quel son pour…</p><h2 class="ask" style="margin-top:0">${esc(s.x)}</h2>`;
    if (s.phase === 'pick') return { html: `${head}<div id="ys">${u.mine ? '<form class="row" data-form="yfind" style="flex-wrap:nowrap"><input name="q" type="search" placeholder="Titre ou artiste" aria-label="Rechercher un titre" required><button class="b y">Chercher</button></form><div id="yr" style="text-align:left"></div>' : ''}</div>` };
    lookup = s.songs; const rev = s.phase === 'rev';
    return { score: rev, html: `${head}<ul class="list" style="text-align:left">${s.songs.map((t, i) => `<li>${pic(t)}<div class="tx"><b>${esc(t.t)}</b><span>${esc(t.a)}${rev ? ', choisi par ' + esc(t.by) : ''}</span></div><button class="b sq" data-play="${+t.id}"></button>${rev ? `<b>${+t.n} vote${t.n > 1 ? 's' : ''}</b>` : t.pid === me ? '<span class="mute">Le tien</span>' : u.mine ? `<button class="b" data-act="pans" data-v="${i}">Voter</button>` : ''}</li>`).join('')}</ul>${rev ? `${s.songs.length ? '' : '<p>Personne n’a choisi de son.</p>'}<div class="under">${u.next('Situation suivante')}${u.btn('Terminer', 'pend', '')}</div>` : ''}` };
  } };
acts.yfind = async f => {
  const box = $('#yr'); box.innerHTML = '<p class="mute">Recherche…</p>';
  try { const d = await dz('search', { q: f.get('q'), limit: 12 }); if ($('#yr') !== box) return; lookup = yfound = (d.data || []).map(x => toTrack(x)); box.innerHTML = yfound.length ? `<ul class="list">${yfound.map(t => item(t, `<button class="b sq" data-play="${t.id}"></button><button class="b" data-act="ypick" data-v="${t.id}">Choisir</button>`)).join('')}</ul>` : '<p>Aucun résultat.</p>'; markPlay(); }
  catch (e) { box.innerHTML = `<p>${esc(e.message)}</p>`; }
};
acts.ypick = id => { const t = yfound.find(x => x.id === +id); if (!t || sent !== null) return; stop(); $('#ys').innerHTML = `${song(t)}<p>C’est choisi. On attend les autres.</p>`; answer(thin(t)); };
