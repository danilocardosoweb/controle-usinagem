import { unidadeCarteira } from './carteiraExpedicao.js'

export const PEDIDO_ESTOQUE_CORTE = 'ESTOQUE/01'

export function eEstoqueCorte(item) {
  return String(item?.ordem_trabalho || item?.ordemTrabalho || item?.pedido_seq || '').trim().toUpperCase() === PEDIDO_ESTOQUE_CORTE
}

const produtoChave = valor => String(valor ?? '').trim().toUpperCase()

export function comprimentoEstoqueCorte(produto) {
  const codigo = produtoChave(produto)
  return /^[A-Z0-9-]+$/.test(codigo) ? Number(codigo.match(/(\d{3,4})[A-Z]{2,4}$/)?.[1]) || 0 : 0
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
