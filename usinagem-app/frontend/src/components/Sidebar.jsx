import { useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { FaCog, FaChartBar, FaClipboardList, FaTools, FaFileAlt, FaTachometerAlt, FaBars, FaTimes, FaClock, FaTasks, FaBoxOpen, FaWarehouse, FaQuestionCircle, FaTruck, FaCubes, FaClipboardCheck, FaIndustry, FaChevronDown, FaExternalLinkAlt } from 'react-icons/fa'
import { useAuth } from '../contexts/AuthContext'
import { FaSearch } from 'react-icons/fa'
import logoTecno from '../assets/LogoTecno.png'
import logoTecnoSemFundo from '../assets/LogoTecnoRedeSocial-SemFundo.png'

const secoes = [
  { id: 'producao', nome: 'Produção', icon: FaIndustry, rotas: ['/checklist-inicio-turno', '/apontamentos-usinagem', '/apontamentos-embalagem', '/apontamentos-paradas'] },
  { id: 'planejamento', nome: 'Planejamento', icon: FaTasks, rotas: ['/pedidos', '/previsao-trabalho', '/pcp'] },
  { id: 'relatorios', nome: 'Relatórios', icon: FaChartBar, rotas: ['/dashboard', '/relatorios', '/relatorios/carteira-clientes'] },
  { id: 'expedicao', nome: 'Expedição', icon: FaTruck, rotas: ['/estoque', '/expedicao', '/expedicao/localizar-palete', '/montagem-palete'] },
  { id: 'administracao', nome: 'Administração', icon: FaCog, rotas: ['/admin-maquinas', '/configuracoes'] },
]

const Sidebar = ({ isOpen, onToggle, onClose, isMobile }) => {
  const [menuRecolhido, setMenuRecolhido] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [secoesPorRota, setSecoesPorRota] = useState({ rota: '', abertas: {} })
  const { pathname } = useLocation()
  const { user } = useAuth()

  const allMenuItems = [
    { path: '/checklist-inicio-turno', name: 'Checklist de Início de Turno', icon: <FaClipboardCheck />, roles: ['admin', 'supervisor', 'operador'], destacado: true },
    { path: '/dashboard', name: 'Dashboard', icon: <FaTachometerAlt />, roles: ['admin', 'supervisor', 'operador'] },
    { path: '/pedidos', name: 'Pedidos e Produtos', icon: <FaFileAlt />, roles: ['admin', 'supervisor', 'operador'] },
    { path: '/apontamentos-usinagem', name: 'Apontamentos de Usinagem', icon: <FaClipboardList />, roles: ['admin', 'supervisor', 'operador'] },
    { path: '/apontamentos-embalagem', name: 'Apontamentos de Embalagem', icon: <FaBoxOpen />, roles: ['admin', 'supervisor', 'operador'] },
    { path: '/apontamentos-paradas', name: 'Apontamentos de Paradas', icon: <FaTools />, roles: ['admin', 'supervisor', 'operador'] },
    { path: '/relatorios', name: 'Gerar relatórios', icon: <FaChartBar />, roles: ['admin', 'supervisor', 'operador'], end: true },
    { path: '/relatorios/carteira-clientes', name: 'Carteira de Clientes', icon: <FaClipboardList />, roles: ['admin', 'supervisor', 'operador'] },
    { path: '/estoque', name: 'Estoque', icon: <FaWarehouse />, roles: ['admin', 'supervisor', 'operador'] },
    { path: '/expedicao', name: 'Racks e romaneios', icon: <FaTruck />, roles: ['admin', 'supervisor', 'operador'], end: true },
    { path: '/expedicao/localizar-palete', name: 'Localizar palete', icon: <FaSearch />, roles: ['admin', 'supervisor', 'operador'] },
    { path: '/montagem-palete', name: 'Montagem do Palete', icon: <FaCubes />, roles: ['admin', 'supervisor', 'operador'], external: true },
    { path: '/previsao-trabalho', name: 'Previsão de Trabalho', icon: <FaClock />, roles: ['admin', 'supervisor', 'operador'] },
    { path: '/pcp', name: 'PCP', icon: <FaTasks />, roles: ['admin', 'supervisor'] },
    { path: '/admin-maquinas', name: 'Admin Máquinas', icon: <FaIndustry />, roles: ['admin', 'gerente'] },
    { path: '/configuracoes', name: 'Configurações', icon: <FaCog />, roles: ['admin'] },
    { path: '/manual', name: 'Manual do Usuário', icon: <FaQuestionCircle />, roles: ['admin', 'supervisor', 'operador'] },
  ]

  // Filtrar itens do menu baseado no role do usuário
  const menuItems = allMenuItems.filter(item => {
    if (!user || !user.role) return false
    return item.roles.includes(user.role)
  })
  const compacto = menuRecolhido && !isMobile
  const secoesVisiveis = secoes.map(secao => ({
    ...secao,
    itens: secao.rotas.map(rota => menuItems.find(item => item.path === rota)).filter(Boolean),
  })).filter(secao => secao.itens.length > 0)
  const manual = menuItems.find(item => item.path === '/manual')
  const abertas = secoesPorRota.rota === pathname ? secoesPorRota.abertas : {}

  const alternarSecao = (id, aberta) => {
    if (compacto) setMenuRecolhido(false)
    setSecoesPorRota({ rota: pathname, abertas: { ...abertas, [id]: compacto || !aberta } })
  }

  const toggleMenu = () => {
    if (isMobile) {
      onToggle()
    } else {
      setMenuRecolhido(!menuRecolhido)
    }
  }

  const handleLinkClick = () => {
    if (isMobile) {
      onClose()
    }
  }

  const renderLink = (item, submenu = false) => {
    const base = `flex min-h-10 items-center gap-2 rounded-lg px-2 py-2 text-sm transition-colors
      focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300 ${compacto ? 'justify-center' : ''}`
    const conteudo = (
      <>
        <span className="shrink-0" aria-hidden="true">{item.icon}</span>
        {!compacto && <span className="min-w-0 flex-1 leading-snug">{item.name}</span>}
        {!compacto && item.external && <FaExternalLinkAlt className="shrink-0 text-[10px]" aria-hidden="true" />}
      </>
    )
    const title = item.external ? `${item.name} (abre em nova guia)` : item.name
    if (item.external) {
      return (
        <a key={item.path} href={item.path} target="_blank" rel="noopener noreferrer" onClick={handleLinkClick}
          title={title} aria-label={title} className={`${base} text-blue-100 hover:bg-white/10`}>
          {conteudo}
        </a>
      )
    }
    return (
      <NavLink key={item.path} to={item.path} end={item.end} onClick={handleLinkClick} title={title} aria-label={title}
        className={({ isActive }) => `${base} ${!submenu ? 'font-semibold' : 'font-medium'}
          ${isActive ? 'bg-[#0d67b6] text-white' : item.destacado ? 'text-emerald-200 hover:bg-emerald-500/15' : 'text-blue-100 hover:bg-white/10'}`}>
        {conteudo}
      </NavLink>
    )
  }

  return (
    <div 
      className={`bg-[#0c1d2f] text-[#dceaf2] flex shrink-0 flex-col font-heading
        ${isMobile ? (
          `fixed inset-y-0 left-0 z-30 w-64 transform transition-transform duration-300 ease-in-out shadow-lg ${
            isOpen ? 'translate-x-0' : 'invisible -translate-x-full'
          }`
        ) : (
          `relative ${menuRecolhido ? 'w-16' : 'w-64'} h-screen transition-all duration-300 ease-in-out`
        )}`}
    >
      {/* Botão de Toggle - Centralizado */}
      <div className="flex items-center justify-center p-3 border-b border-white/10">
        <button
          type="button"
          onClick={toggleMenu} 
          className="p-2 rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 transition-colors"
          aria-label={isMobile ? 'Fechar menu' : (menuRecolhido ? 'Expandir menu' : 'Recolher menu')}
        >
          {isMobile ? <FaTimes aria-hidden="true" /> : <FaBars aria-hidden="true" />}
        </button>
      </div>
      
      {/* Logo e Nome da Empresa */}
      <div className="flex flex-col items-center px-2 py-4 border-b border-white/10">
        {(!menuRecolhido || isMobile) ? (
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="bg-white rounded-lg p-3 mb-2 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-300"
              aria-label="Visualizar logo"
            >
              <img 
                src={logoTecno} 
                alt="Tecnoperfil" 
                className="h-12 w-auto"
              />
            </button>
            <div className="text-center">
              <h2 className="text-lg font-bold text-white">Tecnoperfil</h2>
              <p className="text-xs text-blue-200">Controle de Usinagem</p>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-blue-300 rounded mt-2"
            aria-label="Visualizar logo"
          >
            <img 
              src={logoTecnoSemFundo} 
              alt="Tecnoperfil" 
              className="h-10 w-10 object-contain"
            />
          </button>
        )}
      </div>
      
      <nav aria-label="Menu principal" className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        <div className="space-y-1">
          {secoesVisiveis.map(({ id, nome, icon: Icon, itens }) => {
            const ativa = itens.some(item => pathname === item.path || pathname.startsWith(item.path + '/'))
            const aberta = !compacto && (abertas[id] ?? ativa)
            return (
              <div key={id}>
                <button type="button" aria-expanded={aberta} aria-controls={`menu-secao-${id}`}
                  aria-label={nome} title={nome} onClick={() => alternarSecao(id, aberta)}
                  className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-semibold
                    focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300
                    ${compacto ? 'justify-center' : ''} ${ativa ? 'bg-[#123756] text-sky-100' : 'text-blue-100 hover:bg-white/10'}`}>
                  <Icon className="shrink-0" aria-hidden="true" />
                  {!compacto && <>
                    <span className="flex-1">{nome}</span>
                    <FaChevronDown className={`text-[10px] transition-transform ${aberta ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </>}
                </button>
                <div id={`menu-secao-${id}`} hidden={!aberta} className="ml-4 mt-1 space-y-0.5 border-l border-white/15 pl-2">
                  {aberta && itens.map(item => renderLink(item, true))}
                </div>
              </div>
            )
          })}
          {manual && <div className="mt-2 border-t border-white/10 pt-2">{renderLink(manual)}</div>}
        </div>
      </nav>

      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/60" onClick={() => setPreviewOpen(false)} />
          {/* Conteúdo */}
          <div className="relative z-10 max-w-[90vw] max-h-[90vh] p-4">
            <img
              src={logoTecnoSemFundo}
              alt="Logo Tecnoperfil"
              className="max-w-[80vw] max-h-[80vh] object-contain rounded-lg shadow-2xl"
            />
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="absolute -top-2 -right-2 bg-white text-blue-800 rounded-full w-8 h-8 shadow hover:bg-gray-100"
              aria-label="Fechar"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default Sidebar
