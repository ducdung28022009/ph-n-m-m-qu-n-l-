import * as XLSX from 'xlsx';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import type {
  ActionHistoryItem,
  AppData,
  Athlete,
  ContentItem,
  MatchStats,
  Team,
} from '../types/tournament';
import {
  computeGenderStats,
  computeMedalTable,
  computeTournamentGenderTotals,
  formatDurationMinutes,
  getContentRoster,
  getParticipantLabel,
  normalizeGender,
  type TournamentScheduleSummary,
} from './tournamentLogic';

function sanitizeFilenamePart(raw: string, fallback = 'File'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let colorProbeCtx: CanvasRenderingContext2D | null = null;

function resolveCssColorToRgba(cssColor: string, fallback = '#334155'): string {
  const val = (cssColor || '').trim();
  if (!val || val === 'transparent' || val === 'none' || val === 'initial' || val === 'inherit') {
    return val;
  }
  if (!/oklch|oklab|color-mix|light-dark|\blab\(|\blch\(/i.test(val)) {
    return val;
  }
  if (typeof document === 'undefined' || val.includes('var(')) {
    return fallback;
  }
  try {
    if (!colorProbeCtx) {
      const c = document.createElement('canvas');
      c.width = 1;
      c.height = 1;
      colorProbeCtx = c.getContext('2d', { willReadFrequently: true });
    }
    if (!colorProbeCtx) return fallback;
    colorProbeCtx.clearRect(0, 0, 1, 1);
    colorProbeCtx.fillStyle = 'rgba(0,0,0,0)';
    colorProbeCtx.fillStyle = val;
    colorProbeCtx.fillRect(0, 0, 1, 1);
    const data = colorProbeCtx.getImageData(0, 0, 1, 1).data;
    const alpha = +(data[3] / 255).toFixed(3);
    return alpha >= 1 ? `rgb(${data[0]}, ${data[1]}, ${data[2]})` : `rgba(${data[0]}, ${data[1]}, ${data[2]}, ${alpha})`;
  } catch {
    return fallback;
  }
}

function stripUnsupportedCssColorFunctions(cssText: string): string {
  const targets = ['oklch(', 'oklab(', 'color-mix(', 'light-dark(', 'lab(', 'lch('];
  let out = cssText;
  for (const fn of targets) {
    let idx = out.toLowerCase().indexOf(fn);
    while (idx !== -1) {
      let depth = 0;
      let end = idx + fn.length - 1;
      for (let i = idx + fn.length - 1; i < out.length; i++) {
        if (out[i] === '(') depth++;
        else if (out[i] === ')') {
          depth--;
          if (depth === 0) {
            end = i;
            break;
          }
        }
      }
      const expr = out.slice(idx, end + 1);
      const replacement = resolveCssColorToRgba(expr, '#334155');
      out = out.slice(0, idx) + replacement + out.slice(end + 1);
      idx = out.toLowerCase().indexOf(fn, idx + replacement.length);
    }
  }
  return out.replace(/\bin\s+(oklab|oklch|lab|lch)\b/gi, '');
}

function makeUniqueSheetName(raw: string, used: Set<string>): string {
  const base =
    String(raw || 'Doan')
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim()
      .slice(0, 28) || 'Doan';
  let name = base;
  let counter = 2;
  while (used.has(name.toLowerCase())) {
    const suffix = `_${counter++}`;
    name = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(name.toLowerCase());
  return name;
}

export function downloadJsonFile(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeFilenamePart(filename.replace(/\.json$/i, ''), 'backup') + '.json';
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadContentTemplateExcel(): void {
  const wsData = [
    [
      'Tên Nội Dung',
      'Thể Loại (Kata Cá Nhân / Kumite Cá Nhân / Kata Đồng Đội / Kumite Đồng Đội)',
      'Giới Tính (Nam / Nữ - Bắt buộc)',
      'Thảm Đấu',
      'Năm Sinh Giới Hạn (VD: 2011 = sinh từ 2011 trở lại, bỏ trống = mọi lứa tuổi)',
    ],
    ['Kata Cá Nhân Nam 2011', 'Kata Cá Nhân', 'Nam', 'Thảm 1', 2011],
    ['Kumite Cá Nhân Nữ -50kg', 'Kumite Cá Nhân', 'Nữ', 'Thảm 2', ''],
    ['Kumite Đồng Đội Nam', 'Kumite Đồng Đội', 'Nam', 'Thảm 3', ''],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(wsData), 'MauNoiDung');
  XLSX.writeFile(wb, 'Mau_Noi_Dung_Thi_Dau.xlsx');
}

export function downloadAthleteTemplateExcel(): void {
  const wsData = [
    ['Họ và Tên', 'Năm Sinh', 'Giới Tính', 'Cân Nặng', 'Nội Dung', 'Đơn Vị', 'Hạt Giống'],
    ['Nguyễn Văn An', '2011', 'Nam', '55', 'Kumite Cá Nhân Nam 2011 -55kg', 'CLB Lâm Đồng', 1],
    ['Trần Thị Bình', '2012', 'Nữ', '48', 'Kumite Cá Nhân Nữ 2011 -50kg', 'CLB Đà Lạt', 0],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(wsData), 'MauVDV');
  XLSX.writeFile(wb, 'Mau_Van_Dong_Vien.xlsx');
}

export function downloadTeamTemplateExcel(): void {
  const wsData = [
    ['Tên Đội / Đoàn', 'Nội Dung Đồng Đội', 'VĐV Chính Thức', 'VĐV Dự Bị', 'Hạt Giống'],
    ['ĐOÀN LÂM ĐỒNG 1', 'Kumite Đồng Đội Nam', 'Nguyễn A, Trần B, Lê C', 'Phạm D', 1],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(wsData), 'MauDoiDongDoi');
  XLSX.writeFile(wb, 'Mau_Doi_Dong_Doi.xlsx');
}

function readSheetRowsFromBuffer(buf: ArrayBuffer): string[][] {
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const ws = wb.Sheets[firstSheet];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
  return rows.map((row) => row.map((cell) => String(cell ?? '').trim()));
}

export interface ContentExcelImportResult {
  contents: ContentItem[];
  addedCount: number;
  skippedMissingGender: string[];
}

function inferGenderFromContentName(name: string): 'Nam' | 'Nữ' | null {
  const lower = name.toLowerCase();
  const hasFemale = /(^|[\s_\-/,(])n[ữư]($|[\s_\-/,).])/i.test(lower);
  const hasMale = /(^|[\s_\-/,(])nam($|[\s_\-/,).])/i.test(lower);
  if (hasFemale && !hasMale) return 'Nữ';
  if (hasMale && !hasFemale) return 'Nam';
  return null;
}

export function parseContentsFromExcelWithValidation(
  buf: ArrayBuffer,
  existing: ContentItem[]
): ContentExcelImportResult {
  const rows = readSheetRowsFromBuffer(buf);
  const next = [...existing];
  const seen = new Set(existing.map((c) => c.name.trim().toLowerCase()));
  const skippedMissingGender: string[] = [];
  let addedCount = 0;

  const header2 = (rows[0]?.[2] || '').toLowerCase();
  const headerHasGender = header2.includes('giới') || header2.includes('gender') || header2.includes('nam');

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const name = r[0] || '';
    const category = r[1] || 'Kumite Cá Nhân';
    if (!name || seen.has(name.toLowerCase())) continue;

    const col2Gender = normalizeGender(r[2]);
    const hasGenderCol = headerHasGender || col2Gender !== null || r.length >= 5;

    const resolvedGender = hasGenderCol
      ? col2Gender
      : normalizeGender(r[4]) || inferGenderFromContentName(name);

    if (!resolvedGender) {
      skippedMissingGender.push(name);
      continue;
    }

    seen.add(name.toLowerCase());
    const matVal = hasGenderCol ? r[3] || 'Thảm 1' : r[2] || 'Thảm 1';
    const rawAgeCol = hasGenderCol ? r[4] || '' : r[3] || '';
    const rawAgeStr = rawAgeCol.replace(/[^\d]/g, '');
    const parsedNum = rawAgeStr ? parseInt(rawAgeStr, 10) : 0;
    const isBirthYear = parsedNum >= 1900 && parsedNum <= 2100;
    next.push({
      id: Date.now() + Math.random() + i,
      name,
      category,
      gender: resolvedGender,
      mat: matVal,
      minBirthYear: isBirthYear ? parsedNum : null,
      ageLimit: !isBirthYear && parsedNum > 0 ? parsedNum : null,
    });
    addedCount++;
  }

  return { contents: next, addedCount, skippedMissingGender };
}

export function parseContentsFromExcelBuffer(
  buf: ArrayBuffer,
  existing: ContentItem[]
): ContentItem[] {
  return parseContentsFromExcelWithValidation(buf, existing).contents;
}

export function parseAthletesFromExcelBuffer(
  buf: ArrayBuffer,
  existing: Athlete[]
): Athlete[] {
  const rows = readSheetRowsFromBuffer(buf);
  const next = [...existing];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const name = r[0] || '';
    if (!name) continue;
    const rawSeed = parseInt(r[6] || r[7] || '0', 10) || 0;
    const isSeed = rawSeed > 0 || /^(true|x|1|seed|hg)$/i.test(r[6] || '');
    next.push({
      id: Date.now() + Math.random() + i,
      name,
      dob: r[1] || '',
      gender: r[2] || 'Nam',
      weight: r[3] || '0',
      content: r[4] || '',
      club: r[5] || 'Tự do',
      isSeed,
      seedRank: rawSeed > 0 ? rawSeed : undefined,
    });
  }
  return next;
}

export function parseTeamsFromExcelBuffer(
  buf: ArrayBuffer,
  existing: Team[]
): Team[] {
  const rows = readSheetRowsFromBuffer(buf);
  const next = [...existing];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const unit = r[0] || '';
    const content = r[1] || '';
    if (!unit || !content) continue;
    const mainMembers = (r[2] || '')
      .split(/,|\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const subMembers = (r[3] || '')
      .split(/,|\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const rawSeed = parseInt(r[4] || '0', 10) || 0;
    next.push({
      id: Date.now() + Math.random() + i,
      unit,
      content,
      mainMembers,
      subMembers,
      isSeed: rawSeed > 0,
      seedRank: rawSeed > 0 ? rawSeed : undefined,
    });
  }
  return next;
}

export function exportAthletesToExcel(
  athletes: Athlete[],
  filename = 'Danh_Sach_Van_Dong_Vien.xlsx'
): void {
  const wsData: Array<Array<string | number>> = [
    ['STT', 'Họ và Tên', 'Năm Sinh', 'Giới Tính', 'Cân Nặng', 'Nội Dung', 'Đơn Vị', 'Hạt Giống'],
  ];
  athletes.forEach((a, idx) =>
    wsData.push([
      idx + 1,
      a.name || '',
      a.dob || '',
      a.gender || '',
      a.weight || '',
      a.content || '',
      a.club || '',
      a.seedRank || (a.isSeed ? 1 : 0),
    ])
  );
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DanhSachVDV');
  XLSX.writeFile(wb, filename);
}

export function exportClubAthletesToExcel(
  club: string,
  athletes: Athlete[],
  teams: Team[] = []
): void {
  const targetClub = club.trim().toLowerCase();
  const clubAthletes = athletes.filter(
    (a) => (a.club || 'Tự do').trim().toLowerCase() === targetClub
  );
  const clubTeams = teams.filter((t) =>
    (t.unit || '').trim().toLowerCase().startsWith(targetClub)
  );

  const wb = XLSX.utils.book_new();
  const athRows: Array<Array<string | number>> = [
    ['STT', 'Họ và Tên', 'Năm Sinh', 'Giới Tính', 'Cân Nặng', 'Nội Dung', 'Đơn Vị', 'Hạt Giống'],
  ];
  clubAthletes.forEach((a, idx) => {
    athRows.push([
      idx + 1,
      a.name || '',
      a.dob || '',
      a.gender || '',
      a.weight || '',
      a.content || '',
      a.club || club,
      a.seedRank || (a.isSeed ? 1 : 0),
    ]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(athRows), 'VDV_Ca_Nhan');

  if (clubTeams.length > 0) {
    const teamRows: Array<Array<string | number>> = [
      ['STT', 'Tên Đội', 'Nội Dung Đồng Đội', 'Thành Viên Chính Thức', 'Thành Viên Dự Bị', 'Hạt Giống'],
    ];
    clubTeams.forEach((t, idx) => {
      teamRows.push([
        idx + 1,
        t.unit || '',
        t.content || '',
        (t.mainMembers || []).join(', '),
        (t.subMembers || []).join(', '),
        t.seedRank || (t.isSeed ? 1 : 0),
      ]);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(teamRows), 'Doi_Dong_Doi');
  }

  XLSX.writeFile(wb, `Danh_Sach_VDV_${sanitizeFilenamePart(club, 'Doan')}.xlsx`);
}

export function exportAllClubsMultiSheetExcel(athletes: Athlete[], teams: Team[] = []): void {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>(['tong_hop']);

  const statsRows = computeGenderStats(athletes);
  const totals = computeTournamentGenderTotals(athletes);
  const summaryData: Array<Array<string | number>> = [
    ['STT', 'Đơn Vị / Đoàn', 'VĐV Nam', 'VĐV Nữ', 'Tổng VĐV'],
    ...statsRows.map((r, i) => [i + 1, r.club, r.male, r.female, r.total]),
    ['', 'TỔNG CỘNG TOÀN GIẢI', totals.totalMale, totals.totalFemale, totals.totalAthletes],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryData), 'Tong_Hop');

  const clubMap = new Map<string, Athlete[]>();
  for (const a of athletes) {
    const clubName = (a.club || 'Tự do').trim() || 'Tự do';
    const list = clubMap.get(clubName) || [];
    list.push(a);
    clubMap.set(clubName, list);
  }

  Array.from(clubMap.keys())
    .sort()
    .forEach((clubName) => {
      const list = clubMap.get(clubName) || [];
      const rows: Array<Array<string | number>> = [
        ['STT', 'Họ và Tên', 'Năm Sinh', 'Giới Tính', 'Cân Nặng', 'Nội Dung', 'Đơn Vị', 'Hạt Giống'],
      ];
      list.forEach((a, idx) => {
        rows.push([
          idx + 1,
          a.name || '',
          a.dob || '',
          a.gender || '',
          a.weight || '',
          a.content || '',
          a.club || clubName,
          a.seedRank || (a.isSeed ? 1 : 0),
        ]);
      });
      const clubTeams = teams.filter((t) =>
        (t.unit || '').trim().toLowerCase().startsWith(clubName.trim().toLowerCase())
      );
      if (clubTeams.length > 0) {
        rows.push([]);
        rows.push(['STT', 'Tên Đội Đồng Đội', 'Nội Dung Đồng Đội', 'Thành Viên Chính Thức', 'Thành Viên Dự Bị']);
        clubTeams.forEach((t, idx) => {
          rows.push([
            idx + 1,
            t.unit || '',
            t.content || '',
            (t.mainMembers || []).join(', '),
            (t.subMembers || []).join(', '),
          ]);
        });
      }
      const sheetName = makeUniqueSheetName(clubName, usedNames);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheetName);
    });

  XLSX.writeFile(wb, 'Danh_Sach_VDV_Tung_Doan.xlsx');
}

export function exportTeamsToExcel(teams: Team[]): void {
  const wsData: Array<Array<string | number>> = [
    ['Tên Đội / Đoàn', 'Nội Dung Đồng Đội', 'Thành Viên Chính Thức', 'Thành Viên Dự Bị', 'Hạt Giống'],
  ];
  teams.forEach((t) =>
    wsData.push([
      t.unit || '',
      t.content || '',
      (t.mainMembers || []).join(', '),
      (t.subMembers || []).join(', '),
      t.seedRank || (t.isSeed ? 1 : 0),
    ])
  );
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DanhSachDoi');
  XLSX.writeFile(wb, 'Danh_Sach_Doi_Dong_Doi.xlsx');
}

export function exportGenderStatsToExcel(athletes: Athlete[]): void {
  const rows = computeGenderStats(athletes);
  const totals = computeTournamentGenderTotals(athletes);
  const wsData: Array<Array<string | number>> = [['STT', 'Đơn Vị', 'Nam', 'Nữ', 'Tổng']];
  rows.forEach((row, idx) => {
    wsData.push([idx + 1, row.club, row.male, row.female, row.total]);
  });
  wsData.push(['', 'TỔNG CỘNG TOÀN GIẢI', totals.totalMale, totals.totalFemale, totals.totalAthletes]);
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ThongKeVDV');
  XLSX.writeFile(wb, 'Thong_Ke_VDV_Theo_Doan.xlsx');
}

export function exportContentRostersToExcel(
  contents: ContentItem[],
  athletes: Athlete[],
  teams: Team[],
  filename = 'Danh_Sach_VDV_Theo_Noi_Dung.xlsx'
): void {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>(['tong_hop']);

  const summaryRows: Array<Array<string | number>> = [
    ['STT', 'Tên Nội Dung', 'Thể Thức', 'Giới Tính', 'Thảm Đấu', 'Số Lượng Đăng Ký'],
  ];

  contents.forEach((c, idx) => {
    const roster = getContentRoster(c, athletes, teams);
    summaryRows.push([
      idx + 1,
      c.name,
      c.category,
      c.gender || '---',
      c.mat || 'Thảm 1',
      `${roster.totalCount} ${roster.isTeam ? 'Đội' : 'VĐV'}`,
    ]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Tong_Hop');

  contents.forEach((c) => {
    const roster = getContentRoster(c, athletes, teams);
    const sheetRows: Array<Array<string | number>> = roster.isTeam
      ? [
          ['NỘI DUNG:', c.name, 'THẢM:', c.mat || 'Thảm 1'],
          ['STT', 'Tên Đội / Đơn Vị', 'Thành Viên Chính Thức', 'Thành Viên Dự Bị', 'Hạt Giống'],
          ...roster.teams.map((t, idx) => [
            idx + 1,
            t.unit || '',
            (t.mainMembers || []).join(', '),
            (t.subMembers || []).join(', '),
            t.seedRank || (t.isSeed ? 1 : 0),
          ]),
        ]
      : [
          ['NỘI DUNG:', c.name, 'THẢM:', c.mat || 'Thảm 1'],
          ['STT', 'Họ và Tên', 'Năm Sinh', 'Giới Tính', 'Cân Nặng', 'Đơn Vị / Đoàn', 'Hạt Giống'],
          ...roster.athletes.map((a, idx) => [
            idx + 1,
            a.name || '',
            a.dob || '',
            a.gender || '',
            a.weight || '',
            a.club || '',
            a.seedRank || (a.isSeed ? 1 : 0),
          ]),
        ];

    const sheetName = makeUniqueSheetName(c.name, usedNames);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheetRows), sheetName);
  });

  XLSX.writeFile(wb, filename);
}

export function exportMatScheduleToExcel(
  schedule: TournamentScheduleSummary,
  filename = 'Lich_Thi_Dau_Du_Kien_Cac_Tham.xlsx'
): void {
  const wb = XLSX.utils.book_new();
  const rows: Array<Array<string | number>> = [
    [
      'STT',
      'Nội Dung Thi Đấu',
      'Hình Thức',
      'Thảm Đấu',
      'SL VĐV/Đội',
      'Số Trận Dự Kiến',
      'Phút / Trận',
      'Thời Lượng Nội Dung',
      'Ngày Thi Đấu',
      'Giờ Bắt Đầu',
      'Giờ Kết Thúc',
      'Ghi Chú',
    ],
  ];

  schedule.items.forEach((item, idx) => {
    const notes: string[] = [];
    if (item.crossesRefereeBreak) notes.push('Qua giờ nghỉ trọng tài');
    if (item.crossesLunch) notes.push('Qua giờ nghỉ trưa');
    if (item.overflowsConfiguredDays) notes.push('Vượt quá số ngày cấu hình');
    rows.push([
      idx + 1,
      item.contentName,
      item.category,
      item.mat,
      item.participantCount,
      item.matchCount,
      item.minutesPerMatch,
      formatDurationMinutes(item.durationMinutes),
      `Ngày ${item.dayNumber}`,
      item.startTime,
      item.endTime,
      notes.join('; '),
    ]);
  });

  rows.push([]);
  rows.push([
    '',
    'TỔNG KẾT TOÀN GIẢI',
    '',
    '',
    '',
    schedule.totalMatches,
    '',
    formatDurationMinutes(schedule.totalContentMinutes),
    `${schedule.requiredDays} ngày cần thiết`,
    `Thảm dài nhất: ${formatDurationMinutes(schedule.longestMatMinutes)}`,
    '',
    schedule.fitsWithinConfiguredDays ? 'Đủ lịch thi đấu' : 'Cảnh báo vượt số ngày!',
  ]);

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'LichThiDau');
  XLSX.writeFile(wb, filename);
}

export function exportSelectedContentResultsToExcel(
  appData: AppData,
  selectedNames: string[],
  filename = 'Ket_Qua_Thi_Dau_Chon_Loc.xlsx'
): void {
  const wsData: Array<Array<string | number>> = [
    ['STT', 'Tên VĐV/Đội', 'CLB/Đơn Vị', 'Thành Tích', 'Nội Dung'],
  ];
  let stt = 1;
  appData.contents.forEach((c) => {
    if (selectedNames.includes(c.name)) {
      const res = appData.results.find((r) => r.contentName === c.name);
      const goldObj = res?.gold;
      const silverObj = res?.silver;
      wsData.push([
        stt++,
        getParticipantLabel(goldObj) || '---',
        goldObj?.club || goldObj?.unit || '---',
        'Huy chương vàng',
        c.name,
      ]);
      wsData.push([
        stt++,
        getParticipantLabel(silverObj) || '---',
        silverObj?.club || silverObj?.unit || '---',
        'Huy chương bạc',
        c.name,
      ]);
    }
  });
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'KetQuaCacNoiDung');
  XLSX.writeFile(wb, filename);
}

function addCanvasToPdfMultiPage(
  pdf: jsPDF,
  canvas: HTMLCanvasElement,
  marginMm = 8
): void {
  const pdfWidth = pdf.internal.pageSize.getWidth();
  const pdfHeight = pdf.internal.pageSize.getHeight();
  const drawW = pdfWidth - marginMm * 2;
  const pageContentHeightMm = pdfHeight - marginMm * 2;
  const pxPerMm = canvas.width / drawW;
  const pageSliceHeightPx = Math.max(1, Math.floor(pageContentHeightMm * pxPerMm));

  let srcY = 0;
  let pageIndex = 0;
  while (srcY < canvas.height) {
    const sliceH = Math.min(pageSliceHeightPx, canvas.height - srcY);
    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = canvas.width;
    sliceCanvas.height = sliceH;
    const ctx = sliceCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(canvas, 0, srcY, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
    }
    const imgData = sliceCanvas.toDataURL('image/png');
    if (pageIndex > 0) pdf.addPage();
    const drawH = (sliceH * drawW) / canvas.width;
    pdf.addImage(imgData, 'PNG', marginMm, marginMm, drawW, drawH);
    srcY += sliceH;
    pageIndex++;
  }
}

async function renderHtmlToPdf(
  htmlContent: string,
  filename: string,
  orientation: 'p' | 'l' = 'p',
  widthPx = 800
): Promise<void> {
  // Isolate PDF markup inside an iframe with pure hex CSS so Tailwind v4 oklch/color-mix styles never interfere with html2canvas.
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = `${widthPx}px`;
  iframe.style.height = '1400px';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) throw new Error('Cannot initialize PDF frame');

    doc.open();
    doc.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff;
        color: #0f172a;
        font-family: Arial, Helvetica, sans-serif;
      }
      #pdf-root {
        width: ${widthPx}px;
        padding: 28px;
        background: #ffffff;
        color: #0f172a;
      }
      table { width: 100%; border-collapse: collapse; }
      th, td { word-break: break-word; }
    </style>
  </head>
  <body>
    <div id="pdf-root">${htmlContent}</div>
  </body>
</html>`);
    doc.close();

    await new Promise((resolve) => setTimeout(resolve, 60));

    const rootEl = doc.getElementById('pdf-root') || doc.body;
    const canvas = await html2canvas(rootEl, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      width: widthPx,
      windowWidth: widthPx,
    });

    const pdf = new jsPDF(orientation, 'mm', 'a4');
    addCanvasToPdfMultiPage(pdf, canvas, 8);
    pdf.save(filename);
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}

export async function exportClubAthletesPdf(
  tournamentTitle: string,
  club: string,
  athletes: Athlete[],
  teams: Team[] = []
): Promise<void> {
  const targetClub = club.trim().toLowerCase();
  const clubAthletes = athletes.filter(
    (a) => (a.club || 'Tự do').trim().toLowerCase() === targetClub
  );
  const clubTeams = teams.filter((t) =>
    (t.unit || '').trim().toLowerCase().startsWith(targetClub)
  );
  const totals = computeTournamentGenderTotals(clubAthletes);

  const athRows = clubAthletes
    .map(
      (a, idx) => `
      <tr>
        <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: bold;">${idx + 1}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: left; font-weight: bold;">${escapeHtml(a.name)}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px;">${escapeHtml(a.dob || '---')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; color: ${(a.gender || '').trim().toLowerCase() === 'nam' ? '#2563eb' : '#db2777'}; font-weight: bold;">${escapeHtml(a.gender || '')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px;">${escapeHtml(a.weight || '0')} kg</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">${escapeHtml(a.content)}</td>
        <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: bold; color: #b45309;">${a.seedRank ? `#${a.seedRank}` : a.isSeed ? 'HG' : '---'}</td>
      </tr>
    `
    )
    .join('');

  const teamSection =
    clubTeams.length > 0
      ? `
      <h3 style="font-size: 13px; font-weight: bold; color: #1e3a8a; margin: 18px 0 8px; text-transform: uppercase;">DANH SÁCH ĐỘI ĐỒNG ĐỘI (${clubTeams.length})</h3>
      <table style="font-size: 11px; text-align: center; border: 2px solid #1e293b;">
        <thead>
          <tr style="background-color: #eff6ff;">
            <th style="border: 1px solid #1e293b; padding: 6px; width: 40px;">#</th>
            <th style="border: 1px solid #1e293b; padding: 6px; text-align: left;">Tên Đội</th>
            <th style="border: 1px solid #1e293b; padding: 6px; text-align: left;">Nội Dung</th>
            <th style="border: 1px solid #1e293b; padding: 6px; text-align: left;">Thành Viên</th>
          </tr>
        </thead>
        <tbody>
          ${clubTeams
            .map(
              (t, idx) => `
              <tr>
                <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: bold;">${idx + 1}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: left; font-weight: bold;">${escapeHtml(t.unit)}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">${escapeHtml(t.content)}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">${escapeHtml(t.mainMembers.join(', '))}${t.subMembers.length ? ` (Dự bị: ${escapeHtml(t.subMembers.join(', '))})` : ''}</td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    `
      : '';

  const htmlContent = `
    <div style="text-align: center; margin-bottom: 16px;">
      <div style="font-size: 13px; font-weight: bold; color: #475569; text-transform: uppercase;">${escapeHtml(tournamentTitle)}</div>
      <h1 style="font-size: 18px; font-weight: 900; color: #b91c1c; margin: 6px 0 4px; text-transform: uppercase;">DANH SÁCH VĐV ĐOÀN: ${escapeHtml(club)}</h1>
      <div style="font-size: 12px; font-weight: bold; color: #334155;">
        Tổng VĐV: ${totals.totalAthletes} (Nam: ${totals.totalMale} | Nữ: ${totals.totalFemale})
      </div>
    </div>
    <table style="font-size: 11px; text-align: center; border: 2px solid #1e293b;">
      <thead>
        <tr style="background-color: #f1f5f9;">
          <th style="border: 1px solid #1e293b; padding: 7px; width: 38px;">STT</th>
          <th style="border: 1px solid #1e293b; padding: 7px; text-align: left;">Họ và Tên</th>
          <th style="border: 1px solid #1e293b; padding: 7px; width: 65px;">Năm Sinh</th>
          <th style="border: 1px solid #1e293b; padding: 7px; width: 65px;">Giới Tính</th>
          <th style="border: 1px solid #1e293b; padding: 7px; width: 70px;">Cân Nặng</th>
          <th style="border: 1px solid #1e293b; padding: 7px; text-align: left;">Nội Dung Thi Đấu</th>
          <th style="border: 1px solid #1e293b; padding: 7px; width: 65px;">Hạt Giống</th>
        </tr>
      </thead>
      <tbody>
        ${
          athRows ||
          '<tr><td colspan="7" style="border: 1px solid #cbd5e1; padding: 12px; color: #64748b;">Không có VĐV cá nhân.</td></tr>'
        }
      </tbody>
    </table>
    ${teamSection}
  `;

  await renderHtmlToPdf(
    htmlContent,
    `Danh_Sach_VDV_${sanitizeFilenamePart(club, 'Doan')}.pdf`,
    'p',
    820
  );
}

export async function exportGenderStatsPdf(
  tournamentTitle: string,
  athletes: Athlete[]
): Promise<void> {
  const rows = computeGenderStats(athletes);
  const totals = computeTournamentGenderTotals(athletes);

  const rowsHtml = rows
    .map(
      (r, idx) => `
      <tr>
        <td style="border: 1px solid #cbd5e1; padding: 8px; font-weight: bold;">${idx + 1}</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px; text-align: left; font-weight: bold;">${escapeHtml(r.club)}</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px; color: #2563eb; font-weight: bold;">${r.male}</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px; color: #db2777; font-weight: bold;">${r.female}</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px; font-weight: 900;">${r.total}</td>
      </tr>
    `
    )
    .join('');

  const htmlContent = `
    <div style="text-align: center; margin-bottom: 16px;">
      <div style="font-size: 14px; font-weight: bold; color: #334155; text-transform: uppercase;">${escapeHtml(tournamentTitle)}</div>
      <h1 style="font-size: 19px; font-weight: 900; color: #b91c1c; margin: 5px 0 12px; text-transform: uppercase;">THỐNG KÊ VẬN ĐỘNG VIÊN NAM / NỮ TOÀN GIẢI</h1>
      <div style="display: flex; gap: 12px; justify-content: center; margin-bottom: 12px;">
        <div style="flex: 1; border: 2px solid #93c5fd; background: #eff6ff; border-radius: 8px; padding: 10px;">
          <div style="font-size: 11px; color: #1d4ed8; font-weight: bold;">TỔNG VĐV NAM</div>
          <div style="font-size: 22px; color: #1e3a8a; font-weight: 900;">${totals.totalMale}</div>
        </div>
        <div style="flex: 1; border: 2px solid #f9a8d4; background: #fdf2f8; border-radius: 8px; padding: 10px;">
          <div style="font-size: 11px; color: #be185d; font-weight: bold;">TỔNG VĐV NỮ</div>
          <div style="font-size: 22px; color: #831843; font-weight: 900;">${totals.totalFemale}</div>
        </div>
        <div style="flex: 1; border: 2px solid #86efac; background: #f0fdf4; border-radius: 8px; padding: 10px;">
          <div style="font-size: 11px; color: #15803d; font-weight: bold;">TỔNG CỘNG CẢ GIẢI (${totals.totalClubs} ĐOÀN)</div>
          <div style="font-size: 22px; color: #14532d; font-weight: 900;">${totals.totalAthletes}</div>
        </div>
      </div>
    </div>
    <table style="font-size: 12px; text-align: center; border: 2px solid #1e293b;">
      <thead>
        <tr style="background-color: #f1f5f9;">
          <th style="border: 1px solid #1e293b; padding: 8px; width: 55px;">STT</th>
          <th style="border: 1px solid #1e293b; padding: 8px; text-align: left;">Đơn Vị / Đoàn</th>
          <th style="border: 1px solid #1e293b; padding: 8px; color: #2563eb; width: 90px;">Nam</th>
          <th style="border: 1px solid #1e293b; padding: 8px; color: #db2777; width: 90px;">Nữ</th>
          <th style="border: 1px solid #1e293b; padding: 8px; width: 90px;">Tổng</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr style="background-color: #fef3c7; font-weight: 900;">
          <td colspan="2" style="border: 1px solid #1e293b; padding: 9px; text-align: left;">TỔNG CỘNG TOÀN GIẢI</td>
          <td style="border: 1px solid #1e293b; padding: 9px; color: #1d4ed8;">${totals.totalMale}</td>
          <td style="border: 1px solid #1e293b; padding: 9px; color: #be185d;">${totals.totalFemale}</td>
          <td style="border: 1px solid #1e293b; padding: 9px; color: #0f172a;">${totals.totalAthletes}</td>
        </tr>
      </tbody>
    </table>
  `;

  await renderHtmlToPdf(htmlContent, 'Thong_Ke_VDV_Theo_Doan.pdf', 'p', 800);
}

export async function exportContentRostersPdf(
  tournamentTitle: string,
  contents: ContentItem[],
  athletes: Athlete[],
  teams: Team[],
  reportHeading = 'DANH SÁCH VĐV THEO NỘI DUNG THI ĐẤU',
  filename = 'Danh_Sach_VDV_Theo_Noi_Dung.pdf'
): Promise<void> {
  const sectionsHtml = contents
    .map((c, idx) => {
      const roster = getContentRoster(c, athletes, teams);
      const tableBody = roster.isTeam
        ? roster.teams.length === 0
          ? '<tr><td colspan="4" style="border: 1px solid #cbd5e1; padding: 10px; color: #64748b; font-style: italic;">Chưa có đội nào đăng ký.</td></tr>'
          : roster.teams
              .map(
                (t, tIdx) => `
              <tr>
                <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: bold;">${tIdx + 1}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: left; font-weight: bold;">${escapeHtml(t.unit)}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">${escapeHtml((t.mainMembers || []).join(', '))}</td>
                <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">${escapeHtml((t.subMembers || []).join(', ') || '---')}</td>
              </tr>`
              )
              .join('')
        : roster.athletes.length === 0
        ? '<tr><td colspan="6" style="border: 1px solid #cbd5e1; padding: 10px; color: #64748b; font-style: italic;">Chưa có VĐV nào đăng ký.</td></tr>'
        : roster.athletes
            .map(
              (a, aIdx) => `
            <tr>
              <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: bold;">${aIdx + 1}</td>
              <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: left; font-weight: bold;">${escapeHtml(a.name)}</td>
              <td style="border: 1px solid #cbd5e1; padding: 6px;">${escapeHtml(a.dob || '---')}</td>
              <td style="border: 1px solid #cbd5e1; padding: 6px; color: ${(a.gender || '').trim().toLowerCase() === 'nam' ? '#2563eb' : '#db2777'}; font-weight: bold;">${escapeHtml(a.gender || '')}</td>
              <td style="border: 1px solid #cbd5e1; padding: 6px;">${escapeHtml(a.weight || '0')} kg</td>
              <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: left; font-weight: 600;">${escapeHtml(a.club || '')}</td>
            </tr>`
            )
            .join('');

      const tableHead = roster.isTeam
        ? `
          <tr style="background-color: #f1f5f9;">
            <th style="border: 1px solid #1e293b; padding: 6px; width: 42px;">STT</th>
            <th style="border: 1px solid #1e293b; padding: 6px; text-align: left;">Tên Đội / Đơn Vị</th>
            <th style="border: 1px solid #1e293b; padding: 6px; text-align: left;">Thành Viên Chính Thức</th>
            <th style="border: 1px solid #1e293b; padding: 6px; text-align: left;">Thành Viên Dự Bị</th>
          </tr>`
        : `
          <tr style="background-color: #f1f5f9;">
            <th style="border: 1px solid #1e293b; padding: 6px; width: 42px;">STT</th>
            <th style="border: 1px solid #1e293b; padding: 6px; text-align: left;">Họ và Tên</th>
            <th style="border: 1px solid #1e293b; padding: 6px; width: 70px;">Năm Sinh</th>
            <th style="border: 1px solid #1e293b; padding: 6px; width: 65px;">Giới Tính</th>
            <th style="border: 1px solid #1e293b; padding: 6px; width: 75px;">Cân Nặng</th>
            <th style="border: 1px solid #1e293b; padding: 6px; text-align: left;">Đơn Vị / CLB</th>
          </tr>`;

      return `
        <div style="margin-bottom: 22px; page-break-inside: avoid;">
          <div style="background-color: #fef2f2; border-left: 4px solid #dc2626; padding: 8px 12px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
            <div>
              <div style="font-size: 13px; font-weight: 900; color: #991b1b; text-transform: uppercase;">${idx + 1}. ${escapeHtml(c.name)}</div>
              <div style="font-size: 10px; color: #475569; font-weight: bold;">${escapeHtml(c.category)}${c.gender ? ` • ${escapeHtml(c.gender)}` : ''} • ${escapeHtml(c.mat || 'Thảm 1')}</div>
            </div>
            <div style="font-size: 11px; font-weight: 900; color: #1e3a8a; background: #dbeafe; padding: 4px 10px; border-radius: 6px;">
              ${roster.totalCount} ${roster.isTeam ? 'Đội' : 'VĐV'}
            </div>
          </div>
          <table style="font-size: 11px; text-align: center; border: 2px solid #1e293b;">
            <thead>${tableHead}</thead>
            <tbody>${tableBody}</tbody>
          </table>
        </div>
      `;
    })
    .join('');

  const htmlContent = `
    <div style="text-align: center; margin-bottom: 18px;">
      <div style="font-size: 13px; font-weight: bold; color: #475569; text-transform: uppercase;">${escapeHtml(tournamentTitle)}</div>
      <h1 style="font-size: 19px; font-weight: 900; color: #b91c1c; margin: 5px 0; text-transform: uppercase;">${escapeHtml(reportHeading)}</h1>
      <div style="font-size: 11px; font-weight: bold; color: #334155;">Tổng số nội dung: ${contents.length}</div>
    </div>
    ${sectionsHtml}
  `;

  await renderHtmlToPdf(htmlContent, filename, 'p', 820);
}

export async function exportSelectedResultsPdf(
  appData: AppData,
  selectedNames: string[],
  titleText = 'KẾT QUẢ THI ĐẤU CÁC NỘI DUNG ĐÃ CHỌN',
  filename = 'Ket_Qua_Cac_Noi_Dung_Chon_Loc.pdf'
): Promise<void> {
  let rowsHtml = '';
  let idx = 1;
  appData.contents.forEach((c) => {
    if (selectedNames.includes(c.name)) {
      const res = appData.results.find((r) => r.contentName === c.name);
      const formatWithClub = (p?: typeof res extends undefined ? never : NonNullable<typeof res>['gold']) => {
        const lbl = getParticipantLabel(p);
        if (!lbl) return '---';
        return p?.club && p.club !== lbl ? `${lbl} (${p.club})` : lbl;
      };
      const gold = formatWithClub(res?.gold);
      const silver = formatWithClub(res?.silver);
      const bronzes =
        res?.bronzes && res.bronzes.length > 0
          ? res.bronzes.map((b) => formatWithClub(b)).join(', ')
          : 'Đồng hạng';
      rowsHtml += `
        <tr>
          <td style="border: 1px solid #1e293b; padding: 8px; font-weight: bold;">${idx++}</td>
          <td style="border: 1px solid #1e293b; padding: 8px; text-align: left; font-weight: bold;">${escapeHtml(c.name)}</td>
          <td style="border: 1px solid #1e293b; padding: 8px; color: #b45309; font-weight: bold;">${escapeHtml(gold)}</td>
          <td style="border: 1px solid #1e293b; padding: 8px;">${escapeHtml(silver)}</td>
          <td style="border: 1px solid #1e293b; padding: 8px; font-style: italic; color: #64748b;">${escapeHtml(bronzes)}</td>
        </tr>
      `;
    }
  });

  const htmlContent = `
    <div style="text-align: center; margin-bottom: 20px;">
      <h2 style="font-size: 16px; font-weight: bold; color: #334155; text-transform: uppercase;">${escapeHtml(appData.tournamentTitle)}</h2>
      <h1 style="font-size: 20px; font-weight: 900; color: #b91c1c; margin-top: 5px; text-transform: uppercase;">${escapeHtml(titleText)}</h1>
    </div>
    <table style="width: 100%; border-collapse: collapse; font-size: 12px; text-align: center; border: 2px solid #1e293b;">
      <thead>
        <tr style="background-color: #f1f5f9;">
          <th style="border: 1px solid #1e293b; padding: 8px; width: 40px;">#</th>
          <th style="border: 1px solid #1e293b; padding: 8px; text-align: left;">Nội Dung</th>
          <th style="border: 1px solid #1e293b; padding: 8px;">Huy Chương Vàng</th>
          <th style="border: 1px solid #1e293b; padding: 8px;">Huy Chương Bạc</th>
          <th style="border: 1px solid #1e293b; padding: 8px;">Huy Chương Đồng</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  `;

  await renderHtmlToPdf(htmlContent, filename, 'p', 800);
}

export async function exportMedalStandingsPdf(appData: AppData): Promise<void> {
  const standings = computeMedalTable(appData);
  const rowsHtml = standings
    .map(
      (row, idx) => `
      <tr>
        <td style="border: 1px solid #1e293b; padding: 8px; font-weight: bold;">#${idx + 1}</td>
        <td style="border: 1px solid #1e293b; padding: 8px; text-align: left; font-weight: bold;">${escapeHtml(row.unit)}</td>
        <td style="border: 1px solid #1e293b; padding: 8px; color: #b45309; font-weight: bold;">${row.gold}</td>
        <td style="border: 1px solid #1e293b; padding: 8px;">${row.silver}</td>
        <td style="border: 1px solid #1e293b; padding: 8px;">${row.bronze}</td>
        <td style="border: 1px solid #1e293b; padding: 8px; font-weight: bold;">${row.total}</td>
      </tr>
    `
    )
    .join('');

  const htmlContent = `
    <div style="text-align: center; margin-bottom: 20px;">
      <h2 style="font-size: 16px; font-weight: bold; color: #334155; text-transform: uppercase;">${escapeHtml(appData.tournamentTitle)}</h2>
      <h1 style="font-size: 20px; font-weight: 900; color: #b91c1c; margin-top: 5px; text-transform: uppercase;">BẢNG TỔNG SẮP HUY CHƯƠNG</h1>
    </div>
    <table style="width: 100%; border-collapse: collapse; font-size: 12px; text-align: center; border: 2px solid #1e293b;">
      <thead>
        <tr style="background-color: #f1f5f9;">
          <th style="border: 1px solid #1e293b; padding: 8px; width: 60px;">Hạng</th>
          <th style="border: 1px solid #1e293b; padding: 8px; text-align: left;">Đơn Vị</th>
          <th style="border: 1px solid #1e293b; padding: 8px;">Vàng</th>
          <th style="border: 1px solid #1e293b; padding: 8px;">Bạc</th>
          <th style="border: 1px solid #1e293b; padding: 8px;">Đồng</th>
          <th style="border: 1px solid #1e293b; padding: 8px;">Tổng</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  `;

  await renderHtmlToPdf(htmlContent, 'Bang_Tong_Sap_Huy_Chuong.pdf', 'p', 800);
}

interface BakedElementStyle {
  color: string;
  backgroundColor: string;
  borderTopColor: string;
  borderRightColor: string;
  borderBottomColor: string;
  borderLeftColor: string;
  outlineColor: string;
  textDecorationColor: string;
  webkitTextStrokeColor: string;
  fill: string;
  stroke: string;
}

function collectLiveColorStyles(root: HTMLElement): BakedElementStyle[] {
  const result: BakedElementStyle[] = [];
  const walk = (el: Element) => {
    const cs = window.getComputedStyle(el);
    result.push({
      color: resolveCssColorToRgba(cs.color, '#0f172a'),
      backgroundColor: resolveCssColorToRgba(cs.backgroundColor, 'transparent'),
      borderTopColor: resolveCssColorToRgba(cs.borderTopColor, '#cbd5e1'),
      borderRightColor: resolveCssColorToRgba(cs.borderRightColor, '#cbd5e1'),
      borderBottomColor: resolveCssColorToRgba(cs.borderBottomColor, '#cbd5e1'),
      borderLeftColor: resolveCssColorToRgba(cs.borderLeftColor, '#cbd5e1'),
      outlineColor: resolveCssColorToRgba(cs.outlineColor, '#334155'),
      textDecorationColor: resolveCssColorToRgba(cs.textDecorationColor, '#0f172a'),
      webkitTextStrokeColor: resolveCssColorToRgba(
        cs.getPropertyValue('-webkit-text-stroke-color'),
        '#0f172a'
      ),
      fill: resolveCssColorToRgba(cs.getPropertyValue('fill'), 'none'),
      stroke: resolveCssColorToRgba(cs.getPropertyValue('stroke'), 'none'),
    });
    for (let i = 0; i < el.children.length; i++) {
      walk(el.children[i]);
    }
  };
  walk(root);
  return result;
}

function collectSanitizedDocumentCss(): string {
  const chunks: string[] = [];
  for (let i = 0; i < document.styleSheets.length; i++) {
    const sheet = document.styleSheets[i];
    try {
      const rules = sheet.cssRules;
      for (let j = 0; j < rules.length; j++) {
        chunks.push(rules[j].cssText);
      }
    } catch {
      // Skip cross-origin sheets safely
    }
  }
  return stripUnsupportedCssColorFunctions(chunks.join('\n'));
}

export async function exportBracketContainerPdf(container: HTMLElement): Promise<void> {
  const pages = container.querySelectorAll<HTMLElement>('.bracket-page');
  if (pages.length === 0) return;

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 6;
  const maxW = pageWidth - margin * 2;
  const maxH = pageHeight - margin * 2;

  const sanitizedCss = collectSanitizedDocumentCss();

  for (let i = 0; i < pages.length; i++) {
    const livePage = pages[i];
    const rect = livePage.getBoundingClientRect();
    const targetWidth = Math.max(960, Math.ceil(rect.width || livePage.scrollWidth || 1100));
    const bakedStyles = collectLiveColorStyles(livePage);

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '-10000px';
    iframe.style.top = '0';
    iframe.style.width = `${targetWidth + 40}px`;
    iframe.style.height = '1200px';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    let canvas: HTMLCanvasElement;
    let imgData: string;

    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc) throw new Error('Cannot initialize bracket PDF frame');

      doc.open();
      doc.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>${sanitizedCss}</style>
    <style>
      html, body, #bracket-pdf-wrap, #bracket-pdf-wrap * {
        font-family: Arial, Helvetica, sans-serif !important;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff !important;
        color: #0f172a !important;
      }
      .no-print { display: none !important; }
      #bracket-pdf-wrap {
        width: ${targetWidth}px;
        background: #ffffff;
        padding: 4px;
      }
      .sd-row {
        display: flex !important;
        align-items: center !important;
      }
      .sd-text-center-area {
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        height: 100% !important;
      }
      .sd-label-line {
        display: inline-flex !important;
        align-items: baseline !important;
        justify-content: center !important;
        gap: 5px !important;
        font-size: 15px !important;
        line-height: 1 !important;
        position: relative !important;
        top: -1.5px !important;
      }
      .sd-name-text {
        font-size: 15px !important;
        line-height: 1 !important;
      }
      .sd-club-inline {
        font-size: 12.5px !important;
        line-height: 1 !important;
      }
      .sd-bye-text {
        font-size: 13px !important;
        line-height: 1 !important;
        position: relative !important;
        top: -1.5px !important;
      }
      .sd-champion-body {
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
      }
      .sd-champion-body .sd-label-line {
        top: -1px !important;
      }
      .sd-champion-name {
        font-size: 16px !important;
        line-height: 1.1 !important;
      }
      .sd-champion-club {
        font-size: 13px !important;
        line-height: 1.1 !important;
      }
      .bracket-page-footer {
        display: block !important;
        width: 100% !important;
        text-align: center !important;
      }
    </style>
  </head>
  <body>
    <div id="bracket-pdf-wrap"></div>
  </body>
</html>`);
      doc.close();

      const wrap = doc.getElementById('bracket-pdf-wrap');
      if (!wrap) throw new Error('Missing bracket PDF wrapper');

      const clonedPage = doc.importNode(livePage, true) as HTMLElement;
      clonedPage.style.margin = '0';
      clonedPage.style.boxShadow = 'none';
      wrap.appendChild(clonedPage);

      let idx = 0;
      const applyBaked = (el: Element) => {
        const s = bakedStyles[idx++];
        if (s && 'style' in el) {
          const styledEl = el as HTMLElement | SVGElement;
          const rawInline = styledEl.getAttribute('style') || '';
          if (/oklch|oklab|color-mix/i.test(rawInline)) {
            styledEl.setAttribute('style', stripUnsupportedCssColorFunctions(rawInline));
          }
          if (s.color) styledEl.style.color = s.color;
          if (s.backgroundColor) styledEl.style.backgroundColor = s.backgroundColor;
          if (s.borderTopColor) styledEl.style.borderTopColor = s.borderTopColor;
          if (s.borderRightColor) styledEl.style.borderRightColor = s.borderRightColor;
          if (s.borderBottomColor) styledEl.style.borderBottomColor = s.borderBottomColor;
          if (s.borderLeftColor) styledEl.style.borderLeftColor = s.borderLeftColor;
          if (s.outlineColor) styledEl.style.outlineColor = s.outlineColor;
          styledEl.style.textDecorationColor = s.textDecorationColor || s.color || '#0f172a';
          styledEl.style.setProperty(
            '-webkit-text-stroke-color',
            s.webkitTextStrokeColor || s.color || '#0f172a'
          );
          if (el instanceof SVGElement) {
            if (s.fill && s.fill !== 'none') styledEl.style.fill = s.fill;
            if (s.stroke && s.stroke !== 'none') styledEl.style.stroke = s.stroke;
          }
          styledEl.style.boxShadow = 'none';
        }
        for (let c = 0; c < el.children.length; c++) {
          applyBaked(el.children[c]);
        }
      };
      applyBaked(clonedPage);

      let captureWidth = targetWidth;
      const pdfGrid = clonedPage.querySelector<HTMLElement>('.bracket-rounds-grid');
      if (pdfGrid) {
        pdfGrid.style.transform = 'none';
        const gridWrapper = pdfGrid.parentElement as HTMLElement | null;
        if (gridWrapper) {
          gridWrapper.style.width = 'auto';
          gridWrapper.style.height = 'auto';
        }
        const naturalTreeWidth = Math.ceil(pdfGrid.scrollWidth + 48);
        captureWidth = Math.max(targetWidth, naturalTreeWidth);
        wrap.style.width = `${captureWidth}px`;
        iframe.style.width = `${captureWidth + 40}px`;
      }

      // Ensure each bracket page spans full A4 landscape proportions so the footer sits cleanly at the bottom of the A4 page
      const targetA4LandscapeHeight = Math.round(captureWidth * (maxH / maxW));
      clonedPage.style.display = 'flex';
      clonedPage.style.flexDirection = 'column';
      clonedPage.style.justifyContent = 'space-between';
      clonedPage.style.minHeight = `${targetA4LandscapeHeight}px`;

      const pdfFooter = clonedPage.querySelector<HTMLElement>('.bracket-page-footer');
      if (pdfFooter) {
        pdfFooter.style.fontSize = `${Math.max(11, Math.round(captureWidth / 95))}px`;
        pdfFooter.style.padding = '10px 12px 6px';
      }

      await new Promise((resolve) => setTimeout(resolve, 60));

      const runCapture = (skipImages: boolean) =>
        html2canvas(clonedPage, {
          scale: 2,
          useCORS: true,
          allowTaint: !skipImages,
          backgroundColor: '#ffffff',
          width: captureWidth,
          windowWidth: captureWidth + 40,
          ignoreElements: skipImages ? (el) => el.tagName === 'IMG' : undefined,
        });

      try {
        canvas = await runCapture(false);
        imgData = canvas.toDataURL('image/jpeg', 0.94);
      } catch {
        canvas = await runCapture(true);
        imgData = canvas.toDataURL('image/jpeg', 0.94);
      }
    } finally {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }

    if (i > 0) pdf.addPage('a4', 'landscape');
    const ratio = Math.min(maxW / canvas.width, maxH / canvas.height);
    const drawW = canvas.width * ratio;
    const drawH = canvas.height * ratio;
    const offsetX = (pageWidth - drawW) / 2;
    const offsetY = (pageHeight - drawH) / 2;
    pdf.addImage(imgData, 'JPEG', offsetX, offsetY, drawW, drawH);
  }

  pdf.save('So_Do_Thi_Dau.pdf');
}

export function exportBracketContainerWord(container: HTMLElement): void {
  const blob = new Blob(['\ufeff', container.innerHTML], { type: 'application/msword' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'So_Do_Thi_Dau.doc';
  a.click();
}

export async function exportActionSummaryPdf(params: {
  tournamentTitle: string;
  contentTitle: string;
  matName: string;
  akaName: string;
  aoName: string;
  stats: MatchStats;
  history: ActionHistoryItem[];
}): Promise<void> {
  const { tournamentTitle, contentTitle, matName, akaName, aoName, stats, history } = params;
  const akaIpponRem = stats.aka.ipponPlus - stats.aka.ipponMinus;
  const akaWazaRem = stats.aka.wazaariPlus - stats.aka.wazaariMinus;
  const akaYukoRem = stats.aka.yukoPlus - stats.aka.yukoMinus;
  const aoIpponRem = stats.ao.ipponPlus - stats.ao.ipponMinus;
  const aoWazaRem = stats.ao.wazaariPlus - stats.ao.wazaariMinus;
  const aoYukoRem = stats.ao.yukoPlus - stats.ao.yukoMinus;

  const historyRows = history
    .slice(0, 15)
    .map(
      (h) => `<tr><td style="border:1px solid #cbd5e1;padding:4px;">${escapeHtml(h.time)}</td><td style="border:1px solid #cbd5e1;padding:4px;text-align:left;">${escapeHtml(h.text)}</td></tr>`
    )
    .join('');

  const htmlContent = `
    <div style="text-align: center; margin-bottom: 20px;">
      <h2 style="font-size: 16px; font-weight: bold; color: #334155; text-transform: uppercase;">${escapeHtml(tournamentTitle)}</h2>
      <h1 style="font-size: 20px; font-weight: 900; color: #b91c1c; margin-top: 5px; text-transform: uppercase;">THỐNG KÊ SỐ LẦN BẤM ĐIỂM &amp; LỖI TRẬN ĐẤU</h1>
      <div style="font-size: 14px; font-weight: bold; color: #475569; margin-top: 8px;">Nội dung: ${escapeHtml(contentTitle)} | ${escapeHtml(matName)}</div>
    </div>
    <table style="width: 100%; border-collapse: collapse; font-size: 13px; text-align: center; border: 2px solid #1e293b;">
      <thead>
        <tr style="background-color: #f1f5f9;">
          <th rowspan="2" style="border: 1px solid #1e293b; padding: 10px; width: 120px; font-weight: bold;">Kỹ thuật</th>
          <th colspan="3" style="border: 1px solid #1e293b; padding: 8px; color: #dc2626; font-weight: bold; background-color: #fee2e2;">AKA: ${escapeHtml(akaName)}</th>
          <th colspan="3" style="border: 1px solid #1e293b; padding: 8px; color: #2563eb; font-weight: bold; background-color: #dbeafe;">AO: ${escapeHtml(aoName)}</th>
        </tr>
        <tr style="background-color: #f8fafc; font-size: 11px;">
          <th style="border: 1px solid #1e293b; padding: 6px;">Cộng</th><th style="border: 1px solid #1e293b; padding: 6px;">Trừ</th><th style="border: 1px solid #1e293b; padding: 6px; font-weight: bold;">Còn lại</th>
          <th style="border: 1px solid #1e293b; padding: 6px; font-weight: bold;">Còn lại</th><th style="border: 1px solid #1e293b; padding: 6px;">Cộng</th><th style="border: 1px solid #1e293b; padding: 6px;">Trừ</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="border: 1px solid #1e293b; padding: 8px; font-weight: bold; text-align: left;">Ippon (+3)</td>
          <td style="border: 1px solid #1e293b; padding: 8px;">${stats.aka.ipponPlus}</td><td style="border: 1px solid #1e293b; padding: 8px;">${stats.aka.ipponMinus}</td>
          <td style="border: 1px solid #1e293b; padding: 8px; font-weight: bold; background-color: #f8fafc;">${akaIpponRem}</td>
          <td style="border: 1px solid #1e293b; padding: 8px; font-weight: bold; background-color: #f8fafc;">${aoIpponRem}</td>
          <td style="border: 1px solid #1e293b; padding: 8px;">${stats.ao.ipponPlus}</td><td style="border: 1px solid #1e293b; padding: 8px;">${stats.ao.ipponMinus}</td>
        </tr>
        <tr>
          <td style="border: 1px solid #1e293b; padding: 8px; font-weight: bold; text-align: left;">Waza-ari (+2)</td>
          <td style="border: 1px solid #1e293b; padding: 8px;">${stats.aka.wazaariPlus}</td><td style="border: 1px solid #1e293b; padding: 8px;">${stats.aka.wazaariMinus}</td>
          <td style="border: 1px solid #1e293b; padding: 8px; font-weight: bold; background-color: #f8fafc;">${akaWazaRem}</td>
          <td style="border: 1px solid #1e293b; padding: 8px; font-weight: bold; background-color: #f8fafc;">${aoWazaRem}</td>
          <td style="border: 1px solid #1e293b; padding: 8px;">${stats.ao.wazaariPlus}</td><td style="border: 1px solid #1e293b; padding: 8px;">${stats.ao.wazaariMinus}</td>
        </tr>
        <tr>
          <td style="border: 1px solid #1e293b; padding: 8px; font-weight: bold; text-align: left;">Yuko (+1)</td>
          <td style="border: 1px solid #1e293b; padding: 8px;">${stats.aka.yukoPlus}</td><td style="border: 1px solid #1e293b; padding: 8px;">${stats.aka.yukoMinus}</td>
          <td style="border: 1px solid #1e293b; padding: 8px; font-weight: bold; background-color: #f8fafc;">${akaYukoRem}</td>
          <td style="border: 1px solid #1e293b; padding: 8px; font-weight: bold; background-color: #f8fafc;">${aoYukoRem}</td>
          <td style="border: 1px solid #1e293b; padding: 8px;">${stats.ao.yukoPlus}</td><td style="border: 1px solid #1e293b; padding: 8px;">${stats.ao.yukoMinus}</td>
        </tr>
      </tbody>
    </table>
    ${
      historyRows
        ? `<div style="margin-top: 16px;"><h3 style="font-size:12px;font-weight:bold;margin-bottom:6px;">Diễn biến gần nhất:</h3><table style="width:100%;border-collapse:collapse;font-size:11px;">${historyRows}</table></div>`
        : ''
    }
  `;

  const safeAka = sanitizeFilenamePart(akaName, 'AKA');
  const safeAo = sanitizeFilenamePart(aoName, 'AO');
  await renderHtmlToPdf(
    htmlContent,
    `ThongKeSoLanBamDiem_${safeAka}_vs_${safeAo}.pdf`,
    'l',
    850
  );
}
