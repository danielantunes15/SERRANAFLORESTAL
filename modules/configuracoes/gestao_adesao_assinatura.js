// ==================== modules/configuracoes/gestao_adesao_assinatura.js ====================
// Painel Modular de Monitoramento de Adesão à Assinatura Digital (Fase 6)
// Acompanha por filial e colaborador: Identidade (RH/CPF), PIN de 6 dígitos, Rubrica e Termo.

(function() {
    let cacheAdesao = {
        carregado: false,
        resumo_geral: {},
        resumo_filiais: [],
        usuarios: []
    };

    let filtroFilialAdesaoAtiva = 'TODAS';

    function esc(str) {
        if (typeof window.escHtmlConfig === 'function') return window.escHtmlConfig(str);
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtDataHoraCurta(iso) {
        if (!iso) return '—';
        try {
            return new Date(iso).toLocaleString('pt-BR', {
                day: '2-digit', month: '2-digit', year: '2-digit',
                hour: '2-digit', minute: '2-digit'
            });
        } catch (e) {
            return String(iso);
        }
    }

    function obterFilialContextoAdesao() {
        if (!window.currentUser) return null;
        const isGlobal = typeof window.isUsuarioGlobal === 'function'
            ? window.isUsuarioGlobal()
            : (window.currentUser.role === 'SuperAdmin' || window.currentUser.role === 'Admin' || window.currentUser.filial_id === null);
        if (isGlobal) return null;
        const raw = window.currentUser.filial_id;
        if (raw === null || raw === undefined || raw === '' || raw === 'CENTRAL') return null;
        const n = parseInt(String(raw), 10);
        return isNaN(n) ? null : n;
    }

    function chaveFilial(fid) {
        return (fid === null || fid === undefined || fid === '') ? 'CENTRAL' : String(fid);
    }

    function calcularProgressoCor(pct) {
        const n = Number(pct || 0);
        if (n >= 80) return '#34d399';
        if (n >= 50) return '#38bdf8';
        return '#fbbf24';
    }

    function obterLabelNivel(nivel) {
        const n = String(nivel || 'OPERACIONAL').toUpperCase();
        const mapa = {
            ADMIN:       { label: 'Admin',       cls: 'nivel-admin' },
            GERENTE:     { label: 'Gerente',     cls: 'nivel-gerente' },
            COORDENADOR: { label: 'Coordenador', cls: 'nivel-coordenador' },
            SUPERVISOR:  { label: 'Supervisor',  cls: 'nivel-supervisor' },
            OPERACIONAL: { label: 'Operacional', cls: 'nivel-operacional' }
        };
        return mapa[n] || mapa.OPERACIONAL;
    }

    function obterPendenciasTextoUsuario(u) {
        const faltas = [];
        if (!u.identidade_ok) {
            if (!u.vinculado_rh && !u.cpf_valido) faltas.push('vínculo ao RH e CPF');
            else if (!u.cpf_valido) faltas.push('CPF no cadastro');
            else faltas.push('vínculo ao RH / troca da senha inicial');
        }
        if (u.pin_bloqueado) faltas.push('desbloqueio do PIN de assinatura');
        else if (!u.possui_pin) faltas.push('criar PIN de 6 dígitos');
        if (!u.possui_rubrica) faltas.push('cadastrar rubrica/carimbo');
        if (u.possui_pin && !u.termo_aceito) faltas.push('aceite do Termo de Ciência');
        return faltas;
    }

    // ==================== CARREGAMENTO DO SERVIDOR ====================
    window.renderizarAbaAdesaoAssinatura = async function(silencioso = false) {
        const tbody = document.getElementById('tbodyAdesaoAssinatura');
        const gridFiliais = document.getElementById('gridAdesaoFiliais');
        if (!window.supabaseClient) return;

        if (!silencioso && tbody) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:28px; color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Carregando painel de adesão por filial...</td></tr>';
        }
        if (!silencioso && gridFiliais) {
            gridFiliais.innerHTML = '<div style="grid-column:1/-1; color:#94a3b8; font-size:0.82rem; padding:12px;"><i class="fas fa-spinner fa-spin"></i> Calculando indicadores por filial...</div>';
        }

        try {
            const filialParam = obterFilialContextoAdesao();
            const { data, error } = await window.supabaseClient.rpc('sgc_monitoramento_adesao_assinatura', {
                p_filial_id: filialParam
            });
            if (error) throw error;
            if (!data || !data.ok) throw new Error((data && data.erro) || 'Retorno inválido da RPC de adesão.');

            cacheAdesao = {
                carregado: true,
                resumo_geral: data.resumo_geral || {},
                resumo_filiais: Array.isArray(data.resumo_filiais) ? data.resumo_filiais : [],
                usuarios: Array.isArray(data.usuarios) ? data.usuarios : []
            };

            const badgeTab = document.getElementById('badgeTabAdesao');
            if (badgeTab) {
                const pct = Math.round(Number(cacheAdesao.resumo_geral.percentual_prontos || 0));
                badgeTab.textContent = `${pct}%`;
            }

            if (tbody || gridFiliais) {
                popularSelectFiliaisAdesao();
                renderizarKPIsAdesao();
                renderizarCardsFiliaisAdesao();
                window.filtrarTabelaAdesaoAssinatura();
            }
        } catch (e) {
            console.error('[ADESÃO] Erro ao carregar monitoramento:', e);
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:28px; color:#f87171;">Não foi possível carregar o painel de adesão. Verifique se o script <strong>sql_fase6_monitoramento_adesao.sql</strong> foi executado no Supabase.</td></tr>`;
            }
            if (gridFiliais) gridFiliais.innerHTML = '';
        }
    };

    function popularSelectFiliaisAdesao() {
        const sel = document.getElementById('filtroAdesaoFilial');
        if (!sel) return;
        const atual = filtroFilialAdesaoAtiva || 'TODAS';
        let opts = '<option value="TODAS">Todas as Filiais</option>';
        cacheAdesao.resumo_filiais.forEach(f => {
            const k = chaveFilial(f.filial_id);
            opts += `<option value="${esc(k)}">${esc(f.filial_nome)} (${f.prontos}/${f.total_ativos})</option>`;
        });
        sel.innerHTML = opts;
        if (Array.from(sel.options).some(o => o.value === atual)) {
            sel.value = atual;
        } else {
            filtroFilialAdesaoAtiva = 'TODAS';
            sel.value = 'TODAS';
        }
    }

    function renderizarKPIsAdesao() {
        const g = cacheAdesao.resumo_geral || {};
        const ativos = Number(g.total_ativos || 0);
        const prontos = Number(g.prontos || 0);
        const comPin = Number(g.com_pin || 0);
        const comRubrica = Number(g.com_rubrica || 0);
        const faltam = Number(g.pendentes || 0) + Number(g.parciais || 0) + Number(g.bloqueados || 0);
        const emitidas = Number(g.assinaturas_emitidas || 0);
        const pct = ativos > 0 ? Math.round((prontos / ativos) * 100) : 0;

        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
        setTxt('adesaoKpiAtivos', ativos);
        setTxt('adesaoKpiProntos', `${prontos} (${pct}%)`);
        setTxt('adesaoKpiComPin', `${comPin}/${ativos}`);
        setTxt('adesaoKpiComRubrica', `${comRubrica}/${ativos}`);
        setTxt('adesaoKpiFaltam', faltam);
        setTxt('adesaoKpiEmitidas', emitidas);

        const barra = document.getElementById('adesaoBarraProgressoGeral');
        const txtPct = document.getElementById('adesaoTextoProgressoGeral');
        if (barra) {
            barra.style.width = `${pct}%`;
            barra.style.background = calcularProgressoCor(pct);
        }
        if (txtPct) {
            txtPct.textContent = `${prontos} de ${ativos} usuários ativos 100% prontos para assinar (${pct}%)`;
        }
    }

    function renderizarCardsFiliaisAdesao() {
        const grid = document.getElementById('gridAdesaoFiliais');
        if (!grid) return;

        if (cacheAdesao.resumo_filiais.length === 0) {
            grid.innerHTML = '<div style="grid-column:1/-1; color:#64748b; font-size:0.82rem; padding:12px;">Nenhuma filial com usuários ativos encontrada.</div>';
            return;
        }

        grid.innerHTML = cacheAdesao.resumo_filiais.map(f => {
            const k = chaveFilial(f.filial_id);
            const ativa = filtroFilialAdesaoAtiva === k;
            const pct = Math.round(Number(f.percentual_prontos || 0));
            const cor = calcularProgressoCor(pct);
            const faltam = Number(f.pendentes || 0) + Number(f.parciais || 0) + Number(f.bloqueados || 0);

            return `
                <button type="button" class="cfg-adesao-branch-card ${ativa ? 'active' : ''}" onclick="window.selecionarFilialAdesao('${esc(k)}')" title="Clique para filtrar os colaboradores desta filial">
                    <div class="cfg-adesao-branch-top">
                        <span class="cfg-adesao-branch-name">
                            <i class="fas ${f.filial_id === null ? 'fa-globe' : 'fa-building'}" style="color:${f.filial_id === null ? '#fde047' : '#38bdf8'};"></i>
                            ${esc(f.filial_nome)}
                        </span>
                        <span class="cfg-adesao-branch-pct" style="color:${cor};">${pct}%</span>
                    </div>
                    <div class="cfg-adesao-progress-track">
                        <div class="cfg-adesao-progress-fill" style="width:${pct}%; background:${cor};"></div>
                    </div>
                    <div class="cfg-adesao-branch-metrics">
                        <span title="100% prontos (RH/CPF + PIN + Rubrica)"><strong style="color:#34d399;">${f.prontos}</strong> prontos</span>
                        <span title="Ainda falta configurar PIN, Rubrica ou Identidade"><strong style="color:${faltam > 0 ? '#fbbf24' : '#94a3b8'};">${faltam}</strong> pendentes</span>
                        <span title="PIN configurado">PIN: <strong>${f.com_pin}/${f.total_ativos}</strong></span>
                        <span title="Rubrica salva">Rub: <strong>${f.com_rubrica}/${f.total_ativos}</strong></span>
                    </div>
                </button>`;
        }).join('');
    }

    // ==================== FILTROS E INTERAÇÕES ====================
    window.selecionarFilialAdesao = function(chave) {
        filtroFilialAdesaoAtiva = (filtroFilialAdesaoAtiva === chave) ? 'TODAS' : chave;
        const sel = document.getElementById('filtroAdesaoFilial');
        if (sel) sel.value = filtroFilialAdesaoAtiva;
        renderizarCardsFiliaisAdesao();
        window.filtrarTabelaAdesaoAssinatura();
    };

    window.aoMudarSelectFilialAdesao = function(valor) {
        filtroFilialAdesaoAtiva = valor || 'TODAS';
        renderizarCardsFiliaisAdesao();
        window.filtrarTabelaAdesaoAssinatura();
    };

    window.filtrarAdesaoPorKpi = function(statusFiltro) {
        const sel = document.getElementById('filtroAdesaoStatus');
        if (sel) sel.value = statusFiltro || 'TODOS';
        window.filtrarTabelaAdesaoAssinatura();
    };

    function obterListaAdesaoFiltrada() {
        const termo = (document.getElementById('buscaAdesaoUsuario')?.value || '').toLowerCase().trim();
        const statusFiltro = document.getElementById('filtroAdesaoStatus')?.value || 'TODOS';
        const nivelFiltro = document.getElementById('filtroAdesaoNivel')?.value || 'TODOS';

        return (cacheAdesao.usuarios || []).filter(u => {
            if (filtroFilialAdesaoAtiva !== 'TODAS' && chaveFilial(u.filial_id) !== filtroFilialAdesaoAtiva) {
                return false;
            }
            if (nivelFiltro !== 'TODOS' && String(u.nivel_hierarquico || '').toUpperCase() !== nivelFiltro) {
                return false;
            }

            if (statusFiltro === 'FALTAM' && u.status_adesao === 'PRONTO') return false;
            else if (statusFiltro === 'PRONTO' && u.status_adesao !== 'PRONTO') return false;
            else if (statusFiltro === 'SEM_PIN' && u.possui_pin) return false;
            else if (statusFiltro === 'SEM_RUBRICA' && u.possui_rubrica) return false;
            else if (statusFiltro === 'SEM_IDENTIDADE' && u.identidade_ok) return false;
            else if (statusFiltro === 'BLOQUEADO' && !u.pin_bloqueado) return false;

            if (termo) {
                const hay = `${u.nome_completo || ''} ${u.username || ''} ${u.cargo_nome || ''} ${u.filial_nome || ''} ${u.cpf_mascarado || ''}`.toLowerCase();
                if (!hay.includes(termo)) return false;
            }
            return true;
        });
    }

    window.filtrarTabelaAdesaoAssinatura = function() {
        const tbody = document.getElementById('tbodyAdesaoAssinatura');
        const contador = document.getElementById('contadorAdesaoFiltrados');
        if (!tbody) return;

        const lista = obterListaAdesaoFiltrada();
        if (contador) {
            contador.textContent = `Exibindo ${lista.length} de ${cacheAdesao.usuarios.length} usuário(s) ativos`;
        }

        if (lista.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:28px; color:#94a3b8;">Nenhum usuário encontrado para os filtros selecionados.</td></tr>';
            return;
        }

        const checkChip = (ok, label, title, alerta = false) => {
            const cls = alerta ? 'err' : (ok ? 'ok' : 'pend');
            const ic = alerta ? 'fa-lock' : (ok ? 'fa-check' : 'fa-times');
            return `<span class="cfg-adesao-chip ${cls}" title="${esc(title)}"><i class="fas ${ic}"></i> ${esc(label)}</span>`;
        };

        tbody.innerHTML = lista.map(u => {
            const nivelInfo = obterLabelNivel(u.nivel_hierarquico);
            const faltas = obterPendenciasTextoUsuario(u);

            let badgeStatus = '';
            if (u.status_adesao === 'PRONTO') {
                badgeStatus = '<span class="cfg-adesao-status pronto"><i class="fas fa-check-circle"></i> 100% Pronto</span>';
            } else if (u.status_adesao === 'BLOQUEADO') {
                badgeStatus = '<span class="cfg-adesao-status bloqueado"><i class="fas fa-lock"></i> PIN Bloqueado</span>';
            } else if (u.status_adesao === 'PARCIAL') {
                badgeStatus = '<span class="cfg-adesao-status parcial"><i class="fas fa-adjust"></i> Parcial</span>';
            } else {
                badgeStatus = '<span class="cfg-adesao-status pendente"><i class="fas fa-clock"></i> Pendente</span>';
            }

            const resumoFalta = faltas.length > 0
                ? `<div style="font-size:0.69rem; color:#fca5a5; margin-top:4px;">Falta: ${esc(faltas.join(', '))}</div>`
                : `<div style="font-size:0.69rem; color:#94a3b8; margin-top:4px;">${u.total_assinaturas > 0 ? `${u.total_assinaturas} assinatura(s) • Últ: ${fmtDataHoraCurta(u.ultima_assinatura_em)}` : 'Pronto para assinar documentos'}</div>`;

            const podeResetPin = Boolean(u.possui_pin || u.pin_bloqueado);
            const isProprioUser = window.currentUser && Number(window.currentUser.id) === Number(u.id);

            return `
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.04);">
                    <td style="padding:10px 16px; text-align:left;">
                        <div style="font-weight:700; color:#f8fafc; font-size:0.83rem;">
                            ${esc(u.nome_completo)}
                            ${isProprioUser ? '<span style="font-size:0.66rem; color:#38bdf8; margin-left:4px;">(Você)</span>' : ''}
                        </div>
                        <div style="font-size:0.72rem; color:#94a3b8;">
                            @${esc(u.username)}${u.cpf_mascarado ? ` • ${esc(u.cpf_mascarado)}` : ' • <span style="color:#f87171;">Sem CPF</span>'}
                        </div>
                    </td>
                    <td style="padding:10px; text-align:center;">
                        <div style="font-weight:600; color:#e2e8f0; font-size:0.79rem;">${esc(u.filial_nome)}</div>
                        <div style="font-size:0.71rem; color:#94a3b8; margin-top:2px;">
                            ${esc(u.cargo_nome)}
                            <span class="cfg-adesao-nivel ${nivelInfo.cls}">${nivelInfo.label}</span>
                        </div>
                    </td>
                    <td style="padding:10px; text-align:center;">
                        <div class="cfg-adesao-checklist">
                            ${checkChip(u.identidade_ok, 'RH/CPF', u.identidade_ok ? 'Cadastro validado (vínculo RH + CPF)' : 'Falta vincular ao RH ou informar CPF válido')}
                            ${checkChip(u.possui_pin && !u.pin_bloqueado, 'PIN', u.pin_bloqueado ? 'PIN temporariamente bloqueado por 5 erros' : (u.possui_pin ? `PIN configurado em ${fmtDataHoraCurta(u.pin_assinatura_atualizado_em)}` : 'PIN de 6 dígitos ainda não configurado'), u.pin_bloqueado)}
                            ${checkChip(u.possui_rubrica, 'Rubrica', u.possui_rubrica ? 'Rubrica / carimbo salvo no perfil' : 'Nenhuma rubrica ou carimbo cadastrado')}
                            ${checkChip(u.termo_aceito, 'Termo', u.termo_aceito ? `Termo Lei 14.063/2020 aceito em ${fmtDataHoraCurta(u.termo_assinatura_aceito_em)}` : 'Termo ainda não aceito (assinado ao criar o PIN)')}
                        </div>
                    </td>
                    <td style="padding:10px; text-align:center;">
                        <div>${badgeStatus}</div>
                        ${resumoFalta}
                    </td>
                    <td style="padding:10px 16px; text-align:right; white-space:nowrap;">
                        <div style="display:flex; gap:5px; justify-content:flex-end;">
                            ${u.status_adesao !== 'PRONTO' ? `
                                <button type="button" class="cfg-action-btn wpp" onclick="window.abrirWhatsAppCobrancaAssinatura(${u.id})" title="Enviar lembrete passo a passo no WhatsApp">
                                    <i class="fab fa-whatsapp"></i>
                                </button>` : ''}
                            ${(!u.identidade_ok && !isProprioUser) ? `
                                <button type="button" class="cfg-action-btn edit" onclick="window.abrirModalEdicaoUsuario(${u.id})" title="Regularizar CPF / Vínculo RH">
                                    <i class="fas fa-user-edit"></i>
                                </button>` : ''}
                            ${(podeResetPin && !isProprioUser) ? `
                                <button type="button" class="cfg-action-btn shield" onclick="window.resetarPinAssinaturaPelaAdesao(${u.id})" title="Resetar / Desbloquear PIN de assinatura">
                                    <i class="fas fa-unlock-alt"></i>
                                </button>` : ''}
                        </div>
                    </td>
                </tr>`;
        }).join('');
    };

    // ==================== AÇÕES RÁPIDAS (WHATSAPP COBRANÇA, RESET PIN, CSV) ====================
    window.abrirWhatsAppCobrancaAssinatura = function(userId) {
        const u = (cacheAdesao.usuarios || []).find(item => Number(item.id) === Number(userId));
        if (!u) return;

        const saudacao = typeof window.obterSaudacaoHorario === 'function' ? window.obterSaudacaoHorario() : 'Olá';
        const primeiroNome = u.nome_completo ? String(u.nome_completo).trim().split(' ')[0] : '';
        const saudacaoCompleta = primeiroNome
            ? `${saudacao} ${primeiroNome.charAt(0).toUpperCase() + primeiroNome.slice(1).toLowerCase()}, tudo bem?`
            : `${saudacao}, tudo bem?`;

        const faltas = obterPendenciasTextoUsuario(u);
        const listaPend = faltas.length > 0 ? faltas.map(f => `• ${f}`).join('\n') : '• Finalizar configuração da assinatura digital';

        const precisaAdmin = !u.identidade_ok;
        const orientacaoPasso = (!u.possui_pin || !u.possui_rubrica)
            ? `Como configurar em menos de 1 minuto:
1. Acesse https://serranaflorestal.com com seu login (${u.username})
2. Clique na sua foto/nome no canto superior direito e abra "Rubrica & PIN"
3. Escolha o modo Carimbo (ou desenhe sua assinatura), crie seu PIN pessoal de 6 números, marque o Termo de Ciência e clique em Salvar.`
            : (precisaAdmin
                ? `Estamos concluindo a regularização do seu cadastro interno (RH/CPF) para liberar suas assinaturas no SGC.`
                : `Seu PIN de assinatura consta temporariamente bloqueado. Me avise se precisar que eu faça o desbloqueio agora.`);

        const mensagem =
`${saudacaoCompleta}

Estamos implantando a assinatura digital no SGC (Ordens de Compra, Advertências e demais documentos corporativos) e identificamos pendência no seu perfil:

${listaPend}

${orientacaoPasso}

Qualquer dúvida, pode me chamar por aqui!`;

        const elTel = document.getElementById('wppTelefoneDestino');
        const elTxt = document.getElementById('wppTextoMensagem');
        if (elTel) elTel.value = u.telefone || '';
        if (elTxt) elTxt.value = mensagem;

        const modal = document.getElementById('modalMensagemWhatsApp');
        if (modal) modal.style.display = 'flex';
    };

    window.resetarPinAssinaturaPelaAdesao = async function(userId) {
        if (typeof window.resetarPinAssinaturaUsuario === 'function') {
            await window.resetarPinAssinaturaUsuario(userId);
            await window.renderizarAbaAdesaoAssinatura(true);
        }
    };

    window.exportarAdesaoAssinaturaCSV = function() {
        const lista = obterListaAdesaoFiltrada();
        if (lista.length === 0) {
            if (typeof window.notificarConfig === 'function') window.notificarConfig('Nenhum registro para exportar.', 'warning');
            return;
        }

        const linhas = [
            ['Filial', 'Nome Completo', 'Username', 'Cargo', 'Nivel', 'CPF', 'Identidade RH/CPF', 'PIN 6 Digitos', 'Rubrica', 'Termo Aceito', 'Status Adesao', 'Assinaturas Emitidas', 'Pendencias'].join(';')
        ];

        lista.forEach(u => {
            const faltas = obterPendenciasTextoUsuario(u).join(' | ');
            const cols = [
                u.filial_nome || '',
                u.nome_completo || '',
                u.username || '',
                u.cargo_nome || '',
                u.nivel_hierarquico || '',
                u.cpf_mascarado || 'Sem CPF',
                u.identidade_ok ? 'OK' : 'Pendente',
                u.pin_bloqueado ? 'Bloqueado' : (u.possui_pin ? 'Configurado' : 'Pendente'),
                u.possui_rubrica ? 'Salva' : 'Pendente',
                u.termo_aceito ? 'Aceito' : 'Pendente',
                u.status_adesao || '',
                Number(u.total_assinaturas || 0),
                faltas || 'Nenhuma'
            ].map(v => `"${String(v).replace(/"/g, '""')}"`);
            linhas.push(cols.join(';'));
        });

        const blob = new Blob(['\uFEFF' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `adesao_assinatura_sgc_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        if (typeof window.notificarConfig === 'function') window.notificarConfig('Relatório de adesão exportado em CSV!', 'success');
    };
})();
