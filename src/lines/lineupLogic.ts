import {
  LINES_STORAGE_KEY,
  MAX_TEAM_PRESETS,
  type DefensePair,
  type ForwardLine,
  type GoalieAssignment,
  type LinesStorageState,
  type Player,
  type Position,
  type ShuffleMode,
  type SlotRef,
  type TeamPreset,
} from './types';

export function createId(prefix = 'p'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createEmptyForwardLines(): [ForwardLine, ForwardLine, ForwardLine, ForwardLine] {
  return [
    { lw: null, c: null, rw: null },
    { lw: null, c: null, rw: null },
    { lw: null, c: null, rw: null },
    { lw: null, c: null, rw: null },
  ];
}

export function createEmptyDefensePairs(): [DefensePair, DefensePair, DefensePair] {
  return [
    { ld: null, rd: null },
    { ld: null, rd: null },
    { ld: null, rd: null },
  ];
}

export function createEmptyGoalies(): GoalieAssignment {
  return {
    starterId: null,
    backupId: null,
    guestStarter: '',
    guestBackup: '',
  };
}

export function createEmptyPreset(teamName = 'My Team', gameLabel = ''): TeamPreset {
  return {
    id: createId('team'),
    teamName,
    gameLabel,
    roster: [],
    forwardLines: createEmptyForwardLines(),
    defensePairs: createEmptyDefensePairs(),
    goalies: createEmptyGoalies(),
    updatedAt: Date.now(),
  };
}

export function createSamplePreset(): TeamPreset {
  const samplePlayers: Array<{ name: string; pos: Position; number: string }> = [
    { name: 'Caleb Trapp', pos: 'F', number: '14' },
    { name: "Liam O'Neil", pos: 'F', number: '9' },
    { name: 'Mason Brooks', pos: 'F', number: '19' },
    { name: 'Noah Callahan', pos: 'F', number: '11' },
    { name: 'Ethan Kowalski', pos: 'F', number: '27' },
    { name: 'Jack Henderson', pos: 'F', number: '8' },
    { name: 'Owen Gallagher', pos: 'F', number: '16' },
    { name: 'Lucas Bennett', pos: 'F', number: '22' },
    { name: 'Ryan Novak', pos: 'F', number: '17' },
    { name: 'Cole Pritchard', pos: 'F', number: '24' },
    { name: 'Dylan Sato', pos: 'F', number: '7' },
    { name: 'Carter Walsh', pos: 'D', number: '4' },
    { name: 'Max Sullivan', pos: 'D', number: '2' },
    { name: 'Tyler Lindstrom', pos: 'D', number: '5' },
    { name: 'Aiden Mercer', pos: 'D', number: '6' },
    { name: 'Gavin Russo', pos: 'D', number: '21' },
    { name: 'Benji Park', pos: 'D', number: '15' },
    { name: 'Hunter Hayes', pos: 'G', number: '31' },
    { name: 'Brady Foster', pos: 'G', number: '35' },
  ];

  const roster: Player[] = samplePlayers.map((sp) => ({
    id: createId('pl'),
    name: sp.name,
    pos: sp.pos,
    number: sp.number,
    here: true,
  }));

  const preset: TeamPreset = {
    id: createId('team'),
    teamName: '15U Blue',
    gameLabel: 'vs. Northstars · Sat 4:15 PM',
    roster,
    forwardLines: createEmptyForwardLines(),
    defensePairs: createEmptyDefensePairs(),
    goalies: createEmptyGoalies(),
    updatedAt: Date.now(),
  };

  return autoFillOpenSlots(preset);
}

/**
 * Ensures every slotted player exists in the roster, is marked Here, and is not duplicated across slots.
 */
export function sanitizePreset(preset: TeamPreset): TeamPreset {
  const presentMap = new Map<string, Player>();
  for (const p of preset.roster) {
    if (p.here) presentMap.set(p.id, p);
  }

  const usedSkaterIds = new Set<string>();
  const cleanSkaterSlot = (id: string | null): string | null => {
    if (!id) return null;
    const player = presentMap.get(id);
    if (!player || player.pos === 'G' || usedSkaterIds.has(id)) return null;
    usedSkaterIds.add(id);
    return id;
  };

  const forwardLines: [ForwardLine, ForwardLine, ForwardLine, ForwardLine] = [0, 1, 2, 3].map((i) => {
    const line = preset.forwardLines[i] || { lw: null, c: null, rw: null };
    return {
      lw: cleanSkaterSlot(line.lw),
      c: cleanSkaterSlot(line.c),
      rw: cleanSkaterSlot(line.rw),
    };
  }) as [ForwardLine, ForwardLine, ForwardLine, ForwardLine];

  const defensePairs: [DefensePair, DefensePair, DefensePair] = [0, 1, 2].map((i) => {
    const pair = preset.defensePairs[i] || { ld: null, rd: null };
    return {
      ld: cleanSkaterSlot(pair.ld),
      rd: cleanSkaterSlot(pair.rd),
    };
  }) as [DefensePair, DefensePair, DefensePair];

  const cleanGoalieSlot = (id: string | null): string | null => {
    if (!id) return null;
    const player = presentMap.get(id);
    if (!player) return null;
    return id;
  };

  const starterId = cleanGoalieSlot(preset.goalies?.starterId ?? null);
  let backupId = cleanGoalieSlot(preset.goalies?.backupId ?? null);
  if (backupId && backupId === starterId) {
    backupId = null;
  }

  return {
    ...preset,
    forwardLines,
    defensePairs,
    goalies: {
      starterId,
      backupId,
      guestStarter: starterId ? '' : (preset.goalies?.guestStarter || ''),
      guestBackup: backupId ? '' : (preset.goalies?.guestBackup || ''),
    },
    updatedAt: Date.now(),
  };
}

export function getSlottedSkaterIds(preset: TeamPreset): Set<string> {
  const ids = new Set<string>();
  for (const line of preset.forwardLines) {
    if (line.lw) ids.add(line.lw);
    if (line.c) ids.add(line.c);
    if (line.rw) ids.add(line.rw);
  }
  for (const pair of preset.defensePairs) {
    if (pair.ld) ids.add(pair.ld);
    if (pair.rd) ids.add(pair.rd);
  }
  return ids;
}

export function getBenchSkaters(preset: TeamPreset): Player[] {
  const slotted = getSlottedSkaterIds(preset);
  return preset.roster.filter((p) => p.here && p.pos !== 'G' && !slotted.has(p.id));
}

export function getAbsentPlayers(preset: TeamPreset): Player[] {
  return preset.roster.filter((p) => !p.here);
}

export function getDressedCounts(preset: TeamPreset): {
  skaters: number;
  goalies: number;
  absent: number;
  total: number;
} {
  let skaters = 0;
  let goalies = 0;
  let absent = 0;

  for (const p of preset.roster) {
    if (!p.here) {
      absent++;
    } else if (p.pos === 'G') {
      goalies++;
    } else {
      skaters++;
    }
  }

  // Count guest call-up goalies if entered without a roster goalie selected
  if (!preset.goalies.starterId && preset.goalies.guestStarter.trim()) {
    goalies++;
  }
  if (!preset.goalies.backupId && preset.goalies.guestBackup.trim()) {
    goalies++;
  }

  return { skaters, goalies, absent, total: preset.roster.length };
}

export function getSlotPlayerId(preset: TeamPreset, slot: SlotRef): string | null {
  if (slot.zone === 'F') {
    return preset.forwardLines[slot.lineIdx]?.[slot.role] ?? null;
  }
  if (slot.zone === 'D') {
    return preset.defensePairs[slot.pairIdx]?.[slot.role] ?? null;
  }
  return slot.playerId;
}

export function areSameSlot(a: SlotRef | null, b: SlotRef | null): boolean {
  if (!a || !b || a.zone !== b.zone) return false;
  if (a.zone === 'F' && b.zone === 'F') {
    return a.lineIdx === b.lineIdx && a.role === b.role;
  }
  if (a.zone === 'D' && b.zone === 'D') {
    return a.pairIdx === b.pairIdx && a.role === b.role;
  }
  if (a.zone === 'BENCH' && b.zone === 'BENCH') {
    return a.playerId === b.playerId;
  }
  return false;
}

/**
 * 2-Tap Swap between any two slots (Forward, Defense, Empty slot, or Bench player).
 */
export function swapLineupSlots(preset: TeamPreset, slotA: SlotRef, slotB: SlotRef): TeamPreset {
  if (areSameSlot(slotA, slotB)) return preset;
  if (slotA.zone === 'BENCH' && slotB.zone === 'BENCH') return preset;

  const nextLines = preset.forwardLines.map((l) => ({ ...l })) as [
    ForwardLine,
    ForwardLine,
    ForwardLine,
    ForwardLine,
  ];
  const nextPairs = preset.defensePairs.map((p) => ({ ...p })) as [
    DefensePair,
    DefensePair,
    DefensePair,
  ];

  const readSlot = (s: SlotRef): string | null => {
    if (s.zone === 'F') return nextLines[s.lineIdx][s.role];
    if (s.zone === 'D') return nextPairs[s.pairIdx][s.role];
    return s.playerId;
  };

  const writeSlot = (s: SlotRef, playerId: string | null) => {
    if (s.zone === 'F') {
      nextLines[s.lineIdx][s.role] = playerId;
    } else if (s.zone === 'D') {
      nextPairs[s.pairIdx][s.role] = playerId;
    }
    // Bench is derived from unassigned skaters, so writing to BENCH is a no-op
  };

  const idA = readSlot(slotA);
  const idB = readSlot(slotB);

  writeSlot(slotA, idB);
  writeSlot(slotB, idA);

  return sanitizePreset({
    ...preset,
    forwardLines: nextLines,
    defensePairs: nextPairs,
  });
}

export function clearLineupSlot(preset: TeamPreset, slot: SlotRef): TeamPreset {
  if (slot.zone === 'BENCH') return preset;
  const nextLines = preset.forwardLines.map((l) => ({ ...l })) as [
    ForwardLine,
    ForwardLine,
    ForwardLine,
    ForwardLine,
  ];
  const nextPairs = preset.defensePairs.map((p) => ({ ...p })) as [
    DefensePair,
    DefensePair,
    DefensePair,
  ];

  if (slot.zone === 'F') {
    nextLines[slot.lineIdx][slot.role] = null;
  } else if (slot.zone === 'D') {
    nextPairs[slot.pairIdx][slot.role] = null;
  }

  return {
    ...preset,
    forwardLines: nextLines,
    defensePairs: nextPairs,
    updatedAt: Date.now(),
  };
}

/**
 * Slots unassigned dressed players into open matching slots without moving already-slotted players.
 */
export function autoFillOpenSlots(preset: TeamPreset): TeamPreset {
  const clean = sanitizePreset(preset);
  const nextLines = clean.forwardLines.map((l) => ({ ...l })) as [
    ForwardLine,
    ForwardLine,
    ForwardLine,
    ForwardLine,
  ];
  const nextPairs = clean.defensePairs.map((p) => ({ ...p })) as [
    DefensePair,
    DefensePair,
    DefensePair,
  ];
  const nextGoalies = { ...clean.goalies };

  const bench = getBenchSkaters(clean);
  const benchForwards = bench.filter((p) => p.pos === 'F');
  const benchDefense = bench.filter((p) => p.pos === 'D');

  let fIdx = 0;
  for (let i = 0; i < 4 && fIdx < benchForwards.length; i++) {
    for (const role of ['lw', 'c', 'rw'] as const) {
      if (!nextLines[i][role] && fIdx < benchForwards.length) {
        nextLines[i][role] = benchForwards[fIdx++].id;
      }
    }
  }

  let dIdx = 0;
  for (let i = 0; i < 3 && dIdx < benchDefense.length; i++) {
    for (const role of ['ld', 'rd'] as const) {
      if (!nextPairs[i][role] && dIdx < benchDefense.length) {
        nextPairs[i][role] = benchDefense[dIdx++].id;
      }
    }
  }

  const dressedGoalies = clean.roster.filter((p) => p.here && p.pos === 'G');
  if (!nextGoalies.starterId && !nextGoalies.guestStarter.trim() && dressedGoalies.length > 0) {
    const candidate = dressedGoalies.find((g) => g.id !== nextGoalies.backupId);
    if (candidate) nextGoalies.starterId = candidate.id;
  }
  if (!nextGoalies.backupId && !nextGoalies.guestBackup.trim() && dressedGoalies.length > 1) {
    const candidate = dressedGoalies.find((g) => g.id !== nextGoalies.starterId);
    if (candidate) nextGoalies.backupId = candidate.id;
  }

  return sanitizePreset({
    ...clean,
    forwardLines: nextLines,
    defensePairs: nextPairs,
    goalies: nextGoalies,
  });
}

function fisherYates<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Quick Shuffle using ONLY players marked Here.
 */
export function shufflePresetLineup(preset: TeamPreset, mode: ShuffleMode): TeamPreset {
  const clean = sanitizePreset(preset);
  const nextLines = clean.forwardLines.map((l) => ({ ...l })) as [
    ForwardLine,
    ForwardLine,
    ForwardLine,
    ForwardLine,
  ];
  const nextPairs = clean.defensePairs.map((p) => ({ ...p })) as [
    DefensePair,
    DefensePair,
    DefensePair,
  ];

  const bench = getBenchSkaters(clean);

  if (mode === 'forwards' || mode === 'full') {
    const forwardPoolIds: string[] = [];
    if (mode === 'full') {
      // Gather all dressed F players (and if a D was manually placed on F without extra F, keep position purity first)
      clean.roster
        .filter((p) => p.here && p.pos === 'F')
        .forEach((p) => forwardPoolIds.push(p.id));
    } else {
      // Gather currently slotted forward line players + bench forwards
      for (const line of clean.forwardLines) {
        if (line.lw) forwardPoolIds.push(line.lw);
        if (line.c) forwardPoolIds.push(line.c);
        if (line.rw) forwardPoolIds.push(line.rw);
      }
      bench.filter((p) => p.pos === 'F').forEach((p) => forwardPoolIds.push(p.id));
    }

    const shuffled = fisherYates(Array.from(new Set(forwardPoolIds)));
    let idx = 0;
    for (let i = 0; i < 4; i++) {
      nextLines[i] = {
        lw: shuffled[idx++] ?? null,
        c: shuffled[idx++] ?? null,
        rw: shuffled[idx++] ?? null,
      };
    }
  }

  if (mode === 'wings_lock_centers') {
    const lockedCenterIds = new Set<string>();
    const wingPoolIds: string[] = [];

    for (const line of clean.forwardLines) {
      if (line.c) lockedCenterIds.add(line.c);
      if (line.lw) wingPoolIds.push(line.lw);
      if (line.rw) wingPoolIds.push(line.rw);
    }
    bench
      .filter((p) => p.pos === 'F' && !lockedCenterIds.has(p.id))
      .forEach((p) => wingPoolIds.push(p.id));

    const shuffledWings = fisherYates(Array.from(new Set(wingPoolIds)));
    let wIdx = 0;

    // Fill wings on lines that have a locked center first, then remaining lines
    const lineOrder = [0, 1, 2, 3].sort((a, b) => {
      const aHasC = nextLines[a].c ? 0 : 1;
      const bHasC = nextLines[b].c ? 0 : 1;
      return aHasC - bHasC || a - b;
    });

    for (const i of lineOrder) {
      nextLines[i].lw = shuffledWings[wIdx++] ?? null;
      nextLines[i].rw = shuffledWings[wIdx++] ?? null;
    }
  }

  if (mode === 'defense' || mode === 'full') {
    const defensePoolIds: string[] = [];
    if (mode === 'full') {
      clean.roster
        .filter((p) => p.here && p.pos === 'D')
        .forEach((p) => defensePoolIds.push(p.id));
    } else {
      for (const pair of clean.defensePairs) {
        if (pair.ld) defensePoolIds.push(pair.ld);
        if (pair.rd) defensePoolIds.push(pair.rd);
      }
      bench.filter((p) => p.pos === 'D').forEach((p) => defensePoolIds.push(p.id));
    }

    const shuffled = fisherYates(Array.from(new Set(defensePoolIds)));
    let idx = 0;
    for (let i = 0; i < 3; i++) {
      nextPairs[i] = {
        ld: shuffled[idx++] ?? null,
        rd: shuffled[idx++] ?? null,
      };
    }
  }

  return sanitizePreset({
    ...clean,
    forwardLines: nextLines,
    defensePairs: nextPairs,
  });
}

export function loadLinesStorage(): LinesStorageState {
  try {
    const raw = localStorage.getItem(LINES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LinesStorageState>;
      if (Array.isArray(parsed.presets) && parsed.presets.length > 0) {
        const cleanedPresets = parsed.presets.slice(0, MAX_TEAM_PRESETS).map((p) => sanitizePreset(p));
        const activeId = cleanedPresets.some((p) => p.id === parsed.activePresetId)
          ? (parsed.activePresetId as string)
          : cleanedPresets[0].id;
        return {
          activePresetId: activeId,
          presets: cleanedPresets,
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }

  const starter = createEmptyPreset('JV A', '');
  return {
    activePresetId: starter.id,
    presets: [starter],
  };
}

export function saveLinesStorage(state: LinesStorageState): void {
  try {
    const trimmed: LinesStorageState = {
      activePresetId: state.activePresetId,
      presets: state.presets.slice(0, MAX_TEAM_PRESETS),
    };
    localStorage.setItem(LINES_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore quota/private mode errors
  }
}

export function formatShortPlayerName(fullName: string): { first: string; last: string } {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return { first: '', last: fullName.trim() };
  return {
    first: parts[0],
    last: parts.slice(1).join(' '),
  };
}
