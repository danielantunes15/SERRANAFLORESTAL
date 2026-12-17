// ==================== modules/rh/escala/rh_escala_core.js ====================

window.__rhEscalaState = {
    colaboradores: [],
    setoresMap: {},
    escalasMap: {},      // Exceções/overrides manuais do mês: `${colaborador_id}_${YYYY-MM-DD}` -> registro
    configMap: {},       // Regra contínua (virada automática): `${colaborador_id}` -> config
    letrasMap: {},       // Letras base da filial: `A` -> { letra, modelo_escala, jornada_horas, horario, intervalo_almoco_min, data_inicio, ... }
    extrasBHMap: {},     // Registros do rh_banco_horas no mês: `${colaborador_id}_${YYYY-MM-DD}` -> registro BH
    absenteismoMap: {},  // Registros do rh_absenteismo (ATESTADO/LICENCA/FALTA): `${colaborador_id}_${YYYY-MM-DD}` -> registro Abs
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
    'LIC': { label: 'LIC', bg: 'bg-violet-600/30 hover:bg-violet-600/50',   border: 'border-violet-500/50',  text: 'text-violet-200',  desc: 'Licença',                   xlsBg: '#ede9fe', xlsColor: '#5b21b6' },
    'FA':  { label: 'FA',  bg: 'bg-red-600/30 hover:bg-red-600/50',         border: 'border-red-500/40',     text: 'text-red-200',     desc: 'Falta',                     xlsBg: '#fee2e2', xlsColor: '#991b1b' },
    'TR':  { label: 'TR',  bg: 'bg-teal-600/30 hover:bg-teal-600/50',       border: 'border-teal-500/40',    text: 'text-teal-200',    desc: 'Treinamento',               xlsBg: '#ccfbf1', xlsColor: '#115e59' }
};

// Regras da EC nº 141/2026 (Vigência operacional a partir de 17/12/2026)
const DATA_VIGENCIA_EC141 = '2026-12-17';
const LIMITE_SEMANAL_ANTIGO = 44;
const LIMITE_SEMANAL_EC141 = 42;
const HORARIO_ADM_PADRAO = '07:00-17:00 (Sex 07:00-16:00)';
const HORARIO_ADM_EC141 = '07:30-16:50';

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
    const m = String(jornadaStr).match(/(\d+(?:[.,]\d+)?)/);
    return m ? parseFloat(m[1].replace(',', '.')) : 0;
}

function adicionarDiasISORH(dataStr, dias) {
    const dt = new Date(dataStr + 'T00:00:00');
    dt.setDate(dt.getDate() + dias);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function getLimiteSemanalPorDataRH(dataStr) {
    return (dataStr && dataStr >= DATA_VIGENCIA_EC141) ? LIMITE_SEMANAL_EC141 : LIMITE_SEMANAL_ANTIGO;
}

function formatarIntervaloAlmocoRH(minutos) {
    const min = (minutos === null || minutos === undefined || minutos === '') ? 60 : parseInt(minutos, 10);
    if (min <= 0) return 'Sem int.';
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

function formatarHorasMinutosRH(horasDecimais) {
    if (!horasDecimais || horasDecimais <= 0) return '0h';
    const totalMin = Math.round(horasDecimais * 60);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return m > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

function calcularHorasLiquidasTurnoRH(turnoStr, intervaloMin, jornadaFallback) {
    const intMin = (intervaloMin === null || intervaloMin === undefined || intervaloMin === '') ? 60 : parseInt(intervaloMin, 10);
    if (turnoStr) {
        const match = String(turnoStr).match(/(\d{2}):(\d{2})\s*-\s*(\d{2}):(\d{2})/);
        if (match) {
            const iniMin = parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
            let fimMin = parseInt(match[3], 10) * 60 + parseInt(match[4], 10);
            if (fimMin <= iniMin) fimMin += 24 * 60;
            const brutoMin = fimMin - iniMin;
            const liquidoMin = Math.max(0, brutoMin - intMin);
            return liquidoMin / 60;
        }
    }
    return parseHorasJornadaRH(jornadaFallback);
}

function getDataReferenciaSemanalRH() {
    const { ano, mes, diasNoMes, diaDestacado } = window.__rhEscalaState;
    if (diaDestacado) return diaDestacado;

    const hojeStr = getDataHojeISORHEscala();
    const prefixoMes = `${ano}-${String(mes).padStart(2, '0')}`;
    if (hojeStr.startsWith(prefixoMes)) return hojeStr;

    return `${prefixoMes}-${String(Math.min(17, diasNoMes)).padStart(2, '0')}`;
}

function calcularCargaSemanalColaboradorRH(colabId, dataRefStr) {
    const ref = dataRefStr || getDataReferenciaSemanalRH();
    const dtRef = new Date(ref + 'T00:00:00');
    const dow = dtRef.getDay(); // 0 = Dom ... 6 = Sáb
    const inicioSemana = adicionarDiasISORH(ref, -dow);
    const fimSemana = adicionarDiasISORH(inicioSemana, 6);

    let horasSemanais = 0;
    let diasTrabalhados = 0;
    let diasFolga = 0;

    for (let i = 0; i < 7; i++) {
        const dStr = adicionarDiasISORH(inicioSemana, i);
        const reg = calcularEscalaDiaAutomaticaRH(colabId, dStr);
        if (reg && ['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(reg.status)) {
            diasTrabalhados++;
            horasSemanais += (typeof reg.horas_liquidas === 'number'
                ? reg.horas_liquidas
                : calcularHorasLiquidasTurnoRH(reg.turno, reg.intervalo_almoco_min, reg.jornada_horas));
        } else if (reg && ['F', 'DSR', 'FER'].includes(reg.status)) {
            diasFolga++;
        }
    }

    const limiteSemanal = getLimiteSemanalPorDataRH(ref);
    const excedeu = horasSemanais > (limiteSemanal + 0.01);

    return {
        horasSemanais,
        limiteSemanal,
        excedeu,
        diasTrabalhados,
        diasFolga,
        inicioSemana,
        fimSemana
    };
}

// ==================== CONGELAR DIAS ANTERIORES À VIGÊNCIA ====================
async function congelarDiasAntesVigenciaRH(cfgAnt, colab, usuario, dataVigenciaStr) {
    const client = getSupabaseClientRHEscala();
    if (!client || !cfgAnt || !cfgAnt.data_ancora || !colab || !dataVigenciaStr) return;

    try {
        const dtVigencia = new Date(String(dataVigenciaStr).split('T')[0] + 'T00:00:00');
        dtVigencia.setHours(0, 0, 0, 0);

        const diaAnterior = new Date(dtVigencia);
        diaAnterior.setDate(diaAnterior.getDate() - 1);

        const inicioMesAnterior = new Date(dtVigencia.getFullYear(), dtVigencia.getMonth() - 1, 1);
        const dtAncora = new Date(String(cfgAnt.data_ancora).split('T')[0] + 'T00:00:00');
        let dtInicio = dtAncora > inicioMesAnterior ? new Date(dtAncora) : new Date(inicioMesAnterior);

        if (colab.data_admissao) {
            const dtAdm = new Date(String(colab.data_admissao).split('T')[0] + 'T00:00:00');
            if (dtAdm > dtInicio) dtInicio = new Date(dtAdm);
        }

        if (dtInicio > diaAnterior) return;

        const filialId = cfgAnt.filial_id || colab.filial_id || getFilialAtualRHEscala();
        const modelo = cfgAnt.modelo_escala || '4x2';
        const turnoTipo = cfgAnt.turno_tipo || 'D';
        const jornada = cfgAnt.jornada_horas || '12h';
        const horario = cfgAnt.horario || '06:00-18:00';
        const almocoMin = (cfgAnt.intervalo_almoco_min !== null && cfgAnt.intervalo_almoco_min !== undefined) ? parseInt(cfgAnt.intervalo_almoco_min, 10) : 60;
        const agora = new Date().toISOString();
        const vigFmt = formatarDataBRRHEscala(dataVigenciaStr);

        const registros = [];
        let cursor = new Date(dtInicio);

        while (cursor <= diaAnterior) {
            const yyyy = cursor.getFullYear();
            const mm = String(cursor.getMonth() + 1).padStart(2, '0');
            const dd = String(cursor.getDate()).padStart(2, '0');
            const dataStr = `${yyyy}-${mm}-${dd}`;
            const dow = cursor.getDay();
            const diffDias = Math.floor((cursor - dtAncora) / (1000 * 60 * 60 * 24));

            let status = turnoTipo;
            if (modelo === '5x2') status = (dow === 0 || dow === 6) ? 'F' : (turnoTipo || 'T');
            else if (modelo === '6x1') status = (dow === 0) ? 'DSR' : (turnoTipo || 'T');
            else if (modelo === '4x2') { const pos = ((diffDias % 6) + 6) % 6; status = pos < 4 ? turnoTipo : 'F'; }
            else if (modelo === '4x4') { const pos = ((diffDias % 8) + 8) % 8; status = pos < 4 ? turnoTipo : 'F'; }
            else if (modelo === '12x36') { const pos = ((diffDias % 2) + 2) % 2; status = pos === 0 ? turnoTipo : 'F'; }
            else if (modelo === '6x2') { const pos = ((diffDias % 8) + 8) % 8; status = pos < 6 ? (turnoTipo || 'M') : 'F'; }

            const isFolga = ['F', 'DSR', 'FER'].includes(status);
            let turnoDia = isFolga ? null : horario;
            let jornadaDia = isFolga ? '-' : jornada;
            if (!isFolga && horario === HORARIO_ADM_PADRAO) {
                if (dataStr >= DATA_VIGENCIA_EC141) {
                    turnoDia = HORARIO_ADM_EC141;
                    jornadaDia = '8h20';
                } else {
                    turnoDia = dow === 5 ? '07:00-16:00' : '07:00-17:00';
                    jornadaDia = dow === 5 ? '8h' : '9h';
                }
            }

            registros.push({
                filial_id: filialId,
                colaborador_id: String(colab.id),
                data: dataStr,
                status: status,
                jornada_horas: jornadaDia,
                modelo_escala: modelo,
                turno: turnoDia,
                intervalo_almoco_min: isFolga ? 0 : almocoMin,
                observacao: `Histórico preservado (vigência nova em ${vigFmt})`,
                updated_by: usuario,
                updated_at: agora
            });

            cursor.setDate(cursor.getDate() + 1);
        }

        if (registros.length > 0) {
            await client.from('rh_escalas').upsert(registros, { onConflict: 'colaborador_id,data', ignoreDuplicates: true });
        }
    } catch (e) {
        console.warn('[RH Escala] Aviso ao congelar dias anteriores:', e);
    }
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
        opcoes.push({ value: HORARIO_ADM_EC141, label: '07:30 às 16:50 (ADM EC 141 - 1h Almoço / 41h40 sem)' });
        opcoes.push({ value: HORARIO_ADM_PADRAO, label: '07:00-17:00 (Sex 16:00) -> 07:30-16:50 após 17/12/2026' });
        opcoes.push({ value: '07:00-17:20', label: '07:00 às 17:20 (2h Almoço / 8h20 líq)' });
        opcoes.push({ value: '07:00-17:00', label: '07:00 às 17:00 (1h ou 2h Almoço)' });
        opcoes.push({ value: '07:00-16:00', label: '07:00 às 16:00 (1h Almoço / 8h líq)' });
        opcoes.push({ value: '08:00-18:00', label: '08:00 às 18:00 (2h Almoço / 8h líq)' });
        opcoes.push({ value: '08:00-17:00', label: '08:00 às 17:00 (1h Almoço / 8h líq)' });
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
        selHorario.value = HORARIO_ADM_EC141;
    }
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
    const isEC141 = dataAlvoStr >= DATA_VIGENCIA_EC141;

    if (modelo === '5x2') {
        const isFds = (dow === 0 || dow === 6);
        const diasAteSeg = dow === 6 ? 2 : (dow === 0 ? 1 : 0);
        const horarioTxt = isEC141 ? '07:30 às 16:50' : (dow === 5 ? '07:00 às 16:00' : '07:00 às 17:00');
        return {
            trabalhando: !isFds,
            resumoDia: isFds ? 'Final de Semana (Folga ADM)' : `Dia Útil ADM (${horarioTxt})`,
            proximoInicioCiclo: adicionarDiasISORH(dataAlvoStr, diasAteSeg),
            ajuste: isFds
                ? `Inicia na segunda-feira (${formatarDataBRRHEscala(adicionarDiasISORH(dataAlvoStr, diasAteSeg))}) das ${horarioTxt}.`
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
            intervalo_almoco_min: 0,
            horas_liquidas: 0,
            observacao: `Férias (${feriasReg.status}) • ${formatarDataBRRHEscala(feriasReg.data_inicio)} a ${formatarDataBRRHEscala(feriasReg.data_fim)}`,
            origem: 'FERIAS',
            ferias_id: feriasReg.id
        };
    }

    // 2. Integração direta com Absenteísmo (Atestados, Licenças e Faltas)
    const absReg = window.__rhEscalaState.absenteismoMap[key];
    if (absReg) {
        const isAtestado = absReg.tipo_registro === 'ATESTADO';
        const isLicenca = absReg.tipo_registro === 'LICENCA';
        const statusAbs = isAtestado ? 'AT' : (isLicenca ? 'LIC' : 'FA');
        const descAbs = isAtestado
            ? `Atestado (${absReg.dias_afastamento || 1}d)${absReg.cid ? ' • CID: ' + absReg.cid : ''}${absReg.motivo ? ' • ' + absReg.motivo : ''}`
            : (isLicenca
                ? `Licença (${absReg.dias_afastamento || 1}d)${absReg.motivo ? ' • ' + absReg.motivo : ''}`
                : `Falta${absReg.motivo ? ' • ' + absReg.motivo : ''}`);
        return {
            colaborador_id: String(colabId),
            data: dataStr,
            status: statusAbs,
            jornada_horas: '-',
            turno: null,
            intervalo_almoco_min: 0,
            horas_liquidas: 0,
            observacao: descAbs,
            origem: 'ABSENTEISMO',
            abs_id: absReg.id,
            abs_dias: absReg.dias_afastamento || 1
        };
    }

    // 3. Prioridade para lançamentos/exceções manuais ou histórico congelado no banco (rh_escalas)
    const manual = window.__rhEscalaState.escalasMap[key];
    if (manual) {
        const isFolgaMan = ['F', 'DSR', 'FER', 'FE', 'AT', 'LIC', 'FA'].includes(manual.status);
        const almocoMan = (manual.intervalo_almoco_min !== null && manual.intervalo_almoco_min !== undefined)
            ? parseInt(manual.intervalo_almoco_min, 10)
            : 60;
        const hrsLiqMan = isFolgaMan ? 0 : calcularHorasLiquidasTurnoRH(manual.turno, almocoMan, manual.jornada_horas);
        return {
            ...manual,
            intervalo_almoco_min: isFolgaMan ? 0 : almocoMan,
            horas_liquidas: hrsLiqMan,
            origem: 'MANUAL'
        };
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
            intervalo_almoco_min: 0,
            horas_liquidas: 0,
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
            intervalo_almoco_min: 0,
            horas_liquidas: 0,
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
    let almocoMin = (cfg.intervalo_almoco_min !== null && cfg.intervalo_almoco_min !== undefined)
        ? parseInt(cfg.intervalo_almoco_min, 10)
        : 60;

    // Transição automática do ADM em 17/12/2026 (preservando o passado)
    if (!isFolga && (cfg.horario === HORARIO_ADM_PADRAO || cfg.horario === HORARIO_ADM_EC141)) {
        if (dataStr >= DATA_VIGENCIA_EC141) {
            turnoDia = HORARIO_ADM_EC141;
            almocoMin = 60;
            jornadaDia = '8h20';
        } else if (cfg.horario === HORARIO_ADM_PADRAO) {
            if (dow === 5) {
                turnoDia = '07:00-16:00';
                jornadaDia = '8h';
            } else {
                turnoDia = '07:00-17:00';
                jornadaDia = '9h';
            }
            almocoMin = 60;
        }
    }

    const horasLiquidas = isFolga ? 0 : calcularHorasLiquidasTurnoRH(turnoDia, almocoMin, jornadaDia);

    return {
        colaborador_id: String(colabId),
        data: dataStr,
        status: status,
        jornada_horas: jornadaDia,
        modelo_escala: cfg.modelo_escala,
        turno: turnoDia,
        intervalo_almoco_min: isFolga ? 0 : almocoMin,
        horas_liquidas: horasLiquidas,
        observacao: null,
        updated_by: cfg.updated_by,
        updated_at: cfg.updated_at,
        origem: 'AUTO'
    };
}