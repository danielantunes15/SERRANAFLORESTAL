// =================================================================
// GRÁFICOS HORÁRIOS: EVOLUÇÃO DM + DISPONIBILIDADE HORÁRIA (BA/MG E RESERVAS)
// =================================================================

function _normPlacaDMH(valor) {
    if (typeof window.normalizarPlacaDM === 'function') return window.normalizarPlacaDM(valor);
    return String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
}

function _obterOpFrota6DMH(frota, mapaOp) {
    if (typeof window.obterOperacaoFrota6 === 'function') return window.obterOperacaoFrota6(frota, mapaOp);
    if (!frota || !mapaOp) return '';
    const p = _normPlacaDMH(frota.cavalo || frota.placa);
    return (p && mapaOp[p]) || mapaOp[String(frota.id)] || '';
}

function _ehReservaDMH(frota, mapaOp) {
    if (typeof window.ehVeiculoReserva === 'function') return window.ehVeiculoReserva(frota, mapaOp);
    if (!frota) return false;
    const st = String(frota.status || '').toUpperCase();
    const op = String(_obterOpFrota6DMH(frota, mapaOp) || '').toUpperCase();
    return st.includes('RESERVA') || op === 'RESERVA';
}

window.renderizarGraficoEvolucaoDM = function() {
    try {
        if (typeof frotasManutencao === 'undefined' || !frotasManutencao || frotasManutencao.length === 0) return;

        const mapaOp = window.mapaOperacaoFrota6 || {};
        const agora = new Date();
        let dataBase = new Date();
        let ehHoje = true;

        const labelsX = [];
        const dadosLinhaDM = [];

        const msPorHora = 60 * 60 * 1000;

        let horaLimite = 23;
        if (ehHoje) {
            horaLimite = agora.getHours();
        }

        for (let i = 0; i <= horaLimite; i++) {
            const inicioHora = new Date(dataBase.getFullYear(), dataBase.getMonth(), dataBase.getDate(), i, 0, 0, 0);
            const fimHora = new Date(dataBase.getFullYear(), dataBase.getMonth(), dataBase.getDate(), i, 59, 59, 999);

            let totalMsDisponivelNestaHora = 0;
            let msManutencaoNestaHora = 0;

            frotasManutencao.forEach(frota => {
                if (frota.status !== 'Ativo' || _ehReservaDMH(frota, mapaOp) || !frota.categoria || frota.categoria.toUpperCase() !== 'TRITREM') return;

                let frotaInicioStr = frota.data_inicial ? String(frota.data_inicial).split('T')[0] : '2026-04-01';
                let dtEntradaVeiculo = new Date(frotaInicioStr + 'T00:00:00');

                let overlapDispInicio = dtEntradaVeiculo > inicioHora ? dtEntradaVeiculo : inicioHora;
                if (overlapDispInicio < fimHora) {
                    totalMsDisponivelNestaHora += (fimHora - overlapDispInicio);
                }

                let manutencaoCavalo = 0;
                const placaFrotaNorm = _normPlacaDMH(frota.cavalo);
                const todasOSCavalo = ordensServico.filter(o => _normPlacaDMH(o.placa) === placaFrotaNorm && o.status !== 'Agendada' && o.tipo !== 'Cavalo Disponível S/ Carreta');

                todasOSCavalo.forEach(os => {
                    const osInicio = window.corrigirDataSupabase(os.data_abertura);
                    if (!osInicio) return;

                    let osFim = os.data_conclusao ? window.corrigirDataSupabase(os.data_conclusao) : agora;

                    let inicioValido = osInicio > dtEntradaVeiculo ? osInicio : dtEntradaVeiculo;
                    const overlapInicio = inicioValido > inicioHora ? inicioValido : inicioHora;
                    const overlapFim = osFim < fimHora ? osFim : fimHora;

                    if (overlapInicio < overlapFim) {
                        manutencaoCavalo += (overlapFim - overlapInicio);
                    }
                });

                if (manutencaoCavalo > msPorHora) manutencaoCavalo = msPorHora;
                msManutencaoNestaHora += manutencaoCavalo;
            });

            let dispNestaHora = totalMsDisponivelNestaHora - msManutencaoNestaHora;
            if (dispNestaHora < 0) dispNestaHora = 0;

            let percentDM = totalMsDisponivelNestaHora > 0 ? (dispNestaHora / totalMsDisponivelNestaHora) * 100 : 100;

            labelsX.push(`${String(i).padStart(2, '0')}:00`);
            dadosLinhaDM.push(percentDM.toFixed(2));
        }

        if (typeof echarts === 'undefined') return;
        const chartDomLinha = document.getElementById('graficoEvolucaoDM');
        if (chartDomLinha) {
            let myChartLinha = echarts.getInstanceByDom(chartDomLinha);
            if (!myChartLinha) myChartLinha = echarts.init(chartDomLinha);

            const optionLinha = {
                backgroundColor: 'transparent',
                tooltip: { trigger: 'axis', formatter: '{b} <br/> DM Geral: {c}%' },
                grid: { left: '3%', right: '4%', bottom: '3%', containLabel: true },
                xAxis: {
                    type: 'category',
                    boundaryGap: false,
                    data: labelsX,
                    axisLabel: { color: '#ffffff', fontWeight: 'bold' }
                },
                yAxis: {
                    type: 'value',
                    min: 0,
                    max: 100,
                    axisLabel: { formatter: '{value}%', color: '#ffffff', fontWeight: 'bold' },
                    splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } }
                },
                series: [{
                    name: 'DM Horária',
                    type: 'line',
                    data: dadosLinhaDM,
                    smooth: true,
                    label: {
                        show: true, position: 'top', formatter: '{c}%', color: '#e2e8f0', fontSize: 13, fontWeight: 'bold'
                    },
                    itemStyle: { color: '#3b82f6' },
                    lineStyle: { width: 4 },
                    areaStyle: {
                        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                            { offset: 0, color: 'rgba(59, 130, 246, 0.4)' },
                            { offset: 1, color: 'rgba(59, 130, 246, 0)' }
                        ])
                    }
                }]
            };

            myChartLinha.setOption(optionLinha);
            window.addEventListener('resize', () => myChartLinha.resize());
        }
    } catch (e) {
        console.error("Erro na DM Evolução Diária:", e);
    }
};

window.renderizarGraficoStatusFrotaHorario = function() {
    try {
        if (typeof frotasManutencao === 'undefined' || !frotasManutencao || frotasManutencao.length === 0) return;

        const ehFilial6 = typeof window.isFilialEunapolis6 === 'function' ? window.isFilialEunapolis6() : false;

        if (ehFilial6 && window.mapaOperacaoFrota6 === null && !window.carregandoOperacaoFrota6 && typeof window.carregarMapaOperacaoFilial6 === 'function') {
            Promise.resolve(window.carregarMapaOperacaoFilial6()).then(() => {
                window.renderizarGraficoStatusFrotaHorario();
                if (typeof window.atualizarKPIsGlobais === 'function') window.atualizarKPIsGlobais();
                if (typeof window.renderizarGraficoEvolucaoDM === 'function') window.renderizarGraficoEvolucaoDM();
                if (typeof window.renderizarGraficoEvolucaoDMDiaria === 'function') window.renderizarGraficoEvolucaoDMDiaria();
                if (typeof window.renderizarRelatorioDM === 'function') window.renderizarRelatorioDM();
            });
        }

        if (window.historicoStatusFrota === null && !window.carregandoHistoricoStatusFrota && typeof window.carregarHistoricoStatusFrota === 'function') {
            Promise.resolve(window.carregarHistoricoStatusFrota()).then(() => {
                window.renderizarGraficoStatusFrotaHorario();
            });
        }

        const mapaOp = window.mapaOperacaoFrota6 || {};

        const agora = new Date();
        let dataBase = new Date();
        let ehHoje = true;

        const inputData = document.getElementById('filtroDataEspecificaHoraria');
        if (inputData && inputData.value) {
            const partesData = inputData.value.split('-');
            if (partesData.length === 3) {
                dataBase = new Date(partesData[0], partesData[1] - 1, partesData[2]);
                ehHoje = (dataBase.getDate() === agora.getDate() &&
                          dataBase.getMonth() === agora.getMonth() &&
                          dataBase.getFullYear() === agora.getFullYear());
            }
        } else if (inputData && !inputData.value) {
            const mesStr = String(agora.getMonth() + 1).padStart(2, '0');
            const diaStr = String(agora.getDate()).padStart(2, '0');
            inputData.value = `${agora.getFullYear()}-${mesStr}-${diaStr}`;
        }

        const labelsX = [];
        const dadosBarraAtivos = [];
        const dadosBarraAtivosBA = [];
        const dadosBarraAtivosMG = [];
        const dadosBarraReservas = [];
        const dadosBarraManut = [];
        const dadosBarraSOS = [];
        const dadosBarraGruaDisp = [];

        let horaLimite = 23;
        if (ehHoje) {
            horaLimite = agora.getHours();
        }

        for (let i = 0; i <= horaLimite; i++) {
            const inicioHora = new Date(dataBase.getFullYear(), dataBase.getMonth(), dataBase.getDate(), i, 0, 0, 0);
            const fimHora = new Date(dataBase.getFullYear(), dataBase.getMonth(), dataBase.getDate(), i, 59, 59, 999);
            const instanteReferencia = (ehHoje && i === agora.getHours()) ? agora : fimHora;

            let qtdFrotaAtivaHora = 0;
            let qtdAtivosBAHora = 0;
            let qtdAtivosMGHora = 0;
            let qtdReservasHora = 0;
            let qtdEmManutencao = 0;
            let qtdEmSOS = 0;
            let qtdGruaDisp = 0;

            frotasManutencao.forEach(frota => {
                const cat = String(frota.categoria || '').toUpperCase();
                if (cat !== 'TRITREM' && cat !== 'GRUA') return;

                let frotaInicioStr = frota.data_inicial ? String(frota.data_inicial).split('T')[0] : '2026-04-01';
                let dtEntradaVeiculo = new Date(frotaInicioStr + 'T00:00:00');
                if (dtEntradaVeiculo > fimHora) return;

                const statusNaHora = String(
                    typeof window.obterStatusFrotaNoInstante === 'function'
                        ? window.obterStatusFrotaNoInstante(frota, instanteReferencia, mapaOp)
                        : (_ehReservaDMH(frota, mapaOp) ? 'Reserva' : (frota.status || 'Ativo'))
                ).toUpperCase();
                if (statusNaHora === 'INATIVO') return;

                const isReservaNaHora = statusNaHora.includes('RESERVA');

                let teveManutencaoComum = false;
                let teveSOS = false;

                const placaFrotaNorm = _normPlacaDMH(frota.cavalo);
                const todasOSCavalo = ordensServico.filter(o => _normPlacaDMH(o.placa) === placaFrotaNorm && o.tipo !== 'Cavalo Disponível S/ Carreta');

                todasOSCavalo.forEach(os => {
                    const osInicio = window.corrigirDataSupabase(os.data_abertura);
                    if (!osInicio) return;

                    let osFim = os.data_conclusao ? window.corrigirDataSupabase(os.data_conclusao) : agora;

                    let inicioValido = osInicio > dtEntradaVeiculo ? osInicio : dtEntradaVeiculo;
                    const overlapInicio = inicioValido > inicioHora ? inicioValido : inicioHora;
                    const overlapFim = osFim < fimHora ? osFim : fimHora;

                    if (overlapInicio < overlapFim && os.status !== 'Agendada') {
                        const tipoOS = (os.tipo || os.tipo_manutencao || '').toUpperCase();
                        const descOS = (os.descricao || '').toUpperCase();
                        const prioridadeOS = (os.prioridade || '').toUpperCase();

                        if (
                            tipoOS.includes('S.O.S') || tipoOS.includes('SOS') || tipoOS.includes('SOCORRO') ||
                            descOS.includes('S.O.S') || descOS.includes('SOS') || descOS.includes('SOCORRO') ||
                            prioridadeOS.includes('EMERGÊNCIA')
                        ) {
                            teveSOS = true;
                        } else {
                            teveManutencaoComum = true;
                        }
                    }
                });

                if (isReservaNaHora) {
                    if (cat === 'TRITREM' && !teveSOS && !teveManutencaoComum) {
                        qtdReservasHora++;
                    }
                } else if (cat === 'TRITREM') {
                    qtdFrotaAtivaHora++;
                    if (teveSOS) {
                        qtdEmSOS++;
                    } else if (teveManutencaoComum) {
                        qtdEmManutencao++;
                    } else if (ehFilial6) {
                        const opFrota = _obterOpFrota6DMH(frota, mapaOp) || 'BA';
                        if (opFrota === 'MG') qtdAtivosMGHora++;
                        else qtdAtivosBAHora++;
                    }
                } else if (cat === 'GRUA') {
                    if (!teveSOS && !teveManutencaoComum) {
                        qtdGruaDisp++;
                    }
                }
            });

            let qtdAtivos = qtdFrotaAtivaHora - qtdEmManutencao - qtdEmSOS;
            if (qtdAtivos < 0) qtdAtivos = 0;

            labelsX.push(`${String(i).padStart(2, '0')}:00`);
            dadosBarraAtivos.push(qtdAtivos);
            dadosBarraAtivosBA.push(qtdAtivosBAHora);
            dadosBarraAtivosMG.push(qtdAtivosMGHora);
            dadosBarraReservas.push(qtdReservasHora);
            dadosBarraManut.push(qtdEmManutencao);
            dadosBarraSOS.push(qtdEmSOS);
            dadosBarraGruaDisp.push(qtdGruaDisp);
        }

        // Cards em tempo real (momento atual): Ativos Agora (BA / MG) e Carros Reservas (Atual)
        let atualAtivosBA = 0;
        let atualAtivosMG = 0;
        let atualCarrosReservas = 0;

        frotasManutencao.forEach(frota => {
            const cat = String(frota.categoria || '').toUpperCase();
            if (cat !== 'TRITREM') return;

            const statusAtual = String(frota.status || 'Ativo').toUpperCase();
            if (statusAtual === 'INATIVO') return;

            const isReservaAtual = statusAtual.includes('RESERVA') || _ehReservaDMH(frota, mapaOp);
            const placaFrotaNorm = _normPlacaDMH(frota.cavalo);

            const temOSAbertaAgora = ordensServico.some(os => {
                if (_normPlacaDMH(os.placa) !== placaFrotaNorm) return false;
                if (os.status === 'Agendada' || os.status === 'Cancelada' || os.status === 'Concluída' || os.status === 'Resolvido') return false;
                if (os.tipo === 'Cavalo Disponível S/ Carreta') return false;
                if (os.data_conclusao) return false;
                return true;
            });

            if (temOSAbertaAgora) return;

            if (isReservaAtual) {
                atualCarrosReservas++;
            } else {
                const opFrota = _obterOpFrota6DMH(frota, mapaOp) || String(frota.operacao || 'BA').toUpperCase();
                if (opFrota === 'MG') atualAtivosMG++;
                else atualAtivosBA++;
            }
        });

        const elAtualBA = document.getElementById('atualAtivosBA');
        const elAtualMG = document.getElementById('atualAtivosMG');
        const elAtualReservas = document.getElementById('atualCarrosReservas');
        if (elAtualBA) elAtualBA.innerText = atualAtivosBA;
        if (elAtualMG) elAtualMG.innerText = atualAtivosMG;
        if (elAtualReservas) elAtualReservas.innerText = atualCarrosReservas;

        let msTotalDiaCalc = 24 * 60 * 60 * 1000;
        let inicioDiaCalc = new Date(dataBase.getFullYear(), dataBase.getMonth(), dataBase.getDate(), 0, 0, 0, 0);
        let fimParaCalculoTotal = new Date(dataBase.getFullYear(), dataBase.getMonth(), dataBase.getDate(), 23, 59, 59, 999);

        if (ehHoje) {
            msTotalDiaCalc = agora - inicioDiaCalc;
            fimParaCalculoTotal = agora;
        }

        if (msTotalDiaCalc > 0) {
            let totalMsDisponivelDia = 0;
            let totalMsDisponivelDiaBA = 0;
            let totalMsDisponivelDiaMG = 0;
            let msManutencaoComumDia = 0;
            let msSOSDia = 0;
            let msManutTotalBA = 0;
            let msManutTotalMG = 0;

            let totalVeiculosManutencaoDia = 0;
            let totalVeiculosSOSDia = 0;

            let totalMsDisponivelDiaGrua = 0;
            let msManutencaoGruaDia = 0;

            frotasManutencao.forEach(frota => {
                if (frota.status !== 'Ativo' || !frota.categoria) return;
                if (_ehReservaDMH(frota, mapaOp)) return;
                const cat = frota.categoria.toUpperCase();
                if (cat !== 'TRITREM' && cat !== 'GRUA') return;

                let frotaInicioStr = frota.data_inicial ? String(frota.data_inicial).split('T')[0] : '2026-04-01';
                let dtEntradaVeiculo = new Date(frotaInicioStr + 'T00:00:00');

                let overlapDispInicio = dtEntradaVeiculo > inicioDiaCalc ? dtEntradaVeiculo : inicioDiaCalc;
                let tempoDisp = 0;
                if (overlapDispInicio < fimParaCalculoTotal) {
                    tempoDisp = (fimParaCalculoTotal - overlapDispInicio);
                }

                let manutComumCavalo = 0;
                let sosCavalo = 0;
                const placaFrotaNorm = _normPlacaDMH(frota.cavalo);
                const todasOSCavalo = ordensServico.filter(o => _normPlacaDMH(o.placa) === placaFrotaNorm && o.status !== 'Agendada' && o.tipo !== 'Cavalo Disponível S/ Carreta');

                todasOSCavalo.forEach(os => {
                    const osInicio = window.corrigirDataSupabase(os.data_abertura);
                    if (!osInicio) return;

                    let osFim = os.data_conclusao ? window.corrigirDataSupabase(os.data_conclusao) : agora;

                    let inicioValido = osInicio > dtEntradaVeiculo ? osInicio : dtEntradaVeiculo;
                    const overlapInicio = inicioValido > inicioDiaCalc ? inicioValido : inicioDiaCalc;
                    const overlapFim = osFim < fimParaCalculoTotal ? osFim : fimParaCalculoTotal;

                    if (overlapInicio < overlapFim) {
                        const tipoOS = (os.tipo || os.tipo_manutencao || '').toUpperCase();
                        const descOS = (os.descricao || '').toUpperCase();
                        const prioridadeOS = (os.prioridade || '').toUpperCase();

                        if (
                            tipoOS.includes('S.O.S') || tipoOS.includes('SOS') || tipoOS.includes('SOCORRO') ||
                            descOS.includes('S.O.S') || descOS.includes('SOS') || descOS.includes('SOCORRO') ||
                            prioridadeOS.includes('EMERGÊNCIA')
                        ) {
                            sosCavalo += (overlapFim - overlapInicio);
                        } else {
                            manutComumCavalo += (overlapFim - overlapInicio);
                        }
                    }
                });

                if (manutComumCavalo + sosCavalo > msTotalDiaCalc) {
                    let proporcao = msTotalDiaCalc / (manutComumCavalo + sosCavalo);
                    manutComumCavalo *= proporcao;
                    sosCavalo *= proporcao;
                }

                if (cat === 'TRITREM') {
                    totalMsDisponivelDia += tempoDisp;
                    msManutencaoComumDia += manutComumCavalo;
                    msSOSDia += sosCavalo;

                    if (ehFilial6) {
                        const opFrota = _obterOpFrota6DMH(frota, mapaOp) || 'BA';
                        if (opFrota === 'MG') {
                            totalMsDisponivelDiaMG += tempoDisp;
                            msManutTotalMG += (manutComumCavalo + sosCavalo);
                        } else {
                            totalMsDisponivelDiaBA += tempoDisp;
                            msManutTotalBA += (manutComumCavalo + sosCavalo);
                        }
                    }

                    if (manutComumCavalo > 0) totalVeiculosManutencaoDia++;
                    if (sosCavalo > 0) totalVeiculosSOSDia++;
                } else if (cat === 'GRUA') {
                    totalMsDisponivelDiaGrua += tempoDisp;
                    msManutencaoGruaDia += (manutComumCavalo + sosCavalo);
                }
            });

            let msManutTotal = msManutencaoComumDia + msSOSDia;
            let dispNoDiaMs = totalMsDisponivelDia - msManutTotal;
            if (dispNoDiaMs < 0) dispNoDiaMs = 0;

            let dispNoDiaMsGrua = totalMsDisponivelDiaGrua - msManutencaoGruaDia;
            if (dispNoDiaMsGrua < 0) dispNoDiaMsGrua = 0;

            const mediaAtivosReal = Math.round(dispNoDiaMs / msTotalDiaCalc);
            const mediaAtivosGruaReal = Math.round(dispNoDiaMsGrua / msTotalDiaCalc);

            const elSplitBAMG = document.getElementById('avgAtivosSplitBAMG');
            if (elSplitBAMG) {
                if (ehFilial6) {
                    let dispBA = Math.max(0, totalMsDisponivelDiaBA - msManutTotalBA);
                    let dispMG = Math.max(0, totalMsDisponivelDiaMG - msManutTotalMG);
                    const mediaBA = Math.round(dispBA / msTotalDiaCalc);
                    const mediaMG = Math.round(dispMG / msTotalDiaCalc);
                    elSplitBAMG.style.display = 'block';
                    elSplitBAMG.innerHTML = `<span style="color:#10b981;">BA: ${mediaBA}</span> <span style="color:#475569;">|</span> <span style="color:#06b6d4;">MG: ${mediaMG}</span>`;
                } else {
                    elSplitBAMG.style.display = 'none';
                    elSplitBAMG.innerHTML = '';
                }
            }

            const elAvgAtivosInterno = document.getElementById('avgAtivosInterno');
            const elAvgManutInterno = document.getElementById('avgManutInterno');
            const elAvgSOSInterno = document.getElementById('avgSOSInterno');

            if (elAvgAtivosInterno) {
                elAvgAtivosInterno.innerText = mediaAtivosReal;

                let cardCaminhoes = elAvgAtivosInterno.closest('div[style*="min-width: 200px"]');
                if (cardCaminhoes && cardCaminhoes.parentElement) {
                    let mainRowContainer = cardCaminhoes.parentElement;
                    let cardGrua = document.getElementById('cardGruaMediaInterno');

                    if (!cardGrua) {
                        cardGrua = document.createElement('div');
                        cardGrua.id = 'cardGruaMediaInterno';
                        cardGrua.style.cssText = "display: flex; align-items: center; gap: 12px; background: rgba(59, 130, 246, 0.05); padding: 10px 20px; border-radius: 12px; border: 1px solid rgba(59, 130, 246, 0.2); flex: 1; min-width: 200px; justify-content: center;";
                        cardGrua.innerHTML = `
                            <div style="background: rgba(59, 130, 246, 0.2); padding: 12px; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                                <i class="fas fa-truck-loading" style="color: #3b82f6; font-size: 1.4rem;"></i>
                            </div>
                            <div style="display: flex; flex-direction: column;">
                                <span style="color: #94a3b8; font-size: 0.8rem; text-transform: uppercase; font-weight: 700; letter-spacing: 0.5px;">Média Gruas Disp.</span>
                                <div style="display: flex; align-items: baseline; gap: 4px;">
                                    <span id="avgGruasInterno" style="color: #3b82f6; font-size: 1.8rem; font-weight: 900; line-height: 1;">0</span>
                                    <span style="color: #64748b; font-size: 0.8rem; font-weight: 600;">gruas</span>
                                </div>
                            </div>
                        `;
                        mainRowContainer.insertBefore(cardGrua, cardCaminhoes.nextSibling);
                    }

                    const spanGrua = document.getElementById('avgGruasInterno');
                    if (spanGrua) spanGrua.innerText = mediaAtivosGruaReal;
                }
            }

            if (elAvgManutInterno) {
                elAvgManutInterno.innerText = totalVeiculosManutencaoDia;
                try {
                    let container = elAvgManutInterno.parentElement;
                    if (container) {
                        let nodes = container.childNodes;
                        for (let i = 0; i < nodes.length; i++) {
                            if (nodes[i].nodeType === Node.TEXT_NODE && nodes[i].nodeValue.includes('Média')) {
                                nodes[i].nodeValue = nodes[i].nodeValue.replace('Média Manutenção', 'Total Manutenção').replace('Média Manut.', 'Total Manut.');
                            }
                        }
                    }
                } catch (e) {}
            }

            if (elAvgSOSInterno) {
                elAvgSOSInterno.innerText = totalVeiculosSOSDia;
                try {
                    let container = elAvgSOSInterno.parentElement;
                    if (container) {
                        let nodes = container.childNodes;
                        for (let i = 0; i < nodes.length; i++) {
                            if (nodes[i].nodeType === Node.TEXT_NODE && nodes[i].nodeValue.includes('Média')) {
                                nodes[i].nodeValue = nodes[i].nodeValue.replace('Média S.O.S', 'Total S.O.S').replace('Média SOS', 'Total SOS');
                            }
                        }
                    }
                } catch (e) {}
            }
        }

        if (typeof echarts === 'undefined') return;
        const chartDomBarras = document.getElementById('graficoStatusFrotaHorario');
        if (chartDomBarras) {
            let myChartBarras = echarts.getInstanceByDom(chartDomBarras);
            if (!myChartBarras) myChartBarras = echarts.init(chartDomBarras);

            const legendData = ehFilial6
                ? ['Disp. BA', 'Disp. MG', 'Reservas', 'Manutenção', 'SOS', 'GRUA Disp.']
                : ['Disponível', 'Reservas', 'Manutenção', 'SOS', 'GRUA Disp.'];

            const seriesData = ehFilial6
                ? [
                    {
                        name: 'Disp. BA',
                        type: 'bar',
                        itemStyle: { color: '#10b981' },
                        data: dadosBarraAtivosBA,
                        label: { show: true, position: 'top', color: '#10b981', fontWeight: 'bold', formatter: (p) => p.value > 0 ? p.value : '', fontSize: 12 }
                    },
                    {
                        name: 'Disp. MG',
                        type: 'bar',
                        itemStyle: { color: '#06b6d4' },
                        data: dadosBarraAtivosMG,
                        label: { show: true, position: 'top', color: '#06b6d4', fontWeight: 'bold', formatter: (p) => p.value > 0 ? p.value : '', fontSize: 12 }
                    },
                    {
                        name: 'Reservas',
                        type: 'bar',
                        itemStyle: { color: '#a855f7' },
                        data: dadosBarraReservas,
                        label: { show: true, position: 'top', color: '#a855f7', fontWeight: 'bold', formatter: (p) => p.value > 0 ? p.value : '', fontSize: 12 }
                    },
                    {
                        name: 'Manutenção',
                        type: 'bar',
                        itemStyle: { color: '#f59e0b' },
                        data: dadosBarraManut,
                        label: { show: true, position: 'top', color: '#f59e0b', fontWeight: 'bold', formatter: (p) => p.value > 0 ? p.value : '', fontSize: 12 }
                    },
                    {
                        name: 'SOS',
                        type: 'bar',
                        itemStyle: { color: '#ef4444' },
                        data: dadosBarraSOS,
                        label: { show: true, position: 'top', color: '#ef4444', fontWeight: 'bold', formatter: (p) => p.value > 0 ? p.value : '', fontSize: 12 }
                    },
                    {
                        name: 'GRUA Disp.',
                        type: 'bar',
                        itemStyle: { color: '#3b82f6' },
                        data: dadosBarraGruaDisp,
                        label: { show: true, position: 'top', color: '#3b82f6', fontWeight: 'bold', formatter: (p) => p.value > 0 ? p.value : '', fontSize: 12 }
                    }
                ]
                : [
                    {
                        name: 'Disponível',
                        type: 'bar',
                        itemStyle: { color: '#10b981' },
                        data: dadosBarraAtivos,
                        label: { show: true, position: 'top', color: '#10b981', fontWeight: 'bold', formatter: (p) => p.value > 0 ? p.value : '', fontSize: 12 }
                    },
                    {
                        name: 'Reservas',
                        type: 'bar',
                        itemStyle: { color: '#a855f7' },
                        data: dadosBarraReservas,
                        label: { show: true, position: 'top', color: '#a855f7', fontWeight: 'bold', formatter: (p) => p.value > 0 ? p.value : '', fontSize: 12 }
                    },
                    {
                        name: 'Manutenção',
                        type: 'bar',
                        itemStyle: { color: '#f59e0b' },
                        data: dadosBarraManut,
                        label: { show: true, position: 'top', color: '#f59e0b', fontWeight: 'bold', formatter: (p) => p.value > 0 ? p.value : '', fontSize: 12 }
                    },
                    {
                        name: 'SOS',
                        type: 'bar',
                        itemStyle: { color: '#ef4444' },
                        data: dadosBarraSOS,
                        label: { show: true, position: 'top', color: '#ef4444', fontWeight: 'bold', formatter: (p) => p.value > 0 ? p.value : '', fontSize: 12 }
                    },
                    {
                        name: 'GRUA Disp.',
                        type: 'bar',
                        itemStyle: { color: '#3b82f6' },
                        data: dadosBarraGruaDisp,
                        label: { show: true, position: 'top', color: '#3b82f6', fontWeight: 'bold', formatter: (p) => p.value > 0 ? p.value : '', fontSize: 12 }
                    }
                ];

            const optionBarras = {
                backgroundColor: 'transparent',
                tooltip: {
                    trigger: 'axis',
                    axisPointer: { type: 'shadow' }
                },
                legend: {
                    data: legendData,
                    textStyle: { color: '#ffffff', fontWeight: 'bold' },
                    top: 0
                },
                grid: {
                    top: '15%', left: '3%', right: '3%', bottom: '5%', containLabel: true
                },
                xAxis: {
                    type: 'category',
                    data: labelsX,
                    axisLabel: { color: '#ffffff', fontWeight: 'bold' }
                },
                yAxis: {
                    type: 'value',
                    name: 'Quantidade de Veículos',
                    nameTextStyle: { color: '#ffffff', padding: [0, 0, 0, 50], fontWeight: 'bold', fontSize: 13 },
                    axisLabel: { color: '#ffffff', fontWeight: 'bold' },
                    splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } }
                },
                series: seriesData
            };

            myChartBarras.setOption(optionBarras, true);
            window.addEventListener('resize', () => myChartBarras.resize());
        }
    } catch (e) {
        console.error("Erro na DM Status Frota Horário:", e);
    }
};