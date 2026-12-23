/* ================= Sound effects ================= */
// The website's sounds (BreezeCode-Web/sfx.js): tiny synthesized blips, no audio files. Nothing plays until the
// first click or key press, and the speaker button in the status bar (or Settings › Sound Effects) turns them off.
const sfx = (() => {
  let on = store.get('breeze.sound', true);
  let volume = store.get('breeze.volume', 25); // 0–100; 25 is the default (and where the slider snaps)
  // Levels saved on the old, quieter scale would be far too loud on the new one, so they start over at 25 once.
  if (!store.get('breeze.volumeScale2', false)) {
    volume = 25;
    store.set('breeze.volume', volume);
    store.set('breeze.volumeScale2', true);
  }
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let verb: ConvolverNode | null = null;
  let noise: AudioBuffer | null = null;
  const secureRandom = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; };
  // Noise, filled a block at a time: asking crypto for each sample took 200 ms of start-up. 16384 is the most one call gives.
  const noiseInto = (d: Float32Array, fade: (k: number) => number) => {
    const r = new Uint32Array(16384);
    for (let i = 0; i < d.length; i++) {
      if (i % r.length === 0) crypto.getRandomValues(r);
      d[i] = (r[i % r.length] / 2147483648 - 1) * fade(1 - i / d.length);
    }
  };
  // Where the sound being played sits left–right, and whether it skips the room (set by play() for each sound).
  let panNow = 0;
  let dryNow = false;
  let lastAt = -Infinity; // when a control's sound last played, so a button that makes its own sound doesn't also click
  let anyAt = -Infinity; // when any sound at all last played

  // 25 plays twice as loud as the old fixed level did; the top of the slider is four times that.
  const gainFor = (v: number) => v / 25;

  // Audio may only start after a gesture, so the context is made on the first one.
  function unlock(): void {
    if (ctx) return;
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = gainFor(volume);
      // A gentle compressor on the way out, so a few sounds landing together don't spike.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 12;
      comp.ratio.value = 3;
      comp.attack.value = 0.003;
      comp.release.value = 0.12;
      master.connect(comp).connect(ctx.destination);
      // A small room, made here rather than loaded: a short stereo burst of decaying noise. Control sounds send a
      // little into it (the "breeze"); fast ambient ticks stay dry so typing never smears.
      verb = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 0.7);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) noiseInto(ir.getChannelData(ch), k => Math.pow(k, 3.2));
      verb.buffer = ir;
      const wet = ctx.createGain();
      wet.gain.value = 0.18;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 4200;
      verb.connect(damp).connect(wet).connect(master);
      // A 6 ms burst of noise, reused for the physical "tap" at the front of a click.
      const tl = Math.floor(ctx.sampleRate * 0.006);
      noise = ctx.createBuffer(1, tl, ctx.sampleRate);
      noiseInto(noise.getChannelData(0), k => k);
      // Many Windows audio devices doze after a moment of silence and swallow the first short blip that wakes
      // them (a click after resting on a button, a tab's X, a lone key). A far-below-hearing signal keeps the
      // output awake. It is a tone, not a flat offset: the output chain filters a DC offset out and a 16-bit device
      // rounds one that small to zero, so the line still read as silent. 25 Hz at -66 dB is well under hearing.
      const awake = ctx.createOscillator();
      const hush = ctx.createGain();
      awake.frequency.value = 25;
      hush.gain.value = 0.0005;
      awake.connect(hush).connect(ctx.destination);
      awake.start();
      napSoon();
    } catch { ctx = null; } // no audio available
  }
  // That awake tone (and any running context) keeps Chromium's audio thread and the sound device busy for as long as
  // the app is open. Under the power saver the context sleeps a few seconds after the last sound instead, and play()
  // wakes it (a dozing device may then swallow that first blip: the price of not drawing power in silence).
  const NAP_MS = 4000;
  let quietAt = 0; // when the last sound asked for has finished
  let humming = 0; // charge hums still held
  let napTimer: TimeoutId | undefined;
  const heard = (ms: number) => { quietAt = Math.max(quietAt, performance.now() + ms); napSoon(); };
  function napSoon(): void {
    clearTimeout(napTimer);
    napTimer = setTimeout(function nap() {
      if (!ctx || ctx.state !== 'running' || !powerSaver()) return;
      const wait = humming ? NAP_MS : quietAt + NAP_MS - performance.now();
      if (wait > 0) { napTimer = setTimeout(nap, wait); return; }
      void ctx.suspend().catch(() => {});
    }, NAP_MS);
  }
  document.addEventListener('powerchange', napSoon);
  const wanted = () => on && volume > 0;
  // A real press or key also ends the start-up hush and wakes a dozing context: start-up waits on slow work (an agent
  // scan, a git refresh) for up to 8s, and every click made meanwhile was silent.
  const wake = (e: Event) => {
    if (!e.isTrusted) return;
    document.documentElement.removeAttribute('data-starting');
    if (!wanted()) return; // muted: no context at all, so nothing keeps the audio device busy
    unlock();
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {});
    napSoon();
  };
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, wake, { capture: true, passive: true });
  // The desktop window allows audio without a gesture, so the context is ready before the first sound is asked for. Making
  // it holds the page for 0.1 to 0.2s, so it waits for a quiet moment after start-up (an earlier click makes it at once).
  // Coming back to the window wakes it if Chromium put it to sleep meanwhile.
  if (wanted()) addEventListener('load', () => setTimeout(() => requestIdleCallback(() => { if (wanted()) unlock(); }), 3000));
  addEventListener('focus', () => { if (wanted() && ctx && ctx.state !== 'running') { void ctx.resume().catch(() => {}); napSoon(); } });

  // Every pitch lands on D-major pentatonic (D E F# A B), in whatever octave it was asked for, so sounds that
  // overlap (a tab and a save, the thinking hum and an answer) always agree. Pitch classes counted from C.
  const SCALE = [2, 4, 6, 9, 11];
  function snap(f: number): number {
    const m = 69 + 12 * Math.log2(f / 440);
    let best = m, dist = Infinity;
    for (let o = Math.floor(m / 12) - 1; o <= Math.floor(m / 12) + 1; o++) {
      for (const pc of SCALE) {
        const n = o * 12 + pc;
        if (Math.abs(n - m) < dist) { dist = Math.abs(n - m); best = n; }
      }
    }
    return 440 * Math.pow(2, (best - 69) / 12);
  }

  // One blip: a pitch (optionally sliding) with a fast attack and a fade-out. It is two voices a few cents apart
  // through a soft lowpass, so it reads warm rather than as a raw beep; `tap` adds a tiny noise click at the front.
  // Overall loudness of the glassy set. A narrow bandpass keeps only a sliver of the noise's energy, so ticks need
  // more gain than tones to sit at the same level. The output compressor catches any pile-ups.
  const SNIP_BOOST = 2.5;
  const CRISP_BOOST = 1.8;
  // `crisp` is the tighter voice used for hovers and agent sounds: one clean oscillator (no detuned twin), a 2 ms
  // attack, and no room, so it reads as a precise tactile cue rather than a musical note.
  function tone(freq: number, dur: number, { type = 'sine', vol = 0.1, to = freq, at = 0, tap = 0, crisp = false }: { type?: OscillatorType; vol?: number; to?: number; at?: number; tap?: number; crisp?: boolean } = {}): void {
    const c = ctx as AudioContext;
    // A little ahead of now: a note started at currentTime lands partly in the past and very short ones get lost.
    const t0 = c.currentTime + 0.012 + at;
    // The start snaps to the scale; a slide keeps its shape by moving its end by the same ratio.
    const f0 = snap(freq);
    const f1 = to * (f0 / freq);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol * (crisp ? CRISP_BOOST : 1), t0 + (crisp ? 0.002 : 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.min(Math.max(f0, f1) * (type === 'sine' ? 6 : 3), 12000);
    lp.Q.value = 0.5;
    const pan = c.createStereoPanner();
    pan.pan.value = panNow;
    g.connect(lp).connect(pan).connect(master as GainNode);
    if (!dryNow && !crisp && verb) pan.connect(verb);
    for (const [cents, level] of (crisp ? [[0, 1]] : [[0, 1], [7, 0.35]]) as [number, number][]) {
      const osc = c.createOscillator();
      const og = c.createGain();
      osc.type = type;
      osc.detune.value = cents;
      og.gain.value = level;
      osc.frequency.setValueAtTime(f0, t0);
      if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      osc.connect(og).connect(g);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }
    if (tap && noise) {
      const src = c.createBufferSource();
      src.buffer = noise;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3200;
      bp.Q.value = 0.9;
      const tg = c.createGain();
      tg.gain.value = tap;
      src.connect(bp).connect(tg).connect(pan);
      src.start(t0);
    }
  }

  // A tactile tick with no pitch: the short noise burst through a narrow bandpass, always dry. Higher `freq` is
  // lighter and glassier; lower is a softer, woodier tap.
  function snip(freq: number, vol: number, { q = 1.4, at = 0 }: { q?: number; at?: number } = {}): void {
    if (!noise) return;
    const c = ctx as AudioContext;
    const t0 = c.currentTime + 0.012 + at;
    const src = c.createBufferSource();
    src.buffer = noise;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = q;
    const g = c.createGain();
    g.gain.value = vol * SNIP_BOOST;
    const pan = c.createStereoPanner();
    pan.pan.value = panNow;
    src.connect(bp).connect(g).connect(pan).connect(master as GainNode);
    src.start(t0);
  }

  const jitter = (n: number) => 1 + (secureRandom() - 0.5) * n;
  const C = { crisp: true } as const;
  const SOUNDS = {
    // Everything is built from the glassy tick: a dry bandpassed noise snip, with at most a short clean sine on top.
    click: () => { snip(4200 * jitter(0.06), 0.09, { q: 1.8 }); tone(1760, 0.03, { vol: 0.03, ...C }); },
    // Hover: a barely-there glassy tick, felt more than heard.
    hover: () => snip(5200 * jitter(0.08), 0.05, { q: 2.2 }),
    // Typing: a random step of the scale and a little give in loudness, so a long run never drones.
    key: () => snip(5200 * jitter(0.25), 0.035 * jitter(0.4), { q: 2.2 }),
    tab: () => { snip(4800, 0.07, { q: 2 }); tone(1480, 0.04, { vol: 0.03, ...C }); },
    close: () => { snip(3400, 0.06, { q: 2 }); tone(1175, 0.04, { to: 880, vol: 0.03, ...C }); },
    menu: () => { snip(4400, 0.06, { q: 2 }); tone(1320, 0.04, { vol: 0.03, ...C }); },
    // A rising flutter of ticks instead of a swept tone.
    whoosh: () => [2500, 3500, 4800, 6200].forEach((f, i) => snip(f, 0.035, { q: 2, at: i * 0.018 })),
    save: () => { snip(4200, 0.07, { q: 2 }); tone(1480, 0.05, { vol: 0.04, ...C }); tone(2217, 0.09, { vol: 0.035, at: 0.045, ...C }); },
    tick: () => snip(5000, 0.06, { q: 2.2 }),
    ping: () => { snip(6000, 0.03, { q: 2.5 }); tone(1760, 0.1, { vol: 0.04, ...C }); },
    // Agent chat: crisp and short. A tactile tick at the front, then at most a couple of clean sine notes.
    send: () => { snip(3800, 0.09); tone(880, 0.07, { to: 1320, vol: 0.05, ...C }); },
    msg: () => tone(1320, 0.05, { vol: 0.04, ...C }),
    tool: () => snip(4200 * jitter(0.15), 0.045, { q: 2 }),
    plan: () => [1175, 1480, 1760].forEach((f, i) => tone(f, 0.06, { vol: 0.04, at: i * 0.05, ...C })),
    approve: () => { snip(3200, 0.08); tone(1480, 0.05, { vol: 0.05, ...C }); tone(1976, 0.1, { vol: 0.05, at: 0.045, ...C }); },
    build: () => { snip(2400, 0.08); tone(294, 0.12, { to: 440, vol: 0.06, ...C }); },
    success: () => [1175, 1760, 2349].forEach((f, i) => tone(f, i === 2 ? 0.28 : 0.07, { vol: 0.045, at: i * 0.06, ...C })),
    launch: () => { snip(3000, 0.08); tone(587, 0.08, { to: 880, vol: 0.05, ...C }); tone(1760, 0.05, { vol: 0.035, at: 0.07, ...C }); },
    // Controls
    // On is a brighter tick with a high note; off is a duller tick with a lower one.
    toggleOn: () => { snip(5200, 0.07, { q: 2.2 }); tone(1760, 0.035, { vol: 0.03, at: 0.02, ...C }); },
    toggleOff: () => { snip(3600, 0.06, { q: 2 }); tone(1175, 0.035, { vol: 0.025, at: 0.02, ...C }); },
    select: () => { snip(5600 * jitter(0.05), 0.07, { q: 2.4 }); tone(1976, 0.04, { vol: 0.03, at: 0.02, ...C }); },
    rowHover: () => snip(6000 * jitter(0.1), 0.03, { q: 2.5 }),
    focus: () => snip(6200, 0.035, { q: 3 }),
    link: () => { snip(5400, 0.06, { q: 2.2 }); tone(1760, 0.04, { vol: 0.03, ...C }); },
    row: () => snip(4600 * jitter(0.08), 0.06, { q: 2 }),
    drop: () => { snip(2200, 0.09, { q: 1.4 }); tone(440, 0.05, { to: 294, vol: 0.04, ...C }); },
    copy: () => { snip(6000, 0.05, { q: 2.5 }); snip(7200, 0.04, { q: 2.5, at: 0.035 }); },
    // A falling flutter: the reverse of whoosh.
    trash: () => [3200, 2400, 1700].forEach((f, i) => snip(f, 0.06, { q: 1.8, at: i * 0.025 })),
    // Two dull taps: clearly "no", without the old square-wave buzz.
    deny: () => { snip(1600, 0.08, { q: 1.2 }); snip(1400, 0.07, { q: 1.2, at: 0.07 }); },
    slide: () => snip(5000 * jitter(0.15), 0.025, { q: 3 }),
    // Resizing a panel: the terminal's show/hide flutter (whoosh), played again for each step of the drag.
    ratchet: () => [2500, 3500, 4800, 6200].forEach((f, i) => snip(f, 0.035, { q: 2, at: i * 0.018 })),
    keyDel: () => snip(3600 * jitter(0.2), 0.035, { q: 2 }),
    keyEnter: () => { snip(3000, 0.05, { q: 1.8 }); tone(1175, 0.03, { vol: 0.02, ...C }); },
    remove: () => { snip(4400, 0.05, { q: 2 }); snip(3000, 0.04, { q: 2, at: 0.03 }); },
    // Agent thinking (a soft questioning lift), answer text streaming in, and a fresh answer arriving
    think: () => { tone(1175, 0.05, { vol: 0.035, ...C }); tone(1568, 0.07, { vol: 0.03, at: 0.05, ...C }); },
    stream: () => snip(6500 * jitter(0.2), 0.02, { q: 3 }),
    // While the model thinks: a single soft low pulse, like a status light blinking (see thinkingHum)
    hum: () => tone(587, 0.09, { vol: 0.018, ...C }),
    answer: () => { tone(1175, 0.06, { vol: 0.045, ...C }); tone(1760, 0.12, { vol: 0.04, at: 0.05, ...C }); },
  };
  type Sound = keyof typeof SOUNDS;
  // Fast repeating sounds (typing, tool lines) are spaced out so they stay ticks and don't buzz.
  const GAP: Partial<Record<Sound, number>> = { key: 18, keyDel: 18, keyEnter: 18, tool: 40, rowHover: 60, hover: 50, slide: 35, ratchet: 70, stream: 90, remove: 70, trash: 200, drop: 150 };
  const last: Partial<Record<Sound, number>> = {};
  const AMBIENT = new Set<Sound>(['key', 'keyDel', 'keyEnter', 'stream', 'hum', 'tool', 'rowHover', 'hover', 'slide', 'ratchet']);
  // Left–right position of the last press, hover or focused box, as a gentle pan (±0.35 at the window edges).
  let place = 0;
  let placeAt = -Infinity;
  const setPlace = (x: number) => { place = Math.max(-1, Math.min(1, (x / Math.max(1, innerWidth)) * 2 - 1)) * 0.35; placeAt = performance.now(); };
  document.addEventListener('pointerdown', e => setPlace(e.clientX), { capture: true, passive: true });
  document.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') setPlace(e.clientX); }, { capture: true, passive: true });
  document.addEventListener('focusin', e => {
    const r = (e.target as Element).getBoundingClientRect?.();
    if (r && r.width) setPlace(r.left + Math.min(r.width / 2, 200));
  }, true);
  document.addEventListener('keydown', () => { placeAt = performance.now(); }, { capture: true, passive: true });

  function play(name: Sound): void {
    if (!on || !volume || document.hidden) return;
    // Silent while Breeze is starting: start-up restores tabs and focuses the editor, which would otherwise
    // tick and chirp before you have touched anything.
    if (document.documentElement.hasAttribute('data-starting')) return;
    if (!ctx) unlock(); // a sound asked for before the first gesture (or after the context was lost)
    if (!ctx) return;
    const now = performance.now();
    const gap = GAP[name];
    if (gap) {
      if (now - (last[name] ?? -Infinity) < gap) return;
      last[name] = now;
    }
    // Background sounds (typing, streaming, the thinking hum, hovers) don't count as a control's own sound, or a
    // click or focus landing next to one would stay silent.
    if (!AMBIENT.has(name)) lastAt = now;
    anyAt = now;
    // Leans toward where you just clicked or typed; a sound nobody asked for (an agent answering) sits centre.
    panNow = now - placeAt < 1500 ? place : 0;
    dryNow = AMBIENT.has(name);
    heard(1500); // the longest blip, with its room tail
    // Chromium suspends an idle context (and Windows can interrupt one when the audio device changes). Notes
    // scheduled while it is paused would land in the past and be dropped, so they wait for it to run again.
    if (ctx.state !== 'running') {
      const c = ctx;
      c.resume().then(() => { if (c.state === 'running') SOUNDS[name](); }).catch(() => { ctx = null; master = null; });
      return;
    }
    SOUNDS[name]();
  }

  // The effort slider's charge hum, held for as long as the pointer is on the slider. It spins up from a low growl
  // to the current effort's level, then keeps whirring there: a filtered saw pair under a tremolo. More effort is
  // higher, brighter, louder and pulses faster; Extra adds a crackle. set() glides to a new level (with a small
  // "ready" ping), stop() powers it down. The menu owns the handle, so it never plays anywhere else.
  // With fast mode on (the model card's lightning) a bright square whine rides on top and each step zaps; with
  // ultracode on a looped patter of square "compute" blips runs under it and each step chirps a short arpeggio.
  interface HumFlavor { fast?: boolean; ultra?: boolean }
  interface ChargeHum { set(level: number, max: boolean): void; flavor(f: HumFlavor): void; stop(): void }
  function chargeHum(level: number, max = false, flavor: HumFlavor = {}): ChargeHum {
    const none: ChargeHum = { set() {}, flavor() {}, stop() {} };
    if (!on || !volume || document.hidden || document.documentElement.hasAttribute('data-starting')) return none;
    if (!ctx) unlock();
    if (!ctx || !master) return none;
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    const c = ctx;
    const t0 = c.currentTime + 0.012;
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, t0);
    const pan = c.createStereoPanner();
    pan.pan.value = performance.now() - placeAt < 1500 ? place : 0;
    out.connect(pan).connect(master);
    if (verb) pan.connect(verb);
    // Tremolo: the pulse of something spinning.
    const trem = c.createGain();
    trem.gain.value = 0.7;
    const lfo = c.createOscillator();
    const depth = c.createGain();
    depth.gain.value = 0.3;
    lfo.connect(depth).connect(trem.gain);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.connect(trem).connect(out);
    const voices: [OscillatorNode, number][] = [];
    for (const [type, mult, cents, lvl] of [['sawtooth', 1, 0, 0.55], ['sawtooth', 1, 11, 0.35], ['sine', 0.5, 0, 0.8]] as const) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.detune.value = cents;
      g.gain.value = lvl;
      o.frequency.setValueAtTime(70 * mult, t0); // starts low: the spin-up
      o.connect(g).connect(lp);
      voices.push([o, mult]);
    }
    // A slow pitch wobble so the held whine breathes instead of droning flat.
    const wob = c.createOscillator();
    const wobDepth = c.createGain();
    wob.frequency.value = 0.7;
    wobDepth.gain.value = 12; // cents
    wob.connect(wobDepth);
    for (const [o] of voices) wobDepth.connect(o.detune);
    // Extra's crackle: a looped buffer of sparse random clicks.
    const crackLen = Math.floor(c.sampleRate * 0.5);
    const crackBuf = c.createBuffer(1, crackLen, c.sampleRate);
    const cd = crackBuf.getChannelData(0);
    for (let i = 0; i < crackLen; i++) cd[i] = secureRandom() < 0.03 ? secureRandom() * 2 - 1 : 0;
    const crack = c.createBufferSource();
    crack.buffer = crackBuf;
    crack.loop = true;
    const cbp = c.createBiquadFilter();
    cbp.type = 'bandpass';
    cbp.frequency.value = 4500;
    const cg = c.createGain();
    cg.gain.setValueAtTime(0, t0);
    crack.connect(cbp).connect(cg).connect(out);
    // Fast mode's whine: a square two octaves up, past the low-pass so it stays bright at low effort.
    const zip = c.createOscillator();
    const zg = c.createGain();
    zip.type = 'square';
    zip.frequency.setValueAtTime(280, t0);
    zg.gain.setValueAtTime(0, t0);
    wobDepth.connect(zip.detune);
    zip.connect(zg).connect(trem);
    voices.push([zip, 4]);
    // Ultracode's patter: 12 short square blips on the pentatonic scale, looped.
    const patLen = Math.floor(c.sampleRate * 0.72);
    const patBuf = c.createBuffer(1, patLen, c.sampleRate);
    const pd = patBuf.getChannelData(0);
    const PENTA = [523, 587, 659, 784, 880, 1047, 1175, 1319];
    for (let b = 0; b < 12; b++) {
      const f = PENTA[Math.floor(secureRandom() * PENTA.length)], start = Math.floor(b * patLen / 12), len = Math.floor(c.sampleRate * 0.022);
      for (let i = 0; i < len; i++) pd[start + i] = (Math.sin(2 * Math.PI * f * i / c.sampleRate) >= 0 ? 1 : -1) * (1 - i / len);
    }
    const pat = c.createBufferSource();
    pat.buffer = patBuf;
    pat.loop = true;
    const pg = c.createGain();
    pg.gain.setValueAtTime(0, t0);
    pat.connect(pg).connect(out);
    for (const n of [...voices.map(v => v[0]), lfo, wob]) n.start(t0);
    crack.start(t0);
    pat.start(t0);

    let stopped = false;
    let flav: HumFlavor = flavor;
    const flavorGains = (now: number) => {
      zg.gain.setTargetAtTime(flav.fast ? 0.09 : 0, now, 0.06);
      pg.gain.setTargetAtTime(flav.ultra ? 0.16 : 0, now, 0.06);
    };
    const apply = (lv: number, mx: boolean, first: boolean) => {
      const L = Math.max(0, Math.min(1, lv));
      const now = c.currentTime + (first ? 0.012 : 0);
      const glide = first ? 0.12 + L * 0.12 : 0.08; // spin-up is slower than a step change
      const f = 120 + L * 260;
      for (const [o, mult] of voices) o.frequency.setTargetAtTime(f * mult, now, glide);
      lp.frequency.setTargetAtTime(500 + L * 2600, now, glide);
      lp.Q.setTargetAtTime(3 + L * 7, now, glide);
      lfo.frequency.setTargetAtTime(5 + L * 13 + (mx ? 8 : 0) + (flav.fast ? 10 : 0), now, glide);
      out.gain.setTargetAtTime(0.022 + L * 0.026, now, first ? 0.06 : 0.05);
      cg.gain.setTargetAtTime(mx ? 0.22 : 0, now, 0.08);
      if (!first) { snip(4000 + L * 2500, 0.06, { q: 2 }); tone(587 * Math.pow(2, L * 1.2), 0.08, { vol: 0.045 + L * 0.02, ...C }); }
      if (!first && mx) [1175, 1480, 1760].forEach((fr, i) => tone(fr, 0.07, { vol: 0.04, at: 0.05 + i * 0.05, ...C }));
      if (!first && flav.fast) tone(f * 2, 0.09, { type: 'sawtooth', vol: 0.03, to: f * 8 });
      if (!first && flav.ultra) [784, 1047, 1319].forEach((fr, i) => tone(fr * (1 + L * 0.5), 0.04, { type: 'square', vol: 0.02, at: 0.03 + i * 0.035, ...C }));
    };
    flavorGains(c.currentTime + 0.012);
    apply(level, max, true);
    humming++;
    lastAt = anyAt = performance.now();
    return {
      set(lv, mx) { if (!stopped && on && volume) apply(lv, mx, false); },
      flavor(f) { if (stopped) return; flav = f; flavorGains(c.currentTime); },
      stop() {
        if (stopped) return;
        stopped = true;
        humming--;
        heard(500);
        const now = c.currentTime;
        // Powers down: the pitch sags as it fades.
        for (const [o, mult] of voices) o.frequency.setTargetAtTime(60 * mult, now, 0.08);
        out.gain.cancelScheduledValues(now);
        out.gain.setValueAtTime(out.gain.value, now);
        out.gain.setTargetAtTime(0.0001, now, 0.05);
        for (const n of [...voices.map(v => v[0]), lfo, wob, crack, pat]) { try { n.stop(now + 0.35); } catch { /* already stopped */ } }
      },
    };
  }

  // The model card's mode toggles: fast mode switches on with a rising zap, ultracode with a run of square "compute"
  // blips, persistent mode with three rising notes; switching any off is one falling blip.
  function modeSound(kind: 'fast' | 'ultra' | 'persist', turnedOn: boolean): void {
    if (!on || !volume || document.hidden) return;
    if (!ctx) unlock();
    if (!ctx) return;
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    lastAt = anyAt = performance.now(); // the button's own sound: no extra click
    panNow = performance.now() - placeAt < 1500 ? place : 0;
    dryNow = false;
    heard(900);
    if (!turnedOn) tone(880, 0.09, { type: 'triangle', vol: 0.05, to: 440, ...C });
    else if (kind === 'fast') { tone(300, 0.14, { type: 'sawtooth', vol: 0.035, to: 2400 }); snip(6500, 0.07, { q: 3, at: 0.1 }); tone(1760, 0.08, { vol: 0.05, at: 0.12, ...C }); }
    else if (kind === 'ultra') [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.05, { type: 'square', vol: 0.022, at: i * 0.045, ...C }));
    else [440, 660, 880].forEach((f, i) => tone(f, 0.12, { vol: 0.04, at: i * 0.06, ...C }));
  }

  // Super Error Alert's siren (Settings → General → Sound): a wailing two-tone horn that rises and falls for `secs`.
  // It is asked for on purpose, so it plays even with the click sounds muted; only a volume of 0 silences it. It is
  // off the pentatonic scale on purpose too: an alarm is meant to clash.
  function siren(secs = 3): void {
    if (!volume) return;
    if (!ctx) unlock();
    if (!ctx || !master) return;
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    const c = ctx, t0 = c.currentTime + 0.02, t1 = t0 + secs;
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.exponentialRampToValueAtTime(0.16, t0 + 0.08);
    out.gain.setValueAtTime(0.16, t1 - 0.25);
    out.gain.exponentialRampToValueAtTime(0.0001, t1);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    out.connect(lp).connect(master);
    // The wail: each horn's pitch swings between 650 Hz and 1350 Hz, up and down every 0.75 s.
    const lfo = c.createOscillator(), depth = c.createGain();
    lfo.type = 'triangle';
    lfo.frequency.value = 1 / 0.75;
    depth.gain.value = 350;
    lfo.connect(depth);
    const horns = [['sawtooth', 1000, 0.5], ['square', 1006, 0.25]] as const;
    const oscs = horns.map(([type, f, v]) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.value = f;
      depth.connect(o.frequency);
      g.gain.value = v;
      o.connect(g).connect(out);
      return o;
    });
    for (const o of [lfo, ...oscs]) { o.start(t0); o.stop(t1 + 0.05); }
    heard(secs * 1000 + 500);
  }

  // The menu item mutes; the slider in Settings → General sets the level (0 is silent).
  function toggle(): void {
    unlock();
    on = !on;
    store.set('breeze.sound', on);
    if (!on) void ctx?.suspend().catch(() => {}); // the siren wakes it when it is asked for
    play('tick');
  }
  function setVolume(v: number): void {
    unlock();
    volume = Math.max(0, Math.min(100, Math.round(v)));
    store.set('breeze.volume', volume);
    if (volume && !on) { on = true; store.set('breeze.sound', on); }
    if (master) master.gain.value = gainFor(volume);
  }

  // Everything you can press makes a sound that fits what it is. The kind is read before the click lands (a switch
  // still shows its old state then); it plays after, unless the control's own handler already made a sound.
  const KINDS: [string, Sound | ((el: Element) => Sound)][] = [
    ['.switch, [role="switch"], input[type="checkbox"], input[type="radio"]', el => (el.getAttribute('aria-checked') === 'true' || (el as HTMLInputElement).checked) ? 'toggleOff' : 'toggleOn'],
    ['[data-close], .set-close', 'close'],
    // Closing a tab or dropping a chip is a removal: its sound plays on the press, not after the fold-away.
    ['[data-close-tab], .tab-close, .term-tab-close, .attachment-del, .x-btn', 'remove'],
    ['.menu-item', el => el.classList.contains('has-sub') ? 'tick' : 'select'],
    ['.tab, [role="tab"], [data-set-tab], .seg button', 'tab'],
    // Picking one of a set (Home's agent cards): the same sound as choosing from a menu.
    ['[role="radio"]', 'select'],
    ['[data-copy], .copy-btn', 'copy'],
    ['a[href]', 'link'],
    ['.tree-item, .row, [role="option"], [role="menuitem"], .chat-file-chip, .card', 'row'],
    ['button, [role="button"], summary, select, label, .btn, .pill-btn', 'click'],
    // Source control rows (changes, checkpoints): after buttons, so a row's own stage/discard buttons still click.
    ['.scm-row, .commit, .commit-detail-row', 'row'],
  ];
  const kindOf = (t: EventTarget | null): Sound | null => {
    if (!(t instanceof Element)) return null;
    // Hold-to-delete buttons make their own sound when the hold completes; the release's click stays silent.
    if (t.closest('[data-hold]')) return null;
    for (const [sel, s] of KINDS) {
      const el = t.closest(sel);
      if (!el) continue;
      if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return null; // denied on the press
      return typeof s === 'function' ? s(el) : s;
    }
    return null;
  };
  // What was pressed, read on the press: a control that redraws itself under the pointer hands the click to its
  // parent, which would otherwise make no sound.
  let downKind: Sound | null = null;
  let downAt = -Infinity;
  document.addEventListener('click', e => {
    const kind = kindOf(e.target) ?? (performance.now() - downAt < 800 ? downKind : null);
    downKind = null;
    if (!kind) return;
    // Close buttons often stop the click from bubbling, so a removal sounds right here instead of after.
    if (kind === 'remove') { play('remove'); return; }
    // Played once the click has been handled (many handlers stop it bubbling, so this can't wait for it to come
    // back up), unless the control made its own sound meanwhile.
    const at = performance.now();
    setTimeout(() => { if (lastAt < at) play(kind); }, 0);
  }, true);
  // Disabled buttons swallow clicks, so they're caught on the press instead.
  document.addEventListener('pointerdown', e => {
    if (e.button === 0) { downKind = kindOf(e.target); downAt = performance.now(); }
    const el = (e.target as Element).closest?.('button:disabled, [aria-disabled="true"]');
    if (el && e.button === 0) play('deny');
  }, true);
  // Text boxes chirp on focus; dropdown pickers and sliders answer their changes.
  document.addEventListener('focusin', e => {
    const el = e.target as HTMLElement;
    // A box focused for you as something closes (the next file after a tab's X) stays quiet.
    if (el.matches?.('input:not([type="range"], [type="checkbox"], [type="radio"]), textarea, [contenteditable="true"]') && performance.now() - lastAt > 120 && performance.now() - (last.remove ?? -Infinity) > 600) play('focus');
  });
  document.addEventListener('change', e => { if ((e.target as Element).matches?.('select')) play('select'); });
  document.addEventListener('input', e => { if ((e.target as Element).matches?.('input[type="range"]')) play('slide'); });
  // Dragging any resize handle clicks like a wheel turning: one detent per 24px the pointer travels. Every resizer
  // marks the drag on the page (layout.ts's sashes, the split editor and debug panes: body.resizing / resizing-h;
  // the board's sashes and code view handle: html.board-resizing-x / -y), so this one listener covers them all.
  const DETENT = 30;
  let dragX: number | null = null, dragY = 0, travel = 0;
  const resizingNow = () => {
    const b = document.body?.classList, h = document.documentElement.classList;
    return !!b && (b.contains('resizing') || b.contains('resizing-h')) || h.contains('board-resizing-x') || h.contains('board-resizing-y');
  };
  document.addEventListener('pointermove', e => {
    if (!resizingNow()) { dragX = null; travel = 0; return; }
    if (dragX !== null) travel += Math.abs(e.clientX - dragX) + Math.abs(e.clientY - dragY);
    dragX = e.clientX; dragY = e.clientY;
    if (travel >= DETENT) { travel %= DETENT; play('ratchet'); }
  }, { capture: true, passive: true });
  // Caught on the way down: some drop zones stop the event before it would bubble back up here.
  document.addEventListener('drop', () => play('drop'), true);
  // Typing anywhere in Breeze ticks (the editor's own ticks fall inside the same gap, so they never double up).
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat && e.key !== 'Backspace') return;
    const el = e.target as HTMLElement;
    if (!el.matches?.('input:not([type="range"], [type="checkbox"], [type="radio"]), textarea, [contenteditable="true"], [contenteditable=""]')) return;
    if (e.key === 'Backspace' || e.key === 'Delete') play('keyDel');
    else if (e.key === 'Enter') play('keyEnter');
    else if (e.key.length === 1) play('key');
  }, true);
  // Things that leave the page (a tab, a chip, a toast, a message) make a small falling sound. A redraw that takes
  // items out and puts as many back in the same moment is not a removal, and text edits are never counted.
  const REMOVABLE = '.tab, .term-tab, .attachment-chip, .chat-file-chip, .chat-img-wrap, .toast, .msg, .card, .tool-line, .run-done';
  const count = (nodes: NodeList[]) => {
    let n = 0;
    for (const list of nodes) for (const node of list) {
      if (!(node instanceof Element)) continue;
      if (node.matches(REMOVABLE)) n++;
      n += node.querySelectorAll(REMOVABLE).length;
    }
    return n;
  };
  const removals = new MutationObserver(all => {
    if (!wanted()) return;
    // Code lines and terminal rows are redrawn constantly; nothing there is a removal worth hearing.
    const records = all.filter(r => !(r.target as Element).closest?.('.editor, .term-body'));
    if (!records.length) return;
    const gone = count(records.map(r => r.removedNodes));
    if (!gone || gone <= count(records.map(r => r.addedNodes))) return;
    // The control that removed it already made its sound (a tab's X sounds on the press, before the fold-away ends).
    if (performance.now() - anyAt < 120 || performance.now() - (last.remove ?? -Infinity) < 700 || performance.now() - (last.trash ?? -Infinity) < 1500) return;
    if (records.some(r => (r.target as Element).closest?.('#menuRoot, #modalRoot, .menu'))) return; // menus and dialogs have their own close sounds
    play('remove');
  });
  addEventListener('DOMContentLoaded', () => removals.observe(document.body, { childList: true, subtree: true }));
  if (document.body) removals.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('copy', () => play('copy'));
  // Buttons hover like the website's; menu rows and list rows give a fainter tick. Only when the pointer itself
  // moved onto them: the page appearing under a still pointer (at start-up, behind the loading screen) or a menu
  // opening beneath it fires the same event, and stays quiet.
  let movedAt = -Infinity;
  document.addEventListener('pointermove', e => { if (e.movementX || e.movementY) movedAt = performance.now(); }, { capture: true, passive: true });
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse' || performance.now() - movedAt > 120) return;
    const t = e.target as Element;
    // Home's links, recent projects, rail and icon buttons too.
    const btn = t.closest?.('.btn, .ob-btn, #onboard :is(.icon-btn, .home-link, .home-row, .act-btn)');
    if (btn) { if (!btn.contains(e.relatedTarget as Node | null)) play('hover'); return; }
    const row = t.closest?.('.menu-item, [role="option"], .tree-item, .scm-row, .commit, .commit-detail-row');
    if (row && !row.contains(e.relatedTarget as Node | null)) play('rowHover');
  });

  return { play, chargeHum, modeSound, siren, toggle, setVolume, get on() { return on; }, get volume() { return on ? volume : 0; } };
})();

