import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const mins = date.getMinutes();
  const secs = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((mins & 0x3f) << 5) | (secs & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

export interface ZipEntryInput {
  name: string;
  data: Buffer | string;
  mtime?: Date;
}

export function buildZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanName = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanName, 'utf8');
    const rawBuf = typeof entry.data === 'string' ? Buffer.from(entry.data, 'utf8') : entry.data;
    const compressedBuf = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);
    const { dosTime, dosDate } = toDosTimeDate(entry.mtime || new Date());

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressedBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressedBuf);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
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
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  'dist-server',
  'dist-electron',
  'data',
  '.git',
  '.playwright-cli',
  '.aistudio',
]);

const RUN_GUIDE_TXT = `DNT KARATE DATASPORT - CHAY TRUC TIEP NHU UNG DUNG MAY TINH (KHONG QUA WEB)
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

const WIN_DESKTOP_BAT = `@echo off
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

const WIN_BUILD_EXE_BAT = `@echo off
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

const UNIX_DESKTOP_SH = `#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if [ ! -d "node_modules/electron" ]; then
  echo "Installing Desktop App dependencies (first run)..."
  npm install
fi
echo "Launching DNT Karate Datasport Desktop App..."
npm run desktop
`;

export function collectProjectZipEntries(rootDir: string): ZipEntryInput[] {
  const entries: ZipEntryInput[] = [];
  const rootPrefix = 'dnt-karate-datasport';

  function walk(relDir: string): void {
    const absDir = relDir ? path.join(rootDir, relDir) : rootDir;
    const dirents = fs.readdirSync(absDir, { withFileTypes: true });
    for (const d of dirents) {
      const relPath = relDir ? `${relDir}/${d.name}` : d.name;
      if (d.isDirectory()) {
        if (EXCLUDED_DIRS.has(d.name)) continue;
        if (relPath === 'public/assets/aistudio' || relPath.startsWith('public/assets/aistudio/')) {
          continue;
        }
        walk(relPath);
      } else if (d.isFile()) {
        if (d.name.endsWith('.log') || d.name === '.DS_Store') continue;
        const absFile = path.join(rootDir, relPath);
        const stat = fs.statSync(absFile);
        entries.push({
          name: `${rootPrefix}/${relPath}`,
          data: fs.readFileSync(absFile),
          mtime: stat.mtime,
        });
      }
    }
  }

  walk('');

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

export function createProjectSourceZip(rootDir: string): Buffer {
  const entries = collectProjectZipEntries(rootDir);
  return buildZipBuffer(entries);
}
