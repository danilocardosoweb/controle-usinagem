import test from 'node:test'
import assert from 'node:assert/strict'
import { FERIAS_CARTEIRA, inicioDiaGantt, simularGanttCarteira } from '../src/utils/ganttCarteira.js'
import { criarEscalaGantt, unificarPartesGantt } from '../src/utils/escalaGanttCarteira.js'
import { resumirSaldoProducaoCarteira } from '../src/utils/relatorioCarteira.js'

const local = data => Date.parse(`${data}-03:00`)
const item = (horasProducao, pedido_seq = '100/10', dataEntrega = '2026-12-21') => ({
  horasProducao, pedido_seq, dataEntrega, pendente: 1,
})

test('programa os dois turnos e retira uma hora de almoco e de ceia', () => {
  const r = simularGanttCarteira([item(16.45)], { inicio: '2026-12-16T06:00' })
  assert.deepEqual(r.filas[0].partes.map(x => [x.de, x.ate]), [
    [local('2026-12-16T06:00'), local('2026-12-16T12:00')],
    [local('2026-12-16T13:00'), local('2026-12-16T15:24')],
    [local('2026-12-16T15:24'), local('2026-12-16T20:00')],
    [local('2026-12-16T21:00'), local('2026-12-17T00:27')],
  ])
})

test('para a meia-noite de 22/12 e retoma em 04/01, inclusive no modo de fim de semana', () => {
  const r = simularGanttCarteira([item(2)], { inicio: '2026-12-21T23:00', incluirFinsDeSemana: true })
  assert.equal(r.filas[0].partes[0].ate, inicioDiaGantt(FERIAS_CARTEIRA.inicio))
  assert.equal(r.filas[0].partes[1].de, local('2027-01-04T06:00'))
  assert.equal(r.fim, local('2027-01-04T07:00'))
  assert.equal(r.filas[0].atrasado, true)
})

test('ordena pela entrega, ignora saldo sem estimativa e permite ou nao turnos no sabado', () => {
  const itens = [item(1, '100/30', '2026-12-21'), item(null), item(1, '100/20', '2026-12-18')]
  const util = simularGanttCarteira(itens, { inicio: '2026-12-19T06:00' })
  const todos = simularGanttCarteira(itens, { inicio: '2026-12-19T06:00', incluirFinsDeSemana: true })
  assert.equal(util.semEstimativa, 1)
  assert.deepEqual(util.filas.map(r => r.item.pedido_seq), ['100/20', '100/30'])
  assert.equal(util.fim, local('2026-12-21T08:00'))
  assert.equal(todos.fim, local('2026-12-19T08:00'))
})

test('cenario PLP de 71,834 horas atravessa as ferias com a jornada atual', () => {
  const r = simularGanttCarteira([item(71.834)], { inicio: '2026-12-16T06:00' })
  assert.equal(r.fim, local('2027-01-04T13:29:02.400'))
  assert.ok(simularGanttCarteira([item(1)], { inicio: '2026-12-16T06:00', almoco: '15:00' }).erro)
})

test('escala agrupa ferias em uma coluna e mantem os limites de cada barra', () => {
  const simulacao = simularGanttCarteira([item(3)], { inicio: '2026-12-21T23:00' })
  const escala = criarEscalaGantt(simulacao, false)
  assert.deepEqual(escala.colunas.map(c => c.tipo), ['dia', 'ferias', 'dia'])
  const pausa = escala.colunas[1]
  assert.equal(pausa.de, local('2026-12-22T00:00'))
  assert.equal(pausa.ate, local('2027-01-04T00:00'))
  assert.equal(escala.posicao(simulacao.filas[0].partes[0].ate), escala.posicao(pausa.de))
  assert.ok(escala.posicao(simulacao.filas[0].partes[1].de) > escala.posicao(pausa.ate))
})

test('resumo une blocos adjacentes de pedidos, mas preserva as pausas', () => {
  const simulacao = simularGanttCarteira([item(5), item(2, '100/20')], { inicio: '2026-12-21T06:00' })
  assert.deepEqual(unificarPartesGantt(simulacao.filas), [
    { de: local('2026-12-21T06:00'), ate: local('2026-12-21T12:00') },
    { de: local('2026-12-21T13:00'), ate: local('2026-12-21T14:00') },
  ])
})

test('saldos do recorte mantem PC separado de KG e identificam peso parcial', () => {
  assert.deepEqual(resumirSaldoProducaoCarteira([
    { unidade: 'PC', pendente: 80, pesoSaldoKg: 40 },
    { unidade: 'KG', pendente: 14.25, pesoSaldoKg: 14.25 },
    { unidade: 'PC', pendente: 10, pesoSaldoKg: null },
    { unidade: 'PC', pendente: 0, pesoSaldoKg: 0 },
    { unidade: 'PC', pendente: null, pesoSaldoKg: null },
  ]), { pecas: 90, kg: 54.25, itensComPeso: 2, itensSemPeso: 1, pesoEstimado: true })
})
