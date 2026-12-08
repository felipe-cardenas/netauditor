import type { ReactNode } from 'react'
import { useLocation } from 'react-router'

export function PageTransition({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  // Dentro de una auditoría la clave es el ámbito (/audits/:id): cambiar de pestaña no remonta
  // el encabezado ni las pestañas (se conserva el foco); la animación la lleva el Outlet.
  const scope = /^\/audits\/\d+(?=\/|$)/.exec(pathname)?.[0] ?? pathname
  return (
    <div key={scope} className="na-page-in">
      {children}
    </div>
  )
}
