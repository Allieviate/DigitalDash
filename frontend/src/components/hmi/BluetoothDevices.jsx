import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Bluetooth, Check, X, ShieldCheck } from 'lucide-react';
import {
  devicesFrom, pairingState, pairingLine, discoverableRemaining,
  countdownLabel, deviceStatus, deviceLabel, canTrust, findMeLine,
} from '../../lib/bluetoothPairing';
import { COLORS } from '../../cluster/theme';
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
  const [pairing, setPairing] = useState(null);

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

  /* The code only ever arrives while the window is open, so the poll
   * lives and dies with it rather than running all the time. One
   * second is the whole budget here: BlueZ gives the owner well under
   * a minute to compare two numbers, and a code that shows up late is
   * a code that cannot be answered. */
  useEffect(() => {
    if (!counting) return undefined;
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`${API_URL}/api/system/bluetooth/pairing`);
        const data = await r.json();
        if (!stop) setPairing(data);
      } catch { /* the next tick will say so */ }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => { stop = true; window.clearInterval(id); };
  }, [counting]);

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
      /* The agent first. Advertising before anything can answer a
       * confirmation is what made the last build look broken: the
       * phone asked, and there was nobody to ask. */
      const a = await post('pairing/start', {});
      const d = await post('discoverable', { on: true });
      const p = await post('pairable', { on: true });
      if (!a.ok) {
        setMessage({ ok: false, line: a.reason || 'Could not start the pairing agent' });
      } else if (!d.ok || !p.ok) {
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
    setPairing(null);
    try {
      await post('discoverable', { on: false });
      await post('pairable', { on: false });
    } catch { /* the countdown clearing is the visible part */ }
    setStartedAt(null);
    setBusy(false);
    refresh();
  };

  const answerPairing = async (accept) => {
    setBusy(true);
    try {
      const data = await post('pairing/answer', { accept });
      if (!data.ok) setMessage({ ok: false, line: data.reason || 'Could not answer' });
    } catch {
      setMessage({ ok: false, line: 'Cannot reach the backend' });
    }
    setPairing((p) => (p ? { ...p, pending: null } : p));
    setBusy(false);
    refresh();
  };

  const dismissResult = async () => {
    try { await post('pairing/clear', {}); } catch { /* cosmetic */ }
    setPairing((p) => (p ? { ...p, result: null } : p));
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

  const pending = pairing && pairing.pending;
  const outcome = pairing && pairing.result;

  return (
    <div data-testid="bluetooth-devices" style={{ padding: '4px 28px 18px' }}>

      {pending && (
        /* The code is the whole point. It is shown large because the
         * owner is comparing it against a phone held in the other
         * hand, and a six-digit number misread is a pairing confirmed
         * with the wrong device.
         *
         * Pair and Cancel rather than Yes and No, with the line above
         * written as an instruction rather than a question. Yes/No
         * only reads correctly as the answer to a question, and it
         * leaves the consequence unsaid - a tap that pairs a device
         * should say it pairs a device. This is also what the phone
         * being compared against puts on its own screen, and matching
         * it means one less thing to translate while holding two
         * devices up side by side. */
        <div
          data-testid="bt-confirm"
          style={{
            position: 'fixed', inset: 0, zIndex: 120,
            background: COLORS.scrimStrong,
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', gap: 22,
            fontFamily: 'Helvetica Neue, Helvetica, Arial, sans-serif',
          }}
        >
          <div style={{ fontSize: 13, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)' }}>
            {pending.name || pending.address || 'A device'}
          </div>
          <div style={{ fontSize: 15, color: 'rgba(255,255,255,0.6)' }}>
            Make sure this code matches the one on your phone
          </div>
          <div
            data-testid="bt-passkey"
            style={{
              fontFamily: 'SFMono-Regular, Menlo, monospace',
              fontSize: 78, letterSpacing: '0.16em',
              color: 'rgba(255,255,255,0.96)', paddingLeft: '0.16em',
            }}
          >
            {pending.passkey}
          </div>
          <div style={{ display: 'flex', gap: 28, marginTop: 10 }}>
            <button
              onClick={() => answerPairing(false)}
              disabled={busy}
              data-testid="bt-confirm-no"
              style={{
                background: 'rgba(255,255,255,0.08)', border: 'none', borderRadius: 10,
                /* Sized like the keyboard's keys rather than a web
                 * button. This is a more consequential tap than a
                 * letter and it is made at arm's length. */
                padding: '26px 72px', color: '#fff', fontSize: 21, cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              onClick={() => answerPairing(true)}
              disabled={busy}
              data-testid="bt-confirm-yes"
              style={{
                background: '#2563EB', border: 'none', borderRadius: 10,
                padding: '26px 72px', color: '#fff', fontSize: 21, cursor: 'pointer',
              }}
            >
              Pair
            </button>
          </div>
        </div>
      )}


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

      {outcome && (
        <div
          data-testid="bt-outcome"
          onClick={dismissResult}
          style={{ ...NOTE, paddingTop: 12, cursor: 'pointer', color: outcome.ok ? TONE.live : '#ff6b5a' }}
        >
          {outcome.line}
        </div>
      )}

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
