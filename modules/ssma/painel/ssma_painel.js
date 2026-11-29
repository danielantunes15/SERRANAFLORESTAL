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
        desviosAbertos: 0
    },
    alertasCriticos: [],
    categoriasResumo: {},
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
        desviosAbertos
    };
    window.ssmaPainelState.alertasCriticos = alertas;
    window.ssmaPainelState.categoriasResumo = catMap;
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
    msg += `*EPIs em Estoque Crítico:* ${r.episCriticos}\n`;
    msg += `*Desvios em Aberto:* ${r.desviosAbertos}\n`;

    navigator.clipboard.writeText(msg).then(() => {
        Swal.fire({ icon: 'success', title: 'Resumo Copiado!', text: 'Pronto para colar no WhatsApp.', background: '#1e293b', color: '#fff', timer: 1800, showConfirmButton: false });
    });
};

window.exportarExcelPainelSSMA = function() {
    const r = window.ssmaPainelState.resumo;
    const alertas = window.ssmaPainelState.alertasCriticos || [];

    const resumoSheet = [
        { Indicador: 'Dias Sem Acidentes', Valor: r.diasSemAcidente },
        { Indicador: 'Recorde Dias Sem Acidentes', Valor: r.recorde },
        { Indicador: 'Conformidade Equipe (%)', Valor: `${r.conformidadePct.toFixed(1)}%` },
        { Indicador: 'Colaboradores Aptos', Valor: `${r.aptos} / ${r.totalColabs}` },
        { Indicador: 'Documentos Em Dia', Valor: r.docsEmDia },
        { Indicador: 'Documentos Vencendo', Valor: r.docsVencendo },
        { Indicador: 'Documentos Vencidos', Valor: r.docsVencidos },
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

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumoSheet), 'Resumo_Executivo_SSMA');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(alertasSheet), 'Alertas_Prioritarios');
    XLSX.writeFile(wb, `Painel_Executivo_SSMA_${new Date().toISOString().split('T')[0]}.xlsx`);
};