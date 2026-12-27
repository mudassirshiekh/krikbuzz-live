// Original emblems for the two fictional sides.
export const TEAM_STYLE = {
  'Mumbai Mariners': { color: '#3987e5', short: 'MAR', city: 'Mumbai' },
  'Bengaluru Blazers': { color: '#d95926', short: 'BLZ', city: 'Bengaluru' },
};
export const teamColor = (name) => TEAM_STYLE[name]?.color ?? '#9aa6bd';

export default function TeamCrest({ team, className = 'size-12' }) {
  const mariners = team === 'Mumbai Mariners';
  return (
    <svg viewBox="0 0 48 48" className={`shrink-0 ${className}`} role="img" aria-label={`${team} emblem`}>
      <path d="M24 2 43 9v15c0 11-8 18-19 22C13 42 5 35 5 24V9z" fill={teamColor(team)} />
      <path d="M24 6 39 12v12c0 9-6 14.500-15 18-9-3.500-15-9-15-18V12z" fill="#0b0e14" />
      {mariners ? (
        <g fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round">
          <path d="M24 12v20M18 18h12M16 27c2 7 14 7 16 0" />
          <path d="M14 36q5-3 10 0t10 0" stroke={teamColor(team)} />
        </g>
      ) : (
        <>
          <path d="M25 11c1 6 9 9 9 17a10 10 0 0 1-20 0c0-4 2-7 5-9 0 3 1 5 3 6-1-6 1-10 3-14z" fill={teamColor(team)} />
          <path d="M24 26c4 3 5 5 5 7a5 5 0 0 1-10 0c0-2 2-4 5-7z" fill="#d9ae52" />
        </>
      )}
    </svg>
  );
}
