// ==================== modules/ssma/saude_treinamentos/ssma_saude_treinamentos.js ====================

window.ssmaStState = {
    abaAtual: 'docs',
    colaboradores: [],
    tipos: [],
    documentos: [],
    docsFiltrados: [],
    prontidaoLista: []
};

window.initSSMASaudeTreinamentos = async function() {
    const tbody = document.getElementById('tbodyStDocs');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:30px;"><i class="fas fa-spinner fa-spin"></i> Carregando dados de Saúde e Treinamentos...</td></tr>';
    }

    try {
        await window.carregarDadosSaudeTreinamentos();
        window.preencherSelectsSaudeTreinamentos();
        window.aplicarFiltrosSaudeTreinamentos();
    } catch (e) {
        console.error('[SSMA Saúde/Treinamentos] Erro ao inicializar:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: 'Falha ao carregar os dados de Saúde e Treinamentos.', background: '#1e293b', color: '#f8fafc' });
    }
};

window.carregarDadosSaudeTreinamentos = async function() {
    // 1. Colaboradores ativos/cadastrados via padrão do SGC
    const colabs = (window.db && typeof window.db.getColaboradores === 'function')
        ? await window.db.getColaboradores()
        : [];
    window.ssmaStState.colaboradores = (colabs || []).filter(c => c.status !== 'Desligado' && c.status !== 'Inativo');

    // 2. Catálogo de tipos de documentos (globais ou da filial)
    const { data: tipos, error: errTipos } = await window.supabaseClient
        .from('ssma_tipos_documentos')
        .select('*')
        .eq('ativo', true)
        .order('codigo', { ascending: true });
    if (errTipos) throw errTipos;
    window.ssmaStState.tipos = tipos || [];

    // 3. Documentos lançados (com filtro de filial)
    let qDocs = window.supabaseClient
        .from('ssma_colaborador_documentos')
        .select('*')
        .order('data_vencimento', { ascending: true });

    if (typeof window.aplicarFiltroFilial === 'function') {
        qDocs = window.aplicarFiltroFilial(qDocs);
    }
    const { data: docs, error: errDocs } = await qDocs;
    if (errDocs) throw errDocs;
    window.ssmaStState.documentos = docs || [];
};

window.preencherSelectsSaudeTreinamentos = function() {
    const { colaboradores, tipos } = window.ssmaStState;

    // Filtro de tipos na barra superior
    const selFiltroTipo = document.getElementById('filtroStTipo');
    if (selFiltroTipo) {
        const valorAtual = selFiltroTipo.value;
        selFiltroTipo.innerHTML = '<option value="">Todos os Tipos</option>' +
            tipos.map(t => `<option value="${t.id}">${t.codigo} - ${t.nome}</option>`).join('');
        selFiltroTipo.value = valorAtual;
    }

    // Select de colaborador no modal
    const selColab = document.getElementById('stDocColaborador');
    if (selColab) {
        const ordenados = [...colaboradores].sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
        selColab.innerHTML = '<option value="">Selecione o colaborador...</option>' +
            ordenados.map(c => `<option value="${c.id}">${c.nome} (${c.funcao || 'Sem função'})</option>`).join('');
    }

    // Select de tipo no modal
    const selTipo = document.getElementById('stDocTipo');
    if (selTipo) {
        selTipo.innerHTML = '<option value="">Selecione o tipo...</option>' +
            tipos.map(t => `<option value="${t.id}">${t.codigo} - ${t.nome} (${t.validade_meses}m)</option>`).join('');
    }
};

window.calcularStatusDocSSMA = function(doc, tipo) {
    if (doc.status_manual === 'DISPENSADO') {
        return { codigo: 'DISPENSADO', label: 'Dispensado', classe: 'neutral', dias: null };
    }
    if (doc.status_manual === 'EM_RENOVACAO') {
        return { codigo: 'EM_RENOVACAO', label: 'Em Renovação', classe: 'info', dias: null };
    }

    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const partes = (doc.data_vencimento || '').split('-');
    if (partes.length !== 3) {
        return { codigo: 'VENCIDO', label: 'Sem Data', classe: 'danger', dias: -999 };
    }

    const dtVenc = new Date(parseInt(partes[0]), parseInt(partes[1]) - 1, parseInt(partes[2]));
    const diffDias = Math.ceil((dtVenc - hoje) / (1000 * 60 * 60 * 24));
    const diasAlerta = tipo ? parseInt(tipo.dias_alerta || 30) : 30;

    if (diffDias < 0) {
        return { codigo: 'VENCIDO', label: 'Vencido', classe: 'danger', dias: diffDias };
    }
    if (diffDias <= diasAlerta) {
        return { codigo: 'VENCENDO', label: 'Vencendo', classe: 'warn', dias: diffDias };
    }
    return { codigo: 'EM_DIA', label: 'Em Dia', classe: 'ok', dias: diffDias };
};

window.formatarDataBR_SSMA = function(isoDate) {
    if (!isoDate) return '-';
    const p = isoDate.split('T')[0].split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : isoDate;
};

window.aplicarFiltrosSaudeTreinamentos = function() {
    const busca = (document.getElementById('filtroStBusca')?.value || '').toLowerCase().trim();
    const categoria = document.getElementById('filtroStCategoria')?.value || '';
    const tipoId = document.getElementById('filtroStTipo')?.value || '';
    const statusFiltro = document.getElementById('filtroStStatus')?.value || '';

    const { colaboradores, tipos, documentos } = window.ssmaStState;

    const mapColab = {};
    colaboradores.forEach(c => { mapColab[String(c.id)] = c; });

    const mapTipo = {};
    tipos.forEach(t => { mapTipo[String(t.id)] = t; });

    // Enriquecer documentos
    const docsEnriquecidos = documentos.map(d => {
        const colab = mapColab[String(d.colaborador_id)] || { nome: 'Colaborador não localizado', cpf: '-', funcao: '-' };
        const tipo = mapTipo[String(d.tipo_documento_id)] || { codigo: 'DOC', nome: 'Tipo removido', categoria: '-', dias_alerta: 30, obrigatorio_bloqueio: false };
        const st = window.calcularStatusDocSSMA(d, tipo);
        return { ...d, colab, tipo, st };
    });

    // Calcular Prontidão por Colaborador
    const prontidao = colaboradores.map(c => {
        const meusDocs = docsEnriquecidos.filter(d => String(d.colaborador_id) === String(c.id));
        const vencidos = meusDocs.filter(d => d.st.codigo === 'VENCIDO');
        const vencendo = meusDocs.filter(d => d.st.codigo === 'VENCENDO');
        const emDia = meusDocs.filter(d => d.st.codigo === 'EM_DIA');
        const temBloqueio = vencidos.some(d => d.tipo.obrigatorio_bloqueio !== false);

        let selo = { codigo: 'EM_DIA', label: 'APTO', classe: 'ok' };
        if (vencidos.length > 0 && temBloqueio) {
            selo = { codigo: 'VENCIDO', label: 'INAPTO', classe: 'danger' };
        } else if (vencidos.length > 0 || vencendo.length > 0) {
            selo = { codigo: 'VENCENDO', label: 'ATENÇÃO', classe: 'warn' };
        }

        return {
            colab: c,
            emDia: emDia.length,
            vencendo: vencendo.length,
            vencidos: vencidos.length,
            total: meusDocs.length,
            selo
        };
    });

    window.ssmaStState.prontidaoLista = prontidao;

    // Atualizar KPIs Globais
    const totalAptos = prontidao.filter(p => p.selo.codigo === 'EM_DIA').length;
    const totalVencendoDocs = docsEnriquecidos.filter(d => d.st.codigo === 'VENCENDO').length;
    const totalVencidosDocs = docsEnriquecidos.filter(d => d.st.codigo === 'VENCIDO').length;

    const elTotalColabs = document.getElementById('kpiStTotalColabs');
    const elAptos = document.getElementById('kpiStAptos');
    const elVencendo = document.getElementById('kpiStVencendo');
    const elVencidos = document.getElementById('kpiStVencidos');
    const elTotalDocs = document.getElementById('kpiStTotalDocs');

    if (elTotalColabs) elTotalColabs.innerText = colaboradores.length;
    if (elAptos) elAptos.innerText = totalAptos;
    if (elVencendo) elVencendo.innerText = totalVencendoDocs;
    if (elVencidos) elVencidos.innerText = totalVencidosDocs;
    if (elTotalDocs) elTotalDocs.innerText = docsEnriquecidos.length;

    // Filtrar Documentos (Aba 1)
    const filtrados = docsEnriquecidos.filter(d => {
        if (busca) {
            const texto = `${d.colab.nome} ${d.colab.cpf || ''} ${d.colab.funcao || ''} ${d.tipo.codigo} ${d.tipo.nome}`.toLowerCase();
            if (!texto.includes(busca)) return false;
        }
        if (categoria && d.tipo.categoria !== categoria) return false;
        if (tipoId && String(d.tipo_documento_id) !== String(tipoId)) return false;
        if (statusFiltro && d.st.codigo !== statusFiltro) return false;
        return true;
    });
    window.ssmaStState.docsFiltrados = filtrados;

    // Filtrar Prontidão (Aba 2)
    const prontidaoFiltrada = prontidao.filter(p => {
        if (busca) {
            const texto = `${p.colab.nome} ${p.colab.cpf || ''} ${p.colab.funcao || ''}`.toLowerCase();
            if (!texto.includes(busca)) return false;
        }
        if (statusFiltro && p.selo.codigo !== statusFiltro) return false;
        return true;
    });

    window.renderizarTabelaDocsSSMA(filtrados);
    window.renderizarTabelaProntidaoSSMA(prontidaoFiltrada);
    window.renderizarTabelaCatalogoSSMA();
};

window.renderizarTabelaDocsSSMA = function(lista) {
    const tbody = document.getElementById('tbodyStDocs');
    if (!tbody) return;

    if (!lista || lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:30px; color:#94a3b8;">Nenhum documento encontrado com os filtros aplicados.</td></tr>';
        return;
    }

    tbody.innerHTML = lista.map(d => {
        let prazoHtml = '<span style="color:#94a3b8;">-</span>';
        if (d.st.dias !== null) {
            if (d.st.dias < 0) {
                prazoHtml = `<span style="color:#ef4444; font-weight:700;">Vencido há ${Math.abs(d.st.dias)}d</span>`;
            } else if (d.st.dias === 0) {
                prazoHtml = `<span style="color:#f59e0b; font-weight:700;">Vence hoje</span>`;
            } else {
                prazoHtml = `<span style="color:${d.st.classe === 'warn' ? '#f59e0b' : '#10b981'}; font-weight:600;">${d.st.dias} dias</span>`;
            }
        }

        const btnAnexo = d.arquivo_url
            ? `<a href="${d.arquivo_url}" target="_blank" class="btn-icon-st" title="Abrir Certificado"><i class="fas fa-paperclip"></i></a>`
            : '';

        return `
            <tr>
                <td style="font-weight:700; color:#fff;">${d.colab.nome}</td>
                <td style="color:#94a3b8; font-size:0.82rem;">${d.colab.funcao || '-'}</td>
                <td>
                    <strong style="color:#60a5fa;">${d.tipo.codigo}</strong>
                    <div style="font-size:0.78rem; color:#94a3b8;">${d.tipo.nome}</div>
                </td>
                <td>${window.formatarDataBR_SSMA(d.data_realizacao)}</td>
                <td style="font-weight:700;">${window.formatarDataBR_SSMA(d.data_vencimento)}</td>
                <td style="text-align:center;">${prazoHtml}</td>
                <td style="text-align:center;"><span class="st-badge ${d.st.classe}">${d.st.label}</span></td>
                <td style="text-align:right; white-space:nowrap;">
                    <div style="display:inline-flex; gap:6px;">
                        ${btnAnexo}
                        <button class="btn-icon-st" title="Editar" onclick="window.abrirModalLancamentoDocSSMA(${d.id})"><i class="fas fa-edit"></i></button>
                        <button class="btn-icon-st del" title="Excluir" onclick="window.excluirLancamentoDocSSMA(${d.id})"><i class="fas fa-trash"></i></button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
};

window.renderizarTabelaProntidaoSSMA = function(lista) {
    const tbody = document.getElementById('tbodyStProntidao');
    if (!tbody) return;

    if (!lista || lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:30px; color:#94a3b8;">Nenhum colaborador encontrado.</td></tr>';
        return;
    }

    // Ordena Inaptos primeiro, depois Atenção, depois Aptos
    const ordem = { 'VENCIDO': 1, 'VENCENDO': 2, 'EM_DIA': 3 };
    const ordenada = [...lista].sort((a, b) => (ordem[a.selo.codigo] || 9) - (ordem[b.selo.codigo] || 9));

    tbody.innerHTML = ordenada.map(p => `
        <tr>
            <td style="color:#60a5fa; font-weight:600; font-size:0.82rem;">${p.colab.cpf || '-'}</td>
            <td style="font-weight:700; color:#fff;">${p.colab.nome}</td>
            <td style="color:#94a3b8; font-size:0.85rem;">${p.colab.funcao || '-'}</td>
            <td style="text-align:center; font-weight:700; color:#10b981;">${p.emDia}</td>
            <td style="text-align:center; font-weight:700; color:#f59e0b;">${p.vencendo}</td>
            <td style="text-align:center; font-weight:700; color:#ef4444;">${p.vencidos}</td>
            <td style="text-align:center;"><span class="st-badge ${p.selo.classe}">${p.selo.label}</span></td>
            <td style="text-align:right;">
                <button class="btn-st btn-st-green" style="padding:6px 12px; font-size:0.78rem;" onclick="window.abrirModalLancamentoDocSSMA(null, '${p.colab.id}')">
                    <i class="fas fa-plus"></i> Lançar Doc
                </button>
            </td>
        </tr>
    `).join('');
};

window.renderizarTabelaCatalogoSSMA = function() {
    const tbody = document.getElementById('tbodyStCatalogo');
    if (!tbody) return;

    const tipos = window.ssmaStState.tipos || [];
    if (tipos.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:30px; color:#94a3b8;">Nenhum tipo cadastrado.</td></tr>';
        return;
    }

    tbody.innerHTML = tipos.map(t => `
        <tr>
            <td style="font-weight:800; color:#60a5fa;">${t.codigo}</td>
            <td style="font-weight:600; color:#fff;">${t.nome}</td>
            <td><span class="st-badge info">${t.categoria}</span></td>
            <td style="text-align:center; font-weight:700;">${t.validade_meses} meses</td>
            <td style="text-align:center;">${t.dias_alerta} dias</td>
            <td style="text-align:center;">
                ${t.obrigatorio_bloqueio
                    ? '<span class="st-badge danger">Sim (Bloqueia)</span>'
                    : '<span class="st-badge neutral">Não</span>'}
            </td>
            <td style="text-align:right; white-space:nowrap;">
                <div style="display:inline-flex; gap:6px;">
                    <button class="btn-icon-st" title="Editar" onclick="window.abrirModalTipoDocSSMA(${t.id})"><i class="fas fa-edit"></i></button>
                    <button class="btn-icon-st del" title="Desativar" onclick="window.desativarTipoDocSSMA(${t.id})"><i class="fas fa-trash"></i></button>
                </div>
            </td>
        </tr>
    `).join('');
};

window.alternarAbaSaudeTreinamentos = function(aba) {
    window.ssmaStState.abaAtual = aba;

    document.getElementById('abaStDocs').style.display = aba === 'docs' ? 'block' : 'none';
    document.getElementById('abaStProntidao').style.display = aba === 'prontidao' ? 'block' : 'none';
    document.getElementById('abaStCatalogo').style.display = aba === 'catalogo' ? 'block' : 'none';
    document.getElementById('barraFiltrosST').style.display = aba === 'catalogo' ? 'none' : 'flex';

    document.getElementById('tabBtnDocs').classList.toggle('active', aba === 'docs');
    document.getElementById('tabBtnProntidao').classList.toggle('active', aba === 'prontidao');
    document.getElementById('tabBtnCatalogo').classList.toggle('active', aba === 'catalogo');
};

// ==================== MODAL 1: LANÇAR / EDITAR DOCUMENTO ====================

window.abrirModalLancamentoDocSSMA = function(docId = null, preColabId = null) {
    const form = document.getElementById('formLancamentoDocSSMA');
    if (form) form.reset();
    document.getElementById('stDocId').value = '';

    const titulo = document.getElementById('tituloModalLancamentoDoc');

    if (docId) {
        const doc = window.ssmaStState.documentos.find(d => d.id == docId);
        if (doc) {
            titulo.innerHTML = '<i class="fas fa-edit" style="color:#3b82f6;"></i> Editar Exame / Treinamento';
            document.getElementById('stDocId').value = doc.id;
            document.getElementById('stDocColaborador').value = String(doc.colaborador_id);
            document.getElementById('stDocTipo').value = String(doc.tipo_documento_id);
            document.getElementById('stDocDataRealizacao').value = doc.data_realizacao || '';
            document.getElementById('stDocDataVencimento').value = doc.data_vencimento || '';
            document.getElementById('stDocNumero').value = doc.numero_documento || '';
            document.getElementById('stDocEntidade').value = doc.entidade_emissora || '';
            document.getElementById('stDocCargaHoraria').value = doc.carga_horaria || '';
            document.getElementById('stDocStatusManual').value = doc.status_manual || '';
            document.getElementById('stDocArquivoUrl').value = doc.arquivo_url || '';
            document.getElementById('stDocObs').value = doc.observacoes || '';
        }
    } else {
        titulo.innerHTML = '<i class="fas fa-file-medical" style="color:#10b981;"></i> Lançar Exame / Treinamento';
        if (preColabId) {
            document.getElementById('stDocColaborador').value = String(preColabId);
        }
        const hoje = new Date().toISOString().split('T')[0];
        document.getElementById('stDocDataRealizacao').value = hoje;
    }

    document.getElementById('modalLancamentoDocSSMA').style.display = 'flex';
};

window.fecharModalLancamentoDocSSMA = function() {
    document.getElementById('modalLancamentoDocSSMA').style.display = 'none';
};

window.calcularVencimentoAutomaticoSSMA = function() {
    const tipoId = document.getElementById('stDocTipo').value;
    const dataReal = document.getElementById('stDocDataRealizacao').value;
    if (!tipoId || !dataReal) return;

    const tipo = window.ssmaStState.tipos.find(t => String(t.id) === String(tipoId));
    if (!tipo || !tipo.validade_meses) return;

    const partes = dataReal.split('-');
    const dt = new Date(parseInt(partes[0]), parseInt(partes[1]) - 1, parseInt(partes[2]));
    dt.setMonth(dt.getMonth() + parseInt(tipo.validade_meses));

    const ano = dt.getFullYear();
    const mes = String(dt.getMonth() + 1).padStart(2, '0');
    const dia = String(dt.getDate()).padStart(2, '0');
    document.getElementById('stDocDataVencimento').value = `${ano}-${mes}-${dia}`;
};

window.salvarLancamentoDocSSMA = async function(event) {
    event.preventDefault();

    const id = document.getElementById('stDocId').value;
    const colaboradorId = document.getElementById('stDocColaborador').value;
    const colabObj = window.ssmaStState.colaboradores.find(c => String(c.id) === String(colaboradorId));

    let filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
        ? parseInt(window.currentUser.filial_id)
        : (colabObj && colabObj.filial_id ? parseInt(colabObj.filial_id) : 1);

    const payload = {
        filial_id: filialId,
        colaborador_id: String(colaboradorId),
        tipo_documento_id: parseInt(document.getElementById('stDocTipo').value),
        data_realizacao: document.getElementById('stDocDataRealizacao').value,
        data_vencimento: document.getElementById('stDocDataVencimento').value,
        numero_documento: document.getElementById('stDocNumero').value.trim() || null,
        entidade_emissora: document.getElementById('stDocEntidade').value.trim() || null,
        carga_horaria: document.getElementById('stDocCargaHoraria').value ? parseInt(document.getElementById('stDocCargaHoraria').value) : null,
        status_manual: document.getElementById('stDocStatusManual').value || null,
        arquivo_url: document.getElementById('stDocArquivoUrl').value.trim() || null,
        observacoes: document.getElementById('stDocObs').value.trim() || null,
        criado_por: (window.currentUser && window.currentUser.username) ? window.currentUser.username : 'Sistema',
        updated_at: new Date().toISOString()
    };

    try {
        let error;
        if (id) {
            ({ error } = await window.supabaseClient.from('ssma_colaborador_documentos').update(payload).eq('id', id));
        } else {
            ({ error } = await window.supabaseClient.from('ssma_colaborador_documentos').insert([payload]));
        }
        if (error) throw error;

        window.fecharModalLancamentoDocSSMA();
        Swal.fire({ icon: 'success', title: 'Salvo!', text: 'Registro atualizado com sucesso.', background: '#1e293b', color: '#fff', timer: 1800, showConfirmButton: false });
        await window.initSSMASaudeTreinamentos();
    } catch (e) {
        console.error('Erro ao salvar documento SSMA:', e);
        Swal.fire({ icon: 'error', title: 'Erro ao Salvar', text: e.message || 'Verifique o console.', background: '#1e293b', color: '#fff' });
    }
};

window.excluirLancamentoDocSSMA = async function(id) {
    const res = await Swal.fire({
        title: 'Excluir Registro?',
        text: 'Esta ação não pode ser desfeita.',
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
        const { error } = await window.supabaseClient.from('ssma_colaborador_documentos').delete().eq('id', id);
        if (error) throw error;
        Swal.fire({ icon: 'success', title: 'Excluído!', background: '#1e293b', color: '#fff', timer: 1500, showConfirmButton: false });
        await window.initSSMASaudeTreinamentos();
    } catch (e) {
        console.error('Erro ao excluir documento SSMA:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: 'Não foi possível excluir o registro.', background: '#1e293b', color: '#fff' });
    }
};

// ==================== MODAL 2: CATÁLOGO DE TIPOS (NRs / EXAMES) ====================

window.abrirModalTipoDocSSMA = function(tipoId = null) {
    const form = document.getElementById('formTipoDocSSMA');
    if (form) form.reset();
    document.getElementById('stTipoId').value = '';
    document.getElementById('stTipoBloqueio').checked = true;

    const titulo = document.getElementById('tituloModalTipoDoc');

    if (tipoId) {
        const t = window.ssmaStState.tipos.find(x => x.id == tipoId);
        if (t) {
            titulo.innerHTML = '<i class="fas fa-edit" style="color:#3b82f6;"></i> Editar Tipo de Exame / NR';
            document.getElementById('stTipoId').value = t.id;
            document.getElementById('stTipoCodigo').value = t.codigo;
            document.getElementById('stTipoNome').value = t.nome;
            document.getElementById('stTipoCategoria').value = t.categoria;
            document.getElementById('stTipoValidade').value = t.validade_meses;
            document.getElementById('stTipoAlerta').value = t.dias_alerta;
            document.getElementById('stTipoBloqueio').checked = t.obrigatorio_bloqueio !== false;
        }
    } else {
        titulo.innerHTML = '<i class="fas fa-book-medical" style="color:#3b82f6;"></i> Novo Tipo de Exame / NR';
    }

    document.getElementById('modalTipoDocSSMA').style.display = 'flex';
};

window.fecharModalTipoDocSSMA = function() {
    document.getElementById('modalTipoDocSSMA').style.display = 'none';
};

window.salvarTipoDocSSMA = async function(event) {
    event.preventDefault();

    const id = document.getElementById('stTipoId').value;
    const payload = {
        codigo: document.getElementById('stTipoCodigo').value.trim().toUpperCase(),
        nome: document.getElementById('stTipoNome').value.trim(),
        categoria: document.getElementById('stTipoCategoria').value,
        validade_meses: parseInt(document.getElementById('stTipoValidade').value),
        dias_alerta: parseInt(document.getElementById('stTipoAlerta').value),
        obrigatorio_bloqueio: document.getElementById('stTipoBloqueio').checked,
        updated_at: new Date().toISOString()
    };

    try {
        let error;
        if (id) {
            ({ error } = await window.supabaseClient.from('ssma_tipos_documentos').update(payload).eq('id', id));
        } else {
            ({ error } = await window.supabaseClient.from('ssma_tipos_documentos').insert([payload]));
        }
        if (error) throw error;

        window.fecharModalTipoDocSSMA();
        Swal.fire({ icon: 'success', title: 'Tipo Salvo!', background: '#1e293b', color: '#fff', timer: 1600, showConfirmButton: false });
        await window.initSSMASaudeTreinamentos();
    } catch (e) {
        console.error('Erro ao salvar tipo SSMA:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: e.message || 'Falha ao salvar tipo.', background: '#1e293b', color: '#fff' });
    }
};

window.desativarTipoDocSSMA = async function(id) {
    const res = await Swal.fire({
        title: 'Desativar este tipo?',
        text: 'Ele deixará de aparecer para novos lançamentos.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        cancelButtonColor: '#475569',
        confirmButtonText: 'Sim, desativar',
        cancelButtonText: 'Cancelar',
        background: '#1e293b',
        color: '#fff'
    });
    if (!res.isConfirmed) return;

    try {
        const { error } = await window.supabaseClient.from('ssma_tipos_documentos').update({ ativo: false }).eq('id', id);
        if (error) throw error;
        await window.initSSMASaudeTreinamentos();
    } catch (e) {
        console.error('Erro ao desativar tipo:', e);
    }
};

// ==================== EXPORTAÇÃO EXCEL & WHATSAPP ====================

window.exportarExcelSaudeTreinamentos = function() {
    const docs = window.ssmaStState.docsFiltrados || [];
    const pront = window.ssmaStState.prontidaoLista || [];

    if (docs.length === 0 && pront.length === 0) {
        return Swal.fire({ icon: 'info', title: 'Sem Dados', text: 'Não há registros para exportar.', background: '#1e293b', color: '#fff' });
    }

    const dadosDocs = docs.map(d => ({
        'Colaborador': d.colab.nome,
        'CPF': d.colab.cpf || '-',
        'Função': d.colab.funcao || '-',
        'Código': d.tipo.codigo,
        'Documento / Treinamento': d.tipo.nome,
        'Categoria': d.tipo.categoria,
        'Realização': window.formatarDataBR_SSMA(d.data_realizacao),
        'Vencimento': window.formatarDataBR_SSMA(d.data_vencimento),
        'Dias Restantes': d.st.dias !== null ? d.st.dias : '-',
        'Situação': d.st.label,
        'Nº Documento': d.numero_documento || '-',
        'Entidade': d.entidade_emissora || '-'
    }));

    const dadosProntidao = pront.map(p => ({
        'CPF': p.colab.cpf || '-',
        'Colaborador': p.colab.nome,
        'Função': p.colab.funcao || '-',
        'Docs Em Dia': p.emDia,
        'Docs Vencendo': p.vencendo,
        'Docs Vencidos': p.vencidos,
        'Selo SSMA': p.selo.label
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dadosDocs), 'Documentos_SSMA');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dadosProntidao), 'Prontidao_Colaboradores');
    XLSX.writeFile(wb, `SSMA_Saude_Treinamentos_${new Date().toISOString().split('T')[0]}.xlsx`);
};

window.copiarResumoWhatsAppSSMA = function() {
    const docs = window.ssmaStState.docsFiltrados || [];
    const vencidos = docs.filter(d => d.st.codigo === 'VENCIDO');
    const vencendo = docs.filter(d => d.st.codigo === 'VENCENDO');

    let msg = `*RESUMO SSMA - SAÚDE E TREINAMENTOS*\n`;
    msg += `Data: ${new Date().toLocaleDateString('pt-BR')}\n\n`;

    msg += `*VENCIDOS (${vencidos.length}):*\n`;
    if (vencidos.length === 0) {
        msg += `- Nenhum documento vencido.\n`;
    } else {
        vencidos.slice(0, 15).forEach(d => {
            msg += `- ${d.colab.nome} | *${d.tipo.codigo}* (Venc: ${window.formatarDataBR_SSMA(d.data_vencimento)})\n`;
        });
        if (vencidos.length > 15) msg += `... e mais ${vencidos.length - 15} vencidos.\n`;
    }

    msg += `\n*VENCENDO EM BREVE (${vencendo.length}):*\n`;
    if (vencendo.length === 0) {
        msg += `- Nenhum documento em alerta.\n`;
    } else {
        vencendo.slice(0, 15).forEach(d => {
            msg += `- ${d.colab.nome} | *${d.tipo.codigo}* (${d.st.dias}d - ${window.formatarDataBR_SSMA(d.data_vencimento)})\n`;
        });
        if (vencendo.length > 15) msg += `... e mais ${vencendo.length - 15} em alerta.\n`;
    }

    navigator.clipboard.writeText(msg).then(() => {
        Swal.fire({
            icon: 'success',
            title: 'Copiado para o WhatsApp!',
            text: 'Cole diretamente no grupo dos gestores.',
            background: '#1e293b',
            color: '#fff',
            timer: 2000,
            showConfirmButton: false
        });
    }).catch(() => {
        Swal.fire({ icon: 'error', title: 'Erro', text: 'Não foi possível copiar automaticamente.', background: '#1e293b', color: '#fff' });
    });
};