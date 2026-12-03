import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Crown,
  FileDown,
  FileUp,
  FolderX,
  Laptop,
  Lock,
  Monitor,
  Network,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { UserRole } from '../types/tournament';

interface RoleSelectionModalProps {
  open: boolean;
  logoSrc: string;
  tournamentTitle: string;
  hasData: boolean;
  contentsCount: number;
  athletesCount: number;
  isSecretaryFileLocked: boolean;
  isConnected: boolean;
  isDesktopApp?: boolean;
  onSelectRole: (role: UserRole) => void;
  onImportJson?: (file: File) => void;
  onOpenSyncModal?: () => void;
  onCloseSecretaryFile?: () => void;
  onDownloadSourceCode?: () => void;
}

export const RoleSelectionModal: React.FC<RoleSelectionModalProps> = ({
  open,
  logoSrc,
  tournamentTitle,
  hasData,
  contentsCount,
  athletesCount,
  isSecretaryFileLocked,
  isConnected,
  isDesktopApp = false,
  onSelectRole,
  onImportJson,
  onOpenSyncModal,
  onCloseSecretaryFile,
  onDownloadSourceCode,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chọn chế độ và file dữ liệu"
      className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white rounded-2xl p-6 sm:p-7 max-w-lg w-full shadow-2xl text-center space-y-5 border-t-4 border-red-600 my-auto">
        <div className="flex justify-center">
          <div className="w-20 h-20 rounded-full bg-white border-2 border-red-600 flex items-center justify-center p-1 shadow-md overflow-hidden">
            {logoSrc ? (
              <img src={logoSrc} alt="Logo giải đấu" className="w-full h-full object-contain" />
            ) : (
              <ShieldCheck className="w-10 h-10 text-red-600" />
            )}
          </div>
        </div>

        <div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-800">DNT KARATE DATASPORT</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Chọn Chế Độ Làm Việc &amp; File Dữ Liệu Giải Đấu
          </p>
          {isDesktopApp && (
            <div className="mt-2 inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1 rounded-full text-[11px] font-bold">
              <Monitor className="w-3.5 h-3.5" />
              <span>Ứng Dụng Máy Tính Độc Lập (Chạy Trực Tiếp)</span>
            </div>
          )}
        </div>

        {/* CURRENT LOADED DATA / FILE SUMMARY */}
        <div
          className={`rounded-xl p-3 text-left border text-xs ${
            isSecretaryFileLocked
              ? 'bg-indigo-50 border-indigo-300 text-indigo-900'
              : hasData
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-slate-50 border-slate-200 text-slate-600'
          }`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-black uppercase tracking-wide flex items-center gap-1.5">
              {isSecretaryFileLocked ? (
                <>
                  <Lock className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Đang nạp File Thư Ký (Chỉ Xem &amp; Bấm Điểm)</span>
                </>
              ) : hasData ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Đang nạp Dữ Liệu Đầy Đủ</span>
                </>
              ) : (
                <span>Chưa có dữ liệu giải đấu</span>
              )}
            </span>
            {isSecretaryFileLocked && onCloseSecretaryFile && (
              <button
                type="button"
                onClick={onCloseSecretaryFile}
                className="text-[11px] font-bold text-red-700 hover:text-red-900 bg-white border border-red-200 px-2 py-0.5 rounded-md cursor-pointer inline-flex items-center gap-1"
              >
                <FolderX className="w-3 h-3" />
                <span>Đóng File Thư Ký</span>
              </button>
            )}
          </div>
          {hasData && (
            <div className="mt-1 font-bold text-slate-800 truncate">
              {tournamentTitle} ({contentsCount} nội dung • {athletesCount} VĐV)
            </div>
          )}
        </div>

        {/* FILE & SERVER SYNC PICKERS */}
        <div className="space-y-2 text-left">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            1. Chọn File Hoặc Đồng Bộ Máy Chủ Để Vào
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {onImportJson && (
              <label className="bg-slate-100 hover:bg-slate-200 text-slate-800 px-3 py-2.5 rounded-xl font-bold shadow-sm cursor-pointer inline-flex items-center justify-center gap-2 text-xs border border-slate-300 transition">
                <FileUp className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>Chọn File (.json)</span>
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportJson(file);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            {onOpenSyncModal && (
              <button
                type="button"
                onClick={onOpenSyncModal}
                className={`px-3 py-2.5 rounded-xl font-bold shadow-sm cursor-pointer inline-flex items-center justify-center gap-2 text-xs border transition ${
                  isConnected
                    ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-blue-50 hover:bg-blue-100 text-blue-800 border-blue-300'
                }`}
              >
                <RefreshCw className="w-4 h-4 shrink-0" />
                <span>Đồng Bộ Máy Chủ</span>
              </button>
            )}
          </div>
        </div>

        {/* ROLE CHOICE BUTTONS */}
        <div className="space-y-2 text-left">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            2. Chọn Chế Độ Làm Việc
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <button
              type="button"
              disabled={isSecretaryFileLocked}
              onClick={() => onSelectRole('btc')}
              className={`p-4 rounded-xl font-bold flex flex-col items-center space-y-1.5 transition shadow-lg ${
                isSecretaryFileLocked
                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed shadow-none border border-slate-300'
                  : 'bg-red-600 hover:bg-red-700 text-white cursor-pointer'
              }`}
            >
              <Crown
                className={`w-7 h-7 ${isSecretaryFileLocked ? 'text-slate-400' : 'text-yellow-300'}`}
              />
              <span>Ban Tổ Chức</span>
              {isSecretaryFileLocked && (
                <span className="text-[10px] font-semibold text-slate-500 leading-tight">
                  (Đóng file Thư Ký để mở)
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onSelectRole('secretary')}
              className="bg-blue-600 hover:bg-blue-700 text-white p-4 rounded-xl font-bold flex flex-col items-center space-y-1.5 transition shadow-lg cursor-pointer"
            >
              <Laptop className="w-7 h-7 text-blue-200" />
              <span>Thư Ký Thảm</span>
              <span className="text-[10px] font-medium text-blue-100 leading-tight">
                Xem DS, Sơ đồ &amp; Bấm điểm
              </span>
            </button>
          </div>
        </div>

        {!isDesktopApp && onDownloadSourceCode && (
          <div className="pt-2 border-t border-slate-200 flex justify-center">
            <button
              type="button"
              onClick={onDownloadSourceCode}
              className="text-xs font-bold text-slate-600 hover:text-emerald-700 inline-flex items-center gap-1.5 cursor-pointer py-1 px-3 rounded-lg hover:bg-emerald-50 transition"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Tải Bản Chạy Trực Tiếp Trên Máy (Desktop App .zip)</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

interface SecretaryEmptyScreenProps {
  open: boolean;
  logoSrc: string;
  onOpenLanModal: () => void;
  onImportJson: (file: File) => void;
  onChangeRole: () => void;
}

export const SecretaryEmptyScreen: React.FC<SecretaryEmptyScreenProps> = ({
  open,
  logoSrc,
  onOpenLanModal,
  onImportJson,
  onChangeRole,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Màn hình chờ Thư Ký Thảm"
      className="fixed inset-0 bg-slate-900/90 backdrop-blur-md z-40 flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl p-8 max-w-lg w-full shadow-2xl text-center space-y-6 border-t-4 border-blue-600">
        <div className="p-1 bg-white text-blue-600 rounded-full w-24 h-24 mx-auto flex items-center justify-center overflow-hidden border-2 border-blue-600 shadow-md">
          {logoSrc ? (
            <img src={logoSrc} alt="Logo" className="w-full h-full object-contain" />
          ) : (
            <Laptop className="w-12 h-12 text-blue-600" />
          )}
        </div>
        <div>
          <h2 className="text-2xl font-black text-slate-800">HỆ THỐNG THƯ KÝ THẢM ĐẤU</h2>
          <p className="text-sm text-slate-500 mt-1">
            Đồng bộ dữ liệu từ máy chủ BTC hoặc chọn file dữ liệu (.json) để bắt đầu.
          </p>
        </div>
        <div className="pt-2 flex flex-col gap-3">
          <button
            type="button"
            onClick={onOpenLanModal}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3.5 rounded-xl font-bold shadow-lg inline-flex items-center justify-center space-x-2 transition cursor-pointer"
          >
            <RefreshCw className="w-5 h-5" />
            <span>Kết Nối &amp; Đồng Bộ Với Máy Chủ</span>
          </button>
          <label className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-xl font-bold shadow cursor-pointer inline-flex items-center justify-center space-x-2 transition text-xs">
            <FileUp className="w-4 h-4" />
            <span>Hoặc Chọn File Dữ Liệu (.json)</span>
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportJson(file);
                e.target.value = '';
              }}
            />
          </label>
        </div>
        <div className="border-t pt-4">
          <button
            type="button"
            onClick={onChangeRole}
            className="text-xs text-slate-600 hover:text-red-600 font-bold underline cursor-pointer inline-flex items-center gap-1.5"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Thoát chế độ &amp; chọn lại vai trò / file</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface LanModalProps {
  open: boolean;
  serverIp: string;
  serverTargetUrl: string;
  isConnected: boolean;
  isSecretaryMode: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  onClose: () => void;
  onConnectIp: (ipOrUrl: string) => void;
  onPullFromServer: (ipOrUrl?: string) => void;
  onPushToServer: (ipOrUrl?: string) => void;
}

export const LanModal: React.FC<LanModalProps> = ({
  open,
  serverIp,
  serverTargetUrl,
  isConnected,
  isSecretaryMode,
  isSyncing,
  lastSyncedAt,
  onClose,
  onConnectIp,
  onPullFromServer,
  onPushToServer,
}) => {
  const [ipInput, setIpInput] = useState(serverTargetUrl);

  useEffect(() => {
    if (open) {
      setIpInput(serverTargetUrl);
    }
  }, [open, serverTargetUrl]);

  if (!open) return null;

  const syncedText = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('vi-VN')
    : 'Chưa đồng bộ';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kết nối và đồng bộ máy chủ"
      className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl space-y-4 border-t-4 border-emerald-600 relative">
        <div className="flex justify-between items-center border-b pb-3">
          <h3 className="text-lg font-black text-slate-800 flex items-center gap-2">
            <Network className="w-5 h-5 text-emerald-600" />
            <span>Kết Nối &amp; Đồng Bộ Với Máy Chủ</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại đồng bộ máy chủ"
            className="text-slate-400 hover:text-slate-600 font-bold text-xl cursor-pointer px-2"
          >
            &times;
          </button>
        </div>

        <div className="space-y-4 text-sm">
          {/* CONNECTION STATUS */}
          <div
            className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold ${
              isConnected
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}
          >
            <span>
              {isConnected
                ? `Đã kết nối máy chủ (${serverTargetUrl || 'Máy chủ hiện tại'})`
                : 'Chưa kết nối realtime — vẫn có thể đồng bộ trực tiếp qua IP/URL'}
            </span>
            <span className="text-[11px] font-semibold opacity-80 shrink-0">
              Cập nhật: {syncedText}
            </span>
          </div>

          {!isSecretaryMode && (
            <div className="bg-amber-50 border-2 border-amber-300 p-3 rounded-xl">
              <span className="text-xs font-bold text-amber-800 uppercase">
                IP của máy này (Cung cấp cho máy Thư Ký):
              </span>
              <div className="text-xl font-mono font-black text-red-600 mt-1">{serverIp}</div>
            </div>
          )}

          {/* SERVER IP / URL CONNECT */}
          <div className="bg-blue-50 border-2 border-blue-300 p-3.5 rounded-xl space-y-2">
            <label
              htmlFor="popup-input-server-ip"
              className="block text-xs font-bold text-blue-900 uppercase"
            >
              Địa Chỉ IP hoặc URL Máy Chủ (Ban Tổ Chức):
            </label>
            <div className="flex space-x-2">
              <input
                id="popup-input-server-ip"
                type="text"
                value={ipInput}
                onChange={(e) => setIpInput(e.target.value)}
                placeholder="Để trống = máy chủ hiện tại, hoặc 192.168.1.15"
                className="border-2 border-blue-200 rounded-lg px-3 py-1.5 text-sm font-bold font-mono outline-none flex-1 bg-white text-slate-800"
              />
              <button
                type="button"
                onClick={() => onConnectIp(ipInput.trim())}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs px-3.5 py-1.5 rounded-lg font-bold shadow cursor-pointer shrink-0"
              >
                Kết Nối
              </button>
            </div>
            <p className="text-[11px] text-blue-700">
              Nhập IP LAN (ví dụ: <span className="font-mono font-bold">192.168.1.15</span>) nếu
              chạy trên máy khác trong cùng Wi-Fi, hoặc để trống để đồng bộ với máy chủ đang mở.
            </p>
          </div>

          {/* TWO-WAY SYNC BUTTONS */}
          <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl space-y-2.5">
            <div className="text-xs font-black text-slate-700 uppercase">
              Thao Tác Đồng Bộ Dữ Liệu Với Máy Chủ
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => onPullFromServer(ipInput.trim())}
                className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs px-4 py-2.5 rounded-xl font-bold shadow cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <CloudDownload className="w-4 h-4 shrink-0" />
                <span>{isSyncing ? 'Đang đồng bộ...' : 'Tải Dữ Liệu Từ Máy Chủ'}</span>
              </button>
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => onPushToServer(ipInput.trim())}
                className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs px-4 py-2.5 rounded-xl font-bold shadow cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <CloudUpload className="w-4 h-4 shrink-0" />
                <span>{isSyncing ? 'Đang gửi...' : 'Gửi Điểm Lên Máy Chủ'}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              File Thư Ký vẫn giữ nguyên quyền chỉ xem &amp; bấm điểm sau khi đồng bộ với máy chủ.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
