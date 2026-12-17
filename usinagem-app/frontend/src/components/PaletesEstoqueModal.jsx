import { useEffect, useState } from 'react'
import { supabase } from '../config/supabase'

const vazio = { id: null, revisao: null, palete: '', quantidade: '' }
const numero = valor => Number(valor).toLocaleString('pt-BR')

export default function PaletesEstoqueModal({ produto, saldo, deposito, user, onClose }) {
  const [itens, setItens] = useState([])
  const [form, setForm] = useState(vazio)
  const [motivo, setMotivo] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [versao, setVersao] = useState(0)
  const podeEditar = Boolean(user?.id && /^(admin|administrador|administrator|superadmin)$/i.test(user.nivel_acesso || user.role || ''))
  const identificado = itens.reduce((total, item) => total + Number(item.quantidade), 0)
  const saldoLivre = saldo - identificado

  useEffect(() => {
    let ativo = true
    async function carregar() {
      const { data, error } = await supabase.from('estoque_acabados_paletes')
        .select('id,palete,quantidade,revisao').eq('produto', produto).order('palete')
      if (!ativo) return
      if (error) {
        setErro(error.code === 'PGRST205' || error.code === '42P01'
          ? 'O cadastro de paletes ainda não foi habilitado no banco.'
          : 'Não foi possível carregar os paletes deste produto.')
      } else {
        setItens(data || [])
      }
      setCarregando(false)
    }
    carregar()
    return () => { ativo = false }
  }, [produto, versao])

  function editar(item = vazio) {
    setForm(item)
    setMotivo('')
    setSenha('')
    setErro('')
    setAviso('')
  }

  async function salvar(evento) {
    evento.preventDefault()
    if (salvando || carregando || !podeEditar) return
    const palete = form.palete.trim().toUpperCase().replace(/[ -]+/g, '')
    const quantidade = Number(form.quantidade)
    if (!/^[A-Z0-9]{1,32}$/.test(palete) || !Number.isSafeInteger(quantidade) || quantidade <= 0 || quantidade > 2147483647 || motivo.trim().length < 5) {
      setErro('Informe um número de palete, uma quantidade inteira positiva e o motivo.')
      return
    }
    setSalvando(true)
    setErro('')
    setAviso('')
    try {
      const { error } = await supabase.rpc('salvar_palete_estoque_acabados', {
        p_produto: produto, p_palete: palete, p_quantidade: quantidade, p_motivo: motivo,
        p_usuario: user.id, p_senha: senha, p_id: form.id, p_revisao: form.revisao,
      })
      if (error) throw error
      editar()
      setCarregando(true)
      setVersao(v => v + 1)
      setAviso('Palete salvo sem alterar o saldo do produto.')
    } catch (error) {
      setErro(error.code === '23505' ? 'Este número de palete já está cadastrado no estoque.' : (error.message || 'Não foi possível salvar o palete.'))
    } finally {
      setSenha('')
      setSalvando(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="paletes-estoque-titulo" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white shadow-xl">
        <header className="flex items-start justify-between gap-4 border-b p-4">
          <div>
            <h2 id="paletes-estoque-titulo" className="text-lg font-semibold">Paletes do estoque</h2>
            <p className="text-sm text-gray-600">{produto} · {deposito}</p>
          </div>
          <button type="button" disabled={salvando} onClick={onClose} className="text-sm text-gray-700">Fechar</button>
        </header>
        <div className="space-y-4 p-4">
          <p className="rounded-md bg-slate-100 px-3 py-2 text-sm">
            Saldo: <strong>{numero(saldo)} PC</strong> · Identificado: <strong>{numero(identificado)} PC</strong>
            {saldoLivre > 0 && <> · Sem palete: <strong>{numero(saldoLivre)} PC</strong></>}
          </p>
          {saldoLivre < 0 && <p className="text-sm text-amber-800">As quantidades dos paletes excedem o saldo atual. Confira após baixas de estoque.</p>}
          {carregando ? <p role="status">Carregando paletes…</p> : itens.length ? (
            <ul className="divide-y rounded-md border">
              {itens.map(item => <li key={item.id} className="flex items-center justify-between gap-3 p-2 text-sm">
                <strong>{item.palete}</strong>
                <span className="ml-auto">{numero(item.quantidade)} PC</span>
                {podeEditar && <button type="button" disabled={salvando} className="rounded bg-blue-50 px-2 py-1 text-blue-800" onClick={() => editar(item)}>Editar</button>}
              </li>)}
            </ul>
          ) : !erro && <p className="text-sm text-gray-600">Nenhuma etiqueta cadastrada para este produto.</p>}
          {erro && <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p>}
          {aviso && <p role="status" className="text-sm text-emerald-800">{aviso}</p>}
          {podeEditar && !carregando && <form className="space-y-3 border-t pt-3" onSubmit={salvar}>
            <h3 className="font-semibold">{form.id ? 'Editar palete' : 'Adicionar palete'}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">Número do palete
                <input required maxLength={40} value={form.palete} onChange={e => setForm(f => ({ ...f, palete: e.target.value }))} placeholder="Ex.: USI-3050" className="input-field mt-1 w-full" />
              </label>
              <label className="text-sm">Quantidade (PC)
                <input required type="number" min="1" step="1" value={form.quantidade} onChange={e => setForm(f => ({ ...f, quantidade: e.target.value }))} className="input-field mt-1 w-full" />
              </label>
            </div>
            <label className="block text-sm">Motivo
              <input required minLength={5} maxLength={500} value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ex.: Etiqueta conferida no inventário" className="input-field mt-1 w-full" />
            </label>
            <label className="block text-sm">Senha de administrador
              <input required type="password" autoComplete="current-password" value={senha} onChange={e => setSenha(e.target.value)} className="input-field mt-1 w-full" />
            </label>
            <div className="flex justify-end gap-3">
              {form.id && <button type="button" disabled={salvando} onClick={() => editar()} className="btn-secondary">Novo palete</button>}
              <button type="submit" disabled={salvando} className="btn-primary">{salvando ? 'Salvando…' : 'Salvar palete'}</button>
            </div>
          </form>}
          <p className="text-xs text-gray-500">A identificação não altera o saldo, o depósito ou os romaneios.</p>
        </div>
      </section>
    </div>
  )
}
