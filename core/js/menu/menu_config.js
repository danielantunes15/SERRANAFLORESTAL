// ==================== core/js/menu/menu_config.js ====================

window.VERSAO_SISTEMA = '1.0.51';
window.MAX_SETORES_VISIVEIS = 13;
window.ATALHOS_HOME_PREFERIDOS = ['escala', 'os', 'frota_cadastros', 'almoxarifado', 'rh_colaboradores', 'ssma_painel'];

window.__menusPermitidosAtual = [];
window.__paginaAtualSGC = 'home';

// ==================== DEFINIÇÃO CENTRAL DE MENUS, ROTAS E INITS ====================
window.MAPA_MENUS = [
    // --- MÓDULO: LOGÍSTICA ---
    { id: 'escala', label: 'Escala Semanal', setor: 'Logística', icon: 'fas fa-calendar-alt', rota: 'modules/logistica/escala/escala.html', init: 'renderizarEscala' },
    { id: 'troca_turno', label: 'Troca de Turno', setor: 'Logística', icon: 'fas fa-exchange-alt', rota: 'modules/logistica/troca_turno/troca_turno.html', init: 'renderizarTrocaTurno' },
    { id: 'controle_perdas', label: 'Controle de Perdas', setor: 'Logística', icon: 'fas fa-exclamation-circle', rota: 'modules/logistica/controle_perdas/controle_perdas.html', init: 'initControlePerdas' },
    { id: 'alocacao', label: 'Alocação Geral', setor: 'Logística', icon: 'fas fa-users-cog', rota: 'modules/logistica/alocacao/alocacao.html', init: 'renderizarAlocacao' },
    { id: 'alocacao_frota', label: 'Alocação de Frota', setor: 'Logística', icon: 'fas fa-truck', rota: 'modules/logistica/alocacao_frota/alocacao_frota.html', init: 'renderizarAlocacaoFrota' },
    { id: 'caminhoes', label: 'Conjuntos & Caminhões', setor: 'Logística', icon: 'fas fa-truck', rota: 'modules/manutencao/caminhoes/caminhoes.html', init: 'renderizarConjuntos' },
    { id: 'documentos_frota', label: 'Documentos da Frota', setor: 'Logística', icon: 'fas fa-file-pdf', rota: 'modules/logistica/documentos_frota/documentos_frota.html', init: 'renderizarTelaDocumentosFrota' },

    // --- MÓDULO: GESTÃO DE FROTAS ---
    { id: 'frota_cadastros', label: 'Cadastros e Documentos', setor: 'Gestão de Frotas', icon: 'fas fa-folder-open', rota: 'modules/gestao_frotas/cadastros_documentos/cadastros_documentos.html', init: 'initFrotaCadastros' },
    { id: 'frota_licencas', label: 'Licenças', setor: 'Gestão de Frotas', icon: 'fas fa-id-card', rota: 'modules/gestao_frotas/licencas/licencas.html', init: 'initFrotaLicencas' },
    { id: 'frota_combinacoes_aet', label: 'Combinações AET', setor: 'Gestão de Frotas', icon: 'fas fa-link', rota: 'modules/gestao_frotas/combinacoes_aet/combinacoes_aet.html', init: 'initFrotaCombinacoesAET' },
    { id: 'frota_engate_desengate', label: 'Engate e Desengates', setor: 'Gestão de Frotas', icon: 'fas fa-exchange-alt', rota: 'modules/gestao_frotas/engate_desengate/engate_desengate.html', init: 'initFrotaEngateDesengate' },
    { id: 'frota_controle_multas', label: 'Controle de Multas', setor: 'Gestão de Frotas', icon: 'fas fa-file-invoice-dollar', rota: 'modules/gestao_frotas/controle_multas/controle_multas.html', init: 'initFrotaControleMultas' },
    { id: 'frota_gestao_multas', label: 'Gestão de Multas', setor: 'Gestão de Frotas', icon: 'fas fa-hand-holding-usd', rota: 'modules/gestao_frotas/controle_multas/gestao_multas.html', init: 'initFrotaGestaoMultas' },
    { id: 'frota_leves', label: 'Frotas Leves (Portaria/Bordo)', setor: 'Gestão de Frotas', icon: 'fas fa-car-side', rota: 'modules/gestao_frotas/frotas_leves/frotas_leves.html', init: 'initFrotaLeves' },

    // --- MÓDULO: CAMPO ---
    { id: 'campo_operacional', label: 'Operacional', setor: 'Campo', icon: 'fas fa-cogs', rota: 'modules/campo/operacional/operacional.html', init: 'initCampoOperacional' },
    { id: 'campo_frentes_gruas', label: 'Frentes & Gruas', setor: 'Campo', icon: 'fas fa-tractor', rota: 'modules/campo/frentes_gruas/frentes_gruas.html', init: 'initCampoFrentesGruas' },
    { id: 'cadastro_up', label: 'Cadastro de UP e Fazendas', setor: 'Campo', icon: 'fas fa-map-marked-alt', rota: 'modules/campo/cadastro_up/cadastro_up.html', init: 'initCadastroUP' },
    { id: 'campo_escala', label: 'Escala do Campo', setor: 'Campo', icon: 'fas fa-calendar-alt', rota: 'modules/campo/escala_campo/escala_campo.html', init: 'initCampoEscala' },
    { id: 'comboio_abastecimento', label: 'Abastecimento Comboio', setor: 'Campo', icon: 'fas fa-gas-pump', rota: 'modules/campo/comboio_abastecimento/comboio_abastecimento.html', init: 'initComboioAbastecimento' },
    { id: 'campo_controle_baterias', label: 'Controle de Baterias', setor: 'Campo', icon: 'fas fa-car-battery', rota: 'modules/campo/controle_baterias/controle_baterias.html', init: 'initCampoControleBaterias' },

    // --- MÓDULO: MANUTENÇÃO ---
    {
        id: 'os',
        label: 'Gestão de O.S.',
        setor: 'Manutenção',
        icon: 'fas fa-clipboard-list',
        rota: 'modules/manutencao/ordem_servico/os.html',
        init: () => { if (typeof window.alternarTelaOS === 'function') window.alternarTelaOS('lista'); }
    },
    { id: 'historico_os', label: 'Histórico de O.S.', setor: 'Manutenção', icon: 'fas fa-history', rota: 'modules/manutencao/historico_os/historico_os.html', init: 'initHistoricoOS' },
    { id: 'controle_manutencao', label: 'Controle de Manutenção', setor: 'Manutenção', icon: 'fas fa-cogs', rota: 'modules/manutencao/controle_manutencao/controle_manutencao.html', init: 'initControleManutencao' },
    {
        id: 'painel_tv',
        label: 'Painel TV (Tempo Real)',
        setor: 'Manutenção',
        icon: 'fas fa-tv',
        rota: 'modules/manutencao/painel_tv/painel_tv.html',
        init: async () => {
            try {
                if (typeof carregarDadosOS === 'function') await carregarDadosOS();
                if (typeof window.iniciarRelogioTV === 'function') window.iniciarRelogioTV();
                if (typeof window.renderizarCardsTV === 'function') window.renderizarCardsTV();
            } catch (e) {
                console.error('Erro no Painel TV:', e);
            }
        }
    },
    { id: 'servicos', label: 'Serviços (Mecânicos)', setor: 'Manutenção', icon: 'fas fa-toolbox', rota: 'modules/manutencao/servicos/servicos.html', init: 'renderizarTelaServicos' },
    { id: 'borracharia', label: 'Borracharia', setor: 'Manutenção', icon: 'fas fa-life-ring', rota: 'modules/manutencao/borracharia/borracharia.html', init: 'initBorracharia' },
    { id: 'relatorios_manutencao', label: 'Painel de Relatórios', setor: 'Manutenção', icon: 'fas fa-chart-line', rota: 'modules/manutencao/relatorios/relatorios.html', init: 'renderizarTelaRelatoriosManutencao' },

    // --- MÓDULO: SSMA ---
    { id: 'ssma_painel', label: 'Painel SSMA', setor: 'SSMA', icon: 'fas fa-tachometer-alt', rota: 'modules/ssma/painel/ssma_painel.html', init: 'initSSMAPainel' },
    { id: 'ssma_saude_treinamentos', label: 'Saúde e Treinamentos (ASO/NRs)', setor: 'SSMA', icon: 'fas fa-notes-medical', rota: 'modules/ssma/saude_treinamentos/ssma_saude_treinamentos.html', init: 'initSSMASaudeTreinamentos' },
    { id: 'ssma_desvios_incidentes', label: 'Desvios e Incidentes', setor: 'SSMA', icon: 'fas fa-exclamation-triangle', rota: 'modules/ssma/desvios_incidentes/ssma_desvios_incidentes.html', init: 'initSSMADesviosIncidentes' },
    { id: 'ssma_dds', label: 'DDS e Campanhas', setor: 'SSMA', icon: 'fas fa-bullhorn', rota: 'modules/ssma/dds/ssma_dds.html', init: 'initSSMADDS' },
    { id: 'ssma_inspecoes', label: 'Inspeções e Checklists', setor: 'SSMA', icon: 'fas fa-clipboard-check', rota: 'modules/ssma/inspecoes/ssma_inspecoes.html', init: 'initSSMAInspecoes' },
    { id: 'ssma_meio_ambiente', label: 'Meio Ambiente (Resíduos)', setor: 'SSMA', icon: 'fas fa-leaf', rota: 'modules/ssma/meio_ambiente/ssma_meio_ambiente.html', init: 'initSSMAMeioAmbiente' },
    { id: 'ssma_controle_epis', label: "Controle de EPI's", setor: 'SSMA', icon: 'fas fa-shield-alt', rota: 'modules/ssma/controle_epis/ssma_controle_epis.html', init: 'initControleEPIs' },
    { id: 'ssma_colaboradores', label: 'Colaboradores (Exportação)', setor: 'SSMA', icon: 'fas fa-hard-hat', rota: 'modules/ssma/colaboradores/ssma_colaboradores.html', init: 'initColaboradoresSSMA' },
    {
        id: 'ssma_ordem_servico',
        label: 'Cadastros Básicos (O.S.)',
        setor: 'SSMA',
        icon: 'fas fa-list-alt',
        rota: 'modules/ssma/cadastros/ssma_ordem_servico.html',
        init: () => {
            if (typeof window.carregarFiliaisSSMA === 'function') window.carregarFiliaisSSMA();
            if (typeof window.carregarCargosSSMA === 'function') window.carregarCargosSSMA();
            const formSsma = document.getElementById('form-os-ssma');
            if (formSsma && typeof window.salvarOrdemServicoSSMA === 'function') {
                formSsma.removeEventListener('submit', window.salvarOrdemServicoSSMA);
                formSsma.addEventListener('submit', window.salvarOrdemServicoSSMA);
            }
        }
    },

    // --- MÓDULO: ALMOXARIFADO ---
    { id: 'almoxarifado', label: 'Gestão de Estoque', setor: 'Almoxarifado', icon: 'fas fa-boxes', rota: 'modules/almoxarifado/gestao_estoque/almoxarifado.html', init: 'renderizarAlmoxarifado' },
    { id: 'almoxarifado_entregas', label: 'Entregas & Requisições', setor: 'Almoxarifado', icon: 'fas fa-clipboard-check', rota: 'modules/almoxarifado/entregas_requisicoes/almoxarifado_entregas.html', init: 'renderizarAlmoxarifadoEntregas' },
    { id: 'requisicao_materiais', label: 'Requisitar Material', setor: 'Almoxarifado', icon: 'fas fa-hand-holding-medical', rota: 'modules/almoxarifado/requisitar_material/requisicao_materiais.html', init: 'renderizarRequisicaoMateriais' },
    { id: 'almoxarifado_relatorios', label: 'Painel de Relatórios', setor: 'Almoxarifado', icon: 'fas fa-chart-pie', rota: 'modules/almoxarifado/painel_relatorios/almoxarifado_relatorios.html', init: 'renderizarAlmoxRelatorios' },
    { id: 'almoxarifado_cadastros', label: 'Cadastros Almoxarifado', setor: 'Almoxarifado', icon: 'fas fa-list-alt', rota: 'modules/almoxarifado/cadastros/almoxarifado_cadastros.html', init: 'renderizarCadastrosAlmox' },

    // --- MÓDULO: SUPRIMENTOS ---
    { id: 'suprimentos_painel', label: 'Painel de Suprimentos', setor: 'Suprimentos', icon: 'fas fa-tachometer-alt', rota: 'modules/suprimentos/painel/suprimentos_painel.html', init: 'initSuprimentosPainel' },
    { id: 'suprimentos_fornecedores', label: 'Clientes e Fornecedores', setor: 'Suprimentos', icon: 'fas fa-address-book', rota: 'modules/suprimentos/fornecedores/fornecedores.html', init: 'initSuprimentosFornecedores' },
    { id: 'suprimentos_ordens', label: 'Ordens de Compra', setor: 'Suprimentos', icon: 'fas fa-file-invoice-dollar', rota: 'modules/suprimentos/ordens_compra/ordens_compra.html', init: 'initSuprimentosOrdens' },

    // --- MÓDULO: RH ---
    { id: 'rh_painel', label: 'Painel de RH', setor: 'RH', icon: 'fas fa-users', rota: 'modules/rh/painel/rh_painel.html', init: 'initRHPainel' },
    { id: 'rh_admissao', label: 'Admissão / Pré-Cadastro', setor: 'RH', icon: 'fas fa-user-plus', rota: 'modules/rh/admissao/admissao.html', init: 'initRHAdmissao' },
    { id: 'rh_colaboradores', label: 'Colaboradores', setor: 'RH', icon: 'fas fa-id-badge', rota: 'modules/rh/colaboradores/colaboradores.html', init: 'initRHColaboradores' },
    { id: 'rh_cargos', label: 'Cargos e Salários', setor: 'RH', icon: 'fas fa-briefcase', rota: 'modules/rh/cargos/cargos.html', init: 'initRHCargos' },
    { id: 'rh_advertencias', label: 'Advertências & Matriz', setor: 'RH', icon: 'fas fa-gavel', rota: 'modules/rh/advertencias/advertencias.html', init: 'initRHAdvertencias' },
    { id: 'rh_escala', label: 'Escala de Colaboradores', setor: 'RH', icon: 'fas fa-calendar-check', rota: 'modules/rh/escala/rh_escala.html', init: 'initRHEscala' },
    { id: 'rh_absenteismo', label: 'Absenteísmo', setor: 'RH', icon: 'fas fa-user-clock', rota: 'modules/rh/absenteismo/absenteismo.html', init: 'initRHAbsenteismo' },
    { id: 'rh_banco_horas', label: 'Banco de Horas', setor: 'RH', icon: 'fas fa-business-time', rota: 'modules/rh/banco_horas/banco_horas.html', init: 'initRHBancoHoras' },
    { id: 'rh_ferias', label: 'Controle de Férias', setor: 'RH', icon: 'fas fa-umbrella-beach', rota: 'modules/rh/ferias/ferias.html', init: 'initRhFerias' },
    { id: 'rh_sorteio', label: 'Sorteio de Colaboradores', setor: 'RH', icon: 'fas fa-random', rota: 'modules/rh/sorteio/sorteio.html', init: 'initRHSorteio' },
    { id: 'rh_relatorios', label: 'Relatórios', setor: 'RH', icon: 'fas fa-file-invoice', rota: 'modules/rh/relatorios/relatorios.html', init: 'initRHRelatorios' },
    { id: 'rh_configuracoes', label: 'Configurações Base', setor: 'RH', icon: 'fas fa-cogs', rota: 'modules/rh/configuracoes/rh_configuracoes.html', init: 'initRHConfiguracoes' },

    // --- MÓDULO: CONTROLADORIA ---
    { id: 'centro_custo', label: 'Gestão de Custos', setor: 'Controladoria', icon: 'fas fa-sitemap', rota: 'modules/controladoria/centro_custo/centro_custo.html', init: 'initControladoria' },
    { id: 'ocorrencias', label: 'Registrar Ocorrência', setor: 'Controladoria', icon: 'fas fa-exclamation-triangle', rota: 'modules/controladoria/ocorrencias/ocorrencias.html', init: 'initOcorrencias' },
    { id: 'historico_ocorrencias', label: 'Histórico de Ocorrências', setor: 'Controladoria', icon: 'fas fa-history', rota: 'modules/controladoria/ocorrencias/historico_ocorrencias.html', init: 'initHistoricoOcorrencias' },
    { id: 'relatorio_ocorrencias', label: 'Relatório de Avarias', setor: 'Controladoria', icon: 'fas fa-chart-bar', rota: 'modules/controladoria/ocorrencias/relatorio_ocorrencias.html', init: 'initRelatorioOcorrencias' },

    // --- MÓDULO: INDICADORES ---
    { id: 'relatorio_gerencial', label: 'Relatório Gerencial', setor: 'Indicadores', icon: 'fas fa-chart-pie', rota: 'modules/indicadores/relatorio_gerencial/relatorio_gerencial.html', init: 'initRelatorioGerencial' },
    { id: 'indicadores', label: 'Indicadores - Cliente', setor: 'Indicadores', icon: 'fas fa-chart-area', rota: 'modules/indicadores/painel_cliente/indicadores.html', init: 'carregarDadosDashboard' },
    { id: 'indicadores_serrana', label: 'Indicadores Serrana', setor: 'Indicadores', icon: 'fas fa-chart-bar', rota: 'modules/indicadores/painel_serrana/indicadores_serrana.html', init: 'carregarDadosDashboardSerrana' },
    { id: 'cadastro_indicadores', label: 'Cadastro Indicadores', setor: 'Indicadores', icon: 'fas fa-list-alt', rota: 'modules/indicadores/configuracoes/cadastro_indicadores.html', init: 'initCadastroIndicadores' },

    // --- MÓDULO: MONITORAMENTO ---
    { id: 'visao_geral', label: 'Visão Geral (Analítico)', setor: 'Monitoramento', icon: 'fas fa-chart-pie', rota: 'modules/monitoramento/visao_geral/visao_geral.html', init: 'carregarDadosDashboardAnalitico' },
    { id: 'desempenho_grua', label: 'Desempenho de Gruas', setor: 'Monitoramento', icon: 'fas fa-truck-loading', rota: 'modules/monitoramento/desempenho_grua/desempenho_grua.html', init: 'initDesempenhoGrua' },
    { id: 'jornadas', label: 'Monitoramento de Jornadas', setor: 'Monitoramento', icon: 'fas fa-user-clock', rota: 'modules/monitoramento/jornadas/jornadas.html', init: 'initJornadas' },
    { id: 'historico_producao', label: 'Histórico de Produção', setor: 'Monitoramento', icon: 'fas fa-database', rota: 'modules/monitoramento/historico/historico.html', init: 'initHistoricoProducao' },
    { id: 'historico_jornadas', label: 'Histórico de Jornadas', setor: 'Monitoramento', icon: 'fas fa-history', rota: 'modules/monitoramento/historico_jornadas/historico_jornadas.html', init: 'initHistoricoJornadas' },
    { id: 'configuracoes_gerencial', label: 'Configurações de Metas', setor: 'Monitoramento', icon: 'fas fa-cogs', rota: 'modules/monitoramento/configuracoes/configuracoes_gerencial.html', init: 'inicializarConfiguracoesGerencial' },

    // --- MÓDULO: GERENCIAL ---
    { id: 'gerencial_entregaveis', label: 'Entregáveis', setor: 'Gerencial', icon: 'fas fa-briefcase', rota: 'modules/gerencial/entregaveis/entregaveis.html', init: 'initGerencialEntregaveis' },
    { id: 'producao_frota', label: 'Produção e Faturamento', setor: 'Gerencial', icon: 'fas fa-money-bill-wave', rota: 'modules/gerencial/producao_frota/producao_frota.html', init: 'initProducaoFrota' },
    { id: 'desempenho_frota', label: 'Desempenho da Frota', setor: 'Gerencial', icon: 'fas fa-truck-fast', rota: 'modules/gerencial/desempenho_frota/desempenho_frota.html', init: 'initDesempenhoFrota' },
    { id: 'evolucao_fazendas', label: 'Evolução das Fazendas', setor: 'Gerencial', icon: 'fas fa-seedling', rota: 'modules/gerencial/evolucao_fazendas/evolucao_fazendas.html', init: 'initEvolucaoFazendas' },
    { id: 'tarifador', label: 'Tarifador', setor: 'Gerencial', icon: 'fas fa-calculator', rota: 'modules/gerencial/tarifador/tarifador.html', init: 'initTarifador' },
    { id: 'configuracoes_gerenciais', label: 'Configurações Gerenciais', setor: 'Gerencial', icon: 'fas fa-cog', rota: 'modules/gerencial/configuracoes_gerenciais/configuracoes_gerenciais.html', init: 'initConfiguracoesGerenciais' },
    { id: 'sla', label: 'SLA', setor: 'Gerencial', icon: 'fas fa-chart-line', rota: 'modules/gerencial/sla/sla.html', init: 'initSLA' },
    { id: 'qdp_dif', label: 'QDP - DIF', setor: 'Gerencial', icon: 'fas fa-chart-bar', rota: 'modules/gerencial/qdp_dif/qdp_dif.html', init: 'initQdpDif' },
    { id: 'gerencial_perdas', label: 'Perdas', setor: 'Gerencial', icon: 'fas fa-hand-holding-usd', rota: 'modules/gerencial/perdas/perdas.html', init: 'initGerencialPerdas' },

    // --- MÓDULO: EXECUTIVO (EXCLUSIVO ADMIN / SUPERADMIN) ---
    { id: 'visao_executiva', label: 'Visão Executiva (Global)', setor: 'Executivo', icon: 'fas fa-globe-americas', rota: 'modules/executivo/visao_executiva/visao_executiva.html', init: 'initVisaoExecutiva' },
    { id: 'gerencial_reuniao_resultados', label: 'Reunião de Resultados', setor: 'Executivo', icon: 'fas fa-chalkboard-user', rota: 'modules/executivo/reuniao_resultados/reuniao_resultados.html', init: 'initGerencialReuniaoResultados' },

    // --- MÓDULO: TECNOLOGIA (EXCLUSIVO SUPERADMIN) ---
    { id: 'cadastro_os_classificacoes', label: 'Cadastros de Serviços', setor: 'Tecnologia', icon: 'fas fa-list', rota: 'modules/tecnologia/cadastros_servicos/classificacoes.html', init: 'renderizarCadastroClassificacoes' },
    { id: 'gestao_filiais', label: 'Gestão de Filiais', setor: 'Tecnologia', icon: 'fas fa-network-wired', rota: 'modules/tecnologia/gestao_filiais/gestao_filiais.html', init: 'renderizarGestaoFiliais' },
    { id: 'auditoria_logs', label: 'Auditoria de Sistema', setor: 'Tecnologia', icon: 'fas fa-shield-alt', rota: 'modules/tecnologia/auditoria_logs/auditoria_logs.html', init: 'renderizarAuditoriaLogs' },

    // --- MÓDULO UNIFICADO DE CONFIGURAÇÕES ---
    {
        id: 'gestao_usuarios',
        label: 'Usuários & Acessos',
        setor: 'Configurações',
        icon: 'fas fa-users-cog',
        rota: 'modules/configuracoes/gestao_usuarios.html',
        init: () => { if (typeof window.initHubUsuariosAcessos === 'function') window.initHubUsuariosAcessos('usuarios'); }
    }
];

// Rotas auxiliares (aliases que não aparecem como item duplicado no menu)
window.ROTAS_EXTRAS = {
    gestao_acessos: {
        rota: 'modules/configuracoes/gestao_usuarios.html',
        init: () => { if (typeof window.initHubUsuariosAcessos === 'function') window.initHubUsuariosAcessos('acessos'); }
    }
};

// Compatibilidade caso algum módulo consulte window.ROTAS diretamente
window.ROTAS = window.MAPA_MENUS.reduce((acc, item) => {
    acc[item.id] = item.rota;
    return acc;
}, {});
Object.keys(window.ROTAS_EXTRAS).forEach(key => {
    window.ROTAS[key] = window.ROTAS_EXTRAS[key].rota;
});

window.getIconSetor = function(setor) {
    const icones = {
        'Logística': 'fas fa-truck',
        'Gestão de Frotas': 'fas fa-truck-moving',
        'Campo': 'fas fa-tractor',
        'Manutenção': 'fas fa-tools',
        'Almoxarifado': 'fas fa-boxes',
        'Suprimentos': 'fas fa-shopping-cart',
        'RH': 'fas fa-users',
        'Controladoria': 'fas fa-sitemap',
        'Indicadores': 'fas fa-chart-line',
        'Monitoramento': 'fas fa-desktop',
        'Gerencial': 'fas fa-briefcase',
        'Executivo': 'fas fa-user-tie',
        'Tecnologia': 'fas fa-microchip',
        'Global': 'fas fa-globe',
        'Configurações': 'fas fa-cog',
        'SSMA': 'fas fa-hard-hat'
    };
    return icones[setor] || 'fas fa-folder';
};