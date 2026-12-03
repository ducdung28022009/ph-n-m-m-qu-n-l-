import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyServerSyncToLocal,
  checkAthleteAgeEligibility,
  checkAthleteGenderEligibility,
  computeDataHash,
  computeGenderStats,
  computeMedalTable,
  computeTournamentGenderTotals,
  computeTournamentSchedule,
  createDefaultAppData,
  createSecretaryShareData,
  createSnapshotRecord,
  findAgeViolationsForAthletes,
  findGenderViolationsForAthletes,
  formatContentBirthYearLabel,
  generateDatasportDraws,
  normalizeGender,
  resolveContentGender,
  getCompletedContentNamesForDate,
  getContentRoster,
  getInternationalBracketSeedOrder,
  getLocalDateKey,
  mergeSecretaryScoresToServer,
  normalizeAppData,
  partitionContentsForDraw,
  promoteMatchWinner,
  pruneSnapshots,
  redrawDatasportDraws,
  resolveContentMinBirthYear,
  resolveServerBaseUrl,
  saveDailyCompletedResults,
  swapRoundOneParticipants,
  isSecretaryReadOnly,
  getAllowedTabsForRole,
  canRoleAccessTab,
} from './tournamentLogic';
import { parseContentsFromExcelWithValidation } from './exportHelpers';
import * as XLSX from 'xlsx';
import { collectProjectZipEntries, buildZipBuffer } from '../../serverZip';

test('normalizeAppData fills missing arrays safely', () => {
  const normalized = normalizeAppData({ tournamentTitle: 'GIẢI MÙA XUÂN' });
  assert.equal(normalized.tournamentTitle, 'GIẢI MÙA XUÂN');
  assert.deepEqual(normalized.contents, []);
  assert.deepEqual(normalized.athletes, []);
  assert.deepEqual(normalized.teams, []);
  assert.deepEqual(normalized.matches, []);
  assert.deepEqual(normalized.results, []);
});

test('getInternationalBracketSeedOrder produces exact WKF/Sportdata positions', () => {
  assert.deepEqual(getInternationalBracketSeedOrder(4), [1, 4, 3, 2]);
  assert.deepEqual(getInternationalBracketSeedOrder(8), [1, 8, 5, 4, 3, 6, 7, 2]);
  assert.deepEqual(
    getInternationalBracketSeedOrder(16),
    [1, 16, 9, 8, 5, 12, 13, 4, 3, 14, 11, 6, 7, 10, 15, 2]
  );
});

test('generateDatasportDraws places seeds apart and auto-advances byes for 3 athletes', () => {
  const athletes = [
    { id: 1, name: 'VĐV 1', club: 'CLB A', isSeed: true },
    { id: 2, name: 'VĐV 2', club: 'CLB B', isSeed: true },
    { id: 3, name: 'VĐV 3', club: 'CLB C', isSeed: false },
  ];
  const draw = generateDatasportDraws(athletes, () => 0.1);
  assert.equal(draw.rounds.length, 2);
  assert.equal(draw.rounds[0].length, 2);
  assert.equal(draw.rounds[1].length, 1);

  // Two unranked seeds sit in opposite halves (slot 0 and slot 3)
  const topSeedName = draw.rounds[0][0].aka.name;
  const bottomSeedName = draw.rounds[0][1].ao.name;
  assert.deepEqual(new Set([topSeedName, bottomSeedName]), new Set(['VĐV 1', 'VĐV 2']));

  // Top seed (slot 0) gets the Bye in match 0 and auto-promotes to final AKA
  assert.equal(draw.rounds[0][0].isBye, true);
  assert.equal(draw.rounds[0][0].winner?.name, topSeedName);
  assert.equal(draw.rounds[1][0].aka.name, topSeedName);
});

test('generateDatasportDraws assigns Byes first to Seed #1 & Seed #2 in 6-athlete draw (size 8)', () => {
  const athletes = [
    { id: 1, name: 'Seed One', club: 'CLB 1', isSeed: true, seedRank: 1 },
    { id: 2, name: 'Seed Two', club: 'CLB 2', isSeed: true, seedRank: 2 },
    { id: 3, name: 'U1', club: 'CLB 3', isSeed: false },
    { id: 4, name: 'U2', club: 'CLB 4', isSeed: false },
    { id: 5, name: 'U3', club: 'CLB 5', isSeed: false },
    { id: 6, name: 'U4', club: 'CLB 6', isSeed: false },
  ];
  const draw = generateDatasportDraws(athletes, () => 0.35);
  assert.equal(draw.rounds.length, 3); // Tứ Kết -> Bán Kết -> Chung Kết
  assert.equal(draw.rounds[0].length, 4);

  // Pool A Match 1: Seed #1 (AKA) vs BYE
  assert.equal(draw.rounds[0][0].aka.name, 'Seed One');
  assert.equal(draw.rounds[0][0].isBye, true);
  assert.equal(draw.rounds[0][0].ao.isBye, true);
  assert.equal(draw.rounds[1][0].aka.name, 'Seed One');

  // Pool B Match 4: BYE vs Seed #2 (AO)
  assert.equal(draw.rounds[0][3].ao.name, 'Seed Two');
  assert.equal(draw.rounds[0][3].isBye, true);
  assert.equal(draw.rounds[0][3].aka.isBye, true);
  assert.equal(draw.rounds[1][1].ao.name, 'Seed Two');

  // Middle matches (M2 and M3) are real matches without Byes
  assert.equal(draw.rounds[0][1].isBye, false);
  assert.equal(draw.rounds[0][2].isBye, false);
});

test('generateDatasportDraws places 4 ranked seeds in WKF quarters and gives all 4 Byes in 10-athlete draw', () => {
  const athletes = [
    { id: 1, name: 'S1', club: 'C1', isSeed: true, seedRank: 1 },
    { id: 2, name: 'S2', club: 'C2', isSeed: true, seedRank: 2 },
    { id: 3, name: 'S3', club: 'C3', isSeed: true, seedRank: 3 },
    { id: 4, name: 'S4', club: 'C4', isSeed: true, seedRank: 4 },
    ...Array.from({ length: 6 }, (_, i) => ({
      id: 10 + i,
      name: `Ath ${i + 1}`,
      club: `D${i + 1}`,
      isSeed: false,
    })),
  ];
  const draw = generateDatasportDraws(athletes, () => 0.42);
  assert.equal(draw.rounds.length, 4); // Vòng 1/8 -> Tứ Kết -> Bán Kết -> Chung Kết
  const r1 = draw.rounds[0];
  assert.equal(r1.length, 8);

  // Seeds 1..4 in distinct quarters and all 4 receive Byes (auto-advance to Quarterfinals)
  assert.equal(r1[0].aka.name, 'S1');
  assert.equal(r1[0].isBye, true);
  assert.equal(r1[3].ao.name, 'S4');
  assert.equal(r1[3].isBye, true);
  assert.equal(r1[4].aka.name, 'S3');
  assert.equal(r1[4].isBye, true);
  assert.equal(r1[7].ao.name, 'S2');
  assert.equal(r1[7].isBye, true);

  // Quarterfinal auto-promoted positions: S1 top of QF1, S4 bottom of QF2, S3 top of QF3, S2 bottom of QF4
  const qf = draw.rounds[1];
  assert.equal(qf[0].aka.name, 'S1');
  assert.equal(qf[1].ao.name, 'S4');
  assert.equal(qf[2].aka.name, 'S3');
  assert.equal(qf[3].ao.name, 'S2');
});

test('generateDatasportDraws separates same-club athletes into opposite branches (even with seeds)', () => {
  // 6 athletes across 3 clubs (2 per club), including Seed #1 from ĐOÀN A and Seed #2 from ĐOÀN B
  const athletes = [
    { id: 1, name: 'A1', club: 'ĐOÀN A', isSeed: true, seedRank: 1 },
    { id: 2, name: 'B1', club: 'ĐOÀN B', isSeed: true, seedRank: 2 },
    { id: 3, name: 'A2', club: 'ĐOÀN A', isSeed: false },
    { id: 4, name: 'B2', club: 'ĐOÀN B', isSeed: false },
    { id: 5, name: 'C1', club: 'ĐOÀN C', isSeed: false },
    { id: 6, name: 'C2', club: 'ĐOÀN C', isSeed: false },
  ];

  for (const seedVal of [0.05, 0.25, 0.55, 0.85]) {
    const draw = generateDatasportDraws(athletes, () => seedVal);
    const r1 = draw.rounds[0];
    const half = r1.length / 2;

    const getClubsInMatches = (matches: typeof r1) => {
      const clubs: string[] = [];
      matches.forEach((m) => {
        if (!m.aka.isBye && m.aka.club) clubs.push(m.aka.club);
        if (!m.ao.isBye && m.ao.club) clubs.push(m.ao.club);
      });
      return clubs;
    };

    const poolAClubs = getClubsInMatches(r1.slice(0, half));
    const poolBClubs = getClubsInMatches(r1.slice(half));

    // Equal 3 vs 3 split across the two branches
    assert.equal(poolAClubs.length, 3);
    assert.equal(poolBClubs.length, 3);

    // Zero duplicate clubs inside Pool A or inside Pool B
    assert.equal(new Set(poolAClubs).size, 3);
    assert.equal(new Set(poolBClubs).size, 3);
  }
});

test('generateDatasportDraws splits participants evenly across Pool A and Pool B for sizes 3..16', () => {
  const twoDraw = generateDatasportDraws(
    [
      { id: 1, name: 'VĐV 1', club: 'CLB 1', isSeed: false },
      { id: 2, name: 'VĐV 2', club: 'CLB 2', isSeed: false },
    ],
    () => 0.37
  );
  assert.equal(twoDraw.rounds.length, 1);
  assert.equal(twoDraw.rounds[0].length, 1);
  assert.ok(twoDraw.rounds[0][0].aka.name && twoDraw.rounds[0][0].ao.name);

  for (let count = 3; count <= 16; count++) {
    const athletes = Array.from({ length: count }, (_, idx) => ({
      id: idx + 1,
      name: `VĐV ${idx + 1}`,
      club: `CLB ${(idx % 4) + 1}`,
      isSeed: false,
    }));
    const draw = generateDatasportDraws(athletes, () => 0.37);
    const r1 = draw.rounds[0];
    const half = r1.length / 2;
    const countReal = (matches: typeof r1) =>
      matches.reduce(
        (acc, m) => acc + (m.aka.isBye ? 0 : 1) + (m.ao.isBye ? 0 : 1),
        0
      );
    const countA = countReal(r1.slice(0, half));
    const countB = countReal(r1.slice(half));
    assert.equal(countA + countB, count);
    assert.ok(Math.abs(countA - countB) <= 1, `Imbalanced for count=${count}: ${countA} vs ${countB}`);
  }
});

test('promoteMatchWinner advances through rounds and assigns gold, silver, and 2 bronzes on final', () => {
  const athletes = [
    { id: 1, name: 'A1', club: 'CLB 1', isSeed: false },
    { id: 2, name: 'A2', club: 'CLB 2', isSeed: false },
    { id: 3, name: 'A3', club: 'CLB 3', isSeed: false },
    { id: 4, name: 'A4', club: 'CLB 4', isSeed: false },
  ];
  const draw = generateDatasportDraws(athletes, () => 0.2);
  const bracket = { content: 'Kumite -60kg', mat: 'Thảm 1', rounds: draw.rounds };

  const semi1 = bracket.rounds[0][0];
  const semi2 = bracket.rounds[0][1];

  const afterSemi1 = promoteMatchWinner([bracket], [], semi1.id, semi1.aka);
  assert.equal(afterSemi1.results.length, 0);

  const afterSemi2 = promoteMatchWinner(
    afterSemi1.matches,
    afterSemi1.results,
    semi2.id,
    semi2.ao
  );
  assert.equal(afterSemi2.results.length, 0);

  const finalMatch = afterSemi2.matches[0].rounds[1][0];
  assert.equal(finalMatch.aka.name, semi1.aka.name);
  assert.equal(finalMatch.ao.name, semi2.ao.name);

  const afterFinal = promoteMatchWinner(
    afterSemi2.matches,
    afterSemi2.results,
    finalMatch.id,
    finalMatch.aka
  );
  assert.equal(afterFinal.results.length, 1);
  assert.equal(afterFinal.results[0].gold?.name, semi1.aka.name);
  assert.equal(afterFinal.results[0].silver?.name, semi2.ao.name);
  assert.equal(afterFinal.results[0].bronzes?.length, 2);
});

test('computeMedalTable and computeGenderStats aggregate correctly', () => {
  const data = createDefaultAppData('TEST');
  data.athletes = [
    { id: 1, name: 'A', dob: '2005', gender: 'Nam', weight: '60', content: 'C1', club: 'ĐOÀN A', isSeed: false },
    { id: 2, name: 'B', dob: '2006', gender: 'Nữ', weight: '50', content: 'C2', club: 'ĐOÀN A', isSeed: false },
    { id: 3, name: 'C', dob: '2004', gender: 'Nam', weight: '65', content: 'C1', club: 'ĐOÀN B', isSeed: false },
  ];
  data.results = [
    {
      contentName: 'C1',
      gold: data.athletes[0],
      silver: data.athletes[2],
      bronzes: [],
    },
  ];

  const medals = computeMedalTable(data);
  assert.equal(medals[0].unit, 'ĐOÀN A');
  assert.equal(medals[0].gold, 1);
  assert.equal(medals[1].unit, 'ĐOÀN B');
  assert.equal(medals[1].silver, 1);

  const genderStats = computeGenderStats(data.athletes);
  assert.equal(genderStats.length, 2);
  assert.equal(genderStats[0].club, 'ĐOÀN A');
  assert.equal(genderStats[0].male, 1);
  assert.equal(genderStats[0].female, 1);
  assert.equal(genderStats[0].total, 2);
});

test('computeDataHash and pruneSnapshots behave deterministically', () => {
  const d1 = createDefaultAppData('G1');
  const d2 = createDefaultAppData('G1');
  assert.equal(computeDataHash(d1), computeDataHash(d2));

  d2.contents.push({ id: 1, name: 'Kumite 60kg', category: 'Kumite cá nhân', mat: 'Thảm 1' });
  assert.notEqual(computeDataHash(d1), computeDataHash(d2));

  const snaps = Array.from({ length: 5 }, (_, idx) => {
    const s = createSnapshotRecord(d2, `Step ${idx}`);
    s.createdAt = new Date(1700000000000 + idx * 1000).toISOString();
    return s;
  });
  const pruned = pruneSnapshots(snaps, 3);
  assert.equal(pruned.length, 3);
  assert.equal(pruned[0].reason, 'Step 4');
});

test('redrawDatasportDraws rearranges all movable participants while keeping 2-branch split and club separation', () => {
  const athletes = [
    { id: 1, name: 'A1', club: 'CLB A', isSeed: false },
    { id: 2, name: 'A2', club: 'CLB A', isSeed: false },
    { id: 3, name: 'B1', club: 'CLB B', isSeed: false },
    { id: 4, name: 'B2', club: 'CLB B', isSeed: false },
    { id: 5, name: 'C1', club: 'CLB C', isSeed: false },
    { id: 6, name: 'C2', club: 'CLB C', isSeed: false },
    { id: 7, name: 'D1', club: 'CLB D', isSeed: false },
    { id: 8, name: 'D2', club: 'CLB D', isSeed: false },
  ];

  // Deterministic PRNG for repeatable test
  let state = 1234567;
  const rng = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };

  const firstDraw = generateDatasportDraws(athletes, rng);
  const secondDraw = redrawDatasportDraws(athletes, firstDraw, rng);

  const extractSlots = (d: typeof firstDraw) =>
    d.rounds[0].flatMap((m) => [m.aka.id, m.ao.id]);

  const s1 = extractSlots(firstDraw);
  const s2 = extractSlots(secondDraw);
  assert.equal(s1.length, 8);
  assert.equal(s2.length, 8);

  // Every single movable slot changed position on redraw
  for (let i = 0; i < 8; i++) {
    assert.notEqual(s2[i], s1[i], `Slot ${i} should move on redraw`);
  }

  // Same-club separation & equal 4 vs 4 branch split preserved
  const half = secondDraw.rounds[0].length / 2;
  const poolAClubs = secondDraw.rounds[0]
    .slice(0, half)
    .flatMap((m) => [m.aka.club, m.ao.club]);
  const poolBClubs = secondDraw.rounds[0]
    .slice(half)
    .flatMap((m) => [m.aka.club, m.ao.club]);
  assert.equal(new Set(poolAClubs).size, 4);
  assert.equal(new Set(poolBClubs).size, 4);

  // Zero same-club Round 1 clashes even when >2 athletes share a club
  const largeClubAthletes = [
    { id: 1, name: 'X1', club: 'CLB X', isSeed: false },
    { id: 2, name: 'X2', club: 'CLB X', isSeed: false },
    { id: 3, name: 'X3', club: 'CLB X', isSeed: false },
    { id: 4, name: 'X4', club: 'CLB X', isSeed: false },
    { id: 5, name: 'Y1', club: 'CLB Y', isSeed: false },
    { id: 6, name: 'Y2', club: 'CLB Y', isSeed: false },
    { id: 7, name: 'Z1', club: 'CLB Z', isSeed: false },
    { id: 8, name: 'W1', club: 'CLB W', isSeed: false },
  ];
  const draw8 = generateDatasportDraws(largeClubAthletes, rng);
  for (const m of draw8.rounds[0]) {
    assert.notEqual(m.aka.club, m.ao.club, 'Round 1 opponents must not share a club');
  }
});

test('swapRoundOneParticipants swaps Round 1 slots and updates BYE promotions cleanly', () => {
  const athletes = [
    { id: 1, name: 'VĐV 1', club: 'CLB A', isSeed: true, seedRank: 1 },
    { id: 2, name: 'VĐV 2', club: 'CLB B', isSeed: false },
    { id: 3, name: 'VĐV 3', club: 'CLB C', isSeed: false },
  ];
  const draw = generateDatasportDraws(athletes, () => 0.1);
  const bracket = { content: 'Kumite 60kg', mat: 'Thảm 1', rounds: draw.rounds };
  // Match 0: VĐV 1 vs BYE (auto-promotes VĐV 1 to Final AKA)
  // Match 1: VĐV 2 vs VĐV 3
  assert.equal(bracket.rounds[0][0].isBye, true);
  assert.equal(bracket.rounds[1][0].aka.name, 'VĐV 1');

  const swapped = swapRoundOneParticipants(
    bracket,
    { matchIdx: 0, faction: 'ao' }, // BYE slot
    { matchIdx: 1, faction: 'aka' } // VĐV in Match 1 AKA
  );

  // Match 0 is now a real match (no longer BYE), Final AKA cleared
  assert.equal(swapped.rounds[0][0].isBye, false);
  assert.equal(swapped.rounds[0][0].winner, null);
  assert.equal(swapped.rounds[1][0].aka.name, '');

  // Match 1 now has a BYE and auto-promotes its remaining athlete to Final AO
  assert.equal(swapped.rounds[0][1].isBye, true);
  assert.ok(swapped.rounds[0][1].winner?.name);
  assert.equal(swapped.rounds[1][0].ao.name, swapped.rounds[0][1].winner?.name);
});

test('computeTournamentGenderTotals aggregates male, female, total athletes and clubs', () => {
  const totals = computeTournamentGenderTotals([
    { id: 1, name: 'A', dob: '2004', gender: 'Nam ', weight: '60', content: 'C1', club: 'ĐOÀN A', isSeed: false },
    { id: 2, name: 'B', dob: '2005', gender: 'Nữ', weight: '50', content: 'C2', club: 'ĐOÀN A', isSeed: false },
    { id: 3, name: 'C', dob: '2003', gender: 'Nam', weight: '65', content: 'C1', club: 'ĐOÀN B', isSeed: false },
    { id: 4, name: 'D', dob: '2006', gender: 'Nữ', weight: '55', content: 'C2', club: 'ĐOÀN C', isSeed: false },
  ]);
  assert.deepEqual(totals, {
    totalMale: 2,
    totalFemale: 2,
    totalAthletes: 4,
    totalClubs: 3,
  });
});

test('partitionContentsForDraw blocks contents with fewer than 3 athletes or teams', () => {
  const contents = [
    { id: 1, name: 'Kumite Nam -60kg', category: 'Kumite Cá Nhân', mat: 'Thảm 1' },
    { id: 2, name: 'Kumite Nữ -50kg', category: 'Kumite Cá Nhân', mat: 'Thảm 2' },
    { id: 3, name: 'Kata Đồng Đội Nam', category: 'Kata Đồng Đội', mat: 'Thảm 1' },
    { id: 4, name: 'Kumite Nam -75kg', category: 'Kumite Cá Nhân', mat: 'Thảm 3' },
  ];
  const athletes = [
    { id: 1, name: 'A1', dob: '2004', gender: 'Nam', weight: '60', content: 'Kumite Nam -60kg', club: 'CLB A', isSeed: false },
    { id: 2, name: 'A2', dob: '2004', gender: 'Nam', weight: '60', content: 'Kumite Nam -60kg', club: 'CLB B', isSeed: false },
    { id: 3, name: 'A3', dob: '2004', gender: 'Nam', weight: '60', content: 'Kumite Nam -60kg', club: 'CLB C', isSeed: false },
    { id: 4, name: 'B1', dob: '2005', gender: 'Nữ', weight: '50', content: 'Kumite Nữ -50kg', club: 'CLB A', isSeed: false },
    { id: 5, name: 'B2', dob: '2005', gender: 'Nữ', weight: '50', content: 'Kumite Nữ -50kg', club: 'CLB B', isSeed: false },
  ];
  const teams = [
    { id: 10, unit: 'ĐỘI 1', content: 'Kata Đồng Đội Nam', mainMembers: ['X', 'Y', 'Z'], subMembers: [], isSeed: false },
  ];

  const all = partitionContentsForDraw(contents, athletes, teams);
  assert.equal(all.eligible.length, 1);
  assert.equal(all.eligible[0].content.name, 'Kumite Nam -60kg');
  assert.equal(all.insufficient.length, 3);
  assert.deepEqual(
    all.insufficient.map((i) => ({
      name: i.contentName,
      count: i.currentCount,
      minRequired: i.minRequired,
      isTeam: i.isTeam,
    })),
    [
      { name: 'Kumite Nữ -50kg', count: 2, minRequired: 3, isTeam: false },
      { name: 'Kata Đồng Đội Nam', count: 1, minRequired: 3, isTeam: true },
      { name: 'Kumite Nam -75kg', count: 0, minRequired: 3, isTeam: false },
    ]
  );

  const filtered = partitionContentsForDraw(contents, athletes, teams, ['Kumite Nữ -50kg', 'Kumite Nam -60kg']);
  assert.equal(filtered.eligible.length, 1);
  assert.equal(filtered.insufficient.length, 1);
  assert.equal(filtered.insufficient[0].contentName, 'Kumite Nữ -50kg');
});

test('getContentRoster returns matching athletes or teams for a given content', () => {
  const athContent = { id: 1, name: 'Kumite Nam -60kg', category: 'Kumite Cá Nhân', mat: 'Thảm 1' };
  const teamContent = { id: 2, name: 'Kata Đồng Đội Nam', category: 'Kata Đồng Đội', mat: 'Thảm 2' };
  const athletes = [
    { id: 1, name: 'A1', dob: '2004', gender: 'Nam', weight: '60', content: 'Kumite Nam -60kg', club: 'CLB A', isSeed: false },
    { id: 2, name: 'A2', dob: '2005', gender: 'Nam', weight: '60', content: 'Kumite Nam -60kg', club: 'CLB B', isSeed: false },
    { id: 3, name: 'B1', dob: '2005', gender: 'Nữ', weight: '50', content: 'Kumite Nữ -50kg', club: 'CLB A', isSeed: false },
  ];
  const teams = [
    { id: 10, unit: 'ĐỘI HÀ NỘI', content: 'Kata Đồng Đội Nam', mainMembers: ['X', 'Y', 'Z'], subMembers: [], isSeed: false },
  ];

  const indRoster = getContentRoster(athContent, athletes, teams);
  assert.equal(indRoster.isTeam, false);
  assert.equal(indRoster.totalCount, 2);
  assert.deepEqual(indRoster.athletes.map((a) => a.name), ['A1', 'A2']);

  const tmRoster = getContentRoster(teamContent, athletes, teams);
  assert.equal(tmRoster.isTeam, true);
  assert.equal(tmRoster.totalCount, 1);
  assert.deepEqual(tmRoster.teams.map((t) => t.unit), ['ĐỘI HÀ NỘI']);
});

test('saveDailyCompletedResults and getCompletedContentNamesForDate filter competed contents by date', () => {
  const today = getLocalDateKey();
  const res1 = saveDailyCompletedResults(
    [
      { contentName: 'Kumite Nam -60kg', gold: { id: 1, name: 'VĐV A' }, silver: { id: 2, name: 'VĐV B' }, bronzes: [], completedDate: '2026-12-01' },
    ],
    ['Kata Nữ Cá Nhân'],
    today
  );
  assert.deepEqual(getCompletedContentNamesForDate(res1, '2026-12-01'), ['Kumite Nam -60kg']);
  assert.deepEqual(getCompletedContentNamesForDate(res1, today), ['Kata Nữ Cá Nhân']);

  const res2 = saveDailyCompletedResults(res1, ['Kumite Nam -60kg', 'Kumite Đồng Đội Nam'], today);
  assert.deepEqual(
    getCompletedContentNamesForDate(res2, today),
    ['Kumite Nam -60kg', 'Kata Nữ Cá Nhân', 'Kumite Đồng Đội Nam']
  );
  assert.deepEqual(getCompletedContentNamesForDate(res2, '2026-12-01'), []);
});

test('createSecretaryShareData stamps secretary_only shareMode and normalizeAppData preserves it', () => {
  const base = createDefaultAppData('GIẢI MỞ RỘNG');
  assert.equal(base.shareMode, 'full');
  const shared = createSecretaryShareData(base);
  assert.equal(shared.shareMode, 'secretary_only');
  const normalizedShared = normalizeAppData(JSON.parse(JSON.stringify(shared)));
  assert.equal(normalizedShared.shareMode, 'secretary_only');
  const normalizedNormal = normalizeAppData({ tournamentTitle: 'ABC' });
  assert.equal(normalizedNormal.shareMode, 'full');
});

test('checkAthleteAgeEligibility and findAgeViolationsForAthletes validate birth year against ageLimit', () => {
  const refYear = 2026;
  // Unrestricted content (null or 0): any valid or missing DOB allowed
  assert.equal(checkAthleteAgeEligibility('1995', null, refYear).valid, true);
  assert.equal(checkAthleteAgeEligibility('', 0, refYear).valid, true);

  // U15 (age <= 15): born 2011 -> age 15 (passes), born 2013 -> age 13 (passes), born 2010 -> age 16 (fails)
  assert.equal(checkAthleteAgeEligibility('2011', 15, refYear).valid, true);
  assert.equal(checkAthleteAgeEligibility('15/06/2013', 15, refYear).valid, true);
  const overAge = checkAthleteAgeEligibility('2010', 15, refYear);
  assert.equal(overAge.valid, false);
  assert.equal(overAge.age, 16);
  assert.ok(overAge.reason?.includes('vượt quá'));

  const missingDob = checkAthleteAgeEligibility('', 15, refYear);
  assert.equal(missingDob.valid, false);

  const violations = findAgeViolationsForAthletes(
    [
      { id: 1, name: 'U15 Nam', category: 'Kumite cá nhân', mat: 'Thảm 1', ageLimit: 15 },
      { id: 2, name: 'Mở rộng', category: 'Kata cá nhân', mat: 'Thảm 1', ageLimit: null },
    ],
    [
      { id: 10, name: 'A', dob: '2012', gender: 'Nam', weight: '50', content: 'U15 Nam', club: 'C1', isSeed: false },
      { id: 11, name: 'B', dob: '2009', gender: 'Nam', weight: '50', content: 'U15 Nam', club: 'C2', isSeed: false },
      { id: 12, name: 'C', dob: '1999', gender: 'Nam', weight: '60', content: 'Mở rộng', club: 'C1', isSeed: false },
    ],
    refYear
  );
  assert.equal(violations.length, 1);
  assert.equal(violations[0].athlete.name, 'B');
  assert.equal(violations[0].age, 17);
});

test('computeTournamentSchedule calculates content durations, breaks, and multi-day overflow', () => {
  const contents = [
    { id: 1, name: 'ND 1', category: 'Kumite cá nhân', mat: 'Thảm 1', minutesPerMatch: 10 },
    { id: 2, name: 'ND 2', category: 'Kumite cá nhân', mat: 'Thảm 1', minutesPerMatch: 10 },
    { id: 3, name: 'ND 3', category: 'Kata cá nhân', mat: 'Thảm 2' }, // uses default 5m
  ];
  const athletes = [
    // ND 1: 11 athletes -> 10 matches * 10m = 100m
    ...Array.from({ length: 11 }, (_, i) => ({
      id: i + 1, name: `A${i}`, dob: '2008', gender: 'Nam', weight: '55', content: 'ND 1', club: `C${i}`, isSeed: false,
    })),
    // ND 2: 9 athletes -> 8 matches * 10m = 80m
    ...Array.from({ length: 9 }, (_, i) => ({
      id: 100 + i, name: `B${i}`, dob: '2008', gender: 'Nam', weight: '60', content: 'ND 2', club: `C${i}`, isSeed: false,
    })),
    // ND 3: 5 athletes -> 4 matches * 5m = 20m
    ...Array.from({ length: 5 }, (_, i) => ({
      id: 200 + i, name: `K${i}`, dob: '2008', gender: 'Nữ', weight: '50', content: 'ND 3', club: `C${i}`, isSeed: false,
    })),
  ];

  // Morning: 08:00-11:30 (210m) minus 30m referee break at 09:00 = 180m morning; Afternoon: 13:30-14:00 (30m)
  // Wait let's test crossing referee break cleanly:
  // Morning 08:00 -> 09:00 (60m), Ref break 09:00 -> 09:15 (15m), Morning cont 09:15 -> 11:30 (135m), Lunch 11:30 -> 13:30, Afternoon 13:30 -> 17:00
  const sched = computeTournamentSchedule(contents, athletes, [], [], {
    defaultMinutesPerMatch: 5,
    numDays: 1,
    morningStart: '08:00',
    refereeBreakStart: '09:00',
    refereeBreakMinutes: 15,
    lunchStart: '11:30',
    afternoonStart: '13:30',
    dayEnd: '17:00',
  });

  assert.equal(sched.totalMatches, 22);
  assert.equal(sched.totalContentMinutes, 200);
  assert.equal(sched.longestMatMinutes, 180);
  assert.equal(sched.requiredDays, 1);
  assert.equal(sched.fitsWithinConfiguredDays, true);

  // ND 1 starts at 08:00, uses 60m (08:00-09:00), skips 15m ref break, uses 40m (09:15-09:55)
  assert.equal(sched.items[0].durationMinutes, 100);
  assert.equal(sched.items[0].startTime, '08:00');
  assert.equal(sched.items[0].endTime, '09:55');
  assert.equal(sched.items[0].crossesRefereeBreak, true);

  // ND 2 starts at 09:55, ends at 11:15
  assert.equal(sched.items[1].startTime, '09:55');
  assert.equal(sched.items[1].endTime, '11:15');

  // ND 3 on Thảm 2 starts at 08:00, ends at 08:20
  assert.equal(sched.items[2].startTime, '08:00');
  assert.equal(sched.items[2].endTime, '08:20');

  // Overflow check when day is very short (08:00 -> 09:00 only, no afternoon, numDays: 1)
  const shortSched = computeTournamentSchedule(contents, athletes, [], [], {
    defaultMinutesPerMatch: 5,
    numDays: 1,
    morningStart: '08:00',
    refereeBreakStart: '09:00',
    refereeBreakMinutes: 0,
    lunchStart: '09:00',
    afternoonStart: '09:00',
    dayEnd: '09:00',
  });
  assert.equal(shortSched.fitsWithinConfiguredDays, false);
  assert.equal(shortSched.requiredDays, 3); // 180m / 60m per day = 3 days
});

test('secretary role and shared secretary files cannot access mat management or add athlete/content tabs', () => {
  assert.equal(isSecretaryReadOnly('btc', 'full'), false);
  assert.equal(isSecretaryReadOnly('secretary', 'full'), true);
  assert.equal(isSecretaryReadOnly('btc', 'secretary_only'), true);

  assert.equal(canRoleAccessTab('btc', 'full', '1'), true);
  assert.equal(canRoleAccessTab('btc', 'full', 'mat'), true);
  assert.equal(canRoleAccessTab('btc', 'full', '2'), true);

  // Regular secretary mode cannot view/use Settings (1), Mat Management (mat), or Athletes/Teams (2)
  assert.equal(canRoleAccessTab('secretary', 'full', '1'), false);
  assert.equal(canRoleAccessTab('secretary', 'full', 'mat'), false);
  assert.equal(canRoleAccessTab('secretary', 'full', '2'), false);
  assert.equal(canRoleAccessTab('secretary', 'full', 'contents-list'), true);
  assert.equal(canRoleAccessTab('secretary', 'full', '3'), true);
  assert.equal(canRoleAccessTab('secretary', 'full', 'scoreboard'), true);

  // Shared secretary_only file stays locked to list, bracket, and scoreboard
  const sharedAllowed = getAllowedTabsForRole('secretary', 'secretary_only');
  assert.ok(sharedAllowed);
  assert.equal(sharedAllowed.has('mat'), false);
  assert.equal(sharedAllowed.has('1'), false);
  assert.equal(sharedAllowed.has('2'), false);
  assert.equal(sharedAllowed.has('3'), true);
  assert.equal(sharedAllowed.has('scoreboard'), true);
});

test('minBirthYear age limits validate athlete birth years directly and keep legacy compatibility', () => {
  const refYear = 2026;
  const contentByYear = {
    id: 1,
    name: 'Kumite Nam 2011',
    category: 'Kumite cá nhân',
    mat: 'Thảm 1',
    minBirthYear: 2011,
  };
  const legacyContent = {
    id: 2,
    name: 'Kumite U15',
    category: 'Kumite cá nhân',
    mat: 'Thảm 1',
    ageLimit: 15,
  };

  assert.equal(resolveContentMinBirthYear(contentByYear, refYear), 2011);
  assert.equal(resolveContentMinBirthYear(legacyContent, refYear), 2011);
  assert.ok(formatContentBirthYearLabel(contentByYear, refYear).includes('2011'));

  assert.equal(checkAthleteAgeEligibility('2011', 2011, refYear).valid, true);
  assert.equal(checkAthleteAgeEligibility('2013', 2011, refYear).valid, true);
  const older = checkAthleteAgeEligibility('2010', 2011, refYear);
  assert.equal(older.valid, false);
  assert.ok(older.reason?.includes('2011'));

  const violations = findAgeViolationsForAthletes(
    [contentByYear],
    [
      { id: 1, name: 'Đạt', dob: '2012', gender: 'Nam', weight: '55', content: 'Kumite Nam 2011', club: 'CLB A', isSeed: false },
      { id: 2, name: 'Quá tuổi', dob: '2009', gender: 'Nam', weight: '55', content: 'Kumite Nam 2011', club: 'CLB B', isSeed: false },
    ],
    refYear
  );
  assert.equal(violations.length, 1);
  assert.equal(violations[0].athlete.name, 'Quá tuổi');
});

test('secretary server sync helpers preserve local lock and merge scores without locking server', () => {
  assert.equal(resolveServerBaseUrl('192.168.1.15', 'http://localhost:3000'), 'http://192.168.1.15:3000');
  assert.equal(resolveServerBaseUrl('http://192.168.1.20:3000/', 'http://localhost:3000'), 'http://192.168.1.20:3000');
  assert.equal(resolveServerBaseUrl('', 'http://localhost:3000'), 'http://localhost:3000');

  const serverData = createDefaultAppData('GIẢI TOÀN QUỐC');
  serverData.contents = [{ id: 1, name: 'ND 1', category: 'Kumite cá nhân', mat: 'Thảm 1', minBirthYear: 2011 }];
  serverData.athletes = [
    { id: 1, name: 'VĐV 1', dob: '2011', gender: 'Nam', weight: '55', content: 'ND 1', club: 'CLB A', isSeed: false },
    { id: 2, name: 'VĐV 2', dob: '2012', gender: 'Nam', weight: '55', content: 'ND 1', club: 'CLB B', isSeed: false },
    { id: 3, name: 'VĐV 3', dob: '2011', gender: 'Nam', weight: '55', content: 'ND 1', club: 'CLB C', isSeed: false },
  ];
  const draw = generateDatasportDraws(serverData.athletes, () => 0.1);
  serverData.matches = [{ content: 'ND 1', mat: 'Thảm 1', rounds: draw.rounds }];

  // Pulling server full data onto locked secretary client preserves secretary_only locally
  const pulled = applyServerSyncToLocal(serverData, true);
  assert.equal(pulled.shareMode, 'secretary_only');
  assert.equal(pulled.contents.length, 1);

  // Secretary scores final match and pushes to server
  const finalMatch = pulled.matches[0].rounds[pulled.matches[0].rounds.length - 1][0];
  finalMatch.scoreAka = 3;
  finalMatch.winner = finalMatch.aka;
  pulled.results = [
    { contentName: 'ND 1', gold: finalMatch.aka, silver: finalMatch.ao, bronzes: [] },
  ];

  const mergedForServer = mergeSecretaryScoresToServer(serverData, pulled);
  assert.equal(mergedForServer.shareMode, 'full');
  assert.equal(mergedForServer.results.length, 1);
  assert.equal(mergedForServer.results[0].gold?.name, finalMatch.aka.name);
});

test('source code ZIP builder generates a valid PKZIP buffer containing runnable project files', () => {
  const entries = collectProjectZipEntries(process.cwd());
  const names = new Set(entries.map((e) => e.name));
  assert.ok(names.has('dnt-karate-datasport/package.json'));
  assert.ok(names.has('dnt-karate-datasport/server.ts'));
  assert.ok(names.has('dnt-karate-datasport/src/App.tsx'));
  assert.ok(names.has('dnt-karate-datasport/HUONG_DAN_CHAY.txt'));
  assert.ok(names.has('dnt-karate-datasport/CHAY_PHAN_MEM.bat'));

  const zipBuf = buildZipBuffer(entries);
  assert.equal(zipBuf.readUInt32LE(0), 0x04034b50);
  assert.ok(zipBuf.length > 10000);
});

test('content gender normalization and athlete gender eligibility reject mismatches cleanly', () => {
  assert.equal(normalizeGender('nam'), 'Nam');
  assert.equal(normalizeGender('Nữ'), 'Nữ');
  assert.equal(normalizeGender('nu'), 'Nữ');
  assert.equal(normalizeGender(''), null);

  const femaleContent = {
    id: 1,
    name: 'Kumite -50kg',
    category: 'Kumite cá nhân',
    gender: 'Nữ' as const,
    mat: 'Thảm 1',
  };
  assert.equal(resolveContentGender(femaleContent), 'Nữ');
  assert.equal(checkAthleteGenderEligibility('Nữ', 'Nữ').valid, true);

  const mismatch = checkAthleteGenderEligibility('Nam', 'Nữ');
  assert.equal(mismatch.valid, false);
  assert.ok(mismatch.reason?.includes('Nữ'));

  const violations = findGenderViolationsForAthletes(
    [femaleContent],
    [
      { id: 1, name: 'Hợp lệ', dob: '2011', gender: 'Nữ', weight: '50', content: 'Kumite -50kg', club: 'CLB A', isSeed: false },
      { id: 2, name: 'Sai giới tính', dob: '2011', gender: 'Nam', weight: '50', content: 'Kumite -50kg', club: 'CLB B', isSeed: false },
    ]
  );
  assert.equal(violations.length, 1);
  assert.equal(violations[0].athlete.name, 'Sai giới tính');
});

test('Excel content import requires Nam or Nữ and skips rows missing gender', () => {
  const wb = XLSX.utils.book_new();
  const rows = [
    ['Tên Nội Dung', 'Thể Loại', 'Giới Tính (Nam / Nữ - Bắt buộc)', 'Thảm Đấu', 'Năm Sinh Giới Hạn'],
    ['Kata Cá Nhân -35kg', 'Kata Cá Nhân', 'Nữ', 'Thảm 1', 2012],
    ['Kumite Không Rõ Giới Tính', 'Kumite Cá Nhân', '', 'Thảm 2', 2011],
    ['Kumite -60kg', 'Kumite Cá Nhân', 'Nam', 'Thảm 3', ''],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'NoiDung');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const res = parseContentsFromExcelWithValidation(buf, []);
  assert.equal(res.addedCount, 2);
  assert.deepEqual(res.skippedMissingGender, ['Kumite Không Rõ Giới Tính']);
  assert.equal(res.contents[0].gender, 'Nữ');
  assert.equal(res.contents[0].minBirthYear, 2012);
  assert.equal(res.contents[1].gender, 'Nam');
});

test('Electron desktop entry files and ZIP desktop launchers are complete and valid', () => {
  const root = process.cwd();
  const mainCjsPath = path.join(root, 'electron', 'main.cjs');
  const preloadCjsPath = path.join(root, 'electron', 'preload.cjs');
  assert.ok(fs.existsSync(mainCjsPath), 'electron/main.cjs must exist');
  assert.ok(fs.existsSync(preloadCjsPath), 'electron/preload.cjs must exist');

  const mainSrc = fs.readFileSync(mainCjsPath, 'utf8');
  const preloadSrc = fs.readFileSync(preloadCjsPath, 'utf8');
  assert.ok(mainSrc.includes('DNT_EMBEDDED_SERVER'));
  assert.ok(mainSrc.includes('dnt:get-server-info'));
  assert.ok(mainSrc.includes('dnt:open-audience-window'));
  assert.ok(mainSrc.includes('dnt:open-data-folder'));
  assert.ok(mainSrc.includes('dnt:toggle-fullscreen'));
  assert.ok(preloadSrc.includes("contextBridge.exposeInMainWorld('dntDesktop'"));

  const entries = collectProjectZipEntries(root);
  const byName = new Map(entries.map((e) => [e.name, e.data]));
  assert.ok(byName.has('dnt-karate-datasport/electron/main.cjs'));
  assert.ok(byName.has('dnt-karate-datasport/electron/preload.cjs'));
  assert.ok(byName.has('dnt-karate-datasport/electron/icon.png'));
  assert.ok(byName.has('dnt-karate-datasport/CHAY_APP_DESKTOP.bat'));
  assert.ok(byName.has('dnt-karate-datasport/DONG_GOI_APP_EXE.bat'));
  assert.ok(byName.has('dnt-karate-datasport/CHAY_APP_DESKTOP.sh'));

  const batContent = Buffer.from(byName.get('dnt-karate-datasport/CHAY_APP_DESKTOP.bat')!).toString('utf8');
  assert.ok(batContent.includes('cd /d "%~dp0"'));
  assert.ok(batContent.includes('npm run desktop'));
});

