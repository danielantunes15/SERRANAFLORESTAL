// =================================================================
// EVOLUÇÃO DIÁRIA, DM INDIVIDUAL (TRITREM/GRUA), TABELA DM E EXCEL
// =================================================================

function _normPlacaDMT(valor) {
    if (typeof window.normalizarPlacaDM === 'function') return window.normalizarPlacaDM(valor);
    return String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
}

function _ehReservaDMT(frota) {
    const mapaOp = window.mapaOperacaoFrota6 || {};
    if (typeof window.ehVeiculoReserva === 'function') return window.ehVeiculoReserva(frota, mapaOp);
    if (!frota) return false;
    return String(frota.status || '').toUpperCase().includes('RESERVA');
}

window.preencherMesesDMDiaria = function() {
    const select = document.getElementById('filtroMesEvolucaoDMDiaria');
    if (!select || typeof ordensServico === 'undefined' || !ordensServico || typeof frotasManutencao === 'undefined' || !frotasManutencao) return;

    const cavalosValidos = frotasManutencao
        .filter(f => f.status === 'Ativo' && !_ehReservaDMT(f) && f.categoria && f.categoria.toUpperCase() === 'TRITREM')
        .map(f => _normPlacaDMT(f.cavalo));

    const mesesDisponiveis = new Set();
    const hoje = new Date();
    const mesAtualKey = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;

    ordensServico.forEach(os => {
        if (!os.placa || !cavalosValidos.includes(_normPlacaDMT(os.placa))) return;
        if (os.data_abertura && os.status !== 'Agendada') {
            const data = window.corrigirDataSupabase(os.data_abertura);
            if (data && !isNaN(data.getTime())) {
                const ano = data.getFullYear();
                const mes = String(data.getMonth() + 1).padStart(2, '0');
                mesesDisponiveis.add(`${ano}-${mes}`);
            }
        }
    });

    mesesDisponiveis.add(mesAtualKey);

    const mesesOrdenados = Array.from(mesesDisponiveis).sort((a, b) => b.localeCompare(a));
    const nomesMeses = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

    const optionsAtuais = Array.from(select.options).map(o => o.value).join(',');
    const novasOptions = mesesOrdenados.join(',');

    if (optionsAtuais !== novasOptions) {
        let html = '';
        mesesOrdenados.forEach(chave => {
            const [ano, mes] = chave.split('-');
            const nomeMes = nomesMeses[parseInt(mes) - 1];
            const label = `${nomeMes}/${ano.slice(2)}`;
            const isAtual = chave === mesAtualKey;
            html += `<option value="${chave}" ${isAtual ? 'selected' : ''}>${label}</option>`;
        });

        const valAnterior = select.value;
        select.innerHTML = html;
        if (valAnterior && mesesOrdenados.includes(valAnterior)) {
            select.value = valAnterior;
        }
    }
};

window.preencherMesesDMDiariaGrua = function() {
    const select = document.getElementById('filtroMesEvolucaoDMDiariaGrua');
    if (!select || typeof ordensServico === 'undefined' || !ordensServico || typeof frotasManutencao === 'undefined' || !frotasManutencao) return;

    const cavalosValidos = frotasManutencao
        .filter(f => f.status === 'Ativo' && !_ehReservaDMT(f) && f.categoria && f.categoria.toUpperCase() === 'GRUA')
        .map(f => _normPlacaDMT(f.cavalo));

    const mesesDisponiveis = new Set();
    const hoje = new Date();
    const mesAtualKey = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;

    ordensServico.forEach(os => {
        if (!os.placa || !cavalosValidos.includes(_normPlacaDMT(os.placa))) return;
        if (os.data_abertura && os.status !== 'Agendada') {
            const data = window.corrigirDataSupabase(os.data_abertura);
            if (data && !isNaN(data.getTime())) {
                const ano = data.getFullYear();
                const mes = String(data.getMonth() + 1).padStart(2, '0');
                mesesDisponiveis.add(`${ano}-${mes}`);
            }
        }
    });

    mesesDisponiveis.add(mesAtualKey);

    const mesesOrdenados = Array.from(mesesDisponiveis).sort((a, b) => b.localeCompare(a));
    const nomesMeses = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

    const optionsAtuais = Array.from(select.options).map(o => o.value).join(',');
    const novasOptions = mesesOrdenados.join(',');

    if (optionsAtuais !== novasOptions) {
        let html = '';
        mesesOrdenados.forEach(chave => {
            const [ano, mes] = chave.split('-');
            const nomeMes = nomesMeses[parseInt(mes) - 1];
            const label = `${nomeMes}/${ano.slice(2)}`;
            const isAtual = chave === mesAtualKey;
            html += `<option value="${chave}" ${isAtual ? 'selected' : ''}>${label}</option>`;
        });

        const valAnterior = select.value;
        select.innerHTML = html;
        if (valAnterior && mesesOrdenados.includes(valAnterior)) {
            select.value = valAnterior;
        }
    }
};

window.renderizarGraficoEvolucaoDMDiaria = function() {
    try {
        if (typeof frotasManutencao === 'undefined' || !frotasManutencao || frotasManutencao.length === 0) return;

        if (typeof window.preencherMesesDMDiaria === 'function') {
            window.preencherMesesDMDiaria();
        }

        const cavalosValidos = frotasManutencao
            .filter(f => f.status === 'Ativo' && !_ehReservaDMT(f) && f.categoria && f.categoria.toUpperCase() === 'TRITREM')
            .map(f => _normPlacaDMT(f.cavalo));

        const selectMes = document.getElementById('filtroMesEvolucaoDMDiaria');
        let dataInicio, hoje;

        if (selectMes && selectMes.value) {
            const [ano, mes] = selectMes.value.split('-');
            dataInicio = new Date(parseInt(ano), parseInt(mes) - 1, 1, 0, 0, 0);
            hoje = new Date(parseInt(ano), parseInt(mes), 0, 23, 59, 59, 999);

            const agora = new Date();
            if (dataInicio.getFullYear() === agora.getFullYear() && dataInicio.getMonth() === agora.getMonth()) {
                hoje = agora;
            }
        } else {
            const filtroVal = window.getDatasFiltroGlobal ? window.getDatasFiltroGlobal().valorBruto : 'mes_atual';
            hoje = new Date();
            hoje.setHours(23, 59, 59, 999);

            dataInicio = new Date(hoje);
            dataInicio.setHours(0, 0, 0, 0);

            if (filtroVal === 'dia_atual') {
            } else if (filtroVal === 'semana_atual') {
                const diaSemana = dataInicio.getDay();
                dataInicio.setDate(dataInicio.getDate() - diaSemana);
            } else if (filtroVal === 'mes_atual') {
                dataInicio.setDate(1);
            } else if (filtroVal === '7') {
                dataInicio.setDate(dataInicio.getDate() - 6);
            } else {
                let d = parseInt(filtroVal);
                if (isNaN(d)) d = 30;
                dataInicio.setDate(dataInicio.getDate() - d + 1);
            }
        }

        const labelsDias = [];
        const dadosDMDiaria = [];
        let atual = new Date(dataInicio);

        while (atual <= hoje) {
            const inicioDia = new Date(atual.getFullYear(), atual.getMonth(), atual.getDate(), 0, 0, 0);
            const fimDia = new Date(atual.getFullYear(), atual.getMonth(), atual.getDate(), 23, 59, 59, 999);

            let msTotalDia = 24 * 60 * 60 * 1000;
            let fimParaCalculo = fimDia;
            const ehHoje = (atual.toDateString() === new Date().toDateString());

            if (ehHoje) {
                const agora = new Date();
                msTotalDia = agora - inicioDia;
                fimParaCalculo = agora;
            }

            if (msTotalDia > 0) {
                let qtdFrotaDia = 0;
                let totalMsDisponivelDia = 0;
                let msManutencaoDia = 0;

                frotasManutencao.forEach(frota => {
                    if (frota.status !== 'Ativo' || _ehReservaDMT(frota) || !frota.categoria || frota.categoria.toUpperCase() !== 'TRITREM') return;

                    let frotaInicioStr = frota.data_inicial ? String(frota.data_inicial).split('T')[0] : '2026-04-01';
                    let dtEntradaVeiculo = new Date(frotaInicioStr + 'T00:00:00');

                    let overlapDispInicio = dtEntradaVeiculo > inicioDia ? dtEntradaVeiculo : inicioDia;
                    if (overlapDispInicio < fimParaCalculo) {
                        totalMsDisponivelDia += (fimParaCalculo - overlapDispInicio);
                        qtdFrotaDia++;
                    }

                    let manutencaoCavalo = 0;
                    const placaFrotaNorm = _normPlacaDMT(frota.cavalo);
                    const todasOSCavalo = ordensServico.filter(o => _normPlacaDMT(o.placa) === placaFrotaNorm && o.status !== 'Agendada' && o.tipo !== 'Cavalo Disponível S/ Carreta');

                    todasOSCavalo.forEach(os => {
                        const osInicio = window.corrigirDataSupabase(os.data_abertura);
                        if (!osInicio) return;

                        let osFim = os.data_conclusao ? window.corrigirDataSupabase(os.data_conclusao) : new Date();

                        let inicioValido = osInicio > dtEntradaVeiculo ? osInicio : dtEntradaVeiculo;
                        const overlapInicio = inicioValido > inicioDia ? inicioValido : inicioDia;
                        const overlapFim = osFim < fimParaCalculo ? osFim : fimParaCalculo;

                        if (overlapInicio < overlapFim) {
                            manutencaoCavalo += (overlapFim - overlapInicio);
                        }
                    });

                    if (manutencaoCavalo > msTotalDia) manutencaoCavalo = msTotalDia;
                    msManutencaoDia += manutencaoCavalo;
                });

                let dispNoDiaMs = totalMsDisponivelDia - msManutencaoDia;
                if (dispNoDiaMs < 0) dispNoDiaMs = 0;

                let percentDM = totalMsDisponivelDia > 0 ? (dispNoDiaMs / totalMsDisponivelDia) * 100 : 100;
                let mediaCavalosDisp = msTotalDia > 0 ? Math.round(dispNoDiaMs / msTotalDia) : 0;

                const diaStr = String(atual.getDate()).padStart(2, '0') + '/' + String(atual.getMonth() + 1).padStart(2, '0');
                labelsDias.push(diaStr);

                dadosDMDiaria.push({
                    value: percentDM.toFixed(2),
                    disp: mediaCavalosDisp,
                    total: qtdFrotaDia
                });
            }

            atual.setDate(atual.getDate() + 1);
        }

        let somaDM = 0;
        dadosDMDiaria.forEach(d => somaDM += parseFloat(d.value));
        let mediaDM = dadosDMDiaria.length > 0 ? (somaDM / dadosDMDiaria.length).toFixed(1) : 0;

        let totalOSMes = 0;
        let concluidasOSMes = 0;
        let tempoTotalMs = 0;
        let osComTempo = 0;

        ordensServico.forEach(os => {
            if (!os.placa || !cavalosValidos.includes(_normPlacaDMT(os.placa))) return;
            if (os.status === 'Agendada') return;

            const dtAbertura = window.corrigirDataSupabase(os.data_abertura);
            if (!dtAbertura) return;

            let dtConclusao = os.data_conclusao ? window.corrigirDataSupabase(os.data_conclusao) : new Date();

            if (dtAbertura <= hoje && dtConclusao >= dataInicio) {
                totalOSMes++;
                if (os.status === 'Concluída' || os.status === 'Resolvido') {
                    concluidasOSMes++;
                    if (os.data_conclusao) {
                        tempoTotalMs += (dtConclusao - dtAbertura);
                        osComTempo++;
                    }
                }
            }
        });

        let tempoMedioStr = '0h 0m';
        if (osComTempo > 0) {
            let mediaMs = tempoTotalMs / osComTempo;
            let mediaHoras = Math.floor(mediaMs / (1000 * 60 * 60));
            let mediaMinutos = Math.floor((mediaMs % (1000 * 60 * 60)) / (1000 * 60));
            tempoMedioStr = `${mediaHoras}h ${mediaMinutos}m`;
        }

        const elKpiMiniDM = document.getElementById('kpiMiniDM');
        const elKpiMiniTotal = document.getElementById('kpiMiniTotalOS');
        const elKpiMiniConcluidas = document.getElementById('kpiMiniConcluidas');
        const elKpiMiniTempo = document.getElementById('kpiMiniTempo');

        if (elKpiMiniDM) elKpiMiniDM.innerText = mediaDM + '%';
        if (elKpiMiniTotal) elKpiMiniTotal.innerText = totalOSMes;
        if (elKpiMiniConcluidas) elKpiMiniConcluidas.innerText = concluidasOSMes;
        if (elKpiMiniTempo) elKpiMiniTempo.innerText = tempoMedioStr;

        if (typeof echarts === 'undefined') return;
        const chartDom = document.getElementById('graficoEvolucaoDMDiaria');
        if (chartDom) {
            let myChart = echarts.getInstanceByDom(chartDom);
            if (!myChart) myChart = echarts.init(chartDom);

            const option = {
                backgroundColor: 'transparent',
                tooltip: {
                    trigger: 'axis',
                    formatter: function(params) {
                        const d = params[0].data;
                        return `<b style="font-size:14px; border-bottom:1px solid #444; padding-bottom:4px; display:block; margin-bottom:4px;">${params[0].name}</b>` +
                               `Média Disponíveis: <span style="color:#10b981; font-weight:bold;">${d.disp}</span> / ${d.total} veículos<br/>` +
                               `Índice DM: <span style="color:#10b981; font-weight:bold;">${d.value}%</span>`;
                    }
                },
                grid: { left: '3%', right: '4%', bottom: '3%', containLabel: true },
                xAxis: {
                    type: 'category',
                    boundaryGap: false,
                    data: labelsDias,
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
                    name: 'Média DM Diária',
                    type: 'line',
                    data: dadosDMDiaria,
                    smooth: true,
                    symbol: 'circle',
                    symbolSize: 8,
                    label: {
                        show: true,
                        position: 'top',
                        formatter: function(params) {
                            return `${params.data.disp}/${params.data.total}\n(${params.data.value}%)`;
                        },
                        color: '#ffffff',
                        fontSize: 14,
                        fontWeight: '900',
                        align: 'center',
                        lineHeight: 18,
                        textBorderColor: 'rgba(0, 0, 0, 0.8)',
                        textBorderWidth: 3
                    },
                    itemStyle: { color: '#10b981' },
                    lineStyle: { width: 4 },
                    areaStyle: {
                        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                            { offset: 0, color: 'rgba(16, 185, 129, 0.4)' },
                            { offset: 1, color: 'rgba(16, 185, 129, 0)' }
                        ])
                    }
                }]
            };

            myChart.setOption(option);
            window.removeEventListener('resize', myChart.resize);
            window.addEventListener('resize', () => myChart.resize());
        }
    } catch (e) {
        console.error("Erro na DM Evolução Diária Geral:", e);
    }
};

window.renderizarGraficoEvolucaoDMDiariaGrua = function() {
    try {
        if (typeof frotasManutencao === 'undefined' || !frotasManutencao || frotasManutencao.length === 0) return;

        if (typeof window.preencherMesesDMDiariaGrua === 'function') {
            window.preencherMesesDMDiariaGrua();
        }

        const cavalosValidos = frotasManutencao
            .filter(f => f.status === 'Ativo' && !_ehReservaDMT(f) && f.categoria && f.categoria.toUpperCase() === 'GRUA')
            .map(f => _normPlacaDMT(f.cavalo));

        const selectMes = document.getElementById('filtroMesEvolucaoDMDiariaGrua');
        let dataInicio, hoje;

        if (selectMes && selectMes.value) {
            const [ano, mes] = selectMes.value.split('-');
            dataInicio = new Date(parseInt(ano), parseInt(mes) - 1, 1, 0, 0, 0);
            hoje = new Date(parseInt(ano), parseInt(mes), 0, 23, 59, 59, 999);

            const agora = new Date();
            if (dataInicio.getFullYear() === agora.getFullYear() && dataInicio.getMonth() === agora.getMonth()) {
                hoje = agora;
            }
        } else {
            const filtroVal = window.getDatasFiltroGlobal ? window.getDatasFiltroGlobal().valorBruto : 'mes_atual';
            hoje = new Date();
            hoje.setHours(23, 59, 59, 999);

            dataInicio = new Date(hoje);
            dataInicio.setHours(0, 0, 0, 0);

            if (filtroVal === 'dia_atual') {
            } else if (filtroVal === 'semana_atual') {
                const diaSemana = dataInicio.getDay();
                dataInicio.setDate(dataInicio.getDate() - diaSemana);
            } else if (filtroVal === 'mes_atual') {
                dataInicio.setDate(1);
            } else if (filtroVal === '7') {
                dataInicio.setDate(dataInicio.getDate() - 6);
            } else {
                let d = parseInt(filtroVal);
                if (isNaN(d)) d = 30;
                dataInicio.setDate(dataInicio.getDate() - d + 1);
            }
        }

        const labelsDias = [];
        const dadosDMDiaria = [];
        let atual = new Date(dataInicio);

        while (atual <= hoje) {
            const inicioDia = new Date(atual.getFullYear(), atual.getMonth(), atual.getDate(), 0, 0, 0);
            const fimDia = new Date(atual.getFullYear(), atual.getMonth(), atual.getDate(), 23, 59, 59, 999);

            let msTotalDia = 24 * 60 * 60 * 1000;
            let fimParaCalculo = fimDia;
            const ehHoje = (atual.toDateString() === new Date().toDateString());

            if (ehHoje) {
                const agora = new Date();
                msTotalDia = agora - inicioDia;
                fimParaCalculo = agora;
            }

            if (msTotalDia > 0) {
                let qtdFrotaDia = 0;
                let totalMsDisponivelDia = 0;
                let msManutencaoDia = 0;

                frotasManutencao.forEach(frota => {
                    if (frota.status !== 'Ativo' || _ehReservaDMT(frota) || !frota.categoria || frota.categoria.toUpperCase() !== 'GRUA') return;

                    let frotaInicioStr = frota.data_inicial ? String(frota.data_inicial).split('T')[0] : '2026-04-01';
                    let dtEntradaVeiculo = new Date(frotaInicioStr + 'T00:00:00');

                    let overlapDispInicio = dtEntradaVeiculo > inicioDia ? dtEntradaVeiculo : inicioDia;
                    if (overlapDispInicio < fimParaCalculo) {
                        totalMsDisponivelDia += (fimParaCalculo - overlapDispInicio);
                        qtdFrotaDia++;
                    }

                    let manutencaoCavalo = 0;
                    const placaFrotaNorm = _normPlacaDMT(frota.cavalo);
                    const todasOSCavalo = ordensServico.filter(o => _normPlacaDMT(o.placa) === placaFrotaNorm && o.status !== 'Agendada' && o.tipo !== 'Cavalo Disponível S/ Carreta');

                    todasOSCavalo.forEach(os => {
                        const osInicio = window.corrigirDataSupabase(os.data_abertura);
                        if (!osInicio) return;

                        let osFim = os.data_conclusao ? window.corrigirDataSupabase(os.data_conclusao) : new Date();

                        let inicioValido = osInicio > dtEntradaVeiculo ? osInicio : dtEntradaVeiculo;
                        const overlapInicio = inicioValido > inicioDia ? inicioValido : inicioDia;
                        const overlapFim = osFim < fimParaCalculo ? osFim : fimParaCalculo;

                        if (overlapInicio < overlapFim) {
                            manutencaoCavalo += (overlapFim - overlapInicio);
                        }
                    });

                    if (manutencaoCavalo > msTotalDia) manutencaoCavalo = msTotalDia;
                    msManutencaoDia += manutencaoCavalo;
                });

                let dispNoDiaMs = totalMsDisponivelDia - msManutencaoDia;
                if (dispNoDiaMs < 0) dispNoDiaMs = 0;

                let percentDM = totalMsDisponivelDia > 0 ? (dispNoDiaMs / totalMsDisponivelDia) * 100 : 100;
                let mediaCavalosDisp = msTotalDia > 0 ? Math.round(dispNoDiaMs / msTotalDia) : 0;

                const diaStr = String(atual.getDate()).padStart(2, '0') + '/' + String(atual.getMonth() + 1).padStart(2, '0');
                labelsDias.push(diaStr);

                dadosDMDiaria.push({
                    value: percentDM.toFixed(2),
                    disp: mediaCavalosDisp,
                    total: qtdFrotaDia
                });
            }

            atual.setDate(atual.getDate() + 1);
        }

        let somaDM = 0;
        dadosDMDiaria.forEach(d => somaDM += parseFloat(d.value));
        let mediaDM = dadosDMDiaria.length > 0 ? (somaDM / dadosDMDiaria.length).toFixed(1) : 0;

        let totalOSMes = 0;
        let concluidasOSMes = 0;
        let tempoTotalMs = 0;
        let osComTempo = 0;

        ordensServico.forEach(os => {
            if (!os.placa || !cavalosValidos.includes(_normPlacaDMT(os.placa))) return;
            if (os.status === 'Agendada') return;

            const dtAbertura = window.corrigirDataSupabase(os.data_abertura);
            if (!dtAbertura) return;

            let dtConclusao = os.data_conclusao ? window.corrigirDataSupabase(os.data_conclusao) : new Date();

            if (dtAbertura <= hoje && dtConclusao >= dataInicio) {
                totalOSMes++;
                if (os.status === 'Concluída' || os.status === 'Resolvido') {
                    concluidasOSMes++;
                    if (os.data_conclusao) {
                        tempoTotalMs += (dtConclusao - dtAbertura);
                        osComTempo++;
                    }
                }
            }
        });

        let tempoMedioStr = '0h 0m';
        if (osComTempo > 0) {
            let mediaMs = tempoTotalMs / osComTempo;
            let mediaHoras = Math.floor(mediaMs / (1000 * 60 * 60));
            let mediaMinutos = Math.floor((mediaMs % (1000 * 60 * 60)) / (1000 * 60));
            tempoMedioStr = `${mediaHoras}h ${mediaMinutos}m`;
        }

        const elKpiMiniDM = document.getElementById('kpiMiniDMGrua');
        const elKpiMiniTotal = document.getElementById('kpiMiniTotalOSGrua');
        const elKpiMiniConcluidas = document.getElementById('kpiMiniConcluidasGrua');
        const elKpiMiniTempo = document.getElementById('kpiMiniTempoGrua');

        if (elKpiMiniDM) elKpiMiniDM.innerText = mediaDM + '%';
        if (elKpiMiniTotal) elKpiMiniTotal.innerText = totalOSMes;
        if (elKpiMiniConcluidas) elKpiMiniConcluidas.innerText = concluidasOSMes;
        if (elKpiMiniTempo) elKpiMiniTempo.innerText = tempoMedioStr;

        if (typeof echarts === 'undefined') return;
        const chartDom = document.getElementById('graficoEvolucaoDMDiariaGrua');
        if (chartDom) {
            let myChart = echarts.getInstanceByDom(chartDom);
            if (!myChart) myChart = echarts.init(chartDom);

            const option = {
                backgroundColor: 'transparent',
                tooltip: {
                    trigger: 'axis',
                    formatter: function(params) {
                        const d = params[0].data;
                        return `<b style="font-size:14px; border-bottom:1px solid #444; padding-bottom:4px; display:block; margin-bottom:4px;">${params[0].name}</b>` +
                               `Média Disponíveis: <span style="color:#eab308; font-weight:bold;">${d.disp}</span> / ${d.total} veículos<br/>` +
                               `Índice DM: <span style="color:#eab308; font-weight:bold;">${d.value}%</span>`;
                    }
                },
                grid: { left: '3%', right: '4%', bottom: '3%', containLabel: true },
                xAxis: {
                    type: 'category',
                    boundaryGap: false,
                    data: labelsDias,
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
                    name: 'Média DM Diária GRUA',
                    type: 'line',
                    data: dadosDMDiaria,
                    smooth: true,
                    symbol: 'circle',
                    symbolSize: 8,
                    label: {
                        show: true,
                        position: 'top',
                        formatter: function(params) {
                            return `${params.data.disp}/${params.data.total}\n(${params.data.value}%)`;
                        },
                        color: '#ffffff',
                        fontSize: 14,
                        fontWeight: '900',
                        align: 'center',
                        lineHeight: 18,
                        textBorderColor: 'rgba(0, 0, 0, 0.8)',
                        textBorderWidth: 3
                    },
                    itemStyle: { color: '#eab308' },
                    lineStyle: { width: 4 },
                    areaStyle: {
                        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                            { offset: 0, color: 'rgba(234, 179, 8, 0.4)' },
                            { offset: 1, color: 'rgba(234, 179, 8, 0)' }
                        ])
                    }
                }]
            };

            myChart.setOption(option);
            window.removeEventListener('resize', myChart.resize);
            window.addEventListener('resize', () => myChart.resize());
        }
    } catch (e) {
        console.error("Erro na DM Evolução Diária Grua:", e);
    }
};

window.preencherSelectPlacasDM = function() {
    const select = document.getElementById('filtroPlacaDMInd');
    if (!select || typeof frotasManutencao === 'undefined' || !frotasManutencao || frotasManutencao.length === 0) return;

    if (select.options.length > 1) return;

    const placas = [...new Set(frotasManutencao.filter(f => f.status === 'Ativo' && !_ehReservaDMT(f) && f.categoria && f.categoria.toUpperCase() === 'TRITREM').map(f => f.cavalo))].sort();

    placas.forEach(placa => {
        const opt = document.createElement('option');
        opt.value = placa;
        opt.textContent = placa;
        select.appendChild(opt);
    });
};

window.preencherSelectPlacasDMGrua = function() {
    const select = document.getElementById('filtroPlacaDMIndGrua');
    if (!select || typeof frotasManutencao === 'undefined' || !frotasManutencao || frotasManutencao.length === 0) return;

    if (select.options.length > 1) return;

    const placas = [...new Set(frotasManutencao.filter(f => f.status === 'Ativo' && !_ehReservaDMT(f) && f.categoria && f.categoria.toUpperCase() === 'GRUA').map(f => f.cavalo))].sort();

    placas.forEach(placa => {
        const opt = document.createElement('option');
        opt.value = placa;
        opt.textContent = placa;
        select.appendChild(opt);
    });
};

window.renderizarDMIndividual = function() {
    try {
        const selectEl = document.getElementById('filtroPlacaDMInd');
        const placa = selectEl ? selectEl.value : '';
        const chartDom = document.getElementById('graficoDmIndividual');
        if (!chartDom) return;

        if (!placa) {
            chartDom.innerHTML = '<div style="color:#94a3b8; display:flex; justify-content:center; align-items:center; height:100%; border: 1px dashed rgba(255,255,255,0.1); border-radius: 8px; text-align:center;">Selecione um veículo para visualizar a DM no período global.</div>';
            if (chartDom.getAttribute('_echarts_instance_')) {
                echarts.dispose(chartDom);
            }
            return;
        }

        let dataInicio, dataFim;
        const inpInicio = document.getElementById('dataInicioDMInd')?.value;
        const inpFim = document.getElementById('dataFimDMInd')?.value;

        const hoje = new Date();
        hoje.setHours(23, 59, 59, 999);

        if (inpInicio && inpFim) {
            dataInicio = new Date(inpInicio + 'T00:00:00');
            dataFim = new Date(inpFim + 'T23:59:59');
        } else {
            const globalFilter = window.getDatasFiltroGlobal ? window.getDatasFiltroGlobal() : { inicio: new Date(hoje.getFullYear(), hoje.getMonth(), 1), fim: hoje };
            dataInicio = globalFilter.inicio;
            dataFim = globalFilter.fim;
        }

        const labelsDias = [];
        const dadosDM = [];
        let atual = new Date(dataInicio);

        const placaNorm = _normPlacaDMT(placa);
        const todasOSCavalo = ordensServico.filter(o => _normPlacaDMT(o.placa) === placaNorm && o.status !== 'Agendada' && o.tipo !== 'Cavalo Disponível S/ Carreta');

        const infoFrota = frotasManutencao.find(f => _normPlacaDMT(f.cavalo) === placaNorm);
        let frotaInicioStr = (infoFrota && infoFrota.data_inicial) ? String(infoFrota.data_inicial).split('T')[0] : '2026-04-01';
        let dtEntradaVeiculo = new Date(frotaInicioStr + 'T00:00:00');

        while (atual <= dataFim) {
            const inicioDia = new Date(atual.getFullYear(), atual.getMonth(), atual.getDate(), 0, 0, 0);
            const fimDia = new Date(atual.getFullYear(), atual.getMonth(), atual.getDate(), 23, 59, 59, 999);

            let msTotalDia = 24 * 60 * 60 * 1000;
            let fimParaCalculo = fimDia;
            const ehHoje = (atual.toDateString() === new Date().toDateString());

            if (ehHoje) {
                const agora = new Date();
                msTotalDia = agora - inicioDia;
                fimParaCalculo = agora;
            }

            if (dtEntradaVeiculo <= fimParaCalculo && msTotalDia > 0) {
                let overlapDispInicio = dtEntradaVeiculo > inicioDia ? dtEntradaVeiculo : inicioDia;
                let msValidoDia = fimParaCalculo - overlapDispInicio;

                let msManutencaoDia = 0;

                todasOSCavalo.forEach(os => {
                    const osInicio = window.corrigirDataSupabase(os.data_abertura);
                    if (!osInicio) return;

                    let osFim = os.data_conclusao ? window.corrigirDataSupabase(os.data_conclusao) : new Date();

                    let inicioValido = osInicio > dtEntradaVeiculo ? osInicio : dtEntradaVeiculo;
                    const overlapInicio = inicioValido > inicioDia ? inicioValido : inicioDia;
                    const overlapFim = osFim < fimParaCalculo ? osFim : fimParaCalculo;

                    if (overlapInicio < overlapFim) {
                        msManutencaoDia += (overlapFim - overlapInicio);
                    }
                });

                if (msManutencaoDia > msValidoDia) msManutencaoDia = msValidoDia;

                let dispNoDiaMs = msValidoDia - msManutencaoDia;
                if (dispNoDiaMs < 0) dispNoDiaMs = 0;

                let percentDM = msValidoDia > 0 ? (dispNoDiaMs / msValidoDia) * 100 : 100;

                const diaStr = String(atual.getDate()).padStart(2, '0') + '/' + String(atual.getMonth() + 1).padStart(2, '0');
                labelsDias.push(diaStr);
                dadosDM.push(percentDM.toFixed(2));
            } else {
                const diaStr = String(atual.getDate()).padStart(2, '0') + '/' + String(atual.getMonth() + 1).padStart(2, '0');
                labelsDias.push(diaStr);
                dadosDM.push(0);
            }

            atual.setDate(atual.getDate() + 1);
        }

        if (typeof echarts === 'undefined') return;
        let myChart = echarts.getInstanceByDom(chartDom);
        if (!myChart) {
            chartDom.innerHTML = '';
            myChart = echarts.init(chartDom);
        }

        const option = {
            backgroundColor: 'transparent',
            tooltip: { trigger: 'axis', formatter: '{b} <br/> DM: <b>{c}%</b>' },
            grid: { left: '3%', right: '4%', bottom: '3%', containLabel: true },
            xAxis: {
                type: 'category',
                boundaryGap: false,
                data: labelsDias,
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
                name: 'DM ' + placa,
                type: 'line',
                data: dadosDM,
                smooth: true,
                symbol: 'circle',
                symbolSize: 8,
                label: { show: true, position: 'top', formatter: '{c}%', color: '#a855f7', fontSize: 13, fontWeight: 'bold' },
                itemStyle: { color: '#a855f7' },
                lineStyle: { width: 4 },
                areaStyle: {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                        { offset: 0, color: 'rgba(168, 85, 247, 0.4)' },
                        { offset: 1, color: 'rgba(168, 85, 247, 0)' }
                    ])
                }
            }]
        };

        myChart.setOption(option);
        window.removeEventListener('resize', myChart.resize);
        window.addEventListener('resize', () => myChart.resize());

    } catch (e) {
        console.error("Erro ao renderizar DM Individual:", e);
    }
};

window.renderizarDMIndividualGrua = function() {
    try {
        const selectEl = document.getElementById('filtroPlacaDMIndGrua');
        const placa = selectEl ? selectEl.value : '';
        const chartDom = document.getElementById('graficoDmIndividualGrua');
        if (!chartDom) return;

        if (!placa) {
            chartDom.innerHTML = '<div style="color:#94a3b8; display:flex; justify-content:center; align-items:center; height:100%; border: 1px dashed rgba(255,255,255,0.1); border-radius: 8px; text-align:center;">Selecione uma GRUA para visualizar a DM no período global.</div>';
            if (chartDom.getAttribute('_echarts_instance_')) {
                echarts.dispose(chartDom);
            }
            return;
        }

        let dataInicio, dataFim;
        const inpInicio = document.getElementById('dataInicioDMIndGrua')?.value;
        const inpFim = document.getElementById('dataFimDMIndGrua')?.value;

        const hoje = new Date();
        hoje.setHours(23, 59, 59, 999);

        if (inpInicio && inpFim) {
            dataInicio = new Date(inpInicio + 'T00:00:00');
            dataFim = new Date(inpFim + 'T23:59:59');
        } else {
            const globalFilter = window.getDatasFiltroGlobal ? window.getDatasFiltroGlobal() : { inicio: new Date(hoje.getFullYear(), hoje.getMonth(), 1), fim: hoje };
            dataInicio = globalFilter.inicio;
            dataFim = globalFilter.fim;
        }

        const labelsDias = [];
        const dadosDM = [];
        let atual = new Date(dataInicio);

        const placaNorm = _normPlacaDMT(placa);
        const todasOSCavalo = ordensServico.filter(o => _normPlacaDMT(o.placa) === placaNorm && o.status !== 'Agendada' && o.tipo !== 'Cavalo Disponível S/ Carreta');

        const infoFrota = frotasManutencao.find(f => _normPlacaDMT(f.cavalo) === placaNorm);
        let frotaInicioStr = (infoFrota && infoFrota.data_inicial) ? String(infoFrota.data_inicial).split('T')[0] : '2026-04-01';
        let dtEntradaVeiculo = new Date(frotaInicioStr + 'T00:00:00');

        while (atual <= dataFim) {
            const inicioDia = new Date(atual.getFullYear(), atual.getMonth(), atual.getDate(), 0, 0, 0);
            const fimDia = new Date(atual.getFullYear(), atual.getMonth(), atual.getDate(), 23, 59, 59, 999);

            let msTotalDia = 24 * 60 * 60 * 1000;
            let fimParaCalculo = fimDia;
            const ehHoje = (atual.toDateString() === new Date().toDateString());

            if (ehHoje) {
                const agora = new Date();
                msTotalDia = agora - inicioDia;
                fimParaCalculo = agora;
            }

            if (dtEntradaVeiculo <= fimParaCalculo && msTotalDia > 0) {
                let overlapDispInicio = dtEntradaVeiculo > inicioDia ? dtEntradaVeiculo : inicioDia;
                let msValidoDia = fimParaCalculo - overlapDispInicio;

                let msManutencaoDia = 0;

                todasOSCavalo.forEach(os => {
                    const osInicio = window.corrigirDataSupabase(os.data_abertura);
                    if (!osInicio) return;

                    let osFim = os.data_conclusao ? window.corrigirDataSupabase(os.data_conclusao) : new Date();

                    let inicioValido = osInicio > dtEntradaVeiculo ? osInicio : dtEntradaVeiculo;
                    const overlapInicio = inicioValido > inicioDia ? inicioValido : inicioDia;
                    const overlapFim = osFim < fimParaCalculo ? osFim : fimParaCalculo;

                    if (overlapInicio < overlapFim) {
                        msManutencaoDia += (overlapFim - overlapInicio);
                    }
                });

                if (msManutencaoDia > msValidoDia) msManutencaoDia = msValidoDia;

                let dispNoDiaMs = msValidoDia - msManutencaoDia;
                if (dispNoDiaMs < 0) dispNoDiaMs = 0;

                let percentDM = msValidoDia > 0 ? (dispNoDiaMs / msValidoDia) * 100 : 100;

                const diaStr = String(atual.getDate()).padStart(2, '0') + '/' + String(atual.getMonth() + 1).padStart(2, '0');
                labelsDias.push(diaStr);
                dadosDM.push(percentDM.toFixed(2));
            } else {
                const diaStr = String(atual.getDate()).padStart(2, '0') + '/' + String(atual.getMonth() + 1).padStart(2, '0');
                labelsDias.push(diaStr);
                dadosDM.push(0);
            }

            atual.setDate(atual.getDate() + 1);
        }

        if (typeof echarts === 'undefined') return;
        let myChart = echarts.getInstanceByDom(chartDom);
        if (!myChart) {
            chartDom.innerHTML = '';
            myChart = echarts.init(chartDom);
        }

        const option = {
            backgroundColor: 'transparent',
            tooltip: { trigger: 'axis', formatter: '{b} <br/> DM: <b>{c}%</b>' },
            grid: { left: '3%', right: '4%', bottom: '3%', containLabel: true },
            xAxis: {
                type: 'category',
                boundaryGap: false,
                data: labelsDias,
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
                name: 'DM GRUA ' + placa,
                type: 'line',
                data: dadosDM,
                smooth: true,
                symbol: 'circle',
                symbolSize: 8,
                label: { show: true, position: 'top', formatter: '{c}%', color: '#eab308', fontSize: 13, fontWeight: 'bold' },
                itemStyle: { color: '#eab308' },
                lineStyle: { width: 4 },
                areaStyle: {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                        { offset: 0, color: 'rgba(234, 179, 8, 0.4)' },
                        { offset: 1, color: 'rgba(234, 179, 8, 0)' }
                    ])
                }
            }]
        };

        myChart.setOption(option);
        window.removeEventListener('resize', myChart.resize);
        window.addEventListener('resize', () => myChart.resize());

    } catch (e) {
        console.error("Erro ao renderizar DM Individual Grua:", e);
    }
};

window.exportarDMIndividualExcel = function() {
    const placa = document.getElementById('filtroPlacaDMInd')?.value;
    if (!placa) {
        alert('Selecione um veículo primeiro no filtro para exportar.');
        return;
    }

    const chartDom = document.getElementById('graficoDmIndividual');
    const myChart = echarts.getInstanceByDom(chartDom);

    if (!myChart) {
        alert('Nenhum dado disponível no gráfico para exportar.');
        return;
    }

    const option = myChart.getOption();
    const dias = option.xAxis[0].data;
    const valores = option.series[0].data;

    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Veiculo,Data,DM (%)\n";

    for (let i = 0; i < dias.length; i++) {
        csvContent += `${placa},${dias[i]},${valores[i]}\n`;
    }

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `DM_${placa}_${new Date().getTime()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};

window.exportarDMIndividualExcelGrua = function() {
    const placa = document.getElementById('filtroPlacaDMIndGrua')?.value;
    if (!placa) {
        alert('Selecione uma Grua primeiro no filtro para exportar.');
        return;
    }

    const chartDom = document.getElementById('graficoDmIndividualGrua');
    const myChart = echarts.getInstanceByDom(chartDom);

    if (!myChart) {
        alert('Nenhum dado disponível no gráfico para exportar.');
        return;
    }

    const option = myChart.getOption();
    const dias = option.xAxis[0].data;
    const valores = option.series[0].data;

    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Veiculo,Data,DM (%)\n";

    for (let i = 0; i < dias.length; i++) {
        csvContent += `${placa},${dias[i]},${valores[i]}\n`;
    }

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `DM_GRUA_${placa}_${new Date().getTime()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};

window.renderizarRelatorioDM = function() {
    const tbody = document.getElementById('tabelaRelatorioDM');
    if (!tbody) return;

    if (typeof ordensServico === 'undefined' || !ordensServico || typeof frotasManutencao === 'undefined' || !frotasManutencao || frotasManutencao.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #94a3b8; padding: 20px;">Sem dados para gerar o relatório...</td></tr>`;
        return;
    }

    const filtro = document.getElementById('filtroPeriodoDM');
    let diasFiltro = 30;
    let diaInicio = new Date();
    diaInicio.setHours(0, 0, 0, 0);
    let hoje = new Date();
    hoje.setHours(23, 59, 59, 999);

    if (filtro && filtro.value) {
        if (filtro.value === 'mes_atual') {
            diaInicio.setDate(1);
        } else {
            diasFiltro = parseInt(filtro.value);
            diaInicio.setDate(diaInicio.getDate() - diasFiltro + 1);
        }
    } else {
        diaInicio.setDate(diaInicio.getDate() - 29);
    }

    let msTotalPeriodo = hoje - diaInicio;
    if (msTotalPeriodo <= 0) msTotalPeriodo = 1;

    const frotasValidas = frotasManutencao.filter(f => f.status === 'Ativo' && !_ehReservaDMT(f) && f.categoria && (f.categoria.toUpperCase() === 'TRITREM' || f.categoria.toUpperCase() === 'GRUA'));

    let html = '';
    const dadosExcel = [];

    frotasValidas.forEach(frota => {
        const placa = frota.cavalo;
        const placaNorm = _normPlacaDMT(placa);
        let frotaInicioStr = frota.data_inicial ? String(frota.data_inicial).split('T')[0] : '2026-04-01';
        let dtEntradaVeiculo = new Date(frotaInicioStr + 'T00:00:00');

        let msValidoVeiculo = 0;
        let overlapDispInicio = dtEntradaVeiculo > diaInicio ? dtEntradaVeiculo : diaInicio;
        if (overlapDispInicio < hoje) {
            msValidoVeiculo = (hoje - overlapDispInicio);
        }
        let horasValidoVeiculo = msValidoVeiculo / (1000 * 60 * 60);

        let tempoManutencaoTotalHoras = 0;
        let hsComum = 0;
        let hsSOS = 0;

        const todasOSCavalo = ordensServico.filter(o => _normPlacaDMT(o.placa) === placaNorm && o.status !== 'Agendada' && o.tipo !== 'Cavalo Disponível S/ Carreta');
        let intervalos = [];

        todasOSCavalo.forEach(os => {
            const osInicio = window.corrigirDataSupabase(os.data_abertura);
            if (!osInicio) return;

            let osFim = os.data_conclusao ? window.corrigirDataSupabase(os.data_conclusao) : hoje;

            let inicioValido = osInicio > dtEntradaVeiculo ? osInicio : dtEntradaVeiculo;
            const overlapInicio = inicioValido > diaInicio ? inicioValido : diaInicio;
            const overlapFim = osFim < hoje ? osFim : hoje;

            if (overlapInicio < overlapFim) {
                intervalos.push([overlapInicio.getTime(), overlapFim.getTime(), os.tipo, os.prioridade, os.descricao]);
            }
        });

        if (intervalos.length > 0) {
            intervalos.sort((a, b) => a[0] - b[0]);
            let merged = [[intervalos[0][0], intervalos[0][1]]];
            for (let i = 1; i < intervalos.length; i++) {
                let last = merged[merged.length - 1];
                let current = intervalos[i];
                if (current[0] <= last[1]) {
                    last[1] = Math.max(last[1], current[1]);
                } else {
                    merged.push([current[0], current[1]]);
                }
            }

            merged.forEach(iv => {
                tempoManutencaoTotalHoras += (iv[1] - iv[0]) / (1000 * 60 * 60);
            });

            intervalos.forEach(iv => {
                const tipoOS = (iv[2] || '').toUpperCase();
                const prioridadeOS = (iv[3] || '').toUpperCase();
                const descOS = (iv[4] || '').toUpperCase();
                if (tipoOS.includes('S.O.S') || tipoOS.includes('SOS') || tipoOS.includes('SOCORRO') || prioridadeOS.includes('EMERGÊNCIA') || descOS.includes('SOS') || descOS.includes('S.O.S')) {
                    hsSOS += (iv[1] - iv[0]) / (1000 * 60 * 60);
                } else {
                    hsComum += (iv[1] - iv[0]) / (1000 * 60 * 60);
                }
            });

            let totalBruto = hsSOS + hsComum;
            if (totalBruto > 0 && tempoManutencaoTotalHoras < totalBruto) {
                let fator = tempoManutencaoTotalHoras / totalBruto;
                hsSOS *= fator;
                hsComum *= fator;
            }
        }

        if (tempoManutencaoTotalHoras > horasValidoVeiculo) tempoManutencaoTotalHoras = horasValidoVeiculo;

        let horasDisponivel = horasValidoVeiculo - tempoManutencaoTotalHoras;
        if (horasDisponivel < 0) horasDisponivel = 0;

        let percentDM = horasValidoVeiculo > 0 ? (horasDisponivel / horasValidoVeiculo) * 100 : 100;

        let corDm = percentDM >= 90 ? 'text-emerald-400' : (percentDM >= 80 ? 'text-amber-400' : 'text-rose-400');
        let iconDm = percentDM >= 90 ? 'fa-check-circle' : (percentDM >= 80 ? 'fa-exclamation-triangle' : 'fa-times-circle');

        let badgeStatus = '<span style="background: rgba(16, 185, 129, 0.2); color: #10b981; padding: 4px 10px; border-radius: 4px; font-weight: bold; border: 1px solid rgba(16,185,129,0.3); font-size: 0.8rem;">Disponível</span>';

        let dtAberturaOSAberta = null;
        const temAberta = todasOSCavalo.find(o => o.status !== 'Concluída' && o.status !== 'Resolvido');
        if (temAberta) {
            badgeStatus = `<span style="background: rgba(239, 68, 68, 0.2); color: #ef4444; padding: 4px 10px; border-radius: 4px; font-weight: bold; border: 1px solid rgba(239,68,68,0.3); font-size: 0.8rem;">OS #${temAberta.id || temAberta.numero_os}</span>`;
            dtAberturaOSAberta = window.corrigirDataSupabase(temAberta.data_abertura);
        }

        const hTrabalho = Math.floor(horasValidoVeiculo);
        const mTrabalho = Math.round((horasValidoVeiculo - hTrabalho) * 60);

        const hManut = Math.floor(tempoManutencaoTotalHoras);
        const mManut = Math.round((tempoManutencaoTotalHoras - hManut) * 60);

        const hDisp = Math.floor(horasDisponivel);
        const mDisp = Math.round((horasDisponivel - hDisp) * 60);

        dadosExcel.push({
            "Categoria": frota.categoria || "N/A",
            "Placa": placa,
            "Tempo Base (h)": horasValidoVeiculo.toFixed(2),
            "Tempo Manutenção (h)": tempoManutencaoTotalHoras.toFixed(2),
            "Manut. Corretiva/Prev (h)": hsComum.toFixed(2),
            "Manut. S.O.S (h)": hsSOS.toFixed(2),
            "Tempo Disponível (h)": horasDisponivel.toFixed(2),
            "DM (%)": percentDM.toFixed(2),
            "Status": temAberta ? "Em Manutenção" : "Disponível",
            "Entrada O.S (Se em manut.)": dtAberturaOSAberta ? dtAberturaOSAberta.toLocaleString('pt-BR') : '-'
        });

        html += `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.05); background: rgba(0,0,0,0.1); transition: 0.2s;" onmouseover="this.style.background='rgba(255,255,255,0.05)'" onmouseout="this.style.background='rgba(0,0,0,0.1)'">
                <td style="padding: 15px; color: #fff; font-weight: bold; font-size: 1.1rem; border-left: 3px solid ${percentDM >= 90 ? '#10b981' : (percentDM >= 80 ? '#f59e0b' : '#ef4444')}">${placa} <span style="font-size:0.75rem; color:#94a3b8; display:block;">${frota.categoria || ''}</span></td>
                <td style="padding: 15px; color: #cbd5e1; font-weight: 500;">${hTrabalho}h ${mTrabalho}m</td>
                <td style="padding: 15px; color: #f87171; font-weight: bold;">${hManut}h ${mManut}m</td>
                <td style="padding: 15px; color: #3b82f6; font-weight: bold;">${hDisp}h ${mDisp}m</td>
                <td style="padding: 15px; font-weight: 900; font-size: 1.2rem;" class="${corDm}">
                    ${percentDM.toFixed(2)}% <i class="fas ${iconDm}" style="font-size: 1rem; margin-left: 5px;"></i>
                </td>
                <td style="padding: 15px; text-align: right;">${badgeStatus}</td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
    window.dadosRelatorioDMExport = dadosExcel;
};

window.exportarRelatorioDMExcel = function() {
    if (!window.dadosRelatorioDMExport || window.dadosRelatorioDMExport.length === 0) {
        alert("Sem dados para exportar.");
        return;
    }

    let csvContent = "data:text/csv;charset=utf-8,";
    const headers = Object.keys(window.dadosRelatorioDMExport[0]).join(",");
    csvContent += headers + "\n";

    window.dadosRelatorioDMExport.forEach(row => {
        const values = Object.values(row).map(val => `"${val}"`).join(",");
        csvContent += values + "\n";
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Relatorio_DM_Por_Cavalo_${new Date().getTime()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};