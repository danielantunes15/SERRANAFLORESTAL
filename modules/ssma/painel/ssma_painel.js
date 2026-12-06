// ==================== modules/ssma/painel/ssma_painel.js ====================

window.ssmaPainelState = {
    configPlacar: null,
    resumo: {
        diasSemAcidente: 0,
        recorde: 0,
        metaConformidade: 95,
        totalColabs: 0,
        aptos: 0,
        conformidadePct: 0,
        docsEmDia: 0,
        docsVencendo: 0,
        docsVencidos: 0,
        episCriticos: 0,
        desviosAbertos: 0,
        integracoesPendentes: 0,
        integracoesHoje: 0,
        integracoesAtrasadas: 0,
        integracoesProx7d: 0
    },
    alertasCriticos: [],
    categoriasResumo: {},
    integracoesRH: [],
    filtroIntegracoesSSMA: 'PENDENTES',
    setoresMap: {},
    charts: {}
};

window.initSSMAPainel = async function() {
    try {
        await window.carregarDadosPainelSSMA();
        window.renderizarPainelSSMA();

        window.removeEventListener('resize', window.resizeSSMAPainelCharts);
        window.addEventListener('resize', window.resizeSSMAPainelCharts);
    } catch (e) {
        console.error('[SSMA Painel] Erro ao inicializar:', e);
    }
};

window.getFilialAtualPainelSSMA = function() {
    if (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') {
        return parseInt(window.currentUser.filial_id);
    }
    return 1;
};

function ssmaFormatarDataBR(iso) {
    if (!iso) return '-';
    const [a, m, d] = String(iso).split('T')[0].split('-');
    return a && m && d ? `${d}/${m}/${a}` : iso;
}

window.carregarDadosPainelSSMA = async function() {
    const filialId = window.getFilialAtualPainelSSMA();

    // 1. Configuração do Placar Zero Acidentes
    let config = null;
    try {
        const { data } = await window.supabaseClient
            .from('ssma_config_painel')
            .select('*')
            .eq('filial_id', filialId)
            .limit(1);
        if (data && data.length > 0) config = data[0];
    } catch (e) {
        console.warn('[SSMA Painel] Tabela ssma_config_painel indisponível:', e);
    }
    window.ssmaPainelState.configPlacar = config;

    // 1.5 Setores para exibir nome do setor nas integrações
    try {
        let qSet = window.supabaseClient.from('setores').select('id, nome');
        if (typeof window.aplicarFiltroFilial === 'function') qSet = window.aplicarFiltroFilial(qSet);
        const { data: sets } = await qSet;
        const sMap = {};
        (sets || []).forEach(s => { sMap[String(s.id)] = s.nome; });
        window.ssmaPainelState.setoresMap = sMap;
    } catch (e) {
        window.ssmaPainelState.setoresMap = {};
    }

    // 2. Colaboradores ativos
    const colabsRaw = (window.db && typeof window.db.getColaboradores === 'function')
        ? await window.db.getColaboradores()
        : [];
    const colabs = (colabsRaw || []).filter(c => c.status !== 'Desligado' && c.status !== 'Inativo');
    const mapColab = {};
    colabs.forEach(c => { mapColab[String(c.id)] = c; });

    // 3. Tipos e Documentos (Fase 1)
    const { data: tipos } = await window.supabaseClient
        .from('ssma_tipos_documentos')
        .select('*')
        .eq('ativo', true);
    const mapTipo = {};
    (tipos || []).forEach(t => { mapTipo[String(t.id)] = t; });

    let qDocs = window.supabaseClient.from('ssma_colaborador_documentos').select('*');
    if (typeof window.aplicarFiltroFilial === 'function') qDocs = window.aplicarFiltroFilial(qDocs);
    const { data: docs } = await qDocs;

    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    let docsEmDia = 0;
    let docsVencendo = 0;
    let docsVencidos = 0;
    const alertas = [];
    const catMap = {
        SAUDE: { label: 'Saúde', ok: 0, warn: 0, danger: 0 },
        TREINAMENTO: { label: 'Treinamentos (NRs)', ok: 0, warn: 0, danger: 0 },
        HABILITACAO: { label: 'Habilitação', ok: 0, warn: 0, danger: 0 },
        INTEGRACAO: { label: 'Integração Cliente', ok: 0, warn: 0, danger: 0 }
    };

    const colabsInaptosSet = new Set();

    (docs || []).forEach(d => {
        if (d.status_manual === 'DISPENSADO' || d.status_manual === 'EM_RENOVACAO') return;
        const tipo = mapTipo[String(d.tipo_documento_id)] || { codigo: 'DOC', nome: 'Documento', categoria: 'TREINAMENTO', dias_alerta: 30, obrigatorio_bloqueio: true };
        const colab = mapColab[String(d.colaborador_id)];
        if (!colab) return;

        const p = (d.data_vencimento || '').split('-');
        if (p.length !== 3) return;
        const dtVenc = new Date(parseInt(p[0]), parseInt(p[1]) - 1, parseInt(p[2]));
        const diffDias = Math.ceil((dtVenc - hoje) / (1000 * 60 * 60 * 24));
        const diasAlerta = parseInt(tipo.dias_alerta || 30);

        const catKey = catMap[tipo.categoria] ? tipo.categoria : 'TREINAMENTO';

        if (diffDias < 0) {
            docsVencidos++;
            catMap[catKey].danger++;
            if (tipo.obrigatorio_bloqueio !== false) colabsInaptosSet.add(String(colab.id));
            alertas.push({ colab, tipo, data_vencimento: d.data_vencimento, diffDias, status: 'VENCIDO' });
        } else if (diffDias <= diasAlerta) {
            docsVencendo++;
            catMap[catKey].warn++;
            alertas.push({ colab, tipo, data_vencimento: d.data_vencimento, diffDias, status: 'VENCENDO' });
        } else {
            docsEmDia++;
            catMap[catKey].ok++;
        }
    });

    alertas.sort((a, b) => a.diffDias - b.diffDias);

    // 4. Estoque Crítico de EPIs
    let episCriticos = 0;
    try {
        let qEpi = window.supabaseClient
            .from('almoxarifado_pecas')
            .select('quantidade, estoque_minimo')
            .ilike('categoria', '%E.P.I%');
        if (typeof window.aplicarFiltroFilial === 'function') qEpi = window.aplicarFiltroFilial(qEpi);
        const { data: epis } = await qEpi;
        (epis || []).forEach(e => {
            if (parseFloat(e.quantidade || 0) <= parseFloat(e.estoque_minimo || 0)) episCriticos++;
        });
    } catch (e) {
        console.warn('[SSMA Painel] Erro ao ler estoque EPI:', e);
    }

    // 5. Desvios em Aberto (Fase 3 - leitura segura)
    let desviosAbertos = 0;
    try {
        let qDesv = window.supabaseClient
            .from('ssma_desvios_incidentes')
            .select('id')
            .neq('status', 'CONCLUIDO');
        if (typeof window.aplicarFiltroFilial === 'function') qDesv = window.aplicarFiltroFilial(qDesv);
        const { data: desv, error: errDesv } = await qDesv;
        if (!errDesv && desv) desviosAbertos = desv.length;
    } catch (e) {
        desviosAbertos = 0;
    }

    // 6. Integrações Programadas (RH -> SSMA via rh_admissoes)
    let integracoesRH = [];
    let integracoesPendentes = 0;
    let integracoesHoje = 0;
    let integracoesAtrasadas = 0;
    let integracoesProx7d = 0;

    try {
        let qInt = window.supabaseClient
            .from('rh_admissoes')
            .select('*')
            .neq('etapa', 'CANCELADO')
            .order('data_integracao_ssma', { ascending: true, nullsFirst: false });
        if (typeof window.aplicarFiltroFilial === 'function') qInt = window.aplicarFiltroFilial(qInt);
        const { data: intData, error: errInt } = await qInt;

        if (!errInt && intData) {
            integracoesRH = intData;
            intData.forEach(item => {
                if (item.integracao_status === 'Concluída') return;
                integracoesPendentes++;
                const dtRef = item.data_integracao_ssma || item.data_prevista_inicio;
                if (dtRef) {
                    const p = dtRef.split('-');
                    const dtInt = new Date(parseInt(p[0]), parseInt(p[1]) - 1, parseInt(p[2]));
                    const diff = Math.floor((dtInt - hoje) / 86400000);
                    if (diff < 0) integracoesAtrasadas++;
                    else if (diff === 0) integracoesHoje++;
                    else if (diff <= 7) integracoesProx7d++;
                }
            });
        }
    } catch (e) {
        console.warn('[SSMA Painel] Aviso ao ler rh_admissoes:', e);
    }

    // Cálculo Placar
    let diasSemAcidente = 0;
    let recorde = 0;
    let metaConformidade = 95;

    if (config && config.data_ultimo_acidente) {
        const pa = config.data_ultimo_acidente.split('-');
        const dtUlt = new Date(parseInt(pa[0]), parseInt(pa[1]) - 1, parseInt(pa[2]));
        diasSemAcidente = Math.max(0, Math.floor((hoje - dtUlt) / (1000 * 60 * 60 * 24)));
        recorde = Math.max(parseInt(config.recorde_dias_sem_acidente || 0), diasSemAcidente);
        metaConformidade = parseFloat(config.meta_conformidade_pct || 95);
    }

    const totalColabs = colabs.length;
    const aptos = Math.max(0, totalColabs - colabsInaptosSet.size);
    const conformidadePct = totalColabs > 0 ? ((aptos / totalColabs) * 100) : 100;

    window.ssmaPainelState.resumo = {
        diasSemAcidente,
        recorde,
        metaConformidade,
        totalColabs,
        aptos,
        conformidadePct,
        docsEmDia,
        docsVencendo,
        docsVencidos,
        episCriticos,
        desviosAbertos,
        integracoesPendentes,
        integracoesHoje,
        integracoesAtrasadas,
        integracoesProx7d
    };
    window.ssmaPainelState.alertasCriticos = alertas;
    window.ssmaPainelState.categoriasResumo = catMap;
    window.ssmaPainelState.integracoesRH = integracoesRH;
};

window.renderizarPainelSSMA = function() {
    const r = window.ssmaPainelState.resumo;
    const cfg = window.ssmaPainelState.configPlacar;

    const elDias = document.getElementById('zaDiasAtuais');
    const elRecorde = document.getElementById('zaRecordeDias');
    const elMeta = document.getElementById('zaMetaConformidade');
    const elUltimo = document.getElementById('zaUltimoRegistro');

    if (elDias) elDias.innerText = r.diasSemAcidente;
    if (elRecorde) elRecorde.innerText = `${r.recorde} dias`;
    if (elMeta) elMeta.innerText = `${r.metaConformidade.toFixed(0)}%`;
    if (elUltimo) {
        elUltimo.innerText = (cfg && cfg.data_ultimo_acidente)
            ? `Último registro: ${cfg.data_ultimo_acidente.split('-').reverse().join('/')}`
            : 'Clique em "Configurar Placar" para definir a data base da filial.';
    }

    document.getElementById('psKpiConformidade').innerText = `${r.conformidadePct.toFixed(1)}%`;
    document.getElementById('psKpiConformidadeSub').innerText = `${r.aptos} de ${r.totalColabs} colaboradores aptos`;
    document.getElementById('psKpiVencidos').innerText = r.docsVencidos;
    document.getElementById('psKpiVencendoSub').innerText = `${r.docsVencendo} vencendo no período de alerta`;
    document.getElementById('psKpiEpiCritico').innerText = r.episCriticos;
    document.getElementById('psKpiDesviosAbertos').innerText = r.desviosAbertos;

    const elIntKpi = document.getElementById('psKpiIntegracoesPendentes');
    const elIntSub = document.getElementById('psKpiIntegracoesSub');
    if (elIntKpi) elIntKpi.innerText = r.integracoesPendentes;
    if (elIntSub) {
        const partes = [];
        if (r.integracoesAtrasadas > 0) partes.push(`${r.integracoesAtrasadas} atrasada(s)`);
        if (r.integracoesHoje > 0) partes.push(`${r.integracoesHoje} hoje`);
        if (r.integracoesProx7d > 0) partes.push(`${r.integracoesProx7d} próx. 7d`);
        elIntSub.innerText = partes.length > 0 ? partes.join(' • ') : 'Nenhuma urgente nos próx. 7d';
    }

    // Banner e Tabela de Integrações (RH -> SSMA)
    window.renderizarPainelIntegracoesSSMA();

    // Tabela Top 10 Alertas
    const tbody = document.getElementById('tbodyPainelAlertasSSMA');
    const top10 = window.ssmaPainelState.alertasCriticos.slice(0, 10);
    if (tbody) {
        if (top10.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:25px; color:#10b981;"><i class="fas fa-check-circle"></i> Nenhum documento vencido ou em alerta!</td></tr>';
        } else {
            tbody.innerHTML = top10.map(a => {
                const dtBr = a.data_vencimento.split('-').reverse().join('/');
                const prazoTxt = a.diffDias < 0
                    ? `<span style="color:#ef4444; font-weight:700;">Vencido há ${Math.abs(a.diffDias)}d</span>`
                    : `<span style="color:#f59e0b; font-weight:700;">Vence em ${a.diffDias}d</span>`;
                const badge = a.status === 'VENCIDO'
                    ? '<span class="ps-badge danger">Vencido</span>'
                    : '<span class="ps-badge warn">Vencendo</span>';
                return `
                    <tr>
                        <td style="font-weight:700; color:#fff;">${a.colab.nome}</td>
                        <td style="color:#94a3b8;">${a.colab.funcao || '-'}</td>
                        <td><strong style="color:#60a5fa;">${a.tipo.codigo}</strong> - ${a.tipo.nome}</td>
                        <td style="font-weight:700;">${dtBr}</td>
                        <td style="text-align:center;">${prazoTxt}</td>
                        <td style="text-align:center;">${badge}</td>
                    </tr>
                `;
            }).join('');
        }
    }

    // Gráficos ECharts
    window.renderizarGraficosPainelSSMA();
};

// ==================== AGENDA DE INTEGRAÇÕES (RH -> SSMA) ====================

window.mudarFiltroIntegracoesSSMA = function(filtro) {
    window.ssmaPainelState.filtroIntegracoesSSMA = filtro;
    const btnP = document.getElementById('btnIntFiltroPendentes');
    const btnC = document.getElementById('btnIntFiltroConcluidas');
    const btnT = document.getElementById('btnIntFiltroTodas');

    if (btnP) btnP.className = `btn-ps ${filtro === 'PENDENTES' ? 'btn-ps-blue' : 'btn-ps-dark'}`;
    if (btnC) btnC.className = `btn-ps ${filtro === 'CONCLUIDAS' ? 'btn-ps-blue' : 'btn-ps-dark'}`;
    if (btnT) btnT.className = `btn-ps ${filtro === 'TODAS' ? 'btn-ps-blue' : 'btn-ps-dark'}`;

    window.renderizarPainelIntegracoesSSMA();
};

window.renderizarPainelIntegracoesSSMA = function() {
    const r = window.ssmaPainelState.resumo;
    const listaBase = window.ssmaPainelState.integracoesRH || [];
    const filtro = window.ssmaPainelState.filtroIntegracoesSSMA;
    const setoresMap = window.ssmaPainelState.setoresMap || {};

    // Banner de Alerta no topo
    const banner = document.getElementById('bannerAlertaIntegracoesSSMA');
    const titBanner = document.getElementById('tituloAlertaIntSSMA');
    const txtBanner = document.getElementById('textoAlertaIntSSMA');
    if (banner && titBanner && txtBanner) {
        const urgentes = r.integracoesAtrasadas + r.integracoesHoje + r.integracoesProx7d;
        if (urgentes > 0 || r.integracoesPendentes > 0) {
            banner.style.display = 'flex';
            banner.classList.remove('urgente', 'critico');
            if (r.integracoesAtrasadas > 0) banner.classList.add('critico');
            else if (r.integracoesHoje > 0) banner.classList.add('urgente');

            titBanner.innerText = `Alerta SSMA: ${r.integracoesPendentes} integração(ões) pendente(s) recebida(s) do RH`;
            const detalhes = [];
            if (r.integracoesAtrasadas > 0) detalhes.push(`${r.integracoesAtrasadas} atrasada(s)`);
            if (r.integracoesHoje > 0) detalhes.push(`${r.integracoesHoje} programada(s) para HOJE`);
            if (r.integracoesProx7d > 0) detalhes.push(`${r.integracoesProx7d} nos próximos 7 dias`);
            txtBanner.innerText = detalhes.length > 0
                ? `Prioridades: ${detalhes.join(' • ')}. Prepare os EPIs e imprima a lista de presença.`
                : 'Há novos colaboradores aguardando agendamento ou conclusão da integração NR-01.';
        } else {
            banner.style.display = 'none';
        }
    }

    const badgeQtd = document.getElementById('badgeQtdIntSSMA');
    if (badgeQtd) {
        badgeQtd.innerText = `${r.integracoesPendentes} pendente(s)`;
        badgeQtd.className = `ps-badge ${r.integracoesAtrasadas > 0 ? 'danger' : (r.integracoesPendentes > 0 ? 'info' : 'ok')}`;
    }

    const tbody = document.getElementById('tbodyIntegracoesSSMA');
    if (!tbody) return;

    let lista = listaBase;
    if (filtro === 'PENDENTES') lista = listaBase.filter(x => x.integracao_status !== 'Concluída');
    else if (filtro === 'CONCLUIDAS') lista = listaBase.filter(x => x.integracao_status === 'Concluída');

    if (lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:#94a3b8;">Nenhuma integração encontrada nesta visualização.</td></tr>';
        return;
    }

    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    tbody.innerHTML = lista.map(item => {
        const setorNome = setoresMap[String(item.setor_id)] || 'Sem Setor';
        const dtRef = item.data_integracao_ssma || item.data_prevista_inicio;
        const concluida = item.integracao_status === 'Concluída';

        let prazoBadge = '<span style="color:#94a3b8; font-size:0.75rem;">Sem data definida</span>';
        if (dtRef && !concluida) {
            const p = dtRef.split('-');
            const dt = new Date(parseInt(p[0]), parseInt(p[1]) - 1, parseInt(p[2]));
            const diff = Math.floor((dt - hoje) / 86400000);
            if (diff < 0) prazoBadge = `<span class="ps-badge danger">Atrasada (${Math.abs(diff)}d)</span>`;
            else if (diff === 0) prazoBadge = `<span class="ps-badge warn">HOJE</span>`;
            else if (diff <= 7) prazoBadge = `<span class="ps-badge info">Em ${diff} dia(s)</span>`;
            else prazoBadge = `<span style="color:#cbd5e1; font-size:0.75rem;">Em ${diff} dias</span>`;
        } else if (concluida && item.integracao_concluida_em) {
            prazoBadge = `<div style="font-size:0.72rem; color:#4ade80;">Por ${item.integracao_concluida_por || 'SSMA'} em ${ssmaFormatarDataBR(item.integracao_concluida_em)}</div>`;
        }

        const uniformeTxt = [
            item.tamanho_camisa ? `Cam: ${item.tamanho_camisa}` : '',
            item.tamanho_calca ? `Cal: ${item.tamanho_calca}` : '',
            item.tamanho_calcado ? `Bot: ${item.tamanho_calcado}` : ''
        ].filter(Boolean).join(' | ') || '<span style="color:#64748b;">Não informado</span>';

        const asoCls = item.aso_status === 'Apto' ? 'ok' : (item.aso_status === 'Inapto' ? 'danger' : 'warn');
        const statusIntBadge = concluida
            ? '<span class="ps-badge ok"><i class="fas fa-check"></i> Concluída</span>'
            : (item.integracao_status === 'Agendada'
                ? '<span class="ps-badge info"><i class="fas fa-calendar-check"></i> Agendada</span>'
                : '<span class="ps-badge warn"><i class="fas fa-clock"></i> Pendente</span>');

        const acoesHtml = concluida
            ? `<button class="btn-ps btn-ps-dark" style="padding:5px 9px; font-size:0.75rem;" onclick="window.imprimirListaPresencaIntegracaoSSMA(${item.id})" title="Imprimir Lista Individual"><i class="fas fa-print"></i></button>`
            : `
                <button class="btn-ps btn-ps-dark" style="padding:5px 9px; font-size:0.75rem;" onclick="window.reagendarIntegracaoSSMA(${item.id})" title="Agendar / Reagendar Data"><i class="fas fa-calendar-alt"></i></button>
                <button class="btn-ps btn-ps-cyan" style="padding:5px 9px; font-size:0.75rem;" onclick="window.imprimirListaPresencaIntegracaoSSMA(${item.id})" title="Imprimir Lista Individual"><i class="fas fa-print"></i></button>
                <button class="btn-ps btn-ps-green" style="padding:5px 10px; font-size:0.75rem;" onclick="window.concluirIntegracaoSSMA(${item.id})" title="Marcar Integração Concluída"><i class="fas fa-check"></i> Concluir</button>
            `;

        return `
            <tr>
                <td>
                    <strong style="color:#fff;">${item.nome}</strong>
                    <div style="font-size:0.75rem; color:#94a3b8;">CPF: ${item.cpf || '-'} • ${item.telefone || '-'}</div>
                </td>
                <td>
                    <div style="color:#e2e8f0; font-weight:600;">${item.funcao || '-'}</div>
                    <div style="font-size:0.75rem; color:#94a3b8;">${setorNome}</div>
                </td>
                <td style="font-size:0.78rem; color:#cbd5e1;">${uniformeTxt}</td>
                <td>
                    <div style="font-weight:700; color:#fff;">${ssmaFormatarDataBR(dtRef)}</div>
                    <div style="margin-top:3px;">${prazoBadge}</div>
                </td>
                <td>
                    <span class="ps-badge ${asoCls}">ASO: ${item.aso_status || 'Pendente'}</span>
                    <div style="font-size:0.72rem; color:#94a3b8; margin-top:3px;">RH: ${item.etapa || '-'}</div>
                </td>
                <td>${statusIntBadge}</td>
                <td style="text-align:right; white-space:nowrap;">
                    <div style="display:inline-flex; gap:5px;">${acoesHtml}</div>
                </td>
            </tr>
        `;
    }).join('');
};

window.reagendarIntegracaoSSMA = async function(id) {
    const item = (window.ssmaPainelState.integracoesRH || []).find(x => String(x.id) === String(id));
    if (!item) return;

    const dtAtual = item.data_integracao_ssma || item.data_prevista_inicio || new Date().toISOString().split('T')[0];

    const { isConfirmed, value } = await Swal.fire({
        title: 'Agendar / Reagendar Integração',
        background: '#0f172a',
        color: '#f8fafc',
        html: `
            <p style="font-size:0.88rem; color:#cbd5e1; margin-bottom:12px;">Colaborador: <strong>${item.nome}</strong></p>
            <input id="swalNovaDataIntSSMA" type="date" value="${dtAtual}" style="width:100%; padding:10px; border-radius:8px; border:1px solid #334155; background:#1e293b; color:#fff; font-size:0.95rem;">
        `,
        showCancelButton: true,
        confirmButtonText: 'Salvar Data',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#3b82f6',
        cancelButtonColor: '#334155',
        preConfirm: () => document.getElementById('swalNovaDataIntSSMA')?.value
    });

    if (!isConfirmed || !value) return;

    try {
        const { error } = await window.supabaseClient
            .from('rh_admissoes')
            .update({
                data_integracao_ssma: value,
                integracao_status: 'Agendada',
                updated_at: new Date().toISOString()
            })
            .eq('id', id);
        if (error) throw error;

        Swal.fire({ icon: 'success', title: 'Data Atualizada!', timer: 1400, showConfirmButton: false, background: '#1e293b', color: '#fff' });
        await window.initSSMAPainel();
    } catch (e) {
        Swal.fire({ icon: 'error', title: 'Erro', text: e.message, background: '#1e293b', color: '#fff' });
    }
};

window.concluirIntegracaoSSMA = async function(id) {
    const item = (window.ssmaPainelState.integracoesRH || []).find(x => String(x.id) === String(id));
    if (!item) return;

    const { isConfirmed } = await Swal.fire({
        icon: 'question',
        title: 'Concluir Integração de Segurança?',
        text: `Confirmar que ${item.nome} realizou a integração NR-01 e está liberado(a) pelo SSMA?`,
        showCancelButton: true,
        confirmButtonText: 'Sim, Concluir',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#10b981',
        cancelButtonColor: '#334155',
        background: '#0f172a',
        color: '#f8fafc'
    });

    if (!isConfirmed) return;

    const usuario = (window.currentUser && (window.currentUser.nome || window.currentUser.username)) ? (window.currentUser.nome || window.currentUser.username) : 'SSMA';

    try {
        const { error } = await window.supabaseClient
            .from('rh_admissoes')
            .update({
                integracao_status: 'Concluída',
                integracao_concluida_por: usuario,
                integracao_concluida_em: new Date().toISOString(),
                updated_at: new Date().toISOString()
            })
            .eq('id', id);
        if (error) throw error;

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('SSMA', 'Integração', `Integração de segurança concluída para ${item.nome}`, 'Info');
        }

        Swal.fire({ icon: 'success', title: 'Integração Concluída!', timer: 1600, showConfirmButton: false, background: '#1e293b', color: '#fff' });
        await window.initSSMAPainel();
    } catch (e) {
        Swal.fire({ icon: 'error', title: 'Erro', text: e.message, background: '#1e293b', color: '#fff' });
    }
};

// ==================== IMPRESSÃO DA LISTA DE PRESENÇA (NR-01 / SSMA) ====================

window.imprimirListaPresencaIntegracaoSSMA = function(idIndividual = null) {
    const setoresMap = window.ssmaPainelState.setoresMap || {};
    let participantes = window.ssmaPainelState.integracoesRH || [];

    if (idIndividual) {
        participantes = participantes.filter(x => String(x.id) === String(idIndividual));
    } else {
        participantes = participantes.filter(x => x.integracao_status !== 'Concluída');
    }

    if (participantes.length === 0) {
        Swal.fire({ icon: 'info', title: 'Sem participantes pendentes', text: 'Não há colaboradores pendentes de integração para gerar a lista de presença.', background: '#0f172a', color: '#fff' });
        return;
    }

    const instrutor = (window.currentUser && (window.currentUser.nome || window.currentUser.username)) ? (window.currentUser.nome || window.currentUser.username) : '___________________________';
    const dataHoje = new Date().toLocaleDateString('pt-BR');

    const linhasHtml = participantes.map((p, idx) => {
        const setor = setoresMap[String(p.setor_id)] || '-';
        const dtInt = ssmaFormatarDataBR(p.data_integracao_ssma || p.data_prevista_inicio);
        return `
            <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td><strong>${p.nome}</strong></td>
                <td style="text-align:center;">${p.cpf || '-'}</td>
                <td>${p.funcao || '-'}</td>
                <td>${setor}</td>
                <td style="text-align:center;">${dtInt}</td>
                <td style="width: 240px;"></td>
            </tr>
        `;
    }).join('');

    const html = `
    <!DOCTYPE html>
    <html lang="pt-br">
    <head>
        <meta charset="UTF-8">
        <title>Lista de Presença - Integração de Segurança SSMA</title>
        <style>
            body { font-family: Arial, sans-serif; font-size: 11px; color: #111; margin: 20px; }
            .header { display: flex; justify-content: space-between; align-items: center; border: 2px solid #0f172a; padding: 12px 16px; margin-bottom: 14px; }
            .header h2 { margin: 0; font-size: 16px; color: #0f172a; }
            .header p { margin: 3px 0 0 0; font-size: 11px; color: #475569; }
            .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; border: 1px solid #334155; padding: 10px; margin-bottom: 14px; background: #f8fafc; }
            .pauta { border: 1px solid #334155; padding: 10px 14px; margin-bottom: 14px; }
            .pauta h4 { margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; color: #0f172a; }
            .pauta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; font-size: 10.5px; }
            table { width: 100%; border-collapse: collapse; margin-top: 8px; }
            th, td { border: 1px solid #334155; padding: 8px 6px; text-align: left; }
            th { background: #e2e8f0; text-transform: uppercase; font-size: 10px; }
            .assinatura-instrutor { margin-top: 38px; display: flex; justify-content: space-between; gap: 40px; }
            .sig-box { flex: 1; text-align: center; }
            .sig-line { border-top: 1px solid #000; margin-bottom: 4px; }
            @media print { body { margin: 10px; } }
        </style>
    </head>
    <body>
        <div class="header">
            <div>
                <h2>SERRANALOG FLORESTAL — SSMA</h2>
                <p>LISTA DE PRESENÇA — INTEGRAÇÃO DE SEGURANÇA DO TRABALHO (NR-01)</p>
            </div>
            <div style="text-align:right; font-size:10.5px;">
                <strong>Data Emissão:</strong> ${dataHoje}<br>
                <strong>Total Participantes:</strong> ${participantes.length}
            </div>
        </div>

        <div class="meta-grid">
            <div><strong>Data da Realização:</strong> ____/____/______</div>
            <div><strong>Horário:</strong> ____:____ às ____:____</div>
            <div><strong>Instrutor / TST:</strong> ${instrutor}</div>
        </div>

        <div class="pauta">
            <h4>Conteúdo Programático Abordado (Marcar itens ministrados)</h4>
            <div class="pauta-grid">
                <div>&#9744; Política de SSMA e Regras de Ouro da Empresa</div>
                <div>&#9744; Uso Obrigatório, Guarda e Conservação de EPIs (NR-06)</div>
                <div>&#9744; Riscos Operacionais da Função e Medidas Preventivas (PGR)</div>
                <div>&#9744; Procedimento em Caso de Acidentes, Incidentes e Desvios</div>
                <div>&#9744; Direção Defensiva e Segurança em Operações Florestais</div>
                <div>&#9744; Meio Ambiente, Coleta Seletiva e Gestão de Resíduos</div>
            </div>
        </div>

        <p style="font-size:10.5px; text-align:justify; margin-bottom:10px;">
            Declaro que participei da Integração de Segurança, Saúde e Meio Ambiente (SSMA), recebendo todas as orientações sobre riscos da atividade, normas internas de segurança, uso correto de EPIs e procedimentos de emergência.
        </p>

        <table>
            <thead>
                <tr>
                    <th style="width:28px; text-align:center;">#</th>
                    <th>Nome Completo</th>
                    <th style="width:105px; text-align:center;">CPF</th>
                    <th>Função / Cargo</th>
                    <th>Setor</th>
                    <th style="width:80px; text-align:center;">Data Prev.</th>
                    <th style="width:240px; text-align:center;">Assinatura do Participante</th>
                </tr>
            </thead>
            <tbody>
                ${linhasHtml}
            </tbody>
        </table>

        <div class="assinatura-instrutor">
            <div class="sig-box">
                <div class="sig-line"></div>
                <strong>Assinatura do Instrutor / Técnico de Segurança</strong>
            </div>
            <div class="sig-box">
                <div class="sig-line"></div>
                <strong>Visto Coordenação SSMA / RH</strong>
            </div>
        </div>
    </body>
    </html>`;

    const win = window.open('', '_blank');
    win.document.write(html);
    win.document.close();
    setTimeout(() => { win.print(); }, 400);
};

// ==================== GRÁFICOS ECHARTS ====================

window.renderizarGraficosPainelSSMA = function() {
    if (typeof echarts === 'undefined') return;
    const r = window.ssmaPainelState.resumo;
    const cats = Object.values(window.ssmaPainelState.categoriasResumo);

    // 1. Rosca Semáforo
    const el1 = document.getElementById('chartPainelSemaforoSSMA');
    if (el1) {
        if (window.ssmaPainelState.charts.semaforo) window.ssmaPainelState.charts.semaforo.dispose();
        const ch1 = echarts.init(el1);
        ch1.setOption({
            tooltip: { trigger: 'item', backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#fff' } },
            legend: { bottom: 0, textStyle: { color: '#cbd5e1' } },
            color: ['#10b981', '#f59e0b', '#ef4444'],
            series: [{
                type: 'pie',
                radius: ['48%', '75%'],
                center: ['50%', '45%'],
                itemStyle: { borderRadius: 6, borderColor: '#1e293b', borderWidth: 3 },
                label: { show: true, color: '#fff', formatter: '{c}' },
                data: [
                    { value: r.docsEmDia, name: 'Em Dia' },
                    { value: r.docsVencendo, name: 'Vencendo' },
                    { value: r.docsVencidos, name: 'Vencidos' }
                ]
            }]
        });
        window.ssmaPainelState.charts.semaforo = ch1;
    }

    // 2. Barras Empilhadas por Categoria
    const el2 = document.getElementById('chartPainelCategoriasSSMA');
    if (el2) {
        if (window.ssmaPainelState.charts.categorias) window.ssmaPainelState.charts.categorias.dispose();
        const ch2 = echarts.init(el2);
        ch2.setOption({
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0f172a', borderColor: '#334155', textStyle: { color: '#fff' } },
            legend: { bottom: 0, textStyle: { color: '#cbd5e1' } },
            grid: { left: '3%', right: '4%', bottom: '15%', top: '8%', containLabel: true },
            xAxis: { type: 'category', data: cats.map(c => c.label), axisLabel: { color: '#cbd5e1' } },
            yAxis: { type: 'value', splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } }, axisLabel: { color: '#94a3b8' } },
            series: [
                { name: 'Em Dia', type: 'bar', stack: 'total', itemStyle: { color: '#10b981' }, data: cats.map(c => c.ok) },
                { name: 'Vencendo', type: 'bar', stack: 'total', itemStyle: { color: '#f59e0b' }, data: cats.map(c => c.warn) },
                { name: 'Vencidos', type: 'bar', stack: 'total', itemStyle: { color: '#ef4444' }, data: cats.map(c => c.danger) }
            ]
        });
        window.ssmaPainelState.charts.categorias = ch2;
    }
};

window.resizeSSMAPainelCharts = function() {
    Object.values(window.ssmaPainelState.charts).forEach(c => {
        if (c && typeof c.resize === 'function') c.resize();
    });
};

// ==================== MODAL CONFIGURAR PLACAR ====================

window.abrirModalConfigPlacarSSMA = function() {
    const cfg = window.ssmaPainelState.configPlacar;
    const hoje = new Date().toISOString().split('T')[0];

    document.getElementById('cfgPlacarDataUltimo').value = (cfg && cfg.data_ultimo_acidente) ? cfg.data_ultimo_acidente : hoje;
    document.getElementById('cfgPlacarRecorde').value = (cfg && cfg.recorde_dias_sem_acidente) ? cfg.recorde_dias_sem_acidente : window.ssmaPainelState.resumo.diasSemAcidente;
    document.getElementById('cfgPlacarMeta').value = (cfg && cfg.meta_conformidade_pct) ? cfg.meta_conformidade_pct : 95;
    document.getElementById('cfgPlacarObs').value = (cfg && cfg.observacao_acidente) ? cfg.observacao_acidente : '';

    document.getElementById('modalConfigPlacarSSMA').style.display = 'flex';
};

window.fecharModalConfigPlacarSSMA = function() {
    document.getElementById('modalConfigPlacarSSMA').style.display = 'none';
};

window.salvarConfigPlacarSSMA = async function(event) {
    event.preventDefault();
    const filialId = window.getFilialAtualPainelSSMA();

    const payload = {
        filial_id: filialId,
        data_ultimo_acidente: document.getElementById('cfgPlacarDataUltimo').value,
        recorde_dias_sem_acidente: parseInt(document.getElementById('cfgPlacarRecorde').value || 0),
        meta_conformidade_pct: parseFloat(document.getElementById('cfgPlacarMeta').value || 95),
        observacao_acidente: document.getElementById('cfgPlacarObs').value.trim() || null,
        atualizado_por: (window.currentUser && window.currentUser.username) ? window.currentUser.username : 'Sistema',
        updated_at: new Date().toISOString()
    };

    try {
        const { error } = await window.supabaseClient
            .from('ssma_config_painel')
            .upsert(payload, { onConflict: 'filial_id' });
        if (error) throw error;

        window.fecharModalConfigPlacarSSMA();
        Swal.fire({ icon: 'success', title: 'Placar Atualizado!', background: '#1e293b', color: '#fff', timer: 1600, showConfirmButton: false });
        await window.initSSMAPainel();
    } catch (e) {
        console.error('Erro ao salvar placar SSMA:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: e.message || 'Falha ao salvar configuração.', background: '#1e293b', color: '#fff' });
    }
};

// ==================== WHATSAPP & EXCEL ====================

window.copiarResumoExecutivoWhatsAppSSMA = function() {
    const r = window.ssmaPainelState.resumo;
    let msg = `*PAINEL EXECUTIVO SSMA - SERRANALOG*\n`;
    msg += `Data: ${new Date().toLocaleDateString('pt-BR')}\n\n`;
    msg += `*Placar Zero Acidentes:* ${r.diasSemAcidente} dias (Recorde: ${r.recorde} dias)\n`;
    msg += `*Conformidade Equipe:* ${r.conformidadePct.toFixed(1)}% (${r.aptos}/${r.totalColabs} aptos)\n`;
    msg += `*ASOs / NRs Vencidos:* ${r.docsVencidos}\n`;
    msg += `*ASOs / NRs Vencendo:* ${r.docsVencendo}\n`;
    msg += `*Integrações Pendentes (RH):* ${r.integracoesPendentes} (Hoje: ${r.integracoesHoje} | Atrasadas: ${r.integracoesAtrasadas})\n`;
    msg += `*EPIs em Estoque Crítico:* ${r.episCriticos}\n`;
    msg += `*Desvios em Aberto:* ${r.desviosAbertos}\n`;

    navigator.clipboard.writeText(msg).then(() => {
        Swal.fire({ icon: 'success', title: 'Resumo Copiado!', text: 'Pronto para colar no WhatsApp.', background: '#1e293b', color: '#fff', timer: 1800, showConfirmButton: false });
    });
};

window.exportarExcelPainelSSMA = function() {
    const r = window.ssmaPainelState.resumo;
    const alertas = window.ssmaPainelState.alertasCriticos || [];
    const integracoes = window.ssmaPainelState.integracoesRH || [];
    const setoresMap = window.ssmaPainelState.setoresMap || {};

    const resumoSheet = [
        { Indicador: 'Dias Sem Acidentes', Valor: r.diasSemAcidente },
        { Indicador: 'Recorde Dias Sem Acidentes', Valor: r.recorde },
        { Indicador: 'Conformidade Equipe (%)', Valor: `${r.conformidadePct.toFixed(1)}%` },
        { Indicador: 'Colaboradores Aptos', Valor: `${r.aptos} / ${r.totalColabs}` },
        { Indicador: 'Documentos Em Dia', Valor: r.docsEmDia },
        { Indicador: 'Documentos Vencendo', Valor: r.docsVencendo },
        { Indicador: 'Documentos Vencidos', Valor: r.docsVencidos },
        { Indicador: 'Integrações Pendentes (RH)', Valor: r.integracoesPendentes },
        { Indicador: 'EPIs em Estoque Crítico', Valor: r.episCriticos },
        { Indicador: 'Desvios em Aberto', Valor: r.desviosAbertos }
    ];

    const alertasSheet = alertas.map(a => ({
        Colaborador: a.colab.nome,
        Funcao: a.colab.funcao || '-',
        Codigo: a.tipo.codigo,
        Documento: a.tipo.nome,
        Vencimento: a.data_vencimento.split('-').reverse().join('/'),
        Dias_Restantes: a.diffDias,
        Status: a.status
    }));

    const integracoesSheet = integracoes.map(i => ({
        Nome: i.nome,
        CPF: i.cpf || '-',
        Funcao: i.funcao || '-',
        Setor: setoresMap[String(i.setor_id)] || '-',
        Data_Integracao: ssmaFormatarDataBR(i.data_integracao_ssma || i.data_prevista_inicio),
        Status_ASO: i.aso_status || 'Pendente',
        Status_Integracao: i.integracao_status || 'Pendente',
        Camisa: i.tamanho_camisa || '-',
        Calca: i.tamanho_calca || '-',
        Botina: i.tamanho_calcado || '-'
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumoSheet), 'Resumo_Executivo_SSMA');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(integracoesSheet), 'Agenda_Integracoes_SSMA');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(alertasSheet), 'Alertas_Prioritarios');
    XLSX.writeFile(wb, `Painel_Executivo_SSMA_${new Date().toISOString().split('T')[0]}.xlsx`);
};