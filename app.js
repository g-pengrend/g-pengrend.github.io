(() => {
  const params = new URLSearchParams(window.location.search);
  const isScreenshot = params.get('screenshot') === '1';
  const paramP = params.has('p') ? clamp01(parseFloat(params.get('p'))) : null;
  const forceReduced =
    params.get('reducedMotion') === '1' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;

  const scenes = Array.from(document.querySelectorAll('.scene'));
  const topChrome = document.getElementById('top-chrome');
  const chapterRail = document.getElementById('chapter-rail');
  const railDots = Array.from(document.querySelectorAll('.rail-dot[data-jump-scene]'));
  const scrollCue = document.getElementById('scroll-cue');
  const stageLoader = document.getElementById('stage-loader');
  const scrollTrack = document.getElementById('scroll-track');

  // 7 chapters over 1650vh scroll track
  const WINDOWS = [
    { start: 0.000, end: 0.095, enterStart: 0.000, enterEnd: 0.000, exitStart: 0.065, exitEnd: 0.095 },
    { start: 0.065, end: 0.255, enterStart: 0.065, enterEnd: 0.095, exitStart: 0.225, exitEnd: 0.255 },
    { start: 0.225, end: 0.415, enterStart: 0.225, enterEnd: 0.255, exitStart: 0.385, exitEnd: 0.415 },
    { start: 0.385, end: 0.585, enterStart: 0.385, enterEnd: 0.415, exitStart: 0.555, exitEnd: 0.585 },
    { start: 0.555, end: 0.735, enterStart: 0.555, enterEnd: 0.585, exitStart: 0.705, exitEnd: 0.735 },
    { start: 0.705, end: 0.940, enterStart: 0.705, enterEnd: 0.735, exitStart: 0.895, exitEnd: 0.940 },
    { start: 0.895, end: 1.000, enterStart: 0.895, enterEnd: 0.940, exitStart: 1.000, exitEnd: 1.000 }
  ];

  const CHAPTER_STOPS = [0.00, 0.165, 0.325, 0.490, 0.645, 0.810, 0.980];

  const STAGE_STATUS_TEXT = {
    1: ['1. Plain Prompt', '2. Words Fly to .docx', '3. Word .docx Ready'],
    2: ['1. Island Overview', '2. Zooming East Hub', '3. Visit & Gate Plan'],
    3: ['1. Card Scan', '2. De-Materialize', '3. Email Studio Ready'],
    4: ['1. Guest Capture', '2. Live AI Morph', '3. Print + QR Output'],
    5: ['1. Query Profile', '2. 2-Hop Traversal', '3. Ranked Map Matches']
  };

  let pointerX = 0;
  let pointerY = 0;
  let targetPtrX = 0;
  let targetPtrY = 0;
  let currentP = paramP !== null ? paramP : 0;

  // Spatial Graph & 4D Studio video state
  const studioVideo = document.getElementById('studio-video');
  const graphVideo = document.getElementById('graph-video');
  const btnGraphPlay = document.getElementById('btn-graph-play');
  const graphPhasePill = document.getElementById('graph-phase-pill');
  const graphPhaseDetail = document.getElementById('graph-phase-detail');
  let graphAutoPlay = false;
  let pendingGraphTargetTime = null;
  let graphBlobReady = false;
  let graphBlobPromise = null;

  function ensureGraphBlobSeekable() {
    if (!graphVideo || graphBlobReady) return graphBlobPromise || Promise.resolve();
    if (graphBlobPromise) return graphBlobPromise;

    const rawSrc = graphVideo.getAttribute('src') || './assets/media/graph-traversal.mp4';
    graphBlobPromise = fetch(rawSrc)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => new Promise((resolve) => {
        if (graphAutoPlay) {
          URL.revokeObjectURL(URL.createObjectURL(blob));
          graphBlobReady = true;
          resolve();
          return;
        }
        const blobUrl = URL.createObjectURL(blob);
        const finish = () => {
          graphBlobReady = true;
          resolve();
        };
        const t = setTimeout(finish, 5000);
        graphVideo.addEventListener('loadeddata', () => {
          clearTimeout(t);
          finish();
        }, { once: true });
        graphVideo.src = blobUrl;
        graphVideo.load();
      }))
      .catch(() => {
        graphBlobReady = true;
      });
    return graphBlobPromise;
  }

  function mapGraphTime(m, dur) {
    const d = Number.isFinite(dur) && dur > 1 ? dur : 16.55;
    const x = clamp01(m);
    if (x <= 0.25) return (x / 0.25) * 1.4;
    if (x <= 0.68) return 1.4 + ((x - 0.25) / 0.43) * 6.4;
    const endT = Math.min(d - 0.2, 15.8);
    return 7.8 + ((x - 0.68) / 0.32) * Math.max(0.5, endT - 7.8);
  }

  // Pre-seeded deterministic particle table for LeadFlow Canvas 2D dissolve
  const LF_PARTICLES = Array.from({ length: 170 }, (_, i) => {
    const s1 = Math.sin(i * 12.9898 + 1.23) * 43758.5453;
    const s2 = Math.sin(i * 78.233 + 4.56) * 24634.6345;
    const s3 = Math.sin(i * 45.164 + 7.89) * 19283.7465;
    const rx = s1 - Math.floor(s1);
    const ry = s2 - Math.floor(s2);
    const rz = s3 - Math.floor(s3);
    return {
      nx: rx,
      ny: ry,
      size: 1.8 + rz * 2.4,
      emerald: i % 3 !== 0,
      txBias: (rx < 0.5 ? -1 : 1) * (0.45 + rz * 0.7),
      tyBias: (ry < 0.5 ? -1 : 1) * (0.35 + (1 - rz) * 0.65),
      swirl: (rz - 0.5) * 44
    };
  });

  function clamp01(v) {
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  }

  function scrollToProgress(pTarget) {
    const maxScroll = Math.max(1, scrollTrack.offsetHeight - window.innerHeight);
    const targetY = Math.round(clamp01(pTarget) * maxScroll);
    const dist = Math.abs(targetY - window.scrollY);
    const useSmooth = !forceReduced && !isScreenshot && dist <= window.innerHeight * 2.5;
    window.scrollTo({
      top: targetY,
      behavior: useSmooth ? 'smooth' : 'auto'
    });
  }

  function getScrollProgress() {
    if (isScreenshot && paramP !== null) return paramP;
    const maxScroll = Math.max(1, scrollTrack.offsetHeight - window.innerHeight);
    return clamp01(window.scrollY / maxScroll);
  }

  function switchStageTab(stageEl, tabName) {
    if (!stageEl || !tabName) return;
    stageEl.querySelectorAll('.stage-tab[data-stage-tab]').forEach((tab) => {
      const match = tab.getAttribute('data-stage-tab') === tabName;
      tab.classList.toggle('is-active', match);
      tab.setAttribute('aria-selected', match ? 'true' : 'false');
    });
    stageEl.querySelectorAll('.stage-pane[data-pane]').forEach((pane) => {
      const match = pane.getAttribute('data-pane') === tabName;
      pane.classList.toggle('is-visible', match);
    });
    if (stageEl.dataset.morph === 'graph' && tabName !== 'morph' && graphAutoPlay) {
      setGraphAutoPlay(false);
    }
    if (tabName === 'morph') {
      requestAnimationFrame(() => render(getScrollProgress()));
    }
  }

  function setGraphAutoPlay(playing) {
    graphAutoPlay = playing;
    if (btnGraphPlay) {
      btnGraphPlay.classList.toggle('is-playing', playing);
      btnGraphPlay.textContent = playing ? 'Scroll Scrub' : 'Play 1x Clip';
    }
    if (!graphVideo) return;
    if (playing) {
      graphVideo.loop = true;
      graphVideo.play().catch(() => {});
    } else {
      graphVideo.pause();
    }
  }

  function updateEliteFlip(sceneEl, stage, m) {
    const wordProg = forceReduced ? (m >= 0.34 ? 1 : 0) : smoothstep(0.18, 0.48, m);
    stage.style.setProperty('--wordProg', wordProg.toFixed(3));

    const viewport = sceneEl.querySelector('.elite-physics-viewport');
    const paper = sceneEl.querySelector('.word-paper');
    if (!viewport || !paper) return;

    const morphPane = viewport.querySelector('.stage-pane[data-pane="morph"]');
    if (morphPane && !morphPane.classList.contains('is-visible')) return;

    // Fade supporting Word sublines & table shortly after headings begin landing
    const bodyProg = forceReduced ? (m >= 0.68 ? 1 : 0) : smoothstep(0.54, 0.82, m);
    paper.querySelectorAll('.word-doc-sub, .word-bullets, .word-doc-table, .word-sign-line, .word-date-field, .word-ready-tag').forEach((el) => {
      el.style.opacity = bodyProg.toFixed(3);
    });

    const vpRect = viewport.getBoundingClientRect();
    if (vpRect.width < 10 || vpRect.height < 10) return;
    const scaleX = vpRect.width / Math.max(1, viewport.offsetWidth);
    const scaleY = vpRect.height / Math.max(1, viewport.offsetHeight);

    const starts = [0.28, 0.345, 0.41, 0.475];
    const span = 0.24;

    for (let i = 0; i < 4; i++) {
      const id = String(i + 1);
      const src = viewport.querySelector(`.flip-src[data-flip-id="${id}"]`);
      const dst = viewport.querySelector(`.flip-dst[data-flip-dst="${id}"]`);
      const fly = viewport.querySelector(`.flip-fly[data-flip-fly="${id}"]`);
      if (!src || !dst || !fly) continue;

      const u = forceReduced
        ? (m >= 0.68 ? 1 : 0)
        : smoothstep(starts[i], starts[i] + span, m);

      if (u <= 0.01) {
        src.style.opacity = '1';
        dst.style.opacity = '0.06';
        dst.removeAttribute('data-landed');
        fly.style.opacity = '0';
        continue;
      }

      if (u >= 0.96) {
        src.style.opacity = '0.42';
        dst.style.opacity = '1';
        dst.setAttribute('data-landed', '1');
        fly.style.opacity = '0';
        continue;
      }

      src.style.opacity = lerp(1, 0.42, clamp01(u * 2)).toFixed(3);
      dst.style.opacity = '0.12';
      dst.removeAttribute('data-landed');

      const sr = src.getBoundingClientRect();
      const dr = dst.getBoundingClientRect();
      const sx = (sr.left + sr.width * 0.5 - vpRect.left) / scaleX;
      const sy = (sr.top + sr.height * 0.5 - vpRect.top) / scaleY;
      const dx = (dr.left + dr.width * 0.5 - vpRect.left) / scaleX;
      const dy = (dr.top + dr.height * 0.5 - vpRect.top) / scaleY;

      const arcDir = i % 2 === 0 ? 32 : -32;
      const cxCtrl = (sx + dx) * 0.5 + arcDir;
      const cyCtrl = (sy + dy) * 0.5 - 10;

      const inv = 1 - u;
      const x = inv * inv * sx + 2 * inv * u * cxCtrl + u * u * dx;
      const y = inv * inv * sy + 2 * inv * u * cyCtrl + u * u * dy;

      const fw = fly.offsetWidth || sr.width;
      const fh = fly.offsetHeight || sr.height;
      const pillAlpha = (1 - smoothstep(0.65, 0.96, u)) * 0.95;
      const flyScale = lerp(1.04, 0.94, u);

      fly.style.opacity = '1';
      fly.style.background = `rgba(56, 189, 248, ${pillAlpha.toFixed(3)})`;
      fly.style.boxShadow = pillAlpha > 0.15
        ? `0 8px 22px rgba(56, 189, 248, ${(pillAlpha * 0.45).toFixed(3)})`
        : 'none';
      fly.style.color = u > 0.78 ? '#0F172A' : '#070B14';
      fly.style.transform = `translate3d(${(x - fw * 0.5).toFixed(1)}px, ${(y - fh * 0.5).toFixed(1)}px, 0) scale(${flyScale.toFixed(3)})`;
    }
  }

  function updateInternTrackMap(sceneEl, stage, m) {
    const vp = sceneEl.querySelector('.map-viewport');
    const inner = document.getElementById('map-canvas-inner');
    if (!vp || !inner) return;

    const vpW = vp.clientWidth;
    const vpH = vp.clientHeight;
    if (vpW < 10 || vpH < 10) return;

    const ratio = 1617 / 598;
    const w = Math.max(vpW, vpH * ratio);
    const h = w / ratio;
    inner.style.width = `${w.toFixed(1)}px`;
    inner.style.height = `${h.toFixed(1)}px`;

    const zoomT = forceReduced ? (m >= 0.34 ? 1 : 0) : smoothstep(0.18, 0.68, m);
    const s = lerp(1.0, 1.82, zoomT);

    // East Zone 7 cluster exact coordinates on cropped 1617x598 map2
    const pinX = 0.6605 * w;
    const pinY = 0.6564 * h;

    const tx0 = Math.max(vpW - w, Math.min(0, vpW * 0.5 - w * 0.54));
    const ty0 = (vpH - h) * 0.5;
    const tx1 = vpW * 0.5 - s * pinX;
    const ty1 = vpH * 0.36 - s * pinY;

    const tx = lerp(tx0, tx1, zoomT);
    const ty = lerp(ty0, ty1, zoomT);

    inner.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${s.toFixed(3)})`;
    stage.style.setProperty('--pinInv', (1 / s).toFixed(3));
  }

  function updateLeadFlowDissolve(sceneEl, stage, m) {
    const scanT = forceReduced ? 1 : Math.min(1, m / 0.34);
    const scanPct = 6 + scanT * 88;
    const scanOp = forceReduced
      ? (m < 0.34 ? 1 : 0)
      : smoothstep(0.01, 0.08, m) * (1 - smoothstep(0.56, 0.64, m));

    const rotMix = forceReduced ? 0 : 1 - smoothstep(0.02, 0.28, m);
    const rotY = -9 * rotMix;
    const rotX = 5 * rotMix;

    const dissolveFrac = forceReduced
      ? (m >= 0.34 ? 1 : 0)
      : smoothstep(0.24, 0.58, m);

    const burst = forceReduced
      ? (m >= 0.34 && m < 0.68 ? 1 : 0)
      : smoothstep(0.28, 0.50, m) * (1 - smoothstep(0.66, 0.80, m));

    const emailOp = forceReduced ? (m >= 0.68 ? 1 : 0) : smoothstep(0.68, 0.86, m);
    const wireDash = Math.round((1 - burst) * 140);

    stage.style.setProperty('--scan', `${scanPct.toFixed(1)}%`);
    stage.style.setProperty('--scanOp', scanOp.toFixed(3));
    stage.style.setProperty('--cardRotY', `${rotY.toFixed(2)}deg`);
    stage.style.setProperty('--cardRotX', `${rotX.toFixed(2)}deg`);
    stage.style.setProperty('--dissolveClip', `${(dissolveFrac * 100).toFixed(1)}%`);
    stage.style.setProperty('--burst', burst.toFixed(3));
    stage.style.setProperty('--emailOp', emailOp.toFixed(3));
    stage.style.setProperty('--wireDash', String(wireDash));

    // Deterministic Canvas 2D particles along dissolve front
    const canvas = document.getElementById('lf-particle-canvas');
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (cw < 10 || ch < 10) return;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    if (forceReduced || dissolveFrac <= 0.02 || emailOp >= 0.98) return;

    const cardW = Math.min(cw * 0.74, 430);
    const cardH = Math.min(ch * 0.48, 200);
    const cardLeft = cw * 0.5 - cardW * 0.5;
    const cardTop = ch * 0.48 - cardH * 0.5;
    const band = 0.42;

    for (let i = 0; i < LF_PARTICLES.length; i++) {
      const pt = LF_PARTICLES[i];
      const delta = dissolveFrac - pt.ny;
      if (delta < 0 || delta > band) continue;

      const age = delta / band;
      const alpha = Math.sin(age * Math.PI) * (1 - emailOp * 0.95);
      if (alpha <= 0.02) continue;

      const x0 = cardLeft + pt.nx * cardW;
      const y0 = cardTop + pt.ny * cardH;
      const px = x0 + pt.txBias * cw * 0.24 * age + Math.sin(age * Math.PI) * pt.swirl;
      const py = y0 + pt.tyBias * ch * 0.28 * age - Math.sin(age * Math.PI) * 18;

      ctx.globalAlpha = clamp01(alpha);
      ctx.fillStyle = pt.emerald ? '#34D399' : '#38BDF8';
      ctx.beginPath();
      ctx.arc(px, py, pt.size * (1 - age * 0.35), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function updateStudioTrio(sceneEl, m) {
    const activeCard = m < 0.34 ? 0 : m < 0.68 ? 1 : 2;
    sceneEl.querySelectorAll('.studio-card').forEach((card, ci) => {
      card.classList.toggle('is-spotlight', ci === activeCard);
    });
  }

  function updateGraphVideoStage(m) {
    if (graphPhasePill && graphPhaseDetail) {
      if (m < 0.24) {
        graphPhasePill.textContent = '1. Query Profile';
        graphPhasePill.className = 'm-pill m-pill-cyan';
        graphPhaseDetail.textContent = 'Financial Analyst · 10 km One-North Radius';
      } else if (m < 0.66) {
        graphPhasePill.textContent = '2. 2-Hop GraphSAGE Traversal';
        graphPhasePill.className = 'm-pill m-pill-emerald';
        graphPhaseDetail.textContent = '25,610 Nodes · 79.4M GraphSAGE Edges';
      } else {
        graphPhasePill.textContent = '3. Ranked Spatial Pins';
        graphPhasePill.className = 'm-pill m-pill-emerald';
        graphPhaseDetail.textContent = 'Top Matches & Affinity Decomposition';
      }
    }

    if (!graphVideo || graphAutoPlay) return;
    if (!graphVideo.paused) graphVideo.pause();
    if (!graphBlobReady) ensureGraphBlobSeekable();

    const dur = Number.isFinite(graphVideo.duration) && graphVideo.duration > 1 ? graphVideo.duration : 16.55;
    const targetTime = mapGraphTime(m, dur);

    if (graphBlobReady && graphVideo.readyState >= 2 && !graphVideo.seeking) {
      if (Math.abs(graphVideo.currentTime - targetTime) > 0.06) {
        try {
          graphVideo.currentTime = targetTime;
        } catch (_) {}
      }
      pendingGraphTargetTime = null;
    } else {
      pendingGraphTargetTime = targetTime;
    }
  }

  function updateMorphStage(sceneEl, idx, p, w) {
    const stage = sceneEl.querySelector('.morph-stage');
    if (!stage) return;

    const m = clamp01((p - w.enterEnd) / Math.max(0.001, w.exitStart - w.enterEnd));
    let w1 = 1 - smoothstep(0.24, 0.40, m);
    let w2 = smoothstep(0.24, 0.40, m) * (1 - smoothstep(0.60, 0.76, m));
    let w3 = smoothstep(0.60, 0.76, m);

    if (forceReduced) {
      if (m < 0.34) { w1 = 1; w2 = 0; w3 = 0; }
      else if (m < 0.68) { w1 = 0; w2 = 1; w3 = 0; }
      else { w1 = 0; w2 = 0; w3 = 1; }
    }

    stage.style.setProperty('--m', m.toFixed(3));
    stage.style.setProperty('--m1', w1.toFixed(3));
    stage.style.setProperty('--m2', w2.toFixed(3));
    stage.style.setProperty('--m3', w3.toFixed(3));

    const activeIdx = m < 0.34 ? 0 : m < 0.68 ? 1 : 2;
    const statusEl = stage.querySelector('[data-status-el]');
    if (statusEl && STAGE_STATUS_TEXT[idx]) {
      statusEl.textContent = STAGE_STATUS_TEXT[idx][activeIdx];
    }

    stage.querySelectorAll('.morph-step-btn').forEach((b, bi) => {
      b.classList.toggle('is-current', bi === activeIdx);
    });

    if (idx === 1) {
      updateEliteFlip(sceneEl, stage, m);
    } else if (idx === 2) {
      updateInternTrackMap(sceneEl, stage, m);
    } else if (idx === 3) {
      updateLeadFlowDissolve(sceneEl, stage, m);
    } else if (idx === 4) {
      updateStudioTrio(sceneEl, m);
    } else if (idx === 5) {
      updateGraphVideoStage(m);
    }
  }

  function applyScene(sceneEl, idx, p) {
    const w = WINDOWS[idx];
    const active =
      idx === 0
        ? p < w.exitEnd
        : idx === WINDOWS.length - 1
          ? p >= w.enterStart
          : p >= w.enterStart && p < w.exitEnd;

    if (!active) {
      sceneEl.classList.remove('is-active');
      sceneEl.style.visibility = 'hidden';
      sceneEl.style.opacity = '0';
      sceneEl.style.transform = '';
      sceneEl.style.zIndex = '-1';
      if (idx === 4 && studioVideo && !studioVideo.paused) studioVideo.pause();
      if (idx === 5 && graphAutoPlay) setGraphAutoPlay(false);
      return;
    }

    sceneEl.classList.add('is-active');
    sceneEl.style.visibility = 'visible';
    sceneEl.style.zIndex = String(10 + idx);
    if (idx === 4 && studioVideo) {
      if (studioVideo.preload !== 'auto') studioVideo.preload = 'auto';
      if (!forceReduced && studioVideo.paused) studioVideo.play().catch(() => {});
    }

    const motion = forceReduced ? 0 : 1;
    let sceneOpacity = 1;
    let sceneScale = 1;

    if (idx > 0 && p >= w.enterStart && p < w.enterEnd) {
      const tIn = smoothstep(w.enterStart, w.enterEnd, p);
      sceneOpacity = tIn;
      sceneScale = 1 - motion * (1 - tIn) * 0.05;
    } else if (idx < WINDOWS.length - 1 && p >= w.exitStart && p < w.exitEnd) {
      const tOut = smoothstep(w.exitStart, w.exitEnd, p);
      sceneOpacity = 1 - tOut;
      sceneScale = 1 + motion * tOut * 0.06;
    }

    sceneEl.style.opacity = sceneOpacity.toFixed(3);
    sceneEl.style.transform = `scale(${sceneScale.toFixed(4)})`;

    const localP = clamp01((p - w.start) / Math.max(0.001, w.end - w.start));
    const px = motion * pointerX;
    const py = motion * pointerY;

    const bg = sceneEl.querySelector('.layer-scene');
    const mid = sceneEl.querySelector('.layer-mid');
    const near = sceneEl.querySelector('.layer-near');

    if (idx === 0) {
      const coverT = smoothstep(0.0, w.exitEnd, p);
      if (bg) {
        const sBg = 1.08 + motion * coverT * 0.16;
        bg.style.transform = `translate3d(${(px * 0.6).toFixed(2)}%, ${(py * 0.45).toFixed(2)}%, 0) scale(${sBg.toFixed(3)})`;
      }
      if (mid) {
        const tyMid = motion * coverT * 14.0;
        const sMid = 1.04 + motion * coverT * 0.14;
        mid.style.transform = `translate3d(${(px * -1.1).toFixed(2)}%, ${(tyMid + py * -0.8).toFixed(2)}%, 0) scale(${sMid.toFixed(3)})`;
      }
      if (near) {
        const txNear = motion * coverT * -16.0;
        const sNear = 1.04 + motion * coverT * 0.40;
        near.style.transform = `translate3d(${(txNear + px * -2.2).toFixed(2)}%, ${(py * -1.4).toFixed(2)}%, 0) scale(${sNear.toFixed(3)})`;
        const blurPx = motion * coverT * 4.0;
        near.style.filter = blurPx > 0.25 ? `blur(${blurPx.toFixed(1)}px)` : 'none';
      }
      const coverPocket = sceneEl.querySelector('.cover-pocket');
      if (coverPocket) {
        const fade = 1 - smoothstep(0.02, 0.085, p);
        const driftY = motion * (coverT * -110);
        const titleScale = 1 + motion * coverT * 0.06;
        coverPocket.style.opacity = fade.toFixed(3);
        coverPocket.style.transform = `translate3d(${(px * -0.45).toFixed(2)}%, ${driftY.toFixed(1)}px, 0) scale(${titleScale.toFixed(3)})`;
      }
      if (scrollCue) {
        scrollCue.style.opacity = (1 - smoothstep(0.005, 0.025, p)).toFixed(3);
      }
      return;
    }

    if (bg) {
      const tx = motion * ((localP - 0.5) * -2.4) + px * 0.6;
      const ty = motion * ((localP - 0.5) * -1.4) + py * 0.45;
      bg.style.transform = `translate3d(${tx.toFixed(2)}%, ${ty.toFixed(2)}%, 0) scale(1.08)`;
    }

    if (mid) {
      const tx = motion * ((localP - 0.5) * -4.0) + px * -1.1;
      const ty = motion * ((localP - 0.5) * -2.4) + py * -0.8;
      mid.style.transform = `translate3d(${tx.toFixed(2)}%, ${ty.toFixed(2)}%, 0) scale(1.05)`;
    }

    if (near) {
      let anchorOffsetX = 0;
      if (near.classList.contains('layer-tuck-right')) anchorOffsetX = 12.0;
      if (near.classList.contains('layer-tuck-left')) anchorOffsetX = -11.0;
      let driftX = motion * ((localP - 0.5) * -5.2) + px * -2.0;
      if (near.classList.contains('layer-anchor-left')) driftX = Math.min(0.6, driftX);
      else if (near.classList.contains('layer-anchor-right')) driftX = Math.max(-0.6, driftX);
      const driftY = motion * ((localP - 0.5) * -3.0) + py * -1.2;
      near.style.transform = `translate3d(${(anchorOffsetX + driftX).toFixed(2)}%, ${driftY.toFixed(2)}%, 0) scale(1.05)`;
    }

    if (idx === 6) {
      const finalePocket = sceneEl.querySelector('.finale-pocket');
      if (finalePocket) {
        const settleY = motion * ((localP - 0.5) * -28);
        finalePocket.style.transform = `translate3d(-50%, calc(-50% + ${settleY.toFixed(1)}px), 0)`;
      }
    }

    updateMorphStage(sceneEl, idx, p, w);
  }

  function updateChapterRail(p) {
    let activeChapter = 0;
    for (let i = 0; i < WINDOWS.length; i++) {
      const w = WINDOWS[i];
      const midPoint = i === 0 ? 0 : i === WINDOWS.length - 1 ? 1 : (w.enterStart + w.exitEnd) * 0.5;
      if (p >= w.enterStart && (i === WINDOWS.length - 1 || p < w.exitStart + (w.exitEnd - w.exitStart) * 0.5)) {
        activeChapter = i;
        break;
      }
      if (p >= midPoint) activeChapter = i;
    }
    railDots.forEach((dot) => {
      const idx = parseInt(dot.getAttribute('data-jump-scene'), 10);
      dot.classList.toggle('is-current', idx === activeChapter);
    });
  }

  function render(p) {
    currentP = p;
    if (p >= 0.45 && !graphBlobReady && !isScreenshot) {
      ensureGraphBlobSeekable();
    }
    const showChrome = p > 0.035;
    if (showChrome) {
      topChrome?.classList.remove('is-hidden');
      topChrome?.removeAttribute('inert');
      chapterRail?.classList.remove('is-hidden');
      chapterRail?.removeAttribute('inert');
    } else {
      topChrome?.classList.add('is-hidden');
      topChrome?.setAttribute('inert', '');
      chapterRail?.classList.add('is-hidden');
      chapterRail?.setAttribute('inert', '');
    }

    for (let i = 0; i < scenes.length; i++) {
      applyScene(scenes[i], i, p);
    }
    updateChapterRail(p);
  }

  let rafScheduled = false;
  function scheduleRender() {
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      pointerX += (targetPtrX - pointerX) * 0.14;
      pointerY += (targetPtrY - pointerY) * 0.14;
      const p = getScrollProgress();
      render(p);
      if (
        !isScreenshot &&
        !forceReduced &&
        (Math.abs(targetPtrX - pointerX) > 0.01 || Math.abs(targetPtrY - pointerY) > 0.01)
      ) {
        scheduleRender();
      }
    });
  }

  window.addEventListener('scroll', scheduleRender, { passive: true });
  window.addEventListener('resize', scheduleRender, { passive: true });

  if (!isCoarsePointer && !forceReduced && !isScreenshot) {
    window.addEventListener(
      'pointermove',
      (e) => {
        targetPtrX = ((e.clientX / window.innerWidth) - 0.5) * 1.5;
        targetPtrY = ((e.clientY / window.innerHeight) - 0.5) * 1.1;
        scheduleRender();
      },
      { passive: true }
    );
  }

  // Interactive tabs, steppers, graph video, rail & modal listeners
  document.querySelectorAll('.stage-tab[data-stage-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      const stageEl = tab.closest('.morph-stage');
      switchStageTab(stageEl, tab.getAttribute('data-stage-tab'));
    });
  });

  document.querySelectorAll('[data-switch-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const stageEl = btn.closest('.morph-stage');
      switchStageTab(stageEl, btn.getAttribute('data-switch-tab'));
    });
  });

  document.querySelectorAll('.morph-step-btn[data-jump-p]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const stageEl = btn.closest('.morph-stage');
      switchStageTab(stageEl, 'morph');
      if (stageEl?.dataset.morph === 'graph' && graphAutoPlay) {
        setGraphAutoPlay(false);
      }
      const target = parseFloat(btn.getAttribute('data-jump-p'));
      if (Number.isFinite(target)) scrollToProgress(target);
    });
  });

  btnGraphPlay?.addEventListener('click', () => {
    const stageEl = btnGraphPlay.closest('.morph-stage');
    switchStageTab(stageEl, 'morph');
    setGraphAutoPlay(!graphAutoPlay);
  });

  if (graphVideo) {
    graphVideo.addEventListener('loadeddata', () => {
      if (pendingGraphTargetTime !== null && !graphAutoPlay) {
        try {
          graphVideo.currentTime = pendingGraphTargetTime;
        } catch (_) {}
      }
    });
  }

  const btnHome = document.getElementById('btn-home');
  const btnJumpFinale = document.getElementById('btn-jump-finale');
  const btnOpenSummary = document.getElementById('btn-open-summary');
  const btnFinaleSummary = document.getElementById('btn-finale-summary');
  const summaryDialog = document.getElementById('summary-dialog');
  const summaryClose = document.getElementById('summary-close');
  const btnPrintSummary = document.getElementById('btn-print-summary');

  btnHome?.addEventListener('click', () => scrollToProgress(0));
  btnJumpFinale?.addEventListener('click', () => scrollToProgress(CHAPTER_STOPS[6]));
  railDots.forEach((dot) => {
    dot.addEventListener('click', () => {
      const idx = parseInt(dot.getAttribute('data-jump-scene'), 10);
      if (Number.isFinite(idx) && CHAPTER_STOPS[idx] !== undefined) {
        scrollToProgress(CHAPTER_STOPS[idx]);
      }
    });
  });

  function openSummary() {
    if (summaryDialog && !summaryDialog.open) summaryDialog.showModal();
  }
  btnOpenSummary?.addEventListener('click', openSummary);
  btnFinaleSummary?.addEventListener('click', openSummary);
  summaryClose?.addEventListener('click', () => summaryDialog?.close());
  btnPrintSummary?.addEventListener('click', () => window.print());

  summaryDialog?.addEventListener('click', (e) => {
    if (e.target === summaryDialog) summaryDialog.close();
  });

  function waitBeat0Images() {
    const imgs = Array.from(document.querySelectorAll('img[data-beat0="1"]'));
    return Promise.all(
      imgs.map((img) => {
        if (img.complete && img.naturalWidth > 0) return Promise.resolve();
        return new Promise((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 4000);
        });
      })
    );
  }

  function waitActiveVideoReady() {
    const vids = Array.from(document.querySelectorAll('.scene.is-active video'));
    if (vids.length === 0) return Promise.resolve();
    return Promise.all(
      vids.map((vid) => {
        if (vid.id === 'graph-video' && !graphAutoPlay) {
          return ensureGraphBlobSeekable().then(() => new Promise((resolve) => {
            const timer = setTimeout(resolve, 3500);
            const done = () => { clearTimeout(timer); resolve(); };
            const w5 = WINDOWS[5];
            const m = clamp01((currentP - w5.enterEnd) / Math.max(0.001, w5.exitStart - w5.enterEnd));
            const seekWhenReady = () => {
              const dur = Number.isFinite(vid.duration) && vid.duration > 1 ? vid.duration : 16.55;
              const target = mapGraphTime(m, dur);
              if (Math.abs(vid.currentTime - target) < 0.08 && vid.readyState >= 2) {
                done();
                return;
              }
              vid.addEventListener('seeked', done, { once: true });
              try {
                vid.currentTime = target;
              } catch (_) {
                done();
              }
            };
            if (vid.readyState >= 2) seekWhenReady();
            else vid.addEventListener('loadeddata', seekWhenReady, { once: true });
          }));
        }
        return new Promise((resolve) => {
          const timer = setTimeout(resolve, 3000);
          const done = () => { clearTimeout(timer); resolve(); };
          if (vid.readyState >= 2) {
            done();
            return;
          }
          vid.preload = 'auto';
          vid.addEventListener('loadeddata', done, { once: true });
          if (vid.readyState === 0) {
            try { vid.load(); } catch (_) {}
          }
        });
      })
    );
  }

  async function boot() {
    if (paramP !== null) {
      const maxScroll = Math.max(1, scrollTrack.offsetHeight - window.innerHeight);
      window.scrollTo({ top: Math.round(paramP * maxScroll), behavior: 'auto' });
      if (!isScreenshot) {
        try {
          const cleanUrl = new URL(window.location.href);
          cleanUrl.searchParams.delete('p');
          window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
        } catch (_) {}
      }
    }

    render(isScreenshot && paramP !== null ? paramP : getScrollProgress());

    if (isScreenshot) {
      if (stageLoader) stageLoader.style.display = 'none';
      const visibleImgs = Array.from(document.querySelectorAll('.scene.is-active img'));
      await Promise.all(
        visibleImgs.map((img) => {
          if (img.complete && img.naturalWidth > 0) return Promise.resolve();
          return new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
            setTimeout(resolve, 4000);
          });
        })
      );
      await waitActiveVideoReady();
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready.catch(() => {});
      }
      // Run second layout pass after fonts settle so DOM FLIP positions match final glyph metrics
      render(currentP);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          render(currentP);
          document.body.id = 'screenshot-ready';
        });
      });
      return;
    }

    await waitBeat0Images();
    if (stageLoader) stageLoader.classList.add('is-ready');

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => scheduleRender()).catch(() => {});
    }

    setTimeout(async () => {
      const offscreen = Array.from(document.querySelectorAll('img:not([data-beat0="1"])'));
      for (let i = 0; i < offscreen.length; i += 2) {
        const batch = offscreen.slice(i, i + 2);
        await Promise.all(
          batch.map((img) => (typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve()))
        );
        await new Promise((r) => setTimeout(r, 60));
      }
    }, 300);
  }

  boot();
})();
