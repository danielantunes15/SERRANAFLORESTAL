// ==================== core/js/permissoes.js ====================
// Motor Global de Permissões Granulares (RBAC: Módulo x Ação)
// Compatível 100% com permissoes_perfis (legado) e pronto para Assinatura Digital (Fase 3)

(function() {
    const ACOES_LISTA = [
        { key: 'ver',     label: 'Ver',     icon: 'fas fa-eye',          cor: '#38bdf8' },
        { key: 'criar',   label: 'Criar',   icon: 'fas fa-plus-circle',  cor: '#34d399' },
        { key: 'editar',  label: 'Editar',  icon: 'fas fa-pen',          cor: '#60a5fa' },
        { key: 'excluir', label: 'Excluir', icon: 'fas fa-trash-alt',    cor: '#f87171' },
        { key: 'aprovar', label: 'Aprovar', icon: 'fas fa-check-double', cor: '#fbbf24' },
        { key: 'assinar', label: 'Assinar', icon: 'fas fa-signature',    cor: '#c084fc' }
    ];

    const PRESETS = {
        leitura:     { label: 'Leitura',     ver: true, criar: false, editar: false, excluir: false, aprovar: false, assinar: false },
        operacional: { label: 'Operacional', ver: true, criar: true,  editar: true,  excluir: false, aprovar: false, assinar: false },
        gestor:      { label: 'Gestor',      ver: true, criar: true,  editar: true,  excluir: false, aprovar: true,  assinar: true  },
        total:       { label: 'Total',       ver: true, criar: true,  editar: true,  excluir: true,  aprovar: true,  assinar: true  }
    };

    const SETOR_TECNOLOGIA_IDS = new Set(['cadastro_os_classificacoes', 'gestao_filiais', 'auditoria_logs']);
    const SETOR_EXECUTIVO_IDS = new Set(['visao_executiva']);

    window.ACOES_SISTEMA = ACOES_LISTA;
    window.PRESETS_PERMISSAO = PRESETS;
    window.__permissoesEfetivasUsuario = {};
    window.__origemPermissoesUsuario = 'nao_carregado';

    window.normalizarAcoesModulo = function(raw, fallbackLegado = false, isGestorLegado = false) {
        if (!raw) {
            if (!fallbackLegado) {
                return { ver: false, criar: false, editar: false, excluir: false, aprovar: false, assinar: false };
            }
            return {
                ver: true,
                criar: true,
                editar: true,
                excluir: true,
                aprovar: !!isGestorLegado,
                assinar: !!isGestorLegado
            };
        }

        const ver = !!(raw.ver !== undefined ? raw.ver : raw.pode_ver);
        if (!ver) {
            return { ver: false, criar: false, editar: false, excluir: false, aprovar: false, assinar: false };
        }
        return {
            ver: true,
            criar:   !!(raw.criar   !== undefined ? raw.criar   : raw.pode_criar),
            editar:  !!(raw.editar  !== undefined ? raw.editar  : raw.pode_editar),
            excluir: !!(raw.excluir !== undefined ? raw.excluir : raw.pode_excluir),
            aprovar: !!(raw.aprovar !== undefined ? raw.aprovar : raw.pode_aprovar),
            assinar: !!(raw.assinar !== undefined ? raw.assinar : raw.pode_assinar)
        };
    };

    window.identificarNivelPreset = function(acoes) {
        if (!acoes || !acoes.ver) return { key: 'nenhum', label: 'Bloqueado' };
        const { criar, editar, excluir, aprovar, assinar } = acoes;
        if (criar && editar && excluir && aprovar && assinar) return { key: 'total', label: 'Total' };
        if (criar && editar && !excluir && aprovar && assinar) return { key: 'gestor', label: 'Gestor' };
        if (criar && editar && !excluir && !aprovar && !assinar) return { key: 'operacional', label: 'Operacional' };
        if (!criar && !editar && !excluir && !aprovar && !assinar) return { key: 'leitura', label: 'Leitura' };
        return { key: 'custom', label: 'Custom' };
    };

    function usuarioEhSuperAdmin() {
        return !!(window.currentUser && window.currentUser.role === 'SuperAdmin');
    }

    function usuarioEhAdminOuGlobal() {
        if (!window.currentUser) return false;
        return (
            window.currentUser.role === 'SuperAdmin' ||
            window.currentUser.role === 'Admin' ||
            window.currentUser.filial_base_id === null ||
            window.currentUser.filial_id === null ||
            window.currentUser.is_global_session === true
        );
    }

    window.carregarPermissoesUsuarioAtual = async function() {
        const user = window.currentUser;
        if (!user) {
            window.__permissoesEfetivasUsuario = {};
            window.__origemPermissoesUsuario = 'sem_sessao';
            return {};
        }

        if (usuarioEhSuperAdmin()) {
            window.__origemPermissoesUsuario = 'superadmin';
            const mapaFull = {};
            (window.MAPA_MENUS || []).forEach(m => { mapaFull[m.id] = { ...PRESETS.total }; });
            window.__permissoesEfetivasUsuario = mapaFull;
            return mapaFull;
        }

        const isAdminGlobal = usuarioEhAdminOuGlobal();
        const isGestorRole = isAdminGlobal || ['Gerente', 'Diretor', 'Coordenador'].some(r => String(user.role || '').includes(r));

        // 1. Busca matriz granular em permissoes_acoes (usuario > cargo)
        let mapaGranular = null;
        let origem = 'legado';

        if (typeof db !== 'undefined' && typeof db.getPermissoesAcoesDoAlvo === 'function') {
            try {
                const excUser = await db.getPermissoesAcoesDoAlvo('usuario', String(user.id));
                if (excUser && Object.keys(excUser).length > 0) {
                    mapaGranular = excUser;
                    origem = 'usuario';
                } else if (user.cargo_id) {
                    const cfgCargo = await db.getPermissoesAcoesDoAlvo('cargo', String(user.cargo_id));
                    if (cfgCargo && Object.keys(cfgCargo).length > 0) {
                        mapaGranular = cfgCargo;
                        origem = 'cargo';
                    }
                }
            } catch (e) {
                console.warn('[PERMISSOES] Falha ao carregar permissoes_acoes (usando fallback legado):', e);
            }
        }

        // 2. Combina com permissoes_perfis (compatibilidade total com telas ainda não migradas)
        let permissoesPerfis = window.permissoesGlobais || {};
        if ((!permissoesPerfis || Object.keys(permissoesPerfis).length === 0) && typeof db !== 'undefined' && typeof db.getPermissoesDB === 'function') {
            permissoesPerfis = await db.getPermissoesDB();
        }

        const userKey = `user_${user.id}`;
        const cargoKey = user.cargo_id ? String(user.cargo_id) : null;
        const userRole = user.role || 'Operacional';

        let menusLegado = [];
        if (cargoKey && Array.isArray(permissoesPerfis[cargoKey])) {
            menusLegado = [...permissoesPerfis[cargoKey]];
        } else if (Array.isArray(permissoesPerfis[userRole])) {
            menusLegado = [...permissoesPerfis[userRole]];
        }
        if (Array.isArray(permissoesPerfis[userKey]) && !permissoesPerfis[userKey].includes('__RESET__')) {
            menusLegado = [...permissoesPerfis[userKey]];
        }

        const efetivo = {};

        if (mapaGranular) {
            Object.entries(mapaGranular).forEach(([modId, acoes]) => {
                efetivo[modId] = window.normalizarAcoesModulo(acoes);
            });
            // Garante consistência caso algum menu legado exista sem linha granular correspondente
            menusLegado.forEach(modId => {
                if (modId && modId !== '__RESET__' && !efetivo[modId]) {
                    efetivo[modId] = window.normalizarAcoesModulo(null, true, isGestorRole);
                }
            });
        } else {
            menusLegado.forEach(modId => {
                if (modId && modId !== '__RESET__') {
                    efetivo[modId] = window.normalizarAcoesModulo(null, true, isGestorRole);
                }
            });
        }

        window.__permissoesEfetivasUsuario = efetivo;
        window.__origemPermissoesUsuario = isAdminGlobal ? 'admin' : origem;
        return efetivo;
    };

    window.podeExecutar = function(moduloId, acao = 'ver') {
        if (!window.currentUser) return false;
        const mod = String(moduloId || '').trim();
        const ac = String(acao || 'ver').trim().toLowerCase();

        if (!mod || mod === 'home') return true;
        if (usuarioEhSuperAdmin()) return true;

        // Restrições absolutas de setor
        const menuDef = (window.MAPA_MENUS || []).find(m => m.id === mod);
        if (SETOR_TECNOLOGIA_IDS.has(mod) || (menuDef && menuDef.setor === 'Tecnologia')) {
            return false;
        }
        if ((SETOR_EXECUTIVO_IDS.has(mod) || (menuDef && menuDef.setor === 'Executivo')) && mod !== 'gerencial_reuniao_resultados') {
            return usuarioEhAdminOuGlobal();
        }
        if (usuarioEhAdminOuGlobal()) {
            return true;
        }

        const modResolvido = (mod === 'gestao_acessos' && !window.__permissoesEfetivasUsuario[mod])
            ? 'gestao_usuarios'
            : mod;

        const regra = window.__permissoesEfetivasUsuario[modResolvido];
        if (!regra || !regra.ver) return false;
        if (ac === 'ver') return true;
        return !!regra[ac];
    };

    window.obterPermissoesModulo = function(moduloId) {
        const mod = String(moduloId || window.__paginaAtualSGC || '').trim();
        return {
            ver:     window.podeExecutar(mod, 'ver'),
            criar:   window.podeExecutar(mod, 'criar'),
            editar:  window.podeExecutar(mod, 'editar'),
            excluir: window.podeExecutar(mod, 'excluir'),
            aprovar: window.podeExecutar(mod, 'aprovar'),
            assinar: window.podeExecutar(mod, 'assinar')
        };
    };

    window.exigirPermissao = function(moduloId, acao = 'ver', mensagemCustom = null) {
        if (window.podeExecutar(moduloId, acao)) return true;

        const nomesAcao = {
            ver: 'visualizar',
            criar: 'criar registros em',
            editar: 'editar registros em',
            excluir: 'excluir registros em',
            aprovar: 'aprovar itens em',
            assinar: 'assinar documentos em'
        };
        const msg = mensagemCustom || `Sem permissão para ${nomesAcao[acao] || acao} este módulo.`;
        if (typeof window.mostrarToast === 'function') {
            window.mostrarToast(msg, 'error');
        } else {
            alert(msg);
        }
        return false;
    };

    window.podeAssinarModulo = function(moduloId) {
        if (!window.currentUser) {
            return { permitido: false, motivo: 'Sessão de usuário não identificada.' };
        }
        if (!window.podeExecutar(moduloId, 'assinar')) {
            return { permitido: false, motivo: 'Seu perfil não possui permissão de assinatura digital neste módulo.' };
        }
        if (!usuarioEhSuperAdmin() && !window.currentUser.cadastro_validado) {
            return { permitido: false, motivo: 'Seu cadastro precisa estar validado (vínculo com RH + CPF válido) antes de assinar documentos digitais.' };
        }
        return { permitido: true, motivo: '' };
    };

    window.aplicarPermissoesDOM = function(container = document, moduloPadrao = null) {
        const root = container || document;
        const modDefault = moduloPadrao || window.__paginaAtualSGC || '';

        const aplicarEmElemento = (el, modulo, acao) => {
            if (!modulo || !acao) return;
            const permitido = window.podeExecutar(modulo, acao);
            const modo = (el.getAttribute('data-permissao-modo') || 'hide').toLowerCase();

            if (!permitido) {
                if (modo === 'disable') {
                    el.disabled = true;
                    el.classList.add('sgc-perm-disabled');
                    el.setAttribute('aria-disabled', 'true');
                    if (!el.title) el.title = `Sem permissão (${acao})`;
                } else {
                    el.style.display = 'none';
                    el.setAttribute('data-sgc-oculto-perm', 'true');
                }
            } else {
                if (el.getAttribute('data-sgc-oculto-perm') === 'true') {
                    el.style.display = '';
                    el.removeAttribute('data-sgc-oculto-perm');
                }
                if (el.classList.contains('sgc-perm-disabled')) {
                    el.disabled = false;
                    el.classList.remove('sgc-perm-disabled');
                    el.removeAttribute('aria-disabled');
                }
            }
        };

        root.querySelectorAll('[data-permissao]').forEach(el => {
            const spec = String(el.getAttribute('data-permissao') || '').trim();
            if (!spec) return;
            if (spec.includes(':')) {
                const [mod, ac] = spec.split(':').map(s => s.trim());
                aplicarEmElemento(el, mod, ac);
            } else {
                aplicarEmElemento(el, modDefault, spec);
            }
        });

        root.querySelectorAll('[data-permissao-acao]').forEach(el => {
            const ac = String(el.getAttribute('data-permissao-acao') || '').trim();
            const mod = String(el.getAttribute('data-permissao-modulo') || modDefault).trim();
            aplicarEmElemento(el, mod, ac);
        });
    };
})();