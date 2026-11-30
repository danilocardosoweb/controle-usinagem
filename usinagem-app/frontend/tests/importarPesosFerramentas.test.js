import test from 'node:test'
import assert from 'node:assert/strict'
import { idPesoImportado, lerListaPesos, planejarImportacaoPesos } from '../src/utils/importarPesosFerramentas.js'

const lista = lerListaPesos([
  ['Relatório de ferramentas'],
  ['Matriz', 'Seq', 'Ps.Linear', 'Ps.Real'],
  ['TP-8325', 1, 2.7, '2,650'],
  ['tp8325', 2, 3.0, 2.65],
  ['TR-0039', 5, 0.25, 0.205],
  ['TP-8204', 1, 0.988, 0.97],
  ['TR-1000', 1, 0.22, 0.22],
  ['TR-1000', 2, 0.22, 0.23],
  ['TR-2000', 1, 0.22, 0],
  ['Total Ferramentas: 8'],
])

test('usa Ps.Real, agrupa duplicados e não importa divergências ou peso zero', () => {
  const porMatriz = Object.fromEntries(planejarImportacaoPesos(lista, []).map(item => [item.chave, item]))
  assert.equal(porMatriz.TP8325.peso, 2.65)
  assert.equal(porMatriz.TP8325.status, 'novo')
  assert.equal(porMatriz.TR1000.status, 'conflitoPlanilha')
  assert.equal(porMatriz.TR2000.status, 'semPeso')
  assert.throws(() => lerListaPesos([['Matriz', 'Ps.Linear']]), /Ps\.Real/)
})

test('preenche faltantes e só substitui peso existente após autorização', () => {
  const cadastros = [
    { id: '1', ferramenta: 'TR-0039', comprimento_mm: 1805, peso_linear: null },
    { id: '2', ferramenta: 'TP-8204', comprimento_mm: 203, peso_linear: 0.988 },
  ]
  const plano = substituir => Object.fromEntries(
    planejarImportacaoPesos(lista, cadastros, substituir).map(item => [item.chave, item]))
  assert.deepEqual(plano(false).TR0039.atualizar, [{ id: '1', anterior: null }])
  assert.equal(plano(false).TP8204.status, 'preservado')
  assert.deepEqual(plano(true).TP8204.atualizar, [{ id: '2', anterior: 0.988 }])
  cadastros.push({ id: '3', ferramenta: 'TP8204', comprimento_mm: 300, peso_linear: 0.94 })
  assert.equal(plano(true).TP8204.status, 'conflitoCadastro')
})

test('novas matrizes têm identificador estável para evitar duplicação entre importações', async () => {
  assert.equal(await idPesoImportado('TP8325'), await idPesoImportado('TP8325'))
  assert.notEqual(await idPesoImportado('TP8325'), await idPesoImportado('TR0039'))
})
