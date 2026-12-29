// ==================== modules/executivo/reuniao_resultados/rr_operacional.js ====================
// Pilar 2: Indicadores Executivos Operacionais
// Inclui: Evolução Semanal x Mensal (com Tarifa Média), Projeção de Fechamento, Desempenho por Grua,
// Responsabilidade das Perdas (Cliente x Serrana), Detalhamento de Ofensores Consolidados (Local/Descrição/Data/m³),
// Cálculo diferenciado de volume perdido para Gruas (62 m³ a cada 25 min) e Extremos de Produtividade (Top 5 x Bottom 5 Placas)

window.rrOpOfensoresCache = {};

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
    normTextoChave(str) {
        return String(str || '').trim().toUpperCase().replace(/\s+/g, ' ');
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
    fmtDataBR(dataStr) {
        const k = this.normDataKey(dataStr);
        if (!k) return '-';
        const [a, m, d] = k.split('-');
        return `${d}/${m}/${a}`;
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
    ehPerdaGrua(p, gruasProprias) {
        if (!p) return false;
        const camposTipo = [p.tipo_equipamento, p.tipo_frota, p.categoria, p.tipo_veiculo, p.segmento];
        if (camposTipo.some(v => String(v || '').toUpperCase().includes('GRUA'))) return true;

        const gruaCampo = String(p.grua || '').trim().toUpperCase();
        if (gruaCampo && gruaCampo !== '-' && gruaCampo !== 'NULL' && gruaCampo !== 'N/A') return true;

        const candidatos = [p.equipamento, p.placa, p.frota, p.veiculo, p.codigo_equipamento];
        for (let i = 0; i < candidatos.length; i++) {
            const raw = String(candidatos[i] || '').trim().toUpperCase();
            if (!raw || raw === '-' || raw === 'NULL' || raw === 'N/A') continue;
            const norm = raw.replace(/[-\s]/g, '');
            if (raw.includes('GRUA') || norm.startsWith('GSR') || (gruasProprias && gruasProprias.has(norm))) {
                return true;
            }
        }
        return false;
    },
    extrairDetalhePerda(p, mins, volPerd, ehGrua = false) {
        const local = String(
            p.local || p.local_ocorrencia || p.local_frente || p.fazenda || p.frente || p.localidade || p.projeto || p.up || ''
        ).trim();
        const descricao = String(
            p.descricao || p.observacao || p.observacoes || p.detalhes || p.relato || p.justificativa || p.motivo_detalhado || ''
        ).trim();
        const causa = String(p.causa_raiz || '').trim();
        const placa = String(p.placa || p.frota || p.veiculo || p.equipamento || p.grua || '').trim().toUpperCase();
        const dataIso = this.normDataKey(p.data_inicio || p.data);
        const horaIni = p.hora_inicio ? String(p.hora_inicio).slice(0, 5) : '';
        const horaFim = p.hora_fim ? String(p.hora_fim).slice(0, 5) : '';
        const resp = String(p.vcc_x_srl || '').trim().toUpperCase();
        const aberta = this.isPerdaAberta(p);

        return {
            id: p.id,
            eventoId: p.evento_id || p.id,
            dataIso,
            dataBR: this.fmtDataBR(dataIso),
            horaIni,
            horaFim,
            local,
            descricao,
            causa,
            placa,
            resp,
            aberta,
            ehGrua,
            mins,
            volPerd
        };
    },
    consolidarRegistrosPerda(registros) {
        const grupos = new Map();

        (registros || []).forEach(reg => {
            const locKey = this.normTextoChave(reg.local);
            const descKey = this.normTextoChave(reg.descricao || reg.causa);
            const chave = (locKey || descKey) ? `${locKey}|${descKey}` : `ID_${reg.id}`;

            if (!grupos.has(chave)) {
                const placasSet = new Set();
                if (reg.placa) placasSet.add(reg.placa);
                grupos.set(chave, {
                    ...reg,
                    qtdAgrupada: 1,
                    placasSet
                });
            } else {
                const g = grupos.get(chave);
                g.mins += reg.mins;
                g.volPerd += reg.volPerd;
                g.qtdAgrupada += 1;
                if (reg.aberta) g.aberta = true;
                if (reg.ehGrua) g.ehGrua = true;
                if (reg.placa) g.placasSet.add(reg.placa);
                if (!g.causa && reg.causa) g.causa = reg.causa;
                if (!g.resp && reg.resp) g.resp = reg.resp;
                // Mantém uma única data (a mais recente do grupo)
                if (reg.dataIso && (!g.dataIso || reg.dataIso > g.dataIso)) {
                    g.dataIso = reg.dataIso;
                    g.dataBR = reg.dataBR;
                }
                // Quando há múltiplos registros agrupados, não exibe horário unitário isolado
                g.horaIni = '';
                g.horaFim = '';
            }
        });

        return Array.from(grupos.values())
            .map(g => ({
                ...g,
                placas: Array.from(g.placasSet)
            }))
            .sort((a, b) => (b.mins - a.mins) || String(b.dataIso).localeCompare(String(a.dataIso)));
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

    // Calcula janela do mês atual cheio (para Evolução Mensal e Projeção não distorcerem no D-7 / D-1)
    const dtMesAtIni = new Date(ano, mes - 1, 1);
    const dtMesAtFim = new Date(ano, mes, 0);
    const dataMesAtIni = H.fmtDataISO(dtMesAtIni);
    const dataMesAtFim = H.fmtDataISO(dtMesAtFim);

    // Calcula janela semanal: Últimos 7 dias fechados (até D-1 se mês vigente) × 7 dias anteriores
    const hojeZero = new Date();
    hojeZero.setHours(0, 0, 0, 0);
    const ontemZero = new Date(hojeZero);
    ontemZero.setDate(ontemZero.getDate() - 1);

    const dtFimFiltro = new Date(dataFim + 'T00:00:00');
    const dtSemAtFim = dtFimFiltro >= hojeZero ? ontemZero : dtFimFiltro;
    const dtSemAtIni = new Date(dtSemAtFim);
    dtSemAtIni.setDate(dtSemAtIni.getDate() - 6);

    const dtSemAntFim = new Date(dtSemAtIni);
    dtSemAntFim.setDate(dtSemAntFim.getDate() - 1);
    const dtSemAntIni = new Date(dtSemAntFim);
    dtSemAntIni.setDate(dtSemAntIni.getDate() - 6);

    const dataSemAtIni = H.fmtDataISO(dtSemAtIni);
    const dataSemAtFim = H.fmtDataISO(dtSemAtFim);
    const dataSemAntIni = H.fmtDataISO(dtSemAntIni);
    const dataSemAntFim = H.fmtDataISO(dtSemAntFim);

    // Garante que a busca no banco cubra tanto o filtro atual quanto o mês cheio
    const dataFimBusca = dataFim > dataMesAtFim ? dataFim : dataMesAtFim;

    // Busca única cobrindo mês anterior + mês atual com margem de segurança enxuta
    const dtIniMargem = new Date(dtAntIni);
    dtIniMargem.setDate(dtIniMargem.getDate() - 5);
    const dtFimMargem = new Date(dataFimBusca + 'T23:59:59');
    dtFimMargem.setDate(dtFimMargem.getDate() + 3);
    const minISO = `${H.fmtDataISO(dtIniMargem)}T00:00:00`;
    const maxISO = `${H.fmtDataISO(dtFimMargem)}T23:59:59`;

    // Carrega tarifadores em paralelo para cálculo da Tarifa Média (R$/m³)
    const promTarifadores = (async () => {
        try {
            if (typeof window.rrFinGarantirMetadados === 'function' && typeof window.rrFinCarregarTarifadoresNecessarios === 'function') {
                await window.rrFinGarantirMetadados();
                return await window.rrFinCarregarTarifadoresNecessarios(filialId, dataInicioAnt, dataFimBusca);
            }
        } catch (err) {
            console.warn('[RR Operacional] Aviso ao carregar tarifadores para tarifa média:', err);
        }
        return [];
    })();

    const [resCount, resPerdas, resGruas, resMetasGlob, tarifadores] = await Promise.all([
        f(window.supabaseClient.from('historico_viagens').select('*', { count: 'exact', head: true }).gte('created_at', minISO).lte('created_at', maxISO)),
        f(window.supabaseClient
            .from('logistica_controle_perdas')
            .select('*')
            .gte('data', dataInicioAnt)
            .lte('data', dataFimBusca)
            .limit(6000)),
        window.supabaseClient.from('config_gruas').select('codigos, tipo_frente'),
        filialId !== 'TODAS'
            ? window.supabaseClient.from('metas_globais').select('*').eq('id', parseInt(filialId, 10)).maybeSingle()
            : Promise.resolve({ data: null }),
        promTarifadores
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

    // Cache em memória para evitar refazer dezenas de requisições ao alternar filtros no mesmo mês
    const cacheKeyViagens = `${filialId}|${minISO}|${maxISO}`;
    if (!window.rrOpViagensCache) window.rrOpViagensCache = { key: '', data: [], ts: 0 };

    let viagens = [];
    const cacheValido = window.rrOpViagensCache.key === cacheKeyViagens && (Date.now() - window.rrOpViagensCache.ts) < 180000;

    if (cacheValido) {
        viagens = window.rrOpViagensCache.data;
    } else {
        const totalCount = resCount.count || 0;
        if (totalCount > 0) {
            const step = 1000;
            const selectCols = 'filial_id, transportadora, fornecedor, operacao, tipo_conjunto, placa, grua, pesoLiquido, volumeReal, peso_na_entrada, distanciaAsfalto, distanciaTerra, distancia_total, valor_cte, cicloHoras, filaCampoHoras, tempoCarregamentoHoras, filaFabricaHoras, rpv, dtFimDescarFabrica, dataDaBaseExcel, created_at';

            const buscarLoteComRetry = async (fromIdx) => {
                for (let tentativa = 1; tentativa <= 3; tentativa++) {
                    try {
                        const { data, error } = await f(
                            window.supabaseClient
                                .from('historico_viagens')
                                .select(selectCols)
                                .gte('created_at', minISO)
                                .lte('created_at', maxISO)
                                .range(fromIdx, fromIdx + step - 1)
                        );
                        if (!error && Array.isArray(data)) return data;
                        console.warn(`[RR Operacional] Tentativa ${tentativa} falhou (offset ${fromIdx}):`, error?.message || 'sem dados');
                    } catch (err) {
                        console.warn(`[RR Operacional] Erro na tentativa ${tentativa} (offset ${fromIdx}):`, err);
                    }
                    if (tentativa < 3) {
                        await new Promise(resolve => setTimeout(resolve, 600 * tentativa));
                    }
                }
                return [];
            };

            // Controle de concorrência: máximo 3 requisições simultâneas (evita erro 500 / statement timeout no Supabase)
            const offsets = [];
            for (let from = 0; from < totalCount; from += step) {
                offsets.push(from);
            }

            const CONCORRENCIA_MAX = 3;
            for (let i = 0; i < offsets.length; i += CONCORRENCIA_MAX) {
                const bloco = offsets.slice(i, i + CONCORRENCIA_MAX);
                const resultados = await Promise.all(bloco.map(buscarLoteComRetry));
                resultados.forEach(lote => {
                    if (lote.length > 0) viagens = viagens.concat(lote);
                });
            }

            if (viagens.length > 0) {
                window.rrOpViagensCache = { key: cacheKeyViagens, data: viagens, ts: Date.now() };
            }
        }
    }

    const perdasAll = resPerdas.data || [];
    const atual = window.processarMetricasOperacionaisRR(viagens, perdasAll, dataInicio, dataFim, gruasProprias, filialId, tarifadores);
    const mesAtual = (dataInicio === dataMesAtIni && dataFim === dataMesAtFim)
        ? atual
        : window.processarMetricasOperacionaisRR(viagens, perdasAll, dataMesAtIni, dataMesAtFim, gruasProprias, filialId, tarifadores);
    const anterior = window.processarMetricasOperacionaisRR(viagens, perdasAll, dataInicioAnt, dataFimAnt, gruasProprias, filialId, tarifadores);
    const semAtual = window.processarMetricasOperacionaisRR(viagens, perdasAll, dataSemAtIni, dataSemAtFim, gruasProprias, filialId, tarifadores);
    const semAnterior = window.processarMetricasOperacionaisRR(viagens, perdasAll, dataSemAntIni, dataSemAntFim, gruasProprias, filialId, tarifadores);

    const nomesMes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const labelAtual = `${nomesMes[mes - 1]}/${String(ano).slice(2)}`;
    const labelAnterior = `${nomesMes[dtAntIni.getMonth()]}/${String(dtAntIni.getFullYear()).slice(2)}`;

    const fmtCurta = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
    const labelSemAtual = `${fmtCurta(dataSemAtIni)} a ${fmtCurta(dataSemAtFim)}`;
    const labelSemAnterior = `${fmtCurta(dataSemAntIni)} a ${fmtCurta(dataSemAntFim)}`;

    window.renderizarPilarOperacional(
        atual,
        anterior,
        resMetasGlob?.data || null,
        filtros,
        labelAtual,
        labelAnterior,
        { atual: semAtual, anterior: semAnterior, labelAtual: labelSemAtual, labelAnterior: labelSemAnterior },
        mesAtual
    );
};

window.processarMetricasOperacionaisRR = function(viagensBrutas, perdasBrutas, dIni, dFim, gruasProprias, filialId, tarifadores = []) {
    const H = window.rrOpHelpers;
    const isNossaGrua = (gStr) => {
        const g = String(gStr || '').trim().toUpperCase().replace(/[-\s]/g, '');
        if (!g || g === '-' || g === 'NULL') return false;
        return gruasProprias.has(g) || g.startsWith('GSR');
    };

    const selTarifCache = new Map();
    const tarifaLookup = (window.rrFinCache && window.rrFinCache.tarifaLookup) ? window.rrFinCache.tarifaLookup : new Map();

    const selecionarTarifador = (fId, tipoConj, operacao, dataKey) => {
        const kSel = `${fId}|${tipoConj}|${operacao}|${dataKey}`;
        if (selTarifCache.has(kSel)) return selTarifCache.get(kSel);
        if (!tarifadores || !tarifadores.length) return null;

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

    const mapaDia = {};
    const porGrua = {};
    const porPlaca = {};
    let viagTransp = 0, viagCarreg = 0, volTransp = 0, volCarreg = 0, fatTransp = 0;
    let somaDmt = 0, somaAsf = 0, somaTer = 0, somaPbtcTon = 0, qtdPbtc = 0;
    let somaRpv = 0, qtdRpv = 0;
    let somaCiclo = 0, qtdCiclo = 0, somaCampo = 0, qtdCampo = 0, somaCarga = 0, qtdCarga = 0, somaFab = 0, qtdFab = 0;
    const placasAtivas = new Set();

    viagensBrutas.forEach(r => {
        const dtKey = H.normDataKey((r.dtFimDescarFabrica && r.dtFimDescarFabrica !== '-') ? r.dtFimDescarFabrica : ((r.dataDaBaseExcel && r.dataDaBaseExcel !== '-') ? r.dataDaBaseExcel : r.created_at));
        if (!dtKey || dtKey < dIni || dtKey > dFim) return;

        const tr = String(r.transportadora || '').trim().toUpperCase();
        const fIdReg = String(r.filial_id ?? (filialId !== 'TODAS' ? filialId : 'CENTRAL'));
        const isSerrana = tr.includes('SERRANA') || fIdReg === '5' || fIdReg === '6';
        const isGrua = isNossaGrua(r.grua);
        if (!isSerrana && !isGrua) return;

        const vol = H.num(r.volumeReal) > 0 ? H.num(r.volumeReal) : H.num(r.pesoLiquido);
        const asf = H.num(r.distanciaAsfalto);
        const ter = H.num(r.distanciaTerra);
        const distDb = H.num(r.distancia_total);
        const dmt = (asf + ter) > 0 ? (asf + ter) : distDb;

        if (!mapaDia[dtKey]) mapaDia[dtKey] = { volTransp: 0, volCarreg: 0, viagTransp: 0, minParados: 0 };

        if (isSerrana) {
            viagTransp++;
            volTransp += vol;
            somaAsf += asf;
            somaTer += ter;
            somaDmt += dmt;
            mapaDia[dtKey].volTransp += vol;
            mapaDia[dtKey].viagTransp++;

            const op = r.operacao || (String(r.fornecedor || r.transportadora || '').trim().toUpperCase().endsWith('LTDA.') ? 'MG' : 'BA');
            const tarifObj = selecionarTarifador(fIdReg, r.tipo_conjunto, op, dtKey);
            const tarUnit = tarifObj && !tarifObj._vazio ? calcTarifaFast(tarifObj, asf, ter, distDb) : 0;
            const recT = tarUnit > 0 ? (tarUnit * vol) : H.num(r.valor_cte);
            fatTransp += recT;

            const pl = String(r.placa || '').trim().toUpperCase();
            if (pl && pl !== '-' && pl !== 'N/A') {
                placasAtivas.add(pl);
                if (!porPlaca[pl]) porPlaca[pl] = { placa: pl, viagens: 0, vol: 0 };
                porPlaca[pl].viagens++;
                porPlaca[pl].vol += vol;
            }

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

            const gLabel = String(r.grua || '').trim().toUpperCase();
            if (gLabel && gLabel !== '-') {
                if (!porGrua[gLabel]) porGrua[gLabel] = { nome: gLabel, cargas: 0, vol: 0 };
                porGrua[gLabel].cargas++;
                porGrua[gLabel].vol += vol;
            }
        }
    });

    const diasComProd = Math.max(1, Object.values(mapaDia).filter(d => d.volTransp > 0).length);
    const diasComCarreg = Math.max(1, Object.values(mapaDia).filter(d => d.volCarreg > 0).length);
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
        const ehGrua = H.ehPerdaGrua(p, gruasProprias);
        // Grua carrega 62 m³ a cada 25 minutos; demais frotas usam produtividade média por hora
        const volPerd = ehGrua ? ((mins / 25) * 62) : ((mins / 60) * prodHoraMedia);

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
            porMotivo[mot] = { motivo: mot, qtd: 0, eventos: new Set(), mins: 0, vol: 0, causas: {}, registros: [] };
        }
        porMotivo[mot].qtd++;
        porMotivo[mot].eventos.add(p.evento_id || p.id);
        porMotivo[mot].mins += mins;
        porMotivo[mot].vol += volPerd;
        porMotivo[mot].registros.push(H.extrairDetalhePerda(p, mins, volPerd, ehGrua));

        const causa = String(p.causa_raiz || '').trim().toUpperCase();
        if (causa) {
            porMotivo[mot].causas[causa] = (porMotivo[mot].causas[causa] || 0) + mins;
        }
    });

    const minOutros = Math.max(0, totalMinParados - minCliente - minSrl);

    const topMotivos = Object.values(porMotivo)
        .sort((a, b) => b.mins - a.mins)
        .slice(0, 6)
        .map(m => {
            const topCausa = Object.entries(m.causas).sort((a, b) => b[1] - a[1])[0];
            const registrosConsolidados = H.consolidarRegistrosPerda(m.registros);
            return {
                motivo: m.motivo,
                qtd: m.qtd,
                qtdEventos: m.eventos.size,
                mins: m.mins,
                vol: m.vol,
                principalCausa: topCausa ? topCausa[0] : '',
                registros: registrosConsolidados
            };
        });

    const gruasRanking = Object.values(porGrua).sort((a, b) => b.vol - a.vol);
    const placasRanking = Object.values(porPlaca).sort((a, b) => b.vol - a.vol);

    return {
        mapaDia,
        viagTransp,
        viagCarreg,
        volTransp,
        volCarreg,
        tarifaMedia: volTransp > 0 ? (fatTransp / volTransp) : 0,
        volDiaMedio: volTransp / diasComProd,
        volCarregDiaMedio: volCarreg / diasComCarreg,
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
        minOutros,
        volPerdidoTotal,
        qtdPerdas,
        qtdEventosPerda: eventosUnicos.size,
        qtdAbertas,
        planosPendentes,
        topMotivos,
        gruasRanking,
        placasRanking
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

// ==================== MODAL: DETALHAMENTO DOS OFENSORES OPERACIONAIS ====================
window.garantirModalOfensorOpRR = function() {
    let el = document.getElementById('modalDetalheOfensorOpRR');
    if (el) return el;

    el = document.createElement('div');
    el.id = 'modalDetalheOfensorOpRR';
    el.className = 'modal-overlay';
    el.style.cssText = 'display:none; position:fixed; inset:0; background:rgba(0,0,0,0.82); z-index:10030; align-items:center; justify-content:center; padding:16px;';
    el.onclick = (e) => {
        if (e.target === el) window.fecharModalOfensorOpRR();
    };

    el.innerHTML = `
        <div class="custom-modal" style="background:#1e293b; border:1px solid rgba(148,163,184,0.22); border-radius:14px; width:100%; max-width:920px; padding:24px; max-height:88vh; display:flex; flex-direction:column; gap:14px; box-shadow:0 25px 50px rgba(0,0,0,0.65);">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:1px solid rgba(148,163,184,0.14); padding-bottom:12px; gap:12px;">
                <div>
                    <h3 id="rrOpOfensorModalTitulo" style="margin:0; color:#f8fafc; font-size:1.15rem; font-weight:800; display:flex; align-items:center; gap:8px;">
                        <i class="fas fa-exclamation-circle" style="color:#f87171;"></i> Detalhamento do Ofensor
                    </h3>
                    <p id="rrOpOfensorModalSub" style="margin:4px 0 0 0; font-size:0.78rem; color:#94a3b8;"></p>
                </div>
                <button type="button" onclick="window.fecharModalOfensorOpRR()" style="background:none; border:none; color:#94a3b8; font-size:1.5rem; cursor:pointer;">&times;</button>
            </div>
            <div id="rrOpOfensorModalCorpo" style="overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:10px; padding-right:4px;"></div>
            <div style="display:flex; justify-content:flex-end; border-top:1px solid rgba(148,163,184,0.14); padding-top:12px;">
                <button type="button" class="rr-btn" onclick="window.fecharModalOfensorOpRR()">Fechar</button>
            </div>
        </div>
    `;

    document.body.appendChild(el);
    return el;
};

window.abrirModalOfensorOpRR = function(motivoKey) {
    const H = window.rrOpHelpers;
    const item = window.rrOpOfensoresCache?.[motivoKey];
    if (!item) return;

    const modal = window.garantirModalOfensorOpRR();
    const elTit = document.getElementById('rrOpOfensorModalTitulo');
    const elSub = document.getElementById('rrOpOfensorModalSub');
    const elCorpo = document.getElementById('rrOpOfensorModalCorpo');
    const fmt = (v, d = 1) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

    if (elTit) {
        elTit.innerHTML = `<i class="fas fa-exclamation-circle" style="color:#f87171;"></i> ${H.esc(item.motivo)}`;
    }
    if (elSub) {
        elSub.textContent = `${item.qtdEventos} evento(s) (${item.qtd} frota(s)) • Tempo total: ${H.fmtMinHHMM(item.mins)} • Produção perdida: ${fmt(item.vol, 1)} m³`;
    }

    if (elCorpo) {
        const lista = item.registros || [];
        if (lista.length === 0) {
            elCorpo.innerHTML = `<div style="text-align:center; padding:24px; color:#94a3b8; font-size:0.84rem;">Nenhum registro detalhado encontrado.</div>`;
        } else {
            elCorpo.innerHTML = lista.map(reg => {
                const horarioTxt = (reg.qtdAgrupada === 1 && reg.horaIni)
                    ? ` • ${reg.horaIni}${reg.horaFim ? ' às ' + reg.horaFim : (reg.aberta ? ' (Em aberto)' : '')}`
                    : '';
                const respCls = reg.resp.includes('SRL') || reg.resp.includes('SERRANA') ? 'danger' : (reg.resp ? 'warn' : 'info');
                const placasLista = Array.isArray(reg.placas) && reg.placas.length > 0 ? reg.placas.join(', ') : reg.placa;
                const qtdBadge = reg.qtdAgrupada > 1
                    ? `<span class="rr-pill warn">${reg.qtdAgrupada}x agrupado</span>`
                    : '';
                const gruaBadge = reg.ehGrua
                    ? `<span class="rr-pill ok" title="Cálculo Grua: 62 m³ / 25 min">Grua</span>`
                    : '';

                return `
                    <div style="background:rgba(15,23,42,0.75); border:1px solid rgba(148,163,184,0.16); border-left:4px solid ${reg.aberta ? '#f59e0b' : '#ef4444'}; border-radius:10px; padding:12px 14px; display:flex; flex-direction:column; gap:7px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                <span style="font-size:0.8rem; font-weight:700; color:#38bdf8;"><i class="fas fa-calendar-alt" style="margin-right:4px;"></i>${H.esc(reg.dataBR)}${H.esc(horarioTxt)}</span>
                                ${reg.local ? `<span class="rr-pill info"><i class="fas fa-map-marker-alt" style="margin-right:4px;"></i>${H.esc(reg.local)}</span>` : ''}
                                ${gruaBadge}
                                ${qtdBadge}
                                ${reg.resp ? `<span class="rr-pill ${respCls}">${H.esc(reg.resp)}</span>` : ''}
                            </div>
                            <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                                <span class="rr-pill warn" title="Produção perdida estimada">${fmt(reg.volPerd, 1)} m³</span>
                                <span class="rr-pill danger" title="Tempo parado">${H.fmtMinHHMM(reg.mins)}</span>
                            </div>
                        </div>
                        ${reg.descricao ? `<div style="font-size:0.82rem; color:#e2e8f0; line-height:1.45; white-space:pre-line; background:rgba(30,41,59,0.7); padding:8px 10px; border-radius:6px;">${H.esc(reg.descricao)}</div>` : ''}
                        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; font-size:0.74rem; color:#94a3b8;">
                            <span>${reg.causa ? `Causa raiz: <strong style="color:#fbbf24;">${H.esc(reg.causa)}</strong>` : 'Causa raiz não informada'}${placasLista ? ` • Equip.: <strong style="color:#cbd5e1;">${H.esc(placasLista)}</strong>` : ''}</span>
                            <span>Produção perdida: <strong style="color:#fbbf24;">${fmt(reg.volPerd, 1)} m³</strong></span>
                        </div>
                    </div>
                `;
            }).join('');
        }
    }

    modal.style.display = 'flex';
};

window.fecharModalOfensorOpRR = function() {
    const modal = document.getElementById('modalDetalheOfensorOpRR');
    if (modal) modal.style.display = 'none';
};

window.renderizarPilarOperacional = function(at, ant, metasGlobais, filtros, labelAtual, labelAnterior, semanal = null, mesAtual = null) {
    const H = window.rrOpHelpers;
    const { ano, mes, dataInicio, dataFim } = filtros;
    const mAt = mesAtual || at;
    const fmt = (v, d = 1) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
    const money = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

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
    setBadge('rrOpDmtVar', at.dmtMedia, ant.dmtMedia, false);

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

    // 2. Tabelas Comparativas (Semanal na Esquerda + Mensal na Direita) com Coluna de Meta
    const hojeRef = new Date();
    const diasNoMesRef = new Date(ano, mes, 0).getDate();
    const ehMesCorrenteRef = (ano === hojeRef.getFullYear() && mes === (hojeRef.getMonth() + 1));
    const diasDecorridosRef = ehMesCorrenteRef ? Math.max(1, Math.min(diasNoMesRef, hojeRef.getDate() > 1 ? hojeRef.getDate() - 1 : 1)) : diasNoMesRef;

    const volProgDia = metasGlobais ? H.num(metasGlobais.vol_prog) : 0;
    const cxProgMeta = metasGlobais ? H.num(metasGlobais.cx_prog) : 0;
    const cicloMeta = metasGlobais ? H.num(metasGlobais.meta_ciclo) : 0;
    const tamFrotaMeta = metasGlobais ? H.num(metasGlobais.tamanho_frota) : 0;

    const renderCelulaMeta = (valorAtual, valorMeta, metaStr, menorMelhor = false, tooltipMeta = '') => {
        if (!valorMeta || valorMeta <= 0 || !metaStr) {
            return `<td style="text-align: right; color: #64748b; font-family: monospace;">—</td>`;
        }
        const bateu = menorMelhor ? (valorAtual <= valorMeta) : (valorAtual >= valorMeta);
        const cor = bateu ? '#34d399' : '#f87171';
        const icone = bateu ? 'fa-check-circle' : 'fa-times-circle';
        const statusTxt = bateu ? 'Na Meta' : (menorMelhor ? 'Acima da Meta' : 'Abaixo da Meta');
        const titleTxt = tooltipMeta ? `${statusTxt} • ${tooltipMeta}` : statusTxt;
        return `
            <td style="text-align: right; font-family: monospace; white-space: nowrap;" title="${H.esc(titleTxt)}">
                <span style="color: #cbd5e1;">${metaStr}</span>
                <i class="fas ${icone}" style="color: ${cor}; margin-left: 5px; font-size: 0.78rem;"></i>
            </td>
        `;
    };

    const preencherTabelaComp = (tbodyId, cAt, cAnt, diasBaseMeta) => {
        const tbody = document.getElementById(tbodyId);
        if (!tbody || !cAt || !cAnt) return;

        const metaVolPeriodo = volProgDia > 0 ? (volProgDia * diasBaseMeta) : 0;
        const metaViagPeriodo = (metaVolPeriodo > 0 && cxProgMeta > 0) ? Math.round(metaVolPeriodo / cxProgMeta) : 0;
        const metaProdPeriodo = (metaViagPeriodo > 0 && tamFrotaMeta > 0) ? (metaViagPeriodo / tamFrotaMeta) : 0;

        const linhas = [
            {
                nome: 'Viagens Transporte',
                antStr: cAnt.viagTransp.toLocaleString('pt-BR'),
                atStr: cAt.viagTransp.toLocaleString('pt-BR'),
                vAt: cAt.viagTransp,
                vAnt: cAnt.viagTransp,
                metaVal: metaViagPeriodo,
                metaStr: metaViagPeriodo > 0 ? metaViagPeriodo.toLocaleString('pt-BR') : '',
                metaTip: metaViagPeriodo > 0 ? `Baseado em ${diasBaseMeta}d × ${fmt(volProgDia, 0)} m³/dia ÷ ${fmt(cxProgMeta, 1)} m³` : '',
                menorMelhor: false
            },
            {
                nome: 'Volume Transportado',
                antStr: `${fmt(cAnt.volTransp, 1)} m³`,
                atStr: `${fmt(cAt.volTransp, 1)} m³`,
                vAt: cAt.volTransp,
                vAnt: cAnt.volTransp,
                metaVal: metaVolPeriodo,
                metaStr: metaVolPeriodo > 0 ? `${fmt(metaVolPeriodo, 1)} m³` : '',
                metaTip: metaVolPeriodo > 0 ? `Meta diária: ${fmt(volProgDia, 0)} m³/dia × ${diasBaseMeta}d` : '',
                menorMelhor: false
            },
            {
                nome: 'Volume Carregado',
                antStr: `${fmt(cAnt.volCarreg, 1)} m³`,
                atStr: `${fmt(cAt.volCarreg, 1)} m³`,
                vAt: cAt.volCarreg,
                vAnt: cAnt.volCarreg,
                metaVal: 0,
                metaStr: '',
                metaTip: '',
                menorMelhor: false
            },
            {
                nome: 'Caixa Média',
                antStr: `${fmt(cAnt.caixaMedia, 2)} m³`,
                atStr: `${fmt(cAt.caixaMedia, 2)} m³`,
                vAt: cAt.caixaMedia,
                vAnt: cAnt.caixaMedia,
                metaVal: cxProgMeta,
                metaStr: cxProgMeta > 0 ? `${fmt(cxProgMeta, 2)} m³` : '',
                metaTip: 'Caixa Programada (Metas Globais)',
                menorMelhor: false
            },
            {
                nome: 'DMT Média',
                antStr: `${fmt(cAnt.dmtMedia, 1)} km`,
                atStr: `${fmt(cAt.dmtMedia, 1)} km`,
                vAt: cAt.dmtMedia,
                vAnt: cAnt.dmtMedia,
                metaVal: 0,
                metaStr: '',
                metaTip: '',
                menorMelhor: false
            },
            {
                nome: 'Tarifa Média',
                antStr: `${money(cAnt.tarifaMedia)}/m³`,
                atStr: `${money(cAt.tarifaMedia)}/m³`,
                vAt: cAt.tarifaMedia,
                vAnt: cAnt.tarifaMedia,
                metaVal: 0,
                metaStr: '',
                metaTip: '',
                menorMelhor: false
            },
            {
                nome: 'Ciclo Médio Total',
                antStr: H.fmtHoras(cAnt.cicloMedio),
                atStr: H.fmtHoras(cAt.cicloMedio),
                vAt: cAt.cicloMedio,
                vAnt: cAnt.cicloMedio,
                metaVal: cicloMeta,
                metaStr: cicloMeta > 0 ? H.fmtHoras(cicloMeta) : '',
                metaTip: 'Meta de Ciclo Total (Metas Globais)',
                menorMelhor: true
            },
            {
                nome: 'Produtividade (Vg/Placa)',
                antStr: `${fmt(cAnt.viagPorPlaca, 1)}`,
                atStr: `${fmt(cAt.viagPorPlaca, 1)}`,
                vAt: cAt.viagPorPlaca,
                vAnt: cAnt.viagPorPlaca,
                metaVal: metaProdPeriodo,
                metaStr: metaProdPeriodo > 0 ? `${fmt(metaProdPeriodo, 1)}` : '',
                metaTip: metaProdPeriodo > 0 ? `Meta de viagens ÷ ${tamFrotaMeta} placas` : '',
                menorMelhor: false
            },
            {
                nome: 'Tempo Parado (Perdas)',
                antStr: H.fmtMinHHMM(cAnt.totalMinParados),
                atStr: H.fmtMinHHMM(cAt.totalMinParados),
                vAt: cAt.totalMinParados,
                vAnt: cAnt.totalMinParados,
                metaVal: 0,
                metaStr: '',
                metaTip: '',
                menorMelhor: true
            }
        ];

        tbody.innerHTML = linhas.map(l => {
            const b = window.rrCalcBadgeVariacao(l.vAt, l.vAnt, l.menorMelhor);
            return `
                <tr>
                    <td style="font-weight: 600; color: #f8fafc;">${l.nome}</td>
                    <td style="text-align: right; color: #94a3b8; font-family: monospace;">${l.antStr}</td>
                    <td style="text-align: right; color: #fff; font-weight: 700; font-family: monospace;">${l.atStr}</td>
                    ${renderCelulaMeta(l.vAt, l.metaVal, l.metaStr, l.menorMelhor, l.metaTip)}
                    <td style="text-align: right;"><span class="rr-pill ${b.cls}">${b.texto}</span></td>
                </tr>
            `;
        }).join('');
    };

    if (semanal) {
        window.rrSetText('rrOpCompSemPeriodoBadge', `${semanal.labelAnterior} → ${semanal.labelAtual}`);
        preencherTabelaComp('rrOpCompSemTbody', semanal.atual, semanal.anterior, 7);
    }

    window.rrSetText('rrOpCompPeriodoBadge', `${labelAnterior} → ${labelAtual}`);
    preencherTabelaComp('rrOpCompTbody', mAt, ant, diasDecorridosRef);

    // 3. Projeção de Fechamento de Volume (Transporte x Carregamento)
    const hoje = new Date();
    const diasNoMes = new Date(ano, mes, 0).getDate();
    const ehMesCorrente = (ano === hoje.getFullYear() && mes === (hoje.getMonth() + 1));
    const diasDecorridos = ehMesCorrente ? Math.max(1, Math.min(diasNoMes, hoje.getDate() > 1 ? hoje.getDate() - 1 : 1)) : diasNoMes;

    const renderProjecao = (prefixo, realizado, realizadoAnt) => {
        const mediaDia = diasDecorridos > 0 ? (realizado / diasDecorridos) : 0;
        const projecao = ehMesCorrente ? (mediaDia * diasNoMes) : realizado;
        const pctVsAnt = realizadoAnt > 0 ? (projecao / realizadoAnt) * 100 : 100;
        const badge = window.rrCalcBadgeVariacao(projecao, realizadoAnt, false);

        window.rrSetText(`${prefixo}Sub`, ehMesCorrente
            ? `Baseado em ${diasDecorridos}/${diasNoMes} dias fechados de ${labelAtual}`
            : `Período fechado (${labelAtual}) comparado a ${labelAnterior}`);
        window.rrSetText(`${prefixo}Real`, `${fmt(realizado, 0)} m³`);
        window.rrSetText(`${prefixo}Est`, `${fmt(projecao, 0)} m³`);
        window.rrSetText(`${prefixo}Ant`, `${fmt(realizadoAnt, 0)} m³`);
        window.rrSetText(`${prefixo}Ritmo`, `Ritmo: ${fmt(mediaDia, 0)} m³/dia`);
        window.rrSetText(`${prefixo}Pct`, `${pctVsAnt.toFixed(1)}% vs ${labelAnterior}`);

        const elBadge = document.getElementById(`${prefixo}Badge`);
        if (elBadge) {
            elBadge.className = `rr-pill ${badge.cls}`;
            elBadge.textContent = badge.texto;
        }
        const elBar = document.getElementById(`${prefixo}Bar`);
        if (elBar) {
            elBar.style.width = `${Math.min(100, Math.max(0, pctVsAnt)).toFixed(1)}%`;
        }
    };

    renderProjecao('rrOpProjTransp', mAt.volTransp, ant.volTransp);
    renderProjecao('rrOpProjCarreg', mAt.volCarreg, ant.volCarreg);

    // 4. Gráfico Volume Diário (Transporte × Carregamento)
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

    // 5. Gráfico Tempos Operacionais vs Meta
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

    // 6. Gráfico Desempenho por Grua (Carregamento)
    const topGruas = (at.gruasRanking || []).slice(0, 8).reverse();
    window.rrInitChart('opGruas', 'rrChartOpGruas', {
        tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'shadow' },
            backgroundColor: '#0f172a',
            borderColor: '#334155',
            textStyle: { color: '#f8fafc' },
            formatter: (params) => {
                const p = Array.isArray(params) ? params[0] : params;
                const g = topGruas[p.dataIndex];
                if (!g) return `${p.name}: ${fmt(p.value, 1)} m³`;
                const media = g.cargas > 0 ? g.vol / g.cargas : 0;
                return `<strong>${H.esc(g.nome)}</strong><br/>Volume: <strong>${fmt(g.vol, 1)} m³</strong><br/>Cargas: ${g.cargas.toLocaleString('pt-BR')} (Média: ${fmt(media, 1)} m³/carga)`;
            }
        },
        grid: { left: '3%', right: '18%', top: '8%', bottom: '6%', containLabel: true },
        xAxis: { type: 'value', axisLabel: { color: '#94a3b8', fontSize: 10 }, splitLine: { lineStyle: { color: 'rgba(148,163,184,0.1)', type: 'dashed' } } },
        yAxis: { type: 'category', data: topGruas.map(g => g.nome), axisLabel: { color: '#e2e8f0', fontSize: 11, fontWeight: 700 }, axisLine: { lineStyle: { color: '#334155' } } },
        series: [{
            type: 'bar',
            barMaxWidth: 22,
            data: topGruas.map(g => Number(g.vol.toFixed(1))),
            itemStyle: { color: '#10b981', borderRadius: [0, 5, 5, 0] },
            label: { show: true, position: 'right', color: '#f8fafc', fontSize: 10, formatter: p => `${fmt(p.value, 0)} m³` }
        }]
    });

    // 7. Gráfico Responsabilidade das Perdas (Cliente × Serrana)
    window.rrSetText('rrOpPerdasRespBadge', H.fmtMinHHMM(at.totalMinParados));
    const dadosResp = [];
    if (at.minCliente > 0) dadosResp.push({ name: 'Cliente', value: at.minCliente, itemStyle: { color: '#f59e0b' } });
    if (at.minSrl > 0) dadosResp.push({ name: 'Serrana', value: at.minSrl, itemStyle: { color: '#ef4444' } });
    if (at.minOutros > 0) dadosResp.push({ name: 'Outros', value: at.minOutros, itemStyle: { color: '#64748b' } });

    window.rrInitChart('opPerdasResp', 'rrChartOpPerdasResp', {
        title: {
            text: H.fmtMinHHMM(at.totalMinParados),
            subtext: 'Total Parado',
            left: 'center',
            top: '38%',
            textStyle: { color: '#ffffff', fontSize: 20, fontWeight: 800 },
            subtextStyle: { color: '#94a3b8', fontSize: 10 }
        },
        tooltip: {
            trigger: 'item',
            backgroundColor: '#0f172a',
            borderColor: '#334155',
            textStyle: { color: '#f8fafc' },
            formatter: p => `<strong>${p.name}</strong><br/>Tempo: ${H.fmtMinHHMM(p.value)} (${p.percent}%)`
        },
        legend: { bottom: 0, textStyle: { color: '#94a3b8', fontSize: 11 } },
        series: [{
            type: 'pie',
            radius: ['52%', '76%'],
            center: ['50%', '46%'],
            itemStyle: { borderRadius: 6, borderColor: '#1e293b', borderWidth: 3 },
            label: { show: false },
            data: dadosResp.length ? dadosResp : [{ name: 'Sem Perdas', value: 0, itemStyle: { color: '#10b981' } }]
        }]
    });

    const elRespResumo = document.getElementById('rrOpPerdasRespResumo');
    if (elRespResumo) {
        const pctCli = at.totalMinParados > 0 ? ((at.minCliente / at.totalMinParados) * 100).toFixed(1) : '0.0';
        const pctSrl = at.totalMinParados > 0 ? ((at.minSrl / at.totalMinParados) * 100).toFixed(1) : '0.0';
        elRespResumo.innerHTML = `
            <span class="rr-pill warn">Cliente: ${H.fmtMinHHMM(at.minCliente)} (${pctCli}%)</span>
            <span class="rr-pill danger">Serrana: ${H.fmtMinHHMM(at.minSrl)} (${pctSrl}%)</span>
            ${at.minOutros > 0 ? `<span class="rr-pill info">Outros: ${H.fmtMinHHMM(at.minOutros)}</span>` : ''}
        `;
    }

    // 8. Principais Ofensores Operacionais (consolidados por Local + Descrição, com Data, Produção Perdida e Modal)
    const elPerdasOp = document.getElementById('rrOpListaPerdas');
    window.rrOpOfensoresCache = {};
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
                window.rrOpOfensoresCache[m.motivo] = m;
                const motivoEscJs = H.esc(m.motivo).replace(/'/g, "\\'");
                const causaTxt = m.principalCausa ? ` • Causa principal: <strong style="display:inline; color:#fbbf24;">${H.esc(m.principalCausa)}</strong>` : '';
                const regs = m.registros || [];

                const previewHtml = regs.length > 0 ? `
                    <div style="margin-top:8px; display:flex; flex-direction:column; gap:6px; width:100%;">
                        ${regs.slice(0, 3).map(reg => {
                            const descCurta = reg.descricao
                                ? (reg.descricao.length > 110 ? reg.descricao.slice(0, 110) + '...' : reg.descricao)
                                : (reg.causa || 'Sem descrição detalhada');
                            const localTag = reg.local
                                ? `<span style="color:#38bdf8; font-weight:700;"><i class="fas fa-map-marker-alt" style="margin-right:3px;"></i>${H.esc(reg.local)}</span> • `
                                : '';
                            const gruaTag = reg.ehGrua
                                ? `<span style="background:rgba(16,185,129,0.18); color:#34d399; border-radius:4px; padding:1px 5px; font-size:0.66rem; font-weight:800; margin-right:6px;">GRUA</span>`
                                : '';
                            const qtdTag = reg.qtdAgrupada > 1
                                ? `<span style="background:rgba(245,158,11,0.18); color:#fbbf24; border-radius:4px; padding:1px 5px; font-size:0.68rem; font-weight:800; margin-right:6px;">${reg.qtdAgrupada}x</span>`
                                : '';
                            return `
                                <div style="background:rgba(30,41,59,0.82); border-left:3px solid ${reg.aberta ? '#f59e0b' : '#f87171'}; border-radius:6px; padding:6px 10px; font-size:0.75rem; color:#e2e8f0; display:flex; justify-content:space-between; align-items:center; gap:10px;">
                                    <div style="min-width:0; flex:1; line-height:1.4;">
                                        <span style="color:#94a3b8; font-weight:700; margin-right:6px;">${H.esc(reg.dataBR)}</span>
                                        ${gruaTag}${qtdTag}${localTag}<span style="color:#e2e8f0;">${H.esc(descCurta)}</span>
                                    </div>
                                    <div style="display:flex; align-items:center; gap:10px; flex-shrink:0; font-family:monospace; font-weight:700;">
                                        <span style="color:#fbbf24;" title="${reg.ehGrua ? 'Produção perdida Grua (62 m³ / 25 min)' : 'Produção total perdida pelas frotas'}">${fmt(reg.volPerd, 1)} m³</span>
                                        <span style="color:#475569;">|</span>
                                        <span style="color:#fca5a5;" title="Tempo parado total">${H.fmtMinHHMM(reg.mins)}</span>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                        ${regs.length > 3 ? `<span style="font-size:0.72rem; color:#38bdf8; font-weight:600;">+ ${regs.length - 3} ocorrência(s) agrupada(s) — clique para ver todos os detalhes</span>` : ''}
                    </div>
                ` : '';

                return `
                    <div class="rr-insight-item" onclick="window.abrirModalOfensorOpRR('${motivoEscJs}')"
                         style="cursor:pointer; flex-direction:column; align-items:stretch; gap:4px; transition: border-color 0.15s, background 0.15s;"
                         onmouseover="this.style.borderColor='rgba(56,189,248,0.45)'; this.style.background='rgba(30,41,59,0.88)';"
                         onmouseout="this.style.borderColor='rgba(148,163,184,0.1)'; this.style.background='rgba(15,23,42,0.65)';"
                         title="Clique para visualizar todas as ocorrências com Local, Descrição e Data">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
                            <div>
                                <strong>${H.esc(m.motivo)}</strong>
                                <span>${m.qtdEventos} evento(s) (${m.qtd} frota(s)) • Est.: ${fmt(m.vol, 1)} m³${causaTxt}</span>
                            </div>
                            <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                                <span class="rr-pill warn" title="Produção total perdida">${fmt(m.vol, 1)} m³</span>
                                <span class="rr-pill danger" title="Tempo parado total">${H.fmtMinHHMM(m.mins)}</span>
                            </div>
                        </div>
                        ${previewHtml}
                    </div>
                `;
            }).join('');
        }
    }

    // 9. Extremos de Produtividade da Frota (Top 5 × Bottom 5 Placas)
    const renderRankingPlacas = (elId, lista, pillCls) => {
        const el = document.getElementById(elId);
        if (!el) return;
        if (!lista || lista.length === 0) {
            el.innerHTML = `<div style="text-align:center; padding:18px; color:#64748b; font-size:0.8rem;">Sem registros de transporte no período.</div>`;
            return;
        }
        el.innerHTML = lista.map((p, idx) => {
            const caixa = p.viagens > 0 ? p.vol / p.viagens : 0;
            return `
                <div class="rr-insight-item">
                    <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                        <span style="width:22px; height:22px; border-radius:6px; background:rgba(56,189,248,0.14); color:#38bdf8; font-size:0.72rem; font-weight:800; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                            ${idx + 1}º
                        </span>
                        <div>
                            <strong>${H.esc(p.placa)}</strong>
                            <span>${p.viagens} viagem(ns) • Caixa média: ${fmt(caixa, 2)} m³</span>
                        </div>
                    </div>
                    <span class="rr-pill ${pillCls}">${fmt(p.vol, 1)} m³</span>
                </div>
            `;
        }).join('');
    };

    const top5Placas = (at.placasRanking || []).slice(0, 5);
    const bottom5Placas = (at.placasRanking || []).length > 5
        ? [...at.placasRanking].reverse().slice(0, 5)
        : [...(at.placasRanking || [])].reverse();

    renderRankingPlacas('rrOpTopPlacas', top5Placas, 'ok');
    renderRankingPlacas('rrOpBottomPlacas', bottom5Placas, 'danger');
};