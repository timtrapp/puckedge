import { createWorker } from 'tesseract.js';
import type { OcrCandidate, Position } from './types';

export interface OcrProgressUpdate {
  fileIndex: number;
  totalFiles: number;
  fileName: string;
  stage: 'preprocessing' | 'recognizing' | 'parsing';
  progress: number; // 0..100 overall
}

export interface OcrBatchResult {
  candidates: OcrCandidate[];
  duplicatesMerged: number;
  darkModeDetectedCount: number;
  rawLineCount: number;
}

const NOISE_EXACT = new Set([
  'schedule',
  'roster',
  'staff',
  'team player',
  'team players',
  'add activity',
  'players',
  'player',
  'coaches',
  'coach',
  'head coach',
  'assistant coach',
  'managers',
  'manager',
  'team manager',
  'parents',
  'family',
  'chat',
  'messages',
  'home',
  'more',
  'settings',
  'profile',
  'leagueapps',
  'leagueapps play',
  'play',
  'edit',
  'search',
  'filter',
  'invite',
  'export',
  'share',
  'calendar',
  'events',
  'rsvp',
  'attending',
  'going',
  'maybe',
  'pending',
  'active',
  'inactive',
  'jersey',
  'position',
  'status',
  'today',
  'tomorrow',
  'yesterday',
  'back',
  'done',
  'cancel',
  'save',
  'close',
  'menu',
  'overview',
  'standings',
  'games',
  'practices',
  'tournaments',
  'notifications',
  'account',
  'sign out',
  'log out',
]);

const NOISE_CONTAINS = [
  'add activity',
  'team player',
  'head coach',
  'assistant coach',
  'team manager',
  'leagueapps',
  'hockey club',
  'youth hockey',
  'ice hockey',
  'athletic',
  'association',
  'division',
  'season',
  'roster',
  'schedule',
  'staff',
  'rsvp',
  'attending',
  'http://',
  'https://',
  '.com',
  '.org',
  '.net',
  '.app',
  '@',
];

const TEAM_HEADER_REGEX =
  /\b(8u|9u|10u|11u|12u|13u|14u|15u|16u|17u|18u|19u|u10|u12|u14|u15|u16|u18|jv|varsity|aaa|aa|tier\s*[123]|squirt|peewee|bantam|midget|mite|202[0-9]|203[0-9])\b/i;

const TIMESTAMP_OR_DATE_REGEX =
  /\b(\d{1,2}:\d{2}(\s*(am|pm))?|\d{1,2}\/\d{1,2}(\/\d{2,4})?|\d{1,3}%|(mon|tue|wed|thu|fri|sat|sun)\b|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s+\d{1,2})\b/i;

function makeId(prefix = 'cand'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

async function loadImageFromFile(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not decode image: ${file.name}`));
    };
    img.src = url;
  });
}

/**
 * Preprocess a LeagueApps mobile screenshot on an off-screen canvas:
 * 1. Crop left ~18% (circular 2-letter avatars) and top/bottom ~12% (iOS status bar & floating buttons).
 * 2. Convert to grayscale and detect dark-mode background (avg luma < 128).
 * 3. Invert dark-mode images so white text on black becomes crisp black text on white,
 *    then normalize contrast for near-100% Tesseract OCR accuracy.
 */
export async function preprocessScreenshotForOcr(file: File): Promise<{
  blob: Blob;
  wasDarkMode: boolean;
}> {
  const { source, width, height, cleanup } = await loadImageFromFile(file);

  try {
    // Only apply LeagueApps mobile crop when image is tall/portrait or standard screenshot
    const isPortraitOrPhone = height >= width * 1.1;
    const cropLeftRatio = isPortraitOrPhone ? 0.18 : 0.12;
    const cropTopRatio = isPortraitOrPhone ? 0.12 : 0.08;
    const cropBottomRatio = isPortraitOrPhone ? 0.12 : 0.08;

    const sx = Math.max(0, Math.round(width * cropLeftRatio));
    const sy = Math.max(0, Math.round(height * cropTopRatio));
    const sw = Math.max(1, width - sx);
    const sh = Math.max(1, Math.round(height * (1 - cropTopRatio - cropBottomRatio)));

    // Scale to optimal width (~1200px) for crisp OCR without excessive mobile RAM use
    const maxTargetWidth = 1400;
    const minTargetWidth = 900;
    let scale = 1;
    if (sw < minTargetWidth) {
      scale = Math.min(2, minTargetWidth / sw);
    } else if (sw > maxTargetWidth) {
      scale = maxTargetWidth / sw;
    }

    const outW = Math.max(1, Math.round(sw * scale));
    const outH = Math.max(1, Math.round(sh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH);

    const imageData = ctx.getImageData(0, 0, outW, outH);
    const data = imageData.data;
    const pixelCount = outW * outH;
    const grayBuffer = new Uint8Array(pixelCount);

    let lumaSum = 0;
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const gray = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      grayBuffer[p] = gray;
      lumaSum += gray;
    }

    const avgLuma = lumaSum / Math.max(1, pixelCount);
    const wasDarkMode = avgLuma < 128;

    // Invert if predominantly dark-mode, and build histogram for gentle contrast stretch
    const hist = new Uint32Array(256);
    for (let p = 0; p < pixelCount; p++) {
      const val = wasDarkMode ? 255 - grayBuffer[p] : grayBuffer[p];
      grayBuffer[p] = val;
      hist[val]++;
    }

    // Find 2nd and 95th percentile to stretch contrast cleanly without crushing anti-aliased strokes
    const lowCut = Math.floor(pixelCount * 0.015);
    const highCut = Math.floor(pixelCount * 0.92);
    let acc = 0;
    let lo = 0;
    let hi = 255;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= lowCut) {
        lo = v;
        break;
      }
    }
    acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= highCut) {
        hi = v;
        break;
      }
    }

    const range = Math.max(30, hi - lo);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      let stretched = ((grayBuffer[p] - lo) * 255) / range;
      if (stretched < 0) stretched = 0;
      else if (stretched > 255) stretched = 255;
      // Push near-white background cleanly to pure white while keeping dark ink sharp
      const finalVal = stretched > 218 ? 255 : Math.round(stretched);
      data[i] = finalVal;
      data[i + 1] = finalVal;
      data[i + 2] = finalVal;
      data[i + 3] = 255;
    }

    ctx.putImageData(imageData, 0, 0);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error('Failed to encode preprocessed image'));
        },
        'image/png',
        1
      );
    });

    return { blob, wasDarkMode };
  } finally {
    cleanup();
  }
}

function smartCapitalizeToken(token: string): string {
  // Preserve intentional mixed case like ONeil, O'Neil, McDavid, MacKinnon, DeAngelo
  const hasUpper = /[A-Z]/.test(token);
  const hasLower = /[a-z]/.test(token);
  if (hasUpper && hasLower) {
    return token;
  }

  // Handle hyphenated or apostrophe-separated parts (e.g. O'NEIL -> O'Neil, SMITH-JONES -> Smith-Jones)
  return token
    .toLowerCase()
    .replace(/(^|['’-])([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

function normalizeDedupKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z]/g, '');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function extractSingleLineCandidate(rawLine: string): {
  name: string;
  number: string;
  pos: Position;
} | null {
  let line = rawLine
    .replace(/[’‘`]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/[|•·▪◦►▸✓✔✕✖★☆©®™<>[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!line || line.length < 4) return null;

  const lower = line.toLowerCase();
  if (NOISE_EXACT.has(lower)) return null;
  if (NOISE_CONTAINS.some((frag) => lower.includes(frag))) return null;
  if (TEAM_HEADER_REGEX.test(line)) return null;
  if (TIMESTAMP_OR_DATE_REGEX.test(line)) return null;

  let pos: Position = 'F';
  let number = '';

  // Extract trailing position hint: "(D)", "- G", ", D", " - Defense", " (Goalie)"
  const posMatch = line.match(/(?:[,\-–/]\s*|\(\s*)(goalie|g|defense|def|d|forward|fwd|f|lw|rw|c|ld|rd)\s*\)?$/i);
  if (posMatch) {
    const rawPos = posMatch[1].toUpperCase();
    if (rawPos === 'G' || rawPos === 'GOALIE') pos = 'G';
    else if (rawPos === 'D' || rawPos === 'DEF' || rawPos === 'DEFENSE' || rawPos === 'LD' || rawPos === 'RD') pos = 'D';
    else pos = 'F';
    line = line.slice(0, posMatch.index).trim();
  }

  // Extract leading jersey number: "#14 Caleb Trapp" or "14. Caleb Trapp" or "14 Caleb Trapp"
  const leadNumMatch = line.match(/^#?\s*(\d{1,2})[.)\-\s]+(.+)$/);
  if (leadNumMatch) {
    number = leadNumMatch[1];
    line = leadNumMatch[2].trim();
  }

  // Extract trailing jersey number: "Caleb Trapp #14"
  const trailNumMatch = line.match(/^(.+?)\s+#(\d{1,2})$/);
  if (trailNumMatch) {
    if (!number) number = trailNumMatch[2];
    line = trailNumMatch[1].trim();
  }

  // Strip stray leading/trailing punctuation
  line = line.replace(/^[^A-Za-z]+|[^A-Za-z.]+$/g, '').trim();
  if (!line || line.length < 4) return null;

  // Re-check noise after stripping numbers/punctuation
  const cleanedLower = line.toLowerCase();
  if (NOISE_EXACT.has(cleanedLower)) return null;

  // Reject lines still containing digits (unlikely to be a clean player name)
  if (/\d/.test(line)) return null;

  // Tokenize name
  const rawTokens = line.split(/\s+/).filter(Boolean);

  // Strip stray 1-letter OCR artifact at the very start or end unless it's an initial like "J.R." or "St."
  while (rawTokens.length > 2 && rawTokens[0].length === 1) {
    rawTokens.shift();
  }
  while (rawTokens.length > 2 && rawTokens[rawTokens.length - 1].length === 1) {
    rawTokens.pop();
  }

  // Must be 2 to 4 tokens (First Last, First Middle Last, First De La Cruz)
  if (rawTokens.length < 2 || rawTokens.length > 4) return null;

  // Validate each token looks like a real name part
  const nameTokenRegex = /^[A-Za-z][A-Za-z'.-]*[A-Za-z.]?$/;
  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (!nameTokenRegex.test(tok)) return null;
    // Disallow single/two-letter garbage unless common name particle/suffix
    const alphaLen = tok.replace(/[^A-Za-z]/g, '').length;
    const isAllowedShort = /^(jr\.?|sr\.?|ii|iii|iv|st\.?|de|la|le|da|di|du|el|al|mc|o'|j\.?r\.?|t\.?j\.?|a\.?j\.?|c\.?j\.?|d\.?j\.?|j\.?j\.?|j\.?d\.?)$/i.test(tok);
    if (alphaLen < 2 && !isAllowedShort) return null;
    if (tok.length > 22) return null;
  }

  // Reject if all tokens are tiny (e.g. "CT JD" avatar initial remnants)
  const hasRealWord = rawTokens.some((t) => t.replace(/[^A-Za-z]/g, '').length >= 3);
  if (!hasRealWord) return null;

  // Reject if any token is a known UI header word
  if (rawTokens.some((t) => NOISE_EXACT.has(t.toLowerCase()))) return null;

  const formattedName = rawTokens.map(smartCapitalizeToken).join(' ');
  return { name: formattedName, number, pos };
}

/**
 * Parse one or more text blocks (from OCR screenshots or manual paste) and deduplicate
 * overlapping players across scrolled screenshots.
 */
export function parseAndDeduplicateRosterText(
  sources: Array<{ text: string; sourceFile?: string }>
): { candidates: OcrCandidate[]; duplicatesMerged: number; rawLineCount: number } {
  const candidates: OcrCandidate[] = [];
  const dedupKeys: string[] = [];
  let duplicatesMerged = 0;
  let rawLineCount = 0;

  for (const src of sources) {
    const lines = src.text.split(/\r?\n/);
    for (const rawLine of lines) {
      if (!rawLine.trim()) continue;
      rawLineCount++;

      const parsed = extractSingleLineCandidate(rawLine);
      if (!parsed) continue;

      const key = normalizeDedupKey(parsed.name);
      if (key.length < 4) continue;

      // Exact or near-duplicate (1-char OCR hiccup across overlapping scrolled shots)
      let matchedIdx = dedupKeys.indexOf(key);
      if (matchedIdx === -1 && key.length >= 8) {
        matchedIdx = dedupKeys.findIndex(
          (existing) => existing.length >= 8 && levenshtein(existing, key) <= 1
        );
      }

      if (matchedIdx !== -1) {
        duplicatesMerged++;
        // Enrich existing candidate if the new match has a jersey number or apostrophe spelling
        const existing = candidates[matchedIdx];
        if (!existing.number && parsed.number) {
          existing.number = parsed.number;
        }
        if (existing.pos === 'F' && parsed.pos !== 'F') {
          existing.pos = parsed.pos;
        }
        if (!existing.name.includes("'") && parsed.name.includes("'")) {
          existing.name = parsed.name;
        }
        continue;
      }

      dedupKeys.push(key);
      candidates.push({
        id: makeId('ocr'),
        name: parsed.name,
        pos: parsed.pos,
        number: parsed.number,
        checked: true,
        sourceFile: src.sourceFile,
      });
    }
  }

  return { candidates, duplicatesMerged, rawLineCount };
}

/**
 * Run client-side Tesseract.js OCR across multiple screenshots using ONE shared Web Worker,
 * preprocessing each screenshot for dark-mode LeagueApps layouts, and always terminating the worker.
 */
export async function runLeagueAppsOcrBatch(
  files: File[],
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<OcrBatchResult> {
  if (files.length === 0) {
    return { candidates: [], duplicatesMerged: 0, darkModeDetectedCount: 0, rawLineCount: 0 };
  }

  let currentFileIndex = 0;
  let currentFileName = files[0].name;

  const worker = await createWorker('eng', 1, {
    logger: (msg) => {
      if (msg.status === 'recognizing text' && typeof msg.progress === 'number') {
        const fileSlice = 100 / files.length;
        const overall = Math.min(
          98,
          Math.round(currentFileIndex * fileSlice + (0.2 + msg.progress * 0.8) * fileSlice)
        );
        onProgress?.({
          fileIndex: currentFileIndex,
          totalFiles: files.length,
          fileName: currentFileName,
          stage: 'recognizing',
          progress: overall,
        });
      }
    },
  });

  const extractedTexts: Array<{ text: string; sourceFile: string }> = [];
  let darkModeDetectedCount = 0;

  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      currentFileIndex = i;
      currentFileName = file.name;

      const fileSlice = 100 / files.length;
      onProgress?.({
        fileIndex: i,
        totalFiles: files.length,
        fileName: file.name,
        stage: 'preprocessing',
        progress: Math.round(i * fileSlice + fileSlice * 0.1),
      });

      const { blob, wasDarkMode } = await preprocessScreenshotForOcr(file);
      if (wasDarkMode) darkModeDetectedCount++;

      const result = await worker.recognize(blob);
      extractedTexts.push({
        text: result.data.text || '',
        sourceFile: file.name,
      });
    }

    onProgress?.({
      fileIndex: files.length - 1,
      totalFiles: files.length,
      fileName: files[files.length - 1].name,
      stage: 'parsing',
      progress: 99,
    });

    const parsed = parseAndDeduplicateRosterText(extractedTexts);
    return {
      candidates: parsed.candidates,
      duplicatesMerged: parsed.duplicatesMerged,
      darkModeDetectedCount,
      rawLineCount: parsed.rawLineCount,
    };
  } finally {
    await worker.terminate();
  }
}
