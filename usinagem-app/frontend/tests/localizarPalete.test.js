import test from 'node:test'
import assert from 'node:assert/strict'
import { classificarPalete, codigoPaleteBusca } from '../src/utils/localizarPalete.js'

const saldo = { saldo_quantidade: 50, cliente: 'CLIENTE A' }
const item = { romaneio_id: 5, quantidade: 50, status_item: 'pendente' }
const romaneio = status => ({ id: 5, status, numero_romaneio: 'ROM-5' })

test('aceita numeracao simples e normaliza a etiqueta do palete', () => {
  for (const entrada of ['2956', 'usi2956', ' USI - 2956 ']) {
    assert.equal(codigoPaleteBusca(entrada), 'USI-2956')
  }
  assert.equal(codigoPaleteBusca('2956, 2505'), null)
  assert.equal(codigoPaleteBusca('USI%2956'), null)
})

test('diferencia palete ausente, zerado, disponivel e com conflito de clientes', () => {
  assert.equal(classificarPalete({}).situacao, 'nao_encontrado')
  assert.equal(classificarPalete({ saldos: [{ ...saldo, saldo_quantidade: 0 }] }).situacao, 'sem_saldo')
  assert.equal(classificarPalete({ saldos: [saldo] }).situacao, 'disponivel')
  assert.equal(classificarPalete({ saldos: [saldo, { ...saldo, cliente: 'CLIENTE B' }] }).situacao, 'conflito_clientes')
})

test('historico de expedicao prevalece sobre saldo e romaneio cancelado nao reserva', () => {
  const dados = { saldos: [saldo], itens: [item] }
  assert.equal(classificarPalete({ ...dados, romaneios: [romaneio('expedido')] }).situacao, 'expedido')
  assert.equal(classificarPalete({ ...dados, romaneios: [romaneio('pendente')] }).situacao, 'em_romaneio')
  const cancelado = classificarPalete({ ...dados, romaneios: [romaneio('cancelado')] })
  assert.equal(cancelado.situacao, 'disponivel')
  assert.equal(cancelado.vinculos.length, 1)
})

test('nao apresenta divergencias ou vinculos incompletos como disponiveis', () => {
  assert.equal(classificarPalete({ saldos: [saldo], itens: [item] }).situacao, 'vinculo_a_verificar')
  assert.equal(classificarPalete({ saldos: [{ ...saldo, romaneio_numero: 'ROM-5' }], romaneios: [romaneio('pendente')] }).situacao, 'vinculo_a_verificar')
  assert.equal(classificarPalete({
    saldos: [saldo], itens: [{ ...item, status_item: 'nao_encontrado' }], romaneios: [romaneio('expedido')],
  }).situacao, 'divergencia')
})
