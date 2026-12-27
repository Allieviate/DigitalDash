import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Wifi, Lock, RefreshCw, Check, X, Keyboard } from 'lucide-react';
import {
  networksFrom, scanState, scanLine, signalBars, needsPassword,
  joinMessage, savedNames,
} from '../../lib/wifiJoin';
import TextEntry from './TextEntry';
import { API_URL } from '../../apiUrl';

/*
 * Joining a Wi-Fi network from the dash.
 *
 * There is no on-screen keyboard yet, so the password field takes a
 * USB keyboard - the owner keeps one connected. The keyboard comes
 * next and will feed this same field.
 *
 * The password is held in component state for exactly as long as it
 * takes to post it, and cleared on success, on cancel and on picking
 * a different network. It is never put in a message, never logged,
 * and joinMessage() refuses to render any reason that contains it.
 */

const ROW = {
  display: 'flex',
  alignItems: 'center',
  gap: 14,
  width: '100%',
  padding: '13px 4px',
  background: 'none',
  border: 'none',
  borderBottom: '1px solid rgba(255,255,255,0.05)',
  color: 'rgba(255,255,255,0.85)',
  fontFamily: 'Helvetica Neue, sans-serif',
  fontSize: 14,
  textAlign: 'left',
  cursor: 'pointer',
};

const NOTE = {
  fontFamily: 'Helvetica Neue, sans-serif',
  fontSize: 12,
  color: 'rgba(255,255,255,0.4)',
  padding: '16px 4px',
};

/** Four bars, the filled ones showing strength. Nothing when unknown. */
function Bars({ signal }) {
  const n = signalBars(signal);
  if (n === null) return <span style={{ width: 18 }} />;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'flex-end', gap: 2, height: 14 }}
      aria-label={`signal ${n} of 4`} data-testid="bars">
      {[1, 2, 3, 4].map((i) => (
        <span key={i} style={{
          width: 3,
          height: 3 + i * 2.6,
          borderRadius: 1,
          background: i <= n ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.15)',
        }} />
      ))}
    </span>
  );
}

export default function WifiNetworks({ radio }) {
  const [scan, setScan] = useState(null);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState(null);
  const [scanning, setScanning] = useState(false);

  const [selected, setSelected] = useState(null);
  const [password, setPassword] = useState('');
  const [joining, setJoining] = useState(false);
  const [message, setMessage] = useState(null);
  const [onScreen, setOnScreen] = useState(false);

  const inputRef = useRef(null);

  const radioUsable = !(radio && (radio.available === false || radio.on === false));

  const refresh = useCallback(async () => {
    if (!radioUsable) return;
    setScanning(true);
    setError(null);
    try {
      const [s, v] = await Promise.all([
        fetch(`${API_URL}/api/system/wifi/scan`).then((r) => r.json()),
        fetch(`${API_URL}/api/system/wifi/saved`).then((r) => r.json()),
      ]);
      setScan(s);
      setSaved(v);
    } catch {
      /* Null rather than a stale list. A list of networks that are no
       * longer in range is worse than no list: it invites a tap that
       * cannot succeed and gives no reason why. */
      setScan(null);
      setSaved(null);
      setError('unreachable');
    } finally {
      setScanning(false);
    }
  }, [radioUsable]);

  useEffect(() => { refresh(); }, [refresh]);

  const state = scanState({ radio, scan, error, scanning });
  const line = scanLine(state, scan);
  const networks = networksFrom(scan);
  const known = savedNames(saved);

  const pick = (net) => {
    setMessage(null);
    setPassword('');
    if (needsPassword(net, known)) {
      setSelected(net);
      /* The field is the only thing worth touching once it appears. */
      window.setTimeout(() => inputRef.current && inputRef.current.focus(), 0);
    } else {
      setSelected(null);
      join(net.ssid, null);
    }
  };

  const cancel = () => {
    setSelected(null);
    setPassword('');
    setMessage(null);
    setOnScreen(false);
  };

  async function join(ssid, secret) {
    setJoining(true);
    setMessage(null);
    let result = null;
    try {
      const res = await fetch(`${API_URL}/api/system/wifi/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(secret ? { ssid, password: secret } : { ssid }),
      });
      result = await res.json();
    } catch {
      result = null;
    }
    const msg = joinMessage(result, secret);
    /* Cleared whatever happened. A failed attempt is the most likely
     * moment for someone to walk away from the car with the field
     * still full. */
    setPassword('');
    setSelected(null);
    setOnScreen(false);
    setMessage(msg);
    setJoining(false);
    if (msg.ok) refresh();
  }

  const forget = async (name) => {
    setMessage(null);
    try {
      const res = await fetch(`${API_URL}/api/system/wifi/forget`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!data.ok) setMessage({ ok: false, line: data.reason || 'Could not forget that network' });
    } catch {
      setMessage({ ok: false, line: 'Cannot reach the backend' });
    }
    refresh();
  };

  return (
    <div data-testid="wifi-networks" style={{ padding: '4px 28px 18px' }}>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{
          fontFamily: 'Helvetica Neue, sans-serif', fontSize: 9,
          letterSpacing: '0.4em', textTransform: 'uppercase',
          color: 'rgba(255,255,255,0.25)',
        }}>
          Networks
        </span>
        <button
          onClick={refresh}
          disabled={!radioUsable || scanning}
          data-testid="wifi-rescan"
          aria-label="Scan again"
          style={{
            background: 'none', border: 'none', padding: 6,
            cursor: radioUsable && !scanning ? 'pointer' : 'default',
            color: radioUsable ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.15)',
          }}
        >
          <RefreshCw size={14} style={scanning ? { animation: 'spin 1s linear infinite' } : undefined} />
        </button>
      </div>

      {line && <div style={NOTE} data-testid="wifi-scan-line">{line}</div>}

      {state === 'ok' && networks.map((net) => {
        const isSaved = known.includes(net.ssid);
        return (
          <div key={net.ssid} style={{ display: 'flex', alignItems: 'center' }}>
            <button
              onClick={() => pick(net)}
              disabled={joining}
              style={ROW}
              data-testid={`wifi-net-${net.ssid}`}
            >
              <Wifi size={15} style={{ opacity: net.active ? 0.9 : 0.45, flexShrink: 0 }} />
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {net.ssid}
              </span>
              {net.active && <Check size={14} style={{ color: '#36d07a' }} aria-label="connected" />}
              {net.secured && <Lock size={12} style={{ opacity: 0.4 }} aria-label="secured" />}
              {isSaved && !net.active && (
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)' }}>saved</span>
              )}
              <Bars signal={net.signal} />
            </button>
            {isSaved && (
              <button
                onClick={() => forget(net.ssid)}
                data-testid={`wifi-forget-${net.ssid}`}
                aria-label={`Forget ${net.ssid}`}
                style={{
                  background: 'none', border: 'none', padding: 8, cursor: 'pointer',
                  color: 'rgba(255,255,255,0.3)',
                }}
              >
                <X size={13} />
              </button>
            )}
          </div>
        );
      })}

      {selected && (
        <form
          data-testid="wifi-password-form"
          onSubmit={(e) => { e.preventDefault(); join(selected.ssid, password); }}
          style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8 }}
        >
          <label htmlFor="wifi-password" style={{
            fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12,
            color: 'rgba(255,255,255,0.5)', whiteSpace: 'nowrap',
          }}>
            {selected.ssid}
          </label>
          <input
            id="wifi-password"
            ref={inputRef}
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            data-testid="wifi-password"
            style={{
              flex: 1, minWidth: 0,
              background: '#0f0f12',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 6, padding: '9px 11px',
              color: 'rgba(255,255,255,0.9)',
              fontFamily: 'Helvetica Neue, sans-serif', fontSize: 14,
            }}
          />
          <button
            type="button"
            onClick={() => setOnScreen(true)}
            data-testid="wifi-onscreen"
            aria-label="Use the on-screen keyboard"
            style={{
              background: 'none', border: 'none', padding: '9px 8px',
              color: 'rgba(255,255,255,0.45)', cursor: 'pointer',
            }}
          >
            <Keyboard size={18} />
          </button>
          <button
            type="submit"
            disabled={joining || password.length === 0}
            data-testid="wifi-join"
            style={{
              background: password.length ? '#2563EB' : 'rgba(255,255,255,0.08)',
              border: 'none', borderRadius: 6, padding: '9px 16px',
              color: '#fff', fontFamily: 'Helvetica Neue, sans-serif', fontSize: 13,
              cursor: password.length ? 'pointer' : 'default',
            }}
          >
            {joining ? 'Joining…' : 'Join'}
          </button>
          <button
            type="button"
            onClick={cancel}
            data-testid="wifi-cancel"
            style={{
              background: 'none', border: 'none', padding: '9px 6px',
              color: 'rgba(255,255,255,0.4)',
              fontFamily: 'Helvetica Neue, sans-serif', fontSize: 13, cursor: 'pointer',
            }}
          >
            Cancel
          </button>
        </form>
      )}

      {selected && onScreen && (
        /* The overlay is opened by hand rather than whenever the
         * field gets focus. The owner keeps a USB keyboard plugged
         * in, and a keyboard that throws itself over the screen on
         * every focus would be in the way of the faster way to type. */
        <TextEntry
          title={selected.ssid}
          value={password}
          onChange={setPassword}
          onSubmit={() => join(selected.ssid, password)}
          onCancel={() => setOnScreen(false)}
          submitLabel="Join"
          secret
          placeholder="Password"
        />
      )}

      {message && (
        <div
          data-testid="wifi-join-message"
          style={{
            ...NOTE,
            paddingTop: 12,
            color: message.ok ? '#36d07a' : '#ff6b5a',
          }}
        >
          {message.line}
        </div>
      )}
    </div>
  );
}
