import { apontamentoUsinagemCarteira, chaveApontamentoCarteira, textoCarteira, unidadeCarteira } from './carteiraExpedicao.js'
import { janelaHistoricaCarteira, minutosDiaCarteira } from './jornadaCarteira.js'

const minuto = 60000
const dia = 1440 * minuto
export const horasDiaCarteira = minutosDiaCarteira / 60
const dataBrasilia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' })
const ferramenta = produto => textoCarteira(produto).match(/^(?:EXP\d{3}|[A-Z]{2}\d{4})/)?.[0] || ''
const chave = (...partes) => JSON.stringify(partes)

export function intervaloOperacionalCarteira(inicio, fim) {
  const de = Date.parse(inicio)
  const ate = Date.parse(fim)
  if (!Number.isFinite(de) || !Number.isFinite(ate) || ate <= de) return null
  const civil = dataBrasilia.format(de)
  let base = Date.parse(`${civil}T00:00:00-03:00`)
  if (de < base + janelaHistoricaCarteira(civil).inicio * minuto) base -= dia
  const data = dataBrasilia.format(base)
  const turno = janelaHistoricaCarteira(data)
  // Descartar intervalos que incluem tempo fora dos turnos: nao sabemos quanto foi produzido nesse trecho.
  if (de < base + turno.inicio * minuto || ate > base + turno.fim * minuto) return null
  return { de, ate, data }
}

function contarHoras(registros) {
  const porMaquina = new Map()
  for (const r of registros) {
    if (!porMaquina.has(r.maquina)) porMaquina.set(r.maquina, [])
    porMaquina.get(r.maquina).push(r)
  }
  let ms = 0
  for (const intervalos of porMaquina.values()) {
    let fim = -Infinity
    for (const r of intervalos.sort((a, b) => a.de - b.de)) {
      ms += Math.max(0, r.ate - Math.max(r.de, fim))
      fim = Math.max(fim, r.ate)
    }
  }
  return ms / (60 * minuto)
}

function avaliar(dias) {
  if (!dias?.size) return null
  const datas = [...dias.keys()].sort().slice(-30)
  const registros = datas.flatMap(d => dias.get(d))
  const horas = contarHoras(registros)
  return horas >= 0.5 ? {
    mediaHora: registros.reduce((n, r) => n + r.quantidade, 0) / horas,
    dias: datas.length,
    horas,
    unidadeEstimada: registros.some(r => r.inferida),
  } : null
}

export function criarBuscaRitmoCarteira(pedidos, apontamentos, hoje) {
  const unidadesPedido = new Map()
  const unidadesProdutoCliente = new Map()
  const bases = new Map()
  const produtosPorGrupo = new Map()
  const chaveClienteProduto = i => chave(textoCarteira(i.cliente), textoCarteira(i.produto))
  function registrarUnidade(mapa, id, unidade) {
    if (!unidade) return
    if (!mapa.has(id)) mapa.set(id, new Set())
    mapa.get(id).add(unidade)
  }
  for (const p of pedidos) {
    registrarUnidade(unidadesPedido, chaveApontamentoCarteira(p), unidadeCarteira(p.unidade))
    registrarUnidade(unidadesProdutoCliente, chaveClienteProduto(p), unidadeCarteira(p.unidade))
  }
  const historico = apontamentos.filter(ap => apontamentoUsinagemCarteira(ap) && textoCarteira(ap.produto))
  for (const a of historico) {
    registrarUnidade(unidadesPedido, chaveApontamentoCarteira(a), unidadeCarteira(a.unidade))
    registrarUnidade(unidadesProdutoCliente, chaveClienteProduto(a), unidadeCarteira(a.unidade))
  }
  const unica = conjunto => conjunto?.size === 1 ? [...conjunto][0] : ''
  const chaves = (i, u) => {
    const cliente = textoCarteira(i.cliente)
    const produto = textoCarteira(i.produto)
    const matriz = ferramenta(produto)
    return [
      [chave('pedido', chaveApontamentoCarteira(i), u), 'Histórico do pedido'],
      [chave('cliente', cliente, produto, u), 'Mesmo produto e cliente'],
      [chave('produto', produto, u), 'Mesmo produto de outros pedidos'],
      ...(matriz ? [
        [chave('matriz-cliente', cliente, matriz, u), 'Mesma ferramenta do cliente (referência)'],
        [chave('matriz', matriz, u), 'Mesma ferramenta (referência)'],
      ] : []),
    ]
  }
  function registrarProduto(grupo, idProduto) {
    if (!produtosPorGrupo.has(grupo)) produtosPorGrupo.set(grupo, new Set())
    produtosPorGrupo.get(grupo).add(idProduto)
  }
  for (const a of historico) {
    const faixa = intervaloOperacionalCarteira(a.inicio, a.fim)
    if (!faixa || faixa.data >= hoje) continue
    const quantidade = Number(a.quantidade_liquida ?? a.quantidade)
    const informada = unidadeCarteira(a.unidade)
    const u = textoCarteira(a.unidade) ? informada
      : unica(unidadesPedido.get(chaveApontamentoCarteira(a))) || unica(unidadesProdutoCliente.get(chaveClienteProduto(a)))
    if (!u || !Number.isFinite(quantidade) || quantidade <= 0 || (u === 'PC' && !Number.isInteger(quantidade))) continue
    const amostra = { ...faixa, quantidade, inferida: !informada, maquina: textoCarteira(a.maquina ?? a.maquina_id) }
    const agrupamentos = chaves(a, u)
    registrarProduto(chave('referencia-cliente', textoCarteira(a.cliente), u), agrupamentos[1][0])
    registrarProduto(chave('referencia-usinagem', u), agrupamentos[2][0])
    for (const [id] of agrupamentos) {
      if (!bases.has(id)) bases.set(id, new Map())
      const dias = bases.get(id)
      if (!dias.has(faixa.data)) dias.set(faixa.data, [])
      dias.get(faixa.data).push(amostra)
    }
  }
  const calculados = new Map()
  const avaliarBase = id => {
    if (!calculados.has(id)) calculados.set(id, avaliar(bases.get(id)))
    return calculados.get(id)
  }
  const referencias = new Map()
  function referencia(grupo, fonte) {
    if (!referencias.has(grupo)) {
      const taxas = [...(produtosPorGrupo.get(grupo) || [])].map(avaliarBase).filter(Boolean)
        .map(r => r.mediaHora).sort((a, b) => a - b)
      const meio = Math.floor(taxas.length / 2)
      // Cada produto tem o mesmo peso, independentemente da quantidade de apontamentos.
      referencias.set(grupo, taxas.length < 3 ? null : {
        mediaHora: (taxas[meio] + taxas[Math.floor((taxas.length - 1) / 2)]) / 2,
        produtosBase: taxas.length, fonte, nivel: 5,
      })
    }
    return referencias.get(grupo)
  }
  return item => {
    const opcoes = chaves(item, item.unidade).map(([id, fonte], nivel) => {
      const ritmo = avaliarBase(id)
      return ritmo && { ...ritmo, fonte, nivel }
    }).filter(Boolean)
    const exatas = opcoes.filter(r => r.nivel < 3)
    return exatas.find(r => r.dias >= 2) || exatas[0] || opcoes.find(r => r.dias >= 2) || opcoes[0]
      || referencia(chave('referencia-cliente', textoCarteira(item.cliente), item.unidade), 'Mediana histórica do cliente')
      || referencia(chave('referencia-usinagem', item.unidade), 'Mediana histórica da usinagem')
  }
}
