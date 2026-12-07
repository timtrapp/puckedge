export type Position = 'F' | 'D' | 'G';

export interface Player {
  id: string;
  name: string;
  pos: Position;
  number: string;
  here: boolean;
}

export interface ForwardLine {
  lw: string | null;
  c: string | null;
  rw: string | null;
}

export interface DefensePair {
  ld: string | null;
  rd: string | null;
}

export interface GoalieAssignment {
  starterId: string | null;
  backupId: string | null;
  guestStarter: string;
  guestBackup: string;
}

export interface TeamPreset {
  id: string;
  teamName: string;
  gameLabel: string;
  roster: Player[];
  forwardLines: [ForwardLine, ForwardLine, ForwardLine, ForwardLine];
  defensePairs: [DefensePair, DefensePair, DefensePair];
  goalies: GoalieAssignment;
  updatedAt: number;
}

export interface LinesStorageState {
  activePresetId: string;
  presets: TeamPreset[];
}

export type ForwardRole = 'lw' | 'c' | 'rw';
export type DefenseRole = 'ld' | 'rd';

export type SlotRef =
  | { zone: 'F'; lineIdx: number; role: ForwardRole }
  | { zone: 'D'; pairIdx: number; role: DefenseRole }
  | { zone: 'BENCH'; playerId: string };

export type ShuffleMode =
  | 'forwards'
  | 'wings_lock_centers'
  | 'defense'
  | 'full';

export interface OcrCandidate {
  id: string;
  name: string;
  pos: Position;
  number: string;
  checked: boolean;
  sourceFile?: string;
}

export const LINES_STORAGE_KEY = 'puckedge_lines_rosters_v1';
export const MAX_TEAM_PRESETS = 3;
