import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  Calendar,
  ClipboardList,
  DatabaseBackup,
  Lock,
  LogOut,
  MapPin,
  Maximize2,
  Minimize2,
  Network,
  PieChart,
  RefreshCw,
  Settings,
  Shield,
  GitFork,
  Timer,
  Trophy,
  Users,
} from 'lucide-react';
import type {
  AppData,
  Athlete,
  BackupSnapshot,
  BracketData,
  BracketMatch,
  ContentGender,
  Participant,
  ScheduleConfig,
  TabKey,
  Team,
  UserRole,
} from './types/tournament';
import {
  applyServerSyncToLocal,
  type BracketSlotRef,
  createDefaultAppData,
  createSecretaryShareData,
  findAgeViolationsForAthletes,
  findGenderViolationsForAthletes,
  getAllowedTabsForRole,
  hasMeaningfulData,
  type InsufficientDrawContent,
  isSecretaryReadOnly,
  normalizeAppData,
  partitionContentsForDraw,
  promoteMatchWinner,
  pruneSnapshots,
  redrawDatasportDraws,
  resolveServerBaseUrl,
  saveDailyCompletedResults,
  swapRoundOneParticipants,
} from './utils/tournamentLogic';
import {
  downloadSourceCodeZip,
  fetchServerLatestBackup,
  fetchServerSnapshotById,
  fetchServerSnapshots,
  type FileSystemFileHandleLike,
  listIndexedDbSnapshots,
  pickLocalBackupFile,
  readIndexedDbLiveState,
  readLocalStorageState,
  restoreServerSnapshotById,
  saveIndexedDbSnapshot,
  saveServerBackup,
  sendBeaconBackup,
  writeIndexedDbLiveState,
  writeLocalStorageState,
  writeToLinkedFile,
} from './utils/backupStorage';
import {
  downloadJsonFile,
  parseAthletesFromExcelBuffer,
  parseContentsFromExcelWithValidation,
  parseTeamsFromExcelBuffer,
} from './utils/exportHelpers';
import { LanModal, RoleSelectionModal, SecretaryEmptyScreen } from './components/RoleModals';
import { SettingsTab } from './components/SettingsTab';
import { MatManagementTab } from './components/MatManagementTab';
import { AthletesTeamsTab } from './components/AthletesTeamsTab';
import { ContentListsTab } from './components/ContentListsTab';
import { BracketDetailTab, BracketsOverviewTab } from './components/BracketsTab';
import { ScoreboardTab } from './components/ScoreboardTab';
import { MedalsTab } from './components/MedalsTab';
import { StatsTab } from './components/StatsTab';
import { AudienceView } from './components/AudienceView';
import { DrawShowcaseModal } from './components/DrawShowcaseModal';
import { InsufficientDrawModal } from './components/InsufficientDrawModal';

const ROLE_STORAGE_KEY = 'dnt_karate_role';
const SERVER_URL_STORAGE_KEY = 'dnt_karate_server_url';
const AUTO_SNAPSHOT_INTERVAL_MS = 10000;

export default function App() {
  const [isAudienceRoute, setIsAudienceRoute] = useState(
    () => typeof window !== 'undefined' && window.location.hash === '#audience'
  );

  useEffect(() => {
    const onHashChange = () => {
      setIsAudienceRoute(window.location.hash === '#audience');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (isAudienceRoute) {
    return <AudienceView />;
  }

  return <MainTournamentApp />;
}

function MainTournamentApp() {
  const [appData, setAppData] = useState<AppData>(() => {
    const local = readLocalStorageState();
    return local || createDefaultAppData();
  });

  const [role, setRole] = useState<UserRole | null>(() => {
    if (appData.shareMode === 'secretary_only') {
      return 'secretary';
    }
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        return 'btc';
      }
      const saved = localStorage.getItem(ROLE_STORAGE_KEY);
      if (saved === 'btc' || saved === 'secretary') return saved;
    }
    return null;
  });

  const [activeTab, setActiveTab] = useState<TabKey>('3');
  const [bracketDetailContents, setBracketDetailContents] = useState<string[]>([]);
  const [scoreboardContent, setScoreboardContent] = useState('');
  const [scoreboardMatchId, setScoreboardMatchId] = useState('');

  const isDesktopApp = Boolean(typeof window !== 'undefined' && window.dntDesktop?.isDesktopApp);
  const [desktopDataDir, setDesktopDataDir] = useState('');
  const [isDesktopFullscreen, setIsDesktopFullscreen] = useState(false);

  const [serverIp, setServerIp] = useState('127.0.0.1');
  const [serverTargetUrl, setServerTargetUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return localStorage.getItem(SERVER_URL_STORAGE_KEY) || '';
  });
  const [isConnected, setIsConnected] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [showLanModal, setShowLanModal] = useState(false);
  const [drawShowcaseBrackets, setDrawShowcaseBrackets] = useState<BracketData[] | null>(null);
  const [insufficientWarningItems, setInsufficientWarningItems] = useState<
    InsufficientDrawContent[] | null
  >(null);
  const [queuedWarningItems, setQueuedWarningItems] = useState<
    InsufficientDrawContent[] | null
  >(null);

  const [backupState, setBackupState] = useState<'idle' | 'saving' | 'saved' | 'error'>('saved');
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(
    () => appData.updatedAt || new Date().toISOString()
  );
  const [snapshots, setSnapshots] = useState<BackupSnapshot[]>([]);
  const [linkedFileHandle, setLinkedFileHandle] = useState<FileSystemFileHandleLike | null>(null);

  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'error' | 'info';
  } | null>(null);

  const appDataRef = useRef<AppData>(appData);
  appDataRef.current = appData;

  const serverTargetUrlRef = useRef<string>(serverTargetUrl);
  serverTargetUrlRef.current = serverTargetUrl;

  const socketRef = useRef<Socket | null>(null);
  const lastAutoSnapshotTimeRef = useRef<number>(0);
  const linkedFileRef = useRef<FileSystemFileHandleLike | null>(null);
  linkedFileRef.current = linkedFileHandle;

  const notify = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const refreshSnapshots = useCallback(async () => {
    const [localList, serverList] = await Promise.all([
      listIndexedDbSnapshots(),
      fetchServerSnapshots(),
    ]);
    const mergedMap = new Map<string, BackupSnapshot>();
    for (const item of [...serverList, ...localList]) {
      mergedMap.set(item.id, item);
    }
    setSnapshots(pruneSnapshots(Array.from(mergedMap.values()), 40));
  }, []);

  const persistEverywhere = useCallback(
    async (nextData: AppData, reason: string, forceSnapshot = false) => {
      setBackupState('saving');
      writeLocalStorageState(nextData);
      void writeIndexedDbLiveState(nextData);

      const now = Date.now();
      const shouldSnapshot =
        forceSnapshot || now - lastAutoSnapshotTimeRef.current >= AUTO_SNAPSHOT_INTERVAL_MS;

      if (shouldSnapshot) {
        lastAutoSnapshotTimeRef.current = now;
        void saveIndexedDbSnapshot(nextData, reason, forceSnapshot);
      }

      if (linkedFileRef.current) {
        void writeToLinkedFile(linkedFileRef.current, nextData);
      }

      if (socketRef.current && socketRef.current.connected) {
        socketRef.current.emit('update_data', nextData);
      }

      const remoteBase = resolveServerBaseUrl(serverTargetUrlRef.current, '');
      const isSecretaryUpdate = nextData.shareMode === 'secretary_only';
      const srvRes = await saveServerBackup(
        nextData,
        reason,
        shouldSnapshot,
        remoteBase,
        isSecretaryUpdate
      );
      if (srvRes.ok) {
        setBackupState('saved');
        setLastBackupAt(srvRes.savedAt || new Date().toISOString());
        setLastSyncedAt(srvRes.savedAt || new Date().toISOString());
      } else {
        setBackupState('error');
        setLastBackupAt(new Date().toISOString());
      }

      if (shouldSnapshot) {
        void refreshSnapshots();
      }
    },
    [refreshSnapshots]
  );

  const commitAppData = useCallback(
    (
      updater: (prev: AppData) => AppData,
      reason = 'Sao lưu tự động',
      forceSnapshot = false
    ) => {
      const prev = appDataRef.current;
      const rawNext = updater(prev);
      const next: AppData = {
        ...rawNext,
        updatedAt: new Date().toISOString(),
        version: (prev.version || 1) + 1,
      };
      appDataRef.current = next;
      setAppData(next);
      void persistEverywhere(next, reason, forceSnapshot);
    },
    [persistEverywhere]
  );

  // Boot recovery across localStorage, IndexedDB, and Server Disk
  useEffect(() => {
    let active = true;

    async function hydrateFromBackups() {
      const [idbData, serverRes] = await Promise.all([
        readIndexedDbLiveState(),
        fetchServerLatestBackup(),
      ]);
      if (!active) return;

      const candidates: AppData[] = [appDataRef.current];
      if (idbData) candidates.push(idbData);
      if (serverRes.data) candidates.push(serverRes.data);

      const meaningful = candidates.filter(hasMeaningfulData);
      if (meaningful.length > 0) {
        meaningful.sort((a, b) => {
          const ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
          const tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
          return tb - ta;
        });
        const newest = meaningful[0];
        appDataRef.current = newest;
        setAppData(newest);
        writeLocalStorageState(newest);
        void writeIndexedDbLiveState(newest);

        // If local was newer than server (and not a restricted secretary file), push it to server
        const srvTime = serverRes.data?.updatedAt
          ? new Date(serverRes.data.updatedAt).getTime()
          : 0;
        const newestTime = newest.updatedAt ? new Date(newest.updatedAt).getTime() : 0;
        if (newestTime > srvTime && newest.shareMode !== 'secretary_only') {
          void saveServerBackup(newest, 'Đồng bộ phục hồi từ trình duyệt', true);
        }
        setLastBackupAt(newest.updatedAt || serverRes.lastSavedAt || new Date().toISOString());
      }

      void refreshSnapshots();
    }

    void hydrateFromBackups();

    if (typeof window !== 'undefined' && window.dntDesktop?.isDesktopApp) {
      window.dntDesktop
        .getServerInfo()
        .then((info) => {
          if (!active || !info) return;
          if (info.ip) {
            setServerIp(info.port && info.port !== 3000 ? `${info.ip}:${info.port}` : info.ip);
          }
          if (info.dataDir) {
            setDesktopDataDir(info.dataDir);
          }
        })
        .catch(() => {});
    } else {
      fetch('/api/server-info')
        .then((r) => r.json())
        .then((d: { ip?: string; port?: number }) => {
          if (active && d?.ip) {
            setServerIp(d.port && d.port !== 3000 ? `${d.ip}:${d.port}` : d.ip);
          }
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [refreshSnapshots]);

  // Socket.IO connection
  const connectSocket = useCallback(
    (rawUrl?: string) => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
      const targetUrl = resolveServerBaseUrl(
        rawUrl ?? serverTargetUrlRef.current,
        typeof window !== 'undefined' ? window.location.origin : ''
      );
      const sock = io(targetUrl || window.location.origin);
      socketRef.current = sock;

      sock.on('connect', () => {
        setIsConnected(true);
        sock.emit('request_sync');
      });
      sock.on('disconnect', () => {
        setIsConnected(false);
      });
      sock.on('sync_data', (incoming: unknown) => {
        const keepSecLock = appDataRef.current.shareMode === 'secretary_only';
        const synced = applyServerSyncToLocal(incoming, keepSecLock);
        // Ignore empty sync when local already has meaningful data
        if (!hasMeaningfulData(synced) && hasMeaningfulData(appDataRef.current)) {
          return;
        }
        appDataRef.current = synced;
        setAppData(synced);
        writeLocalStorageState(synced);
        void writeIndexedDbLiveState(synced);
        const ts = synced.updatedAt || new Date().toISOString();
        setLastBackupAt(ts);
        setLastSyncedAt(ts);
      });
      sock.on('backup_saved', (info: { savedAt?: string; snapshotCreated?: boolean }) => {
        if (info?.savedAt) {
          setLastBackupAt(info.savedAt);
          setLastSyncedAt(info.savedAt);
        }
        if (info?.snapshotCreated) void refreshSnapshots();
      });
    },
    [refreshSnapshots]
  );

  useEffect(() => {
    connectSocket();
    return () => {
      socketRef.current?.disconnect();
    };
  }, [connectSocket]);

  // Flush backup synchronously & via beacon before tab closes or reloads
  useEffect(() => {
    const flushOnExit = () => {
      writeLocalStorageState(appDataRef.current);
      if (appDataRef.current.shareMode !== 'secretary_only') {
        sendBeaconBackup(appDataRef.current);
      }
    };
    window.addEventListener('beforeunload', flushOnExit);
    window.addEventListener('pagehide', flushOnExit);
    return () => {
      window.removeEventListener('beforeunload', flushOnExit);
      window.removeEventListener('pagehide', flushOnExit);
    };
  }, []);

  const isSecretaryLocked = appData.shareMode === 'secretary_only';
  const isSecretary = isSecretaryReadOnly(role, appData.shareMode);
  const allowedTabsForRole = getAllowedTabsForRole(role, appData.shareMode);

  useEffect(() => {
    if (isSecretaryLocked && role === 'btc') {
      setRole('secretary');
      localStorage.setItem(ROLE_STORAGE_KEY, 'secretary');
    }
    if (allowedTabsForRole && !allowedTabsForRole.has(activeTab)) {
      setActiveTab('3');
    }
  }, [isSecretaryLocked, role, activeTab, allowedTabsForRole]);

  const handleSelectRole = (nextRole: UserRole) => {
    if (isSecretaryLocked && nextRole === 'btc') {
      notify('File Thư Ký chỉ hỗ trợ chế độ Thư Ký. Hãy đóng file hoặc mở file khác để vào BTC!', 'info');
      return;
    }
    const effectiveRole: UserRole = isSecretaryLocked ? 'secretary' : nextRole;
    setRole(effectiveRole);
    localStorage.setItem(ROLE_STORAGE_KEY, effectiveRole);
    const nextAllowed = getAllowedTabsForRole(effectiveRole, appDataRef.current.shareMode);
    if (nextAllowed && !nextAllowed.has(activeTab)) {
      setActiveTab('3');
    }
  };

  const handleChangeRole = () => {
    localStorage.removeItem(ROLE_STORAGE_KEY);
    setRole(null);
  };

  const handleCloseSecretaryFile = async () => {
    if (hasMeaningfulData(appDataRef.current)) {
      await saveIndexedDbSnapshot(
        appDataRef.current,
        'An toàn trước khi đóng File Thư Ký',
        true
      );
    }
    const fresh = createDefaultAppData();
    appDataRef.current = fresh;
    setAppData(fresh);
    writeLocalStorageState(fresh);
    void writeIndexedDbLiveState(fresh);
    localStorage.removeItem(ROLE_STORAGE_KEY);
    setRole(null);
    setActiveTab('3');
    notify('Đã đóng File Thư Ký. Bây giờ bạn có thể chọn chế độ hoặc mở file khác!', 'info');
  };

  const updateServerTarget = useCallback((rawInput: string) => {
    const cleaned = rawInput.trim();
    setServerTargetUrl(cleaned);
    serverTargetUrlRef.current = cleaned;
    if (cleaned) {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    }
    return resolveServerBaseUrl(cleaned, '');
  }, []);

  const handleConnectIp = (ipOrUrl: string) => {
    const resolved = updateServerTarget(ipOrUrl);
    connectSocket(ipOrUrl);
    notify(
      resolved
        ? `Đang kết nối tới máy chủ ${resolved}...`
        : 'Đang kết nối tới máy chủ hiện tại...',
      'info'
    );
  };

  const handlePullFromServer = async (ipOrUrl?: string) => {
    const targetInput = ipOrUrl !== undefined ? ipOrUrl : serverTargetUrlRef.current;
    const baseUrl = updateServerTarget(targetInput);
    if (ipOrUrl !== undefined && targetInput !== serverTargetUrl) {
      connectSocket(targetInput);
    }

    setIsSyncing(true);
    try {
      if (socketRef.current?.connected) {
        socketRef.current.emit('request_sync');
      }
      const res = await fetchServerLatestBackup(baseUrl);
      if (!res.data) {
        notify(
          baseUrl
            ? `Không kết nối được tới máy chủ ${baseUrl}. Hãy kiểm tra IP hoặc mạng Wi-Fi!`
            : 'Chưa nhận được phản hồi từ máy chủ!',
          'error'
        );
        return;
      }

      const keepSecLock = appDataRef.current.shareMode === 'secretary_only';
      if (!hasMeaningfulData(res.data)) {
        notify('Máy chủ hiện chưa có dữ liệu giải đấu!', 'info');
        return;
      }

      const synced = applyServerSyncToLocal(res.data, keepSecLock);
      appDataRef.current = synced;
      setAppData(synced);
      writeLocalStorageState(synced);
      void writeIndexedDbLiveState(synced);
      const ts = res.lastSavedAt || synced.updatedAt || new Date().toISOString();
      setLastBackupAt(ts);
      setLastSyncedAt(ts);
      notify('Đã tải và đồng bộ dữ liệu mới nhất từ máy chủ!', 'success');
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePushToServer = async (ipOrUrl?: string) => {
    const targetInput = ipOrUrl !== undefined ? ipOrUrl : serverTargetUrlRef.current;
    const baseUrl = updateServerTarget(targetInput);
    setIsSyncing(true);
    try {
      const current = appDataRef.current;
      const keepSecLock = current.shareMode === 'secretary_only';
      if (socketRef.current?.connected) {
        socketRef.current.emit(
          keepSecLock ? 'secretary_push_scores' : 'update_data',
          current
        );
      }

      const res = await saveServerBackup(
        current,
        keepSecLock ? 'Đồng bộ điểm từ Thư Ký' : 'Đồng bộ thủ công lên máy chủ',
        true,
        baseUrl,
        keepSecLock
      );

      if (!res.ok) {
        notify(
          baseUrl
            ? `Không gửi được dữ liệu lên máy chủ ${baseUrl}!`
            : 'Không thể đồng bộ lên máy chủ lúc này!',
          'error'
        );
        return;
      }

      if (res.data) {
        const synced = applyServerSyncToLocal(res.data, keepSecLock);
        appDataRef.current = synced;
        setAppData(synced);
        writeLocalStorageState(synced);
        void writeIndexedDbLiveState(synced);
      }
      const ts = res.savedAt || new Date().toISOString();
      setLastBackupAt(ts);
      setLastSyncedAt(ts);
      notify('Đã gửi điểm & đồng bộ dữ liệu lên máy chủ thành công!', 'success');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleImportJsonFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const parsed = JSON.parse(String(evt.target?.result || ''));
        if (parsed && Array.isArray(parsed.contents)) {
          // Safety snapshot before overwriting
          await saveIndexedDbSnapshot(
            appDataRef.current,
            'An toàn trước khi khôi phục JSON',
            true
          );
          const restored = normalizeAppData(parsed);
          appDataRef.current = restored;
          setAppData(restored);
          writeLocalStorageState(restored);
          void writeIndexedDbLiveState(restored);

          if (restored.shareMode === 'secretary_only') {
            setRole('secretary');
            localStorage.setItem(ROLE_STORAGE_KEY, 'secretary');
            setActiveTab('3');
            notify(
              'Đã mở file chia sẻ Thư Ký (chỉ xem danh sách, sơ đồ và bấm điểm)!',
              'success'
            );
          } else {
            void saveServerBackup(restored, 'Khôi phục từ file JSON', true, resolveServerBaseUrl(serverTargetUrlRef.current, ''), false);
            if (role === null) {
              notify(
                `Đã nạp file "${restored.tournamentTitle}"! Hãy chọn chế độ bên dưới để vào.`,
                'success'
              );
            } else {
              notify('Đã khôi phục dữ liệu thành công!', 'success');
            }
          }
        } else {
          notify('File JSON không đúng định dạng giải đấu!', 'error');
        }
      } catch {
        notify('Lỗi đọc file JSON!', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleExportSecretaryShareJson = () => {
    const current = appDataRef.current;
    const sharePayload = createSecretaryShareData(current);
    const safeTitle =
      current.tournamentTitle.replace(/[^a-zA-Z0-9]/g, '_') || 'GIAI_KARATE';
    downloadJsonFile(sharePayload, `THU_KY_${safeTitle}.json`);
    notify(
      'Đã xuất file chia sẻ Thư Ký (.json)! Máy mở file này sẽ chỉ vào chế độ Thư Ký (xem danh sách, sơ đồ và bấm điểm).',
      'success'
    );
  };

  const handleCreateNewTournament = async (newTitle: string) => {
    await saveIndexedDbSnapshot(
      appDataRef.current,
      'An toàn trước khi tạo giải mới',
      true
    );
    await saveServerBackup(appDataRef.current, 'An toàn trước khi tạo giải mới', true);
    commitAppData(
      (prev) => ({
        ...createDefaultAppData(newTitle),
        logoUrl: prev.logoUrl,
      }),
      `Tạo giải đấu mới: ${newTitle}`,
      true
    );
    notify(`Đã tạo giải đấu mới "${newTitle}" (bản cũ đã được sao lưu an toàn)!`, 'success');
  };

  const handleCreateManualSnapshot = async () => {
    await saveIndexedDbSnapshot(appDataRef.current, 'Sao lưu thủ công bởi người dùng', true);
    const srv = await saveServerBackup(
      appDataRef.current,
      'Sao lưu thủ công bởi người dùng',
      true
    );
    if (srv.savedAt) setLastBackupAt(srv.savedAt);
    await refreshSnapshots();
    notify('Đã tạo mốc sao lưu tức thì thành công!', 'success');
  };

  const handleRestoreSnapshot = async (snap: BackupSnapshot) => {
    await saveIndexedDbSnapshot(
      appDataRef.current,
      'An toàn trước khi khôi phục mốc cũ',
      true
    );
    let targetData: AppData | null = snap.data ? normalizeAppData(snap.data) : null;

    if (!targetData && snap.source === 'server') {
      targetData = await restoreServerSnapshotById(snap.id);
    } else if (!targetData) {
      const full = await fetchServerSnapshotById(snap.id);
      if (full?.data) targetData = normalizeAppData(full.data);
    }

    if (!targetData) {
      notify('Không thể đọc dữ liệu của mốc sao lưu này!', 'error');
      return;
    }

    commitAppData(
      () => targetData!,
      `Khôi phục từ mốc ${new Date(snap.createdAt).toLocaleTimeString('vi-VN')}`,
      true
    );
    notify('Đã khôi phục dữ liệu về mốc sao lưu đã chọn!', 'success');
  };

  const handleDownloadSnapshot = async (snap: BackupSnapshot) => {
    let data = snap.data;
    if (!data && snap.source === 'server') {
      const full = await fetchServerSnapshotById(snap.id);
      data = full?.data;
    }
    if (!data) {
      notify('Không tìm thấy dữ liệu để tải xuống!', 'error');
      return;
    }
    downloadJsonFile(
      data,
      `SNAPSHOT_${snap.createdAt.replace(/[:.]/g, '-')}.json`
    );
  };

  const handleLinkLocalFile = async () => {
    const safeName = `BACKUP_${appData.tournamentTitle.replace(/[^a-zA-Z0-9]/g, '_')}.json`;
    const handle = await pickLocalBackupFile(safeName);
    if (!handle) {
      notify('Đã hủy hoặc trình duyệt không hỗ trợ gắn file trực tiếp.', 'info');
      return;
    }
    setLinkedFileHandle(handle);
    const ok = await writeToLinkedFile(handle, appDataRef.current);
    if (ok) {
      notify(`Đã bật tự động ghi trực tiếp vào file ${handle.name}!`, 'success');
    }
  };

  const handleGenerateAllDraws = async () => {
    const current = appDataRef.current;
    if (role === 'secretary' || current.shareMode === 'secretary_only') return;
    if (current.contents.length === 0) {
      notify('Chưa có nội dung thi đấu nào!', 'error');
      return;
    }

    const { eligible, insufficient } = partitionContentsForDraw(
      current.contents,
      current.athletes,
      current.teams
    );

    if (eligible.length === 0) {
      setInsufficientWarningItems(insufficient);
      notify('Chưa có nội dung nào đủ từ 3 VĐV/Đội trở lên để bốc thăm!', 'error');
      return;
    }

    await saveIndexedDbSnapshot(
      current,
      'An toàn trước khi bốc thăm toàn giải',
      true
    );

    const nextMatches: BracketData[] = eligible.map(({ content: c, participants }) => {
      const existing = current.matches.find((m) => m.content === c.name);
      const draw = redrawDatasportDraws(participants, existing);
      return { content: c.name, mat: c.mat || 'Thảm 1', ...draw };
    });

    const redrawnNames = new Set(nextMatches.map((m) => m.content));
    const eligibleNames = new Set(eligible.map((e) => e.content.name));
    commitAppData(
      (prev) => ({
        ...prev,
        matches: nextMatches,
        results: prev.results.filter(
          (r) => !redrawnNames.has(r.contentName) && eligibleNames.has(r.contentName)
        ),
      }),
      'Bốc thăm toàn giải',
      true
    );
    setDrawShowcaseBrackets(nextMatches);
    if (insufficient.length > 0) {
      setQueuedWarningItems(insufficient);
      notify(
        `Đã bốc thăm ${nextMatches.length} nội dung hợp lệ; bỏ qua ${insufficient.length} nội dung dưới 3 VĐV/Đội!`,
        'info'
      );
    } else {
      notify('Bốc thăm toàn giải hoàn tất (đã sắp xếp toàn bộ nhánh đấu)!', 'success');
    }
  };

  const handleGenerateSingleDraw = (contentName: string): boolean => {
    const current = appDataRef.current;
    if (role === 'secretary' || current.shareMode === 'secretary_only') return false;
    const { eligible, insufficient: singleInsufficient } = partitionContentsForDraw(
      current.contents,
      current.athletes,
      current.teams,
      [contentName]
    );

    if (eligible.length === 0 || singleInsufficient.length > 0) {
      const { insufficient: allInsufficient } = partitionContentsForDraw(
        current.contents,
        current.athletes,
        current.teams
      );
      setInsufficientWarningItems(
        allInsufficient.length > 0 ? allInsufficient : singleInsufficient
      );
      notify('Không thể bốc thăm nội dung có dưới 3 VĐV hoặc 3 Đội!', 'error');
      return false;
    }

    const { content: cObj, participants: parts } = eligible[0];
    const existing = current.matches.find((m) => m.content === contentName);
    const draw = redrawDatasportDraws(parts, existing);
    const newBracket: BracketData = {
      content: contentName,
      mat: cObj.mat || 'Thảm 1',
      ...draw,
    };

    commitAppData(
      (prev) => ({
        ...prev,
        matches: [...prev.matches.filter((m) => m.content !== contentName), newBracket],
        results: prev.results.filter((r) => r.contentName !== contentName),
      }),
      `Bốc thăm nội dung: ${contentName}`,
      true
    );
    setDrawShowcaseBrackets([newBracket]);
    setBracketDetailContents([contentName]);
    setActiveTab('bracket-detail');
    return true;
  };

  const handleRedrawMultipleContents = (contentNames: string[]) => {
    if (contentNames.length === 0) return;
    const current = appDataRef.current;
    if (role === 'secretary' || current.shareMode === 'secretary_only') return;
    const { eligible, insufficient } = partitionContentsForDraw(
      current.contents,
      current.athletes,
      current.teams,
      contentNames
    );

    if (eligible.length === 0) {
      const { insufficient: allInsufficient } = partitionContentsForDraw(
        current.contents,
        current.athletes,
        current.teams
      );
      setInsufficientWarningItems(allInsufficient.length > 0 ? allInsufficient : insufficient);
      notify('Không có nội dung nào đủ từ 3 VĐV/Đội trở lên để bốc thăm lại!', 'error');
      return;
    }

    const eligibleMap = new Map(eligible.map((e) => [e.content.name, e]));
    const insufficientNames = new Set(insufficient.map((i) => i.contentName));
    const redrawnNames = new Set<string>();
    const redrawnList: BracketData[] = [];

    const updatedMatches = current.matches
      .filter((b) => !insufficientNames.has(b.content))
      .map((b) => {
        const item = eligibleMap.get(b.content);
        if (!item) return b;
        const draw = redrawDatasportDraws(item.participants, b);
        const nextBracket: BracketData = {
          ...b,
          mat: item.content.mat || b.mat || 'Thảm 1',
          ...draw,
        };
        redrawnList.push(nextBracket);
        redrawnNames.add(b.content);
        return nextBracket;
      });

    commitAppData(
      (prev) => ({
        ...prev,
        matches: updatedMatches,
        results: prev.results.filter(
          (r) => !redrawnNames.has(r.contentName) && !insufficientNames.has(r.contentName)
        ),
      }),
      `Bốc thăm lại ${redrawnList.length} sơ đồ`,
      true
    );
    if (redrawnList.length > 0) {
      setDrawShowcaseBrackets(redrawnList);
    }
    if (insufficient.length > 0) {
      setQueuedWarningItems(insufficient);
    }
    notify(`Đã bốc thăm lại và sắp xếp tất cả ${redrawnList.length} sơ đồ!`, 'success');
  };

  const handleSwapBracketSlots = useCallback(
    (contentName: string, source: BracketSlotRef, target: BracketSlotRef) => {
      if (role !== 'btc' || isSecretaryLocked) return;
      commitAppData(
        (prev) => ({
          ...prev,
          matches: prev.matches.map((b) =>
            b.content === contentName ? swapRoundOneParticipants(b, source, target) : b
          ),
          results: prev.results.filter((r) => r.contentName !== contentName),
        }),
        `Kéo thả đổi vị trí VĐV: ${contentName}`,
        true
      );
      notify('Đã đổi vị trí VĐV trong sơ đồ (đã tự động sao lưu)!', 'success');
    },
    [commitAppData, isSecretaryLocked, notify, role]
  );

  const handleUpdateMatch = useCallback(
    (
      contentName: string,
      matchId: string,
      updater: (match: BracketMatch) => BracketMatch,
      reason: string,
      forceSnapshot = false
    ) => {
      commitAppData(
        (prev) => ({
          ...prev,
          matches: prev.matches.map((b) =>
            b.content !== contentName
              ? b
              : {
                  ...b,
                  rounds: b.rounds.map((round) =>
                    round.map((m) => (m.id === matchId ? updater(m) : m))
                  ),
                }
          ),
        }),
        reason,
        forceSnapshot
      );
    },
    [commitAppData]
  );

  const handleFinishMatchAndPromote = useCallback(
    (contentName: string, matchId: string, winner: Participant, reason: string) => {
      commitAppData(
        (prev) => {
          const promoted = promoteMatchWinner(prev.matches, prev.results, matchId, winner);
          return {
            ...prev,
            matches: promoted.matches,
            results: promoted.results,
          };
        },
        reason,
        true
      );
      setBracketDetailContents([contentName]);
      setActiveTab('bracket-detail');
    },
    [commitAppData]
  );

  const handleSaveDailyResults = useCallback(
    (contentNames: string[], dateKey: string) => {
      commitAppData(
        (prev) => ({
          ...prev,
          results: saveDailyCompletedResults(prev.results, contentNames, dateKey),
        }),
        `Lưu kết quả thi đấu ngày ${dateKey}`,
        true
      );
    },
    [commitAppData]
  );

  const handleDeleteContent = useCallback(
    (id: number | string) => {
      if (role === 'secretary' || appDataRef.current.shareMode === 'secretary_only') return;
      const target = appDataRef.current.contents.find((c) => c.id === id);
      if (!target) return;
      commitAppData(
        (prev) => ({
          ...prev,
          contents: prev.contents.filter((c) => c.id !== id),
          matches: prev.matches.filter((m) => m.content !== target.name),
          results: prev.results.filter((r) => r.contentName !== target.name),
        }),
        `Xóa nội dung: ${target.name}`,
        true
      );
      notify(`Đã xóa nội dung "${target.name}"`, 'info');
    },
    [commitAppData, notify, role]
  );

  const handleDeleteAthlete = useCallback(
    (id: number | string) => {
      if (role === 'secretary' || appDataRef.current.shareMode === 'secretary_only') return;
      const target = appDataRef.current.athletes.find((a) => a.id === id);
      commitAppData(
        (prev) => ({
          ...prev,
          athletes: prev.athletes.filter((a) => a.id !== id),
        }),
        target ? `Xóa VĐV: ${target.name}` : 'Xóa VĐV'
      );
      if (target) notify(`Đã xóa VĐV "${target.name}"`, 'info');
    },
    [commitAppData, notify, role]
  );

  const handleDeleteTeam = useCallback(
    (id: number | string) => {
      if (role === 'secretary' || appDataRef.current.shareMode === 'secretary_only') return;
      const target = appDataRef.current.teams.find((t) => t.id === id);
      commitAppData(
        (prev) => ({
          ...prev,
          teams: prev.teams.filter((t) => t.id !== id),
        }),
        target ? `Xóa đội: ${target.unit}` : 'Xóa đội đồng đội'
      );
      if (target) notify(`Đã xóa đội "${target.unit}"`, 'info');
    },
    [commitAppData, notify, role]
  );

  const showSecretaryEmpty =
    role === 'secretary' && !hasMeaningfulData(appData) && appData.contents.length === 0;

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: '1', label: '1. Cài đặt', icon: <Settings className="w-4 h-4" /> },
    { key: 'mat', label: '2. Quản Lý Thảm', icon: <MapPin className="w-4 h-4" /> },
    { key: '2', label: '3. VĐV & Đội', icon: <Users className="w-4 h-4" /> },
    { key: 'contents-list', label: '4. DS Nội Dung', icon: <ClipboardList className="w-4 h-4" /> },
    { key: '3', label: '5. Sơ Đồ Nhánh', icon: <GitFork className="w-4 h-4" /> },
    { key: 'scoreboard', label: '6. Bảng Điểm', icon: <Timer className="w-4 h-4" /> },
    { key: '5', label: '7. Huy Chương', icon: <Trophy className="w-4 h-4" /> },
    { key: '6', label: '8. Thống Kê', icon: <PieChart className="w-4 h-4" /> },
  ];

  const visibleNavItems = allowedTabsForRole
    ? navItems.filter((item) => allowedTabsForRole.has(item.key))
    : navItems;

  const lastBackupTimeText = lastBackupAt
    ? new Date(lastBackupAt).toLocaleTimeString('vi-VN')
    : 'Chưa lưu';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800">
      <RoleSelectionModal
        open={role === null}
        logoSrc={appData.logoUrl}
        tournamentTitle={appData.tournamentTitle}
        hasData={hasMeaningfulData(appData)}
        contentsCount={appData.contents.length}
        athletesCount={appData.athletes.length}
        isSecretaryFileLocked={isSecretaryLocked}
        isConnected={isConnected}
        isDesktopApp={isDesktopApp}
        onSelectRole={handleSelectRole}
        onImportJson={handleImportJsonFile}
        onOpenSyncModal={() => setShowLanModal(true)}
        onCloseSecretaryFile={handleCloseSecretaryFile}
        onDownloadSourceCode={() => {
          downloadSourceCodeZip(resolveServerBaseUrl(serverTargetUrl, ''));
          notify('Đang tải gói cài đặt phần mềm chạy trực tiếp (.zip)...', 'info');
        }}
      />

      <SecretaryEmptyScreen
        open={showSecretaryEmpty}
        logoSrc={appData.logoUrl}
        onOpenLanModal={() => setShowLanModal(true)}
        onImportJson={handleImportJsonFile}
        onChangeRole={handleChangeRole}
      />

      <LanModal
        open={showLanModal}
        serverIp={serverIp}
        serverTargetUrl={serverTargetUrl}
        isConnected={isConnected}
        isSecretaryMode={isSecretary}
        isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt || lastBackupAt}
        onClose={() => setShowLanModal(false)}
        onConnectIp={handleConnectIp}
        onPullFromServer={handlePullFromServer}
        onPushToServer={handlePushToServer}
      />

      <DrawShowcaseModal
        brackets={drawShowcaseBrackets}
        onClose={() => {
          setDrawShowcaseBrackets(null);
          if (queuedWarningItems && queuedWarningItems.length > 0) {
            setInsufficientWarningItems(queuedWarningItems);
            setQueuedWarningItems(null);
          }
        }}
        onViewBracket={(name) => {
          setDrawShowcaseBrackets(null);
          if (queuedWarningItems && queuedWarningItems.length > 0) {
            setInsufficientWarningItems(queuedWarningItems);
            setQueuedWarningItems(null);
          }
          setBracketDetailContents([name]);
          setActiveTab('bracket-detail');
        }}
      />

      <InsufficientDrawModal
        items={insufficientWarningItems}
        onClose={() => setInsufficientWarningItems(null)}
        onGoToAthletes={() => {
          setInsufficientWarningItems(null);
          if (!isSecretary) setActiveTab('2');
        }}
      />

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-xl font-bold text-xs flex items-center gap-2 border ${
            toast.tone === 'success'
              ? 'bg-emerald-600 text-white border-emerald-400'
              : toast.tone === 'error'
              ? 'bg-red-600 text-white border-red-400'
              : 'bg-slate-800 text-white border-slate-600'
          }`}
        >
          <span>{toast.message}</span>
        </div>
      )}

      {/* HEADER */}
      <header className="bg-white border-b border-slate-200 text-slate-800 shadow-sm py-3 px-6 flex flex-wrap justify-between items-center gap-3 no-print">
        <div className="flex items-center space-x-4">
          <div className="flex items-center bg-red-50 rounded-full pr-4 pl-1.5 py-1 shadow-sm border border-red-200">
            <div className="w-10 h-10 rounded-full bg-white border-2 border-red-600 flex items-center justify-center overflow-hidden p-0.5 shadow-sm shrink-0">
              {appData.logoUrl ? (
                <img
                  src={appData.logoUrl}
                  alt="Logo"
                  className="w-full h-full object-contain"
                />
              ) : (
                <Shield className="w-5 h-5 text-red-600" />
              )}
            </div>
            <span className="ml-2 font-black text-red-600 uppercase tracking-wide text-sm">
              DNT DATASPORT
            </span>
          </div>
          <div className="hidden md:block">
            <h1 className="text-base font-bold tracking-wide text-slate-800">
              {appData.tournamentTitle}
            </h1>
            <p className="text-xs text-slate-500">
              {isSecretaryLocked
                ? 'Chế độ: Thư Ký Thảm Đấu (File Chia Sẻ Chỉ Xem & Bấm Điểm)'
                : role === 'secretary'
                ? 'Chế độ: Thư Ký Thảm Đấu'
                : 'Chế độ: Ban Tổ Chức Giải Đấu'}
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2.5 flex-wrap gap-y-2">
          <button
            type="button"
            disabled={isSecretary}
            onClick={() => {
              if (!isSecretary) setActiveTab('1');
            }}
            title={
              isSecretary
                ? 'Tự động lưu tại máy'
                : 'Xem lịch sử sao lưu tự động'
            }
            className={`bg-emerald-50 text-emerald-800 text-xs px-3 py-1.5 rounded-lg border border-emerald-300 font-bold transition shadow-sm inline-flex items-center gap-1.5 ${
              isSecretary
                ? 'opacity-90 cursor-default'
                : 'hover:bg-emerald-100 cursor-pointer'
            }`}
          >
            <DatabaseBackup className="w-3.5 h-3.5 text-emerald-600" />
            <span>
              {backupState === 'saving'
                ? 'Đang sao lưu...'
                : `Đã sao lưu (${lastBackupTimeText})`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowLanModal(true)}
            className={`text-xs px-3 py-1.5 rounded-lg border font-bold transition shadow-sm cursor-pointer inline-flex items-center gap-1.5 ${
              isConnected
                ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border-emerald-300'
                : isSecretary
                ? 'bg-blue-100 hover:bg-blue-200 text-blue-800 border-blue-300'
                : 'bg-red-100 hover:bg-red-200 text-red-700 border-red-300'
            }`}
          >
            {isSecretary ? (
              <RefreshCw className="w-3.5 h-3.5" />
            ) : (
              <Network className="w-3.5 h-3.5" />
            )}
            <span>
              {isSecretary
                ? isConnected
                  ? 'Đồng Bộ Máy Chủ (Đã kết nối)'
                  : 'Đồng Bộ Máy Chủ'
                : isConnected
                ? 'Đã kết nối Wi-Fi'
                : 'Chưa kết nối Wi-Fi'}
            </span>
          </button>

          {isSecretaryLocked && (
            <span
              data-testid="secretary-locked-badge"
              className="bg-indigo-50 text-indigo-800 text-xs px-2.5 py-1.5 rounded-lg border border-indigo-200 font-bold inline-flex items-center gap-1"
            >
              <Lock className="w-3.5 h-3.5 text-indigo-600" />
              <span>File Thư Ký</span>
            </span>
          )}

          {isDesktopApp && (
            <button
              type="button"
              onClick={async () => {
                const next = await window.dntDesktop?.toggleFullscreen();
                if (typeof next === 'boolean') setIsDesktopFullscreen(next);
              }}
              className="bg-slate-800 hover:bg-slate-900 text-white text-xs px-3 py-1.5 rounded-lg font-bold transition cursor-pointer inline-flex items-center gap-1.5"
            >
              {isDesktopFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5 text-yellow-300" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-yellow-300" />
              )}
              <span>{isDesktopFullscreen ? 'Thu Nhỏ' : 'Toàn Màn Hình'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleChangeRole}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs px-3 py-1.5 rounded-lg border border-slate-300 font-bold transition cursor-pointer inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5 text-red-600" />
            <span>Thoát Chế Độ</span>
          </button>

          <div className="text-sm bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 font-medium inline-flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-red-600" />
            <span>{new Date().toLocaleDateString('vi-VN')}</span>
          </div>
        </div>
      </header>

      {/* NAVIGATION */}
      <nav
        aria-label="Điều hướng chính"
        className="bg-white shadow-sm border-b border-slate-200 px-6 flex overflow-x-auto space-x-2 py-2.5 no-print"
      >
        {visibleNavItems.map((item) => {
          const active =
            activeTab === item.key ||
            (item.key === '3' && activeTab === 'bracket-detail');
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveTab(item.key)}
              className={`px-4 py-2 rounded-lg font-medium text-sm transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                active
                  ? 'text-white bg-red-600 shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* MAIN CONTENT */}
      <main
        className={
          activeTab === 'bracket-detail'
            ? 'flex-1 p-3 sm:p-4 max-w-[96vw] w-full mx-auto'
            : 'flex-1 p-6 max-w-7xl w-full mx-auto'
        }
      >
        {!isSecretary && activeTab === '1' && (
          <SettingsTab
            tournamentTitle={appData.tournamentTitle}
            contents={appData.contents}
            serverIp={serverIp}
            lastBackupAt={lastBackupAt}
            backupState={backupState}
            snapshots={snapshots}
            linkedFileName={linkedFileHandle?.name || null}
            isDesktopApp={isDesktopApp}
            desktopDataDir={desktopDataDir}
            onOpenDataFolder={() => {
              void window.dntDesktop?.openDataFolder();
            }}
            onUpdateTitle={(title) => {
              commitAppData((prev) => ({ ...prev, tournamentTitle: title }), 'Đổi tên giải đấu', true);
              notify('Đã cập nhật tên giải đấu!', 'success');
            }}
            onUploadLogo={(file) => {
              const reader = new FileReader();
              reader.onload = (evt) => {
                const url = String(evt.target?.result || '');
                commitAppData((prev) => ({ ...prev, logoUrl: url }), 'Cập nhật logo giải đấu', true);
                notify('Đã cập nhật Logo thành công!', 'success');
              };
              reader.readAsDataURL(file);
            }}
            onCreateNewTournament={handleCreateNewTournament}
            onExportBackupJson={() => {
              downloadJsonFile(
                appData,
                `BACKUP_${appData.tournamentTitle.replace(/[^a-zA-Z0-9]/g, '_')}.json`
              );
              notify('Đã tải file sao lưu JSON!', 'success');
            }}
            onExportSecretaryShareJson={handleExportSecretaryShareJson}
            onRestoreBackupJson={handleImportJsonFile}
            onDownloadSourceCode={() => {
              downloadSourceCodeZip(resolveServerBaseUrl(serverTargetUrl, ''));
              notify('Đang tải gói cài đặt phần mềm chạy trực tiếp (.zip)...', 'info');
            }}
            onAddContent={(name, category, gender: ContentGender, minBirthYear) => {
              commitAppData(
                (prev) => ({
                  ...prev,
                  contents: [
                    ...prev.contents,
                    {
                      id: Date.now() + Math.random(),
                      name,
                      category,
                      gender,
                      mat: 'Thảm 1',
                      minBirthYear,
                      ageLimit: null,
                    },
                  ],
                }),
                `Thêm nội dung: ${name} (${gender})`,
                true
              );
              notify(
                minBirthYear
                  ? `Đã thêm nội dung "${name}" (${gender}, từ năm ${minBirthYear} trở lại)`
                  : `Đã thêm nội dung "${name}" (${gender}, mọi lứa tuổi)`,
                'success'
              );
            }}
            onUpdateContentGender={(contentId, gender: ContentGender) => {
              commitAppData(
                (prev) => ({
                  ...prev,
                  contents: prev.contents.map((c) =>
                    c.id === contentId ? { ...c, gender } : c
                  ),
                }),
                `Cập nhật giới tính nội dung: ${gender}`
              );
              notify(`Đã cập nhật giới tính nội dung: ${gender}`, 'info');
            }}
            onUpdateContentBirthYear={(contentId, minBirthYear) => {
              commitAppData(
                (prev) => ({
                  ...prev,
                  contents: prev.contents.map((c) =>
                    c.id === contentId ? { ...c, minBirthYear, ageLimit: null } : c
                  ),
                }),
                minBirthYear
                  ? `Cập nhật năm sinh từ ${minBirthYear}`
                  : 'Bỏ giới hạn năm sinh'
              );
              notify(
                minBirthYear
                  ? `Đã cập nhật lứa tuổi: sinh năm ${minBirthYear} trở lại đây`
                  : 'Đã chuyển sang Không giới hạn lứa tuổi',
                'info'
              );
            }}
            onDeleteContent={handleDeleteContent}
            onImportContentsExcel={(file) => {
              const reader = new FileReader();
              reader.onload = (evt) => {
                try {
                  const buf = evt.target?.result as ArrayBuffer;
                  const parsed = parseContentsFromExcelWithValidation(
                    buf,
                    appDataRef.current.contents
                  );
                  if (parsed.addedCount > 0) {
                    commitAppData(
                      (prev) => ({
                        ...prev,
                        contents: parseContentsFromExcelWithValidation(buf, prev.contents).contents,
                      }),
                      'Import nội dung từ Excel',
                      true
                    );
                  }
                  if (parsed.skippedMissingGender.length > 0) {
                    notify(
                      `Bỏ qua ${parsed.skippedMissingGender.length} nội dung thiếu giới tính Nam/Nữ (${parsed.skippedMissingGender.slice(0, 3).join(', ')})!`,
                      'error'
                    );
                  } else {
                    notify('Import nội dung từ Excel thành công!', 'success');
                  }
                } catch {
                  notify('Lỗi định dạng file Excel!', 'error');
                }
              };
              reader.readAsArrayBuffer(file);
            }}
            onConnectIp={handleConnectIp}
            onCreateManualSnapshot={handleCreateManualSnapshot}
            onRestoreSnapshot={handleRestoreSnapshot}
            onDownloadSnapshot={handleDownloadSnapshot}
            onLinkLocalFile={handleLinkLocalFile}
            onRefreshSnapshots={refreshSnapshots}
            onNotify={notify}
          />
        )}

        {!isSecretary && activeTab === 'mat' && (
          <MatManagementTab
            contents={appData.contents}
            athletes={appData.athletes}
            teams={appData.teams}
            matches={appData.matches}
            scheduleConfig={appData.scheduleConfig}
            onUpdateMat={(contentId, mat) => {
              commitAppData(
                (prev) => ({
                  ...prev,
                  contents: prev.contents.map((c) =>
                    c.id === contentId ? { ...c, mat } : c
                  ),
                }),
                `Phân bổ thảm: ${mat}`
              );
            }}
            onUpdateContentMatchMinutes={(contentId, minutesPerMatch) => {
              commitAppData(
                (prev) => ({
                  ...prev,
                  contents: prev.contents.map((c) =>
                    c.id === contentId ? { ...c, minutesPerMatch } : c
                  ),
                }),
                'Cập nhật thời gian mỗi trận'
              );
            }}
            onUpdateScheduleConfig={(nextCfg: ScheduleConfig) => {
              commitAppData(
                (prev) => ({
                  ...prev,
                  scheduleConfig: nextCfg,
                }),
                'Cập nhật cấu hình lịch thi đấu'
              );
            }}
            onNotify={notify}
          />
        )}

        {!isSecretary && activeTab === '2' && (
          <AthletesTeamsTab
            tournamentTitle={appData.tournamentTitle}
            contents={appData.contents}
            athletes={appData.athletes}
            teams={appData.teams}
            onAddAthlete={(ath: Omit<Athlete, 'id'>) => {
              commitAppData(
                (prev) => ({
                  ...prev,
                  athletes: [
                    ...prev.athletes,
                    { ...ath, id: Date.now() + Math.random() },
                  ],
                }),
                `Đăng ký VĐV: ${ath.name}`
              );
              notify(`Đã lưu VĐV ${ath.name}`, 'success');
            }}
            onDeleteAthlete={handleDeleteAthlete}
            onUpdateAthleteSeed={(id, isSeed, seedRank) => {
              commitAppData(
                (prev) => ({
                  ...prev,
                  athletes: prev.athletes.map((a) =>
                    a.id === id ? { ...a, isSeed, seedRank } : a
                  ),
                }),
                seedRank ? `Cập nhật hạt giống #${seedRank}` : 'Bỏ hạt giống VĐV'
              );
            }}
            onAddTeam={(team: Omit<Team, 'id'>) => {
              commitAppData(
                (prev) => ({
                  ...prev,
                  teams: [
                    ...prev.teams,
                    { ...team, id: Date.now() + Math.random() },
                  ],
                }),
                `Đăng ký đội: ${team.unit}`
              );
              notify(`Đã lưu đội ${team.unit}`, 'success');
            }}
            onDeleteTeam={handleDeleteTeam}
            onUpdateTeamSeed={(id, isSeed, seedRank) => {
              commitAppData(
                (prev) => ({
                  ...prev,
                  teams: prev.teams.map((t) =>
                    t.id === id ? { ...t, isSeed, seedRank } : t
                  ),
                }),
                seedRank ? `Cập nhật hạt giống đội #${seedRank}` : 'Bỏ hạt giống đội'
              );
            }}
            onImportAthletesExcel={(file) => {
              const reader = new FileReader();
              reader.onload = (evt) => {
                try {
                  const buf = evt.target?.result as ArrayBuffer;
                  const nextAthletes = parseAthletesFromExcelBuffer(
                    buf,
                    appDataRef.current.athletes
                  );
                  const violations = findAgeViolationsForAthletes(
                    appDataRef.current.contents,
                    nextAthletes
                  );
                  const genderViolations = findGenderViolationsForAthletes(
                    appDataRef.current.contents,
                    nextAthletes
                  );
                  commitAppData(
                    (prev) => ({
                      ...prev,
                      athletes: parseAthletesFromExcelBuffer(buf, prev.athletes),
                    }),
                    'Import VĐV từ Excel',
                    true
                  );
                  if (violations.length > 0 || genderViolations.length > 0) {
                    notify(
                      `Đã import VĐV, nhưng có ${genderViolations.length} VĐV sai giới tính và ${violations.length} VĐV quá lứa tuổi!`,
                      'error'
                    );
                  } else {
                    notify('Import VĐV thành công!', 'success');
                  }
                } catch {
                  notify('Lỗi file Excel VĐV!', 'error');
                }
              };
              reader.readAsArrayBuffer(file);
            }}
            onImportTeamsExcel={(file) => {
              const reader = new FileReader();
              reader.onload = (evt) => {
                try {
                  const buf = evt.target?.result as ArrayBuffer;
                  commitAppData(
                    (prev) => ({
                      ...prev,
                      teams: parseTeamsFromExcelBuffer(buf, prev.teams),
                    }),
                    'Import đội đồng đội từ Excel',
                    true
                  );
                  notify('Import danh sách đội đồng đội thành công!', 'success');
                } catch {
                  notify('Lỗi file Excel đội đồng đội!', 'error');
                }
              };
              reader.readAsArrayBuffer(file);
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'contents-list' && (
          <ContentListsTab
            tournamentTitle={appData.tournamentTitle}
            contents={appData.contents}
            athletes={appData.athletes}
            teams={appData.teams}
            canEdit={!isSecretary}
            onDeleteContent={handleDeleteContent}
            onDeleteAthlete={handleDeleteAthlete}
            onDeleteTeam={handleDeleteTeam}
            onNotify={notify}
          />
        )}

        {activeTab === '3' && (
          <BracketsOverviewTab
            tournamentTitle={appData.tournamentTitle}
            logoSrc={appData.logoUrl}
            contents={appData.contents}
            athletes={appData.athletes}
            teams={appData.teams}
            matches={appData.matches}
            readOnlyDraws={isSecretary}
            onGenerateAllDraws={handleGenerateAllDraws}
            onGenerateSingleDraw={handleGenerateSingleDraw}
            onOpenBracketDetail={(names) => {
              setBracketDetailContents(names);
              setActiveTab('bracket-detail');
            }}
            onShowInsufficientWarning={() => {
              const { insufficient } = partitionContentsForDraw(
                appDataRef.current.contents,
                appDataRef.current.athletes,
                appDataRef.current.teams
              );
              if (insufficient.length > 0) {
                setInsufficientWarningItems(insufficient);
              }
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'bracket-detail' && (
          <BracketDetailTab
            tournamentTitle={appData.tournamentTitle}
            logoSrc={appData.logoUrl}
            contentNames={bracketDetailContents}
            matches={appData.matches}
            canReorder={role === 'btc' && !isSecretary}
            readOnlyDraws={isSecretary}
            onSwapBracketSlots={handleSwapBracketSlots}
            onBack={() => setActiveTab('3')}
            onRedrawContent={(contentName) => {
              if (handleGenerateSingleDraw(contentName)) {
                notify(`Đã bốc thăm lại sơ đồ "${contentName}" theo chuẩn quốc tế!`, 'success');
              }
            }}
            onRedrawContents={handleRedrawMultipleContents}
            onJumpToScoreboard={(contentName, matchId) => {
              setScoreboardContent(contentName);
              setScoreboardMatchId(matchId);
              setActiveTab('scoreboard');
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'scoreboard' && (
          <ScoreboardTab
            appData={appData}
            logoSrc={appData.logoUrl}
            initialContentName={scoreboardContent}
            initialMatchId={scoreboardMatchId}
            onUpdateMatch={handleUpdateMatch}
            onFinishMatchAndPromote={handleFinishMatchAndPromote}
            onNotify={notify}
          />
        )}

        {!isSecretaryLocked && activeTab === '5' && (
          <MedalsTab
            appData={appData}
            onSaveDailyResults={handleSaveDailyResults}
            onNotify={notify}
          />
        )}

        {!isSecretaryLocked && activeTab === '6' && (
          <StatsTab
            tournamentTitle={appData.tournamentTitle}
            athletes={appData.athletes}
            onNotify={notify}
          />
        )}
      </main>

      <footer className="bg-white border-t border-slate-200 py-4 text-center text-xs text-slate-500 mt-8 no-print">
        DNT KARATE DATASPORT - HỆ THỐNG QUẢN LÝ GIẢI ĐẤU WKF CHUYÊN NGHIỆP - Bản quyền thuộc về
        Đoàn Vũ Đức Dũng
      </footer>
    </div>
  );
}
