// ==================== modules/logistica/escala/escala_core.js ====================

window.getEq = function(m) { return m && m.equipe ? m.equipe.trim().toUpperCase() : '-'; };

window.pesoEquipe = function(eq) {
    return {'A':1,'B':2,'C':3,'D':4,'E':5,'F':6,'G':7,'H':8,'I':9,'J':10,'K':11,'L':12,'M':13,'N':14,'O':15,'P':16,'Q':17,'R':18,'S':19,'T':20}[eq] || 99;
};

window.isFilial6Escala = function() {
    return !!(window.currentUser && String(window.currentUser.filial_id) === '6');
};

window.SISTEMA_CICLOS = [];
window.ausenciasGlobais = [];
window.feriasGlobaisEscala = [];
window.bancoHorasGlobais = [];
window.paradasProgramadasGlobais = [];
window.frotasDescobertasSemana = [];
window.filtroStatusEscalaAtual = 'todos';
window.filtroOperacaoEscalaAtual = 'todos';
window.abaParadasLogisticaAtual = 'pendentes';
window.fsmDiaSelecionado = '';
window._ctxEscalaSelecionado = null;

// Índices em memória O(1) para abertura instantânea da grade
window.__escalaCache = {
    absPorColab: {},          // colabId -> Array de ausências
    feriasPorColab: {},       // colabId -> Array de férias
    bhSet: new Set(),         // `${colabId}_${dateStr}`
    paradasMap: {},           // `${PLACA}_${dateStr}` -> parada
    pendenciaRHSet: new Set(),// colabId com atestado > 7d sem liberação
    frotaPorPlaca: {}         // PLACA_NORMALIZADA -> Nº Frota (usado na Filial 6)
};

window.obterUsuarioLogadoEscalaCCOL = function() {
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
    return 'CCOL';
};

window.normalizarPlacaEscala = function(valor) {
    return String(valor || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
};

window.formatarVeiculoEscala = function(valor, conjOpcional = null) {
    if (!valor) return valor || '';
    const txt = String(valor).trim();
    const upper = txt.toUpperCase();
    const reservados = ['F', 'T', 'TRAB', 'TRAB_DIA', 'TRAB_NOITE', 'AUTO', 'FALTA', 'ATESTADO', 'FÉRIAS', 'PENDENTE RH', '-', 'S/F', 'BLOQ'];
    if (reservados.includes(upper)) return txt;

    if (!window.isFilial6Escala()) return txt;

    const chaveLimpa = window.normalizarPlacaEscala(txt);
    const mapa = (window.__escalaCache && window.__escalaCache.frotaPorPlaca) || {};

    if (chaveLimpa && mapa[chaveLimpa]) return mapa[chaveLimpa];
    if (mapa[upper]) return mapa[upper];

    const buscarNoConjunto = (conj) => {
        if (!conj || !Array.isArray(conj.caminhoes)) return null;
        for (let i = 0; i < conj.caminhoes.length; i++) {
            const cam = conj.caminhoes[i];
            if (!cam || typeof cam === 'string') continue;
            const pCam = window.normalizarPlacaEscala(cam.placa);
            if (pCam && pCam === chaveLimpa) {
                const numFrota = String(cam.frota || '').trim();
                if (numFrota && numFrota !== '-') return numFrota;
            }
        }
        return null;
    };

    const doConjAtual = buscarNoConjunto(conjOpcional);
    if (doConjAtual) return doConjAtual;

    if (typeof conjuntos !== 'undefined' && Array.isArray(conjuntos)) {
        for (let i = 0; i < conjuntos.length; i++) {
            const achado = buscarNoConjunto(conjuntos[i]);
            if (achado) return achado;
        }
    }

    return txt;
};

window.reconstruirCacheEscalaCCOL = function() {
    const absPorColab = {};
    const pendenciaRHSet = new Set();
    (window.ausenciasGlobais || []).forEach(aus => {
        const id = String(aus.colaborador_id);
        if (!absPorColab[id]) absPorColab[id] = [];

        const iniIsoLimpo = aus.data_inicio ? String(aus.data_inicio).trim().split('T')[0] : '';
        let endIso = iniIsoLimpo;
        if (aus.tipo_registro === 'ATESTADO' && iniIsoLimpo) {
            const retIsoLimpo = aus.data_retorno ? String(aus.data_retorno).trim().split('T')[0] : '';
            if (retIsoLimpo) {
                const dt = new Date(retIsoLimpo + 'T00:00:00');
                if (!isNaN(dt.getTime())) {
                    dt.setDate(dt.getDate() - 1);
                    endIso = dt.toISOString().split('T')[0];
                }
            } else if (aus.dias_afastamento) {
                const dt = new Date(iniIsoLimpo + 'T00:00:00');
                if (!isNaN(dt.getTime())) {
                    dt.setDate(dt.getDate() + Number(aus.dias_afastamento) - 1);
                    endIso = dt.toISOString().split('T')[0];
                }
            }
            const exigeRH = aus.requer_autorizacao_rh === true || Number(aus.dias_afastamento || 0) > 7;
            if (exigeRH && aus.status_retorno_rh !== 'Autorizado') {
                pendenciaRHSet.add(id);
            }
        }
        absPorColab[id].push({ ...aus, _endIso: endIso });
    });

    const feriasPorColab = {};
    (window.feriasGlobaisEscala || []).forEach(f => {
        const id = String(f.colaborador_id);
        if (!feriasPorColab[id]) feriasPorColab[id] = [];
        feriasPorColab[id].push(f);
    });

    const bhSet = new Set();
    (window.bancoHorasGlobais || []).forEach(bh => {
        bhSet.add(`${String(bh.motorista_id)}_${bh.data_extra}`);
    });

    const paradasMap = {};
    (window.paradasProgramadasGlobais || []).forEach(p => {
        if (p.placa && p.data_programada) {
            const pData = String(p.data_programada).split('T')[0];
            paradasMap[`${String(p.placa).trim().toUpperCase()}_${pData}`] = p;
        }
    });

    const frotaPorPlacaAnterior = (window.__escalaCache && window.__escalaCache.frotaPorPlaca) ? window.__escalaCache.frotaPorPlaca : {};
    window.__escalaCache = { absPorColab, feriasPorColab, bhSet, paradasMap, pendenciaRHSet, frotaPorPlaca: frotaPorPlacaAnterior };
};

// ==================== CARREGAMENTO PARALELO (4X MAIS RÁPIDO) ====================
window.carregarAusenciasGlobais = async function() {
    const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') ? window.currentUser.filial_id : null;
    const isFilial6 = window.isFilial6Escala();

    let queryAbs = window.supabaseClient.from('rh_absenteismo')
        .select('colaborador_id, tipo_registro, data_inicio, data_retorno, dias_afastamento, requer_autorizacao_rh, status_retorno_rh');
    if (typeof window.aplicarFiltroFilial === 'function') queryAbs = window.aplicarFiltroFilial(queryAbs);

    let queryFer = window.supabaseClient.from('rh_ferias')
        .select('colaborador_id, data_inicio, data_fim, status')
        .in('status', ['Aprovada', 'Em Gozo', 'Concluída']);
    if (typeof window.aplicarFiltroFilial === 'function') queryFer = window.aplicarFiltroFilial(queryFer);

    let queryBH = window.supabaseClient.from('rh_banco_horas')
        .select('motorista_id, data_extra, caminhao_placa');
    if (typeof window.aplicarFiltroFilial === 'function') queryBH = window.aplicarFiltroFilial(queryBH);

    let queryPar = window.supabaseClient.from('manutencao_paradas_programadas')
        .select('id, placa, data_programada, motivo, status, status_logistica')
        .eq('status', 'Pendente');
    if (filialId !== null) queryPar = queryPar.eq('filial_id', filialId);

    const promessaDocsFrota = isFilial6
        ? window.supabaseClient
            .from('frotas_documentos')
            .select('placa, apelido, numero_go')
            .eq('filial_id', 6)
            .then(r => r.data || [])
            .catch(() => [])
        : Promise.resolve([]);

    const promessaFrotasLegado = isFilial6
        ? window.supabaseClient
            .from('frotas_manutencao')
            .select('cavalo, frota')
            .eq('filial_id', 6)
            .then(r => r.data || [])
            .catch(() => [])
        : Promise.resolve([]);

    const [resAbs, resFer, resBH, resPar, resDocsFrota, resFrotasLegado] = await Promise.all([
        queryAbs.then(r => r.data || []).catch(() => []),
        queryFer.then(r => r.data || []).catch(() => []),
        queryBH.then(r => r.data || []).catch(() => []),
        queryPar.then(r => r.data || []).catch(() => []),
        promessaDocsFrota,
        promessaFrotasLegado
    ]);

    window.ausenciasGlobais = resAbs;
    window.feriasGlobaisEscala = resFer;
    window.bancoHorasGlobais = resBH;
    window.paradasProgramadasGlobais = resPar.filter(p => !p.status_logistica || p.status_logistica === 'Pendente');

    window.reconstruirCacheEscalaCCOL();

    if (isFilial6) {
        const mapaFrotas = {};

        // 1. Fallback secundário: frotas_manutencao (caso algum registro antigo ainda não tenha apelido)
        (resFrotasLegado || []).forEach(f => {
            const p = window.normalizarPlacaEscala(f.cavalo);
            const num = String(f.frota || '').trim();
            if (p && num && num !== '-') {
                mapaFrotas[p] = num;
            }
        });

        // 2. Fallback de conjuntos já carregados na tela
        if (typeof conjuntos !== 'undefined' && Array.isArray(conjuntos)) {
            conjuntos.forEach(c => {
                if (!c || !Array.isArray(c.caminhoes)) return;
                c.caminhoes.forEach(cam => {
                    if (!cam || typeof cam === 'string') return;
                    const p = window.normalizarPlacaEscala(cam.placa);
                    const num = String(cam.frota || '').trim();
                    if (p && num && num !== '-') {
                        mapaFrotas[p] = num;
                    }
                });
            });
        }

        // 3. Prioridade máxima: tabela principal frotas_documentos (campo apelido = Nº Frota)
        (resDocsFrota || []).forEach(doc => {
            const p = window.normalizarPlacaEscala(doc.placa);
            const num = String(doc.apelido || '').trim();
            if (p && num && num !== '-') {
                mapaFrotas[p] = num;
            }
        });

        window.__escalaCache.frotaPorPlaca = mapaFrotas;
    } else {
        window.__escalaCache.frotaPorPlaca = {};
    }
};

// ==================== SINCRONIZAÇÃO CCOL -> RH ESCALAS (DIA INDIVIDUAL) ====================
window.sincronizarDiaCCOLParaRHEscala = async function(m, dateKey, novoCaminhao, isExtraBH = false, acao = 'CCOL_ESCALA_MANUAL', obs = '') {
    if (!window.supabaseClient || !m || !m.id || !dateKey) return;

    try {
        const filialId = m.filial_id || (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL' ? parseInt(window.currentUser.filial_id, 10) : null);
        const usuario = window.obterUsuarioLogadoEscalaCCOL();
        const agora = new Date().toISOString();
        const eq = window.getEq(m);
        const isNoite = ['D', 'E', 'F'].includes(eq);

        if (novoCaminhao === 'AUTO') {
            await window.supabaseClient
                .from('rh_escalas')
                .delete()
                .eq('colaborador_id', String(m.id))
                .eq('data', dateKey);

            await window.supabaseClient.from('rh_escalas_historico').insert([{
                filial_id: filialId,
                colaborador_id: String(m.id),
                colaborador_nome: m.nome || '',
                funcao: m.funcao || 'Motorista',
                data_escala: dateKey,
                acao: 'CCOL_VOLTAR_AUTO',
                status_anterior: 'MANUAL',
                status_novo: 'AUTOMATICO',
                observacao: obs || 'Célula restaurada para automático pela Escala Semanal (CCOL)',
                alterado_por: usuario,
                alterado_em: agora
            }]);
            return;
        }

        const isFolga = novoCaminhao === 'F';
        const statusRH = isFolga ? 'F' : (isExtraBH ? 'EX' : (isNoite ? 'N' : 'D'));
        const modelo = m.escala_trabalho || '4x2';
        const jornada = ['4x2', '4x4', '12x36'].includes(modelo) ? '12h' : '8h';

        let horario = isNoite ? '18:00-06:00' : '06:00-18:00';
        if (m.turno && m.turno !== '-') {
            const cMatch = window.getCiclos().find(c => c.dbValue === m.turno);
            if (cMatch) {
                horario = (isNoite ? cMatch.labelNoite : cMatch.labelDia).replace(/\s*às\s*/i, '-');
            } else if (m.turno.includes('-')) {
                const p = m.turno.split('-').map(x => x.trim());
                horario = isNoite ? `${p[1]}-${p[0]}` : `${p[0]}-${p[1]}`;
            }
        }

        const veicDisplay = window.formatarVeiculoEscala(novoCaminhao);
        const descObs = obs || (isFolga ? 'Folga definida pelo CCOL' : `Placa/Frota: ${veicDisplay}${isExtraBH ? ' (Extra BH)' : ''} • CCOL`);

        await window.supabaseClient.from('rh_escalas').upsert({
            filial_id: filialId,
            colaborador_id: String(m.id),
            data: dateKey,
            status: statusRH,
            jornada_horas: isFolga ? '-' : jornada,
            modelo_escala: modelo,
            turno: isFolga ? null : horario,
            observacao: descObs,
            updated_by: usuario,
            updated_at: agora
        }, { onConflict: 'colaborador_id,data' });

        await window.supabaseClient.from('rh_escalas_historico').insert([{
            filial_id: filialId,
            colaborador_id: String(m.id),
            colaborador_nome: m.nome || '',
            funcao: m.funcao || 'Motorista',
            data_escala: dateKey,
            acao: acao,
            status_anterior: null,
            status_novo: `${statusRH}${!isFolga ? ' (' + veicDisplay + ')' : ''}`,
            jornada_nova: isFolga ? '-' : jornada,
            turno_novo: isFolga ? null : horario,
            modelo_escala: modelo,
            observacao: descObs,
            alterado_por: usuario,
            alterado_em: agora
        }]);
    } catch (errSync) {
        console.warn('[CCOL -> RH Escala] Aviso na sincronização do dia:', errSync);
    }
};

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
                toast: true, position: 'top-end', icon: icone, title: titulo, text: texto || '',
                showConfirmButton: false, timer: 3000, timerProgressBar: true, background: '#1e293b', color: '#fff',
                didOpen: () => { const c = document.querySelector('.swal2-container'); if (c) c.style.zIndex = '99999'; }
            });
        } else {
            Swal.fire({
                icon: icone, title: titulo, html: texto || '',
                confirmButtonColor: icone === 'error' ? '#ef4444' : (icone === 'warning' ? '#f59e0b' : '#3b82f6'),
                background: '#1e293b', color: '#fff',
                didOpen: () => { const c = document.querySelector('.swal2-container'); if (c) c.style.zIndex = '99999'; }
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

window.getParadaNoDia = function(placa, dateStr) {
    if (!placa || placa === 'F' || placa === 'T' || placa === 'TRAB') return null;
    return window.__escalaCache.paradasMap[`${String(placa).trim().toUpperCase()}_${dateStr}`] || null;
};

window.temPendenciaRetornoRH = function(colabId) {
    return window.__escalaCache.pendenciaRHSet.has(String(colabId));
};

window.getAusenciaNoDia = function(colabId, dateStr) {
    const id = String(colabId);

    const ferias = window.__escalaCache.feriasPorColab[id];
    if (ferias) {
        for (let i = 0; i < ferias.length; i++) {
            const f = ferias[i];
            if (f.data_inicio && f.data_fim && dateStr >= f.data_inicio && dateStr <= f.data_fim) {
                return 'FÉRIAS';
            }
        }
    }

    const ausencias = window.__escalaCache.absPorColab[id];
    if (!ausencias || ausencias.length === 0) return null;

    let pendenteRH = false;
    for (let i = 0; i < ausencias.length; i++) {
        const aus = ausencias[i];
        if (aus.tipo_registro === 'ATESTADO' && aus.data_inicio) {
            if (dateStr >= aus.data_inicio && dateStr <= aus._endIso) {
                return 'ATESTADO';
            }
            const exigeRH = aus.requer_autorizacao_rh === true || Number(aus.dias_afastamento || 0) > 7;
            if (exigeRH && aus.status_retorno_rh !== 'Autorizado' && dateStr > aus._endIso) {
                pendenteRH = true;
            }
        } else if (aus.tipo_registro === 'FALTA' && dateStr === aus.data_inicio) {
            return 'FALTA';
        }
    }

    return pendenteRH ? 'PENDENTE RH' : null;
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
            if (nums && nums.length >= 2) { h1 = parseInt(nums[0]); h2 = parseInt(nums[1]); }
            else if (nums && nums.length === 1) { h1 = parseInt(nums[0]); h2 = (h1 + 12) % 24; }
        }

        let hdStr = String(h1).padStart(2, '0') + ":00";
        let hnStr = String(h2).padStart(2, '0') + ":00";

        return { dbValue: val, base: hdStr, labelDia: `${hdStr} às ${hnStr}`, labelNoite: `${hnStr} às ${hdStr}` };
    });
    return window.SISTEMA_CICLOS;
};

window.getStatusMotorista = function(m, dDate) {
    if (!m || !m.data_ancora) return 'F';
    const strAncora = m.data_ancora.split('T')[0];
    const dataAncora = new Date(strAncora + 'T00:00:00');

    const utcAncora = Date.UTC(dataAncora.getFullYear(), dataAncora.getMonth(), dataAncora.getDate());
    const utcAtual = Date.UTC(dDate.getFullYear(), dDate.getMonth(), dDate.getDate());
    const diffDays = Math.round((utcAtual - utcAncora) / (1000 * 60 * 60 * 24));
    const dow = dDate.getDay();

    const isFilial7 = (window.currentUser && String(window.currentUser.filial_id) === '7');
    const modelo = m.escala_trabalho || '4x2';

    if (isFilial7 && modelo === '4x2') {
        const ciclo12 = ((diffDays % 12) + 12) % 12;
        if (ciclo12 < 4) return 'TRAB_DIA';
        if (ciclo12 >= 4 && ciclo12 < 6) return 'F';
        if (ciclo12 >= 6 && ciclo12 < 10) return 'TRAB_NOITE';
        return 'F';
    }

    if (modelo === '4x4') return (((diffDays % 8) + 8) % 8) < 4 ? 'TRAB' : 'F';
    if (modelo === '12x36') return (((diffDays % 2) + 2) % 2) === 0 ? 'TRAB' : 'F';
    if (modelo === '5x2') return (dow === 0 || dow === 6) ? 'F' : 'TRAB';
    if (modelo === '6x1') return (dow === 0) ? 'F' : 'TRAB';
    if (modelo === '6x2') return (((diffDays % 8) + 8) % 8) < 6 ? 'TRAB' : 'F';

    return (((diffDays % 6) + 6) % 6) < 4 ? 'TRAB' : 'F';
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
        if (cicloMatch) turnoDin = (statusMot === 'TRAB_DIA') ? cicloMatch.labelDia : cicloMatch.labelNoite;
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
        statusCaminhao = (statusA === 'F') ? placa1 : ((statusB === 'F') ? placa2 : placa1);
    } else if (eq === 'F') {
        const fixoD = motoristas.find(mot => String(mot.conjuntoId) === String(motorista.conjuntoId) && window.getEq(mot) === 'D');
        const fixoE = motoristas.find(mot => String(mot.conjuntoId) === String(motorista.conjuntoId) && window.getEq(mot) === 'E');
        const statusD = fixoD ? window.getStatusMotorista(fixoD, dDate) : 'F';
        const statusE = fixoE ? window.getStatusMotorista(fixoE, dDate) : 'F';
        statusCaminhao = (statusD === 'F') ? placa1 : ((statusE === 'F') ? placa2 : placa1);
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
    if (window.getAusenciaNoDia(idMot, dStr)) return false;
    if (window.__escalaCache.bhSet.has(`${String(idMot)}_${dStr}`)) return true;
    const m = motoristas.find(x => String(x.id) === String(idMot));
    if (!m) return false;
    return window.getEscalaDiaComputada(m, dStr).caminhao !== 'F';
};

window.calcularDiasConsecutivos = function(motId, dataAlvoStr) {
    let consecutiveDays = 1;
    const dataAlvo = new Date(dataAlvoStr + 'T00:00:00');

    let currentBack = new Date(dataAlvo);
    currentBack.setDate(currentBack.getDate() - 1);
    for (let i = 0; i < 15; i++) {
        const dStr = currentBack.toISOString().split('T')[0];
        if (isWorkingDay(motId, dStr)) { consecutiveDays++; currentBack.setDate(currentBack.getDate() - 1); }
        else break;
    }

    let currentFwd = new Date(dataAlvo);
    currentFwd.setDate(currentFwd.getDate() + 1);
    for (let i = 0; i < 15; i++) {
        const dStr = currentFwd.toISOString().split('T')[0];
        if (isWorkingDay(motId, dStr)) { consecutiveDays++; currentFwd.setDate(currentFwd.getDate() + 1); }
        else break;
    }
    return consecutiveDays;
};