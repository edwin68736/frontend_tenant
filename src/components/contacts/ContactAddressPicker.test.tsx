import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ContactAddressPicker } from './ContactAddressPicker'

afterEach(cleanup)

const get = vi.fn()
vi.mock('@/services/contacts.service', () => ({ contactsService: { get: (id: number) => get(id) } }))

const two = {
  addresses: [
    { id: 1, label: 'Principal', address: 'Av. Uno 1', ubigeo: '150101', is_primary: true },
    { id: 2, label: 'Almacén', address: 'Jr. Dos 2', ubigeo: '150101', is_primary: false },
  ],
}

describe('ContactAddressPicker', () => {
  it('no aparece con una sola dirección ni sin cliente', async () => {
    get.mockResolvedValue({ addresses: [two.addresses[0]] })
    const { container } = render(<ContactAddressPicker contactId={5} value={null} onChange={() => {}} />)
    await waitFor(() => expect(get).toHaveBeenCalled())
    expect(container.querySelector('select')).toBeNull()
    cleanup()
    const r2 = render(<ContactAddressPicker contactId={null} value={null} onChange={() => {}} />)
    expect(r2.container.querySelector('select')).toBeNull()
  })

  it('con varias muestra la lista; elegir la principal manda null y otra manda su id', async () => {
    get.mockResolvedValue(two)
    const onChange = vi.fn()
    render(<ContactAddressPicker contactId={5} value={null} onChange={onChange} />)
    const select = await screen.findByLabelText('Dirección del cliente')
    expect(screen.getByText(/Almacén — Jr\. Dos 2/)).toBeTruthy()
    fireEvent.change(select, { target: { value: '2' } })
    expect(onChange).toHaveBeenLastCalledWith(2)
    fireEvent.change(select, { target: { value: '1' } })
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('una dirección elegida que ya no existe vuelve a la principal', async () => {
    get.mockResolvedValue(two)
    const onChange = vi.fn()
    render(<ContactAddressPicker contactId={5} value={99} onChange={onChange} />)
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(null))
  })

  it('con explicitPrimary elegir la principal emite su id', async () => {
    get.mockResolvedValue(two)
    const onChange = vi.fn()
    render(<ContactAddressPicker contactId={5} value={2} onChange={onChange} explicitPrimary />)
    const select = await screen.findByLabelText('Dirección del cliente')
    fireEvent.change(select, { target: { value: '1' } })
    expect(onChange).toHaveBeenLastCalledWith(1)
  })

  it('pasar de ningún cliente a uno no borra la dirección ya fijada; cambiar de cliente sí', async () => {
    get.mockResolvedValue(two)
    const onChange = vi.fn()
    const { rerender } = render(<ContactAddressPicker contactId={null} value={2} onChange={onChange} />)
    rerender(<ContactAddressPicker contactId={5} value={2} onChange={onChange} />)
    await screen.findByLabelText('Dirección del cliente')
    expect(onChange).not.toHaveBeenCalledWith(null)
    rerender(<ContactAddressPicker contactId={6} value={2} onChange={onChange} />)
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(null))
  })
})

describe('ContactAddressPicker – aviso sin ubigeo', () => {
  it('avisa cuando la dirección elegida no tiene distrito', async () => {
    get.mockResolvedValue({
      addresses: [
        { id: 1, label: 'Principal', address: 'Av. Uno 1', ubigeo: '150101', is_primary: true },
        { id: 2, label: 'Almacén', address: 'Jr. Dos 2', ubigeo: '', is_primary: false },
      ],
    })
    render(<ContactAddressPicker contactId={5} value={2} onChange={() => {}} />)
    await screen.findByLabelText('Dirección del cliente')
    expect(screen.getByText(/no tiene distrito/)).toBeTruthy()
  })

  it('no avisa si la elegida tiene distrito', async () => {
    get.mockResolvedValue(two)
    render(<ContactAddressPicker contactId={5} value={null} onChange={() => {}} />)
    await screen.findByLabelText('Dirección del cliente')
    expect(screen.queryByText(/no tiene distrito/)).toBeNull()
  })
})
