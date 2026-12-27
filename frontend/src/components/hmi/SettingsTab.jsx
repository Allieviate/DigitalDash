import React, { useState } from 'react';
import { X, Activity, Sliders, Wifi, ChevronRight } from 'lucide-react';
import DiagnosticsTab from './DiagnosticsTab';
import ConnectivityTab from './ConnectivityTab';
import { Settings2, Smartphone, LayoutGrid, Car } from 'lucide-react'; 
import GeneralSettingsTab from './GeneralSettingsTab';
import ClusterTab from './ClusterTab';
import AndroidAutoTab from './AndroidAutoTab';
import { useSettings } from '../../contexts/SettingsContext';
import { VTEC_COLORS, VTEC_COLOR_DEFAULT } from '../../cluster/theme';
import { clusterById, DEFAULT_CLUSTER_ID } from '../../cluster/registry';
import { COLORS } from '../../cluster/theme';

const SHIFT_LIGHT_STYLES = [
  { id: 'classic', label: 'Classic', hint: 'Single orange-red bar' },
  { id: 'sequential', label: 'Sequential', hint: 'Green through amber into red' },
];

// The four info gauges, and which of them the car cannot feed yet.
// Fuel and oil pressure need senders wired into KPro analog inputs;
// nothing in the Hondata broadcast carries either.
const GAUGE_TOGGLES = [
  { key: 'coolant', label: 'Coolant temperature' },
  { key: 'battery', label: 'Battery voltage' },
  {
    key: 'fuel',
    label: 'Fuel level',
    note: 'No source until a sender is wired to a KPro analog input.',
  },
  {
    key: 'oil_pressure',
    label: 'Oil pressure',
    note: 'No source until a sender is wired to a KPro analog input.',
  },
];

// ── Vehicle Parameters Tab with RPM & Shift Light Controls ──
const VehicleParamsTab = () => {
  const { settings, updateSetting } = useSettings();

  // Read from persisted settings, fallback to defaults
  const shiftStyle = settings.shift_light_style ?? 'classic';
  const yellowShift = settings.yellow_shift ?? 7000;
  const redShift = settings.red_shift ?? 7800;
  const redline = settings.redline ?? 8500;
  const milBorders = settings.mil_borders ?? false;
  const gaugeVisibility = settings.gauge_visibility ?? {};

  const setShiftStyle = (val) => updateSetting('shift_light_style', val);
  const setYellowShift = (val) => updateSetting('yellow_shift', val);
  const setRedShift = (val) => updateSetting('red_shift', val);
  const setRedline = (val) => updateSetting('redline', val);
  const setMilBorders = (val) => updateSetting('mil_borders', val);
  const vtecColor = settings.vtec_color ?? VTEC_COLOR_DEFAULT;
  const setVtecColor = (val) => updateSetting('vtec_color', val);
  /* Greyed rather than hidden on a cluster with no VTEC indicator:
     the owner's rule for every control whose thing is absent. */
  const activeCluster = clusterById(settings.cluster_id ?? DEFAULT_CLUSTER_ID);
  const vtecApplies = Boolean(activeCluster && activeCluster.vtecIndicator);
  const setGaugeVisible = (key, val) =>
    updateSetting('gauge_visibility', { ...gaugeVisibility, [key]: val });

  // A helper component for our custom sliders
  const CustomSlider = ({ label, value, min, max, step, onChange, color, hint }) => (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.5)' }}>
          {label}
        </span>
        <span style={{ fontFamily: 'monospace', fontSize: 14, fontWeight: 'bold', color: color }}>
          {value} RPM
        </span>
      </div>
      <input 
        type="range" 
        min={min} 
        max={max} 
        step={step} 
        value={value} 
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          width: '100%',
          appearance: 'none',
          height: '4px',
          background: 'rgba(255,255,255,0.1)',
          borderRadius: '2px',
          outline: 'none',
          cursor: 'pointer'
        }}
        className={`slider-${color.replace('#', '')}`}
      />
      {hint && (
        <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.32)', marginTop: 6 }}>
          {hint}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-8 h-full">
      
      {/* ── RPM & Shift Lights Section ── */}
      <div style={{ background: '#18181b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '24px' }}>
        <h3 style={{ fontFamily: 'Orbitron, sans-serif', fontSize: 16, color: '#fff', marginBottom: 20, letterSpacing: '0.1em' }}>
          RPM & SHIFT LIGHTS
        </h3>

        {/* Style picker */}
        <div style={{ marginBottom: 28 }}>
          <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.5)', marginBottom: 10 }}>
            Style
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {SHIFT_LIGHT_STYLES.map(option => {
              const isActive = shiftStyle === option.id;
              return (
                <button
                  key={option.id}
                  onClick={() => setShiftStyle(option.id)}
                  data-testid={`shift-style-${option.id}`}
                  style={{
                    flex: 1,
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 8,
                    cursor: 'pointer',
                    background: isActive ? 'rgba(204,0,0,0.12)' : 'rgba(255,255,255,0.03)',
                    border: isActive ? '1px solid rgba(204,0,0,0.55)' : '1px solid rgba(255,255,255,0.08)',
                    transition: 'all 0.18s ease',
                  }}
                >
                  <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12, color: isActive ? '#fff' : 'rgba(255,255,255,0.7)', marginBottom: 3 }}>
                    {option.label}
                  </div>
                  <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)' }}>
                    {option.hint}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <CustomSlider 
          label="Stage 1 (Yellow)" 
          value={yellowShift} min={3000} max={9000} step={100} 
          onChange={setYellowShift} color="#FBBF24"
          hint="First lamp lights here."
        />
        
        <CustomSlider 
          label="Stage 2 (Red)" 
          value={redShift} min={3000} max={9000} step={100} 
          onChange={setRedShift} color="#EF4444"
          hint="Lamps at or past this point go full red."
        />
        
        <CustomSlider 
          label="Hard Redline" 
          value={redline} min={5000} max={10000} step={100} 
          onChange={setRedline} color="#DC2626"
          hint="Last lamp lights here, and the bar starts flashing."
        />
      </div>

      {/* ── Warning Lights Section ── */}
      <div style={{ background: '#18181b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '24px' }}>
        <h3 style={{ fontFamily: 'Orbitron, sans-serif', fontSize: 16, color: '#fff', marginBottom: 20, letterSpacing: '0.1em' }}>
          WARNING LIGHTS
        </h3>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
           <div>
             <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>
               Show borders around tell-tales
             </div>
             <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
               Off means the icons sit directly on the background.
             </div>
           </div>
           <input type="checkbox" checked={milBorders} onChange={(e) => setMilBorders(e.target.checked)} style={{ transform: 'scale(1.5)', accentColor: '#EF4444' }}/>
        </div>

        {/* VTEC lit colour. Swatches rather than a dropdown: the thing
            being chosen is a colour, so the control should show the
            colour. Each button carries its own name for screen readers
            and for anyone who cannot tell the two apart. */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, paddingTop: 24, borderTop: '1px solid rgba(255,255,255,0.07)' }}>
           <div>
             <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>
               VTEC colour
             </div>
             <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
               {vtecApplies
                 ? 'Only when it engages. Unlit it matches the other tell-tales.'
                 : `No VTEC indicator on ${activeCluster ? activeCluster.name : 'this cluster'}`}
             </div>
           </div>
           <div style={{ display: 'flex', gap: 10 }}>
             {Object.entries(VTEC_COLORS).map(([name, hex]) => {
               const chosen = vtecColor === name;
               return (
                 <button
                   key={name}
                   type="button"
                   onClick={() => vtecApplies && setVtecColor(name)}
                   disabled={!vtecApplies}
                   aria-pressed={chosen}
                   aria-label={name}
                   data-testid={`vtec-color-${name}`}
                   style={{
                     width: 46, height: 46, borderRadius: 8,
                     cursor: vtecApplies ? 'pointer' : 'default',
                     background: hex,
                     opacity: vtecApplies ? 1 : 0.3,
                     border: chosen ? '3px solid #fff' : '3px solid rgba(255,255,255,0.12)',
                     outline: 'none',
                   }}
                 />
               );
             })}
           </div>
        </div>

      </div>

      {/* ── Gauges Section ── */}
      <div style={{ background: '#18181b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '24px' }}>
        <h3 style={{ fontFamily: 'Orbitron, sans-serif', fontSize: 16, color: '#fff', marginBottom: 8, letterSpacing: '0.1em' }}>
          GAUGES
        </h3>
        <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginBottom: 20, lineHeight: 1.5 }}>
          Switch a gauge off and it is gone. Leave one on with nothing
          feeding it and it sits dimmed showing dashes, then comes alive
          on its own once the signal arrives.
        </div>

        {GAUGE_TOGGLES.map(({ key, label, note }) => (
          <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>
                {label}
              </div>
              {note && (
                <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
                  {note}
                </div>
              )}
            </div>
            <input
              type="checkbox"
              checked={gaugeVisibility[key] !== false}
              onChange={(e) => setGaugeVisible(key, e.target.checked)}
              style={{ transform: 'scale(1.5)', accentColor: '#0EA5E9' }}
            />
          </div>
        ))}
      </div>

    </div>
  );
};

// ── Nav config ───────────────────────────────────────────────────────────────

const NAV_ITEMS = [
  { id: 'cluster',      label: 'Cluster',             icon: LayoutGrid,  component: ClusterTab },
  { id: 'diagnostics',  label: 'Live Diagnostics',    icon: Activity,    component: DiagnosticsTab },
  { id: 'general',      label: 'General Settings',    icon: Settings2,   component: GeneralSettingsTab },
  { id: 'vehicle',      label: 'Vehicle Parameters',  icon: Sliders,     component: VehicleParamsTab },
  { id: 'connectivity', label: 'Connectivity',         icon: Wifi,        component: ConnectivityTab },
  { id: 'androidauto',  label: 'Android Auto Options', icon: Car,        component: AndroidAutoTab },
];

// ── Main component ────────────────────────────────────────────────────────────

export default function Settings({ onClose }) {
  const [activeTab, setActiveTab] = useState('diagnostics');
  const activeItem = NAV_ITEMS.find(n => n.id === activeTab);
  const ActiveContent = activeItem?.component ?? DiagnosticsTab;

  // Handle close - use prop if provided, otherwise go back
  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      window.history.back();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 w-full h-full flex overflow-hidden"
      style={{ background: COLORS.scrim, fontFamily: 'Helvetica Neue, Arial, sans-serif' }}
    >
      {/* Scanline texture */}
      <div
        className="absolute inset-0 pointer-events-none z-0"
        style={{
          backgroundImage:
            'repeating-linear-gradient(to bottom, rgba(255,255,255,0.010) 0px, rgba(255,255,255,0.010) 1px, transparent 1px, transparent 3px)',
        }}
      />

      {/* ── Left Sidebar ── */}
      <aside
        className="relative z-10 flex flex-col"
        style={{
          width: 240,
          minWidth: 240,
          background: '#0c0c0f',
          borderRight: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        {/* Brand / Title */}
        <div style={{ padding: '28px 24px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ fontSize: 9, letterSpacing: '0.4em', color: 'rgba(255,255,255,0.25)', textTransform: 'uppercase', marginBottom: 6 }}>
            Project Fran
          </div>
          <div style={{ fontSize: 15, fontWeight: 600, letterSpacing: '0.08em', color: '#fff', textTransform: 'uppercase' }}>
            Settings
          </div>
        </div>

        {/* Nav Items */}
        <nav className="flex-1" style={{ padding: '16px 12px' }}>
          {NAV_ITEMS.map(item => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  width: '100%',
                  padding: '11px 14px',
                  borderRadius: 6,
                  marginBottom: 4,
                  border: 'none',
                  cursor: 'pointer',
                  background: isActive ? 'rgba(204,0,0,0.12)' : 'transparent',
                  borderLeft: isActive ? '2px solid #CC0000' : '2px solid transparent',
                  transition: 'all 0.18s ease',
                }}
                onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; }}
                onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
              >
                <Icon
                  size={15}
                  style={{ color: isActive ? '#CC0000' : 'rgba(255,255,255,0.35)', flexShrink: 0 }}
                />
                <span
                  style={{
                    fontSize: 11,
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    color: isActive ? '#fff' : 'rgba(255,255,255,0.45)',
                    fontWeight: isActive ? 500 : 400,
                    flex: 1,
                    textAlign: 'left',
                  }}
                >
                  {item.label}
                </span>
                {isActive && <ChevronRight size={12} style={{ color: '#CC0000', opacity: 0.7 }} />}
              </button>
            );
          })}
        </nav>

        {/* Back to Dash button */}
        <div style={{ padding: '16px 12px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <button
            onClick={handleClose}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              width: '100%',
              padding: '11px 14px',
              borderRadius: 6,
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'transparent',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = 'rgba(204,0,0,0.15)';
              e.currentTarget.style.borderColor = 'rgba(204,0,0,0.5)';
              e.currentTarget.querySelector('span').style.color = '#fff';
              e.currentTarget.querySelector('svg').style.color = '#CC0000';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = 'transparent';
              e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)';
              e.currentTarget.querySelector('span').style.color = 'rgba(255,255,255,0.35)';
              e.currentTarget.querySelector('svg').style.color = 'rgba(255,255,255,0.25)';
            }}
          >
            <X size={14} style={{ color: 'rgba(255,255,255,0.25)', transition: 'color 0.2s' }} />
            <span style={{ fontSize: 11, letterSpacing: '0.15em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.35)', fontWeight: 400, transition: 'color 0.2s' }}>
              Back to Dash
            </span>
          </button>
        </div>
      </aside>

      {/* ── Main Content ── */}
      <main className="relative z-10 flex-1 flex flex-col overflow-hidden">
        {/* Content header */}
        <div
          style={{
            padding: '28px 36px 20px',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div style={{ fontSize: 9, letterSpacing: '0.4em', color: 'rgba(255,255,255,0.25)', textTransform: 'uppercase', marginBottom: 6 }}>
            Configuration
          </div>
          <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '0.06em', color: '#fff', textTransform: 'uppercase' }}>
            {activeItem?.label}
          </div>
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-auto" style={{ padding: '36px' }}>
          <ActiveContent />
        </div>
      </main>
    </div>
  );
}

// Named export for compatibility with App.js
export { Settings as SettingsPanel };
