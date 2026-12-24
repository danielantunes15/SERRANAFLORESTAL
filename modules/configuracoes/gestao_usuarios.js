// ==================== HUB UNIFICADO: GESTÃO DE USUÁRIOS & DIAGNÓSTICO ====================

let todosUsuariosCache = [];
let listaUsuarios = [];
let listaUsuariosFiltrados = [];
let cacheFiliaisSistema = [];
let cachePermissoesFiliais = {};
let cacheExcecoesAcoesUsuarios = {};
let cacheUsuariosFiliais = null;
let cacheColaboradoresRH = [];
let cacheMapaCargos = {};
let filiaisExtrasSelecionadasEdicao = [];

// Estado de visualização (Pílulas, Acordeão e Paginação)
let filialPillAtiva = 'TODAS';
let paginaAtualUsuarios = 1;
let itensPorPaginaUsuarios = 25;
let filiaisRecolhidas = new Set();

// ==================== HELPERS DE UI (SWEETALERT2 / TOAST) ====================
window.notificarConfig = function(mensagem, tipo = 'success') {
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(mensagem, tipo);
        return;
    }
    if (typeof Swal !== 'undefined') {
        Swal.fire({
            toast: true,
            position: 'top-end',
            icon: tipo === 'error' ? 'error' : (tipo === 'warning' ? 'warning' : (tipo === 'info' ? 'info' : 'success')),
            title: mensagem,
            showConfirmButton: false,
            timer: 3200,
            background: '#1e293b',
            color: '#f8fafc'
        });
        return;
    }
    alert(mensagem);
};

window.confirmarConfig = async function(titulo, texto, textoConfirmar = 'Confirmar', corConfirmar = '#2563eb') {
    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            title: titulo,
            text: texto,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: textoConfirmar,
            cancelButtonText: 'Cancelar',
            confirmButtonColor: corConfirmar,
            cancelButtonColor: '#475569',
            background: '#1e293b',
            color: '#f8fafc'
        });
        return !!res.isConfirmed;
    }
    return confirm(`${titulo}\n\n${texto}`);
};

window.escHtmlConfig = function(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

window.obterIniciaisConfig = function(nome, username) {
    const base = String(nome || username || 'U').trim();
    const partes = base.split(/\s+/).filter(Boolean);
    if (partes.length >= 2) return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
    return base.slice(0, 2).toUpperCase();
};

// ==================== UTILITÁRIOS DE NORMALIZAÇÃO E USERNAME ====================
window.normalizarNomeComparacao = function(texto) {
    if (!texto) return '';
    return String(texto)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .replace(/\s+/g, ' ')
        .toUpperCase();
};

window.gerarUsernamePrimeiroUltimo = function(nomeCompleto) {
    const limpo = window.normalizarNomeComparacao(nomeCompleto).replace(/[^A-Z\s]/g, '');
    if (!limpo) return '';
    const partes = limpo.split(' ').filter(Boolean);
    if (partes.length === 1) return partes[0];
    return `${partes[0]}.${partes[partes.length - 1]}`;
};

window.obterSaudacaoHorario = function() {
    const hora = new Date().getHours();
    if (hora < 12) return 'Bom dia';
    if (hora < 18) return 'Boa tarde';
    return 'Boa noite';
};

// ==================== SEGURANÇA, CPF E IDENTIDADE ====================
window.limparCPF = function(cpf) {
    return String(cpf || '').replace(/\D/g, '').slice(0, 11);
};

window.formatarCPF = function(cpf) {
    const d = window.limparCPF(cpf);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
};

window.mascararCPF = function(cpf) {
    const d = window.limparCPF(cpf);
    if (d.length !== 11) return '';
    return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
};

window.validarCPF = function(cpf) {
    const d = window.limparCPF(cpf);
    if (d.length !== 11) return false;
    if (/^(\d)\1{10}$/.test(d)) return false;

    let soma = 0;
    for (let i = 0; i < 9; i++) soma += parseInt(d.charAt(i), 10) * (10 - i);
    let resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    if (resto !== parseInt(d.charAt(9), 10)) return false;

    soma = 0;
    for (let i = 0; i < 10; i++) soma += parseInt(d.charAt(i), 10) * (11 - i);
    resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    return resto === parseInt(d.charAt(10), 10);
};

window.gerarSenhaProvisoriaSegura = function(tamanho = 8) {
    const maiusculas = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const minusculas = 'abcdefghjkmnpqrstuvwxyz';
    const numeros = '23456789';
    const todos = maiusculas + minusculas + numeros;

    const getRand = (max) => {
        if (window.crypto && window.crypto.getRandomValues) {
            const arr = new Uint32Array(1);
            window.crypto.getRandomValues(arr);
            return arr[0] % max;
        }
        return Math.floor(Math.random() * max);
    };

    const chars = [
        maiusculas[getRand(maiusculas.length)],
        minusculas[getRand(minusculas.length)],
        numeros[getRand(numeros.length)],
        numeros[getRand(numeros.length)]
    ];
    while (chars.length < tamanho) {
        chars.push(todos[getRand(todos.length)]);
    }
    for (let i = chars.length - 1; i > 0; i--) {
        const j = getRand(i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
};

window.hashSenhaSHA256 = async function(senha) {
    const msgBuffer = new TextEncoder().encode(String(senha || ''));
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
};

window.avaliarIdentidadeUsuario = function(u) {
    const pendencias = [];
    if (!u) return { validado: false, pendencias: ['Cadastro inválido'] };
    const temVinculoRH = u.colaborador_id !== null && u.colaborador_id !== undefined && String(u.colaborador_id).trim() !== '';
    const temCpfValido = window.validarCPF(u.cpf);

    if (!temVinculoRH) pendencias.push('Sem vínculo RH');
    if (!temCpfValido) pendencias.push('CPF ausente/inválido');
    if (u.primeiro_acesso) pendencias.push('1º acesso pendente');

    const validado = (u.status !== 'Inativo') && temVinculoRH && temCpfValido && !u.primeiro_acesso;
    return { validado, temVinculoRH, temCpfValido, pendencias };
};

window.isUsuarioGlobal = function() {
    if (!window.currentUser) return false;
    return (window.currentUser.role === 'SuperAdmin' || window.currentUser.filial_id === null || window.currentUser.is_global_session === true);
};

window.isEstritamenteSuperAdmin = function() {
    if (!window.currentUser) return false;
    return (
        window.currentUser.role === 'SuperAdmin' ||
        window.currentUser.filial_base_id === null ||
        (window.currentUser.filial_id === null && window.currentUser.is_global_session === true)
    );
};

window.obterNomeCargoUsuario = function(u) {
    if (!u) return 'Sem Cargo';
    return (u.cargo_id && cacheMapaCargos[u.cargo_id])
        ? cacheMapaCargos[u.cargo_id]
        : (u.cargos ? u.cargos.nome : (u.role || 'Sem Cargo'));
};

// ==================== INICIALIZAÇÃO DO HUB E ABAS ====================
window.initHubUsuariosAcessos = async function(abaInicial = 'usuarios') {
    window.filialContextoPermissao = undefined;
    filialPillAtiva = 'TODAS';
    paginaAtualUsuarios = 1;
    filiaisRecolhidas.clear();

    await window.renderizarUsuarios();
    window.alternarAbaConfig(abaInicial);
    if (abaInicial !== 'adesao' && typeof window.renderizarAbaAdesaoAssinatura === 'function') {
        window.renderizarAbaAdesaoAssinatura(true);
    }
};

window.alternarAbaConfig = function(aba) {
    ['usuarios', 'acessos', 'diagnostico', 'assinaturas', 'adesao'].forEach(nome => {
        const btn = document.getElementById(`tabBtn-${nome}`);
        const pane = document.getElementById(`tabPane-${nome}`);
        if (btn) btn.classList.toggle('active', nome === aba);
        if (pane) pane.classList.toggle('active', nome === aba);
    });

    if (aba === 'acessos' && typeof window.carregarCheckboxesPermissoes === 'function') {
        window.carregarCheckboxesPermissoes();
    } else if (aba === 'diagnostico') {
        window.renderizarDiagnosticoSeguranca();
    } else if (aba === 'assinaturas' && typeof window.renderizarAbaAssinaturas === 'function') {
        window.renderizarAbaAssinaturas();
    } else if (aba === 'adesao' && typeof window.renderizarAbaAdesaoAssinatura === 'function') {
        window.renderizarAbaAdesaoAssinatura();
    }
};

window.recarregarHubUsuarios = async function() {
    await window.renderizarUsuarios();
    window.renderizarDiagnosticoSeguranca();
    if (document.getElementById('tabPane-acessos')?.classList.contains('active')) {
        if (typeof window.carregarCheckboxesPermissoes === 'function') {
            window.carregarCheckboxesPermissoes();
        }
    }
    if (document.getElementById('tabPane-assinaturas')?.classList.contains('active') && typeof window.renderizarAbaAssinaturas === 'function') {
        await window.renderizarAbaAssinaturas();
    }
    if (typeof window.renderizarAbaAdesaoAssinatura === 'function') {
        const abaAdesaoAtiva = document.getElementById('tabPane-adesao')?.classList.contains('active');
        await window.renderizarAbaAdesaoAssinatura(!abaAdesaoAtiva);
    }
    window.notificarConfig('Dados sincronizados com sucesso.', 'info');
};

window.abrirAcessosDoUsuario = async function(userId, filialId) {
    window.alternarAbaConfig('acessos');

    const filialAlvo = (filialId === null || filialId === 'null' || filialId === undefined || filialId === '') ? 'CENTRAL' : String(filialId);
    const selectFilial = document.getElementById('selectFilialContextoPermissao');

    if (typeof window.carregarCheckboxesPermissoes === 'function') {
        await window.carregarCheckboxesPermissoes();
    }

    if (selectFilial && selectFilial.offsetParent !== null) {
        selectFilial.value = filialAlvo;
        if (typeof window.mudarFilialContexto === 'function') {
            await window.mudarFilialContexto();
        }
    }

    const radioUser = document.querySelector('input[name="tipoPermissao"][value="usuario"]');
    if (radioUser) {
        radioUser.checked = true;
        if (typeof window.mudarTipoPermissao === 'function') {
            await window.mudarTipoPermissao('usuario');
        }
    }

    const selectUser = document.getElementById('selectUsuarioPermissao');
    if (selectUser) {
        selectUser.value = `user_${userId}`;
        if (typeof window.carregarCheckboxesPermissoes === 'function') {
            await window.carregarCheckboxesPermissoes();
        }
    }
};

// ==================== MODAL NOVO USUÁRIO ====================
window.abrirModalNovoUsuario = async function() {
    await window.carregarFiliaisFormulario();
    const modal = document.getElementById('modalNovoUsuario');
    if (modal) modal.style.display = 'flex';
};

window.fecharModalNovoUsuario = function() {
    const modal = document.getElementById('modalNovoUsuario');
    if (modal) modal.style.display = 'none';
};

// ==================== INTEGRAÇÃO COM COLABORADORES DO RH ====================
window.carregarColaboradoresRHParaUsuarios = async function() {
    try {
        if (!window.supabaseClient) return [];
        const { data, error } = await supabaseClient
            .from('rh_colaboradores')
            .select('id, nome, cpf, email_corp, status, filial_id, funcao, telefone, data_desligamento')
            .order('nome', { ascending: true });

        if (error) throw error;
        cacheColaboradoresRH = data || [];
        return cacheColaboradoresRH;
    } catch (e) {
        console.error("Erro ao carregar colaboradores do RH:", e);
        cacheColaboradoresRH = [];
        return [];
    }
};

window.encontrarColaboradorRHDoUsuario = function(userObj) {
    if (!userObj || !cacheColaboradoresRH || cacheColaboradoresRH.length === 0) return null;

    // 1. Prioridade absoluta: vínculo relacional por colaborador_id
    if (userObj.colaborador_id !== null && userObj.colaborador_id !== undefined && String(userObj.colaborador_id).trim() !== '') {
        const porId = cacheColaboradoresRH.find(c => String(c.id) === String(userObj.colaborador_id));
        if (porId) return porId;
    }

    // 2. Segunda prioridade: CPF limpo (11 dígitos)
    const cpfUser = window.limparCPF(userObj.cpf);
    if (cpfUser.length === 11) {
        const porCpf = cacheColaboradoresRH.find(c => window.limparCPF(c.cpf) === cpfUser);
        if (porCpf) return porCpf;
    }

    // 3. Fallback legado: nome completo normalizado
    const nomeNorm = window.normalizarNomeComparacao(userObj.nome_completo);
    if (!nomeNorm) return null;

    let colab = cacheColaboradoresRH.find(c =>
        window.normalizarNomeComparacao(c.nome) === nomeNorm &&
        (userObj.filial_id === null || String(c.filial_id) === String(userObj.filial_id))
    );
    if (!colab) {
        colab = cacheColaboradoresRH.find(c => window.normalizarNomeComparacao(c.nome) === nomeNorm);
    }
    return colab || null;
};

window.sincronizarInativosComRH = async function(todosUsuarios) {
    if (!todosUsuarios || todosUsuarios.length === 0 || !cacheColaboradoresRH || cacheColaboradoresRH.length === 0) return 0;

    let totalInativadosAgora = 0;

    for (const u of todosUsuarios) {
        const isTargetSuperAdmin = (u.role === 'SuperAdmin' || (u.cargos && u.cargos.nivel_acesso === 'SuperAdmin'));
        if (isTargetSuperAdmin || (window.currentUser && u.id === window.currentUser.id)) continue;

        const colabRH = window.encontrarColaboradorRHDoUsuario(u);
        if (!colabRH) continue;

        const colabInativoNoRH = (colabRH.status === 'Inativo' || colabRH.status === 'Desligado');
        if (colabInativoNoRH && u.status !== 'Inativo') {
            try {
                await db.updateUsuarioStatus(u.id, 'Inativo');
                u.status = 'Inativo';
                totalInativadosAgora++;

                if (typeof window.registrarLogAuditoria === 'function') {
                    window.registrarLogAuditoria(
                        'Gestão de Usuários',
                        'Inativação Automática (RH)',
                        `Usuário ${u.username} (${u.nome_completo}) inativado automaticamente porque o colaborador consta como ${colabRH.status} no RH.`
                    );
                }
            } catch (errSync) {
                console.error(`Erro ao inativar automaticamente ${u.username}:`, errSync);
            }
        }
    }

    const avisoSync = document.getElementById('avisoSincronizacaoRH');
    if (avisoSync) {
        avisoSync.style.display = 'inline-flex';
        if (totalInativadosAgora > 0) {
            avisoSync.style.color = '#fbbf24';
            avisoSync.style.background = 'rgba(245, 158, 11, 0.14)';
            avisoSync.style.borderColor = 'rgba(245, 158, 11, 0.35)';
            avisoSync.innerHTML = `<i class="fas fa-sync-alt"></i> ${totalInativadosAgora} inativado(s) pelo RH`;
        } else {
            avisoSync.style.color = '#34d399';
            avisoSync.style.background = 'rgba(16, 185, 129, 0.12)';
            avisoSync.style.borderColor = 'rgba(16, 185, 129, 0.28)';
            avisoSync.innerHTML = `<i class="fas fa-check-circle"></i> Sincronizado com o RH`;
        }
    }

    return totalInativadosAgora;
};

window.popularSelectColaboradoresRH = function(filialId) {
    const selColab = document.getElementById('selectColaboradorRH');
    if (!selColab) return;

    if (!filialId) {
        selColab.innerHTML = '<option value="">-- Selecione a Filial primeiro --</option>';
        return;
    }

    let ativos = (cacheColaboradoresRH || []).filter(c => c.status === 'Ativo' || !c.status);
    if (filialId !== 'CENTRAL') {
        ativos = ativos.filter(c => String(c.filial_id) === String(filialId));
    }

    const idsJaVinculados = new Set(
        (todosUsuariosCache || []).filter(u => u.colaborador_id != null).map(u => String(u.colaborador_id))
    );
    const nomesJaComUsuario = new Set(
        (todosUsuariosCache || []).map(u => window.normalizarNomeComparacao(u.nome_completo))
    );

    const disponiveis = ativos.filter(c =>
        !idsJaVinculados.has(String(c.id)) &&
        !nomesJaComUsuario.has(window.normalizarNomeComparacao(c.nome))
    );

    if (disponiveis.length === 0) {
        selColab.innerHTML = '<option value="">Nenhum colaborador ativo sem usuário nesta filial</option>';
        return;
    }

    let options = `<option value="">-- Escolher colaborador ativo (${disponiveis.length} disponíveis) --</option>`;
    disponiveis.forEach(c => {
        const cargoTxt = c.funcao ? ` — ${c.funcao}` : '';
        options += `<option value="${c.id}">${window.escHtmlConfig(c.nome + cargoTxt)}</option>`;
    });

    selColab.innerHTML = options;
};

window.aoMudarFilialNovoUsuario = function(filialValue) {
    window.carregarCargosParaFilial(filialValue);
    window.atualizarCheckboxesFiliaisExtrasNovo();
    window.popularSelectColaboradoresRH(filialValue);
};

window.selecionarColaboradorRHParaUsuario = function(colabId) {
    const hiddenColab = document.getElementById('novoColaboradorId');
    if (!colabId) {
        if (hiddenColab) hiddenColab.value = '';
        return;
    }
    const colab = (cacheColaboradoresRH || []).find(c => String(c.id) === String(colabId));
    if (!colab) return;

    const inputNome = document.getElementById('novoNomeCompleto');
    const inputUser = document.getElementById('novoUsername');
    const inputCpf = document.getElementById('novoCpf');
    const inputEmail = document.getElementById('novoEmailCorporativo');
    const selectCargo = document.getElementById('novoUserCargo');

    if (hiddenColab) hiddenColab.value = String(colab.id);
    if (inputNome) inputNome.value = (colab.nome || '').toUpperCase();
    if (inputUser) inputUser.value = window.gerarUsernamePrimeiroUltimo(colab.nome);
    if (inputCpf) inputCpf.value = colab.cpf ? window.formatarCPF(colab.cpf) : '';
    if (inputEmail) inputEmail.value = colab.email_corp ? String(colab.email_corp).trim().toLowerCase() : '';

    if (selectCargo && colab.funcao) {
        const funcaoNorm = window.normalizarNomeComparacao(colab.funcao);
        const match = Array.from(selectCargo.options).find(opt => {
            if (!opt.value) return false;
            const nomeCargoOpt = opt.getAttribute('data-nome') || opt.textContent.split('(')[0];
            return window.normalizarNomeComparacao(nomeCargoOpt) === funcaoNorm;
        });
        if (match) selectCargo.value = match.value;
    }
};

window.limparSelecaoColaboradorRH = function() {
    ['selectColaboradorRH', 'novoColaboradorId', 'novoNomeCompleto', 'novoUsername', 'novoCpf', 'novoEmailCorporativo', 'novoUserCargo'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
};

window.sugerirUsernameAoDigitar = function(valor) {
    const inputUser = document.getElementById('novoUsername');
    if (inputUser) inputUser.value = window.gerarUsernamePrimeiroUltimo(valor);
};

// ==================== WHATSAPP: MENSAGEM PRONTA ====================
window.abrirModalWhatsAppUsuario = function(username, nomeCompleto = '', telefone = '', isReset = false, senhaProvisoria = null) {
    const saudacao = window.obterSaudacaoHorario();
    const primeiroNome = nomeCompleto ? String(nomeCompleto).trim().split(' ')[0] : '';
    const saudacaoCompleta = primeiroNome
        ? `${saudacao} ${primeiroNome.charAt(0).toUpperCase() + primeiroNome.slice(1).toLowerCase()}, tudo bem?`
        : `${saudacao}, tudo bem?`;

    const intro = isReset
        ? 'Estou enviando os seus novos dados de acesso (senha resetada) para o SGC - Sistema de Gestão Corporativo:'
        : 'Estou enviando os seus dados para acessar o SGC - Sistema de Gestão Corporativo:';

    const linhaSenha = senhaProvisoria
        ? `Senha provisória: ${senhaProvisoria}

Assim que você fizer o primeiro login, o sistema pedirá para você definir uma senha pessoal segura (mínimo de 8 caracteres com letras e números).`
        : `Use a senha cadastrada anteriormente. Caso não se lembre, solicite um novo reset de senha.`;

    const mensagem =
`${saudacaoCompleta}

${intro}

Link de acesso: https://serranaflorestal.com

Usuário: ${username}
${linhaSenha}

Me avise se tiver algum problema para acessar!`;

    const elTel = document.getElementById('wppTelefoneDestino');
    const elTxt = document.getElementById('wppTextoMensagem');
    if (elTel) elTel.value = telefone || '';
    if (elTxt) elTxt.value = mensagem;

    const modal = document.getElementById('modalMensagemWhatsApp');
    if (modal) modal.style.display = 'flex';
};

window.abrirWhatsAppPorIdUsuario = function(userId) {
    const u = todosUsuariosCache.find(item => item.id === userId);
    if (!u) return;
    const colabRH = window.encontrarColaboradorRHDoUsuario(u);
    const telefone = colabRH && colabRH.telefone ? colabRH.telefone : '';
    window.abrirModalWhatsAppUsuario(u.username, u.nome_completo || '', telefone, false);
};

window.fecharModalWhatsAppUsuario = function() {
    const modal = document.getElementById('modalMensagemWhatsApp');
    if (modal) modal.style.display = 'none';
};

window.copiarMensagemWhatsApp = async function() {
    const elTxt = document.getElementById('wppTextoMensagem');
    if (!elTxt) return;

    try {
        await navigator.clipboard.writeText(elTxt.value);
        const btn = document.getElementById('btnCopiarTextoWpp');
        if (btn) {
            const original = btn.innerHTML;
            btn.innerHTML = '<i class="fas fa-check"></i> Copiado!';
            setTimeout(() => { btn.innerHTML = original; }, 2000);
        }
    } catch (e) {
        elTxt.select();
        document.execCommand('copy');
        window.notificarConfig('Mensagem copiada para a área de transferência!', 'success');
    }
};

window.abrirNoWhatsAppWeb = function() {
    const elTxt = document.getElementById('wppTextoMensagem');
    const elTel = document.getElementById('wppTelefoneDestino');
    const texto = elTxt ? elTxt.value : '';
    let telLimpo = elTel ? elTel.value.replace(/\D/g, '') : '';

    if (telLimpo && telLimpo.length <= 11 && !telLimpo.startsWith('55')) {
        telLimpo = '55' + telLimpo;
    }

    const url = telLimpo
        ? `https://wa.me/${telLimpo}?text=${encodeURIComponent(texto)}`
        : `https://wa.me/?text=${encodeURIComponent(texto)}`;

    window.open(url, '_blank');
};

// ==================== MULTI-FILIAL (SUPERADMIN) ====================
window.salvarFiliaisExtrasNoBanco = async function(userId, username, arrayIdsExtras) {
    const idsLimpos = [...new Set((arrayIdsExtras || []).map(x => parseInt(String(x).trim(), 10)).filter(n => !isNaN(n) && n > 0))];
    const keyId = `filiais_user_${userId}`;
    const keyUser = username ? `filiais_username_${String(username).trim().toUpperCase()}` : null;

    // 1. Gravação principal na tabela relacional usuarios_filiais
    let gravouRelacional = false;
    if (typeof db !== 'undefined' && typeof db.setFiliaisExtrasUsuario === 'function') {
        try {
            await db.setFiliaisExtrasUsuario(userId, idsLimpos);
            if (!cacheUsuariosFiliais) cacheUsuariosFiliais = {};
            cacheUsuariosFiliais[String(userId)] = idsLimpos;
            gravouRelacional = true;
        } catch (errRel) {
            console.warn("Tabela usuarios_filiais indisponível; usando fallback legado:", errRel.message || errRel);
        }
    }

    // 2. Se gravou no modelo relacional, limpa chaves legadas de permissoes_perfis; senão usa fallback legado
    const chaves = [keyId];
    if (keyUser) chaves.push(keyUser);

    for (const chave of chaves) {
        try {
            await supabaseClient.from('permissoes_perfis').delete().eq('perfil', chave);
            if (!gravouRelacional && idsLimpos.length > 0) {
                const listaStrings = idsLimpos.map(String);
                const { error: insErr } = await supabaseClient
                    .from('permissoes_perfis')
                    .insert([{ perfil: chave, menus: listaStrings }]);
                if (insErr) {
                    await db.updatePermissoesDB(chave, listaStrings);
                }
                cachePermissoesFiliais[chave] = listaStrings;
                if (window.permissoesGlobais) window.permissoesGlobais[chave] = listaStrings;
            } else {
                delete cachePermissoesFiliais[chave];
                if (window.permissoesGlobais) delete window.permissoesGlobais[chave];
            }
        } catch (err) {
            console.error("Erro ao sincronizar chave legada " + chave, err);
        }
    }
};

window.obterFiliaisExtrasDoUsuario = function(userObj) {
    if (!userObj) return [];
    const uidKey = String(userObj.id);

    // 1. Prioridade: tabela relacional usuarios_filiais
    if (cacheUsuariosFiliais && Array.isArray(cacheUsuariosFiliais[uidKey])) {
        return cacheUsuariosFiliais[uidKey].filter(v => !isNaN(v) && v > 0);
    }

    // 2. Fallback legado: permissoes_perfis
    const keyId = `filiais_user_${userObj.id}`;
    const keyUser = userObj.username ? `filiais_username_${String(userObj.username).trim().toUpperCase()}` : '';
    let raw = [];

    if (cachePermissoesFiliais && Array.isArray(cachePermissoesFiliais[keyId])) {
        raw = cachePermissoesFiliais[keyId];
    } else if (keyUser && cachePermissoesFiliais && Array.isArray(cachePermissoesFiliais[keyUser])) {
        raw = cachePermissoesFiliais[keyUser];
    } else if (Array.isArray(userObj.filiais_extras)) {
        raw = userObj.filiais_extras;
    } else if (typeof userObj.filiais_extras === 'string' && userObj.filiais_extras.trim() !== '') {
        try { raw = JSON.parse(userObj.filiais_extras); } catch (e) { raw = userObj.filiais_extras.split(','); }
    }

    return raw
        .map(v => (v === 'CENTRAL' || v === null) ? 'CENTRAL' : parseInt(String(v).trim(), 10))
        .filter(v => v === 'CENTRAL' || (!isNaN(v) && v > 0));
};

window.verificarPermissaoAcao = function(targetUser) {
    if (!window.currentUser) return false;
    if (window.isUsuarioGlobal()) return true;

    const isTargetSuperAdmin = (targetUser.role === 'SuperAdmin' || (targetUser.cargos && targetUser.cargos.nivel_acesso === 'SuperAdmin'));
    if (isTargetSuperAdmin) {
        window.notificarConfig('Apenas um SuperAdmin pode modificar outro SuperAdmin.', 'error');
        return false;
    }

    if (targetUser.filial_id != window.currentUser.filial_id) {
        window.notificarConfig('Você não tem permissão para alterar usuários de outras filiais.', 'error');
        return false;
    }

    return true;
};

window.carregarFiliaisFormulario = async function() {
    const selectFilial = document.getElementById('novoUserFilial');
    if (!selectFilial) return;

    let filiaisBanco = cacheFiliaisSistema;
    if (!filiaisBanco || filiaisBanco.length === 0) {
        try {
            if (typeof db !== 'undefined' && typeof db.getTodasFiliaisAdmin === 'function') {
                filiaisBanco = await db.getTodasFiliaisAdmin();
                cacheFiliaisSistema = filiaisBanco || [];
            }
        } catch (e) {
            console.error("Erro ao listar filiais:", e);
        }
    }

    const containerNovoExtras = document.getElementById('containerNovoFiliaisExtras');

    if (window.isUsuarioGlobal()) {
        const valorAtual = selectFilial.value;
        let options = '<option value="" disabled selected>-- Selecione a Filial --</option>';
        options += '<option value="CENTRAL">ADMINISTRAÇÃO (Corporativo / Global)</option>';
        if (filiaisBanco && filiaisBanco.length > 0) {
            filiaisBanco.forEach(f => { options += `<option value="${f.id}">${window.escHtmlConfig(f.nome)}</option>`; });
        }
        selectFilial.innerHTML = options;
        selectFilial.disabled = false;

        if (valorAtual) {
            selectFilial.value = valorAtual;
            window.popularSelectColaboradoresRH(valorAtual);
        }

        if (containerNovoExtras) {
            if (window.isEstritamenteSuperAdmin()) {
                containerNovoExtras.style.display = 'block';
                window.atualizarCheckboxesFiliaisExtrasNovo();
            } else {
                containerNovoExtras.style.display = 'none';
            }
        }
    } else if (window.currentUser) {
        if (containerNovoExtras) containerNovoExtras.style.display = 'none';

        const fValue = window.currentUser.filial_id === null ? 'CENTRAL' : window.currentUser.filial_id;
        let nomeFilial = 'Minha Filial Base';
        const filialEncontrada = (filiaisBanco || []).find(f => f.id == fValue);
        if (filialEncontrada) nomeFilial = filialEncontrada.nome;
        else if (window.currentUser.filiais && window.currentUser.filiais.nome) nomeFilial = window.currentUser.filiais.nome;
        else nomeFilial = `Filial ${fValue}`;

        selectFilial.innerHTML = `<option value="${fValue}" selected>${window.escHtmlConfig(nomeFilial)}</option>`;
        selectFilial.disabled = true;
        await window.carregarCargosParaFilial(fValue);
        window.popularSelectColaboradoresRH(fValue);
    }
};

window.atualizarCheckboxesFiliaisExtrasNovo = function() {
    if (!window.isEstritamenteSuperAdmin()) return;

    const containerLista = document.getElementById('listaCheckboxesNovoFiliaisExtras');
    const selectPrincipal = document.getElementById('novoUserFilial');
    if (!containerLista) return;

    const filialPrincipal = selectPrincipal ? selectPrincipal.value : '';

    if (filialPrincipal === 'CENTRAL') {
        containerLista.innerHTML = `<span style="font-size: 0.78rem; color: #fde047;"><i class="fas fa-crown"></i> Usuários da Administração Corporativa já possuem acesso a todas as filiais automaticamente.</span>`;
        return;
    }

    let html = '';
    cacheFiliaisSistema.forEach(f => {
        const isMesmaPrincipal = String(f.id) === String(filialPrincipal);
        const disabledAttr = isMesmaPrincipal ? 'disabled' : '';
        const opacityStyle = isMesmaPrincipal ? 'opacity: 0.4; cursor: not-allowed;' : 'cursor: pointer;';

        html += `
            <label style="display: inline-flex; align-items: center; gap: 8px; background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.1); padding: 7px 12px; border-radius: 6px; font-size: 0.8rem; color: #f8fafc; ${opacityStyle}">
                <input type="checkbox" class="chk-novo-filial-extra" value="${f.id}" ${disabledAttr} style="accent-color: #38bdf8; width: 16px; height: 16px;">
                <span>${window.escHtmlConfig(f.nome)} ${isMesmaPrincipal ? '(Principal)' : ''}</span>
            </label>
        `;
    });

    containerLista.innerHTML = html || '<span style="font-size:0.8rem; color:#94a3b8;">Nenhuma filial adicional disponível.</span>';
};

window.atualizarCheckboxesFiliaisExtrasEdicao = function(filiaisMarcadas = null) {
    const boxContainer = document.getElementById('containerEditFiliaisExtras');
    if (!window.isEstritamenteSuperAdmin()) {
        if (boxContainer) boxContainer.style.display = 'none';
        return;
    }
    if (boxContainer) boxContainer.style.display = 'block';

    if (Array.isArray(filiaisMarcadas)) {
        filiaisExtrasSelecionadasEdicao = filiaisMarcadas.map(v => String(v));
    }

    const containerLista = document.getElementById('listaCheckboxesEditFiliaisExtras');
    const selectPrincipal = document.getElementById('editUserFilial');
    if (!containerLista) return;

    const filialPrincipal = selectPrincipal ? selectPrincipal.value : '';

    if (filialPrincipal === 'CENTRAL') {
        containerLista.innerHTML = `<div style="grid-column: 1 / -1; font-size: 0.8rem; color: #fde047; padding: 6px;"><i class="fas fa-crown"></i> Usuários da Administração Corporativa já navegam em todas as filiais.</div>`;
        return;
    }

    let html = '';
    cacheFiliaisSistema.forEach(f => {
        const strId = String(f.id);
        const isMesmaPrincipal = strId === String(filialPrincipal);
        const isChecked = !isMesmaPrincipal && filiaisExtrasSelecionadasEdicao.includes(strId);

        const disabledAttr = isMesmaPrincipal ? 'disabled' : '';
        const checkedAttr = isChecked ? 'checked' : '';
        const borderStyle = isChecked ? 'border-color: #38bdf8; background: rgba(56, 189, 248, 0.12);' : 'border-color: rgba(255,255,255,0.08); background: rgba(255,255,255,0.03);';
        const opacityStyle = isMesmaPrincipal ? 'opacity: 0.4; cursor: not-allowed;' : 'cursor: pointer;';

        html += `
            <label style="display: flex; align-items: center; gap: 8px; border: 1px solid; ${borderStyle} padding: 8px 10px; border-radius: 6px; font-size: 0.8rem; color: #f8fafc; transition: all 0.2s; ${opacityStyle}">
                <input type="checkbox" class="chk-edit-filial-extra" value="${f.id}" ${checkedAttr} ${disabledAttr} onchange="window.sincronizarSelecaoEdicaoFiliaisExtras()" style="accent-color: #38bdf8; width: 16px; height: 16px;">
                <span style="font-weight: 500;">${window.escHtmlConfig(f.nome)} ${isMesmaPrincipal ? '<small style="color:#94a3b8;">(Base)</small>' : ''}</span>
            </label>
        `;
    });

    containerLista.innerHTML = html || '<span style="font-size:0.8rem; color:#94a3b8;">Nenhuma filial cadastrada.</span>';
};

window.sincronizarSelecaoEdicaoFiliaisExtras = function() {
    if (!window.isEstritamenteSuperAdmin()) return;
    const chks = document.querySelectorAll('.chk-edit-filial-extra:checked');
    filiaisExtrasSelecionadasEdicao = Array.from(chks).map(c => String(c.value));
    window.atualizarCheckboxesFiliaisExtrasEdicao();
};

window.carregarCargosParaFilial = async function(filialId) {
    const selectCargo = document.getElementById('novoUserCargo');
    if (!selectCargo || !filialId) return;

    selectCargo.innerHTML = '<option value="">Carregando Cargos...</option>';
    try {
        let query = supabaseClient.from('cargos')
            .select('id, nome, nivel_hierarquico, nivel_acesso, centro_custo_id')
            .eq('status', 'Ativo');

        if (filialId === 'CENTRAL') {
            query = query.is('filial_id', null);
        } else {
            query = query.eq('filial_id', parseInt(filialId, 10));
        }

        const { data, error } = await query;
        if (error) throw error;

        let options = '<option value="" disabled selected>-- Selecione o Cargo --</option>';
        if (data && data.length > 0) {
            data.forEach(c => {
                const ccAttr = c.centro_custo_id ? c.centro_custo_id : '';
                const nomeEscapado = window.escHtmlConfig(c.nome || '');
                options += `<option value="${c.id}" data-nome="${nomeEscapado}" data-role="${c.nivel_acesso}" data-cc="${ccAttr}">${nomeEscapado} (${window.escHtmlConfig(c.nivel_hierarquico)})</option>`;
            });
        } else {
            options = '<option value="" disabled selected>Nenhum Cargo Cadastrado</option>';
        }
        selectCargo.innerHTML = options;
    } catch (e) {
        console.error("Erro ao puxar cargos da filial:", e);
        selectCargo.innerHTML = '<option value="" disabled selected>Erro ao carregar Organograma</option>';
    }
};

// ==================== CARREGAMENTO, PÍLULAS, ACORDEÃO E PAGINAÇÃO ====================
window.usuarioTemExcecaoMenu = function(userId) {
    const regras = cachePermissoesFiliais[`user_${userId}`];
    const temLegado = Array.isArray(regras) && regras.length > 0 && !regras.includes('__RESET__');
    const acoesUser = cacheExcecoesAcoesUsuarios[String(userId)];
    const temGranular = Array.isArray(acoesUser) && acoesUser.length > 0;
    return temLegado || temGranular;
};

window.renderizarUsuarios = async function() {
    const tbody = document.getElementById('tabelaUsuarios');
    if (!tbody) return;

    try {
        await window.carregarColaboradoresRHParaUsuarios();

        if (typeof db !== 'undefined' && typeof db.getPermissoesDB === 'function') {
            cachePermissoesFiliais = await db.getPermissoesDB();
        }
        if (typeof db !== 'undefined' && typeof db.getUsuariosFiliaisMap === 'function') {
            cacheUsuariosFiliais = await db.getUsuariosFiliaisMap();
        }
        if (typeof db !== 'undefined' && typeof db.getTodosUsuariosComExcecaoAcoes === 'function') {
            cacheExcecoesAcoesUsuarios = await db.getTodosUsuariosComExcecaoAcoes();
        }

        cacheMapaCargos = {};
        try {
            const { data: cargosData, error: errCargos } = await supabaseClient.from('cargos').select('id, nome');
            if (!errCargos && cargosData) {
                cargosData.forEach(c => { cacheMapaCargos[c.id] = c.nome; });
            }
        } catch (e) {
            console.error("Erro ao buscar cargos:", e);
        }

        const todosUsuarios = await db.getUsuarios('TODAS');
        await window.sincronizarInativosComRH(todosUsuarios);
        todosUsuariosCache = todosUsuarios || [];

        if (!cacheFiliaisSistema || cacheFiliaisSistema.length === 0) {
            if (typeof db !== 'undefined' && typeof db.getTodasFiliaisAdmin === 'function') {
                cacheFiliaisSistema = await db.getTodasFiliaisAdmin() || [];
            }
        }

        if (!window.isUsuarioGlobal()) {
            const filialAtiva = window.currentUser.filial_id;
            listaUsuarios = todosUsuariosCache.filter(u => {
                const mesmoEscopo = (filialAtiva !== null && filialAtiva !== 'CENTRAL')
                    ? (u.filial_id == filialAtiva)
                    : (u.filial_id === null);
                const isTargetSuperAdmin = (u.role === 'SuperAdmin' || (u.cargos && u.cargos.nivel_acesso === 'SuperAdmin'));
                return mesmoEscopo && !isTargetSuperAdmin;
            });
        } else {
            listaUsuarios = [...todosUsuariosCache];
        }

        window.popularFiltroCargosUsuarios();
        window.renderizarPillsFiliais();
        window.atualizarKPIsUsuarios();
        window.aplicarFiltrosUsuarios();
        window.renderizarDiagnosticoSeguranca();
    } catch (e) {
        console.error(e);
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 24px; color: #ef4444;">Erro ao carregar dados dos usuários.</td></tr>';
    }
};

window.popularFiltroCargosUsuarios = function() {
    const sel = document.getElementById('filtroUsuariosCargo');
    if (!sel) return;
    const valorAtual = sel.value || 'TODOS';

    const cargosUnicos = [...new Set(listaUsuarios.map(u => window.obterNomeCargoUsuario(u)).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b));

    let html = '<option value="TODOS">Todos os Cargos</option>';
    cargosUnicos.forEach(cargo => {
        html += `<option value="${window.escHtmlConfig(cargo)}">${window.escHtmlConfig(cargo)}</option>`;
    });
    sel.innerHTML = html;
    if (cargosUnicos.includes(valorAtual)) sel.value = valorAtual;
};

window.renderizarPillsFiliais = function() {
    const container = document.getElementById('barraPillsFiliais');
    if (!container) return;

    if (!window.isUsuarioGlobal()) {
        container.style.display = 'none';
        return;
    }

    const counts = { TODAS: listaUsuarios.length, CENTRAL: 0 };
    cacheFiliaisSistema.forEach(f => { counts[String(f.id)] = 0; });

    listaUsuarios.forEach(u => {
        if (u.filial_id === null) {
            counts.CENTRAL++;
        } else {
            const k = String(u.filial_id);
            counts[k] = (counts[k] || 0) + 1;
        }
        const extras = window.obterFiliaisExtrasDoUsuario(u);
        extras.forEach(idEx => {
            const kEx = String(idEx);
            if (kEx !== String(u.filial_id) && counts[kEx] !== undefined) {
                counts[kEx]++;
            }
        });
    });

    let html = `
        <button class="cfg-branch-pill ${filialPillAtiva === 'TODAS' ? 'active' : ''}" onclick="window.selecionarPillFilial('TODAS')">
            <i class="fas fa-layer-group"></i> Todas as Filiais
            <span class="pill-count">${counts.TODAS}</span>
        </button>
        <button class="cfg-branch-pill ${filialPillAtiva === 'CENTRAL' ? 'active' : ''}" onclick="window.selecionarPillFilial('CENTRAL')">
            <i class="fas fa-globe"></i> Matriz Corporativa
            <span class="pill-count">${counts.CENTRAL}</span>
        </button>
    `;

    cacheFiliaisSistema.forEach(f => {
        const key = String(f.id);
        html += `
            <button class="cfg-branch-pill ${filialPillAtiva === key ? 'active' : ''}" onclick="window.selecionarPillFilial('${key}')">
                <i class="fas fa-building"></i> ${window.escHtmlConfig(f.nome)}
                <span class="pill-count">${counts[key] || 0}</span>
            </button>
        `;
    });

    container.innerHTML = html;
    container.style.display = 'flex';
};

window.selecionarPillFilial = function(filialKey) {
    filialPillAtiva = filialKey;
    paginaAtualUsuarios = 1;
    filiaisRecolhidas.clear();
    window.renderizarPillsFiliais();
    window.aplicarFiltrosUsuarios();
};

window.aoAlterarFiltroUsuarios = function() {
    paginaAtualUsuarios = 1;
    window.aplicarFiltrosUsuarios();
};

window.mudarItensPorPaginaUsuarios = function(valor) {
    itensPorPaginaUsuarios = parseInt(valor, 10) || 25;
    paginaAtualUsuarios = 1;
    window.aplicarFiltrosUsuarios();
};

window.irParaPaginaUsuarios = function(pagina) {
    paginaAtualUsuarios = pagina;
    window.aplicarFiltrosUsuarios();
    const tabela = document.getElementById('tableUsuariosList');
    if (tabela) tabela.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};

window.toggleGrupoFilial = function(fKeyStr) {
    if (filiaisRecolhidas.has(fKeyStr)) {
        filiaisRecolhidas.delete(fKeyStr);
    } else {
        filiaisRecolhidas.add(fKeyStr);
    }
    window.aplicarFiltrosUsuarios();
};

window.alternarTodosAcordeoesFiliais = function() {
    const gruposNaPagina = [...document.querySelectorAll('#tabelaUsuarios tr.cfg-group-row')]
        .map(tr => tr.getAttribute('data-fkey'))
        .filter(Boolean);

    const todosRecolhidos = gruposNaPagina.length > 0 && gruposNaPagina.every(k => filiaisRecolhidas.has(k));

    if (todosRecolhidos) {
        gruposNaPagina.forEach(k => filiaisRecolhidas.delete(k));
    } else {
        gruposNaPagina.forEach(k => filiaisRecolhidas.add(k));
    }
    window.aplicarFiltrosUsuarios();
};

window.atualizarKPIsUsuarios = function() {
    const total = listaUsuarios.length;
    const ativos = listaUsuarios.filter(u => u.status !== 'Inativo').length;
    const inativos = listaUsuarios.filter(u => u.status === 'Inativo').length;
    const primeiroAcesso = listaUsuarios.filter(u => u.status !== 'Inativo' && u.primeiro_acesso).length;
    const excecoes = listaUsuarios.filter(u => window.usuarioTemExcecaoMenu(u.id)).length;
    const pendIdentidade = listaUsuarios.filter(u => {
        if (u.status === 'Inativo') return false;
        const av = window.avaliarIdentidadeUsuario(u);
        return !av.temVinculoRH || !av.temCpfValido;
    }).length;

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
    setTxt('kpiTotalUsuarios', total);
    setTxt('kpiAtivosUsuarios', ativos);
    setTxt('kpiPrimeiroAcesso', primeiroAcesso);
    setTxt('kpiInativosUsuarios', inativos);
    setTxt('kpiExcecoesUsuarios', excecoes);
    setTxt('badgeTabUsuarios', total);
    setTxt('badgeTabDiagnostico', primeiroAcesso + excecoes + pendIdentidade);
};

window.aplicarFiltrosUsuarios = function() {
    const tbody = document.getElementById('tabelaUsuarios');
    if (!tbody) return;

    const termo = (document.getElementById('buscaUsuario')?.value || '').toLowerCase().trim();
    const statusFiltro = document.getElementById('filtroUsuariosStatus')?.value || 'TODOS';
    const cargoFiltro = document.getElementById('filtroUsuariosCargo')?.value || 'TODOS';

    let filtrados = [...listaUsuarios];

    if (window.isUsuarioGlobal() && filialPillAtiva !== 'TODAS') {
        const fVal = filialPillAtiva === 'CENTRAL' ? null : parseInt(filialPillAtiva, 10);
        filtrados = filtrados.filter(u => {
            const extras = window.obterFiliaisExtrasDoUsuario(u);
            return u.filial_id === fVal || (fVal !== null && extras.includes(Number(fVal)));
        });
    }

    if (cargoFiltro !== 'TODOS') {
        filtrados = filtrados.filter(u => window.obterNomeCargoUsuario(u) === cargoFiltro);
    }

    if (statusFiltro === 'Ativo') {
        filtrados = filtrados.filter(u => u.status !== 'Inativo');
    } else if (statusFiltro === 'Inativo') {
        filtrados = filtrados.filter(u => u.status === 'Inativo');
    } else if (statusFiltro === 'PrimeiroAcesso') {
        filtrados = filtrados.filter(u => u.status !== 'Inativo' && u.primeiro_acesso);
    } else if (statusFiltro === 'Validado') {
        filtrados = filtrados.filter(u => window.avaliarIdentidadeUsuario(u).validado);
    } else if (statusFiltro === 'PendenciaIdentidade') {
        filtrados = filtrados.filter(u => {
            if (u.status === 'Inativo') return false;
            const av = window.avaliarIdentidadeUsuario(u);
            return !av.temVinculoRH || !av.temCpfValido;
        });
    }

    if (termo) {
        filtrados = filtrados.filter(u => {
            const cargo = window.obterNomeCargoUsuario(u);
            const texto = `${u.nome_completo || ''} ${u.username || ''} ${cargo}`.toLowerCase();
            return texto.includes(termo);
        });
    }

    // Ordenação agrupada por filial (Matriz primeiro, depois nome da filial, depois nome do usuário)
    const mapaNomesFiliais = {};
    cacheFiliaisSistema.forEach(f => { mapaNomesFiliais[Number(f.id)] = f.nome; });

    const obterOrdemFilial = (u) => {
        if (u.filial_id === null) return '000_MATRIZ';
        return `001_${mapaNomesFiliais[Number(u.filial_id)] || 'Z_' + u.filial_id}`;
    };

    filtrados.sort((a, b) => {
        const cmpFilial = obterOrdemFilial(a).localeCompare(obterOrdemFilial(b));
        if (cmpFilial !== 0) return cmpFilial;
        return (a.nome_completo || a.username || '').localeCompare(b.nome_completo || b.username || '');
    });

    listaUsuariosFiltrados = filtrados;

    const totalFiltrados = filtrados.length;
    const totalPaginas = Math.max(1, Math.ceil(totalFiltrados / itensPorPaginaUsuarios));
    if (paginaAtualUsuarios > totalPaginas) paginaAtualUsuarios = totalPaginas;

    const inicio = (paginaAtualUsuarios - 1) * itensPorPaginaUsuarios;
    const fim = Math.min(inicio + itensPorPaginaUsuarios, totalFiltrados);
    const paginaSlice = filtrados.slice(inicio, fim);

    const contadorEl = document.getElementById('contadorFiltradosUsuarios');
    if (contadorEl) {
        if (totalFiltrados === 0) {
            contadorEl.textContent = 'Nenhum usuário encontrado.';
        } else {
            contadorEl.textContent = `Mostrando ${inicio + 1}–${fim} de ${totalFiltrados} usuário(s) (Total geral: ${listaUsuarios.length})`;
        }
    }

    window.renderizarControlesPaginacaoUsuarios(totalPaginas);

    if (paginaSlice.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 30px; color: #94a3b8;">Nenhum usuário encontrado para os filtros aplicados.</td></tr>';
        const btnToggle = document.getElementById('btnToggleAcordeaoFiliais');
        if (btnToggle) btnToggle.style.display = 'none';
        return;
    }

    // Agrupa apenas os itens da página atual
    const filiaisMap = new Map();
    paginaSlice.forEach(u => {
        const fKey = u.filial_id === null ? 'CENTRAL' : String(u.filial_id);
        if (!filiaisMap.has(fKey)) {
            const nomeGrupo = u.filial_id === null
                ? 'Matriz Corporativa'
                : (mapaNomesFiliais[Number(u.filial_id)] || (u.filiais && u.filiais.nome) || `Filial ${u.filial_id}`);
            filiaisMap.set(fKey, { nome: nomeGrupo, items: [] });
        }
        filiaisMap.get(fKey).items.push(u);
    });

    const btnToggle = document.getElementById('btnToggleAcordeaoFiliais');
    if (btnToggle) {
        if (filiaisMap.size > 1) {
            btnToggle.style.display = 'inline-flex';
            const todosRecolhidos = [...filiaisMap.keys()].every(k => filiaisRecolhidas.has(k));
            btnToggle.innerHTML = todosRecolhidos
                ? '<i class="fas fa-expand-alt"></i> Expandir Filiais'
                : '<i class="fas fa-compress-alt"></i> Recolher Filiais';
        } else {
            btnToggle.style.display = 'none';
        }
    }

    let htmlFinal = '';
    filiaisMap.forEach((group, fKeyStr) => {
        const estaRecolhido = !termo && filiaisRecolhidas.has(fKeyStr);
        const qtdAtivos = group.items.filter(u => u.status !== 'Inativo').length;
        const qtdPrim = group.items.filter(u => u.status !== 'Inativo' && u.primeiro_acesso).length;
        const qtdInat = group.items.filter(u => u.status === 'Inativo').length;

        htmlFinal += `
            <tr class="cfg-group-row ${estaRecolhido ? 'collapsed' : ''}" data-fkey="${fKeyStr}" onclick="window.toggleGrupoFilial('${fKeyStr}')">
                <td colspan="5" class="cfg-group-cell">
                    <div class="cfg-group-flex">
                        <span class="cfg-group-title">
                            <i class="fas fa-chevron-down cfg-group-chevron"></i>
                            <i class="${fKeyStr === 'CENTRAL' ? 'fas fa-globe' : 'fas fa-building'}"></i>
                            ${window.escHtmlConfig(group.nome)}
                        </span>
                        <div class="cfg-group-stats">
                            <span class="cfg-stat-chip">${group.items.length} na página</span>
                            <span class="cfg-stat-chip ok">${qtdAtivos} ativos</span>
                            ${qtdPrim > 0 ? `<span class="cfg-stat-chip warn">${qtdPrim} 1º acesso</span>` : ''}
                            ${qtdInat > 0 ? `<span class="cfg-stat-chip off">${qtdInat} inativos</span>` : ''}
                        </div>
                    </div>
                </td>
            </tr>
        `;

        if (estaRecolhido) return;

        group.items.forEach(u => {
            const isCurrent = u.id === window.currentUser.id;
            const amISuperAdmin = window.isUsuarioGlobal();
            const lockedByBranch = !amISuperAdmin && (u.filial_id != window.currentUser.filial_id);
            const isLocked = isCurrent || lockedByBranch;

            const colabRH = window.encontrarColaboradorRHDoUsuario(u);
            const colabInativoNoRH = colabRH && (colabRH.status === 'Inativo' || colabRH.status === 'Desligado');
            const isAtivo = u.status !== 'Inativo';
            const temExcecao = window.usuarioTemExcecaoMenu(u.id);
            const avId = window.avaliarIdentidadeUsuario(u);

            let identidadeHtml = '';
            if (isAtivo) {
                const temPinAssinatura = !!(u.pin_assinatura_hash && String(u.pin_assinatura_hash).trim() !== '');
                const badgePinHtml = temPinAssinatura
                    ? ` <span style="background: rgba(168, 85, 247, 0.15); color: #c084fc; border: 1px solid rgba(168, 85, 247, 0.35); padding: 1px 6px; border-radius: 5px; font-size: 0.63rem; font-weight: 700;" title="PIN de assinatura digital configurado"><i class="fas fa-signature"></i> PIN</span>`
                    : '';
                if (avId.validado) {
                    identidadeHtml = `<div style="margin-top: 4px;"><span style="background: rgba(16, 185, 129, 0.12); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.28); padding: 1px 6px; border-radius: 5px; font-size: 0.65rem; font-weight: 700;" title="Vínculo RH + CPF válido + senha pessoal definida"><i class="fas fa-check-circle"></i> Validado</span>${badgePinHtml}</div>`;
                } else {
                    const faltas = avId.pendencias.filter(p => p !== '1º acesso pendente');
                    if (faltas.length > 0) {
                        identidadeHtml = `<div style="margin-top: 4px;"><span style="background: rgba(245, 158, 11, 0.12); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.3); padding: 1px 6px; border-radius: 5px; font-size: 0.64rem; font-weight: 600;" title="Pendências para assinatura digital: ${window.escHtmlConfig(faltas.join(', '))}"><i class="fas fa-exclamation-triangle"></i> ${window.escHtmlConfig(faltas[0])}</span></div>`;
                    }
                }
            }

            let statusBadge = '';
            if (!isAtivo) {
                const dtDesl = colabInativoNoRH && colabRH.data_desligamento ? ` em ${colabRH.data_desligamento.split('-').reverse().join('/')}` : '';
                const motivo = colabInativoNoRH
                    ? `<div style="font-size: 0.67rem; color: #f87171; margin-top: 3px; font-weight: 600;"><i class="fas fa-user-slash"></i> ${window.escHtmlConfig(colabRH.status)} no RH${dtDesl}</div>`
                    : `<div style="font-size: 0.67rem; color: #94a3b8; margin-top: 3px;">Inativado manualmente</div>`;
                statusBadge = `<span style="background: rgba(239, 68, 68, 0.14); color: #f87171; padding: 3px 8px; border-radius: 6px; font-size: 0.72rem; border: 1px solid rgba(239, 68, 68, 0.3); font-weight: 700;">Inativo</span>${motivo}`;
            } else if (u.primeiro_acesso) {
                statusBadge = `<span style="background: rgba(245, 158, 11, 0.14); color: #fbbf24; padding: 3px 8px; border-radius: 6px; font-size: 0.72rem; border: 1px solid rgba(245, 158, 11, 0.35); font-weight: 600;">1º Acesso</span>${identidadeHtml}`;
            } else {
                statusBadge = `<span style="background: rgba(16, 185, 129, 0.14); color: #34d399; padding: 3px 8px; border-radius: 6px; font-size: 0.72rem; border: 1px solid rgba(16, 185, 129, 0.35); font-weight: 600;">Ativo</span>${identidadeHtml}`;
            }

            const filialBaseHtml = u.filial_id === null
                ? '<span style="color:#fde047; font-weight:600;"><i class="fas fa-globe"></i> Corporativo</span>'
                : `<span style="color:#f8fafc; font-weight:600;">${window.escHtmlConfig(group.nome)}</span>`;

            const idsExtras = window.obterFiliaisExtrasDoUsuario(u).filter(idEx => Number(idEx) !== Number(u.filial_id));
            let badgesExtrasHtml = '';
            if (u.filial_id !== null && idsExtras.length > 0) {
                const nomesExtras = idsExtras.map(idEx => mapaNomesFiliais[Number(idEx)] || `Filial ${idEx}`);
                badgesExtrasHtml = `
                    <div style="margin-top: 4px; display: flex; flex-wrap: wrap; justify-content: center; gap: 4px;">
                        ${nomesExtras.map(n => `<span style="background: rgba(56, 189, 248, 0.14); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.3); padding: 1px 6px; border-radius: 12px; font-size: 0.67rem; font-weight: 600;">+ ${window.escHtmlConfig(n)}</span>`).join('')}
                    </div>
                `;
            }

            const nomeDoCargo = window.obterNomeCargoUsuario(u);
            const badgeExcecaoHtml = temExcecao
                ? `<div style="margin-top: 3px;"><span class="badge-excecao" title="Regras de menu personalizadas"><i class="fas fa-user-shield"></i> Exceção</span></div>`
                : '';

            let botoesAcao = '';
            if (isLocked) {
                botoesAcao = `
                    <div style="display:flex; justify-content:flex-end; padding-right:18px;">
                        <button disabled class="cfg-action-btn" style="background:rgba(255,255,255,0.03); color:rgba(255,255,255,0.25); cursor:not-allowed;" title="Acesso bloqueado"><i class="fas fa-lock"></i></button>
                    </div>`;
            } else {
                const btnStatus = isAtivo
                    ? `<button onclick="window.alternarStatusUsuario(${u.id}, 'Inativo')" class="cfg-action-btn danger" title="Inativar Usuário"><i class="fas fa-ban"></i></button>`
                    : `<button onclick="window.alternarStatusUsuario(${u.id}, 'Ativo')" class="cfg-action-btn success" title="Reativar Usuário"><i class="fas fa-check"></i></button>`;

                const filialParam = u.filial_id === null ? 'null' : u.filial_id;
                botoesAcao = `
                    <div style="display: flex; gap: 5px; justify-content: flex-end; padding-right: 18px;">
                        <button onclick="window.abrirAcessosDoUsuario(${u.id}, ${filialParam})" class="cfg-action-btn shield" title="Permissões de menu"><i class="fas fa-user-shield"></i></button>
                        <button onclick="window.abrirWhatsAppPorIdUsuario(${u.id})" class="cfg-action-btn wpp" title="Enviar acesso no WhatsApp"><i class="fab fa-whatsapp"></i></button>
                        <button onclick="window.abrirModalEdicaoUsuario(${u.id})" class="cfg-action-btn edit" title="Editar cadastro"><i class="fas fa-edit"></i></button>
                        <button onclick="window.resetarSenhaUsuario(${u.id})" class="cfg-action-btn key" title="Gerar nova senha provisória segura"><i class="fas fa-key"></i></button>
                        ${(u.pin_assinatura_hash || u.pin_bloqueado_ate) ? `<button onclick="window.resetarPinAssinaturaUsuario(${u.id})" class="cfg-action-btn shield" title="Resetar / Desbloquear PIN de Assinatura"><i class="fas fa-signature"></i></button>` : ''}
                        ${btnStatus}
                        <button onclick="window.excluirUsuario(${u.id})" class="cfg-action-btn danger" title="Excluir Permanentemente"><i class="fas fa-trash-alt"></i></button>
                    </div>
                `;
            }

            htmlFinal += `
            <tr class="user-row" style="border-bottom: 1px solid rgba(255,255,255,0.04);">
                <td style="padding: 9px 18px; text-align: left;">
                    <div class="cfg-user-cell">
                        <div class="cfg-avatar ${isAtivo ? '' : 'inativo'}">${window.obterIniciaisConfig(u.nome_completo, u.username)}</div>
                        <div>
                            <div style="font-weight: 600; color: #f8fafc; font-size: 0.88rem;">
                                ${u.nome_completo ? window.escHtmlConfig(u.nome_completo) : '<span style="color:#94a3b8;font-style:italic;">Sem Nome Cadastrado</span>'}
                                ${isCurrent ? '<span style="color:#38bdf8; font-size:0.72rem; margin-left:4px;">(Você)</span>' : ''}
                            </div>
                            <div style="font-size: 0.74rem; color: #38bdf8; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                                <span><i class="fas fa-at" style="font-size:0.68rem;"></i> ${window.escHtmlConfig(u.username)}</span>
                                ${u.cpf ? `<span style="color:#94a3b8; font-size:0.7rem;"><i class="fas fa-id-card" style="font-size:0.66rem;"></i> ${window.escHtmlConfig(window.mascararCPF(u.cpf))}</span>` : ''}
                            </div>
                        </div>
                    </div>
                </td>
                <td style="text-align: center; padding: 9px 10px;">
                    <span style="font-size: 0.76rem; background: rgba(255,255,255,0.05); padding: 3px 9px; border-radius: 20px; color: #cbd5e1; border: 1px solid rgba(255,255,255,0.1);">${window.escHtmlConfig(nomeDoCargo)}</span>
                    ${badgeExcecaoHtml}
                </td>
                <td style="font-size: 0.78rem; color: #94a3b8; text-align: center; padding: 9px 10px;">
                    ${filialBaseHtml}
                    ${badgesExtrasHtml}
                </td>
                <td style="text-align: center; padding: 9px 10px;">${statusBadge}</td>
                <td style="text-align: right; padding: 9px 0;">${botoesAcao}</td>
            </tr>`;
        });
    });

    tbody.innerHTML = htmlFinal;
};

window.renderizarControlesPaginacaoUsuarios = function(totalPaginas) {
    const container = document.getElementById('controlesPaginacaoUsuarios');
    if (!container) return;

    if (totalPaginas <= 1) {
        container.innerHTML = '';
        return;
    }

    let html = `
        <button class="cfg-page-btn" ${paginaAtualUsuarios <= 1 ? 'disabled' : ''} onclick="window.irParaPaginaUsuarios(${paginaAtualUsuarios - 1})" title="Página anterior">
            <i class="fas fa-chevron-left"></i>
        </button>
    `;

    const maxVisiveis = 5;
    let start = Math.max(1, paginaAtualUsuarios - 2);
    let end = Math.min(totalPaginas, start + maxVisiveis - 1);
    if (end - start < maxVisiveis - 1) start = Math.max(1, end - maxVisiveis + 1);

    if (start > 1) {
        html += `<button class="cfg-page-btn" onclick="window.irParaPaginaUsuarios(1)">1</button>`;
        if (start > 2) html += `<span style="padding:0 4px;">...</span>`;
    }

    for (let p = start; p <= end; p++) {
        html += `<button class="cfg-page-btn ${p === paginaAtualUsuarios ? 'active' : ''}" onclick="window.irParaPaginaUsuarios(${p})">${p}</button>`;
    }

    if (end < totalPaginas) {
        if (end < totalPaginas - 1) html += `<span style="padding:0 4px;">...</span>`;
        html += `<button class="cfg-page-btn" onclick="window.irParaPaginaUsuarios(${totalPaginas})">${totalPaginas}</button>`;
    }

    html += `
        <button class="cfg-page-btn" ${paginaAtualUsuarios >= totalPaginas ? 'disabled' : ''} onclick="window.irParaPaginaUsuarios(${paginaAtualUsuarios + 1})" title="Próxima página">
            <i class="fas fa-chevron-right"></i>
        </button>
    `;

    container.innerHTML = html;
};

window.filtrarUsuariosTabela = function() {
    window.aoAlterarFiltroUsuarios();
};

// ==================== ABA 3: DIAGNÓSTICO & SEGURANÇA ====================
window.renderizarDiagnosticoSeguranca = function() {
    const elExc = document.getElementById('diagListaExcecoes');
    const elPrim = document.getElementById('diagListaPrimeiroAcesso');
    const elMulti = document.getElementById('diagListaMultiFilial');
    const elPendId = document.getElementById('diagListaPendenciaIdentidade');
    if (!elExc || !elPrim || !elMulti) return;

    const comExcecao = listaUsuarios.filter(u => window.usuarioTemExcecaoMenu(u.id));
    const emPrimeiroAcesso = listaUsuarios.filter(u => u.status !== 'Inativo' && u.primeiro_acesso);
    const multiFilial = listaUsuarios.filter(u => u.filial_id !== null && window.obterFiliaisExtrasDoUsuario(u).length > 0);
    const comPendIdentidade = listaUsuarios.filter(u => {
        if (u.status === 'Inativo') return false;
        const av = window.avaliarIdentidadeUsuario(u);
        return !av.temVinculoRH || !av.temCpfValido;
    });

    document.getElementById('diagCountExcecoes').textContent = comExcecao.length;
    document.getElementById('diagCountPrimeiroAcesso').textContent = emPrimeiroAcesso.length;
    document.getElementById('diagCountMultiFilial').textContent = multiFilial.length;
    const elCountPend = document.getElementById('diagCountPendenciaIdentidade');
    if (elCountPend) elCountPend.textContent = comPendIdentidade.length;

    if (elPendId) {
        elPendId.innerHTML = comPendIdentidade.length === 0
            ? '<div style="color:#34d399; font-size:0.82rem; padding:10px;"><i class="fas fa-check-circle"></i> Todos os usuários ativos estão com vínculo RH e CPF validados!</div>'
            : comPendIdentidade.map(u => {
                const av = window.avaliarIdentidadeUsuario(u);
                const faltas = av.pendencias.filter(p => p !== '1º acesso pendente').join(' • ');
                return `
                    <div class="cfg-diag-item">
                        <div>
                            <strong style="color:#f8fafc; display:block;">${window.escHtmlConfig(u.nome_completo || u.username)}</strong>
                            <span style="font-size:0.74rem; color:#f87171;">${window.escHtmlConfig(u.username)} • ${window.escHtmlConfig(faltas)}</span>
                        </div>
                        <button class="cfg-action-btn edit" onclick="window.abrirModalEdicaoUsuario(${u.id})" title="Completar vínculo RH e CPF"><i class="fas fa-user-edit"></i></button>
                    </div>
                `;
            }).join('');
    }

    elExc.innerHTML = comExcecao.length === 0
        ? '<div style="color:#64748b; font-size:0.82rem; padding:10px;">Nenhum usuário com exceção individual.</div>'
        : comExcecao.map(u => {
            const qtd = (cachePermissoesFiliais[`user_${u.id}`] || []).length;
            const fParam = u.filial_id === null ? 'null' : u.filial_id;
            return `
                <div class="cfg-diag-item">
                    <div>
                        <strong style="color:#f8fafc; display:block;">${window.escHtmlConfig(u.nome_completo || u.username)}</strong>
                        <span style="font-size:0.74rem; color:#94a3b8;">${window.escHtmlConfig(u.username)} • ${qtd} tela(s) customizadas</span>
                    </div>
                    <div style="display:flex; gap:6px;">
                        <button class="cfg-action-btn shield" onclick="window.abrirAcessosDoUsuario(${u.id}, ${fParam})" title="Ver permissões"><i class="fas fa-user-shield"></i></button>
                        <button class="cfg-action-btn key" onclick="window.resetarExcecaoRapida(${u.id}, '${window.escHtmlConfig(u.username)}')" title="Voltar ao padrão do cargo"><i class="fas fa-undo"></i></button>
                    </div>
                </div>
            `;
        }).join('');

    elPrim.innerHTML = emPrimeiroAcesso.length === 0
        ? '<div style="color:#64748b; font-size:0.82rem; padding:10px;">Todos os usuários ativos já trocaram a senha inicial.</div>'
        : emPrimeiroAcesso.map(u => `
            <div class="cfg-diag-item">
                <div>
                    <strong style="color:#f8fafc; display:block;">${window.escHtmlConfig(u.nome_completo || u.username)}</strong>
                    <span style="font-size:0.74rem; color:#fbbf24;">Login: ${window.escHtmlConfig(u.username)}</span>
                </div>
                <button class="cfg-action-btn wpp" onclick="window.abrirWhatsAppPorIdUsuario(${u.id})" title="Reenviar dados no WhatsApp"><i class="fab fa-whatsapp"></i></button>
            </div>
        `).join('');

    const mapaFiliais = {};
    cacheFiliaisSistema.forEach(f => { mapaFiliais[Number(f.id)] = f.nome; });

    elMulti.innerHTML = multiFilial.length === 0
        ? '<div style="color:#64748b; font-size:0.82rem; padding:10px;">Nenhum usuário com filiais adicionais configuradas.</div>'
        : multiFilial.map(u => {
            const extras = window.obterFiliaisExtrasDoUsuario(u).map(id => mapaFiliais[Number(id)] || `Filial ${id}`).join(', ');
            return `
                <div class="cfg-diag-item">
                    <div>
                        <strong style="color:#f8fafc; display:block;">${window.escHtmlConfig(u.nome_completo || u.username)}</strong>
                        <span style="font-size:0.74rem; color:#38bdf8;">Extras: ${window.escHtmlConfig(extras)}</span>
                    </div>
                    <button class="cfg-action-btn edit" onclick="window.abrirModalEdicaoUsuario(${u.id})" title="Editar filiais"><i class="fas fa-edit"></i></button>
                </div>
            `;
        }).join('');
};

window.resetarExcecaoRapida = async function(userId, username) {
    const ok = await window.confirmarConfig(
        'Restaurar Herança',
        `Fazer o usuário ${username} voltar a herdar automaticamente as permissões do cargo dele?`,
        'Restaurar',
        '#f59e0b'
    );
    if (!ok) return;

    try {
        const chave = `user_${userId}`;
        await db.updatePermissoesDB(chave, ['__RESET__']);
        if (typeof db.limparPermissoesAcoesAlvo === 'function') {
            await db.limparPermissoesAcoesAlvo('usuario', String(userId));
        }
        cachePermissoesFiliais[chave] = ['__RESET__'];
        delete cacheExcecoesAcoesUsuarios[String(userId)];
        if (window.permissoesGlobais) window.permissoesGlobais[chave] = ['__RESET__'];

        window.notificarConfig(`Herança restaurada para ${username}.`, 'success');
        window.atualizarKPIsUsuarios();
        window.aplicarFiltrosUsuarios();
        window.renderizarDiagnosticoSeguranca();
    } catch (e) {
        console.error(e);
        window.notificarConfig('Erro ao restaurar herança.', 'error');
    }
};

// ==================== EXPORTAÇÃO CSV ====================
window.exportarUsuariosCSV = function() {
    const baseExport = listaUsuariosFiltrados.length > 0 ? listaUsuariosFiltrados : listaUsuarios;
    if (!baseExport || baseExport.length === 0) {
        window.notificarConfig('Não há usuários para exportar.', 'warning');
        return;
    }

    const mapaFiliais = {};
    cacheFiliaisSistema.forEach(f => { mapaFiliais[Number(f.id)] = f.nome; });

    const linhas = [['Nome Completo', 'Username', 'CPF', 'Vinculo RH', 'Identidade Validada', 'Cargo', 'Filial Base', 'Filiais Extras', 'Status', 'Excecao Menu']];
    baseExport.forEach(u => {
        const cargo = window.obterNomeCargoUsuario(u);
        const filialBase = u.filial_id === null ? 'Corporativo' : (mapaFiliais[Number(u.filial_id)] || `Filial ${u.filial_id}`);
        const extras = window.obterFiliaisExtrasDoUsuario(u).map(id => mapaFiliais[Number(id)] || `Filial ${id}`).join(' | ');
        const status = u.status === 'Inativo' ? 'Inativo' : (u.primeiro_acesso ? '1o Acesso' : 'Ativo');
        const exc = window.usuarioTemExcecaoMenu(u.id) ? 'Sim' : 'Nao';
        const av = window.avaliarIdentidadeUsuario(u);
        const cpfFmt = u.cpf ? window.formatarCPF(u.cpf) : '';

        linhas.push([u.nome_completo || '', u.username || '', cpfFmt, av.temVinculoRH ? 'Sim' : 'Nao', av.validado ? 'Sim' : 'Nao', cargo, filialBase, extras, status, exc]);
    });

    const csv = '\uFEFF' + linhas.map(l => l.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `usuarios_sgc_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
};

// ==================== CRUD DE USUÁRIOS ====================
window.adicionarUsuario = async function() {
    const nomeCompleto = document.getElementById('novoNomeCompleto').value.trim().toUpperCase();
    const nome = document.getElementById('novoUsername').value.trim().toUpperCase();
    const cpfRaw = document.getElementById('novoCpf')?.value || '';
    const cpfLimpo = window.limparCPF(cpfRaw);
    const emailCorp = (document.getElementById('novoEmailCorporativo')?.value || '').trim().toLowerCase() || null;

    if (!nomeCompleto) { window.notificarConfig('Preencha ou selecione o nome completo.', 'warning'); return; }
    if (!nome) { window.notificarConfig('Preencha o username (login).', 'warning'); return; }
    if (cpfLimpo && !window.validarCPF(cpfLimpo)) {
        window.notificarConfig('O CPF informado é inválido. Confira os dígitos.', 'warning');
        return;
    }

    const selectFilial = document.getElementById('novoUserFilial');
    const selectCargo = document.getElementById('novoUserCargo');

    if (!selectFilial || selectFilial.value === '') {
        window.notificarConfig('Selecione a Filial do usuário.', 'warning'); return;
    }
    if (!selectCargo || selectCargo.value === '') {
        window.notificarConfig('Selecione o Cargo do usuário.', 'warning'); return;
    }

    const filialSelecionada = selectFilial.value === 'CENTRAL' ? null : parseInt(selectFilial.value, 10);
    const cargoOption = selectCargo.options[selectCargo.selectedIndex];
    const systemRole = cargoOption.getAttribute('data-role');
    const centroCustoId = cargoOption.getAttribute('data-cc');
    const cargoId = parseInt(selectCargo.value, 10);

    if ((systemRole === 'Gerente' || systemRole === 'SuperAdmin') && !window.isUsuarioGlobal()) {
        window.notificarConfig('Somente o Administrador Global pode criar acessos neste nível hierárquico.', 'error');
        return;
    }

    if (todosUsuariosCache.some(u => String(u.username || '').toUpperCase() === nome)) {
        window.notificarConfig('Este username já existe no sistema! Escolha outro nome de acesso.', 'warning');
        return;
    }
    if (cpfLimpo && todosUsuariosCache.some(u => window.limparCPF(u.cpf) === cpfLimpo)) {
        window.notificarConfig('Já existe um usuário cadastrado com este CPF!', 'warning');
        return;
    }

    let filiaisExtrasIds = [];
    if (window.isEstritamenteSuperAdmin()) {
        const chksExtras = document.querySelectorAll('.chk-novo-filial-extra:checked');
        filiaisExtrasIds = Array.from(chksExtras)
            .map(chk => parseInt(chk.value, 10))
            .filter(id => !isNaN(id) && id !== filialSelecionada);
    }

    const selColabId = document.getElementById('novoColaboradorId')?.value || document.getElementById('selectColaboradorRH')?.value || '';
    let colaboradorIdFinal = null;
    let telefoneColab = '';
    if (selColabId) {
        const colabObj = cacheColaboradoresRH.find(c => String(c.id) === String(selColabId));
        if (colabObj) {
            colaboradorIdFinal = colabObj.id;
            if (colabObj.telefone) telefoneColab = colabObj.telefone;
        }
        if (todosUsuariosCache.some(u => u.colaborador_id != null && String(u.colaborador_id) === String(selColabId))) {
            window.notificarConfig('Este colaborador do RH já possui um usuário vinculado!', 'warning');
            return;
        }
    }

    try {
        const senhaProvisoria = window.gerarSenhaProvisoriaSegura(8);
        const senhaHash = await window.hashSenhaSHA256(senhaProvisoria);

        const novoUsuarioObj = {
            nome_completo: nomeCompleto,
            username: nome,
            senha_hash: senhaHash,
            role: systemRole,
            primeiro_acesso: true,
            filial_id: filialSelecionada,
            cargo_id: cargoId,
            centro_custo_id: centroCustoId ? parseInt(centroCustoId, 10) : null,
            status: 'Ativo',
            colaborador_id: colaboradorIdFinal,
            cpf: cpfLimpo || null,
            email_corporativo: emailCorp
        };

        await db.addUsuario(novoUsuarioObj);

        if (window.isEstritamenteSuperAdmin() && filiaisExtrasIds.length > 0) {
            const usuarioCriado = await db.getUsuarioByUsername(nome);
            if (usuarioCriado && usuarioCriado.id) {
                await window.salvarFiliaisExtrasNoBanco(usuarioCriado.id, nome, filiaisExtrasIds);
            }
        }

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('Gestão de Usuários', 'Criação de Usuário', `Novo usuário cadastrado: ${nomeCompleto} (${nome}) | Vínculo RH: ${colaboradorIdFinal || 'Manual'} | CPF: ${cpfLimpo ? window.mascararCPF(cpfLimpo) : 'Não informado'} | Permissão Base: ${systemRole} | Filiais Extras: ${filiaisExtrasIds.join(',') || 'Nenhuma'}`);
        }

        window.limparSelecaoColaboradorRH();
        document.querySelectorAll('.chk-novo-filial-extra').forEach(c => { c.checked = false; });
        window.fecharModalNovoUsuario();

        await window.renderizarUsuarios();
        window.notificarConfig(`Usuário ${nome} criado com senha provisória segura!`, 'success');
        window.abrirModalWhatsAppUsuario(nome, nomeCompleto, telefoneColab, false, senhaProvisoria);
    } catch (e) {
        console.error(e);
        window.notificarConfig(`Erro ao registrar o usuário: ${e.message || 'verifique os dados ou se o SQL da Fase 1 foi executado.'}`, 'error');
    }
};

window.resetarSenhaUsuario = async function(id) {
    const u = todosUsuariosCache.find(user => user.id === id);
    if (!u || !window.verificarPermissaoAcao(u)) return;

    const ok = await window.confirmarConfig(
        'Gerar Nova Senha Provisória',
        `Deseja resetar o acesso de ${u.username} gerando uma nova senha provisória aleatória e desbloqueando a conta? Ele precisará criar uma senha forte no próximo login.`,
        'Gerar Nova Senha',
        '#f59e0b'
    );
    if (!ok) return;

    try {
        const senhaProvisoria = window.gerarSenhaProvisoriaSegura(8);
        const senhaHash = await window.hashSenhaSHA256(senhaProvisoria);

        await db.updateUsuarioSenhaEReset(id, senhaHash);

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('Gestão de Usuários', 'Edição de Segurança', `Senha provisória aleatória gerada para ${u.username} (conta desbloqueada para 1º acesso).`);
        }

        const colabRH = window.encontrarColaboradorRHDoUsuario(u);
        const telefone = colabRH && colabRH.telefone ? colabRH.telefone : '';

        await window.renderizarUsuarios();
        window.notificarConfig(`Nova senha provisória gerada para ${u.username}.`, 'success');
        window.abrirModalWhatsAppUsuario(u.username, u.nome_completo || '', telefone, true, senhaProvisoria);
    } catch (e) {
        console.error(e);
        window.notificarConfig('Erro ao resetar a senha do usuário.', 'error');
    }
};

window.excluirUsuario = async function(id) {
    const u = todosUsuariosCache.find(user => user.id === id);
    if (!u || !window.verificarPermissaoAcao(u)) return;

    const ok = await window.confirmarConfig(
        'Excluir Usuário Permanentemente',
        `Tem certeza que deseja excluir o acesso de ${u.username}? Esta ação não pode ser desfeita.`,
        'Sim, Excluir',
        '#ef4444'
    );
    if (!ok) return;

    try {
        await db.deleteUsuario(id);
        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('Gestão de Usuários', 'Exclusão de Usuário', `O usuário ${u.username} foi excluído permanentemente do sistema.`);
        }

        window.notificarConfig('Usuário excluído com sucesso.', 'success');
        await window.renderizarUsuarios();
    } catch (e) {
        console.error(e);
        window.notificarConfig('Erro ao excluir o usuário.', 'error');
    }
};

window.popularSelectColaboradorEdicao = function(filialId, editUserId, colaboradorIdAtual = null) {
    const sel = document.getElementById('editSelectColaboradorRH');
    if (!sel) return;

    const idsOcupados = new Set(
        (todosUsuariosCache || [])
            .filter(u => String(u.id) !== String(editUserId) && u.colaborador_id != null)
            .map(u => String(u.colaborador_id))
    );

    let candidatos = (cacheColaboradoresRH || []).filter(c => {
        const ehAtual = colaboradorIdAtual != null && String(c.id) === String(colaboradorIdAtual);
        if (ehAtual) return true;
        if (idsOcupados.has(String(c.id))) return false;
        const ativo = (c.status === 'Ativo' || !c.status);
        if (!ativo) return false;
        if (filialId && filialId !== 'CENTRAL') {
            return String(c.filial_id) === String(filialId);
        }
        return true;
    });

    let html = '<option value="">-- Sem vínculo formal no RH --</option>';
    candidatos.forEach(c => {
        const cpfTag = c.cpf ? ` • ${window.mascararCPF(c.cpf)}` : '';
        const selected = (colaboradorIdAtual != null && String(c.id) === String(colaboradorIdAtual)) ? 'selected' : '';
        html += `<option value="${c.id}" ${selected}>${window.escHtmlConfig(c.nome + cpfTag)}</option>`;
    });
    sel.innerHTML = html;
};

window.aoSelecionarColaboradorEdicao = function(colabId) {
    const hidden = document.getElementById('editColaboradorId');
    if (hidden) hidden.value = colabId || '';
    if (!colabId) return;

    const colab = (cacheColaboradoresRH || []).find(c => String(c.id) === String(colabId));
    if (!colab) return;

    const elCpf = document.getElementById('editCpf');
    const elEmail = document.getElementById('editEmailCorporativo');
    const elNome = document.getElementById('editNomeCompleto');

    if (elNome && !elNome.value.trim()) elNome.value = (colab.nome || '').toUpperCase();
    if (elCpf && !window.limparCPF(elCpf.value) && colab.cpf) elCpf.value = window.formatarCPF(colab.cpf);
    if (elEmail && !elEmail.value.trim() && colab.email_corp) elEmail.value = String(colab.email_corp).trim().toLowerCase();
};

window.abrirModalEdicaoUsuario = async function(id) {
    const u = todosUsuariosCache.find(user => user.id === id);
    if (!u || !window.verificarPermissaoAcao(u)) return;

    document.getElementById('editUserId').value = u.id;
    document.getElementById('editNomeCompleto').value = u.nome_completo || '';
    document.getElementById('editUsername').value = u.username;
    const elEditColab = document.getElementById('editColaboradorId');
    const elEditCpf = document.getElementById('editCpf');
    const elEditEmail = document.getElementById('editEmailCorporativo');
    if (elEditColab) elEditColab.value = u.colaborador_id != null ? String(u.colaborador_id) : '';
    if (elEditCpf) elEditCpf.value = u.cpf ? window.formatarCPF(u.cpf) : '';
    if (elEditEmail) elEditEmail.value = u.email_corporativo || '';

    const selectFilial = document.getElementById('editUserFilial');
    if (!selectFilial) return;

    if (window.isUsuarioGlobal()) {
        try {
            const filiais = await db.getTodasFiliaisAdmin();
            cacheFiliaisSistema = filiais || [];
            let options = '<option value="" disabled>-- Selecione a Filial --</option>';
            options += '<option value="CENTRAL">ADMINISTRAÇÃO (Corporativo / Global)</option>';
            cacheFiliaisSistema.forEach(f => { options += `<option value="${f.id}">${window.escHtmlConfig(f.nome)}</option>`; });
            selectFilial.innerHTML = options;
            selectFilial.disabled = false;
        } catch (e) {
            console.error("Erro ao listar filiais no modal de edição:", e);
        }
    } else {
        const fValue = window.currentUser.filial_id === null ? 'CENTRAL' : window.currentUser.filial_id;
        let nomeFilial = (u.filiais && u.filiais.nome) || (window.currentUser.filiais && window.currentUser.filiais.nome) || `Filial ${fValue}`;
        selectFilial.innerHTML = `<option value="${fValue}">${window.escHtmlConfig(nomeFilial)}</option>`;
        selectFilial.disabled = true;
    }

    const userFilialValue = u.filial_id === null ? 'CENTRAL' : u.filial_id.toString();
    selectFilial.value = userFilialValue;

    window.popularSelectColaboradorEdicao(userFilialValue, u.id, u.colaborador_id);
    await window.carregarCargosParaFilialEdicao(userFilialValue, u.cargo_id);

    const boxExtras = document.getElementById('containerEditFiliaisExtras');
    if (window.isEstritamenteSuperAdmin()) {
        const extrasAtuais = window.obterFiliaisExtrasDoUsuario(u);
        window.atualizarCheckboxesFiliaisExtrasEdicao(extrasAtuais);
    } else if (boxExtras) {
        boxExtras.style.display = 'none';
    }

    document.getElementById('modalEdicaoUsuario').style.display = 'flex';
};

window.fecharModalEdicaoUsuario = function() {
    document.getElementById('modalEdicaoUsuario').style.display = 'none';
};

window.carregarCargosParaFilialEdicao = async function(filialId, cargoIdSelecionado = null) {
    const selectCargo = document.getElementById('editUserCargo');
    if (!selectCargo || !filialId) return;

    selectCargo.innerHTML = '<option value="">Carregando Cargos...</option>';
    try {
        let query = supabaseClient.from('cargos')
            .select('id, nome, nivel_hierarquico, nivel_acesso, centro_custo_id')
            .eq('status', 'Ativo');

        if (filialId === 'CENTRAL') {
            query = query.is('filial_id', null);
        } else {
            query = query.eq('filial_id', parseInt(filialId, 10));
        }

        const { data, error } = await query;
        if (error) throw error;

        let options = '<option value="" disabled selected>-- Selecione o Cargo --</option>';
        if (data && data.length > 0) {
            data.forEach(c => {
                const ccAttr = c.centro_custo_id ? c.centro_custo_id : '';
                options += `<option value="${c.id}" data-role="${c.nivel_acesso}" data-cc="${ccAttr}">${window.escHtmlConfig(c.nome)} (${window.escHtmlConfig(c.nivel_hierarquico)})</option>`;
            });
        } else {
            options = '<option value="" disabled selected>Nenhum Cargo Configurado</option>';
        }
        selectCargo.innerHTML = options;

        if (cargoIdSelecionado) {
            selectCargo.value = cargoIdSelecionado;
        }
    } catch (e) {
        console.error("Erro ao puxar cargos no modal de edição:", e);
        selectCargo.innerHTML = '<option value="" disabled selected>Erro ao carregar Organograma</option>';
    }
};

window.salvarEdicaoUsuario = async function() {
    const id = parseInt(document.getElementById('editUserId').value, 10);
    const nomeCompleto = document.getElementById('editNomeCompleto').value.trim().toUpperCase();
    const nome = document.getElementById('editUsername').value.trim().toUpperCase();
    const cpfLimpo = window.limparCPF(document.getElementById('editCpf')?.value || '');
    const emailCorp = (document.getElementById('editEmailCorporativo')?.value || '').trim().toLowerCase() || null;
    const selColabEdit = document.getElementById('editSelectColaboradorRH')?.value || document.getElementById('editColaboradorId')?.value || '';
    const selectFilial = document.getElementById('editUserFilial');
    const selectCargo = document.getElementById('editUserCargo');

    if (!nomeCompleto) { window.notificarConfig('Preencha o nome completo.', 'warning'); return; }
    if (!nome) { window.notificarConfig('Preencha o username.', 'warning'); return; }
    if (cpfLimpo && !window.validarCPF(cpfLimpo)) {
        window.notificarConfig('O CPF informado é inválido. Confira os dígitos.', 'warning');
        return;
    }
    if (!selectFilial || selectFilial.value === '') { window.notificarConfig('Selecione a Filial.', 'warning'); return; }
    if (!selectCargo || selectCargo.value === '') { window.notificarConfig('Selecione o Cargo.', 'warning'); return; }

    if (todosUsuariosCache.some(u => u.id !== id && String(u.username || '').toUpperCase() === nome)) {
        window.notificarConfig('Já existe outro usuário com este username.', 'warning');
        return;
    }
    if (cpfLimpo && todosUsuariosCache.some(u => u.id !== id && window.limparCPF(u.cpf) === cpfLimpo)) {
        window.notificarConfig('Já existe outro usuário cadastrado com este CPF.', 'warning');
        return;
    }
    let colaboradorIdFinal = null;
    if (selColabEdit) {
        if (todosUsuariosCache.some(u => u.id !== id && u.colaborador_id != null && String(u.colaborador_id) === String(selColabEdit))) {
            window.notificarConfig('Este colaborador do RH já está vinculado a outro usuário.', 'warning');
            return;
        }
        const colabObj = cacheColaboradoresRH.find(c => String(c.id) === String(selColabEdit));
        colaboradorIdFinal = colabObj ? colabObj.id : selColabEdit;
    }

    const filialSelecionada = selectFilial.value === 'CENTRAL' ? null : parseInt(selectFilial.value, 10);
    const cargoOption = selectCargo.options[selectCargo.selectedIndex];
    const systemRole = cargoOption.getAttribute('data-role');
    const centroCustoId = cargoOption.getAttribute('data-cc');
    const cargoId = parseInt(selectCargo.value, 10);
    const cargoNome = cargoOption.text;

    if ((systemRole === 'Gerente' || systemRole === 'SuperAdmin') && !window.isUsuarioGlobal()) {
        window.notificarConfig('Apenas Administradores Globais podem conceder cargos deste nível.', 'error');
        return;
    }

    try {
        const { error } = await supabaseClient.from('usuarios').update({
            nome_completo: nomeCompleto,
            username: nome,
            filial_id: filialSelecionada,
            cargo_id: cargoId,
            role: systemRole,
            centro_custo_id: centroCustoId ? parseInt(centroCustoId, 10) : null,
            colaborador_id: colaboradorIdFinal,
            cpf: cpfLimpo || null,
            email_corporativo: emailCorp
        }).eq('id', id);

        if (error) throw error;

        let logFiliaisExtras = '';
        if (window.isEstritamenteSuperAdmin()) {
            const chksExtras = document.querySelectorAll('.chk-edit-filial-extra:checked');
            const filiaisExtrasIds = Array.from(chksExtras)
                .map(chk => parseInt(chk.value, 10))
                .filter(fId => !isNaN(fId) && fId !== filialSelecionada);

            await window.salvarFiliaisExtrasNoBanco(id, nome, filiaisExtrasIds);
            logFiliaisExtras = ` | Filiais Extras: ${filiaisExtrasIds.join(',') || 'Nenhuma'}`;
        }

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('Gestão de Usuários', 'Edição de Usuário', `Dados atualizados para: ${nomeCompleto} (${nome}) (Cargo: ${cargoNome}${logFiliaisExtras})`);
        }

        window.notificarConfig('Cadastro atualizado com sucesso!', 'success');
        window.fecharModalEdicaoUsuario();
        await window.renderizarUsuarios();
    } catch (e) {
        console.error("Erro ao salvar edição do usuário:", e);
        window.notificarConfig('Erro ao salvar as modificações no banco de dados.', 'error');
    }
};

window.alternarStatusUsuario = async function(id, novoStatus) {
    const u = todosUsuariosCache.find(user => user.id === id);
    if (!u || !window.verificarPermissaoAcao(u)) return;

    if (novoStatus === 'Ativo') {
        const colabRH = window.encontrarColaboradorRHDoUsuario(u);
        if (colabRH && (colabRH.status === 'Inativo' || colabRH.status === 'Desligado')) {
            window.notificarConfig(`Bloqueado pelo RH: "${colabRH.nome}" consta como ${colabRH.status}. Reative primeiro no RH.`, 'error');
            return;
        }
    }

    const acaoTexto = novoStatus === 'Inativo' ? 'INATIVAR' : 'REATIVAR';
    const ok = await window.confirmarConfig(
        `${acaoTexto} Usuário`,
        `Deseja realmente ${acaoTexto.toLowerCase()} o acesso de ${u.username}?`,
        acaoTexto,
        novoStatus === 'Inativo' ? '#ef4444' : '#10b981'
    );
    if (!ok) return;

    try {
        await db.updateUsuarioStatus(id, novoStatus);
        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('Gestão de Usuários', 'Edição de Segurança', `Status do usuário ${u.username} alterado para ${novoStatus}.`);
        }

        window.notificarConfig(`Status alterado para ${novoStatus}.`, 'success');
        await window.renderizarUsuarios();
    } catch (e) {
        console.error("Erro ao alterar status:", e);
        window.notificarConfig('Erro ao alterar status no banco de dados.', 'error');
    }
};

// ==================== ABA 4: ASSINATURAS DIGITAIS & VALIDADOR (FASE 3) ====================
let cacheTrilhaAssinaturas = [];

window.resetarPinAssinaturaUsuario = async function(userId) {
    const u = todosUsuariosCache.find(item => item.id === userId);
    if (!u || !window.verificarPermissaoAcao(u)) return;

    const ok = await window.confirmarConfig(
        'Resetar PIN de Assinatura',
        `Deseja remover e desbloquear o PIN de assinatura digital de ${u.username}? Ele poderá criar um novo PIN de 6 dígitos em "Minha Assinatura".`,
        'Resetar PIN',
        '#7c3aed'
    );
    if (!ok) return;

    try {
        const { data, error } = await supabaseClient.rpc('sgc_resetar_pin_assinatura_admin', {
            p_admin_id: Number(window.currentUser.id),
            p_usuario_alvo_id: Number(userId)
        });
        if (error) throw error;
        if (!data || !data.ok) {
            window.notificarConfig((data && data.erro) || 'Não foi possível resetar o PIN.', 'error');
            return;
        }
        window.notificarConfig(`PIN de assinatura de ${u.username} resetado com sucesso!`, 'success');
        await window.renderizarUsuarios();
    } catch (e) {
        console.error('Erro ao resetar PIN de assinatura:', e);
        window.notificarConfig(`Erro ao resetar PIN: ${e.message || 'verifique se o SQL da Fase 3 foi executado.'}`, 'error');
    }
};

window.renderizarAbaAssinaturas = async function() {
    const tbody = document.getElementById('tbodyTrilhaAssinaturas');
    if (!tbody || !window.supabaseClient) return;

    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:26px; color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Carregando trilha de assinaturas...</td></tr>';

    try {
        let query = supabaseClient
            .from('assinaturas_digitais')
            .select('id, codigo_verificacao, documento_tipo, documento_id, modulo_id, papel_assinante, filial_id, username, nome_assinante, cpf_assinante, cargo_na_data, hash_documento_sha256, assinado_em, revogada, motivo_revogacao, revogada_por, revogada_em')
            .order('assinado_em', { ascending: false })
            .limit(150);

        if (!window.isUsuarioGlobal() && window.currentUser && window.currentUser.filial_id !== null) {
            query = query.eq('filial_id', window.currentUser.filial_id);
        }

        const { data, error } = await query;
        if (error) throw error;

        cacheTrilhaAssinaturas = data || [];
        const badge = document.getElementById('badgeTabAssinaturas');
        if (badge) badge.textContent = String(cacheTrilhaAssinaturas.length);

        window.filtrarTrilhaAssinaturas();
    } catch (e) {
        console.error('Erro ao carregar trilha de assinaturas:', e);
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:26px; color:#f87171;">Não foi possível carregar a trilha de assinaturas. Verifique se o SQL da Fase 3 foi executado no Supabase.</td></tr>`;
    }
};

window.filtrarTrilhaAssinaturas = function() {
    const tbody = document.getElementById('tbodyTrilhaAssinaturas');
    if (!tbody) return;

    const termo = (document.getElementById('buscaTrilhaAssinaturas')?.value || '').toLowerCase().trim();
    const status = document.getElementById('filtroStatusAssinatura')?.value || 'TODAS';

    let lista = [...cacheTrilhaAssinaturas];
    if (status === 'VALIDAS') lista = lista.filter(a => !a.revogada);
    else if (status === 'REVOGADAS') lista = lista.filter(a => !!a.revogada);

    if (termo) {
        lista = lista.filter(a => {
            const txt = `${a.codigo_verificacao || ''} ${a.documento_tipo || ''} ${a.documento_id || ''} ${a.modulo_id || ''} ${a.nome_assinante || ''} ${a.username || ''} ${a.cargo_na_data || ''}`.toLowerCase();
            return txt.includes(termo);
        });
    }

    if (lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:28px; color:#94a3b8;">Nenhuma assinatura digital registrada para os filtros atuais.</td></tr>';
        return;
    }

    const podeRevogar = window.isUsuarioGlobal();

    tbody.innerHTML = lista.map(a => {
        const dtFmt = a.assinado_em ? new Date(a.assinado_em).toLocaleString('pt-BR') : '-';
        const cpfMasc = a.cpf_assinante ? window.mascararCPF(a.cpf_assinante) : '';
        const statusBadge = a.revogada
            ? `<span style="background: rgba(239,68,68,0.16); color:#f87171; border:1px solid rgba(239,68,68,0.35); padding:2px 8px; border-radius:6px; font-size:0.7rem; font-weight:700;">Revogada</span>
               <div style="font-size:0.67rem; color:#fca5a5; margin-top:3px;">${window.escHtmlConfig(a.motivo_revogacao || '')}</div>`
            : `<span style="background: rgba(16,185,129,0.15); color:#34d399; border:1px solid rgba(16,185,129,0.35); padding:2px 8px; border-radius:6px; font-size:0.7rem; font-weight:700;">Válida</span>`;

        return `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.04);">
                <td style="padding:10px 16px; text-align:left;">
                    <div style="font-family:monospace; font-weight:700; color:#38bdf8; font-size:0.82rem;">${window.escHtmlConfig(a.codigo_verificacao)}</div>
                    <div style="font-size:0.72rem; color:#94a3b8;">${window.escHtmlConfig(dtFmt)}</div>
                </td>
                <td style="text-align:center; padding:10px;">
                    <div style="font-weight:700; color:#f8fafc; font-size:0.8rem;">${window.escHtmlConfig(a.documento_tipo)} #${window.escHtmlConfig(a.documento_id)}</div>
                    <div style="font-size:0.7rem; color:#94a3b8;">Módulo: ${window.escHtmlConfig(a.modulo_id)} • ${window.escHtmlConfig(a.papel_assinante || '')}</div>
                </td>
                <td style="text-align:center; padding:10px;">
                    <div style="font-weight:600; color:#f8fafc; font-size:0.8rem;">${window.escHtmlConfig(a.nome_assinante)}</div>
                    <div style="font-size:0.7rem; color:#94a3b8;">${window.escHtmlConfig(a.cargo_na_data || a.username)}${cpfMasc ? ` • ${window.escHtmlConfig(cpfMasc)}` : ''}</div>
                </td>
                <td style="text-align:center; padding:10px;">
                    ${statusBadge}
                    <div style="font-family:monospace; font-size:0.66rem; color:#64748b; margin-top:3px;" title="${window.escHtmlConfig(a.hash_documento_sha256 || '')}">SHA: ${window.escHtmlConfig(String(a.hash_documento_sha256 || '').slice(0, 14))}...</div>
                </td>
                <td style="text-align:right; padding:10px 16px;">
                    <div style="display:flex; gap:5px; justify-content:flex-end;">
                        <button class="cfg-action-btn edit" onclick="document.getElementById('inputValidarCodigoAssinatura').value='${window.escHtmlConfig(a.codigo_verificacao)}'; window.verificarAssinaturaPeloCodigoUI();" title="Inspecionar certificado completo"><i class="fas fa-search"></i></button>
                        ${(!a.revogada && podeRevogar) ? `<button class="cfg-action-btn danger" onclick="window.revogarAssinaturaUI(${a.id}, '${window.escHtmlConfig(a.codigo_verificacao)}')" title="Revogar assinatura"><i class="fas fa-ban"></i></button>` : ''}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
};

window.verificarAssinaturaPeloCodigoUI = async function() {
    const inp = document.getElementById('inputValidarCodigoAssinatura');
    const box = document.getElementById('resultadoValidacaoAssinatura');
    if (!inp || !box) return;

    const codigo = inp.value.trim().toUpperCase();
    if (!codigo) {
        window.notificarConfig('Informe um código de verificação (Ex: SGC-2026-XXXXXXXX).', 'warning');
        return;
    }

    box.style.display = 'block';
    box.innerHTML = '<div class="sgc-cert-card" style="text-align:center; color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Consultando autenticidade no servidor...</div>';

    const res = typeof window.verificarCodigoAssinatura === 'function'
        ? await window.verificarCodigoAssinatura(codigo)
        : { ok: false, erro: 'Motor de assinatura não carregado.' };

    if (!res || !res.ok || !res.encontrada) {
        box.innerHTML = `
            <div class="sgc-cert-card revogada">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <strong style="color:#f87171;"><i class="fas fa-times-circle"></i> Código não localizado: ${window.escHtmlConfig(codigo)}</strong>
                    <button type="button" class="btn-secondary-dark" style="padding:3px 9px; font-size:0.75rem;" onclick="document.getElementById('resultadoValidacaoAssinatura').style.display='none';">Fechar</button>
                </div>
                <span style="font-size:0.8rem; color:#cbd5e1;">${window.escHtmlConfig((res && res.erro) || 'Verifique se o código foi digitado corretamente.')}</span>
            </div>`;
        return;
    }

    const a = res.assinatura;
    const dtFmt = a.assinado_em ? new Date(a.assinado_em).toLocaleString('pt-BR') : '-';
    box.innerHTML = `
        <div class="sgc-cert-card ${a.revogada ? 'revogada' : ''}">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <i class="fas ${a.revogada ? 'fa-ban' : 'fa-check-circle'}" style="font-size:1.3rem; color:${a.revogada ? '#f87171' : '#34d399'};"></i>
                    <div>
                        <strong style="color:${a.revogada ? '#f87171' : '#34d399'}; font-size:0.95rem;">
                            ${a.revogada ? 'ASSINATURA REVOGADA' : 'ASSINATURA DIGITAL AUTÊNTICA'}
                        </strong>
                        <div style="font-size:0.75rem; color:#94a3b8; font-family:monospace;">${window.escHtmlConfig(a.codigo_verificacao)}</div>
                    </div>
                </div>
                <button type="button" class="btn-secondary-dark" style="padding:4px 10px; font-size:0.75rem;" onclick="document.getElementById('resultadoValidacaoAssinatura').style.display='none';">Fechar</button>
            </div>

            <div class="sgc-cert-grid">
                <div class="sgc-cert-field"><span>Assinante</span><strong>${window.escHtmlConfig(a.nome_assinante)}</strong></div>
                <div class="sgc-cert-field"><span>CPF</span><strong>${window.escHtmlConfig(a.cpf_mascarado || '-')}</strong></div>
                <div class="sgc-cert-field"><span>Cargo na Data</span><strong>${window.escHtmlConfig(a.cargo_na_data || '-')} (${window.escHtmlConfig(a.papel_assinante || '')})</strong></div>
                <div class="sgc-cert-field"><span>Filial</span><strong>${window.escHtmlConfig(a.filial_nome || 'Corporativo')}</strong></div>
                <div class="sgc-cert-field"><span>Documento</span><strong>${window.escHtmlConfig(a.documento_tipo)} #${window.escHtmlConfig(a.documento_id)}</strong></div>
                <div class="sgc-cert-field"><span>Data / Hora (Servidor)</span><strong>${window.escHtmlConfig(dtFmt)}</strong></div>
            </div>

            ${a.rubrica_url ? `
                <div>
                    <span style="font-size:0.68rem; color:#94a3b8; text-transform:uppercase; font-weight:600; display:block; margin-bottom:4px;">Rubrica Registrada</span>
                    <div class="sgc-rubrica-preview-box" style="max-width:280px; min-height:58px;"><img src="${window.escHtmlConfig(a.rubrica_url)}" alt="Rubrica" style="max-height:52px;"></div>
                </div>
            ` : ''}

            <div>
                <span style="font-size:0.68rem; color:#94a3b8; text-transform:uppercase; font-weight:600; display:block; margin-bottom:3px;">Hash de Integridade do Documento (SHA-256)</span>
                <div class="sgc-hash-mono">${window.escHtmlConfig(a.hash_documento_sha256 || '')}</div>
            </div>

            ${a.revogada ? `
                <div style="background: rgba(239,68,68,0.12); border: 1px solid rgba(239,68,68,0.35); border-radius:8px; padding:8px 12px; font-size:0.78rem; color:#fca5a5;">
                    <strong>Revogada por ${window.escHtmlConfig(a.revogada_por || '-')}</strong> em ${window.escHtmlConfig(a.revogada_em ? new Date(a.revogada_em).toLocaleString('pt-BR') : '-')} — Motivo: ${window.escHtmlConfig(a.motivo_revogacao || '-')}
                </div>
            ` : ''}
        </div>`;
};

window.revogarAssinaturaUI = async function(assinaturaId, codigo) {
    if (typeof Swal === 'undefined') return;
    const { value: motivo } = await Swal.fire({
        title: `Revogar Assinatura ${codigo}`,
        text: 'A assinatura permanecerá gravada na trilha como REVOGADA (registro imutável). Informe o motivo obrigatório:',
        input: 'textarea',
        inputPlaceholder: 'Ex: Documento cancelado / erro de lançamento...',
        showCancelButton: true,
        confirmButtonText: 'Confirmar Revogação',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ef4444',
        background: '#1e293b',
        color: '#f8fafc',
        inputValidator: (v) => (!v || v.trim().length < 5) ? 'Informe um motivo com pelo menos 5 caracteres.' : null
    });

    if (!motivo) return;

    const res = typeof window.revogarAssinaturaDigital === 'function'
        ? await window.revogarAssinaturaDigital(assinaturaId, motivo)
        : { ok: false, erro: 'Motor de assinatura não carregado.' };

    if (!res || !res.ok) {
        window.notificarConfig((res && res.erro) || 'Erro ao revogar assinatura.', 'error');
        return;
    }

    window.notificarConfig(`Assinatura ${codigo} revogada e registrada na auditoria.`, 'success');
    await window.renderizarAbaAssinaturas();
};
