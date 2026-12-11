const numeroPositivo = (valor) => {
  const numero = Number(valor)
  return Number.isFinite(numero) && numero > 0 ? numero : null
}

const arredondarKg = (peso) => Math.round(peso * 1000) / 1000
const normalizarFerramenta = (valor) => String(valor || '').trim().toUpperCase().replace(/[\s-]+/g, '')

const quantidadePtBr = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 })
const pesoPtBr = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })

export function formatarQuantidadeApontamento(valor, unidade) {
  const formatador = unidade === 'KG' ? pesoPtBr : quantidadePtBr
  const quantidade = formatador.format(valor)
  if (unidade === 'KG') return `${quantidade} kg`
  return unidade === 'PC' ? `${quantidade} PC` : quantidade
}

export function calcularKgDePecas(pecas, comprimentoMm, pesoLinear) {
  const quantidade = Number(pecas)
  const comprimento = numeroPositivo(comprimentoMm)
  const peso = numeroPositivo(pesoLinear)
  if (!Number.isSafeInteger(quantidade) || quantidade <= 0 || comprimento === null || peso === null) return null
  return numeroPositivo(arredondarKg(quantidade * (comprimento / 1000) * peso))
}

export function estimarPecasEquivalentes(kg, comprimentoMm, pesoLinear) {
  const peso = numeroPositivo(kg)
  const comprimento = numeroPositivo(comprimentoMm)
  const linear = numeroPositivo(pesoLinear)
  if (peso === null || comprimento === null || linear === null) return null
  const kgPorPeca = comprimento / 1000 * linear
  if (kgPorPeca < 0.001) return null
  const pecas = Math.round(peso / kgPorPeca)
  // Só sugere uma contagem quando ela reproduz o peso informado em gramas.
  return calcularKgDePecas(pecas, comprimento, linear) === peso ? pecas : null
}

export function detectarPossivelQuantidadeEmPecas(kgInformados, saldoKg, comprimentoMm, pesoLinear) {
  const saldo = numeroPositivo(saldoKg)
  const kgComoPecas = calcularKgDePecas(kgInformados, comprimentoMm, pesoLinear)
  if (saldo === null || kgComoPecas === null) return null
  const desvioInformado = Math.abs(Number(kgInformados) - saldo) / saldo
  const desvioConvertido = Math.abs(kgComoPecas - saldo) / saldo
  if (desvioConvertido > 0.2 || desvioInformado - desvioConvertido < 0.25) return null
  return { kgComoPecas, saldoKg: saldo }
}

export function dadosPesoApontamento(item) {
  const produto = String(item.produto || item.codigoPerfil || '').trim().toUpperCase()
  const partes = produto.match(/^(EXP)-?(\d{3})|^([A-Z]+)-?(\d{4})/)
  const ferramenta = item.ferramenta || (partes
    ? `${partes[1] || partes[3]}-${partes[2] || partes[4]}`
    : produto)
  const comprimento = item.comprimento_acabado_mm ?? item.comprimentoAcabadoMm ?? item.comprimento_acabado
  const comprimentoMm = numeroPositivo(String(comprimento ?? '').trim().replace(/\s*mm$/i, '').replace(',', '.'))
  return { ferramenta, comprimentoMm }
}

export function criarBuscaPesoLinear(configuracoes) {
  const perfis = new Map()
  for (const cfg of configuracoes || []) {
    const ferramenta = normalizarFerramenta(cfg.ferramenta)
    const peso = numeroPositivo(cfg.peso_linear)
    if (!ferramenta || peso === null) continue
    if (!perfis.has(ferramenta)) perfis.set(ferramenta, { pesos: new Set(), comprimentos: new Map() })
    const perfil = perfis.get(ferramenta)
    perfil.pesos.add(peso)
    const comprimento = numeroPositivo(cfg.comprimento_mm)
    if (comprimento === null) continue
    if (!perfil.comprimentos.has(comprimento)) perfil.comprimentos.set(comprimento, new Set())
    perfil.comprimentos.get(comprimento).add(peso)
  }

  return (ferramenta, comprimentoMm) => {
    const perfil = perfis.get(normalizarFerramenta(ferramenta))
    const pesos = perfil?.comprimentos.get(comprimentoMm) ?? perfil?.pesos
    return pesos?.size === 1 ? [...pesos][0] : null
  }
}

export function estimarPesoApontamento(item, unidade, buscarPesoLinear) {
  const quantidade = numeroPositivo(item.quantidade)
  if (quantidade === null) return null
  if (unidade === 'KG') return arredondarKg(quantidade)
  if (unidade !== 'PC') return null
  const { ferramenta, comprimentoMm } = dadosPesoApontamento(item)
  if (comprimentoMm === null) return null
  const pesoLinear = buscarPesoLinear(ferramenta, comprimentoMm)
  return pesoLinear === null ? null : arredondarKg(quantidade * comprimentoMm * pesoLinear / 1000)
}

export function resumirPesos(pesos) {
  let kg = 0
  let calculados = 0
  let semEstimativa = 0
  for (const peso of pesos) {
    if (peso === null || !Number.isFinite(peso)) {
      semEstimativa++
    } else {
      kg += peso
      calculados++
    }
  }
  return { kg: calculados ? arredondarKg(kg) : null, semEstimativa }
}

export function resumirPesoRomaneio(romaneio, itens, obterUnidade) {
  const itensPositivos = itens.filter(item => numeroPositivo(item.quantidade) !== null)
  const resumo = resumirPesos(itensPositivos.map(item => obterUnidade(item) === 'KG'
    ? numeroPositivo(item.quantidade)
    : numeroPositivo(item.peso_estimado_kg)))
  const salvo = numeroPositivo(romaneio.peso_total_estimado_kg)
  if (salvo === null) return resumo
  // Os totais gravados podem existir sem detalhamento de peso em romaneios antigos.
  return { kg: salvo, semEstimativa: resumo.kg === null ? 0 : resumo.semEstimativa }
}
