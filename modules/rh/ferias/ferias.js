// ==================== MÓDULO RH: CONTROLE DE FÉRIAS ====================
window.rhFeriasLista = [];
window.rhFeriasColaboradores = [];
window.rhFeriasVencimentos = [];
window.rhFeriasAbaAtual = 'vencer';

window.obterFilialFeriasRH = function() {
    if (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') {
        const parsed = parseInt(window.currentUser.filial_id, 10);
        return isNaN(parsed) ? null : parsed;
    }
    return null;
};

window.obterHojeIsoLocalFerias = function() {
    const hoje = new Date();
    const ano = hoje.getFullYear();
    const mes = String(hoje.getMonth() + 1).padStart(2, '0');
    const dia = String(hoje.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
};

window.sincronizarStatusAutomaticoFerias = async function() {
    if (!Array.isArray(window.rhFeriasLista) || window.rhFeriasLista.length === 0) return;

    const hojeIso = window.obterHojeIsoLocalFerias();
    const atualizacoes = [];

    window.rhFeriasLista.forEach(item => {
        const inicio = item.data_inicio ? String(item.data_inicio).split('T')[0] : '';
        const fim = item.data_fim ? String(item.data_fim).split('T')[0] : '';
        if (!inicio || !fim) return;

        let novoStatus = null;
        if (item.status === 'Aprovada' && inicio <= hojeIso && fim >= hojeIso) {
            novoStatus = 'Em Gozo';
        } else if ((item.status === 'Aprovada' || item.status === 'Em Gozo') && fim < hojeIso) {
            novoStatus = 'Concluída';
        }

        if (novoStatus && novoStatus !== item.status) {
            item.status = novoStatus;
            atualizacoes.push({ id: item.id, status: novoStatus });
        }
    });

    if (atualizacoes.length > 0 && window.supabaseClient) {
        const agora = new Date().toISOString();
        await Promise.allSettled(
            atualizacoes.map(att =>
                window.supabaseClient
                    .from('rh_ferias')
                    .update({ status: att.status, updated_at: agora })
                    .eq('id', att.id)
            )
        );
    }
};

window.initRhFerias = async function() {
    await window.carregarColaboradoresParaFerias();
    await window.carregarRegistrosFerias();
    await window.sincronizarStatusAutomaticoFerias();
    window.calcularVencimentosColaboradores();
    window.atualizarKpisFerias();
    window.renderizarTabelaVencimentos();
    window.renderizarTabelaFerias();
};

window.alternarAbaFerias = function(aba) {
    window.rhFeriasAbaAtual = aba;
    const divVencer = document.getElementById('abaFeriasVencer');
    const divProg = document.getElementById('abaFeriasProgramadas');
    const btnVencer = document.getElementById('btnAbaFeriasVencer');
    const btnProg = document.getElementById('btnAbaFeriasProgramadas');

    if (aba === 'vencer') {
        if (divVencer) divVencer.style.display = 'block';
        if (divProg) divProg.style.display = 'none';
        if (btnVencer) { btnVencer.style.background = '#2563eb'; btnVencer.style.color = '#ffffff'; btnVencer.style.borderColor = '#3b82f6'; }
        if (btnProg) { btnProg.style.background = '#161b26'; btnProg.style.color = '#9ca3af'; btnProg.style.borderColor = '#263043'; }
    } else {
        if (divVencer) divVencer.style.display = 'none';
        if (divProg) divProg.style.display = 'block';
        if (btnProg) { btnProg.style.background = '#2563eb'; btnProg.style.color = '#ffffff'; btnProg.style.borderColor = '#3b82f6'; }
        if (btnVencer) { btnVencer.style.background = '#161b26'; btnVencer.style.color = '#9ca3af'; btnVencer.style.borderColor = '#263043'; }
    }
};

window.carregarColaboradoresParaFerias = async function() {
    if (!window.supabaseClient) return;
    try {
        let query = window.supabaseClient
            .from('rh_colaboradores')
            .select('id, nome, funcao, data_admissao, status, filial_id')
            .order('nome', { ascending: true });

        const filialId = window.obterFilialFeriasRH();
        if (filialId !== null) {
            query = query.eq('filial_id', filialId);
        }

        const { data, error } = await query;
        if (error) throw error;

        window.rhFeriasColaboradores = (data || []).filter(c => {
            const st = (c.status || '').toLowerCase();
            return st !== 'inativo' && st !== 'desligado';
        });

        const select = document.getElementById('feriasColaboradorId');
        if (select) {
            let html = '<option value="">Selecione o colaborador...</option>';
            window.rhFeriasColaboradores.forEach(col => {
                html += `<option value="${col.id}">${col.nome}${col.funcao ? ' - ' + col.funcao : ''}</option>`;
            });
            select.innerHTML = html;
        }
    } catch (err) {
        console.error('Erro ao carregar colaboradores para férias:', err);
    }
};

window.carregarRegistrosFerias = async function() {
    if (!window.supabaseClient) return;
    try {
        let query = window.supabaseClient
            .from('rh_ferias')
            .select('*')
            .order('data_inicio', { ascending: false });

        const filialId = window.obterFilialFeriasRH();
        if (filialId !== null) {
            query = query.eq('filial_id', filialId);
        }

        const { data, error } = await query;
        if (error) throw error;

        window.rhFeriasLista = data || [];
    } catch (err) {
        console.error('Erro ao carregar férias:', err);
        window.rhFeriasLista = [];
    }
};

window.calcularVencimentosColaboradores = function() {
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    const lista = [];

    window.rhFeriasColaboradores.forEach(col => {
        if (!col.data_admissao) return;

        // Verifica o último período aquisitivo já concluído ou em gozo para esse colaborador
        const feriasDoCol = window.rhFeriasLista.filter(f =>
            String(f.colaborador_id) === String(col.id) &&
            (f.status === 'Concluída' || f.status === 'Em Gozo' || f.status === 'Aprovada')
        );

        let aqInicio;
        if (feriasDoCol.length > 0) {
            // Ordena pelo fim do período aquisitivo mais recente
            feriasDoCol.sort((a, b) => (b.periodo_aquisitivo_fim || '').localeCompare(a.periodo_aquisitivo_fim || ''));
            const ultimoFim = new Date(feriasDoCol[0].periodo_aquisitivo_fim + 'T00:00:00');
            aqInicio = new Date(ultimoFim);
            aqInicio.setDate(aqInicio.getDate() + 1);
        } else {
            aqInicio = new Date(col.data_admissao.split('T')[0] + 'T00:00:00');
        }

        const aqFim = new Date(aqInicio);
        aqFim.setFullYear(aqFim.getFullYear() + 1);
        aqFim.setDate(aqFim.getDate() - 1);

        // Data limite para iniciar o gozo (11 meses após o fim do aquisitivo)
        const limiteConcessao = new Date(aqFim);
        limiteConcessao.setMonth(limiteConcessao.getMonth() + 11);

        const diffMs = limiteConcessao.getTime() - hoje.getTime();
        const diasRestantes = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

        let situacao = 'Em Dia';
        if (diasRestantes < 0) situacao = 'Vencida';
        else if (diasRestantes <= 60) situacao = 'Crítico';
        else if (diasRestantes <= 120) situacao = 'Atenção';

        // Verifica se já tem programação pendente ou aprovada
        const jaProgramada = window.rhFeriasLista.find(f =>
            String(f.colaborador_id) === String(col.id) &&
            (f.status === 'Aguardando Aprovação' || f.status === 'Aprovada' || f.status === 'Em Gozo')
        );

        lista.push({
            colaborador_id: col.id,
            nome: col.nome,
            funcao: col.funcao || '-',
            data_admissao: col.data_admissao.split('T')[0],
            aq_inicio: aqInicio.toISOString().split('T')[0],
            aq_fim: aqFim.toISOString().split('T')[0],
            limite_concessao: limiteConcessao.toISOString().split('T')[0],
            dias_restantes: diasRestantes,
            situacao: situacao,
            ja_programada: jaProgramada || null
        });
    });

    // Ordena do mais urgente (mais vencido) para o mais tranquilo
    lista.sort((a, b) => a.dias_restantes - b.dias_restantes);
    window.rhFeriasVencimentos = lista;
};

window.formatarDataBrFerias = function(isoDate) {
    if (!isoDate) return '-';
    const partes = isoDate.split('T')[0].split('-');
    if (partes.length !== 3) return isoDate;
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
};

window.atualizarKpisFerias = function() {
    const vencidas = window.rhFeriasVencimentos.filter(v => v.situacao === 'Vencida').length;
    const alerta60 = window.rhFeriasVencimentos.filter(v => v.situacao === 'Crítico').length;
    const pendentes = window.rhFeriasLista.filter(f => f.status === 'Aguardando Aprovação').length;
    const emGozo = window.rhFeriasLista.filter(f => f.status === 'Em Gozo').length;

    const elVenc = document.getElementById('kpiFeriasVencidas');
    const elAlerta = document.getElementById('kpiFeriasAlerta');
    const elPend = document.getElementById('kpiFeriasPendentes');
    const elGozo = document.getElementById('kpiFeriasEmGozo');

    if (elVenc) elVenc.textContent = vencidas;
    if (elAlerta) elAlerta.textContent = alerta60;
    if (elPend) elPend.textContent = pendentes;
    if (elGozo) elGozo.textContent = emGozo;
};

window.renderizarTabelaVencimentos = function() {
    const tbody = document.getElementById('tabelaVencimentosBody');
    if (!tbody) return;

    const busca = (document.getElementById('filtroVencerBusca')?.value || '').toLowerCase().trim();
    const sitFiltro = document.getElementById('filtroVencerSituacao')?.value || '';

    const filtrados = window.rhFeriasVencimentos.filter(item => {
        const matchBusca = !busca ||
            item.nome.toLowerCase().includes(busca) ||
            item.funcao.toLowerCase().includes(busca);
        const matchSit = !sitFiltro || item.situacao === sitFiltro;
        return matchBusca && matchSit;
    });

    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="padding: 24px; text-align: center; color: #9ca3af;">Nenhum colaborador encontrado com data de admissão cadastrada.</td></tr>';
        return;
    }

    let html = '';
    filtrados.forEach(item => {
        let cor = '#22c55e', bg = 'rgba(34, 197, 94, 0.15)', textoSit = 'Em Dia';
        if (item.situacao === 'Vencida') { cor = '#ef4444'; bg = 'rgba(239, 68, 68, 0.18)'; textoSit = 'Vencida'; }
        else if (item.situacao === 'Crítico') { cor = '#f59e0b'; bg = 'rgba(245, 158, 11, 0.18)'; textoSit = 'A Vencer (≤60d)'; }
        else if (item.situacao === 'Atenção') { cor = '#3b82f6'; bg = 'rgba(59, 130, 246, 0.18)'; textoSit = 'Atenção'; }

        const prazoTexto = item.dias_restantes < 0
            ? `<span style="color: #ef4444; font-weight: 800;">${Math.abs(item.dias_restantes)}d atraso</span>`
            : `<span style="color: #e5e7eb; font-weight: 600;">${item.dias_restantes} dias</span>`;

        const btnAcao = item.ja_programada
            ? `<button onclick="alternarAbaFerias('programadas')" style="background: rgba(59,130,246,0.15); color: #60a5fa; border: 1px solid #3b82f6; padding: 5px 10px; border-radius: 6px; cursor: pointer; font-size: 0.75rem; font-weight: 700;">
                   Ver (${item.ja_programada.status})
               </button>`
            : `<button onclick="programarFeriasParaColaborador('${item.colaborador_id}', '${item.aq_inicio}', '${item.aq_fim}', '${item.limite_concessao}')"
                   style="background: #22c55e; color: #052e16; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-size: 0.78rem; font-weight: 800;">
                   <i class="fas fa-calendar-plus"></i> Programar
               </button>`;

        html += `
            <tr style="border-bottom: 1px solid #263043;">
                <td style="padding: 10px 14px;">
                    <div style="font-weight: 700; color: #ffffff;">${item.nome}</div>
                    <div style="font-size: 0.75rem; color: #9ca3af;">${item.funcao}</div>
                </td>
                <td style="padding: 10px 14px; color: #d1d5db;">${window.formatarDataBrFerias(item.data_admissao)}</td>
                <td style="padding: 10px 14px; color: #d1d5db;">${window.formatarDataBrFerias(item.aq_inicio)} a ${window.formatarDataBrFerias(item.aq_fim)}</td>
                <td style="padding: 10px 14px; color: #ffffff; font-weight: 600;">${window.formatarDataBrFerias(item.limite_concessao)}</td>
                <td style="padding: 10px 14px; text-align: center;">${prazoTexto}</td>
                <td style="padding: 10px 14px; text-align: center;">
                    <span style="background: ${bg}; color: ${cor}; border: 1px solid ${cor}; padding: 3px 10px; border-radius: 999px; font-size: 0.74rem; font-weight: 700;">
                        ${textoSit}
                    </span>
                </td>
                <td style="padding: 10px 14px; text-align: center;">${btnAcao}</td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
};

window.renderizarTabelaFerias = function() {
    const tbody = document.getElementById('tabelaFeriasBody');
    if (!tbody) return;

    const busca = (document.getElementById('filtroFeriasBusca')?.value || '').toLowerCase().trim();
    const statusFiltro = document.getElementById('filtroFeriasStatus')?.value || '';
    const mesFiltro = document.getElementById('filtroFeriasMes')?.value || '';

    const filtrados = window.rhFeriasLista.filter(item => {
        const matchBusca = !busca ||
            (item.colaborador_nome || '').toLowerCase().includes(busca) ||
            (item.colaborador_cargo || '').toLowerCase().includes(busca);
        const matchStatus = !statusFiltro || item.status === statusFiltro;
        const matchMes = !mesFiltro || (item.data_inicio || '').startsWith(mesFiltro);
        return matchBusca && matchStatus && matchMes;
    });

    if (filtrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="padding: 24px; text-align: center; color: #9ca3af;">Nenhuma programação de férias registrada ainda. Use a aba "Férias a Vencer" para programar.</td></tr>';
        return;
    }

    let html = '';
    filtrados.forEach(item => {
        let badgeCor = '#3b82f6', badgeBg = 'rgba(59, 130, 246, 0.15)';
        if (item.status === 'Aguardando Aprovação') { badgeCor = '#f59e0b'; badgeBg = 'rgba(245, 158, 11, 0.15)'; }
        else if (item.status === 'Aprovada') { badgeCor = '#60a5fa'; badgeBg = 'rgba(96, 165, 250, 0.15)'; }
        else if (item.status === 'Em Gozo') { badgeCor = '#22c55e'; badgeBg = 'rgba(34, 197, 94, 0.15)'; }
        else if (item.status === 'Concluída') { badgeCor = '#9ca3af'; badgeBg = 'rgba(156, 163, 175, 0.15)'; }
        else if (item.status === 'Recusada' || item.status === 'Cancelada') { badgeCor = '#ef4444'; badgeBg = 'rgba(239, 68, 68, 0.15)'; }

        const botoesAprovacao = (item.status === 'Aguardando Aprovação' || item.status === 'Programada')
            ? `
                <button onclick="alterarStatusFerias(${item.id}, 'Aprovada')" title="Aceitar / Aprovar Férias"
                    style="background: rgba(34,197,94,0.18); color: #22c55e; border: 1px solid #22c55e; padding: 5px 8px; border-radius: 6px; cursor: pointer; margin-right: 4px; font-weight: 700;">
                    <i class="fas fa-check"></i>
                </button>
                <button onclick="alterarStatusFerias(${item.id}, 'Recusada')" title="Recusar Férias"
                    style="background: rgba(239,68,68,0.18); color: #ef4444; border: 1px solid #ef4444; padding: 5px 8px; border-radius: 6px; cursor: pointer; margin-right: 4px; font-weight: 700;">
                    <i class="fas fa-times"></i>
                </button>
              `
            : '';

        html += `
            <tr style="border-bottom: 1px solid #263043;">
                <td style="padding: 10px 14px;">
                    <div style="font-weight: 700; color: #ffffff;">${item.colaborador_nome}</div>
                    <div style="font-size: 0.75rem; color: #9ca3af;">${item.colaborador_cargo || '-'}</div>
                </td>
                <td style="padding: 10px 14px; color: #d1d5db;">
                    ${window.formatarDataBrFerias(item.periodo_aquisitivo_inicio)} a ${window.formatarDataBrFerias(item.periodo_aquisitivo_fim)}
                </td>
                <td style="padding: 10px 14px; color: #ffffff; font-weight: 600;">
                    ${window.formatarDataBrFerias(item.data_inicio)} a ${window.formatarDataBrFerias(item.data_fim)}
                </td>
                <td style="padding: 10px 14px; text-align: center; color: #d1d5db;">
                    <strong>${item.dias_gozo}d</strong>
                    ${item.abono_pecuniario && item.dias_abono > 0 ? `<div style="font-size: 0.72rem; color: #f59e0b;">+ ${item.dias_abono}d abono</div>` : ''}
                </td>
                <td style="padding: 10px 14px; text-align: center;">
                    <span style="background: ${badgeBg}; color: ${badgeCor}; border: 1px solid ${badgeCor}; padding: 4px 10px; border-radius: 999px; font-size: 0.74rem; font-weight: 700;">
                        ${item.status}
                    </span>
                </td>
                <td style="padding: 10px 14px; text-align: center; white-space: nowrap;">
                    ${botoesAprovacao}
                    <button onclick="editarFerias(${item.id})" title="Alterar" style="background: transparent; color: #60a5fa; border: 1px solid #3b82f6; padding: 5px 8px; border-radius: 6px; cursor: pointer; margin-right: 4px;">
                        <i class="fas fa-pen"></i>
                    </button>
                    <button onclick="excluirFerias(${item.id})" title="Excluir" style="background: transparent; color: #f87171; border: 1px solid #ef4444; padding: 5px 8px; border-radius: 6px; cursor: pointer;">
                        <i class="fas fa-trash"></i>
                    </button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
};

window.alterarStatusFerias = async function(id, novoStatus) {
    const acaoTexto = novoStatus === 'Aprovada' ? 'APROVAR' : 'RECUSAR';
    if (!confirm(`Deseja realmente ${acaoTexto} esta programação de férias?`)) return;

    try {
        const { error } = await window.supabaseClient
            .from('rh_ferias')
            .update({ status: novoStatus, updated_at: new Date().toISOString() })
            .eq('id', id);
        if (error) throw error;

        await window.initRhFerias();
    } catch (err) {
        console.error('Erro ao alterar status das férias:', err);
        alert('Erro ao atualizar o status.');
    }
};

window.limparFiltrosFerias = function() {
    document.getElementById('filtroFeriasBusca').value = '';
    document.getElementById('filtroFeriasStatus').value = '';
    document.getElementById('filtroFeriasMes').value = '';
    window.renderizarTabelaFerias();
};

window.programarFeriasParaColaborador = async function(colId, aqInicio, aqFim, limite) {
    await window.abrirModalFerias();
    document.getElementById('feriasColaboradorId').value = colId;
    document.getElementById('feriasAqInicio').value = aqInicio;
    document.getElementById('feriasAqFim').value = aqFim;
    document.getElementById('feriasLimiteConcessao').value = limite;
    document.getElementById('feriasStatus').value = 'Aguardando Aprovação';
};

window.abrirModalFerias = async function() {
    if (window.rhFeriasColaboradores.length === 0) {
        await window.carregarColaboradoresParaFerias();
    }

    document.getElementById('modalFeriasTitulo').textContent = 'Programar Férias';
    document.getElementById('feriasId').value = '';
    document.getElementById('feriasColaboradorId').value = '';
    document.getElementById('feriasAqInicio').value = '';
    document.getElementById('feriasAqFim').value = '';
    document.getElementById('feriasLimiteConcessao').value = '';
    document.getElementById('feriasDataInicio').value = '';
    document.getElementById('feriasDiasGozo').value = 30;
    document.getElementById('feriasDataFim').value = '';
    document.getElementById('feriasAbonoCheck').checked = false;
    document.getElementById('feriasDiasAbono').value = 0;
    document.getElementById('feriasAdiantamento13').checked = false;
    document.getElementById('feriasStatus').value = 'Aguardando Aprovação';
    document.getElementById('feriasObs').value = '';

    document.getElementById('modalFerias').style.display = 'flex';
};

window.fecharModalFerias = function() {
    document.getElementById('modalFerias').style.display = 'none';
};

window.aoSelecionarColaboradorFerias = function() {
    const colId = document.getElementById('feriasColaboradorId').value;
    const venc = window.rhFeriasVencimentos.find(v => String(v.colaborador_id) === String(colId));
    if (venc) {
        document.getElementById('feriasAqInicio').value = venc.aq_inicio;
        document.getElementById('feriasAqFim').value = venc.aq_fim;
        document.getElementById('feriasLimiteConcessao').value = venc.limite_concessao;
    } else {
        const col = window.rhFeriasColaboradores.find(c => String(c.id) === String(colId));
        if (col && col.data_admissao) {
            document.getElementById('feriasAqInicio').value = col.data_admissao.split('T')[0];
            window.calcularDatasAquisitivoFerias();
        }
    }
};

window.calcularDatasAquisitivoFerias = function() {
    const inicioStr = document.getElementById('feriasAqInicio').value;
    if (!inicioStr) return;

    const dtInicio = new Date(inicioStr + 'T00:00:00');
    const dtFim = new Date(dtInicio);
    dtFim.setFullYear(dtFim.getFullYear() + 1);
    dtFim.setDate(dtFim.getDate() - 1);

    const dtLimite = new Date(dtFim);
    dtLimite.setMonth(dtLimite.getMonth() + 11);

    document.getElementById('feriasAqFim').value = dtFim.toISOString().split('T')[0];
    document.getElementById('feriasLimiteConcessao').value = dtLimite.toISOString().split('T')[0];
};

window.calcularDataFimFerias = function() {
    const inicioStr = document.getElementById('feriasDataInicio').value;
    const dias = parseInt(document.getElementById('feriasDiasGozo').value) || 0;
    if (!inicioStr || dias <= 0) return;

    const dtInicio = new Date(inicioStr + 'T00:00:00');
    const dtFim = new Date(dtInicio);
    dtFim.setDate(dtFim.getDate() + dias - 1);
    document.getElementById('feriasDataFim').value = dtFim.toISOString().split('T')[0];
};

window.toggleAbonoFerias = function() {
    const checked = document.getElementById('feriasAbonoCheck').checked;
    const inputAbono = document.getElementById('feriasDiasAbono');
    const inputGozo = document.getElementById('feriasDiasGozo');
    if (checked) {
        if (parseInt(inputAbono.value) === 0) inputAbono.value = 10;
        if (parseInt(inputGozo.value) === 30) inputGozo.value = 20;
    } else {
        inputAbono.value = 0;
        if (parseInt(inputGozo.value) === 20) inputGozo.value = 30;
    }
    window.calcularDataFimFerias();
};

window.salvarFerias = async function() {
    const id = document.getElementById('feriasId').value;
    const colId = document.getElementById('feriasColaboradorId').value;
    const aqInicio = document.getElementById('feriasAqInicio').value;
    const aqFim = document.getElementById('feriasAqFim').value;
    const limite = document.getElementById('feriasLimiteConcessao').value;
    const dataInicio = document.getElementById('feriasDataInicio').value;
    const dataFim = document.getElementById('feriasDataFim').value;
    const diasGozo = parseInt(document.getElementById('feriasDiasGozo').value) || 30;
    const abonoCheck = document.getElementById('feriasAbonoCheck').checked;
    const diasAbono = abonoCheck ? (parseInt(document.getElementById('feriasDiasAbono').value) || 0) : 0;
    const adiantamento13 = document.getElementById('feriasAdiantamento13').checked;
    const status = document.getElementById('feriasStatus').value;
    const obs = document.getElementById('feriasObs').value.trim();

    if (!colId || !aqInicio || !aqFim || !limite || !dataInicio || !dataFim) {
        alert('Preencha todos os campos obrigatórios (*) antes de salvar.');
        return;
    }

    const col = window.rhFeriasColaboradores.find(c => String(c.id) === String(colId));
    let payload = {
        colaborador_id: colId,
        colaborador_nome: col ? col.nome : 'Colaborador',
        colaborador_cargo: col ? (col.funcao || '') : '',
        periodo_aquisitivo_inicio: aqInicio,
        periodo_aquisitivo_fim: aqFim,
        data_limite_concessao: limite,
        data_inicio: dataInicio,
        data_fim: dataFim,
        dias_gozo: diasGozo,
        abono_pecuniario: abonoCheck,
        dias_abono: diasAbono,
        adiantamento_13: adiantamento13,
        status: status,
        observacoes: obs,
        updated_at: new Date().toISOString()
    };

    if (typeof window.injetarFilial === 'function') {
        payload = window.injetarFilial(payload);
    } else {
        const filialId = window.obterFilialFeriasRH();
        if (filialId !== null) payload.filial_id = filialId;
    }

    try {
        if (id) {
            const { error } = await window.supabaseClient
                .from('rh_ferias')
                .update(payload)
                .eq('id', id);
            if (error) throw error;
        } else {
            const { error } = await window.supabaseClient
                .from('rh_ferias')
                .insert([payload]);
            if (error) throw error;
        }

        window.fecharModalFerias();
        await window.initRhFerias();
        alert('Registro de férias salvo com sucesso!');
    } catch (err) {
        console.error('Erro ao salvar férias:', err);
        alert('Erro ao salvar no banco de dados. Verifique o console.');
    }
};

window.editarFerias = async function(id) {
    if (window.rhFeriasColaboradores.length === 0) {
        await window.carregarColaboradoresParaFerias();
    }

    const item = window.rhFeriasLista.find(f => f.id === id);
    if (!item) return;

    document.getElementById('modalFeriasTitulo').textContent = 'Alterar Férias';
    document.getElementById('feriasId').value = item.id;
    document.getElementById('feriasColaboradorId').value = item.colaborador_id || '';
    document.getElementById('feriasAqInicio').value = item.periodo_aquisitivo_inicio || '';
    document.getElementById('feriasAqFim').value = item.periodo_aquisitivo_fim || '';
    document.getElementById('feriasLimiteConcessao').value = item.data_limite_concessao || '';
    document.getElementById('feriasDataInicio').value = item.data_inicio || '';
    document.getElementById('feriasDiasGozo').value = item.dias_gozo || 30;
    document.getElementById('feriasDataFim').value = item.data_fim || '';
    document.getElementById('feriasAbonoCheck').checked = !!item.abono_pecuniario;
    document.getElementById('feriasDiasAbono').value = item.dias_abono || 0;
    document.getElementById('feriasAdiantamento13').checked = !!item.adiantamento_13;
    document.getElementById('feriasStatus').value = item.status || 'Aguardando Aprovação';
    document.getElementById('feriasObs').value = item.observacoes || '';

    document.getElementById('modalFerias').style.display = 'flex';
};

window.excluirFerias = async function(id) {
    if (!confirm('Deseja realmente excluir este registro de férias?')) return;
    try {
        const { error } = await window.supabaseClient
            .from('rh_ferias')
            .delete()
            .eq('id', id);
        if (error) throw error;

        await window.initRhFerias();
    } catch (err) {
        console.error('Erro ao excluir férias:', err);
        alert('Erro ao excluir o registro.');
    }
};

window.exportarFeriasExcel = function() {
    if (typeof XLSX === 'undefined') {
        alert('Biblioteca XLSX não encontrada na página.');
        return;
    }

    const wb = XLSX.utils.book_new();

    const dadosVenc = window.rhFeriasVencimentos.map(v => ({
        'Colaborador': v.nome,
        'Função': v.funcao,
        'Admissão': window.formatarDataBrFerias(v.data_admissao),
        'Aquisitivo Início': window.formatarDataBrFerias(v.aq_inicio),
        'Aquisitivo Fim': window.formatarDataBrFerias(v.aq_fim),
        'Limite Concessão': window.formatarDataBrFerias(v.limite_concessao),
        'Dias Restantes': v.dias_restantes,
        'Situação': v.situacao
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dadosVenc), 'Ferias a Vencer');

    const dadosProg = window.rhFeriasLista.map(item => ({
        'Colaborador': item.colaborador_nome,
        'Função': item.colaborador_cargo || '-',
        'Aquisitivo Início': window.formatarDataBrFerias(item.periodo_aquisitivo_inicio),
        'Aquisitivo Fim': window.formatarDataBrFerias(item.periodo_aquisitivo_fim),
        'Início Gozo': window.formatarDataBrFerias(item.data_inicio),
        'Fim Gozo': window.formatarDataBrFerias(item.data_fim),
        'Dias Gozo': item.dias_gozo,
        'Abono (Dias)': item.abono_pecuniario ? item.dias_abono : 0,
        'Adiant. 13º': item.adiantamento_13 ? 'Sim' : 'Não',
        'Status': item.status,
        'Observações': item.observacoes || ''
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dadosProg), 'Programacoes');

    XLSX.writeFile(wb, `Controle_Ferias_RH_${new Date().toISOString().slice(0, 10)}.xlsx`);
};