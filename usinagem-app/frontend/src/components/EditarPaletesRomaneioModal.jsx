import { useEffect, useMemo, useRef, useState } from 'react'
import { FaSearch, FaTimes } from 'react-icons/fa'
import { supabase } from '../config/supabase'
import { agruparPaletesEdicao, carregarItensEdicao, carregarSaldosEdicao, chavePaleteEdicao, paletesDisponiveisEdicao } from '../utils/editarPaletesRomaneio'

function Lista({ titulo, ajuda, lista, marcados, alternar, busca, setBusca }) {
  const termo = chavePaleteEdicao(busca)
  const visiveis = lista.filter(p => !termo || [p.codigo, ...p.produtos, ...p.pedidos].some(v => chavePaleteEdicao(v).includes(termo)))
  return (
    <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
      <h3 className="font-semibold text-slate-900">{titulo} <span className="text-sm font-normal text-slate-600">({marcados.size} selecionados)</span></h3>
      <p className="mt-1 text-xs text-slate-600">{ajuda}</p>
      <label className="mt-3 flex items-center gap-2 rounded-md border px-2 text-slate-500">
        <FaSearch aria-hidden="true" className="shrink-0" />
        <input aria-label={`Buscar em ${titulo}`} value={busca} onChange={e => setBusca(e.target.value)}
          className="w-full min-w-0 bg-transparent py-2 text-sm text-slate-900" placeholder="Buscar rack, produto ou pedido" />
      </label>
      <ul className="mt-2 max-h-60 divide-y overflow-auto">
        {visiveis.map(p => <li key={p.codigo}>
          <label className="flex cursor-pointer items-start gap-2 px-1 py-2 text-sm hover:bg-slate-50">
            <input type="checkbox" className="mt-1" checked={marcados.has(p.codigo)} onChange={() => alternar(p.codigo)} />
            <span className="min-w-0"><strong>{p.rack}</strong> <span className="text-xs text-slate-500">· {p.itens.length} item(ns)</span>
              <small className="block break-words text-slate-600">{[...p.pedidos, ...p.produtos].join(' · ')}</small>
            </span>
          </label>
        </li>)}
        {!visiveis.length && <li className="py-3 text-sm text-slate-600">Nenhum palete encontrado.</li>}
      </ul>
    </section>
  )
}

export default function EditarPaletesRomaneioModal({ romaneio, user, reservas, onClose, onSalvo }) {
  const dialog = useRef(null)
  const [itens, setItens] = useState(null)
  const [saldos, setSaldos] = useState(null)
  const [erroSaldos, setErroSaldos] = useState(false)
  const [retirar, setRetirar] = useState(new Set())
  const [incluir, setIncluir] = useState(new Set())
  const [buscaRetirar, setBuscaRetirar] = useState('')
  const [buscaIncluir, setBuscaIncluir] = useState('')
  const [motivo, setMotivo] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  useEffect(() => {
    const d = dialog.current
    d.showModal()
    return () => d.close()
  }, [])
  useEffect(() => {
    const controle = new AbortController()
    carregarItensEdicao(supabase, romaneio.id, controle.signal).then(rows => {
      if (!controle.signal.aborted) setItens(rows)
    }).catch(() => {
      if (!controle.signal.aborted) setErro('Não foi possível carregar os itens. Feche e abra a edição novamente.')
    })
    carregarSaldosEdicao(supabase, controle.signal).then(rows => {
      if (!controle.signal.aborted) setSaldos(rows)
    }).catch(() => {
      if (!controle.signal.aborted) setErroSaldos(true)
    })
    return () => controle.abort()
  }, [romaneio.id])
  const atuais = useMemo(() => agruparPaletesEdicao(itens), [itens])
  const disponiveis = useMemo(() => paletesDisponiveisEdicao(saldos, romaneio.cliente, reservas), [saldos, romaneio.cliente, reservas])
  const atuaisIds = new Set(atuais.map(p => p.codigo))
  const candidatos = disponiveis.filter(p => !atuaisIds.has(p.codigo))
  const novos = candidatos.filter(p => incluir.has(p.codigo))
  const resultado = atuais.length - retirar.size + novos.length
  const temConferencia = itens?.some(i => (i.status_item || 'pendente') !== 'pendente')
  const alternar = set => id => set(atual => {
    const copia = new Set(atual)
    if (copia.has(id)) copia.delete(id)
    else copia.add(id)
    return copia
  })

  async function salvar(e) {
    e.preventDefault()
    if (salvando || !itens || temConferencia || resultado < 1 || (!retirar.size && !novos.length) || motivo.trim().length < 5 || !senha) return
    setErro('')
    setSalvando(true)
    try {
      const { error } = await supabase.rpc('editar_paletes_romaneio', {
        p_romaneio: romaneio.id, p_itens_esperados: itens.map(i => i.id),
        p_retirar: [...retirar], p_incluir: novos.map(p => p.codigo),
        p_usuario: user.id, p_senha: senha, p_motivo: motivo.trim(),
      })
      if (error) throw error
    } catch (error) {
      setErro(error.code === 'PGRST202' ? 'A edição ainda não está habilitada no banco de dados.' : error.message || 'Não foi possível salvar a alteração.')
      setSalvando(false)
      setSenha('')
      return
    }
    setSenha('')
    onSalvo()
  }

  return (
    <dialog ref={dialog} aria-labelledby="titulo-editar-paletes" onCancel={e => { e.preventDefault(); if (!salvando) onClose() }}
      className="m-auto max-h-[92vh] w-[min(96vw,62rem)] max-w-none overflow-auto rounded-xl p-0 shadow-xl backdrop:bg-slate-950/60">
      <form onSubmit={salvar} className="space-y-4 p-4 sm:p-6">
        <header className="flex items-start justify-between gap-3">
          <div><h2 id="titulo-editar-paletes" className="text-xl font-bold">Editar paletes</h2>
            <p className="text-sm text-slate-600">{romaneio.numero_romaneio} · {romaneio.cliente}</p>
          </div>
          <button type="button" autoFocus disabled={salvando} onClick={onClose} aria-label="Fechar edição" className="rounded p-2 hover:bg-slate-100"><FaTimes /></button>
        </header>
        {erro && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
        {temConferencia && <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">Há itens conferidos. Desfaça a conferência antes de editar.</p>}
        {!itens && !erro && <p role="status" className="text-sm text-slate-600">Carregando os paletes do romaneio...</p>}
        {itens && <fieldset disabled={salvando || temConferencia} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <Lista titulo="Retirar do romaneio" ajuda="Paletes com saldo voltam a ficar disponíveis." lista={atuais} marcados={retirar}
              alternar={alternar(setRetirar)} busca={buscaRetirar} setBusca={setBuscaRetirar} />
            {saldos ? <Lista titulo="Incluir no romaneio" ajuda="Somente paletes disponíveis do mesmo cliente." lista={candidatos} marcados={incluir}
              alternar={alternar(setIncluir)} busca={buscaIncluir} setBusca={setBuscaIncluir} />
              : <p role="status" className="rounded-lg border p-3 text-sm text-slate-700">
                {erroSaldos ? 'Lista de inclusão indisponível. Ainda é possível retirar paletes.' : 'Consultando os saldos disponíveis para inclusão...'}
              </p>}
          </div>
          <p className="rounded-md bg-blue-50 p-3 text-sm text-blue-900">
            Após salvar: {resultado} palete(s) · {retirar.size} a retirar · {novos.length} a incluir.
            {resultado < 1 && ' Para esvaziar o romaneio, use Cancelar no Histórico.'}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Motivo
              <input required minLength={5} maxLength={500} value={motivo} onChange={e => setMotivo(e.target.value)}
                placeholder="Ex.: ajuste de espaço da carga" className="mt-1 block w-full rounded-md border px-3 py-2" />
            </label>
            <label className="text-sm font-medium">Confirme com sua senha
              <input required type="password" autoComplete="current-password" value={senha} onChange={e => setSenha(e.target.value)}
                className="mt-1 block w-full rounded-md border px-3 py-2" />
            </label>
          </div>
        </fieldset>}
        <footer className="flex flex-wrap justify-end gap-2 border-t pt-3">
          <button type="button" disabled={salvando} onClick={onClose} className="rounded-md border px-4 py-2 text-sm">Fechar</button>
          <button type="submit" disabled={!itens || temConferencia || salvando || resultado < 1 || (!retirar.size && !novos.length) || motivo.trim().length < 5 || !senha}
            className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{salvando ? 'Salvando…' : 'Salvar alteração'}</button>
        </footer>
      </form>
    </dialog>
  )
}
