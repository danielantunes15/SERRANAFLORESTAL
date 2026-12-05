// ==================== modules/rh/escala/rh_escala.js ====================

window.__rhEscalaState = {
    colaboradores: [],
    setoresMap: {},
    escalasMap: {},      // Exceções/overrides manuais do mês: `${colaborador_id}_${YYYY-MM-DD}` -> registro
    configMap: {},       // Regra contínua (virada automática): `${colaborador_id}` -> config
    extrasBHMap: {},     // Registros do rh_banco_horas no mês: `${colaborador_id}_${YYYY-MM-DD}` -> registro BH
    feriadosList: [],
    feriadosMapMes: {},  // `YYYY-MM-DD` -> { nome, tipo }
    auditoriaLogs: [],
    ano: new Date().getFullYear(),
    mes: new Date().getMonth() + 1,
    diasNoMes: 30,
    paginaAtual: 1,
    itensPorPagina: 50
};

const RH_ESCALA_STATUS_CONFIG = {
    'EX':  { label: 'EX',  bg: 'bg-fuchsia-600/35 hover:bg-fuchsia-600/55', border: 'border-fuchsia-500/50', text: 'text-fuchsia-200', desc: 'Extra / Feriado Trabalhado' },
    'D':   { label: 'D',   bg: 'bg-blue-600/30 hover:bg-blue-600/50',       border: 'border-blue-500/40',    text: 'text-blue-200',    desc: 'Turno Dia' },
    'N':   { label: 'N',   bg: 'bg-purple-600/30 hover:bg-purple-600/50',   border: 'border-purple-500/40',  text: 'text-purple-200',  desc: 'Turno Noite' },
    'T':   { label: 'T',   bg: 'bg-emerald-600/30 hover:bg-emerald-600/50', border: 'border-emerald-500/40', text: 'text-emerald-200', desc: 'Trabalho Adm' },
    'M':   { label: 'M',   bg: 'bg-sky-600/30 hover:bg-sky-600/50',         border: 'border-sky-500/40',     text: 'text-sky-200',     desc: 'Turno Manhã 8h' },
    'TA':  { label: 'TA',  bg: 'bg-indigo-600/30 hover:bg-indigo-600/50',   border: 'border-indigo-500/40',  text: 'text-indigo-200',  desc: 'Turno Tarde 8h' },
    'F':   { label: 'F',   bg: 'bg-slate-700/60 hover:bg-slate-600/70',     border: 'border-slate-500/40',   text: 'text-slate-200',   desc: 'Folga' },
    'DSR': { label: 'DSR', bg: 'bg-cyan-600/30 hover:bg-cyan-600/50',       border: 'border-cyan-500/40',    text: 'text-cyan-200',    desc: 'Descanso Semanal' },
    'FER': { label: 'FER', bg: 'bg-rose-600/30 hover:bg-rose-600/50',       border: 'border-rose-500/40',    text: 'text-rose-200',    desc: 'Feriado' },
    'FE':  { label: 'FE',  bg: 'bg-amber-600/30 hover:bg-amber-600/50',     border: 'border-amber-500/40',   text: 'text-amber-200',   desc: 'Férias' },
    'AT':  { label: 'AT',  bg: 'bg-orange-600/30 hover:bg-orange-600/50',   border: 'border-orange-500/40',  text: 'text-orange-200',  desc: 'Atestado' },
    'FA':  { label: 'FA',  bg: 'bg-red-600/30 hover:bg-red-600/50',         border: 'border-red-500/40',     text: 'text-red-200',     desc: 'Falta' },
    'TR':  { label: 'TR',  bg: 'bg-teal-600/30 hover:bg-teal-600/50',       border: 'border-teal-500/40',    text: 'text-teal-200',    desc: 'Treinamento' }
};

function getSupabaseClientRHEscala() {
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (typeof db !== 'undefined' && db.supabase) return db.supabase;
    return null;
}

function getFilialAtualRHEscala() {
    if (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') {
        return parseInt(window.currentUser.filial_id, 10);
    }
    return null;
}

function getUsuarioLogadoNomeRHEscala() {
    if (window.currentUser) {
        return window.currentUser.nome || window.currentUser.username || window.currentUser.email || 'Usuário';
    }
    return 'Sistema';
}

function getNomeSetorRHEscala(setorId) {
    if (!setorId) return 'Sem Setor';
    return window.__rhEscalaState.setoresMap[String(setorId)] || 'Sem Setor';
}

function getDataHojeISORHEscala() {
    const hoje = new Date();
    return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
}

function parseHorasJornadaRH(jornadaStr) {
    if (!jornadaStr) return 0;
    const m = String(jornadaStr).match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
}

// ==================== GERADOR DE HORÁRIOS COMPLETOS (24H) ====================
function gerarOpcoesHorariosRH(jornada) {
    const opcoes = [];
    if (jornada === '12h') {
        for (let h = 0; h < 24; h++) {
            const ini = String(h).padStart(2, '0') + ':00';
            const fim = String((h + 12) % 24).padStart(2, '0') + ':00';
            const periodo = (h >= 5 && h < 17) ? 'Dia' : 'Noite';
            opcoes.push({ value: `${ini}-${fim}`, label: `${ini} às ${fim} (12h - ${periodo})` });
        }
    } else if (jornada === '8h') {
        opcoes.push({ value: '07:30-17:18', label: '07:30 às 17:18 (Adm Padrão 8h48)' });
        opcoes.push({ value: '08:00-17:48', label: '08:00 às 17:48 (Adm 8h48)' });
        opcoes.push({ value: '07:00-16:00', label: '07:00 às 16:00 (8h + 1h Int.)' });
        opcoes.push({ value: '08:00-17:00', label: '08:00 às 17:00 (8h + 1h Int.)' });
        for (let h = 0; h < 24; h++) {
            const ini = String(h).padStart(2, '0') + ':00';
            const fim = String((h + 8) % 24).padStart(2, '0') + ':00';
            const periodo = (h >= 5 && h < 13) ? 'Manhã' : (h >= 13 && h < 20 ? 'Tarde' : 'Noite');
            opcoes.push({ value: `${ini}-${fim}`, label: `${ini} às ${fim} (8h - ${periodo})` });
        }
    } else if (jornada === '6h') {
        for (let h = 0; h < 24; h++) {
            const ini = String(h).padStart(2, '0') + ':00';
            const fim = String((h + 6) % 24).padStart(2, '0') + ':00';
            opcoes.push({ value: `${ini}-${fim}`, label: `${ini} às ${fim} (6h)` });
        }
    } else {
        opcoes.push({ value: '', label: 'Não se aplica' });
    }
    return opcoes;
}

window.popularHorariosSelectRH = function(idSelectJornada, idSelectHorario, valorSelecionado = '') {
    const selJornada = document.getElementById(idSelectJornada);
    const selHorario = document.getElementById(idSelectHorario);
    if (!selJornada || !selHorario) return;

    const jornada = selJornada.value;
    const opcoes = gerarOpcoesHorariosRH(jornada);
    selHorario.innerHTML = opcoes.map(o => `<option value="${o.value}">${o.label}</option>`).join('');

    if (valorSelecionado && opcoes.some(o => o.value === valorSelecionado)) {
        selHorario.value = valorSelecionado;
    } else if (jornada === '12h') {
        selHorario.value = '06:00-18:00';
    } else if (jornada === '8h') {
        selHorario.value = '07:30-17:18';
    }
};

window.aoMudarModeloLoteRH = function() {
    const modelo = document.getElementById('rhLoteModelo')?.value || '4x2';
    const selJornada = document.getElementById('rhLoteJornada');
    if (!selJornada) return;

    if (['4x2', '4x4', '12x36'].includes(modelo)) {
        selJornada.value = '12h';
    } else {
        selJornada.value = '8h';
    }
    window.popularHorariosSelectRH('rhLoteJornada', 'rhLoteHorario');
};

function determinarTipoTurnoPorHorarioRH(modelo, jornada, horario) {
    if (modelo === '5x2' || modelo === '6x1') return 'T';
    const horaIni = parseInt(String(horario || '06:00').split(':')[0], 10);
    if (jornada === '8h') {
        if (horaIni >= 5 && horaIni < 13) return 'M';
        if (horaIni >= 13 && horaIni < 20) return 'TA';
        return 'N';
    }
    return (horaIni >= 5 && horaIni < 17) ? 'D' : 'N';
}

// ==================== MOTOR DE CÁLCULO AUTOMÁTICO CONTÍNUO ====================
function calcularEscalaDiaAutomaticaRH(colabId, dataStr) {
    const manual = window.__rhEscalaState.escalasMap[`${String(colabId)}_${dataStr}`];
    if (manual) {
        return { ...manual, origem: 'MANUAL' };
    }

    const cfg = window.__rhEscalaState.configMap[String(colabId)];
    if (!cfg) return null;

    const dt = new Date(dataStr + 'T00:00:00');
    const dtAncora = new Date(cfg.data_ancora + 'T00:00:00');
    const dow = dt.getDay();
    const diffDias = Math.floor((dt - dtAncora) / (1000 * 60 * 60 * 24));
    const feriado = window.__rhEscalaState.feriadosMapMes[dataStr];

    let status = cfg.turno_tipo || 'D';
    const modelo = cfg.modelo_escala;

    if (cfg.respeitar_feriados && feriado && (modelo === '5x2' || modelo === '6x1')) {
        status = 'FER';
    } else if (modelo === '5x2') {
        status = (dow === 0 || dow === 6) ? 'F' : (cfg.turno_tipo || 'T');
    } else if (modelo === '6x1') {
        status = (dow === 0) ? 'DSR' : (cfg.turno_tipo || 'T');
    } else if (modelo === '4x2') {
        const pos = ((diffDias % 6) + 6) % 6;
        status = pos < 4 ? (cfg.turno_tipo || 'D') : 'F';
    } else if (modelo === '4x4') {
        const pos = ((diffDias % 8) + 8) % 8;
        status = pos < 4 ? (cfg.turno_tipo || 'D') : 'F';
    } else if (modelo === '12x36') {
        const pos = ((diffDias % 2) + 2) % 2;
        status = pos === 0 ? (cfg.turno_tipo || 'D') : 'F';
    } else if (modelo === '6x2') {
        const pos = ((diffDias % 8) + 8) % 8;
        status = pos < 6 ? (cfg.turno_tipo || 'M') : 'F';
    }

    const isFolga = ['F', 'DSR', 'FER'].includes(status);

    return {
        colaborador_id: String(colabId),
        data: dataStr,
        status: status,
        jornada_horas: isFolga ? '-' : cfg.jornada_horas,
        modelo_escala: cfg.modelo_escala,
        turno: isFolga ? null : cfg.horario,
        observacao: null,
        updated_by: cfg.updated_by,
        updated_at: cfg.updated_at,
        origem: 'AUTO'
    };
}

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
    window.popularHorariosSelectRH('rhLoteJornada', 'rhLoteHorario');
    window.popularHorariosSelectRH('rhEscalaModalJornada', 'rhEscalaModalTurno');
    await window.carregarEscalaRH();
};

window.mudarAbaEscalaRH = function(aba) {
    const abas = {
        grade:     { div: 'abaEscalaGradeRH',     btn: 'tabBtnGradeRH' },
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

    if (aba === 'painel') window.renderizarPainelAcompanhamentoRH();
    if (aba === 'feriados') window.carregarFeriadosRH();
    if (aba === 'auditoria') window.carregarAuditoriaGeralRH();
};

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
        tbody.innerHTML = `<tr><td colspan="${diasNoMes + 5}" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando colaboradores, escalas e banco de horas...</td></tr>`;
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

        // 2. Feriados
        await window.carregarFeriadosRH(true);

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
            .filter(c => {
                const st = String(c.status || 'Ativo').toUpperCase();
                return st !== 'INATIVO' && st !== 'DESLIGADO';
            })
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

        // 5. Exceções manuais do mês (rh_escalas)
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

        // 6. Extras do Banco de Horas (rh_banco_horas) no mês selecionado
        let qBH = client.from('rh_banco_horas').select('id, motorista_id, data_extra, caminhao_placa, turno').gte('data_extra', dataInicio).lte('data_extra', dataFim);
        if (filialId !== null) qBH = qBH.eq('filial_id', filialId);
        const { data: bhData } = await qBH;

        const extrasBHMap = {};
        (bhData || []).forEach(b => {
            extrasBHMap[`${String(b.motorista_id)}_${b.data_extra}`] = b;
        });
        window.__rhEscalaState.extrasBHMap = extrasBHMap;

        atualizarKPIsEscalaRH();
        window.renderizarTabelaEscalaRH();
    } catch (err) {
        console.error('[RH Escala] Erro ao carregar:', err);
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="${diasNoMes + 5}" class="p-6 text-center text-red-400">Erro ao carregar dados: ${err.message}</td></tr>`;
        }
    }
};

// ==================== INTEGRAÇÃO COM BANCO DE HORAS ====================
async function sincronizarExtraBancoHorasRH(colab, dataStr, turno, atividade) {
    const client = getSupabaseClientRHEscala();
    if (!client || !colab) return;

    const key = `${String(colab.id)}_${dataStr}`;
    const existente = window.__rhEscalaState.extrasBHMap[key];

    const payload = {
        motorista_id: colab.id,
        data_extra: dataStr,
        caminhao_placa: atividade || 'Extra / Feriado (Escala RH)',
        turno: turno || '07:30-17:18',
        filial_id: colab.filial_id || getFilialAtualRHEscala()
    };

    if (existente && existente.id) {
        const { data, error } = await client
            .from('rh_banco_horas')
            .update({ caminhao_placa: payload.caminhao_placa, turno: payload.turno })
            .eq('id', existente.id)
            .select()
            .single();
        if (!error) window.__rhEscalaState.extrasBHMap[key] = data || { ...existente, ...payload };
    } else {
        const { data, error } = await client
            .from('rh_banco_horas')
            .insert([payload])
            .select()
            .single();
        if (!error) window.__rhEscalaState.extrasBHMap[key] = data || payload;
    }
}

async function removerExtraBancoHorasRH(colabId, dataStr) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const key = `${String(colabId)}_${dataStr}`;
    const existente = window.__rhEscalaState.extrasBHMap[key];
    if (!existente || !existente.id) return;

    const { error } = await client.from('rh_banco_horas').delete().eq('id', existente.id);
    if (error) throw error;
    delete window.__rhEscalaState.extrasBHMap[key];
}

window.removerExtraDoDiaModalRH = async function() {
    const colabId = document.getElementById('rhEscalaModalColabId').value;
    const dataStr = document.getElementById('rhEscalaModalData').value;
    const colab = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));

    const confirmar = typeof Swal !== 'undefined'
        ? (await Swal.fire({
            title: 'Remover Extra do Banco de Horas?',
            text: 'O lançamento será excluído do Banco de Horas e o dia voltará à escala normal.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Sim, remover',
            cancelButtonText: 'Cancelar'
        })).isConfirmed
        : confirm('Deseja remover esta extra do Banco de Horas?');

    if (!confirmar) return;

    try {
        await removerExtraBancoHorasRH(colabId, dataStr);

        // Se o status do dia era EX, remove a exceção para voltar à escala automática
        const manual = window.__rhEscalaState.escalasMap[`${String(colabId)}_${dataStr}`];
        const client = getSupabaseClientRHEscala();
        if (manual && manual.status === 'EX' && client) {
            await client.from('rh_escalas').delete().eq('colaborador_id', String(colabId)).eq('data', dataStr);
            delete window.__rhEscalaState.escalasMap[`${String(colabId)}_${dataStr}`];
        }

        if (client) {
            await client.from('rh_escalas_historico').insert([{
                filial_id: colab?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                colaborador_nome: colab?.nome || '',
                funcao: colab?.funcao || '',
                data_escala: dataStr,
                acao: 'REMOCAO_EXTRA_BH',
                status_anterior: 'EX',
                status_novo: 'REMOVIDO',
                observacao: 'Extra removida do Banco de Horas pela Escala',
                alterado_por: getUsuarioLogadoNomeRHEscala(),
                alterado_em: new Date().toISOString()
            }]);
        }

        window.fecharModalDiaEscalaRH();
        atualizarKPIsEscalaRH();
        window.renderizarTabelaEscalaRH();

        if (typeof Swal !== 'undefined') Swal.fire('Removido!', 'Extra removida do Banco de Horas com sucesso.', 'success');
    } catch (err) {
        console.error('[RH Escala] Erro ao remover extra:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao remover extra: ' + err.message, 'error');
    }
};

// ==================== FERIADOS DA FILIAL ====================
window.carregarFeriadosRH = async function(silencioso = false) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const filialId = getFilialAtualRHEscala();
    let q = client.from('rh_feriados').select('*').order('data', { ascending: true });
    if (filialId !== null) q = q.or(`filial_id.eq.${filialId},filial_id.is.null`);

    const { data, error } = await q;
    if (error) { console.warn('[RH Feriados] Aviso:', error.message); return; }

    const lista = data || [];
    window.__rhEscalaState.feriadosList = lista;

    const { ano, mes } = window.__rhEscalaState;
    const mesStr = String(mes).padStart(2, '0');
    const feriadosMapMes = {};

    lista.forEach(f => {
        if (!f.data) return;
        const [fAno, fMes, fDia] = f.data.split('-');
        if (f.recorrente && fMes === mesStr) {
            feriadosMapMes[`${ano}-${mesStr}-${fDia}`] = { nome: f.nome, tipo: f.tipo };
        } else if (fAno === String(ano) && fMes === mesStr) {
            feriadosMapMes[f.data] = { nome: f.nome, tipo: f.tipo };
        }
    });
    window.__rhEscalaState.feriadosMapMes = feriadosMapMes;

    if (!silencioso) renderizarTabelaFeriadosRH();
};

function renderizarTabelaFeriadosRH() {
    const tbody = document.getElementById('rhFeriadosTbody');
    if (!tbody) return;
    const lista = window.__rhEscalaState.feriadosList || [];

    if (lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="p-6 text-center text-slate-400">Nenhum feriado cadastrado para esta filial.</td></tr>';
        return;
    }

    tbody.innerHTML = lista.map(f => {
        const [y, m, d] = String(f.data || '').split('-');
        const dtFmt = y ? `${d}/${m}/${y}` : '-';
        const badgeTipo = f.tipo === 'Nacional'
            ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
            : 'bg-rose-500/20 text-rose-300 border-rose-500/30';

        return `<tr class="hover:bg-slate-800/40">
            <td class="px-4 py-2.5 text-white font-bold whitespace-nowrap">${dtFmt}</td>
            <td class="px-4 py-2.5 text-slate-200 font-semibold">${f.nome}</td>
            <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded border text-[10px] font-bold ${badgeTipo}">${f.tipo}</span></td>
            <td class="px-4 py-2.5 text-slate-300">${f.recorrente ? '<span class="text-emerald-400 font-bold">Sim (Todo Ano)</span>' : 'Não'}</td>
            <td class="px-4 py-2.5 text-slate-400">${f.created_by || '-'}</td>
            <td class="px-4 py-2.5 text-right">
                <button onclick="excluirFeriadoRH(${f.id})" class="px-2.5 py-1 bg-red-600/20 hover:bg-red-600/40 text-red-300 rounded text-xs font-semibold">
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        </tr>`;
    }).join('');
}

window.salvarFeriadoRH = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const data = document.getElementById('rhFeriadoData')?.value;
    const nome = (document.getElementById('rhFeriadoNome')?.value || '').trim();
    const tipo = document.getElementById('rhFeriadoTipo')?.value || 'Municipal';
    const recorrente = document.getElementById('rhFeriadoRecorrente')?.checked || false;

    if (!data || !nome) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Informe a data e o nome do feriado.', 'warning');
        return;
    }

    const payload = {
        filial_id: tipo === 'Nacional' ? null : getFilialAtualRHEscala(),
        data: data,
        nome: nome,
        tipo: tipo,
        recorrente: recorrente,
        created_by: getUsuarioLogadoNomeRHEscala()
    };

    const { error } = await client.from('rh_feriados').insert([payload]);
    if (error) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Erro ao salvar feriado: ' + error.message, 'error');
        return;
    }

    document.getElementById('rhFeriadoData').value = '';
    document.getElementById('rhFeriadoNome').value = '';
    document.getElementById('rhFeriadoRecorrente').checked = false;

    await window.carregarFeriadosRH();
    window.renderizarTabelaEscalaRH();
    if (typeof Swal !== 'undefined') Swal.fire('Salvo!', 'Feriado cadastrado com sucesso.', 'success');
};

window.excluirFeriadoRH = async function(id) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const confirmar = typeof Swal !== 'undefined'
        ? (await Swal.fire({ title: 'Excluir feriado?', icon: 'warning', showCancelButton: true, confirmButtonText: 'Sim, excluir', cancelButtonText: 'Cancelar' })).isConfirmed
        : confirm('Deseja excluir este feriado?');

    if (!confirmar) return;

    const { error } = await client.from('rh_feriados').delete().eq('id', id);
    if (error) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', error.message, 'error');
        return;
    }
    await window.carregarFeriadosRH();
    window.renderizarTabelaEscalaRH();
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
    const setor = document.getElementById('rhEscalaFiltroSetor')?.value || '';
    const cargo = document.getElementById('rhEscalaFiltroCargo')?.value || '';
    const jornadaFiltro = document.getElementById('rhEscalaFiltroJornada')?.value || '';
    const { configMap } = window.__rhEscalaState;

    return window.__rhEscalaState.colaboradores.filter(c => {
        const nome = String(c.nome || '').toLowerCase();
        const mat = String(c.cod_funcionario || '').toLowerCase();
        const cSetor = getNomeSetorRHEscala(c.setor_id);
        const cCargo = c.funcao || '';

        if (busca && !nome.includes(busca) && !mat.includes(busca)) return false;
        if (setor && cSetor !== setor) return false;
        if (cargo && cCargo !== cargo) return false;

        if (jornadaFiltro) {
            const cfg = configMap[String(c.id)];
            if (!cfg || cfg.jornada_horas !== jornadaFiltro) return false;
        }
        return true;
    });
}

function atualizarKPIsEscalaRH() {
    const { colaboradores, ano, mes, diasNoMes, extrasBHMap } = window.__rhEscalaState;
    const hojeStr = getDataHojeISORHEscala();

    let dia = 0, noite = 0, folga = 0, totalHHTMes = 0;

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
                totalHHTMes += parseHorasJornadaRH(reg.jornada_horas) || (['D', 'N'].includes(reg.status) ? 12 : 8);
            }
        }
    });

    const totalExtrasMes = Object.keys(extrasBHMap || {}).length;

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('rhEscalaKpiTotal', colaboradores.length);
    setTxt('rhEscalaKpiDia', dia);
    setTxt('rhEscalaKpiNoite', noite);
    setTxt('rhEscalaKpiFolga', folga);
    setTxt('rhEscalaKpiExtrasMes', totalExtrasMes);
    setTxt('rhEscalaKpiHHTMes', `${totalHHTMes.toLocaleString('pt-BR')}h`);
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

    const { ano, mes, diasNoMes, configMap, feriadosMapMes, extrasBHMap, paginaAtual, itensPorPagina } = window.__rhEscalaState;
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

    let thHtml = '<tr>';
    thHtml += '<th class="sticky left-0 z-20 bg-slate-950 border-b border-r border-slate-800 px-3 py-2.5 text-left min-w-[260px] text-white font-bold">Colaborador</th>';
    thHtml += '<th class="bg-slate-950 border-b border-r border-slate-800 px-2 py-2.5 text-left min-w-[140px] text-slate-300 font-semibold">Escala / Horário</th>';

    for (let d = 1; d <= diasNoMes; d++) {
        const dt = new Date(ano, mes - 1, d);
        const dow = dt.getDay();
        const isFds = (dow === 0 || dow === 6);
        const dataStr = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const isHoje = dataStr === hojeStr;
        const feriado = feriadosMapMes[dataStr];

        let clsDia = 'text-slate-300';
        if (feriado) clsDia = 'bg-rose-900/60 text-rose-200';
        else if (isHoje) clsDia = 'bg-emerald-900/50 text-emerald-300';
        else if (isFds) clsDia = 'bg-slate-900/90 text-amber-300';

        const tooltipDia = feriado ? `FERIADO (${feriado.tipo}): ${feriado.nome}` : '';

        thHtml += `<th title="${tooltipDia.replace(/"/g, '&quot;')}" class="border-b border-r border-slate-800 px-1 py-2 text-center min-w-[38px] ${clsDia}">
            <div class="font-bold text-xs">${String(d).padStart(2, '0')}</div>
            <div class="text-[10px] opacity-80">${feriado ? 'FER' : diasSemana[dow]}</div>
        </th>`;
    }
    thHtml += '<th class="bg-slate-950 border-b border-r border-slate-800 px-2 py-2 text-center text-emerald-400 font-bold" title="Dias Trabalhados">Trab</th>';
    thHtml += '<th class="bg-slate-950 border-b border-r border-slate-800 px-2 py-2 text-center text-cyan-400 font-bold" title="Folgas / DSR / Feriados">Folg</th>';
    thHtml += '<th class="bg-slate-950 border-b border-slate-800 px-2 py-2 text-center text-white font-bold" title="Total de Horas Escaladas (HHT)">HHT</th>';
    thHtml += '</tr>';
    thead.innerHTML = thHtml;

    if (paginaSlice.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${diasNoMes + 5}" class="p-8 text-center text-slate-400">Nenhum colaborador encontrado para os filtros aplicados.</td></tr>`;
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
                <td colspan="${diasNoMes + 5}" class="px-3 py-2 text-xs font-extrabold text-emerald-400 uppercase tracking-wider">
                    <i class="fas fa-briefcase mr-2"></i>${funcao}
                    <span class="ml-2 px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 text-[10px] font-bold">${totalNaFuncao} colab.</span>
                </td>
            </tr>`;
        }

        const cfgColab = configMap[String(c.id)];
        const matFmt = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '';
        const colabIdStr = String(c.id).replace(/'/g, "\\'");

        const resumoEscala = cfgColab
            ? `<div class="text-white font-bold text-[11px]">${cfgColab.modelo_escala} (${cfgColab.jornada_horas})</div><div class="text-[10px] text-emerald-400">${cfgColab.horario}</div>`
            : `<span class="text-slate-500 text-[11px]">Sem padrão</span>`;

        let totalTrab = 0, totalFolg = 0, totalHoras = 0;

        tbHtml += '<tr class="hover:bg-slate-800/40 transition">';
        tbHtml += `<td class="sticky left-0 z-10 bg-slate-900 border-r border-slate-800 px-3 py-1.5 font-semibold text-white whitespace-nowrap">
            <div class="flex items-center justify-between gap-2">
                <div class="truncate max-w-[190px]" title="${c.nome}">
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
            const st = reg ? reg.status : '';
            const cfg = RH_ESCALA_STATUS_CONFIG[st];

            if (reg) {
                if (['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(st)) {
                    totalTrab++;
                    totalHoras += parseHorasJornadaRH(reg.jornada_horas) || (['D', 'N'].includes(st) ? 12 : 8);
                } else if (['F', 'DSR', 'FER'].includes(st)) {
                    totalFolg++;
                }
            }

            const title = reg
                ? `${cfg ? cfg.desc : st}${reg.jornada_horas && reg.jornada_horas !== '-' ? ' (' + reg.jornada_horas + ')' : ''}${reg.turno ? ' | ' + reg.turno : ''}${extraBH ? ' | ★ EXTRA NO BANCO DE HORAS' : ''}${reg.observacao ? ' | Obs: ' + reg.observacao : ''}`
                : 'Clique para definir';

            if (cfg) {
                tbHtml += `<td class="border-r border-slate-800/80 p-0.5 text-center">
                    <button onclick="clicarCelulaEscalaRH('${colabIdStr}', '${dataStr}')" title="${title.replace(/"/g, '&quot;')}"
                        class="w-full h-7 rounded border ${cfg.bg} ${cfg.border} ${cfg.text} font-bold text-[11px] transition flex items-center justify-center relative">
                        ${cfg.label}
                        ${extraBH ? '<span class="w-1.5 h-1.5 rounded-full bg-fuchsia-400 absolute top-0.5 right-0.5"></span>' : (reg.origem === 'MANUAL' ? '<span class="w-1.5 h-1.5 rounded-full bg-white absolute top-0.5 right-0.5"></span>' : '')}
                    </button>
                </td>`;
            } else {
                tbHtml += `<td class="border-r border-slate-800/80 p-0.5 text-center">
                    <button onclick="clicarCelulaEscalaRH('${colabIdStr}', '${dataStr}')" title="${title}"
                        class="w-full h-7 rounded bg-slate-950/40 hover:bg-slate-800 text-slate-600 hover:text-slate-300 text-[11px] transition">
                        -
                    </button>
                </td>`;
            }
        }

        tbHtml += `<td class="border-r border-slate-800 px-2 py-1.5 text-center font-bold text-emerald-300 bg-slate-950/40">${totalTrab}</td>`;
        tbHtml += `<td class="border-r border-slate-800 px-2 py-1.5 text-center font-bold text-cyan-300 bg-slate-950/40">${totalFolg}</td>`;
        tbHtml += `<td class="px-2 py-1.5 text-center font-extrabold text-white bg-slate-950/40">${totalHoras}h</td>`;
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
    const { colaboradores, ano, mes, diasNoMes, extrasBHMap } = window.__rhEscalaState;

    const grupos = {};
    colaboradores.forEach(c => {
        const f = c.funcao || 'Sem Função Definida';
        if (!grupos[f]) grupos[f] = { total: 0, dia: 0, noite: 0, folga: 0, ausente: 0, semEscala: 0, extrasMes: 0, hhtMes: 0 };
        grupos[f].total++;

        const regRef = calcularEscalaDiaAutomaticaRH(c.id, dataRef);
        if (!regRef) grupos[f].semEscala++;
        else if (['D', 'T', 'M', 'TA', 'TR', 'EX'].includes(regRef.status)) grupos[f].dia++;
        else if (regRef.status === 'N') grupos[f].noite++;
        else if (['F', 'DSR', 'FER'].includes(regRef.status)) grupos[f].folga++;
        else grupos[f].ausente++;

        for (let d = 1; d <= diasNoMes; d++) {
            const dStr = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const reg = calcularEscalaDiaAutomaticaRH(c.id, dStr);
            if (reg && ['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(reg.status)) {
                grupos[f].hhtMes += parseHorasJornadaRH(reg.jornada_horas) || (['D', 'N'].includes(reg.status) ? 12 : 8);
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
            <td class="px-4 py-2.5 text-right font-extrabold text-emerald-300">${g.hhtMes.toLocaleString('pt-BR')}h</td>
        </tr>`;
    }).join('');

    container.innerHTML = funcoes.map(f => {
        const g = grupos[f];
        return `
            <div class="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
                <div class="flex items-center justify-between border-b border-slate-800 pb-2">
                    <h4 class="font-bold text-white text-sm truncate" title="${f}">${f}</h4>
                    <span class="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold">${g.hhtMes.toLocaleString('pt-BR')}h HHT</span>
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

// ==================== MODAL DO DIA: SUB-ABAS, EXTRA E TROCAS ====================
window.mudarSubAbaModalDiaRH = function(aba) {
    const divEd = document.getElementById('subAbaDiaEditar');
    const divTr = document.getElementById('subAbaDiaTrocar');
    const btnEd = document.getElementById('btnSubAbaDiaEditar');
    const btnTr = document.getElementById('btnSubAbaDiaTrocar');

    if (aba === 'editar') {
        divEd?.classList.remove('hidden');
        divTr?.classList.add('hidden');
        if (btnEd) btnEd.className = 'py-1.5 rounded-md text-xs font-bold bg-emerald-600 text-white transition';
        if (btnTr) btnTr.className = 'py-1.5 rounded-md text-xs font-bold text-slate-400 hover:text-white transition';
    } else {
        divEd?.classList.add('hidden');
        divTr?.classList.remove('hidden');
        if (btnTr) btnTr.className = 'py-1.5 rounded-md text-xs font-bold bg-blue-600 text-white transition';
        if (btnEd) btnEd.className = 'py-1.5 rounded-md text-xs font-bold text-slate-400 hover:text-white transition';
    }
};

window.aoMudarTipoTrocaRH = function() {
    const tipo = document.getElementById('rhTrocaTipo')?.value || 'PROPRIO';
    const boxProp = document.getElementById('rhTrocaBoxProprio');
    const boxCol = document.getElementById('rhTrocaBoxColega');
    if (tipo === 'PROPRIO') {
        boxProp?.classList.remove('hidden');
        boxCol?.classList.add('hidden');
    } else {
        boxProp?.classList.add('hidden');
        boxCol?.classList.remove('hidden');
    }
};

window.aoMudarStatusModalDiaRH = function() {
    const st = document.getElementById('rhEscalaModalStatus')?.value;
    const dataStr = document.getElementById('rhEscalaModalData')?.value;
    const fer = window.__rhEscalaState.feriadosMapMes[dataStr];
    const blocoBH = document.getElementById('rhBlocoExtraBHModal');
    const chkBH = document.getElementById('rhEscalaModalGerarExtraBH');
    const inpAtiv = document.getElementById('rhEscalaModalAtividadeBH');

    const isNaoTrabalho = ['F', 'DSR', 'FER', 'FE', 'AT', 'FA', 'LIMPAR'].includes(st);
    if (blocoBH) {
        blocoBH.classList.toggle('hidden', isNaoTrabalho);
    }

    if (st === 'EX') {
        if (chkBH) chkBH.checked = true;
        if (inpAtiv && !inpAtiv.value) {
            inpAtiv.value = fer ? `Feriado Trabalhado (${fer.nome})` : 'Extra / Feriado (Horário Adm)';
        }
    } else if (isNaoTrabalho) {
        if (chkBH) chkBH.checked = false;
    }
};

window.clicarCelulaEscalaRH = async function(colabId, dataStr) {
    const pincel = document.getElementById('rhEscalaPincelRapido')?.value || 'MODAL';
    if (pincel !== 'MODAL') {
        const [st, jornada, turno] = pincel.split('|');
        const fer = window.__rhEscalaState.feriadosMapMes[dataStr];
        const gerarBH = (st === 'EX');
        const ativBH = fer ? `Feriado Trabalhado (${fer.nome})` : 'Extra / Feriado (Escala RH)';
        await salvarRegistroDiretoEscalaRH(colabId, dataStr, st, jornada || '-', turno || '', 'Edição rápida (Pincel)', gerarBH, ativBH);
        return;
    }

    const colab = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    const reg = calcularEscalaDiaAutomaticaRH(colabId, dataStr);
    const fer = window.__rhEscalaState.feriadosMapMes[dataStr];
    const extraBH = window.__rhEscalaState.extrasBHMap[`${String(colabId)}_${dataStr}`];

    window.mudarSubAbaModalDiaRH('editar');
    document.getElementById('rhEscalaModalColabId').value = colabId;
    document.getElementById('rhEscalaModalData').value = dataStr;
    document.getElementById('rhEscalaModalColabNome').textContent = colab ? `${colab.nome} (${colab.funcao || '-'})` : `ID ${colabId}`;

    const [y, m, d] = dataStr.split('-');
    document.getElementById('rhEscalaModalDataLabel').textContent = `Data: ${d}/${m}/${y}${fer ? ' • FERIADO: ' + fer.nome : ''}`;

    const elUlt = document.getElementById('rhEscalaModalUltimaEdicao');
    if (elUlt) {
        elUlt.textContent = reg && reg.updated_by
            ? `${reg.origem === 'MANUAL' ? 'Ajuste manual' : 'Escala automática'} por ${reg.updated_by}`
            : 'Sem escala definida.';
    }

    const statusInicial = reg ? reg.status : (fer ? 'FER' : 'D');
    const jornadaAtual = reg && reg.jornada_horas && reg.jornada_horas !== '-' ? reg.jornada_horas : '8h';

    document.getElementById('rhEscalaModalStatus').value = statusInicial;
    document.getElementById('rhEscalaModalJornada').value = jornadaAtual;
    window.popularHorariosSelectRH('rhEscalaModalJornada', 'rhEscalaModalTurno', reg?.turno || '');
    document.getElementById('rhEscalaModalObs').value = reg ? (reg.observacao || '') : '';

    // Estado limpo e exato da caixinha do Banco de Horas
    const avisoBH = document.getElementById('rhAvisoExtraExistenteBH');
    const chkBH = document.getElementById('rhEscalaModalGerarExtraBH');
    const inpAtiv = document.getElementById('rhEscalaModalAtividadeBH');
    const blocoBH = document.getElementById('rhBlocoExtraBHModal');

    const isNaoTrabalho = ['F', 'DSR', 'FER', 'FE', 'AT', 'FA', 'LIMPAR'].includes(statusInicial);
    if (blocoBH) blocoBH.classList.toggle('hidden', isNaoTrabalho && !extraBH);
    if (avisoBH) avisoBH.classList.toggle('hidden', !extraBH);
    if (chkBH) chkBH.checked = Boolean(extraBH);
    if (inpAtiv) inpAtiv.value = extraBH ? (extraBH.caminhao_placa || '') : (fer ? `Feriado Trabalhado (${fer.nome})` : '');

    // Limpa campos da aba de troca
    document.getElementById('rhTrocaDataDestino').value = '';
    document.getElementById('rhTrocaObs').value = '';
    document.getElementById('rhTrocaTipo').value = 'PROPRIO';
    window.aoMudarTipoTrocaRH();

    const modal = document.getElementById('modalEditarDiaEscalaRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalDiaEscalaRH = function() {
    const modal = document.getElementById('modalEditarDiaEscalaRH');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.salvarDiaEscalaRH = async function() {
    const colabId = document.getElementById('rhEscalaModalColabId').value;
    const dataStr = document.getElementById('rhEscalaModalData').value;
    const status = document.getElementById('rhEscalaModalStatus').value;
    const jornada = document.getElementById('rhEscalaModalJornada').value;
    const turno = document.getElementById('rhEscalaModalTurno').value;
    const obs = document.getElementById('rhEscalaModalObs').value.trim();
    const gerarExtraBH = document.getElementById('rhEscalaModalGerarExtraBH')?.checked || false;
    const atividadeBH = (document.getElementById('rhEscalaModalAtividadeBH')?.value || '').trim();

    await salvarRegistroDiretoEscalaRH(colabId, dataStr, status, jornada, turno, obs, gerarExtraBH, atividadeBH);
    window.fecharModalDiaEscalaRH();
};

async function salvarRegistroDiretoEscalaRH(colabId, dataStr, status, jornada, turno, obs, gerarExtraBH = false, atividadeBH = '') {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    try {
        const key = `${String(colabId)}_${dataStr}`;
        const regAnterior = calcularEscalaDiaAutomaticaRH(colabId, dataStr);
        const tinhaExtraBH = Boolean(window.__rhEscalaState.extrasBHMap[key]);
        const colab = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
        const usuario = getUsuarioLogadoNomeRHEscala();
        const agora = new Date().toISOString();

        if (status === 'LIMPAR') {
            const { error } = await client.from('rh_escalas').delete().eq('colaborador_id', String(colabId)).eq('data', dataStr);
            if (error) throw error;
            delete window.__rhEscalaState.escalasMap[key];

            if (tinhaExtraBH) {
                await removerExtraBancoHorasRH(colabId, dataStr);
            }

            await client.from('rh_escalas_historico').insert([{
                filial_id: colab?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                colaborador_nome: colab?.nome || '',
                funcao: colab?.funcao || '',
                data_escala: dataStr,
                acao: 'EXCLUSAO_EXCECAO',
                status_anterior: regAnterior?.status || null,
                status_novo: 'AUTOMATICO',
                observacao: obs || 'Exceção removida',
                alterado_por: usuario,
                alterado_em: agora
            }]);
        } else {
            const isFolga = ['F', 'DSR', 'FER', 'FE', 'AT', 'FA'].includes(status);
            const payload = {
                filial_id: colab?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                data: dataStr,
                status: status,
                jornada_horas: isFolga ? '-' : (jornada || '8h'),
                turno: isFolga ? null : (turno || null),
                observacao: obs || null,
                updated_by: usuario,
                updated_at: agora
            };

            const { data, error } = await client.from('rh_escalas').upsert(payload, { onConflict: 'colaborador_id,data' }).select().single();
            if (error) throw error;
            window.__rhEscalaState.escalasMap[key] = data || payload;

            // Sincroniza ou remove do Banco de Horas conforme checkbox
            if (gerarExtraBH && !isFolga) {
                const fer = window.__rhEscalaState.feriadosMapMes[dataStr];
                const descAtiv = atividadeBH || (fer ? `Feriado Trabalhado (${fer.nome})` : 'Extra / Feriado (Escala RH)');
                await sincronizarExtraBancoHorasRH(colab, dataStr, payload.turno, descAtiv);
            } else if (!gerarExtraBH && tinhaExtraBH) {
                await removerExtraBancoHorasRH(colabId, dataStr);
            }

            await client.from('rh_escalas_historico').insert([{
                filial_id: payload.filial_id,
                colaborador_id: String(colabId),
                colaborador_nome: colab?.nome || '',
                funcao: colab?.funcao || '',
                data_escala: dataStr,
                acao: gerarExtraBH ? 'EXTRA_BANCO_HORAS' : 'AJUSTE_MANUAL',
                status_anterior: regAnterior?.status || null,
                status_novo: status,
                jornada_anterior: regAnterior?.jornada_horas || null,
                jornada_nova: payload.jornada_horas,
                turno_anterior: regAnterior?.turno || null,
                turno_novo: payload.turno,
                observacao: obs || (gerarExtraBH ? 'Lançado/Editado no Banco de Horas' : null),
                alterado_por: usuario,
                alterado_em: agora
            }]);
        }

        atualizarKPIsEscalaRH();
        window.renderizarTabelaEscalaRH();
    } catch (err) {
        console.error('[RH Escala] Erro ao salvar:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Não foi possível salvar: ' + err.message, 'error');
    }
}

// ==================== EXECUTAR TROCA DE DIA OU COM COLEGA (SEM EXTRA) ====================
window.executarTrocaEscalaRH = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const colabId = document.getElementById('rhEscalaModalColabId').value;
    const dataA = document.getElementById('rhEscalaModalData').value;
    const tipo = document.getElementById('rhTrocaTipo').value;
    const obsTexto = document.getElementById('rhTrocaObs').value.trim();

    const colabA = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    const regA = calcularEscalaDiaAutomaticaRH(colabId, dataA);
    const usuario = getUsuarioLogadoNomeRHEscala();
    const agora = new Date().toISOString();

    if (!regA) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'O colaborador não possui escala definida neste dia para trocar.', 'warning');
        return;
    }

    try {
        if (tipo === 'PROPRIO') {
            const dataB = document.getElementById('rhTrocaDataDestino').value;
            if (!dataB || dataB === dataA) {
                if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Selecione uma segunda data diferente para realizar a troca.', 'warning');
                return;
            }

            const regB = calcularEscalaDiaAutomaticaRH(colabId, dataB);
            if (!regB) {
                if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'O colaborador não possui escala definida na segunda data selecionada.', 'warning');
                return;
            }

            const fmtA = dataA.split('-').reverse().join('/');
            const fmtB = dataB.split('-').reverse().join('/');
            const notaTroca = obsTexto || `Troca de dia (${fmtA} <-> ${fmtB}) - Sem hora extra`;

            const payloadA = {
                filial_id: colabA?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                data: dataA,
                status: regB.status,
                jornada_horas: regB.jornada_horas,
                turno: regB.turno,
                observacao: notaTroca,
                updated_by: usuario,
                updated_at: agora
            };
            const payloadB = {
                filial_id: colabA?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                data: dataB,
                status: regA.status,
                jornada_horas: regA.jornada_horas,
                turno: regA.turno,
                observacao: notaTroca,
                updated_by: usuario,
                updated_at: agora
            };

            const { error } = await client.from('rh_escalas').upsert([payloadA, payloadB], { onConflict: 'colaborador_id,data' });
            if (error) throw error;

            await client.from('rh_escalas_historico').insert([
                {
                    filial_id: payloadA.filial_id,
                    colaborador_id: String(colabId),
                    colaborador_nome: colabA?.nome || '',
                    funcao: colabA?.funcao || '',
                    data_escala: dataA,
                    acao: 'TROCA_DIA',
                    status_anterior: regA.status,
                    status_novo: regB.status,
                    observacao: notaTroca,
                    alterado_por: usuario,
                    alterado_em: agora
                },
                {
                    filial_id: payloadB.filial_id,
                    colaborador_id: String(colabId),
                    colaborador_nome: colabA?.nome || '',
                    funcao: colabA?.funcao || '',
                    data_escala: dataB,
                    acao: 'TROCA_DIA',
                    status_anterior: regB.status,
                    status_novo: regA.status,
                    observacao: notaTroca,
                    alterado_por: usuario,
                    alterado_em: agora
                }
            ]);

            window.fecharModalDiaEscalaRH();
            await window.carregarEscalaRH();
            if (typeof Swal !== 'undefined') Swal.fire('Troca Realizada!', `Dias ${fmtA} e ${fmtB} invertidos sem gerar hora extra.`, 'success');

        } else {
            const outroId = document.getElementById('rhTrocaOutroColab').value;
            if (!outroId || String(outroId) === String(colabId)) {
                if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Selecione um colega diferente para trocar o dia.', 'warning');
                return;
            }

            const colabB = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(outroId));
            const regB = calcularEscalaDiaAutomaticaRH(outroId, dataA);
            if (!regB) {
                if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'O colega selecionado não possui escala definida nesta data.', 'warning');
                return;
            }

            const notaA = obsTexto || `Troca com ${colabB?.nome || 'colega'} - Sem hora extra`;
            const notaB = obsTexto || `Troca com ${colabA?.nome || 'colega'} - Sem hora extra`;

            const payloadA = {
                filial_id: colabA?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                data: dataA,
                status: regB.status,
                jornada_horas: regB.jornada_horas,
                turno: regB.turno,
                observacao: notaA,
                updated_by: usuario,
                updated_at: agora
            };
            const payloadB = {
                filial_id: colabB?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(outroId),
                data: dataA,
                status: regA.status,
                jornada_horas: regA.jornada_horas,
                turno: regA.turno,
                observacao: notaB,
                updated_by: usuario,
                updated_at: agora
            };

            const { error } = await client.from('rh_escalas').upsert([payloadA, payloadB], { onConflict: 'colaborador_id,data' });
            if (error) throw error;

            await client.from('rh_escalas_historico').insert([
                {
                    filial_id: payloadA.filial_id,
                    colaborador_id: String(colabId),
                    colaborador_nome: colabA?.nome || '',
                    funcao: colabA?.funcao || '',
                    data_escala: dataA,
                    acao: 'TROCA_COLEGA',
                    status_anterior: regA.status,
                    status_novo: regB.status,
                    observacao: notaA,
                    alterado_por: usuario,
                    alterado_em: agora
                },
                {
                    filial_id: payloadB.filial_id,
                    colaborador_id: String(outroId),
                    colaborador_nome: colabB?.nome || '',
                    funcao: colabB?.funcao || '',
                    data_escala: dataA,
                    acao: 'TROCA_COLEGA',
                    status_anterior: regB.status,
                    status_novo: regA.status,
                    observacao: notaB,
                    alterado_por: usuario,
                    alterado_em: agora
                }
            ]);

            window.fecharModalDiaEscalaRH();
            await window.carregarEscalaRH();
            if (typeof Swal !== 'undefined') Swal.fire('Troca Realizada!', `Escala invertida entre ${colabA?.nome} e ${colabB?.nome} sem gerar hora extra.`, 'success');
        }
    } catch (err) {
        console.error('[RH Escala] Erro na troca:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Não foi possível concluir a troca: ' + err.message, 'error');
    }
};

// ==================== CONFIGURAR ESCALA CONTÍNUA (LOTE OU INDIVIDUAL) ====================
window.abrirModalGerarEscalaLoteRH = function() {
    const { ano, mes } = window.__rhEscalaState;
    const titulo = document.getElementById('rhLoteModalTitulo');
    if (titulo) titulo.innerHTML = '<i class="fas fa-magic text-blue-400"></i> Configurar Escala Automática em Lote';

    const selEscopo = document.getElementById('rhLoteEscopo');
    if (selEscopo) selEscopo.value = 'FILTRADOS';

    const inpInicio = document.getElementById('rhLoteDataInicio');
    if (inpInicio) inpInicio.value = `${ano}-${String(mes).padStart(2, '0')}-01`;

    document.getElementById('rhLoteObs').value = '';
    window.aoMudarModeloLoteRH();

    const modal = document.getElementById('modalGerarLoteEscalaRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.abrirModalConfigIndividualRH = function(colabId) {
    const colab = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    const cfg = window.__rhEscalaState.configMap[String(colabId)];
    const { ano, mes } = window.__rhEscalaState;

    const titulo = document.getElementById('rhLoteModalTitulo');
    if (titulo) titulo.innerHTML = `<i class="fas fa-user-cog text-emerald-400"></i> Configurar Escala Individual: ${colab ? colab.nome : ''}`;

    const selEscopo = document.getElementById('rhLoteEscopo');
    if (selEscopo) selEscopo.value = String(colabId);

    if (cfg) {
        document.getElementById('rhLoteModelo').value = cfg.modelo_escala || '4x2';
        document.getElementById('rhLoteJornada').value = cfg.jornada_horas || '12h';
        window.popularHorariosSelectRH('rhLoteJornada', 'rhLoteHorario', cfg.horario || '');
        document.getElementById('rhLoteDataInicio').value = cfg.data_ancora || `${ano}-${String(mes).padStart(2, '0')}-01`;
        document.getElementById('rhLoteRespeitarFeriados').checked = Boolean(cfg.respeitar_feriados);
    } else {
        document.getElementById('rhLoteDataInicio').value = `${ano}-${String(mes).padStart(2, '0')}-01`;
        document.getElementById('rhLoteRespeitarFeriados').checked = false;
        window.aoMudarModeloLoteRH();
    }

    document.getElementById('rhLoteObs').value = '';

    const modal = document.getElementById('modalGerarLoteEscalaRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalGerarEscalaLoteRH = function() {
    const modal = document.getElementById('modalGerarLoteEscalaRH');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.executarGeracaoLoteEscalaRH = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const escopo = document.getElementById('rhLoteEscopo').value;
    const modelo = document.getElementById('rhLoteModelo').value;
    const jornada = document.getElementById('rhLoteJornada').value;
    const horario = document.getElementById('rhLoteHorario').value;
    const dataAncora = document.getElementById('rhLoteDataInicio').value;
    const respeitarFeriados = document.getElementById('rhLoteRespeitarFeriados')?.checked || false;
    const obsLote = document.getElementById('rhLoteObs').value.trim() || `Escala contínua ${modelo} (${jornada} | ${horario})`;

    if (!dataAncora) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Informe a Data Âncora de início do ciclo.', 'warning');
        return;
    }

    let alvos = [];
    if (escopo === 'FILTRADOS') {
        alvos = getColaboradoresFiltradosRHEscala();
    } else if (escopo.startsWith('FUNCAO::')) {
        const fAlvo = escopo.replace('FUNCAO::', '');
        alvos = window.__rhEscalaState.colaboradores.filter(c => (c.funcao || '') === fAlvo);
    } else {
        alvos = window.__rhEscalaState.colaboradores.filter(c => String(c.id) === String(escopo));
    }

    if (alvos.length === 0) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Nenhum colaborador selecionado.', 'warning');
        return;
    }

    const turnoTipo = determinarTipoTurnoPorHorarioRH(modelo, jornada, horario);
    const usuario = getUsuarioLogadoNomeRHEscala();
    const agora = new Date().toISOString();

    const configs = [];
    const logsLote = [];

    alvos.forEach(c => {
        const cfgAnt = window.__rhEscalaState.configMap[String(c.id)];
        configs.push({
            filial_id: c.filial_id || getFilialAtualRHEscala(),
            colaborador_id: String(c.id),
            modelo_escala: modelo,
            jornada_horas: jornada,
            horario: horario,
            turno_tipo: turnoTipo,
            data_ancora: dataAncora,
            respeitar_feriados: respeitarFeriados,
            updated_by: usuario,
            updated_at: agora
        });

        logsLote.push({
            filial_id: c.filial_id || getFilialAtualRHEscala(),
            colaborador_id: String(c.id),
            colaborador_nome: c.nome || '',
            funcao: c.funcao || '',
            data_escala: dataAncora,
            acao: alvos.length === 1 ? 'CONFIG_INDIVIDUAL' : 'CONFIG_ESCALA_CONTINUA',
            status_anterior: cfgAnt ? `${cfgAnt.modelo_escala} (${cfgAnt.horario})` : null,
            status_novo: `${modelo} (${horario})`,
            jornada_anterior: cfgAnt?.jornada_horas || null,
            jornada_nova: jornada,
            turno_anterior: cfgAnt?.horario || null,
            turno_novo: horario,
            modelo_escala: modelo,
            observacao: obsLote,
            alterado_por: usuario,
            alterado_em: agora
        });
    });

    try {
        if (typeof Swal !== 'undefined') {
            Swal.fire({ title: `Salvando escala automática para ${alvos.length} colaborador(es)...`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        }

        const chunkSize = 500;
        for (let i = 0; i < configs.length; i += chunkSize) {
            const { error } = await client.from('rh_escalas_config').upsert(configs.slice(i, i + chunkSize), { onConflict: 'colaborador_id' });
            if (error) throw error;
        }

        for (let i = 0; i < logsLote.length; i += chunkSize) {
            await client.from('rh_escalas_historico').insert(logsLote.slice(i, i + chunkSize));
        }

        window.fecharModalGerarEscalaLoteRH();
        await window.carregarEscalaRH();

        if (typeof Swal !== 'undefined') {
            Swal.fire('Sucesso!', `Escala automática configurada para ${alvos.length} colaborador(es).`, 'success');
        }
    } catch (err) {
        console.error('[RH Escala] Erro ao configurar lote:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar: ' + err.message, 'error');
    }
};

// ==================== HISTÓRICO INDIVIDUAL E AUDITORIA ====================
window.abrirModalHistoricoColabRH = async function(colabId) {
    const client = getSupabaseClientRHEscala();
    const colab = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    document.getElementById('rhHistColabSubtitulo').textContent = colab ? `${colab.nome} • ${colab.funcao || '-'}` : `ID ${colabId}`;
    const tbody = document.getElementById('rhHistColabTbody');
    tbody.innerHTML = '<tr><td colspan="6" class="p-6 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i>Buscando histórico...</td></tr>';

    const modal = document.getElementById('modalHistoricoColabEscalaRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    if (!client) return;
    const { data, error } = await client
        .from('rh_escalas_historico')
        .select('*')
        .eq('colaborador_id', String(colabId))
        .order('alterado_em', { ascending: false })
        .limit(100);

    if (error || !data || data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="p-6 text-center text-slate-400">Nenhuma alteração registrada para este colaborador.</td></tr>';
        return;
    }

    tbody.innerHTML = data.map(h => {
        const dtAlt = new Date(h.alterado_em).toLocaleString('pt-BR');
        const [y, m, d] = String(h.data_escala || '').split('-');
        const dtEsc = y ? `${d}/${m}/${y}` : '-';
        return `<tr class="hover:bg-slate-800/40">
            <td class="px-3 py-2 text-slate-300 whitespace-nowrap">${dtAlt}</td>
            <td class="px-3 py-2 text-white font-semibold">${h.alterado_por || '-'}</td>
            <td class="px-3 py-2 text-emerald-300 font-semibold">${dtEsc}</td>
            <td class="px-3 py-2"><span class="px-2 py-0.5 rounded bg-slate-800 text-blue-300 text-[10px] font-bold">${h.acao}</span></td>
            <td class="px-3 py-2 text-slate-200">${h.status_anterior || '-'} <i class="fas fa-arrow-right text-[10px] mx-1 text-slate-500"></i> <strong>${h.status_novo || 'Removido'}</strong></td>
            <td class="px-3 py-2 text-slate-400">${h.observacao || '-'}</td>
        </tr>`;
    }).join('');
};

window.fecharModalHistoricoColabRH = function() {
    const modal = document.getElementById('modalHistoricoColabEscalaRH');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.carregarAuditoriaGeralRH = async function() {
    const client = getSupabaseClientRHEscala();
    const tbody = document.getElementById('rhAuditoriaTbody');
    if (!client || !tbody) return;

    tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando auditoria...</td></tr>';

    const filialId = getFilialAtualRHEscala();
    let q = client.from('rh_escalas_historico').select('*').order('alterado_em', { ascending: false }).limit(200);
    if (filialId !== null) q = q.eq('filial_id', filialId);

    const { data, error } = await q;
    if (error) {
        tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-red-400">Erro: ${error.message}</td></tr>`;
        return;
    }

    window.__rhEscalaState.auditoriaLogs = data || [];
    window.renderizarTabelaAuditoriaRH();
};

window.renderizarTabelaAuditoriaRH = function() {
    const tbody = document.getElementById('rhAuditoriaTbody');
    if (!tbody) return;

    const termo = (document.getElementById('rhAuditoriaBusca')?.value || '').trim().toLowerCase();
    const logs = (window.__rhEscalaState.auditoriaLogs || []).filter(h => {
        if (!termo) return true;
        return String(h.colaborador_nome || '').toLowerCase().includes(termo) ||
               String(h.alterado_por || '').toLowerCase().includes(termo) ||
               String(h.funcao || '').toLowerCase().includes(termo);
    });

    if (logs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-400">Nenhum registro de auditoria encontrado.</td></tr>';
        return;
    }

    tbody.innerHTML = logs.map(h => {
        const dtAlt = new Date(h.alterado_em).toLocaleString('pt-BR');
        const [y, m, d] = String(h.data_escala || '').split('-');
        const dtEsc = y ? `${d}/${m}/${y}` : '-';
        return `<tr class="hover:bg-slate-800/40">
            <td class="px-4 py-2.5 text-slate-300 whitespace-nowrap">${dtAlt}</td>
            <td class="px-4 py-2.5 text-white font-semibold">${h.alterado_por || '-'}</td>
            <td class="px-4 py-2.5"><div class="text-white font-semibold">${h.colaborador_nome || '-'}</div><div class="text-[10px] text-slate-400">${h.funcao || '-'}</div></td>
            <td class="px-4 py-2.5 text-emerald-300 font-semibold">${dtEsc}</td>
            <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded bg-slate-800 text-blue-300 text-[10px] font-bold">${h.acao}</span></td>
            <td class="px-4 py-2.5 text-slate-200">${h.status_anterior || '-'} <i class="fas fa-arrow-right text-[10px] mx-1 text-slate-500"></i> <strong>${h.status_novo || 'Removido'}</strong></td>
            <td class="px-4 py-2.5 text-slate-400">${h.observacao || '-'}</td>
        </tr>`;
    }).join('');
};

// ==================== EXPORTAÇÃO EXCEL (COM HHT E EXTRAS) ====================
window.exportarEscalaRHExcel = function() {
    if (typeof XLSX === 'undefined') {
        alert('Biblioteca XLSX não carregada.');
        return;
    }

    const { ano, mes, diasNoMes, configMap, extrasBHMap } = window.__rhEscalaState;
    const filtrados = getColaboradoresFiltradosRHEscala();

    const linhas = filtrados.map(c => {
        let totalTrab = 0, totalFolg = 0, totalHoras = 0, totalExtras = 0;
        const cfgColab = configMap[String(c.id)];
        const obj = {
            'Função': c.funcao || 'Sem Função',
            'Colaborador': c.nome || '',
            'Matrícula': c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '',
            'Setor': getNomeSetorRHEscala(c.setor_id),
            'Escala': cfgColab ? `${cfgColab.modelo_escala} (${cfgColab.jornada_horas})` : '-',
            'Horário': cfgColab ? cfgColab.horario : '-'
        };
        for (let d = 1; d <= diasNoMes; d++) {
            const dataStr = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const reg = calcularEscalaDiaAutomaticaRH(c.id, dataStr);
            const st = reg ? reg.status : '-';
            obj[String(d).padStart(2, '0')] = st;
            if (reg) {
                if (['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(st)) {
                    totalTrab++;
                    totalHoras += parseHorasJornadaRH(reg.jornada_horas) || (['D', 'N'].includes(st) ? 12 : 8);
                } else if (['F', 'DSR', 'FER'].includes(st)) {
                    totalFolg++;
                }
            }
            if (extrasBHMap[`${String(c.id)}_${dataStr}`]) totalExtras++;
        }
        obj['Dias Trab.'] = totalTrab;
        obj['Folgas/Fer'] = totalFolg;
        obj['Extras (BH)'] = totalExtras;
        obj['HHT (Horas)'] = `${totalHoras}h`;
        return obj;
    });

    const ws = XLSX.utils.json_to_sheet(linhas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Escala_${String(mes).padStart(2, '0')}_${ano}`);
    XLSX.writeFile(wb, `Escala_Corporativa_RH_${String(mes).padStart(2, '0')}_${ano}.xlsx`);
};