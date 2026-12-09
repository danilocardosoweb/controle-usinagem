import { montarCarteiraCliente, rotulosSituacaoCarteira, textoCarteira } from './carteiraExpedicao.js'
import { celulaExcelDataEntrega, sequenciaEntrega } from './entregaRomaneio.js'

const dia = 86400000
const dataMs = valor => Date.parse(`${valor}T00:00:00Z`)
const arredondar = valor => Math.round(valor * 1000) / 1000
const taxa = (atendido, pedido) => pedido > 0 ? atendido / pedido : null

export function prepararRelatorioCarteira(pedidos, apontamentos, hoje) {
  return montarCarteiraCliente(pedidos, apontamentos, { exigirUnidade: true }).map(item => {
    const diferenca = item.dataEntrega ? (dataMs(item.dataEntrega) - dataMs(hoje)) / dia : null
    const prazo = diferenca === null ? 'Sem data' : item.pendente === null ? 'A confirmar'
      : !item.pendente ? 'Sem saldo' : diferenca < 0 ? 'Atrasado' : diferenca <= 7 ? 'Próximos 7 dias' : 'No prazo'
    return {
      ...item,
      prazo,
      atraso: prazo === 'Atrasado' ? -diferenca : null,
      atendimento: item.pendente === null ? null : taxa(item.solicitado - item.pendente, item.solicitado),
      excedente: item.pendente === null ? null : arredondar(Math.max(0, item.produzido - item.solicitado)),
    }
  })
}

export function resumirRelatorioCarteira(itens) {
  const resumo = { itens: itens.length, pedidos: 0, completo: 0, parcial: 0, pendente: 0, revisar: 0, atrasados: 0, proximos: 0, semData: 0, unidades: {} }
  const pedidos = new Set()
  for (const item of itens) {
    const pedido = sequenciaEntrega(item).split('/')[0].trim()
    if (pedido && pedido !== '-') pedidos.add(JSON.stringify([textoCarteira(item.cliente), pedido]))
    resumo[item.situacao]++
    if (item.prazo === 'Atrasado') resumo.atrasados++
    if (item.prazo === 'Próximos 7 dias') resumo.proximos++
    if (!item.dataEntrega) resumo.semData++
    if (item.pendente === null) continue
    const u = resumo.unidades[item.unidade] ??= { solicitado: 0, produzido: 0, pendente: 0, excedente: 0, atraso: 0 }
    for (const campo of ['solicitado', 'produzido', 'pendente', 'excedente']) u[campo] += item[campo]
    if (item.prazo === 'Atrasado') u.atraso += item.pendente
  }
  resumo.pedidos = pedidos.size
  for (const u of Object.values(resumo.unidades)) {
    Object.keys(u).forEach(campo => { u[campo] = arredondar(u[campo]) })
    u.atendimento = taxa(u.solicitado - u.pendente, u.solicitado)
  }
  return resumo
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
  const grupos = new Map()
  for (const item of itens) {
    const nome = textoCarteira(item.cliente) || 'Sem cliente'
    if (!grupos.has(nome)) grupos.set(nome, [])
    grupos.get(nome).push(item)
  }
  const resumo = (cliente, linhas) => {
    const r = resumirRelatorioCarteira(linhas)
    return [cliente, r.pedidos, r.itens, r.completo, r.parcial, r.pendente, r.atrasados, r.proximos, r.semData, r.revisar]
  }
  const unidades = (cliente, linhas) => Object.entries(resumirRelatorioCarteira(linhas).unidades).map(([unidade, u]) =>
    [cliente, unidade, u.solicitado, u.produzido, u.pendente, u.excedente, u.atraso, percentual(u.atendimento)])
  return [
    { nome: 'Resumo por cliente', linhas: [
      ['Cliente', 'Pedidos', 'Itens', 'Completos', 'Parciais', 'Sem produção', 'Atrasados', 'Próximos 7 dias', 'Sem data', 'Revisar'],
      resumo('Total do recorte', itens), ...Array.from(grupos, ([cliente, linhas]) => resumo(cliente, linhas)),
    ] },
    { nome: 'Quantidades por unidade', linhas: [
      ['Cliente', 'Unidade', 'Pedido', 'Produzido líquido', 'Saldo a produzir', 'Excedente', 'Saldo em atraso', 'Atendimento'],
      ...unidades('Total do recorte', itens), ...Array.from(grupos, ([cliente, linhas]) => unidades(cliente, linhas)).flat(),
    ] },
    { nome: 'Itens da carteira', linhas: [
      ['Cliente', 'Pedido/Seq', 'Pedido Cliente', 'Nº OP (pedido)', 'Produto', 'Data de Entrega', 'Unidade', 'Pedido', 'Produzido líquido', 'Saldo a produzir', 'Excedente', 'Atendimento', 'Situação', 'Prazo', 'Dias de atraso', 'Motivo da revisão'],
      ...itens.map(i => [i.cliente || '', sequenciaEntrega(i), String(i.pedido_cliente ?? ''), String(i.nro_op ?? ''), i.produto || '',
        celulaExcelDataEntrega(i.dataEntrega), i.unidade, i.solicitado, i.situacao === 'revisar' ? null : i.produzido,
        i.pendente, i.excedente, percentual(i.atendimento), rotulosSituacaoCarteira[i.situacao], i.prazo, i.atraso, i.motivo]),
    ] },
  ]
}
