// server.ts
import express from "express";
import http from "node:http";
import fs2 from "node:fs";
import path2 from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { Server as SocketIOServer } from "socket.io";

// src/utils/tournamentLogic.ts
var DEFAULT_SCHEDULE_CONFIG = {
  defaultMinutesPerMatch: 5,
  numDays: 2,
  morningStart: "07:30",
  refereeBreakStart: "09:30",
  refereeBreakMinutes: 15,
  lunchStart: "11:30",
  afternoonStart: "13:30",
  dayEnd: "17:30"
};
function normalizeScheduleConfig(raw) {
  const num = (v, fallback, min, max) => {
    const parsed = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed)));
  };
  const timeStr = (v, fallback) => typeof v === "string" && /^\d{1,2}:\d{2}$/.test(v.trim()) ? v.trim().padStart(5, "0") : fallback;
  return {
    defaultMinutesPerMatch: num(
      raw?.defaultMinutesPerMatch,
      DEFAULT_SCHEDULE_CONFIG.defaultMinutesPerMatch,
      1,
      60
    ),
    numDays: num(raw?.numDays, DEFAULT_SCHEDULE_CONFIG.numDays, 1, 30),
    morningStart: timeStr(raw?.morningStart, DEFAULT_SCHEDULE_CONFIG.morningStart),
    refereeBreakStart: timeStr(raw?.refereeBreakStart, DEFAULT_SCHEDULE_CONFIG.refereeBreakStart),
    refereeBreakMinutes: num(
      raw?.refereeBreakMinutes,
      DEFAULT_SCHEDULE_CONFIG.refereeBreakMinutes,
      0,
      120
    ),
    lunchStart: timeStr(raw?.lunchStart, DEFAULT_SCHEDULE_CONFIG.lunchStart),
    afternoonStart: timeStr(raw?.afternoonStart, DEFAULT_SCHEDULE_CONFIG.afternoonStart),
    dayEnd: timeStr(raw?.dayEnd, DEFAULT_SCHEDULE_CONFIG.dayEnd)
  };
}
function createDefaultAppData(title = "GI\u1EA2I KARATE M\u1EDE R\u1ED8NG") {
  return {
    tournamentTitle: title,
    logoUrl: "",
    contents: [],
    athletes: [],
    teams: [],
    matches: [],
    results: [],
    scheduleConfig: { ...DEFAULT_SCHEDULE_CONFIG },
    shareMode: "full",
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    version: 1
  };
}
function normalizeAppData(raw) {
  const base = createDefaultAppData();
  if (!raw || typeof raw !== "object") {
    return base;
  }
  const obj = raw;
  return {
    tournamentTitle: typeof obj.tournamentTitle === "string" && obj.tournamentTitle.trim() ? obj.tournamentTitle : base.tournamentTitle,
    logoUrl: typeof obj.logoUrl === "string" ? obj.logoUrl : "",
    contents: Array.isArray(obj.contents) ? obj.contents : [],
    athletes: Array.isArray(obj.athletes) ? obj.athletes : [],
    teams: Array.isArray(obj.teams) ? obj.teams : [],
    matches: Array.isArray(obj.matches) ? obj.matches : [],
    results: Array.isArray(obj.results) ? obj.results : [],
    scheduleConfig: normalizeScheduleConfig(obj.scheduleConfig),
    shareMode: obj.shareMode === "secretary_only" ? "secretary_only" : "full",
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : base.updatedAt,
    version: typeof obj.version === "number" ? obj.version : 1
  };
}
function hasMeaningfulData(data) {
  return data.contents.length > 0 || data.athletes.length > 0 || data.teams.length > 0 || data.matches.length > 0 || data.results.length > 0 || Boolean(data.logoUrl);
}
function summarizeAppData(data) {
  return {
    tournamentTitle: data.tournamentTitle,
    contentsCount: data.contents.length,
    athletesCount: data.athletes.length,
    teamsCount: data.teams.length,
    matchesCount: data.matches.length,
    resultsCount: data.results.length
  };
}
function computeDataHash(data) {
  const payload = JSON.stringify({
    tournamentTitle: data.tournamentTitle,
    logoUrl: data.logoUrl,
    contents: data.contents,
    athletes: data.athletes,
    teams: data.teams,
    matches: data.matches,
    results: data.results
  });
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0") + "_" + payload.length;
}
function hasMatchScoringProgress(m) {
  if (!m) return false;
  return Boolean(
    m.winner || m.scoreAka > 0 || m.scoreAo > 0 || m.teamScoreAka > 0 || m.teamScoreAo > 0 || m.senshuAka || m.senshuAo || m.penaltiesAka && m.penaltiesAka.length > 0 || m.penaltiesAo && m.penaltiesAo.length > 0 || m.kataAkaName || m.kataAoName
  );
}
function mergeSecretaryScoresToServer(serverRaw, secretaryRaw) {
  const localNorm = normalizeAppData(secretaryRaw);
  if (!serverRaw || !hasMeaningfulData(serverRaw)) {
    return {
      ...structuredClone(localNorm),
      shareMode: "full",
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  const serverNorm = normalizeAppData(serverRaw);
  const localBracketMap = /* @__PURE__ */ new Map();
  for (const b of localNorm.matches) {
    localBracketMap.set(b.content, b);
  }
  const mergedMatches = serverNorm.matches.map((srvBracket) => {
    const locBracket = localBracketMap.get(srvBracket.content);
    if (!locBracket) return srvBracket;
    localBracketMap.delete(srvBracket.content);
    const locMatchMap = /* @__PURE__ */ new Map();
    for (const round of locBracket.rounds || []) {
      for (const m of round) {
        locMatchMap.set(m.id, m);
      }
    }
    const mergedRounds = (srvBracket.rounds || []).map(
      (round) => round.map((srvMatch) => {
        const locMatch = locMatchMap.get(srvMatch.id);
        if (!locMatch) return srvMatch;
        if (locMatch.winner && !srvMatch.winner) return locMatch;
        if (!srvMatch.winner && hasMatchScoringProgress(locMatch)) return locMatch;
        if (locMatch.winner && srvMatch.winner) return locMatch;
        return srvMatch;
      })
    );
    return {
      ...srvBracket,
      rounds: mergedRounds
    };
  });
  for (const extraBracket of localBracketMap.values()) {
    mergedMatches.push(extraBracket);
  }
  const resultMap = /* @__PURE__ */ new Map();
  for (const r of serverNorm.results) {
    resultMap.set(r.contentName, r);
  }
  for (const r of localNorm.results) {
    resultMap.set(r.contentName, r);
  }
  return {
    ...serverNorm,
    shareMode: "full",
    matches: mergedMatches,
    results: Array.from(resultMap.values()),
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    version: Math.max(serverNorm.version || 1, localNorm.version || 1) + 1
  };
}

// serverZip.ts
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
var CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 3988292384 ^ c >>> 1 : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();
function crc32(buf) {
  let crc = 4294967295;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 255] ^ crc >>> 8;
  }
  return (crc ^ 4294967295) >>> 0;
}
function toDosTimeDate(date) {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const mins = date.getMinutes();
  const secs = Math.floor(date.getSeconds() / 2);
  const dosTime = (hours & 31) << 11 | (mins & 63) << 5 | secs & 31;
  const dosDate = (year - 1980 & 127) << 9 | (month & 15) << 5 | day & 31;
  return { dosTime, dosDate };
}
function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const cleanName = entry.name.replace(/\\/g, "/").replace(/^\/+/, "");
    const nameBuf = Buffer.from(cleanName, "utf8");
    const rawBuf = typeof entry.data === "string" ? Buffer.from(entry.data, "utf8") : entry.data;
    const compressedBuf = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);
    const { dosTime, dosDate } = toDosTimeDate(entry.mtime || /* @__PURE__ */ new Date());
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(67324752, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(2048, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressedBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, nameBuf, compressedBuf);
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(33639248, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(2048, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressedBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressedBuf.length;
  }
  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(101010256, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, ...centralParts, eocd]);
}
var EXCLUDED_DIRS = /* @__PURE__ */ new Set([
  "node_modules",
  "dist",
  "dist-server",
  "dist-electron",
  "data",
  ".git",
  ".playwright-cli",
  ".aistudio"
]);
var RUN_GUIDE_TXT = `DNT KARATE DATASPORT - CHAY TRUC TIEP NHU UNG DUNG MAY TINH (KHONG QUA WEB)
==========================================================================

Yeu cau: Cai dat Node.js phien ban 18 tro len (https://nodejs.org)

CACH 1: CHAY TRUC TIEP NHU MOT APP TREN MAY TINH (WINDOWS)
  - Nhan dup chuot vao file CHAY_APP_DESKTOP.bat (hoac CHAY_PHAN_MEM.bat)
  - Lan dau may se tu dong tai thu vien & dong goi giao dien.
  - Phan mem se mo cua so ung dung doc lap (KHONG mo trinh duyet web Chrome/Edge).
  - Du lieu giai dau duoc tu dong sao luu an toan trong thu muc du lieu cua app tren may tinh.

CACH 2: TAO FILE CAI DAT / FILE CHAY .EXE DOC LAP (WINDOWS)
  - Nhan dup chuot vao file DONG_GOI_APP_EXE.bat
  - Sau khi hoan tat, mo thu muc dist-electron\\ de lay file:
    + DNT Karate Datasport Setup ....exe (bo cai dat len Desktop)
    + DNT Karate Datasport ....exe (ban Portable chay ngay khong can Node.js)

CACH 3: MACOS / LINUX (CHAY APP DESKTOP)
  1. Mo Terminal tai thu muc nay
  2. Chay: chmod +x CHAY_APP_DESKTOP.sh && ./CHAY_APP_DESKTOP.sh

DONG BO MANG LAN (MAY BTC & MAY THU KY):
  - Dam bao cac may cung ket noi chung mang Wi-Fi / LAN
  - Tren App cua may BTC xem muc "Dia chi IP May Chu" (vi du 192.168.1.15)
  - Tren App cua may Thu Ky mo muc "Dong Bo May Chu" va nhap IP do de dong bo hai chieu.
`;
var WIN_DESKTOP_BAT = `@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   DNT KARATE DATASPORT - KHOI DONG APP DESKTOP (KHONG QUA WEB)
echo ============================================================
where node >nul 2>nul
if errorlevel 1 (
  echo [LOI] May tinh chua cai Node.js 18+. Vui long tai tai https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules\\electron (
  echo Dang cai dat thu vien Desktop App lan dau ^(co the mat 1-2 phut^)...
  call npm install
  if errorlevel 1 (
    echo [LOI] Cai dat thu vien that bai. Hay kiem tra ket noi mang.
    pause
    exit /b 1
  )
)
echo Dang khoi dong cua so phan mem DNT Karate Datasport...
call npm run desktop
if errorlevel 1 (
  echo [LOI] Khong the mo Desktop App.
  pause
)
`;
var WIN_BUILD_EXE_BAT = `@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   DNT KARATE DATASPORT - DONG GOI THANH FILE .EXE DOC LAP
echo ============================================================
where node >nul 2>nul
if errorlevel 1 (
  echo [LOI] May tinh chua cai Node.js 18+. Vui long tai tai https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules\\electron-builder (
  echo Dang cai dat thu vien dong goi .exe lan dau...
  call npm install
)
echo Dang tao file cai dat & file chay .exe trong thu muc dist-electron...
call npm run dist:win
if errorlevel 1 (
  echo [LOI] Dong goi that bai.
  pause
  exit /b 1
)
echo ============================================================
echo   HOAN TAT! Kiem tra thu muc dist-electron\\ de lay file .exe
echo ============================================================
explorer dist-electron
pause
`;
var UNIX_DESKTOP_SH = `#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if [ ! -d "node_modules/electron" ]; then
  echo "Installing Desktop App dependencies (first run)..."
  npm install
fi
echo "Launching DNT Karate Datasport Desktop App..."
npm run desktop
`;
function collectProjectZipEntries(rootDir) {
  const entries = [];
  const rootPrefix = "dnt-karate-datasport";
  function walk(relDir) {
    const absDir = relDir ? path.join(rootDir, relDir) : rootDir;
    const dirents = fs.readdirSync(absDir, { withFileTypes: true });
    for (const d of dirents) {
      const relPath = relDir ? `${relDir}/${d.name}` : d.name;
      if (d.isDirectory()) {
        if (EXCLUDED_DIRS.has(d.name)) continue;
        if (relPath === "public/assets/aistudio" || relPath.startsWith("public/assets/aistudio/")) {
          continue;
        }
        walk(relPath);
      } else if (d.isFile()) {
        if (d.name.endsWith(".log") || d.name === ".DS_Store") continue;
        const absFile = path.join(rootDir, relPath);
        const stat = fs.statSync(absFile);
        entries.push({
          name: `${rootPrefix}/${relPath}`,
          data: fs.readFileSync(absFile),
          mtime: stat.mtime
        });
      }
    }
  }
  walk("");
  entries.push(
    { name: `${rootPrefix}/HUONG_DAN_CHAY.txt`, data: RUN_GUIDE_TXT },
    { name: `${rootPrefix}/CHAY_APP_DESKTOP.bat`, data: WIN_DESKTOP_BAT },
    { name: `${rootPrefix}/CHAY_PHAN_MEM.bat`, data: WIN_DESKTOP_BAT },
    { name: `${rootPrefix}/DONG_GOI_APP_EXE.bat`, data: WIN_BUILD_EXE_BAT },
    { name: `${rootPrefix}/CHAY_APP_DESKTOP.sh`, data: UNIX_DESKTOP_SH },
    { name: `${rootPrefix}/CHAY_PHAN_MEM.sh`, data: UNIX_DESKTOP_SH }
  );
  return entries;
}
function createProjectSourceZip(rootDir) {
  const entries = collectProjectZipEntries(rootDir);
  return buildZipBuffer(entries);
}

// server.ts
var MAX_SERVER_SNAPSHOTS = 40;
var AUTO_SNAPSHOT_MIN_INTERVAL_MS = 12e3;
function resolveLocalLanIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    const ifaceList = interfaces[name];
    if (!ifaceList) continue;
    for (const iface of ifaceList) {
      if (iface.family === "IPv4" && !iface.internal) {
        return iface.address;
      }
    }
  }
  return "127.0.0.1";
}
function listenWithFallback(server, preferredPort, allowFallback) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      if (allowFallback && err.code === "EADDRINUSE" && preferredPort !== 0) {
        server.removeListener("error", onError);
        server.listen(0, "0.0.0.0", () => {
          const addr = server.address();
          resolve(typeof addr === "object" && addr ? addr.port : preferredPort);
        });
        return;
      }
      reject(err);
    };
    server.once("error", onError);
    server.listen(preferredPort, "0.0.0.0", () => {
      server.removeListener("error", onError);
      const addr = server.address();
      resolve(typeof addr === "object" && addr ? addr.port : preferredPort);
    });
  });
}
async function startServer(options = {}) {
  const preferredPort = Number(options.port ?? process.env.PORT ?? 3e3);
  const allowPortFallback = Boolean(options.allowPortFallback);
  const appRoot = options.appRoot || process.env.DNT_APP_ROOT || process.cwd();
  const dataDir = options.dataDir || process.env.DNT_DATA_DIR || path2.resolve(appRoot, "data");
  const backupsDir = path2.join(dataDir, "backups");
  const liveFile = path2.join(dataDir, "tournament-live.json");
  const distDir = options.distDir || process.env.DNT_DIST_DIR || path2.resolve(appRoot, "dist");
  const useProductionStatic = Boolean(options.forceProductionStatic) || process.env.NODE_ENV === "production";
  function ensureDataDirs() {
    if (!fs2.existsSync(dataDir)) fs2.mkdirSync(dataDir, { recursive: true });
    if (!fs2.existsSync(backupsDir)) fs2.mkdirSync(backupsDir, { recursive: true });
  }
  function atomicWriteJson(filePath, payload) {
    ensureDataDirs();
    const tmpPath = `${filePath}.tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    fs2.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), "utf8");
    fs2.renameSync(tmpPath, filePath);
  }
  let liveData = createDefaultAppData();
  let lastSavedAt = null;
  let lastSnapshotHash = "";
  let lastSnapshotTime = 0;
  function loadInitialLiveData() {
    ensureDataDirs();
    try {
      if (fs2.existsSync(liveFile)) {
        const raw = fs2.readFileSync(liveFile, "utf8");
        const parsed = JSON.parse(raw);
        liveData = normalizeAppData(parsed);
        lastSavedAt = liveData.updatedAt || (/* @__PURE__ */ new Date()).toISOString();
        lastSnapshotHash = computeDataHash(liveData);
      }
    } catch (err) {
      console.error("Failed to load tournament-live.json:", err);
    }
  }
  function listSnapshotFiles() {
    ensureDataDirs();
    const files = fs2.readdirSync(backupsDir).filter((f) => f.endsWith(".json")).sort().reverse();
    const list = [];
    for (const file of files) {
      try {
        const raw = fs2.readFileSync(path2.join(backupsDir, file), "utf8");
        const parsed = JSON.parse(raw);
        list.push({
          id: parsed.id || file.replace(/\.json$/, ""),
          createdAt: parsed.createdAt,
          reason: parsed.reason || "Sao l\u01B0u t\u1EF1 \u0111\u1ED9ng",
          hash: parsed.hash || "",
          summary: parsed.summary || summarizeAppData(normalizeAppData(parsed.data)),
          source: "server"
        });
      } catch {
      }
    }
    return list;
  }
  function pruneServerSnapshots() {
    ensureDataDirs();
    const files = fs2.readdirSync(backupsDir).filter((f) => f.endsWith(".json")).sort().reverse();
    if (files.length <= MAX_SERVER_SNAPSHOTS) return;
    for (const oldFile of files.slice(MAX_SERVER_SNAPSHOTS)) {
      try {
        fs2.unlinkSync(path2.join(backupsDir, oldFile));
      } catch {
      }
    }
  }
  function persistLiveData(incoming, reason = "Sao l\u01B0u t\u1EF1 \u0111\u1ED9ng", forceSnapshot = false, allowSnapshot = true) {
    const normalized = normalizeAppData(incoming);
    normalized.shareMode = "full";
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    normalized.updatedAt = nowIso;
    normalized.version = (normalized.version || 1) + 1;
    liveData = normalized;
    lastSavedAt = nowIso;
    atomicWriteJson(liveFile, liveData);
    const nextHash = computeDataHash(liveData);
    const nowMs = Date.now();
    const isDifferentContent = nextHash !== lastSnapshotHash;
    const shouldCreateSnapshot = allowSnapshot && (forceSnapshot && isDifferentContent || reason.startsWith("Sao l\u01B0u th\u1EE7 c\xF4ng") || reason.startsWith("An to\xE0n") || reason.startsWith("Kh\xF4i ph\u1EE5c") || isDifferentContent && (nowMs - lastSnapshotTime >= AUTO_SNAPSHOT_MIN_INTERVAL_MS || lastSnapshotTime === 0));
    let snapshotCreated = false;
    if (shouldCreateSnapshot) {
      const snapId = `srv_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
      const snapshot = {
        id: snapId,
        createdAt: nowIso,
        reason,
        hash: nextHash,
        summary: summarizeAppData(liveData),
        data: liveData,
        source: "server"
      };
      const fileName = `${nowMs}_${snapId}.json`;
      atomicWriteJson(path2.join(backupsDir, fileName), snapshot);
      lastSnapshotHash = nextHash;
      lastSnapshotTime = nowMs;
      snapshotCreated = true;
      pruneServerSnapshots();
    }
    return { data: liveData, savedAt: nowIso, snapshotCreated };
  }
  loadInitialLiveData();
  const app = express();
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: { origin: "*" },
    maxHttpBufferSize: 15 * 1024 * 1024
  });
  app.use("/api", (req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: "15mb" }));
  app.use(express.text({ limit: "15mb", type: "text/plain" }));
  let boundPort = preferredPort;
  const localLanIp = resolveLocalLanIp();
  app.get("/api/get-ip", (_req, res) => {
    res.json({ ip: localLanIp, port: boundPort });
  });
  app.get("/api/server-info", (_req, res) => {
    res.json({
      ip: localLanIp,
      port: boundPort,
      url: `http://${localLanIp}:${boundPort}`,
      dataDir
    });
  });
  app.get("/api/download-source", (_req, res) => {
    try {
      if (!fs2.existsSync(path2.join(appRoot, "src"))) {
        res.status(404).json({
          ok: false,
          error: "Phi\xEAn b\u1EA3n \u0111\xF3ng g\xF3i ch\u1EC9 ch\u1EE9a t\u1EC7p ch\u1EA1y tr\u1EF1c ti\u1EBFp, kh\xF4ng k\xE8m m\xE3 ngu\u1ED3n."
        });
        return;
      }
      const zipBuffer = createProjectSourceZip(appRoot);
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="DNT_Karate_Datasport_Desktop_App.zip"'
      );
      res.setHeader("Content-Length", String(zipBuffer.length));
      res.send(zipBuffer);
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });
  app.get("/api/backup/latest", (_req, res) => {
    const snapshots = listSnapshotFiles();
    res.json({
      data: liveData,
      lastSavedAt,
      snapshotCount: snapshots.length
    });
  });
  app.post("/api/backup/save", (req, res) => {
    try {
      let body = req.body;
      if (typeof body === "string") {
        body = JSON.parse(body);
      }
      const payload = body && typeof body === "object" && "data" in body ? body.data : body;
      const reason = body && typeof body === "object" && typeof body.reason === "string" ? body.reason : "Sao l\u01B0u t\u1EF1 \u0111\u1ED9ng";
      const forceSnapshot = body && typeof body === "object" && Boolean(body.forceSnapshot);
      const isSecretarySync = body && typeof body === "object" && Boolean(body.secretarySync) || payload && typeof payload === "object" && payload.shareMode === "secretary_only";
      const payloadToSave = isSecretarySync ? mergeSecretaryScoresToServer(liveData, normalizeAppData(payload)) : payload;
      const result = persistLiveData(payloadToSave, reason, forceSnapshot, true);
      if (isSecretarySync) {
        io.emit("sync_data", result.data);
      }
      io.emit("backup_saved", {
        savedAt: result.savedAt,
        snapshotCreated: result.snapshotCreated
      });
      res.json({
        ok: true,
        data: isSecretarySync ? result.data : void 0,
        savedAt: result.savedAt,
        snapshotCreated: result.snapshotCreated
      });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });
  app.get("/api/backup/snapshots", (_req, res) => {
    res.json({ snapshots: listSnapshotFiles() });
  });
  app.get("/api/backup/snapshots/:id", (req, res) => {
    ensureDataDirs();
    const targetId = req.params.id;
    const files = fs2.readdirSync(backupsDir).filter((f) => f.endsWith(".json"));
    const matchFile = files.find((f) => f.includes(targetId));
    if (!matchFile) {
      res.status(404).json({ ok: false, error: "Snapshot not found" });
      return;
    }
    try {
      const parsed = JSON.parse(fs2.readFileSync(path2.join(backupsDir, matchFile), "utf8"));
      res.json({ ok: true, snapshot: parsed });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });
  app.post("/api/backup/restore/:id", (req, res) => {
    ensureDataDirs();
    const targetId = req.params.id;
    const files = fs2.readdirSync(backupsDir).filter((f) => f.endsWith(".json"));
    const matchFile = files.find((f) => f.includes(targetId));
    if (!matchFile) {
      res.status(404).json({ ok: false, error: "Snapshot not found" });
      return;
    }
    try {
      const parsed = JSON.parse(
        fs2.readFileSync(path2.join(backupsDir, matchFile), "utf8")
      );
      persistLiveData(liveData, "Tr\u01B0\u1EDBc khi kh\xF4i ph\u1EE5c b\u1EA3n sao l\u01B0u", true, true);
      const restored = persistLiveData(
        parsed.data,
        `Kh\xF4i ph\u1EE5c t\u1EEB m\u1ED1c ${new Date(parsed.createdAt).toLocaleString("vi-VN")}`,
        true,
        true
      );
      io.emit("sync_data", restored.data);
      res.json({ ok: true, data: restored.data, savedAt: restored.savedAt });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });
  io.on("connection", (socket) => {
    socket.on("request_sync", () => {
      socket.emit("sync_data", liveData);
    });
    socket.on("update_data", (payload) => {
      try {
        const incomingObj = payload && typeof payload === "object" ? payload : null;
        const payloadToSave = incomingObj?.shareMode === "secretary_only" ? mergeSecretaryScoresToServer(liveData, incomingObj) : payload;
        const result = persistLiveData(payloadToSave, "\u0110\u1ED3ng b\u1ED9 realtime", false, false);
        socket.broadcast.emit("sync_data", result.data);
        io.emit("backup_saved", {
          savedAt: result.savedAt,
          snapshotCreated: result.snapshotCreated
        });
      } catch (err) {
        console.error("Socket update_data error:", err);
      }
    });
    socket.on(
      "secretary_push_scores",
      (payload, ack) => {
        try {
          const incoming = normalizeAppData(payload);
          const merged = mergeSecretaryScoresToServer(liveData, incoming);
          const result = persistLiveData(merged, "\u0110\u1ED3ng b\u1ED9 \u0111i\u1EC3m t\u1EEB Th\u01B0 K\xFD", true, true);
          io.emit("sync_data", result.data);
          io.emit("backup_saved", {
            savedAt: result.savedAt,
            snapshotCreated: result.snapshotCreated
          });
          if (typeof ack === "function") {
            ack({ ok: true, savedAt: result.savedAt });
          }
        } catch (err) {
          console.error("Socket secretary_push_scores error:", err);
          if (typeof ack === "function") {
            ack({ ok: false });
          }
        }
      }
    );
  });
  if (!useProductionStatic) {
    const viteModule = await import("vite");
    const vite = await viteModule.createServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path2.join(distDir, "index.html"));
    });
  }
  boundPort = await listenWithFallback(server, preferredPort, allowPortFallback);
  console.log(`DNT Karate Datasport server running on http://0.0.0.0:${boundPort}`);
  return {
    app,
    server,
    io,
    port: boundPort,
    ip: localLanIp,
    dataDir
  };
}
var isExecutedDirectly = !process.env.DNT_EMBEDDED_SERVER && typeof process !== "undefined" && Array.isArray(process.argv) && Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path2.resolve(process.argv[1])).href;
if (isExecutedDirectly) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
export {
  startServer
};
