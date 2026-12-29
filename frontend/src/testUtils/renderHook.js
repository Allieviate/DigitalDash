/* A two-line stand-in for @testing-library/react, which this project
   does not have. Mounts a probe component and hands back whatever the
   hook returned. */
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

global.IS_REACT_ACT_ENVIRONMENT = true;

export { act };

export function renderHook(cb) {
  const result = { current: null };
  const Probe = () => { result.current = cb(); return null; };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(<Probe />));
  return { result, unmount: () => { act(() => root.unmount()); container.remove(); } };
}
