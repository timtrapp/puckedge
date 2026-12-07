import React, { useState } from 'react';
import { Check, Plus, Trash2, UserMinus, X } from 'lucide-react';
import type { Player, Position } from '../types';

interface AttendancePanelProps {
  roster: Player[];
  dressedSkaters: number;
  dressedGoalies: number;
  onToggleHere: (playerId: string) => void;
  onSetAllHere: (here: boolean) => void;
  onChangePosition: (playerId: string, pos: Position) => void;
  onRemovePlayer: (playerId: string) => void;
  onQuickAddPlayer: (name: string, pos: Position, number: string) => void;
  onOpenImport: () => void;
}

export function AttendancePanel({
  roster,
  dressedSkaters,
  dressedGoalies,
  onToggleHere,
  onSetAllHere,
  onChangePosition,
  onRemovePlayer,
  onQuickAddPlayer,
  onOpenImport,
}: AttendancePanelProps) {
  const [filterPos, setFilterPos] = useState<'ALL' | Position>('ALL');
  const [quickName, setQuickName] = useState('');
  const [quickNum, setQuickNum] = useState('');
  const [quickPos, setQuickPos] = useState<Position>('F');

  const filtered = roster.filter((p) => (filterPos === 'ALL' ? true : p.pos === filterPos));
  // Sort Present first, then F -> D -> G, then alphabetically
  const posRank: Record<Position, number> = { F: 0, D: 1, G: 2 };
  const sorted = [...filtered].sort((a, b) => {
    if (a.here !== b.here) return a.here ? -1 : 1;
    if (posRank[a.pos] !== posRank[b.pos]) return posRank[a.pos] - posRank[b.pos];
    return a.name.localeCompare(b.name);
  });

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim()) return;
    onQuickAddPlayer(quickName.trim(), quickPos, quickNum.trim());
    setQuickName('');
    setQuickNum('');
  };

  return (
    <div className="space-y-3">
      {/* Live Count & Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-300 font-medium tabular-nums">
          <span className="text-emerald-400 font-bold">{dressedSkaters} Skaters</span>
          <span className="mx-1.5 text-slate-600">·</span>
          <span className="text-sky-400 font-bold">
            {dressedGoalies} Goalie{dressedGoalies === 1 ? '' : 's'}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => onSetAllHere(true)}
            className="text-emerald-400 hover:text-emerald-300 font-semibold py-1 px-1.5 cursor-pointer"
          >
            All Here
          </button>
          <span className="text-slate-700">/</span>
          <button
            type="button"
            onClick={() => onSetAllHere(false)}
            className="text-slate-400 hover:text-rose-400 font-medium py-1 px-1.5 cursor-pointer"
          >
            All Out
          </button>
        </div>
      </div>

      {/* Position Filter Segmented Control */}
      <div className="grid grid-cols-4 gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800">
        {(['ALL', 'F', 'D', 'G'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilterPos(tab)}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              filterPos === tab
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {tab === 'ALL' ? `All (${roster.length})` : tab}
          </button>
        ))}
      </div>

      {/* Quick Inline Add Player */}
      <form onSubmit={handleQuickAdd} className="flex items-center gap-1.5">
        <input
          type="text"
          value={quickName}
          onChange={(e) => setQuickName(e.target.value)}
          placeholder="Quick add player..."
          aria-label="Quick add player name"
          className="flex-1 min-w-0 min-h-[44px] bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl px-3 text-base sm:text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
        />
        <input
          type="text"
          inputMode="numeric"
          value={quickNum}
          onChange={(e) => setQuickNum(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
          placeholder="#"
          aria-label="Jersey number"
          className="w-11 min-h-[44px] bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl px-1.5 text-center font-mono tabular-nums text-base sm:text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none shrink-0"
        />
        <select
          value={quickPos}
          onChange={(e) => setQuickPos(e.target.value as Position)}
          aria-label="Position"
          className="min-h-[44px] bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl px-2 text-base sm:text-xs font-bold text-slate-200 focus:outline-none shrink-0 cursor-pointer"
        >
          <option value="F">F</option>
          <option value="D">D</option>
          <option value="G">G</option>
        </select>
        <button
          type="submit"
          disabled={!quickName.trim()}
          aria-label="Add player"
          className="min-h-[44px] min-w-[44px] rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </form>

      {/* Roster Rows */}
      {sorted.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center space-y-2.5">
          <p className="text-xs text-slate-400">
            {roster.length === 0
              ? 'No players saved in this preset yet.'
              : 'No players match this position filter.'}
          </p>
          {roster.length === 0 && (
            <button
              type="button"
              onClick={onOpenImport}
              className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
            >
              Import LeagueApps Screenshots
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          {sorted.map((player) => {
            const nextPos: Position =
              player.pos === 'F' ? 'D' : player.pos === 'D' ? 'G' : 'F';
            const posColor =
              player.pos === 'F'
                ? 'text-sky-400 bg-sky-500/10 border-sky-500/25'
                : player.pos === 'D'
                ? 'text-amber-400 bg-amber-500/10 border-amber-500/25'
                : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25';

            return (
              <div
                key={player.id}
                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border transition-colors ${
                  player.here
                    ? 'bg-slate-900/80 border-slate-800/90'
                    : 'bg-slate-950/70 border-slate-900 opacity-65'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onChangePosition(player.id, nextPos)}
                    title="Tap to change position (F / D / G)"
                    className={`min-h-[40px] min-w-[36px] rounded-lg border text-xs font-bold flex items-center justify-center shrink-0 transition-colors cursor-pointer ${posColor}`}
                  >
                    {player.pos}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {player.number && (
                        <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                          #{player.number}
                        </span>
                      )}
                      <span
                        className={`text-sm font-semibold truncate ${
                          player.here ? 'text-slate-100' : 'text-slate-400 line-through'
                        }`}
                      >
                        {player.name}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleHere(player.id)}
                    className={`min-h-[44px] min-w-[82px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      player.here
                        ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-rose-500/10 border-rose-500/35 text-rose-300 hover:bg-rose-500/20'
                    }`}
                  >
                    {player.here ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Here</span>
                      </>
                    ) : (
                      <>
                        <UserMinus className="w-3.5 h-3.5 shrink-0" />
                        <span>Out</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemovePlayer(player.id)}
                    aria-label={`Remove ${player.name} from roster`}
                    className="min-h-[44px] min-w-[38px] rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface AttendanceDrawerProps extends AttendancePanelProps {
  open: boolean;
  onClose: () => void;
}

export default function AttendanceDrawer({ open, onClose, ...panelProps }: AttendanceDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Game-Day Attendance"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[88vh] bg-[#0f172a] border-t sm:border border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-700" />
        </div>

        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-100 font-display">
              Game-Day Attendance
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Tap Here / Out to dress or scratch skaters immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close attendance drawer"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 pb-safe-lines">
          <AttendancePanel {...panelProps} />
        </div>
      </div>
    </div>
  );
}
