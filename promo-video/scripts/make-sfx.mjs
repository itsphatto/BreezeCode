// Synthesises every sound effect procedurally into public/sfx/*.wav (44.1 kHz mono 16-bit).
// No sample files: each effect is oscillators, seeded noise and a state-variable filter.
import { writeFileSync, mkdirSync } from "node:fs";

const SR = 44100;
const out = new URL("../public/sfx/", import.meta.url);
mkdirSync(out, { recursive: true });

let seed = 1234567;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
const buf = (sec) => new Float32Array(Math.round(sec * SR));
const TAU = Math.PI * 2;

// Chamberlin state-variable filter; returns {lp, bp, hp} per sample.
const svf = () => {
  let lp = 0, bp = 0;
  return (x, fc, q = 0.7) => {
    const f = 2 * Math.sin((Math.PI * Math.min(fc, SR / 6)) / SR);
    const hp = x - lp - bp / q;
    bp += f * hp;
    lp += f * bp;
    return { lp, bp, hp };
  };
};

const write = (name, data, gain = 0.9) => {
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  const k = peak ? gain / peak : 0;
  const b = Buffer.alloc(44 + data.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + data.length * 2, 4); b.write("WAVE", 8);
  b.write("fmt ", 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(data.length * 2, 40);
  data.forEach((v, i) => b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * k * 32767))), 44 + i * 2));
  writeFileSync(new URL(name + ".wav", out), b);
  console.log("wrote", name, (data.length / SR).toFixed(2) + "s");
};

const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
const sat = (x, d = 2) => Math.tanh(x * d) / Math.tanh(d);

// Kick-style body: pitch drop sine.
const kick = (t, f0, f1, k, d) => Math.sin(TAU * (f1 * t + ((f0 - f1) / k) * (1 - Math.exp(-k * t)))) * env(t, 0.002, d);

// --- vinyl scratch: a fake record (saw chord + noise) played at a rate that whips back and forth
{
  const d = buf(0.75), f = svf();
  let ph = 0, pos = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    // rate curve: forward, hard back, forward, slow down
    const r = t < 0.12 ? 1 + t * 6 : t < 0.3 ? -2.2 * Math.sin(((t - 0.12) / 0.18) * Math.PI) : t < 0.5 ? 2.4 * Math.sin(((t - 0.3) / 0.2) * Math.PI) : 1.2 * Math.exp(-(t - 0.5) * 9);
    pos += r / SR; ph += (r * 180) / SR;
    const saw = ((ph * 1) % 1) * 2 - 1 + 0.6 * (((ph * 1.5) % 1) * 2 - 1) + 0.4 * (((ph * 2.02) % 1) * 2 - 1);
    const n = f(rnd() + 0.3 * saw, 300 + Math.abs(r) * 1500, 2.5).bp;
    d[i] = sat((0.5 * saw * Math.min(1, Math.abs(r)) + 1.4 * n) * env(t, 0.005, 0.5), 1.6);
  }
  write("scratch", d);
}

// --- stamp thud
{
  const d = buf(0.6), f = svf();
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    d[i] = sat(kick(t, 160, 42, 30, 0.18) * 1.2 + f(rnd(), 900).lp * env(t, 0.001, 0.03) * 0.8, 2.5);
  }
  write("thud", d);
}

// --- big impact (red X slam, card clashes): kick + crack + low rumble
{
  const d = buf(1.2), f = svf(), g = svf();
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const crack = f(rnd(), 2500, 0.9).bp * env(t, 0.0005, 0.045);
    const rumble = g(rnd(), 120).lp * env(t, 0.01, 0.35) * 3;
    d[i] = sat(kick(t, 220, 38, 25, 0.3) * 1.3 + crack * 1.4 + rumble, 2.2);
  }
  write("impact", d);
}

// --- censor bleep: 1 kHz sine with 6 ms edges
{
  const d = buf(0.42);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, T = d.length / SR;
    d[i] = Math.sin(TAU * 1000 * t) * Math.min(1, t / 0.006, (T - t) / 0.006);
  }
  write("bleep", d, 0.6);
}

// --- UI tick
{
  const d = buf(0.06), f = svf();
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    d[i] = Math.sin(TAU * 3200 * t) * env(t, 0.0005, 0.008) + f(rnd(), 6000).hp * env(t, 0.0002, 0.003) * 0.5;
  }
  write("tick", d, 0.7);
}

// --- mechanical key clack (down + up click)
{
  const d = buf(0.09), f = svf(), g = svf();
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const down = f(rnd(), 2200, 1.4).bp * env(t, 0.0003, 0.006) + Math.sin(TAU * 420 * t) * env(t, 0.0005, 0.01) * 0.4;
    const t2 = t - 0.045;
    const up = t2 > 0 ? g(rnd(), 3500, 1.2).bp * env(t2, 0.0003, 0.004) * 0.55 : 0;
    d[i] = down + up;
  }
  write("clack", d, 0.75);
}

// --- whoosh (band-passed noise sweeping up then down)
{
  const d = buf(0.7), f = svf();
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, p = t / 0.7;
    const fc = 250 + 3200 * Math.sin(Math.PI * Math.min(1, p * 1.1)) ** 2;
    d[i] = f(rnd(), fc, 1.8).bp * Math.sin(Math.PI * p) ** 1.5;
  }
  write("whoosh", d, 0.8);
}

// --- short card slide
{
  const d = buf(0.28), f = svf();
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, p = t / 0.28;
    d[i] = f(rnd(), 1800 + 2500 * p, 2.2).bp * Math.sin(Math.PI * p) ** 0.8;
  }
  write("slide", d, 0.6);
}

// --- high-speed rush / zip (rising whine + airy noise)
{
  const d = buf(1.6), f = svf();
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, p = t / 1.6;
    ph += (300 + 2600 * p * p) / SR;
    const whine = Math.sin(TAU * ph) * 0.35 + Math.sin(TAU * ph * 2.01) * 0.15;
    d[i] = (f(rnd(), 1500 + 6000 * p, 1.1).bp * 1.2 + whine) * Math.min(1, t / 0.05) * (1 - p) ** 0.6;
  }
  write("zip", d, 0.8);
}

// --- rising filter sweep for the brain zoom (the whole 10.7 s scene, peaking into the song's gap)
{
  const T = 10.4, d = buf(T), f = svf(), g = svf();
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, p = t / T;
    const fc = 150 * Math.pow(60, p);
    ph += (110 * Math.pow(4, p)) / SR;
    const pad = ((ph % 1) * 2 - 1) * 0.5 + (((ph * 1.498) % 1) * 2 - 1) * 0.35;
    const x = g(pad, fc, 3).lp + f(rnd(), fc * 1.3, 4).bp * 0.6;
    d[i] = x * (0.15 + 0.85 * p * p) * Math.min(1, (T - t) / 0.08);
  }
  write("riser", d, 0.7);
}

// --- resolution chime (bell partials)
{
  const d = buf(2.2);
  const parts = [[880, 1, 0.9], [1320, 0.6, 0.7], [1760, 0.45, 0.5], [2637, 0.25, 0.35], [3520, 0.15, 0.25]];
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    let s = 0;
    for (const [fr, a, dec] of parts) s += a * Math.sin(TAU * fr * t) * env(t, 0.002, dec);
    d[i] = s;
  }
  write("chime", d, 0.65);
}

// --- button click
{
  const d = buf(0.1), f = svf();
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    d[i] = f(rnd(), 1800, 1.6).bp * env(t, 0.0003, 0.007) + Math.sin(TAU * 900 * t) * env(t, 0.0005, 0.012) * 0.6;
  }
  write("click", d, 0.8);
}

// --- frame-drop glitch (bit-crushed buzz bursts)
{
  const d = buf(0.5);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const gate = Math.floor(t * 28) % 3 !== 1 ? 1 : 0;
    const v = Math.sin(TAU * 110 * t) + 0.5 * ((Math.floor(t * 2400) % 2) * 2 - 1);
    d[i] = Math.round(v * 3) / 3 * gate * env(t, 0.002, 0.25);
  }
  write("glitch", d, 0.55);
}

// --- sub-bass hit for the lockup
{
  const d = buf(3.2), f = svf();
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const body = Math.sin(TAU * (40 * t + (45 / 6) * (1 - Math.exp(-6 * t)))) * env(t, 0.004, 1.1);
    const punch = kick(t, 180, 60, 40, 0.06) * 0.7;
    const air = f(rnd(), 400).lp * env(t, 0.001, 0.05) * 0.6;
    d[i] = sat(body * 1.3 + punch + air, 1.8);
  }
  write("sub", d, 0.95);
}
