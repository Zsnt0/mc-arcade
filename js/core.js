'use strict';
/* MC Arcade core: teams, scoring, storage, screens, game loop, particles, sound. */
const MC = (() => {
  const W = 1000, H = 560, STEP = 1 / 60;
  const TEAMS = [
    { id: 'red', name: 'Red', ar: 'الأحمر', color: '#ff3b5c' },
    { id: 'blue', name: 'Blue', ar: 'الأزرق', color: '#2f8bff' },
    { id: 'green', name: 'Green', ar: 'الأخضر', color: '#2ee86b' },
    { id: 'yellow', name: 'Yellow', ar: 'الأصفر', color: '#ffd23f' }
  ];
  const TEAM = {}; TEAMS.forEach(t => (TEAM[t.id] = t));
  const GAMES = [], G = {};
  const registerGame = g => { GAMES.push(g); G[g.id] = g; };
  const $ = s => document.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------------- storage ---------------- */
  const KEY = 'mcArcade.v1';
  const def = () => ({ rounds: [], pin: 'IPM', happyUntil: 0, mute: false });
  let S = (() => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.rounds)) return Object.assign(def(), s); } catch (e) {} return def(); })();
  if (S.pin === '2026') S.pin = 'IPM'; // old default -> new default
  if (!S.device) { S.device = Math.random().toString(36).slice(2, 7).toUpperCase(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { console.warn(e); } };
  // keep scores in sync if a 2nd window (e.g. scoreboard on a TV) is open on the same laptop
  window.addEventListener('storage', e => { if (e.key === KEY) { try { S = Object.assign(def(), JSON.parse(e.newValue)); refreshAll(); } catch (_) {} } });

  function totals() {
    const t = {}, n = {};
    TEAMS.forEach(x => { t[x.id] = 0; n[x.id] = 0; });
    for (const r of S.rounds) if (t[r.team] !== undefined) { t[r.team] += r.pts; if (r.game !== 'manual') n[r.team]++; }
    return { t, n };
  }
  const LEVELS = [
    { id: 'tutorial', name: 'Tutorial', ar: 'تدريب', mult: 0, speed: 0.65, icon: '🎓' },
    { id: 'easy', name: 'Easy', ar: 'سهل', mult: 1, speed: 0.8, icon: '🟢' },
    { id: 'medium', name: 'Medium', ar: 'متوسط', mult: 1.25, speed: 1, icon: '🟡' },
    { id: 'hard', name: 'Hard', ar: 'صعب', mult: 2, speed: 1.3, icon: '🔴' }
  ];
  const LV = {}; LEVELS.forEach(l => (LV[l.id] = l));
  const lvOf = r => r.level || 'medium'; // rounds saved before levels existed count as medium
  const bestRaw = (gid, lv) => S.rounds.reduce((m, r) => (r.game === gid && (!lv || lvOf(r) === lv) && r.raw > m.raw ? r : m), { raw: 0, team: null });
  const happyActive = () => Date.now() < S.happyUntil;

  /* ---------------- scoring ----------------
     Every game: raw score -> 0..100 points (raw / target), minimum 10 for taking part.
     Bonuses: Perfect (+10), new booth record for that game (+15), first time this team plays this game today (+5).
     Double-points happy hour multiplies the round. */
  function scoreRound(game, team, raw, level) {
    const lines = [];
    const base = Math.round(100 * Math.min(1, raw / game.target));
    let pts = base;
    lines.push([`Round score (${raw} ${game.unit})`, base]);
    if (base < 10) { lines.push(['Taking part', 10 - base]); pts = 10; }
    if (base >= 100) { lines.push(['Perfect 💯', 10]); pts += 10; }
    const best = bestRaw(game.id, level);
    const played = S.rounds.some(r => r.game === game.id && lvOf(r) === level);
    if (played && raw > best.raw) { lines.push([`New ${LV[level].name} record 🏆`, 15]); pts += 15; }
    if (!S.rounds.some(r => r.game === game.id && r.team === team)) { lines.push(['First ' + game.name + ' for your team', 5]); pts += 5; }
    return applyMods(pts, lines, level, team);
  }
  // level multiplier, comeback bonus, then happy hour
  function applyMods(pts, lines, level, team) {
    const L = LV[level] || LV.medium;
    if (L.mult === 0) return { pts: 0, lines: [['🎓 Tutorial: practice round, no points', 0]] };
    if (L.mult !== 1) { const np = Math.round(pts * L.mult); lines.push([`${L.icon} ${L.name} level ×${L.mult}`, np - pts]); pts = np; }
    const cb = comeback();
    if (cb && cb.teams.includes(team)) { const np = Math.round(pts * 1.5); lines.push(['🔥 Comeback bonus ×1.5', np - pts]); pts = np; }
    if (happyActive()) { lines.push(['⚡ Double points', pts]); pts *= 2; }
    return { pts, lines };
  }
  function addRound(team, game, raw, pts, lines, level) {
    S.rounds.push({ t: Date.now(), team, game, raw, pts, lines, level, dev: S.device });
    save();
  }

  /* ---------------- sound ---------------- */
  let actx = null;
  function audio() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    if (actx && actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tone(f, d, type = 'sine', vol = 0.12, when = 0, slide) {
    const a = audio(); if (!a || S.mute) return;
    const t = a.currentTime + when, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + d + 0.02);
  }
  const SFX = {
    good: () => tone(880, 0.08, 'triangle'),
    gold: () => { tone(660, 0.08, 'triangle'); tone(990, 0.1, 'triangle', 0.12, 0.07); tone(1320, 0.14, 'triangle', 0.12, 0.14); },
    bad: () => tone(170, 0.25, 'sawtooth', 0.1, 0, 90),
    jump: () => tone(420, 0.1, 'square', 0.05, 0, 700),
    go: () => tone(1046, 0.3, 'square', 0.1),
    tick: () => tone(600, 0.05, 'square', 0.05),
    cut: () => tone(1600, 0.07, 'sawtooth', 0.05, 0, 400),
    win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.2, 'triangle', 0.12, i * 0.12))
  };
  const sfx = n => { try { SFX[n] && SFX[n](); } catch (e) {} };

  /* ---------------- drawing helpers shared by games ---------------- */
  const draw = {
    gear(ctx, x, y, r, rot, o = {}) {
      const teeth = o.teeth || 10, miss = o.missing ?? -1, ro = r * 1.25;
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.beginPath();
      for (let i = 0; i < teeth; i++) {
        const A = k => ((i + k) / teeth) * Math.PI * 2, R = i === miss ? r : ro;
        const pts = [[A(0), r], [A(0.12), R], [A(0.38), R], [A(0.5), r], [A(0.75), r]];
        pts.forEach(([a, rr], j) => (i === 0 && j === 0 ? ctx.moveTo : ctx.lineTo).call(ctx, Math.cos(a) * rr, Math.sin(a) * rr));
      }
      ctx.closePath();
      ctx.moveTo(r * 0.4, 0); ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2, true);
      if (o.fill) { ctx.fillStyle = o.fill; ctx.fill('evenodd'); }
      if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.lw || 3; ctx.stroke(); }
      ctx.restore();
    },
    bg(ctx, t, scroll = 0) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#09031f'); g.addColorStop(0.55, '#15105a'); g.addColorStop(1, '#09031f');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,255,229,.13)';
      const off = -(scroll % 50);
      ctx.beginPath();
      for (let x = off; x < W; x += 50) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(180,92,255,.16)'; ctx.beginPath();
      for (let y = 0; y < H; y += 50) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();
      draw.gear(ctx, 820, 90, 42, t / 2.5, { stroke: 'rgba(180,92,255,.35)', lw: 4 });
      draw.gear(ctx, 480, 125, 30, -t / 2, { stroke: 'rgba(180,92,255,.3)', lw: 4 });
      draw.gear(ctx, 120, 150, 24, t / 1.8, { stroke: 'rgba(0,255,229,.25)', lw: 3 });
    },
    text(ctx, s, x, y, size = 28, color = '#fff', align = 'center', glow = '#00ffe5') {
      ctx.save(); ctx.font = `bold ${size}px Arial, sans-serif`; ctx.textAlign = align; ctx.textBaseline = 'middle';
      ctx.shadowBlur = 14; ctx.shadowColor = glow; ctx.fillStyle = color; ctx.fillText(s, x, y); ctx.restore();
    }
  };

  /* ---------------- input ---------------- */
  const input = {
    hands: [], hand: null, keys: new Set(), pressed: new Set(),
    ptr: { x: W / 2, y: H / 2, down: false, active: false, t: 0 },
    hit(k) { if (this.pressed.has(k)) { this.pressed.delete(k); return true; } return false; },
    toCanvas(nx, ny) { return { x: clamp((nx - 0.12) / 0.76, 0, 1) * W, y: clamp((ny - 0.1) / 0.75, 0, 1) * H }; }
  };
  addEventListener('keydown', e => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (cur && [' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
    if (!input.keys.has(e.key)) input.pressed.add(e.key);
    input.keys.add(e.key); poke();
    audio();
  });
  addEventListener('keyup', e => input.keys.delete(e.key));

  /* ---------------- screens ---------------- */
  const state = { team: null, team2: null, game: null, level: 'medium' };
  let lastPoke = Date.now();
  const poke = () => { lastPoke = Date.now(); document.body.classList.remove('attract'); };
  ['pointerdown', 'pointermove', 'touchstart'].forEach(ev => addEventListener(ev, poke, { passive: true }));

  function show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    Hand.setPreview(id === 'play');
    document.body.classList.remove('attract');
    document.body.classList.toggle('playing', id === 'play');
    state.screen = id;
    dwellCool = performance.now() + 1500; // no accidental hand clicks right after a screen change
    if (id === 'home') { state.team = state.team2 = state.game = null; state.level = 'medium'; renderBars('#homeBars'); }
    if (id === 'board') renderBoard();
    poke();
  }
  // idle -> back home so the next visitor starts fresh
  setInterval(() => {
    const idle = Date.now() - lastPoke;
    if (!['home', 'play', 'reveal', 'board', 'tv'].includes(state.screen) && idle > 60000 && !$('#staffModal:not(.hidden)')) show('home');
    document.body.classList.toggle('attract', state.screen === 'home' && idle > 25000 && $('#staffModal').classList.contains('hidden'));
    renderHappy();
  }, 1000);

  function teamTile(t, n) {
    return `<button class="team-tile" data-team="${t.id}" style="--c:${t.color}"><span class="num">${n}</span><span class="tname">${t.name}</span><span class="ar">${t.ar}</span></button>`;
  }
  function renderTeamGrid(sel, onPick, exclude) {
    const el = $(sel);
    el.innerHTML = TEAMS.map((t, i) => teamTile(t, i + 1)).join('');
    el.querySelectorAll('.team-tile').forEach(b => {
      if (b.dataset.team === exclude) b.classList.add('dim');
      b.onclick = () => { audio(); sfx('good'); onPick(b.dataset.team); };
    });
  }
  function chip(team) { const t = TEAM[team]; return `<span class="chip" style="--c:${t.color}">● ${t.name} team <span class="ar">${t.ar}</span></span>`; }

  function renderGames() {
    $('#gameTeamChip').innerHTML = chip(state.team);
    $('#gameGrid').innerHTML = GAMES.map((g, i) => {
      const b = bestRaw(g.id);
      const rec = g.players === 2 ? '<span class="rec">Head-to-head</span>' : b.team ? `<span class="rec">🏆 Record ${b.raw} (${LV[lvOf(b)].name}) <i style="background:${TEAM[b.team].color}"></i></span>` : '<span class="rec">No record yet</span>';
      return `<button class="game-card" data-game="${g.id}"><span class="num">${i + 1}</span><span class="gicon">${g.icon}</span><b>${g.name}</b><span class="ar">${g.ar}</span><small>${g.blurb}</small><span class="meta">${g.players === 2 ? '👥 2 players · ' : ''}${g.duration ? g.duration + 's' : 'first to 3'}</span>${rec}</button>`;
    }).join('');
    $('#gameGrid').querySelectorAll('.game-card').forEach(b => (b.onclick = () => { sfx('good'); pickGame(b.dataset.game); }));
  }
  function pickGame(id) {
    state.game = G[id];
    if (state.game.players === 2) {
      $('#p2Hint').innerHTML = `Player 1 is ${chip(state.team)} — Player 2, choose your team:`;
      renderTeamGrid('#teamGrid2', t => { state.team2 = t; howto(); }, state.team);
      show('pickTeam2');
    } else howto();
  }

  let howTimer = null, howN = 10, howWait = 0;
  function howto() {
    const g = state.game;
    Hand.start();
    $('#howIcon').textContent = g.icon;
    $('#howTitle').innerHTML = `${g.name} <span class="ar">${g.ar}</span>`;
    $('#howList').innerHTML = g.howto.map(([i, en, ar]) => `<div class="how-row"><span class="hi">${i}</span><span>${en}<br><span class="ar">${ar}</span></span></div>`).join('');
    $('#howFallback').textContent = '⌨️ No camera? ' + g.fallback;
    $('#howTeams').innerHTML = chip(state.team) + (state.team2 ? ' <b>VS</b> ' + chip(state.team2) : '');
    renderLevels();
    updateCamState();
    show('howto');
    howN = 10; howWait = 0;
    $('#howCount').textContent = '…';
    clearInterval(howTimer);
    howTimer = setInterval(() => {
      if (state.screen !== 'howto') return clearInterval(howTimer);
      // camera check: start counting once a hand is seen (or the camera is unavailable, or after 25 s)
      const ok = performance.now() - Hand.lastSeen < 3000 || Hand.status === 'error' || ++howWait > 25;
      if (!ok) { $('#howCount').textContent = '…'; return; }
      howN--; $('#howCount').textContent = howN; if (howN <= 3 && howN > 0) sfx('tick');
      if (howN <= 0) { clearInterval(howTimer); startRound(); }
    }, 1000);
  }
  function renderLevels() {
    $('#levelRow').innerHTML = LEVELS.map(l => `<button class="lvl${l.id === state.level ? ' on' : ''}" data-lv="${l.id}"><b>${l.icon} ${l.name}</b><span class="ar">${l.ar}</span><small>${l.mult ? '×' + l.mult + ' points' : '0 points · practice'}</small></button>`).join('');
    $('#levelRow').querySelectorAll('.lvl').forEach(b => (b.onclick = e => { e.stopPropagation(); state.level = b.dataset.lv; sfx('tick'); renderLevels(); poke(); howN = Math.max(howN, 6); }));
  }
  function updateCamState() {
    const m = { off: '📷 Camera starting…', camera: '📷 Allow the camera…', loading: '⏳ Loading hand tracking…', ready: '✅ Hand tracking ready', error: '⚠️ ' + (Hand.error || 'no camera') + ' — use keyboard/touch' };
    const el = $('#camState'); if (el) el.textContent = m[Hand.status] || '';
  }
  document.addEventListener('handstatus', updateCamState);

  /* ---------------- game loop ---------------- */
  const canvas = () => $('#c');
  let cur = null, particles = [], shakeAmt = 0, raf = 0;

  function startRound() {
    clearInterval(howTimer);
    const g = state.game, ctx = canvas().getContext('2d');
    particles = []; shakeAmt = 0; input.pressed.clear();
    const level = LV[state.level] || LV.medium;
    const dur = g.duration ? (level.id === 'tutorial' ? Math.min(30, g.duration) : g.duration) : 0;
    const R = cur = { g, ctx, t: 0, timeLeft: dur, dur, level, over: false, acc: 0, last: performance.now() };
    R.api = {
      W, H, ctx, input, sfx, draw, rand, clamp, team: TEAM[state.team], team2: state.team2 && TEAM[state.team2],
      level, lv: level.speed, tutorial: level.id === 'tutorial',
      get t() { return R.t; }, get timeLeft() { return R.timeLeft; },
      end: () => endRound(R),
      burst, float: floatText, shake: a => (shakeAmt = Math.max(shakeAmt, a))
    };
    g.endText = null;
    g.init(R.api);
    show('play');
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }

  function frame(now) {
    const cur = R0(); if (!cur || cur.over) return;
    const dt = Math.min(0.1, (now - cur.last) / 1000);
    cur.last = now; cur.acc += dt;
    let steps = 0;
    while (cur.acc >= STEP && steps < 6 && !cur.over) {
      input.hands = Hand.hands.map(h => ({ ...h, ...input.toCanvas(h.nx, h.ny), tip: input.toCanvas(h.tx, h.ty) }));
      input.hand = input.hands[0] || null;
      cur.g.update(cur.api);
      cur.t += STEP;
      if (cur.dur) { cur.timeLeft -= STEP; if (cur.timeLeft <= 0 && !cur.over) { cur.timeLeft = 0; endRound(cur); } }
      for (const p of particles) { p.x += p.vx; p.y += p.vy; p.vy += p.g; p.life--; }
      particles = particles.filter(p => p.life > 0);
      shakeAmt *= 0.88;
      cur.acc -= STEP; steps++;
      input.pressed.clear();
    }
    if (steps >= 6) cur.acc = 0;
    render(cur);
    if (!cur.over) raf = requestAnimationFrame(frame);
  }

  const R0 = () => cur;
  function render(cur) {
    const { ctx, g } = cur;
    ctx.save();
    if (shakeAmt > 0.5) ctx.translate(rand(-shakeAmt, shakeAmt), rand(-shakeAmt, shakeAmt));
    g.draw(ctx, cur.api);
    for (const p of particles) {
      ctx.globalAlpha = Math.min(1, p.life / 20);
      if (p.text) draw.text(ctx, p.text, p.x, p.y, p.size, p.color, 'center', p.color);
      else { ctx.fillStyle = p.color; ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (!g.hideHud) hud(ctx, cur);
  }
  function hud(ctx, cur) {
    const t = TEAM[state.team];
    ctx.save();
    ctx.fillStyle = 'rgba(9,3,31,.7)'; ctx.fillRect(12, 10, 230, 92);
    ctx.fillStyle = t.color; ctx.fillRect(12, 10, 8, 92);
    draw.text(ctx, t.name.toUpperCase() + ' TEAM', 32, 28, 16, t.color, 'left', t.color);
    draw.text(ctx, (cur.g.unitLabel || 'Score') + ': ' + cur.g.score, 32, 56, 22, '#fff', 'left');
    { const L = cur.level; draw.text(ctx, L.icon + ' ' + L.name.toUpperCase() + (L.mult ? ' ×' + L.mult : ' · PRACTICE'), 32, 92, 14, '#fff', 'left'); }
    if (cur.dur) {
      const tl = Math.ceil(cur.timeLeft);
      draw.text(ctx, '⏱ ' + tl, W - 24, 36, 30, tl <= 10 ? '#ff3b5c' : '#fff', 'right', tl <= 10 ? '#ff3b5c' : '#00ffe5');
      ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(0, H - 6, W, 6);
      ctx.fillStyle = t.color; ctx.fillRect(0, H - 6, W * (cur.timeLeft / cur.dur), 6);
    }
    if (happyActive()) draw.text(ctx, '⚡ DOUBLE POINTS', W / 2, 26, 18, '#ffd23f', 'center', '#ffd23f');
    { const cb = comeback(); if (cb && cb.teams.includes(state.team)) draw.text(ctx, '🔥 COMEBACK ×1.5', W / 2, 52, 18, '#ff8a3d', 'center', '#ff8a3d'); }
    if (cur.g.extraHud) cur.g.extraHud(ctx, cur.api);
    ctx.restore();
  }

  function burst(x, y, color, n = 14, speed = 5) {
    for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), s = rand(1, speed); particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, g: 0.15, life: rand(20, 40), color, size: rand(3, 7) }); }
  }
  function floatText(x, y, text, color = '#fff', size = 26) { particles.push({ x, y, vx: 0, vy: -1.2, g: 0, life: 50, color, size, text }); }

  function abortRound() { if (cur) { cur.over = true; cancelAnimationFrame(raf); cur = null; } show('home'); }

  function endRound(R) {
    if (!R || R !== cur || R.over) return;
    R.over = true;
    cancelAnimationFrame(raf);
    const g = R.g;
    let results;
    if (g.results) results = g.results(R.api);   // custom (duel)
    else { const raw = Math.max(0, Math.round(g.score)); const s = scoreRound(g, state.team, raw, R.level.id); results = [{ team: state.team, raw, ...s }]; }
    const before = totals().t;
    if (R.level.id !== 'tutorial') results.forEach(r => addRound(r.team, g.id, r.raw, r.pts, r.lines, R.level.id));
    g.lastLevel = R.level;
    sfx('win');
    setTimeout(() => { if (cur === R) { cur = null; showResult(g, results, before); } }, 900);
  }

  let resultTimer = null;
  function showResult(g, results, before) {
    $('#resultCard').innerHTML = `<div class="rtitle">${g.icon} ${g.name} · ${g.lastLevel.icon} ${g.lastLevel.name} — ${g.endText ? esc(g.endText) : 'Round over!'}</div>${g.lastLevel.mult ? '' : '<div class="rnote">🎓 Practice round: nothing was added to the scoreboard. Ready? Pick Easy, Medium or Hard!</div>'}` + results.map(r => {
      const t = TEAM[r.team];
      return `<div class="rteam" style="--c:${t.color}">${r.label ? `<div class="rlabel">${esc(r.label)}</div>` : ''}
        <div class="rpts">+${r.pts}<small> pts for ${t.name}</small></div>
        <ul>${r.lines.map(([k, v]) => `<li><span>${esc(k)}</span><b>${v >= 0 ? '+' : ''}${v}</b></li>`).join('')}</ul></div>`;
    }).join('');
    renderBars('#resultBars', before);
    show('result');
    clearTimeout(resultTimer);
    resultTimer = setTimeout(() => { if (state.screen === 'result') show('home'); }, 25000);
  }

  /* ---------------- scoreboards ---------------- */
  function renderBars(sel, before) {
    const { t, n } = totals();
    const max = Math.max(1, ...Object.values(t));
    const order = [...TEAMS].sort((a, b) => t[b.id] - t[a.id]);
    const leader = t[order[0].id] > 0 && t[order[0].id] > t[order[1].id] ? order[0].id : null;
    const el = $(sel); if (!el) return;
    el.innerHTML = TEAMS.map(x => {
      const rank = order.findIndex(o => o.id === x.id) + 1;
      const gain = before ? t[x.id] - before[x.id] : 0;
      return `<div class="bar-row" style="--c:${x.color}">
        <span class="bname">${leader === x.id ? '👑 ' : ''}${x.name} <span class="ar">${x.ar}</span></span>
        <span class="btrack"><span class="bfill" style="width:${(100 * t[x.id]) / max}%"></span></span>
        <span class="bval">${t[x.id]}${gain ? `<small class="gain">+${gain}</small>` : ''}</span>
        <span class="brank">#${rank} · ${n[x.id]} plays</span></div>`;
    }).join('');
  }
  function renderBoard() {
    renderBars('#boardBars');
    $('#boardRecords').innerHTML = '<h3>🏆 Booth records</h3>' + GAMES.filter(g => g.players !== 2).map(g => {
      const b = bestRaw(g.id);
      const per = ['easy', 'medium', 'hard'].map(l => { const x = bestRaw(g.id, l); return `${LV[l].icon} ${x.team ? `<b style="color:${TEAM[x.team].color}">${x.raw}</b>` : '—'}`; }).join(' &nbsp; ');
      return `<div class="recrow">${g.icon} ${g.name}: ${per}</div>`;
    }).join('');
  }
  function renderHappy() {
    const cbEl = $('#cbBanner'); if (cbEl) { const t = cbText(); cbEl.innerHTML = t; cbEl.classList.toggle('hidden', !t); }
    const on = happyActive();
    const el = $('#happyBanner'); if (!el) return;
    el.classList.toggle('hidden', !on);
    if (on) { const s = Math.ceil((S.happyUntil - Date.now()) / 1000); el.querySelector('span').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  }
  function refreshAll() { if (state.screen === 'tv') renderTV(); if (state.screen === 'home') renderBars('#homeBars'); if (state.screen === 'board') renderBoard(); if (!$('#staffModal').classList.contains('hidden')) renderStaff(); }

  /* ---------------- staff dashboard ---------------- */
  // Arabic keyboard layout -> Latin keys, and Arabic/Persian digits -> 0-9, so "IPM" works from any phone keyboard
  const AR_KEYS = { 'ض': 'Q', 'ص': 'W', 'ث': 'E', 'ق': 'R', 'ف': 'T', 'غ': 'Y', 'ع': 'U', 'ه': 'I', 'خ': 'O', 'ح': 'P', 'ش': 'A', 'س': 'S', 'ي': 'D', 'ب': 'F', 'ل': 'G', 'ا': 'H', 'ت': 'J', 'ن': 'K', 'م': 'L', 'ئ': 'Z', 'ء': 'X', 'ؤ': 'C', 'ر': 'V', 'ى': 'N', 'ة': 'M' };
  const normKey = v => String(v).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776).replace(/[؀-ۿ]/g, c => AR_KEYS[c] || c).toUpperCase().trim();
  function openStaff() {
    $('#staffModal').classList.remove('hidden');
    $('#pinView').classList.remove('hidden'); $('#staffView').classList.add('hidden');
    $('#pinInput').value = ''; $('#pinErr').textContent = '';
    if (!matchMedia('(pointer:coarse)').matches) $('#pinInput').focus();
  }
  function buildKeypad() {
    const rows = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
    const el = $('#pinPad');
    el.innerHTML = rows.map(r => `<div class="krow">${[...r].map(k => `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>`).join('') +
      '<div class="krow"><button type="button" data-k="DEL" class="wide">⌫</button><button type="button" data-k="OK" class="wide ok">Enter ✓</button></div>';
    el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.k, inp = $('#pinInput');
      if (k === 'DEL') inp.value = inp.value.slice(0, -1); else if (k === 'OK') $('#pinOk').click(); else { inp.value += k; $('#pinErr').textContent = ''; }
    }));
    if (matchMedia('(pointer:coarse)').matches) $('#pinInput').setAttribute('inputmode', 'none');
  }
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' h ' + (m % 60) + ' m ago'; };
  function renderStaff() {
    const { t, n } = totals();
    const real = S.rounds.filter(r => r.game !== 'manual');
    const totalPts = Object.values(t).reduce((a, b) => a + b, 0);
    const order = [...TEAMS].sort((a, b) => t[b.id] - t[a.id]);
    const lead = t[order[0].id] > 0 ? order[0] : null;
    const gap = lead ? t[order[0].id] - t[order[1].id] : 0;
    const recent = real.filter(r => Date.now() - r.t < 30 * 60000).length;
    const hs = happyActive() ? Math.ceil((S.happyUntil - Date.now()) / 60000) : 0;
    $('#kpis').innerHTML = [
      ['🎮', 'Rounds played', real.length],
      ['⭐', 'Total points', totalPts],
      ['👑', 'Leading', lead ? `<span style="color:${lead.color}">${lead.name}</span> <small>+${gap}</small>` : '—'],
      ['⏱', 'Last 30 min', recent + ' rounds'],
      ['⚡', 'Double points', hs ? hs + ' min left' : 'Off']
    ].map(([i, k, v]) => `<div class="kpi"><span>${i}</span><b>${v}</b><small>${k}</small></div>`).join('');
    const max = Math.max(1, ...Object.values(t));
    $('#teamStats').innerHTML = '<tr><th>Team</th><th>Points</th><th></th><th>Plays</th><th>Avg</th></tr>' + order.map((x, i) =>
      `<tr><td><b style="color:${x.color}">${i + 1}. ${x.name}</b></td><td><b>${t[x.id]}</b></td><td class="tb"><span style="width:${Math.max(0, 100 * t[x.id] / max)}%;background:${x.color}"></span></td><td>${n[x.id]}</td><td>${n[x.id] ? Math.round(t[x.id] / n[x.id]) : 0}</td></tr>`).join('');
    $('#gameStats').innerHTML = '<tr><th>Game</th><th>Plays</th><th>Avg pts</th><th>🟢/🟡/🔴</th><th>Best (Hard)</th></tr>' + GAMES.map(g => {
      const rs = real.filter(r => r.game === g.id), avg = rs.length ? Math.round(rs.reduce((a, r) => a + r.pts, 0) / rs.length) : 0;
      const mix = ['easy', 'medium', 'hard'].map(l => rs.filter(r => lvOf(r) === l).length).join(' / ');
      const bh = bestRaw(g.id, 'hard'), best = g.players === 2 ? '—' : bh.team ? `<b style="color:${TEAM[bh.team].color}">${bh.raw}</b>` : '—';
      return `<tr><td>${g.icon} ${g.name}</td><td>${rs.length}</td><td>${avg}</td><td>${mix}</td><td>${best}</td></tr>`;
    }).join('');
    $('#happyState').textContent = hs ? `On, ${hs} min left` : 'Off';
    { const cb = comeback(); $('#cbState').innerHTML = S.comebackOff ? 'Off' : cb ? cbText().replace('🔥 COMEBACK TIME: ', '') : 'On: next at the top of the hour'; $('#cbToggle').textContent = S.comebackOff ? 'Turn on' : 'Turn off'; }
    $('#muteBtn').textContent = S.mute ? '🔇 Sound: off' : '🔊 Sound: on';
    $('#staffLog').innerHTML = S.rounds.map((r, i) => ({ r, i })).slice(-40).reverse().map(({ r, i }) => {
      const tm = TEAM[r.team], gm = G[r.game], L = LV[lvOf(r)];
      return `<div class="lrow"><span class="lt">${new Date(r.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span><b style="color:${tm?.color}">${tm?.name}</b><span>${r.game === 'manual' ? '✍️ Staff adjust' : (gm?.icon || '') + ' ' + (gm?.name || r.game) + ' ' + L.icon}</span><span class="lp">${r.pts >= 0 ? '+' : ''}${r.pts}</span><button class="del" data-i="${i}" title="Delete this round">✕</button></div>`;
    }).join('') || '<i>No rounds yet</i>';
    $('#staffLog').querySelectorAll('.del').forEach(b => (b.onclick = () => {
      if (b.dataset.armed) { const r = S.rounds.splice(+b.dataset.i, 1)[0]; save(); renderStaff(); msg(`Deleted: ${TEAM[r.team].name} ${r.pts >= 0 ? '+' : ''}${r.pts}`); }
      else { b.dataset.armed = 1; b.textContent = 'Sure?'; b.classList.add('armed'); setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = '✕'; b.classList.remove('armed'); } }, 3000); }
    }));
    $('#staffUpdated').textContent = `Device ${S.device} · ${new Set(S.rounds.map(r => r.dev || S.device)).size} device(s) merged · updated ${new Date().toLocaleTimeString()}`;
  }
  const msg = m => { $('#staffMsg').textContent = m; clearTimeout(msg.t); msg.t = setTimeout(() => ($('#staffMsg').textContent = ''), 5000); };
  /* ---------------- CSV export / import (merge scores from several devices) ---------------- */
  const csvCell = v => { v = String(v ?? ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const roundKey = r => [Math.round(r.t / 1000), r.team, r.game, r.raw, r.pts].join('|'); // same round = same second, team, game, score
  function exportCSV() {
    const rows = [['time', 'team', 'game', 'level', 'raw', 'points', 'device', 'note']].concat(S.rounds.map(r => [
      new Date(r.t).toISOString(), r.team, r.game, r.game === 'manual' ? '' : lvOf(r), r.raw, r.pts, r.dev || S.device,
      r.game === 'manual' ? (r.lines?.[0]?.[0] || 'Staff adjustment') : ''
    ]));
    const { t } = totals();
    rows.push([], ['TOTALS (not imported)']); TEAMS.forEach(x => rows.push([x.name, t[x.id]]));
    const blob = new Blob(['﻿' + rows.map(r => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `mc-arcade-${new Date().toISOString().slice(0, 10)}-device-${S.device}.csv`; a.click();
  }
  function parseCSV(text) {
    const rows = []; let row = [], cell = '', q = false;
    text = text.replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  function importCSV(text) {
    const rows = parseCSV(text);
    const head = (rows[0] || []).map(h => h.trim().toLowerCase());
    const col = n => head.indexOf(n);
    if (col('time') < 0 || col('team') < 0 || col('points') < 0) return { error: 'Not an MC Arcade CSV (missing time/team/points columns)' };
    const have = new Set(S.rounds.map(roundKey));
    let added = 0, dup = 0, bad = 0;
    for (const r of rows.slice(1)) {
      if (!r.length || !r[0] || /^totals/i.test(r[0])) { if (/^totals/i.test(r[0] || '')) break; continue; }
      const t = Date.parse(r[col('time')]), team = (r[col('team')] || '').trim().toLowerCase();
      const pts = parseInt(r[col('points')], 10), raw = parseInt(r[col('raw')] ?? 0, 10) || 0;
      const game = (r[col('game')] || 'manual').trim(), level = col('level') >= 0 ? (r[col('level')] || '').trim() : '';
      if (!isFinite(t) || !TEAM[team] || !Number.isFinite(pts)) { bad++; continue; }
      const round = { t, team, game, raw, pts, level: level || undefined, dev: col('device') >= 0 ? r[col('device')] : 'import',
        lines: [[game === 'manual' ? (r[col('note')] || 'Staff adjustment') : 'Imported from device ' + (col('device') >= 0 ? r[col('device')] : '?'), pts]] };
      const k = roundKey(round);
      if (have.has(k)) { dup++; continue; }
      have.add(k); S.rounds.push(round); added++;
    }
    S.rounds.sort((a, b) => a.t - b.t);
    save();
    return { added, dup, bad };
  }


  /* ---------------- comeback bonus ----------------
     Minutes :00-:05 of every hour, the last-place team gets x1.5 (frozen at the start of the window).
     Staff can turn it off or trigger a 5-minute window manually. */
  function comeback() {
    if (S.comebackOff) return null;
    const now = Date.now();
    if (S.cbManual && now < S.cbManual.until) return S.cbManual;
    const d = new Date();
    if (d.getMinutes() >= 5) return null;
    const key = d.toDateString() + ' ' + d.getHours();
    if (!S.cb || S.cb.key !== key) {
      const teams = lastPlace(); if (!teams) return null;
      S.cb = { key, teams }; save();
    }
    const until = new Date(d); until.setMinutes(5, 0, 0);
    return { teams: S.cb.teams, until: until.getTime() };
  }
  function lastPlace() {
    const { t } = totals(), v = Object.values(t);
    if (!v.some(x => x > 0)) return null;
    const min = Math.min(...v), teams = TEAMS.filter(x => t[x.id] === min).map(x => x.id);
    return teams.length === TEAMS.length ? null : teams;
  }
  const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function cbText() {
    const cb = comeback(); if (!cb) return '';
    return `🔥 COMEBACK TIME: ${cb.teams.map(id => `<span style="color:${TEAM[id].color}">${TEAM[id].name}</span>`).join(' & ')} get ×1.5 points · ${mmss(cb.until - Date.now())}`;
  }

  /* ---------------- hand cursor, wave to play, camera check ---------------- */
  let cx = innerWidth / 2, cy = innerHeight / 2, dwellEl = null, dwellStart = 0, dwellCool = 0, waveHist = [];
  const DWELL = '.team-tile, .game-card, .lvl, .big-btn, #doneBtn';
  function isWave(hs) {
    if (hs.length < 6) return false;
    let dir = 0, ext = hs[0].x, changes = 0;
    for (const p of hs) {
      const d = p.x - ext;
      if (dir === 0) { if (Math.abs(d) > 0.05) { dir = Math.sign(d); ext = p.x; } }
      else if ((dir > 0 && p.x > ext) || (dir < 0 && p.x < ext)) ext = p.x;
      else if (Math.abs(d) > 0.05) { dir = -dir; ext = p.x; changes++; }
    }
    return changes >= 2;
  }
  function drawCamCheck() {
    const cv = $('#ccv'); if (!cv) return;
    const c = cv.getContext('2d'), v = Hand.video;
    c.save(); c.fillStyle = '#09031f'; c.fillRect(0, 0, cv.width, cv.height);
    if (v && v.readyState >= 2) { c.translate(cv.width, 0); c.scale(-1, 1); c.drawImage(v, 0, 0, cv.width, cv.height); }
    c.restore();
    Hand.hands.forEach((h, k) => {
      c.fillStyle = k ? '#ffd23f' : '#00ffe5';
      h.lm.forEach(pt => { c.beginPath(); c.arc((1 - pt.x) * cv.width, pt.y * cv.height, 3, 0, 7); c.fill(); });
    });
    const seen = performance.now() - Hand.lastSeen < 3000;
    const camOk = Hand.status === 'ready', camErr = Hand.status === 'error';
    $('#ccCam').className = camOk ? 'ok' : camErr ? 'bad' : 'wait';
    $('#ccCam').textContent = camOk ? '✅ Camera on' : camErr ? '⚠️ No camera: use the keyboard' : '⏳ Starting camera…';
    $('#ccHand').className = seen ? 'ok' : 'wait';
    $('#ccHand').textContent = seen ? '✅ Hand detected: you are ready!' : '✋ Show your hand to the camera';
    $('#ccHand').style.display = camErr ? 'none' : '';
  }
  function menuLoop(now) {
    requestAnimationFrame(menuLoop);
    const cur = $('#handCursor');
    if (state.screen === 'howto') drawCamCheck();
    const off = state.screen === 'play' || state.screen === 'tv' || !Hand.ready || !$('#staffModal').classList.contains('hidden');
    const h = off ? null : Hand.hands[0];
    if (!h) { cur.classList.add('hidden'); dwellEl = null; waveHist.length = 0; document.querySelectorAll('.hand-hover').forEach(e => e.classList.remove('hand-hover')); return; }
    poke();
    const tx = clamp((h.nx - 0.15) / 0.7, 0, 1) * innerWidth, ty = clamp((h.ny - 0.12) / 0.66, 0, 1) * innerHeight;
    cx += (tx - cx) * 0.35; cy += (ty - cy) * 0.35;
    cur.classList.remove('hidden'); cur.style.transform = `translate(${cx - 26}px, ${cy - 26}px)`;
    if (state.screen === 'home') {
      waveHist.push({ x: h.nx, t: now }); waveHist = waveHist.filter(p => now - p.t < 2000);
      if (isWave(waveHist)) { waveHist = []; sfx('go'); $('#playBtn').click(); return; }
    }
    cur.style.visibility = 'hidden';
    const el = document.elementFromPoint(cx, cy)?.closest(DWELL);
    cur.style.visibility = '';
    document.querySelectorAll('.hand-hover').forEach(e => e !== el && e.classList.remove('hand-hover'));
    if (now < dwellCool || !el) { dwellEl = null; cur.style.setProperty('--p', 0); return; }
    el.classList.add('hand-hover');
    if (el !== dwellEl) { dwellEl = el; dwellStart = now; }
    const pr = Math.min(1, (now - dwellStart) / 1100);
    cur.style.setProperty('--p', pr);
    if (pr >= 1) { el.click(); dwellEl = null; dwellCool = now + 1000; cur.style.setProperty('--p', 0); }
  }
  // idle demo: cycle through the games
  let attI = 0;
  setInterval(() => {
    if (!document.body.classList.contains('attract')) return;
    const g = GAMES[attI++ % GAMES.length];
    $('#attGame').innerHTML = `<span class="ai">${g.icon}</span><b>${g.name}</b><span class="ar">${g.ar}</span><small>${g.blurb}</small>`;
  }, 2500);

  /* ---------------- TV mode (#tv) ---------------- */
  let tvI = 0, tvTimer = null;
  const TV_SLIDES = ['race', 'records', 'latest', 'join'];
  function renderTV() {
    const k = TV_SLIDES[tvI % TV_SLIDES.length], el = $('#tvSlide');
    $('#tvDots').innerHTML = TV_SLIDES.map((_, i) => `<i class="${i === tvI % TV_SLIDES.length ? 'on' : ''}"></i>`).join('');
    $('#tvBanner').innerHTML = (happyActive() ? `⚡ DOUBLE POINTS · ${mmss(S.happyUntil - Date.now())} ` : '') + cbText();
    if (k === 'race') { el.innerHTML = '<h1>🏁 Team race <span class="ar">سباق الفرق</span></h1><div id="tvBars" class="bars big"></div>'; renderBars('#tvBars'); }
    if (k === 'records') {
      el.innerHTML = '<h1>🏆 Booth records <span class="ar">الأرقام القياسية</span></h1><table class="tv-rec"><tr><th></th><th>🟢 Easy</th><th>🟡 Medium</th><th>🔴 Hard</th></tr>' +
        GAMES.filter(g => g.players !== 2).map(g => `<tr><td>${g.icon} ${g.name}</td>${['easy', 'medium', 'hard'].map(l => { const b = bestRaw(g.id, l); return `<td>${b.team ? `<b style="color:${TEAM[b.team].color}">${b.raw}</b>` : '—'}</td>`; }).join('')}</tr>`).join('') + '</table>';
    }
    if (k === 'latest') {
      const rs = S.rounds.filter(r => r.game !== 'manual').slice(-8).reverse();
      el.innerHTML = '<h1>🕒 Latest rounds <span class="ar">آخر الجولات</span></h1><div class="tv-feed">' + (rs.map(r => `<div><b style="color:${TEAM[r.team].color}">● ${TEAM[r.team].name}</b><span>${G[r.game]?.icon || ''} ${G[r.game]?.name || r.game} ${LV[lvOf(r)].icon}</span><b class="pp">+${r.pts}</b><small>${ago(r.t)}</small></div>`).join('') || '<p>No rounds yet: be the first!</p>') + '</div>';
    }
    if (k === 'join') el.innerHTML = '<h1>✋ Come play! <span class="ar">تعال العب!</span></h1><div class="tv-join"><div class="tv-steps"><p>1 · Pick your color</p><p>2 · Wave at the camera</p><p>3 · Win points for your team</p></div><div class="tv-qr"><img src="assets/mc-arcade-qr.png" alt="QR"><small>mc-arcade.vercel.app</small></div></div>';
  }
  function startTV() {
    show('tv'); tvI = 0; renderTV();
    clearInterval(tvTimer);
    let tick = 0;
    tvTimer = setInterval(() => { if (state.screen !== 'tv') return clearInterval(tvTimer); if (++tick % 3 === 0) tvI++; renderTV(); }, 3000);
  }

  /* ---------------- winner reveal ---------------- */
  function reveal() {
    $('#staffModal').classList.add('hidden');
    show('reveal');
    const { t } = totals();
    const max = Math.max(1, ...Object.values(t));
    const order = [...TEAMS].sort((a, b) => t[b.id] - t[a.id]);
    $('#revealWinner').textContent = '';
    $('#revealCols').innerHTML = TEAMS.map(x => `<div class="rcol" style="--c:${x.color}"><div class="rnum" data-v="${t[x.id]}">0</div><div class="rbar"><div class="rfill" data-h="${(100 * t[x.id]) / max}"></div></div><div class="rname">${x.name}<br><span class="ar">${x.ar}</span></div></div>`).join('');
    const start = performance.now(), dur = 5000;
    const step = now => {
      const k = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - k, 3);
      document.querySelectorAll('.rcol').forEach(c => {
        const f = c.querySelector('.rfill'), num = c.querySelector('.rnum');
        f.style.height = f.dataset.h * e + '%'; num.textContent = Math.round(num.dataset.v * e);
      });
      if (k < 1) { if (Math.random() < 0.15) sfx('tick'); requestAnimationFrame(step); }
      else {
        const w = order[0], tie = t[order[0].id] === t[order[1].id];
        $('#revealWinner').innerHTML = tie ? "🤝 It's a tie!" : `🏆 <span style="color:${w.color}">${w.name.toUpperCase()}</span> WINS! <span class="ar">الفريق ${w.ar} هو الفائز</span>`;
        sfx('win'); if (!tie) confetti(w.color);
      }
    };
    requestAnimationFrame(step);
  }
  function confetti(color) {
    const cv = $('#confetti'), cx = cv.getContext('2d');
    cv.width = innerWidth; cv.height = innerHeight;
    const ps = Array.from({ length: 220 }, () => ({ x: rand(0, cv.width), y: rand(-cv.height, 0), vy: rand(2, 6), vx: rand(-1, 1), r: rand(4, 9), c: Math.random() < 0.6 ? color : ['#fff', '#00ffe5', '#b45cff'][Math.floor(rand(0, 3))], a: rand(0, 6) }));
    let frames = 0;
    (function f() {
      cx.clearRect(0, 0, cv.width, cv.height);
      ps.forEach(p => { p.y += p.vy; p.x += p.vx; p.a += 0.1; cx.fillStyle = p.c; cx.save(); cx.translate(p.x, p.y); cx.rotate(p.a); cx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); cx.restore(); if (p.y > cv.height) p.y = -10; });
      if (++frames < 600 && state.screen === 'reveal') requestAnimationFrame(f); else cx.clearRect(0, 0, cv.width, cv.height);
    })();
  }

  /* ---------------- wiring ---------------- */
  function init() {
    $('#playBtn').onclick = () => { audio(); renderTeamGrid('#teamGrid', t => { state.team = t; renderGames(); show('pickGame'); }); show('pickTeam'); };
    $('#boardBtn').onclick = () => show('board');
    document.querySelectorAll('[data-go]').forEach(b => (b.onclick = () => show(b.dataset.go)));
    $('#howStart').onclick = () => { audio(); startRound(); };
    $('#quitBtn').onclick = abortRound;
    $('#againBtn').onclick = () => { renderGames(); state.team2 = null; show('pickGame'); };
    $('#doneBtn').onclick = () => show('home');
    $('#staffBtn').onclick = openStaff;
    $('#staffClose').onclick = () => $('#staffModal').classList.add('hidden');
    $('#pinClose').onclick = () => $('#staffModal').classList.add('hidden');
    buildKeypad();
    const tryPin = () => {
      if (normKey($('#pinInput').value) === normKey(S.pin)) { $('#pinView').classList.add('hidden'); $('#staffView').classList.remove('hidden'); renderStaff(); }
      else { $('#pinErr').textContent = 'Wrong password'; $('#pinInput').value = ''; }
    };
    $('#pinOk').onclick = tryPin;
    $('#pinInput').onkeydown = e => e.key === 'Enter' && tryPin();
    document.querySelectorAll('[data-happy]').forEach(b => (b.onclick = () => {
      const m = +b.dataset.happy; S.happyUntil = m ? Date.now() + m * 60000 : 0; save(); renderStaff(); renderHappy();
      msg(m ? `Double points on for ${m} minutes` : 'Double points off');
    }));
    $('#muteBtn').onclick = () => { S.mute = !S.mute; save(); renderStaff(); };
    $('#exportBtn').onclick = exportCSV;
    $('#importBtn').onclick = () => $('#importFile').click();
    $('#importFile').onchange = async e => {
      const files = [...e.target.files]; e.target.value = '';
      let A = 0, D = 0, B = 0;
      for (const f of files) {
        const r = importCSV(await f.text());
        if (r.error) { msg(`${f.name}: ${r.error}`); return; }
        A += r.added; D += r.dup; B += r.bad;
      }
      renderStaff(); refreshAll();
      msg(`Imported ${A} round${A === 1 ? '' : 's'} from ${files.length} file${files.length === 1 ? '' : 's'}` + (D ? ` · ${D} already here (skipped)` : '') + (B ? ` · ${B} bad rows skipped` : ''));
    };
    $('#revealBtn').onclick = reveal;
    $('#boardOpen').onclick = () => { $('#staffModal').classList.add('hidden'); show('board'); };
    $('#tvOpen').onclick = () => window.open(location.pathname + '#tv', 'mcArcadeTV');
    $('#cbToggle').onclick = () => { S.comebackOff = !S.comebackOff; S.cbManual = null; save(); renderStaff(); renderHappy(); msg('Comeback bonus ' + (S.comebackOff ? 'off' : 'on')); };
    $('#cbNow').onclick = () => { const teams = lastPlace(); if (!teams) return msg('Need some points on the board first'); S.comebackOff = false; S.cbManual = { teams, until: Date.now() + 5 * 60000 }; save(); renderStaff(); renderHappy(); msg('Comeback ×1.5 for ' + teams.map(id => TEAM[id].name).join(' & ') + ' (5 min)'); };
    $('#adjTeam').innerHTML = TEAMS.map(x => `<option value="${x.id}">${x.name}</option>`).join('');
    $('#adjBtn').onclick = () => {
      const v = parseInt(normKey($('#adjPts').value), 10); if (!v) return msg('Enter a number, e.g. 10 or -10');
      const why = $('#adjWhy').value.trim() || 'Staff adjustment';
      addRound($('#adjTeam').value, 'manual', 0, v, [[why, v]]); renderStaff();
      msg(`${TEAM[$('#adjTeam').value].name} ${v > 0 ? '+' : ''}${v} (${why})`); $('#adjWhy').value = '';
    };
    $('#pinSave').onclick = () => { const p = normKey($('#newPin').value); if (p.length >= 3) { S.pin = p; save(); msg('Password changed to ' + p); $('#newPin').value = ''; } else msg('Password must be 3+ characters'); };
    $('#resetBtn').onclick = () => {
      if (normKey($('#resetInput').value) !== 'RESET') { msg('Type RESET first'); return; }
      exportCSV(); // safety copy before wiping
      S.rounds = []; S.happyUntil = 0; save(); $('#resetInput').value = ''; renderStaff(); msg('New day started (backup CSV downloaded)');
    };
    setInterval(() => { if (!$('#staffView').classList.contains('hidden') && !$('#staffModal').classList.contains('hidden') && !document.querySelector('.del.armed') && !document.activeElement.matches('#staffView input, #staffView select')) renderStaff(); }, 15000);
    addEventListener('keydown', e => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); openStaff(); }
      if (e.key === 'Escape') { if (!$('#staffModal').classList.contains('hidden')) $('#staffModal').classList.add('hidden'); else if (state.screen === 'play') abortRound(); else if (state.screen === 'tv') { history.replaceState(null, '', location.pathname); show('home'); } }
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= 4 && state.screen === 'pickTeam') $('#teamGrid').children[n - 1].click();
      if (n >= 1 && n <= 4 && state.screen === 'pickTeam2') $('#teamGrid2').children[n - 1].click();
      if (n >= 1 && n <= GAMES.length && state.screen === 'pickGame') $('#gameGrid').children[n - 1].click();
      if ((e.key === 'Enter' || e.key === ' ') && state.screen === 'home' && document.activeElement === document.body) $('#playBtn').click();
      if ((e.key === 'Enter' || e.key === ' ') && state.screen === 'howto') $('#howStart').click();
    });
    // pointer in canvas space
    const c = canvas();
    const setPtr = (e, down) => {
      const r = c.getBoundingClientRect();
      input.ptr.x = ((e.clientX - r.left) / r.width) * W; input.ptr.y = ((e.clientY - r.top) / r.height) * H;
      if (down !== undefined) input.ptr.down = down;
      input.ptr.active = true; input.ptr.t = performance.now();
    };
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); setPtr(e, true); input.pressed.add('pointer'); audio(); });
    c.addEventListener('pointermove', e => setPtr(e));
    c.addEventListener('pointerup', e => setPtr(e, false));
    c.addEventListener('pointercancel', () => (input.ptr.down = false));
    // TV mode window, otherwise normal booth mode
    const route = () => { if (location.hash === '#tv') startTV(); else if (state.screen === 'tv') show('home'); };
    addEventListener('hashchange', route);
    show('home');
    route();
    renderHappy();
    requestAnimationFrame(menuLoop);
    // booth laptop: start the camera right away so visitors can wave to play (phones/tablets wait for a game)
    if (location.hash !== '#tv' && !matchMedia('(pointer:coarse)').matches) Hand.start();
  }

  return { W, H, TEAMS, TEAM, GAMES, LEVELS, registerGame, init, draw, totals, applyMods, get S() { return S; } };
})();
