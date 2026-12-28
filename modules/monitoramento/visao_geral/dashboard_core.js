// ==========================================
// modules/monitoramento/visao_geral/dashboard_core.js
// ESTADO, CACHE POR FILIAL, CONSULTAS PARALELAS E JANELA DE 45 DIAS
// ==========================================

if (typeof Chart !== 'undefined' && typeof ChartDataLabels !== 'undefined') {
    Chart.register(ChartDataLabels);
    Chart.defaults.color = '#94a3b8';
    Chart.defaults.borderColor = 'rgba(255, 255, 255, 0.05)';
    Chart.defaults.font.family = "'Inter', sans-serif";
}

window.DashAnalitico = window.DashAnalitico || {};

(function(D) {
    D.JANELA_INICIAL_DIAS = 45;
    D.COLUNAS_VIAGENS = [
        'id', 'movimento', 'dataDaBaseExcel', 'data_saida_patio', 'created_at',
        'transportadora', 'fornecedor', 'operacao', 'tipo_conjunto',
        'placa', 'equipamento_cavalo',
        'peso_na_entrada', 'peso_bruto', 'pesoLiquido', 'volumeReal',
        'distanciaAsfalto', 'distanciaTerra',
        'cicloHoras', 'filaCampoHoras', 'tempoCarregamentoHoras', 'filaFabricaHoras',
        'grua', 'frente', 'regional', 'rpv'
    ].join(',');

    D.state = {
        fullHistoricoData: [],
        metasGlobaisObj: null,
        configGruasObj: [],
        metasPeriodoObj: [],
        osParaMeta: [],
        frotasParaMeta: [],
        activeQuickFilter: 'D-1',
        historicoCompletoCarregado: false,
        carregandoHistoricoCompleto: false,
        dataCorteJanelaISO: null,
        chkKeysCache: null,
        mesInicializado: false,
        cachePorFilial: new Map()
    };

    D.els = {};

    D.obterChaveFilial = function() {
        const f = window.currentUser?.filial_id;
        return (f !== null && f !== undefined && String(f).trim() !== '') ? String(f) : 'CENTRAL';
    };

    D.isFilial6Ativa = function() {
        return !!(window.currentUser && parseInt(window.currentUser.filial_id, 10) === 6);
    };

    D.identificarOperacaoViagemF6 = function(d) {
        if (d.operacao && String(d.operacao).trim() !== '') {
            return String(d.operacao).trim().toUpperCase();
        }
        const forn = String(d.fornecedor || d.transportadora || '').trim().toUpperCase();
        if (forn === 'SERRANALOG TRANSPORTES LTDA.' || forn.endsWith('LTDA.')) return 'MG';
        return 'BA';
    };

    D.normalizarConjuntoF6 = function(val) {
        const str = String(val || '').trim().toUpperCase();
        if (str.includes('BI-TREM') || str.includes('BITREM') || str.includes('BTSD')) return 'BI-TREM';
        if (str.includes('TRI-TREM') || str.includes('TRITREM') || str.includes('TTSD')) return 'TRI-TREM';
        return 'OUTROS';
    };

    D.tratarFusoDB = function(dateStr) {
        if (!dateStr || dateStr === 'null' || dateStr === 'undefined') return null;
        let str = String(dateStr).trim();
        if (str.includes('T')) {
            str = str.split('.')[0].split('+')[0].split('Z')[0];
        } else {
            str = str.replace(' ', 'T').split('.')[0].split('+')[0].split('Z')[0];
        }
        const d = new Date(str);
        return isNaN(d.getTime()) ? null : d;
    };

    D.normalizarDataPainel = function(dStr) {
        if (!dStr || dStr === 'Desconhecida' || dStr === 'null') return 'Desconhecida';
        const s = String(dStr).trim().split(' ')[0].split('T')[0];
        if (s.includes('-')) {
            const p = s.split('-');
            if (p.length === 3) {
                if (p[0].length === 4) return `${p[2]}/${p[1]}/${p[0]}`;
                if (p[2].length === 4) return `${p[0]}/${p[1]}/${p[2]}`;
            }
        }
        return s;
    };

    D.parseDateTime = function(dateVal, timeVal) {
        if (!dateVal) return null;
        let baseDate = null;
        if (typeof dateVal === 'number' && typeof XLSX !== 'undefined') {
            const dateInfo = XLSX.SSF.parse_date_code(dateVal);
            if (dateInfo) baseDate = new Date(dateInfo.y, dateInfo.m - 1, dateInfo.d);
        } else if (typeof dateVal === 'string') {
            const str = dateVal.trim();
            if (str.includes('/')) {
                const parts = str.split(' ')[0].split('/');
                if (parts.length >= 3) {
                    let year = parseInt(parts[2], 10);
                    if (year < 100) year += 2000;
                    baseDate = new Date(year, parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
                }
            } else if (str.includes('-')) {
                const parts = str.split(' ')[0].split('-');
                if (parts.length >= 3) {
                    let year = parseInt(parts[0], 10) > 1000 ? parseInt(parts[0], 10) : parseInt(parts[2], 10);
                    let month = parseInt(parts[1], 10) - 1;
                    let day = parseInt(parts[0], 10) > 1000 ? parseInt(parts[2], 10) : parseInt(parts[0], 10);
                    if (year < 100) year += 2000;
                    baseDate = new Date(year, month, day);
                }
            } else {
                baseDate = new Date(str);
            }
        }
        if (!baseDate || isNaN(baseDate.getTime())) return null;

        let hours = 0, minutes = 0, seconds = 0;
        if (typeof timeVal === 'number') {
            let fraction = timeVal % 1;
            if (fraction < 0) fraction += 1;
            let totalSeconds = Math.round(fraction * 24 * 3600);
            hours = Math.floor(totalSeconds / 3600);
            totalSeconds %= 3600;
            minutes = Math.floor(totalSeconds / 60);
        } else if (typeof timeVal === 'string' && timeVal.trim() !== '') {
            const tParts = timeVal.trim().split(':');
            hours = parseInt(tParts[0], 10) || 0;
            minutes = parseInt(tParts[1], 10) || 0;
        }
        baseDate.setHours(hours, minutes, seconds, 0);
        return baseDate;
    };

    D.formatarHorasMinutos = function(horasDecimais) {
        if (horasDecimais === null || horasDecimais === undefined || isNaN(horasDecimais) || horasDecimais <= 0) return '-';
        const horas = Math.floor(horasDecimais);
        const minutos = Math.round((horasDecimais - horas) * 60);
        if (horas === 0 && minutos === 0) return '0m';
        if (horas === 0) return `${minutos}m`;
        if (minutos === 0) return `${horas}h`;
        return `${horas}h ${minutos.toString().padStart(2, '0')}m`;
    };

    D.setBarraProgresso = function(ativa, textoStatus = null) {
        const bar = document.getElementById('dashTopProgressBar');
        const dot = document.getElementById('dashStatusDot');
        const iconSync = document.getElementById('iconRecarregarDash');
        const lbl = document.getElementById('dbStatusLabel');

        if (bar) bar.classList.toggle('hidden', !ativa);
        if (iconSync) iconSync.classList.toggle('fa-spin', ativa);
        if (dot) {
            dot.className = ativa
                ? 'w-2 h-2 rounded-full bg-sky-400 animate-pulse'
                : 'w-2 h-2 rounded-full bg-emerald-400';
        }
        if (textoStatus && lbl) lbl.textContent = textoStatus;
    };

    D.processarLinhaViagem = function(d) {
        let dataExcelFormatada = d.dataDaBaseExcel;
        if (!dataExcelFormatada || dataExcelFormatada === 'Desconhecida' || dataExcelFormatada === 'null') {
            if (d.data_saida_patio) {
                dataExcelFormatada = String(d.data_saida_patio).split(' ')[0];
            } else if (d.created_at) {
                dataExcelFormatada = String(d.created_at).split('T')[0];
            }
        }
        dataExcelFormatada = D.normalizarDataPainel(dataExcelFormatada);

        let pBruto = parseFloat(String(d.peso_na_entrada || d.peso_bruto || '0').replace(',', '.'));
        if (pBruto > 0 && pBruto <= 150) pBruto *= 1000;

        let pLiq = parseFloat(String(d.pesoLiquido || '0').replace(',', '.'));
        if (pLiq > 0 && pLiq <= 100) pLiq *= 1000;

        const vol = parseFloat(String(d.volumeReal || '0').replace(',', '.'));
        const asfalto = parseFloat(String(d.distanciaAsfalto || '0').replace(',', '.'));
        const terra = parseFloat(String(d.distanciaTerra || '0').replace(',', '.'));

        let calcRpv = d.rpv || 0;
        if (calcRpv === 0 && pLiq > 0 && vol > 0) calcRpv = pLiq / vol;

        return {
            ...d,
            dataDaBaseExcel: dataExcelFormatada,
            transportadora: d.transportadora || d.fornecedor || 'DESCONHECIDA',
            operacao: D.identificarOperacaoViagemF6(d),
            tipo_conjunto_norm: D.normalizarConjuntoF6(d.tipo_conjunto),
            placa: d.placa || d.equipamento_cavalo || '-',
            peso_na_entrada: pBruto,
            pesoLiquido: pLiq,
            volumeReal: vol,
            distanciaAsfalto: asfalto,
            distanciaTerra: terra,
            frente: d.regional || d.frente || '-',
            regional: d.regional ? String(d.regional).trim().toUpperCase() : 'SEM REGIONAL',
            rpv: calcRpv
        };
    };

    D.normalizarCiclos = function(dataArr) {
        const pMap = new Map();
        dataArr.forEach(d => {
            if (d.cicloHorasOriginal === undefined) d.cicloHorasOriginal = d.cicloHoras;
            if (d.cicloHorasOriginal > 0 && d.cicloHorasOriginal <= 12) {
                const pl = d.placa || 'N/A';
                if (!pMap.has(pl)) pMap.set(pl, { ciclos: 0, count: 0 });
                pMap.get(pl).ciclos += d.cicloHorasOriginal;
                pMap.get(pl).count++;
            }
        });

        const frotas = Array.from(pMap.values())
            .map(x => x.ciclos / x.count)
            .sort((a, b) => a - b)
            .slice(0, 20);
        if (frotas.length === 0) return;

        const mediaMenores = frotas.reduce((a, b) => a + b, 0) / frotas.length;
        dataArr.forEach(d => {
            d.cicloHoras = (d.cicloHorasOriginal > 12) ? mediaMenores : d.cicloHorasOriginal;
        });
    };

    async function buscarViagensJanela(dataCorteISO = null) {
        const allData = [];
        let from = 0;
        const step = 1000;

        while (true) {
            let queryVia = window.supabaseClient
                .from('historico_viagens')
                .select(D.COLUNAS_VIAGENS)
                .order('id', { ascending: false })
                .range(from, from + step - 1);

            if (dataCorteISO) {
                queryVia = queryVia.gte('created_at', dataCorteISO);
            }
            if (typeof window.aplicarFiltroFilial === 'function') {
                queryVia = window.aplicarFiltroFilial(queryVia);
            }

            const { data, error } = await queryVia;
            if (error) {
                console.error("[Dashboard] Erro ao buscar viagens:", error);
                break;
            }
            if (!data || data.length === 0) break;

            for (let i = 0; i < data.length; i++) {
                allData.push(D.processarLinhaViagem(data[i]));
            }
            from += data.length;
            if (data.length < step) break;
        }
        return allData;
    }

    async function buscarOS() {
        if (window.ordensServico && window.ordensServico.length > 0) return window.ordensServico;
        const allOS = [];
        let from = 0;
        const step = 1000;

        while (true) {
            let q = window.supabaseClient
                .from('ordens_servico')
                .select('id, placa, placa_cavalo, veiculo, cavalo, status, tipo, inativa, data_abertura, data_conclusao')
                .neq('status', 'Agendada')
                .order('data_abertura', { ascending: false })
                .range(from, from + step - 1);

            if (typeof window.aplicarFiltroFilial === 'function') q = window.aplicarFiltroFilial(q);

            const { data, error } = await q;
            if (error || !data || data.length === 0) break;
            allOS.push(...data);
            from += data.length;
            if (data.length < step) break;
        }
        return allOS;
    }

    async function buscarFrotas() {
        if (window.frotasManutencao && window.frotasManutencao.length > 0) return window.frotasManutencao;
        let q = window.supabaseClient.from('frotas_manutencao').select('id, cavalo, placa, status, categoria, data_inicial').limit(5000);
        if (typeof window.aplicarFiltroFilial === 'function') q = window.aplicarFiltroFilial(q);
        let resp = await q;

        if (!resp.data || resp.data.length === 0) {
            let qCad = window.supabaseClient.from('cadastro_frota').select('id, cavalo, placa, status, categoria, data_inicial').limit(5000);
            if (typeof window.aplicarFiltroFilial === 'function') qCad = window.aplicarFiltroFilial(qCad);
            resp = await qCad;
        }
        return resp.data || [];
    }

    async function buscarMetasEGruas() {
        const filialIdMetas = (window.currentUser && window.currentUser.filial_id !== null && window.currentUser.filial_id !== undefined)
            ? window.currentUser.filial_id
            : 1;

        let qMeta = window.supabaseClient.from('metas_globais').select('*').eq('id', filialIdMetas).maybeSingle();
        let qMetasP = window.supabaseClient.from('metas_viagens_periodo').select('*');
        if (typeof window.aplicarFiltroFilial === 'function') qMetasP = window.aplicarFiltroFilial(qMetasP);
        else qMetasP = qMetasP.eq('filial_id', filialIdMetas);

        let qGruas = window.supabaseClient.from('config_gruas').select('*');
        if (typeof window.aplicarFiltroFilial === 'function') qGruas = window.aplicarFiltroFilial(qGruas);

        const [resMeta, resMetasP, resGruas] = await Promise.all([qMeta, qMetasP, qGruas]);
        return {
            metasGlobaisObj: resMeta.data || null,
            metasPeriodoObj: resMetasP.data || [],
            configGruasObj: resGruas.data || []
        };
    }

    function atualizarBotaoHistoricoUI() {
        const btn = document.getElementById('btnCarregarHistoricoCompleto');
        if (!btn) return;
        if (D.state.historicoCompletoCarregado) {
            btn.classList.add('hidden');
        } else {
            btn.classList.remove('hidden');
        }
    }

    function salvarCacheFilial() {
        const chave = D.obterChaveFilial();
        D.state.cachePorFilial.set(chave, {
            fullHistoricoData: D.state.fullHistoricoData,
            metasGlobaisObj: D.state.metasGlobaisObj,
            configGruasObj: D.state.configGruasObj,
            metasPeriodoObj: D.state.metasPeriodoObj,
            osParaMeta: D.state.osParaMeta,
            frotasParaMeta: D.state.frotasParaMeta,
            historicoCompletoCarregado: D.state.historicoCompletoCarregado,
            dataCorteJanelaISO: D.state.dataCorteJanelaISO
        });
    }

    D.carregarInicial = async function(forcar = false) {
        const chaveFilial = D.obterChaveFilial();
        D.state.chkKeysCache = null;

        if (!forcar && D.state.cachePorFilial.has(chaveFilial)) {
            const cached = D.state.cachePorFilial.get(chaveFilial);
            Object.assign(D.state, cached);
            window.fullHistoricoData = D.state.fullHistoricoData;
            atualizarBotaoHistoricoUI();
            D.setBarraProgresso(false);
            if (typeof D.loadDashboardData === 'function') D.loadDashboardData();
            return;
        }

        D.setBarraProgresso(true, 'Atualizando painel...');
        if (typeof D.exibirSkeletonDashboard === 'function') D.exibirSkeletonDashboard();

        const dtCorte = new Date();
        dtCorte.setDate(dtCorte.getDate() - D.JANELA_INICIAL_DIAS);
        const dataCorteISO = dtCorte.toISOString();

        try {
            const [osRes, frotasRes, mgRes, viagensRes] = await Promise.all([
                buscarOS(),
                buscarFrotas(),
                buscarMetasEGruas(),
                buscarViagensJanela(dataCorteISO)
            ]);

            D.state.osParaMeta = osRes;
            D.state.frotasParaMeta = frotasRes;
            D.state.metasGlobaisObj = mgRes.metasGlobaisObj;
            D.state.metasPeriodoObj = mgRes.metasPeriodoObj;
            D.state.configGruasObj = mgRes.configGruasObj;
            D.state.fullHistoricoData = viagensRes;
            D.state.historicoCompletoCarregado = false;
            D.state.dataCorteJanelaISO = dataCorteISO;

            if (D.state.fullHistoricoData.length > 0) {
                D.normalizarCiclos(D.state.fullHistoricoData);
            }
            window.fullHistoricoData = D.state.fullHistoricoData;

            salvarCacheFilial();
            atualizarBotaoHistoricoUI();
            D.setBarraProgresso(false);
            if (typeof D.loadDashboardData === 'function') D.loadDashboardData();
        } catch (err) {
            console.error("[Dashboard] Falha na carga inicial:", err);
            D.setBarraProgresso(false, 'Erro ao sincronizar');
        }
    };

    D.garantirHistoricoCompleto = async function(exibirAviso = false) {
        if (D.state.historicoCompletoCarregado || D.state.carregandoHistoricoCompleto) return;
        D.state.carregandoHistoricoCompleto = true;
        D.setBarraProgresso(true, 'Carregando histórico...');

        try {
            const todasViagens = await buscarViagensJanela(null);
            D.state.fullHistoricoData = todasViagens;
            D.state.historicoCompletoCarregado = true;
            if (D.state.fullHistoricoData.length > 0) {
                D.normalizarCiclos(D.state.fullHistoricoData);
            }
            window.fullHistoricoData = D.state.fullHistoricoData;

            salvarCacheFilial();
            atualizarBotaoHistoricoUI();
            D.setBarraProgresso(false);
            if (typeof D.loadDashboardData === 'function') D.loadDashboardData();

            if (exibirAviso && typeof Swal !== 'undefined') {
                Swal.fire({
                    toast: true,
                    position: 'top-end',
                    icon: 'success',
                    title: 'Histórico completo carregado',
                    showConfirmButton: false,
                    timer: 2000,
                    background: '#1e293b',
                    color: '#f8fafc'
                });
            }
        } catch (err) {
            console.error("[Dashboard] Erro ao carregar histórico completo:", err);
            D.setBarraProgresso(false, 'Erro no histórico');
        } finally {
            D.state.carregandoHistoricoCompleto = false;
        }
    };

    D.recarregarForcado = function() {
        D.state.cachePorFilial.delete(D.obterChaveFilial());
        D.carregarInicial(true);
    };

    window.carregarDadosDashboardAnalitico = async function() {
        D.els = {
            filterTransportadora: document.getElementById('filterTransportadora'),
            filterData: document.getElementById('filterData'),
            filterMes: document.getElementById('filterMes'),
            filterDataInicio: document.getElementById('filterDataInicio'),
            filterDataFim: document.getElementById('filterDataFim'),
            btnQFs: document.querySelectorAll('.btn-qf')
        };

        if (typeof D.aplicarLayoutPorFilial === 'function') D.aplicarLayoutPorFilial();
        if (typeof D.setupDashboardFilters === 'function') D.setupDashboardFilters();
        if (typeof D.setQuickFilterUI === 'function') D.setQuickFilterUI('D-1');

        await D.carregarInicial(false);

        const btnExportarComparativo = document.getElementById('btnExportarComparativo');
        if (btnExportarComparativo && !btnExportarComparativo.dataset.boundPng) {
            btnExportarComparativo.dataset.boundPng = '1';
            btnExportarComparativo.addEventListener('click', () => {
                const container = document.getElementById('comparativoContainer');
                html2canvas(container, { scale: 3, backgroundColor: '#0f172a', useCORS: true })
                    .then(canvas => {
                        const link = document.createElement('a');
                        link.download = 'Comparativo_Cenarios_Serrana.png';
                        link.href = canvas.toDataURL('image/png', 1.0);
                        link.click();
                    })
                    .catch(err => {
                        console.error("Erro ao gerar PNG:", err);
                        alert("Houve um erro ao tentar salvar a imagem. Tente novamente.");
                    });
            });
        }
    };
})(window.DashAnalitico);