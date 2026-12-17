// ==================== modules/logistica/comboio_abastecimento/comboio_abastecimento.js ====================

const COMBOIO_OFFLINE_KEY = 'sgc_comboio_fila_offline_v1';
const COMBOIO_CACHE_AUX_KEY = 'sgc_comboio_cache_aux_v1';
const COMBOIO_CACHE_REG_KEY = 'sgc_comboio_cache_reg_v1';

window._chartComboioGruas = null;

window.comboioState = {
    registros: [],
    frotasGrua: [],
    frotasLeve: [],
    operadores: [],
    comboistas: [],
    todosColaboradores: [],
    sincronizando: false,
    painelGruasAberto: true
};

// Regras de normalidade (usadas tanto nos alertas da tabela/cards quanto no bloqueio do formulário)
window.REGRAS_COMBOIO = {
    GRUA: {
        horasMin: 0.1,
        horasMax: 60,
        litrosMin: 10,
        litrosMax: 500,
        consumoMin: 5,   // L/h
        consumoMax: 25,  // L/h
        metaMedia: 13    // Meta visual (< 13 verde, >= 13 vermelho)
    },
    FROTA_LEVE: {
        kmMin: 1,
        kmMax: 1500,
        litrosMin: 2,
        litrosMax: 150,
        consumoMin: 3,   // km/L
        consumoMax: 25   // km/L
    }
};

// Normaliza o código da grua para evitar duplicidade no painel (ex: "GSR0003 - GSR0003" e "GSR003" -> "GSR0003")
window.normalizarChaveGruaComboio = function(equipamento) {
    let txt = String(equipamento || 'NÃO IDENTIFICADA').trim().toUpperCase();
    if (txt.includes(' - ')) {
        txt = txt.split(' - ')[0].trim();
    }
    txt = txt.replace(/\s+/g, '');
    const match = txt.match(/^([A-Z]+?)0*(\d+)$/);
    if (match) {
        const prefixo = match[1];
        const numero = match[2].padStart(4, '0');
        return `${prefixo}${numero}`;
    }
    return txt;
};

window.aplicarFiltroMesComboio = function() {
    const inpMes = document.getElementById('filtroComboioMes');
    const inpIni = document.getElementById('filtroComboioDataIni');
    const inpFim = document.getElementById('filtroComboioDataFim');
    if (!inpMes) return;

    const val = inpMes.value; // Formato YYYY-MM
    if (!val) {
        if (inpIni) inpIni.value = '';
        if (inpFim) inpFim.value = '';
        window.carregarAbastecimentosComboio();
        return;
    }

    const [anoStr, mesStr] = val.split('-');
    const ano = parseInt(anoStr, 10);
    const mes = parseInt(mesStr, 10);
    if (!ano || !mes) return;

    const ultimoDia = new Date(ano, mes, 0).getDate();
    if (inpIni) inpIni.value = `${ano}-${String(mes).padStart(2, '0')}-01`;
    if (inpFim) inpFim.value = `${ano}-${String(mes).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`;

    window.carregarAbastecimentosComboio();
};

window.aoAlterarDataManualComboio = function() {
    const inpMes = document.getElementById('filtroComboioMes');
    if (inpMes) inpMes.value = '';
    window.carregarAbastecimentosComboio();
};

window.aplicarAtalhoPeriodoComboio = function(tipo) {
    const inpMes = document.getElementById('filtroComboioMes');
    const inpIni = document.getElementById('filtroComboioDataIni');
    const inpFim = document.getElementById('filtroComboioDataFim');
    const hoje = new Date();
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    if (tipo === 'hoje') {
        const hojeStr = fmt(hoje);
        if (inpMes) inpMes.value = '';
        if (inpIni) inpIni.value = hojeStr;
        if (inpFim) inpFim.value = hojeStr;
    } else if (tipo === 'mes_atual') {
        const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
        const fimMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
        if (inpMes) inpMes.value = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
        if (inpIni) inpIni.value = fmt(inicioMes);
        if (inpFim) inpFim.value = fmt(fimMes);
    } else if (tipo === 'tudo') {
        if (inpMes) inpMes.value = '';
        if (inpIni) inpIni.value = '';
        if (inpFim) inpFim.value = '';
    }

    window.carregarAbastecimentosComboio();
};

window.lerFilaOfflineComboio = function() {
    try {
        const raw = localStorage.getItem(COMBOIO_OFFLINE_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
    } catch (_) {
        return [];
    }
};

window.salvarFilaOfflineComboio = function(fila) {
    try {
        localStorage.setItem(COMBOIO_OFFLINE_KEY, JSON.stringify(fila || []));
    } catch (e) {
        console.warn('[Comboio Offline] Erro ao gravar fila local:', e.message);
    }
    window.atualizarIndicadorOfflineComboio();
};

window.enfileirarOfflineComboio = function(payload, editId = null) {
    const fila = window.lerFilaOfflineComboio();
    const item = {
        ...payload,
        _editId: editId || null,
        _offline: true,
        _offlineId: editId ? `OFF-EDIT-${editId}` : `OFF-${payload.inspection_id}`,
        _salvoEm: new Date().toISOString()
    };

    const idxExistente = fila.findIndex(x =>
        (editId && String(x._editId) === String(editId)) ||
        (x.inspection_id && x.inspection_id === payload.inspection_id)
    );

    if (idxExistente >= 0) fila[idxExistente] = item;
    else fila.unshift(item);

    window.salvarFilaOfflineComboio(fila);
    return item;
};

window.atualizarIndicadorOfflineComboio = function() {
    const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    const fila = window.lerFilaOfflineComboio();
    const qtd = fila.length;

    const badge = document.getElementById('badgeConexaoComboio');
    if (badge) {
        if (online) {
            badge.className = 'px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
            badge.innerHTML = '<i class="fas fa-wifi mr-1"></i> Online';
        } else {
            badge.className = 'px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/50 animate-pulse';
            badge.innerHTML = '<i class="fas fa-wifi-slash mr-1"></i> Offline';
        }
    }

    const avisoForm = document.getElementById('avisoModoOfflineForm');
    if (avisoForm) avisoForm.classList.toggle('hidden', online);

    const banner = document.getElementById('bannerFilaOfflineComboio');
    const txtBanner = document.getElementById('txtBannerOfflineComboio');
    const btnDesk = document.getElementById('btnSincronizarComboioDesktop');
    const qtdDesk = document.getElementById('qtdPendentesOfflineDesktop');

    if (qtd > 0) {
        if (banner) banner.classList.remove('hidden');
        if (txtBanner) txtBanner.textContent = `${qtd} lançamento(s) salvo(s) no aparelho aguardando envio ao servidor.`;
        if (btnDesk) btnDesk.classList.remove('hidden');
        if (qtdDesk) qtdDesk.textContent = qtd;
    } else {
        if (banner) banner.classList.add('hidden');
        if (btnDesk) btnDesk.classList.add('hidden');
    }
};

window.sincronizarFilaOfflineComboio = async function(silencioso = false) {
    if (window.comboioState.sincronizando) return;
    const fila = window.lerFilaOfflineComboio();
    if (!fila.length) {
        window.atualizarIndicadorOfflineComboio();
        return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!silencioso) {
            Swal.fire('Sem Internet', 'O aparelho ainda está sem conexão. Os registros continuam salvos com segurança no celular.', 'info');
        }
        window.atualizarIndicadorOfflineComboio();
        return;
    }

    const client = window.getComboioDB();
    if (!client) return;

    window.comboioState.sincronizando = true;
    const restantes = [];
    let enviados = 0;

    try {
        for (const item of fila) {
            const editId = item._editId;
            const registroLimpo = { ...item };
            delete registroLimpo._editId;
            delete registroLimpo._offline;
            delete registroLimpo._offlineId;
            delete registroLimpo._salvoEm;
            delete registroLimpo._anomalias;

            try {
                const res = editId
                    ? await client.from('logistica_abastecimentos_comboio').update(registroLimpo).eq('id', editId)
                    : await client.from('logistica_abastecimentos_comboio').upsert([registroLimpo], { onConflict: 'inspection_id' });

                if (res.error) throw res.error;
                enviados++;
            } catch (errItem) {
                console.warn('[Comboio Sync] Registro mantido na fila:', errItem.message);
                restantes.push(item);
            }
        }

        window.salvarFilaOfflineComboio(restantes);
        if (enviados > 0) {
            await window.carregarAbastecimentosComboio();
            if (!silencioso && typeof Swal !== 'undefined') {
                Swal.fire({
                    icon: 'success',
                    title: 'Sincronizado!',
                    text: `${enviados} abastecimento(s) enviado(s) ao servidor.`,
                    timer: 1800,
                    showConfirmButton: false,
                    background: '#1e293b',
                    color: '#f8fafc'
                });
            }
        }
    } finally {
        window.comboioState.sincronizando = false;
        window.atualizarIndicadorOfflineComboio();
    }
};

// Escuta retorno da rede no Android/Navegador
if (!window._comboioOnlineListenerRegistrado) {
    window._comboioOnlineListenerRegistrado = true;
    window.addEventListener('online', () => {
        window.atualizarIndicadorOfflineComboio();
        window.sincronizarFilaOfflineComboio(true);
    });
    window.addEventListener('offline', () => {
        window.atualizarIndicadorOfflineComboio();
    });
    window.addEventListener('resize', () => {
        if (window._chartComboioGruas) window._chartComboioGruas.resize();
    });
}

window.toggleFiltrosMobileComboio = function() {
    const bloco = document.getElementById('blocoFiltrosComboio');
    if (!bloco) return;
    bloco.classList.toggle('hidden');
    bloco.classList.toggle('flex');
};

window.togglePainelGruasComboio = function() {
    window.comboioState.painelGruasAberto = !window.comboioState.painelGruasAberto;
    const conteudo = document.getElementById('conteudoPainelGruasComboio');
    const icone = document.getElementById('iconeTogglePainelGruas');
    const txt = document.getElementById('txtTogglePainelGruas');

    if (conteudo) conteudo.classList.toggle('hidden', !window.comboioState.painelGruasAberto);
    if (icone) icone.className = window.comboioState.painelGruasAberto ? 'fas fa-chevron-up' : 'fas fa-chevron-down';
    if (txt) txt.textContent = window.comboioState.painelGruasAberto ? 'Recolher' : 'Expandir';

    if (window.comboioState.painelGruasAberto && window._chartComboioGruas) {
        setTimeout(() => window._chartComboioGruas.resize(), 100);
    }
};

window.filtrarPorGruaPainelComboio = function(equipamento) {
    const inpBusca = document.getElementById('filtroComboioBusca');
    const selCat = document.getElementById('filtroComboioCategoria');
    if (!inpBusca) return;

    const atual = window.normalizarChaveGruaComboio(inpBusca.value);
    const alvo = window.normalizarChaveGruaComboio(equipamento);

    if (inpBusca.value.trim() && atual === alvo) {
        inpBusca.value = '';
        if (selCat && selCat.value === 'GRUA') selCat.value = 'TODOS';
    } else {
        inpBusca.value = alvo;
        if (selCat) selCat.value = 'GRUA';
    }

    window.renderizarTabelaComboio();
};

window.renderizarPainelGruasComboio = function() {
    const kpiContainer = document.getElementById('kpiContainerGruasComboio');
    const chartContainer = document.getElementById('graficoConsumoGruasComboio');
    const infoPeriodo = document.getElementById('infoPeriodoPainelGruasComboio');
    const infoGrafico = document.getElementById('infoGraficoGruasComboio');
    if (!kpiContainer) return;

    const dataIni = document.getElementById('filtroComboioDataIni')?.value;
    const dataFim = document.getElementById('filtroComboioDataFim')?.value;
    const fmtBr = (iso) => {
        if (!iso) return '';
        const [y, m, d] = iso.split('-');
        return `${d}/${m}/${y}`;
    };

    const regGruas = (window.comboioState.registros || []).filter(r => r.categoria === 'GRUA');
    const periodoTxt = (dataIni && dataFim)
        ? `(${fmtBr(dataIni)} a ${fmtBr(dataFim)} • ${regGruas.length} registros)`
        : (dataIni
            ? `(A partir de ${fmtBr(dataIni)} • ${regGruas.length} registros)`
            : (dataFim
                ? `(Até ${fmtBr(dataFim)} • ${regGruas.length} registros)`
                : `(Todo o Período • ${regGruas.length} registros)`));

    if (infoPeriodo) infoPeriodo.textContent = periodoTxt;
    if (infoGrafico) infoGrafico.textContent = periodoTxt;

    if (!regGruas.length) {
        kpiContainer.innerHTML = '<div style="color:#94a3b8; font-size:0.9rem;">Sem abastecimentos de grua no período selecionado.</div>';
        if (window._chartComboioGruas) window._chartComboioGruas.clear();
        return;
    }

    const buscaRaw = (document.getElementById('filtroComboioBusca')?.value || '').trim();
    const buscaAtual = buscaRaw ? window.normalizarChaveGruaComboio(buscaRaw) : '';
    const horasMax = window.REGRAS_COMBOIO.GRUA.horasMax;
    const metaMedia = window.REGRAS_COMBOIO.GRUA.metaMedia || 13;

    const mapaGruas = {};
    let totalLtsGlobal = 0;
    let totalLtsValidosGlobal = 0;
    let totalHorasGlobal = 0;

    regGruas.forEach(r => {
        const nome = window.normalizarChaveGruaComboio(r.equipamento);
        if (!mapaGruas[nome]) {
            mapaGruas[nome] = { nome, ltsTotal: 0, ltsValidos: 0, horas: 0, count: 0 };
        }

        const litros = Number(r.litros_abastecidos) || 0;
        const horas = Number(r.horas_total) || 0;

        mapaGruas[nome].ltsTotal += litros;
        mapaGruas[nome].count += 1;
        totalLtsGlobal += litros;

        if (horas > 0 && horas <= horasMax && litros > 0) {
            mapaGruas[nome].ltsValidos += litros;
            mapaGruas[nome].horas += horas;
            totalLtsValidosGlobal += litros;
            totalHorasGlobal += horas;
        }
    });

    const rankingMaquinas = Object.values(mapaGruas)
        .map(m => ({
            nome: m.nome,
            lts: m.ltsTotal,
            horas: m.horas,
            media: m.horas > 0 ? (m.ltsValidos / m.horas) : 0
        }))
        .sort((a, b) => {
            if (a.media === 0 && b.media === 0) return a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true });
            if (a.media === 0) return 1;
            if (b.media === 0) return -1;
            return a.media - b.media;
        });

    const mediaGlobalNum = totalHorasGlobal > 0 ? (totalLtsValidosGlobal / totalHorasGlobal) : 0;
    const mediaGlobal = mediaGlobalNum.toFixed(2);

    let corGlobal = '#fff';
    let iconeGlobal = '';
    let borderCorGlobal = 'rgba(255,255,255,0.2)';

    if (mediaGlobalNum > 0) {
        if (mediaGlobalNum < metaMedia) {
            corGlobal = '#10b981';
            borderCorGlobal = '#10b981';
            iconeGlobal = `<i class="fas fa-check-circle" style="color: #10b981; font-size: 1.5rem; margin-left: 10px;" title="Dentro da Meta (< ${metaMedia} LTS/H)"></i>`;
        } else {
            corGlobal = '#ef4444';
            borderCorGlobal = '#ef4444';
            iconeGlobal = `<i class="fas fa-times-circle" style="color: #ef4444; font-size: 1.5rem; margin-left: 10px;" title="Fora da Meta (>= ${metaMedia} LTS/H)"></i>`;
        }
    }

    let htmlKpi = `
        <div style="background: linear-gradient(135deg, rgba(16,185,129,0.1), rgba(16,185,129,0.02)); padding: 18px; border-radius: 10px; border-left: 4px solid ${borderCorGlobal}; border-top: 1px solid rgba(16,185,129,0.2); border-bottom: 1px solid rgba(16,185,129,0.2); border-right: 1px solid rgba(16,185,129,0.2); text-align: center; display: flex; flex-direction: column; justify-content: center;">
            <div style="color: #94a3b8; font-size: 0.85rem; font-weight: 700; text-transform: uppercase; letter-spacing: 1px;">Média Global (Todas)</div>
            <div style="color: ${corGlobal}; font-size: 2rem; font-weight: 800; margin: 10px 0; display: flex; justify-content: center; align-items: center;">
                ${mediaGlobal} <span style="font-size:0.95rem; color:#94a3b8; font-weight:600; margin-left: 5px;">LTS/H</span> ${iconeGlobal}
            </div>
            <div style="font-size: 0.82rem; color: #ffffff; font-weight: 600; background: rgba(0,0,0,0.3); padding: 6px 10px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.1); width: fit-content; margin: 0 auto;">
                ${totalLtsGlobal.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} L totais / ${totalHorasGlobal.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} H totais
            </div>
        </div>
    `;

    rankingMaquinas.forEach((maqData, index) => {
        const mediaMaqNum = maqData.media;
        const mediaMaq = mediaMaqNum.toFixed(2);
        const posicao = index + 1;
        const selecionada = buscaAtual === maqData.nome;
        const equipSafe = maqData.nome.replace(/'/g, "\\'");

        let corValor = '#fff';
        let iconeStatus = '';

        if (mediaMaqNum > 0) {
            if (mediaMaqNum < metaMedia) {
                corValor = '#10b981';
                iconeStatus = `<i class="fas fa-check-circle" style="color: #10b981; font-size: 1.2rem; margin-left: 8px;" title="Dentro da Meta (< ${metaMedia} LTS/H)"></i>`;
            } else {
                corValor = '#ef4444';
                iconeStatus = `<i class="fas fa-times-circle" style="color: #ef4444; font-size: 1.2rem; margin-left: 8px;" title="Fora da Meta (>= ${metaMedia} LTS/H)"></i>`;
            }
        }

        const borderStyle = selecionada
            ? '1px solid #10b981; box-shadow: 0 0 0 1px rgba(16,185,129,0.5); background: rgba(16,185,129,0.08);'
            : '1px solid rgba(255,255,255,0.08); background: rgba(255,255,255,0.02);';

        htmlKpi += `
            <div onclick="window.filtrarPorGruaPainelComboio('${equipSafe}')" title="Clique para filtrar esta grua na lista"
                style="${borderStyle} padding: 15px; border-radius: 10px; text-align: center; position: relative; cursor: pointer; transition: transform 0.15s ease;">
                <div style="position: absolute; top: 10px; right: 10px; background: rgba(255,255,255,0.1); width: 24px; height: 24px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 0.75rem; font-weight: bold; color: #94a3b8;">${posicao}º</div>

                <div style="color: #38bdf8; font-size: 0.95rem; font-weight: 700; margin-bottom: 10px; text-align: left; padding-right: 28px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${maqData.nome}</div>

                <div style="color: ${corValor}; font-size: 1.6rem; font-weight: 700; margin-bottom: 10px; display: flex; justify-content: center; align-items: center;">
                    ${mediaMaq} <span style="font-size:0.8rem; color:#94a3b8; margin-left:4px;">LTS/H</span> ${iconeStatus}
                </div>
                <div style="font-size: 0.82rem; color: #ffffff; background: rgba(0,0,0,0.4); padding: 6px; border-radius: 6px; font-weight: 600; border: 1px solid rgba(255,255,255,0.1);">
                    ${maqData.lts.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} L / ${maqData.horas.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} H
                </div>
            </div>
        `;
    });

    kpiContainer.innerHTML = htmlKpi;

    // Renderização do Gráfico Comparativo (ECharts)
    if (chartContainer && typeof echarts !== 'undefined') {
        if (window._chartComboioGruas) window._chartComboioGruas.dispose();
        window._chartComboioGruas = echarts.init(chartContainer);

        const categorias = rankingMaquinas.map(m => m.nome);
        const arrayLts = rankingMaquinas.map(m => Number(m.lts.toFixed(1)));
        const arrayLtsH = rankingMaquinas.map(m => Number(m.media.toFixed(2)));

        const option = {
            backgroundColor: 'transparent',
            tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
            legend: { data: ['Volume Total (LTS)', 'Média (LTS / H)'], textStyle: { color: '#e2e8f0' }, bottom: 0 },
            grid: { left: '3%', right: '3%', bottom: '12%', top: '16%', containLabel: true },
            xAxis: [{ type: 'category', data: categorias, axisLabel: { color: '#94a3b8', interval: 0, rotate: 15 }, axisPointer: { type: 'shadow' } }],
            yAxis: [
                { type: 'value', name: 'Litros (L)', nameTextStyle: { color: '#94a3b8' }, axisLabel: { color: '#94a3b8' }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } } },
                { type: 'value', name: 'Média LTS/H', nameTextStyle: { color: '#94a3b8' }, axisLabel: { color: '#94a3b8' }, splitLine: { show: false }, min: function(value) { return Math.max(0, Math.floor(value.min - 2)); } }
            ],
            series: [
                {
                    name: 'Volume Total (LTS)', type: 'bar', yAxisIndex: 0, barWidth: '40%',
                    itemStyle: {
                        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                            { offset: 0, color: '#3b82f6' }, { offset: 1, color: '#1d4ed8' }
                        ]),
                        borderRadius: [4, 4, 0, 0]
                    },
                    data: arrayLts
                },
                {
                    name: 'Média (LTS / H)', type: 'line', yAxisIndex: 1, symbolSize: 8,
                    itemStyle: { color: '#10b981' },
                    lineStyle: { width: 3, shadowColor: 'rgba(16,185,129,0.4)', shadowBlur: 10 },
                    label: { show: true, position: 'top', color: '#10b981', formatter: '{c}', fontWeight: 'bold', backgroundColor: 'rgba(0,0,0,0.6)', padding: [4, 6], borderRadius: 4 },
                    data: arrayLtsH
                }
            ]
        };

        window._chartComboioGruas.setOption(option);
    }
};

window.analisarAnomaliaComboio = function(r) {
    const erros = [];
    const cat = r.categoria || 'GRUA';
    const litros = Number(r.litros_abastecidos);

    if (cat === 'GRUA') {
        const reg = window.REGRAS_COMBOIO.GRUA;
        const hIni = Number(r.horimetro_inicial);
        const hFim = Number(r.horimetro_final);
        const horas = Number(r.horas_total);
        const ltsH = Number(r.litros_por_hora);

        if (!isNaN(hIni) && !isNaN(hFim) && hFim <= hIni) {
            erros.push(`Horímetro Final (${hFim}) menor ou igual ao Inicial (${hIni})`);
        } else if (horas > reg.horasMax) {
            erros.push(`Horas trabalhadas muito altas (${horas.toFixed(1)}h > ${reg.horasMax}h)`);
        }

        if (isNaN(litros) || litros < reg.litrosMin || litros > reg.litrosMax) {
            erros.push(`Volume fora do padrão (${isNaN(litros) ? 0 : litros.toFixed(1)}L — esperado ${reg.litrosMin}L a ${reg.litrosMax}L)`);
        }

        if (horas > 0 && litros > 0) {
            const cons = !isNaN(ltsH) && ltsH > 0 ? ltsH : (litros / horas);
            if (cons < reg.consumoMin || cons > reg.consumoMax) {
                erros.push(`Consumo incomum (${cons.toFixed(2)} L/h — esperado ${reg.consumoMin} a ${reg.consumoMax} L/h)`);
            }
        }
    } else {
        const reg = window.REGRAS_COMBOIO.FROTA_LEVE;
        const kmIni = Number(r.hodometro_inicial);
        const kmFim = Number(r.hodometro_final);
        const kmRod = Number(r.km_rodado);
        const kmL = Number(r.km_por_litro);

        if (!isNaN(kmIni) && !isNaN(kmFim) && kmFim <= kmIni) {
            erros.push(`Km Final (${kmFim}) menor ou igual ao Inicial (${kmIni})`);
        } else if (kmRod > reg.kmMax) {
            erros.push(`Km rodado muito alto (${kmRod.toFixed(0)} km > ${reg.kmMax} km)`);
        }

        if (isNaN(litros) || litros < reg.litrosMin || litros > reg.litrosMax) {
            erros.push(`Volume fora do padrão (${isNaN(litros) ? 0 : litros.toFixed(1)}L — esperado ${reg.litrosMin}L a ${reg.litrosMax}L)`);
        }

        if (kmRod > 0 && litros > 0) {
            const cons = !isNaN(kmL) && kmL > 0 ? kmL : (kmRod / litros);
            if (cons < reg.consumoMin || cons > reg.consumoMax) {
                erros.push(`Consumo incomum (${cons.toFixed(2)} km/L — esperado ${reg.consumoMin} a ${reg.consumoMax} km/L)`);
            }
        }
    }

    return erros;
};

window.getComboioDB = function() {
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof db !== 'undefined' && db.supabase) return db.supabase;
    if (typeof supabaseClient !== 'undefined') return supabaseClient;
    if (window._supabase) return window._supabase;
    return null;
};

window.normalizarTextoComboio = function(txt) {
    return String(txt || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
};

window.initComboioAbastecimento = async function() {
    const hoje = new Date();
    const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const inpMes = document.getElementById('filtroComboioMes');
    const inpIni = document.getElementById('filtroComboioDataIni');
    const inpFim = document.getElementById('filtroComboioDataFim');
    if (inpMes && !inpMes.value && !inpIni?.value && !inpFim?.value) {
        inpMes.value = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
    }
    if (inpIni && !inpIni.value) inpIni.value = fmt(inicioMes);
    if (inpFim && !inpFim.value) inpFim.value = fmt(hoje);

    window.atualizarIndicadorOfflineComboio();
    await window.sincronizarFilaOfflineComboio(true);

    await Promise.all([
        window.carregarListasAuxiliaresComboio(),
        window.carregarAbastecimentosComboio()
    ]);
};

window.carregarListasAuxiliaresComboio = async function() {
    const filialId = (typeof currentUser !== 'undefined' && currentUser && currentUser.filial_id && currentUser.filial_id !== 'CENTRAL')
        ? currentUser.filial_id : null;

    // Restaura cache local imediatamente para funcionar 100% offline
    try {
        const cached = JSON.parse(localStorage.getItem(COMBOIO_CACHE_AUX_KEY) || 'null');
        if (cached) {
            window.comboioState.frotasGrua = cached.frotasGrua || [];
            window.comboioState.frotasLeve = cached.frotasLeve || [];
            window.comboioState.operadores = cached.operadores || [];
            window.comboioState.comboistas = cached.comboistas || [];
            window.comboioState.todosColaboradores = cached.todosColaboradores || [];
        }
    } catch (_) {}

    const client = window.getComboioDB();
    if (!client || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;

    // 1. Carregar Frotas Ativas de frotas_documentos
    try {
        let frotas = [];
        if (typeof db !== 'undefined' && typeof db.getFrotasDocumentos === 'function') {
            frotas = (await db.getFrotasDocumentos()) || [];
        } else {
            let qFrota = client.from('frotas_documentos').select('*');
            if (filialId) qFrota = qFrota.eq('filial_id', filialId);
            const { data } = await qFrota;
            frotas = data || [];
        }

        const ativos = frotas.filter(v => {
            if (filialId && String(v.filial_id) !== String(filialId)) return false;
            if (v.ativo === false) return false;
            if (v.data_fim || v.ultimo_dia_trabalho) return false;
            const sit = (v.status_situacao || '').toUpperCase().trim();
            return sit !== 'INATIVO' && sit !== 'TRANSFERIDO' && sit !== 'DESMOBILIZADO';
        });

        const formatarItem = (v) => {
            const ident = (v.apelido || v.numero_go || '').trim().toUpperCase();
            const placa = (v.placa || '').trim().toUpperCase();
            const modelo = (v.marca_modelo || '').trim();

            const partesVal = [];
            if (ident) partesVal.push(ident);
            if (placa && placa !== ident) partesVal.push(placa);
            const value = partesVal.join(' - ');

            const partesLabel = [...partesVal];
            if (modelo) partesLabel.push(modelo);
            return { value, label: partesLabel.join(' - ') || value };
        };

        window.comboioState.frotasGrua = ativos
            .filter(v => (v.tipo_veiculo || '').toUpperCase().trim() === 'GRUA')
            .map(formatarItem)
            .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { numeric: true }));

        window.comboioState.frotasLeve = ativos
            .filter(v => {
                const tipo = (v.tipo_veiculo || '').toUpperCase().trim();
                return tipo === 'FROTA LEVE' || tipo === 'COMBOIO';
            })
            .map(formatarItem)
            .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { numeric: true }));
    } catch (e) {
        console.warn('[Comboio] Aviso ao carregar frotas:', e.message);
    }

    // 2. Carregar Colaboradores Ativos via db.getColaboradores()
    try {
        let colabs = [];
        if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
            colabs = (await db.getColaboradores()) || [];
        } else {
            let q = client.from('colaboradores').select('nome, funcao, status, filial_id');
            if (filialId) q = q.eq('filial_id', filialId);
            const { data } = await q;
            colabs = data || [];
        }

        const ativosRH = colabs.filter(c => {
            if (!c.nome) return false;
            if (filialId && c.filial_id && String(c.filial_id) !== String(filialId)) return false;
            const st = window.normalizarTextoComboio(c.status || 'ativo');
            return st !== 'inativo' && st !== 'desligado' && st !== 'demitido';
        });

        const mapUnicoOrdenado = (lista) => {
            const vistos = new Set();
            return lista
                .filter(c => {
                    const k = window.normalizarTextoComboio(c.nome);
                    if (vistos.has(k)) return false;
                    vistos.add(k);
                    return true;
                })
                .map(c => ({ nome: c.nome.trim(), funcao: (c.funcao || '').trim() }))
                .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        };

        window.comboioState.operadores = mapUnicoOrdenado(
            ativosRH.filter(c => window.normalizarTextoComboio(c.funcao).includes('operador'))
        );

        window.comboioState.comboistas = mapUnicoOrdenado(
            ativosRH.filter(c => {
                const f = window.normalizarTextoComboio(c.funcao);
                return f.includes('comboio') || f.includes('comboista') || f.includes('lubrificador');
            })
        );

        window.comboioState.todosColaboradores = mapUnicoOrdenado(ativosRH);
    } catch (e) {
        console.warn('[Comboio] Aviso ao carregar colaboradores do RH:', e.message);
    }

    // Atualiza cache local para uso offline futuro
    try {
        localStorage.setItem(COMBOIO_CACHE_AUX_KEY, JSON.stringify({
            frotasGrua: window.comboioState.frotasGrua,
            frotasLeve: window.comboioState.frotasLeve,
            operadores: window.comboioState.operadores,
            comboistas: window.comboioState.comboistas,
            todosColaboradores: window.comboioState.todosColaboradores
        }));
    } catch (_) {}
};

window.carregarAbastecimentosComboio = async function() {
    window.atualizarIndicadorOfflineComboio();
    const filaOffline = window.lerFilaOfflineComboio().map((item, idx) => ({
        ...item,
        id: item._offlineId || `offline-${idx}`,
        _anomalias: window.analisarAnomaliaComboio(item)
    }));

    const client = window.getComboioDB();
    const dataIni = document.getElementById('filtroComboioDataIni')?.value;
    const dataFim = document.getElementById('filtroComboioDataFim')?.value;

    let remotos = [];
    let erroRemoto = null;

    if (client && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        let query = client
            .from('logistica_abastecimentos_comboio')
            .select('*')
            .order('data_hora', { ascending: false });

        if (typeof currentUser !== 'undefined' && currentUser && currentUser.filial_id && currentUser.filial_id !== 'CENTRAL') {
            query = query.eq('filial_id', currentUser.filial_id);
        }
        if (dataIni) query = query.gte('data_hora', `${dataIni}T00:00:00`);
        if (dataFim) query = query.lte('data_hora', `${dataFim}T23:59:59`);

        const { data, error } = await query;
        if (error) {
            erroRemoto = error.message;
        } else {
            remotos = (data || []).map(r => ({
                ...r,
                _anomalias: window.analisarAnomaliaComboio(r)
            }));
            try {
                localStorage.setItem(COMBOIO_CACHE_REG_KEY, JSON.stringify(remotos));
            } catch (_) {}
        }
    } else {
        try {
            remotos = JSON.parse(localStorage.getItem(COMBOIO_CACHE_REG_KEY) || '[]');
        } catch (_) {
            remotos = [];
        }
    }

    if (erroRemoto && !remotos.length && !filaOffline.length) {
        const tbody = document.getElementById('tabelaComboioBody');
        const mobileList = document.getElementById('listaComboioMobile');
        if (tbody) tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-red-400">Erro ao carregar dados: ${erroRemoto}</td></tr>`;
        if (mobileList) mobileList.innerHTML = `<div class="p-6 text-center text-red-400 bg-slate-800/60 rounded-2xl border border-red-500/40">Erro ao carregar dados: ${erroRemoto}</div>`;
        return;
    }

    // Mescla pendentes offline no topo com os registros do servidor
    const idsOffline = new Set(filaOffline.map(x => x.inspection_id));
    const combinados = [...filaOffline, ...remotos.filter(r => !idsOffline.has(r.inspection_id))];
    combinados.sort((a, b) => new Date(b.data_hora || 0) - new Date(a.data_hora || 0));

    window.comboioState.registros = combinados;
    window.renderizarTabelaComboio();
};

window.filtrarApenasAnomaliasComboio = function() {
    const sel = document.getElementById('filtroComboioStatus');
    if (!sel) return;
    sel.value = sel.value === 'ANOMALIA' ? 'TODOS' : 'ANOMALIA';
    window.renderizarTabelaComboio();
};

window.getRegistrosFiltradosComboio = function() {
    const busca = (document.getElementById('filtroComboioBusca')?.value || '').toLowerCase().trim();
    const buscaNormGrua = busca ? window.normalizarChaveGruaComboio(busca) : '';
    const cat = document.getElementById('filtroComboioCategoria')?.value || 'TODOS';
    const st = document.getElementById('filtroComboioStatus')?.value || 'TODOS';

    return window.comboioState.registros.filter(r => {
        if (cat !== 'TODOS' && r.categoria !== cat) return false;
        const temAnomalia = (r._anomalias || []).length > 0;
        const isOffline = Boolean(r._offline);
        if (st === 'ANOMALIA' && !temAnomalia) return false;
        if (st === 'OFFLINE' && !isOffline) return false;
        if (st === 'NORMAL' && (temAnomalia || isOffline)) return false;
        if (!busca) return true;
        return (
            (r.inspection_id || '').toLowerCase().includes(busca) ||
            (r.equipamento || '').toLowerCase().includes(busca) ||
            (r.categoria === 'GRUA' && window.normalizarChaveGruaComboio(r.equipamento) === buscaNormGrua) ||
            (r.operador || '').toLowerCase().includes(busca) ||
            (r.comboista || '').toLowerCase().includes(busca)
        );
    });
};

window.renderizarTabelaComboio = function() {
    const tbody = document.getElementById('tabelaComboioBody');
    const mobileList = document.getElementById('listaComboioMobile');

    window.renderizarPainelGruasComboio();

    const lista = window.getRegistrosFiltradosComboio();
    window.atualizarKPIsComboio(lista);

    if (!lista.length) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="8" class="p-8 text-center text-slate-400">Nenhum abastecimento encontrado para os filtros selecionados.</td></tr>`;
        if (mobileList) mobileList.innerHTML = `<div class="p-8 text-center text-slate-400 bg-slate-800/60 rounded-2xl border border-slate-700/60">Nenhum abastecimento encontrado.</div>`;
        return;
    }

    const num = (v, dec = 1) => (v !== null && v !== undefined && v !== '') ? Number(v).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : '-';

    // 1. RENDERIZAÇÃO DESKTOP (TABELA)
    if (tbody) {
        tbody.innerHTML = lista.map(r => {
            const isGrua = r.categoria === 'GRUA';
            const anomalias = r._anomalias || [];
            const temAnomalia = anomalias.length > 0;
            const isOffline = Boolean(r._offline);

            const badgeCat = isGrua
                ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">GRUA</span>`
                : `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">LEVE</span>`;

            const dt = r.data_hora ? new Date(r.data_hora) : null;
            const dataStr = dt ? dt.toLocaleDateString('pt-BR') : '-';
            const horaStr = dt ? dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';

            const colHorimetro = isGrua
                ? `<div class="text-slate-300 font-mono">${num(r.horimetro_inicial, 1)} <span class="text-slate-500">→</span> ${num(r.horimetro_final, 1)}</div>
                   <div class="text-[11px] font-bold ${Number(r.horas_total) <= 0 ? 'text-red-400' : 'text-amber-300'}">${num(r.horas_total, 2)} h</div>`
                : `<span class="text-slate-500">-</span>`;

            const colHodometro = `<div class="text-slate-300 font-mono">${num(r.hodometro_inicial, 1)} <span class="text-slate-500">→</span> ${num(r.hodometro_final, 1)}</div>`
                + (!isGrua ? `<div class="text-[11px] font-bold text-blue-300">${num(r.km_rodado, 1)} km</div>` : '');

            const consumoTxt = isGrua
                ? `<span class="text-[11px] font-bold ${temAnomalia ? 'text-red-400' : 'text-amber-400'}">${num(r.litros_por_hora, 2)} L/h</span>`
                : `<span class="text-[11px] font-bold ${temAnomalia ? 'text-red-400' : 'text-blue-400'}">${num(r.km_por_litro, 2)} km/L</span>`;

            let statusHtml = '';
            if (isOffline) {
                statusHtml = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/50 whitespace-nowrap">
                    <i class="fas fa-cloud-upload-alt mr-1"></i>Pendente Offline
                </span>`;
            } else if (temAnomalia) {
                statusHtml = `<div class="inline-flex flex-col items-center gap-1" title="${anomalias.join(' | ').replace(/"/g, '&quot;')}">
                     <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-500/40 whitespace-nowrap">
                         <i class="fas fa-exclamation-triangle mr-1"></i>Anomalia
                     </span>
                     <span class="text-[10px] text-red-300/90 max-w-[160px] truncate">${anomalias[0]}</span>
                   </div>`;
            } else {
                statusHtml = `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                     <i class="fas fa-check mr-1"></i>Normal
                   </span>`;
            }

            const btnMapa = (r.latitude && r.longitude)
                ? `<a href="https://www.google.com/maps?q=${r.latitude},${r.longitude}" target="_blank" title="Abrir no Google Maps (${r.localizacao_texto || ''})" class="p-1.5 rounded-lg bg-slate-700 hover:bg-emerald-600 text-emerald-300 hover:text-white transition"><i class="fas fa-map-marker-alt text-xs"></i></a>`
                : '';

            const acoesHtml = isOffline
                ? `<button onclick="window.sincronizarFilaOfflineComboio(false)" title="Enviar agora" class="p-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white transition cursor-pointer"><i class="fas fa-sync-alt text-xs"></i></button>
                   <button onclick="window.excluirOfflineComboio('${r.inspection_id}')" title="Remover pendente" class="p-1.5 rounded-lg bg-slate-700 hover:bg-red-600 text-slate-200 transition cursor-pointer"><i class="fas fa-trash text-xs"></i></button>`
                : `${btnMapa}
                   <button onclick="window.editarAbastecimentoComboio(${r.id})" title="Editar" class="p-1.5 rounded-lg bg-slate-700 hover:bg-blue-600 text-slate-200 transition cursor-pointer"><i class="fas fa-edit text-xs"></i></button>
                   <button onclick="window.excluirAbastecimentoComboio(${r.id}, '${r.inspection_id}')" title="Excluir" class="p-1.5 rounded-lg bg-slate-700 hover:bg-red-600 text-slate-200 transition cursor-pointer"><i class="fas fa-trash text-xs"></i></button>`;

            return `
                <tr class="${isOffline ? 'bg-amber-950/20 border-l-2 border-l-amber-400' : (temAnomalia ? 'bg-red-950/25 hover:bg-red-950/40 border-l-2 border-l-red-500' : 'hover:bg-slate-700/40')} transition">
                    <td class="p-3">
                        <div class="flex items-center gap-1.5">
                            ${badgeCat}
                            <span class="font-bold text-white">${r.equipamento}</span>
                        </div>
                        <div class="font-mono text-[11px] text-emerald-400/90 mt-0.5">${r.inspection_id}</div>
                    </td>
                    <td class="p-3 whitespace-nowrap">
                        <div class="text-slate-200 font-semibold">${dataStr}</div>
                        <div class="text-[11px] text-slate-400">${horaStr}</div>
                    </td>
                    <td class="p-3 whitespace-nowrap">${colHorimetro}</td>
                    <td class="p-3 whitespace-nowrap">${colHodometro}</td>
                    <td class="p-3 text-right whitespace-nowrap">
                        <div class="font-extrabold text-emerald-400 text-sm">${num(r.litros_abastecidos, 1)} L</div>
                        <div>${consumoTxt}</div>
                    </td>
                    <td class="p-3 max-w-[200px]">
                        <div class="text-slate-100 font-semibold truncate" title="Operador/Motorista: ${r.operador || '-'}">
                            <i class="fas fa-user text-slate-400 mr-1 text-[10px]"></i>${r.operador || '-'}
                        </div>
                        <div class="text-[11px] text-slate-400 truncate mt-0.5" title="Comboista: ${r.comboista || '-'}">
                            <i class="fas fa-gas-pump text-emerald-400/70 mr-1 text-[10px]"></i>${r.comboista || '-'}
                        </div>
                    </td>
                    <td class="p-3 text-center">${statusHtml}</td>
                    <td class="p-3 text-center whitespace-nowrap">
                        <div class="flex items-center justify-center gap-1">${acoesHtml}</div>
                    </td>
                </tr>
            `;
        }).join('');
    }

    // 2. RENDERIZAÇÃO MOBILE (CARDS ANDROID)
    if (mobileList) {
        mobileList.innerHTML = lista.map(r => {
            const isGrua = r.categoria === 'GRUA';
            const anomalias = r._anomalias || [];
            const temAnomalia = anomalias.length > 0;
            const isOffline = Boolean(r._offline);

            const badgeCat = isGrua
                ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">GRUA</span>`
                : `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">FROTA LEVE</span>`;

            const badgeOffline = isOffline
                ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/50"><i class="fas fa-cloud-upload-alt mr-1"></i>OFFLINE</span>`
                : '';

            const dt = r.data_hora ? new Date(r.data_hora).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '-';
            const consumoLabel = isGrua ? `${num(r.litros_por_hora, 2)} L/h` : `${num(r.km_por_litro, 2)} km/L`;

            const alertaCard = temAnomalia
                ? `<div class="bg-red-500/15 border border-red-500/40 rounded-xl px-3 py-2 text-xs text-red-200 flex items-start gap-2">
                       <i class="fas fa-exclamation-triangle text-red-400 mt-0.5 shrink-0"></i>
                       <div><strong class="text-red-300">Anomalia:</strong> ${anomalias.join(' • ')}</div>
                   </div>`
                : '';

            const blocoMedicao = isGrua
                ? `<div class="grid grid-cols-2 gap-2 bg-slate-900/70 rounded-xl p-2.5 text-xs">
                       <div>
                           <div class="text-[10px] text-slate-400 uppercase font-semibold">Horímetro (${num(r.horas_total, 1)}h)</div>
                           <div class="font-mono text-slate-200 font-semibold">${num(r.horimetro_inicial, 1)} → ${num(r.horimetro_final, 1)}</div>
                       </div>
                       <div>
                           <div class="text-[10px] text-slate-400 uppercase font-semibold">Hodômetro Bomba</div>
                           <div class="font-mono text-slate-200 font-semibold">${num(r.hodometro_inicial, 1)} → ${num(r.hodometro_final, 1)}</div>
                       </div>
                   </div>`
                : `<div class="bg-slate-900/70 rounded-xl p-2.5 text-xs flex items-center justify-between">
                       <div>
                           <div class="text-[10px] text-slate-400 uppercase font-semibold">Km Inicial → Final</div>
                           <div class="font-mono text-slate-200 font-semibold">${num(r.hodometro_inicial, 1)} → ${num(r.hodometro_final, 1)}</div>
                       </div>
                       <div class="text-right">
                           <div class="text-[10px] text-slate-400 uppercase font-semibold">Rodado</div>
                           <div class="font-bold text-blue-300">${num(r.km_rodado, 1)} km</div>
                       </div>
                   </div>`;

            const btnMapaMobile = (!isOffline && r.latitude && r.longitude)
                ? `<a href="https://www.google.com/maps?q=${r.latitude},${r.longitude}" target="_blank" class="flex-1 py-2 rounded-xl bg-slate-700/80 active:bg-emerald-600 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5">
                       <i class="fas fa-map-marker-alt"></i> Mapa
                   </a>`
                : '';

            const acoesMobile = isOffline
                ? `<button onclick="window.sincronizarFilaOfflineComboio(false)" class="flex-1 py-2 rounded-xl bg-amber-600 active:bg-amber-500 text-white text-xs font-bold flex items-center justify-center gap-1.5">
                       <i class="fas fa-sync-alt"></i> Enviar Agora
                   </button>
                   <button onclick="window.excluirOfflineComboio('${r.inspection_id}')" class="py-2 px-3.5 rounded-xl bg-slate-700/80 active:bg-red-600 text-red-300 text-xs font-bold flex items-center justify-center">
                       <i class="fas fa-trash"></i>
                   </button>`
                : `${btnMapaMobile}
                   <button onclick="window.editarAbastecimentoComboio(${r.id})" class="flex-1 py-2 rounded-xl bg-slate-700/80 active:bg-blue-600 text-blue-300 text-xs font-bold flex items-center justify-center gap-1.5">
                       <i class="fas fa-edit"></i> Editar
                   </button>
                   <button onclick="window.excluirAbastecimentoComboio(${r.id}, '${r.inspection_id}')" class="py-2 px-3.5 rounded-xl bg-slate-700/80 active:bg-red-600 text-red-300 text-xs font-bold flex items-center justify-center">
                       <i class="fas fa-trash"></i>
                   </button>`;

            return `
                <div class="bg-slate-800/85 border ${isOffline ? 'border-amber-500/60' : (temAnomalia ? 'border-red-500/60' : 'border-slate-700/80')} rounded-2xl p-3.5 space-y-2.5 shadow-md">
                    <div class="flex items-start justify-between gap-2">
                        <div>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                ${badgeCat}
                                ${badgeOffline}
                                <span class="text-base font-extrabold text-white">${r.equipamento}</span>
                            </div>
                            <div class="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2">
                                <span class="font-mono text-emerald-400">${r.inspection_id}</span>
                                <span>•</span>
                                <span>${dt}</span>
                            </div>
                        </div>
                        <div class="text-right shrink-0">
                            <div class="text-lg font-extrabold text-emerald-400 leading-none">${num(r.litros_abastecidos, 1)} L</div>
                            <div class="text-xs font-bold mt-1 ${temAnomalia ? 'text-red-400' : (isGrua ? 'text-amber-400' : 'text-blue-400')}">${consumoLabel}</div>
                        </div>
                    </div>

                    ${alertaCard}
                    ${blocoMedicao}

                    <div class="text-xs text-slate-300 space-y-1 px-0.5">
                        <div class="truncate"><i class="fas fa-user text-slate-400 w-4"></i> <span class="text-slate-400">${isGrua ? 'Operador:' : 'Motorista:'}</span> <strong class="text-slate-100">${r.operador || '-'}</strong></div>
                        <div class="truncate"><i class="fas fa-gas-pump text-emerald-400/80 w-4"></i> <span class="text-slate-400">Comboista:</span> <strong class="text-slate-200">${r.comboista || '-'}</strong></div>
                    </div>

                    <div class="flex items-center gap-2 pt-1.5 border-t border-slate-700/60">${acoesMobile}</div>
                </div>
            `;
        }).join('');
    }
};

window.excluirOfflineComboio = function(inspectionId) {
    const fila = window.lerFilaOfflineComboio().filter(x => x.inspection_id !== inspectionId);
    window.salvarFilaOfflineComboio(fila);
    window.carregarAbastecimentosComboio();
};

window.atualizarKPIsComboio = function(lista) {
    const totalLitros = lista.reduce((acc, r) => acc + (Number(r.litros_abastecidos) || 0), 0);
    const totalAnomalias = lista.filter(r => (r._anomalias || []).length > 0).length;

    const gruasValidas = lista.filter(r => r.categoria === 'GRUA' && Number(r.horas_total) > 0 && Number(r.horas_total) <= 60);
    const litrosGrua = gruasValidas.reduce((acc, r) => acc + (Number(r.litros_abastecidos) || 0), 0);
    const horasGrua = gruasValidas.reduce((acc, r) => acc + (Number(r.horas_total) || 0), 0);
    const mediaGrua = horasGrua > 0 ? (litrosGrua / horasGrua) : 0;

    const levesValidas = lista.filter(r => r.categoria === 'FROTA_LEVE' && Number(r.km_rodado) > 0 && Number(r.km_rodado) <= 1500);
    const litrosLeve = levesValidas.reduce((acc, r) => acc + (Number(r.litros_abastecidos) || 0), 0);
    const kmLeve = levesValidas.reduce((acc, r) => acc + (Number(r.km_rodado) || 0), 0);
    const mediaLeve = litrosLeve > 0 ? (kmLeve / litrosLeve) : 0;

    document.getElementById('kpiComboioLitros').textContent = `${totalLitros.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} L`;
    document.getElementById('kpiComboioQtd').textContent = `${lista.length} lançamento(s)`;
    document.getElementById('kpiComboioMediaGrua').textContent = `${mediaGrua.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L/h`;
    document.getElementById('kpiComboioHorasGrua').textContent = `${horasGrua.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h válidas`;
    document.getElementById('kpiComboioMediaLeve').textContent = `${mediaLeve.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km/L`;
    document.getElementById('kpiComboioKmLeve').textContent = `${kmLeve.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} km rodados`;
    document.getElementById('kpiComboioAnomalias').textContent = totalAnomalias;

    if (lista.length > 0) {
        const ult = lista[0];
        document.getElementById('kpiComboioUltimo').textContent = `${ult.equipamento} (${Number(ult.litros_abastecidos).toFixed(0)}L)`;
        document.getElementById('kpiComboioUltimoHora').textContent = new Date(ult.data_hora).toLocaleString('pt-BR');
    } else {
        document.getElementById('kpiComboioUltimo').textContent = '--';
        document.getElementById('kpiComboioUltimoHora').textContent = 'Sem registros';
    }
};

window.excluirAbastecimentoComboio = async function(id, inspectionId) {
    const confirm = await Swal.fire({
        title: 'Excluir lançamento?',
        text: `Deseja remover o registro ${inspectionId}?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        cancelButtonText: 'Cancelar',
        confirmButtonText: 'Sim, excluir',
        background: '#1e293b',
        color: '#f8fafc'
    });
    if (!confirm.isConfirmed) return;

    const client = window.getComboioDB();
    const { error } = await client.from('logistica_abastecimentos_comboio').delete().eq('id', id);
    if (error) {
        Swal.fire('Erro', error.message, 'error');
        return;
    }
    await window.carregarAbastecimentosComboio();
};

window.exportarComboioExcel = function() {
    const lista = window.getRegistrosFiltradosComboio();
    if (!lista.length) {
        Swal.fire('Atenção', 'Não há dados para exportar.', 'info');
        return;
    }
    const linhas = lista.map(r => ({
        'Inspection ID': r.inspection_id,
        'CATEGORIA': r.categoria === 'GRUA' ? 'GRUA' : 'FROTA LEVE',
        'GRUA / VEÍCULO': r.equipamento,
        'DATA/HORA': r.data_hora ? new Date(r.data_hora).toLocaleString('pt-BR') : '',
        'HORÍMETRO INICIAL': r.horimetro_inicial ?? '',
        'HORÍMETRO FINAL': r.horimetro_final ?? '',
        'HORAS TOTAL': r.horas_total ?? '',
        'HODÔMETRO INICIAL': r.hodometro_inicial ?? '',
        'HODÔMETRO FINAL': r.hodometro_final ?? '',
        'KM RODADO': r.km_rodado ?? '',
        'LITROS ABASTECIDOS': r.litros_abastecidos ?? '',
        'LTS / H MAQ': r.litros_por_hora ?? '',
        'KM / L': r.km_por_litro ?? '',
        'OPERADOR': r.operador || '',
        'COMBOISTA': r.comboista || '',
        'Localização': r.localizacao_texto || '',
        'STATUS': r._offline ? 'PENDENTE OFFLINE' : ((r._anomalias || []).length > 0 ? `ANOMALIA: ${r._anomalias.join(' | ')}` : 'NORMAL')
    }));

    const ws = XLSX.utils.json_to_sheet(linhas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Abastecimentos Comboio');
    XLSX.writeFile(wb, `Abastecimento_Comboio_${new Date().toISOString().slice(0, 10)}.xlsx`);
};