// ==========================================
// modules/gerencial/qdp_dif/qdp_dif_centro2205.js
// RELATÓRIO À PARTE: CENTRO FLORESTAL 2205
// (REGIME DE EMISSÃO DE NOTA FISCAL - MUCURI)
// ==========================================

window.qdpAbaAtiva2205 = 'VIAGENS';

window.calcularEstatisticas2205 = function(lista) {
    const arr = Array.isArray(lista) ? lista : [];
    const stats = {
        totalQtd: arr.length,
        totalVol: 0,
        totalVal: 0,
        faltaQtd: 0,
        faltaVol: 0,
        faltaVal: 0,
        qdpQtd: 0,
        qdpVol: 0,
        qdpVal: 0,
        docQtd: 0,
        docVol: 0,
        docVal: 0,
        semTarifaQtd: 0
    };

    arr.forEach(v => {
        const vol = Number(v.volume) || 0;
        const val = Number(v.valorSgc) || 0;
        const tar = Number(v.tarifaSgc) || 0;

        stats.totalVol += vol;
        stats.totalVal += val;
        if (tar <= 0) stats.semTarifaQtd++;

        if (v.status2205 === 'FALTA_NF') {
            stats.faltaQtd++;
            stats.faltaVol += vol;
            stats.faltaVal += val;
        } else if (v.status2205 === 'NO_QDP') {
            stats.qdpQtd++;
            stats.qdpVol += vol;
            stats.qdpVal += val;
        } else if (v.status2205 === 'NF_SGC') {
            stats.docQtd++;
            stats.docVol += vol;
            stats.docVal += val;
        }
    });

    return stats;
};

window.atualizarBannerCentro2205Qdp = function() {
    const lista = window.qdpViagensCentro2205 || [];
    const stats = window.calcularEstatisticas2205(lista);
    const banner = document.getElementById('bannerRegime2205Qdp');
    const btnHeader = document.getElementById('btnRelatorio2205Qdp');
    const badgeHeader = document.getElementById('badgeQtd2205Header');

    if (lista.length === 0) {
        banner?.classList.add('hidden');
        btnHeader?.classList.add('hidden');
        return;
    }

    const fmtMoney = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const fmtNum = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };

    banner?.classList.remove('hidden');
    btnHeader?.classList.remove('hidden');
    if (badgeHeader) badgeHeader.innerText = stats.totalQtd;

    setTxt('banner2205ValSgc', fmtMoney(stats.totalVal));
    setTxt('banner2205Qtd', stats.totalQtd.toLocaleString('pt-BR'));
    setTxt('banner2205Vol', `${fmtNum(stats.totalVol)} m³`);

    setTxt('banner2205FaltaVal', fmtMoney(stats.faltaVal));
    setTxt('banner2205FaltaQtd', stats.faltaQtd.toLocaleString('pt-BR'));
    setTxt('banner2205FaltaVol', `${fmtNum(stats.faltaVol)} m³`);

    setTxt('banner2205QdpVal', fmtMoney(stats.qdpVal));
    setTxt('banner2205QdpQtd', stats.qdpQtd.toLocaleString('pt-BR'));
    setTxt('banner2205QdpVol', `${fmtNum(stats.qdpVol)} m³`);

    setTxt('banner2205DocVal', fmtMoney(stats.docVal));
    setTxt('banner2205DocQtd', stats.docQtd.toLocaleString('pt-BR'));
    setTxt('banner2205DocVol', `${fmtNum(stats.docVol)} m³`);
};

function popularFiltroUps2205() {
    const sel = document.getElementById('filtroUp2205Qdp');
    if (!sel) return;
    const ups = new Set();
    (window.qdpViagensCentro2205 || []).forEach(v => {
        if (v.up && v.up !== '-') ups.add(v.up);
    });
    const atual = sel.value;
    let html = '<option value="">Todas as UPs</option>';
    Array.from(ups).sort().forEach(u => {
        html += `<option value="${u}">${u}</option>`;
    });
    sel.innerHTML = html;
    if (atual && ups.has(atual)) sel.value = atual;
}

window.abrirModalRelatorio2205Qdp = function(statusInicial = 'TODOS') {
    const lista = window.qdpViagensCentro2205 || [];
    const stats = window.calcularEstatisticas2205(lista);
    const fmtMoney = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const fmtNum = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };

    setTxt('modal2205Periodo', window.qdpResumoCache?.metaInfo?.periodoStr || '-');

    const alerta = document.getElementById('modal2205AlertaSemTarifa');
    const alertaTxt = document.getElementById('modal2205AlertaSemTarifaTxt');
    if (alerta) {
        if (stats.semTarifaQtd > 0) {
            alerta.classList.remove('hidden');
            if (alertaTxt) {
                alertaTxt.innerText = `Atenção: ${stats.semTarifaQtd} viagem(ns) do Centro 2205 estão sem tarifa vinculada no Tarifador (aparecendo com R$ 0,00).`;
            }
        } else {
            alerta.classList.add('hidden');
        }
    }

    setTxt('modal2205TotalValor', fmtMoney(stats.totalVal));
    setTxt('modal2205TotalViagens', stats.totalQtd.toLocaleString('pt-BR'));
    setTxt('modal2205TotalVol', `${fmtNum(stats.totalVol)} m³`);

    setTxt('modal2205FaltaValor', fmtMoney(stats.faltaVal));
    setTxt('modal2205FaltaViagens', stats.faltaQtd.toLocaleString('pt-BR'));
    setTxt('modal2205FaltaVol', `${fmtNum(stats.faltaVol)} m³`);

    setTxt('modal2205QdpValor', fmtMoney(stats.qdpVal));
    setTxt('modal2205QdpViagens', stats.qdpQtd.toLocaleString('pt-BR'));
    setTxt('modal2205QdpVol', `${fmtNum(stats.qdpVol)} m³`);

    setTxt('modal2205DocValor', fmtMoney(stats.docVal));
    setTxt('modal2205DocViagens', stats.docQtd.toLocaleString('pt-BR'));
    setTxt('modal2205DocVol', `${fmtNum(stats.docVol)} m³`);

    popularFiltroUps2205();

    const selStatus = document.getElementById('filtroStatus2205Qdp');
    if (selStatus) selStatus.value = statusInicial || 'TODOS';
    const inpBusca = document.getElementById('inputBusca2205Qdp');
    if (inpBusca) inpBusca.value = '';

    window.alternarAbaModal2205('VIAGENS');
    window.renderizarModal2205();

    const modal = document.getElementById('modalRelatorio2205Qdp');
    if (modal) {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }
};

window.fecharModalRelatorio2205Qdp = function() {
    const modal = document.getElementById('modalRelatorio2205Qdp');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
};

window.filtrarStatusModal2205 = function(status) {
    const sel = document.getElementById('filtroStatus2205Qdp');
    if (sel) sel.value = status || 'TODOS';
    window.renderizarModal2205();
};

window.alternarAbaModal2205 = function(aba) {
    window.qdpAbaAtiva2205 = aba === 'UPS' ? 'UPS' : 'VIAGENS';
    const btnViag = document.getElementById('aba2205Btn-VIAGENS');
    const btnUps = document.getElementById('aba2205Btn-UPS');
    const paneViag = document.getElementById('aba2205Pane-VIAGENS');
    const paneUps = document.getElementById('aba2205Pane-UPS');

    const clsAtivo = 'bg-sky-600 text-white font-bold px-3 py-1.5 rounded text-xs cursor-pointer transition-all';
    const clsInativo = 'bg-slate-900 text-slate-300 border border-slate-600 font-bold px-3 py-1.5 rounded text-xs cursor-pointer transition-all';

    if (window.qdpAbaAtiva2205 === 'VIAGENS') {
        if (btnViag) btnViag.className = clsAtivo;
        if (btnUps) btnUps.className = clsInativo;
        paneViag?.classList.remove('hidden');
        paneUps?.classList.add('hidden');
    } else {
        if (btnViag) btnViag.className = clsInativo;
        if (btnUps) btnUps.className = clsAtivo;
        paneViag?.classList.add('hidden');
        paneUps?.classList.remove('hidden');
    }
};

function obterListaFiltrada2205() {
    const lista = window.qdpViagensCentro2205 || [];
    const st = document.getElementById('filtroStatus2205Qdp')?.value || 'TODOS';
    const up = document.getElementById('filtroUp2205Qdp')?.value || '';
    const busca = (document.getElementById('inputBusca2205Qdp')?.value || '').trim().toUpperCase();

    return lista.filter(v => {
        if (st !== 'TODOS' && v.status2205 !== st) return false;
        if (up && v.up !== up) return false;
        if (busca) {
            const m1 = String(v.nrMovimento || '').toUpperCase().includes(busca);
            const m2 = String(v.placa || '').toUpperCase().includes(busca);
            const m3 = String(v.up || '').toUpperCase().includes(busca);
            const m4 = String(v.docFiscal || '').toUpperCase().includes(busca);
            if (!m1 && !m2 && !m3 && !m4) return false;
        }
        return true;
    });
}

function agruparPorUp2205(lista) {
    const mapa = {};
    lista.forEach(v => {
        const up = v.up || 'SEM UP';
        if (!mapa[up]) {
            mapa[up] = {
                up,
                totalViagens: 0,
                totalVol: 0,
                totalVal: 0,
                faltaQtd: 0,
                faltaVal: 0,
                qdpQtd: 0,
                qdpVal: 0,
                docQtd: 0,
                docVal: 0,
                asfalto: v.asfalto || 0,
                terra: v.terra || 0,
                tarifa: v.tarifaSgc || 0
            };
        }
        const m = mapa[up];
        m.totalViagens++;
        m.totalVol += Number(v.volume) || 0;
        m.totalVal += Number(v.valorSgc) || 0;
        if (v.asfalto > 0) m.asfalto = v.asfalto;
        if (v.terra > 0) m.terra = v.terra;
        if (v.tarifaSgc > 0) m.tarifa = v.tarifaSgc;

        if (v.status2205 === 'FALTA_NF') {
            m.faltaQtd++;
            m.faltaVal += Number(v.valorSgc) || 0;
        } else if (v.status2205 === 'NO_QDP') {
            m.qdpQtd++;
            m.qdpVal += Number(v.valorSgc) || 0;
        } else if (v.status2205 === 'NF_SGC') {
            m.docQtd++;
            m.docVal += Number(v.valorSgc) || 0;
        }
    });
    return Object.values(mapa).sort((a, b) => b.totalVal - a.totalVal);
}

window.renderizarModal2205 = function() {
    const filtrados = obterListaFiltrada2205();
    const fmtMoney = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const fmtNum = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const lbl = document.getElementById('contadorLinhas2205Qdp');
    if (lbl) lbl.innerText = `${filtrados.length.toLocaleString('pt-BR')} registros`;

    const tbodyViag = document.getElementById('tbodyRelatorio2205Qdp');
    if (tbodyViag) {
        if (filtrados.length === 0) {
            tbodyViag.innerHTML = `<tr><td colspan="12" class="text-center p-8 text-slate-500">Nenhuma viagem do Centro Florestal 2205 encontrada para os filtros selecionados.</td></tr>`;
        } else {
            tbodyViag.innerHTML = filtrados.map(v => {
                let badgeCls = 'bg-amber-500/20 text-amber-300 border-amber-500/40';
                if (v.status2205 === 'NO_QDP') badgeCls = 'bg-sky-500/20 text-sky-300 border-sky-500/40';
                else if (v.status2205 === 'NF_SGC') badgeCls = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';

                const valQdpStr = (v.valorQdpCondicao > 0 || v.valorQdpLiquido > 0)
                    ? `${fmtMoney(v.valorQdpCondicao)} / ${fmtMoney(v.valorQdpLiquido)}`
                    : '-';

                return `<tr class="hover:bg-slate-800/50 divide-x divide-slate-800/60">
                    <td class="px-3 py-2 text-center whitespace-nowrap"><span class="px-2 py-0.5 text-[10px] font-bold rounded border ${badgeCls}">${v.status2205Label}</span></td>
                    <td class="px-3 py-2 text-center font-mono font-bold text-white whitespace-nowrap">${v.nrMovimento}</td>
                    <td class="px-3 py-2 text-center font-mono text-slate-300 whitespace-nowrap">${v.dataStr}</td>
                    <td class="px-3 py-2 text-center font-mono text-sky-400 font-bold whitespace-nowrap">${v.placa}</td>
                    <td class="px-3 py-2 text-center font-mono text-emerald-400 font-bold whitespace-nowrap">${v.up || '-'}</td>
                    <td class="px-3 py-2 text-center font-mono text-slate-300 whitespace-nowrap">${v.docFiscal || '-'}</td>
                    <td class="px-3 py-2 text-center font-mono whitespace-nowrap">${(v.volume || 0).toFixed(2)}</td>
                    <td class="px-3 py-2 text-center font-mono whitespace-nowrap">${(v.asfalto || 0).toFixed(1)} / ${(v.terra || 0).toFixed(1)}</td>
                    <td class="px-3 py-2 text-center font-mono ${(v.tarifaSgc || 0) <= 0 ? 'text-rose-400 font-bold' : 'text-emerald-300'} whitespace-nowrap">${fmtMoney(v.tarifaSgc || 0)}</td>
                    <td class="px-3 py-2 text-center font-mono font-bold text-emerald-400 whitespace-nowrap">${fmtMoney(v.valorSgc || 0)}</td>
                    <td class="px-3 py-2 text-center font-mono text-sky-300 whitespace-nowrap">${valQdpStr}</td>
                    <td class="px-3 py-2 text-center whitespace-nowrap"><span class="text-[10px] font-mono text-slate-400">${v.origem}</span></td>
                </tr>`;
            }).join('');
        }
    }

    const tbodyUps = document.getElementById('tbodyResumoUps2205Qdp');
    if (tbodyUps) {
        const grupos = agruparPorUp2205(filtrados);
        if (grupos.length === 0) {
            tbodyUps.innerHTML = `<tr><td colspan="7" class="text-center p-8 text-slate-500">Nenhuma UP para exibir.</td></tr>`;
        } else {
            tbodyUps.innerHTML = grupos.map(g => `
                <tr class="hover:bg-slate-800/50 divide-x divide-slate-800/60">
                    <td class="px-3 py-2.5 text-center font-mono font-bold text-emerald-400">${g.up}</td>
                    <td class="px-3 py-2.5 text-center font-mono font-bold text-white">${g.totalViagens}</td>
                    <td class="px-3 py-2.5 text-center font-mono">${fmtNum(g.totalVol)} m³</td>
                    <td class="px-3 py-2.5 text-center font-mono text-amber-300 font-bold">${g.faltaQtd} / ${fmtMoney(g.faltaVal)}</td>
                    <td class="px-3 py-2.5 text-center font-mono text-sky-300">${g.qdpQtd} / ${fmtMoney(g.qdpVal)}</td>
                    <td class="px-3 py-2.5 text-center font-mono text-emerald-300">${g.docQtd} / ${fmtMoney(g.docVal)}</td>
                    <td class="px-3 py-2.5 text-center font-mono font-bold text-emerald-400">${fmtMoney(g.totalVal)}</td>
                </tr>
            `).join('');
        }
    }
};

window.copiarResumo2205Faturamento = function() {
    const lista = window.qdpViagensCentro2205 || [];
    if (lista.length === 0) {
        alert("Não há viagens do Centro 2205 para copiar.");
        return;
    }

    const stats = window.calcularEstatisticas2205(lista);
    const periodoStr = window.qdpResumoCache?.metaInfo?.periodoStr || '-';
    const fmtMoney = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const fmtNum = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const grupos = agruparPorUp2205(lista);
    const linhasUp = grupos.map(g =>
        `  • UP ${g.up.padEnd(7, ' ')} | Viagens: ${g.totalViagens} (${fmtNum(g.totalVol)} m³) | Falta Emitir NF: ${g.faltaQtd} (${fmtMoney(g.faltaVal)}) | Total SGC: ${fmtMoney(g.totalVal)}`
    ).join('\n');

    const texto = `RESUMO FATURAMENTO — CENTRO FLORESTAL 2205 (REGIME EMISSÃO DE NF)
Período de Referência QDP: ${periodoStr}
------------------------------------------------------------------------
  • TOTAL CENTRO 2205:           ${stats.totalQtd} viagens | ${fmtNum(stats.totalVol)} m³ | ${fmtMoney(stats.totalVal)}
  • A RECEBER (FALTA EMITIR NF): ${stats.faltaQtd} viagens | ${fmtNum(stats.faltaVol)} m³ | ${fmtMoney(stats.faltaVal)}
  • JÁ CONSTA NO QDP:            ${stats.qdpQtd} viagens | ${fmtNum(stats.qdpVol)} m³ | ${fmtMoney(stats.qdpVal)}
  • COM NF / CT-e NO SGC:        ${stats.docQtd} viagens | ${fmtNum(stats.docVol)} m³ | ${fmtMoney(stats.docVal)}
------------------------------------------------------------------------
DETALHAMENTO POR UP:
${linhasUp}

* Observação: Viagens do Centro Florestal 2205 segregadas fora da conta de diferença do QDP-DIF.`;

    navigator.clipboard.writeText(texto).then(() => {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: 'Resumo Copiado!',
                text: 'Resumo do Centro 2205 pronto para colar no e-mail ou WhatsApp do Faturamento.',
                timer: 2300,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#f8fafc'
            });
        } else {
            alert("Resumo do Centro 2205 copiado!");
        }
    });
};

window.montarLinhasExcel2205 = function(lista) {
    const linhas = lista.map(v => ({
        "Status NF": v.status2205Label || '-',
        "Centro Florestal": v.centro_florestal,
        "Nº Movimento": v.nrMovimento,
        "Data": v.dataStr,
        "Placa": v.placa,
        "UP": v.up || '-',
        "Doc. Fiscal / NF": v.docFiscal || '-',
        "Município": v.municipio || '-',
        "Tabela Aplicada (SGC)": v.tabelaAplicada || '-',
        "Volume (m³)": Number((v.volume || 0).toFixed(2)),
        "Asfalto (km)": Number((v.asfalto || 0).toFixed(2)),
        "Terra (km)": Number((v.terra || 0).toFixed(2)),
        "Tarifa SGC (R$)": Number((v.tarifaSgc || 0).toFixed(2)),
        "Valor Base NF (R$)": Number((v.valorSgc || 0).toFixed(2)),
        "Valor QDP Condição (R$)": Number((v.valorQdpCondicao || 0).toFixed(2)),
        "Valor QDP Líquido (R$)": Number((v.valorQdpLiquido || 0).toFixed(2)),
        "Origem": v.origem
    }));

    if (linhas.length > 0) {
        const totVol = lista.reduce((acc, x) => acc + (x.volume || 0), 0);
        const totVal = lista.reduce((acc, x) => acc + (x.valorSgc || 0), 0);
        const totCond = lista.reduce((acc, x) => acc + (x.valorQdpCondicao || 0), 0);
        const totLiq = lista.reduce((acc, x) => acc + (x.valorQdpLiquido || 0), 0);
        linhas.push({
            "Status NF": "TOTAL GERAL",
            "Centro Florestal": window.CODIGO_CENTRO_NF_MUCURI,
            "Nº Movimento": `${lista.length} viagens`,
            "Data": "-",
            "Placa": "-",
            "UP": "-",
            "Doc. Fiscal / NF": "-",
            "Município": "-",
            "Tabela Aplicada (SGC)": "-",
            "Volume (m³)": Number(totVol.toFixed(2)),
            "Asfalto (km)": 0,
            "Terra (km)": 0,
            "Tarifa SGC (R$)": 0,
            "Valor Base NF (R$)": Number(totVal.toFixed(2)),
            "Valor QDP Condição (R$)": Number(totCond.toFixed(2)),
            "Valor QDP Líquido (R$)": Number(totLiq.toFixed(2)),
            "Origem": "REGIME NF (2205)"
        });
    }
    return linhas;
};

window.exportarRelatorio2205ParaExcel = function() {
    const lista = window.qdpViagensCentro2205 || [];
    if (lista.length === 0) {
        alert("Não há viagens do Centro Florestal 2205 para exportar.");
        return;
    }
    if (typeof XLSX === 'undefined') {
        alert("Biblioteca Excel não carregada.");
        return;
    }

    const wb = XLSX.utils.book_new();
    const grupos = agruparPorUp2205(lista);

    const resumoUps = grupos.map(u => ({
        "Centro Florestal": window.CODIGO_CENTRO_NF_MUCURI,
        "UP / Projeto": u.up,
        "Qtd. Total Viagens": u.totalViagens,
        "Volume Total (m³)": Number(u.totalVol.toFixed(2)),
        "Falta Emitir NF (Qtd)": u.faltaQtd,
        "Falta Emitir NF (R$)": Number(u.faltaVal.toFixed(2)),
        "Já no QDP (Qtd)": u.qdpQtd,
        "Já no QDP (R$)": Number(u.qdpVal.toFixed(2)),
        "Com NF/CT-e SGC (Qtd)": u.docQtd,
        "Com NF/CT-e SGC (R$)": Number(u.docVal.toFixed(2)),
        "Asfalto (km)": Number(u.asfalto.toFixed(2)),
        "Terra (km)": Number(u.terra.toFixed(2)),
        "Tarifa SGC (R$)": Number(u.tarifa.toFixed(2)),
        "Valor Total Base NF (R$)": Number(u.totalVal.toFixed(2))
    }));

    if (resumoUps.length > 0) {
        const stats = window.calcularEstatisticas2205(lista);
        resumoUps.push({
            "Centro Florestal": "TOTAL GERAL",
            "UP / Projeto": `${resumoUps.length} UPs`,
            "Qtd. Total Viagens": stats.totalQtd,
            "Volume Total (m³)": Number(stats.totalVol.toFixed(2)),
            "Falta Emitir NF (Qtd)": stats.faltaQtd,
            "Falta Emitir NF (R$)": Number(stats.faltaVal.toFixed(2)),
            "Já no QDP (Qtd)": stats.qdpQtd,
            "Já no QDP (R$)": Number(stats.qdpVal.toFixed(2)),
            "Com NF/CT-e SGC (Qtd)": stats.docQtd,
            "Com NF/CT-e SGC (R$)": Number(stats.docVal.toFixed(2)),
            "Asfalto (km)": 0,
            "Terra (km)": 0,
            "Tarifa SGC (R$)": 0,
            "Valor Total Base NF (R$)": Number(stats.totalVal.toFixed(2))
        });
        const wsUp = XLSX.utils.json_to_sheet(resumoUps);
        if (typeof window.estilizarPlanilhaExcelProfissional === 'function') {
            window.estilizarPlanilhaExcelProfissional(wsUp, resumoUps);
        }
        XLSX.utils.book_append_sheet(wb, wsUp, "1. Resumo NF por UP (2205)");
    }

    const listaFalta = lista.filter(v => v.status2205 === 'FALTA_NF');
    if (listaFalta.length > 0) {
        const rowsFalta = window.montarLinhasExcel2205(listaFalta);
        const wsFalta = XLSX.utils.json_to_sheet(rowsFalta);
        if (typeof window.estilizarPlanilhaExcelProfissional === 'function') {
            window.estilizarPlanilhaExcelProfissional(wsFalta, rowsFalta);
        }
        XLSX.utils.book_append_sheet(wb, wsFalta, "2. Falta Emitir NF (2205)");
    }

    const rowsDet = window.montarLinhasExcel2205(lista);
    const wsDet = XLSX.utils.json_to_sheet(rowsDet);
    if (typeof window.estilizarPlanilhaExcelProfissional === 'function') {
        window.estilizarPlanilhaExcelProfissional(wsDet, rowsDet);
    }
    XLSX.utils.book_append_sheet(wb, wsDet, "3. Todas Viagens (2205)");

    const periodoStr = window.qdpResumoCache?.metaInfo?.periodoStr || 'Periodo';
    const dataLimpa = periodoStr.replace(/[^0-9a-zA-Z]/g, '_');
    XLSX.writeFile(wb, `Relatorio_NF_Centro_2205_${dataLimpa}.xlsx`);
};