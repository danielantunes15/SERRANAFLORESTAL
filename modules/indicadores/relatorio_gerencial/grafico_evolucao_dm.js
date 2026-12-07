// =================================================================
// CORE: FILTRO GLOBAL, HISTÓRICO DE STATUS, KPIS E RANKINGS
// =================================================================

window.mapaOperacaoFrota6 = null;
window.carregandoOperacaoFrota6 = false;

window.historicoStatusFrota = null;
window.historicoStatusDocumentos = null;
window.carregandoHistoricoStatusFrota = false;

async function _executarQuerySeguraDM(fnQuery) {
    try {
        const res = await fnQuery();
        return res || { data: [], error: null };
    } catch (e) {
        console.warn('[Relatório Gerencial] Consulta opcional ignorada:', e?.message || e);
        return { data: [], error: e };
    }
}

window.normalizarPlacaDM = function(valor) {
    return String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
};

window.obterOperacaoFrota6 = function(frota, mapaOp) {
    if (!frota || !mapaOp) return '';
    const placaNorm = window.normalizarPlacaDM(frota.cavalo || frota.placa);
    if (placaNorm && mapaOp[placaNorm]) return mapaOp[placaNorm];
    if (frota.id !== undefined && frota.id !== null && mapaOp[String(frota.id)]) {
        return mapaOp[String(frota.id)];
    }
    return '';
};

window.isFilialEunapolis6 = function() {
    try {
        const lsFilial = localStorage.getItem('filial_ativa') || localStorage.getItem('ccol_filial_ativa') || localStorage.getItem('filialId');
        if (lsFilial && String(lsFilial) === '6') return true;
        if (window.filialAtivaId && String(window.filialAtivaId) === '6') return true;
        if (window.filialAtual && String(window.filialAtual.id || window.filialAtual) === '6') return true;
        if (window.currentUser && String(window.currentUser.filial_id) === '6') return true;

        if (typeof frotasManutencao !== 'undefined' && Array.isArray(frotasManutencao) && frotasManutencao.length > 0) {
            const comFilial = frotasManutencao.filter(f => f.filial_id !== undefined && f.filial_id !== null);
            if (comFilial.length > 0 && comFilial.every(f => String(f.filial_id) === '6')) {
                return true;
            }
        }
    } catch (e) {}
    return false;
};

window.ehVeiculoReserva = function(frota, mapaOp) {
    if (!frota) return false;
    const status = String(frota.status || '').toUpperCase();
    const statusOp = String(frota.status_operacional || '').toUpperCase();
    const categoria = String(frota.categoria || '').toUpperCase();
    const tipo = String(frota.tipo || '').toUpperCase();
    const operacao = String(frota.operacao || '').toUpperCase();
    const reservaFlag = String(frota.reserva || '').toUpperCase();
    const opMapa = String(window.obterOperacaoFrota6(frota, mapaOp) || '').toUpperCase();

    return (
        status.includes('RESERVA') ||
        statusOp.includes('RESERVA') ||
        categoria.includes('RESERVA') ||
        tipo.includes('RESERVA') ||
        operacao.includes('RESERVA') ||
        frota.reserva === true ||
        frota.reserva === 1 ||
        reservaFlag === 'SIM' ||
        reservaFlag === 'TRUE' ||
        opMapa === 'RESERVA'
    );
};

window.carregarHistoricoStatusFrota = async function(forcarRecarga = false) {
    if (!forcarRecarga && window.historicoStatusFrota !== null && window.historicoStatusDocumentos !== null) {
        return window.historicoStatusFrota;
    }
    if (window.carregandoHistoricoStatusFrota) return window.historicoStatusFrota || [];
    if (!window.supabaseClient) return [];

    window.carregandoHistoricoStatusFrota = true;
    try {
        const [resLegado, resNovo] = await Promise.all([
            _executarQuerySeguraDM(() => {
                let queryLegado = window.supabaseClient
                    .from('frotas_historico_status')
                    .select('frota_id, placa, status_novo, data_inicio, data_fim')
                    .order('data_inicio', { ascending: true });
                if (typeof window.aplicarFiltroFilial === 'function') {
                    queryLegado = window.aplicarFiltroFilial(queryLegado);
                }
                return queryLegado;
            }),
            _executarQuerySeguraDM(() => {
                let queryNovo = window.supabaseClient
                    .from('frotas_documentos_historico')
                    .select('placa, acao, motivo, criado_em, filial_id')
                    .in('acao', ['STATUS_OPERACIONAL', 'INATIVACAO', 'REATIVACAO'])
                    .order('criado_em', { ascending: true });
                if (typeof window.aplicarFiltroFilial === 'function') {
                    queryNovo = window.aplicarFiltroFilial(queryNovo);
                }
                return queryNovo;
            })
        ]);

        window.historicoStatusFrota = (!resLegado.error && Array.isArray(resLegado.data)) ? resLegado.data : [];

        const eventosNovos = [];
        if (!resNovo.error && Array.isArray(resNovo.data)) {
            resNovo.data.forEach(ev => {
                const placaNorm = window.normalizarPlacaDM(ev.placa);
                if (!placaNorm || !ev.criado_em) return;
                const acao = String(ev.acao || '').toUpperCase();
                const motivo = String(ev.motivo || '').toUpperCase();

                let statusResolvido = null;
                if (acao === 'INATIVACAO') {
                    statusResolvido = 'Inativo';
                } else if (acao === 'REATIVACAO') {
                    statusResolvido = 'Ativo';
                } else if (acao === 'STATUS_OPERACIONAL') {
                    if (motivo.includes('RESERVA')) statusResolvido = 'Reserva';
                    else if (motivo.includes('INATIVO')) statusResolvido = 'Inativo';
                    else if (motivo.includes('ATIVO')) statusResolvido = 'Ativo';
                }

                if (statusResolvido) {
                    eventosNovos.push({
                        placa: placaNorm,
                        status_novo: statusResolvido,
                        data_inicio: ev.criado_em
                    });
                }
            });
        }
        window.historicoStatusDocumentos = eventosNovos;

        return window.historicoStatusFrota;
    } catch (e) {
        console.error('Erro ao carregar histórico de status da frota:', e);
        window.historicoStatusFrota = [];
        window.historicoStatusDocumentos = [];
        return [];
    } finally {
        window.carregandoHistoricoStatusFrota = false;
    }
};

window.obterStatusFrotaNoInstante = function(frota, instanteDate, mapaOp) {
    if (!frota) return 'Inativo';

    const placaFrota = window.normalizarPlacaDM(frota.cavalo || frota.placa);
    const statusAtualReal = window.ehVeiculoReserva(frota, mapaOp)
        ? 'Reserva'
        : (frota.status || 'Ativo');

    if (!instanteDate) return statusAtualReal;

    const ts = instanteDate.getTime();

    // 1. Verifica eventos do novo módulo (frotas_documentos_historico)
    const histNovo = window.historicoStatusDocumentos;
    if (Array.isArray(histNovo) && histNovo.length > 0 && placaFrota) {
        const eventosPlaca = histNovo.filter(h => h.placa === placaFrota);
        if (eventosPlaca.length > 0) {
            let statusEncontrado = null;
            for (let i = eventosPlaca.length - 1; i >= 0; i--) {
                const dtEv = window.corrigirDataSupabase(eventosPlaca[i].data_inicio);
                if (dtEv && ts >= dtEv.getTime()) {
                    statusEncontrado = eventosPlaca[i].status_novo;
                    break;
                }
            }
            if (statusEncontrado) {
                if (statusEncontrado === 'Ativo' && String(window.obterOperacaoFrota6(frota, mapaOp)).toUpperCase() === 'RESERVA') {
                    return 'Reserva';
                }
                return statusEncontrado;
            }
        }
    }

    // 2. Verifica apenas intervalos FECHADOS do histórico legado (data_fim preenchida)
    const historico = window.historicoStatusFrota;
    if (Array.isArray(historico) && historico.length > 0) {
        const registrosFrota = historico.filter(h => {
            if (String(h.frota_id) === String(frota.id)) return true;
            if (placaFrota && h.placa && window.normalizarPlacaDM(h.placa) === placaFrota) return true;
            return false;
        });

        for (let i = registrosFrota.length - 1; i >= 0; i--) {
            const reg = registrosFrota[i];
            const dtIni = window.corrigirDataSupabase(reg.data_inicio);
            const dtFim = reg.data_fim ? window.corrigirDataSupabase(reg.data_fim) : null;

            if (dtIni && dtFim && ts >= dtIni.getTime() && ts <= dtFim.getTime()) {
                return reg.status_novo || 'Ativo';
            }
        }
    }

    // 3. Fallback para o estado atual real (frotas_documentos + alocacao_frotas)
    return statusAtualReal;
};

window.carregarMapaOperacaoFilial6 = async function(forcarRecarga = false) {
    if (!forcarRecarga && window.mapaOperacaoFrota6 !== null) return window.mapaOperacaoFrota6;
    if (window.carregandoOperacaoFrota6) return window.mapaOperacaoFrota6 || {};
    if (!window.supabaseClient) return {};

    window.carregandoOperacaoFrota6 = true;
    try {
        const [resFrentes, resAloc, resDocsNovos, resFrotasAntigas] = await Promise.all([
            _executarQuerySeguraDM(() => window.supabaseClient.from('config_gruas').select('id, frente').eq('filial_id', '6')),
            _executarQuerySeguraDM(() => window.supabaseClient.from('alocacao_frotas').select('frota_id, frente_id').eq('filial_id', 6)),
            _executarQuerySeguraDM(() => window.supabaseClient.from('frotas_documentos').select('id, placa, tipo_veiculo').eq('filial_id', 6)),
            _executarQuerySeguraDM(() => window.supabaseClient.from('frotas_manutencao').select('id, cavalo').eq('filial_id', 6))
        ]);

        const frentes = (!resFrentes.error && Array.isArray(resFrentes.data)) ? resFrentes.data : [];
        const alocacoes = (!resAloc.error && Array.isArray(resAloc.data)) ? resAloc.data : [];

        const mapaDocIdParaPlaca = {};
        if (!resDocsNovos.error && Array.isArray(resDocsNovos.data)) {
            resDocsNovos.data.forEach(d => {
                const p = window.normalizarPlacaDM(d.placa);
                if (p) mapaDocIdParaPlaca[String(d.id)] = p;
            });
        }

        const mapaAntigoIdParaPlaca = {};
        if (!resFrotasAntigas.error && Array.isArray(resFrotasAntigas.data)) {
            resFrotasAntigas.data.forEach(f => {
                const p = window.normalizarPlacaDM(f.cavalo);
                if (p) mapaAntigoIdParaPlaca[String(f.id)] = p;
            });
        }

        const frentesMG = new Set();
        const frentesReserva = new Set();
        frentes.forEach(fr => {
            const nomeFrente = String(fr.frente || '').toUpperCase();
            if (nomeFrente.includes('RESERVA')) {
                frentesReserva.add(String(fr.id));
            } else if (nomeFrente.includes('MG')) {
                frentesMG.add(String(fr.id));
            }
        });

        const mapa = {};
        alocacoes.forEach(al => {
            const fId = String(al.frente_id);
            const frotaIdStr = String(al.frota_id);
            let operacao = 'BA';

            if (frentesReserva.has(fId)) {
                operacao = 'RESERVA';
            } else if (frentesMG.has(fId)) {
                operacao = 'MG';
            }

            mapa[frotaIdStr] = operacao;

            const placaNova = mapaDocIdParaPlaca[frotaIdStr];
            const placaAntiga = mapaAntigoIdParaPlaca[frotaIdStr];
            if (placaNova) {
                mapa[placaNova] = operacao;
            } else if (placaAntiga) {
                mapa[placaAntiga] = operacao;
            }
        });

        window.mapaOperacaoFrota6 = mapa;
        return mapa;
    } catch (e) {
        console.error('Erro ao carregar alocação BA/MG/RESERVA da filial 6:', e);
        window.mapaOperacaoFrota6 = {};
        return {};
    } finally {
        window.carregandoOperacaoFrota6 = false;
    }
};

window.corrigirDataSupabase = window.corrigirDataSupabase || function(dateStr) {
    if (!dateStr || dateStr === 'null' || dateStr === 'undefined') return null;
    let str = String(dateStr).trim();

    if (!str.includes('T')) str = str.replace(' ', 'T');

    const partes = str.split('T');
    if (partes.length === 2) {
        const horaStr = partes[1];
        if (!horaStr.includes('Z') && !horaStr.includes('+') && !horaStr.includes('-')) {
            str += 'Z';
        }
    }

    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
};

window.getDatasFiltroGlobal = function() {
    const selectFiltro = document.getElementById('filtroGlobalPeriodo');
    const filtro = selectFiltro ? selectFiltro.value : 'mes_atual';
    const hoje = new Date();
    let inicio = new Date(hoje);
    inicio.setHours(0, 0, 0, 0);

    let fim = new Date();
    fim.setHours(23, 59, 59, 999);

    if (filtro === 'dia_atual') {
    } else if (filtro === 'semana_atual') {
        inicio.setDate(inicio.getDate() - inicio.getDay());
    } else if (filtro === 'mes_atual') {
        inicio.setDate(1);
    } else {
        let d = parseInt(filtro) || 30;
        inicio.setDate(inicio.getDate() - d + 1);
    }

    return { inicio: inicio, fim: fim, valorBruto: filtro };
};

window.atualizarKPIsGlobais = function() {
    try {
        if (typeof ordensServico === 'undefined' || !ordensServico || typeof frotasManutencao === 'undefined' || !frotasManutencao) return;

        const mapaOp = window.mapaOperacaoFrota6 || {};
        const cavalosValidos = frotasManutencao
            .filter(f => f.status === 'Ativo' && !window.ehVeiculoReserva(f, mapaOp) && f.categoria && f.categoria.toUpperCase() === 'TRITREM')
            .map(f => window.normalizarPlacaDM(f.cavalo));

        const datas = window.getDatasFiltroGlobal();
        const inicio = datas.inicio;
        const fim = datas.fim;

        let totalOS = 0;
        let abertasOS = 0;
        let concluidasOS = 0;
        let msTotalTempo = 0;
        let osComTempo = 0;

        ordensServico.forEach(os => {
            if (!os.placa || !cavalosValidos.includes(window.normalizarPlacaDM(os.placa))) return;
            if (os.status === 'Agendada') return;

            const dtAbertura = window.corrigirDataSupabase(os.data_abertura);
            if (!dtAbertura) return;

            let dtConclusao = os.data_conclusao ? window.corrigirDataSupabase(os.data_conclusao) : new Date();

            if (dtAbertura <= fim && dtConclusao >= inicio) {
                totalOS++;
                if (os.status === 'Concluída' || os.status === 'Resolvido') {
                    concluidasOS++;
                    if (os.data_abertura && os.data_conclusao) {
                        msTotalTempo += (dtConclusao - dtAbertura);
                        osComTempo++;
                    }
                } else {
                    abertasOS++;
                }
            }
        });

        let taxaConclusao = totalOS > 0 ? ((concluidasOS / totalOS) * 100).toFixed(1) : 0;
        let tempoMedioStr = '0h 0m';

        if (osComTempo > 0) {
            let mediaMs = msTotalTempo / osComTempo;
            let mediaHoras = Math.floor(mediaMs / (1000 * 60 * 60));
            let mediaMinutos = Math.floor((mediaMs % (1000 * 60 * 60)) / (1000 * 60));
            tempoMedioStr = `${mediaHoras}h ${mediaMinutos}m`;
        }

        const elKpiTotal = document.getElementById('kpiTotalOS');
        const elKpiAbertas = document.getElementById('kpiAbertasOS');
        const elKpiConcluidas = document.getElementById('kpiConcluidasOS');
        const elKpiTaxa = document.getElementById('kpiTaxaOS');
        const elKpiTempo = document.getElementById('kpiTempoMedioOS');

        if (elKpiTotal) elKpiTotal.innerText = totalOS;
        if (elKpiAbertas) elKpiAbertas.innerText = abertasOS;
        if (elKpiConcluidas) elKpiConcluidas.innerText = concluidasOS;
        if (elKpiTaxa) elKpiTaxa.innerText = taxaConclusao + '%';
        if (elKpiTempo) elKpiTempo.innerText = tempoMedioStr;

        if (!frotasManutencao || frotasManutencao.length === 0) return;

        let fimParaCalculo = fim > new Date() ? new Date() : fim;
        let msTotalPeriodo = fimParaCalculo - inicio;
        if (msTotalPeriodo <= 0) msTotalPeriodo = 1;

        let msManutencaoComum = 0;
        let msSOS = 0;
        let totalMsDisponivelPeriodo = 0;

        frotasManutencao.forEach(frota => {
            if (frota.status !== 'Ativo' || window.ehVeiculoReserva(frota, mapaOp) || !frota.categoria || frota.categoria.toUpperCase() !== 'TRITREM') return;

            let frotaInicioStr = frota.data_inicial ? String(frota.data_inicial).split('T')[0] : '2026-04-01';
            let dtEntradaVeiculo = new Date(frotaInicioStr + 'T00:00:00');

            let overlapDispInicio = dtEntradaVeiculo > inicio ? dtEntradaVeiculo : inicio;
            if (overlapDispInicio < fimParaCalculo) {
                totalMsDisponivelPeriodo += (fimParaCalculo - overlapDispInicio);
            }

            const placaFrotaNorm = window.normalizarPlacaDM(frota.cavalo);
            const todasOSCavalo = ordensServico.filter(o => window.normalizarPlacaDM(o.placa) === placaFrotaNorm && o.status !== 'Agendada' && o.tipo !== 'Cavalo Disponível S/ Carreta');

            todasOSCavalo.forEach(os => {
                const osInicio = window.corrigirDataSupabase(os.data_abertura);
                if (!osInicio) return;

                let osFim = os.data_conclusao ? window.corrigirDataSupabase(os.data_conclusao) : new Date();

                let inicioValido = osInicio > dtEntradaVeiculo ? osInicio : dtEntradaVeiculo;
                let overlapInicio = inicioValido > inicio ? inicioValido : inicio;
                const overlapFim = osFim < fimParaCalculo ? osFim : fimParaCalculo;

                if (overlapInicio < overlapFim) {
                    const tempoParado = overlapFim - overlapInicio;
                    const tipoOS = (os.tipo || os.tipo_manutencao || '').toUpperCase();
                    const descOS = (os.descricao || '').toUpperCase();
                    const prioridadeOS = (os.prioridade || '').toUpperCase();

                    if (
                        tipoOS.includes('S.O.S') || tipoOS.includes('SOS') || tipoOS.includes('SOCORRO') ||
                        descOS.includes('S.O.S') || descOS.includes('SOS') || descOS.includes('SOCORRO') ||
                        prioridadeOS.includes('EMERGÊNCIA')
                    ) {
                        msSOS += tempoParado;
                    } else {
                        msManutencaoComum += tempoParado;
                    }
                }
            });
        });

        let msManutTotal = msManutencaoComum + msSOS;
        let dispNoPeriodoMs = totalMsDisponivelPeriodo - msManutTotal;
        if (dispNoPeriodoMs < 0) dispNoPeriodoMs = 0;

        const mediaAtivosReal = Math.round(dispNoPeriodoMs / msTotalPeriodo);
        const mediaManutReal = Math.round(msManutencaoComum / msTotalPeriodo);
        const mediaSOSReal = Math.round(msSOS / msTotalPeriodo);

        const percentDMReal = totalMsDisponivelPeriodo > 0 ? (dispNoPeriodoMs / totalMsDisponivelPeriodo) * 100 : 100;

        const elAvgDM = document.getElementById('avgDM');
        const elAvgAtivos = document.getElementById('avgAtivos');
        const elAvgManut = document.getElementById('avgManut');
        const elAvgSOS = document.getElementById('avgSOS');

        if (elAvgDM) elAvgDM.innerText = percentDMReal.toFixed(1) + '%';
        if (elAvgAtivos) elAvgAtivos.innerText = mediaAtivosReal;
        if (elAvgManut) elAvgManut.innerText = mediaManutReal;
        if (elAvgSOS) elAvgSOS.innerText = mediaSOSReal;

    } catch (e) {
        console.error("Erro ao atualizar KPIs Globais:", e);
    }
};

window.dispararFiltrosGlobais = function() {
    try { if (typeof atualizarKPIsGlobais === 'function') atualizarKPIsGlobais(); } catch (e) {}
    try { if (typeof renderizarRelatorioGerencialOS === 'function') renderizarRelatorioGerencialOS(); } catch (e) {}
    try { if (typeof renderizarRankingMotoristas === 'function') renderizarRankingMotoristas(); } catch (e) {}
    try { if (typeof renderizarGraficoEvolucaoDM === 'function') renderizarGraficoEvolucaoDM(); } catch (e) {}
    try { if (typeof renderizarGraficoStatusFrotaHorario === 'function') renderizarGraficoStatusFrotaHorario(); } catch (e) {}
    try { if (typeof renderizarGraficoEvolucaoDMDiaria === 'function') renderizarGraficoEvolucaoDMDiaria(); } catch (e) {}
    try { if (typeof renderizarGraficoEvolucaoDMDiariaGrua === 'function') renderizarGraficoEvolucaoDMDiariaGrua(); } catch (e) {}
    try { if (typeof renderizarGraficoDMOperacional === 'function') renderizarGraficoDMOperacional(); } catch (e) {}
    try { if (typeof renderizarDMIndividual === 'function') renderizarDMIndividual(); } catch (e) {}
    try { if (typeof renderizarDMIndividualGrua === 'function') renderizarDMIndividualGrua(); } catch (e) {}

    const hiddenFiltroTabela = document.getElementById('filtroPeriodoDM');
    if (hiddenFiltroTabela) {
        const elGlobal = document.getElementById('filtroGlobalPeriodo');
        let val = elGlobal ? elGlobal.value : 'mes_atual';
        if (val === 'dia_atual') val = '1';
        else if (val === 'semana_atual') val = '7';

        hiddenFiltroTabela.value = val;
        try { if (typeof renderizarRelatorioDM === 'function') renderizarRelatorioDM(); } catch (e) {}
    }
};

// =================================================================
// FUNÇÕES DOS PAINÉIS DE RANKING E GRÁFICOS (RELATÓRIO GERENCIAL)
// =================================================================

window.renderizarRelatorioGerencialOS = function() {
    try {
        const containerRanking = document.getElementById('rankingCavalosOS');
        const containerOcorrencias = document.getElementById('graficoTipoOS');
        const containerPrioridade = document.getElementById('graficoPrioridadeOS');

        if (typeof ordensServico === 'undefined' || !ordensServico || ordensServico.length === 0) return;

        const datas = window.getDatasFiltroGlobal ? window.getDatasFiltroGlobal() : { inicio: new Date(), fim: new Date() };
        const inicio = datas.inicio;
        const fim = datas.fim;

        if (containerRanking) {
            const contagemPlacas = {};
            ordensServico.forEach(o => {
                if (o.inativa === 1 || o.inativa === '1' || o.inativa === true) return;
                if (!o.placa || o.status === 'Agendada' || o.status === 'Cancelada' || o.tipo === 'Cavalo Disponível S/ Carreta') return;

                let dtAbertura = window.corrigirDataSupabase(o.data_abertura);
                if (dtAbertura && dtAbertura >= inicio && dtAbertura <= fim) {
                    const p = String(o.placa).trim().toUpperCase();
                    contagemPlacas[p] = (contagemPlacas[p] || 0) + 1;
                }
            });

            const top5 = Object.entries(contagemPlacas).sort((a, b) => b[1] - a[1]).slice(0, 5);

            if (top5.length === 0) {
                containerRanking.innerHTML = '<p style="color:#94a3b8; text-align:center; padding: 20px;">Nenhuma ocorrência no período.</p>';
            } else {
                containerRanking.innerHTML = top5.map((item, index) => {
                    const placa = item[0], qtd = item[1];
                    let cor = index === 0 ? '#ef4444' : index === 1 ? '#f97316' : index === 2 ? '#facc15' : 'var(--ccol-blue-bright)';

                    return `
                    <div onclick="abrirModalHistoricoPlacaGerencial('${placa}')" style="display: flex; justify-content: space-between; align-items: center; background: rgba(0,0,0,0.2); padding: 12px 15px; margin-bottom: 8px; border-radius: 8px; border-left: 4px solid ${cor}; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='rgba(0,0,0,0.2)'" title="Clique para ver detalhes das O.S. deste veículo">
                        <div style="display: flex; align-items: center; gap: 10px;">
                            <span style="font-size: 1.2rem; font-weight: bold; color: ${cor};">#${index + 1}</span>
                            <span style="font-size: 1.1rem; font-weight: bold; color: white;">${placa}</span>
                        </div>
                        <div style="display: flex; align-items: center; gap: 10px;">
                            <div style="font-size: 1.2rem; font-weight: 900; color: white;">${qtd} <span style="font-size: 0.8rem; font-weight: normal; color: #94a3b8;">O.S.</span></div>
                            <i class="fas fa-search-plus" style="color: ${cor}; opacity: 0.7;"></i>
                        </div>
                    </div>`;
                }).join('');
            }
        }

        if (containerOcorrencias && typeof echarts !== 'undefined') {
            const contagemTipos = {};
            ordensServico.forEach(o => {
                if (o.inativa === 1 || o.inativa === '1' || o.inativa === true) return;
                if (!o.placa || o.status === 'Agendada' || o.status === 'Cancelada' || o.tipo === 'Cavalo Disponível S/ Carreta') return;

                let dtAbertura = window.corrigirDataSupabase(o.data_abertura);
                if (dtAbertura && dtAbertura >= inicio && dtAbertura <= fim) {
                    const tipo = o.tipo || 'Outros';
                    contagemTipos[tipo] = (contagemTipos[tipo] || 0) + 1;
                }
            });

            const keys = Object.keys(contagemTipos).sort((a, b) => contagemTipos[a] - contagemTipos[b]);
            const values = keys.map(k => contagemTipos[k]);

            let myChartTipos = echarts.getInstanceByDom(containerOcorrencias) || echarts.init(containerOcorrencias);
            myChartTipos.setOption({
                backgroundColor: 'transparent',
                tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
                grid: { top: '5%', left: '3%', right: '10%', bottom: '5%', containLabel: true },
                xAxis: { type: 'value', splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } }, axisLabel: { color: '#94a3b8' } },
                yAxis: { type: 'category', data: keys, axisLabel: { color: '#ffffff', width: 120, overflow: 'truncate' } },
                series: [{ name: 'Quantidade', type: 'bar', data: values, itemStyle: { color: 'var(--ccol-blue-bright)', borderRadius: [0, 4, 4, 0] }, label: { show: true, position: 'right', color: '#fff', fontWeight: 'bold' } }]
            });
            window.addEventListener('resize', () => myChartTipos.resize());
        }

        if (containerPrioridade && typeof echarts !== 'undefined') {
            const contagemPri = { 'Urgente': 0, 'Alta': 0, 'Normal': 0, 'Baixa': 0 };
            ordensServico.forEach(o => {
                if (o.inativa === 1 || o.inativa === '1' || o.inativa === true) return;
                if (!o.placa || o.status === 'Agendada' || o.status === 'Cancelada' || o.tipo === 'Cavalo Disponível S/ Carreta') return;

                let dtAbertura = window.corrigirDataSupabase(o.data_abertura);
                if (dtAbertura && dtAbertura >= inicio && dtAbertura <= fim) {
                    const pri = o.prioridade || 'Normal';
                    if (contagemPri[pri] !== undefined) contagemPri[pri]++;
                    else contagemPri['Normal']++;
                }
            });

            const dataPie = [
                { value: contagemPri['Urgente'], name: 'Urgente', itemStyle: { color: '#ef4444' } },
                { value: contagemPri['Alta'], name: 'Alta', itemStyle: { color: '#f97316' } },
                { value: contagemPri['Normal'], name: 'Normal', itemStyle: { color: '#3b82f6' } },
                { value: contagemPri['Baixa'], name: 'Baixa', itemStyle: { color: '#10b981' } }
            ].filter(d => d.value > 0);

            let myChartPri = echarts.getInstanceByDom(containerPrioridade) || echarts.init(containerPrioridade);
            myChartPri.setOption({
                backgroundColor: 'transparent', tooltip: { trigger: 'item' }, legend: { bottom: '0', textStyle: { color: '#ffffff' } },
                series: [{ name: 'Prioridade', type: 'pie', radius: ['40%', '70%'], avoidLabelOverlap: false, label: { show: false, position: 'center' }, emphasis: { label: { show: true, fontSize: '18', fontWeight: 'bold', color: '#fff' } }, labelLine: { show: false }, data: dataPie }]
            });
            window.addEventListener('resize', () => myChartPri.resize());
        }

    } catch (e) {
        console.error("Erro na renderização dos painéis:", e);
    }
};

window.abrirModalHistoricoPlacaGerencial = function(placaBusca) {
    const os = window.ordensServico || [];
    const datas = window.getDatasFiltroGlobal ? window.getDatasFiltroGlobal() : { inicio: new Date(), fim: new Date() };
    const inicio = datas.inicio;
    const fim = datas.fim;

    const historicoPlaca = os.filter(o => {
        if (o.inativa === 1 || o.inativa === '1' || o.inativa === true) return false;

        const p = String(o.placa || o.placa_cavalo || o.veiculo || o.cavalo || '').trim().toUpperCase();
        if (p !== placaBusca) return false;
        if (o.status === 'Agendada' || o.status === 'Cancelada' || o.tipo === 'Cavalo Disponível S/ Carreta') return false;

        let dtAbertura = o.data_abertura ? window.corrigirDataSupabase(o.data_abertura) : null;
        if (!dtAbertura) return false;

        return (dtAbertura >= inicio && dtAbertura <= fim);
    }).sort((a, b) => window.corrigirDataSupabase(b.data_abertura) - window.corrigirDataSupabase(a.data_abertura));

    let htmlTabela = '';

    if (historicoPlaca.length === 0) {
        htmlTabela = '<tr><td colspan="5" style="text-align: center; padding: 20px; color: #94a3b8;">Nenhum dado encontrado para esta placa no período selecionado.</td></tr>';
    } else {
        htmlTabela = historicoPlaca.map(o => {
            let dataStr = '--/--/----';
            if (o.data_abertura) {
                const dt = window.corrigirDataSupabase(o.data_abertura);
                dataStr = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')} - ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
            }

            return `
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.05); background: rgba(0,0,0,0.1);">
                    <td style="padding: 12px; color: #fff; font-weight: bold; white-space: nowrap;">#${o.numero_os || o.id}</td>
                    <td style="padding: 12px; color: #94a3b8; white-space: nowrap;">${dataStr}</td>
                    <td style="padding: 12px; color: #3b82f6; font-weight: bold; white-space: nowrap;">${o.tipo || 'Não Definido'}</td>
                    <td style="padding: 12px; color: #10b981; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 120px;" title="${o.motorista || '-'}">${o.motorista || '-'}</td>
                    <td style="padding: 12px; color: #cbd5e1; font-size: 0.85rem;">${o.problema || o.observacoes || 'Sem descrição.'}</td>
                </tr>
            `;
        }).join('');
    }

    const modalHtml = `
        <div id="modalRankingPlacaGerencial" style="position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.8); backdrop-filter: blur(5px); z-index: 9999; display: flex; align-items: center; justify-content: center;">
            <div style="background: #1e293b; border: 1px solid #ef4444; border-radius: 12px; width: 95%; max-width: 1400px; max-height: 85vh; display: flex; flex-direction: column; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
                
                <div style="padding: 15px 20px; border-bottom: 1px solid rgba(255,255,255,0.1); display: flex; justify-content: space-between; align-items: center; background: rgba(239,68,68,0.1); border-radius: 12px 12px 0 0;">
                    <h3 style="color: #fff; margin: 0; font-size: 1.2rem; display: flex; align-items: center; gap: 10px;">
                        <i class="fas fa-truck-monster" style="color: #ef4444;"></i> Histórico de O.S. (Período Global) - <span style="color: #ef4444; font-weight: 900; font-size: 1.4rem;">${placaBusca}</span>
                    </h3>
                    <button onclick="document.getElementById('modalRankingPlacaGerencial').remove()" style="background: transparent; border: none; color: #94a3b8; font-size: 1.5rem; cursor: pointer; transition: 0.2s;" onmouseover="this.style.color='#ef4444'" onmouseout="this.style.color='#94a3b8'">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                
                <div style="padding: 20px; overflow-y: auto; flex: 1;" class="custom-scrollbar">
                    <table style="width: 100%; border-collapse: collapse; text-align: left;">
                        <thead style="background: rgba(0,0,0,0.3);">
                            <tr>
                                <th style="padding: 12px; color: #94a3b8; text-transform: uppercase; font-size: 0.8rem; font-weight: bold; white-space: nowrap;">Nº O.S</th>
                                <th style="padding: 12px; color: #94a3b8; text-transform: uppercase; font-size: 0.8rem; font-weight: bold; white-space: nowrap;">Abertura</th>
                                <th style="padding: 12px; color: #94a3b8; text-transform: uppercase; font-size: 0.8rem; font-weight: bold; white-space: nowrap;">Classificação</th>
                                <th style="padding: 12px; color: #94a3b8; text-transform: uppercase; font-size: 0.8rem; font-weight: bold; white-space: nowrap;">Motorista</th>
                                <th style="padding: 12px; color: #94a3b8; text-transform: uppercase; font-size: 0.8rem; font-weight: bold;">Descrição do Problema</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${htmlTabela}
                        </tbody>
                    </table>
                </div>
                
            </div>
        </div>
    `;

    const modalAntigo = document.getElementById('modalRankingPlacaGerencial');
    if (modalAntigo) modalAntigo.remove();
    document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.renderizarRankingMotoristas = function() {
    const container = document.getElementById('rankingMotoristasOS');
    if (!container) return;

    const os = window.ordensServico || [];
    const datas = window.getDatasFiltroGlobal ? window.getDatasFiltroGlobal() : { inicio: new Date(), fim: new Date() };
    const inicio = datas.inicio;
    const fim = datas.fim;

    const contagem = {};

    os.forEach(o => {
        if (o.inativa === 1 || o.inativa === '1' || o.inativa === true) return;
        if (!o.motorista || o.motorista.trim() === '-' || o.motorista.trim() === '') return;
        if (o.status === 'Agendada' || o.status === 'Cancelada' || o.tipo === 'Cavalo Disponível S/ Carreta') return;

        let dtAbertura = o.data_abertura ? window.corrigirDataSupabase(o.data_abertura) : null;
        if (!dtAbertura) return;

        if (dtAbertura >= inicio && dtAbertura <= fim) {
            const motorista = String(o.motorista).trim().toUpperCase();

            if (motorista.includes('N/A') || motorista.includes('APENAS GO') || motorista.includes('NAO INFORMADO')) return;

            contagem[motorista] = (contagem[motorista] || 0) + 1;
        }
    });

    const top5 = Object.entries(contagem).sort((a, b) => b[1] - a[1]).slice(0, 5);

    if (top5.length === 0) {
        container.innerHTML = '<p style="color:#94a3b8; text-align:center; padding: 20px;">Nenhum registro no período.</p>';
        return;
    }

    container.innerHTML = top5.map((item, index) => {
        const nome = item[0], qtd = item[1];
        let cor = index === 0 ? '#ef4444' : index === 1 ? '#f97316' : index === 2 ? '#facc15' : '#10b981';

        return `
        <div onclick="abrirModalHistoricoMotoristaGerencial('${nome.replace(/'/g, "\\'")}')" style="display: flex; justify-content: space-between; align-items: center; background: rgba(0,0,0,0.2); padding: 12px 15px; margin-bottom: 8px; border-radius: 8px; border-left: 4px solid ${cor}; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='rgba(0,0,0,0.2)'" title="Clique para ver todas as O.S. abertas por este motorista">
            <div style="display: flex; align-items: center; gap: 10px; overflow: hidden;">
                <span style="font-size: 1.2rem; font-weight: bold; color: ${cor}; flex-shrink: 0;">#${index + 1}</span>
                <span style="font-size: 0.95rem; font-weight: bold; color: white; white-space: normal; word-break: break-word;">${nome}</span>
            </div>
            <div style="display: flex; align-items: center; gap: 10px; flex-shrink: 0;">
                <div style="font-size: 1.2rem; font-weight: 900; color: white;">${qtd} <span style="font-size: 0.8rem; font-weight: normal; color: #94a3b8;">O.S.</span></div>
                <i class="fas fa-search-plus" style="color: ${cor}; opacity: 0.7;"></i>
            </div>
        </div>`;
    }).join('');
};

window.abrirModalHistoricoMotoristaGerencial = function(motoristaBusca) {
    const os = window.ordensServico || [];
    const datas = window.getDatasFiltroGlobal ? window.getDatasFiltroGlobal() : { inicio: new Date(), fim: new Date() };
    const inicio = datas.inicio;
    const fim = datas.fim;

    const historicoMotorista = os.filter(o => {
        if (o.inativa === 1 || o.inativa === '1' || o.inativa === true) return false;

        const mot = String(o.motorista || '').trim().toUpperCase();
        if (mot !== motoristaBusca.toUpperCase()) return false;
        if (o.status === 'Agendada' || o.status === 'Cancelada' || o.tipo === 'Cavalo Disponível S/ Carreta') return false;

        let dtAbertura = o.data_abertura ? window.corrigirDataSupabase(o.data_abertura) : null;
        if (!dtAbertura) return false;

        return (dtAbertura >= inicio && dtAbertura <= fim);
    }).sort((a, b) => window.corrigirDataSupabase(b.data_abertura) - window.corrigirDataSupabase(a.data_abertura));

    let htmlTabela = '';

    if (historicoMotorista.length === 0) {
        htmlTabela = '<tr><td colspan="5" style="text-align: center; padding: 20px; color: #94a3b8;">Nenhum dado encontrado para este motorista no período selecionado.</td></tr>';
    } else {
        htmlTabela = historicoMotorista.map(o => {
            let dataStr = '--/--/----';
            if (o.data_abertura) {
                const dt = window.corrigirDataSupabase(o.data_abertura);
                dataStr = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')} - ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
            }

            return `
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.05); background: rgba(0,0,0,0.1);">
                    <td style="padding: 12px; color: #fff; font-weight: bold; white-space: nowrap;">#${o.numero_os || o.id}</td>
                    <td style="padding: 12px; color: #94a3b8; white-space: nowrap;">${dataStr}</td>
                    <td style="padding: 12px; color: #3b82f6; font-weight: bold; white-space: nowrap;">${o.tipo || 'Não Definido'}</td>
                    <td style="padding: 12px; color: #facc15; font-weight: bold; white-space: nowrap;">${o.placa || o.veiculo || o.cavalo || '-'}</td>
                    <td style="padding: 12px; color: #cbd5e1; font-size: 0.85rem;">${o.problema || o.observacoes || 'Sem descrição.'}</td>
                </tr>
            `;
        }).join('');
    }

    const modalHtml = `
        <div id="modalRankingMotoristaGerencial" style="position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.8); backdrop-filter: blur(5px); z-index: 9999; display: flex; align-items: center; justify-content: center;">
            <div style="background: #1e293b; border: 1px solid #10b981; border-radius: 12px; width: 95%; max-width: 1400px; max-height: 85vh; display: flex; flex-direction: column; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
                
                <div style="padding: 15px 20px; border-bottom: 1px solid rgba(255,255,255,0.1); display: flex; justify-content: space-between; align-items: center; background: rgba(16,185,129,0.1); border-radius: 12px 12px 0 0;">
                    <h3 style="color: #fff; margin: 0; font-size: 1.2rem; display: flex; align-items: center; gap: 10px;">
                        <i class="fas fa-user-hard-hat" style="color: #10b981;"></i> O.S. Abertas pelo Motorista (Período Global) - <span style="color: #10b981; font-weight: 900; font-size: 1.4rem;">${motoristaBusca}</span>
                    </h3>
                    <button onclick="document.getElementById('modalRankingMotoristaGerencial').remove()" style="background: transparent; border: none; color: #94a3b8; font-size: 1.5rem; cursor: pointer; transition: 0.2s;" onmouseover="this.style.color='#ef4444'" onmouseout="this.style.color='#94a3b8'">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                
                <div style="padding: 20px; overflow-y: auto; flex: 1;" class="custom-scrollbar">
                    <table style="width: 100%; border-collapse: collapse; text-align: left;">
                        <thead style="background: rgba(0,0,0,0.3);">
                            <tr>
                                <th style="padding: 12px; color: #94a3b8; text-transform: uppercase; font-size: 0.8rem; font-weight: bold; white-space: nowrap;">Nº O.S</th>
                                <th style="padding: 12px; color: #94a3b8; text-transform: uppercase; font-size: 0.8rem; font-weight: bold; white-space: nowrap;">Abertura</th>
                                <th style="padding: 12px; color: #94a3b8; text-transform: uppercase; font-size: 0.8rem; font-weight: bold; white-space: nowrap;">Classificação</th>
                                <th style="padding: 12px; color: #94a3b8; text-transform: uppercase; font-size: 0.8rem; font-weight: bold; white-space: nowrap;">Veículo / Placa</th>
                                <th style="padding: 12px; color: #94a3b8; text-transform: uppercase; font-size: 0.8rem; font-weight: bold;">Descrição do Problema</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${htmlTabela}
                        </tbody>
                    </table>
                </div>
                
            </div>
        </div>
    `;

    const modalAntigo = document.getElementById('modalRankingMotoristaGerencial');
    if (modalAntigo) modalAntigo.remove();
    document.body.insertAdjacentHTML('beforeend', modalHtml);
};

// Inicia as renderizações
setInterval(() => {
    if (typeof ordensServico === 'undefined' || !ordensServico || ordensServico.length === 0) return;
    if (typeof frotasManutencao === 'undefined' || !frotasManutencao || frotasManutencao.length === 0) return;

    const tableEl = document.getElementById('tabelaRelatorioDM');
    if (tableEl && typeof window.renderizarRelatorioDM === 'function' && !tableEl.getAttribute('data-rendered')) {
        tableEl.setAttribute('data-rendered', 'true');
        window.renderizarRelatorioDM();
    }
    const rankEl = document.getElementById('rankingCavalosOS');
    if (rankEl && typeof window.renderizarRelatorioGerencialOS === 'function' && !rankEl.getAttribute('data-rendered')) {
        rankEl.setAttribute('data-rendered', 'true');
        window.renderizarRelatorioGerencialOS();
    }
    const rankMot = document.getElementById('rankingMotoristasOS');
    if (rankMot && typeof window.renderizarRankingMotoristas === 'function' && !rankMot.getAttribute('data-rendered')) {
        rankMot.setAttribute('data-rendered', 'true');
        window.renderizarRankingMotoristas();
    }
}, 1000);

setInterval(() => {
    if (typeof ordensServico === 'undefined' || !ordensServico || ordensServico.length === 0) return;
    if (typeof window.carregarHistoricoStatusFrota === 'function') window.carregarHistoricoStatusFrota(true);
    if (window.isFilialEunapolis6 && window.isFilialEunapolis6() && typeof window.carregarMapaOperacaoFilial6 === 'function') {
        window.carregarMapaOperacaoFilial6(true).then(() => {
            if (typeof window.renderizarGraficoStatusFrotaHorario === 'function') window.renderizarGraficoStatusFrotaHorario();
        });
    }
    if (typeof window.renderizarRelatorioDM === 'function') window.renderizarRelatorioDM();
    if (typeof window.renderizarRelatorioGerencialOS === 'function') window.renderizarRelatorioGerencialOS();
    if (typeof window.renderizarRankingMotoristas === 'function') window.renderizarRankingMotoristas();
}, 60000);