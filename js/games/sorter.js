'use strict';
/* Quality Check — inspect each part: hand LEFT = reject, hand RIGHT = accept. */
MC.registerGame({
  id: 'sorter', name: 'Quality Check', ar: 'فحص الجودة', icon: '🔍', target: 40, duration: 60,
  unit: 'points', unitLabel: 'Score', players: 1,
  blurb: 'Accept good parts, reject defects',
  howto: [['👈', 'Defective part? Move your hand LEFT = REJECT', 'القطعة معيبة؟ حرّك يدك يسار = رفض'], ['👉', 'Good part? Move your hand RIGHT = ACCEPT', 'القطعة سليمة؟ حرّك يدك يمين = قبول'], ['✋', 'Bring your hand back to the middle each time', 'رجّع يدك للنص كل مرة'], ['🔥', 'Every 5 correct in a row = +2 bonus', 'كل ٥ صح متتالية = +٢']],
  fallback: '← reject / → accept (keys or tap left/right side)',

  init(api) {
    this.score = 0; this.streak = 0; this.done = 0; this.armed = true; this.zone = 'C';
    this.part = null; this.fly = null; this.lv = api.lv; this.tut = api.tutorial; this.newPart(api);
  },
  newPart(api) {
    const kind = ['gear', 'bolt', 'chip'][Math.floor(Math.random() * 3)];
    const bad = Math.random() < 0.45;
    const defects = { gear: ['missing', 'crack'], bolt: ['bent', 'crack'], chip: ['burnt', 'pin'] }[kind];
    this.part = { kind, bad, defect: bad ? defects[Math.floor(Math.random() * 2)] : null, y: -60, t: 0, limit: Math.round(Math.max(70, 190 - this.done * 5) / this.lv), rot: Math.random() * 6 };
  },
  readZone(api) {
    const i = api.input;
    if (i.hit('ArrowLeft') || i.hit('a')) return 'L!';
    if (i.hit('ArrowRight') || i.hit('d')) return 'R!';
    if (i.hit('pointer')) return i.ptr.x < MC.W / 2 ? 'L!' : 'R!';
    if (i.hand) { const x = i.hand.x / MC.W; return x < 0.33 ? 'L' : x > 0.67 ? 'R' : 'C'; }
    return 'C';
  },
  update(api) {
    const z = this.readZone(api);
    this.zone = z[0];
    if (z === 'C') this.armed = true;
    if (this.fly) {
      const f = this.fly; f.k += 1 / 18;
      if (f.k >= 1) { this.fly = null; this.newPart(api); }
      return;
    }
    const p = this.part;
    if (p.y < 250) { p.y += 18; return; }
    p.t++;
    let choice = null;
    if (z.endsWith('!')) choice = z[0];
    else if (this.armed && z !== 'C') { choice = z; this.armed = false; }
    if (choice) this.judge(api, choice);
    else if (p.t > p.limit) this.judge(api, null);
  },
  judge(api, choice) {
    const p = this.part, correct = choice && ((choice === 'L') === p.bad);
    this.done++;
    if (correct) {
      this.score++; this.streak++;
      api.sfx('good'); api.float(MC.W / 2, 160, '✔ +1', '#2ee86b', 34);
      if (this.streak % 5 === 0) { this.score += 2; api.sfx('gold'); api.float(MC.W / 2, 120, `🔥 ${this.streak} in a row! +2`, '#ffd23f', 30); }
    } else {
      this.streak = 0; api.sfx('bad'); api.shake(8);
      if (choice) { this.score = Math.max(0, this.score - 1); api.float(MC.W / 2, 160, (p.bad ? 'It was DEFECTIVE ' : 'It was GOOD ') + '−1', '#ff3b5c', 28); }
      else api.float(MC.W / 2, 160, 'Too slow!', '#ff3b5c', 30);
    }
    this.fly = { k: 0, to: choice === 'L' ? 120 : choice === 'R' ? MC.W - 120 : MC.W / 2, toY: choice ? 420 : MC.H + 80, correct };
  },
  drawPart(ctx, api, p, x, y, s = 1) {
    const { draw } = api;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    if (p.kind === 'gear') {
      draw.gear(ctx, 0, 0, 62, p.rot, { fill: '#9aa6bf', stroke: '#e8eefc', lw: 3, missing: p.defect === 'missing' ? 3 : -1 });
      if (p.defect === 'crack') { ctx.strokeStyle = '#1a0b2e'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-45, -40); ctx.lineTo(-15, -12); ctx.lineTo(-28, 5); ctx.lineTo(10, 30); ctx.lineTo(4, 48); ctx.stroke(); }
    } else if (p.kind === 'bolt') {
      ctx.rotate(-0.3);
      ctx.fillStyle = '#e8eefc'; ctx.beginPath(); for (let k = 0; k < 6; k++) ctx.lineTo(Math.cos(k * Math.PI / 3) * 40, -80 + Math.sin(k * Math.PI / 3) * 22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c9d3e6';
      if (p.defect === 'bent') { ctx.fillRect(-12, -62, 24, 60); ctx.save(); ctx.translate(0, -4); ctx.rotate(0.6); ctx.fillRect(-12, 0, 24, 70); ctx.restore(); }
      else { ctx.fillRect(-12, -62, 24, 140); ctx.strokeStyle = '#7c86a3'; ctx.lineWidth = 3; for (let k = 0; k < 9; k++) { ctx.beginPath(); ctx.moveTo(-12, -20 + k * 11); ctx.lineTo(12, -14 + k * 11); ctx.stroke(); } }
      if (p.defect === 'crack') { ctx.strokeStyle = '#1a0b2e'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-12, 10); ctx.lineTo(2, 18); ctx.lineTo(-4, 26); ctx.lineTo(12, 34); ctx.stroke(); }
    } else {
      ctx.fillStyle = '#c9d3e6';
      for (let k = 0; k < 5; k++) { if (p.defect === 'pin' && k === 2) continue; ctx.fillRect(-52 + k * 24, -78, 10, 22); ctx.fillRect(-52 + k * 24, 56, 10, 22); }
      ctx.fillStyle = '#1b1b24'; ctx.fillRect(-66, -58, 132, 116); ctx.strokeStyle = '#555'; ctx.lineWidth = 3; ctx.strokeRect(-66, -58, 132, 116);
      ctx.fillStyle = '#888'; ctx.beginPath(); ctx.arc(-46, -38, 7, 0, 7); ctx.fill();
      ctx.fillStyle = '#9aa6bf'; ctx.font = 'bold 20px Arial'; ctx.textAlign = 'center'; ctx.fillText('ESP32', 0, 8);
      if (p.defect === 'burnt') { const g = ctx.createRadialGradient(18, 14, 4, 18, 14, 48); g.addColorStop(0, '#000'); g.addColorStop(0.5, 'rgba(60,20,0,.9)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(-66, -58, 132, 116); }
    }
    ctx.restore();
  },
  draw(ctx, api) {
    const { draw } = api, W = MC.W, H = MC.H;
    draw.bg(ctx, api.t);
    // bins
    const zoneGlow = (x, col, on) => { ctx.save(); ctx.fillStyle = col; ctx.globalAlpha = on ? 0.28 : 0.1; ctx.fillRect(x, 0, W / 3, H); ctx.restore(); };
    zoneGlow(0, '#ff3b5c', this.zone === 'L'); zoneGlow(W * 2 / 3, '#2ee86b', this.zone === 'R');
    draw.text(ctx, '✖ REJECT', 165, 470, 34, '#ff3b5c', 'center', '#ff3b5c'); draw.text(ctx, 'مرفوض', 165, 510, 24, '#ffb3c0', 'center', '#ff3b5c');
    draw.text(ctx, '✔ ACCEPT', W - 165, 470, 34, '#2ee86b', 'center', '#2ee86b'); draw.text(ctx, 'سليم', W - 165, 510, 24, '#b7ffd0', 'center', '#2ee86b');
    // conveyor
    ctx.fillStyle = '#1c1450'; ctx.fillRect(W / 3 + 20, 360, W / 3 - 40, 26); ctx.strokeStyle = '#5b35ff'; ctx.lineWidth = 2; ctx.strokeRect(W / 3 + 20, 360, W / 3 - 40, 26);
    for (let x = W / 3 + 30 + ((api.t * 60) % 30); x < W * 2 / 3 - 20; x += 30) { ctx.beginPath(); ctx.moveTo(x, 362); ctx.lineTo(x - 10, 384); ctx.stroke(); }
    // part
    const p = this.part;
    if (this.fly) {
      const f = this.fly, k = f.k;
      this.drawPart(ctx, api, p, W / 2 + (f.to - W / 2) * k, 250 + (f.toY - 250) * k - Math.sin(k * Math.PI) * 80, 1 - k * 0.5);
      draw.text(ctx, f.correct ? '✔' : '✖', W / 2, 250, 90, f.correct ? '#2ee86b' : '#ff3b5c', 'center', f.correct ? '#2ee86b' : '#ff3b5c');
    } else {
      // inspection ring + timer
      if (p.y >= 250) {
        const k = 1 - p.t / p.limit;
        ctx.save(); ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.arc(W / 2, 250, 112, 0, 7); ctx.stroke();
        ctx.strokeStyle = k > 0.35 ? '#00ffe5' : '#ff3b5c'; ctx.shadowBlur = 12; ctx.shadowColor = ctx.strokeStyle;
        ctx.beginPath(); ctx.arc(W / 2, 250, 112, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke(); ctx.restore();
      }
      this.drawPart(ctx, api, p, W / 2, p.y);
      if (this.tut && p.y >= 250) draw.text(ctx, p.bad ? 'Defective: move LEFT' : 'Good part: move RIGHT', W / 2, 400, 22, p.bad ? '#ff8fa3' : '#b7ffd0', 'center', p.bad ? '#ff3b5c' : '#2ee86b');
    }
    // hand cursor
    const h = api.input.hand;
    if (h) { ctx.save(); ctx.fillStyle = api.team.color; ctx.shadowBlur = 16; ctx.shadowColor = api.team.color; ctx.beginPath(); ctx.arc(h.x, 420, 14, 0, 7); ctx.fill(); ctx.restore(); }
    if (!this.armed && h) draw.text(ctx, '↔ back to the middle', W / 2, 520, 18, 'rgba(255,255,255,.75)');
  },
  extraHud(ctx, api) { if (this.streak >= 2) api.draw.text(ctx, '🔥 ' + this.streak, 270, 42, 24, '#ffd23f', 'left', '#ffd23f'); }
});
