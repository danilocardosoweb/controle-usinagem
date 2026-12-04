import test from 'node:test'
import assert from 'node:assert/strict'
import { montarCarteiraCliente } from '../src/utils/carteiraExpedicao.js'
import { entregasDoPalete, ordenarRacksPorEntrega, vincularDatasEntrega } from '../src/utils/entregaRomaneio.js'

const pedido = { id: '1', pedido_seq: '100/10', cliente: 'PLP PRODUTOS', produto: 'TR0073', unidade: 'PC', qtd_pedido: '100', saldo_a_prod: 70, dt_fatura: '2026-12-04' }
const apontamento = { cliente: pedido.cliente, ordem_trabalho: pedido.pedido_seq, produto: pedido.produto }

test('carteira usa producao liquida, ignora embalagem e separa saldo do ERP', () => {
  const [item] = montarCarteiraCliente([pedido], [
    { ...apontamento, quantidade_liquida: 40, quantidade: 60 },
    { ...apontamento, quantidade_liquida: 40, exp_unidade: 'embalagem' },
    { ...apontamento, quantidade_liquida: 100, produto: 'OUTRO' },
    { ...apontamento, quantidade_liquida: 100, cliente: 'OUTRO' },
  ])
  assert.equal(item.produzido, 40)
  assert.equal(item.pendente, 60)
  assert.equal(item.pendenteERP, 70)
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
