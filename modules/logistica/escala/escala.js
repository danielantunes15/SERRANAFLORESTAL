// ==================== MÓDULO: ESCALA SEMANAL (CCOL) ====================

window.getEq = function(m) { return m && m.equipe ? m.equipe.trim().toUpperCase() : '-'; };

window.pesoEquipe = function(eq) {
    return {'A':1,'B':2,'C':3,'D':4,'E':5,'F':6,'G':7,'H':8,'I':9,'J':10,'K':11,'L':12,'M':13,'N':14,'O':15,'P':16,'Q':17,'R':18,'S':19,'T':20}[eq] || 99;
};

window.SISTEMA_CICLOS = [];
window.ausenciasGlobais = [];
window.bancoHorasGlobais = [];
window.paradasProgramadasGlobais = [];
window.frotasDescobertasSemana = [];
window.filtroStatusEscalaAtual = 'todos';
window.filtroOperacaoEscalaAtual = 'todos';
window.abaParadasLogisticaAtual = 'pendentes';
window.fsmDiaSelecionado = '';
window._ctxEscalaSelecionado = null;

window.isMotoristaSemFrota = function(m) {
    if (!m) return false;
    if (!m.conjuntoId || String(m.conjuntoId).trim() === '' || String(m.conjuntoId).trim().toUpperCase() === 'S/F') {
        return true;
    }
    if (typeof conjuntos !== 'undefined' && Array.isArray(conjuntos) && conjuntos.length > 0) {
        return !conjuntos.some(c => String(c.id) === String(m.conjuntoId));
    }
    return false;
};

window.notificarEscala = function(icone, titulo, texto, isToast = false) {
    if (typeof Swal !== 'undefined') {
        if (isToast) {
            Swal.fire({
                toast: true,
                position: 'top-end',
                icon: icone,
                title: titulo,
                text: texto || '',
                showConfirmButton: false,
                timer: 3000,
                timerProgressBar: true,
                background: '#1e293b',
                color: '#fff',
                didOpen: () => {
                    const c = document.querySelector('.swal2-container');
                    if (c) c.style.zIndex = '99999';
                }
            });
        } else {
            Swal.fire({
                icon: icone,
                title: titulo,
                html: texto || '',
                confirmButtonColor: icone === 'error' ? '#ef4444' : (icone === 'warning' ? '#f59e0b' : '#3b82f6'),
                background: '#1e293b',
                color: '#fff',
                didOpen: () => {
                    const c = document.querySelector('.swal2-container');
                    if (c) c.style.zIndex = '99999';
                }
            });
        }
    } else {
        alert(`${titulo}${texto ? '\n' + texto.replace(/<[^>]*>/g, '') : ''}`);
    }
};

window.obterDataHoraLocalParaDB = function() {
    const data = new Date();
    const tzoffset = data.getTimezoneOffset() * 60000;
    return new Date(data.getTime() - tzoffset).toISOString().slice(0, 19);
};

window.formatarDataHoraCerta = function(isoString) {
    if (!isoString) return '';
    const cleanString = isoString.endsWith('Z') ? isoString.slice(0, -1) : isoString;
    const d = new Date(cleanString);
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

window.navegarSemanaEscala = function(deltaDias) {
    const inputData = document.getElementById('dataInicioEscala');
    if (!inputData) return;

    const agora = new Date();
    let baseDate;

    if (deltaDias === 0 || !inputData.value) {
        baseDate = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
    } else {
        baseDate = new Date(inputData.value + 'T00:00:00');
        baseDate.setDate(baseDate.getDate() + deltaDias);
    }

    const yyyy = baseDate.getFullYear();
    const mm = String(baseDate.getMonth() + 1).padStart(2, '0');
    const dd = String(baseDate.getDate()).padStart(2, '0');
    inputData.value = `${yyyy}-${mm}-${dd}`;
    window.renderizarEscala();
};

window.aplicarFiltroStatusEscala = function(status) {
    window.filtroStatusEscalaAtual = status || 'todos';
    const sel = document.getElementById('filtroStatusEscala');
    if (sel && sel.value !== window.filtroStatusEscalaAtual) {
        sel.value = window.filtroStatusEscalaAtual;
    }

    document.querySelectorAll('.escala-kpi-card').forEach(c => c.classList.remove('kpi-ativo'));
    if (window.filtroStatusEscalaAtual === 'todos') document.getElementById('kpiCardEscalados')?.classList.add('kpi-ativo');
    if (window.filtroStatusEscalaAtual === 'ausencias') document.getElementById('kpiCardAusencias')?.classList.add('kpi-ativo');
    if (window.filtroStatusEscalaAtual === 'manuais') document.getElementById('kpiCardExtras')?.classList.add('kpi-ativo');

    window.renderizarEscala(true);
};

window.aplicarFiltroOperacaoEscala = function(valor) {
    window.filtroOperacaoEscalaAtual = valor || 'todos';
    const sel = document.getElementById('filtroOperacaoEscala');
    if (sel && sel.value !== window.filtroOperacaoEscalaAtual) {
        sel.value = window.filtroOperacaoEscalaAtual;
    }
    window.renderizarEscala(true);
};

window.carregarAusenciasGlobais = async function() {
    try {
        let queryAbs = window.supabaseClient.from('rh_absenteismo')
            .select('colaborador_id, tipo_registro, data_inicio, data_retorno, dias_afastamento, requer_autorizacao_rh, status_retorno_rh');
        if (typeof window.aplicarFiltroFilial === 'function') queryAbs = window.aplicarFiltroFilial(queryAbs);
        const { data } = await queryAbs;
        window.ausenciasGlobais = data || [];
    } catch(e) {
        window.ausenciasGlobais = [];
    }

    try {
        let queryBH = window.supabaseClient.from('rh_banco_horas')
            .select('motorista_id, data_extra, caminhao_placa');
        if (typeof window.aplicarFiltroFilial === 'function') queryBH = window.aplicarFiltroFilial(queryBH);
        const { data: dataBH } = await queryBH;
        window.bancoHorasGlobais = dataBH || [];
    } catch(e) {
        window.bancoHorasGlobais = [];
    }

    try {
        const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') ? window.currentUser.filial_id : null;
        let queryPar = window.supabaseClient.from('manutencao_paradas_programadas')
            .select('id, placa, data_programada, motivo, status, status_logistica')
            .eq('status', 'Pendente');
        if (filialId !== null) queryPar = queryPar.eq('filial_id', filialId);
        const { data: dataPar } = await queryPar;
        window.paradasProgramadasGlobais = (dataPar || []).filter(p => !p.status_logistica || p.status_logistica === 'Pendente');
    } catch(e) {
        window.paradasProgramadasGlobais = [];
    }
};

window.getParadaNoDia = function(placa, dateStr) {
    if (!placa || placa === 'F' || placa === 'T' || placa === 'TRAB') return null;
    if (!window.paradasProgramadasGlobais || window.paradasProgramadasGlobais.length === 0) return null;
    const pNorm = String(placa).trim().toUpperCase();
    return window.paradasProgramadasGlobais.find(p => {
        if (!p.placa || !p.data_programada) return false;
        const pData = String(p.data_programada).split('T')[0];
        return String(p.placa).trim().toUpperCase() === pNorm && pData === dateStr;
    }) || null;
};

window.temPendenciaRetornoRH = function(colabId) {
    if (!window.ausenciasGlobais || window.ausenciasGlobais.length === 0) return false;
    return window.ausenciasGlobais.some(aus => {
        if (String(aus.colaborador_id) !== String(colabId)) return false;
        if (aus.tipo_registro !== 'ATESTADO') return false;
        const exigeRH = aus.requer_autorizacao_rh === true || Number(aus.dias_afastamento || 0) > 7;
        return exigeRH && aus.status_retorno_rh !== 'Autorizado';
    });
};

window.getAusenciaNoDia = function(colabId, dateStr) {
    if (!window.ausenciasGlobais || window.ausenciasGlobais.length === 0) return null;
    const targetDate = new Date(dateStr + 'T00:00:00');
    let pendenteRH = false;

    for (let aus of window.ausenciasGlobais) {
        if (String(aus.colaborador_id) === String(colabId)) {
            if (aus.tipo_registro === 'ATESTADO' && aus.data_inicio) {
                const start = new Date(aus.data_inicio + 'T00:00:00');
                let end = new Date(start);
                if (aus.data_retorno) {
                    end = new Date(aus.data_retorno + 'T00:00:00');
                    end.setDate(end.getDate() - 1);
                } else if (aus.dias_afastamento) {
                    end.setDate(end.getDate() + Number(aus.dias_afastamento) - 1);
                }

                if (targetDate >= start && targetDate <= end) {
                    return 'ATESTADO';
                }

                const exigeRH = aus.requer_autorizacao_rh === true || Number(aus.dias_afastamento || 0) > 7;
                if (exigeRH && aus.status_retorno_rh !== 'Autorizado' && targetDate > end) {
                    pendenteRH = true;
                }
            } else if (aus.tipo_registro === 'FALTA') {
                if (dateStr === aus.data_inicio) return 'FALTA';
            }
        }
    }

    if (pendenteRH) return 'PENDENTE RH';
    return null;
};

window.getCiclos = function() {
    if (window.SISTEMA_CICLOS.length > 0) return window.SISTEMA_CICLOS;

    let baseList = ["02:00-14:00", "03:00-15:00", "04:00-16:00", "05:00-17:00", "06:00-18:00", "07:00-19:00", "08:00-20:00", "09:00-21:00", "10:00-22:00"];
    if (typeof TURNOS !== 'undefined' && TURNOS.length > 0) {
        baseList = TURNOS.map(t => t.periodo);
    }

    window.SISTEMA_CICLOS = baseList.map(val => {
        let nums = val.match(/\d+/g);
        let h1 = 0, h2 = 0;

        if (val.includes(':')) {
            h1 = parseInt(nums[0]);
            if (nums.length >= 3) h2 = parseInt(nums[2]);
            else h2 = (h1 + 12) % 24;
        } else {
            if (nums && nums.length >= 2) {
                h1 = parseInt(nums[0]);
                h2 = parseInt(nums[1]);
            } else if (nums && nums.length === 1) {
                h1 = parseInt(nums[0]);
                h2 = (h1 + 12) % 24;
            }
        }

        let hdStr = String(h1).padStart(2, '0') + ":00";
        let hnStr = String(h2).padStart(2, '0') + ":00";

        return {
            dbValue: val,
            base: hdStr,
            labelDia: `${hdStr} às ${hnStr}`,
            labelNoite: `${hnStr} às ${hdStr}`
        };
    });
    return window.SISTEMA_CICLOS;
};

window.popularSelectMotoristas = function() {
    const select = document.getElementById('buscaMotoristaEscala');
    if (!select) return;

    const valorAtual = select.value;
    let html = '<option value="">Selecione o motorista...</option>';

    const motoristasOrdenados = [...motoristas].sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
    motoristasOrdenados.forEach(m => { html += `<option value="${m.nome}">${m.nome}</option>`; });

    select.innerHTML = html;
    if (valorAtual && motoristas.some(m => m.nome === valorAtual)) {
        select.value = valorAtual;
    }
};

window.getStatusMotorista = function(m, dDate) {
    if (!m || !m.data_ancora) return 'F';
    const strAncora = m.data_ancora.split('T')[0];
    const dataAncora = new Date(strAncora + 'T00:00:00');

    const utcAncora = Date.UTC(dataAncora.getFullYear(), dataAncora.getMonth(), dataAncora.getDate());
    const utcAtual = Date.UTC(dDate.getFullYear(), dDate.getMonth(), dDate.getDate());
    const diffDays = Math.round((utcAtual - utcAncora) / (1000 * 60 * 60 * 24));

    const isFilial6 = (window.currentUser && String(window.currentUser.filial_id) === '6');
    const isFilial7 = (window.currentUser && String(window.currentUser.filial_id) === '7');

    if (isFilial7) {
        const ciclo12 = ((diffDays % 12) + 12) % 12;
        if (ciclo12 < 4) return 'TRAB_DIA';
        if (ciclo12 >= 4 && ciclo12 < 6) return 'F';
        if (ciclo12 >= 6 && ciclo12 < 10) return 'TRAB_NOITE';
        return 'F';
    } else if (isFilial6 && m.escala_trabalho === '4x4') {
        const ciclo8 = ((diffDays % 8) + 8) % 8;
        return ciclo8 < 4 ? 'TRAB' : 'F';
    } else {
        const cicloDia = ((diffDays % 6) + 6) % 6;
        return cicloDia < 4 ? 'TRAB' : 'F';
    }
};

window.calcularEscalaMatematica = function(motorista, dateKey) {
    if (!motorista.data_ancora || motorista.masterDrive === 'Não' || motorista.destra === 'Não' || motorista.status === 'Férias' || motorista.status === 'Afastado') {
        return { caminhao: 'F', turno: motorista.turno, status: 'fallback', shift: 'F', turnoDinamico: '-' };
    }

    const dDate = new Date(dateKey + 'T00:00:00');
    const statusMot = window.getStatusMotorista(motorista, dDate);
    if (statusMot === 'F') return { caminhao: 'F', turno: motorista.turno, status: 'fallback', shift: 'F', turnoDinamico: '-' };

    const eq = window.getEq(motorista);
    let turnoDin = motorista.turno;

    const isFilial7 = (window.currentUser && String(window.currentUser.filial_id) === '7');
    if (isFilial7 && motorista.turno && motorista.turno !== '-') {
        let cicloMatch = window.getCiclos().find(c => c.dbValue === motorista.turno);
        if (cicloMatch) {
            turnoDin = (statusMot === 'TRAB_DIA') ? cicloMatch.labelDia : cicloMatch.labelNoite;
        }
    }

    if (motorista.conjuntoId && eq === '-') {
        return { caminhao: 'F', turno: motorista.turno, status: 'fallback', shift: 'TRAB', turnoDinamico: turnoDin };
    }

    const conjunto = conjuntos.find(c => String(c.id) === String(motorista.conjuntoId));
    if (!conjunto || !conjunto.caminhoes) return { caminhao: 'T', turno: motorista.turno, status: 'fallback', shift: 'TRAB', turnoDinamico: turnoDin };

    let placa1 = conjunto.caminhoes.length > 0 ? (typeof conjunto.caminhoes[0] === 'string' ? conjunto.caminhoes[0] : conjunto.caminhoes[0].placa) : 'F';
    let placa2 = conjunto.caminhoes.length > 1 ? (typeof conjunto.caminhoes[1] === 'string' ? conjunto.caminhoes[1] : conjunto.caminhoes[1].placa) : placa1;

    let statusCaminhao = 'F';
    if (eq === 'A' || eq === 'D') statusCaminhao = placa1;
    else if (eq === 'B' || eq === 'E') statusCaminhao = placa2;
    else if (eq === 'C') {
        const fixoA = motoristas.find(mot => String(mot.conjuntoId) === String(motorista.conjuntoId) && window.getEq(mot) === 'A');
        const fixoB = motoristas.find(mot => String(mot.conjuntoId) === String(motorista.conjuntoId) && window.getEq(mot) === 'B');
        const statusA = fixoA ? window.getStatusMotorista(fixoA, dDate) : 'F';
        const statusB = fixoB ? window.getStatusMotorista(fixoB, dDate) : 'F';

        if (statusA === 'F') statusCaminhao = placa1;
        else if (statusB === 'F') statusCaminhao = placa2;
        else statusCaminhao = placa1;
    } else if (eq === 'F') {
        const fixoD = motoristas.find(mot => String(mot.conjuntoId) === String(motorista.conjuntoId) && window.getEq(mot) === 'D');
        const fixoE = motoristas.find(mot => String(mot.conjuntoId) === String(motorista.conjuntoId) && window.getEq(mot) === 'E');
        const statusD = fixoD ? window.getStatusMotorista(fixoD, dDate) : 'F';
        const statusE = fixoE ? window.getStatusMotorista(fixoE, dDate) : 'F';

        if (statusD === 'F') statusCaminhao = placa1;
        else if (statusE === 'F') statusCaminhao = placa2;
        else statusCaminhao = placa1;
    }

    if (statusCaminhao === 'TRAB' || statusCaminhao === 'TRAB_DIA' || statusCaminhao === 'TRAB_NOITE') statusCaminhao = 'T';

    return { caminhao: statusCaminhao, turno: motorista.turno, status: 'auto', shift: 'TRAB', turnoDinamico: turnoDin };
};

window.getEscalaDiaComputada = function(motorista, dateKey) {
    if (typeof escalas !== 'undefined' && escalas[motorista.id] && escalas[motorista.id][dateKey] && escalas[motorista.id][dateKey].status === 'manual') {
        return escalas[motorista.id][dateKey];
    }
    return window.calcularEscalaMatematica(motorista, dateKey);
};

const isWorkingDay = (idMot, dStr) => {
    const ausencia = window.getAusenciaNoDia(idMot, dStr);
    if (ausencia) return false;

    const isExtra = window.bancoHorasGlobais && window.bancoHorasGlobais.some(bh => String(bh.motorista_id) === String(idMot) && bh.data_extra === dStr);
    if (isExtra) return true;

    const m = motoristas.find(x => String(x.id) === String(idMot));
    if (!m) return false;
    const esc = window.getEscalaDiaComputada(m, dStr);
    return esc.caminhao !== 'F';
};

window.calcularDiasConsecutivos = function(motId, dataAlvoStr) {
    let consecutiveDays = 1;
    const dataAlvo = new Date(dataAlvoStr + 'T00:00:00');

    let currentBack = new Date(dataAlvo);
    currentBack.setDate(currentBack.getDate() - 1);
    for (let i = 0; i < 15; i++) {
        const dStr = currentBack.toISOString().split('T')[0];
        if (isWorkingDay(motId, dStr)) {
            consecutiveDays++;
            currentBack.setDate(currentBack.getDate() - 1);
        } else break;
    }

    let currentFwd = new Date(dataAlvo);
    currentFwd.setDate(currentFwd.getDate() + 1);
    for (let i = 0; i < 15; i++) {
        const dStr = currentFwd.toISOString().split('T')[0];
        if (isWorkingDay(motId, dStr)) {
            consecutiveDays++;
            currentFwd.setDate(currentFwd.getDate() + 1);
        } else break;
    }
    return consecutiveDays;
};

// ==================== RENDERIZAÇÃO PRINCIPAL ====================
window.renderizarEscala = async function(skipFetch = false) {
    const scrollPos = window.scrollY;
    const container = document.getElementById('escalaContainer');
    const filtroSelectEl = document.getElementById('filtroConjuntoEscala');
    const isFilial6 = (window.currentUser && String(window.currentUser.filial_id) === '6');
    const isFilial7 = (window.currentUser && String(window.currentUser.filial_id) === '7');

    // Injeta ou remove o filtro de Operação/Escala exclusivo da Filial 6
    let filtroOpEl = document.getElementById('filtroOperacaoEscala');
    const filtroStatusEl = document.getElementById('filtroStatusEscala');
    if (isFilial6 && filtroStatusEl && !filtroOpEl) {
        filtroOpEl = document.createElement('select');
        filtroOpEl.id = 'filtroOperacaoEscala';
        filtroOpEl.className = 'dark-select';
        filtroOpEl.title = 'Filtrar por Operação (BA/MG) ou Escala (4x2/4x4)';
        filtroOpEl.style.cssText = 'padding: 2px 8px; font-size: 0.82rem; border-radius: 6px; height: 30px;';
        filtroOpEl.innerHTML = `
            <option value="todos">Op/Escala: Todas</option>
            <option value="BA">Operação: BA</option>
            <option value="MG">Operação: MG</option>
            <option value="4x4">Escala: 4x4 Embarcado</option>
            <option value="4x2">Escala: 4x2 Padrão</option>
        `;
        filtroOpEl.value = window.filtroOperacaoEscalaAtual || 'todos';
        filtroOpEl.addEventListener('change', (e) => window.aplicarFiltroOperacaoEscala(e.target.value));
        filtroStatusEl.insertAdjacentElement('afterend', filtroOpEl);
    } else if (!isFilial6 && filtroOpEl) {
        filtroOpEl.remove();
        window.filtroOperacaoEscalaAtual = 'todos';
    }

    if (!skipFetch) {
        await window.carregarAusenciasGlobais();
    }
    window.popularSelectMotoristas();

    const temSemFrota = motoristas.some(m => window.isMotoristaSemFrota(m));

    if (filtroSelectEl) {
        const valAtual = filtroSelectEl.value;
        let optHtml = '<option value="todos">Todos</option>';
        conjuntos.forEach(c => optHtml += `<option value="${c.id}">Conjunto ${String(c.id).padStart(2, '0')}</option>`);
        if (temSemFrota) {
            optHtml += '<option value="S/F">Sem Frota / Reservas</option>';
        }
        if (filtroSelectEl.innerHTML !== optHtml) {
            filtroSelectEl.innerHTML = optHtml;
            if (valAtual === 'S/F' && temSemFrota) filtroSelectEl.value = 'S/F';
            else if (conjuntos.some(c => String(c.id) === String(valAtual))) filtroSelectEl.value = valAtual;
            else filtroSelectEl.value = 'todos';
        }
    }

    if (!container) return;

    if (motoristas.length === 0) {
        container.innerHTML = '<p style="padding: 20px; text-align: center;">Nenhum motorista registrado.</p>';
        return;
    }

    const inputData = document.getElementById('dataInicioEscala');
    const agora = new Date();
    const dataLocalAtual = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;

    if (inputData && !inputData.value) {
        inputData.value = dataLocalAtual;
    }

    let dataBaseStr = inputData && inputData.value ? inputData.value : dataLocalAtual;
    let dataBase = new Date(dataBaseStr + 'T00:00:00');

    let diasRender = [];
    const diasSemana = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

    for (let i = 0; i < 7; i++) {
        let d = new Date(dataBase);
        d.setDate(d.getDate() + i);
        let ano = d.getFullYear();
        let mes = String(d.getMonth() + 1).padStart(2, '0');
        let dia = String(d.getDate()).padStart(2, '0');

        diasRender.push({
            dateKey: `${ano}-${mes}-${dia}`,
            diaNum: dia + '/' + mes,
            diaTexto: diasSemana[d.getDay()]
        });
    }
    window.currentDatas = diasRender;

    let kpiEscaladosDiaBase = 0;
    let kpiAusenciasSemana = 0;
    let kpiExtrasManuaisSemana = 0;
    const alocacaoTurnoPlaca = {};

    motoristas.forEach(m => {
        const eq = window.getEq(m);
        const grupoTurno = ['D', 'E', 'F'].includes(eq) ? 'NOITE' : 'DIA';

        diasRender.forEach((d, idx) => {
            const aus = window.getAusenciaNoDia(m.id, d.dateKey);
            const esc = window.getEscalaDiaComputada(m, d.dateKey);

            if (aus) {
                kpiAusenciasSemana++;
                return;
            }
            if (esc.status === 'manual') {
                kpiExtrasManuaisSemana++;
            }
            if (esc.caminhao && esc.caminhao !== 'F') {
                if (idx === 0) kpiEscaladosDiaBase++;
                if (esc.caminhao !== 'T' && esc.caminhao !== 'TRAB') {
                    const chave = `${d.dateKey}|${grupoTurno}|${String(esc.caminhao).trim().toUpperCase()}`;
                    if (!alocacaoTurnoPlaca[chave]) alocacaoTurnoPlaca[chave] = [];
                    alocacaoTurnoPlaca[chave].push(m.id);
                }
            }
        });
    });

    // Calcula todas as frotas sem motorista na semana (para o modal inteligente e KPI)
    window.frotasDescobertasSemana = [];
    const conjuntosOrdenadosBase = [...conjuntos].sort((a, b) => Number(a.id) - Number(b.id));

    conjuntosOrdenadosBase.forEach(conj => {
        if (!conj.caminhoes || conj.caminhoes.length === 0) return;
        const motsConj = motoristas.filter(m => !window.isMotoristaSemFrota(m) && String(m.conjuntoId) === String(conj.id));
        const gDia = motsConj.filter(m => ['A', 'B', 'C'].includes(window.getEq(m)));
        const gNoite = motsConj.filter(m => ['D', 'E', 'F'].includes(window.getEq(m)));

        diasRender.forEach(d => {
            ['DIA', 'NOITE'].forEach(turnoLbl => {
                const grupoRef = turnoLbl === 'DIA' ? gDia : gNoite;
                if (grupoRef.length === 0) return;

                const motRef = grupoRef.find(x => x.turno && x.turno !== '-') || grupoRef[0];
                const turnoDbVal = motRef && motRef.turno && motRef.turno !== '-' ? motRef.turno : (window.getCiclos()[0]?.dbValue || '06:00-18:00');
                let horarioNecessario = turnoDbVal;
                const cMatch = window.getCiclos().find(c => c.dbValue === turnoDbVal);
                if (cMatch) {
                    horarioNecessario = turnoLbl === 'DIA' ? cMatch.labelDia : cMatch.labelNoite;
                }

                conj.caminhoes.forEach(cam => {
                    const placa = typeof cam === 'string' ? cam : cam.placa;
                    const frotaNome = typeof cam === 'string' ? '-' : (cam.frota || cam.go || '-');
                    if (!placa) return;

                    const pNorm = String(placa).trim().toUpperCase();
                    const chave = `${d.dateKey}|${turnoLbl}|${pNorm}`;
                    const alocados = alocacaoTurnoPlaca[chave] || [];
                    if (alocados.length === 0) {
                        window.frotasDescobertasSemana.push({
                            dateKey: d.dateKey,
                            diaNum: d.diaNum,
                            diaTexto: d.diaTexto,
                            conjuntoId: conj.id,
                            placa: placa,
                            frota: frotaNome,
                            turno: turnoLbl,
                            horarioLabel: horarioNecessario,
                            turnoDbValue: turnoDbVal
                        });
                    }
                });
            });
        });
    });

    const filtroSelec = filtroSelectEl ? filtroSelectEl.value : 'todos';
    let conjuntosRender = [];

    if (filtroSelec === 'S/F') {
        if (temSemFrota) conjuntosRender.push({ id: 'S/F', isSemFrota: true, caminhoes: [] });
    } else if (filtroSelec !== 'todos') {
        conjuntosRender = conjuntos.filter(c => String(c.id) === String(filtroSelec));
    } else {
        conjuntosRender = [...conjuntos];
        if (temSemFrota) {
            conjuntosRender.push({ id: 'S/F', isSemFrota: true, caminhoes: [] });
        }
    }

    conjuntosRender.sort((a, b) => {
        if (a.isSemFrota) return 1;
        if (b.isSemFrota) return -1;
        return Number(a.id) - Number(b.id);
    });

    let html = `<div style="display: flex; justify-content: flex-end; align-items: center; gap: 12px; margin-bottom: 16px;">
                    <button onclick="window.gerarTodosFormulariosTrocaTurnoPDF()" title="Imprimir Termo de Opção de Turno para todos os motoristas" style="background: #3b82f6; border: none; color: #fff; border-radius: 6px; padding: 8px 18px; cursor: pointer; font-size: 0.85rem; font-weight: bold; box-shadow: 0 4px 6px rgba(0,0,0,0.3); transition: all 0.2s;">
                        <i class="fas fa-print"></i> Gerar Todos os Termos de Turno
                    </button>
                </div>`;

    let conjuntosExibidos = 0;

    conjuntosRender.forEach(conj => {
        let motoristasDoConjunto = conj.isSemFrota
            ? motoristas.filter(m => window.isMotoristaSemFrota(m))
            : motoristas.filter(m => !window.isMotoristaSemFrota(m) && String(m.conjuntoId) === String(conj.id));

        if (isFilial6 && window.filtroOperacaoEscalaAtual !== 'todos') {
            motoristasDoConjunto = motoristasDoConjunto.filter(m => {
                if (window.filtroOperacaoEscalaAtual === 'BA' || window.filtroOperacaoEscalaAtual === 'MG') {
                    return m.operacao_uf === window.filtroOperacaoEscalaAtual;
                }
                if (window.filtroOperacaoEscalaAtual === '4x4') {
                    return m.escala_trabalho === '4x4';
                }
                if (window.filtroOperacaoEscalaAtual === '4x2') {
                    return !m.escala_trabalho || m.escala_trabalho === '4x2';
                }
                return true;
            });
        }

        if (motoristasDoConjunto.length === 0) return;

        let temAusenciaConj = false;
        let temManualConj = false;
        const alertasDescobertos = conj.isSemFrota ? [] : window.frotasDescobertasSemana.filter(x => String(x.conjuntoId) === String(conj.id));

        const grupoDia = motoristasDoConjunto.filter(m => ['A', 'B', 'C'].includes(window.getEq(m)))
            .sort((a, b) => window.pesoEquipe(window.getEq(a)) - window.pesoEquipe(window.getEq(b)) || (a.nome || '').localeCompare(b.nome || ''));

        const grupoNoite = motoristasDoConjunto.filter(m => ['D', 'E', 'F'].includes(window.getEq(m)))
            .sort((a, b) => window.pesoEquipe(window.getEq(a)) - window.pesoEquipe(window.getEq(b)) || (a.nome || '').localeCompare(b.nome || ''));

        const outros = motoristasDoConjunto.filter(m => !['A', 'B', 'C', 'D', 'E', 'F'].includes(window.getEq(m)))
            .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

        motoristasDoConjunto.forEach(m => {
            diasRender.forEach(d => {
                if (window.getAusenciaNoDia(m.id, d.dateKey)) temAusenciaConj = true;
                if (window.getEscalaDiaComputada(m, d.dateKey).status === 'manual') temManualConj = true;
            });
        });

        if (window.filtroStatusEscalaAtual === 'descobertos' && alertasDescobertos.length === 0) return;
        if (window.filtroStatusEscalaAtual === 'ausencias' && !temAusenciaConj) return;
        if (window.filtroStatusEscalaAtual === 'manuais' && !temManualConj) return;

        conjuntosExibidos++;
        let numeroDisplay = conj.isSemFrota ? `SEM FROTA / RESERVAS (${motoristasDoConjunto.length})` : `CONJUNTO ${String(conj.id).padStart(2, '0')}`;

        let alertasHtml = '';
        if (alertasDescobertos.length > 0) {
            const visiveis = alertasDescobertos.slice(0, 4);
            alertasHtml = visiveis.map(a => `
                <button type="button" class="badge-descoberto" title="Clique para alocar motorista para ${a.placa} no dia ${a.diaNum} (${a.turno})" onclick="window.abrirModalFrotasSemMotorista('${a.dateKey}')">
                    <i class="fas fa-exclamation-circle"></i> ${a.diaNum} • ${a.placa} (${a.turno === 'DIA' ? '☀️' : '🌙'}) — Alocar
                </button>
            `).join('');
            if (alertasDescobertos.length > 4) {
                alertasHtml += `<button type="button" class="badge-descoberto" onclick="window.abrirModalFrotasSemMotorista('${alertasDescobertos[0].dateKey}')">+${alertasDescobertos.length - 4} sem motorista</button>`;
            }
        }

        html += `<div style="background: rgba(15, 23, 42, 0.4); border-radius: 8px; margin-bottom: 26px; border: 1px solid rgba(255,255,255,0.1); overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.3);">`;
        html += `<div class="conjunto-header-bar">
                    <div class="conjunto-titulo">${numeroDisplay}</div>
                    <div class="conjunto-alertas-wrap">${alertasHtml}</div>
                 </div>`;
        html += `<div style="overflow-x: auto; width: 100%;">`;
        html += `<table style="width: 100%; border-collapse: collapse; text-align: center; font-size: 0.85rem; min-width: 950px;">`;
        html += `<thead>
                    <tr style="background-color: rgba(30, 41, 59, 0.9); color: #94a3b8; text-transform: uppercase; font-size: 0.75rem; letter-spacing: 0.5px;">
                        <th style="padding: 12px 8px; border: 1px solid rgba(255,255,255,0.05); width: 12%;">Horário</th>
                        <th style="padding: 12px 8px; border: 1px solid rgba(255,255,255,0.05); width: 10%;">FROTA/Placa</th>
                        <th style="padding: 12px 8px; border: 1px solid rgba(255,255,255,0.05); width: 6%;">EQUIPE</th>
                        <th style="padding: 12px 8px; border: 1px solid rgba(255,255,255,0.05); width: 10%;">Posição</th>
                        <th style="padding: 12px 15px; border: 1px solid rgba(255,255,255,0.05); text-align: left; width: 22%;">Colaborador</th>
                        ${diasRender.map(d => `<th style="padding: 10px 5px; border: 1px solid rgba(255,255,255,0.05); width: 5.7%; color: #cbd5e1;">${d.diaTexto}<br><span style="font-size:0.85rem; font-weight:800; color: #fff;">${d.diaNum}</span></th>`).join('')}
                    </tr>
                 </thead><tbody>`;

        const renderRows = (grupo, tituloGrupo) => {
            if (grupo.length === 0) return '';
            let rowsHtml = `<tr style="background-color: rgba(0,0,0,0.6);">
                            <td colspan="${5 + diasRender.length}" style="padding: 8px 15px; font-weight: 800; font-size: 0.8rem; color: #e2e8f0; text-align: left; border: 1px solid rgba(255,255,255,0.05);">
                                ${tituloGrupo}
                            </td>
                         </tr>`;

            grupo.forEach(m => {
                const isBlocked = m.masterDrive === 'Não' || m.destra === 'Não' || m.status === 'Férias' || m.status === 'Afastado';
                const temPendRH = window.temPendenciaRetornoRH(m.id);
                let eq = window.getEq(m);
                const grupoTurnoMot = ['D', 'E', 'F'].includes(eq) ? 'NOITE' : 'DIA';

                let displayTurno = m.turno || '-';
                if (!isFilial7 && m.turno && m.turno !== '-') {
                    let cicloMatch = window.getCiclos().find(c => c.dbValue === m.turno);
                    if (cicloMatch) {
                        if (['A', 'B', 'C'].includes(eq)) displayTurno = cicloMatch.labelDia;
                        else if (['D', 'E', 'F'].includes(eq)) displayTurno = cicloMatch.labelNoite;
                    }
                }

                let goStr = '-';
                if (conj.caminhoes && conj.caminhoes.length > 0) {
                    let cam1 = conj.caminhoes[0];
                    let cam2 = conj.caminhoes.length > 1 ? conj.caminhoes[1] : cam1;
                    let go1 = (typeof cam1 === 'string' || (!cam1.go && !cam1.frota)) ? '-' : (cam1.frota || cam1.go);
                    let go2 = (typeof cam2 === 'string' || (!cam2.go && !cam2.frota)) ? '-' : (cam2.frota || cam2.go);

                    if (eq === 'A' || eq === 'D') goStr = go1;
                    else if (eq === 'B' || eq === 'E') goStr = go2;
                    else if (eq === 'C' || eq === 'F') goStr = (go1 !== '-' && go2 !== '-' && go1 !== go2) ? `${go1} / ${go2}` : (go1 !== '-' ? go1 : go2);
                    else goStr = go1 !== '-' ? go1 : '-';
                }

                let posicaoStr = '-';
                if (eq === 'A' || eq === 'D') posicaoStr = 'FROTA 1';
                else if (eq === 'B' || eq === 'E') posicaoStr = 'FROTA 2';
                else if (eq === 'C' || eq === 'F') posicaoStr = 'FOLGUISTA';

                let flagStatusRH = '';
                if (isFilial6 && m.escala_trabalho === '4x4') {
                    flagStatusRH += ' <span title="Escala 4x4 Embarcado" style="font-size:0.6rem; background:rgba(168,85,247,0.25); color:#d8b4fe; border:1px solid rgba(168,85,247,0.5); padding:1px 5px; border-radius:3px; font-weight:800;">4x4</span>';
                }
                if (isFilial6 && m.operacao_uf) {
                    const bgOp = m.operacao_uf === 'BA' ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)';
                    const corOp = m.operacao_uf === 'BA' ? '#6ee7b7' : '#fcd34d';
                    const bordaOp = m.operacao_uf === 'BA' ? 'rgba(16,185,129,0.5)' : 'rgba(245,158,11,0.5)';
                    flagStatusRH += ` <span title="Operação ${m.operacao_uf}" style="font-size:0.6rem; background:${bgOp}; color:${corOp}; border:1px solid ${bordaOp}; padding:1px 5px; border-radius:3px; font-weight:800;">${m.operacao_uf}</span>`;
                }
                if (m.status === 'Férias') flagStatusRH += ' <span style="font-size:0.6rem; background:#f59e0b; color:#fff; padding:2px 4px; border-radius:3px;">FÉRIAS</span>';
                if (m.status === 'Afastado') flagStatusRH += ' <span style="font-size:0.6rem; background:#ef4444; color:#fff; padding:2px 4px; border-radius:3px;">AFASTADO</span>';
                if (temPendRH) flagStatusRH += ' <span title="Atestado acima de 7 dias aguardando liberação de retorno pelo RH" style="font-size:0.6rem; background:#dc2626; color:#fff; padding:2px 5px; border-radius:3px; font-weight:800;">🔒 PENDENTE RH</span>';

                let horarioFixoDisplay = !isFilial7 ? `<td style="padding: 8px; border: 1px solid rgba(255,255,255,0.05); color: #38bdf8; font-weight: bold;">${displayTurno}</td>` : `<td style="padding: 8px; border: 1px solid rgba(255,255,255,0.05); color: #10b981; font-weight: bold;">Revezamento</td>`;

                rowsHtml += `<tr style="background-color: transparent; border-bottom: 1px solid rgba(255,255,255,0.05); transition: background 0.2s;">`;
                rowsHtml += horarioFixoDisplay;
                rowsHtml += `<td style="padding: 8px; border: 1px solid rgba(255,255,255,0.05); font-weight: bold; color: #93c5fd;">${goStr}</td>`;
                rowsHtml += `<td style="padding: 8px; border: 1px solid rgba(255,255,255,0.05); font-weight: 800; color: #f8fafc;">${eq !== '-' ? eq : ''}</td>`;
                rowsHtml += `<td style="padding: 8px; border: 1px solid rgba(255,255,255,0.05); font-weight: 600; color: #cbd5e1;">${posicaoStr}</td>`;

                rowsHtml += `<td class="td-name" style="padding: 8px 15px; border: 1px solid rgba(255,255,255,0.05); text-align: left; ${isBlocked || temPendRH ? 'color: #f87171;' : 'color: #fff;'} font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                                <div style="display: flex; justify-content: space-between; align-items: center;">
                                    <span style="overflow: hidden; text-overflow: ellipsis;">${m.nome}${flagStatusRH}</span>
                                    <button onclick="window.gerarFormularioTrocaTurnoPDF('${m.id}')" title="Gerar Termo de Opção de Turno" style="background: rgba(59, 130, 246, 0.2); border: 1px solid #3b82f6; color: #93c5fd; border-radius: 4px; padding: 2px 6px; cursor: pointer; font-size: 0.65rem; margin-left: 8px; flex-shrink: 0;"><i class="fas fa-file-pdf"></i> Termo</button>
                                </div>
                             </td>`;

                diasRender.forEach(d => {
                    const ausencia = window.getAusenciaNoDia(m.id, d.dateKey);
                    let bgCell, colorCell, borderSide, opcoes, selectDisabled;
                    let esc = window.getEscalaDiaComputada(m, d.dateKey);
                    const isManual = esc.status === 'manual';
                    const isExtraBH = window.bancoHorasGlobais.some(bh => String(bh.motorista_id) === String(m.id) && bh.data_extra === d.dateKey);

                    let isConflito = false;
                    let paradaInfo = null;

                    if (ausencia) {
                        if (ausencia === 'PENDENTE RH') {
                            bgCell = 'rgba(220, 38, 38, 0.24)';
                            colorCell = '#fca5a5';
                            borderSide = '1px solid rgba(239, 68, 68, 0.65)';
                        } else {
                            bgCell = ausencia === 'FALTA' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(245, 158, 11, 0.15)';
                            colorCell = ausencia === 'FALTA' ? '#ef4444' : '#f59e0b';
                            borderSide = `1px solid rgba(${ausencia === 'FALTA' ? '239, 68, 68' : '245, 158, 11'}, 0.3)`;
                        }
                        selectDisabled = true;
                        opcoes = `<option value="${ausencia}" selected style="background: #1e293b; color: ${colorCell};">${ausencia}</option>`;
                    } else {
                        const isFolga = esc.caminhao === 'F';

                        bgCell = isFolga ? 'rgba(249, 115, 22, 0.15)' : 'rgba(59, 130, 246, 0.15)';
                        colorCell = isFolga ? '#fb923c' : '#93c5fd';
                        borderSide = isFolga ? '1px solid rgba(249, 115, 22, 0.3)' : '1px solid rgba(59, 130, 246, 0.3)';

                        if (isManual) {
                            bgCell = 'rgba(168, 85, 247, 0.18)';
                            borderSide = '1px solid rgba(168, 85, 247, 0.5)';
                        }

                        if (!isFolga && esc.caminhao !== 'T' && esc.caminhao !== 'TRAB') {
                            const chConflito = `${d.dateKey}|${grupoTurnoMot}|${String(esc.caminhao).trim().toUpperCase()}`;
                            if (alocacaoTurnoPlaca[chConflito] && alocacaoTurnoPlaca[chConflito].length > 1) {
                                isConflito = true;
                            }
                            paradaInfo = window.getParadaNoDia(esc.caminhao, d.dateKey);
                        }

                        opcoes = `<option value="F" ${isFolga ? 'selected' : ''} style="background: #1e293b; color: #fff;">F</option>`;
                        opcoes += `<option value="T" ${esc.caminhao === 'T' || esc.caminhao === 'TRAB' ? 'selected' : ''} style="background: #1e293b; color: #fff;">T</option>`;

                        if (!conj.isSemFrota) {
                            conj.caminhoes?.forEach(cam => {
                                const placa = typeof cam === 'string' ? cam : cam.placa;
                                opcoes += `<option value="${placa}" ${esc.caminhao === placa ? 'selected' : ''} style="background: #1e293b; color: #fff;">${placa}</option>`;
                            });
                        }

                        if (isManual) {
                            opcoes += `<option value="AUTO" style="background: #0f172a; color: #fbbf24; font-weight: bold;">↩ Voltar para Auto</option>`;
                        }
                        selectDisabled = isBlocked;
                    }

                    let labelHorario = '';
                    if (isFilial7 && esc.turnoDinamico && esc.turnoDinamico !== '-') {
                        labelHorario = `<div style="font-size:0.65rem; color:#6ee7b7; font-weight:bold; margin-bottom:2px;">${esc.turnoDinamico}</div>`;
                    }

                    let badgesCelula = '';
                    let tooltipCelula = 'Botão direito para ações rápidas (Falta, Atestado, Extra)';
                    if (ausencia === 'PENDENTE RH') {
                        tooltipCelula = 'BLOQUEADO: Atestado superior a 7 dias. Aguardando liberação de retorno no menu RH > Absenteísmo.';
                    }
                    if (isConflito) {
                        badgesCelula += `<span class="badge-conflito-celula" title="CONFLITO: Placa duplicada no mesmo turno!"><i class="fas fa-exclamation"></i></span>`;
                        tooltipCelula = `CONFLITO: A placa ${esc.caminhao} está alocada para mais de um motorista neste turno!`;
                    }
                    if (paradaInfo) {
                        const horaPar = window.formatarDataHoraCerta(paradaInfo.data_programada);
                        badgesCelula += `<span class="badge-manutencao-celula"><i class="fas fa-wrench"></i></span>`;
                        tooltipCelula = `PARADA PROGRAMADA (${horaPar}): ${paradaInfo.motivo || 'Manutenção'}`;
                    }
                    if (isExtraBH) {
                        badgesCelula += `<span class="badge-bh-celula">BH</span>`;
                    }

                    const fontSizeCelula = ausencia === 'PENDENTE RH' ? '0.72rem' : '0.9rem';

                    rowsHtml += `<td class="celula-escala-td ${isConflito ? 'celula-conflito' : ''}" title="${tooltipCelula}" oncontextmenu="window.abrirMenuContextoEscala(event, '${m.id}', '${d.dateKey}', ${isManual})" style="padding: 4px; border: 1px solid rgba(255,255,255,0.05); border-left: ${borderSide}; border-right: ${borderSide}; background-color: ${bgCell}; text-align: center; vertical-align: middle;">
                        ${badgesCelula}
                        ${labelHorario}
                        <select class="select-escala-excel" data-motorista="${m.id}" data-data="${d.dateKey}" ${selectDisabled ? 'disabled' : ''} style="width: 100%; padding: 4px 0; background: transparent; border: none; color: ${colorCell}; font-weight: 800; font-size: ${fontSizeCelula}; text-align: center; appearance: none; cursor: ${selectDisabled ? 'not-allowed' : 'pointer'}; outline: none; text-align-last: center;">
                            ${isBlocked && !ausencia ? '<option value="F">Bloq</option>' : opcoes}
                        </select>
                    </td>`;
                });
                rowsHtml += `</tr>`;
            });
            return rowsHtml;
        };

        html += renderRows(grupoDia, '☀️ EQUIPES A, B, C (INÍCIO DIA NA REFERÊNCIA)');
        html += renderRows(grupoNoite, '🌙 EQUIPES D, E, F (INÍCIO NOITE NA REFERÊNCIA)');
        html += renderRows(outros, '📋 OUTROS / SEM TURNO FIXO');

        html += `</tbody></table></div></div>`;
    });

    if (conjuntosExibidos === 0) {
        html += `<div style="background: rgba(15, 23, 42, 0.5); border: 1px dashed rgba(255,255,255,0.15); border-radius: 8px; padding: 35px; text-align: center; color: #94a3b8;">
                    <i class="fas fa-check-circle" style="font-size: 2rem; color: #10b981; margin-bottom: 10px; display: block;"></i>
                    Nenhum conjunto encontrado para o filtro selecionado.
                 </div>`;
    }

    container.innerHTML = html;

    // Atualiza Cards de KPI no Topo
    const totalDescobertosSemana = window.frotasDescobertasSemana.length;
    const totalDescobertosHoje = diasRender[0] ? window.frotasDescobertasSemana.filter(x => x.dateKey === diasRender[0].dateKey).length : 0;

    const elEsc = document.getElementById('kpiEscaladosHoje');
    const elDataLbl = document.getElementById('kpiDataBaseLabel');
    const elFsm = document.getElementById('kpiFrotasSemMotorista');
    const elFsmSub = document.getElementById('kpiFrotasSemMotoristaSub');
    const elAus = document.getElementById('kpiAusenciasSemana');
    const elExt = document.getElementById('kpiExtrasSemana');

    if (elEsc) elEsc.innerText = kpiEscaladosDiaBase;
    if (elDataLbl && diasRender[0]) elDataLbl.innerText = `Dia ${diasRender[0].diaNum} (${diasRender[0].diaTexto})`;
    if (elFsm) elFsm.innerText = totalDescobertosSemana;
    if (elFsmSub) elFsmSub.innerText = `${totalDescobertosHoje} hoje • Clique para alocar`;
    if (elAus) elAus.innerText = kpiAusenciasSemana;
    if (elExt) elExt.innerText = kpiExtrasManuaisSemana;

    window.verificarParadasPendentesLogistica();

    document.querySelectorAll('.select-escala-excel').forEach(select => select.addEventListener('change', window.handleEscalaChange));
    if (typeof atualizarStats === 'function') atualizarStats();

    if (document.getElementById('buscaMotoristaEscala') && document.getElementById('buscaMotoristaEscala').value.trim() !== '') {
        window.buscarMotoristaEscala();
    }

    if (skipFetch) {
        window.scrollTo(0, scrollPos);
    }
};

// ==================== MODAL INTELIGENTE: FROTAS SEM MOTORISTA ====================
window.abrirModalFrotasSemMotorista = function(dateKeyPreferida = '') {
    if (!window.currentDatas || window.currentDatas.length === 0) {
        window.notificarEscala('warning', 'Atenção', 'Carregue a escala primeiro.');
        return;
    }

    if (dateKeyPreferida && window.currentDatas.some(d => d.dateKey === dateKeyPreferida)) {
        window.fsmDiaSelecionado = dateKeyPreferida;
    } else {
        const primeiroComPendencia = window.currentDatas.find(d => window.frotasDescobertasSemana.some(x => x.dateKey === d.dateKey));
        window.fsmDiaSelecionado = primeiroComPendencia ? primeiroComPendencia.dateKey : window.currentDatas[0].dateKey;
    }

    document.getElementById('modalFrotasSemMotorista').classList.add('show');
    window.renderizarModalFrotasSemMotorista();
};

window.fecharModalFrotasSemMotorista = function() {
    document.getElementById('modalFrotasSemMotorista').classList.remove('show');
};

window.selecionarDiaModalFsm = function(dateKey) {
    window.fsmDiaSelecionado = dateKey;
    window.renderizarModalFrotasSemMotorista();
};

window.obterMotoristasDisponiveisNoDia = function(dateKey) {
    const mesAno = dateKey.slice(0, 7);
    const lista = [];

    motoristas.forEach(m => {
        if (m.masterDrive === 'Não' || m.destra === 'Não' || m.status === 'Férias' || m.status === 'Afastado') return;
        const aus = window.getAusenciaNoDia(m.id, dateKey);
        if (aus) return;

        const esc = window.getEscalaDiaComputada(m, dateKey);
        if (esc.caminhao !== 'F') return;

        const diasSeguidos = window.calcularDiasConsecutivos(m.id, dateKey);
        const extrasMes = window.bancoHorasGlobais.filter(bh => String(bh.motorista_id) === String(m.id) && String(bh.data_extra || '').startsWith(mesAno)).length;

        lista.push({
            id: m.id,
            nome: m.nome,
            apto: diasSeguidos < 6,
            diasSeguidos: diasSeguidos,
            extrasMes: extrasMes
        });
    });

    lista.sort((a, b) => {
        if (a.apto !== b.apto) return a.apto ? -1 : 1;
        if (a.extrasMes !== b.extrasMes) return a.extrasMes - b.extrasMes;
        return (a.nome || '').localeCompare(b.nome || '');
    });

    return lista;
};

window.renderizarModalFrotasSemMotorista = function() {
    const botoesContainer = document.getElementById('fsmDiasBotoes');
    const resumoEl = document.getElementById('fsmResumoContadores');
    const tbody = document.getElementById('tbFrotasSemMotorista');
    if (!botoesContainer || !tbody) return;

    botoesContainer.innerHTML = window.currentDatas.map(d => {
        const qtd = window.frotasDescobertasSemana.filter(x => x.dateKey === d.dateKey).length;
        const ativo = d.dateKey === window.fsmDiaSelecionado;
        const bg = ativo ? '#2563eb' : 'rgba(30, 41, 59, 0.9)';
        const border = ativo ? '#60a5fa' : 'rgba(255,255,255,0.12)';
        const badgeBg = qtd > 0 ? '#ef4444' : '#10b981';
        return `<button type="button" onclick="window.selecionarDiaModalFsm('${d.dateKey}')" style="background:${bg}; border:1px solid ${border}; color:#fff; border-radius:6px; padding:5px 10px; font-size:0.78rem; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
                    ${d.diaTexto} ${d.diaNum}
                    <span style="background:${badgeBg}; color:#fff; padding:1px 6px; border-radius:10px; font-size:0.7rem;">${qtd}</span>
                </button>`;
    }).join('');

    const pendentesDia = window.frotasDescobertasSemana.filter(x => x.dateKey === window.fsmDiaSelecionado);
    const disponiveis = window.obterMotoristasDisponiveisNoDia(window.fsmDiaSelecionado);
    const aptosCount = disponiveis.filter(d => d.apto).length;

    if (resumoEl) {
        resumoEl.innerHTML = `<span style="color:#f87171;">${pendentesDia.length} frota(s) descoberta(s)</span> • <span style="color:#34d399;">${aptosCount} motorista(s) apto(s) de folga</span>`;
    }

    if (pendentesDia.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:32px; color:#34d399; font-weight:700;">
            <i class="fas fa-check-circle" style="font-size:1.5rem; display:block; margin-bottom:8px;"></i>
            Todas as frotas estão com motorista alocado neste dia!
        </td></tr>`;
        return;
    }

    let optionsMotHtml = '<option value="" style="background:#1e293b; color:#fff;">Selecione um motorista disponível...</option>';
    disponiveis.forEach(d => {
        if (d.apto) {
            optionsMotHtml += `<option value="${d.id}" style="background:#1e293b; color:#6ee7b7; font-weight:600;">✅ ${d.nome} (Folga • ${d.extrasMes} extra(s) no mês)</option>`;
        } else {
            optionsMotHtml += `<option value="${d.id}" disabled style="background:#1e293b; color:#f87171;">⚠️ ${d.nome} (Bloqueado: ${d.diasSeguidos} dias seguidos)</option>`;
        }
    });

    tbody.innerHTML = pendentesDia.map((item, idx) => {
        const turnoBadge = item.turno === 'DIA'
            ? `<span style="background:rgba(250, 204, 21, 0.15); color:#fde047; border:1px solid rgba(250, 204, 21, 0.4); padding:3px 8px; border-radius:4px; font-weight:700; font-size:0.75rem;">☀️ DIA</span>`
            : `<span style="background:rgba(96, 165, 250, 0.15); color:#93c5fd; border:1px solid rgba(96, 165, 250, 0.4); padding:3px 8px; border-radius:4px; font-weight:700; font-size:0.75rem;">🌙 NOITE</span>`;

        return `<tr style="background: rgba(0,0,0,0.2);">
            <td style="font-weight:800; color:#fff;">Conjunto ${String(item.conjuntoId).padStart(2, '0')}</td>
            <td>
                <div style="font-weight:900; color:#f87171; font-size:0.95rem;">${item.placa}</div>
                ${item.frota && item.frota !== '-' ? `<small style="color:#94a3b8;">Frota: ${item.frota}</small>` : ''}
            </td>
            <td>${turnoBadge}</td>
            <td style="color:#38bdf8; font-weight:700;">${item.horarioLabel}</td>
            <td>
                <select id="fsmSelectMot_${idx}" class="dark-select" style="width:100%; height:32px; font-size:0.82rem; border-radius:6px;">
                    ${optionsMotHtml}
                </select>
            </td>
            <td style="text-align:right;">
                <button type="button" id="fsmBtnAlocar_${idx}" class="btn-primary-green" style="padding:5px 12px; font-size:0.78rem; font-weight:700;" onclick="window.alocarMotoristaRapidoFsm(${idx}, '${item.dateKey}', '${item.placa}', '${item.turnoDbValue}')">
                    <i class="fas fa-check"></i> Alocar
                </button>
            </td>
        </tr>`;
    }).join('');
};

window.alocarMotoristaRapidoFsm = async function(idx, dateKey, placa, turnoDbValue) {
    const sel = document.getElementById(`fsmSelectMot_${idx}`);
    const btn = document.getElementById(`fsmBtnAlocar_${idx}`);
    if (!sel || !sel.value) {
        window.notificarEscala('warning', 'Selecione um motorista', 'Escolha um motorista disponível na lista antes de alocar.');
        return;
    }

    const motId = sel.value;
    const ausenciaDia = window.getAusenciaNoDia(motId, dateKey);
    if (ausenciaDia === 'PENDENTE RH') {
        window.notificarEscala('error', 'Retorno Pendente de RH', 'Este colaborador possui atestado acima de 7 dias e só pode ser escalado após liberação no menu RH > Absenteísmo.');
        return;
    }

    const diasSeguidos = window.calcularDiasConsecutivos(motId, dateKey);
    if (diasSeguidos >= 6) {
        window.notificarEscala('warning', 'Alerta de Fadiga', `Este motorista completaria ${diasSeguidos} dias seguidos. Operação bloqueada.`);
        return;
    }

    const txtOri = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    btn.disabled = true;

    try {
        const idExcecao = String(`${motId}_${dateKey}`);
        await window.supabaseClient.from('escalas').upsert({
            id: idExcecao,
            motorista_id: motId,
            data: dateKey,
            turno: turnoDbValue,
            caminhao: placa,
            status: 'manual'
        });

        if (typeof escalas === 'undefined') window.escalas = {};
        if (!escalas[motId]) escalas[motId] = {};
        escalas[motId][dateKey] = { turno: turnoDbValue, caminhao: placa, status: 'manual' };

        let payloadBH = {
            motorista_id: motId,
            data_extra: dateKey,
            caminhao_placa: placa,
            turno: turnoDbValue
        };
        if (typeof window.injetarFilial === 'function') payloadBH = window.injetarFilial(payloadBH);
        await window.supabaseClient.from('rh_banco_horas').insert([payloadBH]);

        window.bancoHorasGlobais.push({ motorista_id: motId, data_extra: dateKey, caminhao_placa: placa });

        if (typeof window.registrarLogAuditoria === 'function') {
            const mInfo = motoristas.find(x => String(x.id) === String(motId));
            window.registrarLogAuditoria('Logística', 'Cobertura Rápida', `Extra alocada p/ ${mInfo ? mInfo.nome : motId} dia ${dateKey.split('-').reverse().join('/')} (Placa ${placa})`, 'Alerta');
        }

        await window.renderizarEscala(true);
        window.renderizarModalFrotasSemMotorista();
        window.notificarEscala('success', `Placa ${placa} coberta com sucesso!`, '', true);
    } catch (e) {
        console.error(e);
        window.notificarEscala('error', 'Erro', 'Não foi possível alocar o motorista.');
        btn.innerHTML = txtOri;
        btn.disabled = false;
    }
};

// ==================== MENU DE CONTEXTO (CLIQUE DIREITO NA CÉLULA) ====================
window.abrirMenuContextoEscala = function(e, motoristaId, dateKey, isManual) {
    e.preventDefault();
    const menu = document.getElementById('escalaContextMenu');
    if (!menu) return;

    const m = motoristas.find(x => String(x.id) === String(motoristaId));
    if (!m) return;

    window._ctxEscalaSelecionado = { motoristaId: m.id, motoristaNome: m.nome, dateKey: dateKey, isManual: isManual };

    document.getElementById('ctxNomeMotorista').innerText = m.nome;
    document.getElementById('ctxDataSelecionada').innerText = `Data: ${dateKey.split('-').reverse().join('/')}`;

    const btnAuto = document.getElementById('ctxBtnVoltarAuto');
    if (btnAuto) btnAuto.style.display = isManual ? 'flex' : 'none';

    menu.classList.add('show');

    const menuW = 225;
    const menuH = 230;
    const posX = (e.clientX + menuW > window.innerWidth) ? (window.innerWidth - menuW - 10) : e.clientX;
    const posY = (e.clientY + menuH > window.innerHeight) ? (window.innerHeight - menuH - 10) : e.clientY;

    menu.style.left = `${posX}px`;
    menu.style.top = `${posY}px`;
};

window.fecharMenuContextoEscala = function() {
    const menu = document.getElementById('escalaContextMenu');
    if (menu) menu.classList.remove('show');
};

document.addEventListener('click', window.fecharMenuContextoEscala);
document.addEventListener('scroll', window.fecharMenuContextoEscala, true);

window.executarAcaoContextoEscala = async function(acao) {
    const ctx = window._ctxEscalaSelecionado;
    window.fecharMenuContextoEscala();
    if (!ctx) return;

    if (acao === 'FALTA') {
        await window.abrirModalFaltaLogistica();
        setTimeout(() => {
            const selColab = document.getElementById('absColaborador');
            const inpData = document.getElementById('absDataInicio');
            if (selColab) selColab.value = ctx.motoristaId;
            if (inpData) inpData.value = ctx.dateKey;
        }, 120);
    } else if (acao === 'ATESTADO') {
        await window.abrirModalAtestadoLogistica();
        setTimeout(() => {
            const selColab = document.getElementById('absColaborador');
            const inpData = document.getElementById('absDataInicio');
            if (selColab) selColab.value = ctx.motoristaId;
            if (inpData) {
                inpData.value = ctx.dateKey;
                if (typeof window.calcularDataRetornoAbs === 'function') window.calcularDataRetornoAbs();
            }
        }, 120);
    } else if (acao === 'BH') {
        window.abrirBancoHorasPrePreenchido(ctx.dateKey, '', ctx.motoristaId);
    } else if (acao === 'AUTO') {
        const idExcecao = String(`${ctx.motoristaId}_${ctx.dateKey}`);
        try {
            await db.deleteEscalaDia(idExcecao);
            if (typeof escalas !== 'undefined' && escalas[ctx.motoristaId]) {
                delete escalas[ctx.motoristaId][ctx.dateKey];
            }
            window.notificarEscala('success', 'Célula restaurada para Automático', '', true);
            window.renderizarEscala(true);
        } catch(err) {
            console.error(err);
        }
    } else if (acao === 'TERMO') {
        window.gerarFormularioTrocaTurnoPDF(ctx.motoristaId);
    }
};

window.abrirBancoHorasPrePreenchido = async function(dateKey, placa = '', motoristaId = '') {
    window.abrirModalBancoHoras();
    const inpData = document.getElementById('bhData');
    if (inpData && dateKey) {
        inpData.value = dateKey;
        await window.carregarDadosBancoHoras();
        if (placa) {
            const selCam = document.getElementById('bhCaminhao');
            if (selCam) selCam.value = placa;
        }
        if (motoristaId) {
            const selMot = document.getElementById('bhMotorista');
            if (selMot) selMot.value = motoristaId;
        }
    }
};

// ==================== COPIAR RESUMO WHATSAPP ====================
window.copiarResumoEscalaWhatsApp = function() {
    if (!window.currentDatas || window.currentDatas.length === 0) {
        window.notificarEscala('warning', 'Atenção', 'Nenhuma escala carregada para copiar.');
        return;
    }

    const diaBase = window.currentDatas[0];
    const dataStr = diaBase.dateKey;
    const dataFmt = `${diaBase.diaNum} (${diaBase.diaTexto})`;

    let escaladosDia = [];
    let escaladosNoite = [];
    let ausentes = [];
    let extras = [];

    motoristas.forEach(m => {
        const eq = window.getEq(m);
        const aus = window.getAusenciaNoDia(m.id, dataStr);
        const esc = window.getEscalaDiaComputada(m, dataStr);
        const isExtra = window.bancoHorasGlobais.some(bh => String(bh.motorista_id) === String(m.id) && bh.data_extra === dataStr);
        const conjTxt = !window.isMotoristaSemFrota(m) ? `C${String(m.conjuntoId).padStart(2, '0')}` : 'S/F';

        if (aus) {
            ausentes.push(`• ${m.nome} (${conjTxt}) — *${aus}*`);
        } else if (esc.caminhao && esc.caminhao !== 'F') {
            const linha = `• ${conjTxt} | *${esc.caminhao}* — ${m.nome}${isExtra ? ' *(EXTRA)*' : ''}`;
            if (isExtra) extras.push(linha);
            if (['D', 'E', 'F'].includes(eq)) escaladosNoite.push(linha);
            else escaladosDia.push(linha);
        }
    });

    let texto = `🚛 *ESCALA OPERACIONAL CCOL — ${dataFmt}*\n`;
    texto += `━━━━━━━━━━━━━━━━━━━━\n`;
    texto += `☀️ *TURNO DIA (${escaladosDia.length})*\n`;
    texto += escaladosDia.length > 0 ? escaladosDia.join('\n') : '_Nenhum motorista escalado_';
    texto += `\n\n🌙 *TURNO NOITE (${escaladosNoite.length})*\n`;
    texto += escaladosNoite.length > 0 ? escaladosNoite.join('\n') : '_Nenhum motorista escalado_';

    if (extras.length > 0) {
        texto += `\n\n🟢 *BANCO DE HORAS / EXTRAS (${extras.length})*\n${extras.join('\n')}`;
    }
    if (ausentes.length > 0) {
        texto += `\n\n⚠️ *AUSÊNCIAS / ATESTADOS (${ausentes.length})*\n${ausentes.join('\n')}`;
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(texto).then(() => {
            window.notificarEscala('success', 'Resumo copiado para o WhatsApp!', `Escala do dia ${diaBase.diaNum} pronta para colar.`, true);
        }).catch(() => {
            window.notificarEscala('info', 'Resumo gerado', `<textarea style="width:100%;height:200px;background:#0f172a;color:#fff;padding:8px;">${texto}</textarea>`);
        });
    } else {
        window.notificarEscala('info', 'Resumo gerado', `<textarea style="width:100%;height:200px;background:#0f172a;color:#fff;padding:8px;">${texto}</textarea>`);
    }
};

// ==================== PARADAS PROGRAMADAS (OFICINA) ====================
function obterNomeUsuarioLogadoParaParadas() {
    if (window.currentUser && (window.currentUser.nome_completo || window.currentUser.nome || window.currentUser.username)) {
        return window.currentUser.nome_completo || window.currentUser.nome || window.currentUser.username;
    }
    const sessaoStr = localStorage.getItem('ccol_user_session');
    if (sessaoStr) {
        const u = JSON.parse(sessaoStr);
        return u.nome_completo || u.nome || u.username || 'Logística';
    }
    return 'Logística';
}

window.verificarParadasPendentesLogistica = async function() {
    try {
        const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') ? window.currentUser.filial_id : null;
        let query = window.supabaseClient.from('manutencao_paradas_programadas')
            .select('id, status_logistica, visualizado_em')
            .eq('status', 'Pendente');

        if (filialId !== null) query = query.eq('filial_id', filialId);

        const { data } = await query;
        if (data) {
            const pendentesLogistica = data.filter(p => p.status_logistica === 'Pendente' || !p.status_logistica);
            const kpiPar = document.getElementById('kpiParadasOficina');
            const kpiCard = document.getElementById('kpiCardParadas');

            if (kpiPar) kpiPar.innerText = pendentesLogistica.length;

            if (kpiCard) {
                if (pendentesLogistica.length > 0) kpiCard.classList.add('alerta-parada-suave');
                else kpiCard.classList.remove('alerta-parada-suave');
            }
        }
    } catch(e) { console.error(e); }
};

window.alternarAbaParadasLogistica = function(aba) {
    window.abaParadasLogisticaAtual = aba === 'historico' ? 'historico' : 'pendentes';
    const btnPend = document.getElementById('btnTabParadasPendentes');
    const btnHist = document.getElementById('btnTabParadasHistorico');

    if (btnPend && btnHist) {
        if (window.abaParadasLogisticaAtual === 'pendentes') {
            btnPend.className = 'btn-primary-blue';
            btnHist.className = 'btn-secondary-dark';
        } else {
            btnPend.className = 'btn-secondary-dark';
            btnHist.className = 'btn-primary-blue';
        }
    }
    window.carregarListaParadasLogistica();
};

window.abrirModalParadasLogistica = async function() {
    window.abaParadasLogisticaAtual = 'pendentes';
    const btnPend = document.getElementById('btnTabParadasPendentes');
    const btnHist = document.getElementById('btnTabParadasHistorico');
    if (btnPend && btnHist) {
        btnPend.className = 'btn-primary-blue';
        btnHist.className = 'btn-secondary-dark';
    }
    document.getElementById('modalParadasLogistica').classList.add('show');
    await window.carregarListaParadasLogistica();
};

window.fecharModalParadasLogistica = function() {
    document.getElementById('modalParadasLogistica').classList.remove('show');
};

window.carregarListaParadasLogistica = async function() {
    const tbody = document.getElementById('tbListaParadasLogistica');
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 20px;"><i class="fas fa-spinner fa-spin"></i> Buscando solicitações...</td></tr>';

    try {
        const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') ? window.currentUser.filial_id : null;
        let query = window.supabaseClient.from('manutencao_paradas_programadas').select('*');

        if (filialId !== null) query = query.eq('filial_id', filialId);

        if (window.abaParadasLogisticaAtual === 'pendentes') {
            query = query.eq('status', 'Pendente').order('data_programada', { ascending: true });
        } else {
            query = query.order('data_programada', { ascending: false }).limit(20);
        }

        const { data, error } = await query;
        if (error) throw error;

        let listaFiltrada = data || [];
        if (window.abaParadasLogisticaAtual === 'pendentes') {
            listaFiltrada = listaFiltrada.filter(p => !p.status_logistica || p.status_logistica === 'Pendente');
        } else {
            listaFiltrada = listaFiltrada.filter(p => p.status_logistica === 'Parou' || p.status_logistica === 'Não Parou' || p.status !== 'Pendente').slice(0, 10);
        }

        if (listaFiltrada.length === 0) {
            const msgVazia = window.abaParadasLogisticaAtual === 'pendentes'
                ? 'Nenhuma parada pendente de confirmação no momento.'
                : 'Nenhum registro recente no histórico.';
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color: var(--text-secondary); padding: 24px;">${msgVazia}</td></tr>`;
            return;
        }

        const unseenIds = listaFiltrada.filter(p => !p.visualizado_em && (p.status === 'Pendente')).map(p => p.id);
        const nomeUser = obterNomeUsuarioLogadoParaParadas();

        if (unseenIds.length > 0) {
            const agora = window.obterDataHoraLocalParaDB();
            listaFiltrada.forEach(p => {
                if (unseenIds.includes(p.id)) {
                    p.visualizado_por = nomeUser;
                    p.visualizado_em = agora;
                }
            });

            window.supabaseClient.from('manutencao_paradas_programadas')
                .update({ visualizado_por: nomeUser, visualizado_em: agora })
                .in('id', unseenIds)
                .then(() => window.verificarParadasPendentesLogistica());
        }

        tbody.innerHTML = listaFiltrada.map(p => {
            const dataFmt = window.formatarDataHoraCerta(p.data_programada);
            let vistoStr = p.visualizado_em
                ? `<span style="color:#10b981; font-size:0.8rem;"><i class="fas fa-check-double"></i> ${p.visualizado_por} <br><small>${window.formatarDataHoraCerta(p.visualizado_em)}</small></span>`
                : '<span style="color:#94a3b8; font-size:0.8rem;"><i class="fas fa-eye-slash"></i> Não Visto</span>';

            let acaoHtml = '';
            let statusLogHtml = '';
            const statLog = p.status_logistica || 'Pendente';

            if (statLog === 'Pendente') {
                statusLogHtml = `<span style="color: #f59e0b; font-weight:bold;">Pendente</span>`;
                acaoHtml = `
                    <div style="display:flex; gap:5px; justify-content:flex-end;">
                        <button class="btn-primary-green input-compacto" style="padding:4px 8px; font-size:0.75rem;" onclick="window.confirmarAcaoParadaLogistica(${p.id}, 'Parou')">Sim, Parou</button>
                        <button class="btn-secondary-dark input-compacto" style="padding:4px 8px; font-size:0.75rem; color:#ef4444; border-color:rgba(239,68,68,0.3);" onclick="window.confirmarAcaoParadaLogistica(${p.id}, 'Não Parou')">Não Parou</button>
                    </div>
                `;
            } else if (statLog === 'Parou') {
                statusLogHtml = `<span style="color: #10b981; font-weight:bold;"><i class="fas fa-check"></i> Parou</span><br><small style="color:var(--text-secondary); font-size:0.7rem;">Por: ${p.confirmado_por || '-'}</small>`;
            } else {
                let motivoNaoParouHtml = p.motivo_nao_parou ?
                    `<div style="margin-top: 6px; padding: 6px; background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 4px; color: #fca5a5; font-size: 0.75rem; line-height: 1.3; text-align: left; max-width: 200px;">
                        <strong>Motivo:</strong> ${p.motivo_nao_parou}
                    </div>` : '';
                statusLogHtml = `<span style="color: #ef4444; font-weight:bold;"><i class="fas fa-times"></i> Não Parou</span><br><small style="color:var(--text-secondary); font-size:0.7rem;">Por: ${p.confirmado_por || '-'}</small>${motivoNaoParouHtml}`;
            }

            let statusOfiHtml = p.status === 'Pendente' ? `<span style="color:#f59e0b;">Aguardando...</span>` : `<span style="color:#10b981;">${p.status}</span>`;

            return `
            <tr style="background: rgba(0,0,0,0.2);">
                <td style="font-weight: 900; color: #fff; font-size: 1rem;">${p.placa}</td>
                <td style="color: var(--ccol-blue-bright); font-weight: bold; font-size: 0.85rem;"><i class="fas fa-clock"></i> ${dataFmt}</td>
                <td style="color: var(--text-secondary); font-size: 0.85rem;">${p.motivo}</td>
                <td style="font-size: 0.85rem;">${statusOfiHtml}</td>
                <td>${vistoStr}</td>
                <td>${statusLogHtml}</td>
                <td style="text-align: right;">${acaoHtml}</td>
            </tr>
            `;
        }).join('');
    } catch(e) {
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color: #ef4444; padding: 20px;">Erro ao carregar solicitações.</td></tr>';
    }
};

window.confirmarAcaoParadaLogistica = async function(id, acao) {
    let motivoNaoParou = null;

    if (typeof Swal !== 'undefined') {
        if (acao === 'Não Parou') {
            const { value: motivo, isConfirmed } = await Swal.fire({
                title: 'Registrar "Não Parou"',
                input: 'textarea',
                inputLabel: 'Informe o motivo obrigatório:',
                inputPlaceholder: 'Ex: Veículo em viagem crítica na fazenda...',
                showCancelButton: true,
                confirmButtonText: 'Confirmar',
                cancelButtonText: 'Cancelar',
                confirmButtonColor: '#ef4444',
                background: '#1e293b',
                color: '#fff',
                inputValidator: (value) => {
                    if (!value || !value.trim()) return 'É obrigatório informar o motivo!';
                },
                didOpen: () => {
                    const c = document.querySelector('.swal2-container');
                    if (c) c.style.zIndex = '99999';
                }
            });
            if (!isConfirmed) return;
            motivoNaoParou = motivo.trim();
        } else {
            const res = await Swal.fire({
                icon: 'question',
                title: 'Confirmar Parada',
                text: `Confirma registrar que o veículo "${acao}"?`,
                showCancelButton: true,
                confirmButtonText: 'Sim, confirmar',
                cancelButtonText: 'Cancelar',
                confirmButtonColor: '#10b981',
                background: '#1e293b',
                color: '#fff',
                didOpen: () => {
                    const c = document.querySelector('.swal2-container');
                    if (c) c.style.zIndex = '99999';
                }
            });
            if (!res.isConfirmed) return;
        }
    } else {
        if (acao === 'Não Parou') {
            motivoNaoParou = prompt('Informe o motivo obrigatório de não ter parado:');
            if (!motivoNaoParou || !motivoNaoParou.trim()) return;
            motivoNaoParou = motivoNaoParou.trim();
        } else {
            if (!confirm(`Confirma registrar que o veículo "${acao}"?`)) return;
        }
    }

    try {
        const nomeUser = obterNomeUsuarioLogadoParaParadas();
        const agora = window.obterDataHoraLocalParaDB();

        let payload = {
            status_logistica: acao,
            confirmado_por: nomeUser,
            confirmado_em: agora
        };

        if (motivoNaoParou) payload.motivo_nao_parou = motivoNaoParou;

        await window.supabaseClient.from('manutencao_paradas_programadas').update(payload).eq('id', id);

        await window.carregarListaParadasLogistica();
        await window.carregarAusenciasGlobais();
        window.renderizarEscala(true);
        window.notificarEscala('success', 'Status da parada atualizado!', '', true);
    } catch(e) {
        window.notificarEscala('error', 'Erro', 'Erro ao confirmar ação.');
    }
};

// ==================== BUSCA E EDIÇÃO MANUAL NA GRADE ====================
window.limparDestaqueMotorista = function() {
    const linhas = document.querySelectorAll('#escalaContainer tbody tr');
    linhas.forEach(tr => {
        Array.from(tr.children).forEach(td => {
            td.style.removeProperty('background-color');
            const select = td.querySelector('select');
            if (select) select.style.removeProperty('color');
        });
    });
};

window.limparBuscaMotorista = function() {
    const selectBusca = document.getElementById('buscaMotoristaEscala');
    if (selectBusca) selectBusca.value = '';
    window.limparDestaqueMotorista();
};

window.buscarMotoristaEscala = function() {
    const selectBusca = document.getElementById('buscaMotoristaEscala');
    if (!selectBusca) return;

    const termo = selectBusca.value.trim().toLowerCase();
    window.limparDestaqueMotorista();
    if (termo === '') return;

    let encontrou = false;
    document.querySelectorAll('#escalaContainer tbody tr').forEach(tr => {
        const tdNome = tr.querySelector('.td-name');
        if (tdNome && tdNome.textContent.toLowerCase().includes(termo)) {
            Array.from(tr.children).forEach(td => {
                td.style.setProperty('background-color', 'rgba(253, 224, 71, 0.8)', 'important');
                const select = td.querySelector('select');
                if (select) select.style.setProperty('color', '#000', 'important');
            });
            if (!encontrou) {
                tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
                encontrou = true;
            }
        }
    });
};

window.handleEscalaChange = async function(e) {
    const select = e.target;
    const motoristaIdStr = String(select.dataset.motorista);
    const data = select.dataset.data;
    const novoCaminhao = select.value;

    const m = motoristas.find(mot => String(mot.id) === motoristaIdStr);
    if (!m) return;

    const ausenciaDia = window.getAusenciaNoDia(m.id, data);
    if (ausenciaDia === 'PENDENTE RH') {
        window.notificarEscala('error', 'Retorno Pendente de RH', `<b>${m.nome}</b> possui atestado superior a 7 dias e só pode ser escalado após liberação no menu RH > Absenteísmo.`);
        window.renderizarEscala(true);
        return;
    }

    const idExcecao = String(`${m.id}_${data}`);

    if (novoCaminhao === 'AUTO') {
        try {
            await db.deleteEscalaDia(idExcecao);
            if (typeof escalas !== 'undefined' && escalas[m.id]) {
                delete escalas[m.id][data];
            }
            window.notificarEscala('success', 'Voltou para Automático', '', true);
            window.renderizarEscala(true);
        } catch (err) { console.error(err); }
        return;
    }

    if (novoCaminhao !== 'F') {
        const diasSeguidos = window.calcularDiasConsecutivos(m.id, data);
        if (diasSeguidos >= 6) {
            window.notificarEscala(
                'warning',
                'Alerta de Fadiga (Limite Excedido)',
                `Operação bloqueada! Ao escalar <b>${m.nome}</b> no dia <b>${data.split('-').reverse().join('/')}</b>, ele completará <b>${diasSeguidos} dias seguidos</b> de trabalho.<br><br>O limite máximo permitido é de 5 dias consecutivos.`
            );
            window.renderizarEscala(true);
            return;
        }
    }

    try {
        await db.upsertEscala({
            id: idExcecao,
            motorista_id: String(m.id),
            data: data,
            turno: m.turno,
            caminhao: novoCaminhao,
            status: 'manual'
        });

        if (typeof escalas === 'undefined') window.escalas = {};
        if (!escalas[m.id]) escalas[m.id] = {};
        escalas[m.id][data] = { turno: m.turno, caminhao: novoCaminhao, status: 'manual' };

        window.renderizarEscala(true);
        if (typeof atualizarStats === 'function') atualizarStats();
    } catch (error) {
        console.error(error);
        window.renderizarEscala(true);
    }
};

// ==================== EXPORTAÇÃO EXCEL (.XLSX) ESTILIZADA COM ABA DE RESUMO ====================
window.garantirExcelJS = function() {
    return new Promise((resolve, reject) => {
        if (typeof ExcelJS !== 'undefined') return resolve(ExcelJS);
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
        script.onload = () => resolve(window.ExcelJS);
        script.onerror = () => reject(new Error('Falha ao carregar biblioteca ExcelJS.'));
        document.head.appendChild(script);
    });
};

window.exportarEscalaMensalExcel = async function() {
    const btn = document.getElementById('btnExportarExcel');
    const txtOri = btn ? btn.innerHTML : '';
    if (btn) {
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Gerando...';
        btn.disabled = true;
    }

    try {
        await window.garantirExcelJS();
        await window.carregarAusenciasGlobais();

        const inputData = document.getElementById('dataInicioEscala');
        let dataBase = inputData && inputData.value ? new Date(inputData.value + 'T00:00:00') : new Date();
        const ano = dataBase.getFullYear();
        const mes = dataBase.getMonth();
        const diasNoMes = new Date(ano, mes + 1, 0).getDate();
        const mesStr = String(mes + 1).padStart(2, '0');

        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'SGC - Serrana Florestal';
        workbook.created = new Date();

        const wsEscala = workbook.addWorksheet(`Escala_${mesStr}_${ano}`, {
            views: [{ state: 'frozen', xSplit: 6, ySplit: 2 }]
        });
        const wsResumo = workbook.addWorksheet(`Resumo_${mesStr}_${ano}`, {
            views: [{ state: 'frozen', xSplit: 0, ySplit: 2 }]
        });

        const bordaFina = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
        };

        const totalColunasEscala = 6 + diasNoMes;
        wsEscala.mergeCells(1, 1, 1, totalColunasEscala);
        const tituloEscala = wsEscala.getCell(1, 1);
        tituloEscala.value = `SERRANA FLORESTAL — ESCALA OPERACIONAL MENSAL (${mesStr}/${ano})`;
        tituloEscala.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
        tituloEscala.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
        tituloEscala.alignment = { vertical: 'middle', horizontal: 'center' };
        wsEscala.getRow(1).height = 28;

        const cabecalho = ['Horário', 'Conjunto', 'FROTA/Placa', 'EQUIPE', 'Posição', 'Colaborador'];
        for (let dia = 1; dia <= diasNoMes; dia++) {
            cabecalho.push(`${String(dia).padStart(2, '0')}/${mesStr}`);
        }

        const headerRow = wsEscala.addRow(cabecalho);
        headerRow.height = 22;
        headerRow.eachCell(cell => {
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
            cell.border = bordaFina;
        });

        // Cabeçalho Aba Resumo
        wsResumo.mergeCells(1, 1, 1, 9);
        const tituloResumo = wsResumo.getCell(1, 1);
        tituloResumo.value = `RESUMO MENSAL DE ESCALA E ABSENTEÍSMO (${mesStr}/${ano})`;
        tituloResumo.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
        tituloResumo.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
        tituloResumo.alignment = { vertical: 'middle', horizontal: 'center' };
        wsResumo.getRow(1).height = 28;

        const headerResumo = wsResumo.addRow(['Conjunto', 'Equipe', 'Colaborador', 'Dias Trabalhados', 'Folgas', 'Extras (BH)', 'Faltas', 'Atestados', 'Total Dias']);
        headerResumo.height = 22;
        headerResumo.eachCell(cell => {
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
            cell.border = bordaFina;
        });

        let mOrdenados = [...motoristas].sort((a, b) => {
            const conjA = !window.isMotoristaSemFrota(a) ? Number(a.conjuntoId) : 999999;
            const conjB = !window.isMotoristaSemFrota(b) ? Number(b.conjuntoId) : 999999;
            return conjA - conjB || window.pesoEquipe(window.getEq(a)) - window.pesoEquipe(window.getEq(b));
        });

        let somaTrab = 0, somaFolga = 0, somaExtra = 0, somaFalta = 0, somaAtestado = 0;

        mOrdenados.forEach(m => {
            let eq = window.getEq(m);
            let posStr = '-';
            let goStr = '-';
            let nomeConjunto = !window.isMotoristaSemFrota(m) ? `Conjunto ${String(m.conjuntoId).padStart(2, '0')}` : 'S/F';

            if (typeof conjuntos !== 'undefined') {
                const conj = conjuntos.find(c => String(c.id) === String(m.conjuntoId));
                if (conj && conj.caminhoes && conj.caminhoes.length > 0) {
                    let cam1 = conj.caminhoes[0];
                    let cam2 = conj.caminhoes.length > 1 ? conj.caminhoes[1] : cam1;
                    let getCamId = (cam) => (typeof cam === 'string') ? cam : (cam.frota || cam.go || cam.placa || '-');
                    let go1 = getCamId(cam1);
                    let go2 = getCamId(cam2);

                    if (eq === 'A' || eq === 'D') goStr = go1;
                    else if (eq === 'B' || eq === 'E') goStr = go2;
                    else if (eq === 'C' || eq === 'F') goStr = (go1 !== '-' && go2 !== '-' && go1 !== go2) ? `${go1} / ${go2}` : go1;
                }
            }

            if (eq === 'A' || eq === 'D') posStr = 'FROTA 1';
            else if (eq === 'B' || eq === 'E') posStr = 'FROTA 2';
            else if (eq === 'C' || eq === 'F') posStr = 'FOLGUISTA';

            let excelTurno = m.turno || '-';
            if (m.turno && m.turno !== '-') {
                let cMatch = window.getCiclos().find(c => c.dbValue === m.turno);
                if (cMatch) {
                    excelTurno = (['A', 'B', 'C'].includes(eq)) ? cMatch.labelDia : cMatch.labelNoite;
                }
            }

            const rowValues = [excelTurno, nomeConjunto, goStr, eq !== '-' ? eq : '-', posStr, m.nome];
            const estilosDias = [];

            let cntTrab = 0, cntFolga = 0, cntExtra = 0, cntFalta = 0, cntAtestado = 0;

            for (let dia = 1; dia <= diasNoMes; dia++) {
                const dataAtualStr = `${ano}-${mesStr}-${String(dia).padStart(2, '0')}`;
                const ausencia = window.getAusenciaNoDia(m.id, dataAtualStr);
                const isExtra = window.bancoHorasGlobais.some(bh => String(bh.motorista_id) === String(m.id) && bh.data_extra === dataAtualStr);

                if (ausencia) {
                    rowValues.push(ausencia);
                    if (ausencia === 'FALTA') {
                        cntFalta++;
                        estilosDias.push({ bg: 'FFFCA5A5', fg: 'FF7F1D1D' });
                    } else if (ausencia === 'PENDENTE RH') {
                        cntAtestado++;
                        estilosDias.push({ bg: 'FFFECACA', fg: 'FF991B1B' });
                    } else {
                        cntAtestado++;
                        estilosDias.push({ bg: 'FFFDE047', fg: 'FF713F12' });
                    }
                } else {
                    const escalaDia = window.getEscalaDiaComputada(m, dataAtualStr);
                    if (escalaDia.caminhao === 'F') {
                        cntFolga++;
                        rowValues.push('F');
                        estilosDias.push({ bg: 'FFFED7AA', fg: 'FF9A3412' });
                    } else {
                        cntTrab++;
                        let valTxt = escalaDia.caminhao;
                        if (isExtra) {
                            cntExtra++;
                            valTxt += ' (BH)';
                            estilosDias.push({ bg: 'FFA7F3D0', fg: 'FF065F46' });
                        } else {
                            estilosDias.push({ bg: 'FFBFDBFE', fg: 'FF1E3A8A' });
                        }
                        rowValues.push(valTxt);
                    }
                }
            }

            const rowEsc = wsEscala.addRow(rowValues);
            rowEsc.height = 19;
            rowEsc.eachCell((cell, colNumber) => {
                cell.border = bordaFina;
                cell.font = { name: 'Calibri', size: 10 };
                cell.alignment = { vertical: 'middle', horizontal: colNumber === 6 ? 'left' : 'center' };
                if (colNumber === 6) cell.font = { name: 'Calibri', size: 10, bold: true };
                if (colNumber > 6) {
                    const est = estilosDias[colNumber - 7];
                    if (est) {
                        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: est.bg } };
                        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: est.fg } };
                    }
                }
            });

            somaTrab += cntTrab;
            somaFolga += cntFolga;
            somaExtra += cntExtra;
            somaFalta += cntFalta;
            somaAtestado += cntAtestado;

            const rowRes = wsResumo.addRow([nomeConjunto, eq, m.nome, cntTrab, cntFolga, cntExtra, cntFalta, cntAtestado, diasNoMes]);
            rowRes.height = 19;
            rowRes.eachCell((cell, colNumber) => {
                cell.border = bordaFina;
                cell.font = { name: 'Calibri', size: 10 };
                cell.alignment = { vertical: 'middle', horizontal: colNumber === 3 ? 'left' : 'center' };
                if (colNumber === 3) cell.font = { name: 'Calibri', size: 10, bold: true };
            });
        });

        const totalRow = wsResumo.addRow(['TOTAL GERAL', '-', `${mOrdenados.length} Motoristas`, somaTrab, somaFolga, somaExtra, somaFalta, somaAtestado, mOrdenados.length * diasNoMes]);
        totalRow.height = 22;
        totalRow.eachCell((cell, colNumber) => {
            cell.border = bordaFina;
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
            cell.alignment = { vertical: 'middle', horizontal: colNumber === 3 ? 'left' : 'center' };
        });

        wsEscala.columns = [
            { width: 16 }, { width: 14 }, { width: 15 }, { width: 8 }, { width: 12 }, { width: 32 },
            ...Array.from({ length: diasNoMes }, () => ({ width: 11 }))
        ];
        wsResumo.columns = [
            { width: 15 }, { width: 9 }, { width: 34 }, { width: 17 }, { width: 12 }, { width: 13 }, { width: 11 }, { width: 13 }, { width: 12 }
        ];

        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `Escala_Mensal_${mesStr}_${ano}.xlsx`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        window.notificarEscala('success', 'Excel (.xlsx) estilizado gerado!', 'Planilha com Escala + Resumo Mensal pronta.', true);
    } catch (e) {
        console.error(e);
        window.notificarEscala('error', 'Erro na exportação', 'Não foi possível gerar o arquivo Excel.');
    } finally {
        if (btn) {
            btn.innerHTML = txtOri;
            btn.disabled = false;
        }
    }
};

// ==================== IMPRESSÕES ====================
window.abrirModalImpressao = function() {
    const hojeData = new Date();
    document.getElementById('printData').value = `${hojeData.getFullYear()}-${String(hojeData.getMonth() + 1).padStart(2, '0')}-${String(hojeData.getDate()).padStart(2, '0')}`;
    document.getElementById('modalImpressaoDiaria').classList.add('show');
};

window.fecharModalImpressao = function() { document.getElementById('modalImpressaoDiaria').classList.remove('show'); };

window.imprimirRelatorioEscalaSemanal = function() {
    if (!window.currentDatas || window.currentDatas.length === 0) {
        window.notificarEscala('warning', 'Atenção', 'Nenhuma semana renderizada. Selecione a data no painel primeiro.');
        return;
    }

    const filtroSelectEl = document.getElementById('filtroConjuntoEscala');
    const filtroSelec = filtroSelectEl ? filtroSelectEl.value : 'todos';
    let conjuntosRender = filtroSelec !== 'todos' ? conjuntos.filter(c => String(c.id) === String(filtroSelec)) : [...conjuntos];

    if (conjuntosRender.length === 0) {
        window.notificarEscala('warning', 'Atenção', 'Nenhum dado para imprimir.');
        return;
    }

    let html = `
    <html>
    <head>
        <title>Escala Semanal 4x2</title>
        <style>
            @page { size: A4 landscape; margin: 10mm; }
            body { font-family: Arial, sans-serif; margin: 0; color: #000; font-size: 11px; }
            .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 5px; margin-bottom: 15px; }
            h1 { margin: 0; font-size: 18px; text-transform: uppercase; }
            .trinca-box { margin-bottom: 15px; border: 2px solid #000; display: flex; break-inside: avoid; flex-direction: column; }
            .trinca-num { background: #eee; border-bottom: 2px solid #000; font-weight: bold; font-size: 14px; padding: 5px 10px; }
            table { width: 100%; border-collapse: collapse; text-align: center; }
            th, td { border: 1px solid #000; padding: 4px; font-size: 10px; }
            th { background-color: #d1d5db; }
            .dia-bg { background-color: #fef9c3; }
            .noite-bg { background-color: #dbeafe; }
            .trab { background-color: #d4edda; font-weight: bold; color: #000; }
            .folga { background-color: #f8d7da; color: #721c24; font-weight: bold; }
        </style>
    </head>
    <body>
        <div class="header">
            <h1>Serrana Florestal - Escala Automática</h1>
            <p><strong>Semana Iniciada em: ${window.currentDatas[0].diaNum}</strong></p>
        </div>
    `;

    conjuntosRender.forEach(conj => {
        let motoristasDoConjunto = motoristas.filter(m => String(m.conjuntoId) === String(conj.id));
        if (motoristasDoConjunto.length === 0) return;

        let gDia = motoristasDoConjunto.filter(m => ['A', 'B', 'C'].includes(window.getEq(m))).sort((a,b) => window.pesoEquipe(window.getEq(a)) - window.pesoEquipe(window.getEq(b)));
        let gNoite = motoristasDoConjunto.filter(m => ['D', 'E', 'F'].includes(window.getEq(m))).sort((a,b) => window.pesoEquipe(window.getEq(a)) - window.pesoEquipe(window.getEq(b)));

        const renderTable = (grupo, titulo, classeTr) => {
            if (grupo.length === 0) return '';
            let tHtml = `<tr><td colspan="12" style="background: #e5e7eb; font-weight: bold; text-align: left; padding-left: 10px; font-size: 12px;">${titulo}</td></tr>`;

            grupo.forEach(m => {
                let eq = window.getEq(m);
                let goStr = '-', posStr = '-';

                if (conj.caminhoes && conj.caminhoes.length > 0) {
                    let cam1 = conj.caminhoes[0];
                    let cam2 = conj.caminhoes.length > 1 ? conj.caminhoes[1] : cam1;
                    let go1 = cam1.frota || cam1.go || '-', go2 = cam2.frota || cam2.go || '-';
                    if (eq === 'A' || eq === 'D') { goStr = go1; posStr = 'FROTA 1'; }
                    else if (eq === 'B' || eq === 'E') { goStr = go2; posStr = 'FROTA 2'; }
                    else { goStr = (go1!=='-' && go2!=='-' && go1!==go2)?`${go1}/${go2}`:go1; posStr = 'FOLGUISTA'; }
                }

                let printTurno = m.turno || '-';
                if (m.turno && m.turno !== '-') {
                    let cMatch = window.getCiclos().find(c => c.dbValue === m.turno);
                    if (cMatch) {
                        printTurno = (['A','B','C'].includes(eq)) ? cMatch.labelDia : cMatch.labelNoite;
                    }
                }

                tHtml += `<tr class="${classeTr}"><td>${printTurno}</td><td>${goStr}</td><td>${eq}</td><td>${posStr}</td><td style="text-align:left;"><b>${m.nome}</b></td>`;

                window.currentDatas.forEach(d => {
                    const ausencia = window.getAusenciaNoDia(m.id, d.dateKey);
                    let valorExibicao = '';
                    let cellClass = '';

                    if (ausencia) {
                        valorExibicao = ausencia;
                        cellClass = 'folga';
                    } else {
                        const esc = window.getEscalaDiaComputada(m, d.dateKey);
                        const isF = esc.caminhao === 'F';
                        valorExibicao = isF ? 'F' : esc.caminhao;
                        cellClass = isF ? 'folga' : 'trab';

                        if (esc.turnoDinamico && esc.turnoDinamico !== '-') {
                            valorExibicao += `<br><span style="font-size:8px;">${esc.turnoDinamico}</span>`;
                        }
                    }

                    tHtml += `<td class="${cellClass}">${valorExibicao}</td>`;
                });
                tHtml += `</tr>`;
            });
            return tHtml;
        };

        html += `<div class="trinca-box"><div class="trinca-num">CONJUNTO ${String(conj.id).padStart(2, '0')}</div>`;
        html += `<table><thead><tr><th style="width:11%;">HORÁRIO</th><th style="width:11%;">FROTA/PLACA</th><th style="width:5%;">EQ</th><th style="width:11%;">POSIÇÃO</th><th style="text-align:left;">COLABORADOR</th>${window.currentDatas.map(d => `<th style="width:8%;">${d.diaTexto}<br>${d.diaNum}</th>`).join('')}</tr></thead><tbody>`;
        html += renderTable(gDia, 'EQUIPES A, B, C (DIA NA REF)', 'dia-bg');
        html += renderTable(gNoite, 'EQUIPES D, E, F (NOITE NA REF)', 'noite-bg');
        html += `</tbody></table></div>`;
    });

    html += `<script>window.print();</script></body></html>`;
    const w = window.open('', '', 'width=1200,height=800');
    w.document.write(html);
    w.document.close();
};

window.gerarRelatorioImpressao = async function() {
    const dataStr = document.getElementById('printData').value;
    const turnoFiltro = document.getElementById('printTurno').value;

    if (!dataStr) {
        window.notificarEscala('warning', 'Atenção', 'Selecione uma data para impressão.');
        return;
    }

    await window.carregarAusenciasGlobais();

    const partesData = dataStr.split('-');
    const dataFormatada = `${partesData[2]}/${partesData[1]}/${partesData[0]}`;

    let html = `
    <html>
    <head>
        <title>Escala Diária - ${dataFormatada}</title>
        <style>
            @page { size: A4 portrait; margin: 15mm; }
            body { font-family: Arial, sans-serif; margin: 0; color: #000; font-size: 12px; }
            .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 20px; }
            h1 { margin: 0; font-size: 20px; text-transform: uppercase; }
            table { width: 100%; border-collapse: collapse; text-align: center; margin-bottom: 20px; }
            th, td { border: 1px solid #000; padding: 6px; font-size: 11px; }
            th { background-color: #d1d5db; text-transform: uppercase; }
            .trab { background-color: #d4edda; font-weight: bold; }
            .vazio-row { background-color: #fee2e2; color: #ef4444; }
            .vazio-cell { background-color: #fca5a5; font-weight: bold; color: #7f1d1d;}
            .section-title { font-size: 14px; font-weight: bold; margin-bottom: 10px; background: #eee; padding: 5px; border: 1px solid #000; }
        </style>
    </head>
    <body>
        <div class="header">
            <h1>Serrana Florestal - Escala Diária</h1>
            <p><strong>Data: ${dataFormatada} | Turno: ${turnoFiltro}</strong></p>
        </div>
    `;

    const motoristasOrd = [...motoristas];
    let motoristasFiltrados = motoristasOrd;

    if (turnoFiltro === 'Dia') {
        motoristasFiltrados = motoristasOrd.filter(m => ['A', 'B', 'C'].includes(window.getEq(m)));
    } else if (turnoFiltro === 'Noite') {
        motoristasFiltrados = motoristasOrd.filter(m => ['D', 'E', 'F'].includes(window.getEq(m)));
    }

    const trabs = [];
    const caminhoesOcupados = [];

    motoristasFiltrados.forEach(m => {
        const eq = window.getEq(m);
        const ausencia = window.getAusenciaNoDia(m.id, dataStr);
        const escala = window.getEscalaDiaComputada(m, dataStr);
        const trinca = !window.isMotoristaSemFrota(m) ? String(m.conjuntoId).padStart(2, '0') : 'S/F';

        let relTurno = m.turno || '-';
        if (escala.turnoDinamico && escala.turnoDinamico !== '-' && escala.turnoDinamico !== m.turno) {
            relTurno = escala.turnoDinamico;
        } else if (m.turno && m.turno !== '-') {
            let cMatch = window.getCiclos().find(c => c.dbValue === m.turno);
            if (cMatch) {
                relTurno = (['A','B','C'].includes(eq)) ? cMatch.labelDia : cMatch.labelNoite;
            }
        }

        if (ausencia) {
            trabs.push({ nome: m.nome, trinca: trinca, eq: eq, turno: relTurno, caminhao: ausencia });
        } else if (escala.caminhao !== 'F') {
            trabs.push({ nome: m.nome, trinca: trinca, eq: eq, turno: relTurno, caminhao: escala.caminhao });
            if (escala.caminhao !== 'T' && escala.caminhao !== 'TRAB') caminhoesOcupados.push(escala.caminhao);
        }
    });

    conjuntos.forEach(conj => {
        if (conj.caminhoes) {
            conj.caminhoes.forEach(cam => {
                const placa = typeof cam === 'string' ? cam : cam.placa;
                if (!caminhoesOcupados.includes(placa)) {
                    trabs.push({ nome: '', trinca: String(conj.id).padStart(2, '0'), eq: '-', turno: '-', caminhao: placa });
                }
            });
        }
    });

    trabs.sort((a, b) => {
        const turnoA = a.turno !== '-' && a.turno ? a.turno : '99:99';
        const turnoB = b.turno !== '-' && b.turno ? b.turno : '99:99';
        if (turnoA !== turnoB) return turnoA.localeCompare(turnoB);
        const trincaA = a.trinca === 'S/F' ? 9999 : Number(a.trinca);
        const trincaB = b.trinca === 'S/F' ? 9999 : Number(b.trinca);
        if (trincaA !== trincaB) return trincaA - trincaB;
        if (a.caminhao !== b.caminhao) return a.caminhao.localeCompare(b.caminhao);
        return 0;
    });

    const renderTabela = (lista, titulo) => {
        if (lista.length === 0) return '<p style="text-align:center;">Nenhum registro para exibir.</p>';
        let tHtml = `<div class="section-title">${titulo} (${lista.length} registros)</div>`;
        tHtml += `<table><thead><tr><th style="width: 14%">HORÁRIO</th><th style="width: 10%">CONJUNTO</th><th style="width: 38%">MOTORISTA</th><th style="width: 10%">EQUIPE</th><th style="width: 28%">STATUS / CAMINHÃO</th></tr></thead><tbody>`;
        lista.forEach(l => {
            const isVazio = l.nome === '';
            const statusStr = (l.caminhao === 'T' || l.caminhao === 'TRAB') ? 'TRABALHO (SEM CAMINHÃO)' : l.caminhao;
            tHtml += `<tr class="${isVazio ? 'vazio-row' : ''}">
                <td style="font-weight:bold;">${l.turno === '99:99' ? '-' : l.turno}</td>
                <td>${l.trinca}</td>
                <td style="text-align:left; font-weight:bold;">${isVazio ? 'SEM MOTORISTA' : l.nome}</td>
                <td>${l.eq}</td>
                <td class="${isVazio ? 'vazio-cell' : 'trab'}">${statusStr}</td>
            </tr>`;
        });
        tHtml += `</tbody></table>`;
        return tHtml;
    };

    html += renderTabela(trabs, 'RELATÓRIO GERAL (ESCALADOS E CAMINHÕES DISPONÍVEIS)');
    html += `<div style="margin-top: 30px; text-align: center; font-size: 10px; color: #555;">Relatório gerado pelo sistema CCOL em ${new Date().toLocaleString('pt-BR')}</div>
        <script>window.onload = function() { window.print(); }</script></body></html>`;

    const w = window.open('', '', 'width=900,height=700');
    w.document.write(html);
    w.document.close();
    window.fecharModalImpressao();
};

// ==================== MODAIS RH E BANCO DE HORAS ====================
window.abrirModalFaltaLogistica = async function() {
    if (!window.listaParaSelectColaboradores || window.listaParaSelectColaboradores.length === 0) {
        if (typeof window.carregarListaBaseColaboradores === 'function') {
            const btn = document.getElementById('btnLancarFaltaLogistica');
            const originalHtml = btn.innerHTML;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Aguarde...';
            await window.carregarListaBaseColaboradores();
            btn.innerHTML = originalHtml;
        }
    }

    if (typeof window.abrirModalAbsenteismo === 'function') {
        window.abrirModalAbsenteismo('FALTA');
    } else {
        window.notificarEscala('error', 'Erro', 'O módulo de Absenteísmo (RH) não está carregado no sistema.');
    }
};

window.abrirModalAtestadoLogistica = async function() {
    if (!window.listaParaSelectColaboradores || window.listaParaSelectColaboradores.length === 0) {
        if (typeof window.carregarListaBaseColaboradores === 'function') {
            const btn = document.getElementById('btnLancarAtestadoLogistica');
            const originalHtml = btn.innerHTML;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Aguarde...';
            await window.carregarListaBaseColaboradores();
            btn.innerHTML = originalHtml;
        }
    }

    if (typeof window.abrirModalAbsenteismo === 'function') {
        window.abrirModalAbsenteismo('ATESTADO');
    } else {
        window.notificarEscala('error', 'Erro', 'O módulo de Absenteísmo (RH) não está carregado no sistema.');
    }
};

window.abrirModalBancoHoras = function() {
    document.getElementById('bhData').value = '';
    document.getElementById('bhMotorista').innerHTML = '<option value="">Selecione uma data primeiro...</option>';
    document.getElementById('bhCaminhao').innerHTML = '<option value="">Selecione uma data primeiro...</option>';

    let htmlTurnos = '<option value="">Selecione o Turno...</option>';
    window.getCiclos().forEach(c => {
        htmlTurnos += `<option value="${c.dbValue}" style="background-color: #1e293b; color: #ffffff;">${c.labelDia} / ${c.labelNoite}</option>`;
    });
    document.getElementById('bhTurno').innerHTML = htmlTurnos;

    document.getElementById('modalBancoHoras').classList.add('show');
};

window.fecharModalBancoHoras = function() {
    document.getElementById('modalBancoHoras').classList.remove('show');
};

window.carregarDadosBancoHoras = async function() {
    const dataStr = document.getElementById('bhData').value;
    const selMotorista = document.getElementById('bhMotorista');
    const selCaminhao = document.getElementById('bhCaminhao');

    if (!dataStr) {
        selMotorista.innerHTML = '<option value="">Selecione uma data primeiro...</option>';
        selCaminhao.innerHTML = '<option value="">Selecione uma data primeiro...</option>';
        return;
    }

    selCaminhao.innerHTML = '<option value="">Carregando veículos...</option>';

    let htmlMot = '<option value="" style="background-color: #1e293b; color: #ffffff;">Selecione o motorista de folga...</option>';
    let htmlCam = '<option value="" style="background-color: #1e293b; color: #ffffff;">Selecione o veículo...</option>';

    const disponiveis = window.obterMotoristasDisponiveisNoDia(dataStr);
    disponiveis.forEach(m => {
        if (m.apto) {
            htmlMot += `<option value="${m.id}" style="background-color: #1e293b; color: #6ee7b7;">✅ ${m.nome} (Folga • ${m.extrasMes} extra(s) no mês)</option>`;
        } else {
            htmlMot += `<option value="${m.id}" disabled style="background-color: #1e293b; color: #f87171;">⚠️ ${m.nome} (Bloqueado: ${m.diasSeguidos} dias seguidos)</option>`;
        }
    });
    selMotorista.innerHTML = htmlMot;

    try {
        let query = window.supabaseClient.from('frotas_manutencao').select('cavalo, frota, categoria').eq('status', 'Ativo');
        if (typeof window.aplicarFiltroFilial === 'function') {
            query = window.aplicarFiltroFilial(query);
        }

        const { data: frotasDB, error } = await query;
        let caminhoesOptions = [];

        if (!error && frotasDB && frotasDB.length > 0) {
            frotasDB.forEach(f => {
                if (!f.categoria || !f.categoria.toUpperCase().includes('TRITREM')) return;

                const placa = f.cavalo;
                let statusCam = 'Livre (Sem Motorista)';
                let color = '#10b981';

                let verificadores = [placa];
                if (f.frota) verificadores.push(f.frota);

                let alocacoesHoje = {};
                motoristas.forEach(m => {
                    const aus = window.getAusenciaNoDia(m.id, dataStr);
                    const esc = window.getEscalaDiaComputada(m, dataStr);
                    if (esc.caminhao !== 'F' && esc.caminhao !== 'T') {
                        if (!alocacoesHoje[esc.caminhao]) alocacoesHoje[esc.caminhao] = [];
                        alocacoesHoje[esc.caminhao].push({ motorista: m, ausencia: aus });
                    }
                });

                let ocupadoPor = [];
                let ausentes = [];

                verificadores.forEach(v => {
                    if (alocacoesHoje[v]) {
                        alocacoesHoje[v].forEach(x => {
                            if (x.ausencia) ausentes.push(x.ausencia);
                            else ocupadoPor.push(x.motorista.nome.split(' ')[0]);
                        });
                    }
                });

                if (ocupadoPor.length > 0) {
                    statusCam = `Ocupado (${ocupadoPor.join(', ')})`;
                    color = '#ef4444';
                } else if (ausentes.length > 0) {
                    statusCam = `Motorista Ausente (${ausentes.join(', ')})`;
                    color = '#f59e0b';
                }

                caminhoesOptions.push({ placa: String(placa), desc: String(placa), status: statusCam, color: color });
            });
        }

        const uniqueOptions = [];
        const mapOptions = new Map();
        for (const item of caminhoesOptions) {
            if (!mapOptions.has(item.placa)) {
                mapOptions.set(item.placa, true);
                uniqueOptions.push(item);
            }
        }

        if (uniqueOptions.length === 0) {
            htmlCam += `<option value="">Nenhum TRITREM disponível ou cadastrado.</option>`;
        } else {
            uniqueOptions.sort((a,b) => String(a.desc).localeCompare(String(b.desc))).forEach(c => {
                htmlCam += `<option value="${c.placa}" style="background-color: #1e293b; color: ${c.color}; font-weight: bold;">${c.desc} - ${c.status}</option>`;
            });
        }
    } catch(e) {
        console.error("Erro ao carregar veículos: ", e);
        htmlCam += `<option value="">Erro ao carregar veículos</option>`;
    }

    selCaminhao.innerHTML = htmlCam;
};

window.salvarBancoHoras = async function() {
    const dataStr = document.getElementById('bhData').value;
    const motId = document.getElementById('bhMotorista').value;
    const caminhao = document.getElementById('bhCaminhao').value;
    const turno = document.getElementById('bhTurno').value;

    if (!dataStr || !motId || !caminhao || !turno) {
        window.notificarEscala('warning', 'Campos obrigatórios', 'Preencha todos os campos antes de confirmar.');
        return;
    }

    const ausenciaDia = window.getAusenciaNoDia(motId, dataStr);
    if (ausenciaDia === 'PENDENTE RH') {
        window.notificarEscala('error', 'Retorno Pendente de RH', 'Este colaborador possui atestado acima de 7 dias e só pode ser convocado após liberação no menu RH > Absenteísmo.');
        return;
    }

    const consecutiveDays = window.calcularDiasConsecutivos(motId, dataStr);
    if (consecutiveDays >= 6) {
        window.notificarEscala(
            'warning',
            'Alerta de Fadiga (Limite Excedido)',
            `Operação Bloqueada! Ao alocar este motorista no dia <b>${dataStr.split('-').reverse().join('/')}</b>, ele trabalhará <b>${consecutiveDays} dias seguidos</b>.<br><br>A regra permite no máximo 5 dias de trabalho consecutivos.`
        );
        return;
    }

    const btn = document.getElementById('btnSalvarBH');
    const txtOri = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';
    btn.disabled = true;

    try {
        const idExcecao = String(`${motId}_${dataStr}`);
        await window.supabaseClient.from('escalas').upsert({
            id: idExcecao,
            motorista_id: motId,
            data: dataStr,
            turno: turno,
            caminhao: caminhao,
            status: 'manual'
        });

        if (typeof escalas === 'undefined') window.escalas = {};
        if (!escalas[motId]) escalas[motId] = {};
        escalas[motId][dataStr] = { turno: turno, caminhao: caminhao, status: 'manual' };

        let payloadBH = {
            motorista_id: motId,
            data_extra: dataStr,
            caminhao_placa: caminhao,
            turno: turno
        };
        if (typeof window.injetarFilial === 'function') payloadBH = window.injetarFilial(payloadBH);

        await window.supabaseClient.from('rh_banco_horas').insert([payloadBH]);

        if (typeof window.registrarLogAuditoria === 'function') {
            const mInfo = motoristas.find(x => String(x.id) === String(motId));
            window.registrarLogAuditoria('Logística', 'Banco de Horas', `Extra lançada p/ ${mInfo ? mInfo.nome : motId} dia ${dataStr.split('-').reverse().join('/')} (Placa ${caminhao})`, 'Alerta');
        }

        window.notificarEscala('success', 'Banco de horas (Extra) lançado!', '', true);
        window.fecharModalBancoHoras();
        window.renderizarEscala();
    } catch (e) {
        console.error(e);
        window.notificarEscala('error', 'Erro', 'Erro ao salvar banco de horas.');
    } finally {
        btn.innerHTML = txtOri;
        btn.disabled = false;
    }
};

window.excluirAbsenteismo = async function(id, anexoUrl) {
    const userRole = (typeof currentUser !== 'undefined' && currentUser) ? currentUser.role : '';
    const allowedRoles = ['RH', 'Supervisor', 'Admin', 'SuperAdmin'];

    if (!allowedRoles.includes(userRole)) {
        window.notificarEscala('error', 'Acesso Negado', 'Apenas usuários com a função RH ou Supervisor podem excluir registros de absenteísmo ou extras.');
        return;
    }

    let confirmado = false;
    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            icon: 'warning',
            title: 'Confirmar Exclusão',
            text: 'Deseja realmente excluir este lançamento? O histórico operacional e os relatórios de fechamento serão alterados.',
            showCancelButton: true,
            confirmButtonText: 'Sim, excluir',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#ef4444',
            background: '#1e293b',
            color: '#fff',
            didOpen: () => {
                const c = document.querySelector('.swal2-container');
                if (c) c.style.zIndex = '99999';
            }
        });
        confirmado = res.isConfirmed;
    } else {
        confirmado = confirm('Atenção: Deseja realmente excluir este lançamento?');
    }

    if (confirmado) {
        try {
            if (anexoUrl && anexoUrl !== 'null') {
                try {
                    const urlParts = anexoUrl.split('/');
                    const fileName = urlParts[urlParts.length - 1];
                    await window.supabaseClient.storage.from('atestados').remove([fileName]);
                } catch (errStorage) {
                    console.warn("Erro ao remover anexo do storage:", errStorage);
                }
            }

            await window.supabaseClient.from('rh_absenteismo').delete().eq('id', id);

            if (typeof window.registrarLogAuditoria === 'function') window.registrarLogAuditoria('RH', 'Absenteísmo', `Registro de ausência/falta excluído do sistema (ID ${id})`, 'Crítico');

            if (typeof window.carregarAbsenteismo === 'function') await window.carregarAbsenteismo();
            if (document.getElementById('escalaContainer')) window.renderizarEscala();
            window.notificarEscala('success', 'Registro excluído!', '', true);
        } catch (e) {
            console.error(e);
            window.notificarEscala('error', 'Erro', 'Erro ao excluir o registro do banco de dados.');
        }
    }
};

if (!window._escalaHooked) {
    const _originalSalvarAbsenteismo = window.salvarAbsenteismo;
    window.salvarAbsenteismo = async function() {
        if (typeof _originalSalvarAbsenteismo === 'function') {
            await _originalSalvarAbsenteismo();
        }
        if (typeof window.renderizarEscala === 'function' && document.getElementById('escalaContainer')) {
            window.renderizarEscala();
        }
    };
    window._escalaHooked = true;
}