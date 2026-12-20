// ==================== modules/executivo/reuniao_resultados/reuniao_resultados.js ====================
// Orquestrador Central da Reunião de Resultados (Filtros, Abas, Tela Cheia e Helpers)

window.rrState = {
    abaAtiva: 'rh_ssma',
    filiais: [],
    charts: {},
    abasCarregadas: {}
};

window.rrIsAdminOuSuper = function() {
    if (!window.currentUser) return false;
    return (
        window.currentUser.role === 'SuperAdmin' ||
        window.currentUser.role === 'Admin' ||
        window.currentUser.filial_id === null ||
        window.currentUser.is_global_session === true
    );
};

window.rrObterFilialLogada = function() {
    if (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') {
        return String(window.currentUser.filial_id);
    }
    return 'TODAS';
};

window.initGerencialReuniaoResultados = async function() {
    try {
        const inputMes = document.getElementById('rrFiltroMes');
        if (inputMes && !inputMes.value) {
            const hoje = new Date();
            inputMes.value = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
        }

        window.rrState.abasCarregadas = {};
        await window.carregarFiliaisRR(true);
        await window.carregarDadosReuniaoResultados();

        window.removeEventListener('resize', window.resizeChartsRR);
        window.addEventListener('resize', window.resizeChartsRR);
    } catch (e) {
        console.error('[Reunião de Resultados] Erro ao inicializar:', e);
    }
};

// ==================== NAVEGAÇÃO ENTRE PILARES ====================
window.alternarAbaRR = async function(aba) {
    window.rrState.abaAtiva = aba;
    ['rh_ssma', 'operacional', 'manutencao', 'financeiro', 'plano_acao'].forEach(nome => {
        document.getElementById(`rrTabBtn-${nome}`)?.classList.toggle('active', nome === aba);
        document.getElementById(`rrPane-${nome}`)?.classList.toggle('active', nome === aba);
    });

    if (!window.rrState.abasCarregadas[aba]) {
        await window.carregarAbaEspecificaRR(aba);
    }

    setTimeout(() => window.resizeChartsRR(), 60);
};

window.carregarDadosReuniaoResultados = async function() {
    window.rrState.abasCarregadas = {};
    await window.carregarAbaEspecificaRR(window.rrState.abaAtiva || 'rh_ssma');
};

window.carregarAbaEspecificaRR = async function(aba) {
    const filtros = window.rrObterFiltros();

    try {
        if (aba === 'rh_ssma' && typeof window.carregarPilarRHSSMA === 'function') {
            await window.carregarPilarRHSSMA(filtros);
        } else if (aba === 'operacional' && typeof window.carregarPilarOperacional === 'function') {
            await window.carregarPilarOperacional(filtros);
        } else if (aba === 'manutencao' && typeof window.carregarPilarManutencao === 'function') {
            await window.carregarPilarManutencao(filtros);
        } else if (aba === 'financeiro' && typeof window.carregarPilarFinanceiro === 'function') {
            await window.carregarPilarFinanceiro(filtros);
        } else if (aba === 'plano_acao' && typeof window.carregarPilarPlanoAcao === 'function') {
            await window.carregarPilarPlanoAcao(filtros);
        }

        window.rrState.abasCarregadas[aba] = true;

        const elUpd = document.getElementById('rrUltimaAtualizacao');
        if (elUpd) {
            elUpd.textContent = `Atualizado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
        }
    } catch (e) {
        console.error(`[Reunião de Resultados] Erro ao carregar aba ${aba}:`, e);
    }
};

// ==================== FILTROS GLOBAIS ====================
window.carregarFiliaisRR = async function(usarFilialLogada = false) {
    const sel = document.getElementById('rrFiltroFilial');
    const isAdminOuSuper = window.rrIsAdminOuSuper();
    const filialLogada = window.rrObterFilialLogada();

    try {
        const filiais = (typeof db !== 'undefined' && typeof db.getTodasFiliaisAdmin === 'function')
            ? await db.getTodasFiliaisAdmin()
            : [];
        window.rrState.filiais = filiais || [];
    } catch (e) {
        console.warn('[RR] Erro ao listar filiais:', e);
        window.rrState.filiais = [];
    }

    if (!sel) return;

    if (!isAdminOuSuper) {
        sel.style.display = 'none';
        sel.innerHTML = `<option value="${filialLogada}" selected>Filial Atual</option>`;
        sel.value = filialLogada;
        return;
    }

    const valorAnterior = sel.value;
    let html = '<option value="TODAS">Todas as Filiais (Corporativo)</option>';
    window.rrState.filiais.forEach(f => {
        html += `<option value="${f.id}">${f.nome}</option>`;
    });
    sel.innerHTML = html;

    let valorFinal = usarFilialLogada ? filialLogada : (valorAnterior || filialLogada);
    const existeOpcao = Array.from(sel.options).some(opt => String(opt.value) === String(valorFinal));
    sel.value = existeOpcao ? valorFinal : 'TODAS';
    sel.style.display = 'inline-block';
};

window.rrObterFiltros = function() {
    const sel = document.getElementById('rrFiltroFilial');
    const isAdminOuSuper = window.rrIsAdminOuSuper();
    let filialId = window.rrObterFilialLogada();

    if (isAdminOuSuper && sel && sel.style.display !== 'none' && sel.value) {
        filialId = sel.value;
    }

    const valMes = document.getElementById('rrFiltroMes')?.value;
    let ano, mes;
    if (valMes && valMes.includes('-')) {
        [ano, mes] = valMes.split('-').map(Number);
    } else {
        const hoje = new Date();
        ano = hoje.getFullYear();
        mes = hoje.getMonth() + 1;
    }

    const mesStr = String(mes).padStart(2, '0');
    const ultimoDia = new Date(ano, mes, 0).getDate();

    return {
        filialId,
        ano,
        mes,
        chaveMes: `${ano}-${mesStr}`,
        dataInicio: `${ano}-${mesStr}-01`,
        dataFim: `${ano}-${mesStr}-${String(ultimoDia).padStart(2, '0')}`
    };
};

window.rrAplicarFiltroFilial = function(query, filialId) {
    if (filialId && filialId !== 'TODAS') {
        const idNum = parseInt(filialId, 10);
        if (!isNaN(idNum)) return query.eq('filial_id', idNum);
    }
    return query;
};

// ==================== HELPERS DE UI & ECHARTS ====================
window.rrSetText = function(id, valor) {
    const el = document.getElementById(id);
    if (el) el.textContent = valor;
};

window.rrInitChart = function(key, elId, option) {
    if (typeof echarts === 'undefined') return null;
    const el = document.getElementById(elId);
    if (!el) return null;

    if (window.rrState.charts[key]) {
        window.rrState.charts[key].dispose();
    }
    const ch = echarts.init(el);
    ch.setOption(option);
    window.rrState.charts[key] = ch;
    return ch;
};

window.resizeChartsRR = function() {
    Object.values(window.rrState.charts).forEach(ch => {
        if (ch && typeof ch.resize === 'function') ch.resize();
    });
};

window.alternarModoApresentacaoRR = function() {
    const root = document.getElementById('rrRootContainer');
    if (!root) return;
    if (!document.fullscreenElement) {
        root.requestFullscreen?.().catch(() => {});
    } else {
        document.exitFullscreen?.().catch(() => {});
    }
    setTimeout(() => window.resizeChartsRR(), 250);
};