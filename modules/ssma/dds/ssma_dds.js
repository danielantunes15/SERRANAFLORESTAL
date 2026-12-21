// ==================== modules/ssma/dds/ssma_dds.js ====================

window.ssmaDdsState = {
    registros: [],
    participantes: [],
    filtrados: [],
    colaboradores: [],
    canvasDesenhado: false,
    fotosExistentes: [],      // [{ url, path }] já salvas no registro em edição
    fotosPendentes: [],       // [{ blob, previewUrl, sizeKb }] aguardando upload
    fotosParaRemover: []      // [path] para apagar do Storage ao salvar
};

const SSMA_BUCKET_FOTOS = 'ssma_fotos';
const SSMA_MAX_FOTOS = 4;

window.initSSMADDS = async function() {
    const tbody = document.getElementById('tbodyDDS');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:30px;"><i class="fas fa-spinner fa-spin"></i> Carregando Visitas, DDS e Campanhas...</td></tr>';
    }

    try {
        await window.carregarDadosDDS();
        window.aplicarFiltrosDDS();
    } catch (e) {
        console.error('[SSMA DDS] Erro ao inicializar:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: 'Falha ao carregar registros de campo e campanhas.', background: '#1e293b', color: '#fff' });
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

window.getLabelTipoDDS = function(tipo) {
    const mapa = {
        VISITA_CAMPO: { texto: 'Visita de Campo', icone: 'fa-walking', classe: 'visita_campo' },
        CAMPANHA: { texto: 'Campanha', icone: 'fa-bullhorn', classe: 'campanha' },
        DDS: { texto: 'DDS', icone: 'fa-comments', classe: 'dds' },
        BLITZ: { texto: 'Blitz Educativa', icone: 'fa-traffic-light', classe: 'blitz' }
    };
    return mapa[tipo] || mapa.DDS;
};

window.aplicarFiltrosDDS = function() {
    const busca = (document.getElementById('filtroDdsBusca')?.value || '').toLowerCase().trim();
    const tipo = document.getElementById('filtroDdsTipo')?.value || '';
    const categoria = document.getElementById('filtroDdsCategoria')?.value || '';
    const turno = document.getElementById('filtroDdsTurno')?.value || '';

    const filtrados = (window.ssmaDdsState.registros || []).filter(r => {
        const tipoReg = r.tipo_registro || 'DDS';
        if (busca) {
            const txt = `${r.tema || ''} ${r.local_frente || ''} ${r.instrutor || ''} ${r.conteudo_resumo || ''}`.toLowerCase();
            if (!txt.includes(busca)) return false;
        }
        if (tipo && tipoReg !== tipo) return false;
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

    const totalAcoes = lista.length;
    const totalPart = partsFiltrados.length;
    const totalVisitasCampanhas = lista.filter(r => ['VISITA_CAMPO', 'CAMPANHA', 'BLITZ'].includes(r.tipo_registro)).length;

    const mesAtual = new Date().toISOString().slice(0, 7);
    const ddsMes = (window.ssmaDdsState.registros || []).filter(r => (r.data_dds || '').startsWith(mesAtual)).length;

    document.getElementById('kpiDdsTotal').innerText = totalAcoes;
    document.getElementById('kpiDdsParticipantes').innerText = totalPart;
    document.getElementById('kpiDdsVisitasCampanhas').innerText = totalVisitasCampanhas;
    document.getElementById('kpiDdsMes').innerText = ddsMes;
};

window.renderizarTabelaDDS = function(lista) {
    const tbody = document.getElementById('tbodyDDS');
    if (!tbody) return;

    if (!lista || lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:30px; color:#94a3b8;">Nenhuma visita, DDS ou campanha registrada.</td></tr>';
        return;
    }

    const fmtData = (d) => d ? d.split('T')[0].split('-').reverse().join('/') : '-';

    tbody.innerHTML = lista.map(r => {
        const qtdPart = (window.ssmaDdsState.participantes || []).filter(p => p.dds_id === r.id).length;
        const fotos = Array.isArray(r.fotos_urls) ? r.fotos_urls : [];
        const catClass = (r.categoria || 'SEGURANCA').toLowerCase();
        const tipoInfo = window.getLabelTipoDDS(r.tipo_registro || 'DDS');
        const resumoCurto = r.conteudo_resumo
            ? (r.conteudo_resumo.length > 75 ? r.conteudo_resumo.slice(0, 75) + '...' : r.conteudo_resumo)
            : `Duração: ${r.duracao_minutos || 10} min`;

        return `
            <tr>
                <td style="white-space:nowrap;">
                    <strong style="color:#fff;">${fmtData(r.data_dds)}</strong>
                    <div style="font-size:0.75rem; color:#94a3b8;">${r.turno} ${r.hora_inicio ? '• ' + r.hora_inicio.slice(0, 5) : ''}</div>
                </td>
                <td>
                    <div><span class="dds-tipo-pill ${tipoInfo.classe}"><i class="fas ${tipoInfo.icone}"></i> ${tipoInfo.texto}</span></div>
                    <div style="font-weight:700; color:#fff;">${r.tema}</div>
                    <div style="font-size:0.76rem; color:#94a3b8; margin-top:2px;">${resumoCurto}</div>
                </td>
                <td><span class="dds-badge ${catClass}">${(r.categoria || '').replace('_', ' ')}</span></td>
                <td style="color:#cbd5e1;">${r.local_frente}</td>
                <td style="color:#cbd5e1; font-weight:600;">${r.instrutor}</td>
                <td style="text-align:center;">
                    ${fotos.length > 0
                        ? `<button class="btn-dds btn-dds-blue" style="padding:5px 10px; font-size:0.76rem;" onclick="window.abrirModalGaleriaDDS(${r.id})"><i class="fas fa-camera"></i> ${fotos.length}</button>`
                        : '<span style="color:#64748b; font-size:0.76rem;">—</span>'}
                </td>
                <td style="text-align:center;">
                    <button class="btn-dds btn-dds-green" style="padding:5px 12px; font-size:0.78rem;" onclick="window.abrirModalPresencaDDS(${r.id})">
                        <i class="fas fa-users"></i> ${qtdPart}
                    </button>
                </td>
                <td style="text-align:right; white-space:nowrap;">
                    <div style="display:inline-flex; gap:6px;">
                        <button class="btn-icon-dds print" title="Imprimir Relatório / Ata" onclick="window.imprimirAtaDDS(${r.id})"><i class="fas fa-print"></i></button>
                        <button class="btn-icon-dds" title="Editar" onclick="window.abrirModalDDS(${r.id})"><i class="fas fa-edit"></i></button>
                        <button class="btn-icon-dds del" title="Excluir" onclick="window.excluirDDS(${r.id})"><i class="fas fa-trash"></i></button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
};

// ==================== COMPRESSÃO E UPLOAD DE FOTOS ====================

window.comprimirImagemDDS = function(file, maxDim = 1024, quality = 0.72) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
        reader.onload = (ev) => {
            const img = new Image();
            img.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
            img.onload = () => {
                let { width, height } = img;
                if (width > maxDim || height > maxDim) {
                    if (width > height) {
                        height = Math.round((height * maxDim) / width);
                        width = maxDim;
                    } else {
                        width = Math.round((width * maxDim) / height);
                        height = maxDim;
                    }
                }
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);

                canvas.toBlob((blob) => {
                    if (!blob) return reject(new Error('Falha ao comprimir imagem.'));
                    resolve({
                        blob,
                        previewUrl: URL.createObjectURL(blob),
                        sizeKb: Math.max(1, Math.round(blob.size / 1024))
                    });
                }, 'image/jpeg', quality);
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    });
};

window.processarFotosSelecionadasDDS = async function(input) {
    const files = Array.from(input.files || []);
    if (files.length === 0) return;

    const totalAtual = window.ssmaDdsState.fotosExistentes.length + window.ssmaDdsState.fotosPendentes.length;
    const vagas = SSMA_MAX_FOTOS - totalAtual;

    if (vagas <= 0) {
        Swal.fire({ icon: 'warning', title: 'Limite atingido', text: `Você pode anexar no máximo ${SSMA_MAX_FOTOS} fotos por registro.`, background: '#1e293b', color: '#fff' });
        input.value = '';
        return;
    }

    const selecionadas = files.slice(0, vagas);
    for (const file of selecionadas) {
        try {
            const comprimida = await window.comprimirImagemDDS(file, 1024, 0.72);
            window.ssmaDdsState.fotosPendentes.push(comprimida);
        } catch (e) {
            console.error('Erro ao comprimir foto:', e);
        }
    }

    input.value = '';
    window.renderizarPreviewFotosDDS();
};

window.renderizarPreviewFotosDDS = function() {
    const container = document.getElementById('previewFotosDDS');
    if (!container) return;

    const existentesHtml = window.ssmaDdsState.fotosExistentes.map((f, idx) => `
        <div class="dds-foto-card">
            <img src="${f.url}" alt="Foto salva" onclick="window.open('${f.url}', '_blank')">
            <button type="button" class="dds-foto-del" title="Remover foto" onclick="window.removerFotoExistenteDDS(${idx})"><i class="fas fa-times"></i></button>
            <span class="dds-foto-badge-size">Salva</span>
        </div>
    `).join('');

    const pendentesHtml = window.ssmaDdsState.fotosPendentes.map((f, idx) => `
        <div class="dds-foto-card">
            <img src="${f.previewUrl}" alt="Nova foto">
            <button type="button" class="dds-foto-del" title="Remover foto" onclick="window.removerFotoPendenteDDS(${idx})"><i class="fas fa-times"></i></button>
            <span class="dds-foto-badge-size">${f.sizeKb} KB</span>
        </div>
    `).join('');

    container.innerHTML = existentesHtml + pendentesHtml || '<div style="grid-column:1/-1; font-size:0.78rem; color:#64748b; text-align:center; padding:8px;">Nenhuma foto anexada.</div>';
};

window.removerFotoExistenteDDS = function(idx) {
    const removida = window.ssmaDdsState.fotosExistentes.splice(idx, 1)[0];
    if (removida && removida.path) {
        window.ssmaDdsState.fotosParaRemover.push(removida.path);
    }
    window.renderizarPreviewFotosDDS();
};

window.removerFotoPendenteDDS = function(idx) {
    const removida = window.ssmaDdsState.fotosPendentes.splice(idx, 1)[0];
    if (removida && removida.previewUrl) {
        URL.revokeObjectURL(removida.previewUrl);
    }
    window.renderizarPreviewFotosDDS();
};

window.abrirModalGaleriaDDS = function(id) {
    const reg = window.ssmaDdsState.registros.find(x => x.id == id);
    if (!reg) return;
    const fotos = Array.isArray(reg.fotos_urls) ? reg.fotos_urls : [];

    document.getElementById('tituloModalGaleriaDDS').innerHTML = `<i class="fas fa-images" style="color:#38bdf8;"></i> Fotos: ${reg.tema}`;
    document.getElementById('conteudoGaleriaDDS').innerHTML = fotos.map((f, i) => {
        const url = typeof f === 'string' ? f : f.url;
        return `
            <div style="background:#1e293b; border:1px solid #334155; border-radius:10px; overflow:hidden;">
                <a href="${url}" target="_blank" rel="noopener">
                    <img src="${url}" style="width:100%; height:220px; object-fit:cover; display:block;" alt="Foto ${i + 1}">
                </a>
                <div style="padding:8px 10px; display:flex; justify-content:space-between; align-items:center; font-size:0.76rem; color:#94a3b8;">
                    <span>Registro #${i + 1}</span>
                    <a href="${url}" target="_blank" style="color:#38bdf8; text-decoration:none;"><i class="fas fa-external-link-alt"></i> Abrir original</a>
                </div>
            </div>
        `;
    }).join('');

    document.getElementById('modalGaleriaDDS').style.display = 'flex';
};

window.fecharModalGaleriaDDS = function() {
    document.getElementById('modalGaleriaDDS').style.display = 'none';
};

// ==================== MODAL 1: CADASTRO ====================

window.abrirModalDDS = function(id = null) {
    const form = document.getElementById('formCadastroDDS');
    if (form) form.reset();
    document.getElementById('ddsId').value = '';

    window.ssmaDdsState.fotosExistentes = [];
    window.ssmaDdsState.fotosPendentes = [];
    window.ssmaDdsState.fotosParaRemover = [];

    const titulo = document.getElementById('tituloModalDDS');

    if (id) {
        const r = window.ssmaDdsState.registros.find(x => x.id == id);
        if (r) {
            titulo.innerHTML = '<i class="fas fa-edit" style="color:#3b82f6;"></i> Editar Registro de Campo / Campanha';
            document.getElementById('ddsId').value = r.id;
            document.getElementById('ddsTipoRegistro').value = r.tipo_registro || 'DDS';
            document.getElementById('ddsData').value = r.data_dds || '';
            document.getElementById('ddsHora').value = r.hora_inicio ? r.hora_inicio.slice(0, 5) : '';
            document.getElementById('ddsTurno').value = r.turno || 'DIA';
            document.getElementById('ddsTema').value = r.tema || '';
            document.getElementById('ddsCategoria').value = r.categoria || 'SEGURANCA';
            document.getElementById('ddsLocal').value = r.local_frente || '';
            document.getElementById('ddsInstrutor').value = r.instrutor || '';
            document.getElementById('ddsDuracao').value = r.duracao_minutos || 30;
            document.getElementById('ddsConteudo').value = r.conteudo_resumo || '';
            document.getElementById('ddsPontosPositivos').value = r.pontos_positivos || '';
            document.getElementById('ddsDesvios').value = r.desvios_observados || '';

            if (Array.isArray(r.fotos_urls)) {
                window.ssmaDdsState.fotosExistentes = r.fotos_urls.map(f => typeof f === 'string' ? { url: f, path: null } : f);
            }
        }
    } else {
        titulo.innerHTML = '<i class="fas fa-hard-hat" style="color:#10b981;"></i> Novo Registro de Campo / Campanha';
        document.getElementById('ddsTipoRegistro').value = 'VISITA_CAMPO';
        document.getElementById('ddsData').value = new Date().toISOString().split('T')[0];
        document.getElementById('ddsInstrutor').value = (window.currentUser && window.currentUser.username) ? window.currentUser.username : '';
    }

    window.renderizarPreviewFotosDDS();
    document.getElementById('modalCadastroDDS').style.display = 'flex';
};

window.fecharModalDDS = function() {
    document.getElementById('modalCadastroDDS').style.display = 'none';
};

window.salvarDDS = async function(event) {
    event.preventDefault();

    const btn = document.getElementById('btnSalvarDDS');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';
    }

    const id = document.getElementById('ddsId').value;
    const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
        ? parseInt(window.currentUser.filial_id)
        : 1;

    try {
        // 1. Remover fotos excluídas do Storage
        if (window.ssmaDdsState.fotosParaRemover.length > 0) {
            await window.supabaseClient.storage.from(SSMA_BUCKET_FOTOS).remove(window.ssmaDdsState.fotosParaRemover);
        }

        // 2. Upload das novas fotos comprimidas para o Storage
        const novasFotosSalvas = [];
        for (let i = 0; i < window.ssmaDdsState.fotosPendentes.length; i++) {
            const item = window.ssmaDdsState.fotosPendentes[i];
            const path = `filial_${filialId}/${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}.jpg`;

            const { error: upErr } = await window.supabaseClient.storage
                .from(SSMA_BUCKET_FOTOS)
                .upload(path, item.blob, { contentType: 'image/jpeg', upsert: false });

            if (upErr) throw upErr;

            const { data: pubData } = window.supabaseClient.storage.from(SSMA_BUCKET_FOTOS).getPublicUrl(path);
            novasFotosSalvas.push({ url: pubData.publicUrl, path });
        }

        const fotosFinais = [...window.ssmaDdsState.fotosExistentes, ...novasFotosSalvas];

        const payload = {
            filial_id: filialId,
            tipo_registro: document.getElementById('ddsTipoRegistro').value,
            data_dds: document.getElementById('ddsData').value,
            hora_inicio: document.getElementById('ddsHora').value || null,
            turno: document.getElementById('ddsTurno').value,
            tema: document.getElementById('ddsTema').value.trim(),
            categoria: document.getElementById('ddsCategoria').value,
            local_frente: document.getElementById('ddsLocal').value.trim(),
            instrutor: document.getElementById('ddsInstrutor').value.trim(),
            duracao_minutos: parseInt(document.getElementById('ddsDuracao').value || 30),
            conteudo_resumo: document.getElementById('ddsConteudo').value.trim() || null,
            pontos_positivos: document.getElementById('ddsPontosPositivos').value.trim() || null,
            desvios_observados: document.getElementById('ddsDesvios').value.trim() || null,
            fotos_urls: fotosFinais,
            registrado_por: (window.currentUser && window.currentUser.username) ? window.currentUser.username : 'Sistema',
            updated_at: new Date().toISOString()
        };

        let error;
        if (id) {
            ({ error } = await window.supabaseClient.from('ssma_dds_registros').update(payload).eq('id', id));
        } else {
            ({ error } = await window.supabaseClient.from('ssma_dds_registros').insert([payload]));
        }
        if (error) throw error;

        window.fecharModalDDS();
        Swal.fire({ icon: 'success', title: 'Registro Salvo!', background: '#1e293b', color: '#fff', timer: 1600, showConfirmButton: false });
        await window.initSSMADDS();
    } catch (e) {
        console.error('Erro ao salvar registro:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: e.message || 'Falha ao salvar registro.', background: '#1e293b', color: '#fff' });
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-save"></i> Salvar Registro';
        }
    }
};

window.excluirDDS = async function(id) {
    const reg = window.ssmaDdsState.registros.find(x => x.id == id);
    const res = await Swal.fire({
        title: 'Excluir Registro?',
        text: 'As fotos e a lista de presentes vinculadas também serão removidas.',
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
        if (reg && Array.isArray(reg.fotos_urls) && reg.fotos_urls.length > 0) {
            const paths = reg.fotos_urls.map(f => f.path).filter(Boolean);
            if (paths.length > 0) {
                await window.supabaseClient.storage.from(SSMA_BUCKET_FOTOS).remove(paths);
            }
        }
        const { error } = await window.supabaseClient.from('ssma_dds_registros').delete().eq('id', id);
        if (error) throw error;
        await window.initSSMADDS();
    } catch (e) {
        console.error('Erro ao excluir registro:', e);
    }
};

// ==================== MODAL 2: PRESENÇA RÁPIDA + ASSINATURA DIGITAL ====================

window.abrirModalPresencaDDS = function(ddsId) {
    const reg = window.ssmaDdsState.registros.find(x => x.id == ddsId);
    if (!reg) return;

    document.getElementById('presencaDdsId').value = ddsId;
    document.getElementById('tituloModalPresencaDDS').innerHTML = `<i class="fas fa-users" style="color:#10b981;"></i> Presentes: ${reg.tema}`;
    document.getElementById('buscaColabRapidaDDS').value = '';

    const colabs = [...(window.ssmaDdsState.colaboradores || [])].sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
    const sel = document.getElementById('presencaColabSelect');
    sel.innerHTML = '<option value="">Selecione o colaborador...</option>' +
        colabs.map(c => `<option value="${c.id}" data-nome="${c.nome}" data-funcao="${c.funcao || ''}">${c.nome} (${c.funcao || 'Sem função'})</option>`).join('');

    document.getElementById('modalPresencaDDS').style.display = 'flex';
    window.alternarAbaPresencaDDS('rapida');
    window.filtrarListaColabRapidaDDS();
    window.renderizarListaAssinadosDDS(ddsId);
};

window.fecharModalPresencaDDS = function() {
    document.getElementById('modalPresencaDDS').style.display = 'none';
};

window.alternarAbaPresencaDDS = function(aba) {
    const divRapida = document.getElementById('abaPresencaRapida');
    const divAssin = document.getElementById('abaPresencaAssinatura');
    const btnRapida = document.getElementById('tabBtnRapida');
    const btnAssin = document.getElementById('tabBtnAssinatura');

    if (aba === 'rapida') {
        divRapida.style.display = 'block';
        divAssin.style.display = 'none';
        btnRapida.classList.add('active');
        btnAssin.classList.remove('active');
    } else {
        divRapida.style.display = 'none';
        divAssin.style.display = 'block';
        btnRapida.classList.remove('active');
        btnAssin.classList.add('active');
        setTimeout(() => window.inicializarCanvasAssinaturaDDS(), 50);
    }
};

window.filtrarListaColabRapidaDDS = function() {
    const ddsId = parseInt(document.getElementById('presencaDdsId').value);
    const busca = (document.getElementById('buscaColabRapidaDDS')?.value || '').toLowerCase().trim();
    const jaPresentes = new Set(
        (window.ssmaDdsState.participantes || [])
            .filter(p => p.dds_id == ddsId)
            .map(p => String(p.colaborador_id))
    );

    const colabs = [...(window.ssmaDdsState.colaboradores || [])]
        .filter(c => !jaPresentes.has(String(c.id)))
        .filter(c => !busca || `${c.nome || ''} ${c.funcao || ''}`.toLowerCase().includes(busca))
        .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

    const container = document.getElementById('listaColabRapidaDDS');
    if (!container) return;

    if (colabs.length === 0) {
        container.innerHTML = '<div style="text-align:center; color:#94a3b8; padding:16px; font-size:0.82rem;">Nenhum colaborador disponível.</div>';
        return;
    }

    container.innerHTML = colabs.map(c => `
        <label class="quick-colab-item">
            <input type="checkbox" class="chk-colab-rapido" value="${c.id}" data-nome="${c.nome}" data-funcao="${c.funcao || ''}">
            <div>
                <div style="font-weight:700; color:#fff; font-size:0.84rem;">${c.nome}</div>
                <div style="font-size:0.72rem; color:#94a3b8;">${c.funcao || 'Sem função'}</div>
            </div>
        </label>
    `).join('');
};

window.salvarPresencaRapidaDDS = async function() {
    const ddsId = parseInt(document.getElementById('presencaDdsId').value);
    const checks = Array.from(document.querySelectorAll('.chk-colab-rapido:checked'));

    if (checks.length === 0) {
        return Swal.fire({ icon: 'warning', title: 'Selecione ao menos um colaborador', background: '#1e293b', color: '#fff' });
    }

    const filialId = (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
        ? parseInt(window.currentUser.filial_id)
        : 1;

    const payload = checks.map(chk => ({
        dds_id: ddsId,
        filial_id: filialId,
        colaborador_id: String(chk.value),
        colaborador_nome: chk.getAttribute('data-nome'),
        colaborador_funcao: chk.getAttribute('data-funcao') || null,
        assinatura_base64: null
    }));

    try {
        const { error } = await window.supabaseClient.from('ssma_dds_participantes').insert(payload);
        if (error) throw error;

        await window.carregarDadosDDS();
        window.aplicarFiltrosDDS();
        window.filtrarListaColabRapidaDDS();
        window.renderizarListaAssinadosDDS(ddsId);

        const Toast = Swal.mixin({ toast: true, position: 'top-end', showConfirmButton: false, timer: 1800 });
        Toast.fire({ icon: 'success', title: `${payload.length} colaborador(es) adicionado(s)!`, background: '#1e293b', color: '#fff' });
    } catch (e) {
        console.error('Erro ao salvar presença rápida:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: e.message || 'Falha ao salvar presenças.', background: '#1e293b', color: '#fff' });
    }
};

window.inicializarCanvasAssinaturaDDS = function() {
    const canvas = document.getElementById('canvasAssinaturaDDS');
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width || 450;
    canvas.height = 180;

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
        window.filtrarListaColabRapidaDDS();
        window.renderizarListaAssinadosDDS(ddsId);

        const Toast = Swal.mixin({ toast: true, position: 'top-end', showConfirmButton: false, timer: 1800 });
        Toast.fire({ icon: 'success', title: `Presença confirmada: ${nome}`, background: '#1e293b', color: '#fff' });
    } catch (e) {
        console.error('Erro ao registrar assinatura:', e);
        Swal.fire({ icon: 'error', title: 'Erro', text: e.message || 'Falha ao salvar assinatura.', background: '#1e293b', color: '#fff' });
    }
};

window.renderizarListaAssinadosDDS = function(ddsId) {
    const container = document.getElementById('listaAssinadosDDS');
    const lista = (window.ssmaDdsState.participantes || []).filter(p => p.dds_id == ddsId);
    document.getElementById('qtdAssinadosModal').innerText = lista.length;

    if (lista.length === 0) {
        container.innerHTML = '<div style="text-align:center; color:#94a3b8; padding:20px;">Nenhum colaborador registrado ainda.</div>';
        return;
    }

    container.innerHTML = lista.map(p => `
        <div class="assinado-item">
            <div>
                <div style="font-weight:700; color:#fff; font-size:0.86rem;">${p.colaborador_nome}</div>
                <div style="font-size:0.74rem; color:#94a3b8;">${p.colaborador_funcao || '-'}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
                ${p.assinatura_base64
                    ? `<img src="${p.assinatura_base64}" class="assinado-thumb" alt="Assinatura">`
                    : '<span style="font-size:0.7rem; color:#34d399; background:rgba(16,185,129,0.15); padding:3px 7px; border-radius:6px; font-weight:700;">Presente</span>'}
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
        window.filtrarListaColabRapidaDDS();
        window.renderizarListaAssinadosDDS(ddsId);
    } catch (e) {
        console.error('Erro ao remover participante:', e);
    }
};

// ==================== IMPRESSÃO RELATÓRIO / ATA ====================

window.imprimirAtaDDS = function(ddsId) {
    const reg = window.ssmaDdsState.registros.find(x => x.id == ddsId);
    if (!reg) return;
    const parts = (window.ssmaDdsState.participantes || []).filter(p => p.dds_id == ddsId);
    const fotos = Array.isArray(reg.fotos_urls) ? reg.fotos_urls : [];
    const dataBr = reg.data_dds ? reg.data_dds.split('-').reverse().join('/') : '-';
    const tipoInfo = window.getLabelTipoDDS(reg.tipo_registro || 'DDS');

    const win = window.open('', '_blank');
    const linhas = parts.length === 0
        ? '<tr><td colspan="4" style="text-align:center; padding:15px;">Nenhum participante registrado.</td></tr>'
        : parts.map((p, idx) => `
            <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td>${p.colaborador_nome}</td>
                <td>${p.colaborador_funcao || '-'}</td>
                <td style="text-align:center;">${p.assinatura_base64 ? `<img src="${p.assinatura_base64}" style="max-height:28px;">` : 'Presente (Registro em Campo)'}</td>
            </tr>
        `).join('');

    const fotosHtml = fotos.length > 0 ? `
        <div style="margin-bottom:15px;">
            <div style="font-weight:bold; background:#f0f0f0; padding:6px; border:1px solid #000; border-bottom:none;">REGISTRO FOTOGRÁFICO</div>
            <div style="display:grid; grid-template-columns: repeat(2, 1fr); gap:10px; border:1px solid #000; padding:10px;">
                ${fotos.map(f => {
                    const url = typeof f === 'string' ? f : f.url;
                    return `<img src="${url}" style="width:100%; max-height:210px; object-fit:cover; border:1px solid #ccc;">`;
                }).join('')}
            </div>
        </div>
    ` : '';

    win.document.write(`
        <html>
        <head>
            <title>Relatório SSMA - ${reg.tema}</title>
            <style>
                body { font-family: Arial, sans-serif; font-size: 11px; color: #000; padding: 15px; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
                th, td { border: 1px solid #000; padding: 6px; text-align: left; }
                .bg { background: #f0f0f0; font-weight: bold; }
            </style>
        </head>
        <body>
            <table>
                <tr><td colspan="4" style="text-align:center; font-size:14px; font-weight:bold;">RELATÓRIO DE ${tipoInfo.texto.toUpperCase()} — SSMA SERRANALOG FLORESTAL</td></tr>
                <tr>
                    <td><strong>Data:</strong> ${dataBr}</td>
                    <td><strong>Turno:</strong> ${reg.turno}</td>
                    <td><strong>Duração:</strong> ${reg.duracao_minutos || 30} min</td>
                    <td><strong>Categoria:</strong> ${reg.categoria}</td>
                </tr>
                <tr>
                    <td colspan="2"><strong>Local / Frente:</strong> ${reg.local_frente}</td>
                    <td colspan="2"><strong>Responsável SSMA:</strong> ${reg.instrutor}</td>
                </tr>
                <tr><td colspan="4"><strong>Tema / Título:</strong> ${reg.tema}</td></tr>
                <tr><td colspan="4"><strong>O que foi feito / Atividades Realizadas:</strong><br>${(reg.conteudo_resumo || '-').replace(/\n/g, '<br>')}</td></tr>
                ${reg.pontos_positivos ? `<tr><td colspan="4"><strong>Pontos Positivos:</strong><br>${reg.pontos_positivos.replace(/\n/g, '<br>')}</td></tr>` : ''}
                ${reg.desvios_observados ? `<tr><td colspan="4"><strong>Desvios / Ações Corretivas:</strong><br>${reg.desvios_observados.replace(/\n/g, '<br>')}</td></tr>` : ''}
            </table>
            ${fotosHtml}
            <table>
                <thead>
                    <tr class="bg">
                        <th style="width:6%; text-align:center;">#</th>
                        <th style="width:40%;">Colaborador Presente</th>
                        <th style="width:26%;">Função</th>
                        <th style="width:28%; text-align:center;">Confirmação / Assinatura</th>
                    </tr>
                </thead>
                <tbody>${linhas}</tbody>
            </table>
        </body>
        </html>
    `);
    win.document.close();
    setTimeout(() => { win.print(); }, 700);
};

// ==================== EXCEL & WHATSAPP ====================

window.exportarExcelDDS = function() {
    const lista = window.ssmaDdsState.filtrados || [];
    if (lista.length === 0) {
        return Swal.fire({ icon: 'info', title: 'Sem Dados', text: 'Não há registros para exportar.', background: '#1e293b', color: '#fff' });
    }

    const dados = lista.map(r => {
        const parts = (window.ssmaDdsState.participantes || []).filter(p => p.dds_id === r.id);
        const fotos = Array.isArray(r.fotos_urls) ? r.fotos_urls : [];
        return {
            'Data': r.data_dds ? r.data_dds.split('-').reverse().join('/') : '-',
            'Tipo': window.getLabelTipoDDS(r.tipo_registro || 'DDS').texto,
            'Turno': r.turno,
            'Tema / Título': r.tema,
            'Categoria': r.categoria,
            'Local / Frente': r.local_frente,
            'Responsável': r.instrutor,
            'O que foi feito': r.conteudo_resumo || '',
            'Pontos Positivos': r.pontos_positivos || '',
            'Desvios / Ações': r.desvios_observados || '',
            'Qtd Fotos': fotos.length,
            'Qtd Presentes': parts.length,
            'Colaboradores Presentes': parts.map(p => p.colaborador_nome).join(', ')
        };
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dados), 'Visitas_DDS_Campanhas');
    XLSX.writeFile(wb, `SSMA_Visitas_Campanhas_${new Date().toISOString().split('T')[0]}.xlsx`);
};

window.copiarResumoWhatsAppDDS = function() {
    const lista = window.ssmaDdsState.filtrados || [];
    const totalPart = lista.reduce((acc, r) => acc + (window.ssmaDdsState.participantes || []).filter(p => p.dds_id === r.id).length, 0);

    let msg = `*RESUMO SSMA - VISITAS, DDS E CAMPANHAS*\n`;
    msg += `Data: ${new Date().toLocaleDateString('pt-BR')}\n`;
    msg += `Total de Ações: *${lista.length}* | Alcançados: *${totalPart}*\n\n`;

    lista.slice(0, 8).forEach(r => {
        const dt = r.data_dds ? r.data_dds.split('-').reverse().join('/') : '-';
        const qtd = (window.ssmaDdsState.participantes || []).filter(p => p.dds_id === r.id).length;
        const tipo = window.getLabelTipoDDS(r.tipo_registro || 'DDS').texto;
        msg += `- ${dt} | *[${tipo}] ${r.tema}* (${r.local_frente}) - ${qtd} presentes\n`;
    });

    navigator.clipboard.writeText(msg).then(() => {
        Swal.fire({ icon: 'success', title: 'Copiado para o WhatsApp!', background: '#1e293b', color: '#fff', timer: 1800, showConfirmButton: false });
    });
};