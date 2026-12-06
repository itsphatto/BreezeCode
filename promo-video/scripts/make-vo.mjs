// Generates each voiceover line with ElevenLabs (with character timestamps) into public/vo/,
// and writes public/vo/timing.json: duration of each line, word start times, and the bleep span.
// Key: ELEVENLABS_API_KEY in the environment or in ../.env (gitignored).
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
// promo-video/.env first, then the repo root's .env
for (const envFile of [new URL(".env", root), new URL("../.env", root)]) {
  if (process.env.ELEVENLABS_API_KEY || !existsSync(envFile)) continue;
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*?)"?\s*$/);
    if (m && m[1] === "ELEVENLABS_API_KEY") process.env[m[1]] = m[2];
  }
}
const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw new Error("ELEVENLABS_API_KEY is not set (env or promo-video/.env)");

// Brian: deep, confident narration. Override with VOICE_ID.
const voiceId = process.env.VOICE_ID || "nPczCjzI2devNBz1zQrb";

const LINES = [
  { id: "01a-frozen", text: "Frozen. Again." },
  { id: "01-sucks", text: "Your code editor SUCKS." },
  { id: "02-squad", text: "Why use one AI agent... when you can run a whole squad?" },
  { id: "02b-split", text: "Tag Claude and Codex in one prompt. They split the work and build side by side." },
  { id: "03-brain", text: "With a second brain that remembers your project." },
  { id: "03b-memory", text: "Facts, decisions, and the files they touch, kept across every chat." },
  { id: "04a-watch", text: "Watch your agents do the work..." },
  { id: "04b-dont", text: "...or don't." },
  { id: "04c-vibe", text: "Vibe Code Mode tells you when your code is ready." },
  { id: "05-rust", text: "File engine written in Rust, so it's fucking fast!", bleep: "fucking" },
  { id: "05b-bench", text: "It opened a five hundred megabyte file faster than VS Code." },
  { id: "06-duel", text: "Pull request conflict? No problem. Agents argue it out, and fix it." },
  { id: "06b-judge", text: "A judge reads both sides and writes the merge." },
  { id: "07-review", text: "You're the reviewer now." },
  { id: "07b-approve", text: "Check the changes. Approve. Done." },
  { id: "08-basics", text: "Plus all the basics." },
  { id: "08b-tools", text: "Terminal, Git, a real debugger, live preview. Press F5, and it runs." },
  { id: "09-brand", text: "Breeze Code. Turn ideas into reality." },
];

mkdirSync(new URL("public/vo/", root), { recursive: true });
const timingFile = new URL("public/vo/timing.json", root);
const timing = existsSync(timingFile) ? JSON.parse(readFileSync(timingFile, "utf8")) : {};
const force = process.argv.includes("--force");

for (const line of LINES) {
  // already generated: keep it (no API spend). --force regenerates everything.
  if (!force && timing[line.id] && existsSync(new URL(`public/vo/${line.id}.mp3`, root))) continue;
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      text: line.text,
      model_id: "eleven_multilingual_v2",
      voice_settings: { stability: 0.38, similarity_boost: 0.8, style: 0.55, use_speaker_boost: true },
    }),
  });
  if (!res.ok) throw new Error(`${line.id}: ${res.status} ${await res.text()}`);
  const json = await res.json();
  writeFileSync(new URL(`public/vo/${line.id}.mp3`, root), Buffer.from(json.audio_base64, "base64"));

  const { characters: ch, character_start_times_seconds: st, character_end_times_seconds: en } = json.alignment;
  const text = ch.join("");
  // word list with start/end seconds
  const words = [];
  for (const m of text.matchAll(/[A-Za-z']+/g)) words.push({ w: m[0], start: st[m.index], end: en[m.index + m[0].length - 1] });
  const entry = { duration: en[en.length - 1], words };
  if (line.bleep) {
    const w = words.find((x) => x.w.toLowerCase() === line.bleep);
    if (!w) throw new Error(`${line.id}: bleep word not found`);
    entry.bleep = { start: w.start, end: w.end };
  }
  timing[line.id] = entry;
  console.log(line.id, entry.duration.toFixed(2) + "s");
}

writeFileSync(new URL("public/vo/timing.json", root), JSON.stringify(timing, null, 2));
console.log("wrote public/vo/timing.json");
