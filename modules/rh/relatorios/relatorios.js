// ==================== modules/rh/relatorios/relatorios.js ====================

window.__rhRelatoriosState = {
    relatorioAtual: 'gerencial_executivo',
    categoriaAtiva: 'todos',
    tituloAtual: '',
    subtituloAtual: '',
    colunasAtuais: [],
    linhasOriginais: [],
    linhasFiltradas: [],
    totaisAtuais: null,
    kpisAtuais: [],
    ordemColuna: -1,
    ordemAsc: true,
    chartInstance: null,
    setoresMap: {},
    colaboradoresCache: []
};

const CATALOGO_RELATORIOS_RH = [
    {
        id: 'gerencial_executivo',
        categoria: 'gerencial',
        badge: 'Gerencial',
        titulo: 'Gerencial Executivo',
        desc: 'Efetivo, admissões, desligamentos, turnover, absenteísmo e folha por setor.',
        icone: 'fas fa-chart-pie',
        cor: '#3b82f6'
    },
    {
        id: 'headcount_efetivo',
        categoria: 'gerencial',
        badge: 'Efetivo',
        titulo: 'Quadro de Efetivo',
        desc: 'Relação completa de colaboradores, setor, função, admissão e tempo de casa.',
        icone: 'fas fa-users',
        cor: '#10b981'
    },
    {
        id: 'turnover_movimentacao',
        categoria: 'gerencial',
        badge: 'Turnover',
        titulo: 'Admissões & Desligamentos',
        desc: 'Movimentação de entradas e saídas no período com taxa de rotatividade.',
        icone: 'fas fa-exchange-alt',
        cor: '#f59e0b'
    },
    {
        id: 'aniversariantes',
        categoria: 'gerencial',
        badge: 'Pessoas',
        titulo: 'Aniversariantes',
        desc: 'Lista de colaboradores aniversariantes no intervalo selecionado.',
        icone: 'fas fa-birthday-cake',
        cor: '#ec4899'
    },
    {
        id: 'hht',
        categoria: 'jornada',
        badge: 'HHT',
        titulo: 'Relatório de HHT',
        desc: 'Homens-Hora Trabalhadas, dias trabalhados, folgas, ausências e extras BH.',
        icone: 'fas fa-clock',
        cor: '#06b6d4'
    },
    {
        id: 'banco_horas',
        categoria: 'jornada',
        badge: 'Jornada',
        titulo: 'Banco de Horas & Extras',
        desc: 'Convocações extras em folga e lançamentos de créditos/débitos de horas.',
        icone: 'fas fa-business-time',
        cor: '#8b5cf6'
    },
    {
        id: 'absenteismo_geral',
        categoria: 'saude',
        badge: 'Absenteísmo',
        titulo: 'Absenteísmo Consolidado',
        desc: 'Visão unificada de atestados, licenças e faltas com total de dias perdidos.',
        icone: 'fas fa-user-clock',
        cor: '#ef4444'
    },
    {
        id: 'atestados_inss',
        categoria: 'saude',
        badge: 'Saúde / INSS',
        titulo: 'Atestados & INSS',
        desc: 'Controle de CIDs, médicos, dias afastados e enquadramento Empresa x INSS.',
        icone: 'fas fa-notes-medical',
        cor: '#f97316'
    },
    {
        id: 'licencas',
        categoria: 'saude',
        badge: 'Licenças',
        titulo: 'Controle de Licenças',
        desc: 'Licenças paternidade, maternidade, óbito, casamento e comprovantes anexados.',
        icone: 'fas fa-file-signature',
        cor: '#a855f7'
    },
    {
        id: 'vencimentos_docs',
        categoria: 'saude',
        badge: 'Vencimentos',
        titulo: 'ASO, CNH, Tox. & Cursos',
        desc: 'Monitoramento de exames, habilitação e treinamentos vencidos ou a vencer.',
        icone: 'fas fa-shield-alt',
        cor: '#f43f5e'
    },
    {
        id: 'ferias',
        categoria: 'saude',
        badge: 'Férias',
        titulo: 'Férias Programadas',
        desc: 'Férias aprovadas, em gozo, concluídas, períodos aquisitivos e abono.',
        icone: 'fas fa-umbrella-beach',
        cor: '#eab308'
    },
    {
        id: 'plano_saude',
        categoria: 'beneficios',
        badge: 'Benefícios',
        titulo: 'Plano de Saúde',
        desc: 'Colaboradores ativos no plano de saúde por setor, função e tipo de contrato.',
        icone: 'fas fa-heartbeat',
        cor: '#14b8a6'
    },
    {
        id: 'sindicato',
        categoria: 'beneficios',
        badge: 'Sindicato',
        titulo: 'Colaboradores Sindicato',
        desc: 'Relação de colaboradores ativos no sindicato com base salarial consolidada.',
        icone: 'fas fa-landmark',
        cor: '#6366f1'
    }
];

// ==================== HELPERS GERAIS ====================
function relGetSupabase() {
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (typeof db !== 'undefined' && db.supabase) return db.supabase;
    return null;
}

function relGetFilialAtual() {
    if (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') {
        return parseInt(window.currentUser.filial_id, 10);
    }
    return null;
}

function relIsoHoje() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function relFormatarDataBR(iso) {
    if (!iso) return '-';
    const parte = String(iso).split('T')[0];
    const [a, m, d] = parte.split('-');
    return a && m && d ? `${d}/${m}/${a}` : iso;
}

function relFormatarMoeda(valor) {
    const num = Number(valor || 0);
    return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function relParseNumero(val) {
    if (val === null || val === undefined || val === '') return 0;
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    const limpo = String(val).replace(/R\$/g, '').replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '');
    const n = parseFloat(limpo);
    return isNaN(n) ? 0 : n;
}

function relAdicionarDiasISO(iso, dias) {
    const dt = new Date(iso + 'T00:00:00');
    dt.setDate(dt.getDate() + dias);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function relDiasParaVencer(dataIso) {
    if (!dataIso) return null;
    const d = new Date(String(dataIso).split('T')[0] + 'T00:00:00');
    if (isNaN(d.getTime())) return null;
    const hj = new Date();
    hj.setHours(0, 0, 0, 0);
    return Math.floor((d.getTime() - hj.getTime()) / 86400000);
}

function relColaboradorAtivo(c) {
    if (!c) return false;
    if (c.excluido === true || c.excluido === 1 || String(c.excluido).toLowerCase() === 'true') return false;
    if (c.deleted_at) return false;
    if (c.ativo === false || c.ativo === 0 || String(c.ativo).toLowerCase() === 'false') return false;
    if (c.data_desligamento && String(c.data_desligamento).trim() !== '') return false;
    const st = String(c.status || 'ATIVO').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
    const bloq = ['INATIVO', 'DESLIGADO', 'EXCLUIDO', 'DEMITIDO', 'DESATIVADO', 'RESCINDIDO', 'EXONERADO', 'CANCELADO'];
    return !bloq.some(b => st.includes(b));
}

function relObterSetorColaborador(c) {
    if (!c) return 'Sem Setor';
    if (c.setor_id && window.__rhRelatoriosState.setoresMap[String(c.setor_id)]) {
        return window.__rhRelatoriosState.setoresMap[String(c.setor_id)];
    }
    return c.setor || c.departamento || 'Sem Setor';
}

function relObterFuncaoColaborador(c) {
    if (!c) return 'Sem Função';
    return c.funcao || c.cargo || 'Sem Função';
}

function relCalcularTempoCasa(dataAdm, dataRef) {
    if (!dataAdm) return '-';
    const ini = new Date(String(dataAdm).split('T')[0] + 'T00:00:00');
    const fim = new Date((dataRef || relIsoHoje()) + 'T00:00:00');
    if (isNaN(ini.getTime()) || fim < ini) return '0m';
    let anos = fim.getFullYear() - ini.getFullYear();
    let meses = fim.getMonth() - ini.getMonth();
    if (fim.getDate() < ini.getDate()) meses--;
    if (meses < 0) { anos--; meses += 12; }
    if (anos <= 0) return `${Math.max(0, meses)} mês(es)`;
    return `${anos}a ${meses}m`;
}

function relParseHorasJornada(jornadaStr) {
    if (!jornadaStr) return 0;
    const m = String(jornadaStr).match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
}

// ==================== INICIALIZAÇÃO ====================
window.initRHRelatorios = async function() {
    const raiz = document.getElementById('modulo-relatorios-rh');
    if (!raiz) return;

    window.aplicarAtalhoPeriodoRH('mes_atual');
    window.renderizarCatalogoRelatoriosRH();

    const selTipo = document.getElementById('tipoRelatorio');
    if (selTipo) selTipo.value = window.__rhRelatoriosState.relatorioAtual;

    const form = document.getElementById('formFiltrosRelatorio');
    if (form && !form.dataset.boundRelRH) {
        form.dataset.boundRelRH = '1';
        form.addEventListener('submit', function(e) {
            e.preventDefault();
            window.gerarRelatorio();
        });
    }

    window.addEventListener('resize', function() {
        if (window.__rhRelatoriosState.chartInstance) {
            window.__rhRelatoriosState.chartInstance.resize();
        }
    });

    await window.carregarFiltrosBaseRelatoriosRH();
};

window.carregarFiltrosBaseRelatoriosRH = async function() {
    const client = relGetSupabase();
    if (!client) return;

    try {
        const filialId = relGetFilialAtual();

        // Setores
        let qSetores = client.from('setores').select('id, nome, filial_id');
        if (filialId !== null) qSetores = qSetores.eq('filial_id', filialId);
        const { data: setoresData } = await qSetores;
        const setoresMap = {};
        (setoresData || []).forEach(s => { setoresMap[String(s.id)] = s.nome; });
        window.__rhRelatoriosState.setoresMap = setoresMap;

        // Colaboradores
        let colabs = [];
        if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
            colabs = await db.getColaboradores();
        } else {
            let qColab = client.from('rh_colaboradores').select('*').order('nome', { ascending: true });
            if (filialId !== null) qColab = qColab.eq('filial_id', filialId);
            const { data } = await qColab;
            colabs = data || [];
        }

        window.__rhRelatoriosState.colaboradoresCache = colabs || [];

        const setoresUnicos = [...new Set(colabs.map(relObterSetorColaborador).filter(s => s && s !== 'Sem Setor'))].sort();
        const funcoesUnicas = [...new Set(colabs.map(relObterFuncaoColaborador).filter(f => f && f !== 'Sem Função'))].sort();

        const selSetor = document.getElementById('filtroSetorRelRH');
        if (selSetor) {
            selSetor.innerHTML = '<option value="">Todos os Setores</option>' +
                setoresUnicos.map(s => `<option value="${s}">${s}</option>`).join('');
        }

        const selFuncao = document.getElementById('filtroFuncaoRelRH');
        if (selFuncao) {
            selFuncao.innerHTML = '<option value="">Todas as Funções</option>' +
                funcoesUnicas.map(f => `<option value="${f}">${f}</option>`).join('');
        }
    } catch (err) {
        console.warn('[RH Relatórios] Aviso ao carregar filtros base:', err);
    }
};

// ==================== CATÁLOGO E ATALHOS ====================
window.filtrarCategoriaRelatorioRH = function(categoria, btnEl) {
    window.__rhRelatoriosState.categoriaAtiva = categoria;
    document.querySelectorAll('.rel-cat-tab').forEach(b => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    window.renderizarCatalogoRelatoriosRH();
};

window.renderizarCatalogoRelatoriosRH = function() {
    const grid = document.getElementById('gridCatalogoRelatoriosRH');
    if (!grid) return;

    const cat = window.__rhRelatoriosState.categoriaAtiva;
    const selecionado = window.__rhRelatoriosState.relatorioAtual;
    const itens = cat === 'todos'
        ? CATALOGO_RELATORIOS_RH
        : CATALOGO_RELATORIOS_RH.filter(r => r.categoria === cat);

    grid.innerHTML = itens.map(r => `
        <div class="rel-type-card ${r.id === selecionado ? 'selected' : ''}" onclick="window.selecionarRelatorioCardRH('${r.id}', true)">
            <div class="rel-type-card-top">
                <div class="rel-type-icon" style="background: ${r.cor}22; color: ${r.cor}; border: 1px solid ${r.cor}55;">
                    <i class="${r.icone}"></i>
                </div>
                <span class="rel-type-badge">${r.badge}</span>
            </div>
            <h5>${r.titulo}</h5>
            <p>${r.desc}</p>
        </div>
    `).join('');
};

window.selecionarRelatorioCardRH = function(tipo, gerarAutomatico = false) {
    window.__rhRelatoriosState.relatorioAtual = tipo;
    const sel = document.getElementById('tipoRelatorio');
    if (sel && sel.value !== tipo) sel.value = tipo;
    window.renderizarCatalogoRelatoriosRH();
    if (gerarAutomatico) {
        window.gerarRelatorio();
    }
};

window.aplicarAtalhoPeriodoRH = function(atalho) {
    const hoje = new Date();
    let ini, fim;

    if (atalho === 'mes_atual') {
        ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
        fim = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
    } else if (atalho === 'mes_anterior') {
        ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
        fim = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
    } else if (atalho === 'trimestre') {
        fim = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
        ini = new Date(fim);
        ini.setDate(ini.getDate() - 90);
    } else if (atalho === 'ano_atual') {
        ini = new Date(hoje.getFullYear(), 0, 1);
        fim = new Date(hoje.getFullYear(), 11, 31);
    }

    const fmt = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const elIni = document.getElementById('dataInicio');
    const elFim = document.getElementById('dataFim');
    if (elIni && ini) elIni.value = fmt(ini);
    if (elFim && fim) elFim.value = fmt(fim);
};

window.alternarGraficoRelatorioRH = function() {
    const container = document.getElementById('relChartContainer');
    if (!container) return;
    container.style.display = container.style.display === 'none' ? 'block' : 'none';
    if (container.style.display === 'block' && window.__rhRelatoriosState.chartInstance) {
        window.__rhRelatoriosState.chartInstance.resize();
    }
};

// ==================== MOTOR PRINCIPAL DE GERAÇÃO ====================
window.gerarRelatorio = async function() {
    const tipo = document.getElementById('tipoRelatorio')?.value;
    const dataInicio = document.getElementById('dataInicio')?.value;
    const dataFim = document.getElementById('dataFim')?.value;
    const filtroSetor = document.getElementById('filtroSetorRelRH')?.value || '';
    const filtroFuncao = document.getElementById('filtroFuncaoRelRH')?.value || '';
    const filtroStatus = document.getElementById('filtroStatusColabRelRH')?.value || 'ATIVOS';

    if (!tipo) {
        alert('Por favor, selecione um tipo de relatório.');
        return;
    }
    if (!dataInicio || !dataFim) {
        alert('Informe a Data Início e a Data Fim.');
        return;
    }
    if (dataInicio > dataFim) {
        alert('A Data Início não pode ser maior que a Data Fim.');
        return;
    }

    const cardResultados = document.getElementById('cardResultados');
    const kpiContainer = document.getElementById('relKpisContainer');
    const cardGrafico = document.getElementById('cardGraficoRelatorio');
    const tbody = document.getElementById('tabelaCorpo');
    const thead = document.getElementById('tabelaCabecalho');
    const tfoot = document.getElementById('tabelaRodape');
    const btnGerar = document.getElementById('btnGerarRelatorioRH');

    if (cardResultados) cardResultados.style.display = 'block';
    if (kpiContainer) kpiContainer.style.display = 'none';
    if (cardGrafico) cardGrafico.style.display = 'none';
    if (thead) thead.innerHTML = '';
    if (tfoot) tfoot.innerHTML = '';
    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="12" style="text-align: center; padding: 42px; color: #94a3b8;">
                    <i class="fas fa-circle-notch fa-spin fa-2x" style="color: #10b981; margin-bottom: 12px;"></i>
                    <br>Consolidando dados do RH no servidor...
                </td>
            </tr>
        `;
    }

    const htmlBtnOrig = btnGerar ? btnGerar.innerHTML : '';
    if (btnGerar) {
        btnGerar.disabled = true;
        btnGerar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processando...';
    }

    try {
        if (!window.__rhRelatoriosState.colaboradoresCache || window.__rhRelatoriosState.colaboradoresCache.length === 0) {
            await window.carregarFiltrosBaseRelatoriosRH();
        }

        const filtros = { dataInicio, dataFim, filtroSetor, filtroFuncao, filtroStatus };
        const todosColabs = window.__rhRelatoriosState.colaboradoresCache;
        const colabsFiltrados = todosColabs.filter(c => {
            if (filtroStatus === 'ATIVOS' && !relColaboradorAtivo(c)) return false;
            if (filtroStatus === 'INATIVOS' && relColaboradorAtivo(c)) return false;
            if (filtroSetor && relObterSetorColaborador(c) !== filtroSetor) return false;
            if (filtroFuncao && relObterFuncaoColaborador(c) !== filtroFuncao) return false;
            return true;
        });

        let resultado = null;

        switch (tipo) {
            case 'gerencial_executivo':
                resultado = await construirRelatorioGerencialExecutivo(todosColabs, colabsFiltrados, filtros);
                break;
            case 'headcount_efetivo':
                resultado = construirRelatorioHeadcount(colabsFiltrados, filtros);
                break;
            case 'turnover_movimentacao':
                resultado = construirRelatorioTurnover(todosColabs, filtros);
                break;
            case 'aniversariantes':
                resultado = construirRelatorioAniversariantes(colabsFiltrados, filtros);
                break;
            case 'hht':
                resultado = await construirRelatorioHHT(colabsFiltrados, filtros);
                break;
            case 'banco_horas':
                resultado = await construirRelatorioBancoHoras(colabsFiltrados, filtros);
                break;
            case 'absenteismo_geral':
                resultado = await construirRelatorioAbsenteismo(colabsFiltrados, filtros, 'GERAL');
                break;
            case 'atestados_inss':
                resultado = await construirRelatorioAbsenteismo(colabsFiltrados, filtros, 'ATESTADO');
                break;
            case 'licencas':
                resultado = await construirRelatorioAbsenteismo(colabsFiltrados, filtros, 'LICENCA');
                break;
            case 'vencimentos_docs':
                resultado = construirRelatorioVencimentosDocs(colabsFiltrados);
                break;
            case 'ferias':
                resultado = await construirRelatorioFerias(colabsFiltrados, filtros);
                break;
            case 'plano_saude':
                resultado = construirRelatorioPlanoSaude(colabsFiltrados);
                break;
            case 'sindicato':
                resultado = construirRelatorioSindicato(colabsFiltrados);
                break;
            default:
                throw new Error('Tipo de relatório não reconhecido.');
        }

        const sub = `Período: ${relFormatarDataBR(dataInicio)} a ${relFormatarDataBR(dataFim)}`
            + (filtroSetor ? ` • Setor: ${filtroSetor}` : '')
            + (filtroFuncao ? ` • Função: ${filtroFuncao}` : '');

        window.__rhRelatoriosState.tituloAtual = resultado.titulo;
        window.__rhRelatoriosState.subtituloAtual = sub;
        window.__rhRelatoriosState.colunasAtuais = resultado.colunas;
        window.__rhRelatoriosState.linhasOriginais = resultado.linhas;
        window.__rhRelatoriosState.linhasFiltradas = resultado.linhas;
        window.__rhRelatoriosState.totaisAtuais = resultado.totais || null;
        window.__rhRelatoriosState.kpisAtuais = resultado.kpis || [];
        window.__rhRelatoriosState.ordemColuna = -1;

        const inpBusca = document.getElementById('buscaInternaRelatorio');
        if (inpBusca) inpBusca.value = '';

        renderizarKPIsRelatorioRH(resultado.kpis || []);
        renderizarGraficoRelatorioRH(resultado.grafico || null);
        renderizarTabelaRelatorioRH();
    } catch (err) {
        console.error('[RH Relatórios] Erro ao gerar:', err);
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding: 30px; color: #f87171;">Erro ao gerar relatório: ${err.message}</td></tr>`;
        }
    } finally {
        if (btnGerar) {
            btnGerar.disabled = false;
            btnGerar.innerHTML = htmlBtnOrig || '<i class="fas fa-play-circle"></i> Gerar Relatório';
        }
    }
};

// ==================== CONSULTAS SUPABASE AUXILIARES ====================
async function buscarAbsenteismoPeriodoRH(dataInicio, dataFim, tipos = null) {
    const client = relGetSupabase();
    if (!client) return [];
    const filialId = relGetFilialAtual();
    const buscaIni = relAdicionarDiasISO(dataInicio, -180);

    let q = client
        .from('rh_absenteismo')
        .select('*')
        .gte('data_inicio', buscaIni)
        .lte('data_inicio', dataFim)
        .order('data_inicio', { ascending: false });

    if (tipos && tipos.length > 0) q = q.in('tipo_registro', tipos);
    if (filialId !== null) q = q.eq('filial_id', filialId);

    const { data, error } = await q;
    if (error) {
        console.warn('[RH Relatórios] Aviso absenteísmo:', error.message);
        return [];
    }
    return data || [];
}

async function buscarFeriasPeriodoRH(dataInicio, dataFim) {
    const client = relGetSupabase();
    if (!client) return [];
    const filialId = relGetFilialAtual();

    let q = client
        .from('rh_ferias')
        .select('*')
        .lte('data_inicio', dataFim)
        .gte('data_fim', dataInicio)
        .order('data_inicio', { ascending: true });

    if (filialId !== null) q = q.eq('filial_id', filialId);

    const { data, error } = await q;
    if (error) {
        console.warn('[RH Relatórios] Aviso férias:', error.message);
        return [];
    }
    return data || [];
}

async function buscarBancoHorasPeriodoRH(dataInicio, dataFim) {
    const client = relGetSupabase();
    if (!client) return [];
    const filialId = relGetFilialAtual();

    let q = client
        .from('rh_banco_horas')
        .select('*')
        .gte('data_extra', dataInicio)
        .lte('data_extra', dataFim)
        .order('data_extra', { ascending: false });

    if (filialId !== null) q = q.eq('filial_id', filialId);

    const { data, error } = await q;
    if (error) {
        console.warn('[RH Relatórios] Aviso banco de horas:', error.message);
        return [];
    }
    return data || [];
}

// ==================== CONSTRUTORES DE RELATÓRIOS ====================

// 1. GERENCIAL EXECUTIVO
async function construirRelatorioGerencialExecutivo(todosColabs, colabsAtivosFiltrados, filtros) {
    const { dataInicio, dataFim, filtroSetor, filtroFuncao } = filtros;
    const absLista = await buscarAbsenteismoPeriodoRH(dataInicio, dataFim, ['ATESTADO', 'LICENCA', 'FALTA']);
    const feriasLista = await buscarFeriasPeriodoRH(dataInicio, dataFim);
    const bhLista = await buscarBancoHorasPeriodoRH(dataInicio, dataFim);

    const mapaColabsTodos = {};
    todosColabs.forEach(c => { mapaColabsTodos[String(c.id)] = c; });

    const setores = {};
    const garantirSetor = nome => {
        if (!setores[nome]) {
            setores[nome] = {
                setor: nome, ativos: 0, admissoes: 0, desligamentos: 0,
                diasAtestado: 0, diasLicenca: 0, faltas: 0, ferias: 0, extrasBH: 0, folhaBase: 0
            };
        }
        return setores[nome];
    };

    colabsAtivosFiltrados.forEach(c => {
        const s = garantirSetor(relObterSetorColaborador(c));
        s.ativos++;
        s.folhaBase += relParseNumero(c.salario_base || c.salario || 0);
    });

    todosColabs.forEach(c => {
        const nomeSetor = relObterSetorColaborador(c);
        if (filtroSetor && nomeSetor !== filtroSetor) return;
        if (filtroFuncao && relObterFuncaoColaborador(c) !== filtroFuncao) return;

        if (c.data_admissao && c.data_admissao >= dataInicio && c.data_admissao <= dataFim) {
            garantirSetor(nomeSetor).admissoes++;
        }
        if (c.data_desligamento && c.data_desligamento >= dataInicio && c.data_desligamento <= dataFim) {
            garantirSetor(nomeSetor).desligamentos++;
        }
    });

    const idsAtivos = new Set(colabsAtivosFiltrados.map(c => String(c.id)));

    absLista.forEach(a => {
        if (!idsAtivos.has(String(a.colaborador_id))) return;
        if (a.data_inicio < dataInicio || a.data_inicio > dataFim) return;
        const c = mapaColabsTodos[String(a.colaborador_id)];
        const s = garantirSetor(relObterSetorColaborador(c));
        if (a.tipo_registro === 'ATESTADO') s.diasAtestado += Math.max(1, parseInt(a.dias_afastamento || 1, 10));
        else if (a.tipo_registro === 'LICENCA') s.diasLicenca += Math.max(1, parseInt(a.dias_afastamento || 1, 10));
        else if (a.tipo_registro === 'FALTA') s.faltas++;
    });

    feriasLista.forEach(f => {
        if (!idsAtivos.has(String(f.colaborador_id))) return;
        const c = mapaColabsTodos[String(f.colaborador_id)];
        garantirSetor(relObterSetorColaborador(c)).ferias++;
    });

    bhLista.forEach(b => {
        if (!idsAtivos.has(String(b.motorista_id))) return;
        const c = mapaColabsTodos[String(b.motorista_id)];
        garantirSetor(relObterSetorColaborador(c)).extrasBH++;
    });

    const listaSetores = Object.values(setores).sort((a, b) => b.ativos - a.ativos);

    let totAtivos = 0, totAdm = 0, totDesl = 0, totAtest = 0, totLic = 0, totFaltas = 0, totFerias = 0, totExtras = 0, totFolha = 0;

    const linhas = listaSetores.map(s => {
        const turnover = s.ativos > 0 ? (((s.admissoes + s.desligamentos) / 2) / s.ativos) * 100 : 0;
        totAtivos += s.ativos;
        totAdm += s.admissoes;
        totDesl += s.desligamentos;
        totAtest += s.diasAtestado;
        totLic += s.diasLicenca;
        totFaltas += s.faltas;
        totFerias += s.ferias;
        totExtras += s.extrasBH;
        totFolha += s.folhaBase;

        return [
            s.setor,
            s.ativos,
            s.admissoes,
            s.desligamentos,
            `${turnover.toFixed(1)}%`,
            s.diasAtestado,
            s.diasLicenca,
            s.faltas,
            s.ferias,
            s.extrasBH,
            relFormatarMoeda(s.folhaBase)
        ];
    });

    const turnoverGeral = totAtivos > 0 ? (((totAdm + totDesl) / 2) / totAtivos) * 100 : 0;

    return {
        titulo: 'Relatório Gerencial Executivo de RH (Por Setor)',
        colunas: ['Setor', 'Ativos', 'Admissões', 'Desligamentos', 'Turnover', 'Dias Atest.', 'Dias Lic.', 'Faltas', 'Férias', 'Extras BH', 'Folha Base (R$)'],
        linhas,
        totais: ['TOTAL GERAL', totAtivos, totAdm, totDesl, `${turnoverGeral.toFixed(1)}%`, totAtest, totLic, totFaltas, totFerias, totExtras, relFormatarMoeda(totFolha)],
        kpis: [
            { label: 'Efetivo Ativo', valor: totAtivos, sub: `${listaSetores.length} setor(es)`, cor: '#3b82f6', icone: 'fas fa-users' },
            { label: 'Turnover no Período', valor: `${turnoverGeral.toFixed(1)}%`, sub: `${totAdm} adm. / ${totDesl} desl.`, cor: '#f59e0b', icone: 'fas fa-exchange-alt' },
            { label: 'Dias Perdidos (Atest.+Faltas)', valor: totAtest + totFaltas, sub: `${totLic} dia(s) de licença`, cor: '#ef4444', icone: 'fas fa-user-clock' },
            { label: 'Folha Base Estimada', valor: relFormatarMoeda(totFolha), sub: `${totExtras} extra(s) BH no período`, cor: '#10b981', icone: 'fas fa-wallet' }
        ],
        grafico: {
            titulo: 'Efetivo Ativo x Dias de Afastamento por Setor',
            labels: listaSetores.slice(0, 10).map(s => s.setor),
            series: [
                { name: 'Ativos', type: 'bar', data: listaSetores.slice(0, 10).map(s => s.ativos), color: '#3b82f6' },
                { name: 'Dias Atest./Faltas', type: 'bar', data: listaSetores.slice(0, 10).map(s => s.diasAtestado + s.faltas), color: '#ef4444' }
            ]
        }
    };
}

// 2. HEADCOUNT COMPLETO
function construirRelatorioHeadcount(colabs, filtros) {
    let totalFolha = 0;
    const porSetor = {};

    const linhas = colabs.map(c => {
        const setor = relObterSetorColaborador(c);
        const funcao = relObterFuncaoColaborador(c);
        const sal = relParseNumero(c.salario_base || c.salario || 0);
        totalFolha += sal;
        porSetor[setor] = (porSetor[setor] || 0) + 1;

        const mat = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-';
        const ativo = relColaboradorAtivo(c);
        return [
            mat,
            c.nome || '-',
            c.cpf || '-',
            funcao,
            setor,
            c.tipo_contrato || '-',
            relFormatarDataBR(c.data_admissao),
            relCalcularTempoCasa(c.data_admissao, c.data_desligamento || filtros.dataFim),
            ativo ? { badge: 'Ativo', cls: 'rel-badge-green' } : { badge: c.status || 'Inativo', cls: 'rel-badge-red' },
            sal > 0 ? relFormatarMoeda(sal) : '-'
        ];
    });

    const setoresArr = Object.entries(porSetor).sort((a, b) => b[1] - a[1]);

    return {
        titulo: 'Quadro de Efetivo (Headcount Completo)',
        colunas: ['Matrícula', 'Colaborador', 'CPF', 'Função', 'Setor', 'Contrato', 'Admissão', 'Tempo de Casa', 'Status', 'Salário Base'],
        linhas,
        totais: ['TOTAL', `${colabs.length} colaborador(es)`, '', '', '', '', '', '', '', relFormatarMoeda(totalFolha)],
        kpis: [
            { label: 'Total Listado', valor: colabs.length, sub: 'Conforme filtros aplicados', cor: '#10b981', icone: 'fas fa-users' },
            { label: 'Setores Representados', valor: setoresArr.length, sub: setoresArr[0] ? `Maior: ${setoresArr[0][0]}` : '-', cor: '#3b82f6', icone: 'fas fa-sitemap' },
            { label: 'Folha Base Total', valor: relFormatarMoeda(totalFolha), sub: 'Soma dos salários cadastrados', cor: '#8b5cf6', icone: 'fas fa-coins' },
            { label: 'Média Salarial', valor: relFormatarMoeda(colabs.length ? totalFolha / colabs.length : 0), sub: 'Base cadastral', cor: '#f59e0b', icone: 'fas fa-calculator' }
        ],
        grafico: {
            titulo: 'Distribuição do Efetivo por Setor',
            labels: setoresArr.slice(0, 10).map(x => x[0]),
            series: [{ name: 'Colaboradores', type: 'bar', data: setoresArr.slice(0, 10).map(x => x[1]), color: '#10b981' }]
        }
    };
}

// 3. TURNOVER
function construirRelatorioTurnover(todosColabs, filtros) {
    const { dataInicio, dataFim, filtroSetor, filtroFuncao } = filtros;
    const eventos = [];
    let admissoes = 0, desligamentos = 0, ativosBase = 0;

    todosColabs.forEach(c => {
        const setor = relObterSetorColaborador(c);
        const funcao = relObterFuncaoColaborador(c);
        if (filtroSetor && setor !== filtroSetor) return;
        if (filtroFuncao && funcao !== filtroFuncao) return;

        if (relColaboradorAtivo(c)) ativosBase++;

        const mat = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-';
        if (c.data_admissao && c.data_admissao >= dataInicio && c.data_admissao <= dataFim) {
            admissoes++;
            eventos.push({
                dataOrd: c.data_admissao,
                linha: [
                    relFormatarDataBR(c.data_admissao),
                    { badge: 'Admissão', cls: 'rel-badge-green' },
                    mat,
                    c.nome || '-',
                    funcao,
                    setor,
                    relCalcularTempoCasa(c.data_admissao, dataFim),
                    c.status || 'Ativo'
                ]
            });
        }
        if (c.data_desligamento && c.data_desligamento >= dataInicio && c.data_desligamento <= dataFim) {
            desligamentos++;
            eventos.push({
                dataOrd: c.data_desligamento,
                linha: [
                    relFormatarDataBR(c.data_desligamento),
                    { badge: 'Desligamento', cls: 'rel-badge-red' },
                    mat,
                    c.nome || '-',
                    funcao,
                    setor,
                    relCalcularTempoCasa(c.data_admissao, c.data_desligamento),
                    [c.tipo_desligamento, c.motivo_desligamento].filter(Boolean).join(' - ') || c.status || 'Desligado'
                ]
            });
        }
    });

    eventos.sort((a, b) => b.dataOrd.localeCompare(a.dataOrd));
    const taxaTurnover = ativosBase > 0 ? (((admissoes + desligamentos) / 2) / ativosBase) * 100 : 0;

    return {
        titulo: 'Relatório de Turnover (Admissões & Desligamentos)',
        colunas: ['Data Evento', 'Movimentação', 'Matrícula', 'Colaborador', 'Função', 'Setor', 'Tempo de Casa', 'Motivo / Status'],
        linhas: eventos.map(e => e.linha),
        kpis: [
            { label: 'Admissões', valor: admissoes, sub: 'Entradas no período', cor: '#10b981', icone: 'fas fa-user-plus' },
            { label: 'Desligamentos', valor: desligamentos, sub: 'Saídas no período', cor: '#ef4444', icone: 'fas fa-user-minus' },
            { label: 'Saldo Líquido', valor: admissoes - desligamentos, sub: `Efetivo base: ${ativosBase}`, cor: '#3b82f6', icone: 'fas fa-balance-scale' },
            { label: 'Índice de Turnover', valor: `${taxaTurnover.toFixed(2)}%`, sub: '((Adm + Desl) / 2) / Efetivo', cor: '#f59e0b', icone: 'fas fa-percentage' }
        ],
        grafico: {
            titulo: 'Comparativo de Movimentações no Período',
            labels: ['Admissões', 'Desligamentos'],
            series: [{ name: 'Quantidade', type: 'bar', data: [admissoes, desligamentos], color: '#f59e0b' }]
        }
    };
}

// 4. ANIVERSARIANTES
function construirRelatorioAniversariantes(colabs, filtros) {
    const [, mesIni, diaIni] = filtros.dataInicio.split('-').map(Number);
    const [, mesFim, diaFim] = filtros.dataFim.split('-').map(Number);
    const mdIni = mesIni * 100 + diaIni;
    const mdFim = mesFim * 100 + diaFim;
    const anoRef = new Date().getFullYear();

    const lista = [];
    const porMes = {};

    colabs.forEach(c => {
        const dtNasc = c.data_nascimento || c.nascimento;
        if (!dtNasc) return;
        const [anoN, mesN, diaN] = String(dtNasc).split('T')[0].split('-').map(Number);
        if (!mesN || !diaN) return;
        const md = mesN * 100 + diaN;

        const dentro = mdIni <= mdFim ? (md >= mdIni && md <= mdFim) : (md >= mdIni || md <= mdFim);
        if (!dentro) return;

        const mesChave = String(mesN).padStart(2, '0');
        porMes[mesChave] = (porMes[mesChave] || 0) + 1;

        lista.push({
            md,
            linha: [
                `${String(diaN).padStart(2, '0')}/${mesChave}`,
                c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-',
                c.nome || '-',
                relObterFuncaoColaborador(c),
                relObterSetorColaborador(c),
                relFormatarDataBR(dtNasc),
                `${anoRef - anoN} anos`,
                c.telefone || c.celular || '-'
            ]
        });
    });

    lista.sort((a, b) => a.md - b.md);
    const mesesOrd = Object.keys(porMes).sort();

    return {
        titulo: 'Relatório de Aniversariantes',
        colunas: ['Dia / Mês', 'Matrícula', 'Colaborador', 'Função', 'Setor', 'Data Nascimento', 'Idade', 'Contato'],
        linhas: lista.map(x => x.linha),
        kpis: [
            { label: 'Aniversariantes', valor: lista.length, sub: 'No intervalo selecionado', cor: '#ec4899', icone: 'fas fa-birthday-cake' },
            { label: 'Base Analisada', valor: colabs.length, sub: 'Colaboradores filtrados', cor: '#3b82f6', icone: 'fas fa-users' },
            { label: 'Meses Abrangidos', valor: mesesOrd.length, sub: mesesOrd.join(', ') || '-', cor: '#10b981', icone: 'fas fa-calendar-alt' },
            { label: 'Próximo / Primeiro', valor: lista[0] ? lista[0].linha[0] : '-', sub: lista[0] ? lista[0].linha[2] : 'Nenhum', cor: '#f59e0b', icone: 'fas fa-gift' }
        ]
    };
}

// 5. RELATÓRIO DE HHT (HOMENS-HORA TRABALHADAS)
async function construirRelatorioHHT(colabs, filtros) {
    const client = relGetSupabase();
    const { dataInicio, dataFim } = filtros;
    const filialId = relGetFilialAtual();

    let qCfg = client.from('rh_escalas_config').select('*');
    if (filialId !== null) qCfg = qCfg.eq('filial_id', filialId);
    const { data: cfgsData } = await qCfg;
    const configMap = {};
    (cfgsData || []).forEach(c => { configMap[String(c.colaborador_id)] = c; });

    let qEsc = client.from('rh_escalas').select('*').gte('data', dataInicio).lte('data', dataFim);
    if (filialId !== null) qEsc = qEsc.eq('filial_id', filialId);
    const { data: escData } = await qEsc;
    const escalasMap = {};
    (escData || []).forEach(e => { escalasMap[`${String(e.colaborador_id)}_${e.data}`] = e; });

    const absData = await buscarAbsenteismoPeriodoRH(dataInicio, dataFim, ['ATESTADO', 'LICENCA', 'FALTA']);
    const absMap = {};
    absData.forEach(reg => {
        if (!reg.data_inicio || !reg.colaborador_id) return;
        const qtd = (reg.tipo_registro === 'ATESTADO' || reg.tipo_registro === 'LICENCA')
            ? Math.max(1, parseInt(reg.dias_afastamento || 1, 10))
            : 1;
        for (let i = 0; i < qtd; i++) {
            const diaIso = relAdicionarDiasISO(reg.data_inicio, i);
            if (diaIso >= dataInicio && diaIso <= dataFim) {
                absMap[`${String(reg.colaborador_id)}_${diaIso}`] = reg;
            }
        }
    });

    const feriasData = await buscarFeriasPeriodoRH(dataInicio, dataFim);
    const feriasMap = {};
    feriasData.forEach(f => {
        if (!f.data_inicio || !f.data_fim || !f.colaborador_id) return;
        if (!['Aprovada', 'Em Gozo', 'Concluída'].includes(f.status)) return;
        let cur = f.data_inicio < dataInicio ? dataInicio : f.data_inicio;
        const fim = f.data_fim > dataFim ? dataFim : f.data_fim;
        let seg = 0;
        while (cur <= fim && seg < 90) {
            feriasMap[`${String(f.colaborador_id)}_${cur}`] = f;
            cur = relAdicionarDiasISO(cur, 1);
            seg++;
        }
    });

    const bhData = await buscarBancoHorasPeriodoRH(dataInicio, dataFim);
    const bhPorColab = {};
    bhData.forEach(b => {
        const k = String(b.motorista_id);
        bhPorColab[k] = (bhPorColab[k] || 0) + 1;
    });

    const datasPeriodo = [];
    let curDt = dataInicio;
    let guard = 0;
    while (curDt <= dataFim && guard < 366) {
        datasPeriodo.push(curDt);
        curDt = relAdicionarDiasISO(curDt, 1);
        guard++;
    }

    let totDiasTrab = 0, totFolgas = 0, totFerias = 0, totAtest = 0, totLic = 0, totFaltas = 0, totExtras = 0, totHHT = 0;
    const hhtPorSetor = {};

    const linhas = colabs.map(c => {
        const idStr = String(c.id);
        const cfg = configMap[idStr];
        let diasTrab = 0, folgas = 0, ferias = 0, atestados = 0, licencas = 0, faltas = 0, hhtColab = 0;

        datasPeriodo.forEach(dStr => {
            if (c.data_admissao && dStr < c.data_admissao) return;
            if (c.data_desligamento && dStr > c.data_desligamento) return;

            const key = `${idStr}_${dStr}`;
            if (feriasMap[key]) { ferias++; return; }
            if (absMap[key]) {
                const t = absMap[key].tipo_registro;
                if (t === 'ATESTADO') atestados++;
                else if (t === 'LICENCA') licencas++;
                else faltas++;
                return;
            }

            let status = null;
            let horasDia = 0;

            if (escalasMap[key]) {
                status = escalasMap[key].status;
                horasDia = relParseHorasJornada(escalasMap[key].jornada_horas) || (['D', 'N'].includes(status) ? 12 : 8);
            } else if (cfg && (!cfg.data_ancora || dStr >= cfg.data_ancora)) {
                const dt = new Date(dStr + 'T00:00:00');
                const dtAnc = new Date((cfg.data_ancora || dStr) + 'T00:00:00');
                const dow = dt.getDay();
                const diff = Math.floor((dt - dtAnc) / 86400000);
                const mod = cfg.modelo_escala;
                const tt = cfg.turno_tipo || 'D';

                if (mod === '5x2') status = (dow === 0 || dow === 6) ? 'F' : (tt || 'T');
                else if (mod === '6x1') status = dow === 0 ? 'DSR' : (tt || 'T');
                else if (mod === '4x2') status = (((diff % 6) + 6) % 6) < 4 ? tt : 'F';
                else if (mod === '4x4') status = (((diff % 8) + 8) % 8) < 4 ? tt : 'F';
                else if (mod === '12x36') status = (((diff % 2) + 2) % 2) === 0 ? tt : 'F';
                else if (mod === '6x2') status = (((diff % 8) + 8) % 8) < 6 ? (tt || 'M') : 'F';

                if (cfg.horario && cfg.horario.includes('Sex 07:00-16:00')) {
                    horasDia = dow === 5 ? 8 : 9;
                } else {
                    horasDia = relParseHorasJornada(cfg.jornada_horas) || (['D', 'N'].includes(status) ? 12 : 8);
                }
            } else {
                const dow = new Date(dStr + 'T00:00:00').getDay();
                status = (dow === 0 || dow === 6) ? 'F' : 'T';
                horasDia = 8;
            }

            if (['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(status)) {
                diasTrab++;
                hhtColab += horasDia;
            } else if (['F', 'DSR', 'FER'].includes(status)) {
                folgas++;
            } else if (status === 'FE') ferias++;
            else if (status === 'AT') atestados++;
            else if (status === 'LIC') licencas++;
            else if (status === 'FA') faltas++;
        });

        const extras = bhPorColab[idStr] || 0;
        const setor = relObterSetorColaborador(c);
        hhtPorSetor[setor] = (hhtPorSetor[setor] || 0) + hhtColab;

        totDiasTrab += diasTrab;
        totFolgas += folgas;
        totFerias += ferias;
        totAtest += atestados;
        totLic += licencas;
        totFaltas += faltas;
        totExtras += extras;
        totHHT += hhtColab;

        return [
            c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-',
            c.nome || '-',
            relObterFuncaoColaborador(c),
            setor,
            cfg ? `${cfg.modelo_escala} (${cfg.jornada_horas})` : 'Padrão 5x2',
            diasTrab,
            folgas,
            ferias,
            atestados,
            licencas,
            faltas,
            extras,
            `${hhtColab.toLocaleString('pt-BR')}h`
        ];
    });

    const setoresHHT = Object.entries(hhtPorSetor).sort((a, b) => b[1] - a[1]);
    const diasPotenciais = totDiasTrab + totAtest + totFaltas;
    const taxaPresenca = diasPotenciais > 0 ? (totDiasTrab / diasPotenciais) * 100 : 100;

    return {
        titulo: 'Relatório Gerencial de HHT (Homens-Hora Trabalhadas)',
        colunas: ['Matrícula', 'Colaborador', 'Função', 'Setor', 'Escala', 'Trab.', 'Folgas', 'Férias', 'Atest.', 'Lic.', 'Faltas', 'Extras BH', 'HHT Total'],
        linhas,
        totais: ['TOTAL', `${colabs.length} colab.`, '', '', '', totDiasTrab, totFolgas, totFerias, totAtest, totLic, totFaltas, totExtras, `${totHHT.toLocaleString('pt-BR')}h`],
        kpis: [
            { label: 'HHT Total no Período', valor: `${totHHT.toLocaleString('pt-BR')}h`, sub: `${datasPeriodo.length} dia(s) analisados`, cor: '#06b6d4', icone: 'fas fa-clock' },
            { label: 'Dias Trabalhados', valor: totDiasTrab.toLocaleString('pt-BR'), sub: `Média: ${colabs.length ? (totHHT / colabs.length).toFixed(1) : 0}h/colab`, cor: '#10b981', icone: 'fas fa-briefcase' },
            { label: 'Taxa de Presença', valor: `${taxaPresenca.toFixed(1)}%`, sub: `${totAtest} atest. / ${totFaltas} faltas / ${totLic} lic.`, cor: '#3b82f6', icone: 'fas fa-user-check' },
            { label: 'Extras (Banco Horas)', valor: totExtras, sub: 'Convocações registradas', cor: '#a855f7', icone: 'fas fa-business-time' }
        ],
        grafico: {
            titulo: 'HHT Consolidado por Setor (Horas)',
            labels: setoresHHT.slice(0, 10).map(x => x[0]),
            series: [{ name: 'HHT (Horas)', type: 'bar', data: setoresHHT.slice(0, 10).map(x => x[1]), color: '#06b6d4' }]
        }
    };
}

// 6. BANCO DE HORAS & EXTRAS
async function construirRelatorioBancoHoras(colabs, filtros) {
    const { dataInicio, dataFim } = filtros;
    const colabMap = {};
    colabs.forEach(c => { colabMap[String(c.id)] = c; });

    const bhConvocados = await buscarBancoHorasPeriodoRH(dataInicio, dataFim);
    const absBH = await buscarAbsenteismoPeriodoRH(dataInicio, dataFim, ['BANCO_HORAS']);

    const linhas = [];
    let totalConvocacoes = 0, totalHorasManuais = 0;

    bhConvocados.forEach(b => {
        const c = colabMap[String(b.motorista_id)];
        if (!c) return;
        totalConvocacoes++;
        linhas.push([
            relFormatarDataBR(b.data_extra),
            c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-',
            c.nome || '-',
            relObterSetorColaborador(c),
            { badge: 'Convocação Extra', cls: 'rel-badge-green' },
            b.caminhao_placa || '-',
            b.turno || '-',
            '1 dia extra'
        ]);
    });

    absBH.forEach(a => {
        const c = colabMap[String(a.colaborador_id)];
        if (!c || a.data_inicio < dataInicio || a.data_inicio > dataFim) return;
        const hrs = relParseNumero(a.quantidade_horas);
        totalHorasManuais += hrs;
        linhas.push([
            relFormatarDataBR(a.data_inicio),
            c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-',
            c.nome || '-',
            relObterSetorColaborador(c),
            { badge: 'Lançamento BH', cls: 'rel-badge-blue' },
            a.motivo || '-',
            '-',
            `${hrs}h`
        ]);
    });

    return {
        titulo: 'Relatório de Banco de Horas & Convocações Extras',
        colunas: ['Data', 'Matrícula', 'Colaborador', 'Setor', 'Origem', 'Atividade / Motivo', 'Turno', 'Horas / Qtd'],
        linhas,
        kpis: [
            { label: 'Total de Registros', valor: linhas.length, sub: 'No período selecionado', cor: '#8b5cf6', icone: 'fas fa-list' },
            { label: 'Convocações Extras', valor: totalConvocacoes, sub: 'Dias trabalhados em folga', cor: '#10b981', icone: 'fas fa-calendar-plus' },
            { label: 'Horas Lançadas (BH)', valor: `${totalHorasManuais.toFixed(1)}h`, sub: 'Créditos/Débitos manuais', cor: '#3b82f6', icone: 'fas fa-clock' },
            { label: 'Efetivo Filtrado', valor: colabs.length, sub: 'Colaboradores elegíveis', cor: '#f59e0b', icone: 'fas fa-users' }
        ]
    };
}

// 7, 8, 9. ABSENTEÍSMO GERAL / ATESTADOS & INSS / LICENÇAS
async function construirRelatorioAbsenteismo(colabs, filtros, modo) {
    const { dataInicio, dataFim } = filtros;
    const colabMap = {};
    colabs.forEach(c => { colabMap[String(c.id)] = c; });

    const tiposBusca = modo === 'ATESTADO' ? ['ATESTADO'] : (modo === 'LICENCA' ? ['LICENCA'] : ['ATESTADO', 'LICENCA', 'FALTA']);
    const registros = await buscarAbsenteismoPeriodoRH(dataInicio, dataFim, tiposBusca);

    const filtrados = registros.filter(r => colabMap[String(r.colaborador_id)] && r.data_inicio >= dataInicio && r.data_inicio <= dataFim);

    let totalDias = 0, totalINSS = 0, totalAtestados = 0, totalLicencas = 0, totalFaltas = 0, totalComAnexo = 0;
    const porMotivo = {};

    const linhas = filtrados.map(r => {
        const c = colabMap[String(r.colaborador_id)];
        const mat = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-';
        const dias = (r.tipo_registro === 'ATESTADO' || r.tipo_registro === 'LICENCA')
            ? Math.max(1, parseInt(r.dias_afastamento || 1, 10))
            : 1;
        totalDias += dias;
        if (r.anexo_url) totalComAnexo++;

        const ehINSS = r.tipo_registro === 'ATESTADO' && (dias >= 15 || r.afastamento_inss === true);
        if (ehINSS) totalINSS++;
        if (r.tipo_registro === 'ATESTADO') totalAtestados++;
        else if (r.tipo_registro === 'LICENCA') totalLicencas++;
        else if (r.tipo_registro === 'FALTA') totalFaltas++;

        const chaveGraf = r.cid ? `CID ${r.cid}` : (r.motivo || r.tipo_registro);
        porMotivo[chaveGraf] = (porMotivo[chaveGraf] || 0) + dias;

        if (modo === 'ATESTADO') {
            return [
                relFormatarDataBR(r.data_inicio),
                mat,
                c.nome || '-',
                relObterSetorColaborador(c),
                r.cid || 'N/A',
                r.medico_nome || '-',
                r.medico_crm || '-',
                dias,
                relFormatarDataBR(r.data_retorno),
                ehINSS ? { badge: 'INSS (>= 15d)', cls: 'rel-badge-purple' } : { badge: 'Empresa', cls: 'rel-badge-blue' },
                r.status_retorno_rh || (dias > 7 ? 'Aguardando RH' : 'Liberado')
            ];
        }

        if (modo === 'LICENCA') {
            return [
                relFormatarDataBR(r.data_inicio),
                mat,
                c.nome || '-',
                relObterSetorColaborador(c),
                { badge: r.motivo || 'Licença', cls: 'rel-badge-purple' },
                dias,
                relFormatarDataBR(r.data_retorno),
                r.anexo_url ? { badge: 'Anexado', cls: 'rel-badge-green' } : { badge: 'Pendente', cls: 'rel-badge-amber' },
                r.observacoes || '-'
            ];
        }

        const badgeTipo = r.tipo_registro === 'ATESTADO'
            ? { badge: ehINSS ? 'Atestado (INSS)' : 'Atestado', cls: ehINSS ? 'rel-badge-purple' : 'rel-badge-blue' }
            : (r.tipo_registro === 'LICENCA'
                ? { badge: 'Licença', cls: 'rel-badge-purple' }
                : { badge: 'Falta', cls: 'rel-badge-red' });

        return [
            relFormatarDataBR(r.data_inicio),
            mat,
            c.nome || '-',
            relObterSetorColaborador(c),
            badgeTipo,
            r.cid ? `[${r.cid}] ${r.motivo || ''}` : (r.motivo || '-'),
            dias,
            relFormatarDataBR(r.data_retorno),
            r.anexo_url ? 'Sim' : 'Não'
        ];
    });

    const motivosOrd = Object.entries(porMotivo).sort((a, b) => b[1] - a[1]).slice(0, 8);

    if (modo === 'ATESTADO') {
        return {
            titulo: 'Controle de Atestados Médicos & Afastamentos INSS',
            colunas: ['Início', 'Matrícula', 'Colaborador', 'Setor', 'CID', 'Médico', 'CRM', 'Dias', 'Retorno', 'Enquadramento', 'Status RH'],
            linhas,
            totais: ['TOTAL', '', `${filtrados.length} atestado(s)`, '', '', '', '', totalDias, '', `${totalINSS} INSS`, ''],
            kpis: [
                { label: 'Total de Atestados', valor: filtrados.length, sub: 'No período filtrado', cor: '#3b82f6', icone: 'fas fa-notes-medical' },
                { label: 'Dias Afastados', valor: totalDias, sub: `Média: ${filtrados.length ? (totalDias / filtrados.length).toFixed(1) : 0}d/atestado`, cor: '#f97316', icone: 'fas fa-calendar-times' },
                { label: 'Afastamentos INSS', valor: totalINSS, sub: 'Atestados >= 15 dias', cor: '#a855f7', icone: 'fas fa-hospital-user' },
                { label: 'Com Documento Anexo', valor: totalComAnexo, sub: `${filtrados.length - totalComAnexo} sem anexo`, cor: '#10b981', icone: 'fas fa-paperclip' }
            ],
            grafico: {
                titulo: 'Dias Afastados por CID / Motivo (Top 8)',
                labels: motivosOrd.map(x => x[0]),
                series: [{ name: 'Dias', type: 'bar', data: motivosOrd.map(x => x[1]), color: '#f97316' }]
            }
        };
    }

    if (modo === 'LICENCA') {
        return {
            titulo: 'Controle de Licenças (Paternidade, Maternidade e Outras)',
            colunas: ['Início', 'Matrícula', 'Colaborador', 'Setor', 'Tipo de Licença', 'Dias', 'Retorno Previsto', 'Comprovante', 'Observações'],
            linhas,
            totais: ['TOTAL', '', `${filtrados.length} licença(s)`, '', '', totalDias, '', `${totalComAnexo} anexado(s)`, ''],
            kpis: [
                { label: 'Total de Licenças', valor: filtrados.length, sub: 'No período selecionado', cor: '#a855f7', icone: 'fas fa-file-signature' },
                { label: 'Total de Dias', valor: totalDias, sub: 'Dias concedidos em licença', cor: '#3b82f6', icone: 'fas fa-calendar-check' },
                { label: 'Com Anexo', valor: totalComAnexo, sub: 'Certidões / documentos', cor: '#10b981', icone: 'fas fa-paperclip' },
                { label: 'Sem Anexo', valor: filtrados.length - totalComAnexo, sub: 'Pendentes de documentação', cor: '#f59e0b', icone: 'fas fa-exclamation-circle' }
            ],
            grafico: {
                titulo: 'Dias de Licença por Tipo',
                labels: motivosOrd.map(x => x[0]),
                series: [{ name: 'Dias', type: 'bar', data: motivosOrd.map(x => x[1]), color: '#a855f7' }]
            }
        };
    }

    return {
        titulo: 'Relatório Consolidado de Absenteísmo',
        colunas: ['Data Início', 'Matrícula', 'Colaborador', 'Setor', 'Tipo', 'CID / Motivo', 'Dias', 'Retorno', 'Anexo'],
        linhas,
        totais: ['TOTAL', '', `${filtrados.length} ocorrência(s)`, '', '', '', totalDias, '', `${totalComAnexo} anexo(s)`],
        kpis: [
            { label: 'Total Ocorrências', valor: filtrados.length, sub: `${totalAtestados} atest. • ${totalLicencas} lic. • ${totalFaltas} faltas`, cor: '#ef4444', icone: 'fas fa-user-clock' },
            { label: 'Dias Perdidos / Afast.', valor: totalDias, sub: 'Soma do período', cor: '#f59e0b', icone: 'fas fa-calendar-minus' },
            { label: 'Casos INSS', valor: totalINSS, sub: 'Atestados >= 15 dias', cor: '#a855f7', icone: 'fas fa-hospital-user' },
            { label: 'Documentação Anexa', valor: `${filtrados.length ? Math.round((totalComAnexo / filtrados.length) * 100) : 0}%`, sub: `${totalComAnexo} de ${filtrados.length} registros`, cor: '#10b981', icone: 'fas fa-paperclip' }
        ],
        grafico: {
            titulo: 'Top Causas de Afastamento (Dias)',
            labels: motivosOrd.map(x => x[0]),
            series: [{ name: 'Dias', type: 'bar', data: motivosOrd.map(x => x[1]), color: '#ef4444' }]
        }
    };
}

// 10. VENCIMENTOS DE ASO, CNH, TOXICOLÓGICO E CURSOS
function construirRelatorioVencimentosDocs(colabs) {
    const itens = [];
    let vencidos = 0, vence30 = 0, vence60 = 0, regulares = 0;
    const vencidosPorTipo = {};
    const aVencer30PorTipo = {};

    const registrarItem = (c, tipoDoc, dataIso) => {
        if (!dataIso) return;
        const dias = relDiasParaVencer(dataIso);
        if (dias === null) return;

        let badge;
        if (dias < 0) {
            vencidos++;
            vencidosPorTipo[tipoDoc] = (vencidosPorTipo[tipoDoc] || 0) + 1;
            badge = { badge: 'Vencido', cls: 'rel-badge-red' };
        } else if (dias <= 30) {
            vence30++;
            aVencer30PorTipo[tipoDoc] = (aVencer30PorTipo[tipoDoc] || 0) + 1;
            badge = { badge: 'Vence <= 30d', cls: 'rel-badge-amber' };
        } else if (dias <= 60) {
            vence60++;
            badge = { badge: 'Vence <= 60d', cls: 'rel-badge-blue' };
        } else {
            regulares++;
            badge = { badge: 'Regular', cls: 'rel-badge-green' };
        }

        itens.push({
            diasOrd: dias,
            linha: [
                c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-',
                c.nome || '-',
                relObterFuncaoColaborador(c),
                relObterSetorColaborador(c),
                tipoDoc,
                relFormatarDataBR(dataIso),
                dias < 0 ? `${Math.abs(dias)}d atrás` : `${dias} dia(s)`,
                badge
            ]
        });
    };

    colabs.forEach(c => {
        registrarItem(c, 'ASO', c.aso_vencimento);
        registrarItem(c, 'CNH', c.cnh_vencimento);
        registrarItem(c, 'Toxicológico', c.toxicologico_vencimento);
        if (c.cursos_vencimentos && typeof c.cursos_vencimentos === 'object') {
            Object.entries(c.cursos_vencimentos).forEach(([nomeCurso, dtCurso]) => {
                registrarItem(c, `Curso: ${nomeCurso}`, dtCurso);
            });
        }
    });

    itens.sort((a, b) => a.diasOrd - b.diasOrd);

    const tiposGrafico = [...new Set([...Object.keys(vencidosPorTipo), ...Object.keys(aVencer30PorTipo)])].slice(0, 10);

    return {
        titulo: 'Controle de Vencimentos (ASO, CNH, Toxicológico e Cursos)',
        colunas: ['Matrícula', 'Colaborador', 'Função', 'Setor', 'Documento / Curso', 'Vencimento', 'Prazo', 'Situação'],
        linhas: itens.map(x => x.linha),
        kpis: [
            { label: 'Vencidos', valor: vencidos, sub: 'Ação imediata necessária', cor: '#ef4444', icone: 'fas fa-exclamation-triangle' },
            { label: 'Vencem em até 30d', valor: vence30, sub: 'Programar renovação', cor: '#f59e0b', icone: 'fas fa-clock' },
            { label: 'Vencem em 31 a 60d', valor: vence60, sub: 'Acompanhamento preventivo', cor: '#3b82f6', icone: 'fas fa-calendar-alt' },
            { label: 'Regulares (> 60d)', valor: regulares, sub: `${itens.length} itens monitorados`, cor: '#10b981', icone: 'fas fa-check-circle' }
        ],
        grafico: tiposGrafico.length > 0 ? {
            titulo: 'Pendências Críticas por Tipo de Documento / Curso',
            labels: tiposGrafico,
            series: [
                { name: 'Vencidos', type: 'bar', data: tiposGrafico.map(t => vencidosPorTipo[t] || 0), color: '#ef4444' },
                { name: 'Vencem <= 30d', type: 'bar', data: tiposGrafico.map(t => aVencer30PorTipo[t] || 0), color: '#f59e0b' }
            ]
        } : null
    };
}

// 11. FÉRIAS
async function construirRelatorioFerias(colabs, filtros) {
    const { dataInicio, dataFim } = filtros;
    const colabMap = {};
    colabs.forEach(c => { colabMap[String(c.id)] = c; });

    const lista = await buscarFeriasPeriodoRH(dataInicio, dataFim);
    const filtradas = lista.filter(f => colabMap[String(f.colaborador_id)]);

    let totalDias = 0, emGozo = 0, aprovadas = 0, comAbono = 0;

    const hojeIso = relIsoHoje();
    const linhas = filtradas.map(f => {
        const c = colabMap[String(f.colaborador_id)];
        const mat = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-';
        let dias = parseInt(f.dias_ferias || f.dias_gozo || f.quantidade_dias || 0, 10);
        if (!dias && f.data_inicio && f.data_fim) {
            dias = Math.max(1, Math.round((new Date(f.data_fim + 'T00:00:00') - new Date(f.data_inicio + 'T00:00:00')) / 86400000) + 1);
        }

        const dtIni = f.data_inicio ? String(f.data_inicio).split('T')[0] : '';
        const dtFim = f.data_fim ? String(f.data_fim).split('T')[0] : '';
        let statusEfetivo = f.status || 'Programada';
        if (dtIni && dtFim) {
            if (statusEfetivo === 'Aprovada' && dtIni <= hojeIso && dtFim >= hojeIso) {
                statusEfetivo = 'Em Gozo';
            } else if ((statusEfetivo === 'Aprovada' || statusEfetivo === 'Em Gozo') && dtFim < hojeIso) {
                statusEfetivo = 'Concluída';
            }
        }

        totalDias += dias;
        if (statusEfetivo === 'Em Gozo') emGozo++;
        if (statusEfetivo === 'Aprovada') aprovadas++;

        const diasAbonoNum = parseInt(f.dias_abono || 0, 10);
        const temAbono = Boolean(f.abono_pecuniario || f.vender_dias || diasAbonoNum > 0);
        if (temAbono) comAbono++;
        const textoAbono = temAbono ? (diasAbonoNum > 0 ? `${diasAbonoNum}d` : 'Sim') : 'Não';

        const periodoAqTexto = f.periodo_aquisitivo
            || ((f.periodo_aquisitivo_inicio && f.periodo_aquisitivo_fim)
                ? `${relFormatarDataBR(f.periodo_aquisitivo_inicio)} a ${relFormatarDataBR(f.periodo_aquisitivo_fim)}`
                : '-');

        const badgeCls = statusEfetivo === 'Em Gozo' ? 'rel-badge-green'
            : (statusEfetivo === 'Aprovada' ? 'rel-badge-blue'
            : (statusEfetivo === 'Concluída' ? 'rel-badge-slate' : 'rel-badge-amber'));

        return [
            mat,
            c.nome || '-',
            relObterSetorColaborador(c),
            periodoAqTexto,
            relFormatarDataBR(f.data_inicio),
            relFormatarDataBR(f.data_fim),
            dias,
            textoAbono,
            { badge: statusEfetivo, cls: badgeCls }
        ];
    });

    return {
        titulo: 'Relatório de Férias Programadas e Em Gozo',
        colunas: ['Matrícula', 'Colaborador', 'Setor', 'Período Aquisitivo', 'Início', 'Fim', 'Dias', 'Abono', 'Status'],
        linhas,
        totais: ['TOTAL', `${filtradas.length} registro(s)`, '', '', '', '', totalDias, `${comAbono} c/ abono`, ''],
        kpis: [
            { label: 'Férias no Período', valor: filtradas.length, sub: 'Colaboradores programados', cor: '#eab308', icone: 'fas fa-umbrella-beach' },
            { label: 'Em Gozo', valor: emGozo, sub: `${aprovadas} aprovada(s)`, cor: '#10b981', icone: 'fas fa-sun' },
            { label: 'Total de Dias', valor: totalDias, sub: 'Dias de descanso somados', cor: '#3b82f6', icone: 'fas fa-calendar-day' },
            { label: 'Com Abono Pecuniário', valor: comAbono, sub: 'Venda de dias', cor: '#8b5cf6', icone: 'fas fa-hand-holding-usd' }
        ]
    };
}

// 12. PLANO DE SAÚDE (lendo coluna real `plano_saude` = 'Sim' | 'Não')
function construirRelatorioPlanoSaude(colabs) {
    const porSetor = {};
    const beneficiarios = colabs.filter(c => String(c.plano_saude || '').trim().toLowerCase() === 'sim');
    const semPlano = colabs.length - beneficiarios.length;

    const linhas = beneficiarios.map(c => {
        const setor = relObterSetorColaborador(c);
        porSetor[setor] = (porSetor[setor] || 0) + 1;

        return [
            c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-',
            c.nome || '-',
            c.cpf || '-',
            relObterFuncaoColaborador(c),
            setor,
            c.tipo_contrato || '-',
            relFormatarDataBR(c.data_admissao),
            c.telefone || '-',
            { badge: 'Plano Ativo', cls: 'rel-badge-green' }
        ];
    });

    const setoresOrd = Object.entries(porSetor).sort((a, b) => b[1] - a[1]);
    const pctAdesao = colabs.length > 0 ? Math.round((beneficiarios.length / colabs.length) * 100) : 0;

    return {
        titulo: 'Relatório de Colaboradores no Plano de Saúde',
        colunas: ['Matrícula', 'Colaborador', 'CPF', 'Função', 'Setor', 'Contrato', 'Admissão', 'Telefone', 'Plano de Saúde'],
        linhas,
        totais: ['TOTAL', `${beneficiarios.length} titular(es) ativo(s)`, '', '', '', '', '', '', `${pctAdesao}% adesão`],
        kpis: [
            { label: 'Ativos no Plano', valor: beneficiarios.length, sub: `${pctAdesao}% do efetivo filtrado`, cor: '#14b8a6', icone: 'fas fa-heartbeat' },
            { label: 'Sem Plano de Saúde', valor: semPlano, sub: 'Marcados como "Não"', cor: '#64748b', icone: 'fas fa-user-times' },
            { label: 'Setores Atendidos', valor: setoresOrd.length, sub: setoresOrd[0] ? `Maior: ${setoresOrd[0][0]} (${setoresOrd[0][1]})` : '-', cor: '#3b82f6', icone: 'fas fa-sitemap' },
            { label: 'Base Analisada', valor: colabs.length, sub: 'Colaboradores no filtro', cor: '#10b981', icone: 'fas fa-users' }
        ],
        grafico: {
            titulo: 'Adesão ao Plano de Saúde por Setor',
            labels: setoresOrd.slice(0, 10).map(x => x[0]),
            series: [{ name: 'Ativos no Plano', type: 'bar', data: setoresOrd.slice(0, 10).map(x => x[1]), color: '#14b8a6' }]
        }
    };
}

// 13. SINDICATO (lendo coluna real `ativo_sindicato` = 'Sim' | 'Não')
function construirRelatorioSindicato(colabs) {
    let totalFolhaBase = 0;
    const porSetor = {};
    const sindicalizados = colabs.filter(c => String(c.ativo_sindicato || '').trim().toLowerCase() === 'sim');
    const naoSindicalizados = colabs.length - sindicalizados.length;

    const linhas = sindicalizados.map(c => {
        const setor = relObterSetorColaborador(c);
        const salario = relParseNumero(c.salario_base || 0);
        totalFolhaBase += salario;
        porSetor[setor] = (porSetor[setor] || 0) + 1;

        return [
            c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-',
            c.nome || '-',
            c.cpf || '-',
            relObterFuncaoColaborador(c),
            setor,
            c.tipo_contrato || '-',
            relFormatarDataBR(c.data_admissao),
            salario > 0 ? relFormatarMoeda(salario) : '-',
            { badge: 'Ativo no Sindicato', cls: 'rel-badge-purple' }
        ];
    });

    const setoresOrd = Object.entries(porSetor).sort((a, b) => b[1] - a[1]);
    const pctSind = colabs.length > 0 ? Math.round((sindicalizados.length / colabs.length) * 100) : 0;

    return {
        titulo: 'Relatório de Colaboradores Ativos no Sindicato',
        colunas: ['Matrícula', 'Colaborador', 'CPF', 'Função', 'Setor', 'Contrato', 'Admissão', 'Salário Base', 'Sindicato'],
        linhas,
        totais: ['TOTAL', `${sindicalizados.length} sindicalizado(s)`, '', '', '', '', '', relFormatarMoeda(totalFolhaBase), `${pctSind}% efetivo`],
        kpis: [
            { label: 'Ativos no Sindicato', valor: sindicalizados.length, sub: `${pctSind}% do efetivo filtrado`, cor: '#6366f1', icone: 'fas fa-landmark' },
            { label: 'Não Sindicalizados', valor: naoSindicalizados, sub: 'Marcados como "Não"', cor: '#64748b', icone: 'fas fa-user-minus' },
            { label: 'Base Salarial Sind.', valor: relFormatarMoeda(totalFolhaBase), sub: 'Soma dos salários base', cor: '#10b981', icone: 'fas fa-money-bill-wave' },
            { label: 'Setores Representados', valor: setoresOrd.length, sub: setoresOrd[0] ? `Maior: ${setoresOrd[0][0]} (${setoresOrd[0][1]})` : '-', cor: '#3b82f6', icone: 'fas fa-sitemap' }
        ],
        grafico: {
            titulo: 'Colaboradores Ativos no Sindicato por Setor',
            labels: setoresOrd.slice(0, 10).map(x => x[0]),
            series: [{ name: 'Sindicalizados', type: 'bar', data: setoresOrd.slice(0, 10).map(x => x[1]), color: '#6366f1' }]
        }
    };
}

// ==================== RENDERIZAÇÃO DE KPIS, GRÁFICO E TABELA ====================
function renderizarKPIsRelatorioRH(kpis) {
    const container = document.getElementById('relKpisContainer');
    if (!container) return;

    if (!kpis || kpis.length === 0) {
        container.style.display = 'none';
        return;
    }

    container.style.display = 'grid';
    container.innerHTML = kpis.map(k => `
        <div class="rel-kpi-card" style="border-bottom-color: ${k.cor || '#3b82f6'};">
            <div>
                <div class="rel-kpi-label">${k.label}</div>
                <div class="rel-kpi-value">${k.valor}</div>
                <div class="rel-kpi-sub">${k.sub || ''}</div>
            </div>
            <div class="rel-kpi-icon" style="background: ${k.cor || '#3b82f6'}22; color: ${k.cor || '#3b82f6'};">
                <i class="${k.icone || 'fas fa-chart-bar'}"></i>
            </div>
        </div>
    `).join('');
}

function renderizarGraficoRelatorioRH(cfg) {
    const card = document.getElementById('cardGraficoRelatorio');
    const dom = document.getElementById('relChartContainer');
    const tituloEl = document.getElementById('tituloGraficoRelatorio');

    if (!card || !dom) return;

    if (!cfg || !cfg.labels || cfg.labels.length === 0 || typeof echarts === 'undefined') {
        card.style.display = 'none';
        return;
    }

    card.style.display = 'block';
    dom.style.display = 'block';
    if (tituloEl) tituloEl.innerHTML = `<i class="fas fa-chart-bar" style="color: #10b981;"></i> ${cfg.titulo || 'Análise Visual'}`;

    if (window.__rhRelatoriosState.chartInstance) {
        window.__rhRelatoriosState.chartInstance.dispose();
    }
    const chart = echarts.init(dom);
    window.__rhRelatoriosState.chartInstance = chart;

    chart.setOption({
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        legend: { textStyle: { color: '#cbd5e1' }, top: 0 },
        grid: { left: '3%', right: '3%', bottom: '8%', top: '16%', containLabel: true },
        xAxis: {
            type: 'category',
            data: cfg.labels,
            axisLabel: { color: '#94a3b8', interval: 0, rotate: cfg.labels.length > 6 ? 18 : 0 },
            axisLine: { lineStyle: { color: '#334155' } }
        },
        yAxis: {
            type: 'value',
            axisLabel: { color: '#94a3b8' },
            splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } }
        },
        series: cfg.series.map(s => ({
            name: s.name,
            type: s.type || 'bar',
            barMaxWidth: 42,
            data: s.data,
            itemStyle: { color: s.color || '#3b82f6', borderRadius: [5, 5, 0, 0] }
        }))
    });
}

function relValorTextoCelula(cel) {
    if (cel === null || cel === undefined) return '';
    if (typeof cel === 'object' && cel.badge !== undefined) return String(cel.badge);
    return String(cel);
}

function renderizarTabelaRelatorioRH() {
    const thead = document.getElementById('tabelaCabecalho');
    const tbody = document.getElementById('tabelaCorpo');
    const tfoot = document.getElementById('tabelaRodape');
    const titulo = document.getElementById('tituloResultado');
    const subtitulo = document.getElementById('subtituloResultado');
    const totalEl = document.getElementById('totalRegistros');

    if (!thead || !tbody) return;

    const { tituloAtual, subtituloAtual, colunasAtuais, linhasFiltradas, totaisAtuais } = window.__rhRelatoriosState;

    if (titulo) titulo.innerHTML = `<i class="fas fa-table" style="color: #3b82f6;"></i> ${tituloAtual}`;
    if (subtitulo) subtitulo.textContent = subtituloAtual;
    if (totalEl) totalEl.textContent = linhasFiltradas.length;

    thead.innerHTML = '<tr>' + colunasAtuais.map((col, idx) =>
        `<th onclick="window.ordenarTabelaRelatorioRH(${idx})" title="Clique para ordenar">${col} <i class="fas fa-sort" style="opacity:0.4; font-size:0.68rem;"></i></th>`
    ).join('') + '</tr>';

    if (!linhasFiltradas || linhasFiltradas.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${Math.max(1, colunasAtuais.length)}" style="text-align: center; padding: 34px; color: #94a3b8;">Nenhum registro encontrado para os filtros selecionados.</td></tr>`;
        if (tfoot) tfoot.innerHTML = '';
        return;
    }

    tbody.innerHTML = linhasFiltradas.map(linha => {
        const tds = linha.map(cel => {
            if (cel && typeof cel === 'object' && cel.badge !== undefined) {
                return `<td><span class="rel-badge ${cel.cls || 'rel-badge-slate'}">${cel.badge}</span></td>`;
            }
            return `<td>${cel !== null && cel !== undefined ? cel : '-'}</td>`;
        }).join('');
        return `<tr>${tds}</tr>`;
    }).join('');

    if (tfoot) {
        if (totaisAtuais && totaisAtuais.length === colunasAtuais.length) {
            tfoot.innerHTML = '<tr>' + totaisAtuais.map(t => `<td>${t !== null && t !== undefined ? t : ''}</td>`).join('') + '</tr>';
        } else {
            tfoot.innerHTML = '';
        }
    }
}

window.filtrarTabelaResultadosRH = function() {
    const termo = (document.getElementById('buscaInternaRelatorio')?.value || '').trim().toLowerCase();
    const orig = window.__rhRelatoriosState.linhasOriginais || [];
    if (!termo) {
        window.__rhRelatoriosState.linhasFiltradas = orig;
    } else {
        window.__rhRelatoriosState.linhasFiltradas = orig.filter(linha =>
            linha.some(cel => relValorTextoCelula(cel).toLowerCase().includes(termo))
        );
    }
    renderizarTabelaRelatorioRH();
};

window.ordenarTabelaRelatorioRH = function(colIdx) {
    const st = window.__rhRelatoriosState;
    if (st.ordemColuna === colIdx) {
        st.ordemAsc = !st.ordemAsc;
    } else {
        st.ordemColuna = colIdx;
        st.ordemAsc = true;
    }

    st.linhasFiltradas = [...st.linhasFiltradas].sort((a, b) => {
        const va = relValorTextoCelula(a[colIdx]);
        const vb = relValorTextoCelula(b[colIdx]);
        const na = relParseNumero(va);
        const nb = relParseNumero(vb);
        const ambosNum = /^-?[\d.,R$\s%h]+$/.test(va) && /^-?[\d.,R$\s%h]+$/.test(vb) && va !== '-' && vb !== '-';
        let cmp = ambosNum ? (na - nb) : va.localeCompare(vb, 'pt-BR', { numeric: true });
        return st.ordemAsc ? cmp : -cmp;
    });

    renderizarTabelaRelatorioRH();
};

// ==================== EXPORTAÇÕES (EXCEL E PDF) ====================
window.exportarExcel = function() {
    const { tituloAtual, subtituloAtual, colunasAtuais, linhasFiltradas, totaisAtuais } = window.__rhRelatoriosState;
    if (!colunasAtuais || colunasAtuais.length === 0 || !linhasFiltradas || linhasFiltradas.length === 0) {
        alert('Gere um relatório com dados antes de exportar para Excel.');
        return;
    }

    const totalCols = colunasAtuais.length;
    let html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
        <meta charset="UTF-8">
        <style>
            table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 10pt; }
            th, td { border: 1px solid #cbd5e1; padding: 6px 8px; }
            .title { background-color: #0f172a; color: #ffffff; font-size: 13pt; font-weight: bold; text-align: center; }
            .sub { background-color: #1e293b; color: #e2e8f0; font-size: 9pt; text-align: center; }
            .head { background-color: #2563eb; color: #ffffff; font-weight: bold; text-align: left; }
            .foot { background-color: #0f172a; color: #ffffff; font-weight: bold; }
        </style>
    </head>
    <body>
        <table>
            <tr><td colspan="${totalCols}" class="title">${tituloAtual.toUpperCase()}</td></tr>
            <tr><td colspan="${totalCols}" class="sub">${subtituloAtual} | Gerado em ${new Date().toLocaleString('pt-BR')}</td></tr>
            <tr>${colunasAtuais.map(c => `<th class="head">${c}</th>`).join('')}</tr>
            ${linhasFiltradas.map(l => `<tr>${l.map(c => `<td>${relValorTextoCelula(c)}</td>`).join('')}</tr>`).join('')}
            ${totaisAtuais ? `<tr>${totaisAtuais.map(t => `<td class="foot">${t !== null && t !== undefined ? t : ''}</td>`).join('')}</tr>` : ''}
        </table>
    </body>
    </html>`;

    const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `RH_${window.__rhRelatoriosState.relatorioAtual}_${Date.now()}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

window.exportarPDF = function() {
    if (typeof window.jspdf === 'undefined') {
        alert('Biblioteca jsPDF não carregada. Atualize a página e tente novamente.');
        return;
    }

    const { tituloAtual, subtituloAtual, colunasAtuais, linhasFiltradas, totaisAtuais, kpisAtuais } = window.__rhRelatoriosState;
    if (!colunasAtuais || colunasAtuais.length === 0 || !linhasFiltradas || linhasFiltradas.length === 0) {
        alert('Gere um relatório com dados antes de exportar para PDF.');
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape');

    doc.setFontSize(15);
    doc.setTextColor(15, 23, 42);
    doc.text(tituloAtual, 14, 16);

    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(`${subtituloAtual}  |  Gerado em: ${new Date().toLocaleString('pt-BR')}`, 14, 22);

    let startY = 28;
    if (kpisAtuais && kpisAtuais.length > 0) {
        const resumoKpis = kpisAtuais.map(k => `${k.label}: ${k.valor}`).join('   |   ');
        doc.setFontSize(8.5);
        doc.setTextColor(37, 99, 235);
        doc.text(resumoKpis, 14, 28);
        startY = 33;
    }

    const body = linhasFiltradas.map(l => l.map(relValorTextoCelula));
    const foot = totaisAtuais ? [totaisAtuais.map(t => (t !== null && t !== undefined ? String(t) : ''))] : undefined;

    doc.autoTable({
        startY,
        head: [colunasAtuais],
        body,
        foot,
        theme: 'grid',
        headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
        footStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold', fontSize: 8 },
        styles: { fontSize: 7.5, cellPadding: 2.5 },
        didDrawPage: function(data) {
            const pageCount = doc.internal.getNumberOfPages();
            doc.setFontSize(8);
            doc.setTextColor(148, 163, 184);
            doc.text(`Página ${data.pageNumber} de ${pageCount}`, doc.internal.pageSize.width - 35, doc.internal.pageSize.height - 8);
        }
    });

    doc.save(`RH_${window.__rhRelatoriosState.relatorioAtual}_${Date.now()}.pdf`);
};

// Auto-inicialização compatível com carregamento SPA (innerHTML) ou carga direta
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.initRHRelatorios());
} else {
    setTimeout(() => window.initRHRelatorios(), 50);
}