import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { Server as SocketIOServer } from 'socket.io';
import type { AppData, BackupSnapshot } from './src/types/tournament.ts';
import {
  computeDataHash,
  createDefaultAppData,
  mergeSecretaryScoresToServer,
  normalizeAppData,
  summarizeAppData,
} from './src/utils/tournamentLogic.ts';
import { createProjectSourceZip } from './serverZip.ts';

export interface StartServerOptions {
  port?: number;
  allowPortFallback?: boolean;
  dataDir?: string;
  distDir?: string;
  appRoot?: string;
  forceProductionStatic?: boolean;
}

export interface StartedServerHandle {
  app: express.Express;
  server: http.Server;
  io: SocketIOServer;
  port: number;
  ip: string;
  dataDir: string;
}

const MAX_SERVER_SNAPSHOTS = 40;
const AUTO_SNAPSHOT_MIN_INTERVAL_MS = 12000;

function resolveLocalLanIp(): string {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    const ifaceList = interfaces[name];
    if (!ifaceList) continue;
    for (const iface of ifaceList) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

function listenWithFallback(
  server: http.Server,
  preferredPort: number,
  allowFallback: boolean
): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      if (allowFallback && err.code === 'EADDRINUSE' && preferredPort !== 0) {
        server.removeListener('error', onError);
        server.listen(0, '0.0.0.0', () => {
          const addr = server.address();
          resolve(typeof addr === 'object' && addr ? addr.port : preferredPort);
        });
        return;
      }
      reject(err);
    };

    server.once('error', onError);
    server.listen(preferredPort, '0.0.0.0', () => {
      server.removeListener('error', onError);
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : preferredPort);
    });
  });
}

export async function startServer(
  options: StartServerOptions = {}
): Promise<StartedServerHandle> {
  const preferredPort = Number(options.port ?? process.env.PORT ?? 3000);
  const allowPortFallback = Boolean(options.allowPortFallback);
  const appRoot = options.appRoot || process.env.DNT_APP_ROOT || process.cwd();
  const dataDir =
    options.dataDir || process.env.DNT_DATA_DIR || path.resolve(appRoot, 'data');
  const backupsDir = path.join(dataDir, 'backups');
  const liveFile = path.join(dataDir, 'tournament-live.json');
  const distDir =
    options.distDir || process.env.DNT_DIST_DIR || path.resolve(appRoot, 'dist');
  const useProductionStatic =
    Boolean(options.forceProductionStatic) || process.env.NODE_ENV === 'production';

  function ensureDataDirs(): void {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    if (!fs.existsSync(backupsDir)) fs.mkdirSync(backupsDir, { recursive: true });
  }

  function atomicWriteJson(filePath: string, payload: unknown): void {
    ensureDataDirs();
    const tmpPath = `${filePath}.tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  let liveData: AppData = createDefaultAppData();
  let lastSavedAt: string | null = null;
  let lastSnapshotHash = '';
  let lastSnapshotTime = 0;

  function loadInitialLiveData(): void {
    ensureDataDirs();
    try {
      if (fs.existsSync(liveFile)) {
        const raw = fs.readFileSync(liveFile, 'utf8');
        const parsed = JSON.parse(raw);
        liveData = normalizeAppData(parsed);
        lastSavedAt = liveData.updatedAt || new Date().toISOString();
        lastSnapshotHash = computeDataHash(liveData);
      }
    } catch (err) {
      console.error('Failed to load tournament-live.json:', err);
    }
  }

  function listSnapshotFiles(): BackupSnapshot[] {
    ensureDataDirs();
    const files = fs
      .readdirSync(backupsDir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .reverse();

    const list: BackupSnapshot[] = [];
    for (const file of files) {
      try {
        const raw = fs.readFileSync(path.join(backupsDir, file), 'utf8');
        const parsed = JSON.parse(raw) as BackupSnapshot;
        list.push({
          id: parsed.id || file.replace(/\.json$/, ''),
          createdAt: parsed.createdAt,
          reason: parsed.reason || 'Sao lưu tự động',
          hash: parsed.hash || '',
          summary: parsed.summary || summarizeAppData(normalizeAppData(parsed.data)),
          source: 'server',
        });
      } catch {
        // Skip corrupted snapshot file
      }
    }
    return list;
  }

  function pruneServerSnapshots(): void {
    ensureDataDirs();
    const files = fs
      .readdirSync(backupsDir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .reverse();
    if (files.length <= MAX_SERVER_SNAPSHOTS) return;
    for (const oldFile of files.slice(MAX_SERVER_SNAPSHOTS)) {
      try {
        fs.unlinkSync(path.join(backupsDir, oldFile));
      } catch {
        // Ignore cleanup error
      }
    }
  }

  function persistLiveData(
    incoming: unknown,
    reason = 'Sao lưu tự động',
    forceSnapshot = false,
    allowSnapshot = true
  ): { data: AppData; savedAt: string; snapshotCreated: boolean } {
    const normalized = normalizeAppData(incoming);
    normalized.shareMode = 'full';
    const nowIso = new Date().toISOString();
    normalized.updatedAt = nowIso;
    normalized.version = (normalized.version || 1) + 1;

    liveData = normalized;
    lastSavedAt = nowIso;
    atomicWriteJson(liveFile, liveData);

    const nextHash = computeDataHash(liveData);
    const nowMs = Date.now();
    const isDifferentContent = nextHash !== lastSnapshotHash;
    const shouldCreateSnapshot =
      allowSnapshot &&
      ((forceSnapshot && isDifferentContent) ||
        reason.startsWith('Sao lưu thủ công') ||
        reason.startsWith('An toàn') ||
        reason.startsWith('Khôi phục') ||
        (isDifferentContent &&
          (nowMs - lastSnapshotTime >= AUTO_SNAPSHOT_MIN_INTERVAL_MS || lastSnapshotTime === 0)));

    let snapshotCreated = false;
    if (shouldCreateSnapshot) {
      const snapId = `srv_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
      const snapshot: BackupSnapshot = {
        id: snapId,
        createdAt: nowIso,
        reason,
        hash: nextHash,
        summary: summarizeAppData(liveData),
        data: liveData,
        source: 'server',
      };
      const fileName = `${nowMs}_${snapId}.json`;
      atomicWriteJson(path.join(backupsDir, fileName), snapshot);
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
    cors: { origin: '*' },
    maxHttpBufferSize: 15 * 1024 * 1024,
  });

  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '15mb' }));
  app.use(express.text({ limit: '15mb', type: 'text/plain' }));

  let boundPort = preferredPort;
  const localLanIp = resolveLocalLanIp();

  app.get('/api/get-ip', (_req, res) => {
    res.json({ ip: localLanIp, port: boundPort });
  });

  app.get('/api/server-info', (_req, res) => {
    res.json({
      ip: localLanIp,
      port: boundPort,
      url: `http://${localLanIp}:${boundPort}`,
      dataDir,
    });
  });

  app.get('/api/download-source', (_req, res) => {
    try {
      if (!fs.existsSync(path.join(appRoot, 'src'))) {
        res.status(404).json({
          ok: false,
          error: 'Phiên bản đóng gói chỉ chứa tệp chạy trực tiếp, không kèm mã nguồn.',
        });
        return;
      }
      const zipBuffer = createProjectSourceZip(appRoot);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="DNT_Karate_Datasport_Desktop_App.zip"'
      );
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.send(zipBuffer);
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  app.get('/api/backup/latest', (_req, res) => {
    const snapshots = listSnapshotFiles();
    res.json({
      data: liveData,
      lastSavedAt,
      snapshotCount: snapshots.length,
    });
  });

  app.post('/api/backup/save', (req, res) => {
    try {
      let body = req.body;
      if (typeof body === 'string') {
        body = JSON.parse(body);
      }
      const payload = (body && typeof body === 'object' && 'data' in body ? body.data : body) as unknown;
      const reason =
        body && typeof body === 'object' && typeof body.reason === 'string'
          ? body.reason
          : 'Sao lưu tự động';
      const forceSnapshot =
        body && typeof body === 'object' && Boolean(body.forceSnapshot);
      const isSecretarySync =
        (body && typeof body === 'object' && Boolean(body.secretarySync)) ||
        (payload &&
          typeof payload === 'object' &&
          (payload as Partial<AppData>).shareMode === 'secretary_only');

      const payloadToSave = isSecretarySync
        ? mergeSecretaryScoresToServer(liveData, normalizeAppData(payload))
        : payload;

      const result = persistLiveData(payloadToSave, reason, forceSnapshot, true);
      if (isSecretarySync) {
        io.emit('sync_data', result.data);
      }
      io.emit('backup_saved', {
        savedAt: result.savedAt,
        snapshotCreated: result.snapshotCreated,
      });
      res.json({
        ok: true,
        data: isSecretarySync ? result.data : undefined,
        savedAt: result.savedAt,
        snapshotCreated: result.snapshotCreated,
      });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
    }
  });

  app.get('/api/backup/snapshots', (_req, res) => {
    res.json({ snapshots: listSnapshotFiles() });
  });

  app.get('/api/backup/snapshots/:id', (req, res) => {
    ensureDataDirs();
    const targetId = req.params.id;
    const files = fs.readdirSync(backupsDir).filter((f) => f.endsWith('.json'));
    const matchFile = files.find((f) => f.includes(targetId));
    if (!matchFile) {
      res.status(404).json({ ok: false, error: 'Snapshot not found' });
      return;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(backupsDir, matchFile), 'utf8'));
      res.json({ ok: true, snapshot: parsed });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  app.post('/api/backup/restore/:id', (req, res) => {
    ensureDataDirs();
    const targetId = req.params.id;
    const files = fs.readdirSync(backupsDir).filter((f) => f.endsWith('.json'));
    const matchFile = files.find((f) => f.includes(targetId));
    if (!matchFile) {
      res.status(404).json({ ok: false, error: 'Snapshot not found' });
      return;
    }
    try {
      const parsed = JSON.parse(
        fs.readFileSync(path.join(backupsDir, matchFile), 'utf8')
      ) as BackupSnapshot;
      persistLiveData(liveData, 'Trước khi khôi phục bản sao lưu', true, true);
      const restored = persistLiveData(
        parsed.data,
        `Khôi phục từ mốc ${new Date(parsed.createdAt).toLocaleString('vi-VN')}`,
        true,
        true
      );
      io.emit('sync_data', restored.data);
      res.json({ ok: true, data: restored.data, savedAt: restored.savedAt });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  io.on('connection', (socket) => {
    socket.on('request_sync', () => {
      socket.emit('sync_data', liveData);
    });

    socket.on('update_data', (payload: unknown) => {
      try {
        const incomingObj = payload && typeof payload === 'object' ? (payload as AppData) : null;
        const payloadToSave =
          incomingObj?.shareMode === 'secretary_only'
            ? mergeSecretaryScoresToServer(liveData, incomingObj)
            : payload;
        const result = persistLiveData(payloadToSave, 'Đồng bộ realtime', false, false);
        socket.broadcast.emit('sync_data', result.data);
        io.emit('backup_saved', {
          savedAt: result.savedAt,
          snapshotCreated: result.snapshotCreated,
        });
      } catch (err) {
        console.error('Socket update_data error:', err);
      }
    });

    socket.on(
      'secretary_push_scores',
      (payload: unknown, ack?: (resp: { ok: boolean; savedAt?: string }) => void) => {
        try {
          const incoming = normalizeAppData(payload);
          const merged = mergeSecretaryScoresToServer(liveData, incoming);
          const result = persistLiveData(merged, 'Đồng bộ điểm từ Thư Ký', true, true);
          io.emit('sync_data', result.data);
          io.emit('backup_saved', {
            savedAt: result.savedAt,
            snapshotCreated: result.snapshotCreated,
          });
          if (typeof ack === 'function') {
            ack({ ok: true, savedAt: result.savedAt });
          }
        } catch (err) {
          console.error('Socket secretary_push_scores error:', err);
          if (typeof ack === 'function') {
            ack({ ok: false });
          }
        }
      }
    );
  });

  if (!useProductionStatic) {
    const viteModule = await import('vite');
    const vite = await viteModule.createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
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
    dataDir,
  };
}

const isExecutedDirectly =
  !process.env.DNT_EMBEDDED_SERVER &&
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isExecutedDirectly) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
