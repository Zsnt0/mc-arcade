'use strict';
/* Gear Runner — Rimas & Raghad's original game, ported to a fixed 60 Hz step
   (same speed on every screen) with fair triangle hitboxes for spikes. */
MC.registerGame({
  id: 'runner', name: 'Gear Runner', ar: 'عدّاء التروس', icon: '🏃', target: 25, duration: 90,
  unit: 'obstacles', unitLabel: 'Passed',
  blurb: 'Jump spikes, blocks & columns', players: 1,
  howto: [['☝️', 'Raise your hand / index finger to JUMP', 'ارفع يدك أو السبابة للقفز'], ['🏛️', 'You can land on top of the columns', 'تقدر تنزل فوق الأعمدة'], ['⏱', 'Survive 90 seconds for a big score', 'اصمد ٩٠ ثانية']],
  fallback: 'Space / ↑ / click / tap to jump',

  init(api) {
    this.groundY = 470; this.bodyH = 35; this.legH = 10;
    this.p = { x: 90, y: this.groundY - 45, w: 35, h: 45, vy: 0, grounded: true };
    this.obs = []; this.score = 0; this.lv = api.lv; this.tut = api.tutorial; this.speed = 4 * api.lv; this.cool = 0; this.dist = 0; this.dead = false;
    this.spawn();
  },
  spawn() {
    const x = MC.W + 20;
    if (this.cool > 0) this.cool--;
    if (Math.random() < 0.33 && this.cool === 0) {
      [[60, 0], [90, 180], [120, 380]].forEach(([h, dx]) => this.obs.push({ type: 'column', x: x + dx, y: this.groundY - h, w: 55, h }));
      this.cool = 2;
    } else if (Math.random() < 0.5) this.obs.push({ type: 'block', x, y: this.groundY - 50, w: 50, h: 50 });
    else this.obs.push({ type: 'spike', x, y: this.groundY - 45, w: 50, h: 45 });
  },
  wantsJump(api) {
    const i = api.input;
    return i.hands.some(h => h.raised || h.open) || i.ptr.down || i.keys.has(' ') || i.keys.has('ArrowUp') || i.keys.has('w');
  },
  jump(api) { if (this.p.grounded) { this.p.vy = -17; this.p.grounded = false; api.sfx('jump'); } },
  update(api) {
    if (this.dead) return;
    const p = this.p;
    p.vy += 0.8; p.y += p.vy; p.grounded = false;
    if (p.y + p.h >= this.groundY) { p.y = this.groundY - p.h; p.vy = 0; p.grounded = true; }
    if (this.wantsJump(api)) this.jump(api);
    for (const o of this.obs) {
      o.x -= this.speed;
      if (!o.passed && o.x + o.w < p.x) { o.passed = true; this.score++; api.float(p.x + 20, p.y - 20, '+1', api.team.color, 20); }
    }
    this.dist += this.speed;
    this.obs = this.obs.filter(o => o.x + o.w > -100);
    const lastX = this.obs.reduce((m, o) => Math.max(m, o.x), 0);
    if (!this.obs.length || lastX < 620) this.spawn();
    if (!this.tut) this.speed += 0.0015 * this.lv;
    this.collide(api);
  },
  spikeHit(o) {
    const p = this.p, m = 4; // small forgiveness
    const a = Math.max(p.x + m, o.x), b = Math.min(p.x + p.w - m, o.x + o.w);
    if (a >= b) return false;
    const cx = o.x + o.w / 2, nearest = cx < a ? a : cx > b ? b : cx;
    const surf = this.groundY - o.h * (1 - Math.abs(nearest - cx) / (o.w / 2));
    return p.y + p.h - m > surf;
  },
  collide(api) {
    const p = this.p;
    for (const o of this.obs) {
      const hit = p.x < o.x + o.w && p.x + p.w > o.x && p.y < o.y + o.h && p.y + p.h > o.y;
      if (!hit) continue;
      if (o.type === 'spike') { if (this.spikeHit(o)) return this.die(api, o); continue; }
      if (o.type === 'column') {
        const prevBottom = p.y + p.h - p.vy;
        if (prevBottom <= o.y + 6 && p.vy >= 0) { p.y = o.y - p.h; p.vy = 0; p.grounded = true; continue; }
      }
      return this.die(api, o);
    }
  },
  die(api, o) {
    if (this.tut) { // tutorial: a hit just removes the obstacle
      this.obs = this.obs.filter(x => x !== o); api.sfx('bad'); api.shake(6);
      api.float(this.p.x + 40, this.p.y - 30, 'Oops! Jump earlier', '#ffd23f', 22); return;
    }
    this.dead = true; this.endText = 'Crashed!';
    api.sfx('bad'); api.shake(12); api.burst(this.p.x + 18, this.p.y + 20, api.team.color, 30, 7);
    setTimeout(() => api.end(), 700);
  },
  draw(ctx, api) {
    const { draw } = api, gy = this.groundY;
    draw.bg(ctx, api.t, this.dist * 0.3);
    ctx.fillStyle = 'rgba(180,92,255,.16)';
    for (let i = 0; i < 8; i++) { const x = ((120 + i * 130 - this.dist * 0.15) % 1100 + 1100) % 1100 - 50; ctx.fillRect(x, 330 - Math.sin(i) * 50, 45, 140); }
    ctx.shadowBlur = 16; ctx.shadowColor = '#b45cff'; ctx.fillStyle = '#b45cff'; ctx.fillRect(0, gy, MC.W, 5);
    ctx.shadowBlur = 0; ctx.strokeStyle = '#00ffe5'; ctx.lineWidth = 2; ctx.beginPath();
    for (let x = 0; x <= MC.W; x += 25) ctx.lineTo(x, gy + 18 + Math.sin((x + this.dist) / 12) * 3);
    ctx.stroke();
    for (const o of this.obs) this['d_' + o.type](ctx, o);
    if (!this.dead) this.drawPlayer(ctx, api);
  },
  drawPlayer(ctx, api) {
    const p = this.p, c = api.team.color, legs = Math.sin(api.t * 30) * 3;
    ctx.save();
    if (!p.grounded) { ctx.translate(p.x + p.w / 2, p.y + 17); ctx.rotate(0.15); ctx.translate(-(p.x + p.w / 2), -(p.y + 17)); }
    ctx.shadowBlur = 18; ctx.shadowColor = c; ctx.fillStyle = c; ctx.fillRect(p.x, p.y, p.w, this.bodyH);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(p.x, p.y, p.w, this.bodyH);
    ctx.shadowBlur = 0; ctx.fillStyle = '#000'; ctx.fillRect(p.x + 8, p.y + 10, 5, 5); ctx.fillRect(p.x + 21, p.y + 10, 5, 5);
    ctx.fillStyle = c; ctx.fillRect(p.x + 5, p.y + this.bodyH, 6, this.legH + legs); ctx.fillRect(p.x + p.w - 11, p.y + this.bodyH, 6, this.legH - legs);
    ctx.restore();
  },
  d_block(ctx, o) {
    ctx.save(); ctx.shadowBlur = 16; ctx.shadowColor = '#b45cff';
    const g = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h); g.addColorStop(0, '#4a0f91'); g.addColorStop(1, '#14072d');
    ctx.fillStyle = g; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = '#00ffe5'; ctx.lineWidth = 3; ctx.strokeRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = '#b45cff'; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(o.x + 8, o.y + 8); ctx.lineTo(o.x + o.w - 8, o.y + o.h - 8); ctx.moveTo(o.x + o.w - 8, o.y + 8); ctx.lineTo(o.x + 8, o.y + o.h - 8); ctx.stroke();
    ctx.restore();
  },
  d_spike(ctx, o) {
    ctx.save(); ctx.shadowBlur = 16; ctx.shadowColor = '#00ffe5'; ctx.fillStyle = '#24104d';
    ctx.beginPath(); ctx.moveTo(o.x, this.groundY); ctx.lineTo(o.x + o.w / 2, this.groundY - o.h); ctx.lineTo(o.x + o.w, this.groundY); ctx.closePath();
    ctx.fill(); ctx.strokeStyle = '#00ffe5'; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
  },
  d_column(ctx, o) {
    const gy = this.groundY;
    ctx.save(); ctx.shadowBlur = 18; ctx.shadowColor = '#b45cff';
    const g = ctx.createLinearGradient(o.x, o.y, o.x, gy); g.addColorStop(0, '#4a0f91'); g.addColorStop(1, '#09031f');
    ctx.fillStyle = g; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = '#00ffe5'; ctx.lineWidth = 3; ctx.strokeRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = '#b45cff'; ctx.fillRect(o.x - 7, o.y, o.w + 14, 8); ctx.fillRect(o.x - 7, gy - 8, o.w + 14, 8);
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(0,255,229,.65)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let y = o.y + 20; y < gy - 12; y += 20) { ctx.moveTo(o.x + 8, y); ctx.lineTo(o.x + o.w - 8, y); }
    ctx.stroke(); ctx.restore();
  }
});
