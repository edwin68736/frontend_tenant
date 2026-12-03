import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  ContactAddressesEditor,
  MAX_CONTACT_ADDRESSES,
  buildAddressesPayload,
  draftFromAddress,
  newAddressRow,
  type AddressDraft,
} from './ContactAddressesEditor'

afterEach(cleanup)

// El selector de ubigeo consulta la API: aquí solo importa que se muestre.
vi.mock('@/components/UbigeoSelects', () => ({ UbigeoSelects: () => <div data-testid="ubigeo" /> }))

const row = (over: Partial<AddressDraft> = {}): AddressDraft => ({ ...newAddressRow(), address: 'Jr. Dos 2', ...over })

describe('buildAddressesPayload', () => {
  it('manda la principal primero y marcada, y las adicionales con su id', () => {
    const out = buildAddressesPayload(
      { id: 7, label: '', address: ' Av. Uno 1 ', ubigeo: '150101', country: '' },
      [row({ id: 9, label: ' Almacén ', address: ' Jr. Dos 2 ', distritoId: '150102' }), row({ address: 'Nueva' })],
    )
    expect(out).toHaveLength(3)
    expect(out[0]).toEqual({ id: 7, label: 'Principal', address: 'Av. Uno 1', ubigeo: '150101', country: '', is_primary: true })
    expect(out[1]).toMatchObject({ id: 9, label: 'Almacén', address: 'Jr. Dos 2', ubigeo: '150102', is_primary: false })
    expect(out[2].id).toBeUndefined()
    expect(out.filter((a) => a.is_primary)).toHaveLength(1)
  })

  it('conserva el país de la principal y de las adicionales', () => {
    const out = buildAddressesPayload({ address: 'A', ubigeo: '', country: 'US' }, [row({ country: 'CO' })])
    expect(out[0].country).toBe('US')
    expect(out[1].country).toBe('CO')
  })
})

describe('draftFromAddress', () => {
  it('descompone el ubigeo en departamento/provincia/distrito y trata el id 0 como nueva', () => {
    const d = draftFromAddress({ id: 0, label: 'Principal', address: ' X ', ubigeo: '150101', is_primary: true })
    expect(d).toMatchObject({ id: undefined, address: 'X', regionId: '150000', provinciaId: '150100', distritoId: '150101' })
    expect(draftFromAddress({ id: 5, label: 'A', address: 'Y', ubigeo: '', is_primary: false }).id).toBe(5)
  })
})

describe('ContactAddressesEditor', () => {
  it('agrega, hace principal y quita direcciones', () => {
    const onChange = vi.fn()
    const onMakePrimary = vi.fn()
    const r = row({ key: 'k1', label: 'Almacén' })
    render(<ContactAddressesEditor extras={[r]} onChange={onChange} onMakePrimary={onMakePrimary} entityLabel="cliente" />)
    expect(screen.getByDisplayValue('Almacén')).toBeTruthy()
    expect(screen.getByText('Dirección 2')).toBeTruthy()

    fireEvent.click(screen.getByText('Agregar dirección'))
    expect(onChange).toHaveBeenLastCalledWith([r, expect.objectContaining({ address: '' })])

    fireEvent.click(screen.getByText('Hacer principal'))
    expect(onMakePrimary).toHaveBeenCalledWith('k1')

    fireEvent.click(screen.getByTitle('Quitar'))
    expect(onChange).toHaveBeenLastCalledWith([])
  })

  it('no deja pasar del tope de direcciones', () => {
    const extras = Array.from({ length: MAX_CONTACT_ADDRESSES - 1 }, (_, i) => row({ key: `k${i}` }))
    render(<ContactAddressesEditor extras={extras} onChange={vi.fn()} onMakePrimary={vi.fn()} entityLabel="proveedor" />)
    expect((screen.getByText('Agregar dirección').closest('button') as HTMLButtonElement).disabled).toBe(true)
  })
})
