import test from 'node:test'
import assert from 'node:assert/strict'
import { criarBuscaPesoLinear, estimarPesoApontamento, resumirPesoRomaneio, resumirPesos } from '../src/utils/pesoExpedicao.js'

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
