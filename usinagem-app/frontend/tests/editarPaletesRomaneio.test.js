import test from 'node:test'
import assert from 'node:assert/strict'
import { agruparPaletesEdicao, paletesDisponiveisEdicao, podeEditarPaletes } from '../src/utils/editarPaletesRomaneio.js'

test('agrupa todos os itens do palete e ignora acoes de saldo zerado', () => {
  const itens = [
    { rack_saldo: 'usi-101', quantidade: 40, produto: 'A', pedido_seq: '100/10' },
    { rack_ou_pallet: 'USI 101', quantidade: 20, produto: 'B', ordem_trabalho: '100/20' },
    { rack_ou_pallet: 'USI-102', quantidade: 0 },
    { rack_saldo: 'MP-3', quantidade: 20 },
  ]
  const [p, segundo] = agruparPaletesEdicao(itens)
  assert.equal(segundo, undefined)
  assert.equal(p.rack, 'USI-101')
  assert.equal(p.itens.length, 2)
  assert.deepEqual([...p.pedidos], ['100/10', '100/20'])
})

test('oferece apenas paletes inteiros disponiveis do cliente e permite re-incluir um liberado', () => {
  const itens = [
    { rack_saldo: 'USI-101', quantidade: 40, cliente: 'Cliente A' },
    { rack_saldo: 'USI-102', quantidade: 20, cliente: 'Cliente A' },
    { rack_saldo: 'USI-102', quantidade: 5, cliente: 'Cliente B' },
    { rack_saldo: 'USI-103', quantidade: 10, cliente: 'Cliente A', romaneio_numero: 'ROM-2' },
    { rack_saldo: 'USI-104', quantidade: 10, cliente: 'Cliente A' },
  ]
  assert.deepEqual(paletesDisponiveisEdicao(itens, 'CLIENTE A', new Map([['USI104', new Set(['ROM-3'])]])).map(p => p.rack), ['USI-101'])
  assert.deepEqual(paletesDisponiveisEdicao(itens, 'CLIENTE A', new Map()).map(p => p.rack), ['USI-101', 'USI-104'])
})

test('restringe edicao a romaneio de racks pendente e perfil autorizado', () => {
  const rom = { tipo: 'racks', status: 'pendente' }
  assert.equal(podeEditarPaletes(rom, 'supervisor'), true)
  assert.equal(podeEditarPaletes(rom, 'operador'), false)
  assert.equal(podeEditarPaletes({ ...rom, status: 'conferido' }, 'admin'), false)
  assert.equal(podeEditarPaletes({ ...rom, status: 'expedido' }, 'admin'), false)
  assert.equal(podeEditarPaletes({ ...rom, tipo: 'kit' }, 'admin'), false)
})
