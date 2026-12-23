// Breeze's own agent tools as a stdio MCP server: node breeze-tools.js <project> <log>. Names, descriptions and schemas come
// from main.js; the text work (ranges, edits, search hits) is agentbrain.js itself. A question or plan gets a fixed answer.
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process'); const { loadMain, REPO } = require('./lib');
const brain = loadMain('src/main/agentbrain.ts'), [base, log] = process.argv.slice(2);
const src = fs.readFileSync(path.join(REPO, 'src/main/main.js'), 'utf8'), a = src.indexOf('const LLM_TOOLS = ['), b = src.indexOf('].map(fn =>', a);
const ALL = new Function('brain', 'BRAIN_TOOL_DEFS', src.slice(a, b).replace(/const LLM_TOOLS = /, 'return ').replace(/\w+\.READ_LINES/g, 'brain.READ_LINES').replace(/\w+\.BRAIN_TOOL_DEFS/g, 'BRAIN_TOOL_DEFS') + '];')(brain, []);
const KEEP = ['list_files', 'read_file', 'search_files', 'edit_file', 'write_file', 'delete_file', 'move_file', 'run_command', 'ask_user', 'propose_plan', 'update_steps'];
const TOOLS = ALL.filter(t => KEEP.includes(t.name)).map(t => ({ name: t.name, description: t.description, inputSchema: t.parameters }));
const SKIP = new Set(['.git', 'node_modules', '__pycache__', '.pytest_cache']);
const walk = (d = base, r = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => SKIP.has(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name), r + e.name + '/') : [r + e.name]);
const at = p => { const abs = path.resolve(base, String(p ?? '')), rel = path.relative(base, abs).replaceAll('\\', '/'); if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('That path is outside the project.'); if (/(^|\/)\.git(\/|$)/.test(rel) || (/(^|\/)\.env(\.|$)/.test(rel) && !/\.(example|sample|template)$/.test(rel))) throw new Error(`${rel} is off limits to agents.`); return { abs, rel }; };
const FNS = {
  list_files: a => { const all = walk().filter(f => !a.path || a.path === '.' || f.startsWith(a.path.replace(/\/?$/, '/'))); return (a.pattern ? all.filter(brain.pathFilter(a.pattern.includes('/') ? a.pattern : '**/' + a.pattern)) : all).slice(0, 200).join('\n') || 'No files.'; },
  read_file: a => { const { abs, rel } = at(a.path); return brain.readRange(fs.readFileSync(abs, 'utf8'), rel, a.start_line, a.end_line); },
  search_files: a => { const m = brain.lineMatcher(a.query, { regex: !!a.regex, caseSensitive: !!a.case_sensitive }), ok = brain.pathFilter(a.path), hits = []; for (const f of walk().filter(ok)) { if (/(^|\/)\.env/.test(f)) continue; fs.readFileSync(path.join(base, f), 'utf8').split(/\r?\n/).forEach((t, i) => { const c = m(t); if (c >= 0 && c !== false) hits.push({ path: f, line: i + 1, col: c, text: t }); }); } return brain.formatHits(hits, 40, a, p => fs.readFileSync(path.join(base, p), 'utf8').split(/\r?\n/)); },
  edit_file: a => { const { abs, rel } = at(a.path); const { text, line, count } = brain.applyEdit(fs.readFileSync(abs, 'utf8'), a.old_text, a.new_text, a.replace_all === true); fs.writeFileSync(abs, text); return count > 1 ? `Edited ${rel}: ${count} places, the first at line ${line}.` : `Edited ${rel} at line ${line}.`; },
  write_file: a => { const { abs, rel } = at(a.path); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, String(a.content ?? '')); return `Saved ${rel} (${String(a.content ?? '').split('\n').length} lines).`; },
  delete_file: a => { const { abs, rel } = at(a.path); if (fs.statSync(abs).isDirectory()) { if (fs.readdirSync(abs).length) throw new Error(`${rel} is a folder with files in it. Delete the files one at a time, then the empty folder.`); fs.rmdirSync(abs); } else fs.unlinkSync(abs); return `Deleted ${rel} (it is in the Recycle Bin).`; },
  move_file: a => { const f = at(a.path), t = at(a.new_path); if (fs.existsSync(t.abs)) throw new Error(`${t.rel} already exists. Pick another name, or delete it first.`); fs.mkdirSync(path.dirname(t.abs), { recursive: true }); fs.renameSync(f.abs, t.abs); return `Moved ${f.rel} to ${t.rel}.`; },
  run_command: a => { const r = spawnSync('cmd.exe', ['/d', '/s', '/c', `"${a.command}"`], { cwd: base, encoding: 'utf8', timeout: 30000, windowsVerbatimArguments: true }); return `${r.error ? 'Stopped after 30 seconds.' : `Exit code ${r.status}`}\n${((r.stdout ?? '') + (r.stderr ?? '')).trim().slice(-8000) || '(no output)'}`; },
  ask_user: a => `The user answered: ${process.env.BENCH_ANSWER || a.options?.[0]?.label || 'Use your best judgement.'}`,
  propose_plan: () => 'The user approved the plan. Go ahead.', update_steps: () => 'Shown.',
};
const send = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
require('node:readline').createInterface({ input: process.stdin }).on('line', l => { let m; try { m = JSON.parse(l); } catch { return; } if (m.id === undefined) return;
  if (m.method === 'initialize') return send(m.id, { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'breeze', version: '1' } });
  if (m.method === 'tools/list') return send(m.id, { tools: TOOLS });
  if (m.method !== 'tools/call') return send(m.id, {});
  let text, isError = false; const { name, arguments: a = {} } = m.params; try { text = FNS[name](a); } catch (e) { text = e.message.replaceAll(base, '.'); isError = true; }
  fs.appendFileSync(log, JSON.stringify({ name, a, isError, out: String(text).slice(0, 1500) }) + '\n'); send(m.id, { content: [{ type: 'text', text: String(text) }], isError }); });
