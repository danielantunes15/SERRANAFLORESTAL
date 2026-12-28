// ==================== core/js/menu/menu_navegacao.js ====================

const pageCache = {};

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
            try { await carregarDadosOS(); } catch (e) { console.warn('carregarDadosOS falhou:', e); }
        }

        const executarSeguro = (nomeFn) => {
            if (typeof window[nomeFn] === 'function') {
                try { window[nomeFn](); } catch (e) { console.warn(nomeFn, 'falhou:', e); }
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
// SKELETON LOADING
// =================================================================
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
    if (typeof window.fecharTodosMenusAbertos === 'function') window.fecharTodosMenusAbertos();
    if (typeof window.fecharGavetaMobile === 'function') window.fecharGavetaMobile();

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
    const preferidos = window.ATALHOS_HOME_PREFERIDOS || [];
    let atalhos = preferidos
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

                <div id="sgcHomeAssinaturaLembrete"></div>
            </div>
        </div>
    `;

    if (typeof window.atualizarLembreteAssinaturaHome === 'function') {
        window.atualizarLembreteAssinaturaHome();
    }
};

// =================================================================
// NAVEGAÇÃO PRINCIPAL ENTRE MÓDULOS
// =================================================================
window.navegarPara = async function(pagina, elementoClicado) {
    const menuDestino = window.MAPA_MENUS.find(m => m.id === pagina);
    const rotaExtra = (window.ROTAS_EXTRAS || {})[pagina];
    const registroDestino = menuDestino || rotaExtra;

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

    if (menuDestino && menuDestino.setor === 'Executivo' && menuDestino.id !== 'gerencial_reuniao_resultados') {
        const isAdminOuSuper = (
            typeof currentUser !== 'undefined' &&
            currentUser &&
            (currentUser.role === 'SuperAdmin' || currentUser.role === 'Admin')
        );
        const temMenuPermitido = (window.__menusPermitidosAtual || []).some(m => m.id === menuDestino.id);
        if (!isAdminOuSuper && !temMenuPermitido) {
            if (typeof window.mostrarToast === 'function') {
                window.mostrarToast('Você não tem permissão para acessar este módulo executivo.', 'error');
            } else {
                alert('Você não tem permissão para acessar este módulo executivo.');
            }
            return;
        }
    }

    // Trava granular de rota (Fase 2 - RBAC)
    if (pagina !== 'home' && typeof window.podeExecutar === 'function' && !window.podeExecutar(pagina, 'ver')) {
        if (typeof window.mostrarToast === 'function') {
            window.mostrarToast('Você não tem permissão para acessar este módulo.', 'error');
        } else {
            alert('Você não tem permissão para acessar este módulo.');
        }
        return;
    }

    if (typeof window.destruirRelatorioGerencial === 'function') {
        window.destruirRelatorioGerencial();
    }

    window.__paginaAtualSGC = pagina;
    if (typeof window.fecharTodosMenusAbertos === 'function') window.fecharTodosMenusAbertos();
    if (typeof window.fecharTopAlerts === 'function') window.fecharTopAlerts();
    if (typeof window.fecharGavetaMobile === 'function') window.fecharGavetaMobile();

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

            const caminhoArquivo = registroDestino ? registroDestino.rota : (window.ROTAS || {})[pagina];
            if (!caminhoArquivo) throw new Error('Rota não definida para o módulo: ' + pagina);

            const versao = window.VERSAO_SISTEMA || '1.0.48';
            const response = await fetch(`${caminhoArquivo}?v=${versao}`);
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

        // Executa o inicializador automaticamente a partir do menu_config.js
        if (registroDestino && registroDestino.init) {
            if (typeof registroDestino.init === 'function') {
                await registroDestino.init();
            } else if (typeof registroDestino.init === 'string' && typeof window[registroDestino.init] === 'function') {
                await window[registroDestino.init]();
            }
        }

        // Aplica travas declarativas de botões/ações na tela carregada (data-permissao / data-permissao-acao)
        if (typeof window.aplicarPermissoesDOM === 'function') {
            window.aplicarPermissoesDOM(mainContent, pagina);
        }
    } catch (error) {
        console.error('Erro ao carregar página:', error);
        mainContent.innerHTML = `<div style="padding: 20px; text-align: center; color: #ef4444;"><h3>Erro de Navegação</h3><p>${error.message}</p></div>`;
    }
};