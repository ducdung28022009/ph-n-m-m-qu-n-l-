import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eye, Shuffle, Trophy, X } from 'lucide-react';
import type { BracketData, Participant } from '../types/tournament';
import { getParticipantLabel } from '../utils/tournamentLogic';
import { VietnamFlagIcon } from './VietnamFlagIcon';

interface DrawShowcaseModalProps {
  brackets: BracketData[] | null;
  onClose: () => void;
  onViewBracket?: (contentName: string) => void;
}

function formatShortClub(p?: Participant | null): string {
  const lbl = getParticipantLabel(p);
  if (!lbl) return '';
  return p?.club && p.club !== lbl ? p.club : '';
}

export const DrawShowcaseModal: React.FC<DrawShowcaseModalProps> = ({
  brackets,
  onClose,
  onViewBracket,
}) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const [isDone, setIsDone] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!brackets || brackets.length === 0) {
      setActiveIdx(0);
      setIsDone(false);
      return;
    }

    setActiveIdx(0);
    setIsDone(brackets.length === 1);

    const stepMs = Math.max(550, Math.min(850, Math.floor(3800 / brackets.length)));
    let current = 0;
    let closeTimer: number | undefined;

    if (brackets.length === 1) {
      closeTimer = window.setTimeout(() => {
        onCloseRef.current();
      }, 1500);
      return () => {
        if (closeTimer) window.clearTimeout(closeTimer);
      };
    }

    const interval = window.setInterval(() => {
      current += 1;
      if (current < brackets.length) {
        setActiveIdx(current);
        if (current === brackets.length - 1) {
          setIsDone(true);
          window.clearInterval(interval);
          closeTimer = window.setTimeout(() => {
            onCloseRef.current();
          }, 1100);
        }
      } else {
        setIsDone(true);
        window.clearInterval(interval);
      }
    }, stepMs);

    return () => {
      window.clearInterval(interval);
      if (closeTimer) window.clearTimeout(closeTimer);
    };
  }, [brackets]);

  if (!brackets || brackets.length === 0) return null;

  const safeIdx = Math.min(activeIdx, brackets.length - 1);
  const current = brackets[safeIdx];
  const roundOneMatches = current.rounds?.[0] || [];
  const progressPct = Math.round(((safeIdx + 1) / brackets.length) * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Đang bốc thăm sơ đồ thi đấu"
      data-testid="draw-showcase-modal"
      className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
    >
      <div
        data-testid="draw-showcase-square"
        className="w-[460px] max-w-[92vw] aspect-square max-h-[90vh] bg-white rounded-2xl border-4 border-red-600 shadow-2xl p-4 sm:p-5 flex flex-col justify-between overflow-hidden"
      >
        {/* TOP HEADER */}
        <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-2.5 shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-sm shrink-0 ${
                isDone ? 'bg-emerald-600' : 'bg-red-600 animate-pulse'
              }`}
            >
              {isDone ? <CheckCircle2 className="w-5 h-5" /> : <Shuffle className="w-5 h-5" />}
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider text-red-600">
                {isDone ? 'Hoàn Tất Bốc Thăm' : 'Đang Bốc Thăm Chuẩn WKF'}
              </div>
              <div className="text-xs font-bold text-slate-600">
                Sơ đồ <span data-testid="draw-showcase-counter" className="text-slate-900 font-black">{safeIdx + 1} / {brackets.length}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Đóng cửa sổ bốc thăm"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* CURRENT BRACKET BANNER */}
        <div className="py-2 shrink-0">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold">
              <Trophy className="w-3 h-3" />
              <span>{current.mat || 'Thảm 1'}</span>
            </span>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                isDone
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {isDone ? 'Đã xong!' : 'Đang xếp nhánh...'}
            </span>
          </div>
          <h3
            data-testid="draw-showcase-content-title"
            className="text-sm sm:text-base font-black text-slate-900 leading-snug line-clamp-2"
          >
            {current.content}
          </h3>
        </div>

        {/* ROUND 1 MATCHUPS PREVIEW */}
        <div className="flex-1 min-h-0 overflow-y-auto bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5">
          {roundOneMatches.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400 italic">
              Chưa có cặp đấu.
            </div>
          ) : (
            roundOneMatches.map((m, idx) => {
              const akaLbl = getParticipantLabel(m.aka);
              const aoLbl = getParticipantLabel(m.ao);
              const akaClub = formatShortClub(m.aka);
              const aoClub = formatShortClub(m.ao);
              return (
                <div
                  key={m.id || idx}
                  className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-1.5 border-b border-slate-100 pb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="w-1.5 h-3.5 rounded-xs bg-red-600 shrink-0" />
                      {akaLbl && !m.aka?.isBye && <VietnamFlagIcon className="w-5 h-3.5" />}
                      <span
                        className={`font-bold truncate ${
                          !akaLbl || m.aka?.isBye ? 'text-slate-400 italic' : 'text-slate-900'
                        }`}
                      >
                        {akaLbl && !m.aka?.isBye ? akaLbl : 'BYE'}
                      </span>
                    </div>
                    {akaClub && !m.aka?.isBye && (
                      <span className="text-[10px] font-semibold text-slate-500 shrink-0 max-w-[120px] truncate">
                        ({akaClub})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1.5 pt-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="w-1.5 h-3.5 rounded-xs bg-blue-600 shrink-0" />
                      {aoLbl && !m.ao?.isBye && <VietnamFlagIcon className="w-5 h-3.5" />}
                      <span
                        className={`font-bold truncate ${
                          !aoLbl || m.ao?.isBye ? 'text-slate-400 italic' : 'text-slate-900'
                        }`}
                      >
                        {aoLbl && !m.ao?.isBye ? aoLbl : 'BYE'}
                      </span>
                    </div>
                    {aoClub && !m.ao?.isBye && (
                      <span className="text-[10px] font-semibold text-slate-500 shrink-0 max-w-[120px] truncate">
                        ({aoClub})
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* BOTTOM PROGRESS + ACTIONS */}
        <div className="pt-2.5 space-y-2 shrink-0">
          <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                isDone ? 'bg-emerald-600' : 'bg-red-600'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            {onViewBracket ? (
              <button
                type="button"
                onClick={() => onViewBracket(current.content)}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Xem Sơ Đồ Này</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-slate-800 hover:bg-slate-900 text-white py-2 rounded-lg text-xs font-bold shadow cursor-pointer"
            >
              {isDone ? 'Hoàn Tất / Đóng' : 'Đóng'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
