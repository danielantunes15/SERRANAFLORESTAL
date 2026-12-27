// ==================== MÓDULO: MATRIZ DE ACESSOS E AÇÕES GRANULARES (FASE 2 - RBAC) ====================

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

window.isSuperAdminOuMatrizAcessos = function() {
    if (!window.currentUser) return false;
    return (
        window.currentUser.role === 'SuperAdmin' ||
        window.currentUser.filial_id === null ||
        window.currentUser.is_global_session === true ||
        String(window.currentUser.filial_id) === '4'
    );
};

// Verifica se o operador logado pode ver/atribuir um determinado setor na matriz
window.podeGerenciarSetorAcesso = function(setor) {
    if (setor === 'Tecnologia') return window.isSuperAdminAcessos();
    if (setor === 'Executivo') return window.isSuperAdminOuMatrizAcessos();
    if (setor === 'Gerencial') return window.isUsuarioGlobalAcessos();
    return true;
};

window.__presetPadraoMatriz = 'operacional';

const ACOES_CHIPS_MATRIZ = [
    { key: 'criar',   label: 'Criar',   icon: 'fas fa-plus' },
    { key: 'editar',  label: 'Editar',  icon: 'fas fa-pen' },
    { key: 'excluir', label: 'Excluir', icon: 'fas fa-trash' },
    { key: 'aprovar', label: 'Aprovar', icon: 'fas fa-check' },
    { key: 'assinar', label: 'Assinar', icon: 'fas fa-signature' }
];

function obterPresetAcoes(presetKey) {
    const presets = window.PRESETS_PERMISSAO || {
        leitura:     { ver: true, criar: false, editar: false, excluir: false, aprovar: false, assinar: false },
        operacional: { ver: true, criar: true,  editar: true,  excluir: false, aprovar: false, assinar: false },
        gestor:      { ver: true, criar: true,  editar: true,  excluir: false, aprovar: true,  assinar: true  },
        total:       { ver: true, criar: true,  editar: true,  excluir: true,  aprovar: true,  assinar: true  }
    };
    return { ...(presets[presetKey] || presets.operacional) };
}

function extrairUserIdPuro(valorAlvo) {
    return String(valorAlvo || '').replace(/^user_/, '').trim();
}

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
                const roleAttr = u.role ? `data-role="${u.role}"` : '';
                options += `<option value="user_${u.id}" ${cargoIdAttr} ${roleAttr}>${userName} (${roleNome})</option>`;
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
// RESOLUÇÃO DAS AÇÕES GRANULARES DO ALVO SELECIONADO
// -------------------------------------------------------------
async function carregarMapaAcoesAlvo(isUserMode, alvo, selectPerfil, selectUsuario, permissoesPerfis) {
    let meusMenus = [];
    let baseRoleMenus = [];
    let acoesMapa = {};
    let baseRoleAcoes = {};
    let temRegraEspecificaUser = false;

    const getAcoesDB = (typeof db !== 'undefined' && typeof db.getPermissoesAcoesDoAlvo === 'function')
        ? (tipo, id) => db.getPermissoesAcoesDoAlvo(tipo, id)
        : async () => ({});

    if (!alvo) {
        return { meusMenus, baseRoleMenus, acoesMapa, baseRoleAcoes, temRegraEspecificaUser };
    }

    if (!isUserMode) {
        const idRepresentante = alvo.split(',')[0].trim();
        const optCargo = selectPerfil.options[selectPerfil.selectedIndex];
        const roleCargo = optCargo ? optCargo.getAttribute('data-role') : '';
        const isGestorRole = ['SuperAdmin', 'Admin', 'Gerente'].includes(roleCargo);

        meusMenus = Array.isArray(permissoesPerfis[idRepresentante]) ? [...permissoesPerfis[idRepresentante]] : [];
        const acoesDB = await getAcoesDB('cargo', idRepresentante);

        if (acoesDB && Object.keys(acoesDB).length > 0) {
            acoesMapa = { ...acoesDB };
            Object.keys(acoesDB).forEach(modId => {
                if (acoesDB[modId].ver && !meusMenus.includes(modId)) meusMenus.push(modId);
            });
        }
        meusMenus.forEach(modId => {
            if (modId && modId !== '__RESET__' && !acoesMapa[modId]) {
                acoesMapa[modId] = typeof window.normalizarAcoesModulo === 'function'
                    ? window.normalizarAcoesModulo(null, true, isGestorRole)
                    : obterPresetAcoes(isGestorRole ? 'gestor' : 'operacional');
            }
        });
    } else {
        const userIdPuro = extrairUserIdPuro(alvo);
        const userOption = selectUsuario.options[selectUsuario.selectedIndex];
        const cargoIdUser = userOption ? userOption.getAttribute('data-cargoid') : null;
        const roleUser = userOption ? (userOption.getAttribute('data-role') || '') : '';
        const matchRole = userOption ? userOption.text.match(/\((.*?)\)/) : null;
        const roleNome = matchRole ? matchRole[1] : null;
        const isGestorRole = ['SuperAdmin', 'Admin', 'Gerente'].includes(roleUser);

        if (cargoIdUser && Array.isArray(permissoesPerfis[cargoIdUser])) {
            baseRoleMenus = [...permissoesPerfis[cargoIdUser]];
        } else if (roleNome && Array.isArray(permissoesPerfis[roleNome])) {
            baseRoleMenus = [...permissoesPerfis[roleNome]];
        }

        if (cargoIdUser) {
            baseRoleAcoes = await getAcoesDB('cargo', String(cargoIdUser));
        }
        baseRoleMenus.forEach(modId => {
            if (modId && modId !== '__RESET__' && !baseRoleAcoes[modId]) {
                baseRoleAcoes[modId] = typeof window.normalizarAcoesModulo === 'function'
                    ? window.normalizarAcoesModulo(null, true, isGestorRole)
                    : obterPresetAcoes(isGestorRole ? 'gestor' : 'operacional');
            }
        });

        const acoesUserDB = await getAcoesDB('usuario', userIdPuro);
        const temLegadoUser = Array.isArray(permissoesPerfis[alvo]) && !permissoesPerfis[alvo].includes('__RESET__');
        const temGranularUser = acoesUserDB && Object.keys(acoesUserDB).length > 0;
        temRegraEspecificaUser = temLegadoUser || temGranularUser;

        if (!temRegraEspecificaUser) {
            meusMenus = [...baseRoleMenus];
            acoesMapa = { ...baseRoleAcoes };
        } else {
            meusMenus = temLegadoUser ? [...permissoesPerfis[alvo]] : [];
            acoesMapa = { ...acoesUserDB };
            Object.keys(acoesUserDB).forEach(modId => {
                if (acoesUserDB[modId].ver && !meusMenus.includes(modId)) meusMenus.push(modId);
            });
            meusMenus.forEach(modId => {
                if (modId && modId !== '__RESET__' && !acoesMapa[modId]) {
                    acoesMapa[modId] = baseRoleAcoes[modId]
                        ? { ...baseRoleAcoes[modId] }
                        : (typeof window.normalizarAcoesModulo === 'function'
                            ? window.normalizarAcoesModulo(null, true, isGestorRole)
                            : obterPresetAcoes(isGestorRole ? 'gestor' : 'operacional'));
                }
            });
        }
    }

    return { meusMenus, baseRoleMenus, acoesMapa, baseRoleAcoes, temRegraEspecificaUser };
}

// -------------------------------------------------------------
// RENDERIZAÇÃO DA MATRIZ DE PERMISSÕES (MENUS + AÇÕES)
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
                        <i class="fas fa-info-circle"></i> <strong>Selecione uma filial acima para configurar os acessos e ações.</strong>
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

    let permissoesPerfis = {};
    if (typeof db !== 'undefined' && typeof db.getPermissoesDB === 'function') {
        permissoesPerfis = await db.getPermissoesDB();
    } else if (typeof window.getPermissoes === 'function') {
        permissoesPerfis = window.getPermissoes();
    }

    const isUserMode = (tipo === 'usuario');
    const { meusMenus, baseRoleMenus, acoesMapa, baseRoleAcoes, temRegraEspecificaUser } =
        await carregarMapaAcoesAlvo(isUserMode, alvo, selectPerfil, selectUsuario, permissoesPerfis);

    let html = '';
    if (!alvo) {
        html += `
        <div style="grid-column: 1 / -1; background: rgba(59, 130, 246, 0.1); color: #60a5fa; padding: 15px 20px; border-radius: 10px; border: 1px solid rgba(59, 130, 246, 0.3); display: flex; align-items: center; gap: 14px;">
            <i class="fas fa-info-circle" style="font-size: 1.4rem;"></i>
            <div>
                <strong style="display: block; font-size: 0.98rem;">Selecione um Cargo ou Usuário Acima</strong>
                <span style="font-size: 0.84rem; color: #cbd5e1;">Escolha o alvo para liberar telas e configurar ações granulares (Ver, Criar, Editar, Excluir, Aprovar e Assinar).</span>
            </div>
        </div>`;
    }

    const setores = [...new Set(window.MAPA_MENUS.map(m => m.setor))];

    setores.forEach((setor, index) => {
        if (setor === 'Global') return;

        if (setor === 'Tecnologia' && !window.isSuperAdminAcessos()) return;
        if (setor === 'Executivo' && !window.isSuperAdminOuMatrizAcessos()) return;

        const podeEditarSetor = window.podeGerenciarSetorAcesso(setor);
        const masterDisabled = (!alvo || !podeEditarSetor) ? 'disabled' : '';
        const menusDoSetor = window.MAPA_MENUS.filter(m => m.setor === setor);

        let badgeSetor = '';
        if (setor === 'Tecnologia') badgeSetor = `<span class="badge-restrito">SuperAdmin</span>`;
        else if (setor === 'Executivo') badgeSetor = `<span class="badge-restrito">SuperAdmin / Matriz</span>`;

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
            <div style="display: flex; flex-direction: column; gap: 8px; flex: 1;">`;

        menusDoSetor.forEach(menu => {
            const acoesItem = acoesMapa[menu.id] || { ver: false, criar: false, editar: false, excluir: false, aprovar: false, assinar: false };
            const isChecked = meusMenus.includes(menu.id) || !!acoesItem.ver;
            const checkedAttr = isChecked ? 'checked' : '';
            const disabledLogic = (!alvo || !podeEditarSetor);
            const disabled = disabledLogic ? 'disabled' : '';
            const disabledClass = disabled ? 'disabled-item' : '';

            let extraInfo = '';
            let badgeHtml = '';

            if (isUserMode && alvo) {
                const isOnBaseRole = baseRoleMenus.includes(menu.id);
                const acBase = baseRoleAcoes[menu.id];
                const difAcoes = isChecked && acBase && ACOES_CHIPS_MATRIZ.some(a => !!acoesItem[a.key] !== !!acBase[a.key]);

                if (temRegraEspecificaUser) {
                    if ((isChecked && !isOnBaseRole) || difAcoes) {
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

            const chipsHtml = ACOES_CHIPS_MATRIZ.map(ac => {
                const acAtiva = isChecked && !!acoesItem[ac.key];
                return `
                    <label class="acao-chip chip-${ac.key} ${acAtiva ? 'active' : ''} ${disabled ? 'chip-disabled' : ''}" title="${ac.label} em ${menu.label}">
                        <input type="checkbox"
                               class="chk-acao"
                               data-modulo="${menu.id}"
                               data-acao="${ac.key}"
                               ${acAtiva ? 'checked' : ''}
                               ${disabled}
                               onchange="window.aoAlterarChipAcao(this)">
                        <i class="${ac.icon}" style="font-size:0.62rem;"></i> ${ac.label}
                    </label>`;
            }).join('');

            html += `
                <div class="permissao-item-wrap ${isChecked ? 'is-checked' : ''} ${disabledClass}" data-modulo-wrap="${menu.id}" ${extraInfo}>
                    <label class="permissao-item-top">
                        <input type="checkbox" class="chk-permissao" value="${menu.id}" ${checkedAttr} ${disabled} onchange="window.aoAlternarModuloMatriz(this)">
                        <div class="permissao-item-icon">
                            <i class="${menu.icon}"></i>
                        </div>
                        <span style="flex: 1; font-weight: 500;">${menu.label}</span>
                        <span class="badge-nivel-acesso" data-nivel-modulo="${menu.id}" style="${isChecked ? '' : 'display:none;'}"></span>
                        ${badgeHtml}
                    </label>
                    <div class="permissao-acoes-bar ${isChecked ? '' : 'hidden-acoes'}" data-acoes-bar="${menu.id}">
                        ${chipsHtml}
                    </div>
                </div>`;
        });

        html += `</div></div>`;
    });

    container.innerHTML = html;
    window.atualizarHighlightCards();
};

// -------------------------------------------------------------
// INTERAÇÕES GRANULARES (TOGGLE DE MÓDULO, CHIPS E PRESETS)
// -------------------------------------------------------------
function aplicarAcoesNoModuloDOM(moduloId, acoesObj) {
    const wrap = document.querySelector(`.permissao-item-wrap[data-modulo-wrap="${moduloId}"]`);
    if (!wrap) return;
    const bar = wrap.querySelector('.permissao-acoes-bar');
    const ver = !!(acoesObj && acoesObj.ver);

    wrap.classList.toggle('is-checked', ver);
    if (bar) bar.classList.toggle('hidden-acoes', !ver);

    wrap.querySelectorAll('.chk-acao').forEach(chkAc => {
        const key = chkAc.getAttribute('data-acao');
        const marcado = ver && !!(acoesObj && acoesObj[key]);
        chkAc.checked = marcado;
        if (chkAc.parentElement) chkAc.parentElement.classList.toggle('active', marcado);
    });
}

window.aoAlternarModuloMatriz = function(chkModulo) {
    const moduloId = chkModulo.value;
    if (chkModulo.checked) {
        aplicarAcoesNoModuloDOM(moduloId, obterPresetAcoes(window.__presetPadraoMatriz));
    } else {
        aplicarAcoesNoModuloDOM(moduloId, { ver: false });
    }
    window.registrarMudancaAcesso();
    window.atualizarHighlightCards();
};

window.aoAlterarChipAcao = function(chkAcao) {
    if (chkAcao.parentElement) {
        chkAcao.parentElement.classList.toggle('active', chkAcao.checked);
    }
    window.registrarMudancaAcesso();
    window.atualizarHighlightCards();
};

window.aplicarPresetMatriz = function(presetKey) {
    window.__presetPadraoMatriz = presetKey;

    document.querySelectorAll('.cfg-preset-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-preset') === presetKey);
    });

    const presetsObj = obterPresetAcoes(presetKey);
    const checksMarcados = Array.from(document.querySelectorAll('#container-permissoes-menus .chk-permissao:checked:not([disabled])'));

    if (checksMarcados.length === 0) {
        if (typeof window.notificarConfig === 'function') {
            window.notificarConfig(`Perfil padrão "${presetKey.toUpperCase()}" selecionado. Marque as telas desejadas.`, 'info');
        }
        return;
    }

    checksMarcados.forEach(chk => {
        const wrap = chk.closest('.permissao-item-wrap');
        if (wrap && wrap.style.display !== 'none' && wrap.closest('.permissao-card')?.style.display !== 'none') {
            aplicarAcoesNoModuloDOM(chk.value, presetsObj);
        }
    });

    window.registrarMudancaAcesso();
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

        card.querySelectorAll('.permissao-item-wrap').forEach(item => {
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
    const presetAtual = obterPresetAcoes(window.__presetPadraoMatriz);

    checks.forEach(chk => {
        const wrap = chk.closest('.permissao-item-wrap');
        if (wrap && wrap.style.display !== 'none') {
            chk.checked = isChecked;
            aplicarAcoesNoModuloDOM(chk.value, isChecked ? presetAtual : { ver: false });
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

    const presetAtual = obterPresetAcoes(window.__presetPadraoMatriz);
    checks.forEach(chk => {
        const wrap = chk.closest('.permissao-item-wrap');
        if (wrap && wrap.style.display !== 'none' && wrap.closest('.permissao-card')?.style.display !== 'none') {
            chk.checked = !!marcar;
            aplicarAcoesNoModuloDOM(chk.value, marcar ? presetAtual : { ver: false });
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
        title: 'Clonar Permissões (Menus + Ações)',
        text: 'Escolha de quem deseja copiar a matriz completa:',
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
    let acoesOrigem = {};

    if (typeof db.getPermissoesAcoesDoAlvo === 'function') {
        if (chaveOrigem.startsWith('user_')) {
            acoesOrigem = await db.getPermissoesAcoesDoAlvo('usuario', extrairUserIdPuro(chaveOrigem));
            if (Object.keys(acoesOrigem).length === 0) {
                const optOrigem = Array.from(selectOrigemEl.options).find(o => o.value === chaveOrigem);
                const cargoId = optOrigem?.getAttribute('data-cargoid');
                if (cargoId) acoesOrigem = await db.getPermissoesAcoesDoAlvo('cargo', String(cargoId));
            }
        } else {
            acoesOrigem = await db.getPermissoesAcoesDoAlvo('cargo', String(idBusca));
        }
    }

    if (chaveOrigem.startsWith('user_') && (!listaOrigem.length || listaOrigem.includes('__RESET__'))) {
        const optOrigem = Array.from(selectOrigemEl.options).find(o => o.value === chaveOrigem);
        const cargoId = optOrigem?.getAttribute('data-cargoid');
        if (cargoId && permissoesDB[cargoId]) listaOrigem = permissoesDB[cargoId];
    }

    const presetFallback = obterPresetAcoes(window.__presetPadraoMatriz);
    document.querySelectorAll('#container-permissoes-menus .chk-permissao:not([disabled])').forEach(chk => {
        const modId = chk.value;
        const liberado = listaOrigem.includes(modId) || !!(acoesOrigem[modId] && acoesOrigem[modId].ver);
        chk.checked = liberado;
        if (liberado) {
            aplicarAcoesNoModuloDOM(modId, acoesOrigem[modId] || presetFallback);
        } else {
            aplicarAcoesNoModuloDOM(modId, { ver: false });
        }
    });

    window.registrarMudancaAcesso();
    window.atualizarHighlightCards();

    if (typeof window.notificarConfig === 'function') {
        window.notificarConfig('Permissões e ações copiadas! Revise e clique em Salvar Modificações.', 'info');
    }
};

window.atualizarHighlightCards = function() {
    let totalMarcadosGlobal = 0;
    let totalAssinarGlobal = 0;
    let totalAprovarGlobal = 0;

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

        card.querySelectorAll('.permissao-item-wrap').forEach(wrap => {
            const modId = wrap.getAttribute('data-modulo-wrap');
            const chkMod = wrap.querySelector('.chk-permissao');
            const badgeNivel = wrap.querySelector(`[data-nivel-modulo="${modId}"]`);
            if (!chkMod || !badgeNivel) return;

            if (!chkMod.checked) {
                badgeNivel.style.display = 'none';
                return;
            }

            const acoes = { ver: true };
            wrap.querySelectorAll('.chk-acao').forEach(c => {
                acoes[c.getAttribute('data-acao')] = c.checked;
            });
            if (acoes.assinar) totalAssinarGlobal++;
            if (acoes.aprovar) totalAprovarGlobal++;

            const nivel = typeof window.identificarNivelPreset === 'function'
                ? window.identificarNivelPreset(acoes)
                : { key: 'custom', label: 'Custom' };

            badgeNivel.style.display = 'inline-block';
            badgeNivel.className = `badge-nivel-acesso nivel-${nivel.key}`;
            badgeNivel.textContent = nivel.label;
        });
    });

    const resumoEl = document.getElementById('resumoMenusMarcados');
    if (resumoEl) {
        resumoEl.innerHTML = `
            <i class="fas fa-layer-group" style="color: #38bdf8;"></i> ${totalMarcadosGlobal} tela(s)
            <span style="color:#64748b; margin: 0 4px;">•</span>
            <span style="color:#fbbf24;"><i class="fas fa-check-double"></i> ${totalAprovarGlobal} aprovar</span>
            <span style="color:#64748b; margin: 0 4px;">•</span>
            <span style="color:#c084fc;"><i class="fas fa-signature"></i> ${totalAssinarGlobal} assinar</span>
        `;
    }
};

// -------------------------------------------------------------
// SALVAMENTO E RESTAURAÇÃO COM PRESERVAÇÃO DE SETORES RESTRITOS
// -------------------------------------------------------------
window.restaurarHeranca = async function() {
    const alvo = document.getElementById('selectUsuarioPermissao')?.value;
    if (!alvo) return;

    const ok = typeof window.confirmarConfig === 'function'
        ? await window.confirmarConfig('Restaurar Herança', 'Deseja apagar as exceções individuais (menus e ações) e fazer este usuário herdar o padrão do cargo?', 'Restaurar', '#f59e0b')
        : confirm('Deseja restaurar o padrão do cargo para este usuário?');

    if (!ok) return;

    try {
        await db.updatePermissoesDB(alvo, ['__RESET__']);
        if (typeof db.limparPermissoesAcoesAlvo === 'function') {
            await db.limparPermissoesAcoesAlvo('usuario', extrairUserIdPuro(alvo));
        }
        if (window.permissoesGlobais) window.permissoesGlobais[alvo] = ['__RESET__'];

        if (typeof window.registrarLogAuditoria === 'function') {
            const selUser = document.getElementById('selectUsuarioPermissao');
            const labelAlvo = selUser && selUser.selectedIndex >= 0 ? selUser.options[selUser.selectedIndex].text : alvo;
            window.registrarLogAuditoria('Matriz de Acessos', 'Restauração de Herança', `Exceções individuais de menus e ações removidas para ${labelAlvo}.`, 'Alerta');
        }

        if (typeof window.carregarPermissoesUsuarioAtual === 'function') {
            await window.carregarPermissoesUsuarioAtual();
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

        // Coleta módulos marcados e suas ações granulares
        const novasPermissoesSet = new Set();
        const novoMapaAcoes = {};

        document.querySelectorAll('#container-permissoes-menus .permissao-item-wrap').forEach(wrap => {
            const chkMod = wrap.querySelector('.chk-permissao');
            if (!chkMod || !chkMod.checked) return;

            const modId = chkMod.value;
            novasPermissoesSet.add(modId);

            const acoes = { ver: true, criar: false, editar: false, excluir: false, aprovar: false, assinar: false };
            wrap.querySelectorAll('.chk-acao').forEach(c => {
                acoes[c.getAttribute('data-acao')] = !!c.checked;
            });
            novoMapaAcoes[modId] = acoes;
        });

        // Preserva permissões de setores restritos que não são gerenciáveis pelo operador atual
        const permissoesDBAtual = await db.getPermissoesDB();
        const chaveBase = tipo === 'perfil' ? alvo.split(',')[0].trim() : alvo;
        const existentes = Array.isArray(permissoesDBAtual[chaveBase]) ? permissoesDBAtual[chaveBase] : [];

        let acoesExistentes = {};
        if (typeof db.getPermissoesAcoesDoAlvo === 'function') {
            acoesExistentes = await db.getPermissoesAcoesDoAlvo(
                tipo === 'perfil' ? 'cargo' : 'usuario',
                tipo === 'perfil' ? chaveBase : extrairUserIdPuro(alvo)
            );
        }

        const idsRestritosAoOperador = new Set(
            (window.MAPA_MENUS || [])
                .filter(m => !window.podeGerenciarSetorAcesso(m.setor))
                .map(m => m.id)
        );

        existentes.forEach(idMenu => {
            if (idsRestritosAoOperador.has(idMenu)) {
                novasPermissoesSet.add(idMenu);
                if (acoesExistentes[idMenu]) {
                    novoMapaAcoes[idMenu] = acoesExistentes[idMenu];
                } else {
                    novoMapaAcoes[idMenu] = obterPresetAcoes('operacional');
                }
            }
        });

        const novasPermissoes = Array.from(novasPermissoesSet);

        if (tipo === 'usuario' && novasPermissoes.length === 0) {
            const resetar = typeof window.confirmarConfig === 'function'
                ? await window.confirmarConfig('Nenhuma tela marcada', 'Deseja remover as exceções deste usuário para que ele volte a herdar o padrão do cargo?', 'Sim, Herdar do Cargo', '#2563eb')
                : confirm('Nenhuma tela marcada. Deseja fazer este usuário voltar a herdar o padrão do cargo?');

            if (resetar) {
                await db.updatePermissoesDB(alvo, ['__RESET__']);
                if (typeof db.limparPermissoesAcoesAlvo === 'function') {
                    await db.limparPermissoesAcoesAlvo('usuario', extrairUserIdPuro(alvo));
                }
                if (window.permissoesGlobais) window.permissoesGlobais[alvo] = ['__RESET__'];
                if (typeof window.notificarConfig === 'function') window.notificarConfig('Herança restaurada com sucesso!', 'success');
                window.resetarFeedbackSalvar();
                await window.carregarCheckboxesPermissoes();
                if (typeof window.renderizarUsuarios === 'function') await window.renderizarUsuarios();
                return;
            } else {
                return;
            }
        }

        if (typeof db.updatePermissoesDB !== 'function') {
            if (typeof window.notificarConfig === 'function') window.notificarConfig('Função db.updatePermissoesDB não encontrada.', 'error');
            return;
        }

        const totalAssinar = Object.values(novoMapaAcoes).filter(a => a.assinar).length;
        const totalAprovar = Object.values(novoMapaAcoes).filter(a => a.aprovar).length;

        if (tipo === 'perfil') {
            const selectPerfil = document.getElementById('selectPerfilPermissao');
            const cargoOption = selectPerfil.options[selectPerfil.selectedIndex];
            const nomeCargoLog = cargoOption ? cargoOption.text : alvo;

            // Salva isoladamente apenas nos IDs do cargo desta filial (não sobrescreve role global entre filiais)
            const idsParaAtualizar = alvo.split(',').map(id => id.trim()).filter(Boolean);
            for (const id of idsParaAtualizar) {
                await db.updatePermissoesDB(id, novasPermissoes);
                if (typeof db.salvarPermissoesAcoesAlvo === 'function') {
                    await db.salvarPermissoesAcoesAlvo('cargo', id, novoMapaAcoes);
                }
                if (window.permissoesGlobais) window.permissoesGlobais[id] = novasPermissoes;
            }

            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria(
                    'Matriz de Acessos',
                    'Edição de Cargo (Granular)',
                    `Cargo "${nomeCargoLog}" (Filial: ${window.filialContextoPermissao || 'N/A'}) atualizado: ${novasPermissoes.length} tela(s), ${totalAprovar} aprovar, ${totalAssinar} assinar.`,
                    'Alerta'
                );
            }

            // Verifica usuários do cargo que têm exceções individuais
            try {
                const todosUsuarios = await db.getUsuarios('TODAS');
                const mapaExcAcoes = typeof db.getTodosUsuariosComExcecaoAcoes === 'function'
                    ? await db.getTodosUsuariosComExcecaoAcoes()
                    : {};

                const usuariosComExcecao = (todosUsuarios || []).filter(u => {
                    const pertence = u.cargo_id && idsParaAtualizar.includes(String(u.cargo_id));
                    if (!pertence) return false;
                    const regrasUser = permissoesDBAtual[`user_${u.id}`];
                    const temLeg = Array.isArray(regrasUser) && regrasUser.length > 0 && !regrasUser.includes('__RESET__');
                    const temGran = Array.isArray(mapaExcAcoes[String(u.id)]) && mapaExcAcoes[String(u.id)].length > 0;
                    return temLeg || temGran;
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
                            if (typeof db.limparPermissoesAcoesAlvo === 'function') {
                                await db.limparPermissoesAcoesAlvo('usuario', String(u.id));
                            }
                            if (window.permissoesGlobais) window.permissoesGlobais[chaveUser] = ['__RESET__'];
                        }
                    }
                }
            } catch (errSync) {
                console.warn("Aviso ao sincronizar exceções do cargo:", errSync);
            }
        } else {
            await db.updatePermissoesDB(alvo, novasPermissoes);
            if (typeof db.salvarPermissoesAcoesAlvo === 'function') {
                await db.salvarPermissoesAcoesAlvo('usuario', extrairUserIdPuro(alvo), novoMapaAcoes);
            }
            if (window.permissoesGlobais) window.permissoesGlobais[alvo] = novasPermissoes;

            if (typeof window.registrarLogAuditoria === 'function') {
                const selUser = document.getElementById('selectUsuarioPermissao');
                const labelUser = selUser && selUser.selectedIndex >= 0 ? selUser.options[selUser.selectedIndex].text : alvo;
                window.registrarLogAuditoria(
                    'Matriz de Acessos',
                    'Exceção Individual (Granular)',
                    `Exceção atualizada para ${labelUser}: ${novasPermissoes.length} tela(s), ${totalAprovar} aprovar, ${totalAssinar} assinar.`,
                    'Alerta'
                );
            }
        }

        if (typeof window.carregarPermissoesUsuarioAtual === 'function') {
            await window.carregarPermissoesUsuarioAtual();
        }
        if (typeof window.notificarConfig === 'function') {
            window.notificarConfig('Matriz de permissões e ações salva com sucesso!', 'success');
        }
        window.resetarFeedbackSalvar();
        await window.carregarCheckboxesPermissoes();

        if (typeof window.renderizarUsuarios === 'function') await window.renderizarUsuarios();
        if (typeof window.renderizarMenu === 'function') window.renderizarMenu();
    } catch (error) {
        console.error("Erro ao salvar permissões:", error);
        if (typeof window.notificarConfig === 'function') {
            window.notificarConfig(`Erro ao salvar as permissões: ${error.message || 'verifique se o SQL da Fase 2 foi executado.'}`, 'error');
        }
    }
};