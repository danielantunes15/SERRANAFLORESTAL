// ==================== modules/rh/escala/rh_escala_render.js ====================

// ==================== INICIALIZAÇÃO E ABAS ====================
window.initRHEscala = async function() {
    const hoje = new Date();
    const inpMes = document.getElementById('rhEscalaMesAno');
    if (inpMes && !inpMes.value) {
        inpMes.value = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
    }
    const inpCobertura = document.getElementById('rhCoberturaDataRef');
    if (inpCobertura && !inpCobertura.value) {
        inpCobertura.value = getDataHojeISORHEscala();
    }
    const inpLetraDt = document.getElementById('rhLetraDataInicio');
    if (inpLetraDt && !inpLetraDt.value) {
        inpLetraDt.value = getDataHojeISORHEscala();
    }

    window.popularHorariosSelectRH('rhLoteJornada', 'rhLoteHorario');
    window.popularHorariosSelectRH('rhLetraJornada', 'rhLetraHorario');
    window.popularHorariosSelectRH('rhEscalaModalJornada', 'rhEscalaModalTurno');
    await window.carregarEscalaRH();
};

window.mudarAbaEscalaRH = function(aba) {
    const abas = {
        grade:     { div: 'abaEscalaGradeRH',     btn: 'tabBtnGradeRH' },
        letras:    { div: 'abaEscalaLetrasRH',    btn: 'tabBtnLetrasRH' },
        painel:    { div: 'abaEscalaPainelRH',    btn: 'tabBtnPainelRH' },
        feriados:  { div: 'abaEscalaFeriadosRH',  btn: 'tabBtnFeriadosRH' },
        auditoria: { div: 'abaEscalaAuditoriaRH', btn: 'tabBtnAuditoriaRH' }
    };

    Object.keys(abas).forEach(k => {
        const elDiv = document.getElementById(abas[k].div);
        const elBtn = document.getElementById(abas[k].btn);
        if (k === aba) {
            elDiv?.classList.remove('hidden');
            if (elBtn) elBtn.className = 'px-4 py-2 rounded-lg text-sm font-bold bg-emerald-600 text-white transition flex items-center gap-2';
        } else {
            elDiv?.classList.add('hidden');
            if (elBtn) elBtn.className = 'px-4 py-2 rounded-lg text-sm font-bold bg-slate-900 text-slate-400 hover:text-white border border-slate-800 transition flex items-center gap-2';
        }
    });

    if (aba === 'letras') window.carregarLetrasRH();
    if (aba === 'painel') window.renderizarPainelAcompanhamentoRH();
    if (aba === 'feriados') window.carregarFeriadosRH();
    if (aba === 'auditoria') window.carregarAuditoriaGeralRH();
};

// ==================== FILTRO / DESTAQUE DE DATA ESPECÍFICA ====================
window.aoSelecionarDiaEspecificoEscalaRH = async function() {
    const inp = document.getElementById('rhEscalaDataEspecifica');
    const dataVal = inp ? inp.value : '';
    window.__rhEscalaState.diaDestacado = dataVal;

    if (!dataVal) {
        window.renderizarTabelaEscalaRH();
        return;
    }

    const [yStr, mStr] = dataVal.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);

    const inpCobertura = document.getElementById('rhCoberturaDataRef');
    if (inpCobertura) inpCobertura.value = dataVal;

    if (y !== window.__rhEscalaState.ano || m !== window.__rhEscalaState.mes) {
        const inpMes = document.getElementById('rhEscalaMesAno');
        if (inpMes) inpMes.value = `${yStr}-${mStr}`;
        await window.carregarEscalaRH();
    } else {
        window.renderizarTabelaEscalaRH();
    }

    setTimeout(() => {
        const thDestaque = document.getElementById(`rhEscalaTh_${dataVal}`);
        if (thDestaque) {
            thDestaque.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        }
    }, 100);
};

window.limparDiaEspecificoEscalaRH = function() {
    const inp = document.getElementById('rhEscalaDataEspecifica');
    if (inp) inp.value = '';
    window.__rhEscalaState.diaDestacado = '';
    window.renderizarTabelaEscalaRH();
};

// ==================== VALIDAÇÃO DE COLABORADOR ATIVO ====================
function isColaboradorAtivoParaEscalaRH(c) {
    if (!c) return false;

    if (c.excluido === true || c.excluido === 1 || String(c.excluido).toLowerCase() === 'true') return false;
    if (c.deleted_at) return false;
    if (c.ativo === false || c.ativo === 0 || String(c.ativo).toLowerCase() === 'false') return false;
    if (c.data_desligamento && String(c.data_desligamento).trim() !== '') return false;

    const st = String(c.status || 'ATIVO')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toUpperCase();

    const statusBloqueados = [
        'INATIVO',
        'DESLIGADO',
        'EXCLUIDO',
        'DEMITIDO',
        'DESATIVADO',
        'RESCINDIDO',
        'EXONERADO',
        'CANCELADO'
    ];

    if (statusBloqueados.some(bloqueado => st.includes(bloqueado))) return false;

    return true;
}

// ==================== CARREGAMENTO PRINCIPAL ====================
window.carregarEscalaRH = async function() {
    const client = getSupabaseClientRHEscala();
    const tbody = document.getElementById('rhEscalaTbody');
    if (!client) {
        if (tbody) tbody.innerHTML = '<tr><td class="p-6 text-center text-red-400">Cliente Supabase não inicializado.</td></tr>';
        return;
    }

    const inpMes = document.getElementById('rhEscalaMesAno');
    if (inpMes && !inpMes.value) {
        const hoje = new Date();
        inpMes.value = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
    }

    let ano = new Date().getFullYear();
    let mes = new Date().getMonth() + 1;
    if (inpMes && inpMes.value) {
        const partes = inpMes.value.split('-');
        ano = parseInt(partes[0], 10);
        mes = parseInt(partes[1], 10);
    }

    const diasNoMes = new Date(ano, mes, 0).getDate();
    window.__rhEscalaState.ano = ano;
    window.__rhEscalaState.mes = mes;
    window.__rhEscalaState.diasNoMes = diasNoMes;

    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="${diasNoMes + 7}" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando colaboradores, escalas, férias, atestados, licenças e faltas...</td></tr>`;
    }

    try {
        const filialId = getFilialAtualRHEscala();

        // 1. Setores
        let querySetores = client.from('setores').select('id, nome, filial_id').eq('status', 'Ativo');
        if (filialId !== null) querySetores = querySetores.eq('filial_id', filialId);
        const { data: setoresData } = await querySetores;

        const setoresMap = {};
        (setoresData || []).forEach(s => { setoresMap[String(s.id)] = s.nome; });
        window.__rhEscalaState.setoresMap = setoresMap;

        // 2. Feriados e Letras Base
        await window.carregarFeriadosRH(true);
        await window.carregarLetrasRH(true);

        // 3. Colaboradores ativos
        let colabs = [];
        if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
            colabs = await db.getColaboradores();
        } else {
            let queryColab = client.from('colaboradores').select('*').order('nome', { ascending: true });
            if (filialId !== null) queryColab = queryColab.eq('filial_id', filialId);
            const { data, error } = await queryColab;
            if (error) throw error;
            colabs = data || [];
        }

        const ativos = (colabs || [])
            .filter(isColaboradorAtivoParaEscalaRH)
            .sort((a, b) => {
                const fA = (a.funcao || 'ZZZ').localeCompare(b.funcao || 'ZZZ');
                if (fA !== 0) return fA;
                return (a.nome || '').localeCompare(b.nome || '');
            });

        window.__rhEscalaState.colaboradores = ativos;
        preencherFiltrosEscalaRH(ativos);

        // 4. Regras contínuas (rh_escalas_config)
        let todasConfigs = [];
        let fromCfg = 0;
        let contCfg = true;
        while (contCfg) {
            let qCfg = client.from('rh_escalas_config').select('*').range(fromCfg, fromCfg + 999);
            if (filialId !== null) qCfg = qCfg.eq('filial_id', filialId);
            const { data: bCfg, error: errCfg } = await qCfg;
            if (errCfg) { console.warn('[RH Escala Config] Aviso:', errCfg.message); break; }
            if (bCfg && bCfg.length > 0) {
                todasConfigs = todasConfigs.concat(bCfg);
                fromCfg += 1000;
                if (bCfg.length < 1000) contCfg = false;
            } else contCfg = false;
        }
        const configMap = {};
        todasConfigs.forEach(cfg => { configMap[String(cfg.colaborador_id)] = cfg; });
        window.__rhEscalaState.configMap = configMap;

        // 5. Exceções manuais / congelamentos do mês (rh_escalas)
        const dataInicio = `${ano}-${String(mes).padStart(2, '0')}-01`;
        const dataFim = `${ano}-${String(mes).padStart(2, '0')}-${String(diasNoMes).padStart(2, '0')}`;

        let todasEscalas = [];
        let from = 0;
        let continuar = true;
        while (continuar) {
            let q = client.from('rh_escalas').select('*').gte('data', dataInicio).lte('data', dataFim).range(from, from + 999);
            if (filialId !== null) q = q.eq('filial_id', filialId);
            const { data: batch, error: errEscala } = await q;
            if (errEscala) { console.warn('[RH Escala] Aviso:', errEscala.message); break; }
            if (batch && batch.length > 0) {
                todasEscalas = todasEscalas.concat(batch);
                from += 1000;
                if (batch.length < 1000) continuar = false;
            } else continuar = false;
        }
        const map = {};
        todasEscalas.forEach(reg => { map[`${String(reg.colaborador_id)}_${reg.data}`] = reg; });
        window.__rhEscalaState.escalasMap = map;

        // 6. Extras do Banco de Horas (rh_banco_horas)
        let qBH = client.from('rh_banco_horas').select('id, motorista_id, data_extra, caminhao_placa, turno').gte('data_extra', dataInicio).lte('data_extra', dataFim);
        if (filialId !== null) qBH = qBH.eq('filial_id', filialId);
        const { data: bhData } = await qBH;

        const extrasBHMap = {};
        (bhData || []).forEach(b => {
            extrasBHMap[`${String(b.motorista_id)}_${b.data_extra}`] = b;
        });
        window.__rhEscalaState.extrasBHMap = extrasBHMap;

        // 7. Integração com Absenteísmo (Atestados, Licenças e Faltas)
        const dataBuscaAbsInicio = adicionarDiasISORH(dataInicio, -180);
        let qAbs = client
            .from('rh_absenteismo')
            .select('id, colaborador_id, tipo_registro, data_inicio, dias_afastamento, cid, motivo, filial_id')
            .in('tipo_registro', ['ATESTADO', 'LICENCA', 'FALTA'])
            .gte('data_inicio', dataBuscaAbsInicio)
            .lte('data_inicio', dataFim);
        if (filialId !== null) qAbs = qAbs.eq('filial_id', filialId);

        const { data: absData } = await qAbs;
        const absMap = {};
        (absData || []).forEach(reg => {
            if (!reg.data_inicio || !reg.colaborador_id) return;
            const qtdDias = (reg.tipo_registro === 'ATESTADO' || reg.tipo_registro === 'LICENCA')
                ? Math.max(1, parseInt(reg.dias_afastamento || 1, 10))
                : 1;
            for (let i = 0; i < qtdDias; i++) {
                const diaIso = adicionarDiasISORH(reg.data_inicio, i);
                if (diaIso >= dataInicio && diaIso <= dataFim) {
                    absMap[`${String(reg.colaborador_id)}_${diaIso}`] = reg;
                }
            }
        });
        window.__rhEscalaState.absenteismoMap = absMap;

        // 8. Integração com Férias (rh_ferias: Aprovada, Em Gozo, Concluída)
        let qFerias = client
            .from('rh_ferias')
            .select('id, colaborador_id, data_inicio, data_fim, status, filial_id')
            .in('status', ['Aprovada', 'Em Gozo', 'Concluída'])
            .lte('data_inicio', dataFim)
            .gte('data_fim', dataInicio);
        if (filialId !== null) qFerias = qFerias.eq('filial_id', filialId);

        const { data: feriasData } = await qFerias;
        const feriasMap = {};
        (feriasData || []).forEach(f => {
            if (!f.data_inicio || !f.data_fim || !f.colaborador_id) return;
            let cursor = f.data_inicio < dataInicio ? dataInicio : f.data_inicio;
            const fimLoop = f.data_fim > dataFim ? dataFim : f.data_fim;
            let seg = 0;
            while (cursor <= fimLoop && seg < 45) {
                feriasMap[`${String(f.colaborador_id)}_${cursor}`] = f;
                cursor = adicionarDiasISORH(cursor, 1);
                seg++;
            }
        });
        window.__rhEscalaState.feriasMap = feriasMap;

        atualizarKPIsEscalaRH();
        window.renderizarTabelaEscalaRH();
    } catch (err) {
        console.error('[RH Escala] Erro ao carregar:', err);
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="${diasNoMes + 7}" class="p-6 text-center text-red-400">Erro ao carregar dados: ${err.message}</td></tr>`;
        }
    }
};

// ==================== FILTROS E KPIS ====================
function preencherFiltrosEscalaRH(colaboradores) {
    const selSetor = document.getElementById('rhEscalaFiltroSetor');
    const selCargo = document.getElementById('rhEscalaFiltroCargo');
    const selLote = document.getElementById('rhLoteEscopo');
    const selOutroColab = document.getElementById('rhTrocaOutroColab');

    const setorAtual = selSetor ? selSetor.value : '';
    const cargoAtual = selCargo ? selCargo.value : '';

    const setores = [...new Set(colaboradores.map(c => getNomeSetorRHEscala(c.setor_id)).filter(s => s && s !== 'Sem Setor'))].sort();
    const cargos = [...new Set(colaboradores.map(c => c.funcao || '').filter(Boolean))].sort();

    if (selSetor) {
        selSetor.innerHTML = '<option value="">Todos os Setores</option>' +
            setores.map(s => `<option value="${s}">${s}</option>`).join('');
        selSetor.value = setorAtual;
    }

    if (selCargo) {
        selCargo.innerHTML = '<option value="">Todas as Funções</option>' +
            cargos.map(c => `<option value="${c}">${c}</option>`).join('');
        selCargo.value = cargoAtual;
    }

    if (selLote) {
        selLote.innerHTML = '<option value="FILTRADOS">Todos os colaboradores filtrados na tela</option>' +
            cargos.map(f => `<option value="FUNCAO::${f}">Toda a Função: ${f}</option>`).join('') +
            '<optgroup label="Colaborador Individual">' +
            colaboradores.map(c => `<option value="${c.id}">${c.nome} (${c.funcao || '-'})</option>`).join('') +
            '</optgroup>';
    }

    if (selOutroColab) {
        selOutroColab.innerHTML = '<option value="">Selecione o colega para trocar...</option>' +
            colaboradores.map(c => `<option value="${c.id}">${c.nome} (${c.funcao || '-'})</option>`).join('');
    }
}

function getColaboradoresFiltradosRHEscala() {
    const busca = (document.getElementById('rhEscalaBusca')?.value || '').trim().toLowerCase();
    const letraFiltro = document.getElementById('rhEscalaFiltroLetra')?.value || '';
    const setor = document.getElementById('rhEscalaFiltroSetor')?.value || '';
    const cargo = document.getElementById('rhEscalaFiltroCargo')?.value || '';
    const jornadaFiltro = document.getElementById('rhEscalaFiltroJornada')?.value || '';
    const { configMap } = window.__rhEscalaState;

    return window.__rhEscalaState.colaboradores.filter(c => {
        const nome = String(c.nome || '').toLowerCase();
        const mat = String(c.cod_funcionario || '').toLowerCase();
        const cSetor = getNomeSetorRHEscala(c.setor_id);
        const cCargo = c.funcao || '';
        const cfg = configMap[String(c.id)];

        if (busca && !nome.includes(busca) && !mat.includes(busca)) return false;
        if (setor && cSetor !== setor) return false;
        if (cargo && cCargo !== cargo) return false;

        if (letraFiltro) {
            if (letraFiltro === 'SEM_LETRA') {
                if (cfg && cfg.letra) return false;
            } else {
                if (!cfg || cfg.letra !== letraFiltro) return false;
            }
        }

        if (jornadaFiltro) {
            if (!cfg || cfg.jornada_horas !== jornadaFiltro) return false;
        }
        return true;
    });
}

function atualizarKPIsEscalaRH() {
    const { colaboradores, ano, mes, diasNoMes, extrasBHMap } = window.__rhEscalaState;
    const hojeStr = getDataHojeISORHEscala();

    let dia = 0, noite = 0, folga = 0, totalHHTMes = 0, totalHHTAteHoje = 0;

    colaboradores.forEach(c => {
        const regHoje = calcularEscalaDiaAutomaticaRH(c.id, hojeStr);
        if (regHoje) {
            if (['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(regHoje.status)) dia++;
            else if (regHoje.status === 'N') noite++;
            else if (['F', 'DSR', 'FER'].includes(regHoje.status)) folga++;
        }

        for (let d = 1; d <= diasNoMes; d++) {
            const dataStr = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const reg = calcularEscalaDiaAutomaticaRH(c.id, dataStr);
            if (reg && ['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(reg.status)) {
                const hrs = typeof reg.horas_liquidas === 'number'
                    ? reg.horas_liquidas
                    : (parseHorasJornadaRH(reg.jornada_horas) || (['D', 'N'].includes(reg.status) ? 12 : 8));
                totalHHTMes += hrs;
                if (dataStr <= hojeStr) {
                    totalHHTAteHoje += hrs;
                }
            }
        }
    });

    const idsAtivos = new Set(colaboradores.map(c => String(c.id)));
    const totalExtrasMes = Object.values(extrasBHMap || {}).filter(b => idsAtivos.has(String(b.motorista_id))).length;

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('rhEscalaKpiTotal', colaboradores.length);
    setTxt('rhEscalaKpiDia', dia);
    setTxt('rhEscalaKpiNoite', noite);
    setTxt('rhEscalaKpiFolga', folga);
    setTxt('rhEscalaKpiExtrasMes', totalExtrasMes);

    const elHHT = document.getElementById('rhEscalaKpiHHTMes');
    if (elHHT) {
        elHHT.innerHTML = `${Math.round(totalHHTAteHoje).toLocaleString('pt-BR')}h <span class="block text-[10px] font-semibold text-slate-400">Previsto mês: ${Math.round(totalHHTMes).toLocaleString('pt-BR')}h</span>`;
    }
}

window.resetarPaginaERenderizarEscalaRH = function() {
    window.__rhEscalaState.paginaAtual = 1;
    const selQtd = document.getElementById('rhEscalaItensPorPagina');
    if (selQtd) window.__rhEscalaState.itensPorPagina = parseInt(selQtd.value, 10) || 50;
    window.renderizarTabelaEscalaRH();
};

window.mudarPaginaEscalaRH = function(delta) {
    const filtrados = getColaboradoresFiltradosRHEscala();
    const totalPaginas = Math.max(1, Math.ceil(filtrados.length / window.__rhEscalaState.itensPorPagina));
    const nova = window.__rhEscalaState.paginaAtual + delta;
    if (nova >= 1 && nova <= totalPaginas) {
        window.__rhEscalaState.paginaAtual = nova;
        window.renderizarTabelaEscalaRH();
    }
};

// ==================== RENDERIZAÇÃO DA GRADE ====================
window.renderizarTabelaEscalaRH = function() {
    const thead = document.getElementById('rhEscalaThead');
    const tbody = document.getElementById('rhEscalaTbody');
    if (!thead || !tbody) return;

    const { ano, mes, diasNoMes, configMap, feriadosMapMes, extrasBHMap, diaDestacado, paginaAtual, itensPorPagina } = window.__rhEscalaState;
    const filtrados = getColaboradoresFiltradosRHEscala();
    const totalItens = filtrados.length;
    const totalPaginas = Math.max(1, Math.ceil(totalItens / itensPorPagina));
    const pagAtual = Math.min(paginaAtual, totalPaginas);
    window.__rhEscalaState.paginaAtual = pagAtual;

    const inicio = (pagAtual - 1) * itensPorPagina;
    const fim = Math.min(inicio + itensPorPagina, totalItens);
    const paginaSlice = filtrados.slice(inicio, fim);

    const infoEl = document.getElementById('rhEscalaPaginacaoInfo');
    const dispEl = document.getElementById('rhEscalaPaginaAtualDisplay');
    const btnPrev = document.getElementById('rhEscalaBtnPrev');
    const btnNext = document.getElementById('rhEscalaBtnNext');
    if (infoEl) infoEl.textContent = `Mostrando ${totalItens === 0 ? 0 : inicio + 1} a ${fim} de ${totalItens} colaboradores`;
    if (dispEl) dispEl.textContent = `${pagAtual} / ${totalPaginas}`;
    if (btnPrev) btnPrev.disabled = pagAtual <= 1;
    if (btnNext) btnNext.disabled = pagAtual >= totalPaginas;

    const diasSemana = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const hojeStr = getDataHojeISORHEscala();
    const dataRefSemanal = getDataReferenciaSemanalRH();
    const limiteRef = getLimiteSemanalPorDataRH(dataRefSemanal);

    let thHtml = '<tr>';
    thHtml += '<th class="sticky left-0 z-20 bg-slate-950 border-b border-r border-slate-800 px-3 py-2.5 text-left min-w-[260px] text-white font-bold">Colaborador</th>';
    thHtml += '<th class="bg-slate-950 border-b border-r border-slate-800 px-2 py-2.5 text-left min-w-[165px] text-slate-300 font-semibold">Letra / Escala / Almoço</th>';

    for (let d = 1; d <= diasNoMes; d++) {
        const dt = new Date(ano, mes - 1, d);
        const dow = dt.getDay();
        const isFds = (dow === 0 || dow === 6);
        const dataStr = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const isHoje = dataStr === hojeStr;
        const isDestacado = diaDestacado && dataStr === diaDestacado;
        const feriado = feriadosMapMes[dataStr];

        let clsDia = 'text-slate-300';
        if (isDestacado) clsDia = 'bg-yellow-500/35 text-yellow-200 ring-2 ring-inset ring-yellow-400';
        else if (feriado) clsDia = 'bg-rose-900/60 text-rose-200';
        else if (isHoje) clsDia = 'bg-emerald-900/50 text-emerald-300';
        else if (isFds) clsDia = 'bg-slate-900/90 text-amber-300';

        const tooltipDia = feriado ? `FERIADO (${feriado.tipo}): ${feriado.nome}` : (isDestacado ? 'Dia selecionado no filtro' : '');

        thHtml += `<th id="rhEscalaTh_${dataStr}" title="${tooltipDia.replace(/"/g, '&quot;')}" class="border-b border-r border-slate-800 px-1 py-2 text-center min-w-[38px] ${clsDia}">
            <div class="font-bold text-xs">${String(d).padStart(2, '0')}</div>
            <div class="text-[10px] opacity-80">${feriado ? 'FER' : diasSemana[dow]}</div>
        </th>`;
    }
    thHtml += `<th class="bg-slate-950 border-b border-r border-slate-800 px-2 py-2 text-center text-sky-300 font-bold whitespace-nowrap" title="Carga Horária Semanal (Semana de ${formatarDataBRRHEscala(dataRefSemanal)} • Limite: ${limiteRef}h)">Sem. (${limiteRef}h)</th>`;
    thHtml += '<th class="bg-slate-950 border-b border-r border-slate-800 px-2 py-2 text-center text-emerald-400 font-bold" title="Dias Trabalhados no Mês">Trab</th>';
    thHtml += '<th class="bg-slate-950 border-b border-r border-slate-800 px-2 py-2 text-center text-cyan-400 font-bold" title="Folgas / DSR / Feriados">Folg</th>';
    thHtml += '<th class="bg-slate-950 border-b border-r border-slate-800 px-2 py-2 text-center text-amber-300 font-bold" title="Horas Trabalhadas Acumuladas Até Hoje">HHT Hoje</th>';
    thHtml += '<th class="bg-slate-950 border-b border-slate-800 px-2 py-2 text-center text-white font-bold" title="Total de Horas Previstas no Mês">HHT Mês</th>';
    thHtml += '</tr>';
    thead.innerHTML = thHtml;

    if (paginaSlice.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${diasNoMes + 7}" class="p-8 text-center text-slate-400">Nenhum colaborador encontrado para os filtros aplicados.</td></tr>`;
        return;
    }

    let tbHtml = '';
    let funcaoAtual = null;

    paginaSlice.forEach(c => {
        const funcao = c.funcao || 'Sem Função Definida';
        if (funcao !== funcaoAtual) {
            funcaoAtual = funcao;
            const totalNaFuncao = filtrados.filter(x => (x.funcao || 'Sem Função Definida') === funcao).length;
            tbHtml += `<tr class="bg-slate-950/90 border-y border-slate-700/80">
                <td colspan="${diasNoMes + 7}" class="px-3 py-2 text-xs font-extrabold text-emerald-400 uppercase tracking-wider">
                    <i class="fas fa-briefcase mr-2"></i>${funcao}
                    <span class="ml-2 px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 text-[10px] font-bold">${totalNaFuncao} colab.</span>
                </td>
            </tr>`;
        }

        const cfgColab = configMap[String(c.id)];
        const matFmt = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '';
        const colabIdStr = String(c.id).replace(/'/g, "\\'");

        const badgeLetra = cfgColab && cfgColab.letra
            ? `<span class="px-1.5 py-0.5 rounded bg-blue-600/30 border border-blue-500/40 text-blue-200 font-extrabold text-[10px] mr-1">${cfgColab.letra}</span>`
            : '';

        let horarioResumo = '';
        if (cfgColab) {
            if (cfgColab.horario === HORARIO_ADM_PADRAO) {
                horarioResumo = dataRefSemanal >= DATA_VIGENCIA_EC141 ? '07:30-16:50' : '07h-17h (Sex 16h)';
            } else {
                horarioResumo = cfgColab.horario;
            }
        }
        const almocoResumo = cfgColab ? formatarIntervaloAlmocoRH(cfgColab.intervalo_almoco_min) : '';

        const resumoEscala = cfgColab
            ? `<div class="text-white font-bold text-[11px] flex items-center">${badgeLetra}${cfgColab.modelo_escala} (${cfgColab.jornada_horas})</div>
               <div class="text-[10px] text-emerald-400">${horarioResumo} <span class="text-amber-300 ml-1">• Int: ${almocoResumo}</span></div>`
            : `<span class="text-slate-500 text-[11px]">Sem padrão</span>`;

        const cargaSem = calcularCargaSemanalColaboradorRH(c.id, dataRefSemanal);
        const clsSem = cargaSem.excedeu
            ? 'text-red-300 bg-red-950/50 font-extrabold'
            : 'text-sky-300 bg-slate-950/40 font-bold';
        const titleSem = `Semana: ${formatarDataBRRHEscala(cargaSem.inicioSemana)} a ${formatarDataBRRHEscala(cargaSem.fimSemana)} | ${formatarHorasMinutosRH(cargaSem.horasSemanais)} / Limite ${cargaSem.limiteSemanal}h (${cargaSem.diasTrabalhados}d trab, ${cargaSem.diasFolga}d folga)`;

        let totalTrab = 0, totalFolg = 0, totalHorasMes = 0, totalHorasAteHoje = 0;

        tbHtml += '<tr class="hover:bg-slate-800/40 transition">';
        tbHtml += `<td class="sticky left-0 z-10 bg-slate-900 border-r border-slate-800 px-3 py-1.5 font-semibold text-white whitespace-nowrap">
            <div class="flex items-center justify-between gap-2">
                <div class="truncate max-w-[190px]" title="${c.nome}${c.data_admissao ? ' | Admissão: ' + formatarDataBRRHEscala(c.data_admissao) : ''}">
                    ${c.nome}
                    ${matFmt ? `<span class="block text-[10px] text-slate-400 font-normal">Mat: ${matFmt} • ${getNomeSetorRHEscala(c.setor_id)}</span>` : ''}
                </div>
                <div class="flex items-center gap-1">
                    <button onclick="abrirModalConfigIndividualRH('${colabIdStr}')" title="Configurar escala individual" class="text-slate-400 hover:text-emerald-400 p-1 rounded transition">
                        <i class="fas fa-cog text-xs"></i>
                    </button>
                    <button onclick="abrirModalHistoricoColabRH('${colabIdStr}')" title="Ver histórico de alterações" class="text-slate-400 hover:text-blue-400 p-1 rounded transition">
                        <i class="fas fa-history text-xs"></i>
                    </button>
                </div>
            </div>
        </td>`;
        tbHtml += `<td class="border-r border-slate-800 px-2 py-1.5 whitespace-nowrap">${resumoEscala}</td>`;

        for (let d = 1; d <= diasNoMes; d++) {
            const dataStr = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const reg = calcularEscalaDiaAutomaticaRH(c.id, dataStr);
            const extraBH = extrasBHMap[`${String(c.id)}_${dataStr}`];
            const isDestacado = diaDestacado && dataStr === diaDestacado;
            const tdHighlight = isDestacado ? 'bg-yellow-500/20' : '';
            const st = reg ? reg.status : '';

            if (st === 'NAO_ADMITIDO' || st === 'DESLIGADO') {
                const labelBloq = st === 'NAO_ADMITIDO' ? 'PRÉ' : 'DESL';
                const titleBloq = reg.observacao || (st === 'NAO_ADMITIDO' ? 'Pré-admissão' : 'Desligado');
                tbHtml += `<td class="border-r border-slate-800/80 p-0.5 text-center ${tdHighlight}">
                    <div title="${titleBloq.replace(/"/g, '&quot;')}"
                        class="w-full h-7 rounded border border-slate-800/70 bg-slate-950/80 text-slate-600 font-bold text-[9px] flex items-center justify-center select-none cursor-not-allowed">
                        ${labelBloq}
                    </div>
                </td>`;
                continue;
            }

            const cfg = RH_ESCALA_STATUS_CONFIG[st] || (
                (st === 'LIC' || st === 'LICENCA')
                    ? {
                        label: 'LIC',
                        desc: 'Licença',
                        bg: 'bg-purple-500/20 hover:bg-purple-500/30',
                        border: 'border-purple-500/50',
                        text: 'text-purple-200'
                    }
                    : null
            );

            if (reg) {
                if (['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(st)) {
                    totalTrab++;
                    const hrs = typeof reg.horas_liquidas === 'number'
                        ? reg.horas_liquidas
                        : (parseHorasJornadaRH(reg.jornada_horas) || (['D', 'N'].includes(st) ? 12 : 8));
                    totalHorasMes += hrs;
                    if (dataStr <= hojeStr) {
                        totalHorasAteHoje += hrs;
                    }
                } else if (['F', 'DSR', 'FER'].includes(st)) {
                    totalFolg++;
                }
            }

            const almocoTitle = (reg && reg.intervalo_almoco_min > 0) ? ` | Almoço: ${formatarIntervaloAlmocoRH(reg.intervalo_almoco_min)}` : '';
            const hrsTitle = (reg && reg.horas_liquidas > 0) ? ` | Líq: ${formatarHorasMinutosRH(reg.horas_liquidas)}` : '';
            const title = reg
                ? `${cfg ? cfg.desc : st}${reg.turno ? ' | ' + reg.turno : ''}${almocoTitle}${hrsTitle}${extraBH ? ' | ★ EXTRA NO BANCO DE HORAS' : ''}${reg.origem === 'FERIAS' ? ' | ★ INTEGRADO COM FÉRIAS' : ''}${reg.origem === 'ABSENTEISMO' ? ' | ★ INTEGRADO COM ABSENTEÍSMO' : ''}${reg.observacao ? ' | ' + reg.observacao : ''}`
                : 'Sem escala neste dia (Clique para definir)';

            if (cfg) {
                const dotHtml = extraBH
                    ? '<span class="w-1.5 h-1.5 rounded-full bg-fuchsia-400 absolute top-0.5 right-0.5"></span>'
                    : ((reg.origem === 'ABSENTEISMO' || reg.origem === 'FERIAS')
                        ? '<span class="w-1.5 h-1.5 rounded-full bg-amber-300 absolute top-0.5 right-0.5"></span>'
                        : (reg.origem === 'MANUAL' ? '<span class="w-1.5 h-1.5 rounded-full bg-white absolute top-0.5 right-0.5"></span>' : ''));

                tbHtml += `<td class="border-r border-slate-800/80 p-0.5 text-center ${tdHighlight}">
                    <button onclick="clicarCelulaEscalaRH('${colabIdStr}', '${dataStr}')" title="${title.replace(/"/g, '&quot;')}"
                        class="w-full h-7 rounded border ${cfg.bg} ${cfg.border} ${cfg.text} font-bold text-[11px] transition flex items-center justify-center relative">
                        ${cfg.label}
                        ${dotHtml}
                    </button>
                </td>`;
            } else {
                tbHtml += `<td class="border-r border-slate-800/80 p-0.5 text-center ${tdHighlight}">
                    <button onclick="clicarCelulaEscalaRH('${colabIdStr}', '${dataStr}')" title="${title}"
                        class="w-full h-7 rounded bg-slate-950/40 hover:bg-slate-800 text-slate-600 hover:text-slate-300 text-[11px] transition">
                        -
                    </button>
                </td>`;
            }
        }

        tbHtml += `<td title="${titleSem}" class="border-r border-slate-800 px-2 py-1.5 text-center whitespace-nowrap ${clsSem}">${formatarHorasMinutosRH(cargaSem.horasSemanais)}</td>`;
        tbHtml += `<td class="border-r border-slate-800 px-2 py-1.5 text-center font-bold text-emerald-300 bg-slate-950/40">${totalTrab}</td>`;
        tbHtml += `<td class="border-r border-slate-800 px-2 py-1.5 text-center font-bold text-cyan-300 bg-slate-950/40">${totalFolg}</td>`;
        tbHtml += `<td class="border-r border-slate-800 px-2 py-1.5 text-center font-extrabold text-amber-300 bg-slate-950/40">${formatarHorasMinutosRH(totalHorasAteHoje)}</td>`;
        tbHtml += `<td class="px-2 py-1.5 text-center font-extrabold text-white bg-slate-950/40">${formatarHorasMinutosRH(totalHorasMes)}</td>`;
        tbHtml += '</tr>';
    });

    tbody.innerHTML = tbHtml;
};

// ==================== PAINEL DE ACOMPANHAMENTO (HHT, EXTRAS & 24H) ====================
window.renderizarPainelAcompanhamentoRH = function() {
    const tbody = document.getElementById('rhPainelFuncaoTbody');
    const container = document.getElementById('rhCoberturaGridCards');
    if (!tbody || !container) return;

    const dataRef = document.getElementById('rhCoberturaDataRef')?.value || getDataHojeISORHEscala();
    const hojeStr = getDataHojeISORHEscala();
    const { colaboradores, ano, mes, diasNoMes, extrasBHMap } = window.__rhEscalaState;

    const grupos = {};
    colaboradores.forEach(c => {
        const f = c.funcao || 'Sem Função Definida';
        if (!grupos[f]) grupos[f] = { total: 0, dia: 0, noite: 0, folga: 0, ausente: 0, semEscala: 0, extrasMes: 0, hhtMes: 0, hhtAteHoje: 0 };
        grupos[f].total++;

        const regRef = calcularEscalaDiaAutomaticaRH(c.id, dataRef);
        if (!regRef || regRef.status === 'NAO_ADMITIDO' || regRef.status === 'DESLIGADO') grupos[f].semEscala++;
        else if (['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(regRef.status)) grupos[f].dia++;
        else if (regRef.status === 'N') grupos[f].noite++;
        else if (['F', 'DSR', 'FER'].includes(regRef.status)) grupos[f].folga++;
        else grupos[f].ausente++;

        for (let d = 1; d <= diasNoMes; d++) {
            const dStr = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const reg = calcularEscalaDiaAutomaticaRH(c.id, dStr);
            if (reg && ['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(reg.status)) {
                const hrs = typeof reg.horas_liquidas === 'number'
                    ? reg.horas_liquidas
                    : (parseHorasJornadaRH(reg.jornada_horas) || (['D', 'N'].includes(reg.status) ? 12 : 8));
                grupos[f].hhtMes += hrs;
                if (dStr <= hojeStr) grupos[f].hhtAteHoje += hrs;
            }
            if (extrasBHMap[`${String(c.id)}_${dStr}`]) {
                grupos[f].extrasMes++;
            }
        }
    });

    const funcoes = Object.keys(grupos).sort();
    if (funcoes.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-slate-400">Sem dados disponíveis.</td></tr>';
        container.innerHTML = '';
        return;
    }

    tbody.innerHTML = funcoes.map(f => {
        const g = grupos[f];
        return `<tr class="hover:bg-slate-800/40">
            <td class="px-4 py-2.5 font-bold text-white">${f}</td>
            <td class="px-4 py-2.5 text-center font-bold text-slate-200">${g.total}</td>
            <td class="px-4 py-2.5 text-center font-bold text-blue-300">${g.dia}</td>
            <td class="px-4 py-2.5 text-center font-bold text-purple-300">${g.noite}</td>
            <td class="px-4 py-2.5 text-center text-cyan-300">${g.folga}</td>
            <td class="px-4 py-2.5 text-center text-amber-300">${g.ausente}</td>
            <td class="px-4 py-2.5 text-center font-bold text-fuchsia-300">${g.extrasMes}</td>
            <td class="px-4 py-2.5 text-right font-extrabold text-emerald-300">
                ${Math.round(g.hhtAteHoje).toLocaleString('pt-BR')}h
                <span class="block text-[10px] text-slate-400 font-normal">Prev: ${Math.round(g.hhtMes).toLocaleString('pt-BR')}h</span>
            </td>
        </tr>`;
    }).join('');

    container.innerHTML = funcoes.map(f => {
        const g = grupos[f];
        return `
            <div class="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
                <div class="flex items-center justify-between border-b border-slate-800 pb-2">
                    <h4 class="font-bold text-white text-sm truncate" title="${f}">${f}</h4>
                    <span class="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold">${Math.round(g.hhtAteHoje).toLocaleString('pt-BR')}h / ${Math.round(g.hhtMes).toLocaleString('pt-BR')}h</span>
                </div>
                <div class="grid grid-cols-2 gap-2 text-xs">
                    <div class="bg-blue-500/10 border border-blue-500/30 rounded-lg p-2.5 flex items-center justify-between">
                        <span class="text-blue-300 font-semibold"><i class="fas fa-sun mr-1"></i>Dia / Adm</span>
                        <span class="text-white font-extrabold text-base">${g.dia}</span>
                    </div>
                    <div class="bg-purple-500/10 border border-purple-500/30 rounded-lg p-2.5 flex items-center justify-between">
                        <span class="text-purple-300 font-semibold"><i class="fas fa-moon mr-1"></i>Noite</span>
                        <span class="text-white font-extrabold text-base">${g.noite}</span>
                    </div>
                    <div class="bg-slate-800/70 border border-slate-700 rounded-lg p-2 flex items-center justify-between">
                        <span class="text-slate-300">Folga / Fer</span>
                        <span class="text-white font-bold">${g.folga}</span>
                    </div>
                    <div class="bg-fuchsia-500/10 border border-fuchsia-500/30 rounded-lg p-2 flex items-center justify-between">
                        <span class="text-fuchsia-300">Extras Mês</span>
                        <span class="text-white font-bold">${g.extrasMes}</span>
                    </div>
                </div>
                ${g.semEscala > 0 ? `<div class="text-[11px] text-red-400 font-semibold"><i class="fas fa-exclamation-circle mr-1"></i>${g.semEscala} sem escala nesta data</div>` : ''}
            </div>
        `;
    }).join('');
};