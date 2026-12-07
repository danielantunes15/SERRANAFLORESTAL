// ==================== modules/logistica/alocacao_frota/alocacao_frota.js ====================

// Variáveis Globais de Estado para o Modal do Pátio, Escala e Exportação
window.frotasPatio = [];
window.frentesDisponiveis = [];
window._mapaEscalaPorPlaca = {};
window._intervaloRelogioRadar = null;

window.renderizarAlocacaoFrota = async function() {
    console.log('[Módulo Logístico Unificado] Inicializado Kanban de Frotas, Radar de Escala e Recados.');
    _iniciarRelogioRadarTrocas();
    window.carregarKanbanAlocacao();
    window.carregarMuralTatico();
};

// ============================================================================
// 0. UTILITÁRIOS DE ESCALA 4x2, FROTA NOVA E RADAR DE TROCA DE TURNO
// ============================================================================
function _normalizarPlaca(placa) {
    if (!placa) return '';
    return String(placa).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

async function _carregarFrotasTatico(filialId) {
    let queryDocs = window.supabaseClient
        .from('frotas_documentos')
        .select('id, placa, apelido, tipo_veiculo, ativo, status_operacional, filial_id')
        .ilike('tipo_veiculo', '%CAVALO%');
    if (filialId) queryDocs = queryDocs.eq('filial_id', filialId);

    let queryEngates = window.supabaseClient
        .from('frota_engates')
        .select('cavalo_placa, numero_go, compartimento_1, compartimento_2, compartimento_3, status, filial_id')
        .eq('status', 'ENGATADO');
    if (filialId) queryEngates = queryEngates.eq('filial_id', filialId);

    const [resDocs, resEngates] = await Promise.all([queryDocs, queryEngates]);
    if (resDocs.error) throw resDocs.error;
    if (resEngates.error) throw resEngates.error;

    const mapaEngatesPorPlaca = {};
    (resEngates.data || []).forEach(eng => {
        const p = _normalizarPlaca(eng.cavalo_placa);
        if (p) mapaEngatesPorPlaca[p] = eng;
    });

    const frotas = [];
    (resDocs.data || []).forEach(doc => {
        if (doc.ativo === false) return;
        const stOp = String(doc.status_operacional || 'ATIVO').trim().toUpperCase();
        if (stOp === 'INATIVO') return;

        const placaNorm = _normalizarPlaca(doc.placa);
        if (!placaNorm) return;

        const eng = mapaEngatesPorPlaca[placaNorm] || null;
        frotas.push({
            id: doc.id,
            cavalo: placaNorm,
            numero_frota: doc.apelido ? String(doc.apelido).trim().toUpperCase() : '',
            go: eng && eng.numero_go ? String(eng.numero_go).trim().toUpperCase() : '',
            carreta1: eng && eng.compartimento_1 ? _normalizarPlaca(eng.compartimento_1) : '',
            carreta2: eng && eng.compartimento_2 ? _normalizarPlaca(eng.compartimento_2) : '',
            carreta3: eng && eng.compartimento_3 ? _normalizarPlaca(eng.compartimento_3) : '',
            status_operacional: stOp
        });
    });

    return frotas;
}

function _iniciarRelogioRadarTrocas() {
    const atualizar = () => {
        const el = document.getElementById('relogioRadarTrocas');
        if (!el) return;
        const agora = new Date();
        el.textContent = `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
    };
    atualizar();
    if (window._intervaloRelogioRadar) clearInterval(window._intervaloRelogioRadar);
    window._intervaloRelogioRadar = setInterval(atualizar, 30000);
}

function _abreviarNomeMotorista(nome) {
    if (!nome) return 'S/ Motorista';
    const partes = String(nome).trim().split(/\s+/).filter(Boolean);
    if (partes.length <= 2) return partes.join(' ');
    return `${partes[0]} ${partes[partes.length - 1]}`;
}

function _extrairHoraMinutos(str) {
    if (!str) return null;
    const match = String(str).match(/(\d{1,2}):(\d{2})/);
    if (match) {
        return { h: parseInt(match[1], 10), m: parseInt(match[2], 10) };
    }
    const matchNum = String(str).match(/(\d{1,2})/);
    if (matchNum) {
        return { h: parseInt(matchNum[1], 10), m: 0 };
    }
    return null;
}

function _formatarHoraHM(h, m) {
    return `${String(((h % 24) + 24) % 24).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`;
}

function _resolverHorariosTurno(dbValue) {
    if (!dbValue || dbValue === '-') return null;

    if (typeof window.getCiclos === 'function') {
        const ciclo = window.getCiclos().find(c => c.dbValue === dbValue);
        if (ciclo) {
            const hmDia = _extrairHoraMinutos(ciclo.labelDia || ciclo.base);
            const hmNoite = _extrairHoraMinutos(ciclo.labelNoite);
            if (hmDia) {
                const hNoite = hmNoite ? hmNoite.h : (hmDia.h + 12) % 24;
                const mNoite = hmNoite ? hmNoite.m : hmDia.m;
                return {
                    diaMin: hmDia.h * 60 + hmDia.m,
                    noiteMin: hNoite * 60 + mNoite,
                    labelDia: _formatarHoraHM(hmDia.h, hmDia.m),
                    labelNoite: _formatarHoraHM(hNoite, mNoite)
                };
            }
        }
    }

    const hm = _extrairHoraMinutos(dbValue);
    if (!hm) return null;
    const hDia = hm.h >= 12 ? hm.h - 12 : hm.h;
    const hNoite = (hDia + 12) % 24;
    return {
        diaMin: hDia * 60 + hm.m,
        noiteMin: hNoite * 60 + hm.m,
        labelDia: _formatarHoraHM(hDia, hm.m),
        labelNoite: _formatarHoraHM(hNoite, hm.m)
    };
}

function _motoristaTrabalhaNoDia(mot, dataRef) {
    if (!mot) return false;
    const status = String(mot.status || 'Ativo').toUpperCase();
    if (status === 'FÉRIAS' || status === 'FERIAS' || status === 'AFASTADO' || status === 'INATIVO' || status === 'DEMITIDO') {
        return false;
    }
    if (!mot.data_ancora) return true;

    const ancoraStr = String(mot.data_ancora).split('T')[0];
    const [aY, aM, aD] = ancoraStr.split('-').map(Number);
    if (!aY || !aM || !aD) return true;

    const dtAncora = new Date(aY, aM - 1, aD, 0, 0, 0, 0);
    const dtAlvo = new Date(dataRef.getFullYear(), dataRef.getMonth(), dataRef.getDate(), 0, 0, 0, 0);
    const diffDias = Math.round((dtAlvo.getTime() - dtAncora.getTime()) / 86400000);
    const posCiclo = ((diffDias % 6) + 6) % 6;
    return posCiclo < 4; // 0,1,2,3 = Trabalho | 4,5 = Folga (4x2)
}

function _selecionarMotoristaTurno(motsConjunto, idxCaminhao, isNoite, dataRef) {
    const eqTitular = isNoite ? (idxCaminhao === 0 ? 'D' : 'E') : (idxCaminhao === 0 ? 'A' : 'B');
    const eqFolguista = isNoite ? 'F' : 'C';

    const getEqNorm = (m) => String(m.equipe || '-').trim().toUpperCase();
    const ativos = motsConjunto.filter(m => {
        const st = String(m.status || 'Ativo').toUpperCase();
        return st !== 'FÉRIAS' && st !== 'FERIAS' && st !== 'AFASTADO' && st !== 'INATIVO' && st !== 'DEMITIDO';
    });

    const titular = ativos.find(m => getEqNorm(m) === eqTitular);
    const folguista = ativos.find(m => getEqNorm(m) === eqFolguista);

    if (titular && _motoristaTrabalhaNoDia(titular, dataRef)) {
        return { nome: titular.nome, equipe: eqTitular, tipo: 'Titular' };
    }
    if (folguista && _motoristaTrabalhaNoDia(folguista, dataRef)) {
        return { nome: folguista.nome, equipe: eqFolguista, tipo: 'Folguista' };
    }
    if (titular) {
        return { nome: titular.nome, equipe: eqTitular, tipo: 'Titular' };
    }
    if (folguista) {
        return { nome: folguista.nome, equipe: eqFolguista, tipo: 'Folguista' };
    }
    return null;
}

function _formatarContagemRegressiva(mins) {
    const total = Math.max(0, Math.round(mins));
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h === 0) return `em ${m}min`;
    if (m === 0) return `em ${h}h`;
    return `em ${h}h${String(m).padStart(2, '0')}`;
}

function _construirMapaEscalaPorPlaca(conjuntosData, colaboradoresData) {
    const mapa = {};
    const agora = new Date();
    const minutosAgora = agora.getHours() * 60 + agora.getMinutes();

    (conjuntosData || []).forEach(conj => {
        let caminhoes = conj.caminhoes;
        if (typeof caminhoes === 'string') {
            try { caminhoes = JSON.parse(caminhoes); } catch (e) { caminhoes = []; }
        }
        if (!Array.isArray(caminhoes) || !caminhoes.length) return;

        const motsConj = (colaboradoresData || []).filter(m => {
            const cId = m.conjuntoId ?? m.conjunto_id ?? m.conjuntoid;
            return cId != null && String(cId) === String(conj.id);
        });

        const motComTurno = motsConj.find(m => m.turno && m.turno !== '-' && ['A', 'B', 'C'].includes(String(m.equipe || '').toUpperCase()))
            || motsConj.find(m => m.turno && m.turno !== '-');

        const horarios = motComTurno ? _resolverHorariosTurno(motComTurno.turno) : null;

        caminhoes.forEach((cam, idx) => {
            const placaBruta = (typeof cam === 'string' ? cam : (cam?.placa || cam?.cavalo || '')).trim().toUpperCase();
            const placaNorm = _normalizarPlaca(placaBruta);
            if (!placaNorm) return;

            let turnoAtual = 'DIA';
            let horarioCarro = 'S/ Horário';
            let horarioTroca = '--:--';
            let minutosParaTroca = 9999;
            let dataRefAtual = new Date(agora);
            let dataRefProximo = new Date(agora);

            if (horarios) {
                const estaNoDia = (minutosAgora >= horarios.diaMin && minutosAgora < horarios.noiteMin);
                if (estaNoDia) {
                    turnoAtual = 'DIA';
                    horarioCarro = `${horarios.labelDia} - ${horarios.labelNoite}`;
                    horarioTroca = horarios.labelNoite;
                    minutosParaTroca = horarios.noiteMin - minutosAgora;
                } else {
                    turnoAtual = 'NOITE';
                    horarioCarro = `${horarios.labelNoite} - ${horarios.labelDia}`;
                    horarioTroca = horarios.labelDia;
                    if (minutosAgora >= horarios.noiteMin) {
                        minutosParaTroca = (1440 - minutosAgora) + horarios.diaMin;
                        dataRefProximo.setDate(dataRefProximo.getDate() + 1);
                    } else {
                        minutosParaTroca = horarios.diaMin - minutosAgora;
                        dataRefAtual.setDate(dataRefAtual.getDate() - 1);
                    }
                }
            }

            const motAtual = _selecionarMotoristaTurno(motsConj, idx, turnoAtual === 'NOITE', dataRefAtual);
            const motProximo = _selecionarMotoristaTurno(motsConj, idx, turnoAtual !== 'NOITE', dataRefProximo);

            mapa[placaNorm] = {
                conjuntoId: conj.id,
                turnoAtual,
                proximoTurno: turnoAtual === 'DIA' ? 'NOITE' : 'DIA',
                horarioCarro,
                horarioTroca,
                minutosParaTroca,
                trocaProxima: minutosParaTroca <= 90,
                motoristaAtual: motAtual ? motAtual.nome : '',
                motoristaAtualCurto: motAtual ? _abreviarNomeMotorista(motAtual.nome) : 'S/ Escala',
                equipeAtual: motAtual ? motAtual.equipe : '-',
                proximoMotorista: motProximo ? motProximo.nome : '',
                proximoMotoristaCurto: motProximo ? _abreviarNomeMotorista(motProximo.nome) : 'S/ Escala',
                proximaEquipe: motProximo ? motProximo.equipe : '-'
            };
        });
    });

    return mapa;
}

function _renderizarRadarTrocas(frotasAlocadas) {
    const container = document.getElementById('radarTrocasConteudo');
    const elKpiTroca = document.getElementById('ind_troca_proxima');
    if (!container) return;

    const comEscala = (frotasAlocadas || []).filter(f => f.escala && f.escala.horarioTroca !== '--:--');
    const qtdIminentes = comEscala.filter(f => f.escala.trocaProxima).length;
    if (elKpiTroca) elKpiTroca.textContent = qtdIminentes;

    if (!comEscala.length) {
        container.innerHTML = `<div class="text-xs text-slate-400 py-2">Nenhuma frota alocada possui horário de escala vinculado no momento.</div>`;
        return;
    }

    const grupos = {};
    comEscala.forEach(f => {
        const chave = f.escala.horarioTroca;
        if (!grupos[chave]) {
            grupos[chave] = {
                horario: chave,
                minutosParaTroca: f.escala.minutosParaTroca,
                proximoTurno: f.escala.proximoTurno,
                trocaProxima: f.escala.trocaProxima,
                itens: []
            };
        }
        grupos[chave].itens.push(f);
    });

    const ordenados = Object.values(grupos).sort((a, b) => a.minutosParaTroca - b.minutosParaTroca);

    container.innerHTML = ordenados.map(g => {
        const iconeTurno = g.proximoTurno === 'DIA'
            ? '<i class="fas fa-sun text-amber-400"></i>'
            : '<i class="fas fa-moon text-sky-300"></i>';
        const badgeTempo = g.trocaProxima
            ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-extrabold animate-pulse">${_formatarContagemRegressiva(g.minutosParaTroca)}</span>`
            : `<span class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 text-[10px] font-bold">${_formatarContagemRegressiva(g.minutosParaTroca)}</span>`;

        const listaMini = g.itens.slice(0, 4).map(f => {
            const labelMini = f.numero_frota ? `<span class="text-sky-400">${f.numero_frota}</span> - ${f.cavalo}` : f.cavalo;
            return `
            <div onclick="filtrarPorTextoRadar('${f.cavalo}')" class="flex items-center justify-between gap-2 text-[11px] bg-slate-900/80 hover:bg-slate-800 px-2 py-1 rounded cursor-pointer border border-white/5 transition" title="Clique para localizar ${f.numero_frota ? f.numero_frota + ' - ' : ''}${f.cavalo} no painel">
                <span class="font-bold text-white whitespace-nowrap">${labelMini}</span>
                <span class="text-emerald-300 truncate font-medium"><i class="fas fa-arrow-right text-[9px] text-slate-500 mr-1"></i>${f.escala.proximoMotoristaCurto}</span>
            </div>`;
        }).join('');

        const extras = g.itens.length > 4
            ? `<button type="button" onclick="filtrarPorTextoRadar('${g.horario}')" class="text-[10px] text-sky-400 hover:text-sky-300 font-bold text-left mt-0.5">+ ${g.itens.length - 4} caminhões às ${g.horario} (ver todos)</button>`
            : '';

        return `
            <div class="radar-slot-card ${g.trocaProxima ? 'iminente' : ''}">
                <div class="flex items-center justify-between gap-2 pb-1 border-b border-white/5">
                    <div class="flex items-center gap-1.5 cursor-pointer" onclick="filtrarPorTextoRadar('${g.horario}')" title="Filtrar todos os caminhões deste horário">
                        ${iconeTurno}
                        <span class="text-sm font-black text-white tracking-wide">${g.horario}</span>
                        <span class="text-[10px] font-bold text-slate-400">(${g.itens.length})</span>
                    </div>
                    ${badgeTempo}
                </div>
                <div class="flex flex-col gap-1">
                    ${listaMini}
                    ${extras}
                </div>
            </div>
        `;
    }).join('');
}

window.filtrarPorTextoRadar = function(termo) {
    const input = document.getElementById('searchInputFrota');
    const btnLimpar = document.getElementById('btnLimparFiltroRadar');
    if (input) {
        input.value = termo;
        window.filtrarFrotasTatico();
    }
    if (btnLimpar) btnLimpar.classList.remove('hidden');
};

window.limparFiltroRadarTrocas = function() {
    const input = document.getElementById('searchInputFrota');
    const btnLimpar = document.getElementById('btnLimparFiltroRadar');
    if (input) {
        input.value = '';
        window.filtrarFrotasTatico();
    }
    if (btnLimpar) btnLimpar.classList.add('hidden');
};

window.alternarVisibilidadeRadarTrocas = function() {
    const cont = document.getElementById('radarTrocasConteudo');
    const btn = document.getElementById('btnToggleRadarTrocas');
    if (!cont || !btn) return;
    const oculto = cont.style.display === 'none';
    cont.style.display = oculto ? 'flex' : 'none';
    btn.innerHTML = oculto
        ? '<i class="fas fa-chevron-up mr-1"></i> Recolher'
        : '<i class="fas fa-chevron-down mr-1"></i> Expandir';
};

// ============================================================================
// 1. LÓGICA DO PAINEL TÁTICO DE FROTAS
// ============================================================================
window.carregarKanbanAlocacao = async function() {
    const board = document.getElementById('kanbanBoard');
    if (!board) return;

    try {
        const rawFilial = window.currentUser ? window.currentUser.filial_id : null;
        const filialId = (rawFilial && rawFilial !== 'CENTRAL') ? rawFilial : null;

        let queryFrentes = window.supabaseClient.from('config_gruas').select('id, frente, tipo_frente');
        if (filialId) queryFrentes = queryFrentes.eq('filial_id', filialId);

        let queryAlocacoes = window.supabaseClient.from('alocacao_frotas').select('*');
        if (filialId) queryAlocacoes = queryAlocacoes.eq('filial_id', filialId);

        let queryOS = window.supabaseClient.from('ordens_servico').select('placa, status').neq('status', 'Concluída').eq('inativa', 0);
        if (filialId) queryOS = queryOS.eq('filial_id', filialId);

        let queryConjuntos = window.supabaseClient.from('conjuntos').select('*');
        if (filialId) queryConjuntos = queryConjuntos.eq('filial_id', filialId);

        let queryColabs = window.supabaseClient.from('rh_colaboradores').select('*');
        if (filialId) queryColabs = queryColabs.eq('filial_id', filialId);

        const [resFrentes, frotas, resAloc, resOS, resConj, resColabs] = await Promise.all([
            queryFrentes, _carregarFrotasTatico(filialId), queryAlocacoes, queryOS, queryConjuntos, queryColabs
        ]);

        if (resFrentes.error) throw resFrentes.error;
        if (resAloc.error) throw resAloc.error;
        if (resOS.error) throw resOS.error;

        if (resConj.error) console.warn('[Alocação Frota] Erro ao buscar conjuntos:', resConj.error);
        if (resColabs.error) console.warn('[Alocação Frota] Erro ao buscar colaboradores:', resColabs.error);

        const frentes = resFrentes.data || [];
        const alocacoes = resAloc.data || [];
        const ordensServico = resOS.data || [];

        const listaConjuntos = (resConj.data && resConj.data.length)
            ? resConj.data
            : (typeof conjuntos !== 'undefined' && Array.isArray(conjuntos) ? conjuntos : []);

        const listaColabs = (resColabs.data && resColabs.data.length)
            ? resColabs.data
            : (typeof motoristas !== 'undefined' && Array.isArray(motoristas) ? motoristas : []);

        window._mapaEscalaPorPlaca = _construirMapaEscalaPorPlaca(listaConjuntos, listaColabs);
        console.log('[Alocação Frota] Escalas mapeadas:', Object.keys(window._mapaEscalaPorPlaca).length, '| Conjuntos:', listaConjuntos.length, '| Colaboradores:', listaColabs.length);

        frentes.sort((a, b) => {
            const tipoA = (a.tipo_frente || '').toUpperCase();
            const tipoB = (b.tipo_frente || '').toUpperCase();
            if (tipoA === 'PROPRIA' && tipoB !== 'PROPRIA') return -1;
            if (tipoA !== 'PROPRIA' && tipoB === 'PROPRIA') return 1;
            return (a.frente || '').localeCompare(b.frente || '');
        });
        window.frentesDisponiveis = frentes;

        const veiculosEmManutencao = {};
        ordensServico.forEach(os => { if (os.placa) veiculosEmManutencao[_normalizarPlaca(os.placa)] = true; });

        const mapAlocacoes = {};
        alocacoes.forEach(a => mapAlocacoes[a.frota_id] = a);

        const frotasPorFrente = { 'disponivel': [] };
        frentes.forEach(f => frotasPorFrente[f.id] = []);

        let contPatio = 0, contAlocados = 0, contManutencao = 0;
        const todasAlocadas = [];

        frotas.forEach(frota => {
            const placaNorm = _normalizarPlaca(frota.cavalo);
            frota.emManutencao = veiculosEmManutencao[placaNorm] || false;
            frota.escala = window._mapaEscalaPorPlaca[placaNorm] || null;

            if (frota.emManutencao) contManutencao++;

            const aloc = mapAlocacoes[frota.id];
            if (aloc && frotasPorFrente[aloc.frente_id] !== undefined) {
                frota.observacao = aloc.observacao;
                frota.alocacao_id = aloc.id;
                frotasPorFrente[aloc.frente_id].push(frota);
                todasAlocadas.push(frota);
                if (!frota.emManutencao) contAlocados++;
            } else {
                frotasPorFrente['disponivel'].push(frota);
                contPatio++;
            }
        });

        window.frotasPatio = frotasPorFrente['disponivel'];

        if (document.getElementById('badge-patio')) document.getElementById('badge-patio').innerText = contPatio;
        if (document.getElementById('ind_alocados')) document.getElementById('ind_alocados').innerText = contAlocados;
        if (document.getElementById('ind_manutencao')) document.getElementById('ind_manutencao').innerText = contManutencao;

        _renderizarRadarTrocas(todasAlocadas);

        const gerarCardsHtml = (frotasArray) => {
            frotasArray.sort((a, b) => {
                const pesoA = (a.emManutencao ? 4 : (a.observacao ? 3 : (a.escala?.trocaProxima ? 2 : 1)));
                const pesoB = (b.emManutencao ? 4 : (b.observacao ? 3 : (b.escala?.trocaProxima ? 2 : 1)));
                if (pesoA !== pesoB) return pesoB - pesoA;
                const refA = a.numero_frota || a.cavalo || '';
                const refB = b.numero_frota || b.cavalo || '';
                return refA.localeCompare(refB, undefined, { numeric: true, sensitivity: 'base' });
            });

            return frotasArray.map(f => {
                let dotClass = 'dot-ok';
                let cardClass = '';
                let iconInfo = '';

                if (f.emManutencao) {
                    dotClass = 'dot-manutencao';
                    cardClass = 'card-manutencao';
                    iconInfo = `<i class="fas fa-tools text-rose-400 mr-1.5" title="Em Manutenção"></i>`;
                } else if (f.observacao) {
                    cardClass = 'card-alerta';
                    iconInfo = `<i class="fas fa-exclamation-triangle text-amber-500 mr-1.5" title="Contém Observação"></i>`;
                }

                if (f.escala?.trocaProxima && !f.emManutencao) {
                    cardClass += ' card-troca-iminente';
                }

                const safeObs = (f.observacao || '').replace(/'/g, "\\'").replace(/"/g, "&quot;").replace(/\n/g, "\\n");

                let divObservacao = '';
                if (f.observacao && f.observacao.trim() !== '') {
                    divObservacao = `
                    <div class="obs-text" onclick="gerenciarObsAlocacao(${f.id}, '${f.cavalo}', '${safeObs}')" title="Clique para gerenciar o alerta">
                        ${iconInfo}${f.observacao}
                    </div>`;
                }

                const badges = [];
                if (f.status_operacional === 'RESERVA') badges.push(`<span class="bg-amber-500/20 text-amber-300 border border-amber-500/40 px-1.5 py-0.5 rounded text-[10px] font-extrabold tracking-wide">RESERVA</span>`);
                if (f.go) badges.push(`<span class="bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide" title="Código GO">${f.go}</span>`);
                if (f.carreta1) badges.push(`<span class="bg-slate-700/60 text-slate-200 border border-slate-600/80 px-1.5 py-0.5 rounded text-[10px] font-semibold">${f.carreta1}</span>`);
                if (f.carreta2) badges.push(`<span class="bg-slate-700/60 text-slate-200 border border-slate-600/80 px-1.5 py-0.5 rounded text-[10px] font-semibold">${f.carreta2}</span>`);
                if (f.carreta3) badges.push(`<span class="bg-slate-700/60 text-slate-200 border border-slate-600/80 px-1.5 py-0.5 rounded text-[10px] font-semibold">${f.carreta3}</span>`);

                const implementosHtml = badges.length > 0
                    ? `<div class="flex items-center gap-1 flex-wrap">${badges.join('')}</div>`
                    : '';

                let escalaHtml = '';
                if (f.escala) {
                    const esc = f.escala;
                    const iconeTurno = esc.turnoAtual === 'DIA'
                        ? '<i class="fas fa-sun text-amber-400 mr-1"></i>'
                        : '<i class="fas fa-moon text-sky-300 mr-1"></i>';

                    const badgeContagem = esc.trocaProxima
                        ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-extrabold animate-pulse">Troca ${_formatarContagemRegressiva(esc.minutosParaTroca)}</span>`
                        : `<span class="text-[10px] text-slate-400 font-mono">Cj.${String(esc.conjuntoId).padStart(2, '0')}</span>`;

                    escalaHtml = `
                        <div class="escala-mini-box ${esc.trocaProxima ? 'troca-proxima' : ''}">
                            <div class="flex items-center justify-between gap-1 pb-1 border-b border-white/5">
                                <span class="text-[11px] font-extrabold text-sky-300 tracking-wide">
                                    ${iconeTurno}${esc.horarioCarro}
                                </span>
                                ${badgeContagem}
                            </div>
                            <div class="flex items-center justify-between gap-1 text-[11px]">
                                <span class="text-slate-300 truncate" title="Motorista Atual: ${esc.motoristaAtual || 'Não definido'}">
                                    <span class="text-slate-400 font-semibold">Atual:</span> <strong class="text-white">${esc.motoristaAtualCurto}</strong>
                                </span>
                                <span class="text-[10px] px-1.5 py-0.2 rounded bg-sky-500/15 text-sky-300 font-bold flex-shrink-0">Eq.${esc.equipeAtual}</span>
                            </div>
                            <div class="flex items-center justify-between gap-1 text-[11px]">
                                <span class="text-emerald-300 truncate" title="Próximo a Assumir: ${esc.proximoMotorista || 'Não definido'}">
                                    <span class="text-emerald-400/80 font-semibold">Próx:</span> <strong>${esc.proximoMotoristaCurto}</strong>
                                </span>
                                <span class="text-[10px] text-amber-300 font-mono font-bold flex-shrink-0">${esc.horarioTroca}</span>
                            </div>
                        </div>
                    `;
                }

                const tituloCard = f.numero_frota
                    ? `<span class="text-sky-400 text-xl font-black tracking-tight">${f.numero_frota}</span> <span class="text-slate-500 font-bold">-</span> <span class="text-white">${f.cavalo || 'S/ PLACA'}</span>`
                    : `<span class="text-white">${f.cavalo || 'S/ PLACA'}</span>`;

                return `
                <div class="kanban-card ${cardClass}" draggable="true" ondragstart="dragStartFrota(event, ${f.id})" id="card_frota_${f.id}">
                    <div class="card-main-info">
                        <div class="flex items-center justify-between w-full gap-2">
                            <div class="flex items-center gap-2 min-w-0">
                                <div class="status-dot ${dotClass}"></div>
                                <span class="placa-text truncate" onclick="gerenciarObsAlocacao(${f.id}, '${f.cavalo}', '${safeObs}')" title="Clique para ver ou adicionar um alerta">
                                    ${tituloCard}
                                </span>
                            </div>
                            <div class="flex items-center gap-1.5 flex-shrink-0">
                                <button onclick="moverParaPatio(${f.id})" class="text-slate-400 hover:text-rose-400 transition-colors bg-black/35 px-2 py-1 rounded text-xs" title="Mover veículo de volta ao Pátio"><i class="fas fa-reply"></i></button>
                            </div>
                        </div>
                        ${implementosHtml}
                        ${escalaHtml}
                    </div>
                    ${divObservacao}
                </div>
            `}).join('');
        };

        board.innerHTML = '';

        frentes.forEach(f => {
            const arrFrente = frotasPorFrente[f.id];
            let frenteAtivos = 0; let frenteManutencao = 0;
            arrFrente.forEach(frota => { if (frota.emManutencao) frenteManutencao++; else frenteAtivos++; });

            const isPropria = (f.tipo_frente || '').toUpperCase() === 'PROPRIA';
            const bgHeader = isPropria ? 'rgba(16, 185, 129, 0.08)' : 'rgba(255, 255, 255, 0.02)';
            const borderTop = isPropria ? 'border-top: 4px solid #10b981;' : 'border-top: 4px solid rgba(255,255,255,0.12);';
            const tagFrente = isPropria ? `<span style="background: rgba(16,185,129,0.15); color: #34d399; font-size: 0.65rem; padding: 2px 6px; border-radius: 5px; border: 1px solid rgba(16,185,129,0.4); font-weight: 800; letter-spacing: 0.4px; width: fit-content;"><i class="fas fa-star mr-1"></i>PRÓPRIA</span>` : '';

            board.innerHTML += `
                <div class="kanban-column" ondragover="allowDropFrota(event)" ondragleave="dragLeaveFrota(event)" ondrop="dropFrota(event, ${f.id})">
                    <div class="kanban-header" style="background: ${bgHeader}; ${borderTop}">
                        <div class="flex justify-between w-full items-start gap-2">
                            <div class="flex flex-col gap-1 min-w-0">
                                <h3 class="font-extrabold text-sky-400 uppercase text-sm tracking-wide leading-tight truncate" title="${f.frente}"><i class="fas fa-map-marker-alt mr-1.5"></i>${f.frente}</h3>
                                ${tagFrente}
                            </div>
                            <div class="flex items-center gap-1.5 flex-shrink-0">
                                <span class="bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 px-2.5 py-0.5 rounded text-xs font-black shadow" title="Alocados Operando"><i class="fas fa-truck-loading mr-1"></i>${frenteAtivos}</span>
                                ${frenteManutencao > 0 ? `<span class="bg-rose-900/40 text-rose-400 border border-rose-500/30 px-2.5 py-0.5 rounded text-xs font-black shadow" title="Alocados em Manutenção"><i class="fas fa-tools mr-1"></i>${frenteManutencao}</span>` : ''}
                            </div>
                        </div>
                    </div>
                    <div class="kanban-cards">
                        ${arrFrente.length > 0 ? gerarCardsHtml(arrFrente) : '<div class="text-center text-slate-500/50 text-xs mt-8 italic font-medium">Arraste os veículos para cá</div>'}
                    </div>
                </div>
            `;
        });

        if (document.getElementById('searchInputFrota') && document.getElementById('searchInputFrota').value) {
            window.filtrarFrotasTatico();
        }

    } catch (err) {
        board.innerHTML = `<div style="width:100%; text-align:center; color:#ef4444; padding:40px; font-size: 1rem; font-weight: bold;">Erro ao carregar Frotas.<br>${err.message}</div>`;
    }
};

window.dragStartFrota = function(event, frotaId) {
    event.dataTransfer.setData("frotaId", frotaId);
    event.target.classList.add('dragging');
};
window.allowDropFrota = function(event) {
    event.preventDefault();
    const column = event.target.closest('.kanban-column');
    if (column) column.classList.add('column-drag-over');
};
window.dragLeaveFrota = function(event) {
    const column = event.target.closest('.kanban-column');
    if (column) column.classList.remove('column-drag-over');
};

window.dropFrota = async function(event, destinoId) {
    event.preventDefault();
    const frotaId = event.dataTransfer.getData("frotaId");
    const card = document.getElementById(`card_frota_${frotaId}`);
    const column = event.target.closest('.kanban-column');
    if (column) column.classList.remove('column-drag-over');
    if (card) card.classList.remove('dragging');
    if (!frotaId || !destinoId) return;

    try {
        const filialId = window.currentUser ? window.currentUser.filial_id : null;
        if (destinoId === 'disponivel') {
            await window.supabaseClient.from('alocacao_frotas').delete().eq('frota_id', frotaId);
            Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Movido para o Pátio!', showConfirmButton: false, timer: 1500, background: '#1e293b', color: '#fff' });
        } else {
            await window.supabaseClient.from('alocacao_frotas').upsert({
                frota_id: frotaId, frente_id: destinoId, filial_id: filialId, updated_at: new Date().toISOString()
            }, { onConflict: 'frota_id' });
        }
        window.carregarKanbanAlocacao();
    } catch (err) {
        Swal.fire({ toast: true, position: 'top-end', icon: 'error', title: 'Falha ao mover!', showConfirmButton: false, timer: 2000, background: '#1e293b', color: '#fff' });
    }
};

window.moverParaPatio = async function(frotaId) {
    try {
        await window.supabaseClient.from('alocacao_frotas').delete().eq('frota_id', frotaId);
        Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Veículo retornado ao Pátio', showConfirmButton: false, timer: 1500, background: '#1e293b', color: '#fff' });
        window.carregarKanbanAlocacao();
    } catch (e) {
        console.error(e);
    }
};

document.addEventListener('dragend', (e) => {
    if (e.target.classList && e.target.classList.contains('kanban-card')) {
        e.target.classList.remove('dragging');
        document.querySelectorAll('.kanban-column').forEach(c => c.classList.remove('column-drag-over'));
    }
});

// ============================================================================
// 1.1. GERENCIAMENTO DE PÁTIO (MODAL) COM INFORMAÇÕES EXTRAS
// ============================================================================
window.abrirModalPatio = function() {
    const modal = document.getElementById('modal-patio');
    const container = document.getElementById('lista-frotas-patio');

    if (!window.frotasPatio || window.frotasPatio.length === 0) {
        container.innerHTML = '<div class="text-slate-400 text-center py-16 text-lg font-bold">Nenhum veículo disponível no pátio no momento.</div>';
    } else {
        const ordenadasPatio = [...window.frotasPatio].sort((a, b) => {
            const refA = a.numero_frota || a.cavalo || '';
            const refB = b.numero_frota || b.cavalo || '';
            return refA.localeCompare(refB, undefined, { numeric: true, sensitivity: 'base' });
        });

        let html = '<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">';

        let frentesOptions = '<option value="" disabled selected>Selecione a Frente...</option>';
        window.frentesDisponiveis.forEach(f => {
            frentesOptions += `<option value="${f.id}">${f.frente}</option>`;
        });

        ordenadasPatio.forEach(f => {
            let statusBadge = f.emManutencao
                ? '<span class="bg-rose-500/20 text-rose-400 px-2.5 py-0.5 rounded text-[11px] uppercase font-bold tracking-wider border border-rose-500/30"><i class="fas fa-tools"></i> Manutenção</span>'
                : '<span class="bg-sky-500/20 text-sky-400 px-2.5 py-0.5 rounded text-[11px] uppercase font-bold tracking-wider border border-sky-500/30"><i class="fas fa-check"></i> Disponível</span>';

            const mBadges = [];
            if (f.status_operacional === 'RESERVA') mBadges.push(`<span class="bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded text-[10px] font-extrabold">RESERVA</span>`);
            if (f.go) mBadges.push(`<span class="bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-2 py-0.5 rounded text-[10px] font-bold"><i class="fas fa-barcode mr-1"></i>${f.go}</span>`);
            if (f.carreta1) mBadges.push(`<span class="bg-slate-700/60 text-slate-200 border border-slate-600 px-2 py-0.5 rounded text-[10px] font-bold">${f.carreta1}</span>`);
            if (f.carreta2) mBadges.push(`<span class="bg-slate-700/60 text-slate-200 border border-slate-600 px-2 py-0.5 rounded text-[10px] font-bold">${f.carreta2}</span>`);
            if (f.carreta3) mBadges.push(`<span class="bg-slate-700/60 text-slate-200 border border-slate-600 px-2 py-0.5 rounded text-[10px] font-bold">${f.carreta3}</span>`);
            let impHTML = mBadges.length > 0 ? `<div class="flex gap-1.5 mt-2 flex-wrap">${mBadges.join('')}</div>` : '';

            const escInfo = f.escala
                ? `<div class="text-xs text-slate-300 mt-1.5"><span class="text-sky-300 font-bold">${f.escala.horarioCarro}</span> • Atual: <strong class="text-white">${f.escala.motoristaAtualCurto}</strong> • <span class="text-emerald-300">Próx: <strong>${f.escala.proximoMotoristaCurto}</strong></span></div>`
                : '';

            const tituloPatio = f.numero_frota
                ? `<span class="text-sky-400 text-2xl font-black tracking-tight">${f.numero_frota}</span> <span class="text-slate-500 font-bold mx-1">-</span> <span class="text-lg font-black text-white tracking-wider">${f.cavalo || 'S/ PLACA'}</span>`
                : `<span class="text-lg font-black text-white tracking-wider">${f.cavalo || 'S/ PLACA'}</span>`;

            html += `
            <div class="bg-slate-800 p-4 rounded-xl border border-slate-600 flex flex-col gap-3 shadow-lg hover:border-sky-500/50 transition-colors">
                <div class="flex justify-between items-start gap-2">
                    <div>
                        <div class="flex items-center flex-wrap leading-none">${tituloPatio}</div>
                        ${impHTML}
                        ${escInfo}
                    </div>
                    ${statusBadge}
                </div>
                <div class="flex gap-2">
                    <select id="select_frente_${f.id}" class="bg-slate-900 text-white border border-slate-600 rounded-lg px-3 py-1.5 text-sm flex-grow outline-none focus:border-sky-500">
                        ${frentesOptions}
                    </select>
                    <button onclick="alocarPeloModal(${f.id})" class="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-1.5 rounded-lg text-sm font-bold transition-colors shadow">
                        <i class="fas fa-arrow-right"></i> Mover
                    </button>
                </div>
            </div>`;
        });
        html += '</div>';
        container.innerHTML = html;
    }

    modal.classList.remove('hidden');
};

window.fecharModalPatio = function() {
    document.getElementById('modal-patio').classList.add('hidden');
};

window.alocarPeloModal = async function(frotaId) {
    const frenteId = document.getElementById(`select_frente_${frotaId}`).value;
    if (!frenteId) {
        Swal.fire({ toast: true, position: 'top-end', icon: 'warning', title: 'Selecione uma frente!', showConfirmButton: false, timer: 2000, background: '#1e293b', color: '#fff' });
        return;
    }

    try {
        const filialId = window.currentUser ? window.currentUser.filial_id : null;
        await window.supabaseClient.from('alocacao_frotas').upsert({
            frota_id: frotaId, frente_id: frenteId, filial_id: filialId, updated_at: new Date().toISOString()
        }, { onConflict: 'frota_id' });

        Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Frota alocada com sucesso!', showConfirmButton: false, timer: 1500, background: '#1e293b', color: '#fff' });

        window.frotasPatio = window.frotasPatio.filter(f => f.id !== frotaId);
        window.abrirModalPatio();

        window.carregarKanbanAlocacao();
    } catch (e) {
        Swal.fire('Erro', e.message, 'error');
    }
};

// ============================================================================
// 1.2. EXPORTAÇÃO EXCEL (HTML TABLE METHOD COM BORDAS)
// ============================================================================
window.exportarAlocacaoExcel = async function() {
    try {
        Swal.fire({ title: 'Gerando arquivo...', allowOutsideClick: false, background: '#1e293b', color: '#fff', didOpen: () => { Swal.showLoading(); } });

        const rawFilial = window.currentUser ? window.currentUser.filial_id : null;
        const filialId = (rawFilial && rawFilial !== 'CENTRAL') ? rawFilial : null;

        let queryFrentes = window.supabaseClient.from('config_gruas').select('id, frente');
        if (filialId) queryFrentes = queryFrentes.eq('filial_id', filialId);

        let queryAlocacoes = window.supabaseClient.from('alocacao_frotas').select('*');
        if (filialId) queryAlocacoes = queryAlocacoes.eq('filial_id', filialId);

        let queryOS = window.supabaseClient.from('ordens_servico').select('placa, status').neq('status', 'Concluída').eq('inativa', 0);
        if (filialId) queryOS = queryOS.eq('filial_id', filialId);

        const [resFrentes, frotas, resAloc, resOS] = await Promise.all([
            queryFrentes, _carregarFrotasTatico(filialId), queryAlocacoes, queryOS
        ]);

        const frentes = resFrentes.data || [];
        const alocacoes = resAloc.data || [];
        const ordensServico = resOS.data || [];

        const mapFrentes = {};
        if (frentes) frentes.forEach(f => mapFrentes[f.id] = f.frente);

        const mapAlocacoes = {};
        if (alocacoes) alocacoes.forEach(a => mapAlocacoes[a.frota_id] = a);

        const emManut = {};
        if (ordensServico) ordensServico.forEach(os => { if (os.placa) emManut[_normalizarPlaca(os.placa)] = true; });

        let tableRows = "";

        frotas.forEach(f => {
            const placa = (f.cavalo || '').trim().toUpperCase();
            const placaNorm = _normalizarPlaca(placa);
            const id = f.numero_frota || '';
            const go = f.go || '';
            const c1 = f.carreta1 || '';
            const c2 = f.carreta2 || '';
            const c3 = f.carreta3 || '';

            const aloc = mapAlocacoes[f.id];
            const local = aloc && mapFrentes[aloc.frente_id] ? mapFrentes[aloc.frente_id] : 'PÁTIO (Sem Alocação)';
            const status = emManut[placaNorm] ? 'EM MANUTENÇÃO' : 'OPERANDO';
            const obs = aloc && aloc.observacao ? aloc.observacao : '';

            const esc = window._mapaEscalaPorPlaca[placaNorm] || null;
            const horarioCarro = esc ? (esc.horarioCarro || '') : '';
            const motAtual = esc ? (esc.motoristaAtual || '') : '';
            const proxMot = esc ? (esc.proximoMotorista || '') : '';
            const horTroca = esc ? (esc.horarioTroca || '') : '';

            tableRows += `
                <tr>
                    <td>${placa}</td>
                    <td>${id}</td>
                    <td>${go}</td>
                    <td>${c1}</td>
                    <td>${c2}</td>
                    <td>${c3}</td>
                    <td>${local}</td>
                    <td>${status}</td>
                    <td>${horarioCarro}</td>
                    <td>${motAtual}</td>
                    <td>${proxMot}</td>
                    <td>${horTroca}</td>
                    <td>${obs}</td>
                </tr>
            `;
        });

        const tableHTML = `
        <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
        <head>
            <meta charset="utf-8" />
            <style>
                table { border-collapse: collapse; font-family: Arial, sans-serif; font-size: 12px; }
                th { background-color: #1e293b; color: #ffffff; border: 1px solid #000000; padding: 10px; font-weight: bold; text-align: center; }
                td { border: 1px solid #000000; padding: 8px; text-align: left; vertical-align: middle; white-space: normal; }
            </style>
        </head>
        <body>
            <table>
                <thead>
                    <tr>
                        <th style="width: 100px;">Placa</th>
                        <th style="width: 80px;">ID Frota</th>
                        <th style="width: 100px;">GO</th>
                        <th style="width: 110px;">Carreta 1</th>
                        <th style="width: 110px;">Carreta 2</th>
                        <th style="width: 110px;">Carreta 3</th>
                        <th style="width: 180px;">Local Operacional</th>
                        <th style="width: 130px;">Status</th>
                        <th style="width: 120px;">Horário Turno</th>
                        <th style="width: 220px;">Motorista Atual</th>
                        <th style="width: 220px;">Próximo Motorista</th>
                        <th style="width: 100px;">Próx. Troca</th>
                        <th style="width: 380px;">Observação Tática</th>
                    </tr>
                </thead>
                <tbody>
                    ${tableRows}
                </tbody>
            </table>
        </body>
        </html>`;

        const blob = new Blob([tableHTML], { type: 'application/vnd.ms-excel;charset=utf-8' });
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.setAttribute("href", url);
        link.setAttribute("download", `Relatorio_Alocacao_Frotas_${new Date().toISOString().slice(0, 10)}.xls`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        Swal.close();
    } catch (e) {
        Swal.fire('Erro', 'Não foi possível exportar os dados: ' + e.message, 'error');
    }
};

// ============================================================================
// 2. LÓGICA DE RECADOS E ALERTAS INTEGRADOS
// ============================================================================
window.gerenciarObsAlocacao = async function(frotaId, placa, obsAtual) {
    const { data: aloc } = await window.supabaseClient.from('alocacao_frotas').select('id').eq('frota_id', frotaId).single();
    if (!aloc) return Swal.fire({ icon: 'warning', title: 'Atenção', text: 'O veículo precisa estar alocado em uma frente para receber alertas.', background: '#1e293b', color: '#fff' });

    if (!obsAtual || obsAtual === 'undefined' || obsAtual.trim() === '') {
        const { value: novaObs, isConfirmed } = await Swal.fire({
            title: `Novo Alerta para ${placa}`,
            input: 'textarea',
            inputPlaceholder: 'Ex: Aguardando peça, Fila na balança, Pneu furado...',
            showCancelButton: true, confirmButtonText: '<i class="fas fa-save"></i> Salvar Alerta', confirmButtonColor: '#f59e0b', background: '#1e293b', color: '#fff'
        });
        if (isConfirmed && novaObs) {
            await window.supabaseClient.from('alocacao_frotas').update({ observacao: novaObs }).eq('frota_id', frotaId);
            window.carregarKanbanAlocacao();
        }
    } else {
        const result = await Swal.fire({
            title: `Detalhes do Alerta: ${placa}`,
            html: `<div style="background: rgba(0,0,0,0.3); padding: 20px; border-left: 5px solid #f59e0b; border-radius: 8px; color: #f8fafc; font-weight: 500; font-size: 1.05rem; text-align: left; margin-bottom: 10px; white-space: pre-wrap; word-wrap: break-word; line-height: 1.5; box-shadow: inset 0 2px 4px rgba(0,0,0,0.15);">${obsAtual}</div>`,
            showCloseButton: true,
            width: '720px',
            showCancelButton: true, showDenyButton: true,
            confirmButtonColor: '#10b981', denyButtonColor: '#3b82f6', cancelButtonColor: '#ef4444',
            confirmButtonText: '<i class="fas fa-check"></i> Concluir',
            denyButtonText: '<i class="fas fa-pen"></i> Editar',
            cancelButtonText: '<i class="fas fa-trash"></i> Apagar',
            background: '#1e293b', color: '#fff'
        });

        if (result.isConfirmed) {
            const nomeUsr = window.currentUser ? (window.currentUser.nome_completo || window.currentUser.username) : 'Sistema';
            const fid = window.currentUser ? window.currentUser.filial_id : 1;

            await window.supabaseClient.from('alocacao_frotas').update({ observacao: null }).eq('frota_id', frotaId);
            await window.supabaseClient.from('recados_anotacoes').insert([{
                titulo: `Alerta Resolvido - Placa: ${placa}`,
                descricao: `O alerta tático [ ${obsAtual} ] foi concluído/resolvido por ${nomeUsr}.`,
                data_agendamento: new Date().toISOString(),
                status: 'concluido', prioridade: 'media', filial_id: fid
            }]);
            Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Resolvido e Arquivado!', showConfirmButton: false, timer: 2000, background: '#1e293b', color: '#fff' });
            window.carregarKanbanAlocacao();
            window.carregarMuralTatico();
        } else if (result.isDenied) {
            const { value: nObs } = await Swal.fire({ title: 'Editar Alerta', input: 'textarea', inputValue: obsAtual, showCancelButton: true, background: '#1e293b', color: '#fff' });
            if (nObs && nObs !== obsAtual) {
                await window.supabaseClient.from('alocacao_frotas').update({ observacao: nObs }).eq('frota_id', frotaId);
                window.carregarKanbanAlocacao();
            }
        } else if (result.dismiss === Swal.DismissReason.cancel) {
            await window.supabaseClient.from('alocacao_frotas').update({ observacao: null }).eq('frota_id', frotaId);
            window.carregarKanbanAlocacao();
        }
    }
};

window.carregarMuralTatico = function() {
    const form = document.getElementById('form-recado-tatico');
    if (form && !form.hasAttribute('data-listener')) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            await window.salvarAlocacaoRecado();
        });
        form.setAttribute('data-listener', 'true');
    }
    window.atualizarListaMuralTatico();
};

window.alternarAbaMuralTatico = function(aba) {
    const q = document.getElementById('view-quadro-mural-tatico');
    const h = document.getElementById('view-historico-mural-tatico');
    if (aba === 'quadro') {
        q.style.display = 'flex'; h.style.display = 'none';
        document.getElementById('btn-tab-quadro').classList.add('active');
        document.getElementById('btn-tab-historico').classList.remove('active');
        window.atualizarListaMuralTatico();
    } else {
        q.style.display = 'none'; h.style.display = 'block';
        document.getElementById('btn-tab-historico').classList.add('active');
        document.getElementById('btn-tab-quadro').classList.remove('active');
        window.carregarHistoricoMuralTatico();
    }
};

window.salvarAlocacaoRecado = async function() {
    try {
        let payload = {
            titulo: document.getElementById('titulo-recado-tatico').value,
            descricao: document.getElementById('desc-recado-tatico').value,
            prioridade: document.getElementById('prioridade-recado-tatico').value,
            data_agendamento: document.getElementById('data-recado-tatico').value,
            status: 'pendente'
        };
        if (typeof window.injetarFilial === 'function') payload = window.injetarFilial(payload);

        const { error } = await window.supabaseClient.from('recados_anotacoes').insert([payload]);
        if (error) throw error;

        document.getElementById('form-recado-tatico').reset();
        document.getElementById('prioridade-recado-tatico').value = 'media';
        window.atualizarListaMuralTatico();
        Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Adicionado!', showConfirmButton: false, timer: 1500, background: '#1e293b', color: '#fff' });
    } catch (e) { Swal.fire('Erro', e.message, 'error'); }
};

window.atualizarListaMuralTatico = async function() {
    const ids = ['baixa', 'media', 'alta', 'troca'];
    ids.forEach(id => { const el = document.getElementById(`lista-${id}-tatico`); if (el) el.innerHTML = ''; });

    try {
        let query = window.supabaseClient.from('recados_anotacoes').select('*').eq('status', 'pendente').order('data_agendamento', { ascending: true });
        if (typeof window.aplicarFiltroFilial === 'function') query = window.aplicarFiltroFilial(query);
        const { data: recados, error } = await query;
        if (error) throw error;

        const cnt = { baixa: 0, media: 0, alta: 0, troca: 0 };

        if (recados) {
            recados.forEach(r => {
                const prio = r.prioridade || 'media';
                if (cnt[prio] !== undefined) cnt[prio]++;
                const container = document.getElementById(`lista-${prio}-tatico`);
                if (container) {
                    const df = r.data_agendamento ? new Date(r.data_agendamento).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';

                    let borderColor = '#3b82f6';
                    if (prio === 'media') borderColor = '#f59e0b';
                    if (prio === 'alta') borderColor = '#ef4444';
                    if (prio === 'troca') borderColor = '#a855f7';

                    container.insertAdjacentHTML('beforeend', `
                        <div class="kanban-card" style="border-left: 4px solid ${borderColor}; cursor: grab;" draggable="true" ondragstart="arrastarMuralTatico(event, ${r.id})">
                            <h4 style="font-weight: bold; color: #f8fafc; margin: 0; font-size: 0.95rem;">${r.titulo}</h4>
                            <p style="color: #94a3b8; font-size: 0.85rem; line-height: 1.4; margin: 0;">${r.descricao}</p>
                            <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid rgba(255,255,255,0.08); padding-top: 8px; margin-top: 2px;">
                                <span style="font-size: 0.75rem; color: #64748b; background: rgba(0,0,0,0.2); padding: 3px 8px; border-radius: 5px;"><i class="far fa-clock"></i> ${df}</span>
                                <button onclick="concluirMuralTatico(${r.id})" class="text-emerald-400 hover:bg-emerald-400 hover:text-slate-900 px-3 py-1 rounded font-bold border border-emerald-400 transition-colors text-xs" title="Concluir Tarefa"><i class="fas fa-check mr-1"></i> Concluir</button>
                            </div>
                        </div>
                    `);
                }
            });
        }
        ids.forEach(id => { const el = document.getElementById(`count-${id}-tatico`); if (el) el.innerText = cnt[id]; });
    } catch (e) { console.error('Erro recados taticos:', e); }
};

window.arrastarMuralTatico = function(e, id) { e.dataTransfer.setData('recadoId', id); e.target.classList.add('dragging'); };
window.permitirSoltarMuralTatico = function(e) { e.preventDefault(); const c = e.target.closest('.kanban-column'); if (c) c.classList.add('column-drag-over'); };
window.dragLeaveMuralTatico = function(e) { const c = e.target.closest('.kanban-column'); if (c) c.classList.remove('column-drag-over'); };

window.soltarMuralTatico = async function(e, novaPrioridade) {
    e.preventDefault();
    const id = e.dataTransfer.getData('recadoId');
    const c = e.target.closest('.kanban-column');
    if (c) c.classList.remove('column-drag-over');
    if (!id) return;
    try {
        await window.supabaseClient.from('recados_anotacoes').update({ prioridade: novaPrioridade }).eq('id', id);
        window.atualizarListaMuralTatico();
    } catch (err) {}
};

window.concluirMuralTatico = async function(id) {
    try {
        await window.supabaseClient.from('recados_anotacoes').update({ status: 'concluido' }).eq('id', id);
        Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Anotação Concluída!', showConfirmButton: false, timer: 1500, background: '#1e293b', color: '#fff' });
        window.atualizarListaMuralTatico();
    } catch (err) {}
};

window.carregarHistoricoMuralTatico = async function() {
    const cont = document.getElementById('lista-historico-tatico');
    if (!cont) return;
    try {
        let query = window.supabaseClient.from('recados_anotacoes').select('*').eq('status', 'concluido').order('data_agendamento', { ascending: false }).limit(50);
        if (typeof window.aplicarFiltroFilial === 'function') query = window.aplicarFiltroFilial(query);
        const { data, error } = await query;
        if (error) throw error;
        cont.innerHTML = '';
        if (data && data.length > 0) {
            data.forEach(r => {
                const df = r.data_agendamento ? new Date(r.data_agendamento).toLocaleString('pt-BR') : '';
                cont.insertAdjacentHTML('beforeend', `
                    <div style="background: rgba(30, 41, 59, 0.7); padding: 16px; border-radius: 10px; border-left: 4px solid #10b981; box-shadow: 0 4px 8px rgba(0,0,0,0.15);">
                        <h4 style="text-decoration: line-through; color: #10b981; font-weight: bold; margin-bottom: 8px; font-size: 1.05rem;">${r.titulo}</h4>
                        <p style="color: #cbd5e1; font-size: 0.9rem; margin-bottom: 12px; line-height: 1.4;">${r.descricao}</p>
                        <div style="font-size: 0.8rem; color: #94a3b8; border-top: 1px solid rgba(255,255,255,0.08); padding-top: 8px;"><i class="fas fa-check-double text-emerald-500 mr-1.5"></i> Finalizado em: <strong style="color: #fff;">${df}</strong></div>
                    </div>
                `);
            });
        } else {
            cont.innerHTML = '<div style="color:#64748b; font-style:italic; font-size: 1rem;">Nenhum histórico recente.</div>';
        }
    } catch (e) {}
};

window.limparHistoricoMuralTatico = async function() {
    const { isConfirmed } = await Swal.fire({
        title: 'Tem certeza?', text: 'Isso apagará permanentemente o histórico de recados e alertas concluídos.',
        icon: 'warning', showCancelButton: true, confirmButtonColor: '#ef4444', cancelButtonColor: '#475569',
        confirmButtonText: 'Sim, Limpar', background: '#1e293b', color: '#fff'
    });
    if (isConfirmed) {
        let query = window.supabaseClient.from('recados_anotacoes').delete().eq('status', 'concluido');
        if (typeof window.aplicarFiltroFilial === 'function') query = window.aplicarFiltroFilial(query);
        await query;
        window.carregarHistoricoMuralTatico();
        Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Histórico Limpo', showConfirmButton: false, timer: 2000, background: '#1e293b', color: '#fff' });
    }
};

// ============================================================================
// 3. PESQUISA E FILTRO DE FROTAS
// ============================================================================
window.filtrarFrotasTatico = function() {
    const input = document.getElementById('searchInputFrota');
    const btnLimpar = document.getElementById('btnLimparFiltroRadar');
    if (!input) return;

    const termo = input.value.toUpperCase().trim();
    if (btnLimpar) {
        if (termo) btnLimpar.classList.remove('hidden');
        else btnLimpar.classList.add('hidden');
    }

    const cards = document.querySelectorAll('#kanbanBoard .kanban-card');
    cards.forEach(card => {
        const texto = card.innerText.toUpperCase();
        card.style.display = texto.includes(termo) ? 'flex' : 'none';
    });
};