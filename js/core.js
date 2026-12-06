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
  const def = () => ({ rounds: [], pin: '2026', happyUntil: 0, mute: false });
  let S = (() => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.rounds)) return Object.assign(def(), s); } catch (e) {} return def(); })();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { console.warn(e); } };
  // keep scores in sync if a 2nd window (e.g. scoreboard on a TV) is open on the same laptop
  window.addEventListener('storage', e => { if (e.key === KEY) { try { S = Object.assign(def(), JSON.parse(e.newValue)); refreshAll(); } catch (_) {} } });

  function totals() {
    const t = {}, n = {};
    TEAMS.forEach(x => { t[x.id] = 0; n[x.id] = 0; });
    for (const r of S.rounds) if (t[r.team] !== undefined) { t[r.team] += r.pts; if (r.game !== 'manual') n[r.team]++; }
    return { t, n };
  }
  const bestRaw = gid => S.rounds.reduce((m, r) => (r.game === gid && r.raw > m.raw ? r : m), { raw: 0, team: null });
  const happyActive = () => Date.now() < S.happyUntil;

  /* ---------------- scoring ----------------
     Every game: raw score -> 0..100 points (raw / target), minimum 10 for taking part.
     Bonuses: Perfect (+10), new booth record for that game (+15), first time this team plays this game today (+5).
     Double-points happy hour multiplies the round. */
  function scoreRound(game, team, raw) {
    const lines = [];
    const base = Math.round(100 * Math.min(1, raw / game.target));
    let pts = base;
    lines.push([`Round score (${raw} ${game.unit})`, base]);
    if (base < 10) { lines.push(['Taking part', 10 - base]); pts = 10; }
    if (base >= 100) { lines.push(['Perfect 💯', 10]); pts += 10; }
    const best = bestRaw(game.id);
    const played = S.rounds.some(r => r.game === game.id);
    if (played && raw > best.raw) { lines.push(['New booth record 🏆', 15]); pts += 15; }
    if (!S.rounds.some(r => r.game === game.id && r.team === team)) { lines.push(['First ' + game.name + ' for your team', 5]); pts += 5; }
    return applyHappy(pts, lines);
  }
  function applyHappy(pts, lines) {
    if (happyActive()) { lines.push(['⚡ Double points', pts]); pts *= 2; }
    return { pts, lines };
  }
  function addRound(team, game, raw, pts, lines) {
    S.rounds.push({ t: Date.now(), team, game, raw, pts, lines });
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
  const state = { team: null, team2: null, game: null };
  let lastPoke = Date.now();
  const poke = () => (lastPoke = Date.now());
  ['pointerdown', 'pointermove', 'touchstart'].forEach(ev => addEventListener(ev, poke, { passive: true }));

  function show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    Hand.setPreview(id === 'howto' || id === 'play');
    document.body.classList.toggle('playing', id === 'play');
    state.screen = id;
    if (id === 'home') { state.team = state.team2 = state.game = null; renderBars('#homeBars'); }
    if (id === 'board') renderBoard();
    poke();
  }
  // idle -> back home so the next visitor starts fresh
  setInterval(() => {
    const idle = Date.now() - lastPoke;
    if (!['home', 'play', 'reveal', 'board'].includes(state.screen) && idle > 60000 && !$('#staffModal:not(.hidden)')) show('home');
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
      const rec = g.players === 2 ? '<span class="rec">Head-to-head</span>' : b.team ? `<span class="rec">🏆 Record ${b.raw} <i style="background:${TEAM[b.team].color}"></i></span>` : '<span class="rec">No record yet</span>';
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

  let howTimer = null;
  function howto() {
    const g = state.game;
    Hand.start();
    $('#howIcon').textContent = g.icon;
    $('#howTitle').innerHTML = `${g.name} <span class="ar">${g.ar}</span>`;
    $('#howList').innerHTML = g.howto.map(([i, en, ar]) => `<div class="how-row"><span class="hi">${i}</span><span>${en}<br><span class="ar">${ar}</span></span></div>`).join('');
    $('#howFallback').textContent = '⌨️ No camera? ' + g.fallback;
    $('#howTeams').innerHTML = chip(state.team) + (state.team2 ? ' <b>VS</b> ' + chip(state.team2) : '');
    updateCamState();
    show('howto');
    let n = 8;
    $('#howCount').textContent = n;
    clearInterval(howTimer);
    howTimer = setInterval(() => {
      if (state.screen !== 'howto') return clearInterval(howTimer);
      // wait for tracking to finish loading (max ~20s) before auto-start
      if (Hand.status === 'loading' || Hand.status === 'camera') { if (n > 3) { $('#howCount').textContent = '…'; return; } }
      n--; $('#howCount').textContent = n; if (n <= 3 && n > 0) sfx('tick');
      if (n <= 0) { clearInterval(howTimer); startRound(); }
    }, 1000);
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
    const R = cur = { g, ctx, t: 0, timeLeft: g.duration || 0, over: false, acc: 0, last: performance.now() };
    R.api = {
      W, H, ctx, input, sfx, draw, rand, clamp, team: TEAM[state.team], team2: state.team2 && TEAM[state.team2],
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
      if (cur.g.duration) { cur.timeLeft -= STEP; if (cur.timeLeft <= 0 && !cur.over) { cur.timeLeft = 0; endRound(cur); } }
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
    ctx.fillStyle = 'rgba(9,3,31,.7)'; ctx.fillRect(12, 10, 230, 64);
    ctx.fillStyle = t.color; ctx.fillRect(12, 10, 8, 64);
    draw.text(ctx, t.name.toUpperCase() + ' TEAM', 32, 28, 16, t.color, 'left', t.color);
    draw.text(ctx, (cur.g.unitLabel || 'Score') + ': ' + cur.g.score, 32, 56, 22, '#fff', 'left');
    if (cur.g.duration) {
      const tl = Math.ceil(cur.timeLeft);
      draw.text(ctx, '⏱ ' + tl, W - 24, 36, 30, tl <= 10 ? '#ff3b5c' : '#fff', 'right', tl <= 10 ? '#ff3b5c' : '#00ffe5');
      ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(0, H - 6, W, 6);
      ctx.fillStyle = t.color; ctx.fillRect(0, H - 6, W * (cur.timeLeft / cur.g.duration), 6);
    }
    if (happyActive()) draw.text(ctx, '⚡ DOUBLE POINTS', W / 2, 26, 18, '#ffd23f', 'center', '#ffd23f');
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
    else { const raw = Math.max(0, Math.round(g.score)); const s = scoreRound(g, state.team, raw); results = [{ team: state.team, raw, ...s }]; }
    const before = totals().t;
    results.forEach(r => addRound(r.team, g.id, r.raw, r.pts, r.lines));
    sfx('win');
    setTimeout(() => { if (cur === R) { cur = null; showResult(g, results, before); } }, 900);
  }

  let resultTimer = null;
  function showResult(g, results, before) {
    $('#resultCard').innerHTML = `<div class="rtitle">${g.icon} ${g.name} — ${g.endText ? esc(g.endText) : 'Round over!'}</div>` + results.map(r => {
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
      return `<div class="recrow">${g.icon} ${g.name}: ${b.team ? `<b style="color:${TEAM[b.team].color}">${b.raw} ${g.unit}</b> (${TEAM[b.team].name})` : '—'}</div>`;
    }).join('');
  }
  function renderHappy() {
    const on = happyActive();
    const el = $('#happyBanner'); if (!el) return;
    el.classList.toggle('hidden', !on);
    if (on) { const s = Math.ceil((S.happyUntil - Date.now()) / 1000); el.querySelector('span').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  }
  function refreshAll() { if (state.screen === 'home') renderBars('#homeBars'); if (state.screen === 'board') renderBoard(); if (!$('#staffModal').classList.contains('hidden')) renderStaff(); }

  /* ---------------- staff panel ---------------- */
  function openStaff() {
    $('#staffModal').classList.remove('hidden');
    $('#pinView').classList.remove('hidden'); $('#staffView').classList.add('hidden');
    $('#pinInput').value = ''; $('#pinErr').textContent = ''; $('#pinInput').focus();
  }
  function renderStaff() {
    const { t, n } = totals();
    $('#staffTotals').innerHTML = '<tr><th>Team</th><th>Plays</th><th>Points</th></tr>' + TEAMS.map(x => `<tr><td style="color:${x.color}">${x.name}</td><td>${n[x.id]}</td><td>${t[x.id]}</td></tr>`).join('');
    $('#happyBtn').textContent = happyActive() ? '⚡ Stop double points' : '⚡ Double points (10 min)';
    $('#muteBtn').textContent = S.mute ? '🔇 Sound off' : '🔊 Sound on';
    $('#staffLog').innerHTML = S.rounds.slice(-25).reverse().map(r => `<div><span>${new Date(r.t).toLocaleTimeString()}</span> <b style="color:${TEAM[r.team]?.color}">${TEAM[r.team]?.name}</b> ${G[r.game]?.name || r.game} raw ${r.raw} → <b>+${r.pts}</b></div>`).join('') || '<i>No rounds yet</i>';
  }
  function exportCSV() {
    const rows = [['time', 'team', 'game', 'raw', 'points']].concat(S.rounds.map(r => [new Date(r.t).toISOString(), r.team, r.game, r.raw, r.pts]));
    const { t } = totals();
    rows.push([], ['TOTALS']); TEAMS.forEach(x => rows.push([x.name, t[x.id]]));
    const blob = new Blob([rows.map(r => r.join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'mc-arcade-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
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
    const tryPin = () => {
      if ($('#pinInput').value === S.pin) { $('#pinView').classList.add('hidden'); $('#staffView').classList.remove('hidden'); renderStaff(); }
      else $('#pinErr').textContent = 'Wrong PIN';
    };
    $('#pinOk').onclick = tryPin;
    $('#pinInput').onkeydown = e => e.key === 'Enter' && tryPin();
    $('#happyBtn').onclick = () => { S.happyUntil = happyActive() ? 0 : Date.now() + 10 * 60000; save(); renderStaff(); renderHappy(); };
    $('#muteBtn').onclick = () => { S.mute = !S.mute; save(); renderStaff(); };
    $('#undoBtn').onclick = () => { const r = S.rounds.pop(); save(); renderStaff(); $('#staffMsg').textContent = r ? `Removed: ${TEAM[r.team].name} +${r.pts}` : 'Nothing to undo'; };
    $('#exportBtn').onclick = exportCSV;
    $('#revealBtn').onclick = reveal;
    $('#adjTeam').innerHTML = TEAMS.map(x => `<option value="${x.id}">${x.name}</option>`).join('');
    $('#adjBtn').onclick = () => {
      const v = parseInt($('#adjPts').value, 10); if (!v) return;
      addRound($('#adjTeam').value, 'manual', 0, v, [['Staff adjustment', v]]); renderStaff();
      $('#staffMsg').textContent = `Adjusted ${TEAM[$('#adjTeam').value].name} by ${v}`;
    };
    $('#pinSave').onclick = () => { const p = $('#newPin').value.trim(); if (p.length >= 4) { S.pin = p; save(); $('#staffMsg').textContent = 'PIN changed'; $('#newPin').value = ''; } else $('#staffMsg').textContent = 'PIN must be 4+ characters'; };
    $('#resetBtn').onclick = () => {
      if ($('#resetInput').value.trim().toUpperCase() !== 'RESET') { $('#staffMsg').textContent = 'Type RESET first'; return; }
      exportCSV(); // safety copy before wiping
      S.rounds = []; S.happyUntil = 0; save(); $('#resetInput').value = ''; renderStaff(); $('#staffMsg').textContent = 'New day started (backup CSV downloaded)';
    };
    addEventListener('keydown', e => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); openStaff(); }
      if (e.key === 'Escape') { if (!$('#staffModal').classList.contains('hidden')) $('#staffModal').classList.add('hidden'); else if (state.screen === 'play') abortRound(); }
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
    show('home');
    renderHappy();
  }

  return { W, H, TEAMS, TEAM, GAMES, registerGame, init, draw, totals, get S() { return S; } };
})();
