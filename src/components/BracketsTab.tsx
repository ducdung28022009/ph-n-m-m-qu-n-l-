import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  FileDown,
  FileText,
  GripVertical,
  Network,
  RefreshCw,
  Shield,
} from 'lucide-react';
import type { Athlete, BracketData, ContentItem, Participant, Team } from '../types/tournament';
import {
  type BracketSlotRef,
  getParticipantLabel,
  isSameParticipant,
  partitionContentsForDraw,
} from '../utils/tournamentLogic';
import { exportBracketContainerPdf, exportBracketContainerWord } from '../utils/exportHelpers';
import { VietnamFlagIcon } from './VietnamFlagIcon';

interface BracketsOverviewProps {
  tournamentTitle: string;
  logoSrc: string;
  contents: ContentItem[];
  athletes: Athlete[];
  teams: Team[];
  matches: BracketData[];
  readOnlyDraws?: boolean;
  onGenerateAllDraws: () => void;
  onGenerateSingleDraw: (contentName: string) => void;
  onOpenBracketDetail: (contentNames: string[]) => void;
  onShowInsufficientWarning?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const BracketsOverviewTab: React.FC<BracketsOverviewProps> = ({
  contents,
  athletes,
  teams,
  matches,
  readOnlyDraws = false,
  onGenerateAllDraws,
  onGenerateSingleDraw,
  onOpenBracketDetail,
  onShowInsufficientWarning,
  onNotify,
}) => {
  const [filterMat, setFilterMat] = useState('ALL');
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportMat, setExportMat] = useState('Thảm 1');
  const [exportSingleContent, setExportSingleContent] = useState('');

  const { insufficient: allInsufficientContents } = partitionContentsForDraw(
    contents,
    athletes,
    teams
  );

  const filteredContents =
    filterMat === 'ALL' ? contents : contents.filter((c) => (c.mat || 'Thảm 1') === filterMat);

  const handleOpenByMat = () => {
    const matContentNames = contents
      .filter((c) => (c.mat || 'Thảm 1') === exportMat)
      .map((c) => c.name);
    const list = matches.filter((m) => matContentNames.includes(m.content)).map((m) => m.content);
    if (list.length === 0) {
      onNotify('Thảm này chưa có sơ đồ!', 'error');
      return;
    }
    setShowExportModal(false);
    onOpenBracketDetail(list);
  };

  const handleOpenBySingle = () => {
    const target = exportSingleContent || contents[0]?.name || '';
    if (!target) return;
    if (!matches.some((m) => m.content === target)) {
      onNotify('Nội dung này chưa bốc thăm sơ đồ!', 'error');
      return;
    }
    setShowExportModal(false);
    onOpenBracketDetail([target]);
  };

  const handleOpenAll = () => {
    if (matches.length === 0) {
      onNotify('Chưa có sơ đồ nào được bốc thăm!', 'error');
      return;
    }
    setShowExportModal(false);
    onOpenBracketDetail(matches.map((m) => m.content));
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 flex flex-col md:flex-row justify-between items-center gap-4 no-print">
        <div>
          <h2 className="text-lg font-bold text-slate-800 flex items-center">
            <Network className="w-5 h-5 text-red-600 mr-2" />
            <span>Sơ Đồ Nhánh Thi Đấu</span>
          </h2>
          <p className="text-sm text-slate-500">
            Hỗ trợ bốc thăm tự động chuẩn WKF, chia đều 2 nhánh và tách VĐV cùng CLB khác nhánh.
          </p>
        </div>
        <div className="flex items-center space-x-3 flex-wrap gap-2">
          <select
            aria-label="Lọc theo thảm đấu"
            value={filterMat}
            onChange={(e) => setFilterMat(e.target.value)}
            className="border rounded-lg px-3 py-2 text-sm font-bold outline-none bg-white text-slate-800"
          >
            <option value="ALL">Tất cả các thảm</option>
            <option value="Thảm 1">Thảm 1</option>
            <option value="Thảm 2">Thảm 2</option>
            <option value="Thảm 3">Thảm 3</option>
          </select>
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="bg-blue-600 text-white px-4 py-2.5 rounded-lg text-sm font-bold shadow hover:bg-blue-700 cursor-pointer inline-flex items-center gap-1.5"
          >
            <FileDown className="w-4 h-4" />
            <span>Xem &amp; Xuất Sơ Đồ</span>
          </button>
          {!readOnlyDraws && (
            <button
              type="button"
              onClick={onGenerateAllDraws}
              className="bg-red-600 text-white px-4 py-2.5 rounded-lg text-sm font-bold shadow hover:bg-red-700 cursor-pointer"
            >
              Bốc Thăm Toàn Giải
            </button>
          )}
        </div>
      </div>

      {!readOnlyDraws && allInsufficientContents.length > 0 && (
        <div
          data-testid="insufficient-draw-banner"
          className="bg-amber-50 border-2 border-amber-300 rounded-xl p-5 shadow-sm space-y-3 no-print"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-amber-900 uppercase">
                  Bảng Cảnh Báo Nội Dung Không Đủ VĐV Bốc Thăm ({allInsufficientContents.length} nội dung)
                </h3>
                <p className="text-xs text-amber-800">
                  Quy định tối thiểu 3 VĐV/Đội mới được bốc thăm. Các nội dung dưới đây sẽ bị bỏ qua khi bốc thăm:
                </p>
              </div>
            </div>
            {onShowInsufficientWarning && (
              <button
                type="button"
                onClick={onShowInsufficientWarning}
                className="bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-2 rounded-lg text-xs font-bold shadow cursor-pointer shrink-0"
              >
                Mở Bảng Cảnh Báo
              </button>
            )}
          </div>
          <div className="bg-white border border-amber-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-amber-100/80 text-amber-900 font-bold uppercase text-[11px]">
                <tr>
                  <th className="py-2 px-3 w-10 text-center">STT</th>
                  <th className="py-2 px-3">Nội Dung Thi Đấu</th>
                  <th className="py-2 px-3">Thảm</th>
                  <th className="py-2 px-3 text-center">Hiện Có</th>
                  <th className="py-2 px-3 text-center">Trạng Thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {allInsufficientContents.map((item, idx) => (
                  <tr key={String(item.contentId)} className="hover:bg-amber-50/40">
                    <td className="py-2 px-3 text-center font-bold text-slate-500">{idx + 1}</td>
                    <td className="py-2 px-3 font-bold text-slate-800">{item.contentName}</td>
                    <td className="py-2 px-3 font-semibold text-slate-600">{item.mat}</td>
                    <td className="py-2 px-3 text-center font-black text-red-600">
                      {item.currentCount} {item.isTeam ? 'Đội' : 'VĐV'}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span className="inline-block px-2 py-0.5 rounded bg-red-100 text-red-700 font-bold text-[11px]">
                        Thiếu {Math.max(1, item.minRequired - item.currentCount)} {item.isTeam ? 'Đội' : 'VĐV'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        {filteredContents.length === 0 ? (
          <p className="text-slate-500 py-4 text-center">Trống.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {filteredContents.map((c) => {
              const bracket = matches.find((m) => m.content === c.name);
              const has = Boolean(bracket);
              const isTeam = c.category.toLowerCase().includes('đồng đội');
              const partList = isTeam
                ? teams.filter((t) => t.content === c.name)
                : athletes.filter((a) => a.content === c.name);
              const count = partList.length;
              const isInsufficient = count < 3;

              let totalMatches = 0;
              let playedMatches = 0;
              if (bracket?.rounds) {
                bracket.rounds.forEach((round) => {
                  round.forEach((m) => {
                    if (!m.isBye) {
                      totalMatches++;
                      if (m.winner && getParticipantLabel(m.winner)) {
                        playedMatches++;
                      }
                    }
                  });
                });
              }

              return (
                <div
                  key={String(c.id)}
                  className={`border-2 ${
                    has
                      ? 'border-emerald-500 bg-emerald-50/20'
                      : isInsufficient
                      ? 'border-amber-300 bg-amber-50/25'
                      : 'border-slate-200'
                  } rounded-2xl p-4 bg-white shadow-sm flex flex-col justify-between`}
                >
                  <div>
                    <div className="flex justify-between items-center mb-1 gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold px-2 py-0.5 bg-red-50 text-red-700 rounded">
                          {c.mat || 'Thảm 1'}
                        </span>
                        {c.gender && (
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded ${
                              c.gender === 'Nam'
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-pink-50 text-pink-700'
                            }`}
                          >
                            {c.gender}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded ${
                            isInsufficient
                              ? 'bg-red-100 text-red-700'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {count} {isTeam ? 'Đội' : 'VĐV'}
                        </span>
                      </div>
                    </div>
                    <h4 className="font-bold text-sm text-slate-800">{c.name}</h4>
                    {has ? (
                      <div className="text-[11px] text-slate-500 font-semibold mt-1">
                        Số trận:{' '}
                        <span className="text-emerald-600 font-bold">
                          {playedMatches}/{totalMatches}
                        </span>{' '}
                        đã đấu
                      </div>
                    ) : isInsufficient ? (
                      <div className="text-[11px] text-red-600 font-bold mt-1 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>Không đủ tối thiểu 3 {isTeam ? 'Đội' : 'VĐV'} để bốc thăm</span>
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-600 font-semibold mt-1 italic">
                        Chưa bốc thăm
                      </div>
                    )}
                  </div>
                  <div className="flex space-x-2 pt-3">
                    {has && (
                      <button
                        type="button"
                        onClick={() => onOpenBracketDetail([c.name])}
                        className="flex-1 bg-red-600 text-white py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer"
                      >
                        Xem
                      </button>
                    )}
                    {!readOnlyDraws && (
                      <button
                        type="button"
                        onClick={() => onGenerateSingleDraw(c.name)}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer border ${
                          isInsufficient
                            ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border-amber-300'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                        }`}
                      >
                        {isInsufficient ? 'Không đủ ĐK' : 'Bốc Thăm'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* EXPORT BRACKET MODAL */}
      {showExportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Chọn hình thức xem sơ đồ"
          className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4 border-t-4 border-blue-600">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <h3 className="text-lg font-black text-slate-800">Chọn Hình Thức Xem Sơ Đồ</h3>
              <button
                type="button"
                aria-label="Đóng hộp thoại xem sơ đồ"
                onClick={() => setShowExportModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg cursor-pointer"
              >
                &times;
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label htmlFor="export-modal-mat" className="block font-medium text-slate-600 mb-1">
                  Theo Thảm Đấu
                </label>
                <select
                  id="export-modal-mat"
                  value={exportMat}
                  onChange={(e) => setExportMat(e.target.value)}
                  className="w-full border rounded-lg px-3 py-2 font-bold text-blue-600 bg-blue-50 outline-none"
                >
                  <option value="Thảm 1">Thảm 1</option>
                  <option value="Thảm 2">Thảm 2</option>
                  <option value="Thảm 3">Thảm 3</option>
                </select>
                <button
                  type="button"
                  onClick={handleOpenByMat}
                  className="w-full mt-2 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 rounded-lg shadow text-xs cursor-pointer"
                >
                  Mở Sơ Đồ Thảm Này
                </button>
              </div>
              <div className="pt-2 border-t border-slate-200">
                <label
                  htmlFor="export-modal-content"
                  className="block font-medium text-slate-600 mb-1"
                >
                  Theo Từng Nội Dung
                </label>
                <select
                  id="export-modal-content"
                  value={exportSingleContent || contents[0]?.name || ''}
                  onChange={(e) => setExportSingleContent(e.target.value)}
                  className="w-full border rounded-lg px-3 py-2 font-bold text-red-600 bg-red-50 outline-none"
                >
                  {contents.length === 0 ? (
                    <option value="">Trống</option>
                  ) : (
                    contents.map((c) => (
                      <option key={String(c.id)} value={c.name}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={handleOpenBySingle}
                  className="w-full mt-2 bg-red-600 hover:bg-red-700 text-white font-bold py-2 rounded-lg shadow text-xs cursor-pointer"
                >
                  Mở Sơ Đồ Nội Dung Này
                </button>
              </div>
              <div className="pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={handleOpenAll}
                  className="w-full bg-slate-800 hover:bg-slate-900 text-white font-bold py-2.5 rounded-lg shadow text-xs cursor-pointer"
                >
                  Mở Toàn Bộ Sơ Đồ Giải
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface BracketDetailTabProps {
  tournamentTitle: string;
  logoSrc: string;
  contentNames: string[];
  matches: BracketData[];
  canReorder?: boolean;
  readOnlyDraws?: boolean;
  onSwapBracketSlots?: (
    contentName: string,
    source: BracketSlotRef,
    target: BracketSlotRef
  ) => void;
  onBack: () => void;
  onRedrawContent: (contentName: string) => void;
  onRedrawContents?: (contentNames: string[]) => void;
  onJumpToScoreboard: (contentName: string, matchId: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const BASE_SLOT_HEIGHT_PX = 120;

function getMaxSinglePageTreeHeight(): number {
  if (typeof window === 'undefined') return 560;
  return Math.max(460, Math.min(680, window.innerHeight - 350));
}

function formatParticipantWithClub(p?: Participant | null): string {
  const label = getParticipantLabel(p);
  if (!label) return '';
  const club = p?.club && p.club !== label ? p.club : '';
  return club ? `${label} (${club})` : label;
}

interface RowDndHandlers {
  slotId: string;
  draggable: boolean;
  isDragging: boolean;
  isDragOver: boolean;
  onDragStart: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragOver: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
}

function renderParticipantRow(
  participant: Participant,
  faction: 'aka' | 'ao',
  isRoundZero: boolean,
  isByeMatch: boolean,
  isWinner: boolean,
  hasSenshu: boolean,
  dnd?: RowDndHandlers
) {
  const label = getParticipantLabel(participant);
  const isByeSlot =
    Boolean(participant?.isBye) || (isRoundZero && isByeMatch && !label);
  const club = participant?.club && participant.club !== label ? participant.club : '';
  const displayTitle = isByeSlot
    ? 'BYE'
    : label
    ? club
      ? `${label} (${club})`
      : label
    : '';

  return (
    <div
      title={
        dnd?.draggable
          ? `${displayTitle ? `${displayTitle} — ` : ''}Kéo thả để đổi vị trí VĐV`
          : displayTitle
      }
      draggable={dnd?.draggable ?? false}
      data-bracket-slot={dnd?.slotId}
      data-draggable-slot={dnd?.draggable ? 'true' : 'false'}
      onDragStart={dnd?.onDragStart}
      onDragOver={dnd?.onDragOver}
      onDragLeave={dnd?.onDragLeave}
      onDrop={dnd?.onDrop}
      onDragEnd={dnd?.onDragEnd}
      className={`sd-row ${
        isByeSlot ? 'sd-row-bye' : faction === 'aka' ? 'sd-row-aka' : 'sd-row-ao'
      } ${dnd?.draggable ? 'cursor-grab active:cursor-grabbing' : ''} ${
        dnd?.isDragOver ? 'ring-2 ring-amber-500 bg-amber-50' : ''
      } ${dnd?.isDragging ? 'opacity-55' : ''}`}
    >
      <div className="sd-color-bar" />
      {!isByeSlot && label && (
        <span className="sd-flag-wrap">
          <VietnamFlagIcon className="w-[24px] h-[16px]" />
        </span>
      )}
      <div className="sd-text-center-area">
        {isByeSlot ? (
          <span className="sd-bye-text">BYE</span>
        ) : (
          <span className="sd-label-line">
            <span
              className="sd-name-text"
              style={{
                color: isWinner
                  ? faction === 'aka'
                    ? '#b91c1c'
                    : '#1d4ed8'
                  : '#0f172a',
              }}
            >
              {label}
            </span>
            {club && <span className="sd-club-inline">({club})</span>}
            {hasSenshu && (
              <span className="senshu-badge" style={{ marginLeft: '4px' }}>
                SENSHU
              </span>
            )}
          </span>
        )}
      </div>
      {dnd?.draggable && (
        <GripVertical className="w-3 h-3 text-slate-400 no-print absolute right-1 top-1/2 -translate-y-1/2" />
      )}
    </div>
  );
}

interface SingleBracketPageProps {
  tournamentTitle: string;
  logoSrc: string;
  bracket: BracketData;
  canReorder?: boolean;
  onSwapBracketSlots?: (
    contentName: string,
    source: BracketSlotRef,
    target: BracketSlotRef
  ) => void;
  onJumpToScoreboard: (contentName: string, matchId: string) => void;
}

const SingleBracketPage: React.FC<SingleBracketPageProps> = ({
  tournamentTitle,
  logoSrc,
  bracket,
  canReorder = false,
  onSwapBracketSlots,
  onJumpToScoreboard,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const wasDraggingRef = useRef(false);
  const [dragSource, setDragSource] = useState<BracketSlotRef | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [fitMetrics, setFitMetrics] = useState<{
    scale: number;
    width: number;
    height: number;
  }>({ scale: 1, width: 0, height: 0 });

  useLayoutEffect(() => {
    const computeFit = () => {
      const vp = viewportRef.current;
      const grid = gridRef.current;
      if (!vp || !grid) return;

      const naturalW = grid.scrollWidth;
      const naturalH = grid.scrollHeight;
      const availW = vp.clientWidth;
      if (!naturalW || !naturalH || !availW) return;

      const maxTreeH = getMaxSinglePageTreeHeight();
      const scaleW = availW / naturalW;
      const scaleH = maxTreeH / naturalH;
      const nextScale = Math.min(1.85, scaleW, scaleH);
      setFitMetrics({
        scale: nextScale,
        width: Math.ceil(naturalW * nextScale),
        height: Math.ceil(naturalH * nextScale),
      });
    };

    computeFit();
    const ro = new ResizeObserver(computeFit);
    if (viewportRef.current) ro.observe(viewportRef.current);
    if (gridRef.current) ro.observe(gridRef.current);
    window.addEventListener('resize', computeFit);
    const t = window.setTimeout(computeFit, 60);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', computeFit);
      window.clearTimeout(t);
    };
  }, [bracket]);

  const makeRowDnd = (
    rIdx: number,
    mIdx: number,
    faction: 'aka' | 'ao'
  ): RowDndHandlers | undefined => {
    if (rIdx !== 0) return undefined;
    const slotId = `${mIdx}-${faction}`;
    const allowDrag = Boolean(canReorder && onSwapBracketSlots);
    return {
      slotId,
      draggable: allowDrag,
      isDragging: Boolean(
        dragSource && dragSource.matchIdx === mIdx && dragSource.faction === faction
      ),
      isDragOver: dragOverKey === slotId,
      onDragStart: (e) => {
        if (!allowDrag) return;
        wasDraggingRef.current = true;
        setDragSource({ matchIdx: mIdx, faction });
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', slotId);
      },
      onDragOver: (e) => {
        if (!allowDrag || !dragSource) return;
        if (dragSource.matchIdx === mIdx && dragSource.faction === faction) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dragOverKey !== slotId) setDragOverKey(slotId);
      },
      onDragLeave: () => {
        if (dragOverKey === slotId) setDragOverKey(null);
      },
      onDrop: (e) => {
        if (!allowDrag) return;
        e.preventDefault();
        e.stopPropagation();
        const rawFallback = e.dataTransfer.getData('text/plain');
        let src = dragSource;
        if (!src && rawFallback && rawFallback.includes('-')) {
          const [idxStr, facStr] = rawFallback.split('-');
          const parsedIdx = parseInt(idxStr, 10);
          if (!Number.isNaN(parsedIdx) && (facStr === 'aka' || facStr === 'ao')) {
            src = { matchIdx: parsedIdx, faction: facStr };
          }
        }
        setDragSource(null);
        setDragOverKey(null);
        window.setTimeout(() => {
          wasDraggingRef.current = false;
        }, 120);
        if (src && (src.matchIdx !== mIdx || src.faction !== faction)) {
          onSwapBracketSlots?.(bracket.content, src, { matchIdx: mIdx, faction });
        }
      },
      onDragEnd: () => {
        setDragSource(null);
        setDragOverKey(null);
        window.setTimeout(() => {
          wasDraggingRef.current = false;
        }, 120);
      },
    };
  };

  const lastRound = bracket.rounds[bracket.rounds.length - 1] || [];
  const finalM = lastRound[0];
  const goldObj = finalM?.winner;
  const gold = formatParticipantWithClub(goldObj) || '---';
  const silverObj = goldObj
    ? isSameParticipant(goldObj, finalM?.aka)
      ? finalM?.ao
      : finalM?.aka
    : null;
  const silver = formatParticipantWithClub(silverObj) || '---';

  const semiRound =
    bracket.rounds.length >= 2 ? bracket.rounds[bracket.rounds.length - 2] : [];
  const bronzes: string[] = [];
  semiRound.forEach((sm) => {
    if (sm.winner && !sm.isBye) {
      const loser = isSameParticipant(sm.winner, sm.aka) ? sm.ao : sm.aka;
      const lbl = formatParticipantWithClub(loser);
      if (lbl) bronzes.push(lbl);
    }
  });

  return (
    <div
      style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}
      className="bracket-page border-2 p-2.5 rounded-xl shadow-md mb-8 last:mb-0"
    >
      {/* HEADER BAR (LOGO + TOURNAMENT & CONTENT TITLE) */}
      <div
        style={{ borderColor: '#e2e8f0' }}
        className="border-b-2 pb-2 mb-2 flex justify-between items-center gap-3 relative"
      >
        <div className="flex items-center space-x-3 pt-0.5">
          <div
            style={{ backgroundColor: '#ffffff', borderColor: '#dc2626' }}
            className="w-12 h-12 rounded-full border-2 flex items-center justify-center p-0.5 overflow-hidden shrink-0"
          >
            {logoSrc ? (
              <img src={logoSrc} alt="Logo" className="w-full h-full object-contain" />
            ) : (
              <Shield className="w-6 h-6 text-red-600" />
            )}
          </div>
          <div>
            <h3 style={{ color: '#475569' }} className="text-[11px] font-bold uppercase">
              {tournamentTitle}
            </h3>
            <h2 style={{ color: '#1e293b' }} className="text-[15px] font-black uppercase mt-0.5">
              {bracket.content}
            </h2>
          </div>
        </div>
      </div>

      {/* SINGLE-PAGE AUTO-FITTED MULTI-ROUND TREE WITH TOP-RIGHT PODIUM BOX ABOVE FINAL */}
      <div ref={viewportRef} className="w-full my-auto flex justify-center overflow-hidden">
        <div
          style={{
            width: fitMetrics.width ? `${fitMetrics.width}px` : '100%',
            height: fitMetrics.height ? `${fitMetrics.height}px` : 'auto',
            position: 'relative',
          }}
        >
          <div
            ref={gridRef}
            className="bracket-rounds-grid"
            style={{
              transform: `scale(${fitMetrics.scale})`,
              transformOrigin: 'top left',
              paddingTop: bracket.rounds.length <= 2 ? '184px' : '8px',
            }}
          >
            {/* KẾT QUẢ BOX INSIDE UPPER-RIGHT TREE AREA ABOVE FINAL MATCH */}
            <div
              data-testid="bracket-podium-box"
              style={{
                position: 'absolute',
                top: '6px',
                right: '8px',
                width: '346px',
                backgroundColor: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                paddingBottom: '4px',
                zIndex: 5,
              }}
            >
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  tableLayout: 'fixed',
                }}
              >
                <thead>
                  <tr>
                    <th
                      colSpan={2}
                      style={{
                        backgroundColor: '#dc2626',
                        color: '#ffffff',
                        fontSize: '10.5px',
                        fontWeight: 900,
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        padding: '6px 8px',
                        lineHeight: 1.25,
                        letterSpacing: '0.5px',
                        textTransform: 'uppercase',
                        borderTopLeftRadius: '5px',
                        borderTopRightRadius: '5px',
                      }}
                    >
                      KẾT QUẢ
                    </th>
                  </tr>
                </thead>
                <tbody style={{ fontSize: '10.5px', lineHeight: 1.35 }}>
                  <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td
                      style={{
                        width: '54px',
                        color: '#ca8a04',
                        fontWeight: 800,
                        padding: '4px 6px',
                        verticalAlign: 'middle',
                        textAlign: 'left',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      1. HCV:
                    </td>
                    <td
                      style={{
                        color: '#0f172a',
                        fontWeight: 700,
                        padding: '4px 8px',
                        verticalAlign: 'middle',
                        textAlign: 'right',
                        wordBreak: 'break-word',
                      }}
                    >
                      {gold}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td
                      style={{
                        width: '54px',
                        color: '#475569',
                        fontWeight: 800,
                        padding: '4px 6px',
                        verticalAlign: 'middle',
                        textAlign: 'left',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      2. HCB:
                    </td>
                    <td
                      style={{
                        color: '#0f172a',
                        fontWeight: 700,
                        padding: '4px 8px',
                        verticalAlign: 'middle',
                        textAlign: 'right',
                        wordBreak: 'break-word',
                      }}
                    >
                      {silver}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td
                      style={{
                        width: '54px',
                        color: '#d97706',
                        fontWeight: 800,
                        padding: '4px 6px',
                        verticalAlign: 'middle',
                        textAlign: 'left',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      3. HCĐ:
                    </td>
                    <td
                      style={{
                        color: '#64748b',
                        fontStyle: 'italic',
                        fontWeight: 600,
                        padding: '4px 8px',
                        verticalAlign: 'middle',
                        textAlign: 'right',
                        wordBreak: 'break-word',
                      }}
                    >
                      {bronzes[0] || 'Đồng hạng'}
                    </td>
                  </tr>
                  <tr>
                    <td
                      style={{
                        width: '54px',
                        color: '#d97706',
                        fontWeight: 800,
                        padding: '4px 6px',
                        verticalAlign: 'middle',
                        textAlign: 'left',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      3. HCĐ:
                    </td>
                    <td
                      style={{
                        color: '#64748b',
                        fontStyle: 'italic',
                        fontWeight: 600,
                        padding: '4px 8px',
                        verticalAlign: 'middle',
                        textAlign: 'right',
                        wordBreak: 'break-word',
                      }}
                    >
                      {bronzes[1] || 'Đồng hạng'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {bracket.rounds.map((round, rIdx) => {
              const slotHeight = BASE_SLOT_HEIGHT_PX * Math.pow(2, rIdx);
              const isLastRound = rIdx === bracket.rounds.length - 1;

              return (
                <div key={rIdx} className="bracket-round-col">
                  <div className="relative">
                    {round.map((m, mIdx) => {
                      const isAkaWin = Boolean(m.winner && isSameParticipant(m.winner, m.aka));
                      const isAoWin = Boolean(m.winner && isSameParticipant(m.winner, m.ao));
                      const isPairTop = !isLastRound && mIdx % 2 === 0;

                      return (
                        <div
                          key={m.id}
                          className="bracket-match-slot"
                          style={{ height: `${slotHeight}px` }}
                        >
                          <div
                            role="button"
                            tabIndex={0}
                            aria-label={`Mở bảng điểm trận ${
                              getParticipantLabel(m.aka) || 'BYE'
                            } gặp ${getParticipantLabel(m.ao) || 'BYE'}`}
                            onClick={() => {
                              if (wasDraggingRef.current) return;
                              onJumpToScoreboard(bracket.content, m.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onJumpToScoreboard(bracket.content, m.id);
                              }
                            }}
                            className="sd-bracket-card text-left cursor-pointer"
                          >
                            {renderParticipantRow(
                              m.aka,
                              'aka',
                              rIdx === 0,
                              m.isBye,
                              isAkaWin,
                              m.senshuAka,
                              makeRowDnd(rIdx, mIdx, 'aka')
                            )}
                            {renderParticipantRow(
                              m.ao,
                              'ao',
                              rIdx === 0,
                              m.isBye,
                              isAoWin,
                              m.senshuAo,
                              makeRowDnd(rIdx, mIdx, 'ao')
                            )}
                          </div>

                          {!isLastRound ? (
                            <>
                              <div
                                aria-hidden="true"
                                style={{
                                  position: 'absolute',
                                  left: '360px',
                                  top: '50%',
                                  width: '52px',
                                  height: '2px',
                                  backgroundColor: '#cbd5e1',
                                  transform: 'translateY(-1px)',
                                  zIndex: 1,
                                }}
                              />
                              {isPairTop && (
                                <>
                                  <div
                                    aria-hidden="true"
                                    style={{
                                      position: 'absolute',
                                      left: '412px',
                                      top: '50%',
                                      width: '2px',
                                      height: `${slotHeight}px`,
                                      backgroundColor: '#cbd5e1',
                                      zIndex: 1,
                                    }}
                                  />
                                  <div
                                    aria-hidden="true"
                                    style={{
                                      position: 'absolute',
                                      left: '412px',
                                      bottom: '-1px',
                                      width: '18px',
                                      height: '2px',
                                      backgroundColor: '#cbd5e1',
                                      zIndex: 1,
                                    }}
                                  />
                                </>
                              )}
                            </>
                          ) : (
                            <div
                              aria-hidden="true"
                              style={{
                                position: 'absolute',
                                left: '360px',
                                top: '50%',
                                width: '70px',
                                height: '2px',
                                backgroundColor: '#cbd5e1',
                                transform: 'translateY(-1px)',
                                zIndex: 1,
                              }}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* FINAL CHAMPION SLOT CONNECTED FROM FINAL MATCH */}
            {bracket.rounds.length > 0 && (
              <div className="bracket-round-col is-champion-col">
                <div
                  className="bracket-match-slot"
                  style={{
                    height: `${BASE_SLOT_HEIGHT_PX * Math.pow(2, bracket.rounds.length - 1)}px`,
                  }}
                >
                  <div
                    data-testid="bracket-champion-box"
                    className="sd-champion-card"
                    style={{
                      borderColor: goldObj ? '#d97706' : '#cbd5e1',
                      backgroundColor: goldObj ? '#fffbeb' : '#f8fafc',
                    }}
                  >
                    <div
                      className="sd-champion-header"
                      style={{
                        backgroundColor: goldObj ? '#d97706' : '#64748b',
                        color: '#ffffff',
                      }}
                    >
                      VÔ ĐỊCH (NHẤT TOÀN NỘI DUNG)
                    </div>
                    <div className="sd-champion-body">
                      {goldObj && getParticipantLabel(goldObj) ? (
                        <>
                          <VietnamFlagIcon className="w-[26px] h-[18px]" />
                          <span className="sd-label-line" style={{ width: 'auto' }}>
                            <span className="sd-champion-name">
                              {getParticipantLabel(goldObj)}
                            </span>
                            {goldObj.club &&
                              goldObj.club !== getParticipantLabel(goldObj) && (
                                <span className="sd-champion-club">
                                  ({goldObj.club})
                                </span>
                              )}
                          </span>
                        </>
                      ) : (
                        <span
                          style={{
                            fontSize: '13.5px',
                            fontWeight: 700,
                            color: '#94a3b8',
                            fontStyle: 'italic',
                          }}
                        >
                          Chờ kết quả Chung Kết
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* COPYRIGHT FOOTER AT BOTTOM OF EVERY BRACKET PAGE / A4 PDF */}
      <div
        data-testid="bracket-pdf-footer"
        className="bracket-page-footer"
        style={{
          borderTop: '1px solid #cbd5e1',
          color: '#475569',
          backgroundColor: '#ffffff',
        }}
      >
        DNT KARATE DATASPORT - HỆ THỐNG QUẢN LÝ GIẢI ĐẤU WKF CHUYÊN NGHIỆP - Bản quyền thuộc về Đoàn Vũ Đức Dũng
      </div>
    </div>
  );
};

export const BracketDetailTab: React.FC<BracketDetailTabProps> = ({
  tournamentTitle,
  logoSrc,
  contentNames,
  matches,
  canReorder = false,
  readOnlyDraws = false,
  onSwapBracketSlots,
  onBack,
  onRedrawContent,
  onRedrawContents,
  onJumpToScoreboard,
  onNotify,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedBrackets = matches.filter((m) => contentNames.includes(m.content));

  const handleDownloadPdf = async () => {
    if (!containerRef.current) return;
    try {
      await exportBracketContainerPdf(containerRef.current);
      onNotify('Đã xuất file PDF sơ đồ thi đấu!', 'success');
    } catch {
      onNotify('Lỗi khi xuất file PDF sơ đồ!', 'error');
    }
  };

  const handleDownloadWord = () => {
    if (!containerRef.current) return;
    exportBracketContainerWord(containerRef.current);
    onNotify('Đã xuất file Word sơ đồ thi đấu!', 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-3.5 rounded-xl shadow-sm border border-slate-200 flex justify-between items-center no-print flex-wrap gap-2">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onBack}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-lg text-xs font-bold shadow border border-slate-300 cursor-pointer inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại Danh Sách</span>
          </button>
        </div>
        <div className="flex space-x-2 flex-wrap gap-2">
          {!readOnlyDraws && selectedBrackets.length === 1 && (
            <button
              type="button"
              onClick={() => onRedrawContent(selectedBrackets[0].content)}
              className="bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded-lg text-xs font-bold shadow flex items-center space-x-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Bốc Thăm Lại</span>
            </button>
          )}
          {!readOnlyDraws && selectedBrackets.length > 1 && onRedrawContents && (
            <button
              type="button"
              onClick={() => onRedrawContents(selectedBrackets.map((b) => b.content))}
              className="bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded-lg text-xs font-bold shadow flex items-center space-x-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Bốc Thăm Lại Tất Cả</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-xs font-bold shadow flex items-center space-x-1 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>Tải File PDF Sơ Đồ</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadWord}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-xs font-bold shadow flex items-center space-x-1 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Tải Word Về Máy</span>
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        id="bracket-container"
        className="print-container bg-white p-3 md:p-4 rounded-xl shadow-sm border border-slate-200 min-h-[300px] relative"
      >
        {selectedBrackets.length === 0 ? (
          <p className="text-center text-slate-400 italic py-10">Chưa có sơ đồ để hiển thị.</p>
        ) : (
          selectedBrackets.map((bracket) => (
            <SingleBracketPage
              key={bracket.content}
              tournamentTitle={tournamentTitle}
              logoSrc={logoSrc}
              bracket={bracket}
              canReorder={canReorder}
              onSwapBracketSlots={onSwapBracketSlots}
              onJumpToScoreboard={onJumpToScoreboard}
            />
          ))
        )}
      </div>
    </div>
  );
};
