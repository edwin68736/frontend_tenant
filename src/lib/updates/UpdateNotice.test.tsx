import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  tauri: true,
  android: false,
  installed: { code: 100, version: '2.5.0' },
  openStoreListing: vi.fn(),
  getInstalledAndroidBuild: vi.fn(),
  auto: true,
  rel: null as null | { version: string; notes: string; mandatory: boolean; downloadUrl: string },
  fetchLatestRelease: vi.fn(),
  installViaUpdater: vi.fn(),
  openManualDownload: vi.fn(),
}))

vi.mock('@/lib/platform/detect', () => ({ isTauriDesktop: () => h.tauri, isCapacitorAndroid: () => h.android }))
vi.mock('./config', () => ({
  CURRENT_APP_VERSION: '2.5.0',
  CURRENT_APP_VERSION_CODE: 100,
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
  openStoreListing: h.openStoreListing,
  getInstalledAndroidBuild: h.getInstalledAndroidBuild,
}))

import { UpdateNotice } from './UpdateNotice'

const REL = { version: '2.6.0', notes: 'Mejoras de caja', mandatory: false, downloadUrl: 'https://api.example.test/dl/1' }

beforeEach(() => {
  h.tauri = true
  h.android = false
  h.openStoreListing.mockReset()
  h.getInstalledAndroidBuild.mockReset().mockResolvedValue(h.installed)
  h.auto = true
  h.fetchLatestRelease.mockReset().mockResolvedValue(REL)
  h.installViaUpdater.mockReset().mockResolvedValue(undefined)
  h.openManualDownload.mockReset()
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
    expect(screen.getByTestId('update-notes').textContent).toContain('Mejoras de caja')
    expect(screen.queryByTestId('update-mandatory')).toBeNull()
    expect(screen.getByText('Descargar e instalar')).toBeTruthy()
    fireEvent.click(screen.getByText('Descargar manualmente'))
    expect(h.openManualDownload).toHaveBeenCalledWith(REL.downloadUrl)
    expect(screen.getByText('Más tarde')).toBeTruthy()
  })

  it('«Más tarde» cierra el aviso solo en esta sesión: no se recuerda entre aperturas', async () => {
    const first = render(<UpdateNotice firstCheckDelayMs={0} />)
    fireEvent.click(await screen.findByText('Más tarde'))
    expect(screen.queryByText('Nueva versión disponible')).toBeNull()
    first.unmount()
    // Al volver a abrir la app (o iniciar sesión) sigue desactualizada ⇒ vuelve a avisar.
    render(<UpdateNotice firstCheckDelayMs={0} />)
    expect(await screen.findByText('Nueva versión disponible')).toBeTruthy()
  })

  it('tras «Más tarde», volver a avisar al iniciar o cerrar sesión (cambia sessionKey)', async () => {
    const { rerender } = render(<UpdateNotice firstCheckDelayMs={0} sessionKey="out" />)
    fireEvent.click(await screen.findByText('Más tarde'))
    expect(screen.queryByText('Nueva versión disponible')).toBeNull()
    rerender(<UpdateNotice firstCheckDelayMs={0} sessionKey="in" />)
    expect(await screen.findByText('Nueva versión disponible')).toBeTruthy()
  })

  it('obligatoria: avisa fuerte pero deja continuar sin actualizar (no bloquea)', async () => {
    h.fetchLatestRelease.mockResolvedValue({ ...REL, mandatory: true })
    render(<UpdateNotice firstCheckDelayMs={0} />)
    expect(await screen.findByTestId('update-mandatory')).toBeTruthy()
    fireEvent.click(screen.getByText('Continuar sin actualizar'))
    expect(screen.queryByText('Nueva versión disponible')).toBeNull()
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

  it('si no hay versión nueva o falla la consulta no muestra nada', async () => {
    h.fetchLatestRelease.mockResolvedValue(null)
    const { container } = render(<UpdateNotice firstCheckDelayMs={0} />)
    await waitFor(() => expect(h.fetchLatestRelease).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(container.innerHTML).toBe("")
  })

  describe('Android (Capacitor)', () => {
    const AND = { version: '2.6.0', notes: 'Novedades Android', mandatory: false, downloadUrl: '', storeUrl: 'https://play.google.com/store/apps/details?id=com.tukifac.tenant' }
    beforeEach(() => {
      h.tauri = false
      h.android = true
      h.fetchLatestRelease.mockResolvedValue(AND)
    })

    it('consulta por plataforma android con el versionCode instalado', async () => {
      render(<UpdateNotice firstCheckDelayMs={0} />)
      await screen.findByText('Nueva versión disponible')
      expect(h.fetchLatestRelease).toHaveBeenCalledWith({
        origin: 'https://api.example.test',
        product: 'tukifac',
        current: '2.5.0',
        platform: 'android',
        currentCode: 100,
      })
    })

    it('«Actualizar» abre la ficha de Play Store; no hay botones de descarga ni de instalación', async () => {
      render(<UpdateNotice firstCheckDelayMs={0} />)
      fireEvent.click(await screen.findByText('Actualizar'))
      expect(h.openStoreListing).toHaveBeenCalledWith(AND.storeUrl)
      expect(screen.queryByText('Descargar manualmente')).toBeNull()
      expect(screen.queryByText('Descargar e instalar')).toBeNull()
      expect(screen.getByTestId('update-notes').textContent).toContain('Novedades Android')
    })

    it('«Más tarde» solo oculta la sesión; la obligatoria solo avisa y deja continuar', async () => {
      const { unmount } = render(<UpdateNotice firstCheckDelayMs={0} />)
      fireEvent.click(await screen.findByText('Más tarde'))
      expect(screen.queryByText('Nueva versión disponible')).toBeNull()
      unmount()
      h.fetchLatestRelease.mockResolvedValue({ ...AND, mandatory: true })
      render(<UpdateNotice firstCheckDelayMs={0} />)
      expect(await screen.findByTestId('update-mandatory')).toBeTruthy()
      fireEvent.click(screen.getByText('Continuar sin actualizar'))
      expect(screen.queryByText('Nueva versión disponible')).toBeNull()
    })

    it('sin versión publicada o con error de red no muestra nada', async () => {
      h.fetchLatestRelease.mockResolvedValue(null)
      const { container } = render(<UpdateNotice firstCheckDelayMs={0} />)
      await waitFor(() => expect(h.fetchLatestRelease).toHaveBeenCalled())
      await new Promise((r) => setTimeout(r, 20))
      expect(container.innerHTML).toBe('')
    })

    it('en navegador (ni Tauri ni Android) no hace nada', async () => {
      h.android = false
      h.tauri = false
      const { container } = render(<UpdateNotice firstCheckDelayMs={0} />)
      await new Promise((r) => setTimeout(r, 30))
      expect(h.fetchLatestRelease).not.toHaveBeenCalled()
      expect(container.innerHTML).toBe('')
    })
  })
})
