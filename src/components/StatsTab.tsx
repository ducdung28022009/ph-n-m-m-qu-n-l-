import React from 'react';
import { FileDown, FileSpreadsheet, Users } from 'lucide-react';
import type { Athlete } from '../types/tournament';
import {
  computeGenderStats,
  computeTournamentGenderTotals,
} from '../utils/tournamentLogic';
import {
  exportGenderStatsPdf,
  exportGenderStatsToExcel,
} from '../utils/exportHelpers';

interface StatsTabProps {
  tournamentTitle?: string;
  athletes: Athlete[];
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const StatsTab: React.FC<StatsTabProps> = ({
  tournamentTitle = 'GIẢI KARATE',
  athletes,
  onNotify,
}) => {
  const rows = computeGenderStats(athletes);
  const totals = computeTournamentGenderTotals(athletes);

  const handleExportPdf = async () => {
    if (rows.length === 0) {
      onNotify('Chưa có dữ liệu thống kê!', 'error');
      return;
    }
    try {
      await exportGenderStatsPdf(tournamentTitle, athletes);
      onNotify('Đã xuất file PDF thống kê VĐV!', 'success');
    } catch {
      onNotify('Lỗi khi xuất file PDF thống kê!', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* TOURNAMENT-WIDE SUMMARY BOXES */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div
          data-testid="stats-total-male"
          className="bg-blue-50 border-2 border-blue-200 rounded-xl p-5 shadow-xs flex items-center justify-between"
        >
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-blue-700">
              Tổng VĐV Nam (Cả Giải)
            </div>
            <div className="text-3xl font-black text-blue-900 mt-1">
              {totals.totalMale}
            </div>
          </div>
          <div className="w-11 h-11 rounded-full bg-blue-600 text-white flex items-center justify-center font-black text-sm">
            NAM
          </div>
        </div>

        <div
          data-testid="stats-total-female"
          className="bg-pink-50 border-2 border-pink-200 rounded-xl p-5 shadow-xs flex items-center justify-between"
        >
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-pink-700">
              Tổng VĐV Nữ (Cả Giải)
            </div>
            <div className="text-3xl font-black text-pink-900 mt-1">
              {totals.totalFemale}
            </div>
          </div>
          <div className="w-11 h-11 rounded-full bg-pink-600 text-white flex items-center justify-center font-black text-sm">
            NỮ
          </div>
        </div>

        <div
          data-testid="stats-total-all"
          className="bg-emerald-50 border-2 border-emerald-200 rounded-xl p-5 shadow-xs flex items-center justify-between"
        >
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-emerald-700">
              Tổng VĐV Toàn Giải ({totals.totalClubs} đoàn)
            </div>
            <div className="text-3xl font-black text-emerald-900 mt-1">
              {totals.totalAthletes}
            </div>
          </div>
          <div className="w-11 h-11 rounded-full bg-emerald-600 text-white flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 overflow-x-auto">
        <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
          <h3 className="text-md font-bold text-slate-800">Thống Kê VĐV Nam/Nữ Theo Đoàn</h3>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleExportPdf}
              className="bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow flex items-center space-x-1 cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              <span>Xuất PDF Thống Kê</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (rows.length === 0) {
                  onNotify('Chưa có dữ liệu thống kê!', 'error');
                  return;
                }
                exportGenderStatsToExcel(athletes);
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow flex items-center space-x-1 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Xuất Excel Thống Kê</span>
            </button>
          </div>
        </div>
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b text-slate-500 bg-slate-50">
              <th className="p-3 w-16">STT</th>
              <th className="p-3">Đơn Vị</th>
              <th className="p-3 text-center text-blue-600">Nam</th>
              <th className="p-3 text-center text-pink-600">Nữ</th>
              <th className="p-3 text-center font-bold">Tổng</th>
            </tr>
          </thead>
          <tbody className="divide-y text-slate-700">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-400 italic">
                  Chưa có dữ liệu vận động viên
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr key={row.club} className="border-b">
                  <td className="p-3">{idx + 1}</td>
                  <td className="p-3 font-bold">{row.club}</td>
                  <td className="p-3 text-center text-blue-600 font-bold">{row.male}</td>
                  <td className="p-3 text-center text-pink-600 font-bold">{row.female}</td>
                  <td className="p-3 text-center font-black">{row.total}</td>
                </tr>
              ))
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="bg-amber-50 border-t-2 border-slate-300 font-black text-slate-900">
                <td colSpan={2} className="p-3 uppercase">
                  Tổng Cộng Toàn Giải ({totals.totalClubs} đoàn)
                </td>
                <td className="p-3 text-center text-blue-700">{totals.totalMale}</td>
                <td className="p-3 text-center text-pink-700">{totals.totalFemale}</td>
                <td className="p-3 text-center text-emerald-700">{totals.totalAthletes}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
