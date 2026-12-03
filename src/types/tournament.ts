export type UserRole = 'btc' | 'secretary';

export type ShareMode = 'full' | 'secretary_only';

export type TabKey =
  | '1'
  | 'mat'
  | '2'
  | 'contents-list'
  | '3'
  | 'bracket-detail'
  | 'scoreboard'
  | '5'
  | '6';

export type MatName = 'Thảm 1' | 'Thảm 2' | 'Thảm 3';

export type PenaltyType = 'C1' | 'C2' | 'C3' | 'HC' | 'HS';

export type Faction = 'aka' | 'ao';

export type ContentGender = 'Nam' | 'Nữ';

export interface ContentItem {
  id: number | string;
  name: string;
  category: string;
  gender?: ContentGender;
  mat: string;
  minBirthYear?: number | null;
  ageLimit?: number | null;
  minutesPerMatch?: number;
}

export interface ScheduleConfig {
  defaultMinutesPerMatch: number;
  numDays: number;
  morningStart: string;
  refereeBreakStart: string;
  refereeBreakMinutes: number;
  lunchStart: string;
  afternoonStart: string;
  dayEnd: string;
}

export interface Participant {
  id: number | string;
  name?: string;
  unit?: string;
  club?: string;
  isSeed?: boolean;
  seedRank?: number;
  isBye?: boolean;
}

export interface Athlete extends Participant {
  name: string;
  dob: string;
  gender: string;
  weight: string;
  content: string;
  club: string;
  isSeed: boolean;
  seedRank?: number;
}

export interface Team extends Participant {
  unit: string;
  content: string;
  mainMembers: string[];
  subMembers: string[];
  isSeed: boolean;
  seedRank?: number;
}

export interface BracketMatch {
  id: string;
  roundName: string;
  matchNum: number;
  aka: Participant;
  ao: Participant;
  scoreAka: number;
  scoreAo: number;
  teamScoreAka: number;
  teamScoreAo: number;
  senshuAka: boolean;
  senshuAo: boolean;
  penaltiesAka: PenaltyType[];
  penaltiesAo: PenaltyType[];
  winner: Participant | null;
  isBye: boolean;
  mat?: string;
  kataAkaName?: string;
  kataAoName?: string;
  activeMemberAka?: string;
  activeMemberAo?: string;
}

export interface BracketData {
  content: string;
  mat: string;
  rounds: BracketMatch[][];
}

export interface MedalResult {
  contentName: string;
  gold: Participant | null;
  silver: Participant | null;
  bronzes?: Participant[];
  completedDate?: string;
  completedAt?: string;
}

export interface AppData {
  tournamentTitle: string;
  logoUrl: string;
  contents: ContentItem[];
  athletes: Athlete[];
  teams: Team[];
  matches: BracketData[];
  results: MedalResult[];
  scheduleConfig?: ScheduleConfig;
  shareMode?: ShareMode;
  updatedAt?: string;
  version?: number;
}

export interface ActionHistoryItem {
  time: string;
  faction: Faction;
  text: string;
}

export interface MatchFactionStats {
  ipponPlus: number;
  ipponMinus: number;
  wazaariPlus: number;
  wazaariMinus: number;
  yukoPlus: number;
  yukoMinus: number;
}

export interface MatchStats {
  aka: MatchFactionStats;
  ao: MatchFactionStats;
}

export interface BackupSummary {
  tournamentTitle: string;
  contentsCount: number;
  athletesCount: number;
  teamsCount: number;
  matchesCount: number;
  resultsCount: number;
}

export interface BackupSnapshot {
  id: string;
  createdAt: string;
  reason: string;
  hash: string;
  summary: BackupSummary;
  data?: AppData;
  source?: 'local' | 'server';
}

export interface AudienceLiveState {
  tournamentTitle: string;
  contentName: string;
  logoSrc: string;
  matName: string;
  match: BracketMatch | null;
  timerText: string;
  isTeamMatch: boolean;
  mode: 'kumite' | 'kata';
  isTimerRunning?: boolean;
  timerRemainingMs?: number;
}

export const KATA_LIST = [
  { id: 1, name: 'Anan' },
  { id: 2, name: 'Anan Dai' },
  { id: 3, name: 'Ananko' },
  { id: 5, name: 'Bassai Dai' },
  { id: 12, name: 'Enpi' },
  { id: 25, name: 'Heian Shodan' },
  { id: 26, name: 'Heian Nidan' },
  { id: 36, name: 'Jion' },
  { id: 40, name: 'Kanku Dai' },
  { id: 76, name: 'Saifa' },
  { id: 82, name: 'Seienchin' },
  { id: 92, name: 'Suparinpei' },
];
