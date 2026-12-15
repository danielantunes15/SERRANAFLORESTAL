// ==================== modules/gerencial/entregaveis/entregaveis.js ====================
// Painel Executivo de Entregáveis Gerenciais (Faturamento, Produção, Volume, Perdas e Planos de Ação)

window._entState = {
    abaAtual: 'geral',
    tarifadoresLista: [],
    tarifadoresAtivos: [],
    tarifadorPadrao: null,
    gruasProprias: new Map(),
    metaDiariaTransp: 0,
    metaDiariaCarreg: 0,
    viagensBrutas: [],
    perdasBrutas: [],
    resumoDiario: [],
    perdasCalculadas: [],
    motivosResumo: [],
    totais: {
        fatTransp: 0,
        fatCarreg: 0,
        fatTotal: 0,
        volTransp: 0,
        volCarreg: 0,
        viagTransp: 0,
        viagCarreg: 0,
        metaPeriodoTransp: 0,
        metaPeriodoCarreg: 0,
        metaPeriodoTotal: 0,
        valorPerdido: 0,
        volPerdido: 0,
        viagPerdidas: 0,
        minParados: 0,
        valPerdCliente: 0,
        valPerdSerrana: 0,
        valPerdOutros: 0,
        caixaMedia: 0,
        dmtMedia: 0,
        tarifaMedia: 0,
        diasOperados: 0,
        qtdPlanosPreenchidos: 0,
        resumoF6: {
            BA: { fat: 0, vol: 0, viagens: 0 },
            MG: { fat: 0, vol: 0, viagens: 0 }
        }
    }
};

window._entCharts = {
    raioX: null,
    evolucaoExec: null,
    fatDiario: null,
    volDiario: null,
    paretoPerdas: null,
    respPerdas: null
};

const _entTarifaCache = new Map();

// =========================================================================
// HELPERS GERAIS
// =========================================================================
function _entGetSupabase() {
    if (typeof window.supabaseClient !== 'undefined' && window.supabaseClient) return window.supabaseClient;
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (typeof window.db !== 'undefined' && window.db && window.db.supabase) return window.db.supabase;
    if (typeof db !== 'undefined' && db && db.supabase) return db.supabase;
    return null;
}

function _entGetUser() {
    if (window.currentUser) return window.currentUser;
    if (typeof currentUser !== 'undefined' && currentUser) return currentUser;
    return null;
}

function _entGetFilialId() {
    const usr = _entGetUser();
    if (!usr || usr.filial_id === null || usr.filial_id === undefined || usr.filial_id === 'CENTRAL') return null;
    return String(usr.filial_id).trim();
}

function _entGetFilialNome() {
    const usr = _entGetUser();
    if (usr && usr.filiais && usr.filiais.nome) return usr.filiais.nome;
    if (usr && usr.filial_nome) return usr.filial_nome;
    return 'Visão Corporativa';
}

function _entGetConfigCliente() {
    const fId = _entGetFilialId();
    if (fId === '1') return { cliente: 'SUZANO', serranalog: 'SERRANALOG' };
    return { cliente: 'VERACEL', serranalog: 'SERRANALOG' };
}

function _entEsc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function _entNum(val) {
    if (val === null || val === undefined || val === '') return 0;
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    const n = parseFloat(String(val).replace('R$', '').trim().replace(',', '.'));
    return isNaN(n) ? 0 : n;
}

function _entMoney(val) {
    return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function _entFmt(val, dec = 1) {
    return (Number(val) || 0).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

function _entHHMM(totalMin) {
    const mins = Math.max(0, Math.round(Number(totalMin) || 0));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function _entDataISO(dt) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function _entDataBR(iso) {
    if (!iso || !iso.includes('-')) return iso || '-';
    return iso.slice(0, 10).split('-').reverse().join('/');
}

function _entNormDataKey(dataStr) {
    if (!dataStr) return '';
    const str = String(dataStr).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
    if (str.includes('/')) {
        const p = str.split(' ')[0].split('/');
        if (p.length === 3) {
            let y = parseInt(p[2], 10);
            if (y < 100) y += 2000;
            return `${y}-${String(parseInt(p[1], 10)).padStart(2, '0')}-${String(parseInt(p[0], 10)).padStart(2, '0')}`;
        }
    }
    const dt = new Date(str);
    return isNaN(dt.getTime()) ? '' : _entDataISO(dt);
}

function _entMinutosPerda(item) {
    if (item.tempo_minutos !== null && item.tempo_minutos !== undefined && !isNaN(Number(item.tempo_minutos))) {
        return Math.max(0, Number(item.tempo_minutos));
    }
    const dIni = item.data_inicio || item.data || '';
    const dFim = item.data_fim || dIni;
    const hIni = item.hora_inicio || '';
    const hFim = item.hora_fim || '';
    if (!dIni || !hIni || !dFim || !hFim) return 0;

    const [y1, m1, day1] = dIni.slice(0, 10).split('-').map(Number);
    const [hr1, min1] = hIni.slice(0, 5).split(':').map(Number);
    const [y2, m2, day2] = dFim.slice(0, 10).split('-').map(Number);
    const [hr2, min2] = hFim.slice(0, 5).split(':').map(Number);

    const dt1 = new Date(y1, m1 - 1, day1, hr1, min1, 0, 0);
    const dt2 = new Date(y2, m2 - 1, day2, hr2, min2, 0, 0);
    return Math.max(0, Math.round((dt2.getTime() - dt1.getTime()) / 60000));
}

function _entIdentificarOperacaoF6(r) {
    if (r && r.operacao && String(r.operacao).trim() !== '') return String(r.operacao).trim().toUpperCase();
    const forn = String((r && (r.fornecedor || r.transportadora)) || '').trim().toUpperCase();
    if (forn === 'SERRANALOG TRANSPORTES LTDA.' || forn.endsWith('LTDA.')) return 'MG';
    return 'BA';
}

function _entClassificarResp(rawResp) {
    const cfg = _entGetConfigCliente();
    const r = String(rawResp || '').trim().toUpperCase();
    if (r === 'VCC' || r === 'VERACEL' || r === 'SUZANO' || r === cfg.cliente) return 'CLIENTE';
    if (r === 'SRL' || r === 'SERRANALOG' || r === cfg.serranalog) return 'SERRANALOG';
    return 'OUTROS';
}

function _entIsNossaGrua(gruaStr) {
    const g = String(gruaStr || '').trim().toUpperCase().replace(/[-\s]/g, '');
    if (!g || g === 'NULL' || g === '-') return false;
    if (window._entState.gruasProprias.has(g)) return true;
    return g.startsWith('GSR');
}

// =========================================================================
// MOTOR DE TARIFADOR (COM VIGÊNCIA HISTÓRICA E REGRA FILIAL 6)
// =========================================================================
async function _entCarregarBaseConfig() {
    const sb = _entGetSupabase();
    if (!sb) return;
    const filialId = _entGetFilialId();
    const txtBadge = document.getElementById('entTxtTarifador');
    const badge = document.getElementById('entBadgeTarifador');

    // 1. Tarifadores
    try {
        let qT = sb
            .from('tarifadores')
            .select('id, nome, preco_carregamento, data_importacao, data_inicio, data_fim, ativo, filial_id, operacao')
            .order('ativo', { ascending: false })
            .order('data_inicio', { ascending: false })
            .order('data_importacao', { ascending: false });

        if (typeof window.aplicarFiltroFilial === 'function') qT = window.aplicarFiltroFilial(qT);
        else if (filialId) qT = qT.eq('filial_id', Number(filialId));

        const { data, error } = await qT;
        if (error) throw error;

        _entTarifaCache.clear();
        if (data && data.length > 0) {
            for (let i = 0; i < data.length; i++) {
                const { data: det, error: errDet } = await sb
                    .from('tarifadores')
                    .select('dados')
                    .eq('id', data[i].id)
                    .single();
                data[i].dados = (!errDet && det && Array.isArray(det.dados)) ? det.dados : [];
            }
            window._entState.tarifadoresLista = data;
            window._entState.tarifadoresAtivos = data.filter(t => t.ativo === true);
            window._entState.tarifadorPadrao = window._entState.tarifadoresAtivos[0] || data[0];

            if (txtBadge) {
                const qtdAtivas = window._entState.tarifadoresAtivos.length;
                txtBadge.textContent = qtdAtivas > 1
                    ? `${window._entState.tarifadorPadrao.nome.split(' - ')[0]} (${qtdAtivas} ativas)`
                    : window._entState.tarifadorPadrao.nome;
            }
            if (badge) {
                badge.className = 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-2';
            }
        } else {
            window._entState.tarifadoresLista = [];
            window._entState.tarifadoresAtivos = [];
            window._entState.tarifadorPadrao = null;
            if (txtBadge) txtBadge.textContent = 'Valor CT-e (Sem Tarifador)';
        }
    } catch (e) {
        console.error('[Entregáveis] Erro tarifadores:', e);
        if (txtBadge) txtBadge.textContent = 'Erro no Tarifador';
    }

    // 2. Gruas próprias + Metas Gerenciais em paralelo
    try {
        const filialMeta = filialId || 'CENTRAL';
        const [resGruas, resMetas] = await Promise.all([
            sb.from('config_gruas').select('codigos, tipo_frente'),
            sb.from('metas_gerenciais').select('meta_diaria_transporte, meta_diaria_carregamento').eq('filial_id', filialMeta).maybeSingle()
        ]);

        window._entState.gruasProprias = new Map();
        if (resGruas.data) {
            resGruas.data.forEach(g => {
                const tipo = String(g.tipo_frente || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                if (tipo.includes('PROPRIA') && g.codigos) {
                    g.codigos.split(',').forEach(c => {
                        const cod = c.trim().toUpperCase().replace(/[-\s]/g, '');
                        if (cod && cod !== 'OUTRAS' && cod !== 'OUTROS' && cod !== '0') {
                            window._entState.gruasProprias.set(cod, true);
                        }
                    });
                }
            });
        }

        if (resMetas.data) {
            window._entState.metaDiariaTransp = parseFloat(resMetas.data.meta_diaria_transporte) || 0;
            window._entState.metaDiariaCarreg = parseFloat(resMetas.data.meta_diaria_carregamento) || 0;
        } else {
            const local = JSON.parse(localStorage.getItem(`metas_gerenciais_${filialMeta}`) || 'null');
            window._entState.metaDiariaTransp = local ? (parseFloat(local.meta_diaria_transporte) || 0) : 0;
            window._entState.metaDiariaCarreg = local ? (parseFloat(local.meta_diaria_carregamento) || 0) : 0;
        }
    } catch (e) {
        console.error('[Entregáveis] Erro gruas/metas:', e);
    }
}

function _entTabelaVigente(t, dataKey) {
    if (!dataKey) return true;
    const ini = t.data_inicio ? String(t.data_inicio).slice(0, 10) : (t.data_importacao ? String(t.data_importacao).slice(0, 10) : '1900-01-01');
    const fim = t.data_fim ? String(t.data_fim).slice(0, 10) : '9999-12-31';
    return dataKey >= ini && dataKey <= fim;
}

function _entSelecionarTabela(tipoConjunto = '', operacao = '', dataKey = '') {
    const todas = window._entState.tarifadoresLista || [];
    if (!todas.length) return window._entState.tarifadorPadrao;

    const ordenar = (lst) => [...lst].sort((a, b) => {
        const iA = a.data_inicio ? String(a.data_inicio).slice(0, 10) : (a.data_importacao ? String(a.data_importacao).slice(0, 10) : '');
        const iB = b.data_inicio ? String(b.data_inicio).slice(0, 10) : (b.data_importacao ? String(b.data_importacao).slice(0, 10) : '');
        if (iB !== iA) return iB.localeCompare(iA);
        return (b.ativo ? 1 : 0) - (a.ativo ? 1 : 0);
    });

    const escolher = (listaBase) => {
        if (!listaBase.length) return null;
        const tipoStr = String(tipoConjunto || '').toUpperCase();
        const opStr = String(operacao || '').trim().toUpperCase();
        const filialAtual = _entGetFilialId();
        let termo = '';
        if (tipoStr.includes('BI') || tipoStr.includes('BTSD')) termo = 'BITREM';
        else if (tipoStr.includes('TRI') || tipoStr.includes('TTSD')) termo = 'TRITREM';
        const ord = ordenar(listaBase);

        if (filialAtual === '6') {
            const opAlvo = opStr === 'MG' ? 'MG' : 'BA';
            const termoF6 = opAlvo === 'BA' ? 'TRITREM' : (termo || 'TRITREM');
            const mOp = (t) => {
                const tOp = t.operacao ? String(t.operacao).trim().toUpperCase() : '';
                if (tOp) return tOp === opAlvo;
                const n = String(t.nome || '').toUpperCase();
                return opAlvo === 'MG' ? (n.includes('[OP MG]') || n.includes(' MG')) : (n.includes('[OP BA]') || n.includes(' BA') || !n.includes('MG'));
            };
            const mVeic = (t) => {
                const n = String(t.nome || '').toUpperCase();
                return termoF6 === 'BITREM' ? (n.includes('BITREM') || n.includes('BI-TREM')) : (n.includes('TRITREM') || n.includes('TRI-TREM'));
            };
            return ord.find(t => String(t.filial_id) === '6' && mOp(t) && mVeic(t))
                || ord.find(t => mOp(t) && mVeic(t))
                || ord.find(t => String(t.filial_id) === '6' && mOp(t))
                || ord[0];
        }

        if (termo) {
            const enc = ord.find(t => String(t.nome || '').toUpperCase().includes(termo) && (!filialAtual || String(t.filial_id) === filialAtual))
                || ord.find(t => String(t.nome || '').toUpperCase().includes(termo));
            if (enc) return enc;
        }
        if (filialAtual) {
            const f = ord.find(t => String(t.filial_id) === filialAtual);
            if (f) return f;
        }
        return ord[0];
    };

    if (dataKey) {
        const vig = todas.filter(t => _entTabelaVigente(t, dataKey));
        if (vig.length) return escolher(vig);
    }
    if (window._entState.tarifadoresAtivos.length) return escolher(window._entState.tarifadoresAtivos);
    return escolher(todas) || window._entState.tarifadorPadrao;
}

function _entCalcularTarifa(asfalto, terra, distDb, tipoConj, op, dataKey) {
    const tabela = _entSelecionarTabela(tipoConj, op, dataKey);
    if (!tabela || !Array.isArray(tabela.dados) || !tabela.dados.length) return 0;

    const aVal = _entNum(asfalto);
    const tVal = _entNum(terra);
    const dVal = _entNum(distDb);
    const cacheKey = `${tabela.id}_${aVal}_${tVal}_${dVal}`;
    if (_entTarifaCache.has(cacheKey)) return _entTarifaCache.get(cacheKey);

    const dados = tabela.dados;
    const isRaio = dados[0].is_raio || dados[0].raio_inicial !== undefined;
    let res = 0;

    if (isRaio) {
        const dist = (aVal + tVal) > 0 ? (aVal + tVal) : dVal;
        const distArr = Math.round(dist * 100) / 100;
        let enc = dados.find(t => distArr >= parseFloat(t.raio_inicial) && distArr <= parseFloat(t.raio_final));
        if (!enc) {
            const ord = [...dados].sort((a, b) => parseFloat(a.raio_final) - parseFloat(b.raio_final));
            enc = ord.find(t => parseFloat(t.raio_final) >= distArr) || ord[ord.length - 1];
        }
        res = enc ? (parseFloat(enc.tarifa) || 0) : 0;
    } else {
        const aLim = [...new Set(dados.map(d => parseFloat(d.asfalto)))].sort((a, b) => a - b);
        const tLim = [...new Set(dados.map(d => parseFloat(d.terra)))].sort((a, b) => a - b);
        const nomeUp = String(tabela.nome || '').toUpperCase();
        const isLencois = _entGetFilialId() === '5' || nomeUp.includes('LENÇÓIS') || nomeUp.includes('LENCOIS');

        let aFaixa = isLencois ? [...aLim].reverse().find(l => aVal >= l) : aLim.find(l => aVal <= l);
        let tFaixa = tLim.find(l => tVal <= l);
        if (aFaixa === undefined) aFaixa = isLencois ? aLim[0] : aLim[aLim.length - 1];
        if (tFaixa === undefined) tFaixa = tLim[tLim.length - 1];

        const enc = dados.find(t => parseFloat(t.asfalto) === aFaixa && parseFloat(t.terra) === tFaixa);
        res = enc ? (parseFloat(enc.tarifa) || 0) : 0;
    }

    _entTarifaCache.set(cacheKey, res);
    return res;
}

function _entPrecoCarreg(tipoConj, op, dataKey) {
    const tabela = _entSelecionarTabela(tipoConj, op, dataKey);
    if (tabela && tabela.preco_carregamento !== undefined && tabela.preco_carregamento !== null) {
        return parseFloat(tabela.preco_carregamento) || 0;
    }
    return parseFloat(window._entState.tarifadorPadrao?.preco_carregamento) || 0;
}

// =========================================================================
// INICIALIZAÇÃO, ATALHOS E NAVEGAÇÃO FLUIDA
// =========================================================================
window.initGerencialEntregaveis = async function() {
    const badgeFilial = document.getElementById('entBadgeFilial');
    if (badgeFilial) badgeFilial.textContent = _entGetFilialNome();

    // Atualiza label do cliente no filtro de planos
    const cfg = _entGetConfigCliente();
    const selResp = document.getElementById('entFiltroRespPlano');
    if (selResp) {
        selResp.innerHTML = `
            <option value="">Todas Responsabilidades</option>
            <option value="CLIENTE">${cfg.cliente}</option>
            <option value="SERRANALOG">${cfg.serranalog}</option>
            <option value="OUTROS">OUTROS</option>
        `;
    }

    // Regra principal: abre do dia 1 do mês vigente até o dia atual
    const hoje = new Date();
    const primeiroDiaMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    const inpIni = document.getElementById('entDataInicio');
    const inpFim = document.getElementById('entDataFim');
    if (inpIni) inpIni.value = _entDataISO(primeiroDiaMes);
    if (inpFim) inpFim.value = _entDataISO(hoje);

    window.addEventListener('resize', () => {
        Object.values(window._entCharts).forEach(ch => {
            if (ch && !ch.isDisposed()) ch.resize();
        });
    });

    await _entCarregarBaseConfig();
    await window.carregarDadosEntregaveis();
};

window.entAplicarAtalhoData = function(tipo) {
    const hoje = new Date();
    let ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    let fim = new Date(hoje);

    if (tipo === '7d') {
        ini = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 6);
    } else if (tipo === '15d') {
        ini = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 14);
    } else if (tipo === 'mes_anterior') {
        ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
        fim = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
    }

    document.getElementById('entDataInicio').value = _entDataISO(ini);
    document.getElementById('entDataFim').value = _entDataISO(fim);

    document.querySelectorAll('.ent-btn-atalho').forEach(btn => {
        const ativo = btn.getAttribute('data-atalho') === tipo;
        btn.className = ativo
            ? 'ent-btn-atalho px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-600 text-white border border-sky-500 transition'
            : 'ent-btn-atalho px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-slate-300 hover:bg-slate-700 border border-slate-700 transition';
    });

    window.carregarDadosEntregaveis();
};

window.entTrocarAba = function(aba) {
    window._entState.abaAtual = aba;

    document.querySelectorAll('.ent-tab-btn').forEach(btn => {
        const ativo = btn.getAttribute('data-tab') === aba;
        btn.className = ativo
            ? 'ent-tab-btn px-4 py-2 rounded-xl text-xs font-extrabold transition flex items-center gap-2 bg-sky-600 text-white shadow-lg'
            : 'ent-tab-btn px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 text-slate-400 hover:text-white hover:bg-slate-800';
    });

    const mapaSec = {
        geral: 'entSecGeral',
        faturamento: 'entSecFaturamento',
        perdas: 'entSecPerdas',
        planos: 'entSecPlanos'
    };

    Object.entries(mapaSec).forEach(([k, id]) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('hidden', k !== aba);
    });

    // Redimensiona gráficos recém-exibidos suavemente
    requestAnimationFrame(() => {
        _entRenderizarGraficosDaAba(aba);
        Object.values(window._entCharts).forEach(ch => {
            if (ch && !ch.isDisposed()) ch.resize();
        });
    });
};

window.entToggleModoApresentacao = function() {
    const el = document.getElementById('entContainerPrincipal');
    if (!el) return;
    if (!document.fullscreenElement) {
        if (el.requestFullscreen) el.requestFullscreen();
    } else {
        if (document.exitFullscreen) document.exitFullscreen();
    }
};

// =========================================================================
// CARREGAMENTO DE DADOS DO SUPABASE
// =========================================================================
window.carregarDadosEntregaveis = async function() {
    const sb = _entGetSupabase();
    const dataIni = document.getElementById('entDataInicio')?.value || '';
    const dataFim = document.getElementById('entDataFim')?.value || '';
    if (!sb || !dataIni || !dataFim) return;

    const icon = document.getElementById('entIconProcessar');
    const resumoTxt = document.getElementById('entPeriodoResumoTxt');
    if (icon) icon.classList.add('fa-spin');
    if (resumoTxt) resumoTxt.textContent = 'Processando dados do período...';

    try {
        const filialId = _entGetFilialId();

        // 1. Buscar Perdas + Planos de Ação
        let qPerdas = sb
            .from('logistica_controle_perdas')
            .select('*')
            .gte('data', dataIni)
            .lte('data', dataFim)
            .order('data', { ascending: false })
            .order('hora_inicio', { ascending: false })
            .limit(5000);
        if (filialId) qPerdas = qPerdas.eq('filial_id', filialId);

        // 2. Contar Viagens com margem de segurança no created_at
        const dtIniObj = new Date(dataIni + 'T00:00:00');
        dtIniObj.setDate(dtIniObj.getDate() - 15);
        const dtFimObj = new Date(dataFim + 'T23:59:59');
        dtFimObj.setDate(dtFimObj.getDate() + 10);
        const strMinISO = _entDataISO(dtIniObj) + 'T00:00:00';
        const strMaxISO = _entDataISO(dtFimObj) + 'T23:59:59';

        let qCount = sb
            .from('historico_viagens')
            .select('*', { count: 'exact', head: true })
            .gte('created_at', strMinISO)
            .lte('created_at', strMaxISO);
        if (typeof window.aplicarFiltroLocal === 'function') qCount = window.aplicarFiltroLocal(qCount);
        else if (filialId) qCount = qCount.eq('filial_id', parseInt(filialId, 10));

        const [resPerdas, resCount] = await Promise.all([qPerdas, qCount]);
        if (resPerdas.error) throw resPerdas.error;
        if (resCount.error) throw resCount.error;

        window._entState.perdasBrutas = resPerdas.data || [];

        let viagensBrutas = [];
        const totalCount = resCount.count || 0;
        if (totalCount > 0) {
            const step = 1000;
            const promises = [];
            for (let from = 0; from < totalCount; from += step) {
                let qV = sb
                    .from('historico_viagens')
                    .select('transportadora, fornecedor, operacao, placa, tipo_conjunto, grua, pesoLiquido, volumeReal, distanciaAsfalto, distanciaTerra, distancia_total, created_at, dtFimDescarFabrica, dataDaBaseExcel, valor_cte')
                    .gte('created_at', strMinISO)
                    .lte('created_at', strMaxISO)
                    .range(from, from + step - 1);
                if (typeof window.aplicarFiltroLocal === 'function') qV = window.aplicarFiltroLocal(qV);
                else if (filialId) qV = qV.eq('filial_id', parseInt(filialId, 10));
                promises.push(qV);
            }
            const resAll = await Promise.all(promises);
            resAll.forEach(r => { if (r.data) viagensBrutas = viagensBrutas.concat(r.data); });
        }

        window._entState.viagensBrutas = viagensBrutas;
        window.entRecalcularSemRecarregar();

        if (resumoTxt) {
            resumoTxt.textContent = `Período: ${_entDataBR(dataIni)} a ${_entDataBR(dataFim)}`;
        }
    } catch (err) {
        console.error('[Entregáveis] Erro ao carregar:', err);
        if (resumoTxt) resumoTxt.textContent = 'Erro ao carregar dados';
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'error', title: 'Erro ao carregar Entregáveis', text: err.message, background: '#1e293b', color: '#f8fafc' });
        }
    } finally {
        if (icon) icon.classList.remove('fa-spin');
    }
};

// =========================================================================
// MOTOR DE CONSOLIDAÇÃO (FATURAMENTO + VOLUME + PERDAS + PLANOS)
// =========================================================================
window.entRecalcularSemRecarregar = function() {
    const dataIni = document.getElementById('entDataInicio')?.value || '';
    const dataFim = document.getElementById('entDataFim')?.value || '';
    const baseHoras = Math.max(1, parseFloat(document.getElementById('entBaseHorasDia')?.value) || 24);
    const isFilial6 = _entGetFilialId() === '6';

    const mapaDia = {};
    let fatTransp = 0, fatCarreg = 0, volTransp = 0, volCarreg = 0;
    let viagTransp = 0, viagCarreg = 0, somaDmt = 0;
    const resumoF6 = { BA: { fat: 0, vol: 0, viagens: 0 }, MG: { fat: 0, vol: 0, viagens: 0 } };

    // 1. Processar Viagens (Transporte + Carregamento)
    window._entState.viagensBrutas.forEach(r => {
        const tr = String(r.transportadora || '').trim().toUpperCase();
        const isSerrana = tr.includes('SERRANALOG') || tr.includes('SERRANA LOG') || tr.includes('SERRANA');
        const isNossaGrua = _entIsNossaGrua(r.grua);
        if (!isSerrana && !isNossaGrua) return;

        const dtFim = r.dtFimDescarFabrica && String(r.dtFimDescarFabrica).trim() !== '' && String(r.dtFimDescarFabrica).trim() !== '-' ? r.dtFimDescarFabrica : null;
        const dtBase = r.dataDaBaseExcel && String(r.dataDaBaseExcel).trim() !== '' && String(r.dataDaBaseExcel).trim() !== '-' ? r.dataDaBaseExcel : null;
        const keyData = _entNormDataKey(dtFim || dtBase || r.created_at);
        if (!keyData || (dataIni && keyData < dataIni) || (dataFim && keyData > dataFim)) return;

        const vol = _entNum(r.volumeReal) > 0 ? _entNum(r.volumeReal) : _entNum(r.pesoLiquido);
        const asfalto = _entNum(r.distanciaAsfalto);
        const terra = _entNum(r.distanciaTerra);
        const distDb = _entNum(r.distancia_total);
        const dmt = (asfalto + terra) > 0 ? (asfalto + terra) : distDb;
        const tipoConj = String(r.tipo_conjunto || '').trim().toUpperCase();
        const op = isFilial6 ? _entIdentificarOperacaoF6(r) : String(r.operacao || '');
        const placa = String(r.placa || '').trim().toUpperCase();

        let recT = 0;
        if (isSerrana) {
            if (window._entState.tarifadorPadrao) {
                recT = _entCalcularTarifa(asfalto, terra, distDb, tipoConj, op, keyData) * vol;
            } else {
                recT = _entNum(r.valor_cte);
            }
        }
        const recC = isNossaGrua ? (vol * _entPrecoCarreg(tipoConj, op, keyData)) : 0;

        if (!mapaDia[keyData]) {
            mapaDia[keyData] = {
                dataKey: keyData,
                fatTransp: 0, fatCarreg: 0, fatTotal: 0,
                volTransp: 0, volCarreg: 0,
                viagTransp: 0, viagCarreg: 0,
                somaDmt: 0, placas: new Set(),
                caixaMedia: 0, dmtMedia: 0, tarifaMedia: 0, prodHora: 0,
                minParados: 0, volPerdido: 0, valPerdido: 0
            };
        }

        const d = mapaDia[keyData];
        if (isSerrana) {
            d.fatTransp += recT;
            d.volTransp += vol;
            d.viagTransp += 1;
            d.somaDmt += dmt;
            if (placa && placa !== 'N/A' && placa !== '-') d.placas.add(placa);

            fatTransp += recT;
            volTransp += vol;
            viagTransp += 1;
            somaDmt += dmt;
        }
        if (isNossaGrua) {
            d.fatCarreg += recC;
            d.volCarreg += vol;
            d.viagCarreg += 1;

            fatCarreg += recC;
            volCarreg += vol;
            viagCarreg += 1;
        }
        d.fatTotal = d.fatTransp + d.fatCarreg;

        if (isFilial6) {
            const b = op === 'MG' ? resumoF6.MG : resumoF6.BA;
            b.fat += (recT + recC);
            b.vol += vol;
            b.viagens += 1;
        }
    });

    // 2. Métricas diárias e médias do período
    let somaProdHora = 0, diasComProd = 0;
    Object.values(mapaDia).forEach(d => {
        const qtdFrotas = Math.max(1, d.placas.size);
        d.caixaMedia = d.viagTransp > 0 ? (d.volTransp / d.viagTransp) : 0;
        d.dmtMedia = d.viagTransp > 0 ? (d.somaDmt / d.viagTransp) : 0;
        d.tarifaMedia = d.volTransp > 0 ? (d.fatTransp / d.volTransp) : 0;
        d.prodHora = (d.volTransp / qtdFrotas) / baseHoras;
        if (d.volTransp > 0) {
            somaProdHora += d.prodHora;
            diasComProd += 1;
        }
    });

    const caixaMediaPer = viagTransp > 0 ? (volTransp / viagTransp) : 0;
    const dmtMediaPer = viagTransp > 0 ? (somaDmt / viagTransp) : 0;
    const tarifaMediaPer = volTransp > 0 ? (fatTransp / volTransp) : 0;
    const prodHoraMediaPer = diasComProd > 0 ? (somaProdHora / diasComProd) : 0;

    // 3. Cruzar Perdas e Planos de Ação
    let valorPerdido = 0, volPerdido = 0, viagPerdidas = 0, minParados = 0;
    let valPerdCliente = 0, valPerdSerrana = 0, valPerdOutros = 0;
    let qtdPlanosPreenchidos = 0;
    const porMotivo = {};

    const perdasCalc = window._entState.perdasBrutas.map(item => {
        const keyData = _entNormDataKey(item.data_inicio || item.data);
        const mins = _entMinutosPerda(item);
        const horasDec = mins / 60;
        const infoDia = mapaDia[keyData];

        const caixa = (infoDia && infoDia.volTransp > 0) ? infoDia.caixaMedia : caixaMediaPer;
        const tarifa = (infoDia && infoDia.volTransp > 0) ? infoDia.tarifaMedia : tarifaMediaPer;
        const prodH = (infoDia && infoDia.volTransp > 0) ? infoDia.prodHora : prodHoraMediaPer;

        const volComp = horasDec * prodH;
        const viagPerd = caixa > 0 ? (volComp / caixa) : 0;
        const valComp = volComp * tarifa;
        const respCat = _entClassificarResp(item.vcc_x_srl);
        const temPlano = Boolean(item.plano_acao && String(item.plano_acao).trim().length > 2);

        valorPerdido += valComp;
        volPerdido += volComp;
        viagPerdidas += viagPerd;
        minParados += mins;

        if (respCat === 'CLIENTE') valPerdCliente += valComp;
        else if (respCat === 'SERRANALOG') valPerdSerrana += valComp;
        else valPerdOutros += valComp;

        if (temPlano) qtdPlanosPreenchidos += 1;

        if (!mapaDia[keyData] && keyData) {
            mapaDia[keyData] = {
                dataKey: keyData,
                fatTransp: 0, fatCarreg: 0, fatTotal: 0,
                volTransp: 0, volCarreg: 0, viagTransp: 0, viagCarreg: 0,
                somaDmt: 0, placas: new Set(),
                caixaMedia: caixaMediaPer, dmtMedia: dmtMediaPer, tarifaMedia: tarifaMediaPer, prodHora: prodHoraMediaPer,
                minParados: 0, volPerdido: 0, valPerdido: 0
            };
        }
        if (mapaDia[keyData]) {
            mapaDia[keyData].minParados += mins;
            mapaDia[keyData].volPerdido += volComp;
            mapaDia[keyData].valPerdido += valComp;
        }

        const motivo = String(item.tipo_perda || 'NÃO INFORMADO').trim().toUpperCase();
        if (!porMotivo[motivo]) {
            porMotivo[motivo] = { motivo, qtd: 0, min: 0, vol: 0, val: 0, comPlano: 0 };
        }
        porMotivo[motivo].qtd += 1;
        porMotivo[motivo].min += mins;
        porMotivo[motivo].vol += volComp;
        porMotivo[motivo].val += valComp;
        if (temPlano) porMotivo[motivo].comPlano += 1;

        return {
            ...item,
            _keyData: keyData,
            _minutos: mins,
            _respCat: respCat,
            _volComprometido: volComp,
            _viagensPerdidas: viagPerd,
            _valorPerdido: valComp,
            _temPlano: temPlano
        };
    });

    // 4. Montar linha do tempo completa do período selecionado
    const resumoDiario = [];
    const dtCursor = new Date(dataIni + 'T00:00:00');
    const dtLimit = new Date(dataFim + 'T00:00:00');
    let qtdDiasPeriodo = 0;

    while (dtCursor <= dtLimit) {
        const k = _entDataISO(dtCursor);
        qtdDiasPeriodo += 1;
        if (mapaDia[k]) {
            resumoDiario.push(mapaDia[k]);
        } else {
            resumoDiario.push({
                dataKey: k,
                fatTransp: 0, fatCarreg: 0, fatTotal: 0,
                volTransp: 0, volCarreg: 0, viagTransp: 0, viagCarreg: 0,
                caixaMedia: 0, dmtMedia: 0, tarifaMedia: 0,
                minParados: 0, volPerdido: 0, valPerdido: 0
            });
        }
        dtCursor.setDate(dtCursor.getDate() + 1);
    }

    const metaPeriodoTransp = window._entState.metaDiariaTransp * qtdDiasPeriodo;
    const metaPeriodoCarreg = window._entState.metaDiariaCarreg * qtdDiasPeriodo;
    const metaPeriodoTotal = metaPeriodoTransp + metaPeriodoCarreg;

    window._entState.resumoDiario = resumoDiario;
    window._entState.perdasCalculadas = perdasCalc;
    window._entState.motivosResumo = Object.values(porMotivo).sort((a, b) => b.val - a.val);
    window._entState.totais = {
        fatTransp,
        fatCarreg,
        fatTotal: fatTransp + fatCarreg,
        volTransp,
        volCarreg,
        viagTransp,
        viagCarreg,
        metaPeriodoTransp,
        metaPeriodoCarreg,
        metaPeriodoTotal,
        valorPerdido,
        volPerdido,
        viagPerdidas,
        minParados,
        valPerdCliente,
        valPerdSerrana,
        valPerdOutros,
        caixaMedia: caixaMediaPer,
        dmtMedia: dmtMediaPer,
        tarifaMedia: tarifaMediaPer,
        diasOperados: Math.max(1, diasComProd),
        qtdPlanosPreenchidos,
        resumoF6
    };

    _entRenderizarKPIs();
    _entRenderizarDestaquesExec();
    _entRenderizarTabelaDiaria();
    _entRenderizarTabelaMotivos();
    window.entRenderizarPlanosAcao();
    _entRenderizarGraficosDaAba(window._entState.abaAtual);
};

// =========================================================================
// RENDERIZAÇÃO DE KPIS E LISTAS
// =========================================================================
function _entRenderizarKPIs() {
    const t = window._entState.totais;
    const cfg = _entGetConfigCliente();
    const totalPerdasReg = window._entState.perdasCalculadas.length;

    const atingFat = t.metaPeriodoTotal > 0 ? (t.fatTotal / t.metaPeriodoTotal) * 100 : 0;
    const potencial = t.fatTotal + t.valorPerdido;
    const eficCaptura = potencial > 0 ? (t.fatTotal / potencial) * 100 : 100;
    const cobPlanos = totalPerdasReg > 0 ? (t.qtdPlanosPreenchidos / totalPerdasReg) * 100 : 0;

    document.getElementById('entKpiFatTotal').textContent = _entMoney(t.fatTotal);
    document.getElementById('entKpiFatMetaTxt').textContent = `Meta Período: ${_entMoney(t.metaPeriodoTotal)}`;
    const elAting = document.getElementById('entKpiFatAting');
    elAting.textContent = `${atingFat.toFixed(1)}%`;
    elAting.className = `font-mono font-extrabold ${atingFat >= 100 ? 'text-emerald-400' : (atingFat >= 85 ? 'text-amber-400' : 'text-rose-400')}`;
    const bar = document.getElementById('entBarFatAting');
    bar.style.width = `${Math.min(100, Math.max(0, atingFat))}%`;
    bar.className = `h-full rounded-full transition-all duration-500 ${atingFat >= 100 ? 'bg-emerald-500' : (atingFat >= 85 ? 'bg-amber-400' : 'bg-rose-500')}`;
    document.getElementById('entKpiFatTransp').textContent = _entMoney(t.fatTransp);
    document.getElementById('entKpiFatCarreg').textContent = _entMoney(t.fatCarreg);

    document.getElementById('entKpiValorPerdido').textContent = _entMoney(t.valorPerdido);
    document.getElementById('entKpiPerdaSub').textContent = `${_entFmt(t.volPerdido, 1)} m³ comprometidos • ${_entHHMM(t.minParados)} paradas`;
    document.getElementById('entKpiPerdaCli').innerHTML = `${cfg.cliente}: <b>${_entMoney(t.valPerdCliente)}</b>`;
    document.getElementById('entKpiPerdaSrl').innerHTML = `Serrana: <b>${_entMoney(t.valPerdSerrana)}</b>`;

    document.getElementById('entKpiFatPotencial').textContent = _entMoney(potencial);
    document.getElementById('entKpiGapPotencial').textContent = `Eficiência de captura: ${eficCaptura.toFixed(1)}% do potencial`;
    document.getElementById('entKpiViagensPerdidas').textContent = `≈ ${_entFmt(t.viagPerdidas, 1)} viagens`;

    document.getElementById('entKpiVolTransp').textContent = `${_entFmt(t.volTransp, 1)} m³`;
    document.getElementById('entKpiVolCarreg').textContent = `Volume Carregado: ${_entFmt(t.volCarreg, 1)} m³`;
    document.getElementById('entKpiViagTransp').textContent = t.viagTransp.toLocaleString('pt-BR');
    document.getElementById('entKpiViagCarreg').textContent = t.viagCarreg.toLocaleString('pt-BR');

    document.getElementById('entParamCaixa').textContent = `${_entFmt(t.caixaMedia, 2)} m³`;
    document.getElementById('entParamDmt').textContent = `${_entFmt(t.dmtMedia, 1)} km`;
    document.getElementById('entParamTarifa').textContent = `${_entMoney(t.tarifaMedia)}/m³`;
    document.getElementById('entParamMediaDiaFat').textContent = _entMoney(t.fatTotal / t.diasOperados);
    document.getElementById('entParamDiasOperados').textContent = `${t.diasOperados} dia(s) com prod.`;
    document.getElementById('entParamHorasParadas').textContent = _entHHMM(t.minParados);
    document.getElementById('entParamQtdPerdas').textContent = `${totalPerdasReg} ocorrência(s)`;
    document.getElementById('entParamCoberturaPlanos').textContent = `${cobPlanos.toFixed(0)}%`;
    document.getElementById('entParamPlanosQtd').textContent = `${t.qtdPlanosPreenchidos} de ${totalPerdasReg} com plano`;

    const badgePlanos = document.getElementById('entBadgeQtdPlanos');
    if (badgePlanos) badgePlanos.textContent = t.qtdPlanosPreenchidos;

    // Painel BA x MG exclusivo Filial 6
    const painelF6 = document.getElementById('entPainelFilial6');
    if (painelF6) {
        if (_entGetFilialId() === '6') {
            painelF6.classList.remove('hidden');
            painelF6.classList.add('grid');
            const totF6 = t.resumoF6.BA.fat + t.resumoF6.MG.fat;
            const shBA = totF6 > 0 ? (t.resumoF6.BA.fat / totF6) * 100 : 0;
            const shMG = totF6 > 0 ? (t.resumoF6.MG.fat / totF6) * 100 : 0;

            document.getElementById('entF6BaTotal').textContent = _entMoney(t.resumoF6.BA.fat);
            document.getElementById('entF6BaDet').textContent = `${t.resumoF6.BA.viagens} viagens • ${_entFmt(t.resumoF6.BA.vol, 1)} m³`;
            document.getElementById('entF6BaShare').textContent = `${shBA.toFixed(1)}%`;

            document.getElementById('entF6MgTotal').textContent = _entMoney(t.resumoF6.MG.fat);
            document.getElementById('entF6MgDet').textContent = `${t.resumoF6.MG.viagens} viagens • ${_entFmt(t.resumoF6.MG.vol, 1)} m³`;
            document.getElementById('entF6MgShare').textContent = `${shMG.toFixed(1)}%`;
        } else {
            painelF6.classList.add('hidden');
            painelF6.classList.remove('grid');
        }
    }
}

function _entRenderizarDestaquesExec() {
    const elOfensores = document.getElementById('entListaTopOfensores');
    const elPlanos = document.getElementById('entListaDestaquesPlanos');
    const totalPerda = window._entState.totais.valorPerdido;
    const top5 = window._entState.motivosResumo.slice(0, 5);

    if (elOfensores) {
        if (!top5.length) {
            elOfensores.innerHTML = `<div class="text-center text-slate-500 text-xs py-8">Nenhuma perda registrada no período.</div>`;
        } else {
            elOfensores.innerHTML = top5.map((m, idx) => {
                const pct = totalPerda > 0 ? (m.val / totalPerda) * 100 : 0;
                return `
                    <div class="bg-slate-900/70 border border-slate-700/60 rounded-xl p-3">
                        <div class="flex justify-between items-center text-xs mb-1.5">
                            <span class="font-bold text-white flex items-center gap-2">
                                <span class="w-5 h-5 rounded-md bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center text-[10px] font-mono">${idx + 1}</span>
                                ${_entEsc(m.motivo)}
                            </span>
                            <span class="font-mono font-black text-rose-400">${_entMoney(m.val)}</span>
                        </div>
                        <div class="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden mb-1.5">
                            <div class="h-full bg-gradient-to-r from-rose-600 to-pink-400 rounded-full" style="width: ${pct.toFixed(1)}%"></div>
                        </div>
                        <div class="flex justify-between text-[10px] text-slate-400 font-mono">
                            <span>${m.qtd} ocorr. • ${_entHHMM(m.min)} • ${_entFmt(m.vol, 1)} m³</span>
                            <span class="text-slate-300 font-bold">${pct.toFixed(1)}% do total</span>
                        </div>
                    </div>
                `;
            }).join('');
        }
    }

    if (elPlanos) {
        const comPlano = window._entState.perdasCalculadas
            .filter(p => p._temPlano)
            .sort((a, b) => b._valorPerdido - a._valorPerdido)
            .slice(0, 6);

        if (!comPlano.length) {
            elPlanos.innerHTML = `<div class="text-center text-slate-500 text-xs py-8">Nenhum plano de ação cadastrado nos registros deste período.</div>`;
        } else {
            elPlanos.innerHTML = comPlano.map(p => `
                <div class="bg-slate-900/70 border border-emerald-500/25 rounded-xl p-3 hover:border-emerald-500/50 transition">
                    <div class="flex justify-between items-center gap-2 mb-1">
                        <span class="text-[11px] font-extrabold text-white truncate">${_entEsc(p.tipo_perda || 'PERDA')} • <span class="text-sky-400 font-mono">${_entEsc(p.frota || '-')}</span></span>
                        <span class="text-[11px] font-mono font-bold text-rose-400 whitespace-nowrap">${_entMoney(p._valorPerdido)}</span>
                    </div>
                    <p class="text-xs text-emerald-300 leading-relaxed font-medium">
                        <i class="fas fa-check-circle mr-1 text-emerald-400"></i> ${_entEsc(p.plano_acao)}
                    </p>
                    <div class="mt-1.5 text-[10px] text-slate-500 font-mono flex justify-between">
                        <span>${_entDataBR(p._keyData)} • ${_entEsc(p.vcc_x_srl || '-')}</span>
                        <span>${_entHHMM(p._minutos)}</span>
                    </div>
                </div>
            `).join('');
        }
    }
}

function _entRenderizarTabelaDiaria() {
    const tbody = document.getElementById('entTbodyDiario');
    const status = document.getElementById('entStatusTabelaDiaria');
    const lista = [...window._entState.resumoDiario].reverse();
    if (status) status.textContent = `${lista.length} dia(s)`;
    if (!tbody) return;

    if (!lista.length) {
        tbody.innerHTML = `<tr><td colspan="10" class="p-8 text-center text-slate-400">Sem dados no período selecionado.</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map((d, idx) => {
        const bg = idx % 2 === 0 ? 'bg-slate-800/30' : 'bg-slate-900/30';
        const potencialDia = d.fatTotal + d.valPerdido;
        return `
            <tr class="${bg} hover:bg-slate-700/40 transition">
                <td class="px-3 py-2.5 text-center font-mono font-bold text-white whitespace-nowrap">${_entDataBR(d.dataKey)}</td>
                <td class="px-3 py-2.5 text-center font-mono text-slate-300">${d.viagTransp}</td>
                <td class="px-3 py-2.5 text-right font-mono text-sky-300 whitespace-nowrap">${_entFmt(d.volTransp, 1)} m³</td>
                <td class="px-3 py-2.5 text-right font-mono text-indigo-300 whitespace-nowrap">${_entFmt(d.volCarreg, 1)} m³</td>
                <td class="px-3 py-2.5 text-right font-mono text-slate-300 whitespace-nowrap">${_entFmt(d.caixaMedia, 2)} m³</td>
                <td class="px-3 py-2.5 text-right font-mono text-slate-300 whitespace-nowrap">${_entFmt(d.dmtMedia, 1)} km</td>
                <td class="px-3 py-2.5 text-right font-mono font-bold text-emerald-400 whitespace-nowrap">${_entMoney(d.fatTotal)}</td>
                <td class="px-3 py-2.5 text-center font-mono text-slate-300">${_entHHMM(d.minParados)}</td>
                <td class="px-3 py-2.5 text-right font-mono font-bold text-rose-400 whitespace-nowrap">${_entMoney(d.valPerdido)}</td>
                <td class="px-3 py-2.5 text-right font-mono font-black text-amber-300 bg-amber-500/5 whitespace-nowrap">${_entMoney(potencialDia)}</td>
            </tr>
        `;
    }).join('');
}

function _entRenderizarTabelaMotivos() {
    const tbody = document.getElementById('entTbodyMotivos');
    const status = document.getElementById('entStatusMotivos');
    const lista = window._entState.motivosResumo;
    const totalPerda = window._entState.totais.valorPerdido;

    if (status) status.textContent = `${lista.length} motivo(s)`;
    if (!tbody) return;

    if (!lista.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400">Nenhuma perda registrada no período.</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map((m, idx) => {
        const pct = totalPerda > 0 ? (m.val / totalPerda) * 100 : 0;
        const pctPlano = m.qtd > 0 ? (m.comPlano / m.qtd) * 100 : 0;
        const bg = idx % 2 === 0 ? 'bg-slate-800/30' : 'bg-slate-900/30';
        return `
            <tr class="${bg} hover:bg-slate-700/40 transition">
                <td class="px-4 py-3 font-bold text-white">${_entEsc(m.motivo)}</td>
                <td class="px-4 py-3 text-center font-mono text-slate-300">${m.qtd}</td>
                <td class="px-4 py-3 text-center font-mono font-bold text-slate-200">${_entHHMM(m.min)}</td>
                <td class="px-4 py-3 text-right font-mono text-amber-400 font-bold">${_entFmt(m.vol, 1)} m³</td>
                <td class="px-4 py-3 text-right font-mono text-rose-400 font-black">${_entMoney(m.val)}</td>
                <td class="px-4 py-3 text-right font-mono text-slate-300">${pct.toFixed(1)}%</td>
                <td class="px-4 py-3 text-center font-mono">
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${pctPlano >= 80 ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'}">
                        ${m.comPlano}/${m.qtd} (${pctPlano.toFixed(0)}%)
                    </span>
                </td>
            </tr>
        `;
    }).join('');
}

window.entRenderizarPlanosAcao = function() {
    const grid = document.getElementById('entGridPlanosAcao');
    const contador = document.getElementById('entContadorPlanos');
    if (!grid) return;

    const busca = (document.getElementById('entBuscaPlano')?.value || '').toLowerCase().trim();
    const statusFiltro = document.getElementById('entFiltroStatusPlano')?.value || 'COM_PLANO';
    const respFiltro = document.getElementById('entFiltroRespPlano')?.value || '';

    const filtrados = window._entState.perdasCalculadas.filter(p => {
        if (statusFiltro === 'COM_PLANO' && !p._temPlano) return false;
        if (statusFiltro === 'SEM_PLANO' && p._temPlano) return false;
        if (respFiltro && p._respCat !== respFiltro) return false;
        if (busca) {
            const txt = [p.tipo_perda, p.frota, p.motorista, p.local, p.descricao, p.plano_acao, p.vcc_x_srl].join(' ').toLowerCase();
            if (!txt.includes(busca)) return false;
        }
        return true;
    }).sort((a, b) => b._valorPerdido - a._valorPerdido);

    if (contador) contador.textContent = `${filtrados.length} item(ns)`;

    if (!filtrados.length) {
        grid.innerHTML = `<div class="col-span-full bg-slate-800/50 border border-slate-700/60 rounded-2xl p-10 text-center text-slate-400 text-xs">Nenhum registro encontrado para os filtros aplicados.</div>`;
        return;
    }

    grid.innerHTML = filtrados.map(p => {
        const respBadge = p._respCat === 'CLIENTE'
            ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
            : (p._respCat === 'SERRANALOG' ? 'bg-purple-500/20 text-purple-300 border-purple-500/40' : 'bg-slate-600/30 text-slate-300 border-slate-500/40');

        const blocoPlano = p._temPlano
            ? `<div class="mt-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3">
                    <p class="text-[10px] font-extrabold uppercase tracking-wider text-emerald-400 mb-1"><i class="fas fa-check-double mr-1"></i> Plano de Ação Definido</p>
                    <p class="text-xs text-slate-100 leading-relaxed">${_entEsc(p.plano_acao)}</p>
               </div>`
            : `<div class="mt-3 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                    <p class="text-[10px] font-extrabold uppercase tracking-wider text-amber-400"><i class="fas fa-exclamation-triangle mr-1"></i> Pendente de Plano de Ação</p>
               </div>`;

        return `
            <div class="bg-slate-800/70 border border-slate-700/60 rounded-2xl p-4 shadow-lg hover:border-slate-500/80 transition flex flex-col justify-between">
                <div>
                    <div class="flex justify-between items-start gap-2">
                        <div>
                            <div class="flex flex-wrap items-center gap-1.5">
                                <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${respBadge}">${_entEsc(p.vcc_x_srl || 'OUTROS')}</span>
                                <span class="text-xs font-black text-white">${_entEsc(p.tipo_perda || 'NÃO INFORMADO')}</span>
                            </div>
                            <p class="text-[11px] text-slate-400 font-mono mt-1">
                                ${_entDataBR(p._keyData)} • Frota <b class="text-sky-400">${_entEsc(p.frota || '-')}</b> • ${_entEsc(p.motorista || '-')}
                            </p>
                        </div>
                        <div class="text-right shrink-0">
                            <div class="text-sm font-black font-mono text-rose-400">${_entMoney(p._valorPerdido)}</div>
                            <div class="text-[10px] font-mono text-amber-300">${_entHHMM(p._minutos)} • ${_entFmt(p._volComprometido, 1)} m³</div>
                        </div>
                    </div>
                    ${p.descricao ? `<p class="text-xs text-slate-300 mt-2.5 bg-slate-900/60 rounded-lg p-2.5 border border-slate-700/40"><strong class="text-slate-400">Ocorrência:</strong> ${_entEsc(p.descricao)}</p>` : ''}
                </div>
                ${blocoPlano}
            </div>
        `;
    }).join('');
};

// =========================================================================
// GRÁFICOS ECHARTS
// =========================================================================
function _entGetChart(domId, key) {
    const dom = document.getElementById(domId);
    if (!dom || typeof echarts === 'undefined') return null;
    if (window._entCharts[key] && window._entCharts[key].getDom() === dom && !window._entCharts[key].isDisposed()) {
        return window._entCharts[key];
    }
    if (window._entCharts[key] && !window._entCharts[key].isDisposed()) {
        window._entCharts[key].dispose();
    }
    window._entCharts[key] = echarts.init(dom);
    return window._entCharts[key];
}

function _entRenderizarGraficosDaAba(aba) {
    const t = window._entState.totais;
    const dias = window._entState.resumoDiario;
    const labelsDias = dias.map(d => `${d.dataKey.slice(8, 10)}/${d.dataKey.slice(5, 7)}`);
    const cfg = _entGetConfigCliente();

    if (aba === 'geral') {
        // 1. Raio-X Financeiro
        const chRaioX = _entGetChart('entChartRaioXFinanceiro', 'raioX');
        if (chRaioX) {
            const potencial = t.fatTotal + t.valorPerdido;
            chRaioX.setOption({
                backgroundColor: 'transparent',
                tooltip: {
                    trigger: 'axis',
                    axisPointer: { type: 'shadow' },
                    backgroundColor: 'rgba(15,23,42,0.95)',
                    borderColor: '#334155',
                    textStyle: { color: '#f8fafc', fontSize: 12 },
                    valueFormatter: v => _entMoney(v)
                },
                grid: { top: 30, left: '3%', right: '4%', bottom: '6%', containLabel: true },
                xAxis: {
                    type: 'category',
                    data: ['Meta Período', 'Realizado', 'Deixou Ganhar', 'Potencial'],
                    axisLabel: { color: '#cbd5e1', fontSize: 11, fontWeight: 'bold' },
                    axisLine: { lineStyle: { color: '#334155' } }
                },
                yAxis: {
                    type: 'value',
                    axisLabel: { color: '#94a3b8', fontSize: 10, formatter: v => v >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v) },
                    splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } }
                },
                series: [{
                    type: 'bar',
                    barMaxWidth: 48,
                    data: [
                        { value: Number(t.metaPeriodoTotal.toFixed(2)), itemStyle: { color: '#64748b', borderRadius: [6, 6, 0, 0] } },
                        { value: Number(t.fatTotal.toFixed(2)), itemStyle: { color: '#10b981', borderRadius: [6, 6, 0, 0] } },
                        { value: Number(t.valorPerdido.toFixed(2)), itemStyle: { color: '#f43f5e', borderRadius: [6, 6, 0, 0] } },
                        { value: Number(potencial.toFixed(2)), itemStyle: { color: '#f59e0b', borderRadius: [6, 6, 0, 0] } }
                    ],
                    label: {
                        show: true,
                        position: 'top',
                        color: '#f8fafc',
                        fontSize: 10,
                        fontWeight: 'bold',
                        formatter: p => p.value >= 1000000 ? `R$ ${(p.value / 1000000).toFixed(2)}M` : (p.value >= 1000 ? `R$ ${(p.value / 1000).toFixed(0)}k` : `R$ ${Math.round(p.value)}`)
                    }
                }]
            }, { notMerge: true });
        }

        // 2. Evolução Diária Faturamento vs Perdas
        const chEvo = _entGetChart('entChartEvolucaoExecutivos', 'evolucaoExec');
        if (chEvo) {
            const metaDia = window._entState.metaDiariaTransp + window._entState.metaDiariaCarreg;
            chEvo.setOption({
                backgroundColor: 'transparent',
                tooltip: {
                    trigger: 'axis',
                    backgroundColor: 'rgba(15,23,42,0.95)',
                    borderColor: '#334155',
                    textStyle: { color: '#f8fafc', fontSize: 12 },
                    valueFormatter: v => _entMoney(v)
                },
                legend: { top: 0, textStyle: { color: '#cbd5e1', fontSize: 11 } },
                grid: { top: 36, left: '3%', right: '3%', bottom: '5%', containLabel: true },
                xAxis: { type: 'category', data: labelsDias, axisLabel: { color: '#94a3b8', fontSize: 10 }, axisLine: { lineStyle: { color: '#334155' } } },
                yAxis: {
                    type: 'value',
                    axisLabel: { color: '#94a3b8', fontSize: 10, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v },
                    splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } }
                },
                series: [
                    { name: 'Faturamento Realizado', type: 'bar', stack: 'fin', data: dias.map(d => Number(d.fatTotal.toFixed(2))), itemStyle: { color: '#0ea5e9', borderRadius: [0, 0, 0, 0] }, barMaxWidth: 32 },
                    { name: 'Deixou de Ganhar', type: 'bar', stack: 'fin', data: dias.map(d => Number(d.valPerdido.toFixed(2))), itemStyle: { color: '#f43f5e', borderRadius: [4, 4, 0, 0] }, barMaxWidth: 32 },
                    { name: 'Meta Diária', type: 'line', data: dias.map(() => Number(metaDia.toFixed(2))), symbol: 'none', lineStyle: { color: '#fbbf24', width: 2.5, type: 'dashed' } }
                ]
            }, { notMerge: true });
        }
    }

    if (aba === 'faturamento') {
        const chFat = _entGetChart('entChartFatDiario', 'fatDiario');
        if (chFat) {
            chFat.setOption({
                backgroundColor: 'transparent',
                tooltip: { trigger: 'axis', backgroundColor: 'rgba(15,23,42,0.95)', borderColor: '#334155', textStyle: { color: '#f8fafc' }, valueFormatter: v => _entMoney(v) },
                legend: { top: 0, textStyle: { color: '#cbd5e1', fontSize: 11 } },
                grid: { top: 36, left: '3%', right: '3%', bottom: '5%', containLabel: true },
                xAxis: { type: 'category', data: labelsDias, axisLabel: { color: '#94a3b8', fontSize: 10 }, axisLine: { lineStyle: { color: '#334155' } } },
                yAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 10, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v }, splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } } },
                series: [
                    { name: 'Transporte', type: 'bar', stack: 'rec', data: dias.map(d => Number(d.fatTransp.toFixed(2))), itemStyle: { color: '#38bdf8' }, barMaxWidth: 30 },
                    { name: 'Carregamento', type: 'bar', stack: 'rec', data: dias.map(d => Number(d.fatCarreg.toFixed(2))), itemStyle: { color: '#10b981', borderRadius: [4, 4, 0, 0] }, barMaxWidth: 30 }
                ]
            }, { notMerge: true });
        }

        const chVol = _entGetChart('entChartVolDiario', 'volDiario');
        if (chVol) {
            chVol.setOption({
                backgroundColor: 'transparent',
                tooltip: { trigger: 'axis', backgroundColor: 'rgba(15,23,42,0.95)', borderColor: '#334155', textStyle: { color: '#f8fafc' }, valueFormatter: v => `${_entFmt(v, 1)} m³` },
                legend: { top: 0, textStyle: { color: '#cbd5e1', fontSize: 11 } },
                grid: { top: 36, left: '3%', right: '3%', bottom: '5%', containLabel: true },
                xAxis: { type: 'category', data: labelsDias, axisLabel: { color: '#94a3b8', fontSize: 10 }, axisLine: { lineStyle: { color: '#334155' } } },
                yAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 10 }, splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } } },
                series: [
                    { name: 'Vol. Transportado', type: 'bar', data: dias.map(d => Number(d.volTransp.toFixed(1))), itemStyle: { color: '#6366f1', borderRadius: [4, 4, 0, 0] }, barMaxWidth: 26 },
                    { name: 'Vol. Carregado', type: 'bar', data: dias.map(d => Number(d.volCarreg.toFixed(1))), itemStyle: { color: '#a855f7', borderRadius: [4, 4, 0, 0] }, barMaxWidth: 26 }
                ]
            }, { notMerge: true });
        }
    }

    if (aba === 'perdas') {
        const chPareto = _entGetChart('entChartParetoPerdas', 'paretoPerdas');
        if (chPareto) {
            const top10 = [...window._entState.motivosResumo].slice(0, 10).reverse();
            chPareto.setOption({
                backgroundColor: 'transparent',
                tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: 'rgba(15,23,42,0.95)', borderColor: '#334155', textStyle: { color: '#f8fafc' }, valueFormatter: v => _entMoney(v) },
                grid: { top: 10, left: '3%', right: '18%', bottom: '4%', containLabel: true },
                xAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 10, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v }, splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } } },
                yAxis: { type: 'category', data: top10.map(m => m.motivo), axisLabel: { color: '#e2e8f0', fontSize: 10, fontWeight: 'bold' }, axisLine: { lineStyle: { color: '#334155' } } },
                series: [{
                    type: 'bar',
                    data: top10.map(m => Number(m.val.toFixed(2))),
                    barMaxWidth: 24,
                    itemStyle: { borderRadius: [0, 6, 6, 0], color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: '#e11d48' }, { offset: 1, color: '#fb7185' }]) },
                    label: { show: true, position: 'right', color: '#f8fafc', fontSize: 10, fontWeight: 'bold', formatter: p => _entMoney(p.value) }
                }]
            }, { notMerge: true });
        }

        const chResp = _entGetChart('entChartRespPerdas', 'respPerdas');
        if (chResp) {
            chResp.setOption({
                backgroundColor: 'transparent',
                tooltip: { trigger: 'item', backgroundColor: 'rgba(15,23,42,0.95)', borderColor: '#334155', textStyle: { color: '#f8fafc' }, formatter: p => `${p.marker} <b>${p.name}</b><br/>${_entMoney(p.value)} (${p.percent}%)` },
                legend: { bottom: 0, textStyle: { color: '#cbd5e1', fontSize: 11 } },
                series: [{
                    type: 'pie',
                    radius: ['46%', '72%'],
                    center: ['50%', '45%'],
                    itemStyle: { borderRadius: 6, borderColor: '#0f172a', borderWidth: 2 },
                    label: { color: '#e2e8f0', fontSize: 11, formatter: '{b}\n{d}%' },
                    data: [
                        { value: Number(t.valPerdCliente.toFixed(2)), name: cfg.cliente, itemStyle: { color: '#38bdf8' } },
                        { value: Number(t.valPerdSerrana.toFixed(2)), name: cfg.serranalog, itemStyle: { color: '#a855f7' } },
                        { value: Number(t.valPerdOutros.toFixed(2)), name: 'OUTROS', itemStyle: { color: '#64748b' } }
                    ].filter(x => x.value > 0)
                }]
            }, { notMerge: true });
        }
    }
}

// =========================================================================
// EXPORTAÇÃO EXCEL CONSOLIDADO (4 ABAS)
// =========================================================================
window.exportarEntregaveisExcel = function() {
    if (typeof XLSX === 'undefined') {
        alert('Biblioteca XLSX não carregada.');
        return;
    }
    const t = window._entState.totais;
    const cfg = _entGetConfigCliente();
    const dataIni = _entDataBR(document.getElementById('entDataInicio')?.value);
    const dataFim = _entDataBR(document.getElementById('entDataFim')?.value);
    const wb = XLSX.utils.book_new();

    const abaExec = [
        { INDICADOR: 'ENTREGÁVEIS GERENCIAIS', VALOR: `SERRANALOG FLORESTAL — ${_entGetFilialNome()}` },
        { INDICADOR: 'PERÍODO', VALOR: `${dataIni} a ${dataFim}` },
        { INDICADOR: 'FATURAMENTO REALIZADO TOTAL (R$)', VALOR: parseFloat(t.fatTotal.toFixed(2)) },
        { INDICADOR: 'FATURAMENTO TRANSPORTE (R$)', VALOR: parseFloat(t.fatTransp.toFixed(2)) },
        { INDICADOR: 'FATURAMENTO CARREGAMENTO (R$)', VALOR: parseFloat(t.fatCarreg.toFixed(2)) },
        { INDICADOR: 'META DO PERÍODO (R$)', VALOR: parseFloat(t.metaPeriodoTotal.toFixed(2)) },
        { INDICADOR: 'ONDE DEIXAMOS DE GANHAR (R$)', VALOR: parseFloat(t.valorPerdido.toFixed(2)) },
        { INDICADOR: 'POTENCIAL DE FATURAMENTO (R$)', VALOR: parseFloat((t.fatTotal + t.valorPerdido).toFixed(2)) },
        { INDICADOR: `PERDA ${cfg.cliente} (R$)`, VALOR: parseFloat(t.valPerdCliente.toFixed(2)) },
        { INDICADOR: 'PERDA SERRANALOG (R$)', VALOR: parseFloat(t.valPerdSerrana.toFixed(2)) },
        { INDICADOR: 'VOLUME TRANSPORTADO (m³)', VALOR: parseFloat(t.volTransp.toFixed(2)) },
        { INDICADOR: 'VOLUME CARREGADO (m³)', VALOR: parseFloat(t.volCarreg.toFixed(2)) },
        { INDICADOR: 'VOLUME COMPROMETIDO (m³)', VALOR: parseFloat(t.volPerdido.toFixed(2)) },
        { INDICADOR: 'VIAGENS TRANSPORTE', VALOR: t.viagTransp },
        { INDICADOR: 'VIAGENS CARREGAMENTO', VALOR: t.viagCarreg },
        { INDICADOR: 'CAIXA MÉDIA (m³)', VALOR: parseFloat(t.caixaMedia.toFixed(2)) },
        { INDICADOR: 'DMT MÉDIA (km)', VALOR: parseFloat(t.dmtMedia.toFixed(2)) },
        { INDICADOR: 'TARIFA MÉDIA (R$/m³)', VALOR: parseFloat(t.tarifaMedia.toFixed(4)) }
    ];
    const ws1 = XLSX.utils.json_to_sheet(abaExec);
    ws1['!cols'] = [{ wch: 36 }, { wch: 42 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'Resumo Executivo');

    const abaDiaria = window._entState.resumoDiario.map(d => ({
        DATA: _entDataBR(d.dataKey),
        'VIAG. TRANSP.': d.viagTransp,
        'VOL. TRANSP. (m³)': parseFloat(d.volTransp.toFixed(2)),
        'VOL. CARREG. (m³)': parseFloat(d.volCarreg.toFixed(2)),
        'FAT. TRANSP. (R$)': parseFloat(d.fatTransp.toFixed(2)),
        'FAT. CARREG. (R$)': parseFloat(d.fatCarreg.toFixed(2)),
        'FAT. TOTAL (R$)': parseFloat(d.fatTotal.toFixed(2)),
        'HORAS PARADAS': _entHHMM(d.minParados),
        'DEIXOU DE GANHAR (R$)': parseFloat(d.valPerdido.toFixed(2)),
        'POTENCIAL DIA (R$)': parseFloat((d.fatTotal + d.valPerdido).toFixed(2))
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(abaDiaria), 'Evolucao Diaria');

    const abaMotivos = window._entState.motivosResumo.map(m => ({
        MOTIVO: m.motivo,
        OCORRENCIAS: m.qtd,
        'TEMPO PARADO': _entHHMM(m.min),
        'VOL. COMPROMETIDO (m³)': parseFloat(m.vol.toFixed(2)),
        'VALOR PERDIDO (R$)': parseFloat(m.val.toFixed(2)),
        'COM PLANO DE AÇÃO': m.comPlano
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(abaMotivos), 'Onde Deixamos de Ganhar');

    const abaPlanos = window._entState.perdasCalculadas.map(p => ({
        DATA: _entDataBR(p._keyData),
        FROTA: p.frota || '',
        MOTORISTA: p.motorista || '',
        RESPONSABILIDADE: p.vcc_x_srl || '',
        MOTIVO: p.tipo_perda || '',
        'TEMPO PARADO': _entHHMM(p._minutos),
        'VALOR PERDIDO (R$)': parseFloat(p._valorPerdido.toFixed(2)),
        DESCRICAO: p.descricao || '',
        'PLANO DE ACAO': p.plano_acao || 'PENDENTE'
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(abaPlanos), 'Planos de Acao');

    XLSX.writeFile(wb, `Entregaveis_Gerenciais_${_entDataISO(new Date())}.xlsx`);
};

// =========================================================================
// EXPORTAÇÃO PDF EXECUTIVO PARA REUNIÃO
// =========================================================================
window.exportarEntregaveisPDF = function() {
    if (!window.jspdf || !window.jspdf.jsPDF) {
        alert('Biblioteca jsPDF não carregada.');
        return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const t = window._entState.totais;
    const cfg = _entGetConfigCliente();
    const dataIni = _entDataBR(document.getElementById('entDataInicio')?.value);
    const dataFim = _entDataBR(document.getElementById('entDataFim')?.value);

    // Cabeçalho
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageW, 24, 'F');
    doc.setFillColor(14, 165, 233);
    doc.rect(0, 24, pageW, 1.5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('SERRANALOG FLORESTAL — ENTREGÁVEIS GERENCIAIS', 14, 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Filial: ${_entGetFilialNome()}  |  Período: ${dataIni} a ${dataFim}  |  Emissão: ${new Date().toLocaleString('pt-BR')}`, 14, 18);

    // Cards KPI
    let y = 31;
    const gap = 4;
    const cardW = (pageW - 28 - gap * 3) / 4;
    const cards = [
        { titulo: 'FATURAMENTO REALIZADO', valor: _entMoney(t.fatTotal), sub: `Meta: ${_entMoney(t.metaPeriodoTotal)}`, cor: [16, 185, 129] },
        { titulo: 'ONDE DEIXAMOS DE GANHAR', valor: _entMoney(t.valorPerdido), sub: `${_entFmt(t.volPerdido, 1)} m³ | ${_entHHMM(t.minParados)}`, cor: [225, 29, 72] },
        { titulo: 'FATURAMENTO POTENCIAL', valor: _entMoney(t.fatTotal + t.valorPerdido), sub: `${cfg.cliente}: ${_entMoney(t.valPerdCliente)}`, cor: [217, 119, 6] },
        { titulo: 'VOLUME & PRODUÇÃO', valor: `${_entFmt(t.volTransp, 1)} m³`, sub: `${t.viagTransp} viag. transp. | ${t.viagCarreg} carreg.`, cor: [2, 132, 199] }
    ];

    cards.forEach((c, i) => {
        const x = 14 + i * (cardW + gap);
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(x, y, cardW, 20, 2, 2, 'FD');
        doc.setFillColor(...c.cor);
        doc.rect(x, y, cardW, 2, 'F');
        doc.setFontSize(7);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(100, 116, 139);
        doc.text(c.titulo, x + 3, y + 6.5);
        doc.setFontSize(11);
        doc.setTextColor(...c.cor);
        doc.text(c.valor, x + 3, y + 13);
        doc.setFontSize(7);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        doc.text(c.sub, x + 3, y + 18);
    });

    y += 27;

    // Tabela 1: Top Motivos de Perda
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('1. Principais Motivos — Onde Deixamos de Ganhar', 14, y);

    doc.autoTable({
        startY: y + 2,
        head: [['Motivo', 'Ocorr.', 'Tempo Parado', 'Vol. Comprometido', 'Valor Perdido', 'Com Plano']],
        body: window._entState.motivosResumo.slice(0, 10).map(m => [
            m.motivo, String(m.qtd), _entHHMM(m.min), `${_entFmt(m.vol, 1)} m³`, _entMoney(m.val), `${m.comPlano}/${m.qtd}`
        ]),
        theme: 'striped',
        headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
        bodyStyles: { fontSize: 7.5 },
        margin: { left: 14, right: 14 }
    });

    // Tabela 2: Planos de Ação
    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('2. Planos de Ação Registrados no Período', 14, 15);

    const planos = window._entState.perdasCalculadas.filter(p => p._temPlano).sort((a, b) => b._valorPerdido - a._valorPerdido);
    doc.autoTable({
        startY: 19,
        head: [['Data', 'Frota', 'Resp.', 'Motivo', 'Impacto (R$)', 'Plano de Ação']],
        body: planos.length
            ? planos.map(p => [_entDataBR(p._keyData), p.frota || '-', p.vcc_x_srl || '-', p.tipo_perda || '-', _entMoney(p._valorPerdido), p.plano_acao])
            : [['-', '-', '-', '-', '-', 'Nenhum plano de ação cadastrado no período.']],
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
        bodyStyles: { fontSize: 7.2 },
        columnStyles: { 4: { halign: 'right', fontStyle: 'bold', textColor: [190, 18, 60] }, 5: { cellWidth: 120 } },
        margin: { left: 14, right: 14 }
    });

    doc.save(`Entregaveis_Gerenciais_${_entDataISO(new Date())}.pdf`);
};