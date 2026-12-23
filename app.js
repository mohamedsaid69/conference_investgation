(function () {
  'use strict';

  const API = String(window.CASE_API || '').trim();
  const DEMO = !API;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (id) => document.getElementById(id);
  const wait = (ms) => new Promise((r) => setTimeout(r, calm ? Math.min(ms, 60) : ms));

  let code = '';       // the code that opened this file
  let file = null;     // what the server told us about the delegate
  let photo = null;    // { image, type, thumb } ready to send

  /* ---------------------------------------------------------- server */

  async function call(body, timeout) {
    if (DEMO) return demo(body);
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), timeout || 40000);
    try {
      // text/plain keeps this a "simple" request, which Apps Script needs.
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        signal: stop.signal
      });
      return await res.json();
    } catch (err) {
      return { ok: false, error: 'offline' };
    } finally {
      clearTimeout(timer);
    }
  }

  const ERRORS = {
    not_found: 'No case file matches this code. Check it against the message from the team and try again.',
    offline: "The case room didn't answer. Check your internet connection and try again.",
    server: 'Something broke on our side. Try again in a minute. If it keeps happening, message the team.',
    not_accepted: 'This file is not open for payment. Message the team.',
    already_confirmed: 'Your payment is already confirmed. There is nothing more to send.',
    closed: 'Payment is closed right now. Message the team before you send any money.',
    bad_image: "That file isn't a photo we can read. Choose a JPG or PNG, or take a screenshot of it.",
    too_big: 'That photo is too large. Take a screenshot of it and send that.',
    too_many: "You've sent the most photos this file can take. Message the team to continue."
  };
  const explain = (r) => ERRORS[r && r.error] || ERRORS.server;

  /* ----------------------------------------------------------- scenes */

  const SCENES = ['door', 'welcome', 'case', 'letter'];
  function show(name) {
    SCENES.forEach((s) => { $(s).hidden = s !== name; $(s).classList.remove('leaving'); });
    document.body.dataset.scene = name;
    $('leave').hidden = name === 'door' || name === 'letter';
    scrollTo(0, 0);
  }

  /* ------------------------------------------------------- the torch */

  const torch = $('torch'), dust = $('dust'), pen = dust.getContext('2d');
  let tx = innerWidth * 0.24, ty = innerHeight * 0.2, gx = tx, gy = ty, held = 0, motes = [];

  addEventListener('pointermove', (e) => { gx = e.clientX; gy = e.clientY; held = performance.now(); }, { passive: true });
  addEventListener('pointerdown', (e) => { gx = e.clientX; gy = e.clientY; held = performance.now(); }, { passive: true });

  function size() {
    const d = Math.min(devicePixelRatio || 1, 2);
    dust.width = innerWidth * d; dust.height = innerHeight * d;
    pen.setTransform(d, 0, 0, d, 0, 0);
    motes = Array.from({ length: Math.min(70, innerWidth / 11) }, () => ({
      x: Math.random() * innerWidth, y: Math.random() * innerHeight,
      r: 0.5 + Math.random() * 1.5, a: Math.random() * 6.3, s: 0.12 + Math.random() * 0.3
    }));
  }
  addEventListener('resize', size); size();

  function frame(now) {
    // Left alone, the torch searches the board by itself, circling the lock.
    if (now - held > 2600) {
      const t = now / 1000;
      gx = innerWidth * (0.5 + 0.40 * Math.cos(t * 0.31));
      gy = innerHeight * (0.5 + 0.42 * Math.sin(t * 0.43 + 0.8));
    }
    const k = now - held > 2600 ? 0.02 : 0.16;
    tx += (gx - tx) * k; ty += (gy - ty) * k;
    torch.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0)';

    pen.clearRect(0, 0, innerWidth, innerHeight);
    const lit = document.body.classList.contains('lit');
    const reach = Math.max(innerWidth, innerHeight) * 0.25;
    for (const m of motes) {
      m.a += 0.008; m.x += Math.cos(m.a) * m.s; m.y -= m.s * 0.5;
      if (m.y < -5) { m.y = innerHeight + 5; m.x = Math.random() * innerWidth; }
      const near = lit ? 0.3 : Math.max(0, 1 - Math.hypot(m.x - tx, m.y - ty) / reach) * 0.8;
      if (near < 0.02) continue;
      pen.globalAlpha = near; pen.fillStyle = '#ffdca8';
      pen.beginPath(); pen.arc(m.x, m.y, m.r, 0, 6.3); pen.fill();
    }
    if (!calm) requestAnimationFrame(frame);
  }
  if (calm) { tx = innerWidth * 0.5; ty = innerHeight * 0.12; frame(performance.now()); }
  else requestAnimationFrame(frame);

  /* ----------------------------------------------------------- sound */

  let audio = null;
  function noise(len, freq, vol, q) {
    if (!audio) return;
    const n = audio.sampleRate * len, buf = audio.createBuffer(1, n, audio.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1; g.gain.value = vol;
    src.connect(f).connect(g).connect(audio.destination); src.start();
  }
  const sfx = {
    click: () => noise(0.04, 2600, 0.5, 3),
    key: () => noise(0.03, 1500 + Math.random() * 700, 0.22, 2),
    clunk: () => { noise(0.16, 240, 1.6, 1); setTimeout(() => noise(0.09, 1700, 0.5, 4), 60); },
    thud: () => noise(0.2, 120, 2.4, 0.8),
    flicker: () => [80, 130, 400, 520, 890].forEach((t) => setTimeout(() => noise(0.05, 3800, 0.3, 5), t)),
    paper: () => noise(0.35, 3200, 0.25, 0.6)
  };
  $('sound').addEventListener('click', () => {
    const on = !audio;
    if (on) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; } sfx.click(); }
    else { audio.close(); audio = null; }
    $('sound').setAttribute('aria-pressed', on);
    $('sound').textContent = on ? 'Sound on' : 'Sound off';
  });

  /* -------------------------------------------------------- the lock */

  const CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const input = $('code'), lock = $('lock'), wheels = [];
  for (let i = 0; i < 6; i++) {
    const w = document.createElement('div'); w.className = 'wheel';
    const s = document.createElement('div'); s.className = 'strip';
    for (const c of '9' + CHARS + ' ') { const e = document.createElement('span'); e.textContent = c; s.append(e); }
    w.append(s); $('wheels').append(w); wheels.push({ w, s });
    turn(i, ' ');
  }
  function turn(i, c) {
    const n = Math.max(0, CHARS.indexOf(c)) + 1;
    wheels[i].s.style.transform = 'translateY(calc(var(--cell) * ' + -n + '))';
  }
  function draw() {
    const v = input.value;
    for (let i = 0; i < 6; i++) {
      turn(i, v[i] || ' ');
      wheels[i].w.classList.toggle('next', document.activeElement === input && i === Math.min(v.length, 5));
    }
  }
  input.addEventListener('input', () => {
    const before = input.value;
    const v = before.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (v !== before) input.value = v;
    say('door-status', '');
    sfx.click(); draw();
  });
  const toEnd = () => { const n = input.value.length; input.setSelectionRange(n, n); draw(); };
  input.addEventListener('focus', () => setTimeout(toEnd)); input.addEventListener('click', toEnd);
  input.addEventListener('keydown', (e) => { if (/^(Arrow|Home)/.test(e.key)) e.preventDefault(); });
  input.addEventListener('blur', draw);

  function say(id, text, bad) { $(id).textContent = text; $(id).classList.toggle('bad', !!bad); }

  lock.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (lock.classList.contains('checking')) return;
    const v = input.value;
    if (v.length < 6) { say('door-status', 'The code has six characters. You have entered ' + v.length + '.', true); input.focus(); return; }
    await enter(v);
  });

  async function enter(v) {
    lock.classList.add('checking'); lock.classList.remove('wrong');
    $('unlock').disabled = true; input.readOnly = true;
    say('door-status', 'Checking the archive');
    // The wheels hunt around while the archive is searched, then settle on the code.
    const spin = calm ? 0 : setInterval(() => {
      const i = Math.floor(Math.random() * 6);
      turn(i, CHARS[1 + Math.floor(Math.random() * 36)]); sfx.click();
    }, 90);
    const [r] = await Promise.all([call({ action: 'login', code: v }), wait(1100)]);
    clearInterval(spin);
    lock.classList.remove('checking');
    draw();
    $('unlock').disabled = false; input.readOnly = false;

    if (!r || !r.ok) {
      lock.classList.add('wrong'); sfx.thud();
      say('door-status', explain(r), true);
      if (r && r.error === 'not_found') input.select();
      remember('');
      return;
    }
    code = v; file = r; remember(v);
    await wait(450);
    if (r.status === 'accepted') return grant();
    say('door-status', '');
    $('door').classList.add('leaving'); await wait(1000);
    letter(r);
  }

  function remember(v) { try { v ? sessionStorage.setItem('case', v) : sessionStorage.removeItem('case'); } catch (e) { /* private mode */ } }

  /* -------------------------------------------------------- accepted */

  async function grant() {
    say('door-status', 'Access granted');
    input.blur(); lock.classList.add('open'); sfx.clunk();
    await wait(700);
    document.body.classList.add('lit'); sfx.flicker();
    await wait(800);
    lock.classList.remove('open'); say('door-status', '');

    $('welcome-name').textContent = file.name;
    const words = 'To continue your investigation, you need to attend ' + file.event + '.\nAccess costs ' + file.fee + ' EGP.';
    const go = $('continue'); go.classList.remove('on');
    $('granted').classList.remove('stamped');
    const letters = lay(words);
    show('welcome'); sfx.thud();
    await wait(1650); sfx.paper();
    $('granted').classList.add('stamped'); setTimeout(sfx.thud, 200);
    await wait(500);
    let skip = calm;
    $('welcome').addEventListener('pointerdown', () => { skip = true; }, { once: true });
    for (let i = 0; i < letters.length; i++) {
      letters[i].className = 'on';
      if (!skip) { if (i % 2) sfx.key(); await wait(/[,.]/.test(letters[i].textContent) ? 190 : 26); }
    }
    go.classList.add('on'); go.focus({ preventScroll: true });
  }

  // Every letter takes its place from the start, so lines don't jump while they are typed.
  function lay(text) {
    const box = $('brief'); box.textContent = '';
    const hidden = document.createElement('span');
    hidden.textContent = text; hidden.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)';
    const seen = document.createElement('span'); seen.setAttribute('aria-hidden', 'true');
    const out = [];
    text.split(/(\s)/).forEach((word) => {
      const w = document.createElement('span'); if (!/\s/.test(word)) w.style.whiteSpace = 'nowrap';
      for (const c of word) { const i = document.createElement('i'); i.textContent = c; w.append(i); out.push(i); }
      seen.append(w);
    });
    box.append(hidden, seen);
    return out;
  }

  $('continue').addEventListener('click', () => { sfx.paper(); openCase(); });

  function openCase() { show('case'); paint(); }

  /* -------------------------------------------------------- the case */

  function paint() {
    const f = file, state = f.payment;
    document.body.classList.add('lit');
    $('case-name').textContent = f.name;
    const step = { unpaid: 1, retry: 1, review: 2, confirmed: 4 }[state] || 1;
    [...$('thread').children].forEach((li, i) => {
      li.classList.toggle('done', i < step); li.classList.toggle('now', i === step);
      if (i === step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    $('case-lead').textContent = {
      unpaid: 'Pay the access fee, then send the photo that proves it.',
      retry: "We couldn't confirm your last photo. Send a new one to keep your place on the case.",
      review: 'Your proof is logged. The team checks every photo by hand.',
      confirmed: 'Your payment is confirmed and your place is yours. See you at ' + f.event + '.'
    }[state];

    const done = state === 'confirmed';
    $('desk').hidden = done; $('pass').hidden = !done;
    if (done) { drawPass(); return; }

    // The fee sheet
    $('price').textContent = f.fee;
    list($('facts'), [['Case', f.event], ['Date', f.date], ['Venue', f.venue], ['Pay before', f.deadline]].filter((x) => x[1]), (x) => {
      const d = el('div'); d.append(el('dt', x[0]), el('dd', x[1])); return d;
    });
    const ways = [['InstaPay', f.pay.instapay], ['Mobile wallet', f.pay.wallet]].filter((x) => x[1]);
    list($('methods'), ways, (x) => {
      const li = el('li'), t = el('div'), b = el('button', 'Copy');
      t.append(el('small', x[0]), el('b', x[1]));
      b.type = 'button'; b.setAttribute('aria-label', 'Copy ' + x[0] + ' ' + x[1]);
      b.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(x[1]); b.textContent = 'Copied'; }
        catch (e) { getSelection().selectAllChildren(t.lastChild); b.textContent = 'Selected'; }
        sfx.click(); setTimeout(() => { b.textContent = 'Copy'; }, 1800);
      });
      li.append(t, b); return li;
    });
    $('methods').hidden = !ways.length;
    $('pay-help').textContent = state === 'review' ? "You've already sent your proof, so don't pay again."
      : state === 'retry' ? "If you already paid, don't pay again. Send a clearer photo of the same transfer."
      : !ways.length
      ? "The payment details aren't up yet. Don't send money until they appear here."
      : (f.pay.holder ? 'The account name should read ' + f.pay.holder + '. ' : '') +
        'Send the full amount, take a screenshot of the confirmation, and put it in the evidence bag.';
    $('ask').hidden = !f.whatsapp;
    if (f.whatsapp) $('ask').href = 'https://wa.me/' + f.whatsapp;

    bag();
  }

  function bag() {
    const f = file, sent = f.payment === 'review';
    const closed = !f.open;
    $('bag').classList.toggle('sealed', sent && !photo);
    $('received').hidden = !(sent && !photo);
    $('received').classList.toggle('stamped', sent && !photo);
    $('note').hidden = !(f.note && f.payment === 'retry'); $('note').textContent = f.note || '';
    $('bag-text').textContent = photo ? 'Check that the amount and the date are easy to read.'
      : sent ? 'This page changes when the team confirms your payment. You can close it and come back with the same code.'
      : closed ? ERRORS.closed
      : 'Add the photo that shows your ' + f.fee + ' EGP transfer.';
    const slot = $('slot'), hasPicture = slot.classList.contains('full');
    slot.hidden = (sent && !hasPicture) || closed;
    slot.classList.toggle('locked', sent && !photo);
    $('send').hidden = !photo; $('send').disabled = false;
    $('refresh').hidden = !(sent && !photo);
    $('swap').hidden = closed || !(photo || sent);
  }

  /* ----------------------------------------------------------- photo */

  const picker = $('photo');
  picker.addEventListener('change', () => { if (picker.files[0]) take(picker.files[0]); picker.value = ''; });
  $('swap').addEventListener('click', () => picker.click());
  ['dragover', 'dragenter'].forEach((n) => $('bag').addEventListener(n, (e) => { e.preventDefault(); $('slot').classList.add('over'); }));
  ['dragleave', 'drop'].forEach((n) => $('bag').addEventListener(n, (e) => { e.preventDefault(); $('slot').classList.remove('over'); }));
  $('bag').addEventListener('drop', (e) => { const x = e.dataTransfer.files[0]; if (x && file && file.open) take(x); });

  async function take(x) {
    say('bag-status', '');
    try {
      const img = await load(x);
      const full = shrink(img, 1800, 0.84), small = shrink(img, 200, 0.6);
      photo = { image: full.split(',')[1], type: 'image/jpeg', thumb: small };
      $('preview').src = full;
      $('slot').classList.add('full'); $('bag').classList.remove('sealed'); sfx.paper();
      bag(); $('send').focus({ preventScroll: true });
    } catch (e) { say('bag-status', ERRORS.bad_image, true); }
  }
  function load(x) {
    return new Promise((ok, no) => {
      const url = URL.createObjectURL(x), i = new Image();
      i.onload = () => { URL.revokeObjectURL(url); i.naturalWidth ? ok(i) : no(); };
      i.onerror = () => { URL.revokeObjectURL(url); no(); };
      i.src = url;
    });
  }
  function shrink(img, max, q) {
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const p = c.getContext('2d'); p.fillStyle = '#fff'; p.fillRect(0, 0, c.width, c.height);
    p.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q);
  }

  $('send').addEventListener('click', async () => {
    if (!photo) return;
    $('send').disabled = true; $('swap').hidden = true; $('slot').classList.add('locked');
    $('bag').classList.add('sealed');
    say('bag-status', 'Sending your photo. Keep this page open.');
    const r = await call({ action: 'upload', code: code, image: photo.image, type: photo.type, thumb: photo.thumb }, 120000);
    if (!r || !r.ok) {
      $('bag').classList.remove('sealed'); $('slot').classList.remove('locked');
      $('send').disabled = false; $('swap').hidden = false;
      say('bag-status', explain(r), true); sfx.thud();
      return;
    }
    file = r; photo = null; say('bag-status', ''); setTimeout(sfx.thud, 180);
    paint(); $('refresh').focus({ preventScroll: true });
  });

  $('refresh').addEventListener('click', async () => {
    $('refresh').disabled = true; say('bag-status', 'Checking');
    const r = await call({ action: 'login', code: code });
    $('refresh').disabled = false;
    if (!r || !r.ok) return say('bag-status', explain(r), true);
    if (r.status !== 'accepted') { file = r; return letter(r); }
    const same = r.payment === 'review';
    if (!same) { $('slot').classList.remove('full'); }
    file = r; paint();
    say('bag-status', same ? 'No change yet. The team is still checking it.' : '');
    if (!same) scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
  });

  /* ------------------------------------------------------------ pass */

  async function drawPass() {
    const c = $('pass-card'), p = c.getContext('2d'), W = c.width, H = c.height, f = file;
    c.setAttribute('aria-label', 'Detective pass for ' + f.name + ', ' + f.event);
    const D = '"League Gothic", Lalezar, Impact, sans-serif', T = '"Courier Prime", "Courier New", monospace';
    try { await Promise.all([document.fonts.load('80px "League Gothic"'), document.fonts.load('80px Lalezar', f.name), document.fonts.load('700 30px "Courier Prime"')]); } catch (e) { /* fall back */ }
    const wall = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); if (location.protocol === 'file:') ok(null); else i.src = 'assets/wall-portrait.webp'; });

    p.fillStyle = '#0a0f1a'; p.fillRect(0, 0, W, H);
    if (wall) p.drawImage(wall, 0, 60, 1300, 1625, 0, 0, W, H);
    p.fillStyle = 'rgba(6,10,18,.62)'; p.fillRect(0, 0, W, H);

    p.save(); p.translate(W / 2, H / 2 + 24); p.rotate(-0.02);
    p.shadowColor = 'rgba(0,0,0,.7)'; p.shadowBlur = 50; p.shadowOffsetY = 26;
    p.fillStyle = '#e6dcc0'; p.fillRect(-430, -540, 860, 1080); p.shadowColor = 'transparent';
    p.fillStyle = '#8e1118'; p.fillRect(-430, -540, 860, 190);
    p.fillStyle = '#fff5e6'; p.textAlign = 'center'; p.textBaseline = 'alphabetic';
    p.font = '150px ' + D; p.fillText('Detective pass', 0, -394);

    // Badge
    p.strokeStyle = '#1d1914'; p.lineWidth = 17; p.lineCap = 'round';
    p.beginPath(); p.arc(-22, -196, 78, 0, 6.3); p.stroke();
    p.lineWidth = 27; p.beginPath(); p.moveTo(42, -132); p.lineTo(104, -70); p.stroke();
    p.fillStyle = '#1d1914'; p.beginPath(); p.arc(-22, -212, 25, 0, 6.3); p.fill();
    p.beginPath(); p.ellipse(-22, -146, 45, 30, 0, Math.PI, 0); p.fill();

    // Name, as large as it fits, on up to two lines
    let size = 190, lines;
    const words = f.name.trim().split(/\s+/);
    do {
      size -= 6; p.font = size + 'px ' + D;
      lines = [words.join(' ')];
      if (p.measureText(lines[0]).width > 760 && words.length > 1) {
        let best = null;
        for (let i = 1; i < words.length; i++) {
          const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
          const w = Math.max(p.measureText(pair[0]).width, p.measureText(pair[1]).width);
          if (!best || w < best.w) best = { w: w, pair: pair };
        }
        lines = best.pair;
      }
    } while (size > 60 && (Math.max(...lines.map((l) => p.measureText(l).width)) > 760 || lines.length * size > 330));
    const top = 6 + (380 - lines.length * size * 0.95) / 2;
    lines.forEach((l, i) => p.fillText(l, 0, top + size * 0.82 + i * size * 0.95));

    p.fillStyle = '#1d1914'; p.fillRect(-370, 424 - 6, 740, 4);
    p.font = '700 32px ' + T; fit(p, f.event, 740, 32, T);
    p.fillText(f.event, 0, 466);
    const when = [f.date, f.venue].filter(Boolean).join(', ');
    if (when) { fit(p, when, 740, 28, T, '400'); p.fillText(when, 0, 508); }

    // Stamp
    p.save(); p.translate(244, -262); p.rotate(-0.2); p.globalAlpha = 0.86;
    p.strokeStyle = p.fillStyle = '#8e1118'; p.lineWidth = 9; p.strokeRect(-158, -52, 316, 104);
    p.font = '78px ' + D; p.fillText('Access open', 0, 28); p.restore();
    // Pin
    p.fillStyle = '#c0202a'; p.beginPath(); p.arc(0, -540, 24, 0, 6.3); p.fill();
    p.fillStyle = 'rgba(255,255,255,.6)'; p.beginPath(); p.arc(-8, -548, 7, 0, 6.3); p.fill();
    p.restore();
  }
  function fit(p, text, max, size, font, weight) {
    do { p.font = (weight || '700') + ' ' + size + 'px ' + font; size -= 1; } while (size > 14 && p.measureText(text).width > max);
  }

  $('save-pass').addEventListener('click', () => {
    $('pass-card').toBlob((b) => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'detective-pass.png';
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    });
  });

  /* ----------------------------------------------- rejected, pending */

  function letter(r) {
    document.body.classList.remove('lit');
    const box = $('letter-body'); box.textContent = '';
    const rejected = r.status === 'rejected';
    let text = rejected ? r.message
      : "Your application to " + r.event + " is still being read, so this file can't be opened yet.\n\nCome back later with the same code. Nothing is needed from you until then.";
    const parts = text.split(/\n\s*\n/);
    let title = rejected ? 'Dear ' + r.name : 'Not yet, ' + r.name;
    if (rejected && /^dear\b/i.test(parts[0]) && parts.length > 1) title = parts.shift().replace(/,\s*$/, '');
    $('letter-title').textContent = title; $('letter-title').dir = 'auto';
    parts.forEach((t) => { const p = el('p', t); p.dir = 'auto'; box.append(p); });
    show('letter'); sfx.paper();
    $('close-letter').focus({ preventScroll: true });
  }
  $('close-letter').addEventListener('click', leave);
  $('leave').addEventListener('click', leave);
  function leave() {
    remember(''); code = ''; file = null; photo = null;
    input.value = ''; draw(); say('door-status', ''); say('bag-status', '');
    $('slot').classList.remove('full', 'locked'); $('preview').removeAttribute('src');
    document.body.classList.remove('lit'); show('door');
  }

  /* --------------------------------------------------------- helpers */

  function el(tag, text) { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; }
  function list(box, items, make) { box.textContent = ''; items.forEach((x) => box.append(make(x))); }

  /* ------------------------------------------------------- demo mode */

  const demoFiles = {
    ACCEPT: { payment: 'unpaid' }, REVIEW: { payment: 'review' }, PASSED: { payment: 'confirmed' }
  };
  async function demo(b) {
    await new Promise((r) => setTimeout(r, b.action === 'upload' ? 1800 : 700));
    const base = { ok: true, name: 'Test Detective', event: "Mansoura's Local Conference" };
    if (b.code === 'REJECT') return { ...base, status: 'rejected', message: "Dear Test Detective,\n\nThank you for applying to Mansoura's Local Conference, and for the time you put into it.\n\nWe can't offer you a place this time. This decision is about one conference. It says nothing about how capable you are or how far you can go.\n\nThere will be more cases to solve, and we hope to see your name on the next one.\n\nWith respect,\nThe organising team" };
    if (b.code === 'ONHOLD') return { ...base, status: 'pending' };
    const d = demoFiles[b.code];
    if (!d) return { ok: false, error: 'not_found' };
    if (b.action === 'upload') d.payment = 'review';
    return { ...base, status: 'accepted', fee: '1500', date: '', venue: '', deadline: '', open: true, note: '', whatsapp: '',
      pay: { instapay: 'demo@instapay', wallet: '010 0000 0000', holder: 'Demo Account' }, payment: d.payment };
  }

  /* ----------------------------------------------------------- start */

  $('demo').hidden = !DEMO; document.body.classList.toggle('demo', DEMO);
  let saved = ''; try { saved = sessionStorage.getItem('case') || ''; } catch (e) { /* private mode */ }
  if (saved) {
    // Refreshing the page keeps the file open for this tab.
    input.value = saved; draw(); say('door-status', 'Reopening your file'); $('unlock').disabled = true;
    call({ action: 'login', code: saved }).then((r) => {
      $('unlock').disabled = false; say('door-status', '');
      if (!r || !r.ok) { if (r && r.error === 'not_found') { remember(''); input.value = ''; draw(); } else say('door-status', explain(r), true); return; }
      code = saved; file = r;
      r.status === 'accepted' ? openCase() : letter(r);
    });
  } else if (matchMedia('(hover:hover)').matches) input.focus({ preventScroll: true });
})();
