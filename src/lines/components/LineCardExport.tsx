import { forwardRef } from 'react';
import type { Player, TeamPreset } from '../types';
import { getAbsentPlayers, getBenchSkaters, getDressedCounts } from '../lineupLogic';

interface LineCardExportProps {
  preset: TeamPreset;
}

const LineCardExport = forwardRef<HTMLDivElement, LineCardExportProps>(function LineCardExport(
  { preset },
  ref
) {
  const playerMap = new Map<string, Player>();
  preset.roster.forEach((p) => playerMap.set(p.id, p));

  const counts = getDressedCounts(preset);
  const bench = getBenchSkaters(preset);
  const absent = getAbsentPlayers(preset);

  const starterPlayer = preset.goalies.starterId ? playerMap.get(preset.goalies.starterId) : null;
  const backupPlayer = preset.goalies.backupId ? playerMap.get(preset.goalies.backupId) : null;

  const starterLabel = starterPlayer
    ? `${starterPlayer.number ? `#${starterPlayer.number} ` : ''}${starterPlayer.name}`
    : preset.goalies.guestStarter.trim() || 'TBD';
  const backupLabel = backupPlayer
    ? `${backupPlayer.number ? `#${backupPlayer.number} ` : ''}${backupPlayer.name}`
    : preset.goalies.guestBackup.trim() || 'None';

  const renderSlotCell = (roleLabel: string, playerId: string | null, accentColor: string) => {
    const p = playerId ? playerMap.get(playerId) : null;
    return (
      <div
        style={{
          background: p ? '#111a2e' : '#0d1424',
          border: p ? '1px solid #1e2d4a' : '1px dashed #1e293b',
          borderRadius: '10px',
          padding: '9px 10px',
          minHeight: '52px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '3px',
          }}
        >
          <span
            style={{
              fontSize: '10px',
              fontWeight: 800,
              letterSpacing: '0.08em',
              color: accentColor,
            }}
          >
            {roleLabel}
          </span>
          {p && p.number && (
            <span
              style={{
                fontSize: '10px',
                fontWeight: 700,
                color: '#94a3b8',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }}
            >
              #{p.number}
            </span>
          )}
        </div>
        <div
          style={{
            fontSize: '13px',
            fontWeight: p ? 700 : 500,
            color: p ? '#f8fafc' : '#475569',
            lineHeight: 1.2,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {p ? p.name : 'Open'}
        </div>
      </div>
    );
  };

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        left: '-10000px',
        top: 0,
        width: '600px',
        pointerEvents: 'none',
        zIndex: -1,
      }}
    >
      <div
        ref={ref}
        style={{
          width: '600px',
          background: '#090d16',
          color: '#f8fafc',
          fontFamily: "'DM Sans', system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          fontVariantNumeric: 'tabular-nums',
          padding: '26px',
          borderRadius: '20px',
          border: '1px solid #1e2d4a',
          boxSizing: 'border-box',
        }}
      >
        {/* Brand + Game Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: '16px',
            borderBottom: '1px solid #1e2d4a',
            marginBottom: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '11px',
                background: 'linear-gradient(135deg, #0284c7, #38bdf8)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <ellipse cx="12" cy="9.5" rx="8.5" ry="3.8" fill="#090d16" stroke="#f8fafc" strokeWidth="1.5" />
                <path
                  d="M3.5 9.5V14.5C3.5 16.6 7.3 18.3 12 18.3C16.7 18.3 20.5 16.6 20.5 14.5V9.5"
                  fill="#0f172a"
                  stroke="#f8fafc"
                  strokeWidth="1.5"
                />
                <path
                  d="M8.5 9.5L11.5 11.2L15.8 8.3"
                  stroke="#38bdf8"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: '20px',
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  color: '#f8fafc',
                  lineHeight: 1.15,
                }}
              >
                {preset.teamName || 'Game-Day Lineup'}
              </div>
              <div style={{ fontSize: '12px', fontWeight: 500, color: '#94a3b8', marginTop: '3px' }}>
                {preset.gameLabel.trim() || 'Official Game Line Chart'} · {counts.skaters} Skaters ·{' '}
                {counts.goalies} Goalie{counts.goalies === 1 ? '' : 's'}
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ fontSize: '14px', fontWeight: 800, color: '#f8fafc' }}>
              PuckEdge<span style={{ color: '#38bdf8' }}>.app</span>
            </div>
            <div style={{ fontSize: '10px', fontWeight: 600, color: '#64748b', marginTop: '2px' }}>
              LINEUP CARD
            </div>
          </div>
        </div>

        {/* Starting Goalie & Backup */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '10px',
            marginBottom: '18px',
          }}
        >
          <div
            style={{
              background: '#0d1e2b',
              border: '1px solid #0e4a6e',
              borderRadius: '12px',
              padding: '10px 14px',
            }}
          >
            <div style={{ fontSize: '10px', fontWeight: 800, letterSpacing: '0.08em', color: '#38bdf8' }}>
              G1 · STARTING GOALIE
            </div>
            <div style={{ fontSize: '15px', fontWeight: 800, color: '#f8fafc', marginTop: '3px' }}>
              {starterLabel}
            </div>
          </div>
          <div
            style={{
              background: '#111a2e',
              border: '1px solid #1e2d4a',
              borderRadius: '12px',
              padding: '10px 14px',
            }}
          >
            <div style={{ fontSize: '10px', fontWeight: 800, letterSpacing: '0.08em', color: '#94a3b8' }}>
              G2 · BACKUP GOALIE
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#cbd5e1', marginTop: '3px' }}>
              {backupLabel}
            </div>
          </div>
        </div>

        {/* 4 Forward Lines */}
        <div style={{ marginBottom: '18px' }}>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 800,
              letterSpacing: '0.08em',
              color: '#38bdf8',
              marginBottom: '8px',
            }}
          >
            FORWARD LINES
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {preset.forwardLines.map((line, idx) => (
              <div
                key={idx}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '48px 1fr 1fr 1fr',
                  gap: '8px',
                  alignItems: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 800,
                    color: '#64748b',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  }}
                >
                  L{idx + 1}
                </div>
                {renderSlotCell('LW', line.lw, '#38bdf8')}
                {renderSlotCell('C', line.c, '#38bdf8')}
                {renderSlotCell('RW', line.rw, '#38bdf8')}
              </div>
            ))}
          </div>
        </div>

        {/* 3 Defense Pairs */}
        <div>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 800,
              letterSpacing: '0.08em',
              color: '#fbbf24',
              marginBottom: '8px',
            }}
          >
            DEFENSE PAIRS
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {preset.defensePairs.map((pair, idx) => (
              <div
                key={idx}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '48px 1fr 1fr',
                  gap: '8px',
                  alignItems: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 800,
                    color: '#64748b',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  }}
                >
                  D{idx + 1}
                </div>
                {renderSlotCell('LD', pair.ld, '#fbbf24')}
                {renderSlotCell('RD', pair.rd, '#fbbf24')}
              </div>
            ))}
          </div>
        </div>

        {/* Extra Skaters / Scratched Footer */}
        {(bench.length > 0 || absent.length > 0) && (
          <div
            style={{
              marginTop: '16px',
              paddingTop: '12px',
              borderTop: '1px solid #1e2d4a',
              fontSize: '11px',
              color: '#94a3b8',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            {bench.length > 0 && (
              <div>
                <strong style={{ color: '#cbd5e1' }}>Extra Skaters:</strong>{' '}
                {bench.map((p) => (p.number ? `#${p.number} ${p.name}` : p.name)).join(' · ')}
              </div>
            )}
            {absent.length > 0 && (
              <div>
                <strong style={{ color: '#f87171' }}>Out / Scratched:</strong>{' '}
                {absent.map((p) => p.name).join(' · ')}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

export default LineCardExport;
