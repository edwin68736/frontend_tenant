import { describe, expect, it } from 'vitest'
import { MOTIVOS, buildPayload, emptyDraft, validateDraft, type DespatchDraft, type ValidationContext } from './despatchModel'

const RUC = '20999999999'
const ctx: ValidationContext = { companyRuc: RUC, fleet: { carriers: [], drivers: [], vehicles: [] }, hasSeries: true }
const party = (num_doc: string) => ({ tipo_doc: '6', num_doc, rzn_social: 'Empresa', address: 'Av. Uno 100', ubigeo: '150101' })

const partyErrors = (patch: Partial<DespatchDraft>, kind: '09' | '31' = '31') =>
  validateDraft({ ...emptyDraft(kind, 1), ...patch }, ctx).party ?? []

describe('guía transportista con la propia empresa', () => {
  it.each([
    ['remitente', RUC, '20555555555'],
    ['destinatario', '20555555555', RUC],
    ['ambos', RUC, RUC],
  ])('admite la propia empresa como %s', (_, remitente, destinatario) => {
    expect(partyErrors({ party: party(remitente), receiver: party(destinatario) })).toEqual([])
  })

  it('sigue exigiendo remitente y destinatario', () => {
    expect(partyErrors({})).toHaveLength(3) // remitente, su dirección y destinatario
  })

})

describe('guía remitente con la propia empresa', () => {
  const errs = (motivo: DespatchDraft['motivo']) => partyErrors({ motivo, party: party(RUC) }, '09').join(' ')

  it('«Otros» lo admite', () => {
    expect(errs('otros')).toBe('')
  })

  it.each(['venta', 'devolucion'] as const)('%s sigue sin admitirlo', (motivo) => {
    expect(errs(motivo)).toContain('tu propia empresa')
  })
})

describe('motivos del catálogo 20 en la guía remitente', () => {
  const base = (motivo: DespatchDraft['motivo'], extra: Partial<DespatchDraft> = {}): DespatchDraft => ({
    ...emptyDraft('09', 1),
    motivo,
    partida: { address: 'Av. Origen 1', ubigeo: '150101', branchId: null },
    llegada: { address: 'Av. Destino 2', ubigeo: '040101', branchId: null },
    peso: '5',
    items: [{ key: 'a', codigo: 'P1', descripcion: 'Caja', unidad: 'NIU', cantidad: 1 }],
    ...extra,
  })
  const errs = (d: DespatchDraft) => validateDraft(d, ctx)
  const build = (d: DespatchDraft) => buildPayload(d, 7, ctx.fleet, { ruc: RUC, razon: 'Mi Empresa' })

  it('los 14 motivos del catálogo están disponibles con su código', () => {
    expect(MOTIVOS.map((m) => m.code)).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09', '13', '14', '17', '18', '19'])
  })

  it('venta con entrega a terceros exige comprador distinto del destinatario y lo envía', () => {
    const sin = errs(base('venta_terceros', { party: party('20555555555') }))
    expect(sin.party?.join(' ')).toContain('comprador')
    const igual = errs(base('venta_terceros', { party: party('20555555555'), comprador: party('20555555555') }))
    expect(igual.party?.join(' ')).toContain('distinto')
    const ok = base('venta_terceros', { party: party('20555555555'), comprador: party('20777777777') })
    expect(errs(ok).party ?? []).toEqual([])
    const p = build(ok)
    expect(p.envio.cod_traslado).toBe('03')
    expect(p.comprador?.num_doc).toBe('20777777777')
    expect(p.destinatario.num_doc).toBe('20555555555')
  })

  it('recojo de bienes transformados: destinatario = empresa y proveedor como tercero', () => {
    const d = base('recojo', { party: party('20444444444') })
    expect(errs(d).party ?? []).toEqual([])
    const p = build(d)
    expect(p.envio.cod_traslado).toBe('07')
    expect(p.destinatario.num_doc).toBe(RUC)
    expect(p.tercero?.num_doc).toBe('20444444444')
    expect(errs(base('recojo', { party: party(RUC) })).party?.join(' ')).toContain('proveedor')
  })

  it('importación e itinerante: sin parte que elegir, destinatario = empresa, sin tercero', () => {
    for (const [m, cod] of [['importacion', '08'], ['itinerante', '18']] as const) {
      const d = base(m, { aduanaNumero: '118-2026-10-123456' })
      expect(errs(d).party ?? []).toEqual([])
      const p = build(d)
      expect(p.envio.cod_traslado).toBe(cod)
      expect(p.destinatario.num_doc).toBe(RUC)
      expect(p.tercero).toBeUndefined()
    }
  })

  it('importación, exportación y zona primaria exigen el documento aduanero con formato válido', () => {
    expect(errs(base('zona_primaria', { party: party('20555555555') })).motivo ?? []).toEqual([])
    for (const m of ['importacion', 'exportacion', 'zona_primaria'] as const) {
      if (m !== 'zona_primaria') expect(errs(base(m, { party: party('20555555555') })).motivo?.join(' ')).toContain('Indica el número')
      expect(errs(base(m, { party: party('20555555555'), aduanaNumero: 'T001-5' })).motivo?.join(' ')).toContain('formato')
      const reg = m === 'exportacion' ? '40' : '10'
      expect(errs(base(m, { party: party('20555555555'), aduanaNumero: `118-2026-${reg}-123456` })).motivo ?? []).toEqual([])
    }
  })

  it('la DAM/DS no admite ceros a la izquierda y lleva el régimen del motivo (10 importación, 40 exportación)', () => {
    const exp = (n: string) => errs(base('exportacion', { party: party('20555555555'), aduanaNumero: n })).motivo?.join(' ') ?? ''
    expect(exp('118-2026-40-012345')).toContain('formato')
    expect(exp('118-2026-10-123456')).toContain('régimen')
    expect(exp('118-2026-40-1')).toBe('')
    expect(errs(base('importacion', { aduanaNumero: '118-2026-40-123456' })).motivo?.join(' ')).toContain('régimen')
  })

  it('importación envía RUC y anexo del depósito de partida', () => {
    const d = base('importacion', { aduanaNumero: '118-2026-10-123457', partidaRuc: '20555555555', partidaCodLocal: '0000' })
    expect(errs(d).motivo ?? []).toEqual([])
    const p = build(d)
    expect(p.envio.partida_ruc).toBe('20555555555')
    expect(p.envio.partida_cod_local).toBe('0000')
    expect(errs({ ...d, partidaRuc: '123' }).motivo?.join(' ')).toContain('11 dígitos')
  })

  it('el manifiesto (91) y la cita portuaria (92) solo valen en zona primaria', () => {
    const d = base('exportacion', { party: party('20555555555'), aduanaTipo: '92', aduanaEmisor: '20509076175', aduanaNumero: 'CITA-2026-0001' })
    expect(errs(d).motivo?.join(' ')).toContain('no aplica')
    expect(errs({ ...d, motivo: 'zona_primaria' }).motivo ?? []).toEqual([])
    expect(errs({ ...d, motivo: 'zona_primaria', aduanaEmisor: '' }).motivo?.join(' ')).toContain('administrador portuario')
    expect(errs({ ...d, motivo: 'zona_primaria' }).motivo ?? []).toEqual([])
    expect(build({ ...d, motivo: 'zona_primaria' }).docs_relacionados).toEqual([{ tipo: '92', nro: 'CITA-2026-0001', emisor: '20509076175' }])
  })

  it('exportación envía DAM, indicador de traslado total y cliente del exterior', () => {
    const d = base('exportacion', {
      party: { tipo_doc: '0', num_doc: 'US-998877', rzn_social: 'Acme Inc', address: '', ubigeo: '' },
      aduanaTipo: '50',
      aduanaNumero: '118-2026-40-654321',
      totalDam: true,
      m1l: true,
    })
    expect(errs(d)).toEqual({})
    const p = build(d)
    expect(p.envio.cod_traslado).toBe('09')
    expect(p.envio.ind_traslado_total_dam).toBe(true)
    expect(p.destinatario.tipo_doc).toBe('0')
    expect(p.docs_relacionados).toEqual([{ tipo: '50', nro: '118-2026-40-654321', emisor: undefined }])
  })

  it('zona primaria admite la propia empresa como destinatario; venta y consignación no', () => {
    const own = { party: party(RUC), aduanaNumero: '118-2026-10-123456' }
    expect(errs(base('zona_primaria', own)).party ?? []).toEqual([])
    for (const m of ['venta', 'consignacion', 'confirmacion', 'transformacion'] as const) {
      expect(errs(base(m, { party: party(RUC) })).party?.join(' ')).toContain('tu propia empresa')
    }
  })

  it('transformación exige RUC en quien transforma (SUNAT 3417 con DNI)', () => {
    const dni = { ...party('71234567'), tipo_doc: '1' }
    expect(errs(base('transformacion', { party: dni })).party?.join(' ')).toContain('RUC')
    expect(errs(base('transformacion', { party: party('20555555555') })).party ?? []).toEqual([])
  })

  it('consignación, venta sujeta a confirmación y transformación viajan con su código', () => {
    for (const [m, cod] of [['consignacion', '05'], ['confirmacion', '14'], ['transformacion', '17']] as const) {
      const d = base(m, { party: party('20555555555') })
      expect(errs(d).party ?? []).toEqual([])
      const p = build(d)
      expect(p.envio.cod_traslado).toBe(cod)
      expect(p.envio.ind_traslado_total_dam).toBeUndefined()
      expect(p.comprador).toBeUndefined()
    }
  })
})
