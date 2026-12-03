import type {
  AppData,
  Athlete,
  BackupSnapshot,
  BackupSummary,
  BracketData,
  BracketMatch,
  ContentGender,
  ContentItem,
  MedalResult,
  Participant,
  ScheduleConfig,
  ShareMode,
  TabKey,
  Team,
  UserRole,
} from '../types/tournament';

export const DEFAULT_SCHEDULE_CONFIG: ScheduleConfig = {
  defaultMinutesPerMatch: 5,
  numDays: 2,
  morningStart: '07:30',
  refereeBreakStart: '09:30',
  refereeBreakMinutes: 15,
  lunchStart: '11:30',
  afternoonStart: '13:30',
  dayEnd: '17:30',
};

export function normalizeScheduleConfig(raw?: Partial<ScheduleConfig> | null): ScheduleConfig {
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    const parsed = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed)));
  };
  const timeStr = (v: unknown, fallback: string) =>
    typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v.trim()) ? v.trim().padStart(5, '0') : fallback;

  return {
    defaultMinutesPerMatch: num(
      raw?.defaultMinutesPerMatch,
      DEFAULT_SCHEDULE_CONFIG.defaultMinutesPerMatch,
      1,
      60
    ),
    numDays: num(raw?.numDays, DEFAULT_SCHEDULE_CONFIG.numDays, 1, 30),
    morningStart: timeStr(raw?.morningStart, DEFAULT_SCHEDULE_CONFIG.morningStart),
    refereeBreakStart: timeStr(raw?.refereeBreakStart, DEFAULT_SCHEDULE_CONFIG.refereeBreakStart),
    refereeBreakMinutes: num(
      raw?.refereeBreakMinutes,
      DEFAULT_SCHEDULE_CONFIG.refereeBreakMinutes,
      0,
      120
    ),
    lunchStart: timeStr(raw?.lunchStart, DEFAULT_SCHEDULE_CONFIG.lunchStart),
    afternoonStart: timeStr(raw?.afternoonStart, DEFAULT_SCHEDULE_CONFIG.afternoonStart),
    dayEnd: timeStr(raw?.dayEnd, DEFAULT_SCHEDULE_CONFIG.dayEnd),
  };
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultAppData(title = 'GIẢI KARATE MỞ RỘNG'): AppData {
  return {
    tournamentTitle: title,
    logoUrl: '',
    contents: [],
    athletes: [],
    teams: [],
    matches: [],
    results: [],
    scheduleConfig: { ...DEFAULT_SCHEDULE_CONFIG },
    shareMode: 'full',
    updatedAt: new Date().toISOString(),
    version: 1,
  };
}

export function normalizeAppData(raw: unknown): AppData {
  const base = createDefaultAppData();
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const obj = raw as Partial<AppData>;
  return {
    tournamentTitle:
      typeof obj.tournamentTitle === 'string' && obj.tournamentTitle.trim()
        ? obj.tournamentTitle
        : base.tournamentTitle,
    logoUrl: typeof obj.logoUrl === 'string' ? obj.logoUrl : '',
    contents: Array.isArray(obj.contents) ? obj.contents : [],
    athletes: Array.isArray(obj.athletes) ? obj.athletes : [],
    teams: Array.isArray(obj.teams) ? obj.teams : [],
    matches: Array.isArray(obj.matches) ? obj.matches : [],
    results: Array.isArray(obj.results) ? obj.results : [],
    scheduleConfig: normalizeScheduleConfig(obj.scheduleConfig),
    shareMode: obj.shareMode === 'secretary_only' ? 'secretary_only' : 'full',
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : base.updatedAt,
    version: typeof obj.version === 'number' ? obj.version : 1,
  };
}

export function hasMeaningfulData(data: AppData): boolean {
  return (
    data.contents.length > 0 ||
    data.athletes.length > 0 ||
    data.teams.length > 0 ||
    data.matches.length > 0 ||
    data.results.length > 0 ||
    Boolean(data.logoUrl)
  );
}

export function getParticipantLabel(p?: Participant | null): string {
  if (!p) return '';
  return p.name || p.unit || p.club || '';
}

export function isSameParticipant(a?: Participant | null, b?: Participant | null): boolean {
  if (!a || !b) return false;
  if (a.id && b.id && String(a.id) === String(b.id)) return true;
  if (a.name && b.name && a.name === b.name && (a.club || '') === (b.club || '')) return true;
  if (a.unit && b.unit && a.unit === b.unit) return true;
  return false;
}

export function getInternationalBracketSeedOrder(drawSize: number): number[] {
  let order = [1, 2];
  while (order.length < drawSize) {
    const nextSize = order.length * 2;
    const next: number[] = [];
    for (let i = 0; i < order.length; i++) {
      const seed = order[i];
      const opponent = nextSize + 1 - seed;
      if (i % 2 === 0) {
        next.push(seed, opponent);
      } else {
        next.push(opponent, seed);
      }
    }
    order = next;
  }
  return order;
}

function getParticipantClubKey(p?: Participant | null): string {
  if (!p) return '';
  return (p.club || p.unit || '').trim().toUpperCase();
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function generateDatasportDraws(
  participants: Participant[],
  rng: () => number = Math.random
): { rounds: BracketMatch[][] } {
  if (!participants || participants.length < 2) return { rounds: [] };
  const numParticipants = participants.length;

  let targetDrawSize = 2;
  while (targetDrawSize < numParticipants && targetDrawSize < 64) {
    targetDrawSize *= 2;
  }

  // International WKF/Sportdata seed rank -> slot index mapping.
  // Ranks 1..numParticipants are occupied slots; ranks (numParticipants+1)..targetDrawSize
  // are BYEs, which automatically fall opposite Ranks 1, 2, 3... in priority order!
  const seedOrderBySlot = getInternationalBracketSeedOrder(targetDrawSize);
  const rankToSlot = new Map<number, number>();
  seedOrderBySlot.forEach((rank, slotIdx) => {
    rankToSlot.set(rank, slotIdx);
  });

  const rankedSeeds = participants
    .filter((p) => (p.seedRank && p.seedRank > 0) || p.isSeed)
    .filter((p) => typeof p.seedRank === 'number' && p.seedRank > 0)
    .sort((a, b) => (a.seedRank || 999) - (b.seedRank || 999));

  const unrankedSeeds = shuffleWithRng(
    participants.filter((p) => p.isSeed && !(typeof p.seedRank === 'number' && p.seedRank > 0)),
    rng
  );

  const nonSeeds = participants.filter(
    (p) => !p.isSeed && !(typeof p.seedRank === 'number' && p.seedRank > 0)
  );

  const slots: Array<Participant | null> = new Array(targetDrawSize).fill(null);
  const usedRanks = new Set<number>();

  // 1. Place explicitly ranked seeds into their exact international priority slots (1..numParticipants)
  for (const s of rankedSeeds) {
    let targetRank = Math.min(Math.max(1, s.seedRank || 1), numParticipants);
    while (usedRanks.has(targetRank) && targetRank <= numParticipants) {
      targetRank++;
    }
    if (targetRank > numParticipants) {
      for (let r = 1; r <= numParticipants; r++) {
        if (!usedRanks.has(r)) {
          targetRank = r;
          break;
        }
      }
    }
    if (!usedRanks.has(targetRank)) {
      usedRanks.add(targetRank);
      const slotIdx = rankToSlot.get(targetRank)!;
      slots[slotIdx] = { ...s, isSeed: true, seedRank: targetRank };
    }
  }

  // 2. Place unranked seeds into the next highest priority slots
  for (const s of unrankedSeeds) {
    let targetRank = 1;
    while (usedRanks.has(targetRank) && targetRank <= numParticipants) {
      targetRank++;
    }
    if (targetRank <= numParticipants) {
      usedRanks.add(targetRank);
      const slotIdx = rankToSlot.get(targetRank)!;
      slots[slotIdx] = { ...s, isSeed: true, seedRank: targetRank };
    }
  }

  // 3. Collect remaining active (non-Bye) slot indices split by Pool A (top half) and Pool B (bottom half)
  const halfSize = targetDrawSize / 2;
  const remainingSlots: number[] = [];
  for (let r = 1; r <= numParticipants; r++) {
    if (!usedRanks.has(r)) {
      const slotIdx = rankToSlot.get(r);
      if (slotIdx !== undefined) remainingSlots.push(slotIdx);
    }
  }

  const poolASlots = remainingSlots.filter((s) => s < halfSize).sort((a, b) => a - b);
  const poolBSlots = remainingSlots.filter((s) => s >= halfSize).sort((a, b) => a - b);

  // Track club counts already placed into Pool A and Pool B (from seeds)
  const clubCountA = new Map<string, number>();
  const clubCountB = new Map<string, number>();
  for (let i = 0; i < targetDrawSize; i++) {
    const p = slots[i];
    if (!p) continue;
    const key = getParticipantClubKey(p);
    if (!key) continue;
    if (i < halfSize) {
      clubCountA.set(key, (clubCountA.get(key) || 0) + 1);
    } else {
      clubCountB.set(key, (clubCountB.get(key) || 0) + 1);
    }
  }

  // Group non-seeded participants by club, largest clubs first so multi-athlete clubs
  // are split evenly between Pool A and Pool B before single-athlete clubs fill gaps.
  const clubGroups = new Map<string, Participant[]>();
  for (const p of shuffleWithRng(nonSeeds, rng)) {
    const key = getParticipantClubKey(p) || `__IND_${p.id}`;
    const list = clubGroups.get(key) || [];
    list.push(p);
    clubGroups.set(key, list);
  }
  const sortedClubEntries = shuffleWithRng(Array.from(clubGroups.entries()), rng).sort(
    (a, b) => b[1].length - a[1].length
  );

  const poolAParticipants: Array<{ participant: Participant; clubKey: string }> = [];
  const poolBParticipants: Array<{ participant: Participant; clubKey: string }> = [];

  for (const [clubKey, members] of sortedClubEntries) {
    for (const member of members) {
      const remA = poolASlots.length - poolAParticipants.length;
      const remB = poolBSlots.length - poolBParticipants.length;

      let chooseA: boolean;
      if (remA <= 0) {
        chooseA = false;
      } else if (remB <= 0) {
        chooseA = true;
      } else {
        const cA = clubCountA.get(clubKey) || 0;
        const cB = clubCountB.get(clubKey) || 0;
        if (cA !== cB) {
          chooseA = cA < cB;
        } else if (remA !== remB) {
          chooseA = remA > remB;
        } else {
          chooseA = rng() < 0.5;
        }
      }

      if (chooseA) {
        poolAParticipants.push({ participant: member, clubKey });
        clubCountA.set(clubKey, (clubCountA.get(clubKey) || 0) + 1);
      } else {
        poolBParticipants.push({ participant: member, clubKey });
        clubCountB.set(clubKey, (clubCountB.get(clubKey) || 0) + 1);
      }
    }
  }

  // Order within each half so any remaining same-club members (when a club has > 2 athletes)
  // are spread across opposite quarters/matches rather than adjacent slots.
  const placeHalfParticipants = (
    halfSlots: number[],
    items: Array<{ participant: Participant; clubKey: string }>
  ) => {
    const shuffled = shuffleWithRng(items, rng);
    const byClub = new Map<string, Array<{ participant: Participant; clubKey: string }>>();
    for (const it of shuffled) {
      const arr = byClub.get(it.clubKey) || [];
      arr.push(it);
      byClub.set(it.clubKey, arr);
    }
    const groups = Array.from(byClub.values()).sort((a, b) => b.length - a.length);
    const interleaved: Participant[] = [];
    let progress = true;
    while (progress) {
      progress = false;
      for (const g of groups) {
        const item = g.shift();
        if (item) {
          interleaved.push(item.participant);
          progress = true;
        }
      }
    }
    // Assign interleaved participants sequentially so adjacent slots in each Round 1 match
    // come from different clubs whenever possible.
    halfSlots.forEach((slotIdx, idx) => {
      if (idx < interleaved.length) {
        slots[slotIdx] = interleaved[idx];
      }
    });
  };

  placeHalfParticipants(poolASlots, poolAParticipants);
  placeHalfParticipants(poolBSlots, poolBParticipants);

  const assignedNonSeedSlots = [...poolASlots, ...poolBSlots];

  // 4. Resolve any remaining Round 1 same-club clashes among unseeded slots via safe swap
  for (let m = 0; m < targetDrawSize; m += 2) {
    const p1 = slots[m];
    const p2 = slots[m + 1];
    const c1 = getParticipantClubKey(p1);
    const c2 = getParticipantClubKey(p2);
    if (p1 && p2 && c1 && c1 === c2) {
      const candidateSlot = assignedNonSeedSlots.includes(m + 1)
        ? m + 1
        : assignedNonSeedSlots.includes(m)
        ? m
        : -1;
      if (candidateSlot !== -1) {
        const currentP = slots[candidateSlot]!;
        const currentClub = getParticipantClubKey(currentP);
        for (const otherSlot of assignedNonSeedSlots) {
          if (otherSlot === candidateSlot) continue;
          const otherMatchBase = otherSlot % 2 === 0 ? otherSlot : otherSlot - 1;
          const otherPartnerSlot = otherSlot === otherMatchBase ? otherMatchBase + 1 : otherMatchBase;
          const otherP = slots[otherSlot];
          const otherPartner = slots[otherPartnerSlot];
          const matchPartnerSlot = candidateSlot % 2 === 0 ? candidateSlot + 1 : candidateSlot - 1;
          const matchPartner = slots[matchPartnerSlot];

          const otherClub = getParticipantClubKey(otherP);
          const otherPartnerClub = getParticipantClubKey(otherPartner);
          const matchPartnerClub = getParticipantClubKey(matchPartner);

          if (
            otherP &&
            otherClub !== matchPartnerClub &&
            currentClub !== otherPartnerClub
          ) {
            slots[candidateSlot] = otherP;
            slots[otherSlot] = currentP;
            break;
          }
        }
      }
    }
  }

  // 5. Fill remaining empty slots with explicit BYE markers
  for (let i = 0; i < targetDrawSize; i++) {
    if (!slots[i]) {
      slots[i] = { id: '', name: '', unit: '', club: '', isBye: true };
    }
  }

  const bracketRounds: BracketMatch[][] = [];
  let currentRoundMatchesList: BracketMatch[] = [];
  let matchCounter = 1;

  let firstRoundName = 'Chung Kết';
  if (targetDrawSize === 4) firstRoundName = 'Bán Kết';
  else if (targetDrawSize === 8) firstRoundName = 'Tứ Kết';
  else if (targetDrawSize >= 16) firstRoundName = `Vòng 1/${targetDrawSize / 2}`;

  for (let i = 0; i < targetDrawSize; i += 2) {
    const aka = slots[i];
    const ao = slots[i + 1];

    const isAkaBye = !aka || Boolean(aka.isBye) || (!aka.name && !aka.unit);
    const isAoBye = !ao || Boolean(ao.isBye) || (!ao.name && !ao.unit);
    let winner: Participant | null = null;

    if (isAkaBye && !isAoBye && ao) winner = ao;
    else if (!isAkaBye && isAoBye && aka) winner = aka;

    currentRoundMatchesList.push({
      id: `match_${Date.now()}_${i}_${Math.floor(rng() * 1e6).toString(36)}`,
      roundName: firstRoundName,
      matchNum: matchCounter++,
      aka: isAkaBye || !aka ? { id: '', name: '', unit: '', club: '', isBye: true } : aka,
      ao: isAoBye || !ao ? { id: '', name: '', unit: '', club: '', isBye: true } : ao,
      scoreAka: 0,
      scoreAo: 0,
      teamScoreAka: 0,
      teamScoreAo: 0,
      senshuAka: false,
      senshuAo: false,
      penaltiesAka: [],
      penaltiesAo: [],
      winner,
      isBye: isAkaBye || isAoBye,
    });
  }
  bracketRounds.push(currentRoundMatchesList);

  let roundDepth = 1;
  while (currentRoundMatchesList.length > 1) {
    const nextRoundMatches: BracketMatch[] = [];
    const nextRoundLen = currentRoundMatchesList.length / 2;

    let roundTitle = 'Chung Kết';
    if (nextRoundLen === 2) roundTitle = 'Bán Kết';
    else if (nextRoundLen === 4) roundTitle = 'Tứ Kết';
    else if (nextRoundLen > 4) roundTitle = `Vòng 1/${nextRoundLen}`;

    let nextMatchCounter = 1;
    for (let i = 0; i < currentRoundMatchesList.length; i += 2) {
      const m1 = currentRoundMatchesList[i];
      const m2 = currentRoundMatchesList[i + 1];

      const autoAka =
        m1.isBye && m1.winner ? m1.winner : { id: '', name: '', unit: '', club: '' };
      const autoAo =
        m2.isBye && m2.winner ? m2.winner : { id: '', name: '', unit: '', club: '' };

      const akaExists = Boolean(autoAka.name || autoAka.unit);
      const aoExists = Boolean(autoAo.name || autoAo.unit);

      nextRoundMatches.push({
        id: `match_${Date.now()}_r${roundDepth}_${i}_${Math.floor(rng() * 1e6).toString(36)}`,
        roundName: roundTitle,
        matchNum: nextMatchCounter++,
        aka: autoAka,
        ao: autoAo,
        scoreAka: 0,
        scoreAo: 0,
        teamScoreAka: 0,
        teamScoreAo: 0,
        senshuAka: false,
        senshuAo: false,
        penaltiesAka: [],
        penaltiesAo: [],
        winner:
          akaExists && !aoExists && m2.isBye
            ? autoAka
            : !akaExists && aoExists && m1.isBye
            ? autoAo
            : null,
        isBye: false,
      });
    }
    bracketRounds.push(nextRoundMatches);
    currentRoundMatchesList = nextRoundMatches;
    roundDepth++;
  }

  return { rounds: bracketRounds };
}

function getParticipantIdentityKey(p?: Participant | null): string {
  if (!p || p.isBye) return '';
  const label = getParticipantLabel(p);
  if (!label) return '';
  return p.id !== undefined && p.id !== ''
    ? `id:${String(p.id)}`
    : `lbl:${label}|${getParticipantClubKey(p)}`;
}

function extractRoundOneSlotKeys(
  bracket?: { rounds?: BracketMatch[][] } | null
): string[] {
  const firstRound = bracket?.rounds?.[0];
  if (!firstRound || firstRound.length === 0) return [];
  const keys: string[] = [];
  for (const m of firstRound) {
    keys.push(getParticipantIdentityKey(m.aka));
    keys.push(getParticipantIdentityKey(m.ao));
  }
  return keys;
}

function extractRoundOneMatchPairs(
  bracket?: { rounds?: BracketMatch[][] } | null
): string[] {
  const firstRound = bracket?.rounds?.[0];
  if (!firstRound || firstRound.length === 0) return [];
  return firstRound.map((m) => {
    const k1 = getParticipantIdentityKey(m.aka) || 'BYE';
    const k2 = getParticipantIdentityKey(m.ao) || 'BYE';
    return k1 < k2 ? `${k1}__${k2}` : `${k2}__${k1}`;
  });
}

export function redrawDatasportDraws(
  participants: Participant[],
  previousBracket?: { rounds?: BracketMatch[][] } | null,
  rng: () => number = Math.random
): { rounds: BracketMatch[][] } {
  if (!participants || participants.length < 2) return { rounds: [] };

  const prevKeys = extractRoundOneSlotKeys(previousBracket);
  if (prevKeys.length === 0) {
    return generateDatasportDraws(participants, rng);
  }

  const rankedSeedKeys = new Set(
    participants
      .filter((p) => typeof p.seedRank === 'number' && p.seedRank > 0)
      .map((p) => getParticipantIdentityKey(p))
      .filter(Boolean)
  );
  const movablePrevCount = prevKeys.filter(
    (k) => Boolean(k) && !rankedSeedKeys.has(k)
  ).length;
  const prevPairs = extractRoundOneMatchPairs(previousBracket);

  let bestDraw = generateDatasportDraws(participants, rng);
  let bestScore = -1;

  const maxAttempts = 48;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidate =
      attempt === 0 ? bestDraw : generateDatasportDraws(participants, rng);
    const candKeys = extractRoundOneSlotKeys(candidate);
    if (candKeys.length !== prevKeys.length) {
      return candidate;
    }

    let movedCount = 0;
    for (let i = 0; i < prevKeys.length; i++) {
      const pk = prevKeys[i];
      if (!pk || rankedSeedKeys.has(pk)) continue;
      if (candKeys[i] !== pk) {
        movedCount++;
      }
    }

    const candPairs = extractRoundOneMatchPairs(candidate);
    let changedMatchCount = 0;
    for (let i = 0; i < prevPairs.length; i++) {
      if (candPairs[i] !== prevPairs[i]) {
        changedMatchCount++;
      }
    }

    const score = movedCount * 100 + changedMatchCount;
    if (score > bestScore) {
      bestScore = score;
      bestDraw = candidate;
    }

    if (
      movedCount >= movablePrevCount &&
      changedMatchCount >= prevPairs.length
    ) {
      return candidate;
    }
  }

  return bestDraw;
}

export const MIN_PARTICIPANTS_FOR_DRAW = 3;

export interface InsufficientDrawContent {
  contentId: number | string;
  contentName: string;
  category: string;
  mat: string;
  isTeam: boolean;
  currentCount: number;
  minRequired: number;
}

export function partitionContentsForDraw(
  contents: ContentItem[],
  athletes: Athlete[],
  teams: Team[],
  targetContentNames?: string[]
): {
  eligible: Array<{ content: ContentItem; participants: Participant[] }>;
  insufficient: InsufficientDrawContent[];
} {
  const filterSet = targetContentNames ? new Set(targetContentNames) : null;
  const eligible: Array<{ content: ContentItem; participants: Participant[] }> = [];
  const insufficient: InsufficientDrawContent[] = [];

  for (const c of contents) {
    if (filterSet && !filterSet.has(c.name)) continue;
    const isTeam = c.category.toLowerCase().includes('đồng đội');
    const participants: Participant[] = isTeam
      ? teams.filter((t) => t.content === c.name)
      : athletes.filter((a) => a.content === c.name);
    if (participants.length < MIN_PARTICIPANTS_FOR_DRAW) {
      insufficient.push({
        contentId: c.id,
        contentName: c.name,
        category: c.category,
        mat: c.mat || 'Thảm 1',
        isTeam,
        currentCount: participants.length,
        minRequired: MIN_PARTICIPANTS_FOR_DRAW,
      });
    } else {
      eligible.push({ content: c, participants });
    }
  }

  return { eligible, insufficient };
}

export interface ContentRoster {
  content: ContentItem;
  isTeam: boolean;
  athletes: Athlete[];
  teams: Team[];
  totalCount: number;
}

export function getContentRoster(
  content: ContentItem,
  athletes: Athlete[],
  teams: Team[]
): ContentRoster {
  const isTeam = content.category.toLowerCase().includes('đồng đội');
  const contentAthletes = isTeam ? [] : athletes.filter((a) => a.content === content.name);
  const contentTeams = isTeam ? teams.filter((t) => t.content === content.name) : [];
  return {
    content,
    isTeam,
    athletes: contentAthletes,
    teams: contentTeams,
    totalCount: isTeam ? contentTeams.length : contentAthletes.length,
  };
}

export interface BracketSlotRef {
  matchIdx: number;
  faction: 'aka' | 'ao';
}

export function swapRoundOneParticipants(
  bracket: BracketData,
  source: BracketSlotRef,
  target: BracketSlotRef
): BracketData {
  if (!bracket.rounds || bracket.rounds.length === 0) return bracket;
  const r0 = bracket.rounds[0];
  if (
    source.matchIdx < 0 ||
    source.matchIdx >= r0.length ||
    target.matchIdx < 0 ||
    target.matchIdx >= r0.length
  ) {
    return bracket;
  }
  if (source.matchIdx === target.matchIdx && source.faction === target.faction) {
    return bracket;
  }

  const cloned: BracketData = structuredClone(bracket);
  const round0 = cloned.rounds[0];

  const srcVal = round0[source.matchIdx][source.faction];
  const dstVal = round0[target.matchIdx][target.faction];
  round0[source.matchIdx][source.faction] = dstVal;
  round0[target.matchIdx][target.faction] = srcVal;

  const isByeSlot = (p?: Participant | null) =>
    !p || Boolean(p.isBye) || (!p.name && !p.unit);
  const emptyBye = (): Participant => ({ id: '', name: '', unit: '', club: '', isBye: true });
  const emptySlot = (): Participant => ({ id: '', name: '', unit: '', club: '' });

  const affected = new Set<number>([source.matchIdx, target.matchIdx]);
  for (const mIdx of affected) {
    const m = round0[mIdx];
    const akaBye = isByeSlot(m.aka);
    const aoBye = isByeSlot(m.ao);
    if (akaBye) m.aka = emptyBye();
    if (aoBye) m.ao = emptyBye();

    m.scoreAka = 0;
    m.scoreAo = 0;
    m.teamScoreAka = 0;
    m.teamScoreAo = 0;
    m.senshuAka = false;
    m.senshuAo = false;
    m.penaltiesAka = [];
    m.penaltiesAo = [];
    m.isBye = akaBye || aoBye;

    if (akaBye && !aoBye) m.winner = m.ao;
    else if (!akaBye && aoBye) m.winner = m.aka;
    else m.winner = null;
  }

  let dirtyParents = affected;
  for (let r = 1; r < cloned.rounds.length; r++) {
    const prevRound = cloned.rounds[r - 1];
    const currRound = cloned.rounds[r];
    const nextDirty = new Set<number>();

    for (let mIdx = 0; mIdx < currRound.length; mIdx++) {
      const p1Idx = mIdx * 2;
      const p2Idx = mIdx * 2 + 1;
      if (!dirtyParents.has(p1Idx) && !dirtyParents.has(p2Idx)) continue;

      const m = currRound[mIdx];
      const m1 = prevRound[p1Idx];
      const m2 = prevRound[p2Idx];

      if (dirtyParents.has(p1Idx)) {
        m.aka = m1?.isBye && m1.winner ? m1.winner : emptySlot();
      }
      if (dirtyParents.has(p2Idx)) {
        m.ao = m2?.isBye && m2.winner ? m2.winner : emptySlot();
      }

      m.scoreAka = 0;
      m.scoreAo = 0;
      m.teamScoreAka = 0;
      m.teamScoreAo = 0;
      m.senshuAka = false;
      m.senshuAo = false;
      m.penaltiesAka = [];
      m.penaltiesAo = [];

      const akaExists = Boolean(m.aka?.name || m.aka?.unit);
      const aoExists = Boolean(m.ao?.name || m.ao?.unit);
      if (akaExists && !aoExists && m2?.isBye) m.winner = m.aka;
      else if (!akaExists && aoExists && m1?.isBye) m.winner = m.ao;
      else m.winner = null;

      nextDirty.add(mIdx);
    }
    dirtyParents = nextDirty;
  }

  return cloned;
}

export function promoteMatchWinner(
  matches: BracketData[],
  results: MedalResult[],
  matchId: string,
  winner: Participant
): { matches: BracketData[]; results: MedalResult[] } {
  let targetBracketIndex = -1;
  let foundRoundIndex = -1;
  let foundMatchIndex = -1;

  const clonedMatches: BracketData[] = structuredClone(matches);
  const clonedResults: MedalResult[] = structuredClone(results);

  for (let bIdx = 0; bIdx < clonedMatches.length; bIdx++) {
    const bracket = clonedMatches[bIdx];
    for (let rIdx = 0; rIdx < (bracket.rounds?.length || 0); rIdx++) {
      const mIdx = bracket.rounds[rIdx].findIndex((m) => m.id === matchId);
      if (mIdx !== -1) {
        targetBracketIndex = bIdx;
        foundRoundIndex = rIdx;
        foundMatchIndex = mIdx;
        break;
      }
    }
    if (targetBracketIndex !== -1) break;
  }

  if (targetBracketIndex === -1) {
    return { matches: clonedMatches, results: clonedResults };
  }

  const targetBracket = clonedMatches[targetBracketIndex];
  const currentMatch = targetBracket.rounds[foundRoundIndex][foundMatchIndex];
  currentMatch.winner = winner;

  // Promote winner to next round slot
  if (foundRoundIndex < targetBracket.rounds.length - 1) {
    const nextRound = targetBracket.rounds[foundRoundIndex + 1];
    const nextMatch = nextRound[Math.floor(foundMatchIndex / 2)];
    if (nextMatch) {
      if (foundMatchIndex % 2 === 0) nextMatch.aka = winner;
      else nextMatch.ao = winner;
    }
  }

  // Only record final medal results when the Final match (last round) has a winner
  const lastRoundIdx = targetBracket.rounds.length - 1;
  if (foundRoundIndex === lastRoundIdx) {
    const finalMatch = targetBracket.rounds[lastRoundIdx][0];
    const loser = isSameParticipant(winner, finalMatch.aka) ? finalMatch.ao : finalMatch.aka;

    const bronzes: Participant[] = [];
    if (lastRoundIdx >= 1) {
      const semiRound = targetBracket.rounds[lastRoundIdx - 1];
      for (const sm of semiRound) {
        if (sm.winner && !sm.isBye) {
          const semiLoser = isSameParticipant(sm.winner, sm.aka) ? sm.ao : sm.aka;
          if (getParticipantLabel(semiLoser)) {
            bronzes.push(semiLoser);
          }
        }
      }
    }

    const filteredResults = clonedResults.filter(
      (r) => r.contentName !== targetBracket.content
    );
    const now = new Date();
    filteredResults.push({
      contentName: targetBracket.content,
      gold: winner,
      silver: getParticipantLabel(loser) ? loser : null,
      bronzes,
      completedDate: getLocalDateKey(now),
      completedAt: now.toISOString(),
    });
    return { matches: clonedMatches, results: filteredResults };
  }

  return { matches: clonedMatches, results: clonedResults };
}

export function saveDailyCompletedResults(
  results: MedalResult[],
  contentNames: string[],
  dateKey: string
): MedalResult[] {
  const targetSet = new Set(contentNames);
  const nowIso = new Date().toISOString();
  const next = results.map((r) =>
    targetSet.has(r.contentName)
      ? {
          ...r,
          completedDate: dateKey,
          completedAt: r.completedAt || nowIso,
        }
      : r
  );
  const existingNames = new Set(next.map((r) => r.contentName));
  for (const name of contentNames) {
    if (!existingNames.has(name)) {
      next.push({
        contentName: name,
        gold: null,
        silver: null,
        bronzes: [],
        completedDate: dateKey,
        completedAt: nowIso,
      });
    }
  }
  return next;
}

export function getCompletedContentNamesForDate(
  results: MedalResult[],
  dateKey: string
): string[] {
  return results
    .filter((r) => r.completedDate === dateKey)
    .map((r) => r.contentName);
}

export function createSecretaryShareData(data: AppData): AppData {
  return {
    ...structuredClone(data),
    shareMode: 'secretary_only',
    updatedAt: new Date().toISOString(),
  };
}

export interface MedalStanding {
  unit: string;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
}

export function computeMedalTable(data: AppData): MedalStanding[] {
  const stats: Record<string, { g: number; s: number; b: number }> = {};

  const ensureUnit = (raw?: string) => {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (!stats[trimmed]) stats[trimmed] = { g: 0, s: 0, b: 0 };
    return trimmed;
  };

  for (const a of data.athletes) {
    ensureUnit(a.club);
  }
  for (const t of data.teams) {
    ensureUnit(t.unit);
  }

  for (const r of data.results) {
    const gc = r.gold?.club || r.gold?.unit || r.gold?.name;
    const sc = r.silver?.club || r.silver?.unit || r.silver?.name;
    const gKey = ensureUnit(gc);
    if (gKey) stats[gKey].g++;
    const sKey = ensureUnit(sc);
    if (sKey) stats[sKey].s++;
    if (Array.isArray(r.bronzes)) {
      for (const br of r.bronzes) {
        const bc = br.club || br.unit || br.name;
        const bKey = ensureUnit(bc);
        if (bKey) stats[bKey].b++;
      }
    }
  }

  return Object.keys(stats)
    .sort((a, b) => {
      if (stats[b].g !== stats[a].g) return stats[b].g - stats[a].g;
      if (stats[b].s !== stats[a].s) return stats[b].s - stats[a].s;
      return stats[b].b - stats[a].b;
    })
    .map((unit) => ({
      unit,
      gold: stats[unit].g,
      silver: stats[unit].s,
      bronze: stats[unit].b,
      total: stats[unit].g + stats[unit].s + stats[unit].b,
    }));
}

export interface GenderStatRow {
  club: string;
  male: number;
  female: number;
  total: number;
}

export function computeGenderStats(athletes: Athlete[]): GenderStatRow[] {
  const map: Record<string, { m: number; f: number }> = {};
  for (const a of athletes) {
    const club = (a.club || 'Tự do').trim() || 'Tự do';
    if (!map[club]) map[club] = { m: 0, f: 0 };
    if ((a.gender || '').trim().toLowerCase() === 'nam') map[club].m++;
    else map[club].f++;
  }
  return Object.keys(map)
    .sort()
    .map((club) => ({
      club,
      male: map[club].m,
      female: map[club].f,
      total: map[club].m + map[club].f,
    }));
}

export interface TournamentGenderTotals {
  totalMale: number;
  totalFemale: number;
  totalAthletes: number;
  totalClubs: number;
}

export function computeTournamentGenderTotals(athletes: Athlete[]): TournamentGenderTotals {
  let totalMale = 0;
  let totalFemale = 0;
  const clubs = new Set<string>();
  for (const a of athletes) {
    const club = (a.club || 'Tự do').trim() || 'Tự do';
    clubs.add(club);
    if ((a.gender || '').trim().toLowerCase() === 'nam') totalMale++;
    else totalFemale++;
  }
  return {
    totalMale,
    totalFemale,
    totalAthletes: totalMale + totalFemale,
    totalClubs: clubs.size,
  };
}

export function summarizeAppData(data: AppData): BackupSummary {
  return {
    tournamentTitle: data.tournamentTitle,
    contentsCount: data.contents.length,
    athletesCount: data.athletes.length,
    teamsCount: data.teams.length,
    matchesCount: data.matches.length,
    resultsCount: data.results.length,
  };
}

export function computeDataHash(data: AppData): string {
  const payload = JSON.stringify({
    tournamentTitle: data.tournamentTitle,
    logoUrl: data.logoUrl,
    contents: data.contents,
    athletes: data.athletes,
    teams: data.teams,
    matches: data.matches,
    results: data.results,
  });
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0') + '_' + payload.length;
}

export function createSnapshotRecord(
  data: AppData,
  reason: string,
  source: 'local' | 'server' = 'local'
): BackupSnapshot {
  const normalized = normalizeAppData(data);
  const now = new Date().toISOString();
  return {
    id: `bk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: now,
    reason,
    hash: computeDataHash(normalized),
    summary: summarizeAppData(normalized),
    data: structuredClone(normalized),
    source,
  };
}

export function pruneSnapshots(snapshots: BackupSnapshot[], maxCount = 40): BackupSnapshot[] {
  const sorted = [...snapshots].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return sorted.slice(0, maxCount);
}

// =============================================================================
// AGE-LIMIT VALIDATION (BY BIRTH YEAR)
// =============================================================================

export function extractBirthYear(dob?: string): number | null {
  const raw = String(dob ?? '').trim();
  if (!raw) return null;
  const match = raw.match(/\b(19\d{2}|20\d{2})\b/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  return Number.isFinite(year) ? year : null;
}

export function computeAgeFromDob(
  dob?: string,
  referenceYear: number = new Date().getFullYear()
): number | null {
  const year = extractBirthYear(dob);
  if (year === null) return null;
  return referenceYear - year;
}

export interface AgeEligibilityResult {
  valid: boolean;
  age: number | null;
  birthYear: number | null;
  reason?: string;
}

export function resolveContentMinBirthYear(
  content?: Pick<ContentItem, 'minBirthYear' | 'ageLimit'> | null,
  referenceYear: number = new Date().getFullYear()
): number | null {
  if (!content) return null;
  if (
    typeof content.minBirthYear === 'number' &&
    Number.isFinite(content.minBirthYear) &&
    content.minBirthYear >= 1900 &&
    content.minBirthYear <= referenceYear + 1
  ) {
    return Math.round(content.minBirthYear);
  }
  if (typeof content.ageLimit === 'number' && Number.isFinite(content.ageLimit) && content.ageLimit > 0) {
    if (content.ageLimit >= 1900) {
      return Math.round(content.ageLimit);
    }
    return referenceYear - Math.round(content.ageLimit);
  }
  return null;
}

export function formatContentBirthYearLabel(
  content?: Pick<ContentItem, 'minBirthYear' | 'ageLimit'> | null,
  referenceYear: number = new Date().getFullYear(),
  compact = false
): string {
  const minYear = resolveContentMinBirthYear(content, referenceYear);
  if (!minYear) return 'Mọi lứa tuổi';
  const maxAge = referenceYear - minYear;
  if (compact) {
    return `≥ ${minYear}`;
  }
  return maxAge >= 0 && maxAge <= 110
    ? `Từ ${minYear} trở lại (≤ ${maxAge} tuổi)`
    : `Từ năm ${minYear} trở lại đây`;
}

export function checkAthleteAgeEligibility(
  dob: string | undefined,
  ageOrBirthYear: number | null | undefined,
  referenceYear: number = new Date().getFullYear()
): AgeEligibilityResult {
  const birthYear = extractBirthYear(dob);
  const age = birthYear !== null ? referenceYear - birthYear : null;

  if (!ageOrBirthYear || ageOrBirthYear <= 0) {
    return { valid: true, age, birthYear };
  }

  // Birth-year threshold (>= 1900): athlete birth year must be >= minBirthYear
  if (ageOrBirthYear >= 1900) {
    const minBirthYear = Math.round(ageOrBirthYear);
    if (birthYear === null || birthYear < 1900 || birthYear > referenceYear + 1) {
      return {
        valid: false,
        age,
        birthYear,
        reason: `Nội dung yêu cầu sinh từ năm ${minBirthYear} trở lại đây: VĐV cần có Năm Sinh hợp lệ!`,
      };
    }
    if (birthYear < minBirthYear) {
      return {
        valid: false,
        age,
        birthYear,
        reason: `VĐV sinh năm ${birthYear} (${age} tuổi) lớn hơn quy định (chỉ nhận sinh từ năm ${minBirthYear} trở lại đây)!`,
      };
    }
    return { valid: true, age, birthYear };
  }

  // Legacy max-age limit (e.g. 15 for U15)
  if (birthYear === null || age === null || age < 0 || age > 110) {
    return {
      valid: false,
      age,
      birthYear,
      reason: `Nội dung giới hạn ≤ ${ageOrBirthYear} tuổi (U${ageOrBirthYear}): VĐV cần có Năm Sinh hợp lệ!`,
    };
  }

  if (age > ageOrBirthYear) {
    return {
      valid: false,
      age,
      birthYear,
      reason: `VĐV sinh năm ${birthYear} (${age} tuổi) vượt quá lứa tuổi quy định ≤ ${ageOrBirthYear} tuổi (U${ageOrBirthYear})!`,
    };
  }

  return { valid: true, age, birthYear };
}

export interface AthleteAgeViolation {
  athlete: Athlete;
  content: ContentItem;
  age: number | null;
  birthYear: number | null;
  reason: string;
}

export function findAgeViolationsForAthletes(
  contents: ContentItem[],
  athletes: Athlete[],
  referenceYear: number = new Date().getFullYear()
): AthleteAgeViolation[] {
  const contentMap = new Map<string, ContentItem>();
  for (const c of contents) {
    contentMap.set(c.name, c);
  }
  const violations: AthleteAgeViolation[] = [];
  for (const a of athletes) {
    const c = contentMap.get(a.content);
    if (!c) continue;
    const minBirthYear = resolveContentMinBirthYear(c, referenceYear);
    if (!minBirthYear) continue;
    const res = checkAthleteAgeEligibility(a.dob, minBirthYear, referenceYear);
    if (!res.valid) {
      violations.push({
        athlete: a,
        content: c,
        age: res.age,
        birthYear: res.birthYear,
        reason: res.reason || 'Vượt quá lứa tuổi quy định',
      });
    }
  }
  return violations;
}

// =============================================================================
// GENDER NORMALIZATION & CONTENT GENDER ELIGIBILITY
// =============================================================================

export function normalizeGender(raw?: string | null): ContentGender | null {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return null;
  if (s === 'nam' || s === 'male' || s === 'm') return 'Nam';
  if (s === 'nữ' || s === 'nu' || s === 'female' || s === 'f') return 'Nữ';
  return null;
}

export function resolveContentGender(
  content?: Pick<ContentItem, 'gender'> | null
): ContentGender | null {
  if (!content) return null;
  return normalizeGender(content.gender);
}

export interface GenderEligibilityResult {
  valid: boolean;
  reason?: string;
}

export function checkAthleteGenderEligibility(
  athleteGender: string | undefined,
  contentGender: ContentGender | null | undefined
): GenderEligibilityResult {
  if (!contentGender) {
    return { valid: true };
  }
  const normalizedAth = normalizeGender(athleteGender);
  if (!normalizedAth) {
    return {
      valid: false,
      reason: `Nội dung dành cho ${contentGender}: VĐV cần chọn giới tính hợp lệ!`,
    };
  }
  if (normalizedAth !== contentGender) {
    return {
      valid: false,
      reason: `Nội dung dành cho ${contentGender}: không thể đăng ký VĐV ${normalizedAth}!`,
    };
  }
  return { valid: true };
}

export interface AthleteGenderViolation {
  athlete: Athlete;
  content: ContentItem;
  reason: string;
}

export function findGenderViolationsForAthletes(
  contents: ContentItem[],
  athletes: Athlete[]
): AthleteGenderViolation[] {
  const contentMap = new Map<string, ContentItem>();
  for (const c of contents) {
    contentMap.set(c.name, c);
  }
  const violations: AthleteGenderViolation[] = [];
  for (const a of athletes) {
    const c = contentMap.get(a.content);
    if (!c) continue;
    const requiredGender = resolveContentGender(c);
    if (!requiredGender) continue;
    const res = checkAthleteGenderEligibility(a.gender, requiredGender);
    if (!res.valid) {
      violations.push({
        athlete: a,
        content: c,
        reason: res.reason || `Giới tính VĐV không khớp với nội dung ${requiredGender}`,
      });
    }
  }
  return violations;
}

// =============================================================================
// MAT SCHEDULING & DURATION CALCULATIONS
// =============================================================================

export function parseTimeToMinutes(hhmm: string, fallback = 450): number {
  const match = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallback;
  const h = Math.min(23, Math.max(0, parseInt(match[1], 10)));
  const m = Math.min(59, Math.max(0, parseInt(match[2], 10)));
  return h * 60 + m;
}

export function formatMinutesToTime(totalMins: number): string {
  const clamped = Math.max(0, Math.round(totalMins));
  const h = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDurationMinutes(mins: number): string {
  const total = Math.max(0, Math.round(mins));
  if (total < 60) return `${total} phút`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} giờ (${total}p)` : `${h}g ${String(m).padStart(2, '0')}p (${total}p)`;
}

export function estimateContentMatchCount(
  content: ContentItem,
  athletes: Athlete[],
  teams: Team[],
  matches: BracketData[]
): number {
  const existingBracket = matches.find((b) => b.content === content.name);
  if (existingBracket && Array.isArray(existingBracket.rounds) && existingBracket.rounds.length > 0) {
    let nonBye = 0;
    for (const round of existingBracket.rounds) {
      for (const m of round) {
        if (!m.isBye) nonBye++;
      }
    }
    return nonBye;
  }
  const isTeam = content.category.toLowerCase().includes('đồng đội');
  const count = isTeam
    ? teams.filter((t) => t.content === content.name).length
    : athletes.filter((a) => a.content === content.name).length;
  return count >= 2 ? count - 1 : 0;
}

export interface ScheduledContentItem {
  contentId: number | string;
  contentName: string;
  category: string;
  mat: string;
  participantCount: number;
  matchCount: number;
  minutesPerMatch: number;
  durationMinutes: number;
  dayNumber: number;
  startTime: string;
  endTime: string;
  crossesLunch: boolean;
  crossesRefereeBreak: boolean;
  overflowsConfiguredDays: boolean;
}

export interface MatScheduleSummary {
  mat: string;
  contentsCount: number;
  totalMatches: number;
  totalMinutes: number;
  lastDayUsed: number;
  lastEndTime: string;
}

export interface TournamentScheduleSummary {
  config: ScheduleConfig;
  items: ScheduledContentItem[];
  matSummaries: MatScheduleSummary[];
  totalMatches: number;
  totalContentMinutes: number;
  longestMatMinutes: number;
  requiredDays: number;
  fitsWithinConfiguredDays: boolean;
  dailyCapacityMinutes: number;
}

interface TimeSegment {
  start: number;
  end: number;
}

function buildDailyActiveSegments(cfg: ScheduleConfig): TimeSegment[] {
  const mStart = parseTimeToMinutes(cfg.morningStart, 7 * 60 + 30);
  const lStart = parseTimeToMinutes(cfg.lunchStart, 11 * 60 + 30);
  const aStart = parseTimeToMinutes(cfg.afternoonStart, 13 * 60 + 30);
  const dEnd = parseTimeToMinutes(cfg.dayEnd, 17 * 60 + 30);

  const rawSegments: TimeSegment[] = [];
  if (lStart > mStart) rawSegments.push({ start: mStart, end: lStart });
  if (dEnd > aStart) rawSegments.push({ start: aStart, end: dEnd });
  if (rawSegments.length === 0 && dEnd > mStart) {
    rawSegments.push({ start: mStart, end: dEnd });
  }
  if (rawSegments.length === 0) {
    return [{ start: 450, end: 1050 }];
  }

  const refDur = Math.max(0, cfg.refereeBreakMinutes || 0);
  if (refDur <= 0) return rawSegments;

  const refStart = parseTimeToMinutes(cfg.refereeBreakStart, -1);
  if (refStart < 0) return rawSegments;
  const refEnd = refStart + refDur;

  const finalSegments: TimeSegment[] = [];
  for (const seg of rawSegments) {
    if (refEnd <= seg.start || refStart >= seg.end) {
      finalSegments.push(seg);
    } else {
      if (refStart > seg.start) {
        finalSegments.push({ start: seg.start, end: refStart });
      }
      if (refEnd < seg.end) {
        finalSegments.push({ start: refEnd, end: seg.end });
      }
    }
  }
  return finalSegments.length > 0 ? finalSegments : rawSegments;
}

export function computeTournamentSchedule(
  contents: ContentItem[],
  athletes: Athlete[],
  teams: Team[],
  matches: BracketData[],
  rawConfig?: Partial<ScheduleConfig> | null
): TournamentScheduleSummary {
  const config = normalizeScheduleConfig(rawConfig);
  const dailySegments = buildDailyActiveSegments(config);
  const dailyCapacityMinutes = dailySegments.reduce((sum, s) => sum + (s.end - s.start), 0);
  const refBreakStartMin = parseTimeToMinutes(config.refereeBreakStart, -1);
  const refBreakEndMin =
    config.refereeBreakMinutes > 0 && refBreakStartMin >= 0
      ? refBreakStartMin + config.refereeBreakMinutes
      : -1;
  const lunchStartMin = parseTimeToMinutes(config.lunchStart, 11 * 60 + 30);

  // Maintain distinct mat list ordered neatly (Thảm 1, Thảm 2, Thảm 3, plus any custom)
  const matBuckets = new Map<string, ContentItem[]>();
  ['Thảm 1', 'Thảm 2', 'Thảm 3'].forEach((m) => matBuckets.set(m, []));
  for (const c of contents) {
    const mat = c.mat || 'Thảm 1';
    const arr = matBuckets.get(mat) || [];
    arr.push(c);
    matBuckets.set(mat, arr);
  }

  const scheduledByContentId = new Map<string, ScheduledContentItem>();
  const matSummaries: MatScheduleSummary[] = [];

  for (const [mat, matContents] of matBuckets.entries()) {
    let day = 1;
    let segIdx = 0;
    let cursor = dailySegments[0].start;
    let matTotalMatches = 0;
    let matTotalMinutes = 0;
    let lastDayUsed = matContents.length > 0 ? 1 : 0;
    let lastEndTime = formatMinutesToTime(dailySegments[0].start);

    const advanceToNextAvailableSegment = () => {
      while (true) {
        if (segIdx < dailySegments.length) {
          if (cursor < dailySegments[segIdx].start) {
            cursor = dailySegments[segIdx].start;
          }
          if (cursor < dailySegments[segIdx].end) {
            return;
          }
          segIdx++;
        } else {
          day++;
          segIdx = 0;
          cursor = dailySegments[0].start;
        }
      }
    };

    for (const c of matContents) {
      const isTeam = c.category.toLowerCase().includes('đồng đội');
      const participantCount = isTeam
        ? teams.filter((t) => t.content === c.name).length
        : athletes.filter((a) => a.content === c.name).length;
      const matchCount = estimateContentMatchCount(c, athletes, teams, matches);
      const minutesPerMatch =
        typeof c.minutesPerMatch === 'number' && c.minutesPerMatch > 0
          ? c.minutesPerMatch
          : config.defaultMinutesPerMatch;
      const durationMinutes = matchCount * minutesPerMatch;

      matTotalMatches += matchCount;
      matTotalMinutes += durationMinutes;

      advanceToNextAvailableSegment();
      const startDay = day;
      const startMinute = cursor;

      if (durationMinutes <= 0) {
        scheduledByContentId.set(String(c.id), {
          contentId: c.id,
          contentName: c.name,
          category: c.category,
          mat,
          participantCount,
          matchCount,
          minutesPerMatch,
          durationMinutes: 0,
          dayNumber: startDay,
          startTime: formatMinutesToTime(startMinute),
          endTime: formatMinutesToTime(startMinute),
          crossesLunch: false,
          crossesRefereeBreak: false,
          overflowsConfiguredDays: startDay > config.numDays,
        });
        lastDayUsed = Math.max(lastDayUsed, startDay);
        lastEndTime = formatMinutesToTime(startMinute);
        continue;
      }

      let remaining = durationMinutes;
      let endDay = startDay;
      let endMinute = startMinute;

      while (remaining > 0) {
        advanceToNextAvailableSegment();
        const seg = dailySegments[segIdx];
        const avail = seg.end - cursor;
        if (remaining <= avail) {
          cursor += remaining;
          endDay = day;
          endMinute = cursor;
          remaining = 0;
        } else {
          remaining -= avail;
          cursor = seg.end;
        }
      }

      const crossesLunch =
        endDay === startDay && startMinute < lunchStartMin && endMinute > lunchStartMin;
      const crossesRefereeBreak =
        endDay === startDay &&
        refBreakStartMin >= 0 &&
        refBreakEndMin > refBreakStartMin &&
        startMinute < refBreakEndMin &&
        endMinute > refBreakStartMin;

      const endLabel =
        endDay > startDay
          ? `${formatMinutesToTime(endMinute)} (N${endDay})`
          : formatMinutesToTime(endMinute);

      scheduledByContentId.set(String(c.id), {
        contentId: c.id,
        contentName: c.name,
        category: c.category,
        mat,
        participantCount,
        matchCount,
        minutesPerMatch,
        durationMinutes,
        dayNumber: startDay,
        startTime: formatMinutesToTime(startMinute),
        endTime: endLabel,
        crossesLunch,
        crossesRefereeBreak,
        overflowsConfiguredDays: endDay > config.numDays,
      });

      lastDayUsed = Math.max(lastDayUsed, endDay);
      lastEndTime = formatMinutesToTime(endMinute);
    }

    if (matContents.length > 0 || ['Thảm 1', 'Thảm 2', 'Thảm 3'].includes(mat)) {
      matSummaries.push({
        mat,
        contentsCount: matContents.length,
        totalMatches: matTotalMatches,
        totalMinutes: matTotalMinutes,
        lastDayUsed,
        lastEndTime,
      });
    }
  }

  const items = contents
    .map((c) => scheduledByContentId.get(String(c.id)))
    .filter((item): item is ScheduledContentItem => Boolean(item));

  const totalMatches = items.reduce((s, i) => s + i.matchCount, 0);
  const totalContentMinutes = items.reduce((s, i) => s + i.durationMinutes, 0);
  const longestMatMinutes = matSummaries.reduce((m, s) => Math.max(m, s.totalMinutes), 0);
  const requiredDays = Math.max(
    1,
    matSummaries.reduce((m, s) => Math.max(m, s.lastDayUsed), 0)
  );
  const fitsWithinConfiguredDays = items.every((i) => !i.overflowsConfiguredDays);

  return {
    config,
    items,
    matSummaries,
    totalMatches,
    totalContentMinutes,
    longestMatMinutes,
    requiredDays,
    fitsWithinConfiguredDays,
    dailyCapacityMinutes,
  };
}

// =============================================================================
// ROLE ACCESS & SECRETARY RESTRICTIONS
// =============================================================================

export const SECRETARY_SHARED_ALLOWED_TABS: TabKey[] = [
  'contents-list',
  '3',
  'bracket-detail',
  'scoreboard',
];

export const SECRETARY_ROLE_ALLOWED_TABS: TabKey[] = [
  'contents-list',
  '3',
  'bracket-detail',
  'scoreboard',
  '5',
  '6',
];

export function isSecretaryReadOnly(
  role: UserRole | null,
  shareMode?: ShareMode
): boolean {
  return role === 'secretary' || shareMode === 'secretary_only';
}

export function getAllowedTabsForRole(
  role: UserRole | null,
  shareMode?: ShareMode
): Set<TabKey> | null {
  if (shareMode === 'secretary_only') {
    return new Set<TabKey>(SECRETARY_SHARED_ALLOWED_TABS);
  }
  if (role === 'secretary') {
    return new Set<TabKey>(SECRETARY_ROLE_ALLOWED_TABS);
  }
  return null;
}

export function canRoleAccessTab(
  role: UserRole | null,
  shareMode: ShareMode | undefined,
  tab: TabKey
): boolean {
  const allowed = getAllowedTabsForRole(role, shareMode);
  if (!allowed) return true;
  return allowed.has(tab);
}

// =============================================================================
// SERVER SYNC HELPERS (SECRETARY <-> HOST SERVER)
// =============================================================================

export function resolveServerBaseUrl(rawInput?: string, fallbackOrigin = ''): string {
  const trimmed = String(rawInput || '').trim().replace(/\/+$/, '');
  if (!trimmed) return fallbackOrigin.replace(/\/+$/, '');
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  // Host with optional port (e.g. "192.168.1.15" or "192.168.1.15:3000" or "localhost:3000")
  if (trimmed.includes(':')) {
    return `http://${trimmed}`;
  }
  return `http://${trimmed}:3000`;
}

export function applyServerSyncToLocal(
  serverData: unknown,
  preserveSecretaryLock: boolean
): AppData {
  const normalized = normalizeAppData(serverData);
  return {
    ...normalized,
    shareMode: preserveSecretaryLock ? 'secretary_only' : normalized.shareMode,
  };
}

function hasMatchScoringProgress(m?: BracketMatch | null): boolean {
  if (!m) return false;
  return Boolean(
    m.winner ||
      m.scoreAka > 0 ||
      m.scoreAo > 0 ||
      m.teamScoreAka > 0 ||
      m.teamScoreAo > 0 ||
      m.senshuAka ||
      m.senshuAo ||
      (m.penaltiesAka && m.penaltiesAka.length > 0) ||
      (m.penaltiesAo && m.penaltiesAo.length > 0) ||
      m.kataAkaName ||
      m.kataAoName
  );
}

export function mergeSecretaryScoresToServer(
  serverRaw: AppData | null,
  secretaryRaw: AppData
): AppData {
  const localNorm = normalizeAppData(secretaryRaw);
  if (!serverRaw || !hasMeaningfulData(serverRaw)) {
    return {
      ...structuredClone(localNorm),
      shareMode: 'full',
      updatedAt: new Date().toISOString(),
    };
  }

  const serverNorm = normalizeAppData(serverRaw);
  const localBracketMap = new Map<string, BracketData>();
  for (const b of localNorm.matches) {
    localBracketMap.set(b.content, b);
  }

  const mergedMatches: BracketData[] = serverNorm.matches.map((srvBracket) => {
    const locBracket = localBracketMap.get(srvBracket.content);
    if (!locBracket) return srvBracket;
    localBracketMap.delete(srvBracket.content);

    const locMatchMap = new Map<string, BracketMatch>();
    for (const round of locBracket.rounds || []) {
      for (const m of round) {
        locMatchMap.set(m.id, m);
      }
    }

    const mergedRounds = (srvBracket.rounds || []).map((round) =>
      round.map((srvMatch) => {
        const locMatch = locMatchMap.get(srvMatch.id);
        if (!locMatch) return srvMatch;
        if (locMatch.winner && !srvMatch.winner) return locMatch;
        if (!srvMatch.winner && hasMatchScoringProgress(locMatch)) return locMatch;
        if (locMatch.winner && srvMatch.winner) return locMatch;
        return srvMatch;
      })
    );

    return {
      ...srvBracket,
      rounds: mergedRounds,
    };
  });

  // Include any brackets present only in local
  for (const extraBracket of localBracketMap.values()) {
    mergedMatches.push(extraBracket);
  }

  const resultMap = new Map<string, MedalResult>();
  for (const r of serverNorm.results) {
    resultMap.set(r.contentName, r);
  }
  for (const r of localNorm.results) {
    resultMap.set(r.contentName, r);
  }

  return {
    ...serverNorm,
    shareMode: 'full',
    matches: mergedMatches,
    results: Array.from(resultMap.values()),
    updatedAt: new Date().toISOString(),
    version: Math.max(serverNorm.version || 1, localNorm.version || 1) + 1,
  };
}



