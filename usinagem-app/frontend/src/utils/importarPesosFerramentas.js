const chaveMatriz = valor => String(valor ?? '').toUpperCase().replace(/[\s-]+/g, '')
const chaveColuna = valor => String(valor ?? '').toLowerCase().replace(/[^a-z]/g, '')

function lerPeso(valor) {
  const texto = String(valor ?? '').trim()
  if (typeof valor !== 'number' && !/^\d+(?:[.,]\d+)?$/.test(texto)) return null
  const peso = Number(texto.replace(',', '.'))
  const arredondado = Math.round(peso * 1000) / 1000
  return Number.isFinite(arredondado) && arredondado > 0 && arredondado < 1e11 ? arredondado : null
}

export function lerListaPesos(linhas) {
  const indice = linhas.findIndex(linha => {
    const titulos = linha.map(chaveColuna)
    return titulos.includes('matriz') && titulos.includes('psreal')
  })
  if (indice < 0) throw new Error('Não encontrei as colunas Matriz e Ps.Real.')
  const colunas = linhas[indice].map(chaveColuna)
  const colMatriz = colunas.indexOf('matriz')
  const colPeso = colunas.indexOf('psreal')
  const matrizes = new Map()
  let linhasInvalidas = 0

  for (const linha of linhas.slice(indice + 1)) {
    const matriz = String(linha[colMatriz] ?? '').trim().toUpperCase().replace(/\s*-\s*/g, '-')
    if (!matriz || /^TOTAL\b/.test(matriz)) continue
    if (!/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(matriz) || !/\d/.test(matriz)) {
      linhasInvalidas++
      continue
    }
    const chave = chaveMatriz(matriz)
    if (!matrizes.has(chave)) matrizes.set(chave, { chave, matriz, pesos: [], semPeso: 0 })
    const grupo = matrizes.get(chave)
    const peso = lerPeso(linha[colPeso])
    if (peso === null) grupo.semPeso++
    else if (!grupo.pesos.includes(peso)) grupo.pesos.push(peso)
  }
  return { matrizes: [...matrizes.values()], linhasInvalidas }
}

export function planejarImportacaoPesos(lista, configuracoes, substituir = false) {
  const existentes = new Map()
  for (const cfg of configuracoes) {
    const chave = chaveMatriz(cfg.ferramenta)
    if (!existentes.has(chave)) existentes.set(chave, [])
    existentes.get(chave).push(cfg)
  }

  return lista.matrizes.map(matriz => {
    const cadastros = existentes.get(matriz.chave) || []
    const atuais = [...new Set(cadastros.map(cfg => lerPeso(cfg.peso_linear)).filter(peso => peso !== null))]
    const [peso] = matriz.pesos
    let status
    let atualizar = []
    if (!matriz.pesos.length) status = 'semPeso'
    else if (matriz.pesos.length > 1) status = 'conflitoPlanilha'
    else if (atuais.length > 1) status = 'conflitoCadastro'
    else if (!cadastros.length) status = 'novo'
    else if (atuais.length && atuais[0] !== peso && !substituir) status = 'preservado'
    else {
      atualizar = cadastros.filter(cfg => lerPeso(cfg.peso_linear) !== peso)
        .map(cfg => ({ id: cfg.id, anterior: cfg.peso_linear ?? null }))
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
      status = atualizar.length ? 'atualizar' : 'igual'
    }
    return { ...matriz, peso, atuais, atualizar, status }
  })
}

export async function idPesoImportado(chave) {
  const bytes = new TextEncoder().encode(`usinagem:ferramentas_cfg:ps.real:v1:${chave}`)
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes))
  hash[6] = (hash[6] & 0x0f) | 0x80
  hash[8] = (hash[8] & 0x3f) | 0x80
  const hex = [...hash.slice(0, 16)].map(byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`
}
