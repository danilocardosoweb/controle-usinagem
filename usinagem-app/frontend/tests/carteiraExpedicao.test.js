import test from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { filtrarCarteira, linhasExcelCarteira, montarCarteiraCliente } from '../src/utils/carteiraExpedicao.js'
import { entregasDoPalete, ordenarRacksPorEntrega, vincularDatasEntrega } from '../src/utils/entregaRomaneio.js'

const pedido = { id: '1', pedido_seq: '100/10', cliente: 'PLP PRODUTOS', produto: 'TR0073', unidade: 'PC', qtd_pedido: '100', saldo_a_prod: 70, dt_fatura: '2026-12-04' }
const apontamento = { cliente: pedido.cliente, ordem_trabalho: pedido.pedido_seq, produto: pedido.produto }

test('exporta a carteira com datas e quantidades reais, sem saldo ERP', () => {
  const [item] = montarCarteiraCliente([{ ...pedido, pedido_cliente: '00123' }], [
    { ...apontamento, quantidade_liquida: 40 },
  ])
  const linhas = linhasExcelCarteira(pedido.cliente, [item])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), 'Carteira')
  const ws = XLSX.read(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })).Sheets.Carteira
  assert.equal(ws.C2.v, '00123')
  assert.equal(ws.E2.w, '04/12/2026')
  assert.equal(ws.F2.t, 'n')
  assert.equal(ws.G2.v, 40)
  assert.equal(ws.H2.v, 60)
  assert.equal(ws.J2.v, 'Produção parcial')
  assert.ok(!linhas[0].includes('Saldo ERP'))
})

test('recorta entregas por ano ou intervalo e combina com a busca', () => {
  const itens = [
    { pedido_seq: '10/10', produto: 'PERFIL A', dataEntrega: '2026-01-01' },
    { pedido_seq: '10/20', produto: 'PERFIL B', dataEntrega: '2026-12-31' },
    { pedido_seq: '11/10', produto: 'PERFIL B', dataEntrega: '2027-01-01' },
    { pedido_seq: '12/10', produto: 'PERFIL B', dataEntrega: '' },
  ]
  assert.deepEqual(filtrarCarteira(itens, { de: '2026-01-01', ate: '2026-12-31' }), itens.slice(0, 2))
  assert.deepEqual(filtrarCarteira(itens, { ate: '2026-12-31', busca: 'perfil b' }), [itens[1]])
  assert.deepEqual(filtrarCarteira(itens), itens)
  assert.deepEqual(filtrarCarteira(itens, { de: '2027-01-01', ate: '2026-12-31' }), [])
})

test('carteira usa producao liquida, ignora embalagem e nao usa saldo do ERP', () => {
  const [item] = montarCarteiraCliente([pedido], [
    { ...apontamento, quantidade_liquida: 40, quantidade: 60 },
    { ...apontamento, quantidade_liquida: 40, exp_unidade: 'embalagem' },
    { ...apontamento, quantidade_liquida: 100, produto: 'OUTRO' },
    { ...apontamento, quantidade_liquida: 100, cliente: 'OUTRO' },
  ])
  assert.equal(item.produzido, 40)
  assert.equal(item.pendente, 60)
  assert.equal(Object.hasOwn(item, 'pendenteERP'), false)
  assert.equal(item.situacao, 'parcial')
})

test('carteira lista falta de producao e nao conclui quando ha unidade divergente ou cadastro duplicado', () => {
  assert.equal(montarCarteiraCliente([pedido], [])[0].situacao, 'pendente')
  const [divergente] = montarCarteiraCliente([pedido], [{ ...apontamento, quantidade_liquida: 120, unidade: 'KG' }])
  assert.equal(divergente.situacao, 'revisar')
  assert.equal(divergente.pendente, null)
  assert.equal(montarCarteiraCliente([pedido, { ...pedido, id: '2' }], [])[0].situacao, 'revisar')
  const [completo] = montarCarteiraCliente([{ ...pedido, unidade: 'KG', qtd_pedido: '100.12' }],
    [{ ...apontamento, unidade: 'KG', quantidade_liquida: '100.12' }])
  assert.equal(completo.situacao, 'completo')
})

test('racks mantem todas as entregas e filtram pela entrega de pelo menos um item', () => {
  const outro = { ...pedido, pedido_seq: '100/20', dt_fatura: '2026-12-08' }
  const itens = vincularDatasEntrega([apontamento, apontamento, { ...apontamento, ordem_trabalho: outro.pedido_seq }], [pedido, outro])
  const racks = [
    { rack: 'USI-1', apontamentos: itens, entregas: entregasDoPalete(itens) },
    { rack: 'USI-2', apontamentos: [], entregas: [{ data: '2026-12-07' }] },
    { rack: 'USI-3', apontamentos: [], entregas: [] },
  ]
  assert.deepEqual(ordenarRacksPorEntrega(racks).map(r => r.rack), ['USI-1', 'USI-2', 'USI-3'])
  assert.deepEqual(ordenarRacksPorEntrega(racks, { de: '2026-12-07', ate: '2026-12-08' }).map(r => r.rack), ['USI-2', 'USI-1'])
  assert.deepEqual(ordenarRacksPorEntrega(racks, { de: '2026-12-08', ate: '2026-12-08' })[0].entregas.map(item => item.data), ['2026-12-04', '2026-12-08'])
  assert.deepEqual(ordenarRacksPorEntrega(racks, { de: '2026-12-08', ate: '2026-12-03' }), [])
})
