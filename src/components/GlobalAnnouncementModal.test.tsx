import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  getActive: vi.fn(),
  user: { id: 7, email: 'caja@x.pe' } as { id: number; email: string } | null,
  blocked: false,
}))

vi.mock('@/services/announcements.service', () => ({ announcementsService: { getActive: h.getActive } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }))
vi.mock('@/contexts/SubscriptionStatusContext', () => ({
  useSubscriptionStatus: () => ({ hub: null, loading: false, blocked: h.blocked }),
}))
vi.mock('@/lib/updates/updateCheck', () => ({ openManualDownload: vi.fn() }))

import GlobalAnnouncementModal, { announcementSeenKey } from './GlobalAnnouncementModal'

const ann = (over = {}) => ({ id: 1, revision: 1, title: 'Feliz Navidad', body_html: '<p>Hola <strong>equipo</strong></p>', ...over })

describe('GlobalAnnouncementModal', () => {
  beforeEach(() => {
    localStorage.clear()
    h.user = { id: 7, email: 'caja@x.pe' }
    h.blocked = false
    h.getActive.mockReset()
  })
  afterEach(cleanup)

  it('muestra el aviso una sola vez por usuario y revisión', async () => {
    h.getActive.mockResolvedValue(ann())
    const { unmount } = render(<GlobalAnnouncementModal />)
    expect(await screen.findByText('Feliz Navidad')).toBeTruthy()
    fireEvent.click(screen.getByText('Cerrar'))
    expect(screen.queryByText('Feliz Navidad')).toBeNull()
    unmount()
    render(<GlobalAnnouncementModal />)
    await waitFor(() => expect(h.getActive).toHaveBeenCalledTimes(2))
    expect(screen.queryByText('Feliz Navidad')).toBeNull()
  })

  it('una revisión nueva (mensaje editado) vuelve a mostrarse', async () => {
    localStorage.setItem(announcementSeenKey('caja@x.pe', { id: 1, revision: 1 }), '1')
    h.getActive.mockResolvedValue(ann({ revision: 2 }))
    render(<GlobalAnnouncementModal />)
    expect(await screen.findByText('Feliz Navidad')).toBeTruthy()
  })

  it('si no hay aviso activo no muestra nada', async () => {
    h.getActive.mockResolvedValue(null)
    render(<GlobalAnnouncementModal />)
    await waitFor(() => expect(h.getActive).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('si la carga falla no muestra nada ni lanza', async () => {
    h.getActive.mockRejectedValue(new Error('red'))
    render(<GlobalAnnouncementModal />)
    await waitFor(() => expect(h.getActive).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('no consulta con la cuenta bloqueada ni sin sesión', async () => {
    h.blocked = true
    render(<GlobalAnnouncementModal />)
    cleanup()
    h.blocked = false
    h.user = null
    render(<GlobalAnnouncementModal />)
    expect(h.getActive).not.toHaveBeenCalled()
  })

  it('sanitiza XSS aunque el servidor falle', async () => {
    h.getActive.mockResolvedValue(
      ann({ body_html: '<p>ok</p><script>window.__x=1</script><img src=x onerror="window.__x=1"><a href="javascript:window.__x=1" onclick="window.__x=1">l</a><iframe src="https://e.com"></iframe>' }),
    )
    render(<GlobalAnnouncementModal />)
    const body = await screen.findByTestId('announcement-body')
    expect(body.innerHTML).not.toMatch(/script|onerror|onclick|javascript:|iframe|<img/i)
    expect(body.textContent).toContain('ok')
  })

  it('los enlaces https salen con target _blank y rel noopener', async () => {
    h.getActive.mockResolvedValue(ann({ body_html: '<a href="https://tukifac.com">web</a>' }))
    render(<GlobalAnnouncementModal />)
    const a = (await screen.findByText('web')) as HTMLAnchorElement
    expect(a.getAttribute('target')).toBe('_blank')
    expect(a.getAttribute('rel')).toContain('noopener')
  })
})
