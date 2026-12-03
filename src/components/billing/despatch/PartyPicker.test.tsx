import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PartyPicker } from './PartyPicker'

afterEach(cleanup)

const list = vi.fn()
const get = vi.fn()
vi.mock('@/services/contacts.service', () => ({
  contactsService: { list: (...a: unknown[]) => list(...a), get: (id: number) => get(id) },
}))
vi.mock('@/services/consulta.service', () => ({ consultaService: {} }))
vi.mock('@/components/UbigeoSelects', () => ({ UbigeoSelects: () => null }))

const party = { tipo_doc: '6', num_doc: '20100070970', rzn_social: 'CLIENTE SAC', address: 'Av. Uno 1', ubigeo: '150101' }
const two = {
  addresses: [
    { id: 1, label: 'Principal', address: 'Av. Uno 1', ubigeo: '150101', is_primary: true },
    { id: 2, label: 'Almacén', address: 'Jr. Dos 2', ubigeo: '080101', is_primary: false },
  ],
}

describe('PartyPicker – direcciones guardadas', () => {
  it('con varias direcciones deja elegir y rellena dirección y ubigeo de la guía', async () => {
    list.mockResolvedValue([{ id: 7, doc_number: '20100070970' }])
    get.mockResolvedValue(two)
    const onChange = vi.fn()
    render(<PartyPicker value={party} onChange={onChange} contactType="customer" companyRuc="20123456789" />)
    const select = await screen.findByLabelText('Dirección guardada del cliente')
    fireEvent.change(select, { target: { value: '2' } })
    expect(onChange).toHaveBeenLastCalledWith({ ...party, address: 'Jr. Dos 2', ubigeo: '080101' })
  })

  it('con una sola dirección no muestra el selector', async () => {
    list.mockResolvedValue([{ id: 7, doc_number: '20100070970' }])
    get.mockResolvedValue({ addresses: [two.addresses[0]] })
    render(<PartyPicker value={party} onChange={() => {}} contactType="customer" companyRuc="20123456789" />)
    await waitFor(() => expect(get).toHaveBeenCalled())
    expect(screen.queryByLabelText('Dirección guardada del cliente')).toBeNull()
  })
})
