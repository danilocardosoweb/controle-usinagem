const acabamentosPorSufixo = new Map([
  ['NCNV', 'natural'],
  ['CZFV', 'pintado'],
  ['PTFV', 'pintado'],
])

export function classificarAcabamentoEstoque(produto) {
  const codigo = String(produto ?? '').trim().toUpperCase()
  const sufixo = codigo.match(/\d([A-Z]{4})$/)?.[1]
  return acabamentosPorSufixo.get(sufixo) ?? 'nao_identificado'
}

export function correspondeAcabamentoEstoque(produto, filtro) {
  return filtro === 'todos' || classificarAcabamentoEstoque(produto) === filtro
}
