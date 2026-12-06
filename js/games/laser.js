'use strict';
/* Laser Cutter — swipe your fingertip through flying raw materials. Don't cut the PCBs! */
MC.registerGame({
  id: 'laser', name: 'Laser Cutter', ar: 'قاطع الليزر', icon: '🔪', target: 45, duration: 45,
  unit: 'points', unitLabel: 'Score', players: 1,
  blurb: 'Slice materials with your fingertip',
  howto: [['☝️', 'Your index fingertip is the laser — swipe fast!', 'طرف السبابة هو الليزر — اسحب بسرعة'], ['🪵', 'Steel, wood, acrylic +1 · Filament spool +2', 'الحديد والخشب والأكريلك +١ · بكرة الفلامنت +٢'], ['🟩', "Don't cut the green PCBs: −5", 'لا تقطع اللوحات الخضراء −٥'], ['⚡', '3+ cuts in one swipe = combo bonus', '٣ قطع أو أكثر بسحبة وحدة = بونص']],
  fallback: 'Hold the mouse button / finger and swipe',

  init(api) {
    this.objs = []; this.pieces = []; this.trail = []; this.score = 0;
    this.spawnT = 30; this.prev = null; this.chain = 0; this.chainT = 0; this.flash = 0; this.lv = api.lv; this.tut = api.tutorial;
  },
  blade(api) {
    const i = api.input;
    if (i.ptr.down) return { x: i.ptr.x, y: i.ptr.y };
    if (i.hand) return i.hand.tip;
    return null;
  },
  update(api) {
    const el = api.t;
    if (--this.spawnT <= 0) {
      this.spawnT = Math.max(32, 70 - el * 0.8) / this.lv;
      const n = 1 + Math.floor(Math.random() * (el > 20 ? 3 : 2));
      for (let k = 0; k < n; k++) {
        const r = Math.random(), pcb = this.tut ? 0.08 : Math.min(0.36, (0.14 + el * 0.004) * this.lv);
        const type = r < pcb ? 'pcb' : r < pcb + 0.14 ? 'spool' : ['steel', 'wood', 'acrylic'][Math.floor(Math.random() * 3)];
        const x = api.rand(150, MC.W - 150);
        this.objs.push({ type, x, y: MC.H + 40, vx: (MC.W / 2 - x) * api.rand(0.004, 0.008) * this.lv, vy: -api.rand(14.5, 17.5) * this.lv, rot: 0, vr: api.rand(-0.06, 0.06), r: type === 'spool' ? 30 : 36 });
      }
    }
    for (const o of this.objs) { o.x += o.vx; o.y += o.vy; o.vy += 0.32 * this.lv * this.lv; o.rot += o.vr; }
    for (const p of this.pieces) { p.x += p.vx; p.y += p.vy; p.vy += 0.4; p.rot += p.vr; p.life--; }

    const b = this.blade(api);
    if (b) {
      this.trail.push({ ...b, life: 10 });
      if (this.prev) {
        const dx = b.x - this.prev.x, dy = b.y - this.prev.y, len = Math.hypot(dx, dy);
        if (len > 9) for (const o of this.objs) if (!o.cut && this.segHit(this.prev, b, o)) this.cut(api, o, Math.atan2(dy, dx));
      }
    }
    this.prev = b;
    this.trail.forEach(t => t.life--); this.trail = this.trail.filter(t => t.life > 0);
    if (this.chainT > 0 && --this.chainT === 0) {
      if (this.chain >= 3) { this.score += this.chain; api.float(MC.W / 2, 180, `COMBO ×${this.chain}  +${this.chain}`, '#ffd23f', 40); api.sfx('gold'); }
      this.chain = 0;
    }
    if (this.flash > 0) this.flash--;
    this.objs = this.objs.filter(o => !o.cut && o.y < MC.H + 80);
    this.pieces = this.pieces.filter(p => p.life > 0);
  },
  segHit(a, b, o) {
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, ((o.x - a.x) * dx + (o.y - a.y) * dy) / L));
    return Math.hypot(a.x + t * dx - o.x, a.y + t * dy - o.y) < o.r;
  },
  cut(api, o, ang) {
    o.cut = true;
    const n = { x: -Math.sin(ang), y: Math.cos(ang) };
    [-1, 1].forEach(s => this.pieces.push({ ...o, side: s, ang, vx: o.vx + n.x * 3 * s, vy: o.vy * 0.4 + n.y * 3 * s, vr: 0.08 * s, life: 50 }));
    if (o.type === 'pcb') {
      this.score = Math.max(0, this.score - 5); this.chain = 0; this.chainT = 0; this.flash = 14;
      api.sfx('bad'); api.shake(14); api.float(o.x, o.y - 30, '−5 PCB!', '#ff3b5c', 32); api.burst(o.x, o.y, '#ff3b5c', 24, 7);
      return;
    }
    const v = o.type === 'spool' ? 2 : 1;
    this.score += v; this.chain++; this.chainT = 14;
    api.sfx('cut'); api.float(o.x, o.y - 30, '+' + v, api.team.color); api.burst(o.x, o.y, '#ffb347', 14, 6);
  },
  shape(ctx, type, r) {
    switch (type) {
      case 'steel': {
        const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#e6ecf5'); g.addColorStop(1, '#7d879c');
        ctx.fillStyle = g; ctx.fillRect(-r, -r * 0.7, r * 2, r * 1.4); ctx.fillStyle = '#525b70';
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { ctx.beginPath(); ctx.arc(a * r * 0.75, b * r * 0.45, 3, 0, 7); ctx.fill(); });
        break;
      }
      case 'wood':
        ctx.fillStyle = '#b5773d'; ctx.fillRect(-r, -r * 0.6, r * 2, r * 1.2); ctx.strokeStyle = '#7a4a1f'; ctx.lineWidth = 2;
        for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(-r, k * 8); ctx.bezierCurveTo(-r / 3, k * 8 - 5, r / 3, k * 8 + 5, r, k * 8); ctx.stroke(); }
        break;
      case 'acrylic':
        ctx.fillStyle = 'rgba(0,255,229,.35)'; ctx.strokeStyle = '#9ffff5'; ctx.lineWidth = 2;
        ctx.fillRect(-r, -r * 0.8, r * 2, r * 1.6); ctx.strokeRect(-r, -r * 0.8, r * 2, r * 1.6);
        ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.5); ctx.lineTo(-r * 0.2, -r * 0.5); ctx.stroke();
        break;
      case 'spool':
        ctx.fillStyle = '#b45cff'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
        ctx.strokeStyle = '#e3c4ff'; ctx.lineWidth = 2; for (let k = 0.55; k < 1; k += 0.15) { ctx.beginPath(); ctx.arc(0, 0, r * k, 0, 7); ctx.stroke(); }
        ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(0, 0, r * 0.35, 0, 7); ctx.fill();
        ctx.fillStyle = '#09031f'; ctx.beginPath(); ctx.arc(0, 0, r * 0.15, 0, 7); ctx.fill();
        break;
      case 'pcb':
        ctx.fillStyle = '#0f7a3a'; ctx.fillRect(-r, -r * 0.7, r * 2, r * 1.4);
        ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2; ctx.beginPath();
        ctx.moveTo(-r + 6, -r * 0.4); ctx.lineTo(-6, -r * 0.4); ctx.lineTo(4, r * 0.3); ctx.lineTo(r - 6, r * 0.3); ctx.moveTo(-r + 6, r * 0.45); ctx.lineTo(r * 0.2, r * 0.45); ctx.stroke();
        ctx.fillStyle = '#111'; ctx.fillRect(-12, -10, 24, 16); ctx.fillStyle = '#ccc';
        for (let k = 0; k < 4; k++) { ctx.fillRect(-11 + k * 6, -14, 3, 4); ctx.fillRect(-11 + k * 6, 6, 3, 4); }
        ctx.strokeStyle = '#ff3b5c'; ctx.lineWidth = 3; ctx.strokeRect(-r, -r * 0.7, r * 2, r * 1.4);
        break;
    }
  },
  draw(ctx, api) {
    api.draw.bg(ctx, api.t);
    for (const o of this.objs) {
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.rot);
      if (o.type === 'pcb') { ctx.shadowBlur = 18; ctx.shadowColor = '#ff3b5c'; }
      this.shape(ctx, o.type, o.r); ctx.restore();
    }
    for (const p of this.pieces) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life / 25); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.save(); ctx.rotate(p.ang); ctx.beginPath(); ctx.rect(-80, p.side > 0 ? 0 : -80, 160, 80); ctx.restore(); ctx.clip();
      this.shape(ctx, p.type, p.r); ctx.restore();
    }
    if (this.trail.length > 1) {
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.shadowBlur = 20; ctx.shadowColor = '#ff2a6d';
      for (let k = 1; k < this.trail.length; k++) {
        const a = this.trail[k - 1], b = this.trail[k];
        ctx.strokeStyle = `rgba(255,${120 + k * 12},${160 + k * 8},${k / this.trail.length})`; ctx.lineWidth = 2 + k * 0.9;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.restore();
    }
    const b = this.prev;
    if (b) { ctx.save(); ctx.fillStyle = '#fff'; ctx.shadowBlur = 20; ctx.shadowColor = '#ff2a6d'; ctx.beginPath(); ctx.arc(b.x, b.y, 7, 0, 7); ctx.fill(); ctx.restore(); }
    else api.draw.text(ctx, 'Show your hand ☝️ (or hold the mouse)', MC.W / 2, MC.H - 40, 20, 'rgba(255,255,255,.7)');
    if (this.flash) { ctx.fillStyle = `rgba(255,40,80,${this.flash / 40})`; ctx.fillRect(0, 0, MC.W, MC.H); }
  }
});
