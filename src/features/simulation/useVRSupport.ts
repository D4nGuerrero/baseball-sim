import { useEffect, useState } from 'react';

export function useVRSupport() {
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    const xr = navigator.xr;
    if (!xr || !window.isSecureContext) return;
    let current = true;
    const check = () => xr.isSessionSupported('immersive-vr')
      .catch(() => false).then(value => { if (current) setSupported(value); });
    check();
    xr.addEventListener('devicechange', check);
    return () => { current = false; xr.removeEventListener('devicechange', check); };
  }, []);
  return supported;
}
