'use strict';
/* Arène : tournois musicaux, tier lists, blind tests.
   Aucun compte, aucun serveur à nous : catalogue Deezer (extraits de 30 s),
   chat Twitch lu en anonyme, salons de vote en direct entre appareils (WebRTC). */

const $ = s => document.querySelector(s), app = $('#app'), audio = $('#audio');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = () => Math.random().toString(36).slice(2, 10);
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const MAX = 64;
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3500); }

/* ===== Sauvegarde sur l'appareil ===== */
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { toast('Mémoire du navigateur pleine : partie non enregistrée.'); } };
let games = read('arene-games', []);
function saveGame(g) { g.at = Date.now(); games = [g, ...games.filter(x => x.id !== g.id)].slice(0, 60); write('arene-games', games); }
const me = read('arene-me', null) || uid(); write('arene-me', me);

/* ===== Deezer (JSONP : Deezer refuse fetch() depuis un autre site) ===== */
let jn = 0;
function dz(path, params = {}) {
  return new Promise((ok, ko) => {
    const cb = '__dz' + (++jn), s = document.createElement('script'), u = new URL('https://api.deezer.com/' + path);
    for (const [k, v] of Object.entries({ ...params, output: 'jsonp', callback: cb })) u.searchParams.set(k, v);
    // Après la fin, on laisse une fonction vide : une réponse tardive ne provoque pas d'erreur
    const end = () => { clearTimeout(t); s.remove(); window[cb] = () => {}; };
    const t = setTimeout(() => { end(); ko(new Error('Deezer ne répond pas.')); }, 12000);
    window[cb] = d => { end(); d && !d.error ? ok(d) : ko(new Error(d?.error?.message || 'Erreur Deezer')); };
    s.onerror = () => { end(); ko(new Error('Pas de connexion à Deezer.')); };
    s.src = u; document.head.append(s);
  });
}
const toTrack = (d, cover) => ({ id: d.id, t: d.title_short || d.title, a: d.artist?.name || '', c: d.album?.cover_medium || cover || '', p: d.preview || '', r: d.rank || 0 });

/* Les liens des extraits expirent : on en redemande un frais avant de jouer */
const fresh = new Map();
function preview(t) {
  const f = fresh.get(t.id);
  if (f && Date.now() - f.at < 600000) return f.p;
  const p = dz('track/' + t.id).then(d => d.preview || '').catch(e => { fresh.delete(t.id); if (t.p) return t.p; throw e; });
  fresh.set(t.id, { at: Date.now(), p });
  return p;
}
let playing = null, playN = 0;
function stop() { playN++; playing = null; audio.pause(); markPlay(); }
async function play(t) {
  const n = ++playN; audio.pause(); playing = t.id; markPlay();
  try {
    const u = await preview(t);
    if (n !== playN) return false;
    if (!u) throw new Error('Pas d’extrait disponible pour ce titre.');
    audio.src = u; await audio.play();
    return n === playN;
  } catch (e) {
    if (n !== playN) return false;
    playing = null; markPlay();
    toast(e.name === 'NotAllowedError' ? 'Appuie sur Écouter pour lancer le son.' : e.name === 'NotSupportedError' ? 'Extrait illisible.' : e.message);
    return false;
  }
}
audio.onended = () => { playing = null; markPlay(); };
function markPlay() {
  document.querySelectorAll('[data-play]').forEach(b => {
    const on = +b.dataset.play === playing;
    b.textContent = b.classList.contains('sq') ? (on ? '❚❚' : '▶') : (on ? 'Pause' : 'Écouter');
    b.setAttribute('aria-label', on ? 'Pause' : 'Écouter l’extrait');
    b.closest('.side')?.classList.toggle('on', on);
  });
}

/* ===== Navigation et actions ===== */
let leave = null;            // nettoyage de l'écran en cours
const acts = {};             // actions des boutons : data-act="nom"
function screen(html, onLeave) { const l = leave; leave = null; l?.(); $('#toast').classList.remove('on'); app.innerHTML = html; leave = onLeave || null; scrollTo(0, 0); markPlay(); }
const bar = (title, extra = '') => `<div class="bar"><button class="b sq" data-act="home" aria-label="Accueil">←</button><h1>${esc(title)}</h1>${extra}</div>`;
const pic = (t, alt = '') => `<img src="${esc(t.c)}" alt="${esc(alt)}" loading="lazy">`;
const item = (t, btns) => `<li>${pic(t)}<div class="tx"><b>${esc(t.t)}</b><span>${esc(t.a)}</span></div>${btns}</li>`;
let lookup = [];             // titres affichés à l'écran, pour retrouver celui qu'on écoute
document.addEventListener('click', e => {
  const p = e.target.closest('[data-play]');
  if (p) { const id = +p.dataset.play; if (playing === id) stop(); else { const t = lookup.find(x => x.id === id); if (t) play(t); } return; }
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) acts[b.dataset.act]?.(b.dataset.v, b);
});
document.addEventListener('submit', e => { e.preventDefault(); acts[e.target.dataset.form]?.(new FormData(e.target)); });
document.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);

/* ===== Accueil ===== */
const KIND = { cup: 'Tournoi', tier: 'Tier list', blind: 'Blind test' };
const champions = () => { const m = new Map(); games.forEach(g => { if (g.kind === 'cup' && champ(g)) m.set(champ(g).id, champ(g)); }); return [...m.values()].slice(0, MAX); };
const goods = g => `${g.good} bonne${g.good > 1 ? 's' : ''} réponse${g.good > 1 ? 's' : ''} sur ${g.n}`;
function gameInfo(g) {
  if (g.kind === 'cup') return champ(g) ? 'Vainqueur : ' + champ(g).t : `En cours, ${stage(g, next(g).r).toLowerCase()}`;
  if (g.kind === 'tier') return `${Object.keys(g.place).length} titres classés sur ${g.tracks.length}`;
  return `${g.score} points, ${goods(g)}`;
}
acts.home = () => {
  if (R && R.players.size > 1 && R.phase !== 'end' && !confirm('Quitter ferme le salon pour tout le monde. Continuer ?')) return;
  stop(); closeLive();
  if (location.hash) history.replaceState(null, '', location.pathname);
  const ch = champions();
  screen(`<div class="hero"><h1>Arène</h1><p>Fais s’affronter tes morceaux, un duel à la fois, jusqu’au dernier.</p></div>
  <div class="modes">
    <button class="mode t" data-act="new" data-v="cup"><span class="big">Tournoi</span><span>Deux titres, un choix. Seul ou avec les votes de ton public.</span></button>
    <button class="mode" data-act="new" data-v="tier"><span class="big">Tier list</span><span>Classe tes titres de S à D.</span></button>
    <button class="mode" data-act="new" data-v="blind"><span class="big">Blind test</span><span>Reconnais l’extrait avant la fin.</span></button>
  </div>
  <h2>Tournois tout prêts</h2>
  <p class="mute">Touche un artiste ou un thème, choisis la taille, et le premier duel démarre.</p>
  <div class="row">${THEMES.slice(0, 6).map(x => topTag(x.name, 'cup')).join('')}${TOPS.slice(0, 6).map(a => topTag(a, 'cup')).join('')}<button class="b y" data-act="tops" data-v="cup">Tous les thèmes et artistes</button></div>
  <h2>Blind tests tout prêts</h2>
  <p class="mute">Choisis une catégorie, puis joue seul ou entre amis.</p>
  <div class="row">${THEMES.slice(0, 6).map(x => topTag(x.name, 'blind')).join('')}${TOPS.slice(0, 3).map(x => topTag(x, 'blind')).join('')}<button class="b y" data-act="tops" data-v="blind">Toutes les catégories</button></div>
  <h2>Tier lists toutes prêtes</h2>
  <p class="mute">Touche un artiste : ses titres les plus écoutés sont déjà dedans, jusqu’à 100.</p>
  <div class="row">${TOPS.slice(0, 12).map(a => topTag(a)).join('')}<button class="b y" data-act="tops" data-v="tier">Tous les artistes</button></div>
  <h2>Autres jeux</h2>
  <ul class="list">${GAMES.map(([k, n, d]) => `<li><div class="tx"><b>${n}</b><span style="white-space:normal">${d}</span></div><button class="b" data-act="${k}">Jouer</button></li>`).join('')}</ul>
  <h2>Rejoindre un salon</h2>
  <form class="row" data-form="join"><input name="code" placeholder="Code du salon" aria-label="Code du salon" autocomplete="off" autocapitalize="characters" maxlength="6" style="max-width:220px" required><button class="b">Rejoindre</button></form>
  ${ch.length > 1 ? `<h2>Finale des champions</h2><p class="mute">Les ${ch.length} vainqueurs de tes tournois s’affrontent pour le titre ultime.</p><button class="b y" data-act="final">Préparer la finale</button>` : ''}
  <h2>Mes parties</h2>
  ${games.length ? `<ul class="list">${games.map(g => `<li>${pic(champ(g) || g.tracks[0])}<div class="tx"><b>${esc(g.name)}</b><span>${KIND[g.kind]}. ${esc(gameInfo(g))}</span></div><button class="b" data-act="open" data-v="${g.id}">Ouvrir</button><button class="b sq" data-act="del" data-v="${g.id}" aria-label="Supprimer ${esc(g.name)}">×</button></li>`).join('')}</ul>` : '<p class="mute">Tes tournois et tes classements s’enregistrent ici, sur cet appareil.</p>'}`);
};
acts.join = f => { location.hash = 'salon=' + String(f.get('code')).trim().toUpperCase(); };
acts.open = id => { const g = games.find(x => x.id === id); if (g) openGame(g); };
acts.del = id => { const g = games.find(x => x.id === id); if (g && confirm(`Supprimer « ${g.name} » ?`)) { games = games.filter(x => x !== g); write('arene-games', games); acts.home(); } };
acts.final = () => { draft = { kind: 'cup', name: 'Finale des champions', tracks: champions() }; builder(); };
function openGame(g) { stop(); closeLive(); g.kind === 'cup' ? (champ(g) ? result(g) : duel(g)) : g.kind === 'tier' ? tier(g) : blindEnd(g); }

/* ===== Choix des titres ===== */
let draft = null, src = 'track', found = [], searchN = 0;
const SRC = { track: 'Titres', artist: 'Artistes', album: 'Albums', playlist: 'Playlists', paste: 'Coller une liste' };
const MIN = { cup: 2, tier: 2, blind: 4 };
acts.new = k => { stop(); draft = { kind: k, name: '', tracks: [] }; src = 'track'; builder(); };
function builder() {
  const k = draft.kind;
  found = [];
  screen(`${bar('Nouveau : ' + KIND[k].toLowerCase())}
  <div class="build"><section>
    <div class="seg">${Object.entries(SRC).map(([v, l]) => `<button data-act="src" data-v="${v}" aria-pressed="${v === src}">${l}</button>`).join('')}</div>
    <div id="find"></div><div id="res"></div>
  </section><section>
    <label>Nom<input id="gname" maxlength="60" value="${esc(draft.name)}" placeholder="${KIND[k]} du ${new Date().toLocaleDateString('fr-FR')}"></label>
    <div id="picked"></div>
  </section></div>`, () => { searchN++; draft.name = $('#gname').value; });
  finder(); picked();
}
function finder() {
  document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === src));
  $('#res').innerHTML = ''; found = [];
  $('#find').innerHTML = src === 'paste'
    ? `<form data-form="paste"><label>Un titre par ligne<textarea name="q" rows="8" placeholder="Stromae - Papaoutai&#10;Daft Punk - One More Time" required></textarea></label><p class="mute sm">Pratique pour une playlist Spotify : copie les titres, Arène les retrouve chez Deezer.</p><button class="b">Trouver ces titres</button></form>`
    : `<form class="row" data-form="find" style="flex-wrap:nowrap"><input name="q" type="search" placeholder="${{ track: 'Titre ou artiste', artist: 'Nom de l’artiste', album: 'Nom de l’album', playlist: 'Rap français, années 80, lien Deezer' }[src]}" aria-label="Rechercher" required><button class="b">Chercher</button></form>
       ${src === 'playlist' ? '<p><button class="b" data-act="chart">Ajouter le top du moment</button></p>' : ''}`;
}
acts.src = v => { src = v; searchN++; finder(); };
acts.find = async f => {
  const q = f.get('q').trim(), n = ++searchN, res = $('#res');
  if (!q) return;
  if (/spotify\.com|spotify:/.test(q)) return toast('Spotify exige un compte. Passe par « Coller une liste ».');
  const link = q.match(/deezer\.com\/(?:\w\w\/)?(playlist|album|artist)\/(\d+)/);
  if (link) return addFrom(link[1], link[2]);
  res.innerHTML = '<p class="mute">Recherche…</p>';
  try {
    const d = await dz('search' + (src === 'track' ? '' : '/' + src), { q, limit: 25 });
    if (n !== searchN) return;
    found = d.data || [];
    if (!found.length) { res.innerHTML = '<p>Aucun résultat. Essaie avec moins de mots.</p>'; return; }
    if (src === 'track') { found = found.map(x => toTrack(x)); showFound(); }
    else res.innerHTML = `<ul class="list">${found.map(x => `<li><img src="${esc(x.picture_medium || x.cover_medium)}" alt=""><div class="tx"><b>${esc(x.name || x.title)}</b><span>${esc(src === 'artist' ? 'Ses titres les plus écoutés' : src === 'album' ? x.artist?.name : (x.nb_tracks || '?') + ' titres')}</span></div><button class="b" data-act="add" data-v="${x.id}">Ajouter</button></li>`).join('')}</ul>`;
  } catch (e) { if (n === searchN) res.innerHTML = `<p>${esc(e.message)} Réessaie dans un instant.</p>`; }
};
function showFound() {
  lookup = [...found, ...draft.tracks];
  $('#res').innerHTML = `<ul class="list">${found.map(t => { const on = draft.tracks.some(x => x.id === t.id); return item(t, `<button class="b sq" data-play="${t.id}"></button><button class="b" data-act="add" data-v="${t.id}" ${on ? 'disabled' : ''}>${on ? 'Ajouté' : 'Ajouter'}</button>`); }).join('')}</ul>`;
  markPlay();
}
acts.add = id => {
  if (src === 'track') { addTracks([found.find(t => t.id === +id)]); showFound(); }
  else addFrom(src, id);
};
acts.chart = () => addFrom('chart', 0);
async function addFrom(type, id) {
  const d0 = draft; toast('Chargement des titres…');
  try {
    let cover = '';
    if (type === 'album') cover = found.find(x => x.id === +id)?.cover_medium || (await dz('album/' + id)).cover_medium;
    const d = await dz(type === 'artist' ? `artist/${id}/top` : `${type}/${id}/tracks`, { limit: type === 'artist' ? 32 : 100 });
    if (draft !== d0 || !$('#picked')) return;
    addTracks((d.data || []).filter(x => x.id > 0).map(x => toTrack(x, cover)));
  } catch (e) { toast(e.message); }
}
function addTracks(list, quiet) {
  const have = new Set(draft.tracks.map(t => t.id)), names = new Set(draft.tracks.map(t => (t.t + '|' + t.a).toLowerCase()));
  let n = 0, full = false;
  for (const t of list) {
    const k = (t.t + '|' + t.a).toLowerCase();
    if (have.has(t.id) || names.has(k)) continue;
    if (draft.tracks.length >= MAX) { full = true; break; }
    have.add(t.id); names.add(k); draft.tracks.push(t); n++;
  }
  picked();
  if (!quiet) toast(full ? `Maximum de ${MAX} titres atteint.` : n ? `${n} titre${n > 1 ? 's ajoutés' : ' ajouté'}` : 'Déjà dans ta sélection.');
}
acts.paste = async f => {
  const lines = f.get('q').split('\n').map(l => l.replace(/^\s*\d+[.)]\s+/, '').trim()).filter(Boolean).slice(0, MAX), d0 = draft, n = ++searchN, miss = [];
  for (let i = 0; i < lines.length; i++) {
    if (draft !== d0 || n !== searchN || !$('#res')) return;
    $('#res').innerHTML = `<p class="mute">Recherche ${i + 1} sur ${lines.length}…</p>`;
    try { const d = await dz('search', { q: lines[i].replace(/\s[-–—]\s/g, ' '), limit: 1 }); if (n !== searchN) return; d.data?.[0] ? addTracks([toTrack(d.data[0])], true) : miss.push(lines[i]); } catch { miss.push(lines[i]); }
  }
  if (n === searchN && $('#res')) $('#res').innerHTML = miss.length ? `<p>Introuvables :</p><ul>${miss.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : '<p>Tous les titres ont été trouvés.</p>';
};
function picked() {
  const box = $('#picked'); if (!box) return;
  const keep = {}; box.querySelectorAll('select').forEach(s => keep[s.id] = s.value);
  const n = draft.tracks.length, k = draft.kind, sizes = [8, 16, 32, 64].filter(x => x < n);
  const opt = (id, label, o) => `<label>${label}<select id="${id}">${o.map(([v, l]) => `<option value="${v}" ${String(v) === keep[id] ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  lookup = [...found.filter(x => x.t), ...draft.tracks];
  box.innerHTML = `<h2>${n} titre${n > 1 ? 's' : ''}</h2>
  ${n ? `<ul class="list">${draft.tracks.map(t => item(t, `<button class="b sq" data-play="${t.id}"></button><button class="b sq" data-act="rm" data-v="${t.id}" aria-label="Retirer ${esc(t.t)}">×</button>`)).join('')}</ul>` : `<p class="mute">Cherche des titres pour remplir ta sélection. Il en faut au moins ${MIN[k]}.</p>`}
  <div class="go">${n ? `<div class="opts">${k === 'cup' ? opt('oSize', 'Participants', [[n, `Tous (${n})`], ...sizes.map(s => [s, s])]) + opt('oOrder', 'Tirage', [['rand', 'Au hasard'], ['seed', 'Têtes de série par popularité']])
    : k === 'blind' ? opt('oN', 'Manches', [5, 10, 20].filter(x => x < n).map(x => [x, x]).concat([[Math.min(n, 30), Math.min(n, 30)]])) + opt('oT', 'Temps par extrait', [[15, '15 secondes'], [10, '10 secondes'], [25, '25 secondes']]) : ''}${opt('oR', 'Joueurs', [['solo', 'Seul'], ['amis', 'Entre amis, chacun son téléphone']])}</div>` : ''}
  <div class="row"><button class="b y" data-act="start" ${n < MIN[k] ? 'disabled' : ''}>Commencer</button>${n ? '<button class="b" data-act="clear">Tout retirer</button>' : ''}</div></div>`;
  markPlay();
}
acts.rm = id => { draft.tracks = draft.tracks.filter(t => t.id !== +id); if (playing === +id) stop(); picked(); if (src === 'track' && found.length) showFound(); };
acts.clear = () => { if (confirm('Retirer tous les titres ?')) { stop(); draft.tracks = []; picked(); if (src === 'track' && found.length) showFound(); } };
acts.start = () => {
  stop();
  const k = draft.kind, g = { id: uid(), kind: k, name: $('#gname').value.trim() || $('#gname').placeholder }, together = $('#oR').value === 'amis';
  if (k === 'cup') {
    const size = +$('#oSize').value, seed = $('#oOrder').value === 'seed';
    const list = seed ? [...draft.tracks].sort((a, b) => b.r - a.r) : shuffle(draft.tracks);
    if (together) return party('cup', g.name, { tracks: list.slice(0, size) });
    makeCup(g, list.slice(0, size)); saveGame(g); duel(g);
  } else if (k === 'tier') { if (together) return tierAmis(g.name, draft.tracks); g.tracks = draft.tracks; g.place = {}; saveGame(g); tier(g); }
  else { g.tracks = draft.tracks; (together ? roomBlind : blind)(g, +$('#oN').value, +$('#oT').value); }
};

/* ===== Tournoi =====
   rounds[0] = participants (numéro du titre, ou null = place vide, l'adversaire passe d'office)
   rounds[r+1][m] = vainqueur du match m du tour r */
function makeCup(g, tracks) {
  let size = 2, order = [0, 1]; while (size < tracks.length) { size *= 2; order = order.flatMap(s => [s, size - 1 - s]); }
  g.tracks = tracks; g.rounds = [order.map(s => s < tracks.length ? s : null)]; g.log = [];
  for (let n = size / 2; n >= 1; n /= 2) g.rounds.push(Array(n).fill(-1));      // -1 = pas encore joué
  g.rounds[0].forEach((s, i, a) => { if (i % 2 === 0) { if (s === null) g.rounds[1][i / 2] = a[i + 1]; else if (a[i + 1] === null) g.rounds[1][i / 2] = s; } });
}
function champ(g) { const w = g.kind === 'cup' ? g.rounds.at(-1)[0] : -1; return w >= 0 ? g.tracks[w] : null; }
function next(g) { for (let r = 0; r < g.rounds.length - 1; r++) { const m = g.rounds[r + 1].indexOf(-1); if (m >= 0) return { r, m, a: g.tracks[g.rounds[r][2 * m]], b: g.tracks[g.rounds[r][2 * m + 1]] }; } return null; }
function stage(g, r) { const n = g.rounds[r + 1].length; return n === 1 ? 'Finale' : n === 2 ? 'Demi-finales' : n === 4 ? 'Quarts de finale' : n === 8 ? 'Huitièmes de finale' : n === 16 ? 'Seizièmes de finale' : 'Premier tour'; }

let cup = null, live = null;     // live = votes du public pour le duel en cours
function duel(g) {
  cup = g; const x = next(g); if (!x) return result(g);
  lookup = [x.a, x.b]; [x.a, x.b].forEach(t => preview(t).catch(() => {}));
  const byes = x.r ? 0 : g.rounds[0].filter(i => i === null).length, total = g.rounds[x.r + 1].length - byes, played = g.rounds[x.r + 1].filter(w => w !== -1).length - byes, side = (t, c, i) => `<section class="side ${c}">${pic(t)}<h2 class="big" style="margin:0">${esc(t.t)}</h2><p class="art">${esc(t.a)}</p><div class="fill"></div>
    <div class="tally" data-n="${i}" ${live ? '' : 'hidden'}>0</div><button class="b pl" data-play="${t.id}"></button><button class="b pick" data-act="pick" data-v="${i}">${live ? 'Qualifier' : 'Choisir'}</button></section>`;
  screen(`${bar(stage(g, x.r), `<span class="mute">${played + 1} sur ${total}</span>`)}
  <div class="duel">${side(x.a, 'r', 0)}${side(x.b, 'l', 1)}</div>
  <div class="meter" ${live ? '' : 'hidden'}><i></i></div>
  <div class="under" id="ctl"></div><div id="live"></div>
  <h2>Tableau</h2>${tree(g)}`);
  if (live) { live.votes.clear(); live.open = true; startClock(); sendMatch(); }
  controls(); showVotes();
}
function tree(g) {
  return `<div class="tree">${g.rounds.slice(0, -1).map((row, r) => `<div class="col"><h3>${stage(g, r)}</h3><div>${g.rounds[r + 1].map((w, m) => `<div class="mt">${[row[2 * m], row[2 * m + 1]].map(i => `<span class="${i !== null && i >= 0 && i === w ? 'w' : ''}">${i === null ? 'Passe d’office' : i >= 0 ? esc(g.tracks[i].t) : ''}</span>`).join('')}</div>`).join('')}</div></div>`).join('')}</div>`;
}
acts.pick = v => {
  const x = next(cup); stop();
  cup.rounds[x.r + 1][x.m] = cup.rounds[x.r][2 * x.m + +v];
  cup.log.push([x.r, x.m]); saveGame(cup); duel(cup);
};
acts.undo = () => { const l = cup.log.pop(); if (!l) return; stop(); cup.rounds[l[0] + 1][l[1]] = -1; saveGame(cup); duel(cup); };
function controls() {
  const c = $('#ctl'); if (!c) return;
  c.innerHTML = `${live ? `<span class="big" id="clock" style="font-size:30px"></span><button class="b y" data-act="verdict">Suivre le vote</button><button class="b" data-act="livePanel">Réglages du vote</button>` : '<button class="b y" data-act="goLive">Faire voter le public</button>'}
  ${cup.log.length ? '<button class="b" data-act="undo">Annuler le dernier choix</button>' : ''}`;
  tick();
}
const counts = () => { const n = [0, 0]; live?.votes.forEach(v => n[v]++); return n; };
function showVotes() {
  if (!live || !$('.meter')) return;
  const [a, b] = counts();
  document.querySelectorAll('[data-n]').forEach(e => e.textContent = [a, b][e.dataset.n]);
  $('.meter i').style.width = (a + b ? a / (a + b) * 100 : 50) + '%';
}
function vote(who, v) { if (live?.open && $('.duel')) { live.votes.set(who, v); showVotes(); sendCounts(); } }
acts.verdict = () => { const [a, b] = counts(); if (a === b) return toast(a ? 'Égalité ! À toi de trancher.' : 'Aucun vote pour l’instant.'); acts.pick(a > b ? 0 : 1); };

/* ===== Vote en direct ===== */
acts.goLive = () => { live = { votes: new Map(), open: true, secs: 0, conns: new Set(), status: 'Ouverture du salon…', tw: '', hello: matchMsg,
    recv: d => { if (d.v !== undefined && (d.v === 0 || d.v === 1) && d.k === matchKey()) vote('s:' + d.id, d.v); },
    refresh: () => { if ($('#live')?.innerHTML) livePanel(true); } }; duel(cup); openRoom(); livePanel(true); };
acts.livePanel = () => livePanel(!$('#live').innerHTML);
function livePanel(show) {
  const box = $('#live'); if (!box) return;
  if (!show || !live) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="panel">${invite('room', live.code ? '<button class="b" data-act="obs">Copier le lien pour OBS</button>' : '')}
  <form class="row" data-form="twitch" style="align-items:end"><label style="flex:1 1 200px">Chaîne Twitch<input name="ch" value="${esc(live.tw)}" placeholder="nom_de_la_chaine" autocapitalize="off" autocomplete="off"></label><button class="b">Lire le chat</button></form>
  <p class="mute sm" style="margin:0" id="tstat">${esc(live.twStatus || 'Les spectateurs écrivent 1 (rouge) ou 2 (bleu) dans le chat.')}</p>
  <label>Durée du vote<select id="secs">${[[0, 'Sans limite'], [15, '15 secondes'], [30, '30 secondes'], [60, '1 minute'], [120, '2 minutes']].map(([v, l]) => `<option value="${v}" ${v === live.secs ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <button class="b" data-act="endLive">Arrêter le vote du public</button></div>`;
  $('#secs').onchange = e => { live.secs = +e.target.value; live.open = true; startClock(); sendMatch(); };
}
const roomUrl = (k = 'salon') => location.origin + location.pathname + `#${k}=` + live.code;
function invite(retry, extra = '') {
  let qr = '';
  if (live.code) { const q = qrcode(0, 'M'); q.addData(roomUrl()); q.make(); qr = `<div class="qr">${q.createSvgTag({ scalable: true, margin: 0 })}</div>`; }
  return `<div class="row" style="gap:20px">${qr}<div style="flex:1 1 220px">${live.code ? `<p style="margin-top:0">Code du salon</p><div class="code">${live.code}</div>` : ''}<p id="lstat">${esc(live.status)}</p><div class="row">${live.code ? '<button class="b" data-act="share">Partager le lien</button>' + extra : live.failed ? `<button class="b" data-act="${retry}">Réessayer</button>` : ''}</div></div></div>`;
}
acts.obs = async () => { const url = roomUrl('obs'); try { await navigator.clipboard.writeText(url); toast('Lien copié. Colle-le dans une source Navigateur d’OBS.'); } catch { prompt('Lien à coller dans OBS :', url); } };
acts.share = async () => { const url = roomUrl(); try { if (navigator.share) await navigator.share({ title: 'Rejoins-moi dans l’Arène', url }); else { await navigator.clipboard.writeText(url); toast('Lien copié'); } } catch (e) { if (e.name !== 'AbortError') prompt('Copie ce lien :', url); } };
acts.endLive = () => { closeLive(); duel(cup); };
function closeLive() { const l = live; live = null; if (!l) return; clearInterval(l.timer); l.peer?.destroy(); if (l.ws) { l.ws.onclose = null; l.ws.close(); } }
function startClock() { clearInterval(live.timer); live.end = live.secs ? Date.now() + live.secs * 1000 : 0; if (live.end) live.timer = setInterval(tick, 250); tick(); }
function tick() {
  if (!live) return; const c = $('#clock');
  const s = live.end ? Math.max(0, Math.ceil((live.end - Date.now()) / 1000)) : null;
  if (c) c.textContent = s === null ? '' : s ? s + ' s' : 'Vote terminé';
  if (s === 0 && live.open) { live.open = false; clearInterval(live.timer); sendMatch(); }
}
function setStatus(l, m) { l.status = m; if (l === live && $('#lstat')) $('#lstat').textContent = m; }

/* Salon : le téléphone de chaque votant se relie directement à celui de l'hôte.
   Le service public et gratuit PeerJS sert seulement à la mise en relation. */
const PEER = 'arene-salon-';
acts.room = () => { openRoom(); livePanel(true); };
function openRoom(tries = 0) {
  const l = live; l.peer?.destroy(); l.failed = false; l.code = ''; l.conns.clear(); l.status = 'Ouverture du salon…';
  const AZ = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code = Array.from(crypto.getRandomValues(new Uint8Array(5)), n => AZ[n % AZ.length]).join('');
  const p = l.peer = new Peer(PEER + code, window.PEER_OPTS);
  const who = () => setStatus(l, l.conns.size ? `${l.conns.size} appareil${l.conns.size > 1 ? 's' : ''} connecté${l.conns.size > 1 ? 's' : ''}` : 'Salon ouvert, personne pour l’instant');
  const refresh = () => { if (l === live) l.refresh(); };
  p.on('open', () => { if (l.peer !== p) return; l.code = code; who(); refresh(); });
  p.on('connection', c => {
    c.on('open', () => { l.conns.add(c); who(); if (l === live) c.send(l.hello()); });
    c.on('data', d => { if (l === live && d && typeof d.id === 'string' && d.id.length < 40) l.recv(d, c); });
    const bye = () => { l.conns.delete(c); who(); l.bye?.(c); }; c.on('close', bye); c.on('error', bye);
  });
  p.on('disconnected', () => { if (l === live && l.peer === p && !p.destroyed) setTimeout(() => { if (l === live && l.peer === p && !p.destroyed && p.disconnected) p.reconnect(); }, 2000); });
  p.on('error', e => {
    if (l !== live || l.peer !== p) return;
    if (e.type === 'unavailable-id' && tries < 3) return openRoom(tries + 1);
    if (l.code) return;                        // salon déjà ouvert : simple coupure passagère
    l.failed = true; setStatus(l, 'Le salon n’a pas pu s’ouvrir. Vérifie ta connexion.'); refresh();
  });
}
const matchKey = () => { const x = cup && next(cup); return x ? `${cup.id}-${x.r}-${x.m}` : 'fin'; };
function matchMsg() { const x = next(cup), s = t => ({ t: t.t, a: t.a, c: t.c }); return x ? { k: matchKey(), stage: stage(cup, x.r), a: s(x.a), b: s(x.b), n: counts(), open: live.open } : { k: 'fin', win: s(champ(cup)) }; }
const send = m => live.conns.forEach(c => { if (c.open) c.send(m); });
function sendMatch() { send(matchMsg()); }
let cntT; function sendCounts() { if (!cntT) cntT = setTimeout(() => { cntT = 0; if (live && next(cup)) send({ k: matchKey(), n: counts() }); }, 300); }

/* Twitch : lecture anonyme du chat, sans mot de passe */
acts.twitch = f => {
  const l = live, ch = String(f.get('ch')).trim().toLowerCase().replace(/^.*twitch\.tv\//, '').replace(/[^\w]/g, '');
  if (l.ws) { l.ws.onclose = null; l.ws.close(); l.ws = null; }
  l.tw = ch; const st = m => { l.twStatus = m; if (l === live && $('#tstat')) $('#tstat').textContent = m; };
  if (!ch) return st('');
  st('Connexion au chat…');
  const open = () => {
    const ws = l.ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    ws.onopen = () => { ws.send('NICK justinfan' + Math.floor(10000 + Math.random() * 80000)); ws.send('JOIN #' + ch); };
    ws.onmessage = e => String(e.data).split('\r\n').forEach(m => {
      if (m.startsWith('PING')) return ws.send(m.replace('PING', 'PONG'));
      if (/ 366 /.test(m)) st(`Chat de ${ch} connecté. Les spectateurs écrivent 1 (rouge) ou 2 (bleu).`);
      const p = m.match(/^:(\w+)!\S+ PRIVMSG #\S+ :\s*([12])\s*$/);
      if (p && l === live) vote('t:' + p[1], p[2] - 1);
    });
    ws.onclose = () => { if (l !== live) return; st('Chat coupé, nouvelle tentative…'); setTimeout(() => { if (l === live && l.ws === ws) open(); }, 4000); };
  };
  open();
};

/* Écran du votant */
function guest(code, obs) {
  stop(); closeLive();
  let conn, cur = null, mine = null, retry, gone = false, lastKey;
  const msg = m => { if (!gone) { cur = null; screenG(`<p class="big" style="font-size:32px;margin-top:20vh;text-align:center">${esc(m)}</p>`); } };
  const screenG = h => { app.innerHTML = (obs ? '' : bar('Salon ' + code)) + h; };
  document.body.classList.toggle('obs', !!obs);
  const beat = setInterval(() => { if (cur?.pt && conn?.open) conn.send({ id: me, hb: 1 }); }, 4000);
  screen('', () => { gone = true; clearInterval(beat); document.body.classList.remove('obs'); clearTimeout(retry); peer.destroy(); });
  msg('Connexion au salon…');
  const peer = new Peer(window.PEER_OPTS);
  const again = m => { if (gone) return; msg(m); clearTimeout(retry); retry = setTimeout(() => { if (gone || peer.destroyed) return; peer.disconnected ? peer.reconnect() : dial(); }, 4000); };
  function dial() {
    clearTimeout(retry); const c = conn = peer.connect(PEER + code, { reliable: true });
    retry = setTimeout(() => { if (c === conn && !c.open) again('Le salon ne répond pas. Nouvel essai…'); }, 12000);
    c.on('open', () => clearTimeout(retry));
    c.on('close', () => { if (c === conn) again('Salon fermé ou connexion perdue. Nouvel essai…'); });
    c.on('data', d => {
      if (gone || c !== conn || !d) return;
      if (d.pt) { if (!obs) { if (!cur) app.innerHTML = bar('Salon ' + code) + '<div class="blind" id="bt"></div>'; cur = d; partyDraw(d, a => c.open && c.send({ id: me, ...a })); } return; }
      if (d.win) { cur = null; return screenG(`<div class="champ">${pic(d.win)}<div><p>Vainqueur</p><div class="big">${esc(d.win.t)}</div><p>${esc(d.win.a)}</p></div></div>`); }
      if (d.a) { if (d.k !== lastKey) { mine = null; lastKey = d.k; } cur = d; draw(); }
      else if (cur && d.k === cur.k && d.n) { cur.n = d.n; draw(); }
    });
  }
  function draw() {
    const side = (t, c, i) => `<section class="side ${c} ${mine === i ? 'on' : ''}">${pic(t)}<h2 class="big" style="margin:0">${esc(t.t)}</h2><p class="art">${esc(t.a)}</p><div class="fill"></div><div class="tally">${+cur.n[i] || 0}</div>${obs ? '' : `<button class="b pick" data-act="gvote" data-v="${i}" ${cur.open ? '' : 'disabled'}>${mine === i ? 'Mon vote' : 'Voter'}</button>`}</section>`;
    screenG(`<div class="duel">${side(cur.a, 'r', 0)}${side(cur.b, 'l', 1)}</div>${obs ? '' : `<p style="text-align:center">${esc(cur.stage)}. ${cur.open ? 'Tu peux changer d’avis jusqu’à la fin du vote.' : 'Vote terminé, l’hôte va trancher.'}</p>`}`);
  }
  acts.gvote = v => { if (cur?.open && conn?.open) { mine = +v; conn.send({ id: me, v: mine, k: cur.k }); draw(); } };
  peer.on('open', dial);
  peer.on('disconnected', () => { if (!conn?.open) again('Connexion perdue. Nouvel essai…'); });
  peer.on('error', e => { if (!conn?.open) again(e.type === 'peer-unavailable' ? 'Aucun salon ouvert avec ce code. Nouvel essai…' : 'Connexion impossible. Nouvel essai…'); });
}

/* ===== Résultat du tournoi ===== */
function result(g) {
  cup = g; const w = champ(g); lookup = [w]; if (live) { clearInterval(live.timer); live.open = false; sendMatch(); }
  const f = g.rounds.at(-2), second = g.tracks[f.find(i => i !== g.rounds.at(-1)[0])];
  screen(`${bar(g.name)}<div class="champ">${pic(w)}<div><p style="font-weight:700">Vainqueur</p><div class="big">${esc(w.t)}</div><p style="font-size:20px">${esc(w.a)}</p><p>Finaliste : ${esc(second?.t)}</p></div></div>
  <div class="row"><button class="b y" data-act="img">Enregistrer l’image</button><button class="b" data-play="${w.id}"></button><a class="b" href="https://www.deezer.com/track/${+w.id}" target="_blank" rel="noopener">Ouvrir dans Deezer</a><button class="b" data-act="again">Rejouer</button><button class="b" data-act="undo">Revoir la finale</button></div>
  <h2>Tableau</h2>${tree(g)}`);
}
acts.again = () => { const g = { id: uid(), kind: 'cup', name: cup.name, from: cup.from }; makeCup(g, shuffle(cup.tracks)); saveGame(g); duel(g); };

/* ===== Tier list ===== */
const TIERS = [['S', '#ff6b5e'], ['A', '#ffa94d'], ['B', '#ffd94a'], ['C', '#8bd17c'], ['D', '#7fb2ff']];
let tl = null, sel = null;
function tier(g) { tl = g; sel = null; cup = null; lookup = g.tracks; screen(`${bar(g.name, '<button class="b" data-act="img">Image</button>')}<p><button class="b" data-act="tamis">Classer entre amis</button></p><div id="tl"></div>`); drawTier(); }
acts.tamis = () => tierAmis(tl.name, tl.tracks);
function tierAmis(name, tracks) {
  stop(); const n = tracks.length, o = [10, 20, 30].filter(x => x < n).concat(n);
  screen(`${bar(name)}<p>Combien de titres noter ensemble ? Les plus écoutés passent en priorité, dans un ordre au hasard.</p><div class="row">${o.map(x => `<button class="b ${x === o[0] ? 'y' : ''}" data-act="tgo" data-v="${x}">${x === n ? `Tous (${n})` : x}</button>`).join('')}</div>`, stop);
  acts.tgo = v => party('tier', name, { tracks: [...tracks].sort((a, b) => b.r - a.r), n: +v });
}
function drawTier() {
  const chip = t => `<button class="chip ${sel === t.id ? 'sel' : ''}" draggable="true" data-act="chip" data-v="${t.id}" aria-label="${esc(t.t + ', ' + t.a)}" title="${esc(t.t + ', ' + t.a)}">${pic(t)}<span>${esc(t.t)}</span></button>`;
  const inT = k => tl.tracks.filter(t => (tl.place[t.id]?.[0] || '') === k).sort((a, b) => (tl.place[a.id]?.[1] || 0) - (tl.place[b.id]?.[1] || 0)).map(chip).join('');
  const s = tl.tracks.find(t => t.id === sel);
  $('#tl').innerHTML = TIERS.map(([k, c]) => `<div class="tier" data-tier="${k}"><button data-act="put" data-v="${k}" style="background:${c}" aria-label="Placer en ${k}">${k}</button><div class="pool">${inT(k)}</div></div>`).join('')
    + `<h2>À classer</h2><div class="pool" data-tier="">${inT('') || '<p class="mute">Tout est classé.</p>'}</div>
    <div class="now">${s ? `<div class="tx"><b>${esc(s.t)}</b><span>${esc(s.a)}</span></div><button class="b sq" data-play="${s.id}"></button>${tl.place[s.id] ? '<button class="b" data-act="put" data-v="">Retirer</button>' : ''}` : '<span class="mute">Touche une pochette pour l’écouter, puis une lettre pour la classer.</span>'}</div>`;
  markPlay();
}
acts.chip = v => { sel = +v; play(tl.tracks.find(t => t.id === sel)); drawTier(); };
acts.put = k => { if (sel === null) return toast('Choisis d’abord une pochette.'); place(sel, k); };
function place(id, k) { if (k) tl.place[id] = [k, Date.now()]; else delete tl.place[id]; sel = null; saveGame(tl); drawTier(); }
document.addEventListener('dragstart', e => { const c = e.target.closest?.('.chip'); if (c) e.dataTransfer.setData('text/plain', c.dataset.v); });
document.addEventListener('dragover', e => { if (e.target.closest?.('[data-tier]')) e.preventDefault(); });
document.addEventListener('drop', e => { const z = e.target.closest?.('[data-tier]'), id = +e.dataTransfer.getData('text/plain'); if (z && tl?.tracks.some(t => t.id === id)) { e.preventDefault(); place(id, z.dataset.tier); } });

/* ===== Blind test ===== */
let bt = null;
function blind(g, n, secs) {
  bt = { g, secs, i: -1, q: shuffle(g.tracks).slice(0, n), score: 0, good: 0, done: 0 };
  screen(`${bar(g.name)}<div class="blind" id="bt"></div>`, () => { clearInterval(bt?.timer); bt = null; stop(); });
  acts.bnext();
}
acts.bnext = async () => {
  const b = bt; stop(); b.i++; const t = b.q[b.i];
  if (!t) { Object.assign(b.g, { score: b.score, good: b.good, n: b.done }); saveGame(b.g); return blindEnd(b.g); }
  b.opts = shuffle([t, ...shuffle(b.g.tracks.filter(x => x.id !== t.id)).slice(0, 3)]); b.over = true;
  $('#bt').innerHTML = `<p>Extrait ${b.i + 1} sur ${b.q.length}. ${b.score} points</p><div class="clock">${b.secs}</div><p class="mute">Chargement de l’extrait…</p>`;
  const ok = await play(t);
  if (bt !== b || b.q[b.i] !== t) return;
  if (!ok) { $('#bt').innerHTML = '<p>Cet extrait ne se lance pas.</p><div class="row" style="justify-content:center"><button class="b y" data-act="bretry">Réessayer</button><button class="b" data-act="bnext">Passer</button></div>'; return; }
  b.over = false; b.start = Date.now();
  $('#bt').innerHTML = `<p>Extrait ${b.i + 1} sur ${b.q.length}. ${b.score} points</p><div class="clock">${b.secs}</div><div class="ans">${b.opts.map(o => `<button data-act="ans" data-v="${o.id}"><b>${esc(o.t)}</b><small>${esc(o.a)}</small></button>`).join('')}</div><div id="rv"></div>`;
  clearInterval(b.timer); b.timer = setInterval(() => { const s = Math.ceil(b.secs - (Date.now() - b.start) / 1000); if (s <= 0) return acts.ans(null); $('.clock').textContent = s; }, 100);
};
acts.bretry = () => { bt.i--; acts.bnext(); };
acts.ans = v => {
  const b = bt; if (!b || b.over) return; b.over = true; b.done++; clearInterval(b.timer);
  const t = b.q[b.i], left = Math.max(0, 1 - (Date.now() - b.start) / 1000 / b.secs), ok = +v === t.id, pts = ok ? 100 + Math.round(left * 100) : 0;
  b.score += pts; if (ok) b.good++;
  document.querySelectorAll('.ans button').forEach(x => { x.disabled = true; if (+x.dataset.v === t.id) x.classList.add('ok'); else if (x.dataset.v === v) x.classList.add('ko'); });
  $('.clock').textContent = ok ? '+' + pts : '0';
  $('#rv').innerHTML = `<img class="reveal" src="${esc(t.c)}" alt=""><button class="b y" data-act="bnext">${b.i + 1 < b.q.length ? 'Extrait suivant' : 'Voir mon score'}</button>`;
  $('#rv button').focus({ preventScroll: true }); $('#rv').scrollIntoView({ block: 'nearest' });
};
function blindEnd(g) {
  draft = { kind: 'blind', name: g.name, tracks: [...g.tracks] };
  screen(`${bar(g.name)}<div class="blind"><div class="clock">${g.score}</div><p class="big" style="font-size:30px">points</p><p>${goods(g)}</p><p><button class="b y" data-act="rebuild">Rejouer avec ces titres</button></p></div>`);
}
acts.rebuild = () => builder();

/* ===== Image à partager ===== */
const load = src => new Promise(ok => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); setTimeout(() => ok(null), 8000); i.src = src + (src.includes('?') ? '&' : '?') + 'img=1'; });
function text(x, s, X, Y, w, size, color, font = 'system-ui,sans-serif', weight = 600) {
  x.fillStyle = color; do x.font = `${weight} ${size}px ${font}`; while (x.measureText(s).width > w && --size > 15);
  while (x.measureText(s).width > w && s.length > 2) s = s.replace(/.…?$/u, '') .trimEnd() + '…';
  x.fillText(s, X, Y);
}
function art(x, img, t, X, Y, s, label) {
  if (img) {
    x.drawImage(img, X, Y, s, s);
    if (label) { x.fillStyle = 'rgba(17,21,27,.85)'; x.fillRect(X, Y + s - 30, s, 30); text(x, t.t, X + 5, Y + s - 9, s - 10, 22, '#f4f6f8'); }
    return;
  }
  x.fillStyle = '#2a3441'; x.fillRect(X, Y, s, s); text(x, t.t, X + 8, Y + s / 2, s - 16, Math.round(s / 6), '#f4f6f8');
}
acts.img = async () => {
  const g = cup || tl, big = '"Big Shoulders Display",Impact,sans-serif', c = document.createElement('canvas'), x = c.getContext('2d');
  toast('Préparation de l’image…'); await document.fonts.load('900 80px "Big Shoulders Display"').catch(() => {});
  if (g.kind === 'cup') {
    c.width = 1080; c.height = 1350; const w = champ(g), last = g.rounds.at(-2), sf = (g.rounds.at(-3) || []).filter(i => i !== null && !last.includes(i));
    x.fillStyle = '#ffd02e'; x.fillRect(0, 0, 1080, 1350);
    text(x, g.name, 80, 110, 920, 44, '#191500'); art(x, await load(w.c.replace('250x250', '1000x1000')), w, 80, 150, 640);
    text(x, w.t, 80, 920, 920, 130, '#191500', big, 900); text(x, w.a, 80, 985, 920, 48, '#191500');
    x.fillStyle = '#e5382b'; x.fillRect(0, 1050, 540, 300); x.fillStyle = '#2563eb'; x.fillRect(540, 1050, 540, 300);
    text(x, 'Finaliste', 80, 1120, 400, 32, '#fff'); text(x, g.tracks[last.find(i => g.tracks[i] !== w)].t, 80, 1180, 400, 44, '#fff', undefined, 700);
    if (sf.length) { text(x, 'Demi-finalistes', 600, 1120, 400, 32, '#fff'); sf.forEach((i, n) => text(x, g.tracks[i].t, 600, 1180 + n * 60, 400, 44, '#fff', undefined, 700)); }
  } else {
    const S = 120, per = 8, rows = TIERS.map(([k, col]) => ({ k, col, l: g.tracks.filter(t => g.place[t.id]?.[0] === k).sort((a, b) => g.place[a.id][1] - g.place[b.id][1]) }));
    const h = r => Math.max(1, Math.ceil(r.l.length / per)) * (S + 6) + 6;
    c.width = 120 + per * (S + 6) + 6; c.height = 110 + rows.reduce((n, r) => n + h(r) + 6, 0);
    x.fillStyle = '#11151b'; x.fillRect(0, 0, c.width, c.height); text(x, g.name, 24, 74, c.width - 48, 56, '#f4f6f8', big, 900);
    const imgs = new Map(await Promise.all(rows.flatMap(r => r.l).map(async t => [t.id, await load(t.c)]))); let y = 110;
    for (const r of rows) {
      x.fillStyle = '#1c232d'; x.fillRect(0, y, c.width, h(r)); x.fillStyle = r.col; x.fillRect(0, y, 114, h(r));
      x.textAlign = 'center'; text(x, r.k, 57, y + h(r) / 2 + 26, 100, 72, '#11151b', big, 900); x.textAlign = 'left';
      r.l.forEach((t, i) => art(x, imgs.get(t.id), t, 126 + i % per * (S + 6), y + 6 + Math.floor(i / per) * (S + 6), S, true)); y += h(r) + 6;
    }
  }
  c.toBlob(async b => {
    const f = new File([b], 'arene.png', { type: 'image/png' });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) { try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'arene.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Image enregistrée');
  });
};
