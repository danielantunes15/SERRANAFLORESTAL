// ==================== modules/gerencial/visao_executiva/visao_executiva.js ====================
var execChartComparativo = null;
var execChartEvolucao = null;
var execChart7Dias = null;
var execResizeBound = false;
var execUltimoResumoWpp = '';
var execRequestSeq = 0;
var execDiaDebounceTimer = null;

const exec_tarifaCache = new Map();
const exec_dateCache = new Map();

// Cache em memória com viagens JÁ PRÉ-PROCESSADAS para filtros instantâneos (0ms)
var exec_cacheDados = {
    key: null,
    timestamp: 0,
    minDateISO: null,
    maxDateISO: null,
    filiaisDB: [],
    gruasData: [],
    tarifadoresTodos: [],
    frotaDB: [],
    osDB: [],
    metasDB: [],
    dmDB: [],
    viagensProcessadas: []
};

function exec_toNumber(val) {
    if (val === null || val === undefined || val === '') return 0;
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    let strLimpa = String(val).replace('R$', '').trim().replace(',', '.');
    let num = parseFloat(strLimpa);
    return isNaN(num) ? 0 : num;
}

function exec_identificarOperacaoFilial6(v) {
    if (v && v.operacao && String(v.operacao).trim() !== '') {
        return String(v.operacao).trim().toUpperCase();
    }
    const forn = String((v && (v.fornecedor || v.transportadora)) || '').trim().toUpperCase();
    if (forn === 'SERRANALOG TRANSPORTES LTDA.' || forn.endsWith('LTDA.')) return 'MG';
    return 'BA';
}

function exec_checkIsNossaGrua(v, cacheProprias) {
    const campos = [v.grua, v.frente, v.regional];
    for (let i = 0; i < campos.length; i++) {
        const raw = campos[i];
        if (!raw) continue;
        const g = String(raw).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!g || g === 'NULL' || g === 'NAOINFORMADO') continue;
        if (cacheProprias.has(g) || g.startsWith('GSR')) return true;
        for (let cachedCode of cacheProprias) {
            if (cachedCode.length >= 2 && g.includes(cachedCode)) return true;
        }
    }
    return false;
}

function exec_formatarDataChave(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function exec_getFastDateInfo(dataStr) {
    if (!dataStr) return null;
    if (exec_dateCache.has(dataStr)) return exec_dateCache.get(dataStr);

    let dt = null;
    const str = String(dataStr).trim();
    if (str.includes('/')) {
        const p = str.split(' ')[0].split('/');
        if (p.length === 3) {
            let y = parseInt(p[2], 10);
            if (y < 100) y += 2000;
            dt = new Date(y, parseInt(p[1], 10) - 1, parseInt(p[0], 10));
        }
    } else if (str.includes('-')) {
        const p = str.split('T')[0].split(' ')[0].split('-');
        if (p.length >= 3) {
            let y = parseInt(p[0], 10) > 1000 ? parseInt(p[0], 10) : parseInt(p[2], 10);
            let m = parseInt(p[1], 10);
            let d = parseInt(p[0], 10) > 1000 ? parseInt(p[2].substring(0, 2), 10) : parseInt(p[0], 10);
            if (y < 100) y += 2000;
            dt = new Date(y, m - 1, d);
        }
    } else {
        dt = new Date(str);
    }

    if (!dt || isNaN(dt.getTime())) {
        exec_dateCache.set(dataStr, null);
        return null;
    }

    const info = {
        ts: dt.getTime(),
        key: exec_formatarDataChave(dt),
        mesKey: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`
    };
    exec_dateCache.set(dataStr, info);
    return info;
}

function exec_getDatasCorte(ano, mesNum, tipo, corte1, corte2, filialId = null) {
    // Filial 6 (Eunápolis): fechamento mensal único (Ex: 25 do mês anterior a 24 do mês atual)
    if (String(filialId) === '6') {
        const dIni = corte1 || 25;
        const dFim = corte2 || 24;
        const inicio = (dIni > dFim)
            ? new Date(ano, mesNum - 2, dIni, 0, 0, 0)
            : new Date(ano, mesNum - 1, dIni, 0, 0, 0);
        const fim = new Date(ano, mesNum - 1, dFim, 23, 59, 59, 999);
        return { inicio, fim };
    }

    let inicio, fim;
    if (tipo === 'Q1') {
        inicio = new Date(ano, mesNum - 2, corte2 + 1, 0, 0, 0);
        fim = new Date(ano, mesNum - 1, corte1, 23, 59, 59, 999);
    } else if (tipo === 'Q2') {
        inicio = new Date(ano, mesNum - 1, corte1 + 1, 0, 0, 0);
        fim = new Date(ano, mesNum - 1, corte2, 23, 59, 59, 999);
    } else { // Mês Completo
        inicio = new Date(ano, mesNum - 2, corte2 + 1, 0, 0, 0);
        fim = new Date(ano, mesNum - 1, corte2, 23, 59, 59, 999);
    }
    return { inicio, fim };
}

function exec_getCicloAbertoTransporte(dataRef, corte1, corte2, filialId = null) {
    let ano = dataRef.getFullYear();
    let mes = dataRef.getMonth();
    let dia = dataRef.getDate();

    if (String(filialId) === '6') {
        const dIni = corte1 || 25;
        const dFim = corte2 || 24;
        if (dia >= dIni) {
            return {
                inicio: new Date(ano, mes, dIni, 0, 0, 0),
                fim: new Date(ano, mes + 1, dFim, 23, 59, 59, 999)
            };
        }
        return {
            inicio: new Date(ano, mes - 1, dIni, 0, 0, 0),
            fim: new Date(ano, mes, dFim, 23, 59, 59, 999)
        };
    }

    let inicio, fim;
    if (dia <= corte1) {
        inicio = new Date(ano, mes - 1, corte2 + 1, 0, 0, 0);
        fim = new Date(ano, mes, corte1, 23, 59, 59, 999);
    } else if (dia <= corte2) {
        inicio = new Date(ano, mes, corte1 + 1, 0, 0, 0);
        fim = new Date(ano, mes, corte2, 23, 59, 59, 999);
    } else {
        inicio = new Date(ano, mes, corte2 + 1, 0, 0, 0);
        fim = new Date(ano, mes + 1, corte1, 23, 59, 59, 999);
    }
    return { inicio, fim };
}

function exec_getCicloAbertoCarregamento(dataRef) {
    let ano = dataRef.getFullYear();
    let mes = dataRef.getMonth();
    let inicio = new Date(ano, mes, 1, 0, 0, 0);
    let fim = new Date(ano, mes + 1, 0, 23, 59, 59, 999);
    return { inicio, fim };
}

function exec_tabelaVigenteNaData(t, dataKey) {
    if (!dataKey) return true;
    const ini = t.data_inicio
        ? String(t.data_inicio).slice(0, 10)
        : (t.data_importacao ? String(t.data_importacao).slice(0, 10) : '1900-01-01');
    const fim = t.data_fim ? String(t.data_fim).slice(0, 10) : '9999-12-31';
    return dataKey >= ini && dataKey <= fim;
}

function exec_ordenarTarifadoresMaisRecente(lista) {
    return [...lista].sort((a, b) => {
        const iniA = a.data_inicio ? String(a.data_inicio).slice(0, 10) : (a.data_importacao ? String(a.data_importacao).slice(0, 10) : '');
        const iniB = b.data_inicio ? String(b.data_inicio).slice(0, 10) : (b.data_importacao ? String(b.data_importacao).slice(0, 10) : '');
        if (iniB !== iniA) return iniB.localeCompare(iniA);
        return (b.ativo ? 1 : 0) - (a.ativo ? 1 : 0);
    });
}

function exec_selecionarNaLista(listaBase, filialId, tipoConjunto = '', operacao = '') {
    if (!listaBase || listaBase.length === 0) return null;

    const ordenada = exec_ordenarTarifadoresMaisRecente(listaBase);
    const fStr = String(filialId);
    const tipoStr = String(tipoConjunto || '').toUpperCase();
    let termoVeiculo = '';
    if (tipoStr.includes('BI') || tipoStr.includes('BTSD')) termoVeiculo = 'BITREM';
    else if (tipoStr.includes('TRI') || tipoStr.includes('TTSD')) termoVeiculo = 'TRITREM';

    // REGRA EXCLUSIVA FILIAL 6 (EUNÁPOLIS): BA TRITREM, MG BITREM, MG TRITREM
    if (fStr === '6') {
        const opAlvo = String(operacao || '').trim().toUpperCase() === 'MG' ? 'MG' : 'BA';
        const veicAlvo = opAlvo === 'BA' ? 'TRITREM' : (termoVeiculo || 'TRITREM');

        const matchOp = (t) => {
            const tOp = t.operacao ? String(t.operacao).trim().toUpperCase() : '';
            if (tOp) return tOp === opAlvo;
            const nUp = String(t.nome || '').toUpperCase();
            if (opAlvo === 'MG') return nUp.includes('[OP MG]') || nUp.includes(' MG');
            return nUp.includes('[OP BA]') || nUp.includes(' BA') || !nUp.includes('MG');
        };

        const matchVeic = (t) => {
            const nUp = String(t.nome || '').toUpperCase();
            if (veicAlvo === 'BITREM') return nUp.includes('BITREM') || nUp.includes('BI-TREM');
            return nUp.includes('TRITREM') || nUp.includes('TRI-TREM');
        };

        let alvo = ordenada.find(t => String(t.filial_id) === '6' && matchOp(t) && matchVeic(t));
        if (!alvo) alvo = ordenada.find(t => String(t.filial_id) === '6' && matchOp(t));
        if (alvo) return alvo;
    }

    if (termoVeiculo) {
        let alvo = ordenada.find(t =>
            String(t.filial_id) === fStr && String(t.nome || '').toUpperCase().includes(termoVeiculo)
        );
        if (alvo) return alvo;
    }

    let t = ordenada.find(x => String(x.filial_id) === fStr);
    if (t) return t;
    t = ordenada.find(x => !x.filial_id);
    if (t) return t;
    return ordenada[0];
}

function exec_selecionarTarifador(tarifadoresTodos, filialId, tipoConjunto = '', operacao = '', dataViagemKey = '') {
    if (!tarifadoresTodos || tarifadoresTodos.length === 0) return null;

    // 1. Prioridade máxima: tabela vigente exatamente na data da viagem (ativa ou histórico)
    if (dataViagemKey) {
        const vigentesNaData = tarifadoresTodos.filter(t => exec_tabelaVigenteNaData(t, dataViagemKey));
        if (vigentesNaData.length > 0) {
            const encontrada = exec_selecionarNaLista(vigentesNaData, filialId, tipoConjunto, operacao);
            if (encontrada) return encontrada;
        }
    }

    // 2. Fallback: tabela ativa atual (para viagens anteriores à primeira data_inicio cadastrada)
    const ativas = tarifadoresTodos.filter(t => t.ativo === true);
    if (ativas.length > 0) {
        const ativa = exec_selecionarNaLista(ativas, filialId, tipoConjunto, operacao);
        if (ativa) return ativa;
    }

    // 3. Último fallback: qualquer tabela disponível
    return exec_selecionarNaLista(tarifadoresTodos, filialId, tipoConjunto, operacao);
}

function exec_calcularTarifaExata(tarifador, asfalto, terra, distTotalDb = 0, filialId = null) {
    if (!tarifador || !tarifador.dados || !Array.isArray(tarifador.dados) || tarifador.dados.length === 0) return 0;
    let asf = parseFloat(String(asfalto).replace(',', '.')) || 0;
    let ter = parseFloat(String(terra).replace(',', '.')) || 0;
    let distDb = parseFloat(String(distTotalDb).replace(',', '.')) || 0;
    const dadosMatriz = tarifador.dados;

    if (dadosMatriz[0].is_raio || dadosMatriz[0].raio_inicial !== undefined) {
        let distanciaTotal = (asf + ter) > 0 ? (asf + ter) : distDb;
        let distArredondada = Math.round(distanciaTotal * 100) / 100;
        let faixa = dadosMatriz.find(t => distArredondada >= parseFloat(t.raio_inicial) && distArredondada <= parseFloat(t.raio_final));
        if (!faixa) {
            let ordenados = [...dadosMatriz].sort((a, b) => parseFloat(a.raio_final) - parseFloat(b.raio_final));
            faixa = ordenados.find(t => parseFloat(t.raio_final) >= distArredondada);
            if (!faixa) faixa = ordenados[ordenados.length - 1];
        }
        return faixa ? (parseFloat(faixa.tarifa) || 0) : 0;
    }

    const asfaltoLimites = [...new Set(dadosMatriz.map(d => parseFloat(d.asfalto)))].sort((a, b) => a - b);
    const terraLimites = [...new Set(dadosMatriz.map(d => parseFloat(d.terra)))].sort((a, b) => a - b);
    const nomeUp = String(tarifador.nome || '').toUpperCase();
    const isLencois = String(filialId) === '5' || nomeUp.includes('LENÇÓIS') || nomeUp.includes('LENCOIS');

    let asfaltoFaixa = isLencois
        ? [...asfaltoLimites].reverse().find(l => asf >= l)
        : asfaltoLimites.find(l => asf <= l);
    let terraFaixa = terraLimites.find(l => ter <= l);

    if (asfaltoFaixa === undefined) asfaltoFaixa = isLencois ? asfaltoLimites[0] : asfaltoLimites[asfaltoLimites.length - 1];
    if (terraFaixa === undefined) terraFaixa = terraLimites[terraLimites.length - 1];

    const faixa = dadosMatriz.find(t => parseFloat(t.asfalto) === asfaltoFaixa && parseFloat(t.terra) === terraFaixa);
    return faixa ? (parseFloat(faixa.tarifa) || 0) : 0;
}

function exec_getTarifaRapida(tarifador, asfalto, terra, distTotalDb = 0, filialId = null) {
    if (!tarifador || !tarifador.dados) return 0;
    const key = `${tarifador.id}_${asfalto}_${terra}_${distTotalDb}`;
    if (exec_tarifaCache.has(key)) return exec_tarifaCache.get(key);
    const tarifa = exec_calcularTarifaExata(tarifador, asfalto, terra, distTotalDb, filialId);
    exec_tarifaCache.set(key, tarifa);
    return tarifa;
}

function exec_obterInstanciaECharts(domElement, instanciaAtual) {
    if (!domElement) return null;
    if (instanciaAtual && instanciaAtual.getDom() === domElement && !instanciaAtual.isDisposed()) {
        return instanciaAtual;
    }
    if (instanciaAtual && !instanciaAtual.isDisposed()) {
        instanciaAtual.dispose();
    }
    return echarts.init(domElement);
}

// Pré-calcula todas as viagens uma única vez considerando a tarifa vigente na data exata de cada viagem
async function exec_preProcessarViagens(viagensBrutas, gruasData, tarifadoresTodos, overlaySubtext) {
    const gruasPropriasCache = new Set();
    if (gruasData) {
        gruasData.forEach(g => {
            const tipo = String(g.tipo_frente || '').toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
            if (tipo.includes('PROPRIA') && g.codigos) {
                g.codigos.split(',').forEach(c => {
                    const cod = c.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
                    if (cod && cod !== 'OUTRAS' && cod !== 'OUTROS' && cod !== '0') {
                        gruasPropriasCache.add(cod);
                    }
                });
            }
        });
    }

    exec_tarifaCache.clear();
    const resultado = [];
    const total = viagensBrutas.length;

    for (let i = 0; i < total; i++) {
        if (i > 0 && i % 4000 === 0) {
            if (overlaySubtext) {
                overlaySubtext.innerText = `Indexando receitas... (${Math.round((i / total) * 100)}%)`;
            }
            await new Promise(resolve => setTimeout(resolve, 0));
        }

        const v = viagensBrutas[i];
        const fId = v.filial_id;
        if (fId === 4 || fId === null || fId === undefined) continue;

        const dataViagemStr = (v.dtFimDescarFabrica && String(v.dtFimDescarFabrica).trim() !== '' && String(v.dtFimDescarFabrica).trim() !== '-')
            ? v.dtFimDescarFabrica
            : (v.dataDaBaseExcel || (v.created_at ? v.created_at.split('T')[0] : null));
        const dInfo = exec_getFastDateInfo(dataViagemStr);
        if (!dInfo) continue;

        const tr = String(v.transportadora || v.fornecedor || '').trim().toUpperCase();
        const isSerrana = tr.includes('SERRANALOG') || tr.includes('SERRANA LOG') || tr.includes('SERRANA');
        const isNossaGrua = exec_checkIsNossaGrua(v, gruasPropriasCache);
        if (!isSerrana && !isNossaGrua) continue;

        const vol = exec_toNumber(v.volumeReal) > 0 ? exec_toNumber(v.volumeReal) : exec_toNumber(v.pesoLiquido);
        const asfalto = exec_toNumber(v.distanciaAsfalto);
        const terra = exec_toNumber(v.distanciaTerra);
        const distTotalDb = exec_toNumber(v.distancia_total);
        const tipoConj = String(v.tipo_conjunto || '').trim().toUpperCase();
        const isF6 = String(fId) === '6';
        const opF6 = isF6 ? exec_identificarOperacaoFilial6(v) : '';
        const isBitrem = tipoConj.includes('BI') || tipoConj.includes('BTSD');

        const tarifador = exec_selecionarTarifador(tarifadoresTodos, fId, tipoConj, opF6, dInfo.key);
        const precoCarregamento = tarifador ? (parseFloat(tarifador.preco_carregamento) || 0) : 0;

        let recTransp = 0;
        if (isSerrana) {
            const tarifa = exec_getTarifaRapida(tarifador, asfalto, terra, distTotalDb, fId);
            recTransp = vol * tarifa;
            if (recTransp === 0 && v.valor_cte) {
                recTransp = exec_toNumber(v.valor_cte);
            }
        }

        const recCarreg = isNossaGrua ? (vol * precoCarregamento) : 0;

        resultado.push({
            fId: fId,
            ts: dInfo.ts,
            key: dInfo.key,
            mesKey: dInfo.mesKey,
            isSerrana: isSerrana,
            isNossaGrua: isNossaGrua,
            vol: vol,
            recTransp: recTransp,
            recCarreg: recCarreg,
            opF6: opF6,
            isBitrem: isBitrem
        });
    }

    return resultado;
}

function exec_popularDropdownPeriodosExecutivo() {
    const select = document.getElementById('execFiltroPeriodo');
    if (!select) return;
    
    let opsHtml = '';
    const hoje = new Date();
    const nomeMeses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    
    for (let i = -1; i < 6; i++) {
        let dataRef = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
        let ano = dataRef.getFullYear();
        let mes = dataRef.getMonth(); 
        let mesNome = nomeMeses[mes];
        
        opsHtml += `<option value="${ano}-${mes+1}-M" style="background-color: #0f172a; color: #38bdf8; font-weight: bold;">⭐ ${mesNome.toUpperCase()}/${String(ano).slice(2)} (MÊS COMPLETO)</option>`;
        opsHtml += `<option value="${ano}-${mes+1}-Q2" style="background-color: #1e293b; color: #f8fafc;">&nbsp;&nbsp;&nbsp;↳ 2ª Quinzena (Q2)</option>`;
        opsHtml += `<option value="${ano}-${mes+1}-Q1" style="background-color: #1e293b; color: #f8fafc;">&nbsp;&nbsp;&nbsp;↳ 1ª Quinzena (Q1)</option>`;
    }
    
    select.innerHTML = opsHtml;
    
    let diaHoje = hoje.getDate();
    let mesHoje = hoje.getMonth() + 1;
    let anoHoje = hoje.getFullYear();
    
    if (diaHoje <= 5) {
        select.value = `${anoHoje}-${mesHoje}-Q1`;
    } else if (diaHoje <= 20) {
        select.value = `${anoHoje}-${mesHoje}-Q2`;
    } else {
        let proxMes = new Date(anoHoje, mesHoje, 1);
        select.value = `${proxMes.getFullYear()}-${proxMes.getMonth()+1}-Q1`;
    }
}

window.limparDiaExecutivo = function() {
    if (execDiaDebounceTimer) clearTimeout(execDiaDebounceTimer);
    const inputDia = document.getElementById('execFiltroDia');
    if (inputDia) inputDia.value = '';
    const btnLimpar = document.getElementById('btnLimparDiaExec');
    if (btnLimpar) btnLimpar.classList.add('hidden');
    window.atualizarDadosExecutivos(false);
};

window.copiarResumoExecutivoWhatsApp = async function() {
    if (!execUltimoResumoWpp) {
        alert('Aguarde o carregamento dos dados antes de copiar o resumo.');
        return;
    }
    try {
        await navigator.clipboard.writeText(execUltimoResumoWpp);
        const btn = document.getElementById('btnCopiarWppExec');
        if (btn) {
            const orig = btn.innerHTML;
            btn.innerHTML = '<i class="fas fa-check"></i> Copiado!';
            setTimeout(() => { btn.innerHTML = orig; }, 2000);
        }
    } catch (e) {
        prompt('Copie o resumo abaixo:', execUltimoResumoWpp);
    }
};

window.initVisaoExecutiva = async function() {
    exec_popularDropdownPeriodosExecutivo();
    
    const selectPeriodo = document.getElementById('execFiltroPeriodo');
    const selectFilial = document.getElementById('execFiltroFilial');
    const inputDia = document.getElementById('execFiltroDia');
    const btnLimparDia = document.getElementById('btnLimparDiaExec');

    if (selectPeriodo) {
        selectPeriodo.onchange = () => {
            if (execDiaDebounceTimer) clearTimeout(execDiaDebounceTimer);
            if (inputDia) inputDia.value = '';
            if (btnLimparDia) btnLimparDia.classList.add('hidden');
            window.atualizarDadosExecutivos(false);
        };
    }
    if (selectFilial) {
        selectFilial.onchange = () => window.atualizarDadosExecutivos(false);
    }
    if (inputDia) {
        inputDia.onchange = () => {
            const val = String(inputDia.value || '').trim();
            if (btnLimparDia) btnLimparDia.classList.toggle('hidden', !val);

            if (execDiaDebounceTimer) clearTimeout(execDiaDebounceTimer);
            if (val === '') {
                window.atualizarDadosExecutivos(false);
                return;
            }
            if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return;
            const anoDigitado = parseInt(val.substring(0, 4), 10);
            if (anoDigitado < 2020 || anoDigitado > 2100) return;

            execDiaDebounceTimer = setTimeout(() => {
                window.atualizarDadosExecutivos(false);
            }, 350);
        };
    }

    if (!execResizeBound) {
        execResizeBound = true;
        window.addEventListener('resize', () => {
            if (execChart7Dias && !execChart7Dias.isDisposed()) execChart7Dias.resize();
            if (execChartComparativo && !execChartComparativo.isDisposed()) execChartComparativo.resize();
            if (execChartEvolucao && !execChartEvolucao.isDisposed()) execChartEvolucao.resize();
        });
    }
    
    await exec_carregarFiliaisExecutiva();
    window.atualizarDadosExecutivos(false);
};

async function exec_carregarFiliaisExecutiva() {
    const currentUser = window.currentUser || {};
    const isGlobalAdmin = (currentUser.role === 'SuperAdmin' || currentUser.filial_id == 4 || currentUser.filial_id === null);
    
    let q = window.supabaseClient.from('filiais').select('id, nome').neq('id', 4).order('nome');
    if (!isGlobalAdmin && currentUser.filial_id) q = q.eq('id', currentUser.filial_id);
    
    const { data } = await q;
    const select = document.getElementById('execFiltroFilial');
    if (select && data) {
        select.innerHTML = isGlobalAdmin ? '<option value="T" style="background-color: #1e293b; color: #f8fafc;">Todas as Filiais</option>' : '';
        data.forEach(f => {
            select.innerHTML += `<option value="${f.id}" style="background-color: #1e293b; color: #f8fafc;">${f.nome}</option>`;
        });
    }
}

function exec_aplicarBadgeMeta(id, percent) {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerText = percent.toFixed(1) + '%';
    el.className = 'px-2 py-1 text-[11px] font-bold rounded shadow-sm border ';
    if (percent >= 100) el.classList.add('bg-emerald-500/20', 'text-emerald-400', 'border-emerald-500/50');
    else if (percent >= 80) el.classList.add('bg-yellow-500/20', 'text-yellow-400', 'border-yellow-500/50');
    else el.classList.add('bg-red-500/20', 'text-red-400', 'border-red-500/50');
}

window.atualizarDadosExecutivos = async function(forcarRecarga = false) {
    const mySeq = ++execRequestSeq;

    const selectPeriodo = document.getElementById('execFiltroPeriodo');
    const periodoValue = selectPeriodo ? selectPeriodo.value : '';
    const inputDia = document.getElementById('execFiltroDia');
    const diaEspecificoStr = (inputDia && /^\d{4}-\d{2}-\d{2}$/.test(inputDia.value)) ? inputDia.value : '';
    const isModoDia = !!diaEspecificoStr;

    if (!periodoValue && !isModoDia) return;

    const overlay = document.getElementById('loadingOverlay');
    const overlaySubtext = document.getElementById('execOverlaySubtext');
    const btnRefresh = document.getElementById('btnAtualizarExec');
    const containerCards = document.getElementById('containerCardsFiliais');
    const badgeCache = document.getElementById('execBadgeCache');
    const badgeModoDia = document.getElementById('execBadgeModoDia');

    let anoAtual, mesAtual, tipoPeriodo;
    let diaEspecificoFormatado = '';
    if (isModoDia) {
        const [y, m, d] = diaEspecificoStr.split('-').map(Number);
        anoAtual = y;
        mesAtual = m;
        tipoPeriodo = 'DIA';
        diaEspecificoFormatado = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
    } else {
        const [anoStr, mesStr, tp] = periodoValue.split('-');
        anoAtual = parseInt(anoStr, 10);
        mesAtual = parseInt(mesStr, 10);
        tipoPeriodo = tp;
    }

    if (badgeModoDia) {
        badgeModoDia.classList.toggle('hidden', !isModoDia);
        if (isModoDia) badgeModoDia.innerHTML = `<i class="fas fa-calendar-day mr-1"></i> Dia ${diaEspecificoFormatado}`;
    }

    const selectFilial = document.getElementById('execFiltroFilial');
    const filialSelecionada = selectFilial ? selectFilial.value : 'T';

    const currentUser = window.currentUser || {};
    const isGlobalAdmin = (currentUser.role === 'SuperAdmin' || currentUser.filial_id == 4 || currentUser.filial_id === null);
    const userFilialId = currentUser.filial_id;
    const escopoKey = isGlobalAdmin ? 'GLOBAL' : String(userFilialId || 'NONE');

    // Verifica se a data solicitada está dentro da janela já baixada no cache
    const dataAlvoRef = isModoDia ? diaEspecificoStr : `${anoAtual}-${String(mesAtual).padStart(2, '0')}-01`;
    const dentroDaJanelaCache = !!(exec_cacheDados.minDateISO && dataAlvoRef >= exec_cacheDados.minDateISO);

    const cacheValido = !forcarRecarga &&
        exec_cacheDados.key === escopoKey &&
        exec_cacheDados.viagensProcessadas.length > 0 &&
        dentroDaJanelaCache &&
        (Date.now() - exec_cacheDados.timestamp) < 600000; // 10 minutos em RAM

    if (!cacheValido) {
        if (overlay) overlay.classList.remove('hidden');
        if (overlaySubtext) overlaySubtext.innerText = "Carregando base executiva em paralelo...";
        if (btnRefresh) {
            btnRefresh.disabled = true;
            btnRefresh.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sincronizando...';
        }
    }
    if (badgeCache) badgeCache.classList.toggle('hidden', !cacheValido);

    try {
        if (document.getElementById('tituloVisao')) {
            document.getElementById('tituloVisao').innerText = (isGlobalAdmin && filialSelecionada === 'T') ? 'Visão Executiva Global' : 'Visão Executiva Local';
        }
        if (document.getElementById('iconVisao')) {
            document.getElementById('iconVisao').className = (isGlobalAdmin && filialSelecionada === 'T') ? 'fas fa-globe-americas text-3xl' : 'fas fa-map-marked-alt text-3xl';
        }
        if (document.getElementById('labelTranspPeriodo')) {
            document.getElementById('labelTranspPeriodo').innerText = isModoDia ? `Transporte (${diaEspecificoFormatado})` : 'Transporte (Período)';
        }
        if (document.getElementById('labelCarregPeriodo')) {
            document.getElementById('labelCarregPeriodo').innerText = isModoDia ? `Carregamento (${diaEspecificoFormatado})` : 'Carregamento (Mês)';
        }
        if (document.getElementById('tituloGraficoEvolucao')) {
            document.getElementById('tituloGraficoEvolucao').innerHTML = (isGlobalAdmin && filialSelecionada === 'T')
                ? '<i class="fas fa-chart-area text-purple-400"></i> Evolução Faturamento Global (Últimos 6 Meses)'
                : '<i class="fas fa-chart-area text-purple-400"></i> Evolução Faturamento da Filial (Últimos 6 Meses)';
        }

        let filiaisAll, frotaAll, osAll, metasAll, dmAll, viagensProcAll;

        if (cacheValido) {
            filiaisAll = exec_cacheDados.filiaisDB;
            frotaAll = exec_cacheDados.frotaDB;
            osAll = exec_cacheDados.osDB;
            metasAll = exec_cacheDados.metasDB;
            dmAll = exec_cacheDados.dmDB;
            viagensProcAll = exec_cacheDados.viagensProcessadas;
        } else {
            let qFiliais = window.supabaseClient.from('filiais').select('id, nome, cidade').neq('id', 4).order('nome', { ascending: true });
            let qFrota = window.supabaseClient.from('frotas_manutencao').select('cavalo, filial_id').eq('status', 'Ativo');
            let qOS = window.supabaseClient.from('ordens_servico').select('placa, filial_id, status, tipo').in('status', ['Aguardando Oficina', 'Em Manutenção', 'Sinistrado']);
            let qMetas = window.supabaseClient.from('metas_gerenciais').select('*');
            let qTarifadores = window.supabaseClient
                .from('tarifadores')
                .select('*')
                .order('ativo', { ascending: false })
                .order('data_inicio', { ascending: false })
                .order('data_importacao', { ascending: false });

            let dataInicioHist = new Date(anoAtual, mesAtual - 7, 1);
            let strMinDate = `${dataInicioHist.getFullYear()}-${String(dataInicioHist.getMonth() + 1).padStart(2, '0')}-01`;
            let strInicioHist = `${strMinDate}T00:00:00`;
            let dataFimHist = new Date();
            dataFimHist.setDate(dataFimHist.getDate() + 5);
            let strMaxDate = `${dataFimHist.getFullYear()}-${String(dataFimHist.getMonth() + 1).padStart(2, '0')}-${String(dataFimHist.getDate()).padStart(2, '0')}`;
            let strFimHist = `${strMaxDate}T23:59:59`;

            let qDM = window.supabaseClient
                .from('dm_operacional')
                .select('carros_rodaram, total_frota, filial_id, data_registro')
                .gte('data_registro', strMinDate)
                .lte('data_registro', strMaxDate);

            let qCountVia = window.supabaseClient
                .from('historico_viagens')
                .select('id', { count: 'exact', head: true })
                .gte('created_at', strInicioHist)
                .lte('created_at', strFimHist)
                .neq('filial_id', 4);

            if (!isGlobalAdmin && userFilialId) {
                qFiliais = qFiliais.eq('id', userFilialId);
                qFrota = qFrota.eq('filial_id', userFilialId);
                qOS = qOS.eq('filial_id', userFilialId);
                qMetas = qMetas.eq('filial_id', userFilialId);
                qDM = qDM.eq('filial_id', userFilialId);
                qCountVia = qCountVia.eq('filial_id', userFilialId);
            }

            const [
                resFiliais,
                resGruas,
                resTarifadores,
                resFrota,
                resOS,
                resMetas,
                resDM,
                resCountVia
            ] = await Promise.all([
                qFiliais,
                window.supabaseClient.from('config_gruas').select('codigos, tipo_frente'),
                qTarifadores,
                qFrota,
                qOS,
                qMetas,
                qDM,
                qCountVia
            ]);

            if (mySeq !== execRequestSeq) return; // Abortado por chamada mais recente

            filiaisAll = resFiliais.data || [];
            const gruasData = resGruas.data || [];
            const tarifadoresTodos = resTarifadores.data || [];
            frotaAll = resFrota.data || [];
            osAll = resOS.data || [];
            metasAll = resMetas.data || [];
            dmAll = resDM.data || [];

            const totalCount = resCountVia.count || 0;
            const step = 1000;
            const colsViagens = 'id, filial_id, transportadora, fornecedor, operacao, tipo_conjunto, volumeReal, pesoLiquido, distanciaAsfalto, distanciaTerra, distancia_total, grua, dtFimDescarFabrica, dataDaBaseExcel, created_at, valor_cte';

            let todasViagensBrutas = [];
            if (totalCount > 0) {
                const concurrency = 6;
                const offsets = [];
                for (let from = 0; from < totalCount; from += step) {
                    offsets.push(from);
                }

                for (let i = 0; i < offsets.length; i += concurrency) {
                    if (mySeq !== execRequestSeq) return;
                    const batchOffsets = offsets.slice(i, i + concurrency);
                    if (overlaySubtext) {
                        overlaySubtext.innerText = `Baixando viagens... (${todasViagensBrutas.length.toLocaleString('pt-BR')} / ${totalCount.toLocaleString('pt-BR')})`;
                    }

                    const promises = batchOffsets.map(from => {
                        let q = window.supabaseClient
                            .from('historico_viagens')
                            .select(colsViagens)
                            .gte('created_at', strInicioHist)
                            .lte('created_at', strFimHist)
                            .neq('filial_id', 4)
                            .order('id', { ascending: true })
                            .range(from, from + step - 1);
                        if (!isGlobalAdmin && userFilialId) q = q.eq('filial_id', userFilialId);
                        return q;
                    });

                    const responses = await Promise.all(promises);
                    for (const r of responses) {
                        if (r.error) throw r.error;
                        if (r.data && r.data.length > 0) {
                            todasViagensBrutas = todasViagensBrutas.concat(r.data);
                        }
                    }
                }
            }

            if (mySeq !== execRequestSeq) return;
            viagensProcAll = await exec_preProcessarViagens(todasViagensBrutas, gruasData, tarifadoresTodos, overlaySubtext);
            if (mySeq !== execRequestSeq) return;

            exec_cacheDados = {
                key: escopoKey,
                timestamp: Date.now(),
                minDateISO: strMinDate,
                maxDateISO: strMaxDate,
                filiaisDB: filiaisAll,
                gruasData: gruasData,
                tarifadoresTodos: tarifadoresTodos,
                frotaDB: frotaAll,
                osDB: osAll,
                metasDB: metasAll,
                dmDB: dmAll,
                viagensProcessadas: viagensProcAll
            };
        }

        const filiaisDB = (filialSelecionada && filialSelecionada !== 'T')
            ? filiaisAll.filter(f => String(f.id) === String(filialSelecionada))
            : filiaisAll;

        if (!filiaisDB || filiaisDB.length === 0) throw new Error("Nenhuma filial encontrada para os filtros aplicados.");

        const frotaDB = (filialSelecionada && filialSelecionada !== 'T')
            ? frotaAll.filter(f => String(f.filial_id) === String(filialSelecionada))
            : frotaAll;

        const osDB = (filialSelecionada && filialSelecionada !== 'T')
            ? osAll.filter(o => String(o.filial_id) === String(filialSelecionada))
            : osAll;

        let metaGlobalTranspDiaria = 0;
        let metaGlobalCarregDiaria = 0;
        let metasPorFilial = {};

        filiaisDB.forEach(f => {
            const isF6 = String(f.id) === '6';
            let mTransp = 0;
            let mCarreg = 0;
            let dCorte1 = isF6 ? 25 : 5;
            let dCorte2 = isF6 ? 24 : 20;

            if (metasAll) {
                let found = metasAll.find(x => String(x.filial_id) === String(f.id));
                if (found) {
                    mTransp = parseFloat(found.meta_diaria_transporte || 0);
                    mCarreg = parseFloat(found.meta_diaria_carregamento || 0);
                    if (found.dia_fechamento_1) dCorte1 = parseInt(found.dia_fechamento_1, 10);
                    if (found.dia_fechamento_2) dCorte2 = parseInt(found.dia_fechamento_2, 10);
                }
            }

            metaGlobalTranspDiaria += mTransp;
            metaGlobalCarregDiaria += mCarreg;
            metasPorFilial[f.id] = {
                transp: mTransp,
                carreg: mCarreg,
                total: mTransp + mCarreg,
                dia_corte1: dCorte1,
                dia_corte2: dCorte2
            };
        });

        const nomeMeses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
        let arrayMeses = [];
        let mapMeses = {};
        for (let i = 5; i >= 0; i--) {
            let d = new Date(anoAtual, mesAtual - 1 - i, 1);
            let key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            let label = `${nomeMeses[d.getMonth()]}/${String(d.getFullYear()).slice(-2)}`;
            let obj = { key: key, label: label, totalFat: 0 };
            arrayMeses.push(obj);
            mapMeses[key] = obj;
        }

        // Calcula DM Operacional direto do cache em RAM (sem bater no banco!)
        let dmGlobalMediaMes = 0;
        let dmsFiliaisAtivas = [];
        const ultimoDia = new Date(anoAtual, mesAtual, 0).getDate();
        const dataInicioDM = isModoDia ? diaEspecificoStr : `${anoAtual}-${String(mesAtual).padStart(2, '0')}-01`;
        const dataFimDM = isModoDia ? diaEspecificoStr : `${anoAtual}-${String(mesAtual).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`;

        if (dmAll && dmAll.length > 0) {
            filiaisDB.forEach(f => {
                let tPerc = 0, vDays = 0;
                for (let k = 0; k < dmAll.length; k++) {
                    const reg = dmAll[k];
                    if (String(reg.filial_id) !== String(f.id)) continue;
                    const dtReg = String(reg.data_registro || '').substring(0, 10);
                    if (dtReg < dataInicioDM || dtReg > dataFimDM) continue;
                    const rodou = Number(reg.carros_rodaram) || 0;
                    const total = Number(reg.total_frota) || 0;
                    if (total > 0) { tPerc += (rodou / total) * 100; vDays++; }
                }
                if (vDays > 0) dmsFiliaisAtivas.push({ filial_id: f.id, dm: tPerc / vDays });
            });
        }

        let filiaisDataMap = {};
        let agrupamento7Dias = {};

        const resumoF6 = {
            BA: { recTransp: 0, recCarreg: 0, viagens: 0, vol: 0 },
            MG: { recTransp: 0, recCarreg: 0, viagens: 0, vol: 0, qtdTri: 0, qtdBi: 0 }
        };

        const hojeObj = new Date();
        const dias7 = [];
        for (let i = 7; i >= 1; i--) {
            const d = new Date(hojeObj.getFullYear(), hojeObj.getMonth(), hojeObj.getDate() - i);
            let k = exec_formatarDataChave(d);
            dias7.push(k);
            agrupamento7Dias[k] = { recTransp: 0, recCarreg: 0, filiais: {} };
            filiaisDB.forEach(f => { agrupamento7Dias[k].filiais[f.id] = { total: 0 }; });
        }

        const dataOntem = new Date();
        dataOntem.setDate(dataOntem.getDate() - 1);
        const keyD1 = exec_formatarDataChave(dataOntem);

        let kpiTranspPeriodo = 0, kpiCarregPeriodo = 0;
        let kpiTranspHoje = 0, kpiCarregHoje = 0;
        let kpiVolTransp = 0, kpiVolCarreg = 0;
        let kpiViagensTransp = 0, kpiViagensCarreg = 0;

        // Pré-calcula janelas de corte por filial
        const cortesPorFilial = {};
        const fluxoReceber = {};
        const hojeReal = new Date();

        let inicioMesCarregamento, fimMesCarregamento;
        if (isModoDia) {
            const [y, m, d] = diaEspecificoStr.split('-').map(Number);
            inicioMesCarregamento = new Date(y, m - 1, d, 0, 0, 0);
            fimMesCarregamento = new Date(y, m - 1, d, 23, 59, 59, 999);
        } else {
            inicioMesCarregamento = new Date(anoAtual, mesAtual - 1, 1, 0, 0, 0);
            fimMesCarregamento = new Date(anoAtual, mesAtual, 0, 23, 59, 59, 999);
        }
        const tsIniCarreg = inicioMesCarregamento.getTime();
        const tsFimCarreg = fimMesCarregamento.getTime();

        filiaisDB.forEach(f => {
            let cfgF = metasPorFilial[f.id] || { dia_corte1: 5, dia_corte2: 20, transp: 0, carreg: 0 };
            if (isModoDia) {
                cortesPorFilial[f.id] = { inicio: inicioMesCarregamento, fim: fimMesCarregamento, tsIni: tsIniCarreg, tsFim: tsFimCarreg };
            } else {
                const dc = exec_getDatasCorte(anoAtual, mesAtual, tipoPeriodo, cfgF.dia_corte1, cfgF.dia_corte2, f.id);
                cortesPorFilial[f.id] = { inicio: dc.inicio, fim: dc.fim, tsIni: dc.inicio.getTime(), tsFim: dc.fim.getTime() };
            }

            const ct = exec_getCicloAbertoTransporte(hojeReal, cfgF.dia_corte1, cfgF.dia_corte2, f.id);
            const cc = exec_getCicloAbertoCarregamento(hojeReal);
            fluxoReceber[f.id] = {
                corteTransp: ct,
                corteCarreg: cc,
                tsIniT: ct.inicio.getTime(),
                tsFimT: ct.fim.getTime(),
                tsIniC: cc.inicio.getTime(),
                tsFimC: cc.fim.getTime(),
                transpAcumulado: 0,
                carregAcumulado: 0
            };
        });

        // Loop ultra-rápido sobre dados já pré-processados (~3ms para 50.000 linhas)
        const filtroFilialNum = (filialSelecionada && filialSelecionada !== 'T') ? String(filialSelecionada) : null;

        for (let i = 0, len = viagensProcAll.length; i < len; i++) {
            const v = viagensProcAll[i];
            const fId = v.fId;
            if (filtroFilialNum !== null && String(fId) !== filtroFilialNum) continue;
            const corteF = cortesPorFilial[fId];
            if (!corteF) continue;

            const trTime = v.ts;
            const keyViagemNormal = v.key;
            const isMesFiltroTransp = isModoDia ? (keyViagemNormal === diaEspecificoStr) : (trTime >= corteF.tsIni && trTime <= corteF.tsFim);
            const isMesFiltroCarreg = isModoDia ? (keyViagemNormal === diaEspecificoStr) : (trTime >= tsIniCarreg && trTime <= tsFimCarreg);

            if (v.isSerrana) {
                const recTransp = v.recTransp;
                const vol = v.vol;
                if (mapMeses[v.mesKey]) mapMeses[v.mesKey].totalFat += recTransp;

                if (isMesFiltroTransp) {
                    let fm = filiaisDataMap[fId];
                    if (!fm) {
                        fm = { producao: 0, faturamento: 0, recTransp: 0, recCarreg: 0, volTransp: 0, volCarreg: 0, vTransp: 0, vCarreg: 0 };
                        filiaisDataMap[fId] = fm;
                    }
                    fm.producao += vol;
                    fm.faturamento += recTransp;
                    fm.recTransp += recTransp;
                    fm.volTransp += vol;
                    fm.vTransp += 1;
                    kpiTranspPeriodo += recTransp;
                    kpiVolTransp += vol;
                    kpiViagensTransp += 1;

                    if (fId === 6 || String(fId) === '6') {
                        const b = v.opF6 === 'MG' ? resumoF6.MG : resumoF6.BA;
                        b.recTransp += recTransp;
                        b.viagens += 1;
                        b.vol += vol;
                        if (v.opF6 === 'MG') {
                            if (v.isBitrem) b.qtdBi += 1;
                            else b.qtdTri += 1;
                        }
                    }
                }

                if (keyViagemNormal === keyD1) kpiTranspHoje += recTransp;
                const agg7 = agrupamento7Dias[keyViagemNormal];
                if (agg7) {
                    agg7.recTransp += recTransp;
                    if (agg7.filiais[fId]) agg7.filiais[fId].total += recTransp;
                }
            }

            if (v.isNossaGrua) {
                const recCarreg = v.recCarreg;
                const vol = v.vol;
                if (mapMeses[v.mesKey]) mapMeses[v.mesKey].totalFat += recCarreg;

                if (isMesFiltroCarreg) {
                    let fm = filiaisDataMap[fId];
                    if (!fm) {
                        fm = { producao: 0, faturamento: 0, recTransp: 0, recCarreg: 0, volTransp: 0, volCarreg: 0, vTransp: 0, vCarreg: 0 };
                        filiaisDataMap[fId] = fm;
                    }
                    fm.faturamento += recCarreg;
                    fm.recCarreg += recCarreg;
                    fm.volCarreg += vol;
                    fm.vCarreg += 1;
                    kpiCarregPeriodo += recCarreg;
                    kpiVolCarreg += vol;
                    kpiViagensCarreg += 1;

                    if (fId === 6 || String(fId) === '6') {
                        const b = v.opF6 === 'MG' ? resumoF6.MG : resumoF6.BA;
                        b.recCarreg += recCarreg;
                    }
                }

                if (keyViagemNormal === keyD1) kpiCarregHoje += recCarreg;
                const agg7 = agrupamento7Dias[keyViagemNormal];
                if (agg7) {
                    agg7.recCarreg += recCarreg;
                    if (agg7.filiais[fId]) agg7.filiais[fId].total += recCarreg;
                }
            }

            const fluxo = fluxoReceber[fId];
            if (fluxo) {
                if (v.isSerrana && trTime >= fluxo.tsIniT && trTime <= fluxo.tsFimT) fluxo.transpAcumulado += v.recTransp;
                if (v.isNossaGrua && trTime >= fluxo.tsIniC && trTime <= fluxo.tsFimC) fluxo.carregAcumulado += v.recCarreg;
            }
        }

        let filiaisData = [];
        let totalFatGlobal = 0;
        let totalProdGlobal = 0;
        let countDm = 0;
        let metaPeriodoTransporteTotal = 0;
        let metaPeriodoCarregamentoTotal = 0;
        let somaProjecaoGlobal = 0;
        const timeHoje = new Date().getTime();

        for (let filial of filiaisDB) {
            let metricas = filiaisDataMap[filial.id] || { producao: 0, faturamento: 0, recTransp: 0, recCarreg: 0, volTransp: 0, volCarreg: 0, vTransp: 0, vCarreg: 0 };
            let cfgF = metasPorFilial[filial.id] || { dia_corte1: 5, dia_corte2: 20, transp: 0, carreg: 0 };
            let datasC = cortesPorFilial[filial.id];

            let dNumTransp = isModoDia ? 1 : Math.max(1, Math.ceil((datasC.tsFim - datasC.tsIni) / 86400000));
            let dNumCarreg = isModoDia ? 1 : Math.max(1, Math.ceil((tsFimCarreg - tsIniCarreg) / 86400000));

            let diasDecTransp = isModoDia ? 1 : (datasC.tsIni > timeHoje ? 0 : Math.max(1, Math.ceil((Math.min(datasC.tsFim, timeHoje) - datasC.tsIni) / 86400000)));
            diasDecTransp = Math.min(diasDecTransp, dNumTransp);

            let diasDecCarreg = isModoDia ? 1 : (tsIniCarreg > timeHoje ? 0 : Math.max(1, Math.ceil((Math.min(tsFimCarreg, timeHoje) - tsIniCarreg) / 86400000)));
            diasDecCarreg = Math.min(diasDecCarreg, dNumCarreg);

            metaPeriodoTransporteTotal += (cfgF.transp * diasDecTransp);
            metaPeriodoCarregamentoTotal += (cfgF.carreg * diasDecCarreg);

            const projT = diasDecTransp > 0 ? (metricas.recTransp / diasDecTransp) * dNumTransp : 0;
            const projC = diasDecCarreg > 0 ? (metricas.recCarreg / diasDecCarreg) * dNumCarreg : 0;
            somaProjecaoGlobal += (projT + projC);

            let dmReal = 0;
            let findDm = dmsFiliaisAtivas.find(d => String(d.filial_id) === String(filial.id));
            if (findDm) {
                dmReal = findDm.dm;
            } else if (frotaDB && frotaDB.length > 0) {
                const frotaFilial = frotaDB.filter(f => String(f.filial_id) === String(filial.id));
                if (frotaFilial.length > 0) {
                    const listaCavalos = frotaFilial.map(f => f.cavalo.trim().toUpperCase());
                    const totalFrota = listaCavalos.length;
                    let cavalosParados = 0;
                    if (osDB && osDB.length > 0) {
                        const placasParadas = new Set();
                        osDB.forEach(os => {
                            const placaOS = os.placa ? os.placa.trim().toUpperCase() : '';
                            if (listaCavalos.includes(placaOS) && os.tipo !== 'Cavalo Disponível S/ Carreta') placasParadas.add(placaOS);
                        });
                        cavalosParados = placasParadas.size;
                    }
                    dmReal = ((totalFrota - cavalosParados) / totalFrota) * 100;
                }
            }

            if (metricas.faturamento > 0 || metricas.producao > 0) {
                dmGlobalMediaMes += dmReal;
                countDm++;
            }

            totalFatGlobal += metricas.faturamento;
            totalProdGlobal += metricas.producao;

            filiaisData.push({
                id: filial.id,
                nome: filial.nome,
                cidade: filial.cidade || filial.nome,
                datas_corte: datasC,
                faturamento: metricas.faturamento,
                producao: metricas.producao,
                recTransp: metricas.recTransp,
                recCarreg: metricas.recCarreg,
                volTransp: metricas.volTransp,
                volCarreg: metricas.volCarreg,
                vTransp: metricas.vTransp,
                vCarreg: metricas.vCarreg,
                dm: Number(dmReal.toFixed(1)),
                status: dmReal >= 85 ? 'Operacional' : 'Atenção'
            });
        }

        filiaisData.sort((a, b) => b.faturamento - a.faturamento);
        const activeBranches = filiaisData.filter(f => f.faturamento > 0 || f.producao > 0).length;
        let mediaDMGlobal = countDm > 0 ? Number((dmGlobalMediaMes / countDm).toFixed(1)) : 0;

        const formatMoney = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

        const caixaMediaGlobal = kpiViagensTransp > 0 ? (kpiVolTransp / kpiViagensTransp) : 0;
        const receitaPorM3 = kpiVolTransp > 0 ? (kpiTranspPeriodo / kpiVolTransp) : 0;
        const ticketMedioViagem = kpiViagensTransp > 0 ? (kpiTranspPeriodo / kpiViagensTransp) : 0;

        if (document.getElementById('kpiFatGlobal')) document.getElementById('kpiFatGlobal').innerText = formatMoney(totalFatGlobal);
        if (document.getElementById('kpiProdGlobal')) document.getElementById('kpiProdGlobal').innerText = totalProdGlobal.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' m³';
        if (document.getElementById('kpiSubProd')) document.getElementById('kpiSubProd').innerHTML = `<i class="fas fa-truck-loading"></i> Caixa Média: ${caixaMediaGlobal.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m³/vg`;
        if (document.getElementById('kpiDmGlobal')) document.getElementById('kpiDmGlobal').innerText = mediaDMGlobal + '%';
        if (document.getElementById('kpiFiliaisAtivas')) document.getElementById('kpiFiliaisAtivas').innerText = activeBranches.toString();

        if (document.getElementById('kpiTituloProjecao')) {
            document.getElementById('kpiTituloProjecao').innerText = isModoDia ? 'Meta Combinada do Dia' : 'Projeção do Ciclo';
        }
        if (document.getElementById('kpiProjecaoGlobal')) {
            document.getElementById('kpiProjecaoGlobal').innerText = isModoDia
                ? formatMoney(metaGlobalTranspDiaria + metaGlobalCarregDiaria)
                : formatMoney(somaProjecaoGlobal);
        }

        document.getElementById('valTranspReceita').innerText = formatMoney(kpiTranspPeriodo);
        document.getElementById('valCarregReceita').innerText = formatMoney(kpiCarregPeriodo);
        document.getElementById('kpi-transporte-hoje').innerText = formatMoney(kpiTranspHoje);
        document.getElementById('kpi-carregamento-hoje').innerText = formatMoney(kpiCarregHoje);

        document.getElementById('desc-transporte-periodo').innerText = isModoDia ? `Meta Diária: ${formatMoney(metaPeriodoTransporteTotal)}` : `Meta Acumulada: ${formatMoney(metaPeriodoTransporteTotal)}`;
        document.getElementById('desc-carregamento-periodo').innerText = isModoDia ? `Meta Diária: ${formatMoney(metaPeriodoCarregamentoTotal)}` : `Meta Acumulada: ${formatMoney(metaPeriodoCarregamentoTotal)}`;
        document.getElementById('desc-transporte-hoje').innerText = `Meta Diária Combinada: ${formatMoney(metaGlobalTranspDiaria)}`;
        document.getElementById('desc-carregamento-hoje').innerText = `Meta Diária Combinada: ${formatMoney(metaGlobalCarregDiaria)}`;

        document.getElementById('valTranspVolume').innerText = kpiVolTransp.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m³';
        document.getElementById('valCarregVolume').innerText = kpiVolCarreg.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m³';
        document.getElementById('valTranspViagens').innerText = kpiViagensTransp.toLocaleString('pt-BR');
        document.getElementById('valCarregViagens').innerText = kpiViagensCarreg.toLocaleString('pt-BR');
        if (document.getElementById('valReceitaPorM3')) document.getElementById('valReceitaPorM3').innerText = formatMoney(receitaPorM3);
        if (document.getElementById('valTicketMedio')) document.getElementById('valTicketMedio').innerText = formatMoney(ticketMedioViagem);

        exec_aplicarBadgeMeta('badge-transporte-periodo', metaPeriodoTransporteTotal > 0 ? (kpiTranspPeriodo / metaPeriodoTransporteTotal) * 100 : 0);
        exec_aplicarBadgeMeta('badge-carregamento-periodo', metaPeriodoCarregamentoTotal > 0 ? (kpiCarregPeriodo / metaPeriodoCarregamentoTotal) * 100 : 0);
        exec_aplicarBadgeMeta('badge-transporte-hoje', metaGlobalTranspDiaria > 0 ? (kpiTranspHoje / metaGlobalTranspDiaria) * 100 : 0);
        exec_aplicarBadgeMeta('badge-carregamento-hoje', metaGlobalCarregDiaria > 0 ? (kpiCarregHoje / metaGlobalCarregDiaria) * 100 : 0);

        // Atualiza Painel Destaque Filial 6 (BA vs MG + Consolidado)
        const painelF6 = document.getElementById('execPainelFilial6');
        const temFilial6 = filiaisDB.some(f => String(f.id) === '6');
        const totF6BA = resumoF6.BA.recTransp + resumoF6.BA.recCarreg;
        const totF6MG = resumoF6.MG.recTransp + resumoF6.MG.recCarreg;
        const totF6Geral = totF6BA + totF6MG;

        if (painelF6) {
            if (temFilial6 && (String(filialSelecionada) === '6' || totF6Geral > 0 || resumoF6.BA.viagens > 0 || resumoF6.MG.viagens > 0)) {
                painelF6.classList.remove('hidden');
                const shareBA = totF6Geral > 0 ? (totF6BA / totF6Geral) * 100 : 0;
                const shareMG = totF6Geral > 0 ? (totF6MG / totF6Geral) * 100 : 0;
                const cF6 = cortesPorFilial[6];
                if (cF6 && document.getElementById('execF6PeriodoRef')) {
                    if (isModoDia) {
                        document.getElementById('execF6PeriodoRef').innerText = `Dia: ${diaEspecificoFormatado}`;
                    } else {
                        const s1 = `${String(cF6.inicio.getDate()).padStart(2, '0')}/${String(cF6.inicio.getMonth() + 1).padStart(2, '0')}`;
                        const s2 = `${String(cF6.fim.getDate()).padStart(2, '0')}/${String(cF6.fim.getMonth() + 1).padStart(2, '0')}`;
                        document.getElementById('execF6PeriodoRef').innerText = `Ciclo Eunápolis: ${s1} a ${s2}`;
                    }
                }

                document.getElementById('exec_f6_ba_share').innerText = `${shareBA.toFixed(1)}%`;
                document.getElementById('exec_f6_ba_total').innerText = formatMoney(totF6BA);
                document.getElementById('exec_f6_ba_transp').innerText = formatMoney(resumoF6.BA.recTransp);
                document.getElementById('exec_f6_ba_carreg').innerText = formatMoney(resumoF6.BA.recCarreg);
                document.getElementById('exec_f6_ba_viagens').innerText = resumoF6.BA.viagens.toLocaleString('pt-BR');
                document.getElementById('exec_f6_ba_vol').innerText = resumoF6.BA.vol.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' m³';

                document.getElementById('exec_f6_mg_share').innerText = `${shareMG.toFixed(1)}%`;
                document.getElementById('exec_f6_mg_total').innerText = formatMoney(totF6MG);
                document.getElementById('exec_f6_mg_transp').innerText = formatMoney(resumoF6.MG.recTransp);
                document.getElementById('exec_f6_mg_carreg').innerText = formatMoney(resumoF6.MG.recCarreg);
                document.getElementById('exec_f6_mg_viagens').innerText = resumoF6.MG.viagens.toLocaleString('pt-BR');
                document.getElementById('exec_f6_mg_mix').innerText = `(Tri: ${resumoF6.MG.qtdTri} | Bi: ${resumoF6.MG.qtdBi})`;
                document.getElementById('exec_f6_mg_vol').innerText = resumoF6.MG.vol.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' m³';

                document.getElementById('exec_f6_tot_total').innerText = formatMoney(totF6Geral);
                document.getElementById('exec_f6_tot_transp').innerText = formatMoney(resumoF6.BA.recTransp + resumoF6.MG.recTransp);
                document.getElementById('exec_f6_tot_carreg').innerText = formatMoney(resumoF6.BA.recCarreg + resumoF6.MG.recCarreg);
                document.getElementById('exec_f6_tot_viagens').innerText = (resumoF6.BA.viagens + resumoF6.MG.viagens).toLocaleString('pt-BR');
                document.getElementById('exec_f6_tot_vol').innerText = (resumoF6.BA.vol + resumoF6.MG.vol).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' m³';
            } else {
                painelF6.classList.add('hidden');
            }
        }

        // Monta Resumo WhatsApp pronto para a Diretoria
        const tituloPeriodoWpp = isModoDia
            ? `Dia ${diaEspecificoFormatado}`
            : (selectPeriodo ? selectPeriodo.options[selectPeriodo.selectedIndex].text.trim() : '');
        let wppLinhas = [
            `*RESUMO EXECUTIVO — SERRANA FLORESTAL*`,
            `Período: ${tituloPeriodoWpp}`,
            ``,
            `💰 *Faturamento Total:* ${formatMoney(totalFatGlobal)}`,
            `🚛 *Transporte:* ${formatMoney(kpiTranspPeriodo)} (${kpiViagensTransp} vg | ${kpiVolTransp.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m³)`,
            `🚜 *Carregamento:* ${formatMoney(kpiCarregPeriodo)} (${kpiViagensCarreg} vg | ${kpiVolCarreg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m³)`,
            `📊 *Ticket Médio:* ${formatMoney(ticketMedioViagem)}/vg | *R$/m³:* ${formatMoney(receitaPorM3)}`,
            `🛠️ *DM Médio:* ${mediaDMGlobal}%`
        ];
        if (totF6Geral > 0) {
            wppLinhas.push(``, `📍 *Eunápolis (BA + MG):* ${formatMoney(totF6Geral)}`);
            wppLinhas.push(`   • BA: ${formatMoney(totF6BA)} (${resumoF6.BA.viagens} vg)`);
            wppLinhas.push(`   • MG: ${formatMoney(totF6MG)} (${resumoF6.MG.viagens} vg — Tri: ${resumoF6.MG.qtdTri} | Bi: ${resumoF6.MG.qtdBi})`);
        }
        execUltimoResumoWpp = wppLinhas.join('\n');

        // Cards DRE Expandidos
        let cardsHtml = '';
        filiaisData.forEach(filial => {
            if (filial.faturamento === 0 && filial.producao === 0 && filialSelecionada === 'T') return;

            const shareFilial = totalFatGlobal > 0 ? (filial.faturamento / totalFatGlobal) * 100 : 0;
            const rsPorM3Filial = filial.volTransp > 0 ? (filial.recTransp / filial.volTransp) : 0;

            let statusBadge = filial.status === 'Operacional'
                ? '<span class="bg-emerald-500/10 text-emerald-400 text-[10px] font-bold px-2 py-1 rounded-full border border-emerald-500/20"><i class="fas fa-check"></i> NORMAL</span>'
                : '<span class="bg-amber-500/10 text-amber-400 text-[10px] font-bold px-2 py-1 rounded-full border border-amber-500/20"><i class="fas fa-exclamation-triangle"></i> ATENÇÃO DM</span>';

            let sStrTransp = isModoDia
                ? diaEspecificoFormatado
                : `${String(filial.datas_corte.inicio.getDate()).padStart(2, '0')}/${String(filial.datas_corte.inicio.getMonth() + 1).padStart(2, '0')} a ${String(filial.datas_corte.fim.getDate()).padStart(2, '0')}/${String(filial.datas_corte.fim.getMonth() + 1).padStart(2, '0')}`;

            let sStrCarreg = isModoDia
                ? diaEspecificoFormatado
                : `01/${String(mesAtual).padStart(2, '0')} a ${String(fimMesCarregamento.getDate()).padStart(2, '0')}/${String(mesAtual).padStart(2, '0')}`;

            let difDm = (filial.dm - mediaDMGlobal).toFixed(1);
            let dmCompareHtml = difDm >= 0
                ? `<span class="text-emerald-400 text-[10px] ml-2"><i class="fas fa-arrow-up"></i> +${difDm}% da Méd</span>`
                : `<span class="text-rose-400 text-[10px] ml-2"><i class="fas fa-arrow-down"></i> ${difDm}% da Méd</span>`;

            let subF6Html = '';
            if (String(filial.id) === '6') {
                subF6Html = `
                    <div class="grid grid-cols-2 gap-2 pt-2 border-t border-slate-700/50 text-[11px]">
                        <div class="bg-sky-950/40 border border-sky-500/25 rounded-lg px-2.5 py-1.5 flex justify-between items-center">
                            <span class="text-sky-400 font-black">BA</span>
                            <span class="text-white font-mono font-bold">${formatMoney(totF6BA)}</span>
                        </div>
                        <div class="bg-amber-950/40 border border-amber-500/25 rounded-lg px-2.5 py-1.5 flex justify-between items-center">
                            <span class="text-amber-400 font-black">MG</span>
                            <span class="text-white font-mono font-bold">${formatMoney(totF6MG)}</span>
                        </div>
                    </div>
                `;
            }

            cardsHtml += `
                <div class="bg-slate-800/80 rounded-2xl p-5 border border-slate-700 hover:border-emerald-500/50 transition-all shadow-lg relative overflow-hidden group">
                    <div class="absolute top-0 right-0 w-16 h-16 bg-emerald-500/5 rounded-full blur-xl group-hover:bg-emerald-500/10 transition-colors"></div>
                                         
                    <div class="flex justify-between items-start mb-4 border-b border-slate-700/50 pb-3">
                        <div>
                            <h4 class="font-black text-[15px] text-white uppercase tracking-wider truncate" title="${filial.nome}">${filial.nome}</h4>
                            <p class="text-[10px] text-slate-400 font-bold uppercase"><i class="fas fa-map-marker-alt"></i> ${filial.cidade} <span class="text-sky-400 ml-1.5">• ${shareFilial.toFixed(1)}% do Total</span></p>
                        </div>
                        ${statusBadge}
                    </div>
                                         
                    <div class="space-y-3">
                        <div class="flex justify-between items-end border-b border-slate-700/50 pb-2">
                            <span class="text-slate-400 text-xs font-bold uppercase"><i class="fas fa-sack-dollar text-emerald-400"></i> Faturamento</span>
                            <div class="text-right">
                                <span class="font-black text-emerald-400 text-[19px] font-mono block leading-none">${formatMoney(filial.faturamento)}</span>
                                <span class="text-[10px] text-slate-400 font-mono">Média: ${formatMoney(rsPorM3Filial)}/m³</span>
                            </div>
                        </div>
                        <div class="grid grid-cols-2 gap-3 border-b border-slate-700/50 pb-3">
                            <div class="bg-slate-900/60 p-3 rounded-lg border border-slate-700 flex flex-col justify-between">
                                <div>
                                    <span class="text-sky-400 text-[10px] font-black tracking-widest uppercase block mb-1">TRANSPORTE</span>
                                    <span class="text-white text-base font-mono block font-bold">${formatMoney(filial.recTransp)}</span>
                                    <span class="text-slate-400 text-[11px] font-mono block mt-1"><i class="fas fa-cube text-slate-500"></i> ${filial.volTransp.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m³</span>
                                    <span class="text-slate-400 text-[11px] font-mono block"><i class="fas fa-truck text-slate-500"></i> ${filial.vTransp} viag</span>
                                </div>
                                <div class="mt-2 pt-2 border-t border-slate-700/50">
                                    <span class="text-slate-500 text-[9px] uppercase font-bold block"><i class="fas fa-calendar-check"></i> Ref: ${sStrTransp}</span>
                                </div>
                            </div>
                            <div class="bg-slate-900/60 p-3 rounded-lg border border-slate-700 flex flex-col justify-between">
                                <div>
                                    <span class="text-emerald-400 text-[10px] font-black tracking-widest uppercase block mb-1">CARREGAM.</span>
                                    <span class="text-white text-base font-mono block font-bold">${formatMoney(filial.recCarreg)}</span>
                                    <span class="text-slate-400 text-[11px] font-mono block mt-1"><i class="fas fa-cube text-slate-500"></i> ${filial.volCarreg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m³</span>
                                    <span class="text-slate-400 text-[11px] font-mono block"><i class="fas fa-tractor text-slate-500"></i> ${filial.vCarreg} viag</span>
                                </div>
                                <div class="mt-2 pt-2 border-t border-slate-700/50">
                                    <span class="text-emerald-500/70 text-[9px] uppercase font-bold block"><i class="fas fa-calendar-check"></i> Ref: ${sStrCarreg}</span>
                                </div>
                            </div>
                        </div>
                        ${subF6Html}
                        <div class="flex justify-between items-center pt-1">
                            <span class="text-slate-400 text-xs font-bold uppercase"><i class="fas fa-tools text-amber-400"></i> DM % Oficina</span>
                            <div class="text-right">
                                <span class="font-black ${filial.dm < 85 ? 'text-amber-400' : 'text-emerald-400'} font-mono text-lg">${filial.dm}%</span>
                                <div class="block">${dmCompareHtml}</div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        });

        if (containerCards) containerCards.innerHTML = cardsHtml || `<div class="col-span-full text-center text-slate-500 py-10 font-bold">Nenhum dado encontrado no período para as filiais selecionadas.</div>`;

        // Tabela de Fluxo Futuro (Próximos Pagamentos)
        const tbodyFluxo = document.getElementById('tbodyProximosPagamentos');
        if (tbodyFluxo) {
            let fluxoHtml = '';
            let somaGlobalTransp = 0;
            let somaGlobalCarreg = 0;
            let somaGlobalTotal = 0;

            filiaisData.forEach(filial => {
                let f = fluxoReceber[filial.id];
                if (!f) return;
                if (f.transpAcumulado === 0 && f.carregAcumulado === 0 && filialSelecionada === 'T') return;

                let strInicioT = `${String(f.corteTransp.inicio.getDate()).padStart(2, '0')}/${String(f.corteTransp.inicio.getMonth() + 1).padStart(2, '0')}`;
                let strFimT = `${String(f.corteTransp.fim.getDate()).padStart(2, '0')}/${String(f.corteTransp.fim.getMonth() + 1).padStart(2, '0')}`;
                let strPeriodoT = `${strInicioT} a ${strFimT}`;

                let strInicioC = `${String(f.corteCarreg.inicio.getDate()).padStart(2, '0')}/${String(f.corteCarreg.inicio.getMonth() + 1).padStart(2, '0')}`;
                let strFimC = `${String(f.corteCarreg.fim.getDate()).padStart(2, '0')}/${String(f.corteCarreg.fim.getMonth() + 1).padStart(2, '0')}`;
                let strPeriodoC = `${strInicioC} a ${strFimC}`;

                let totalPrevisto = f.transpAcumulado + f.carregAcumulado;
                somaGlobalTransp += f.transpAcumulado;
                somaGlobalCarreg += f.carregAcumulado;
                somaGlobalTotal += totalPrevisto;

                fluxoHtml += `
                    <tr class="hover:bg-slate-700/30 transition-colors">
                        <td class="px-6 py-4 font-bold text-white uppercase">${filial.nome}</td>
                        <td class="px-6 py-4 text-center text-slate-400 font-mono text-xs"><span class="text-slate-200 font-bold bg-slate-900 px-2 py-1 border border-slate-700 rounded">${strPeriodoT}</span></td>
                        <td class="px-6 py-4 text-right text-sky-400 font-mono font-bold">${formatMoney(f.transpAcumulado)}</td>
                        <td class="px-6 py-4 text-center text-slate-400 font-mono text-xs"><span class="text-slate-200 font-bold bg-slate-900 px-2 py-1 border border-slate-700 rounded">${strPeriodoC}</span></td>
                        <td class="px-6 py-4 text-right text-emerald-400 font-mono font-bold">${formatMoney(f.carregAcumulado)}</td>
                        <td class="px-6 py-4 text-right text-purple-400 font-mono font-black bg-purple-500/10">${formatMoney(totalPrevisto)}</td>
                    </tr>
                `;
            });

            if (fluxoHtml !== '') {
                fluxoHtml += `
                    <tr class="bg-slate-800/80 font-black text-base border-t-2 border-slate-600">
                        <td class="px-6 py-4 text-white text-right uppercase tracking-widest" colspan="2">Total Geral a Receber:</td>
                        <td class="px-6 py-4 text-right text-sky-400 font-mono">${formatMoney(somaGlobalTransp)}</td>
                        <td class="px-6 py-4 text-center text-slate-400 font-mono text-xs"></td>
                        <td class="px-6 py-4 text-right text-emerald-400 font-mono">${formatMoney(somaGlobalCarreg)}</td>
                        <td class="px-6 py-4 text-right text-purple-400 font-mono bg-purple-500/20 shadow-inner">${formatMoney(somaGlobalTotal)}</td>
                    </tr>
                `;
            }

            tbodyFluxo.innerHTML = fluxoHtml || `<tr><td colspan="6" class="text-center p-6 text-slate-500 font-bold">Nenhum valor projetado para os ciclos atuais.</td></tr>`;
        }

        let mesesParaGrafico = arrayMeses.map(m => m.label);
        let valoresFaturamentoHist = arrayMeses.map(m => parseFloat(m.totalFat.toFixed(2)));

        // Renderiza os gráficos no próximo frame para manter a interface 100% fluida
        requestAnimationFrame(() => {
            if (mySeq !== execRequestSeq) return;
            exec_renderizarGraficoComparativo(filiaisData);
            exec_renderizarGraficoEvolucao(mesesParaGrafico, valoresFaturamentoHist);
            exec_renderizarGrafico7DiasFixo(dias7, agrupamento7Dias, metaGlobalTranspDiaria + metaGlobalCarregDiaria, metasPorFilial, filiaisDB);
        });

    } catch (error) {
        if (mySeq !== execRequestSeq) return;
        console.error('Erro ao buscar dados executivos no banco:', error);
        if (containerCards) {
            containerCards.innerHTML = `
                <div class="col-span-full text-center text-rose-400 py-10 border border-rose-500/30 rounded-lg bg-rose-500/10 shadow-inner">
                    <i class="fas fa-times-circle fa-3x mb-3"></i>
                    <h3 class="font-black text-lg uppercase tracking-wider">Falha na Sincronização</h3>
                    <p class="text-sm mt-1 font-bold">${error.message}</p>
                </div>`;
        }
    } finally {
        if (mySeq === execRequestSeq) {
            if (btnRefresh) {
                btnRefresh.disabled = false;
                btnRefresh.innerHTML = '<i class="fas fa-sync-alt"></i> Atualizar';
            }
            if (overlay) overlay.classList.add('hidden');
        }
    }
};

function exec_renderizarGrafico7DiasFixo(dias7, agrupamento7Dias, metaTotalVal, metasPorFilial, filiaisDB) {
    const dom7Dias = document.getElementById('chart7DiasFixoExecutivo');
    if (!dom7Dias) return;

    execChart7Dias = exec_obterInstanciaECharts(dom7Dias, execChart7Dias);

    const labels = dias7.map(k => {
        const p = k.split('-');
        return `${p[2]}/${p[1]}`;
    });

    const dataTotalDiario = dias7.map(k => agrupamento7Dias[k].recTransp + agrupamento7Dias[k].recCarreg);
    const dataMetaCombinada = dias7.map(() => metaTotalVal);

    let pioresFiliaisSet = new Set();
    dias7.forEach(k => {
        let piorPerc = 100;
        let idF = null;
        for (const [fId, metricas] of Object.entries(agrupamento7Dias[k].filiais)) {
            let metaFilial = metasPorFilial[fId] ? metasPorFilial[fId].total : 0;
            if (metaFilial > 0) {
                let perc = (metricas.total / metaFilial) * 100;
                if (perc < piorPerc) { piorPerc = perc; idF = fId; }
            }
        }
        if (piorPerc < 100 && idF) pioresFiliaisSet.add(idF);
    });

    const alertBox = document.getElementById('alertaFilialBaixa');
    const alertText = document.getElementById('textoAlertaFilial');

    if (pioresFiliaisSet.size > 0 && alertBox) {
        let nomes = [];
        pioresFiliaisSet.forEach(id => {
            let f = filiaisDB.find(x => String(x.id) === String(id));
            if (f) nomes.push(f.cidade || f.nome);
        });
        alertText.innerText = `Atenção: ${nomes.join(', ')} abaixaram o desempenho nos últimos 7 dias.`;
        alertBox.classList.remove('hidden');
    } else if (alertBox) {
        alertBox.classList.add('hidden');
    }

    execChart7Dias.setOption({
        animationDuration: 250,
        animationDurationUpdate: 150,
        backgroundColor: 'transparent',
        tooltip: {
            trigger: 'axis',
            backgroundColor: 'rgba(15, 23, 42, 0.95)',
            borderColor: 'rgba(51, 65, 85, 0.8)',
            textStyle: { color: '#f8fafc' },
            padding: 12,
            formatter: function(params) {
                let html = `<div style="font-weight:900; color:#94a3b8; font-size: 11px; text-transform:uppercase; letter-spacing:1px; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 6px; margin-bottom: 12px;">Data: ${params[0].axisValue}</div>`;
                let totalVal = 0;
                params.forEach(p => { if (p.seriesName.includes('Faturamento')) totalVal = p.value; });

                let valFormatado = totalVal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                let metaFormatada = metaTotalVal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

                html += `<div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; gap: 20px; font-size: 13px;">
                            <span style="color: #cbd5e1;"><span style="display:inline-block;margin-right:6px;border-radius:50%;width:8px;height:8px;background-color:#38bdf8;box-shadow:0 0 5px #38bdf8;"></span>Faturamento Total:</span>
                            <b style="color: #fff; font-size: 14px;">${valFormatado}</b>
                         </div>`;
                html += `<div style="margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; gap: 20px; font-size: 13px;">
                            <span style="color: #94a3b8;"><span style="display:inline-block;margin-right:6px;width:10px;height:3px;background-color:#fbbf24;"></span>Meta Combinada:</span>
                            <b style="color: #94a3b8;">${metaFormatada}</b>
                         </div>`;

                let perc = metaTotalVal > 0 ? ((totalVal / metaTotalVal) * 100).toFixed(1) : 0;
                let corPerc = totalVal >= metaTotalVal ? '#10b981' : '#ef4444';
                let icone = totalVal >= metaTotalVal ? 'Acima da Meta' : 'Abaixo da Meta';
                let bgAlert = totalVal >= metaTotalVal ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)';

                html += `<div style="background: ${bgAlert}; padding: 10px; border-radius: 8px; font-size: 13px; color: ${corPerc}; border: 1px solid ${corPerc}40; text-align: center;">
                    <span style="font-size: 22px; font-weight: 900; display: block; margin-bottom: 2px;">${perc}%</span>
                    <span style="font-size:11px; text-transform: uppercase; font-weight: bold; letter-spacing: 0.5px;">${icone}</span>
                </div>`;
                return html;
            }
        },
        grid: { top: 30, right: '4%', bottom: '5%', left: '5%', containLabel: true },
        xAxis: { type: 'category', boundaryGap: false, data: labels, axisLabel: { color: '#94a3b8', fontSize: 11, margin: 12 }, axisLine: { lineStyle: { color: '#334155' } } },
        yAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 11, formatter: (v) => v >= 1000 ? (v / 1000) + 'k' : v }, splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } } },
        series: [
            {
                name: 'Faturamento Total (Transp + Carreg)', type: 'line', data: dataTotalDiario, smooth: true, symbol: 'circle', symbolSize: 8, showSymbol: true,
                label: { show: true, position: 'top', distance: 10, formatter: (p) => p.value === 0 ? '' : p.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }), color: '#f8fafc', fontSize: 10, fontWeight: 'bold', backgroundColor: 'rgba(15, 23, 42, 0.8)', borderColor: 'rgba(56, 189, 248, 0.4)', borderWidth: 1, borderRadius: 6, padding: [4, 8] },
                itemStyle: { color: '#0ea5e9' },
                lineStyle: { width: 4, color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: '#38bdf8' }, { offset: 1, color: '#818cf8' }]), shadowColor: 'rgba(56,189,248,0.4)', shadowBlur: 15, shadowOffsetY: 5 },
                areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: 'rgba(56,189,248,0.4)' }, { offset: 0.8, color: 'rgba(129,140,248,0.05)' }, { offset: 1, color: 'rgba(129,140,248,0)' }]) },
                z: 5
            },
            { name: 'Meta Combinada', type: 'line', data: dataMetaCombinada, symbol: 'none', lineStyle: { color: '#fbbf24', width: 2, type: 'dashed' }, z: 10 }
        ]
    }, { notMerge: true });
}

function exec_renderizarGraficoComparativo(dados) {
    const chartDom = document.getElementById('graficoComparativoFiliais');
    if (!chartDom) return;

    execChartComparativo = exec_obterInstanciaECharts(chartDom, execChartComparativo);

    const dadosTop = dados.filter(f => f.faturamento > 0 || f.producao > 0).slice(0, 8);
    const nomesEixoX = dadosTop.map(d => d.cidade);
    const faturamentos = dadosTop.map(d => d.faturamento);
    const producoes = dadosTop.map(d => d.producao);

    execChartComparativo.setOption({
        animationDuration: 250,
        animationDurationUpdate: 150,
        backgroundColor: 'transparent',
        tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'shadow' },
            backgroundColor: 'rgba(15, 23, 42, 0.95)',
            borderColor: 'rgba(51, 65, 85, 0.8)',
            textStyle: { color: '#f8fafc' },
            formatter: function(params) {
                let html = `<div style="font-weight:bold; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 4px; margin-bottom: 4px;">${params[0].axisValue}</div>`;
                params.forEach(p => {
                    let valFormatado = p.seriesName.includes('Faturamento')
                        ? p.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                        : p.value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m³';
                    html += `<div style="display: flex; justify-content: space-between; gap: 15px;"><span>${p.marker} ${p.seriesName}:</span><b>${valFormatado}</b></div>`;
                });
                return html;
            }
        },
        legend: { data: ['Faturamento (R$)', 'Produção (m³)'], textStyle: { color: '#cbd5e1', fontWeight: 'bold' }, top: 0 },
        grid: { left: '3%', right: '4%', bottom: '3%', containLabel: true },
        xAxis: [{ type: 'category', data: nomesEixoX, axisLabel: { color: '#94a3b8', fontWeight: 'bold', fontSize: 10, interval: 0, rotate: 15 } }],
        yAxis: [
            { type: 'value', name: 'R$', nameTextStyle: { color: '#10b981', fontWeight: 'bold' }, axisLabel: { color: '#94a3b8', formatter: (val) => (val / 1000) + 'k' }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } } },
            { type: 'value', name: 'm³', nameTextStyle: { color: '#38bdf8', fontWeight: 'bold' }, axisLabel: { color: '#94a3b8' }, splitLine: { show: false } }
        ],
        series: [
            {
                name: 'Faturamento (R$)', type: 'bar', data: faturamentos,
                itemStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: '#10b981' }, { offset: 1, color: '#047857' }]), borderRadius: [4, 4, 0, 0] }
            },
            {
                name: 'Produção (m³)', type: 'line', yAxisIndex: 1, data: producoes, smooth: true, symbolSize: 8,
                itemStyle: { color: '#38bdf8' }, lineStyle: { width: 3, shadowColor: 'rgba(56, 189, 248, 0.5)', shadowBlur: 10 }
            }
        ]
    }, { notMerge: true });
}

function exec_renderizarGraficoEvolucao(meses, valores) {
    const chartDom = document.getElementById('graficoEvolucaoGlobal');
    if (!chartDom) return;

    execChartEvolucao = exec_obterInstanciaECharts(chartDom, execChartEvolucao);

    execChartEvolucao.setOption({
        animationDuration: 250,
        animationDurationUpdate: 150,
        backgroundColor: 'transparent',
        tooltip: {
            trigger: 'axis',
            backgroundColor: 'rgba(15, 23, 42, 0.95)',
            borderColor: 'rgba(51, 65, 85, 0.8)',
            textStyle: { color: '#f8fafc' },
            formatter: function(params) {
                let val = params[0].value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                return `<div style="font-weight:bold; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 4px; margin-bottom: 4px;">${params[0].name}</div>
                        <div style="display: flex; justify-content: space-between; gap: 15px;"><span>${params[0].marker} Receita:</span><b>${val}</b></div>`;
            }
        },
        grid: { left: '3%', right: '4%', bottom: '3%', containLabel: true },
        xAxis: { type: 'category', boundaryGap: false, data: meses, axisLabel: { color: '#94a3b8', fontWeight: 'bold' } },
        yAxis: {
            type: 'value',
            axisLabel: { color: '#94a3b8', formatter: (val) => (val / 1000000).toFixed(2) + 'M' },
            splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } }
        },
        series: [
            {
                name: 'Faturamento', type: 'line', data: valores, smooth: true, symbol: 'circle', symbolSize: 8,
                itemStyle: { color: '#a855f7' },
                areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: 'rgba(168, 85, 247, 0.4)' }, { offset: 1, color: 'rgba(168, 85, 247, 0.0)' }]) },
                lineStyle: { width: 3, shadowColor: 'rgba(168,85,247, 0.5)', shadowBlur: 10 }
            }
        ]
    }, { notMerge: true });
}