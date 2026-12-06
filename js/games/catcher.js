'use strict';
/* Part Catcher — move your hand left/right to catch good parts, dodge defective ones. */
MC.registerGame({
  id: 'catcher', name: 'Part Catcher', ar: 'التقط القطع', icon: '🧺', target: 60, duration: 60,
  unit: 'points', unitLabel: 'Score', players: 1,
  blurb: 'Catch gears & bolts, dodge defects',
  howto: [['✋', 'Move your hand left / right to move the bin', 'حرّك يدك يمين ويسار لتحريك السلة'], ['⚙️', 'Gears & bolts +1 · Golden gear +3', 'الترس والبرغي +١ · الترس الذهبي +٣'], ['💥', 'Red cracked parts −3 — avoid them!', 'القطع الحمراء المكسورة −٣ — تجنّبها'], ['🔥', 'Catch 5 in a row for ×2, 10 for ×3', '٥ متتالية = ×٢ ، ١٠ = ×٣']],
  fallback: 'Move the mouse / drag / ← → keys',

  init(api) {
    this.bin = { x: MC.W / 2, y: 488, w: 150 };
    this.items = []; this.score = 0; this.combo = 0; this.spawnT = 0; this.tx = MC.W / 2; this.lv = api.lv; this.tut = api.tutorial;
  },
  mult() { return Math.min(3, 1 + Math.floor(this.combo / 5)); },
  update(api) {
    const i = api.input, b = this.bin;
    if (i.hand) this.tx = i.hand.x;
    else if (i.ptr.active && performance.now() - i.ptr.t < 3000) this.tx = i.ptr.x;
    if (i.keys.has('ArrowLeft') || i.keys.has('a')) this.tx -= 14;
    if (i.keys.has('ArrowRight') || i.keys.has('d')) this.tx += 14;
    this.tx = api.clamp(this.tx, b.w / 2, MC.W - b.w / 2);
    b.x += (this.tx - b.x) * 0.35;

    const el = api.t; // seconds elapsed
    if (--this.spawnT <= 0) {
      this.spawnT = Math.max(16, 46 - el * 0.55) / this.lv;
      const r = Math.random(), type = r < 0.08 ? 'gold' : r < 0.08 + (this.tut ? 0.08 : Math.min(0.32, 0.16 + el * 0.003) * this.lv) ? 'bad' : Math.random() < 0.5 ? 'gear' : 'bolt';
      this.items.push({ type, x: api.rand(40, MC.W - 40), y: -30, vy: (api.rand(2.6, 3.6) + el * 0.06) * this.lv, rot: 0, vr: api.rand(-0.08, 0.08) });
    }
    for (const it of this.items) {
      it.y += it.vy; it.rot += it.vr;
      if (!it.done && it.y + 18 >= b.y && it.y < b.y + 30 && Math.abs(it.x - b.x) < b.w / 2 + 8) {
        it.done = true;
        if (it.type === 'bad') {
          this.score = Math.max(0, this.score - 3); this.combo = 0;
          api.sfx('bad'); api.shake(9); api.float(it.x, b.y - 30, '−3', '#ff3b5c'); api.burst(it.x, b.y, '#ff3b5c', 16);
        } else {
          this.combo++;
          const v = (it.type === 'gold' ? 3 : 1) * this.mult();
          this.score += v;
          api.sfx(it.type === 'gold' ? 'gold' : 'good');
          api.float(it.x, b.y - 30, '+' + v, it.type === 'gold' ? '#ffd23f' : api.team.color);
          api.burst(it.x, b.y, it.type === 'gold' ? '#ffd23f' : '#00ffe5', 10, 4);
          if (this.combo === 5 || this.combo === 10) api.float(MC.W / 2, 200, 'COMBO ×' + this.mult() + '!', '#ffd23f', 40);
        }
      }
      if (!it.done && it.y > MC.H + 30) { it.done = true; if (it.type !== 'bad') this.combo = 0; }
    }
    this.items = this.items.filter(it => !it.done);
  },
  draw(ctx, api) {
    const { draw } = api;
    draw.bg(ctx, api.t);
    for (const it of this.items) {
      if (it.type === 'gear') draw.gear(ctx, it.x, it.y, 16, it.rot, { fill: '#00d8c8', stroke: '#fff', lw: 1.5 });
      else if (it.type === 'gold') { ctx.save(); ctx.shadowBlur = 20; ctx.shadowColor = '#ffd23f'; draw.gear(ctx, it.x, it.y, 18, it.rot, { fill: '#ffd23f', stroke: '#fff', lw: 1.5 }); ctx.restore(); }
      else if (it.type === 'bolt') {
        ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.rot);
        ctx.fillStyle = '#c9d3e6'; ctx.fillRect(-4, -4, 8, 30);
        ctx.strokeStyle = '#7c86a3'; ctx.lineWidth = 1.5; for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(-4, 2 + k * 4); ctx.lineTo(4, 5 + k * 4); ctx.stroke(); }
        ctx.fillStyle = '#e8eefc'; ctx.beginPath(); for (let k = 0; k < 6; k++) ctx.lineTo(Math.cos(k * Math.PI / 3) * 12, -8 + Math.sin(k * Math.PI / 3) * 7); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else {
        ctx.save(); ctx.shadowBlur = 16; ctx.shadowColor = '#ff3b5c';
        draw.gear(ctx, it.x, it.y, 17, it.rot, { fill: '#7a1026', stroke: '#ff3b5c', lw: 2, missing: 2 });
        ctx.strokeStyle = '#ffd0d8'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(it.x - 12, it.y - 10); ctx.lineTo(it.x - 2, it.y - 2); ctx.lineTo(it.x - 6, it.y + 4); ctx.lineTo(it.x + 10, it.y + 12); ctx.stroke();
        ctx.restore();
      }
    }
    const b = this.bin, c = api.team.color;
    ctx.save(); ctx.shadowBlur = 20; ctx.shadowColor = c;
    ctx.fillStyle = 'rgba(20,10,60,.9)'; ctx.strokeStyle = c; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(b.x - b.w / 2, b.y); ctx.lineTo(b.x + b.w / 2, b.y); ctx.lineTo(b.x + b.w / 2 - 14, b.y + 52); ctx.lineTo(b.x - b.w / 2 + 14, b.y + 52); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    draw.text(ctx, 'MC', b.x, b.y + 27, 20, c, 'center', c);
  },
  extraHud(ctx, api) {
    if (this.mult() > 1) api.draw.text(ctx, '×' + this.mult() + ' COMBO', 260, 42, 24, '#ffd23f', 'left', '#ffd23f');
  }
});
