// ==================== modules/executivo/reuniao_resultados/rr_financeiro.js ====================
// Pilar 4 (entre Manutenção e Plano de Ação): Faturamento, Metas Financeiras e Onde Deixamos de Ganhar (R$)
// Respeita o ciclo de fechamento individual de cada filial (metas_gerenciais: Quinzenal / Mensal, Transp. e Carreg.)

window.rrFinHelpers = {
    criarDataClamped(ano, mesZeroBased, dia) {
        const base = new Date(ano, mesZeroBased, 1);
        const ultimoDia = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
        const diaValido = Math.min(Math.max(1, parseInt(dia, 10) || 1), ultimoDia);
        return new Date(base.getFullYear(), base.getMonth(), diaValido);
    },
    fmtKey(dt) {
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    },
    fmtBR(key) {
        if (!key || !key.includes('-')) return key || '';
        const [a, m, d] = key.split('-');
        return `${d}/${m}`;
    },
    calcularCicloFilial(metaCfg, filialIdStr, ano, mesUmBased) {
        const mesIdx = mesUmBased - 1;
        const isF6 = String(filialIdStr) === '6';
        const padraoTipo = isF6 ? 'mensal' : 'quinzenal';
        const padraoD1 = isF6 ? 25 : 5;
        const padraoD2 = isF6 ? 24 : 20;

        const tipoT = metaCfg?.tipo_periodo_transp || padraoTipo;
        const tipoC = metaCfg?.tipo_periodo_carreg || padraoTipo;
        const d1 = parseInt(metaCfg?.dia_fechamento_1, 10) || padraoD1;
        const d2 = parseInt(metaCfg?.dia_fechamento_2, 10) || padraoD2;
        const dc1 = parseInt(metaCfg?.dia_fechamento_carreg_1, 10) || d1;
        const dc2 = parseInt(metaCfg?.dia_fechamento_carreg_2, 10) || d2;

        const calcIntervalo = (tipo, diaA, diaB) => {
            let ini, fim;
            if (tipo === 'mensal') {
                ini = (diaA > diaB)
                    ? this.criarDataClamped(ano, mesIdx - 1, diaA)
                    : this.criarDataClamped(ano, mesIdx, diaA);
                fim = this.criarDataClamped(ano, mesIdx, diaB);
            } else {
                // Quinzenal: mês completo vai de (diaB + 1) do mês anterior até diaB do mês de referência
                ini = new Date(ano, mesIdx - 1, diaB + 1);
                fim = this.criarDataClamped(ano, mesIdx, diaB);
            }
            const dias = Math.max(1, Math.round((fim - ini) / 86400000) + 1);
            return { iniKey: this.fmtKey(ini), fimKey: this.fmtKey(fim), dias };
        };

        const transp = calcIntervalo(tipoT, d1, d2);
        const carreg = calcIntervalo(tipoC, dc1, dc2);

        return {
            transp,
            carreg,
            minKey: transp.iniKey < carreg.iniKey ? transp.iniKey : carreg.iniKey,
            maxKey: transp.fimKey > carreg.fimKey ? transp.fimKey : carreg.fimKey,
            metaDiaTransp: parseFloat(metaCfg?.meta_diaria_transporte) || 0,
            metaDiaCarreg: parseFloat(metaCfg?.meta_diaria_carregamento) || 0
        };
    }
};

window.carregarPilarFinanceiro = async function(filtros) {
    const { filialId, ano, mes } = filtros || window.rrObterFiltros();
    const f = (q) => window.rrAplicarFiltroFilial(q, filialId);
    const H = window.rrOpHelpers;
    const FH = window.rrFinHelpers;

    // 1. Busca metas_gerenciais (ciclos de fechamento), tarifadores e gruas próprias
    const [resMetas, resTarif, resGruas] = await Promise.all([
        window.supabaseClient.from('metas_gerenciais').select('*'),
        f(window.supabaseClient
            .from('tarifadores')
            .select('id, nome, preco_carregamento, data_inicio, data_fim, data_importacao, ativo, filial_id, operacao, dados')
            .order('ativo', { ascending: false })
            .order('data_inicio', { ascending: false })),
        window.supabaseClient.from('config_gruas').select('codigos, tipo_frente')
    ]);

    const metasPorFilial = {};
    (resMetas.data || []).forEach(m => {
        metasPorFilial[String(m.filial_id)] = m;
    });

    // Monta o mapa de ciclos por filial
    const ciclosPorFilial = {};
    const idsParaCalcular = new Set();
    if (filialId !== 'TODAS') {
        idsParaCalcular.add(String(filialId));
    } else {
        (window.rrState?.filiais || []).forEach(fil => idsParaCalcular.add(String(fil.id)));
        Object.keys(metasPorFilial).forEach(k => { if (k !== 'CENTRAL') idsParaCalcular.add(k); });
        if (idsParaCalcular.size === 0) idsParaCalcular.add('CENTRAL');
    }

    let minKeyGlobal = '9999-12-31';
    let maxKeyGlobal = '0000-01-01';

    idsParaCalcular.forEach(fId => {
        const ciclo = FH.calcularCicloFilial(metasPorFilial[fId] || null, fId, ano, mes);
        ciclosPorFilial[fId] = ciclo;
        if (ciclo.minKey < minKeyGlobal) minKeyGlobal = ciclo.minKey;
        if (ciclo.maxKey > maxKeyGlobal) maxKeyGlobal = ciclo.maxKey;
    });

    const getCiclo = (fId) => {
        const key = String(fId ?? (filialId !== 'TODAS' ? filialId : 'CENTRAL'));
        if (!ciclosPorFilial[key]) {
            ciclosPorFilial[key] = FH.calcularCicloFilial(metasPorFilial[key] || null, key, ano, mes);
        }
        return ciclosPorFilial[key];
    };

    // Margem de busca no Supabase para garantir que todas as viagens do ciclo venham
    const dtMinBusca = new Date(minKeyGlobal + 'T00:00:00');
    dtMinBusca.setDate(dtMinBusca.getDate() - 12);
    const dtMaxBusca = new Date(maxKeyGlobal + 'T23:59:59');
    dtMaxBusca.setDate(dtMaxBusca.getDate() + 8);
    const minISO = `${FH.fmtKey(dtMinBusca)}T00:00:00`;
    const maxISO = `${FH.fmtKey(dtMaxBusca)}T23:59:59`;

    const [resPerdas, resCount] = await Promise.all([
        f(window.supabaseClient
            .from('logistica_controle_perdas')
            .select('*')
            .gte('data', minKeyGlobal)
            .lte('data', maxKeyGlobal)
            .limit(5000)),
        f(window.supabaseClient
            .from('historico_viagens')
            .select('*', { count: 'exact', head: true })
            .gte('created_at', minISO)
            .lte('created_at', maxISO))
    ]);

    const gruasProprias = new Set();
    (resGruas.data || []).forEach(g => {
        const tipo = String(g.tipo_frente || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (tipo.includes('PROPRIA') && g.codigos) {
            g.codigos.split(',').forEach(c => {
                const cod = c.trim().toUpperCase().replace(/[-\s]/g, '');
                if (cod && cod !== '0' && cod !== 'OUTRAS') gruasProprias.add(cod);
            });
        }
    });

    let viagens = [];
    const totalCount = resCount.count || 0;
    if (totalCount > 0) {
        const step = 1000;
        const promises = [];
        for (let from = 0; from < totalCount; from += step) {
            promises.push(
                f(window.supabaseClient
                    .from('historico_viagens')
                    .select('filial_id, transportadora, fornecedor, operacao, tipo_conjunto, placa, grua, pesoLiquido, volumeReal, distanciaAsfalto, distanciaTerra, distancia_total, valor_cte, dtFimDescarFabrica, dataDaBaseExcel, created_at')
                    .gte('created_at', minISO)
                    .lte('created_at', maxISO)
                    .range(from, from + step - 1))
            );
        }
        const resAll = await Promise.all(promises);
        resAll.forEach(r => { if (r.data) viagens = viagens.concat(r.data); });
    }

    // Seleção de tarifador respeitando filial, vigência e operação (BA/MG na Filial 6)
    const tarifadores = resTarif.data || [];
    const selecionarTarifador = (fId, tipoConj, operacao, dataKey) => {
        if (!tarifadores.length) return null;
        const daFilial = tarifadores.filter(t => String(t.filial_id) === String(fId));
        const pool = daFilial.length ? daFilial : tarifadores;

        const vigentes = dataKey
            ? pool.filter(t => {
                const ini = t.data_inicio ? String(t.data_inicio).slice(0, 10) : (t.data_importacao ? String(t.data_importacao).slice(0, 10) : '1900-01-01');
                const fim = t.data_fim ? String(t.data_fim).slice(0, 10) : '9999-12-31';
                return dataKey >= ini && dataKey <= fim;
            })
            : [];
        const base = vigentes.length ? vigentes : (pool.filter(t => t.ativo).length ? pool.filter(t => t.ativo) : pool);

        const tipoUp = String(tipoConj || '').toUpperCase();
        const isBi = tipoUp.includes('BI') || tipoUp.includes('BTSD');
        const opUp = String(operacao || '').toUpperCase();

        if (String(fId) === '6') {
            const opAlvo = opUp === 'MG' ? 'MG' : 'BA';
            const matchOp = (t) => String(t.operacao || '').toUpperCase() === opAlvo || String(t.nome || '').toUpperCase().includes(opAlvo);
            const matchVeic = (t) => isBi ? String(t.nome || '').toUpperCase().includes('BI') : String(t.nome || '').toUpperCase().includes('TRI');
            return base.find(t => matchOp(t) && matchVeic(t)) || base.find(matchOp) || base[0];
        }

        if (isBi) {
            return base.find(t => String(t.nome || '').toUpperCase().includes('BI')) || base[0];
        }
        return base[0];
    };

    const calcTarifa = (tarifObj, asf, ter, distDb, fId) => {
        if (!tarifObj || !Array.isArray(tarifObj.dados) || !tarifObj.dados.length) return 0;
        const dados = tarifObj.dados;
        if (dados[0].is_raio || dados[0].raio_inicial !== undefined) {
            const dist = (asf + ter) > 0 ? (asf + ter) : distDb;
            const enc = dados.find(t => dist >= parseFloat(t.raio_inicial) && dist <= parseFloat(t.raio_final)) || dados[dados.length - 1];
            return enc ? (parseFloat(enc.tarifa) || 0) : 0;
        }
        const aLim = [...new Set(dados.map(d => parseFloat(d.asfalto)))].sort((a, b) => a - b);
        const tLim = [...new Set(dados.map(d => parseFloat(d.terra)))].sort((a, b) => a - b);
        const isLencois = String(fId) === '5' || String(tarifObj.nome || '').toUpperCase().includes('LENCOIS') || String(tarifObj.nome || '').toUpperCase().includes('LENÇÓIS');
        const aF = isLencois
            ? ([...aLim].reverse().find(l => asf >= l) ?? aLim[0])
            : (aLim.find(l => asf <= l) ?? aLim[aLim.length - 1]);
        const tF = tLim.find(l => ter <= l) ?? tLim[tLim.length - 1];
        const enc = dados.find(t => parseFloat(t.asfalto) === aF && parseFloat(t.terra) === tF);
        return enc ? (parseFloat(enc.tarifa) || 0) : 0;
    };

    const isNossaGrua = (gStr) => {
        const g = String(gStr || '').trim().toUpperCase().replace(/[-\s]/g, '');
        return !!g && (gruasProprias.has(g) || g.startsWith('GSR'));
    };

    // 2. Processa Viagens respeitando o ciclo exato da filial de cada registro
    const mapaDia = {};
    let fatTransp = 0, fatCarreg = 0, volTransp = 0;
    const placasSet = new Set();

    viagens.forEach(r => {
        const dtKey = H.normDataKey((r.dtFimDescarFabrica && r.dtFimDescarFabrica !== '-') ? r.dtFimDescarFabrica : ((r.dataDaBaseExcel && r.dataDaBaseExcel !== '-') ? r.dataDaBaseExcel : r.created_at));
        if (!dtKey) return;

        const fIdReg = String(r.filial_id ?? (filialId !== 'TODAS' ? filialId : 'CENTRAL'));
        const ciclo = getCiclo(fIdReg);

        const inTransp = dtKey >= ciclo.transp.iniKey && dtKey <= ciclo.transp.fimKey;
        const inCarreg = dtKey >= ciclo.carreg.iniKey && dtKey <= ciclo.carreg.fimKey;
        if (!inTransp && !inCarreg) return;

        const tr = String(r.transportadora || '').trim().toUpperCase();
        const isSerrana = (tr.includes('SERRANA') || fIdReg === '5' || fIdReg === '6') && inTransp;
        const isGrua = isNossaGrua(r.grua) && inCarreg;
        if (!isSerrana && !isGrua) return;

        const op = r.operacao || (String(r.fornecedor || r.transportadora || '').trim().toUpperCase().endsWith('LTDA.') ? 'MG' : 'BA');
        const tarifObj = selecionarTarifador(fIdReg, r.tipo_conjunto, op, dtKey);
        const vol = H.num(r.volumeReal) > 0 ? H.num(r.volumeReal) : H.num(r.pesoLiquido);

        const recT = isSerrana
            ? (tarifObj ? calcTarifa(tarifObj, H.num(r.distanciaAsfalto), H.num(r.distanciaTerra), H.num(r.distancia_total), fIdReg) * vol : H.num(r.valor_cte))
            : 0;
        const recC = isGrua ? (vol * (parseFloat(tarifObj?.preco_carregamento) || 0)) : 0;

        if (!mapaDia[dtKey]) mapaDia[dtKey] = { fatTotal: 0, valPerdido: 0, volTransp: 0 };
        mapaDia[dtKey].fatTotal += (recT + recC);

        if (isSerrana) {
            fatTransp += recT;
            volTransp += vol;
            mapaDia[dtKey].volTransp += vol;
            const pl = String(r.placa || '').trim().toUpperCase();
            if (pl && pl !== '-') placasSet.add(pl);
        }
        if (isGrua) fatCarreg += recC;
    });

    const fatTotal = fatTransp + fatCarreg;
    const diasComProd = Math.max(1, Object.values(mapaDia).filter(d => d.volTransp > 0).length);
    const tarifaMedia = volTransp > 0 ? (fatTransp / volTransp) : 0;
    const prodHoraMedia = placasSet.size > 0 ? (volTransp / diasComProd / placasSet.size / 24) : 0;

    // 3. Processa Perdas dentro do ciclo da respectiva filial
    let valorPerdido = 0, valCli = 0, valSrl = 0;
    const porMotivo = {};
    (resPerdas.data || []).forEach(p => {
        const dtKey = H.normDataKey(p.data_inicio || p.data);
        if (!dtKey) return;
        const fIdReg = String(p.filial_id ?? (filialId !== 'TODAS' ? filialId : 'CENTRAL'));
        const ciclo = getCiclo(fIdReg);
        if (dtKey < ciclo.minKey || dtKey > ciclo.maxKey) return;

        const mins = H.minutosPerda(p);
        const val = (mins / 60) * prodHoraMedia * tarifaMedia;
        valorPerdido += val;

        const rUp = String(p.vcc_x_srl || '').toUpperCase();
        if (rUp.includes('VCC') || rUp.includes('VERACEL') || rUp.includes('SUZANO')) valCli += val;
        else if (rUp.includes('SRL') || rUp.includes('SERRANA')) valSrl += val;

        if (mapaDia[dtKey]) mapaDia[dtKey].valPerdido += val;

        const mot = String(p.tipo_perda || 'NÃO INFORMADO').trim().toUpperCase();
        if (!porMotivo[mot]) porMotivo[mot] = { motivo: mot, val: 0, mins: 0 };
        porMotivo[mot].val += val;
        porMotivo[mot].mins += mins;
    });

    // 4. Meta do Período (soma exata dos ciclos de cada filial ativa)
    let metaPeriodo = 0;
    let metaDiaTotal = 0;
    idsParaCalcular.forEach(fId => {
        const c = ciclosPorFilial[fId];
        if (!c) return;
        metaPeriodo += (c.metaDiaTransp * c.transp.dias) + (c.metaDiaCarreg * c.carreg.dias);
        metaDiaTotal += (c.metaDiaTransp + c.metaDiaCarreg);
    });

    const potencial = fatTotal + valorPerdido;
    const atingPct = metaPeriodo > 0 ? (fatTotal / metaPeriodo) * 100 : 0;
    const money = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

    const labelCiclo = filialId !== 'TODAS'
        ? `Ciclo ${FH.fmtBR(ciclosPorFilial[String(filialId)].transp.iniKey)} a ${FH.fmtBR(ciclosPorFilial[String(filialId)].transp.fimKey)}`
        : 'Ciclo individual por filial';

    window.rrSetText('rrFinFatTotal', money(fatTotal));
    window.rrSetText('rrFinFatSub', `Transp: ${money(fatTransp)} • Carreg: ${money(fatCarreg)}`);
    window.rrSetText('rrFinMeta', money(metaPeriodo));
    window.rrSetText('rrFinMetaPct', `${atingPct.toFixed(1)}% • ${labelCiclo}`);
    window.rrSetText('rrFinPerdido', money(valorPerdido));
    window.rrSetText('rrFinPerdidoSub', `Cliente: ${money(valCli)} • Serrana: ${money(valSrl)}`);
    window.rrSetText('rrFinPotencial', money(potencial));
    window.rrSetText('rrFinPotencialSub', `Captura: ${potencial > 0 ? ((fatTotal / potencial) * 100).toFixed(1) : 100}% do potencial`);

    // 5. Gráfico Evolução Diária (do menor ao maior dia do ciclo)
    const labelsDias = [], sFat = [], sPerd = [], sMeta = [];
    const dtCur = new Date(minKeyGlobal + 'T00:00:00');
    const dtLim = new Date(maxKeyGlobal + 'T00:00:00');
    while (dtCur <= dtLim) {
        const k = FH.fmtKey(dtCur);
        labelsDias.push(`${k.slice(8, 10)}/${k.slice(5, 7)}`);
        sFat.push(Number((mapaDia[k]?.fatTotal || 0).toFixed(2)));
        sPerd.push(Number((mapaDia[k]?.valPerdido || 0).toFixed(2)));
        sMeta.push(Number(metaDiaTotal.toFixed(2)));
        dtCur.setDate(dtCur.getDate() + 1);
    }

    window.rrInitChart('finEvo', 'rrChartFinEvolucao', {
        tooltip: { trigger: 'axis', backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#f8fafc' }, valueFormatter: v => money(v) },
        legend: { bottom: 0, textStyle: { color: '#94a3b8', fontSize: 11 } },
        grid: { left: '3%', right: '3%', top: '10%', bottom: '16%', containLabel: true },
        xAxis: { type: 'category', data: labelsDias, axisLabel: { color: '#94a3b8', fontSize: 10 }, axisLine: { lineStyle: { color: '#334155' } } },
        yAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 10, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
        series: [
            { name: 'Faturamento (R$)', type: 'bar', stack: 'f', data: sFat, itemStyle: { color: '#10b981' } },
            { name: 'Deixou de Ganhar (R$)', type: 'bar', stack: 'f', data: sPerd, itemStyle: { color: '#ef4444', borderRadius: [4, 4, 0, 0] } },
            { name: 'Meta Diária', type: 'line', data: sMeta, symbol: 'none', lineStyle: { color: '#fbbf24', width: 2.5, type: 'dashed' } }
        ]
    });

    // 6. Pareto Financeiro de Perdas
    const topMot = Object.values(porMotivo).sort((a, b) => b.val - a.val).slice(0, 6).reverse();
    window.rrInitChart('finPareto', 'rrChartFinPareto', {
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#f8fafc' }, valueFormatter: v => money(v) },
        grid: { left: '3%', right: '18%', top: '8%', bottom: '6%', containLabel: true },
        xAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 10, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
        yAxis: { type: 'category', data: topMot.map(m => m.motivo), axisLabel: { color: '#e2e8f0', fontSize: 10 }, axisLine: { lineStyle: { color: '#334155' } } },
        series: [{
            type: 'bar',
            barMaxWidth: 22,
            data: topMot.map(m => Number(m.val.toFixed(2))),
            itemStyle: { color: '#f43f5e', borderRadius: [0, 5, 5, 0] },
            label: { show: true, position: 'right', color: '#f8fafc', fontSize: 10, formatter: p => money(p.value) }
        }]
    });
};