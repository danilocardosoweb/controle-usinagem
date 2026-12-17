import assert from 'node:assert/strict'
import { test } from 'node:test'
import { historicoProdutosEstoque, sugerirProdutosEstoque } from '../src/utils/estoqueCorte.js'

test('sugere a producao mais recente do operador sem herdar estoque ou embalagem', () => {
  const row = (produto, operador, inicio, extra = {}) => ({ produto, operador, inicio, quantidade: 10, ...extra })
  const historico = historicoProdutosEstoque([
    row('TR0073160365NCNV', 'Ana', '2026-12-15'),
    row('TR0073160193NCNV', 'Bia', '2026-12-16'),
    row('TR0073160162NCNV', 'Ana', '2026-12-17', { exp_unidade: 'EMBALAGEM' }),
    row('TR0073160537NCNV', 'Ana', '2026-12-17', { ordem_trabalho: 'ESTOQUE/01' }),
    row('TR0073160365NCNV', 'Bia', '2026-12-14'),
  ], 'ana')

  assert.equal(historico.ultimoProduto, 'TR0073160365NCNV')
  assert.deepEqual(sugerirProdutosEstoque(historico.produtos, 'tr-0073'), ['TR0073160193NCNV', 'TR0073160365NCNV'])
  assert.equal(historicoProdutosEstoque([], 'Ana').ultimoProduto, '')
})
