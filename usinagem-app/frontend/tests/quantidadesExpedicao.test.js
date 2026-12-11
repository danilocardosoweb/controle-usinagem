import test from 'node:test'
import assert from 'node:assert/strict'
import { criarBuscaPesoLinear } from '../src/utils/pesoExpedicao.js'
import { estimarPecasDoRack, formatarQuantidadesExpedicao, somarRacksExpedicao } from '../src/utils/quantidadesExpedicao.js'

const buscarPesoLinear = criarBuscaPesoLinear([{ ferramenta: 'TP-0192', peso_linear: 1.372 }])
const prodec = { produto: 'TP0192152250NCNT', quantidade: 419.832, comprimento_acabado_mm: 2250 }

test('PRODEC mantem o peso como KG e exibe 136 apenas como equivalencia', () => {
  assert.equal(formatarQuantidadesExpedicao({ KG: prodec.quantidade }), '419,832 KG')
  assert.equal(estimarPecasDoRack(prodec, 'KG', buscarPesoLinear), 136)
  assert.equal(estimarPecasDoRack(prodec, 'PC', buscarPesoLinear), null)
  assert.equal(estimarPecasDoRack({ ...prodec, quantidade: 419.8 }, 'KG', buscarPesoLinear), null)
  assert.equal(estimarPecasDoRack(prodec, 'KG', criarBuscaPesoLinear([])), null)
})

test('soma quantidades de racks sem misturar PC e KG', () => {
  const totais = somarRacksExpedicao([
    { totaisPorUnidade: { KG: 419.832 } },
    { totaisPorUnidade: { PC: 25, KG: 0.168 } },
  ])
  assert.deepEqual(totais, { KG: 420, PC: 25 })
  assert.equal(formatarQuantidadesExpedicao(totais), '25 PC · 420 KG')
})
