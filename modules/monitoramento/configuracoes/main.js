// ==========================================
// js/configuracoes/main.js
// ==========================================

window.alternarAbaConfigTorre = function(aba) {
    const abas = ['metas', 'frentes', 'importacao', 'logs'];
    abas.forEach(nome => {
        const btn = document.getElementById(`tabTorreBtn-${nome}`);
        const pane = document.getElementById(`tabTorrePane-${nome}`);
        const ativa = (nome === aba);

        if (pane) pane.classList.toggle('hidden', !ativa);
        if (btn) {
            if (ativa) {
                btn.className = 'tab-torre-btn px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 bg-sky-600 text-white shadow';
            } else {
                btn.className = 'tab-torre-btn px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 bg-slate-800/80 text-slate-300 border border-slate-700 hover:bg-slate-700 hover:text-white';
            }
        }
    });

    if (aba === 'frentes' && typeof window.carregarGruas === 'function') {
        window.carregarGruas();
    } else if (aba === 'logs' && typeof window.carregarHistoricoImportacoes === 'function') {
        window.carregarHistoricoImportacoes();
    }
};

window.aplicarPermissoesTorreUI = function() {
    const podeEditar = typeof window.verificarPermissaoTorre === 'function'
        ? (window.verificarPermissaoTorre('editar') || window.verificarPermissaoTorre('criar'))
        : true;
    const podeExcluir = typeof window.verificarPermissaoTorre === 'function'
        ? window.verificarPermissaoTorre('excluir')
        : true;

    const badgeLeitura = document.getElementById('badgeModoLeituraTorre');
    if (badgeLeitura) badgeLeitura.classList.toggle('hidden', podeEditar);

    const btnSalvarMetas = document.getElementById('btnSalvarMetasGlobais');
    if (btnSalvarMetas) btnSalvarMetas.style.display = podeEditar ? '' : 'none';

    const btnSalvarMetaPeriodo = document.getElementById('btnSalvarMetaPeriodo');
    if (btnSalvarMetaPeriodo) btnSalvarMetaPeriodo.style.display = podeEditar ? '' : 'none';

    const formNovaFrente = document.getElementById('formNovaFrenteTorre');
    if (formNovaFrente) formNovaFrente.style.display = podeEditar ? '' : 'none';

    const zonaRisco = document.getElementById('zonaRiscoTorreContainer');
    if (zonaRisco) zonaRisco.style.display = podeExcluir ? '' : 'none';
};

window.inicializarConfiguracoesGerencial = async function() {
    if (typeof window.obterMapaFiliaisTorre === 'function') {
        await window.obterMapaFiliaisTorre();
    }

    window.aplicarPermissoesTorreUI();
    window.alternarAbaConfigTorre('metas');

    // 1. Carrega os dados iniciais do banco
    if (typeof window.carregarMetasGlobais === 'function') window.carregarMetasGlobais();
    if (typeof window.carregarGruas === 'function') window.carregarGruas();
    if (typeof window.carregarHistoricoImportacoes === 'function') window.carregarHistoricoImportacoes();

    // 2. Inicializa os botões e áreas de arrastar planilhas
    if (typeof window.initMetas === 'function') window.initMetas();
    if (typeof window.initBancoHistorico === 'function') window.initBancoHistorico();
    if (typeof window.initImportacao === 'function') window.initImportacao();

    // 3. Aplica o filtro de visualização de importação por filial
    const user = window.currentUser || {};
    const role = user.role || '';
    const filialId = user.filial_id ? parseInt(user.filial_id, 10) : null;

    const secaoSuzano = document.getElementById('secao-importacao-suzano');
    const secaoBracell = document.getElementById('secao-importacao-bracell');
    const secaoVeracel = document.getElementById('secao-importacao-veracel');

    if (role === 'SuperAdmin' || role === 'Admin') {
        if (secaoSuzano) secaoSuzano.classList.remove('hidden');
        if (secaoBracell) secaoBracell.classList.remove('hidden');
        if (secaoVeracel) secaoVeracel.classList.remove('hidden');
    } else {
        if (filialId === 1 || filialId === 7) {
            if (secaoSuzano) secaoSuzano.classList.remove('hidden');
        } else if (filialId === 5) {
            if (secaoBracell) secaoBracell.classList.remove('hidden');
        } else if (filialId === 6) {
            if (secaoVeracel) secaoVeracel.classList.remove('hidden');
        }
    }
};