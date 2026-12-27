// ==================== core/js/menu/menu_render.js ====================

window.fecharGavetaMobile = function() {
    const menu = document.getElementById('menu-container');
    const overlay = document.getElementById('menuOverlay');
    if (menu) menu.classList.remove('menu-aberto');
    if (overlay) overlay.classList.remove('ativo');
};

window.fecharTodosMenusAbertos = function() {
    document.querySelectorAll('.nav-dropdown.open').forEach(el => el.classList.remove('open'));
    document.querySelectorAll('.dropdown-menu.show, .mega-more-menu.show').forEach(el => el.classList.remove('show'));
};

window.toggleDropdown = function(event) {
    event.stopPropagation();
    if (typeof window.fecharTopAlerts === 'function') window.fecharTopAlerts();
    if (typeof window.fecharTopSettings === 'function') window.fecharTopSettings();

    const dropdownEl = event.currentTarget.closest('.nav-dropdown');
    if (!dropdownEl) return;

    const jaAberto = dropdownEl.classList.contains('open');
    window.fecharTodosMenusAbertos();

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

window.toggleTopSettings = function(event) {
    event.stopPropagation();
    window.fecharTodosMenusAbertos();
    if (typeof window.fecharTopAlerts === 'function') window.fecharTopAlerts();

    const menu = document.getElementById('topSettingsMenu');
    const btn = event.currentTarget;
    if (menu) {
        menu.classList.toggle('show');
        btn.classList.toggle('active', menu.classList.contains('show'));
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
        window.fecharTopSettings();
    }
    if (!e.target.closest('#topAlertsContainer') && typeof window.fecharTopAlerts === 'function') {
        window.fecharTopAlerts();
    }
    if (!e.target.closest('.nav-dropdown')) {
        window.fecharTodosMenusAbertos();
    }
});

// =================================================================
// RENDERIZAÇÃO DO MENU HORIZONTAL (1 LINHA + BOTÃO "MAIS")
// =================================================================
window.renderizarMenu = async function(opcoes = {}) {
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
        if (menu.setor === 'Executivo') {
            if (menu.id === 'gerencial_reuniao_resultados') {
                return meusMenus.includes(menu.id) || isAdmin;
            }
            return isAdmin;
        }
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
    // 2. BARRA HORIZONTAL SÓBRIA (ÍCONES SUTIS + MAIÚSCULAS)
    // =========================================================
    const todosSetores = [...new Set(window.MAPA_MENUS.map(m => m.setor))]
        .filter(s => s !== 'Configurações' && s !== 'Tecnologia')
        .map(setor => ({
            setor,
            itens: window.MAPA_MENUS.filter(m => m.setor === setor && usuarioPodeVerMenu(m))
        }))
        .filter(grupo => grupo.itens.length > 0);

    const maxVisiveis = window.MAX_SETORES_VISIVEIS || 13;
    const setoresPrincipais = todosSetores.slice(0, maxVisiveis);
    const setoresExtras = todosSetores.slice(maxVisiveis);

    let navHtml = '<nav class="main-nav nav-compact-clean" aria-label="Navegação Principal">';
    navHtml += '<div class="nav-left-group">';

    setoresPrincipais.forEach(grupo => {
        const nomeCurto = grupo.setor === 'Gestão de Frotas' ? 'Frotas' : grupo.setor;
        navHtml += `
            <div class="nav-dropdown">
                <button class="nav-item dropdown-toggle" onclick="toggleDropdown(event)">
                    <i class="${window.getIconSetor(grupo.setor)} nav-sector-icon"></i>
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
                    <i class="fas fa-ellipsis-h nav-sector-icon"></i>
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
            <button class="btn-quick-search btn-quick-search-compact" onclick="abrirBuscaRapida()" title="Buscar módulo ou tela (Ctrl + K)" aria-label="Buscar módulo ou tela">
                <i class="fas fa-search"></i>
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

    if (typeof window.garantirModalBuscaRapida === 'function') {
        window.garantirModalBuscaRapida();
    }

    const paginaAtual = window.__paginaAtualSGC || 'home';
    const deveIrParaHome = opcoes.irParaHome === true || (!opcoes.manterPaginaAtual && paginaAtual === 'home');

    if (!deveIrParaHome && paginaAtual && paginaAtual !== 'home') {
        const alvoAtivo = document.querySelector(`[data-menu-id="${paginaAtual}"]`);
        if (alvoAtivo) {
            alvoAtivo.classList.add('active');
            const dropdown = alvoAtivo.closest('.nav-dropdown');
            if (dropdown) {
                const toggle = dropdown.querySelector('.dropdown-toggle');
                if (toggle) toggle.classList.add('active');
            }
        }
    }

    setTimeout(() => {
        if (deveIrParaHome && typeof window.renderizarTelaInicial === 'function') {
            window.renderizarTelaInicial();
        }
        if (typeof window.carregarAlertasSistema === 'function') {
            window.carregarAlertasSistema(false);
        }
    }, 80);
};