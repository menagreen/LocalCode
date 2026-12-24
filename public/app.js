(function () {
  // DOM Elements
  const statusBadge = document.getElementById('connection-status');
  const statusText = statusBadge.querySelector('.status-text');
  const clientsBadge = document.getElementById('clients-count');
  const langSelect = document.getElementById('lang-select');
  const statsInfo = document.getElementById('stats-info');
  const btnClear = document.getElementById('btn-clear');
  const btnPaste = document.getElementById('btn-paste');
  const btnCopy = document.getElementById('btn-copy');
  const copyText = document.getElementById('copy-text');
  const toast = document.getElementById('toast');

  // Sidebar & Tabs Elements
  const sidebar = document.getElementById('sidebar');
  const sidebarToggle = document.getElementById('sidebar-toggle');
  const sidebarToggleHeader = document.getElementById('sidebar-toggle-header');
  const btnNewTab = document.getElementById('btn-new-tab');
  const btnUploadImage = document.getElementById('btn-upload-image');
  const imageFileInput = document.getElementById('image-file-input');
  const btnQuickNewTab = document.getElementById('btn-quick-new-tab');
  const fileList = document.getElementById('file-list');
  const tabsBar = document.getElementById('tabs-bar');

  // Image Viewer Elements
  const imageViewerContainer = document.getElementById('image-viewer-container');
  const imageInfo = document.getElementById('image-info');
  const btnCopyImage = document.getElementById('btn-copy-image');
  const btnDownloadImage = document.getElementById('btn-download-image');
  const btnCopyDataUrl = document.getElementById('btn-copy-dataurl');
  const imageViewport = document.getElementById('image-viewport');
  const previewImage = document.getElementById('preview-image');
  const btnZoomIn = document.getElementById('btn-zoom-in');
  const btnZoomOut = document.getElementById('btn-zoom-out');
  const btnZoomReset = document.getElementById('btn-zoom-reset');
  const zoomLevel = document.getElementById('zoom-level');
  const dropOverlay = document.getElementById('drop-overlay');

  // File Viewer & Empty State Elements
  const fileViewerContainer = document.getElementById('file-viewer-container');
  const fileViewerName = document.getElementById('file-viewer-name');
  const fileViewerSize = document.getElementById('file-viewer-size');
  const btnDownloadFile = document.getElementById('btn-download-file');
  const emptyStateContainer = document.getElementById('empty-state-container');
  const btnEmptyNewTab = document.getElementById('btn-empty-new-tab');
  const btnEmptyUpload = document.getElementById('btn-empty-upload');

  // Rename Modal Elements
  const renameModal = document.getElementById('rename-modal');
  const renameInput = document.getElementById('rename-input');
  const btnRenameCancel = document.getElementById('btn-rename-cancel');
  const btnRenameSave = document.getElementById('btn-rename-save');

  // Sync & Conflict Resolution Elements
  const btnSync = document.getElementById('btn-sync');
  const conflictModal = document.getElementById('conflict-modal');
  const conflictTitle = document.getElementById('conflict-title');
  const conflictFilename = document.getElementById('conflict-filename');
  const conflictServerMeta = document.getElementById('conflict-server-meta');
  const conflictServerStats = document.getElementById('conflict-server-stats');
  const conflictServerPreview = document.getElementById('conflict-server-preview');
  const conflictLocalMeta = document.getElementById('conflict-local-meta');
  const conflictLocalStats = document.getElementById('conflict-local-stats');
  const conflictLocalPreview = document.getElementById('conflict-local-preview');
  const btnConflictUseServer = document.getElementById('btn-conflict-use-server');
  const btnConflictUseLocal = document.getElementById('btn-conflict-use-local');
  const btnConflictCreateCopy = document.getElementById('btn-conflict-create-copy');
  const btnConflictCancel = document.getElementById('btn-conflict-cancel');
  const btnConflictClose = document.getElementById('btn-conflict-close');

  // Initialize CodeMirror editor
  const editor = CodeMirror.fromTextArea(document.getElementById('code-editor'), {
    lineNumbers: true,
    theme: 'dracula',
    mode: 'javascript',
    styleActiveLine: true,
    matchBrackets: true,
    autoCloseBrackets: true,
    tabSize: 2,
    indentWithTabs: false,
    lineWrapping: true
  });

  // Tabs state in memory
  // Each item: { id, name, type: 'code' | 'image' | 'file', content, language, fileSize?, version, updatedAt, lastSyncedContent, isDirty, serverPending, doc: CodeMirror.Doc | null }
  let tabs = [];
  let activeTabId = null;
  const collapsedSections = {
    code: false,
    image: false,
    file: false
  };

  // Synchronization & UI State
  let ws = null;
  let isRemoteUpdate = false;
  let debounceTimer = null;
  let reconnectAttempts = 0;
  let toastTimer = null;
  let renamingTabId = null;
  let activeConflictTabId = null;
  let manualSyncRequested = false;

  // Zoom State
  let currentZoom = 1;
  const ZOOM_STEP = 0.25;
  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 5;

  function showToast(message, type = 'info') {
    if (toastTimer) clearTimeout(toastTimer);
    toast.textContent = message;
    toast.className = `toast show ${type}`;
    toastTimer = setTimeout(() => {
      toast.className = 'toast';
    }, 2800);
  }

  function getCmMode(lang) {
    if (!lang || lang === 'null' || lang === 'image') return null;
    if (lang === 'typescript') return { name: 'javascript', typescript: true };
    if (lang === 'php') return 'application/x-httpd-php';
    return lang;
  }

  function getLanguageColor(lang) {
    switch (lang) {
      case 'javascript': return '#f1fa8c';
      case 'typescript': return '#8be9fd';
      case 'python': return '#50fa7b';
      case 'php': return '#bd93f9';
      case 'htmlmixed': return '#ffb86c';
      case 'css': return '#ff79c6';
      case 'sql': return '#8be9fd';
      case 'shell': return '#50fa7b';
      case 'markdown': return '#ffb86c';
      case 'null': return '#9399b2';
      default: return '#bd93f9';
    }
  }

  function detectLanguageFromName(filename) {
    if (!filename) return null;
    const parts = filename.split('.');
    if (parts.length <= 1) return null;
    const ext = parts.pop().toLowerCase();
    switch (ext) {
      case 'js':
      case 'mjs':
      case 'cjs':
      case 'json':
        return 'javascript';
      case 'ts':
      case 'tsx':
        return 'typescript';
      case 'py':
        return 'python';
      case 'php':
        return 'php';
      case 'html':
      case 'htm':
        return 'htmlmixed';
      case 'css':
      case 'scss':
      case 'sass':
      case 'less':
        return 'css';
      case 'sql':
        return 'sql';
      case 'sh':
      case 'bash':
      case 'zsh':
        return 'shell';
      case 'md':
      case 'markdown':
        return 'markdown';
      case 'txt':
      case 'log':
      case 'env':
        return 'null';
      default:
        return null;
    }
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function getDataUrlSize(dataUrl) {
    if (!dataUrl) return 0;
    const commaIdx = dataUrl.indexOf(',');
    const base64Str = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    return Math.round((base64Str.length * 3) / 4);
  }

  function normalizeTabType(type) {
    if (type === 'image') return 'image';
    if (type === 'file') return 'file';
    return 'code';
  }

  function isDocxFile(file) {
    if (!file) return false;
    const nameMatch = file.name && file.name.toLowerCase().endsWith('.docx');
    const typeMatch = file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    return Boolean(nameMatch || typeMatch);
  }

  function getFileSizeBytes(tab) {
    if (tab && typeof tab.fileSize === 'number') return tab.fileSize;
    return getDataUrlSize(tab ? tab.content : '');
  }

  function getActiveTab() {
    return tabs.find(t => t.id === activeTabId) || null;
  }

  function updateStats() {
    const activeTab = getActiveTab();
    if (!activeTab) {
      statsInfo.textContent = 'Sin archivos abiertos';
      return;
    }
    if (activeTab.type === 'image') {
      const sizeBytes = getDataUrlSize(activeTab.content);
      if (previewImage.naturalWidth) {
        statsInfo.textContent = `${previewImage.naturalWidth} × ${previewImage.naturalHeight} px (${formatBytes(sizeBytes)})`;
      } else {
        statsInfo.textContent = `Imagen (${formatBytes(sizeBytes)})`;
      }
      return;
    }
    if (activeTab.type === 'file') {
      statsInfo.textContent = `Archivo .docx (${formatBytes(getFileSizeBytes(activeTab))})`;
      return;
    }
    const text = editor.getValue();
    const lines = editor.lineCount();
    const chars = text.length;
    statsInfo.textContent = `${lines} ${lines === 1 ? 'línea' : 'líneas'}, ${chars} caracteres`;
  }

  function updateZoom() {
    zoomLevel.textContent = `${Math.round(currentZoom * 100)}%`;
    previewImage.style.transform = `scale(${currentZoom})`;
  }

  function updateActiveTabVisuals() {
    tabsBar.querySelectorAll('.tab-pill').forEach(pill => {
      const tabId = pill.dataset.id;
      const tab = tabs.find(t => t.id === tabId);
      if (tabId === activeTabId) {
        pill.classList.add('active');
      } else {
        pill.classList.remove('active');
      }
      if (tab && tab.serverPending) {
        pill.classList.add('has-conflict');
      } else {
        pill.classList.remove('has-conflict');
      }
    });

    fileList.querySelectorAll('.file-item').forEach(item => {
      const tabId = item.dataset.id;
      const tab = tabs.find(t => t.id === tabId);
      if (tabId === activeTabId) {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
      if (tab && tab.serverPending) {
        item.classList.add('has-conflict');
      } else {
        item.classList.remove('has-conflict');
      }
    });
  }

  function switchTab(id) {
    const targetTab = id ? tabs.find(t => t.id === id) : null;
    if (!targetTab) {
      activeTabId = null;
      editor.getWrapperElement().style.display = 'none';
      imageViewerContainer.classList.add('hidden');
      fileViewerContainer.classList.add('hidden');
      emptyStateContainer.classList.remove('hidden');

      langSelect.disabled = true;
      btnClear.disabled = true;
      btnPaste.disabled = true;
      btnCopy.disabled = true;

      updateStats();
      updateActiveTabVisuals();
      return;
    }

    activeTabId = targetTab.id;
    emptyStateContainer.classList.add('hidden');

    if (targetTab.type === 'image') {
      // Hide CodeMirror wrapper and file viewer, show image viewer
      editor.getWrapperElement().style.display = 'none';
      fileViewerContainer.classList.add('hidden');
      imageViewerContainer.classList.remove('hidden');

      currentZoom = 1;
      updateZoom();

      previewImage.src = targetTab.content || '';

      const sizeBytes = getDataUrlSize(targetTab.content);
      imageInfo.textContent = `Cargando... • ${formatBytes(sizeBytes)}`;
      statsInfo.textContent = `Imagen (${formatBytes(sizeBytes)})`;

      previewImage.onload = () => {
        imageInfo.textContent = `${previewImage.naturalWidth} × ${previewImage.naturalHeight} px • ${formatBytes(sizeBytes)}`;
        statsInfo.textContent = `${previewImage.naturalWidth} × ${previewImage.naturalHeight} px (${formatBytes(sizeBytes)})`;
      };

      langSelect.disabled = true;
      btnClear.disabled = true;
      btnPaste.disabled = true;
      btnCopy.disabled = false;
    } else if (targetTab.type === 'file') {
      // Hide CodeMirror wrapper and image viewer, show file viewer
      editor.getWrapperElement().style.display = 'none';
      imageViewerContainer.classList.add('hidden');
      fileViewerContainer.classList.remove('hidden');

      const sizeBytes = getFileSizeBytes(targetTab);
      fileViewerName.textContent = targetTab.name;
      fileViewerSize.textContent = formatBytes(sizeBytes);
      statsInfo.textContent = `Archivo .docx (${formatBytes(sizeBytes)})`;

      langSelect.disabled = true;
      btnClear.disabled = true;
      btnPaste.disabled = true;
      btnCopy.disabled = true;
    } else {
      // Show CodeMirror wrapper, hide image & file viewers
      imageViewerContainer.classList.add('hidden');
      fileViewerContainer.classList.add('hidden');
      editor.getWrapperElement().style.display = '';

      langSelect.disabled = false;
      btnClear.disabled = false;
      btnPaste.disabled = false;
      btnCopy.disabled = false;

      isRemoteUpdate = true;
      if (targetTab.doc) {
        editor.swapDoc(targetTab.doc);
      }
      isRemoteUpdate = false;

      if (langSelect.value !== targetTab.language) {
        langSelect.value = targetTab.language;
      }

      updateStats();
      editor.refresh();
      editor.focus();
    }

    // Only update visual classes, do NOT destroy and recreate the DOM on tab switch!
    updateActiveTabVisuals();

    // Scroll active tab into view in tabs-bar
    setTimeout(() => {
      const activePill = tabsBar.querySelector('.tab-pill.active');
      if (activePill) {
        activePill.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    }, 50);
  }

  function renderTabs() {
    tabsBar.innerHTML = '';
    tabs.forEach(tab => {
      const pill = document.createElement('div');
      pill.className = `tab-pill ${tab.id === activeTabId ? 'active' : ''} ${tab.serverPending ? 'has-conflict' : ''}`;
      pill.dataset.id = tab.id;
      pill.title = tab.type === 'image'
        ? `${tab.name} (imagen)`
        : (tab.type === 'file' ? `${tab.name} (archivo .docx)` : `${tab.name} (${tab.language || 'texto'})`);

      if (tab.type === 'image') {
        const icon = document.createElement('span');
        icon.className = 'tab-pill-icon';
        icon.textContent = '🖼️';
        pill.appendChild(icon);
      } else if (tab.type === 'file') {
        const icon = document.createElement('span');
        icon.className = 'tab-pill-icon';
        icon.textContent = '📄';
        pill.appendChild(icon);
      } else {
        const dot = document.createElement('span');
        dot.className = 'tab-pill-dot';
        dot.style.backgroundColor = getLanguageColor(tab.language);
        pill.appendChild(dot);
      }

      const title = document.createElement('span');
      title.className = 'tab-pill-title';
      title.textContent = tab.name;
      pill.appendChild(title);

      if (tab.serverPending) {
        const conflictBadge = document.createElement('span');
        conflictBadge.className = 'tab-conflict-badge';
        conflictBadge.title = 'Discrepancia detectada con el servidor (Clic para resolver)';
        conflictBadge.textContent = '⚠️';
        conflictBadge.addEventListener('click', (e) => {
          e.stopPropagation();
          openConflictModal(tab.id);
        });
        pill.appendChild(conflictBadge);
      }

      // Rename pencil button
      const renameBtn = document.createElement('button');
      renameBtn.className = 'tab-pill-rename';
      renameBtn.title = 'Renombrar archivo (o doble clic / clic derecho)';
      renameBtn.innerHTML = `
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
        </svg>
      `;
      renameBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openRenameModal(tab.id);
      });
      pill.appendChild(renameBtn);

      const closeBtn = document.createElement('button');
      closeBtn.className = 'tab-pill-close';
      closeBtn.title = 'Cerrar archivo';
      closeBtn.innerHTML = '&times;';

      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteTab(tab.id);
      });

      pill.appendChild(closeBtn);

      pill.addEventListener('click', () => {
        switchTab(tab.id);
      });

      pill.addEventListener('dblclick', (e) => {
        e.preventDefault();
        openRenameModal(tab.id);
      });

      pill.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openRenameModal(tab.id);
      });

      tabsBar.appendChild(pill);
    });
  }

  function createSidebarItem(tab) {
    const item = document.createElement('div');
    item.className = `file-item ${tab.id === activeTabId ? 'active' : ''} ${tab.serverPending ? 'has-conflict' : ''}`;
    item.dataset.id = tab.id;

    if (tab.type === 'image') {
      const icon = document.createElement('span');
      icon.className = 'file-icon';
      icon.textContent = '🖼️';
      item.appendChild(icon);
    } else if (tab.type === 'file') {
      const icon = document.createElement('span');
      icon.className = 'file-icon';
      icon.textContent = '📄';
      item.appendChild(icon);
    } else {
      const dot = document.createElement('span');
      dot.className = 'file-lang-dot';
      dot.style.backgroundColor = getLanguageColor(tab.language);
      item.appendChild(dot);
    }

    const name = document.createElement('span');
    name.className = 'file-name';
    name.textContent = tab.name;
    item.appendChild(name);

    if (tab.serverPending) {
      const conflictBadge = document.createElement('span');
      conflictBadge.className = 'file-conflict-badge';
      conflictBadge.title = 'Discrepancia detectada (Clic para resolver)';
      conflictBadge.textContent = '⚠️';
      conflictBadge.addEventListener('click', (e) => {
        e.stopPropagation();
        openConflictModal(tab.id);
      });
      item.appendChild(conflictBadge);
    }

    const actions = document.createElement('div');
    actions.className = 'file-actions';

    const btnRename = document.createElement('button');
    btnRename.className = 'file-action-btn';
    btnRename.title = 'Renombrar';
    btnRename.innerHTML = `
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
      </svg>
    `;
    btnRename.addEventListener('click', (e) => {
      e.stopPropagation();
      openRenameModal(tab.id);
    });

    const btnDelete = document.createElement('button');
    btnDelete.className = 'file-action-btn btn-delete';
    btnDelete.title = 'Eliminar';
    btnDelete.innerHTML = `
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="3 6 5 6 21 6"></polyline>
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
      </svg>
    `;
    btnDelete.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteTab(tab.id);
    });

    actions.appendChild(btnRename);
    actions.appendChild(btnDelete);
    item.appendChild(actions);

    item.addEventListener('click', () => {
      switchTab(tab.id);
    });

    item.addEventListener('dblclick', () => {
      openRenameModal(tab.id);
    });

    item.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openRenameModal(tab.id);
    });

    return item;
  }

  function renderSidebar() {
    fileList.innerHTML = '';

    if (tabs.length === 0) {
      const emptyMsg = document.createElement('div');
      emptyMsg.className = 'sidebar-empty-msg';
      emptyMsg.textContent = 'Sin archivos abiertos';
      fileList.appendChild(emptyMsg);
      return;
    }

    const sections = [
      { key: 'code', title: 'Texto / Código', items: tabs.filter(t => t.type === 'code') },
      { key: 'image', title: 'Imágenes', items: tabs.filter(t => t.type === 'image') },
      { key: 'file', title: 'Archivos (.docx)', items: tabs.filter(t => t.type === 'file') }
    ];

    sections.forEach(section => {
      if (section.items.length === 0) return;

      const isCollapsed = Boolean(collapsedSections[section.key]);
      const sectionEl = document.createElement('div');
      sectionEl.className = `sidebar-section ${isCollapsed ? 'collapsed' : ''}`;

      const header = document.createElement('button');
      header.type = 'button';
      header.className = 'sidebar-section-header';

      const chevron = document.createElement('span');
      chevron.className = 'sidebar-section-chevron';
      chevron.textContent = isCollapsed ? '▶' : '▼';

      const title = document.createElement('span');
      title.className = 'sidebar-section-title';
      title.textContent = section.title;

      const count = document.createElement('span');
      count.className = 'sidebar-section-count';
      count.textContent = String(section.items.length);

      header.appendChild(chevron);
      header.appendChild(title);
      header.appendChild(count);

      header.addEventListener('click', () => {
        collapsedSections[section.key] = !collapsedSections[section.key];
        renderSidebar();
      });

      sectionEl.appendChild(header);

      if (!isCollapsed) {
        const itemsContainer = document.createElement('div');
        itemsContainer.className = 'sidebar-section-items';
        section.items.forEach(tab => {
          itemsContainer.appendChild(createSidebarItem(tab));
        });
        sectionEl.appendChild(itemsContainer);
      }

      fileList.appendChild(sectionEl);
    });
  }

  function createNewTab() {
    let index = tabs.length + 1;
    let name = `archivo-${index}.js`;
    while (tabs.some(t => t.name === name)) {
      index++;
      name = `archivo-${index}.js`;
    }

    const id = 'tab-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4);
    const language = 'javascript';
    const content = '';

    const newTab = {
      id,
      name,
      type: 'code',
      content,
      language,
      version: 1,
      updatedAt: Date.now(),
      lastSyncedContent: content,
      isDirty: false,
      serverPending: null,
      doc: new CodeMirror.Doc(content, getCmMode(language))
    };

    tabs.push(newTab);
    renderTabs();
    renderSidebar();
    switchTab(id);

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'tab_create',
        tab: {
          id: newTab.id,
          name: newTab.name,
          type: newTab.type,
          content: newTab.content,
          language: newTab.language,
          version: newTab.version,
          updatedAt: newTab.updatedAt
        }
      }));
    }

    showToast(`Archivo "${name}" creado`, 'success');
  }

  function createImageTab(dataUrl, fileName) {
    const now = new Date();
    const timeStr = [
      String(now.getHours()).padStart(2, '0'),
      String(now.getMinutes()).padStart(2, '0'),
      String(now.getSeconds()).padStart(2, '0')
    ].join('-');

    const name = fileName ? fileName.trim() : `captura-${timeStr}.png`;
    const id = 'tab-' + Date.now();

    const newTab = {
      id,
      name,
      type: 'image',
      content: dataUrl,
      language: 'image',
      version: 1,
      updatedAt: Date.now(),
      lastSyncedContent: dataUrl,
      isDirty: false,
      serverPending: null,
      doc: null
    };

    tabs.push(newTab);
    renderTabs();
    renderSidebar();
    switchTab(id);

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'tab_create',
        tab: {
          id: newTab.id,
          name: newTab.name,
          type: newTab.type,
          content: newTab.content,
          language: newTab.language,
          version: newTab.version,
          updatedAt: newTab.updatedAt
        }
      }));
    }

    showToast('¡Captura pegada y sincronizada!', 'success');
  }

  function createFileTab(dataUrl, fileName, fileSize) {
    const name = fileName ? fileName.trim() : `documento-${Date.now()}.docx`;
    const id = 'tab-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4);
    const size = typeof fileSize === 'number' ? fileSize : getDataUrlSize(dataUrl);

    const newTab = {
      id,
      name,
      type: 'file',
      content: dataUrl,
      language: 'docx',
      fileSize: size,
      version: 1,
      updatedAt: Date.now(),
      lastSyncedContent: dataUrl,
      isDirty: false,
      serverPending: null,
      doc: null
    };

    tabs.push(newTab);
    renderTabs();
    renderSidebar();
    switchTab(id);

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'tab_create',
        tab: {
          id: newTab.id,
          name: newTab.name,
          type: newTab.type,
          content: newTab.content,
          language: newTab.language,
          fileSize: newTab.fileSize,
          version: newTab.version,
          updatedAt: newTab.updatedAt
        }
      }));
    }

    showToast(`Archivo "${name}" cargado y sincronizado`, 'success');
  }

  function deleteTab(id) {
    const tabIndex = tabs.findIndex(t => t.id === id);
    if (tabIndex === -1) return;

    const deletingTab = tabs[tabIndex];

    if (activeConflictTabId === id) {
      closeConflictModal();
    }

    const wasActive = id === activeTabId;
    let nextTabId = activeTabId;
    if (wasActive) {
      if (tabs.length > 1) {
        const nextIndex = tabIndex === tabs.length - 1 ? tabIndex - 1 : tabIndex + 1;
        nextTabId = tabs[nextIndex].id;
      } else {
        nextTabId = null;
      }
    }

    tabs = tabs.filter(t => t.id !== id);
    renderTabs();
    renderSidebar();

    if (wasActive) {
      switchTab(nextTabId);
    }

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'tab_delete',
        id: id
      }));
    }

    showToast(`Archivo "${deletingTab.name}" eliminado`, 'info');
  }

  // Conflict Modal Functions
  function openConflictModal(tabId) {
    const tab = tabs.find(t => t.id === tabId);
    if (!tab || !tab.serverPending) return;

    activeConflictTabId = tab.id;
    conflictFilename.textContent = tab.name;

    const serverPending = tab.serverPending;
    const localContent = tab.type === 'code'
      ? (tab.id === activeTabId ? editor.getValue() : (tab.doc ? tab.doc.getValue() : (tab.content || '')))
      : (tab.content || '');
    const serverContent = serverPending.content || '';

    // Server Version metadata & stats
    const serverVer = serverPending.version ? `v${serverPending.version}` : 'Versión remota';
    const serverDate = serverPending.updatedAt ? new Date(serverPending.updatedAt).toLocaleTimeString() : 'Reciente';
    conflictServerMeta.textContent = `${serverVer} • ${serverDate}`;

    const serverLines = serverContent.split('\n').length;
    conflictServerStats.textContent = `${serverLines} ${serverLines === 1 ? 'línea' : 'líneas'}, ${serverContent.length} caracteres`;
    conflictServerPreview.textContent = serverContent;

    // Local Version metadata & stats
    const localVer = tab.version ? `v${tab.version}` : 'v1';
    conflictLocalMeta.textContent = `${localVer} (Modificado localmente)`;

    const localLines = localContent.split('\n').length;
    conflictLocalStats.textContent = `${localLines} ${localLines === 1 ? 'línea' : 'líneas'}, ${localContent.length} caracteres`;
    conflictLocalPreview.textContent = localContent;

    conflictModal.classList.remove('hidden');
  }

  function closeConflictModal() {
    conflictModal.classList.add('hidden');
    activeConflictTabId = null;
    const activeTab = getActiveTab();
    if (activeTab && activeTab.type === 'code') {
      editor.focus();
    }
  }

  // Conflict Action: Adopt server version
  btnConflictUseServer.addEventListener('click', () => {
    if (!activeConflictTabId) return;
    const tab = tabs.find(t => t.id === activeConflictTabId);
    if (!tab || !tab.serverPending) return closeConflictModal();

    const serverPending = tab.serverPending;
    tab.content = serverPending.content;
    tab.lastSyncedContent = serverPending.content;
    tab.version = serverPending.version || tab.version;
    tab.updatedAt = serverPending.updatedAt || Date.now();
    tab.isDirty = false;
    tab.serverPending = null;

    if (tab.type === 'code') {
      if (serverPending.language && serverPending.language !== tab.language) {
        tab.language = serverPending.language;
        if (tab.doc) tab.doc.setMode(getCmMode(tab.language));
        if (tab.id === activeTabId) langSelect.value = tab.language;
      }
      if (tab.id === activeTabId) {
        isRemoteUpdate = true;
        editor.setValue(tab.content);
        isRemoteUpdate = false;
        updateStats();
      } else if (tab.doc) {
        tab.doc.setValue(tab.content);
      }
    } else if (tab.type === 'image') {
      if (tab.id === activeTabId) {
        previewImage.src = tab.content;
        updateStats();
      }
    }

    closeConflictModal();
    renderTabs();
    renderSidebar();
    showToast(`Versión del servidor adoptada para "${tab.name}"`, 'info');
  });

  // Conflict Action: Overwrite server with local version (force push)
  btnConflictUseLocal.addEventListener('click', () => {
    if (!activeConflictTabId) return;
    const tab = tabs.find(t => t.id === activeConflictTabId);
    if (!tab) return closeConflictModal();

    const currentLocalContent = tab.type === 'code'
      ? (tab.id === activeTabId ? editor.getValue() : (tab.doc ? tab.doc.getValue() : tab.content))
      : tab.content;

    tab.content = currentLocalContent;
    tab.lastSyncedContent = currentLocalContent;
    tab.isDirty = false;
    tab.serverPending = null;

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'force_push_tab',
        tab: {
          id: tab.id,
          name: tab.name,
          type: tab.type,
          content: currentLocalContent,
          language: tab.language
        }
      }));
    }

    closeConflictModal();
    renderTabs();
    renderSidebar();
    showToast(`Servidor sobrescrito con tu versión local de "${tab.name}"`, 'success');
  });

  // Conflict Action: Create local copy and adopt server version
  btnConflictCreateCopy.addEventListener('click', () => {
    if (!activeConflictTabId) return;
    const tab = tabs.find(t => t.id === activeConflictTabId);
    if (!tab || !tab.serverPending) return closeConflictModal();

    const currentLocalContent = tab.type === 'code'
      ? (tab.id === activeTabId ? editor.getValue() : (tab.doc ? tab.doc.getValue() : tab.content))
      : tab.content;
    const serverPending = tab.serverPending;

    // Determine copy file name
    let baseName = tab.name;
    let ext = '';
    const lastDot = tab.name.lastIndexOf('.');
    if (lastDot > 0) {
      baseName = tab.name.substring(0, lastDot);
      ext = tab.name.substring(lastDot);
    }

    let copyName = `${baseName}-local${ext}`;
    let counter = 2;
    while (tabs.some(t => t.name.toLowerCase() === copyName.toLowerCase())) {
      copyName = `${baseName}-local-${counter}${ext}`;
      counter++;
    }

    const copyTabId = 'tab-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4);
    const copyTab = {
      id: copyTabId,
      name: copyName,
      type: tab.type,
      content: currentLocalContent,
      language: tab.language,
      version: 1,
      updatedAt: Date.now(),
      lastSyncedContent: currentLocalContent,
      isDirty: false,
      serverPending: null,
      doc: tab.type === 'code' ? new CodeMirror.Doc(currentLocalContent, getCmMode(tab.language)) : null
    };
    tabs.push(copyTab);

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'tab_create',
        tab: {
          id: copyTab.id,
          name: copyTab.name,
          type: copyTab.type,
          content: copyTab.content,
          language: copyTab.language,
          version: copyTab.version,
          updatedAt: copyTab.updatedAt
        }
      }));
    }

    // Now adopt server version on the original tab
    tab.content = serverPending.content;
    tab.lastSyncedContent = serverPending.content;
    tab.version = serverPending.version || tab.version;
    tab.updatedAt = serverPending.updatedAt || Date.now();
    tab.isDirty = false;
    tab.serverPending = null;

    if (tab.type === 'code') {
      if (serverPending.language && serverPending.language !== tab.language) {
        tab.language = serverPending.language;
        if (tab.doc) tab.doc.setMode(getCmMode(tab.language));
        if (tab.id === activeTabId) langSelect.value = tab.language;
      }
      if (tab.id === activeTabId) {
        isRemoteUpdate = true;
        editor.setValue(tab.content);
        isRemoteUpdate = false;
        updateStats();
      } else if (tab.doc) {
        tab.doc.setValue(tab.content);
      }
    } else if (tab.type === 'image') {
      if (tab.id === activeTabId) {
        previewImage.src = tab.content;
        updateStats();
      }
    }

    closeConflictModal();
    renderTabs();
    renderSidebar();
    showToast(`Copia creada como "${copyName}" y "${tab.name}" sincronizado`, 'success');
  });

  btnConflictCancel.addEventListener('click', closeConflictModal);
  if (btnConflictClose) btnConflictClose.addEventListener('click', closeConflictModal);
  conflictModal.addEventListener('click', (e) => {
    if (e.target === conflictModal) {
      closeConflictModal();
    }
  });

  // Modal Rename
  function openRenameModal(tabId) {
    const tab = tabs.find(t => t.id === tabId);
    if (!tab) return;
    renamingTabId = tabId;
    renameInput.value = tab.name;
    renameModal.classList.remove('hidden');

    setTimeout(() => {
      renameInput.focus();
      const dotIdx = tab.name.lastIndexOf('.');
      if (dotIdx > 0) {
        renameInput.setSelectionRange(0, dotIdx);
      } else {
        renameInput.select();
      }
    }, 50);
  }

  function closeRenameModal() {
    renameModal.classList.add('hidden');
    renamingTabId = null;
    const activeTab = getActiveTab();
    if (activeTab && activeTab.type === 'code') {
      editor.focus();
    }
  }

  function saveRename() {
    if (!renamingTabId) return;
    const tab = tabs.find(t => t.id === renamingTabId);
    if (!tab) return closeRenameModal();

    const newName = renameInput.value.trim();
    if (!newName) {
      showToast('El nombre no puede estar vacío', 'error');
      return;
    }

    if (newName !== tab.name) {
      tab.name = newName;
      if (tab.type === 'code') {
        const detectedLang = detectLanguageFromName(newName);
        if (detectedLang) {
          tab.language = detectedLang;
          tab.doc.setMode(getCmMode(detectedLang));
          if (tab.id === activeTabId) {
            langSelect.value = detectedLang;
          }
        }
      }

      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'tab_rename',
          id: tab.id,
          name: tab.name,
          language: tab.language
        }));
      }

      renderTabs();
      renderSidebar();
      showToast(`Renombrado a "${tab.name}"`, 'success');
    }

    closeRenameModal();
  }

  btnRenameSave.addEventListener('click', saveRename);
  btnRenameCancel.addEventListener('click', closeRenameModal);
  renameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveRename();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeRenameModal();
    }
  });

  renameModal.addEventListener('click', (e) => {
    if (e.target === renameModal) {
      closeRenameModal();
    }
  });

  // Sidebar toggle
  function toggleSidebar() {
    sidebar.classList.toggle('collapsed');
    setTimeout(() => {
      editor.refresh();
    }, 260);
  }

  sidebarToggle.addEventListener('click', toggleSidebar);
  sidebarToggleHeader.addEventListener('click', toggleSidebar);

  btnNewTab.addEventListener('click', createNewTab);
  btnQuickNewTab.addEventListener('click', createNewTab);
  if (btnEmptyNewTab) btnEmptyNewTab.addEventListener('click', createNewTab);
  if (btnEmptyUpload && imageFileInput) {
    btnEmptyUpload.addEventListener('click', () => {
      imageFileInput.value = '';
      imageFileInput.click();
    });
  }

  function handlePickedFile(file) {
    if (!file) return;
    if (file.type && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (loadEvent) => {
        createImageTab(loadEvent.target.result, file.name);
      };
      reader.readAsDataURL(file);
    } else if (isDocxFile(file)) {
      const reader = new FileReader();
      reader.onload = (loadEvent) => {
        createFileTab(loadEvent.target.result, file.name, file.size);
      };
      reader.readAsDataURL(file);
    } else {
      showToast('Solo se admiten imágenes o archivos .docx', 'error');
    }
  }

  // Upload image or .docx button
  if (btnUploadImage && imageFileInput) {
    btnUploadImage.addEventListener('click', () => {
      imageFileInput.value = '';
      imageFileInput.click();
    });

    imageFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        handlePickedFile(e.target.files[0]);
      }
    });
  }

  // Keyboard shortcut Ctrl+B to toggle sidebar
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) {
      e.preventDefault();
      toggleSidebar();
    }
  });

  // Window resize listener
  window.addEventListener('resize', () => {
    editor.refresh();
  });

  // Language selector change
  langSelect.addEventListener('change', () => {
    const activeTab = getActiveTab();
    if (!activeTab || activeTab.type !== 'code') return;

    const newLang = langSelect.value;
    activeTab.language = newLang;
    activeTab.doc.setMode(getCmMode(newLang));

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'tab_rename',
        id: activeTab.id,
        name: activeTab.name,
        language: activeTab.language
      }));
      ws.send(JSON.stringify({
        type: 'tab_update',
        id: activeTab.id,
        content: activeTab.doc.getValue(),
        language: activeTab.language
      }));
    }

    renderTabs();
    renderSidebar();
  });

  // CodeMirror Change Event
  editor.on('change', () => {
    updateStats();

    if (isRemoteUpdate) return;
    const activeTab = getActiveTab();
    if (!activeTab || activeTab.type !== 'code') return;

    const currentVal = editor.getValue();
    activeTab.content = currentVal;

    // Track dirty state relative to last synced clean content
    if (currentVal !== activeTab.lastSyncedContent) {
      activeTab.isDirty = true;
    } else {
      activeTab.isDirty = false;
    }

    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        // If this tab has an unresolved conflict, do not send until resolved
        if (!activeTab.serverPending) {
          ws.send(JSON.stringify({
            type: 'tab_update',
            id: activeTab.id,
            content: editor.getValue(),
            language: activeTab.language
          }));
          activeTab.lastSyncedContent = editor.getValue();
          activeTab.isDirty = false;
        }
      }
    }, 120);
  });

  // Action: Clear
  btnClear.addEventListener('click', () => {
    const activeTab = getActiveTab();
    if (!activeTab || activeTab.type !== 'code') return;
    if (editor.getValue().length === 0) return;
    editor.setValue('');
    editor.focus();
    showToast('Contenido limpiado', 'info');
  });

  // Robust Text Copy function (supports LAN HTTP)
  function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '-9999px';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      try {
        const successful = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (successful) resolve();
        else reject(new Error('execCommand copy failed'));
      } catch (err) {
        document.body.removeChild(textarea);
        reject(err);
      }
    });
  }

  // Download image helper
  function downloadImage(filename, dataUrl) {
    const link = document.createElement('a');
    link.download = filename || 'captura.png';
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // Copy Image to Clipboard
  async function copyImageToClipboard() {
    const activeTab = getActiveTab();
    if (!activeTab || activeTab.type !== 'image' || !activeTab.content) return;

    try {
      const res = await fetch(activeTab.content);
      const blob = await res.blob();

      if (navigator.clipboard && navigator.clipboard.write && window.ClipboardItem) {
        const mimeType = blob.type || 'image/png';
        const item = new ClipboardItem({ [mimeType]: blob });
        await navigator.clipboard.write([item]);
        showToast('¡Imagen copiada al portapapeles del sistema!', 'success');
        return;
      }
      throw new Error('ClipboardItem API no disponible o contexto HTTP inseguro');
    } catch (err) {
      console.warn('Error al copiar imagen al portapapeles:', err);
      // Fallback: trigger download and show toast
      downloadImage(activeTab.name, activeTab.content);
      showToast('No se pudo copiar directamente (requiere HTTPS). Se descargó el archivo o copia el Data URL.', 'info');
    }
  }

  // Image Viewer Toolbar Handlers
  btnCopyImage.addEventListener('click', copyImageToClipboard);

  btnDownloadImage.addEventListener('click', () => {
    const activeTab = getActiveTab();
    if (!activeTab || activeTab.type !== 'image' || !activeTab.content) return;
    downloadImage(activeTab.name, activeTab.content);
    showToast(`Descargando ${activeTab.name}...`, 'success');
  });

  if (btnDownloadFile) {
    btnDownloadFile.addEventListener('click', () => {
      const activeTab = getActiveTab();
      if (!activeTab || activeTab.type !== 'file' || !activeTab.content) return;
      downloadImage(activeTab.name, activeTab.content);
      showToast(`Descargando ${activeTab.name}...`, 'success');
    });
  }

  btnCopyDataUrl.addEventListener('click', async () => {
    const activeTab = getActiveTab();
    if (!activeTab || activeTab.type !== 'image' || !activeTab.content) return;
    try {
      await copyToClipboard(activeTab.content);
      showToast('¡Data URL copiado al portapapeles!', 'success');
    } catch (err) {
      showToast('Error al copiar Data URL', 'error');
    }
  });

  // Zoom controls
  btnZoomIn.addEventListener('click', () => {
    currentZoom = Math.min(MAX_ZOOM, Math.round((currentZoom + ZOOM_STEP) * 100) / 100);
    updateZoom();
  });

  btnZoomOut.addEventListener('click', () => {
    currentZoom = Math.max(MIN_ZOOM, Math.round((currentZoom - ZOOM_STEP) * 100) / 100);
    updateZoom();
  });

  btnZoomReset.addEventListener('click', () => {
    currentZoom = 1;
    updateZoom();
  });

  // Zoom with mouse wheel over image viewport (when holding Ctrl or standard)
  imageViewport.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      if (e.deltaY < 0) {
        currentZoom = Math.min(MAX_ZOOM, Math.round((currentZoom + ZOOM_STEP) * 100) / 100);
      } else {
        currentZoom = Math.max(MIN_ZOOM, Math.round((currentZoom - ZOOM_STEP) * 100) / 100);
      }
      updateZoom();
    }
  }, { passive: false });

  // Header Copy Button
  btnCopy.addEventListener('click', async () => {
    const activeTab = getActiveTab();
    if (!activeTab) return;

    if (activeTab.type === 'image') {
      await copyImageToClipboard();
      return;
    }

    const text = editor.getValue();
    if (!text) {
      showToast('No hay nada para copiar', 'error');
      return;
    }

    try {
      await copyToClipboard(text);
      btnCopy.classList.add('copied');
      copyText.textContent = '¡Copiado!';
      showToast('¡Copiado al portapapeles del sistema!', 'success');

      setTimeout(() => {
        btnCopy.classList.remove('copied');
        copyText.textContent = 'Copiar';
      }, 1500);
    } catch (err) {
      console.error('Copy failed:', err);
      showToast('Error al copiar: ' + err.message, 'error');
    }
  });

  // Header Paste Button
  btnPaste.addEventListener('click', async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText();
        if (text) {
          editor.setValue(text);
          editor.focus();
          showToast('Contenido pegado desde el portapapeles', 'success');
          return;
        }
      }
      showToast('Usa Ctrl+V directamente en el editor', 'info');
      editor.focus();
    } catch (err) {
      showToast('Permiso de portapapeles bloqueado. Usa Ctrl+V', 'info');
      editor.focus();
    }
  });

  // Keyboard shortcut Ctrl+Shift+C / Cmd+Shift+C to copy
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'C' || e.key === 'c')) {
      e.preventDefault();
      btnCopy.click();
    }
  });

  // Global Paste Listener (handles screenshots from Snipping Tool / Ctrl+C)
  window.addEventListener('paste', (e) => {
    if (!e.clipboardData || !e.clipboardData.items) return;

    const items = e.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type && item.type.indexOf('image') !== -1) {
        e.preventDefault();
        e.stopPropagation();

        const file = item.getAsFile();
        if (!file) continue;

        const reader = new FileReader();
        reader.onload = (loadEvent) => {
          const dataUrl = loadEvent.target.result;
          createImageTab(dataUrl);
        };
        reader.readAsDataURL(file);
        return;
      }
    }
  });

  // Drag & Drop Support
  let dragCounter = 0;
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragCounter++;
    if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
      dropOverlay.classList.remove('hidden');
    }
  });

  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  });

  window.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragCounter--;
    if (dragCounter <= 0) {
      dragCounter = 0;
      dropOverlay.classList.add('hidden');
    }
  });

  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragCounter = 0;
    dropOverlay.classList.add('hidden');

    if (!e.dataTransfer || !e.dataTransfer.files || e.dataTransfer.files.length === 0) return;

    for (let i = 0; i < e.dataTransfer.files.length; i++) {
      const file = e.dataTransfer.files[i];
      if ((file.type && file.type.startsWith('image/')) || isDocxFile(file)) {
        handlePickedFile(file);
        break;
      }
    }
  });

  // WebSocket Connection
  function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;

    statusBadge.className = 'status-badge disconnected';
    statusText.textContent = 'Conectando...';

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      statusBadge.className = 'status-badge connected';
      statusText.textContent = 'En línea';
      reconnectAttempts = 0;
      showToast('Conectado al servidor en tiempo real', 'success');

      // Auto-sync on reconnect to catch up on any edits made on the other PC while asleep/disconnected
      ws.send(JSON.stringify({ type: 'request_sync' }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);

        if (msg.type === 'init') {
          // Initialize tabs from server
          if (Array.isArray(msg.tabs)) {
            if (msg.tabs.length > 0) {
              tabs = msg.tabs.map(t => {
                const tabType = normalizeTabType(t.type);
                const c = t.content || '';
                const lang = t.language || (tabType === 'image' ? 'image' : (tabType === 'file' ? 'docx' : 'javascript'));
                const mapped = {
                  id: t.id,
                  name: t.name,
                  type: tabType,
                  content: c,
                  language: lang,
                  version: typeof t.version === 'number' ? t.version : 1,
                  updatedAt: typeof t.updatedAt === 'number' ? t.updatedAt : Date.now(),
                  lastSyncedContent: c,
                  isDirty: false,
                  serverPending: null,
                  doc: tabType === 'code' ? new CodeMirror.Doc(c, getCmMode(lang)) : null
                };
                if (typeof t.fileSize === 'number') mapped.fileSize = t.fileSize;
                return mapped;
              });

              const targetId = msg.activeTabId && tabs.some(t => t.id === msg.activeTabId)
                ? msg.activeTabId
                : tabs[0].id;

              renderTabs();
              renderSidebar();
              switchTab(targetId);
            } else {
              tabs = [];
              activeTabId = null;
              renderTabs();
              renderSidebar();
              switchTab(null);
            }
          }

          if (typeof msg.clientCount === 'number') {
            clientsBadge.textContent = `${msg.clientCount} online`;
          }
        } else if (msg.type === 'sync_response') {
          if (btnSync) btnSync.classList.remove('syncing');

          let conflictCount = 0;
          if (Array.isArray(msg.tabs)) {
            if (msg.tabs.length === 0 && tabs.length === 0) {
              activeTabId = null;
              renderTabs();
              renderSidebar();
              switchTab(null);
            } else {
              msg.tabs.forEach(serverTab => {
                let localTab = tabs.find(t => t.id === serverTab.id);
                if (!localTab) {
                  // New tab from server
                  const tabType = normalizeTabType(serverTab.type);
                  const c = serverTab.content || '';
                  const lang = serverTab.language || (tabType === 'image' ? 'image' : (tabType === 'file' ? 'docx' : 'javascript'));
                  localTab = {
                    id: serverTab.id,
                    name: serverTab.name,
                    type: tabType,
                    content: c,
                    language: lang,
                    version: typeof serverTab.version === 'number' ? serverTab.version : 1,
                    updatedAt: typeof serverTab.updatedAt === 'number' ? serverTab.updatedAt : Date.now(),
                    lastSyncedContent: c,
                    isDirty: false,
                    serverPending: null,
                    doc: tabType === 'code' ? new CodeMirror.Doc(c, getCmMode(lang)) : null
                  };
                  if (typeof serverTab.fileSize === 'number') localTab.fileSize = serverTab.fileSize;
                  tabs.push(localTab);
                } else {
                  const currentLocal = localTab.type === 'code'
                    ? (localTab.id === activeTabId ? editor.getValue() : (localTab.doc ? localTab.doc.getValue() : localTab.content))
                    : localTab.content;

                  if (currentLocal === serverTab.content) {
                    localTab.content = serverTab.content;
                    localTab.lastSyncedContent = serverTab.content;
                    localTab.version = serverTab.version || localTab.version;
                    localTab.updatedAt = serverTab.updatedAt || Date.now();
                    localTab.name = serverTab.name || localTab.name;
                    if (typeof serverTab.fileSize === 'number') localTab.fileSize = serverTab.fileSize;
                    localTab.isDirty = false;
                    localTab.serverPending = null;
                  } else if (!localTab.isDirty || currentLocal === localTab.lastSyncedContent) {
                    // User has not edited locally; safe to update from server
                    localTab.content = serverTab.content;
                    localTab.lastSyncedContent = serverTab.content;
                    localTab.version = serverTab.version || localTab.version;
                    localTab.updatedAt = serverTab.updatedAt || Date.now();
                    localTab.name = serverTab.name || localTab.name;
                    if (typeof serverTab.fileSize === 'number') localTab.fileSize = serverTab.fileSize;
                    localTab.isDirty = false;
                    localTab.serverPending = null;

                    if (localTab.type === 'code') {
                      if (serverTab.language && serverTab.language !== localTab.language) {
                        localTab.language = serverTab.language;
                        if (localTab.doc) localTab.doc.setMode(getCmMode(serverTab.language));
                        if (localTab.id === activeTabId) langSelect.value = serverTab.language;
                      }
                      if (localTab.id === activeTabId) {
                        isRemoteUpdate = true;
                        const cursor = editor.getCursor();
                        const scrollInfo = editor.getScrollInfo();
                        editor.setValue(serverTab.content);
                        editor.scrollTo(scrollInfo.left, scrollInfo.top);
                        try { editor.setCursor(cursor); } catch(e) {}
                        isRemoteUpdate = false;
                        updateStats();
                      } else if (localTab.doc) {
                        localTab.doc.setValue(serverTab.content);
                      }
                    } else if (localTab.type === 'image' && localTab.id === activeTabId) {
                      previewImage.src = localTab.content;
                      updateStats();
                    } else if (localTab.type === 'file' && localTab.id === activeTabId) {
                      fileViewerName.textContent = localTab.name;
                      fileViewerSize.textContent = formatBytes(getFileSizeBytes(localTab));
                      updateStats();
                    }
                  } else {
                    // User has edited locally and server content differs
                    localTab.serverPending = serverTab;
                    conflictCount++;
                  }
                }
              });

              renderTabs();
              renderSidebar();
              if (activeTabId === null && tabs.length > 0) {
                switchTab(tabs[0].id);
              }
            }

            if (conflictCount > 0) {
              const activeTab = getActiveTab();
              if (activeTab && activeTab.serverPending) {
                openConflictModal(activeTab.id);
              } else {
                const firstConflicted = tabs.find(t => t.serverPending);
                if (firstConflicted) {
                  switchTab(firstConflicted.id);
                  openConflictModal(firstConflicted.id);
                }
              }
              showToast(`⚠️ Se detectaron discrepancias en ${conflictCount} archivo(s)`, 'error');
            } else if (manualSyncRequested) {
              showToast('Documentos sincronizados con el servidor', 'success');
              manualSyncRequested = false;
            }
          }
        } else if (msg.type === 'tab_create') {
          if (msg.tab && !tabs.some(t => t.id === msg.tab.id)) {
            const tabType = normalizeTabType(msg.tab.type);
            const c = msg.tab.content || '';
            const lang = msg.tab.language || (tabType === 'image' ? 'image' : (tabType === 'file' ? 'docx' : 'javascript'));
            const incomingTab = {
              id: msg.tab.id,
              name: msg.tab.name,
              type: tabType,
              content: c,
              language: lang,
              version: typeof msg.tab.version === 'number' ? msg.tab.version : 1,
              updatedAt: typeof msg.tab.updatedAt === 'number' ? msg.tab.updatedAt : Date.now(),
              lastSyncedContent: c,
              isDirty: false,
              serverPending: null,
              doc: tabType === 'code' ? new CodeMirror.Doc(c, getCmMode(lang)) : null
            };
            if (typeof msg.tab.fileSize === 'number') incomingTab.fileSize = msg.tab.fileSize;
            tabs.push(incomingTab);
            renderTabs();
            renderSidebar();
            if (activeTabId === null) {
              switchTab(incomingTab.id);
            }
            const toastMsg = tabType === 'image'
              ? `Nueva captura: ${incomingTab.name}`
              : (tabType === 'file' ? `Nuevo archivo .docx: ${incomingTab.name}` : `Nuevo archivo: ${incomingTab.name}`);
            showToast(toastMsg, 'info');
          }
        } else if (msg.type === 'tab_update') {
          const tab = tabs.find(t => t.id === msg.id);
          if (tab) {
            if (msg.force === true) {
              // Forced push / overwrite from server
              tab.serverPending = null;
              tab.isDirty = false;
              tab.version = msg.version || tab.version;
              tab.updatedAt = msg.updatedAt || Date.now();
              if (typeof msg.content === 'string') {
                tab.content = msg.content;
                tab.lastSyncedContent = msg.content;
              }
              if (tab.type === 'code') {
                if (msg.language && msg.language !== tab.language) {
                  tab.language = msg.language;
                  if (tab.doc) tab.doc.setMode(getCmMode(msg.language));
                  if (tab.id === activeTabId) langSelect.value = msg.language;
                }
                if (tab.id === activeTabId) {
                  if (typeof msg.content === 'string' && msg.content !== editor.getValue()) {
                    isRemoteUpdate = true;
                    const cursor = editor.getCursor();
                    const scrollInfo = editor.getScrollInfo();
                    editor.setValue(msg.content);
                    editor.scrollTo(scrollInfo.left, scrollInfo.top);
                    try { editor.setCursor(cursor); } catch(e) {}
                    isRemoteUpdate = false;
                    updateStats();
                  }
                } else if (tab.doc && typeof msg.content === 'string') {
                  tab.doc.setValue(msg.content);
                }
              } else if (tab.type === 'image') {
                if (tab.id === activeTabId) {
                  previewImage.src = tab.content;
                  updateStats();
                }
              }
              renderTabs();
              renderSidebar();
              return;
            }

            // Normal update from another client
            if (tab.type === 'image') {
              if (typeof msg.content === 'string') {
                tab.content = msg.content;
                tab.lastSyncedContent = msg.content;
                tab.version = msg.version || tab.version;
                tab.updatedAt = msg.updatedAt || Date.now();
                if (tab.id === activeTabId) {
                  previewImage.src = tab.content;
                  const sizeBytes = getDataUrlSize(tab.content);
                  if (previewImage.naturalWidth) {
                    imageInfo.textContent = `${previewImage.naturalWidth} × ${previewImage.naturalHeight} px • ${formatBytes(sizeBytes)}`;
                    statsInfo.textContent = `${previewImage.naturalWidth} × ${previewImage.naturalHeight} px (${formatBytes(sizeBytes)})`;
                  }
                }
              }
            } else {
              if (msg.language && msg.language !== tab.language) {
                tab.language = msg.language;
                if (tab.doc) tab.doc.setMode(getCmMode(msg.language));
                if (tab.id === activeTabId) {
                  langSelect.value = msg.language;
                }
                renderTabs();
                renderSidebar();
              }

              if (typeof msg.content === 'string') {
                const currentLocal = tab.id === activeTabId
                  ? editor.getValue()
                  : (tab.doc ? tab.doc.getValue() : tab.content);

                if (currentLocal === msg.content) {
                  tab.content = msg.content;
                  tab.lastSyncedContent = msg.content;
                  tab.isDirty = false;
                  tab.serverPending = null;
                  tab.version = msg.version || tab.version;
                  tab.updatedAt = msg.updatedAt || Date.now();
                  renderTabs();
                  renderSidebar();
                } else if (!tab.isDirty || currentLocal === tab.lastSyncedContent) {
                  // User has not edited locally; safe to update
                  tab.content = msg.content;
                  tab.lastSyncedContent = msg.content;
                  tab.version = msg.version || tab.version;
                  tab.updatedAt = msg.updatedAt || Date.now();
                  tab.isDirty = false;
                  tab.serverPending = null;

                  if (tab.id === activeTabId) {
                    isRemoteUpdate = true;
                    const cursor = editor.getCursor();
                    const scrollInfo = editor.getScrollInfo();
                    editor.setValue(msg.content);
                    editor.scrollTo(scrollInfo.left, scrollInfo.top);
                    try {
                      editor.setCursor(cursor);
                    } catch (e) {}
                    isRemoteUpdate = false;
                    updateStats();
                  } else if (tab.doc) {
                    tab.doc.setValue(msg.content);
                  }
                  renderTabs();
                  renderSidebar();
                } else {
                  // Conflict: local edits differ from incoming update
                  tab.serverPending = {
                    content: msg.content,
                    language: msg.language || tab.language,
                    version: msg.version || ((tab.version || 0) + 1),
                    updatedAt: msg.updatedAt || Date.now()
                  };
                  renderTabs();
                  renderSidebar();
                  showToast(`⚠️ Conflicto detectado en "${tab.name}". Haz clic en Sincronizar para resolverlo.`, 'error');
                }
              }
            }
          }
        } else if (msg.type === 'tab_rename') {
          const tab = tabs.find(t => t.id === msg.id);
          if (tab) {
            if (msg.name) tab.name = msg.name;
            if (tab.type === 'code' && msg.language) {
              tab.language = msg.language;
              if (tab.doc) tab.doc.setMode(getCmMode(msg.language));
              if (tab.id === activeTabId) {
                langSelect.value = msg.language;
              }
            }
            renderTabs();
            renderSidebar();
            showToast(`Archivo renombrado a "${tab.name}"`, 'info');
          }
        } else if (msg.type === 'tab_delete') {
          const deletingTab = tabs.find(t => t.id === msg.id);
          if (deletingTab) {
            const wasActive = msg.id === activeTabId;
            let nextTabId = activeTabId;
            if (wasActive) {
              if (tabs.length > 1) {
                const deleteIdx = tabs.findIndex(t => t.id === msg.id);
                const nextIdx = deleteIdx === tabs.length - 1 ? deleteIdx - 1 : deleteIdx + 1;
                nextTabId = tabs[nextIdx].id;
              } else {
                nextTabId = null;
              }
            }
            tabs = tabs.filter(t => t.id !== msg.id);
            renderTabs();
            renderSidebar();
            if (wasActive) {
              switchTab(nextTabId);
            }
            showToast(`Archivo "${deletingTab.name}" fue eliminado`, 'info');
          }
        } else if (msg.type === 'clients') {
          if (typeof msg.count === 'number') {
            clientsBadge.textContent = `${msg.count} online`;
          }
        }
      } catch (err) {
        console.error('Error procesando mensaje WS:', err);
      }
    };

    ws.onclose = () => {
      statusBadge.className = 'status-badge disconnected';
      statusText.textContent = 'Desconectado';
      clientsBadge.textContent = '0 online';

      // Reconnection with backoff (max 5s)
      reconnectAttempts++;
      const delay = Math.min(1000 * reconnectAttempts, 5000);
      setTimeout(connectWebSocket, delay);
    };

    ws.onerror = (err) => {
      console.warn('WebSocket error:', err);
      ws.close();
    };
  }

  // Sincronizar button click handler
  if (btnSync) {
    btnSync.addEventListener('click', () => {
      const activeTab = getActiveTab();
      if (activeTab && activeTab.serverPending) {
        openConflictModal(activeTab.id);
        return;
      }

      const conflictedTab = tabs.find(t => t.serverPending);
      if (conflictedTab) {
        switchTab(conflictedTab.id);
        openConflictModal(conflictedTab.id);
        return;
      }

      if (ws && ws.readyState === WebSocket.OPEN) {
        btnSync.classList.add('syncing');
        manualSyncRequested = true;
        ws.send(JSON.stringify({ type: 'request_sync' }));
        setTimeout(() => {
          btnSync.classList.remove('syncing');
        }, 4000);
      } else {
        showToast('No hay conexión con el servidor', 'error');
      }
    });
  }

  // Initialize
  connectWebSocket();
  updateStats();
  editor.focus();
})();
