// Writes the onboarding page into site/. It runs the app's own setup: its markup, styles, motion and launch are cut out
// of src/renderer, so only the sample data around them (onboarding.js) lives here. Run: node design/onboarding/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { cards } from '../system/src/h.mjs';
import '../system/src/cards-a.mjs';

const here = import.meta.dirname, root = path.join(here, '../..'), out = path.join(here, 'site');
const read = f => fs.readFileSync(path.join(root, 'src/renderer', f), 'utf8').replaceAll('\r\n', '\n').replaceAll('../../assets/', 'assets/');
// The text from `from` up to `to`; both must be there, so a change in the app fails the build instead of the page.
function cut(src, from, to) {
  const a = src.indexOf(from), b = src.indexOf(to, a + from.length);
  if (a < 0 || b < 0) throw new Error(`the app changed, not found: ${a < 0 ? from : to}`);
  return src.slice(a, b);
}
const line = (src, start) => cut(src, `\n${start}`, '\n');
const rule = (src, start) => `${cut(src, `\n${start}`, '\n}')}\n}`;

const page = read('breeze.html'), css = read('breeze.css');
const core = read('breeze/core.ts'), platform = read('breeze/platform.ts'), setup = read('breeze/setup.ts'), langs = read('breeze/languages.ts'), agents = read('breeze/agents.ts'), steps = read('breeze/onboarding.ts'), init = read('breeze/init.ts');

/* ----- scripts ----- */
const app = [
  '// Cut from the app (src/renderer/breeze/*.ts) by build.mjs: change it there, not here.',
  ...['const ESCAPES', 'const esc ', 'const escAttr', 'const wait ', 'const SPRING '].map(s => line(core, s)),
  cut(core, 'const errMsg', '// Folders first'),
  cut(platform, 'const BRAND_ICONS', '// Browser preview only'),
  line(platform, 'const MONO_MARKS'), line(platform, 'const monoMark'),
  `const LINE_ICONS = {\n${platform.match(/^ {2}ob[A-Z]\w*: \[\[.*$/gm).join('\n')}\n};`,
  cut(platform, 'const formatAttr', '\nconst iconBody'), cut(platform, 'const iconBody', '// The speaker shows'),
  cut(platform, 'function svgIcon', '\n}\n') + '\n}', cut(platform, 'function paintIcons', '\n}\n') + '\n}',
  cut(agents, 'const MORPH_MS', 'const DOT_STYLES'), cut(core, 'const stillQuery', '\n};\n') + '\n};', cut(agents, 'interface CharBox', '// Where each visible dot is'),
  cut(read('breeze/power.ts'), 'function decorVisible', '\n}\n') + '\n}',
  cut(steps, 'const STEP = {', '// While setup is up, the window buttons'),
  cut(steps, 'const initialsOf', 'function renderUser'),
  cut(steps, 'const onboardSignin', 'function openSignIn'), cut(steps, 'api.auth.onEvent(', '\n// Hover icons'),
  cut(setup, 'const CLAUDE_ALIAS_LABELS', '\n'), cut(setup, 'function versionLabel', 'function cliAgentHtml'),
  cut(setup, 'function toolInstall', '// The install buttons in Settings'),
  cut(langs, 'const svg16', 'const page = ('), `const ICONS = {\n${[...new Set([...cut(setup, 'const OB_TOOLS', '\n};').matchAll(/icon: '(\w+)'/g)].map(m => m[1]))].map(k => line(cut(langs, "const ICONS", "\n};"), `  ${k}: `)).join('')}\n};`,
  cut(setup, "/* ----- Setup's agent and build tools", 'function renderDetection'),
  `const popReady = () => ${cut(read('../main/main.ts'), 'new Promise(done => {\n  const t0 = performance.now();', '`;\nlet splash')};`,
  cut(read('breeze/ui.ts'), 'function settleFrames', 'let modalOnClose'),
  cut(init, "const launch = $('#launch')", "// The program's very first start plays"),
].join('\n');

/* ----- styles ----- */
const base = [
  '/* Cut from the app (src/renderer/breeze.css) by build.mjs: change it there, not here. */',
  ...['InstrumentSans-Variable', 'Unbounded-500', 'GoogleSansCode-Latin.', 'GoogleSans-Thai'].map(f => css.match(/@font-face \{[^}]*\}/g).find(r => r.includes(f))),
  rule(css, ':root {'), rule(css, '* {'), rule(css, 'html,\nbody {'), rule(css, 'body {\n  background'), rule(css, 'button {'), rule(css, '.hidden {'), rule(css, '.sprite {'),
  rule(css, '.ico-svg {'), rule(css, '.avatar {'), rule(css, '.onboard {'), rule(css, '.ob-sky {'), rule(css, '.ob-step {'),
  '.onboard > .ob-sky { position: fixed; }', rule(css, '@keyframes rise {'), rule(css, '@keyframes spin {'),
  cut(read('launch.css'), ':root.splash:not(.go) :is(', '/* The signature colours').replaceAll('.splash', '.held'), // the splash's wait for the first drawing
  ...css.match(/^(?::where\(\.tm-run\)|\.tm-\w+) \{.*$/gm),
  rule(css, '.board-mark {'), ...css.match(/^\.board-mark-\w+ \{ mask-image.*$/gm),
].join('\n');

/* ----- pages ----- */
const search = 'The Breeze Code onboarding, playable: the launch, where the sky and the swirl logo pop out of the middle on a spring, then a welcome that moves on by itself, name, sign in, main agent and build tools, ending on Home. Each step morphs into the next over a violet and blue sky. A small bar at the bottom opens any step on its own, replays the launch or makes the next sign-in or install fail. Also: setup wizard, first-run flow, app prototype.';
const setupSteps = cut(page, '    <!-- Welcome:', '    <!-- 5 · Home');
const html = `<!DOCTYPE html>
<html lang="en" class="held" data-launching>
<head>
<meta charset="utf-8">
<title>Breeze Code onboarding</title>
<meta name="claude:search" content="${search}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="base.css">
<link rel="stylesheet" href="launch.css">
<link rel="stylesheet" href="setup.css">
<link rel="stylesheet" href="onboarding.css">
</head>
<body>
${cut(page, '  <div class="launch" id="launch"', '  <!-- Filters for')}
<svg class="sprite" width="0" height="0" aria-hidden="true">${['i-gh', 'i-lang-rust', 'i-lang-cpp', 'i-lang-java'].map(id => `${cut(page, `<symbol id="${id}"`, '</symbol>')}</symbol>`).join('')}</svg>
<main class="onboard" id="onboard">
    <div class="ob-sky" aria-hidden="true"></div>
    <div class="ob-bloom" aria-hidden="true"></div>
${setupSteps}
    <section class="ob-step home-step hidden" data-step="5"><div class="home-shell"><span class="home-head"></span><iframe id="home" title="Home"></iframe></div></section>
</main>
<div class="demo">
  <nav aria-label="Steps"><a href="#welcome">Welcome</a><a href="#name">Name</a><a href="#sign-in">Sign in</a><a href="#agent">Agent</a><a href="#tools">Tools</a></nav>
  <button id="replay" type="button">Replay launch</button>
  <label><input id="fail" type="checkbox"> Make the next try fail</label>
</div>
<div class="toast" id="toast" role="status" hidden></div>
<script src="onboarding.js"></script>
<script src="app.js"></script>
</body>
</html>
`;
// Home is the design system's own Home part, in a page of its own so the two sets of styles can't meet.
const home = cards.find(c => c.name === 'Home').html
  .replace('app no-side frame" style="height:520px;', 'app no-side" style="height:100%;')
  .replace('Welcome back, Mina', '<span id="homeTitle">Ready when you are</span>')
  .replace('A quiet Saturday is good for small fixes.', 'Open a folder, or just ask.');
if (!home.includes('id="homeTitle"') || !home.includes('style="height:100%;')) throw new Error('the Home part changed: update the replaces above');
const homePage = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<title>Breeze Code home</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="tokens.css">
<link rel="stylesheet" href="bundle.css">
<link rel="stylesheet" href="home.css">
</head>
<body class="ui">
${home}
<script src="bundle.js"></script>
<script>
Breeze.mount();
const greet = () => { // the name comes after the # (renderHome, onboarding.js)
  const name = decodeURIComponent(location.hash.slice(1));
  if (!name) return;
  document.getElementById('homeTitle').textContent = 'Ready when you are, ' + name.split(' ')[0];
  document.querySelector('.person').textContent = [...name][0].toUpperCase();
};
greet();
addEventListener('hashchange', greet);
</script>
</body>
</html>
`;

/* ----- everything into site/ ----- */
const sys = path.join(here, '../system/project');
const write = (f, text) => fs.writeFileSync(path.join(out, f), text);
write('app.js', stripTypeScriptTypes(app).replace(/[ \t]+$/gm, ''));
write('base.css', base);
write('launch.css', read('launch.css'));
write('setup.css', read('onboarding.css'));
write('index.html', html);
write('home.html', homePage);
for (const f of ['onboarding.js', 'onboarding.css', 'home.css', 'tokens.css']) fs.copyFileSync(path.join(here, f), path.join(out, f));
for (const f of ['bundle.css', 'bundle.js']) fs.copyFileSync(path.join(sys, 'components', f), path.join(out, f));
fs.cpSync(path.join(sys, 'fonts'), path.join(out, 'fonts'), { recursive: true });
const used = new Set([app, base, html, read('launch.css'), read('onboarding.css')].join('\n').match(/assets\/[\w./-]+\.(?:svg|png|woff2)/g));
for (const id of ['antigravity.png', 'codex.svg']) used.add(`assets/icons/${id}`); // built from its name (OB_COLOR_LOGOS)
for (const f of used) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.copyFileSync(path.join(root, f), path.join(out, f)); }
console.log(fs.readdirSync(out, { recursive: true }).join(' '));
