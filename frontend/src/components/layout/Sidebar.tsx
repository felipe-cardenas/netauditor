import { Link, NavLink } from 'react-router'
import { useAudits } from '../../api/hooks'
import { useT } from '../../i18n/LanguageProvider'
import { Logo } from '../../ui/Logo'
import { NavIcon } from '../../ui/NavIcons'

const ACTIVE_STYLE = {
  background: 'color-mix(in srgb, var(--color-accent) 8%, transparent)',
  boxShadow: 'inset 3px 0 0 var(--color-accent), 0 0 12px color-mix(in srgb, var(--color-accent) 15%, transparent)',
}

function itemClass(isActive: boolean) {
  return `focus-ring flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-[background,box-shadow,color] duration-[var(--duration-base)] justify-center lg:justify-start ${
    isActive ? 'text-text' : 'text-text-muted hover:bg-white/5 hover:text-text'
  }`
}

function Item({
  label,
  to,
  icon,
  end,
}: {
  label: string
  to: string
  icon: Parameters<typeof NavIcon>[0]['name']
  end?: boolean
}) {
  return (
    <li>
      <NavLink
        to={to}
        end={end}
        aria-label={label}
        title={label}
        className={({ isActive }) => itemClass(isActive)}
        style={({ isActive }) => (isActive ? ACTIVE_STYLE : undefined)}
      >
        <NavIcon name={icon} />
        <span className="hidden lg:inline">{label}</span>
      </NavLink>
    </li>
  )
}

export function Sidebar() {
  const t = useT()
  const { data: audits } = useAudits()
  const recent = (audits ?? []).slice(0, 3)

  return (
    <nav
      aria-label={t.nav.label}
      className="noc-frame border-r border-white/10 sticky top-0 flex h-screen w-[72px] shrink-0 flex-col gap-4 overflow-y-auto p-3 lg:w-60"
    >
      <Link
        to="/"
        aria-label={t.nav.home}
        title={t.nav.home}
        className="focus-ring flex items-center justify-center rounded-lg px-1 py-2 lg:justify-start lg:px-2"
      >
        <span className="lg:hidden">
          <Logo compact />
        </span>
        <span className="hidden lg:inline">
          <Logo />
        </span>
      </Link>
      <Link
        to="/audits/new"
        aria-label={t.nav.newAudit}
        title={t.nav.newAudit}
        className="btn-primary focus-ring justify-center px-3 py-2 text-sm"
      >
        <span aria-hidden="true">+</span>
        <span className="hidden lg:inline">{t.nav.newAudit}</span>
      </Link>
      <ul className="space-y-1">
        {t.nav.global.map((item) => (
          <Item key={item.to} {...item} end />
        ))}
      </ul>
      {recent.length > 0 && (
        <div className="hidden space-y-1 border-t border-white/10 pt-3 lg:block">
          <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-text-muted">{t.nav.recent}</p>
          <ul className="space-y-1">
            {recent.map((a) => (
              <li key={a.id}>
                <NavLink
                  to={`/audits/${a.id}/summary`}
                  title={a.nombre}
                  className={({ isActive }) => itemClass(isActive)}
                  style={({ isActive }) => (isActive ? ACTIVE_STYLE : undefined)}
                >
                  <span className="truncate">{a.nombre}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ul className="mt-auto space-y-1">
        <Item {...t.nav.settings} end />
      </ul>
    </nav>
  )
}
