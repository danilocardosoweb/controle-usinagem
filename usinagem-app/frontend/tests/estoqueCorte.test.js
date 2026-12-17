import test from 'node:test'
import assert from 'node:assert/strict'
import { comprimentoEstoqueCorte, eEstoqueCorte, pedidoCompativelEstoque } from '../src/utils/estoqueCorte.js'
import { classificarPalete } from '../src/utils/localizarPalete.js'

const palete = { ordem_trabalho: 'ESTOQUE/01', produto: 'TP0192152250NCNT', comprimento_acabado_mm: 2250, unidade: 'PC', saldo_quantidade: 136 }
const pedido = { pedido_seq: '100/10', cliente: 'CLIENTE A', produto: palete.produto, unidade: 'PCS', qtd_pedido: 150, status: 'pendente' }

test('estoque de corte nao aparece como disponivel nem e confundido com TESTE/01', () => {
  assert.equal(eEstoqueCorte({ pedido_seq: 'TESTE/01' }), false)
  assert.equal(classificarPalete({ saldos: [palete] }).situacao, 'estoque_corte')
})

test('a compatibilidade exige codigo completo, medida, unidade e pedido aberto', () => {
  assert.equal(comprimentoEstoqueCorte(palete.produto), 2250)
  assert.equal(comprimentoEstoqueCorte('TP-0192'), 0)
  assert.equal(pedidoCompativelEstoque(palete, pedido), true)
  for (const alteracao of [{ unidade: 'KG' }, { qtd_pedido: 135 }, { status: 'cancelado' }, { produto: 'TP0192152250NCNV' }]) {
    assert.equal(pedidoCompativelEstoque(palete, { ...pedido, ...alteracao }), false)
  }
  assert.equal(pedidoCompativelEstoque({ ...palete, comprimento_acabado_mm: 2300 }, pedido), false)
})
