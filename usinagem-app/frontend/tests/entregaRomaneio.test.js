import test from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { celulaExcelDataEntrega, formatarDataEntrega, formatarEntregaPedido, vincularDatasEntrega } from '../src/utils/entregaRomaneio.js'

test('usa a data da sequencia e nao copia datas de outro cliente ou produto', () => {
  const item = { pedido_seq: '87951/50', cliente: 'PLP PRODUTOS', produto: 'TR0073' }
  const pedidos = [
    { ...item, dt_fatura: '2026-11-27' },
    { ...item, pedido_seq: '87951/80', dt_fatura: '2026-12-01' },
    { ...item, cliente: 'OUTRO', dt_fatura: '2026-12-02' },
    { ...item, produto: 'OUTRO', dt_fatura: '2026-12-03' },
  ]
  const itens = [item, { ...item, pedido_seq: '87951/80' }, { ...item, pedido_seq: '87951/99' }]
  assert.deepEqual(vincularDatasEntrega(itens, pedidos).map(i => i.data_entrega), ['2026-11-27', '2026-12-01', ''])
  assert.equal(vincularDatasEntrega([item], [...pedidos, { ...item, dt_fatura: '2026-12-05' }])[0].data_entrega, '')
})

test('grava datas reais no Excel e preserva o dia civil sem converter pelo fuso', () => {
  const ws = XLSX.utils.aoa_to_sheet([['Data de Entrega'], [celulaExcelDataEntrega('2026-12-01')]])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Romaneio')
  const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
  const reaberta = XLSX.read(bytes, { cellNF: true }).Sheets.Romaneio
  assert.equal(reaberta.A2.t, 'n')
  assert.equal(reaberta.A2.w, '01/12/2026')
  assert.equal(formatarDataEntrega('2026-12-01'), '01/12/2026')
  assert.equal(formatarDataEntrega('2026-02-30'), '')
  assert.equal(celulaExcelDataEntrega(null), '')
  assert.equal(formatarEntregaPedido('2026-12-18'), '18/12/2026')
  assert.equal(formatarEntregaPedido('18/12/2026'), '18/12/2026')
})
