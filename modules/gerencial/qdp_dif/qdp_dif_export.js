// ==========================================
// modules/gerencial/qdp_dif/qdp_dif_export.js
// RENDERIZAÇÃO DO PAINEL, TABELA PRINCIPAL,
// RESUMO EXECUTIVO (E-MAIL) E EXPORTAÇÃO EXCEL
// ==========================================

window.atualizarPainelQdpDif = function() {
    const r = window.qdpResumoCache;
    if (!r) return;

    const fmtMoney = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const fmtNum = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    document.getElementById('kpi-total-qdp').innerText = r.totalQdp.toLocaleString('pt-BR');
    document.getElementById('sub-vol-qdp').innerText = `Volume QDP: ${fmtNum(r.somaVolQdp)} m³`;

    document.getElementById('kpi-total-sist').innerText = r.totalSgf.toLocaleString('pt-BR');
    document.getElementById('sub-batidas-sist').innerText = `Conciliadas OK: ${r.countOk.toLocaleString('pt-BR')} viagens`;

    document.getElementById('kpi-faltantes-sgf').innerText = r.countFaltantesSgf.toLocaleString('pt-BR');
    document.getElementById('kpi-faltantes-qdp').innerText = r.countFaltantesQdp.toLocaleString('pt-BR');
    document.getElementById('kpi-divergentes').innerText = r.countDivergentes.toLocaleString('pt-BR');

    if (typeof window.atualizarBannerCentro2205Qdp === 'function') {
        window.atualizarBannerCentro2205Qdp();
    }

    document.getElementById('periodoQdpIdentificado').innerText = r.metaInfo.periodoStr;
    document.getElementById('valTotalCalculadoSgf').innerText = fmtMoney(r.somaCalculadoSgf);
    document.getElementById('valTotalBrutoQdp').innerText = fmtMoney(r.somaBrutoQdp);
    document.getElementById('valTotalLiqQdp').innerText = fmtMoney(r.somaLiqQdp);

    const descontoQdp = r.somaBrutoQdp - r.somaLiqQdp;
    const elDesconto = document.getElementById('valDescontoIndevidoQdp');
    if (elDesconto) {
        elDesconto.innerText = `-${fmtMoney(Math.abs(descontoQdp))}`;
    }

    const isLiquido = r.modoColunaValor === 'LIQUIDO';
    const valorQdpBase = isLiquido ? r.somaLiqQdp : r.somaBrutoQdp;
    const difQdpMenosSgf = valorQdpBase - r.somaCalculadoSgf;
    const difSgfMenosQdp = r.somaCalculadoSgf - valorQdpBase;

    const lblTitDif = document.getElementById('lblTituloDiferencaFin');
    if (lblTitDif) {
        lblTitDif.innerText = isLiquido ? 'Diferença (QDP Líquido vs SGC)' : 'Diferença (QDP Condição vs SGC)';
    }

    const thDif = document.getElementById('thColunaDifValor');
    if (thDif) {
        thDif.innerHTML = isLiquido
            ? `Dif. R$<br><span class="text-[9px] text-amber-400">(Líq. QDP - SGC)</span>`
            : `Dif. R$<br><span class="text-[9px] text-sky-400">(Cond. QDP - SGC)</span>`;
    }

    const boxCond = document.getElementById('boxCardCondicaoQdp');
    const boxLiq = document.getElementById('boxCardLiquidoQdp');
    if (boxCond && boxLiq) {
        if (isLiquido) {
            boxLiq.className = "border-r border-slate-700/50 pr-2 bg-amber-500/10 rounded-lg py-1 ring-1 ring-amber-500/40";
            boxCond.className = "border-r border-slate-700/50 pr-2 opacity-80";
        } else {
            boxCond.className = "border-r border-slate-700/50 pr-2 bg-sky-500/10 rounded-lg py-1 ring-1 ring-sky-500/40";
            boxLiq.className = "border-r border-slate-700/50 pr-2 opacity-80";
        }
    }

    const elDif = document.getElementById('valDiferencaFinanceira');
    const elSubDif = document.getElementById('subDiferencaFinanceira');
    if (elDif) {
        elDif.innerText = `${difQdpMenosSgf >= 0 ? '+' : ''}${fmtMoney(difQdpMenosSgf)}`;
        elDif.className = `text-base font-black font-mono mt-1 ${Math.abs(difQdpMenosSgf) < 5 ? 'text-emerald-400' : (difQdpMenosSgf > 0 ? 'text-sky-400' : 'text-rose-400')}`;
    }
    if (elSubDif) {
        if (difSgfMenosQdp > 5) {
            elSubDif.innerText = `SGC - QDP: Falta ${fmtMoney(difSgfMenosQdp)}`;
            elSubDif.className = "text-[10px] font-mono text-rose-300 font-bold mt-0.5";
        } else if (difSgfMenosQdp < -5) {
            elSubDif.innerText = `QDP acima do SGC em ${fmtMoney(Math.abs(difSgfMenosQdp))}`;
            elSubDif.className = "text-[10px] font-mono text-sky-300 font-bold mt-0.5";
        } else {
            elSubDif.innerText = `Valores conciliados`;
            elSubDif.className = "text-[10px] font-mono text-emerald-400 mt-0.5";
        }
    }

    const painelCausas = document.getElementById('painelCausasRaizQdp');
    if (painelCausas) {
        painelCausas.classList.remove('hidden');
        const qtdCorteLiq = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('DESCONTO_LIQUIDO')).length;
        const qtdReajuste = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('REAJUSTE_TARIFA')).length;
        const qtdErroTarifa = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('TARIFA')).length;
        const qtdErroDist = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('DISTANCIA')).length;

        document.getElementById('causa-val-liquido').innerText = `-${fmtMoney(Math.abs(descontoQdp))}`;
        document.getElementById('causa-qtd-liquido').innerText = `${qtdCorteLiq} viagens com desconto`;

        const elValReaj = document.getElementById('causa-val-reajuste');
        const elQtdReaj = document.getElementById('causa-qtd-reajuste');
        if (elValReaj) elValReaj.innerText = `${(r.impFinanceiroReajuste || 0) >= 0 ? '+' : ''}${fmtMoney(r.impFinanceiroReajuste || 0)}`;
        if (elQtdReaj) elQtdReaj.innerText = `${qtdReajuste} viagens c/ tarifa antiga`;

        document.getElementById('causa-val-tarifa').innerText = `${(r.impFinanceiroTarifa || 0) >= 0 ? '+' : ''}${fmtMoney(r.impFinanceiroTarifa || 0)}`;
        document.getElementById('causa-qtd-tarifa').innerText = `${qtdErroTarifa} viagens com tarifa dif.`;

        document.getElementById('causa-val-distancia').innerText = `${qtdErroDist} viagens`;
        document.getElementById('causa-qtd-distancia').innerText = `Divergência de km Asf/Ter`;

        document.getElementById('causa-val-faltam-qdp').innerText = `-${fmtMoney(r.impFinanceiroFaltamQdp || 0)}`;
        document.getElementById('causa-qtd-faltam-qdp').innerText = `${r.countFaltantesQdp} viagens não pagas`;

        document.getElementById('causa-val-faltam-sgf').innerText = `+${fmtMoney(r.impFinanceiroFaltamSgf || 0)}`;
        document.getElementById('causa-qtd-faltam-sgf').innerText = `${r.countFaltantesSgf} viagens só no QDP`;
    }

    const qtd2205 = (window.qdpViagensCentro2205 || []).length;
    const infoAba = document.getElementById('infoAbaLidaQdp');
    if (infoAba) {
        const nomeCol = isLiquido ? 'Valor líquido (c/ desconto)' : 'Valor condição (s/ desconto)';
        const info2205 = qtd2205 > 0 ? ` | Centro 2205 segregado: ${qtd2205} viagens` : '';
        infoAba.innerText = `Arquivo: ${r.metaInfo.fileName} | Base Cálculo: ${nomeCol} | Asfalto/Terra: ${r.desinvertido ? 'Desinvertido' : 'Original'}${info2205}`;
    }

    document.getElementById('btnResumoEmailQdp')?.classList.remove('hidden');
    document.getElementById('btnExportarQdpDif')?.classList.remove('hidden');
    document.getElementById('btnLimparCacheQdp')?.classList.remove('hidden');

    popularFiltroUpsQdp();
    window.renderizarTabelaQdp();
};

function popularFiltroUpsQdp() {
    const selectUp = document.getElementById('filtroUpQdp');
    if (!selectUp) return;

    const ups = new Set();
    window.qdpResultadoConciliacao.forEach(item => {
        if (item.up && item.up !== '-') ups.add(item.up);
    });

    const valAtual = selectUp.value;
    let html = '<option value="">Todas as UPs</option>';
    Array.from(ups).sort().forEach(u => {
        html += `<option value="${u}">${u}</option>`;
    });
    selectUp.innerHTML = html;
    if (valAtual && ups.has(valAtual)) selectUp.value = valAtual;
}

window.filtrarPorCardQdp = function(statusDesejado) {
    const selectStatus = document.getElementById('filtroStatusQdp');
    const selectMotivo = document.getElementById('filtroMotivoQdp');
    if (selectMotivo) selectMotivo.value = '';
    if (selectStatus) {
        selectStatus.value = statusDesejado;
        window.renderizarTabelaQdp();
    }
};

window.filtrarPorMotivoDiretoQdp = function(motivoDesejado) {
    const selectStatus = document.getElementById('filtroStatusQdp');
    const selectMotivo = document.getElementById('filtroMotivoQdp');
    if (selectStatus) selectStatus.value = 'TODOS';
    if (selectMotivo) {
        selectMotivo.value = motivoDesejado;
        window.renderizarTabelaQdp();
    }
};

window.renderizarTabelaQdp = function() {
    const tbody = document.getElementById('tbodyQdpDif');
    if (!tbody) return;

    if (!window.qdpResultadoConciliacao || window.qdpResultadoConciliacao.length === 0) {
        tbody.innerHTML = `<tr><td colspan="15" class="text-center p-10 text-slate-500 font-medium">Nenhum dado importado ainda.</td></tr>`;
        return;
    }

    const filtroStatus = document.getElementById('filtroStatusQdp')?.value || 'TODOS';
    const filtroMotivo = document.getElementById('filtroMotivoQdp')?.value || '';
    const filtroUp = document.getElementById('filtroUpQdp')?.value || '';
    const termoBusca = (document.getElementById('inputBuscaQdp')?.value || '').trim().toUpperCase();

    const filtrados = window.qdpResultadoConciliacao.filter(item => {
        if (filtroStatus === 'PROBLEMAS' && item.status === 'OK') return false;
        if (filtroStatus !== 'TODOS' && filtroStatus !== 'PROBLEMAS' && item.status !== filtroStatus) return false;

        if (filtroMotivo && (!item.flagsErro || !item.flagsErro.includes(filtroMotivo))) return false;
        if (filtroUp && item.up !== filtroUp) return false;

        if (termoBusca) {
            const matchMov = String(item.nrMovimento).toUpperCase().includes(termoBusca);
            const matchPlaca = String(item.placa).toUpperCase().includes(termoBusca);
            const matchUp = String(item.up).toUpperCase().includes(termoBusca);
            if (!matchMov && !matchPlaca && !matchUp) return false;
        }
        return true;
    });

    const lblCount = document.getElementById('contadorLinhasQdp');
    if (lblCount) lblCount.innerText = `${filtrados.length.toLocaleString('pt-BR')} registros exibidos`;

    if (filtrados.length === 0) {
        tbody.innerHTML = `<tr><td colspan="15" class="text-center p-8 text-slate-500 font-medium">Nenhuma viagem encontrada para os filtros selecionados.</td></tr>`;
        return;
    }

    const fmtMoney = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const isLiquido = (window.qdpResumoCache?.modoColunaValor || 'LIQUIDO') === 'LIQUIDO';

    const rowsHtml = filtrados.map(q => {
        let badgeClass = '';
        if (q.status === 'OK') badgeClass = 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50';
        else if (q.usouTarifaAntigaReajuste) badgeClass = 'bg-orange-500/20 text-orange-300 border-orange-500/60';
        else if (q.status === 'DIVERGENTE') badgeClass = 'bg-amber-500/20 text-amber-400 border-amber-500/50';
        else if (q.status === 'FALTANTE_SGF') badgeClass = 'bg-rose-500/20 text-rose-400 border-rose-500/50';
        else badgeClass = 'bg-purple-500/20 text-purple-400 border-purple-500/50';

        const errVol = q.status === 'DIVERGENTE' && Math.abs(q.volume - q.sist_volume) > 0.2;
        const errAsf = q.status === 'DIVERGENTE' && Math.abs(q.asfalto - q.sist_asfalto) > 0.5;
        const errTer = q.status === 'DIVERGENTE' && Math.abs(q.terra - q.sist_terra) > 0.5;
        const errTar = q.status === 'DIVERGENTE' && q.sist_tarifa > 0 && Math.abs(q.tarifa - q.sist_tarifa) > 0.05;

        const strVol = q.status === 'FALTANTE_SGF'
            ? `${q.volume.toFixed(2)} / <span class="text-rose-400">Falta</span>`
            : (q.status === 'FALTANTE_QDP'
                ? `<span class="text-purple-400">Falta</span> / ${q.sist_volume.toFixed(2)}`
                : `<span class="${errVol ? 'text-amber-400 font-bold' : ''}">${q.volume.toFixed(2)} / ${q.sist_volume.toFixed(2)}</span>`);

        const strAsf = q.status === 'FALTANTE_SGF'
            ? `${q.asfalto.toFixed(2)} / -`
            : (q.status === 'FALTANTE_QDP'
                ? `- / ${q.sist_asfalto.toFixed(2)}`
                : `<span class="${errAsf ? 'text-amber-400 font-bold' : ''}">${q.asfalto.toFixed(2)} / ${q.sist_asfalto.toFixed(2)}</span>`);

        const strTer = q.status === 'FALTANTE_SGF'
            ? `${q.terra.toFixed(2)} / -`
            : (q.status === 'FALTANTE_QDP'
                ? `- / ${q.sist_terra.toFixed(2)}`
                : `<span class="${errTer ? 'text-amber-400 font-bold' : ''}">${q.terra.toFixed(2)} / ${q.sist_terra.toFixed(2)}</span>`);

        const strTarQdp = q.status === 'FALTANTE_QDP' ? '-' : fmtMoney(q.tarifa);
        const strTarSgf = q.sist_tarifa > 0 ? fmtMoney(q.sist_tarifa) : '-';

        const strValCondicao = q.status === 'FALTANTE_QDP' ? '-' : fmtMoney(q.valorBrutoQdp);
        const strValLiquido = q.status === 'FALTANTE_QDP' ? '-' : fmtMoney(q.valorLiquido);
        const strValSgf = q.status === 'FALTANTE_SGF' ? '-' : fmtMoney(q.sist_valor);

        const corDif = Math.abs(q.difValor) < 1.5 ? 'text-slate-400' : (q.difValor > 0 ? 'text-sky-400 font-bold' : 'text-rose-400 font-bold');

        return `<tr class="hover:bg-slate-700/30 transition-colors divide-x divide-slate-800/60">
            <td class="px-3 py-2.5 text-center whitespace-nowrap"><span class="px-2 py-0.5 text-[10px] font-bold rounded border ${badgeClass}">${q.statusLabel}</span></td>
            <td class="px-3 py-2.5 text-center font-mono text-white font-bold whitespace-nowrap">${q.nrMovimento}</td>
            <td class="px-3 py-2.5 text-center font-mono text-slate-300 whitespace-nowrap">${q.dataStr}</td>
            <td class="px-3 py-2.5 text-center whitespace-nowrap">
                <span class="bg-slate-900 px-2 py-0.5 rounded border border-slate-700 text-sky-400 font-mono font-bold">${q.placa}</span>
            </td>
            <td class="px-3 py-2.5 text-center font-mono text-emerald-400 font-bold whitespace-nowrap">${q.up || '-'}</td>
            <td class="px-3 py-2.5 text-center font-mono whitespace-nowrap">${strVol}</td>
            <td class="px-3 py-2.5 text-center font-mono whitespace-nowrap">${strAsf}</td>
            <td class="px-3 py-2.5 text-center font-mono whitespace-nowrap">${strTer}</td>
            <td class="px-3 py-2.5 text-center font-mono font-bold text-sky-300 whitespace-nowrap">${strTarQdp}</td>
            <td class="px-3 py-2.5 text-center font-mono font-bold ${errTar ? (q.usouTarifaAntigaReajuste ? 'text-orange-400' : 'text-amber-400') : 'text-emerald-400'} whitespace-nowrap" title="Tabela aplicada: ${q.tabelaAplicada || '-'}">${strTarSgf}</td>
            <td class="px-3 py-2.5 text-center font-mono whitespace-nowrap ${!isLiquido ? 'text-white font-bold bg-sky-500/5' : 'text-slate-400'}">${strValCondicao}</td>
            <td class="px-3 py-2.5 text-center font-mono whitespace-nowrap ${isLiquido ? 'text-amber-300 font-bold bg-amber-500/5' : 'text-slate-400'}">${strValLiquido}</td>
            <td class="px-3 py-2.5 text-center font-mono font-bold text-emerald-400 whitespace-nowrap">${strValSgf}</td>
            <td class="px-3 py-2.5 text-center font-mono whitespace-nowrap ${corDif}">${q.difValor >= 0 ? '+' : ''}${fmtMoney(q.difValor)}</td>
            <td class="px-3 py-2.5 text-[11px] font-semibold ${q.status === 'OK' ? 'text-slate-400' : (q.usouTarifaAntigaReajuste ? 'text-orange-300' : 'text-amber-300')}">${q.motivo}</td>
        </tr>`;
    }).join('');

    tbody.innerHTML = rowsHtml;
};

// =========================================================
// AGRUPAMENTO POR UP E GERADOR DE RESUMO EXECUTIVO
// =========================================================
function montarDadosAgrupadosPorUp() {
    const mapaUp = {};
    window.qdpResultadoConciliacao.forEach(q => {
        const up = q.up || 'SEM UP';
        if (!mapaUp[up]) {
            mapaUp[up] = {
                up,
                municipio: q.municipio || '-',
                viagensQdp: 0,
                viagensSgf: 0,
                faltantesSgf: 0,
                faltantesQdp: 0,
                divergentes: 0,
                volQdp: 0,
                volSgf: 0,
                asfaltoQdp: q.asfalto || 0,
                terraQdp: q.terra || 0,
                asfaltoSgf: q.sist_asfalto || 0,
                terraSgf: q.sist_terra || 0,
                tarifaQdp: q.tarifa || 0,
                nossaTarifa: q.sist_tarifa || 0,
                valorCondicaoQdp: 0,
                valorLiquidoQdp: 0,
                valorSgf: 0,
                difValorEscolhido: 0
            };
        }
        const m = mapaUp[up];
        if (q.status !== 'FALTANTE_QDP') {
            m.viagensQdp++;
            m.volQdp += q.volume;
            m.valorCondicaoQdp += q.valorBrutoQdp;
            m.valorLiquidoQdp += q.valorLiquido;
            if (q.asfalto > 0) m.asfaltoQdp = q.asfalto;
            if (q.terra > 0) m.terraQdp = q.terra;
            if (q.tarifa > 0) m.tarifaQdp = q.tarifa;
        }
        if (q.status !== 'FALTANTE_SGF') {
            m.viagensSgf++;
            m.volSgf += q.sist_volume;
            m.valorSgf += q.sist_valor;
            if (q.sist_asfalto > 0) m.asfaltoSgf = q.sist_asfalto;
            if (q.sist_terra > 0) m.terraSgf = q.sist_terra;
            if (q.sist_tarifa > 0) m.nossaTarifa = q.sist_tarifa;
        }
        if (q.status === 'FALTANTE_SGF') m.faltantesSgf++;
        if (q.status === 'FALTANTE_QDP') m.faltantesQdp++;
        if (q.status === 'DIVERGENTE') m.divergentes++;
        m.difValorEscolhido += q.difValor;
    });
    return Object.values(mapaUp).sort((a, b) => Math.abs(b.difValorEscolhido) - Math.abs(a.difValorEscolhido));
}

window.abrirModalResumoEmailQdp = function() {
    const r = window.qdpResumoCache;
    if (!r) return;

    const fmtMoney = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const fmtNum = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const qtdErroDist = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('DISTANCIA')).length;
    const qtdReajuste = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('REAJUSTE_TARIFA')).length;
    const qtdErroTarifa = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('TARIFA')).length;
    const qtdErroVol = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('VOLUME')).length;
    const qtdCorteLiq = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('DESCONTO_LIQUIDO')).length;

    const difLiquidoVsSgf = r.somaLiqQdp - r.somaCalculadoSgf;
    const faltaPagarLiquido = r.somaCalculadoSgf - r.somaLiqQdp;
    const difCondicaoVsSgf = r.somaBrutoQdp - r.somaCalculadoSgf;
    const descontoEntreCondicaoELiquido = r.somaBrutoQdp - r.somaLiqQdp;

    const resumoUps = montarDadosAgrupadosPorUp();
    const s2205 = typeof window.calcularEstatisticas2205 === 'function'
        ? window.calcularEstatisticas2205(window.qdpViagensCentro2205 || [])
        : (r.stats2205 || { totalQtd: 0, totalVol: 0, totalVal: 0, faltaQtd: 0, faltaVal: 0 });

    let linhasUpHtml = resumoUps.map(u => {
        const difLiqSgf = u.valorLiquidoQdp - u.valorSgf;
        const difCondSgf = u.valorCondicaoQdp - u.valorSgf;
        return `<tr>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; font-weight:bold;">${u.up}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${u.municipio}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${u.viagensQdp} / ${u.viagensSgf}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${fmtNum(u.volQdp)} / ${fmtNum(u.volSgf)}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${u.asfaltoQdp.toFixed(1)} / ${u.asfaltoSgf.toFixed(1)}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${u.terraQdp.toFixed(1)} / ${u.terraSgf.toFixed(1)}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${fmtMoney(u.tarifaQdp)}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; font-weight:bold; color:#047857;">${fmtMoney(u.nossaTarifa)}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; font-weight:bold;">${fmtMoney(u.valorSgf)}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${fmtMoney(u.valorCondicaoQdp)}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; color:#b45309; font-weight:bold;">${fmtMoney(u.valorLiquidoQdp)}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; color:${difCondSgf < 0 ? '#be123c' : '#0369a1'}; font-weight:bold;">${fmtMoney(difCondSgf)}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; color:${difLiqSgf < 0 ? '#be123c' : '#0369a1'}; font-weight:bold;">${fmtMoney(difLiqSgf)}</td>
        </tr>`;
    }).join('');

    const bloco2205Html = (s2205.totalQtd > 0)
        ? `<p style="margin: 0 0 12px 0; padding: 8px 10px; background: #f0f9ff; border: 1px solid #7dd3fc; border-radius: 6px; color: #0c4a6e; font-size: 11px;">
                <b>Nota — Regime Especial (Centro Florestal 2205 / Emissão de NF):</b> ${s2205.totalQtd} viagem(ns) (${fmtNum(s2205.totalVol)} m³ | Total SGC: ${fmtMoney(s2205.totalVal)} | Falta Emitir NF: ${s2205.faltaQtd} viagens / ${fmtMoney(s2205.faltaVal)}) foram segregadas em relatório à parte e não compõem a diferença abaixo.
           </p>`
        : '';

    const tabelaHtmlEmail = `
        <div id="conteudoHtmlCopiavelEmail" style="font-family: Arial, sans-serif; font-size: 12px; color: #1e293b; background: #ffffff; padding: 16px; border-radius: 8px;">
            <h3 style="margin: 0 0 10px 0; color: #0f172a; font-size: 15px; border-bottom: 2px solid #0f172a; padding-bottom: 6px;">
                RESUMO EXECUTIVO DE AUDITORIA: QDP SUZANO vs SGC SERRANALOG (${r.metaInfo.periodoStr})
            </h3>
            ${bloco2205Html}
            <table style="border-collapse: collapse; width: 100%; margin-bottom: 16px; font-size: 12px;">
                <thead>
                    <tr style="background-color: #0f172a; color: #ffffff;">
                        <th style="border:1px solid #334155; padding:8px; text-align:left;">INDICADOR FINANCEIRO / OPERACIONAL</th>
                        <th style="border:1px solid #334155; padding:8px; text-align:center;">NOSSO SGC (DEVERIA SER)</th>
                        <th style="border:1px solid #334155; padding:8px; text-align:center;">QDP VALOR CONDIÇÃO (S/ DESC.)</th>
                        <th style="border:1px solid #334155; padding:8px; text-align:center;">QDP VALOR LÍQUIDO (CONSIDERADO)</th>
                        <th style="border:1px solid #334155; padding:8px; text-align:center;">DIFERENÇA (LÍQUIDO - SGC)</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td style="border:1px solid #cbd5e1; padding:7px 8px; font-weight:bold;">Faturamento Total Apurado (R$)</td>
                        <td style="border:1px solid #cbd5e1; padding:7px 8px; text-align:center; font-weight:bold; color:#047857;">${fmtMoney(r.somaCalculadoSgf)}</td>
                        <td style="border:1px solid #cbd5e1; padding:7px 8px; text-align:center; font-weight:bold;">${fmtMoney(r.somaBrutoQdp)}</td>
                        <td style="border:1px solid #cbd5e1; padding:7px 8px; text-align:center; font-weight:bold; color:#b45309;">${fmtMoney(r.somaLiqQdp)}</td>
                        <td style="border:1px solid #cbd5e1; padding:7px 8px; text-align:center; font-weight:bold; color:#be123c; background:#ffe4e6;">${fmtMoney(difLiquidoVsSgf)} (Falta ${fmtMoney(faltaPagarLiquido)})</td>
                    </tr>
                    <tr>
                        <td style="border:1px solid #cbd5e1; padding:7px 8px; font-weight:bold;">Quantidade de Viagens / Volume (m³)</td>
                        <td style="border:1px solid #cbd5e1; padding:7px 8px; text-align:center;">${r.totalSgf} viagens (${fmtNum(r.somaVolSgf || 0)} m³)</td>
                        <td style="border:1px solid #cbd5e1; padding:7px 8px; text-align:center;" colspan="2">${r.totalQdp} viagens (${fmtNum(r.somaVolQdp)} m³)</td>
                        <td style="border:1px solid #cbd5e1; padding:7px 8px; text-align:center; font-weight:bold;">Faltam no QDP: ${r.countFaltantesQdp} | Faltam no SGC: ${r.countFaltantesSgf}</td>
                    </tr>
                    <tr>
                        <td style="border:1px solid #cbd5e1; padding:7px 8px; font-weight:bold;">Diagnóstico das Divergências</td>
                        <td style="border:1px solid #cbd5e1; padding:7px 8px; text-align:center;" colspan="4">
                            <b>Tarifa Antiga (Pós-Reajuste):</b> ${qtdReajuste} viagens (${fmtMoney(r.impFinanceiroReajuste || 0)}) |
                            <b>Corte no Valor Líquido:</b> -${fmtMoney(descontoEntreCondicaoELiquido)} (${qtdCorteLiq} viagens) |
                            <b>Erros Tarifa:</b> ${qtdErroTarifa} |
                            <b>Erros Distância:</b> ${qtdErroDist}
                        </td>
                    </tr>
                </tbody>
            </table>

            <h4 style="margin: 12px 0 6px 0; color: #0f172a; font-size: 13px;">QUADRO COMPARATIVO POR UP / PROJETO:</h4>
            <table style="border-collapse: collapse; width: 100%; font-size: 11px;">
                <thead>
                    <tr style="background-color: #1e293b; color: #ffffff;">
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">UP</th>
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">Município</th>
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">Viagens (QDP/SGC)</th>
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">Volume m³ (QDP/SGC)</th>
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">Asfalto km (QDP/SGC)</th>
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">Terra km (QDP/SGC)</th>
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">Tarifa QDP</th>
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">Nossa Tarifa</th>
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">Nosso Valor SGC</th>
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">QDP Condição</th>
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">QDP Líquido</th>
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">Dif (Cond - SGC)</th>
                        <th style="border:1px solid #334155; padding:6px; text-align:center;">Dif (Líq - SGC)</th>
                    </tr>
                </thead>
                <tbody>
                    ${linhasUpHtml}
                </tbody>
            </table>
        </div>
    `;

    const containerHtml = document.getElementById('containerTabelaHtmlEmail');
    if (containerHtml) containerHtml.innerHTML = tabelaHtmlEmail;

    let linhasUpTexto = resumoUps.map(u => {
        const difTar = u.tarifaQdp - u.nossaTarifa;
        return `  • UP ${u.up.padEnd(7, ' ')} | Viagens (QDP: ${u.viagensQdp} / SGC: ${u.viagensSgf}) | Dist. QDP (Asf: ${u.asfaltoQdp.toFixed(1)} / Ter: ${u.terraQdp.toFixed(1)} km) vs SGC (Asf: ${u.asfaltoSgf.toFixed(1)} / Ter: ${u.terraSgf.toFixed(1)} km) | Tarifa QDP: ${fmtMoney(u.tarifaQdp)} vs Nossa Tarifa: ${fmtMoney(u.nossaTarifa)} (Dif: ${fmtMoney(difTar)}) | Nosso SGC: ${fmtMoney(u.valorSgf)} | QDP Condição: ${fmtMoney(u.valorCondicaoQdp)} | QDP Líquido: ${fmtMoney(u.valorLiquidoQdp)}`;
    }).join('\n');

    const listaFaltantesQdp = window.qdpResultadoConciliacao.filter(x => x.status === 'FALTANTE_QDP');
    const listaFaltantesSgf = window.qdpResultadoConciliacao.filter(x => x.status === 'FALTANTE_SGF');

    let blocoFaltantes = '';
    if (listaFaltantesQdp.length > 0) {
        blocoFaltantes += `\n4. VIAGENS REALIZADAS (SGC) QUE NÃO CONSTAM NO QDP (${listaFaltantesQdp.length} viagens - Impacto: -${fmtMoney(r.impFinanceiroFaltamQdp || 0)}):\n`;
        blocoFaltantes += listaFaltantesQdp.slice(0, 25).map(v => `  - Mov: ${v.nrMovimento} | Data: ${v.dataStr} | Placa: ${v.placa} | UP: ${v.up} | Vol: ${v.sist_volume.toFixed(2)} m³ | Valor SGC: ${fmtMoney(v.sist_valor)}`).join('\n');
        if (listaFaltantesQdp.length > 25) blocoFaltantes += `\n  (... e mais ${listaFaltantesQdp.length - 25} viagens na aba '4. Viagens Faltantes' da planilha anexa)`;
    }
    if (listaFaltantesSgf.length > 0) {
        blocoFaltantes += `\n\n5. VIAGENS NO QDP NÃO LOCALIZADAS NO SGC (${listaFaltantesSgf.length} viagens):\n`;
        blocoFaltantes += listaFaltantesSgf.slice(0, 25).map(v => `  - Mov: ${v.nrMovimento} | Data: ${v.dataStr} | Placa: ${v.placa} | UP: ${v.up} | Vol: ${v.volume.toFixed(2)} m³ | Valor Condição QDP: ${fmtMoney(v.valorBrutoQdp)}`).join('\n');
    }

    const bloco2205Texto = (s2205.totalQtd > 0)
        ? `\n* NOTA (CENTRO FLORESTAL 2205 - REGIME NF): ${s2205.totalQtd} viagem(ns) (${fmtNum(s2205.totalVol)} m³ | Total Base NF: ${fmtMoney(s2205.totalVal)} | Falta Emitir NF: ${s2205.faltaQtd} viagens / ${fmtMoney(s2205.faltaVal)}) foram segregadas fora da conta da diferença e constam em relatório à parte.\n`
        : '';

    const textoEmail = `Prezados,

Segue o Resumo Executivo da Auditoria e Conciliação do QDP (${r.metaInfo.periodoStr}), cruzando os dados enviados pela Suzano com o nosso controle operacional SGC e Tarifador Vigente (por data de vigência):
${bloco2205Texto}
================================================================================
1. SÍNTESE FINANCEIRA DIRETA (POR QUE OS VALORES NÃO BATEM)
================================================================================
  • Nosso Valor SGC (Deveria Ser): ................... ${fmtMoney(r.somaCalculadoSgf)}
  • Valor QDP (Coluna 'Valor condição' s/ desconto): . ${fmtMoney(r.somaBrutoQdp)}
  • Valor Líquido QDP (Coluna 'Valor líquido' pago): . ${fmtMoney(r.somaLiqQdp)}
  ------------------------------------------------------------------------------
  ► DIFERENÇA (Nosso SGC - Valor Líquido QDP): ....... Falta pagar ${fmtMoney(faltaPagarLiquido)} (${fmtMoney(difLiquidoVsSgf)})
  ► Viagens com Tarifa Antiga (Pós-Reajuste): ........ ${qtdReajuste} viagens (Impacto: ${fmtMoney(r.impFinanceiroReajuste || 0)})
  ► Desconto aplicado no QDP (Condição - Líquido): ... -${fmtMoney(descontoEntreCondicaoELiquido)} (em ${qtdCorteLiq} viagens)
  ► Diferença se usado 'Valor condição' (Cond - SGC):  ${difCondicaoVsSgf >= 0 ? '+' : ''}${fmtMoney(difCondicaoVsSgf)}

================================================================================
2. BALANÇO DE VIAGENS E CAUSAS OPERACIONAIS (${r.metaInfo.periodoStr})
================================================================================
  • Viagens no QDP: ${r.totalQdp.toLocaleString('pt-BR')} viagens (${fmtNum(r.somaVolQdp)} m³)
  • Viagens no SGC: ${r.totalSgf.toLocaleString('pt-BR')} viagens (${fmtNum(r.somaVolSgf || 0)} m³)
  • Viagens Faltando no QDP (Realizadas no SGC): ${r.countFaltantesQdp} viagens (-${fmtMoney(r.impFinanceiroFaltamQdp || 0)})
  • Viagens Faltando no SGC (Apenas no QDP):     ${r.countFaltantesSgf} viagens (+${fmtMoney(r.impFinanceiroFaltamSgf || 0)})
  • Viagens com Tarifa Antiga (Reajuste):        ${qtdReajuste} viagens (Impacto: ${fmtMoney(r.impFinanceiroReajuste || 0)})
  • Viagens com Divergência de Tarifa (R$/m³):   ${qtdErroTarifa} viagens (Impacto: ${fmtMoney(r.impFinanceiroTarifa || 0)})
  • Viagens com Divergência de Distância (km):   ${qtdErroDist} viagens
  • Viagens com Divergência de Volume (m³):      ${qtdErroVol} viagens (Impacto: ${fmtMoney(r.impFinanceiroVolume || 0)})

================================================================================
3. RESUMO TABULADO POR UP / PROJETO
================================================================================
${linhasUpTexto}
${blocoFaltantes}

Segue em anexo a planilha Excel devidamente tabulada, formatada em moeda (R$) e separada em abas para validação.

Atenciosamente,
Gestão Florestal - Serranalog`;

    const textarea = document.getElementById('textoResumoEmailQdp');
    if (textarea) textarea.value = textoEmail;

    const modal = document.getElementById('modalResumoEmailQdp');
    if (modal) {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }
};

window.fecharModalResumoEmailQdp = function() {
    const modal = document.getElementById('modalResumoEmailQdp');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
};

window.copiarTabelaHtmlEmailQdp = function() {
    const el = document.getElementById('conteudoHtmlCopiavelEmail');
    if (!el) return;
    try {
        const blobHtml = new Blob([el.outerHTML], { type: 'text/html' });
        const blobText = new Blob([el.innerText], { type: 'text/plain' });
        const item = new ClipboardItem({ 'text/html': blobHtml, 'text/plain': blobText });
        navigator.clipboard.write([item]).then(() => {
            if (typeof Swal !== 'undefined') {
                Swal.fire({
                    icon: 'success',
                    title: 'Tabela Formatada Copiada!',
                    text: 'Cole diretamente no corpo do seu e-mail (Ctrl+V) com todas as bordas e cores.',
                    timer: 2400,
                    showConfirmButton: false,
                    background: '#1e293b',
                    color: '#f8fafc'
                });
            } else {
                alert("Tabela copiada! Cole no seu e-mail com Ctrl+V.");
            }
        });
    } catch (e) {
        window.copiarResumoEmailQdp();
    }
};

window.copiarResumoEmailQdp = function() {
    const textarea = document.getElementById('textoResumoEmailQdp');
    if (!textarea) return;
    textarea.select();
    navigator.clipboard.writeText(textarea.value).then(() => {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: 'Texto Copiado!',
                text: 'O resumo executivo foi copiado para a área de transferência.',
                timer: 2200,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#f8fafc'
            });
        } else {
            alert("Resumo copiado para a área de transferência!");
        }
    });
};

// =========================================================
// MOTOR DE ESTILIZAÇÃO EXCEL PROFISSIONAL
// =========================================================
window.estilizarPlanilhaExcelProfissional = function(ws, jsonData, opcoes = {}) {
    if (!ws || !jsonData || jsonData.length === 0) return;

    const headers = Object.keys(jsonData[0]);
    const range = XLSX.utils.decode_range(ws['!ref']);

    const borderThin = {
        top: { style: "thin", color: { rgb: "CBD5E1" } },
        bottom: { style: "thin", color: { rgb: "CBD5E1" } },
        left: { style: "thin", color: { rgb: "CBD5E1" } },
        right: { style: "thin", color: { rgb: "CBD5E1" } }
    };

    const borderHeader = {
        top: { style: "medium", color: { rgb: "0F172A" } },
        bottom: { style: "medium", color: { rgb: "0F172A" } },
        left: { style: "thin", color: { rgb: "334155" } },
        right: { style: "thin", color: { rgb: "334155" } }
    };

    const colTypes = headers.map((h, idx) => {
        const hn = h.toUpperCase();
        if (opcoes.isResumoExecutivo) {
            if (idx === 0 || idx === 1 || idx === 6) return 'TEXT_LEFT';
            return 'AUTO_RESUMO';
        }
        if (hn.includes('DIAGNÓSTICO') || hn.includes('MOTIVO') || hn.includes('OBSERVAÇÃO') || hn.includes('EXPLICAÇÃO') || hn.includes('TABELA APLICADA')) return 'TEXT_LEFT';
        if (hn.includes('(R$)') || hn.includes('VALOR') || hn.includes('TARIFA') || hn.includes('DESCONTO') || hn.includes('IMPACTO') || hn.includes('DIF. (')) return 'CURRENCY';
        if (hn.includes('(M³)') || hn.includes('VOLUME') || hn.includes('(KM)') || hn.includes('ASFALTO') || hn.includes('TERRA')) return 'DECIMAL';
        if (hn.includes('VIAGENS') || hn.includes('FALTAM') || hn.includes('QTD')) return 'INTEGER';
        return 'TEXT_CENTER';
    });

    for (let R = range.s.r; R <= range.e.r; ++R) {
        const isHeader = (R === 0);
        const rowObj = !isHeader ? jsonData[R - 1] : null;
        const isTotalRow = rowObj && Object.values(rowObj).some(v => String(v).toUpperCase().includes('TOTAL GERAL'));
        const isSectionRow = rowObj && String(Object.values(rowObj)[0] || '').startsWith('►');

        for (let C = range.s.c; C <= range.e.c; ++C) {
            const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
            let cell = ws[cellAddress];
            if (!cell) continue;

            if (isHeader) {
                cell.s = {
                    fill: { fgColor: { rgb: "0F172A" } },
                    font: { name: "Calibri", sz: 11, bold: true, color: { rgb: "FFFFFF" } },
                    alignment: { horizontal: "center", vertical: "center", wrapText: true },
                    border: borderHeader
                };
                continue;
            }

            const cType = colTypes[C];
            let bgRgb = (R % 2 === 0) ? "F8FAFC" : "FFFFFF";
            let fontColor = "0F172A";
            let isBold = false;
            let alignH = "center";
            let numFmt = undefined;

            if (isSectionRow) {
                bgRgb = "E2E8F0";
                fontColor = "0F172A";
                isBold = true;
                alignH = (C === 0 || C === 1) ? "left" : "center";
            } else if (isTotalRow) {
                bgRgb = "FEF3C7";
                fontColor = "92400E";
                isBold = true;
            }

            if (cType === 'TEXT_LEFT') {
                alignH = "left";
            } else if (cType === 'CURRENCY') {
                alignH = "center";
                if (typeof cell.v === 'number') {
                    cell.t = 'n';
                    numFmt = 'R$ #,##0.00;[Red]-R$ #,##0.00;"-"';
                    if (cell.v < -0.01 && !isTotalRow) fontColor = "BE123C";
                }
            } else if (cType === 'DECIMAL') {
                alignH = "center";
                if (typeof cell.v === 'number') {
                    cell.t = 'n';
                    numFmt = '#,##0.00';
                }
            } else if (cType === 'INTEGER') {
                alignH = "center";
                if (typeof cell.v === 'number') {
                    cell.t = 'n';
                    numFmt = '#,##0';
                }
            } else if (cType === 'AUTO_RESUMO') {
                alignH = "center";
                const indicadorNome = String(rowObj[headers[1]] || '').toUpperCase();
                if (typeof cell.v === 'number') {
                    cell.t = 'n';
                    if (indicadorNome.includes('(R$)') || indicadorNome.includes('FATURAMENTO') || indicadorNome.includes('FINANCEIR') || indicadorNome.includes('CORTE') || indicadorNome.includes('TARIFA') || indicadorNome.includes('IMPACTO') || indicadorNome.includes('REAJUSTE')) {
                        numFmt = 'R$ #,##0.00;[Red]-R$ #,##0.00;"R$ 0,00"';
                        isBold = true;
                        if (cell.v < -0.01) fontColor = "BE123C";
                    } else if (indicadorNome.includes('M³') || indicadorNome.includes('VOLUME') || indicadorNome.includes('CAIXA')) {
                        numFmt = '#,##0.00 "m³"';
                    } else {
                        numFmt = '#,##0';
                    }
                }
            }

            if (C === 0 && !opcoes.isResumoExecutivo) {
                const stVal = String(cell.v || '').toUpperCase();
                isBold = true;
                if (stVal.includes('CONCILIADA') || stVal.includes('NF / CT-E')) { bgRgb = "DCFCE7"; fontColor = "166534"; }
                else if (stVal.includes('TARIFA ANTIGA')) { bgRgb = "FFEDD5"; fontColor = "9A3412"; }
                else if (stVal.includes('DIVERGENTE') || stVal.includes('FALTA EMITIR NF')) { bgRgb = "FEF3C7"; fontColor = "92400E"; }
                else if (stVal.includes('FALTA NO SGC')) { bgRgb = "FFE4E6"; fontColor = "9F1239"; }
                else if (stVal.includes('FALTA NO QDP')) { bgRgb = "F3E8FF"; fontColor = "6B21A8"; }
                else if (stVal.includes('JÁ NO QDP')) { bgRgb = "E0F2FE"; fontColor = "0369A1"; }
            }

            cell.s = {
                fill: { fgColor: { rgb: bgRgb } },
                font: { name: "Calibri", sz: 10, bold: isBold, color: { rgb: fontColor } },
                alignment: { horizontal: alignH, vertical: "center", wrapText: false },
                border: borderThin
            };

            if (numFmt) {
                cell.z = numFmt;
                cell.s.numFmt = numFmt;
            }
        }
    }

    const colWidths = headers.map((k, colIdx) => {
        let maxLen = k.length + 4;
        for (let i = 0; i < Math.min(jsonData.length, 400); i++) {
            const val = jsonData[i][k];
            let strLen = 0;
            if (typeof val === 'number') {
                strLen = colTypes[colIdx] === 'CURRENCY' ? 18 : 12;
            } else if (val !== null && val !== undefined) {
                strLen = String(val).length;
            }
            if (strLen > maxLen) maxLen = strLen;
        }
        return { wch: Math.min(Math.max(maxLen + 4, 14), 58) };
    });
    ws['!cols'] = colWidths;

    const rowsHeights = [{ hpt: 28 }];
    for (let r = 1; r <= range.e.r; r++) {
        rowsHeights.push({ hpt: 20 });
    }
    ws['!rows'] = rowsHeights;

    if (ws['!ref']) {
        ws['!autofilter'] = { ref: ws['!ref'] };
    }
};

window.exportarQdpDifParaExcel = function() {
    if (!window.qdpResultadoConciliacao || window.qdpResultadoConciliacao.length === 0) {
        alert("Não há dados de auditoria para exportar.");
        return;
    }
    if (typeof XLSX === 'undefined') {
        alert("Biblioteca Excel não carregada.");
        return;
    }

    const r = window.qdpResumoCache;
    const wb = XLSX.utils.book_new();

    const qtdErroDist = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('DISTANCIA')).length;
    const qtdReajuste = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('REAJUSTE_TARIFA')).length;
    const qtdErroTarifa = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('TARIFA')).length;
    const qtdErroVol = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('VOLUME')).length;
    const qtdCorteLiq = window.qdpResultadoConciliacao.filter(x => x.flagsErro && x.flagsErro.includes('DESCONTO_LIQUIDO')).length;

    const difLiquidoVsSgf = r.somaLiqQdp - r.somaCalculadoSgf;
    const faltaPagarSgfMenosLiq = r.somaCalculadoSgf - r.somaLiqQdp;
    const difCondicaoVsSgf = r.somaBrutoQdp - r.somaCalculadoSgf;
    const descontoCondicaoMenosLiq = r.somaBrutoQdp - r.somaLiqQdp;

    const volMedioSgf = r.totalSgf > 0 ? (r.somaVolSgf / r.totalSgf) : 0;
    const volMedioQdp = r.totalQdp > 0 ? (r.somaVolQdp / r.totalQdp) : 0;
    const tarifaMediaSgf = r.somaVolSgf > 0 ? (r.somaCalculadoSgf / r.somaVolSgf) : 0;
    const tarifaMediaCondQdp = r.somaVolQdp > 0 ? (r.somaBrutoQdp / r.somaVolQdp) : 0;
    const tarifaMediaLiqQdp = r.somaVolQdp > 0 ? (r.somaLiqQdp / r.somaVolQdp) : 0;

    // ABA 1: RESUMO EXECUTIVO COMPLETO
    const abaResumoExecutivo = [
        {
            "Bloco Executivo": "► 1. PARÂMETROS DA AUDITORIA",
            "Indicador / Métrica Analisada": "Período de Emissão Auditado (Data Emisão Mvt)",
            "Nosso Controle (SGC)": r.metaInfo.periodoStr,
            "QDP Valor Condição (s/ Desc.)": r.metaInfo.fileName,
            "QDP Valor Líquido (Considerado)": r.modoColunaValor === 'LIQUIDO' ? "Base Ativa: Valor Líquido" : "Base Ativa: Valor Condição",
            "Diferença / Impacto Apurado": r.desinvertido ? "Asfalto/Terra QDP Desinvertido" : "Distâncias Originais",
            "Diagnóstico Executivo / Explicação Direta": `Tarifador SGC com vigência histórica ativa (${(window.tarifadoresQdpLista || []).length} tabela(s) carregadas)`
        },
        {
            "Bloco Executivo": "► 2. BALANÇO OPERACIONAL",
            "Indicador / Métrica Analisada": "Quantidade Total de Viagens no Período",
            "Nosso Controle (SGC)": r.totalSgf,
            "QDP Valor Condição (s/ Desc.)": r.totalQdp,
            "QDP Valor Líquido (Considerado)": r.totalQdp,
            "Diferença / Impacto Apurado": r.totalQdp - r.totalSgf,
            "Diagnóstico Executivo / Explicação Direta": `Conciliadas OK: ${r.countOk} | Faltam no QDP: ${r.countFaltantesQdp} | Faltam no SGC: ${r.countFaltantesSgf}`
        },
        {
            "Bloco Executivo": "2. BALANÇO OPERACIONAL",
            "Indicador / Métrica Analisada": "Volume Total Transportado (m³)",
            "Nosso Controle (SGC)": Number((r.somaVolSgf || 0).toFixed(2)),
            "QDP Valor Condição (s/ Desc.)": Number(r.somaVolQdp.toFixed(2)),
            "QDP Valor Líquido (Considerado)": Number(r.somaVolQdp.toFixed(2)),
            "Diferença / Impacto Apurado": Number((r.somaVolQdp - (r.somaVolSgf || 0)).toFixed(2)),
            "Diagnóstico Executivo / Explicação Direta": "Diferença física de volume entre a base QDP e o banco SGC"
        },
        {
            "Bloco Executivo": "2. BALANÇO OPERACIONAL",
            "Indicador / Métrica Analisada": "Caixa Média por Viagem (m³)",
            "Nosso Controle (SGC)": Number(volMedioSgf.toFixed(2)),
            "QDP Valor Condição (s/ Desc.)": Number(volMedioQdp.toFixed(2)),
            "QDP Valor Líquido (Considerado)": Number(volMedioQdp.toFixed(2)),
            "Diferença / Impacto Apurado": Number((volMedioQdp - volMedioSgf).toFixed(2)),
            "Diagnóstico Executivo / Explicação Direta": "Volume médio por viagem apurado no período"
        },
        {
            "Bloco Executivo": "► 3. BALANÇO FINANCEIRO (R$)",
            "Indicador / Métrica Analisada": "Faturamento Total Apurado (R$)",
            "Nosso Controle (SGC)": Number(r.somaCalculadoSgf.toFixed(2)),
            "QDP Valor Condição (s/ Desc.)": Number(r.somaBrutoQdp.toFixed(2)),
            "QDP Valor Líquido (Considerado)": Number(r.somaLiqQdp.toFixed(2)),
            "Diferença / Impacto Apurado": Number(difLiquidoVsSgf.toFixed(2)),
            "Diagnóstico Executivo / Explicação Direta": `Suzano está pagando pelo Valor Líquido (Falta pagar R$ ${faltaPagarSgfMenosLiq.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} frente ao SGC)`
        },
        {
            "Bloco Executivo": "3. BALANÇO FINANCEIRO (R$)",
            "Indicador / Métrica Analisada": "Diferença se Considerado 'Valor condição' (Sem Desconto) (R$)",
            "Nosso Controle (SGC)": Number(r.somaCalculadoSgf.toFixed(2)),
            "QDP Valor Condição (s/ Desc.)": Number(r.somaBrutoQdp.toFixed(2)),
            "QDP Valor Líquido (Considerado)": Number(r.somaBrutoQdp.toFixed(2)),
            "Diferença / Impacto Apurado": Number(difCondicaoVsSgf.toFixed(2)),
            "Diagnóstico Executivo / Explicação Direta": "Comparação usando a coluna 'Valor condição' sem descontos"
        },
        {
            "Bloco Executivo": "3. BALANÇO FINANCEIRO (R$)",
            "Indicador / Métrica Analisada": "Tarifa Média Efetiva por m³ (R$)",
            "Nosso Controle (SGC)": Number(tarifaMediaSgf.toFixed(2)),
            "QDP Valor Condição (s/ Desc.)": Number(tarifaMediaCondQdp.toFixed(2)),
            "QDP Valor Líquido (Considerado)": Number(tarifaMediaLiqQdp.toFixed(2)),
            "Diferença / Impacto Apurado": Number((tarifaMediaLiqQdp - tarifaMediaSgf).toFixed(2)),
            "Diagnóstico Executivo / Explicação Direta": "Comparação da tarifa média por m³ entre SGC e QDP"
        },
        {
            "Bloco Executivo": "► 4. DIAGNÓSTICO POR CAUSA RAIZ (R$)",
            "Indicador / Métrica Analisada": "Causa 1: Corte Indevido no Valor Líquido (Condição - Líquido) (R$)",
            "Nosso Controle (SGC)": 0,
            "QDP Valor Condição (s/ Desc.)": Number(r.somaBrutoQdp.toFixed(2)),
            "QDP Valor Líquido (Considerado)": Number(r.somaLiqQdp.toFixed(2)),
            "Diferença / Impacto Apurado": Number((-descontoCondicaoMenosLiq).toFixed(2)),
            "Diagnóstico Executivo / Explicação Direta": `${qtdCorteLiq} viagens sofreram desconto entre a coluna 'Valor condição' e 'Valor líquido'`
        },
        {
            "Bloco Executivo": "4. DIAGNÓSTICO POR CAUSA RAIZ (R$)",
            "Indicador / Métrica Analisada": "Causa 2: QDP usando Tarifa Antiga (Pós-Reajuste) (R$)",
            "Nosso Controle (SGC)": qtdReajuste,
            "QDP Valor Condição (s/ Desc.)": 0,
            "QDP Valor Líquido (Considerado)": 0,
            "Diferença / Impacto Apurado": Number((r.impFinanceiroReajuste || 0).toFixed(2)),
            "Diagnóstico Executivo / Explicação Direta": `${qtdReajuste} viagens após a data de reajuste foram pagas com a tabela antiga`
        },
        {
            "Bloco Executivo": "4. DIAGNÓSTICO POR CAUSA RAIZ (R$)",
            "Indicador / Métrica Analisada": "Causa 3: Divergência de Tarifa Unitária Total (QDP vs Tarifador SGC) (R$)",
            "Nosso Controle (SGC)": Number(tarifaMediaSgf.toFixed(2)),
            "QDP Valor Condição (s/ Desc.)": Number(tarifaMediaCondQdp.toFixed(2)),
            "QDP Valor Líquido (Considerado)": Number(tarifaMediaCondQdp.toFixed(2)),
            "Diferença / Impacto Apurado": Number((r.impFinanceiroTarifa || 0).toFixed(2)),
            "Diagnóstico Executivo / Explicação Direta": `${qtdErroTarifa} viagens com tarifa no QDP diferente da nossa tabela e ${qtdErroDist} com erro de km Asfalto/Terra`
        },
        {
            "Bloco Executivo": "4. DIAGNÓSTICO POR CAUSA RAIZ (R$)",
            "Indicador / Métrica Analisada": "Causa 4: Divergência de Volume nas Viagens Conciliadas (R$)",
            "Nosso Controle (SGC)": Number((r.somaVolSgf || 0).toFixed(2)),
            "QDP Valor Condição (s/ Desc.)": Number(r.somaVolQdp.toFixed(2)),
            "QDP Valor Líquido (Considerado)": Number(r.somaVolQdp.toFixed(2)),
            "Diferença / Impacto Apurado": Number((r.impFinanceiroVolume || 0).toFixed(2)),
            "Diagnóstico Executivo / Explicação Direta": `${qtdErroVol} viagens apresentaram diferença de cubagem (m³) entre QDP e SGC`
        },
        {
            "Bloco Executivo": "4. DIAGNÓSTICO POR CAUSA RAIZ (R$)",
            "Indicador / Métrica Analisada": "Causa 5: Viagens Realizadas no SGC que Faltam no QDP (R$)",
            "Nosso Controle (SGC)": r.countFaltantesQdp,
            "QDP Valor Condição (s/ Desc.)": 0,
            "QDP Valor Líquido (Considerado)": 0,
            "Diferença / Impacto Apurado": Number((-(r.impFinanceiroFaltamQdp || 0)).toFixed(2)),
            "Diagnóstico Executivo / Explicação Direta": `${r.countFaltantesQdp} viagens estão registradas no nosso SGC mas não vieram no QDP para pagamento`
        },
        {
            "Bloco Executivo": "4. DIAGNÓSTICO POR CAUSA RAIZ (R$)",
            "Indicador / Métrica Analisada": "Causa 6: Viagens no QDP que Faltam Lançar no SGC (R$)",
            "Nosso Controle (SGC)": 0,
            "QDP Valor Condição (s/ Desc.)": r.countFaltantesSgf,
            "QDP Valor Líquido (Considerado)": r.countFaltantesSgf,
            "Diferença / Impacto Apurado": Number((r.impFinanceiroFaltamSgf || 0).toFixed(2)),
            "Diagnóstico Executivo / Explicação Direta": `${r.countFaltantesSgf} viagens vieram pagas no QDP mas ainda não constam na base do SGC`
        }
    ];

    if (r.qtdCentro2205 > 0) {
        const s2205 = typeof window.calcularEstatisticas2205 === 'function'
            ? window.calcularEstatisticas2205(window.qdpViagensCentro2205 || [])
            : { totalQtd: r.qtdCentro2205, totalVol: r.volCentro2205 || 0, totalVal: r.valSgcCentro2205 || 0, faltaQtd: 0, faltaVal: 0 };

        abaResumoExecutivo.push({
            "Bloco Executivo": "► 5. REGIME ESPECIAL (FORA DA DIFERENÇA)",
            "Indicador / Métrica Analisada": "Centro Florestal 2205 — Emissão de Nota Fiscal (R$)",
            "Nosso Controle (SGC)": Number(s2205.totalVal.toFixed(2)),
            "QDP Valor Condição (s/ Desc.)": s2205.totalQtd,
            "QDP Valor Líquido (Considerado)": Number(s2205.totalVol.toFixed(2)),
            "Diferença / Impacto Apurado": 0,
            "Diagnóstico Executivo / Explicação Direta": `${s2205.totalQtd} viagens segregadas (Falta Emitir NF: ${s2205.faltaQtd} / R$ ${s2205.faltaVal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}) na aba '6. Regime NF (Centro 2205)'`
        });
    }

    const wsResumo = XLSX.utils.json_to_sheet(abaResumoExecutivo);
    window.estilizarPlanilhaExcelProfissional(wsResumo, abaResumoExecutivo, { isResumoExecutivo: true });
    XLSX.utils.book_append_sheet(wb, wsResumo, "1. Resumo Executivo");

    // ABA 2: RESUMO TABULADO POR UP / PROJETO
    const dadosUpsBrutos = montarDadosAgrupadosPorUp();
    const resumoUps = dadosUpsBrutos.map(u => ({
        "UP / Projeto": u.up,
        "Município": u.municipio,
        "Viagens QDP": u.viagensQdp,
        "Viagens SGC": u.viagensSgf,
        "Faltam no SGC": u.faltantesSgf,
        "Faltam no QDP": u.faltantesQdp,
        "Com Divergência": u.divergentes,
        "Volume QDP (m³)": Number(u.volQdp.toFixed(2)),
        "Volume SGC (m³)": Number(u.volSgf.toFixed(2)),
        "Asfalto QDP Corrigido (km)": Number(u.asfaltoQdp.toFixed(2)),
        "Asfalto SGC (km)": Number(u.asfaltoSgf.toFixed(2)),
        "Terra QDP Corrigido (km)": Number(u.terraQdp.toFixed(2)),
        "Terra SGC (km)": Number(u.terraSgf.toFixed(2)),
        "Tarifa QDP Considerada (R$)": Number(u.tarifaQdp.toFixed(2)),
        "Nossa Tarifa Deveria Ser (R$)": Number(u.nossaTarifa.toFixed(2)),
        "Diferença Tarifa (R$)": Number((u.tarifaQdp - u.nossaTarifa).toFixed(2)),
        "Nosso Valor SGC (Deveria Ser R$)": Number(u.valorSgf.toFixed(2)),
        "Valor Condição QDP (s/ Desc. R$)": Number(u.valorCondicaoQdp.toFixed(2)),
        "Valor Líquido QDP (c/ Desc. R$)": Number(u.valorLiquidoQdp.toFixed(2)),
        "Desconto QDP (Cond - Líq R$)": Number((u.valorCondicaoQdp - u.valorLiquidoQdp).toFixed(2)),
        "Dif. (Condição QDP - SGC) (R$)": Number((u.valorCondicaoQdp - u.valorSgf).toFixed(2)),
        "Dif. (Líquido QDP - SGC) (R$)": Number((u.valorLiquidoQdp - u.valorSgf).toFixed(2))
    }));

    if (resumoUps.length > 0) {
        resumoUps.push({
            "UP / Projeto": "TOTAL GERAL",
            "Município": `${resumoUps.length} UPs`,
            "Viagens QDP": r.totalQdp,
            "Viagens SGC": r.totalSgf,
            "Faltam no SGC": r.countFaltantesSgf,
            "Faltam no QDP": r.countFaltantesQdp,
            "Com Divergência": r.countDivergentes,
            "Volume QDP (m³)": Number(r.somaVolQdp.toFixed(2)),
            "Volume SGC (m³)": Number((r.somaVolSgf || 0).toFixed(2)),
            "Asfalto QDP Corrigido (km)": 0,
            "Asfalto SGC (km)": 0,
            "Terra QDP Corrigido (km)": 0,
            "Terra SGC (km)": 0,
            "Tarifa QDP Considerada (R$)": Number(tarifaMediaCondQdp.toFixed(2)),
            "Nossa Tarifa Deveria Ser (R$)": Number(tarifaMediaSgf.toFixed(2)),
            "Diferença Tarifa (R$)": Number((tarifaMediaCondQdp - tarifaMediaSgf).toFixed(2)),
            "Nosso Valor SGC (Deveria Ser R$)": Number(r.somaCalculadoSgf.toFixed(2)),
            "Valor Condição QDP (s/ Desc. R$)": Number(r.somaBrutoQdp.toFixed(2)),
            "Valor Líquido QDP (c/ Desc. R$)": Number(r.somaLiqQdp.toFixed(2)),
            "Desconto QDP (Cond - Líq R$)": Number(descontoCondicaoMenosLiq.toFixed(2)),
            "Dif. (Condição QDP - SGC) (R$)": Number(difCondicaoVsSgf.toFixed(2)),
            "Dif. (Líquido QDP - SGC) (R$)": Number(difLiquidoVsSgf.toFixed(2))
        });

        const wsUps = XLSX.utils.json_to_sheet(resumoUps);
        window.estilizarPlanilhaExcelProfissional(wsUps, resumoUps);
        XLSX.utils.book_append_sheet(wb, wsUps, "2. Resumo por UP");
    }

    const montarListaFormatadaComTotal = (listaViagens) => {
        const linhas = listaViagens.map(q => ({
            "Status Conciliação": q.statusLabel,
            "Nº Movimento": q.nrMovimento,
            "Data Emissão": q.dataStr,
            "Placa (ID Container)": q.placa,
            "Tipo Conjunto": q.meioTransporte || '-',
            "UP": q.up || '-',
            "Município Partida": q.municipio || '-',
            "Tabela Aplicada (SGC)": q.tabelaAplicada || '-',
            "Volume QDP (m³)": Number(q.volume.toFixed(2)),
            "Volume SGC (m³)": Number(q.sist_volume.toFixed(2)),
            "Dif. Volume (m³)": Number((q.volume - q.sist_volume).toFixed(2)),
            "Asfalto QDP Corrigido (km)": Number(q.asfalto.toFixed(2)),
            "Asfalto SGC (km)": Number(q.sist_asfalto.toFixed(2)),
            "Dif. Asfalto (km)": Number((q.asfalto - q.sist_asfalto).toFixed(2)),
            "Terra QDP Corrigido (km)": Number(q.terra.toFixed(2)),
            "Terra SGC (km)": Number(q.sist_terra.toFixed(2)),
            "Dif. Terra (km)": Number((q.terra - q.sist_terra).toFixed(2)),
            "Tarifa QDP Considerada (R$)": Number(q.tarifa.toFixed(2)),
            "Nossa Tarifa Deveria Ser (R$)": Number(q.sist_tarifa.toFixed(2)),
            "Dif. Tarifa (R$)": Number((q.difTarifa || 0).toFixed(2)),
            "Nosso Valor SGC (Deveria Ser R$)": Number(q.sist_valor.toFixed(2)),
            "Valor Condição QDP (s/ Desc. R$)": Number(q.valorBrutoQdp.toFixed(2)),
            "Valor Líquido QDP (c/ Desc. R$)": Number(q.valorLiquido.toFixed(2)),
            "Desconto no QDP (Cond - Líq R$)": Number((q.descontoInternoQdp || 0).toFixed(2)),
            "Dif. (Valor Condição - SGC R$)": Number((q.difCondicaoVsSgf || 0).toFixed(2)),
            "Dif. (Valor Líquido - SGC R$)": Number((q.difLiquidoVsSgf || 0).toFixed(2)),
            "Diagnóstico / Motivo da Divergência": q.motivo
        }));

        if (linhas.length > 0) {
            const totVolQdp = listaViagens.reduce((acc, x) => acc + x.volume, 0);
            const totVolSgf = listaViagens.reduce((acc, x) => acc + x.sist_volume, 0);
            const totValSgf = listaViagens.reduce((acc, x) => acc + x.sist_valor, 0);
            const totValCond = listaViagens.reduce((acc, x) => acc + x.valorBrutoQdp, 0);
            const totValLiq = listaViagens.reduce((acc, x) => acc + x.valorLiquido, 0);
            const totDesc = listaViagens.reduce((acc, x) => acc + (x.descontoInternoQdp || 0), 0);
            const totDifCond = listaViagens.reduce((acc, x) => acc + (x.difCondicaoVsSgf || 0), 0);
            const totDifLiq = listaViagens.reduce((acc, x) => acc + (x.difLiquidoVsSgf || 0), 0);

            linhas.push({
                "Status Conciliação": "TOTAL GERAL",
                "Nº Movimento": `${listaViagens.length} viagens`,
                "Data Emissão": "-",
                "Placa (ID Container)": "-",
                "Tipo Conjunto": "-",
                "UP": "-",
                "Município Partida": "-",
                "Tabela Aplicada (SGC)": "-",
                "Volume QDP (m³)": Number(totVolQdp.toFixed(2)),
                "Volume SGC (m³)": Number(totVolSgf.toFixed(2)),
                "Dif. Volume (m³)": Number((totVolQdp - totVolSgf).toFixed(2)),
                "Asfalto QDP Corrigido (km)": 0,
                "Asfalto SGC (km)": 0,
                "Dif. Asfalto (km)": 0,
                "Terra QDP Corrigido (km)": 0,
                "Terra SGC (km)": 0,
                "Dif. Terra (km)": 0,
                "Tarifa QDP Considerada (R$)": 0,
                "Nossa Tarifa Deveria Ser (R$)": 0,
                "Dif. Tarifa (R$)": 0,
                "Nosso Valor SGC (Deveria Ser R$)": Number(totValSgf.toFixed(2)),
                "Valor Condição QDP (s/ Desc. R$)": Number(totValCond.toFixed(2)),
                "Valor Líquido QDP (c/ Desc. R$)": Number(totValLiq.toFixed(2)),
                "Desconto no QDP (Cond - Líq R$)": Number(totDesc.toFixed(2)),
                "Dif. (Valor Condição - SGC R$)": Number(totDifCond.toFixed(2)),
                "Dif. (Valor Líquido - SGC R$)": Number(totDifLiq.toFixed(2)),
                "Diagnóstico / Motivo da Divergência": "Soma consolidada dos registros acima"
            });
        }
        return linhas;
    };

    const listaErros = window.qdpResultadoConciliacao.filter(q => q.status === 'DIVERGENTE');
    if (listaErros.length > 0) {
        const rowsErros = montarListaFormatadaComTotal(listaErros);
        const wsErros = XLSX.utils.json_to_sheet(rowsErros);
        window.estilizarPlanilhaExcelProfissional(wsErros, rowsErros);
        XLSX.utils.book_append_sheet(wb, wsErros, "3. Divergencias e Descontos");
    }

    const listaFaltantes = window.qdpResultadoConciliacao.filter(q => q.status === 'FALTANTE_SGF' || q.status === 'FALTANTE_QDP');
    if (listaFaltantes.length > 0) {
        const rowsFaltantes = montarListaFormatadaComTotal(listaFaltantes);
        const wsFaltantes = XLSX.utils.json_to_sheet(rowsFaltantes);
        window.estilizarPlanilhaExcelProfissional(wsFaltantes, rowsFaltantes);
        XLSX.utils.book_append_sheet(wb, wsFaltantes, "4. Viagens Faltantes");
    }

    const rowsTodos = montarListaFormatadaComTotal(window.qdpResultadoConciliacao);
    const wsTodos = XLSX.utils.json_to_sheet(rowsTodos);
    window.estilizarPlanilhaExcelProfissional(wsTodos, rowsTodos);
    XLSX.utils.book_append_sheet(wb, wsTodos, "5. Base Completa Auditada");

    // ABA 6: REGIME NF (CENTRO FLORESTAL 2205)
    if (window.qdpViagensCentro2205 && window.qdpViagensCentro2205.length > 0 && typeof window.montarLinhasExcel2205 === 'function') {
        const rows2205 = window.montarLinhasExcel2205(window.qdpViagensCentro2205);
        const ws2205 = XLSX.utils.json_to_sheet(rows2205);
        window.estilizarPlanilhaExcelProfissional(ws2205, rows2205);
        XLSX.utils.book_append_sheet(wb, ws2205, "6. Regime NF (Centro 2205)");
    }

    const dataLimpa = (r.metaInfo.periodoStr || 'Periodo').replace(/[^0-9a-zA-Z]/g, '_');
    XLSX.writeFile(wb, `Auditoria_QDP_Serranalog_${dataLimpa}.xlsx`);
};