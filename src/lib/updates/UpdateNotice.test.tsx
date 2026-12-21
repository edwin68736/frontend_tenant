import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  tauri: true,
  auto: true,
  rel: null as null | { version: string; notes: string; mandatory: boolean; downloadUrl: string },
  fetchLatestRelease: vi.fn(),
  installViaUpdater: vi.fn(),
  openManualDownload: vi.fn(),
  markDismissed: vi.fn(),
  shouldPrompt: vi.fn(() => true),
}))

vi.mock('@/lib/platform/detect', () => ({ isTauriDesktop: () => h.tauri }))
vi.mock('./config', () => ({
  CURRENT_APP_VERSION: '2.5.0',
  UPDATE_APP_NAME: 'Tukifac',
  UPDATE_PRODUCT: 'tukifac',
  getUpdatesApiOrigin: () => 'https://api.example.test',
}))
vi.mock('./updateCheck', () => ({
  get AUTO_UPDATE_ENABLED() {
    return h.auto
  },
  describeInstallError: () => 'No se instaló. Usa «Descargar manualmente».',
  fetchLatestRelease: h.fetchLatestRelease,
  installViaUpdater: h.installViaUpdater,
  openManualDownload: h.openManualDownload,
  markDismissed: h.markDismissed,
  shouldPrompt: h.shouldPrompt,
}))

import { UpdateNotice } from './UpdateNotice'

const REL = { version: '2.6.0', notes: 'Mejoras de caja', mandatory: false, downloadUrl: 'https://api.example.test/dl/1' }

beforeEach(() => {
  h.tauri = true
  h.auto = true
  h.fetchLatestRelease.mockReset().mockResolvedValue(REL)
  h.installViaUpdater.mockReset().mockResolvedValue(undefined)
  h.openManualDownload.mockReset()
  h.markDismissed.mockReset()
  h.shouldPrompt.mockReset().mockReturnValue(true)
})
afterEach(cleanup)

describe('UpdateNotice', () => {
  it('fuera de Tauri (navegador/Android) no consulta ni muestra nada', async () => {
    h.tauri = false
    const { container } = render(<UpdateNotice firstCheckDelayMs={0} />)
    await new Promise((r) => setTimeout(r, 30))
    expect(h.fetchLatestRelease).not.toHaveBeenCalled()
    expect(container.innerHTML).toBe("")
  })

  it('en Tauri con versión nueva muestra el modal con notas y los tres botones', async () => {
    render(<UpdateNotice firstCheckDelayMs={0} />)
    expect(await screen.findByText('Nueva versión disponible')).toBeTruthy()
    expect(h.fetchLatestRelease).toHaveBeenCalledWith({ origin: 'https://api.example.test', product: 'tukifac', current: '2.5.0' })
    expect(screen.getByTestId('update-notes').textContent).toBe('Mejoras de caja')
    expect(screen.queryByTestId('update-mandatory')).toBeNull()
    expect(screen.getByText('Descargar e instalar')).toBeTruthy()
    fireEvent.click(screen.getByText('Descargar manualmente'))
    expect(h.openManualDownload).toHaveBeenCalledWith(REL.downloadUrl)
    expect(screen.getByText('Más tarde')).toBeTruthy()
  })

  it('«Más tarde» cierra y recuerda la versión', async () => {
    render(<UpdateNotice firstCheckDelayMs={0} />)
    fireEvent.click(await screen.findByText('Más tarde'))
    expect(h.markDismissed).toHaveBeenCalledWith('2.6.0')
    expect(screen.queryByText('Nueva versión disponible')).toBeNull()
  })

  it('obligatoria: avisa fuerte pero deja continuar sin actualizar (no bloquea)', async () => {
    h.fetchLatestRelease.mockResolvedValue({ ...REL, mandatory: true })
    render(<UpdateNotice firstCheckDelayMs={0} />)
    expect(await screen.findByTestId('update-mandatory')).toBeTruthy()
    fireEvent.click(screen.getByText('Continuar sin actualizar'))
    expect(screen.queryByText('Nueva versión disponible')).toBeNull()
    expect(h.markDismissed).not.toHaveBeenCalled()
  })

  it('si la instalación automática falla muestra el error y deja el enlace manual (sin romper la app)', async () => {
    h.installViaUpdater.mockRejectedValue(new Error('signature'))
    render(<UpdateNotice firstCheckDelayMs={0} />)
    fireEvent.click(await screen.findByText('Descargar e instalar'))
    expect((await screen.findByTestId('update-error')).textContent).toContain('Descargar manualmente')
    expect(screen.getByText('Reintentar')).toBeTruthy()
    fireEvent.click(screen.getByText('Descargar manualmente'))
    expect(h.openManualDownload).toHaveBeenCalledWith(REL.downloadUrl)
  })

  it('sin clave pública real (build normal) no ofrece instalar: solo descarga manual', async () => {
    h.auto = false
    render(<UpdateNotice firstCheckDelayMs={0} />)
    await screen.findByText('Nueva versión disponible')
    expect(screen.queryByText('Descargar e instalar')).toBeNull()
    expect(screen.getByText('Descargar manualmente')).toBeTruthy()
  })

  it('respeta «más tarde» ya registrado: no muestra el modal', async () => {
    h.shouldPrompt.mockReturnValue(false)
    const { container } = render(<UpdateNotice firstCheckDelayMs={0} />)
    await waitFor(() => expect(h.fetchLatestRelease).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(container.innerHTML).toBe("")
  })

  it('si no hay versión nueva o falla la consulta no muestra nada', async () => {
    h.fetchLatestRelease.mockResolvedValue(null)
    const { container } = render(<UpdateNotice firstCheckDelayMs={0} />)
    await waitFor(() => expect(h.fetchLatestRelease).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(container.innerHTML).toBe("")
  })
})
