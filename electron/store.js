const fs = require('fs');
const path = require('path');
const { app } = require('electron');

class Store {
  constructor() {
    this.filePath = path.join(app.getPath('userData'), 'sessions.json');
    this._ensureFile();
  }

  _ensureFile() {
    if (!fs.existsSync(this.filePath)) {
      fs.writeFileSync(this.filePath, '[]', 'utf-8');
    }
  }

  _read() {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  _write(sessions) {
    fs.writeFileSync(this.filePath, JSON.stringify(sessions, null, 2), 'utf-8');
  }

  getSessions() {
    return this._read();
  }

  saveSession(session) {
    const sessions = this._read();
    const idx = sessions.findIndex(s => s.id === session.id);
    if (idx >= 0) {
      sessions[idx] = { ...sessions[idx], ...session };
    } else {
      sessions.push(session);
    }
    this._write(sessions);
  }

  deleteSession(id) {
    const sessions = this._read().filter(s => s.id !== id);
    this._write(sessions);
  }
}

module.exports = { Store };