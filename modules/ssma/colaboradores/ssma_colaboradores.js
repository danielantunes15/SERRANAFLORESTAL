// ==================== modules/ssma/colaboradores/ssma_colaboradores.js ====================

window.listaColaboradoresSSMA = [];
window.colaboradoresFiltradosSSMA = [];
window.mapaProntidaoSSMA = {};

// Variáveis de Paginação
window.paginaAtualSSMA = 1;
window.itensPorPaginaSSMA = 15;

window.initColaboradoresSSMA = async function() {
    const elNome = document.getElementById('filtroNomeSSMA');
    const elCpf = document.getElementById('filtroCpfSSMA');
    const elPront = document.getElementById('filtroProntidaoSSMA');
    if (elNome) elNome.value = '';
    if (elCpf) elCpf.value = '';
    if (elPront) elPront.value = '';
    
    window.paginaAtualSSMA = 1;
    await window.carregarListaSSMA();
};

window.toggleActionMenuSSMA = function(id) {
    document.querySelectorAll('.action-dropdown-menu').forEach(m => {
        if (m.id !== `action-menu-ssma-${id}`) m.style.display = 'none';
    });
    const menu = document.getElementById(`action-menu-ssma-${id}`);
    if (menu) menu.style.display = menu.style.display === 'flex' ? 'none' : 'flex';
};

// Fecha o dropdown se clicar fora
document.addEventListener('click', function(e) {
    if (!e.target.closest('.action-menu-container')) {
        document.querySelectorAll('.action-dropdown-menu').forEach(m => m.style.display = 'none');
    }
});

window.carregarProntidaoColaboradoresSSMA = async function() {
    window.mapaProntidaoSSMA = {};
    try {
        const { data: tipos } = await window.supabaseClient
            .from('ssma_tipos_documentos')
            .select('id, dias_alerta, obrigatorio_bloqueio')
            .eq('ativo', true);

        const mapTipo = {};
        (tipos || []).forEach(t => { mapTipo[String(t.id)] = t; });

        let qDocs = window.supabaseClient
            .from('ssma_colaborador_documentos')
            .select('colaborador_id, tipo_documento_id, data_vencimento, status_manual');
        if (typeof window.aplicarFiltroFilial === 'function') qDocs = window.aplicarFiltroFilial(qDocs);
        const { data: docs } = await qDocs;

        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);

        const resumoPorColab = {};
        (docs || []).forEach(d => {
            if (d.status_manual === 'DISPENSADO' || d.status_manual === 'EM_RENOVACAO') return;
            const cid = String(d.colaborador_id);
            if (!resumoPorColab[cid]) {
                resumoPorColab[cid] = { vencidosBloq: 0, vencidosLeve: 0, vencendo: 0 };
            }

            const p = (d.data_vencimento || '').split('-');
            if (p.length !== 3) return;
            const dtVenc = new Date(parseInt(p[0]), parseInt(p[1]) - 1, parseInt(p[2]));
            const diffDias = Math.ceil((dtVenc - hoje) / (1000 * 60 * 60 * 24));
            const tipo = mapTipo[String(d.tipo_documento_id)] || { dias_alerta: 30, obrigatorio_bloqueio: true };
            const diasAlerta = parseInt(tipo.dias_alerta || 30);

            if (diffDias < 0) {
                if (tipo.obrigatorio_bloqueio !== false) resumoPorColab[cid].vencidosBloq++;
                else resumoPorColab[cid].vencidosLeve++;
            } else if (diffDias <= diasAlerta) {
                resumoPorColab[cid].vencendo++;
            }
        });

        Object.keys(resumoPorColab).forEach(cid => {
            const r = resumoPorColab[cid];
            if (r.vencidosBloq > 0) {
                window.mapaProntidaoSSMA[cid] = { codigo: 'INAPTO', label: `INAPTO (${r.vencidosBloq})`, classe: 'inapto' };
            } else if (r.vencidosLeve > 0 || r.vencendo > 0) {
                window.mapaProntidaoSSMA[cid] = { codigo: 'ATENCAO', label: `ATENÇÃO (${r.vencidosLeve + r.vencendo})`, classe: 'atencao' };
            } else {
                window.mapaProntidaoSSMA[cid] = { codigo: 'APTO', label: 'APTO', classe: 'apto' };
            }
        });
    } catch (e) {
        console.warn('[SSMA Colaboradores] Aviso ao calcular prontidão:', e);
    }
};

window.carregarListaSSMA = async function() {
    try {
        const tbody = document.getElementById('tbListaColaboradoresSSMA');
        if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;"><i class="fas fa-spinner fa-spin"></i> Carregando banco de dados...</td></tr>`;
        
        window.listaColaboradoresSSMA = await window.db.getColaboradores();
        await window.carregarProntidaoColaboradoresSSMA();
        window.filtrarColaboradoresSSMA(); 
    } catch (e) {
        console.error(e);
        alert("Erro ao carregar lista de colaboradores.");
    }
};

window.filtrarColaboradoresSSMA = function() {
    const elNome = document.getElementById('filtroNomeSSMA');
    const elCpf = document.getElementById('filtroCpfSSMA');
    const elPront = document.getElementById('filtroProntidaoSSMA');
    
    if (!elNome || !elCpf) return;

    const termoNome = elNome.value.toLowerCase().trim();
    const termoCpf = elCpf.value.replace(/\D/g, '');
    const filtroPront = elPront ? elPront.value : '';
    
    window.colaboradoresFiltradosSSMA = window.listaColaboradoresSSMA.filter(c => {
        const nomeMatch = !termoNome || (c.nome && c.nome.toLowerCase().includes(termoNome)) || (c.funcao && c.funcao.toLowerCase().includes(termoNome));
        const cpfLimpo = c.cpf ? c.cpf.replace(/\D/g, '') : '';
        const cpfMatch = !termoCpf || cpfLimpo.includes(termoCpf);

        const selo = window.mapaProntidaoSSMA[String(c.id)] || { codigo: 'APTO', label: 'APTO', classe: 'apto' };
        const prontMatch = !filtroPront || selo.codigo === filtroPront;
        
        return nomeMatch && cpfMatch && prontMatch;
    });
    
    window.paginaAtualSSMA = 1;
    window.renderizarTabelaPaginadaSSMA();
};

window.mudarPaginaSSMA = function(direcao) {
    const totalPaginas = Math.ceil(window.colaboradoresFiltradosSSMA.length / window.itensPorPaginaSSMA);
    window.paginaAtualSSMA += direcao;
    
    if (window.paginaAtualSSMA < 1) window.paginaAtualSSMA = 1;
    if (window.paginaAtualSSMA > totalPaginas) window.paginaAtualSSMA = totalPaginas;
    
    window.renderizarTabelaPaginadaSSMA();
};

window.renderizarTabelaPaginadaSSMA = function() {
    const tbody = document.getElementById('tbListaColaboradoresSSMA');
    if (!tbody) return;
    tbody.innerHTML = '';
    
    const totalItens = window.colaboradoresFiltradosSSMA.length;
    
    if (totalItens === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#9ca3af; padding: 20px;">Nenhum colaborador encontrado com os filtros aplicados.</td></tr>`;
        document.getElementById('infoPaginacaoSSMA').innerText = 'Mostrando 0 a 0 de 0';
        document.getElementById('displayPageSSMA').innerText = '1';
        document.getElementById('btnPagePrevSSMA').disabled = true;
        document.getElementById('btnPageNextSSMA').disabled = true;
        return;
    }
    
    const totalPaginas = Math.ceil(totalItens / window.itensPorPaginaSSMA);
    if (window.paginaAtualSSMA > totalPaginas) window.paginaAtualSSMA = totalPaginas;
    
    const startIndex = (window.paginaAtualSSMA - 1) * window.itensPorPaginaSSMA;
    const endIndex = Math.min(startIndex + window.itensPorPaginaSSMA, totalItens);
    
    const itensPagina = window.colaboradoresFiltradosSSMA.slice(startIndex, endIndex);

    itensPagina.forEach(c => {
        let corStatus = 'var(--ccol-green-bright)';
        if (c.status === 'Inativo' || c.status === 'Desligado') corStatus = '#ef4444';
        else if (c.status === 'Férias' || c.status === 'Afastado') corStatus = '#f59e0b';

        const selo = window.mapaProntidaoSSMA[String(c.id)] || { codigo: 'APTO', label: 'APTO', classe: 'apto' };
        const iconeSelo = selo.codigo === 'INAPTO' ? 'fa-times-circle' : (selo.codigo === 'ATENCAO' ? 'fa-exclamation-circle' : 'fa-check-circle');
        
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td class="cpf-cell">${c.cpf || 'Sem CPF'}</td>
            <td style="text-align: left; font-weight: bold; font-size: 1rem;">${c.nome}</td>
            <td style="text-align: left; color: var(--text-secondary); font-size: 0.9rem;">${c.funcao || 'Não informada'}</td>
            <td style="text-align: center;"><span style="color: ${corStatus}; font-weight: bold; font-size: 0.9rem;">${c.status || 'Ativo'}</span></td>
            <td style="text-align: center;">
                <span class="selo-ssma ${selo.classe}"><i class="fas ${iconeSelo}"></i> ${selo.label}</span>
            </td>
            <td style="text-align: right;">
                <div class="action-menu-container" style="position: relative; display: inline-block; text-align: left;">
                    <button class="btn-primary-blue" style="padding: 8px 12px; font-size: 0.85rem;" onclick="window.toggleActionMenuSSMA('${c.id}')">
                        AÇÕES SSMA <i class="fas fa-chevron-down" style="font-size: 0.7rem; margin-left: 5px;"></i>
                    </button>
                    <div id="action-menu-ssma-${c.id}" class="action-dropdown-menu">
                        <button onclick="window.imprimirDossie_SSMA('${c.id}')">
                            <i class="fas fa-folder-open" style="color: #a855f7; width: 15px;"></i> Imprimir Dossiê Completo
                        </button>
                        <button onclick="window.imprimirOS_SSMA('${c.id}')">
                            <i class="fas fa-clipboard-list" style="color: var(--ccol-blue-bright); width: 15px;"></i> Imprimir Ordem de Serviço
                        </button>
                        <button onclick="window.imprimirEPI_SSMA('${c.id}')">
                            <i class="fas fa-hard-hat" style="color: #10b981; width: 15px;"></i> Imprimir Ficha de EPIs
                        </button>
                    </div>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
    
    document.getElementById('infoPaginacaoSSMA').innerText = `Mostrando ${startIndex + 1} a ${endIndex} de ${totalItens}`;
    document.getElementById('displayPageSSMA').innerText = window.paginaAtualSSMA;
    document.getElementById('btnPagePrevSSMA').disabled = window.paginaAtualSSMA === 1;
    document.getElementById('btnPageNextSSMA').disabled = window.paginaAtualSSMA === totalPaginas;
};