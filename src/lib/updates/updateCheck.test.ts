import { describe, expect, it, vi } from 'vitest'

const capApp = vi.hoisted(() => ({ getInfo: vi.fn() }))
vi.mock('@capacitor/app', () => ({ App: { getInfo: capApp.getInfo } }))

import {
  DISMISS_MS,
  describeInstallError,
  fetchLatestRelease,
  getInstalledAndroidBuild,
  installViaUpdater,
  markDismissed,
  shouldPrompt,
  type InstallDeps,
} from './updateCheck'

const ok = (body: unknown) => vi.fn().mockResolvedValue({ ok: true, json: async () => body }) as unknown as typeof fetch
const base = { origin: 'https://api.tukifac.com/', product: 'tukifac', current: '2.5.0' }

describe('fetchLatestRelease', () => {
  it('devuelve la versión nueva y arma la URL con producto, plataforma y versión actual', async () => {
    const f = ok({ update_available: true, version: '2.6.0', notes: 'Mejoras', mandatory: true, download_url: 'https://api.tukifac.com/api/public/app-releases/7/download' })
    const r = await fetchLatestRelease({ ...base, fetchImpl: f })
    expect(r).toEqual({ version: '2.6.0', notes: 'Mejoras', mandatory: true, downloadUrl: 'https://api.tukifac.com/api/public/app-releases/7/download' })
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(
      'https://api.tukifac.com/api/public/app-releases/latest?product=tukifac&platform=windows&current=2.5.0',
    )
  })
  it('null si no hay actualización', async () => {
    expect(await fetchLatestRelease({ ...base, fetchImpl: ok({ update_available: false }) })).toBeNull()
  })
  it('null si el servidor dice que hay update pero la versión no es mayor (defensa)', async () => {
    expect(await fetchLatestRelease({ ...base, fetchImpl: ok({ update_available: true, version: '2.5.0', download_url: 'https://x/y' }) })).toBeNull()
    expect(await fetchLatestRelease({ ...base, fetchImpl: ok({ update_available: true, version: '2.4.0', download_url: 'https://x/y' }) })).toBeNull()
  })
  it('null si el enlace de descarga no es http(s)', async () => {
    expect(await fetchLatestRelease({ ...base, fetchImpl: ok({ update_available: true, version: '2.6.0', download_url: 'javascript:alert(1)' }) })).toBeNull()
    expect(await fetchLatestRelease({ ...base, fetchImpl: ok({ update_available: true, version: '2.6.0' }) })).toBeNull()
  })
  it('null ante error HTTP o de red, sin lanzar', async () => {
    expect(await fetchLatestRelease({ ...base, fetchImpl: vi.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch })).toBeNull()
    expect(await fetchLatestRelease({ ...base, fetchImpl: vi.fn().mockRejectedValue(new Error('network')) as unknown as typeof fetch })).toBeNull()
  })
  it('mandatory solo es true si viene exactamente true', async () => {
    const r = await fetchLatestRelease({ ...base, fetchImpl: ok({ update_available: true, version: '2.6.0', mandatory: 'yes', download_url: 'https://x/y' }) })
    expect(r?.mandatory).toBe(false)
  })
})

describe('«Más tarde»', () => {
  const mem = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
  }
  it('no vuelve a avisar de la misma versión durante 24 h y luego sí', () => {
    const kv = mem()
    const rel = { version: '2.6.0', mandatory: false }
    expect(shouldPrompt(rel, 1_000, kv)).toBe(true)
    markDismissed('2.6.0', 1_000, kv)
    expect(shouldPrompt(rel, 1_000 + DISMISS_MS - 1, kv)).toBe(false)
    expect(shouldPrompt(rel, 1_000 + DISMISS_MS + 1, kv)).toBe(true)
    expect(shouldPrompt({ version: '2.7.0', mandatory: false }, 2_000, kv)).toBe(true) // otra versión
  })
  it('la obligatoria avisa siempre', () => {
    const kv = mem()
    markDismissed('2.6.0', 1_000, kv)
    expect(shouldPrompt({ version: '2.6.0', mandatory: true }, 2_000, kv)).toBe(true)
  })
})

describe('describeInstallError', () => {
  it('siempre remite a la descarga manual', () => {
    for (const e of [new Error('signature verification failed'), new Error('error sending request'), 'otra cosa', undefined]) {
      expect(describeInstallError(e)).toContain('Descargar manualmente')
    }
  })
  it('distingue firma, red y permisos', () => {
    expect(describeInstallError(new Error('Invalid signature'))).toContain('firma')
    expect(describeInstallError(new Error('network down'))).toContain('descargar')
    expect(describeInstallError(new Error('access denied'))).toContain('antivirus')
  })
})

describe('installViaUpdater', () => {
  const mk = (over: Partial<InstallDeps> = {}) => ({
    check: vi.fn().mockResolvedValue({
      downloadAndInstall: async (cb?: (e: { event: string; data?: { contentLength?: number; chunkLength?: number } }) => void) => {
        cb?.({ event: 'Started', data: { contentLength: 200 } })
        cb?.({ event: 'Progress', data: { chunkLength: 50 } })
        cb?.({ event: 'Progress', data: { chunkLength: 150 } })
        cb?.({ event: 'Finished' })
      },
    }),
    relaunch: vi.fn().mockResolvedValue(undefined),
    ...over,
  }) as InstallDeps & { relaunch: ReturnType<typeof vi.fn> }
  it('descarga, informa el progreso y reinicia', async () => {
    const d = mk()
    const seen: Array<number | null> = []
    await installViaUpdater((p) => seen.push(p), d)
    expect(seen).toEqual([25, 100, 100])
    expect(d.relaunch).toHaveBeenCalledOnce()
  })
  it('lanza (para caer al enlace manual) si el updater no encuentra versión', async () => {
    const d = mk({ check: vi.fn().mockResolvedValue(null) })
    await expect(installViaUpdater(undefined, d)).rejects.toThrow()
    expect(d.relaunch).not.toHaveBeenCalled()
  })
  it('lanza si falla la descarga/firma y NO reinicia', async () => {
    const d = mk({ check: vi.fn().mockResolvedValue({ downloadAndInstall: async () => { throw new Error('signature') } }) })
    await expect(installViaUpdater(undefined, d)).rejects.toThrow('signature')
    expect(d.relaunch).not.toHaveBeenCalled()
  })
  it('sin clave pública real (build normal) no intenta instalar', async () => {
    await expect(installViaUpdater()).rejects.toThrow('auto-update-disabled')
  })
})

describe('Android: fetchLatestRelease por versionCode', () => {
  const PLAY = 'https://play.google.com/store/apps/details?id=com.tukifac.tenant'
  const android = { ...base, platform: 'android' as const, currentCode: 102025 }
  const body = (over: Record<string, unknown> = {}) => ({ update_available: true, version: '2.6.0', version_code: 102600, notes: 'n', mandatory: false, store_url: PLAY, ...over })

  it('arma la URL con platform=android y current_code, y devuelve el enlace de Play Store', async () => {
    const f = ok(body())
    const r = await fetchLatestRelease({ ...android, fetchImpl: f })
    expect(r).toEqual({ version: '2.6.0', notes: 'n', mandatory: false, downloadUrl: '', storeUrl: PLAY })
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(
      'https://api.tukifac.com/api/public/app-releases/latest?product=tukifac&platform=android&current=2.5.0&current_code=102025',
    )
  })
  it('compara por versionCode: igual o menor no avisa', async () => {
    expect(await fetchLatestRelease({ ...android, fetchImpl: ok(body({ version_code: 102025 })) })).toBeNull()
    expect(await fetchLatestRelease({ ...android, fetchImpl: ok(body({ version_code: 100000 })) })).toBeNull()
    expect(await fetchLatestRelease({ ...android, fetchImpl: ok(body({ version_code: 102026 })) })).not.toBeNull()
  })
  it('acepta market:// y rechaza enlaces que no son de Play Store', async () => {
    expect((await fetchLatestRelease({ ...android, fetchImpl: ok(body({ store_url: 'market://details?id=com.tukifac.tenant' })) }))?.storeUrl).toBe('market://details?id=com.tukifac.tenant')
    expect(await fetchLatestRelease({ ...android, fetchImpl: ok(body({ store_url: 'https://evil.example/app.apk' })) })).toBeNull()
    expect(await fetchLatestRelease({ ...android, fetchImpl: ok(body({ store_url: undefined })) })).toBeNull()
  })
  it('sin versión publicada o con error: null', async () => {
    expect(await fetchLatestRelease({ ...android, fetchImpl: ok({ update_available: false }) })).toBeNull()
    expect(await fetchLatestRelease({ ...android, fetchImpl: vi.fn().mockRejectedValue(new Error('network')) as unknown as typeof fetch })).toBeNull()
  })
})

describe('getInstalledAndroidBuild', () => {
  const fb = { code: 102025, version: '2.5.0' }
  it('usa App.getInfo (build = versionCode)', async () => {
    capApp.getInfo.mockResolvedValue({ version: '2.5.1', build: '102100' })
    expect(await getInstalledAndroidBuild(fb)).toEqual({ code: 102100, version: '2.5.1' })
  })
  it('si getInfo falla o devuelve algo raro usa el manifiesto', async () => {
    capApp.getInfo.mockRejectedValue(new Error('no plugin'))
    expect(await getInstalledAndroidBuild(fb)).toEqual(fb)
    capApp.getInfo.mockResolvedValue({ version: '', build: 'abc' })
    expect(await getInstalledAndroidBuild(fb)).toEqual(fb)
  })
})
