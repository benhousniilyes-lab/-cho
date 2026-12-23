'use strict';
/* Autres jeux d'Arène. S'appuie sur app.js (dz, play, screen, salons…). */
const GAMES = [
  ['hit', 'Un seul tube', 'Dix succès d’une année ou d’un artiste, tu n’en gardes qu’un. Tes choix s’affrontent en finale.'],
  ['feat', 'Chaîne de feats', 'Enchaîne les artistes qui ont un morceau ensemble. En solo ou contre l’ordinateur.'],
  ['sec', 'Une seconde', 'Reconnais un titre en écoutant le moins possible.'],
  ['situ', 'Quel son pour…', 'Une situation, un son. Seul ou à plusieurs sur le même téléphone.']];
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
const pickOne = a => a[Math.floor(Math.random() * a.length)];
const FR = ['Jul', 'Ninho', 'PNL', 'Damso', 'Booba', 'SCH', 'Gazo', 'Tiakola', 'Aya Nakamura', 'Stromae', 'Angèle', 'Orelsan', 'Nekfeu', 'Soprano', 'Gims', 'IAM', 'Rohff', 'Lacrim', 'Niska', 'Hamza', 'Dadju', 'Indochine', 'Clara Luciani', 'Vianney', 'Slimane', 'Kaaris', 'Laylow', 'Werenoi', 'SDM', 'PLK'];
const WORLD = ['Drake', 'Rihanna', 'The Weeknd', 'Beyoncé', 'Eminem', 'Kendrick Lamar', 'Travis Scott', 'Taylor Swift', 'Bruno Mars', 'Lady Gaga', 'Coldplay', 'Michael Jackson', 'Madonna', 'Dua Lipa', 'Ariana Grande', 'Justin Bieber', 'Kanye West', 'SZA', 'Bad Bunny', 'Shakira', 'Ed Sheeran', 'Billie Eilish', '50 Cent', 'Usher', 'Chris Brown'];
async function findArtist(q) { const d = (await dz('search/artist', { q, limit: 10 })).data || []; // Plusieurs artistes peuvent porter le même nom : on prend le plus suivi
  return d.filter(x => norm(x.name) === norm(q)).sort((a, b) => (b.nb_fan || 0) - (a.nb_fan || 0))[0] || d[0] || null; }
const wait = m => { $('#g').innerHTML = `<p class="mute">${m}</p>`; };
/* Lance un chargement ; si on a quitté l'écran entre-temps, le résultat est ignoré */
async function load2(m, job, retry) {
  const box = $('#g'); wait(m);
  try { const r = await job(); return $('#g') === box ? r : null; }
  catch (e) { if ($('#g') === box) { box.innerHTML = `<p>${esc(e.message)}</p><button class="b y">Réessayer</button>`; box.querySelector('button').onclick = retry; } return null; }
}

/* ===== Tier lists et tournois tout prêts ===== */
const TOPS = RAP;
let topKind = 'tier';
const topTag = (a, kind = 'tier') => `<button class="tag" data-act="${{ cup: 'topcup', blind: 'topblind', tier: 'top' }[kind]}" data-v="${esc(a)}">${esc(a)}</button>`;
acts.tops = kind => {
  topKind = kind || topKind; const tag = a => topTag(a, topKind); stop(); const other = l => l.filter(a => !RAP.includes(a)).sort((a, b) => a.localeCompare(b));
  screen(`${bar({ cup: 'Tournois tout prêts', blind: 'Blind tests tout prêts', tier: 'Tier lists toutes prêtes' }[topKind])}<div id="g"><form class="row" data-form="topf" style="flex-wrap:nowrap"><input name="q" placeholder="N’importe quel artiste" aria-label="Nom de l’artiste" required><button class="b y">Créer</button></form>
  ${topKind !== 'tier' ? `<h2>Thèmes</h2><div class="row">${THEMES.map(x => tag(x.name)).join('')}</div>` : ''}
  <h2>Rap français</h2><div class="row">${RAP.map(tag).join('')}</div>
  <h2>Pop, R&amp;B et chanson</h2><div class="row">${other([...FR, 'Tayc', 'Franglish', 'Ronisia', 'Wejdene', 'Zaho', 'Kendji Girac', 'Amel Bent', 'Vitaa', 'Céline Dion', 'Johnny Hallyday', 'Jean-Jacques Goldman']).map(tag).join('')}</div>
  <h2>International</h2><div class="row">${other([...WORLD, '2Pac', 'The Notorious B.I.G.', 'Jay-Z', 'Lil Wayne', 'Future', 'Central Cee', 'Burna Boy', 'Wizkid']).map(tag).join('')}</div></div>`, stop);
};
acts.topf = f => ({ cup: acts.topcup, blind: acts.topblind, tier: acts.top })[topKind](f.get('q'));
const uniq = l => { const seen = new Set(); return l.map(d => toTrack(d)).filter(t => { const k = norm(t.t) || t.t; return !seen.has(k) && seen.add(k); }); };
let ready = null;
const biggest = async (n, per) => { const a = await findArtist(n); return a ? (await dz(`artist/${a.id}/top`, { limit: per })).data || [] : []; };
async function findSong(x) {
  const [a, t] = x.split(' - '), d = (await dz('search', { q: `${a} ${t}`, limit: 10 })).data || [], who = n => norm(String(n || '').replace(/\b(the|les|et|and)\b|&/gi, '')), w = who(a), same = y => { const v = who(y.artist?.name); return !!v && (v.includes(w) || w.includes(v)); }, good = y => norm(y.title_short || y.title).includes(norm(t));
  // Seulement ce morceau par cet artiste : ni reprise, ni karaoké, ni titre d'une autre époque
  return d.find(y => same(y) && good(y)) || null;
}
/* Titres d'un artiste ou d'un thème ; per = nombre de titres par artiste d'un thème */
function loadReady(q, per, retry) {
  const th = THEMES.find(x => x.name === q);
  let box = null;
  return load2('Chargement des titres…', async () => {
    box = $('#g');
    if (!th) { const a = await findArtist(q); return a ? { key: 'a' + a.id, name: a.name, tracks: uniq(await topOf(a.id)) } : { tracks: [] }; }
    // Une demande qui échoue ne bloque pas les autres. Par petits groupes, pour respecter la limite de Deezer
    const list = th.songs || th.artists, step = th.songs ? 16 : 8, get = th.songs ? findSong : biggest, out = [];
    for (let i = 0; i < list.length; i += step) {
      if (i) { await new Promise(r => setTimeout(r, 1700)); if ($('#g') !== box) return null; wait(`Chargement : ${i} sur ${list.length}…`); }
      out.push(...await Promise.all(list.slice(i, i + step).map(x => get(x, per).catch(() => null))));
    }
    if (!out.flat().some(Boolean)) throw new Error('Deezer ne répond pas.');
    return { key: 't' + q, name: q, tracks: uniq(out.flat().filter(Boolean)) };
  }, retry);
}
/* Blind test : catégorie, puis nombre d'extraits, temps et joueurs */
acts.topblind = async q => {
  topKind = 'blind'; stop(); screen(`${bar('Blind test ' + q)}<div id="g"></div>`, stop);
  const r = await loadReady(q, 5, () => acts.topblind(q));
  if (!r) return;
  r.tracks = r.tracks.filter(t => t.p).slice(0, 160);
  const n = r.tracks.length;
  if (n < 4) { $('#g').innerHTML = '<p>Pas assez d’extraits pour un blind test.</p><button class="b y" data-act="tops" data-v="blind">Voir les catégories</button>'; return; }
  ready = r;
  const opt = (id, l, o) => `<label>${l}<select id="${id}">${o.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`;
  $('#g').innerHTML = `<p>${n} titres dans cette catégorie. Ils sont tirés au hasard à chaque partie.</p><div class="opts">${opt('rN', 'Extraits', (n >= 10 ? [10, 20, 30].filter(x => x <= n) : [n]).map(x => [x, x]))}${opt('rT', 'Temps par extrait', [[15, '15 secondes'], [10, '10 secondes'], [25, '25 secondes']])}${opt('rP', 'Joueurs', [['solo', 'Seul'], ['amis', 'Entre amis, chacun son téléphone']])}</div><p><button class="b y" data-act="blindgo">Commencer</button></p>`;
};
acts.blindgo = () => { const g = { id: uid(), kind: 'blind', name: 'Blind test ' + ready.name, tracks: ready.tracks }; ($('#rP').value === 'amis' ? roomBlind : blind)(g, +$('#rN').value, +$('#rT').value); };
acts.topcup = async q => {
  topKind = 'cup'; stop(); screen(`${bar('Tournoi ' + q)}<div id="g"></div>`, stop);
  const th = THEMES.find(x => x.name === q), r = await loadReady(q, 1, () => acts.topcup(q));
  if (!r) return;
  const n = r.tracks.length;
  if (n < 2) { $('#g').innerHTML = '<p>Pas assez de titres pour un tournoi.</p><button class="b y" data-act="tops" data-v="cup">Voir les artistes</button>'; return; }
  ready = r; const old = games.find(g => g.kind === 'cup' && g.from === r.key && !champ(g)), sizes = [8, 16, 32, 64].filter(s => s <= n);
  $('#g').innerHTML = `${old ? `<p>Tu as déjà un tournoi en cours : ${esc(gameInfo(old).replace('En cours, ', ''))}.</p><button class="b y" data-act="open" data-v="${old.id}">Le reprendre</button><h2>Ou en lancer un nouveau</h2>` : ''}
  <p>${th?.songs ? 'Les tubes de l’époque, tirage au hasard.' : th ? 'Le plus gros titre de chaque artiste.' : 'Ses titres les plus écoutés, tirage au hasard.'} Combien de participants ?</p>
  <div class="modes" style="grid-template-columns:repeat(2,1fr)">${(sizes.length ? sizes : [n]).map(s => `<button class="mode" style="min-height:110px" data-act="cupgo" data-v="${s}"><span class="big">${s} titres</span><span>${s - 1} duels</span></button>`).join('')}</div>`;
};
acts.cupgo = s => { const g = { id: uid(), kind: 'cup', name: 'Tournoi ' + ready.name, from: ready.key }; makeCup(g, shuffle(ready.tracks.slice(0, +s))); saveGame(g); duel(g); };
acts.top = async q => {
  topKind = 'tier'; stop(); screen(`${bar('Tier list ' + q)}<div id="g"></div>`, stop);
  const r = await load2('Chargement des titres…', async () => { const a = await findArtist(q); return { a, l: a ? await topOf(a.id) : [] }; }, () => acts.top(q));
  if (!r) return;
  const old = r.a && games.find(g => g.id === 'top-' + r.a.id);
  if (old) return openGame(old);                 // déjà commencée : on la reprend
  const tracks = uniq(r.l);
  if (tracks.length < 2) { $('#g').innerHTML = '<p>Aucun titre trouvé pour cet artiste.</p><button class="b y" data-act="tops">Voir les artistes</button>'; return; }
  tier({ id: 'top-' + r.a.id, kind: 'tier', name: 'Tier list ' + r.a.name, tracks, place: {} });
};

/* ===== Un seul tube ===== */
let H = null;
acts.hit = () => {
  stop(); const y = new Date().getFullYear();
  screen(`${bar('Un seul tube')}<div id="g"><p>Choisis un thème. Tu auras jusqu’à dix tirages, puis tes titres gardés s’affrontent.</p>
  <div class="row"><button class="b y" data-act="hgo" data-v="fr">Artistes francophones</button><button class="b y" data-act="hgo" data-v="world">Artistes du monde entier</button></div>
  <h2>Par année</h2><p>Une année tirée au sort à chaque tour.</p><form class="row" data-form="hyear" style="align-items:end"><label>De<input name="a" type="number" min="1960" max="${y}" value="1990" style="width:110px"></label><label>à<input name="b" type="number" min="1960" max="${y}" value="${y - 1}" style="width:110px"></label><button class="b">Jouer</button></form></div>`, stop);
};
acts.hgo = k => { H = { kind: 'a', q: shuffle(k === 'fr' ? FR : WORLD).slice(0, 10), i: 0, kept: [] }; hitNext(); };
acts.hyear = f => { let a = +f.get('a'), b = +f.get('b'); if (a > b) [a, b] = [b, a]; H = { kind: 'y', q: shuffle(Array.from({ length: b - a + 1 }, (_, i) => a + i)).slice(0, 10), i: 0, kept: [] }; hitNext(); };
async function hitNext() {
  stop(); const what = H.q[H.i];
  if (what === undefined) return hitEnd();
  const list = await load2(`Tirage ${H.i + 1} sur ${H.q.length}…`, async () => {
    if (H.kind === 'a') { const a = await findArtist(what); return a ? (await dz(`artist/${a.id}/top`, { limit: 10 })).data : []; }
    const p = ((await dz('search/playlist', { q: 'hits ' + what, limit: 15 })).data || []).filter(x => x.nb_tracks >= 10 && x.title.includes(what))[0];
    return p ? (await dz(`playlist/${p.id}/tracks`, { limit: 60 })).data.sort((a, b) => b.rank - a.rank).slice(0, 10) : [];
  }, hitNext);
  if (!list) return;
  lookup = list.map(x => toTrack(x));
  $('#g').innerHTML = `<p>Tirage ${H.i + 1} sur ${H.q.length}</p><h2 class="ask" style="margin-top:0">${esc(what)}</h2>${lookup.length ? '<p>Lequel gardes-tu ?</p>' : '<p>Rien trouvé pour ce tirage.</p>'}
  <ul class="list">${lookup.map(t => item(t, `<button class="b sq" data-play="${t.id}"></button><button class="b" data-act="hkeep" data-v="${t.id}">Garder</button>`)).join('')}</ul>
  <div class="go"><div class="row"><button class="b" data-act="hskip">Passer</button>${H.kept.length > 1 ? `<button class="b y" data-act="hend">Finale avec mes ${H.kept.length} titres</button>` : ''}</div></div>`;
  markPlay(); scrollTo(0, 0);
}
acts.hkeep = id => { const t = lookup.find(x => x.id === +id); if (!H.kept.some(x => x.id === t.id)) H.kept.push(t); H.i++; hitNext(); };
acts.hskip = () => { H.i++; hitNext(); };
const hitEnd = acts.hend = () => {
  if (H.kept.length < 2) { $('#g').innerHTML = '<p>Il faut garder au moins deux titres pour une finale.</p><button class="b y" data-act="hit">Recommencer</button>'; return; }
  const g = { id: uid(), kind: 'cup', name: 'Un seul tube' }; makeCup(g, shuffle(H.kept)); saveGame(g); duel(g);
};

/* ===== Chaîne de feats ===== */
let F = null;
acts.feat = () => {
  stop(); screen(`${bar('Chaîne de feats')}<div id="g"><p>On te donne un artiste. Cite quelqu’un qui a un morceau avec lui, puis quelqu’un qui a un morceau avec ce nouvel artiste, et ainsi de suite. Trois erreurs et c’est fini.</p>
  <div class="opts"><label>Mode<select id="fm"><option value="solo">Seul, le plus long possible</option><option value="ia">Contre l’ordinateur</option></select></label><label>Univers<select id="fu"><option value="fr">Rap français</option><option value="us">Rap US</option></select></label><label>Temps par tour<select id="ft"><option value="0">Sans limite</option><option value="60">60 secondes</option><option value="30">30 secondes</option></select></label></div>
  <p><button class="b y" data-act="fgo">Commencer</button></p><p class="mute">Record : ${read('arene-feat', 0)}</p></div>`, () => clearInterval(F?.timer));
};
acts.fgo = async () => {
  const s = { ia: $('#fm').value === 'ia', secs: +$('#ft').value, lives: 3, n: 0, chain: [], msg: '' };
  const start = pickOne($('#fu').value === 'fr' ? ['Booba', 'Ninho', 'Jul', 'SCH', 'Damso', 'Niska', 'Kaaris', 'Gazo'] : ['Drake', 'Travis Scott', 'Future', 'Lil Wayne', 'Kanye West', 'Nicki Minaj', 'Kendrick Lamar']);
  const a = await load2('Tirage de l’artiste…', () => findArtist(start), acts.feat); if (!a) return;
  F = s; s.chain.push({ id: a.id, name: a.name, img: a.picture_medium }); featDraw();
};
function featDraw() {
  const c = F.chain.at(-1); clearInterval(F.timer);
  $('#g').innerHTML = `<div class="row" style="justify-content:space-between"><b>Chaîne : ${F.n}</b><b>Vies : ${F.lives}</b><b id="fc"></b></div>
  <div style="text-align:center"><img class="reveal" src="${esc(c.img)}" alt=""><p>Qui a un morceau avec</p><h2 class="ask" style="margin-top:0">${esc(c.name)}</h2><p id="fmsg" role="status">${F.msg}</p></div>
  <form class="row" data-form="ftry" style="flex-wrap:nowrap"><input name="q" placeholder="Nom de l’artiste" aria-label="Nom de l’artiste" autocomplete="off" required><button class="b y">Valider</button></form><p><button class="b" data-act="fend">Abandonner</button></p>
  <h2>Ta chaîne</h2><div class="row">${F.chain.map(x => `<span class="tag">${esc(x.name)}</span>`).join('')}</div>`;
  $('#g input').focus({ preventScroll: true });
  if (F.secs) { const end = Date.now() + F.secs * 1000, t = () => { const s = Math.ceil((end - Date.now()) / 1000); if (!$('#fc')) return clearInterval(F.timer); $('#fc').textContent = s + ' s'; if (s <= 0) { clearInterval(F.timer); featMiss('Temps écoulé.'); } }; F.timer = setInterval(t, 250); t(); }
}
function featMiss(m) { F.lives--; F.msg = esc(m); F.lives > 0 ? featDraw() : featEnd(m); }
/* Cherche un morceau commun : d'abord dans les succès de chacun, puis par la recherche */
const topOf = id => dz(`artist/${id}/top`, { limit: 100 }).then(d => d.data || []);
const both = (d, x, y) => { const ids = (d.contributors || []).map(c => c.id); return ids.includes(x) && ids.includes(y); };
async function common(x, y) {
  const [a, b] = await Promise.all([topOf(x.id), topOf(y.id)]), hit = [...a, ...b].find(d => both(d, x.id, y.id));
  if (hit) return hit;
  const r = ((await dz('search', { q: `${x.name} ${y.name}`, limit: 40 })).data || []).filter(d => d.artist.id === x.id || d.artist.id === y.id).slice(0, 10);
  return (await Promise.all(r.map(d => dz('track/' + d.id).catch(() => ({}))))).find(d => both(d, x.id, y.id));
}
acts.ftry = async f => {
  const q = f.get('q').trim(), s = F, cur = s.chain.at(-1); if (!q || s.busy) return;
  s.busy = true; clearInterval(s.timer); $('#fmsg').textContent = 'Vérification…';
  const here = () => F === s && $('#fmsg');
  try {
    const a = await findArtist(q);
    if (!here()) return;
    if (!a) return featMiss(`« ${q} » est introuvable.`);
    if (s.chain.some(x => x.id === a.id)) return featMiss(`${a.name} est déjà dans la chaîne.`);
    const t = await common(cur, a);
    if (!here()) return;
    if (!t) return featMiss(`Aucun morceau trouvé entre ${cur.name} et ${a.name}.`);
    s.chain.push({ id: a.id, name: a.name, img: a.picture_medium }); s.n++; s.msg = `Oui : ${esc(t.title)}`;
    if (s.ia) {
      $('#fmsg').textContent = 'L’ordinateur cherche…';
      const opts = []; (await topOf(a.id)).forEach(d => (d.contributors || []).forEach(c => { if (!s.chain.some(x => x.id === c.id)) opts.push([c, d]); }));
      if (!here()) return;
      if (!opts.length) return featEnd('L’ordinateur ne trouve rien. Tu gagnes !');
      const [c, d] = pickOne(opts); s.chain.push({ id: c.id, name: c.name, img: c.picture_medium }); s.msg += `. L’ordinateur joue ${esc(c.name)} avec ${esc(d.title)}.`;
    }
    featDraw();
  } catch (e) { if (here()) { s.msg = esc(e.message) + ' Réessaie, tu n’as pas perdu de vie.'; featDraw(); } }
  finally { s.busy = false; }
};
const featEnd = acts.fend = m => {
  clearInterval(F.timer); const best = read('arene-feat', 0); if (F.n > best) write('arene-feat', F.n);
  $('#g').innerHTML = `<div class="blind"><p>${esc(m || 'Partie terminée.')}</p><div class="clock">${F.n}</div><p>${F.n > best ? 'Nouveau record !' : 'Record : ' + best}</p><button class="b y" data-act="feat">Rejouer</button></div><h2>Ta chaîne</h2><div class="row">${F.chain.map(x => `<span class="tag">${esc(x.name)}</span>`).join('')}</div>`;
};

/* ===== Une seconde ===== */
let Z = null; const LEN = [1, 2, 4, 7, 12, 20];
acts.sec = () => {
  stop(); screen(`${bar('Une seconde')}<div id="g"><p>Dix titres au hasard, quatre réponses. Tu entends une seconde, puis un peu plus à chaque erreur. Plus tu trouves tôt, plus tu marques.</p>
  <div class="row"><button class="b y" data-act="smix" data-v="rap">Mélange rap français</button><button class="b y" data-act="smix" data-v="all">Mélange tous styles</button></div>
  <h2>Un seul artiste</h2>
  <form class="row" data-form="sgo" style="flex-wrap:nowrap"><input name="q" placeholder="Nom de l’artiste" aria-label="Nom de l’artiste" required><button class="b">Jouer</button></form>
  <div class="row" style="margin-top:12px">${shuffle([...FR, ...WORLD]).slice(0, 14).map(a => `<button class="tag" data-act="sname" data-v="${esc(a)}">${esc(a)}</button>`).join('')}</div></div>`, () => { clearTimeout(Z?.cut); stop(); });
};
acts.sgo = f => acts.sname(f.get('q'));
acts.sname = async q => {
  const r = await load2('Chargement des titres…', async () => { const a = await findArtist(q); return { a, l: a ? own(a, await topOf(a.id)) : [] }; }, () => acts.sname(q));
  if (!r) return;
  secStart(r.a?.name, [r.l]);
};
const uniq2 = l => { const seen = new Set(); return l.filter(t => !seen.has(norm(t.t) || t.t) && seen.add(norm(t.t) || t.t)); };
/* Mélange : les succès de dix artistes tirés au sort */
acts.smix = async v => {
  const who = shuffle(v === 'rap' ? RAP : [...new Set([...RAP, ...FR, ...WORLD])]).slice(0, 14);
  const l = await load2('Chargement des titres…', async () => {
    const lists = await Promise.all(who.map(async n => { try { const a = await findArtist(n); return a ? own(a, (await dz(`artist/${a.id}/top`, { limit: 40 })).data || []) : []; } catch { return []; } }));
    const ok = lists.filter(x => x.length >= 4).slice(0, 10);
    if (!ok.length) throw new Error('Deezer ne répond pas.');
    return ok;
  }, () => acts.smix(v));
  if (l) secStart(v === 'rap' ? 'Mélange rap français' : 'Mélange tous styles', l);
};
/* Les titres jouables d'un artiste : les siens, pas ceux où il est seulement invité */
const own = (a, l) => uniq2(l.filter(d => d.preview && d.artist?.id === a.id).map(d => ({ ...toTrack(d), who: a.name })));
/* lists = une liste de titres par artiste. Les quatre réponses viennent toujours de la même liste. */
function secStart(name, lists) {
  lists = lists.filter(l => l.length >= 4);
  if (!lists.length) { $('#g').innerHTML = '<p>Pas assez de titres pour jouer.</p><button class="b y" data-act="sec">Choisir autre chose</button>'; return; }
  const decks = lists.map(l => shuffle(l)), q = [];
  for (let k = 0; q.length < 10 && decks.some(d => d[k]); k++) shuffle(decks).forEach(d => { if (d[k] && q.length < 10) q.push({ t: d[k], from: d }); });
  Z = { name, mix: lists.length > 1, rounds: q, q: q.map(x => x.t), i: 0, score: 0 }; secNew(); secDraw();
}
function secNew() { const t = Z.q[Z.i]; Z.step = 0; Z.out = []; Z.opts = shuffle([t, ...shuffle(Z.rounds[Z.i].from.filter(x => x.id !== t.id)).slice(0, 3)]); }
function secDraw(m = '') {
  $('#g').innerHTML = `<div class="blind"><p>${esc(Z.name)}, titre ${Z.i + 1} sur ${Z.q.length}. ${Z.score} points</p>${Z.mix ? `<h2 style="margin:12px 0 0">${esc(Z.q[Z.i].who)}</h2>` : ''}<div class="clock">${LEN[Z.step]} s</div><div class="steps">${LEN.map((_, i) => `<i class="${i <= Z.step ? 'on' : ''}"></i>`).join('')}</div>
  <button class="b y" data-act="splay">Écouter</button><p role="status">${esc(m)}</p>
  <div class="ans">${Z.opts.map(o => `<button data-act="sans" data-v="${o.id}" ${Z.out.includes(o.id) ? 'disabled class="ko"' : ''}><b>${esc(o.t)}</b></button>`).join('')}</div>
  <p><button class="b" data-act="smore">${Z.step < LEN.length - 1 ? 'Entendre plus' : 'Donner la réponse'}</button></p></div>`;
}
acts.splay = async () => { const z = Z, n = z.i, st = z.step; clearTimeout(z.cut); if (await play(z.q[z.i]) && z === Z && z.i === n && z.step === st) z.cut = setTimeout(stop, LEN[st] * 1000); };
acts.smore = () => secMiss('');
acts.sans = v => {
  if (+v === Z.q[Z.i].id) return secShow(LEN.length - Z.step);
  Z.out.push(+v);
  if (Z.out.length >= Z.opts.length - 1) { stop(); return secShow(0); }      // il ne reste que la bonne réponse
  secMiss('Ce n’est pas ça.');
};
function secMiss(m) { clearTimeout(Z.cut); stop(); if (++Z.step >= LEN.length) return secShow(0); secDraw(m); acts.splay(); }
function secShow(p) {
  clearTimeout(Z.cut); Z.score += p; const t = Z.q[Z.i], last = Z.i === Z.q.length - 1;
  $('#g').innerHTML = `<div class="blind"><div class="clock">+${p}</div><img class="reveal" src="${esc(t.c)}" alt=""><h2 style="margin-top:0">${esc(t.t)}</h2><p>${esc(t.a)}</p><p>${last ? `Score final : ${Z.score} sur ${Z.q.length * LEN.length}` : `${Z.score} points`}</p><button class="b y" data-act="${last ? 'sec' : 'snext'}">${last ? 'Rejouer' : 'Titre suivant'}</button></div>`;
  play(t);
}
acts.snext = () => { stop(); Z.i++; secNew(); secDraw(); acts.splay(); };

/* ===== Quel son pour… ===== */
const SITU = ['Tu rates ton train à dix secondes près', 'Première soirée de vacances', 'Tu entres dans la pièce et tout le monde se tait', 'Ménage du dimanche, volume à fond', 'Ton téléphone tombe à 1 % loin de chez toi', 'Tu croises ton ancien prof en boîte', 'Route de nuit, tout le monde dort sauf toi', 'Tu viens de démissionner', 'Dernier but à la 90e minute', 'Tu cuisines pour impressionner quelqu’un', 'Le groupe du projet n’a rien fait et c’est pour demain', 'Ton premier salaire tombe', 'Il pleut et tu regardes par la fenêtre du bus', 'Ton voisin fait des travaux à 7 h', 'Tu recroises ton crush du collège', 'Générique de fin du film de ta vie', 'Tu gagnes une dispute sous la douche', 'Entrée des mariés', 'Tu perds au jeu de société et tu le vis mal', 'Dernière chanson de la soirée, les lumières se rallument', 'Tu te prépares pour un entretien', 'Ton plat préféré arrive au restaurant', 'Première neige de l’année', 'Ta voiture refuse de démarrer'];
let Q = null;
acts.situ = () => {
  stop(); screen(`${bar('Quel son pour…')}<div id="g"><form data-form="qgo"><label>Joueurs, séparés par des virgules (8 au maximum)<input name="p" value="${esc(read('arene-players', ''))}" placeholder="Laisse vide pour jouer seul"></label>
  <label style="margin-top:14px">Tes situations, une par ligne (facultatif)<textarea name="s" rows="4">${esc(read('arene-situ', ''))}</textarea></label><p><button class="b y">Jouer</button></p></form></div>`, stop);
};
acts.qgo = f => {
  const p = f.get('p').split(',').map(x => x.trim().slice(0, 20)).filter(Boolean).slice(0, 8), own = f.get('s').split('\n').map(x => x.trim()).filter(Boolean);
  write('arene-players', p.join(', ')); write('arene-situ', own.join('\n'));
  Q = { names: p.length ? p : ['Toi'], pts: (p.length ? p : [0]).map(() => 0), list: [...shuffle(own), ...shuffle(SITU)], i: -1 }; acts.qnext();
};
acts.qnext = () => { stop(); Q.i = (Q.i + 1) % Q.list.length; Q.picks = []; qDraw(); };
function qDraw() {
  const n = Q.picks.length, multi = Q.names.length > 1, head = `<p>Quel son pour…</p><h2 class="ask" style="margin-top:0">${esc(Q.list[Q.i])}</h2>`;
  if (n < Q.names.length) {
    lookup = [];
    $('#g').innerHTML = `${head}${multi ? `<p><b>${esc(Q.names[n])}</b>, choisis ton son en secret.</p>` : ''}<form class="row" data-form="qfind" style="flex-wrap:nowrap"><input name="q" type="search" placeholder="Titre ou artiste" aria-label="Rechercher un titre" required><button class="b y">Chercher</button></form><div id="qr"></div><p><button class="b" data-act="qnext">Autre situation</button></p>`;
    return;
  }
  lookup = Q.picks;
  $('#g').innerHTML = `${head}<ul class="list">${Q.picks.map((t, i) => `<li>${pic(t)}<div class="tx"><b>${esc(t.t)}</b><span>${esc(t.a)}${multi ? ', choisi par ' + esc(Q.names[i]) : ''}</span></div><button class="b sq" data-play="${t.id}"></button>${multi ? `<button class="b" data-act="qwin" data-v="${i}">Élire</button>` : ''}</li>`).join('')}</ul>
  ${multi ? `<p>Écoutez tout, puis élisez ensemble le meilleur choix.</p><ul class="sc">${Q.names.map((x, i) => `<li><span>${esc(x)}</span><b>${Q.pts[i]}</b></li>`).join('')}</ul>` : '<button class="b y" data-act="qnext">Situation suivante</button>'}`;
  markPlay();
}
acts.qfind = async f => {
  const box = $('#qr'); box.innerHTML = '<p class="mute">Recherche…</p>';
  try { const d = await dz('search', { q: f.get('q'), limit: 12 }); if ($('#qr') !== box) return; lookup = (d.data || []).map(x => toTrack(x)); box.innerHTML = lookup.length ? `<ul class="list">${lookup.map(t => item(t, `<button class="b sq" data-play="${t.id}"></button><button class="b" data-act="qpick" data-v="${t.id}">Choisir</button>`)).join('')}</ul>` : '<p>Aucun résultat.</p>'; markPlay(); }
  catch (e) { box.innerHTML = `<p>${esc(e.message)}</p>`; }
};
acts.qpick = id => { stop(); Q.picks.push(lookup.find(t => t.id === +id)); qDraw(); };
acts.qwin = i => { Q.pts[i]++; toast(`Un point pour ${Q.names[i]}`); const n = Q.i; stop(); Q.i = n; acts.qnext(); };

/* ===== Blind test entre amis =====
   L'hôte tient la partie et envoie l'état à tous ; chacun, hôte compris, l'affiche avec roomDraw. */
let R = null;
function roomBlind(g, n, secs) {
  R = { g, secs, q: shuffle(g.tracks).slice(0, n), i: -1, phase: 'lobby', players: new Map() };
  const r = R;
  live = { conns: new Set(), votes: new Map(), status: 'Ouverture du salon…', hello: roomState, refresh: () => { if (R === r && r.phase === 'lobby') roomPush(); },
    recv: (d, c) => { if (R === r) { if (!r.players.has(d.id) && typeof d.name === 'string') c.pid = d.id; roomIn(d.id, d); } }, bye: c => { const p = r.players.get(c.pid); if (p) { p.off = true; roomCheck(); } } };
  screen(`${bar(g.name)}<div class="blind" id="bt"></div>`, () => { clearTimeout(r.timer); R = null; stop(); });
  openRoom(); roomPush();
}
function roomState() {
  const t = R.q[R.i], s = { bt: 1, phase: R.phase, i: R.i, n: R.q.length, secs: R.secs, players: [...R.players].map(([id, p]) => ({ id, name: p.name, score: p.score, done: p.ans !== undefined, pts: p.pts })) };
  if (t && R.phase !== 'end') { s.t = { id: t.id, p: t.p }; s.opts = R.opts.map(o => ({ id: o.id, t: o.t, a: o.a })); }
  if (R.phase === 'rev') { s.right = t.id; s.c = t.c; }
  return s;
}
function roomPush() { if (!R || !live) return; const s = roomState(); send(s); roomDraw(s, a => roomIn(me, a), true); }
function roomIn(id, d) {
  let p = R.players.get(id);
  if (typeof d.name === 'string') { if (!p) { if (R.players.size >= 50) return; R.players.set(id, p = { score: 0, pts: 0 }); } p.name = d.name.trim().slice(0, 20) || 'Anonyme'; p.off = false; return roomPush(); }
  if (!p || R.phase !== 'q' || d.i !== R.i || p.ans !== undefined) return;
  p.ans = d.ans; p.pts = d.ans === R.q[R.i].id ? 100 + Math.round(100 * Math.max(0, 1 - (Date.now() - R.start) / 1000 / R.secs)) : 0; p.score += p.pts;
  roomPush(); roomCheck();
}
function roomCheck() { if (R?.phase === 'q' && [...R.players.values()].every(p => p.off || p.ans !== undefined)) roomReveal(); }
function roomReveal() { clearTimeout(R.timer); R.phase = 'rev'; roomPush(); }
acts.rnext = () => {
  if (!R.players.size) return toast('Entre au moins un pseudo pour commencer.');
  R.i++; R.players.forEach(p => { p.ans = undefined; p.pts = 0; }); const t = R.q[R.i];
  if (!t) { R.phase = 'end'; stop(); return roomPush(); }
  R.opts = shuffle([t, ...shuffle(R.g.tracks.filter(x => x.id !== t.id)).slice(0, 3)]); R.phase = 'q'; R.start = Date.now();
  R.timer = setTimeout(roomReveal, R.secs * 1000 + 500); roomPush();
};
acts.rroom = () => { openRoom(); roomPush(); };
let rk = '', rmine = null, rsend = null, rclock;
function roomDraw(s, out, host) {
  const box = $('#bt'); if (!box) return;
  rsend = out; const mine = s.players.find(p => p.id === me), key = s.phase + s.i, scores = `<ul class="sc">${[...s.players].sort((a, b) => b.score - a.score).map(p => `<li><span>${esc(p.name)}</span><b>${s.phase === 'rev' && p.pts ? `+${+p.pts}, ` : ''}${+p.score}</b></li>`).join('')}</ul>`;
  const go = l => host ? `<button class="b y" data-act="rnext">${l}</button>` : '<p class="mute">L’hôte lance la suite.</p>';
  const join = mine ? '' : `<form class="row" data-form="rname" style="flex-wrap:nowrap"><input name="n" maxlength="20" placeholder="Ton pseudo" aria-label="Ton pseudo" value="${esc($('#bt [name=n]')?.value ?? read('arene-name', ''))}" required><button class="b y">Entrer</button></form>`;
  if (s.phase === 'q' && mine && rk === key && $('#rw')) { $('#rw').textContent = `${s.players.filter(p => p.done).length} réponses sur ${s.players.length}`; return; }
  const isNew = rk !== key; rk = key; clearInterval(rclock);
  if (s.phase === 'lobby') box.innerHTML = `${host ? `<div class="panel" style="text-align:left">${invite('rroom')}</div>` : '<h2>Blind test</h2>'}<p>${join ? 'Choisis ton pseudo pour jouer.' : 'Tu es dans la partie.'}</p>${join}<h2>${s.players.length} joueur${s.players.length > 1 ? 's' : ''}</h2>${scores}${go('Lancer la partie')}`;
  else if (s.phase === 'q') {
    rmine = null; box.innerHTML = `<p>Extrait ${s.i + 1} sur ${s.n}</p><div class="clock">${s.secs}</div>${mine ? `<div class="ans">${s.opts.map(o => `<button data-act="rans" data-v="${+o.id}"><b>${esc(o.t)}</b><small>${esc(o.a)}</small></button>`).join('')}</div>` : join}<p id="rw"></p>`;
    box.dataset.i = s.i; if (isNew) { box._end = Date.now() + s.secs * 1000; play(s.t); }
    rclock = setInterval(() => { const c = $('#bt .clock'); if (!c) return clearInterval(rclock); c.textContent = Math.max(0, Math.ceil((box._end - Date.now()) / 1000)); }, 200);
  } else if (s.phase === 'rev') { const o = s.opts.find(x => x.id === s.right); box.innerHTML = `<p>Extrait ${s.i + 1} sur ${s.n}</p><img class="reveal" src="${esc(s.c)}" alt=""><h2 style="margin-top:0">${esc(o?.t)}</h2><p>${esc(o?.a)}</p>${mine ? `<p><b>${mine.pts ? 'Bien joué !' : 'Raté.'}</b></p>` : join}${scores}${go(s.i + 1 < s.n ? 'Extrait suivant' : 'Voir le classement')}`; }
  else { stop(); box.innerHTML = `<h2>Classement final</h2>${scores}<button class="b y" data-act="home">Retour à l’accueil</button>`; }
}
acts.rname = f => { write('arene-name', f.get('n')); rk = ''; rsend({ name: f.get('n') }); };
acts.rans = (v, b) => { if (rmine !== null) return; rmine = +v; document.querySelectorAll('.ans button').forEach(x => x.disabled = true); b.style.outline = '3px solid var(--win)'; rsend({ i: +$('#bt').dataset.i, ans: +v }); };

/* ===== Démarrage ===== */
function route() { const m = decodeURIComponent(location.hash).match(/^#(salon|obs)=([A-Z0-9]{3,6})$/i); m ? guest(m[2].toUpperCase(), m[1] === 'obs') : acts.home(); }
addEventListener('hashchange', route);
route();
