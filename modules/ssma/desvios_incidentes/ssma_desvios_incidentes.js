// ==================== modules/ssma/desvios_incidentes/ssma_desvios_incidentes.js ====================

window.ssmaDiState = {
    lista: [],
    filtrados: [],
    colaboradores: []
};

window.MAPA_TIPO_DESVIO_SSMA = {
    'DESVIO': 'Desvio / Cond. Insegura',
    'QUASE_ACIDENTE': 'Quase-Acidente',
    'ACIDENTE_SEM_AFASTAMENTO': 'Acidente s/ Afast.',
    'ACIDENTE_COM_AFASTAMENTO': 'Acidente c/ Afast. (CAT)',
    'INCIDENTE_AMBIENTAL': 'Incidente Ambiental',
    'DANO_MATERIAL': 'Dano Material / Frota'
};

window.initSSMADesviosIncidentes = async function() {
    const tbody = document.getElementById('tbodyDesviosSSMA');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:30px;"><i class="fas fa-spinner fa-spin"></i> Carregando registros...</td></tr>';
    }

    try {
        await window.carregarDesviosIncidentesSSMA();
        window.popularDatalistColabsDI();
        window.aplicarFiltrosDesviosSSMA();
    } catch (e) {
        console.error('[SSMA Desvios] Erro ao inicializar:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: 'Falha ao carregar Desvios e Incidentes.', background: '#1e293b', color: '#fff' });
    }
};

window.carregarDesviosIncidentesSSMA = async function() {
    let query = window.supabaseClient
        .from('ssma_desvios_incidentes')
        .select('*')
        .order('data_ocorrencia', { ascending: false })
        .order('id', { ascending: false });

    if (typeof window.aplicarFiltroFilial === 'function') {
        query = window.aplicarFiltroFilial(query);
    }

    const { data, error } = await query;
    if (error) throw error;
    window.ssmaDiState.lista = data || [];

    if (window.db && typeof window.db.getColaboradores === 'function') {
        window.ssmaDiState.colaboradores = await window.db.getColaboradores();
    }
};

window.popularDatalistColabsDI = function() {
    const dl = document.getElementById('listaColabsDatalistDI');
    if (!dl) return;
    const nomes = (window.ssmaDiState.colaboradores || [])
        .map(c => c.nome)
        .filter(Boolean)
        .sort();
    dl.innerHTML = nomes.map(n => `<option value="${n}"></option>`).join('');
};

window.aplicarFiltrosDesviosSSMA = function() {
    const busca = (document.getElementById('filtroDiBusca')?.value || '').toLowerCase().trim();
    const tipo = document.getElementById('filtroDiTipo')?.value || '';
    const gravidade = document.getElementById('filtroDiGravidade')?.value || '';
    const status = document.getElementById('filtroDiStatus')?.value || '';

    const filtrados = (window.ssmaDiState.lista || []).filter(item => {
        if (busca) {
            const txt = `${item.titulo || ''} ${item.local_setor || ''} ${item.colaborador_envolvido || ''} ${item.placa_equipamento || ''} ${item.plano_acao_responsavel || ''}`.toLowerCase();
            if (!txt.includes(busca)) return false;
        }
        if (tipo && item.tipo_evento !== tipo) return false;
        if (gravidade && item.gravidade !== gravidade) return false;
        if (status && item.status !== status) return false;
        return true;
    });

    window.ssmaDiState.filtrados = filtrados;
    window.atualizarKpisDesviosSSMA(filtrados);
    window.renderizarTabelaDesviosSSMA(filtrados);
};

window.atualizarKpisDesviosSSMA = function(lista) {
    const total = lista.length;
    const abertos = lista.filter(i => i.status === 'ABERTO').length;
    const andamento = lista.filter(i => i.status === 'EM_ANDAMENTO').length;
    const concluidos = lista.filter(i => i.status === 'CONCLUIDO').length;
    const acidentes = lista.filter(i => i.tipo_evento === 'ACIDENTE_COM_AFASTAMENTO' || i.tipo_evento === 'ACIDENTE_SEM_AFASTAMENTO');
    const diasAfast = acidentes.reduce((acc, cur) => acc + parseInt(cur.dias_afastamento || 0), 0);

    document.getElementById('kpiDiTotal').innerText = total;
    document.getElementById('kpiDiAbertos').innerText = abertos;
    document.getElementById('kpiDiAndamento').innerText = andamento;
    document.getElementById('kpiDiConcluidos').innerText = concluidos;
    document.getElementById('kpiDiAcidentes').innerText = acidentes.length;
    document.getElementById('kpiDiDiasAfast').innerText = `${diasAfast} dias de afastamento`;
};

window.renderizarTabelaDesviosSSMA = function(lista) {
    const tbody = document.getElementById('tbodyDesviosSSMA');
    if (!tbody) return;

    if (!lista || lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:30px; color:#94a3b8;">Nenhum desvio ou incidente encontrado.</td></tr>';
        return;
    }

    const fmtData = (d) => d ? d.split('T')[0].split('-').reverse().join('/') : '-';

    tbody.innerHTML = lista.map(item => {
        const tipoLabel = window.MAPA_TIPO_DESVIO_SSMA[item.tipo_evento] || item.tipo_evento;
        const gravClass = (item.gravidade || 'MEDIA').toLowerCase();
        const statusClass = item.status === 'CONCLUIDO' ? 'concluido' : (item.status === 'EM_ANDAMENTO' ? 'andamento' : 'aberto');
        const statusLabel = item.status === 'CONCLUIDO' ? 'Concluído' : (item.status === 'EM_ANDAMENTO' ? 'Em Andamento' : 'Aberto');

        const catBadge = item.numero_cat ? `<div style="font-size:0.72rem; color:#f87171; margin-top:3px;"><strong>CAT:</strong> ${item.numero_cat}</div>` : '';
        const btnFoto = item.evidencia_url ? `<a href="${item.evidencia_url}" target="_blank" class="btn-icon-di" title="Ver Evidência"><i class="fas fa-camera"></i></a>` : '';
        const btnConcluir = item.status !== 'CONCLUIDO'
            ? `<button class="btn-icon-di ok" title="Marcar como Concluído" onclick="window.concluirDesvioRapidoSSMA(${item.id})"><i class="fas fa-check"></i></button>`
            : '';

        return `
            <tr>
                <td style="white-space:nowrap;">
                    <strong style="color:#fff;">${fmtData(item.data_ocorrencia)}</strong>
                    <div style="font-size:0.75rem; color:#94a3b8;">${item.hora_ocorrencia ? item.hora_ocorrencia.slice(0, 5) : ''}</div>
                </td>
                <td>
                    <div style="font-weight:700; color:#e2e8f0; margin-bottom:4px;">${tipoLabel}</div>
                    <span class="di-badge ${gravClass}">${item.gravidade}</span>
                    ${catBadge}
                </td>
                <td>
                    <div style="font-weight:700; color:#fff;">${item.titulo}</div>
                    <div style="font-size:0.78rem; color:#94a3b8;"><i class="fas fa-map-marker-alt"></i> ${item.local_setor}</div>
                </td>
                <td>
                    <div style="color:#cbd5e1; font-weight:600;">${item.colaborador_envolvido || '-'}</div>
                    ${item.placa_equipamento ? `<div style="font-size:0.76rem; color:#60a5fa;"><i class="fas fa-truck"></i> ${item.placa_equipamento}</div>` : ''}
                </td>
                <td>
                    <div style="font-size:0.82rem; color:#e2e8f0;">${item.plano_acao_responsavel || '<span style="color:#64748b;">Sem responsável</span>'}</div>
                    <div style="font-size:0.75rem; color:#94a3b8;">Prazo: ${fmtData(item.plano_acao_prazo)}</div>
                </td>
                <td style="text-align:center;"><span class="di-badge ${statusClass}">${statusLabel}</span></td>
                <td style="text-align:right; white-space:nowrap;">
                    <div style="display:inline-flex; gap:6px;">
                        ${btnFoto}
                        ${btnConcluir}
                        <button class="btn-icon-di" title="Editar / Investigar" onclick="window.abrirModalDesvioSSMA(${item.id})"><i class="fas fa-edit"></i></button>
                        <button class="btn-icon-di del" title="Excluir" onclick="window.excluirDesvioSSMA(${item.id})"><i class="fas fa-trash"></i></button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
};

// ==================== MODAL ====================

window.toggleCamposCatSSMA = function() {
    const tipo = document.getElementById('diTipo')?.value || '';
    const bloco = document.getElementById('blocoCatSSMA');
    if (!bloco) return;
    const ehAcidente = tipo === 'ACIDENTE_COM_AFASTAMENTO' || tipo === 'ACIDENTE_SEM_AFASTAMENTO';
    bloco.style.display = ehAcidente ? 'block' : 'none';
    if (tipo === 'ACIDENTE_COM_AFASTAMENTO') {
        document.getElementById('diHouveAfastamento').value = 'true';
    }
};

window.abrirModalDesvioSSMA = function(id = null) {
    const form = document.getElementById('formDesvioSSMA');
    if (form) form.reset();
    document.getElementById('diId').value = '';

    const titulo = document.getElementById('tituloModalDesvioSSMA');

    if (id) {
        const item = window.ssmaDiState.lista.find(x => x.id == id);
        if (item) {
            titulo.innerHTML = '<i class="fas fa-edit" style="color:#3b82f6;"></i> Editar / Investigar Registro SSMA';
            document.getElementById('diId').value = item.id;
            document.getElementById('diData').value = item.data_ocorrencia || '';
            document.getElementById('diHora').value = item.hora_ocorrencia ? item.hora_ocorrencia.slice(0, 5) : '';
            document.getElementById('diTipo').value = item.tipo_evento || 'DESVIO';
            document.getElementById('diGravidade').value = item.gravidade || 'MEDIA';
            document.getElementById('diTitulo').value = item.titulo || '';
            document.getElementById('diLocal').value = item.local_setor || '';
            document.getElementById('diPlaca').value = item.placa_equipamento || '';
            document.getElementById('diColaborador').value = item.colaborador_envolvido || '';
            document.getElementById('diEvidenciaUrl').value = item.evidencia_url || '';
            document.getElementById('diDescricao').value = item.descricao || '';
            document.getElementById('diAcaoImediata').value = item.acao_imediata || '';
            document.getElementById('diHouveAfastamento').value = item.houve_afastamento ? 'true' : 'false';
            document.getElementById('diDiasAfastamento').value = item.dias_afastamento || 0;
            document.getElementById('diNumeroCat').value = item.numero_cat || '';
            document.getElementById('diDataCat').value = item.data_emissao_cat || '';
            document.getElementById('diCausaRaiz').value = item.causa_raiz || '';
            document.getElementById('diPlanoOQue').value = item.plano_acao_o_que || '';
            document.getElementById('diPlanoResp').value = item.plano_acao_responsavel || '';
            document.getElementById('diPlanoPrazo').value = item.plano_acao_prazo || '';
            document.getElementById('diStatus').value = item.status || 'ABERTO';
            document.getElementById('diDataConclusao').value = item.data_conclusao || '';
        }
    } else {
        titulo.innerHTML = '<i class="fas fa-exclamation-triangle" style="color:#f59e0b;"></i> Registrar Desvio / Incidente';
        document.getElementById('diData').value = new Date().toISOString().split('T')[0];
        document.getElementById('diStatus').value = 'ABERTO';
    }

    window.toggleCamposCatSSMA();
    document.getElementById('modalDesvioSSMA').style.display = 'flex';
};

window.fecharModalDesvioSSMA = function() {
    document.getElementById('modalDesvioSSMA').style.display = 'none';
};

window.salvarDesvioSSMA = async function(event) {
    event.preventDefault();

    const id = document.getElementById('diId').value;
    const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
        ? parseInt(window.currentUser.filial_id)
        : 1;

    const status = document.getElementById('diStatus').value;
    let dataConclusao = document.getElementById('diDataConclusao').value || null;
    if (status === 'CONCLUIDO' && !dataConclusao) {
        dataConclusao = new Date().toISOString().split('T')[0];
    }

    const payload = {
        filial_id: filialId,
        data_ocorrencia: document.getElementById('diData').value,
        hora_ocorrencia: document.getElementById('diHora').value || null,
        tipo_evento: document.getElementById('diTipo').value,
        gravidade: document.getElementById('diGravidade').value,
        titulo: document.getElementById('diTitulo').value.trim(),
        local_setor: document.getElementById('diLocal').value.trim(),
        placa_equipamento: document.getElementById('diPlaca').value.trim().toUpperCase() || null,
        colaborador_envolvido: document.getElementById('diColaborador').value.trim() || null,
        evidencia_url: document.getElementById('diEvidenciaUrl').value.trim() || null,
        descricao: document.getElementById('diDescricao').value.trim(),
        acao_imediata: document.getElementById('diAcaoImediata').value.trim() || null,
        houve_afastamento: document.getElementById('diHouveAfastamento').value === 'true',
        dias_afastamento: parseInt(document.getElementById('diDiasAfastamento').value || 0),
        numero_cat: document.getElementById('diNumeroCat').value.trim() || null,
        data_emissao_cat: document.getElementById('diDataCat').value || null,
        causa_raiz: document.getElementById('diCausaRaiz').value.trim() || null,
        plano_acao_o_que: document.getElementById('diPlanoOQue').value.trim() || null,
        plano_acao_responsavel: document.getElementById('diPlanoResp').value.trim() || null,
        plano_acao_prazo: document.getElementById('diPlanoPrazo').value || null,
        status: status,
        data_conclusao: dataConclusao,
        registrado_por: (window.currentUser && window.currentUser.username) ? window.currentUser.username : 'Sistema',
        updated_at: new Date().toISOString()
    };

    try {
        let error;
        if (id) {
            ({ error } = await window.supabaseClient.from('ssma_desvios_incidentes').update(payload).eq('id', id));
        } else {
            ({ error } = await window.supabaseClient.from('ssma_desvios_incidentes').insert([payload]));
        }
        if (error) throw error;

        window.fecharModalDesvioSSMA();
        Swal.fire({ icon: 'success', title: 'Registro Salvo!', background: '#1e293b', color: '#fff', timer: 1600, showConfirmButton: false });
        await window.initSSMADesviosIncidentes();
    } catch (e) {
        console.error('Erro ao salvar desvio SSMA:', e);
        Swal.fire({ icon: 'error', title: 'Erro ao Salvar', text: e.message || 'Verifique o console.', background: '#1e293b', color: '#fff' });
    }
};

window.concluirDesvioRapidoSSMA = async function(id) {
    const res = await Swal.fire({
        title: 'Concluir Tratativa?',
        text: 'O plano de ação será marcado como CONCLUÍDO na data de hoje.',
        icon: 'question',
        showCancelButton: true,
        confirmButtonColor: '#10b981',
        cancelButtonColor: '#475569',
        confirmButtonText: 'Sim, concluir',
        cancelButtonText: 'Cancelar',
        background: '#1e293b',
        color: '#fff'
    });
    if (!res.isConfirmed) return;

    try {
        const { error } = await window.supabaseClient
            .from('ssma_desvios_incidentes')
            .update({ status: 'CONCLUIDO', data_conclusao: new Date().toISOString().split('T')[0], updated_at: new Date().toISOString() })
            .eq('id', id);
        if (error) throw error;
        await window.initSSMADesviosIncidentes();
    } catch (e) {
        console.error('Erro ao concluir desvio:', e);
    }
};

window.excluirDesvioSSMA = async function(id) {
    const res = await Swal.fire({
        title: 'Excluir Registro?',
        text: 'Esta ação não poderá ser desfeita.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        cancelButtonColor: '#475569',
        confirmButtonText: 'Sim, excluir',
        cancelButtonText: 'Cancelar',
        background: '#1e293b',
        color: '#fff'
    });
    if (!res.isConfirmed) return;

    try {
        const { error } = await window.supabaseClient.from('ssma_desvios_incidentes').delete().eq('id', id);
        if (error) throw error;
        await window.initSSMADesviosIncidentes();
    } catch (e) {
        console.error('Erro ao excluir desvio:', e);
    }
};

// ==================== EXCEL & WHATSAPP ====================

window.exportarExcelDesviosSSMA = function() {
    const lista = window.ssmaDiState.filtrados || [];
    if (lista.length === 0) {
        return Swal.fire({ icon: 'info', title: 'Sem Dados', text: 'Não há registros para exportar.', background: '#1e293b', color: '#fff' });
    }

    const fmtData = (d) => d ? d.split('T')[0].split('-').reverse().join('/') : '-';
    const dados = lista.map(i => ({
        'Data': fmtData(i.data_ocorrencia),
        'Hora': i.hora_ocorrencia ? i.hora_ocorrencia.slice(0, 5) : '-',
        'Tipo': window.MAPA_TIPO_DESVIO_SSMA[i.tipo_evento] || i.tipo_evento,
        'Gravidade': i.gravidade,
        'Título': i.titulo,
        'Local / Setor': i.local_setor,
        'Colaborador': i.colaborador_envolvido || '-',
        'Placa / Equipamento': i.placa_equipamento || '-',
        'Descrição': i.descricao,
        'Ação Imediata': i.acao_imediata || '-',
        'Causa Raiz': i.causa_raiz || '-',
        'Plano de Ação (5W2H)': i.plano_acao_o_que || '-',
        'Responsável': i.plano_acao_responsavel || '-',
        'Prazo': fmtData(i.plano_acao_prazo),
        'Status': i.status,
        'Nº CAT': i.numero_cat || '-',
        'Dias Afastamento': i.dias_afastamento || 0
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dados), 'Desvios_Incidentes_SSMA');
    XLSX.writeFile(wb, `SSMA_Desvios_Incidentes_${new Date().toISOString().split('T')[0]}.xlsx`);
};

window.copiarResumoWhatsAppDesviosSSMA = function() {
    const lista = window.ssmaDiState.filtrados || [];
    const pendentes = lista.filter(i => i.status !== 'CONCLUIDO');

    let msg = `*RESUMO SSMA - DESVIOS E INCIDENTES*\n`;
    msg += `Data: ${new Date().toLocaleDateString('pt-BR')}\n\n`;
    msg += `*Pendências em Aberto / Andamento (${pendentes.length}):*\n`;

    if (pendentes.length === 0) {
        msg += `- Nenhuma pendência em aberto.\n`;
    } else {
        pendentes.slice(0, 12).forEach(i => {
            const dt = i.data_ocorrencia ? i.data_ocorrencia.split('-').reverse().join('/') : '-';
            msg += `- [${i.gravidade}] ${i.titulo} (${i.local_setor}) - Data: ${dt} | Resp: ${i.plano_acao_responsavel || 'A definir'}\n`;
        });
        if (pendentes.length > 12) msg += `... e mais ${pendentes.length - 12} pendências.\n`;
    }

    navigator.clipboard.writeText(msg).then(() => {
        Swal.fire({ icon: 'success', title: 'Copiado para o WhatsApp!', background: '#1e293b', color: '#fff', timer: 1800, showConfirmButton: false });
    });
};