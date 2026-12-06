'use strict';
/* Team Duel — 2 players, 2 colors, 1 camera. Keep your hand down; first to raise it on GO wins the round.
   First to 3 rounds. Raising early = false start (point to the opponent). */
MC.registerGame({
  id: 'duel', name: 'Team Duel', ar: 'تحدي الفرق', icon: '⚔️', target: 3, duration: 0, players: 2,
  unit: 'rounds', blurb: 'Fastest hand wins — head to head', hideHud: true,
  howto: [['🧍🧍', 'Player 1 stands LEFT, player 2 stands RIGHT', 'اللاعب ١ يسار، اللاعب ٢ يمين'], ['👇', 'Keep your hand DOWN (out of the camera)', 'خلّ يدك تحت (برا الكاميرا)'], ['✋', 'On GO! raise your hand as fast as you can', 'أول ما تظهر GO! ارفع يدك بسرعة'], ['⚠️', 'Too early = point to your opponent · first to 3', 'رفعت بدري؟ النقطة لخصمك · أول من يوصل ٣']],
  fallback: 'Player 1 presses A · Player 2 presses L',

  init(api) {
    this.w = [0, 0]; this.phase = 'clear'; this.k = 0; this.wait = 0; this.msg = ''; this.rt = null; this.score = 0;
    this.clearFor = 0; this.goAt = 0; this.winner = null; this.endText = null; this.idle = 0;
  },
  sides(api) {
    const s = [false, false], i = api.input;
    for (const h of i.hands) if (h.open || h.raised || h.count >= 2) s[h.nx < 0.5 ? 0 : 1] = true;
    if (i.hit('a') || i.hit('A')) s[0] = true;
    if (i.hit('l') || i.hit('L')) s[1] = true;
    if (i.keys.has('a') || i.keys.has('A')) s[0] = true;
    if (i.keys.has('l') || i.keys.has('L')) s[1] = true;
    return s;
  },
  update(api) {
    const s = this.sides(api);
    this.k++;
    // safety: never let an abandoned duel run forever (2 min cap or 3 empty rounds in a row)
    if (this.phase !== 'over' && (api.t > 120 || this.idle >= 3)) {
      this.winner = this.w[0] === this.w[1] ? null : this.w[0] > this.w[1] ? 0 : 1;
      this.phase = 'over'; this.k = 0;
    }
    switch (this.phase) {
      case 'clear': // both hands must be down for 0.5 s
        this.clearFor = s[0] || s[1] ? 0 : this.clearFor + 1;
        if (this.clearFor > 30) { this.phase = 'wait'; this.wait = Math.floor(api.rand(90, 240) * (api.level.id === 'hard' ? 1.4 : 1)); this.k = 0; }
        break;
      case 'wait':
        if (s[0] || s[1]) {
          const cheater = s[0] && s[1] ? -1 : s[0] ? 0 : 1;
          if (cheater === -1) { this.msg = 'Both too early! Again'; this.next(api, null); }
          else { this.msg = `False start by ${this.team(api, cheater).name}!`; this.next(api, 1 - cheater); }
          api.sfx('bad');
        } else if (this.k >= this.wait) { this.phase = 'go'; this.k = 0; this.goAt = performance.now(); api.sfx('go'); }
        break;
      case 'go':
        if (s[0] || s[1]) {
          const w = s[0] && s[1] ? (Math.random() < 0.5 ? 0 : 1) : s[0] ? 0 : 1;
          this.rt = Math.round(performance.now() - this.goAt);
          this.idle = 0;
          this.msg = `${this.team(api, w).name} wins the round! ${this.rt} ms`;
          api.sfx('gold'); api.burst(w ? 750 : 250, 280, this.team(api, w).color, 40, 8);
          this.next(api, w);
        } else if (this.k > 300) { this.idle++; this.msg = 'Nobody moved — again'; this.next(api, null); }
        break;
      case 'show':
        if (this.k > 110) {
          if (this.w[0] >= 3 || this.w[1] >= 3) { this.winner = this.w[0] >= 3 ? 0 : 1; this.phase = 'over'; this.k = 0; }
          else { this.phase = 'clear'; this.clearFor = 0; this.msg = ''; }
        }
        break;
      case 'over':
        if (this.k === 1) { api.sfx('win'); this.endText = this.winner === null ? "It's a draw!" : `${this.team(api, this.winner).name} wins the duel!`; }
        if (this.k > 120) api.end();
        break;
    }
  },
  team(api, i) { return i ? api.team2 : api.team; },
  next(api, w) { if (w !== null) this.w[w]++; this.phase = 'show'; this.k = 0; },
  results(api) {
    return [0, 1].map(i => {
      const t = this.team(api, i), lines = [['Rounds won (' + this.w[i] + ' × 15)', this.w[i] * 15]];
      let pts = this.w[i] * 15;
      if (this.winner === i) { lines.push(['Duel winner 🏆', 25]); pts += 25; }
      if (pts < 10) { lines.push(['Taking part', 10 - pts]); pts = 10; }
      const m = MC.applyMods(pts, lines, api.level.id, t.id);
      return { team: t.id, raw: this.w[i], pts: m.pts, lines: m.lines, label: i ? 'Player 2' : 'Player 1' };
    });
  },
  draw(ctx, api) {
    const { draw } = api, W = MC.W, H = MC.H, A = api.team, B = api.team2;
    draw.bg(ctx, api.t);
    ctx.save(); ctx.globalAlpha = 0.18; ctx.fillStyle = A.color; ctx.fillRect(0, 0, W / 2, H); ctx.fillStyle = B.color; ctx.fillRect(W / 2, 0, W / 2, H); ctx.restore();
    ctx.fillStyle = '#fff'; ctx.fillRect(W / 2 - 2, 0, 4, H);
    [[A, 0, W / 4], [B, 1, W * 3 / 4]].forEach(([t, i, x]) => {
      draw.text(ctx, (i ? 'PLAYER 2 · ' : 'PLAYER 1 · ') + t.name.toUpperCase(), x, 40, 26, t.color, 'center', t.color);
      for (let k = 0; k < 3; k++) { ctx.save(); ctx.beginPath(); ctx.arc(x - 40 + k * 40, 85, 13, 0, 7); ctx.fillStyle = k < this.w[i] ? t.color : 'rgba(255,255,255,.15)'; ctx.shadowBlur = k < this.w[i] ? 14 : 0; ctx.shadowColor = t.color; ctx.fill(); ctx.restore(); }
    });
    const hands = api.input.hands;
    for (const h of hands) { ctx.save(); const x = h.nx * W, y = h.ny * H; ctx.fillStyle = h.nx < 0.5 ? A.color : B.color; ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.arc(x, y, 20, 0, 7); ctx.fill(); ctx.restore(); }
    const mid = H / 2 + 20;
    if (this.phase === 'clear') draw.text(ctx, 'HANDS DOWN 👇', W / 2, mid, 54, '#fff');
    else if (this.phase === 'wait') { draw.text(ctx, 'GET READY…', W / 2, mid, 60, '#ffd23f', 'center', '#ffd23f'); draw.text(ctx, 'استعد', W / 2, mid + 60, 30, '#ffd23f', 'center', '#ffd23f'); }
    else if (this.phase === 'go') { ctx.fillStyle = 'rgba(46,232,107,.25)'; ctx.fillRect(0, 0, W, H); draw.text(ctx, 'GO!', W / 2, mid, 150, '#2ee86b', 'center', '#2ee86b'); }
    else if (this.phase === 'show') draw.text(ctx, this.msg, W / 2, mid, 36, '#fff');
    else if (this.phase === 'over') {
      if (this.winner === null) draw.text(ctx, '🤝 DRAW', W / 2, mid, 70, '#fff');
      else { const t = this.team(api, this.winner); draw.text(ctx, '🏆 ' + t.name.toUpperCase() + ' WINS!', W / 2, mid, 70, t.color, 'center', t.color); }
    }
    draw.text(ctx, 'First to 3 · keyboard: A vs L', W / 2, H - 24, 16, 'rgba(255,255,255,.6)');
  }
});
