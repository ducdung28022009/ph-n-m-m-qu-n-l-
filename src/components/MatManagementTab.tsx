import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Coffee,
  FileSpreadsheet,
  MapPin,
  Timer,
} from 'lucide-react';
import type {
  Athlete,
  BracketData,
  ContentItem,
  ScheduleConfig,
  Team,
} from '../types/tournament';
import {
  computeTournamentSchedule,
  formatDurationMinutes,
  normalizeScheduleConfig,
} from '../utils/tournamentLogic';
import { exportMatScheduleToExcel } from '../utils/exportHelpers';

interface MatManagementTabProps {
  contents: ContentItem[];
  athletes: Athlete[];
  teams: Team[];
  matches: BracketData[];
  scheduleConfig?: ScheduleConfig;
  onUpdateMat: (contentId: number | string, mat: string) => void;
  onUpdateContentMatchMinutes: (contentId: number | string, minutes: number | undefined) => void;
  onUpdateScheduleConfig: (config: ScheduleConfig) => void;
  onNotify?: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const MatManagementTab: React.FC<MatManagementTabProps> = ({
  contents,
  athletes,
  teams,
  matches,
  scheduleConfig,
  onUpdateMat,
  onUpdateContentMatchMinutes,
  onUpdateScheduleConfig,
  onNotify,
}) => {
  const [filterMat, setFilterMat] = useState('ALL');

  const cfg = useMemo(() => normalizeScheduleConfig(scheduleConfig), [scheduleConfig]);

  const schedule = useMemo(
    () => computeTournamentSchedule(contents, athletes, teams, matches, cfg),
    [contents, athletes, teams, matches, cfg]
  );

  const scheduledMap = useMemo(() => {
    const map = new Map<string, (typeof schedule.items)[number]>();
    schedule.items.forEach((it) => map.set(String(it.contentId), it));
    return map;
  }, [schedule.items]);

  const displayedContents = useMemo(
    () =>
      filterMat === 'ALL'
        ? contents
        : contents.filter((c) => (c.mat || 'Thảm 1') === filterMat),
    [contents, filterMat]
  );

  const patchConfig = (patch: Partial<ScheduleConfig>) => {
    onUpdateScheduleConfig(normalizeScheduleConfig({ ...cfg, ...patch }));
  };

  return (
    <div className="space-y-6">
      {/* TIME & MULTI-DAY SCHEDULE CONFIGURATOR */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-800 flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-red-600" />
              <span>Cấu Hình Thời Gian &amp; Lập Lịch Thi Đấu Toàn Giải</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Nhập thời gian dự kiến mỗi trận và khung giờ thi đấu trong ngày để phần mềm tự động tính thời lượng từng nội dung, toàn giải và sắp xếp giờ đánh từng thảm.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (schedule.items.length === 0) {
                onNotify?.('Chưa có nội dung thi đấu để xuất lịch!', 'error');
                return;
              }
              exportMatScheduleToExcel(schedule);
              onNotify?.('Đã xuất Excel lịch thi đấu dự kiến các thảm!', 'success');
            }}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1.5 shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Xuất Lịch Thi Đấu Excel</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
          <div>
            <label
              htmlFor="cfg-default-match-mins"
              className="block font-bold text-slate-700 mb-1"
            >
              Phút / Trận (Mặc định)
            </label>
            <input
              id="cfg-default-match-mins"
              type="number"
              min={1}
              max={60}
              value={cfg.defaultMinutesPerMatch}
              onChange={(e) =>
                patchConfig({ defaultMinutesPerMatch: parseInt(e.target.value, 10) || 1 })
              }
              className="w-full border-2 border-red-300 rounded-lg px-2.5 py-2 font-black text-red-700 bg-red-50/40 outline-none focus:border-red-600"
            />
          </div>

          <div>
            <label htmlFor="cfg-num-days" className="block font-bold text-slate-700 mb-1">
              Số Ngày Đánh
            </label>
            <input
              id="cfg-num-days"
              type="number"
              min={1}
              max={30}
              value={cfg.numDays}
              onChange={(e) => patchConfig({ numDays: parseInt(e.target.value, 10) || 1 })}
              className="w-full border-2 border-blue-300 rounded-lg px-2.5 py-2 font-black text-blue-700 bg-blue-50/40 outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="cfg-morning-start" className="block font-bold text-slate-700 mb-1">
              Giờ Bắt Đầu Sáng
            </label>
            <input
              id="cfg-morning-start"
              type="time"
              value={cfg.morningStart}
              onChange={(e) => patchConfig({ morningStart: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-2 py-2 font-bold text-slate-900 bg-white outline-none focus:border-red-500"
            />
          </div>

          <div>
            <label htmlFor="cfg-ref-break-start" className="block font-bold text-slate-700 mb-1">
              Giờ Nghỉ Trọng Tài
            </label>
            <input
              id="cfg-ref-break-start"
              type="time"
              value={cfg.refereeBreakStart}
              onChange={(e) => patchConfig({ refereeBreakStart: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-2 py-2 font-bold text-slate-900 bg-white outline-none focus:border-red-500"
            />
          </div>

          <div>
            <label htmlFor="cfg-ref-break-mins" className="block font-bold text-slate-700 mb-1">
              Nghỉ Trọng Tài (Phút)
            </label>
            <input
              id="cfg-ref-break-mins"
              type="number"
              min={0}
              max={120}
              value={cfg.refereeBreakMinutes}
              onChange={(e) =>
                patchConfig({ refereeBreakMinutes: Math.max(0, parseInt(e.target.value, 10) || 0) })
              }
              className="w-full border border-slate-300 rounded-lg px-2.5 py-2 font-bold text-slate-900 bg-white outline-none focus:border-red-500"
            />
          </div>

          <div>
            <label htmlFor="cfg-lunch-start" className="block font-bold text-slate-700 mb-1">
              Giờ Nghỉ Trưa
            </label>
            <input
              id="cfg-lunch-start"
              type="time"
              value={cfg.lunchStart}
              onChange={(e) => patchConfig({ lunchStart: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-2 py-2 font-bold text-slate-900 bg-white outline-none focus:border-red-500"
            />
          </div>

          <div>
            <label htmlFor="cfg-afternoon-start" className="block font-bold text-slate-700 mb-1">
              Giờ Đánh Chiều
            </label>
            <input
              id="cfg-afternoon-start"
              type="time"
              value={cfg.afternoonStart}
              onChange={(e) => patchConfig({ afternoonStart: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-2 py-2 font-bold text-slate-900 bg-white outline-none focus:border-red-500"
            />
          </div>

          <div>
            <label htmlFor="cfg-day-end" className="block font-bold text-slate-700 mb-1">
              Giờ Kết Thúc Ngày
            </label>
            <input
              id="cfg-day-end"
              type="time"
              value={cfg.dayEnd}
              onChange={(e) => patchConfig({ dayEnd: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-2 py-2 font-bold text-slate-900 bg-white outline-none focus:border-red-500"
            />
          </div>
        </div>

        {/* TOURNAMENT SUMMARY CARDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
          <div
            data-testid="schedule-total-matches"
            className="rounded-xl border border-slate-200 bg-slate-50 p-4"
          >
            <div className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1.5">
              <Timer className="w-3.5 h-3.5 text-red-600" />
              <span>Tổng Số Trận Dự Kiến</span>
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {schedule.totalMatches} trận
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 font-semibold">
              Trên tổng {contents.length} nội dung thi đấu
            </div>
          </div>

          <div
            data-testid="schedule-total-duration"
            className="rounded-xl border border-blue-200 bg-blue-50/70 p-4"
          >
            <div className="text-[11px] font-bold uppercase text-blue-700 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-blue-600" />
              <span>Tổng Thời Gian Toàn Giải</span>
            </div>
            <div className="text-2xl font-black text-blue-900 mt-1">
              {formatDurationMinutes(schedule.totalContentMinutes)}
            </div>
            <div className="text-[11px] text-blue-700 mt-0.5 font-semibold">
              Thời gian thảm dài nhất: {formatDurationMinutes(schedule.longestMatMinutes)}
            </div>
          </div>

          <div
            data-testid="schedule-daily-capacity"
            className="rounded-xl border border-amber-200 bg-amber-50/70 p-4"
          >
            <div className="text-[11px] font-bold uppercase text-amber-800 flex items-center gap-1.5">
              <Coffee className="w-3.5 h-3.5 text-amber-600" />
              <span>Quỹ Giờ Mỗi Thảm / Ngày</span>
            </div>
            <div className="text-2xl font-black text-amber-900 mt-1">
              {formatDurationMinutes(schedule.dailyCapacityMinutes)}
            </div>
            <div className="text-[11px] text-amber-800 mt-0.5 font-semibold">
              {cfg.morningStart}–{cfg.lunchStart} &amp; {cfg.afternoonStart}–{cfg.dayEnd} (nghỉ TT{' '}
              {cfg.refereeBreakMinutes}p)
            </div>
          </div>

          <div
            data-testid="schedule-fit-status"
            className={`rounded-xl border p-4 ${
              schedule.fitsWithinConfiguredDays
                ? 'border-emerald-200 bg-emerald-50/80'
                : 'border-red-300 bg-red-50'
            }`}
          >
            <div
              className={`text-[11px] font-bold uppercase flex items-center gap-1.5 ${
                schedule.fitsWithinConfiguredDays ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {schedule.fitsWithinConfiguredDays ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
              )}
              <span>Đánh Giá Lịch {cfg.numDays} Ngày</span>
            </div>
            <div
              className={`text-2xl font-black mt-1 ${
                schedule.fitsWithinConfiguredDays ? 'text-emerald-900' : 'text-red-800'
              }`}
            >
              Cần {schedule.requiredDays} ngày
            </div>
            <div
              className={`text-[11px] mt-0.5 font-bold ${
                schedule.fitsWithinConfiguredDays ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {schedule.fitsWithinConfiguredDays
                ? `Đáp ứng tốt trong ${cfg.numDays} ngày thi đấu`
                : `Vượt quá ${cfg.numDays} ngày! Nên phân bổ thêm thảm hoặc tăng số ngày.`}
            </div>
          </div>
        </div>

        {/* PER-MAT BREAKDOWN */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {schedule.matSummaries.map((ms) => (
            <div
              key={ms.mat}
              className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-sm font-black text-red-700">{ms.mat}</div>
                <div className="text-xs text-slate-600 font-semibold">
                  {ms.contentsCount} nội dung • {ms.totalMatches} trận
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-black text-slate-900">
                  {formatDurationMinutes(ms.totalMinutes)}
                </div>
                <div className="text-[11px] font-semibold text-slate-500">
                  {ms.contentsCount > 0
                    ? `Xong Ngày ${ms.lastDayUsed} lúc ${ms.lastEndTime}`
                    : 'Chưa có nội dung'}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* MAT ASSIGNMENT & SCHEDULE TABLE */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 overflow-x-auto space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-800 flex items-center">
              <MapPin className="w-5 h-5 text-red-600 mr-2" />
              <span>Phân Bổ Thảm &amp; Thời Gian Dự Kiến Từng Nội Dung</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chọn thảm và điều chỉnh số phút/trận riêng cho từng nội dung (nếu khác mặc định); lịch giờ đánh tự động sắp xếp tuần tự trên từng thảm.
            </p>
          </div>
          <select
            aria-label="Lọc lịch theo thảm"
            value={filterMat}
            onChange={(e) => setFilterMat(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-800 bg-white outline-none"
          >
            <option value="ALL">Tất cả các thảm ({contents.length})</option>
            <option value="Thảm 1">Thảm 1</option>
            <option value="Thảm 2">Thảm 2</option>
            <option value="Thảm 3">Thảm 3</option>
          </select>
        </div>

        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b bg-slate-50 text-slate-600 uppercase">
              <th className="p-3 w-10 text-center">STT</th>
              <th className="p-3">Tên Hạng Cân / Nội Dung</th>
              <th className="p-3">Thảm</th>
              <th className="p-3 text-center">SL</th>
              <th className="p-3 text-center">Số Trận</th>
              <th className="p-3 text-center">Phút/Trận</th>
              <th className="p-3 text-center">Thời Gian Đánh</th>
              <th className="p-3 text-center">Ngày</th>
              <th className="p-3 text-center">Giờ Dự Kiến</th>
            </tr>
          </thead>
          <tbody className="divide-y text-slate-700">
            {displayedContents.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-6 text-center text-slate-400 italic">
                  Chưa có nội dung thi đấu nào phù hợp. Hãy thêm ở tab Cài đặt.
                </td>
              </tr>
            ) : (
              displayedContents.map((c, idx) => {
                const sched = scheduledMap.get(String(c.id));
                const isTeam = c.category.toLowerCase().includes('đồng đội');
                const customMins =
                  typeof c.minutesPerMatch === 'number' && c.minutesPerMatch > 0
                    ? c.minutesPerMatch
                    : cfg.defaultMinutesPerMatch;
                return (
                  <tr
                    key={String(c.id)}
                    className={`border-b hover:bg-slate-50 ${
                      sched?.overflowsConfiguredDays ? 'bg-red-50/70' : ''
                    }`}
                  >
                    <td className="p-3 text-center font-bold text-slate-500">{idx + 1}</td>
                    <td className="p-3">
                      <div className="font-bold text-sm text-slate-900">{c.name}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <span>{c.category}</span>
                        {c.gender && (
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                              c.gender === 'Nam'
                                ? 'bg-blue-100 text-blue-700'
                                : 'bg-pink-100 text-pink-700'
                            }`}
                          >
                            {c.gender}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-3">
                      <select
                        aria-label={`Chọn thảm cho ${c.name}`}
                        value={c.mat || 'Thảm 1'}
                        onChange={(e) => onUpdateMat(c.id, e.target.value)}
                        className="text-xs border rounded px-2 py-1 font-bold text-red-600 bg-red-50 outline-none cursor-pointer"
                      >
                        <option value="Thảm 1">Thảm 1</option>
                        <option value="Thảm 2">Thảm 2</option>
                        <option value="Thảm 3">Thảm 3</option>
                      </select>
                    </td>
                    <td className="p-3 text-center font-bold text-slate-700">
                      {sched?.participantCount ?? 0} {isTeam ? 'Đội' : 'VĐV'}
                    </td>
                    <td className="p-3 text-center font-black text-slate-900">
                      {sched?.matchCount ?? 0}
                    </td>
                    <td className="p-3 text-center">
                      <input
                        type="number"
                        min={1}
                        max={60}
                        aria-label={`Phút mỗi trận của ${c.name}`}
                        value={customMins}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          onUpdateContentMatchMinutes(
                            c.id,
                            Number.isFinite(val) && val > 0 ? val : undefined
                          );
                        }}
                        className="w-16 text-center border border-slate-300 rounded px-1.5 py-1 font-bold text-slate-900 bg-white outline-none focus:border-red-500"
                      />
                    </td>
                    <td className="p-3 text-center font-extrabold text-blue-700">
                      {sched ? formatDurationMinutes(sched.durationMinutes) : '0 phút'}
                    </td>
                    <td className="p-3 text-center">
                      {sched ? (
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-bold text-[11px] ${
                            sched.overflowsConfiguredDays
                              ? 'bg-red-100 text-red-700'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          Ngày {sched.dayNumber}
                        </span>
                      ) : (
                        '---'
                      )}
                    </td>
                    <td className="p-3 text-center">
                      {sched ? (
                        <div className="space-y-0.5">
                          <div className="font-mono font-black text-slate-900">
                            {sched.startTime} – {sched.endTime}
                          </div>
                          {(sched.crossesRefereeBreak || sched.crossesLunch) && (
                            <div className="text-[10px] font-semibold text-amber-700">
                              {sched.crossesRefereeBreak && 'Gồm nghỉ TT'}
                              {sched.crossesRefereeBreak && sched.crossesLunch && ' • '}
                              {sched.crossesLunch && 'Qua trưa'}
                            </div>
                          )}
                        </div>
                      ) : (
                        '---'
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
