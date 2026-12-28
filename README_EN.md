# LvSSH

<p align="center">
  <b>Full-featured Cross-platform SSH Client</b>
  <br>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue" alt="Platform">
  <img src="https://img.shields.io/badge/License-MITNC--1.1-red.svg" alt="License">
  <img src="https://github.com/liux/LvSSH/actions/workflows/build.yml/badge.svg?branch=main&event=push" alt="Build">
</p>

> [中文](README.md)

---

## Overview

LvSSH is a modern SSH client built with **Electron 32 + React 18 + xterm.js 5 + ssh2**. It features multi-tab terminals, SFTP file management, remote file editing, system monitoring, port forwarding, key management, and bilingual UI (Chinese / English).

## Features

### Core

- 🖥 **Multi-tab Terminal** — Multiple terminal tabs per session, sharing one SSH connection
- 📁 **SFTP File Manager** — Built-in file browser: upload / download / delete / rename / move / chmod
- ✏️ **Remote File Editor** — Right-click to edit remote files with line numbers, Ctrl+S to save & auto-upload
- 📊 **System Monitor** — Real-time CPU / Memory / Disk / Network bandwidth / Top 10 processes dashboard
- 🔗 **Port Forwarding** — Local & remote forwarding
- 🔑 **Key Manager** — Ed25519 / RSA 4096 key pair generation

### Session Management

- 📋 **Quick Commands** — Per-session configurable command buttons (label + shell command) with drag-reorder
  - Displayed as clickable buttons above the terminal input
  - "Direct Exec" mode: click sends command immediately to shell
  - "Edit" mode: click fills command into the input box for editing before execution
- ✏️ **Session Edit** — Edit connected session config without disconnecting
- 📁 **Initial Directory** — Auto `cd` on login; file browser opens at configured path
- 📋 **Duplicate Session** — One-click clone of session configuration
- 🔍 **Search Filter** — Quick filter sessions by name or host

### File Management

- 📂 **Dual View** — Sidebar compact view (icon + name only) and main area full view (perms/owner/size/date)
- 📝 **File Editor** — Double-click or right-click editable text files, syntax highlighting
- 🔐 **Permission Control** — Right-click to chmod files/directories (octal input)
- 📦 **File Move** — Right-click to move files to any directory

### UX

- 🎨 **Custom Title Bar** — Frameless window with built-in window controls
- 🌍 **Bilingual UI** — Toggle between Chinese / English from the title bar
- 📋 **Command Input** — Multi-line input panel at the bottom, Enter to send, Shift+Enter for newline
- 🖱 **Context Menus** — Full right-click menus for files, sessions, and empty areas
- ⌨ **Keyboard Shortcuts** — Ctrl+N new connection, Ctrl+W close tab, Ctrl+Tab switch tab

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Electron 32 |
| Frontend | React 18 + TypeScript + Vite 6 |
| Terminal | xterm.js 5 + addon-fit + addon-web-links |
| SSH | ssh2 (pure JavaScript, zero native deps) |
| Packaging | electron-builder |
| CI/CD | GitHub Actions (Win/Mac/Linux multi-platform) |

## Quick Start

```bash
# Clone
git clone https://github.com/liux/LvSSH.git
cd LvSSH

# Install
npm install

# Dev mode (Vite + Electron)
npm run dev

# Production build
npm run dist
```

## Requirements

- Node.js >= 18
- npm >= 9
- Windows / macOS / Linux

## Download

Get the latest builds from [Releases](https://github.com/liux/LvSSH/releases):

| Platform | Format |
| --- | --- |
| Windows | `.exe` (NSIS installer) |
| macOS | `.dmg` (x64 / arm64) |
| Linux | `.AppImage` / `.deb` |

## Project Structure

```
LvSSH/
├── src/
│   ├── main/          # Electron main process (SSH, window management)
│   └── renderer/      # React frontend
│       ├── App.tsx     # Main app component
│       ├── i18n.tsx    # Internationalization module
│       ├── App.css     # Global styles
│       └── components/ # React components
│           ├── Terminal.tsx      # Terminal
│           ├── ConnectDialog.tsx # Connection dialog
│           ├── SessionPanel.tsx  # Session panel
│           ├── FileBrowser.tsx   # File browser
│           ├── FileEditor.tsx    # File editor
│           ├── SystemMonitor.tsx # System monitor
│           ├── PortForward.tsx   # Port forwarding
│           └── KeyManager.tsx    # Key manager
├── package.json
├── vite.config.ts
└── electron-builder.yml
```

## License

[MIT + No Capture License (MITNC-1.1)](LICENSE)