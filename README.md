# LvSSH

<p align="center">
  <b>全功能跨平台 SSH 客户端</b>
  <br>
  <b>Full-featured Cross-platform SSH Client</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue" alt="Platform">
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License">
  <img src="https://github.com/livx/LvSSH/actions/workflows/build.yml/badge.svg" alt="Build">
</p>

---

[中文](#中文) | [English](#english)

---

## 中文

### 简介

LvSSH 是一款基于 Electron + React + xterm.js + ssh2 的现代化 SSH 客户端，支持多 Tab 终端、SFTP 文件管理、远程文件编辑、系统监控等功能。

### 功能特性

- 🖥 **多 Tab 终端** — 一个会话可开多个终端 Tab，共享 SSH 连接
- 📁 **SFTP 文件管理** — 内置文件浏览器，支持上传 / 下载 / 删除 / 重命名 / 移动 / 改权限
- ✏️ **远程文件编辑** — 右键编辑远程文件，Ctrl+S 保存自动上传
- 📊 **系统监控** — CPU / 内存 / 磁盘 / 网络带宽 / 进程 TOP10 实时仪表盘
- 🔗 **端口转发** — 本地转发 / 远程转发
- 🔑 **密钥管理** — 支持 Ed25519 / RSA 密钥生成
- 📋 **粘贴命令框** — 终端底部输入框，Enter 直接发送到 Shell
- 🎨 **自定义标题栏** — 无边框窗口，内置最小化 / 最大化 / 关闭按钮
- 🌍 **跨平台** — Windows / macOS / Linux

### 技术栈

| 层 | 技术 |
| --- | --- |
| 框架 | Electron 32 |
| 前端 | React 18 + TypeScript + Vite 6 |
| 终端 | xterm.js 5 |
| SSH | ssh2 (纯 JS，无需原生依赖) |
| 打包 | electron-builder |

### 快速开始

```bash
# 克隆项目
git clone https://github.com/livx/LvSSH.git
cd LvSSH

# 安装依赖
npm install

# 开发模式
npm run dev

# 生产构建
npm run dist
```

### 下载

前往 [Releases](https://github.com/livx/LvSSH/releases) 下载对应平台安装包。

---

## English

### Overview

LvSSH is a modern SSH client built with Electron + React + xterm.js + ssh2. It features multi-tab terminals, SFTP file management, remote file editing, system monitoring, and more.

### Features

- 🖥 **Multi-tab Terminal** — Multiple terminal tabs per session, sharing one SSH connection
- 📁 **SFTP File Manager** — Built-in file browser: upload / download / delete / rename / move / chmod
- ✏️ **Remote File Editor** — Right-click to edit remote files, Ctrl+S to save & auto-upload
- 📊 **System Monitor** — Real-time CPU / Memory / Disk / Network bandwidth / Top 10 processes dashboard
- 🔗 **Port Forwarding** — Local & remote forwarding
- 🔑 **Key Manager** — Ed25519 / RSA key pair generation
- 📋 **Command Input** — Bottom input panel, Enter sends commands to the shell
- 🎨 **Custom Title Bar** — Frameless window with built-in window controls
- 🌍 **Cross-platform** — Windows / macOS / Linux

### Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Electron 32 |
| Frontend | React 18 + TypeScript + Vite 6 |
| Terminal | xterm.js 5 |
| SSH | ssh2 (pure JS, zero native deps) |
| Packaging | electron-builder |

### Quick Start

```bash
# Clone
git clone https://github.com/livx/LvSSH.git
cd LvSSH

# Install
npm install

# Dev mode
npm run dev

# Production build
npm run dist
```

### Download

Get the latest builds from [Releases](https://github.com/livx/LvSSH/releases).

---

## License

[MIT](LICENSE)