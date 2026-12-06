'use strict';
/* Shared camera + MediaPipe hand tracking for every game.
   Loads MediaPipe from ./vendor (works offline), falls back to the CDN.
   Exposes Hand.hands = [{nx,ny,tx,ty,raised,open,fist,count}] in mirrored, normalized coords. */
const Hand = (() => {
  const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
  const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
  const abs = p => new URL(p, document.baseURI).href;
  const api = { hands: [], status: 'off', ready: false, error: null, lastSeen: 0, start, setPreview, get video() { return video; } };
  let video, tracker, pending, lastVT = -1, preview, overlay, octx, statusEl;

  function buildPreview() {
    if (preview) return;
    preview = document.createElement('div');
    preview.id = 'camPreview';
    preview.className = 'cam-preview hidden';
    const stage = document.createElement('div');
    stage.className = 'cam-stage';
    video = document.createElement('video');
    video.muted = true; video.autoplay = true; video.playsInline = true;
    overlay = document.createElement('canvas');
    overlay.width = 320; overlay.height = 240;
    octx = overlay.getContext('2d');
    statusEl = document.createElement('div');
    statusEl.className = 'cam-status';
    statusEl.textContent = 'Camera off';
    stage.append(video, overlay);
    preview.append(stage, statusEl);
    document.body.append(preview);
  }

  function setStatus(s, text) {
    api.status = s;
    if (statusEl) statusEl.textContent = text;
    document.dispatchEvent(new CustomEvent('handstatus', { detail: { status: s, text } }));
  }

  function setPreview(show) {
    buildPreview();
    preview.classList.toggle('hidden', !show);
  }

  async function loadVision() {
    try {
      const w = await fetch(abs('vendor/wasm/vision_wasm_internal.wasm'), { method: 'HEAD' });
      if (!w.ok) throw new Error('no local wasm');
      const m = await import(abs('vendor/vision_bundle.mjs'));
      return { m, wasm: abs('vendor/wasm') };
    } catch (e) {
      console.warn('Local MediaPipe failed, using CDN', e);
      const m = await import(CDN + '/vision_bundle.mjs');
      return { m, wasm: CDN + '/wasm' };
    }
  }

  function start() {
    if (api.ready) return Promise.resolve();
    if (pending) return pending;
    buildPreview();
    pending = (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('camera needs HTTPS or localhost');
        setStatus('camera', 'Requesting camera…');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 30, max: 30 } },
          audio: false
        });
        video.srcObject = stream;
        await video.play();
        setStatus('loading', 'Loading hand tracking…');
        const { m, wasm } = await loadVision();
        const vision = await m.FilesetResolver.forVisionTasks(wasm);
        const opts = {
          baseOptions: { modelAssetPath: abs('assets/hand_landmarker.task'), delegate: 'GPU' },
          runningMode: 'VIDEO', numHands: 2,
          minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5
        };
        // model: local copy first (offline), then Google's hosted copy
        try { const r = await fetch(opts.baseOptions.modelAssetPath, { method: 'HEAD' }); if (!r.ok) throw 0; }
        catch (_) { opts.baseOptions.modelAssetPath = MODEL_URL; }
        try { tracker = await m.HandLandmarker.createFromOptions(vision, opts); }
        catch (e) { console.warn('GPU unavailable, using CPU', e); opts.baseOptions.delegate = 'CPU'; tracker = await m.HandLandmarker.createFromOptions(vision, opts); }
        api.ready = true;
        setStatus('ready', 'Hand tracking ready ✋');
        requestAnimationFrame(loop);
      } catch (e) {
        console.error(e);
        api.error = e.message || String(e);
        setStatus('error', 'No camera: ' + api.error + ' — keyboard/touch still works');
      } finally { pending = null; }
    })();
    return pending;
  }

  function proc(lm) {
    const up = (t, pip) => lm[pip].y - lm[t].y > 0.035;
    const f = [up(8, 6), up(12, 10), up(16, 14), up(20, 18)];
    const count = f.filter(Boolean).length;
    const ids = [0, 5, 9, 13, 17];
    let px = 0, py = 0;
    for (const i of ids) { px += lm[i].x; py += lm[i].y; }
    return {
      nx: 1 - px / 5, ny: py / 5,          // palm centre (mirrored)
      tx: 1 - lm[8].x, ty: lm[8].y,        // index fingertip (mirrored)
      raised: f[0], open: count >= 3, fist: count === 0, count,
      indexOnly: f[0] && !f[1] && !f[2] && !f[3],
      lm
    };
  }

  function loop(now) {
    requestAnimationFrame(loop);
    if (!tracker || video.readyState < 2 || video.currentTime === lastVT) return;
    lastVT = video.currentTime;
    let res;
    try { res = tracker.detectForVideo(video, now); } catch (e) { console.error(e); return; }
    api.hands = (res.landmarks || []).map(proc);
    if (api.hands.length) api.lastSeen = now;
    if (!preview.classList.contains('hidden')) {
      octx.clearRect(0, 0, 320, 240);
      const cols = ['#00ffe5', '#ffd23f'];
      (res.landmarks || []).forEach((h, k) => {
        octx.fillStyle = cols[k % 2];
        for (const p of h) { octx.beginPath(); octx.arc((1 - p.x) * 320, p.y * 240, 3, 0, 7); octx.fill(); }
      });
      const h0 = api.hands[0];
      statusEl.textContent = !h0 ? 'No hand seen' : h0.open ? 'Open hand ✋' : h0.raised ? 'Finger up ☝️' : h0.fist ? 'Fist ✊' : 'Hand ✓';
    }
  }

  return api;
})();
