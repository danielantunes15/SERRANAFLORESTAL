// ==================== modules/gerencial/perdas/perdas.js ====================
// Análise Financeira e Produtiva de Perdas (Caixa Média, DMT, Tarifa Média, Volume e Valor Comprometido)

window._gpPerdasBrutas = [];
window._gpViagensBrutas = [];
window._gpTarifadoresLista = [];
window._gpTarifadoresAtivos = [];
window._gpTarifadorPadrao = null;
window._gpMapaFaturamentoDia = {};
window._gpResumoDiarioLista = [];
window._gpMetricasPeriodo = {
    faturamentoTotal: 0,
    volumeTotal: 0,
    viagensTotal: 0,
    caixaMedia: 0,
    dmtMedia: 0,
    tarifaMedia: 0,
    prodHoraMedia: 0,
    taxaHoraMedia: 0,
    baseHoras: 24
};
window._gpRegistrosCalculados = [];
window._gpRegistrosFiltrados = [];

window._gpCharts = {
    evolucao: null,
    tipo: null,
    resp: null,
    frotas: null
};

const _gpTarifaCache = new Map();

function _gpGetSupabase() {
    if (typeof window.supabaseClient !== 'undefined' && window.supabaseClient) return window.supabaseClient;
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (typeof window.db !== 'undefined' && window.db && window.db.supabase) return window.db.supabase;
    if (typeof db !== 'undefined' && db && db.supabase) return db.supabase;
    return null;
}

function _gpGetUser() {
    if (window.currentUser) return window.currentUser;
    if (typeof currentUser !== 'undefined' && currentUser) return currentUser;
    return null;
}

function _gpGetFilialId() {
    const usr = _gpGetUser();
    if (!usr || usr.filial_id === null || usr.filial_id === undefined || usr.filial_id === 'CENTRAL') {
        return null;
    }
    return String(usr.filial_id).trim();
}

function _gpGetFilialNome() {
    const usr = _gpGetUser();
    if (usr && usr.filiais && usr.filiais.nome) return usr.filiais.nome;
    return 'Visão Corporativa';
}

function _gpGetConfigCliente() {
    const filialId = _gpGetFilialId();
    if (filialId === '1') {
        return { cliente: 'SUZANO', serranalog: 'SERRANALOG', titulo: 'SUZANO X SERRANALOG' };
    }
    return { cliente: 'VERACEL', serranalog: 'SERRANALOG', titulo: 'VERACEL X SERRANALOG' };
}

function _gpEscaparHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function _gpToNumber(val) {
    if (val === null || val === undefined || val === '') return 0;
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    const num = parseFloat(String(val).replace('R$', '').trim().replace(',', '.'));
    return isNaN(num) ? 0 : num;
}

function _gpFormatMoney(val) {
    return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function _gpFormatNum(val, dec = 1) {
    return (Number(val) || 0).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

function _gpFormatMinutosHHMM(totalMin) {
    const mins = Math.max(0, Math.round(Number(totalMin) || 0));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function _gpFormatDataISO(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function _gpFormatDataBR(iso) {
    if (!iso || !iso.includes('-')) return iso || '-';
    return iso.slice(0, 10).split('-').reverse().join('/');
}

function _gpNormalizarDataKey(dataStr) {
    if (!dataStr) return '';
    const str = String(dataStr).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
        return str.slice(0, 10);
    }
    if (str.includes('/')) {
        const p = str.split(' ')[0].split('/');
        if (p.length === 3) {
            let y = parseInt(p[2], 10);
            if (y < 100) y += 2000;
            return `${y}-${String(parseInt(p[1], 10)).padStart(2, '0')}-${String(parseInt(p[0], 10)).padStart(2, '0')}`;
        }
    }
    const dt = new Date(str);
    return isNaN(dt.getTime()) ? '' : _gpFormatDataISO(dt);
}

function _gpCalcularMinutosPerda(item) {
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

function _gpIdentificarOperacaoF6(r) {
    if (r && r.operacao && String(r.operacao).trim() !== '') {
        return String(r.operacao).trim().toUpperCase();
    }
    const forn = String((r && (r.fornecedor || r.transportadora)) || '').trim().toUpperCase();
    if (forn === 'SERRANALOG TRANSPORTES LTDA.' || forn.endsWith('LTDA.')) return 'MG';
    return 'BA';
}

function _gpClassificarResponsabilidade(rawResp) {
    const cfg = _gpGetConfigCliente();
    const r = String(rawResp || '').trim().toUpperCase();
    if (r === 'VCC' || r === 'VERACEL' || r === 'SUZANO' || r === cfg.cliente) {
        return 'CLIENTE';
    }
    if (r === 'SRL' || r === 'SERRANALOG' || r === cfg.serranalog) {
        return 'SERRANALOG';
    }
    return 'OUTROS';
}

function _gpAplicarLabelsFilial() {
    const cfg = _gpGetConfigCliente();
    const elLabelResp = document.getElementById('gpLabelResp');
    const elKpiCliente = document.getElementById('gpKpiLabelCliente');
    const elThResp = document.getElementById('gpThResp');
    const selResp = document.getElementById('gpFiltroResp');

    if (elLabelResp) elLabelResp.textContent = cfg.titulo;
    if (elKpiCliente) elKpiCliente.textContent = `Comprometido ${cfg.cliente}`;
    if (elThResp) elThResp.textContent = cfg.titulo;

    if (selResp) {
        const atual = selResp.value;
        selResp.innerHTML = `
            <option value="">Todas</option>
            <option value="CLIENTE">${cfg.cliente}</option>
            <option value="SERRANALOG">${cfg.serranalog}</option>
            <option value="OUTROS">OUTROS</option>
        `;
        if (['CLIENTE', 'SERRANALOG', 'OUTROS'].includes(atual)) selResp.value = atual;
    }
}

window.toggleMemoriaCalculoPerdas = function() {
    const conteudo = document.getElementById('gpConteudoMemoriaCalculo');
    if (!conteudo) return;
    conteudo.classList.toggle('hidden');
};

// =========================================================================
// MOTOR DE TARIFADOR (MESMA REGRA DO PRODUÇÃO E FATURAMENTO)
// =========================================================================
async function _gpCarregarTarifadores() {
    const sb = _gpGetSupabase();
    const txtBadge = document.getElementById('txtTarifadorPerdas');
    const badge = document.getElementById('badgeTarifadorPerdas');
    if (!sb) return;

    try {
        let query = sb
            .from('tarifadores')
            .select('id, nome, preco_carregamento, data_importacao, data_inicio, data_fim, ativo, filial_id, operacao')
            .order('ativo', { ascending: false })
            .order('data_inicio', { ascending: false })
            .order('data_importacao', { ascending: false });

        if (typeof window.aplicarFiltroFilial === 'function') {
            query = window.aplicarFiltroFilial(query);
        } else {
            const fId = _gpGetFilialId();
            if (fId) query = query.eq('filial_id', Number(fId));
        }

        const { data, error } = await query;
        if (error) throw error;

        _gpTarifaCache.clear();
        if (data && data.length > 0) {
            for (let i = 0; i < data.length; i++) {
                const { data: det, error: errDet } = await sb
                    .from('tarifadores')
                    .select('dados')
                    .eq('id', data[i].id)
                    .single();
                data[i].dados = (!errDet && det && Array.isArray(det.dados)) ? det.dados : [];
            }

            window._gpTarifadoresLista = data;
            window._gpTarifadoresAtivos = data.filter(t => t.ativo === true);
            window._gpTarifadorPadrao = window._gpTarifadoresAtivos[0] || data[0];

            const qtdAtivas = window._gpTarifadoresAtivos.length;
            if (txtBadge) {
                txtBadge.textContent = qtdAtivas > 1
                    ? `${window._gpTarifadorPadrao.nome.split(' - ')[0]} (${qtdAtivas} ativas)`
                    : window._gpTarifadorPadrao.nome;
            }
            if (badge) {
                badge.className = 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-2';
            }
        } else {
            window._gpTarifadoresLista = [];
            window._gpTarifadoresAtivos = [];
            window._gpTarifadorPadrao = null;
            if (txtBadge) txtBadge.textContent = 'Usando Valor CT-e (Sem Tarifador)';
            if (badge) {
                badge.className = 'bg-amber-600/20 text-amber-300 border border-amber-500/40 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-2';
            }
        }
    } catch (err) {
        console.error('[Gerencial Perdas] Erro ao carregar tarifadores:', err);
        if (txtBadge) txtBadge.textContent = 'Erro ao carregar Tarifador';
    }
}

function _gpTabelaVigenteNaData(t, dataKey) {
    if (!dataKey) return true;
    const ini = t.data_inicio
        ? String(t.data_inicio).slice(0, 10)
        : (t.data_importacao ? String(t.data_importacao).slice(0, 10) : '1900-01-01');
    const fim = t.data_fim ? String(t.data_fim).slice(0, 10) : '9999-12-31';
    return dataKey >= ini && dataKey <= fim;
}

function _gpOrdenarMaisRecente(lista) {
    return [...lista].sort((a, b) => {
        const iniA = a.data_inicio ? String(a.data_inicio).slice(0, 10) : (a.data_importacao ? String(a.data_importacao).slice(0, 10) : '');
        const iniB = b.data_inicio ? String(b.data_inicio).slice(0, 10) : (b.data_importacao ? String(b.data_importacao).slice(0, 10) : '');
        if (iniB !== iniA) return iniB.localeCompare(iniA);
        return (b.ativo ? 1 : 0) - (a.ativo ? 1 : 0);
    });
}

function _gpSelecionarNaLista(listaBase, tipoConjunto = '', operacao = '') {
    if (!listaBase || !listaBase.length) return null;
    const tipoStr = String(tipoConjunto || '').toUpperCase();
    const opStr = String(operacao || '').trim().toUpperCase();
    const filialAtual = _gpGetFilialId();

    let termoBusca = '';
    if (tipoStr.includes('BI') || tipoStr.includes('BTSD')) termoBusca = 'BITREM';
    else if (tipoStr.includes('TRI') || tipoStr.includes('TTSD')) termoBusca = 'TRITREM';

    const ordenada = _gpOrdenarMaisRecente(listaBase);

    if (filialAtual === '6') {
        const opAlvo = opStr === 'MG' ? 'MG' : 'BA';
        const termoF6 = opAlvo === 'BA' ? 'TRITREM' : (termoBusca || 'TRITREM');

        const matchOp = (t) => {
            const tOp = t.operacao ? String(t.operacao).trim().toUpperCase() : '';
            if (tOp) return tOp === opAlvo;
            const nomeUp = String(t.nome || '').toUpperCase();
            if (opAlvo === 'MG') return nomeUp.includes('[OP MG]') || nomeUp.includes(' MG');
            return nomeUp.includes('[OP BA]') || nomeUp.includes(' BA') || !nomeUp.includes('MG');
        };
        const matchVeic = (t) => {
            const nomeUp = String(t.nome || '').toUpperCase();
            if (termoF6 === 'BITREM') return nomeUp.includes('BITREM') || nomeUp.includes('BI-TREM');
            return nomeUp.includes('TRITREM') || nomeUp.includes('TRI-TREM');
        };

        let alvo = ordenada.find(t => String(t.filial_id) === '6' && matchOp(t) && matchVeic(t));
        if (!alvo) alvo = ordenada.find(t => matchOp(t) && matchVeic(t));
        if (!alvo) alvo = ordenada.find(t => String(t.filial_id) === '6' && matchOp(t));
        if (alvo) return alvo;
    }

    if (termoBusca) {
        let alvo = ordenada.find(t => String(t.nome || '').toUpperCase().includes(termoBusca) && (!filialAtual || String(t.filial_id) === filialAtual));
        if (!alvo) alvo = ordenada.find(t => String(t.nome || '').toUpperCase().includes(termoBusca));
        if (alvo) return alvo;
    }

    if (filialAtual) {
        const daFilial = ordenada.find(t => String(t.filial_id) === filialAtual);
        if (daFilial) return daFilial;
    }

    return ordenada[0];
}

function _gpSelecionarTabelaTarifador(tipoConjunto = '', operacao = '', dataViagemKey = '') {
    const todas = window._gpTarifadoresLista || [];
    if (!todas.length) return window._gpTarifadorPadrao;

    if (dataViagemKey) {
        const vigentes = todas.filter(t => _gpTabelaVigenteNaData(t, dataViagemKey));
        if (vigentes.length) {
            const enc = _gpSelecionarNaLista(vigentes, tipoConjunto, operacao);
            if (enc) return enc;
        }
    }

    const ativas = window._gpTarifadoresAtivos || [];
    if (ativas.length) {
        const ativa = _gpSelecionarNaLista(ativas, tipoConjunto, operacao);
        if (ativa) return ativa;
    }

    return _gpSelecionarNaLista(todas, tipoConjunto, operacao) || window._gpTarifadorPadrao;
}

function _gpCalcularTarifaTransporte(asfalto, terra, distTotalDb, tipoConjunto, operacao, dataKey) {
    const tabela = _gpSelecionarTabelaTarifador(tipoConjunto, operacao, dataKey);
    if (!tabela || !Array.isArray(tabela.dados) || !tabela.dados.length) return 0;

    const asfaltoVal = _gpToNumber(asfalto);
    const terraVal = _gpToNumber(terra);
    const distDbVal = _gpToNumber(distTotalDb);

    const cacheKey = `${tabela.id}_${asfaltoVal}_${terraVal}_${distDbVal}`;
    if (_gpTarifaCache.has(cacheKey)) return _gpTarifaCache.get(cacheKey);

    const dados = tabela.dados;
    const nomeTabela = String(tabela.nome || '').toUpperCase();
    const isRaio = dados[0].is_raio || dados[0].raio_inicial !== undefined;
    let resultado = 0;

    if (isRaio) {
        const distTotal = (asfaltoVal + terraVal) > 0 ? (asfaltoVal + terraVal) : distDbVal;
        const distArr = Math.round(distTotal * 100) / 100;
        let enc = dados.find(t => distArr >= parseFloat(t.raio_inicial) && distArr <= parseFloat(t.raio_final));
        if (!enc) {
            const ord = [...dados].sort((a, b) => parseFloat(a.raio_final) - parseFloat(b.raio_final));
            enc = ord.find(t => parseFloat(t.raio_final) >= distArr) || ord[ord.length - 1];
        }
        resultado = enc ? (parseFloat(enc.tarifa) || 0) : 0;
    } else {
        const asfaltoLimites = [...new Set(dados.map(d => parseFloat(d.asfalto)))].sort((a, b) => a - b);
        const terraLimites = [...new Set(dados.map(d => parseFloat(d.terra)))].sort((a, b) => a - b);
        const isLencois = _gpGetFilialId() === '5' || nomeTabela.includes('LENÇÓIS') || nomeTabela.includes('LENCOIS');

        let asfaltoFaixa = isLencois
            ? [...asfaltoLimites].reverse().find(l => asfaltoVal >= l)
            : asfaltoLimites.find(l => asfaltoVal <= l);
        let terraFaixa = terraLimites.find(l => terraVal <= l);

        if (asfaltoFaixa === undefined) asfaltoFaixa = isLencois ? asfaltoLimites[0] : asfaltoLimites[asfaltoLimites.length - 1];
        if (terraFaixa === undefined) terraFaixa = terraLimites[terraLimites.length - 1];

        const enc = dados.find(t => parseFloat(t.asfalto) === asfaltoFaixa && parseFloat(t.terra) === terraFaixa);
        resultado = enc ? (parseFloat(enc.tarifa) || 0) : 0;
    }

    _gpTarifaCache.set(cacheKey, resultado);
    return resultado;
}

// =========================================================================
// INICIALIZAÇÃO E CARREGAMENTO DE DADOS
// =========================================================================
window.initGerencialPerdas = async function() {
    const hoje = new Date();
    const primeiroDia = new Date(hoje.getFullYear(), hoje.getMonth(), 1);

    const inpIni = document.getElementById('gpFiltroDataIni');
    const inpFim = document.getElementById('gpFiltroDataFim');
    if (inpIni && !inpIni.value) inpIni.value = _gpFormatDataISO(primeiroDia);
    if (inpFim && !inpFim.value) inpFim.value = _gpFormatDataISO(hoje);

    _gpAplicarLabelsFilial();

    window.addEventListener('resize', () => {
        Object.values(window._gpCharts).forEach(ch => {
            if (ch && !ch.isDisposed()) ch.resize();
        });
    });

    await _gpCarregarTarifadores();
    await window.carregarDadosPerdasGerencial();
};

window.carregarDadosPerdasGerencial = async function() {
    const sb = _gpGetSupabase();
    const tbody = document.getElementById('gpTbodyPerdas');
    const tbodyDia = document.getElementById('gpTbodyResumoDiario');
    const statusEl = document.getElementById('gpTabelaStatus');

    const dataIni = document.getElementById('gpFiltroDataIni')?.value || '';
    const dataFim = document.getElementById('gpFiltroDataFim')?.value || '';

    if (!sb || !dataIni || !dataFim) return;

    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="12" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i> Cruzando perdas com volume, DMT, caixa média e tarifa real de cada dia...</td></tr>`;
    }
    if (tbodyDia) {
        tbodyDia.innerHTML = `<tr><td colspan="10" class="p-6 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i> Apurando base diária...</td></tr>`;
    }
    if (statusEl) statusEl.textContent = 'Processando...';

    try {
        const filialId = _gpGetFilialId();

        // 1. Buscar registros de perdas do período
        let qPerdas = sb
            .from('logistica_controle_perdas')
            .select('*')
            .gte('data', dataIni)
            .lte('data', dataFim)
            .order('data', { ascending: false })
            .order('hora_inicio', { ascending: false })
            .limit(5000);

        if (filialId) {
            qPerdas = qPerdas.eq('filial_id', filialId);
        }

        const resPerdas = await qPerdas;
        if (resPerdas.error) throw resPerdas.error;
        window._gpPerdasBrutas = resPerdas.data || [];

        // 2. Buscar viagens de transporte do período (com margem de segurança no created_at)
        const dtIniObj = new Date(dataIni + 'T00:00:00');
        dtIniObj.setDate(dtIniObj.getDate() - 15);
        const dtFimObj = new Date(dataFim + 'T23:59:59');
        dtFimObj.setDate(dtFimObj.getDate() + 10);

        const strMinISO = _gpFormatDataISO(dtIniObj) + 'T00:00:00';
        const strMaxISO = _gpFormatDataISO(dtFimObj) + 'T23:59:59';

        let qCount = sb
            .from('historico_viagens')
            .select('*', { count: 'exact', head: true })
            .gte('created_at', strMinISO)
            .lte('created_at', strMaxISO);

        if (typeof window.aplicarFiltroLocal === 'function') {
            qCount = window.aplicarFiltroLocal(qCount);
        } else if (filialId) {
            qCount = qCount.eq('filial_id', parseInt(filialId, 10));
        }

        const { count, error: errCount } = await qCount;
        if (errCount) throw errCount;

        let viagensBrutas = [];
        if (count > 0) {
            const step = 1000;
            const promises = [];
            for (let from = 0; from < count; from += step) {
                let qV = sb
                    .from('historico_viagens')
                    .select('transportadora, fornecedor, operacao, placa, tipo_conjunto, pesoLiquido, volumeReal, distanciaAsfalto, distanciaTerra, distancia_total, created_at, dtFimDescarFabrica, dataDaBaseExcel, valor_cte')
                    .gte('created_at', strMinISO)
                    .lte('created_at', strMaxISO)
                    .range(from, from + step - 1);

                if (typeof window.aplicarFiltroLocal === 'function') {
                    qV = window.aplicarFiltroLocal(qV);
                } else if (filialId) {
                    qV = qV.eq('filial_id', parseInt(filialId, 10));
                }
                promises.push(qV);
            }
            const resAll = await Promise.all(promises);
            resAll.forEach(r => {
                if (r.data) viagensBrutas = viagensBrutas.concat(r.data);
            });
        }

        window._gpViagensBrutas = viagensBrutas;

        _gpPopularSelectTipos();
        window.recalcularPerdasGerencial();
    } catch (err) {
        console.error('[Gerencial Perdas] Erro ao carregar dados:', err);
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="12" class="p-8 text-center text-rose-400 font-semibold">Erro ao carregar dados: ${_gpEscaparHtml(err.message)}</td></tr>`;
        }
        if (statusEl) statusEl.textContent = 'Erro no carregamento';
    }
};

function _gpPopularSelectTipos() {
    const sel = document.getElementById('gpFiltroTipo');
    if (!sel) return;
    const atual = sel.value;
    const tipos = [...new Set(window._gpPerdasBrutas.map(p => String(p.tipo_perda || '').trim().toUpperCase()).filter(Boolean))].sort();

    let html = '<option value="">Todos os Tipos</option>';
    tipos.forEach(t => {
        html += `<option value="${_gpEscaparHtml(t)}">${_gpEscaparHtml(t)}</option>`;
    });
    sel.innerHTML = html;
    if (tipos.includes(atual)) sel.value = atual;
}

// =========================================================================
// MOTOR DE CÁLCULO (CAIXA MÉDIA, DMT, TARIFA MÉDIA, VOLUME E VALOR)
// =========================================================================
window.recalcularPerdasGerencial = function() {
    const dataIni = document.getElementById('gpFiltroDataIni')?.value || '';
    const dataFim = document.getElementById('gpFiltroDataFim')?.value || '';
    const baseHoras = Math.max(1, parseFloat(document.getElementById('gpBaseHorasDia')?.value) || 24);
    const isFilial6 = _gpGetFilialId() === '6';

    const mapaDia = {};
    let fatTotalPeriodo = 0;
    let volTotalPeriodo = 0;
    let viagensTotalPeriodo = 0;
    let somaDmtPeriodo = 0;

    window._gpViagensBrutas.forEach(r => {
        const tr = String(r.transportadora || '').trim().toUpperCase();
        const isSerrana = tr.includes('SERRANALOG') || tr.includes('SERRANA LOG') || tr.includes('SERRANA');
        if (!isSerrana) return;

        const dtFim = r.dtFimDescarFabrica && String(r.dtFimDescarFabrica).trim() !== '' && String(r.dtFimDescarFabrica).trim() !== '-' ? r.dtFimDescarFabrica : null;
        const dtBase = r.dataDaBaseExcel && String(r.dataDaBaseExcel).trim() !== '' && String(r.dataDaBaseExcel).trim() !== '-' ? r.dataDaBaseExcel : null;
        const keyData = _gpNormalizarDataKey(dtFim || dtBase || r.created_at);

        if (!keyData || (dataIni && keyData < dataIni) || (dataFim && keyData > dataFim)) return;

        const vol = _gpToNumber(r.volumeReal) > 0 ? _gpToNumber(r.volumeReal) : _gpToNumber(r.pesoLiquido);
        const asfalto = _gpToNumber(r.distanciaAsfalto);
        const terra = _gpToNumber(r.distanciaTerra);
        const distTotalDb = _gpToNumber(r.distancia_total);
        const dmtViagem = (asfalto + terra) > 0 ? (asfalto + terra) : distTotalDb;

        const tipoConj = String(r.tipo_conjunto || '').trim().toUpperCase();
        const op = isFilial6 ? _gpIdentificarOperacaoF6(r) : String(r.operacao || '');
        const placa = String(r.placa || '').trim().toUpperCase();

        let recTransp = 0;
        if (window._gpTarifadorPadrao) {
            const tarifa = _gpCalcularTarifaTransporte(asfalto, terra, distTotalDb, tipoConj, op, keyData);
            recTransp = tarifa * vol;
        } else {
            recTransp = _gpToNumber(r.valor_cte);
        }

        if (!mapaDia[keyData]) {
            mapaDia[keyData] = {
                dataKey: keyData,
                faturamento: 0,
                viagens: 0,
                volume: 0,
                somaDmt: 0,
                placas: new Set(),
                qtdFrotas: 0,
                caixaMedia: 0,
                dmtMedia: 0,
                tarifaMedia: 0,
                prodHoraPorFrota: 0,
                taxaHoraPorFrota: 0
            };
        }

        mapaDia[keyData].faturamento += recTransp;
        mapaDia[keyData].viagens += 1;
        mapaDia[keyData].volume += vol;
        mapaDia[keyData].somaDmt += dmtViagem;
        if (placa && placa !== 'N/A' && placa !== '-') {
            mapaDia[keyData].placas.add(placa);
        }

        fatTotalPeriodo += recTransp;
        volTotalPeriodo += vol;
        viagensTotalPeriodo += 1;
        somaDmtPeriodo += dmtViagem;
    });

    // Calcular métricas diárias e médias do período (fallback)
    let somaProdHora = 0;
    let somaTaxaHora = 0;
    let diasComProducao = 0;

    Object.keys(mapaDia).forEach(k => {
        const d = mapaDia[k];
        const qtdFrotas = Math.max(1, d.placas.size);
        d.qtdFrotas = qtdFrotas;
        d.caixaMedia = d.viagens > 0 ? (d.volume / d.viagens) : 0;
        d.dmtMedia = d.viagens > 0 ? (d.somaDmt / d.viagens) : 0;
        d.tarifaMedia = d.volume > 0 ? (d.faturamento / d.volume) : 0;
        d.prodHoraPorFrota = (d.volume / qtdFrotas) / baseHoras;
        d.taxaHoraPorFrota = d.prodHoraPorFrota * d.tarifaMedia;

        if (d.volume > 0) {
            somaProdHora += d.prodHoraPorFrota;
            somaTaxaHora += d.taxaHoraPorFrota;
            diasComProducao += 1;
        }
    });

    const caixaMediaPeriodo = viagensTotalPeriodo > 0 ? (volTotalPeriodo / viagensTotalPeriodo) : 0;
    const dmtMediaPeriodo = viagensTotalPeriodo > 0 ? (somaDmtPeriodo / viagensTotalPeriodo) : 0;
    const tarifaMediaPeriodo = volTotalPeriodo > 0 ? (fatTotalPeriodo / volTotalPeriodo) : 0;
    const prodHoraMediaPeriodo = diasComProducao > 0 ? (somaProdHora / diasComProducao) : 0;
    const taxaHoraMediaPeriodo = diasComProducao > 0 ? (somaTaxaHora / diasComProducao) : (prodHoraMediaPeriodo * tarifaMediaPeriodo);

    window._gpMapaFaturamentoDia = mapaDia;
    window._gpMetricasPeriodo = {
        faturamentoTotal: fatTotalPeriodo,
        volumeTotal: volTotalPeriodo,
        viagensTotal: viagensTotalPeriodo,
        caixaMedia: caixaMediaPeriodo,
        dmtMedia: dmtMediaPeriodo,
        tarifaMedia: tarifaMediaPeriodo,
        prodHoraMedia: prodHoraMediaPeriodo,
        taxaHoraMedia: taxaHoraMediaPeriodo,
        baseHoras: baseHoras
    };

    // Cruzar cada registro de perda com a base do seu dia
    window._gpRegistrosCalculados = window._gpPerdasBrutas.map(item => {
        const keyData = _gpNormalizarDataKey(item.data_inicio || item.data);
        const minutos = _gpCalcularMinutosPerda(item);
        const horasDec = minutos / 60;
        const infoDia = mapaDia[keyData];

        let caixaDia = 0, dmtDia = 0, tarifaDia = 0, prodHora = 0, taxaHora = 0, qtdFrotasDia = 0;
        let origemBase = 'DIA';

        if (infoDia && infoDia.volume > 0) {
            caixaDia = infoDia.caixaMedia;
            dmtDia = infoDia.dmtMedia;
            tarifaDia = infoDia.tarifaMedia;
            prodHora = infoDia.prodHoraPorFrota;
            taxaHora = infoDia.taxaHoraPorFrota;
            qtdFrotasDia = infoDia.qtdFrotas;
            origemBase = 'DIA';
        } else {
            caixaDia = caixaMediaPeriodo;
            dmtDia = dmtMediaPeriodo;
            tarifaDia = tarifaMediaPeriodo;
            prodHora = prodHoraMediaPeriodo;
            taxaHora = taxaHoraMediaPeriodo;
            qtdFrotasDia = 0;
            origemBase = 'MEDIA';
        }

        const volComprometido = horasDec * prodHora;
        const viagensPerdidas = caixaDia > 0 ? (volComprometido / caixaDia) : 0;
        const valorComprometido = volComprometido * tarifaDia;
        const respCat = _gpClassificarResponsabilidade(item.vcc_x_srl);

        return {
            ...item,
            _keyData: keyData,
            _minutos: minutos,
            _horasDec: horasDec,
            _respCat: respCat,
            _caixaDia: caixaDia,
            _dmtDia: dmtDia,
            _tarifaDia: tarifaDia,
            _prodHora: prodHora,
            _taxaHora: taxaHora,
            _qtdFrotasDia: qtdFrotasDia,
            _origemBase: origemBase,
            _volComprometido: volComprometido,
            _viagensPerdidas: viagensPerdidas,
            _valorPerdido: valorComprometido
        };
    });

    window.aplicarFiltrosLocaisPerdasGerencial();
};

window.aplicarFiltrosLocaisPerdasGerencial = function() {
    const respFiltro = document.getElementById('gpFiltroResp')?.value || '';
    const tipoFiltro = (document.getElementById('gpFiltroTipo')?.value || '').toUpperCase();
    const turnoFiltro = (document.getElementById('gpFiltroTurno')?.value || '').toUpperCase();
    const busca = (document.getElementById('gpFiltroBusca')?.value || '').toLowerCase().trim();

    window._gpRegistrosFiltrados = window._gpRegistrosCalculados.filter(item => {
        if (respFiltro && item._respCat !== respFiltro) return false;
        if (tipoFiltro && String(item.tipo_perda || '').trim().toUpperCase() !== tipoFiltro) return false;
        if (turnoFiltro && String(item.turno || '').trim().toUpperCase() !== turnoFiltro) return false;

        if (busca) {
            const texto = [
                item.frota,
                item.motorista,
                item.tipo_perda,
                item.vcc_x_srl,
                item.local,
                item.descricao,
                item.plano_acao
            ].join(' ').toLowerCase();
            if (!texto.includes(busca)) return false;
        }
        return true;
    });

    _gpMontarResumoDiario();
    _gpAtualizarKPIs();
    _gpRenderizarGraficos();
    _gpRenderizarTabelaDiaria();
    _gpRenderizarTabela();
};

function _gpMontarResumoDiario() {
    const mapa = window._gpMapaFaturamentoDia || {};
    const perdasPorDia = {};

    window._gpRegistrosFiltrados.forEach(item => {
        const k = item._keyData;
        if (!k) return;
        if (!perdasPorDia[k]) {
            perdasPorDia[k] = { minutos: 0, volComp: 0, valComp: 0, qtdPerdas: 0 };
        }
        perdasPorDia[k].minutos += item._minutos;
        perdasPorDia[k].volComp += item._volComprometido;
        perdasPorDia[k].valComp += item._valorPerdido;
        perdasPorDia[k].qtdPerdas += 1;
    });

    const todasDatas = [...new Set([...Object.keys(mapa), ...Object.keys(perdasPorDia)])].sort().reverse();

    window._gpResumoDiarioLista = todasDatas.map(k => {
        const prod = mapa[k] || null;
        const perd = perdasPorDia[k] || { minutos: 0, volComp: 0, valComp: 0, qtdPerdas: 0 };
        const m = window._gpMetricasPeriodo;

        return {
            dataKey: k,
            qtdFrotas: prod ? prod.qtdFrotas : 0,
            viagens: prod ? prod.viagens : 0,
            volumeReal: prod ? prod.volume : 0,
            faturamentoReal: prod ? prod.faturamento : 0,
            caixaMedia: prod && prod.volume > 0 ? prod.caixaMedia : m.caixaMedia,
            dmtMedia: prod && prod.volume > 0 ? prod.dmtMedia : m.dmtMedia,
            tarifaMedia: prod && prod.volume > 0 ? prod.tarifaMedia : m.tarifaMedia,
            usouMedia: !(prod && prod.volume > 0),
            minutosParados: perd.minutos,
            volComprometido: perd.volComp,
            valComprometido: perd.valComp,
            qtdPerdas: perd.qtdPerdas
        };
    });
}

// =========================================================================
// ATUALIZAÇÃO DE KPIS, MEMÓRIA DE CÁLCULO, GRÁFICOS E TABELAS
// =========================================================================
function _gpAtualizarKPIs() {
    const lista = window._gpRegistrosFiltrados;
    const m = window._gpMetricasPeriodo;

    let valTotal = 0, valCliente = 0, valSerrana = 0;
    let volTotal = 0, volCliente = 0, volSerrana = 0;
    let minTotal = 0, minCliente = 0, minSerrana = 0;
    let viagensPerdTotal = 0;

    lista.forEach(item => {
        valTotal += item._valorPerdido;
        volTotal += item._volComprometido;
        minTotal += item._minutos;
        viagensPerdTotal += item._viagensPerdidas;

        if (item._respCat === 'CLIENTE') {
            valCliente += item._valorPerdido;
            volCliente += item._volComprometido;
            minCliente += item._minutos;
        } else if (item._respCat === 'SERRANALOG') {
            valSerrana += item._valorPerdido;
            volSerrana += item._volComprometido;
            minSerrana += item._minutos;
        }
    });

    const percCliente = valTotal > 0 ? (valCliente / valTotal) * 100 : 0;
    const percSerrana = valTotal > 0 ? (valSerrana / valTotal) * 100 : 0;
    const percImpacto = m.faturamentoTotal > 0 ? (valTotal / m.faturamentoTotal) * 100 : 0;

    document.getElementById('gpKpiValorTotal').textContent = _gpFormatMoney(valTotal);
    document.getElementById('gpKpiImpactoFat').textContent = `${percImpacto.toFixed(2)}% sobre o faturamento realizado`;

    document.getElementById('gpKpiVolumeComprometido').textContent = `${_gpFormatNum(volTotal, 1)} m³`;
    document.getElementById('gpKpiViagensPerdidas').textContent = `≈ ${_gpFormatNum(viagensPerdTotal, 1)} viagens perdidas (base caixa média)`;

    document.getElementById('gpKpiValorCliente').textContent = _gpFormatMoney(valCliente);
    document.getElementById('gpKpiSubCliente').textContent = `${_gpFormatNum(volCliente, 1)} m³ | ${_gpFormatMinutosHHMM(minCliente)} (${percCliente.toFixed(1)}%)`;

    document.getElementById('gpKpiValorSerrana').textContent = _gpFormatMoney(valSerrana);
    document.getElementById('gpKpiSubSerrana').textContent = `${_gpFormatNum(volSerrana, 1)} m³ | ${_gpFormatMinutosHHMM(minSerrana)} (${percSerrana.toFixed(1)}%)`;

    document.getElementById('gpKpiHorasTotal').textContent = _gpFormatMinutosHHMM(minTotal);
    document.getElementById('gpKpiQtdRegistros').textContent = `${lista.length} registro(s)`;

    document.getElementById('gpKpiCaixaMedia').textContent = `${_gpFormatNum(m.caixaMedia, 2)} m³`;
    document.getElementById('gpKpiDmtMedia').textContent = `${_gpFormatNum(m.dmtMedia, 1)} km`;
    document.getElementById('gpKpiTarifaMedia').textContent = `${_gpFormatMoney(m.tarifaMedia)}/m³`;
    document.getElementById('gpKpiTaxaHoraMedia').textContent = `${_gpFormatMoney(m.taxaHoraMedia)}/h`;
    document.getElementById('gpKpiProdHoraMedia').textContent = `${_gpFormatNum(m.prodHoraMedia, 2)} m³/h por frota`;

    document.getElementById('gpKpiFatRealizado').textContent = _gpFormatMoney(m.faturamentoTotal);
    document.getElementById('gpKpiVolRealizado').textContent = `${_gpFormatNum(m.volumeTotal, 1)} m³ (${m.viagensTotal} viagens)`;

    // Atualiza o exemplo auditado na Memória de Cálculo
    const elResumoEx = document.getElementById('gpResumoExemploCalculo');
    if (elResumoEx) {
        const horasDecTot = minTotal / 60;
        elResumoEx.innerHTML = `
            <strong>Resumo do Filtro Atual:</strong> Com base de <strong>${m.baseHoras}h/dia</strong>, produtividade média de <strong>${_gpFormatNum(m.prodHoraMedia, 2)} m³/h</strong> por frota e tarifa média de <strong>${_gpFormatMoney(m.tarifaMedia)}/m³</strong>, as <strong>${_gpFormatMinutosHHMM(minTotal)} (${_gpFormatNum(horasDecTot, 2)}h)</strong> paradas comprometeram <strong>${_gpFormatNum(volTotal, 1)} m³</strong> (≈ ${_gpFormatNum(viagensPerdTotal, 1)} viagens), resultando em <strong>${_gpFormatMoney(valTotal)}</strong> deixados de faturar.
        `;
    }
}

function _gpGetEChart(domId, key) {
    const dom = document.getElementById(domId);
    if (!dom || typeof echarts === 'undefined') return null;
    if (window._gpCharts[key] && window._gpCharts[key].getDom() === dom && !window._gpCharts[key].isDisposed()) {
        return window._gpCharts[key];
    }
    if (window._gpCharts[key] && !window._gpCharts[key].isDisposed()) {
        window._gpCharts[key].dispose();
    }
    window._gpCharts[key] = echarts.init(dom);
    return window._gpCharts[key];
}

function _gpRenderizarGraficos() {
    const lista = window._gpRegistrosFiltrados;
    const cfg = _gpGetConfigCliente();

    // 1. Evolução Diária
    const porDia = {};
    lista.forEach(item => {
        const k = item._keyData || 'SEM_DATA';
        if (!porDia[k]) porDia[k] = { CLIENTE: 0, SERRANALOG: 0, OUTROS: 0 };
        porDia[k][item._respCat] += item._valorPerdido;
    });
    const diasOrd = Object.keys(porDia).sort();
    const labelsDias = diasOrd.map(k => k.includes('-') ? `${k.slice(8, 10)}/${k.slice(5, 7)}` : k);

    const chEvo = _gpGetEChart('gpChartEvolucaoDiaria', 'evolucao');
    if (chEvo) {
        chEvo.setOption({
            backgroundColor: 'transparent',
            tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'shadow' },
                backgroundColor: 'rgba(15, 23, 42, 0.95)',
                borderColor: '#334155',
                textStyle: { color: '#f8fafc', fontSize: 12 },
                formatter: (params) => {
                    let total = 0;
                    let html = `<div style="font-weight:bold;border-bottom:1px solid #334155;padding-bottom:4px;margin-bottom:6px;">Dia ${params[0].axisValue}</div>`;
                    params.forEach(p => {
                        total += Number(p.value) || 0;
                        html += `${p.marker} ${p.seriesName}: <b>${_gpFormatMoney(p.value)}</b><br/>`;
                    });
                    html += `<div style="margin-top:6px;padding-top:4px;border-top:1px solid #334155;color:#fb7185;font-weight:bold;">Total Comprometido: ${_gpFormatMoney(total)}</div>`;
                    return html;
                }
            },
            legend: { top: 0, textStyle: { color: '#cbd5e1', fontSize: 11 } },
            grid: { top: 36, left: '3%', right: '3%', bottom: '4%', containLabel: true },
            xAxis: { type: 'category', data: labelsDias, axisLabel: { color: '#94a3b8', fontSize: 11 }, axisLine: { lineStyle: { color: '#334155' } } },
            yAxis: {
                type: 'value',
                axisLabel: { color: '#94a3b8', fontSize: 11, formatter: v => v >= 1000 ? `R$ ${(v / 1000).toFixed(0)}k` : `R$ ${v}` },
                splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } }
            },
            series: [
                { name: cfg.cliente, type: 'bar', stack: 'perda', data: diasOrd.map(k => Number(porDia[k].CLIENTE.toFixed(2))), itemStyle: { color: '#38bdf8' }, barMaxWidth: 38 },
                { name: cfg.serranalog, type: 'bar', stack: 'perda', data: diasOrd.map(k => Number(porDia[k].SERRANALOG.toFixed(2))), itemStyle: { color: '#a855f7' }, barMaxWidth: 38 },
                { name: 'OUTROS', type: 'bar', stack: 'perda', data: diasOrd.map(k => Number(porDia[k].OUTROS.toFixed(2))), itemStyle: { color: '#94a3b8', borderRadius: [4, 4, 0, 0] }, barMaxWidth: 38 }
            ]
        }, { notMerge: true });
    }

    // 2. Pareto por Tipo de Perda
    const porTipo = {};
    lista.forEach(item => {
        const t = String(item.tipo_perda || 'NÃO INFORMADO').trim().toUpperCase();
        porTipo[t] = (porTipo[t] || 0) + item._valorPerdido;
    });
    const tiposOrd = Object.entries(porTipo).sort((a, b) => a[1] - b[1]);

    const chTipo = _gpGetEChart('gpChartPorTipo', 'tipo');
    if (chTipo) {
        chTipo.setOption({
            backgroundColor: 'transparent',
            tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'shadow' },
                backgroundColor: 'rgba(15, 23, 42, 0.95)',
                borderColor: '#334155',
                textStyle: { color: '#f8fafc', fontSize: 12 },
                valueFormatter: v => _gpFormatMoney(v)
            },
            grid: { top: 10, left: '3%', right: '15%', bottom: '4%', containLabel: true },
            xAxis: {
                type: 'value',
                axisLabel: { color: '#94a3b8', fontSize: 10, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v },
                splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } }
            },
            yAxis: {
                type: 'category',
                data: tiposOrd.map(x => x[0]),
                axisLabel: { color: '#e2e8f0', fontSize: 11, fontWeight: 'bold' },
                axisLine: { lineStyle: { color: '#334155' } }
            },
            series: [{
                name: 'Valor Comprometido',
                type: 'bar',
                data: tiposOrd.map(x => Number(x[1].toFixed(2))),
                barMaxWidth: 26,
                itemStyle: {
                    borderRadius: [0, 6, 6, 0],
                    color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                        { offset: 0, color: '#e11d48' },
                        { offset: 1, color: '#fb7185' }
                    ])
                },
                label: {
                    show: true,
                    position: 'right',
                    color: '#f8fafc',
                    fontSize: 10,
                    fontWeight: 'bold',
                    formatter: p => _gpFormatMoney(p.value)
                }
            }]
        }, { notMerge: true });
    }

    // 3. Pizza Responsabilidade
    const somaResp = { CLIENTE: 0, SERRANALOG: 0, OUTROS: 0 };
    lista.forEach(item => { somaResp[item._respCat] += item._valorPerdido; });

    const chResp = _gpGetEChart('gpChartResponsabilidade', 'resp');
    if (chResp) {
        chResp.setOption({
            backgroundColor: 'transparent',
            tooltip: {
                trigger: 'item',
                backgroundColor: 'rgba(15, 23, 42, 0.95)',
                borderColor: '#334155',
                textStyle: { color: '#f8fafc' },
                formatter: p => `${p.marker} <b>${p.name}</b><br/>${_gpFormatMoney(p.value)} (${p.percent}%)`
            },
            legend: { bottom: 0, textStyle: { color: '#cbd5e1', fontSize: 11 } },
            series: [{
                type: 'pie',
                radius: ['45%', '72%'],
                center: ['50%', '45%'],
                avoidLabelOverlap: true,
                itemStyle: { borderRadius: 6, borderColor: '#0f172a', borderWidth: 2 },
                label: { color: '#e2e8f0', fontSize: 11, formatter: '{b}\n{d}%' },
                data: [
                    { value: Number(somaResp.CLIENTE.toFixed(2)), name: cfg.cliente, itemStyle: { color: '#38bdf8' } },
                    { value: Number(somaResp.SERRANALOG.toFixed(2)), name: cfg.serranalog, itemStyle: { color: '#a855f7' } },
                    { value: Number(somaResp.OUTROS.toFixed(2)), name: 'OUTROS', itemStyle: { color: '#64748b' } }
                ].filter(d => d.value > 0)
            }]
        }, { notMerge: true });
    }

    // 4. Top 10 Frotas
    const porFrota = {};
    lista.forEach(item => {
        const f = String(item.frota || 'N/I').trim().toUpperCase();
        porFrota[f] = (porFrota[f] || 0) + item._valorPerdido;
    });
    const topFrotas = Object.entries(porFrota).sort((a, b) => b[1] - a[1]).slice(0, 10);

    const chFrotas = _gpGetEChart('gpChartTopFrotas', 'frotas');
    if (chFrotas) {
        chFrotas.setOption({
            backgroundColor: 'transparent',
            tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'shadow' },
                backgroundColor: 'rgba(15, 23, 42, 0.95)',
                borderColor: '#334155',
                textStyle: { color: '#f8fafc' },
                valueFormatter: v => _gpFormatMoney(v)
            },
            grid: { top: 24, left: '3%', right: '3%', bottom: '8%', containLabel: true },
            xAxis: {
                type: 'category',
                data: topFrotas.map(x => x[0]),
                axisLabel: { color: '#cbd5e1', fontSize: 10, rotate: 20 },
                axisLine: { lineStyle: { color: '#334155' } }
            },
            yAxis: {
                type: 'value',
                axisLabel: { color: '#94a3b8', fontSize: 10, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v },
                splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } }
            },
            series: [{
                name: 'Valor Comprometido',
                type: 'bar',
                data: topFrotas.map(x => Number(x[1].toFixed(2))),
                barMaxWidth: 36,
                itemStyle: {
                    borderRadius: [6, 6, 0, 0],
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                        { offset: 0, color: '#a855f7' },
                        { offset: 1, color: '#6366f1' }
                    ])
                },
                label: {
                    show: true,
                    position: 'top',
                    color: '#e2e8f0',
                    fontSize: 10,
                    fontWeight: 'bold',
                    formatter: p => p.value >= 1000 ? `R$ ${(p.value / 1000).toFixed(1)}k` : `R$ ${Math.round(p.value)}`
                }
            }]
        }, { notMerge: true });
    }
}

function _gpRenderizarTabelaDiaria() {
    const tbody = document.getElementById('gpTbodyResumoDiario');
    const statusEl = document.getElementById('gpTabelaDiariaStatus');
    const lista = window._gpResumoDiarioLista || [];

    if (statusEl) statusEl.textContent = `${lista.length} dia(s) no período`;
    if (!tbody) return;

    if (!lista.length) {
        tbody.innerHTML = `<tr><td colspan="10" class="p-6 text-center text-slate-400">Nenhum dado operacional ou perda encontrada no período.</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map((d, idx) => {
        const rowBg = idx % 2 === 0 ? 'bg-slate-800/30' : 'bg-slate-900/30';
        const tagMedia = d.usouMedia
            ? `<span class="ml-1 px-1.5 py-0.5 rounded text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/30" title="Dia sem viagens registradas; usada a média do período">Média</span>`
            : '';

        return `
            <tr class="${rowBg} hover:bg-slate-700/40 transition">
                <td class="px-3 py-2 text-center font-mono font-semibold text-white whitespace-nowrap">${_gpFormatDataBR(d.dataKey)}</td>
                <td class="px-3 py-2 text-center font-mono text-slate-300">${d.qtdFrotas}</td>
                <td class="px-3 py-2 text-center font-mono text-slate-300">${d.viagens}</td>
                <td class="px-3 py-2 text-right font-mono text-slate-200">${_gpFormatNum(d.volumeReal, 1)} m³</td>
                <td class="px-3 py-2 text-right font-mono text-sky-300 whitespace-nowrap">${_gpFormatNum(d.caixaMedia, 2)} m³${tagMedia}</td>
                <td class="px-3 py-2 text-right font-mono text-indigo-300 whitespace-nowrap">${_gpFormatNum(d.dmtMedia, 1)} km</td>
                <td class="px-3 py-2 text-right font-mono text-emerald-300 whitespace-nowrap">${_gpFormatMoney(d.tarifaMedia)}</td>
                <td class="px-3 py-2 text-center font-mono font-bold text-slate-200">${_gpFormatMinutosHHMM(d.minutosParados)}</td>
                <td class="px-3 py-2 text-right font-mono font-bold text-amber-400 whitespace-nowrap">${_gpFormatNum(d.volComprometido, 1)} m³</td>
                <td class="px-3 py-2 text-right font-mono font-black text-rose-400 bg-rose-500/5 whitespace-nowrap">${_gpFormatMoney(d.valComprometido)}</td>
            </tr>
        `;
    }).join('');
}

function _gpRenderizarTabela() {
    const tbody = document.getElementById('gpTbodyPerdas');
    const statusEl = document.getElementById('gpTabelaStatus');
    const lista = window._gpRegistrosFiltrados;

    if (statusEl) statusEl.textContent = `${lista.length} registro(s) analisado(s)`;
    if (!tbody) return;

    if (!lista.length) {
        tbody.innerHTML = `<tr><td colspan="12" class="p-8 text-center text-slate-400">Nenhum registro de perda encontrado para os filtros selecionados.</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map((item, idx) => {
        const dataBr = _gpFormatDataBR(item._keyData);
        const respTxt = String(item.vcc_x_srl || '-').toUpperCase();

        let badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-600/40 text-slate-300 border border-slate-500/40">${_gpEscaparHtml(respTxt)}</span>`;
        if (item._respCat === 'CLIENTE') {
            badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40">${_gpEscaparHtml(respTxt)}</span>`;
        } else if (item._respCat === 'SERRANALOG') {
            badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40">${_gpEscaparHtml(respTxt)}</span>`;
        }

        const tagOrigem = item._origemBase === 'MEDIA'
            ? `<span class="block text-[9px] text-amber-400 font-semibold">Média Período</span>`
            : `<span class="block text-[9px] text-slate-400">${item._qtdFrotasDia} frotas no dia</span>`;

        const rowBg = idx % 2 === 0 ? 'bg-slate-800/30' : 'bg-slate-900/30';

        return `
            <tr class="${rowBg} hover:bg-slate-700/40 transition">
                <td class="px-3 py-2.5 text-center font-mono text-slate-200 whitespace-nowrap">${dataBr}</td>
                <td class="px-3 py-2.5 text-center text-slate-300 whitespace-nowrap">${_gpEscaparHtml(item.turno || '-')}</td>
                <td class="px-3 py-2.5 font-bold text-white whitespace-nowrap">${_gpEscaparHtml(item.frota || '-')}</td>
                <td class="px-3 py-2.5 max-w-[150px] truncate text-slate-300" title="${_gpEscaparHtml(item.motorista || '-')}">${_gpEscaparHtml(item.motorista || '-')}</td>
                <td class="px-3 py-2.5 max-w-[130px] truncate text-slate-200 font-medium" title="${_gpEscaparHtml(item.tipo_perda || '-')}">${_gpEscaparHtml(item.tipo_perda || '-')}</td>
                <td class="px-3 py-2.5 text-center whitespace-nowrap">${badgeResp}</td>
                <td class="px-3 py-2.5 text-center font-mono font-bold text-white whitespace-nowrap">${_gpFormatMinutosHHMM(item._minutos)}</td>
                <td class="px-3 py-2.5 text-right font-mono text-sky-300 whitespace-nowrap">
                    ${_gpFormatNum(item._caixaDia, 2)} m³
                    ${tagOrigem}
                </td>
                <td class="px-3 py-2.5 text-right font-mono text-indigo-300 whitespace-nowrap">${_gpFormatNum(item._dmtDia, 1)} km</td>
                <td class="px-3 py-2.5 text-right font-mono text-emerald-300 whitespace-nowrap">${_gpFormatMoney(item._tarifaDia)}</td>
                <td class="px-3 py-2.5 text-right font-mono font-bold text-amber-400 whitespace-nowrap">${_gpFormatNum(item._volComprometido, 1)} m³</td>
                <td class="px-3 py-2.5 text-right font-mono font-black text-rose-400 bg-rose-500/5 whitespace-nowrap">${_gpFormatMoney(item._valorPerdido)}</td>
            </tr>
        `;
    }).join('');
}

// =========================================================================
// EXPORTAÇÃO EXCEL COMPLETO (4 ABAS TABULADAS)
// =========================================================================
window.exportarPerdasGerencialExcel = function() {
    const lista = window._gpRegistrosFiltrados;
    if (!lista || !lista.length) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'info', title: 'Sem dados', text: 'Não há registros para exportar.', background: '#1e293b', color: '#f8fafc' });
        } else {
            alert('Não há registros para exportar.');
        }
        return;
    }
    if (typeof XLSX === 'undefined') {
        alert('Biblioteca XLSX não carregada.');
        return;
    }

    const cfg = _gpGetConfigCliente();
    const m = window._gpMetricasPeriodo;
    const dataIni = _gpFormatDataBR(document.getElementById('gpFiltroDataIni')?.value);
    const dataFim = _gpFormatDataBR(document.getElementById('gpFiltroDataFim')?.value);

    let valTot = 0, volTot = 0, minTot = 0, viagTot = 0;
    let valCli = 0, volCli = 0, minCli = 0;
    let valSrl = 0, volSrl = 0, minSrl = 0;

    const porMotivo = {};
    lista.forEach(i => {
        valTot += i._valorPerdido;
        volTot += i._volComprometido;
        minTot += i._minutos;
        viagTot += i._viagensPerdidas;

        if (i._respCat === 'CLIENTE') { valCli += i._valorPerdido; volCli += i._volComprometido; minCli += i._minutos; }
        else if (i._respCat === 'SERRANALOG') { valSrl += i._valorPerdido; volSrl += i._volComprometido; minSrl += i._minutos; }

        const mot = String(i.tipo_perda || 'NÃO INFORMADO').toUpperCase();
        if (!porMotivo[mot]) porMotivo[mot] = { qtd: 0, min: 0, vol: 0, val: 0 };
        porMotivo[mot].qtd += 1;
        porMotivo[mot].min += i._minutos;
        porMotivo[mot].vol += i._volComprometido;
        porMotivo[mot].val += i._valorPerdido;
    });

    const wb = XLSX.utils.book_new();

    // ABA 1: RESUMO EXECUTIVO + METODOLOGIA
    const abaResumo = [
        { 'INDICADOR': 'RELATÓRIO GERENCIAL DE PERDAS', 'VALOR': `SERRANALOG FLORESTAL — ${_gpGetFilialNome()}` },
        { 'INDICADOR': 'PERÍODO ANALISADO', 'VALOR': `${dataIni} a ${dataFim}` },
        { 'INDICADOR': 'BASE HORAS OPERACIONAIS / DIA', 'VALOR': `${m.baseHoras} horas` },
        { 'INDICADOR': '', 'VALOR': '' },
        { 'INDICADOR': 'VALOR COMPROMETIDO TOTAL (R$)', 'VALOR': parseFloat(valTot.toFixed(2)) },
        { 'INDICADOR': 'VOLUME COMPROMETIDO TOTAL (m³)', 'VALOR': parseFloat(volTot.toFixed(2)) },
        { 'INDICADOR': 'VIAGENS PERDIDAS ESTIMADAS', 'VALOR': parseFloat(viagTot.toFixed(2)) },
        { 'INDICADOR': 'TEMPO TOTAL PARADO (HH:MM)', 'VALOR': _gpFormatMinutosHHMM(minTot) },
        { 'INDICADOR': `COMPROMETIDO ${cfg.cliente} (R$)`, 'VALOR': parseFloat(valCli.toFixed(2)) },
        { 'INDICADOR': `COMPROMETIDO ${cfg.cliente} (m³ / HH:MM)`, 'VALOR': `${_gpFormatNum(volCli, 1)} m³ | ${_gpFormatMinutosHHMM(minCli)}` },
        { 'INDICADOR': 'COMPROMETIDO SERRANALOG (R$)', 'VALOR': parseFloat(valSrl.toFixed(2)) },
        { 'INDICADOR': 'COMPROMETIDO SERRANALOG (m³ / HH:MM)', 'VALOR': `${_gpFormatNum(volSrl, 1)} m³ | ${_gpFormatMinutosHHMM(minSrl)}` },
        { 'INDICADOR': '', 'VALOR': '' },
        { 'INDICADOR': 'FATURAMENTO TRANSP. REALIZADO (R$)', 'VALOR': parseFloat(m.faturamentoTotal.toFixed(2)) },
        { 'INDICADOR': 'VOLUME REALIZADO NO PERÍODO (m³)', 'VALOR': parseFloat(m.volumeTotal.toFixed(2)) },
        { 'INDICADOR': 'CAIXA DE CARGA MÉDIA (m³/VIAGEM)', 'VALOR': parseFloat(m.caixaMedia.toFixed(2)) },
        { 'INDICADOR': 'DMT MÉDIA DO PERÍODO (km)', 'VALOR': parseFloat(m.dmtMedia.toFixed(2)) },
        { 'INDICADOR': 'TARIFA MÉDIA DO PERÍODO (R$/m³)', 'VALOR': parseFloat(m.tarifaMedia.toFixed(4)) },
        { 'INDICADOR': 'FÓRMULA DE CÁLCULO', 'VALOR': 'Vol. Comprometido = Horas Paradas × ((Vol. Dia ÷ Frotas Ativas Dia) ÷ Base Horas) | Valor = Vol. Comprometido × Tarifa Média Dia' }
    ];
    const wsResumo = XLSX.utils.json_to_sheet(abaResumo);
    wsResumo['!cols'] = [{ wch: 40 }, { wch: 65 }];
    XLSX.utils.book_append_sheet(wb, wsResumo, 'Resumo Executivo');

    // ABA 2: BASE DIÁRIA AUDITADA
    const abaDiaria = (window._gpResumoDiarioLista || []).map(d => ({
        'DATA': _gpFormatDataBR(d.dataKey),
        'FROTAS ATIVAS': d.qtdFrotas,
        'VIAGENS REALIZADAS': d.viagens,
        'VOLUME REAL (m³)': parseFloat(d.volumeReal.toFixed(2)),
        'FATURAMENTO REAL (R$)': parseFloat(d.faturamentoReal.toFixed(2)),
        'CAIXA MÉDIA (m³)': parseFloat(d.caixaMedia.toFixed(2)),
        'DMT MÉDIA (km)': parseFloat(d.dmtMedia.toFixed(2)),
        'TARIFA MÉDIA (R$/m³)': parseFloat(d.tarifaMedia.toFixed(4)),
        'ORIGEM BASE': d.usouMedia ? 'MÉDIA PERÍODO' : 'REAL DO DIA',
        'HORAS PARADAS': _gpFormatMinutosHHMM(d.minutosParados),
        'VOL. COMPROMETIDO (m³)': parseFloat(d.volComprometido.toFixed(2)),
        'VALOR COMPROMETIDO (R$)': parseFloat(d.valComprometido.toFixed(2))
    }));
    const wsDiaria = XLSX.utils.json_to_sheet(abaDiaria);
    wsDiaria['!cols'] = Array(12).fill({ wch: 20 });
    XLSX.utils.book_append_sheet(wb, wsDiaria, 'Base Diaria (DMT e Caixa)');

    // ABA 3: RESUMO POR MOTIVO
    const abaMotivos = Object.entries(porMotivo)
        .sort((a, b) => b[1].val - a[1].val)
        .map(([motivo, obj]) => ({
            'TIPO DE PERDA': motivo,
            'OCORRÊNCIAS': obj.qtd,
            'TEMPO PARADO': _gpFormatMinutosHHMM(obj.min),
            'VOLUME COMPROMETIDO (m³)': parseFloat(obj.vol.toFixed(2)),
            'VALOR COMPROMETIDO (R$)': parseFloat(obj.val.toFixed(2)),
            '% DO TOTAL': valTot > 0 ? parseFloat(((obj.val / valTot) * 100).toFixed(2)) : 0
        }));
    const wsMotivos = XLSX.utils.json_to_sheet(abaMotivos);
    wsMotivos['!cols'] = [{ wch: 26 }, { wch: 14 }, { wch: 16 }, { wch: 24 }, { wch: 24 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsMotivos, 'Resumo por Motivo');

    // ABA 4: DETALHAMENTO COMPLETO
    const abaDetalhe = lista.map(item => ({
        'DATA': _gpFormatDataBR(item._keyData),
        'TURNO': item.turno || '',
        'FROTA': item.frota || '',
        'MOTORISTA': item.motorista || '',
        'TIPO DE PERDA': item.tipo_perda || '',
        [cfg.titulo]: item.vcc_x_srl || '',
        'LOCAL': item.local || '',
        'HORA INÍCIO': item.hora_inicio ? item.hora_inicio.slice(0, 5) : '',
        'HORA FIM': item.hora_fim ? item.hora_fim.slice(0, 5) : '',
        'TEMPO PARADO': _gpFormatMinutosHHMM(item._minutos),
        'HORAS DECIMAIS': parseFloat(item._horasDec.toFixed(2)),
        'CAIXA MÉDIA DIA (m³)': parseFloat(item._caixaDia.toFixed(2)),
        'DMT DIA (km)': parseFloat(item._dmtDia.toFixed(2)),
        'TARIFA MÉDIA DIA (R$/m³)': parseFloat(item._tarifaDia.toFixed(4)),
        'VOL. COMPROMETIDO (m³)': parseFloat(item._volComprometido.toFixed(2)),
        'VIAGENS PERDIDAS (EST.)': parseFloat(item._viagensPerdidas.toFixed(2)),
        'VALOR COMPROMETIDO (R$)': parseFloat(item._valorPerdido.toFixed(2)),
        'DESCRIÇÃO': item.descricao || '',
        'PLANO DE AÇÃO': item.plano_acao || ''
    }));
    const wsDetalhe = XLSX.utils.json_to_sheet(abaDetalhe);
    wsDetalhe['!cols'] = Array(19).fill({ wch: 20 });
    XLSX.utils.book_append_sheet(wb, wsDetalhe, 'Detalhamento Completo');

    const dataHoje = _gpFormatDataISO(new Date());
    XLSX.writeFile(wb, `Relatorio_Gerencial_Perdas_${dataHoje}.xlsx`);
};

// =========================================================================
// EXPORTAÇÃO PDF MODERNO (RESUMIDO EXECUTIVO OU COMPLETO)
// =========================================================================
window.exportarPerdasGerencialPDF = function(modo = 'resumido') {
    const lista = window._gpRegistrosFiltrados;
    if (!lista || !lista.length) {
        if (typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'info', title: 'Sem dados', text: 'Não há registros para gerar o PDF.', background: '#1e293b', color: '#f8fafc' });
        } else {
            alert('Não há registros para gerar o PDF.');
        }
        return;
    }

    if (!window.jspdf || !window.jspdf.jsPDF) {
        alert('Biblioteca jsPDF não carregada.');
        return;
    }

    const { jsPDF } = window.jspdf;
    const isCompleto = modo === 'completo';
    const doc = new jsPDF({ orientation: isCompleto ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const cfg = _gpGetConfigCliente();
    const m = window._gpMetricasPeriodo;

    const dataIni = _gpFormatDataBR(document.getElementById('gpFiltroDataIni')?.value);
    const dataFim = _gpFormatDataBR(document.getElementById('gpFiltroDataFim')?.value);

    let valTot = 0, volTot = 0, minTot = 0, viagTot = 0;
    let valCli = 0, volCli = 0, minCli = 0;
    let valSrl = 0, volSrl = 0, minSrl = 0;
    const porMotivo = {};

    lista.forEach(i => {
        valTot += i._valorPerdido;
        volTot += i._volComprometido;
        minTot += i._minutos;
        viagTot += i._viagensPerdidas;

        if (i._respCat === 'CLIENTE') { valCli += i._valorPerdido; volCli += i._volComprometido; minCli += i._minutos; }
        else if (i._respCat === 'SERRANALOG') { valSrl += i._valorPerdido; volSrl += i._volComprometido; minSrl += i._minutos; }

        const mot = String(i.tipo_perda || 'NÃO INFORMADO').toUpperCase();
        if (!porMotivo[mot]) porMotivo[mot] = { qtd: 0, min: 0, vol: 0, val: 0 };
        porMotivo[mot].qtd += 1;
        porMotivo[mot].min += i._minutos;
        porMotivo[mot].vol += i._volComprometido;
        porMotivo[mot].val += i._valorPerdido;
    });

    // Cabeçalho Moderno Escuro
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageWidth, 26, 'F');
    doc.setFillColor(225, 29, 72);
    doc.rect(0, 26, pageWidth, 1.5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(`SERRANALOG FLORESTAL — RELATÓRIO DE PERDAS (${isCompleto ? 'COMPLETO' : 'RESUMIDO'})`, 14, 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(148, 163, 184);
    doc.text(`Filial: ${_gpGetFilialNome()}  |  Período: ${dataIni} a ${dataFim}  |  Base: ${m.baseHoras}h/dia  |  Emissão: ${new Date().toLocaleString('pt-BR')}`, 14, 19);

    // Cards KPIs no PDF
    let y = 33;
    const cardGap = 4;
    const cardW = (pageWidth - 28 - cardGap * 3) / 4;
    const cards = [
        { titulo: 'VALOR COMPROMETIDO', valor: _gpFormatMoney(valTot), sub: `${lista.length} registros`, cor: [225, 29, 72] },
        { titulo: 'VOLUME COMPROMETIDO', valor: `${_gpFormatNum(volTot, 1)} m³`, sub: `~ ${_gpFormatNum(viagTot, 1)} viagens`, cor: [217, 119, 6] },
        { titulo: `PERDA ${cfg.cliente}`, valor: _gpFormatMoney(valCli), sub: `${_gpFormatNum(volCli, 1)} m³ | ${_gpFormatMinutosHHMM(minCli)}`, cor: [2, 132, 199] },
        { titulo: 'PERDA SERRANALOG', valor: _gpFormatMoney(valSrl), sub: `${_gpFormatNum(volSrl, 1)} m³ | ${_gpFormatMinutosHHMM(minSrl)}`, cor: [126, 34, 206] }
    ];

    cards.forEach((c, idx) => {
        const x = 14 + idx * (cardW + cardGap);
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

    y += 26;

    // Caixa de Parâmetros & Metodologia de Cálculo
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(14, y, pageWidth - 28, 17, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text('PARÂMETROS DO PERÍODO E METODOLOGIA DE CÁLCULO:', 17, y + 5.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
        `Caixa Média: ${_gpFormatNum(m.caixaMedia, 2)} m³  |  DMT Média: ${_gpFormatNum(m.dmtMedia, 1)} km  |  Tarifa Média: ${_gpFormatMoney(m.tarifaMedia)}/m³  |  Tempo Parado: ${_gpFormatMinutosHHMM(minTot)}  |  Produtividade Média: ${_gpFormatNum(m.prodHoraMedia, 2)} m³/h`,
        17, y + 10.5
    );
    doc.text(
        'Fórmula: Volume Comprometido = Horas Paradas × ((Volume Dia ÷ Frotas Ativas Dia) ÷ Base Horas). Valor Comprometido = Volume Comprometido × Tarifa Média do Dia.',
        17, y + 14.8
    );

    y += 22;

    // Tabela 1: Ranking por Motivo
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('1. Resumo por Tipo de Perda', 14, y);
    y += 2;

    const rowsMotivo = Object.entries(porMotivo)
        .sort((a, b) => b[1].val - a[1].val)
        .map(([mot, o]) => [
            mot,
            String(o.qtd),
            _gpFormatMinutosHHMM(o.min),
            `${_gpFormatNum(o.vol, 1)} m³`,
            _gpFormatMoney(o.val),
            `${valTot > 0 ? ((o.val / valTot) * 100).toFixed(1) : '0.0'}%`
        ]);

    doc.autoTable({
        startY: y,
        head: [['Tipo de Perda', 'Qtd', 'Tempo Parado', 'Vol. Comprometido', 'Valor Comprometido', '% Total']],
        body: rowsMotivo,
        theme: 'striped',
        headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
        bodyStyles: { fontSize: 7.5, textColor: [30, 41, 59] },
        columnStyles: { 1: { halign: 'center' }, 2: { halign: 'center' }, 3: { halign: 'right' }, 4: { halign: 'right', fontStyle: 'bold' }, 5: { halign: 'right' } },
        margin: { left: 14, right: 14 }
    });

    y = doc.lastAutoTable.finalY + 8;

    // Tabela 2: Base Diária Auditada (Caixa Média, DMT, Tarifa Média)
    if (y > doc.internal.pageSize.getHeight() - 40) {
        doc.addPage();
        y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('2. Base Diária Auditada (Caixa Média, DMT, Tarifa Média e Perdas)', 14, y);
    y += 2;

    const rowsDiaria = (window._gpResumoDiarioLista || []).map(d => [
        _gpFormatDataBR(d.dataKey),
        String(d.qtdFrotas),
        String(d.viagens),
        `${_gpFormatNum(d.volumeReal, 1)} m³`,
        `${_gpFormatNum(d.caixaMedia, 2)} m³`,
        `${_gpFormatNum(d.dmtMedia, 1)} km`,
        _gpFormatMoney(d.tarifaMedia),
        _gpFormatMinutosHHMM(d.minutosParados),
        `${_gpFormatNum(d.volComprometido, 1)} m³`,
        _gpFormatMoney(d.valComprometido)
    ]);

    doc.autoTable({
        startY: y,
        head: [['Data', 'Frotas', 'Viag.', 'Vol. Real', 'Caixa Méd.', 'DMT Méd.', 'Tarifa Méd.', 'H. Paradas', 'Vol. Comp.', 'Valor Comp.']],
        body: rowsDiaria,
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5 },
        bodyStyles: { fontSize: 7, textColor: [30, 41, 59] },
        columnStyles: {
            0: { halign: 'center' }, 1: { halign: 'center' }, 2: { halign: 'center' },
            3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' },
            6: { halign: 'right' }, 7: { halign: 'center' }, 8: { halign: 'right' },
            9: { halign: 'right', fontStyle: 'bold', textColor: [190, 18, 60] }
        },
        margin: { left: 14, right: 14 }
    });

    // Se modo for COMPLETO, adiciona a tabela com todos os registros individuais
    if (isCompleto) {
        doc.addPage();
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(15, 23, 42);
        doc.text('3. Detalhamento Completo de Registros de Perda', 14, 16);

        const rowsDet = lista.map(item => [
            _gpFormatDataBR(item._keyData),
            item.turno || '-',
            item.frota || '-',
            item.motorista || '-',
            item.tipo_perda || '-',
            item.vcc_x_srl || '-',
            _gpFormatMinutosHHMM(item._minutos),
            `${_gpFormatNum(item._caixaDia, 2)} m³`,
            `${_gpFormatNum(item._dmtDia, 1)} km`,
            _gpFormatMoney(item._tarifaDia),
            `${_gpFormatNum(item._volComprometido, 1)} m³`,
            _gpFormatMoney(item._valorPerdido)
        ]);

        doc.autoTable({
            startY: 20,
            head: [['Data', 'Turno', 'Frota', 'Motorista', 'Tipo de Perda', 'Resp.', 'Tempo', 'Caixa Méd.', 'DMT', 'Tarifa', 'Vol. Comp.', 'Valor Comp.']],
            body: rowsDet,
            theme: 'striped',
            headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.5 },
            bodyStyles: { fontSize: 6.8, textColor: [30, 41, 59] },
            columnStyles: {
                0: { halign: 'center' }, 1: { halign: 'center' }, 5: { halign: 'center' },
                6: { halign: 'center', fontStyle: 'bold' }, 7: { halign: 'right' }, 8: { halign: 'right' },
                9: { halign: 'right' }, 10: { halign: 'right' }, 11: { halign: 'right', fontStyle: 'bold', textColor: [190, 18, 60] }
            },
            margin: { left: 14, right: 14 }
        });
    }

    // Rodapé com numeração de páginas
    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text(`Serranalog Florestal — SGC Gerencial`, 14, doc.internal.pageSize.getHeight() - 7);
        doc.text(`Página ${i} de ${totalPages}`, pageWidth - 32, doc.internal.pageSize.getHeight() - 7);
    }

    const dataHoje = _gpFormatDataISO(new Date());
    doc.save(`Relatorio_Perdas_${isCompleto ? 'Completo' : 'Resumido'}_${dataHoje}.pdf`);
};