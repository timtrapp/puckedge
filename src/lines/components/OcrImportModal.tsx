import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  ClipboardList,
  Loader2,
  Plus,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type { OcrCandidate, Position } from '../types';
import {
  parseAndDeduplicateRosterText,
  runLeagueAppsOcrBatch,
  type OcrProgressUpdate,
} from '../ocr';
import { createId } from '../lineupLogic';

interface OcrImportModalProps {
  open: boolean;
  existingCount: number;
  onClose: () => void;
  onSaveCandidates: (
    players: Array<{ name: string; pos: Position; number: string }>,
    mode: 'merge' | 'replace'
  ) => void;
}

type ImportTab = 'ocr' | 'paste' | 'single';

export default function OcrImportModal({
  open,
  existingCount,
  onClose,
  onSaveCandidates,
}: OcrImportModalProps) {
  const [activeTab, setActiveTab] = useState<ImportTab>('ocr');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<OcrProgressUpdate | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const [candidates, setCandidates] = useState<OcrCandidate[]>([]);
  const [metaStats, setMetaStats] = useState<{
    duplicatesMerged: number;
    darkModeCount: number;
    fileCount: number;
  } | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>(
    existingCount > 0 ? 'merge' : 'replace'
  );

  // Paste tab state
  const [pasteText, setPasteText] = useState('');

  // Single add tab state
  const [singleName, setSingleName] = useState('');
  const [singleNumber, setSingleNumber] = useState('');
  const [singlePos, setSinglePos] = useState<Position>('F');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const checkedCount = candidates.filter((c) => c.checked && c.name.trim().length > 0).length;

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    // Reset input so re-selecting same files triggers onChange
    e.target.value = '';

    setScanning(true);
    setOcrError(null);
    setProgress({
      fileIndex: 0,
      totalFiles: files.length,
      fileName: files[0].name,
      stage: 'preprocessing',
      progress: 5,
    });

    try {
      const result = await runLeagueAppsOcrBatch(files, (upd) => {
        setProgress(upd);
      });

      if (result.candidates.length === 0) {
        setOcrError(
          'No player names were detected. Try clearer LeagueApps roster screenshots or paste names in the Paste List tab.'
        );
      } else {
        setCandidates(result.candidates);
        setMetaStats({
          duplicatesMerged: result.duplicatesMerged,
          darkModeCount: result.darkModeDetectedCount,
          fileCount: files.length,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'OCR scan failed. Please try again.';
      setOcrError(message);
    } finally {
      setScanning(false);
      setProgress(null);
    }
  };

  const handleParsePaste = () => {
    if (!pasteText.trim()) return;
    const result = parseAndDeduplicateRosterText([{ text: pasteText, sourceFile: 'Pasted List' }]);
    if (result.candidates.length === 0) {
      // Fallback: treat each non-empty line with >= 2 chars as a player name
      const fallbackLines = pasteText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length >= 2);
      const fallbackCandidates: OcrCandidate[] = fallbackLines.map((line) => ({
        id: createId('pst'),
        name: line,
        pos: 'F',
        number: '',
        checked: true,
      }));
      setCandidates(fallbackCandidates);
      setMetaStats({ duplicatesMerged: 0, darkModeCount: 0, fileCount: 1 });
    } else {
      setCandidates(result.candidates);
      setMetaStats({
        duplicatesMerged: result.duplicatesMerged,
        darkModeCount: 0,
        fileCount: 1,
      });
    }
  };

  const handleSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = singleName.trim();
    if (!trimmed) return;
    onSaveCandidates(
      [{ name: trimmed, pos: singlePos, number: singleNumber.trim().slice(0, 3) }],
      'merge'
    );
    setSingleName('');
    setSingleNumber('');
  };

  const updateCandidate = (id: string, patch: Partial<OcrCandidate>) => {
    setCandidates((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const removeCandidate = (id: string) => {
    setCandidates((prev) => prev.filter((c) => c.id !== id));
  };

  const addBlankCandidate = () => {
    setCandidates((prev) => [
      ...prev,
      { id: createId('man'), name: '', pos: 'F', number: '', checked: true },
    ]);
  };

  const toggleAllCandidates = (checked: boolean) => {
    setCandidates((prev) => prev.map((c) => ({ ...c, checked })));
  };

  const handleConfirmSave = () => {
    const selected = candidates
      .filter((c) => c.checked && c.name.trim().length > 0)
      .map((c) => ({
        name: c.name.trim(),
        pos: c.pos,
        number: c.number.trim().slice(0, 3),
      }));
    if (selected.length === 0) return;
    onSaveCandidates(selected, existingCount > 0 ? importMode : 'replace');
    setCandidates([]);
    setMetaStats(null);
    setPasteText('');
    onClose();
  };

  const resetReview = () => {
    setCandidates([]);
    setMetaStats(null);
    setOcrError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import Roster"
      onClick={(e) => {
        if (e.target === e.currentTarget && !scanning) onClose();
      }}
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] bg-[#0f172a] border-t sm:border border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-700" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-100 font-display truncate">
              {candidates.length > 0 ? 'Review & Confirm Roster' : 'Import Roster'}
            </h2>
            <p className="text-xs text-slate-400 truncate mt-0.5">
              {candidates.length > 0
                ? 'Uncheck false positives, fix typos, and assign positions before saving.'
                : 'Scan LeagueApps screenshots in-browser, paste a list, or add players.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => !scanning && onClose()}
            disabled={scanning}
            aria-label="Close import modal"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors shrink-0 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs (hidden during review checklist) */}
        {candidates.length === 0 && (
          <div className="px-4 sm:px-5 pt-3 pb-2 border-b border-slate-800/70 shrink-0">
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-900 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab('ocr')}
                className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'ocr'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>Screenshots</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('paste')}
                className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'paste'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ClipboardList className="w-4 h-4 shrink-0" />
                <span>Paste List</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('single')}
                className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'single'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>Add Single</span>
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {candidates.length > 0 ? (
            /* REVIEW & CONFIRM CHECKLIST */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pb-2 border-b border-slate-800/80">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                  <span className="text-slate-200 font-semibold">
                    {checkedCount} of {candidates.length} selected
                  </span>
                  {metaStats && metaStats.duplicatesMerged > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-400">
                        {metaStats.duplicatesMerged} overlap duplicate
                        {metaStats.duplicatesMerged === 1 ? '' : 's'} merged
                      </span>
                    </>
                  )}
                  {metaStats && metaStats.darkModeCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-sky-400">Dark-mode auto-inverted</span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => toggleAllCandidates(checkedCount < candidates.length)}
                    className="text-sky-400 hover:text-sky-300 font-semibold py-1 cursor-pointer"
                  >
                    {checkedCount < candidates.length ? 'Select All' : 'Uncheck All'}
                  </button>
                  <button
                    type="button"
                    onClick={resetReview}
                    className="text-slate-400 hover:text-slate-200 font-medium py-1 cursor-pointer"
                  >
                    Rescan
                  </button>
                </div>
              </div>

              {existingCount > 0 && (
                <div className="flex items-center justify-between gap-3 bg-slate-900/90 border border-slate-800 rounded-xl p-2.5">
                  <span className="text-xs text-slate-300 font-medium">
                    Current roster has {existingCount} player{existingCount === 1 ? '' : 's'}:
                  </span>
                  <div className="flex items-center gap-1 p-0.5 bg-slate-950 rounded-lg border border-slate-800 shrink-0">
                    <button
                      type="button"
                      onClick={() => setImportMode('merge')}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        importMode === 'merge'
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Add New
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportMode('replace')}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        importMode === 'replace'
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Replace All
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {candidates.map((cand) => (
                  <div
                    key={cand.id}
                    className={`rounded-xl border p-2.5 transition-colors ${
                      cand.checked
                        ? 'bg-slate-900/80 border-slate-800'
                        : 'bg-slate-950/60 border-slate-900 opacity-55'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateCandidate(cand.id, { checked: !cand.checked })}
                        aria-label={cand.checked ? `Exclude ${cand.name}` : `Include ${cand.name}`}
                        className={`min-h-[44px] min-w-[44px] rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          cand.checked
                            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
                            : 'bg-slate-900 border-slate-700 text-transparent'
                        }`}
                      >
                        <Check className="w-4 h-4" />
                      </button>

                      <input
                        type="text"
                        value={cand.name}
                        onChange={(e) => updateCandidate(cand.id, { name: e.target.value })}
                        placeholder="Player full name"
                        aria-label="Player name"
                        className="flex-1 min-w-0 min-h-[44px] bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-lg px-3 text-base sm:text-sm font-medium text-slate-100 focus:outline-none"
                      />

                      <input
                        type="text"
                        inputMode="numeric"
                        value={cand.number}
                        onChange={(e) =>
                          updateCandidate(cand.id, {
                            number: e.target.value.replace(/[^0-9]/g, '').slice(0, 2),
                          })
                        }
                        placeholder="#"
                        aria-label="Jersey number"
                        className="w-12 sm:w-14 min-h-[44px] bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-lg px-2 text-center font-mono tabular-nums text-base sm:text-sm text-slate-200 focus:outline-none shrink-0"
                      />

                      <button
                        type="button"
                        onClick={() => removeCandidate(cand.id)}
                        aria-label="Remove row"
                        className="min-h-[44px] min-w-[40px] rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mt-2 pl-[52px] flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 font-medium">Position</span>
                      <div className="grid grid-cols-3 gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                        {(['F', 'D', 'G'] as const).map((p) => {
                          const active = cand.pos === p;
                          const activeCls =
                            p === 'F'
                              ? 'bg-sky-600 text-white'
                              : p === 'D'
                              ? 'bg-amber-600 text-white'
                              : 'bg-emerald-600 text-white';
                          return (
                            <button
                              key={p}
                              type="button"
                              onClick={() => updateCandidate(cand.id, { pos: p })}
                              className={`min-h-[36px] min-w-[44px] px-2.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                                active ? activeCls : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {p}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={addBlankCandidate}
                className="w-full min-h-[44px] rounded-xl border border-dashed border-slate-700 hover:border-slate-500 text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Missing Player Row</span>
              </button>
            </div>
          ) : activeTab === 'ocr' ? (
            /* OCR SCREENSHOT IMPORTER */
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFilesSelected}
                className="hidden"
              />

              {scanning && progress ? (
                <div className="rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center mx-auto">
                    <Loader2 className="w-6 h-6 animate-spin" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-100">
                      {progress.stage === 'preprocessing'
                        ? `Cropping & inverting screenshot ${progress.fileIndex + 1} of ${progress.totalFiles}`
                        : progress.stage === 'parsing'
                        ? 'Cleaning & deduplicating player names...'
                        : `Reading roster text (${progress.fileIndex + 1} of ${progress.totalFiles})`}
                    </p>
                    <p className="text-xs text-slate-400 mt-1 truncate max-w-xs mx-auto">
                      {progress.fileName}
                    </p>
                  </div>
                  <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className="h-full bg-sky-500 transition-all duration-200"
                      style={{ width: `${Math.max(6, progress.progress)}%` }}
                    />
                  </div>
                  <p className="text-xs font-mono tabular-nums text-sky-400">
                    {progress.progress}% · Running locally on your device
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full rounded-2xl border-2 border-dashed border-slate-700 hover:border-sky-500/70 bg-slate-900/60 hover:bg-slate-900 px-5 py-8 text-center transition-colors cursor-pointer group"
                >
                  <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center mx-auto mb-3 group-hover:scale-105 transition-transform">
                    <Upload className="w-6 h-6" />
                  </div>
                  <p className="text-base font-bold text-slate-100">
                    Select LeagueApps Screenshots
                  </p>
                  <p className="text-xs text-slate-400 mt-1.5 max-w-sm mx-auto leading-relaxed">
                    Pick 2–3 scrolled roster screenshots at once from your Camera Roll. Dark-mode
                    backgrounds and avatar circles are automatically cropped, inverted, and
                    deduplicated.
                  </p>
                  <span className="inline-flex items-center justify-center gap-2 mt-4 px-5 min-h-[44px] rounded-xl bg-sky-600 text-white text-sm font-semibold">
                    <Camera className="w-4 h-4" />
                    <span>Choose Photos</span>
                  </span>
                </button>
              )}

              {ocrError && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-200 leading-relaxed">
                  {ocrError}
                </div>
              )}

              <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 px-4 py-3 text-xs text-slate-400 space-y-1.5">
                <p className="text-slate-200 font-semibold">Tips for near-100% accuracy</p>
                <p>
                  1. Open your team&apos;s <span className="text-slate-200">Roster</span> tab in
                  LeagueApps Play and take 2–3 overlapping screenshots as you scroll down.
                </p>
                <p>
                  2. Everything runs 100% in your browser via Tesseract Web Worker — no roster
                  photos are uploaded to any server.
                </p>
              </div>
            </div>
          ) : activeTab === 'paste' ? (
            /* PLAIN-TEXT PASTE IMPORTER */
            <div className="space-y-3">
              <label htmlFor="paste-roster-area" className="block text-xs font-medium text-slate-300">
                Paste player names (one per line — optional jersey # and position like{' '}
                <span className="font-mono text-slate-200">#14 Caleb Trapp, F</span> or{' '}
                <span className="font-mono text-slate-200">Carter Walsh (D)</span>)
              </label>
              <textarea
                id="paste-roster-area"
                rows={8}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'#14 Caleb Trapp\nLiam O\'Neil\nCarter Walsh (D)\nHunter Hayes (G)'}
                className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl p-3.5 text-base sm:text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none leading-relaxed"
              />
              <button
                type="button"
                onClick={handleParsePaste}
                disabled={!pasteText.trim()}
                className="w-full min-h-[48px] rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-sm font-bold transition-colors cursor-pointer"
              >
                Parse &amp; Review Names
              </button>
            </div>
          ) : (
            /* SINGLE MANUAL ADD */
            <form onSubmit={handleSingleSubmit} className="space-y-4">
              <div className="space-y-3">
                <div>
                  <label htmlFor="single-player-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Player Name
                  </label>
                  <input
                    id="single-player-name"
                    type="text"
                    value={singleName}
                    onChange={(e) => setSingleName(e.target.value)}
                    placeholder="e.g. Caleb Trapp"
                    required
                    className="w-full min-h-[46px] bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl px-3.5 text-base sm:text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="single-player-num" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Jersey # (optional)
                    </label>
                    <input
                      id="single-player-num"
                      type="text"
                      inputMode="numeric"
                      value={singleNumber}
                      onChange={(e) => setSingleNumber(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
                      placeholder="14"
                      className="w-full min-h-[46px] bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl px-3.5 font-mono tabular-nums text-base sm:text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <span className="block text-xs font-medium text-slate-300 mb-1.5">Position</span>
                    <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                      {(['F', 'D', 'G'] as const).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setSinglePos(p)}
                          className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                            singlePos === p
                              ? p === 'F'
                                ? 'bg-sky-600 text-white'
                                : p === 'D'
                                ? 'bg-amber-600 text-white'
                                : 'bg-emerald-600 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={!singleName.trim()}
                className="w-full min-h-[48px] rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Player to Roster</span>
              </button>
            </form>
          )}
        </div>

        {/* Sticky Footer during Review Checklist */}
        {candidates.length > 0 && (
          <div className="px-4 sm:px-5 py-3.5 border-t border-slate-800 bg-[#0b1220] pb-safe-lines shrink-0 flex items-center gap-2.5">
            <button
              type="button"
              onClick={resetReview}
              className="min-h-[48px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold transition-colors cursor-pointer shrink-0"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleConfirmSave}
              disabled={checkedCount === 0}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Save to Roster ({checkedCount})
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
