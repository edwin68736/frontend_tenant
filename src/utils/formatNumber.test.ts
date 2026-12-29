import { describe, expect, it } from 'vitest'

import { formatMoney, formatMoneyTicket } from './format'
import { formatSaleMoney, formatSaleUnitPrice } from './formatMoney'
import { formatCount, formatNumber, formatQty } from './formatNumber'
import {
  formatAmountDisplay,
  formatAmountInput,
  formatUnitPrice,
  formatUnitPriceInput,
  parseMoneyInput,
} from './money'

describe('formatNumber', () => {
  it('usa coma para los miles y punto para los decimales', () => {
    expect(formatNumber(1234567.89)).toBe('1,234,567.89')
    expect(formatNumber(1000)).toBe('1,000.00')
    expect(formatNumber(999.999)).toBe('1,000.00')
    expect(formatNumber(0)).toBe('0.00')
    expect(formatNumber('12500.5')).toBe('12,500.50')
  })

  it('maneja negativos, sin "-0.00"', () => {
    expect(formatNumber(-1234.5)).toBe('-1,234.50')
    expect(formatNumber(-0.001)).toBe('0.00')
  })

  it('trata los valores no numéricos como cero', () => {
    expect(formatNumber(undefined)).toBe('0.00')
    expect(formatNumber(null)).toBe('0.00')
    expect(formatNumber('abc')).toBe('0.00')
    expect(formatNumber(Infinity)).toBe('0.00')
  })

  it('respeta los decimales pedidos', () => {
    expect(formatNumber(3.75, { decimals: 3 })).toBe('3.750')
    expect(formatNumber(1500.4, { decimals: 0 })).toBe('1,500')
    expect(formatNumber(1234.5, { maxDecimals: 6 })).toBe('1,234.50')
    expect(formatNumber(1234.005543, { maxDecimals: 6 })).toBe('1,234.005543')
  })

  it('no agrupa los decimales', () => {
    expect(formatNumber(0.123456, { decimals: 6 })).toBe('0.123456')
  })

  it('grouping: false sirve para el valor de un input', () => {
    expect(formatNumber(1234567.89, { grouping: false })).toBe('1234567.89')
  })
})

describe('envoltorios', () => {
  it('cantidades y conteos', () => {
    expect(formatQty(5)).toBe('5')
    expect(formatQty(1250.5)).toBe('1,250.5')
    expect(formatQty(0.1 + 0.2)).toBe('0.3')
    expect(formatQty(1.23456, 3)).toBe('1.235')
    expect(formatCount(12500)).toBe('12,500')
  })

  it('montos con símbolo', () => {
    expect(formatMoney(1234.5)).toBe('S/ 1,234.50')
    expect(formatMoney(1234.5, 'USD')).toBe('US$ 1,234.50')
    expect(formatSaleMoney(1234.5, 'USD')).toBe('US$ 1,234.50')
    expect(formatMoneyTicket(1234.5)).toBe('S/1,234.50')
    expect(formatSaleUnitPrice(1500.0045)).toBe('S/ 1,500.0045')
  })

  it('montos sin símbolo', () => {
    expect(formatAmountDisplay(1234.567)).toBe('1,234.57')
    expect(formatUnitPrice(4.5)).toBe('4.50')
    expect(formatUnitPrice(0.0045)).toBe('0.0045')
  })

  it('el texto de los inputs no lleva comas y vuelve a leerse igual', () => {
    expect(formatAmountInput(1234.5)).toBe('1234.50')
    expect(formatUnitPriceInput(12345.0045)).toBe('12345.0045')
    expect(parseMoneyInput(formatAmountInput(1234.5))).toBe(1234.5)
  })
})
