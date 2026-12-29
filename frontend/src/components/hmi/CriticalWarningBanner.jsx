import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useVehicleData } from '../../contexts/VehicleDataContext';

/*
 * The full-width banner for a warning that cannot wait.
 *
 * It lived in WarningPanel.jsx and drew AlertTriangle, which nothing
 * imported. The banner returns null unless a critical warning is up,
 * so for as long as nothing was wrong the undefined identifier was
 * never reached and the build stayed green - CRA compiles an
 * undefined global without complaint. The first time oil pressure,
 * coolant or the MIL fired, React hit a ReferenceError mid-render,
 * the error propagated out of Dashboard, and the whole cluster went
 * blank. A fault light blanking the instrument panel is close to the
 * worst failure this dash has: it removes the gauges at exactly the
 * moment they matter.
 *
 * Found by rendering the cluster against a backend reporting a
 * fault. No test did that, and no test could have: the banner had
 * none, and a component whose empty state is `return null` passes
 * every test that never gives it anything to show.
 *
 * It lives in its own file now rather than being fixed in place.
 * WarningPanel.jsx is held lucide-free on purpose - its telltales
 * have to be the ISO symbols the Track cluster uses, and a guard
 * asserts the file never imports a glyph library. Adding the import
 * there would have meant loosening that guard to let one banner in,
 * which is how a rule stops meaning anything. The banner is not a
 * telltale, so it moved to where a drawn icon is unremarkable and
 * the guard kept its original teeth.
 */

export const CriticalWarningBanner = ({ className = '' }) => {
  const { criticalWarnings } = useVehicleData();
  
  if (!criticalWarnings.hasWarning) return null;
  
  const primaryWarning = criticalWarnings.warnings[0];
  
  return (
    <div 
      className={`
        absolute top-0 left-0 right-0 z-50
        py-3 px-6 flex items-center justify-center gap-3
        bg-red-950/90 border-b border-red-500/50
        animate-pulse-glow
        ${className}
      `}
      style={{ boxShadow: '0 0 30px rgba(239, 68, 68, 0.3)' }}
      data-testid="critical-warning-banner"
    >
      <AlertTriangle className="text-red-500" size={24} />
      <span className="text-red-500 font-bold text-lg uppercase tracking-widest font-orbitron">
        {primaryWarning}
      </span>
      <AlertTriangle className="text-red-500" size={24} />
    </div>
  );
};
