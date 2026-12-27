import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Bluetooth, Check, X, ShieldCheck } from 'lucide-react';
import {
  devicesFrom, pairingState, pairingLine, discoverableRemaining,
  countdownLabel, deviceStatus, deviceLabel, canTrust, findMeLine,
} from '../../lib/bluetoothPairing';
import { API_URL } from '../../apiUrl';

/*
 * Pairing a phone from the dash.
 *
 * The dash does not offer to pair. It offers to be discoverable, and
 * says the pairing happens on the phone - because the backend has no
 * BlueZ agent, which is the thing that would answer the six-digit
 * confirmation a phone puts up. A button labelled "Pair" would be a
 * control with nothing behind it, which is the failure this project
 * keeps coming back to.
 *
 * Being discoverable is genuinely what it can do, and it is the same
 * flow a car stereo uses.
 */

const NOTE = {
  fontFamily: 'Helvetica Neue, Helvetica, Arial, sans-serif',
  fontSize: 12,
  color: 'rgba(255,255,255,0.4)',
  padding: '16px 4px',
};

const TONE = { live: '#36d07a', warn: '#F59E0B', idle: 'rgba(255,255,255,0.35)' };

export default function BluetoothDevices({ radio }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [startedAt, setStartedAt] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const timer = useRef(null);
  const powered = !(radio && (radio.available === false || radio.powered === false));

  const refresh = useCallback(async () => {
    if (!powered) return;
    setError(null);
    try {
      const r = await fetch(`${API_URL}/api/system/bluetooth/devices`);
      setList(await r.json());
    } catch {
      setList(null);
      setError('unreachable');
    }
  }, [powered]);

  useEffect(() => { refresh(); }, [refresh]);

  /* One ticker, only while something is counting down. A dash that
   * re-renders once a second forever costs frames on the cluster
   * behind it. */
  useEffect(() => {
    if (startedAt === null) return undefined;
    timer.current = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer.current);
  }, [startedAt]);

  const left = discoverableRemaining(startedAt, now);
  const counting = left !== null && left > 0;

  /* The window closing is worth a refresh: a phone that paired during
   * it will have appeared in the list. */
  useEffect(() => {
    if (left === 0) { setStartedAt(null); refresh(); }
  }, [left, refresh]);

  async function post(path, body) {
    const res = await fetch(`${API_URL}/api/system/bluetooth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.json();
  }

  const beDiscoverable = async () => {
    setBusy(true);
    setMessage(null);
    try {
      /* Both, because they are different things: discoverable is
       * being seen, pairable is accepting the request that follows.
       * Advertising without accepting would show the dash on the
       * phone and then refuse it, which is worse than not appearing. */
      const d = await post('discoverable', { on: true });
      const p = await post('pairable', { on: true });
      if (!d.ok || !p.ok) {
        setMessage({ ok: false, line: d.reason || p.reason || 'Could not become discoverable' });
      } else {
        setStartedAt(Date.now());
        setNow(Date.now());
      }
    } catch {
      setMessage({ ok: false, line: 'Cannot reach the backend' });
    }
    setBusy(false);
  };

  const stopDiscoverable = async () => {
    setBusy(true);
    try {
      await post('discoverable', { on: false });
      await post('pairable', { on: false });
    } catch { /* the countdown clearing is the visible part */ }
    setStartedAt(null);
    setBusy(false);
    refresh();
  };

  const act = async (path, address, failure) => {
    setMessage(null);
    try {
      const data = await post(path, { address });
      if (!data.ok) setMessage({ ok: false, line: data.reason || failure });
    } catch {
      setMessage({ ok: false, line: 'Cannot reach the backend' });
    }
    refresh();
  };

  const state = pairingState({ radio, list, error });
  const line = pairingLine(state, radio, list);
  const devices = devicesFrom(list);

  return (
    <div data-testid="bluetooth-devices" style={{ padding: '4px 28px 18px' }}>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{
          fontFamily: 'Helvetica Neue, Helvetica, Arial, sans-serif', fontSize: 9,
          letterSpacing: '0.4em', textTransform: 'uppercase',
          color: 'rgba(255,255,255,0.25)',
        }}>
          Devices
        </span>
        {powered && (
          <button
            onClick={counting ? stopDiscoverable : beDiscoverable}
            disabled={busy}
            data-testid="bt-discoverable"
            style={{
              background: counting ? 'rgba(255,255,255,0.08)' : '#2563EB',
              border: 'none', borderRadius: 6, padding: '8px 14px',
              color: '#fff', fontFamily: 'Helvetica Neue, Helvetica, Arial, sans-serif',
              fontSize: 12, cursor: busy ? 'default' : 'pointer',
            }}
          >
            {counting ? `Visible ${countdownLabel(left)}` : 'Make discoverable'}
          </button>
        )}
      </div>

      {counting && (
        <div data-testid="bt-find-me" style={{ ...NOTE, color: 'rgba(255,255,255,0.55)' }}>
          {findMeLine(radio)}
        </div>
      )}

      {line && <div style={NOTE} data-testid="bt-line">{line}</div>}

      {devices.map((d) => {
        const status = deviceStatus(d);
        return (
          <div
            key={d.address}
            data-testid={`bt-device-${d.address}`}
            style={{
              display: 'flex', alignItems: 'center', gap: 12,
              padding: '13px 4px',
              borderBottom: '1px solid rgba(255,255,255,0.05)',
              fontFamily: 'Helvetica Neue, Helvetica, Arial, sans-serif',
              fontSize: 14, color: 'rgba(255,255,255,0.85)',
            }}
          >
            <Bluetooth size={15} style={{ opacity: d.connected ? 0.9 : 0.4, flexShrink: 0 }} />
            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {deviceLabel(d)}
            </span>
            {status.label && (
              <span
                data-testid={`bt-status-${d.address}`}
                style={{ fontSize: 11, color: TONE[status.tone] }}
              >
                {status.label}
              </span>
            )}
            {d.connected === true && <Check size={14} style={{ color: TONE.live }} />}
            {canTrust(d) && (
              <button
                onClick={() => act('trust', d.address, 'Could not trust that device')}
                data-testid={`bt-trust-${d.address}`}
                aria-label={`Trust ${deviceLabel(d)}`}
                style={{
                  background: 'none', border: 'none', padding: 6, cursor: 'pointer',
                  color: 'rgba(255,255,255,0.45)',
                }}
              >
                <ShieldCheck size={15} />
              </button>
            )}
            <button
              onClick={() => act('forget', d.address, 'Could not forget that device')}
              data-testid={`bt-forget-${d.address}`}
              aria-label={`Forget ${deviceLabel(d)}`}
              style={{
                background: 'none', border: 'none', padding: 6, cursor: 'pointer',
                color: 'rgba(255,255,255,0.3)',
              }}
            >
              <X size={13} />
            </button>
          </div>
        );
      })}

      {message && (
        <div
          data-testid="bt-message"
          style={{ ...NOTE, paddingTop: 12, color: message.ok ? TONE.live : '#ff6b5a' }}
        >
          {message.line}
        </div>
      )}
    </div>
  );
}
