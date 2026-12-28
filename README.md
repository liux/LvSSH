# LvSSH

<p align="center">
  <b>全功能跨平台 SSH 客户端</b>
  <br>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue" alt="Platform">
  <img src="https://img.shields.io/badge/License-MITNC--1.1-red.svg" alt="License">
  <img src="https://github.com/liux/LvSSH/actions/workflows/build.yml/badge.svg?branch=main&event=push" alt="Build">
</p>

> [English](README_EN.md)

---

## 简介

LvSSH 是一款基于 **Electron 32 + React 18 + xterm.js 5 + ssh2** 的现代化 SSH 客户端，提供多 Tab 终端、SFTP 文件管理、远程文件编辑、系统监控、端口转发、密钥管理等功能，支持中英文界面切换。

## 功能特性

### 核心功能

- 🖥 **多 Tab 终端** — 一个会话可开多个终端 Tab，共享一条 SSH 连接
- 📁 **SFTP 文件管理** — 内置文件浏览器，支持上传 / 下载 / 删除 / 重命名 / 移动 / 改权限
- ✏️ **远程文件编辑** — 右键编辑远程文件，行号显示，Ctrl+S 保存自动上传
- 📊 **系统监控** — CPU / 内存 / 磁盘 / 网络带宽 / 进程 TOP10 实时仪表盘
- 🔗 **端口转发** — 本地转发 / 远程转发
- 🔑 **密钥管理** — 支持 Ed25519 / RSA 4096 密钥对生成

### 会话管理

- 📋 **快捷命令** — 每个会话可配置快捷命令按钮（中文标签 + shell 命令），支持拖拽排序
  - 直接在终端上方显示可点击的命令按钮
  - 「直接执行」模式：点击立即发送到 Shell
  - 「编辑」模式：点击填入下方命令输入框，可修改后再执行
- ✏️ **会话编辑** — 已连接会话可以编辑配置而不需要断开重连
- 📁 **初始目录** — 配置登录后自动 `cd` 到的目录，文件浏览器默认打开该目录
- 📋 **复制会话** — 一键复制现有会话配置
- 🔍 **搜索过滤** — 按名称或主机地址快速过滤会话列表

### 文件管理

- 📂 **两种视图** — 侧边栏紧凑视图（仅图标+文件名）和主区域完整视图（权限/所有者/大小/日期）
- 📝 **文件编辑** — 可编辑文本文件双击或右键打开，支持语法高亮识别
- 🔐 **权限管理** — 右键修改文件/目录权限（八进制输入）
- 📦 **文件移动** — 右键移动到任意目录

### 用户体验

- 🎨 **自定义标题栏** — 无边框窗口，内置窗口控制按钮
- 🌍 **中英文切换** — 标题栏一键切换中文 / English 界面语言
- 📋 **命令输入框** — 终端底部多功能输入区，Enter 发送，Shift+Enter 换行
- 🖱 **右键菜单** — 文件、会话、空白区域的完整上下文菜单
- ⌨ **快捷键** — Ctrl+N 新建连接，Ctrl+W 关闭 Tab，Ctrl+Tab 切换 Tab

## 技术栈

| 层 | 技术 |
| --- | --- |
| 框架 | Electron 32 |
| 前端 | React 18 + TypeScript + Vite 6 |
| 终端 | xterm.js 5 + addon-fit + addon-web-links |
| SSH | ssh2（纯 JavaScript，无需原生依赖） |
| 打包 | electron-builder |
| CI/CD | GitHub Actions（Win/Mac/Linux 多平台构建） |

## 快速开始

```bash
# 克隆项目
git clone https://github.com/liux/LvSSH.git
cd LvSSH

# 安装依赖
npm install

# 开发模式（Vite + Electron）
npm run dev

# 生产构建
npm run dist
```

## 环境要求

- Node.js >= 18
- npm >= 9
- Windows / macOS / Linux

## 下载

前往 [Releases](https://github.com/liux/LvSSH/releases) 下载对应平台安装包：

| 平台 | 格式 |
| --- | --- |
| Windows | `.exe` (NSIS 安装包) |
| macOS | `.dmg` (x64 / arm64) |
| Linux | `.AppImage` / `.deb` |

## 项目结构

```
LvSSH/
├── src/
│   ├── main/          # Electron 主进程（SSH 连接、窗口管理）
│   └── renderer/      # React 前端
│       ├── App.tsx     # 主应用组件
│       ├── i18n.tsx    # 国际化模块
│       ├── App.css     # 全局样式
│       └── components/ # React 组件
│           ├── Terminal.tsx      # 终端组件
│           ├── ConnectDialog.tsx # 连接对话框
│           ├── SessionPanel.tsx  # 会话面板
│           ├── FileBrowser.tsx   # 文件浏览器
│           ├── FileEditor.tsx    # 文件编辑器
│           ├── SystemMonitor.tsx # 系统监控
│           ├── PortForward.tsx   # 端口转发
│           └── KeyManager.tsx    # 密钥管理
├── package.json
├── vite.config.ts
└── electron-builder.yml
```

## License

[MIT + No Capture License (MITNC-1.1)](LICENSE)