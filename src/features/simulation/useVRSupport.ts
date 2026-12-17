import { useEffect, useState } from 'react';

export function useVRSupport(mode: 'immersive-vr' | 'immersive-ar' = 'immersive-vr') {
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    const xr = navigator.xr;
    if (!xr || !window.isSecureContext) return;
    let current = true;
    const check = () => xr.isSessionSupported(mode)
      .catch(() => false).then(value => { if (current) setSupported(value); });
    check();
    xr.addEventListener('devicechange', check);
    return () => { current = false; xr.removeEventListener('devicechange', check); };
  }, [mode]);
  return supported;
}
