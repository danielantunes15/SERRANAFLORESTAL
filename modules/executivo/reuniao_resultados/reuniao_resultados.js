// ==================== modules/executivo/reuniao_resultados/reuniao_resultados.js ====================
// Orquestrador Central da Reunião de Resultados (Filtros, Períodos Mês/D-1/D-7/Dia/Entre Datas, Abas, Tela Cheia e Helpers)

window.rrState = {
    abaAtiva: 'rh_ssma',
    modoPeriodo: 'MES', // 'MES' | 'D-1' | 'D-7' | 'DIA' | 'CUSTOM'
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

window.rrPodeVerFinanceiro = function() {
    const user = window.currentUser;
    if (!user) return false;

    // SuperAdmin e Admin possuem acesso irrestrito
    if (user.role === 'SuperAdmin' || user.role === 'Admin') {
        return true;
    }

    const moduloId = 'gerencial_reuniao_resultados';

    // 1. Verifica pelo motor RBAC oficial (core/js/permissoes.js)
    if (typeof window.podeExecutar === 'function') {
        if (window.podeExecutar(moduloId, 'aprovar') || window.podeExecutar(moduloId, 'assinar')) {
            return true;
        }
        return false;
    }

    // 2. Fallback caso exista helper alternativo
    const chavesModulo = [
        'gerencial_reuniao_resultados',
        'reuniao_resultados',
        'executivo_reuniao_resultados',
        'executivo'
    ];

    if (typeof window.temPermissao === 'function') {
        for (const mod of chavesModulo) {
            if (window.temPermissao(mod, 'aprovar') || window.temPermissao(mod, 'assinar')) {
                return true;
            }
        }
    }

    // 3. Fallback direto no objeto de permissões do usuário logado
    const perms = user.permissoes || user.permissions || null;
    if (perms && typeof perms === 'object') {
        if (Array.isArray(perms)) {
            const norm = perms.map(p => String(p || '').toLowerCase());
            if (norm.some(p => p.includes('aprovar') || p.includes('assinar'))) {
                return true;
            }
        } else {
            for (const mod of chavesModulo) {
                const pMod = perms[mod];
                if (!pMod) continue;
                if (Array.isArray(pMod)) {
                    const norm = pMod.map(p => String(p || '').toLowerCase());
                    if (norm.includes('aprovar') || norm.includes('assinar')) return true;
                } else if (typeof pMod === 'object') {
                    if (
                        pMod.aprovar === true ||
                        pMod.assinar === true ||
                        pMod.pode_aprovar === true ||
                        pMod.pode_assinar === true
                    ) {
                        return true;
                    }
                }
            }
        }
    }

    // 4. Flags diretas no objeto do usuário
    if (
        user.pode_aprovar === true ||
        user.pode_assinar === true ||
        user.aprovar === true ||
        user.assinar === true
    ) {
        return true;
    }

    return false;
};

window.rrAplicarPermissoesAbas = function() {
    const podeVerFin = window.rrPodeVerFinanceiro();
    const btnFin = document.getElementById('rrTabBtn-financeiro');
    const paneFin = document.getElementById('rrPane-financeiro');

    if (btnFin) {
        btnFin.style.display = podeVerFin ? '' : 'none';
    }

    if (!podeVerFin) {
        if (paneFin) {
            paneFin.classList.remove('active');
            paneFin.style.display = 'none';
        }
        if (window.rrState.abaAtiva === 'financeiro') {
            window.rrState.abaAtiva = 'rh_ssma';
            document.getElementById('rrTabBtn-rh_ssma')?.classList.add('active');
            document.getElementById('rrPane-rh_ssma')?.classList.add('active');
        }
    } else if (paneFin) {
        paneFin.style.display = '';
    }
};

window.rrObterFilialLogada = function() {
    if (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') {
        return String(window.currentUser.filial_id);
    }
    return 'TODAS';
};

window.rrFmtISO = function(dt) {
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

// Garante no cabeçalho o botão "Dia" (data específica) e o rótulo "Entre Datas"
window.rrGarantirControlesPeriodoHeader = function() {
    const btnCustom = document.getElementById('rrPeriodoBtn-CUSTOM');
    if (btnCustom) {
        btnCustom.textContent = 'Entre Datas';
        if (!document.getElementById('rrPeriodoBtn-DIA')) {
            const btnDia = document.createElement('button');
            btnDia.type = 'button';
            btnDia.id = 'rrPeriodoBtn-DIA';
            btnDia.className = 'pa-view-btn';
            btnDia.textContent = 'Dia';
            btnDia.title = 'Filtrar por uma data específica';
            btnDia.onclick = () => window.rrAplicarFiltroRapido('DIA');
            btnCustom.insertAdjacentElement('beforebegin', btnDia);
        }
    }

    const inputMes = document.getElementById('rrFiltroMes');
    if (inputMes && !document.getElementById('rrFiltroDataUnica')) {
        const inputDia = document.createElement('input');
        inputDia.type = 'date';
        inputDia.id = 'rrFiltroDataUnica';
        inputDia.className = 'rr-input-month';
        inputDia.style.display = 'none';
        inputDia.style.width = '145px';
        inputDia.title = 'Data Específica';
        inputDia.onchange = () => window.carregarDadosReuniaoResultados();
        inputMes.insertAdjacentElement('afterend', inputDia);
    }
};

window.initGerencialReuniaoResultados = async function() {
    try {
        window.rrGarantirControlesPeriodoHeader();

        const hoje = new Date();
        const inputMes = document.getElementById('rrFiltroMes');
        if (inputMes) {
            inputMes.value = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
        }

        // Sempre abre no Mês Vigente
        window.rrState.modoPeriodo = 'MES';
        window.rrAtualizarUIPeriodo('MES');

        // Aplica controle de visibilidade da aba Financeiro (somente Aprovar ou Assinar)
        window.rrAplicarPermissoesAbas();

        window.rrState.abasCarregadas = {};
        await window.carregarFiliaisRR(true);
        await window.carregarDadosReuniaoResultados();

        window.removeEventListener('resize', window.resizeChartsRR);
        window.addEventListener('resize', window.resizeChartsRR);
    } catch (e) {
        console.error('[Reunião de Resultados] Erro ao inicializar:', e);
    }
};

window.rrAtualizarUIPeriodo = function(modo) {
    ['MES', 'D-1', 'D-7', 'DIA', 'CUSTOM'].forEach(m => {
        document.getElementById(`rrPeriodoBtn-${m}`)?.classList.toggle('active', m === modo);
    });
    const elMes = document.getElementById('rrFiltroMes');
    const elDia = document.getElementById('rrFiltroDataUnica');
    const elCustom = document.getElementById('rrBoxDatasCustom');
    if (elMes) elMes.style.display = modo === 'MES' ? 'inline-block' : 'none';
    if (elDia) elDia.style.display = modo === 'DIA' ? 'inline-block' : 'none';
    if (elCustom) elCustom.style.display = modo === 'CUSTOM' ? 'inline-flex' : 'none';
};

window.rrAplicarFiltroRapido = async function(modo) {
    window.rrState.modoPeriodo = modo;
    window.rrAtualizarUIPeriodo(modo);

    const hoje = new Date();
    const elDia = document.getElementById('rrFiltroDataUnica');
    const elIni = document.getElementById('rrFiltroDataInicio');
    const elFim = document.getElementById('rrFiltroDataFim');

    if (modo === 'DIA' && elDia && !elDia.value) {
        elDia.value = window.rrFmtISO(hoje);
    }

    if (modo === 'CUSTOM' && elIni && elFim && (!elIni.value || !elFim.value)) {
        const dIni = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
        elIni.value = window.rrFmtISO(dIni);
        elFim.value = window.rrFmtISO(hoje);
    }

    await window.carregarDadosReuniaoResultados();
};

// ==================== NAVEGAÇÃO ENTRE PILARES ====================
window.alternarAbaRR = async function(aba) {
    if (aba === 'financeiro' && !window.rrPodeVerFinanceiro()) {
        aba = 'rh_ssma';
    }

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
    window.rrAplicarPermissoesAbas();
    window.rrState.abasCarregadas = {};
    await window.carregarAbaEspecificaRR(window.rrState.abaAtiva || 'rh_ssma');
};

window.carregarAbaEspecificaRR = async function(aba) {
    if (aba === 'financeiro' && !window.rrPodeVerFinanceiro()) {
        return;
    }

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

    const modo = window.rrState.modoPeriodo || 'MES';
    const hoje = new Date();
    let dataInicio, dataFim, ano, mes;

    if (modo === 'D-1') {
        const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
        dataInicio = window.rrFmtISO(ontem);
        dataFim = dataInicio;
        ano = ontem.getFullYear();
        mes = ontem.getMonth() + 1;
    } else if (modo === 'D-7') {
        const fim = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
        const ini = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 7);
        dataInicio = window.rrFmtISO(ini);
        dataFim = window.rrFmtISO(fim);
        ano = fim.getFullYear();
        mes = fim.getMonth() + 1;
    } else if (modo === 'DIA') {
        const vDia = document.getElementById('rrFiltroDataUnica')?.value;
        dataInicio = vDia || window.rrFmtISO(hoje);
        dataFim = dataInicio;
        const [a, m] = dataInicio.split('-').map(Number);
        ano = a;
        mes = m;
    } else if (modo === 'CUSTOM') {
        const vIni = document.getElementById('rrFiltroDataInicio')?.value;
        const vFim = document.getElementById('rrFiltroDataFim')?.value;
        dataInicio = vIni || window.rrFmtISO(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
        dataFim = vFim || window.rrFmtISO(hoje);
        if (dataFim < dataInicio) dataFim = dataInicio;
        const [a, m] = dataFim.split('-').map(Number);
        ano = a;
        mes = m;
    } else {
        const valMes = document.getElementById('rrFiltroMes')?.value;
        if (valMes && valMes.includes('-')) {
            [ano, mes] = valMes.split('-').map(Number);
        } else {
            ano = hoje.getFullYear();
            mes = hoje.getMonth() + 1;
        }
        const mesStr = String(mes).padStart(2, '0');
        const ultimoDia = new Date(ano, mes, 0).getDate();
        dataInicio = `${ano}-${mesStr}-01`;
        dataFim = `${ano}-${mesStr}-${String(ultimoDia).padStart(2, '0')}`;
    }

    return {
        filialId,
        modoPeriodo: modo,
        ano,
        mes,
        chaveMes: `${ano}-${String(mes).padStart(2, '0')}`,
        dataInicio,
        dataFim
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