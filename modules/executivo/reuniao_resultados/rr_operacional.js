// ==================== modules/executivo/reuniao_resultados/rr_operacional.js ====================
// Pilar 2: Indicadores Executivos Operacionais (SEM VALORES FINANCEIROS / R$)

window.rrOpHelpers = {
    num(val) {
        if (val === null || val === undefined || val === '') return 0;
        if (typeof val === 'number') return isNaN(val) ? 0 : val;
        const n = parseFloat(String(val).replace('R$', '').trim().replace(',', '.'));
        return isNaN(n) ? 0 : n;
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
    minutosPerda(item) {
        if (item.tempo_minutos !== null && item.tempo_minutos !== undefined && !isNaN(Number(item.tempo_minutos))) {
            return Math.max(0, Number(item.tempo_minutos));
        }
        const dIni = item.data_inicio || item.data || '';
        const dFim = item.data_fim || dIni;
        const hIni = item.hora_inicio || '';
        const hFim = item.hora_fim || '';
        if (!dIni || !hIni || !dFim || !hFim) return 0;
        const [y1, m1, day1] = dIni.slice(0, 10).split('-').map(Number);
        const [hr1, min1] = hIni.slice(0, 5).split(':').map(Number);
        const [y2, m2, day2] = dFim.slice(0, 10).split('-').map(Number);
        const [hr2, min2] = hFim.slice(0, 5).split(':').map(Number);
        return Math.max(0, Math.round((new Date(y2, m2 - 1, day2, hr2, min2) - new Date(y1, m1 - 1, day1, hr1, min1)) / 60000));
    }
};

window.carregarPilarOperacional = async function(filtros) {
    const { filialId, dataInicio, dataFim } = filtros || window.rrObterFiltros();
    const f = (q) => window.rrAplicarFiltroFilial(q, filialId);

    const dtIniMargem = new Date(dataInicio + 'T00:00:00');
    dtIniMargem.setDate(dtIniMargem.getDate() - 12);
    const dtFimMargem = new Date(dataFim + 'T23:59:59');
    dtFimMargem.setDate(dtFimMargem.getDate() + 8);
    const minISO = `${dtIniMargem.toISOString().slice(0, 10)}T00:00:00`;
    const maxISO = `${dtFimMargem.toISOString().slice(0, 10)}T23:59:59`;

    const [resCount, resPerdas, resGruas, resMetasGlob] = await Promise.all([
        f(window.supabaseClient.from('historico_viagens').select('*', { count: 'exact', head: true }).gte('created_at', minISO).lte('created_at', maxISO)),
        f(window.supabaseClient.from('logistica_controle_perdas').select('data, data_inicio, data_fim, hora_inicio, hora_fim, tempo_minutos, tipo_perda, vcc_x_srl').gte('data', dataInicio).lte('data', dataFim).limit(4000)),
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

    window.renderizarPilarOperacional(viagens, resPerdas.data || [], gruasProprias, resMetasGlob?.data || null, filtros);
};

window.renderizarPilarOperacional = function(viagensBrutas, perdasBrutas, gruasProprias, metasGlobais, filtros) {
    const H = window.rrOpHelpers;
    const { dataInicio, dataFim, filialId } = filtros;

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
        if (!dtKey || dtKey < dataInicio || dtKey > dataFim) return;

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

    const caixaMedia = viagTransp > 0 ? volTransp / viagTransp : 0;
    const dmtMedia = viagTransp > 0 ? somaDmt / viagTransp : 0;
    const asfMedia = viagTransp > 0 ? somaAsf / viagTransp : 0;
    const terMedia = viagTransp > 0 ? somaTer / viagTransp : 0;
    const pbtcMedio = qtdPbtc > 0 ? somaPbtcTon / qtdPbtc : 0;
    const rpvMedio = qtdRpv > 0 ? somaRpv / qtdRpv : 0;
    const cicloMedio = qtdCiclo > 0 ? somaCiclo / qtdCiclo : 0;
    const campoMedio = qtdCampo > 0 ? somaCampo / qtdCampo : 0;
    const cargaMedia = qtdCarga > 0 ? somaCarga / qtdCarga : 0;
    const fabMedia = qtdFab > 0 ? somaFab / qtdFab : 0;

    // Perdas Operacionais (apenas horas e volume m³, SEM R$)
    const diasComProd = Math.max(1, Object.values(mapaDia).filter(d => d.volTransp > 0).length);
    const prodHoraMedia = placasAtivas.size > 0 ? (volTransp / diasComProd / placasAtivas.size / 24) : 0;
    let totalMinParados = 0;
    let volPerdidoTotal = 0;
    const porMotivo = {};

    perdasBrutas.forEach(p => {
        const mins = H.minutosPerda(p);
        const volPerd = (mins / 60) * prodHoraMedia;
        totalMinParados += mins;
        volPerdidoTotal += volPerd;

        const dtKey = H.normDataKey(p.data_inicio || p.data);
        if (mapaDia[dtKey]) mapaDia[dtKey].minParados += mins;

        const mot = String(p.tipo_perda || 'NÃO INFORMADO').trim().toUpperCase();
        if (!porMotivo[mot]) porMotivo[mot] = { motivo: mot, qtd: 0, mins: 0, vol: 0 };
        porMotivo[mot].qtd++;
        porMotivo[mot].mins += mins;
        porMotivo[mot].vol += volPerd;
    });

    const topMotivos = Object.values(porMotivos = porMotivo).sort((a, b) => b.mins - a.mins).slice(0, 6);

    // Atualiza KPIs (ZERO R$)
    const fmt = (v, d = 1) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
    window.rrSetText('rrOpViagens', viagTransp.toLocaleString('pt-BR'));
    window.rrSetText('rrOpViagensSub', `Carregamento: ${viagCarreg.toLocaleString('pt-BR')} • ${placasAtivas.size} placas`);
    window.rrSetText('rrOpVolume', `${fmt(volTransp, 1)} m³`);
    window.rrSetText('rrOpVolumeSub', `Carregado: ${fmt(volCarreg, 1)} m³`);
    window.rrSetText('rrOpCaixa', `${fmt(caixaMedia, 2)} m³`);
    window.rrSetText('rrOpCaixaSub', `PBTC: ${fmt(pbtcMedio, 1)} t • RPV: ${fmt(rpvMedio, 0)}`);
    window.rrSetText('rrOpDmt', `${fmt(dmtMedia, 1)} km`);
    window.rrSetText('rrOpDmtSub', `Asf: ${fmt(asfMedia, 1)} km • Ter: ${fmt(terMedia, 1)} km`);
    window.rrSetText('rrOpCiclo', H.fmtHoras(cicloMedio));
    window.rrSetText('rrOpCicloSub', `Cpo: ${H.fmtHoras(campoMedio)} • Fab: ${H.fmtHoras(fabMedia)}`);
    window.rrSetText('rrOpPerdasTempo', H.fmtMinHHMM(totalMinParados));
    window.rrSetText('rrOpPerdasSub', `${perdasBrutas.length} ocorr. • ≈ ${fmt(volPerdidoTotal, 1)} m³`);

    // Gráficos Operacionais
    const labelsDias = [];
    const serieVolT = [];
    const serieVolC = [];
    const dtCur = new Date(dataInicio + 'T00:00:00');
    const dtLim = new Date(dataFim + 'T00:00:00');
    while (dtCur <= dtLim) {
        const k = `${dtCur.getFullYear()}-${String(dtCur.getMonth() + 1).padStart(2, '0')}-${String(dtCur.getDate()).padStart(2, '0')}`;
        labelsDias.push(`${k.slice(8, 10)}/${k.slice(5, 7)}`);
        serieVolT.push(Number((mapaDia[k]?.volTransp || 0).toFixed(1)));
        serieVolC.push(Number((mapaDia[k]?.volCarreg || 0).toFixed(1)));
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
            { name: 'Realizado (h)', type: 'bar', barMaxWidth: 32, data: [cicloMedio, campoMedio, cargaMedia, fabMedia].map(v => Number(v.toFixed(2))), itemStyle: { color: '#38bdf8', borderRadius: [5, 5, 0, 0] } },
            { name: 'Meta (h)', type: 'bar', barMaxWidth: 32, data: [mCiclo, mCpo, mCar, mFab].map(v => Number(v.toFixed(2))), itemStyle: { color: '#f59e0b', borderRadius: [5, 5, 0, 0] } }
        ]
    });

    const elPerdasOp = document.getElementById('rrOpListaPerdas');
    if (elPerdasOp) {
        if (topMotivos.length === 0) {
            elPerdasOp.innerHTML = `<div class="rr-insight-item"><div><strong>Operação Fluida</strong><span>Nenhuma perda operacional registrada no período.</span></div><span class="rr-pill ok">00:00</span></div>`;
        } else {
            elPerdasOp.innerHTML = topMotivos.map(m => `
                <div class="rr-insight-item">
                    <div>
                        <strong>${m.motivo}</strong>
                        <span>${m.qtd} ocorrência(s) • Volume comprometido estimado: ${fmt(m.vol, 1)} m³</span>
                    </div>
                    <span class="rr-pill danger">${H.fmtMinHHMM(m.mins)}</span>
                </div>
            `).join('');
        }
    }
};