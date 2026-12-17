import { montarCarteiraCliente, rotulosSituacaoCarteira, textoCarteira } from './carteiraExpedicao.js'
import { celulaExcelDataEntrega, sequenciaEntrega } from './entregaRomaneio.js'
import { criarBuscaPesoLinear, estimarPesoApontamento } from './pesoExpedicao.js'
import { criarBuscaRitmoCarteira, horasDiaCarteira } from './historicoRitmoCarteira.js'
import { rotuloDiaCarteira, rotuloTurnosCarteira } from './jornadaCarteira.js'

const dia = 86400000
const dataMs = valor => Date.parse(`${valor}T00:00:00Z`)
const arredondar = valor => Math.round(valor * 1000) / 1000
const taxa = (atendido, pedido) => pedido > 0 ? atendido / pedido : null
const dataBrasilia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' })
export const notaRitmoCarteira = `Até 30 dias com produção no histórico, sem o dia em andamento. Previsão: saldo ÷ produção por hora (mínimo de 30 min registrados). Dia equivalente: ${rotuloDiaCarteira} líquidos (${rotuloTurnosCarteira}; 1 h de almoço e 1 h de ceia).`

function acumularDias(destino, dias) {
  for (const [data, quantidade] of dias) destino.set(data, (destino.get(data) || 0) + quantidade)
}

function ultimosDias(dias) {
  return [...dias.keys()].sort().slice(-30).map(data => dias.get(data))
}

export function prepararRelatorioCarteira(pedidos, apontamentos, hoje, ferramentas = []) {
  const buscarPesoLinear = criarBuscaPesoLinear(ferramentas)
  const buscarRitmo = criarBuscaRitmoCarteira(pedidos, apontamentos, hoje)
  const carteira = montarCarteiraCliente(pedidos, apontamentos, { exigirUnidade: true, estimarUnidadesLegadas: true })
    .map(({ producaoConciliada, ...item }) => {
      const dias = new Map()
      for (const registro of producaoConciliada) {
        const instante = Date.parse(registro.inicio)
        if (!Number.isFinite(instante)) continue
        const data = dataBrasilia.format(instante)
        if (data >= hoje) continue
        dias.set(data, (dias.get(data) || 0) + registro.qtd)
      }
      return { ...item, producaoPorDia: dias }
    })
  return carteira.map(item => {
    const diferenca = item.dataEntrega ? (dataMs(item.dataEntrega) - dataMs(hoje)) / dia : null
    const prazo = diferenca === null ? 'Sem data' : item.pendente === null ? 'A confirmar'
      : !item.pendente ? 'Sem saldo' : diferenca < 0 ? 'Atrasado' : diferenca <= 7 ? 'Próximos 7 dias' : 'No prazo'
    const codigoMedida = textoCarteira(item.produto).slice(8, 12).replace(/O/g, '0')
    const comprimento = item.comprimento_acabado_mm ?? (/^\d{4}$/.test(codigoMedida) ? Number(codigoMedida) : null)
    const pesoSaldoKg = item.pendente === 0 ? 0 : estimarPesoApontamento({
      ...item, quantidade: item.pendente, comprimento_acabado_mm: comprimento,
    }, item.unidade, buscarPesoLinear)
    const ritmo = item.unidade ? buscarRitmo(item) : null
    const horasProducao = item.pendente === 0 ? 0 : ritmo && item.pendente !== null ? item.pendente / ritmo.mediaHora : null
    const diasProducao = horasProducao === null ? null : horasProducao / horasDiaCarteira
    return {
      ...item,
      prazo,
      pesoSaldoKg,
      mediaProducaoDia: ritmo ? ritmo.mediaHora * horasDiaCarteira : null,
      mediaProducaoHora: ritmo?.mediaHora ?? null,
      horasProducao,
      diasBaseRitmo: ritmo?.dias ?? null,
      produtosBaseRitmo: ritmo?.produtosBase ?? null,
      fonteRitmo: ritmo?.fonte ?? '',
      ritmoReferencia: Boolean(ritmo && (ritmo.nivel >= 3 || ritmo.dias === 1 || ritmo.unidadeEstimada)),
      diasProducao,
      atraso: prazo === 'Atrasado' ? -diferenca : null,
      atendimento: item.pendente === null ? null : taxa(item.solicitado - item.pendente, item.solicitado),
      excedente: item.pendente === null ? null : arredondar(Math.max(0, item.produzido - item.solicitado)),
    }
  })
}

export function resumirRelatorioCarteira(itens) {
  const resumo = { itens: itens.length, pedidos: 0, completo: 0, parcial: 0, pendente: 0, revisar: 0, atrasados: 0, proximos: 0, semData: 0, estimados: 0, unidades: {} }
  const pedidos = new Set()
  const diasPorUnidade = new Map()
  for (const item of itens) {
    const pedido = sequenciaEntrega(item).split('/')[0].trim()
    if (pedido && pedido !== '-') pedidos.add(JSON.stringify([textoCarteira(item.cliente), pedido]))
    resumo[item.situacao]++
    if (item.prazo === 'Atrasado') resumo.atrasados++
    if (item.prazo === 'Próximos 7 dias') resumo.proximos++
    if (!item.dataEntrega) resumo.semData++
    if (item.producaoEstimada) resumo.estimados++
    if (item.pendente === null) continue
    const u = resumo.unidades[item.unidade] ??= { solicitado: 0, produzido: 0, pendente: 0, excedente: 0, atraso: 0, itensEstimados: 0, itensComSaldo: 0, itensComPrazo: 0, horasProducao: 0, diasProducao: 0 }
    for (const campo of ['solicitado', 'produzido', 'pendente', 'excedente']) u[campo] += item[campo]
    if (item.prazo === 'Atrasado') u.atraso += item.pendente
    if (item.producaoEstimada) u.itensEstimados++
    if (!diasPorUnidade.has(item.unidade)) diasPorUnidade.set(item.unidade, new Map())
    acumularDias(diasPorUnidade.get(item.unidade), item.producaoPorDia || [])
    if (item.pendente > 0) {
      u.itensComSaldo++
      if (item.diasProducao != null) {
        u.itensComPrazo++
        u.diasProducao += item.diasProducao
        u.horasProducao += item.horasProducao
      }
    }
  }
  resumo.pedidos = pedidos.size
  for (const [unidade, u] of Object.entries(resumo.unidades)) {
    Object.keys(u).forEach(campo => { u[campo] = arredondar(u[campo]) })
    u.atendimento = taxa(u.solicitado - u.pendente, u.solicitado)
    const valores = ultimosDias(diasPorUnidade.get(unidade))
    u.mediaProducaoDia = valores.length ? valores.reduce((total, qtd) => total + qtd, 0) / valores.length : null
    u.diasBaseRitmo = valores.length
    if (u.itensComSaldo && !u.itensComPrazo) {
      u.diasProducao = null
      u.horasProducao = null
    }
  }
  return resumo
}

export function resumirSaldoProducaoCarteira(itens) {
  const totais = { pecas: 0, kg: 0, itensComPeso: 0, itensSemPeso: 0, pesoEstimado: false }
  for (const item of itens) {
    if (!Number.isFinite(item.pendente) || item.pendente <= 0) continue
    if (item.unidade === 'PC') totais.pecas += item.pendente
    const kg = item.unidade === 'KG' ? item.pendente : item.pesoSaldoKg
    if (!Number.isFinite(kg) || kg <= 0) {
      totais.itensSemPeso++
      continue
    }
    totais.kg += kg
    totais.itensComPeso++
    totais.pesoEstimado ||= item.unidade !== 'KG'
  }
  return { ...totais, kg: totais.itensComPeso ? arredondar(totais.kg) : null }
}

export async function consultarPedidosCarteira(db, signal) {
  const registros = []
  const limite = 500
  for (let inicio = 0; ; inicio += limite) {
    const { data, error } = await db.from('pedidos')
      .select('id,cliente,pedido_seq,pedido_cliente,produto,nro_op,dt_fatura,unidade,qtd_pedido')
      .order('id').range(inicio, inicio + limite - 1).abortSignal(signal)
    if (error) throw error
    registros.push(...(data || []))
    if ((data || []).length < limite) return registros
  }
}

export function planilhasRelatorioCarteira(itens) {
  const percentual = v => v == null ? '' : { t: 'n', v, z: '0.0%' }
  const peso = v => v == null ? null : { t: 'n', v, z: '#,##0.000' }
  const media = v => v == null ? null : { t: 'n', v, z: '#,##0.00' }
  const grupos = new Map()
  for (const item of itens) {
    const nome = textoCarteira(item.cliente) || 'Sem cliente'
    if (!grupos.has(nome)) grupos.set(nome, [])
    grupos.get(nome).push(item)
  }
  const resumo = (cliente, linhas) => {
    const r = resumirRelatorioCarteira(linhas)
    return [cliente, r.pedidos, r.itens, r.completo, r.parcial, r.pendente, r.atrasados, r.proximos, r.semData, r.revisar, r.estimados]
  }
  const unidades = (cliente, linhas) => Object.entries(resumirRelatorioCarteira(linhas).unidades).map(([unidade, u]) =>
    [cliente, unidade, u.solicitado, u.produzido, u.pendente, u.excedente, u.atraso, percentual(u.atendimento), u.itensEstimados,
      media(u.mediaProducaoDia), u.diasBaseRitmo, media(u.horasProducao), media(u.diasProducao), u.itensComPrazo, u.itensComSaldo])
  return [
    { nome: 'Resumo por cliente', linhas: [
      ['Cliente', 'Pedidos', 'Itens', 'Completos', 'Parciais', 'Sem produção', 'Atrasados', 'Próximos 7 dias', 'Sem data', 'Revisar', 'Itens estimados'],
      resumo('Total do recorte', itens), ...Array.from(grupos, ([cliente, linhas]) => resumo(cliente, linhas)),
    ] },
    { nome: 'Quantidades por unidade', linhas: [
      ['Cliente', 'Unidade', 'Pedido', 'Produzido líquido', 'Saldo a produzir', 'Excedente', 'Saldo em atraso', 'Atendimento', 'Itens estimados', 'Média por dia com produção', 'Dias no histórico', 'Horas estimadas (soma por item)', 'Dias equivalentes', 'Itens com previsão', 'Itens com saldo'],
      ...unidades('Total do recorte', itens), ...Array.from(grupos, ([cliente, linhas]) => unidades(cliente, linhas)).flat(),
    ] },
    { nome: 'Itens da carteira', linhas: [
      ['Cliente', 'Pedido/Seq', 'Pedido Cliente', 'Nº OP (pedido)', 'Produto', 'Data de Entrega', 'Unidade', 'Pedido', 'Produzido líquido', 'Saldo a produzir', 'Peso estimado do saldo (kg)', 'Excedente', 'Atendimento', 'Situação', 'Prazo', 'Dias de atraso', 'Motivo da revisão', 'Ritmo por hora', 'Horas estimadas', `Dias equivalentes (${rotuloDiaCarteira})`, 'Dias no histórico', 'Base da previsão', 'Referência aproximada', 'Produtos na referência', 'Origem da unidade'],
      ...itens.map(i => [i.cliente || '', sequenciaEntrega(i), String(i.pedido_cliente ?? ''), String(i.nro_op ?? ''), i.produto || '',
        celulaExcelDataEntrega(i.dataEntrega), i.unidade, i.solicitado, i.situacao === 'revisar' ? null : i.produzido,
        i.pendente, peso(i.pesoSaldoKg), i.excedente, percentual(i.atendimento), rotulosSituacaoCarteira[i.situacao], i.prazo, i.atraso, i.motivo,
        media(i.mediaProducaoHora), media(i.horasProducao), media(i.diasProducao), i.diasBaseRitmo,
        i.fonteRitmo || 'Sem base compatível', i.ritmoReferencia ? 'Sim' : '', i.produtosBaseRitmo,
        i.producaoEstimada ? `${i.unidade} estimado pela unidade do pedido` : '']),
    ] },
    { nome: 'Como ler a previsão', linhas: [
      ['Regra', 'Descrição'],
      ['Histórico', notaRitmoCarteira],
      ['Base por item', 'Prioriza o pedido e o mesmo produto. Na falta do produto exato, usa a mesma ferramenta. Referências por ferramenta, amostra de um único dia ou unidade inferida são aproximações.'],
      ['Sem histórico do item', 'Mediana das taxas por produto do cliente ou da usinagem, na mesma unidade (mínimo de 3 produtos com tempo válido). É uma referência, não uma medição do item.'],
      ['Itens concluídos', 'Exibem o ritmo de produção como referência e mantêm zero horas restantes.'],
      ['Horas e dias', 'Usa apontamentos com início e fim válidos dentro dos turnos; horários sobrepostos na mesma máquina contam uma vez. A soma não é prazo de calendário e não considera fila, pausas, feriados ou expedição.'],
    ] },
  ]
}
