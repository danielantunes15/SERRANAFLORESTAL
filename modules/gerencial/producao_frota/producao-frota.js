// ==========================================
// js/producao-frota.js - PRODUÇÃO E FATURAMENTO (ALTA PERFORMANCE + SEM FLICKER + VIGÊNCIA HISTÓRICA)
// ==========================================
if(typeof Chart !== 'undefined' && typeof ChartDataLabels !== 'undefined') {
    Chart.register(ChartDataLabels);
    Chart.defaults.color = '#94a3b8';
    Chart.defaults.borderColor = 'rgba(255, 255, 255, 0.05)';
    Chart.defaults.font.family = "'Inter', sans-serif";
}

var dadosHistoricoGlobal = [];
var dadosAgrupadosAtual = [];
var dadosFrentesAtual = [];
var dadosFiltradosAtual = [];
var agrupamentoDiarioGlobal = {};

var tarifadorAtivoGlobal = null;
var tarifadoresAtivosLista = [];
var tarifadoresTodosLista = [];

var gruasPropriasCache = new Map(); 
var dicionarioUpFazenda = {}; 

var chartVolumesObj = null;
var chartTransporteEvoObj = null;
var chartCarregamentoEvoObj = null;
var chart7DiasObj = null; 

var metaTransporteDiaria = 0;
var metaCarregamentoDiaria = 0;
var tipoPeriodoTransp = 'quinzenal';
var tipoPeriodoCarreg = 'quinzenal';
var diaCorte1 = 5;  
var diaCorte2 = 20; 
var diaCorteCarreg1 = 5;
var diaCorteCarreg2 = 20;
const TOLERANCIA_ASFALTO_KM = 2.0; 
const TOLERANCIA_TERRA_KM = 2.0; 

// Caches de Alta Performance em Memória
const dateCache = new Map();
const tarifaCache = new Map();
var cacheJanelaMin = null;
var cacheJanelaMax = null;
var cacheFilialId = undefined;

// Controle de concorrência e paginação da tabela
var processamentoSeqId = 0;
var tabelaRenderLimite = 200;
const TABELA_LOTE_TAMANHO = 200;

function getSupabaseClient() {
    if (typeof window.supabaseClient !== 'undefined') return window.supabaseClient;
    if (typeof window.db !== 'undefined' && typeof window.db.from === 'function') return window.db; 
    if (typeof window.db !== 'undefined' && window.db.supabase) return window.db.supabase;
    if (typeof supabaseClient !== 'undefined') return supabaseClient;
    console.error("[PRODUCAO] FATAL: Nenhum cliente Supabase encontrado!");
    return null;
}

function getCampo(obj, possiveisNomes) {
    if (!obj) return '';
    for (let nome of possiveisNomes) {
        if (obj[nome] !== undefined && obj[nome] !== null && obj[nome] !== '') return obj[nome];
    }
    const chavesReais = Object.keys(obj);
    for (let nomeProcurado of possiveisNomes) {
        const chaveEncontrada = chavesReais.find(k => k.toLowerCase() === nomeProcurado.toLowerCase());
        if (chaveEncontrada && obj[chaveEncontrada] !== null && obj[chaveEncontrada] !== undefined) {
            return obj[chaveEncontrada];
        }
    }
    return '';
}

function toNumber(val) {
    if (val === null || val === undefined || val === '') return 0;
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    let strLimpa = String(val).replace('R$', '').trim().replace(',', '.');
    let num = parseFloat(strLimpa);
    return isNaN(num) ? 0 : num;
}

function identificarOperacaoFilial6(registro) {
    if (registro && registro.operacao && String(registro.operacao).trim() !== '') {
        return String(registro.operacao).trim().toUpperCase();
    }
    const forn = String((registro && (registro.fornecedor || registro.transportadora)) || '').trim().toUpperCase();
    if (forn === 'SERRANALOG TRANSPORTES LTDA.' || forn.endsWith('LTDA.')) return 'MG';
    return 'BA';
}

function getInfoGruaSerrana(gruaString) {
    let g = String(gruaString || '').trim().toUpperCase().replace(/[-\s]/g, '');
    if (!g || g === 'NULL' || g === '-') return null;
         
    if (gruasPropriasCache.has(g)) {
        return gruasPropriasCache.get(g);
    }
         
    if (g.startsWith('GSR')) {
        return {
            ordem: 'CX',
            frente: 'FRENTE SERRANA (GSR)',
            tipo_frente: 'PROPRIA'
        };
    }
    return null;
}

function formatarDataChave(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// Garante que dias como 30/31 se ajustem automaticamente ao último dia real do mês (28/29/30/31)
function criarDataClamped(ano, mes, dia) {
    const dataBase = new Date(ano, mes, 1);
    const ultimoDia = new Date(dataBase.getFullYear(), dataBase.getMonth() + 1, 0).getDate();
    const diaValido = Math.min(Math.max(1, parseInt(dia, 10) || 1), ultimoDia);
    return new Date(dataBase.getFullYear(), dataBase.getMonth(), diaValido);
}

function calcularIntervaloMensal(ano, mes, diaInicio, diaFim) {
    const dIni = parseInt(diaInicio, 10) || 1;
    const dFim = parseInt(diaFim, 10) || 31;
    const inicio = (dIni > dFim)
        ? criarDataClamped(ano, mes - 1, dIni)
        : criarDataClamped(ano, mes, dIni);
    const fim = criarDataClamped(ano, mes, dFim);
    return { inicio, fim };
}

function obterIntervaloMensalVigente(dataBase, diaInicio, diaFim) {
    const hojeTs = new Date(dataBase.getFullYear(), dataBase.getMonth(), dataBase.getDate()).getTime();
    const offsets = [0, 1, -1];
    for (const offset of offsets) {
        const ref = new Date(dataBase.getFullYear(), dataBase.getMonth() + offset, 1);
        const intervalo = calcularIntervaloMensal(ref.getFullYear(), ref.getMonth(), diaInicio, diaFim);
        const iniTs = new Date(intervalo.inicio.getFullYear(), intervalo.inicio.getMonth(), intervalo.inicio.getDate()).getTime();
        const fimTs = new Date(intervalo.fim.getFullYear(), intervalo.fim.getMonth(), intervalo.fim.getDate(), 23, 59, 59, 999).getTime();
        if (hojeTs >= iniTs && hojeTs <= fimTs) {
            return intervalo;
        }
    }
    return calcularIntervaloMensal(dataBase.getFullYear(), dataBase.getMonth(), diaInicio, diaFim);
}

function calcularIntervalosQuinzenais(ano, mes, diaQ1, diaQ2) {
    const d1 = parseInt(diaQ1, 10) || 5;
    const d2 = parseInt(diaQ2, 10) || 20;
    const q1Inicio = new Date(ano, mes - 1, d2 + 1);
    const q1Fim = criarDataClamped(ano, mes, d1);
    const q2Inicio = new Date(ano, mes, d1 + 1);
    const q2Fim = criarDataClamped(ano, mes, d2);
    return {
        q1: { inicio: q1Inicio, fim: q1Fim },
        q2: { inicio: q2Inicio, fim: q2Fim },
        mes: { inicio: q1Inicio, fim: q2Fim }
    };
}

function converterDataString(dataStr) {
    if (!dataStr) return new Date(0);
    const info = getFastDateInfo(dataStr);
    return info.ts > 0 ? new Date(info.ts) : new Date(NaN);
}

function getFastDateInfo(dataStr) {
    if (!dataStr) return { ts: 0, key: '' };
    if (dateCache.has(dataStr)) return dateCache.get(dataStr);
    
    let time = 0;
    let key = '';
    try {
        const str = String(dataStr).trim();
        if (str.includes('/')) {
            const p = str.split(' ')[0].split('/');
            if (p.length === 3) {
                let y = parseInt(p[2], 10);
                if (y < 100) y += 2000;
                let m = parseInt(p[1], 10);
                let d = parseInt(p[0], 10);
                time = new Date(y, m - 1, d).getTime();
                key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
        } else if (str.includes('-')) {
            const p2 = str.split('T')[0].split(' ')[0].split('-');
            if (p2.length >= 3) {
                let y = parseInt(p2[0], 10) > 1000 ? parseInt(p2[0], 10) : parseInt(p2[2], 10);
                let m = parseInt(p2[1], 10);
                let d = parseInt(p2[0], 10) > 1000 ? parseInt(p2[2].substring(0, 2), 10) : parseInt(p2[0], 10);
                if (y < 100) y += 2000;
                time = new Date(y, m - 1, d).getTime();
                key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
        } else {
            const dt = new Date(str);
            time = dt.getTime();
            if (!isNaN(time)) key = formatarDataChave(dt);
        }
    } catch (e) {
        time = 0;
    }
    
    if (isNaN(time)) {
        time = 0;
        key = '';
    }
    const result = { ts: time, key: key };
    dateCache.set(dataStr, result);
    return result;
}

function getFastTime(dataStr) {
    return getFastDateInfo(dataStr).ts;
}

function obterInstanciaECharts(domElement, instanciaAtual) {
    if (!domElement) return null;
    if (instanciaAtual && instanciaAtual.getDom() === domElement && !instanciaAtual.isDisposed()) {
        return instanciaAtual;
    }
    if (instanciaAtual && !instanciaAtual.isDisposed()) {
        instanciaAtual.dispose();
    }
    return echarts.init(domElement);
}

function toggleLoadingOverlay(mostrar, mensagem = 'Carregando dados do período...') {
    const overlay = document.getElementById('loadingOverlay');
    if (!overlay) return;
    if (mostrar) {
        const p = overlay.querySelector('p');
        if (p) p.textContent = mensagem;
        overlay.classList.remove('hidden');
    } else {
        overlay.classList.add('hidden');
    }
}

// Pré-indexa cada tabela de tarifador uma única vez para cálculo instantâneo
function indexarTabelaTarifador(tabela) {
    if (!tabela || !Array.isArray(tabela.dados) || tabela.dados.length === 0) {
        tabela._indexada = true;
        tabela._isRaio = false;
        return;
    }
    const dados = tabela.dados;
    const isRaio = Boolean(dados[0].is_raio || dados[0].raio_inicial !== undefined);
    tabela._isRaio = isRaio;

    if (isRaio) {
        tabela._faixasRaio = dados
            .map(t => ({
                rIni: parseFloat(t.raio_inicial) || 0,
                rFim: parseFloat(t.raio_final) || 0,
                tarifa: parseFloat(t.tarifa) || 0
            }))
            .sort((a, b) => a.rFim - b.rFim);
    } else {
        const setAsfalto = new Set();
        const setTerra = new Set();
        const mapa = new Map();

        for (let i = 0; i < dados.length; i++) {
            const a = parseFloat(dados[i].asfalto);
            const t = parseFloat(dados[i].terra);
            const val = parseFloat(dados[i].tarifa) || 0;
            if (!isNaN(a)) setAsfalto.add(a);
            if (!isNaN(t)) setTerra.add(t);
            mapa.set(`${a}_${t}`, val);
        }

        tabela._asfaltoLimites = Array.from(setAsfalto).sort((a, b) => a - b);
        tabela._asfaltoLimitesDesc = [...tabela._asfaltoLimites].reverse();
        tabela._terraLimites = Array.from(setTerra).sort((a, b) => a - b);
        tabela._mapaTarifa = mapa;
    }

    tabela._indexada = true;
}

window.initProducaoFrota = async function() {
    toggleLoadingOverlay(true, 'Carregando metas, tarifadores e base...');
    
    cacheJanelaMin = null;
    cacheJanelaMax = null;
    tarifaCache.clear();
    
    configurarEventos();
         
    // Carrega tudo em paralelo na abertura (metas + tarifadores + UPs + gruas)
    await Promise.all([
        carregarMetas(),
        buscarTarifadorAtivo(),
        mapearFazendasUPs(),
        carregarGruasProprias()
    ]);
    
    popularDropdownQuinzenas();
    await processarFiltrosEExibir(true);

    function configurarEventos() {
        const btnFiltros = document.getElementById('btnAplicarFiltros');
        if(btnFiltros) btnFiltros.addEventListener('click', () => agendarProcessamento(false));
                 
        const btnExcel = document.getElementById('btnExportarExcel');
        if(btnExcel) btnExcel.addEventListener('click', exportarParaExcel);
                 
        const btnResProd = document.getElementById('btnExportarResumoProd');
        if(btnResProd) btnResProd.addEventListener('click', exportarResumoDiarioExcel);
        
        const selectTransp = document.getElementById('filtroTransportadora');
        if(selectTransp) {
            selectTransp.addEventListener('change', () => agendarProcessamento(false));
        }

        const selectPeriodo = document.getElementById('filtroPeriodoQuinzenal');
        if(selectPeriodo) {
            selectPeriodo.addEventListener('change', (e) => {
                if (e.target.value !== "") {
                    aplicarDatasNosInputs(e.target.value);
                    agendarProcessamento(false);
                }
            });
        }
        
        const resetDropdown = () => {
            if(selectPeriodo) selectPeriodo.value = ""; 
        };
        document.getElementById('dataInicioTransp')?.addEventListener('change', resetDropdown);
        document.getElementById('dataFimTransp')?.addEventListener('change', resetDropdown);
        document.getElementById('dataInicioCarreg')?.addEventListener('change', resetDropdown);
        document.getElementById('dataFimCarreg')?.addEventListener('change', resetDropdown);

        if (!window._prodFrotaResizeBound) {
            window.addEventListener('resize', () => {
                if (chartTransporteEvoObj && !chartTransporteEvoObj.isDisposed()) chartTransporteEvoObj.resize();
                if (chartCarregamentoEvoObj && !chartCarregamentoEvoObj.isDisposed()) chartCarregamentoEvoObj.resize();
                if (chartVolumesObj && !chartVolumesObj.isDisposed()) chartVolumesObj.resize();
                if (chart7DiasObj && !chart7DiasObj.isDisposed()) chart7DiasObj.resize(); 
            });
            window._prodFrotaResizeBound = true;
        }
    }

    function agendarProcessamento(forcarRecarga) {
        const tStatus = document.getElementById('tabelaStatus');
        if (tStatus) tStatus.innerText = "Atualizando...";
        requestAnimationFrame(() => {
            processarFiltrosEExibir(forcarRecarga);
        });
    }

    function fmtCurto(dt) {
        return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}`;
    }

    function popularDropdownQuinzenas() {
        const select = document.getElementById('filtroPeriodoQuinzenal');
        if(!select) return;
        
        let opsHtml = '<option value="">Personalizado</option>';
        const hoje = new Date();
        const nomeMeses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

        const ambosMensais = (tipoPeriodoTransp === 'mensal' && tipoPeriodoCarreg === 'mensal');

        if (ambosMensais) {
            for (let i = -1; i < 12; i++) {
                let dataRef = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
                let ano = dataRef.getFullYear();
                let mes = dataRef.getMonth();
                let mesNome = nomeMeses[mes];

                let intT = calcularIntervaloMensal(ano, mes, diaCorte1, diaCorte2);
                let intC = calcularIntervaloMensal(ano, mes, diaCorteCarreg1, diaCorteCarreg2);

                let strVal = `${formatarDataChave(intT.inicio)}|${formatarDataChave(intT.fim)}|${formatarDataChave(intC.inicio)}|${formatarDataChave(intC.fim)}`;
                let txtT = `${fmtCurto(intT.inicio)} a ${fmtCurto(intT.fim)}`;
                let txtC = `${fmtCurto(intC.inicio)} a ${fmtCurto(intC.fim)}`;
                let strText = (txtT === txtC)
                    ? `FECHAMENTO ${mesNome}/${String(ano).slice(2)} - ${txtT}`
                    : `FECHAMENTO ${mesNome}/${String(ano).slice(2)} - T: ${txtT} | C: ${txtC}`;

                opsHtml += `<option value="${strVal}" class="font-bold text-sky-400">${strText}</option>`;
            }

            select.innerHTML = opsHtml;

            let achouAtual = false;
            Array.from(select.options).forEach(opt => {
                if (!opt.value) return;
                let [inicio, fim] = opt.value.split('|');
                let tInicio = getFastTime(inicio);
                let dFim = new Date(getFastTime(fim));
                dFim.setHours(23, 59, 59, 999);

                if (hoje.getTime() >= tInicio && hoje.getTime() <= dFim.getTime()) {
                    select.value = opt.value;
                    achouAtual = true;
                }
            });

            if (!achouAtual && select.options.length > 1) {
                select.selectedIndex = 1;
            }

            aplicarDatasNosInputs(select.value);
            return;
        }
        
        for(let i = -1; i < 6; i++) {
            let dataRef = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
            let ano = dataRef.getFullYear();
            let mes = dataRef.getMonth(); 
            let mesNome = nomeMeses[mes];

            let tMes, tQ1, tQ2;
            if (tipoPeriodoTransp === 'mensal') {
                const mT = calcularIntervaloMensal(ano, mes, diaCorte1, diaCorte2);
                tMes = mT; tQ1 = mT; tQ2 = mT;
            } else {
                const qT = calcularIntervalosQuinzenais(ano, mes, diaCorte1, diaCorte2);
                tMes = qT.mes; tQ1 = qT.q1; tQ2 = qT.q2;
            }

            let cMes, cQ1, cQ2;
            if (tipoPeriodoCarreg === 'mensal') {
                const mC = calcularIntervaloMensal(ano, mes, diaCorteCarreg1, diaCorteCarreg2);
                cMes = mC; cQ1 = mC; cQ2 = mC;
            } else {
                const qC = calcularIntervalosQuinzenais(ano, mes, diaCorteCarreg1, diaCorteCarreg2);
                cMes = qC.mes; cQ1 = qC.q1; cQ2 = qC.q2;
            }

            let strValMes = `${formatarDataChave(tMes.inicio)}|${formatarDataChave(tMes.fim)}|${formatarDataChave(cMes.inicio)}|${formatarDataChave(cMes.fim)}`;
            let strValQ1 = `${formatarDataChave(tQ1.inicio)}|${formatarDataChave(tQ1.fim)}|${formatarDataChave(cQ1.inicio)}|${formatarDataChave(cQ1.fim)}`;
            let strValQ2 = `${formatarDataChave(tQ2.inicio)}|${formatarDataChave(tQ2.fim)}|${formatarDataChave(cQ2.inicio)}|${formatarDataChave(cQ2.fim)}`;

            let refQ1 = (tipoPeriodoTransp === 'quinzenal') ? tQ1 : cQ1;
            let refQ2 = (tipoPeriodoTransp === 'quinzenal') ? tQ2 : cQ2;
            
            opsHtml += `<option value="${strValMes}" class="font-black text-sky-400">■ MÊS COMPLETO: ${mesNome}/${String(ano).slice(2)}</option>`;
            opsHtml += `<option value="${strValQ1}">-- Q1 ${mesNome}/${String(ano).slice(2)} - ${fmtCurto(refQ1.inicio)} a ${fmtCurto(refQ1.fim)}</option>`;
            opsHtml += `<option value="${strValQ2}">-- Q2 ${mesNome}/${String(ano).slice(2)} - ${fmtCurto(refQ2.inicio)} a ${fmtCurto(refQ2.fim)}</option>`;
        }
        
        select.innerHTML = opsHtml;
        
        let achouAtual = false;
        Array.from(select.options).forEach(opt => {
            if(!opt.value) return;
            let partes = opt.value.split('|');
            let inicio = (tipoPeriodoTransp === 'quinzenal') ? partes[0] : partes[2];
            let fim = (tipoPeriodoTransp === 'quinzenal') ? partes[1] : partes[3];
            let tInicio = getFastTime(inicio);
            let dFim = new Date(getFastTime(fim));
            dFim.setHours(23, 59, 59, 999); 
            
            if(hoje.getTime() >= tInicio && hoje.getTime() <= dFim.getTime() && !opt.text.includes("MÊS COMPLETO")) {
                select.value = opt.value;
                achouAtual = true;
            }
        });

        if (!achouAtual && select.options.length > 1) {
            select.selectedIndex = 1; 
        }

        aplicarDatasNosInputs(select.value);

        if (tipoPeriodoTransp !== tipoPeriodoCarreg) {
            if (tipoPeriodoCarreg === 'mensal') {
                const cicloAtualCarreg = obterIntervaloMensalVigente(hoje, diaCorteCarreg1, diaCorteCarreg2);
                const elIniC = document.getElementById('dataInicioCarreg');
                const elFimC = document.getElementById('dataFimCarreg');
                if (elIniC) elIniC.value = formatarDataChave(cicloAtualCarreg.inicio);
                if (elFimC) elFimC.value = formatarDataChave(cicloAtualCarreg.fim);
            } else if (tipoPeriodoTransp === 'mensal') {
                const cicloAtualTransp = obterIntervaloMensalVigente(hoje, diaCorte1, diaCorte2);
                const elIniT = document.getElementById('dataInicioTransp');
                const elFimT = document.getElementById('dataFimTransp');
                if (elIniT) elIniT.value = formatarDataChave(cicloAtualTransp.inicio);
                if (elFimT) elFimT.value = formatarDataChave(cicloAtualTransp.fim);
            }
        }
    }

    function aplicarDatasNosInputs(valorSelect) {
        if(!valorSelect) return;
        const partes = valorSelect.split('|');
        const inicioTransp = partes[0];
        const fimTransp = partes[1];
        const inicioCarreg = partes[2] || inicioTransp;
        const fimCarreg = partes[3] || fimTransp;
        
        const elInicioTransp = document.getElementById('dataInicioTransp');
        const elFimTransp = document.getElementById('dataFimTransp');
        const elInicioCarreg = document.getElementById('dataInicioCarreg');
        const elFimCarreg = document.getElementById('dataFimCarreg');

        if(elInicioTransp) elInicioTransp.value = inicioTransp;
        if(elFimTransp) elFimTransp.value = fimTransp;
        if(elInicioCarreg) elInicioCarreg.value = inicioCarreg;
        if(elFimCarreg) elFimCarreg.value = fimCarreg;
    }

    async function carregarMetas() {
        try {
            const client = getSupabaseClient();
            const filialAtual = (typeof currentUser !== 'undefined' && currentUser.filial_id) ? currentUser.filial_id : 'CENTRAL';
            const isFilial6 = String(filialAtual) === '6';
            const padraoTipo = isFilial6 ? 'mensal' : 'quinzenal';
            const padraoDia1 = isFilial6 ? 25 : 5;
            const padraoDia2 = isFilial6 ? 24 : 20;

            tipoPeriodoTransp = padraoTipo;
            tipoPeriodoCarreg = padraoTipo;
            diaCorte1 = padraoDia1;
            diaCorte2 = padraoDia2;
            diaCorteCarreg1 = padraoDia1;
            diaCorteCarreg2 = padraoDia2;
                         
            if (client) {
                const { data } = await client
                    .from('metas_gerenciais')
                    .select('*')
                    .eq('filial_id', filialAtual)
                    .maybeSingle();
                                     
                if (data) {
                    metaTransporteDiaria = parseFloat(data.meta_diaria_transporte || 0);
                    metaCarregamentoDiaria = parseFloat(data.meta_diaria_carregamento || 0);
                    tipoPeriodoTransp = data.tipo_periodo_transp || padraoTipo;
                    tipoPeriodoCarreg = data.tipo_periodo_carreg || padraoTipo;
                    diaCorte1 = parseInt(data.dia_fechamento_1) || padraoDia1;
                    diaCorte2 = parseInt(data.dia_fechamento_2) || padraoDia2;
                    diaCorteCarreg1 = parseInt(data.dia_fechamento_carreg_1) || diaCorte1;
                    diaCorteCarreg2 = parseInt(data.dia_fechamento_carreg_2) || diaCorte2;
                    return;
                }
            }
                         
            const metasSalvas = JSON.parse(localStorage.getItem(`metas_gerenciais_${filialAtual}`));
            if (metasSalvas) {
                metaTransporteDiaria = parseFloat(metasSalvas.meta_diaria_transporte || 0);
                metaCarregamentoDiaria = parseFloat(metasSalvas.meta_diaria_carregamento || 0);
                tipoPeriodoTransp = metasSalvas.tipo_periodo_transp || padraoTipo;
                tipoPeriodoCarreg = metasSalvas.tipo_periodo_carreg || padraoTipo;
                diaCorte1 = parseInt(metasSalvas.dia_fechamento_1) || padraoDia1;
                diaCorte2 = parseInt(metasSalvas.dia_fechamento_2) || padraoDia2;
                diaCorteCarreg1 = parseInt(metasSalvas.dia_fechamento_carreg_1) || diaCorte1;
                diaCorteCarreg2 = parseInt(metasSalvas.dia_fechamento_carreg_2) || diaCorte2;
            }
        } catch (error) {
            console.error("[PRODUCAO] Erro ao buscar metas:", error);
        }
    }

    async function buscarTarifadorAtivo() {
        const client = getSupabaseClient();
        const displayNome = document.getElementById('nomeTarifadorDisplay');
        const badge = document.getElementById('badgeTarifadorAtivo');
                 
        if (!client) return;
                 
        try {
            let query = client
                .from('tarifadores')
                .select('id, nome, preco_carregamento, data_importacao, data_inicio, data_fim, ativo, filial_id, operacao')
                .order('ativo', { ascending: false })
                .order('data_inicio', { ascending: false })
                .order('data_importacao', { ascending: false });
            if (typeof window.aplicarFiltroFilial === 'function') query = window.aplicarFiltroFilial(query);
                         
            const { data, error } = await query;
            if (error) throw error;
                         
            if (data && data.length > 0) {
                // Carrega os detalhes em paralelo (muito mais rápido que sequencial)
                const detalhes = await Promise.all(
                    data.map(item =>
                        client
                            .from('tarifadores')
                            .select('dados')
                            .eq('id', item.id)
                            .single()
                    )
                );

                for (let i = 0; i < data.length; i++) {
                    const resDet = detalhes[i];
                    data[i].dados = (!resDet.error && resDet.data && Array.isArray(resDet.data.dados)) ? resDet.data.dados : [];
                    indexarTabelaTarifador(data[i]);
                }

                tarifadoresTodosLista = data;
                tarifadoresAtivosLista = data.filter(t => t.ativo === true);
                tarifadorAtivoGlobal = tarifadoresAtivosLista[0] || tarifadoresTodosLista[0];
                tarifaCache.clear();

                const precoCarreg = parseFloat(tarifadorAtivoGlobal.preco_carregamento) || 0;
                const qtdAtivas = tarifadoresAtivosLista.length;
                const qtdHist = tarifadoresTodosLista.length - qtdAtivas;

                let resumoBadge = '';
                if (qtdAtivas > 1) {
                    resumoBadge = `${tarifadorAtivoGlobal.nome.split(' - ')[0]} (${qtdAtivas} ativas${qtdHist > 0 ? ` + ${qtdHist} hist.` : ''})`;
                } else {
                    resumoBadge = `${tarifadorAtivoGlobal.nome}${qtdHist > 0 ? ` (+${qtdHist} hist.)` : ''}`;
                }
                                 
                if(displayNome) displayNome.innerText = `${resumoBadge} | Carreg: R$ ${precoCarreg.toFixed(2)}`;
                if(badge) {
                    badge.classList.remove('bg-indigo-600/20', 'text-indigo-400', 'border-indigo-500/50', 'bg-rose-600/20', 'text-rose-400', 'border-rose-500/50');
                    badge.classList.add('bg-emerald-600/20', 'text-emerald-400', 'border-emerald-500/50');
                }
            } else {
                tarifadoresTodosLista = [];
                tarifadoresAtivosLista = [];
                tarifadorAtivoGlobal = null;
                tarifaCache.clear();
                if(displayNome) displayNome.innerText = "Nenhum Tarifador Ativo";
                if(badge) {
                    badge.classList.remove('bg-indigo-600/20', 'text-indigo-400', 'border-indigo-500/50', 'bg-emerald-600/20', 'text-emerald-400', 'border-emerald-500/50');
                    badge.classList.add('bg-rose-600/20', 'text-rose-400', 'border-rose-500/50');
                }
            }
        } catch(err) {
            console.error("[PRODUCAO] Erro ao buscar tarifador:", err);
        }
    }

    async function carregarGruasProprias() {
        const client = getSupabaseClient();
        if (!client) return;
        try {
            const { data: gruasData } = await client.from('config_gruas').select('codigos, tipo_frente, ordem, frente');
            gruasPropriasCache = new Map();
            if (gruasData) {
                gruasData.forEach(g => {
                    const tipo = String(g.tipo_frente || '').toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
                    if (tipo.includes('PROPRIA') && g.codigos) {
                        g.codigos.split(',').forEach(c => {
                            const cod = c.trim().toUpperCase().replace(/[-\s]/g, '');
                            if (cod && cod !== 'OUTRAS' && cod !== 'OUTROS' && cod !== '0') {
                                gruasPropriasCache.set(cod, {
                                    ordem: g.ordem || 'CX',
                                    frente: g.frente || 'FRENTE DESCONHECIDA',
                                    tipo_frente: g.tipo_frente
                                });
                            }
                        });
                    }
                });
            }
        } catch (e) {
            console.error("[PRODUCAO] Erro ao carregar gruas:", e);
        }
    }

    function tabelaVigenteNaData(t, dataKey) {
        if (!dataKey) return true;
        const ini = t.data_inicio
            ? String(t.data_inicio).slice(0, 10)
            : (t.data_importacao ? String(t.data_importacao).slice(0, 10) : '1900-01-01');
        const fim = t.data_fim ? String(t.data_fim).slice(0, 10) : '9999-12-31';
        return dataKey >= ini && dataKey <= fim;
    }

    function ordenarMaisRecente(lista) {
        return [...lista].sort((a, b) => {
            const iniA = a.data_inicio ? String(a.data_inicio).slice(0, 10) : (a.data_importacao ? String(a.data_importacao).slice(0, 10) : '');
            const iniB = b.data_inicio ? String(b.data_inicio).slice(0, 10) : (b.data_importacao ? String(b.data_importacao).slice(0, 10) : '');
            if (iniB !== iniA) return iniB.localeCompare(iniA);
            return (b.ativo ? 1 : 0) - (a.ativo ? 1 : 0);
        });
    }

    function selecionarNaLista(listaBase, tipoConjunto = '', operacao = '') {
        if (!listaBase || listaBase.length === 0) return null;

        const tipoStr = String(tipoConjunto || '').toUpperCase();
        const opStr = String(operacao || '').trim().toUpperCase();
        const filialAtual = (cacheFilialId !== undefined && cacheFilialId !== null)
            ? String(cacheFilialId)
            : (window.currentUser && window.currentUser.filial_id ? String(window.currentUser.filial_id) : null);

        let termoBusca = '';
        if (tipoStr.includes('BI') || tipoStr.includes('BTSD')) termoBusca = 'BITREM';
        else if (tipoStr.includes('TRI') || tipoStr.includes('TTSD')) termoBusca = 'TRITREM';

        const ordenada = ordenarMaisRecente(listaBase);

        if (filialAtual === '6') {
            const opAlvo = opStr === 'MG' ? 'MG' : 'BA';
            const termoF6 = opAlvo === 'BA' ? 'TRITREM' : (termoBusca || 'TRITREM');

            const matchOperacao = (t) => {
                const tOp = t.operacao ? String(t.operacao).trim().toUpperCase() : '';
                if (tOp) return tOp === opAlvo;
                const nomeUp = String(t.nome || '').toUpperCase();
                if (opAlvo === 'MG') return nomeUp.includes('[OP MG]') || nomeUp.includes(' MG');
                return nomeUp.includes('[OP BA]') || nomeUp.includes(' BA') || !nomeUp.includes('MG');
            };

            const matchVeiculo = (t) => {
                const nomeUp = String(t.nome || '').toUpperCase();
                if (termoF6 === 'BITREM') return nomeUp.includes('BITREM') || nomeUp.includes('BI-TREM');
                return nomeUp.includes('TRITREM') || nomeUp.includes('TRI-TREM');
            };

            let alvo = ordenada.find(t => String(t.filial_id) === '6' && matchOperacao(t) && matchVeiculo(t));
            if (!alvo) alvo = ordenada.find(t => matchOperacao(t) && matchVeiculo(t));
            if (!alvo) alvo = ordenada.find(t => String(t.filial_id) === '6' && matchOperacao(t));
            if (alvo) return alvo;
        }

        if (termoBusca) {
            let alvo = ordenada.find(t =>
                String(t.nome || '').toUpperCase().includes(termoBusca) &&
                (filialAtual === null || String(t.filial_id) === filialAtual)
            );
            if (!alvo) {
                alvo = ordenada.find(t => String(t.nome || '').toUpperCase().includes(termoBusca));
            }
            if (alvo) return alvo;
        }

        if (filialAtual !== null) {
            const daFilial = ordenada.find(t => String(t.filial_id) === filialAtual);
            if (daFilial) return daFilial;
        }

        return ordenada[0];
    }

    function selecionarTabelaTarifador(tipoConjunto = '', operacao = '', dataViagemKey = '') {
        if (!tarifadoresTodosLista || tarifadoresTodosLista.length === 0) return tarifadorAtivoGlobal;

        if (dataViagemKey) {
            const vigentesNaData = tarifadoresTodosLista.filter(t => tabelaVigenteNaData(t, dataViagemKey));
            if (vigentesNaData.length > 0) {
                const encontrada = selecionarNaLista(vigentesNaData, tipoConjunto, operacao);
                if (encontrada) return encontrada;
            }
        }

        if (tarifadoresAtivosLista.length > 0) {
            const ativa = selecionarNaLista(tarifadoresAtivosLista, tipoConjunto, operacao);
            if (ativa) return ativa;
        }

        return selecionarNaLista(tarifadoresTodosLista, tipoConjunto, operacao) || tarifadorAtivoGlobal;
    }

    async function mapearFazendasUPs() {
        const client = getSupabaseClient();
        if(!client) return;
        dicionarioUpFazenda = {}; 

        try {
            const [resFaz, resUps] = await Promise.all([
                client.from('monitoramento_fazendas').select('id, nome'),
                client.from('monitoramento_ups').select('codigo, fazenda_id')
            ]);
            const mapFaz = {};
            if (resFaz.data) {
                resFaz.data.forEach(f => mapFaz[f.id] = f.nome);
            }
            if (resUps.data) {
                resUps.data.forEach(u => {
                    const codUp = String(u.codigo).trim().toUpperCase();
                    if (u.fazenda_id && mapFaz[u.fazenda_id]) {
                        dicionarioUpFazenda[codUp] = mapFaz[u.fazenda_id];
                    }
                });
            }
        } catch (e) {
            console.error("Erro ao mapear UPs e Fazendas:", e);
        }
    }

    function popularDropdownTransportadoras(dados = []) {
        try {
            const select = document.getElementById('filtroTransportadora');
            if(!select) return;
                         
            const transpSet = new Set();
            dados.forEach(d => {
                const tName = d.transportadora;
                if (tName && tName !== '-' && tName !== 'N/A') transpSet.add(tName);
            });
                         
            const currentVal = select.value;
            let opsHtml = '<option value="">Todas Transportadoras</option>';
            opsHtml += '<option value="SOMENTE_SERRANA">  NOSSOS CAMINHÕES (Serrana)</option>';
            opsHtml += '<option value="SOMENTE_TERCEIROS">  CAMINHÕES TERCEIROS</option>';
                         
            Array.from(transpSet).sort().forEach(t => { opsHtml += `<option value="${t}">${t}</option>`; });
            select.innerHTML = opsHtml;
            if(currentVal) select.value = currentVal;
        } catch(e) {}
    }

    // Cálculo de tarifa otimizado usando índices pré-construídos
    function calcularTarifaTransporte(asfalto, terra, distanciaTotalDb = 0, tipoConjunto = '', operacao = '', dataViagemKey = '') {
        const tabelaAlvo = selecionarTabelaTarifador(tipoConjunto, operacao, dataViagemKey);
        if (!tabelaAlvo || !Array.isArray(tabelaAlvo.dados) || tabelaAlvo.dados.length === 0) return 0;

        if (!tabelaAlvo._indexada) indexarTabelaTarifador(tabelaAlvo);

        let asfaltoVal = typeof asfalto === 'number' ? asfalto : (parseFloat(String(asfalto).replace(',','.')) || 0);
        let terraVal = typeof terra === 'number' ? terra : (parseFloat(String(terra).replace(',','.')) || 0);
        let distTotalDbVal = typeof distanciaTotalDb === 'number' ? distanciaTotalDb : (parseFloat(String(distanciaTotalDb).replace(',','.')) || 0);

        const chaveCache = `${tabelaAlvo.id}_${asfaltoVal}_${terraVal}_${distTotalDbVal}`;
        if (tarifaCache.has(chaveCache)) return tarifaCache.get(chaveCache);

        let resultado = 0;

        if (tabelaAlvo._isRaio) {
            const distanciaTotal = (asfaltoVal + terraVal) > 0 ? (asfaltoVal + terraVal) : distTotalDbVal;
            const distArredondada = Math.round(distanciaTotal * 100) / 100;
            const faixas = tabelaAlvo._faixasRaio || [];

            let tarifaEncontrada = faixas.find(f => distArredondada >= f.rIni && distArredondada <= f.rFim);
            if (!tarifaEncontrada && faixas.length > 0) {
                tarifaEncontrada = faixas.find(f => f.rFim >= distArredondada) || faixas[faixas.length - 1];
            }
            resultado = tarifaEncontrada ? tarifaEncontrada.tarifa : 0;
        } else {
            const asfaltoLimites = tabelaAlvo._asfaltoLimites || [];
            const asfaltoLimitesDesc = tabelaAlvo._asfaltoLimitesDesc || [];
            const terraLimites = tabelaAlvo._terraLimites || [];
            const nomeTabela = String(tabelaAlvo.nome || '').toUpperCase();

            const isLencois = (cacheFilialId === 5) ||
                              (window.currentUser && parseInt(window.currentUser.filial_id, 10) === 5) ||
                              nomeTabela.includes('LENÇÓIS') ||
                              nomeTabela.includes('LENCOIS');

            let asfaltoFaixa = isLencois
                ? asfaltoLimitesDesc.find(limite => asfaltoVal >= limite)
                : asfaltoLimites.find(limite => asfaltoVal <= limite);

            let terraFaixa = terraLimites.find(limite => terraVal <= limite);

            if (asfaltoFaixa === undefined && asfaltoLimites.length > 0) {
                asfaltoFaixa = isLencois ? asfaltoLimites[0] : asfaltoLimites[asfaltoLimites.length - 1];
            }
            if (terraFaixa === undefined && terraLimites.length > 0) {
                terraFaixa = terraLimites[terraLimites.length - 1];
            }

            resultado = (tabelaAlvo._mapaTarifa && tabelaAlvo._mapaTarifa.get(`${asfaltoFaixa}_${terraFaixa}`)) || 0;
        }

        tarifaCache.set(chaveCache, resultado);
        return resultado;
    }

    function obterPrecoCarregamentoViagem(tipoConjunto = '', operacao = '', dataViagemKey = '') {
        const tabelaAlvo = selecionarTabelaTarifador(tipoConjunto, operacao, dataViagemKey);
        if (tabelaAlvo && tabelaAlvo.preco_carregamento !== undefined && tabelaAlvo.preco_carregamento !== null) {
            return parseFloat(tabelaAlvo.preco_carregamento) || 0;
        }
        return parseFloat(tarifadorAtivoGlobal?.preco_carregamento) || 0;
    }

    async function carregarDadosDoServidor(minTime, maxTime) {
        const client = getSupabaseClient();
        const filialQuery = (window.currentUser && window.currentUser.filial_id !== undefined && window.currentUser.filial_id !== null) 
                            ? parseInt(window.currentUser.filial_id, 10) 
                            : null;

        if (
            dadosHistoricoGlobal.length > 0 &&
            cacheFilialId === filialQuery &&
            cacheJanelaMin !== null &&
            cacheJanelaMax !== null &&
            minTime >= cacheJanelaMin &&
            maxTime <= cacheJanelaMax
        ) {
            return false; // Já está em cache, não precisou ir ao banco
        }

        // Margem reduzida e segura para não baixar meses desnecessários
        let minBusca = new Date(minTime);
        minBusca.setDate(minBusca.getDate() - 10);
        let maxBusca = new Date(maxTime);
        maxBusca.setDate(maxBusca.getDate() + 10);

        let strMinISO = minBusca.toISOString().split('T')[0] + 'T00:00:00';
        let strMaxISO = maxBusca.toISOString().split('T')[0] + 'T23:59:59';

        let queryCount = client.from('historico_viagens').select('*', { count: 'exact', head: true })
            .gte('created_at', strMinISO).lte('created_at', strMaxISO);
        if (typeof window.aplicarFiltroLocal === 'function') queryCount = window.aplicarFiltroLocal(queryCount);
        else if (filialQuery !== null) queryCount = queryCount.eq('filial_id', filialQuery);

        const { count, error: countErr } = await queryCount;
        if (countErr) throw countErr;

        let dadosBrutos = [];
        if (count > 0) {
            const step = 1000;
            const promises = [];
            for (let from = 0; from < count; from += step) {
                let q = client.from('historico_viagens')
                    .select('id, movimento, nota_fiscal, transportadora, fornecedor, operacao, placa, tipo_conjunto, pesoLiquido, volumeReal, distanciaAsfalto, distanciaTerra, distancia_total, grua, created_at, dtFimDescarFabrica, dataDaBaseExcel, up, valor_cte')
                    .gte('created_at', strMinISO)
                    .lte('created_at', strMaxISO)
                    .range(from, from + step - 1);
                if (typeof window.aplicarFiltroLocal === 'function') q = window.aplicarFiltroLocal(q);
                else if (filialQuery !== null) q = q.eq('filial_id', filialQuery);
                promises.push(q);
            }
            const responses = await Promise.all(promises);
            responses.forEach(res => {
                if (res.data) dadosBrutos = dadosBrutos.concat(res.data);
            });
        }

        const isFilial6 = filialQuery === 6;

        dadosHistoricoGlobal = dadosBrutos.map(r => {
            const dtFim = r.dtFimDescarFabrica && String(r.dtFimDescarFabrica).trim() !== '' && String(r.dtFimDescarFabrica).trim() !== '-' ? r.dtFimDescarFabrica : null;
            const dtBase = r.dataDaBaseExcel && String(r.dataDaBaseExcel).trim() !== '' && String(r.dataDaBaseExcel).trim() !== '-' ? r.dataDaBaseExcel : null;
            const dStr = dtFim || dtBase || r.created_at;
            const dInfo = getFastDateInfo(dStr);
            const tr = (r.transportadora || 'N/A').trim().toUpperCase();
            const isSerrana = tr.includes('SERRANALOG') || tr.includes('SERRANA LOG') || tr.includes('SERRANA');
            const gruaStr = (r.grua || '').trim().toUpperCase();
            const infoGrua = getInfoGruaSerrana(gruaStr);
            const operacaoViagem = isFilial6 ? identificarOperacaoFilial6(r) : (r.operacao || '');

            return {
                id: r.id,
                movimento: r.movimento || '',
                nota_fiscal: r.nota_fiscal || '',
                dataViagem: dStr,
                _ts: dInfo.ts,
                _keyData: dInfo.key,
                placa: (r.placa || 'N/A').trim().toUpperCase(),
                tipoConjunto: (r.tipo_conjunto || '').trim().toUpperCase(),
                operacao: operacaoViagem,
                transportadora: tr,
                _isSerrana: isSerrana,
                grua: gruaStr,
                _infoGrua: infoGrua,
                _isNossaGrua: !!infoGrua,
                distanciaAsfalto: toNumber(r.distanciaAsfalto),
                distanciaTerra: toNumber(r.distanciaTerra),
                distanciaTotal: toNumber(r.distancia_total),
                up: String(r.up || '').trim().toUpperCase(),
                qtdViagens: 1,
                volumeReal: toNumber(r.volumeReal) > 0 ? toNumber(r.volumeReal) : toNumber(r.pesoLiquido),
                valor_cte: toNumber(r.valor_cte)
            };
        });

        cacheJanelaMin = minTime;
        cacheJanelaMax = maxTime;
        cacheFilialId = filialQuery;
        popularDropdownTransportadoras(dadosHistoricoGlobal);
        return true;
    }

    async function processarFiltrosEExibir(forcarRecarga = false) {
        const meuSeqId = ++processamentoSeqId;
        const tStatus = document.getElementById('tabelaStatus');
        let mostrouOverlay = false;

        try {
            if (forcarRecarga) {
                cacheJanelaMin = null;
                cacheJanelaMax = null;
            }
                             
            const elFiltroTransp = document.getElementById('filtroTransportadora');
            const filtroTransp = elFiltroTransp ? elFiltroTransp.value : '';
                             
            const strInicioTransp = document.getElementById('dataInicioTransp')?.value || '';
            const strFimTransp = document.getElementById('dataFimTransp')?.value || '';
            const strInicioCarreg = document.getElementById('dataInicioCarreg')?.value || '';
            const strFimCarreg = document.getElementById('dataFimCarreg')?.value || '';
            
            if (!strInicioTransp || !strFimTransp || !strInicioCarreg || !strFimCarreg) {
                mostrarAlerta("Selecione períodos válidos para Transporte e Carregamento nas datas.", "error");
                return;
            }
                             
            let timeInicioTransp = new Date(strInicioTransp.split('-')[0], parseInt(strInicioTransp.split('-')[1]) - 1, strInicioTransp.split('-')[2]).getTime();
            let timeFimTransp = new Date(strFimTransp.split('-')[0], parseInt(strFimTransp.split('-')[1]) - 1, strFimTransp.split('-')[2], 23, 59, 59).getTime();
            let timeInicioCarreg = new Date(strInicioCarreg.split('-')[0], parseInt(strInicioCarreg.split('-')[1]) - 1, strInicioCarreg.split('-')[2]).getTime();
            let timeFimCarreg = new Date(strFimCarreg.split('-')[0], parseInt(strFimCarreg.split('-')[1]) - 1, strFimCarreg.split('-')[2], 23, 59, 59).getTime();
                             
            let dataHoje = new Date();
            const dataOntem = new Date(dataHoje.getFullYear(), dataHoje.getMonth(), dataHoje.getDate() - 1);
            const d1Key = formatarDataChave(dataOntem);
            const hojeKey = formatarDataChave(dataHoje);

            const minKeyFiltro = strInicioTransp < strInicioCarreg ? strInicioTransp : strInicioCarreg;
            const maxKeyFiltro = strFimTransp > strFimCarreg ? strFimTransp : strFimCarreg;
            const isCicloAtual = (d1Key >= minKeyFiltro && d1Key <= maxKeyFiltro) || (hojeKey >= minKeyFiltro && hojeKey <= maxKeyFiltro);

            let minTime = Math.min(timeInicioTransp, timeInicioCarreg);
            let maxTime = Math.max(timeFimTransp, timeFimCarreg);

            // Só expande a busca até hoje/7 dias atrás se o filtro for do ciclo atual (evita baixar vários meses ao puxar Outubro)
            if (isCicloAtual) {
                let timeSeteDiasAtras = new Date(dataHoje.getFullYear(), dataHoje.getMonth(), dataHoje.getDate() - 7).getTime();
                minTime = Math.min(minTime, timeSeteDiasAtras);
                maxTime = Math.max(maxTime, dataHoje.getTime());
            }

            const filialAtualCheck = (window.currentUser && window.currentUser.filial_id !== undefined && window.currentUser.filial_id !== null)
                ? parseInt(window.currentUser.filial_id, 10)
                : null;
            const precisaBuscarNoBanco = forcarRecarga ||
                dadosHistoricoGlobal.length === 0 ||
                cacheFilialId !== filialAtualCheck ||
                cacheJanelaMin === null ||
                cacheJanelaMax === null ||
                minTime < cacheJanelaMin ||
                maxTime > cacheJanelaMax;

            if (precisaBuscarNoBanco) {
                toggleLoadingOverlay(true, 'Consultando viagens do período...');
                mostrouOverlay = true;
            }

            await carregarDadosDoServidor(minTime, maxTime);

            // Se o usuário trocou o filtro enquanto esta busca rodava, aborta sem piscar valores antigos
            if (meuSeqId !== processamentoSeqId) return;
                             
            let diasNoPeriodoTransp = Math.max(1, Math.ceil(Math.abs(timeFimTransp - timeInicioTransp) / (1000 * 60 * 60 * 24)));
            let diasNoPeriodoCarreg = Math.max(1, Math.ceil(Math.abs(timeFimCarreg - timeInicioCarreg) / (1000 * 60 * 60 * 24)));
                             
            const listaViagensTabela = [];
            const agrupamentoFrente = {};
            const agrupamentoDiario = {};
            dadosFiltradosAtual = [];
                             
            let tTranspViagens = 0, tTranspVol = 0, tTranspRec = 0;
            let tCarregViagens = 0, tCarregVol = 0, tCarregRec = 0;

            const resumoF6 = {
                BA: { recTransp: 0, recCarreg: 0, viagens: 0, vol: 0 },
                MG: { recTransp: 0, recCarreg: 0, viagens: 0, vol: 0, qtdTri: 0, qtdBi: 0 }
            };
            
            for (let i = 0, len = dadosHistoricoGlobal.length; i < len; i++) {
                const registro = dadosHistoricoGlobal[i];
                const trTime = registro._ts;
                if (trTime === 0) continue;

                const isSerranaFull = registro._isSerrana;
                const isNossaGruaFull = registro._isNossaGrua;
                if (!isSerranaFull && !isNossaGruaFull) continue;

                const tr = registro.transportadora;
                if (filtroTransp === 'SOMENTE_SERRANA' && !isSerranaFull) continue;
                if (filtroTransp === 'SOMENTE_TERCEIROS' && isSerranaFull) continue;
                if (filtroTransp !== '' && filtroTransp !== 'SOMENTE_SERRANA' && filtroTransp !== 'SOMENTE_TERCEIROS' && tr !== filtroTransp) continue;

                const inTranspPeriod = trTime >= timeInicioTransp && trTime <= timeFimTransp;
                const inCarregPeriod = trTime >= timeInicioCarreg && trTime <= timeFimCarreg;
                if (!inTranspPeriod && !inCarregPeriod) continue;

                const isSerrana = isSerranaFull && inTranspPeriod;
                const isNossaGrua = isNossaGruaFull && inCarregPeriod;
                if (!isSerrana && !isNossaGrua) continue;

                dadosFiltradosAtual.push(registro);

                const keyData = registro._keyData;
                const pl = registro.placa;
                const infoGrua = registro._infoGrua;
                const v = registro.volumeReal;
                const qtdViagens = registro.qtdViagens;
                const asfalto = registro.distanciaAsfalto;
                const terra = registro.distanciaTerra;
                const distTotalDb = registro.distanciaTotal;
                const tipoConj = registro.tipoConjunto;
                const opViagem = registro.operacao;
                const codUp = registro.up;

                let tarifaTransporte = 0;
                let recTransporte = 0;
                
                if (isSerrana && tarifadorAtivoGlobal) {
                    tarifaTransporte = calcularTarifaTransporte(asfalto, terra, distTotalDb, tipoConj, opViagem, keyData);
                    recTransporte = tarifaTransporte * v;
                } else if (isSerrana) {
                    recTransporte = registro.valor_cte;
                    if (v > 0) tarifaTransporte = recTransporte / v;
                }
                const precoCarregamentoViagem = obterPrecoCarregamentoViagem(tipoConj, opViagem, keyData);
                let recCarregamento = isNossaGrua ? (v * precoCarregamentoViagem) : 0;
                let totalReceitaItem = recTransporte + recCarregamento;
                                     
                if (isSerrana) { tTranspViagens += qtdViagens; tTranspVol += v; tTranspRec += recTransporte; }
                if (isNossaGrua) { tCarregViagens += qtdViagens; tCarregVol += v; tCarregRec += recCarregamento; }

                if (cacheFilialId === 6) {
                    const bucket = opViagem === 'MG' ? resumoF6.MG : resumoF6.BA;
                    bucket.recTransp += recTransporte;
                    bucket.recCarreg += recCarregamento;
                    bucket.viagens += qtdViagens;
                    bucket.vol += v;
                    if (opViagem === 'MG') {
                        if (tipoConj.includes('BI') || tipoConj.includes('BTSD')) bucket.qtdBi += qtdViagens;
                        else bucket.qtdTri += qtdViagens;
                    }
                }
                                     
                let nomeFazendaReal = dicionarioUpFazenda[codUp] ? dicionarioUpFazenda[codUp].toUpperCase() : "";
                
                let nomeCategoria = "DESCONHECIDO";
                if (isSerranaFull && isNossaGruaFull) {
                    let ordem = infoGrua.ordem || 'CX';
                    let frenteNome = infoGrua.frente || 'FRENTE DESCONHECIDA';
                    nomeCategoria = `${ordem}: SERRANA - ${frenteNome}`.toUpperCase();
                } else if (!isSerranaFull && isNossaGruaFull) {
                    let nomeTr = tr.split(' ')[0];
                    nomeCategoria = `${nomeTr}: TRANSP. ${tr}`.toUpperCase();
                } else if (isSerranaFull && !isNossaGruaFull) {
                    if (nomeFazendaReal) {
                        nomeCategoria = `TRANSP SERRANA - FAZ. ${nomeFazendaReal}`.toUpperCase();
                    } else {
                        nomeCategoria = `OUTRAS FRENTES: NOSSOS CAMINHÕES`;
                    }
                }
                if (cacheFilialId === 6 && opViagem) {
                    nomeCategoria = `[OP ${opViagem}] ${nomeCategoria}`;
                }
                                     
                const chaveFrente = `${nomeCategoria}_${opViagem}_${asfalto}_${terra}_${distTotalDb}_${tipoConj}_${tarifaTransporte.toFixed(4)}`;
                let itemFrente = agrupamentoFrente[chaveFrente];
                if (!itemFrente) {
                    itemFrente = { categoria: nomeCategoria, asfalto: asfalto, terra: terra, tarifa: tarifaTransporte, viagens: 0, volume: 0, receita: 0, ups: [codUp] };
                    agrupamentoFrente[chaveFrente] = itemFrente;
                }
                itemFrente.viagens += qtdViagens;
                itemFrente.volume += v;
                itemFrente.receita += totalReceitaItem;
                if (!itemFrente.ups.includes(codUp)) itemFrente.ups.push(codUp);
                                     
                listaViagensTabela.push({
                    placa: pl,
                    dataViagem: registro.dataViagem,
                    _ts: trTime,
                    transp: tr,
                    operacao: opViagem,
                    isSerrana: isSerrana,
                    isNossaGrua: isNossaGrua,
                    asfalto: asfalto,
                    terra: terra,
                    distanciaTotal: distTotalDb,
                    tipoConjunto: tipoConj,
                    tarifa: tarifaTransporte,
                    viagens: qtdViagens,
                    volume: v,
                    recTransp: recTransporte,
                    recCarreg: recCarregamento
                });
                                     
                let itemDia = agrupamentoDiario[keyData];
                if (!itemDia) {
                    itemDia = { volTransp: 0, recTransp: 0, volCarreg: 0, recCarreg: 0 };
                    agrupamentoDiario[keyData] = itemDia;
                }
                if (isSerrana) { itemDia.volTransp += v; itemDia.recTransp += recTransporte; }
                if (isNossaGrua) { itemDia.volCarreg += v; itemDia.recCarreg += recCarregamento; }
            }
                             
            dadosAgrupadosAtual = listaViagensTabela.sort((a, b) => {
                if (a.placa === b.placa) return b._ts - a._ts; 
                return a.placa.localeCompare(b.placa); 
            });
            dadosFrentesAtual = Object.values(agrupamentoFrente).sort((a, b) => b.volume - a.volume);
            agrupamentoDiarioGlobal = agrupamentoDiario;
                             
            const formatMoney = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

            const painelF6 = document.getElementById('painelFaturamentoFilial6');
            if (painelF6) {
                if (cacheFilialId === 6) {
                    painelF6.classList.remove('hidden');
                    painelF6.classList.add('grid');

                    const totBA = resumoF6.BA.recTransp + resumoF6.BA.recCarreg;
                    const totMG = resumoF6.MG.recTransp + resumoF6.MG.recCarreg;
                    const totGeralF6 = totBA + totMG;
                    const shareBA = totGeralF6 > 0 ? (totBA / totGeralF6) * 100 : 0;
                    const shareMG = totGeralF6 > 0 ? (totMG / totGeralF6) * 100 : 0;

                    document.getElementById('f6_fat_ba_share').innerText = `${shareBA.toFixed(1)}% do total`;
                    document.getElementById('f6_fat_ba_total').innerText = formatMoney(totBA);
                    document.getElementById('f6_fat_ba_transp').innerText = formatMoney(resumoF6.BA.recTransp);
                    document.getElementById('f6_fat_ba_carreg').innerText = formatMoney(resumoF6.BA.recCarreg);
                    document.getElementById('f6_fat_ba_viagens').innerText = resumoF6.BA.viagens.toLocaleString('pt-BR');
                    document.getElementById('f6_fat_ba_vol').innerText = resumoF6.BA.vol.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m³';

                    document.getElementById('f6_fat_mg_share').innerText = `${shareMG.toFixed(1)}% do total`;
                    document.getElementById('f6_fat_mg_total').innerText = formatMoney(totMG);
                    document.getElementById('f6_fat_mg_transp').innerText = formatMoney(resumoF6.MG.recTransp);
                    document.getElementById('f6_fat_mg_carreg').innerText = formatMoney(resumoF6.MG.recCarreg);
                    document.getElementById('f6_fat_mg_viagens').innerText = resumoF6.MG.viagens.toLocaleString('pt-BR');
                    document.getElementById('f6_fat_mg_mix').innerText = `(Tri: ${resumoF6.MG.qtdTri} | Bi: ${resumoF6.MG.qtdBi})`;
                    document.getElementById('f6_fat_mg_vol').innerText = resumoF6.MG.vol.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m³';

                    document.getElementById('f6_fat_tot_total').innerText = formatMoney(totGeralF6);
                    document.getElementById('f6_fat_tot_transp').innerText = formatMoney(resumoF6.BA.recTransp + resumoF6.MG.recTransp);
                    document.getElementById('f6_fat_tot_carreg').innerText = formatMoney(resumoF6.BA.recCarreg + resumoF6.MG.recCarreg);
                    document.getElementById('f6_fat_tot_viagens').innerText = (resumoF6.BA.viagens + resumoF6.MG.viagens).toLocaleString('pt-BR');
                    document.getElementById('f6_fat_tot_vol').innerText = (resumoF6.BA.vol + resumoF6.MG.vol).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m³';
                } else {
                    painelF6.classList.add('hidden');
                    painelF6.classList.remove('grid');
                }
            }
                             
            const d1DentroTransp = d1Key >= strInicioTransp && d1Key <= strFimTransp;
            const d1DentroCarreg = d1Key >= strInicioCarreg && d1Key <= strFimCarreg;

            const hojeTransporte = (d1DentroTransp && agrupamentoDiario[d1Key]) ? agrupamentoDiario[d1Key].recTransp : 0;
            const hojeCarregamento = (d1DentroCarreg && agrupamentoDiario[d1Key]) ? agrupamentoDiario[d1Key].recCarreg : 0;
                             
            const metaPeriodoTransporte = metaTransporteDiaria * diasNoPeriodoTransp;
            const metaPeriodoCarregamento = metaCarregamentoDiaria * diasNoPeriodoCarreg;
            
            let dataHojeFim = new Date();
            dataHojeFim.setHours(23, 59, 59, 999);
            let timeHoje = dataHojeFim.getTime();
            
            let diasDecorridosTransp = timeInicioTransp > timeHoje ? 0 : Math.max(1, Math.ceil((Math.min(timeFimTransp, timeHoje) - timeInicioTransp) / (1000 * 60 * 60 * 24)));
            let diasDecorridosCarreg = timeInicioCarreg > timeHoje ? 0 : Math.max(1, Math.ceil((Math.min(timeFimCarreg, timeHoje) - timeInicioCarreg) / (1000 * 60 * 60 * 24)));
            
            diasDecorridosTransp = Math.min(diasDecorridosTransp, diasNoPeriodoTransp);
            diasDecorridosCarreg = Math.min(diasDecorridosCarreg, diasNoPeriodoCarreg);
            
            const metaAteHojeTransporte = metaTransporteDiaria * diasDecorridosTransp;
            const metaAteHojeCarregamento = metaCarregamentoDiaria * diasDecorridosCarreg;

            const percTransPeriodo = metaAteHojeTransporte > 0 ? ((tTranspRec / metaAteHojeTransporte) * 100) : 0;
            const percCarrPeriodo = metaAteHojeCarregamento > 0 ? ((tCarregRec / metaAteHojeCarregamento) * 100) : 0;
            
            const percTransHoje = metaTransporteDiaria > 0 ? ((hojeTransporte / metaTransporteDiaria) * 100) : 0;
            const percCarrHoje = metaCarregamentoDiaria > 0 ? ((hojeCarregamento / metaCarregamentoDiaria) * 100) : 0;
                             
            document.getElementById('valTranspReceita').innerText = formatMoney(tTranspRec);
            document.getElementById('valCarregReceita').innerText = formatMoney(tCarregRec);
            
            document.getElementById('desc-transporte-periodo').innerText = `Meta Atual (${diasDecorridosTransp}d): ${formatMoney(metaAteHojeTransporte)} | Total (${diasNoPeriodoTransp}d): ${formatMoney(metaPeriodoTransporte)}`;
            document.getElementById('desc-carregamento-periodo').innerText = `Meta Atual (${diasDecorridosCarreg}d): ${formatMoney(metaAteHojeCarregamento)} | Total (${diasNoPeriodoCarreg}d): ${formatMoney(metaPeriodoCarregamento)}`;

            if (d1DentroTransp) {
                document.getElementById('kpi-transporte-hoje').innerText = formatMoney(hojeTransporte);
                document.getElementById('desc-transporte-hoje').innerText = `Meta Diária: ${formatMoney(metaTransporteDiaria)}`;
                aplicarBadge('badge-transporte-hoje', percTransHoje);
            } else {
                document.getElementById('kpi-transporte-hoje').innerText = '—';
                document.getElementById('desc-transporte-hoje').innerText = 'Fora do período (D-1)';
                const elBadgeT = document.getElementById('badge-transporte-hoje');
                if (elBadgeT) {
                    elBadgeT.innerText = '—';
                    elBadgeT.className = 'px-2 py-1 text-[11px] font-bold rounded shadow-sm border bg-slate-700/60 text-slate-400 border-slate-600/50';
                }
            }

            if (d1DentroCarreg) {
                document.getElementById('kpi-carregamento-hoje').innerText = formatMoney(hojeCarregamento);
                document.getElementById('desc-carregamento-hoje').innerText = `Meta Diária: ${formatMoney(metaCarregamentoDiaria)}`;
                aplicarBadge('badge-carregamento-hoje', percCarrHoje);
            } else {
                document.getElementById('kpi-carregamento-hoje').innerText = '—';
                document.getElementById('desc-carregamento-hoje').innerText = 'Fora do período (D-1)';
                const elBadgeC = document.getElementById('badge-carregamento-hoje');
                if (elBadgeC) {
                    elBadgeC.innerText = '—';
                    elBadgeC.className = 'px-2 py-1 text-[11px] font-bold rounded shadow-sm border bg-slate-700/60 text-slate-400 border-slate-600/50';
                }
            }
                             
            aplicarBadge('badge-transporte-periodo', percTransPeriodo);
            aplicarBadge('badge-carregamento-periodo', percCarrPeriodo);
                             
            document.getElementById('valTranspViagens').innerText = tTranspViagens.toLocaleString('pt-BR');
            document.getElementById('valTranspVolume').innerText = tTranspVol.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m³';
            document.getElementById('valCarregViagens').innerText = tCarregViagens.toLocaleString('pt-BR');
            document.getElementById('valCarregVolume').innerText = tCarregVol.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m³';
            document.getElementById('valTotalReceita').innerText = formatMoney(tTranspRec + tCarregRec);
                             
            const dadosEvolucao = [];
            const minTimeEvo = Math.min(timeInicioTransp, timeInicioCarreg);
            const maxTimeEvo = Math.max(timeFimTransp, timeFimCarreg);
            let dataCorrente = new Date(minTimeEvo);
            const dataLimite = new Date(maxTimeEvo);
                             
            while(dataCorrente <= dataLimite) {
                const k = formatarDataChave(dataCorrente);
                const label = `${String(dataCorrente.getDate()).padStart(2, '0')}/${String(dataCorrente.getMonth() + 1).padStart(2, '0')}`;
                                     
                if (agrupamentoDiario[k]) {
                    dadosEvolucao.push({ 
                        label: label, 
                        recTransp: agrupamentoDiario[k].recTransp, 
                        recCarreg: agrupamentoDiario[k].recCarreg, 
                        volTransp: agrupamentoDiario[k].volTransp, 
                        volCarreg: agrupamentoDiario[k].volCarreg 
                    });
                } else {
                    dadosEvolucao.push({ label: label, recTransp: 0, recCarreg: 0, volTransp: 0, volCarreg: 0 });
                }
                dataCorrente.setDate(dataCorrente.getDate() + 1);
            }

            const fmtKeyCurto = (k) => {
                if (!k || !k.includes('-')) return '';
                const p = k.split('-');
                return `${p[2]}/${p[1]}`;
            };
            const periodoLabel = `${fmtKeyCurto(minKeyFiltro)} a ${fmtKeyCurto(maxKeyFiltro)}`;
                             
            desenharGraficosEvolucao(dadosEvolucao);
            desenharGrafico7DiasFixo(dadosEvolucao, isCicloAtual, periodoLabel);
                             
            tabelaRenderLimite = TABELA_LOTE_TAMANHO;
            renderizarTabela(dadosAgrupadosAtual, true);
                             
            if(tStatus) tStatus.innerText = `${dadosAgrupadosAtual.length.toLocaleString('pt-BR')} viagens individuais`;
                         
        } catch (errInterface) {
            if (meuSeqId !== processamentoSeqId) return;
            console.error("[PRODUCAO] Erro Crítico na montagem da tela:", errInterface);
            mostrarAlerta("Ocorreu um erro ao processar os dados financeiros.", "error");
            
            const tbody = document.getElementById('tbodyProducaoFrota');
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="10" class="text-center p-8 text-red-400 font-bold"><i class="fas fa-exclamation-triangle mr-2"></i> Erro ao processar os dados do período selecionado. Verifique a conexão ou tente um período diferente.</td></tr>`;
            }
            if (tStatus) tStatus.innerText = "Falha no processamento.";
        } finally {
            if (meuSeqId === processamentoSeqId) {
                toggleLoadingOverlay(false);
            } else if (mostrouOverlay) {
                // Outra requisição mais nova já assumiu o controle do overlay
            }
        }
    }

    function aplicarBadge(id, percent) {
        const el = document.getElementById(id);
        if (!el) return;
        el.innerText = percent.toFixed(1) + '%';
        el.className = 'px-2 py-1 text-[11px] font-bold rounded shadow-sm border ';
        if (percent >= 100) el.classList.add('bg-emerald-500/20', 'text-emerald-400', 'border-emerald-500/50');
        else if (percent >= 80) el.classList.add('bg-yellow-500/20', 'text-yellow-400', 'border-yellow-500/50');
        else el.classList.add('bg-red-500/20', 'text-red-400', 'border-red-500/50');
    }

    function desenharGraficosEvolucao(dadosEvolucao) {
        if(!dadosEvolucao || dadosEvolucao.length === 0) return;
                 
        try {
            const labels = dadosEvolucao.map(d => d.label);
            const recTranspArr = dadosEvolucao.map(d => d.recTransp);
            const metaTranspArr = dadosEvolucao.map(d => metaTransporteDiaria);
            const recCarregArr = dadosEvolucao.map(d => d.recCarreg);
            const metaCarregArr = dadosEvolucao.map(d => metaCarregamentoDiaria);
            const volTranspArr = dadosEvolucao.map(d => d.volTransp);
            const volCarregArr = dadosEvolucao.map(d => d.volCarreg);
                         
            const domTransporte = document.getElementById('chartTransporteEvolucao');
            if (domTransporte) {
                chartTransporteEvoObj = obterInstanciaECharts(domTransporte, chartTransporteEvoObj);
                chartTransporteEvoObj.setOption({
                    animation: false,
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
                                let valFormatado = p.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                                html += `${p.marker} ${p.seriesName}: <b style="color: #fff">${valFormatado}</b><br/>`;
                                                                 
                                if (p.seriesName.includes('Realizado')) {
                                    let perc = metaTransporteDiaria > 0 ? ((p.value / metaTransporteDiaria) * 100).toFixed(1) : 0;
                                    let corPerc = perc >= 100 ? '#34d399' : (perc >= 80 ? '#fbbf24' : '#f87171');
                                    html += `<div style="margin-left: 14px; font-size: 11.5px; color: ${corPerc}; margin-bottom: 3px; margin-top: 1px;">  Atingido no Dia: <b>${perc}%</b></div>`;
                                }
                            });
                            return html;
                        }
                    },
                    grid: { top: 25, right: '3%', bottom: '5%', left: '4%', containLabel: true },
                    xAxis: { type: 'category', data: labels, axisLabel: { color: '#94a3b8', fontSize: 11, margin: 15 }, axisLine: { lineStyle: { color: '#334155' } } },
                    yAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 11, formatter: (v) => v >= 1000 ? (v/1000)+'k' : v }, splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } } },
                    series: [
                        { 
                            name: `Realizado (Transporte)`, 
                            type: 'bar', 
                            data: recTranspArr, 
                            barMaxWidth: 50, 
                            label: {
                                show: true,
                                position: 'top',
                                distance: 5,
                                formatter: function(params) {
                                    if (params.value === 0) return '';
                                    if (params.value >= 1000) return (params.value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'k';
                                    return params.value.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
                                },
                                color: '#94a3b8',
                                fontSize: 10,
                                fontWeight: 'bold'
                            },
                            itemStyle: { 
                                color: function(params) {
                                    if (params.value >= metaTransporteDiaria && metaTransporteDiaria > 0) {
                                        return new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: '#34d399' }, { offset: 1, color: '#059669' }]);
                                    }
                                    return new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: '#38bdf8' }, { offset: 1, color: '#0284c7' }]);
                                }, 
                                borderRadius: [4, 4, 0, 0] 
                            } 
                        },
                        { name: 'Meta Diária', type: 'line', data: metaTranspArr, symbol: 'none', lineStyle: { color: '#fbbf24', width: 3, type: 'dashed' }, z: 10 }
                    ]
                }, { notMerge: true });
            }
                         
            const domCarregamento = document.getElementById('chartCarregamentoEvolucao');
            if (domCarregamento) {
                chartCarregamentoEvoObj = obterInstanciaECharts(domCarregamento, chartCarregamentoEvoObj);
                chartCarregamentoEvoObj.setOption({
                    animation: false,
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
                                let valFormatado = p.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                                html += `${p.marker} ${p.seriesName}: <b style="color: #fff">${valFormatado}</b><br/>`;
                                                                 
                                if (p.seriesName.includes('Realizado')) {
                                    let perc = metaCarregamentoDiaria > 0 ? ((p.value / metaCarregamentoDiaria) * 100).toFixed(1) : 0;
                                    let corPerc = perc >= 100 ? '#34d399' : (perc >= 80 ? '#fbbf24' : '#f87171');
                                    html += `<div style="margin-left: 14px; font-size: 11.5px; color: ${corPerc}; margin-bottom: 3px; margin-top: 1px;">  Atingido no Dia: <b>${perc}%</b></div>`;
                                }
                            });
                            return html;
                        }
                    },
                    grid: { top: 25, right: '3%', bottom: '5%', left: '4%', containLabel: true },
                    xAxis: { type: 'category', data: labels, axisLabel: { color: '#94a3b8', fontSize: 11, margin: 15 }, axisLine: { lineStyle: { color: '#334155' } } },
                    yAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 11, formatter: (v) => v >= 1000 ? (v/1000)+'k' : v }, splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } } },
                    series: [
                        { 
                            name: `Realizado (Carregamento)`, 
                            type: 'bar', 
                            data: recCarregArr, 
                            barMaxWidth: 50,
                            label: {
                                show: true,
                                position: 'top',
                                distance: 5,
                                formatter: function(params) {
                                    if (params.value === 0) return '';
                                    if (params.value >= 1000) return (params.value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'k';
                                    return params.value.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
                                },
                                color: '#94a3b8',
                                fontSize: 10,
                                fontWeight: 'bold'
                            }, 
                            itemStyle: { 
                                color: function(params) {
                                    if (params.value >= metaCarregamentoDiaria && metaCarregamentoDiaria > 0) {
                                        return new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: '#34d399' }, { offset: 1, color: '#059669' }]);
                                    }
                                    return new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: '#a855f7' }, { offset: 1, color: '#7e22ce' }]);
                                }, 
                                borderRadius: [4, 4, 0, 0] 
                            } 
                        },
                        { name: 'Meta Diária', type: 'line', data: metaCarregArr, symbol: 'none', lineStyle: { color: '#fbbf24', width: 3, type: 'dashed' }, z: 10 }
                    ]
                }, { notMerge: true });
            }
                         
            const domVolumes = document.getElementById('chartVolumes');
            if (domVolumes) {
                chartVolumesObj = obterInstanciaECharts(domVolumes, chartVolumesObj);
                chartVolumesObj.setOption({
                    animation: false,
                    backgroundColor: 'transparent',
                    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: 'rgba(15, 23, 42, 0.95)', borderColor: 'rgba(51, 65, 85, 0.8)', textStyle: { color: '#f8fafc' }, valueFormatter: (v) => v.toLocaleString('pt-BR') + ' m³' },
                    legend: { top: '0%', left: '0%', textStyle: { color: '#cbd5e1', fontSize: 12 } },
                    grid: { top: 40, right: '3%', bottom: '5%', left: '4%', containLabel: true },
                    xAxis: { type: 'category', data: labels, axisLabel: { color: '#94a3b8', fontSize: 11, margin: 15 }, axisLine: { lineStyle: { color: '#334155' } } },
                    yAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 11 }, splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } } },
                    series: [
                        { 
                            name: 'Vol. Transportado', 
                            type: 'bar', 
                            data: volTranspArr, 
                            barMaxWidth: 40, 
                            label: {
                                show: true,
                                position: 'top',
                                formatter: function(params) {
                                    if (params.value === 0) return '';
                                    if (params.value >= 1000) return (params.value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'k';
                                    return params.value.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
                                },
                                color: '#94a3b8',
                                fontSize: 9
                            },
                            itemStyle: { color: '#6366f1', borderRadius: [2, 2, 0, 0] } 
                        },
                        { 
                            name: 'Vol. Carregado', 
                            type: 'bar', 
                            data: volCarregArr, 
                            barMaxWidth: 40,
                            label: {
                                show: true,
                                position: 'top',
                                formatter: function(params) {
                                    if (params.value === 0) return '';
                                    if (params.value >= 1000) return (params.value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'k';
                                    return params.value.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
                                },
                                color: '#94a3b8',
                                fontSize: 9
                            }, 
                            itemStyle: { color: '#a855f7', borderRadius: [2, 2, 0, 0] } 
                        }
                    ]
                }, { notMerge: true });
            }
                     
        } catch (errEcharts) {
            console.error("Erro ao desenhar gráficos ECharts:", errEcharts);
        }
    }

    function desenharGrafico7DiasFixo(dadosEvolucao = [], isCicloAtual = true, periodoLabel = '') {
        try {
            const dom7Dias = document.getElementById('chart7DiasFixo');
            if (!dom7Dias) return;

            const tituloEl = dom7Dias.parentElement ? dom7Dias.parentElement.querySelector('h3') : null;
            if (tituloEl) {
                if (isCicloAtual) {
                    tituloEl.innerHTML = `<i class="fas fa-calendar-week text-amber-400 mr-3 text-xl"></i> Evolução Faturamento: Últimos 7 Dias (Ciclo Atual)`;
                } else {
                    const sufixoPeriodo = periodoLabel ? ` (${periodoLabel})` : '';
                    tituloEl.innerHTML = `<i class="fas fa-chart-line text-amber-400 mr-3 text-xl"></i> Evolução Faturamento Total: Período Filtrado${sufixoPeriodo}`;
                }
            }

            let labels = [];
            let dataTotalDiario = [];

            if (isCicloAtual) {
                const hoje = new Date();
                const dias7 = [];
                for (let i = 7; i >= 1; i--) {
                    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - i);
                    dias7.push(formatarDataChave(d));
                }

                const elFiltroTransp = document.getElementById('filtroTransportadora');
                const filtroTransp = elFiltroTransp ? elFiltroTransp.value : '';
                let agg7 = {};
                dias7.forEach(k => agg7[k] = { recTransp: 0, recCarreg: 0 });

                for (let i = 0, len = dadosHistoricoGlobal.length; i < len; i++) {
                    const registro = dadosHistoricoGlobal[i];
                    const keyData = registro._keyData;
                    if (!keyData || !agg7[keyData]) continue;

                    const isSerrana = registro._isSerrana;
                    const isNossaGrua = registro._isNossaGrua;
                    if (!isSerrana && !isNossaGrua) continue;

                    const tr = registro.transportadora;
                    if (filtroTransp === 'SOMENTE_SERRANA' && !isSerrana) continue;
                    if (filtroTransp === 'SOMENTE_TERCEIROS' && isSerrana) continue;
                    if (filtroTransp !== '' && filtroTransp !== 'SOMENTE_SERRANA' && filtroTransp !== 'SOMENTE_TERCEIROS' && tr !== filtroTransp) continue;
                    
                    const v = registro.volumeReal;
                    let recTransporte = 0;
                    if (isSerrana && tarifadorAtivoGlobal) {
                        recTransporte = calcularTarifaTransporte(registro.distanciaAsfalto, registro.distanciaTerra, registro.distanciaTotal, registro.tipoConjunto, registro.operacao, keyData) * v;
                    } else if (isSerrana) {
                        recTransporte = registro.valor_cte;
                    }
                    const precoCarregamentoViagem = obterPrecoCarregamentoViagem(registro.tipoConjunto, registro.operacao, keyData);
                    let recCarregamento = isNossaGrua ? (v * precoCarregamentoViagem) : 0;
                    agg7[keyData].recTransp += recTransporte;
                    agg7[keyData].recCarreg += recCarregamento;
                }

                labels = dias7.map(k => {
                    const p = k.split('-');
                    return `${p[2]}/${p[1]}`;
                });
                dataTotalDiario = dias7.map(k => agg7[k].recTransp + agg7[k].recCarreg);
            } else {
                labels = dadosEvolucao.map(d => d.label);
                dataTotalDiario = dadosEvolucao.map(d => d.recTransp + d.recCarreg);
            }
                         
            const metaTotalVal = metaTransporteDiaria + metaCarregamentoDiaria;
            const dataMetaCombinada = labels.map(() => metaTotalVal);
            const modoCompacto = labels.length > 12;

            chart7DiasObj = obterInstanciaECharts(dom7Dias, chart7DiasObj);
            chart7DiasObj.setOption({
                animation: false,
                backgroundColor: 'transparent',
                tooltip: {
                    trigger: 'axis',
                    backgroundColor: 'rgba(15, 23, 42, 0.95)',
                    borderColor: 'rgba(51, 65, 85, 0.8)',
                    textStyle: { color: '#f8fafc' },
                    padding: 12,
                    formatter: function(params) {
                        let html = `<div style="font-weight:900; color:#94a3b8; font-size: 11px; text-transform:uppercase; letter-spacing:1px; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 6px; margin-bottom: 12px;">  Data: ${params[0].axisValue}</div>`;
                        let totalVal = 0;
                                                     
                        params.forEach(p => {
                            if(p.seriesName === 'Faturamento Total (Transp + Carreg)') {
                                totalVal = p.value;
                            }
                        });
                                                     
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
                        let icone = totalVal >= metaTotalVal ? '  Acima da Meta' : '  Abaixo da Meta';
                        let bgAlert = totalVal >= metaTotalVal ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)';
                                                     
                        html += `<div style="background: ${bgAlert}; padding: 10px; border-radius: 8px; font-size: 13px; color: ${corPerc}; border: 1px solid ${corPerc}40; text-align: center;">
                            <span style="font-size: 22px; font-weight: 900; display: block; margin-bottom: 2px; text-shadow: 0 0 10px ${corPerc}40;">${perc}%</span>
                            <span style="font-size:11px; text-transform: uppercase; font-weight: bold; letter-spacing: 0.5px;">${icone}</span>
                        </div>`;
                                                     
                        return html;
                    }
                },
                grid: { top: 40, right: '4%', bottom: '5%', left: '5%', containLabel: true },
                xAxis: { 
                    type: 'category', 
                    boundaryGap: false, 
                    data: labels, 
                    axisLabel: { color: '#94a3b8', fontSize: 11, margin: 12 }, 
                    axisLine: { lineStyle: { color: '#334155' } } 
                },
                yAxis: { 
                    type: 'value', 
                    axisLabel: { color: '#94a3b8', fontSize: 11, formatter: (v) => v >= 1000 ? (v / 1000) + 'k' : v }, 
                    splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } } 
                },
                series: [
                    {
                        name: 'Faturamento Total (Transp + Carreg)', 
                        type: 'line', 
                        data: dataTotalDiario,
                        smooth: true, 
                        symbol: 'circle',
                        symbolSize: modoCompacto ? 6 : 8,
                        showSymbol: true,
                        labelLayout: { hideOverlap: true },
                        label: modoCompacto ? {
                            show: true,
                            position: 'top',
                            distance: 6,
                            formatter: function(params) {
                                if (params.value === 0) return '';
                                if (params.value >= 1000) return (params.value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + 'k';
                                return params.value.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
                            },
                            color: '#cbd5e1',
                            fontSize: 10,
                            fontWeight: 'bold'
                        } : {
                            show: true,
                            position: 'top',
                            distance: 10,
                            formatter: function(params) {
                                if (params.value === 0) return '';
                                return params.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
                            },
                            color: '#f8fafc',
                            fontSize: 10,
                            fontWeight: 'bold',
                            backgroundColor: 'rgba(15, 23, 42, 0.8)',
                            borderColor: 'rgba(56, 189, 248, 0.4)',
                            borderWidth: 1,
                            borderRadius: 6,
                            padding: [4, 8],
                            shadowColor: 'rgba(0, 0, 0, 0.5)',
                            shadowBlur: 4,
                            shadowOffsetY: 2
                        },
                        itemStyle: { color: '#0ea5e9' },
                        lineStyle: { 
                            width: modoCompacto ? 3 : 4, 
                            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: '#38bdf8' }, { offset: 1, color: '#818cf8' }]),
                            shadowColor: 'rgba(56,189,248,0.4)', 
                            shadowBlur: 15, 
                            shadowOffsetY: 5
                        },
                        areaStyle: {
                            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                                { offset: 0, color: 'rgba(56,189,248,0.4)' },
                                { offset: 0.8, color: 'rgba(129,140,248,0.05)' },
                                { offset: 1, color: 'rgba(129,140,248,0)' }
                            ])
                        },
                        z: 5
                    },
                    { 
                        name: 'Meta Combinada', 
                        type: 'line', 
                        data: dataMetaCombinada, 
                        symbol: 'none', 
                        lineStyle: { color: '#fbbf24', width: 2, type: 'dashed' }, 
                        z: 10 
                    }
                ]
            }, { notMerge: true });
        } catch (e) {
            console.error("Erro ao desenhar grafico 7 dias / periodo", e);
        }
    }

    function montarLinhaTabelaHtml(l) {
        const totalGerado = l.recTransp + l.recCarreg;
        const badgeOp = (cacheFilialId === 6 && l.operacao)
            ? `<span class="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold ${l.operacao === 'MG' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40'}">OP ${l.operacao}</span>`
            : '';
        const badgeConj = (cacheFilialId === 6 && l.tipoConjunto)
            ? `<div class="text-[10px] text-slate-400 font-mono mt-1">${l.tipoConjunto}</div>`
            : '';
        const isSerranaBadge = l.isSerrana ? `<span class="bg-sky-500/10 text-sky-400 font-bold px-2 py-0.5 rounded text-[10px]">${l.transp}</span>${badgeOp}${badgeConj}` : `<span class="text-slate-400 text-xs">${l.transp}</span>${badgeOp}${badgeConj}`;
        const tarifaStr = l.isSerrana && l.tarifa > 0 ? l.tarifa.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '-';
        const dataLabel = l.dataViagem ? `<div class="text-[10px] text-slate-400 font-mono mt-1">${String(l.dataViagem).split(' ')[0]}</div>` : '';
                         
        return `<tr class="hover:bg-slate-700/30 transition-colors">
            <td class="px-6 py-3 font-bold text-white"><span class="bg-slate-900 px-2 py-1 rounded border border-slate-700 font-mono tracking-widest">${l.placa}</span>${dataLabel}</td>
            <td class="px-6 py-3 uppercase">${isSerranaBadge}</td>
            <td class="px-6 py-3 text-center text-slate-300 font-mono">${l.asfalto.toFixed(1)} km</td>
            <td class="px-6 py-3 text-center text-slate-300 font-mono">${l.terra.toFixed(1)} km</td>
            <td class="px-6 py-3 text-center text-sky-400 font-mono font-bold">${tarifaStr}</td>
            <td class="px-6 py-3 text-center text-slate-300 font-black">${l.viagens}</td>
            <td class="px-6 py-3 text-right text-slate-300 font-mono font-bold">${l.volume.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
            <td class="px-6 py-3 text-right text-sky-400 font-mono">${l.recTransp.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
            <td class="px-6 py-3 text-right text-emerald-400 font-mono">${l.recCarreg.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
            <td class="px-6 py-3 text-right text-purple-400 font-mono font-black bg-purple-500/5">${totalGerado.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
        </tr>`;
    }

    function renderizarTabela(dados, resetar = true) {
        try {
            const tbody = document.getElementById('tbodyProducaoFrota');
            if(!tbody) return;
                         
            if (!dados || dados.length === 0) { 
                tbody.innerHTML = `<tr><td colspan="10" class="text-center p-8 text-slate-500">Nenhum dado encontrado para os filtros selecionados.</td></tr>`; 
                return; 
            }

            if (resetar) {
                tabelaRenderLimite = TABELA_LOTE_TAMANHO;
            }

            const fatia = dados.slice(0, tabelaRenderLimite);
            let rowsHtml = fatia.map(montarLinhaTabelaHtml).join('');

            if (dados.length > tabelaRenderLimite) {
                const restantes = dados.length - tabelaRenderLimite;
                rowsHtml += `
                    <tr id="rowCarregarMaisProducao">
                        <td colspan="10" class="text-center py-4 bg-slate-900/60">
                            <button type="button" id="btnCarregarMaisProducao" class="bg-sky-600/20 hover:bg-sky-600/40 text-sky-300 border border-sky-500/40 font-bold px-5 py-2 rounded-lg text-xs transition-all">
                                <i class="fas fa-plus-circle mr-1.5"></i> Carregar mais viagens (exibindo ${fatia.length.toLocaleString('pt-BR')} de ${dados.length.toLocaleString('pt-BR')} — faltam ${restantes.toLocaleString('pt-BR')})
                            </button>
                        </td>
                    </tr>`;
            }

            tbody.innerHTML = rowsHtml;

            const btnMais = document.getElementById('btnCarregarMaisProducao');
            if (btnMais) {
                btnMais.addEventListener('click', () => {
                    tabelaRenderLimite += TABELA_LOTE_TAMANHO;
                    renderizarTabela(dadosAgrupadosAtual, false);
                });
            }
        } catch(e) { console.error("[PRODUCAO] Erro ao renderizar tabela:", e); }
    }

    function exportarParaExcel() {
        if (!dadosFiltradosAtual || dadosFiltradosAtual.length === 0) { alert("Sem dados para exportar."); return; }
        if (typeof XLSX === 'undefined') { alert("A biblioteca Excel ainda não foi carregada. Aguarde."); return; }
                 
        const elPeriodo = document.getElementById('filtroPeriodoQuinzenal');
        const periodoTexto = elPeriodo ? elPeriodo.options[elPeriodo.selectedIndex].text.replace(/[^a-zA-Z0-9]/g, '_') : 'Exportacao';
        const fileBase = `Placas_Operacao_Financeira_${periodoTexto}`;
                 
        const wb = XLSX.utils.book_new();
        const excelFrentesArr = dadosFrentesAtual.map(i => ({
            "Frente / Categoria": i.categoria,
            "Dist. Asfalto (km)": i.asfalto,
            "Dist. Terra (km)": i.terra,
            "Tarifa Transporte (R$)": parseFloat(i.tarifa.toFixed(4)),
            "Viagens": i.viagens,
            "Volume Total (m³)": parseFloat(i.volume.toFixed(2)),
            "Caixa Média (m³)": parseFloat((i.viagens > 0 ? i.volume/i.viagens : 0).toFixed(2)),
            "Receita Total (R$)": parseFloat(i.receita.toFixed(2))
        }));
                 
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(excelFrentesArr), "Resumo por Frente");
                 
        const excelArr = dadosFiltradosAtual
            .slice()
            .sort((a,b) => getFastTime(a.dataViagem) - getFastTime(b.dataViagem))
            .map(r => {
                const isSerrana = r._isSerrana;
                const isNossaGrua = r._isNossaGrua;
                let asfalto = r.distanciaAsfalto;
                let terra = r.distanciaTerra;
                let v = r.volumeReal;
                let tarifaTransp = 0;
                let recTransp = 0;

                if (isSerrana && tarifadorAtivoGlobal) {
                    tarifaTransp = calcularTarifaTransporte(asfalto, terra, r.distanciaTotal, r.tipoConjunto, r.operacao, r._keyData);
                    recTransp = tarifaTransp * v;
                } else if (isSerrana) {
                    recTransp = r.valor_cte;
                    if (v > 0) tarifaTransp = recTransp / v;
                }
                const precoCarregamentoViagem = obterPrecoCarregamentoViagem(r.tipoConjunto, r.operacao, r._keyData);
                let recCarreg = isNossaGrua ? (v * precoCarregamentoViagem) : 0;

                return {
                    "Data": r.dataViagem,
                    "Placa": r.placa,
                    "Operação": r.operacao || '-',
                    "Transportadora": r.transportadora || 'N/A',
                    "Tipo Conjunto": r.tipoConjunto || '-',
                    "Dist. Asfalto (km)": asfalto,
                    "Dist. Terra (km)": terra,
                    "Dist. Total (km)": r.distanciaTotal || (asfalto + terra),
                    "Tarifa Base (R$)": parseFloat(tarifaTransp.toFixed(4)),
                    "Viagens": 1,
                    "Volume Total (m³)": parseFloat(v.toFixed(2)),
                    "Receita Transporte (R$)": parseFloat(recTransp.toFixed(2)),
                    "Receita Carregamento (R$)": parseFloat(recCarreg.toFixed(2)),
                    "Receita Total (R$)": parseFloat((recTransp + recCarreg).toFixed(2))
                };
            });
                 
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(excelArr), "Detalhamento de Viagens");
        XLSX.writeFile(wb, `${fileBase}.xlsx`);
    }

    function exportarResumoDiarioExcel() {
        const chaves = Object.keys(agrupamentoDiarioGlobal).sort((a, b) => getFastTime(a) - getFastTime(b));
        if (chaves.length === 0) { alert("Sem dados para resumo."); return; }
        if (typeof XLSX === 'undefined') { alert("A biblioteca Excel ainda não foi carregada. Aguarde."); return; }
                 
        const excelArr = chaves.map(d => {
            const item = agrupamentoDiarioGlobal[d];
            return {
                "Data": d,
                "Volume Transporte (m³)": parseFloat(item.volTransp.toFixed(2)),
                "Volume Carregamento (m³)": parseFloat(item.volCarreg.toFixed(2)),
                "Receita Transporte (R$)": parseFloat(item.recTransp.toFixed(2)),
                "Receita Carregamento (R$)": parseFloat(item.recCarreg.toFixed(2)),
                "Receita Total do Dia (R$)": parseFloat((item.recTransp + item.recCarreg).toFixed(2))
            };
        });
                 
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(excelArr), "Resumo Diario");
        XLSX.writeFile(wb, `Resumo_Operacional_Diario.xlsx`);
    }

    function mostrarAlerta(mensagem, tipo) {
        const alertContainer = document.getElementById('producao-alert-container');
        if(!alertContainer) return;
        let bgClass, borderClass, textClass, iconClass;
                 
        if (tipo === 'error') { bgClass = 'bg-red-500/10'; borderClass = 'border-red-500/30'; textClass = 'text-red-400'; iconClass = 'fa-exclamation-triangle'; }
        else if (tipo === 'warning') { bgClass = 'bg-yellow-500/10'; borderClass = 'border-yellow-500/30'; textClass = 'text-yellow-400'; iconClass = 'fa-exclamation-circle'; }
        else { bgClass = 'bg-blue-500/10'; borderClass = 'border-blue-500/30'; textClass = 'text-blue-400'; iconClass = 'fa-info-circle'; }
                 
        alertContainer.innerHTML = `<div class="${bgClass} ${borderClass} border p-4 rounded-xl flex items-center gap-3 shadow-sm mb-4"><div class="${textClass} text-xl"><i class="fas ${iconClass}"></i></div><p class="${textClass} text-sm font-medium">${mensagem}</p></div>`;
        setTimeout(() => { alertContainer.innerHTML = ''; }, 5000);
    }
};