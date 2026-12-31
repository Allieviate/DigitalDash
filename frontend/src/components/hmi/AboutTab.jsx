import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { RefreshCw, Lightbulb } from 'lucide-react';
import { API_URL } from '../../apiUrl';
import { useSettings } from '../../contexts/SettingsContext';
import { useMotionLock } from '../../cluster/useMotionLock';
import { requestSelfTest } from '../../cluster/selfTest';
import { BUILD_INFO, formatBuildTime, buildIsUnknown } from '../../lib/buildInfo';

/**
 * What this dash is, and whether it is current.
 *
 * The owner's ask: "an information page or an about page in the
 * settings... like an Android, how they have the phone information
 * settings or how your computer has an information system page", and
 * then, narrowing it, "just make sure it's the version information...
 * that it's the application version and date."
 *
 * It exists because of an evening spent not knowing whether a pull
 * had reached the Pi - "I don't know if it got pushed through or
 * not" - which until now was answered with git commands typed over
 * VNC onto a car dashboard.
 *
 * Nothing here is a control except one button, and that button only
 * asks a question.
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
  padding: '8px 28px',
  marginBottom: 16,
};

const ROW = {
  display: 'flex', alignItems: 'baseline', justifyContent: 'space-between',
  padding: '10px 0',
  borderTop: '1px solid rgba(255,255,255,0.04)',
};

const KEY = {
  fontFamily: 'Helvetica Neue, sans-serif', fontSize: 10,
  letterSpacing: '0.18em', textTransform: 'uppercase',
  color: 'rgba(255,255,255,0.4)',
};

const VAL = {
  fontFamily: 'Helvetica Neue, sans-serif', fontSize: 13,
  color: 'rgba(255,255,255,0.85)', textAlign: 'right',
  marginLeft: 24, wordBreak: 'break-word',
};

/* Absence is drawn differently from a value, never filled in with a
   plausible one. An About page whose whole job is to say what this
   build is would be worse than useless if it guessed. */
const DIM = { ...VAL, color: 'rgba(255,255,255,0.3)', fontStyle: 'italic' };

const Row = ({ label, value, testid }) => (
  <div style={ROW} data-testid={testid}>
    <div style={KEY}>{label}</div>
    <div style={value == null ? DIM : VAL} data-testid={testid && `${testid}-value`}>
      {value == null ? 'not known' : value}
    </div>
  </div>
);

const formatUptime = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
};

const formatBytes = (bytes) => {
  if (!Number.isFinite(bytes) || bytes < 0) return null;
  const gb = bytes / 1e9;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
};

export default function AboutTab() {
  const { settings } = useSettings();
  const motion = useMotionLock();
  const [sys, setSys] = useState(null);
  const [sysFailed, setSysFailed] = useState(false);
  const [update, setUpdate] = useState(null);
  const [checking, setChecking] = useState(false);
  const [selfTestNote, setSelfTestNote] = useState(null);

  useEffect(() => {
    let cancelled = false;
    /* API_URL, not a bare path.
     *
     * This asked for '/api/system/about' relative to whatever origin
     * the page was served from. In the container that is the same
     * host as the backend, so it worked everywhere it was tested. On
     * the Pi the kiosk serves the built bundle and the backend sits
     * on :8001, so a bare path went to the wrong place and the whole
     * System section came back empty.
     *
     * The owner found it in about a minute: "I see the application
     * information, and the display information, but I don't see the
     * system information." Those are precisely the two sections that
     * need no network - one is baked into the bundle at build time,
     * the other is a setting - which is what made it obvious.
     *
     * Every other component in this project already used API_URL.
     * This was the only file in the tree with a bare /api path. */
    axios.get(`${API_URL}/api/system/about`)
      .then((r) => { if (!cancelled) { setSys(r.data); setSysFailed(false); } })
      .catch(() => { if (!cancelled) { setSys(null); setSysFailed(true); } });
    return () => { cancelled = true; };
  }, []);

  /* The commit is sent FROM here because only the bundle knows it.
     The version is baked in at build time and the backend process
     has no way to see which build is being served. */
  const checkForUpdate = useCallback(async () => {
    setChecking(true);
    setUpdate(null);
    try {
      const r = await axios.get(`${API_URL}/api/system/update-check`, {
        params: { commit: BUILD_INFO.commit },
      });
      setUpdate(r.data);
    } catch {
      setUpdate({ ok: false, reason: 'Could not reach the dash backend' });
    } finally {
      setChecking(false);
    }
  }, []);

  const builtAt = formatBuildTime(BUILD_INFO.builtAt);
  const unknownBuild = buildIsUnknown(BUILD_INFO);

  /* Parked only, which is the owner's standing rule for anything
     that could end with the dash restarting: "anything that has to
     do with turning off the dash or resetting the dash or anything
     like that can only be done while parked."

     This button only asks GitHub a question, so it is the mild end
     of that rule - but it is the entry point to updating, and a
     control that is available while moving is one that gets pressed
     while moving. */
  const locked = motion.locked;

  return (
    <div style={{ maxWidth: 760 }} data-testid="about-tab">
      <div style={SECTION_LABEL}>Application</div>
      <div style={CARD}>
        <div style={{ ...ROW, borderTop: 'none' }}>
          <div style={KEY}>Version</div>
          <div style={unknownBuild ? DIM : VAL} data-testid="about-version">
            {unknownBuild ? 'not known' : BUILD_INFO.version}
          </div>
        </div>
        <Row label="Built" value={builtAt} testid="about-built" />
        <Row
          label="Commit"
          value={BUILD_INFO.commit === 'unknown' ? null : BUILD_INFO.commit}
          testid="about-commit"
        />
        <Row
          label="Branch"
          value={BUILD_INFO.branch === 'unknown' ? null : BUILD_INFO.branch}
          testid="about-branch"
        />

        {/* Run the startup check again.
         
            The self-test happens once, seven and a half seconds into
            a boot, and is over in under three. That is a terrible
            thing to judge: every look costs a reboot. Track's sweep
            went three rounds of "I don't think it's running" against
            "it measures fine here" before this existed, because the
            owner could only ever see it once and only on his panel.
         
            Parked-only, like everything else that changes what the
            instruments are doing - a cluster whose needles sweep to
            full while the car is moving is lying about the car. */}
        <div style={{ ...ROW, display: 'block' }}>
          <button
            onClick={() => {
              const n = requestSelfTest();
              setSelfTestNote(n > 0
                ? 'Running'
                : 'No cluster picked it up');
              setTimeout(() => setSelfTestNote(null), 3200);
            }}
            disabled={locked}
            data-testid="about-run-self-test"
            style={{
              width: '100%', padding: '12px 16px', borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.1)',
              background: locked ? 'rgba(255,255,255,0.02)' : 'rgba(255,255,255,0.05)',
              color: locked ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.8)',
              cursor: locked ? 'not-allowed' : 'pointer',
              fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11,
              letterSpacing: '0.18em', textTransform: 'uppercase',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
            }}
          >
            <Lightbulb size={14} />
            {selfTestNote || 'Run bulb check'}
          </button>
          {locked && (
            <div style={{
              marginTop: 8, fontSize: 10, letterSpacing: '0.1em',
              color: 'rgba(255,255,255,0.35)', textAlign: 'center',
              fontFamily: 'Helvetica Neue, sans-serif',
            }}>
              Available when parked
            </div>
          )}
        </div>

        <div style={{ ...ROW, display: 'block' }}>
          <button
            onClick={checkForUpdate}
            disabled={locked || checking}
            data-testid="about-check-updates"
            style={{
              width: '100%', padding: '12px 16px', borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.1)',
              background: locked ? 'rgba(255,255,255,0.02)' : 'rgba(255,255,255,0.05)',
              color: locked ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.8)',
              cursor: locked || checking ? 'not-allowed' : 'pointer',
              fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11,
              letterSpacing: '0.18em', textTransform: 'uppercase',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
            }}
          >
            <RefreshCw size={14} />
            {checking ? 'Checking' : 'Check for updates'}
          </button>

          {locked && (
            <div
              style={{ ...KEY, marginTop: 10, textAlign: 'center', letterSpacing: '0.1em' }}
              data-testid="about-update-locked"
            >
              {motion.reason}
            </div>
          )}

          {update && (
            <div
              style={{ ...VAL, marginTop: 12, marginLeft: 0, textAlign: 'center' }}
              data-testid="about-update-result"
            >
              {!update.ok && update.reason}
              {update.ok && update.behind === true
                && `A newer build is available (${update.head})`}
              {update.ok && update.behind === false
                && 'This is the latest build'}
              {/* An unknown local commit is not "up to date". A build
                  that cannot name itself cannot be compared, and
                  saying "you are current" on no evidence is the one
                  answer that could stop someone pulling a fix. */}
              {update.ok && update.behind === null
                && (update.reason || 'Cannot tell which build this is')}
            </div>
          )}
        </div>
      </div>

      <div style={SECTION_LABEL}>Display</div>
      <div style={CARD}>
        <div style={{ ...ROW, borderTop: 'none' }}>
          <div style={KEY}>Canvas</div>
          <div style={VAL} data-testid="about-canvas">
            {`${settings.canvas_width} x ${settings.canvas_height}`}
          </div>
        </div>
      </div>

      <div style={SECTION_LABEL}>System</div>
      <div style={CARD}>
        {sysFailed && (
          <div style={{ ...DIM, ...ROW, borderTop: 'none', marginLeft: 0 }}
            data-testid="about-system-unreachable">
            The dash backend is not answering
          </div>
        )}
        {!sysFailed && (
          <>
            <div style={{ ...ROW, borderTop: 'none' }}>
              <div style={KEY}>Board</div>
              <div style={sys?.board ? VAL : DIM} data-testid="about-board">
                {sys?.board || 'not known'}
              </div>
            </div>
            <Row label="OS" value={sys?.os} testid="about-os" />
            <Row label="Kernel" value={sys?.kernel} testid="about-kernel" />
            <Row label="Architecture" value={sys?.arch} testid="about-arch" />
            <Row label="Python" value={sys?.python} testid="about-python" />
            <Row label="Hostname" value={sys?.hostname} testid="about-hostname" />
            <Row
              label="Uptime"
              value={formatUptime(sys?.uptime_seconds)}
              testid="about-uptime"
            />
            <Row
              label="Disk free"
              value={formatBytes(sys?.disk?.free)}
              testid="about-disk"
            />
          </>
        )}
      </div>

      <div style={SECTION_LABEL}>Signals</div>
      <div style={CARD}>
        <div style={{ ...ROW, borderTop: 'none' }}>
          <div style={KEY}>Source</div>
          <div style={sys?.source?.source?.name ? VAL : DIM} data-testid="about-source">
            {sys?.source?.source?.name || 'not known'}
          </div>
        </div>
        <Row label="CAN interface" value={sys?.can?.interface} testid="about-can-if" />
        {/* present and up are separate questions and are kept so. An
            interface that exists but is down is a different problem
            from one the kernel has never seen, and folding them into
            one line would hide which. */}
        <Row
          label="CAN present"
          value={sys?.can ? (sys.can.present ? 'yes' : 'no') : null}
          testid="about-can-present"
        />
        <Row
          label="CAN up"
          value={sys?.can?.up == null ? null : (sys.can.up ? 'yes' : 'no')}
          testid="about-can-up"
        />
      </div>
    </div>
  );
}
