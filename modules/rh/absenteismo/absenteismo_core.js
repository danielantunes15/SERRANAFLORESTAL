// ==================== modules/rh/absenteismo/absenteismo_core.js ====================
// Núcleo do Módulo de Absenteísmo: Estado, Utilitários de Data, Carga Supabase,
// Filtros (abertura geral em TODOS), Paginação, Motor de Duplicidades, Períodos Consecutivos,
// Regra INSS 60 Dias e Ações em Lote

window.listaAbsenteismo = [];
window.listaAbsenteismoFiltrada = [];
window.listaRelatorioFiltrada = [];
window.listaParaSelectColaboradores = [];
window.listaConvocadosExtraBH = [];
window.mapaConflitosAbsenteismo = {};
window.mapaPeriodosConsecutivosAbs = {};
window.mapaInss60DiasAbs = { porColab: {}, porRegistroId: {} };
window.graficoEvolucaoAbs = null;
window.graficoCidAbs = null;
window.abaAtualAbsenteismo = 'todos';
window.modoVisualizacaoAbs = 'LISTA';
window.atalhoPeriodoAtualAbs = 'TODOS';
window.filtroAcompanhamentoRH = 'PENDENTES';
window.filtroINSS = 'ATIVOS';
window.datasMultiplasFalta = [];
window.selecionadosLoteFaltasAbs = new Set();

window.paginacaoAbs = {
    paginaAtual: 1,
    itensPorPagina: 25
};

window.dicionarioCid = {
    "A09": "Diarreia e gastroenterite", "A90": "Dengue [dengue clássico]",
    "B30": "Infecção por vírus (Geral)", "B34": "Doença por vírus, não especificada (Virose)",
    "B34.2": "Infecção por coronavírus (COVID-19)", "F32": "Episódios depressivos",
    "F33": "Transtorno depressivo recorrente", "F41": "Outros transtornos ansiosos",
    "F43": "Reação ao stress grave e adaptação", "G43": "Enxaqueca",
    "H10": "Conjuntivite", "H11": "Outros transtornos da conjuntiva",
    "J00": "Nasofaringite aguda (Resfriado)", "J01": "Sinusite aguda",
    "J02": "Faringite aguda", "J03": "Amigdalite aguda",
    "J04": "Laringite e traqueíte agudas", "J06": "Infecções agudas das vias aéreas",
    "J11": "Influenza (Gripe)", "J20": "Bronquite aguda",
    "K04": "Doenças da polpa dentária (Odontológico)", "K29": "Gastrite e duodenite",
    "K52": "Gastroenterite e colite", "M54": "Dorsalgia (Dor nas costas)",
    "M54.4": "Lumbago com ciática", "M54.5": "Dor lombar baixa",
    "M65": "Sinovite e tenossinovite", "M75": "Lesões do ombro",
    "M79": "Mialgia / Transtornos dos tecidos moles", "N39": "Outros transtornos do trato urinário",
    "O20": "Hemorragia do início da gravidez", "R10": "Dor abdominal e pélvica",
    "R11": "Náusea e vômitos", "R50": "Febre de origem desconhecida",
    "R51": "Cefaleia (Dor de cabeça)", "R52": "Dor, não classificada em outra parte",
    "S62": "Fratura ao nível do punho e da mão", "S93": "Luxação, entorse e distensão",
    "Z02": "Exame para fins administrativos (Ocupacional)", "Z30": "Exame geral e investigação",
    "Z76": "Acompanhamento de Familiar"
};

// =====================================================
// UTILITÁRIOS DE DATA E FORMATAÇÃO (GLOBAIS PARA OS 4 MÓDULOS)
// =====================================================
window.normalizarDataIsoAbs = function(valor) {
    if (!valor) return '';
    if (valor instanceof Date && !isNaN(valor.getTime())) {
        const ano = valor.getFullYear();
        const mes = String(valor.getMonth() + 1).padStart(2, '0');
        const dia = String(valor.getDate()).padStart(2, '0');
        return `${ano}-${mes}-${dia}`;
    }
    const texto = String(valor).trim();
    const matchIso = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (matchIso) {
        return `${matchIso[1]}-${matchIso[2]}-${matchIso[3]}`;
    }
    const matchBr = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (matchBr) {
        return `${matchBr[3]}-${matchBr[2]}-${matchBr[1]}`;
    }
    return '';
};

window.parseDataIsoLocalAbs = function(dataIso) {
    const iso = window.normalizarDataIsoAbs(dataIso);
    if (!iso) return null;
    const partes = iso.split('-');
    const ano = parseInt(partes[0], 10);
    const mes = parseInt(partes[1], 10) - 1;
    const dia = parseInt(partes[2], 10);
    if (isNaN(ano) || isNaN(mes) || isNaN(dia)) return null;
    return new Date(ano, mes, dia, 12, 0, 0);
};

window.dateParaIsoAbs = function(dt) {
    if (!dt || !(dt instanceof Date) || isNaN(dt.getTime())) return '';
    const ano = dt.getFullYear();
    const mes = String(dt.getMonth() + 1).padStart(2, '0');
    const dia = String(dt.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
};

window.somarDiasIsoAbs = function(dataIso, qtdDias) {
    const dt = window.parseDataIsoLocalAbs(dataIso);
    if (!dt) return window.normalizarDataIsoAbs(dataIso) || dataIso;
    dt.setDate(dt.getDate() + qtdDias);
    return window.dateParaIsoAbs(dt);
};

window.diferencaDiasIsoAbs = function(iniIso, fimIso) {
    const norm1 = window.normalizarDataIsoAbs(iniIso);
    const norm2 = window.normalizarDataIsoAbs(fimIso);
    if (!norm1 || !norm2) return 0;
    const [a1, m1, d1] = norm1.split('-').map(Number);
    const [a2, m2, d2] = norm2.split('-').map(Number);
    const utc1 = Date.UTC(a1, m1 - 1, d1);
    const utc2 = Date.UTC(a2, m2 - 1, d2);
    return Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24));
};

window.formatarDataAbs = function(dataIso) {
    if (!dataIso) return '-';
    const iso = window.normalizarDataIsoAbs(dataIso);
    if (!iso) return String(dataIso);
    const partes = iso.split('-');
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
};

window.obterDiaSemanaCurtoAbs = function(dataIso) {
    const dt = window.parseDataIsoLocalAbs(dataIso);
    if (!dt) return '';
    const dias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    return dias[dt.getDay()];
};

window.obterIntervaloRegistroAbs = function(item) {
    if (!item || !item.data_inicio) return { inicio: '', fim: '' };
    const inicio = window.normalizarDataIsoAbs(item.data_inicio);
    if (!inicio) return { inicio: '', fim: '' };
    const ehPeriodo = item.tipo_registro === 'ATESTADO' || item.tipo_registro === 'LICENCA';
    if (ehPeriodo) {
        const dias = Math.max(1, parseInt(item.dias_afastamento, 10) || 1);
        const fim = window.somarDiasIsoAbs(inicio, dias - 1);
        return { inicio, fim };
    }
    return { inicio, fim: inicio };
};

window.intervalosSeSobrepoemAbs = function(iniA, fimA, iniB, fimB) {
    if (!iniA || !fimA || !iniB || !fimB) return false;
    return iniA <= fimB && iniB <= fimA;
};

window.nomeAmigavelTipoAbs = function(tipo) {
    if (tipo === 'ATESTADO') return 'Atestado';
    if (tipo === 'LICENCA') return 'Licença';
    if (tipo === 'FALTA') return 'Falta/Ausência';
    if (tipo === 'BANCO_HORAS') return 'Banco Horas';
    return tipo || '-';
};

window.escaparHtmlCidAbs = function(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

window.ehAtestadoINSS = function(item) {
    if (!item || item.tipo_registro !== 'ATESTADO') return false;
    if (Number(item.dias_afastamento || 0) >= 15 || item.afastamento_inss === true) return true;
    return !!(window.mapaInss60DiasAbs && window.mapaInss60DiasAbs.porRegistroId[item.id]);
};

window.ehAtestadoINSSPorSoma60 = function(item) {
    if (!item || item.tipo_registro !== 'ATESTADO') return false;
    const jaIndividual = Number(item.dias_afastamento || 0) >= 15 || item.afastamento_inss === true;
    return !jaIndividual && !!(window.mapaInss60DiasAbs && window.mapaInss60DiasAbs.porRegistroId[item.id]);
};

window.ehAtestadoLongoRH = function(item) {
    if (!item || item.tipo_registro !== 'ATESTADO') return false;
    return Number(item.dias_afastamento || 0) > 7 || window.ehAtestadoINSS(item);
};

window.obterStatusRetornoRH = function(item) {
    if (!window.ehAtestadoLongoRH(item)) return null;
    return item.status_retorno_rh || 'Aguardando RH';
};

window.ehRetornoVencidoAbs = function(item) {
    if (!item || !window.ehAtestadoLongoRH(item)) return false;
    if (window.obterStatusRetornoRH(item) === 'Autorizado') return false;
    const dtRet = window.normalizarDataIsoAbs(item.data_retorno || item.data_fim);
    if (!dtRet) return false;
    const hojeIso = window.dateParaIsoAbs(new Date());
    return dtRet < hojeIso;
};

// =====================================================
// MOTORES DE ANÁLISE: REGRA 60 DIAS INSS, PERÍODOS CONSECUTIVOS E DUPLICIDADES
// =====================================================
window.analisarInss60DiasAbs = function(lista) {
    const porColab = {};
    const porRegistroId = {};
    const atestadosPorColab = {};

    (lista || []).forEach(item => {
        if (!item || item.tipo_registro !== 'ATESTADO' || !item.colaborador_id || !item.data_inicio) return;
        const key = String(item.colaborador_id);
        if (!atestadosPorColab[key]) atestadosPorColab[key] = [];
        atestadosPorColab[key].push(item);
    });

    Object.keys(atestadosPorColab).forEach(colabId => {
        const regs = atestadosPorColab[colabId].sort((a, b) =>
            window.normalizarDataIsoAbs(a.data_inicio).localeCompare(window.normalizarDataIsoAbs(b.data_inicio))
        );
        if (regs.length < 2) return;

        for (let i = 0; i < regs.length; i++) {
            const iniJanela = window.normalizarDataIsoAbs(regs[i].data_inicio);
            const fimJanela = window.somarDiasIsoAbs(iniJanela, 60);
            const naJanela = [];
            let somaDias = 0;

            for (let j = i; j < regs.length; j++) {
                const dtJ = window.normalizarDataIsoAbs(regs[j].data_inicio);
                if (dtJ <= fimJanela) {
                    naJanela.push(regs[j]);
                    somaDias += Math.max(1, parseInt(regs[j].dias_afastamento, 10) || 1);
                } else {
                    break;
                }
            }

            if (naJanela.length >= 2 && somaDias >= 15) {
                const ultimoReg = naJanela[naJanela.length - 1];
                const info = {
                    colaboradorId: colabId,
                    nome: ultimoReg.rh_colaboradores?.nome || 'Colaborador',
                    somaDias,
                    qtdAtestados: naJanela.length,
                    inicioJanela: iniJanela,
                    fimUltimo: window.normalizarDataIsoAbs(ultimoReg.data_inicio),
                    ultimoRegistroId: ultimoReg.id
                };

                if (!porColab[colabId] || somaDias > porColab[colabId].somaDias) {
                    porColab[colabId] = info;
                }
                porRegistroId[ultimoReg.id] = info;
            }
        }
    });

    return { porColab, porRegistroId };
};

window.analisarPeriodosConsecutivosAbs = function(lista) {
    const mapa = {};
    const porColab = {};

    (lista || []).forEach(item => {
        if (!item || !item.colaborador_id || !item.data_inicio) return;
        if (item.tipo_registro === 'BANCO_HORAS') return;
        const key = String(item.colaborador_id);
        if (!porColab[key]) porColab[key] = [];
        porColab[key].push(item);
    });

    Object.keys(porColab).forEach(colabId => {
        const regs = porColab[colabId].sort((a, b) =>
            window.normalizarDataIsoAbs(a.data_inicio).localeCompare(window.normalizarDataIsoAbs(b.data_inicio))
        );
        if (regs.length < 2) return;

        let grupoAtual = [regs[0]];
        let intAtual = window.obterIntervaloRegistroAbs(regs[0]);
        let fimGrupo = intAtual.fim;

        const registrarGrupo = (itens) => {
            if (itens.length < 2) return;
            const primeiroInt = window.obterIntervaloRegistroAbs(itens[0]);
            let maiorFim = primeiroInt.fim;
            itens.forEach(it => {
                const iv = window.obterIntervaloRegistroAbs(it);
                if (iv.fim > maiorFim) maiorFim = iv.fim;
            });
            const totalDias = Math.max(1, window.diferencaDiasIsoAbs(primeiroInt.inicio, maiorFim) + 1);
            const semAnexoCount = itens.filter(it => !it.anexo_url).length;
            const infoGrupo = {
                inicio: primeiroInt.inicio,
                fim: maiorFim,
                totalDias,
                quantidadeRegistros: itens.length,
                semAnexoCount,
                itens
            };
            itens.forEach(it => {
                mapa[it.id] = infoGrupo;
            });
        };

        for (let i = 1; i < regs.length; i++) {
            const prox = regs[i];
            const intProx = window.obterIntervaloRegistroAbs(prox);
            const limiteConsecutivo = window.somarDiasIsoAbs(fimGrupo, 1);

            if (intProx.inicio <= limiteConsecutivo) {
                grupoAtual.push(prox);
                if (intProx.fim > fimGrupo) fimGrupo = intProx.fim;
            } else {
                registrarGrupo(grupoAtual);
                grupoAtual = [prox];
                fimGrupo = intProx.fim;
            }
        }
        registrarGrupo(grupoAtual);
    });

    return mapa;
};

window.analisarDuplicidadesAbsenteismo = function(lista) {
    const mapa = {};
    const porColab = {};

    (lista || []).forEach(item => {
        if (!item || !item.colaborador_id || !item.data_inicio) return;
        const key = String(item.colaborador_id);
        if (!porColab[key]) porColab[key] = [];
        porColab[key].push(item);
    });

    Object.keys(porColab).forEach(colabId => {
        const regs = porColab[colabId];
        if (regs.length < 2) return;

        for (let i = 0; i < regs.length; i++) {
            const a = regs[i];
            const intA = window.obterIntervaloRegistroAbs(a);

            for (let j = i + 1; j < regs.length; j++) {
                const b = regs[j];
                const intB = window.obterIntervaloRegistroAbs(b);

                if (window.intervalosSeSobrepoemAbs(intA.inicio, intA.fim, intB.inicio, intB.fim)) {
                    const exato = (a.tipo_registro === b.tipo_registro) && (intA.inicio === intB.inicio);
                    const nivel = exato ? 'EXATO' : 'SOBREPOSTO';

                    if (!mapa[a.id]) mapa[a.id] = { nivel, conflitos: [] };
                    if (!mapa[b.id]) mapa[b.id] = { nivel, conflitos: [] };

                    if (nivel === 'EXATO') {
                        mapa[a.id].nivel = 'EXATO';
                        mapa[b.id].nivel = 'EXATO';
                    }

                    mapa[a.id].conflitos.push({
                        id: b.id,
                        tipo: b.tipo_registro,
                        inicio: intB.inicio,
                        fim: intB.fim,
                        motivo: b.motivo || '-',
                        nivel
                    });

                    mapa[b.id].conflitos.push({
                        id: a.id,
                        tipo: a.tipo_registro,
                        inicio: intA.inicio,
                        fim: intA.fim,
                        motivo: a.motivo || '-',
                        nivel
                    });
                }
            }
        }
    });

    return mapa;
};

window.buscarConflitosParaLancamento = function(colaboradorId, tipo, datasInicioArray, diasAfastamento, ignorarId) {
    if (!colaboradorId || !datasInicioArray || datasInicioArray.length === 0) return [];
    const conflitosEncontrados = [];
    const ehPeriodo = (tipo === 'ATESTADO' || tipo === 'LICENCA');
    const dias = ehPeriodo ? Math.max(1, parseInt(diasAfastamento, 10) || 1) : 1;

    const existentes = (window.listaAbsenteismo || []).filter(item =>
        String(item.colaborador_id) === String(colaboradorId) &&
        (!ignorarId || String(item.id) !== String(ignorarId))
    );

    datasInicioArray.forEach(dtIni => {
        const novoIni = window.normalizarDataIsoAbs(dtIni);
        if (!novoIni) return;
        const novoFim = ehPeriodo ? window.somarDiasIsoAbs(novoIni, dias - 1) : novoIni;

        existentes.forEach(ex => {
            const intEx = window.obterIntervaloRegistroAbs(ex);
            if (window.intervalosSeSobrepoemAbs(novoIni, novoFim, intEx.inicio, intEx.fim)) {
                const exato = (ex.tipo_registro === tipo) && (intEx.inicio === novoIni);
                conflitosEncontrados.push({
                    novaData: novoIni,
                    existente: ex,
                    intEx,
                    exato
                });
            }
        });
    });

    return conflitosEncontrados;
};

window.hidratarCidsUtilizadosAbs = async function(lista) {
    if (!window.supabaseClient || !Array.isArray(lista) || lista.length === 0) return;

    const codigosFaltantes = new Set();
    lista.forEach(item => {
        if (!item || !item.cid) return;
        const cod = String(item.cid).toUpperCase().trim();
        if (!cod) return;
        if (!window.dicionarioCid[cod]) codigosFaltantes.add(cod);
        const prefixo = cod.substring(0, 3);
        if (prefixo.length === 3 && !window.dicionarioCid[prefixo]) codigosFaltantes.add(prefixo);
    });

    if (codigosFaltantes.size === 0) return;

    try {
        const arr = Array.from(codigosFaltantes);
        const { data, error } = await window.supabaseClient
            .from('rh_cids')
            .select('codigo, descricao')
            .in('codigo', arr);

        if (!error && Array.isArray(data)) {
            data.forEach(row => {
                if (row.codigo && row.descricao) {
                    window.dicionarioCid[String(row.codigo).toUpperCase().trim()] = row.descricao;
                }
            });
        }
    } catch (e) {
        console.warn('[Absenteísmo] Aviso ao hidratar CIDs da tabela rh_cids:', e);
    }
};

// =====================================================
// INICIALIZAÇÃO E CARREGAMENTO DE DADOS
// =====================================================
window.initRHAbsenteismo = async function() {
    window.paginacaoAbs.paginaAtual = 1;
    window.selecionadosLoteFaltasAbs = new Set();

    await window.carregarListaBaseColaboradores();

    // Abre puxando a base geral completa ("Tudo"), com paginação de 25 por página
    window.definirDatasAtalhoPeriodoAbs('TODOS');
    await window.carregarAbsenteismo();

    window.removeEventListener('resize', window._resizeChartsAbsHandler);
    window._resizeChartsAbsHandler = function() {
        if (window.graficoEvolucaoAbs) window.graficoEvolucaoAbs.resize();
        if (window.graficoCidAbs) window.graficoCidAbs.resize();
    };
    window.addEventListener('resize', window._resizeChartsAbsHandler);
};

window.carregarListaBaseColaboradores = async function() {
    try {
        const dados = await db.getColaboradores();
        window.colaboradoresAtivos = dados.filter(c => c.status !== 'Inativo' && c.status !== 'Desligado');
        window.listaParaSelectColaboradores = window.colaboradoresAtivos;

        const setoresUnicos = [...new Set(window.colaboradoresAtivos.map(c => c.setor || c.departamento || c.cargo).filter(Boolean))].sort();
        const selSetor = document.getElementById('filtroRapidoSetor');

        if (selSetor) {
            let optionsSetor = '<option value="" style="background: #1e293b; color: #fff;">Todos os Setores</option>';
            setoresUnicos.forEach(s => {
                optionsSetor += `<option value="${s}" style="background: #1e293b; color: #fff;">${s}</option>`;
            });
            selSetor.innerHTML = optionsSetor;
        }

        const selRel = document.getElementById('relColaborador');
        const selRapido = document.getElementById('filtroRapidoColab');

        let optionsHTML = '<option value="TODOS" style="background: #1e293b; color: #fff;">Todos os Colaboradores</option>';
        let optionsRapidoHTML = '<option value="" style="background: #1e293b; color: #fff;">Todos os Colaboradores</option>';

        window.colaboradoresAtivos.forEach(c => {
            const mat = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-';
            optionsHTML += `<option value="${c.id}" style="background: #1e293b; color: #fff;">${c.nome} [${mat}]</option>`;
            optionsRapidoHTML += `<option value="${c.id}" style="background: #1e293b; color: #fff;">${c.nome} [${mat}]</option>`;
        });

        if (selRel) selRel.innerHTML = optionsHTML;
        if (selRapido) selRapido.innerHTML = optionsRapidoHTML;
    } catch (e) {
        console.error("Erro ao puxar colaboradores:", e);
    }
};

window.carregarAbsenteismo = async function() {
    try {
        const tbody = document.getElementById('tbAbsenteismo');
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;"><i class="fas fa-spinner fa-spin"></i> Carregando registros...</td></tr>`;

        window.listaAbsenteismo = await db.getAbsenteismo();
        await window.hidratarCidsUtilizadosAbs(window.listaAbsenteismo);

        window.mapaConflitosAbsenteismo = window.analisarDuplicidadesAbsenteismo(window.listaAbsenteismo);
        window.mapaPeriodosConsecutivosAbs = window.analisarPeriodosConsecutivosAbs(window.listaAbsenteismo);
        window.mapaInss60DiasAbs = window.analisarInss60DiasAbs(window.listaAbsenteismo);
        window.listaRelatorioFiltrada = window.listaAbsenteismo;

        try {
            const { data } = await window.supabaseClient.from('rh_banco_horas')
                .select('id, data_extra, caminhao_placa, turno, created_at, motorista_id, rh_colaboradores(nome, cod_funcionario)')
                .order('created_at', { ascending: false });
            window.listaConvocadosExtraBH = data || [];
        } catch (errBH) {
            window.listaConvocadosExtraBH = [];
        }

        window.filtrarAbsenteismo();
    } catch (e) {
        console.error(e);
        alert("Erro ao carregar dados de absenteísmo.");
    }
};

// =====================================================
// FILTROS, ORDENAÇÃO, PAGINAÇÃO E NAVEGAÇÃO DE ABAS
// =====================================================
window.definirDatasAtalhoPeriodoAbs = function(atalho) {
    window.atalhoPeriodoAtualAbs = atalho;

    const botoes = ['TODOS', 'HOJE', 'MES_ATUAL', 'MES_ANTERIOR', 'ULTIMOS_30'];
    botoes.forEach(b => {
        const el = document.getElementById('pillPeriodo_' + b);
        if (el) el.classList.toggle('active', b === atalho);
    });

    const inputIni = document.getElementById('filtroDataInicioAbs');
    const inputFim = document.getElementById('filtroDataFimAbs');
    if (!inputIni || !inputFim) return;

    const hoje = new Date();
    if (atalho === 'TODOS') {
        inputIni.value = '';
        inputFim.value = '';
    } else if (atalho === 'HOJE') {
        const iso = window.dateParaIsoAbs(hoje);
        inputIni.value = iso;
        inputFim.value = iso;
    } else if (atalho === 'MES_ATUAL') {
        const primeiro = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
        const ultimo = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
        inputIni.value = window.dateParaIsoAbs(primeiro);
        inputFim.value = window.dateParaIsoAbs(ultimo);
    } else if (atalho === 'MES_ANTERIOR') {
        const primeiro = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
        const ultimo = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
        inputIni.value = window.dateParaIsoAbs(primeiro);
        inputFim.value = window.dateParaIsoAbs(ultimo);
    } else if (atalho === 'ULTIMOS_30') {
        const inicio30 = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 29);
        inputIni.value = window.dateParaIsoAbs(inicio30);
        inputFim.value = window.dateParaIsoAbs(hoje);
    }
};

window.aplicarAtalhoPeriodoAbs = function(atalho) {
    window.definirDatasAtalhoPeriodoAbs(atalho);
    window.paginacaoAbs.paginaAtual = 1;
    window.filtrarAbsenteismo();
};

window.onMudarDataManualAbs = function() {
    window.atalhoPeriodoAtualAbs = 'PERSONALIZADO';
    ['TODOS', 'HOJE', 'MES_ATUAL', 'MES_ANTERIOR', 'ULTIMOS_30'].forEach(b => {
        const el = document.getElementById('pillPeriodo_' + b);
        if (el) el.classList.remove('active');
    });
    window.paginacaoAbs.paginaAtual = 1;
    window.filtrarAbsenteismo();
};

window.limparFiltrosAbsenteismo = function() {
    const ids = ['filtroRapidoSetor', 'filtroRapidoColab', 'buscaAbsenteismo'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const ordEl = document.getElementById('filtroOrdenacaoAbs');
    if (ordEl) ordEl.value = 'DATA_DESC';
    window.aplicarAtalhoPeriodoAbs('TODOS');
};

window.mudarModoVisualizacaoAbs = function(modo) {
    window.modoVisualizacaoAbs = modo;
    window.paginacaoAbs.paginaAtual = 1;
    const btnLista = document.getElementById('btnViewListaAbs');
    const btnAgrup = document.getElementById('btnViewAgrupadoAbs');
    if (btnLista) btnLista.classList.toggle('active', modo === 'LISTA');
    if (btnAgrup) btnAgrup.classList.toggle('active', modo === 'AGRUPADO');
    if (typeof window.renderizarTabelaAbsenteismo === 'function') {
        window.renderizarTabelaAbsenteismo();
    }
};

window.alternarPainelAnaliticosAbs = function() {
    const container = document.getElementById('containerGraficosAbs');
    const btn = document.getElementById('btnToggleAnaliticosAbs');
    if (!container) return;

    const oculto = container.style.display === 'none';
    container.style.display = oculto ? 'grid' : 'none';
    if (btn) {
        btn.innerHTML = oculto ? '<i class="fas fa-chart-pie"></i> Ocultar Gráficos' : '<i class="fas fa-chart-pie"></i> Mostrar Gráficos';
    }
    if (oculto) {
        if (typeof window.renderizarGraficosAbsenteismo === 'function') {
            window.renderizarGraficosAbsenteismo(window.listaAbsenteismoFiltrada);
        }
        setTimeout(() => {
            if (window.graficoEvolucaoAbs) window.graficoEvolucaoAbs.resize();
            if (window.graficoCidAbs) window.graficoCidAbs.resize();
        }, 120);
    }
};

window.alternarSecaoAbs = function(elementId, btnEl) {
    const el = document.getElementById(elementId);
    if (!el) return;
    const oculto = el.style.display === 'none';
    el.style.display = oculto ? '' : 'none';
    if (btnEl) {
        btnEl.innerHTML = oculto ? '<i class="fas fa-chevron-up"></i>' : '<i class="fas fa-chevron-down"></i>';
    }
};

window.mudarPaginaAbs = function(delta) {
    const novaPag = (window.paginacaoAbs.paginaAtual || 1) + delta;
    if (novaPag < 1) return;
    window.paginacaoAbs.paginaAtual = novaPag;
    if (typeof window.renderizarTabelaAbsenteismo === 'function') {
        window.renderizarTabelaAbsenteismo();
    }
};

window.mudarTamanhoPaginaAbs = function(novoTamanho) {
    const val = parseInt(novoTamanho, 10) || 25;
    window.paginacaoAbs.itensPorPagina = val;
    window.paginacaoAbs.paginaAtual = 1;
    if (typeof window.renderizarTabelaAbsenteismo === 'function') {
        window.renderizarTabelaAbsenteismo();
    }
};

window.ordenarListaAbs = function(lista) {
    const criterio = document.getElementById('filtroOrdenacaoAbs')?.value || 'DATA_DESC';
    const copia = [...lista];

    if (criterio === 'DATA_DESC') {
        copia.sort((a, b) => window.normalizarDataIsoAbs(b.data_inicio).localeCompare(window.normalizarDataIsoAbs(a.data_inicio)) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
    } else if (criterio === 'DATA_ASC') {
        copia.sort((a, b) => window.normalizarDataIsoAbs(a.data_inicio).localeCompare(window.normalizarDataIsoAbs(b.data_inicio)));
    } else if (criterio === 'LANCAMENTO_DESC') {
        copia.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    } else if (criterio === 'COLAB_ASC') {
        copia.sort((a, b) => {
            const nomeA = a.rh_colaboradores?.nome || '';
            const nomeB = b.rh_colaboradores?.nome || '';
            return nomeA.localeCompare(nomeB) || window.normalizarDataIsoAbs(b.data_inicio).localeCompare(window.normalizarDataIsoAbs(a.data_inicio));
        });
    }
    return copia;
};

window.filtrarAbsenteismo = function() {
    const termo = (document.getElementById('buscaAbsenteismo')?.value || '').toLowerCase().trim();
    const filtroColabId = document.getElementById('filtroRapidoColab')?.value || '';
    const filtroSetor = document.getElementById('filtroRapidoSetor')?.value || '';
    const dataIniFiltro = document.getElementById('filtroDataInicioAbs')?.value || '';
    const dataFimFiltro = document.getElementById('filtroDataFimAbs')?.value || '';

    window.paginacaoAbs.paginaAtual = 1;
    window.limparSelecaoLoteFaltasAbs(false);

    if (window.abaAtualAbsenteismo === 'relatorio') {
        if (typeof window.gerarRelatorioAbsenteismo === 'function') {
            window.gerarRelatorioAbsenteismo();
        }
        return;
    }

    const filtrados = (window.listaAbsenteismo || []).filter(a => {
        const nome = a.rh_colaboradores ? a.rh_colaboradores.nome.toLowerCase() : '';
        const mat = a.rh_colaboradores && a.rh_colaboradores.cod_funcionario ? String(a.rh_colaboradores.cod_funcionario) : '';
        const cid = a.cid ? a.cid.toLowerCase() : '';
        const motivo = a.motivo ? a.motivo.toLowerCase() : '';
        const medico = a.medico_nome ? a.medico_nome.toLowerCase() : '';

        const passaTexto = !termo || nome.includes(termo) || mat.includes(termo) || cid.includes(termo) || motivo.includes(termo) || medico.includes(termo);
        const passaColab = filtroColabId === '' || String(a.colaborador_id) === String(filtroColabId);

        const colabInfo = (window.colaboradoresAtivos || []).find(c => String(c.id) === String(a.colaborador_id));
        const setorObj = colabInfo ? (colabInfo.setor || colabInfo.departamento || colabInfo.cargo) : '';
        const passaSetor = filtroSetor === '' || setorObj === filtroSetor;

        let passaData = true;
        if (dataIniFiltro || dataFimFiltro) {
            const intervalo = window.obterIntervaloRegistroAbs(a);
            const iniBusca = dataIniFiltro || '0000-01-01';
            const fimBusca = dataFimFiltro || '9999-12-31';
            passaData = window.intervalosSeSobrepoemAbs(intervalo.inicio, intervalo.fim, iniBusca, fimBusca);
        }

        return passaTexto && passaColab && passaSetor && passaData;
    });

    window.listaAbsenteismoFiltrada = window.ordenarListaAbs(filtrados);

    const executarSeguro = (fn, arg, nome) => {
        try {
            if (typeof fn === 'function') fn(arg);
        } catch (err) {
            console.error(`[Absenteísmo] Erro em ${nome}:`, err);
        }
    };

    executarSeguro(window.renderizarDashboardAbsenteismo, window.listaAbsenteismoFiltrada, 'renderizarDashboardAbsenteismo');
    executarSeguro(window.renderizarPainelINSS, window.listaAbsenteismoFiltrada, 'renderizarPainelINSS');
    executarSeguro(window.renderizarPainelAcompanhamentoRH, window.listaAbsenteismoFiltrada, 'renderizarPainelAcompanhamentoRH');
    executarSeguro(window.atualizarBannerDuplicidades, window.listaAbsenteismoFiltrada, 'atualizarBannerDuplicidades');
    executarSeguro(window.atualizarBannerInss60Dias, undefined, 'atualizarBannerInss60Dias');
    executarSeguro(window.renderizarTabelaAbsenteismo, undefined, 'renderizarTabelaAbsenteismo');
};

window.mudarAbaAbsenteismo = function(aba) {
    window.abaAtualAbsenteismo = aba;
    window.paginacaoAbs.paginaAtual = 1;
    window.limparSelecaoLoteFaltasAbs(false);

    const abas = ['todos', 'ATESTADO', 'LICENCA', 'FALTA', 'BANCO_HORAS', 'DUPLICIDADES', 'CONVOCADOS_EXTRA', 'relatorio'];
    abas.forEach(a => {
        const btn = document.getElementById('tabBtn_' + a);
        if (btn) {
            btn.className = (a === aba) ? 'btn-primary-blue' : 'btn-secondary-dark';
            btn.style.background = '';
            btn.style.color = '';
            btn.style.borderColor = '';

            if (a === 'LICENCA' && aba !== 'LICENCA') {
                btn.style.borderColor = '#a855f7';
                btn.style.color = '#d8b4fe';
            }
            if (a === 'DUPLICIDADES' && aba !== 'DUPLICIDADES') {
                btn.style.borderColor = '#ef4444';
                btn.style.color = '#fca5a5';
            }
            if (a === 'relatorio' && aba !== 'relatorio') {
                btn.style.borderColor = 'var(--ccol-rust-bright)';
                btn.style.color = 'var(--ccol-rust-bright)';
                btn.style.background = 'transparent';
            }
            if (a === 'CONVOCADOS_EXTRA' && aba !== 'CONVOCADOS_EXTRA') {
                btn.style.borderColor = '#10b981';
                btn.style.color = '#10b981';
                btn.style.background = 'transparent';
            }
        }
    });

    const painelFiltro = document.getElementById('painelFiltrosRelatorio');
    const switchView = document.getElementById('switchModoVisualizacaoAbs');

    if (aba === 'relatorio') {
        if (painelFiltro) painelFiltro.style.display = 'flex';
        if (switchView) switchView.style.display = 'none';
        if (typeof window.gerarRelatorioAbsenteismo === 'function') window.gerarRelatorioAbsenteismo();
    } else {
        if (painelFiltro) painelFiltro.style.display = 'none';
        if (switchView) switchView.style.display = (aba === 'DUPLICIDADES' || aba === 'CONVOCADOS_EXTRA') ? 'none' : 'inline-flex';
        if (typeof window.renderizarTabelaAbsenteismo === 'function') window.renderizarTabelaAbsenteismo();
    }
};

// =====================================================
// STATUS RH (INDIVIDUAL E EM LOTE PARA FALTAS) + EXCLUSÕES
// =====================================================
window.alterarStatusRH = async function(id, novoStatus) {
    try {
        await window.supabaseClient.from('rh_absenteismo').update({ status_rh: novoStatus }).eq('id', id);

        [window.listaAbsenteismo, window.listaAbsenteismoFiltrada, window.listaRelatorioFiltrada].forEach(arr => {
            const idx = (arr || []).findIndex(x => String(x.id) === String(id));
            if (idx > -1) arr[idx].status_rh = novoStatus;
        });

        if (typeof window.renderizarTabelaAbsenteismo === 'function') window.renderizarTabelaAbsenteismo();

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('RH', 'Absenteísmo', `Status da falta/ausência alterado para ${novoStatus}`, 'Info');
        }
    } catch (e) {
        console.error(e);
        alert('Erro ao atualizar o status da ausência.');
    }
};

window.toggleSelecionarFaltaLoteAbs = function(id, checked) {
    if (checked) window.selecionadosLoteFaltasAbs.add(String(id));
    else window.selecionadosLoteFaltasAbs.delete(String(id));
    window.atualizarBarraLoteFaltasAbs();
};

window.toggleSelecionarTodasFaltasPaginaAbs = function(checked) {
    const checkboxes = document.querySelectorAll('.chk-falta-lote-abs');
    checkboxes.forEach(cb => {
        cb.checked = checked;
        const id = cb.getAttribute('data-id');
        if (id) {
            if (checked) window.selecionadosLoteFaltasAbs.add(String(id));
            else window.selecionadosLoteFaltasAbs.delete(String(id));
        }
    });
    window.atualizarBarraLoteFaltasAbs();
};

window.atualizarBarraLoteFaltasAbs = function() {
    const barra = document.getElementById('barraLoteFaltasAbs');
    const txt = document.getElementById('textoSelecionadosLoteAbs');
    const qtd = window.selecionadosLoteFaltasAbs.size;
    if (barra) {
        barra.style.display = (window.abaAtualAbsenteismo === 'FALTA' && qtd > 0) ? 'flex' : 'none';
    }
    if (txt) {
        txt.textContent = `${qtd} falta(s) selecionada(s)`;
    }
};

window.limparSelecaoLoteFaltasAbs = function(desmarcarUI = true) {
    window.selecionadosLoteFaltasAbs.clear();
    if (desmarcarUI) {
        document.querySelectorAll('.chk-falta-lote-abs').forEach(cb => { cb.checked = false; });
        const chkAll = document.getElementById('chkTodasFaltasLoteAbs');
        if (chkAll) chkAll.checked = false;
    }
    window.atualizarBarraLoteFaltasAbs();
};

window.aplicarStatusLoteFaltasAbs = async function() {
    const ids = Array.from(window.selecionadosLoteFaltasAbs);
    if (ids.length === 0) return;

    const novoStatus = document.getElementById('selectStatusLoteFaltasAbs')?.value || 'Tratado';

    try {
        const { error } = await window.supabaseClient
            .from('rh_absenteismo')
            .update({ status_rh: novoStatus })
            .in('id', ids);

        if (error) throw error;

        [window.listaAbsenteismo, window.listaAbsenteismoFiltrada, window.listaRelatorioFiltrada].forEach(arr => {
            (arr || []).forEach(item => {
                if (ids.includes(String(item.id))) item.status_rh = novoStatus;
            });
        });

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('RH', 'Absenteísmo', `Status RH atualizado em lote para "${novoStatus}" em ${ids.length} falta(s)`, 'Info');
        }

        window.limparSelecaoLoteFaltasAbs(true);
        if (typeof window.renderizarTabelaAbsenteismo === 'function') window.renderizarTabelaAbsenteismo();

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: 'Lote Atualizado!',
                text: `${ids.length} falta(s) marcada(s) como "${novoStatus}".`,
                timer: 1800,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#fff'
            });
        }
    } catch (e) {
        console.error('Erro ao atualizar lote de faltas:', e);
        alert('Erro ao atualizar status em lote.');
    }
};

window.excluirAbsenteismo = async function(id, anexoUrlParam, pularConfirmacao = false) {
    const reg = (window.listaAbsenteismo || []).find(x => String(x.id) === String(id));
    const anexoUrl = anexoUrlParam || (reg ? reg.anexo_url : null);

    if (pularConfirmacao || confirm('Atenção: Deseja realmente excluir este lançamento?')) {
        try {
            if (anexoUrl && anexoUrl !== 'null' && anexoUrl !== 'undefined') {
                const outrosUsando = (window.listaAbsenteismo || []).some(x => String(x.id) !== String(id) && x.anexo_url === anexoUrl);
                if (!outrosUsando) {
                    try {
                        const urlParts = anexoUrl.split('/');
                        const fileName = urlParts[urlParts.length - 1];
                        await window.supabaseClient.storage.from('atestados').remove([fileName]);
                    } catch (errStorage) {
                        console.warn("Erro ao remover anexo do storage:", errStorage);
                    }
                }
            }

            await window.supabaseClient.from('rh_absenteismo').delete().eq('id', id);

            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria('RH', 'Absenteísmo', `Registro de ausência/falta excluído do sistema (ID ${id})`, 'Crítico');
            }

            if (typeof window.carregarAbsenteismo === 'function') await window.carregarAbsenteismo();
            if (document.getElementById('escalaContainer') && typeof window.renderizarEscala === 'function') window.renderizarEscala();
        } catch (e) {
            console.error(e);
            alert('Erro ao excluir o registro do banco de dados.');
        }
    }
};

window.excluirDuplicadoRapidoAbs = async function(id) {
    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            icon: 'warning',
            title: 'Remover registro duplicado?',
            text: 'Este lançamento conflitante será excluído permanentemente.',
            showCancelButton: true,
            confirmButtonText: 'Sim, remover duplicado',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#ef4444',
            background: '#1e293b',
            color: '#fff'
        });
        if (!res.isConfirmed) return;
        await window.excluirAbsenteismo(id, null, true);
    } else {
        await window.excluirAbsenteismo(id, null, false);
    }
};

window.editarBancoHorasAbs = async function(id) {
    const item = window.listaConvocadosExtraBH.find(x => String(x.id) === String(id));
    if (!item) return;

    if (typeof Swal !== 'undefined') {
        const { value: formValues } = await Swal.fire({
            title: 'Editar Extra (Rápido)',
            background: '#1e293b',
            color: '#fff',
            html:
                `<label style="text-align:left; display:block; margin-top:10px; color:#94a3b8;">Data da Extra:</label>` +
                `<input id="swal-data" type="date" class="swal2-input" style="width: 80%; background:#0f172a; color:#fff;" value="${window.normalizarDataIsoAbs(item.data_extra) || ''}">` +
                `<label style="text-align:left; display:block; margin-top:10px; color:#94a3b8;">Veículo / Atividade:</label>` +
                `<input id="swal-ativ" type="text" class="swal2-input" style="width: 80%; background:#0f172a; color:#fff;" placeholder="Veículo/Atividade" value="${item.caminhao_placa || ''}">` +
                `<label style="text-align:left; display:block; margin-top:10px; color:#94a3b8;">Turno Realizado:</label>` +
                `<input id="swal-turno" type="text" class="swal2-input" style="width: 80%; background:#0f172a; color:#fff;" placeholder="Turno" value="${item.turno || ''}">`,
            focusConfirm: false,
            showCancelButton: true,
            confirmButtonText: 'Salvar',
            cancelButtonText: 'Cancelar',
            preConfirm: () => ({
                data_extra: document.getElementById('swal-data').value,
                caminhao_placa: document.getElementById('swal-ativ').value,
                turno: document.getElementById('swal-turno').value
            })
        });

        if (formValues) {
            try {
                await window.supabaseClient.from('rh_banco_horas').update(formValues).eq('id', id);
                await window.carregarAbsenteismo();
                Swal.fire({ icon: 'success', title: 'Atualizado!', text: 'Registro atualizado com sucesso.', background: '#1e293b', color: '#fff', timer: 1500 });
            } catch (e) {
                console.error(e);
                Swal.fire({ icon: 'error', title: 'Erro', text: 'Falha ao atualizar o banco de dados.', background: '#1e293b', color: '#fff' });
            }
        }
    } else {
        alert("Para uma edição completa das Convocações Extras, por favor acesse o menu de Banco de Horas.");
    }
};

window.excluirConvocadoExtra = async function(id, dataBH, colabNome) {
    if (!confirm(`Deseja remover a convocação extra do motorista ${colabNome} no dia ${window.formatarDataAbs(dataBH)}?`)) return;

    try {
        await window.supabaseClient.from('rh_banco_horas').delete().eq('id', id);

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('RH', 'Banco de Horas', `Convocação Extra excluída do sistema para ${colabNome} (ID ${id})`, 'Crítico');
        }

        alert('Convocação extra removida com sucesso. Observação: A exclusão na tabela não altera escalas manuais já consolidadas na folha operacional da logística.');
        if (typeof window.carregarAbsenteismo === 'function') await window.carregarAbsenteismo();
    } catch (e) {
        console.error(e);
        alert('Erro ao excluir registro de banco de horas.');
    }
};