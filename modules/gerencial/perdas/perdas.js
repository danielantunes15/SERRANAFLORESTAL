// ==================== modules/gerencial/perdas/perdas.js ====================
// Análise Financeira de Perdas (Cruzamento Controle de Perdas x Faturamento Real Diário)

window._gpPerdasBrutas = [];
window._gpViagensBrutas = [];
window._gpTarifadoresLista = [];
window._gpTarifadoresAtivos = [];
window._gpTarifadorPadrao = null;
window._gpMapaFaturamentoDia = {};
window._gpTaxaHoraMediaPeriodo = 0;
window._gpFatDiaPorFrotaMediaPeriodo = 0;
window._gpFaturamentoTotalTranspPeriodo = 0;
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
    if (elKpiCliente) elKpiCliente.textContent = `Perda ${cfg.cliente}`;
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
                badge.className = 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-2';
            }
        } else {
            window._gpTarifadoresLista = [];
            window._gpTarifadoresAtivos = [];
            window._gpTarifadorPadrao = null;
            if (txtBadge) txtBadge.textContent = 'Usando Valor CT-e (Sem Tarifador)';
            if (badge) {
                badge.className = 'bg-amber-600/20 text-amber-300 border border-amber-500/40 text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-2';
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
    const statusEl = document.getElementById('gpTabelaStatus');

    const dataIni = document.getElementById('gpFiltroDataIni')?.value || '';
    const dataFim = document.getElementById('gpFiltroDataFim')?.value || '';

    if (!sb || !dataIni || !dataFim) return;

    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="11" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i> Cruzando perdas com o faturamento diário da frota...</td></tr>`;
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
        dtIniObj.setDate(dtIniObj.getDate() - 10);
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
            tbody.innerHTML = `<tr><td colspan="11" class="p-8 text-center text-rose-400 font-semibold">Erro ao carregar dados: ${_gpEscaparHtml(err.message)}</td></tr>`;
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

window.recalcularPerdasGerencial = function() {
    const dataIni = document.getElementById('gpFiltroDataIni')?.value || '';
    const dataFim = document.getElementById('gpFiltroDataFim')?.value || '';
    const baseHoras = Math.max(1, parseFloat(document.getElementById('gpBaseHorasDia')?.value) || 24);
    const isFilial6 = _gpGetFilialId() === '6';

    // 1. Agregar Faturamento Real de Transporte por Dia + Frotas Ativas no Dia
    const mapaDia = {};
    let fatTotalPeriodo = 0;

    window._gpViagensBrutas.forEach(r => {
        const tr = String(r.transportadora || '').trim().toUpperCase();
        const isSerrana = tr.includes('SERRANALOG') || tr.includes('SERRANA LOG') || tr.includes('SERRANA');
        if (!isSerrana) return;

        const dtFim = r.dtFimDescarFabrica && String(r.dtFimDescarFabrica).trim() !== '' && String(r.dtFimDescarFabrica).trim() !== '-' ? r.dtFimDescarFabrica : null;
        const dtBase = r.dataDaBaseExcel && String(r.dataDaBaseExcel).trim() !== '' && String(r.dataDaBaseExcel).trim() !== '-' ? r.dataDaBaseExcel : null;
        const keyData = _gpNormalizarDataKey(dtFim || dtBase || r.created_at);

        if (!keyData || (dataIni && keyData < dataIni) || (dataFim && keyData > dataFim)) return;

        const vol = _gpToNumber(r.volumeReal) > 0 ? _gpToNumber(r.volumeReal) : _gpToNumber(r.pesoLiquido);
        const tipoConj = String(r.tipo_conjunto || '').trim().toUpperCase();
        const op = isFilial6 ? _gpIdentificarOperacaoF6(r) : String(r.operacao || '');
        const placa = String(r.placa || '').trim().toUpperCase();

        let recTransp = 0;
        if (window._gpTarifadorPadrao) {
            const tarifa = _gpCalcularTarifaTransporte(r.distanciaAsfalto, r.distanciaTerra, r.distancia_total, tipoConj, op, keyData);
            recTransp = tarifa * vol;
        } else {
            recTransp = _gpToNumber(r.valor_cte);
        }

        if (!mapaDia[keyData]) {
            mapaDia[keyData] = {
                faturamento: 0,
                viagens: 0,
                volume: 0,
                placas: new Set(),
                fatPorFrota: 0,
                taxaHora: 0
            };
        }

        mapaDia[keyData].faturamento += recTransp;
        mapaDia[keyData].viagens += 1;
        mapaDia[keyData].volume += vol;
        if (placa && placa !== 'N/A' && placa !== '-') {
            mapaDia[keyData].placas.add(placa);
        }
        fatTotalPeriodo += recTransp;
    });

    // Calcular Taxa Horária por Dia e Média do Período (Fallback)
    let somaFatPorFrota = 0;
    let diasComProducao = 0;

    Object.keys(mapaDia).forEach(k => {
        const d = mapaDia[k];
        const qtdFrotas = Math.max(1, d.placas.size);
        d.qtdFrotas = qtdFrotas;
        d.fatPorFrota = d.faturamento / qtdFrotas;
        d.taxaHora = d.fatPorFrota / baseHoras;

        if (d.faturamento > 0) {
            somaFatPorFrota += d.fatPorFrota;
            diasComProducao += 1;
        }
    });

    const fatDiaFrotaMedia = diasComProducao > 0 ? (somaFatPorFrota / diasComProducao) : 0;
    const taxaHoraMediaPeriodo = fatDiaFrotaMedia / baseHoras;

    window._gpMapaFaturamentoDia = mapaDia;
    window._gpFatDiaPorFrotaMediaPeriodo = fatDiaFrotaMedia;
    window._gpTaxaHoraMediaPeriodo = taxaHoraMediaPeriodo;
    window._gpFaturamentoTotalTranspPeriodo = fatTotalPeriodo;

    // 2. Cruzar cada registro de perda com a Taxa Horária do seu respectivo dia
    window._gpRegistrosCalculados = window._gpPerdasBrutas.map(item => {
        const keyData = _gpNormalizarDataKey(item.data_inicio || item.data);
        const minutos = _gpCalcularMinutosPerda(item);
        const horasDec = minutos / 60;
        const infoDia = mapaDia[keyData];

        let fatPorFrotaDia = 0;
        let taxaHora = 0;
        let origemTaxa = 'DIA';
        let qtdFrotasDia = 0;

        if (infoDia && infoDia.taxaHora > 0) {
            fatPorFrotaDia = infoDia.fatPorFrota;
            taxaHora = infoDia.taxaHora;
            qtdFrotasDia = infoDia.qtdFrotas;
            origemTaxa = 'DIA';
        } else {
            fatPorFrotaDia = fatDiaFrotaMedia;
            taxaHora = taxaHoraMediaPeriodo;
            qtdFrotasDia = 0;
            origemTaxa = 'MEDIA';
        }

        const valorPerdido = horasDec * taxaHora;
        const respCat = _gpClassificarResponsabilidade(item.vcc_x_srl);

        return {
            ...item,
            _keyData: keyData,
            _minutos: minutos,
            _horasDec: horasDec,
            _respCat: respCat,
            _fatPorFrotaDia: fatPorFrotaDia,
            _taxaHora: taxaHora,
            _origemTaxa: origemTaxa,
            _qtdFrotasDia: qtdFrotasDia,
            _valorPerdido: valorPerdido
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

    _gpAtualizarKPIs();
    _gpRenderizarGraficos();
    _gpRenderizarTabela();
};

// =========================================================================
// ATUALIZAÇÃO DE KPIS, GRÁFICOS E TABELA
// =========================================================================
function _gpAtualizarKPIs() {
    const lista = window._gpRegistrosFiltrados;
    let valTotal = 0, valCliente = 0, valSerrana = 0;
    let minTotal = 0, minCliente = 0, minSerrana = 0;

    lista.forEach(item => {
        valTotal += item._valorPerdido;
        minTotal += item._minutos;
        if (item._respCat === 'CLIENTE') {
            valCliente += item._valorPerdido;
            minCliente += item._minutos;
        } else if (item._respCat === 'SERRANALOG') {
            valSerrana += item._valorPerdido;
            minSerrana += item._minutos;
        }
    });

    const percCliente = valTotal > 0 ? (valCliente / valTotal) * 100 : 0;
    const percSerrana = valTotal > 0 ? (valSerrana / valTotal) * 100 : 0;
    const fatReal = window._gpFaturamentoTotalTranspPeriodo || 0;
    const percImpacto = fatReal > 0 ? (valTotal / fatReal) * 100 : 0;

    document.getElementById('gpKpiValorTotal').textContent = _gpFormatMoney(valTotal);
    document.getElementById('gpKpiSubTotal').textContent = `${lista.length} registro(s) filtrado(s)`;

    document.getElementById('gpKpiValorCliente').textContent = _gpFormatMoney(valCliente);
    document.getElementById('gpKpiSubCliente').textContent = `${_gpFormatMinutosHHMM(minCliente)} (${percCliente.toFixed(1)}%)`;

    document.getElementById('gpKpiValorSerrana').textContent = _gpFormatMoney(valSerrana);
    document.getElementById('gpKpiSubSerrana').textContent = `${_gpFormatMinutosHHMM(minSerrana)} (${percSerrana.toFixed(1)}%)`;

    document.getElementById('gpKpiHorasTotal').textContent = _gpFormatMinutosHHMM(minTotal);
    document.getElementById('gpKpiImpactoFat').textContent = `${percImpacto.toFixed(2)}% sobre o faturado`;

    document.getElementById('gpKpiTaxaHoraMedia').textContent = _gpFormatMoney(window._gpTaxaHoraMediaPeriodo);
    document.getElementById('gpKpiFatRealizado').textContent = `Fat. Transp: ${_gpFormatMoney(fatReal)}`;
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

    // 1. Evolução Diária (Empilhado: Cliente x Serranalog x Outros)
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
                    html += `<div style="margin-top:6px;padding-top:4px;border-top:1px solid #334155;color:#fb7185;font-weight:bold;">Total Perdido: ${_gpFormatMoney(total)}</div>`;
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
                { name: cfg.serranalog, type: 'bar', stack: 'perda', data: diasOrd.map(k => Number(porDia[k].SERRANALOG.toFixed(2))), itemStyle: { color: '#f59e0b' }, barMaxWidth: 38 },
                { name: 'OUTROS', type: 'bar', stack: 'perda', data: diasOrd.map(k => Number(porDia[k].OUTROS.toFixed(2))), itemStyle: { color: '#94a3b8', borderRadius: [4, 4, 0, 0] }, barMaxWidth: 38 }
            ]
        }, { notMerge: true });
    }

    // 2. Pareto por Tipo de Perda (R$)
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
            grid: { top: 10, left: '3%', right: '14%', bottom: '4%', containLabel: true },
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
                name: 'Perda (R$)',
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
                    { value: Number(somaResp.SERRANALOG.toFixed(2)), name: cfg.serranalog, itemStyle: { color: '#f59e0b' } },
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
                name: 'Faturamento Perdido',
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

function _gpRenderizarTabela() {
    const tbody = document.getElementById('gpTbodyPerdas');
    const statusEl = document.getElementById('gpTabelaStatus');
    const lista = window._gpRegistrosFiltrados;

    if (statusEl) statusEl.textContent = `${lista.length} registro(s) analisado(s)`;
    if (!tbody) return;

    if (!lista.length) {
        tbody.innerHTML = `<tr><td colspan="11" class="p-8 text-center text-slate-400">Nenhum registro de perda encontrado para os filtros selecionados.</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map((item, idx) => {
        const dataBr = item._keyData ? item._keyData.split('-').reverse().join('/') : '-';
        const respTxt = String(item.vcc_x_srl || '-').toUpperCase();

        let badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-600/40 text-slate-300 border border-slate-500/40">${_gpEscaparHtml(respTxt)}</span>`;
        if (item._respCat === 'CLIENTE') {
            badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40">${_gpEscaparHtml(respTxt)}</span>`;
        } else if (item._respCat === 'SERRANALOG') {
            badgeResp = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">${_gpEscaparHtml(respTxt)}</span>`;
        }

        const tagOrigem = item._origemTaxa === 'MEDIA'
            ? `<span class="block text-[9px] text-amber-400 font-semibold" title="Dia sem viagens registradas; usada a média do período">Média Período</span>`
            : `<span class="block text-[9px] text-slate-400">${item._qtdFrotasDia} frotas no dia</span>`;

        const rowBg = idx % 2 === 0 ? 'bg-slate-800/30' : 'bg-slate-900/30';

        return `
            <tr class="${rowBg} hover:bg-slate-700/40 transition">
                <td class="px-3 py-2.5 text-center font-mono text-slate-200 whitespace-nowrap">${dataBr}</td>
                <td class="px-3 py-2.5 text-center text-slate-300 whitespace-nowrap">${_gpEscaparHtml(item.turno || '-')}</td>
                <td class="px-3 py-2.5 font-bold text-white whitespace-nowrap">${_gpEscaparHtml(item.frota || '-')}</td>
                <td class="px-3 py-2.5 max-w-[160px] truncate text-slate-300" title="${_gpEscaparHtml(item.motorista || '-')}">${_gpEscaparHtml(item.motorista || '-')}</td>
                <td class="px-3 py-2.5 max-w-[140px] truncate text-slate-200 font-medium" title="${_gpEscaparHtml(item.tipo_perda || '-')}">${_gpEscaparHtml(item.tipo_perda || '-')}</td>
                <td class="px-3 py-2.5 text-center whitespace-nowrap">${badgeResp}</td>
                <td class="px-3 py-2.5 max-w-[130px] truncate text-slate-300" title="${_gpEscaparHtml(item.local || '-')}">${_gpEscaparHtml(item.local || '-')}</td>
                <td class="px-3 py-2.5 text-center font-mono font-bold text-amber-300 whitespace-nowrap">${_gpFormatMinutosHHMM(item._minutos)}</td>
                <td class="px-3 py-2.5 text-right font-mono text-sky-300 whitespace-nowrap">
                    ${_gpFormatMoney(item._fatPorFrotaDia)}
                    ${tagOrigem}
                </td>
                <td class="px-3 py-2.5 text-right font-mono text-emerald-300 whitespace-nowrap">${_gpFormatMoney(item._taxaHora)}/h</td>
                <td class="px-3 py-2.5 text-right font-mono font-black text-rose-400 bg-rose-500/5 whitespace-nowrap">${_gpFormatMoney(item._valorPerdido)}</td>
            </tr>
        `;
    }).join('');
}

// =========================================================================
// EXPORTAÇÃO PARA EXCEL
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
    const linhas = lista.map(item => ({
        'DATA': item._keyData ? item._keyData.split('-').reverse().join('/') : '',
        'TURNO': item.turno || '',
        'FROTA': item.frota || '',
        'MOTORISTA': item.motorista || '',
        'TIPO DE PERDA': item.tipo_perda || '',
        [cfg.titulo]: item.vcc_x_srl || '',
        'LOCAL': item.local || '',
        'HORA INÍCIO': item.hora_inicio ? item.hora_inicio.slice(0, 5) : '',
        'HORA FIM': item.hora_fim ? item.hora_fim.slice(0, 5) : '',
        'TEMPO PARADO (HH:MM)': _gpFormatMinutosHHMM(item._minutos),
        'HORAS DECIMAIS': parseFloat(item._horasDec.toFixed(2)),
        'FATURAMENTO MÉDIO DIA/FROTA (R$)': parseFloat(item._fatPorFrotaDia.toFixed(2)),
        'BASE CÁLCULO': item._origemTaxa === 'MEDIA' ? 'MÉDIA DO PERÍODO' : `REAL DO DIA (${item._qtdFrotasDia} FROTAS)`,
        'VALOR/HORA (R$)': parseFloat(item._taxaHora.toFixed(2)),
        'DEIXOU DE FATURAR (R$)': parseFloat(item._valorPerdido.toFixed(2)),
        'DESCRIÇÃO': item.descricao || '',
        'PLANO DE AÇÃO': item.plano_acao || ''
    }));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(linhas);
    ws['!cols'] = [
        { wch: 12 }, { wch: 10 }, { wch: 16 }, { wch: 24 }, { wch: 18 },
        { wch: 18 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 18 },
        { wch: 15 }, { wch: 26 }, { wch: 24 }, { wch: 16 }, { wch: 22 },
        { wch: 36 }, { wch: 36 }
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Perdas Financeiras');

    const dataHoje = _gpFormatDataISO(new Date());
    XLSX.writeFile(wb, `Analise_Financeira_Perdas_${dataHoje}.xlsx`);
};