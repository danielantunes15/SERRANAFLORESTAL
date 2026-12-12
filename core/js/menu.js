// ==================== core/js/menu.js ====================

// ==================== DEFINIÇÃO CENTRAL DE MENUS ====================
window.MAPA_MENUS = [
    { id: 'escala', label: 'Escala Semanal', setor: 'Logística', icon: 'fas fa-calendar-alt' },
    { id: 'troca_turno', label: 'Troca de Turno', setor: 'Logística', icon: 'fas fa-exchange-alt' },
    { id: 'controle_perdas', label: 'Controle de Perdas', setor: 'Logística', icon: 'fas fa-exclamation-circle' },
    { id: 'alocacao', label: 'Alocação Geral', setor: 'Logística', icon: 'fas fa-users-cog' },
    { id: 'alocacao_frota', label: 'Alocação de Frota', setor: 'Logística', icon: 'fas fa-truck' },
    { id: 'caminhoes', label: 'Conjuntos & Caminhões', setor: 'Logística', icon: 'fas fa-truck' },
    { id: 'documentos_frota', label: 'Documentos da Frota', setor: 'Logística', icon: 'fas fa-file-pdf' },
    { id: 'abastecimento_gruas', label: 'Abastecimento Gruas', setor: 'Logística', icon: 'fas fa-gas-pump' },
    { id: 'comboio_abastecimento', label: 'Abastecimento Comboio', setor: 'Logística', icon: 'fas fa-gas-pump' },
    
    // --- MÓDULO: GESTÃO DE FROTAS ---
    { id: 'frota_cadastros', label: 'Cadastros e Documentos', setor: 'Gestão de Frotas', icon: 'fas fa-folder-open' },
    { id: 'frota_licencas', label: 'Licenças', setor: 'Gestão de Frotas', icon: 'fas fa-id-card' },
    { id: 'frota_combinacoes_aet', label: 'Combinações AET', setor: 'Gestão de Frotas', icon: 'fas fa-link' },
    { id: 'frota_engate_desengate', label: 'Engate e Desengates', setor: 'Gestão de Frotas', icon: 'fas fa-exchange-alt' },
    { id: 'frota_controle_multas', label: 'Controle de Multas', setor: 'Gestão de Frotas', icon: 'fas fa-file-invoice-dollar' },
    
    { id: 'os', label: 'Gestão de O.S.', setor: 'Manutenção', icon: 'fas fa-clipboard-list' },
    { id: 'historico_os', label: 'Histórico de O.S.', setor: 'Manutenção', icon: 'fas fa-history' },
    { id: 'controle_manutencao', label: 'Controle de Manutenção', setor: 'Manutenção', icon: 'fas fa-cogs' },
    { id: 'painel_tv', label: 'Painel TV (Tempo Real)', setor: 'Manutenção', icon: 'fas fa-tv' },
    { id: 'servicos', label: 'Serviços (Mecânicos)', setor: 'Manutenção', icon: 'fas fa-toolbox' },
    { id: 'borracharia', label: 'Borracharia', setor: 'Manutenção', icon: 'fas fa-life-ring' },
    { id: 'relatorios_manutencao', label: 'Painel de Relatórios', setor: 'Manutenção', icon: 'fas fa-chart-line' },
    
    // --- MÓDULO: SSMA ---
    { id: 'ssma_painel', label: 'Painel SSMA', setor: 'SSMA', icon: 'fas fa-tachometer-alt' },
    { id: 'ssma_saude_treinamentos', label: 'Saúde e Treinamentos (ASO/NRs)', setor: 'SSMA', icon: 'fas fa-notes-medical' },
    { id: 'ssma_desvios_incidentes', label: 'Desvios e Incidentes', setor: 'SSMA', icon: 'fas fa-exclamation-triangle' },
    { id: 'ssma_dds', label: 'DDS e Campanhas', setor: 'SSMA', icon: 'fas fa-bullhorn' },
    { id: 'ssma_inspecoes', label: 'Inspeções e Checklists', setor: 'SSMA', icon: 'fas fa-clipboard-check' },
    { id: 'ssma_meio_ambiente', label: 'Meio Ambiente (Resíduos)', setor: 'SSMA', icon: 'fas fa-leaf' },
    { id: 'ssma_controle_epis', label: 'Controle de EPI\'s', setor: 'SSMA', icon: 'fas fa-shield-alt' },
    { id: 'ssma_colaboradores', label: 'Colaboradores (Exportação)', setor: 'SSMA', icon: 'fas fa-hard-hat' },
    { id: 'ssma_ordem_servico', label: 'Cadastros Básicos (O.S.)', setor: 'SSMA', icon: 'fas fa-list-alt' },
    
    // --- MÓDULO INDEPENDENTE: ALMOXARIFADO ---
    { id: 'almoxarifado', label: 'Gestão de Estoque', setor: 'Almoxarifado', icon: 'fas fa-boxes' },
    { id: 'almoxarifado_entregas', label: 'Entregas & Requisições', setor: 'Almoxarifado', icon: 'fas fa-clipboard-check' },
    { id: 'requisicao_materiais', label: 'Requisitar Material', setor: 'Almoxarifado', icon: 'fas fa-hand-holding-medical' },
    { id: 'almoxarifado_relatorios', label: 'Painel de Relatórios', setor: 'Almoxarifado', icon: 'fas fa-chart-pie' },
    { id: 'almoxarifado_cadastros', label: 'Cadastros Almoxarifado', setor: 'Almoxarifado', icon: 'fas fa-list-alt' },
    
    { id: 'rh_painel', label: 'Painel de RH', setor: 'RH', icon: 'fas fa-users' },
    { id: 'rh_admissao', label: 'Admissão / Pré-Cadastro', setor: 'RH', icon: 'fas fa-user-plus' },
    { id: 'rh_colaboradores', label: 'Colaboradores', setor: 'RH', icon: 'fas fa-id-badge' },
    { id: 'rh_escala', label: 'Escala de Colaboradores', setor: 'RH', icon: 'fas fa-calendar-check' },
    { id: 'rh_absenteismo', label: 'Absenteísmo', setor: 'RH', icon: 'fas fa-user-clock' },
    { id: 'rh_banco_horas', label: 'Banco de Horas', setor: 'RH', icon: 'fas fa-business-time' },
    { id: 'rh_ferias', label: 'Controle de Férias', setor: 'RH', icon: 'fas fa-umbrella-beach' },
    { id: 'rh_sorteio', label: 'Sorteio de Colaboradores', setor: 'RH', icon: 'fas fa-random' },
    { id: 'rh_relatorios', label: 'Relatórios', setor: 'RH', icon: 'fas fa-file-invoice' },
    { id: 'rh_configuracoes', label: 'Configurações Base', setor: 'RH', icon: 'fas fa-cogs' },
    
    { id: 'centro_custo', label: 'Gestão de Custos', setor: 'Controladoria', icon: 'fas fa-sitemap' },
    { id: 'ocorrencias', label: 'Registrar Ocorrência', setor: 'Controladoria', icon: 'fas fa-exclamation-triangle' },
    { id: 'historico_ocorrencias', label: 'Histórico de Ocorrências', setor: 'Controladoria', icon: 'fas fa-history' },
    { id: 'relatorio_ocorrencias', label: 'Relatório de Avarias', setor: 'Controladoria', icon: 'fas fa-chart-bar' },
    
    { id: 'relatorio_gerencial', label: 'Relatório Gerencial', setor: 'Indicadores', icon: 'fas fa-chart-pie' },
    { id: 'indicadores', label: 'Indicadores - Cliente', setor: 'Indicadores', icon: 'fas fa-chart-area' },
    { id: 'indicadores_serrana', label: 'Indicadores Serrana', setor: 'Indicadores', icon: 'fas fa-chart-bar' },
    { id: 'cadastro_indicadores', label: 'Cadastro Indicadores', setor: 'Indicadores', icon: 'fas fa-list-alt' },
    
    { id: 'visao_geral', label: 'Visão Geral (Analítico)', setor: 'Monitoramento', icon: 'fas fa-chart-pie' },
    { id: 'desempenho_grua', label: 'Desempenho de Gruas', setor: 'Monitoramento', icon: 'fas fa-truck-loading' },
    { id: 'jornadas', label: 'Monitoramento de Jornadas', setor: 'Monitoramento', icon: 'fas fa-user-clock' },
    { id: 'historico_producao', label: 'Histórico de Produção', setor: 'Monitoramento', icon: 'fas fa-database' },
    { id: 'historico_jornadas', label: 'Histórico de Jornadas', setor: 'Monitoramento', icon: 'fas fa-history' },
    { id: 'configuracoes_gerencial', label: 'Configurações de Metas', setor: 'Monitoramento', icon: 'fas fa-cogs' },
    { id: 'cadastro_up', label: 'Cadastro de UP e Fazendas', setor: 'Monitoramento', icon: 'fas fa-map-marked-alt' },
    
    { id: 'producao_frota', label: 'Produção e Faturamento', setor: 'Gerencial', icon: 'fas fa-money-bill-wave' },
    { id: 'desempenho_frota', label: 'Desempenho da Frota', setor: 'Gerencial', icon: 'fas fa-truck-fast' },
    { id: 'evolucao_fazendas', label: 'Evolução das Fazendas', setor: 'Gerencial', icon: 'fas fa-seedling' },
    { id: 'visao_executiva', label: 'Visão Executiva (Global)', setor: 'Gerencial', icon: 'fas fa-globe-americas' },
    { id: 'tarifador', label: 'Tarifador', setor: 'Gerencial', icon: 'fas fa-calculator' },
    { id: 'configuracoes_gerenciais', label: 'Configurações Gerenciais', setor: 'Gerencial', icon: 'fas fa-cog' },
    { id: 'sla', label: 'SLA', setor: 'Gerencial', icon: 'fas fa-chart-line' },
    { id: 'qdp_dif', label: 'QDP - DIF', setor: 'Gerencial', icon: 'fas fa-chart-bar' },
    
    // --- MÓDULO: TECNOLOGIA (EXCLUSIVO SUPERADMIN) ---
    { id: 'cadastro_os_classificacoes', label: 'Cadastros de Serviços', setor: 'Tecnologia', icon: 'fas fa-list' },
    { id: 'gestao_filiais', label: 'Gestão de Filiais', setor: 'Tecnologia', icon: 'fas fa-network-wired' },
    { id: 'auditoria_logs', label: 'Auditoria de Sistema', setor: 'Tecnologia', icon: 'fas fa-shield-alt' },
    
    // --- MÓDULOS DE CONFIGURAÇÕES INDEPENDENTES ---
    { id: 'gestao_usuarios', label: 'Gestão de Usuários', setor: 'Configurações', icon: 'fas fa-users' },
    { id: 'gestao_acessos', label: 'Menus e Acessos', setor: 'Configurações', icon: 'fas fa-user-shield' }
];

const pageCache = {};

const ROTAS = {
    'escala': 'modules/logistica/escala/escala.html',
    'troca_turno': 'modules/logistica/troca_turno/troca_turno.html',
    'controle_perdas': 'modules/logistica/controle_perdas/controle_perdas.html',
    'alocacao': 'modules/logistica/alocacao/alocacao.html',
    'alocacao_frota': 'modules/logistica/alocacao_frota/alocacao_frota.html',
    'caminhoes': 'modules/manutencao/caminhoes/caminhoes.html',
    'documentos_frota': 'modules/logistica/documentos_frota/documentos_frota.html',
    'abastecimento_gruas': 'modules/logistica/abastecimento_gruas/abastecimento_gruas.html',
    'comboio_abastecimento': 'modules/logistica/comboio_abastecimento/comboio_abastecimento.html',
    
    'os': 'modules/manutencao/ordem_servico/os.html',
    'historico_os': 'modules/manutencao/historico_os/historico_os.html',
    'controle_manutencao': 'modules/manutencao/controle_manutencao/controle_manutencao.html',
    'painel_tv': 'modules/manutencao/painel_tv/painel_tv.html',
    'servicos': 'modules/manutencao/servicos/servicos.html',
    'borracharia': 'modules/manutencao/borracharia/borracharia.html',
    'cadastro_os_classificacoes': 'modules/tecnologia/cadastros_servicos/classificacoes.html',
    'relatorios_manutencao': 'modules/manutencao/relatorios/relatorios.html',
    
    // --- ROTAS: SSMA ---
    'ssma_painel': 'modules/ssma/painel/ssma_painel.html',
    'ssma_saude_treinamentos': 'modules/ssma/saude_treinamentos/ssma_saude_treinamentos.html',
    'ssma_desvios_incidentes': 'modules/ssma/desvios_incidentes/ssma_desvios_incidentes.html',
    'ssma_dds': 'modules/ssma/dds/ssma_dds.html',
    'ssma_inspecoes': 'modules/ssma/inspecoes/ssma_inspecoes.html',
    'ssma_meio_ambiente': 'modules/ssma/meio_ambiente/ssma_meio_ambiente.html',
    'ssma_ordem_servico': 'modules/ssma/cadastros/ssma_ordem_servico.html',
    'ssma_colaboradores': 'modules/ssma/colaboradores/ssma_colaboradores.html',
    'ssma_controle_epis': 'modules/ssma/controle_epis/ssma_controle_epis.html',
    
    'rh_painel': 'modules/rh/painel/rh_painel.html',
    'rh_admissao': 'modules/rh/admissao/admissao.html',
    'rh_colaboradores': 'modules/rh/colaboradores/colaboradores.html',
    'rh_escala': 'modules/rh/escala/rh_escala.html',
    'rh_absenteismo': 'modules/rh/absenteismo/absenteismo.html',
    'rh_banco_horas': 'modules/rh/banco_horas/banco_horas.html',
    'rh_ferias': 'modules/rh/ferias/ferias.html',
    'rh_sorteio': 'modules/rh/sorteio/sorteio.html',
    'rh_relatorios': 'modules/rh/relatorios/relatorios.html',
    'rh_configuracoes': 'modules/rh/configuracoes/rh_configuracoes.html',
    
    'centro_custo': 'modules/controladoria/centro_custo/centro_custo.html', 
    'ocorrencias': 'modules/controladoria/ocorrencias/ocorrencias.html',
    'historico_ocorrencias': 'modules/controladoria/ocorrencias/historico_ocorrencias.html',
    'relatorio_ocorrencias': 'modules/controladoria/ocorrencias/relatorio_ocorrencias.html',
    
    'relatorio_gerencial': 'modules/indicadores/relatorio_gerencial/relatorio_gerencial.html',
    'indicadores': 'modules/indicadores/painel_cliente/indicadores.html',
    'indicadores_serrana': 'modules/indicadores/painel_serrana/indicadores_serrana.html',
    'cadastro_indicadores': 'modules/indicadores/configuracoes/cadastro_indicadores.html',
    
    'gestao_filiais': 'modules/tecnologia/gestao_filiais/gestao_filiais.html',
    'auditoria_logs': 'modules/tecnologia/auditoria_logs/auditoria_logs.html',
    
    'visao_geral': 'modules/monitoramento/visao_geral/visao_geral.html',
    'desempenho_grua': 'modules/monitoramento/desempenho_grua/desempenho_grua.html',
    
    'producao_frota': 'modules/gerencial/producao_frota/producao_frota.html', 
    'desempenho_frota': 'modules/gerencial/desempenho_frota/desempenho_frota.html',
    'evolucao_fazendas': 'modules/gerencial/evolucao_fazendas/evolucao_fazendas.html',
    'visao_executiva': 'modules/gerencial/visao_executiva/visao_executiva.html', 
    'tarifador': 'modules/gerencial/tarifador/tarifador.html',
    'configuracoes_gerenciais': 'modules/gerencial/configuracoes_gerenciais/configuracoes_gerenciais.html',
    'sla': 'modules/gerencial/sla/sla.html',
    'qdp_dif': 'modules/gerencial/qdp_dif/qdp_dif.html',
    
    'jornadas': 'modules/monitoramento/jornadas/jornadas.html',
    'historico_producao': 'modules/monitoramento/historico/historico.html',
    'historico_jornadas': 'modules/monitoramento/historico_jornadas/historico_jornadas.html',
    'configuracoes_gerencial': 'modules/monitoramento/configuracoes/configuracoes_gerencial.html',
    'cadastro_up': 'modules/monitoramento/cadastro_up/cadastro_up.html',
    
    'gestao_usuarios': 'modules/configuracoes/gestao_usuarios.html',
    'gestao_acessos': 'modules/configuracoes/gestao_acessos.html',
    
    'almoxarifado': 'modules/almoxarifado/gestao_estoque/almoxarifado.html',
    'almoxarifado_entregas': 'modules/almoxarifado/entregas_requisicoes/almoxarifado_entregas.html',
    'almoxarifado_cadastros': 'modules/almoxarifado/cadastros/almoxarifado_cadastros.html',
    'requisicao_materiais': 'modules/almoxarifado/requisitar_material/requisicao_materiais.html',
    'almoxarifado_relatorios': 'modules/almoxarifado/painel_relatorios/almoxarifado_relatorios.html',
    
    // --- ROTAS: GESTÃO DE FROTAS ---
    'frota_cadastros': 'modules/gestao_frotas/cadastros_documentos/cadastros_documentos.html',
    'frota_licencas': 'modules/gestao_frotas/licencas/licencas.html',
    'frota_combinacoes_aet': 'modules/gestao_frotas/combinacoes_aet/combinacoes_aet.html',
    'frota_engate_desengate': 'modules/gestao_frotas/engate_desengate/engate_desengate.html',
    'frota_controle_multas': 'modules/gestao_frotas/controle_multas/controle_multas.html'
};

const VERSAO_SISTEMA = "1.0.38";

// =================================================================
// CONTROLE DE INICIALIZAÇÃO ÚNICA DO RELATÓRIO GERENCIAL
// =================================================================
window.__relatorioGerencialIniciado = false;
window.__relatorioGerencialTimers = [];

window.initRelatorioGerencial = async function() {
    if (window.__relatorioGerencialIniciado) return;
    window.__relatorioGerencialIniciado = true;
    window.__relatorioGerencialTimers = [];
    console.log('[Relatório Gerencial] Iniciando...');
    
    await new Promise(r => setTimeout(r, 150));
    try {
        if (typeof carregarDadosOS === 'function') {
            try { await carregarDadosOS(); } catch(e) { console.warn('carregarDadosOS falhou:', e); }
        }
        
        const executarSeguro = (nomeFn) => {
            if (typeof window[nomeFn] === 'function') {
                try { window[nomeFn](); } catch(e) { console.warn(nomeFn, 'falhou:', e); }
            }
        };
        executarSeguro('atualizarKPIsGlobais');
        executarSeguro('preencherSelectPlacasDM');
        executarSeguro('preencherSelectPlacasDMGrua');
        executarSeguro('preencherMesesDMDiaria');
        executarSeguro('preencherMesesDMDiariaGrua');
        
        const inpDataHoraria = document.getElementById('filtroDataEspecificaHoraria');
        if (inpDataHoraria && !inpDataHoraria.value) {
            const hoje = new Date();
            const mesStr = String(hoje.getMonth() + 1).padStart(2, '0');
            const diaStr = String(hoje.getDate()).padStart(2, '0');
            inpDataHoraria.value = `${hoje.getFullYear()}-${mesStr}-${diaStr}`;
        }
        
        await new Promise(r => requestAnimationFrame(r));
        executarSeguro('renderizarGraficoEvolucaoDM');
        executarSeguro('renderizarGraficoStatusFrotaHorario');
        executarSeguro('renderizarGraficoEvolucaoDMDiaria');
        executarSeguro('renderizarGraficoEvolucaoDMDiariaGrua');
        executarSeguro('renderizarGraficoDMOperacional');
        executarSeguro('renderizarDMIndividual');
        executarSeguro('renderizarDMIndividualGrua');
        executarSeguro('renderizarRelatorioDM');
        executarSeguro('renderizarRelatorioGerencialOS');
        console.log('[Relatório Gerencial] Renderização concluída.');
    } catch (e) {
        console.error('[Relatório Gerencial] Erro na inicialização:', e);
    }
};

window.destruirRelatorioGerencial = function() {
    window.__relatorioGerencialTimers.forEach(t => clearInterval(t));
    window.__relatorioGerencialTimers = [];
    window.__relatorioGerencialIniciado = false;
};

// =================================================================

window.renderizarMenu = async function() {
    const container = document.getElementById('menu-container');
    if (!container) return;
    
    let permissoesAtuais = {};
    if (typeof db !== 'undefined' && typeof db.getPermissoesDB === 'function') {
        permissoesAtuais = await db.getPermissoesDB();
    } else if (typeof window.getPermissoes === 'function') {
        permissoesAtuais = window.getPermissoes();
    }
    
    const userRole = (currentUser && currentUser.role) ? currentUser.role : 'Operacional';
    const userKey = currentUser ? 'user_' + currentUser.id : '';
    const cargoKey = (currentUser && currentUser.cargo_id) ? currentUser.cargo_id.toString() : null;
    
    let meusMenus = [];
    if (cargoKey && permissoesAtuais[cargoKey]) {
        meusMenus = permissoesAtuais[cargoKey];
    } else if (permissoesAtuais[userRole]) {
        meusMenus = permissoesAtuais[userRole];
    }
         
    if (userKey && permissoesAtuais[userKey] && !permissoesAtuais[userKey].includes('__RESET__')) {
        meusMenus = permissoesAtuais[userKey];
    }
         
    const isSuperAdmin = (currentUser && currentUser.role === 'SuperAdmin');
    const isGlobalAdmin = (currentUser && (currentUser.role === 'SuperAdmin' || currentUser.filial_id === null || currentUser.is_global_session === true));
    const isAdmin = isGlobalAdmin || userRole === 'Admin';
    const isSessaoCentral = (currentUser.filial_id === null || currentUser.filial_id === 'CENTRAL');
    
    if (isAdmin) {
        if (!meusMenus.includes('tarifador')) meusMenus.push('tarifador');
        if (!meusMenus.includes('sla')) meusMenus.push('sla');
    }

    // =========================================================
    // CONSTRUÇÃO DO MENU DE CONFIGURAÇÕES NO TOPO
    // =========================================================
    let topSettingsHtml = '';
    let hasTopSettings = false;
    const setoresTopo = ['Configurações'];
    
    setoresTopo.forEach(setor => {
        let menusDoSetor = window.MAPA_MENUS.filter(m => m.setor === setor);
        const temAcessoAoSetor = isAdmin || menusDoSetor.some(m => meusMenus.includes(m.id));

        if (temAcessoAoSetor) {
            let itensDesteSetor = '';
            menusDoSetor.forEach(menu => {
                if (meusMenus.includes(menu.id) || isAdmin) {
                    hasTopSettings = true;
                    itensDesteSetor += `<button class="top-settings-item" onclick="navegarPara('${menu.id}', this); fecharTopSettings();">
                        <i class="${menu.icon}"></i> ${menu.label}
                    </button>`;
                }
            });

            if (itensDesteSetor !== '') {
                topSettingsHtml += `<div class="top-settings-header">${setor}</div>`;
                topSettingsHtml += itensDesteSetor;
            }
        }
    });

    const topContainer = document.getElementById('topSettingsContainer');
    const topMenu = document.getElementById('topSettingsMenu');
    if (topContainer && topMenu) {
        if (hasTopSettings) {
            topMenu.innerHTML = topSettingsHtml;
            topContainer.style.display = 'flex';
        } else {
            topContainer.style.display = 'none';
        }
    }
         
    // =========================================================
    // CONSTRUÇÃO DO MENU PRINCIPAL INFERIOR
    // =========================================================
    let navHtml = '<nav class="main-nav">';
    const setores = [...new Set(window.MAPA_MENUS.map(m => m.setor))];
         
    setores.forEach(setor => {
        if (setoresTopo.includes(setor)) return;

        // Módulo Tecnologia: invisível e exclusivo para usuários SuperAdmin
        if (setor === 'Tecnologia' && !isSuperAdmin) return;

        if (isSessaoCentral) {
            if (setor !== 'Controladoria' && setor !== 'Logística' && setor !== 'Gestão de Frotas' && setor !== 'Manutenção' && setor !== 'SSMA' && setor !== 'Almoxarifado' && setor !== 'RH' && setor !== 'Indicadores' && setor !== 'Monitoramento' && setor !== 'Gerencial' && setor !== 'Tecnologia') {
               // Apenas permite os setores desejados na visão central
            }
        }
        
        let menusDoSetor = window.MAPA_MENUS.filter(m => m.setor === setor);
        const temAcessoAoSetor = (setor === 'Tecnologia')
            ? isSuperAdmin
            : (isAdmin || menusDoSetor.some(m => meusMenus.includes(m.id)));
        
        if (temAcessoAoSetor) {
            navHtml += `<div class="nav-dropdown" onmouseleave="fecharDropdown(this)">
                <button class="nav-item dropdown-toggle" onclick="toggleDropdown(event)">
                    <i class="${window.getIconSetor(setor)}"></i> ${setor} <i class="fas fa-chevron-down" style="font-size: 0.7rem; margin-left: 5px;"></i>
                </button>
                <div class="dropdown-menu">`;
                         
            menusDoSetor.forEach(menu => {
                const podeVerMenu = (setor === 'Tecnologia')
                    ? isSuperAdmin
                    : (meusMenus.includes(menu.id) || isAdmin);
                if (podeVerMenu) {
                    navHtml += `<button class="dropdown-item" onclick="navegarPara('${menu.id}', this)">
                        <i class="${menu.icon}"></i> ${menu.label}
                    </button>`;
                }
            });
            navHtml += `</div></div>`;
        }
    });
    navHtml += '</nav>';
    container.innerHTML = navHtml;
         
    // =========================================================
    // Renderização da Tela de Boas-Vindas (Home)
    // =========================================================
    setTimeout(() => {
        const mainContent = document.getElementById('conteudo-principal');
        if (mainContent) {
            let nomeUsuario = 'Colaborador';
            
            if (typeof currentUser !== 'undefined' && currentUser && currentUser.username) {
                nomeUsuario = currentUser.username.split('.')[0];
                nomeUsuario = nomeUsuario.charAt(0).toUpperCase() + nomeUsuario.slice(1).toLowerCase();
            }

            mainContent.innerHTML = `
                <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; min-height: 70vh; text-align: center; animation: fadeInDrop 0.5s ease-out;">
                    <div style="background: rgba(255,255,255,0.02); padding: 50px 40px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.05); box-shadow: 0 10px 30px rgba(0,0,0,0.3); max-width: 600px; width: 100%;">
                        <img src="assets/logo.png" alt="Serranalog Florestal" style="width: 220px; margin: 0 auto 30px auto;" onerror="this.style.display='none'">
                        <h2 style="font-size: 2rem; color: #f8fafc; margin-bottom: 15px; font-weight: 700;">
                            Bem-vindo, <span style="color: var(--ccol-blue-bright);">${nomeUsuario}</span>!
                        </h2>
                        <p style="color: #ffffff; font-size: 1.05rem; line-height: 1.6; margin-bottom: 30px;">
                            Você está conectado ao Sistema de Gestão Florestal.
                        </p>
                        <div style="display: inline-block; background: rgba(59, 130, 246, 0.1); border: 1px solid rgba(59, 130, 246, 0.2); padding: 10px 20px; border-radius: 50px; color: var(--ccol-blue-bright); font-size: 0.9rem;">
                            <i class="fas fa-hand-pointer" style="margin-right: 8px;"></i>
                            Selecione um módulo no menu acima para iniciar.
                        </div>
                    </div>
                </div>
            `;
        }
    }, 100);
};

window.getIconSetor = function(setor) {
    const icones = {
        'Logística': 'fas fa-truck',
        'Gestão de Frotas': 'fas fa-truck-moving',
        'Manutenção': 'fas fa-tools',
        'Almoxarifado': 'fas fa-boxes', 
        'RH': 'fas fa-users', 
        'Controladoria': 'fas fa-sitemap',
        'Indicadores': 'fas fa-chart-line',
        'Monitoramento': 'fas fa-desktop',
        'Gerencial': 'fas fa-briefcase',
        'Tecnologia': 'fas fa-microchip',
        'Global': 'fas fa-globe',
        'Configurações': 'fas fa-cog',
        'SSMA': 'fas fa-hard-hat'
    };
    return icones[setor] || 'fas fa-folder';
};

window.toggleDropdown = function(event) {
    const btn = event.currentTarget;
    const menu = btn.nextElementSibling;
    if (menu) menu.classList.toggle('show');
};

window.fecharDropdown = function(dropdownElement) {
    const menu = dropdownElement.querySelector('.dropdown-menu');
    if (menu) menu.classList.remove('show');
};

// =========================================================
// FUNÇÕES DO NOVO MENU DE CONFIGURAÇÕES (ENGRENAGEM)
// =========================================================
window.toggleTopSettings = function(event) {
    event.stopPropagation();
    const menu = document.getElementById('topSettingsMenu');
    const btn = event.currentTarget;
    if (menu) {
        menu.classList.toggle('show');
        if (menu.classList.contains('show')) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    }
};

window.fecharTopSettings = function() {
    const menu = document.getElementById('topSettingsMenu');
    const btn = document.querySelector('.btn-top-settings');
    if (menu) menu.classList.remove('show');
    if (btn) btn.classList.remove('active');
};

document.addEventListener('click', function(e) {
    if (!e.target.closest('#topSettingsContainer')) {
        if (typeof window.fecharTopSettings === 'function') {
            window.fecharTopSettings();
        }
    }
});
// =========================================================

window.navegarPara = async function(pagina, elementoClicado) {
    // Bloqueio de segurança para o módulo Tecnologia (exclusivo SuperAdmin)
    const menuDestino = window.MAPA_MENUS.find(m => m.id === pagina);
    if (menuDestino && menuDestino.setor === 'Tecnologia') {
        const isSuperAdmin = (typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'SuperAdmin');
        if (!isSuperAdmin) {
            alert('Acesso restrito apenas para usuários SuperAdmin.');
            return;
        }
    }

    if (typeof window.destruirRelatorioGerencial === 'function') {
        window.destruirRelatorioGerencial();
    }
    
    if (elementoClicado) {
        document.querySelectorAll('.nav-item, .dropdown-item, .top-settings-item').forEach(el => el.classList.remove('active'));
        elementoClicado.classList.add('active');
                 
        if(elementoClicado.classList.contains('dropdown-item')) {
            const dropdown = elementoClicado.closest('.nav-dropdown');
            if (dropdown) dropdown.querySelector('.dropdown-toggle').classList.add('active');
            const menu = document.querySelector('.dropdown-menu.show');
            if (menu) menu.classList.remove('show');
        }
    }
         
    if (pagina === 'painel_tv') {
        if (typeof window.entrarModoTV === 'function') window.entrarModoTV();
    } else {
        if (typeof window.sairModoTV === 'function') window.sairModoTV();
    }
         
    const mainContent = document.getElementById('conteudo-principal');
    
    try {
        if (!pageCache[pagina]) {
            mainContent.innerHTML = '<div style="padding: 20px; text-align: center; color: #fff;"><i class="fas fa-spinner fa-spin"></i> Carregando módulo...</div>';
                         
            const caminhoArquivo = ROTAS[pagina];
            if (!caminhoArquivo) throw new Error('Rota não definida para o módulo: ' + pagina);
            const response = await fetch(`${caminhoArquivo}?v=${VERSAO_SISTEMA}`);
            if (!response.ok) throw new Error('Página não encontrada');
            pageCache[pagina] = await response.text();
        }
                 
        mainContent.innerHTML = pageCache[pagina];
        
        if (pagina === 'gestao_filiais' && typeof window.renderizarGestaoFiliais === 'function') window.renderizarGestaoFiliais();
        if (pagina === 'auditoria_logs' && typeof window.renderizarAuditoriaLogs === 'function') window.renderizarAuditoriaLogs();
                 
        if (pagina === 'escala' && typeof window.renderizarEscala === 'function') window.renderizarEscala();
        if (pagina === 'troca_turno' && typeof window.renderizarTrocaTurno === 'function') window.renderizarTrocaTurno();
        if (pagina === 'controle_perdas' && typeof window.initControlePerdas === 'function') window.initControlePerdas();
        if (pagina === 'alocacao' && typeof window.renderizarAlocacao === 'function') window.renderizarAlocacao();
        if (pagina === 'alocacao_frota' && typeof window.renderizarAlocacaoFrota === 'function') window.renderizarAlocacaoFrota();
        if (pagina === 'caminhoes' && typeof window.renderizarConjuntos === 'function') window.renderizarConjuntos();
        if (pagina === 'abastecimento_gruas' && typeof window.initAbastecimentoGruas === 'function') window.initAbastecimentoGruas();
        if (pagina === 'comboio_abastecimento' && typeof window.initComboioAbastecimento === 'function') window.initComboioAbastecimento();
                 
        if (pagina === 'almoxarifado' && typeof window.renderizarAlmoxarifado === 'function') window.renderizarAlmoxarifado();
        if (pagina === 'almoxarifado_entregas' && typeof window.renderizarAlmoxarifadoEntregas === 'function') window.renderizarAlmoxarifadoEntregas();
        if (pagina === 'almoxarifado_cadastros' && typeof window.renderizarCadastrosAlmox === 'function') window.renderizarCadastrosAlmox();
        if (pagina === 'requisicao_materiais' && typeof window.renderizarRequisicaoMateriais === 'function') window.renderizarRequisicaoMateriais();
        if (pagina === 'almoxarifado_relatorios' && typeof window.renderizarAlmoxRelatorios === 'function') window.renderizarAlmoxRelatorios();
        
        if (pagina === 'os' && typeof window.alternarTelaOS === 'function') window.alternarTelaOS('lista');
        if (pagina === 'historico_os' && typeof window.initHistoricoOS === 'function') window.initHistoricoOS();
        if (pagina === 'controle_manutencao' && typeof window.initControleManutencao === 'function') window.initControleManutencao();
        if (pagina === 'cadastro_os_classificacoes' && typeof window.renderizarCadastroClassificacoes === 'function') window.renderizarCadastroClassificacoes();
        
        // --- INICIALIZADORES: SSMA ---
        if (pagina === 'ssma_painel' && typeof window.initSSMAPainel === 'function') {
            window.initSSMAPainel();
        }
        if (pagina === 'ssma_saude_treinamentos' && typeof window.initSSMASaudeTreinamentos === 'function') {
            window.initSSMASaudeTreinamentos();
        }
        if (pagina === 'ssma_desvios_incidentes' && typeof window.initSSMADesviosIncidentes === 'function') {
            window.initSSMADesviosIncidentes();
        }
        if (pagina === 'ssma_dds' && typeof window.initSSMADDS === 'function') {
            window.initSSMADDS();
        }
        if (pagina === 'ssma_inspecoes' && typeof window.initSSMAInspecoes === 'function') {
            window.initSSMAInspecoes();
        }
        if (pagina === 'ssma_meio_ambiente' && typeof window.initSSMAMeioAmbiente === 'function') {
            window.initSSMAMeioAmbiente();
        }
        if (pagina === 'ssma_ordem_servico') {
            if (typeof window.carregarFiliaisSSMA === 'function') window.carregarFiliaisSSMA();
            if (typeof window.carregarCargosSSMA === 'function') window.carregarCargosSSMA();
            const formSsma = document.getElementById('form-os-ssma');
            if (formSsma && typeof window.salvarOrdemServicoSSMA === 'function') {
                formSsma.removeEventListener('submit', window.salvarOrdemServicoSSMA);
                formSsma.addEventListener('submit', window.salvarOrdemServicoSSMA);
            }
        }
        if (pagina === 'ssma_colaboradores' && typeof window.initColaboradoresSSMA === 'function') {
            window.initColaboradoresSSMA();
        }
        if (pagina === 'ssma_controle_epis' && typeof window.initControleEPIs === 'function') {
            window.initControleEPIs();
        }
        
        if (pagina === 'painel_tv') {
            try {
                 if (typeof carregarDadosOS === 'function') await carregarDadosOS();
                 if (typeof window.iniciarRelogioTV === 'function') window.iniciarRelogioTV();
                 if (typeof window.renderizarCardsTV === 'function') window.renderizarCardsTV();
            } catch(e) { console.error("Erro no Painel TV:", e); }
        }
        
        if (pagina === 'rh_painel' && typeof window.initRHPainel === 'function') window.initRHPainel(); 
        if (pagina === 'rh_admissao' && typeof window.initRHAdmissao === 'function') window.initRHAdmissao();
        if (pagina === 'rh_colaboradores' && typeof window.initRHColaboradores === 'function') window.initRHColaboradores();
        if (pagina === 'rh_escala' && typeof window.initRHEscala === 'function') window.initRHEscala();
        if (pagina === 'rh_absenteismo' && typeof window.initRHAbsenteismo === 'function') window.initRHAbsenteismo();
        if (pagina === 'rh_banco_horas' && typeof window.initRHBancoHoras === 'function') window.initRHBancoHoras();
        if (pagina === 'rh_ferias' && typeof window.initRhFerias === 'function') window.initRhFerias();
        if (pagina === 'rh_sorteio' && typeof window.initRHSorteio === 'function') window.initRHSorteio();
        if (pagina === 'rh_relatorios' && typeof window.initRHRelatorios === 'function') window.initRHRelatorios();
        if (pagina === 'rh_configuracoes' && typeof window.initRHConfiguracoes === 'function') window.initRHConfiguracoes();
                 
        if (pagina === 'centro_custo' && typeof window.initControladoria === 'function') window.initControladoria();
        if (pagina === 'ocorrencias' && typeof window.initOcorrencias === 'function') window.initOcorrencias();
        if (pagina === 'historico_ocorrencias' && typeof window.initHistoricoOcorrencias === 'function') window.initHistoricoOcorrencias();
        if (pagina === 'relatorio_ocorrencias' && typeof window.initRelatorioOcorrencias === 'function') window.initRelatorioOcorrencias();
                 
        if (pagina === 'indicadores' && typeof window.carregarDadosDashboard === 'function') window.carregarDadosDashboard();
        if (pagina === 'indicadores_serrana' && typeof window.carregarDadosDashboardSerrana === 'function') window.carregarDadosDashboardSerrana();
        if (pagina === 'cadastro_indicadores' && typeof window.initCadastroIndicadores === 'function') window.initCadastroIndicadores();
        
        if (pagina === 'servicos' && typeof window.renderizarTelaServicos === 'function') window.renderizarTelaServicos();
        if (pagina === 'documentos_frota' && typeof window.renderizarTelaDocumentosFrota === 'function') window.renderizarTelaDocumentosFrota();
        if (pagina === 'borracharia' && typeof window.initBorracharia === 'function') window.initBorracharia();
        if (pagina === 'relatorios_manutencao' && typeof window.renderizarTelaRelatoriosManutencao === 'function') window.renderizarTelaRelatoriosManutencao();
        
        if (pagina === 'visao_geral' && typeof window.carregarDadosDashboardAnalitico === 'function') window.carregarDadosDashboardAnalitico();
        if (pagina === 'desempenho_frota' && typeof window.initDesempenhoFrota === 'function') window.initDesempenhoFrota();
        if (pagina === 'desempenho_grua' && typeof window.initDesempenhoGrua === 'function') window.initDesempenhoGrua();
        if (pagina === 'producao_frota' && typeof window.initProducaoFrota === 'function') window.initProducaoFrota();
        if (pagina === 'evolucao_fazendas' && typeof window.initEvolucaoFazendas === 'function') window.initEvolucaoFazendas();
        if (pagina === 'visao_executiva' && typeof window.initVisaoExecutiva === 'function') window.initVisaoExecutiva();
        if (pagina === 'tarifador' && typeof window.initTarifador === 'function') window.initTarifador();
        if (pagina === 'configuracoes_gerenciais' && typeof window.initConfiguracoesGerenciais === 'function') window.initConfiguracoesGerenciais();
        if (pagina === 'sla' && typeof window.initSLA === 'function') window.initSLA();
        if (pagina === 'qdp_dif' && typeof window.initQdpDif === 'function') window.initQdpDif();
                 
        if (pagina === 'jornadas' && typeof window.initJornadas === 'function') window.initJornadas();
        if (pagina === 'historico_producao' && typeof window.initHistoricoProducao === 'function') window.initHistoricoProducao();
        if (pagina === 'historico_jornadas' && typeof window.initHistoricoJornadas === 'function') window.initHistoricoJornadas();
        if (pagina === 'configuracoes_gerencial' && typeof window.inicializarConfiguracoesGerencial === 'function') window.inicializarConfiguracoesGerencial();
        if (pagina === 'cadastro_up' && typeof window.initCadastroUP === 'function') window.initCadastroUP();
                 
        if (pagina === 'gestao_usuarios' && typeof window.renderizarUsuarios === 'function') window.renderizarUsuarios();
        if (pagina === 'gestao_acessos' && typeof window.carregarCheckboxesPermissoes === 'function') window.carregarCheckboxesPermissoes();
        
        if (pagina === 'frota_cadastros') {
            if (typeof window.initFrotaCadastros === 'function') {
                window.initFrotaCadastros();
            }
        }
        if (pagina === 'frota_licencas') {
            if (typeof window.initFrotaLicencas === 'function') window.initFrotaLicencas();
        }
        if (pagina === 'frota_combinacoes_aet') {
            if (typeof window.initFrotaCombinacoesAET === 'function') window.initFrotaCombinacoesAET();
        }
        if (pagina === 'frota_engate_desengate') {
            if (typeof window.initFrotaEngateDesengate === 'function') window.initFrotaEngateDesengate();
        }
        if (pagina === 'frota_controle_multas') {
            if (typeof window.initFrotaControleMultas === 'function') window.initFrotaControleMultas();
        }
        
        if (pagina === 'relatorio_gerencial') {
            if (typeof window.initRelatorioGerencial === 'function') {
                window.initRelatorioGerencial();
            }
        }
    } catch (error) {
        console.error('Erro ao carregar página:', error);
        mainContent.innerHTML = `<div style="padding: 20px; text-align: center; color: #ef4444;"><h3>Erro de Navegação</h3><p>${error.message}</p></div>`;
    }
};