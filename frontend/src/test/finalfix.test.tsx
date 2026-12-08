import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CommandOutputDialog } from '../components/CommandOutputDialog'
import { LayerMenu } from '../components/topology/LayerMenu'
import { mockFetch, renderApp } from './helpers'

function expectInBody(el: HTMLElement, container: HTMLElement) {
  // El overlay (`fixed inset-0`) cuelga directamente de document.body, fuera de cualquier ancestro con transform.
  expect(container.contains(el)).toBe(false)
  expect(el.parentElement?.parentElement).toBe(document.body)
}

describe('diálogos y menú en portal', () => {
  it('CommandOutputDialog se monta en document.body y Escape llama a onClose', async () => {
    mockFetch([])
    const onClose = vi.fn()
    const { container } = renderApp(<CommandOutputDialog auditId={3} findingId={1} onClose={onClose} />)
    expectInBody(screen.getByRole('dialog'), container)
    await userEvent.setup().keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('LayerMenu se monta en document.body', () => {
    const { container } = render(
      <div className="na-page-in">
        <LayerMenu x={10} y={10} current="core" onPick={() => {}} onClose={() => {}} />
      </div>,
    )
    const menu = screen.getByRole('menu')
    expect(container.contains(menu)).toBe(false)
    expect(menu.parentElement).toBe(document.body)
  })
})
