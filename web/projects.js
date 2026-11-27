/* projects.js — Claude-style new-project flow + project page
   Loaded after app.js. Overrides newProject() and renderProjectsTab(). */

(function () {

  /* ── helpers ───────────────────────────────────────────── */
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

  /* ── modal overlay ─────────────────────────────────────── */
  function buildOverlay() {
    const el = document.createElement('div');
    el.id = 'projOverlay';
    el.style.cssText = `
      position:fixed;inset:0;z-index:900;
      display:flex;align-items:center;justify-content:center;
      background:rgba(0,0,0,.55);backdrop-filter:blur(4px);`;
    document.body.appendChild(el);
    return el;
  }

  function closeOverlay() {
    const el = document.getElementById('projOverlay');
    if (el) el.remove();
  }

  /* ── new-project modal ─────────────────────────────────── */
  window.newProject = async function newProject() {
    closeOverlay();
    const ov = buildOverlay();
    ov.innerHTML = `
      <div class="projDialog" style="
        background:var(--panel);border:1px solid var(--gold-line);
        border-radius:12px;padding:28px 32px;width:420px;max-width:92vw;
        display:flex;flex-direction:column;gap:14px;">
        <h3 style="margin:0;color:var(--gold);font-size:1.1rem;letter-spacing:.04em">
          NEW PROJECT
        </h3>
        <label style="display:flex;flex-direction:column;gap:6px;font-size:.82rem;color:var(--dim)">
          What are you working on?
          <input id="pjName" placeholder="Project name" autocomplete="off"
            style="background:transparent;border:1px solid var(--line);border-radius:6px;
                   padding:8px 10px;color:var(--text);font-size:.9rem;outline:none;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:6px;font-size:.82rem;color:var(--dim)">
          What are you trying to achieve? <span style="opacity:.5">(optional)</span>
          <textarea id="pjDesc" placeholder="A short description…" rows="3"
            style="background:transparent;border:1px solid var(--line);border-radius:6px;
                   padding:8px 10px;color:var(--text);font-size:.9rem;resize:vertical;outline:none;
                   font-family:inherit;"></textarea>
        </label>
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:4px">
          <button id="pjCancel" class="btn ghost" style="padding:7px 18px">Cancel</button>
          <button id="pjCreate" class="btn primary" style="padding:7px 18px">Create project</button>
        </div>
      </div>`;

    const nameEl = ov.querySelector('#pjName');
    const descEl = ov.querySelector('#pjDesc');
    nameEl.focus();

    ov.querySelector('#pjCancel').onclick = closeOverlay;
    ov.addEventListener('click', (e) => { if (e.target === ov) closeOverlay(); });
    ov.querySelector('#pjCreate').onclick = async () => {
      const name = nameEl.value.trim();
      if (!name) { nameEl.focus(); return; }
      const desc = descEl.value.trim();
      try {
        const d = await window.api('/api/projects', {
          method: 'POST',
          body: { name, description: desc },
        });
        window.S.projects.push(d.project);
        window.S.projectId = d.project.id;
        closeOverlay();
        await window.loadChatStore();
        openProjectPage(d.project.id);
        document.querySelector('[data-chat-tab="projects"]')?.click();
      } catch (e) {
        window.toast?.('Could not create project: ' + e.message, 'err');
      }
    };

    nameEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') ov.querySelector('#pjCreate').click();
      if (e.key === 'Escape') closeOverlay();
    });
  };

  /* ── project page ──────────────────────────────────────── */
  async function openProjectPage(projectId) {
    const tab = document.getElementById('chatTab-projects');
    if (!tab) return;

    const proj = window.S.projects.find((p) => p.id === projectId);
    if (!proj) return;

    // fetch full project (instructions + files) from server
    let full = proj;
    try {
      const d = await window.api('/api/projects/' + encodeURIComponent(projectId));
      full = d.project || proj;
    } catch (_) {}

    const chats = (window.S.chats || [])
      .filter((c) => c.projectId === projectId)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

    const filesHtml = (full.files || []).map((f) => `
      <div class="kfFile" data-fid="${window.esc(f.id)}" style="
        display:flex;align-items:center;gap:8px;padding:6px 10px;
        border:1px solid var(--line);border-radius:6px;font-size:.82rem;">
        <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${window.esc(f.name)}</span>
        <span style="color:var(--dim);font-size:.75rem">${(f.size/1024).toFixed(1)} KB</span>
        <button class="miniIcon kfDel" data-fid="${window.esc(f.id)}" title="Remove file">✕</button>
      </div>`).join('');

    tab.innerHTML = `
      <div class="projectsPane projPage" style="display:flex;flex-direction:column;gap:0;overflow-y:auto;height:100%">

        <!-- header bar -->
        <div style="display:flex;align-items:center;gap:10px;padding:14px 16px 10px;
                    border-bottom:1px solid var(--line);flex-shrink:0">
          <button id="ppPageBack" class="btn ghost" style="padding:5px 12px;font-size:.8rem">← All projects</button>
          <span style="flex:1"></span>
        </div>

        <!-- name -->
        <div style="padding:18px 18px 0">
          <input id="ppProjName" value="${window.esc(full.name)}"
            style="background:transparent;border:none;border-bottom:1px solid var(--line);
                   color:var(--text);font-size:1.15rem;font-weight:600;width:100%;
                   padding:4px 0;outline:none;letter-spacing:.02em" />
        </div>

        <!-- description -->
        <div style="padding:8px 18px 0">
          <textarea id="ppProjDesc" placeholder="Project description…" rows="2"
            style="background:transparent;border:1px solid var(--line);border-radius:6px;
                   color:var(--text);font-size:.85rem;width:100%;padding:7px 10px;
                   resize:none;outline:none;font-family:inherit;">${window.esc(full.description || '')}</textarea>
        </div>

        <!-- save name/desc -->
        <div style="padding:6px 18px 0;text-align:right">
          <button id="ppSaveMeta" class="btn ghost" style="font-size:.78rem;padding:4px 12px">Save</button>
        </div>

        <!-- start a chat -->
        <div style="padding:14px 18px 0">
          <div style="font-size:.78rem;color:var(--dim);margin-bottom:6px;letter-spacing:.05em">
            START A CHAT IN THIS PROJECT
          </div>
          <div style="display:flex;gap:8px">
            <input id="ppChatStarter" placeholder="What do you want to work on?" autocomplete="off"
              style="flex:1;background:transparent;border:1px solid var(--line);border-radius:6px;
                     color:var(--text);font-size:.85rem;padding:7px 10px;outline:none;" />
            <button id="ppStartChat" class="btn primary" style="padding:7px 14px;font-size:.82rem">Go</button>
          </div>
        </div>

        <!-- chats list -->
        ${chats.length ? `
        <div style="padding:14px 18px 0">
          <div style="font-size:.78rem;color:var(--dim);margin-bottom:6px;letter-spacing:.05em">CHATS</div>
          <div style="display:flex;flex-direction:column;gap:4px">
            ${chats.map((c) => `
              <button class="chatItem ppChat" data-chat="${window.esc(c.id)}"
                style="text-align:left;width:100%;padding:8px 10px;border-radius:6px;
                       background:transparent;border:1px solid var(--line);color:var(--text);cursor:pointer">
                <b style="font-size:.85rem">${window.esc(c.title)}</b>
                <small style="display:block;color:var(--dim);font-size:.75rem">${window.esc(window.fmtWhen?.(c.updatedAt) || '')}</small>
              </button>`).join('')}
          </div>
        </div>` : ''}

        <!-- instructions -->
        <div style="padding:14px 18px 0">
          <div style="font-size:.78rem;color:var(--dim);margin-bottom:6px;letter-spacing:.05em">
            PROJECT INSTRUCTIONS
          </div>
          <textarea id="ppInstructions" placeholder="Tell Kizzy about this project, what to focus on, how to respond…" rows="6"
            style="width:100%;background:transparent;border:1px solid var(--line);border-radius:6px;
                   color:var(--text);font-size:.82rem;padding:8px 10px;resize:vertical;
                   outline:none;font-family:inherit;">${window.esc(full.instructions || '')}</textarea>
          <div style="text-align:right;margin-top:4px">
            <button id="ppSaveInstr" class="btn ghost" style="font-size:.78rem;padding:4px 12px">Save instructions</button>
          </div>
        </div>

        <!-- knowledge files -->
        <div style="padding:14px 18px 18px">
          <div style="font-size:.78rem;color:var(--dim);margin-bottom:6px;letter-spacing:.05em">
            PROJECT KNOWLEDGE
          </div>
          <div id="ppFiles" style="display:flex;flex-direction:column;gap:4px;margin-bottom:8px">
            ${filesHtml || '<div style="color:var(--muted);font-size:.8rem">No files yet</div>'}
          </div>
          <label class="btn ghost" style="font-size:.78rem;padding:5px 12px;cursor:pointer;display:inline-block">
            + Add text file
            <input type="file" id="ppFileInput" accept=".txt,.md,.json,.csv,.yaml,.yml" multiple
              style="display:none" />
          </label>
        </div>

      </div>`;

    /* — back button — */
    tab.querySelector('#ppPageBack').onclick = () => {
      window.renderProjectsTab();
    };

    /* — save name + description — */
    tab.querySelector('#ppSaveMeta').onclick = async () => {
      const name = tab.querySelector('#ppProjName').value.trim();
      const description = tab.querySelector('#ppProjDesc').value.trim();
      if (!name) return;
      try {
        await window.api('/api/projects/' + encodeURIComponent(projectId), {
          method: 'PATCH', body: { name, description },
        });
        const p = window.S.projects.find((x) => x.id === projectId);
        if (p) { p.name = name; p.description = description; }
        window.toast?.('Saved', 'ok');
      } catch (e) { window.toast?.('Save failed: ' + e.message, 'err'); }
    };

    /* — save instructions — */
    tab.querySelector('#ppSaveInstr').onclick = async () => {
      const instructions = tab.querySelector('#ppInstructions').value;
      try {
        await window.api('/api/projects/' + encodeURIComponent(projectId), {
          method: 'PATCH', body: { instructions },
        });
        window.toast?.('Instructions saved', 'ok');
      } catch (e) { window.toast?.('Save failed: ' + e.message, 'err'); }
    };

    /* — start chat — */
    async function startChat() {
      const starter = tab.querySelector('#ppChatStarter').value.trim();
      window.S.projectId = projectId;
      await window.newChat(projectId);
      document.querySelector('[data-chat-tab="chat"]')?.click();
      if (starter) {
        setTimeout(() => {
          const inp = document.getElementById('chatInput') || document.querySelector('.composer textarea') || document.querySelector('textarea');
          if (inp) {
            inp.value = starter;
            inp.dispatchEvent(new Event('input', { bubbles: true }));
            inp.focus();
          }
        }, 80);
      }
    }
    tab.querySelector('#ppStartChat').onclick = startChat;
    tab.querySelector('#ppChatStarter').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') startChat();
    });

    /* — open existing chat — */
    tab.querySelectorAll('.ppChat').forEach((btn) => btn.onclick = async () => {
      const id = btn.dataset.chat;
      await window.loadChatStore();
      const c = window.S.chats.find((x) => x.id === id);
      if (!c) return;
      window.S.activeChatId = c.id;
      window.S.projectId = c.projectId;
      window.S.view = 'thread';
      window.S.messages = c.messages || [];
      window.renderMessages?.();
      window.saveSession?.();
      document.querySelector('[data-chat-tab="chat"]')?.click();
    });

    /* — delete knowledge file — */
    tab.querySelectorAll('.kfDel').forEach((btn) => btn.onclick = async () => {
      const fid = btn.dataset.fid;
      try {
        await window.api('/api/projects/' + encodeURIComponent(projectId) + '/files/' + encodeURIComponent(fid), {
          method: 'DELETE',
        });
        btn.closest('.kfFile').remove();
        if (!tab.querySelectorAll('.kfFile').length) {
          tab.querySelector('#ppFiles').innerHTML = '<div style="color:var(--muted);font-size:.8rem">No files yet</div>';
        }
      } catch (e) { window.toast?.('Could not remove file: ' + e.message, 'err'); }
    });

    /* — upload knowledge files — */
    tab.querySelector('#ppFileInput').onchange = async function () {
      for (const file of this.files) {
        const text = await file.text();
        try {
          const d = await window.api('/api/projects/' + encodeURIComponent(projectId) + '/files', {
            method: 'POST',
            body: { name: file.name, text },
          });
          const files2 = d.project?.files || [];
          const f = files2[files2.length - 1] || { id: Date.now(), name: file.name, size: text.length };
          const box = tab.querySelector('#ppFiles');
          const existing = box.querySelector('[style*="No files"]');
          if (existing) existing.remove();
          const row = document.createElement('div');
          row.className = 'kfFile';
          row.dataset.fid = f.id;
          row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 10px;border:1px solid var(--line);border-radius:6px;font-size:.82rem;';
          row.innerHTML = `
            <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${window.esc(f.name)}</span>
            <span style="color:var(--dim);font-size:.75rem">${(f.size/1024).toFixed(1)} KB</span>
            <button class="miniIcon kfDel" data-fid="${window.esc(f.id)}" title="Remove file">✕</button>`;
          row.querySelector('.kfDel').onclick = async () => {
            try {
              await window.api('/api/projects/' + encodeURIComponent(projectId) + '/files/' + encodeURIComponent(f.id), { method: 'DELETE' });
              row.remove();
            } catch (e2) { window.toast?.('Could not remove: ' + e2.message, 'err'); }
          };
          box.appendChild(row);
          window.toast?.(file.name + ' added', 'ok');
        } catch (e) { window.toast?.(file.name + ': ' + e.message, 'err'); }
      }
      this.value = '';
    };
  }

  /* ── override renderProjectsTab to add click-to-open ───── */
  const _orig = window.renderProjectsTab;
  window.renderProjectsTab = function renderProjectsTab() {
    _orig?.();
    // wire project cards to open the project page
    const projBox = document.getElementById('chatProjects');
    if (!projBox) return;
    projBox.querySelectorAll('.projectCard').forEach((card) => {
      const btn = card.querySelector('[data-proj-switch]');
      if (!btn) return;
      const pid = btn.dataset.projSwitch;
      card.style.cursor = 'pointer';
      card.addEventListener('click', (e) => {
        if (e.target.classList.contains('miniIcon')) return;
        openProjectPage(pid);
      });
    });
    // wire + New Project button in the sidebar
    const ppNew = document.getElementById('ppNewProject');
    if (ppNew) ppNew.onclick = window.newProject;
  };

})();
