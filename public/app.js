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

  // Rename Modal Elements
  const renameModal = document.getElementById('rename-modal');
  const renameInput = document.getElementById('rename-input');
  const btnRenameCancel = document.getElementById('btn-rename-cancel');
  const btnRenameSave = document.getElementById('btn-rename-save');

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
  // Each item: { id, name, type: 'code' | 'image', content, language, doc: CodeMirror.Doc | null }
  let tabs = [];
  let activeTabId = null;

  // Synchronization & UI State
  let ws = null;
  let isRemoteUpdate = false;
  let debounceTimer = null;
  let reconnectAttempts = 0;
  let toastTimer = null;
  let renamingTabId = null;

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

  function getActiveTab() {
    return tabs.find(t => t.id === activeTabId) || null;
  }

  function updateStats() {
    const activeTab = getActiveTab();
    if (activeTab && activeTab.type === 'image') {
      const sizeBytes = getDataUrlSize(activeTab.content);
      if (previewImage.naturalWidth) {
        statsInfo.textContent = `${previewImage.naturalWidth} × ${previewImage.naturalHeight} px (${formatBytes(sizeBytes)})`;
      } else {
        statsInfo.textContent = `Imagen (${formatBytes(sizeBytes)})`;
      }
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

  function switchTab(id) {
    const targetTab = tabs.find(t => t.id === id);
    if (!targetTab) return;

    activeTabId = targetTab.id;

    if (targetTab.type === 'image') {
      // Hide CodeMirror wrapper, show image viewer
      editor.getWrapperElement().style.display = 'none';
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
    } else {
      // Show CodeMirror wrapper, hide image viewer
      imageViewerContainer.classList.add('hidden');
      editor.getWrapperElement().style.display = '';

      langSelect.disabled = false;
      btnClear.disabled = false;
      btnPaste.disabled = false;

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

    renderTabs();
    renderSidebar();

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
      pill.className = `tab-pill ${tab.id === activeTabId ? 'active' : ''}`;
      pill.dataset.id = tab.id;
      pill.title = tab.type === 'image' ? `${tab.name} (imagen)` : `${tab.name} (${tab.language || 'texto'})`;

      if (tab.type === 'image') {
        const icon = document.createElement('span');
        icon.className = 'tab-pill-icon';
        icon.textContent = '🖼️';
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

      const closeBtn = document.createElement('button');
      closeBtn.className = 'tab-pill-close';
      closeBtn.title = tabs.length > 1 ? 'Cerrar archivo' : 'No se puede cerrar el único archivo';
      closeBtn.innerHTML = '&times;';

      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteTab(tab.id);
      });

      pill.appendChild(closeBtn);

      pill.addEventListener('click', () => {
        switchTab(tab.id);
      });

      pill.addEventListener('dblclick', () => {
        openRenameModal(tab.id);
      });

      tabsBar.appendChild(pill);
    });
  }

  function renderSidebar() {
    fileList.innerHTML = '';
    tabs.forEach(tab => {
      const item = document.createElement('div');
      item.className = `file-item ${tab.id === activeTabId ? 'active' : ''}`;
      item.dataset.id = tab.id;

      if (tab.type === 'image') {
        const icon = document.createElement('span');
        icon.className = 'file-icon';
        icon.textContent = '🖼️';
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
      btnDelete.title = tabs.length > 1 ? 'Eliminar' : 'No se puede eliminar';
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

      fileList.appendChild(item);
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
      doc: new CodeMirror.Doc(content, getCmMode(language))
    };

    tabs.push(newTab);
    switchTab(id);

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'tab_create',
        tab: {
          id: newTab.id,
          name: newTab.name,
          type: newTab.type,
          content: newTab.content,
          language: newTab.language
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
      doc: null
    };

    tabs.push(newTab);
    switchTab(id);

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'tab_create',
        tab: {
          id: newTab.id,
          name: newTab.name,
          type: newTab.type,
          content: newTab.content,
          language: newTab.language
        }
      }));
    }

    showToast('¡Captura pegada y sincronizada!', 'success');
  }

  function deleteTab(id) {
    if (tabs.length <= 1) {
      showToast('No se puede eliminar el único archivo abierto', 'error');
      return;
    }

    const tabIndex = tabs.findIndex(t => t.id === id);
    if (tabIndex === -1) return;

    const deletingTab = tabs[tabIndex];

    // If deleting the active tab, switch to adjacent tab first
    if (id === activeTabId) {
      const nextIndex = tabIndex === tabs.length - 1 ? tabIndex - 1 : tabIndex + 1;
      switchTab(tabs[nextIndex].id);
    }

    tabs = tabs.filter(t => t.id !== id);
    renderTabs();
    renderSidebar();

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'tab_delete',
        id: id
      }));
    }

    showToast(`Archivo "${deletingTab.name}" eliminado`, 'info');
  }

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

  // Upload image button
  if (btnUploadImage && imageFileInput) {
    btnUploadImage.addEventListener('click', () => {
      imageFileInput.value = '';
      imageFileInput.click();
    });

    imageFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        const file = e.target.files[0];
        if (file.type && file.type.startsWith('image/')) {
          const reader = new FileReader();
          reader.onload = (loadEvent) => {
            createImageTab(loadEvent.target.result, file.name);
          };
          reader.readAsDataURL(file);
        }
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
    if (!activeTab || activeTab.type === 'image') return;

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
    if (!activeTab || activeTab.type === 'image') return;

    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'tab_update',
          id: activeTab.id,
          content: editor.getValue(),
          language: activeTab.language
        }));
      }
    }, 120);
  });

  // Action: Clear
  btnClear.addEventListener('click', () => {
    const activeTab = getActiveTab();
    if (!activeTab || activeTab.type === 'image') return;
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
      if (file.type && file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (loadEvent) => {
          createImageTab(loadEvent.target.result, file.name);
        };
        reader.readAsDataURL(file);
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
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);

        if (msg.type === 'init') {
          // Initialize tabs from server
          if (Array.isArray(msg.tabs) && msg.tabs.length > 0) {
            tabs = msg.tabs.map(t => {
              const tabType = t.type === 'image' ? 'image' : 'code';
              return {
                id: t.id,
                name: t.name,
                type: tabType,
                content: t.content || '',
                language: t.language || (tabType === 'image' ? 'image' : 'javascript'),
                doc: tabType === 'code' ? new CodeMirror.Doc(t.content || '', getCmMode(t.language || 'javascript')) : null
              };
            });

            const targetId = msg.activeTabId && tabs.some(t => t.id === msg.activeTabId)
              ? msg.activeTabId
              : tabs[0].id;

            switchTab(targetId);
          }

          if (typeof msg.clientCount === 'number') {
            clientsBadge.textContent = `${msg.clientCount} online`;
          }
        } else if (msg.type === 'tab_create') {
          if (msg.tab && !tabs.some(t => t.id === msg.tab.id)) {
            const tabType = msg.tab.type === 'image' ? 'image' : 'code';
            const incomingTab = {
              id: msg.tab.id,
              name: msg.tab.name,
              type: tabType,
              content: msg.tab.content || '',
              language: msg.tab.language || (tabType === 'image' ? 'image' : 'javascript'),
              doc: tabType === 'code' ? new CodeMirror.Doc(msg.tab.content || '', getCmMode(msg.tab.language || 'javascript')) : null
            };
            tabs.push(incomingTab);
            renderTabs();
            renderSidebar();
            showToast(tabType === 'image' ? `Nueva captura: ${incomingTab.name}` : `Nuevo archivo: ${incomingTab.name}`, 'info');
          }
        } else if (msg.type === 'tab_update') {
          const tab = tabs.find(t => t.id === msg.id);
          if (tab) {
            if (tab.type === 'image') {
              if (typeof msg.content === 'string') {
                tab.content = msg.content;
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
                if (tab.id === activeTabId) {
                  if (msg.content !== editor.getValue()) {
                    isRemoteUpdate = true;
                    const cursor = editor.getCursor();
                    const scrollInfo = editor.getScrollInfo();

                    editor.setValue(msg.content);

                    editor.scrollTo(scrollInfo.left, scrollInfo.top);
                    try {
                      editor.setCursor(cursor);
                    } catch (e) {
                      // Cursor out of bounds if text shortened
                    }
                    isRemoteUpdate = false;
                    updateStats();
                  }
                } else {
                  if (tab.doc && tab.doc.getValue() !== msg.content) {
                    tab.doc.setValue(msg.content);
                  }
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
          if (tabs.length > 1) {
            const deletingTab = tabs.find(t => t.id === msg.id);
            if (deletingTab) {
              if (msg.id === activeTabId) {
                const deleteIdx = tabs.findIndex(t => t.id === msg.id);
                const nextIdx = deleteIdx === tabs.length - 1 ? deleteIdx - 1 : deleteIdx + 1;
                switchTab(tabs[nextIdx].id);
              }
              tabs = tabs.filter(t => t.id !== msg.id);
              renderTabs();
              renderSidebar();
              showToast(`Archivo "${deletingTab.name}" fue eliminado`, 'info');
            }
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

  // Initialize
  connectWebSocket();
  updateStats();
  editor.focus();
})();
