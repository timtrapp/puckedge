import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toBlob, toPng } from 'html-to-image';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  FolderPlus,
  Loader2,
  Share2,
  Shield,
  Shuffle,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  MAX_TEAM_PRESETS,
  type DefenseRole,
  type ForwardRole,
  type LinesStorageState,
  type Player,
  type Position,
  type ShuffleMode,
  type SlotRef,
  type TeamPreset,
} from './types';
import {
  areSameSlot,
  autoFillOpenSlots,
  clearLineupSlot,
  createEmptyPreset,
  createId,
  createSamplePreset,
  formatShortPlayerName,
  getAbsentPlayers,
  getBenchSkaters,
  getDressedCounts,
  getSlotPlayerId,
  loadLinesStorage,
  sanitizePreset,
  saveLinesStorage,
  shufflePresetLineup,
  swapLineupSlots,
} from './lineupLogic';
import { decodeLineupFromHash, encodeLineupToHash } from './shareCodec';
import OcrImportModal from './components/OcrImportModal';
import AttendanceDrawer, { AttendancePanel } from './components/AttendanceDrawer';
import LineCardExport from './components/LineCardExport';

function trackLinesEvent(eventName: string, data?: Record<string, string | number>) {
  try {
    (window as unknown as { umami?: { track?: (e: string, d?: Record<string, string | number>) => void } })
      .umami?.track?.(eventName, data);
  } catch {
    // Ignore analytics errors
  }
}

export default function LinesApp() {
  const [storage, setStorage] = useState<LinesStorageState>(() => loadLinesStorage());
  const [sharedPreset, setSharedPreset] = useState<TeamPreset | null>(() => {
    if (typeof window !== 'undefined' && window.location.hash.includes('lines=')) {
      return decodeLineupFromHash(window.location.hash);
    }
    return null;
  });

  const [selectedSlot, setSelectedSlot] = useState<SlotRef | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [attendanceOpen, setAttendanceOpen] = useState(false);
  const [shuffleMenuOpen, setShuffleMenuOpen] = useState(false);
  const [goaliePickerRole, setGoaliePickerRole] = useState<'starter' | 'backup' | null>(null);
  const [guestGoalieInput, setGuestGoalieInput] = useState('');
  const [absentExpanded, setAbsentExpanded] = useState(false);
  const [editingTeamName, setEditingTeamName] = useState(false);
  const [teamNameDraft, setTeamNameDraft] = useState('');
  const [exportingImage, setExportingImage] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const exportCardRef = useRef<HTMLDivElement | null>(null);
  const shuffleMenuRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  };

  // Persist localStorage whenever presets change
  useEffect(() => {
    saveLinesStorage(storage);
  }, [storage]);

  // Listen to hash changes (e.g., pasting a new #lines=... link)
  useEffect(() => {
    const handleHashChange = () => {
      if (window.location.hash.includes('lines=')) {
        const decoded = decodeLineupFromHash(window.location.hash);
        if (decoded) {
          setSharedPreset(decoded);
          setSelectedSlot(null);
        }
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Close shuffle menu on outside click or Escape
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (shuffleMenuRef.current && !shuffleMenuRef.current.contains(e.target as Node)) {
        setShuffleMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShuffleMenuOpen(false);
        setSelectedSlot(null);
        setGoaliePickerRole(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const activePreset: TeamPreset = useMemo(() => {
    if (sharedPreset) return sharedPreset;
    return (
      storage.presets.find((p) => p.id === storage.activePresetId) ||
      storage.presets[0] ||
      createEmptyPreset('JV A')
    );
  }, [sharedPreset, storage]);

  const updateActivePreset = (updater: (current: TeamPreset) => TeamPreset) => {
    if (sharedPreset) {
      setSharedPreset((prev) => (prev ? sanitizePreset(updater(prev)) : prev));
      return;
    }
    setStorage((prev) => {
      const nextPresets = prev.presets.map((p) =>
        p.id === prev.activePresetId ? sanitizePreset(updater(p)) : p
      );
      return { ...prev, presets: nextPresets };
    });
  };

  const playerMap = useMemo(() => {
    const map = new Map<string, Player>();
    activePreset.roster.forEach((p) => map.set(p.id, p));
    return map;
  }, [activePreset.roster]);

  const counts = useMemo(() => getDressedCounts(activePreset), [activePreset]);
  const benchSkaters = useMemo(() => getBenchSkaters(activePreset), [activePreset]);
  const absentPlayers = useMemo(() => getAbsentPlayers(activePreset), [activePreset]);
  const dressedGoalies = useMemo(
    () => activePreset.roster.filter((p) => p.here && p.pos === 'G'),
    [activePreset.roster]
  );

  const selectedPlayer = useMemo(() => {
    if (!selectedSlot) return null;
    const pid = getSlotPlayerId(activePreset, selectedSlot);
    return pid ? playerMap.get(pid) ?? null : null;
  }, [selectedSlot, activePreset, playerMap]);

  // Preset management (up to 3 named team presets in localStorage)
  const handleSelectPreset = (presetId: string) => {
    if (presetId === '__new__') {
      if (storage.presets.length >= MAX_TEAM_PRESETS) {
        showToast(`Maximum ${MAX_TEAM_PRESETS} team presets reached.`);
        return;
      }
      const defaultNames = ['JV A', '15U Blue', '14U Gold'];
      const nextName =
        defaultNames.find((n) => !storage.presets.some((p) => p.teamName === n)) ||
        `Team ${storage.presets.length + 1}`;
      const created = createEmptyPreset(nextName, '');
      setSharedPreset(null);
      setSelectedSlot(null);
      setStorage((prev) => ({
        activePresetId: created.id,
        presets: [...prev.presets, created],
      }));
      showToast(`Created preset "${nextName}"`);
      return;
    }

    setSharedPreset(null);
    setSelectedSlot(null);
    if (window.location.hash.includes('lines=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    setStorage((prev) => ({ ...prev, activePresetId: presetId }));
  };

  const handleSaveTeamName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = teamNameDraft.trim();
    if (cleaned) {
      updateActivePreset((p) => ({ ...p, teamName: cleaned.slice(0, 36) }));
    }
    setEditingTeamName(false);
  };

  const handleDeleteCurrentPreset = () => {
    if (sharedPreset) {
      setSharedPreset(null);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      return;
    }
    if (storage.presets.length <= 1) {
      // Clear single preset rather than deleting the last slot
      updateActivePreset((p) => createEmptyPreset(p.teamName, ''));
      setSelectedSlot(null);
      showToast('Cleared team roster & lines');
      return;
    }
    const remaining = storage.presets.filter((p) => p.id !== storage.activePresetId);
    setStorage({
      activePresetId: remaining[0].id,
      presets: remaining,
    });
    setSelectedSlot(null);
    showToast(`Removed preset "${activePreset.teamName}"`);
  };

  const handleSaveSharedToPresets = () => {
    if (!sharedPreset) return;
    const savedCopy: TeamPreset = {
      ...sharedPreset,
      id: createId('team'),
      updatedAt: Date.now(),
    };
    setStorage((prev) => {
      if (prev.presets.length < MAX_TEAM_PRESETS) {
        return {
          activePresetId: savedCopy.id,
          presets: [...prev.presets, savedCopy],
        };
      }
      // Replace the currently active preset if already at 3 presets
      return {
        activePresetId: savedCopy.id,
        presets: prev.presets.map((p) => (p.id === prev.activePresetId ? savedCopy : p)),
      };
    });
    setSharedPreset(null);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    showToast(`Saved "${savedCopy.teamName}" to your presets`);
  };

  // Roster import & attendance handlers
  const handleSaveImportedPlayers = (
    incoming: Array<{ name: string; pos: Position; number: string }>,
    mode: 'merge' | 'replace'
  ) => {
    updateActivePreset((current) => {
      const existingByKey = new Map<string, Player>();
      if (mode === 'merge') {
        current.roster.forEach((p) =>
          existingByKey.set(p.name.toLowerCase().replace(/[^a-z]/g, ''), p)
        );
      }

      const addedPlayers: Player[] = [];
      for (const item of incoming) {
        const key = item.name.toLowerCase().replace(/[^a-z]/g, '');
        if (mode === 'merge' && existingByKey.has(key)) continue;
        const np: Player = {
          id: createId('pl'),
          name: item.name,
          pos: item.pos,
          number: item.number,
          here: true,
        };
        existingByKey.set(key, np);
        addedPlayers.push(np);
      }

      const nextRoster = mode === 'replace' ? addedPlayers : [...current.roster, ...addedPlayers];
      const basePreset: TeamPreset =
        mode === 'replace'
          ? {
              ...createEmptyPreset(current.teamName, current.gameLabel),
              id: current.id,
              roster: nextRoster,
            }
          : {
              ...current,
              roster: nextRoster,
            };

      return autoFillOpenSlots(basePreset);
    });

    setSelectedSlot(null);
    trackLinesEvent('lines_roster_imported', { count: incoming.length, mode });
    showToast(
      `Saved ${incoming.length} player${incoming.length === 1 ? '' : 's'} to ${activePreset.teamName}`
    );
  };

  const handleLoadSampleRoster = () => {
    const sample = createSamplePreset();
    updateActivePreset((current) => ({
      ...sample,
      id: current.id,
      teamName: current.roster.length === 0 ? sample.teamName : current.teamName,
    }));
    setSelectedSlot(null);
    showToast('Loaded sample 19-player hockey roster');
  };

  const handleToggleHere = (playerId: string) => {
    updateActivePreset((current) => {
      const nextRoster = current.roster.map((p) =>
        p.id === playerId ? { ...p, here: !p.here } : p
      );
      return sanitizePreset({ ...current, roster: nextRoster });
    });
    if (selectedSlot && getSlotPlayerId(activePreset, selectedSlot) === playerId) {
      setSelectedSlot(null);
    }
  };

  const handleSetAllHere = (here: boolean) => {
    updateActivePreset((current) =>
      sanitizePreset({
        ...current,
        roster: current.roster.map((p) => ({ ...p, here })),
      })
    );
    setSelectedSlot(null);
    showToast(here ? 'Marked entire roster Here' : 'Marked entire roster Out');
  };

  const handleChangePosition = (playerId: string, pos: Position) => {
    updateActivePreset((current) =>
      sanitizePreset({
        ...current,
        roster: current.roster.map((p) => (p.id === playerId ? { ...p, pos } : p)),
      })
    );
  };

  const handleRemovePlayer = (playerId: string) => {
    updateActivePreset((current) =>
      sanitizePreset({
        ...current,
        roster: current.roster.filter((p) => p.id !== playerId),
      })
    );
    if (selectedSlot && getSlotPlayerId(activePreset, selectedSlot) === playerId) {
      setSelectedSlot(null);
    }
  };

  const handleQuickAddPlayer = (name: string, pos: Position, number: string) => {
    const created: Player = {
      id: createId('pl'),
      name,
      pos,
      number,
      here: true,
    };
    updateActivePreset((current) =>
      autoFillOpenSlots({
        ...current,
        roster: [...current.roster, created],
      })
    );
    showToast(`Added ${name} (${pos})`);
  };

  // 2-Tap Swap Engine
  const handleTapSlot = (slot: SlotRef) => {
    const tappedPlayerId = getSlotPlayerId(activePreset, slot);

    if (!selectedSlot) {
      // Only select if slot has a player (don't start a swap from an empty slot)
      if (!tappedPlayerId) return;
      setSelectedSlot(slot);
      return;
    }

    // Tapping same card again deselects it
    if (areSameSlot(selectedSlot, slot)) {
      setSelectedSlot(null);
      return;
    }

    // If tapping a second bench player while a bench player is already selected, switch selection
    if (selectedSlot.zone === 'BENCH' && slot.zone === 'BENCH') {
      setSelectedSlot(slot);
      return;
    }

    // Perform swap!
    updateActivePreset((current) => swapLineupSlots(current, selectedSlot, slot));
    setSelectedSlot(null);
  };

  const handleMoveSelectedToBench = () => {
    if (!selectedSlot || selectedSlot.zone === 'BENCH') return;
    updateActivePreset((current) => clearLineupSlot(current, selectedSlot));
    setSelectedSlot(null);
    showToast('Moved skater to Bench tray');
  };

  // Goalie Picker handlers
  const handleSelectRosterGoalie = (role: 'starter' | 'backup', goalieId: string | null) => {
    updateActivePreset((current) => {
      const nextGoalies = { ...current.goalies };
      if (role === 'starter') {
        nextGoalies.starterId = goalieId;
        nextGoalies.guestStarter = '';
        if (goalieId && nextGoalies.backupId === goalieId) {
          nextGoalies.backupId = null;
        }
      } else {
        nextGoalies.backupId = goalieId;
        nextGoalies.guestBackup = '';
        if (goalieId && nextGoalies.starterId === goalieId) {
          nextGoalies.starterId = null;
        }
      }
      return { ...current, goalies: nextGoalies };
    });
    setGoaliePickerRole(null);
  };

  const handleSetGuestGoalie = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goaliePickerRole) return;
    const guest = guestGoalieInput.trim().slice(0, 36);
    if (!guest) return;
    updateActivePreset((current) => {
      const nextGoalies = { ...current.goalies };
      if (goaliePickerRole === 'starter') {
        nextGoalies.starterId = null;
        nextGoalies.guestStarter = guest;
      } else {
        nextGoalies.backupId = null;
        nextGoalies.guestBackup = guest;
      }
      return { ...current, goalies: nextGoalies };
    });
    setGuestGoalieInput('');
    setGoaliePickerRole(null);
    showToast(`Set guest ${goaliePickerRole}: ${guest}`);
  };

  // Shuffle handlers
  const handleShuffle = (mode: ShuffleMode) => {
    updateActivePreset((current) => shufflePresetLineup(current, mode));
    setSelectedSlot(null);
    setShuffleMenuOpen(false);
    const labelMap: Record<ShuffleMode, string> = {
      forwards: 'Shuffled all dressed forwards',
      wings_lock_centers: 'Shuffled wings (centers locked)',
      defense: 'Shuffled defense pairs',
      full: 'Shuffled full lineup',
    };
    trackLinesEvent('lines_shuffled', { mode });
    showToast(labelMap[mode]);
  };

  const handleAutoFill = () => {
    updateActivePreset((current) => autoFillOpenSlots(current));
    setSelectedSlot(null);
    setShuffleMenuOpen(false);
    showToast('Filled open slots from dressed bench');
  };

  // Share Lines URL Hash
  const handleShareLink = async () => {
    const hash = encodeLineupToHash(activePreset);
    const shareUrl = `${window.location.origin}${window.location.pathname}${hash}`;
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${hash}`);
    } catch {
      // Ignore history restriction
    }

    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = shareUrl;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        copied = true;
      } catch {
        copied = false;
      }
    }

    trackLinesEvent('share_clicked', { type: 'url', tab: 'lines' });
    showToast(copied ? 'Lineup share link copied for text chat' : 'Updated shareable URL in address bar');
  };

  // Save Line Card PNG via html-to-image
  const handleExportLineCard = async () => {
    if (!exportCardRef.current || exportingImage) return;
    setExportingImage(true);
    try {
      const node = exportCardRef.current;
      const options = {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: '#090d16',
        width: 600,
      };

      const blob = await toBlob(node, options);
      const fileName = 'puckedge-lines.png';

      if (blob && typeof navigator.share === 'function' && typeof File === 'function') {
        const file = new File([blob], fileName, { type: 'image/png' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              files: [file],
              title: `${activePreset.teamName} Lineup Card`,
              text: activePreset.gameLabel
                ? `${activePreset.teamName} — ${activePreset.gameLabel}`
                : `${activePreset.teamName} Game-Day Lines`,
            });
            trackLinesEvent('share_clicked', { type: 'image_card', tab: 'lines' });
            showToast('Shared lineup card image');
            return;
          } catch (shareErr) {
            if ((shareErr as { name?: string })?.name === 'AbortError') {
              return;
            }
          }
        }
      }

      const dataUrl = blob ? URL.createObjectURL(blob) : await toPng(node, options);
      const link = document.createElement('a');
      link.download = fileName;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (blob) {
        window.setTimeout(() => URL.revokeObjectURL(dataUrl), 2500);
      }

      trackLinesEvent('share_clicked', { type: 'image_card', tab: 'lines' });
      showToast('Saved puckedge-lines.png');
    } catch {
      showToast('Could not generate image card. Please try again.');
    } finally {
      setExportingImage(false);
    }
  };

  // Derived goalie labels
  const starterGoaliePlayer = activePreset.goalies.starterId
    ? playerMap.get(activePreset.goalies.starterId) ?? null
    : null;
  const backupGoaliePlayer = activePreset.goalies.backupId
    ? playerMap.get(activePreset.goalies.backupId) ?? null
    : null;

  const starterDisplay = starterGoaliePlayer
    ? starterGoaliePlayer.name
    : activePreset.goalies.guestStarter.trim() || null;
  const starterNum = starterGoaliePlayer?.number || '';
  const starterIsGuest = !starterGoaliePlayer && Boolean(activePreset.goalies.guestStarter.trim());

  const backupDisplay = backupGoaliePlayer
    ? backupGoaliePlayer.name
    : activePreset.goalies.guestBackup.trim() || null;
  const backupNum = backupGoaliePlayer?.number || '';
  const backupIsGuest = !backupGoaliePlayer && Boolean(activePreset.goalies.guestBackup.trim());

  // Render helper for tappable lineup slot
  const renderLineSlot = (
    slot: SlotRef,
    roleLabel: string,
    playerId: string | null,
    tone: 'forward' | 'defense'
  ) => {
    const player = playerId ? playerMap.get(playerId) ?? null : null;
    const isSelected = areSameSlot(selectedSlot, slot);
    const isSwapTarget = Boolean(selectedSlot && !isSelected);
    const nameParts = player ? formatShortPlayerName(player.name) : null;

    const roleColor = tone === 'forward' ? 'text-sky-400' : 'text-amber-400';

    return (
      <button
        type="button"
        onClick={() => handleTapSlot(slot)}
        className={`relative min-h-[60px] w-full min-w-0 rounded-xl px-2 sm:px-3 py-2 text-left flex flex-col justify-between transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
          isSelected
            ? 'bg-sky-500/15 border border-sky-400 ring-2 ring-sky-400/90 shadow-lg shadow-sky-500/15'
            : player
            ? isSwapTarget
              ? 'bg-[#111a2e] border border-slate-700 hover:border-sky-400/70 active:scale-[0.98]'
              : 'bg-[#111a2e] border border-slate-800/90 hover:border-slate-700 active:scale-[0.98]'
            : isSwapTarget
            ? 'bg-sky-950/20 border border-dashed border-sky-500/50 hover:bg-sky-950/35'
            : 'bg-slate-950/50 border border-dashed border-slate-800/80'
        }`}
      >
        <div className="flex items-center justify-between gap-1 w-full min-w-0">
          <span className={`text-[10px] font-bold tracking-wider uppercase ${roleColor}`}>
            {roleLabel}
          </span>
          {player?.number && (
            <span className="font-mono text-[10px] font-semibold text-slate-400 tabular-nums shrink-0">
              #{player.number}
            </span>
          )}
        </div>

        {player && nameParts ? (
          <div className="min-w-0 w-full mt-1">
            <div className="text-[13px] sm:text-sm font-bold text-slate-100 leading-tight truncate">
              {nameParts.last}
            </div>
            {nameParts.first && (
              <div className="text-[11px] text-slate-400 leading-tight truncate mt-0.5">
                {nameParts.first}
              </div>
            )}
          </div>
        ) : (
          <div className="text-[11px] font-medium text-slate-600 mt-1 truncate">
            {isSwapTarget ? 'Tap to place' : 'Open'}
          </div>
        )}
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 overflow-x-hidden max-w-full">
      {/* Compact Sticky Top Bar (56px height, well within 15% mobile sticky cap) */}
      <header className="sticky top-0 z-30 h-14 bg-[#090d16]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-6xl mx-auto h-full px-3 sm:px-5 flex items-center justify-between gap-2 min-w-0">
          {/* Brand Wordmark */}
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-500 to-sky-400 flex items-center justify-center shrink-0">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <ellipse cx="12" cy="9.5" rx="8.5" ry="3.8" fill="#090d16" stroke="#f8fafc" strokeWidth="1.6" />
                <path
                  d="M3.5 9.5V14.5C3.5 16.6 7.3 18.3 12 18.3C16.7 18.3 20.5 16.6 20.5 14.5V9.5"
                  fill="#0f172a"
                  stroke="#f8fafc"
                  strokeWidth="1.6"
                />
                <path
                  d="M8.5 9.5L11.5 11.2L15.8 8.3"
                  stroke="#38bdf8"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span className="font-display font-bold text-base tracking-tight text-slate-100 whitespace-nowrap">
              PuckEdge <span className="text-sky-400">Lines</span>
            </span>
          </div>

          {/* Preset Switcher & Import Trigger */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <select
              value={sharedPreset ? '__shared__' : storage.activePresetId}
              onChange={(e) => handleSelectPreset(e.target.value)}
              aria-label="Select team preset"
              className="min-h-[44px] max-w-[132px] sm:max-w-[170px] bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl px-2.5 text-base sm:text-xs font-semibold text-slate-100 focus:outline-none focus:border-sky-500 truncate cursor-pointer"
            >
              {sharedPreset && <option value="__shared__">Shared: {sharedPreset.teamName}</option>}
              {storage.presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.teamName}
                </option>
              ))}
              {storage.presets.length < MAX_TEAM_PRESETS && (
                <option value="__new__">+ New Team ({storage.presets.length}/{MAX_TEAM_PRESETS})</option>
              )}
            </select>

            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="min-h-[44px] px-3 sm:px-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span className="hidden xs:inline sm:inline">Import</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-6xl mx-auto px-3 sm:px-5 pt-4 pb-28 sm:pb-12 space-y-4">
        {/* Shared Lineup Banner */}
        {sharedPreset && (
          <div className="rounded-2xl bg-sky-500/10 border border-sky-500/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-xs sm:text-sm text-sky-100 font-medium">
              Viewing shared lineup for <strong className="font-bold">{sharedPreset.teamName}</strong>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveSharedToPresets}
                className="min-h-[44px] px-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Save to My Presets
              </button>
              <button
                type="button"
                onClick={() => {
                  setSharedPreset(null);
                  window.history.replaceState(null, '', window.location.pathname + window.location.search);
                }}
                className="min-h-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                My Teams
              </button>
            </div>
          </div>
        )}

        {/* Game Context & Action Toolbar */}
        <section className="rounded-2xl bg-[#0e1525] border border-slate-800/90 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
            {/* Team Title + Game Label */}
            <div className="min-w-0 flex-1 space-y-1.5">
              {editingTeamName ? (
                <form onSubmit={handleSaveTeamName} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={teamNameDraft}
                    onChange={(e) => setTeamNameDraft(e.target.value)}
                    autoFocus
                    placeholder="Team preset name (e.g. JV A)"
                    className="flex-1 min-w-0 min-h-[44px] bg-slate-950 border border-sky-500 rounded-xl px-3 text-base sm:text-sm font-bold text-slate-100 focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Save team name"
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingTeamName(false)}
                    aria-label="Cancel rename"
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="font-display text-lg sm:text-xl font-bold text-slate-100 truncate">
                    {activePreset.teamName}
                  </h1>
                  <button
                    type="button"
                    onClick={() => {
                      setTeamNameDraft(activePreset.teamName);
                      setEditingTeamName(true);
                    }}
                    aria-label="Rename team preset"
                    className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  {storage.presets.length < MAX_TEAM_PRESETS && !sharedPreset && (
                    <button
                      type="button"
                      onClick={() => handleSelectPreset('__new__')}
                      title="Add another team preset (up to 3)"
                      aria-label="Add new team preset"
                      className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-sky-400 hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDeleteCurrentPreset}
                    title={storage.presets.length > 1 ? 'Delete team preset' : 'Clear team roster'}
                    aria-label={storage.presets.length > 1 ? 'Delete team preset' : 'Clear team roster'}
                    className="min-h-[36px] min-w-[36px] rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <input
                type="text"
                value={activePreset.gameLabel}
                onChange={(e) =>
                  updateActivePreset((p) => ({ ...p, gameLabel: e.target.value.slice(0, 70) }))
                }
                placeholder="Game label (e.g. vs. Northstars · Sat 4:15 PM)"
                aria-label="Game label"
                className="w-full min-h-[44px] sm:min-h-[38px] bg-slate-950/90 border border-slate-800 focus:border-sky-500 rounded-xl px-3 text-base sm:text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none"
              />
            </div>

            {/* Live Dressed Count & Mobile Attendance Trigger */}
            <div className="flex items-center justify-between sm:justify-end gap-2.5 pt-1 sm:pt-0">
              <div className="text-xs sm:text-sm font-medium text-slate-300 tabular-nums">
                Dressed:{' '}
                <span className="font-bold text-emerald-400">
                  {counts.skaters} Skater{counts.skaters === 1 ? '' : 's'}
                </span>
                <span className="mx-1.5 text-slate-600">•</span>
                <span className="font-bold text-sky-400">
                  {counts.goalies} Goalie{counts.goalies === 1 ? '' : 's'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setAttendanceOpen(true)}
                className="lg:hidden min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Users className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Attendance ({counts.total})</span>
              </button>
            </div>
          </div>

          {/* Primary Coaching Controls Row */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            {/* Quick Shuffle Dropdown */}
            <div className="relative" ref={shuffleMenuRef}>
              <button
                type="button"
                onClick={() => setShuffleMenuOpen((prev) => !prev)}
                disabled={counts.skaters === 0}
                className="w-full min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/90 disabled:opacity-40 text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Shuffle</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {shuffleMenuOpen && (
                <div className="absolute left-0 mt-2 w-64 rounded-2xl bg-[#0f172a] border border-slate-700 shadow-2xl p-1.5 z-40 space-y-1">
                  <button
                    type="button"
                    onClick={() => handleShuffle('forwards')}
                    className="w-full min-h-[44px] px-3 rounded-xl text-left text-xs font-semibold text-slate-100 hover:bg-slate-800 transition-colors flex items-center justify-between cursor-pointer"
                  >
                    <span>Shuffle All Forwards</span>
                    <span className="text-[10px] text-sky-400 font-mono">F</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShuffle('wings_lock_centers')}
                    className="w-full min-h-[44px] px-3 rounded-xl text-left text-xs font-semibold text-slate-100 hover:bg-slate-800 transition-colors flex items-center justify-between cursor-pointer"
                  >
                    <span>Shuffle Wings (Lock Centers)</span>
                    <span className="text-[10px] text-sky-400 font-mono">LW/RW</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShuffle('defense')}
                    className="w-full min-h-[44px] px-3 rounded-xl text-left text-xs font-semibold text-slate-100 hover:bg-slate-800 transition-colors flex items-center justify-between cursor-pointer"
                  >
                    <span>Shuffle Defense Pairs</span>
                    <span className="text-[10px] text-amber-400 font-mono">D</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShuffle('full')}
                    className="w-full min-h-[44px] px-3 rounded-xl text-left text-xs font-semibold text-slate-100 hover:bg-slate-800 transition-colors flex items-center justify-between cursor-pointer"
                  >
                    <span>Shuffle Full Lineup</span>
                    <span className="text-[10px] text-emerald-400 font-mono">ALL</span>
                  </button>
                  <div className="h-px bg-slate-800 my-1" />
                  <button
                    type="button"
                    onClick={handleAutoFill}
                    className="w-full min-h-[44px] px-3 rounded-xl text-left text-xs font-semibold text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Auto-Fill Open Slots
                  </button>
                </div>
              )}
            </div>

            {/* Share Lines Link */}
            <button
              type="button"
              onClick={handleShareLink}
              disabled={activePreset.roster.length === 0}
              className="min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/90 disabled:opacity-40 text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Share Lines</span>
            </button>

            {/* Save PNG Line Card */}
            <button
              type="button"
              onClick={handleExportLineCard}
              disabled={exportingImage || activePreset.roster.length === 0}
              className="min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              {exportingImage ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Download className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{exportingImage ? 'Saving...' : 'Line Card'}</span>
            </button>
          </div>
        </section>

        {/* Empty State Onboarding when Roster is Empty */}
        {activePreset.roster.length === 0 && (
          <section className="rounded-2xl bg-[#0e1525] border border-slate-800 p-5 sm:p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center mx-auto">
              <Camera className="w-6 h-6" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="font-display text-lg font-bold text-slate-100">
                Build Your Game-Day Lines in Seconds
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Upload 2–3 LeagueApps roster screenshots from your phone to auto-extract players in
                the browser, or load a sample roster to try 2-tap swaps right away.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="min-h-[48px] px-5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>Import from Screenshots</span>
              </button>
              <button
                type="button"
                onClick={handleLoadSampleRoster}
                className="min-h-[48px] px-5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Try Sample Roster</span>
              </button>
            </div>
          </section>
        )}

        {/* Main 2-Column Responsive Layout (Single Column Mobile, 2-Column Desktop) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT / PRIMARY COLUMN: Goalies + 4 Forward Lines + 3 Defense Pairs + Bench + Absent */}
          <div className="lg:col-span-8 space-y-4 min-w-0">
            {/* GOALIES CARD */}
            <section className="rounded-2xl bg-[#0e1525] border border-slate-800/90 p-3.5 sm:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
                  <h2 className="font-display text-sm font-bold text-slate-100">Goalies</h2>
                </div>
                <span className="text-xs text-slate-400">Tap to assign starter or call-up</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {/* G1 STARTER */}
                <button
                  type="button"
                  onClick={() => {
                    setGoaliePickerRole(goaliePickerRole === 'starter' ? null : 'starter');
                    setGuestGoalieInput(activePreset.goalies.guestStarter || '');
                  }}
                  className={`min-h-[60px] rounded-xl px-3 py-2 text-left border transition-colors cursor-pointer ${
                    goaliePickerRole === 'starter'
                      ? 'bg-emerald-500/15 border-emerald-400 ring-1 ring-emerald-400/60'
                      : 'bg-[#111a2e] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold tracking-wider text-emerald-400">
                      G1 · STARTER
                    </span>
                    {starterNum && (
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        #{starterNum}
                      </span>
                    )}
                    {starterIsGuest && (
                      <span className="text-[10px] font-semibold text-sky-400">Guest</span>
                    )}
                  </div>
                  <div
                    className={`text-sm font-bold truncate mt-1 ${
                      starterDisplay ? 'text-slate-100' : 'text-slate-500 font-medium'
                    }`}
                  >
                    {starterDisplay || 'Select Starter'}
                  </div>
                </button>

                {/* G2 BACKUP */}
                <button
                  type="button"
                  onClick={() => {
                    setGoaliePickerRole(goaliePickerRole === 'backup' ? null : 'backup');
                    setGuestGoalieInput(activePreset.goalies.guestBackup || '');
                  }}
                  className={`min-h-[60px] rounded-xl px-3 py-2 text-left border transition-colors cursor-pointer ${
                    goaliePickerRole === 'backup'
                      ? 'bg-sky-500/15 border-sky-400 ring-1 ring-sky-400/60'
                      : 'bg-[#111a2e] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold tracking-wider text-slate-400">
                      G2 · BACKUP
                    </span>
                    {backupNum && (
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        #{backupNum}
                      </span>
                    )}
                    {backupIsGuest && (
                      <span className="text-[10px] font-semibold text-sky-400">Guest</span>
                    )}
                  </div>
                  <div
                    className={`text-sm font-bold truncate mt-1 ${
                      backupDisplay ? 'text-slate-200' : 'text-slate-500 font-medium'
                    }`}
                  >
                    {backupDisplay || 'Select Backup'}
                  </div>
                </button>
              </div>

              {/* Inline Goalie Picker Panel */}
              {goaliePickerRole && (
                <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-200">
                      Assign {goaliePickerRole === 'starter' ? 'Starting Goalie (G1)' : 'Backup Goalie (G2)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setGoaliePickerRole(null)}
                      aria-label="Close goalie picker"
                      className="text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {dressedGoalies.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {dressedGoalies.map((g) => {
                        const isAssigned =
                          goaliePickerRole === 'starter'
                            ? activePreset.goalies.starterId === g.id
                            : activePreset.goalies.backupId === g.id;
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => handleSelectRosterGoalie(goaliePickerRole, g.id)}
                            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                              isAssigned
                                ? 'bg-emerald-600 border-emerald-500 text-white'
                                : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-sky-500'
                            }`}
                          >
                            {g.number && <span className="font-mono text-slate-300">#{g.number}</span>}
                            <span>{g.name}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => handleSelectRosterGoalie(goaliePickerRole, null)}
                        className="min-h-[44px] px-3 rounded-xl border border-slate-800 bg-slate-900 text-xs font-semibold text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      No dressed roster goalies marked &quot;G&quot; yet — type a guest/call-up below or
                      mark a goalie in Attendance.
                    </p>
                  )}

                  <form onSubmit={handleSetGuestGoalie} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={guestGoalieInput}
                      onChange={(e) => setGuestGoalieInput(e.target.value)}
                      placeholder="Guest / call-up goalie name..."
                      aria-label="Guest goalie name"
                      className="flex-1 min-w-0 min-h-[44px] bg-slate-900 border border-slate-800 focus:border-sky-500 rounded-xl px-3 text-base sm:text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!guestGoalieInput.trim()}
                      className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-bold shrink-0 cursor-pointer"
                    >
                      Set Guest
                    </button>
                  </form>
                </div>
              )}
            </section>

            {/* 4 FORWARD LINES */}
            <section className="rounded-2xl bg-[#0e1525] border border-slate-800/90 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-slate-100">Forward Lines</h2>
                <span className="text-xs text-slate-400">Tap any 2 slots to swap</span>
              </div>

              <div className="space-y-2">
                {activePreset.forwardLines.map((line, lineIdx) => (
                  <div
                    key={lineIdx}
                    className="grid grid-cols-[26px_1fr] sm:grid-cols-[52px_1fr] gap-1.5 sm:gap-2 items-center min-w-0"
                  >
                    <div className="text-[11px] sm:text-xs font-mono font-bold text-slate-500 text-center sm:text-left select-none">
                      <span className="sm:hidden">L{lineIdx + 1}</span>
                      <span className="hidden sm:inline">Line {lineIdx + 1}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2 min-w-0">
                      {(['lw', 'c', 'rw'] as ForwardRole[]).map((role) => (
                        <React.Fragment key={role}>
                          {renderLineSlot(
                            { zone: 'F', lineIdx, role },
                            role.toUpperCase(),
                            line[role],
                            'forward'
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 3 DEFENSE PAIRS */}
            <section className="rounded-2xl bg-[#0e1525] border border-slate-800/90 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-slate-100">Defense Pairs</h2>
                <span className="text-xs text-slate-400 tabular-nums">3 Pairs · LD / RD</span>
              </div>

              <div className="space-y-2">
                {activePreset.defensePairs.map((pair, pairIdx) => (
                  <div
                    key={pairIdx}
                    className="grid grid-cols-[26px_1fr] sm:grid-cols-[52px_1fr] gap-1.5 sm:gap-2 items-center min-w-0"
                  >
                    <div className="text-[11px] sm:text-xs font-mono font-bold text-slate-500 text-center sm:text-left select-none">
                      <span className="sm:hidden">D{pairIdx + 1}</span>
                      <span className="hidden sm:inline">Pair {pairIdx + 1}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:gap-2 min-w-0">
                      {(['ld', 'rd'] as DefenseRole[]).map((role) => (
                        <React.Fragment key={role}>
                          {renderLineSlot(
                            { zone: 'D', pairIdx, role },
                            role.toUpperCase(),
                            pair[role],
                            'defense'
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* BENCH / EXTRA SKATERS TRAY */}
            <section className="rounded-2xl bg-[#0e1525] border border-slate-800/90 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-slate-100">
                  Bench / Extra Skaters{' '}
                  <span className="text-slate-400 font-mono text-xs tabular-nums">
                    ({benchSkaters.length})
                  </span>
                </h2>
                {selectedSlot && selectedSlot.zone !== 'BENCH' && (
                  <button
                    type="button"
                    onClick={handleMoveSelectedToBench}
                    className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-sky-300 cursor-pointer"
                  >
                    Send Selected to Bench
                  </button>
                )}
              </div>

              {benchSkaters.length === 0 ? (
                <p className="text-xs text-slate-500 py-1">
                  All dressed skaters are assigned to active lines and pairs.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {benchSkaters.map((player) => {
                    const slot: SlotRef = { zone: 'BENCH', playerId: player.id };
                    const isSelected = areSameSlot(selectedSlot, slot);
                    const posText = player.pos === 'D' ? 'text-amber-400' : 'text-sky-400';
                    return (
                      <button
                        key={player.id}
                        type="button"
                        onClick={() => handleTapSlot(slot)}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center gap-2 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-sky-500/15 border-sky-400 ring-2 ring-sky-400/90 text-slate-100'
                            : 'bg-[#111a2e] border-slate-800 hover:border-slate-600 text-slate-200'
                        }`}
                      >
                        <span className={`text-[10px] font-bold font-mono ${posText}`}>
                          {player.pos}
                        </span>
                        {player.number && (
                          <span className="font-mono text-xs text-slate-400 tabular-nums">
                            #{player.number}
                          </span>
                        )}
                        <span className="text-xs sm:text-sm font-semibold">{player.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* ABSENT / SCRATCHED COLLAPSIBLE SECTION */}
            <section className="rounded-2xl bg-[#0c111e] border border-slate-800/70 overflow-hidden">
              <button
                type="button"
                onClick={() => setAbsentExpanded((prev) => !prev)}
                className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-900/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
                  {absentExpanded ? (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-500" />
                  )}
                  <span>
                    Absent / Scratched{' '}
                    <span className="font-mono tabular-nums text-rose-400">
                      ({absentPlayers.length})
                    </span>
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">
                  {absentExpanded ? 'Hide' : 'Show'}
                </span>
              </button>

              {absentExpanded && (
                <div className="px-4 pb-3.5 pt-1 border-t border-slate-800/60 space-y-1.5">
                  {absentPlayers.length === 0 ? (
                    <p className="text-xs text-slate-500 py-1.5">No players marked Out.</p>
                  ) : (
                    absentPlayers.map((player) => (
                      <div
                        key={player.id}
                        className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-xl bg-slate-950/70 border border-slate-900"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] text-slate-500 w-4 shrink-0">
                            {player.pos}
                          </span>
                          <span className="text-xs sm:text-sm text-slate-400 line-through truncate">
                            {player.number ? `#${player.number} ` : ''}
                            {player.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleHere(player.id)}
                          className="min-h-[40px] px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Mark Here</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN (DESKTOP): Persistent Attendance & Roster Panel */}
          <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-[72px]">
            <div className="rounded-2xl bg-[#0e1525] border border-slate-800/90 p-4 max-h-[calc(100vh-96px)] overflow-y-auto space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <h2 className="font-display text-sm font-bold text-slate-100">
                  Game-Day Attendance
                </h2>
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="text-xs font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
                >
                  + Import
                </button>
              </div>
              <AttendancePanel
                roster={activePreset.roster}
                dressedSkaters={counts.skaters}
                dressedGoalies={counts.goalies}
                onToggleHere={handleToggleHere}
                onSetAllHere={handleSetAllHere}
                onChangePosition={handleChangePosition}
                onRemovePlayer={handleRemovePlayer}
                onQuickAddPlayer={handleQuickAddPlayer}
                onOpenImport={() => setImportOpen(true)}
              />
            </div>
          </aside>
        </div>
      </main>

      {/* Active 2-Tap Swap Selection Indicator (Fixed Bottom Pill) */}
      {selectedSlot && selectedPlayer && (
        <div className="fixed bottom-4 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-full sm:max-w-lg z-40">
          <div className="rounded-2xl bg-[#0f172a]/95 backdrop-blur-md border border-sky-400/70 shadow-2xl shadow-sky-950/80 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs sm:text-sm font-bold text-sky-300 truncate">
                Selected: {selectedPlayer.number ? `#${selectedPlayer.number} ` : ''}
                {selectedPlayer.name}
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                Tap any slot or bench player to swap
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {selectedSlot.zone !== 'BENCH' && (
                <button
                  type="button"
                  onClick={handleMoveSelectedToBench}
                  className="min-h-[40px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap cursor-pointer"
                >
                  To Bench
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedSlot(null)}
                aria-label="Cancel selection"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && !selectedSlot && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)]">
          <div className="rounded-full bg-slate-900 border border-slate-700 shadow-2xl px-4 py-2.5 text-xs font-semibold text-slate-100 flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">{toast}</span>
          </div>
        </div>
      )}

      {/* Modals & Drawers */}
      <OcrImportModal
        open={importOpen}
        existingCount={activePreset.roster.length}
        onClose={() => setImportOpen(false)}
        onSaveCandidates={handleSaveImportedPlayers}
      />

      <AttendanceDrawer
        open={attendanceOpen}
        onClose={() => setAttendanceOpen(false)}
        roster={activePreset.roster}
        dressedSkaters={counts.skaters}
        dressedGoalies={counts.goalies}
        onToggleHere={handleToggleHere}
        onSetAllHere={handleSetAllHere}
        onChangePosition={handleChangePosition}
        onRemovePlayer={handleRemovePlayer}
        onQuickAddPlayer={handleQuickAddPlayer}
        onOpenImport={() => {
          setAttendanceOpen(false);
          setImportOpen(true);
        }}
      />

      {/* Off-Screen High-Contrast Dark-Mode PNG Line Card Export Stage */}
      <LineCardExport ref={exportCardRef} preset={activePreset} />
    </div>
  );
}
