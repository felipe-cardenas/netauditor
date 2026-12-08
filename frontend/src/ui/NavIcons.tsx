export type NavIconName =
  | 'home'
  | 'audits'
  | 'compare'
  | 'config'
  | 'rules'
  | 'summary'
  | 'devices'
  | 'findings'
  | 'coverage'
  | 'topology'
  | 'export'

const PATHS: Record<NavIconName, string[]> = {
  home: ['M3 11l9-7 9 7', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
  audits: ['M4 5h16v14H4z', 'M8 9h8', 'M8 13h8', 'M8 17h5'],
  compare: ['M8 4v16', 'M16 4v16', 'M4 8l4-4 4 4', 'M20 16l-4 4-4-4'],
  config: ['M4 7h10', 'M18 7h2', 'M4 17h2', 'M10 17h10', 'M16 5v4', 'M8 15v4'],
  rules: ['M5 4h14v16H5z', 'M9 9l2 2 4-4', 'M9 15h6'],
  summary: ['M4 20V10', 'M10 20V4', 'M16 20v-7', 'M22 20H2'],
  devices: ['M3 5h18v6H3z', 'M3 13h18v6H3z', 'M7 8h.01', 'M7 16h.01'],
  findings: ['M12 3l9 16H3z', 'M12 10v4', 'M12 17h.01'],
  coverage: ['M12 3a9 9 0 100 18 9 9 0 000-18z', 'M12 7a5 5 0 100 10 5 5 0 000-10z', 'M12 11a1 1 0 100 2 1 1 0 000-2z'],
  topology: ['M12 4a2 2 0 100 4 2 2 0 000-4z', 'M5 16a2 2 0 100 4 2 2 0 000-4z', 'M19 16a2 2 0 100 4 2 2 0 000-4z', 'M11 8l-5 8', 'M13 8l5 8', 'M7 18h10'],
  export: ['M12 4v11', 'M7 10l5 5 5-5', 'M4 20h16'],
}

export function NavIcon({ name }: { name: NavIconName }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}
