import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { CRITICIDAD_COLORS } from '../components/charts/CriticalityPie'
import { coverageColor } from '../pages/CoveragePage'
import { CRIT, OK } from '../ui/colors'
import { Logo } from '../ui/Logo'
import { NavIcon } from '../ui/NavIcons'
import { PageTransition } from '../ui/PageTransition'
import { SeverityBadge } from '../ui/SeverityBadge'

describe('piezas reutilizables', () => {
  it('SeverityBadge usa el color de criticidad', () => {
    const { rerender } = render(<SeverityBadge value="Alta" />)
    const el = screen.getByText('Alta')
    expect(el.style.color).not.toBe('')
    expect(el).toHaveStyle({ color: CRIT.Alta })
    rerender(<SeverityBadge value="Rara" />)
    expect(screen.getByText('Rara')).toHaveStyle({ color: CRIT.otra })
  })

  it('Logo muestra el texto salvo en modo compact', () => {
    const { rerender } = render(<Logo />)
    expect(screen.getByText('NetAuditor')).toBeInTheDocument()
    rerender(<Logo compact />)
    expect(screen.queryByText('NetAuditor')).not.toBeInTheDocument()
  })

  it('NavIcon es un svg aria-hidden', () => {
    const { container } = render(<NavIcon name="home" />)
    const svg = container.querySelector('svg')
    expect(svg).not.toBeNull()
    expect(svg).toHaveAttribute('aria-hidden', 'true')
  })

  it('PageTransition renderiza hijos con la clase de animación', () => {
    render(
      <MemoryRouter>
        <PageTransition>
          <p>contenido</p>
        </PageTransition>
      </MemoryRouter>,
    )
    expect(screen.getByText('contenido').parentElement).toHaveClass('na-page-in')
  })

  it('colores unificados', () => {
    expect(CRITICIDAD_COLORS.Alta).toBe(CRIT.Alta)
    expect(coverageColor(85)).toBe(OK)
    expect(coverageColor(60)).toBe(CRIT.Media)
    expect(coverageColor(null)).toBe(CRIT.Alta)
  })
})
