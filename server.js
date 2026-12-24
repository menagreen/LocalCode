const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'clipboard.json');

// Ensure data folder exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Normalize tab type to 'code' | 'image' | 'file'
function normalizeTabType(type) {
  if (type === 'image') return 'image';
  if (type === 'file') return 'file';
  return 'code';
}

// Initial state in memory
let state = {
  tabs: [
    {
      id: 'tab-1',
      name: 'main.js',
      type: 'code',
      content: '// Tu código aquí...\n// Bienvenido a tu portapapeles compartido en red local.',
      language: 'javascript',
      version: 1,
      updatedAt: Date.now()
    }
  ],
  activeTabId: 'tab-1',
  updatedAt: Date.now()
};

// Load initial state if present, handling backwards compatibility
if (fs.existsSync(DATA_FILE)) {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed) {
      if (Array.isArray(parsed.tabs)) {
        state.tabs = parsed.tabs.map(t => {
          const normalized = {
            ...t,
            type: normalizeTabType(t.type),
            version: typeof t.version === 'number' ? t.version : 1,
            updatedAt: typeof t.updatedAt === 'number' ? t.updatedAt : Date.now()
          };
          if (typeof t.fileSize === 'number') {
            normalized.fileSize = t.fileSize;
          }
          return normalized;
        });
        state.activeTabId = state.tabs.length === 0
          ? null
          : (parsed.activeTabId && state.tabs.some(t => t.id === parsed.activeTabId)
            ? parsed.activeTabId
            : state.tabs[0].id);
        state.updatedAt = parsed.updatedAt || Date.now();
      } else if (typeof parsed.content === 'string') {
        // Backwards compatibility for single-string clipboard format
        state.tabs = [
          {
            id: 'tab-1',
            name: 'main.js',
            type: 'code',
            content: parsed.content,
            language: parsed.language || 'javascript',
            version: 1,
            updatedAt: Date.now()
          }
        ];
        state.activeTabId = 'tab-1';
        state.updatedAt = parsed.updatedAt || Date.now();
      }
    }
  } catch (err) {
    console.error('Error loading saved state:', err.message);
  }
}

// Debounced file saver
let saveTimeout = null;
function persistState() {
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf-8');
    } catch (err) {
      console.error('Error saving state:', err.message);
    }
  }, 500);
}

// MIME types for static files
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ status: 'ok', tabs: state.tabs.length, time: Date.now() }));
  }

  let reqPath = req.url.split('?')[0];
  if (reqPath === '/' || reqPath === '') {
    reqPath = '/index.html';
  }

  const safePath = path.normalize(reqPath).replace(/^(\.\.[\/\\])+/, '');
  const filePath = path.join(__dirname, 'public', safePath);

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('404 Not Found');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(filePath).pipe(res);
  });
});

// WebSocket Server (50MB maxPayload for large screenshots)
const wss = new WebSocketServer({ server, maxPayload: 50 * 1024 * 1024 });

function broadcast(senderWs, message) {
  const payload = JSON.stringify(message);
  for (const client of wss.clients) {
    if (client !== senderWs && client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  // Send initial state to newly connected client
  ws.send(JSON.stringify({
    type: 'init',
    tabs: state.tabs,
    activeTabId: state.activeTabId,
    clientCount: wss.clients.size
  }));

  // Broadcast updated client count to all clients
  broadcast(null, {
    type: 'clients',
    count: wss.clients.size
  });

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());

      if (msg.type === 'tab_create') {
        if (msg.tab && msg.tab.id && msg.tab.name) {
          const tabType = normalizeTabType(msg.tab.type);
          const defaultLang = tabType === 'image' ? 'image' : (tabType === 'file' ? 'docx' : 'javascript');
          const newTab = {
            id: String(msg.tab.id),
            name: String(msg.tab.name).trim(),
            type: tabType,
            content: typeof msg.tab.content === 'string' ? msg.tab.content : '',
            language: typeof msg.tab.language === 'string' ? msg.tab.language : defaultLang,
            version: typeof msg.tab.version === 'number' ? msg.tab.version : 1,
            updatedAt: typeof msg.tab.updatedAt === 'number' ? msg.tab.updatedAt : Date.now()
          };
          if (typeof msg.tab.fileSize === 'number') {
            newTab.fileSize = msg.tab.fileSize;
          }
          const existingIdx = state.tabs.findIndex(t => t.id === newTab.id);
          if (existingIdx !== -1) {
            state.tabs[existingIdx] = newTab;
          } else {
            state.tabs.push(newTab);
          }
          if (state.activeTabId === null) {
            state.activeTabId = newTab.id;
          }
          state.updatedAt = Date.now();
          persistState();

          broadcast(ws, {
            type: 'tab_create',
            tab: newTab
          });
        }
      } else if (msg.type === 'tab_update') {
        if (msg.id) {
          const tab = state.tabs.find(t => t.id === msg.id);
          if (tab) {
            if (typeof msg.content === 'string') {
              tab.content = msg.content;
            }
            if (typeof msg.language === 'string') {
              tab.language = msg.language;
            }
            tab.version = (tab.version || 0) + 1;
            tab.updatedAt = Date.now();
            state.updatedAt = Date.now();
            persistState();

            broadcast(ws, {
              type: 'tab_update',
              id: tab.id,
              content: tab.content,
              language: tab.language,
              version: tab.version,
              updatedAt: tab.updatedAt
            });
          }
        }
      } else if (msg.type === 'tab_rename') {
        if (msg.id && msg.name) {
          const tab = state.tabs.find(t => t.id === msg.id);
          if (tab) {
            tab.name = String(msg.name).trim() || tab.name;
            if (typeof msg.language === 'string') {
              tab.language = msg.language;
            }
            tab.version = (tab.version || 0) + 1;
            tab.updatedAt = Date.now();
            state.updatedAt = Date.now();
            persistState();

            broadcast(ws, {
              type: 'tab_rename',
              id: tab.id,
              name: tab.name,
              language: tab.language,
              version: tab.version,
              updatedAt: tab.updatedAt
            });
          }
        }
      } else if (msg.type === 'request_sync') {
        ws.send(JSON.stringify({
          type: 'sync_response',
          tabs: state.tabs,
          serverTime: Date.now()
        }));
      } else if (msg.type === 'force_push_tab') {
        if (msg.tab && msg.tab.id) {
          let tab = state.tabs.find(t => t.id === msg.tab.id);
          if (!tab) {
            const tabType = normalizeTabType(msg.tab.type);
            const defaultLang = tabType === 'image' ? 'image' : (tabType === 'file' ? 'docx' : 'javascript');
            tab = {
              id: String(msg.tab.id),
              name: String(msg.tab.name || 'archivo.js').trim(),
              type: tabType,
              content: typeof msg.tab.content === 'string' ? msg.tab.content : '',
              language: typeof msg.tab.language === 'string' ? msg.tab.language : defaultLang,
              version: 0,
              updatedAt: Date.now()
            };
            if (typeof msg.tab.fileSize === 'number') {
              tab.fileSize = msg.tab.fileSize;
            }
            state.tabs.push(tab);
            if (state.activeTabId === null) {
              state.activeTabId = tab.id;
            }
          } else {
            if (typeof msg.tab.content === 'string') tab.content = msg.tab.content;
            if (typeof msg.tab.name === 'string' && msg.tab.name.trim()) tab.name = msg.tab.name.trim();
            if (typeof msg.tab.language === 'string') tab.language = msg.tab.language;
            if (msg.tab.type) tab.type = normalizeTabType(msg.tab.type);
            if (typeof msg.tab.fileSize === 'number') tab.fileSize = msg.tab.fileSize;
          }
          tab.version = (tab.version || 0) + 1;
          tab.updatedAt = Date.now();
          state.updatedAt = Date.now();
          persistState();

          // Broadcast to all other connected clients
          broadcast(ws, {
            ...tab,
            type: 'tab_update',
            tabType: tab.type,
            force: true
          });

          // Also reply to the sender client with the updated tab info
          ws.send(JSON.stringify({
            ...tab,
            type: 'tab_update',
            tabType: tab.type,
            force: true
          }));
        }
      } else if (msg.type === 'tab_delete') {
        if (msg.id) {
          const initialLen = state.tabs.length;
          state.tabs = state.tabs.filter(t => t.id !== msg.id);
          if (state.tabs.length < initialLen) {
            if (state.activeTabId === msg.id) {
              state.activeTabId = state.tabs.length > 0 ? state.tabs[0].id : null;
            }
            state.updatedAt = Date.now();
            persistState();

            broadcast(ws, {
              type: 'tab_delete',
              id: msg.id
            });
          }
        }
      }
    } catch (err) {
      console.error('WebSocket message parsing error:', err.message);
    }
  });

  ws.on('close', () => {
    broadcast(null, {
      type: 'clients',
      count: wss.clients.size
    });
  });
});

// Ping interval to terminate dead connections
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

wss.on('close', () => {
  clearInterval(heartbeat);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`LAN Shared Clipboard running on http://0.0.0.0:${PORT}`);
});
