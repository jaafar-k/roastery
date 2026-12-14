export type PaymentStatus = 'paid' | 'partial' | 'unpaid'

export type SaleItem = {
  id: string
  productId: string
  productSku: string
  productName: string
  quantity: number
  quantityDisplay: number
  unitPrice: number
  lineTotal: number
  displayUnit: string
}

export type SalePayment = {
  id: string
  method: string
  amount: number
  currency?: string
  amountTendered?: number | null
  exchangeRate?: number | null
  paidAt: string
}

export type Sale = {
  id: string
  customerId: string | null
  customerName: string | null
  status: string
  paymentStatus: PaymentStatus
  subtotal: number
  discountAmount: number
  total: number
  amountPaid: number
  amountOnAccount: number
  balanceDue: number
  notes: string | null
  soldAt: string
  items: SaleItem[]
  payments: SalePayment[]
}

/** Customer account ledger entry (`GET /api/customers/{id}/ledger`). */
export type CustomerLedgerEntry = {
  id: string
  txType: string
  amount: number
  balanceAfter: number
  notes: string | null
  createdAt: string
  referenceId: string | null
}
