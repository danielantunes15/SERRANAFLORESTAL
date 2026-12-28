// ==========================================
// modules/monitoramento/visao_geral/dashboard_kpis.js
// SKELETON, FILTROS, DM REAL, METAS E CARDS KPI
// ==========================================

(function(D) {
    D.exibirSkeletonDashboard = function() {
        const skelVal = '<span class="inline-block h-7 w-24 rounded bg-slate-700/70 animate-pulse"></span>';
        ['totalViagens', 'totalPesoLiq', 'mediaVolumeViagem', 'mediaRPV', 'totalVolumeReal', 'mediaDistancia'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = skelVal;
        });
        ['cicloMedio', 'filaCampo', 'tempoCarregamento', 'filaFabrica'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.innerHTML = `
                    <div class="flex items-center w-full">${skelVal}</div>
                    <div class="mt-3 pt-2 border-t border-slate-700/50 w-full"><span class="inline-block h-3 w-20 rounded bg-slate-700/50 animate-pulse"></span></div>
                `;
            }
        });
        const tbody = document.getElementById('comparativoBody');
        if (tbody) {
            tbody.innerHTML = Array.from({ length: 4 }).map(() => `
                <tr><td colspan="6" class="px-6 py-4"><div class="h-4 w-full rounded bg-slate-800 animate-pulse"></div></td></tr>
            `).join('');
        }
    };

    D.aplicarLayoutPorFilial = function() {
        const blocoTempos = document.getElementById('blocoTemposPadrao');
        const painelF6 = document.getElementById('painelPersonalizadoFilial6');
        const tituloComp = document.getElementById('tituloComparativo');
        const tituloG1 = document.getElementById('tituloGrafico1');
        const tituloG2 = document.getElementById('tituloGrafico2');

        if (D.isFilial6Ativa()) {
            blocoTempos?.classList.add('hidden');
            if (painelF6) {
                painelF6.classList.remove('hidden');
                painelF6.classList.add('grid');
            }
            if (tituloComp) tituloComp.innerHTML = `<i class="fas fa-balance-scale text-sky-400 mr-3 text-xl"></i> Comparativo de Desempenho — Operação BA vs Operação MG`;
            if (tituloG1) tituloG1.innerHTML = `<i class="fas fa-chart-bar text-sky-500 mr-2"></i> Volume Total por Operação e Conjunto (m³)`;
            if (tituloG2) tituloG2.innerHTML = `<i class="fas fa-chart-pie text-cyan-500 mr-2"></i> Distribuição de Viagens (BA vs MG)`;
        } else {
            blocoTempos?.classList.remove('hidden');
            if (painelF6) {
                painelF6.classList.add('hidden');
                painelF6.classList.remove('grid');
            }
            if (tituloComp) tituloComp.innerHTML = `<i class="fas fa-balance-scale text-sky-400 mr-3 text-xl"></i> Comparativo de Desempenho Operacional por Frentes`;
            if (tituloG1) tituloG1.innerHTML = `<i class="fas fa-chart-bar text-sky-500 mr-2"></i> Ciclo Médio por Transportadora (h)`;
            if (tituloG2) tituloG2.innerHTML = `<i class="fas fa-chart-pie text-cyan-500 mr-2"></i> Distribuição de Viagens`;
        }
    };

    D.setQuickFilterUI = function(qf) {
        D.state.activeQuickFilter = qf;
        (D.els.btnQFs || []).forEach(b => {
            if (b.getAttribute('data-qf') === qf) {
                b.classList.add('active', 'bg-sky-900/50', 'text-sky-400', 'border-sky-800/50');
                b.classList.remove('text-slate-400', 'hover:bg-slate-700/50', 'border-transparent');
            } else {
                b.classList.remove('active', 'bg-sky-900/50', 'text-sky-400', 'border-sky-800/50');
                b.classList.add('text-slate-400', 'hover:bg-slate-700/50', 'border-transparent');
            }
        });
    };

    D.setupDashboardFilters = function() {
        const { filterTransportadora, filterData, filterMes, filterDataInicio, filterDataFim, btnQFs } = D.els;

        if (filterTransportadora) {
            filterTransportadora.onchange = () => D.loadDashboardData();
        }
        if (filterData) {
            filterData.onchange = () => {
                D.setQuickFilterUI('ALL');
                if (filterMes) filterMes.value = 'ALL';
                if (filterDataInicio) filterDataInicio.value = '';
                if (filterDataFim) filterDataFim.value = '';
                D.loadDashboardData();
            };
        }
        if (filterMes) {
            filterMes.onchange = async () => {
                if (filterMes.value === '__LOAD_ALL__') {
                    filterMes.value = 'ALL';
                    await D.garantirHistoricoCompleto(true);
                    return;
                }
                D.setQuickFilterUI('ALL');
                if (filterData) filterData.value = 'ALL';
                if (filterDataInicio) filterDataInicio.value = '';
                if (filterDataFim) filterDataFim.value = '';
                D.loadDashboardData();
            };
        }

        const onDataRangeChange = async () => {
            D.setQuickFilterUI('ALL');
            if (filterMes) filterMes.value = 'ALL';
            if (filterData) filterData.value = 'ALL';

            // Carrega histórico completo sob demanda se a data inicial for anterior à janela de 45 dias
            if (filterDataInicio && filterDataInicio.value && !D.state.historicoCompletoCarregado && D.state.dataCorteJanelaISO) {
                const corteYmd = D.state.dataCorteJanelaISO.slice(0, 10);
                if (filterDataInicio.value < corteYmd) {
                    await D.garantirHistoricoCompleto(false);
                    return;
                }
            }
            D.loadDashboardData();
        };

        if (filterDataInicio) filterDataInicio.onchange = onDataRangeChange;
        if (filterDataFim) filterDataFim.onchange = onDataRangeChange;

        (btnQFs || []).forEach(btn => {
            btn.onclick = async (e) => {
                const qf = e.currentTarget.getAttribute('data-qf');
                D.setQuickFilterUI(qf);
                if (qf !== 'ALL') {
                    if (filterData) filterData.value = 'ALL';
                    if (filterMes) filterMes.value = 'ALL';
                    if (filterDataInicio) filterDataInicio.value = '';
                    if (filterDataFim) filterDataFim.value = '';
                }
                D.loadDashboardData();
            };
        });
    };

    D.atualizarElementoTempo = function(idElemento, mediaReal, metaData) {
        const el = document.getElementById(idElemento);
        if (!el) return;

        const strReal = D.formatarHorasMinutos(mediaReal);
        const metaVal = (metaData && !isNaN(metaData)) ? metaData : 0;
        const strMeta = D.formatarHorasMinutos(metaVal);

        let corClasse = 'text-white';
        let icone = '';

        if (metaVal > 0) {
            if (mediaReal > metaVal) {
                corClasse = 'text-rose-500';
                icone = `<i class="fas fa-arrow-up text-rose-500 text-lg ml-2" title="Acima da meta"></i>`;
            } else {
                corClasse = 'text-emerald-400';
                icone = `<i class="fas fa-check text-emerald-400 text-lg ml-2" title="Dentro da meta"></i>`;
            }
        } else {
            icone = `<i class="fas fa-minus-circle text-slate-600 text-sm ml-2" title="Meta não definida ou zero"></i>`;
        }

        el.innerHTML = `
            <div class="flex items-center w-full">
                <span class="${corClasse} leading-none">${strReal}</span>${icone}
            </div>
            <div class="text-[11px] text-slate-400 font-bold uppercase mt-3 pt-2 border-t border-slate-700/50 tracking-wider w-full">
                Meta: <span class="text-slate-200 text-xs font-black ml-1">${strMeta}</span>
            </div>
        `;
    };

    D.calcStats = function(dataArr) {
        if (!dataArr || dataArr.length === 0) {
            return {
                viagens: 0, volTotal: 0, medVol: 0, medCiclo: 0, prod: 0,
                medFilaCpo: 0, medCarreg: 0, medFilaFab: 0, medAsfalto: 0, medTerra: 0, medDistTotal: 0,
                pesoLiqTotalTon: 0, medPesoLiqTon: 0, medPbtcTon: 0, medRpv: 0,
                cavalosAtivos: 0, viagensPorCavalo: 0, qtdTritrem: 0, qtdBitrem: 0
            };
        }
        const viagens = dataArr.length;
        const vol = dataArr.reduce((s, d) => s + (d.volumeReal || 0), 0);
        const medVol = viagens > 0 ? vol / viagens : 0;

        const pesoLiqKg = dataArr.reduce((s, d) => s + (d.pesoLiquido || 0), 0);
        const pesoLiqTotalTon = pesoLiqKg / 1000;
        const medPesoLiqTon = viagens > 0 ? pesoLiqTotalTon / viagens : 0;

        const pesoBrutoKg = dataArr.reduce((s, d) => s + (d.peso_na_entrada || 0), 0);
        const medPbtcTon = viagens > 0 ? (pesoBrutoKg / 1000) / viagens : 0;

        const validRpv = dataArr.filter(d => d.rpv !== null && d.rpv > 0);
        const medRpv = validRpv.length > 0 ? validRpv.reduce((s, d) => s + d.rpv, 0) / validRpv.length : 0;

        const cavalosSet = new Set(dataArr.map(d => String(d.placa || '').trim().toUpperCase()).filter(p => p && p !== '-' && p !== 'DESCONHECIDA'));
        const cavalosAtivos = cavalosSet.size;
        const viagensPorCavalo = cavalosAtivos > 0 ? viagens / cavalosAtivos : 0;

        const qtdTritrem = dataArr.filter(d => d.tipo_conjunto_norm === 'TRI-TREM').length;
        const qtdBitrem = dataArr.filter(d => d.tipo_conjunto_norm === 'BI-TREM').length;

        const validCiclos = dataArr.filter(d => d.cicloHoras > 0);
        const somaCiclos = validCiclos.reduce((s, d) => s + d.cicloHoras, 0);
        const medCiclo = validCiclos.length > 0 ? somaCiclos / validCiclos.length : 0;
        const prod = somaCiclos > 0 ? vol / somaCiclos : 0;

        const validFilaCpo = dataArr.filter(d => d.filaCampoHoras > 0);
        const medFilaCpo = validFilaCpo.length > 0 ? validFilaCpo.reduce((s, d) => s + d.filaCampoHoras, 0) / validFilaCpo.length : 0;
        const validCarreg = dataArr.filter(d => d.tempoCarregamentoHoras > 0);
        const medCarreg = validCarreg.length > 0 ? validCarreg.reduce((s, d) => s + d.tempoCarregamentoHoras, 0) / validCarreg.length : 0;
        const validFilaFab = dataArr.filter(d => d.filaFabricaHoras > 0);
        const medFilaFab = validFilaFab.length > 0 ? validFilaFab.reduce((s, d) => s + d.filaFabricaHoras, 0) / validFilaFab.length : 0;

        const medAsfalto = viagens > 0 ? dataArr.reduce((s, d) => s + (d.distanciaAsfalto || 0), 0) / viagens : 0;
        const medTerra = viagens > 0 ? dataArr.reduce((s, d) => s + (d.distanciaTerra || 0), 0) / viagens : 0;
        const medDistTotal = medAsfalto + medTerra;

        return {
            viagens, volTotal: vol, medVol, medCiclo, prod,
            medFilaCpo, medCarreg, medFilaFab, medAsfalto, medTerra, medDistTotal,
            pesoLiqTotalTon, medPesoLiqTon, medPbtcTon, medRpv,
            cavalosAtivos, viagensPorCavalo, qtdTritrem, qtdBitrem
        };
    };

    D.checkLoaderDynamic = function(d, loaderArray) {
        if (!loaderArray || loaderArray.length === 0) return false;

        if (D.state.chkKeysCache === null) {
            D.state.chkKeysCache = [];
            for (const key in d) {
                const keyUpper = key.toUpperCase();
                if (keyUpper.includes('GRUA') || keyUpper.includes('CARREG') || keyUpper.includes('EQUIP') || keyUpper.includes('FRENTE')) {
                    D.state.chkKeysCache.push(key);
                }
            }
            if (D.state.chkKeysCache.length === 0) {
                D.state.chkKeysCache = ['grua', 'equipamento_carregamento', 'frente', 'loader'];
            }
        }

        for (let i = 0; i < D.state.chkKeysCache.length; i++) {
            const val = d[D.state.chkKeysCache[i]];
            if (val && typeof val === 'string') {
                const vClean = val.trim().toUpperCase().replace(/\s+/g, '');
                if (vClean && vClean !== '-' && vClean !== 'N/A' && vClean !== '0') {
                    for (let j = 0; j < loaderArray.length; j++) {
                        if (vClean === loaderArray[j] || vClean.includes(loaderArray[j])) return true;
                    }
                }
            }
        }
        return false;
    };

    D.renderizarPainelFilial6 = function(dadosFiltrados) {
        const baBody = document.getElementById('f6_ba_body');
        const mgBody = document.getElementById('f6_mg_body');
        const totBody = document.getElementById('f6_total_body');
        const baShareEl = document.getElementById('f6_ba_share');
        const mgShareEl = document.getElementById('f6_mg_share');
        if (!baBody || !mgBody || !totBody) return;

        const dadosBA = dadosFiltrados.filter(d => d.operacao === 'BA');
        const dadosMG = dadosFiltrados.filter(d => d.operacao === 'MG');

        const stBA = D.calcStats(dadosBA);
        const stMG = D.calcStats(dadosMG);
        const stTot = D.calcStats(dadosFiltrados);

        const shareBA = stTot.viagens > 0 ? (stBA.viagens / stTot.viagens) * 100 : 0;
        const shareMG = stTot.viagens > 0 ? (stMG.viagens / stTot.viagens) * 100 : 0;

        if (baShareEl) baShareEl.textContent = `${shareBA.toFixed(1)}% das viagens`;
        if (mgShareEl) mgShareEl.textContent = `${shareMG.toFixed(1)}% das viagens`;

        const buildCardBody = (st, accentClass) => `
            <div class="grid grid-cols-2 gap-3">
                <div class="bg-slate-900/70 rounded-xl p-3 border border-slate-700/40">
                    <span class="text-[10px] uppercase text-slate-400 font-bold block">Viagens</span>
                    <span class="text-xl font-black ${accentClass} font-mono">${st.viagens.toLocaleString('pt-PT')}</span>
                    <span class="text-[10px] text-slate-400 block mt-0.5">Tri: <b class="text-slate-200">${st.qtdTritrem}</b> | Bi: <b class="text-slate-200">${st.qtdBitrem}</b></span>
                </div>
                <div class="bg-slate-900/70 rounded-xl p-3 border border-slate-700/40">
                    <span class="text-[10px] uppercase text-slate-400 font-bold block">Volume Total</span>
                    <span class="text-xl font-black text-white font-mono">${st.volTotal.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} <span class="text-xs font-bold text-slate-400">m³</span></span>
                    <span class="text-[10px] text-slate-400 block mt-0.5">Caixa Média: <b class="text-slate-200">${st.medVol.toLocaleString('pt-PT', { maximumFractionDigits: 2 })} m³</b></span>
                </div>
            </div>
            <div class="grid grid-cols-3 gap-2">
                <div class="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/30">
                    <span class="text-[9px] uppercase text-slate-400 font-bold block">PBTC Médio</span>
                    <span class="text-sm font-extrabold text-cyan-300 font-mono">${st.medPbtcTon.toLocaleString('pt-PT', { maximumFractionDigits: 2 })} t</span>
                </div>
                <div class="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/30">
                    <span class="text-[9px] uppercase text-slate-400 font-bold block">Peso Líq. Total</span>
                    <span class="text-sm font-extrabold text-white font-mono">${st.pesoLiqTotalTon.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} t</span>
                </div>
                <div class="bg-slate-900/50 rounded-lg p-2.5 border border-slate-700/30">
                    <span class="text-[9px] uppercase text-slate-400 font-bold block">RPV Médio</span>
                    <span class="text-sm font-extrabold text-purple-300 font-mono">${st.medRpv.toLocaleString('pt-PT', { maximumFractionDigits: 1 })}</span>
                </div>
            </div>
            <div class="flex items-center justify-between bg-slate-900/50 rounded-lg px-3 py-2 border border-slate-700/30 text-[11px]">
                <span class="text-slate-400 font-bold uppercase">Frota Ativa: <b class="text-white font-mono ml-1">${st.cavalosAtivos}</b> <span class="text-slate-500">(${st.viagensPorCavalo.toLocaleString('pt-PT', { maximumFractionDigits: 2 })} vg/cav)</span></span>
                <span class="text-slate-400 font-bold uppercase">Raio Médio: <b class="text-emerald-400 font-mono ml-1">${st.medDistTotal.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} km</b></span>
            </div>
        `;

        baBody.innerHTML = buildCardBody(stBA, 'text-sky-400');
        mgBody.innerHTML = buildCardBody(stMG, 'text-amber-400');
        totBody.innerHTML = buildCardBody(stTot, 'text-emerald-400');
    };

    function atualizarBadgeRecorteAtivo(activeInicio, activeFim, activeM, activeD, activeQF) {
        const badge = document.getElementById('dashPeriodoAtivoBadge');
        if (!badge) return;
        let texto = '';
        if (activeInicio || activeFim) {
            const fmt = s => s ? s.split('-').reverse().join('/') : '...';
            texto = `Período: ${fmt(activeInicio)} a ${fmt(activeFim)}`;
        } else if (activeM !== 'ALL') {
            texto = `Mês: ${activeM}`;
        } else if (activeQF !== 'ALL') {
            texto = `Filtro Rápido: ${activeQF}`;
        } else if (activeD !== 'ALL') {
            texto = `Dia: ${activeD}`;
        } else {
            texto = D.state.historicoCompletoCarregado ? 'Todo o Histórico' : `Últimos ${D.JANELA_INICIAL_DIAS} dias`;
        }
        badge.textContent = texto;
        badge.classList.remove('hidden');
    }

    D.loadDashboardData = function() {
        D.aplicarLayoutPorFilial();

        const storedData = D.state.fullHistoricoData || [];
        const { filterTransportadora, filterData, filterMes, filterDataInicio, filterDataFim } = D.els;

        if (!storedData.length) {
            D.setBarraProgresso(false, 'Sem dados no período');
            if (D.isFilial6Ativa()) D.renderizarPainelFilial6([]);
            if (typeof D.renderizarTabelaComparativo === 'function') D.renderizarTabelaComparativo([]);
            return;
        }

        // Popula selects de filtro
        const allTransps = [...new Set(storedData.map(d => d.transportadora))].filter(Boolean).sort();
        const currT = filterTransportadora ? filterTransportadora.value : 'ALL';
        if (filterTransportadora) {
            filterTransportadora.innerHTML = '<option value="ALL">TODAS AS TRANSPORTADORAS</option>';
            allTransps.forEach(t => filterTransportadora.insertAdjacentHTML('beforeend', `<option value="${t}" ${t === currT ? 'selected' : ''}>${t}</option>`));
        }

        const allDates = [...new Set(storedData.map(d => d.dataDaBaseExcel))]
            .filter(d => d && d !== 'Desconhecida')
            .sort((a, b) => {
                const pA = a.split('/'); const pB = b.split('/');
                return new Date(pB[2], pB[1] - 1, pB[0]) - new Date(pA[2], pA[1] - 1, pA[0]);
            });
        const currD = filterData ? filterData.value : 'ALL';
        if (filterData) {
            filterData.innerHTML = '<option value="ALL">TODO O PERÍODO</option>';
            allDates.forEach(dt => filterData.insertAdjacentHTML('beforeend', `<option value="${dt}" ${dt === currD ? 'selected' : ''}>${dt}</option>`));
        }

        let currM = filterMes ? filterMes.value : 'ALL';
        if (!D.state.mesInicializado && filterMes) {
            currM = 'ALL';
            D.state.mesInicializado = true;
        }
        if (filterMes) {
            const mesesSet = new Set();
            storedData.forEach(d => {
                if (d.dataDaBaseExcel && d.dataDaBaseExcel !== 'Desconhecida') {
                    const p = d.dataDaBaseExcel.split('/');
                    if (p.length >= 3) {
                        let y = p[2]; if (y.length === 2) y = '20' + y;
                        mesesSet.add(`${p[1]}/${y}`);
                    }
                }
            });
            const allMeses = Array.from(mesesSet).sort((a, b) => {
                const pA = a.split('/'); const pB = b.split('/');
                return new Date(pB[1], pB[0] - 1, 1) - new Date(pA[1], pA[0] - 1, 1);
            });
            const monthNames = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

            filterMes.innerHTML = '<option value="ALL">TODOS OS MESES</option>';
            let optionExists = false;
            allMeses.forEach(mStr => {
                const p = mStr.split('/');
                const nomeMes = monthNames[parseInt(p[0], 10) - 1] + '/' + p[1].substring(2);
                if (mStr === currM) optionExists = true;
                filterMes.insertAdjacentHTML('beforeend', `<option value="${mStr}" ${mStr === currM ? 'selected' : ''}>${nomeMes}</option>`);
            });

            if (!D.state.historicoCompletoCarregado) {
                filterMes.insertAdjacentHTML('beforeend', '<option value="__LOAD_ALL__">📥 Carregar meses anteriores...</option>');
            }

            if (!optionExists && currM !== 'ALL') {
                filterMes.value = 'ALL';
                currM = 'ALL';
            } else {
                filterMes.value = currM;
            }
        }

        const activeT = filterTransportadora ? filterTransportadora.value : 'ALL';
        const activeD = filterData ? filterData.value : 'ALL';
        const activeM = filterMes ? filterMes.value : 'ALL';
        const activeInicio = filterDataInicio ? filterDataInicio.value : '';
        const activeFim = filterDataFim ? filterDataFim.value : '';
        const activeQF = D.state.activeQuickFilter;

        atualizarBadgeRecorteAtivo(activeInicio, activeFim, activeM, activeD, activeQF);

        const filteredData = storedData.filter(d => {
            const mTransp = activeT === 'ALL' || d.transportadora === activeT;
            let mData = true;

            if (activeInicio || activeFim) {
                const parsed = D.parseDateTime(d.dataDaBaseExcel, null);
                if (parsed) {
                    parsed.setHours(0, 0, 0, 0);
                    if (activeInicio) {
                        const p = activeInicio.split('-');
                        if (parsed < new Date(p[0], p[1] - 1, p[2])) mData = false;
                    }
                    if (activeFim) {
                        const p = activeFim.split('-');
                        if (parsed > new Date(p[0], p[1] - 1, p[2])) mData = false;
                    }
                } else {
                    mData = false;
                }
            } else if (activeM !== 'ALL') {
                const p = d.dataDaBaseExcel.split('/');
                if (p.length >= 3) {
                    let y = p[2]; if (y.length === 2) y = '20' + y;
                    mData = (`${p[1]}/${y}` === activeM);
                } else {
                    mData = false;
                }
            } else if (activeQF !== 'ALL') {
                const parsed = D.parseDateTime(d.dataDaBaseExcel, null);
                if (parsed) {
                    parsed.setHours(0, 0, 0, 0);
                    const hj = new Date(); hj.setHours(0, 0, 0, 0);
                    const diff = Math.round((hj - parsed) / 86400000);
                    if (activeQF === 'D-1') mData = (diff === 1);
                    else if (activeQF === 'D-2') mData = (diff === 2);
                    else if (activeQF === 'D-7') mData = (diff >= 0 && diff <= 7);
                    else if (activeQF === 'D-30') mData = (diff >= 0 && diff <= 30);
                } else {
                    mData = false;
                }
            } else {
                mData = activeD === 'ALL' || d.dataDaBaseExcel === activeD;
            }
            return mTransp && mData;
        });

        const escopoBase = D.state.historicoCompletoCarregado ? 'Histórico Completo' : `Últimos ${D.JANELA_INICIAL_DIAS}d`;

        if (filteredData.length === 0) {
            D.setBarraProgresso(false, `0 viagens (${escopoBase})`);
            renderizarEstadoVazio();
            return;
        }

        const metasGlobaisObj = D.state.metasGlobaisObj;
        const transpPropriaConfig = (metasGlobaisObj && metasGlobaisObj.transp_propria)
            ? metasGlobaisObj.transp_propria.toUpperCase()
            : 'SERRANALOG';

        const isViagemPropriaDashboard = (d) => {
            const filialId = window.currentUser ? parseInt(window.currentUser.filial_id, 10) : null;
            if (filialId === 5 || filialId === 6) return true;
            const transp = String(d.transportadora || '').trim().toUpperCase();
            return transp.includes(transpPropriaConfig) || transp === transpPropriaConfig;
        };

        let cardsData = filteredData;
        if (activeT === 'ALL') {
            cardsData = filteredData.filter(d => isViagemPropriaDashboard(d));
            if (D.isFilial6Ativa()) {
                const qBA = cardsData.filter(d => d.operacao === 'BA').length;
                const qMG = cardsData.filter(d => d.operacao === 'MG').length;
                D.setBarraProgresso(false, `${cardsData.length} vg (BA: ${qBA} | MG: ${qMG}) • ${escopoBase}`);
            } else {
                D.setBarraProgresso(false, `Próprias: ${cardsData.length} / Geral: ${filteredData.length} • ${escopoBase}`);
            }
        } else {
            D.setBarraProgresso(false, `${filteredData.length} viagens • ${escopoBase}`);
        }

        renderizarKpisComMetas(cardsData, filteredData, { activeInicio, activeFim, activeM, activeD, activeQF });

        if (typeof D.renderizarTabelaComparativo === 'function') D.renderizarTabelaComparativo(filteredData);
        if (typeof D.renderizarGraficosDashboard === 'function') D.renderizarGraficosDashboard(cardsData, filteredData);
    };

    function renderizarEstadoVazio() {
        const tv = document.getElementById('totalViagens');
        if (tv) { tv.innerText = '0'; tv.className = 'text-3xl font-extrabold text-white m-0 transition-all'; }

        const mt = document.getElementById('metaViagensText');
        if (mt) {
            mt.innerHTML = `
                <div class="flex items-center justify-between w-full">
                    <div class="flex items-center gap-1.5">
                        <span class="text-slate-500 font-bold text-[10px] uppercase tracking-widest">DM Real:</span>
                        <span class="text-slate-400 font-extrabold text-[11px]">0.0%</span>
                        <span class="text-white text-[10px] font-medium">(0/0)</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <span class="text-slate-500 font-bold text-[10px] uppercase tracking-widest">Meta:</span>
                        <span class="text-slate-400 font-extrabold text-[12px]">0</span>
                    </div>
                </div>
            `;
            mt.classList.remove('hidden');
            mt.className = 'mt-auto pt-3 border-t border-slate-700/50 w-full block';
        }

        const setTxt = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
        setTxt('totalPesoLiq', '<span class="text-white">0 t</span>');
        setTxt('mediaRPV', '0');
        setTxt('mediaDistancia', '0 km');
        setTxt('mediaAsfalto', '0');
        setTxt('mediaTerra', '0');

        const elMediaVol = document.getElementById('mediaVolumeViagem');
        if (elMediaVol) {
            elMediaVol.className = 'text-3xl font-extrabold text-white m-0 transition-all';
            elMediaVol.innerText = '0 m³';
        }
        const elTotalVol = document.getElementById('totalVolumeReal');
        if (elTotalVol) {
            elTotalVol.className = 'text-3xl font-extrabold text-white m-0 transition-all';
            elTotalVol.innerText = '0 m³';
        }

        if (D.isFilial6Ativa()) {
            D.renderizarPainelFilial6([]);
        } else {
            D.atualizarElementoTempo('cicloMedio', 0, D.state.metasGlobaisObj?.meta_ciclo || 0);
            D.atualizarElementoTempo('filaCampo', 0, D.state.metasGlobaisObj?.meta_fila_campo || 0);
            D.atualizarElementoTempo('tempoCarregamento', 0, D.state.metasGlobaisObj?.meta_carga || 0);
            D.atualizarElementoTempo('filaFabrica', 0, D.state.metasGlobaisObj?.meta_fila_fabrica || 0);
        }

        if (typeof D.renderizarTabelaComparativo === 'function') D.renderizarTabelaComparativo([]);
        if (typeof D.destruirGraficosDashboard === 'function') D.destruirGraficosDashboard();
    }

    function renderizarKpisComMetas(cardsData, filteredData, filtros) {
        const { activeInicio, activeFim, activeM, activeD, activeQF } = filtros;
        const { metasGlobaisObj, configGruasObj, metasPeriodoObj, osParaMeta, frotasParaMeta, fullHistoricoData } = D.state;
        const totalViagens = cardsData.length;

        let diasConsideradosCalc = 1;
        let dataInicioCalc = new Date(); dataInicioCalc.setHours(0, 0, 0, 0);
        let dataFimCalc = new Date(); dataFimCalc.setHours(23, 59, 59, 999);
        const hjCalc = new Date(); hjCalc.setHours(0, 0, 0, 0);

        if (activeInicio || activeFim) {
            if (activeInicio) { const p = activeInicio.split('-'); dataInicioCalc = new Date(p[0], p[1] - 1, p[2], 0, 0, 0); }
            if (activeFim) { const p = activeFim.split('-'); dataFimCalc = new Date(p[0], p[1] - 1, p[2], 23, 59, 59, 999); }
            diasConsideradosCalc = Math.max(1, Math.ceil((dataFimCalc - dataInicioCalc) / 86400000));
        } else if (activeM !== 'ALL') {
            const p = activeM.split('/');
            let ano = parseInt(p[1], 10); if (ano < 100) ano += 2000;
            const mes = parseInt(p[0], 10) - 1;
            dataInicioCalc = new Date(ano, mes, 1, 0, 0, 0);
            dataFimCalc = new Date(ano, mes + 1, 0, 23, 59, 59, 999);
            if (dataInicioCalc.getFullYear() === hjCalc.getFullYear() && dataInicioCalc.getMonth() === hjCalc.getMonth()) {
                dataFimCalc = new Date(); dataFimCalc.setDate(hjCalc.getDate() - 1); dataFimCalc.setHours(23, 59, 59, 999);
            }
            diasConsideradosCalc = Math.max(1, Math.ceil((dataFimCalc - dataInicioCalc) / 86400000));
        } else if (activeQF !== 'ALL') {
            if (activeQF === 'D-1') { dataInicioCalc.setDate(hjCalc.getDate() - 1); dataFimCalc = new Date(dataInicioCalc); dataFimCalc.setHours(23, 59, 59, 999); diasConsideradosCalc = 1; }
            else if (activeQF === 'D-2') { dataInicioCalc.setDate(hjCalc.getDate() - 2); dataFimCalc = new Date(dataInicioCalc); dataFimCalc.setHours(23, 59, 59, 999); diasConsideradosCalc = 1; }
            else if (activeQF === 'D-7') { dataInicioCalc.setDate(hjCalc.getDate() - 7); dataFimCalc = new Date(hjCalc); dataFimCalc.setDate(hjCalc.getDate() - 1); dataFimCalc.setHours(23, 59, 59, 999); diasConsideradosCalc = 7; }
            else if (activeQF === 'D-30') { dataInicioCalc.setDate(hjCalc.getDate() - 30); dataFimCalc = new Date(hjCalc); dataFimCalc.setDate(hjCalc.getDate() - 1); dataFimCalc.setHours(23, 59, 59, 999); diasConsideradosCalc = 30; }
        } else if (activeD !== 'ALL') {
            const parsed = D.parseDateTime(activeD, null);
            if (parsed) { dataInicioCalc = new Date(parsed); dataFimCalc = new Date(parsed); dataFimCalc.setHours(23, 59, 59, 999); diasConsideradosCalc = 1; }
        } else {
            const datasSort = filteredData.map(d => D.parseDateTime(d.dataDaBaseExcel, null)).filter(Boolean).sort((a, b) => a - b);
            if (datasSort.length > 0) {
                dataInicioCalc = datasSort[0];
                dataFimCalc = datasSort[datasSort.length - 1];
                dataFimCalc.setHours(23, 59, 59, 999);
                diasConsideradosCalc = Math.max(1, Math.ceil((dataFimCalc - dataInicioCalc) / 86400000));
            }
        }

        // DM Operacional Real e Meta Dinâmica por Frente
        const inicioPeriodo = new Date(dataInicioCalc); inicioPeriodo.setHours(0, 0, 0, 0);
        const fimDia = new Date(inicioPeriodo); fimDia.setDate(fimDia.getDate() + 1);
        const agora = new Date();
        const fimParaCalculo = (inicioPeriodo.toDateString() === agora.toDateString()) ? agora : fimDia;
        const msTotalPeriodo = Math.max(1, fimParaCalculo.getTime() - inicioPeriodo.getTime());

        const normalizarPlacaChave = pl => String(pl || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        const gruasAtivasMeta = (configGruasObj || []).filter(cf => cf.ativo !== false);

        const identificarFrenteDaViagem = (d) => {
            if (gruasAtivasMeta.length === 0) return 'GERAL';
            const fEncontrada = gruasAtivasMeta.find(cf => {
                const codigos = (cf.codigos || '').split(',').map(c => c.trim().toUpperCase().replace(/\s+/g, '')).filter(Boolean);
                if (codigos.length > 0 && D.checkLoaderDynamic(d, codigos)) return true;
                const nomeF = String(cf.frente || '').trim().toUpperCase();
                return nomeF !== '' && (String(d.frente || '').trim().toUpperCase() === nomeF || String(d.regional || '').trim().toUpperCase() === nomeF);
            });
            return fEncontrada ? fEncontrada.frente : 'GERAL';
        };

        const contagemFrentesPorPlaca = new Map();
        const contagemViagensPorFrentePeriodo = new Map();
        cardsData.forEach(d => {
            const pNorm = normalizarPlacaChave(d.placa);
            if (!pNorm || pNorm === 'DESCONHECIDA') return;
            const frenteViagem = identificarFrenteDaViagem(d);
            if (frenteViagem === 'GERAL') return;

            if (!contagemFrentesPorPlaca.has(pNorm)) contagemFrentesPorPlaca.set(pNorm, new Map());
            const mapF = contagemFrentesPorPlaca.get(pNorm);
            mapF.set(frenteViagem, (mapF.get(frenteViagem) || 0) + 1);
            contagemViagensPorFrentePeriodo.set(frenteViagem, (contagemViagensPorFrentePeriodo.get(frenteViagem) || 0) + 1);
        });

        const mapaPlacasRodaram = new Map();
        contagemFrentesPorPlaca.forEach((mapF, pNorm) => {
            let melhor = 'GERAL', maxQ = 0;
            mapF.forEach((qtd, nome) => { if (qtd > maxQ) { maxQ = qtd; melhor = nome; } });
            mapaPlacasRodaram.set(pNorm, melhor);
        });

        const mapaHistoricoFrentePlaca = new Map();
        for (let i = 0; i < fullHistoricoData.length; i++) {
            const d = fullHistoricoData[i];
            const pNorm = normalizarPlacaChave(d.placa);
            if (!pNorm || pNorm === 'DESCONHECIDA' || mapaPlacasRodaram.has(pNorm) || mapaHistoricoFrentePlaca.has(pNorm)) continue;
            const fHist = identificarFrenteDaViagem(d);
            if (fHist !== 'GERAL') mapaHistoricoFrentePlaca.set(pNorm, fHist);
        }

        const frotasAtivas = (frotasParaMeta || []).filter(f => f.status === 'Ativo' && f.categoria && f.categoria.toUpperCase() === 'TRITREM');
        const carrosParaCalculo = frotasAtivas.length > 0
            ? frotasAtivas
            : Array.from(mapaPlacasRodaram.keys()).map(placa => ({ cavalo: placa, data_inicial: '2026-04-01' }));

        const totalCarros = carrosParaCalculo.length;
        let metaTotalViagens = 0;
        let somaDispNoDiaMs = 0;
        let totalMsExistenciaPeriodo = 0;

        const getMetaFrenteData = (nomeFrente, dataIniRef, dataFimRef) => {
            const isMetaNoPeriodo = (m) => {
                if (!m || !m.data_inicial) return false;
                const dIni = new Date(String(m.data_inicial).split('T')[0] + 'T00:00:00');
                const dFim = m.data_final
                    ? new Date(String(m.data_final).split('T')[0] + 'T23:59:59')
                    : new Date(2099, 11, 31, 23, 59, 59);
                return dIni <= dataFimRef && dFim >= dataIniRef;
            };

            const buscarMetaExataFrente = (fNome) => {
                let fId = null;
                if (configGruasObj && fNome && fNome !== 'GERAL') {
                    const f = configGruasObj.find(x => x.frente && x.frente.trim().toUpperCase() === fNome.trim().toUpperCase());
                    if (f) fId = f.id;
                }
                if (fId !== null && metasPeriodoObj && metasPeriodoObj.length > 0) {
                    const metasF = metasPeriodoObj
                        .filter(m => String(m.frente_id) === String(fId) && isMetaNoPeriodo(m))
                        .sort((a, b) => String(b.data_inicial || '').localeCompare(String(a.data_inicial || '')));
                    for (const m of metasF) {
                        const val = parseFloat(String(m.meta_viagens || '0').replace(',', '.'));
                        if (val > 0) return val;
                    }
                }
                return null;
            };

            let metaValor = buscarMetaExataFrente(nomeFrente);
            if ((metaValor === null || metaValor === 0) && contagemViagensPorFrentePeriodo.size > 0) {
                let somaPond = 0, pesoTot = 0;
                contagemViagensPorFrentePeriodo.forEach((qtdV, fNome) => {
                    const mF = buscarMetaExataFrente(fNome);
                    if (mF && mF > 0) { somaPond += (mF * qtdV); pesoTot += qtdV; }
                });
                if (pesoTot > 0) metaValor = somaPond / pesoTot;
            }
            if ((metaValor === null || metaValor === 0) && metasGlobaisObj && metasGlobaisObj.v_prog) {
                metaValor = parseFloat(String(metasGlobaisObj.v_prog).replace(',', '.'));
            }
            if ((metaValor === null || metaValor === 0) && metasPeriodoObj && metasPeriodoObj.length > 0) {
                const metasAt = metasPeriodoObj
                    .filter(m => isMetaNoPeriodo(m))
                    .map(m => parseFloat(String(m.meta_viagens || '0').replace(',', '.')))
                    .filter(v => v > 0);
                if (metasAt.length > 0) metaValor = metasAt.reduce((a, v) => a + v, 0) / metasAt.length;
            }
            return metaValor || 0;
        };

        carrosParaCalculo.forEach(frota => {
            const placa = (frota.cavalo || frota.placa || '').trim().toUpperCase();
            if (!placa) return;

            const dtEntradaVeiculo = new Date((frota.data_inicial || '2026-04-01') + 'T00:00:00');
            const overlapDispInicio = dtEntradaVeiculo > inicioPeriodo ? dtEntradaVeiculo : inicioPeriodo;
            let msExistenciaVeiculo = 0;

            if (overlapDispInicio < fimParaCalculo) {
                msExistenciaVeiculo = fimParaCalculo - overlapDispInicio;
                totalMsExistenciaPeriodo += msExistenciaVeiculo;
            }

            let manutencaoCavalo = 0;
            const placaFmt = placa.replace(/-/g, '');
            (osParaMeta || []).forEach(os => {
                if (os.inativa === 1 || os.inativa === '1' || os.inativa === true) return;
                const status = os.status ? os.status.trim().toUpperCase() : '';
                if (status === 'CANCELADA' || status === 'AGENDADA' || os.tipo === 'Cavalo Disponível S/ Carreta') return;

                const placaOS = (os.placa || os.placa_cavalo || os.veiculo || os.cavalo || '').trim().toUpperCase().replace(/-/g, '');
                if (placaOS !== placaFmt) return;

                const dtAbertura = os.data_abertura ? D.tratarFusoDB(os.data_abertura) : null;
                if (!dtAbertura) return;
                const dtConclusaoOS = os.data_conclusao ? D.tratarFusoDB(os.data_conclusao) : agora;

                const inicioValido = dtAbertura > dtEntradaVeiculo ? dtAbertura : dtEntradaVeiculo;
                const startOv = Math.max(inicioValido.getTime(), inicioPeriodo.getTime());
                const endOv = Math.min(dtConclusaoOS.getTime(), fimParaCalculo.getTime());
                if (startOv < endOv) manutencaoCavalo += (endOv - startOv);
            });

            const dispNoDiaMs = Math.max(0, msExistenciaVeiculo - manutencaoCavalo);
            somaDispNoDiaMs += dispNoDiaMs;

            const fatorDisp = Math.min(1, dispNoDiaMs / msTotalPeriodo);
            const placaNorm = normalizarPlacaChave(placa);
            const f = mapaPlacasRodaram.get(placaNorm) || mapaHistoricoFrentePlaca.get(placaNorm) || 'GERAL';
            metaTotalViagens += (getMetaFrenteData(f, inicioPeriodo, dataFimCalc) * fatorDisp * diasConsideradosCalc);
        });

        metaTotalViagens = Math.round(metaTotalViagens);
        const percentDM = Math.min(100, totalMsExistenciaPeriodo > 0 ? (somaDispNoDiaMs / totalMsExistenciaPeriodo) * 100 : 0);
        const corDm = percentDM >= 90 ? 'text-emerald-400' : (percentDM >= 80 ? 'text-amber-400' : 'text-rose-400');
        const atingiuMeta = totalViagens >= metaTotalViagens;
        const mediaVeiculosDispStr = Math.round(totalMsExistenciaPeriodo > 0 ? (somaDispNoDiaMs / msTotalPeriodo) : 0).toString();

        const elTotalViagens = document.getElementById('totalViagens');
        if (elTotalViagens) {
            elTotalViagens.className = metaTotalViagens > 0
                ? `text-3xl font-extrabold ${atingiuMeta ? 'text-emerald-400' : 'text-rose-500'} m-0 transition-all drop-shadow-md`
                : 'text-3xl font-extrabold text-white m-0 transition-all';
            elTotalViagens.innerText = totalViagens.toLocaleString('pt-PT');
        }

        const elMetaTexto = document.getElementById('metaViagensText');
        if (elMetaTexto) {
            elMetaTexto.innerHTML = `
                <div class="flex items-center justify-between w-full">
                    <div class="flex items-center gap-1.5" title="Disponibilidade Mecânica Real e Frota Disponível">
                        <span class="text-slate-500 font-bold text-[10px] uppercase tracking-widest">DM Real:</span>
                        <span class="${corDm} font-extrabold text-[11px]">${percentDM.toFixed(1)}%</span>
                        <span class="text-white text-[10px] font-medium">(${mediaVeiculosDispStr}/${totalCarros})</span>
                    </div>
                    <div class="flex items-center gap-1.5" title="Meta Dinâmica no Período">
                        <span class="text-slate-500 font-bold text-[10px] uppercase tracking-widest">Meta:</span>
                        <span class="${atingiuMeta ? 'text-emerald-400' : 'text-rose-500'} font-extrabold text-[12px]">${metaTotalViagens}</span>
                    </div>
                </div>
            `;
            elMetaTexto.classList.remove('hidden');
            elMetaTexto.className = 'mt-auto pt-3 border-t border-slate-700/50 w-full block';
        }

        // RPV & PBTC
        const stCards = D.calcStats(cardsData);
        const mediaPBTC = stCards.medPbtcTon;
        const mediaRPV = stCards.medRpv;
        const reqPbtc = (mediaRPV <= 700 && mediaRPV > 0) ? 71.0 : ((mediaRPV > 700 && mediaRPV < 800) ? 73.0 : 74.0);
        const slaAtendido = mediaPBTC >= reqPbtc;

        const elRpv = document.getElementById('mediaRPV');
        if (elRpv) {
            const rpvStr = mediaRPV > 0 ? mediaRPV.toLocaleString('pt-PT', { maximumFractionDigits: 2 }) : '0';
            const pSub = elRpv.parentElement.nextElementSibling;
            if (mediaRPV > 0) {
                elRpv.className = `text-3xl font-extrabold ${slaAtendido ? 'text-emerald-400' : 'text-rose-500'} m-0 transition-all drop-shadow-md`;
                elRpv.innerHTML = `${rpvStr} <i class="fas ${slaAtendido ? 'fa-check-circle' : 'fa-exclamation-circle'} text-[20px] ml-2"></i>`;
                if (pSub) {
                    pSub.innerText = slaAtendido ? `SLA OK (Alvo PBTC: ${reqPbtc}t)` : `SLA PENDENTE (Falta PBTC: ${reqPbtc}t)`;
                    pSub.className = `mt-auto pt-3 border-t border-slate-700/50 text-[10px] font-bold ${slaAtendido ? 'text-emerald-500' : 'text-rose-500'} uppercase tracking-widest`;
                }
            } else {
                elRpv.className = 'text-3xl font-extrabold text-white m-0 transition-all';
                elRpv.innerText = '0';
                if (pSub) {
                    pSub.innerText = 'kg / m³';
                    pSub.className = 'mt-auto pt-3 border-t border-slate-700/50 text-[10px] font-bold text-slate-500 uppercase tracking-widest';
                }
            }
        }

        let pbtcCor = 'text-white', pbtcIcone = '';
        if (mediaPBTC > 0) {
            if (mediaPBTC < reqPbtc) { pbtcCor = 'text-rose-500'; pbtcIcone = `<i class="fas fa-exclamation-circle text-rose-500 text-sm ml-2"></i>`; }
            else if (mediaPBTC <= 77.7) { pbtcCor = 'text-emerald-400'; pbtcIcone = `<i class="fas fa-check-circle text-emerald-400 text-sm ml-2"></i>`; }
            else { pbtcCor = 'text-amber-500'; pbtcIcone = `<i class="fas fa-exclamation-triangle text-amber-500 text-sm ml-2"></i>`; }
        }
        const elPbtc = document.getElementById('totalPesoLiq');
        if (elPbtc) elPbtc.innerHTML = `<span class="${pbtcCor}">${mediaPBTC.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} t</span>${pbtcIcone}`;

        // Caixa Média & Volume Total
        const metaCaixaFinal = (metasGlobaisObj && metasGlobaisObj.cx_prog) ? parseFloat(metasGlobaisObj.cx_prog) : 0;
        const metaVolumeCalculada = (metasGlobaisObj && metasGlobaisObj.vol_prog > 0) ? (metasGlobaisObj.vol_prog * diasConsideradosCalc) : 0;

        const elMediaVol = document.getElementById('mediaVolumeViagem');
        if (elMediaVol) {
            const subMedia = elMediaVol.parentElement.nextElementSibling;
            if (metaCaixaFinal > 0) {
                const ok = stCards.medVol >= metaCaixaFinal;
                elMediaVol.className = `text-3xl font-extrabold ${ok ? 'text-emerald-400' : 'text-rose-500'} m-0 transition-all drop-shadow-md`;
                elMediaVol.innerHTML = `${stCards.medVol.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} m³ <i class="fas ${ok ? 'fa-check-circle' : 'fa-exclamation-circle'} text-[20px] ml-2"></i>`;
                if (subMedia) {
                    subMedia.innerText = `Meta: ${metaCaixaFinal} m³`;
                    subMedia.className = `mt-auto pt-3 border-t border-slate-700/50 text-[10px] font-bold ${ok ? 'text-emerald-500' : 'text-rose-500'} uppercase tracking-widest`;
                }
            } else {
                elMediaVol.className = 'text-3xl font-extrabold text-white m-0 transition-all';
                elMediaVol.innerText = stCards.medVol.toLocaleString('pt-PT', { maximumFractionDigits: 1 }) + ' m³';
                if (subMedia) {
                    subMedia.innerText = 'Caixa de Carga';
                    subMedia.className = 'mt-auto pt-3 border-t border-slate-700/50 text-[10px] font-bold text-slate-500 uppercase tracking-widest';
                }
            }
        }

        const elTotalVol = document.getElementById('totalVolumeReal');
        if (elTotalVol) {
            const subTotal = elTotalVol.parentElement.nextElementSibling;
            if (metaVolumeCalculada > 0) {
                const ok = stCards.volTotal >= metaVolumeCalculada;
                elTotalVol.className = `text-3xl font-extrabold ${ok ? 'text-emerald-400' : 'text-rose-500'} m-0 transition-all drop-shadow-md`;
                elTotalVol.innerHTML = `${stCards.volTotal.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} m³ <i class="fas ${ok ? 'fa-check-circle' : 'fa-exclamation-circle'} text-[20px] ml-2"></i>`;
                if (subTotal) {
                    subTotal.innerHTML = `Meta: <b class="${ok ? 'text-emerald-400' : 'text-rose-500'}">${metaVolumeCalculada.toLocaleString('pt-PT')} m³</b>`;
                    subTotal.className = `mt-auto pt-3 border-t border-slate-700/50 text-[10px] font-bold ${ok ? 'text-emerald-500' : 'text-rose-500'} uppercase tracking-widest`;
                }
            } else {
                elTotalVol.className = 'text-3xl font-extrabold text-white m-0 transition-all';
                elTotalVol.innerText = stCards.volTotal.toLocaleString('pt-PT', { maximumFractionDigits: 1 }) + ' m³';
                if (subTotal) {
                    subTotal.innerText = 'Acumulado Período';
                    subTotal.className = 'mt-auto pt-3 border-t border-slate-700/50 text-[10px] font-bold text-slate-500 uppercase tracking-widest';
                }
            }
        }

        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };
        setTxt('mediaDistancia', stCards.medDistTotal.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' km');
        setTxt('mediaAsfalto', stCards.medAsfalto.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
        setTxt('mediaTerra', stCards.medTerra.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

        if (D.isFilial6Ativa()) {
            D.renderizarPainelFilial6(cardsData);
        } else {
            D.atualizarElementoTempo('cicloMedio', stCards.medCiclo, metasGlobaisObj?.meta_ciclo || 0);
            D.atualizarElementoTempo('filaCampo', stCards.medFilaCpo, metasGlobaisObj?.meta_fila_campo || 0);
            D.atualizarElementoTempo('tempoCarregamento', stCards.medCarreg, metasGlobaisObj?.meta_carga || 0);
            D.atualizarElementoTempo('filaFabrica', stCards.medFilaFab, metasGlobaisObj?.meta_fila_fabrica || 0);
        }
    }
})(window.DashAnalitico);