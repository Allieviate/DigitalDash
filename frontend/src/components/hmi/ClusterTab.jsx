import React, { useMemo } from 'react';
import { Check, Lock, Wrench, Link2, Pencil, RotateCcw } from 'lucide-react';
import { requestEditLayout } from '../../cluster/editLayoutRequest';
import { useLayoutStore } from '../../hooks/useLayoutStore';
import { useSettings } from '../../contexts/SettingsContext';
import { CLUSTERS } from '../../cluster/registry';
import { useMotionLock } from '../../cluster/useMotionLock';

// ── Shared styles, matching GeneralSettingsTab ────────────────────────────────

const CARD = {
  background: '#18181b',
  border: '1px solid rgba(255,255,255,0.07)',
  borderRadius: 10,
  padding: 14,
  marginBottom: 16,
};

const ACTION = (disabled) => ({
  flex: 1,
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9,
  padding: '13px 16px', borderRadius: 8,
  border: '1px solid rgba(255,255,255,0.1)',
  background: disabled ? 'rgba(255,255,255,0.02)' : 'rgba(255,255,255,0.05)',
  color: disabled ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.8)',
  cursor: disabled ? 'not-allowed' : 'pointer',
  fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11,
  letterSpacing: '0.16em', textTransform: 'uppercase',
});

const SECTION_LABEL = {
  fontFamily: 'Helvetica Neue, sans-serif',
  fontSize: 9,
  letterSpacing: '0.4em',
  textTransform: 'uppercase',
  color: 'rgba(255,255,255,0.25)',
  marginBottom: 16,
};

const NOTE = {
  fontFamily: 'Helvetica Neue, sans-serif',
  fontSize: 12,
  lineHeight: 1.5,
  color: 'rgba(255,255,255,0.45)',
  display: 'flex',
  alignItems: 'flex-start',
  gap: 10,
  background: '#18181b',
  border: '1px solid rgba(255,255,255,0.07)',
  borderRadius: 10,
  padding: '14px 18px',
  marginBottom: 16,
};

const cardStyle = ({ active, disabled }) => ({
  background: active ? 'rgba(204,0,0,0.10)' : '#18181b',
  border: `1px solid ${active ? 'rgba(204,0,0,0.55)' : 'rgba(255,255,255,0.07)'}`,
  borderRadius: 10,
  padding: '16px 20px',
  marginBottom: 12,
  width: '100%',
  textAlign: 'left',
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.38 : 1,
  transition: 'border-color 0.2s ease, background 0.2s ease',
});

/**
 * Pick which instrument the dash draws.
 *
 * One list, not two axes. A cluster carries its own palette, because
 * the crescent's colour ramp and the valley glow are the design rather
 * than decoration laid over it. If that stops being true once there
 * are four of them, this is the place it will show.
 */
export default function ClusterTab() {
  const { settings, updateSetting } = useSettings();
  const { locked, reason } = useMotionLock();
  const { resetLayout } = useLayoutStore();

  // A ?cluster= in the URL beats the saved setting, by design - it is
  // the escape hatch from a layout that renders badly. But it also
  // makes this list look broken: you tap one, the tick moves, and the
  // dash behind the panel does not change. So say so.
  const urlOverride = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('cluster');
  }, []);

  const current = settings.cluster_id;

  return (
    <div>
      {/* Arranging the dash, next to choosing which dash.
          Both are "what the cluster looks like", and the pencil that
          used to do this sat in the dash's corner one stray thumb
          away from edit mode. Parked only, for the same reason the
          layout list is: this ends with the dash in a mode where
          everything moves. */}
      <div style={SECTION_LABEL}>Layout</div>
      <div style={{ ...CARD, display: 'flex', gap: 12 }}>
        <button
          onClick={requestEditLayout}
          disabled={locked}
          data-testid="cluster-edit-layout"
          style={ACTION(locked)}
        >
          <Pencil size={15} />
          Edit layout
        </button>
        <button
          onClick={resetLayout}
          disabled={locked}
          data-testid="cluster-reset-layout"
          style={ACTION(locked)}
        >
          <RotateCcw size={15} />
          Reset layout
        </button>
      </div>

      <div style={SECTION_LABEL}>Layouts</div>

      {urlOverride && (
        <div style={NOTE}>
          <Link2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            The address bar is forcing <strong>{urlOverride}</strong>, which
            overrides this choice. Your selection is still saved and takes
            effect once the dash is opened without <code>?cluster=</code>.
          </span>
        </div>
      )}

      {locked && (
        <div style={NOTE}>
          <Lock size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            {reason === 'moving'
              ? 'Locked while the car is moving. Changing instruments means reading a list, which is not a thing to do at speed.'
              : 'Locked because there is no speed reading. The car has been talking, so losing speed is a fault rather than a bench - and "I cannot tell if we are stopped" has to be read as moving.'}
          </span>
        </div>
      )}

      {CLUSTERS.map((cluster) => {
        const active = cluster.id === current;
        const disabled = !cluster.built || locked;
        return (
          <button
            key={cluster.id}
            type="button"
            disabled={disabled}
            onClick={() => updateSetting('cluster_id', cluster.id)}
            style={cardStyle({ active, disabled })}
            data-testid={`cluster-option-${cluster.id}`}
          >
            <div style={{ flex: 1 }}>
              <div
                style={{
                  fontFamily: 'Helvetica Neue, sans-serif',
                  fontSize: 15,
                  fontWeight: 600,
                  color: 'rgba(255,255,255,0.92)',
                  marginBottom: 4,
                }}
              >
                {cluster.name}
              </div>
              <div
                style={{
                  fontFamily: 'Helvetica Neue, sans-serif',
                  fontSize: 12,
                  color: 'rgba(255,255,255,0.4)',
                }}
              >
                {cluster.blurb}
              </div>
            </div>

            {/* Unbuilt entries are listed rather than hidden. A dash that
              * shows only what exists today says it has two looks and no
              * plans, which is not what is true. */}
            {!cluster.built && (
              <span
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontFamily: 'Helvetica Neue, sans-serif',
                  fontSize: 10,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  color: 'rgba(255,255,255,0.3)',
                }}
              >
                <Wrench size={12} />
                Not built
              </span>
            )}

            {active && cluster.built && (
              <Check size={18} color="#CC0000" style={{ flexShrink: 0 }} />
            )}
          </button>
        );
      })}
    </div>
  );
}
