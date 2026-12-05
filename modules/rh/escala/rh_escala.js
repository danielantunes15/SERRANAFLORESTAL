// ==================== modules/rh/escala/rh_escala.js ====================

window.__rhEscalaState = {
    colaboradores: [],
    setoresMap: {},
    escalasMap: {},      // Exceções/overrides manuais do mês: `${colaborador_id}_${YYYY-MM-DD}` -> registro
    configMap: {},       // Regra contínua (virada automática): `${colaborador_id}` -> config
    letrasMap: {},       // Letras base da filial: `A` -> { letra, modelo_escala, jornada_horas, horario, data_inicio, ... }
    extrasBHMap: {},     // Registros do rh_banco_horas no mês: `${colaborador_id}_${YYYY-MM-DD}` -> registro BH
    absenteismoMap: {},  // Registros do rh_absenteismo (ATESTADO/FALTA): `${colaborador_id}_${YYYY-MM-DD}` -> registro Abs
    feriasMap: {},       // Registros do rh_ferias (Aprovada/Em Gozo/Concluída): `${colaborador_id}_${YYYY-MM-DD}` -> registro Férias
    feriadosList: [],
    feriadosMapMes: {},  // `YYYY-MM-DD` -> { nome, tipo }
    auditoriaLogs: [],
    diaDestacado: '',    // Data específica destacada na grade (YYYY-MM-DD)
    ano: new Date().getFullYear(),
    mes: new Date().getMonth() + 1,
    diasNoMes: 30,
    paginaAtual: 1,
    itensPorPagina: 50
};

const RH_ESCALA_STATUS_CONFIG = {
    'EX':  { label: 'EX',  bg: 'bg-fuchsia-600/35 hover:bg-fuchsia-600/55', border: 'border-fuchsia-500/50', text: 'text-fuchsia-200', desc: 'Extra / Feriado Trabalhado', xlsBg: '#f5d0fe', xlsColor: '#701a75' },
    'D':   { label: 'D',   bg: 'bg-blue-600/30 hover:bg-blue-600/50',       border: 'border-blue-500/40',    text: 'text-blue-200',    desc: 'Turno Dia',                 xlsBg: '#dbeafe', xlsColor: '#1e3a8a' },
    'N':   { label: 'N',   bg: 'bg-purple-600/30 hover:bg-purple-600/50',   border: 'border-purple-500/40',  text: 'text-purple-200',  desc: 'Turno Noite',               xlsBg: '#f3e8ff', xlsColor: '#581c87' },
    'T':   { label: 'T',   bg: 'bg-emerald-600/30 hover:bg-emerald-600/50', border: 'border-emerald-500/40', text: 'text-emerald-200', desc: 'Trabalho Adm',              xlsBg: '#d1fae5', xlsColor: '#065f46' },
    'M':   { label: 'M',   bg: 'bg-sky-600/30 hover:bg-sky-600/50',         border: 'border-sky-500/40',     text: 'text-sky-200',     desc: 'Turno Manhã 8h',            xlsBg: '#e0f2fe', xlsColor: '#075985' },
    'TA':  { label: 'TA',  bg: 'bg-indigo-600/30 hover:bg-indigo-600/50',   border: 'border-indigo-500/40',  text: 'text-indigo-200',  desc: 'Turno Tarde 8h',            xlsBg: '#e0e7ff', xlsColor: '#3730a3' },
    'F':   { label: 'F',   bg: 'bg-slate-700/60 hover:bg-slate-600/70',     border: 'border-slate-500/40',   text: 'text-slate-200',   desc: 'Folga',                     xlsBg: '#e2e8f0', xlsColor: '#334155' },
    'DSR': { label: 'DSR', bg: 'bg-cyan-600/30 hover:bg-cyan-600/50',       border: 'border-cyan-500/40',    text: 'text-cyan-200',    desc: 'Descanso Semanal',          xlsBg: '#cffafe', xlsColor: '#155e75' },
    'FER': { label: 'FER', bg: 'bg-rose-600/30 hover:bg-rose-600/50',       border: 'border-rose-500/40',    text: 'text-rose-200',    desc: 'Feriado',                   xlsBg: '#ffe4e6', xlsColor: '#9f1239' },
    'FE':  { label: 'FE',  bg: 'bg-amber-600/30 hover:bg-amber-600/50',     border: 'border-amber-500/40',   text: 'text-amber-200',   desc: 'Férias',                    xlsBg: '#fef3c7', xlsColor: '#92400e' },
    'AT':  { label: 'AT',  bg: 'bg-orange-600/30 hover:bg-orange-600/50',   border: 'border-orange-500/40',  text: 'text-orange-200',  desc: 'Atestado Médico',           xlsBg: '#ffedd5', xlsColor: '#9a3412' },
    'FA':  { label: 'FA',  bg: 'bg-red-600/30 hover:bg-red-600/50',         border: 'border-red-500/40',     text: 'text-red-200',     desc: 'Falta',                     xlsBg: '#fee2e2', xlsColor: '#991b1b' },
    'TR':  { label: 'TR',  bg: 'bg-teal-600/30 hover:bg-teal-600/50',       border: 'border-teal-500/40',    text: 'text-teal-200',    desc: 'Treinamento',               xlsBg: '#ccfbf1', xlsColor: '#115e59' }
};

const HORARIO_ADM_PADRAO = '07:00-17:00 (Sex 07:00-16:00)';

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
        const n = window.currentUser.nome_completo || window.currentUser.nome || window.currentUser.username || window.currentUser.email;
        if (n && String(n).trim() !== '') return String(n).trim();
    }
    try {
        const sessaoStr = localStorage.getItem('ccol_user_session');
        if (sessaoStr) {
            const u = JSON.parse(sessaoStr);
            const n = u.nome_completo || u.nome || u.username || u.email;
            if (n && String(n).trim() !== '') return String(n).trim();
        }
    } catch (e) {}
    const elNome = document.getElementById('loggedUserName');
    if (elNome && elNome.innerText && elNome.innerText.trim() !== '' && elNome.innerText.trim() !== 'USUARIO') {
        return elNome.innerText.trim();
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

function formatarDataBRRHEscala(iso) {
    if (!iso) return '-';
    const [y, m, d] = String(iso).split('-');
    return y ? `${d}/${m}/${y}` : iso;
}

function parseHorasJornadaRH(jornadaStr) {
    if (!jornadaStr) return 0;
    const m = String(jornadaStr).match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
}

function adicionarDiasISORH(dataStr, dias) {
    const dt = new Date(dataStr + 'T00:00:00');
    dt.setDate(dt.getDate() + dias);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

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
        opcoes.push({ value: HORARIO_ADM_PADRAO, label: '07:00 às 17:00 | Sex 07:00 às 16:00 (Adm Padrão)' });
        opcoes.push({ value: '07:00-17:00', label: '07:00 às 17:00 (Adm Seg-Qui)' });
        opcoes.push({ value: '07:00-16:00', label: '07:00 às 16:00 (Adm Sexta / 8h)' });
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
        selHorario.value = HORARIO_ADM_PADRAO;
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
    window.atualizarSimuladorEncaixeLetraRH();
};

window.aoMudarModeloLetraBaseRH = function() {
    const modelo = document.getElementById('rhLetraModelo')?.value || '4x2';
    const selJornada = document.getElementById('rhLetraJornada');
    if (!selJornada) return;
    selJornada.value = ['4x2', '4x4', '12x36'].includes(modelo) ? '12h' : '8h';
    window.popularHorariosSelectRH('rhLetraJornada', 'rhLetraHorario');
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

// ==================== SIMULADOR DE ENCAIXE NA LETRA ====================
function analisarPosicaoCicloRH(modelo, dataAncoraStr, dataAlvoStr) {
    const dtAlvo = new Date(dataAlvoStr + 'T00:00:00');
    const dtAncora = new Date(dataAncoraStr + 'T00:00:00');
    const dow = dtAlvo.getDay();
    const diffDias = Math.floor((dtAlvo - dtAncora) / (1000 * 60 * 60 * 24));

    if (modelo === '5x2') {
        const isFds = (dow === 0 || dow === 6);
        const diasAteSeg = dow === 6 ? 2 : (dow === 0 ? 1 : 0);
        return {
            trabalhando: !isFds,
            resumoDia: isFds ? 'Final de Semana (Folga ADM)' : (dow === 5 ? 'Sexta ADM (07h-16h)' : 'Dia Útil ADM (07h-17h)'),
            proximoInicioCiclo: adicionarDiasISORH(dataAlvoStr, diasAteSeg),
            ajuste: isFds
                ? `Inicia na segunda-feira (${formatarDataBRRHEscala(adicionarDiasISORH(dataAlvoStr, diasAteSeg))}) das 07:00 às 17:00.`
                : `Encaixe imediato! Já inicia trabalhando em ${formatarDataBRRHEscala(dataAlvoStr)} e folga no sábado/domingo.`
        };
    }

    if (modelo === '6x1') {
        const isDom = (dow === 0);
        const diasAteSeg = isDom ? 1 : 0;
        return {
            trabalhando: !isDom,
            resumoDia: isDom ? 'Domingo (DSR)' : 'Dia Útil / Sábado (Trabalho)',
            proximoInicioCiclo: adicionarDiasISORH(dataAlvoStr, diasAteSeg),
            ajuste: isDom
                ? `Domingo é DSR. Inicia trabalhando na segunda-feira (${formatarDataBRRHEscala(adicionarDiasISORH(dataAlvoStr, 1))}).`
                : `Encaixe imediato! Inicia trabalhando em ${formatarDataBRRHEscala(dataAlvoStr)} e folga no domingo.`
        };
    }

    let diasTrab = 4, diasFolga = 2;
    if (modelo === '4x4') { diasTrab = 4; diasFolga = 4; }
    else if (modelo === '12x36') { diasTrab = 1; diasFolga = 1; }
    else if (modelo === '6x2') { diasTrab = 6; diasFolga = 2; }

    const cicloTotal = diasTrab + diasFolga;
    const pos = ((diffDias % cicloTotal) + cicloTotal) % cicloTotal;
    const trabalhando = pos < diasTrab;

    if (trabalhando) {
        const diasRestantesTrab = diasTrab - pos;
        const dataProxFolga = adicionarDiasISORH(dataAlvoStr, diasRestantesTrab);
        const dataProxCiclo = adicionarDiasISORH(dataAlvoStr, cicloTotal - pos);
        if (pos === 0) {
            return {
                trabalhando: true,
                resumoDia: `Dia 1 de ${diasTrab} (Início Exato do Ciclo)`,
                proximoInicioCiclo: dataAlvoStr,
                ajuste: `Encaixe perfeito! A letra inicia um ciclo novo exatamente em ${formatarDataBRRHEscala(dataAlvoStr)}. Nenhum ajuste necessário.`
            };
        }
        return {
            trabalhando: true,
            resumoDia: `Dia ${pos + 1} de ${diasTrab} de Trabalho`,
            proximoInicioCiclo: dataProxCiclo,
            ajuste: `A letra está no meio do turno. Para encaixar: entra trabalhando ${diasRestantesTrab} dia(s) e folga junto com a letra em ${formatarDataBRRHEscala(dataProxFolga)} (ou aguarda o próximo ciclo completo em ${formatarDataBRRHEscala(dataProxCiclo)}).`
        };
    } else {
        const diaFolgaAtual = pos - diasTrab + 1;
        const diasRestantesFolga = cicloTotal - pos;
        const dataProxCiclo = adicionarDiasISORH(dataAlvoStr, diasRestantesFolga);
        return {
            trabalhando: false,
            resumoDia: `Dia ${diaFolgaAtual} de ${diasFolga} de Folga`,
            proximoInicioCiclo: dataProxCiclo,
            ajuste: `Nesta data a letra está de FOLGA. Ajuste recomendado: colaborador inicia efetivamente na escala em ${formatarDataBRRHEscala(dataProxCiclo)} (aguarda ${diasRestantesFolga} dia(s) em integração/folga).`
        };
    }
}

window.aoMudarLetraLoteRH = function() {
    const letra = document.getElementById('rhLoteLetra')?.value || '';
    const cfgLetra = window.__rhEscalaState.letrasMap[letra];

    if (cfgLetra) {
        document.getElementById('rhLoteModelo').value = cfgLetra.modelo_escala;
        document.getElementById('rhLoteJornada').value = cfgLetra.jornada_horas;
        window.popularHorariosSelectRH('rhLoteJornada', 'rhLoteHorario', cfgLetra.horario);
        document.getElementById('rhLoteDataInicio').value = cfgLetra.data_inicio;
        document.getElementById('rhLoteRespeitarFeriados').checked = Boolean(cfgLetra.respeitar_feriados);
    }
    window.atualizarSimuladorEncaixeLetraRH();
};

window.atualizarSimuladorEncaixeLetraRH = function() {
    const box = document.getElementById('rhLoteSimuladorEncaixe');
    if (!box) return;

    const letra = document.getElementById('rhLoteLetra')?.value || '';
    const dataEntrada = document.getElementById('rhLoteDataEntrada')?.value || '';
    const modelo = document.getElementById('rhLoteModelo')?.value || '4x2';
    const dataAncora = document.getElementById('rhLoteDataInicio')?.value || '';

    if (!letra || !dataEntrada || !dataAncora) {
        box.classList.add('hidden');
        return;
    }

    const analise = analisarPosicaoCicloRH(modelo, dataAncora, dataEntrada);
    box.classList.remove('hidden');

    if (analise.trabalhando) {
        box.className = 'md:col-span-2 rounded-lg p-3 text-xs space-y-1.5 border bg-emerald-500/10 border-emerald-500/30 text-emerald-100';
    } else {
        box.className = 'md:col-span-2 rounded-lg p-3 text-xs space-y-1.5 border bg-amber-500/10 border-amber-500/30 text-amber-100';
    }

    box.innerHTML = `
        <div class="font-bold flex items-center justify-between">
            <span><i class="fas fa-compass mr-1"></i> Encaixe na Letra ${letra} em ${formatarDataBRRHEscala(dataEntrada)}:</span>
            <span class="px-2 py-0.5 rounded bg-slate-900/70 text-white">${analise.resumoDia}</span>
        </div>
        <p class="leading-relaxed"><strong>Ajuste / Orientação:</strong> ${analise.ajuste}</p>
        <p class="text-[11px] opacity-85">Próximo início de ciclo completo da Letra ${letra}: <strong>${formatarDataBRRHEscala(analise.proximoInicioCiclo)}</strong></p>
    `;
};

// ==================== MOTOR DE CÁLCULO AUTOMÁTICO CONTÍNUO ====================
function calcularEscalaDiaAutomaticaRH(colabId, dataStr) {
    const key = `${String(colabId)}_${dataStr}`;

    // 1. Integração direta com Férias (rh_ferias)
    const feriasReg = window.__rhEscalaState.feriasMap[key];
    if (feriasReg) {
        return {
            colaborador_id: String(colabId),
            data: dataStr,
            status: 'FE',
            jornada_horas: '-',
            turno: null,
            observacao: `Férias (${feriasReg.status}) • ${formatarDataBRRHEscala(feriasReg.data_inicio)} a ${formatarDataBRRHEscala(feriasReg.data_fim)}`,
            origem: 'FERIAS',
            ferias_id: feriasReg.id
        };
    }

    // 2. Integração direta com Absenteísmo (Atestados e Faltas)
    const absReg = window.__rhEscalaState.absenteismoMap[key];
    if (absReg) {
        const isAtestado = absReg.tipo_registro === 'ATESTADO';
        const descAbs = isAtestado
            ? `Atestado (${absReg.dias_afastamento || 1}d)${absReg.cid ? ' • CID: ' + absReg.cid : ''}${absReg.motivo ? ' • ' + absReg.motivo : ''}`
            : `Falta${absReg.motivo ? ' • ' + absReg.motivo : ''}`;
        return {
            colaborador_id: String(colabId),
            data: dataStr,
            status: isAtestado ? 'AT' : 'FA',
            jornada_horas: '-',
            turno: null,
            observacao: descAbs,
            origem: 'ABSENTEISMO',
            abs_id: absReg.id,
            abs_dias: absReg.dias_afastamento || 1
        };
    }

    // 3. Prioridade para lançamentos/exceções manuais no banco (rh_escalas)
    const manual = window.__rhEscalaState.escalasMap[key];
    if (manual) {
        return { ...manual, origem: 'MANUAL' };
    }

    // 4. Verifica data de admissão e data de desligamento do colaborador
    const colab = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    if (colab && colab.data_admissao && dataStr < colab.data_admissao) {
        return {
            colaborador_id: String(colabId),
            data: dataStr,
            status: 'NAO_ADMITIDO',
            jornada_horas: '-',
            turno: null,
            observacao: `Colaborador ainda não admitido (Admissão em ${formatarDataBRRHEscala(colab.data_admissao)})`,
            origem: 'PRE_ADMISSAO'
        };
    }
    if (colab && colab.data_desligamento && dataStr > colab.data_desligamento) {
        return {
            colaborador_id: String(colabId),
            data: dataStr,
            status: 'DESLIGADO',
            jornada_horas: '-',
            turno: null,
            observacao: `Colaborador desligado em ${formatarDataBRRHEscala(colab.data_desligamento)}`,
            origem: 'POS_DESLIGAMENTO'
        };
    }

    // 5. Verifica regra contínua cadastrada
    const cfg = window.__rhEscalaState.configMap[String(colabId)];
    if (!cfg) return null;

    // 6. Respeita rigorosamente a data inicial da escala (não projeta para trás antes da data âncora)
    if (cfg.data_ancora && dataStr < cfg.data_ancora) {
        return null;
    }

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

    let turnoDia = isFolga ? null : cfg.horario;
    let jornadaDia = isFolga ? '-' : cfg.jornada_horas;

    if (!isFolga && cfg.horario === HORARIO_ADM_PADRAO) {
        if (dow === 5) {
            turnoDia = '07:00-16:00';
            jornadaDia = '8h';
        } else {
            turnoDia = '07:00-17:00';
            jornadaDia = '9h';
        }
    }

    return {
        colaborador_id: String(colabId),
        data: dataStr,
        status: status,
        jornada_horas: jornadaDia,
        modelo_escala: cfg.modelo_escala,
        turno: turnoDia,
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
        tbody.innerHTML = `<tr><td colspan="${diasNoMes + 6}" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando colaboradores, escalas, férias, atestados e faltas...</td></tr>`;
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

        // 6. Extras do Banco de Horas (rh_banco_horas)
        let qBH = client.from('rh_banco_horas').select('id, motorista_id, data_extra, caminhao_placa, turno').gte('data_extra', dataInicio).lte('data_extra', dataFim);
        if (filialId !== null) qBH = qBH.eq('filial_id', filialId);
        const { data: bhData } = await qBH;

        const extrasBHMap = {};
        (bhData || []).forEach(b => {
            extrasBHMap[`${String(b.motorista_id)}_${b.data_extra}`] = b;
        });
        window.__rhEscalaState.extrasBHMap = extrasBHMap;

        // 7. Integração com Absenteísmo (Atestados e Faltas)
        const dataBuscaAbsInicio = adicionarDiasISORH(dataInicio, -60);
        let qAbs = client
            .from('rh_absenteismo')
            .select('id, colaborador_id, tipo_registro, data_inicio, dias_afastamento, cid, motivo, filial_id')
            .in('tipo_registro', ['ATESTADO', 'FALTA'])
            .gte('data_inicio', dataBuscaAbsInicio)
            .lte('data_inicio', dataFim);
        if (filialId !== null) qAbs = qAbs.eq('filial_id', filialId);

        const { data: absData } = await qAbs;
        const absMap = {};
        (absData || []).forEach(reg => {
            if (!reg.data_inicio || !reg.colaborador_id) return;
            const qtdDias = reg.tipo_registro === 'ATESTADO' ? Math.max(1, parseInt(reg.dias_afastamento || 1, 10)) : 1;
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
            tbody.innerHTML = `<tr><td colspan="${diasNoMes + 6}" class="p-6 text-center text-red-400">Erro ao carregar dados: ${err.message}</td></tr>`;
        }
    }
};

// ==================== INTEGRAÇÃO ESCALA -> ABSENTEÍSMO ====================
async function sincronizarAbsenteismoPelaEscalaRH(colab, dataStr, status, obs) {
    const client = getSupabaseClientRHEscala();
    if (!client || !colab) return;

    const key = `${String(colab.id)}_${dataStr}`;
    const existente = window.__rhEscalaState.absenteismoMap[key];
    const tipoNovo = status === 'AT' ? 'ATESTADO' : 'FALTA';
    const motivoPadrao = obs || (tipoNovo === 'ATESTADO' ? 'Atestado lançado pela Escala RH' : 'Falta lançada pela Escala RH');

    if (existente && existente.id) {
        if (existente.tipo_registro === tipoNovo && existente.data_inicio === dataStr) {
            await client.from('rh_absenteismo').update({ motivo: motivoPadrao }).eq('id', existente.id);
            window.__rhEscalaState.absenteismoMap[key] = { ...existente, motivo: motivoPadrao };
            return;
        }
        if ((existente.dias_afastamento || 1) <= 1 && existente.data_inicio === dataStr) {
            const upd = {
                tipo_registro: tipoNovo,
                dias_afastamento: tipoNovo === 'ATESTADO' ? 1 : null,
                data_retorno: tipoNovo === 'ATESTADO' ? adicionarDiasISORH(dataStr, 1) : null,
                motivo: motivoPadrao,
                status_rh: tipoNovo === 'FALTA' ? 'Pendente' : null
            };
            await client.from('rh_absenteismo').update(upd).eq('id', existente.id);
            window.__rhEscalaState.absenteismoMap[key] = { ...existente, ...upd };
            return;
        }
    }

    const payload = {
        colaborador_id: colab.id,
        tipo_registro: tipoNovo,
        data_inicio: dataStr,
        dias_afastamento: tipoNovo === 'ATESTADO' ? 1 : null,
        data_retorno: tipoNovo === 'ATESTADO' ? adicionarDiasISORH(dataStr, 1) : null,
        quantidade_horas: 0,
        motivo: motivoPadrao,
        status_rh: tipoNovo === 'FALTA' ? 'Pendente' : null,
        observacoes: 'Sincronizado automaticamente via Escala RH',
        filial_id: colab.filial_id || getFilialAtualRHEscala()
    };

    const { data, error } = await client.from('rh_absenteismo').insert([payload]).select().single();
    if (!error && data) {
        window.__rhEscalaState.absenteismoMap[key] = data;
    }
}

async function removerAbsenteismoPelaEscalaRH(colabId, dataStr) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const key = `${String(colabId)}_${dataStr}`;
    const existente = window.__rhEscalaState.absenteismoMap[key];
    if (!existente || !existente.id) return;

    if ((existente.dias_afastamento || 1) <= 1 && existente.data_inicio === dataStr) {
        await client.from('rh_absenteismo').delete().eq('id', existente.id);
        delete window.__rhEscalaState.absenteismoMap[key];
    } else {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'info',
                title: 'Atestado Multi-dias',
                text: 'Este dia faz parte de um atestado de vários dias lançado no módulo Absenteísmo. Para alterá-lo ou excluí-lo, edite no menu RH > Absenteísmo.',
                background: '#1e293b',
                color: '#fff'
            });
        }
    }
}

// ==================== CRUD DE LETRAS / TURMAS BASE ====================
window.carregarLetrasRH = async function(silencioso = false) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const filialId = getFilialAtualRHEscala();
    let q = client.from('rh_escalas_letras').select('*').order('letra', { ascending: true });
    if (filialId !== null) q = q.eq('filial_id', filialId);

    const { data, error } = await q;
    if (error) { console.warn('[RH Letras] Aviso:', error.message); return; }

    const map = {};
    (data || []).forEach(l => { map[l.letra] = l; });
    window.__rhEscalaState.letrasMap = map;

    if (!silencioso) renderizarTabelaLetrasRH();
};

function renderizarTabelaLetrasRH() {
    const tbody = document.getElementById('rhLetrasTbody');
    if (!tbody) return;

    const letras = Object.values(window.__rhEscalaState.letrasMap || {});
    if (letras.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-400">Nenhuma letra configurada ainda. Cadastre as letras A, B, C, D, E, F e ADM acima.</td></tr>';
        return;
    }

    const hojeStr = getDataHojeISORHEscala();
    tbody.innerHTML = letras.map(l => {
        const analiseHoje = analisarPosicaoCicloRH(l.modelo_escala, l.data_inicio, hojeStr);
        const badgeHoje = analiseHoje.trabalhando
            ? `<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">${analiseHoje.resumoDia}</span>`
            : `<span class="px-2 py-0.5 rounded bg-slate-700/70 text-slate-200 border border-slate-600 font-bold">${analiseHoje.resumoDia}</span>`;

        return `<tr class="hover:bg-slate-800/40">
            <td class="px-4 py-2.5"><span class="px-2.5 py-1 rounded bg-blue-600/25 border border-blue-500/40 text-blue-200 font-extrabold text-xs">${l.letra}</span></td>
            <td class="px-4 py-2.5 text-slate-200 font-semibold">${l.descricao || '-'}</td>
            <td class="px-4 py-2.5 text-white font-bold">${l.modelo_escala} (${l.jornada_horas})</td>
            <td class="px-4 py-2.5 text-emerald-300 font-semibold">${l.horario}</td>
            <td class="px-4 py-2.5 text-white font-bold">${formatarDataBRRHEscala(l.data_inicio)}</td>
            <td class="px-4 py-2.5 text-[11px]">${badgeHoje}</td>
            <td class="px-4 py-2.5 text-right space-x-1">
                <button onclick="editarLetraBaseRH('${l.letra}')" class="px-2.5 py-1 bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 rounded text-xs font-semibold" title="Editar">
                    <i class="fas fa-edit"></i>
                </button>
                <button onclick="excluirLetraBaseRH(${l.id})" class="px-2.5 py-1 bg-red-600/20 hover:bg-red-600/40 text-red-300 rounded text-xs font-semibold" title="Excluir">
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        </tr>`;
    }).join('');
}

window.editarLetraBaseRH = function(letraCod) {
    const l = window.__rhEscalaState.letrasMap[letraCod];
    if (!l) return;
    document.getElementById('rhLetraCodigo').value = l.letra;
    document.getElementById('rhLetraModelo').value = l.modelo_escala;
    document.getElementById('rhLetraJornada').value = l.jornada_horas;
    window.popularHorariosSelectRH('rhLetraJornada', 'rhLetraHorario', l.horario);
    document.getElementById('rhLetraDataInicio').value = l.data_inicio;
    document.getElementById('rhLetraDescricao').value = l.descricao || '';
    document.getElementById('rhLetraRespeitarFeriados').checked = Boolean(l.respeitar_feriados);
};

window.salvarLetraBaseRH = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const letra = document.getElementById('rhLetraCodigo').value;
    const modelo = document.getElementById('rhLetraModelo').value;
    const jornada = document.getElementById('rhLetraJornada').value;
    const horario = document.getElementById('rhLetraHorario').value;
    const dataInicio = document.getElementById('rhLetraDataInicio').value;
    const descricao = (document.getElementById('rhLetraDescricao').value || '').trim();
    const respeitarFeriados = document.getElementById('rhLetraRespeitarFeriados').checked;

    if (!letra || !dataInicio) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Informe a Letra e a Data Inicial base.', 'warning');
        return;
    }

    const filialId = getFilialAtualRHEscala();
    const existente = window.__rhEscalaState.letrasMap[letra];
    const payload = {
        filial_id: filialId,
        letra: letra,
        descricao: descricao || `Turma ${letra} (${modelo} - ${horario})`,
        modelo_escala: modelo,
        jornada_horas: jornada,
        horario: horario,
        data_inicio: dataInicio,
        respeitar_feriados: respeitarFeriados,
        updated_by: getUsuarioLogadoNomeRHEscala(),
        updated_at: new Date().toISOString()
    };

    try {
        if (existente && existente.id) {
            const { error } = await client.from('rh_escalas_letras').update(payload).eq('id', existente.id);
            if (error) throw error;
        } else {
            const { error } = await client.from('rh_escalas_letras').insert([payload]);
            if (error) throw error;
        }
        await window.carregarLetrasRH();
        if (typeof Swal !== 'undefined') Swal.fire('Salvo!', `Letra ${letra} configurada com sucesso.`, 'success');
    } catch (err) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar letra: ' + err.message, 'error');
    }
};

window.excluirLetraBaseRH = async function(id) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;
    const confirmar = typeof Swal !== 'undefined'
        ? (await Swal.fire({ title: 'Excluir letra base?', icon: 'warning', showCancelButton: true, confirmButtonText: 'Sim, excluir', cancelButtonText: 'Cancelar' })).isConfirmed
        : confirm('Excluir esta letra base?');
    if (!confirmar) return;

    const { error } = await client.from('rh_escalas_letras').delete().eq('id', id);
    if (error) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', error.message, 'error');
        return;
    }
    await window.carregarLetrasRH();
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
        turno: turno || '07:00-17:00',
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
        const dtFmt = formatarDataBRRHEscala(f.data);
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
                const hrs = parseHorasJornadaRH(reg.jornada_horas) || (['D', 'N'].includes(reg.status) ? 12 : 8);
                totalHHTMes += hrs;
                if (dataStr <= hojeStr) {
                    totalHHTAteHoje += hrs;
                }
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

    const elHHT = document.getElementById('rhEscalaKpiHHTMes');
    if (elHHT) {
        elHHT.innerHTML = `${totalHHTAteHoje.toLocaleString('pt-BR')}h <span class="block text-[10px] font-semibold text-slate-400">Previsto mês: ${totalHHTMes.toLocaleString('pt-BR')}h</span>`;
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

    let thHtml = '<tr>';
    thHtml += '<th class="sticky left-0 z-20 bg-slate-950 border-b border-r border-slate-800 px-3 py-2.5 text-left min-w-[260px] text-white font-bold">Colaborador</th>';
    thHtml += '<th class="bg-slate-950 border-b border-r border-slate-800 px-2 py-2.5 text-left min-w-[155px] text-slate-300 font-semibold">Letra / Escala</th>';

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
    thHtml += '<th class="bg-slate-950 border-b border-r border-slate-800 px-2 py-2 text-center text-emerald-400 font-bold" title="Dias Trabalhados no Mês">Trab</th>';
    thHtml += '<th class="bg-slate-950 border-b border-r border-slate-800 px-2 py-2 text-center text-cyan-400 font-bold" title="Folgas / DSR / Feriados">Folg</th>';
    thHtml += '<th class="bg-slate-950 border-b border-r border-slate-800 px-2 py-2 text-center text-amber-300 font-bold" title="Horas Trabalhadas Acumuladas Até Hoje">HHT Hoje</th>';
    thHtml += '<th class="bg-slate-950 border-b border-slate-800 px-2 py-2 text-center text-white font-bold" title="Total de Horas Previstas no Mês">HHT Mês</th>';
    thHtml += '</tr>';
    thead.innerHTML = thHtml;

    if (paginaSlice.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${diasNoMes + 6}" class="p-8 text-center text-slate-400">Nenhum colaborador encontrado para os filtros aplicados.</td></tr>`;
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
                <td colspan="${diasNoMes + 6}" class="px-3 py-2 text-xs font-extrabold text-emerald-400 uppercase tracking-wider">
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

        const horarioResumo = cfgColab
            ? (cfgColab.horario === HORARIO_ADM_PADRAO ? '07h-17h (Sex 16h)' : cfgColab.horario)
            : '';

        const resumoEscala = cfgColab
            ? `<div class="text-white font-bold text-[11px] flex items-center">${badgeLetra}${cfgColab.modelo_escala} (${cfgColab.jornada_horas})</div><div class="text-[10px] text-emerald-400">${horarioResumo}</div>`
            : `<span class="text-slate-500 text-[11px]">Sem padrão</span>`;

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

            const cfg = RH_ESCALA_STATUS_CONFIG[st];

            if (reg) {
                if (['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(st)) {
                    totalTrab++;
                    const hrs = parseHorasJornadaRH(reg.jornada_horas) || (['D', 'N'].includes(st) ? 12 : 8);
                    totalHorasMes += hrs;
                    if (dataStr <= hojeStr) {
                        totalHorasAteHoje += hrs;
                    }
                } else if (['F', 'DSR', 'FER'].includes(st)) {
                    totalFolg++;
                }
            }

            const title = reg
                ? `${cfg ? cfg.desc : st}${reg.jornada_horas && reg.jornada_horas !== '-' ? ' (' + reg.jornada_horas + ')' : ''}${reg.turno ? ' | ' + reg.turno : ''}${extraBH ? ' | ★ EXTRA NO BANCO DE HORAS' : ''}${reg.origem === 'FERIAS' ? ' | ★ INTEGRADO COM FÉRIAS' : ''}${reg.origem === 'ABSENTEISMO' ? ' | ★ INTEGRADO COM ABSENTEÍSMO' : ''}${reg.observacao ? ' | ' + reg.observacao : ''}`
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

        tbHtml += `<td class="border-r border-slate-800 px-2 py-1.5 text-center font-bold text-emerald-300 bg-slate-950/40">${totalTrab}</td>`;
        tbHtml += `<td class="border-r border-slate-800 px-2 py-1.5 text-center font-bold text-cyan-300 bg-slate-950/40">${totalFolg}</td>`;
        tbHtml += `<td class="border-r border-slate-800 px-2 py-1.5 text-center font-extrabold text-amber-300 bg-slate-950/40">${totalHorasAteHoje}h</td>`;
        tbHtml += `<td class="px-2 py-1.5 text-center font-extrabold text-white bg-slate-950/40">${totalHorasMes}h</td>`;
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
                const hrs = parseHorasJornadaRH(reg.jornada_horas) || (['D', 'N'].includes(reg.status) ? 12 : 8);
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
                ${g.hhtAteHoje.toLocaleString('pt-BR')}h
                <span class="block text-[10px] text-slate-400 font-normal">Prev: ${g.hhtMes.toLocaleString('pt-BR')}h</span>
            </td>
        </tr>`;
    }).join('');

    container.innerHTML = funcoes.map(f => {
        const g = grupos[f];
        return `
            <div class="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
                <div class="flex items-center justify-between border-b border-slate-800 pb-2">
                    <h4 class="font-bold text-white text-sm truncate" title="${f}">${f}</h4>
                    <span class="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold">${g.hhtAteHoje.toLocaleString('pt-BR')}h / ${g.hhtMes.toLocaleString('pt-BR')}h</span>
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
    if (blocoBH) blocoBH.classList.toggle('hidden', isNaoTrabalho);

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

    document.getElementById('rhEscalaModalDataLabel').textContent = `Data: ${formatarDataBRRHEscala(dataStr)}${fer ? ' • FERIADO: ' + fer.nome : ''}`;

    const elUlt = document.getElementById('rhEscalaModalUltimaEdicao');
    if (elUlt) {
        if (reg && reg.origem === 'FERIAS') {
            elUlt.textContent = '★ Registro sincronizado com o módulo RH > Controle de Férias.';
        } else if (reg && reg.origem === 'ABSENTEISMO') {
            elUlt.textContent = '★ Registro sincronizado com o módulo RH > Absenteísmo.';
        } else if (reg && reg.updated_by) {
            elUlt.textContent = `${reg.origem === 'MANUAL' ? 'Ajuste manual' : 'Escala automática'} por ${reg.updated_by}`;
        } else {
            elUlt.textContent = 'Sem escala definida.';
        }
    }

    const statusInicial = reg && reg.status !== 'NAO_ADMITIDO' && reg.status !== 'DESLIGADO' ? reg.status : (fer ? 'FER' : 'D');
    const jornadaAtual = reg && reg.jornada_horas && reg.jornada_horas !== '-'
        ? (reg.jornada_horas === '9h' ? '8h' : reg.jornada_horas)
        : '8h';

    document.getElementById('rhEscalaModalStatus').value = statusInicial;
    document.getElementById('rhEscalaModalJornada').value = jornadaAtual;
    window.popularHorariosSelectRH('rhEscalaModalJornada', 'rhEscalaModalTurno', reg?.turno || '');
    document.getElementById('rhEscalaModalObs').value = reg ? (reg.observacao || '') : '';

    const avisoBH = document.getElementById('rhAvisoExtraExistenteBH');
    const chkBH = document.getElementById('rhEscalaModalGerarExtraBH');
    const inpAtiv = document.getElementById('rhEscalaModalAtividadeBH');
    const blocoBH = document.getElementById('rhBlocoExtraBHModal');

    const isNaoTrabalho = ['F', 'DSR', 'FER', 'FE', 'AT', 'FA', 'LIMPAR'].includes(statusInicial);
    if (blocoBH) blocoBH.classList.toggle('hidden', isNaoTrabalho && !extraBH);
    if (avisoBH) avisoBH.classList.toggle('hidden', !extraBH);
    if (chkBH) chkBH.checked = Boolean(extraBH);
    if (inpAtiv) inpAtiv.value = extraBH ? (extraBH.caminhao_placa || '') : (fer ? `Feriado Trabalhado (${fer.nome})` : '');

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
        const tinhaAbs = Boolean(window.__rhEscalaState.absenteismoMap[key]);
        const colab = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
        const usuario = getUsuarioLogadoNomeRHEscala();
        const agora = new Date().toISOString();

        if (status === 'LIMPAR') {
            const { error } = await client.from('rh_escalas').delete().eq('colaborador_id', String(colabId)).eq('data', dataStr);
            if (error) throw error;
            delete window.__rhEscalaState.escalasMap[key];

            if (tinhaExtraBH) await removerExtraBancoHorasRH(colabId, dataStr);
            if (tinhaAbs) await removerAbsenteismoPelaEscalaRH(colabId, dataStr);

            await client.from('rh_escalas_historico').insert([{
                filial_id: colab?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                colaborador_nome: colab?.nome || '',
                funcao: colab?.funcao || '',
                data_escala: dataStr,
                acao: 'EXCLUSAO_EXCECAO',
                status_anterior: regAnterior?.status || null,
                status_novo: 'AUTOMATICO',
                turno_anterior: regAnterior?.turno || null,
                turno_novo: null,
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

            if (gerarExtraBH && !isFolga) {
                const fer = window.__rhEscalaState.feriadosMapMes[dataStr];
                const descAtiv = atividadeBH || (fer ? `Feriado Trabalhado (${fer.nome})` : 'Extra / Feriado (Escala RH)');
                await sincronizarExtraBancoHorasRH(colab, dataStr, payload.turno, descAtiv);
            } else if (!gerarExtraBH && tinhaExtraBH) {
                await removerExtraBancoHorasRH(colabId, dataStr);
            }

            if (status === 'AT' || status === 'FA') {
                await sincronizarAbsenteismoPelaEscalaRH(colab, dataStr, status, obs);
            } else if (tinhaAbs) {
                await removerAbsenteismoPelaEscalaRH(colabId, dataStr);
            }

            const mudouHorario = (regAnterior?.turno || '') !== (payload.turno || '');
            let acaoHist = 'AJUSTE_MANUAL';
            if (gerarExtraBH) acaoHist = 'EXTRA_BANCO_HORAS';
            else if (status === 'AT' || status === 'FA') acaoHist = 'ABSENTEISMO_SYNC';
            else if (mudouHorario && regAnterior?.status === status) acaoHist = 'ALTERACAO_HORARIO';

            await client.from('rh_escalas_historico').insert([{
                filial_id: payload.filial_id,
                colaborador_id: String(colabId),
                colaborador_nome: colab?.nome || '',
                funcao: colab?.funcao || '',
                data_escala: dataStr,
                acao: acaoHist,
                status_anterior: regAnterior?.status || null,
                status_novo: status,
                jornada_anterior: regAnterior?.jornada_horas || null,
                jornada_nova: payload.jornada_horas,
                turno_anterior: regAnterior?.turno || null,
                turno_novo: payload.turno,
                observacao: obs || (acaoHist === 'ALTERACAO_HORARIO' ? `Horário alterado de ${regAnterior?.turno || '-'} para ${payload.turno || '-'}` : (gerarExtraBH ? 'Lançado/Editado no Banco de Horas' : ((status === 'AT' || status === 'FA') ? 'Sincronizado com Absenteísmo' : null))),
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

    if (!regA || regA.status === 'NAO_ADMITIDO' || regA.status === 'DESLIGADO') {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'O colaborador não possui escala ativa neste dia para trocar.', 'warning');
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
            if (!regB || regB.status === 'NAO_ADMITIDO' || regB.status === 'DESLIGADO') {
                if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'O colaborador não possui escala ativa na segunda data selecionada.', 'warning');
                return;
            }

            const fmtA = formatarDataBRRHEscala(dataA);
            const fmtB = formatarDataBRRHEscala(dataB);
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
                    turno_anterior: regA.turno,
                    turno_novo: regB.turno,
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
                    turno_anterior: regB.turno,
                    turno_novo: regA.turno,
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
            if (!regB || regB.status === 'NAO_ADMITIDO' || regB.status === 'DESLIGADO') {
                if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'O colega selecionado não possui escala ativa nesta data.', 'warning');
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
                    turno_anterior: regA.turno,
                    turno_novo: regB.turno,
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
                    turno_anterior: regB.turno,
                    turno_novo: regA.turno,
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

    document.getElementById('rhLoteLetra').value = '';
    document.getElementById('rhLoteDataEntrada').value = getDataHojeISORHEscala();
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

    document.getElementById('rhLoteDataEntrada').value = (colab && colab.data_admissao) ? colab.data_admissao : getDataHojeISORHEscala();

    if (cfg) {
        document.getElementById('rhLoteLetra').value = cfg.letra || '';
        document.getElementById('rhLoteModelo').value = cfg.modelo_escala || '4x2';
        document.getElementById('rhLoteJornada').value = cfg.jornada_horas || '12h';
        window.popularHorariosSelectRH('rhLoteJornada', 'rhLoteHorario', cfg.horario || '');
        document.getElementById('rhLoteDataInicio').value = cfg.data_ancora || `${ano}-${String(mes).padStart(2, '0')}-01`;
        document.getElementById('rhLoteRespeitarFeriados').checked = Boolean(cfg.respeitar_feriados);
    } else {
        document.getElementById('rhLoteLetra').value = '';
        document.getElementById('rhLoteDataInicio').value = `${ano}-${String(mes).padStart(2, '0')}-01`;
        document.getElementById('rhLoteRespeitarFeriados').checked = false;
        window.aoMudarModeloLoteRH();
    }

    document.getElementById('rhLoteObs').value = '';
    window.atualizarSimuladorEncaixeLetraRH();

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
    const letra = document.getElementById('rhLoteLetra')?.value || null;
    const modelo = document.getElementById('rhLoteModelo').value;
    const jornada = document.getElementById('rhLoteJornada').value;
    const horario = document.getElementById('rhLoteHorario').value;
    const dataAncora = document.getElementById('rhLoteDataInicio').value;
    const respeitarFeriados = document.getElementById('rhLoteRespeitarFeriados')?.checked || false;
    const obsLote = document.getElementById('rhLoteObs').value.trim();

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
    const hojeStr = getDataHojeISORHEscala();

    const configs = [];
    const logsLote = [];

    alvos.forEach(c => {
        const cfgAnt = window.__rhEscalaState.configMap[String(c.id)];
        const soMudouHorario = cfgAnt && cfgAnt.modelo_escala === modelo && (cfgAnt.letra || null) === (letra || null) && cfgAnt.horario !== horario;

        configs.push({
            filial_id: c.filial_id || getFilialAtualRHEscala(),
            colaborador_id: String(c.id),
            letra: letra || null,
            modelo_escala: modelo,
            jornada_horas: jornada,
            horario: horario,
            turno_tipo: turnoTipo,
            data_ancora: dataAncora,
            respeitar_feriados: respeitarFeriados,
            updated_by: usuario,
            updated_at: agora
        });

        let acaoLog = alvos.length === 1 ? 'CONFIG_INDIVIDUAL' : 'CONFIG_ESCALA_CONTINUA';
        if (soMudouHorario) acaoLog = 'ALTERACAO_HORARIO';

        logsLote.push({
            filial_id: c.filial_id || getFilialAtualRHEscala(),
            colaborador_id: String(c.id),
            colaborador_nome: c.nome || '',
            funcao: c.funcao || '',
            data_escala: hojeStr,
            acao: acaoLog,
            status_anterior: cfgAnt ? `${cfgAnt.letra ? '[' + cfgAnt.letra + '] ' : ''}${cfgAnt.modelo_escala} (${cfgAnt.horario})` : null,
            status_novo: `${letra ? '[' + letra + '] ' : ''}${modelo} (${horario})`,
            jornada_anterior: cfgAnt?.jornada_horas || null,
            jornada_nova: jornada,
            turno_anterior: cfgAnt?.horario || null,
            turno_novo: horario,
            modelo_escala: modelo,
            observacao: obsLote || (soMudouHorario ? `Mudança de horário: ${cfgAnt.horario} -> ${horario}` : `Escala contínua ${letra ? 'Letra ' + letra + ' - ' : ''}${modelo} (${jornada} | ${horario})`),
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
            Swal.fire('Sucesso!', `Escala automática configurada e registrada no histórico para ${alvos.length} colaborador(es).`, 'success');
        }
    } catch (err) {
        console.error('[RH Escala] Erro ao configurar lote:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar: ' + err.message, 'error');
    }
};

// ==================== HISTÓRICO INDIVIDUAL E AUDITORIA ====================
function formatarDetalheDeParaHistoricoRH(h) {
    let html = `<div>${h.status_anterior || '-'} <i class="fas fa-arrow-right text-[10px] mx-1 text-slate-500"></i> <strong class="text-white">${h.status_novo || 'Removido'}</strong></div>`;
    if (h.turno_anterior !== h.turno_novo && (h.turno_anterior || h.turno_novo)) {
        html += `<div class="text-[11px] text-amber-300 mt-0.5"><i class="far fa-clock mr-1"></i>Horário: ${h.turno_anterior || '-'} &rarr; <strong>${h.turno_novo || '-'}</strong></div>`;
    }
    return html;
}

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
        const dtEsc = formatarDataBRRHEscala(h.data_escala);
        return `<tr class="hover:bg-slate-800/40">
            <td class="px-3 py-2 text-slate-300 whitespace-nowrap">${dtAlt}</td>
            <td class="px-3 py-2 text-white font-semibold">${h.alterado_por || '-'}</td>
            <td class="px-3 py-2 text-emerald-300 font-semibold">${dtEsc}</td>
            <td class="px-3 py-2"><span class="px-2 py-0.5 rounded bg-slate-800 text-blue-300 text-[10px] font-bold">${h.acao}</span></td>
            <td class="px-3 py-2 text-slate-200">${formatarDetalheDeParaHistoricoRH(h)}</td>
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
        const dtEsc = formatarDataBRRHEscala(h.data_escala);
        return `<tr class="hover:bg-slate-800/40">
            <td class="px-4 py-2.5 text-slate-300 whitespace-nowrap">${dtAlt}</td>
            <td class="px-4 py-2.5 text-white font-semibold">${h.alterado_por || '-'}</td>
            <td class="px-4 py-2.5"><div class="text-white font-semibold">${h.colaborador_nome || '-'}</div><div class="text-[10px] text-slate-400">${h.funcao || '-'}</div></td>
            <td class="px-4 py-2.5 text-emerald-300 font-semibold">${dtEsc}</td>
            <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded bg-slate-800 text-blue-300 text-[10px] font-bold">${h.acao}</span></td>
            <td class="px-4 py-2.5 text-slate-200">${formatarDetalheDeParaHistoricoRH(h)}</td>
            <td class="px-4 py-2.5 text-slate-400">${h.observacao || '-'}</td>
        </tr>`;
    }).join('');
};

// ==================== EXPORTAÇÃO EXCEL CORPORATIVA (FORMATADA, CENTRALIZADA E POR FUNÇÃO) ====================
window.exportarEscalaRHExcel = function() {
    const { ano, mes, diasNoMes, configMap, extrasBHMap, feriadosMapMes } = window.__rhEscalaState;
    const filtrados = getColaboradoresFiltradosRHEscala();

    if (filtrados.length === 0) {
        alert('Nenhum colaborador encontrado para exportar.');
        return;
    }

    const mesStr = String(mes).padStart(2, '0');
    const hojeStr = getDataHojeISORHEscala();
    const diasSemana = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const totalColunas = 6 + diasNoMes + 8;

    const grupos = {};
    filtrados.forEach(c => {
        const f = c.funcao || 'SEM FUNÇÃO DEFINIDA';
        if (!grupos[f]) grupos[f] = [];
        grupos[f].push(c);
    });
    const funcoesOrdenadas = Object.keys(grupos).sort();

    let geralTrab = 0, geralFolg = 0, geralFerias = 0, geralAtest = 0, geralFaltas = 0, geralExtras = 0, geralHhtHoje = 0, geralHhtMes = 0;

    let html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
        <meta charset="UTF-8">
        <style>
            table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 10pt; }
            th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: center; vertical-align: middle; }
            .title { background-color: #0f172a; color: #ffffff; font-size: 14pt; font-weight: bold; text-align: center; padding: 10px; }
            .subtitle { background-color: #1e293b; color: #e2e8f0; font-size: 9pt; text-align: center; padding: 6px; }
            .funcao-header { background-color: #065f46; color: #ffffff; font-size: 11pt; font-weight: bold; text-align: left; padding: 7px 10px; }
            .col-header { background-color: #334155; color: #ffffff; font-weight: bold; font-size: 9pt; }
            .col-feriado { background-color: #9f1239; color: #ffffff; font-weight: bold; font-size: 9pt; }
            .col-fds { background-color: #475569; color: #fde68a; font-weight: bold; font-size: 9pt; }
            .text-left { text-align: left; }
            .total-row { background-color: #0f172a; color: #ffffff; font-weight: bold; font-size: 10pt; }
        </style>
    </head>
    <body>
        <table>
            <tr>
                <td colspan="${totalColunas}" class="title">SERRANALOG FLORESTAL — ESCALA CORPORATIVA DE COLABORADORES (${mesStr}/${ano})</td>
            </tr>
            <tr>
                <td colspan="${totalColunas}" class="subtitle">
                    Gerado em ${new Date().toLocaleString('pt-BR')} | Total de Colaboradores: ${filtrados.length} | Legenda: D=Dia | N=Noite | T=Adm | EX=Extra | F=Folga | DSR=Descanso | FER=Feriado | FE=Férias | AT=Atestado | FA=Falta | PRÉ=Pré-Admissão
                </td>
            </tr>
    `;

    let headerColsHtml = '<tr>';
    headerColsHtml += '<th class="col-header">Matrícula</th>';
    headerColsHtml += '<th class="col-header">Colaborador</th>';
    headerColsHtml += '<th class="col-header">Setor</th>';
    headerColsHtml += '<th class="col-header">Letra</th>';
    headerColsHtml += '<th class="col-header">Escala</th>';
    headerColsHtml += '<th class="col-header">Horário</th>';

    for (let d = 1; d <= diasNoMes; d++) {
        const dt = new Date(ano, mes - 1, d);
        const dow = dt.getDay();
        const dataStr = `${ano}-${mesStr}-${String(d).padStart(2, '0')}`;
        const fer = feriadosMapMes[dataStr];
        const cls = fer ? 'col-feriado' : ((dow === 0 || dow === 6) ? 'col-fds' : 'col-header');
        headerColsHtml += `<th class="${cls}">${String(d).padStart(2, '0')}<br>${fer ? 'FER' : diasSemana[dow]}</th>`;
    }

    headerColsHtml += '<th class="col-header">Trab</th>';
    headerColsHtml += '<th class="col-header">Folg</th>';
    headerColsHtml += '<th class="col-header">Férias</th>';
    headerColsHtml += '<th class="col-header">Atest.</th>';
    headerColsHtml += '<th class="col-header">Faltas</th>';
    headerColsHtml += '<th class="col-header">Extras</th>';
    headerColsHtml += '<th class="col-header">HHT Hoje</th>';
    headerColsHtml += '<th class="col-header">HHT Mês</th>';
    headerColsHtml += '</tr>';

    funcoesOrdenadas.forEach(funcao => {
        const listaFuncao = grupos[funcao];
        html += `<tr><td colspan="${totalColunas}" class="funcao-header">FUNÇÃO: ${funcao.toUpperCase()} (${listaFuncao.length} colaborador${listaFuncao.length > 1 ? 'es' : ''})</td></tr>`;
        html += headerColsHtml;

        listaFuncao.forEach(c => {
            const cfgColab = configMap[String(c.id)];
            const matFmt = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-';
            const nomeSetor = getNomeSetorRHEscala(c.setor_id);
            const letraTxt = cfgColab && cfgColab.letra ? cfgColab.letra : '-';
            const escalaTxt = cfgColab ? `${cfgColab.modelo_escala} (${cfgColab.jornada_horas})` : '-';
            const horarioTxt = cfgColab ? (cfgColab.horario === HORARIO_ADM_PADRAO ? '07:00-17:00 (Sex 16:00)' : cfgColab.horario) : '-';

            let totalTrab = 0, totalFolg = 0, totalFerias = 0, totalAtest = 0, totalFaltas = 0, totalExtras = 0, totalHhtHoje = 0, totalHhtMes = 0;

            html += '<tr>';
            html += `<td>${matFmt}</td>`;
            html += `<td class="text-left"><strong>${c.nome || ''}</strong></td>`;
            html += `<td>${nomeSetor}</td>`;
            html += `<td><strong>${letraTxt}</strong></td>`;
            html += `<td>${escalaTxt}</td>`;
            html += `<td>${horarioTxt}</td>`;

            for (let d = 1; d <= diasNoMes; d++) {
                const dataStr = `${ano}-${mesStr}-${String(d).padStart(2, '0')}`;
                const reg = calcularEscalaDiaAutomaticaRH(c.id, dataStr);
                const st = reg ? reg.status : '-';

                if (st === 'NAO_ADMITIDO') {
                    html += '<td style="background-color:#f1f5f9; color:#94a3b8; font-size:8pt;">PRÉ</td>';
                } else if (st === 'DESLIGADO') {
                    html += '<td style="background-color:#f1f5f9; color:#94a3b8; font-size:8pt;">DESL</td>';
                } else {
                    const stCfg = RH_ESCALA_STATUS_CONFIG[st];
                    const bg = stCfg ? stCfg.xlsBg : '#ffffff';
                    const color = stCfg ? stCfg.xlsColor : '#64748b';
                    html += `<td style="background-color:${bg}; color:${color}; font-weight:bold;">${st}</td>`;

                    if (reg) {
                        if (['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(st)) {
                            totalTrab++;
                            const hrs = parseHorasJornadaRH(reg.jornada_horas) || (['D', 'N'].includes(st) ? 12 : 8);
                            totalHhtMes += hrs;
                            if (dataStr <= hojeStr) totalHhtHoje += hrs;
                        } else if (['F', 'DSR', 'FER'].includes(st)) {
                            totalFolg++;
                        } else if (st === 'FE') {
                            totalFerias++;
                        } else if (st === 'AT') {
                            totalAtest++;
                        } else if (st === 'FA') {
                            totalFaltas++;
                        }
                    }
                }
                if (extrasBHMap[`${String(c.id)}_${dataStr}`]) totalExtras++;
            }

            geralTrab += totalTrab;
            geralFolg += totalFolg;
            geralFerias += totalFerias;
            geralAtest += totalAtest;
            geralFaltas += totalFaltas;
            geralExtras += totalExtras;
            geralHhtHoje += totalHhtHoje;
            geralHhtMes += totalHhtMes;

            html += `<td style="background-color:#ecfdf5; color:#065f46; font-weight:bold;">${totalTrab}</td>`;
            html += `<td style="background-color:#f0f9ff; color:#075985;">${totalFolg}</td>`;
            html += `<td style="background-color:#fffbeb; color:#92400e;">${totalFerias}</td>`;
            html += `<td style="background-color:#fff7ed; color:#9a3412;">${totalAtest}</td>`;
            html += `<td style="background-color:#fef2f2; color:#991b1b;">${totalFaltas}</td>`;
            html += `<td style="background-color:#fdf4ff; color:#86198f; font-weight:bold;">${totalExtras}</td>`;
            html += `<td style="background-color:#fefce8; color:#854d0e; font-weight:bold;">${totalHhtHoje}h</td>`;
            html += `<td style="background-color:#f8fafc; color:#0f172a; font-weight:bold;">${totalHhtMes}h</td>`;
            html += '</tr>';
        });
    });

    html += `
        <tr>
            <td colspan="${6 + diasNoMes}" class="total-row" style="text-align:right; padding-right:12px;">TOTAL GERAL (${filtrados.length} COLABORADORES):</td>
            <td class="total-row">${geralTrab}</td>
            <td class="total-row">${geralFolg}</td>
            <td class="total-row">${geralFerias}</td>
            <td class="total-row">${geralAtest}</td>
            <td class="total-row">${geralFaltas}</td>
            <td class="total-row">${geralExtras}</td>
            <td class="total-row">${geralHhtHoje}h</td>
            <td class="total-row">${geralHhtMes}h</td>
        </tr>
        </table>
    </body>
    </html>`;

    const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Escala_Corporativa_RH_${mesStr}_${ano}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};