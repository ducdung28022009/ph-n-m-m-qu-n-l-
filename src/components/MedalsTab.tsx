import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  FileDown,
  FileSpreadsheet,
  Save,
  Trophy,
} from 'lucide-react';
import type { AppData, Participant } from '../types/tournament';
import {
  computeMedalTable,
  getCompletedContentNamesForDate,
  getLocalDateKey,
  getParticipantLabel,
} from '../utils/tournamentLogic';
import {
  exportMedalStandingsPdf,
  exportSelectedContentResultsToExcel,
  exportSelectedResultsPdf,
} from '../utils/exportHelpers';
import { VietnamFlagIcon } from './VietnamFlagIcon';

function renderParticipantCell(p?: Participant | null, fallback = '---') {
  const label = getParticipantLabel(p);
  if (!label) return fallback;
  const club = p?.club && p.club !== label ? p.club : '';
  return (
    <div className="inline-flex flex-col items-center">
      <span className="inline-flex items-center gap-1">
        <VietnamFlagIcon className="w-5 h-3.5" />
        <span>{label}</span>
      </span>
      {club && <span className="text-[10px] font-semibold text-slate-600">{club}</span>}
    </div>
  );
}

function formatViDate(dateKey?: string): string {
  if (!dateKey) return '';
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

interface MedalsTabProps {
  appData: AppData;
  onSaveDailyResults: (contentNames: string[], dateKey: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const MedalsTab: React.FC<MedalsTabProps> = ({
  appData,
  onSaveDailyResults,
  onNotify,
}) => {
  const [selectedContents, setSelectedContents] = useState<Record<string, boolean>>({});
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateKey());
  const [onlyShowSelectedDate, setOnlyShowSelectedDate] = useState(false);
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [modalSelected, setModalSelected] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSelectedContents((prev) => {
      const next: Record<string, boolean> = {};
      appData.contents.forEach((c) => {
        next[c.name] = prev[c.name] ?? true;
      });
      return next;
    });
  }, [appData.contents]);

  const standings = computeMedalTable(appData);

  const completedNamesForDate = useMemo(
    () => getCompletedContentNamesForDate(appData.results, selectedDate),
    [appData.results, selectedDate]
  );

  const completedSetForDate = useMemo(
    () => new Set(completedNamesForDate),
    [completedNamesForDate]
  );

  const displayedContents = useMemo(() => {
    if (!onlyShowSelectedDate) return appData.contents;
    return appData.contents.filter((c) => completedSetForDate.has(c.name));
  }, [appData.contents, onlyShowSelectedDate, completedSetForDate]);

  const openResultPdfModal = () => {
    const next: Record<string, boolean> = {};
    appData.contents.forEach((c) => {
      const res = appData.results.find((r) => r.contentName === c.name);
      next[c.name] = Boolean(res && res.gold);
    });
    setModalSelected(next);
    setShowPdfModal(true);
  };

  const handleConfirmModalPdf = async () => {
    const names = appData.contents
      .filter((c) => modalSelected[c.name])
      .map((c) => c.name);
    if (names.length === 0) {
      onNotify('Vui lòng chọn ít nhất một nội dung cần xuất PDF!', 'error');
      return;
    }
    setShowPdfModal(false);
    try {
      await exportSelectedResultsPdf(appData, names);
      onNotify('Đã tải PDF các nội dung đã chọn!', 'success');
    } catch {
      onNotify('Lỗi khi xuất file PDF!', 'error');
    }
  };

  const handleDownloadAllResultsPdf = async () => {
    if (appData.contents.length === 0) {
      onNotify('Chưa có nội dung thi đấu nào!', 'error');
      return;
    }
    try {
      await exportSelectedResultsPdf(
        appData,
        appData.contents.map((c) => c.name),
        'KẾT QUẢ THI ĐẤU TOÀN GIẢI',
        'Ket_Qua_Thi_Dau_Toan_Giai.pdf'
      );
      onNotify('Đã tải PDF kết quả toàn giải!', 'success');
    } catch {
      onNotify('Lỗi khi xuất PDF toàn giải!', 'error');
    }
  };

  const handleDownloadMedalStandingsPdf = async () => {
    if (standings.length === 0) {
      onNotify('Chưa có dữ liệu bảng tổng sắp huy chương!', 'error');
      return;
    }
    try {
      await exportMedalStandingsPdf(appData);
      onNotify('Đã tải PDF bảng tổng sắp huy chương!', 'success');
    } catch {
      onNotify('Lỗi khi xuất PDF bảng tổng sắp!', 'error');
    }
  };

  const handleExportSelectedExcel = () => {
    const names = displayedContents
      .filter((c) => selectedContents[c.name])
      .map((c) => c.name);
    if (names.length === 0) {
      onNotify('Vui lòng chọn ít nhất một nội dung cần xuất Excel!', 'error');
      return;
    }
    exportSelectedContentResultsToExcel(appData, names);
    onNotify(`Đã xuất Excel ${names.length} nội dung đã chọn!`, 'success');
  };

  const handleSaveForDate = () => {
    const checkedNames = appData.contents
      .filter((c) => selectedContents[c.name])
      .map((c) => c.name);
    if (checkedNames.length === 0) {
      onNotify(
        'Vui lòng tích chọn ít nhất 1 nội dung đã thi đấu để lưu vào ngày này!',
        'error'
      );
      return;
    }
    onSaveDailyResults(checkedNames, selectedDate);
    onNotify(
      `Đã lưu ${checkedNames.length} nội dung thi đấu cho ngày ${formatViDate(selectedDate)}!`,
      'success'
    );
  };

  const handleSelectDateOnly = () => {
    const next: Record<string, boolean> = {};
    appData.contents.forEach((c) => {
      next[c.name] = completedSetForDate.has(c.name);
    });
    setSelectedContents(next);
    setOnlyShowSelectedDate(true);
    if (completedNamesForDate.length === 0) {
      onNotify(
        `Chưa có nội dung nào được lưu thi đấu trong ngày ${formatViDate(selectedDate)}.`,
        'info'
      );
    } else {
      onNotify(
        `Đang hiển thị ${completedNamesForDate.length} nội dung thi đấu ngày ${formatViDate(selectedDate)}.`,
        'info'
      );
    }
  };

  const handleExportDateExcel = () => {
    const names = appData.contents
      .filter((c) => completedSetForDate.has(c.name))
      .map((c) => c.name);
    if (names.length === 0) {
      onNotify(
        `Chưa có nội dung nào thi đấu trong ngày ${formatViDate(selectedDate)} để xuất Excel!`,
        'error'
      );
      return;
    }
    exportSelectedContentResultsToExcel(
      appData,
      names,
      `Ket_Qua_Thi_Dau_Ngay_${selectedDate}.xlsx`
    );
    onNotify(
      `Đã xuất Excel ${names.length} nội dung thi đấu ngày ${formatViDate(selectedDate)}!`,
      'success'
    );
  };

  const handleExportDatePdf = async () => {
    const names = appData.contents
      .filter((c) => completedSetForDate.has(c.name))
      .map((c) => c.name);
    if (names.length === 0) {
      onNotify(
        `Chưa có nội dung nào thi đấu trong ngày ${formatViDate(selectedDate)} để xuất PDF!`,
        'error'
      );
      return;
    }
    try {
      await exportSelectedResultsPdf(
        appData,
        names,
        `KẾT QUẢ THI ĐẤU NGÀY ${formatViDate(selectedDate)}`,
        `Ket_Qua_Thi_Dau_Ngay_${selectedDate}.pdf`
      );
      onNotify(
        `Đã xuất PDF ${names.length} nội dung thi đấu ngày ${formatViDate(selectedDate)}!`,
        'success'
      );
    } catch {
      onNotify('Lỗi khi xuất file PDF kết quả theo ngày!', 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 flex flex-col md:flex-row justify-between items-center gap-4 no-print">
        <h2 className="text-lg font-bold text-slate-800 flex items-center">
          <Trophy className="w-5 h-5 text-yellow-500 mr-2" />
          <span>Tổng Sắp Huy Chương &amp; Kết Quả Giải Đấu</span>
        </h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={openResultPdfModal}
            className="bg-red-600 text-white px-3 py-2 rounded-lg text-xs font-bold shadow hover:bg-red-700 cursor-pointer"
          >
            Tải PDF Các Nội Dung Đã Chọn
          </button>
          <button
            type="button"
            onClick={handleDownloadAllResultsPdf}
            className="bg-slate-800 text-white px-3 py-2 rounded-lg text-xs font-bold shadow hover:bg-slate-900 cursor-pointer"
          >
            Tải PDF Toàn Giải
          </button>
          <button
            type="button"
            onClick={handleDownloadMedalStandingsPdf}
            className="bg-blue-600 text-white px-3 py-2 rounded-lg text-xs font-bold shadow hover:bg-blue-700 cursor-pointer"
          >
            Tải PDF Bảng Tổng Sắp
          </button>
        </div>
      </div>

      <div className="space-y-10">
        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 overflow-x-auto">
          <div className="flex justify-between items-center mb-4 no-print flex-wrap gap-3">
            <div className="flex items-center space-x-3 flex-wrap gap-y-2">
              <h3 className="text-md font-bold text-slate-800 uppercase">
                KẾT QUẢ THI ĐẤU THEO NỘI DUNG
              </h3>
              <button
                type="button"
                onClick={() => {
                  const next: Record<string, boolean> = { ...selectedContents };
                  displayedContents.forEach((c) => (next[c.name] = true));
                  setSelectedContents(next);
                }}
                className="text-xs text-blue-600 font-semibold hover:underline cursor-pointer"
              >
                Chọn tất cả
              </button>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={() => setSelectedContents({})}
                className="text-xs text-slate-500 font-semibold hover:underline cursor-pointer"
              >
                Bỏ chọn tất cả
              </button>
            </div>
            <button
              type="button"
              onClick={handleExportSelectedExcel}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow flex items-center space-x-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Xuất Excel Các Nội Dung Đã Chọn</span>
            </button>
          </div>

          {/* DAILY COMPLETED CONTENTS TOOLBAR */}
          <div
            data-testid="daily-results-bar"
            className="mb-5 bg-amber-50/80 border border-amber-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 no-print"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <label
                htmlFor="daily-results-date"
                className="text-xs font-extrabold text-amber-900 inline-flex items-center gap-1.5"
              >
                <CalendarCheck className="w-4 h-4 text-amber-700" />
                <span>Ngày thi đấu:</span>
              </label>
              <input
                id="daily-results-date"
                type="date"
                aria-label="Chọn ngày thi đấu"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value || getLocalDateKey())}
                className="border border-amber-300 bg-white rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:border-red-500"
              />
              <span
                data-testid="daily-completed-count"
                className="text-xs font-bold px-2.5 py-1 rounded-md bg-white border border-amber-300 text-amber-900"
              >
                Đã lưu ngày {formatViDate(selectedDate)}: {completedNamesForDate.length} nội dung
              </span>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer ml-1">
                <input
                  type="checkbox"
                  checked={onlyShowSelectedDate}
                  onChange={(e) => setOnlyShowSelectedDate(e.target.checked)}
                  className="w-4 h-4 accent-red-600 rounded cursor-pointer"
                />
                <span>Chỉ hiện nội dung ngày này</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveForDate}
                className="bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Lưu Nội Dung Thi Đấu Ngày Này</span>
              </button>
              <button
                type="button"
                onClick={handleSelectDateOnly}
                className="bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm cursor-pointer"
              >
                Lọc Ngày Này
              </button>
              <button
                type="button"
                onClick={handleExportDateExcel}
                className="bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Xuất Excel Ngày Này ({completedNamesForDate.length})</span>
              </button>
              <button
                type="button"
                onClick={handleExportDatePdf}
                className="bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Xuất PDF Ngày Này ({completedNamesForDate.length})</span>
              </button>
            </div>
          </div>

          <table className="w-full text-left border-collapse text-xs border border-slate-200">
            <thead>
              <tr className="border-b text-slate-700 text-center bg-slate-50">
                <th className="p-2 border-r w-12 no-print">Chọn</th>
                <th className="p-2 border-r w-10">#</th>
                <th className="p-2 border-r w-52">Nội Dung</th>
                <th className="p-2 border-r w-28">Ngày Thi Đấu</th>
                <th className="p-2 border-r">🥇 HCV</th>
                <th className="p-2 border-r">🥈 HCB</th>
                <th className="p-2 border-r">🥉 HCĐ</th>
                <th className="p-2">🥉 HCĐ</th>
              </tr>
            </thead>
            <tbody className="divide-y text-slate-700">
              {displayedContents.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500 italic">
                    {onlyShowSelectedDate
                      ? `Chưa có nội dung nào thi đấu trong ngày ${formatViDate(selectedDate)}.`
                      : 'Chưa có kết quả'}
                  </td>
                </tr>
              ) : (
                displayedContents.map((c, idx) => {
                  const res = appData.results.find((r) => r.contentName === c.name);
                  const b1Obj = res?.bronzes?.[0] || null;
                  const b2Obj = res?.bronzes?.[1] || null;
                  const dateTag = res?.completedDate;
                  return (
                    <tr key={String(c.id)} className="border-b text-center">
                      <td className="p-2 border-r no-print">
                        <input
                          type="checkbox"
                          aria-label={`Chọn xuất nội dung ${c.name}`}
                          checked={Boolean(selectedContents[c.name])}
                          onChange={(e) =>
                            setSelectedContents((prev) => ({
                              ...prev,
                              [c.name]: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 text-red-600 rounded"
                        />
                      </td>
                      <td className="p-2 border-r font-bold">{idx + 1}</td>
                      <td className="p-2 border-r text-left font-semibold">{c.name}</td>
                      <td className="p-2 border-r">
                        {dateTag ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded font-bold text-[10px] ${
                              dateTag === selectedDate
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {formatViDate(dateTag)}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 italic">Chưa lưu ngày</span>
                        )}
                      </td>
                      <td className="p-2 border-r font-bold text-yellow-600">
                        {renderParticipantCell(res?.gold, '---')}
                      </td>
                      <td className="p-2 border-r">
                        {renderParticipantCell(res?.silver, '---')}
                      </td>
                      <td className="p-2 border-r text-slate-500 italic">
                        {renderParticipantCell(b1Obj, 'Đồng hạng')}
                      </td>
                      <td className="p-2 text-slate-500 italic">
                        {renderParticipantCell(b2Obj, 'Đồng hạng')}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 overflow-x-auto">
          <div className="text-center mb-6">
            <h3 className="text-lg font-black text-slate-800 uppercase">
              BẢNG TỔNG SẮP HUY CHƯƠNG
            </h3>
          </div>
          <table className="w-full text-left border-collapse text-sm border border-slate-200">
            <thead>
              <tr className="border-b text-slate-700 bg-slate-50">
                <th className="p-3 border-r w-16">Hạng</th>
                <th className="p-3 border-r">Đơn Vị</th>
                <th className="p-3 border-r text-center text-yellow-600">Vàng</th>
                <th className="p-3 border-r text-center text-slate-500">Bạc</th>
                <th className="p-3 border-r text-center text-amber-700">Đồng</th>
                <th className="p-3 text-center font-bold">Tổng</th>
              </tr>
            </thead>
            <tbody className="divide-y text-slate-700">
              {standings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-slate-500">
                    Trống
                  </td>
                </tr>
              ) : (
                standings.map((row, idx) => (
                  <tr key={row.unit} className="border-b">
                    <td className="p-3 border-r font-bold">#{idx + 1}</td>
                    <td className="p-3 border-r font-semibold">{row.unit}</td>
                    <td className="p-3 border-r text-center font-bold text-yellow-600">
                      {row.gold}
                    </td>
                    <td className="p-3 border-r text-center">{row.silver}</td>
                    <td className="p-3 border-r text-center">{row.bronze}</td>
                    <td className="p-3 text-center font-bold">{row.total}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* EXPORT RESULT MODAL */}
      {showPdfModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Chọn nội dung xuất báo cáo thành tích"
          className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full shadow-2xl space-y-4 border-t-4 border-red-600 max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-black text-slate-800 flex items-center gap-2">
                <FileDown className="w-5 h-5 text-red-600" />
                <span>Chọn Nội Dung Xuất Báo Cáo Thành Tích</span>
              </h3>
              <button
                type="button"
                aria-label="Đóng hộp thoại xuất báo cáo"
                onClick={() => setShowPdfModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-xl cursor-pointer"
              >
                &times;
              </button>
            </div>
            <div className="space-y-4 flex flex-col overflow-hidden">
              <div className="flex justify-between items-center text-xs bg-slate-50 p-2 rounded-lg border">
                <span className="text-slate-500 italic">
                  Nội dung đã đánh hiển thị rõ, nội dung chưa đánh bị làm mờ.
                </span>
                <div className="space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, boolean> = {};
                      appData.contents.forEach((c) => (next[c.name] = true));
                      setModalSelected(next);
                    }}
                    className="text-blue-600 font-bold hover:underline cursor-pointer"
                  >
                    Chọn tất cả
                  </button>
                  <span>|</span>
                  <button
                    type="button"
                    onClick={() => setModalSelected({})}
                    className="text-slate-500 font-bold hover:underline cursor-pointer"
                  >
                    Bỏ chọn tất cả
                  </button>
                </div>
              </div>
              <div className="overflow-y-auto flex-1 max-h-[50vh] border rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-100 sticky top-0">
                    <tr className="border-b text-slate-700">
                      <th className="p-2.5 w-12 text-center">Chọn</th>
                      <th className="p-2.5">Tên Nội Dung</th>
                      <th className="p-2.5">Trạng Thái</th>
                      <th className="p-2.5">HCV (Vàng)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-slate-700">
                    {appData.contents.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-4 text-center text-slate-500">
                          Chưa có nội dung thi đấu nào.
                        </td>
                      </tr>
                    ) : (
                      appData.contents.map((c) => {
                        const res = appData.results.find((r) => r.contentName === c.name);
                        const hasFinished = Boolean(res && res.gold);
                        const goldName = hasFinished
                          ? getParticipantLabel(res?.gold) || '---'
                          : 'Chưa có kết quả';
                        return (
                          <tr
                            key={String(c.id)}
                            className={`border-b ${
                              hasFinished ? 'opacity-100' : 'opacity-45 bg-slate-50'
                            }`}
                          >
                            <td className="p-2.5 text-center">
                              <input
                                type="checkbox"
                                aria-label={`Chọn ${c.name} xuất PDF`}
                                checked={Boolean(modalSelected[c.name])}
                                onChange={(e) =>
                                  setModalSelected((prev) => ({
                                    ...prev,
                                    [c.name]: e.target.checked,
                                  }))
                                }
                                className="w-4 h-4 text-red-600 rounded cursor-pointer"
                              />
                            </td>
                            <td className="p-2.5 font-bold">{c.name}</td>
                            <td className="p-2.5">
                              {hasFinished ? (
                                <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-bold text-[10px]">
                                  Đã hoàn thành
                                </span>
                              ) : (
                                <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-bold text-[10px]">
                                  Chưa đánh
                                </span>
                              )}
                            </td>
                            <td className="p-2.5 text-yellow-600 font-bold">
                              {hasFinished && getParticipantLabel(res?.gold) ? (
                                <span className="inline-flex items-center gap-1 flex-wrap">
                                  <VietnamFlagIcon className="w-5 h-3.5" />
                                  <span>
                                    {res?.gold?.club && res.gold.club !== goldName
                                      ? `${goldName} (${res.gold.club})`
                                      : goldName}
                                  </span>
                                </span>
                              ) : (
                                goldName
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end space-x-3 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowPdfModal(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-xl font-bold text-xs cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleConfirmModalPdf}
                  className="bg-red-600 hover:bg-red-700 text-white px-6 py-2 rounded-xl font-bold text-xs cursor-pointer"
                >
                  Xác Nhận Tải PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
