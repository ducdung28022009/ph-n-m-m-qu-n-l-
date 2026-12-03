import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  ExternalLink,
  FileDown,
  Flag,
  Monitor,
  RotateCcw,
  Save,
  Users,
  X,
} from 'lucide-react';
import type {
  ActionHistoryItem,
  AppData,
  BracketMatch,
  Faction,
  MatchStats,
  PenaltyType,
} from '../types/tournament';
import { KATA_LIST } from '../types/tournament';
import { playLoudBeep } from '../utils/audio';
import { publishAudienceState } from '../utils/backupStorage';
import { exportActionSummaryPdf } from '../utils/exportHelpers';
import { getParticipantLabel } from '../utils/tournamentLogic';
import { AudienceView } from './AudienceView';
import { VietnamFlagIcon } from './VietnamFlagIcon';

interface ScoreboardTabProps {
  appData: AppData;
  logoSrc: string;
  initialContentName: string;
  initialMatchId: string;
  onUpdateMatch: (
    contentName: string,
    matchId: string,
    updater: (match: BracketMatch) => BracketMatch,
    reason: string,
    forceSnapshot?: boolean
  ) => void;
  onFinishMatchAndPromote: (
    contentName: string,
    matchId: string,
    winner: BracketMatch['aka'],
    reason: string
  ) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const PENALTIES: PenaltyType[] = ['C1', 'C2', 'C3', 'HC', 'HS'];

function createEmptyStats(): MatchStats {
  return {
    aka: { ipponPlus: 0, ipponMinus: 0, wazaariPlus: 0, wazaariMinus: 0, yukoPlus: 0, yukoMinus: 0 },
    ao: { ipponPlus: 0, ipponMinus: 0, wazaariPlus: 0, wazaariMinus: 0, yukoPlus: 0, yukoMinus: 0 },
  };
}

export const ScoreboardTab: React.FC<ScoreboardTabProps> = ({
  appData,
  logoSrc,
  initialContentName,
  initialMatchId,
  onUpdateMatch,
  onFinishMatchAndPromote,
  onNotify,
}) => {
  const [selectedContent, setSelectedContent] = useState(initialContentName || '');
  const [selectedMatchId, setSelectedMatchId] = useState(initialMatchId || '');
  const [mode, setMode] = useState<'kumite' | 'kata'>('kumite');

  const [customSeconds, setCustomSeconds] = useState(90);
  const [totalMs, setTotalMs] = useState(90 * 1000);
  const [isRunning, setIsRunning] = useState(false);

  const [stats, setStats] = useState<MatchStats>(createEmptyStats);
  const [actionHistory, setActionHistory] = useState<ActionHistoryItem[]>([]);

  // Kata state
  const [searchKataAka, setSearchKataAka] = useState('');
  const [searchKataAo, setSearchKataAo] = useState('');
  const [selectedKataAka, setSelectedKataAka] = useState('');
  const [selectedKataAo, setSelectedKataAo] = useState('');
  const [selectedAthAka, setSelectedAthAka] = useState('');
  const [selectedAthAo, setSelectedAthAo] = useState('');

  // Fullscreen in-app Audience modal
  const [showAudiencePreview, setShowAudiencePreview] = useState(false);

  const lastSecondRef = useRef<number>(Math.floor((90 * 1000) / 1000));

  useEffect(() => {
    if (initialContentName) setSelectedContent(initialContentName);
  }, [initialContentName]);

  useEffect(() => {
    if (initialMatchId) setSelectedMatchId(initialMatchId);
  }, [initialMatchId]);

  const activeContentObj = useMemo(
    () => appData.contents.find((c) => c.name === selectedContent),
    [appData.contents, selectedContent]
  );

  const isTeamMatch = Boolean(
    activeContentObj?.category.toLowerCase().includes('đồng đội')
  );

  const activeBracket = useMemo(
    () => appData.matches.find((m) => m.content === selectedContent),
    [appData.matches, selectedContent]
  );

  const matchOptions = useMemo(() => {
    if (!activeBracket) return [];
    const list: Array<{ roundIdx: number; match: BracketMatch }> = [];
    activeBracket.rounds.forEach((round, rIdx) => {
      round.forEach((m) => list.push({ roundIdx: rIdx, match: m }));
    });
    return list;
  }, [activeBracket]);

  const currentMatch = useMemo(() => {
    if (!selectedMatchId) return null;
    for (const b of appData.matches) {
      for (const r of b.rounds || []) {
        const found = r.find((m) => m.id === selectedMatchId);
        if (found) return found;
      }
    }
    return null;
  }, [appData.matches, selectedMatchId]);

  const contentParticipants = useMemo(() => {
    if (!selectedContent) return [];
    if (isTeamMatch) {
      return appData.teams
        .filter((t) => t.content === selectedContent)
        .map((t) => ({ label: t.unit, display: t.unit }));
    }
    return appData.athletes
      .filter((a) => a.content === selectedContent)
      .map((a) => ({
        label: a.name,
        display: a.club ? `${a.name} (${a.club})` : a.name,
      }));
  }, [appData.athletes, appData.teams, isTeamMatch, selectedContent]);

  const formatTimer = (ms: number) => {
    const safeMs = Math.max(0, ms);
    const totalSeconds = Math.floor(safeMs / 1000);
    const tenths = Math.floor((safeMs % 1000) / 100);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes < 10 ? '0' : ''}${minutes}:${seconds < 10 ? '0' : ''}${seconds}.${tenths}`;
  };

  const timerText = formatTimer(totalMs);

  // Timer interval
  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      setTotalMs((prev) => {
        if (prev <= 100) {
          playLoudBeep(1200, 700);
          setIsRunning(false);
          lastSecondRef.current = 0;
          return 0;
        }
        const next = prev - 100;
        const currSec = Math.floor(next / 1000);
        if (currSec === 15 && lastSecondRef.current !== 15) {
          playLoudBeep(1100, 500);
        }
        lastSecondRef.current = currSec;
        return next;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [isRunning]);

  // Publish live state for Audience Screen
  useEffect(() => {
    publishAudienceState({
      tournamentTitle: appData.tournamentTitle,
      contentName: selectedContent || 'NỘI DUNG THI ĐẤU',
      logoSrc,
      matName: currentMatch?.mat || activeContentObj?.mat || 'Thảm 1',
      match: currentMatch,
      timerText,
      isTeamMatch,
      mode,
      isTimerRunning: isRunning,
      timerRemainingMs: totalMs,
    });
  }, [
    appData.tournamentTitle,
    selectedContent,
    logoSrc,
    currentMatch,
    activeContentObj?.mat,
    timerText,
    isTeamMatch,
    mode,
    isRunning,
    totalMs,
  ]);

  // Reset local stats & timer when switching match
  useEffect(() => {
    setStats(createEmptyStats());
    setActionHistory([]);
    setIsRunning(false);
    setTotalMs(customSeconds * 1000);
    lastSecondRef.current = customSeconds;
    setSelectedAthAka(getParticipantLabel(currentMatch?.aka));
    setSelectedAthAo(getParticipantLabel(currentMatch?.ao));
    setSelectedKataAka(currentMatch?.kataAkaName || '');
    setSelectedKataAo(currentMatch?.kataAoName || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMatchId]);

  const appendHistory = (faction: Faction, text: string) => {
    if (!currentMatch) return;
    const label =
      faction === 'aka'
        ? getParticipantLabel(currentMatch.aka) || 'AKA'
        : getParticipantLabel(currentMatch.ao) || 'AO';
    setActionHistory((prev) => [
      {
        time: timerText,
        faction,
        text: `${faction === 'aka' ? 'ĐỎ' : 'XANH'} (${label}): ${text}`,
      },
      ...prev.slice(0, 29),
    ]);
  };

  const handleUpdateScore = (
    faction: Faction,
    pts: number,
    label: string,
    pointType: 0 | 1 | 2 | 3
  ) => {
    if (!currentMatch || !selectedContent) {
      onNotify('Vui lòng chọn nội dung và trận đấu trước!', 'error');
      return;
    }

    if (pointType === 3) {
      setStats((prev) => ({
        ...prev,
        [faction]: {
          ...prev[faction],
          ipponPlus: prev[faction].ipponPlus + (pts > 0 ? 1 : 0),
          ipponMinus: prev[faction].ipponMinus + (pts < 0 ? 1 : 0),
        },
      }));
    } else if (pointType === 2) {
      setStats((prev) => ({
        ...prev,
        [faction]: {
          ...prev[faction],
          wazaariPlus: prev[faction].wazaariPlus + (pts > 0 ? 1 : 0),
          wazaariMinus: prev[faction].wazaariMinus + (pts < 0 ? 1 : 0),
        },
      }));
    } else if (pointType === 1) {
      setStats((prev) => ({
        ...prev,
        [faction]: {
          ...prev[faction],
          yukoPlus: prev[faction].yukoPlus + (pts > 0 ? 1 : 0),
          yukoMinus: prev[faction].yukoMinus + (pts < 0 ? 1 : 0),
        },
      }));
    }

    onUpdateMatch(
      selectedContent,
      currentMatch.id,
      (m) => ({
        ...m,
        scoreAka: faction === 'aka' ? Math.max(0, (m.scoreAka || 0) + pts) : m.scoreAka,
        scoreAo: faction === 'ao' ? Math.max(0, (m.scoreAo || 0) + pts) : m.scoreAo,
      }),
      `Cập nhật điểm (${faction.toUpperCase()} ${pts > 0 ? `+${pts}` : pts})`
    );
    appendHistory(faction, label);
  };

  const handleToggleSenshu = (faction: Faction) => {
    if (!currentMatch || !selectedContent) return;
    onUpdateMatch(
      selectedContent,
      currentMatch.id,
      (m) => {
        if (faction === 'aka') {
          const next = !m.senshuAka;
          return { ...m, senshuAka: next, senshuAo: next ? false : m.senshuAo };
        }
        const next = !m.senshuAo;
        return { ...m, senshuAo: next, senshuAka: next ? false : m.senshuAka };
      },
      `Cập nhật Senshu (${faction.toUpperCase()})`
    );
  };

  const handleAddPenalty = (faction: Faction, penalty: PenaltyType) => {
    if (!currentMatch || !selectedContent) return;
    onUpdateMatch(
      selectedContent,
      currentMatch.id,
      (m) => ({
        ...m,
        penaltiesAka: faction === 'aka' ? [...(m.penaltiesAka || []), penalty] : m.penaltiesAka,
        penaltiesAo: faction === 'ao' ? [...(m.penaltiesAo || []), penalty] : m.penaltiesAo,
      }),
      `Phạm lỗi ${penalty} (${faction.toUpperCase()})`
    );
    appendHistory(faction, `Phạm lỗi ${penalty}`);
  };

  const handleRemoveSpecificPenalty = (faction: Faction, penalty: PenaltyType) => {
    if (!currentMatch || !selectedContent) return;
    const list = faction === 'aka' ? currentMatch.penaltiesAka || [] : currentMatch.penaltiesAo || [];
    const idx = list.lastIndexOf(penalty);
    if (idx === -1) {
      onNotify(`VĐV này chưa phạm lỗi ${penalty}!`, 'info');
      return;
    }
    onUpdateMatch(
      selectedContent,
      currentMatch.id,
      (m) => {
        const nextList = [...(faction === 'aka' ? m.penaltiesAka || [] : m.penaltiesAo || [])];
        const lastIdx = nextList.lastIndexOf(penalty);
        if (lastIdx !== -1) nextList.splice(lastIdx, 1);
        return faction === 'aka' ? { ...m, penaltiesAka: nextList } : { ...m, penaltiesAo: nextList };
      },
      `Xóa lỗi ${penalty} (${faction.toUpperCase()})`
    );
    appendHistory(faction, `Xóa lỗi ${penalty}`);
  };

  const handleResetPenalties = (faction: Faction) => {
    if (!currentMatch || !selectedContent) return;
    onUpdateMatch(
      selectedContent,
      currentMatch.id,
      (m) =>
        faction === 'aka' ? { ...m, penaltiesAka: [] } : { ...m, penaltiesAo: [] },
      `Xóa hết lỗi (${faction.toUpperCase()})`
    );
  };

  const handleResetMatchScore = () => {
    if (!currentMatch || !selectedContent) {
      onNotify('Vui lòng chọn trận đấu trước!', 'error');
      return;
    }
    onUpdateMatch(
      selectedContent,
      currentMatch.id,
      (m) => ({
        ...m,
        scoreAka: 0,
        scoreAo: 0,
        senshuAka: false,
        senshuAo: false,
        penaltiesAka: [],
        penaltiesAo: [],
        winner: null,
      }),
      'Xóa tỉ số trận đấu',
      true
    );
    setStats(createEmptyStats());
    setActionHistory([]);
    setIsRunning(false);
    setTotalMs(customSeconds * 1000);
    onNotify('Đã xóa toàn bộ tỉ số trận đấu hiện tại!', 'success');
  };

  const handleResetTeamMatchScore = () => {
    if (!currentMatch || !selectedContent) return;
    onUpdateMatch(
      selectedContent,
      currentMatch.id,
      (m) => ({ ...m, teamScoreAka: 0, teamScoreAo: 0 }),
      'Đặt lại tỷ số đồng đội về 0 - 0',
      true
    );
    onNotify('Đã đặt lại tỷ số đồng đội về 0 - 0!', 'success');
  };

  const publishWinnerToAudience = (winner: BracketMatch['aka']) => {
    if (!currentMatch) return;
    publishAudienceState({
      tournamentTitle: appData.tournamentTitle,
      contentName: selectedContent || 'NỘI DUNG THI ĐẤU',
      logoSrc,
      matName: currentMatch.mat || activeContentObj?.mat || 'Thảm 1',
      match: { ...currentMatch, winner },
      timerText,
      isTeamMatch,
      mode,
      isTimerRunning: false,
      timerRemainingMs: totalMs,
    });
  };

  const handleDeclareWinner = (faction: Faction) => {
    if (!currentMatch || !selectedContent) return;
    if (isTeamMatch) {
      const nextAka = (currentMatch.teamScoreAka || 0) + (faction === 'aka' ? 1 : 0);
      const nextAo = (currentMatch.teamScoreAo || 0) + (faction === 'ao' ? 1 : 0);
      onUpdateMatch(
        selectedContent,
        currentMatch.id,
        (m) => ({ ...m, teamScoreAka: nextAka, teamScoreAo: nextAo }),
        `Đồng đội: ${faction.toUpperCase()} thắng 1 trận đơn (${nextAka}-${nextAo})`,
        true
      );
      appendHistory(faction, `Thắng 1 trận đơn đồng đội! Tỷ số đội: ${nextAka} - ${nextAo}`);
      onNotify(
        `Đội ${faction === 'aka' ? 'ĐỎ (AKA)' : 'XANH (AO)'} thắng 1 trận đơn! Tỷ số: ${nextAka} - ${nextAo}`,
        'success'
      );
      return;
    }

    const winner = faction === 'aka' ? currentMatch.aka : currentMatch.ao;
    setIsRunning(false);
    publishWinnerToAudience(winner);
    onFinishMatchAndPromote(
      selectedContent,
      currentMatch.id,
      winner,
      `Xác định ${faction === 'aka' ? 'ĐỎ (AKA)' : 'XANH (AO)'} thắng trận`
    );
    onNotify(`Đã xác định ${faction === 'aka' ? 'ĐỎ (AKA)' : 'XANH (AO)'} THẮNG trận đấu!`, 'success');
  };

  const handleFinishIndividualOrTeam = () => {
    if (!currentMatch || !selectedContent) return;
    if (isTeamMatch) {
      const tAka = currentMatch.teamScoreAka || 0;
      const tAo = currentMatch.teamScoreAo || 0;
      if (tAka === tAo) {
        onNotify('Tỷ số các trận đơn đang hòa nhau, cần phân định thắng thua trước!', 'error');
        return;
      }
      const winner = tAka > tAo ? currentMatch.aka : currentMatch.ao;
      setIsRunning(false);
      publishWinnerToAudience(winner);
      onFinishMatchAndPromote(
        selectedContent,
        currentMatch.id,
        winner,
        `Kết thúc trận đồng đội (${tAka}-${tAo})`
      );
      onNotify(
        `Trận đồng đội kết thúc! Đội thắng chung cuộc: ${getParticipantLabel(winner)} (${tAka} - ${tAo})`,
        'success'
      );
      return;
    }

    const sAka = currentMatch.scoreAka || 0;
    const sAo = currentMatch.scoreAo || 0;
    if (sAka === sAo && !currentMatch.senshuAka && !currentMatch.senshuAo) {
      onNotify('Tỷ số đang hòa và chưa có Senshu, vui lòng chọn bên thắng hoặc Senshu!', 'error');
      return;
    }
    const winner =
      sAka > sAo || (sAka === sAo && currentMatch.senshuAka) ? currentMatch.aka : currentMatch.ao;
    setIsRunning(false);
    publishWinnerToAudience(winner);
    onFinishMatchAndPromote(
      selectedContent,
      currentMatch.id,
      winner,
      `Kết thúc trận (${sAka}-${sAo})`
    );
    onNotify(`Trận đấu kết thúc! Người thắng: ${getParticipantLabel(winner)}`, 'success');
  };

  const akaTeamObj = useMemo(
    () => appData.teams.find((t) => t.unit === currentMatch?.aka.unit),
    [appData.teams, currentMatch?.aka.unit]
  );
  const aoTeamObj = useMemo(
    () => appData.teams.find((t) => t.unit === currentMatch?.ao.unit),
    [appData.teams, currentMatch?.ao.unit]
  );

  const filteredKataAka = KATA_LIST.filter((k) =>
    k.name.toLowerCase().includes(searchKataAka.trim().toLowerCase())
  );
  const filteredKataAo = KATA_LIST.filter((k) =>
    k.name.toLowerCase().includes(searchKataAo.trim().toLowerCase())
  );

  const timerSeconds = Math.floor(totalMs / 1000);
  const timerColor =
    totalMs > 0 && timerSeconds <= 15
      ? 'text-red-400'
      : isRunning
      ? 'text-white'
      : 'text-yellow-400';

  return (
    <div className="space-y-6">
      {/* TOP BAR */}
      <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex flex-col md:flex-row justify-between items-center gap-4 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full md:flex-1">
          <div>
            <label htmlFor="sb-select-content" className="block text-xs font-bold text-slate-500 mb-1">
              1. Chọn Nội Dung
            </label>
            <select
              id="sb-select-content"
              value={selectedContent}
              onChange={(e) => {
                setSelectedContent(e.target.value);
                setSelectedMatchId('');
              }}
              className="w-full border rounded-lg px-3 py-2 text-sm font-bold outline-none text-red-600 bg-white"
            >
              <option value="">-- Chọn Nội Dung --</option>
              {appData.contents.map((c) => (
                <option key={String(c.id)} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sb-select-match" className="block text-xs font-bold text-slate-500 mb-1">
              2. Chọn Trận Đấu
            </label>
            <select
              id="sb-select-match"
              value={selectedMatchId}
              onChange={(e) => setSelectedMatchId(e.target.value)}
              className="w-full border rounded-lg px-3 py-2 text-sm font-bold outline-none text-blue-600 bg-white"
            >
              <option value="">-- Chọn Trận --</option>
              {matchOptions.map(({ roundIdx, match }) => {
                const akaLabel = getParticipantLabel(match.aka);
                const akaClub = match.aka?.club && match.aka.club !== akaLabel ? ` (${match.aka.club})` : '';
                const aoLabel = getParticipantLabel(match.ao);
                const aoClub = match.ao?.club && match.ao.club !== aoLabel ? ` (${match.ao.club})` : '';
                return (
                  <option key={match.id} value={match.id}>
                    [Vòng {roundIdx + 1}] Trận {match.matchNum}:{' '}
                    {akaLabel ? `${akaLabel}${akaClub}` : 'TBD'} vs{' '}
                    {aoLabel ? `${aoLabel}${aoClub}` : 'TBD'}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label htmlFor="sb-mode-select" className="block text-xs font-bold text-slate-500 mb-1">
              3. Chế Độ Chấm Điểm
            </label>
            <select
              id="sb-mode-select"
              value={mode}
              onChange={(e) => setMode(e.target.value as 'kumite' | 'kata')}
              className="w-full border rounded-lg px-3 py-2 text-sm font-bold outline-none bg-white text-slate-900"
            >
              <option value="kumite">Kumite (Đối Kháng)</option>
              <option value="kata">Kata (Chấm Điểm WKF)</option>
            </select>
          </div>
        </div>

        <div className="flex items-center space-x-2 flex-wrap gap-2">
          <button
            type="button"
            onClick={handleResetMatchScore}
            className="bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-2.5 rounded-lg text-xs font-bold shadow flex items-center space-x-1.5 whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Xóa Tỉ Số</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAudiencePreview(true)}
            className="bg-red-600 hover:bg-red-700 text-white px-4 py-2.5 rounded-lg text-xs font-bold shadow flex items-center space-x-2 whitespace-nowrap cursor-pointer"
          >
            <Monitor className="w-4 h-4 text-yellow-300" />
            <span>Mở Màn Hình Khán Giả</span>
          </button>
          {typeof window !== 'undefined' && window.dntDesktop?.isDesktopApp ? (
            <button
              type="button"
              onClick={() => void window.dntDesktop?.openAudienceWindow()}
              className="bg-slate-800 hover:bg-slate-900 text-white px-3 py-2.5 rounded-lg text-xs font-bold shadow flex items-center space-x-1.5 whitespace-nowrap cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Cửa Sổ TV</span>
            </button>
          ) : (
            <a
              href="#audience"
              target="_blank"
              rel="noopener noreferrer"
              className="bg-slate-800 hover:bg-slate-900 text-white px-3 py-2.5 rounded-lg text-xs font-bold shadow flex items-center space-x-1.5 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Tab TV</span>
            </a>
          )}
        </div>
      </div>

      {/* KATA CONTROL */}
      {mode === 'kata' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-white p-6 rounded-2xl border-2 border-slate-200 shadow-md">
          <div className="bg-red-50 p-5 rounded-2xl border-2 border-red-200 space-y-4">
            <div className="flex items-center space-x-2 border-b border-red-200 pb-2">
              <span className="w-4 h-4 rounded-full bg-red-600 inline-block shadow" />
              <h3 className="text-md font-black text-red-600 uppercase">AKA (ĐỎ)</h3>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-600">Kata:</label>
              <input
                type="text"
                value={searchKataAka}
                onChange={(e) => setSearchKataAka(e.target.value)}
                placeholder="Tìm kata..."
                className="w-full border rounded-lg px-3 py-2 text-sm outline-none bg-white text-slate-900"
              />
              <select
                aria-label="Chọn bài Kata AKA"
                value={selectedKataAka}
                onChange={(e) => {
                  setSelectedKataAka(e.target.value);
                  if (currentMatch && selectedContent) {
                    onUpdateMatch(
                      selectedContent,
                      currentMatch.id,
                      (m) => ({ ...m, kataAkaName: e.target.value }),
                      `Chọn bài Kata AKA: ${e.target.value}`
                    );
                  }
                }}
                className="w-full border rounded-lg px-3 py-2 text-sm font-bold outline-none mt-1 bg-white text-slate-900"
              >
                <option value="">-- Chọn Kata --</option>
                {filteredKataAka.map((k) => (
                  <option key={k.id} value={k.name}>
                    {k.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                {(selectedAthAka || getParticipantLabel(currentMatch?.aka)) && (
                  <VietnamFlagIcon className="w-6 h-4" />
                )}
                <span>VĐV / Đội:</span>
              </label>
              <select
                aria-label="Chọn VĐV Kata AKA"
                value={selectedAthAka}
                onChange={(e) => setSelectedAthAka(e.target.value)}
                className="w-full border rounded-lg px-3 py-2 text-sm font-bold outline-none bg-white text-slate-900"
              >
                <option value="">-- Chọn VĐV / Đội --</option>
                {contentParticipants.map((item) => (
                  <option key={item.display} value={item.label}>
                    {item.display}
                  </option>
                ))}
              </select>
              <input
                type="text"
                readOnly
                value={
                  contentParticipants.find(
                    (item) => item.label === (selectedAthAka || getParticipantLabel(currentMatch?.aka))
                  )?.display ||
                  selectedAthAka ||
                  getParticipantLabel(currentMatch?.aka) ||
                  ''
                }
                placeholder="HỌ TÊN VĐV AKA"
                className="w-full border rounded-lg px-3 py-2 text-sm font-extrabold bg-white text-red-600 mt-1"
              />
            </div>
            <div className="flex items-center justify-center space-x-6 pt-3">
              <button
                type="button"
                aria-label="Trừ 1 điểm Kata AKA"
                onClick={() => handleUpdateScore('aka', -1, 'Trừ 1 điểm (-1)', 1)}
                className="w-12 h-12 bg-red-200 text-red-800 font-black text-2xl rounded-xl shadow flex items-center justify-center cursor-pointer"
              >
                -
              </button>
              <span className="text-4xl font-black text-slate-800">
                {currentMatch?.scoreAka || 0}
              </span>
              <button
                type="button"
                aria-label="Cộng 1 điểm Kata AKA"
                onClick={() => handleUpdateScore('aka', 1, 'Cộng 1 điểm (+1)', 1)}
                className="w-12 h-12 bg-emerald-600 text-white font-black text-2xl rounded-xl shadow flex items-center justify-center cursor-pointer"
              >
                +
              </button>
            </div>
          </div>

          <div className="bg-blue-50 p-5 rounded-2xl border-2 border-blue-200 space-y-4">
            <div className="flex items-center space-x-2 border-b border-blue-200 pb-2">
              <span className="w-4 h-4 rounded-full bg-blue-600 inline-block shadow" />
              <h3 className="text-md font-black text-blue-600 uppercase">AO (XANH)</h3>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-600">Kata:</label>
              <input
                type="text"
                value={searchKataAo}
                onChange={(e) => setSearchKataAo(e.target.value)}
                placeholder="Tìm kata..."
                className="w-full border rounded-lg px-3 py-2 text-sm outline-none bg-white text-slate-900"
              />
              <select
                aria-label="Chọn bài Kata AO"
                value={selectedKataAo}
                onChange={(e) => {
                  setSelectedKataAo(e.target.value);
                  if (currentMatch && selectedContent) {
                    onUpdateMatch(
                      selectedContent,
                      currentMatch.id,
                      (m) => ({ ...m, kataAoName: e.target.value }),
                      `Chọn bài Kata AO: ${e.target.value}`
                    );
                  }
                }}
                className="w-full border rounded-lg px-3 py-2 text-sm font-bold outline-none mt-1 bg-white text-slate-900"
              >
                <option value="">-- Chọn Kata --</option>
                {filteredKataAo.map((k) => (
                  <option key={k.id} value={k.name}>
                    {k.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                {(selectedAthAo || getParticipantLabel(currentMatch?.ao)) && (
                  <VietnamFlagIcon className="w-6 h-4" />
                )}
                <span>VĐV / Đội:</span>
              </label>
              <select
                aria-label="Chọn VĐV Kata AO"
                value={selectedAthAo}
                onChange={(e) => setSelectedAthAo(e.target.value)}
                className="w-full border rounded-lg px-3 py-2 text-sm font-bold outline-none bg-white text-slate-900"
              >
                <option value="">-- Chọn VĐV / Đội --</option>
                {contentParticipants.map((item) => (
                  <option key={item.display} value={item.label}>
                    {item.display}
                  </option>
                ))}
              </select>
              <input
                type="text"
                readOnly
                value={
                  contentParticipants.find(
                    (item) => item.label === (selectedAthAo || getParticipantLabel(currentMatch?.ao))
                  )?.display ||
                  selectedAthAo ||
                  getParticipantLabel(currentMatch?.ao) ||
                  ''
                }
                placeholder="HỌ TÊN VĐV AO"
                className="w-full border rounded-lg px-3 py-2 text-sm font-extrabold bg-white text-blue-600 mt-1"
              />
            </div>
            <div className="flex items-center justify-center space-x-6 pt-3">
              <button
                type="button"
                aria-label="Trừ 1 điểm Kata AO"
                onClick={() => handleUpdateScore('ao', -1, 'Trừ 1 điểm (-1)', 1)}
                className="w-12 h-12 bg-blue-200 text-blue-800 font-black text-2xl rounded-xl shadow flex items-center justify-center cursor-pointer"
              >
                -
              </button>
              <span className="text-4xl font-black text-slate-800">
                {currentMatch?.scoreAo || 0}
              </span>
              <button
                type="button"
                aria-label="Cộng 1 điểm Kata AO"
                onClick={() => handleUpdateScore('ao', 1, 'Cộng 1 điểm (+1)', 1)}
                className="w-12 h-12 bg-emerald-600 text-white font-black text-2xl rounded-xl shadow flex items-center justify-center cursor-pointer"
              >
                +
              </button>
            </div>
          </div>

          <div className="col-span-1 md:col-span-2 pt-2">
            <button
              type="button"
              onClick={handleFinishIndividualOrTeam}
              className="w-full bg-cyan-700 hover:bg-cyan-600 text-white font-black py-3.5 rounded-xl shadow-lg text-base uppercase tracking-wider cursor-pointer"
            >
              Gửi Kết Quả Về Sơ Đồ Thi Đấu
            </button>
          </div>
        </div>
      ) : (
        /* KUMITE CONTROL */
        <div className="space-y-4 pt-1">
          {isTeamMatch && (
            <div className="bg-indigo-50 border-2 border-indigo-300 p-4 rounded-2xl shadow-sm space-y-3">
              <div className="flex justify-between items-center">
                <h3 className="text-xs font-black text-indigo-900 uppercase tracking-wide flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-blue-600" />
                  <span>Chọn Thành Viên Thi Đấu Trận Đơn (Kumite Đồng Đội)</span>
                </h3>
                <button
                  type="button"
                  onClick={handleResetTeamMatchScore}
                  className="bg-amber-600 hover:bg-amber-700 text-white px-3 py-1 rounded text-xs font-bold shadow flex items-center space-x-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Xóa Tỉ Số Đồng Đội</span>
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-red-50 p-3 rounded-xl border border-red-200">
                  <label className="block text-xs font-black text-red-700 mb-1">
                    VĐV Đội Đỏ (AKA) ra sân trận này:
                  </label>
                  <select
                    aria-label="Chọn VĐV Đội Đỏ ra sân"
                    value={currentMatch?.activeMemberAka || ''}
                    onChange={(e) => {
                      if (currentMatch && selectedContent) {
                        onUpdateMatch(
                          selectedContent,
                          currentMatch.id,
                          (m) => ({ ...m, activeMemberAka: e.target.value }),
                          `Chọn VĐV AKA ra sân: ${e.target.value}`
                        );
                      }
                    }}
                    className="w-full border-2 border-red-300 rounded-lg px-3 py-2 text-xs font-bold outline-none bg-white text-slate-900"
                  >
                    <option value="">-- Chọn VĐV Đội Đỏ ra sân --</option>
                    {akaTeamObj?.mainMembers.map((m) => (
                      <option key={m} value={m}>
                        {m} ({akaTeamObj.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="bg-blue-50 p-3 rounded-xl border border-blue-200">
                  <label className="block text-xs font-black text-blue-700 mb-1">
                    VĐV Đội Xanh (AO) ra sân trận này:
                  </label>
                  <select
                    aria-label="Chọn VĐV Đội Xanh ra sân"
                    value={currentMatch?.activeMemberAo || ''}
                    onChange={(e) => {
                      if (currentMatch && selectedContent) {
                        onUpdateMatch(
                          selectedContent,
                          currentMatch.id,
                          (m) => ({ ...m, activeMemberAo: e.target.value }),
                          `Chọn VĐV AO ra sân: ${e.target.value}`
                        );
                      }
                    }}
                    className="w-full border-2 border-blue-300 rounded-lg px-3 py-2 text-xs font-bold outline-none bg-white text-slate-900"
                  >
                    <option value="">-- Chọn VĐV Đội Xanh ra sân --</option>
                    {aoTeamObj?.mainMembers.map((m) => (
                      <option key={m} value={m}>
                        {m} ({aoTeamObj.unit})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <div className="space-y-4 bg-slate-50 p-5 rounded-xl border border-slate-200 shadow-sm">
              {/* TIMER CONTROLS */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isRunning && totalMs > 0) setIsRunning(true);
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg font-bold text-sm shadow cursor-pointer"
                  >
                    Start
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRunning(false)}
                    className="bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded-lg font-bold text-sm shadow cursor-pointer"
                  >
                    Pause
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsRunning(false);
                      setTotalMs(customSeconds * 1000);
                      lastSecondRef.current = customSeconds;
                    }}
                    className="bg-slate-600 hover:bg-slate-700 text-white px-4 py-2 rounded-lg font-bold text-sm shadow cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
                <div className="flex items-center space-x-2 text-sm font-semibold">
                  <span>Giây:</span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.max(0, customSeconds - 10);
                      setCustomSeconds(next);
                      if (!isRunning) setTotalMs(next * 1000);
                    }}
                    className="px-2 py-1 bg-slate-200 rounded font-bold cursor-pointer"
                  >
                    -10s
                  </button>
                  <input
                    type="number"
                    aria-label="Số giây đồng hồ"
                    value={customSeconds}
                    onChange={(e) => setCustomSeconds(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    className="w-16 text-center border rounded font-mono font-bold text-sm py-1 bg-white text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = customSeconds + 10;
                      setCustomSeconds(next);
                      if (!isRunning) setTotalMs(next * 1000);
                    }}
                    className="px-2 py-1 bg-slate-200 rounded font-bold cursor-pointer"
                  >
                    +10s
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsRunning(false);
                      setTotalMs(customSeconds * 1000);
                      lastSecondRef.current = customSeconds;
                    }}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    Set
                  </button>
                </div>
              </div>

              {/* AKA CONTROLS */}
              <div className="space-y-2 bg-red-50 p-3 rounded-xl border border-red-200">
                <div className="flex justify-between items-center">
                  <div className="text-xs font-bold text-red-600 uppercase">Thao tác Đỏ (AKA)</div>
                  <button
                    type="button"
                    onClick={() => handleDeclareWinner('aka')}
                    className="bg-red-700 hover:bg-red-800 text-white px-3 py-1 rounded text-xs font-black shadow cursor-pointer"
                  >
                    👑 ĐỎ THẮNG TRẬN NÀY
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 items-center">
                  <button
                    type="button"
                    onClick={() => handleToggleSenshu('aka')}
                    className={`px-2.5 py-2 rounded text-xs font-bold shadow cursor-pointer ${
                      currentMatch?.senshuAka
                        ? 'bg-yellow-400 text-black border-2 border-black'
                        : 'bg-red-600 text-white'
                    }`}
                  >
                    {currentMatch?.senshuAka ? '✓ SENSHU' : 'Senshu'}
                  </button>
                  <span className="text-slate-300 font-bold">|</span>
                  <button
                    type="button"
                    onClick={() => handleUpdateScore('aka', 3, 'Cộng Ippon (+3)', 3)}
                    className="bg-red-600 text-white px-2.5 py-2 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    +3 Ippon
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateScore('aka', 2, 'Cộng Waza-ari (+2)', 2)}
                    className="bg-red-600 text-white px-2.5 py-2 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    +2 Waza-ari
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateScore('aka', 1, 'Cộng Yuko (+1)', 1)}
                    className="bg-red-600 text-white px-2.5 py-2 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    +1 Yuko
                  </button>
                  <span className="text-slate-300 font-bold">|</span>
                  <button
                    type="button"
                    aria-label="Trừ 3 điểm AKA"
                    onClick={() => handleUpdateScore('aka', -3, 'Trừ 3 điểm (-3)', 3)}
                    className="bg-red-200 text-red-800 px-2 py-2 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    -3
                  </button>
                  <button
                    type="button"
                    aria-label="Trừ 2 điểm AKA"
                    onClick={() => handleUpdateScore('aka', -2, 'Trừ 2 điểm (-2)', 2)}
                    className="bg-red-200 text-red-800 px-2 py-2 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    -2
                  </button>
                  <button
                    type="button"
                    aria-label="Trừ 1 điểm AKA"
                    onClick={() => handleUpdateScore('aka', -1, 'Trừ 1 điểm (-1)', 1)}
                    className="bg-red-200 text-red-800 px-2 py-2 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    -1
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 items-center pt-2 border-t border-red-200">
                  <span className="text-[11px] font-bold text-red-700 mr-1">Lỗi WKF:</span>
                  {PENALTIES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleAddPenalty('aka', p)}
                      className={`px-2.5 py-1 rounded text-xs font-bold shadow cursor-pointer ${
                        p === 'HC'
                          ? 'bg-red-600 hover:bg-red-700 text-white font-black'
                          : p === 'HS'
                          ? 'bg-red-900 hover:bg-red-950 text-white font-black'
                          : 'bg-amber-100 hover:bg-amber-200 text-amber-800 border border-amber-300'
                      }`}
                    >
                      {p === 'HC' ? 'Hansoku-chui' : p === 'HS' ? 'Hansoku' : p}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleResetPenalties('aka')}
                    className="text-[10px] text-slate-500 hover:text-red-600 underline ml-auto cursor-pointer"
                  >
                    Xóa hết lỗi
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 items-center pt-1.5 border-t border-dashed border-red-200">
                  <span className="text-[10px] font-bold text-red-600 mr-1">Xóa lỗi:</span>
                  {PENALTIES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      aria-label={`Xóa lỗi ${p} AKA`}
                      onClick={() => handleRemoveSpecificPenalty('aka', p)}
                      className="bg-red-100 hover:bg-red-200 text-red-700 border border-red-300 px-2 py-0.5 rounded text-[10px] font-bold shadow cursor-pointer"
                    >
                      -{p}
                    </button>
                  ))}
                </div>
              </div>

              {/* AO CONTROLS */}
              <div className="space-y-2 bg-blue-50 p-3 rounded-xl border border-blue-200">
                <div className="flex justify-between items-center">
                  <div className="text-xs font-bold text-blue-600 uppercase">Thao tác Xanh (AO)</div>
                  <button
                    type="button"
                    onClick={() => handleDeclareWinner('ao')}
                    className="bg-blue-700 hover:bg-blue-800 text-white px-3 py-1 rounded text-xs font-black shadow cursor-pointer"
                  >
                    👑 XANH THẮNG TRẬN NÀY
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 items-center">
                  <button
                    type="button"
                    onClick={() => handleToggleSenshu('ao')}
                    className={`px-2.5 py-2 rounded text-xs font-bold shadow cursor-pointer ${
                      currentMatch?.senshuAo
                        ? 'bg-yellow-400 text-black border-2 border-black'
                        : 'bg-blue-600 text-white'
                    }`}
                  >
                    {currentMatch?.senshuAo ? '✓ SENSHU' : 'Senshu'}
                  </button>
                  <span className="text-slate-300 font-bold">|</span>
                  <button
                    type="button"
                    onClick={() => handleUpdateScore('ao', 3, 'Cộng Ippon (+3)', 3)}
                    className="bg-blue-600 text-white px-2.5 py-2 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    +3 Ippon
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateScore('ao', 2, 'Cộng Waza-ari (+2)', 2)}
                    className="bg-blue-600 text-white px-2.5 py-2 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    +2 Waza-ari
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateScore('ao', 1, 'Cộng Yuko (+1)', 1)}
                    className="bg-blue-600 text-white px-2.5 py-2 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    +1 Yuko
                  </button>
                  <span className="text-slate-300 font-bold">|</span>
                  <button
                    type="button"
                    aria-label="Trừ 3 điểm AO"
                    onClick={() => handleUpdateScore('ao', -3, 'Trừ 3 điểm (-3)', 3)}
                    className="bg-blue-200 text-blue-800 px-2 py-2 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    -3
                  </button>
                  <button
                    type="button"
                    aria-label="Trừ 2 điểm AO"
                    onClick={() => handleUpdateScore('ao', -2, 'Trừ 2 điểm (-2)', 2)}
                    className="bg-blue-200 text-blue-800 px-2 py-2 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    -2
                  </button>
                  <button
                    type="button"
                    aria-label="Trừ 1 điểm AO"
                    onClick={() => handleUpdateScore('ao', -1, 'Trừ 1 điểm (-1)', 1)}
                    className="bg-blue-200 text-blue-800 px-2 py-2 rounded text-xs font-bold shadow cursor-pointer"
                  >
                    -1
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 items-center pt-2 border-t border-blue-200">
                  <span className="text-[11px] font-bold text-blue-700 mr-1">Lỗi WKF:</span>
                  {PENALTIES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleAddPenalty('ao', p)}
                      className={`px-2.5 py-1 rounded text-xs font-bold shadow cursor-pointer ${
                        p === 'HC'
                          ? 'bg-blue-600 hover:bg-blue-700 text-white font-black'
                          : p === 'HS'
                          ? 'bg-blue-900 hover:bg-blue-950 text-white font-black'
                          : 'bg-amber-100 hover:bg-amber-200 text-amber-800 border border-amber-300'
                      }`}
                    >
                      {p === 'HC' ? 'Hansoku-chui' : p === 'HS' ? 'Hansoku' : p}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleResetPenalties('ao')}
                    className="text-[10px] text-slate-500 hover:text-red-600 underline ml-auto cursor-pointer"
                  >
                    Xóa hết lỗi
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 items-center pt-1.5 border-t border-dashed border-blue-200">
                  <span className="text-[10px] font-bold text-blue-600 mr-1">Xóa lỗi:</span>
                  {PENALTIES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      aria-label={`Xóa lỗi ${p} AO`}
                      onClick={() => handleRemoveSpecificPenalty('ao', p)}
                      className="bg-blue-100 hover:bg-blue-200 text-blue-700 border border-blue-300 px-2 py-0.5 rounded text-[10px] font-bold shadow cursor-pointer"
                    >
                      -{p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={handleFinishIndividualOrTeam}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl shadow text-sm cursor-pointer flex items-center justify-center space-x-2"
                >
                  <Save className="w-4 h-4" />
                  <span>Lưu Kết Quả Trận Đơn Này &amp; Chuyển Lên Sơ Đồ</span>
                </button>
                <button
                  type="button"
                  onClick={handleFinishIndividualOrTeam}
                  className="w-full bg-red-700 hover:bg-red-800 text-white font-black py-3 rounded-xl shadow-lg text-sm uppercase tracking-wider cursor-pointer flex items-center justify-center space-x-2 border-2 border-yellow-400"
                >
                  <Flag className="w-4 h-4 text-yellow-300" />
                  <span>Kết Thúc Toàn Bộ Trận Đấu (Xác Định Đội Thắng Chung Cuộc)</span>
                </button>
              </div>
            </div>

            {/* PREVIEW & ACTION HISTORY */}
            <div className="space-y-4 flex flex-col justify-between">
              <div className="bg-slate-900 rounded-xl p-4 text-white border border-slate-800 shadow-md space-y-3">
                <div className="text-center pb-2 border-b border-slate-800 flex justify-between items-center">
                  <div className="text-xs font-black text-yellow-400 uppercase">
                    {selectedContent || 'NỘI DUNG'}
                  </div>
                  {isTeamMatch && currentMatch && (
                    <div className="bg-red-600/30 border border-red-500 px-3 py-1 rounded-lg text-xs font-bold text-yellow-300">
                      Tỷ số đội:{' '}
                      <span className="text-red-400 text-sm font-black">
                        {currentMatch.teamScoreAka || 0}
                      </span>{' '}
                      -{' '}
                      <span className="text-blue-400 text-sm font-black">
                        {currentMatch.teamScoreAo || 0}
                      </span>
                    </div>
                  )}
                </div>

                {/* AKA PREVIEW */}
                <div className="bg-red-950/60 p-3 rounded-lg border border-red-900 flex flex-col gap-2 transition-all">
                  <div className="flex justify-between items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-black text-red-400 uppercase flex items-center flex-wrap gap-1">
                        {getParticipantLabel(currentMatch?.aka) && (
                          <VietnamFlagIcon className="w-6 h-4 mr-1 border-white/30" />
                        )}
                        <span className="break-words">{getParticipantLabel(currentMatch?.aka) || 'VĐV ĐỎ'}</span>
                        {currentMatch?.senshuAka && <span className="senshu-badge">SENSHU</span>}
                      </div>
                      <div className="text-xs text-red-300 uppercase font-bold mt-0.5 break-words">
                        {currentMatch?.aka?.club || (currentMatch?.aka?.unit && currentMatch.aka.unit !== getParticipantLabel(currentMatch?.aka) ? currentMatch.aka.unit : '')}
                      </div>
                    </div>
                    <span
                      data-testid="aka-score"
                      className="text-4xl font-black text-red-500 shrink-0"
                    >
                      {currentMatch?.scoreAka || 0}
                    </span>
                  </div>
                  <div className="flex items-center space-x-1.5 pt-1 border-t border-red-900/60">
                    {PENALTIES.map((p) => {
                      const active = (currentMatch?.penaltiesAka || []).includes(p);
                      return (
                        <div
                          key={p}
                          className={`flex-1 h-8 rounded border flex items-center justify-center ${
                            active
                              ? 'bg-yellow-400 border-yellow-300 text-black font-black text-xs'
                              : 'bg-red-950/80 border-red-900/70 text-red-700/40 text-[10px]'
                          }`}
                        >
                          {active ? p : ''}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* AO PREVIEW */}
                <div className="bg-blue-950/60 p-3 rounded-lg border border-blue-900 flex flex-col gap-2 transition-all">
                  <div className="flex justify-between items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-black text-blue-400 uppercase flex items-center flex-wrap gap-1">
                        {getParticipantLabel(currentMatch?.ao) && (
                          <VietnamFlagIcon className="w-6 h-4 mr-1 border-white/30" />
                        )}
                        <span className="break-words">{getParticipantLabel(currentMatch?.ao) || 'VĐV XANH'}</span>
                        {currentMatch?.senshuAo && <span className="senshu-badge">SENSHU</span>}
                      </div>
                      <div className="text-xs text-blue-300 uppercase font-bold mt-0.5 break-words">
                        {currentMatch?.ao?.club || (currentMatch?.ao?.unit && currentMatch.ao.unit !== getParticipantLabel(currentMatch?.ao) ? currentMatch.ao.unit : '')}
                      </div>
                    </div>
                    <span
                      data-testid="ao-score"
                      className="text-4xl font-black text-blue-400 shrink-0"
                    >
                      {currentMatch?.scoreAo || 0}
                    </span>
                  </div>
                  <div className="flex items-center space-x-1.5 pt-1 border-t border-blue-900/60">
                    {PENALTIES.map((p) => {
                      const active = (currentMatch?.penaltiesAo || []).includes(p);
                      return (
                        <div
                          key={p}
                          className={`flex-1 h-8 rounded border flex items-center justify-center ${
                            active
                              ? 'bg-yellow-400 border-yellow-300 text-black font-black text-xs'
                              : 'bg-blue-950/80 border-blue-900/70 text-blue-700/40 text-[10px]'
                          }`}
                        >
                          {active ? p : ''}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-between items-center bg-slate-800 p-2.5 rounded-lg">
                  <span className="bg-yellow-500 text-black px-3 py-1 rounded font-black text-xs uppercase">
                    {currentMatch?.mat || activeContentObj?.mat || 'THẢM 1'}
                  </span>
                  <span className={`text-2xl font-mono font-black ${timerColor}`}>
                    {timerText}
                  </span>
                </div>
              </div>

              {/* ACTION HISTORY */}
              <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm flex flex-col h-48">
                <div className="flex justify-between items-center border-b pb-2 mb-2">
                  <span className="text-xs font-black text-slate-700 uppercase flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-red-600" />
                    <span>Lịch Sử Thao Tác Điểm &amp; Lỗi</span>
                  </span>
                  <div className="flex space-x-2">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!currentMatch) {
                          onNotify('Chưa chọn trận đấu nào!', 'error');
                          return;
                        }
                        try {
                          await exportActionSummaryPdf({
                            tournamentTitle: appData.tournamentTitle,
                            contentTitle: selectedContent || 'Nội dung Kumite',
                            matName: currentMatch.mat || activeContentObj?.mat || 'Thảm 1',
                            akaName: getParticipantLabel(currentMatch.aka) || 'AKA',
                            aoName: getParticipantLabel(currentMatch.ao) || 'AO',
                            stats,
                            history: actionHistory,
                          });
                          onNotify('Đã xuất PDF thống kê trận đấu!', 'success');
                        } catch {
                          onNotify('Lỗi khi xuất PDF thống kê!', 'error');
                        }
                      }}
                      className="bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded text-[10px] font-bold shadow flex items-center space-x-1 cursor-pointer"
                    >
                      <FileDown className="w-3 h-3" />
                      <span>Xuất PDF Thống Kê</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActionHistory([])}
                      className="text-[10px] text-slate-400 hover:text-red-600 font-bold underline cursor-pointer"
                    >
                      Xóa lịch sử
                    </button>
                  </div>
                </div>
                <div className="overflow-y-auto flex-1 space-y-1.5 text-xs pr-1">
                  {actionHistory.length === 0 ? (
                    <div className="text-slate-400 italic text-center py-6">
                      Chưa có thao tác điểm nào...
                    </div>
                  ) : (
                    actionHistory.map((item, idx) => (
                      <div
                        key={idx}
                        className={`flex items-center justify-between p-1.5 rounded-lg border bg-slate-50 ${
                          item.faction === 'aka'
                            ? 'bg-red-100 text-red-700 border-red-200'
                            : 'bg-blue-100 text-blue-700 border-blue-200'
                        }`}
                      >
                        <span className="font-mono font-bold text-[10px] text-slate-500">
                          [{item.time}]
                        </span>
                        <span className="font-semibold text-xs flex-1 ml-2 truncate">
                          {item.text}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* IN-APP FULLSCREEN AUDIENCE PREVIEW */}
      {showAudiencePreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Màn hình khán giả"
          className="fixed inset-0 z-50 bg-black"
        >
          <button
            type="button"
            onClick={() => setShowAudiencePreview(false)}
            aria-label="Đóng màn hình khán giả"
            className="fixed top-3 right-3 z-50 bg-slate-800/80 hover:bg-red-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer border border-slate-600"
          >
            <X className="w-4 h-4" />
            <span>Đóng</span>
          </button>
          <AudienceView />
        </div>
      )}
    </div>
  );
};
