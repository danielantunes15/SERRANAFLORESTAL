// ==================== modules/ssma/meio_ambiente/ssma_meio_ambiente.js ====================

window.ssmaMaState = {
    lista: [],
    filtrados: []
};

window.initSSMAMeioAmbiente = async function() {
    const tbody = document.getElementById('tbodyResiduosSSMA');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:30px;"><i class="fas fa-spinner fa-spin"></i> Carregando resíduos...</td></tr>';
    }

    try {
        let query = window.supabaseClient
            .from('ssma_residuos')
            .select('*')
            .order('data_movimentacao', { ascending: false })
            .order('id', { ascending: false });

        if (typeof window.aplicarFiltroFilial === 'function') query = window.aplicarFiltroFilial(query);
        const { data, error } = await query;
        if (error) throw error;

        window.ssmaMaState.lista = data || [];
        window.aplicarFiltrosResiduos();
    } catch (e) {
        console.error('[SSMA Meio Ambiente] Erro:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: 'Falha ao carregar registros de Meio Ambiente.', background: '#1e293b', color: '#fff' });
    }
};

window.aplicarFiltrosResiduos = function() {
    const busca = (document.getElementById('filtroMaBusca')?.value || '').toLowerCase().trim();
    const classe = document.getElementById('filtroMaClasse')?.value || '';
    const status = document.getElementById('filtroMaStatus')?.value || '';

    const filtrados = (window.ssmaMaState.lista || []).filter(r => {
        if (busca) {
            const txt = `${r.tipo_residuo || ''} ${r.destino_empresa || ''} ${r.numero_mtr || ''} ${r.numero_cdf || ''}`.toLowerCase();
            if (!txt.includes(busca)) return false;
        }
        if (classe && r.classe_residuo !== classe) return false;
        if (status && r.status_destinacao !== status) return false;
        return true;
    });

    window.ssmaMaState.filtrados = filtrados;

    document.getElementById('kpiMaTotal').innerText = filtrados.length;
    document.getElementById('kpiMaClasse1').innerText = filtrados.filter(r => r.classe_residuo === 'CLASSE_I').length;
    document.getElementById('kpiMaPendentes').innerText = filtrados.filter(r => r.status_destinacao !== 'DESTINADO_CDF').length;
    document.getElementById('kpiMaConcluidos').innerText = filtrados.filter(r => r.status_destinacao === 'DESTINADO_CDF').length;

    window.renderizarTabelaResiduos(filtrados);
};

window.renderizarTabelaResiduos = function(lista) {
    const tbody = document.getElementById('tbodyResiduosSSMA');
    if (!tbody) return;

    if (!lista || lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:30px; color:#94a3b8;">Nenhum registro de resíduo encontrado.</td></tr>';
        return;
    }

    tbody.innerHTML = lista.map(r => {
        const dt = r.data_movimentacao ? r.data_movimentacao.split('-').reverse().join('/') : '-';

        let badgeClasse = '<span class="ma-badge perigoso">Classe I (Perigoso)</span>';
        if (r.classe_residuo === 'CLASSE_IIA') badgeClasse = '<span class="ma-badge nao_inerte">Classe II-A</span>';
        else if (r.classe_residuo === 'CLASSE_IIB') badgeClasse = '<span class="ma-badge inerte">Classe II-B</span>';

        let badgeStatus = '<span class="ma-badge estoque">Em Estoque</span>';
        if (r.status_destinacao === 'COLETADO_MTR') badgeStatus = '<span class="ma-badge mtr">Coletado (MTR)</span>';
        else if (r.status_destinacao === 'DESTINADO_CDF') badgeStatus = '<span class="ma-badge cdf">Destinado (CDF)</span>';

        const btnAnexo = r.arquivo_url
            ? `<a href="${r.arquivo_url}" target="_blank" class="btn-icon-ma" title="Abrir MTR / CDF"><i class="fas fa-paperclip"></i></a>`
            : '';

        return `
            <tr>
                <td style="font-weight:700; color:#fff; white-space:nowrap;">${dt}</td>
                <td>
                    <div style="font-weight:700; color:#fff; margin-bottom:4px;">${r.tipo_residuo}</div>
                    ${badgeClasse}
                </td>
                <td style="text-align:center; font-weight:800; color:#60a5fa; white-space:nowrap;">
                    ${parseFloat(r.quantidade || 0).toLocaleString('pt-BR')} ${r.unidade}
                </td>
                <td style="color:#cbd5e1;">${r.destino_empresa || '<span style="color:#64748b;">A definir</span>'}</td>
                <td style="font-size:0.8rem;">
                    <div><strong>MTR:</strong> ${r.numero_mtr || '-'}</div>
                    <div style="color:#34d399;"><strong>CDF:</strong> ${r.numero_cdf || '-'}</div>
                </td>
                <td style="text-align:center;">${badgeStatus}</td>
                <td style="text-align:right; white-space:nowrap;">
                    <div style="display:inline-flex; gap:6px;">
                        ${btnAnexo}
                        <button class="btn-icon-ma" title="Editar" onclick="window.abrirModalResiduoSSMA(${r.id})"><i class="fas fa-edit"></i></button>
                        <button class="btn-icon-ma del" title="Excluir" onclick="window.excluirResiduoSSMA(${r.id})"><i class="fas fa-trash"></i></button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
};

window.abrirModalResiduoSSMA = function(id = null) {
    const form = document.getElementById('formResiduoSSMA');
    if (form) form.reset();
    document.getElementById('maId').value = '';

    const titulo = document.getElementById('tituloModalResiduoSSMA');

    if (id) {
        const r = window.ssmaMaState.lista.find(x => x.id == id);
        if (r) {
            titulo.innerHTML = '<i class="fas fa-edit" style="color:#3b82f6;"></i> Editar Movimentação de Resíduo';
            document.getElementById('maId').value = r.id;
            document.getElementById('maData').value = r.data_movimentacao || '';
            document.getElementById('maTipo').value = r.tipo_residuo || '';
            document.getElementById('maClasse').value = r.classe_residuo || 'CLASSE_I';
            document.getElementById('maQuantidade').value = r.quantidade || '';
            document.getElementById('maUnidade').value = r.unidade || 'KG';
            document.getElementById('maEmpresa').value = r.destino_empresa || '';
            document.getElementById('maStatus').value = r.status_destinacao || 'EM_ESTOQUE';
            document.getElementById('maMtr').value = r.numero_mtr || '';
            document.getElementById('maCdf').value = r.numero_cdf || '';
            document.getElementById('maArquivoUrl').value = r.arquivo_url || '';
            document.getElementById('maObs').value = r.observacoes || '';
        }
    } else {
        titulo.innerHTML = '<i class="fas fa-leaf" style="color:#22c55e;"></i> Registrar Movimentação de Resíduo';
        document.getElementById('maData').value = new Date().toISOString().split('T')[0];
    }

    document.getElementById('modalResiduoSSMA').style.display = 'flex';
};

window.fecharModalResiduoSSMA = function() {
    document.getElementById('modalResiduoSSMA').style.display = 'none';
};

window.salvarResiduoSSMA = async function(event) {
    event.preventDefault();

    const id = document.getElementById('maId').value;
    const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
        ? parseInt(window.currentUser.filial_id)
        : 1;

    const payload = {
        filial_id: filialId,
        data_movimentacao: document.getElementById('maData').value,
        tipo_residuo: document.getElementById('maTipo').value.trim(),
        classe_residuo: document.getElementById('maClasse').value,
        quantidade: parseFloat(document.getElementById('maQuantidade').value || 0),
        unidade: document.getElementById('maUnidade').value,
        destino_empresa: document.getElementById('maEmpresa').value.trim() || null,
        status_destinacao: document.getElementById('maStatus').value,
        numero_mtr: document.getElementById('maMtr').value.trim() || null,
        numero_cdf: document.getElementById('maCdf').value.trim() || null,
        arquivo_url: document.getElementById('maArquivoUrl').value.trim() || null,
        observacoes: document.getElementById('maObs').value.trim() || null,
        registrado_por: (window.currentUser && window.currentUser.username) ? window.currentUser.username : 'Sistema',
        updated_at: new Date().toISOString()
    };

    try {
        let error;
        if (id) {
            ({ error } = await window.supabaseClient.from('ssma_residuos').update(payload).eq('id', id));
        } else {
            ({ error } = await window.supabaseClient.from('ssma_residuos').insert([payload]));
        }
        if (error) throw error;

        window.fecharModalResiduoSSMA();
        Swal.fire({ icon: 'success', title: 'Resíduo Salvo!', background: '#1e293b', color: '#fff', timer: 1600, showConfirmButton: false });
        await window.initSSMAMeioAmbiente();
    } catch (e) {
        console.error('Erro ao salvar resíduo:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: e.message || 'Falha ao salvar registro.', background: '#1e293b', color: '#fff' });
    }
};

window.excluirResiduoSSMA = async function(id) {
    const res = await Swal.fire({
        title: 'Excluir Registro?',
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
        const { error } = await window.supabaseClient.from('ssma_residuos').delete().eq('id', id);
        if (error) throw error;
        await window.initSSMAMeioAmbiente();
    } catch (e) {
        console.error('Erro ao excluir resíduo:', e);
    }
};

window.exportarExcelResiduos = function() {
    const lista = window.ssmaMaState.filtrados || [];
    if (lista.length === 0) return Swal.fire({ icon: 'info', title: 'Sem Dados', background: '#1e293b', color: '#fff' });

    const dados = lista.map(r => ({
        'Data': r.data_movimentacao ? r.data_movimentacao.split('-').reverse().join('/') : '-',
        'Resíduo': r.tipo_residuo,
        'Classe': r.classe_residuo,
        'Quantidade': r.quantidade,
        'Unidade': r.unidade,
        'Empresa Destinadora': r.destino_empresa || '-',
        'Nº MTR': r.numero_mtr || '-',
        'Nº CDF': r.numero_cdf || '-',
        'Status': r.status_destinacao,
        'Observações': r.observacoes || '-'
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dados), 'Meio_Ambiente_Residuos');
    XLSX.writeFile(wb, `SSMA_Meio_Ambiente_Residuos_${new Date().toISOString().split('T')[0]}.xlsx`);
};

window.copiarResumoWhatsAppResiduos = function() {
    const lista = window.ssmaMaState.filtrados || [];
    const pend = lista.filter(r => r.status_destinacao !== 'DESTINADO_CDF');
    let msg = `*RESUMO SSMA - MEIO AMBIENTE (RESÍDUOS)*\nData: ${new Date().toLocaleDateString('pt-BR')}\n`;
    msg += `Total: *${lista.length}* | Aguardando CDF: *${pend.length}*\n\n`;
    pend.slice(0, 10).forEach(r => {
        msg += `- *${r.tipo_residuo}*: ${r.quantidade} ${r.unidade} (${r.status_destinacao})\n`;
    });
    navigator.clipboard.writeText(msg).then(() => {
        Swal.fire({ icon: 'success', title: 'Copiado para o WhatsApp!', background: '#1e293b', color: '#fff', timer: 1600, showConfirmButton: false });
    });
};