import { dadosPesoApontamento, estimarPecasEquivalentes } from './pesoExpedicao.js'

const formatador = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 })

export function estimarPecasDoRack(item, unidade, buscarPesoLinear) {
  if (unidade !== 'KG') return null
  const { ferramenta, comprimentoMm } = dadosPesoApontamento(item)
  return estimarPecasEquivalentes(item.quantidade, comprimentoMm, buscarPesoLinear(ferramenta, comprimentoMm))
}

export function somarQuantidadeExpedicao(totais, unidade, valor) {
  const qtd = Number(valor)
  if (!Number.isFinite(qtd) || qtd <= 0) return totais
  totais[unidade] = (Math.round((totais[unidade] || 0) * 1000) + Math.round(qtd * 1000)) / 1000
  return totais
}

export function somarRacksExpedicao(racks) {
  const totais = {}
  for (const rack of racks) {
    for (const [unidade, qtd] of Object.entries(rack.totaisPorUnidade || {})) somarQuantidadeExpedicao(totais, unidade, qtd)
  }
  return totais
}

export function formatarQuantidadesExpedicao(totais) {
  return Object.entries(totais).sort(([a], [b]) => a === b ? 0 : a === 'PC' ? -1 : b === 'PC' ? 1 : a.localeCompare(b))
    .map(([u, qtd]) => `${formatador.format(qtd)} ${u}`).join(' · ') || '0'
}
