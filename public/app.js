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
  const btnQuickNewTab = document.getElementById('btn-quick-new-tab');
  const fileList = document.getElementById('file-list');
  const tabsBar = document.getElementById('tabs-bar');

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
  // Each item: { id, name, language, doc: CodeMirror.Doc }
  let tabs = [];
  let activeTabId = null;

  // Synchronization & UI State
  let ws = null;
  let isRemoteUpdate = false;
  let debounceTimer = null;
  let reconnectAttempts = 0;
  let toastTimer = null;
  let renamingTabId = null;

  function showToast(message, type = 'info') {
    if (toastTimer) clearTimeout(toastTimer);
    toast.textContent = message;
    toast.className = `toast show ${type}`;
    toastTimer = setTimeout(() => {
      toast.className = 'toast';
    }, 2500);
  }

  function getCmMode(lang) {
    if (!lang || lang === 'null') return null;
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

  function getActiveTab() {
    return tabs.find(t => t.id === activeTabId) || null;
  }

  function updateStats() {
    const text = editor.getValue();
    const lines = editor.lineCount();
    const chars = text.length;
    statsInfo.textContent = `${lines} ${lines === 1 ? 'línea' : 'líneas'}, ${chars} caracteres`;
  }

  function switchTab(id) {
    if (id === activeTabId && getActiveTab()) return;
    const targetTab = tabs.find(t => t.id === id);
    if (!targetTab) return;

    activeTabId = targetTab.id;
    isRemoteUpdate = true;
    editor.swapDoc(targetTab.doc);
    isRemoteUpdate = false;

    if (langSelect.value !== targetTab.language) {
      langSelect.value = targetTab.language;
    }

    updateStats();
    renderTabs();
    renderSidebar();
    editor.focus();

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
      pill.title = `${tab.name} (${tab.language || 'texto'})`;

      const dot = document.createElement('span');
      dot.className = 'tab-pill-dot';
      dot.style.backgroundColor = getLanguageColor(tab.language);

      const title = document.createElement('span');
      title.className = 'tab-pill-title';
      title.textContent = tab.name;

      const closeBtn = document.createElement('button');
      closeBtn.className = 'tab-pill-close';
      closeBtn.title = tabs.length > 1 ? 'Cerrar archivo' : 'No se puede cerrar el único archivo';
      closeBtn.innerHTML = '&times;';

      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteTab(tab.id);
      });

      pill.appendChild(dot);
      pill.appendChild(title);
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

      const dot = document.createElement('span');
      dot.className = 'file-lang-dot';
      dot.style.backgroundColor = getLanguageColor(tab.language);

      const name = document.createElement('span');
      name.className = 'file-name';
      name.textContent = tab.name;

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

      item.appendChild(dot);
      item.appendChild(name);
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
          content: newTab.content || '',
          language: newTab.language
        }
      }));
    }

    showToast(`Archivo "${name}" creado`, 'success');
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
    editor.focus();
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
      const detectedLang = detectLanguageFromName(newName);
      if (detectedLang) {
        tab.language = detectedLang;
        tab.doc.setMode(getCmMode(detectedLang));
        if (tab.id === activeTabId) {
          langSelect.value = detectedLang;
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
    // CodeMirror refresh to adapt to the new width smoothly
    setTimeout(() => {
      editor.refresh();
    }, 260);
  }

  sidebarToggle.addEventListener('click', toggleSidebar);
  sidebarToggleHeader.addEventListener('click', toggleSidebar);

  btnNewTab.addEventListener('click', createNewTab);
  btnQuickNewTab.addEventListener('click', createNewTab);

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
    if (!activeTab) return;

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
    if (!activeTab) return;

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
    if (editor.getValue().length === 0) return;
    editor.setValue('');
    editor.focus();
    showToast('Contenido limpiado', 'info');
  });

  // Robust Copy function (supports LAN HTTP)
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

  // Action: Copy
  btnCopy.addEventListener('click', async () => {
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

  // Action: Paste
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
            tabs = msg.tabs.map(t => ({
              id: t.id,
              name: t.name,
              language: t.language || 'javascript',
              doc: new CodeMirror.Doc(t.content || '', getCmMode(t.language || 'javascript'))
            }));

            const targetId = msg.activeTabId && tabs.some(t => t.id === msg.activeTabId)
              ? msg.activeTabId
              : tabs[0].id;

            activeTabId = targetId;
            const currentTab = getActiveTab();

            isRemoteUpdate = true;
            editor.swapDoc(currentTab.doc);
            if (currentTab.language) {
              langSelect.value = currentTab.language;
            }
            isRemoteUpdate = false;

            renderTabs();
            renderSidebar();
            updateStats();
          }

          if (typeof msg.clientCount === 'number') {
            clientsBadge.textContent = `${msg.clientCount} online`;
          }
        } else if (msg.type === 'tab_create') {
          if (msg.tab && !tabs.some(t => t.id === msg.tab.id)) {
            const incomingTab = {
              id: msg.tab.id,
              name: msg.tab.name,
              language: msg.tab.language || 'javascript',
              doc: new CodeMirror.Doc(msg.tab.content || '', getCmMode(msg.tab.language || 'javascript'))
            };
            tabs.push(incomingTab);
            renderTabs();
            renderSidebar();
            showToast(`Nuevo archivo: ${incomingTab.name}`, 'info');
          }
        } else if (msg.type === 'tab_update') {
          const tab = tabs.find(t => t.id === msg.id);
          if (tab) {
            if (msg.language && msg.language !== tab.language) {
              tab.language = msg.language;
              tab.doc.setMode(getCmMode(msg.language));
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
                if (tab.doc.getValue() !== msg.content) {
                  tab.doc.setValue(msg.content);
                }
              }
            }
          }
        } else if (msg.type === 'tab_rename') {
          const tab = tabs.find(t => t.id === msg.id);
          if (tab) {
            if (msg.name) tab.name = msg.name;
            if (msg.language) {
              tab.language = msg.language;
              tab.doc.setMode(getCmMode(msg.language));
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
