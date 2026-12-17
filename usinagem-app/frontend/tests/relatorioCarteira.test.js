import test from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { consultarPedidosCarteira, planilhasRelatorioCarteira, prepararRelatorioCarteira, resumirRelatorioCarteira } from '../src/utils/relatorioCarteira.js'
import { horasDiaCarteira, intervaloOperacionalCarteira } from '../src/utils/historicoRitmoCarteira.js'

const pedido = { cliente: 'PLP', produto: 'TR0073', unidade: 'PC', qtd_pedido: 100, nro_op: '00123' }
const pedidos = [
  { ...pedido, pedido_seq: '123/10', dt_fatura: '2026-12-08' },
  { ...pedido, pedido_seq: '123/20', dt_fatura: '2026-12-09' },
  { ...pedido, pedido_seq: '124/10', unidade: 'KG', dt_fatura: '2026-12-16' },
  { ...pedido, pedido_seq: '125/10', dt_fatura: '2026-12-01' },
  { ...pedido, pedido_seq: '126/10' },
]
const apontamentos = [
  { ...pedidos[0], quantidade: 85, quantidade_liquida: 60 },
  { ...pedidos[0], quantidade_liquida: 20, exp_unidade: 'embalagem' },
  { ...pedidos[0], quantidade_liquida: 20, cliente: 'Outro' },
  { ...pedidos[1], quantidade_liquida: 140 },
  { ...pedidos[2], quantidade_liquida: 20.375 },
  { ...pedidos[3], quantidade_liquida: 50.5, unidade: null },
]

test('acompanha saldo, atendimento e prazo por item sem misturar unidades', () => {
  const itens = prepararRelatorioCarteira(pedidos, apontamentos, '2026-12-09')
  const porSeq = seq => itens.find(i => i.pedido_seq === seq)
  assert.equal(porSeq('123/10').produzido, 60)
  assert.equal(porSeq('123/10').atraso, 1)
  assert.equal(porSeq('123/20').atendimento, 1)
  assert.equal(porSeq('123/20').excedente, 40)
  assert.equal(porSeq('124/10').prazo, 'Próximos 7 dias')
  assert.equal(porSeq('125/10').situacao, 'revisar')
  assert.equal(porSeq('125/10').prazo, 'A confirmar')
  const r = resumirRelatorioCarteira(itens)
  assert.deepEqual([r.pedidos, r.itens, r.completo, r.parcial, r.pendente, r.revisar, r.atrasados, r.proximos, r.semData], [4, 5, 1, 2, 1, 1, 1, 1, 1])
  assert.deepEqual(r.unidades.PC, { solicitado: 300, produzido: 200, pendente: 140, excedente: 40, atraso: 40, itensEstimados: 0, atendimento: 160 / 300,
    itensComSaldo: 2, itensComPrazo: 0, horasProducao: null, diasProducao: null, mediaProducaoDia: null, diasBaseRitmo: 0 })
  assert.equal(r.unidades.KG.pendente, 79.625)
})

test('mantem producao expedida, estima unidade ausente e nao converte unidade explicitamente divergente', () => {
  const itens = prepararRelatorioCarteira(pedidos.slice(0, 3), [
    { ...pedidos[0], unidade: null, quantidade_liquida: 75, romaneio_numero: 'ROM-EXPEDIDO' },
    { ...pedidos[1], unidade: 'PC', quantidade_liquida: 100, romaneio_numero: 'ROM-EXPEDIDO' },
    { ...pedidos[2], unidade: 'PC', quantidade_liquida: 75, romaneio_numero: 'ROM-EXPEDIDO' },
  ], '2026-12-09')
  assert.equal(itens.length, 3)
  assert.deepEqual(itens.map(i => [i.situacao, i.producaoEstimada]), [['parcial', true], ['completo', false], ['revisar', false]])
  assert.equal(itens[0].pendente, 25)
  assert.equal(resumirRelatorioCarteira(itens).unidades.PC.itensEstimados, 1)
  assert.equal(planilhasRelatorioCarteira(itens)[2].linhas[1].at(-1), 'PC estimado pela unidade do pedido')
})

test('reconcilia apontamento legado em KG com o pedido mesmo com outra OP registrada', () => {
  const pedido = { cliente: 'LASSANE', pedido_seq: '88118/100', produto: 'TL1908152000NCNV',
    unidade: 'KG', qtd_pedido: 300, dt_fatura: '2026-12-18', nro_op: 'OP044' }
  const [item] = prepararRelatorioCarteira([pedido], [{
    ...pedido, unidade: null, quantidade_liquida: 243, nro_op: 'OP017',
  }], '2026-12-09')
  assert.equal(item.produzido, 243)
  assert.equal(item.pendente, 57)
  assert.equal(item.pesoSaldoKg, 57)
  assert.equal(item.atendimento, 0.81)
  assert.equal(item.producaoEstimada, true)
  assert.equal(item.dataEntrega, '2026-12-18')
  assert.equal(planilhasRelatorioCarteira([item])[2].linhas[1].at(-1), 'KG estimado pela unidade do pedido')
})

test('reabre as abas com OP textual e datas, quantidades e percentuais numericos', () => {
  const wb = XLSX.utils.book_new()
  const itens = prepararRelatorioCarteira(pedidos.slice(0, 1), apontamentos, '2026-12-09')
  for (const { nome, linhas } of planilhasRelatorioCarteira(itens)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), nome)
  }
  const lido = XLSX.read(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }))
  assert.equal(lido.SheetNames.length, 4)
  const ws = lido.Sheets['Itens da carteira']
  assert.equal(ws.D2.t, 's')
  assert.equal(ws.D2.v, '00123')
  assert.equal(ws.F2.w, '08/12/2026')
  assert.equal(ws.I2.v, 60)
  assert.equal(ws.M2.w, '60.0%')
})

test('estima dias com produção em Brasília, deduplica datas e usa o mesmo produto como base', () => {
  const p = [pedidos[0], pedidos[1], pedidos[2], { ...pedidos[0], pedido_seq: '200/10', produto: 'SEM HISTORICO' }]
  const historico = [
    { ...p[0], inicio: '2026-12-07T23:00:00-03:00', fim: '2026-12-08T00:00:00-03:00', quantidade_liquida: 12 },
    { ...p[0], inicio: '2026-12-08T02:30:00Z', fim: '2026-12-08T03:30:00Z', quantidade_liquida: 8 },
    { ...p[0], inicio: '2026-12-08T09:00:00-03:00', fim: '2026-12-08T10:00:00-03:00', quantidade_liquida: 20 },
    { ...p[0], inicio: '2026-12-09T09:00:00-03:00', quantidade_liquida: 5 },
    { ...p[0], inicio: '2026-10-01T09:00:00-03:00', quantidade_liquida: 5 },
    { ...p[2], inicio: '2026-12-08T09:00:00-03:00', quantidade_liquida: 5 },
  ]
  const itens = prepararRelatorioCarteira(p, historico, '2026-12-09')
  const porSeq = seq => itens.find(i => i.pedido_seq === seq)
  assert.equal(porSeq('123/10').mediaProducaoHora, 16)
  assert.equal(porSeq('123/10').diasBaseRitmo, 2)
  assert.equal(porSeq('123/10').horasProducao, 3.125)
  assert.equal(porSeq('123/10').diasProducao, 3.125 / horasDiaCarteira)
  assert.equal(porSeq('123/20').fonteRitmo, 'Mesmo produto e cliente')
  assert.equal(porSeq('123/20').horasProducao, 6.25)
  assert.equal(porSeq('124/10').diasProducao, null)
  const resumo = resumirRelatorioCarteira(itens)
  assert.deepEqual([resumo.unidades.PC.mediaProducaoDia, resumo.unidades.PC.horasProducao, resumo.unidades.PC.itensComPrazo, resumo.unidades.PC.itensComSaldo], [15, 9.375, 2, 3])
  assert.equal(resumirRelatorioCarteira([porSeq('123/20')]).unidades.PC.mediaProducaoDia, null)
  const ws = XLSX.utils.aoa_to_sheet(planilhasRelatorioCarteira([porSeq('123/10')])[2].linhas)
  assert.equal(ws.R2.v, 16)
  assert.equal(ws.S2.v, 3.125)
  assert.equal(ws.S2.t, 'n')
})

test('busca histórico antigo de pedidos fora da carteira e usa ferramenta como referência sem misturar unidades', () => {
  const exato = { ...pedido, pedido_seq: '300/10', produto: 'TR0011170292NCNI' }
  const analogo = { ...pedido, pedido_seq: '301/10', produto: 'TR0011170765NCNI' }
  const base = { ...exato, pedido_seq: '100/99', unidade: null,
    inicio: '2026-08-03T16:10:00-03:00', fim: '2026-08-03T17:10:00-03:00', quantidade_liquida: 50 }
  const itens = prepararRelatorioCarteira([exato, analogo], [base,
    { ...base, unidade: 'KG', cliente: 'OUTRO', quantidade_liquida: 500 },
  ], '2026-12-09')
  assert.equal(itens[0].mediaProducaoHora, 50)
  assert.equal(itens[0].horasProducao, 2)
  assert.equal(itens[0].fonteRitmo, 'Mesmo produto e cliente')
  assert.equal(itens[0].ritmoReferencia, true)
  assert.equal(itens[1].mediaProducaoHora, 50)
  assert.match(itens[1].fonteRitmo, /Mesma ferramenta/)
  assert.equal(itens[1].ritmoReferencia, true)
})

test('jornada atual soma 16h27 e preserva a janela do historico anterior', () => {
  assert.equal(Math.round(horasDiaCarteira * 60), 987)
  const inicio = '2026-12-09T01:00:00-03:00'
  assert.equal(intervaloOperacionalCarteira(inicio, '2026-12-09T01:20:00-03:00').data, '2026-12-08')
  assert.equal(intervaloOperacionalCarteira(inicio, '2026-12-09T01:21:00-03:00'), null)
  assert.ok(intervaloOperacionalCarteira('2026-12-08T16:00:00-03:00', '2026-12-08T17:00:00-03:00'))
  assert.ok(intervaloOperacionalCarteira('2026-12-16T06:00:00-03:00', '2026-12-16T07:00:00-03:00'))
  assert.equal(intervaloOperacionalCarteira('2026-12-17T00:05:00-03:00', '2026-12-17T00:27:00-03:00').data, '2026-12-16')
  assert.equal(intervaloOperacionalCarteira('2026-12-17T00:05:00-03:00', '2026-12-17T00:28:00-03:00'), null)
})

test('nao estima saldo usando apenas um apontamento de quatro minutos', () => {
  const p = { ...pedido, pedido_seq: '87934/30', produto: 'TR2185171805NCNI', qtd_pedido: 3000 }
  const [i] = prepararRelatorioCarteira([p], [{
    ...p, inicio: '2026-11-09T10:00:00-03:00', fim: '2026-11-09T10:04:00-03:00', quantidade_liquida: 1314,
  }], '2026-12-09')
  assert.equal(i.pendente, 1686)
  assert.equal(i.horasProducao, null)
})

test('exibe ritmo em pedido concluido sem somar horas ao saldo', () => {
  const p = { ...pedido, pedido_seq: '87934/50' }
  const [i] = prepararRelatorioCarteira([p], [{
    ...p, inicio: '2026-11-09T10:00:00-03:00', fim: '2026-11-09T11:00:00-03:00', quantidade_liquida: 100,
  }], '2026-12-09')
  assert.equal(i.pendente, 0)
  assert.equal(i.mediaProducaoHora, 100)
  assert.equal(i.horasProducao, 0)
  assert.equal(i.diasProducao, 0)
})

test('usa mediana de produtos locais ou da usinagem para novos itens sem misturar PC e KG', () => {
  const novo = { ...pedido, produto: 'TR9999161000NCNI', pedido_seq: '900/10' }
  const externo = { ...novo, cliente: 'OUTRO', pedido_seq: '901/10' }
  const kg = { ...externo, unidade: 'KG', pedido_seq: '901/20' }
  const historico = [100, 200, 10000].map((qtd, index) => ({
    ...pedido, produto: `TR100${index}161000NCNI`, pedido_seq: `800/${index}`,
    inicio: '2026-11-09T10:00:00-03:00', fim: '2026-11-09T11:00:00-03:00', quantidade_liquida: qtd,
  }))
  const [i, j, k] = prepararRelatorioCarteira([novo, externo, kg], historico, '2026-12-09')
  assert.equal(i.mediaProducaoHora, 200)
  assert.equal(i.horasProducao, 0.5)
  assert.equal(i.produtosBaseRitmo, 3)
  assert.equal(i.fonteRitmo, 'Mediana histórica do cliente')
  assert.equal(i.ritmoReferencia, true)
  assert.equal(j.fonteRitmo, 'Mediana histórica da usinagem')
  assert.equal(k.mediaProducaoHora, null)
  assert.equal(k.horasProducao, null)
})

test('peso do saldo usa comprimento acabado e peso linear; KG ja e peso', () => {
  const codigo = 'TR007316O446NCNV'
  const p = pedidos.map((i, n) => n === 0 ? { ...i, produto: codigo } : i)
  const a = apontamentos.map((i, n) => n === 0 ? { ...i, produto: codigo } : i)
  const ferramentas = [{ ferramenta: 'TR-0073', comprimento_mm: 446, peso_linear: 0.942 }]
  const itens = prepararRelatorioCarteira(p, a, '2026-12-09', ferramentas)
  const porSeq = seq => itens.find(i => i.pedido_seq === seq)
  assert.equal(porSeq('123/10').pesoSaldoKg, 16.805)
  assert.equal(porSeq('123/20').pesoSaldoKg, 0)
  assert.equal(porSeq('124/10').pesoSaldoKg, 79.625)
  assert.equal(porSeq('125/10').pesoSaldoKg, null)
  assert.equal(porSeq('126/10').pesoSaldoKg, null)
  const { linhas } = planilhasRelatorioCarteira([porSeq('123/10')])[2]
  const ws = XLSX.utils.aoa_to_sheet(linhas)
  assert.equal(ws.K1.v, 'Peso estimado do saldo (kg)')
  assert.equal(ws.K2.t, 'n')
  assert.equal(ws.K2.v, 16.805)
})

test('busca pedidos alem do limite da primeira pagina', async () => {
  const limites = []
  const signal = new AbortController().signal
  const query = {
    select: () => query,
    order: () => query,
    range: (de, ate) => { limites.push([de, ate]); return query },
    abortSignal: async s => {
      assert.equal(s, signal)
      return { data: limites.length === 1 ? Array(500).fill(pedido) : [pedido] }
    },
  }
  const dados = await consultarPedidosCarteira({ from: () => query }, signal)
  assert.equal(dados.length, 501)
  assert.deepEqual(limites, [[0, 499], [500, 999]])
})
