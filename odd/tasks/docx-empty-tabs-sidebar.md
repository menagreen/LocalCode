# Feature: DOCX Drag-and-Drop, Empty Tabs State, Sidebar Grouping & Tab Rename

- **Locator:** `odd/tasks/docx-empty-tabs-sidebar.md`
- **Engram mirror:** pending (Engram MCP not available in this session)
- **TDD mode:** disabled (no test framework configured; functional Node/WS verification script + syntax checks)
- **Delivery strategy:** `ask-on-risk` (forecast ~250 authored lines)

## Objective
Add `.docx` file transfer via drag-and-drop, allow closing all tabs (0-tab empty state), separate images from text (and files) in the sidebar, and ensure tab renaming works clearly across all tab types.

## Scope & Constraints
- No `.docx` document rendering required; store/sync file payload (DataURL) over existing 50MB WebSocket and provide download on receiving PCs.
- Preserve existing CodeMirror editing, image paste/drop/zoom, conflict resolution, and `clipboard.json` persistence (including empty `tabs: []`).
- Route: Delegated direct (`self` subagent) due to Writer trigger (4 non-trivial files: `server.js`, `public/index.html`, `public/app.js`, `public/style.css`).

## Checklist
- [x] **T1:** Update `server.js` to support `type: 'file'` (`.docx`), allow 0 tabs (`state.tabs = []`, `activeTabId = null`), and persist/load empty `tabs: []` cleanly.
  - Route: delegated (`self`)
- [x] **T2:** Update `public/index.html`, `public/app.js`, and `public/style.css` for `.docx` drag-and-drop + file transfer view, 0-tab empty state, sidebar grouping (Texto / Imágenes / Archivos), and accessible tab renaming.
  - Route: delegated (`self`)
- [x] **T3:** Verify `server.js` and WebSocket flows (0-tab init/delete, `tab_create` for `file`, `tab_rename`) and commit work unit on `feat/docx-empty-tabs-sidebar`.
  - Route: inline verification
  - Evidence: `node --check server.js && node --check public/app.js` passed; live HTTP/WS integration test passed (`DOC_CREATED: file 1234`, `DOC_RENAMED: renombrado.docx`, `DELETED_COUNT: 2`, `SYNC_TABS_REMAINING: 0`).

## Acceptance Criteria
1. Dropping a `.docx` file creates a synced `file` tab with download button on any connected PC.
2. All tabs can be closed (`tabs.length === 0`) without errors; reloading preserves 0 tabs and shows an empty state with quick actions.
3. Sidebar groups items into separate collapsible sections (Texto, Imágenes, Archivos).
4. Tabs of any type (`code`, `image`, `file`) can be renamed via button, double-click, or context menu and sync across clients.
