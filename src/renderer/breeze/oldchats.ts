/* ================= Older chats ================= */
// A folder's saved list (history.ts) holds its newest chats, in localStorage, which is small. Chats that fall off its end
// are kept here, in IndexedDB, until they are deleted. What lists need is in memory (`oldChats`); a chat's messages are
// read when it is opened or searched.
interface OldChat { id: string; key: string; title: string; at: number; agent: string | null; session: string | null; sessions?: Record<string, string>; folder?: string | null }
const oldChats = new Map<string, OldChat>();
const oldDb: Promise<IDBDatabase> = new Promise((done, fail) => {
  const r = indexedDB.open('breeze-chats', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('body', { keyPath: 'id' }); };
  r.onsuccess = () => done(r.result);
  r.onerror = () => fail(r.error ?? new Error('The older chats could not be opened'));
});
const oldReady = oldDb.then(db => new Promise<void>((done, fail) => {
  const r = db.transaction('meta').objectStore('meta').getAll();
  r.onsuccess = () => { for (const m of r.result as OldChat[]) if (!oldChats.has(m.id)) oldChats.set(m.id, m); done(); };
  r.onerror = () => fail(r.error);
}));
oldReady.catch(() => { /* the newest chats are still in the saved list */ });
function oldWrite(write: (meta: IDBObjectStore, body: IDBObjectStore) => void): Promise<void> {
  return oldReady.then(() => oldDb).then(db => new Promise<void>((done, fail) => {
    const t = db.transaction(['meta', 'body'], 'readwrite');
    t.oncomplete = () => done();
    t.onabort = t.onerror = () => fail(t.error ?? new Error('The chat could not be kept'));
    write(t.objectStore('meta'), t.objectStore('body'));
  }));
}
// Chats leaving the saved list `key`. One from an agent's own log isn't kept: it is still listed from that log.
function keepOldChats(key: string, list: ChatEntry[]): Promise<void> {
  const keep = list.filter(e => !e.id.startsWith('log:') && e.html);
  if (!keep.length) return Promise.resolve();
  const metas = keep.map(({ html: _html, log: _log, ...e }) => ({ ...e, key }));
  for (const m of metas) oldChats.set(m.id, m);
  return oldWrite((meta, body) => keep.forEach((e, i) => { meta.put(metas[i]); body.put({ id: e.id, html: e.html }); }));
}
function dropOldChats(ids: Iterable<string>): void {
  const gone = [...ids].filter(id => oldChats.delete(id));
  if (gone.length) background(oldWrite((meta, body) => gone.forEach(id => { meta.delete(id); body.delete(id); })));
}
function editOldChats(edit: (m: OldChat) => OldChat | null): void {
  const changed = [...oldChats.values()].flatMap(m => edit(m) ?? []);
  for (const m of changed) oldChats.set(m.id, m);
  if (changed.length) background(oldWrite(meta => changed.forEach(m => meta.put(m))));
}
async function oldChatHtml(id: string): Promise<string> {
  const db = await oldDb;
  return new Promise((done, fail) => {
    const r = db.transaction('body').objectStore('body').get(id);
    r.onsuccess = () => done((r.result as { html: string } | undefined)?.html ?? '');
    r.onerror = () => fail(r.error);
  });
}
// The older chats of one saved list, newest first, as entries without their messages.
const oldEntries = (key: string): ChatEntry[] => [...oldChats.values()].filter(m => m.key === key).sort((a, b) => b.at - a.at).map(m => ({ ...m, html: '', old: true }));
// The folder was renamed or moved (history.ts moveFolderStorage).
function moveOldChats(from: string, to: string): void {
  void oldReady.then(() => editOldChats(m => {
    const key = movedStorageKey(m.key, from, to), folder = m.folder ? movedFolderPath(m.folder, from, to) : null;
    return key || folder ? { ...m, key: key ?? m.key, folder: folder ?? m.folder } : null;
  }), () => { /* none to move */ });
}

/* ----- Search all chats: titles and what was said ----- */
function searchChats(s: Surface): void {
  const list: (ChatEntry & { text?: string })[] = chatHistory(s);
  const seen = new Set(list.map(e => e.id));
  list.push(...oldEntries(historyKey(s)).filter(e => !seen.has(e.id)));
  openModal(`<input class="input w-full" id="chatFind" aria-label="Search all chats" placeholder="Search all chats" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="chatFindList"><div class="qo-list" id="chatFindList" role="listbox" aria-label="Chats"></div>`, m => {
    const input = $<HTMLInputElement>('#chatFind', m), out = $('#chatFindList', m);
    let sel = 0, shown: ChatEntry[] = [], reading = true;
    const open = (e: ChatEntry) => { closeModal(); openSavedChat(s, e); };
    const render = () => {
      const q = input.value.trim().toLowerCase();
      const rows: string[] = [];
      shown = [];
      for (const e of list) {
        if (shown.length === 100) break;
        const at = q ? (e.text ?? '').toLowerCase().indexOf(q) : -1;
        if (q && at < 0 && !e.title.toLowerCase().includes(q)) continue;
        // The words around the match, or the title alone when only that matches.
        const from = Math.max(0, at - 40);
        const bit = at < 0 ? '' : `<div class="chat-find-bit">${esc(e.text!.slice(from, at))}<mark>${esc(e.text!.slice(at, at + q.length))}</mark>${esc(e.text!.slice(at + q.length, at + q.length + 100))}</div>`;
        const i = shown.push(e) - 1;
        rows.push(`<div class="qo-item chat-find-row${i === sel ? ' on' : ''}" role="option" id="chatFind${i}" aria-selected="${i === sel}" data-i="${i}"><div class="chat-find-title"><span>${esc(e.title)}</span><small>${esc(timeAgo(e.at))}</small></div>${bit}</div>`);
      }
      out.innerHTML = rows.join('') || `<div class="side-note">${reading && q ? 'Searching' : q ? 'No chats match.' : 'No earlier chats yet.'}</div>`;
      input.setAttribute('aria-activedescendant', shown.length ? `chatFind${sel}` : '');
    };
    input.oninput = () => { sel = 0; render(); };
    input.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = clamp(sel + (e.key === 'ArrowDown' ? 1 : -1), 0, Math.max(0, shown.length - 1)); render(); $('.qo-item.on', m)?.scrollIntoView({ block: 'nearest' }); }
      if (e.key === 'Enter' && shown[sel]) open(shown[sel]);
    };
    out.onclick = e => { const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i; if (i) open(shown[Number(i)]); };
    render();
    input.focus();
    // The messages are read a few at a time, so typing stays quick; what has been read is searched meanwhile.
    void (async () => {
      for (const [i, e] of list.entries()) {
        e.text = chatPlainText(e.html || (e.old ? await oldChatHtml(e.id).catch(() => '') : '')).replace(/\s+/g, ' ');
        if (i % 5 === 4) { await wait(0); if (!m.isConnected) return; if (input.value.trim()) render(); }
      }
      reading = false;
      if (input.value.trim()) render();
    })();
  }, undefined, 'top');
}
function openSavedChat(s: Surface, e: ChatEntry): void {
  if (e.html || !e.old) { openChat(s, e); return; }
  background(oldChatHtml(e.id).then(html => { if (html) openChat(s, { ...e, html }); else throw new Error('That chat could not be read'); }));
}
