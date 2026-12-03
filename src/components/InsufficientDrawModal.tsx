import React from 'react';
import { AlertTriangle, Users, X } from 'lucide-react';
import type { InsufficientDrawContent } from '../utils/tournamentLogic';

interface InsufficientDrawModalProps {
  items: InsufficientDrawContent[] | null;
  onClose: () => void;
  onGoToAthletes?: () => void;
}

export const InsufficientDrawModal: React.FC<InsufficientDrawModalProps> = ({
  items,
  onClose,
  onGoToAthletes,
}) => {
  if (!items || items.length === 0) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Cảnh báo nội dung không đủ VĐV bốc thăm"
      data-testid="insufficient-draw-modal"
      className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl p-6 max-w-2xl w-full shadow-2xl space-y-4 border-t-4 border-amber-500">
        <div className="flex justify-between items-start gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900">
                Cảnh Báo: Nội Dung Chưa Đủ VĐV/Đội Để Bốc Thăm ({items.length})
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Mỗi nội dung cần tối thiểu <strong className="text-red-600">3 VĐV hoặc 3 Đội</strong> mới có thể tiến hành bốc thăm thi đấu.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng bảng cảnh báo"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-x-auto max-h-72 border border-amber-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-amber-50 text-amber-900 border-b border-amber-200">
                <th className="p-2.5 w-10 text-center">STT</th>
                <th className="p-2.5">Nội Dung Thi Đấu</th>
                <th className="p-2.5">Thảm</th>
                <th className="p-2.5 text-center">Hiện Có</th>
                <th className="p-2.5 text-center">Trạng Thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-100 text-slate-700">
              {items.map((item, idx) => (
                <tr key={String(item.contentId)} className="hover:bg-amber-50/40">
                  <td className="p-2.5 text-center font-bold">{idx + 1}</td>
                  <td className="p-2.5 font-bold text-slate-900">
                    <div>{item.contentName}</div>
                    <div className="text-[10px] text-slate-500 font-normal">{item.category}</div>
                  </td>
                  <td className="p-2.5 font-semibold text-red-700">{item.mat}</td>
                  <td className="p-2.5 text-center font-black text-red-600">
                    {item.currentCount} / {item.minRequired} {item.isTeam ? 'Đội' : 'VĐV'}
                  </td>
                  <td className="p-2.5 text-center">
                    <span className="inline-block px-2 py-0.5 rounded bg-red-100 text-red-700 font-bold text-[11px]">
                      Thiếu {Math.max(1, item.minRequired - item.currentCount)}{' '}
                      {item.isTeam ? 'Đội' : 'VĐV'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          {onGoToAthletes && (
            <button
              type="button"
              onClick={onGoToAthletes}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Bổ Sung VĐV / Đội</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded-lg text-xs font-bold shadow cursor-pointer"
          >
            Đã Hiểu / Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
