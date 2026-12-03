import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  Search,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import type { Athlete, ContentItem, Team } from '../types/tournament';
import {
  checkAthleteAgeEligibility,
  checkAthleteGenderEligibility,
  formatContentBirthYearLabel,
  getContentRoster,
  resolveContentGender,
  resolveContentMinBirthYear,
} from '../utils/tournamentLogic';
import {
  exportContentRostersPdf,
  exportContentRostersToExcel,
} from '../utils/exportHelpers';
import { VietnamFlagIcon } from './VietnamFlagIcon';

interface ContentListsTabProps {
  tournamentTitle: string;
  contents: ContentItem[];
  athletes: Athlete[];
  teams: Team[];
  canEdit?: boolean;
  onDeleteContent?: (id: number | string) => void;
  onDeleteAthlete?: (id: number | string) => void;
  onDeleteTeam?: (id: number | string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const ContentListsTab: React.FC<ContentListsTabProps> = ({
  tournamentTitle,
  contents,
  athletes,
  teams,
  canEdit = true,
  onDeleteContent,
  onDeleteAthlete,
  onDeleteTeam,
  onNotify,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [matFilter, setMatFilter] = useState('ALL');
  const [activeContentKey, setActiveContentKey] = useState<string | null>(() =>
    contents[0] ? String(contents[0].id) : null
  );
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    contents.forEach((c) => {
      initial[String(c.id)] = true;
    });
    return initial;
  });
  const seenIdsRef = useRef<Set<string>>(new Set(contents.map((c) => String(c.id))));
  const [exportingMode, setExportingMode] = useState<string | null>(null);

  useEffect(() => {
    setCheckedMap((prev) => {
      let changed = false;
      const next = { ...prev };
      contents.forEach((c) => {
        const key = String(c.id);
        if (!seenIdsRef.current.has(key)) {
          seenIdsRef.current.add(key);
          next[key] = true;
          changed = true;
        }
      });
      return changed ? next : prev;
    });

    if (contents.length === 0) {
      setActiveContentKey(null);
    } else if (!contents.some((c) => String(c.id) === activeContentKey)) {
      setActiveContentKey(String(contents[0].id));
    }
  }, [contents, activeContentKey]);

  const rostersById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getContentRoster>>();
    contents.forEach((c) => {
      map.set(String(c.id), getContentRoster(c, athletes, teams));
    });
    return map;
  }, [contents, athletes, teams]);

  const matOptions = useMemo(() => {
    const set = new Set<string>(['Thảm 1', 'Thảm 2', 'Thảm 3']);
    contents.forEach((c) => {
      if (c.mat) set.add(c.mat);
    });
    return Array.from(set);
  }, [contents]);

  const filteredContents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return contents.filter((c) => {
      if (matFilter !== 'ALL' && (c.mat || 'Thảm 1') !== matFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.category || '').toLowerCase().includes(q) ||
        (c.mat || '').toLowerCase().includes(q)
      );
    });
  }, [contents, searchTerm, matFilter]);

  const checkedContents = useMemo(
    () => contents.filter((c) => checkedMap[String(c.id)]),
    [contents, checkedMap]
  );

  const activeContent = useMemo(
    () =>
      contents.find((c) => String(c.id) === activeContentKey) ??
      filteredContents[0] ??
      contents[0] ??
      null,
    [contents, filteredContents, activeContentKey]
  );

  const activeRoster = activeContent ? rostersById.get(String(activeContent.id)) ?? null : null;

  const toggleChecked = (idKey: string) => {
    setCheckedMap((prev) => ({
      ...prev,
      [idKey]: !prev[idKey],
    }));
  };

  const handleSelectAllFiltered = () => {
    setCheckedMap((prev) => {
      const next = { ...prev };
      filteredContents.forEach((c) => {
        next[String(c.id)] = true;
      });
      return next;
    });
  };

  const handleDeselectAllFiltered = () => {
    setCheckedMap((prev) => {
      const next = { ...prev };
      filteredContents.forEach((c) => {
        next[String(c.id)] = false;
      });
      return next;
    });
  };

  const handleExportExcel = (targetContents: ContentItem[], mode: 'selected' | 'all' | 'single') => {
    if (targetContents.length === 0) {
      onNotify('Vui lòng chọn ít nhất 1 nội dung để xuất Excel!', 'error');
      return;
    }
    try {
      const filename =
        mode === 'all'
          ? 'Danh_Sach_VDV_Tat_Ca_Noi_Dung.xlsx'
          : mode === 'single'
          ? `Danh_Sach_VDV_${targetContents[0].name.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40)}.xlsx`
          : 'Danh_Sach_VDV_Noi_Dung_Da_Chon.xlsx';
      exportContentRostersToExcel(targetContents, athletes, teams, filename);
      onNotify(`Đã xuất Excel danh sách ${targetContents.length} nội dung!`, 'success');
    } catch {
      onNotify('Không thể xuất file Excel. Vui lòng thử lại.', 'error');
    }
  };

  const handleExportPdf = async (
    targetContents: ContentItem[],
    mode: 'selected' | 'all' | 'single'
  ) => {
    if (targetContents.length === 0) {
      onNotify('Vui lòng chọn ít nhất 1 nội dung để xuất PDF!', 'error');
      return;
    }
    setExportingMode(mode);
    try {
      const heading =
        mode === 'all'
          ? 'DANH SÁCH VĐV TẤT CẢ NỘI DUNG THI ĐẤU'
          : mode === 'single'
          ? `DANH SÁCH VĐV NỘI DUNG: ${targetContents[0].name}`
          : 'DANH SÁCH VĐV CÁC NỘI DUNG ĐÃ CHỌN';
      const filename =
        mode === 'all'
          ? 'Danh_Sach_VDV_Tat_Ca_Noi_Dung.pdf'
          : mode === 'single'
          ? `Danh_Sach_VDV_${targetContents[0].name.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40)}.pdf`
          : 'Danh_Sach_VDV_Noi_Dung_Da_Chon.pdf';
      await exportContentRostersPdf(
        tournamentTitle,
        targetContents,
        athletes,
        teams,
        heading,
        filename
      );
      onNotify(`Đã xuất PDF danh sách ${targetContents.length} nội dung!`, 'success');
    } catch {
      onNotify('Không thể xuất file PDF. Vui lòng thử lại.', 'error');
    } finally {
      setExportingMode(null);
    }
  };

  const activeGenderSummary = useMemo(() => {
    if (!activeRoster || activeRoster.isTeam) return null;
    let male = 0;
    let female = 0;
    activeRoster.athletes.forEach((a) => {
      if ((a.gender || '').trim().toLowerCase() === 'nam') male++;
      else female++;
    });
    return { male, female };
  }, [activeRoster]);

  return (
    <div className="space-y-5">
      {/* TOP HEADER & EXPORT BAR */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <ClipboardList className="w-6 h-6 text-red-600 shrink-0" />
            <h2 className="text-lg font-extrabold text-slate-800 uppercase tracking-wide">
              Danh Sách VĐV Theo Từng Nội Dung
            </h2>
            <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-red-50 text-red-700 border border-red-200 whitespace-nowrap">
              Đã chọn {checkedContents.length} / {contents.length} nội dung
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Nhấp vào bất kỳ nội dung nào để xem toàn bộ danh sách VĐV / Đội đăng ký, hoặc tích chọn nhiều nội dung để xuất file.
          </p>
        </div>

        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={Boolean(exportingMode)}
            onClick={() => handleExportExcel(checkedContents, 'selected')}
            className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold px-3 py-2 rounded-lg text-xs transition shadow-sm cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Xuất Excel Đã Chọn ({checkedContents.length})</span>
          </button>

          <button
            type="button"
            disabled={Boolean(exportingMode)}
            onClick={() => handleExportPdf(checkedContents, 'selected')}
            className="bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold px-3 py-2 rounded-lg text-xs transition shadow-sm cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileText className="w-4 h-4" />
            <span>
              {exportingMode === 'selected'
                ? 'Đang xuất PDF...'
                : `Xuất PDF Đã Chọn (${checkedContents.length})`}
            </span>
          </button>

          <button
            type="button"
            disabled={Boolean(exportingMode)}
            onClick={() => handleExportExcel(contents, 'all')}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold px-3 py-2 rounded-lg text-xs transition shadow-sm cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Xuất Excel Tất Cả</span>
          </button>

          <button
            type="button"
            disabled={Boolean(exportingMode)}
            onClick={() => handleExportPdf(contents, 'all')}
            className="bg-slate-800 hover:bg-slate-900 disabled:opacity-60 text-white font-bold px-3 py-2 rounded-lg text-xs transition shadow-sm cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileText className="w-4 h-4" />
            <span>
              {exportingMode === 'all' ? 'Đang xuất PDF...' : 'Xuất PDF Tất Cả'}
            </span>
          </button>
        </div>
      </div>

      {/* MASTER-DETAIL WORKSPACE */}
      {contents.length === 0 ? (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-12 text-center">
          <ClipboardList className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-700">
            Chưa có nội dung thi đấu nào
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Vui lòng vào mục 1. Cài đặt để thêm nội dung hoặc import danh sách từ Excel.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT PANEL: ALL CONTENTS */}
          <section
            aria-label="Danh sách các nội dung thi đấu"
            className="lg:col-span-5 bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col"
          >
            <div className="p-4 border-b border-slate-200 bg-slate-50 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-slate-800 uppercase">
                  Tất Cả Nội Dung ({filteredContents.length}/{contents.length})
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSelectAllFiltered}
                    className="text-[11px] font-bold px-2.5 py-1 rounded bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1"
                  >
                    <CheckSquare className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Chọn tất cả</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDeselectAllFiltered}
                    className="text-[11px] font-bold px-2.5 py-1 rounded bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1"
                  >
                    <Square className="w-3.5 h-3.5 text-slate-400" />
                    <span>Bỏ chọn</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Tìm kiếm nội dung"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Tìm kiếm nội dung..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-red-500"
                  />
                </div>
                <select
                  aria-label="Lọc theo thảm"
                  value={matFilter}
                  onChange={(e) => setMatFilter(e.target.value)}
                  className="px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:border-red-500"
                >
                  <option value="ALL">Tất cả thảm</option>
                  {matOptions.map((mat) => (
                    <option key={mat} value={mat}>
                      {mat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
              {filteredContents.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 italic">
                  Không tìm thấy nội dung phù hợp với từ khóa.
                </div>
              ) : (
                filteredContents.map((c, idx) => {
                  const idKey = String(c.id);
                  const roster = rostersById.get(idKey);
                  const count = roster?.totalCount ?? 0;
                  const isTeam = roster?.isTeam ?? false;
                  const isActive = activeContent ? String(activeContent.id) === idKey : false;
                  const isChecked = Boolean(checkedMap[idKey]);

                  return (
                    <div
                      key={idKey}
                      data-testid="content-list-item"
                      className={`flex items-center gap-3 px-4 py-3 transition ${
                        isActive
                          ? 'bg-red-50/90 border-l-4 border-l-red-600'
                          : 'hover:bg-slate-50 border-l-4 border-l-transparent'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleChecked(idKey)}
                        aria-label={`Chọn xuất ${c.name}`}
                        className="w-4 h-4 accent-red-600 rounded cursor-pointer shrink-0"
                      />

                      <button
                        type="button"
                        onClick={() => setActiveContentKey(idKey)}
                        aria-pressed={isActive}
                        className="flex-1 text-left cursor-pointer min-w-0 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-bold truncate ${
                              isActive ? 'text-red-700' : 'text-slate-800'
                            }`}
                          >
                            {idx + 1}. {c.name}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-slate-600">
                              {c.category}
                            </span>
                            {resolveContentGender(c) && (
                              <>
                                <span>•</span>
                                <span
                                  className={`font-bold px-1.5 py-0.5 rounded text-[10px] ${
                                    resolveContentGender(c) === 'Nam'
                                      ? 'bg-blue-100 text-blue-700'
                                      : 'bg-pink-100 text-pink-700'
                                  }`}
                                >
                                  {resolveContentGender(c)}
                                </span>
                              </>
                            )}
                            <span>•</span>
                            <span className="font-semibold text-blue-700">
                              {c.mat || 'Thảm 1'}
                            </span>
                            {resolveContentMinBirthYear(c) && (
                              <>
                                <span>•</span>
                                <span className="font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded text-[10px]">
                                  {formatContentBirthYearLabel(c, undefined, true)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <span
                          className={`shrink-0 text-xs font-extrabold px-2.5 py-1 rounded-md border ${
                            count === 0
                              ? 'bg-slate-100 text-slate-400 border-slate-200'
                              : isTeam
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {count} {isTeam ? 'Đội' : 'VĐV'}
                        </span>
                      </button>

                      {canEdit && onDeleteContent && (
                        <button
                          type="button"
                          aria-label={`Xóa nội dung ${c.name}`}
                          title={`Xóa nội dung ${c.name}`}
                          onClick={() => onDeleteContent(c.id)}
                          className="p-1.5 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-100 transition cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* RIGHT PANEL: ACTIVE CONTENT FULL ROSTER */}
          <section
            aria-label="Danh sách vận động viên của nội dung đang chọn"
            className="lg:col-span-7 bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden"
          >
            {activeRoster ? (
              <>
                <div className="p-5 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-extrabold uppercase px-2 py-0.5 rounded bg-red-600 text-white">
                        {activeRoster.content.mat || 'Thảm 1'}
                      </span>
                      <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                        {activeRoster.content.category}
                      </span>
                      {resolveContentGender(activeRoster.content) && (
                        <span
                          className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded ${
                            resolveContentGender(activeRoster.content) === 'Nam'
                              ? 'bg-blue-100 text-blue-800 border border-blue-300'
                              : 'bg-pink-100 text-pink-800 border border-pink-300'
                          }`}
                        >
                          {resolveContentGender(activeRoster.content)}
                        </span>
                      )}
                      <span
                        className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded ${
                          resolveContentMinBirthYear(activeRoster.content)
                            ? 'bg-amber-100 text-amber-800 border border-amber-300'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {formatContentBirthYearLabel(activeRoster.content)}
                      </span>
                    </div>
                    <h3 className="text-lg font-extrabold text-slate-900 mt-1.5">
                      {activeRoster.content.name}
                    </h3>
                    <div className="text-xs text-slate-600 font-semibold mt-1 flex items-center gap-3 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-red-600" />
                        Tổng số:{' '}
                        <strong className="text-slate-900">
                          {activeRoster.totalCount}{' '}
                          {activeRoster.isTeam ? 'Đội' : 'VĐV'}
                        </strong>
                      </span>
                      {activeGenderSummary && (
                        <span>
                          (Nam:{' '}
                          <strong className="text-blue-700">
                            {activeGenderSummary.male}
                          </strong>{' '}
                          | Nữ:{' '}
                          <strong className="text-pink-600">
                            {activeGenderSummary.female}
                          </strong>
                          )
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      disabled={Boolean(exportingMode)}
                      onClick={() =>
                        handleExportExcel([activeRoster.content], 'single')
                      }
                      className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold px-3 py-1.5 rounded-lg text-xs transition shadow-sm cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Xuất Excel</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(exportingMode)}
                      onClick={() =>
                        handleExportPdf([activeRoster.content], 'single')
                      }
                      className="bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold px-3 py-1.5 rounded-lg text-xs transition shadow-sm cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>
                        {exportingMode === 'single' ? 'Đang xuất...' : 'Xuất PDF'}
                      </span>
                    </button>
                    {canEdit && onDeleteContent && (
                      <button
                        type="button"
                        onClick={() => onDeleteContent(activeRoster.content.id)}
                        className="bg-white hover:bg-red-50 text-red-600 border border-red-300 font-bold px-3 py-1.5 rounded-lg text-xs transition shadow-sm cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa Nội Dung</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  {activeRoster.isTeam ? (
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-100 text-slate-600 uppercase border-b border-slate-200 text-xs">
                          <th className="py-3 px-4 w-14 text-center">STT</th>
                          <th className="py-3 px-4">Tên Đội / Đơn Vị</th>
                          <th className="py-3 px-4">Thành Viên Chính Thức</th>
                          <th className="py-3 px-4">Thành Viên Dự Bị</th>
                          {canEdit && onDeleteTeam && (
                            <th className="py-3 px-3 w-16 text-center">Xóa</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeRoster.teams.length === 0 ? (
                          <tr>
                            <td
                              colSpan={canEdit && onDeleteTeam ? 5 : 4}
                              className="py-10 text-center text-slate-400 italic text-xs"
                            >
                              Chưa có đội nào đăng ký ở nội dung này.
                            </td>
                          </tr>
                        ) : (
                          activeRoster.teams.map((t, idx) => (
                            <tr key={t.id} className="hover:bg-slate-50">
                              <td className="py-3 px-4 text-center font-bold text-slate-500 text-xs">
                                {idx + 1}
                              </td>
                              <td className="py-3 px-4 font-extrabold text-slate-900 text-base">
                                <div className="inline-flex items-center gap-2.5">
                                  <VietnamFlagIcon className="w-5 h-3.5" />
                                  <span>{t.unit}</span>
                                </div>
                              </td>
                              <td className="py-3 px-4 text-slate-700 font-semibold">
                                {(t.mainMembers || []).join(', ') || '---'}
                              </td>
                              <td className="py-3 px-4 text-slate-500 text-xs">
                                {(t.subMembers || []).join(', ') || '---'}
                              </td>
                              {canEdit && onDeleteTeam && (
                                <td className="py-3 px-3 text-center">
                                  <button
                                    type="button"
                                    aria-label={`Xóa đội ${t.unit}`}
                                    onClick={() => onDeleteTeam(t.id)}
                                    className="text-red-600 hover:text-red-800 hover:bg-red-50 p-1.5 rounded-lg cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-100 text-slate-600 uppercase border-b border-slate-200 text-xs">
                          <th className="py-3 px-3 w-12 text-center">STT</th>
                          <th className="py-3 px-4">Họ và Tên</th>
                          <th className="py-3 px-3 text-center">Năm Sinh</th>
                          <th className="py-3 px-3 text-center">Giới Tính</th>
                          <th className="py-3 px-3 text-center">Cân Nặng</th>
                          <th className="py-3 px-4">Đơn Vị / CLB</th>
                          {canEdit && onDeleteAthlete && (
                            <th className="py-3 px-3 w-14 text-center">Xóa</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeRoster.athletes.length === 0 ? (
                          <tr>
                            <td
                              colSpan={canEdit && onDeleteAthlete ? 7 : 6}
                              className="py-10 text-center text-slate-400 italic text-xs"
                            >
                              Chưa có VĐV nào đăng ký ở nội dung này.
                            </td>
                          </tr>
                        ) : (
                          activeRoster.athletes.map((a, idx) => {
                            const ageCheck = checkAthleteAgeEligibility(
                              a.dob,
                              resolveContentMinBirthYear(activeRoster.content)
                            );
                            const genderCheck = checkAthleteGenderEligibility(
                              a.gender,
                              resolveContentGender(activeRoster.content)
                            );
                            const hasViolation = !ageCheck.valid || !genderCheck.valid;
                            return (
                              <tr
                                key={a.id}
                                className={`hover:bg-slate-50 ${
                                  hasViolation ? 'bg-red-50/80' : ''
                                }`}
                              >
                                <td className="py-3 px-3 text-center font-bold text-slate-500 text-xs">
                                  {idx + 1}
                                </td>
                                <td className="py-3 px-4 font-extrabold text-slate-900 text-base">
                                  <div className="inline-flex items-center gap-2.5">
                                    <VietnamFlagIcon className="w-5 h-3.5" />
                                    <span>{a.name}</span>
                                  </div>
                                  {!genderCheck.valid && (
                                    <div className="text-[11px] text-red-600 font-bold mt-0.5 inline-flex items-center gap-1 ml-2">
                                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                      <span>Sai giới tính</span>
                                    </div>
                                  )}
                                  {!ageCheck.valid && (
                                    <div className="text-[11px] text-red-600 font-bold mt-0.5 inline-flex items-center gap-1 ml-2">
                                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                      <span>Quá tuổi quy định</span>
                                    </div>
                                  )}
                                </td>
                                <td className="py-3 px-3 text-center text-slate-700 font-semibold">
                                  {a.dob || '---'}
                                </td>
                                <td className="py-3 px-3 text-center font-bold text-xs">
                                  <span
                                    className={
                                      (a.gender || '').trim().toLowerCase() === 'nam'
                                        ? 'text-blue-600'
                                        : 'text-pink-600'
                                    }
                                  >
                                    {a.gender || '---'}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-center text-slate-700 font-semibold text-xs">
                                  {a.weight ? `${a.weight} kg` : '---'}
                                </td>
                                <td className="py-3 px-4 font-bold text-slate-700 text-sm">
                                  {a.club || 'Tự do'}
                                </td>
                                {canEdit && onDeleteAthlete && (
                                  <td className="py-3 px-3 text-center">
                                    <button
                                      type="button"
                                      aria-label={`Xóa VĐV ${a.name}`}
                                      onClick={() => onDeleteAthlete(a.id)}
                                      className="text-red-600 hover:text-red-800 hover:bg-red-50 p-1.5 rounded-lg cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </td>
                                )}
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            ) : (
              <div className="p-10 text-center text-xs text-slate-400 italic">
                Chọn một nội dung bên trái để xem danh sách VĐV.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
