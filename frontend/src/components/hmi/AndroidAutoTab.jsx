import React, { useCallback, useEffect, useState } from 'react';
import { Car, Loader2, Power, Settings2, X } from 'lucide-react';
import { API_URL } from '../../apiUrl';

/*
 * Android Auto Options.
 *
 * Settings and Wireless connection are Qt dialogs living inside
 * autoapp's own process. They cannot be rebuilt here without
 * reimplementing its config editor and its Bluetooth pairing flow -
 * a lot of work for two screens you touch roughly twice in the life
 * of the car.
 *
 * So this page summons the window that already has them, rather than
 * pretending to replace it. "Open options" starts autoapp with
 * --setup, which is the only mode where its four buttons are
 * visible; the rest of the time the waiting screen is a badge and
 * nothing else, because it is a two-second transition shown over an
 * instrument cluster.
 */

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
  padding: '20px 28px',
  marginBottom: 16,
};

const POLL_MS = 3000;

const Dot = ({ on }) => (
  <span style={{
    width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
    background: on ? '#36d07a' : 'rgba(255,255,255,0.18)',
    boxShadow: on ? '0 0 10px rgba(54,208,122,0.6)' : 'none',
  }} />
);

const Action = ({ icon: Icon, label, hint, onClick, busy, disabled, danger }) => (
  <button
    onClick={onClick}
    disabled={busy || disabled}
    style={{
      width: '100%', display: 'flex', alignItems: 'center', gap: 16,
      background: 'transparent', border: 'none',
      padding: '14px 0', textAlign: 'left',
      cursor: busy || disabled ? 'default' : 'pointer',
      opacity: disabled ? 0.35 : 1,
      color: danger ? '#E01020' : '#e8e8ec',
      fontFamily: 'Helvetica Neue, sans-serif',
    }}
  >
    {busy ? <Loader2 size={18} className="animate-spin" /> : <Icon size={18} />}
    <span style={{ flex: 1 }}>
      <span style={{ display: 'block', fontSize: 14 }}>{label}</span>
      {hint && (
        <span style={{ display: 'block', fontSize: 11, marginTop: 2, color: 'rgba(255,255,255,0.35)' }}>
          {hint}
        </span>
      )}
    </span>
  </button>
);

export default function AndroidAutoTab() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const read = useCallback(async () => {
    try {
      const r = await fetch(`${API_URL}/api/androidauto`);
      // A 404 means this backend predates the endpoint, which is a
      // completely different problem from Android Auto not being
      // installed - and saying "Not installed on this Pi" to someone
      // whose backend simply needs restarting sends them to fix the
      // wrong machine. Ask me how I know.
      if (r.status === 404) {
        setState({ unreachable: 'stale' });
        return;
      }
      if (!r.ok) throw new Error(String(r.status));
      setState(await r.json());
    } catch {
      setState({ unreachable: 'offline' });
    }
  }, []);

  useEffect(() => {
    read();
    const t = setInterval(read, POLL_MS);
    return () => clearInterval(t);
  }, [read]);

  const act = async (action) => {
    setBusy(action);
    setError(null);
    try {
      const r = await fetch(`${API_URL}/api/androidauto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.detail || 'failed');
      setState(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
      read();
    }
  };

  if (!state) {
    return <div style={{ color: 'rgba(255,255,255,0.3)', padding: 28 }}>Checking…</div>;
  }

  if (state.unreachable) {
    return (
      <div style={{ padding: '8px 0' }}>
        <div style={SECTION_LABEL}>Android Auto</div>
        <div style={{ ...CARD, color: 'rgba(255,255,255,0.45)', fontSize: 13, lineHeight: 1.6 }}>
          {state.unreachable === 'stale' ? (
            <>
              The backend is running an older build that does not have this
              page yet. <code>sudo systemctl restart frank-backend</code>
            </>
          ) : (
            <>Can&rsquo;t reach the backend. Check <code>systemctl status frank-backend</code>.</>
          )}
        </div>
      </div>
    );
  }

  if (!state.installed) {
    return (
      <div style={{ padding: '8px 0' }}>
        <div style={SECTION_LABEL}>Android Auto</div>
        <div style={{ ...CARD, color: 'rgba(255,255,255,0.45)', fontSize: 13, lineHeight: 1.6 }}>
          Android Auto is not installed on this Pi yet. Run
          {' '}<code>sudo ./scripts/install_openauto.sh</code>, then
          {' '}<code>sudo ./openauto-bridge/apply.sh /opt/openauto/openauto</code>
          {' '}to connect it to the dash.
        </div>
      </div>
    );
  }

  const { running, options_open: optionsOpen } = state;

  return (
    <div style={{ padding: '8px 0' }}>
      <div style={SECTION_LABEL}>Status</div>
      <div style={{ ...CARD, display: 'flex', alignItems: 'center', gap: 14 }}>
        <Dot on={running || optionsOpen} />
        <span style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 14, color: '#e8e8ec' }}>
          {optionsOpen ? 'Options window open'
            : running ? 'Running'
              : 'Not running'}
        </span>
        <span style={{ marginLeft: 'auto', fontSize: 11, color: 'rgba(255,255,255,0.3)' }}>
          {running || optionsOpen ? 'on screen' : 'plug in a phone to start'}
        </span>
      </div>

      <div style={SECTION_LABEL}>Controls</div>
      <div style={{ ...CARD, padding: '4px 28px' }}>
        {optionsOpen ? (
          <Action
            icon={X}
            label="Close options"
            hint="Give the screen back to the cluster"
            busy={busy === 'close'}
            onClick={() => act('close')}
          />
        ) : (
          <Action
            icon={Settings2}
            label="Open options"
            hint="Opens Android Auto's own Settings, Wireless connection and Exit buttons"
            busy={busy === 'setup'}
            onClick={() => act('setup')}
          />
        )}

        <div style={{ height: 1, background: 'rgba(255,255,255,0.06)' }} />

        <Action
          icon={Power}
          label="Stop Android Auto"
          hint={running ? 'Closes it and brings the dash back' : 'Nothing to stop'}
          danger
          disabled={!running}
          busy={busy === 'stop'}
          onClick={() => act('stop')}
        />
      </div>

      {error && (
        <div style={{
          ...CARD, borderColor: 'rgba(224,16,32,0.4)', color: '#E01020',
          fontSize: 12, lineHeight: 1.6,
        }}>
          {error}
        </div>
      )}

      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.25)', lineHeight: 1.7, padding: '4px 4px' }}>
        Android Auto starts on its own when you plug a phone in, and closes about
        six seconds after you unplug. The waiting screen in between is just the
        badge — its buttons only appear through Open options.
      </div>
    </div>
  );
}

export { Car as AndroidAutoIcon };
