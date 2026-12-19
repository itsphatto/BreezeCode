// Writes the onboarding page into site/, from the design system's own parts. Run: node design/onboarding/build.mjs
// (Run design/system/build.mjs first if a part changed. tokens.css is the copy the design system's page generates.)
import fs from 'node:fs';
import path from 'node:path';
import { b, ib, seg, check, mark, winbtns, cards } from '../system/src/h.mjs';
import '../system/src/cards-a.mjs';

const here = import.meta.dirname, sys = path.join(here, '../system/project'), out = path.join(here, 'site');
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
for (const f of fs.readdirSync(path.join(sys, 'fonts'))) fs.copyFileSync(path.join(sys, 'fonts', f), path.join(out, 'fonts', f));
for (const f of ['bundle.css', 'bundle.js']) fs.copyFileSync(path.join(sys, 'components', f), path.join(out, f));
for (const f of ['tokens.css', 'onboarding.css', 'motion.js', 'onboarding.js']) fs.copyFileSync(path.join(here, f), path.join(out, f));
fs.copyFileSync(path.join(here, '../../src/renderer/launch.css'), path.join(out, 'launch.css')); // the app's own launch

const button = (html, attrs) => html.replace('<button', `<button ${attrs}`);
const link = (t, page) => `<a class="link" href="https://breezecode.site/${page}.html" target="_blank" rel="noopener">${t}</a>`;
// Home is the design system's own Home part, filling the window.
const home = cards.find(c => c.name === 'Home').html
  .replace('app no-side frame" style="height:520px;', 'app no-side" style="height:100%;')
  .replace('Welcome back, Mina', '<span id="homeTitle" tabindex="-1">Ready when you are</span>')
  .replace('A quiet Saturday is good for small fixes.', 'Open a folder, or just ask.');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Breeze Code onboarding</title>
<meta name="claude:search" content="Clickable prototype of the Breeze Code onboarding: a launch animation, a welcome, then name, account and tools, ending on Home. Each step morphs into the next over a black sky with blue light along the bottom. Buttons above the window replay the first start, show a later start, and show what a failure looks like. Also: setup wizard, first-run flow, app mock-up.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="tokens.css">
<link rel="stylesheet" href="bundle.css">
<link rel="stylesheet" href="launch.css">
<link rel="stylesheet" href="onboarding.css">
</head>
<body class="ui">
<div class="review">
  ${button(b('First start', 'sm', 'play'), 'id="first"')}
  ${button(b('Later start', 'sm', 'monitor'), 'id="later"')}
  <span class="grow"></span>
  ${check('Make the next try fail').replace('<input', '<input id="fail"')}
</div>
<main class="window" id="onboard">
  <div class="ob-sky" aria-hidden="true"></div>
  ${winbtns('class="winbtns" id="skyButtons"')}

  <section class="ob-step" data-step="0">
    ${mark('breeze ob-logo')}
    <h1 class="t-hero" tabindex="-1">Breeze Code</h1>
    <p class="lead">Imagination to Reality.</p>
    ${button(b('Get started', 'primary lg ob-start'), 'data-go="1"')}
  </section>

  <section class="ob-step hidden" data-step="1" data-theme="dark"><div class="sheet">
    ${mark('breeze ob-logo')}
    <h1 class="t-page" tabindex="-1">What should we call you?</h1>
    <form id="nameForm" autocomplete="off">
      <label class="field"><span>Name</span><input class="input" id="name" maxlength="40" spellcheck="false" enterkeyhint="go" aria-describedby="nameHint"></label>
      <p class="t-small" id="nameHint">Press Enter to continue</p>
    </form>
  </div></section>

  <section class="ob-step hidden" data-step="2" data-theme="dark"><div class="sheet">
    ${mark('breeze ob-logo')}
    <div class="words"><h1 class="t-page" tabindex="-1">Sign in, or don't</h1><p class="muted">An account brings your name and picture along. You can add one later.</p></div>
    <div id="signin" aria-live="polite"></div>
    ${check(`<span>I have read the ${link('Terms of Service', 'terms')} and ${link('Privacy Policy', 'privacy')}</span>`).replace('<input', '<input id="terms"')}
    ${button(b('<span id="accountLabel">Continue as guest</span>', 'primary lg ob-start'), 'id="accountNext" disabled')}
  </div></section>

  <section class="ob-step tools hidden" data-step="3" data-theme="dark"><div class="sheet">
    <div class="words"><h1 class="t-page" tabindex="-1">Set up your tools</h1><p class="muted">Install what you need now, or later in Settings.</p></div>
    <div class="apart">${seg(['Agents', 'Build tools'], 0, 'What to set up').replace('<div', '<div id="kind"')}${ib('refresh', 'Scan again', '', 'id="scan"')}</div>
    <div id="toolList" class="tool-list" aria-live="polite"></div>
    ${button(b('Continue', 'primary lg ob-start'), 'data-go="4"')}
  </div></section>

  <section class="ob-step home hidden" data-step="4">${home}</section>
</main>
<div class="toasts" id="toasts" role="status" data-theme="dark"></div>
<script src="bundle.js"></script>
<script src="motion.js"></script>
<script src="onboarding.js"></script>
</body>
</html>
`;
if (!html.includes('id="homeTitle"') || !html.includes('style="height:100%;')) throw new Error("the Home part changed: update the replaces above");
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log(fs.readdirSync(out).join(' '));
