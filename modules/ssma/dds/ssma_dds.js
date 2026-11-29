// ==================== modules/ssma/dds/ssma_dds.js ====================

window.ssmaDdsState = {
    registros: [],
    participantes: [],
    filtrados: [],
    colaboradores: [],
    canvasDesenhado: false
};

window.initSSMADDS = async function() {
    const tbody = document.getElementById('tbodyDDS');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:30px;"><i class="fas fa-spinner fa-spin"></i> Carregando DDS e Campanhas...</td></tr>';
    }

    try {
        await window.carregarDadosDDS();
        window.aplicarFiltrosDDS();
    } catch (e) {
        console.error('[SSMA DDS] Erro ao inicializar:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: 'Falha ao carregar registros de DDS.', background: '#1e293b', color: '#fff' });
    }
};

window.carregarDadosDDS = async function() {
    let qReg = window.supabaseClient
        .from('ssma_dds_registros')
        .select('*')
        .order('data_dds', { ascending: false })
        .order('id', { ascending: false });
    if (typeof window.aplicarFiltroFilial === 'function') qReg = window.aplicarFiltroFilial(qReg);
    const { data: regs, error: errReg } = await qReg;
    if (errReg) throw errReg;
    window.ssmaDdsState.registros = regs || [];

    let qPart = window.supabaseClient
        .from('ssma_dds_participantes')
        .select('*')
        .order('assinado_em', { ascending: false });
    if (typeof window.aplicarFiltroFilial === 'function') qPart = window.aplicarFiltroFilial(qPart);
    const { data: parts, error: errPart } = await qPart;
    if (errPart) throw errPart;
    window.ssmaDdsState.participantes = parts || [];

    if (window.db && typeof window.db.getColaboradores === 'function') {
        const colabs = await window.db.getColaboradores();
        window.ssmaDdsState.colaboradores = (colabs || []).filter(c => c.status !== 'Desligado' && c.status !== 'Inativo');
    }
};

window.aplicarFiltrosDDS = function() {
    const busca = (document.getElementById('filtroDdsBusca')?.value || '').toLowerCase().trim();
    const categoria = document.getElementById('filtroDdsCategoria')?.value || '';
    const turno = document.getElementById('filtroDdsTurno')?.value || '';

    const filtrados = (window.ssmaDdsState.registros || []).filter(r => {
        if (busca) {
            const txt = `${r.tema || ''} ${r.local_frente || ''} ${r.instrutor || ''}`.toLowerCase();
            if (!txt.includes(busca)) return false;
        }
        if (categoria && r.categoria !== categoria) return false;
        if (turno && r.turno !== turno) return false;
        return true;
    });

    window.ssmaDdsState.filtrados = filtrados;
    window.atualizarKpisDDS(filtrados);
    window.renderizarTabelaDDS(filtrados);
};

window.atualizarKpisDDS = function(lista) {
    const idsFiltrados = new Set(lista.map(r => r.id));
    const partsFiltrados = (window.ssmaDdsState.participantes || []).filter(p => idsFiltrados.has(p.dds_id));

    const totalDds = lista.length;
    const totalPart = partsFiltrados.length;
    const media = totalDds > 0 ? (totalPart / totalDds).toFixed(1) : '0';

    const mesAtual = new Date().toISOString().slice(0, 7);
    const ddsMes = (window.ssmaDdsState.registros || []).filter(r => (r.data_dds || '').startsWith(mesAtual)).length;

    document.getElementById('kpiDdsTotal').innerText = totalDds;
    document.getElementById('kpiDdsParticipantes').innerText = totalPart;
    document.getElementById('kpiDdsMedia').innerText = media;
    document.getElementById('kpiDdsMes').innerText = ddsMes;
};

window.renderizarTabelaDDS = function(lista) {
    const tbody = document.getElementById('tbodyDDS');
    if (!tbody) return;

    if (!lista || lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:30px; color:#94a3b8;">Nenhum DDS ou campanha registrado.</td></tr>';
        return;
    }

    const fmtData = (d) => d ? d.split('T')[0].split('-').reverse().join('/') : '-';

    tbody.innerHTML = lista.map(r => {
        const qtdPart = (window.ssmaDdsState.participantes || []).filter(p => p.dds_id === r.id).length;
        const catClass = (r.categoria || 'SEGURANCA').toLowerCase();
        return `
            <tr>
                <td style="white-space:nowrap;">
                    <strong style="color:#fff;">${fmtData(r.data_dds)}</strong>
                    <div style="font-size:0.75rem; color:#94a3b8;">${r.turno} ${r.hora_inicio ? '• ' + r.hora_inicio.slice(0, 5) : ''}</div>
                </td>
                <td>
                    <div style="font-weight:700; color:#fff;">${r.tema}</div>
                    <div style="font-size:0.76rem; color:#94a3b8;">Duração: ${r.duracao_minutos || 10} min</div>
                </td>
                <td><span class="dds-badge ${catClass}">${(r.categoria || '').replace('_', ' ')}</span></td>
                <td style="color:#cbd5e1;">${r.local_frente}</td>
                <td style="color:#cbd5e1; font-weight:600;">${r.instrutor}</td>
                <td style="text-align:center;">
                    <button class="btn-dds btn-dds-green" style="padding:5px 12px; font-size:0.78rem;" onclick="window.abrirModalPresencaDDS(${r.id})">
                        <i class="fas fa-signature"></i> ${qtdPart} Assin.
                    </button>
                </td>
                <td style="text-align:right; white-space:nowrap;">
                    <div style="display:inline-flex; gap:6px;">
                        <button class="btn-icon-dds print" title="Imprimir Ata de DDS" onclick="window.imprimirAtaDDS(${r.id})"><i class="fas fa-print"></i></button>
                        <button class="btn-icon-dds" title="Editar" onclick="window.abrirModalDDS(${r.id})"><i class="fas fa-edit"></i></button>
                        <button class="btn-icon-dds del" title="Excluir" onclick="window.excluirDDS(${r.id})"><i class="fas fa-trash"></i></button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
};

// ==================== MODAL 1: CADASTRO DDS ====================

window.abrirModalDDS = function(id = null) {
    const form = document.getElementById('formCadastroDDS');
    if (form) form.reset();
    document.getElementById('ddsId').value = '';

    const titulo = document.getElementById('tituloModalDDS');

    if (id) {
        const r = window.ssmaDdsState.registros.find(x => x.id == id);
        if (r) {
            titulo.innerHTML = '<i class="fas fa-edit" style="color:#3b82f6;"></i> Editar DDS / Campanha';
            document.getElementById('ddsId').value = r.id;
            document.getElementById('ddsData').value = r.data_dds || '';
            document.getElementById('ddsHora').value = r.hora_inicio ? r.hora_inicio.slice(0, 5) : '';
            document.getElementById('ddsTurno').value = r.turno || 'DIA';
            document.getElementById('ddsTema').value = r.tema || '';
            document.getElementById('ddsCategoria').value = r.categoria || 'SEGURANCA';
            document.getElementById('ddsLocal').value = r.local_frente || '';
            document.getElementById('ddsInstrutor').value = r.instrutor || '';
            document.getElementById('ddsDuracao').value = r.duracao_minutos || 10;
            document.getElementById('ddsConteudo').value = r.conteudo_resumo || '';
        }
    } else {
        titulo.innerHTML = '<i class="fas fa-bullhorn" style="color:#10b981;"></i> Novo DDS / Campanha';
        document.getElementById('ddsData').value = new Date().toISOString().split('T')[0];
        document.getElementById('ddsInstrutor').value = (window.currentUser && window.currentUser.username) ? window.currentUser.username : '';
    }

    document.getElementById('modalCadastroDDS').style.display = 'flex';
};

window.fecharModalDDS = function() {
    document.getElementById('modalCadastroDDS').style.display = 'none';
};

window.salvarDDS = async function(event) {
    event.preventDefault();

    const id = document.getElementById('ddsId').value;
    const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
        ? parseInt(window.currentUser.filial_id)
        : 1;

    const payload = {
        filial_id: filialId,
        data_dds: document.getElementById('ddsData').value,
        hora_inicio: document.getElementById('ddsHora').value || null,
        turno: document.getElementById('ddsTurno').value,
        tema: document.getElementById('ddsTema').value.trim(),
        categoria: document.getElementById('ddsCategoria').value,
        local_frente: document.getElementById('ddsLocal').value.trim(),
        instrutor: document.getElementById('ddsInstrutor').value.trim(),
        duracao_minutos: parseInt(document.getElementById('ddsDuracao').value || 10),
        conteudo_resumo: document.getElementById('ddsConteudo').value.trim() || null,
        registrado_por: (window.currentUser && window.currentUser.username) ? window.currentUser.username : 'Sistema',
        updated_at: new Date().toISOString()
    };

    try {
        let error;
        if (id) {
            ({ error } = await window.supabaseClient.from('ssma_dds_registros').update(payload).eq('id', id));
        } else {
            ({ error } = await window.supabaseClient.from('ssma_dds_registros').insert([payload]));
        }
        if (error) throw error;

        window.fecharModalDDS();
        Swal.fire({ icon: 'success', title: 'DDS Salvo!', background: '#1e293b', color: '#fff', timer: 1600, showConfirmButton: false });
        await window.initSSMADDS();
    } catch (e) {
        console.error('Erro ao salvar DDS:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: e.message || 'Falha ao salvar DDS.', background: '#1e293b', color: '#fff' });
    }
};

window.excluirDDS = async function(id) {
    const res = await Swal.fire({
        title: 'Excluir DDS?',
        text: 'Todas as assinaturas vinculadas a este DDS também serão removidas.',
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
        const { error } = await window.supabaseClient.from('ssma_dds_registros').delete().eq('id', id);
        if (error) throw error;
        await window.initSSMADDS();
    } catch (e) {
        console.error('Erro ao excluir DDS:', e);
    }
};

// ==================== MODAL 2: ASSINATURA DIGITAL (CANVAS) ====================

window.abrirModalPresencaDDS = function(ddsId) {
    const reg = window.ssmaDdsState.registros.find(x => x.id == ddsId);
    if (!reg) return;

    document.getElementById('presencaDdsId').value = ddsId;
    document.getElementById('tituloModalPresencaDDS').innerHTML = `<i class="fas fa-signature" style="color:#10b981;"></i> Presença: ${reg.tema}`;

    const sel = document.getElementById('presencaColabSelect');
    const colabs = [...(window.ssmaDdsState.colaboradores || [])].sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
    sel.innerHTML = '<option value="">Selecione o colaborador...</option>' +
        colabs.map(c => `<option value="${c.id}" data-nome="${c.nome}" data-funcao="${c.funcao || ''}">${c.nome} (${c.funcao || 'Sem função'})</option>`).join('');

    document.getElementById('modalPresencaDDS').style.display = 'flex';
    window.inicializarCanvasAssinaturaDDS();
    window.renderizarListaAssinadosDDS(ddsId);
};

window.fecharModalPresencaDDS = function() {
    document.getElementById('modalPresencaDDS').style.display = 'none';
};

window.inicializarCanvasAssinaturaDDS = function() {
    const canvas = document.getElementById('canvasAssinaturaDDS');
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width || 450;
    canvas.height = 190;

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    window.ssmaDdsState.canvasDesenhado = false;
    let desenhando = false;

    const getPos = (e) => {
        const r = canvas.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        return { x: clientX - r.left, y: clientY - r.top };
    };

    const iniciar = (e) => {
        e.preventDefault();
        desenhando = true;
        window.ssmaDdsState.canvasDesenhado = true;
        const pos = getPos(e);
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
    };

    const mover = (e) => {
        if (!desenhando) return;
        e.preventDefault();
        const pos = getPos(e);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
    };

    const parar = () => { desenhando = false; };

    canvas.onmousedown = iniciar;
    canvas.onmousemove = mover;
    canvas.onmouseup = parar;
    canvas.onmouseleave = parar;

    canvas.ontouchstart = iniciar;
    canvas.ontouchmove = mover;
    canvas.ontouchend = parar;
};

window.limparCanvasAssinaturaDDS = function() {
    window.inicializarCanvasAssinaturaDDS();
};

window.registrarAssinaturaDDS = async function() {
    const ddsId = parseInt(document.getElementById('presencaDdsId').value);
    const sel = document.getElementById('presencaColabSelect');
    const colabId = sel.value;

    if (!colabId) {
        return Swal.fire({ icon: 'warning', title: 'Selecione o Colaborador', background: '#1e293b', color: '#fff' });
    }
    if (!window.ssmaDdsState.canvasDesenhado) {
        return Swal.fire({ icon: 'warning', title: 'Assinatura Obrigatória', text: 'Peça ao colaborador para assinar no quadro branco.', background: '#1e293b', color: '#fff' });
    }

    const opt = sel.options[sel.selectedIndex];
    const nome = opt.getAttribute('data-nome');
    const funcao = opt.getAttribute('data-funcao');

    const canvas = document.getElementById('canvasAssinaturaDDS');
    const assinaturaBase64 = canvas.toDataURL('image/png');

    const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
        ? parseInt(window.currentUser.filial_id)
        : 1;

    try {
        const { error } = await window.supabaseClient.from('ssma_dds_participantes').insert([{
            dds_id: ddsId,
            filial_id: filialId,
            colaborador_id: String(colabId),
            colaborador_nome: nome,
            colaborador_funcao: funcao || null,
            assinatura_base64: assinaturaBase64
        }]);
        if (error) throw error;

        sel.value = '';
        window.limparCanvasAssinaturaDDS();
        await window.carregarDadosDDS();
        window.aplicarFiltrosDDS();
        window.renderizarListaAssinadosDDS(ddsId);

        const Toast = Swal.mixin({ toast: true, position: 'top-end', showConfirmButton: false, timer: 1800 });
        Toast.fire({ icon: 'success', title: `Presença confirmada: ${nome}`, background: '#1e293b', color: '#fff' });
    } catch (e) {
        console.error('Erro ao registrar assinatura DDS:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: e.message || 'Falha ao salvar assinatura.', background: '#1e293b', color: '#fff' });
    }
};

window.renderizarListaAssinadosDDS = function(ddsId) {
    const container = document.getElementById('listaAssinadosDDS');
    const lista = (window.ssmaDdsState.participantes || []).filter(p => p.dds_id == ddsId);
    document.getElementById('qtdAssinadosModal').innerText = lista.length;

    if (lista.length === 0) {
        container.innerHTML = '<div style="text-align:center; color:#94a3b8; padding:20px;">Nenhuma assinatura registrada ainda.</div>';
        return;
    }

    container.innerHTML = lista.map(p => `
        <div class="assinado-item">
            <div>
                <div style="font-weight:700; color:#fff; font-size:0.86rem;">${p.colaborador_nome}</div>
                <div style="font-size:0.74rem; color:#94a3b8;">${p.colaborador_funcao || '-'}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
                ${p.assinatura_base64 ? `<img src="${p.assinatura_base64}" class="assinado-thumb" alt="Assinatura">` : ''}
                <button class="btn-icon-dds del" title="Remover" onclick="window.removerParticipanteDDS(${p.id}, ${ddsId})"><i class="fas fa-times"></i></button>
            </div>
        </div>
    `).join('');
};

window.removerParticipanteDDS = async function(partId, ddsId) {
    try {
        const { error } = await window.supabaseClient.from('ssma_dds_participantes').delete().eq('id', partId);
        if (error) throw error;
        await window.carregarDadosDDS();
        window.aplicarFiltrosDDS();
        window.renderizarListaAssinadosDDS(ddsId);
    } catch (e) {
        console.error('Erro ao remover participante:', e);
    }
};

// ==================== IMPRESSÃO ATA DE DDS ====================

window.imprimirAtaDDS = function(ddsId) {
    const reg = window.ssmaDdsState.registros.find(x => x.id == ddsId);
    if (!reg) return;
    const parts = (window.ssmaDdsState.participantes || []).filter(p => p.dds_id == ddsId);
    const dataBr = reg.data_dds ? reg.data_dds.split('-').reverse().join('/') : '-';

    const win = window.open('', '_blank');
    const linhas = parts.length === 0
        ? '<tr><td colspan="4" style="text-align:center; padding:15px;">Nenhum participante registrado.</td></tr>'
        : parts.map((p, idx) => `
            <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td>${p.colaborador_nome}</td>
                <td>${p.colaborador_funcao || '-'}</td>
                <td style="text-align:center;">${p.assinatura_base64 ? `<img src="${p.assinatura_base64}" style="max-height:28px;">` : '_______________'}</td>
            </tr>
        `).join('');

    win.document.write(`
        <html>
        <head>
            <title>Ata de DDS - ${reg.tema}</title>
            <style>
                body { font-family: Arial, sans-serif; font-size: 11px; color: #000; padding: 15px; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
                th, td { border: 1px solid #000; padding: 6px; text-align: left; }
                .bg { background: #f0f0f0; font-weight: bold; }
            </style>
        </head>
        <body>
            <table>
                <tr><td colspan="4" style="text-align:center; font-size:14px; font-weight:bold;">ATA DE DIÁLOGO DIÁRIO DE SEGURANÇA (DDS) — SERRANALOG FLORESTAL</td></tr>
                <tr>
                    <td><strong>Data:</strong> ${dataBr}</td>
                    <td><strong>Turno:</strong> ${reg.turno}</td>
                    <td><strong>Duração:</strong> ${reg.duracao_minutos || 10} min</td>
                    <td><strong>Categoria:</strong> ${reg.categoria}</td>
                </tr>
                <tr>
                    <td colspan="2"><strong>Local / Frente:</strong> ${reg.local_frente}</td>
                    <td colspan="2"><strong>Instrutor:</strong> ${reg.instrutor}</td>
                </tr>
                <tr><td colspan="4"><strong>Tema:</strong> ${reg.tema}</td></tr>
                <tr><td colspan="4"><strong>Conteúdo Abordado:</strong><br>${reg.conteudo_resumo || '-'}</td></tr>
            </table>
            <table>
                <thead>
                    <tr class="bg">
                        <th style="width:6%; text-align:center;">#</th>
                        <th style="width:40%;">Colaborador</th>
                        <th style="width:26%;">Função</th>
                        <th style="width:28%; text-align:center;">Assinatura Digital</th>
                    </tr>
                </thead>
                <tbody>${linhas}</tbody>
            </table>
        </body>
        </html>
    `);
    win.document.close();
    setTimeout(() => { win.print(); }, 600);
};

// ==================== EXCEL & WHATSAPP ====================

window.exportarExcelDDS = function() {
    const lista = window.ssmaDdsState.filtrados || [];
    if (lista.length === 0) {
        return Swal.fire({ icon: 'info', title: 'Sem Dados', text: 'Não há DDS para exportar.', background: '#1e293b', color: '#fff' });
    }

    const dados = lista.map(r => {
        const qtd = (window.ssmaDdsState.participantes || []).filter(p => p.dds_id === r.id).length;
        return {
            'Data': r.data_dds ? r.data_dds.split('-').reverse().join('/') : '-',
            'Turno': r.turno,
            'Tema': r.tema,
            'Categoria': r.categoria,
            'Local / Frente': r.local_frente,
            'Instrutor': r.instrutor,
            'Duração (min)': r.duracao_minutos || 10,
            'Qtd Participantes': qtd
        };
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dados), 'DDS_Campanhas_SSMA');
    XLSX.writeFile(wb, `SSMA_DDS_Campanhas_${new Date().toISOString().split('T')[0]}.xlsx`);
};

window.copiarResumoWhatsAppDDS = function() {
    const lista = window.ssmaDdsState.filtrados || [];
    const totalPart = lista.reduce((acc, r) => acc + (window.ssmaDdsState.participantes || []).filter(p => p.dds_id === r.id).length, 0);

    let msg = `*RESUMO SSMA - DDS E CAMPANHAS*\n`;
    msg += `Data: ${new Date().toLocaleDateString('pt-BR')}\n`;
    msg += `Total de DDS: *${lista.length}* | Presenças: *${totalPart}*\n\n`;

    lista.slice(0, 8).forEach(r => {
        const dt = r.data_dds ? r.data_dds.split('-').reverse().join('/') : '-';
        const qtd = (window.ssmaDdsState.participantes || []).filter(p => p.dds_id === r.id).length;
        msg += `- ${dt} | *${r.tema}* (${r.local_frente}) - ${qtd} assinaturas\n`;
    });

    navigator.clipboard.writeText(msg).then(() => {
        Swal.fire({ icon: 'success', title: 'Copiado para o WhatsApp!', background: '#1e293b', color: '#fff', timer: 1800, showConfirmButton: false });
    });
};