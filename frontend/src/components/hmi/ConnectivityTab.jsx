import React, { useState, useEffect } from 'react';
import { Wifi, Bluetooth, Volume2 } from 'lucide-react';
import { useSettings } from '../../contexts/SettingsContext';
import { controlIsLit } from '../../lib/receiving';
import {
  wifiLine, bluetoothLine, wifiIsOn, bluetoothIsOn, radioIsControllable,
} from '../../lib/connectivityLines';

import WifiNetworks from './WifiNetworks';
import BluetoothDevices from './BluetoothDevices';

import { API_URL } from '../../apiUrl';

// ── Shared style constants ────────────────────────────────────────────────────

const SECTION_LABEL = {
  fontFamily: 'Helvetica Neue, sans-serif',
  fontSize: 9,
  letterSpacing: '0.4em',
  textTransform: 'uppercase',
  color: 'rgba(255,255,255,0.25)',
  marginBottom: 16,
};

const CARD = {
  background: '#18181b',
  border: '1px solid rgba(255,255,255,0.07)',
  borderRadius: 10,
  padding: '8px 28px',
  marginBottom: 16,
};

const minMaxLabel = {
  fontFamily: 'Helvetica Neue, sans-serif',
  fontSize: 8,
  letterSpacing: '0.2em',
  color: 'rgba(255,255,255,0.15)',
};

// ── Pill Toggle ──────────────────────────────────────────────────────────────

function PillToggle({ enabled, onChange, accentColor = '#CC0000', glowColor = 'rgba(204,0,0,0.5)' }) {
  return (
    <button
      onClick={() => onChange(!enabled)}
      style={{
        width: 44,
        height: 24,
        borderRadius: 12,
        border: 'none',
        cursor: 'pointer',
        background: enabled ? accentColor : 'rgba(255,255,255,0.1)',
        position: 'relative',
        transition: 'background 0.25s ease',
        boxShadow: enabled ? `0 0 12px ${glowColor}` : 'none',
        flexShrink: 0,
      }}
    >
      <div style={{
        position: 'absolute',
        top: 3,
        left: enabled ? 23 : 3,
        width: 18,
        height: 18,
        borderRadius: '50%',
        background: '#fff',
        transition: 'left 0.25s ease',
      }} />
    </button>
  );
}

// ── Toggle Row ───────────────────────────────────────────────────────────────

/**
 * Same shape as the one in GeneralSettingsTab, including its
 * unavailable state. The markup is duplicated between the two tabs,
 * which is worth collapsing one day - but the logic that decides
 * whether a control reads as on is shared via controlIsLit, and that
 * is the part that must not drift.
 */
function ToggleRow({
  icon: Icon, label, sublabel, enabled, onChange, accentColor, glowColor, last,
  unavailable = false, unavailableReason = null,
}) {
  const lit = controlIsLit(enabled, unavailable);
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '16px 0',
      borderBottom: last ? 'none' : '1px solid rgba(255,255,255,0.05)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <Icon
          size={16}
          style={{
            color: lit ? (accentColor || '#CC0000') : 'rgba(255,255,255,0.2)',
            transition: 'color 0.25s',
            flexShrink: 0,
            opacity: unavailable ? 0.5 : 1,
          }}
        />
        <div>
          <div style={{
            fontFamily: 'Helvetica Neue, sans-serif',
            fontSize: 12,
            letterSpacing: '0.06em',
            color: unavailable ? 'rgba(255,255,255,0.3)'
              : lit ? '#fff' : 'rgba(255,255,255,0.45)',
            transition: 'color 0.2s',
          }}>
            {label}
          </div>
          {(unavailable ? unavailableReason : sublabel) && (
            <div style={{
              fontFamily: 'Helvetica Neue, sans-serif',
              fontSize: 9,
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: unavailable ? 'rgba(245,158,11,0.65)'
                : lit ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.15)',
              marginTop: 3,
              transition: 'color 0.2s',
            }}>
              {unavailable ? unavailableReason : sublabel}
            </div>
          )}
        </div>
      </div>
      <div style={{ opacity: unavailable ? 0.3 : 1, pointerEvents: unavailable ? 'none' : 'auto' }}>
        <PillToggle
          enabled={lit}
          onChange={unavailable ? () => {} : onChange}
          accentColor={accentColor}
          glowColor={glowColor}
        />
      </div>
    </div>
  );
}

// ── Volume Slider ─────────────────────────────────────────────────────────────

function VolumeSlider({ value, onChange, unavailable = false, unavailableReason = null }) {
  const pct = value;
  const trackFill = unavailable ? 'rgba(255,255,255,0.12)' : '#2563EB';

  return (
    <div style={{ padding: '16px 0', opacity: unavailable ? 0.45 : 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Volume2
            size={16}
            style={{ color: 'rgba(255,255,255,0.3)', flexShrink: 0 }}
          />
          <span style={{
            fontFamily: 'Helvetica Neue, sans-serif',
            fontSize: 12,
            letterSpacing: '0.06em',
            color: 'rgba(255,255,255,0.65)',
          }}>
            Master Volume
          </span>
          {unavailable && unavailableReason && (
            <span style={{
              fontFamily: 'Helvetica Neue, sans-serif',
              fontSize: 9,
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: 'rgba(245,158,11,0.65)',
            }}>
              {unavailableReason}
            </span>
          )}
        </div>
        <span style={{
          fontFamily: 'monospace',
          fontSize: 18,
          fontWeight: 700,
          color: trackFill,
          minWidth: 36,
          textAlign: 'right',
        }}>
          {value}
        </span>
      </div>

      {/* Custom slider */}
      <div style={{ position: 'relative', height: 20, display: 'flex', alignItems: 'center' }}>
        <div style={{
          position: 'absolute', left: 0, right: 0, height: 4,
          borderRadius: 2, background: 'rgba(255,255,255,0.08)',
        }} />
        <div style={{
          position: 'absolute', left: 0,
          width: `${pct}%`, height: 4,
          borderRadius: 2,
          background: `linear-gradient(to right, rgba(37,99,235,0.4), ${trackFill})`,
          transition: 'width 0.08s ease',
          boxShadow: `0 0 8px ${trackFill}66`,
        }} />
        <input
          type="range" min={0} max={100} step={1} value={value}
          disabled={unavailable}
          onChange={e => { if (!unavailable) onChange(Number(e.target.value)); }}
          style={{
            position: 'absolute', inset: 0, width: '100%', height: '100%',
            opacity: 0, cursor: unavailable ? 'default' : 'pointer', margin: 0,
          }}
        />
        <div style={{
          position: 'absolute',
          left: `calc(${pct}% - 8px)`,
          width: 16, height: 16, borderRadius: '50%',
          background: trackFill,
          boxShadow: `0 0 10px ${trackFill}`,
          pointerEvents: 'none',
          transition: 'left 0.08s ease',
        }} />
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
        <span style={minMaxLabel}>0</span>
        <span style={minMaxLabel}>100</span>
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function ConnectivityTab() {
  const { settings, updateSetting } = useSettings();
  /* wifi_enabled and bluetooth_enabled are gone from here: they were
   * stored switch positions that nothing on the Pi ever read. The
   * rows below report the real radios instead. */
  const volume = settings.chime_volume ?? 72;
  const setVolume = (val) => updateSetting('chime_volume', val);
  /* Real system state, replacing two switches that wrote a settings
   * key nothing read. The backend answers with an availability and a
   * reason, so a missing NetworkManager or a dead adapter says so in
   * words rather than being drawn as "off" - "off" and "we cannot
   * tell" are different answers and the driver is owed the
   * difference. */
  const [wifi, setWifi] = useState(null);
  const [bt, setBt] = useState(null);
  const [wifiError, setWifiError] = useState(null);
  const [btError, setBtError] = useState(null);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const read = async () => {
      try {
        const [w, b] = await Promise.all([
          fetch(`${API_URL}/api/system/wifi`).then((r) => r.json()),
          fetch(`${API_URL}/api/system/bluetooth`).then((r) => r.json()),
        ]);
        if (!cancelled) { setWifi(w); setBt(b); }
      } catch {
        /* Leaving them null is the honest outcome: the rows fall back
         * to "Cannot reach the backend" rather than to a stale or
         * invented state. */
        if (!cancelled) { setWifi(null); setBt(null); }
      }
    };
    read();
    const id = setInterval(read, 10000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  /* Switching a radio. The POST is loopback-only at the backend and
   * needs the sudoers drop-in; when that is missing it comes back
   * refused and the reason goes on the row, rather than the switch
   * snapping back with no explanation.
   *
   * Re-read rather than assume. The switch shows what the radio is
   * doing, not what we asked it to do - an optimistic flip would be
   * the same stored-value lie these rows were built to replace. */
  const toggleRadio = async (which, next) => {
    const path = which === 'wifi' ? '/api/system/wifi/radio' : '/api/system/bluetooth/power';
    const setError = which === 'wifi' ? setWifiError : setBtError;
    const setState = which === 'wifi' ? setWifi : setBt;
    const statusPath = which === 'wifi' ? '/api/system/wifi' : '/api/system/bluetooth';

    setBusy(which);
    setError(null);
    try {
      const res = await fetch(`${API_URL}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ on: next }),
      });
      const data = await res.json();
      if (!data.ok) setError(data.reason || 'Could not switch the radio');
      const fresh = await fetch(`${API_URL}${statusPath}`).then((r) => r.json());
      setState(fresh);
    } catch {
      setError('Cannot reach the backend');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div style={{ maxWidth: 600 }}>

      {/* ── Network & Devices ── */}
      <div style={SECTION_LABEL}>Network &amp; Devices</div>
      <div style={CARD}>
        <ToggleRow
          icon={Wifi}
          label="Wi-Fi"
          unavailable={!radioIsControllable(wifi) || busy === 'wifi'}
          unavailableReason={wifiLine(wifi, wifiError)}
          sublabel={wifiLine(wifi, wifiError)}
          enabled={wifiIsOn(wifi)}
          onChange={(next) => toggleRadio('wifi', next)}
          accentColor="#2563EB"
          glowColor="rgba(37,99,235,0.5)"
        />
        {/* The list sits under the switch rather than behind a tap,
          * because the switch and the list answer the same question
          * and splitting them puts a navigation step between "is
          * Wi-Fi on" and "what is it on for". It reports its own
          * states - the radio being off explains an empty list, so it
          * says that instead of "no networks found". */}
        <WifiNetworks radio={wifi} />
        <ToggleRow
          icon={Bluetooth}
          label="Bluetooth"
          unavailable={!radioIsControllable(bt) || busy === 'bluetooth'}
          unavailableReason={bluetoothLine(bt, btError)}
          sublabel={bluetoothLine(bt, btError)}
          enabled={bluetoothIsOn(bt)}
          onChange={(next) => toggleRadio('bluetooth', next)}
          accentColor="#7C3AED"
          glowColor="rgba(124,58,237,0.5)"
          last
        />
        {/* Same reasoning as the Wi-Fi list: the switch and the
          * devices answer one question, so they sit together. */}
        <BluetoothDevices radio={bt} />
      </div>

      {/* ── Media & Projection ── */}
      <div style={{ ...SECTION_LABEL, marginTop: 8 }}>Media &amp; Projection</div>
      <div style={{ ...CARD, padding: '8px 28px 20px' }}>
        {/* Nothing in this project plays a sound - there is no Audio,
          * no AudioContext, no chime anywhere. So this was a volume
          * control for audio that does not exist. */}
        <VolumeSlider
          value={volume}
          onChange={setVolume}
          unavailable
          unavailableReason="No audio output — nothing plays chimes yet"
        />

      </div>

      {/* Spinner animation */}
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
