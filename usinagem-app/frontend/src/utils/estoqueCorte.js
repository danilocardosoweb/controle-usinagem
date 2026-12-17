import { apontamentoUsinagemCarteira, unidadeCarteira } from './carteiraExpedicao.js'

export const PEDIDO_ESTOQUE_CORTE = 'ESTOQUE/01'

export function eEstoqueCorte(item) {
  return String(item?.ordem_trabalho || item?.ordemTrabalho || item?.pedido_seq || '').trim().toUpperCase() === PEDIDO_ESTOQUE_CORTE
}

const produtoChave = valor => String(valor ?? '').trim().toUpperCase()

export function comprimentoEstoqueCorte(produto) {
  const codigo = produtoChave(produto)
  return /^[A-Z0-9-]+$/.test(codigo) ? Number(codigo.match(/(\d{3,4})[A-Z]{2,4}$/)?.[1]) || 0 : 0
}

export function historicoProdutosEstoque(apontamentos, operador) {
  const operadorAtual = produtoChave(operador)
  const recentes = new Map()
  let ultimoDoOperador = null

  for (const item of apontamentos ?? []) {
    const codigo = produtoChave(item.produto || item.codigoPerfil)
    const ordem = produtoChave(item.ordem_trabalho || item.ordemTrabalho || item.pedido_seq)
    const quantidade = Number(item.quantidade)
    const refugo = Number(item.qtd_refugo || 0)
    const data = Date.parse(item.fim || item.inicio)
    if (!apontamentoUsinagemCarteira(item) || eEstoqueCorte(item) || ordem === 'TESTE/01' ||
      !comprimentoEstoqueCorte(codigo) || !Number.isFinite(quantidade - refugo) ||
      quantidade <= refugo || !Number.isFinite(data)) continue

    const produto = { codigo, data }
    if (!recentes.has(codigo) || data > recentes.get(codigo).data) recentes.set(codigo, produto)
    if (operadorAtual && produtoChave(item.operador) === operadorAtual &&
      (!ultimoDoOperador || data > ultimoDoOperador.data)) ultimoDoOperador = produto
  }

  return {
    ultimoProduto: ultimoDoOperador?.codigo || '',
    produtos: [...recentes.values()].sort((a, b) => b.data - a.data).map(item => item.codigo),
  }
}

export function sugerirProdutosEstoque(produtos, busca) {
  const normalizar = valor => produtoChave(valor).replace(/[^A-Z0-9]/g, '')
  const termo = normalizar(busca)
  return produtos.filter(codigo => normalizar(codigo).includes(termo)).slice(0, 12)
}

export function pedidoCompativelEstoque(palete, pedido) {
  const unidade = unidadeCarteira(palete?.unidade)
  const quantidade = Number(palete?.saldo_quantidade)
  return Boolean(pedido?.pedido_seq && pedido?.cliente && unidade && comprimentoEstoqueCorte(pedido.produto) > 0 &&
    produtoChave(palete?.produto) === produtoChave(pedido.produto) &&
    Number(palete?.comprimento_acabado_mm) === comprimentoEstoqueCorte(pedido.produto) &&
    unidade === unidadeCarteira(pedido.unidade) &&
    Number.isFinite(quantidade) && quantidade > 0 && (unidade !== 'PC' || Number.isInteger(quantidade)) &&
    Number(pedido.qtd_pedido) >= quantidade &&
    !/cancel|finaliz|conclu|encerr|expedid|fechad/.test(String(pedido.status ?? '').toLowerCase()))
}
