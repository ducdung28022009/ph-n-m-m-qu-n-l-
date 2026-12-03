import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Building2,
  FileDown,
  FileSpreadsheet,
  FileText,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Athlete, ContentItem, Team } from '../types/tournament';
import {
  checkAthleteAgeEligibility,
  checkAthleteGenderEligibility,
  computeGenderStats,
  findAgeViolationsForAthletes,
  findGenderViolationsForAthletes,
  formatContentBirthYearLabel,
  resolveContentGender,
  resolveContentMinBirthYear,
} from '../utils/tournamentLogic';
import {
  downloadAthleteTemplateExcel,
  downloadTeamTemplateExcel,
  exportAllClubsMultiSheetExcel,
  exportAthletesToExcel,
  exportClubAthletesPdf,
  exportClubAthletesToExcel,
  exportTeamsToExcel,
} from '../utils/exportHelpers';
import { VietnamFlagIcon } from './VietnamFlagIcon';

interface AthletesTeamsTabProps {
  tournamentTitle?: string;
  contents: ContentItem[];
  athletes: Athlete[];
  teams: Team[];
  onAddAthlete: (ath: Omit<Athlete, 'id'>) => void;
  onDeleteAthlete: (id: number | string) => void;
  onUpdateAthleteSeed: (id: number | string, isSeed: boolean, seedRank?: number) => void;
  onAddTeam: (team: Omit<Team, 'id'>) => void;
  onDeleteTeam: (id: number | string) => void;
  onUpdateTeamSeed: (id: number | string, isSeed: boolean, seedRank?: number) => void;
  onImportAthletesExcel: (file: File) => void;
  onImportTeamsExcel: (file: File) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const SEED_OPTIONS = [
  { value: '0', label: 'Không ưu tiên' },
  { value: '1', label: 'Hạt giống #1 (Nhánh trên - Pool A)' },
  { value: '2', label: 'Hạt giống #2 (Nhánh dưới - Pool B)' },
  { value: '3', label: 'Hạt giống #3 (Nhánh dưới - Pool B)' },
  { value: '4', label: 'Hạt giống #4 (Nhánh trên - Pool A)' },
  { value: '5', label: 'Hạt giống #5' },
  { value: '6', label: 'Hạt giống #6' },
  { value: '7', label: 'Hạt giống #7' },
  { value: '8', label: 'Hạt giống #8' },
];

export const AthletesTeamsTab: React.FC<AthletesTeamsTabProps> = ({
  tournamentTitle = 'GIẢI KARATE',
  contents,
  athletes,
  teams,
  onAddAthlete,
  onDeleteAthlete,
  onUpdateAthleteSeed,
  onAddTeam,
  onDeleteTeam,
  onUpdateTeamSeed,
  onImportAthletesExcel,
  onImportTeamsExcel,
  onNotify,
}) => {
  const individualContents = useMemo(
    () => contents.filter((c) => !c.category.toLowerCase().includes('đồng đội')),
    [contents]
  );
  const teamContents = useMemo(
    () => contents.filter((c) => c.category.toLowerCase().includes('đồng đội')),
    [contents]
  );

  const [athName, setAthName] = useState('');
  const [athDob, setAthDob] = useState('');
  const [athGender, setAthGender] = useState('Nam');
  const [athWeight, setAthWeight] = useState('');
  const [athContent, setAthContent] = useState('');
  const [athClub, setAthClub] = useState('');
  const [athSeedChoice, setAthSeedChoice] = useState('0');

  const [teamUnit, setTeamUnit] = useState('');
  const [teamContent, setTeamContent] = useState('');
  const [teamMain, setTeamMain] = useState('');
  const [teamSub, setTeamSub] = useState('');
  const [teamSeedChoice, setTeamSeedChoice] = useState('0');

  const [searchAth, setSearchAth] = useState('');
  const [searchTeam, setSearchTeam] = useState('');
  const [clubFilter, setClubFilter] = useState('ALL');
  const [showClubExportModal, setShowClubExportModal] = useState(false);

  const clubStats = useMemo(() => computeGenderStats(athletes), [athletes]);
  const clubOptions = useMemo(() => {
    const set = new Set<string>(clubStats.map((r) => r.club));
    teams.forEach((t) => {
      const u = (t.unit || '').trim();
      if (u && !Array.from(set).some((c) => u.toLowerCase().startsWith(c.toLowerCase()))) {
        set.add(u);
      }
    });
    return Array.from(set).sort();
  }, [clubStats, teams]);

  const filteredAthletes = useMemo(() => {
    const q = searchAth.trim().toLowerCase();
    return athletes.filter((a) => {
      const matchClub =
        clubFilter === 'ALL' || (a.club || 'Tự do').trim() === clubFilter;
      if (!matchClub) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.club.toLowerCase().includes(q) ||
        a.content.toLowerCase().includes(q)
      );
    });
  }, [athletes, searchAth, clubFilter]);

  const filteredTeams = useMemo(() => {
    const q = searchTeam.trim().toLowerCase();
    return teams.filter((t) => {
      const matchClub =
        clubFilter === 'ALL' ||
        (t.unit || '').trim().toLowerCase().startsWith(clubFilter.trim().toLowerCase());
      if (!matchClub) return false;
      if (!q) return true;
      return (
        t.unit.toLowerCase().includes(q) ||
        t.content.toLowerCase().includes(q) ||
        t.mainMembers.join(',').toLowerCase().includes(q)
      );
    });
  }, [teams, searchTeam, clubFilter]);

  const selectedIndContentName = athContent || individualContents[0]?.name || '';
  const selectedIndContentObj = useMemo(
    () => individualContents.find((c) => c.name === selectedIndContentName) || null,
    [individualContents, selectedIndContentName]
  );

  const selectedIndBirthLimit = useMemo(
    () => resolveContentMinBirthYear(selectedIndContentObj),
    [selectedIndContentObj]
  );

  const selectedIndGender = useMemo(
    () => resolveContentGender(selectedIndContentObj),
    [selectedIndContentObj]
  );

  const liveAgeCheck = useMemo(() => {
    if (!selectedIndBirthLimit) {
      return { valid: true, age: null, birthYear: null };
    }
    if (!athDob.trim()) {
      return { valid: true, age: null, birthYear: null };
    }
    return checkAthleteAgeEligibility(athDob, selectedIndBirthLimit);
  }, [athDob, selectedIndBirthLimit]);

  const liveGenderCheck = useMemo(
    () => checkAthleteGenderEligibility(athGender, selectedIndGender),
    [athGender, selectedIndGender]
  );

  const ageViolations = useMemo(
    () => findAgeViolationsForAthletes(contents, athletes),
    [contents, athletes]
  );

  const genderViolations = useMemo(
    () => findGenderViolationsForAthletes(contents, athletes),
    [contents, athletes]
  );

  const ageViolationMap = useMemo(() => {
    const map = new Map<string, string>();
    ageViolations.forEach((v) => map.set(String(v.athlete.id), v.reason));
    return map;
  }, [ageViolations]);

  const genderViolationMap = useMemo(() => {
    const map = new Map<string, string>();
    genderViolations.forEach((v) => map.set(String(v.athlete.id), v.reason));
    return map;
  }, [genderViolations]);

  const handleSaveAthlete = (e: React.FormEvent) => {
    e.preventDefault();
    if (!athName.trim() || !athClub.trim()) {
      onNotify('Nhập đủ tên VĐV và CLB/Đơn vị!', 'error');
      return;
    }
    const chosenContent = athContent || individualContents[0]?.name || '';
    if (!chosenContent) {
      onNotify('Vui lòng thêm và chọn Nội dung thi đấu cá nhân!', 'error');
      return;
    }
    const contentObj = individualContents.find((c) => c.name === chosenContent);
    const contentGender = resolveContentGender(contentObj);
    const genderCheck = checkAthleteGenderEligibility(athGender, contentGender);
    if (!genderCheck.valid) {
      onNotify(
        genderCheck.reason || 'Giới tính VĐV không khớp với nội dung thi đấu này!',
        'error'
      );
      return;
    }
    const minBirthYear = resolveContentMinBirthYear(contentObj);
    const eligibility = checkAthleteAgeEligibility(athDob, minBirthYear);
    if (!eligibility.valid) {
      onNotify(
        eligibility.reason || 'VĐV vượt quá lứa tuổi quy định của nội dung này!',
        'error'
      );
      return;
    }
    const rankNum = parseInt(athSeedChoice, 10) || 0;
    onAddAthlete({
      name: athName.trim(),
      dob: athDob.trim(),
      gender: athGender,
      weight: athWeight.trim() || '0',
      content: chosenContent,
      club: athClub.trim(),
      isSeed: rankNum > 0,
      seedRank: rankNum > 0 ? rankNum : undefined,
    });
    setAthName('');
    setAthDob('');
    setAthWeight('');
    setAthSeedChoice('0');
  };

  const handleSaveTeam = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenContent = teamContent || teamContents[0]?.name || '';
    if (!teamUnit.trim() || !chosenContent) {
      onNotify('Vui lòng nhập tên Đội/Đoàn và chọn nội dung đồng đội!', 'error');
      return;
    }
    const mainMembers = teamMain
      .split(/,|\n/)
      .map((m) => m.trim())
      .filter(Boolean);
    const subMembers = teamSub
      .split(/,|\n/)
      .map((m) => m.trim())
      .filter(Boolean);
    if (mainMembers.length === 0) {
      onNotify('Vui lòng nhập danh sách VĐV chính thức!', 'error');
      return;
    }
    const rankNum = parseInt(teamSeedChoice, 10) || 0;
    onAddTeam({
      unit: teamUnit.trim(),
      content: chosenContent,
      mainMembers,
      subMembers,
      isSeed: rankNum > 0,
      seedRank: rankNum > 0 ? rankNum : undefined,
    });
    setTeamUnit('');
    setTeamMain('');
    setTeamSub('');
    setTeamSeedChoice('0');
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* INDIVIDUAL FORM */}
        <form
          onSubmit={handleSaveAthlete}
          className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 space-y-4"
        >
          <div className="flex justify-between items-center flex-wrap gap-2">
            <h2 className="text-lg font-bold text-slate-800 flex items-center">
              <UserPlus className="w-5 h-5 text-red-600 mr-2" />
              <span>Đăng Ký Cá Nhân</span>
            </h2>
            <div className="flex space-x-2">
              <button
                type="button"
                onClick={downloadAthleteTemplateExcel}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-bold shadow border border-slate-300 cursor-pointer inline-flex items-center gap-1"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Tải Mẫu VĐV</span>
              </button>
              <label className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1">
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Import Excel</span>
                <input
                  type="file"
                  accept=".xlsx, .xls"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportAthletesExcel(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ath-name-input" className="block font-medium text-slate-600 mb-1">
                  Họ và Tên VĐV
                </label>
                <input
                  id="ath-name-input"
                  type="text"
                  value={athName}
                  onChange={(e) => setAthName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className="w-full border rounded-lg px-3 py-2 outline-none bg-white text-slate-900 font-bold"
                />
              </div>
              <div>
                <label htmlFor="ath-dob-input" className="block font-medium text-slate-600 mb-1">
                  Năm Sinh
                </label>
                <input
                  id="ath-dob-input"
                  type="text"
                  value={athDob}
                  onChange={(e) => setAthDob(e.target.value)}
                  placeholder="2005"
                  className="w-full border rounded-lg px-3 py-2 outline-none bg-white text-slate-900 font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ath-gender-select" className="block font-medium text-slate-600 mb-1">
                  Giới tính
                </label>
                <select
                  id="ath-gender-select"
                  value={athGender}
                  onChange={(e) => setAthGender(e.target.value)}
                  className="w-full border rounded-lg px-3 py-2 outline-none bg-white text-slate-900 font-bold"
                >
                  <option value="Nam">Nam</option>
                  <option value="Nữ">Nữ</option>
                </select>
              </div>
              <div>
                <label htmlFor="ath-weight-input" className="block font-medium text-slate-600 mb-1">
                  Cân nặng (kg)
                </label>
                <input
                  id="ath-weight-input"
                  type="number"
                  value={athWeight}
                  onChange={(e) => setAthWeight(e.target.value)}
                  placeholder="60"
                  className="w-full border rounded-lg px-3 py-2 outline-none bg-white text-slate-900 font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ath-content-select" className="block font-medium text-slate-600 mb-1">
                  Nội Dung Cá Nhân
                </label>
                <select
                  id="ath-content-select"
                  value={athContent || individualContents[0]?.name || ''}
                  onChange={(e) => setAthContent(e.target.value)}
                  className="w-full border rounded-lg px-3 py-2 outline-none bg-white text-slate-900 font-bold"
                >
                  {individualContents.length === 0 ? (
                    <option value="">-- Chưa có nội dung cá nhân --</option>
                  ) : (
                    individualContents.map((c) => {
                      const yr = resolveContentMinBirthYear(c);
                      const g = resolveContentGender(c);
                      return (
                        <option key={String(c.id)} value={c.name}>
                          {c.name}
                          {g ? ` [${g}]` : ''}
                          {yr ? ` (Từ ${yr})` : ''}
                        </option>
                      );
                    })
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="ath-club-input" className="block font-medium text-slate-600 mb-1">
                  Đơn Vị (CLB)
                </label>
                <input
                  id="ath-club-input"
                  type="text"
                  value={athClub}
                  onChange={(e) => setAthClub(e.target.value)}
                  placeholder="ĐOÀN LÂM ĐỒNG"
                  className="w-full border rounded-lg px-3 py-2 outline-none bg-white text-slate-900 font-bold"
                />
              </div>
            </div>

            {selectedIndContentObj && (
              <div className="text-xs font-semibold px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 flex flex-wrap items-center gap-x-3 gap-y-1">
                {selectedIndGender && (
                  <span>
                    Giới tính:{' '}
                    <strong
                      className={
                        selectedIndGender === 'Nam' ? 'text-blue-700' : 'text-pink-700'
                      }
                    >
                      {selectedIndGender}
                    </strong>
                  </span>
                )}
                {selectedIndBirthLimit ? (
                  <span>
                    Quy định lứa tuổi:{' '}
                    <strong className="text-amber-800">
                      {formatContentBirthYearLabel(selectedIndContentObj)}
                    </strong>
                  </span>
                ) : (
                  <span className="text-emerald-700">
                    Lứa tuổi: Không giới hạn (mọi lứa tuổi đều được đăng ký)
                  </span>
                )}
              </div>
            )}

            {!liveGenderCheck.valid && (
              <div
                data-testid="gender-limit-error"
                role="alert"
                className="bg-red-50 border-2 border-red-400 text-red-700 px-3 py-2 rounded-lg text-xs font-bold flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{liveGenderCheck.reason}</span>
              </div>
            )}

            {!liveAgeCheck.valid && (
              <div
                data-testid="age-limit-error"
                role="alert"
                className="bg-red-50 border-2 border-red-400 text-red-700 px-3 py-2 rounded-lg text-xs font-bold flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{liveAgeCheck.reason}</span>
              </div>
            )}

            <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-2.5">
              <label
                htmlFor="ath-seed-rank-select"
                className="flex items-center gap-1.5 text-xs font-bold text-red-600 mb-1"
              >
                <Award className="w-3.5 h-3.5 text-amber-600" />
                <span>Ưu Tiên Hạt Giống (Seed - Chuẩn WKF)</span>
              </label>
              <select
                id="ath-seed-rank-select"
                value={athSeedChoice}
                onChange={(e) => setAthSeedChoice(e.target.value)}
                className="w-full border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs font-bold bg-white text-slate-900 outline-none"
              >
                {SEED_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="w-full bg-red-600 text-white font-medium py-2 rounded-lg hover:bg-red-700 shadow cursor-pointer"
            >
              Lưu Vận Động Viên
            </button>
          </div>
        </form>

        {/* TEAM FORM */}
        <form
          onSubmit={handleSaveTeam}
          className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 space-y-4"
        >
          <div className="flex justify-between items-center flex-wrap gap-2">
            <h2 className="text-lg font-bold text-slate-800 flex items-center">
              <Users className="w-5 h-5 text-blue-600 mr-2" />
              <span>Đăng Ký Đồng Đội (WKF)</span>
            </h2>
            <div className="flex space-x-2">
              <button
                type="button"
                onClick={downloadTeamTemplateExcel}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-bold shadow border border-slate-300 cursor-pointer inline-flex items-center gap-1"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Tải Mẫu Đội</span>
              </button>
              <label className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1">
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Import Excel</span>
                <input
                  type="file"
                  accept=".xlsx, .xls"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportTeamsExcel(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="team-unit-input" className="block font-medium text-slate-600 mb-1">
                  Tên Đội / Đoàn
                </label>
                <input
                  id="team-unit-input"
                  type="text"
                  value={teamUnit}
                  onChange={(e) => setTeamUnit(e.target.value)}
                  placeholder="ĐOÀN LÂM ĐỒNG 1"
                  className="w-full border rounded-lg px-3 py-2 outline-none bg-white text-slate-900 font-bold"
                />
              </div>
              <div>
                <label htmlFor="team-content-select" className="block font-medium text-slate-600 mb-1">
                  Nội Dung Đồng Đội
                </label>
                <select
                  id="team-content-select"
                  value={teamContent || teamContents[0]?.name || ''}
                  onChange={(e) => setTeamContent(e.target.value)}
                  className="w-full border rounded-lg px-3 py-2 outline-none font-bold text-blue-600 bg-white"
                >
                  {teamContents.length === 0 ? (
                    <option value="">-- Chưa có nội dung đồng đội --</option>
                  ) : (
                    teamContents.map((c) => (
                      <option key={String(c.id)} value={c.name}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="team-main-input" className="block font-medium text-slate-600 mb-1">
                VĐV Thi Đấu Chính Thức (Phân cách bằng dấu phẩy)
              </label>
              <textarea
                id="team-main-input"
                rows={2}
                value={teamMain}
                onChange={(e) => setTeamMain(e.target.value)}
                placeholder="Nguyễn Văn A, Trần Văn B, Lê Văn C"
                className="w-full border rounded-lg px-3 py-2 outline-none text-xs bg-white text-slate-900 font-bold"
              />
            </div>

            <div>
              <label htmlFor="team-sub-input" className="block font-medium text-slate-600 mb-1">
                VĐV Dự Bị (Tùy chọn: Nam tối đa 2, Nữ tối đa 1)
              </label>
              <input
                id="team-sub-input"
                type="text"
                value={teamSub}
                onChange={(e) => setTeamSub(e.target.value)}
                placeholder="Phạm Văn D, Hoàng Văn E"
                className="w-full border rounded-lg px-3 py-2 outline-none text-xs bg-white text-slate-900 font-bold"
              />
            </div>

            <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-2.5">
              <label
                htmlFor="team-seed-rank-select"
                className="flex items-center gap-1.5 text-xs font-bold text-blue-600 mb-1"
              >
                <Award className="w-3.5 h-3.5 text-amber-600" />
                <span>Đội Hạt Giống (Seed - Chuẩn WKF)</span>
              </label>
              <select
                id="team-seed-rank-select"
                value={teamSeedChoice}
                onChange={(e) => setTeamSeedChoice(e.target.value)}
                className="w-full border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs font-bold bg-white text-slate-900 outline-none"
              >
                {SEED_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="w-full bg-blue-600 text-white font-medium py-2 rounded-lg hover:bg-blue-700 shadow cursor-pointer"
            >
              Lưu Đội Đồng Đội
            </button>
          </div>
        </form>
      </div>

      {/* LISTS */}
      <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-red-600" />
            <span>Lọc &amp; Xuất VĐV Theo Đoàn:</span>
          </span>
          <select
            aria-label="Lọc theo đoàn"
            value={clubFilter}
            onChange={(e) => setClubFilter(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-800 bg-white outline-none"
          >
            <option value="ALL">Tất cả các đoàn ({clubOptions.length})</option>
            {clubOptions.map((club) => (
              <option key={club} value={club}>
                {club}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {clubFilter !== 'ALL' && (
            <>
              <button
                type="button"
                onClick={() => {
                  exportClubAthletesToExcel(clubFilter, athletes, teams);
                  onNotify(`Đã xuất Excel VĐV đoàn ${clubFilter}!`, 'success');
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Xuất Excel Đoàn Này</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await exportClubAthletesPdf(tournamentTitle, clubFilter, athletes, teams);
                    onNotify(`Đã xuất PDF VĐV đoàn ${clubFilter}!`, 'success');
                  } catch {
                    onNotify(`Lỗi xuất PDF VĐV đoàn ${clubFilter}!`, 'error');
                  }
                }}
                className="bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Xuất PDF Đoàn Này</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              if (clubOptions.length === 0) {
                onNotify('Chưa có đoàn/CLB nào để xuất!', 'error');
                return;
              }
              setShowClubExportModal(true);
            }}
            className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Xuất VĐV Từng Đoàn</span>
          </button>
        </div>
      </div>

      {/* AGE / GENDER VIOLATION WARNING BANNER */}
      {(ageViolations.length > 0 || genderViolations.length > 0) && (
        <div
          data-testid="athlete-age-violation-banner"
          className="bg-red-50 border-2 border-red-400 rounded-xl p-4 space-y-2"
        >
          <div className="flex items-center gap-2 text-red-800 font-black text-sm">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            <span>
              Cảnh Báo Quy Định Nội Dung: Có {ageViolations.length + genderViolations.length} trường hợp VĐV sai lứa tuổi hoặc giới tính!
            </span>
          </div>
          <ul className="text-xs text-red-700 space-y-1 list-disc pl-6 font-semibold">
            {genderViolations.slice(0, 6).map((v) => (
              <li key={`g_${String(v.athlete.id)}`}>
                <strong>{v.athlete.name}</strong> ({v.athlete.club}) — {v.content.name}: {v.reason}
              </li>
            ))}
            {ageViolations.slice(0, 6).map((v) => (
              <li key={`a_${String(v.athlete.id)}`}>
                <strong>{v.athlete.name}</strong> ({v.athlete.club}) — {v.content.name}: {v.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
          <div className="flex justify-between items-center mb-3 flex-wrap gap-2">
            <h2 className="text-md font-bold text-slate-800">
              Danh Sách Cá Nhân ({filteredAthletes.length}
              {clubFilter !== 'ALL' ? `/${athletes.length}` : ''})
            </h2>
            <div className="flex space-x-2">
              <button
                type="button"
                onClick={() => {
                  if (athletes.length === 0) return onNotify('Chưa có danh sách VĐV!', 'error');
                  if (clubFilter !== 'ALL') {
                    exportClubAthletesToExcel(clubFilter, athletes, teams);
                    onNotify(`Đã xuất Excel VĐV đoàn ${clubFilter}!`, 'success');
                  } else {
                    exportAthletesToExcel(athletes);
                  }
                }}
                className="bg-emerald-600 text-white px-2.5 py-1 rounded text-xs font-bold shadow cursor-pointer"
              >
                Xuất Excel
              </button>
              <input
                type="text"
                aria-label="Tìm VĐV cá nhân"
                value={searchAth}
                onChange={(e) => setSearchAth(e.target.value)}
                placeholder="Tìm VĐV..."
                className="text-xs border px-2 py-1 rounded w-32 outline-none bg-white text-slate-800"
              />
            </div>
          </div>
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="p-2">Họ Tên</th>
                  <th className="p-2">Ưu Tiên</th>
                  <th className="p-2">Nội Dung</th>
                  <th className="p-2">Đơn Vị</th>
                  <th className="p-2 text-center">Xóa</th>
                </tr>
              </thead>
              <tbody className="divide-y text-slate-700">
                {filteredAthletes.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-400 italic">
                      Chưa có VĐV phù hợp.
                    </td>
                  </tr>
                ) : (
                  filteredAthletes.map((a) => {
                    const currentSeedVal = a.seedRank || (a.isSeed ? 1 : 0);
                    const violationMsg =
                      genderViolationMap.get(String(a.id)) ||
                      ageViolationMap.get(String(a.id));
                    return (
                      <tr
                        key={String(a.id)}
                        className={`border-b ${violationMsg ? 'bg-red-50/80' : ''}`}
                      >
                        <td className="p-2 font-bold">
                          <div className="flex items-center gap-1.5">
                            <VietnamFlagIcon className="w-5 h-3.5" />
                            <span>{a.name}</span>
                          </div>
                          {a.dob && (
                            <div className="text-[10px] text-slate-400 font-normal">
                              {a.dob} • {a.gender}
                            </div>
                          )}
                          {violationMsg && (
                            <div className="text-[10px] text-red-600 font-bold mt-0.5">
                              {violationMsg}
                            </div>
                          )}
                        </td>
                        <td className="p-2">
                          <select
                            aria-label={`Chọn hạt giống cho ${a.name}`}
                            value={String(currentSeedVal)}
                            onChange={(e) => {
                              const nextRank = parseInt(e.target.value, 10) || 0;
                              onUpdateAthleteSeed(
                                a.id,
                                nextRank > 0,
                                nextRank > 0 ? nextRank : undefined
                              );
                            }}
                            className={`text-[11px] font-bold rounded px-1.5 py-0.5 border outline-none cursor-pointer ${
                              currentSeedVal > 0
                                ? 'bg-amber-50 border-amber-400 text-amber-800'
                                : 'bg-white border-slate-200 text-slate-500'
                            }`}
                          >
                            <option value="0">—</option>
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((r) => (
                              <option key={r} value={String(r)}>
                                #{r}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2">{a.content}</td>
                        <td className="p-2 text-red-600 font-semibold">{a.club}</td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            aria-label={`Xóa VĐV ${a.name}`}
                            onClick={() => onDeleteAthlete(a.id)}
                            className="text-red-600 hover:text-red-800 cursor-pointer p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
          <div className="flex justify-between items-center mb-3 flex-wrap gap-2">
            <h2 className="text-md font-bold text-slate-800">
              Danh Sách Đồng Đội ({filteredTeams.length}
              {clubFilter !== 'ALL' ? `/${teams.length}` : ''})
            </h2>
            <div className="flex space-x-2">
              <button
                type="button"
                onClick={() => {
                  if (teams.length === 0) return onNotify('Chưa có danh sách đội đồng đội!', 'error');
                  exportTeamsToExcel(clubFilter !== 'ALL' ? filteredTeams : teams);
                }}
                className="bg-emerald-600 text-white px-2.5 py-1 rounded text-xs font-bold shadow cursor-pointer"
              >
                Xuất Excel
              </button>
              <input
                type="text"
                aria-label="Tìm đội đồng đội"
                value={searchTeam}
                onChange={(e) => setSearchTeam(e.target.value)}
                placeholder="Tìm Đội..."
                className="text-xs border px-2 py-1 rounded w-32 outline-none bg-white text-slate-800"
              />
            </div>
          </div>
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="p-2">Tên Đội / Đoàn</th>
                  <th className="p-2">Ưu Tiên</th>
                  <th className="p-2">Nội Dung</th>
                  <th className="p-2">Chính Thức &amp; Dự Bị</th>
                  <th className="p-2 text-center">Xóa</th>
                </tr>
              </thead>
              <tbody className="divide-y text-slate-700">
                {filteredTeams.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-400 italic">
                      Chưa có đội phù hợp.
                    </td>
                  </tr>
                ) : (
                  filteredTeams.map((t) => {
                    const currentSeedVal = t.seedRank || (t.isSeed ? 1 : 0);
                    return (
                      <tr key={String(t.id)} className="border-b">
                        <td className="p-2 font-bold text-blue-700">{t.unit}</td>
                        <td className="p-2">
                          <select
                            aria-label={`Chọn hạt giống cho đội ${t.unit}`}
                            value={String(currentSeedVal)}
                            onChange={(e) => {
                              const nextRank = parseInt(e.target.value, 10) || 0;
                              onUpdateTeamSeed(
                                t.id,
                                nextRank > 0,
                                nextRank > 0 ? nextRank : undefined
                              );
                            }}
                            className={`text-[11px] font-bold rounded px-1.5 py-0.5 border outline-none cursor-pointer ${
                              currentSeedVal > 0
                                ? 'bg-amber-50 border-amber-400 text-amber-800'
                                : 'bg-white border-slate-200 text-slate-500'
                            }`}
                          >
                            <option value="0">—</option>
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((r) => (
                              <option key={r} value={String(r)}>
                                #{r}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2">{t.content}</td>
                        <td className="p-2 text-xs text-slate-600">
                          <strong>{t.mainMembers.join(', ')}</strong>
                          {t.subMembers.length > 0 && ` (Dự bị: ${t.subMembers.join(', ')})`}
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            aria-label={`Xóa đội ${t.unit}`}
                            onClick={() => onDeleteTeam(t.id)}
                            className="text-red-600 hover:text-red-800 cursor-pointer p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* PER-CLUB EXPORT MODAL */}
      {showClubExportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xuất danh sách vận động viên từng đoàn"
          data-testid="club-export-modal"
          className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full shadow-2xl space-y-4 border-t-4 border-blue-600">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-lg font-black text-slate-800">
                  Xuất Danh Sách VĐV Từng Đoàn ({clubOptions.length} đoàn)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tải riêng từng file Excel / PDF cho mỗi đoàn hoặc xuất gộp nhiều sheet Excel.
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng hộp thoại xuất từng đoàn"
                onClick={() => setShowClubExportModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  exportAllClubsMultiSheetExcel(athletes, teams);
                  onNotify('Đã xuất file Excel tất cả các đoàn (mỗi đoàn 1 sheet)!', 'success');
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Xuất Excel Tất Cả (Mỗi Đoàn 1 Sheet)</span>
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto border border-slate-200 rounded-xl divide-y">
              {clubOptions.map((club) => {
                const stat = clubStats.find((s) => s.club === club);
                const clubTeamsCount = teams.filter((t) =>
                  (t.unit || '').trim().toLowerCase().startsWith(club.trim().toLowerCase())
                ).length;
                return (
                  <div
                    key={club}
                    className="flex items-center justify-between gap-3 p-3 hover:bg-slate-50"
                  >
                    <div>
                      <div className="font-bold text-sm text-slate-900">{club}</div>
                      <div className="text-[11px] text-slate-500 font-semibold">
                        {stat ? `${stat.total} VĐV (${stat.male} Nam, ${stat.female} Nữ)` : '0 VĐV'}
                        {clubTeamsCount > 0 ? ` • ${clubTeamsCount} Đội` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          exportClubAthletesToExcel(club, athletes, teams);
                          onNotify(`Đã xuất Excel VĐV đoàn ${club}!`, 'success');
                        }}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Excel</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await exportClubAthletesPdf(tournamentTitle, club, athletes, teams);
                            onNotify(`Đã xuất PDF VĐV đoàn ${club}!`, 'success');
                          } catch {
                            onNotify(`Lỗi xuất PDF VĐV đoàn ${club}!`, 'error');
                          }
                        }}
                        className="bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer inline-flex items-center gap-1"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
