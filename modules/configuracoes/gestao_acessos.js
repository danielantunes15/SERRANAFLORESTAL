// ==================== MÓDULO: MATRIZ DE ACESSOS E MENUS (AVANÇADO) ====================

window.isUsuarioGlobalAcessos = function() {
    if (!window.currentUser) return false;
    return (window.currentUser.role === 'SuperAdmin' || window.currentUser.filial_id === null || window.currentUser.is_global_session === true);
};

window.isSuperAdminAcessos = function() {
    return !!(window.currentUser && window.currentUser.role === 'SuperAdmin');
};

window.isAdminOuSuperAcessos = function() {
    if (!window.currentUser) return false;
    return (
        window.currentUser.role === 'SuperAdmin' ||
        window.currentUser.role === 'Admin' ||
        window.currentUser.filial_id === null ||
        window.currentUser.is_global_session === true
    );
};

// Verifica se o operador logado pode ver/atribuir um determinado setor na matriz
window.podeGerenciarSetorAcesso = function(setor) {
    if (setor === 'Tecnologia') return window.isSuperAdminAcessos();
    if (setor === 'Executivo') return window.isAdminOuSuperAcessos();
    if (setor === 'Gerencial') return window.isUsuarioGlobalAcessos();
    return true;
};

// -------------------------------------------------------------
// FEEDBACK VISUAL DE ALTERAÇÕES
// -------------------------------------------------------------
window.mudancasNaoSalvas = false;

window.registrarMudancaAcesso = function() {
    window.mudancasNaoSalvas = true;
    const fb = document.getElementById('salvar-feedback');
    if (fb) fb.style.opacity = '1';

    const btnSalvar = document.getElementById('btnSalvarPermissoes');
    if (btnSalvar) {
        btnSalvar.style.backgroundColor = '#10b981';
        btnSalvar.style.borderColor = '#10b981';
        btnSalvar.style.boxShadow = '0 0 15px rgba(16, 185, 129, 0.4)';
        btnSalvar.innerHTML = '<i class="fas fa-save"></i> Salvar Modificações';
    }
};

window.resetarFeedbackSalvar = function() {
    window.mudancasNaoSalvas = false;
    const fb = document.getElementById('salvar-feedback');
    if (fb) fb.style.opacity = '0';

    const btnSalvar = document.getElementById('btnSalvarPermissoes');
    if (btnSalvar) {
        btnSalvar.style.backgroundColor = '';
        btnSalvar.style.borderColor = '';
        btnSalvar.style.boxShadow = 'none';
        btnSalvar.innerHTML = '<i class="fas fa-save"></i> Salvar Matriz de Permissões';
    }
};

// -------------------------------------------------------------
// CONTEXTO DE FILIAL, CARGOS E USUÁRIOS
// -------------------------------------------------------------
window.mudarFilialContexto = async function() {
    const selectFilialContexto = document.getElementById('selectFilialContextoPermissao');
    if (!selectFilialContexto || !selectFilialContexto.value) return;
    window.filialContextoPermissao = selectFilialContexto.value;

    const selPerfil = document.getElementById('selectPerfilPermissao');
    const selUser = document.getElementById('selectUsuarioPermissao');
    if (selPerfil) selPerfil.disabled = false;
    if (selUser) selUser.disabled = false;

    const cont = document.getElementById('container-permissoes-menus');
    if (cont) cont.innerHTML = '';

    await window.carregarPerfisPermissao();
    await window.carregarSelectUsuariosPermissoes();

    window.resetarFeedbackSalvar();
    await window.carregarCheckboxesPermissoes();
};

window.carregarPerfisPermissao = async function() {
    const selectPerfil = document.getElementById('selectPerfilPermissao');
    if (!selectPerfil) return;

    const filialId = window.filialContextoPermissao;
    if (filialId === undefined) {
        selectPerfil.innerHTML = '<option value="" disabled selected>-- Aguardando Filial --</option>';
        return;
    }

    try {
        let query = supabaseClient.from('cargos')
            .select('id, nome, filial_id, nivel_acesso')
            .eq('status', 'Ativo')
            .order('nome');

        if (filialId !== null && filialId !== 'CENTRAL') {
            query = query.eq('filial_id', parseInt(filialId, 10));
        } else {
            query = query.is('filial_id', null);
        }

        const { data, error } = await query;
        if (error) throw error;

        let options = '<option value="" disabled selected>-- Selecione o Cargo --</option>';

        if (data && data.length > 0) {
            const cargosAgrupados = {};
            data.forEach(cargo => {
                if (!cargosAgrupados[cargo.nome]) {
                    cargosAgrupados[cargo.nome] = { ids: [], role: cargo.nivel_acesso };
                }
                cargosAgrupados[cargo.nome].ids.push(cargo.id);
            });

            for (const [nome, info] of Object.entries(cargosAgrupados)) {
                const idsAgrupados = info.ids.join(',');
                options += `<option value="${idsAgrupados}" data-role="${info.role}">${nome}</option>`;
            }
        } else {
            options = '<option value="" disabled selected>Nenhum Cargo Encontrado nesta Filial</option>';
        }

        selectPerfil.innerHTML = options;
    } catch (error) {
        console.error("Erro ao puxar cargos da matriz:", error);
        selectPerfil.innerHTML = '<option value="" disabled selected>Erro ao carregar Organograma</option>';
    }
};

window.mudarTipoPermissao = async function(tipo) {
    const selectCargo = document.getElementById('selectPerfilPermissao');
    const selectUser = document.getElementById('selectUsuarioPermissao');
    const lblAlvo = document.getElementById('labelAlvoPermissao');

    if (tipo === 'perfil') {
        if (selectCargo) selectCargo.style.display = 'block';
        if (selectUser) selectUser.style.display = 'none';
        if (lblAlvo) lblAlvo.textContent = 'Cargo Selecionado';
    } else {
        if (selectCargo) selectCargo.style.display = 'none';
        if (selectUser) selectUser.style.display = 'block';
        if (lblAlvo) lblAlvo.textContent = 'Usuário Selecionado';
        await window.carregarSelectUsuariosPermissoes();
    }

    window.resetarFeedbackSalvar();
    await window.carregarCheckboxesPermissoes();
};

window.carregarSelectUsuariosPermissoes = async function() {
    const selectUser = document.getElementById('selectUsuarioPermissao');
    if (!selectUser) return;

    const filialId = window.filialContextoPermissao;
    if (filialId === undefined) {
        selectUser.innerHTML = '<option value="" disabled selected>-- Aguardando Filial --</option>';
        return;
    }

    try {
        const todosUsuarios = await db.getUsuarios('TODAS');
        let usuariosFiltrados = [];

        if (filialId !== null && filialId !== 'CENTRAL') {
            usuariosFiltrados = todosUsuarios.filter(u => u.filial_id == filialId);
        } else {
            usuariosFiltrados = todosUsuarios.filter(u => u.filial_id === null);
        }

        if (!window.isUsuarioGlobalAcessos()) {
            usuariosFiltrados = usuariosFiltrados.filter(u => {
                const isTargetSuperAdmin = (u.role === 'SuperAdmin' || (u.cargos && u.cargos.nivel_acesso === 'SuperAdmin'));
                return !isTargetSuperAdmin;
            });
        }

        usuariosFiltrados.sort((a, b) => (a.username || '').localeCompare(b.username || ''));

        let options = '<option value="" disabled selected>-- Selecione o Usuário --</option>';
        if (usuariosFiltrados.length > 0) {
            usuariosFiltrados.forEach(u => {
                const userName = u.username || 'Desconhecido';
                const roleNome = u.cargos ? u.cargos.nome : (u.role || 'Usuario');
                const cargoIdAttr = u.cargo_id ? `data-cargoid="${u.cargo_id}"` : '';
                options += `<option value="user_${u.id}" ${cargoIdAttr}>${userName} (${roleNome})</option>`;
            });
        } else {
            options = '<option value="" disabled selected>Nenhum usuário encontrado</option>';
        }

        const valorAnterior = selectUser.value;
        selectUser.innerHTML = options;
        if (valorAnterior && Array.from(selectUser.options).some(o => o.value === valorAnterior)) {
            selectUser.value = valorAnterior;
        }
    } catch (e) {
        console.error("Erro ao carregar usuários:", e);
        selectUser.innerHTML = '<option value="" disabled selected>Erro ao carregar</option>';
    }
};

// -------------------------------------------------------------
// RENDERIZAÇÃO DA MATRIZ DE PERMISSÕES
// -------------------------------------------------------------
window.carregarCheckboxesPermissoes = async function() {
    const selectFilialContexto = document.getElementById('selectFilialContextoPermissao');
    const containerFilial = document.getElementById('container-filial-permissao');
    const selectPerfil = document.getElementById('selectPerfilPermissao');
    const selectUsuario = document.getElementById('selectUsuarioPermissao');
    const inputBusca = document.getElementById('buscaPermissoes');
    if (inputBusca) inputBusca.value = '';

    const isSuperOuMatriz4 = (window.currentUser && (window.isUsuarioGlobalAcessos() || window.currentUser.filial_id == 4));

    if (containerFilial && selectFilialContexto && !selectFilialContexto.dataset.inicializado) {
        selectFilialContexto.dataset.inicializado = "true";

        if (isSuperOuMatriz4) {
            containerFilial.style.display = 'block';
            try {
                const filiais = await db.getTodasFiliaisAdmin();
                let options = '<option value="" disabled selected>-- Selecione a Filial --</option>';
                options += '<option value="CENTRAL">ADMINISTRAÇÃO (Corporativo / Global)</option>';
                if (filiais && filiais.length > 0) {
                    filiais.forEach(f => { options += `<option value="${f.id}">${f.nome}</option>`; });
                }
                selectFilialContexto.innerHTML = options;
            } catch (e) { console.error("Erro ao carregar filiais:", e); }

            const cont = document.getElementById('container-permissoes-menus');
            if (cont) {
                cont.innerHTML = `
                    <div style="grid-column: 1 / -1; background: rgba(59, 130, 246, 0.1); color: #60a5fa; padding: 16px 20px; border-radius: 10px; border: 1px solid rgba(59, 130, 246, 0.3);">
                        <i class="fas fa-info-circle"></i> <strong>Selecione uma filial acima para configurar os acessos.</strong>
                    </div>`;
            }
            return;
        } else {
            containerFilial.style.display = 'none';
            window.filialContextoPermissao = window.currentUser.filial_id === null ? 'CENTRAL' : window.currentUser.filial_id;
            if (selectPerfil) selectPerfil.disabled = false;
            if (selectUsuario) selectUsuario.disabled = false;

            await window.carregarPerfisPermissao();
            await window.carregarSelectUsuariosPermissoes();
        }
    }

    if (isSuperOuMatriz4 && (!selectFilialContexto || !selectFilialContexto.value)) {
        return;
    }

    const container = document.getElementById('container-permissoes-menus');
    if (!container || !window.MAPA_MENUS) return;

    const tipo = document.querySelector('input[name="tipoPermissao"]:checked')?.value || 'perfil';
    const alvo = tipo === 'perfil' ? selectPerfil?.value : selectUsuario?.value;

    const btnRestaurar = document.getElementById('btnRestaurarHeranca');
    if (btnRestaurar) {
        btnRestaurar.style.display = (tipo === 'usuario' && alvo) ? 'inline-flex' : 'none';
    }

    let permissoesAtuais = {};
    if (typeof db !== 'undefined' && typeof db.getPermissoesDB === 'function') {
        permissoesAtuais = await db.getPermissoesDB();
    } else if (typeof window.getPermissoes === 'function') {
        permissoesAtuais = window.getPermissoes();
    }

    let meusAcessos = [];
    let baseRoleAcessos = [];
    const isUserMode = (tipo === 'usuario');

    if (alvo) {
        if (!isUserMode) {
            const idRepresentante = alvo.split(',')[0];
            meusAcessos = permissoesAtuais[idRepresentante] || [];
        } else {
            const userOption = selectUsuario.options[selectUsuario.selectedIndex];
            const cargoIdUser = userOption ? userOption.getAttribute('data-cargoid') : null;
            const matchRole = userOption ? userOption.text.match(/\((.*?)\)/) : null;
            const roleNome = matchRole ? matchRole[1] : null;

            if (cargoIdUser && permissoesAtuais[cargoIdUser]) {
                baseRoleAcessos = permissoesAtuais[cargoIdUser];
            } else {
                baseRoleAcessos = permissoesAtuais[roleNome] || [];
            }

            if (!permissoesAtuais[alvo] || permissoesAtuais[alvo].includes('__RESET__')) {
                meusAcessos = [...baseRoleAcessos];
            } else {
                meusAcessos = permissoesAtuais[alvo];
            }
        }
    }

    let html = '';
    if (!alvo) {
        html += `
        <div style="grid-column: 1 / -1; background: rgba(59, 130, 246, 0.1); color: #60a5fa; padding: 15px 20px; border-radius: 10px; border: 1px solid rgba(59, 130, 246, 0.3); display: flex; align-items: center; gap: 14px;">
            <i class="fas fa-info-circle" style="font-size: 1.4rem;"></i>
            <div>
                <strong style="display: block; font-size: 0.98rem;">Selecione um Cargo ou Usuário Acima</strong>
                <span style="font-size: 0.84rem; color: #cbd5e1;">Escolha o alvo para liberar, bloquear ou clonar permissões de módulos.</span>
            </div>
        </div>`;
    }

    const setores = [...new Set(window.MAPA_MENUS.map(m => m.setor))];

    setores.forEach((setor, index) => {
        if (setor === 'Global') return;

        // Oculta totalmente Tecnologia (para não-SuperAdmin) e Executivo (para outras filiais / não-Admin)
        if (setor === 'Tecnologia' && !window.isSuperAdminAcessos()) return;
        if (setor === 'Executivo' && !window.isAdminOuSuperAcessos()) return;

        const podeEditarSetor = window.podeGerenciarSetorAcesso(setor);
        const masterDisabled = (!alvo || !podeEditarSetor) ? 'disabled' : '';
        const menusDoSetor = window.MAPA_MENUS.filter(m => m.setor === setor);

        let badgeSetor = '';
        if (setor === 'Tecnologia') badgeSetor = `<span class="badge-restrito">SuperAdmin</span>`;
        else if (setor === 'Executivo') badgeSetor = `<span class="badge-restrito">Admin</span>`;

        html += `
        <div class="permissao-card" id="card-setor-${index}" data-setor="${setor}">
            <div class="permissao-header">
                <div class="permissao-header-left">
                    <div class="permissao-icon-box"><i class="${window.getIconSetor(setor)}"></i></div>
                    <span>${setor}</span>
                    ${badgeSetor}
                </div>
                <div style="display:flex; align-items:center; gap:8px;">
                    <span class="permissao-counter" id="counter-setor-${index}">0/${menusDoSetor.length}</span>
                    <input type="checkbox" class="chk-master" title="Marcar/Desmarcar todo o setor" ${masterDisabled} onclick="window.toggleTodosCard(${index}, this)">
                </div>
            </div>
            <div style="display: flex; flex-direction: column; gap: 7px; flex: 1;">`;

        menusDoSetor.forEach(menu => {
            const isChecked = meusAcessos.includes(menu.id);
            const checkedAttr = isChecked ? 'checked' : '';
            const disabledLogic = (!alvo || !podeEditarSetor);
            const disabled = disabledLogic ? 'disabled' : '';
            const disabledClass = disabled ? 'disabled-item' : '';

            let extraInfo = '';
            let badgeHtml = '';

            if (isUserMode && alvo) {
                const isOnBaseRole = baseRoleAcessos.includes(menu.id);
                const temRegraEspecifica = permissoesAtuais[alvo] && !permissoesAtuais[alvo].includes('__RESET__');

                if (temRegraEspecifica) {
                    if (isChecked && !isOnBaseRole) {
                        badgeHtml = `<span class="badge-excecao" title="Exceção concedida a este usuário"><i class="fas fa-plus"></i> Exceção</span>`;
                    }
                } else if (isChecked) {
                    badgeHtml = `<span class="badge-herdado" title="Herdado automaticamente do cargo"><i class="fas fa-link"></i> Herdado</span>`;
                }
            }

            if (!alvo) {
                extraInfo = ' title="Selecione um Cargo ou Usuário primeiro"';
            } else if (!podeEditarSetor) {
                extraInfo = ' title="Apenas o Administrador Global pode alterar este acesso"';
            }

            html += `
                <label class="permissao-item ${disabledClass}" ${extraInfo}>
                    <input type="checkbox" class="chk-permissao" value="${menu.id}" ${checkedAttr} ${disabled} onchange="window.registrarMudancaAcesso(); window.atualizarHighlightCards();">
                    <div class="permissao-item-icon">
                        <i class="${menu.icon}"></i>
                    </div>
                    <span style="flex: 1; font-weight: 500;">${menu.label}</span>
                    ${badgeHtml}
                </label>`;
        });

        html += `</div></div>`;
    });

    container.innerHTML = html;
    window.atualizarHighlightCards();
};

// -------------------------------------------------------------
// BUSCA, SELEÇÃO EM MASSA E CLONAGEM DE PERMISSÕES
// -------------------------------------------------------------
window.filtrarPermissoes = function(termo) {
    const q = (termo || '').toLowerCase().trim();
    document.querySelectorAll('.permissao-card').forEach(card => {
        let hasVisibleItem = false;
        const tituloSetor = (card.getAttribute('data-setor') || '').toLowerCase();

        card.querySelectorAll('.permissao-item').forEach(item => {
            const text = item.innerText.toLowerCase();
            if (!q || text.includes(q) || tituloSetor.includes(q)) {
                item.style.display = 'flex';
                hasVisibleItem = true;
            } else {
                item.style.display = 'none';
            }
        });

        card.style.display = hasVisibleItem ? 'flex' : 'none';
    });
};

window.toggleTodosCard = function(setorIndex, btnMaster) {
    const card = document.getElementById(`card-setor-${setorIndex}`);
    if (!card) return;

    const checks = card.querySelectorAll('.chk-permissao:not([disabled])');
    const isChecked = btnMaster.checked;

    checks.forEach(chk => {
        if (chk.parentElement && chk.parentElement.style.display !== 'none') {
            chk.checked = isChecked;
        }
    });

    window.registrarMudancaAcesso();
    window.atualizarHighlightCards();
};

window.marcarDesmarcarTodosSetores = function(marcar) {
    const checks = document.querySelectorAll('#container-permissoes-menus .chk-permissao:not([disabled])');
    if (checks.length === 0) {
        if (typeof window.notificarConfig === 'function') {
            window.notificarConfig('Selecione um Cargo ou Usuário primeiro.', 'warning');
        }
        return;
    }

    checks.forEach(chk => {
        if (chk.closest('.permissao-card')?.style.display !== 'none' && chk.parentElement?.style.display !== 'none') {
            chk.checked = !!marcar;
        }
    });

    window.registrarMudancaAcesso();
    window.atualizarHighlightCards();
};

window.abrirClonarPermissoes = async function() {
    const tipo = document.querySelector('input[name="tipoPermissao"]:checked')?.value || 'perfil';
    const alvoAtual = tipo === 'perfil'
        ? document.getElementById('selectPerfilPermissao')?.value
        : document.getElementById('selectUsuarioPermissao')?.value;

    if (!alvoAtual) {
        if (typeof window.notificarConfig === 'function') {
            window.notificarConfig('Selecione primeiro o Cargo ou Usuário que receberá as permissões.', 'warning');
        }
        return;
    }

    const selectOrigemEl = tipo === 'perfil'
        ? document.getElementById('selectPerfilPermissao')
        : document.getElementById('selectUsuarioPermissao');

    const opcoes = {};
    Array.from(selectOrigemEl.options).forEach(opt => {
        if (opt.value && opt.value !== alvoAtual) {
            opcoes[opt.value] = opt.text;
        }
    });

    if (Object.keys(opcoes).length === 0) {
        if (typeof window.notificarConfig === 'function') {
            window.notificarConfig('Não há outro cargo ou usuário disponível nesta filial para clonar.', 'info');
        }
        return;
    }

    if (typeof Swal === 'undefined') return;

    const { value: chaveOrigem } = await Swal.fire({
        title: 'Clonar Permissões',
        text: 'Escolha de quem deseja copiar a matriz de telas:',
        input: 'select',
        inputOptions: opcoes,
        inputPlaceholder: 'Selecione a origem...',
        showCancelButton: true,
        confirmButtonText: 'Aplicar Cópia',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#2563eb',
        background: '#1e293b',
        color: '#f8fafc'
    });

    if (!chaveOrigem) return;

    const permissoesDB = await db.getPermissoesDB();
    const idBusca = chaveOrigem.includes(',') ? chaveOrigem.split(',')[0] : chaveOrigem;
    let listaOrigem = permissoesDB[idBusca] || [];

    // Se for usuário sem exceção própria, clona a herança do cargo dele
    if (chaveOrigem.startsWith('user_') && (!listaOrigem.length || listaOrigem.includes('__RESET__'))) {
        const optOrigem = Array.from(selectOrigemEl.options).find(o => o.value === chaveOrigem);
        const cargoId = optOrigem?.getAttribute('data-cargoid');
        if (cargoId && permissoesDB[cargoId]) listaOrigem = permissoesDB[cargoId];
    }

    document.querySelectorAll('#container-permissoes-menus .chk-permissao:not([disabled])').forEach(chk => {
        chk.checked = listaOrigem.includes(chk.value);
    });

    window.registrarMudancaAcesso();
    window.atualizarHighlightCards();

    if (typeof window.notificarConfig === 'function') {
        window.notificarConfig('Permissões copiadas! Revise e clique em Salvar Modificações.', 'info');
    }
};

window.atualizarHighlightCards = function() {
    let totalMarcadosGlobal = 0;

    document.querySelectorAll('.permissao-card').forEach(card => {
        const checks = Array.from(card.querySelectorAll('.chk-permissao'));
        const marcados = checks.filter(c => c.checked).length;
        totalMarcadosGlobal += marcados;

        card.classList.toggle('card-active', marcados > 0);

        const idx = card.id.replace('card-setor-', '');
        const counterEl = document.getElementById(`counter-setor-${idx}`);
        if (counterEl) {
            counterEl.textContent = `${marcados}/${checks.length}`;
            counterEl.classList.toggle('has-items', marcados > 0);
        }

        const masterCheck = card.querySelector('.chk-master');
        if (masterCheck) {
            const allEnabled = checks.filter(c => !c.disabled);
            masterCheck.checked = allEnabled.length > 0 && allEnabled.every(c => c.checked);
        }
    });

    const resumoEl = document.getElementById('resumoMenusMarcados');
    if (resumoEl) {
        resumoEl.innerHTML = `<i class="fas fa-layer-group" style="color: #38bdf8;"></i> ${totalMarcadosGlobal} tela(s) liberada(s)`;
    }
};

// -------------------------------------------------------------
// SALVAMENTO E RESTAURAÇÃO COM PRESERVAÇÃO DE SETORES RESTRITOS
// -------------------------------------------------------------
window.restaurarHeranca = async function() {
    const alvo = document.getElementById('selectUsuarioPermissao')?.value;
    if (!alvo) return;

    const ok = typeof window.confirmarConfig === 'function'
        ? await window.confirmarConfig('Restaurar Herança', 'Deseja apagar as exceções individuais e fazer este usuário herdar os acessos padrão do cargo?', 'Restaurar', '#f59e0b')
        : confirm('Deseja restaurar o padrão do cargo para este usuário?');

    if (!ok) return;

    try {
        await db.updatePermissoesDB(alvo, ['__RESET__']);
        if (window.permissoesGlobais) window.permissoesGlobais[alvo] = ['__RESET__'];

        if (typeof window.registrarLogAuditoria === 'function') {
            const selUser = document.getElementById('selectUsuarioPermissao');
            const labelAlvo = selUser && selUser.selectedIndex >= 0 ? selUser.options[selUser.selectedIndex].text : alvo;
            window.registrarLogAuditoria('Matriz de Acessos', 'Restauração de Herança', `Exceções individuais removidas para ${labelAlvo}.`, 'Alerta');
        }

        if (typeof window.notificarConfig === 'function') {
            window.notificarConfig('Herança restaurada com sucesso!', 'success');
        }
        window.resetarFeedbackSalvar();
        await window.carregarCheckboxesPermissoes();
        if (typeof window.renderizarUsuarios === 'function') window.renderizarUsuarios();
    } catch (e) {
        console.error("Erro ao resetar herança:", e);
        if (typeof window.notificarConfig === 'function') window.notificarConfig('Erro ao restaurar herança.', 'error');
    }
};

window.salvarPermissoes = async function() {
    try {
        const tipo = document.querySelector('input[name="tipoPermissao"]:checked')?.value || 'perfil';
        const alvo = tipo === 'perfil'
            ? document.getElementById('selectPerfilPermissao')?.value
            : document.getElementById('selectUsuarioPermissao')?.value;

        if (!alvo) {
            if (typeof window.notificarConfig === 'function') {
                window.notificarConfig(`Selecione um ${tipo === 'perfil' ? 'cargo' : 'usuário'} na lista primeiro.`, 'warning');
            }
            return;
        }

        // Coleta apenas os checkboxes visíveis/editáveis marcados
        const novasPermissoesSet = new Set();
        document.querySelectorAll('.chk-permissao').forEach(chk => {
            if (chk.checked) novasPermissoesSet.add(chk.value);
        });

        // Preserva permissões de setores restritos que não são gerenciáveis pelo operador atual
        const permissoesDBAtual = await db.getPermissoesDB();
        const chaveBase = tipo === 'perfil' ? alvo.split(',')[0] : alvo;
        const existentes = Array.isArray(permissoesDBAtual[chaveBase]) ? permissoesDBAtual[chaveBase] : [];

        const idsRestritosAoOperador = new Set(
            (window.MAPA_MENUS || [])
                .filter(m => !window.podeGerenciarSetorAcesso(m.setor))
                .map(m => m.id)
        );

        existentes.forEach(idMenu => {
            if (idsRestritosAoOperador.has(idMenu)) {
                novasPermissoesSet.add(idMenu);
            }
        });

        const novasPermissoes = Array.from(novasPermissoesSet);

        if (tipo === 'usuario' && novasPermissoes.length === 0) {
            const resetar = typeof window.confirmarConfig === 'function'
                ? await window.confirmarConfig('Nenhuma tela marcada', 'Deseja remover as exceções deste usuário para que ele volte a herdar o padrão do cargo?', 'Sim, Herdar do Cargo', '#2563eb')
                : confirm('Nenhuma tela marcada. Deseja fazer este usuário voltar a herdar o padrão do cargo?');

            if (resetar) {
                novasPermissoes.push('__RESET__');
            } else {
                return;
            }
        }

        if (typeof db.updatePermissoesDB !== 'function') {
            if (typeof window.notificarConfig === 'function') window.notificarConfig('Função db.updatePermissoesDB não encontrada.', 'error');
            return;
        }

        if (tipo === 'perfil') {
            const selectPerfil = document.getElementById('selectPerfilPermissao');
            const cargoOption = selectPerfil.options[selectPerfil.selectedIndex];
            const nomeCargoLog = cargoOption ? cargoOption.text : alvo;

            // Salva isoladamente apenas nos IDs do cargo desta filial (não sobrescreve role global entre filiais)
            const idsParaAtualizar = alvo.split(',').map(id => id.trim()).filter(Boolean);
            for (const id of idsParaAtualizar) {
                await db.updatePermissoesDB(id, novasPermissoes);
                if (window.permissoesGlobais) window.permissoesGlobais[id] = novasPermissoes;
            }

            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria('Matriz de Acessos', 'Edição de Cargo', `Permissões atualizadas para o cargo "${nomeCargoLog}" (Filial contexto: ${window.filialContextoPermissao || 'N/A'} | ${novasPermissoes.length} telas).`, 'Alerta');
            }

            // Verifica usuários do cargo que têm exceções individuais
            try {
                const todosUsuarios = await db.getUsuarios('TODAS');
                const usuariosComExcecao = (todosUsuarios || []).filter(u => {
                    const pertence = u.cargo_id && idsParaAtualizar.includes(String(u.cargo_id));
                    if (!pertence) return false;
                    const regrasUser = permissoesDBAtual[`user_${u.id}`];
                    return Array.isArray(regrasUser) && regrasUser.length > 0 && !regrasUser.includes('__RESET__');
                });

                if (usuariosComExcecao.length > 0) {
                    const nomes = usuariosComExcecao.map(u => u.username).join(', ');
                    const sincronizar = typeof window.confirmarConfig === 'function'
                        ? await window.confirmarConfig(
                            `${usuariosComExcecao.length} usuário(s) com exceção`,
                            `Os seguintes usuários possuem regras individuais que bloqueiam a herança: ${nomes}. Deseja aplicar a nova matriz do cargo para todos eles agora?`,
                            'Sincronizar Todos',
                            '#2563eb'
                        )
                        : confirm(`Aplicar a nova matriz do cargo também para os usuários com exceção (${nomes})?`);

                    if (sincronizar) {
                        for (const u of usuariosComExcecao) {
                            const chaveUser = `user_${u.id}`;
                            await db.updatePermissoesDB(chaveUser, ['__RESET__']);
                            if (window.permissoesGlobais) window.permissoesGlobais[chaveUser] = ['__RESET__'];
                        }
                    }
                }
            } catch (errSync) {
                console.warn("Aviso ao sincronizar exceções do cargo:", errSync);
            }
        } else {
            await db.updatePermissoesDB(alvo, novasPermissoes);
            if (window.permissoesGlobais) window.permissoesGlobais[alvo] = novasPermissoes;

            if (typeof window.registrarLogAuditoria === 'function') {
                const selUser = document.getElementById('selectUsuarioPermissao');
                const labelUser = selUser && selUser.selectedIndex >= 0 ? selUser.options[selUser.selectedIndex].text : alvo;
                window.registrarLogAuditoria('Matriz de Acessos', 'Exceção Individual', `Permissões individuais atualizadas para ${labelUser} (${novasPermissoes.length} telas).`, 'Alerta');
            }
        }

        if (typeof window.notificarConfig === 'function') {
            window.notificarConfig('Permissões salvas e sincronizadas com sucesso!', 'success');
        }
        window.resetarFeedbackSalvar();
        await window.carregarCheckboxesPermissoes();

        if (typeof window.renderizarUsuarios === 'function') await window.renderizarUsuarios();
        if (typeof window.renderizarMenu === 'function') window.renderizarMenu();
    } catch (error) {
        console.error("Erro ao salvar permissões:", error);
        if (typeof window.notificarConfig === 'function') window.notificarConfig('Erro ao salvar as permissões.', 'error');
    }
};