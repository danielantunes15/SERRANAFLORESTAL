// ==================== modules/executivo/reuniao_resultados/rr_financeiro.js ====================
// Pilar 4: Faturamento, Metas Financeiras e Onde Deixamos de Ganhar (R$)
// Otimizado com cache em memória (tarifadores/metas/gruas) + pré-indexação O(1) de tarifas
// Integrado às novas colunas de Perdas: status (EM_ABERTO), evento_id e causa_raiz

window.rrFinCache = {
    carregado: false,
    metasPorFilial: {},
    tarifadores: [],
    gruasProprias: new Set(),
    tarifaLookup: new Map()
};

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
        const [, m, d] = key.split('-');
        return `${d}/${m}`;
    },
    preIndexarTarifador(t) {
        const dados = Array.isArray(t.dados) ? t.dados : [];
        if (dados.length === 0) return { ...t, _vazio: true };

        const isRaio = Boolean(dados[0].is_raio || dados[0].raio_inicial !== undefined);
        const iniVig = t.data_inicio ? String(t.data_inicio).slice(0, 10) : (t.data_importacao ? String(t.data_importacao).slice(0, 10) : '1900-01-01');
        const fimVig = t.data_fim ? String(t.data_fim).slice(0, 10) : '9999-12-31';

        if (isRaio) {
            const faixas = dados
                .map(r => ({ ini: parseFloat(r.raio_inicial) || 0, fim: parseFloat(r.raio_final) || 0, tar: parseFloat(r.tarifa) || 0 }))
                .sort((a, b) => a.fim - b.fim);
            return { ...t, _isRaio: true, _faixas: faixas, _iniVig: iniVig, _fimVig: fimVig };
        }

        const aSet = new Set();
        const tSet = new Set();
        const mapa = new Map();
        for (let i = 0; i < dados.length; i++) {
            const a = parseFloat(dados[i].asfalto);
            const te = parseFloat(dados[i].terra);
            aSet.add(a);
            tSet.add(te);
            mapa.set(`${a}|${te}`, parseFloat(dados[i].tarifa) || 0);
        }
        const aLim = Array.from(aSet).sort((a, b) => a - b);
        const tLim = Array.from(tSet).sort((a, b) => a - b);
        const nomeUp = String(t.nome || '').toUpperCase();

        return {
            ...t,
            _isRaio: false,
            _aLim: aLim,
            _aLimRev: [...aLim].reverse(),
            _tLim: tLim,
            _mapa: mapa,
            _isLencois: String(t.filial_id) === '5' || nomeUp.includes('LENCOIS') || nomeUp.includes('LENÇÓIS'),
            _iniVig: iniVig,
            _fimVig: fimVig
        };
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

window.rrFinGarantirConfig = async function() {
    if (window.rrFinCache.carregado) return;
    const FH = window.rrFinHelpers;

    // 1. Busca metadados leves em paralelo
    const [resMetas, resTarifMeta, resGruas] = await Promise.all([
        window.supabaseClient.from('metas_gerenciais').select('*'),
        window.supabaseClient
            .from('tarifadores')
            .select('id, nome, preco_carregamento, data_inicio, data_fim, data_importacao, ativo, filial_id, operacao')
            .order('ativo', { ascending: false })
            .order('data_inicio', { ascending: false }),
        window.supabaseClient.from('config_gruas').select('codigos, tipo_frente')
    ]);

    const metasPorFilial = {};
    (resMetas.data || []).forEach(m => { metasPorFilial[String(m.filial_id)] = m; });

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

    // 2. Carrega 'dados' dos tarifadores em paralelo
    const metasTarif = resTarifMeta.data || [];
    const dets = await Promise.all(
        metasTarif.map(t => window.supabaseClient.from('tarifadores').select('dados').eq('id', t.id).single())
    );
    const tarifadoresIndexados = metasTarif.map((t, idx) =>
        FH.preIndexarTarifador({ ...t, dados: dets[idx]?.data?.dados || [] })
    );

    window.rrFinCache.metasPorFilial = metasPorFilial;
    window.rrFinCache.gruasProprias = gruasProprias;
    window.rrFinCache.tarifadores = tarifadoresIndexados;
    window.rrFinCache.tarifaLookup.clear();
    window.rrFinCache.carregado = true;
};

window.carregarPilarFinanceiro = async function(filtros) {
    const { filialId, modoPeriodo, ano, mes, dataInicio, dataFim } = filtros || window.rrObterFiltros();
    const f = (q) => window.rrAplicarFiltroFilial(q, filialId);
    const H = window.rrOpHelpers;
    const FH = window.rrFinHelpers;

    await window.rrFinGarantirConfig();

    const { metasPorFilial, tarifadores, gruasProprias, tarifaLookup } = window.rrFinCache;
    const usarIntervaloFixo = modoPeriodo !== 'MES';

    // Define ciclos por filial (ou intervalo fixo quando D-1 / D-7 / CUSTOM)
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
    const diasFixos = Math.max(1, Math.round((new Date(dataFim + 'T00:00:00') - new Date(dataInicio + 'T00:00:00')) / 86400000) + 1);

    idsParaCalcular.forEach(fId => {
        const metaCfg = metasPorFilial[fId] || null;
        const ciclo = usarIntervaloFixo
            ? {
                transp: { iniKey: dataInicio, fimKey: dataFim, dias: diasFixos },
                carreg: { iniKey: dataInicio, fimKey: dataFim, dias: diasFixos },
                minKey: dataInicio,
                maxKey: dataFim,
                metaDiaTransp: parseFloat(metaCfg?.meta_diaria_transporte) || 0,
                metaDiaCarreg: parseFloat(metaCfg?.meta_diaria_carregamento) || 0
            }
            : FH.calcularCicloFilial(metaCfg, fId, ano, mes);

        ciclosPorFilial[fId] = ciclo;
        if (ciclo.minKey < minKeyGlobal) minKeyGlobal = ciclo.minKey;
        if (ciclo.maxKey > maxKeyGlobal) maxKeyGlobal = ciclo.maxKey;
    });

    const getCiclo = (fId) => {
        const key = String(fId ?? (filialId !== 'TODAS' ? filialId : 'CENTRAL'));
        if (!ciclosPorFilial[key]) {
            const metaCfg = metasPorFilial[key] || null;
            ciclosPorFilial[key] = usarIntervaloFixo
                ? {
                    transp: { iniKey: dataInicio, fimKey: dataFim, dias: diasFixos },
                    carreg: { iniKey: dataInicio, fimKey: dataFim, dias: diasFixos },
                    minKey: dataInicio,
                    maxKey: dataFim,
                    metaDiaTransp: parseFloat(metaCfg?.meta_diaria_transporte) || 0,
                    metaDiaCarreg: parseFloat(metaCfg?.meta_diaria_carregamento) || 0
                }
                : FH.calcularCicloFilial(metaCfg, key, ano, mes);
        }
        return ciclosPorFilial[key];
    };

    // Margem reduzida (mais rápido no Supabase)
    const dtMinBusca = new Date(minKeyGlobal + 'T00:00:00');
    dtMinBusca.setDate(dtMinBusca.getDate() - 5);
    const dtMaxBusca = new Date(maxKeyGlobal + 'T23:59:59');
    dtMaxBusca.setDate(dtMaxBusca.getDate() + 4);
    const minISO = `${FH.fmtKey(dtMinBusca)}T00:00:00`;
    const maxISO = `${FH.fmtKey(dtMaxBusca)}T23:59:59`;

    const [resPerdas, resCount] = await Promise.all([
        f(window.supabaseClient
            .from('logistica_controle_perdas')
            .select('id, filial_id, evento_id, status, data, data_inicio, data_fim, hora_inicio, hora_fim, tempo_minutos, tipo_perda, causa_raiz, vcc_x_srl')
            .gte('data', minKeyGlobal)
            .lte('data', maxKeyGlobal)
            .limit(4000)),
        f(window.supabaseClient
            .from('historico_viagens')
            .select('*', { count: 'exact', head: true })
            .gte('created_at', minISO)
            .lte('created_at', maxISO))
    ]);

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

    const selTarifCache = new Map();
    const selecionarTarifador = (fId, tipoConj, operacao, dataKey) => {
        const kSel = `${fId}|${tipoConj}|${operacao}|${dataKey}`;
        if (selTarifCache.has(kSel)) return selTarifCache.get(kSel);
        if (!tarifadores.length) return null;

        const daFilial = tarifadores.filter(t => String(t.filial_id) === String(fId));
        const pool = daFilial.length ? daFilial : tarifadores;
        const vigentes = dataKey ? pool.filter(t => dataKey >= t._iniVig && dataKey <= t._fimVig) : [];
        const base = vigentes.length ? vigentes : (pool.filter(t => t.ativo).length ? pool.filter(t => t.ativo) : pool);

        const tipoUp = String(tipoConj || '').toUpperCase();
        const isBi = tipoUp.includes('BI') || tipoUp.includes('BTSD');
        const opUp = String(operacao || '').toUpperCase();

        let escolhido = base[0];
        if (String(fId) === '6') {
            const opAlvo = opUp === 'MG' ? 'MG' : 'BA';
            const matchOp = (t) => String(t.operacao || '').toUpperCase() === opAlvo || String(t.nome || '').toUpperCase().includes(opAlvo);
            const matchVeic = (t) => isBi ? String(t.nome || '').toUpperCase().includes('BI') : String(t.nome || '').toUpperCase().includes('TRI');
            escolhido = base.find(t => matchOp(t) && matchVeic(t)) || base.find(matchOp) || base[0];
        } else if (isBi) {
            escolhido = base.find(t => String(t.nome || '').toUpperCase().includes('BI')) || base[0];
        }

        selTarifCache.set(kSel, escolhido);
        return escolhido;
    };

    const calcTarifaFast = (tarifObj, asf, ter, distDb) => {
        if (!tarifObj || tarifObj._vazio) return 0;
        const k = `${tarifObj.id}|${asf}|${ter}|${distDb}`;
        if (tarifaLookup.has(k)) return tarifaLookup.get(k);

        let res = 0;
        if (tarifObj._isRaio) {
            const dist = (asf + ter) > 0 ? (asf + ter) : distDb;
            const faixas = tarifObj._faixas;
            const enc = faixas.find(x => dist >= x.ini && dist <= x.fim) || faixas[faixas.length - 1];
            res = enc ? enc.tar : 0;
        } else {
            const aF = tarifObj._isLencois
                ? (tarifObj._aLimRev.find(l => asf >= l) ?? tarifObj._aLim[0])
                : (tarifObj._aLim.find(l => asf <= l) ?? tarifObj._aLim[tarifObj._aLim.length - 1]);
            const tF = tarifObj._tLim.find(l => ter <= l) ?? tarifObj._tLim[tarifObj._tLim.length - 1];
            res = tarifObj._mapa.get(`${aF}|${tF}`) || 0;
        }

        tarifaLookup.set(k, res);
        return res;
    };

    const isNossaGrua = (gStr) => {
        const g = String(gStr || '').trim().toUpperCase().replace(/[-\s]/g, '');
        return !!g && (gruasProprias.has(g) || g.startsWith('GSR'));
    };

    const mapaDia = {};
    let fatTransp = 0, fatCarreg = 0, volTransp = 0;
    const placasSet = new Set();

    for (let i = 0; i < viagens.length; i++) {
        const r = viagens[i];
        const dtKey = H.normDataKey((r.dtFimDescarFabrica && r.dtFimDescarFabrica !== '-') ? r.dtFimDescarFabrica : ((r.dataDaBaseExcel && r.dataDaBaseExcel !== '-') ? r.dataDaBaseExcel : r.created_at));
        if (!dtKey) continue;

        const fIdReg = String(r.filial_id ?? (filialId !== 'TODAS' ? filialId : 'CENTRAL'));
        const ciclo = getCiclo(fIdReg);

        const inTransp = dtKey >= ciclo.transp.iniKey && dtKey <= ciclo.transp.fimKey;
        const inCarreg = dtKey >= ciclo.carreg.iniKey && dtKey <= ciclo.carreg.fimKey;
        if (!inTransp && !inCarreg) continue;

        const tr = String(r.transportadora || '').trim().toUpperCase();
        const isSerrana = (tr.includes('SERRANA') || fIdReg === '5' || fIdReg === '6') && inTransp;
        const isGrua = isNossaGrua(r.grua) && inCarreg;
        if (!isSerrana && !isGrua) continue;

        const op = r.operacao || (String(r.fornecedor || r.transportadora || '').trim().toUpperCase().endsWith('LTDA.') ? 'MG' : 'BA');
        const tarifObj = selecionarTarifador(fIdReg, r.tipo_conjunto, op, dtKey);
        const vol = H.num(r.volumeReal) > 0 ? H.num(r.volumeReal) : H.num(r.pesoLiquido);

        const recT = isSerrana
            ? (tarifObj ? calcTarifaFast(tarifObj, H.num(r.distanciaAsfalto), H.num(r.distanciaTerra), H.num(r.distancia_total)) * vol : H.num(r.valor_cte))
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
    }

    const fatTotal = fatTransp + fatCarreg;
    const diasComProd = Math.max(1, Object.values(mapaDia).filter(d => d.volTransp > 0).length);
    const tarifaMedia = volTransp > 0 ? (fatTransp / volTransp) : 0;
    const prodHoraMedia = placasSet.size > 0 ? (volTransp / diasComProd / placasSet.size / 24) : 0;

    let valorPerdido = 0, valCli = 0, valSrl = 0;
    let qtdAbertasFin = 0;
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

        if (H.isPerdaAberta(p)) qtdAbertasFin++;

        const rUp = String(p.vcc_x_srl || '').toUpperCase();
        if (rUp.includes('VCC') || rUp.includes('VERACEL') || rUp.includes('SUZANO')) valCli += val;
        else if (rUp.includes('SRL') || rUp.includes('SERRANA')) valSrl += val;

        // Garante que dias sem viagem (ex: parada total) também exibam a perda no gráfico diário
        if (!mapaDia[dtKey]) mapaDia[dtKey] = { fatTotal: 0, valPerdido: 0, volTransp: 0 };
        mapaDia[dtKey].valPerdido += val;

        const mot = String(p.tipo_perda || 'NÃO INFORMADO').trim().toUpperCase();
        if (!porMotivo[mot]) porMotivo[mot] = { motivo: mot, val: 0, mins: 0, eventos: new Set(), causas: {} };
        porMotivo[mot].val += val;
        porMotivo[mot].mins += mins;
        porMotivo[mot].eventos.add(p.evento_id || p.id);

        const causa = String(p.causa_raiz || '').trim().toUpperCase();
        if (causa) {
            porMotivo[mot].causas[causa] = (porMotivo[mot].causas[causa] || 0) + val;
        }
    });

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

    const labelCiclo = usarIntervaloFixo
        ? `${FH.fmtBR(dataInicio)} a ${FH.fmtBR(dataFim)}`
        : (filialId !== 'TODAS'
            ? `Ciclo ${FH.fmtBR(ciclosPorFilial[String(filialId)].transp.iniKey)} a ${FH.fmtBR(ciclosPorFilial[String(filialId)].transp.fimKey)}`
            : 'Ciclo individual por filial');

    window.rrSetText('rrFinFatTotal', money(fatTotal));
    window.rrSetText('rrFinFatSub', `Transp: ${money(fatTransp)} • Carreg: ${money(fatCarreg)}`);
    window.rrSetText('rrFinMeta', money(metaPeriodo));
    window.rrSetText('rrFinMetaPct', `${atingPct.toFixed(1)}% • ${labelCiclo}`);
    window.rrSetText('rrFinPerdido', money(valorPerdido));
    window.rrSetText(
        'rrFinPerdidoSub',
        `Cliente: ${money(valCli)} • Serrana: ${money(valSrl)}${qtdAbertasFin > 0 ? ` • ${qtdAbertasFin} aberta(s)` : ''}`
    );
    window.rrSetText('rrFinPotencial', money(potencial));
    window.rrSetText('rrFinPotencialSub', `Captura: ${potencial > 0 ? ((fatTotal / potencial) * 100).toFixed(1) : 100}% do potencial`);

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

    const topMot = Object.values(porMotivo)
        .sort((a, b) => b.val - a.val)
        .slice(0, 6)
        .reverse()
        .map(m => {
            const topCausa = Object.entries(m.causas).sort((a, b) => b[1] - a[1])[0];
            return {
                motivo: m.motivo,
                val: Number(m.val.toFixed(2)),
                mins: m.mins,
                qtdEventos: m.eventos.size,
                principalCausa: topCausa ? topCausa[0] : ''
            };
        });

    window.rrInitChart('finPareto', 'rrChartFinPareto', {
        tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'shadow' },
            backgroundColor: '#0f172a',
            borderColor: '#334155',
            textStyle: { color: '#f8fafc' },
            formatter: (params) => {
                const p = Array.isArray(params) ? params[0] : params;
                const item = topMot[p.dataIndex];
                if (!item) return `${p.name}: ${money(p.value)}`;
                let html = `<strong>${H.esc(item.motivo)}</strong><br/>`;
                html += `Impacto: <strong>${money(item.val)}</strong><br/>`;
                html += `Tempo: ${H.fmtMinHHMM(item.mins)} (${item.qtdEventos} evento(s))`;
                if (item.principalCausa) {
                    html += `<br/>Causa principal: <span style="color:#fbbf24;">${H.esc(item.principalCausa)}</span>`;
                }
                return html;
            }
        },
        grid: { left: '3%', right: '18%', top: '8%', bottom: '6%', containLabel: true },
        xAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 10, formatter: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
        yAxis: { type: 'category', data: topMot.map(m => m.motivo), axisLabel: { color: '#e2e8f0', fontSize: 10 }, axisLine: { lineStyle: { color: '#334155' } } },
        series: [{
            type: 'bar',
            barMaxWidth: 22,
            data: topMot.map(m => m.val),
            itemStyle: { color: '#f43f5e', borderRadius: [0, 5, 5, 0] },
            label: { show: true, position: 'right', color: '#f8fafc', fontSize: 10, formatter: p => money(p.value) }
        }]
    });
};