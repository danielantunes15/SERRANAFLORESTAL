// ==================== modules/executivo/reuniao_resultados/rr_manutencao.js ====================
// Pilar 3: Indicadores Executivos de Manutenção (DM, O.S., MTTR, Custos), Almoxarifado e Top 7 Ofensores

window.rrManRankingsCache = {
    frotas: {},
    motoristas: {},
    gruas: {},
    operadores: {}
};

window.rrManHelpers = {
    normKey(val) {
        return String(val || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    },
    esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },
    parseLocal(dateStr) {
        if (!dateStr || dateStr === 'null' || dateStr === 'undefined') return null;
        let str = String(dateStr).trim();
        str = str.includes('T')
            ? str.split('.')[0].split('+')[0].split('Z')[0]
            : str.replace(' ', 'T').split('.')[0].split('+')[0].split('Z')[0];
        const d = new Date(str);
        return isNaN(d.getTime()) ? null : d;
    },
    fmtDataHoraBR(dateStr) {
        const dt = this.parseLocal(dateStr);
        if (!dt) return '-';
        const d = String(dt.getDate()).padStart(2, '0');
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const a = dt.getFullYear();
        const h = String(dt.getHours()).padStart(2, '0');
        const min = String(dt.getMinutes()).padStart(2, '0');
        return `${d}/${m}/${a} ${h}:${min}`;
    },
    mapCategoria(tipoVeiculo) {
        const t = String(tipoVeiculo || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (!t) return 'OUTROS';
        if (t.includes('CAVALO') || t.includes('TRITREM')) return 'TRITREM';
        if (t.includes('GRUA')) return 'GRUA';
        if (t.includes('SEMI') || t.includes('REBOQUE') || t.includes('CARRETA') || t.includes('BITREM')) return 'SEMIRREBOQUE';
        return t;
    },
    isOsExcluidaRanking(os) {
        const tipoNorm = String(os.tipo || '')
            .toUpperCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
        const statusNorm = String(os.status || '')
            .toUpperCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');

        if (statusNorm === 'AGENDADA') return true;
        if (
            tipoNorm.includes('PREVENTIVA') ||
            tipoNorm.includes('REVISAO') ||
            tipoNorm.includes('S.O.S') ||
            tipoNorm.includes('SOS') ||
            tipoNorm.includes('CAVALO DISPONIVEL')
        ) {
            return true;
        }
        return false;
    },
    fmtHoras(hDec) {
        if (!hDec || isNaN(hDec) || hDec <= 0) return '00h 00m';
        const h = Math.floor(hDec);
        const m = Math.round((hDec - h) * 60);
        return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
    },
    fmtMoney(v) {
        return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    },
    fmtISO(dt) {
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }
};

window.carregarPilarManutencao = async function(filtros) {
    const { filialId, ano, mes, dataInicio, dataFim } = filtros || window.rrObterFiltros();
    const f = (q) => window.rrAplicarFiltroFilial(q, filialId);
    const MH = window.rrManHelpers;

    const dtAntIni = new Date(ano, mes - 2, 1, 0, 0, 0);
    const dtAntFim = new Date(ano, mes - 1, 0, 23, 59, 59);
    const dtAtIni = new Date(dataInicio + 'T00:00:00');
    const dtAtFim = new Date(dataFim + 'T23:59:59');

    // Janela do mês atual cheio (para Evolução Mensal não distorcer quando filtro global está em D-7 ou D-1)
    const dtMesAtIni = new Date(ano, mes - 1, 1, 0, 0, 0);
    const dtMesAtFim = new Date(ano, mes, 0, 23, 59, 59);

    // Janela Semanal: Últimos 7 dias fechados (até D-1 se mês vigente) × 7 dias anteriores
    const hojeZero = new Date();
    hojeZero.setHours(0, 0, 0, 0);
    const ontemFim = new Date(hojeZero);
    ontemFim.setDate(ontemFim.getDate() - 1);
    ontemFim.setHours(23, 59, 59, 999);

    const dtFimFiltroZero = new Date(dataFim + 'T00:00:00');
    const dtSemAtFim = dtFimFiltroZero >= hojeZero
        ? ontemFim
        : new Date(dataFim + 'T23:59:59');

    const dtSemAtIni = new Date(dtSemAtFim.getFullYear(), dtSemAtFim.getMonth(), dtSemAtFim.getDate() - 6, 0, 0, 0);
    const dtSemAntFim = new Date(dtSemAtIni.getFullYear(), dtSemAtIni.getMonth(), dtSemAtIni.getDate() - 1, 23, 59, 59);
    const dtSemAntIni = new Date(dtSemAntFim.getFullYear(), dtSemAntFim.getMonth(), dtSemAntFim.getDate() - 6, 0, 0, 0);

    const [resDocs, resAlmox] = await Promise.all([
        f(window.supabaseClient.from('frotas_documentos').select('id, placa, apelido, numero_go, tipo_veiculo, status_operacional, ativo, data_entrada, filial_id')),
        f(window.supabaseClient.from('almoxarifado_pecas').select('id, nome, codigo, quantidade, estoque_minimo, preco_medio, categoria'))
    ]);

    let ordensTodas = [];
    let from = 0;
    const step = 1000;
    let continuar = true;
    while (continuar) {
        const { data: lote, error } = await f(
            window.supabaseClient
                .from('ordens_servico')
                .select('id, numero_os, placa, go, motorista, problema, observacoes, status, tipo, prioridade, data_abertura, data_conclusao, previsao_entrega, mecanico_responsavel, inativa')
                .order('id', { ascending: false })
                .range(from, from + step - 1)
        );
        if (error || !lote || lote.length === 0) break;
        ordensTodas = ordensTodas.concat(lote);
        if (lote.length < step) continuar = false;
        else from += step;
    }

    const ordens = ordensTodas.filter(o => o.inativa !== 1 && o.inativa !== true);

    const dtMinBusca = dtSemAntIni < dtAntIni ? dtSemAntIni : dtAntIni;
    const dtMaxBusca = dtMesAtFim > dtAtFim ? dtMesAtFim : dtAtFim;

    const osDoisMesesIds = ordens
        .filter(o => {
            const dt = MH.parseLocal(o.data_abertura);
            return dt && dt >= dtMinBusca && dt <= dtMaxBusca;
        })
        .map(o => o.id);

    let pecasUsadas = [];
    if (osDoisMesesIds.length > 0) {
        const chunk = 500;
        const promises = [];
        for (let i = 0; i < osDoisMesesIds.length; i += chunk) {
            promises.push(
                f(window.supabaseClient
                    .from('os_pecas_utilizadas')
                    .select('os_id, peca_id, quantidade, valor_unitario, compartimento, status')
                    .in('os_id', osDoisMesesIds.slice(i, i + chunk)))
            );
        }
        const resAll = await Promise.all(promises);
        resAll.forEach(r => { if (r.data) pecasUsadas = pecasUsadas.concat(r.data); });
    }

    const frotasAtivas = (resDocs.data || [])
        .filter(d => d.ativo !== false && String(d.status_operacional || '').toUpperCase() !== 'INATIVO')
        .map(d => ({
            chaves: new Set([MH.normKey(d.placa), MH.normKey(d.apelido), MH.normKey(d.numero_go)].filter(Boolean)),
            categoria: MH.mapCategoria(d.tipo_veiculo),
            data_entrada: d.data_entrada || '2026-04-01'
        }))
        .filter(x => x.chaves.size > 0 && x.categoria !== 'SEMIRREBOQUE');

    const almoxPecas = resAlmox.data || [];

    const nomesMes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const labelAtual = `${nomesMes[mes - 1]}/${String(ano).slice(2)}`;
    const labelAnterior = `${nomesMes[dtAntIni.getMonth()]}/${String(dtAntIni.getFullYear()).slice(2)}`;

    const fmtCurta = (dt) => `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const labelSemAtual = `${fmtCurta(dtSemAtIni)} a ${fmtCurta(dtSemAtFim)}`;
    const labelSemAnterior = `${fmtCurta(dtSemAntIni)} a ${fmtCurta(dtSemAntFim)}`;

    window.renderizarPilarManutencao({
        ordens,
        frotasAtivas,
        pecasUsadas,
        almoxPecas,
        dtAtIni,
        dtAtFim,
        dtMesAtIni,
        dtMesAtFim,
        dtAntIni,
        dtAntFim,
        dtSemAtIni,
        dtSemAtFim,
        dtSemAntIni,
        dtSemAntFim,
        labelAtual,
        labelAnterior,
        labelSemAtual,
        labelSemAnterior
    });
};

window.rrCalcDMPeriodoManut = function(frotas, ordens, dtIni, dtFim, categoriaAlvo) {
    const MH = window.rrManHelpers;
    const hoje = new Date();
    const fimReal = dtFim > hoje ? hoje : dtFim;
    if (dtIni >= fimReal) return 100;

    const lista = frotas.filter(f => f.categoria === categoriaAlvo);
    if (lista.length === 0) return 100;

    let somaBase = 0;
    let somaManut = 0;

    lista.forEach(frota => {
        let dtEnt = new Date(frota.data_entrada + 'T00:00:00');
        if (isNaN(dtEnt.getTime())) dtEnt = new Date('2026-04-01T00:00:00');
        const iniVal = dtEnt > dtIni ? dtEnt : dtIni;
        if (iniVal >= fimReal) return;

        const hBase = (fimReal - iniVal) / 3600000;
        somaBase += hBase;

        const intervalos = [];
        ordens.forEach(os => {
            if (os.status === 'Agendada' || os.tipo === 'Cavalo Disponível S/ Carreta') return;
            const pN = MH.normKey(os.placa);
            const gN = MH.normKey(os.go);
            if (!((pN && frota.chaves.has(pN)) || (gN && frota.chaves.has(gN)))) return;

            const oIni = MH.parseLocal(os.data_abertura);
            if (!oIni) return;
            const oFim = os.data_conclusao ? MH.parseLocal(os.data_conclusao) : hoje;
            const ovIni = oIni > iniVal ? oIni : iniVal;
            const ovFim = oFim < fimReal ? oFim : fimReal;
            if (ovIni < ovFim) intervalos.push([ovIni.getTime(), ovFim.getTime()]);
        });

        if (intervalos.length > 0) {
            intervalos.sort((a, b) => a[0] - b[0]);
            const merged = [intervalos[0]];
            for (let i = 1; i < intervalos.length; i++) {
                const last = merged[merged.length - 1];
                if (intervalos[i][0] <= last[1]) last[1] = Math.max(last[1], intervalos[i][1]);
                else merged.push(intervalos[i]);
            }
            let hMan = 0;
            merged.forEach(iv => { hMan += (iv[1] - iv[0]) / 3600000; });
            somaManut += Math.min(hMan, hBase);
        }
    });

    return somaBase > 0 ? Math.max(0, ((somaBase - somaManut) / somaBase) * 100) : 100;
};

window.renderizarPilarManutencao = function(ctx) {
    const MH = window.rrManHelpers;
    const {
        ordens, frotasAtivas, pecasUsadas, almoxPecas,
        dtAtIni, dtAtFim, dtMesAtIni, dtMesAtFim,
        dtAntIni, dtAntFim, dtSemAtIni, dtSemAtFim, dtSemAntIni, dtSemAntFim,
        labelAtual, labelAnterior, labelSemAtual, labelSemAnterior
    } = ctx;
    const hoje = new Date();

    const mapAlmox = {};
    almoxPecas.forEach(p => { mapAlmox[String(p.id)] = p; });

    const resumirPeriodo = (dtIni, dtFim) => {
        const osPeriodo = ordens.filter(o => {
            const dt = MH.parseLocal(o.data_abertura);
            return dt && dt >= dtIni && dt <= dtFim;
        });
        const osMap = {};
        osPeriodo.forEach(o => { osMap[String(o.id)] = o; });

        const concluidas = osPeriodo.filter(o => o.status === 'Concluída' && o.data_abertura && o.data_conclusao);
        let somaHorasMTTR = 0;
        concluidas.forEach(o => {
            const d1 = MH.parseLocal(o.data_abertura);
            const d2 = MH.parseLocal(o.data_conclusao);
            if (d1 && d2 && d2 > d1) somaHorasMTTR += (d2 - d1) / 3600000;
        });

        let custoPecas = 0, qtdPecas = 0;
        const custoPorFrota = {};
        const custoPorComp = { Cavalo: 0, '1º Comp': 0, '2º Comp': 0, '3º Comp': 0 };
        const custoPorPeca = {};

        pecasUsadas.forEach(p => {
            if (p.status !== 'Aprovado') return;
            const osRel = osMap[String(p.os_id)];
            if (!osRel) return;

            const cat = mapAlmox[String(p.peca_id)];
            const unit = parseFloat(p.valor_unitario) || (cat ? parseFloat(cat.preco_medio || 0) : 0);
            const qtd = parseFloat(p.quantidade || 0);
            const total = unit * qtd;

            custoPecas += total;
            qtdPecas += qtd;

            const placa = (osRel.placa && osRel.placa.trim() !== '-') ? osRel.placa.trim().toUpperCase() : 'S/ PLACA';
            custoPorFrota[placa] = (custoPorFrota[placa] || 0) + total;

            const compLow = String(p.compartimento || '').toLowerCase();
            if (compLow.includes('1')) custoPorComp['1º Comp'] += total;
            else if (compLow.includes('2')) custoPorComp['2º Comp'] += total;
            else if (compLow.includes('3')) custoPorComp['3º Comp'] += total;
            else custoPorComp.Cavalo += total;

            const nomePeca = cat ? cat.nome : `Peça #${p.peca_id}`;
            custoPorPeca[nomePeca] = (custoPorPeca[nomePeca] || 0) + total;
        });

        const porTipo = {};
        osPeriodo.forEach(o => {
            const t = (o.tipo || 'Outros').trim();
            porTipo[t] = (porTipo[t] || 0) + 1;
        });

        return {
            osPeriodo,
            dmFrota: window.rrCalcDMPeriodoManut(frotasAtivas, ordens, dtIni, dtFim, 'TRITREM'),
            dmGrua: window.rrCalcDMPeriodoManut(frotasAtivas, ordens, dtIni, dtFim, 'GRUA'),
            totalOS: osPeriodo.length,
            concluidasCount: concluidas.length,
            mttrHoras: concluidas.length > 0 ? somaHorasMTTR / concluidas.length : 0,
            custoPecas,
            qtdPecas,
            custoPorFrota,
            custoPorComp,
            custoPorPeca,
            porTipo
        };
    };

    const at = resumirPeriodo(dtAtIni, dtAtFim);
    const ant = resumirPeriodo(dtAntIni, dtAntFim);
    const mesAt = (dtAtIni.getTime() === dtMesAtIni.getTime() && dtAtFim.getTime() === dtMesAtFim.getTime())
        ? at
        : resumirPeriodo(dtMesAtIni, dtMesAtFim);
    const semAt = resumirPeriodo(dtSemAtIni, dtSemAtFim);
    const semAnt = resumirPeriodo(dtSemAntIni, dtSemAntFim);

    const abertasAgora = ordens.filter(o => o.status !== 'Concluída' && o.status !== 'Agendada');
    const atrasadasAgora = abertasAgora.filter(o => {
        if (!o.previsao_entrega) return false;
        const prev = MH.parseLocal(o.previsao_entrega);
        return prev && hoje > prev;
    });
    const sosAgora = abertasAgora.filter(o => o.tipo && o.tipo.toUpperCase().startsWith('S.O.S'));
    const sinistrosAgora = abertasAgora.filter(o => o.tipo === 'Sinistro' || o.status === 'Sinistrado');

    let itensCriticos = 0, itensZerados = 0, valorEstoque = 0;
    almoxPecas.forEach(p => {
        const q = parseFloat(p.quantidade || 0);
        const min = parseFloat(p.estoque_minimo || 0);
        const pm = parseFloat(p.preco_medio || 0);
        if (q <= 0) itensZerados++;
        if (min > 0 && q <= min) itensCriticos++;
        if (q > 0 && pm > 0) valorEstoque += (q * pm);
    });

    const qtdGruas = frotasAtivas.filter(f => f.categoria === 'GRUA').length;

    const setBadge = (id, vAt, vAnt, menorMelhor = false) => {
        const el = document.getElementById(id);
        if (!el || typeof window.rrCalcBadgeVariacao !== 'function') return;
        const b = window.rrCalcBadgeVariacao(vAt, vAnt, menorMelhor);
        el.className = `rr-pill ${b.cls}`;
        el.textContent = b.texto;
    };

    // 1. KPIs
    window.rrSetText('rrManDmFrota', `${at.dmFrota.toFixed(1)}%`);
    window.rrSetText('rrManDmFrotaSub', `Meta: 90,0%`);
    setBadge('rrManDmFrotaVar', at.dmFrota, ant.dmFrota, false);

    window.rrSetText('rrManDmGrua', `${at.dmGrua.toFixed(1)}%`);
    window.rrSetText('rrManDmGruaSub', `${qtdGruas} grua(s) ativa(s)`);
    setBadge('rrManDmGruaVar', at.dmGrua, ant.dmGrua, false);

    window.rrSetText('rrManOsAbertas', abertasAgora.length);
    window.rrSetText('rrManOsAbertasSub', `${atrasadasAgora.length} atrasada(s) • ${sosAgora.length} S.O.S`);
    const bBack = document.getElementById('rrManOsAbertasBadge');
    if (bBack) {
        bBack.className = `rr-pill ${atrasadasAgora.length > 0 ? 'danger' : (abertasAgora.length > 0 ? 'warn' : 'ok')}`;
        bBack.textContent = atrasadasAgora.length > 0 ? 'Atenção' : 'Controlado';
    }

    window.rrSetText('rrManOsMes', at.totalOS);
    window.rrSetText('rrManOsMesSub', `${at.concluidasCount} concluídas`);
    setBadge('rrManOsMesVar', at.totalOS, ant.totalOS, true);

    window.rrSetText('rrManMttr', MH.fmtHoras(at.mttrHoras));
    window.rrSetText('rrManMttrSub', `${at.concluidasCount} O.S. encerradas`);
    setBadge('rrManMttrVar', at.mttrHoras, ant.mttrHoras, true);

    window.rrSetText('rrManCustoPecas', MH.fmtMoney(at.custoPecas));
    window.rrSetText('rrManCustoPecasSub', `${Math.round(at.qtdPecas)} peça(s) aplicadas`);
    setBadge('rrManCustoPecasVar', at.custoPecas, ant.custoPecas, true);

    window.rrSetText('rrManEstoqueCritico', itensCriticos);
    window.rrSetText('rrManEstoqueCriticoSub', `${itensZerados} item(ns) zerado(s)`);
    const bEst = document.getElementById('rrManEstoqueBadge');
    if (bEst) {
        bEst.className = `rr-pill ${itensCriticos > 0 ? 'danger' : 'ok'}`;
        bEst.textContent = itensCriticos > 0 ? 'Repor' : 'Saudável';
    }

    window.rrSetText('rrManValorEstoque', MH.fmtMoney(valorEstoque));
    window.rrSetText('rrManValorEstoqueSub', `${almoxPecas.length} itens cadastrados`);

    // 2. Gráfico 1: Evolução Diária da DM (Frota)
    const labelsDias = [], serieDm = [], serieMeta = [];
    const dtCur = new Date(dtAtIni);
    const dtLim = dtAtFim > hoje ? hoje : dtAtFim;
    while (dtCur <= dtLim) {
        const dIniDia = new Date(dtCur.getFullYear(), dtCur.getMonth(), dtCur.getDate(), 0, 0, 0);
        const dFimDia = new Date(dtCur.getFullYear(), dtCur.getMonth(), dtCur.getDate(), 23, 59, 59);
        labelsDias.push(`${String(dtCur.getDate()).padStart(2, '0')}/${String(dtCur.getMonth() + 1).padStart(2, '0')}`);
        serieDm.push(Number(window.rrCalcDMPeriodoManut(frotasAtivas, ordens, dIniDia, dFimDia, 'TRITREM').toFixed(1)));
        serieMeta.push(90);
        dtCur.setDate(dtCur.getDate() + 1);
    }

    window.rrInitChart('manDmDiaria', 'rrChartManDmDiaria', {
        tooltip: { trigger: 'axis', backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#f8fafc' }, valueFormatter: v => `${v}%` },
        grid: { left: '3%', right: '3%', top: '12%', bottom: '10%', containLabel: true },
        xAxis: { type: 'category', data: labelsDias, axisLabel: { color: '#94a3b8', fontSize: 10 }, axisLine: { lineStyle: { color: '#334155' } } },
        yAxis: { type: 'value', min: 50, max: 100, axisLabel: { color: '#94a3b8', formatter: '{value}%' }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
        series: [
            { name: 'DM Frota (%)', type: 'line', smooth: true, data: serieDm, symbolSize: 6, itemStyle: { color: '#10b981' }, lineStyle: { width: 3, color: '#10b981' }, areaStyle: { color: 'rgba(16,185,129,0.15)' } },
            { name: 'Meta (90%)', type: 'line', data: serieMeta, symbol: 'none', lineStyle: { width: 2, type: 'dashed', color: '#fbbf24' } }
        ]
    });

    // 3. Gráfico 2: Top 8 Frotas por Custo de Peças
    const topFrotas = Object.entries(at.custoPorFrota).sort((a, b) => b[1] - a[1]).slice(0, 8).reverse();
    window.rrInitChart('manCustoFrota', 'rrChartManCustoFrota', {
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#f8fafc' }, valueFormatter: v => MH.fmtMoney(v) },
        grid: { left: '3%', right: '18%', top: '8%', bottom: '6%', containLabel: true },
        xAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 10 }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
        yAxis: { type: 'category', data: topFrotas.map(x => x[0]), axisLabel: { color: '#e2e8f0', fontSize: 11, fontWeight: 700 }, axisLine: { lineStyle: { color: '#334155' } } },
        series: [{
            type: 'bar',
            barMaxWidth: 22,
            data: topFrotas.map(x => Number(x[1].toFixed(2))),
            itemStyle: { color: '#f59e0b', borderRadius: [0, 5, 5, 0] },
            label: { show: true, position: 'right', color: '#f8fafc', fontSize: 10, formatter: p => MH.fmtMoney(p.value) }
        }]
    });

    // 4. Gráfico 3: O.S. por Tipo
    const dataTipos = Object.entries(at.porTipo).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 6);
    window.rrInitChart('manOsTipo', 'rrChartManOsTipo', {
        tooltip: { trigger: 'item', backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#f8fafc' }, formatter: '{b}: {c} ({d}%)' },
        legend: { bottom: 0, textStyle: { color: '#94a3b8', fontSize: 11 } },
        color: ['#38bdf8', '#f59e0b', '#ef4444', '#10b981', '#a855f7', '#64748b'],
        series: [{
            type: 'pie',
            radius: ['48%', '72%'],
            center: ['50%', '44%'],
            itemStyle: { borderRadius: 6, borderColor: '#1e293b', borderWidth: 3 },
            label: { show: false },
            data: dataTipos.length ? dataTipos : [{ name: 'Sem O.S.', value: 0 }]
        }]
    });

    // 5. Gráfico 4: Custo por Compartimento
    const compLabels = Object.keys(at.custoPorComp);
    const compVals = compLabels.map(k => Number(at.custoPorComp[k].toFixed(2)));
    window.rrInitChart('manComp', 'rrChartManCompartimento', {
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#f8fafc' }, valueFormatter: v => MH.fmtMoney(v) },
        grid: { left: '3%', right: '4%', top: '12%', bottom: '10%', containLabel: true },
        xAxis: { type: 'category', data: compLabels, axisLabel: { color: '#cbd5e1', fontSize: 11 }, axisLine: { lineStyle: { color: '#334155' } } },
        yAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 10 }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
        series: [{
            type: 'bar',
            barMaxWidth: 38,
            data: compVals,
            itemStyle: { color: '#a855f7', borderRadius: [6, 6, 0, 0] },
            label: { show: true, position: 'top', color: '#f8fafc', fontSize: 10, formatter: p => MH.fmtMoney(p.value) }
        }]
    });

    // 6. Tabelas Comparativas (Semanal D-7 + Mensal)
    const preencherTabelaCompManut = (tbodyId, cAt, cAnt, labelOs) => {
        const tbody = document.getElementById(tbodyId);
        if (!tbody) return;
        const linhas = [
            { nome: 'DM Frota (Tritrem)', antStr: `${cAnt.dmFrota.toFixed(1)}%`, atStr: `${cAt.dmFrota.toFixed(1)}%`, vAt: cAt.dmFrota, vAnt: cAnt.dmFrota, menorMelhor: false },
            { nome: 'DM Gruas', antStr: `${cAnt.dmGrua.toFixed(1)}%`, atStr: `${cAt.dmGrua.toFixed(1)}%`, vAt: cAt.dmGrua, vAnt: cAnt.dmGrua, menorMelhor: false },
            { nome: labelOs, antStr: String(cAnt.totalOS), atStr: String(cAt.totalOS), vAt: cAt.totalOS, vAnt: cAnt.totalOS, menorMelhor: true },
            { nome: 'O.S. Concluídas', antStr: String(cAnt.concluidasCount), atStr: String(cAt.concluidasCount), vAt: cAt.concluidasCount, vAnt: cAnt.concluidasCount, menorMelhor: false },
            { nome: 'MTTR (Tempo Médio O.S.)', antStr: MH.fmtHoras(cAnt.mttrHoras), atStr: MH.fmtHoras(cAt.mttrHoras), vAt: cAt.mttrHoras, vAnt: cAnt.mttrHoras, menorMelhor: true },
            { nome: 'Custo Peças Aplicadas', antStr: MH.fmtMoney(cAnt.custoPecas), atStr: MH.fmtMoney(cAt.custoPecas), vAt: cAt.custoPecas, vAnt: cAnt.custoPecas, menorMelhor: true }
        ];
        tbody.innerHTML = linhas.map(l => {
            const b = typeof window.rrCalcBadgeVariacao === 'function'
                ? window.rrCalcBadgeVariacao(l.vAt, l.vAnt, l.menorMelhor)
                : { texto: '—', cls: 'info' };
            return `
                <tr>
                    <td style="font-weight: 600; color: #f8fafc;">${l.nome}</td>
                    <td style="text-align: right; color: #94a3b8; font-family: monospace;">${l.antStr}</td>
                    <td style="text-align: right; color: #fff; font-weight: 700; font-family: monospace;">${l.atStr}</td>
                    <td style="text-align: right;"><span class="rr-pill ${b.cls}">${b.texto}</span></td>
                </tr>
            `;
        }).join('');
    };

    window.rrSetText('rrManCompSemPeriodoBadge', `${labelSemAnterior} → ${labelSemAtual}`);
    preencherTabelaCompManut('rrManCompSemTbody', semAt, semAnt, 'O.S. Abertas (7d)');

    window.rrSetText('rrManCompPeriodoBadge', `${labelAnterior} → ${labelAtual}`);
    preencherTabelaCompManut('rrManCompTbody', mesAt, ant, 'O.S. Abertas no Mês');

    // 7. Alertas Críticos — Oficina & Almoxarifado
    const elAlertas = document.getElementById('rrManAlertasLista');
    if (elAlertas) {
        const topPeca = Object.entries(at.custoPorPeca).sort((a, b) => b[1] - a[1])[0];
        elAlertas.innerHTML = `
            <div class="rr-insight-item">
                <div>
                    <strong>O.S. com Previsão Atrasada</strong>
                    <span>${atrasadasAgora.length > 0 ? `${atrasadasAgora.length} ordem(ns) ultrapassaram o prazo estimado de entrega.` : 'Nenhuma O.S. fora do prazo no momento.'}</span>
                </div>
                <span class="rr-pill ${atrasadasAgora.length > 0 ? 'danger' : 'ok'}">${atrasadasAgora.length} atrasada(s)</span>
            </div>
            <div class="rr-insight-item">
                <div>
                    <strong>Chamados S.O.S &amp; Sinistros Ativos</strong>
                    <span>${sosAgora.length} S.O.S em estrada e ${sinistrosAgora.length} veículo(s) sinistrado(s).</span>
                </div>
                <span class="rr-pill ${(sosAgora.length + sinistrosAgora.length) > 0 ? 'danger' : 'ok'}">${sosAgora.length + sinistrosAgora.length} ativo(s)</span>
            </div>
            <div class="rr-insight-item">
                <div>
                    <strong>Reposição de Estoque (Almoxarifado)</strong>
                    <span>${itensCriticos} item(ns) no estoque mínimo e ${itensZerados} item(ns) com saldo zerado.</span>
                </div>
                <span class="rr-pill ${itensCriticos > 0 ? 'warn' : 'ok'}">${itensCriticos} crítico(s)</span>
            </div>
            <div class="rr-insight-item">
                <div>
                    <strong>Peça de Maior Impacto no Mês</strong>
                    <span>${topPeca ? MH.esc(topPeca[0]) : 'Nenhuma peça aplicada no período.'}</span>
                </div>
                <span class="rr-pill info">${topPeca ? MH.fmtMoney(topPeca[1]) : 'R$ 0,00'}</span>
            </div>
        `;
    }

    // 8. Top 7 Ofensores (Exclui Preventiva, Revisão e S.O.S)
    window.renderizarTop7ManutencaoRR(at.osPeriodo, frotasAtivas, dtAtFim);
};

window.renderizarTop7ManutencaoRR = function(osPeriodo, frotasAtivas, dtAtFim) {
    const MH = window.rrManHelpers;
    const hoje = new Date();
    const fimLimite = dtAtFim > hoje ? hoje : dtAtFim;

    // Conjunto de chaves de Gruas cadastradas
    const gruasChaves = new Set();
    frotasAtivas.forEach(f => {
        if (f.categoria === 'GRUA') f.chaves.forEach(k => gruasChaves.add(k));
    });

    const ehGrua = (os) => {
        const pN = MH.normKey(os.placa);
        const gN = MH.normKey(os.go);
        if (pN && (gruasChaves.has(pN) || pN.startsWith('GSR') || pN.includes('GRUA'))) return true;
        if (gN && (gruasChaves.has(gN) || gN.startsWith('GSR') || gN.includes('GRUA'))) return true;
        return false;
    };

    const buckets = {
        frotas: {},
        motoristas: {},
        gruas: {},
        operadores: {}
    };

    const addBucket = (cat, chave, os, horas) => {
        if (!chave || chave === '-' || chave === 'NAO INFORMADO' || chave === 'NÃO INFORMADO') return;
        if (!buckets[cat][chave]) {
            buckets[cat][chave] = { nome: chave, qtd: 0, horas: 0, ordens: [] };
        }
        buckets[cat][chave].qtd++;
        buckets[cat][chave].horas += horas;
        buckets[cat][chave].ordens.push({ ...os, _horasParadas: horas });
    };

    osPeriodo.forEach(os => {
        // Desconsidera Preventiva, Revisão, S.O.S e Agendada
        if (MH.isOsExcluidaRanking(os)) return;

        const dIni = MH.parseLocal(os.data_abertura);
        const dFim = os.data_conclusao ? MH.parseLocal(os.data_conclusao) : fimLimite;
        const horas = (dIni && dFim && dFim > dIni) ? (dFim - dIni) / 3600000 : 0;

        const maquina = (os.placa && os.placa.trim() !== '-') ? os.placa.trim().toUpperCase() : ((os.go || '').trim().toUpperCase());
        const pessoa = (os.motorista || '').trim().toUpperCase();

        if (ehGrua(os)) {
            addBucket('gruas', maquina, os, horas);
            addBucket('operadores', pessoa, os, horas);
        } else {
            addBucket('frotas', maquina, os, horas);
            addBucket('motoristas', pessoa, os, horas);
        }
    });

    window.rrManRankingsCache = buckets;

    const renderLista = (elId, cat, vazioTxt) => {
        const el = document.getElementById(elId);
        if (!el) return;
        const top7 = Object.values(buckets[cat])
            .sort((a, b) => (b.qtd - a.qtd) || (b.horas - a.horas))
            .slice(0, 7);

        if (top7.length === 0) {
            el.innerHTML = `<div style="text-align:center; padding:18px; color:#64748b; font-size:0.8rem;">${vazioTxt}</div>`;
            return;
        }

        el.innerHTML = top7.map((item, idx) => {
            const chaveEsc = MH.esc(item.nome).replace(/'/g, "\\'");
            return `
                <div class="rr-insight-item" onclick="window.abrirModalRankingManutRR('${cat}', '${chaveEsc}')"
                     style="cursor: pointer; transition: border-color 0.15s, background 0.15s;"
                     onmouseover="this.style.borderColor='rgba(56,189,248,0.5)'; this.style.background='rgba(30,41,59,0.95)';"
                     onmouseout="this.style.borderColor='rgba(148,163,184,0.1)'; this.style.background='rgba(15,23,42,0.65)';"
                     title="Clique para ver problemas e horas paradas">
                    <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                        <span style="width:22px; height:22px; border-radius:6px; background:rgba(56,189,248,0.14); color:#38bdf8; font-size:0.72rem; font-weight:800; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                            ${idx + 1}º
                        </span>
                        <div style="min-width:0;">
                            <strong style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${MH.esc(item.nome)}</strong>
                            <span>Tempo parado: ${MH.fmtHoras(item.horas)}</span>
                        </div>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                        <span class="rr-pill ${item.qtd >= 4 ? 'danger' : 'warn'}">${item.qtd} O.S.</span>
                        <i class="fas fa-chevron-right" style="color:#64748b; font-size:0.7rem;"></i>
                    </div>
                </div>
            `;
        }).join('');
    };

    renderLista('rrManTopFrotas', 'frotas', 'Nenhuma O.S. corretiva de frota no período.');
    renderLista('rrManTopMotoristas', 'motoristas', 'Nenhum motorista com O.S. corretiva no período.');
    renderLista('rrManTopGruas', 'gruas', 'Nenhuma O.S. corretiva de grua no período.');
    renderLista('rrManTopOperadores', 'operadores', 'Nenhum operador com O.S. corretiva no período.');
};

window.abrirModalRankingManutRR = function(categoria, chave) {
    const MH = window.rrManHelpers;
    const item = window.rrManRankingsCache?.[categoria]?.[chave];
    if (!item) return;

    const titulosCat = {
        frotas: 'Frota',
        motoristas: 'Motorista',
        gruas: 'Grua',
        operadores: 'Operador'
    };

    document.getElementById('rrManModalTitulo').innerHTML =
        `<i class="fas fa-tools" style="color:#38bdf8;"></i> ${titulosCat[categoria] || 'Detalhes'}: ${MH.esc(item.nome)}`;
    document.getElementById('rrManModalQtdOS').textContent = item.qtd;
    document.getElementById('rrManModalHorasTotal').textContent = MH.fmtHoras(item.horas);
    document.getElementById('rrManModalMediaOS').textContent = MH.fmtHoras(item.qtd > 0 ? item.horas / item.qtd : 0);

    const listaEl = document.getElementById('rrManModalListaOS');
    if (listaEl) {
        const ordenadas = [...item.ordens].sort((a, b) => (b._horasParadas || 0) - (a._horasParadas || 0));
        listaEl.innerHTML = ordenadas.map(os => {
            const num = os.numero_os || os.id;
            const prob = (os.problema || os.observacoes || 'Problema não detalhado.').replace(/\[FOTOS_OS\]:[^\n]*/gi, '').trim();
            const infoExtra = (categoria === 'motoristas' || categoria === 'operadores')
                ? `Equipamento: <strong>${MH.esc(os.placa || os.go || '-')}</strong>`
                : `Responsável: <strong>${MH.esc(os.motorista || 'Não informado')}</strong>`;
            const statusCls = os.status === 'Concluída' ? 'ok' : 'warn';

            return `
                <div class="rr-insight-item" style="flex-direction: column; align-items: stretch; gap: 8px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <strong style="color:#38bdf8;">O.S. #${num}</strong>
                            <span class="rr-pill info">${MH.esc(os.tipo || 'Corretiva')}</span>
                            <span class="rr-pill ${statusCls}">${MH.esc(os.status || 'Aberta')}</span>
                        </div>
                        <span class="rr-pill danger"><i class="fas fa-clock" style="margin-right:4px;"></i>${MH.fmtHoras(os._horasParadas)}</span>
                    </div>
                    <div style="font-size:0.83rem; color:#e2e8f0; background:rgba(30,41,59,0.8); padding:8px 10px; border-radius:6px; border-left:3px solid #f87171;">
                        ${MH.esc(prob)}
                    </div>
                    <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; font-size:0.74rem; color:#94a3b8;">
                        <span>${infoExtra} • Mecânico: ${MH.esc(os.mecanico_responsavel || '-')}</span>
                        <span>Abertura: ${MH.fmtDataHoraBR(os.data_abertura)} • Conclusão: ${os.data_conclusao ? MH.fmtDataHoraBR(os.data_conclusao) : 'Em andamento'}</span>
                    </div>
                </div>
            `;
        }).join('');
    }

    document.getElementById('modalDetalhesRankingManutRR').style.display = 'flex';
};

window.fecharModalRankingManutRR = function() {
    document.getElementById('modalDetalhesRankingManutRR').style.display = 'none';
};

window.toggleTop7ManutencaoRR = function() {
    const body = document.getElementById('rrManTop7Body');
    const btn = document.getElementById('rrManTop7ToggleBtn');
    if (!body) return;

    const abrir = body.style.display === 'none' || !body.style.display;
    body.style.display = abrir ? 'grid' : 'none';

    if (btn) {
        btn.innerHTML = abrir
            ? '<i class="fas fa-chevron-up"></i> Ocultar'
            : '<i class="fas fa-chevron-down"></i> Visualizar';
    }
};