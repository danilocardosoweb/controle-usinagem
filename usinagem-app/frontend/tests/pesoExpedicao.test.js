import test from 'node:test'
import assert from 'node:assert/strict'
import { calcularKgDePecas, criarBuscaPesoLinear, detectarPossivelQuantidadeEmPecas, estimarPesoApontamento, formatarQuantidadeApontamento, resumirPesoRomaneio, resumirPesos } from '../src/utils/pesoExpedicao.js'

test('formata saldo em pt-BR sem ruido de arredondamento e preserva gramas', () => {
  assert.equal(formatarQuantidadeApontamento(390.6 - 136, 'KG'), '254,60 kg')
  assert.equal(formatarQuantidadeApontamento(419.832, 'KG'), '419,832 kg')
  assert.equal(formatarQuantidadeApontamento(1500, 'PC'), '1.500 PC')
  assert.equal(formatarQuantidadeApontamento(136, ''), '136')
})

test('alerta quando a contagem em pecas explica melhor o saldo em kg', () => {
  assert.deepEqual(detectarPossivelQuantidadeEmPecas(136, 390.6, 2250, 1.372), {
    kgComoPecas: 419.832, saldoKg: 390.6,
  })
  assert.equal(detectarPossivelQuantidadeEmPecas(136, 390.6, 2250, null), null)
  assert.equal(detectarPossivelQuantidadeEmPecas(136, 0, 2250, 1.372), null)
  assert.equal(detectarPossivelQuantidadeEmPecas(390.6, 390.6, 2250, 1.372), null)
  assert.equal(detectarPossivelQuantidadeEmPecas(60, 390.6, 2250, 1.372), null)
  assert.equal(detectarPossivelQuantidadeEmPecas(370, 390.6, 1000, 1.04), null)
})

test('calculadora converte contagem inteira em peso com precisao de gramas', () => {
  assert.equal(calcularKgDePecas('136', 2250, 1.372), 419.832)
  assert.equal(calcularKgDePecas('1', 100, 1.372), 0.137)
  assert.equal(calcularKgDePecas('1', 1, 0.1), null)
  for (const pecas of ['', '0', '-1', '1.5', 'Infinity']) {
    assert.equal(calcularKgDePecas(pecas, 2250, 1.372), null)
  }
  assert.equal(calcularKgDePecas(136, 0, 1.372), null)
  assert.equal(calcularKgDePecas(136, 2250, null), null)
})

const buscarPesoLinear = criarBuscaPesoLinear([
  { ferramenta: 'TR-0073', comprimento_mm: 355, peso_linear: 0.94 },
  { ferramenta: 'TR0073', comprimento_mm: 797, peso_linear: 0.95 },
  { ferramenta: 'EXP-908', comprimento_mm: 980, peso_linear: 1.2 },
])

test('calcula peso de pecas pelo comprimento acabado e peso linear', () => {
  const item = { produto: 'TR0073160797NCNV', quantidade: 850, comprimento_acabado_mm: 797 }
  assert.equal(estimarPesoApontamento(item, 'PC', buscarPesoLinear), 643.578)
  assert.equal(estimarPesoApontamento({
    produto: 'EXP908156000NCNV', quantidade: 10, comprimento_acabado: '1000 mm',
  }, 'PC', buscarPesoLinear), 12)
})

test('usa quantidade em KG sem converter e deixa peso desconhecido sem estimativa', () => {
  assert.equal(estimarPesoApontamento({ quantidade: '1002.82' }, 'KG', buscarPesoLinear), 1002.82)
  assert.equal(estimarPesoApontamento({
    produto: 'TR0073160600NCNV', quantidade: 100, comprimento_acabado_mm: 600,
  }, 'PC', buscarPesoLinear), null)
  assert.equal(estimarPesoApontamento({ quantidade: 100 }, 'PC', buscarPesoLinear), null)
  assert.deepEqual(resumirPesos([1002.82, null]), { kg: 1002.82, semEstimativa: 1 })
  assert.deepEqual(resumirPesos([null]), { kg: null, semEstimativa: 1 })
})

test('historico preserva total gravado ou soma pesos dos itens positivos', () => {
  const itens = [
    { quantidade: 100, unidade: 'PC', peso_estimado_kg: 20 },
    { quantidade: '17.5', unidade: 'KG' },
    { quantidade: 2, unidade: 'PC' },
    { quantidade: 0, unidade: 'PC', peso_estimado_kg: 500 },
  ]
  const unidade = item => item.unidade
  assert.deepEqual(resumirPesoRomaneio({}, itens, unidade), { kg: 37.5, semEstimativa: 1 })
  assert.deepEqual(resumirPesoRomaneio({ peso_total_estimado_kg: '35' }, itens, unidade), { kg: 35, semEstimativa: 1 })
  assert.deepEqual(resumirPesoRomaneio({ peso_total_estimado_kg: '35' }, [], unidade), { kg: 35, semEstimativa: 0 })
})
