import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classificarAcabamentoEstoque, correspondeAcabamentoEstoque } from '../src/utils/acabamentoEstoque.js'

test('classifica apenas acabamentos reconhecidos no final do codigo', () => {
  assert.equal(classificarAcabamentoEstoque(' tp8204160177ncnv '), 'natural')
  assert.equal(classificarAcabamentoEstoque('TP820416O077NCNV'), 'natural')
  assert.equal(classificarAcabamentoEstoque('TP8329160203CZFV'), 'pintado')
  assert.equal(classificarAcabamentoEstoque('TP8329160254PTFV'), 'pintado')
  assert.equal(classificarAcabamentoEstoque('TP8329160152NAFV'), 'nao_identificado')
  assert.equal(classificarAcabamentoEstoque('NCNV'), 'nao_identificado')
  assert.equal(classificarAcabamentoEstoque(null), 'nao_identificado')
})

test('todos preserva os produtos sem acabamento identificado', () => {
  const produtos = ['TP8204160177NCNV', 'TP8329160203CZFV', 'TP8329160152NAFV']
  const filtrar = filtro => produtos.filter(produto => correspondeAcabamentoEstoque(produto, filtro))
  assert.deepEqual(filtrar('todos'), produtos)
  assert.deepEqual(filtrar('natural'), [produtos[0]])
  assert.deepEqual(filtrar('pintado'), [produtos[1]])
  assert.deepEqual(filtrar('nao_identificado'), [produtos[2]])
})
