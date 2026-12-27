// ==================== modules/rh/colaboradores/colaboradores_lista.js ====================

// ==================== AÇÕES RÁPIDAS, EFETIVAÇÃO E TRANSFERÊNCIA ====================
window.toggleActionMenu = function(id) {
    document.querySelectorAll('.action-dropdown-menu').forEach(m => {
        if (m.id !== `action-menu-${id}`) m.style.display = 'none';
    });
    const menu = document.getElementById(`action-menu-${id}`);
    if (menu) menu.style.display = menu.style.display === 'flex' ? 'none' : 'flex';
};

document.addEventListener('click', function(e) {
    if (!e.target.closest('.action-menu-container')) {
        document.querySelectorAll('.action-dropdown-menu').forEach(m => m.style.display = 'none');
    }
});

window.efetivarColaborador = async function(id, nome) {
    if (confirm(`Deseja realmente efetivar ${nome}?\nO contrato passará de Temporário (Experiência) para CLT e os alertas de encerramento serão removidos.`)) {
        try {
            await db.updateColaborador(id, { tipo_contrato: 'CLT' });
            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria('RH', 'Efetivação', `Colaborador efetivado (CLT): ${nome}`, 'Info');
            }
            alert('Colaborador efetivado com sucesso!');
            await window.carregarColaboradoresLista();
        } catch (e) {
            console.error(e);
            alert('Erro ao efetivar o colaborador. Verifique sua conexão.');
        }
    }
};

window.abrirModalTransferenciaAtual = function() {
    const id = document.getElementById('colaboradorId').value;
    if (!id) return;
    window.abrirModalTransferirFilial(id);
};

window.abrirModalTransferirFilial = async function(id) {
    const colab = window.listaColaboradoresDb.find(c => String(c.id) === String(id));
    if (!colab) return alert("Colaborador não encontrado.");

    if (!window.listaFiliaisRH || window.listaFiliaisRH.length === 0) {
        await window.carregarFiliaisRH();
    }

    document.getElementById('transfColabId').value = colab.id;
    document.getElementById('transfColabNome').innerText = colab.nome;
    document.getElementById('transfFilialAtual').innerText = window.obterNomeFilialPorIdRH(colab.filial_id);
    document.getElementById('transfMotivo').value = '';

    const selDestino = document.getElementById('transfFilialDestino');
    const filiaisDisponiveis = (window.listaFiliaisRH || []).filter(f => String(f.id) !== String(colab.filial_id));

    if (filiaisDisponiveis.length === 0) {
        selDestino.innerHTML = '<option value="">Nenhuma outra filial disponível</option>';
    } else {
        selDestino.innerHTML = '<option value="">Selecione a filial de destino...</option>' +
            filiaisDisponiveis.map(f => `<option value="${f.id}">${f.nome}</option>`).join('');
    }

    document.getElementById('modalTransferirFilial').classList.add('show');
};

window.fecharModalTransferirFilial = function() {
    document.getElementById('modalTransferirFilial').classList.remove('show');
};

window.confirmarTransferenciaFilial = async function() {
    const id = document.getElementById('transfColabId').value;
    const novaFilialId = document.getElementById('transfFilialDestino').value;
    const motivo = document.getElementById('transfMotivo').value.trim();

    if (!novaFilialId) {
        alert("Selecione a filial de destino para realizar a transferência.");
        return;
    }

    const colab = window.listaColaboradoresDb.find(c => String(c.id) === String(id));
    if (!colab) return;

    const nomeFilialOrigem = window.obterNomeFilialPorIdRH(colab.filial_id);
    const nomeFilialDestino = window.obterNomeFilialPorIdRH(novaFilialId);

    if (!confirm(`Confirmar transferência de ${colab.nome}?\n\nDe: ${nomeFilialOrigem}\nPara: ${nomeFilialDestino}`)) {
        return;
    }

    const btn = document.getElementById('btnConfirmarTransferencia');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Transferindo...';
    }

    try {
        const dataHora = new Date().toLocaleString('pt-BR');
        const responsavel = (window.currentUser && window.currentUser.nome) ? window.currentUser.nome : 'Sistema';
        const registroHist = `[TRANSFERÊNCIA ${dataHora}] De: ${nomeFilialOrigem} -> Para: ${nomeFilialDestino} (Por: ${responsavel})${motivo ? ' | Motivo: ' + motivo : ''}`;
        const novaObs = colab.observacoes ? `${colab.observacoes}\n${registroHist}` : registroHist;

        await db.updateColaborador(id, {
            filial_id: parseInt(novaFilialId),
            setor_id: null,
            observacoes: novaObs
        });

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('RH', 'Transferência', `Colaborador ${colab.nome} transferido de ${nomeFilialOrigem} para ${nomeFilialDestino}`, 'Info');
        }

        alert(`Colaborador transferido com sucesso para ${nomeFilialDestino}!`);
        window.fecharModalTransferirFilial();
        await window.carregarColaboradoresLista();
        window.voltarParaListagem();
    } catch (e) {
        console.error(e);
        alert("Erro ao transferir colaborador. Verifique sua conexão ou permissões.");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-check"></i> Confirmar Transferência';
        }
    }
};

// ==================== KPIs, PAGINAÇÃO E FILTROS ====================
window.atualizarKPIsRH = function() {
    const todos = window.listaColaboradoresDb || [];
    const ativos = todos.filter(c => c.status === 'Ativo' || !c.status).length;

    let comPendencias = 0;
    let duplicados = 0;

    todos.forEach(c => {
        if (c.status !== 'Inativo' && c.status !== 'Desligado') {
            const f1 = window.verificarPendenciasCadastro(c);
            const f2 = window.analisarVencimentosColaborador(c);
            if (f1.length > 0 || f2.length > 0) comPendencias++;
        }
        if (window.isNomeDuplicadoRH(c.nome)) {
            duplicados++;
        }
    });

    const elTotal = document.getElementById('kpiTotalColab');
    const elAtivos = document.getElementById('kpiAtivosColab');
    const elPend = document.getElementById('kpiPendenciasColab');
    const elDup = document.getElementById('kpiDuplicadosColab');

    if (elTotal) elTotal.innerText = todos.length;
    if (elAtivos) elAtivos.innerText = ativos;
    if (elPend) elPend.innerText = comPendencias;
    if (elDup) elDup.innerText = duplicados;

    const btnDup = document.getElementById('btnFiltroDuplicados');
    if (btnDup && !window.filtroDuplicadosAtivo) {
        btnDup.innerHTML = `<i class="fas fa-clone"></i> Duplicados (${duplicados})`;
    }
};

window.aplicarFiltroStatusRapido = function(status) {
    const elStatus = document.getElementById('filtroStatusLista');
    if (elStatus) {
        elStatus.value = elStatus.value === status ? '' : status;
    }
    window.filtrarColaboradoresLista();
};

window.limparTodosFiltrosRH = function() {
    const elNome = document.getElementById('filtroNome');
    const elMat = document.getElementById('filtroMatricula');
    const elSetor = document.getElementById('filtroSetorLista');
    const elStatus = document.getElementById('filtroStatusLista');

    if (elNome) elNome.value = '';
    if (elMat) elMat.value = '';
    if (elSetor) elSetor.value = '';
    if (elStatus) elStatus.value = '';

    window.filtroPendenciasAtivo = false;
    window.filtroDuplicadosAtivo = false;

    window.atualizarEstiloBotoesFiltroRH();
    window.filtrarColaboradoresLista();
};

window.atualizarEstiloBotoesFiltroRH = function() {
    const btnPend = document.getElementById('btnFiltroPendencias');
    const cardPend = document.getElementById('kpiCardPendencias');
    if (btnPend) {
        if (window.filtroPendenciasAtivo) {
            btnPend.classList.remove('btn-danger-outline');
            btnPend.classList.add('btn-danger-block');
            btnPend.innerHTML = '<i class="fas fa-filter"></i> Filtrando Pendências';
            if (cardPend) cardPend.classList.add('alerta-ativo');
        } else {
            btnPend.classList.remove('btn-danger-block');
            btnPend.classList.add('btn-danger-outline');
            btnPend.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Pendências';
            if (cardPend) cardPend.classList.remove('alerta-ativo');
        }
    }

    const btnDup = document.getElementById('btnFiltroDuplicados');
    const cardDup = document.getElementById('kpiCardDuplicados');
    const qtdDup = (window.listaColaboradoresDb || []).filter(c => window.isNomeDuplicadoRH(c.nome)).length;
    if (btnDup) {
        if (window.filtroDuplicadosAtivo) {
            btnDup.style.background = '#f59e0b';
            btnDup.style.color = '#0f172a';
            btnDup.innerHTML = `<i class="fas fa-filter"></i> Filtrando Duplicados (${qtdDup})`;
            if (cardDup) cardDup.classList.add('dup-ativo');
        } else {
            btnDup.style.background = '';
            btnDup.style.color = '#fbbf24';
            btnDup.innerHTML = `<i class="fas fa-clone"></i> Duplicados (${qtdDup})`;
            if (cardDup) cardDup.classList.remove('dup-ativo');
        }
    }
};

window.carregarColaboradoresLista = async function() {
    try {
        const tbody = document.getElementById('tbListaColaboradores');
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;"><i class="fas fa-spinner fa-spin"></i> Carregando banco de dados...</td></tr>`;

        window.listaColaboradoresDb = await db.getColaboradores();
        window.mapearNomesDuplicadosRH();
        window.atualizarKPIsRH();
        window.atualizarEstiloBotoesFiltroRH();
        window.filtrarColaboradoresLista();
    } catch (e) {
        console.error(e);
        alert("Erro ao carregar lista de colaboradores.");
    }
};

window.toggleFiltroPendencias = function() {
    window.filtroPendenciasAtivo = !window.filtroPendenciasAtivo;
    window.atualizarEstiloBotoesFiltroRH();
    window.filtrarColaboradoresLista();
};

window.toggleFiltroDuplicados = function() {
    window.filtroDuplicadosAtivo = !window.filtroDuplicadosAtivo;
    window.atualizarEstiloBotoesFiltroRH();
    window.filtrarColaboradoresLista();
};

window.filtrarColaboradoresLista = function() {
    const elNome = document.getElementById('filtroNome');
    const elMat = document.getElementById('filtroMatricula');
    const elSetor = document.getElementById('filtroSetorLista');
    const elStatus = document.getElementById('filtroStatusLista');

    if (!elNome || !elMat || !elSetor) return;

    const termoNome = elNome.value.toLowerCase().trim();
    const termoMatricula = elMat.value.toLowerCase().trim();
    const termoSetor = elSetor.value;
    const termoStatus = elStatus ? elStatus.value : '';

    window.colaboradoresFiltradosRH = window.listaColaboradoresDb.filter(c => {
        const nomeMatch = !termoNome ||
            (c.nome && c.nome.toLowerCase().includes(termoNome)) ||
            (c.funcao && c.funcao.toLowerCase().includes(termoNome)) ||
            (c.cpf && c.cpf.toLowerCase().includes(termoNome));
        const matMatch = !termoMatricula || (c.cod_funcionario && String(c.cod_funcionario).includes(termoMatricula));
        const setorMatch = !termoSetor || (String(c.setor_id) === String(termoSetor));

        let statusMatch = true;
        if (termoStatus) {
            if (termoStatus === 'Inativo') {
                statusMatch = (c.status === 'Inativo' || c.status === 'Desligado');
            } else {
                statusMatch = ((c.status || 'Ativo') === termoStatus);
            }
        }

        let pendenciaMatch = true;
        if (window.filtroPendenciasAtivo) {
            if (c.status === 'Inativo' || c.status === 'Desligado') {
                pendenciaMatch = false;
            } else {
                let f1 = window.verificarPendenciasCadastro(c);
                let f2 = window.analisarVencimentosColaborador(c);
                pendenciaMatch = (f1.length > 0 || f2.length > 0);
            }
        }

        let duplicadoMatch = true;
        if (window.filtroDuplicadosAtivo) {
            duplicadoMatch = window.isNomeDuplicadoRH(c.nome);
        }

        return nomeMatch && matMatch && setorMatch && statusMatch && pendenciaMatch && duplicadoMatch;
    });

    if (window.filtroDuplicadosAtivo) {
        window.colaboradoresFiltradosRH.sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
    }

    window.paginaAtualRH = 1;
    window.renderizarTabelaPaginadaRH();
};

window.mudarPaginaRH = function(direcao) {
    const totalPaginas = Math.ceil(window.colaboradoresFiltradosRH.length / window.itensPorPaginaRH);
    window.paginaAtualRH += direcao;

    if (window.paginaAtualRH < 1) window.paginaAtualRH = 1;
    if (window.paginaAtualRH > totalPaginas) window.paginaAtualRH = totalPaginas;

    window.renderizarTabelaPaginadaRH();
};

window.renderizarTabelaPaginadaRH = function() {
    const tbody = document.getElementById('tbListaColaboradores');
    if (!tbody) return;
    tbody.innerHTML = '';

    const totalItens = window.colaboradoresFiltradosRH.length;

    if (totalItens === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#9ca3af; padding: 20px;">Nenhum colaborador encontrado com os filtros aplicados.</td></tr>`;
        document.getElementById('infoPaginacaoRH').innerText = 'Mostrando 0 a 0 de 0';
        document.getElementById('displayPageRH').innerText = '1';
        document.getElementById('btnPagePrevRH').disabled = true;
        document.getElementById('btnPageNextRH').disabled = true;
        return;
    }

    const totalPaginas = Math.ceil(totalItens / window.itensPorPaginaRH);
    if (window.paginaAtualRH > totalPaginas) window.paginaAtualRH = totalPaginas;

    const startIndex = (window.paginaAtualRH - 1) * window.itensPorPaginaRH;
    const endIndex = Math.min(startIndex + window.itensPorPaginaRH, totalItens);

    const itensPagina = window.colaboradoresFiltradosRH.slice(startIndex, endIndex);
    const fmtDtTabela = (d) => d ? d.split('-').reverse().join('/') : '-';

    itensPagina.forEach(c => {
        const isInativo = (c.status === 'Inativo' || c.status === 'Desligado');
        let corStatus = 'var(--ccol-green-bright)';
        if (isInativo) corStatus = '#ef4444';
        else if (c.status === 'Férias' || c.status === 'Afastado') corStatus = '#f59e0b';

        const matriculaFormatada = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : 'S/ Matrícula';

        const pendencias = window.verificarPendenciasCadastro(c);
        let badgeAlertaFaltando = '';
        if (pendencias.length > 0 && !isInativo) {
            let desc = pendencias.map(p => p.nome || p.key).join(', ');
            badgeAlertaFaltando = `<span title="Cadastro / Documentação Incompleta (${pendencias.length} pendências):\n${desc}" style="color: #ef4444; margin-right: 8px; font-size: 1.1rem; cursor: help;"><i class="fas fa-exclamation-triangle"></i></span>`;
        }

        let badgeVencimentos = '';
        if (!isInativo) {
            let vencimentos = window.analisarVencimentosColaborador(c);
            if (vencimentos.length > 0) {
                let msg = vencimentos.map(v => `${v.nome} (${v.status})`).join('\n');
                let corPior = vencimentos.some(v => v.status === 'Vencido' || v.status === 'Efetivar ou Desligar') ? '#ef4444' : '#f59e0b';
                badgeVencimentos = `<span title="Avisos de Vencimento:\n${msg}" style="color: ${corPior}; margin-right: 8px; font-size: 1.1rem; cursor: help;"><i class="fas fa-clock"></i></span>`;
            }
        }

        let alertasHTML = isInativo
            ? '<span style="color: #64748b; font-size: 0.82rem;"><i class="fas fa-user-slash"></i> Desligado</span>'
            : ((badgeAlertaFaltando || badgeVencimentos) ? (badgeAlertaFaltando + badgeVencimentos) : '<span style="color: #10b981; font-size:0.85rem;"><i class="fas fa-check-circle"></i> Tudo OK</span>');

        const imgAvatar = c.foto_url ? `<img src="${c.foto_url}" style="width: 32px; height: 32px; border-radius: 50%; object-fit: cover; border: 2px solid var(--border-dim);">` : `<div style="width: 32px; height: 32px; border-radius: 50%; background: #3b82f6; display: flex; align-items: center; justify-content: center; color: #fff; font-weight: bold; font-size: 0.8rem;">${c.nome ? c.nome.charAt(0) : '?'}</div>`;

        const badgeDuplicado = window.isNomeDuplicadoRH(c.nome)
            ? `<span class="badge-duplicado" title="Existem mais colaboradores cadastrados com este mesmo nome"><i class="fas fa-clone"></i> Duplicado</span>`
            : '';

        let nomeSetor = 'Sem Setor';
        if (c.setor_id) {
            const selectSetor = document.getElementById('filtroSetorLista');
            if (selectSetor) {
                const option = Array.from(selectSetor.options).find(opt => opt.value == c.setor_id);
                if (option) nomeSetor = option.text;
            }
        }

        let funcaoHtml = `
            <div style="text-align: left;">
                <span style="background: rgba(255,255,255,0.05); padding: 4px 10px; border-radius: 4px; border: 1px solid var(--border-dim); font-size: 0.85rem; display: inline-block; margin-bottom: 4px; white-space: nowrap;">${c.funcao || 'Função não informada'}</span>
                <div style="font-size: 0.75rem; color: var(--text-secondary); padding-left: 2px;"><i class="fas fa-sitemap"></i> ${nomeSetor}</div>
            </div>
        `;

        let dtAdmissao = fmtDtTabela(c.data_admissao);
        let expFormatada = '-';
        let expStyle = 'color: var(--text-secondary);';

        if (isInativo && c.data_desligamento) {
            expFormatada = `Saída: ${fmtDtTabela(c.data_desligamento)}`;
            expStyle = 'color: #f87171; font-weight: bold;';
        } else if (c.status === 'Ativo' && c.tipo_contrato === 'Temporário') {
            let expDate = window.getVencimentoExperiencia(c);
            if (expDate) {
                expFormatada = fmtDtTabela(expDate);
                let diasExp = window.diasParaVencer(expDate);
                if (diasExp < 0) {
                    expStyle = 'color: #ef4444; font-weight: bold;';
                } else if (diasExp <= 30) {
                    expStyle = 'color: #f59e0b; font-weight: bold;';
                } else {
                    expStyle = 'color: var(--ccol-blue-bright);';
                }
            }
        } else if (c.tipo_contrato === 'CLT') {
            expFormatada = '<i class="fas fa-check-circle"></i> Validado';
            expStyle = 'color: #10b981; font-weight: bold;';
        }

        let infoContratoHtml = `
            <div style="font-size: 0.85rem; line-height: 1.5; text-align: left;">
                <div style="color: #94a3b8;">Admissão: <strong style="color: #fff;">${dtAdmissao}</strong></div>
                <div style="color: #94a3b8;">Exp/Status: <span style="${expStyle}">${expFormatada}</span></div>
            </div>
        `;

        let btnEfetivar = '';
        if (c.status === 'Ativo' && c.tipo_contrato === 'Temporário') {
            btnEfetivar = `<button onclick="window.efetivarColaborador('${c.id}', '${String(c.nome).replace(/'/g, "\\'")}')"><i class="fas fa-check-double" style="color: #10b981; width: 15px;"></i> Efetivar (Mudar p/ CLT)</button>`;
        }

        let btnReativar = '';
        if (isInativo) {
            btnReativar = `<button onclick="window.abrirModalReativarColaborador('${c.id}')"><i class="fas fa-user-plus" style="color: #10b981; width: 15px;"></i> Reativar / Readmitir</button>`;
        }

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong style="color: var(--ccol-blue-bright); font-size: 1.1rem;">${matriculaFormatada}</strong></td>
            <td style="text-align: left; font-weight: bold; font-size: 1rem;">
                <div style="display: flex; align-items: center; gap: 12px;">
                    ${imgAvatar}
                    <div>
                        <span>${c.nome}</span>
                        ${badgeDuplicado}
                    </div>
                </div>
            </td>
            <td>${funcaoHtml}</td>
            <td>${infoContratoHtml}</td>
            <td>${alertasHTML}</td>
            <td><span style="color: ${corStatus}; font-weight: bold; font-size: 0.9rem;">${c.status || 'Ativo'}</span></td>
            <td style="text-align: right;">
                <div class="action-menu-container" style="position: relative; display: inline-block; text-align: left;">
                    <button class="btn-secondary-dark" style="padding: 6px 12px; font-size: 0.8rem;" onclick="window.toggleActionMenu('${c.id}')">
                        Ações <i class="fas fa-chevron-down" style="font-size: 0.7rem; margin-left: 5px;"></i>
                    </button>
                    <div id="action-menu-${c.id}" class="action-dropdown-menu">
                        <button onclick="window.abrirFichaCompleta('${c.id}')"><i class="fas fa-folder-open" style="color: var(--ccol-blue-bright); width: 15px;"></i> Abrir Dossiê / Editar</button>
                        ${btnReativar}
                        ${!isInativo ? `<button onclick="window.abrirModalTransferirFilial('${c.id}')"><i class="fas fa-exchange-alt" style="color: #c084fc; width: 15px;"></i> Transferir de Filial</button>` : ''}
                        ${btnEfetivar}
                        <button onclick="window.imprimirFichaColaborador('${c.id}')"><i class="fas fa-id-card" style="color: #10b981; width: 15px;"></i> Imprimir Ficha RH</button>
                        <button onclick="window.imprimirFichaEPI('${c.id}')"><i class="fas fa-hard-hat" style="color: #f59e0b; width: 15px;"></i> Imprimir Entrega de EPI</button>
                    </div>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });

    document.getElementById('infoPaginacaoRH').innerText = `Mostrando ${startIndex + 1} a ${endIndex} de ${totalItens}`;
    document.getElementById('displayPageRH').innerText = window.paginaAtualRH;
    document.getElementById('btnPagePrevRH').disabled = window.paginaAtualRH === 1;
    document.getElementById('btnPageNextRH').disabled = window.paginaAtualRH === totalPaginas;
};