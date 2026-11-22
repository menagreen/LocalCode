# Feature: LAN Shared Real-Time Code Clipboard

## Objective
Implement a lightweight real-time code-oriented shared clipboard web application running in a Docker container on the local server `192.168.100.22:3000`, allowing instant synchronization between laptop and desktop with syntax highlighting and clipboard actions.

## Tasks
- [x] Task 1: Create local application structure (Node.js + ws server, CodeMirror web client, Docker setup)
- [x] Task 2: Validate local build and server execution
- [x] Task 3: Transfer project files to Debian server `192.168.100.22` via SSH/SFTP
- [x] Task 4: Build and run Docker container on the server, and verify end-to-end connectivity

## Feature 2: Multi-tab and Sidebar Support
- [x] Task 5: Upgrade backend data model & WebSocket protocol for multi-tab/file management in server.js
- [x] Task 6: Implement sidebar & horizontal tab bar UI with CodeMirror buffer switching in public/
- [x] Task 7: Validate locally and commit
- [x] Task 8: Transfer and redeploy to Debian server 192.168.100.22

## Feature 3: Clipboard Image Sharing (Snippets & Screenshots)
- [x] Task 9: Upgrade WebSocket and backend to support image tabs and large payloads (50MB)
- [x] Task 10: Implement image paste/drop handler, image viewer tab, and "Copiar Imagen" / "Descargar" actions
- [x] Task 11: Validate locally and commit
- [x] Task 12: Deploy and verify on server 192.168.100.22

## Feature 4: Document Synchronization & Discrepancy Resolution
- [x] Task 13: Add version tracking, sync protocol (request_sync / force_push / force_pull) to server.js
- [x] Task 14: Add UI Sync button, sync status indicator, auto-reconnect sync, and conflict resolution modal in public/
- [x] Task 15: Validate locally and commit
- [x] Task 16: Deploy to server 192.168.100.22 and verify

