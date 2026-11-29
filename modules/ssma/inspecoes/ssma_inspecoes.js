// ==================== modules/ssma/inspecoes/ssma_inspecoes.js ====================

window.ssmaInspState = {
    lista: [],
    filtrados: []
};

window.MAPA_TIPOS_INSPECAO = {
    'FRENTE_GRUA': 'Frente de Carregamento / Grua',
    'OFICINA_PATIO': 'Oficina / Pátio / Almoxarifado',
    'EXTINTORES': 'Extintores de Incêndio',
    'KIT_MITIGACAO': 'Kit de Mitigação Ambiental',
    'FROTA_TRITREM': 'Frota Pesada / Tritrem'
};

window.MODELOS_CHECKLIST_SSMA = {
    'FRENTE_GRUA': [
        'Área de carregamento isolada e sinalizada (cones/placas)',
        'Distância segura entre grua e caminhão respeitada',
        'Operador utilizando todos os EPIs obrigatórios',
        'Extintor da grua carregado, lacrado e dentro da validade',
        'Ausência de vazamentos de óleo hidráulico / diesel',
        'Kit de mitigação ambiental disponível na frente',
        'Rádio comunicador funcionando corretamente'
    ],
    'OFICINA_PATIO': [
        'Organização e limpeza do piso (livre de óleo e graxa)',
        'Ferramentas elétricas com proteção e cabos íntegros',
        'Uso obrigatório de óculos, botina e protetor auricular',
        'Extintores desobstruídos e dentro da validade',
        'Armazenamento correto de óleo queimado e estopas contaminadas',
        'Iluminação e ventilação adequadas no posto de trabalho'
    ],
    'EXTINTORES': [
        'Lacre de segurança intacto',
        'Manômetro indicando pressão na faixa verde',
        'Dentro do prazo de validade da recarga e teste hidrostático',
        'Sinalização de parede e piso visível',
        'Acesso totalmente desobstruído',
        'Mangueira e difusor sem rachaduras ou obstruções'
    ],
    'KIT_MITIGACAO': [
        'Mantas absorventes disponíveis e em bom estado',
        'Cordões absorventes presentes no kit',
        'Serragem / turfa ou material absorvente suficiente',
        'Pá antifaiscante e vassoura disponíveis',
        'Sacos reforçados para descarte de material contaminado',
        'Luvas nitrílicas e óculos de proteção no kit'
    ],
    'FROTA_TRITREM': [
        'Cintas, catracas e fueiros em perfeitas condições',
        'Pneus sem danos estruturais e calibrados',
        'Sistema de iluminação, setas e giroflex funcionando',
        'Extintor de incêndio válido e acessível na cabine',
        'Cinto de segurança e retrovisores íntegros',
        'Documentação obrigatória (CRLV / AET) a bordo'
    ]
};

window.initSSMAInspecoes = async function() {
    const tbody = document.getElementById('tbodyInspecoesSSMA');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:30px;"><i class="fas fa-spinner fa-spin"></i> Carregando inspeções...</td></tr>';
    }

    try {
        let query = window.supabaseClient
            .from('ssma_inspecoes')
            .select('*')
            .order('data_inspecao', { ascending: false })
            .order('id', { ascending: false });

        if (typeof window.aplicarFiltroFilial === 'function') query = window.aplicarFiltroFilial(query);
        const { data, error } = await query;
        if (error) throw error;

        window.ssmaInspState.lista = data || [];
        window.aplicarFiltrosInspecoes();
    } catch (e) {
        console.error('[SSMA Inspeções] Erro:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: 'Falha ao carregar inspeções.', background: '#1e293b', color: '#fff' });
    }
};

window.aplicarFiltrosInspecoes = function() {
    const busca = (document.getElementById('filtroInspBusca')?.value || '').toLowerCase().trim();
    const tipo = document.getElementById('filtroInspTipo')?.value || '';
    const status = document.getElementById('filtroInspStatus')?.value || '';

    const filtrados = (window.ssmaInspState.lista || []).filter(i => {
        if (busca) {
            const txt = `${i.local_equipamento || ''} ${i.inspetor || ''} ${i.observacoes || ''}`.toLowerCase();
            if (!txt.includes(busca)) return false;
        }
        if (tipo && i.tipo_inspecao !== tipo) return false;
        if (status && i.status !== status) return false;
        return true;
    });

    window.ssmaInspState.filtrados = filtrados;

    // KPIs
    const total = filtrados.length;
    const media = total > 0
        ? (filtrados.reduce((acc, cur) => acc + parseFloat(cur.percentual_conformidade || 0), 0) / total).toFixed(1)
        : '0.0';
    const pendencias = filtrados.filter(i => i.status === 'COM_PENDENCIA').length;
    const totalNC = filtrados.reduce((acc, cur) => acc + parseInt(cur.total_nao_conformes || 0), 0);

    document.getElementById('kpiInspTotal').innerText = total;
    document.getElementById('kpiInspMedia').innerText = `${media}%`;
    document.getElementById('kpiInspPendencias').innerText = pendencias;
    document.getElementById('kpiInspNaoConformes').innerText = totalNC;

    window.renderizarTabelaInspecoes(filtrados);
};

window.renderizarTabelaInspecoes = function(lista) {
    const tbody = document.getElementById('tbodyInspecoesSSMA');
    if (!tbody) return;

    if (!lista || lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:30px; color:#94a3b8;">Nenhuma inspeção registrada.</td></tr>';
        return;
    }

    tbody.innerHTML = lista.map(i => {
        const dt = i.data_inspecao ? i.data_inspecao.split('-').reverse().join('/') : '-';
        const tipoLabel = window.MAPA_TIPOS_INSPECAO[i.tipo_inspecao] || i.tipo_inspecao;
        const pct = parseFloat(i.percentual_conformidade || 0).toFixed(0);
        const corPct = pct >= 90 ? '#10b981' : (pct >= 70 ? '#f59e0b' : '#ef4444');

        let badge = '<span class="insp-badge conforme">Conforme</span>';
        if (i.status === 'COM_PENDENCIA') badge = '<span class="insp-badge pendencia">Com Pendência</span>';
        else if (i.status === 'REGULARIZADO') badge = '<span class="insp-badge regularizado">Regularizado</span>';

        const btnReg = i.status === 'COM_PENDENCIA'
            ? `<button class="btn-icon-insp ok" title="Marcar como Regularizado" onclick="window.regularizarInspecaoSSMA(${i.id})"><i class="fas fa-check"></i></button>`
            : '';

        return `
            <tr>
                <td style="font-weight:700; color:#fff; white-space:nowrap;">${dt}</td>
                <td style="color:#60a5fa; font-weight:600;">${tipoLabel}</td>
                <td style="font-weight:700; color:#fff;">${i.local_equipamento}</td>
                <td style="color:#cbd5e1;">${i.inspetor}</td>
                <td style="text-align:center;">
                    <strong style="color:${corPct}; font-size:0.95rem;">${pct}%</strong>
                    <div style="font-size:0.72rem; color:#94a3b8;">${i.total_conformes}C / ${i.total_nao_conformes}NC</div>
                </td>
                <td style="text-align:center;">${badge}</td>
                <td style="text-align:right; white-space:nowrap;">
                    <div style="display:inline-flex; gap:6px;">
                        ${btnReg}
                        <button class="btn-icon-insp print" title="Imprimir Checklist" onclick="window.imprimirInspecaoSSMA(${i.id})"><i class="fas fa-print"></i></button>
                        <button class="btn-icon-insp" title="Editar" onclick="window.abrirModalInspecaoSSMA(${i.id})"><i class="fas fa-edit"></i></button>
                        <button class="btn-icon-insp del" title="Excluir" onclick="window.excluirInspecaoSSMA(${i.id})"><i class="fas fa-trash"></i></button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
};

// ==================== MODAL CHECKLIST ====================

window.abrirModalInspecaoSSMA = function(id = null) {
    const form = document.getElementById('formInspecaoSSMA');
    if (form) form.reset();
    document.getElementById('inspId').value = '';

    const titulo = document.getElementById('tituloModalInspecaoSSMA');

    if (id) {
        const item = window.ssmaInspState.lista.find(x => x.id == id);
        if (item) {
            titulo.innerHTML = '<i class="fas fa-edit" style="color:#3b82f6;"></i> Editar Inspeção de Segurança';
            document.getElementById('inspId').value = item.id;
            document.getElementById('inspData').value = item.data_inspecao || '';
            document.getElementById('inspTipo').value = item.tipo_inspecao || 'FRENTE_GRUA';
            document.getElementById('inspLocal').value = item.local_equipamento || '';
            document.getElementById('inspInspetor').value = item.inspetor || '';
            document.getElementById('inspObs').value = item.observacoes || '';
            window.renderizarLinhasChecklistSSMA(Array.isArray(item.itens_json) ? item.itens_json : []);
        }
    } else {
        titulo.innerHTML = '<i class="fas fa-clipboard-check" style="color:#10b981;"></i> Nova Inspeção de Segurança';
        document.getElementById('inspData').value = new Date().toISOString().split('T')[0];
        document.getElementById('inspInspetor').value = (window.currentUser && window.currentUser.username) ? window.currentUser.username : '';
        window.carregarModeloChecklistSSMA();
    }

    document.getElementById('modalInspecaoSSMA').style.display = 'flex';
};

window.fecharModalInspecaoSSMA = function() {
    document.getElementById('modalInspecaoSSMA').style.display = 'none';
};

window.carregarModeloChecklistSSMA = function() {
    const tipo = document.getElementById('inspTipo')?.value || 'FRENTE_GRUA';
    const modelo = window.MODELOS_CHECKLIST_SSMA[tipo] || [];
    const itens = modelo.map(txt => ({ item: txt, status: 'C', obs: '' }));
    window.renderizarLinhasChecklistSSMA(itens);
};

window.renderizarLinhasChecklistSSMA = function(itens) {
    const container = document.getElementById('containerItensChecklistSSMA');
    if (!container) return;
    container.innerHTML = '';
    itens.forEach(it => window.adicionarLinhaChecklistSSMA(it.item, it.status, it.obs));
};

window.adicionarLinhaChecklistSSMA = function(texto = '', status = 'C', obs = '') {
    const container = document.getElementById('containerItensChecklistSSMA');
    if (!container) return;

    const div = document.createElement('div');
    div.className = 'checklist-row';
    div.innerHTML = `
        <input type="text" class="chk-item-txt" value="${texto.replace(/"/g, '&quot;')}" placeholder="Descrição do item verificado..." required>
        <select class="chk-item-status">
            <option value="C" ${status === 'C' ? 'selected' : ''}>Conforme</option>
            <option value="NC" ${status === 'NC' ? 'selected' : ''}>Não Conforme</option>
            <option value="NA" ${status === 'NA' ? 'selected' : ''}>N/A</option>
        </select>
        <input type="text" class="chk-item-obs" value="${(obs || '').replace(/"/g, '&quot;')}" placeholder="Observação (se NC)...">
        <button type="button" class="btn-icon-insp del" onclick="this.parentElement.remove()" title="Remover item"><i class="fas fa-times"></i></button>
    `;
    container.appendChild(div);
};

window.salvarInspecaoSSMA = async function(event) {
    event.preventDefault();

    const id = document.getElementById('inspId').value;
    const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
        ? parseInt(window.currentUser.filial_id)
        : 1;

    const rows = document.querySelectorAll('#containerItensChecklistSSMA .checklist-row');
    const itens = [];
    let conformes = 0;
    let naoConformes = 0;

    rows.forEach(r => {
        const txt = r.querySelector('.chk-item-txt')?.value.trim();
        const st = r.querySelector('.chk-item-status')?.value || 'C';
        const obs = r.querySelector('.chk-item-obs')?.value.trim() || '';
        if (txt) {
            itens.push({ item: txt, status: st, obs });
            if (st === 'C') conformes++;
            if (st === 'NC') naoConformes++;
        }
    });

    const avaliados = conformes + naoConformes;
    const pct = avaliados > 0 ? ((conformes / avaliados) * 100) : 100;
    const statusFinal = naoConformes > 0 ? 'COM_PENDENCIA' : 'CONFORME';

    const payload = {
        filial_id: filialId,
        data_inspecao: document.getElementById('inspData').value,
        tipo_inspecao: document.getElementById('inspTipo').value,
        local_equipamento: document.getElementById('inspLocal').value.trim(),
        inspetor: document.getElementById('inspInspetor').value.trim(),
        itens_json: itens,
        total_itens: itens.length,
        total_conformes: conformes,
        total_nao_conformes: naoConformes,
        percentual_conformidade: parseFloat(pct.toFixed(2)),
        status: statusFinal,
        observacoes: document.getElementById('inspObs').value.trim() || null,
        registrado_por: (window.currentUser && window.currentUser.username) ? window.currentUser.username : 'Sistema',
        updated_at: new Date().toISOString()
    };

    try {
        let error;
        if (id) {
            ({ error } = await window.supabaseClient.from('ssma_inspecoes').update(payload).eq('id', id));
        } else {
            ({ error } = await window.supabaseClient.from('ssma_inspecoes').insert([payload]));
        }
        if (error) throw error;

        window.fecharModalInspecaoSSMA();
        Swal.fire({ icon: 'success', title: 'Inspeção Salva!', background: '#1e293b', color: '#fff', timer: 1600, showConfirmButton: false });
        await window.initSSMAInspecoes();
    } catch (e) {
        console.error('Erro ao salvar inspeção:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: e.message || 'Falha ao salvar inspeção.', background: '#1e293b', color: '#fff' });
    }
};

window.regularizarInspecaoSSMA = async function(id) {
    try {
        const { error } = await window.supabaseClient
            .from('ssma_inspecoes')
            .update({ status: 'REGULARIZADO', updated_at: new Date().toISOString() })
            .eq('id', id);
        if (error) throw error;
        await window.initSSMAInspecoes();
    } catch (e) {
        console.error('Erro ao regularizar:', e);
    }
};

window.excluirInspecaoSSMA = async function(id) {
    const res = await Swal.fire({
        title: 'Excluir Inspeção?',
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
        const { error } = await window.supabaseClient.from('ssma_inspecoes').delete().eq('id', id);
        if (error) throw error;
        await window.initSSMAInspecoes();
    } catch (e) {
        console.error('Erro ao excluir inspeção:', e);
    }
};

window.imprimirInspecaoSSMA = function(id) {
    const item = window.ssmaInspState.lista.find(x => x.id == id);
    if (!item) return;

    const dt = item.data_inspecao ? item.data_inspecao.split('-').reverse().join('/') : '-';
    const tipoLabel = window.MAPA_TIPOS_INSPECAO[item.tipo_inspecao] || item.tipo_inspecao;
    const linhas = (item.itens_json || []).map((it, idx) => `
        <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${it.item}</td>
            <td style="text-align:center; font-weight:bold;">${it.status === 'C' ? 'CONFORME' : (it.status === 'NC' ? 'NÃO CONFORME' : 'N/A')}</td>
            <td>${it.obs || '-'}</td>
        </tr>
    `).join('');

    const win = window.open('', '_blank');
    win.document.write(`
        <html><head><title>Inspeção SSMA</title>
        <style>body{font-family:Arial,sans-serif;font-size:11px;padding:15px;} table{width:100%;border-collapse:collapse;margin-bottom:14px;} th,td{border:1px solid #000;padding:6px;text-align:left;} .bg{background:#f0f0f0;font-weight:bold;}</style>
        </head><body>
            <table>
                <tr><td colspan="4" style="text-align:center;font-size:14px;font-weight:bold;">RELATÓRIO DE INSPEÇÃO DE SEGURANÇA — SERRANALOG FLORESTAL</td></tr>
                <tr><td><strong>Data:</strong> ${dt}</td><td><strong>Tipo:</strong> ${tipoLabel}</td><td><strong>Local/Equip.:</strong> ${item.local_equipamento}</td><td><strong>Inspetor:</strong> ${item.inspetor}</td></tr>
                <tr><td colspan="2"><strong>Conformidade:</strong> ${parseFloat(item.percentual_conformidade || 0).toFixed(1)}% (${item.total_conformes}C / ${item.total_nao_conformes}NC)</td><td colspan="2"><strong>Status:</strong> ${item.status}</td></tr>
            </table>
            <table>
                <thead><tr class="bg"><th style="width:6%;text-align:center;">#</th><th style="width:48%;">Item Verificado</th><th style="width:16%;text-align:center;">Resultado</th><th style="width:30%;">Observação</th></tr></thead>
                <tbody>${linhas}</tbody>
            </table>
            <div><strong>Observações Gerais:</strong> ${item.observacoes || '-'}</div>
        </body></html>
    `);
    win.document.close();
    setTimeout(() => win.print(), 500);
};

window.exportarExcelInspecoes = function() {
    const lista = window.ssmaInspState.filtrados || [];
    if (lista.length === 0) return Swal.fire({ icon: 'info', title: 'Sem Dados', background: '#1e293b', color: '#fff' });

    const dados = lista.map(i => ({
        'Data': i.data_inspecao ? i.data_inspecao.split('-').reverse().join('/') : '-',
        'Tipo': window.MAPA_TIPOS_INSPECAO[i.tipo_inspecao] || i.tipo_inspecao,
        'Local / Equipamento': i.local_equipamento,
        'Inspetor': i.inspetor,
        'Total Itens': i.total_itens,
        'Conformes': i.total_conformes,
        'Não Conformes': i.total_nao_conformes,
        'Conformidade (%)': `${parseFloat(i.percentual_conformidade || 0).toFixed(1)}%`,
        'Status': i.status
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dados), 'Inspecoes_SSMA');
    XLSX.writeFile(wb, `SSMA_Inspecoes_${new Date().toISOString().split('T')[0]}.xlsx`);
};

window.copiarResumoWhatsAppInspecoes = function() {
    const lista = window.ssmaInspState.filtrados || [];
    const pend = lista.filter(i => i.status === 'COM_PENDENCIA');
    let msg = `*RESUMO SSMA - INSPEÇÕES E CHECKLISTS*\nData: ${new Date().toLocaleDateString('pt-BR')}\n`;
    msg += `Total: *${lista.length}* | Com Pendência: *${pend.length}*\n\n`;
    pend.slice(0, 10).forEach(i => {
        const dt = i.data_inspecao ? i.data_inspecao.split('-').reverse().join('/') : '-';
        msg += `- ${dt} | *${i.local_equipamento}* (${parseFloat(i.percentual_conformidade || 0).toFixed(0)}% - ${i.total_nao_conformes} NC)\n`;
    });
    navigator.clipboard.writeText(msg).then(() => {
        Swal.fire({ icon: 'success', title: 'Copiado para o WhatsApp!', background: '#1e293b', color: '#fff', timer: 1600, showConfirmButton: false });
    });
};