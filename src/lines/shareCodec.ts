import LZString from 'lz-string';
import type { DefensePair, ForwardLine, Player, Position, TeamPreset } from './types';
import { createEmptyDefensePairs, createEmptyForwardLines, sanitizePreset } from './lineupLogic';

interface CompactSharePayload {
  v: 1;
  t: string; // teamName
  g: string; // gameLabel
  r: Array<[string, Position, string, 0 | 1]>; // [name, pos, number, here]
  f: Array<[number, number, number]>; // 4 forward lines of roster indices (-1 for empty)
  d: Array<[number, number]>; // 3 defense pairs of roster indices (-1 for empty)
  k: [number, number, string, string]; // [starterIdx, backupIdx, guestStarter, guestBackup]
}

export function encodeLineupToHash(preset: TeamPreset): string {
  const idToIdx = new Map<string, number>();
  preset.roster.forEach((p, idx) => idToIdx.set(p.id, idx));

  const idxOf = (id: string | null): number => {
    if (!id) return -1;
    const found = idToIdx.get(id);
    return typeof found === 'number' ? found : -1;
  };

  const payload: CompactSharePayload = {
    v: 1,
    t: preset.teamName,
    g: preset.gameLabel,
    r: preset.roster.map((p) => [p.name, p.pos, p.number || '', p.here ? 1 : 0]),
    f: preset.forwardLines.map((line) => [idxOf(line.lw), idxOf(line.c), idxOf(line.rw)]),
    d: preset.defensePairs.map((pair) => [idxOf(pair.ld), idxOf(pair.rd)]),
    k: [
      idxOf(preset.goalies.starterId),
      idxOf(preset.goalies.backupId),
      preset.goalies.guestStarter || '',
      preset.goalies.guestBackup || '',
    ],
  };

  const compressed = LZString.compressToEncodedURIComponent(JSON.stringify(payload));
  return `#lines=${compressed}`;
}

export function decodeLineupFromHash(hashString: string): TeamPreset | null {
  try {
    const clean = (hashString || '').replace(/^#/, '');
    const match = clean.match(/(?:^|&)lines=([^&]+)/);
    if (!match || !match[1]) return null;

    const jsonStr = LZString.decompressFromEncodedURIComponent(match[1]);
    if (!jsonStr) return null;

    const parsed = JSON.parse(jsonStr) as Partial<CompactSharePayload>;
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.r)) return null;

    const roster: Player[] = parsed.r
      .filter((entry) => Array.isArray(entry) && typeof entry[0] === 'string' && entry[0].trim().length > 0)
      .map((entry, idx) => {
        const rawPos = entry[1];
        const pos: Position = rawPos === 'D' || rawPos === 'G' ? rawPos : 'F';
        return {
          id: `sh_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          name: String(entry[0]).slice(0, 60),
          pos,
          number: typeof entry[2] === 'string' ? entry[2].slice(0, 4) : '',
          here: entry[3] === 1,
        };
      });

    const idAt = (idx: unknown): string | null => {
      if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx >= roster.length) {
        return null;
      }
      return roster[idx].id;
    };

    const forwardLines = createEmptyForwardLines();
    if (Array.isArray(parsed.f)) {
      for (let i = 0; i < 4; i++) {
        const row = parsed.f[i];
        if (Array.isArray(row)) {
          forwardLines[i] = {
            lw: idAt(row[0]),
            c: idAt(row[1]),
            rw: idAt(row[2]),
          } as ForwardLine;
        }
      }
    }

    const defensePairs = createEmptyDefensePairs();
    if (Array.isArray(parsed.d)) {
      for (let i = 0; i < 3; i++) {
        const row = parsed.d[i];
        if (Array.isArray(row)) {
          defensePairs[i] = {
            ld: idAt(row[0]),
            rd: idAt(row[1]),
          } as DefensePair;
        }
      }
    }

    const k = Array.isArray(parsed.k) ? parsed.k : [-1, -1, '', ''];

    const preset: TeamPreset = {
      id: `shared_${Date.now().toString(36)}`,
      teamName: typeof parsed.t === 'string' && parsed.t.trim() ? parsed.t.slice(0, 40) : 'Shared Team',
      gameLabel: typeof parsed.g === 'string' ? parsed.g.slice(0, 70) : '',
      roster,
      forwardLines,
      defensePairs,
      goalies: {
        starterId: idAt(k[0]),
        backupId: idAt(k[1]),
        guestStarter: typeof k[2] === 'string' ? k[2].slice(0, 40) : '',
        guestBackup: typeof k[3] === 'string' ? k[3].slice(0, 40) : '',
      },
      updatedAt: Date.now(),
    };

    return sanitizePreset(preset);
  } catch {
    return null;
  }
}
