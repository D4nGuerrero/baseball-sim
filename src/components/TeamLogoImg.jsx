import { teamLogoUrl } from '../utils/teamLogos.js';

/**
 * Theme-aware team logo, without the MLB app's ThemeContext.
 * Dark → cap-on-dark; Light → cap-on-light; MiLB / exceptions → full color.
 * The theme comes from the `dark` class / data-theme that main.jsx sets on <html>.
 */
export default function TeamLogoImg({
  teamId,
  className,
  alt = '',
  onError = undefined,
  style = undefined,
  forceRegular = false,
}) {
  const root = typeof document !== 'undefined' ? document.documentElement : null;
  const isDark = root ? root.dataset.theme !== 'light' : true;

  if (!teamId) return null;

  const src = teamLogoUrl(teamId, {
    preferDark: isDark,
    forceRegular,
  });

  return (
    <img
      key={`${teamId}-${isDark ? 'dark' : 'light'}-${forceRegular ? 'reg' : 'cap'}`}
      src={src}
      className={className}
      alt={alt ?? ''}
      style={style}
      onError={
        onError
        ?? ((e) => {
          const img = e.currentTarget;
          // Fall back to full-color mark if themed cap asset is missing.
          if (!img.dataset.fallback) {
            img.dataset.fallback = '1';
            img.src = teamLogoUrl(teamId, { forceRegular: true });
            return;
          }
          img.style.display = 'none';
        })
      }
    />
  );
}
