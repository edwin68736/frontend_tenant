import { describe, expect, it, vi } from 'vitest'

vi.mock('@/services/contacts.service', () => ({
  contactsService: {
    get: vi.fn().mockResolvedValue({ business_name: 'Proveedor SAC', doc_number: '20123456789', address: 'Av. ACTUAL 1', phone: '', email: '' }),
  },
}))

import { loadPurchaseOrderPdfSupplier } from './purchaseOrderPdf'

describe('loadPurchaseOrderPdfSupplier', () => {
  it('usa la dirección congelada de la orden y no la actual del proveedor', async () => {
    const s = await loadPurchaseOrderPdfSupplier({ contact_id: 3, contact_name: 'x' }, { address: 'Av. Planta 500' })
    expect(s.address).toBe('Av. Planta 500')
  })
  it('sin dirección congelada (orden anterior) usa la del proveedor', async () => {
    const s = await loadPurchaseOrderPdfSupplier({ contact_id: 3, contact_name: 'x' }, null)
    expect(s.address).toBe('Av. ACTUAL 1')
  })
})
