let usuarioTemporario = null;
let listaFiliais = [];
let tentativasFalhas = 0;

const SENHAS_PROIBIDAS = new Set([
    '12345', '123456', '12345678', '123456789', '1234567890',
    'senha123', 'mudar123', 'serrana123', 'serranalog', 'admin123', 'qwerty123'
]);

async function hashPassword(password) {
    const msgBuffer = new TextEncoder().encode(password);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function validarPoliticaSenhaForte(senha, username = '') {
    const p = String(senha || '');
    if (p.length < 8) {
        return { ok: false, motivo: 'A nova senha deve ter no mínimo 8 caracteres.' };
    }
    if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) {
        return { ok: false, motivo: 'A nova senha deve conter pelo menos 1 letra e 1 número.' };
    }
    const lower = p.toLowerCase();
    if (SENHAS_PROIBIDAS.has(lower)) {
        return { ok: false, motivo: 'Escolha uma senha mais segura. Esta senha é muito comum.' };
    }
    if (username && lower === String(username).trim().toLowerCase()) {
        return { ok: false, motivo: 'A senha não pode ser igual ao seu nome de usuário.' };
    }
    return { ok: true, motivo: '' };
}

window.atualizarRequisitosSenha = function() {
    const p1 = document.getElementById('newPass1')?.value || '';
    const p2 = document.getElementById('newPass2')?.value || '';

    const aplicar = (id, ok) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.style.color = ok ? '#34d399' : '#94a3b8';
        const ic = el.querySelector('i');
        if (ic) {
            ic.className = ok ? 'fas fa-check-circle' : 'fas fa-circle';
            ic.style.fontSize = ok ? '0.75rem' : '0.5rem';
        }
    };

    aplicar('reqMin8', p1.length >= 8);
    aplicar('reqLetraNum', /[A-Za-z]/.test(p1) && /[0-9]/.test(p1));
    aplicar('reqIguais', p1.length > 0 && p1 === p2);
};

function gerarCaptcha() {
    const num1 = Math.floor(Math.random() * 10) + 1;
    const num2 = Math.floor(Math.random() * 10) + 1;
    const inputCaptcha = document.getElementById('loginCaptcha');
    inputCaptcha.placeholder = `Segurança: Quanto é ${num1} + ${num2}?`;
    inputCaptcha.value = ''; 
    inputCaptcha.required = true;
    document.getElementById('captchaResult').value = num1 + num2;
    document.getElementById('captchaContainer').style.display = 'block';
}

document.addEventListener('DOMContentLoaded', () => {
    const sessaoSalva = localStorage.getItem('ccol_user_session');
    if (sessaoSalva) {
        window.location.href = 'index.html';
        return;
    }
    carregarFiliaisDoBanco();
});

async function carregarFiliaisDoBanco() {
    const select = document.getElementById('loginFilial');
    if (!select) return;
    try {
        if (typeof db.getFiliais === 'function') {
            listaFiliais = await db.getFiliais();
        } else if (window.supabaseClient) { 
            const { data } = await window.supabaseClient.from('filiais').select('*').eq('status', 'Ativa').order('nome', { ascending: true });
            listaFiliais = data || [];
        }
        
        select.innerHTML = '<option value="" disabled selected>Selecione a Base/Filial...</option>';
        
        listaFiliais.forEach(filial => {
            const option = document.createElement('option');
            option.value = filial.id;
            option.textContent = filial.nome;
            select.appendChild(option);
        });

        const optionGlobal = document.createElement('option');
        optionGlobal.value = 'CENTRAL';
        optionGlobal.textContent = 'ADMINISTRADOR';
        optionGlobal.style.fontWeight = 'bold';
        optionGlobal.style.color = '#ffffff';
        select.appendChild(optionGlobal);

    } catch (e) {
        console.error(e);
        select.innerHTML = '<option value="" disabled selected>⚠️ Erro ao carregar filiais</option>';
    }
}

async function registrarTentativaFalhaBanco(dbUser) {
    if (!dbUser || !dbUser.id || typeof db.updateUsuarioDadosSeguranca !== 'function') return null;
    const novasTentativas = (parseInt(dbUser.tentativas_login_falhas, 10) || 0) + 1;
    const payload = { tentativas_login_falhas: novasTentativas };
    let bloqueou = false;

    if (novasTentativas >= 5) {
        const desbloqueio = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        payload.bloqueado_ate = desbloqueio;
        bloqueou = true;
    }

    await db.updateUsuarioDadosSeguranca(dbUser.id, payload);
    return { novasTentativas, bloqueou };
}

window.realizarLogin = async function(event) {
    if (event) event.preventDefault();
    const filialId = document.getElementById('loginFilial').value;
    const userStr = document.getElementById('loginUser').value.trim().toUpperCase();
    const passStr = document.getElementById('loginPass').value;
    const btn = document.getElementById('btnLogin');

    if (!filialId) { alert('Por favor, selecione uma filial válida.'); return; }
    if (!userStr || !passStr) { alert('Preencha seu usuário e senha.'); return; }

    if (tentativasFalhas >= 2) {
        const inputCaptcha = document.getElementById('loginCaptcha').value;
        const expected = document.getElementById('captchaResult').value;
        if (inputCaptcha !== expected) {
            alert('Resposta de segurança incorreta. Tente novamente.');
            gerarCaptcha();
            return;
        }
    }

    const prevText = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Autenticando...';
    btn.disabled = true;

    try {
        // 1. Pré-validação de status e bloqueio temporário no cadastro de usuários
        const preUser = await db.getUsuarioByUsername(userStr);
        if (preUser) {
            if (preUser.status === 'Inativo') {
                alert('Acesso bloqueado: este usuário encontra-se inativo no sistema.');
                btn.innerHTML = prevText;
                btn.disabled = false;
                return;
            }
            if (preUser.bloqueado_ate) {
                const desbloqTs = new Date(preUser.bloqueado_ate).getTime();
                if (!isNaN(desbloqTs) && desbloqTs > Date.now()) {
                    const mins = Math.max(1, Math.ceil((desbloqTs - Date.now()) / 60000));
                    alert(`Conta temporariamente bloqueada por excesso de tentativas incorretas. Tente novamente em ${mins} minuto(s) ou solicite reset ao administrador.`);
                    btn.innerHTML = prevText;
                    btn.disabled = false;
                    return;
                }
            }
        }

        const emailFantasma = `${userStr.toLowerCase()}@serranalog.com`;
        let dbUser = preUser;
        let authIdSeguro = null;

        const { data: authData, error: authError } = await window.supabaseClient.auth.signInWithPassword({
            email: emailFantasma,
            password: passStr
        });

        if (authError) {
            console.warn("Login Auth falhou. Tentando validação legada/provisória...");
            const hashedPass = await hashPassword(passStr);
            if (!dbUser) dbUser = await db.getUsuarioByUsername(userStr);

            if (!dbUser || (dbUser.senha_hash !== hashedPass && dbUser.senha_hash !== passStr)) {
                tentativasFalhas++;
                if (tentativasFalhas >= 2) gerarCaptcha();

                const resFalha = await registrarTentativaFalhaBanco(dbUser);
                if (resFalha && resFalha.bloqueou) {
                    alert('Usuário bloqueado por 15 minutos devido a 5 tentativas incorretas consecutivas.');
                } else {
                    alert('Usuário ou senha incorretos.');
                }
                btn.innerHTML = prevText;
                btn.disabled = false;
                return;
            }
            
            if (!dbUser.auth_id && !dbUser.primeiro_acesso) {
                console.log("Migrando usuário antigo para autenticação segura...");
                const { data: signUpData, error: signUpError } = await window.supabaseClient.auth.signUp({
                    email: emailFantasma,
                    password: passStr 
                });
                if (signUpError) {
                    console.error("ERRO NO SUPABASE AUTH (signUp):", signUpError);
                } else if (signUpData && signUpData.user) {
                    authIdSeguro = signUpData.user.id;
                    await window.supabaseClient.from('usuarios')
                        .update({ auth_id: authIdSeguro })
                        .eq('id', dbUser.id);
                }
            }
        } else {
            authIdSeguro = authData.user.id;
            if (!dbUser) dbUser = await db.getUsuarioByUsername(userStr);
            
            if (dbUser && !dbUser.auth_id) {
                await window.supabaseClient.from('usuarios')
                    .update({ auth_id: authIdSeguro })
                    .eq('id', dbUser.id);
            }
        }

        if (dbUser) {
            if (dbUser.status === 'Inativo') {
                alert('Acesso bloqueado: este usuário encontra-se inativo no sistema.');
                await window.supabaseClient.auth.signOut();
                btn.innerHTML = prevText;
                btn.disabled = false;
                return;
            }

            tentativasFalhas = 0;
            const isGlobalAdmin = (dbUser.role === 'SuperAdmin' || dbUser.filial_id === null);
            const filialIdComparacao = (filialId === 'CENTRAL') ? null : parseInt(filialId, 10);

            // Busca filiais adicionais (prioridade: tabela relacional usuarios_filiais; fallback: legado permissoes_perfis)
            let filiaisExtrasLiberadas = [];
            try {
                if (typeof db !== 'undefined' && typeof db.getFiliaisExtrasUsuario === 'function') {
                    const relacionais = await db.getFiliaisExtrasUsuario(dbUser.id);
                    if (Array.isArray(relacionais) && relacionais.length > 0) {
                        filiaisExtrasLiberadas = relacionais;
                    }
                }
                if (filiaisExtrasLiberadas.length === 0 && typeof db !== 'undefined' && typeof db.getPermissoesDB === 'function') {
                    const perms = await db.getPermissoesDB();
                    const rawById = perms ? perms[`filiais_user_${dbUser.id}`] : null;
                    const rawByName = perms ? perms[`filiais_username_${String(dbUser.username).trim().toUpperCase()}`] : null;
                    const rawList = rawById || rawByName || [];
                    if (Array.isArray(rawList)) {
                        filiaisExtrasLiberadas = rawList.map(v => parseInt(String(v).trim(), 10)).filter(n => !isNaN(n) && n > 0);
                    }
                }
            } catch (errPerm) {
                console.warn("Aviso ao checar filiais extras no login:", errPerm);
            }

            const temAcessoFilialSelecionada = (
                isGlobalAdmin ||
                Number(dbUser.filial_id) === Number(filialIdComparacao) ||
                (filialIdComparacao !== null && filiaisExtrasLiberadas.includes(Number(filialIdComparacao)))
            );

            if (!temAcessoFilialSelecionada) {
                alert('Acesso Negado! Seu usuário não tem permissão para a filial selecionada.');
                await window.supabaseClient.auth.signOut();
                btn.innerHTML = prevText;
                btn.disabled = false;
                return;
            }

            // Reseta contador de falhas e registra último login
            if (typeof db.updateUsuarioDadosSeguranca === 'function') {
                db.updateUsuarioDadosSeguranca(dbUser.id, {
                    tentativas_login_falhas: 0,
                    bloqueado_ate: null,
                    ultimo_login_em: new Date().toISOString()
                });
            }

            let nomeFilialFinal = "Base Geral";
            let filialIdFinal = filialIdComparacao; 

            if (filialId === 'CENTRAL') {
                nomeFilialFinal = "ADMINISTRADOR";
            } else {
                const filialSelecionada = listaFiliais.find(f => Number(f.id) === Number(filialId));
                if (filialSelecionada) nomeFilialFinal = filialSelecionada.nome;
            }

            const todasFiliaisPermitidas = [...new Set([
                ...(dbUser.filial_id !== null ? [Number(dbUser.filial_id)] : []),
                ...filiaisExtrasLiberadas
            ])];

            const sessaoData = {
                id: dbUser.id,
                username: dbUser.username,
                nome_completo: dbUser.nome_completo || '',
                colaborador_id: dbUser.colaborador_id ?? null,
                cpf: dbUser.cpf || null,
                email_corporativo: dbUser.email_corporativo || null,
                cadastro_validado: !!dbUser.cadastro_validado,
                role: dbUser.role || 'Operacional', 
                cargo_id: dbUser.cargo_id || null,
                filial_id: filialIdFinal,
                filial_base_id: dbUser.filial_id,
                filiais_permitidas: todasFiliaisPermitidas,
                filiais: { nome: nomeFilialFinal },
                primeiro_acesso: dbUser.primeiro_acesso,
                auth_id: authIdSeguro || dbUser.auth_id
            };

            if (sessaoData.primeiro_acesso) {
                usuarioTemporario = sessaoData;
                document.getElementById('section-login').style.display = 'none';
                document.getElementById('section-primeiro-acesso').style.display = 'block';
                window.atualizarRequisitosSenha();
            } else {
                localStorage.setItem('ccol_user_session', JSON.stringify(sessaoData));
                window.location.href = 'index.html';
            }
        } else {
            tentativasFalhas++;
            if (tentativasFalhas >= 2) gerarCaptcha();
            alert('Perfil não encontrado no banco de dados da operação.');
            btn.innerHTML = prevText;
            btn.disabled = false;
        }

    } catch(e) {
        console.error("Erro geral no login: ", e);
        alert('Erro ao conectar com o banco de dados.');
        btn.innerHTML = prevText;
        btn.disabled = false;
    }
};

window.salvarNovaSenha = async function() {
    const p1 = document.getElementById('newPass1').value;
    const p2 = document.getElementById('newPass2').value;
    const btn = document.getElementById('btnSalvarSenha');

    const validacao = validarPoliticaSenhaForte(p1, usuarioTemporario ? usuarioTemporario.username : '');
    if (!validacao.ok) {
        alert(validacao.motivo);
        return;
    }
    if (p1 !== p2) {
        alert('As senhas digitadas não coincidem.');
        return;
    }

    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Criando credencial segura...';
    btn.disabled = true;

    try {
        const emailFantasma = `${usuarioTemporario.username.toLowerCase()}@serranalog.com`;
        let authIdSeguro = usuarioTemporario.auth_id;

        if (!authIdSeguro) {
            const { data: signUpData, error: signUpError } = await window.supabaseClient.auth.signUp({
                email: emailFantasma,
                password: p1
            });
            if (signUpError) {
                console.error("Erro ao registrar no Supabase Auth:", signUpError);
                alert("Erro de segurança ao gerar sua credencial. Verifique as permissões de confirmação de e-mail no painel.");
                btn.innerHTML = 'Salvar e Acessar <i class="fas fa-check"></i>';
                btn.disabled = false;
                return;
            }
            authIdSeguro = signUpData.user.id;
        } else {
            const { error: updErr } = await window.supabaseClient.auth.updateUser({ password: p1 });
            if (updErr) console.warn("Aviso ao atualizar senha no Auth:", updErr);
        }

        const hashedNewPass = await hashPassword(p1);
        
        const { error: dbError } = await window.supabaseClient.from('usuarios')
            .update({ 
                senha_hash: hashedNewPass, 
                primeiro_acesso: false, 
                auth_id: authIdSeguro
            })
            .eq('id', usuarioTemporario.id);

        if (dbError) throw dbError;

        if (typeof db.updateUsuarioDadosSeguranca === 'function') {
            await db.updateUsuarioDadosSeguranca(usuarioTemporario.id, {
                senha_alterada_em: new Date().toISOString(),
                tentativas_login_falhas: 0,
                bloqueado_ate: null
            });
        }

        usuarioTemporario.primeiro_acesso = false;
        usuarioTemporario.auth_id = authIdSeguro;
        localStorage.setItem('ccol_user_session', JSON.stringify(usuarioTemporario));
        window.location.href = 'index.html';

    } catch(e) {
        console.error("Erro fatal ao salvar senha:", e);
        alert('Falha na comunicação com o servidor.');
        btn.innerHTML = 'Salvar e Acessar <i class="fas fa-check"></i>';
        btn.disabled = false;
    }
};
