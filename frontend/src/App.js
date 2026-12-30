import React, { useState, useEffect, useMemo } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { VehicleDataProvider } from './contexts/VehicleDataContext';
import { SettingsProvider, useSettings } from './contexts/SettingsContext';
import { useCanvasScale } from './hooks/useCanvasScale';
import { BootSequence } from './components/hmi/BootSequence';
import { resolveCluster } from './cluster/registry';
import { useClock } from './hooks/useClock';
import { SettingsPanel } from './components/hmi/SettingsTab';
import { onEditLayoutRequest } from './cluster/editLayoutRequest';
import { Toaster } from './components/ui/sonner';
import { ScreenHandoff } from './cluster/ScreenHandoff';
import './App.css';

const HMIApp = () => {
  const [isBooting, setIsBooting] = useState(true);
  const [showSettings, setShowSettings] = useState(false);

  /* "Edit layout" lives in the settings panel, and the thing it edits
     is behind the panel - so the panel has to get out of the way. */
  useEffect(() => onEditLayoutRequest(() => setShowSettings(false)), []);
  const { settings } = useSettings();

  // Which instrument is drawn.
  //
  // The saved setting decides, so the Pi boots into whatever was last
  // chosen with no URL and no systemd override. ?cluster= still works
  // and still wins, because being able to force a layout from the
  // address bar is how you check one without committing to it - and
  // how you get back if a saved choice ever renders badly.
  //
  // Unknown ids resolve to the default rather than blanking the screen.
  const urlCluster = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('cluster');
  }, []);

  const cluster = resolveCluster(urlCluster || settings.cluster_id);
  const ClusterComponent = cluster.component;

  // One clock for the whole cluster, ticking once a minute rather than
  // once a frame.
  const clock = useClock();

  /* The keyboard and mouse routes to the same zoom.
   *
   * The viewport meta and touch-action between them cover touch.
   * Ctrl with the wheel, and the pinch gesture a trackpad reports,
   * are separate paths that neither one closes - and the bench runs
   * on a desktop with both. Passive is off on purpose: a passive
   * listener cannot preventDefault, which is the entire point. */
  useEffect(() => {
    const stopZoom = (e) => { if (e.ctrlKey) e.preventDefault(); };
    const stopGesture = (e) => e.preventDefault();
    window.addEventListener('wheel', stopZoom, { passive: false });
    window.addEventListener('gesturestart', stopGesture);
    window.addEventListener('gesturechange', stopGesture);
    return () => {
      window.removeEventListener('wheel', stopZoom);
      window.removeEventListener('gesturestart', stopGesture);
      window.removeEventListener('gesturechange', stopGesture);
    };
  }, []);

  const canvasWidth = settings.canvas_width;
  const canvasHeight = settings.canvas_height;
  const scale = useCanvasScale(canvasWidth, canvasHeight);

  // Handle boot completion
  const handleBootComplete = () => {
    setIsBooting(false);
  };

  /*
   * Dim the display - but only when dimming is actually asked for.
   *
   * This used to set filter: brightness(1) at the default setting of
   * 100. That is a no-op to look at, and it was easy to read as free.
   * It is not. Any filter on <html> promotes the whole document into
   * a filtered compositing layer, so every frame of every animation -
   * the boot sweep, the needles, the turn signals - pays for a
   * full-surface GPU pass that changes nothing. On a Pi driving
   * 1920x720 that is a permanent tax for no picture.
   *
   * Below 100 it earns its keep, so it stays. At 100 the property is
   * cleared rather than set to an identity value.
   */
  // The document-wide filter is gone. It dimmed every pixel on the
  // screen, warning lamps included - and a telltale that dims with the
  // rest of the cluster is a safety regression, not a styling one. A
  // factory cluster dims its backlighting on the rheostat and leaves
  // the warning lamps at full intensity, because they are on a
  // different circuit for exactly this reason.
  //
  // A nested filter cannot undo an ancestor's: brightness() multiplies
  // and clamps, so a lit lamp boosted by 1/L clips at white before the
  // parent dims it, and comes out darker than it started. The filter
  // therefore has to not be an ancestor at all, which is why dimming
  // now lives inside the cluster SVG, around everything except the
  // lamp band. See layouts/Hybrid.jsx.
  //
  // Two things fall out of that, both wanted. The settings screen no
  // longer dims, so the brightness slider stays readable while you are
  // dragging it. And the filtered surface is a group inside one SVG
  // rather than the whole document, so the compositing cost the old
  // comment here warned about is smaller, not larger.

  return (
    /*
     * The design canvas. Everything inside is laid out against
     * canvas_width x canvas_height and scaled as one piece to fit the
     * real screen, so the cluster keeps its proportions on the bench
     * monitor and on the panel in the car alike.
     *
     * A transform on this element also makes it the containing block
     * for any position: fixed inside it, so BootSequence's `fixed
     * inset-0` fills the canvas rather than escaping to the viewport.
     */
    <div
      className="dash-canvas bg-black"
      style={{
        width: canvasWidth,
        height: canvasHeight,
        transform: `scale(${scale})`,
      }}
      data-testid="dash-canvas"
    >
      {/* Boot Sequence */}
      {isBooting && (
        <BootSequence onComplete={handleBootComplete} />
      )}

      {/* The cluster.
        *
        * This was a query string only, on the reasoning that a setting
        * which can strand you on a broken dash after a reboot is worse
        * than one you can edit in the address bar - and that it would
        * become a setting once a new layout had actually run on the
        * panel. The hybrid has now done that, so it has.
        *
        * The stranding worry still stands, and ?cluster= is the answer
        * to it: the URL overrides the saved choice, so a layout that
        * renders badly is one address bar away from being escaped
        * rather than needing the settings panel it just broke. */}
      {!isBooting && (
        <ClusterComponent
          clock={clock}
          onOpenSettings={() => setShowSettings(true)}
        />
      )}

      {/* Settings Panel (Modal) */}
      {showSettings && (
        <SettingsPanel onClose={() => setShowSettings(false)} />
      )}

      {/* The dip to black when autoapp takes the screen or gives it
        * back. Last, and over everything: there is no compositor on
        * the Pi, so X cannot cross-fade two applications - autoapp's
        * window just appears over this one and later vanishes. Both
        * screens are black, so fading down before the cut and up
        * after it turns two hard cuts into one transition. */}
      <ScreenHandoff />

      {/* Toast notifications */}
      <Toaster 
        position="top-center" 
        toastOptions={{
          style: {
            background: '#18181b',
            border: '1px solid #27272a',
            color: '#ffffff',
          },
        }}
      />
    </div>
  );
};

function App() {
  return (
    <SettingsProvider>
      <VehicleDataProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/*" element={<HMIApp />} />
          </Routes>
        </BrowserRouter>
      </VehicleDataProvider>
    </SettingsProvider>
  );
}

export default App;
