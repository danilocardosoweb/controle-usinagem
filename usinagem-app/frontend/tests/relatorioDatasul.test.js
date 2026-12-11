import test from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { planilhasDatasul, prepararRelatorioDatasul } from '../src/utils/relatorioDatasul.js'

const base = { romaneio_id: 10, pedido_seq: '87951/90', cliente: 'PLP', produto: 'TR0073161098NCNV', unidade: 'PC',
  quantidade: 850, peso_estimado_kg: 878.235, comprimento_acabado_mm: 1098, rack_ou_pallet: 'USI-2936', status_item: 'pendente' }

test('mantem o detalhe e agrupa somente pedido, produto, OP, cliente e unidade compativeis', () => {
  const itens = [
    { ...base, id: 1, apontamento_id: 'a' },
    { ...base, id: 2, apontamento_id: 'b', rack_ou_pallet: 'USI-2914', quantidade: 400 },
    { ...base, id: 3, apontamento_id: 'c', rack_ou_pallet: 'USI-2906' },
    { ...base, id: 4, apontamento_id: 'd', unidade: 'KG', quantidade: 57.125 },
    { ...base, id: 5, apontamento_id: 'e', pedido_seq: '87951/100' },
    { ...base, id: 6, apontamento_id: 'f', produto: 'TR0073160729NCNV' },
    { ...base, id: 7, apontamento_id: 'g', cliente: 'OUTRO' },
    { ...base, id: 8, apontamento_id: 'a', quantidade: 0, lote_externo: '126490040' },
  ]
  const apontamentos = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => ({
    id, nro_op: id === 'c' ? 'OP099' : '001272', unidade: id === 'd' ? 'KG' : 'PC',
  }))
  const r = prepararRelatorioDatasul(itens, apontamentos, [{ ...base, dt_fatura: '2026-12-04' }])
  assert.equal(r.detalhe.length, 7)
  assert.equal(r.detalhe.find(i => i.id === 1).lote, '126490040')
  assert.equal(r.agrupado.length, 6)
  const g = r.agrupado.find(i => i.totalItens === 2)
  assert.deepEqual([g.quantidade, g.totalRacks, g.unidade, g.op], [1250, 2, 'PC', '001272'])
  assert.equal(r.agrupado.find(i => i.unidade === 'KG').pesoKg, 57.125)
  assert.deepEqual(r.totaisPorUnidade, [{ unidade: 'PC', quantidade: 4650 }, { unidade: 'KG', quantidade: 57.125 }])
  assert.equal(r.pendencias.length, 0)
})

test('separa pendencias e exporta OP como texto, quantidade como numero e entrega como data', () => {
  const itens = [
    { ...base, id: 1, apontamento_id: 'a', unidade: null },
    { ...base, id: 2, apontamento_id: 'b' },
    { ...base, id: 3, apontamento_id: 'a', status_item: 'nao_encontrado' },
    { ...base, id: 4, apontamento_id: 'c' },
    { ...base, id: 5, apontamento_id: 'a', quantidade: 7.5 },
  ]
  const apontamentos = [{ id: 'a', nro_op: '001272' }, { id: 'c', nro_op: 'OP99', unidade: 'KG' }]
  const r = prepararRelatorioDatasul(itens, apontamentos, [{ ...base, dt_fatura: '2026-12-04' }])
  assert.equal(r.agrupado.length, 1)
  assert.equal(r.pendencias.length, 4)
  const wb = XLSX.utils.book_new()
  for (const { nome, linhas } of planilhasDatasul(r)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), nome)
  const { Sheets } = XLSX.read(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }))
  assert.equal(Sheets.Agrupado.C2.t, 's')
  assert.equal(Sheets.Agrupado.C2.v, '001272')
  assert.equal(Sheets.Agrupado.F2.v, 850)
  assert.equal(Sheets.Agrupado.F2.t, 'n')
  assert.ok(Object.values(Sheets.Detalhado).some(cell => cell?.w === '04/12/2026'))
  assert.ok(Sheets['Revisar antes de apontar'])
})
