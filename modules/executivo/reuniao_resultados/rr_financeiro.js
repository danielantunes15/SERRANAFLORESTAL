// ==================== modules/executivo/reuniao_resultados/rr_financeiro.js ====================
// Pilar 4: Faturamento (Transporte x Carregamento), Metas por Ciclo/Fechamento e Perdas (R$)
// Otimizado: carregamento sequencial de tarifadores com retry (evita statement timeout 500 do Supabase)
// Inclui regra diferenciada de perda para Gruas (62 m³ a cada 25 min × tarifa de carregamento)

window.rrFinCache = {
    metaCarregada: false,
    metasPorFilial: {},
    tarifadoresMeta: [],
    tarifadoresDadosPorId: new Map(), // id -> tarifador pré-indexado (somente carregados com sucesso)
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
    ehPerdaGrua(p, gruasProprias) {
        if (!p) return false;
        if (window.rrOpHelpers && typeof window.rrOpHelpers.ehPerdaGrua === 'function') {
            return window.rrOpHelpers.ehPerdaGrua(p, gruasProprias);
        }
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
    preIndexarTarifador(t) {
        const dados = Array.isArray(t.dados) ? t.dados : [];
        const iniVig = t.data_inicio ? String(t.data_inicio).slice(0, 10) : (t.data_importacao ? String(t.data_importacao).slice(0, 10) : '1900-01-01');
        const fimVig = t.data_fim ? String(t.data_fim).slice(0, 10) : '9999-12-31';

        if (dados.length === 0) return { ...t, _vazio: true, _iniVig: iniVig, _fimVig: fimVig };

        const isRaio = Boolean(dados[0].is_raio || dados[0].raio_inicial !== undefined);
        if (isRaio) {
            const faixas = dados
                .map(r => ({ ini: parseFloat(r.raio_inicial) || 0, fim: parseFloat(r.raio_final) || 0, tar: parseFloat(r.tarifa) || 0 }))
                .sort((a, b) => a.fim - b.fim);
            return { ...t, _vazio: false, _isRaio: true, _faixas: faixas, _iniVig: iniVig, _fimVig: fimVig };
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
            _vazio: false,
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
            if (tipo === 'mensal') {
                const ini = (diaA > diaB)
                    ? this.criarDataClamped(ano, mesIdx - 1, diaA)
                    : this.criarDataClamped(ano, mesIdx, diaA);
                const fim = this.criarDataClamped(ano, mesIdx, diaB);
                const dias = Math.max(1, Math.round((fim - ini) / 86400000) + 1);
                return {
                    tipo: 'mensal',
                    iniKey: this.fmtKey(ini),
                    fimKey: this.fmtKey(fim),
                    dias,
                    q1: null,
                    q2: null
                };
            }

            // Quinzenal: Q1 vai de (mesAnt, diaB + 1) até (mesAtual, diaA); Q2 vai de (mesAtual, diaA + 1) até (mesAtual, diaB)
            const q1Ini = new Date(ano, mesIdx - 1, diaB + 1);
            const q1Fim = this.criarDataClamped(ano, mesIdx, diaA);
            const q2Ini = new Date(q1Fim.getFullYear(), q1Fim.getMonth(), q1Fim.getDate() + 1);
            const q2Fim = this.criarDataClamped(ano, mesIdx, diaB);

            const diasQ1 = Math.max(1, Math.round((q1Fim - q1Ini) / 86400000) + 1);
            const diasQ2 = Math.max(1, Math.round((q2Fim - q2Ini) / 86400000) + 1);
            const dias = Math.max(1, Math.round((q2Fim - q1Ini) / 86400000) + 1);

            return {
                tipo: 'quinzenal',
                iniKey: this.fmtKey(q1Ini),
                fimKey: this.fmtKey(q2Fim),
                dias,
                q1: { iniKey: this.fmtKey(q1Ini), fimKey: this.fmtKey(q1Fim), dias: diasQ1 },
                q2: { iniKey: this.fmtKey(q2Ini), fimKey: this.fmtKey(q2Fim), dias: diasQ2 }
            };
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

window.rrFinGarantirMetadados = async function() {
    if (window.rrFinCache.metaCarregada) return;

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

    window.rrFinCache.metasPorFilial = metasPorFilial;
    window.rrFinCache.gruasProprias = gruasProprias;
    window.rrFinCache.tarifadoresMeta = resTarifMeta.data || [];
    window.rrFinCache.metaCarregada = true;
};

// Carrega 'dados' APENAS dos tarifadores relevantes, de forma SEQUENCIAL (1 por vez) com retry automático
// Nunca grava falhas/timeouts no cache para não travar os valores zerados
window.rrFinCarregarTarifadoresNecessarios = async function(filialId, minKey, maxKey) {
    const FH = window.rrFinHelpers;
    const metas = window.rrFinCache.tarifadoresMeta || [];

    const relevantes = metas.filter(t => {
        if (filialId !== 'TODAS' && String(t.filial_id) !== String(filialId)) return false;
        const iniVig = t.data_inicio ? String(t.data_inicio).slice(0, 10) : '1900-01-01';
        const fimVig = t.data_fim ? String(t.data_fim).slice(0, 10) : '9999-12-31';
        const vigenteNoPeriodo = iniVig <= maxKey && fimVig >= minKey;
        return t.ativo === true || vigenteNoPeriodo;
    });

    const pendentes = relevantes.filter(t => !window.rrFinCache.tarifadoresDadosPorId.has(t.id));

    const buscarTarifadorComRetry = async (t) => {
        for (let tentativa = 1; tentativa <= 2; tentativa++) {
            try {
                const { data, error } = await window.supabaseClient
                    .from('tarifadores')
                    .select('dados')
                    .eq('id', t.id)
                    .maybeSingle();

                if (!error && data) {
                    const indexado = FH.preIndexarTarifador({ ...t, dados: data.dados || [] });
                    window.rrFinCache.tarifadoresDadosPorId.set(t.id, indexado);
                    return indexado;
                }

                console.warn(`[RR Financeiro] Tentativa ${tentativa} falhou para tarifador ${t.nome || t.id}:`, error?.message || 'sem dados');
            } catch (err) {
                console.warn(`[RR Financeiro] Erro na tentativa ${tentativa} para tarifador ${t.id}:`, err);
            }

            if (tentativa < 2) {
                await new Promise(resolve => setTimeout(resolve, 800));
            }
        }
        return null;
    };

    // Execução estritamente sequencial (1 por vez) para evitar statement timeout no Supabase
    for (let i = 0; i < pendentes.length; i++) {
        await buscarTarifadorComRetry(pendentes[i]);
    }

    return relevantes
        .map(t => window.rrFinCache.tarifadoresDadosPorId.get(t.id))
        .filter(Boolean);
};

window.carregarPilarFinanceiro = async function(filtros) {
    const { filialId, modoPeriodo, ano, mes, dataInicio, dataFim } = filtros || window.rrObterFiltros();
    const f = (q) => window.rrAplicarFiltroFilial(q, filialId);
    const H = window.rrOpHelpers;
    const FH = window.rrFinHelpers;

    await window.rrFinGarantirMetadados();

    const { metasPorFilial, gruasProprias, tarifaLookup } = window.rrFinCache;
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
                transp: { tipo: 'custom', iniKey: dataInicio, fimKey: dataFim, dias: diasFixos, q1: null, q2: null },
                carreg: { tipo: 'custom', iniKey: dataInicio, fimKey: dataFim, dias: diasFixos, q1: null, q2: null },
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
                    transp: { tipo: 'custom', iniKey: dataInicio, fimKey: dataFim, dias: diasFixos, q1: null, q2: null },
                    carreg: { tipo: 'custom', iniKey: dataInicio, fimKey: dataFim, dias: diasFixos, q1: null, q2: null },
                    minKey: dataInicio,
                    maxKey: dataFim,
                    metaDiaTransp: parseFloat(metaCfg?.meta_diaria_transporte) || 0,
                    metaDiaCarreg: parseFloat(metaCfg?.meta_diaria_carregamento) || 0
                }
                : FH.calcularCicloFilial(metaCfg, key, ano, mes);
        }
        return ciclosPorFilial[key];
    };

    const dtMinBusca = new Date(minKeyGlobal + 'T00:00:00');
    dtMinBusca.setDate(dtMinBusca.getDate() - 4);
    const dtMaxBusca = new Date(maxKeyGlobal + 'T23:59:59');
    dtMaxBusca.setDate(dtMaxBusca.getDate() + 3);
    const minISO = `${FH.fmtKey(dtMinBusca)}T00:00:00`;
    const maxISO = `${FH.fmtKey(dtMaxBusca)}T23:59:59`;

    // 1. Primeiro busca perdas e contagem de viagens (sem disputar com tarifadores)
    const [resPerdas, resCount] = await Promise.all([
        f(window.supabaseClient
            .from('logistica_controle_perdas')
            .select('*')
            .gte('data', minKeyGlobal)
            .lte('data', maxKeyGlobal)
            .limit(4000)),
        f(window.supabaseClient
            .from('historico_viagens')
            .select('*', { count: 'exact', head: true })
            .gte('created_at', minISO)
            .lte('created_at', maxISO))
    ]);

    // 2. Busca as viagens do período (com controle de concorrência, retry e cache em memória)
    const cacheKeyViagensFin = `${filialId}|${minISO}|${maxISO}`;
    if (!window.rrFinCache.viagensCache) window.rrFinCache.viagensCache = { key: '', data: [], ts: 0 };

    let viagens = [];
    const cacheFinValido = window.rrFinCache.viagensCache.key === cacheKeyViagensFin && (Date.now() - window.rrFinCache.viagensCache.ts) < 180000;

    if (cacheFinValido) {
        viagens = window.rrFinCache.viagensCache.data;
    } else {
        const totalCount = resCount.count || 0;
        if (totalCount > 0) {
            const step = 1000;
            const selectCols = 'filial_id, transportadora, fornecedor, operacao, tipo_conjunto, placa, grua, pesoLiquido, volumeReal, distanciaAsfalto, distanciaTerra, distancia_total, valor_cte, dtFimDescarFabrica, dataDaBaseExcel, created_at';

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
                        console.warn(`[RR Financeiro] Tentativa ${tentativa} falhou (offset ${fromIdx}):`, error?.message || 'sem dados');
                    } catch (err) {
                        console.warn(`[RR Financeiro] Erro na tentativa ${tentativa} (offset ${fromIdx}):`, err);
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
                window.rrFinCache.viagensCache = { key: cacheKeyViagensFin, data: viagens, ts: Date.now() };
            }
        }
    }

    // 3. Por último, carrega tarifadores sequencialmente (sem concorrência no Postgres)
    const tarifadores = await window.rrFinCarregarTarifadoresNecessarios(filialId, minKeyGlobal, maxKeyGlobal);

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
    let fatTransp = 0, fatCarreg = 0, volTransp = 0, volCarreg = 0;
    let fatTranspQ1 = 0, fatTranspQ2 = 0, fatCarregQ1 = 0, fatCarregQ2 = 0;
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

        let recT = 0;
        if (isSerrana) {
            const tarUnit = tarifObj && !tarifObj._vazio
                ? calcTarifaFast(tarifObj, H.num(r.distanciaAsfalto), H.num(r.distanciaTerra), H.num(r.distancia_total))
                : 0;
            recT = tarUnit > 0 ? (tarUnit * vol) : H.num(r.valor_cte);
        }
        const recC = isGrua ? (vol * (parseFloat(tarifObj?.preco_carregamento) || 0)) : 0;

        if (!mapaDia[dtKey]) mapaDia[dtKey] = { fatTransp: 0, fatCarreg: 0, valPerdido: 0, volTransp: 0 };
        mapaDia[dtKey].fatTransp += recT;
        mapaDia[dtKey].fatCarreg += recC;

        if (isSerrana) {
            fatTransp += recT;
            volTransp += vol;
            mapaDia[dtKey].volTransp += vol;
            if (ciclo.transp.q1 && dtKey >= ciclo.transp.q1.iniKey && dtKey <= ciclo.transp.q1.fimKey) fatTranspQ1 += recT;
            if (ciclo.transp.q2 && dtKey >= ciclo.transp.q2.iniKey && dtKey <= ciclo.transp.q2.fimKey) fatTranspQ2 += recT;
            const pl = String(r.placa || '').trim().toUpperCase();
            if (pl && pl !== '-') placasSet.add(pl);
        }
        if (isGrua) {
            fatCarreg += recC;
            volCarreg += vol;
            if (ciclo.carreg.q1 && dtKey >= ciclo.carreg.q1.iniKey && dtKey <= ciclo.carreg.q1.fimKey) fatCarregQ1 += recC;
            if (ciclo.carreg.q2 && dtKey >= ciclo.carreg.q2.iniKey && dtKey <= ciclo.carreg.q2.fimKey) fatCarregQ2 += recC;
        }
    }

    const fatTotal = fatTransp + fatCarreg;
    const diasComProd = Math.max(1, Object.values(mapaDia).filter(d => d.volTransp > 0).length);
    const tarifaMedia = volTransp > 0 ? (fatTransp / volTransp) : 0;
    const precoCarregFallback = parseFloat(tarifadores.find(t => parseFloat(t.preco_carregamento) > 0)?.preco_carregamento) || 0;
    const tarifaMediaCarreg = volCarreg > 0 ? (fatCarreg / volCarreg) : (precoCarregFallback > 0 ? precoCarregFallback : tarifaMedia);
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
        const ehGrua = FH.ehPerdaGrua(p, gruasProprias);
        // Grua carrega 62 m³ a cada 25 minutos (tarifa de carregamento); demais frotas usam produtividade média × tarifa transporte
        const val = ehGrua
            ? (((mins / 25) * 62) * tarifaMediaCarreg)
            : ((mins / 60) * prodHoraMedia * tarifaMedia);
        valorPerdido += val;

        if (H.isPerdaAberta(p)) qtdAbertasFin++;

        const rUp = String(p.vcc_x_srl || '').toUpperCase();
        if (rUp.includes('VCC') || rUp.includes('VERACEL') || rUp.includes('SUZANO')) valCli += val;
        else if (rUp.includes('SRL') || rUp.includes('SERRANA')) valSrl += val;

        if (!mapaDia[dtKey]) mapaDia[dtKey] = { fatTransp: 0, fatCarreg: 0, valPerdido: 0, volTransp: 0 };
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

    // Metas separadas: Transporte e Carregamento
    let metaTranspTotal = 0, metaCarregTotal = 0;
    let metaDiaTranspTotal = 0, metaDiaCarregTotal = 0;
    idsParaCalcular.forEach(fId => {
        const c = ciclosPorFilial[fId];
        if (!c) return;
        metaTranspTotal += (c.metaDiaTransp * c.transp.dias);
        metaCarregTotal += (c.metaDiaCarreg * c.carreg.dias);
        metaDiaTranspTotal += c.metaDiaTransp;
        metaDiaCarregTotal += c.metaDiaCarreg;
    });

    const metaPeriodo = metaTranspTotal + metaCarregTotal;
    const metaDiaTotal = metaDiaTranspTotal + metaDiaCarregTotal;
    const potencial = fatTotal + valorPerdido;
    const atingPct = metaPeriodo > 0 ? (fatTotal / metaPeriodo) * 100 : 0;
    const money = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

    // Atualiza KPIs Globais
    window.rrSetText('rrFinFatTotal', money(fatTotal));
    window.rrSetText('rrFinFatSub', `Transp: ${money(fatTransp)} • Carreg: ${money(fatCarreg)}`);
    window.rrSetText('rrFinMeta', money(metaPeriodo));
    window.rrSetText('rrFinMetaPct', `Transp: ${money(metaTranspTotal)} • Carreg: ${money(metaCarregTotal)}`);
    const bMetaGlobal = document.getElementById('rrFinMetaBadge');
    if (bMetaGlobal) {
        bMetaGlobal.className = `rr-pill ${atingPct >= 100 ? 'ok' : (atingPct >= 85 ? 'warn' : 'danger')}`;
        bMetaGlobal.textContent = `${atingPct.toFixed(1)}%`;
    }
    window.rrSetText('rrFinPerdido', money(valorPerdido));
    window.rrSetText(
        'rrFinPerdidoSub',
        `Cliente: ${money(valCli)} • Serrana: ${money(valSrl)}${qtdAbertasFin > 0 ? ` • ${qtdAbertasFin} aberta(s)` : ''}`
    );
    window.rrSetText('rrFinPotencial', money(potencial));
    window.rrSetText('rrFinPotencialSub', `Captura: ${potencial > 0 ? ((fatTotal / potencial) * 100).toFixed(1) : 100}% do potencial`);

    // Helper para renderizar os cards separados (Transporte e Carregamento)
    const hojeKey = FH.fmtKey(new Date());
    const renderCardOperacao = (prefixo, realizado, metaTotal, metaDia, cicloOp, realQ1, realQ2) => {
        const pct = metaTotal > 0 ? (realizado / metaTotal) * 100 : 0;
        const saldo = realizado - metaTotal;
        const clsPill = pct >= 100 ? 'ok' : (pct >= 85 ? 'warn' : 'danger');

        // Calcula dias decorridos no ciclo para projeção de fechamento
        let diasDecorridos = cicloOp ? cicloOp.dias : diasFixos;
        if (cicloOp && hojeKey < cicloOp.fimKey && hojeKey >= cicloOp.iniKey) {
            const dIni = new Date(cicloOp.iniKey + 'T00:00:00');
            const dHoje = new Date(hojeKey + 'T00:00:00');
            diasDecorridos = Math.max(1, Math.round((dHoje - dIni) / 86400000) + 1);
        }
        const totalDiasCiclo = cicloOp ? cicloOp.dias : diasFixos;
        const projecao = diasDecorridos > 0 ? (realizado / diasDecorridos) * totalDiasCiclo : realizado;

        const labelCiclo = !cicloOp
            ? 'Consolidado de todas as filiais (ciclos individuais)'
            : (cicloOp.tipo === 'quinzenal'
                ? `Fechamento Quinzenal: ${FH.fmtBR(cicloOp.iniKey)} a ${FH.fmtBR(cicloOp.fimKey)} (${cicloOp.dias} dias)`
                : `Ciclo ${cicloOp.tipo === 'mensal' ? 'Mês Fechado' : 'Personalizado'}: ${FH.fmtBR(cicloOp.iniKey)} a ${FH.fmtBR(cicloOp.fimKey)} (${cicloOp.dias} dias)`);

        window.rrSetText(`${prefixo}CicloSub`, labelCiclo);
        window.rrSetText(`${prefixo}Real`, money(realizado));
        window.rrSetText(`${prefixo}Meta`, money(metaTotal));

        const elSaldo = document.getElementById(`${prefixo}Saldo`);
        if (elSaldo) {
            elSaldo.textContent = (saldo >= 0 ? '+' : '') + money(saldo);
            elSaldo.style.color = saldo >= 0 ? '#34d399' : '#f87171';
        }

        const elBadge = document.getElementById(`${prefixo}PctBadge`);
        if (elBadge) {
            elBadge.className = `rr-pill ${clsPill}`;
            elBadge.textContent = `${pct.toFixed(1)}% da meta`;
        }
        window.rrSetText(`${prefixo}PctTxt`, `${pct.toFixed(1)}%`);
        window.rrSetText(`${prefixo}Ritmo`, `Meta/dia: ${money(metaDia)} • Projeção: ${money(projecao)} (${diasDecorridos}/${totalDiasCiclo}d)`);

        const elBar = document.getElementById(`${prefixo}Bar`);
        if (elBar) elBar.style.width = `${Math.min(100, Math.max(0, pct)).toFixed(1)}%`;

        const elQuinz = document.getElementById(`${prefixo}Quinzenas`);
        if (elQuinz) {
            if (cicloOp && cicloOp.tipo === 'quinzenal' && cicloOp.q1 && cicloOp.q2) {
                const mQ1 = metaDia * cicloOp.q1.dias;
                const mQ2 = metaDia * cicloOp.q2.dias;
                const pQ1 = mQ1 > 0 ? (realQ1 / mQ1) * 100 : 0;
                const pQ2 = mQ2 > 0 ? (realQ2 / mQ2) * 100 : 0;
                elQuinz.innerHTML = `
                    <div class="rr-insight-item" style="padding: 8px 12px;">
                        <div>
                            <strong>1ª Quinzena (${FH.fmtBR(cicloOp.q1.iniKey)} a ${FH.fmtBR(cicloOp.q1.fimKey)})</strong>
                            <span>Realizado: ${money(realQ1)} • Meta: ${money(mQ1)} (${cicloOp.q1.dias}d)</span>
                        </div>
                        <span class="rr-pill ${pQ1 >= 100 ? 'ok' : (pQ1 >= 85 ? 'warn' : 'danger')}">${pQ1.toFixed(1)}%</span>
                    </div>
                    <div class="rr-insight-item" style="padding: 8px 12px;">
                        <div>
                            <strong>2ª Quinzena (${FH.fmtBR(cicloOp.q2.iniKey)} a ${FH.fmtBR(cicloOp.q2.fimKey)})</strong>
                            <span>Realizado: ${money(realQ2)} • Meta: ${money(mQ2)} (${cicloOp.q2.dias}d)</span>
                        </div>
                        <span class="rr-pill ${pQ2 >= 100 ? 'ok' : (pQ2 >= 85 ? 'warn' : 'danger')}">${pQ2.toFixed(1)}%</span>
                    </div>
                `;
            } else {
                elQuinz.innerHTML = '';
            }
        }
    };

    const cicloUnico = filialId !== 'TODAS' ? ciclosPorFilial[String(filialId)] : null;
    renderCardOperacao('rrFinTransp', fatTransp, metaTranspTotal, metaDiaTranspTotal, cicloUnico?.transp || null, fatTranspQ1, fatTranspQ2);
    renderCardOperacao('rrFinCarreg', fatCarreg, metaCarregTotal, metaDiaCarregTotal, cicloUnico?.carreg || null, fatCarregQ1, fatCarregQ2);

    // Gráfico 1: Evolução Diária (Transporte + Carregamento + Perdas vs Meta Diária)
    const labelsDias = [], sFatT = [], sFatC = [], sPerd = [], sMeta = [];
    const dtCur = new Date(minKeyGlobal + 'T00:00:00');
    const dtLim = new Date(maxKeyGlobal + 'T00:00:00');
    while (dtCur <= dtLim) {
        const k = FH.fmtKey(dtCur);
        labelsDias.push(`${k.slice(8, 10)}/${k.slice(5, 7)}`);
        sFatT.push(Number((mapaDia[k]?.fatTransp || 0).toFixed(2)));
        sFatC.push(Number((mapaDia[k]?.fatCarreg || 0).toFixed(2)));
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
            { name: 'Transporte (R$)', type: 'bar', stack: 'f', data: sFatT, itemStyle: { color: '#38bdf8' } },
            { name: 'Carregamento (R$)', type: 'bar', stack: 'f', data: sFatC, itemStyle: { color: '#10b981' } },
            { name: 'Deixou de Ganhar (R$)', type: 'bar', stack: 'f', data: sPerd, itemStyle: { color: '#ef4444', borderRadius: [4, 4, 0, 0] } },
            { name: 'Meta Diária', type: 'line', data: sMeta, symbol: 'none', lineStyle: { color: '#fbbf24', width: 2.5, type: 'dashed' } }
        ]
    });

    // Gráfico 2: Pareto — Onde Deixamos de Ganhar (R$)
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