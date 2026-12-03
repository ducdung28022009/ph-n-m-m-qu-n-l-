import React, { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import type { AudienceLiveState, PenaltyType } from '../types/tournament';
import { readAudienceState, subscribeAudienceState } from '../utils/backupStorage';
import { getParticipantLabel, isSameParticipant } from '../utils/tournamentLogic';
import { VietnamFlagIcon } from './VietnamFlagIcon';

const PENALTY_LABELS: PenaltyType[] = ['C1', 'C2', 'C3', 'HC', 'HS'];

export const AudienceView: React.FC = () => {
  const [live, setLive] = useState<AudienceLiveState | null>(() => readAudienceState());

  useEffect(() => {
    const unsub = subscribeAudienceState((next) => {
      setLive(next);
    });
    return unsub;
  }, []);

  const title = live?.tournamentTitle || 'GIẢI KARATE MỞ RỘNG';
  const contentName = live?.contentName || 'NỘI DUNG THI ĐẤU';
  const matName = live?.matName || 'Thảm 1';
  const match = live?.match || null;
  const timerText = live?.timerText || '01:30.0';
  const logoSrc = live?.logoSrc || '';
  const isUnder15s =
    typeof live?.timerRemainingMs === 'number' &&
    live.timerRemainingMs > 0 &&
    Math.floor(live.timerRemainingMs / 1000) <= 15;
  const audienceTimerColor = isUnder15s
    ? 'text-red-500'
    : live?.isTimerRunning
    ? 'text-white'
    : 'text-yellow-400';

  const akaName = match ? match.aka.name || match.aka.unit || 'VĐV/Đội ĐỎ (AKA)' : 'VĐV/Đội ĐỎ (AKA)';
  const aoName = match ? match.ao.name || match.ao.unit || 'VĐV/Đội XANH (AO)' : 'VĐV/Đội XANH (AO)';
  const akaClub = match?.aka?.club || (match?.aka?.unit && match.aka.unit !== akaName ? match.aka.unit : '');
  const aoClub = match?.ao?.club || (match?.ao?.unit && match.ao.unit !== aoName ? match.ao.unit : '');
  const sAka = match ? match.scoreAka || 0 : 0;
  const sAo = match ? match.scoreAo || 0 : 0;

  const pAkaArr = match?.penaltiesAka || [];
  const pAoArr = match?.penaltiesAo || [];

  const isAkaWinner = Boolean(match?.winner && isSameParticipant(match.winner, match.aka));
  const isAoWinner = Boolean(match?.winner && isSameParticipant(match.winner, match.ao));
  const winnerParticipant = isAkaWinner ? match?.aka : isAoWinner ? match?.ao : null;
  const winnerName = winnerParticipant
    ? getParticipantLabel(winnerParticipant) || (isAkaWinner ? akaName : aoName)
    : '';
  const winnerClub = winnerParticipant
    ? winnerParticipant.club ||
      (winnerParticipant.unit && winnerParticipant.unit !== winnerName
        ? winnerParticipant.unit
        : '')
    : '';

  if (winnerParticipant) {
    const isRed = isAkaWinner;
    return (
      <div
        data-testid="audience-winner-screen"
        className="bg-black text-white h-screen w-screen flex flex-col justify-between items-center p-6 md:p-10 select-none overflow-hidden font-sans"
      >
        <div className="w-full max-w-6xl border-b border-yellow-500/40 pb-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-yellow-400 font-bold text-sm md:text-base uppercase tracking-wider truncate">
              {title}
            </div>
            <div
              data-testid="audience-winner-content"
              className="text-white font-black text-xl md:text-3xl uppercase mt-1 break-words"
            >
              {contentName}
            </div>
          </div>
          <div className="border-2 border-yellow-500 rounded-xl px-4 py-1.5 bg-yellow-500/10 shrink-0">
            <span className="text-yellow-400 font-black text-lg md:text-xl uppercase tracking-widest">
              {matName}
            </span>
          </div>
        </div>

        <div className="flex-1 w-full flex items-center justify-center py-6">
          <div
            data-testid="audience-winner-card"
            data-winner-faction={isRed ? 'aka' : 'ao'}
            className={`bg-black rounded-3xl border-4 px-8 py-10 md:px-14 md:py-12 max-w-4xl w-full text-center flex flex-col items-center justify-center gap-5 ${
              isRed
                ? 'border-red-600 shadow-[0_0_60px_rgba(220,38,38,0.45)]'
                : 'border-blue-500 shadow-[0_0_60px_rgba(37,99,235,0.45)]'
            }`}
          >
            <div
              data-testid="audience-winner-color"
              className={`px-6 py-2 rounded-xl font-black text-lg md:text-2xl uppercase tracking-widest ${
                isRed ? 'bg-red-600 text-white' : 'bg-blue-600 text-white'
              }`}
            >
              {isRed ? 'ĐỎ (AKA) CHIẾN THẮNG' : 'XANH (AO) CHIẾN THẮNG'}
            </div>

            <div className="text-sm md:text-lg font-bold text-yellow-400 uppercase tracking-wide">
              Nội dung: <span className="text-white">{contentName}</span>
            </div>

            <div
              data-testid="audience-winner-name"
              className={`text-4xl md:text-6xl font-black uppercase tracking-wide flex items-center justify-center flex-wrap gap-3 leading-tight ${
                isRed ? 'text-red-500' : 'text-blue-400'
              }`}
            >
              <VietnamFlagIcon className="w-24 h-16 md:w-28 md:h-[76px] border-white/60 shrink-0 shadow" />
              <span className="break-words">{winnerName}</span>
            </div>

            {winnerClub && (
              <div
                data-testid="audience-winner-club"
                className={`text-2xl md:text-4xl font-extrabold uppercase break-words ${
                  isRed ? 'text-red-200' : 'text-blue-200'
                }`}
              >
                {winnerClub}
              </div>
            )}

            <div className="mt-2 px-6 py-2 rounded-2xl bg-slate-900/90 border border-slate-700 text-slate-200 font-black text-2xl md:text-3xl tracking-wider">
              {live?.isTeamMatch && match
                ? `${match.teamScoreAka || 0} - ${match.teamScoreAo || 0}`
                : `${sAka} - ${sAo}`}
            </div>
          </div>
        </div>

        <div className="w-full max-w-6xl border-t border-slate-800 pt-3 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-11 h-11 rounded-full bg-white p-1 border border-yellow-500 flex items-center justify-center overflow-hidden">
              {logoSrc ? (
                <img src={logoSrc} alt="Logo" className="w-full h-full object-contain" />
              ) : (
                <Shield className="w-6 h-6 text-red-600" />
              )}
            </div>
            <div>
              <div className="text-red-500 font-black text-xs uppercase">DNT KARATE DATASPORT</div>
              <div className="text-slate-400 text-[10px]">Hệ Thống Quản Lý WKF</div>
            </div>
          </div>
          <div className="text-yellow-400 font-mono font-black text-2xl md:text-3xl">
            {timerText}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-black text-white h-screen flex flex-col justify-between select-none overflow-hidden font-sans">
      <div className="bg-black text-center py-2.5 border-b border-yellow-500/40 flex justify-between items-center px-8">
        <div>
          <div className="text-yellow-400 font-bold text-base uppercase tracking-wider text-left">
            {title}
          </div>
          <div className="text-white font-black text-2xl uppercase mt-0.5 text-left">
            {contentName}
          </div>
        </div>
        {live?.isTeamMatch && match && (
          <div className="bg-red-600/20 border-2 border-red-500 px-6 py-2 rounded-2xl text-center">
            <div className="text-xs font-bold text-yellow-400 uppercase">
              Tỷ số trận thắng đồng đội
            </div>
            <div className="text-4xl font-black text-white">
              {match.teamScoreAka || 0} - {match.teamScoreAo || 0}
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 flex flex-col justify-between px-4 py-2 gap-2">
        <div
          className={`flex-1 bg-gradient-to-r from-red-950/80 to-slate-900 rounded-2xl border-2 border-red-900/60 flex items-center justify-between px-8 ${
            isAkaWinner ? 'winner-blink-aka' : ''
          }`}
        >
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="text-3xl md:text-5xl font-black text-red-500 uppercase tracking-wide flex items-center flex-wrap gap-2 leading-tight">
              {getParticipantLabel(match?.aka) && (
                <VietnamFlagIcon className="w-20 h-[54px] md:w-24 md:h-16 mr-3 border-white/50 shadow" />
              )}
              <span className="break-words">{akaName}</span>
              {match?.senshuAka && (
                <span className="bg-yellow-500 text-black px-2 py-0.5 rounded-md text-lg ml-2 font-black shrink-0">
                  SENSHU
                </span>
              )}
            </div>
            <div className="text-xl md:text-2xl font-bold text-red-300 uppercase break-words">
              {akaClub}
            </div>
            <div className="flex space-x-2 pt-1">
              {PENALTY_LABELS.map((p) => {
                const active = pAkaArr.includes(p);
                return (
                  <div
                    key={p}
                    className={`w-9 h-9 rounded-md border flex items-center justify-center font-black text-xs ${
                      active
                        ? 'bg-amber-500 border-amber-400 text-black'
                        : 'bg-red-950/40 border-red-900 text-transparent'
                    }`}
                  >
                    {active ? p : ''}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="text-red-500 font-black text-8xl md:text-9xl pl-6">{sAka}</div>
        </div>

        <div
          className={`flex-1 bg-gradient-to-r from-blue-950/80 to-slate-900 rounded-2xl border-2 border-blue-900/60 flex items-center justify-between px-8 ${
            isAoWinner ? 'winner-blink-ao' : ''
          }`}
        >
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="text-3xl md:text-5xl font-black text-blue-400 uppercase tracking-wide flex items-center flex-wrap gap-2 leading-tight">
              {getParticipantLabel(match?.ao) && (
                <VietnamFlagIcon className="w-20 h-[54px] md:w-24 md:h-16 mr-3 border-white/50 shadow" />
              )}
              <span className="break-words">{aoName}</span>
              {match?.senshuAo && (
                <span className="bg-yellow-500 text-black px-2 py-0.5 rounded-md text-lg ml-2 font-black shrink-0">
                  SENSHU
                </span>
              )}
            </div>
            <div className="text-xl md:text-2xl font-bold text-blue-200 uppercase break-words">
              {aoClub}
            </div>
            <div className="flex space-x-2 pt-1">
              {PENALTY_LABELS.map((p) => {
                const active = pAoArr.includes(p);
                return (
                  <div
                    key={p}
                    className={`w-9 h-9 rounded-md border flex items-center justify-center font-black text-xs ${
                      active
                        ? 'bg-amber-500 border-amber-400 text-black'
                        : 'bg-blue-950/40 border-blue-900 text-transparent'
                    }`}
                  >
                    {active ? p : ''}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="text-blue-400 font-black text-8xl md:text-9xl pl-6">{sAo}</div>
        </div>
      </div>

      <div className="bg-black py-3 px-8 flex justify-between items-center border-t border-slate-800">
        <div className="flex items-center space-x-6">
          <div className="border-2 border-yellow-500 rounded-xl px-6 py-2 bg-yellow-500/10">
            <span className="text-yellow-400 font-black text-2xl uppercase tracking-widest">
              {matName}
            </span>
          </div>
          <div className="flex items-center space-x-3">
            <div className="w-14 h-14 rounded-full bg-white p-1 border border-yellow-500 flex items-center justify-center overflow-hidden">
              {logoSrc ? (
                <img src={logoSrc} alt="Logo" className="w-full h-full object-contain" />
              ) : (
                <Shield className="w-8 h-8 text-red-600" />
              )}
            </div>
            <div>
              <div className="text-red-500 font-black text-xs uppercase">DNT KARATE DATASPORT</div>
              <div className="text-slate-400 text-[10px]">Hệ Thống Quản Lý WKF</div>
            </div>
          </div>
        </div>
        <div
          data-testid="audience-timer"
          className={`text-6xl md:text-8xl font-mono font-black ${audienceTimerColor} tracking-wider transition-colors duration-150`}
        >
          {timerText}
        </div>
      </div>
    </div>
  );
};
