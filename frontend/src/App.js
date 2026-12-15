import React, { useState, useEffect, useMemo } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { VehicleDataProvider } from './contexts/VehicleDataContext';
import { SettingsProvider, useSettings } from './contexts/SettingsContext';
import { useCanvasScale } from './hooks/useCanvasScale';
import { BootSequence } from './components/hmi/BootSequence';
import { Dashboard } from './components/hmi/Dashboard';
import Hybrid from './cluster/layouts/Hybrid';
import { SettingsPanel } from './components/hmi/SettingsTab';
import { Toaster } from './components/ui/sonner';
import './App.css';

const HMIApp = () => {
  const [isBooting, setIsBooting] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const { settings } = useSettings();

  // ?cluster=hybrid picks the new SVG cluster. Read once: changing it
  // means reloading, which is the right amount of ceremony for
  // swapping the instrument you are driving behind.
  const clusterProfile = useMemo(() => {
    if (typeof window === 'undefined') return 'classic';
    return new URLSearchParams(window.location.search).get('cluster') || 'classic';
  }, []);

  // One clock for the whole cluster, ticking once a minute rather than
  // once a frame.
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  useEffect(() => {
    const id = setInterval(
      () => setClock(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })),
      20000,
    );
    return () => clearInterval(id);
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
  useEffect(() => {
    const level = Number(settings.brightness);
    const dimming = Number.isFinite(level) && level < 100;

    document.documentElement.style.filter = dimming
      ? `brightness(${level / 100})`
      : '';

    return () => {
      document.documentElement.style.filter = '';
    };
  }, [settings.brightness]);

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

      {/* Main Dashboard.
        *
        * The cluster profile is chosen by ?cluster= on the URL for now.
        * Deliberately not a setting yet: the new layouts have never run
        * on the panel, and a setting that can strand you on a broken
        * dash after a reboot is worse than a query string you can edit.
        * It becomes a setting once it has earned it. */}
      {!isBooting && (
        clusterProfile === 'hybrid'
          ? <Hybrid clock={clock} />
          : <Dashboard onOpenSettings={() => setShowSettings(true)} />
      )}

      {/* Settings Panel (Modal) */}
      {showSettings && (
        <SettingsPanel onClose={() => setShowSettings(false)} />
      )}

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
  // SettingsProvider must be outside ThemeProvider. The theme is a
  // stored setting, so the provider that reads it cannot sit above the
  // provider that holds it - which is exactly why theme choice never
  // survived a reload before.
  return (
    <SettingsProvider>
      <ThemeProvider>
        <VehicleDataProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/*" element={<HMIApp />} />
            </Routes>
          </BrowserRouter>
        </VehicleDataProvider>
      </ThemeProvider>
    </SettingsProvider>
  );
}

export default App;
