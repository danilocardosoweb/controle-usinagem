import { useEffect, useState } from 'react'
import { supabase } from '../config/supabase'
import { useAuth } from '../contexts/AuthContext'
import { eEstoqueCorte, pedidoCompativelEstoque } from '../utils/estoqueCorte'
import { formatarDataEntrega } from '../utils/entregaRomaneio'

async function carregarPedidos(produto, sinal) {
  const pedidos = []
  for (let inicio = 0; ; inicio += 250) {
    const { data, error } = await supabase.from('pedidos')
      .select('id,pedido_seq,pedido_cliente,cliente,produto,unidade,qtd_pedido,dt_fatura,status')
      .ilike('produto', produto).order('dt_fatura').order('id').range(inicio, inicio + 249).abortSignal(sinal)
    if (error) throw error
    pedidos.push(...(data || []))
    if (!data || data.length < 250) return pedidos
  }
}

export default function AlocarEstoqueCorte({ resultado, onAlocado }) {
  const { user } = useAuth()
  const [pedidos, setPedidos] = useState(null)
  const [pedido, setPedido] = useState('')
  const [motivo, setMotivo] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  const palete = resultado.disponiveis.length === 1 ? resultado.disponiveis[0] : null
  const inteiro = palete && eEstoqueCorte(palete) && palete.rack_finalizado &&
    Number(palete.saldo_quantidade) === Number(palete.quantidade) &&
    ['quantidade_transferida_entrada', 'quantidade_transferida_saida', 'quantidade_sucateada_rack']
      .every(campo => Number(palete[campo] || 0) === 0)
  const produto = inteiro ? String(palete.produto ?? '').trim().toUpperCase() : ''
  const produtoValido = /^[A-Z0-9-]+$/.test(produto)

  useEffect(() => {
    if (!produtoValido) return
    const controle = new AbortController()
    carregarPedidos(produto, controle.signal).then(dados => {
      if (!controle.signal.aborted) setPedidos(dados)
    }).catch(() => {
      if (!controle.signal.aborted) {
        setPedidos([])
        setErro('Não foi possível consultar a carteira. Localize o palete novamente.')
      }
    })
    return () => controle.abort()
  }, [produto, produtoValido])

  const compativeis = (pedidos || []).filter(destino => pedidoCompativelEstoque(palete, destino))
  const escolhido = compativeis.find(destino => destino.id === pedido)
  const pronto = escolhido && motivo.trim().length >= 5 && senha && user?.id

  async function alocar(event) {
    event.preventDefault()
    if (!pronto || salvando) return
    setSalvando(true)
    setErro('')
    try {
      const { error } = await supabase.rpc('alocar_palete_estoque_corte', {
        p_rack: resultado.codigo, p_apontamento: palete.id, p_pedido: escolhido.id,
        p_usuario: user.id, p_senha: senha, p_motivo: motivo.trim(),
      })
      if (error) throw error
    } catch (falha) {
      setSenha('')
      setSalvando(false)
      setErro(falha.code === 'PGRST202'
        ? 'A alocação ainda não foi habilitada neste banco.'
        : ['42501', '22023', '23514'].includes(falha.code) ? falha.message
          : 'Não foi possível concluir a alocação. Consulte o palete novamente antes de tentar.')
      return
    }
    onAlocado(escolhido.pedido_seq)
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="font-semibold text-slate-900">Alocar palete a um pedido</h2>
      <p className="mt-1 text-sm text-slate-600">O palete inteiro será vinculado ao pedido escolhido. A quantidade e os dados do corte serão preservados.</p>
      {!produtoValido ? (
        <p className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900">Para alocar, o palete precisa estar fechado, com um único apontamento válido e sem transferências ou sucateamento.</p>
      ) : pedidos === null ? (
        <p role="status" className="mt-3 text-sm text-slate-600">Buscando pedidos na carteira...</p>
      ) : compativeis.length === 0 ? (
        !erro && <p className="mt-3 text-sm text-slate-600">Nenhum pedido aberto com o mesmo produto, comprimento e unidade comporta este palete.</p>
      ) : (
        <form onSubmit={alocar} className="mt-4 space-y-3">
          <label className="block text-sm font-medium text-slate-700">
            Pedido compatível
            <select required value={pedido} onChange={e => setPedido(e.target.value)} disabled={salvando} className="input-field mt-1 w-full">
              <option value="">Selecione o pedido</option>
              {compativeis.map(item => <option key={item.id} value={item.id}>
                {item.pedido_seq} · {item.cliente}{item.dt_fatura ? ` · Entrega: ${formatarDataEntrega(item.dt_fatura)}` : ''}
              </option>)}
            </select>
          </label>
          <p className="text-xs text-slate-600">O saldo disponível será conferido antes de salvar.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">Motivo da alocação
              <input required minLength={5} maxLength={500} value={motivo} onChange={e => setMotivo(e.target.value)}
                disabled={salvando} className="input-field mt-1 w-full" />
            </label>
            <label className="block text-sm font-medium text-slate-700">Confirme sua senha
              <input required type="password" autoComplete="current-password" value={senha} onChange={e => setSenha(e.target.value)}
                disabled={salvando} className="input-field mt-1 w-full" />
            </label>
          </div>
          <button type="submit" disabled={!pronto || salvando} className="btn-primary disabled:opacity-50">
            {salvando ? 'Alocando...' : 'Confirmar alocação'}
          </button>
        </form>
      )}
      {erro && <p role="alert" className="mt-3 text-sm text-red-700">{erro}</p>}
    </section>
  )
}
