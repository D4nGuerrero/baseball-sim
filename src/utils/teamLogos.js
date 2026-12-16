// Team logo URLs, trimmed from the MLB app's src/utils/mlbHelpers.js.

const BASE_URL = 'https://www.mlbstatic.com/team-logos';

// The 30 MLB clubs. Other ids (MiLB, LMB, the Vikings) use the plain logo path.
const MLB_TEAM_ID_SET = new Set([
  108, 109, 110, 111, 112, 113, 114, 115, 116, 117,
  118, 119, 120, 121, 133, 134, 135, 136, 137, 138,
  139, 140, 141, 142, 143, 144, 145, 146, 147, 158,
]);

const TEAM_LOGO_OVERRIDES = {
  // Fictional Vikings club used by the simulation.
  9901: new URL('../features/simulation/vikings.svg', import.meta.url).href,
  484: 'https://midfield.mlbstatic.com/v1/team/484/spots/256',
  536: 'https://lmb.com.mx/_next/image?url=https%3A%2F%2Fd11rb39sj794dg.cloudfront.net%2Fpublic%2F2024-04%2FTecolotes.png&w=96&q=75',
};

/** Regular mlbstatic SVG is a navy mark; themed cap assets keep contrast. */
const THEMED_CAP_LOGO_TEAMS = new Set([
  562, // Sultanes de Monterrey
]);

function defaultPreferDarkLogo() {
  if (typeof document === 'undefined') return true;
  // Light theme uses cap-on-light marks for contrast on pale surfaces.
  if (document.documentElement.dataset.theme === 'light') return false;
  if (document.body?.classList?.contains('theme-light')) return false;
  return true;
}

/**
 * Get MLB team logo URL
 * @param {number|string} teamId
 * @param {object} options
 * @param {boolean} options.preferDark - true = cap-on-dark (default follows the theme)
 * @param {boolean} options.forceRegular - force regular logo (overrides preferDark)
 */
export const teamLogoUrl = (teamId, options = {}) => {
  const {
    preferDark = defaultPreferDarkLogo(),
    forceRegular = false,
    level,
    isMinors = false,
  } = options;
  const id = String(teamId).trim();

  if (!id) return '';
  if (TEAM_LOGO_OVERRIDES[id]) return TEAM_LOGO_OVERRIDES[id];

  // Teams that look better with the regular (non-cap) logo
  const regularPreferredTeams = new Set([
    110, // Baltimore Orioles
    121, // New York Mets
    134, // Pittsburgh Pirates
    138, // St. Louis Cardinals
    141, // Toronto Blue Jays
  ]);

  // MiLB team logos live at /team-logos/{id}.svg; the MLB cap paths often 404.
  const numericId = Number(id);
  const isMlbClub = MLB_TEAM_ID_SET.has(numericId);
  const useMinorOrOverride =
    forceRegular
    || isMinors
    || level === 'minors'
    || (!isMlbClub && !THEMED_CAP_LOGO_TEAMS.has(numericId))
    || regularPreferredTeams.has(numericId);

  if (useMinorOrOverride) {
    return `${BASE_URL}/${id}.svg`;
  }

  // Theme-aware cap logos (better contrast on light vs dark chrome)
  return preferDark
    ? `${BASE_URL}/team-cap-on-dark/${id}.svg`
    : `${BASE_URL}/team-cap-on-light/${id}.svg`;
};
