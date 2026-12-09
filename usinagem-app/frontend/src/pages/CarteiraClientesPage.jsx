import { Link } from 'react-router-dom'
import RelatorioCarteiraClientes from '../components/RelatorioCarteiraClientes'
import { useSupabase } from '../hooks/useSupabase'

export default function CarteiraClientesPage() {
  const { items: apontamentos, loading, error, loadItems } = useSupabase('vw_apontamentos_saldos')
  const { items: ferramentas, loading: carregandoPesos, error: erroPesos } = useSupabase('ferramentas_cfg')

  return (
    <div className="space-y-4">
      <Link to="/relatorios" className="inline-block text-sm font-semibold text-blue-700 hover:underline">
        Voltar para Relatórios
      </Link>
      <RelatorioCarteiraClientes apontamentos={apontamentos} carregandoApontamentos={loading}
        erroApontamentos={error} recarregarApontamentos={loadItems} ferramentas={ferramentas}
        carregandoPesos={carregandoPesos} erroPesos={erroPesos} />
    </div>
  )
}
