import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { VehicleDataProvider } from './contexts/VehicleDataContext';
import { SettingsProvider, useSettings } from './contexts/SettingsContext';
import { useCanvasScale } from './hooks/useCanvasScale';
import { BootSequence } from './components/hmi/BootSequence';
import { Dashboard } from './components/hmi/Dashboard';
import { SettingsPanel } from './components/hmi/SettingsTab';
import { Toaster } from './components/ui/sonner';
import './App.css';

const HMIApp = () => {
  const [isBooting, setIsBooting] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const { settings } = useSettings();

  const canvasWidth = settings.canvas_width;
  const canvasHeight = settings.canvas_height;
  const scale = useCanvasScale(canvasWidth, canvasHeight);

  // Handle boot completion
  const handleBootComplete = () => {
    setIsBooting(false);
  };

  // Apply brightness setting
  useEffect(() => {
    if (settings.brightness) {
      document.documentElement.style.filter = `brightness(${settings.brightness / 100})`;
    }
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

      {/* Main Dashboard */}
      {!isBooting && (
        <Dashboard onOpenSettings={() => setShowSettings(true)} />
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
