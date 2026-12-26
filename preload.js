// Safe bridge between the Electron main process and the UI.
// The UI can ONLY use what's exposed here on window.api — it never sees the API key directly.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadConfig: () => ipcRenderer.invoke('config:load'),
  saveConfig: (patch) => ipcRenderer.invoke('config:save', patch),
  loadConnections: () => ipcRenderer.invoke('connections:load'),
  saveConnections: (payload) => ipcRenderer.invoke('connections:save', payload),
  activeConnection: () => ipcRenderer.invoke('connections:active'),
  modelRoute: (modelId) => ipcRenderer.invoke('connections:route', modelId),
  openrouterEndpoints: (modelId, refresh) => ipcRenderer.invoke('openrouter:endpoints', modelId, !!refresh),
  onConnectionsChanged: (cb) => { const h = (_e, d) => cb(d); ipcRenderer.on('connections:changed', h); return () => ipcRenderer.removeListener('connections:changed', h); },
  savePhraseBans: (text) => ipcRenderer.invoke('phrasebans:save', text),
  loadDisplayFilters: () => ipcRenderer.invoke('displayfilters:load'),
  saveDisplayFilters: (text) => ipcRenderer.invoke('displayfilters:save', text),
  diagReport: (payload) => ipcRenderer.invoke('diag:report', payload),
  graphicsStatus: () => ipcRenderer.invoke('graphics:status'),
  onGraphicsLost: (cb) => { const h = (_e, d) => cb(d); ipcRenderer.on('graphics:lost', h); return () => ipcRenderer.removeListener('graphics:lost', h); },
  loadModes: () => ipcRenderer.invoke('modes:load'),
  saveMode: (name, content) => ipcRenderer.invoke('modes:save', name, content),
  loadProject: () => ipcRenderer.invoke('project:load'),
  saveProject: (content) => ipcRenderer.invoke('project:save', content),

  listSessions: () => ipcRenderer.invoke('sessions:list'),
  loadSession: (id) => ipcRenderer.invoke('sessions:load', id),
  saveSession: (data) => ipcRenderer.invoke('sessions:save', data),
  deleteSession: (id) => ipcRenderer.invoke('sessions:delete', id),
  renameSession: (id, title) => ipcRenderer.invoke('sessions:rename', { id, title }),
  setPinned: (id, pinned) => ipcRenderer.invoke('sessions:setPinned', { id, pinned }),
  setSessionHidden: (id, hidden) => ipcRenderer.invoke('sessions:setHidden', { id, hidden }),
  setSessionFolder: (id, folder) => ipcRenderer.invoke('sessions:setFolder', { id, folder }),
  setSessionLore: (id, lore) => ipcRenderer.invoke('sessions:setLore', { id, lore }),
  searchSessions: (q) => ipcRenderer.invoke('sessions:search', q),

  loadChronicle: (id) => ipcRenderer.invoke('chronicle:load', id),
  saveChronicle: (id, facts, seen, summary, sumSeen) => ipcRenderer.invoke('chronicle:save', { id, facts, seen, summary, sumSeen }),
  captureChronicle: (messages, model, provider) => ipcRenderer.invoke('chronicle:capture', { messages, model, provider }),
  summarizeChronicle: (messages, model, provider, priorSummary) => ipcRenderer.invoke('chronicle:summarize', { messages, model, provider, priorSummary }),
  cancelChronicle: () => ipcRenderer.invoke('chronicle:cancel'),
  loadChronicleSettings: () => ipcRenderer.invoke('chronicle:settings-load'),
  saveChronicleSettings: (cfg) => ipcRenderer.invoke('chronicle:settings-save', cfg),
  onChronicleProgress: (cb) => ipcRenderer.on('chronicle:progress', (_e, p) => cb(p)),

  loadFolders: () => ipcRenderer.invoke('folders:load'),
  saveFolder: (data) => ipcRenderer.invoke('folders:save', data),
  deleteFolder: (id) => ipcRenderer.invoke('folders:delete', { id }),
  toggleFolder: (id, collapsed) => ipcRenderer.invoke('folders:toggle', { id, collapsed }),

  loadBookmarks: () => ipcRenderer.invoke('bookmarks:load'),
  addBookmark: (data) => ipcRenderer.invoke('bookmarks:add', data),
  removeBookmark: (id) => ipcRenderer.invoke('bookmarks:remove', { id }),

  loadLorebooks: () => ipcRenderer.invoke('lorebooks:load'),
  saveLorebooks: (map) => ipcRenderer.invoke('lorebooks:save', map),
  importCharacters: () => ipcRenderer.invoke('characters:import'),
  importCharacterFiles: (paths) => ipcRenderer.invoke('characters:importFiles', paths),
  importCharacterDrops: (files) => ipcRenderer.invoke('characters:importDrops', files),
  listCharacters: () => ipcRenderer.invoke('characters:list'),
  deleteCharacter: (id) => ipcRenderer.invoke('characters:delete', id),
  loadPersonas: () => ipcRenderer.invoke('personas:load'),
  savePersonas: (list) => ipcRenderer.invoke('personas:save', list),

  embedTexts: (texts, query) => ipcRenderer.invoke('lore:embed', { texts, query }),

  loadDrafts: () => ipcRenderer.invoke('drafts:load'),
  saveDraft: (id, text) => ipcRenderer.invoke('drafts:save', { id, text }),

  listPresets: () => ipcRenderer.invoke('presets:list'),
  loadPreset: (id) => ipcRenderer.invoke('presets:load', id),
  savePreset: (data) => ipcRenderer.invoke('presets:save', data),
  deletePreset: (id) => ipcRenderer.invoke('presets:delete', id),


  exportChatMarkdown: (payload) => ipcRenderer.invoke('export:chatMarkdown', payload),
  tokenizerCount: (messages) => ipcRenderer.invoke('tokenizer:count', messages),

  writeClipboard: (text) => ipcRenderer.invoke('clipboard:write', text),

  cancelStream: (requestId) => ipcRenderer.invoke('chat:cancel', { requestId }),

  // Artifact previews: hand model-written HTML to the main process and get a sandbox-only URL
  // back; release the document when the preview closes.
  artifactPut: (html) => ipcRenderer.invoke('artifacts:put', { html }),
  artifactRelease: (id) => ipcRenderer.invoke('artifacts:release', { id }),
  artifactSave: (name, code) => ipcRenderer.invoke('artifacts:save', { name, code }),

  // Shape A: local CLI bridge (main → renderer → main). Renderer listens for requests, replies.
  onCliReq: (cb) => { ipcRenderer.on('cli:req', (_e, p) => cb(p)); },
  sendCliRes: (p) => { ipcRenderer.send('cli:res', p); },

  backupExport: () => ipcRenderer.invoke('backup:export'),
  backupExportMarkdown: () => ipcRenderer.invoke('backup:exportMarkdown'),
  backupRestore: () => ipcRenderer.invoke('backup:import'),

  // Stream a chat completion. onChunk(delta) fires per piece, then onDone(full, finishReason) or onError(msg).
  chatStream: (messages, opts, { onChunk, onDone, onError, onRetry, onThink } = {}) => {
    const requestId = 'r_' + Date.now() + '_' + Math.floor(Math.random() * 1e9);

    const chunkListener = (_e, d) => {
      if (d.requestId !== requestId) return;
      if (d.kind === 'think') { if (onThink) onThink(d.delta); }
      else { if (onChunk) onChunk(d.delta); }
    };
    const retryListener = (_e, d) => { if (d.requestId === requestId && onRetry) onRetry(d.attempt); };
    const doneListener = (_e, d) => { if (d.requestId === requestId) { cleanup(); onDone && onDone(d.full, d.finishReason, d.usage); } };
    const errListener = (_e, d) => { if (d.requestId === requestId) { cleanup(); onError && onError(d.message); } };

    function cleanup() {
      ipcRenderer.removeListener('chat:chunk', chunkListener);
      ipcRenderer.removeListener('chat:retry', retryListener);
      ipcRenderer.removeListener('chat:done', doneListener);
      ipcRenderer.removeListener('chat:error', errListener);
    }

    ipcRenderer.on('chat:chunk', chunkListener);
    ipcRenderer.on('chat:retry', retryListener);
    ipcRenderer.on('chat:done', doneListener);
    ipcRenderer.on('chat:error', errListener);
    // A throw INSIDE the main handler (no key set, bad endpoint at resolve time) rejects this
    // invoke — route it to the same onError path or the composer stays "busy" until the
    // watchdog (7 minutes) with no explanation shown.
    ipcRenderer.invoke('chat:stream', { messages, opts, requestId }).catch((e) => { cleanup(); if (onError) onError(String((e && e.message) || e)); });
    return requestId;
  },
});
