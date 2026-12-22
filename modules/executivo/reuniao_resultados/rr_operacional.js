// ==================== modules/executivo/reuniao_resultados/rr_operacional.js ====================
// Pilar 2: Indicadores Executivos Operacionais (SEM VALORES FINANCEIROS / R$)
// Inclui Volume Transportado + Volume Carregado + Produtividade + Comparativo Mês Atual vs Anterior
// Integrado às novas colunas de Perdas: status (EM_ABERTO), evento_id, causa_raiz e status_plano_acao

window.rrOpHelpers = {
    num(val) {
        if (val === null || val === undefined || val === '') return 0;
        if (typeof val === 'number') return isNaN(val) ? 0 : val;
        const n = parseFloat(String(val).replace('R$', '').trim().replace(',', '.'));
        return isNaN(n) ? 0 : n;
    },
    esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },
    normDataKey(dataStr) {
        if (!dataStr || dataStr === '-' || dataStr === 'Desconhecida') return '';
        const str = String(dataStr).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
        if (str.includes('/')) {
            const p = str.split(' ')[0].split('/');
            if (p.length === 3) {
                let y = parseInt(p[2], 10);
                if (y < 100) y += 2000;
                return `${y}-${String(parseInt(p[1], 10)).padStart(2, '0')}-${String(parseInt(p[0], 10)).padStart(2, '0')}`;
            }
        }
        const dt = new Date(str);
        if (isNaN(dt.getTime())) return '';
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    },
    fmtHoras(hDec) {
        if (!hDec || isNaN(hDec) || hDec <= 0) return '--:--';
        const h = Math.floor(hDec);
        const m = Math.round((hDec - h) * 60);
        return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
    },
    fmtMinHHMM(mins) {
        const total = Math.max(0, Math.round(Number(mins) || 0));
        const h = Math.floor(total / 60);
        const m = total % 60;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    },
    isPerdaAberta(item) {
        if (!item) return false;
        const st = String(item.status || '').toUpperCase().trim();
        if (st === 'EM_ABERTO') return true;
        if (st === 'ENCERRADO') return false;
        return !item.hora_fim && (item.tempo_minutos === null || item.tempo_minutos === undefined);
    },
    minutosPerda(item) {
        if (!item) return 0;
        const dIni = item.data_inicio || item.data || '';
        const hIni = item.hora_inicio || '';

        // Se a perda estiver EM_ABERTO, calcula o tempo decorrido até o momento atual
        if (this.isPerdaAberta(item)) {
            if (!dIni || !hIni) return 0;
            const [y1, m1, day1] = dIni.slice(0, 10).split('-').map(Number);
            const [hr1, min1] = hIni.slice(0, 5).split(':').map(Number);
            const dtIni = new Date(y1, m1 - 1, day1, hr1, min1, 0, 0);
            return Math.max(0, Math.round((Date.now() - dtIni.getTime()) / 60000));
        }

        if (item.tempo_minutos !== null && item.tempo_minutos !== undefined && !isNaN(Number(item.tempo_minutos))) {
            return Math.max(0, Number(item.tempo_minutos));
        }

        const dFim = item.data_fim || dIni;
        const hFim = item.hora_fim || '';
        if (!dIni || !hIni || !dFim || !hFim) return 0;
        const [y1, m1, day1] = dIni.slice(0, 10).split('-').map(Number);
        const [hr1, min1] = hIni.slice(0, 5).split(':').map(Number);
        const [y2, m2, day2] = dFim.slice(0, 10).split('-').map(Number);
        const [hr2, min2] = hFim.slice(0, 5).split(':').map(Number);
        return Math.max(0, Math.round((new Date(y2, m2 - 1, day2, hr2, min2) - new Date(y1, m1 - 1, day1, hr1, min1)) / 60000));
    },
    fmtDataISO(dt) {
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }
};

window.carregarPilarOperacional = async function(filtros) {
    const { filialId, ano, mes, dataInicio, dataFim } = filtros || window.rrObterFiltros();
    const f = (q) => window.rrAplicarFiltroFilial(q, filialId);
    const H = window.rrOpHelpers;

    // Calcula janela do mês anterior para comparativo
    const dtAntIni = new Date(ano, mes - 2, 1);
    const dtAntFim = new Date(ano, mes - 1, 0);
    const dataInicioAnt = H.fmtDataISO(dtAntIni);
    const dataFimAnt = H.fmtDataISO(dtAntFim);

    // Busca única cobrindo mês anterior + mês atual com margem de segurança
    const dtIniMargem = new Date(dtAntIni);
    dtIniMargem.setDate(dtIniMargem.getDate() - 10);
    const dtFimMargem = new Date(dataFim + 'T23:59:59');
    dtFimMargem.setDate(dtFimMargem.getDate() + 8);
    const minISO = `${H.fmtDataISO(dtIniMargem)}T00:00:00`;
    const maxISO = `${H.fmtDataISO(dtFimMargem)}T23:59:59`;

    const [resCount, resPerdas, resGruas, resMetasGlob] = await Promise.all([
        f(window.supabaseClient.from('historico_viagens').select('*', { count: 'exact', head: true }).gte('created_at', minISO).lte('created_at', maxISO)),
        f(window.supabaseClient
            .from('logistica_controle_perdas')
            .select('id, evento_id, status, data, data_inicio, data_fim, hora_inicio, hora_fim, tempo_minutos, tipo_perda, causa_raiz, vcc_x_srl, status_plano_acao')
            .gte('data', dataInicioAnt)
            .lte('data', dataFim)
            .limit(6000)),
        window.supabaseClient.from('config_gruas').select('codigos, tipo_frente'),
        filialId !== 'TODAS'
            ? window.supabaseClient.from('metas_globais').select('*').eq('id', parseInt(filialId, 10)).maybeSingle()
            : Promise.resolve({ data: null })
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
                    .select('transportadora, placa, grua, pesoLiquido, volumeReal, peso_na_entrada, distanciaAsfalto, distanciaTerra, distancia_total, cicloHoras, filaCampoHoras, tempoCarregamentoHoras, filaFabricaHoras, rpv, dtFimDescarFabrica, dataDaBaseExcel, created_at')
                    .gte('created_at', minISO)
                    .lte('created_at', maxISO)
                    .range(from, from + step - 1))
            );
        }
        const resAll = await Promise.all(promises);
        resAll.forEach(r => { if (r.data) viagens = viagens.concat(r.data); });
    }

    const perdasAll = resPerdas.data || [];
    const atual = window.processarMetricasOperacionaisRR(viagens, perdasAll, dataInicio, dataFim, gruasProprias, filialId);
    const anterior = window.processarMetricasOperacionaisRR(viagens, perdasAll, dataInicioAnt, dataFimAnt, gruasProprias, filialId);

    const nomesMes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const labelAtual = `${nomesMes[mes - 1]}/${String(ano).slice(2)}`;
    const labelAnterior = `${nomesMes[dtAntIni.getMonth()]}/${String(dtAntIni.getFullYear()).slice(2)}`;

    window.renderizarPilarOperacional(atual, anterior, resMetasGlob?.data || null, filtros, labelAtual, labelAnterior);
};

window.processarMetricasOperacionaisRR = function(viagensBrutas, perdasBrutas, dIni, dFim, gruasProprias, filialId) {
    const H = window.rrOpHelpers;
    const isNossaGrua = (gStr) => {
        const g = String(gStr || '').trim().toUpperCase().replace(/[-\s]/g, '');
        if (!g || g === '-' || g === 'NULL') return false;
        return gruasProprias.has(g) || g.startsWith('GSR');
    };

    const mapaDia = {};
    let viagTransp = 0, viagCarreg = 0, volTransp = 0, volCarreg = 0;
    let somaDmt = 0, somaAsf = 0, somaTer = 0, somaPbtcTon = 0, qtdPbtc = 0;
    let somaRpv = 0, qtdRpv = 0;
    let somaCiclo = 0, qtdCiclo = 0, somaCampo = 0, qtdCampo = 0, somaCarga = 0, qtdCarga = 0, somaFab = 0, qtdFab = 0;
    const placasAtivas = new Set();

    viagensBrutas.forEach(r => {
        const dtKey = H.normDataKey((r.dtFimDescarFabrica && r.dtFimDescarFabrica !== '-') ? r.dtFimDescarFabrica : ((r.dataDaBaseExcel && r.dataDaBaseExcel !== '-') ? r.dataDaBaseExcel : r.created_at));
        if (!dtKey || dtKey < dIni || dtKey > dFim) return;

        const tr = String(r.transportadora || '').trim().toUpperCase();
        const isSerrana = tr.includes('SERRANA') || filialId === '5' || filialId === '6';
        const isGrua = isNossaGrua(r.grua);
        if (!isSerrana && !isGrua) return;

        const vol = H.num(r.volumeReal) > 0 ? H.num(r.volumeReal) : H.num(r.pesoLiquido);
        const asf = H.num(r.distanciaAsfalto);
        const ter = H.num(r.distanciaTerra);
        const dmt = (asf + ter) > 0 ? (asf + ter) : H.num(r.distancia_total);

        if (!mapaDia[dtKey]) mapaDia[dtKey] = { volTransp: 0, volCarreg: 0, viagTransp: 0, minParados: 0 };

        if (isSerrana) {
            viagTransp++;
            volTransp += vol;
            somaAsf += asf;
            somaTer += ter;
            somaDmt += dmt;
            mapaDia[dtKey].volTransp += vol;
            mapaDia[dtKey].viagTransp++;

            const pl = String(r.placa || '').trim().toUpperCase();
            if (pl && pl !== '-' && pl !== 'N/A') placasAtivas.add(pl);

            let pBruto = H.num(r.peso_na_entrada);
            if (pBruto > 0) {
                if (pBruto > 150) pBruto = pBruto / 1000;
                somaPbtcTon += pBruto;
                qtdPbtc++;
            }

            let rpv = H.num(r.rpv);
            if (rpv <= 0 && vol > 0 && H.num(r.pesoLiquido) > 0) {
                let pLiq = H.num(r.pesoLiquido);
                if (pLiq <= 100) pLiq *= 1000;
                rpv = pLiq / vol;
            }
            if (rpv > 0) { somaRpv += rpv; qtdRpv++; }

            const ciclo = H.num(r.cicloHoras);
            if (ciclo > 0 && ciclo <= 12) { somaCiclo += ciclo; qtdCiclo++; }
            const fCpo = H.num(r.filaCampoHoras);
            if (fCpo > 0) { somaCampo += fCpo; qtdCampo++; }
            const tCar = H.num(r.tempoCarregamentoHoras);
            if (tCar > 0) { somaCarga += tCar; qtdCarga++; }
            const fFab = H.num(r.filaFabricaHoras);
            if (fFab > 0) { somaFab += fFab; qtdFab++; }
        }

        if (isGrua) {
            viagCarreg++;
            volCarreg += vol;
            mapaDia[dtKey].volCarreg += vol;
        }
    });

    const diasComProd = Math.max(1, Object.values(mapaDia).filter(d => d.volTransp > 0).length);
    const prodHoraMedia = placasAtivas.size > 0 ? (volTransp / diasComProd / placasAtivas.size / 24) : 0;

    let totalMinParados = 0;
    let minCliente = 0;
    let minSrl = 0;
    let volPerdidoTotal = 0;
    let qtdPerdas = 0;
    let qtdAbertas = 0;
    let planosPendentes = 0;
    const eventosUnicos = new Set();
    const porMotivo = {};

    perdasBrutas.forEach(p => {
        const dtKey = H.normDataKey(p.data_inicio || p.data);
        if (!dtKey || dtKey < dIni || dtKey > dFim) return;

        const mins = H.minutosPerda(p);
        const volPerd = (mins / 60) * prodHoraMedia;
        totalMinParados += mins;
        volPerdidoTotal += volPerd;
        qtdPerdas++;
        eventosUnicos.add(p.evento_id || p.id);

        if (H.isPerdaAberta(p)) qtdAbertas++;

        const stPlano = String(p.status_plano_acao || '').toUpperCase().trim();
        if (stPlano === 'PENDENTE' || stPlano === 'EM_ANDAMENTO') planosPendentes++;

        const rUp = String(p.vcc_x_srl || '').toUpperCase();
        if (rUp.includes('VCC') || rUp.includes('VERACEL') || rUp.includes('SUZANO')) minCliente += mins;
        else if (rUp.includes('SRL') || rUp.includes('SERRANA')) minSrl += mins;

        if (!mapaDia[dtKey]) mapaDia[dtKey] = { volTransp: 0, volCarreg: 0, viagTransp: 0, minParados: 0 };
        mapaDia[dtKey].minParados += mins;

        const mot = String(p.tipo_perda || 'NÃO INFORMADO').trim().toUpperCase();
        if (!porMotivo[mot]) {
            porMotivo[mot] = { motivo: mot, qtd: 0, eventos: new Set(), mins: 0, vol: 0, causas: {} };
        }
        porMotivo[mot].qtd++;
        porMotivo[mot].eventos.add(p.evento_id || p.id);
        porMotivo[mot].mins += mins;
        porMotivo[mot].vol += volPerd;

        const causa = String(p.causa_raiz || '').trim().toUpperCase();
        if (causa) {
            porMotivo[mot].causas[causa] = (porMotivo[mot].causas[causa] || 0) + mins;
        }
    });

    const topMotivos = Object.values(porMotivo)
        .sort((a, b) => b.mins - a.mins)
        .slice(0, 6)
        .map(m => {
            const topCausa = Object.entries(m.causas).sort((a, b) => b[1] - a[1])[0];
            return {
                motivo: m.motivo,
                qtd: m.qtd,
                qtdEventos: m.eventos.size,
                mins: m.mins,
                vol: m.vol,
                principalCausa: topCausa ? topCausa[0] : ''
            };
        });

    return {
        mapaDia,
        viagTransp,
        viagCarreg,
        volTransp,
        volCarreg,
        volDiaMedio: volTransp / diasComProd,
        caixaMedia: viagTransp > 0 ? volTransp / viagTransp : 0,
        dmtMedia: viagTransp > 0 ? somaDmt / viagTransp : 0,
        asfMedia: viagTransp > 0 ? somaAsf / viagTransp : 0,
        terMedia: viagTransp > 0 ? somaTer / viagTransp : 0,
        pbtcMedio: qtdPbtc > 0 ? somaPbtcTon / qtdPbtc : 0,
        rpvMedio: qtdRpv > 0 ? somaRpv / qtdRpv : 0,
        cicloMedio: qtdCiclo > 0 ? somaCiclo / qtdCiclo : 0,
        campoMedio: qtdCampo > 0 ? somaCampo / qtdCampo : 0,
        cargaMedia: qtdCarga > 0 ? somaCarga / qtdCarga : 0,
        fabMedia: qtdFab > 0 ? somaFab / qtdFab : 0,
        placasAtivasCount: placasAtivas.size,
        viagPorPlaca: placasAtivas.size > 0 ? viagTransp / placasAtivas.size : 0,
        totalMinParados,
        minCliente,
        minSrl,
        volPerdidoTotal,
        qtdPerdas,
        qtdEventosPerda: eventosUnicos.size,
        qtdAbertas,
        planosPendentes,
        topMotivos
    };
};

window.rrCalcBadgeVariacao = function(atual, anterior, menorMelhor = false) {
    if (!anterior || anterior === 0) {
        return { texto: '—', cls: 'info' };
    }
    const pct = ((atual - anterior) / anterior) * 100;
    const seta = pct > 0 ? '▲' : (pct < 0 ? '▼' : '•');
    const positivo = menorMelhor ? pct <= 0 : pct >= 0;
    const cls = Math.abs(pct) < 0.1 ? 'info' : (positivo ? 'ok' : 'danger');
    return { texto: `${seta} ${Math.abs(pct).toFixed(1)}%`, cls };
};

window.renderizarPilarOperacional = function(at, ant, metasGlobais, filtros, labelAtual, labelAnterior) {
    const H = window.rrOpHelpers;
    const { dataInicio, dataFim } = filtros;
    const fmt = (v, d = 1) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

    const setBadge = (id, vAt, vAnt, menorMelhor = false) => {
        const el = document.getElementById(id);
        if (!el) return;
        const b = window.rrCalcBadgeVariacao(vAt, vAnt, menorMelhor);
        el.className = `rr-pill ${b.cls}`;
        el.textContent = b.texto;
        el.title = `Comparado a ${labelAnterior}`;
    };

    // 1. Atualiza os 8 KPIs Operacionais
    window.rrSetText('rrOpViagens', at.viagTransp.toLocaleString('pt-BR'));
    window.rrSetText('rrOpViagensSub', `Carreg: ${at.viagCarreg.toLocaleString('pt-BR')} • ${at.placasAtivasCount} placas`);
    setBadge('rrOpViagensVar', at.viagTransp, ant.viagTransp, false);

    window.rrSetText('rrOpVolTransp', `${fmt(at.volTransp, 1)} m³`);
    window.rrSetText('rrOpVolTranspSub', `Média: ${fmt(at.volDiaMedio, 0)} m³/dia`);
    setBadge('rrOpVolTranspVar', at.volTransp, ant.volTransp, false);

    window.rrSetText('rrOpVolCarreg', `${fmt(at.volCarreg, 1)} m³`);
    window.rrSetText('rrOpVolCarregSub', `${at.viagCarreg.toLocaleString('pt-BR')} cargas (gruas)`);
    setBadge('rrOpVolCarregVar', at.volCarreg, ant.volCarreg, false);

    window.rrSetText('rrOpCaixa', `${fmt(at.caixaMedia, 2)} m³`);
    window.rrSetText('rrOpCaixaSub', `PBTC: ${fmt(at.pbtcMedio, 1)} t • RPV: ${fmt(at.rpvMedio, 0)}`);
    setBadge('rrOpCaixaVar', at.caixaMedia, ant.caixaMedia, false);

    window.rrSetText('rrOpDmt', `${fmt(at.dmtMedia, 1)} km`);
    window.rrSetText('rrOpDmtSub', `Asf: ${fmt(at.asfMedia, 1)} km • Ter: ${fmt(at.terMedia, 1)} km`);
    setBadge('rrOpDmtVar', at.dmtMedia, ant.dmtMedia, true);

    window.rrSetText('rrOpCiclo', H.fmtHoras(at.cicloMedio));
    window.rrSetText('rrOpCicloSub', `Cpo: ${H.fmtHoras(at.campoMedio)} • Fab: ${H.fmtHoras(at.fabMedia)}`);
    setBadge('rrOpCicloVar', at.cicloMedio, ant.cicloMedio, true);

    window.rrSetText('rrOpProdutividade', `${fmt(at.viagPorPlaca, 1)} vg/pl`);
    window.rrSetText('rrOpProdutividadeSub', `${at.placasAtivasCount} placas rodando`);
    setBadge('rrOpProdutividadeVar', at.viagPorPlaca, ant.viagPorPlaca, false);

    window.rrSetText('rrOpPerdasTempo', H.fmtMinHHMM(at.totalMinParados));
    const subPerdas = `${at.qtdEventosPerda} ev. (${at.qtdPerdas} fr.) • Cli ${H.fmtMinHHMM(at.minCliente)} | SRL ${H.fmtMinHHMM(at.minSrl)}`;
    const elPerdasSub = document.getElementById('rrOpPerdasSub');
    if (elPerdasSub) {
        elPerdasSub.textContent = subPerdas;
        elPerdasSub.title = `${subPerdas} • Volume est.: ${fmt(at.volPerdidoTotal, 1)} m³`;
    }
    setBadge('rrOpPerdasVar', at.totalMinParados, ant.totalMinParados, true);

    // 2. Gráfico Volume Diário (Transporte × Carregamento)
    const labelsDias = [];
    const serieVolT = [];
    const serieVolC = [];
    const dtCur = new Date(dataInicio + 'T00:00:00');
    const dtLim = new Date(dataFim + 'T00:00:00');
    while (dtCur <= dtLim) {
        const k = H.fmtDataISO(dtCur);
        labelsDias.push(`${k.slice(8, 10)}/${k.slice(5, 7)}`);
        serieVolT.push(Number((at.mapaDia[k]?.volTransp || 0).toFixed(1)));
        serieVolC.push(Number((at.mapaDia[k]?.volCarreg || 0).toFixed(1)));
        dtCur.setDate(dtCur.getDate() + 1);
    }

    window.rrInitChart('opVolDiario', 'rrChartOpVolDiario', {
        tooltip: { trigger: 'axis', backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#f8fafc' }, valueFormatter: v => `${fmt(v, 1)} m³` },
        legend: { bottom: 0, textStyle: { color: '#94a3b8', fontSize: 11 } },
        grid: { left: '3%', right: '3%', top: '10%', bottom: '16%', containLabel: true },
        xAxis: { type: 'category', data: labelsDias, axisLabel: { color: '#94a3b8', fontSize: 10 }, axisLine: { lineStyle: { color: '#334155' } } },
        yAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 10 }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
        series: [
            { name: 'Vol. Transportado (m³)', type: 'bar', data: serieVolT, itemStyle: { color: '#38bdf8', borderRadius: [4, 4, 0, 0] } },
            { name: 'Vol. Carregado (m³)', type: 'bar', data: serieVolC, itemStyle: { color: '#10b981', borderRadius: [4, 4, 0, 0] } }
        ]
    });

    // 3. Gráfico Tempos Operacionais vs Meta
    const mCiclo = metasGlobais ? H.num(metasGlobais.meta_ciclo) : 0;
    const mCpo = metasGlobais ? H.num(metasGlobais.meta_fila_campo) : 0;
    const mCar = metasGlobais ? H.num(metasGlobais.meta_carga) : 0;
    const mFab = metasGlobais ? H.num(metasGlobais.meta_fila_fabrica) : 0;

    window.rrInitChart('opTempos', 'rrChartOpTempos', {
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#f8fafc' }, valueFormatter: v => H.fmtHoras(v) },
        legend: { bottom: 0, textStyle: { color: '#94a3b8', fontSize: 11 } },
        grid: { left: '3%', right: '4%', top: '12%', bottom: '16%', containLabel: true },
        xAxis: { type: 'category', data: ['Ciclo Total', 'Espera Campo', 'Carga', 'Espera Fábrica'], axisLabel: { color: '#cbd5e1', fontSize: 11 }, axisLine: { lineStyle: { color: '#334155' } } },
        yAxis: { type: 'value', axisLabel: { color: '#94a3b8', formatter: v => `${v}h` }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
        series: [
            { name: `Atual (${labelAtual})`, type: 'bar', barMaxWidth: 28, data: [at.cicloMedio, at.campoMedio, at.cargaMedia, at.fabMedia].map(v => Number(v.toFixed(2))), itemStyle: { color: '#38bdf8', borderRadius: [5, 5, 0, 0] } },
            { name: `Anterior (${labelAnterior})`, type: 'bar', barMaxWidth: 28, data: [ant.cicloMedio, ant.campoMedio, ant.cargaMedia, ant.fabMedia].map(v => Number(v.toFixed(2))), itemStyle: { color: '#64748b', borderRadius: [5, 5, 0, 0] } },
            { name: 'Meta (h)', type: 'line', data: [mCiclo, mCpo, mCar, mFab].map(v => Number(v.toFixed(2))), symbolSize: 7, itemStyle: { color: '#f59e0b' }, lineStyle: { width: 2.5, type: 'dashed', color: '#f59e0b' } }
        ]
    });

    // 4. Tabela Comparativa Mês Atual × Mês Anterior
    window.rrSetText('rrOpCompPeriodoBadge', `${labelAnterior} → ${labelAtual}`);
    const tbodyComp = document.getElementById('rrOpCompTbody');
    if (tbodyComp) {
        const linhas = [
            { nome: 'Viagens Transporte', antStr: ant.viagTransp.toLocaleString('pt-BR'), atStr: at.viagTransp.toLocaleString('pt-BR'), vAt: at.viagTransp, vAnt: ant.viagTransp, menorMelhor: false },
            { nome: 'Volume Transportado', antStr: `${fmt(ant.volTransp, 1)} m³`, atStr: `${fmt(at.volTransp, 1)} m³`, vAt: at.volTransp, vAnt: ant.volTransp, menorMelhor: false },
            { nome: 'Volume Carregado', antStr: `${fmt(ant.volCarreg, 1)} m³`, atStr: `${fmt(at.volCarreg, 1)} m³`, vAt: at.volCarreg, vAnt: ant.volCarreg, menorMelhor: false },
            { nome: 'Caixa Média', antStr: `${fmt(ant.caixaMedia, 2)} m³`, atStr: `${fmt(at.caixaMedia, 2)} m³`, vAt: at.caixaMedia, vAnt: ant.caixaMedia, menorMelhor: false },
            { nome: 'DMT Média', antStr: `${fmt(ant.dmtMedia, 1)} km`, atStr: `${fmt(at.dmtMedia, 1)} km`, vAt: at.dmtMedia, vAnt: ant.dmtMedia, menorMelhor: true },
            { nome: 'Ciclo Médio Total', antStr: H.fmtHoras(ant.cicloMedio), atStr: H.fmtHoras(at.cicloMedio), vAt: at.cicloMedio, vAnt: ant.cicloMedio, menorMelhor: true },
            { nome: 'Produtividade (Vg/Placa)', antStr: `${fmt(ant.viagPorPlaca, 1)}`, atStr: `${fmt(at.viagPorPlaca, 1)}`, vAt: at.viagPorPlaca, vAnt: ant.viagPorPlaca, menorMelhor: false },
            { nome: 'Tempo Parado (Perdas)', antStr: H.fmtMinHHMM(ant.totalMinParados), atStr: H.fmtMinHHMM(at.totalMinParados), vAt: at.totalMinParados, vAnt: ant.totalMinParados, menorMelhor: true }
        ];

        tbodyComp.innerHTML = linhas.map(l => {
            const b = window.rrCalcBadgeVariacao(l.vAt, l.vAnt, l.menorMelhor);
            return `
                <tr>
                    <td style="font-weight: 600; color: #f8fafc;">${l.nome}</td>
                    <td style="text-align: right; color: #94a3b8; font-family: monospace;">${l.antStr}</td>
                    <td style="text-align: right; color: #fff; font-weight: 700; font-family: monospace;">${l.atStr}</td>
                    <td style="text-align: right;"><span class="rr-pill ${b.cls}">${b.texto}</span></td>
                </tr>
            `;
        }).join('');
    }

    // 5. Principais Ofensores Operacionais (com Causa Raiz, Eventos x Frotas e Alertas de Pendências)
    const elPerdasOp = document.getElementById('rrOpListaPerdas');
    if (elPerdasOp) {
        if (at.topMotivos.length === 0) {
            elPerdasOp.innerHTML = `<div class="rr-insight-item"><div><strong>Operação Fluida</strong><span>Nenhuma perda operacional registrada no período.</span></div><span class="rr-pill ok">00:00</span></div>`;
        } else {
            let bannerAlertas = '';
            if (at.qtdAbertas > 0 || at.planosPendentes > 0) {
                const partes = [];
                if (at.qtdAbertas > 0) partes.push(`${at.qtdAbertas} perda(s) em andamento agora`);
                if (at.planosPendentes > 0) partes.push(`${at.planosPendentes} plano(s) de ação pendente(s)`);
                bannerAlertas = `
                    <div class="rr-insight-item" style="border-left: 3px solid #f59e0b; background: rgba(245, 158, 11, 0.08);">
                        <div>
                            <strong style="color: #fbbf24;">Acompanhamento Logística</strong>
                            <span>${partes.join(' • ')}</span>
                        </div>
                        <span class="rr-pill warn">Atenção</span>
                    </div>
                `;
            }

            elPerdasOp.innerHTML = bannerAlertas + at.topMotivos.map(m => {
                const causaTxt = m.principalCausa ? ` • Causa principal: <strong>${H.esc(m.principalCausa)}</strong>` : '';
                return `
                    <div class="rr-insight-item">
                        <div>
                            <strong>${H.esc(m.motivo)}</strong>
                            <span>${m.qtdEventos} evento(s) (${m.qtd} frota(s)) • Est.: ${fmt(m.vol, 1)} m³${causaTxt}</span>
                        </div>
                        <span class="rr-pill danger">${H.fmtMinHHMM(m.mins)}</span>
                    </div>
                `;
            }).join('');
        }
    }
};