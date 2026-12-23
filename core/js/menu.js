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
    { id: 'comboio_abastecimento', label: 'Abastecimento Comboio', setor: 'Logística', icon: 'fas fa-gas-pump' },

    // --- MÓDULO: GESTÃO DE FROTAS ---
    { id: 'frota_cadastros', label: 'Cadastros e Documentos', setor: 'Gestão de Frotas', icon: 'fas fa-folder-open' },
    { id: 'frota_licencas', label: 'Licenças', setor: 'Gestão de Frotas', icon: 'fas fa-id-card' },
    { id: 'frota_combinacoes_aet', label: 'Combinações AET', setor: 'Gestão de Frotas', icon: 'fas fa-link' },
    { id: 'frota_engate_desengate', label: 'Engate e Desengates', setor: 'Gestão de Frotas', icon: 'fas fa-exchange-alt' },
    { id: 'frota_controle_multas', label: 'Controle de Multas', setor: 'Gestão de Frotas', icon: 'fas fa-file-invoice-dollar' },
    { id: 'frota_gestao_multas', label: 'Gestão de Multas', setor: 'Gestão de Frotas', icon: 'fas fa-hand-holding-usd' },
    { id: 'frota_leves', label: 'Frotas Leves (Portaria/Bordo)', setor: 'Gestão de Frotas', icon: 'fas fa-car-side' },

    // --- MÓDULO: CAMPO ---
    { id: 'campo_controle_baterias', label: 'Controle de Baterias', setor: 'Campo', icon: 'fas fa-car-battery' },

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
    { id: 'ssma_controle_epis', label: "Controle de EPI's", setor: 'SSMA', icon: 'fas fa-shield-alt' },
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
    { id: 'rh_cargos', label: 'Cargos e Salários', setor: 'RH', icon: 'fas fa-briefcase' },
    { id: 'rh_advertencias', label: 'Advertências & Matriz', setor: 'RH', icon: 'fas fa-gavel' },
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

    { id: 'gerencial_entregaveis', label: 'Entregáveis', setor: 'Gerencial', icon: 'fas fa-briefcase' },
    { id: 'producao_frota', label: 'Produção e Faturamento', setor: 'Gerencial', icon: 'fas fa-money-bill-wave' },
    { id: 'desempenho_frota', label: 'Desempenho da Frota', setor: 'Gerencial', icon: 'fas fa-truck-fast' },
    { id: 'evolucao_fazendas', label: 'Evolução das Fazendas', setor: 'Gerencial', icon: 'fas fa-seedling' },
    { id: 'tarifador', label: 'Tarifador', setor: 'Gerencial', icon: 'fas fa-calculator' },
    { id: 'configuracoes_gerenciais', label: 'Configurações Gerenciais', setor: 'Gerencial', icon: 'fas fa-cog' },
    { id: 'sla', label: 'SLA', setor: 'Gerencial', icon: 'fas fa-chart-line' },
    { id: 'qdp_dif', label: 'QDP - DIF', setor: 'Gerencial', icon: 'fas fa-chart-bar' },
    { id: 'gerencial_perdas', label: 'Perdas', setor: 'Gerencial', icon: 'fas fa-hand-holding-usd' },

    // --- MÓDULO: EXECUTIVO (EXCLUSIVO ADMIN / SUPERADMIN) ---
    { id: 'visao_executiva', label: 'Visão Executiva (Global)', setor: 'Executivo', icon: 'fas fa-globe-americas' },
    { id: 'gerencial_reuniao_resultados', label: 'Reunião de Resultados', setor: 'Executivo', icon: 'fas fa-chalkboard-user' },

    // --- MÓDULO: TECNOLOGIA (EXCLUSIVO SUPERADMIN) ---
    { id: 'cadastro_os_classificacoes', label: 'Cadastros de Serviços', setor: 'Tecnologia', icon: 'fas fa-list' },
    { id: 'gestao_filiais', label: 'Gestão de Filiais', setor: 'Tecnologia', icon: 'fas fa-network-wired' },
    { id: 'auditoria_logs', label: 'Auditoria de Sistema', setor: 'Tecnologia', icon: 'fas fa-shield-alt' },

    // --- MÓDULO UNIFICADO DE CONFIGURAÇÕES ---
    { id: 'gestao_usuarios', label: 'Usuários & Acessos', setor: 'Configurações', icon: 'fas fa-users-cog' }
];

const MAX_SETORES_VISIVEIS = 12;
const ATALHOS_HOME_PREFERIDOS = ['escala', 'os', 'frota_cadastros', 'almoxarifado', 'rh_colaboradores', 'ssma_painel'];

const pageCache = {};
window.__menusPermitidosAtual = [];
window.__paginaAtualSGC = 'home';

const ROTAS = {
    'escala': 'modules/logistica/escala/escala.html',
    'troca_turno': 'modules/logistica/troca_turno/troca_turno.html',
    'controle_perdas': 'modules/logistica/controle_perdas/controle_perdas.html',
    'alocacao': 'modules/logistica/alocacao/alocacao.html',
    'alocacao_frota': 'modules/logistica/alocacao_frota/alocacao_frota.html',
    'caminhoes': 'modules/manutencao/caminhoes/caminhoes.html',
    'documentos_frota': 'modules/logistica/documentos_frota/documentos_frota.html',
    'comboio_abastecimento': 'modules/logistica/comboio_abastecimento/comboio_abastecimento.html',

    // --- ROTAS: CAMPO ---
    'campo_controle_baterias': 'modules/campo/controle_baterias/controle_baterias.html',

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
    'rh_cargos': 'modules/rh/cargos/cargos.html',
    'rh_advertencias': 'modules/rh/advertencias/advertencias.html',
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

    'gerencial_entregaveis': 'modules/gerencial/entregaveis/entregaveis.html',
    'producao_frota': 'modules/gerencial/producao_frota/producao_frota.html',
    'desempenho_frota': 'modules/gerencial/desempenho_frota/desempenho_frota.html',
    'evolucao_fazendas': 'modules/gerencial/evolucao_fazendas/evolucao_fazendas.html',
    'tarifador': 'modules/gerencial/tarifador/tarifador.html',
    'configuracoes_gerenciais': 'modules/gerencial/configuracoes_gerenciais/configuracoes_gerenciais.html',
    'sla': 'modules/gerencial/sla/sla.html',
    'qdp_dif': 'modules/gerencial/qdp_dif/qdp_dif.html',
    'gerencial_perdas': 'modules/gerencial/perdas/perdas.html',

    // --- ROTAS: EXECUTIVO ---
    'visao_executiva': 'modules/executivo/visao_executiva/visao_executiva.html',
    'gerencial_reuniao_resultados': 'modules/executivo/reuniao_resultados/reuniao_resultados.html',

    'jornadas': 'modules/monitoramento/jornadas/jornadas.html',
    'historico_producao': 'modules/monitoramento/historico/historico.html',
    'historico_jornadas': 'modules/monitoramento/historico_jornadas/historico_jornadas.html',
    'configuracoes_gerencial': 'modules/monitoramento/configuracoes/configuracoes_gerencial.html',
    'cadastro_up': 'modules/monitoramento/cadastro_up/cadastro_up.html',

    // --- ROTAS: CONFIGURAÇÕES (HUB UNIFICADO) ---
    'gestao_usuarios': 'modules/configuracoes/gestao_usuarios.html',
    'gestao_acessos': 'modules/configuracoes/gestao_usuarios.html',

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
    'frota_controle_multas': 'modules/gestao_frotas/controle_multas/controle_multas.html',
    'frota_gestao_multas': 'modules/gestao_frotas/controle_multas/gestao_multas.html',
    'frota_leves': 'modules/gestao_frotas/frotas_leves/frotas_leves.html'
};

const VERSAO_SISTEMA = "1.0.47";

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
// AUXILIARES DE UI & SKELETON LOADING
// =================================================================
function normalizarTextoBusca(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

function fecharGavetaMobile() {
    const menu = document.getElementById('menu-container');
    const overlay = document.getElementById('menuOverlay');
    if (menu) menu.classList.remove('menu-aberto');
    if (overlay) overlay.classList.remove('ativo');
}

function fecharTodosMenusAbertos() {
    document.querySelectorAll('.nav-dropdown.open').forEach(el => el.classList.remove('open'));
    document.querySelectorAll('.dropdown-menu.show, .mega-more-menu.show').forEach(el => el.classList.remove('show'));
}

function gerarSkeletonModulo() {
    return `
        <div class="sgc-skeleton-wrapper">
            <div class="sk-bar sk-title"></div>
            <div class="sk-cards-row">
                <div class="sk-card"></div>
                <div class="sk-card"></div>
                <div class="sk-card"></div>
                <div class="sk-card"></div>
            </div>
            <div class="sk-panel">
                <div class="sk-bar sk-row"></div>
                <div class="sk-bar sk-row"></div>
                <div class="sk-bar sk-row"></div>
                <div class="sk-bar sk-row short"></div>
            </div>
        </div>
    `;
}

// =================================================================
// CENTRAL DE ALERTAS (SINO NO CABEÇALHO)
// =================================================================
window.toggleTopAlerts = function(event) {
    event.stopPropagation();
    fecharTodosMenusAbertos();
    if (typeof window.fecharTopSettings === 'function') window.fecharTopSettings();

    const menu = document.getElementById('topAlertsMenu');
    const btn = event.currentTarget;
    if (menu) {
        menu.classList.toggle('show');
        btn.classList.toggle('active', menu.classList.contains('show'));
    }
};

window.fecharTopAlerts = function() {
    const menu = document.getElementById('topAlertsMenu');
    const btn = document.querySelector('.btn-top-alerts');
    if (menu) menu.classList.remove('show');
    if (btn) btn.classList.remove('active');
};

window.__aniversariantesHojeCache = [];

window.aoClicarAlertaAniversariantes = function() {
    window.fecharTopAlerts();
    const permitidosIds = new Set((window.__menusPermitidosAtual || []).map(m => m.id));
    if (permitidosIds.has('rh_colaboradores')) {
        window.navegarPara('rh_colaboradores');
        return;
    }

    const lista = window.__aniversariantesHojeCache || [];
    if (lista.length > 0) {
        const texto = lista.map(c => c.funcao ? `${c.nome} (${c.funcao})` : c.nome).join(' • ');
        if (typeof window.mostrarToast === 'function') {
            window.mostrarToast(`Aniversariantes de hoje: ${texto}`, 'info', 6000);
        } else {
            alert(`Aniversariantes de hoje:\n\n${lista.map(c => `• ${c.nome}${c.funcao ? ' - ' + c.funcao : ''}`).join('\n')}`);
        }
    }
};

window.carregarAlertasSistema = async function(mostrarFeedback = false) {
    const badge = document.getElementById('topAlertsBadge');
    const listEl = document.getElementById('topAlertsList');
    if (!badge || !listEl) return;

    const btnRefresh = document.querySelector('.btn-refresh-alerts i');
    if (btnRefresh) btnRefresh.classList.add('fa-spin');

    const permitidosIds = new Set((window.__menusPermitidosAtual || []).map(m => m.id));
    const alertas = [];

    try {
        // 1. Aniversariantes do Dia (usa db.getColaboradores para respeitar tabela e filial)
        if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
            try {
                const colabsAniv = await db.getColaboradores();
                const hoje = new Date();
                const diaHoje = String(hoje.getDate()).padStart(2, '0');
                const mesHoje = String(hoje.getMonth() + 1).padStart(2, '0');

                const aniversariantes = (colabsAniv || [])
                    .filter(c => {
                        const st = String(c.status || 'Ativo').trim().toLowerCase();
                        if (st === 'inativo' || st === 'desligado') return false;
                        if (!c.data_nascimento) return false;

                        const raw = String(c.data_nascimento).trim();
                        let dia = '', mes = '';

                        if (raw.includes('-')) {
                            const partes = raw.slice(0, 10).split('-');
                            mes = partes[1];
                            dia = partes[2];
                        } else if (raw.includes('/')) {
                            const partes = raw.slice(0, 10).split('/');
                            dia = partes[0];
                            mes = partes[1];
                        }

                        return dia === diaHoje && mes === mesHoje;
                    })
                    .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

                window.__aniversariantesHojeCache = aniversariantes;

                if (aniversariantes.length === 1) {
                    const aniv = aniversariantes[0];
                    alertas.push({
                        tipo: 'birthday',
                        icon: 'fas fa-birthday-cake',
                        titulo: `Aniversariante: ${aniv.nome}`,
                        subtitulo: aniv.funcao ? `${aniv.funcao} • Parabéns pelo seu dia!` : 'Parabéns pelo seu dia!',
                        onClick: 'aoClicarAlertaAniversariantes()'
                    });
                } else if (aniversariantes.length > 1) {
                    const nomes = aniversariantes.map(c => c.nome).join(', ');
                    const resumoNomes = nomes.length > 70 ? nomes.slice(0, 67) + '...' : nomes;
                    alertas.push({
                        tipo: 'birthday',
                        icon: 'fas fa-birthday-cake',
                        titulo: `${aniversariantes.length} aniversariantes hoje!`,
                        subtitulo: resumoNomes,
                        onClick: 'aoClicarAlertaAniversariantes()'
                    });
                }
            } catch (e) {
                console.warn('[Alertas] Erro ao buscar aniversariantes:', e);
            }
        }

        // 2. Alerta de Licenças AET vencidas ou vencendo em 15 dias
        if (permitidosIds.has('frota_licencas') && typeof db !== 'undefined' && typeof db.getAets === 'function') {
            try {
                const aets = await db.getAets();
                const hoje = new Date();
                hoje.setHours(0, 0, 0, 0);
                let vencidas = 0;
                let vencendo = 0;

                (aets || []).forEach(a => {
                    const dataVal = a.data_validade || a.validade || a.vencimento;
                    if (!dataVal) return;
                    const dt = new Date(String(dataVal).slice(0, 10) + 'T00:00:00');
                    if (isNaN(dt.getTime())) return;
                    const diffDias = Math.ceil((dt - hoje) / (1000 * 60 * 60 * 24));
                    if (diffDias < 0) vencidas++;
                    else if (diffDias <= 15) vencendo++;
                });

                if (vencidas > 0) {
                    alertas.push({
                        tipo: 'danger',
                        icon: 'fas fa-id-card',
                        titulo: `${vencidas} licença(s) AET vencida(s)`,
                        subtitulo: 'Clique para verificar em Gestão de Frotas › Licenças',
                        rota: 'frota_licencas'
                    });
                }
                if (vencendo > 0) {
                    alertas.push({
                        tipo: 'warning',
                        icon: 'fas fa-clock',
                        titulo: `${vencendo} licença(s) AET vencem em até 15 dias`,
                        subtitulo: 'Providencie a renovação preventiva',
                        rota: 'frota_licencas'
                    });
                }
            } catch (e) { /* silencioso */ }
        }

        // 3. Alerta de Estoque Mínimo no Almoxarifado
        if (permitidosIds.has('almoxarifado') && typeof db !== 'undefined' && typeof db.getPecas === 'function') {
            try {
                const pecas = await db.getPecas();
                const criticas = (pecas || []).filter(p => {
                    const qtd = parseFloat(p.quantidade || 0);
                    const min = parseFloat(p.estoque_minimo || 0);
                    return min > 0 && qtd <= min;
                });

                if (criticas.length > 0) {
                    alertas.push({
                        tipo: 'warning',
                        icon: 'fas fa-boxes',
                        titulo: `${criticas.length} item(ns) no estoque mínimo`,
                        subtitulo: 'Clique para abrir o Almoxarifado',
                        rota: 'almoxarifado'
                    });
                }
            } catch (e) { /* silencioso */ }
        }

        if (alertas.length > 0) {
            badge.textContent = alertas.length > 9 ? '9+' : String(alertas.length);
            badge.style.display = 'flex';
            listEl.innerHTML = alertas.map(a => {
                const acaoClique = a.onClick ? a.onClick : `fecharTopAlerts(); navegarPara('${a.rota}');`;
                const estiloIcone = a.tipo === 'birthday'
                    ? 'style="background: rgba(236, 72, 153, 0.16); color: #f472b6;"'
                    : '';
                return `
                    <button class="top-alert-item alert-${a.tipo}" onclick="${acaoClique}">
                        <div class="alert-item-icon" ${estiloIcone}><i class="${a.icon}"></i></div>
                        <div class="alert-item-body">
                            <strong>${a.titulo}</strong>
                            <span>${a.subtitulo}</span>
                        </div>
                    </button>
                `;
            }).join('');
        } else {
            badge.style.display = 'none';
            listEl.innerHTML = `
                <div class="alert-empty">
                    <i class="fas fa-check-circle"></i>
                    <span>Nenhuma pendência crítica no momento.</span>
                </div>
            `;
        }

        if (mostrarFeedback && typeof window.mostrarToast === 'function') {
            window.mostrarToast('Central de alertas atualizada.', 'info', 2000);
        }
    } finally {
        if (btnRefresh) btnRefresh.classList.remove('fa-spin');
    }
};

// =================================================================
// RENDERIZAÇÃO DO MENU HORIZONTAL (1 LINHA + BOTÃO "MAIS")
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
        meusMenus = [...permissoesAtuais[cargoKey]];
    } else if (permissoesAtuais[userRole]) {
        meusMenus = [...permissoesAtuais[userRole]];
    }

    if (userKey && permissoesAtuais[userKey] && !permissoesAtuais[userKey].includes('__RESET__')) {
        meusMenus = [...permissoesAtuais[userKey]];
    }

    const isSuperAdmin = (currentUser && currentUser.role === 'SuperAdmin');
    const isGlobalAdmin = (currentUser && (currentUser.role === 'SuperAdmin' || currentUser.filial_id === null || currentUser.is_global_session === true));
    const isAdmin = isGlobalAdmin || userRole === 'Admin';

    if (isAdmin) {
        if (!meusMenus.includes('tarifador')) meusMenus.push('tarifador');
        if (!meusMenus.includes('sla')) meusMenus.push('sla');
    }

    const usuarioPodeVerMenu = (menu) => {
        if (menu.setor === 'Tecnologia') return isSuperAdmin;
        if (menu.setor === 'Executivo') return isAdmin;
        if (menu.id === 'gestao_usuarios') {
            return meusMenus.includes('gestao_usuarios') || meusMenus.includes('gestao_acessos') || isAdmin;
        }
        return meusMenus.includes(menu.id) || isAdmin;
    };

    window.__menusPermitidosAtual = window.MAPA_MENUS.filter(usuarioPodeVerMenu);

    // =========================================================
    // 1. CONFIGURAÇÕES + TECNOLOGIA NA ENGRENAGEM DO TOPO
    // =========================================================
    let topSettingsHtml = '';
    let hasTopSettings = false;
    const setoresTopo = isSuperAdmin ? ['Configurações', 'Tecnologia'] : ['Configurações'];

    setoresTopo.forEach(setor => {
        const menusDoSetor = window.MAPA_MENUS.filter(m => m.setor === setor && usuarioPodeVerMenu(m));
        if (menusDoSetor.length > 0) {
            hasTopSettings = true;
            topSettingsHtml += `<div class="top-settings-header">${setor}</div>`;
            menusDoSetor.forEach(menu => {
                topSettingsHtml += `
                    <button class="top-settings-item" data-menu-id="${menu.id}" onclick="navegarPara('${menu.id}', this); fecharTopSettings();">
                        <i class="${menu.icon}"></i>
                        <span>${menu.label}</span>
                    </button>
                `;
            });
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
    // 2. BARRA HORIZONTAL SÓBRIA (SETORES REAIS + "MAIS")
    // =========================================================
    const todosSetores = [...new Set(window.MAPA_MENUS.map(m => m.setor))]
        .filter(s => s !== 'Configurações' && s !== 'Tecnologia')
        .map(setor => ({
            setor,
            itens: window.MAPA_MENUS.filter(m => m.setor === setor && usuarioPodeVerMenu(m))
        }))
        .filter(grupo => grupo.itens.length > 0);

    const setoresPrincipais = todosSetores.slice(0, MAX_SETORES_VISIVEIS);
    const setoresExtras = todosSetores.slice(MAX_SETORES_VISIVEIS);

    let navHtml = '<nav class="main-nav" aria-label="Navegação Principal">';
    navHtml += '<div class="nav-left-group">';

    setoresPrincipais.forEach(grupo => {
        const nomeCurto = grupo.setor === 'Gestão de Frotas' ? 'Frotas' : grupo.setor;
        navHtml += `
            <div class="nav-dropdown">
                <button class="nav-item dropdown-toggle" onclick="toggleDropdown(event)">
                    <i class="${window.getIconSetor(grupo.setor)}"></i>
                    <span>${nomeCurto}</span>
                    <i class="fas fa-chevron-down nav-chevron"></i>
                </button>
                <div class="dropdown-menu">
        `;
        grupo.itens.forEach(menu => {
            navHtml += `
                <button class="dropdown-item" data-menu-id="${menu.id}" onclick="navegarPara('${menu.id}', this)">
                    <i class="${menu.icon}"></i>
                    <span>${menu.label}</span>
                </button>
            `;
        });
        navHtml += `</div></div>`;
    });

    if (setoresExtras.length > 0) {
        const colsClass = setoresExtras.length === 1
            ? 'more-cols-1'
            : (setoresExtras.length === 2 ? 'more-cols-2' : 'more-cols-3');

        navHtml += `
            <div class="nav-dropdown nav-more-dropdown">
                <button class="nav-item dropdown-toggle" onclick="toggleDropdown(event)">
                    <i class="fas fa-ellipsis-h"></i>
                    <span>Mais</span>
                    <i class="fas fa-chevron-down nav-chevron"></i>
                </button>
                <div class="dropdown-menu mega-more-menu ${colsClass}">
                    <div class="mega-more-grid">
        `;

        setoresExtras.forEach(grupo => {
            navHtml += `
                <div class="mega-more-col">
                    <div class="mega-more-title">
                        <i class="${window.getIconSetor(grupo.setor)}"></i>
                        <span>${grupo.setor}</span>
                    </div>
            `;
            grupo.itens.forEach(menu => {
                navHtml += `
                    <button class="dropdown-item" data-menu-id="${menu.id}" onclick="navegarPara('${menu.id}', this)">
                        <i class="${menu.icon}"></i>
                        <span>${menu.label}</span>
                    </button>
                `;
            });
            navHtml += `</div>`;
        });

        navHtml += `</div></div></div>`;
    }

    navHtml += '</div>';

    navHtml += `
        <div class="nav-right-group">
            <button class="btn-quick-search" onclick="abrirBuscaRapida()" title="Buscar módulo ou tela (Ctrl + K)">
                <i class="fas fa-search"></i>
                <span class="qs-text">Buscar...</span>
                <kbd class="qs-kbd">Ctrl K</kbd>
            </button>
        </div>
    `;

    navHtml += '</nav>';
    container.innerHTML = navHtml;

    const headerLeftBrand = document.querySelector('.header-left .header-titles');
    const headerLeftLogo = document.querySelector('.header-left .ccol-logo-modern');
    [headerLeftBrand, headerLeftLogo].forEach(el => {
        if (el && !el.dataset.homeBound) {
            el.style.cursor = 'pointer';
            el.title = 'Voltar para a Tela Inicial';
            el.addEventListener('click', () => window.renderizarTelaInicial());
            el.dataset.homeBound = '1';
        }
    });

    garantirModalBuscaRapida();

    setTimeout(() => {
        window.renderizarTelaInicial();
        window.carregarAlertasSistema(false);
    }, 80);
};

// =================================================================
// TELA INICIAL LIMPA E EXECUTIVA
// =================================================================
window.renderizarTelaInicial = function() {
    if (typeof window.destruirRelatorioGerencial === 'function') {
        window.destruirRelatorioGerencial();
    }
    if (typeof window.sairModoTV === 'function') {
        window.sairModoTV();
    }

    window.__paginaAtualSGC = 'home';
    fecharTodosMenusAbertos();
    fecharGavetaMobile();

    document.querySelectorAll('.nav-item, .dropdown-item, .top-settings-item').forEach(el => el.classList.remove('active'));

    const mainContent = document.getElementById('conteudo-principal');
    if (!mainContent) return;

    let nomeUsuario = 'Colaborador';
    if (typeof currentUser !== 'undefined' && currentUser && currentUser.username) {
        nomeUsuario = currentUser.username.split('.')[0];
        nomeUsuario = nomeUsuario.charAt(0).toUpperCase() + nomeUsuario.slice(1).toLowerCase();
    }

    const filialNome = (typeof currentUser !== 'undefined' && currentUser && currentUser.filiais && currentUser.filiais.nome)
        ? currentUser.filiais.nome
        : 'Visão Corporativa';

    const hora = new Date().getHours();
    const saudacao = hora < 12 ? 'Bom dia' : (hora < 18 ? 'Boa tarde' : 'Boa noite');

    const permitidos = window.__menusPermitidosAtual || [];
    let atalhos = ATALHOS_HOME_PREFERIDOS
        .map(id => permitidos.find(m => m.id === id))
        .filter(Boolean);

    if (atalhos.length === 0) {
        atalhos = permitidos.slice(0, 6);
    }

    const atalhosHtml = atalhos.map(menu => `
        <button class="home-shortcut-pill" onclick="navegarPara('${menu.id}')">
            <i class="${menu.icon}"></i>
            <span>${menu.label}</span>
        </button>
    `).join('');

    mainContent.innerHTML = `
        <div class="home-clean-wrapper">
            <div class="home-clean-card">
                <img src="assets/logo.png" alt="Serranalog Florestal" class="home-clean-logo" onerror="this.style.display='none'">
                <span class="home-clean-branch">
                    <i class="fas fa-building"></i> ${filialNome}
                </span>
                <h2>${saudacao}, <span>${nomeUsuario}</span></h2>
                <p class="home-clean-subtitle">
                    Selecione um módulo no menu acima ou use o atalho <kbd>Ctrl + K</kbd> para ir direto à tela desejada.
                </p>

                ${atalhosHtml ? `
                    <div class="home-shortcuts-section">
                        <span class="home-shortcuts-label">Acesso rápido</span>
                        <div class="home-shortcuts-grid">
                            ${atalhosHtml}
                        </div>
                    </div>
                ` : ''}
            </div>
        </div>
    `;
};

// =================================================================
// INTERAÇÕES DO MENU HORIZONTAL
// =================================================================
window.getIconSetor = function(setor) {
    const icones = {
        'Logística': 'fas fa-truck',
        'Gestão de Frotas': 'fas fa-truck-moving',
        'Campo': 'fas fa-tractor',
        'Manutenção': 'fas fa-tools',
        'Almoxarifado': 'fas fa-boxes',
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

window.toggleDropdown = function(event) {
    event.stopPropagation();
    window.fecharTopAlerts();
    window.fecharTopSettings();

    const dropdownEl = event.currentTarget.closest('.nav-dropdown');
    if (!dropdownEl) return;

    const jaAberto = dropdownEl.classList.contains('open');
    fecharTodosMenusAbertos();

    if (!jaAberto) {
        dropdownEl.classList.add('open');
        const menu = dropdownEl.querySelector('.dropdown-menu');
        if (menu) menu.classList.add('show');
    }
};

window.fecharDropdown = function(dropdownElement) {
    if (!dropdownElement) return;
    dropdownElement.classList.remove('open');
    const menu = dropdownElement.querySelector('.dropdown-menu');
    if (menu) menu.classList.remove('show');
};

// =================================================================
// BUSCA GLOBAL RÁPIDA (CTRL + K)
// =================================================================
let __qsIndexSelecionado = 0;
let __qsResultadosAtuais = [];

function garantirModalBuscaRapida() {
    if (document.getElementById('sgcQuickSearchModal')) return;

    const modalHtml = `
        <div id="sgcQuickSearchModal" class="qs-modal-overlay" onclick="if(event.target === this) fecharBuscaRapida()">
            <div class="qs-modal-box" role="dialog" aria-modal="true" aria-label="Busca rápida de módulos">
                <div class="qs-input-wrap">
                    <i class="fas fa-search"></i>
                    <input type="text" id="sgcQuickSearchInput" placeholder="Digite o nome da tela ou setor (ex: Escala, O.S., AET, Estoque)..." autocomplete="off">
                    <button class="qs-close-btn" onclick="fecharBuscaRapida()" title="Fechar (Esc)">ESC</button>
                </div>
                <div id="sgcQuickSearchList" class="qs-results-list"></div>
                <div class="qs-footer">
                    <span><kbd>↑</kbd> <kbd>↓</kbd> navegar</span>
                    <span><kbd>Enter</kbd> abrir</span>
                    <span><kbd>Esc</kbd> fechar</span>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHtml);

    const input = document.getElementById('sgcQuickSearchInput');
    if (input) {
        input.addEventListener('input', () => renderizarResultadosBusca(input.value));
        input.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (__qsResultadosAtuais.length > 0) {
                    __qsIndexSelecionado = (__qsIndexSelecionado + 1) % __qsResultadosAtuais.length;
                    atualizarDestaqueBusca();
                }
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (__qsResultadosAtuais.length > 0) {
                    __qsIndexSelecionado = (__qsIndexSelecionado - 1 + __qsResultadosAtuais.length) % __qsResultadosAtuais.length;
                    atualizarDestaqueBusca();
                }
            } else if (e.key === 'Enter') {
                e.preventDefault();
                const escolhido = __qsResultadosAtuais[__qsIndexSelecionado];
                if (escolhido) {
                    fecharBuscaRapida();
                    window.navegarPara(escolhido.id);
                }
            } else if (e.key === 'Escape') {
                e.preventDefault();
                fecharBuscaRapida();
            }
        });
    }
}

window.abrirBuscaRapida = function() {
    garantirModalBuscaRapida();
    fecharTodosMenusAbertos();
    window.fecharTopAlerts();
    window.fecharTopSettings();
    fecharGavetaMobile();

    const modal = document.getElementById('sgcQuickSearchModal');
    const input = document.getElementById('sgcQuickSearchInput');
    if (modal && input) {
        modal.classList.add('show');
        input.value = '';
        renderizarResultadosBusca('');
        setTimeout(() => input.focus(), 40);
    }
};

window.fecharBuscaRapida = function() {
    const modal = document.getElementById('sgcQuickSearchModal');
    if (modal) modal.classList.remove('show');
};

function renderizarResultadosBusca(termo) {
    const listEl = document.getElementById('sgcQuickSearchList');
    if (!listEl) return;

    const q = normalizarTextoBusca(termo).trim();
    const base = window.__menusPermitidosAtual || [];

    __qsResultadosAtuais = q
        ? base.filter(m =>
            normalizarTextoBusca(m.label).includes(q) ||
            normalizarTextoBusca(m.setor).includes(q) ||
            normalizarTextoBusca(m.id).includes(q)
        )
        : base.slice(0, 12);

    __qsIndexSelecionado = 0;

    if (__qsResultadosAtuais.length === 0) {
        listEl.innerHTML = `
            <div class="qs-empty">
                <i class="fas fa-search"></i>
                <p>Nenhuma tela encontrada para "<strong>${termo}</strong>"</p>
            </div>
        `;
        return;
    }

    listEl.innerHTML = __qsResultadosAtuais.map((item, idx) => `
        <button class="qs-result-item ${idx === 0 ? 'selected' : ''}" data-qs-idx="${idx}" onclick="fecharBuscaRapida(); navegarPara('${item.id}');">
            <div class="qs-item-left">
                <i class="${item.icon}"></i>
                <span class="qs-item-label">${item.label}</span>
            </div>
            <span class="qs-item-setor">${item.setor}</span>
        </button>
    `).join('');
}

function atualizarDestaqueBusca() {
    const itens = document.querySelectorAll('#sgcQuickSearchList .qs-result-item');
    itens.forEach((el, idx) => {
        el.classList.toggle('selected', idx === __qsIndexSelecionado);
        if (idx === __qsIndexSelecionado) {
            el.scrollIntoView({ block: 'nearest' });
        }
    });
}

document.addEventListener('keydown', function(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const modal = document.getElementById('sgcQuickSearchModal');
        if (modal && modal.classList.contains('show')) {
            window.fecharBuscaRapida();
        } else {
            window.abrirBuscaRapida();
        }
    } else if (e.key === 'Escape') {
        fecharTodosMenusAbertos();
        window.fecharTopAlerts();
        window.fecharTopSettings();
        window.fecharBuscaRapida();
    }
});

document.addEventListener('click', function(e) {
    if (!e.target.closest('#topSettingsContainer')) {
        window.fecharTopSettings();
    }
    if (!e.target.closest('#topAlertsContainer')) {
        window.fecharTopAlerts();
    }
    if (!e.target.closest('.nav-dropdown')) {
        fecharTodosMenusAbertos();
    }
});

// =========================================================
// FUNÇÕES DO MENU DE CONFIGURAÇÕES (ENGRENAGEM)
// =========================================================
window.toggleTopSettings = function(event) {
    event.stopPropagation();
    fecharTodosMenusAbertos();
    window.fecharTopAlerts();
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

// =========================================================
// NAVEGAÇÃO PRINCIPAL ENTRE MÓDULOS
// =========================================================
window.navegarPara = async function(pagina, elementoClicado) {
    const menuDestino = window.MAPA_MENUS.find(m => m.id === pagina);
    if (menuDestino && menuDestino.setor === 'Tecnologia') {
        const isSuperAdmin = (typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'SuperAdmin');
        if (!isSuperAdmin) {
            if (typeof window.mostrarToast === 'function') {
                window.mostrarToast('Acesso restrito apenas para usuários SuperAdmin.', 'error');
            } else {
                alert('Acesso restrito apenas para usuários SuperAdmin.');
            }
            return;
        }
    }

    if (menuDestino && menuDestino.setor === 'Executivo') {
        const isAdminOuSuper = (
            typeof currentUser !== 'undefined' &&
            currentUser &&
            (currentUser.role === 'SuperAdmin' || currentUser.role === 'Admin' || currentUser.filial_id === null || currentUser.is_global_session === true)
        );
        if (!isAdminOuSuper) {
            if (typeof window.mostrarToast === 'function') {
                window.mostrarToast('Acesso restrito apenas para Administradores e SuperAdmin.', 'error');
            } else {
                alert('Acesso restrito apenas para Administradores e SuperAdmin.');
            }
            return;
        }
    }

    if (typeof window.destruirRelatorioGerencial === 'function') {
        window.destruirRelatorioGerencial();
    }

    window.__paginaAtualSGC = pagina;
    fecharTodosMenusAbertos();
    window.fecharTopAlerts();
    fecharGavetaMobile();

    document.querySelectorAll('.nav-item, .dropdown-item, .top-settings-item').forEach(el => el.classList.remove('active'));

    const alvoMenu = elementoClicado || document.querySelector(`[data-menu-id="${pagina}"]`);
    if (alvoMenu) {
        alvoMenu.classList.add('active');
        const dropdown = alvoMenu.closest('.nav-dropdown');
        if (dropdown) {
            const toggle = dropdown.querySelector('.dropdown-toggle');
            if (toggle) toggle.classList.add('active');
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
            mainContent.innerHTML = gerarSkeletonModulo();

            const caminhoArquivo = ROTAS[pagina];
            if (!caminhoArquivo) throw new Error('Rota não definida para o módulo: ' + pagina);
            const response = await fetch(`${caminhoArquivo}?v=${VERSAO_SISTEMA}`);
            if (!response.ok) throw new Error('Página não encontrada');
            pageCache[pagina] = await response.text();
        }

        const breadcrumbHtml = (menuDestino && pagina !== 'painel_tv')
            ? `<div class="page-breadcrumb-bar">
                    <button class="pbc-home" onclick="renderizarTelaInicial()" title="Voltar para o Início">
                        <i class="fas fa-home"></i> Início
                    </button>
                    <i class="fas fa-chevron-right pbc-sep"></i>
                    <span class="pbc-setor">${menuDestino.setor}</span>
                    <i class="fas fa-chevron-right pbc-sep"></i>
                    <span class="pbc-atual">${menuDestino.label}</span>
               </div>`
            : '';

        mainContent.innerHTML = breadcrumbHtml + pageCache[pagina];
        mainContent.scrollTop = 0;

        if (pagina === 'gestao_filiais' && typeof window.renderizarGestaoFiliais === 'function') window.renderizarGestaoFiliais();
        if (pagina === 'auditoria_logs' && typeof window.renderizarAuditoriaLogs === 'function') window.renderizarAuditoriaLogs();

        if (pagina === 'escala' && typeof window.renderizarEscala === 'function') window.renderizarEscala();
        if (pagina === 'troca_turno' && typeof window.renderizarTrocaTurno === 'function') window.renderizarTrocaTurno();
        if (pagina === 'controle_perdas' && typeof window.initControlePerdas === 'function') window.initControlePerdas();
        if (pagina === 'alocacao' && typeof window.renderizarAlocacao === 'function') window.renderizarAlocacao();
        if (pagina === 'alocacao_frota' && typeof window.renderizarAlocacaoFrota === 'function') window.renderizarAlocacaoFrota();
        if (pagina === 'caminhoes' && typeof window.renderizarConjuntos === 'function') window.renderizarConjuntos();
        if (pagina === 'comboio_abastecimento' && typeof window.initComboioAbastecimento === 'function') window.initComboioAbastecimento();

        // --- INICIALIZADORES: CAMPO ---
        if (pagina === 'campo_controle_baterias' && typeof window.initCampoControleBaterias === 'function') {
            window.initCampoControleBaterias();
        }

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
        if (pagina === 'rh_cargos' && typeof window.initRHCargos === 'function') window.initRHCargos();
        if (pagina === 'rh_advertencias' && typeof window.initRHAdvertencias === 'function') window.initRHAdvertencias();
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
        if (pagina === 'gerencial_entregaveis' && typeof window.initGerencialEntregaveis === 'function') window.initGerencialEntregaveis();
        if (pagina === 'producao_frota' && typeof window.initProducaoFrota === 'function') window.initProducaoFrota();
        if (pagina === 'evolucao_fazendas' && typeof window.initEvolucaoFazendas === 'function') window.initEvolucaoFazendas();
        if (pagina === 'visao_executiva' && typeof window.initVisaoExecutiva === 'function') window.initVisaoExecutiva();
        if (pagina === 'tarifador' && typeof window.initTarifador === 'function') window.initTarifador();
        if (pagina === 'configuracoes_gerenciais' && typeof window.initConfiguracoesGerenciais === 'function') window.initConfiguracoesGerenciais();
        if (pagina === 'sla' && typeof window.initSLA === 'function') window.initSLA();
        if (pagina === 'qdp_dif' && typeof window.initQdpDif === 'function') window.initQdpDif();
        if (pagina === 'gerencial_perdas' && typeof window.initGerencialPerdas === 'function') window.initGerencialPerdas();
        if (pagina === 'gerencial_reuniao_resultados' && typeof window.initGerencialReuniaoResultados === 'function') window.initGerencialReuniaoResultados();

        if (pagina === 'jornadas' && typeof window.initJornadas === 'function') window.initJornadas();
        if (pagina === 'historico_producao' && typeof window.initHistoricoProducao === 'function') window.initHistoricoProducao();
        if (pagina === 'historico_jornadas' && typeof window.initHistoricoJornadas === 'function') window.initHistoricoJornadas();
        if (pagina === 'configuracoes_gerencial' && typeof window.inicializarConfiguracoesGerencial === 'function') window.inicializarConfiguracoesGerencial();
        if (pagina === 'cadastro_up' && typeof window.initCadastroUP === 'function') window.initCadastroUP();

        if (pagina === 'gestao_usuarios' && typeof window.initHubUsuariosAcessos === 'function') window.initHubUsuariosAcessos('usuarios');
        if (pagina === 'gestao_acessos' && typeof window.initHubUsuariosAcessos === 'function') window.initHubUsuariosAcessos('acessos');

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
        if (pagina === 'frota_gestao_multas') {
            if (typeof window.initFrotaGestaoMultas === 'function') window.initFrotaGestaoMultas();
        }
        if (pagina === 'frota_leves') {
            if (typeof window.initFrotaLeves === 'function') window.initFrotaLeves();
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