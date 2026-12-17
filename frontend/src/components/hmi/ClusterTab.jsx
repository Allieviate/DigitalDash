import React, { useMemo } from 'react';
import { Check, Lock, Wrench, Link2 } from 'lucide-react';
import { useSettings } from '../../contexts/SettingsContext';
import { CLUSTERS } from '../../cluster/registry';
import { useMotionLock } from '../../cluster/useMotionLock';

// ── Shared styles, matching GeneralSettingsTab ────────────────────────────────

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
      <div style={SECTION_LABEL}>Cluster</div>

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
