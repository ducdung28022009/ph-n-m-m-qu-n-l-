import React, { useState } from 'react';
import {
  Copy,
  DatabaseBackup,
  Download,
  FileDown,
  FileSpreadsheet,
  FolderOpen,
  FolderSync,
  HardDrive,
  History,
  Image as ImageIcon,
  Network,
  PlusCircle,
  RotateCcw,
  Save,
  Settings,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BackupSnapshot, ContentGender, ContentItem } from '../types/tournament';
import { downloadContentTemplateExcel } from '../utils/exportHelpers';
import { supportsFileSystemAccess } from '../utils/backupStorage';
import {
  formatContentBirthYearLabel,
  normalizeGender,
  resolveContentMinBirthYear,
} from '../utils/tournamentLogic';

interface SettingsTabProps {
  tournamentTitle: string;
  contents: ContentItem[];
  serverIp: string;
  lastBackupAt: string | null;
  backupState: 'idle' | 'saving' | 'saved' | 'error';
  snapshots: BackupSnapshot[];
  linkedFileName: string | null;
  isDesktopApp?: boolean;
  desktopDataDir?: string;
  onOpenDataFolder?: () => void;
  onUpdateTitle: (newTitle: string) => void;
  onUploadLogo: (file: File) => void;
  onCreateNewTournament: (newTitle: string) => void;
  onExportBackupJson: () => void;
  onExportSecretaryShareJson: () => void;
  onRestoreBackupJson: (file: File) => void;
  onDownloadSourceCode?: () => void;
  onAddContent: (
    name: string,
    category: string,
    gender: ContentGender,
    minBirthYear: number | null
  ) => void;
  onUpdateContentGender?: (contentId: number | string, gender: ContentGender) => void;
  onUpdateContentBirthYear?: (contentId: number | string, minBirthYear: number | null) => void;
  onDeleteContent: (id: number | string) => void;
  onImportContentsExcel: (file: File) => void;
  onConnectIp: (ip: string) => void;
  onCreateManualSnapshot: () => void;
  onRestoreSnapshot: (snap: BackupSnapshot) => void;
  onDownloadSnapshot: (snap: BackupSnapshot) => void;
  onLinkLocalFile: () => void;
  onRefreshSnapshots: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  tournamentTitle,
  contents,
  serverIp,
  lastBackupAt,
  backupState,
  snapshots,
  linkedFileName,
  isDesktopApp = false,
  desktopDataDir = '',
  onOpenDataFolder,
  onUpdateTitle,
  onUploadLogo,
  onCreateNewTournament,
  onExportBackupJson,
  onExportSecretaryShareJson,
  onRestoreBackupJson,
  onDownloadSourceCode,
  onAddContent,
  onUpdateContentGender,
  onUpdateContentBirthYear,
  onDeleteContent,
  onImportContentsExcel,
  onConnectIp,
  onCreateManualSnapshot,
  onRestoreSnapshot,
  onDownloadSnapshot,
  onLinkLocalFile,
  onRefreshSnapshots,
  onNotify,
}) => {
  const [titleDraft, setTitleDraft] = useState(tournamentTitle);
  const [ipDraft, setIpDraft] = useState('');
  const [contentName, setContentName] = useState('');
  const [contentCategory, setContentCategory] = useState('Kumite cá nhân');
  const [contentGender, setContentGender] = useState<'' | ContentGender>('');
  const [genderError, setGenderError] = useState('');
  const [contentBirthYear, setContentBirthYear] = useState<string>('');
  const [showNewTournamentForm, setShowNewTournamentForm] = useState(false);
  const [newTournamentTitle, setNewTournamentTitle] = useState('GIẢI KARATE MỞ RỘNG');

  const currentYear = new Date().getFullYear();

  const handleCopyIp = async () => {
    try {
      await navigator.clipboard.writeText(serverIp);
      onNotify(`Đã sao chép IP: ${serverIp}`, 'success');
    } catch {
      onNotify(`Địa chỉ IP máy chủ: ${serverIp}`, 'info');
    }
  };

  const handleAddContentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = contentName.trim();
    if (!trimmed) {
      onNotify('Vui lòng nhập tên nội dung trước khi bấm thêm!', 'error');
      return;
    }
    if (contentGender !== 'Nam' && contentGender !== 'Nữ') {
      const msg = 'Vui lòng chọn nội dung thi đấu dành cho Nam hoặc Nữ!';
      setGenderError(msg);
      onNotify(msg, 'error');
      return;
    }
    let resolvedBirthYear: number | null = null;
    const rawYear = contentBirthYear.trim();
    if (rawYear !== '') {
      const parsed = parseInt(rawYear, 10);
      if (!Number.isFinite(parsed) || parsed < 1940 || parsed > currentYear) {
        onNotify(`Vui lòng nhập Năm Sinh giới hạn hợp lệ (từ 1940 đến ${currentYear})!`, 'error');
        return;
      }
      resolvedBirthYear = parsed;
    }
    setGenderError('');
    onAddContent(trimmed, contentCategory, contentGender, resolvedBirthYear);
    setContentName('');
    setContentGender('');
    setContentBirthYear('');
  };

  const formatTime = (iso: string | null) => {
    if (!iso) return 'Chưa có';
    try {
      return new Date(iso).toLocaleString('vi-VN');
    } catch {
      return iso;
    }
  };

  const fileSystemSupported = supportsFileSystemAccess();

  return (
    <div className="space-y-6">
      {/* LAN IP & CONNECTION */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-amber-50 border-2 border-amber-300 p-5 rounded-2xl shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-xs font-black text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
              <Network className="w-3.5 h-3.5" />
              <span>Địa chỉ IP Máy Chủ (Ban Tổ Chức)</span>
            </h3>
            <p className="text-xs text-amber-700 mt-0.5">
              Cung cấp số này cho máy Thư Ký kết nối trực tiếp:
            </p>
            <div className="text-2xl font-mono font-black text-red-600 mt-1">{serverIp}</div>
          </div>
          <button
            type="button"
            onClick={handleCopyIp}
            className="mt-4 bg-amber-600 hover:bg-amber-700 text-white text-xs px-4 py-2 rounded-xl font-bold shadow transition self-start cursor-pointer inline-flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Sao chép IP</span>
          </button>
        </div>

        <div className="bg-blue-50 border-2 border-blue-300 p-5 rounded-2xl shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-xs font-black text-blue-800 uppercase tracking-wider">
              Kết Nối Đến Máy Chủ (Dành cho Thư Ký)
            </h3>
            <p className="text-xs text-blue-700 mt-0.5">
              Nhập địa chỉ IP của máy Ban Tổ Chức vào ô dưới đây:
            </p>
            <div className="flex space-x-2 mt-2">
              <input
                type="text"
                aria-label="Nhập địa chỉ IP máy Ban Tổ Chức"
                value={ipDraft}
                onChange={(e) => setIpDraft(e.target.value)}
                placeholder="Ví dụ: 192.168.1.15"
                className="border-2 border-blue-200 rounded-xl px-3 py-2 text-sm font-bold font-mono outline-none flex-1 bg-white text-slate-800"
              />
              <button
                type="button"
                onClick={() => {
                  if (!ipDraft.trim()) {
                    onNotify('Vui lòng nhập địa chỉ IP của máy Ban Tổ Chức!', 'error');
                    return;
                  }
                  onConnectIp(ipDraft.trim());
                }}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs px-4 py-2 rounded-xl font-bold shadow transition cursor-pointer"
              >
                Kết Nối
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* CONTINUOUS AUTO-BACKUP CENTER */}
      <div className="bg-emerald-50/70 border-2 border-emerald-300 p-6 rounded-2xl shadow-sm space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h2 className="text-lg font-black text-emerald-900 flex items-center gap-2">
              <DatabaseBackup className="w-5 h-5 text-emerald-600" />
              <span>Trung Tâm Sao Lưu Tự Động Liên Tục</span>
            </h2>
            <p className="text-xs text-emerald-800 mt-0.5">
              {isDesktopApp
                ? 'Mọi thay đổi đều được sao lưu tức thì trực tiếp vào thư mục dữ liệu trên máy tính.'
                : 'Mọi thay đổi đều được sao lưu tức thì vào trình duyệt (localStorage + IndexedDB) và ổ đĩa máy chủ.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onCreateManualSnapshot}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>Chụp Mốc Sao Lưu Ngay</span>
            </button>
            {isDesktopApp && onOpenDataFolder && (
              <button
                type="button"
                onClick={onOpenDataFolder}
                className="bg-slate-800 hover:bg-slate-900 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
              >
                <FolderOpen className="w-4 h-4 text-amber-300" />
                <span>Mở Thư Mục Dữ Liệu</span>
              </button>
            )}
            {fileSystemSupported && (
              <button
                type="button"
                onClick={onLinkLocalFile}
                className="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
              >
                <FolderSync className="w-4 h-4" />
                <span>
                  {linkedFileName ? `Đang ghi file: ${linkedFileName}` : 'Gắn File Sao Lưu Trên Máy'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onRefreshSnapshots}
              className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 px-3 py-2 rounded-xl text-xs font-bold shadow-sm cursor-pointer inline-flex items-center gap-1"
            >
              <History className="w-3.5 h-3.5" />
              <span>Làm Mới Lịch Sử</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="bg-white border border-emerald-200 rounded-xl p-3 flex items-center gap-3">
            <HardDrive className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <div className="font-bold text-slate-800">Trạng thái sao lưu</div>
              <div className="text-emerald-700 font-semibold">
                {backupState === 'saving'
                  ? 'Đang lưu dữ liệu...'
                  : backupState === 'error'
                  ? 'Lưu cục bộ thành công (chờ đồng bộ máy chủ)'
                  : `Đã lưu tự động (${formatTime(lastBackupAt)})`}
              </div>
            </div>
          </div>
          <div className="bg-white border border-emerald-200 rounded-xl p-3 flex items-center gap-3">
            <History className="w-5 h-5 text-blue-600 shrink-0" />
            <div>
              <div className="font-bold text-slate-800">Mốc khôi phục tự động</div>
              <div className="text-slate-600 font-semibold">
                Đang lưu giữ <span className="text-blue-700 font-black">{snapshots.length}</span>{' '}
                mốc thời gian gần nhất
              </div>
            </div>
          </div>
          <div className="bg-white border border-emerald-200 rounded-xl p-3 flex items-center gap-3">
            <FolderSync className="w-5 h-5 text-amber-600 shrink-0" />
            <div className="min-w-0">
              <div className="font-bold text-slate-800">
                {isDesktopApp ? 'Thư mục dữ liệu trên máy' : 'Sao lưu ra ổ đĩa ngoài'}
              </div>
              <div className="text-slate-600 font-semibold truncate" title={desktopDataDir || undefined}>
                {linkedFileName
                  ? `Tự động ghi vào ${linkedFileName}`
                  : isDesktopApp && desktopDataDir
                  ? desktopDataDir
                  : 'Máy chủ + Trình duyệt đang bật mặc định'}
              </div>
            </div>
          </div>
        </div>

        {/* SNAPSHOT HISTORY TABLE */}
        <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-emerald-100/70 border-b border-emerald-200 flex justify-between items-center">
            <span className="text-xs font-black text-emerald-900 uppercase">
              Lịch Sử Các Bản Sao Lưu Tự Động (Nhấn Khôi Phục Để Quay Lại Mốc Bất Kỳ)
            </span>
          </div>
          <div className="max-h-56 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 sticky top-0 border-b text-slate-600">
                <tr>
                  <th className="p-2.5">Thời Gian</th>
                  <th className="p-2.5">Lý Do / Sự Kiện</th>
                  <th className="p-2.5">Tóm Tắt Dữ Liệu</th>
                  <th className="p-2.5 text-center">Nguồn</th>
                  <th className="p-2.5 text-right">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {snapshots.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-4 text-center text-slate-400 italic">
                      Chưa có mốc sao lưu nào. Mọi thao tác mới sẽ tự động tạo mốc sao lưu tại đây.
                    </td>
                  </tr>
                ) : (
                  snapshots.map((snap) => (
                    <tr key={snap.id} className="hover:bg-slate-50">
                      <td className="p-2.5 font-mono font-semibold text-slate-700 whitespace-nowrap">
                        {formatTime(snap.createdAt)}
                      </td>
                      <td className="p-2.5 font-bold text-slate-800">{snap.reason}</td>
                      <td className="p-2.5 text-slate-600">
                        {snap.summary.contentsCount} ND • {snap.summary.athletesCount} VĐV •{' '}
                        {snap.summary.teamsCount} Đội • {snap.summary.matchesCount} Nhánh •{' '}
                        {snap.summary.resultsCount} KQ
                      </td>
                      <td className="p-2.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            snap.source === 'server'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {snap.source === 'server' ? 'Máy chủ' : 'Trình duyệt'}
                        </span>
                      </td>
                      <td className="p-2.5 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => onRestoreSnapshot(snap)}
                          className="bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 rounded font-bold text-[11px] cursor-pointer inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Khôi Phục</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownloadSnapshot(snap)}
                          aria-label={`Tải file sao lưu ${snap.reason}`}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 px-2 py-1 rounded font-bold text-[11px] cursor-pointer inline-flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          <span>Tải</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* TOURNAMENT INFO & LOGO */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center">
          <Settings className="w-5 h-5 text-red-600 mr-2" />
          <span>Thông Tin Giải Đấu &amp; Logo</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-end">
          <div>
            <label
              htmlFor="tournament-title-input"
              className="block text-sm font-medium text-slate-600 mb-1"
            >
              Tên Giải Đấu Chính Thức
            </label>
            <div className="flex space-x-2">
              <input
                id="tournament-title-input"
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="w-full border rounded-lg px-3 py-2 outline-none text-sm bg-white text-slate-800 font-bold"
              />
              <button
                type="button"
                onClick={() => {
                  if (titleDraft.trim()) onUpdateTitle(titleDraft.trim());
                }}
                className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-sm font-bold shadow cursor-pointer shrink-0"
              >
                Đổi Tên
              </button>
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-600 mb-1">
              Cập nhật Logo Giải Đấu
            </span>
            <label className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-bold shadow cursor-pointer inline-flex items-center space-x-2 w-full justify-center">
              <ImageIcon className="w-4 h-4" />
              <span>Tải Ảnh Logo Mới (PNG/JPG)</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadLogo(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="md:col-span-2 pt-3 border-t border-slate-200 flex flex-wrap gap-3 items-center">
            <button
              type="button"
              onClick={() => setShowNewTournamentForm((v) => !v)}
              className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Tạo Giải Đấu Mới</span>
            </button>
            <button
              type="button"
              onClick={onExportBackupJson}
              className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>Sao Lưu Toàn Bộ (Backup JSON)</span>
            </button>
            <button
              type="button"
              onClick={onExportSecretaryShareJson}
              title="Máy khác mở file này sẽ chỉ vào chế độ Thư Ký (xem danh sách, sơ đồ và bấm điểm)"
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
            >
              <Share2 className="w-4 h-4" />
              <span>Chia Sẻ File Thư Ký (.json)</span>
            </button>
            <label className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-lg text-sm font-bold shadow cursor-pointer border border-slate-300 inline-flex items-center gap-1.5">
              <Upload className="w-4 h-4" />
              <span>Khôi Phục Dữ Liệu (Restore)</span>
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onRestoreBackupJson(file);
                  e.target.value = '';
                }}
              />
            </label>
            {!isDesktopApp && onDownloadSourceCode && (
              <button
                type="button"
                onClick={onDownloadSourceCode}
                title="Tải toàn bộ gói cài đặt để chạy trực tiếp như phần mềm máy tính (không qua trình duyệt)"
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
              >
                <FileDown className="w-4 h-4" />
                <span>Tải App Máy Tính (.zip)</span>
              </button>
            )}
          </div>

          {showNewTournamentForm && (
            <div className="md:col-span-2 bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold text-amber-900">
                Giải hiện tại sẽ được sao lưu an toàn trước khi tạo mới. Tên giải mới:
              </span>
              <input
                type="text"
                aria-label="Tên giải đấu mới"
                value={newTournamentTitle}
                onChange={(e) => setNewTournamentTitle(e.target.value)}
                className="border rounded-lg px-3 py-1.5 text-sm font-bold bg-white text-slate-800 flex-1 min-w-[200px]"
              />
              <button
                type="button"
                onClick={() => {
                  onCreateNewTournament(newTournamentTitle.trim() || 'GIẢI KARATE MỞ RỘNG');
                  setTitleDraft(newTournamentTitle.trim() || 'GIẢI KARATE MỞ RỘNG');
                  setShowNewTournamentForm(false);
                }}
                className="bg-red-600 hover:bg-red-700 text-white px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
              >
                Xác Nhận Tạo Mới
              </button>
              <button
                type="button"
                onClick={() => setShowNewTournamentForm(false)}
                className="bg-white border border-slate-300 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ADD CONTENT */}
      <form
        onSubmit={handleAddContentSubmit}
        className="bg-white p-6 rounded-xl shadow-sm border border-slate-200"
      >
        <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <PlusCircle className="w-5 h-5 text-red-600" />
            <span>Thêm Hạng Cân / Nội Dung Thi Đấu</span>
          </h2>
          <div className="flex space-x-2">
            <button
              type="button"
              onClick={downloadContentTemplateExcel}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-lg text-xs font-bold shadow border border-slate-300 cursor-pointer inline-flex items-center gap-1"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Tải Mẫu Excel Nội Dung</span>
            </button>
            <label className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Import Excel Nội Dung</span>
              <input
                type="file"
                accept=".xlsx, .xls"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportContentsExcel(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-5">
            <label
              htmlFor="content-name-input"
              className="block text-sm font-bold text-slate-700 mb-1"
            >
              Tên Nội Dung <span className="text-red-600">*</span>
            </label>
            <input
              id="content-name-input"
              type="text"
              value={contentName}
              onChange={(e) => setContentName(e.target.value)}
              placeholder="Ví dụ: Kumite cá nhân -55kg"
              className="w-full border-2 border-red-400 rounded-lg px-3 py-2 outline-none text-sm bg-white text-slate-900 font-bold focus:border-red-600 shadow-sm"
            />
          </div>
          <div className="md:col-span-4">
            <label
              htmlFor="content-category-select"
              className="block text-sm font-bold text-slate-700 mb-1"
            >
              Hình Thức
            </label>
            <select
              id="content-category-select"
              value={contentCategory}
              onChange={(e) => setContentCategory(e.target.value)}
              className="w-full border-2 border-slate-300 rounded-lg px-3 py-2 outline-none text-sm font-bold bg-white text-slate-900 focus:border-red-600"
            >
              <option value="Kumite cá nhân">Kumite cá nhân</option>
              <option value="Kumite đồng đội">Kumite đồng đội</option>
              <option value="Kata cá nhân">Kata cá nhân</option>
              <option value="Kata đồng đội">Kata đồng đội</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label
              htmlFor="content-gender-select"
              className="block text-sm font-bold text-slate-700 mb-1"
            >
              Giới Tính Nội Dung <span className="text-red-600">*</span>
            </label>
            <select
              id="content-gender-select"
              aria-label="Giới tính nội dung (Bắt buộc)"
              value={contentGender}
              onChange={(e) => {
                const val = e.target.value as '' | ContentGender;
                setContentGender(val);
                if (val === 'Nam' || val === 'Nữ') setGenderError('');
              }}
              className={`w-full border-2 rounded-lg px-3 py-2 outline-none text-sm font-bold bg-white focus:border-red-600 ${
                genderError
                  ? 'border-red-500 text-red-700 bg-red-50'
                  : contentGender === 'Nam'
                  ? 'border-blue-400 text-blue-700'
                  : contentGender === 'Nữ'
                  ? 'border-pink-400 text-pink-700'
                  : 'border-amber-400 text-slate-700'
              }`}
            >
              <option value="">-- Chọn Nam / Nữ * --</option>
              <option value="Nam">Nam</option>
              <option value="Nữ">Nữ</option>
            </select>
            {genderError && (
              <p
                data-testid="content-gender-error"
                role="alert"
                className="text-[11px] font-bold text-red-600 mt-1"
              >
                {genderError}
              </p>
            )}
          </div>
          <div className="md:col-span-8">
            <label
              htmlFor="content-birth-year-input"
              className="block text-sm font-bold text-slate-700 mb-1"
            >
              Lứa Tuổi (Nhập Năm Sinh)
            </label>
            <input
              id="content-birth-year-input"
              type="number"
              min={1940}
              max={currentYear}
              aria-label="Năm sinh giới hạn của nội dung"
              value={contentBirthYear}
              onChange={(e) => setContentBirthYear(e.target.value)}
              placeholder="VD: 2011 (để trống = mọi lứa tuổi)"
              className="w-full border-2 border-slate-300 rounded-lg px-3 py-2 outline-none text-sm font-bold bg-white text-slate-900 focus:border-red-600"
            />
            <p className="text-[11px] font-semibold text-slate-500 mt-1">
              {contentBirthYear.trim() && Number(contentBirthYear) >= 1940
                ? `Từ ${contentBirthYear.trim()} trở lại đây (≤ ${currentYear - Number(contentBirthYear)} tuổi)`
                : 'Để trống = Không giới hạn lứa tuổi'}
            </p>
          </div>
          <div className="md:col-span-4 md:pt-6">
            <button
              type="submit"
              className="w-full bg-red-600 text-white font-black py-2.5 rounded-lg hover:bg-red-700 text-sm shadow cursor-pointer uppercase transition active:scale-95"
            >
              Thêm Nội Dung
            </button>
          </div>
        </div>
      </form>

      {/* CONTENT LIST */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <h2 className="text-lg font-bold text-slate-800 mb-4">
          Danh Sách Nội Dung Thi Đấu ({contents.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="p-3">STT</th>
                <th className="p-3">Tên Nội Dung</th>
                <th className="p-3">Hình Thức</th>
                <th className="p-3">Giới Tính</th>
                <th className="p-3">Lứa Tuổi (Năm Sinh)</th>
                <th className="p-3">Thảm</th>
                <th className="p-3 text-center">Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y text-slate-700 font-semibold">
              {contents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-400 italic">
                    Chưa có nội dung thi đấu nào.
                  </td>
                </tr>
              ) : (
                contents.map((c, idx) => {
                  const resolvedBirthYear = resolveContentMinBirthYear(c, currentYear);
                  const resolvedGender = normalizeGender(c.gender);
                  return (
                  <tr key={String(c.id)} className="border-b">
                    <td className="p-3">{idx + 1}</td>
                    <td className="p-3 font-bold">{c.name}</td>
                    <td className="p-3">{c.category}</td>
                    <td className="p-3">
                      {onUpdateContentGender ? (
                        <select
                          aria-label={`Giới tính nội dung ${c.name}`}
                          value={resolvedGender || ''}
                          onChange={(e) => {
                            const nextG = normalizeGender(e.target.value);
                            if (nextG) onUpdateContentGender(c.id, nextG);
                          }}
                          className={`text-xs border rounded px-2 py-1 font-bold outline-none cursor-pointer ${
                            resolvedGender === 'Nam'
                              ? 'bg-blue-50 border-blue-300 text-blue-700'
                              : resolvedGender === 'Nữ'
                              ? 'bg-pink-50 border-pink-300 text-pink-700'
                              : 'bg-amber-50 border-amber-400 text-amber-800'
                          }`}
                        >
                          {!resolvedGender && <option value="">-- Chọn --</option>}
                          <option value="Nam">Nam</option>
                          <option value="Nữ">Nữ</option>
                        </select>
                      ) : resolvedGender ? (
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-bold ${
                            resolvedGender === 'Nam'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-pink-100 text-pink-700'
                          }`}
                        >
                          {resolvedGender}
                        </span>
                      ) : (
                        <span className="text-xs text-amber-700 font-bold">Chưa chọn</span>
                      )}
                    </td>
                    <td className="p-3">
                      {onUpdateContentBirthYear ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <input
                            type="number"
                            min={1940}
                            max={currentYear}
                            aria-label={`Năm sinh giới hạn nội dung ${c.name}`}
                            value={resolvedBirthYear ? String(resolvedBirthYear) : ''}
                            placeholder="Mọi lứa tuổi"
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              if (raw === '') {
                                onUpdateContentBirthYear(c.id, null);
                                return;
                              }
                              const val = parseInt(raw, 10);
                              if (Number.isFinite(val) && val >= 1940 && val <= currentYear) {
                                onUpdateContentBirthYear(c.id, val);
                              }
                            }}
                            className={`w-28 text-xs border rounded px-2 py-1 font-bold outline-none ${
                              resolvedBirthYear
                                ? 'bg-amber-50 border-amber-300 text-amber-900'
                                : 'bg-slate-50 border-slate-200 text-slate-600'
                            }`}
                          />
                          {resolvedBirthYear && (
                            <>
                              <span className="text-[11px] font-bold text-amber-800">
                                ({formatContentBirthYearLabel(c, currentYear)})
                              </span>
                              <button
                                type="button"
                                onClick={() => onUpdateContentBirthYear(c.id, null)}
                                title="Bỏ giới hạn năm sinh"
                                className="text-[11px] text-slate-500 hover:text-red-600 font-bold px-1.5 py-0.5 rounded border border-slate-200 cursor-pointer"
                              >
                                Bỏ
                              </button>
                            </>
                          )}
                        </div>
                      ) : resolvedBirthYear ? (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-bold">
                          {formatContentBirthYearLabel(c, currentYear)}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">Mọi lứa tuổi</span>
                      )}
                    </td>
                    <td className="p-3">{c.mat || 'Thảm 1'}</td>
                    <td className="p-3 text-center">
                      <button
                        type="button"
                        aria-label={`Xóa nội dung ${c.name}`}
                        onClick={() => onDeleteContent(c.id)}
                        className="text-red-600 hover:text-red-800 cursor-pointer p-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
