import { celulaExcelDataEntrega, normalizarDataEntrega, sequenciaEntrega } from './entregaRomaneio.js'

export const rotulosSituacaoCarteira = {
  completo: 'Produção completa',
  parcial: 'Produção parcial',
  pendente: 'Sem produção apontada',
  revisar: 'Revisar dados',
}

export function linhasExcelCarteira(cliente, itens) {
  return [
    ['Cliente', 'Pedido/Seq', 'Pedido cliente', 'Produto', 'Entrega', 'Pedido', 'Produzido no app',
      'Pendente no app', 'Unidade', 'Situação', 'Motivo da revisão'],
    ...itens.map(item => [
      cliente, sequenciaEntrega(item), String(item.pedido_cliente ?? ''), String(item.produto ?? ''),
      celulaExcelDataEntrega(item.dataEntrega), item.solicitado, item.produzido, item.pendente,
      item.unidade, rotulosSituacaoCarteira[item.situacao] || '', item.motivo || '',
    ]),
  ]
}

export const textoCarteira = valor => String(valor ?? '').trim().toUpperCase()

export function filtrarCarteira(itens, { busca = '', de = '', ate = '' } = {}) {
  if (de && ate && de > ate) return []
  const termo = textoCarteira(busca)
  return itens.filter(item =>
    ((!de && !ate) || (item.dataEntrega && (!de || item.dataEntrega >= de) && (!ate || item.dataEntrega <= ate))) &&
    (!termo || [item.pedido_seq, item.pedido_cliente, item.produto].some(valor => textoCarteira(valor).includes(termo))))
}
export const chaveApontamentoCarteira = item => JSON.stringify([textoCarteira(item.cliente), textoCarteira(sequenciaEntrega(item)), textoCarteira(item.produto)])
const numero = valor => valor != null && String(valor).trim() !== '' && Number.isFinite(Number(valor)) ? Number(valor) : null
const mil = valor => Math.round(valor * 1000)
export const unidadeCarteira = valor => {
  const texto = textoCarteira(valor)
  if (['KG', 'KGS', 'QUILO', 'QUILOS'].includes(texto)) return 'KG'
  if (['PC', 'PCS', 'PÇ', 'PÇS', 'PECA', 'PECAS', 'PEÇA', 'PEÇAS'].includes(texto)) return 'PC'
  return ''
}

export function apontamentoUsinagemCarteira(a, estrito = true) {
  if ([a.exp_unidade, a.tipo].some(valor => textoCarteira(valor) === 'EMBALAGEM')) return false
  return !estrito || !(a.etapa_embalagem || a.exp_stage || a.exp_fluxo_id || textoCarteira(a.exp_unidade) === 'ALUNICA')
}

export function montarCarteiraCliente(pedidos, apontamentos, { exigirUnidade = false, estimarUnidadesLegadas = false } = {}) {
  const producoes = new Map()
  const repeticoes = new Map()
  for (const pedido of pedidos) {
    const id = chaveApontamentoCarteira(pedido)
    repeticoes.set(id, (repeticoes.get(id) || 0) + 1)
  }
  for (const apontamento of apontamentos) {
    if (!apontamentoUsinagemCarteira(apontamento, exigirUnidade)) continue
    if (!sequenciaEntrega(apontamento) || !textoCarteira(apontamento.produto)) continue
    const qtd = numero(apontamento.quantidade_liquida ?? apontamento.quantidade)
    if (qtd === null || qtd <= 0) continue
    const id = chaveApontamentoCarteira(apontamento)
    if (!producoes.has(id)) producoes.set(id, [])
    producoes.get(id).push({ qtd, unidade: apontamento.unidade, inicio: apontamento.inicio })
  }

  return pedidos.map(pedido => {
    const id = chaveApontamentoCarteira(pedido)
    const registros = producoes.get(id) || []
    const unidadePedido = unidadeCarteira(pedido.unidade)
    const solicitado = numero(pedido.qtd_pedido)
    const repetido = repeticoes.get(id) > 1
    const temMedidas = unidadePedido && solicitado > 0 && (unidadePedido !== 'PC' || Number.isInteger(solicitado)) &&
      sequenciaEntrega(pedido) && textoCarteira(pedido.produto) && !repetido && (!exigirUnidade || textoCarteira(pedido.cliente))
    const estimavel = item => estimarUnidadesLegadas && !textoCarteira(item.unidade) &&
      (unidadePedido === 'KG' || (unidadePedido === 'PC' && Number.isInteger(item.qtd)))
    const compativeis = temMedidas ? registros.filter(item =>
      ((!exigirUnidade && !textoCarteira(item.unidade)) || unidadeCarteira(item.unidade) === unidadePedido || estimavel(item)) &&
      (unidadePedido !== 'PC' || Number.isInteger(item.qtd))
    ) : []
    const produzidos = compativeis.reduce((total, item) => total + mil(item.qtd), 0)
    const divergente = temMedidas && compativeis.length !== registros.length
    const pendente = temMedidas && !divergente ? Math.max(0, mil(solicitado) - produzidos) / 1000 : null
    const situacao = pendente === null ? 'revisar' : pendente === 0 ? 'completo' : produzidos > 0 ? 'parcial' : 'pendente'
    return {
      ...pedido, unidade: unidadePedido, solicitado,
      dataEntrega: normalizarDataEntrega(pedido.dt_fatura),
      produzido: temMedidas ? produzidos / 1000 : null, pendente, situacao,
      ...(exigirUnidade && { producaoConciliada: pendente === null ? [] : compativeis }),
      producaoEstimada: pendente !== null && compativeis.some(estimavel),
      motivo: repetido ? 'Mesmo pedido e produto repetidos no cadastro' : divergente ? 'Apontamento com quantidade ou unidade ausente/incompatível' : !temMedidas ? 'Confira o pedido, o produto e a quantidade/unidade cadastrada' : '',
    }
  }).sort((a, b) => (a.dataEntrega || '9999-99-99').localeCompare(b.dataEntrega || '9999-99-99')
    || sequenciaEntrega(a).localeCompare(sequenciaEntrega(b), 'pt-BR', { numeric: true }))
}
