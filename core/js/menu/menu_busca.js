// ==================== core/js/menu/menu_busca.js ====================

let __qsIndexSelecionado = 0;
let __qsResultadosAtuais = [];

function normalizarTextoBusca(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

window.garantirModalBuscaRapida = function() {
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
                    window.fecharBuscaRapida();
                    window.navegarPara(escolhido.id);
                }
            } else if (e.key === 'Escape') {
                e.preventDefault();
                window.fecharBuscaRapida();
            }
        });
    }
};

window.abrirBuscaRapida = function() {
    window.garantirModalBuscaRapida();
    if (typeof window.fecharTodosMenusAbertos === 'function') window.fecharTodosMenusAbertos();
    if (typeof window.fecharTopAlerts === 'function') window.fecharTopAlerts();
    if (typeof window.fecharTopSettings === 'function') window.fecharTopSettings();
    if (typeof window.fecharGavetaMobile === 'function') window.fecharGavetaMobile();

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
        if (typeof window.fecharTodosMenusAbertos === 'function') window.fecharTodosMenusAbertos();
        if (typeof window.fecharTopAlerts === 'function') window.fecharTopAlerts();
        if (typeof window.fecharTopSettings === 'function') window.fecharTopSettings();
        window.fecharBuscaRapida();
    }
});