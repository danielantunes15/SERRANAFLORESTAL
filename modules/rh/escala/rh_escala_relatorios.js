// ==================== modules/rh/escala/rh_escala_relatorios.js ====================

// ==================== HISTÓRICO INDIVIDUAL E AUDITORIA ====================
function formatarDetalheDeParaHistoricoRH(h) {
    let html = `<div>${h.status_anterior || '-'} <i class="fas fa-arrow-right text-[10px] mx-1 text-slate-500"></i> <strong class="text-white">${h.status_novo || 'Removido'}</strong></div>`;
    if (h.turno_anterior !== h.turno_novo && (h.turno_anterior || h.turno_novo)) {
        html += `<div class="text-[11px] text-amber-300 mt-0.5"><i class="far fa-clock mr-1"></i>Horário: ${h.turno_anterior || '-'} &rarr; <strong>${h.turno_novo || '-'}</strong></div>`;
    }
    return html;
}

window.abrirModalHistoricoColabRH = async function(colabId) {
    const client = getSupabaseClientRHEscala();
    const colab = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    document.getElementById('rhHistColabSubtitulo').textContent = colab ? `${colab.nome} • ${colab.funcao || '-'}` : `ID ${colabId}`;
    const tbody = document.getElementById('rhHistColabTbody');
    tbody.innerHTML = '<tr><td colspan="6" class="p-6 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i>Buscando histórico...</td></tr>';

    const modal = document.getElementById('modalHistoricoColabEscalaRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    if (!client) return;
    const { data, error } = await client
        .from('rh_escalas_historico')
        .select('*')
        .eq('colaborador_id', String(colabId))
        .order('alterado_em', { ascending: false })
        .limit(100);

    if (error || !data || data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="p-6 text-center text-slate-400">Nenhuma alteração registrada para este colaborador.</td></tr>';
        return;
    }

    tbody.innerHTML = data.map(h => {
        const dtAlt = new Date(h.alterado_em).toLocaleString('pt-BR');
        const dtEsc = formatarDataBRRHEscala(h.data_escala);
        return `<tr class="hover:bg-slate-800/40">
            <td class="px-3 py-2 text-slate-300 whitespace-nowrap">${dtAlt}</td>
            <td class="px-3 py-2 text-white font-semibold">${h.alterado_por || '-'}</td>
            <td class="px-3 py-2 text-emerald-300 font-semibold">${dtEsc}</td>
            <td class="px-3 py-2"><span class="px-2 py-0.5 rounded bg-slate-800 text-blue-300 text-[10px] font-bold">${h.acao}</span></td>
            <td class="px-3 py-2 text-slate-200">${formatarDetalheDeParaHistoricoRH(h)}</td>
            <td class="px-3 py-2 text-slate-400">${h.observacao || '-'}</td>
        </tr>`;
    }).join('');
};

window.fecharModalHistoricoColabRH = function() {
    const modal = document.getElementById('modalHistoricoColabEscalaRH');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.carregarAuditoriaGeralRH = async function() {
    const client = getSupabaseClientRHEscala();
    const tbody = document.getElementById('rhAuditoriaTbody');
    if (!client || !tbody) return;

    tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i>Carregando auditoria...</td></tr>';

    const filialId = getFilialAtualRHEscala();
    let q = client.from('rh_escalas_historico').select('*').order('alterado_em', { ascending: false }).limit(200);
    if (filialId !== null) q = q.eq('filial_id', filialId);

    const { data, error } = await q;
    if (error) {
        tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-red-400">Erro: ${error.message}</td></tr>`;
        return;
    }

    window.__rhEscalaState.auditoriaLogs = data || [];
    window.renderizarTabelaAuditoriaRH();
};

window.renderizarTabelaAuditoriaRH = function() {
    const tbody = document.getElementById('rhAuditoriaTbody');
    if (!tbody) return;

    const termo = (document.getElementById('rhAuditoriaBusca')?.value || '').trim().toLowerCase();
    const logs = (window.__rhEscalaState.auditoriaLogs || []).filter(h => {
        if (!termo) return true;
        return String(h.colaborador_nome || '').toLowerCase().includes(termo) ||
               String(h.alterado_por || '').toLowerCase().includes(termo) ||
               String(h.funcao || '').toLowerCase().includes(termo);
    });

    if (logs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-400">Nenhum registro de auditoria encontrado.</td></tr>';
        return;
    }

    tbody.innerHTML = logs.map(h => {
        const dtAlt = new Date(h.alterado_em).toLocaleString('pt-BR');
        const dtEsc = formatarDataBRRHEscala(h.data_escala);
        return `<tr class="hover:bg-slate-800/40">
            <td class="px-4 py-2.5 text-slate-300 whitespace-nowrap">${dtAlt}</td>
            <td class="px-4 py-2.5 text-white font-semibold">${h.alterado_por || '-'}</td>
            <td class="px-4 py-2.5"><div class="text-white font-semibold">${h.colaborador_nome || '-'}</div><div class="text-[10px] text-slate-400">${h.funcao || '-'}</div></td>
            <td class="px-4 py-2.5 text-emerald-300 font-semibold">${dtEsc}</td>
            <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded bg-slate-800 text-blue-300 text-[10px] font-bold">${h.acao}</span></td>
            <td class="px-4 py-2.5 text-slate-200">${formatarDetalheDeParaHistoricoRH(h)}</td>
            <td class="px-4 py-2.5 text-slate-400">${h.observacao || '-'}</td>
        </tr>`;
    }).join('');
};

// ==================== EXPORTAÇÃO EXCEL CORPORATIVA (FORMATADA, CENTRALIZADA E POR FUNÇÃO) ====================
window.exportarEscalaRHExcel = function() {
    const { ano, mes, diasNoMes, configMap, extrasBHMap, feriadosMapMes } = window.__rhEscalaState;
    const filtrados = getColaboradoresFiltradosRHEscala();

    if (filtrados.length === 0) {
        alert('Nenhum colaborador encontrado para exportar.');
        return;
    }

    const mesStr = String(mes).padStart(2, '0');
    const hojeStr = getDataHojeISORHEscala();
    const dataRefSemanal = getDataReferenciaSemanalRH();
    const limiteRef = getLimiteSemanalPorDataRH(dataRefSemanal);
    const diasSemana = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const totalColunas = 7 + diasNoMes + 10;

    const grupos = {};
    filtrados.forEach(c => {
        const f = c.funcao || 'SEM FUNÇÃO DEFINIDA';
        if (!grupos[f]) grupos[f] = [];
        grupos[f].push(c);
    });
    const funcoesOrdenadas = Object.keys(grupos).sort();

    let geralTrab = 0, geralFolg = 0, geralFerias = 0, geralAtest = 0, geralLicencas = 0, geralFaltas = 0, geralExtras = 0, geralHhtHoje = 0, geralHhtMes = 0;

    let html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="[http://www.w3.org/TR/REC-html40](http://www.w3.org/TR/REC-html40)">
    <head>
        <meta charset="UTF-8">
        <style>
            table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 10pt; }
            th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: center; vertical-align: middle; }
            .title { background-color: #0f172a; color: #ffffff; font-size: 14pt; font-weight: bold; text-align: center; padding: 10px; }
            .subtitle { background-color: #1e293b; color: #e2e8f0; font-size: 9pt; text-align: center; padding: 6px; }
            .funcao-header { background-color: #065f46; color: #ffffff; font-size: 11pt; font-weight: bold; text-align: left; padding: 7px 10px; }
            .col-header { background-color: #334155; color: #ffffff; font-weight: bold; font-size: 9pt; }
            .col-feriado { background-color: #9f1239; color: #ffffff; font-weight: bold; font-size: 9pt; }
            .col-fds { background-color: #475569; color: #fde68a; font-weight: bold; font-size: 9pt; }
            .text-left { text-align: left; }
            .total-row { background-color: #0f172a; color: #ffffff; font-weight: bold; font-size: 10pt; }
        </style>
    </head>
    <body>
        <table>
            <tr>
                <td colspan="${totalColunas}" class="title">SERRANALOG FLORESTAL — ESCALA CORPORATIVA DE COLABORADORES (${mesStr}/${ano})</td>
            </tr>
            <tr>
                <td colspan="${totalColunas}" class="subtitle">
                    Gerado em ${new Date().toLocaleString('pt-BR')} | Total de Colaboradores: ${filtrados.length} | Limite Semanal Ref (${formatarDataBRRHEscala(dataRefSemanal)}): ${limiteRef}h | Legenda: D=Dia | N=Noite | T=Adm | EX=Extra | F=Folga | DSR=Descanso | FER=Feriado | FE=Férias | AT=Atestado | LIC=Licença | FA=Falta
                </td>
            </tr>
    `;

    let headerColsHtml = '<tr>';
    headerColsHtml += '<th class="col-header">Matrícula</th>';
    headerColsHtml += '<th class="col-header">Colaborador</th>';
    headerColsHtml += '<th class="col-header">Setor</th>';
    headerColsHtml += '<th class="col-header">Letra</th>';
    headerColsHtml += '<th class="col-header">Escala</th>';
    headerColsHtml += '<th class="col-header">Horário</th>';
    headerColsHtml += '<th class="col-header">Almoço</th>';

    for (let d = 1; d <= diasNoMes; d++) {
        const dt = new Date(ano, mes - 1, d);
        const dow = dt.getDay();
        const dataStr = `${ano}-${mesStr}-${String(d).padStart(2, '0')}`;
        const fer = feriadosMapMes[dataStr];
        const cls = fer ? 'col-feriado' : ((dow === 0 || dow === 6) ? 'col-fds' : 'col-header');
        headerColsHtml += `<th class="${cls}">${String(d).padStart(2, '0')}<br>${fer ? 'FER' : diasSemana[dow]}</th>`;
    }

    headerColsHtml += `<th class="col-header">Sem. (${limiteRef}h)</th>`;
    headerColsHtml += '<th class="col-header">Trab</th>';
    headerColsHtml += '<th class="col-header">Folg</th>';
    headerColsHtml += '<th class="col-header">Férias</th>';
    headerColsHtml += '<th class="col-header">Atest.</th>';
    headerColsHtml += '<th class="col-header">Licenças</th>';
    headerColsHtml += '<th class="col-header">Faltas</th>';
    headerColsHtml += '<th class="col-header">Extras</th>';
    headerColsHtml += '<th class="col-header">HHT Hoje</th>';
    headerColsHtml += '<th class="col-header">HHT Mês</th>';
    headerColsHtml += '</tr>';

    funcoesOrdenadas.forEach(funcao => {
        const listaFuncao = grupos[funcao];
        html += `<tr><td colspan="${totalColunas}" class="funcao-header">FUNÇÃO: ${funcao.toUpperCase()} (${listaFuncao.length} colaborador${listaFuncao.length > 1 ? 'es' : ''})</td></tr>`;
        html += headerColsHtml;

        listaFuncao.forEach(c => {
            const cfgColab = configMap[String(c.id)];
            const matFmt = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-';
            const nomeSetor = getNomeSetorRHEscala(c.setor_id);
            const letraTxt = cfgColab && cfgColab.letra ? cfgColab.letra : '-';
            const escalaTxt = cfgColab ? `${cfgColab.modelo_escala} (${cfgColab.jornada_horas})` : '-';
            const horarioTxt = cfgColab
                ? (cfgColab.horario === HORARIO_ADM_PADRAO
                    ? (dataRefSemanal >= DATA_VIGENCIA_EC141 ? '07:30-16:50' : '07:00-17:00 (Sex 16:00)')
                    : cfgColab.horario)
                : '-';
            const almocoTxt = cfgColab ? formatarIntervaloAlmocoRH(cfgColab.intervalo_almoco_min) : '-';
            const cargaSem = calcularCargaSemanalColaboradorRH(c.id, dataRefSemanal);

            let totalTrab = 0, totalFolg = 0, totalFerias = 0, totalAtest = 0, totalLicencas = 0, totalFaltas = 0, totalExtras = 0, totalHhtHoje = 0, totalHhtMes = 0;

            html += '<tr>';
            html += `<td>${matFmt}</td>`;
            html += `<td class="text-left"><strong>${c.nome || ''}</strong></td>`;
            html += `<td>${nomeSetor}</td>`;
            html += `<td><strong>${letraTxt}</strong></td>`;
            html += `<td>${escalaTxt}</td>`;
            html += `<td>${horarioTxt}</td>`;
            html += `<td>${almocoTxt}</td>`;

            for (let d = 1; d <= diasNoMes; d++) {
                const dataStr = `${ano}-${mesStr}-${String(d).padStart(2, '0')}`;
                const reg = calcularEscalaDiaAutomaticaRH(c.id, dataStr);
                const st = reg ? reg.status : '-';

                if (st === 'NAO_ADMITIDO') {
                    html += '<td style="background-color:#f1f5f9; color:#94a3b8; font-size:8pt;">PRÉ</td>';
                } else if (st === 'DESLIGADO') {
                    html += '<td style="background-color:#f1f5f9; color:#94a3b8; font-size:8pt;">DESL</td>';
                } else {
                    const stCfg = RH_ESCALA_STATUS_CONFIG[st];
                    const bg = stCfg ? stCfg.xlsBg : '#ffffff';
                    const color = stCfg ? stCfg.xlsColor : '#64748b';
                    html += `<td style="background-color:${bg}; color:${color}; font-weight:bold;">${st}</td>`;

                    if (reg) {
                        if (['D', 'N', 'T', 'M', 'TA', 'TR', 'EX'].includes(st)) {
                            totalTrab++;
                            const hrs = typeof reg.horas_liquidas === 'number'
                                ? reg.horas_liquidas
                                : (parseHorasJornadaRH(reg.jornada_horas) || (['D', 'N'].includes(st) ? 12 : 8));
                            totalHhtMes += hrs;
                            if (dataStr <= hojeStr) totalHhtHoje += hrs;
                        } else if (['F', 'DSR', 'FER'].includes(st)) {
                            totalFolg++;
                        } else if (st === 'FE') {
                            totalFerias++;
                        } else if (st === 'AT') {
                            totalAtest++;
                        } else if (st === 'LIC') {
                            totalLicencas++;
                        } else if (st === 'FA') {
                            totalFaltas++;
                        }
                    }
                }
                if (extrasBHMap[`${String(c.id)}_${dataStr}`]) totalExtras++;
            }

            geralTrab += totalTrab;
            geralFolg += totalFolg;
            geralFerias += totalFerias;
            geralAtest += totalAtest;
            geralLicencas += totalLicencas;
            geralFaltas += totalFaltas;
            geralExtras += totalExtras;
            geralHhtHoje += totalHhtHoje;
            geralHhtMes += totalHhtMes;

            const semBg = cargaSem.excedeu ? '#fee2e2' : '#e0f2fe';
            const semColor = cargaSem.excedeu ? '#991b1b' : '#075985';

            html += `<td style="background-color:${semBg}; color:${semColor}; font-weight:bold;">${formatarHorasMinutosRH(cargaSem.horasSemanais)}</td>`;
            html += `<td style="background-color:#ecfdf5; color:#065f46; font-weight:bold;">${totalTrab}</td>`;
            html += `<td style="background-color:#f0f9ff; color:#075985;">${totalFolg}</td>`;
            html += `<td style="background-color:#fffbeb; color:#92400e;">${totalFerias}</td>`;
            html += `<td style="background-color:#fff7ed; color:#9a3412;">${totalAtest}</td>`;
            html += `<td style="background-color:#f5f3ff; color:#5b21b6;">${totalLicencas}</td>`;
            html += `<td style="background-color:#fef2f2; color:#991b1b;">${totalFaltas}</td>`;
            html += `<td style="background-color:#fdf4ff; color:#86198f; font-weight:bold;">${totalExtras}</td>`;
            html += `<td style="background-color:#fefce8; color:#854d0e; font-weight:bold;">${formatarHorasMinutosRH(totalHhtHoje)}</td>`;
            html += `<td style="background-color:#f8fafc; color:#0f172a; font-weight:bold;">${formatarHorasMinutosRH(totalHhtMes)}</td>`;
            html += '</tr>';
        });
    });

    html += `
        <tr>
            <td colspan="${7 + diasNoMes + 1}" class="total-row" style="text-align:right; padding-right:12px;">TOTAL GERAL (${filtrados.length} COLABORADORES):</td>
            <td class="total-row">${geralTrab}</td>
            <td class="total-row">${geralFolg}</td>
            <td class="total-row">${geralFerias}</td>
            <td class="total-row">${geralAtest}</td>
            <td class="total-row">${geralLicencas}</td>
            <td class="total-row">${geralFaltas}</td>
            <td class="total-row">${geralExtras}</td>
            <td class="total-row">${formatarHorasMinutosRH(geralHhtHoje)}</td>
            <td class="total-row">${formatarHorasMinutosRH(geralHhtMes)}</td>
        </tr>
        </table>
    </body>
    </html>`;

    const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Escala_Corporativa_RH_${mesStr}_${ano}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};