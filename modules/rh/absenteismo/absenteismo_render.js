// ==================== modules/rh/absenteismo/absenteismo_render.js ====================
// Renderização do Módulo de Absenteísmo: KPIs, Gráficos sob demanda, Banners (Duplicidade e INSS 60d),
// Painéis INSS e > 7 dias (com alerta de Retorno Vencido), Tabela Paginada, Lote de Faltas e Visão Agrupada

function _absEhInssSafe(item) {
    if (typeof window.ehAtestadoINSS === 'function') return window.ehAtestadoINSS(item);
    if (!item || item.tipo_registro !== 'ATESTADO') return false;
    return Number(item.dias_afastamento || 0) >= 15 || item.afastamento_inss === true;
}

function _absEhInss60Safe(item) {
    if (typeof window.ehAtestadoINSSPorSoma60 === 'function') return window.ehAtestadoINSSPorSoma60(item);
    return false;
}

function _absEhLongoSafe(item) {
    if (typeof window.ehAtestadoLongoRH === 'function') return window.ehAtestadoLongoRH(item);
    if (!item || item.tipo_registro !== 'ATESTADO') return false;
    return Number(item.dias_afastamento || 0) > 7 || _absEhInssSafe(item);
}

function _absStatusRetornoSafe(item) {
    if (typeof window.obterStatusRetornoRH === 'function') return window.obterStatusRetornoRH(item);
    if (!_absEhLongoSafe(item)) return null;
    return item.status_retorno_rh || 'Aguardando RH';
}

function _absRetornoVencidoSafe(item) {
    if (typeof window.ehRetornoVencidoAbs === 'function') return window.ehRetornoVencidoAbs(item);
    if (!_absEhLongoSafe(item) || _absStatusRetornoSafe(item) === 'Autorizado') return false;
    const dtRet = String(item.data_retorno || item.data_fim || '').slice(0, 10);
    if (!dtRet) return false;
    const hoje = new Date();
    const hojeIso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    return dtRet < hojeIso;
}

function _absFmtDataSafe(v) {
    if (typeof window.formatarDataAbs === 'function') return window.formatarDataAbs(v);
    if (!v) return '-';
    const s = String(v).slice(0, 10);
    const p = s.split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s;
}

function _absEscSafe(v) {
    if (typeof window.escaparHtmlCidAbs === 'function') return window.escaparHtmlCidAbs(v);
    return String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// =====================================================
// BADGES E BANNERS DE ALERTA
// =====================================================
window.gerarBadgeINSS = function(porSoma60 = false, infoSoma = null) {
    if (porSoma60) {
        const title = infoSoma
            ? `Soma de ${infoSoma.somaDias} dias em ${infoSoma.qtdAtestados} atestados na janela de 60 dias`
            : 'Soma de 15+ dias de atestado em 60 dias';
        return `<span title="${_absEscSafe(title)}" style="background: rgba(168, 85, 247, 0.25); color: #e9d5ff; border: 1px solid rgba(168, 85, 247, 0.65); padding: 3px 9px; border-radius: 12px; font-size: 0.7rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-hospital-user"></i> INSS (60d: ${infoSoma ? infoSoma.somaDias + 'd' : '15+d'})</span>`;
    }
    return `<span style="background: rgba(168, 85, 247, 0.22); color: #d8b4fe; border: 1px solid rgba(168, 85, 247, 0.55); padding: 3px 9px; border-radius: 12px; font-size: 0.72rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-hospital-user"></i> INSS</span>`;
};

window.gerarBadgeStatusRetornoRH = function(status) {
    if (status === 'Autorizado') {
        return `<span style="background: rgba(16, 185, 129, 0.16); color: #4ade80; border: 1px solid rgba(16, 185, 129, 0.45); padding: 3px 9px; border-radius: 12px; font-size: 0.72rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-check-circle"></i> Retorno Autorizado</span>`;
    }
    if (status === 'Em Avaliação Médica') {
        return `<span style="background: rgba(59, 130, 246, 0.18); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.45); padding: 3px 9px; border-radius: 12px; font-size: 0.72rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-stethoscope"></i> Em Avaliação Médica</span>`;
    }
    return `<span style="background: rgba(239, 68, 68, 0.18); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.45); padding: 3px 9px; border-radius: 12px; font-size: 0.72rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-lock"></i> Aguardando RH</span>`;
};

window.gerarBadgeConflitoLinha = function(itemId) {
    const mapa = window.mapaConflitosAbsenteismo || {};
    const info = mapa[itemId];
    if (!info || !info.conflitos || info.conflitos.length === 0) return '';

    const tipoNome = typeof window.nomeAmigavelTipoAbs === 'function' ? window.nomeAmigavelTipoAbs : (t => t || '-');
    const resumoTooltip = info.conflitos.map(c => {
        const per = c.inicio === c.fim ? _absFmtDataSafe(c.inicio) : `${_absFmtDataSafe(c.inicio)} a ${_absFmtDataSafe(c.fim)}`;
        return `${tipoNome(c.tipo)} (${per})`;
    }).join(' | ');

    if (info.nivel === 'EXATO') {
        return `<div class="abs-badge-conflito exato" title="${_absEscSafe('Conflita com: ' + resumoTooltip)}"><i class="fas fa-clone"></i> Duplicado (${info.conflitos.length})</div>`;
    }
    return `<div class="abs-badge-conflito sobreposto" title="${_absEscSafe('Sobreposição com: ' + resumoTooltip)}"><i class="fas fa-exclamation-triangle"></i> Conflito de Data</div>`;
};

window.atualizarBannerDuplicidades = function(listaBase) {
    const mapa = window.mapaConflitosAbsenteismo || {};
    const lista = Array.isArray(listaBase) ? listaBase : (window.listaAbsenteismoFiltrada || []);
    const conflitantes = lista.filter(item => !!mapa[item.id]);
    const colabsAfetados = new Set(conflitantes.map(i => String(i.colaborador_id))).size;

    const badgeTab = document.getElementById('badgeTabDuplicidades');
    if (badgeTab) badgeTab.textContent = conflitantes.length;

    const kpiDup = document.getElementById('kpiDuplicidadesAbs');
    const kpiSubDup = document.getElementById('kpiSubDuplicidadesAbs');
    if (kpiDup) {
        kpiDup.textContent = conflitantes.length;
        kpiDup.style.color = conflitantes.length > 0 ? '#f87171' : '#4ade80';
    }
    if (kpiSubDup) {
        kpiSubDup.textContent = conflitantes.length > 0
            ? `${colabsAfetados} colaborador(es) afetado(s)`
            : 'Nenhum conflito detectado';
    }

    const banner = document.getElementById('bannerAlertaDuplicidade');
    const texto = document.getElementById('textoAlertaDuplicidade');
    if (banner) {
        if (conflitantes.length > 0) {
            if (texto) {
                texto.textContent = `${conflitantes.length} lançamento(s) com duplicidade ou sobreposição de data (${colabsAfetados} colaborador${colabsAfetados > 1 ? 'es' : ''}).`;
            }
            banner.style.display = 'flex';
        } else {
            banner.style.display = 'none';
        }
    }
};

window.atualizarBannerInss60Dias = function() {
    const banner = document.getElementById('bannerAlertaInss60Dias');
    if (!banner) return;

    const listaColabs = Object.values((window.mapaInss60DiasAbs && window.mapaInss60DiasAbs.porColab) || {});
    if (listaColabs.length === 0) {
        banner.style.display = 'none';
        return;
    }

    const txt = document.getElementById('textoAlertaInss60Dias');
    const sub = document.getElementById('subtextoAlertaInss60Dias');
    if (txt) {
        txt.textContent = `Regra INSS (60 dias): ${listaColabs.length} colaborador(es) somaram 15+ dias em atestados separados.`;
    }
    if (sub) {
        const nomes = listaColabs.slice(0, 4).map(c => `${c.nome} (${c.somaDias}d em ${c.qtdAtestados} atest.)`).join(' • ');
        sub.textContent = nomes + (listaColabs.length > 4 ? ` e mais ${listaColabs.length - 4}...` : '');
    }
    banner.style.display = 'flex';
};

// =====================================================
// DASHBOARD: KPIS E GRÁFICOS (SOB DEMANDA)
// =====================================================
window.renderizarDashboardAbsenteismo = function(listaBase) {
    const origem = Array.isArray(listaBase) ? listaBase : (window.listaAbsenteismo || []);

    let totalDiasPerdidos = 0;
    let mesAtualCount = 0;

    const hoje = new Date();
    const mesAtualStr = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
    const freqCid = {};
    const dictCid = window.dicionarioCid || {};

    origem.forEach(item => {
        const dias = parseInt(item.quantidade_horas > 0 ? (item.quantidade_horas / 8) : (item.dias_afastamento || 1), 10) || 1;
        totalDiasPerdidos += dias;

        const dataIsoNorm = typeof window.normalizarDataIsoAbs === 'function'
            ? window.normalizarDataIsoAbs(item.data_inicio)
            : String(item.data_inicio || '').slice(0, 10);
        if (dataIsoNorm) {
            const [ano, mes] = dataIsoNorm.split('-');
            if (`${ano}-${mes}` === mesAtualStr) mesAtualCount++;
        }

        let chaveCid = item.cid ? item.cid.trim().toUpperCase() : (item.motivo ? item.motivo.trim() : 'Outros');
        if (chaveCid === '') chaveCid = 'Outros';

        const nomeParaGrafico = dictCid[chaveCid] || dictCid[chaveCid.substring(0, 3)];
        if (nomeParaGrafico) {
            chaveCid = `${chaveCid} - ${nomeParaGrafico.split(' (')[0].substring(0, 20)}...`;
        }
        freqCid[chaveCid] = (freqCid[chaveCid] || 0) + 1;
    });

    const cidArray = Object.keys(freqCid).map(k => ({ name: k, value: freqCid[k] }));
    cidArray.sort((a, b) => b.value - a.value);
    const top1Cid = cidArray.length > 0 ? cidArray[0].name : 'Nenhum';

    if (document.getElementById('kpiTotalAbsenteismo')) document.getElementById('kpiTotalAbsenteismo').innerText = origem.length;
    if (document.getElementById('kpiSubTotalAbs')) {
        const totalGeral = (window.listaAbsenteismo || []).length;
        document.getElementById('kpiSubTotalAbs').innerText = origem.length === totalGeral
            ? 'Base completa'
            : `de ${totalGeral} no total`;
    }
    if (document.getElementById('kpiDiasPerdidos')) document.getElementById('kpiDiasPerdidos').innerText = totalDiasPerdidos;
    if (document.getElementById('kpiAbsenteismoMes')) document.getElementById('kpiAbsenteismoMes').innerText = mesAtualCount;
    if (document.getElementById('kpiTopCid')) {
        document.getElementById('kpiTopCid').innerText = top1Cid;
        document.getElementById('kpiTopCid').title = top1Cid;
    }

    const containerGraf = document.getElementById('containerGraficosAbs');
    if (containerGraf && containerGraf.style.display !== 'none') {
        window.renderizarGraficosAbsenteismo(origem);
    }
};

window.renderizarGraficosAbsenteismo = function(listaBase) {
    if (typeof echarts === 'undefined') return;
    const origem = Array.isArray(listaBase) ? listaBase : (window.listaAbsenteismoFiltrada || []);

    const hoje = new Date();
    const freqCid = {};
    const chavesMeses = [];
    const mesesLabels = [];
    const dictCid = window.dicionarioCid || {};

    for (let i = 5; i >= 0; i--) {
        const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
        const label = `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        mesesLabels.push(label);
        chavesMeses.push({ key: key, countOcorrencias: 0, countDias: 0 });
    }

    origem.forEach(item => {
        const dias = parseInt(item.quantidade_horas > 0 ? (item.quantidade_horas / 8) : (item.dias_afastamento || 1), 10) || 1;
        const dataIsoNorm = typeof window.normalizarDataIsoAbs === 'function'
            ? window.normalizarDataIsoAbs(item.data_inicio)
            : String(item.data_inicio || '').slice(0, 10);
        if (dataIsoNorm) {
            const [ano, mes] = dataIsoNorm.split('-');
            const targetMes = chavesMeses.find(m => m.key === `${ano}-${mes}`);
            if (targetMes) {
                targetMes.countOcorrencias++;
                targetMes.countDias += dias;
            }
        }

        let chaveCid = item.cid ? item.cid.trim().toUpperCase() : (item.motivo ? item.motivo.trim() : 'Outros');
        if (chaveCid === '') chaveCid = 'Outros';

        const nomeParaGrafico = dictCid[chaveCid] || dictCid[chaveCid.substring(0, 3)];
        if (nomeParaGrafico) {
            chaveCid = `${chaveCid} - ${nomeParaGrafico.split(' (')[0].substring(0, 20)}...`;
        }
        freqCid[chaveCid] = (freqCid[chaveCid] || 0) + 1;
    });

    const top5Cid = Object.keys(freqCid)
        .map(k => ({ name: k, value: freqCid[k] }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 5);

    const domEvolucao = document.getElementById('chartAbsenteismoEvolucao');
    if (domEvolucao) {
        if (window.graficoEvolucaoAbs) window.graficoEvolucaoAbs.dispose();
        window.graficoEvolucaoAbs = echarts.init(domEvolucao);
        window.graficoEvolucaoAbs.setOption({
            tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
            legend: { data: ['Dias Perdidos', 'Ocorrências'], textStyle: { color: '#9ca3af' } },
            grid: { left: '3%', right: '4%', bottom: '3%', top: '15%', containLabel: true },
            xAxis: { type: 'category', data: mesesLabels, axisLabel: { color: '#9ca3af' }, axisLine: { lineStyle: { color: '#374151' } } },
            yAxis: [
                { type: 'value', name: 'Dias', axisLabel: { color: '#9ca3af' }, splitLine: { lineStyle: { color: '#374151', type: 'dashed' } } },
                { type: 'value', name: 'Qtd', axisLabel: { color: '#9ca3af' }, splitLine: { show: false } }
            ],
            series: [
                { name: 'Dias Perdidos', type: 'bar', barWidth: '40%', data: chavesMeses.map(c => c.countDias), itemStyle: { color: '#ef4444', borderRadius: [4, 4, 0, 0] } },
                { name: 'Ocorrências', type: 'line', yAxisIndex: 1, data: chavesMeses.map(c => c.countOcorrencias), itemStyle: { color: '#60a5fa' }, lineStyle: { width: 3 }, symbolSize: 8 }
            ]
        });
    }

    const domCid = document.getElementById('chartAbsenteismoCid');
    if (domCid) {
        if (window.graficoCidAbs) window.graficoCidAbs.dispose();
        window.graficoCidAbs = echarts.init(domCid);
        window.graficoCidAbs.setOption({
            tooltip: { trigger: 'item', formatter: '{b}: {c} ocorrência(s) ({d}%)' },
            legend: { top: 'bottom', textStyle: { color: '#9ca3af' } },
            color: ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'],
            series: [{
                type: 'pie', radius: ['45%', '75%'], avoidLabelOverlap: false,
                itemStyle: { borderRadius: 8, borderColor: '#1f2937', borderWidth: 3 },
                label: { show: false, position: 'center' },
                emphasis: { label: { show: true, fontSize: 16, fontWeight: 'bold', color: '#fff' } },
                data: top5Cid.length > 0 ? top5Cid : [{ name: 'Sem dados', value: 0 }]
            }]
        });
    }
};

// =====================================================
// PAINEL INSS (>= 15d OU SOMA 60d) E ACOMPANHAMENTO RH (> 7d)
// =====================================================
window.mudarFiltroINSS = function(filtro) {
    window.filtroINSS = filtro;
    const btnAtivos = document.getElementById('btnFiltroInssAtivos');
    const btnTodos = document.getElementById('btnFiltroInssTodos');

    if (btnAtivos) btnAtivos.className = filtro === 'ATIVOS' ? 'btn-primary-blue' : 'btn-secondary-dark';
    if (btnTodos) btnTodos.className = filtro === 'TODOS' ? 'btn-primary-blue' : 'btn-secondary-dark';

    window.renderizarPainelINSS(window.listaAbsenteismoFiltrada);
};

window.renderizarPainelINSS = function(listaBase) {
    const tbody = document.getElementById('tbAcompanhamentoINSS');
    const badgeTotal = document.getElementById('badgeTotalINSS');
    if (!tbody) return;

    const origem = Array.isArray(listaBase) ? listaBase : (window.listaAbsenteismo || []);
    const todosINSS = origem.filter(_absEhInssSafe);
    const ativosINSS = todosINSS.filter(item => _absStatusRetornoSafe(item) !== 'Autorizado');

    if (badgeTotal) {
        badgeTotal.textContent = `${ativosINSS.length} pelo INSS`;
        badgeTotal.style.background = ativosINSS.length > 0 ? 'rgba(168, 85, 247, 0.25)' : 'rgba(16, 185, 129, 0.2)';
        badgeTotal.style.color = ativosINSS.length > 0 ? '#e9d5ff' : '#4ade80';
        badgeTotal.style.borderColor = ativosINSS.length > 0 ? 'rgba(168, 85, 247, 0.55)' : 'rgba(16, 185, 129, 0.45)';
    }

    const listaExibir = (window.filtroINSS || 'ATIVOS') === 'ATIVOS' ? ativosINSS : todosINSS;

    if (listaExibir.length === 0) {
        const msg = (window.filtroINSS || 'ATIVOS') === 'ATIVOS'
            ? 'Nenhum colaborador em afastamento pelo INSS pendente de retorno.'
            : 'Nenhum atestado enquadrado no INSS registrado no filtro atual.';
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#94a3b8; padding: 18px;">${msg}</td></tr>`;
        return;
    }

    tbody.innerHTML = '';
    listaExibir.forEach(item => {
        const nomeColaborador = item.rh_colaboradores ? _absEscSafe(item.rh_colaboradores.nome) : '<span style="color:#ef4444;">Removido</span>';
        const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario
            ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}]`
            : '';
        const statusRetorno = _absStatusRetornoSafe(item);
        const badgeStatus = window.gerarBadgeStatusRetornoRH(statusRetorno);
        const dataRetornoStr = item.data_retorno ? _absFmtDataSafe(item.data_retorno) : (item.data_fim ? _absFmtDataSafe(item.data_fim) : '-');
        const vencido = _absRetornoVencidoSafe(item);
        const porSoma60 = _absEhInss60Safe(item);
        const infoSoma = window.mapaInss60DiasAbs?.porRegistroId?.[item.id] || null;

        const parecerHtml = item.observacao_retorno_rh
            ? `<div style="color:#e2e8f0; font-size:0.82rem;">${_absEscSafe(item.observacao_retorno_rh)}</div>`
            : `<span style="color:#64748b; font-style:italic; font-size:0.8rem;">Sem parecer registrado</span>`;

        let auditoriaHtml = '';
        if (statusRetorno === 'Autorizado' && item.autorizado_retorno_por) {
            const dtAut = item.autorizado_retorno_em
                ? new Date(item.autorizado_retorno_em).toLocaleDateString('pt-BR') + ' ' + new Date(item.autorizado_retorno_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                : '';
            auditoriaHtml = `<div style="font-size:0.72rem; color:#4ade80; margin-top:3px;">Liberado por ${_absEscSafe(item.autorizado_retorno_por)}${dtAut ? ` em ${dtAut}` : ''}</div>`;
        }

        const btnTexto = statusRetorno === 'Autorizado' ? 'Ver / Alterar' : 'Acompanhar / Liberar';
        const btnClasse = statusRetorno === 'Autorizado' ? 'btn-secondary-dark' : 'btn-primary-green';

        const tr = document.createElement('tr');
        if (vencido) tr.className = 'abs-row-retorno-vencido';
        tr.innerHTML = `
            <td style="text-align:left;">
                <b><span style="color:var(--text-secondary); font-size:0.8rem;">${mat}</span> ${nomeColaborador}</b>
            </td>
            <td>
                <div>${_absFmtDataSafe(item.data_inicio)} <i class="fas fa-arrow-right" style="font-size:0.7rem;"></i> <strong style="color:#d8b4fe;">${item.dias_afastamento} dias</strong></div>
                <div style="font-size:0.76rem; color:${vencido ? '#f87171' : '#60a5fa'}; margin-top:2px;">
                    Retorno previsto: <strong>${dataRetornoStr}</strong>
                    ${vencido ? '<span style="background:rgba(239,68,68,0.22); color:#fca5a5; padding:1px 6px; border-radius:8px; font-size:0.68rem; font-weight:800; margin-left:4px;">VENCIDO</span>' : ''}
                </div>
            </td>
            <td style="text-align:left;">
                <strong style="color:var(--ccol-blue-bright);"><i class="fas fa-user-md"></i> ${_absEscSafe(item.medico_nome || '-')}</strong><br>
                <strong style="color:#f59e0b;">CID: ${_absEscSafe(item.cid || 'N/A')}</strong> - ${_absEscSafe(item.motivo || '-')}
            </td>
            <td>
                <div style="display:flex; flex-direction:column; gap:4px; align-items:flex-start;">
                    ${window.gerarBadgeINSS(porSoma60, infoSoma)}
                    ${badgeStatus}
                </div>
            </td>
            <td style="text-align:left;">
                ${parecerHtml}
                ${auditoriaHtml}
            </td>
            <td style="text-align:right; white-space:nowrap;">
                <button class="${btnClasse}" style="padding: 6px 12px; font-size: 0.76rem;" onclick="window.abrirModalAutorizacaoRetornoRH('${item.id}')">
                    <i class="fas fa-user-check"></i> ${btnTexto}
                </button>
            </td>
        `;
        tbody.appendChild(tr);
    });
};

window.mudarFiltroAcompanhamentoRH = function(filtro) {
    window.filtroAcompanhamentoRH = filtro;
    const btnPend = document.getElementById('btnFiltroAcompPendentes');
    const btnTodos = document.getElementById('btnFiltroAcompTodos');

    if (btnPend) btnPend.className = filtro === 'PENDENTES' ? 'btn-primary-blue' : 'btn-secondary-dark';
    if (btnTodos) btnTodos.className = filtro === 'TODOS' ? 'btn-primary-blue' : 'btn-secondary-dark';

    window.renderizarPainelAcompanhamentoRH(window.listaAbsenteismoFiltrada);
};

window.renderizarPainelAcompanhamentoRH = function(listaBase) {
    const tbody = document.getElementById('tbAcompanhamentoRH');
    const badgePend = document.getElementById('badgePendentesRetornoRH');
    if (!tbody) return;

    const origem = Array.isArray(listaBase) ? listaBase : (window.listaAbsenteismo || []);
    const todosLongos = origem.filter(_absEhLongoSafe);
    const pendentes = todosLongos.filter(item => _absStatusRetornoSafe(item) !== 'Autorizado');

    if (badgePend) {
        badgePend.textContent = `${pendentes.length} pendente(s)`;
        badgePend.style.background = pendentes.length > 0 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)';
        badgePend.style.color = pendentes.length > 0 ? '#f87171' : '#4ade80';
        badgePend.style.borderColor = pendentes.length > 0 ? 'rgba(239, 68, 68, 0.45)' : 'rgba(16, 185, 129, 0.45)';
    }

    const listaExibir = (window.filtroAcompanhamentoRH || 'PENDENTES') === 'PENDENTES' ? pendentes : todosLongos;

    if (listaExibir.length === 0) {
        const msg = (window.filtroAcompanhamentoRH || 'PENDENTES') === 'PENDENTES'
            ? 'Nenhum colaborador com atestado acima de 7 dias aguardando autorização do RH.'
            : 'Nenhum atestado com mais de 7 dias registrado no filtro atual.';
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#94a3b8; padding: 18px;">${msg}</td></tr>`;
        return;
    }

    tbody.innerHTML = '';
    listaExibir.forEach(item => {
        const nomeColaborador = item.rh_colaboradores ? _absEscSafe(item.rh_colaboradores.nome) : '<span style="color:#ef4444;">Removido</span>';
        const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario
            ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}]`
            : '';
        const statusRetorno = _absStatusRetornoSafe(item);
        const badgeStatus = window.gerarBadgeStatusRetornoRH(statusRetorno);
        const porSoma60 = _absEhInss60Safe(item);
        const infoSoma = window.mapaInss60DiasAbs?.porRegistroId?.[item.id] || null;
        const badgeInssHtml = _absEhInssSafe(item) ? `<div style="margin-bottom:4px;">${window.gerarBadgeINSS(porSoma60, infoSoma)}</div>` : '';
        const vencido = _absRetornoVencidoSafe(item);

        const dataRetornoStr = item.data_retorno ? _absFmtDataSafe(item.data_retorno) : (item.data_fim ? _absFmtDataSafe(item.data_fim) : '-');
        const parecerHtml = item.observacao_retorno_rh
            ? `<div style="color:#e2e8f0; font-size:0.82rem;">${_absEscSafe(item.observacao_retorno_rh)}</div>`
            : `<span style="color:#64748b; font-style:italic; font-size:0.8rem;">Sem parecer registrado</span>`;

        let auditoriaHtml = '';
        if (statusRetorno === 'Autorizado' && item.autorizado_retorno_por) {
            const dtAut = item.autorizado_retorno_em
                ? new Date(item.autorizado_retorno_em).toLocaleDateString('pt-BR') + ' ' + new Date(item.autorizado_retorno_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                : '';
            auditoriaHtml = `<div style="font-size:0.72rem; color:#4ade80; margin-top:3px;">Liberado por ${_absEscSafe(item.autorizado_retorno_por)}${dtAut ? ` em ${dtAut}` : ''}</div>`;
        }

        const btnTexto = statusRetorno === 'Autorizado' ? 'Ver / Alterar' : 'Acompanhar / Liberar';
        const btnClasse = statusRetorno === 'Autorizado' ? 'btn-secondary-dark' : 'btn-primary-green';

        const tr = document.createElement('tr');
        if (vencido) tr.className = 'abs-row-retorno-vencido';
        tr.innerHTML = `
            <td style="text-align:left;">
                <b><span style="color:var(--text-secondary); font-size:0.8rem;">${mat}</span> ${nomeColaborador}</b>
            </td>
            <td>
                <div>${_absFmtDataSafe(item.data_inicio)} <i class="fas fa-arrow-right" style="font-size:0.7rem;"></i> <strong>${item.dias_afastamento} dias</strong></div>
                <div style="font-size:0.76rem; color:${vencido ? '#f87171' : '#60a5fa'}; margin-top:2px;">
                    Retorno previsto: <strong>${dataRetornoStr}</strong>
                    ${vencido ? '<span style="background:rgba(239,68,68,0.22); color:#fca5a5; padding:1px 6px; border-radius:8px; font-size:0.68rem; font-weight:800; margin-left:4px;">VENCIDO</span>' : ''}
                </div>
            </td>
            <td style="text-align:left;">
                <strong style="color:var(--ccol-blue-bright);"><i class="fas fa-user-md"></i> ${_absEscSafe(item.medico_nome || '-')}</strong><br>
                <strong style="color:#f59e0b;">CID: ${_absEscSafe(item.cid || 'N/A')}</strong> - ${_absEscSafe(item.motivo || '-')}
            </td>
            <td>${badgeInssHtml}${badgeStatus}</td>
            <td style="text-align:left;">
                ${parecerHtml}
                ${auditoriaHtml}
            </td>
            <td style="text-align:right; white-space:nowrap;">
                <button class="${btnClasse}" style="padding: 6px 12px; font-size: 0.76rem;" onclick="window.abrirModalAutorizacaoRetornoRH('${item.id}')">
                    <i class="fas fa-user-check"></i> ${btnTexto}
                </button>
            </td>
        `;
        tbody.appendChild(tr);
    });
};

// =====================================================
// HELPERS DE CÉLULAS E PAGINAÇÃO
// =====================================================
function gerarHtmlBadgeTipoAbs(item) {
    const porSoma60 = _absEhInss60Safe(item);
    const infoSoma = window.mapaInss60DiasAbs?.porRegistroId?.[item.id] || null;
    const badgeInss = _absEhInssSafe(item) ? `<div style="margin-top:4px;">${window.gerarBadgeINSS(porSoma60, infoSoma)}</div>` : '';
    const badgeRetornoLongo = _absEhLongoSafe(item) ? `<div style="margin-top:4px;">${window.gerarBadgeStatusRetornoRH(_absStatusRetornoSafe(item))}</div>` : '';
    const badgeConflito = window.gerarBadgeConflitoLinha(item.id);

    let badge = '';
    if (item.tipo_registro === 'ATESTADO') {
        badge = '<span style="background:rgba(96,165,250,0.2); color:var(--ccol-blue-bright); padding:3px 9px; border-radius:12px; font-size:0.74rem; font-weight:bold;">Atestado</span>' + badgeInss + badgeRetornoLongo;
    } else if (item.tipo_registro === 'LICENCA') {
        badge = '<span style="background:rgba(168,85,247,0.22); color:#d8b4fe; border: 1px solid rgba(168,85,247,0.45); padding:3px 9px; border-radius:12px; font-size:0.74rem; font-weight:bold;">Licença</span>';
    } else if (item.tipo_registro === 'FALTA') {
        const statusRh = item.status_rh || 'Pendente';
        const corStatus = statusRh === 'Tratado' ? 'var(--ccol-green-bright)' : (statusRh === 'Pendente' ? '#f59e0b' : '#3b82f6');
        badge = `<div style="display:flex; flex-direction:column; align-items:center; gap:4px;">
            <span style="background:rgba(239,68,68,0.2); color:#ef4444; padding:3px 9px; border-radius:12px; font-size:0.74rem; font-weight:bold;">Falta/Ausência</span>
            <span style="border: 1px solid ${corStatus}; color:${corStatus}; padding:1px 7px; border-radius:12px; font-size:0.68rem; font-weight:bold;">${_absEscSafe(statusRh)}</span>
        </div>`;
    } else {
        badge = '<span style="background:rgba(61,220,132,0.2); color:var(--ccol-green-bright); padding:3px 9px; border-radius:12px; font-size:0.74rem; font-weight:bold;">Banco Horas</span>';
    }

    return badge + badgeConflito;
}

function gerarHtmlPeriodoAbs(item) {
    const diaSem = typeof window.obterDiaSemanaCurtoAbs === 'function' ? window.obterDiaSemanaCurtoAbs(item.data_inicio) : '';
    if (item.tipo_registro === 'ATESTADO' || item.tipo_registro === 'LICENCA') {
        const ret = item.data_retorno ? _absFmtDataSafe(item.data_retorno) : (item.data_fim ? _absFmtDataSafe(item.data_fim) : '-');
        return `
            <div style="display:flex; flex-direction:column; align-items:center; gap:3px;">
                <span class="abs-date-chip">${_absFmtDataSafe(item.data_inicio)} <span class="abs-weekday">${diaSem}</span> <i class="fas fa-arrow-right" style="font-size:0.65rem; color:#60a5fa;"></i> <strong>${item.dias_afastamento || 1}d</strong></span>
                <span style="font-size:0.72rem; color:#94a3b8;">Retorno: <strong style="color:#60a5fa;">${ret}</strong></span>
            </div>
        `;
    }
    if (item.tipo_registro === 'FALTA') {
        return `<span class="abs-date-chip">${_absFmtDataSafe(item.data_inicio)} <span class="abs-weekday">${diaSem}</span></span>`;
    }
    return `
        <span class="abs-date-chip">${_absFmtDataSafe(item.data_inicio)} <span class="abs-weekday">${diaSem}</span></span>
        <div style="font-size:0.76rem; color:var(--ccol-green-bright); font-weight:800; margin-top:2px;">${item.quantidade_horas}h</div>
    `;
}

function gerarHtmlBotoesAcaoAbs(item, mostrarLimparDuplicado = false) {
    return `
        <div style="display:flex; gap:5px; justify-content: flex-end; align-items:center;">
            ${mostrarLimparDuplicado ? `<button class="btn-danger-outline" onclick="window.excluirDuplicadoRapidoAbs('${item.id}')" style="padding:3px 8px; font-size:0.72rem;" title="Excluir este registro duplicado"><i class="fas fa-trash-alt"></i> Remover</button>` : ''}
            ${_absEhLongoSafe(item) ? `<button class="btn-icon-only" onclick="window.abrirModalAutorizacaoRetornoRH('${item.id}')" title="Acompanhamento / Autorização RH"><i class="fas fa-user-check" style="color:#fbbf24;"></i></button>` : ''}
            <button class="btn-icon-only" onclick="window.editarAbsenteismo('${item.id}')" title="Editar"><i class="fas fa-edit" style="color:#3b82f6;"></i></button>
            <button class="btn-icon-only" onclick="window.excluirAbsenteismo('${item.id}')" title="Excluir"><i class="fas fa-trash" style="color:#ef4444;"></i></button>
        </div>
    `;
}

function gerarHtmlBotaoAnexoAbs(item) {
    if (item.anexo_url) {
        const urlEsc = _absEscSafe(item.anexo_url);
        const nomeEsc = _absEscSafe(item.rh_colaboradores?.nome || 'Comprovante');
        return `<button class="btn-primary-blue" onclick="window.abrirModalVisualizarAnexoAbs('${urlEsc}', '${nomeEsc}')" style="padding:4px 8px; font-size:0.75rem; border-radius:4px;" title="Visualizar comprovante no modal"><i class="fas fa-eye"></i> Ver</button>`;
    }
    const periodo = (window.mapaPeriodosConsecutivosAbs || {})[item.id];
    if (periodo && periodo.quantidadeRegistros >= 2 && periodo.semAnexoCount >= 2) {
        const tooltip = `Período consecutivo detectado (${_absFmtDataSafe(periodo.inicio)} a ${_absFmtDataSafe(periodo.fim)}). Clique para anexar 1 arquivo para todos ou unificar em 1 atestado.`;
        return `<button class="abs-btn-anexar-periodo" onclick="window.abrirModalAnexoAbs('${item.id}')" title="${_absEscSafe(tooltip)}"><i class="fas fa-paperclip"></i> Anexar (${periodo.totalDias}d)</button>`;
    }
    return `<button class="btn-secondary-dark" onclick="window.abrirModalAnexoAbs('${item.id}')" style="padding:4px 8px; font-size:0.75rem; border-radius:4px;"><i class="fas fa-paperclip"></i> Anexar</button>`;
}

window.atualizarBarraPaginacaoAbs = function(totalItens, inicioIdx, fimIdx, totalPaginas) {
    const bar = document.getElementById('paginacaoAbsBar');
    const info = document.getElementById('paginacaoAbsInfo');
    const atual = document.getElementById('paginacaoAbsAtual');
    const btnAnt = document.getElementById('btnPagAbsAnterior');
    const btnProx = document.getElementById('btnPagAbsProxima');

    if (!bar) return;
    if (totalItens === 0) {
        bar.style.display = 'none';
        return;
    }

    bar.style.display = 'flex';
    const pagAtual = (window.paginacaoAbs && window.paginacaoAbs.paginaAtual) || 1;
    if (info) info.textContent = `Mostrando ${inicioIdx + 1}–${Math.min(fimIdx, totalItens)} de ${totalItens} registro(s)`;
    if (atual) atual.textContent = `Página ${pagAtual} de ${totalPaginas}`;
    if (btnAnt) btnAnt.disabled = pagAtual <= 1;
    if (btnProx) btnProx.disabled = pagAtual >= totalPaginas;
};

// =====================================================
// VISUALIZAÇÃO AGRUPADA / DUPLICIDADES (PAGINADA)
// =====================================================
window.renderizarVisaoAgrupadaAbs = function(lista, somenteConflitos) {
    const container = document.getElementById('wrapperAgrupadoAbs');
    if (!container) return;

    if (!lista || lista.length === 0) {
        window.atualizarBarraPaginacaoAbs(0, 0, 0, 1);
        const msg = somenteConflitos
            ? '<i class="fas fa-check-circle" style="color:#4ade80; font-size:1.5rem; margin-bottom:8px; display:block;"></i>Nenhuma duplicidade ou sobreposição de datas encontrada no filtro atual!'
            : 'Nenhum registro encontrado para os filtros selecionados.';
        container.innerHTML = `<div style="text-align:center; color:#94a3b8; padding: 32px;">${msg}</div>`;
        return;
    }

    const mapaConflitos = window.mapaConflitosAbsenteismo || {};
    const grupos = {};
    lista.forEach(item => {
        const key = String(item.colaborador_id || 'sem_colab');
        if (!grupos[key]) {
            grupos[key] = {
                nome: item.rh_colaboradores ? item.rh_colaboradores.nome : 'Colaborador Removido',
                mat: item.rh_colaboradores && item.rh_colaboradores.cod_funcionario ? String(item.rh_colaboradores.cod_funcionario).padStart(4, '0') : '-',
                itens: [],
                totalDias: 0,
                totalConflitos: 0
            };
        }
        grupos[key].itens.push(item);
        const dias = parseInt(item.quantidade_horas > 0 ? (item.quantidade_horas / 8) : (item.dias_afastamento || 1), 10) || 1;
        grupos[key].totalDias += dias;
        if (mapaConflitos[item.id]) grupos[key].totalConflitos++;
    });

    const gruposOrdenados = Object.values(grupos).sort((a, b) => {
        if (b.totalConflitos !== a.totalConflitos) return b.totalConflitos - a.totalConflitos;
        return a.nome.localeCompare(b.nome);
    });

    const tam = (window.paginacaoAbs && window.paginacaoAbs.itensPorPagina) || 25;
    const totalPaginas = Math.max(1, Math.ceil(gruposOrdenados.length / tam));
    if (window.paginacaoAbs.paginaAtual > totalPaginas) window.paginacaoAbs.paginaAtual = totalPaginas;
    const ini = (window.paginacaoAbs.paginaAtual - 1) * tam;
    const fim = ini + tam;
    const paginaGrupos = gruposOrdenados.slice(ini, fim);
    window.atualizarBarraPaginacaoAbs(gruposOrdenados.length, ini, fim, totalPaginas);

    let html = '';
    paginaGrupos.forEach((g, idx) => {
        const bodyId = `absGrupoBody_${ini + idx}`;
        const temConflito = g.totalConflitos > 0;

        const linhasHtml = g.itens.map(item => {
            const conflitoInfo = mapaConflitos[item.id];
            const rowClass = conflitoInfo ? (conflitoInfo.nivel === 'EXATO' ? 'abs-row-duplicado' : 'abs-row-sobreposto') : '';
            const dataLanc = item.created_at
                ? new Date(item.created_at).toLocaleDateString('pt-BR') + ' ' + new Date(item.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                : '-';

            const detalhes = item.tipo_registro === 'ATESTADO'
                ? `<strong style="color:var(--ccol-blue-bright);"><i class="fas fa-user-md"></i> ${_absEscSafe(item.medico_nome || '-')}</strong><br><strong style="color:#f59e0b;">CID: ${_absEscSafe(item.cid || 'N/A')}</strong> — ${_absEscSafe(item.motivo || '')}`
                : `<span>${_absEscSafe(item.motivo || '-')}</span>`;

            return `
                <tr class="${rowClass}">
                    <td style="font-size:0.78rem; color:#94a3b8;">${dataLanc}</td>
                    <td>${gerarHtmlBadgeTipoAbs(item)}</td>
                    <td>${gerarHtmlPeriodoAbs(item)}</td>
                    <td style="text-align:left;">${detalhes}</td>
                    <td>${gerarHtmlBotaoAnexoAbs(item)}</td>
                    <td>${gerarHtmlBotoesAcaoAbs(item, somenteConflitos)}</td>
                </tr>
            `;
        }).join('');

        html += `
            <div class="abs-group-card ${temConflito ? 'tem-conflito' : ''}">
                <div class="abs-group-header" onclick="window.alternarSecaoAbs('${bodyId}')">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <i class="fas fa-user-circle" style="font-size:1.25rem; color:${temConflito ? '#f87171' : 'var(--ccol-blue-bright)'};"></i>
                        <div>
                            <span style="color:#94a3b8; font-size:0.8rem; font-weight:700;">[${g.mat}]</span>
                            <strong style="color:#fff; font-size:0.95rem; margin-left:4px;">${_absEscSafe(g.nome)}</strong>
                        </div>
                    </div>
                    <div class="abs-group-stats">
                        <span class="abs-stat-chip"><i class="fas fa-list-ul" style="color:#60a5fa;"></i> ${g.itens.length} registro(s)</span>
                        <span class="abs-stat-chip"><i class="fas fa-calendar-times" style="color:#f59e0b;"></i> ${g.totalDias} dia(s)</span>
                        ${temConflito ? `<span class="abs-stat-chip" style="background:rgba(239,68,68,0.22); border-color:#ef4444; color:#fecaca;"><i class="fas fa-clone"></i> ${g.totalConflitos} conflito(s)</span>` : ''}
                    </div>
                </div>
                <div id="${bodyId}" class="table-modern-wrapper">
                    <table class="data-table-modern">
                        <thead>
                            <tr>
                                <th>Lançado em</th>
                                <th>Tipo / Status</th>
                                <th>Período / Data</th>
                                <th>Detalhes / Motivo</th>
                                <th>Anexo</th>
                                <th style="text-align:right;">Ações</th>
                            </tr>
                        </thead>
                        <tbody>${linhasHtml}</tbody>
                    </table>
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
};

// =====================================================
// TABELA PRINCIPAL (PAGINADA + CHECKBOXES DE LOTE EM FALTAS)
// =====================================================
window.renderizarTabelaAbsenteismo = function() {
    const thead = document.getElementById('headerAbsenteismo');
    const tbody = document.getElementById('tbAbsenteismo');
    const wrapTabela = document.getElementById('wrapperTabelaPadraoAbs');
    const wrapAgrupado = document.getElementById('wrapperAgrupadoAbs');
    const contadorEl = document.getElementById('contadorRegistrosTabelaAbs');

    if (!thead || !tbody) return;
    if (typeof window.atualizarBarraLoteFaltasAbs === 'function') window.atualizarBarraLoteFaltasAbs();

    const abaAtual = window.abaAtualAbsenteismo || 'todos';

    if (abaAtual === 'CONVOCADOS_EXTRA') {
        if (wrapTabela) wrapTabela.style.display = 'block';
        if (wrapAgrupado) wrapAgrupado.style.display = 'none';
        thead.innerHTML = `<th>Criado em</th><th>Colaborador</th><th>Data da Extra</th><th>Veículo Assumido</th><th>Turno Realizado</th><th>Anexo</th><th style="text-align: right;">Ações</th>`;
        tbody.innerHTML = '';

        const listaExtra = window.listaConvocadosExtraBH || [];
        if (contadorEl) contadorEl.textContent = `${listaExtra.length} registro(s)`;
        window.atualizarBarraPaginacaoAbs(0, 0, 0, 1);

        if (listaExtra.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#9ca3af; padding: 20px;">Nenhum motorista convocado em dia de folga localizado.</td></tr>`;
            return;
        }

        listaExtra.forEach(item => {
            let dataCriacao = '-';
            if (item.created_at) {
                const dateObj = new Date(item.created_at);
                dataCriacao = dateObj.toLocaleDateString('pt-BR') + ' às ' + dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            }
            const colabNome = item.rh_colaboradores ? item.rh_colaboradores.nome : 'Removido';
            const colabHtml = item.rh_colaboradores ? _absEscSafe(item.rh_colaboradores.nome) : '<span style="color:#ef4444;">Removido</span>';
            const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}]` : '';
            const dataExtraFmt = item.data_extra ? _absFmtDataSafe(item.data_extra) : '-';

            const btnAnexoExtra = item.anexo_url
                ? `<button class="btn-primary-blue" onclick="window.abrirModalVisualizarAnexoAbs('${_absEscSafe(item.anexo_url)}', '${_absEscSafe(colabNome)}')" style="padding:4px 8px; font-size:0.75rem; border-radius:4px;"><i class="fas fa-eye"></i> Ver</button>`
                : `<button class="btn-secondary-dark" onclick="window.abrirModalAnexoAbs('${item.id}')" style="padding:4px 8px; font-size:0.75rem; border-radius:4px;"><i class="fas fa-paperclip"></i> Anexar</button>`;

            tbody.innerHTML += `
                <tr>
                    <td style="font-size: 0.8rem; color: #94a3b8;">${dataCriacao}</td>
                    <td style="text-align:left;"><b><span style="color:var(--text-secondary); font-size:0.8rem;">${mat}</span> ${colabHtml}</b></td>
                    <td><span style="background: rgba(16, 185, 129, 0.15); color: #10b981; padding: 3px 8px; border-radius: 12px; font-weight: bold; font-size: 0.85rem;"><i class="fas fa-calendar-day"></i> ${dataExtraFmt}</span></td>
                    <td><strong style="color: var(--ccol-blue-bright); font-size: 1.05rem;">${_absEscSafe(item.caminhao_placa || '-')}</strong></td>
                    <td><span class="search-input-dark" style="padding: 3px 8px; border-radius: 4px; font-size: 0.8rem; border: 1px solid var(--border-dim);">${_absEscSafe(item.turno || '-')}</span></td>
                    <td>${btnAnexoExtra}</td>
                    <td style="text-align: right; display:flex; justify-content: flex-end; gap:5px;">
                        <button class="btn-icon-only" onclick="window.editarBancoHorasAbs('${item.id}')" title="Editar Convocação"><i class="fas fa-edit" style="color:#3b82f6;"></i></button>
                        <button class="btn-icon-only" onclick="window.excluirConvocadoExtra('${item.id}', '${_absEscSafe(item.data_extra)}', '${_absEscSafe(colabNome)}')" title="Excluir Convocação"><i class="fas fa-trash" style="color:#ef4444;"></i></button>
                    </td>
                </tr>
            `;
        });
        return;
    }

    let lista = abaAtual === 'relatorio'
        ? (window.listaRelatorioFiltrada || [])
        : (window.listaAbsenteismoFiltrada || []);

    const mapaConflitos = window.mapaConflitosAbsenteismo || {};
    if (abaAtual === 'DUPLICIDADES') {
        lista = lista.filter(item => !!mapaConflitos[item.id]);
    } else if (abaAtual !== 'todos' && abaAtual !== 'relatorio') {
        lista = lista.filter(item => item.tipo_registro === abaAtual);
    }

    if (contadorEl) {
        contadorEl.textContent = `${lista.length} registro${lista.length === 1 ? '' : 's'}`;
    }

    if (abaAtual === 'DUPLICIDADES' || (window.modoVisualizacaoAbs === 'AGRUPADO' && abaAtual !== 'relatorio')) {
        if (wrapTabela) wrapTabela.style.display = 'none';
        if (wrapAgrupado) wrapAgrupado.style.display = 'block';
        window.renderizarVisaoAgrupadaAbs(lista, abaAtual === 'DUPLICIDADES');
        return;
    }

    if (wrapTabela) wrapTabela.style.display = 'block';
    if (wrapAgrupado) wrapAgrupado.style.display = 'none';

    const ehAbaFalta = abaAtual === 'FALTA';
    let htmlHead = '';
    if (abaAtual === 'todos' || abaAtual === 'relatorio') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Tipo</th><th>Detalhes / Médico / CID</th><th>Período / Horas</th><th>Anexo</th><th>Ações</th>`;
    } else if (abaAtual === 'ATESTADO') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Período / Data Retorno</th><th>Médico e CID</th><th>Motivo</th><th>Anexo</th><th>Ações</th>`;
    } else if (abaAtual === 'LICENCA') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Tipo de Licença</th><th>Período / Retorno</th><th>Dias</th><th>Anexo</th><th>Ações</th>`;
    } else if (ehAbaFalta) {
        htmlHead = `<th style="width:36px; text-align:center;"><input type="checkbox" id="chkTodasFaltasLoteAbs" onclick="window.toggleSelecionarTodasFaltasPaginaAbs(this.checked)" title="Selecionar todas da página"></th><th>Lançado em</th><th>Colaborador</th><th>Data da Falta</th><th>Classificação</th><th>Status RH</th><th>Anexo</th><th>Ações</th>`;
    } else if (abaAtual === 'BANCO_HORAS') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Data Referência</th><th>Horas Lançadas</th><th>Motivo Lançamento</th><th>Anexo</th><th>Ações</th>`;
    }

    thead.innerHTML = htmlHead;
    tbody.innerHTML = '';

    const colSpanVazio = ehAbaFalta ? 8 : 7;
    if (lista.length === 0) {
        window.atualizarBarraPaginacaoAbs(0, 0, 0, 1);
        tbody.innerHTML = `<tr><td colspan="${colSpanVazio}" style="text-align:center; color:#94a3b8; padding: 24px;">Nenhum registro encontrado nesta visualização.</td></tr>`;
        return;
    }

    const tam = (window.paginacaoAbs && window.paginacaoAbs.itensPorPagina) || 25;
    const totalPaginas = Math.max(1, Math.ceil(lista.length / tam));
    if (window.paginacaoAbs.paginaAtual > totalPaginas) window.paginacaoAbs.paginaAtual = totalPaginas;
    const ini = (window.paginacaoAbs.paginaAtual - 1) * tam;
    const fim = ini + tam;
    const paginaLista = lista.slice(ini, fim);
    window.atualizarBarraPaginacaoAbs(lista.length, ini, fim, totalPaginas);

    const selecionadosLote = window.selecionadosLoteFaltasAbs || new Set();

    paginaLista.forEach(item => {
        let dataLancamento = '-';
        if (item.created_at) {
            const dateObj = new Date(item.created_at);
            dataLancamento = dateObj.toLocaleDateString('pt-BR') + ' às ' + dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        }

        const nomeColaborador = item.rh_colaboradores ? _absEscSafe(item.rh_colaboradores.nome) : '<span style="color:#ef4444;">Removido</span>';
        const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario
            ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}]`
            : '';

        const btnAcoes = gerarHtmlBotoesAcaoAbs(item, false);
        const btnAnexo = gerarHtmlBotaoAnexoAbs(item);
        const porSoma60 = _absEhInss60Safe(item);
        const infoSoma = window.mapaInss60DiasAbs?.porRegistroId?.[item.id] || null;
        const badgeInss = _absEhInssSafe(item) ? `<div style="margin-top:4px;">${window.gerarBadgeINSS(porSoma60, infoSoma)}</div>` : '';
        const badgeRetornoLongo = _absEhLongoSafe(item) ? `<div style="margin-top:4px;">${window.gerarBadgeStatusRetornoRH(_absStatusRetornoSafe(item))}</div>` : '';
        const badgeConflito = window.gerarBadgeConflitoLinha(item.id);
        const conflitoInfo = mapaConflitos[item.id];

        const tr = document.createElement('tr');
        if (conflitoInfo) {
            tr.className = conflitoInfo.nivel === 'EXATO' ? 'abs-row-duplicado' : 'abs-row-sobreposto';
        }

        if (abaAtual === 'todos' || abaAtual === 'relatorio') {
            const detalhesHTML = item.tipo_registro === 'ATESTADO'
                ? `<strong style="color:var(--ccol-blue-bright);"><i class="fas fa-user-md"></i> ${_absEscSafe(item.medico_nome || '-')}</strong><br><strong style="color:#f59e0b;">CID: ${_absEscSafe(item.cid || 'N/A')}</strong> - ${_absEscSafe(item.motivo || '')}`
                : `<span>${_absEscSafe(item.motivo || '-')}</span>`;

            tr.innerHTML = `
                <td style="font-size: 0.78rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b><span style="color:var(--text-secondary); font-size:0.8rem;">${mat}</span> ${nomeColaborador}</b></td>
                <td>${gerarHtmlBadgeTipoAbs(item)}</td>
                <td style="text-align:left;">${detalhesHTML}</td>
                <td>${gerarHtmlPeriodoAbs(item)}</td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        } else if (abaAtual === 'ATESTADO') {
            tr.innerHTML = `
                <td style="font-size: 0.78rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b>${mat} ${nomeColaborador}</b>${badgeConflito}</td>
                <td>
                    ${gerarHtmlPeriodoAbs(item)}
                    ${badgeInss}
                    ${badgeRetornoLongo}
                </td>
                <td style="text-align:left;"><strong style="color:#f59e0b;">CID: ${_absEscSafe(item.cid || 'N/A')}</strong><br>${_absEscSafe(item.medico_nome || '-')}</td>
                <td style="text-align:left;">${_absEscSafe(item.motivo || '-')}</td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        } else if (abaAtual === 'LICENCA') {
            tr.innerHTML = `
                <td style="font-size: 0.78rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b>${mat} ${nomeColaborador}</b>${badgeConflito}</td>
                <td><span style="background:rgba(168,85,247,0.2); color:#d8b4fe; border:1px solid rgba(168,85,247,0.4); padding:3px 8px; border-radius:12px; font-size:0.78rem; font-weight:bold;">${_absEscSafe(item.motivo || 'Licença')}</span></td>
                <td>${gerarHtmlPeriodoAbs(item)}</td>
                <td><strong style="color:#d8b4fe;">${item.dias_afastamento || 1} dia(s)</strong></td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        } else if (ehAbaFalta) {
            const statusRh = item.status_rh || 'Pendente';
            const corStatus = statusRh === 'Tratado' ? 'var(--ccol-green-bright)' : (statusRh === 'Pendente' ? '#f59e0b' : '#3b82f6');
            const marcado = selecionadosLote.has(String(item.id)) ? 'checked' : '';
            const selectStatus = `<select class="dark-select" onchange="window.alterarStatusRH('${item.id}', this.value)" style="background: rgba(0,0,0,0.3); color: ${corStatus}; border: 1px solid ${corStatus}; padding: 4px; border-radius: 4px; font-weight: bold; outline: none;">
                <option value="Pendente" style="background-color: #1e293b; color: #ffffff;" ${statusRh === 'Pendente' ? 'selected' : ''}>Pendente</option>
                <option value="Aprovado" style="background-color: #1e293b; color: #ffffff;" ${statusRh === 'Aprovado' ? 'selected' : ''}>Aprovado</option>
                <option value="Tratado" style="background-color: #1e293b; color: #ffffff;" ${statusRh === 'Tratado' ? 'selected' : ''}>Tratado</option>
            </select>`;

            tr.innerHTML = `
                <td style="text-align:center;"><input type="checkbox" class="chk-falta-lote-abs" data-id="${item.id}" ${marcado} onclick="window.toggleSelecionarFaltaLoteAbs('${item.id}', this.checked)"></td>
                <td style="font-size: 0.78rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b>${mat} ${nomeColaborador}</b>${badgeConflito}</td>
                <td>${gerarHtmlPeriodoAbs(item)}</td>
                <td style="text-align:left;">${_absEscSafe(item.motivo || '-')}</td>
                <td>${selectStatus}</td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        } else if (abaAtual === 'BANCO_HORAS') {
            tr.innerHTML = `
                <td style="font-size: 0.78rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b>${mat} ${nomeColaborador}</b>${badgeConflito}</td>
                <td>${gerarHtmlPeriodoAbs(item)}</td>
                <td><span style="color:var(--ccol-green-bright); font-weight:bold;">${item.quantidade_horas} hrs</span></td>
                <td style="text-align:left;">${_absEscSafe(item.motivo || '-')}</td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        }

        tbody.appendChild(tr);
    });
};