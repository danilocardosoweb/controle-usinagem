import test from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { carregarCamposProducaoExcel } from '../src/utils/camposProducaoExcel.js'

test('exporta OP por apontamento e data real do pedido correspondente', async () => {
  const pedidos = [
    { pedido_seq: '87951/90', cliente: 'PLP', produto: 'TR0073', dt_fatura: '2026-12-08' },
    { pedido_seq: '87951/100', cliente: 'PLP', produto: 'TR0073', dt_fatura: '2026-12-15' },
  ]
  const supabase = {
    from(tabela) {
      assert.equal(tabela, 'pedidos')
      return {
        select() {
          return {
            async in(campo, sequencias) {
              assert.equal(campo, 'pedido_seq')
              assert.deepEqual(sequencias, ['87951/90', '87951/100'])
              return { data: pedidos }
            },
          }
        },
      }
    },
  }
  const apontamentos = [
    { ordem_trabalho: '87951/90', cliente: 'PLP', produto: 'TR0073', nro_op: ' 00123 ' },
    { pedido_seq: '87951/100', cliente: 'PLP', codigoPerfil: 'TR0073', nroOp: 'OP057' },
    { pedido_seq: '87951/90', cliente: 'OUTRO', produto: 'TR0073' },
    { produto: 'TR0073' },
  ]
  const { porApontamento, consultaIncompleta } = await carregarCamposProducaoExcel(supabase, apontamentos)
  assert.equal(consultaIncompleta, false)

  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.json_to_sheet(apontamentos.map(a => porApontamento.get(a)), { origin: 'A3' })
  XLSX.utils.book_append_sheet(wb, ws, 'Producao')
  const aba = XLSX.read(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })).Sheets.Producao
  assert.equal(aba.B3.v, 'Data de Entrega')
  assert.equal(aba.A4.t, 's')
  assert.equal(aba.A4.v, '00123')
  assert.equal(aba.A5.v, 'OP057')
  assert.equal(aba.B4.t, 'n')
  assert.equal(aba.B4.w, '08/12/2026')
  assert.equal(aba.B5.w, '15/12/2026')
  assert.equal(aba.A6.v, '')
  assert.equal(aba.B6.v, '')
  assert.equal(aba.B7.v, '')
})
