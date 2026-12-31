// ==========================================
// modules/campo/frentes_gruas/frentes_gruas.js
// PAINEL DE GRUAS, REMANEJAMENTO, CADASTRO DE FRENTES E HISTÓRICO
// Tabelas: config_gruas, frotas_documentos, historico_movimentacao_gruas
// ==========================================

(function() {
    window._mostrarFrentesOcultas = false;
    let cacheGruasAtivasFrota = [];
    let cacheFrentesAtual = [];

    function notificarFrentes(mensagem, tipo = 'info') {
        if (typeof window.mostrarToast === 'function') {
            window.mostrarToast(mensagem, tipo);
            return;
        }
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                toast: true,
                position: 'top-end',
                icon: tipo === 'error' ? 'error' : (tipo === 'warning' ? 'warning' : (tipo === 'success' ? 'success' : 'info')),
                title: mensagem,
                showConfirmButton: false,
                timer: 3200,
                background: '#1e293b',
                color: '#f8fafc'
            });
            return;
        }
        alert(mensagem);
    }

    function verificarPermissaoFrentes(acao) {
        const user = window.currentUser || window.usuarioLogado || null;
        if (!user) return false;

        if (user.role === 'SuperAdmin' || user.is_superadmin === true || user.superadmin === true) {
            return true;
        }

        const modId = 'campo_frentes_gruas';
        const checarFn = (fn) => {
            if (typeof fn !== 'function') return null;
            const res = fn(modId, acao);
            return typeof res === 'boolean' ? res : null;
        };

        const r1 = checarFn(window.temPermissaoAcao);
        if (r1 !== null) return r1;
        const r2 = checarFn(window.podeExecutarAcao);
        if (r2 !== null) return r2;
        const r3 = checarFn(window.usuarioPodeAcao);
        if (r3 !== null) return r3;

        const mapaAcoes = window.permissoesAcoesUsuario || window.permissoesAcoesAtuais || user.permissoes_acoes || null;
        if (mapaAcoes && typeof mapaAcoes === 'object' && mapaAcoes[modId] && typeof mapaAcoes[modId][acao] === 'boolean') {
            return !!mapaAcoes[modId][acao];
        }

        const roleNorm = String(user.role || '').toLowerCase();
        if (acao === 'excluir') {
            return roleNorm === 'superadmin' || roleNorm === 'admin' || roleNorm === 'gerente';
        }
        return true;
    }

    function aplicarFiltroLocal(query) {
        if (!window.currentUser) return query;
        if (window.currentUser.filial_id === null && (window.currentUser.role === 'SuperAdmin' || window.currentUser.role === 'Admin')) {
            return query;
        }
        if (window.currentUser.filial_id === undefined || window.currentUser.filial_id === null) {
            return query.is('filial_id', null);
        }
        return query.eq('filial_id', window.currentUser.filial_id);
    }

    function podeEditarGruas() {
        return verificarPermissaoFrentes('editar') || verificarPermissaoFrentes('criar');
    }

    function podeExcluirGruas() {
        return verificarPermissaoFrentes('excluir');
    }

    function obterNomeUsuarioLogado() {
        const u = window.currentUser || window.usuarioLogado || {};
        return u.nome_completo || u.username || 'Sistema';
    }

    function obterDataHoraLocalInput() {
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
    }

    function formatarDataHoraBR(isoStr) {
        if (!isoStr) return '-';
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return String(isoStr);
        const pad = (n) => String(n).padStart(2, '0');
        return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function escaparHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // ==================== REGISTRO NO HISTÓRICO DE MOVIMENTAÇÕES ====================
    async function registrarHistoricoMovimentacao({
        gruaCodigo,
        tipo,
        frenteOrigemId = null,
        frenteOrigemNome = null,
        frenteDestinoId = null,
        frenteDestinoNome = null,
        dataMovimentacao = null,
        motivo = ''
    }) {
        try {
            if (!window.supabaseClient) return;
            const payload = {
                filial_id: window.currentUser?.filial_id ?? null,
                grua_codigo: String(gruaCodigo || '').trim().toUpperCase(),
                tipo_movimentacao: tipo,
                frente_origem_id: frenteOrigemId,
                frente_origem_nome: frenteOrigemNome ? String(frenteOrigemNome).toUpperCase() : null,
                frente_destino_id: frenteDestinoId,
                frente_destino_nome: frenteDestinoNome ? String(frenteDestinoNome).toUpperCase() : null,
                data_movimentacao: dataMovimentacao ? new Date(dataMovimentacao).toISOString() : new Date().toISOString(),
                motivo: motivo ? String(motivo).trim() : null,
                usuario_nome: obterNomeUsuarioLogado()
            };

            const { error } = await window.supabaseClient
                .from('historico_movimentacao_gruas')
                .insert([payload]);

            if (error) {
                console.warn('Aviso ao gravar historico_movimentacao_gruas:', error.message);
            }
        } catch (err) {
            console.warn('Falha ao registrar histórico de movimentação:', err);
        }
    }

    // ==================== NAVEGAÇÃO DE ABAS ====================
    window.alternarAbaFrentesCampo = function(aba) {
        const abas = ['gruas', 'trocas', 'cadastro', 'historico'];
        abas.forEach(nome => {
            const btn = document.getElementById(`tabFrentesBtn-${nome}`);
            const pane = document.getElementById(`tabFrentesPane-${nome}`);
            const ativa = (nome === aba);

            if (pane) pane.classList.toggle('hidden', !ativa);
            if (btn) btn.classList.toggle('active', ativa);
        });

        if (aba === 'trocas') {
            preencherSelectsTroca();
            carregarResumoUltimasTrocas();
        } else if (aba === 'cadastro') {
            renderizarTabelaCadastroFrentes();
        } else if (aba === 'historico') {
            window.carregarHistoricoMovimentacoes();
        }
    };

    // ==================== INICIALIZADOR DA TELA (MÓDULO CAMPO) ====================
    window.initCampoFrentesGruas = async function() {
        const allowEdit = podeEditarGruas();

        const badgeLeitura = document.getElementById('badgeModoLeituraFrentes');
        if (badgeLeitura) badgeLeitura.classList.toggle('hidden', allowEdit);

        const painelCriar = document.getElementById('painelCriarFrenteCampo');
        if (painelCriar) painelCriar.style.display = allowEdit ? '' : 'none';

        const btnAtalhoTroca = document.getElementById('btnAtalhoTrocaTopo');
        if (btnAtalhoTroca) btnAtalhoTroca.style.display = allowEdit ? '' : 'none';

        const btnConfirmarTroca = document.getElementById('btnConfirmarTrocaGrua');
        if (btnConfirmarTroca) btnConfirmarTroca.style.display = allowEdit ? '' : 'none';

        const inputDataTroca = document.getElementById('troca_data_hora');
        if (inputDataTroca && !inputDataTroca.value) {
            inputDataTroca.value = obterDataHoraLocalInput();
        }

        window.alternarAbaFrentesCampo('gruas');
        await Promise.all([
            window.carregarGruas(),
            atualizarKpiMovimentacoes30d()
        ]);
    };

    // ==================== BUSCA GRUAS ATIVAS NO CADASTRO DE FROTA ====================
    async function buscarGruasAtivasDaFrota() {
        try {
            if (!window.supabaseClient) return [];

            let query = window.supabaseClient
                .from('frotas_documentos')
                .select('id, placa, apelido, tipo_veiculo, ativo, status_situacao, data_fim, ultimo_dia_trabalho, filial_id')
                .ilike('tipo_veiculo', 'grua');

            query = aplicarFiltroLocal(query);

            const { data, error } = await query;
            if (error) throw error;

            const codigosSet = new Set();
            (data || []).forEach(v => {
                if (v.ativo === false) return;
                if (v.data_fim || v.ultimo_dia_trabalho) return;
                const sit = String(v.status_situacao || '').toUpperCase().trim();
                if (sit === 'INATIVO' || sit === 'TRANSFERIDO' || sit === 'DESMOBILIZADO') return;

                const codigo = String(v.apelido || v.placa || '').trim().toUpperCase();
                if (codigo) codigosSet.add(codigo);
            });

            cacheGruasAtivasFrota = Array.from(codigosSet).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
            return cacheGruasAtivasFrota;
        } catch (err) {
            console.warn('Aviso ao buscar gruas ativas em frotas_documentos:', err);
            cacheGruasAtivasFrota = [];
            return [];
        }
    }

    async function atualizarKpiMovimentacoes30d() {
        const el = document.getElementById('kpiMovimentacoes30d');
        if (!el || !window.supabaseClient) return;

        try {
            const limite = new Date();
            limite.setDate(limite.getDate() - 30);

            let query = window.supabaseClient
                .from('historico_movimentacao_gruas')
                .select('id', { count: 'exact', head: true })
                .gte('data_movimentacao', limite.toISOString());

            query = aplicarFiltroLocal(query);
            const { count, error } = await query;
            if (!error && typeof count === 'number') {
                el.textContent = count;
            }
        } catch (e) {
            el.textContent = '0';
        }
    }

    function atualizarKpisTela(frentes, gruasAtivas) {
        const ativas = frentes.filter(f => f.ativo !== false);
        const ocultas = frentes.filter(f => f.ativo === false);

        const setAlocadas = new Set();
        ativas.forEach(f => {
            (f.codigos || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean).forEach(c => setAlocadas.add(c));
        });

        const semFrente = gruasAtivas.filter(g => !setAlocadas.has(g));

        const elAtivas = document.getElementById('kpiFrentesAtivas');
        const elOcultas = document.getElementById('kpiFrentesOcultas');
        const elAlocadas = document.getElementById('kpiGruasAlocadas');
        const elFrotaInfo = document.getElementById('kpiGruasFrotaInfo');
        const elSemFrente = document.getElementById('kpiGruasSemFrente');

        if (elAtivas) elAtivas.textContent = ativas.length;
        if (elOcultas) elOcultas.textContent = ocultas.length > 0 ? `${ocultas.length} oculta(s)` : 'Nenhuma oculta';
        if (elAlocadas) elAlocadas.textContent = setAlocadas.size;
        if (elFrotaInfo) elFrotaInfo.textContent = `${gruasAtivas.length} ativa(s) na frota`;
        if (elSemFrente) elSemFrente.textContent = semFrente.length;
    }

    window.toggleMostrarFrentesOcultas = function() {
        window._mostrarFrentesOcultas = !window._mostrarFrentesOcultas;
        window.filtrarCardsFrentes();
    };

    window.carregarGruas = async function() {
        const container = document.getElementById('container_frentes_dinamico');
        if (container) {
            container.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 36px 0; color: #94a3b8; font-size: 13px;"><i class="fas fa-spinner fa-spin" style="margin-right: 8px; color: #38bdf8;"></i> Buscando frentes e gruas ativas...</div>';
        }

        try {
            let query = window.supabaseClient.from('config_gruas').select('*').order('frente', { ascending: true });
            query = aplicarFiltroLocal(query);

            const [resFrentes, gruasAtivas] = await Promise.all([
                query,
                buscarGruasAtivasDaFrota()
            ]);

            if (resFrentes.error) throw resFrentes.error;
            cacheFrentesAtual = resFrentes.data || [];

            atualizarKpisTela(cacheFrentesAtual, gruasAtivas);
            window.filtrarCardsFrentes();
            renderizarTabelaCadastroFrentes();
        } catch (err) {
            console.error("Erro ao carregar frentes:", err);
            if (container) {
                container.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 28px; color: #f87171; font-size: 13px;">Erro ao carregar frentes do banco de dados.</div>';
            }
        }
    };

    // ==================== ABA 1: CARDS DE GRUAS POR FRENTE ====================
    window.filtrarCardsFrentes = function() {
        const container = document.getElementById('container_frentes_dinamico');
        if (!container) return;

        const termo = String(document.getElementById('buscaFrenteOuGrua')?.value || '').trim().toUpperCase();
        const filtroTipo = document.getElementById('filtroTipoFrenteCard')?.value || 'TODOS';

        const frentesAtivas = cacheFrentesAtual.filter(item => item.ativo !== false);
        const frentesInativas = cacheFrentesAtual.filter(item => item.ativo === false);

        const slotOcultas = document.getElementById('slotBtnMostrarOcultas');
        if (slotOcultas) {
            slotOcultas.innerHTML = frentesInativas.length > 0
                ? `<button type="button" onclick="window.toggleMostrarFrentesOcultas()" class="fg-btn ${window._mostrarFrentesOcultas ? 'fg-btn-amber' : 'fg-btn-slate'}">
                        ${window._mostrarFrentesOcultas
                            ? `<i class="fas fa-eye-slash"></i> Ocultar Inativas (${frentesInativas.length})`
                            : `<i class="fas fa-eye"></i> Mostrar Inativas (${frentesInativas.length})`}
                   </button>`
                : '';
        }

        let listaExibir = window._mostrarFrentesOcultas
            ? [...frentesAtivas, ...frentesInativas]
            : frentesAtivas;

        if (filtroTipo !== 'TODOS') {
            listaExibir = listaExibir.filter(item => (item.tipo_frente || 'Outros') === filtroTipo);
        }

        if (termo) {
            listaExibir = listaExibir.filter(item => {
                const nome = String(item.frente || '').toUpperCase();
                const ordem = String(item.ordem || '').toUpperCase();
                const codigos = String(item.codigos || '').toUpperCase();
                return nome.includes(termo) || ordem.includes(termo) || codigos.includes(termo);
            });
        }

        container.innerHTML = '';

        if (cacheFrentesAtual.length === 0) {
            container.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 36px; color: #94a3b8; font-size: 13px; background: rgba(30,41,59,0.4); border-radius: 14px; border: 1px solid #334155;">Nenhuma frente cadastrada ainda. Acesse a aba <strong>Cadastro de Frentes</strong> para criar a primeira.</div>`;
            return;
        }

        if (listaExibir.length === 0) {
            container.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 36px; color: #94a3b8; font-size: 13px; background: rgba(30,41,59,0.4); border-radius: 14px; border: 1px solid #334155;">Nenhuma frente encontrada para os filtros selecionados.</div>`;
            return;
        }

        const allowEdit = podeEditarGruas();
        const gruasAtivas = cacheGruasAtivasFrota;

        listaExibir.forEach(item => {
            const id = item.id;
            const nomeFrente = String(item.frente || '').toUpperCase();
            const nomeEsc = nomeFrente.replace(/'/g, "\\'");
            const tipoFrente = item.tipo_frente || 'Outros';
            const ordemFrente = item.ordem ? item.ordem.toUpperCase() : '';
            const isAtiva = item.ativo !== false;
            const codigosArr = (item.codigos || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean);

            const isPropria = tipoFrente === 'Propria';
            const cardClass = !isAtiva ? 'oculta' : (isPropria ? 'propria' : 'outros');
            const corTitulo = !isAtiva ? '#94a3b8' : (isPropria ? '#34d399' : '#818cf8');
            const icon = isPropria ? 'fa-star' : 'fa-leaf';
            const chipClass = isPropria ? 'fg-chip-propria' : 'fg-chip-outros';
            const btnClass = isPropria ? 'fg-btn-emerald' : 'fg-btn-indigo';

            const ordemBadge = ordemFrente
                ? `<span style="background: #0f172a; color: ${corTitulo}; border: 1px solid rgba(148,163,184,0.3); font-weight: 800; font-size: 10px; padding: 2px 7px; border-radius: 6px;">${escaparHtml(ordemFrente)}</span>`
                : '';
            const statusBadge = !isAtiva
                ? `<span style="background: rgba(245,158,11,0.15); color: #fbbf24; border: 1px solid rgba(245,158,11,0.35); font-size: 9px; font-weight: 800; padding: 2px 6px; border-radius: 5px;">OCULTA</span>`
                : '';

            const btnSyncHtml = (allowEdit && isPropria)
                ? `<button type="button" onclick="window.sincronizarGruasFrentePropria('${id}', '${nomeEsc}')" style="background: transparent; border: none; color: #34d399; cursor: pointer; font-size: 12px; padding: 4px;" title="Sincronizar com gruas ativas da frota">
                       <i class="fas fa-sync-alt"></i>
                   </button>`
                : '';

            let chipsHtml = codigosArr.map(c => `
                <div class="fg-chip ${chipClass}">
                    <span>${escaparHtml(c)}</span>
                    ${allowEdit ? `
                        <button type="button" onclick="window.abrirAtalhoTrocaGrua('${c}', '${id}')" class="fg-chip-btn" style="color: #fbbf24;" title="Transferir ${c} para outra frente">
                            <i class="fas fa-exchange-alt"></i>
                        </button>
                        <button type="button" onclick="window.removerGruaDaFrente('${id}', '${c}', '${nomeEsc}')" class="fg-chip-btn" style="color: #94a3b8;" title="Remover ${c} desta frente">
                            <i class="fas fa-times"></i>
                        </button>` : ''}
                </div>
            `).join('');

            if (chipsHtml === '') {
                chipsHtml = `<div style="width: 100%; text-align: center; padding: 18px 0; font-size: 11px; color: #64748b; font-style: italic;">Nenhuma grua alocada nesta frente</div>`;
            }

            let inputGruaHtml = '';
            if (allowEdit) {
                if (isPropria) {
                    const disponiveis = gruasAtivas.filter(g => !codigosArr.includes(g));
                    const temDisponiveis = disponiveis.length > 0;
                    const placeholderOpt = gruasAtivas.length === 0
                        ? 'Nenhuma grua ativa na frota'
                        : (temDisponiveis ? 'Vincular grua ativa...' : 'Todas as gruas já vinculadas');

                    const optionsHtml = `<option value="">${placeholderOpt}</option>` +
                        disponiveis.map(g => `<option value="${g}">${g}</option>`).join('');

                    inputGruaHtml = `
                        <div class="fg-input-group">
                            <select id="input_grua_${id}" ${!temDisponiveis ? 'disabled' : ''} class="fg-select" style="font-family: monospace; text-transform: uppercase;">
                                ${optionsHtml}
                            </select>
                            <button type="button" onclick="window.adicionarGruaNaFrente('${id}', 'input_grua_${id}')" ${!temDisponiveis ? 'disabled' : ''} class="fg-btn ${btnClass}" title="Adicionar Grua">
                                <i class="fas fa-plus"></i>
                            </button>
                        </div>`;
                } else {
                    inputGruaHtml = `
                        <div class="fg-input-group">
                            <input type="text" id="input_grua_${id}" placeholder="Adicionar grua..." class="fg-input" style="font-family: monospace; text-transform: uppercase;" onkeypress="if(event.key==='Enter') window.adicionarGruaNaFrente('${id}', 'input_grua_${id}')">
                            <button type="button" onclick="window.adicionarGruaNaFrente('${id}', 'input_grua_${id}')" class="fg-btn ${btnClass}" title="Adicionar Grua">
                                <i class="fas fa-plus"></i>
                            </button>
                        </div>`;
                }
            }

            const cardHtml = `
                <div class="fg-frente-card ${cardClass}">
                    <div class="fg-card-top">
                        <div>
                            <div style="display: flex; align-items: center; gap: 7px; flex-wrap: wrap;">
                                ${ordemBadge}
                                <span style="color: ${corTitulo}; font-weight: 800; font-size: 13px; text-transform: uppercase; letter-spacing: 0.03em;">
                                    <i class="fas ${icon}" style="margin-right: 4px;"></i>${escaparHtml(nomeFrente)}
                                </span>
                                ${statusBadge}
                            </div>
                            <div style="font-size: 11px; color: #94a3b8; margin-top: 4px;">
                                ${isPropria ? 'Frota Própria' : 'Terceiros / Outros'} • <strong style="color: #e2e8f0;">${codigosArr.length}</strong> grua(s)
                            </div>
                        </div>
                        <div>${btnSyncHtml}</div>
                    </div>

                    <div class="fg-chips-wrap">
                        ${chipsHtml}
                    </div>

                    ${inputGruaHtml}
                </div>
            `;
            container.insertAdjacentHTML('beforeend', cardHtml);
        });
    };

    // ==================== ABA 3: TABELA DO CADASTRO DE FRENTES ====================
    function renderizarTabelaCadastroFrentes() {
        const tbody = document.getElementById('tbodyCadastroFrentes');
        const contador = document.getElementById('contadorFrentesCadastro');
        if (!tbody) return;

        if (contador) {
            contador.textContent = `${cacheFrentesAtual.length} frente(s) cadastrada(s)`;
        }

        if (cacheFrentesAtual.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 28px; color: #64748b; font-style: italic;">Nenhuma frente cadastrada para esta filial.</td></tr>';
            return;
        }

        const allowEdit = podeEditarGruas();
        const allowDelete = podeExcluirGruas();

        tbody.innerHTML = cacheFrentesAtual.map(item => {
            const id = item.id;
            const nomeFrente = String(item.frente || '').toUpperCase();
            const nomeEsc = nomeFrente.replace(/'/g, "\\'");
            const ordem = item.ordem ? String(item.ordem).toUpperCase() : '—';
            const ordemEsc = (item.ordem || '').toUpperCase().replace(/'/g, "\\'");
            const tipo = item.tipo_frente || 'Outros';
            const isAtiva = item.ativo !== false;
            const qtdGruas = (item.codigos || '').split(',').map(c => c.trim()).filter(Boolean).length;

            const badgeTipo = tipo === 'Propria'
                ? '<span style="background: rgba(16,185,129,0.14); color: #34d399; border: 1px solid rgba(16,185,129,0.35); padding: 2px 8px; border-radius: 6px; font-size: 10px; font-weight: 700;">PRÓPRIA</span>'
                : '<span style="background: rgba(99,102,241,0.14); color: #a5b4fc; border: 1px solid rgba(99,102,241,0.35); padding: 2px 8px; border-radius: 6px; font-size: 10px; font-weight: 700;">OUTROS</span>';

            const badgeStatus = isAtiva
                ? '<span style="background: rgba(16,185,129,0.14); color: #34d399; padding: 2px 8px; border-radius: 6px; font-size: 10px; font-weight: 700;">ATIVA</span>'
                : '<span style="background: rgba(245,158,11,0.14); color: #fbbf24; padding: 2px 8px; border-radius: 6px; font-size: 10px; font-weight: 700;">OCULTA</span>';

            const acoes = `
                <div style="display: inline-flex; gap: 6px; align-items: center;">
                    ${allowEdit ? `<button type="button" onclick="window.editarFrente('${id}', '${nomeEsc}', '${ordemEsc}', '${tipo}')" class="fg-btn fg-btn-slate" style="padding: 5px 9px;" title="Editar Frente"><i class="fas fa-pen"></i></button>` : ''}
                    ${allowEdit ? `<button type="button" onclick="window.alternarStatusFrente('${id}', '${nomeEsc}', ${isAtiva})" class="fg-btn fg-btn-slate" style="padding: 5px 9px; color: ${isAtiva ? '#fbbf24' : '#34d399'};" title="${isAtiva ? 'Ocultar Frente' : 'Reativar Frente'}"><i class="fas ${isAtiva ? 'fa-eye-slash' : 'fa-eye'}"></i></button>` : ''}
                    ${allowDelete ? `<button type="button" onclick="window.deletarFrente('${id}', '${nomeEsc}')" class="fg-btn fg-btn-slate" style="padding: 5px 9px; color: #f87171;" title="Excluir Frente"><i class="fas fa-trash"></i></button>` : ''}
                </div>
            `;

            return `
                <tr>
                    <td style="font-family: monospace; font-weight: 700; color: #38bdf8;">${escaparHtml(ordem)}</td>
                    <td style="font-weight: 700; color: #fff;">${escaparHtml(nomeFrente)}</td>
                    <td>${badgeTipo}</td>
                    <td style="font-family: monospace; font-weight: 700;">${qtdGruas}</td>
                    <td>${badgeStatus}</td>
                    <td style="text-align: right; white-space: nowrap;">${acoes}</td>
                </tr>
            `;
        }).join('');
    }

    // ==================== ABA 2: REMANEJAMENTO / TROCAS ====================
    function preencherSelectsTroca(gruaPreSelecionada = '', origemPreSelecionadaId = '') {
        const selGrua = document.getElementById('troca_grua_codigo');
        const selDestino = document.getElementById('troca_frente_destino_id');
        if (!selGrua || !selDestino) return;

        const frentesAtivas = cacheFrentesAtual.filter(f => f.ativo !== false);
        const mapaGruas = new Map();

        frentesAtivas.forEach(f => {
            const codigos = (f.codigos || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean);
            codigos.forEach(c => {
                if (!mapaGruas.has(c)) {
                    mapaGruas.set(c, { frenteId: f.id, frenteNome: String(f.frente || '').toUpperCase() });
                }
            });
        });

        cacheGruasAtivasFrota.forEach(g => {
            if (!mapaGruas.has(g)) {
                mapaGruas.set(g, { frenteId: null, frenteNome: 'SEM FRENTE (DISPONÍVEL)' });
            }
        });

        const gruasOrdenadas = Array.from(mapaGruas.keys()).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

        selGrua.innerHTML = '<option value="">-- Selecione a Grua --</option>' +
            gruasOrdenadas.map(g => {
                const info = mapaGruas.get(g);
                return `<option value="${g}" data-origem-id="${info.frenteId || ''}" data-origem-nome="${escaparHtml(info.frenteNome)}">${g} (${escaparHtml(info.frenteNome)})</option>`;
            }).join('');

        selDestino.innerHTML = '<option value="">-- Selecione a Frente de Destino --</option>' +
            frentesAtivas.map(f => `<option value="${f.id}">${escaparHtml(String(f.frente || '').toUpperCase())}</option>`).join('');

        const inputData = document.getElementById('troca_data_hora');
        if (inputData) inputData.value = obterDataHoraLocalInput();

        if (gruaPreSelecionada) {
            selGrua.value = gruaPreSelecionada.toUpperCase();
            window.aoSelecionarGruaTroca(origemPreSelecionadaId);
        } else {
            window.aoSelecionarGruaTroca();
        }
    }

    window.abrirAtalhoTrocaGrua = function(gruaCodigo, frenteOrigemId) {
        window.alternarAbaFrentesCampo('trocas');
        setTimeout(() => {
            preencherSelectsTroca(gruaCodigo, frenteOrigemId);
            document.getElementById('troca_frente_destino_id')?.focus();
        }, 50);
    };

    window.aoSelecionarGruaTroca = function(forcarOrigemId = '') {
        const selGrua = document.getElementById('troca_grua_codigo');
        const inputOrigemLabel = document.getElementById('troca_frente_origem_label');
        const inputOrigemId = document.getElementById('troca_frente_origem_id');
        if (!selGrua || !inputOrigemLabel || !inputOrigemId) return;

        const opt = selGrua.options[selGrua.selectedIndex];
        if (!opt || !opt.value) {
            inputOrigemLabel.value = '';
            inputOrigemId.value = '';
            return;
        }

        if (forcarOrigemId) {
            const f = cacheFrentesAtual.find(x => String(x.id) === String(forcarOrigemId));
            if (f) {
                inputOrigemId.value = f.id;
                inputOrigemLabel.value = String(f.frente || '').toUpperCase();
                return;
            }
        }

        inputOrigemId.value = opt.getAttribute('data-origem-id') || '';
        inputOrigemLabel.value = opt.getAttribute('data-origem-nome') || 'SEM FRENTE (DISPONÍVEL)';
    };

    window.limparFormularioTroca = function() {
        const selGrua = document.getElementById('troca_grua_codigo');
        const selDestino = document.getElementById('troca_frente_destino_id');
        const origemLabel = document.getElementById('troca_frente_origem_label');
        const origemId = document.getElementById('troca_frente_origem_id');
        const motivo = document.getElementById('troca_motivo');
        const dataHora = document.getElementById('troca_data_hora');

        if (selGrua) selGrua.value = '';
        if (selDestino) selDestino.value = '';
        if (origemLabel) origemLabel.value = '';
        if (origemId) origemId.value = '';
        if (motivo) motivo.value = '';
        if (dataHora) dataHora.value = obterDataHoraLocalInput();
    };

    window.executarTrocaGrua = async function() {
        if (!podeEditarGruas()) {
            notificarFrentes('Acesso negado: seu perfil não pode remanejar gruas.', 'error');
            return;
        }

        const gruaCodigo = String(document.getElementById('troca_grua_codigo')?.value || '').trim().toUpperCase();
        const origemId = document.getElementById('troca_frente_origem_id')?.value || '';
        const origemNome = document.getElementById('troca_frente_origem_label')?.value || 'SEM FRENTE';
        const destinoId = document.getElementById('troca_frente_destino_id')?.value || '';
        const dataHora = document.getElementById('troca_data_hora')?.value || '';
        const motivo = String(document.getElementById('troca_motivo')?.value || '').trim();

        if (!gruaCodigo) {
            notificarFrentes('Selecione a grua que será transferida.', 'warning');
            return;
        }
        if (!destinoId) {
            notificarFrentes('Selecione a frente de destino.', 'warning');
            return;
        }
        if (origemId && String(origemId) === String(destinoId)) {
            notificarFrentes('A frente de destino deve ser diferente da frente atual.', 'warning');
            return;
        }

        const frenteDestinoObj = cacheFrentesAtual.find(f => String(f.id) === String(destinoId));
        const destinoNome = frenteDestinoObj ? String(frenteDestinoObj.frente || '').toUpperCase() : 'DESTINO';

        const btn = document.getElementById('btnConfirmarTrocaGrua');
        const txtOriginal = btn ? btn.innerHTML : '';

        try {
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processando...';
            }

            if (origemId) {
                const { data: origemData, error: errOrigem } = await window.supabaseClient
                    .from('config_gruas')
                    .select('codigos')
                    .eq('id', origemId)
                    .single();
                if (errOrigem) throw errOrigem;

                const listaOrigem = (origemData?.codigos || '')
                    .split(',')
                    .map(c => c.trim().toUpperCase())
                    .filter(c => c && c !== gruaCodigo);

                const { error: errUpdOrigem } = await window.supabaseClient
                    .from('config_gruas')
                    .update({ codigos: listaOrigem.join(',') })
                    .eq('id', origemId);
                if (errUpdOrigem) throw errUpdOrigem;
            }

            const { data: destData, error: errDest } = await window.supabaseClient
                .from('config_gruas')
                .select('codigos')
                .eq('id', destinoId)
                .single();
            if (errDest) throw errDest;

            const listaDest = (destData?.codigos || '')
                .split(',')
                .map(c => c.trim().toUpperCase())
                .filter(Boolean);

            if (!listaDest.includes(gruaCodigo)) {
                listaDest.push(gruaCodigo);
                const { error: errUpdDest } = await window.supabaseClient
                    .from('config_gruas')
                    .update({ codigos: listaDest.join(',') })
                    .eq('id', destinoId);
                if (errUpdDest) throw errUpdDest;
            }

            await registrarHistoricoMovimentacao({
                gruaCodigo,
                tipo: origemId ? 'TRANSFERENCIA' : 'ENTRADA',
                frenteOrigemId: origemId ? Number(origemId) : null,
                frenteOrigemNome: origemId ? origemNome : 'DISPONÍVEL',
                frenteDestinoId: Number(destinoId),
                frenteDestinoNome: destinoNome,
                dataMovimentacao: dataHora || null,
                motivo: motivo || (origemId ? `Transferida de ${origemNome} para ${destinoNome}` : `Alocada na frente ${destinoNome}`)
            });

            notificarFrentes(`Grua ${gruaCodigo} transferida para ${destinoNome}!`, 'success');
            window.limparFormularioTroca();
            await window.carregarGruas();
            preencherSelectsTroca();
            await Promise.all([
                carregarResumoUltimasTrocas(),
                atualizarKpiMovimentacoes30d()
            ]);
        } catch (err) {
            console.error('Erro ao transferir grua:', err);
            notificarFrentes('Erro ao realizar troca: ' + err.message, 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = txtOriginal;
            }
        }
    };

    async function carregarResumoUltimasTrocas() {
        const container = document.getElementById('listaUltimasTrocasResumo');
        if (!container) return;

        try {
            let query = window.supabaseClient
                .from('historico_movimentacao_gruas')
                .select('*')
                .order('data_movimentacao', { ascending: false })
                .limit(10);

            query = aplicarFiltroLocal(query);
            const { data, error } = await query;

            if (error) {
                container.innerHTML = `<div style="text-align: center; padding: 24px 0; font-size: 12px; color: #fbbf24;">Execute o SQL da tabela <strong>historico_movimentacao_gruas</strong> no Supabase.</div>`;
                return;
            }

            if (!data || data.length === 0) {
                container.innerHTML = `<div style="text-align: center; padding: 28px 0; font-size: 12px; color: #64748b; font-style: italic;">Nenhuma movimentação registrada ainda.</div>`;
                return;
            }

            container.innerHTML = data.map(item => `
                <div style="background: rgba(30,41,59,0.75); border: 1px solid rgba(71,85,105,0.55); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 6px;">
                    <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                        <span style="font-family: monospace; font-weight: 800; color: #fff; font-size: 12px;">${escaparHtml(item.grua_codigo)}</span>
                        ${gerarBadgeTipoMov(item.tipo_movimentacao)}
                    </div>
                    <div style="font-size: 11px; color: #cbd5e1; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                        <span style="color: #94a3b8;">${escaparHtml(item.frente_origem_nome || '—')}</span>
                        <i class="fas fa-arrow-right" style="font-size: 9px; color: #38bdf8;"></i>
                        <span style="color: #6ee7b7; font-weight: 700;">${escaparHtml(item.frente_destino_nome || '—')}</span>
                    </div>
                    ${item.motivo ? `<div style="font-size: 10px; color: #94a3b8; font-style: italic;">"${escaparHtml(item.motivo)}"</div>` : ''}
                    <div style="display: flex; justify-content: space-between; font-size: 10px; color: #64748b; padding-top: 6px; border-top: 1px solid rgba(71,85,105,0.35);">
                        <span><i class="far fa-clock" style="margin-right: 4px;"></i>${formatarDataHoraBR(item.data_movimentacao)}</span>
                        <span>${escaparHtml(item.usuario_nome || 'Sistema')}</span>
                    </div>
                </div>
            `).join('');
        } catch (err) {
            container.innerHTML = `<div style="text-align: center; padding: 24px 0; font-size: 12px; color: #f87171;">Erro ao carregar resumo.</div>`;
        }
    }

    function gerarBadgeTipoMov(tipo) {
        const t = String(tipo || '').toUpperCase();
        if (t === 'TRANSFERENCIA') {
            return '<span style="padding: 2px 8px; border-radius: 5px; font-size: 10px; font-weight: 700; background: rgba(245,158,11,0.15); color: #fcd34d; border: 1px solid rgba(245,158,11,0.35);">TRANSFERÊNCIA</span>';
        }
        if (t === 'ENTRADA') {
            return '<span style="padding: 2px 8px; border-radius: 5px; font-size: 10px; font-weight: 700; background: rgba(16,185,129,0.15); color: #6ee7b7; border: 1px solid rgba(16,185,129,0.35);">ENTRADA</span>';
        }
        if (t === 'SAIDA') {
            return '<span style="padding: 2px 8px; border-radius: 5px; font-size: 10px; font-weight: 700; background: rgba(244,63,94,0.15); color: #fda4af; border: 1px solid rgba(244,63,94,0.35);">SAÍDA</span>';
        }
        return '<span style="padding: 2px 8px; border-radius: 5px; font-size: 10px; font-weight: 700; background: rgba(14,165,233,0.15); color: #7dd3fc; border: 1px solid rgba(14,165,233,0.35);">SINCRONIZAÇÃO</span>';
    }

    // ==================== ABA 4: HISTÓRICO COMPLETO ====================
    window.limparFiltrosHistoricoGruas = function() {
        const fGrua = document.getElementById('filtroHistGrua');
        const fTipo = document.getElementById('filtroHistTipo');
        const fIni = document.getElementById('filtroHistDataIni');
        const fFim = document.getElementById('filtroHistDataFim');
        if (fGrua) fGrua.value = '';
        if (fTipo) fTipo.value = 'TODOS';
        if (fIni) fIni.value = '';
        if (fFim) fFim.value = '';
        window.carregarHistoricoMovimentacoes();
    };

    window.carregarHistoricoMovimentacoes = async function() {
        const tbody = document.getElementById('tbodyHistoricoMovGruas');
        if (!tbody) return;

        tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 24px; color: #94a3b8;"><i class="fas fa-spinner fa-spin" style="margin-right: 6px;"></i> Carregando histórico...</td></tr>';

        try {
            const gruaTermo = String(document.getElementById('filtroHistGrua')?.value || '').trim().toUpperCase();
            const tipoFiltro = document.getElementById('filtroHistTipo')?.value || 'TODOS';
            const dtIni = document.getElementById('filtroHistDataIni')?.value || '';
            const dtFim = document.getElementById('filtroHistDataFim')?.value || '';

            let query = window.supabaseClient
                .from('historico_movimentacao_gruas')
                .select('*')
                .order('data_movimentacao', { ascending: false })
                .limit(200);

            query = aplicarFiltroLocal(query);

            if (gruaTermo) query = query.ilike('grua_codigo', `%${gruaTermo}%`);
            if (tipoFiltro !== 'TODOS') query = query.eq('tipo_movimentacao', tipoFiltro);
            if (dtIni) query = query.gte('data_movimentacao', `${dtIni}T00:00:00`);
            if (dtFim) query = query.lte('data_movimentacao', `${dtFim}T23:59:59`);

            const { data, error } = await query;
            if (error) {
                tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 28px; color: #fbbf24;">Execute o SQL da tabela <strong>historico_movimentacao_gruas</strong> no Supabase para habilitar o histórico.</td></tr>';
                return;
            }

            if (!data || data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 28px; color: #64748b; font-style: italic;">Nenhum registro encontrado para os filtros aplicados.</td></tr>';
                return;
            }

            tbody.innerHTML = data.map(r => `
                <tr>
                    <td style="font-family: monospace; white-space: nowrap;">${formatarDataHoraBR(r.data_movimentacao)}</td>
                    <td style="font-family: monospace; font-weight: 800; color: #fff; white-space: nowrap;">${escaparHtml(r.grua_codigo)}</td>
                    <td style="white-space: nowrap;">${gerarBadgeTipoMov(r.tipo_movimentacao)}</td>
                    <td style="color: #94a3b8;">${escaparHtml(r.frente_origem_nome || '—')}</td>
                    <td style="color: #6ee7b7; font-weight: 700;">${escaparHtml(r.frente_destino_nome || '—')}</td>
                    <td style="max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escaparHtml(r.motivo || '')}">${escaparHtml(r.motivo || '—')}</td>
                    <td style="color: #94a3b8; white-space: nowrap;">${escaparHtml(r.usuario_nome || 'Sistema')}</td>
                </tr>
            `).join('');
        } catch (err) {
            console.error('Erro ao carregar histórico de movimentações:', err);
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 24px; color: #f87171;">Erro ao consultar histórico.</td></tr>';
        }
    };

    // ==================== SINCRONIZAÇÃO AUTOMÁTICA (FRENTE PRÓPRIA) ====================
    window.sincronizarGruasFrentePropria = async function(idRow, nomeFrente) {
        if (!podeEditarGruas()) {
            notificarFrentes('Acesso negado: seu perfil não pode alterar frentes.', 'error');
            return;
        }

        try {
            const gruasAtivas = await buscarGruasAtivasDaFrota();
            if (gruasAtivas.length === 0) {
                notificarFrentes('Nenhuma grua ativa encontrada no cadastro da frota desta filial.', 'warning');
                return;
            }

            const { data, error } = await window.supabaseClient
                .from('config_gruas')
                .select('codigos')
                .eq('id', idRow)
                .single();
            if (error) throw error;

            const atuais = (data?.codigos || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean);
            const novasParaAdicionar = gruasAtivas.filter(g => !atuais.includes(g));
            const inativasParaRemover = atuais.filter(g => !gruasAtivas.includes(g));

            if (novasParaAdicionar.length === 0 && inativasParaRemover.length === 0) {
                notificarFrentes(`A frente "${nomeFrente}" já está 100% sincronizada com as ${gruasAtivas.length} gruas ativas!`, 'info');
                return;
            }

            const resumoHtml = `
                <div style="text-align:left; font-size:0.88rem; color:#cbd5e1; line-height:1.6;">
                    <p style="margin:0 0 8px 0;">Foram encontradas <strong style="color:#34d399;">${gruasAtivas.length} grua(s) ativa(s)</strong> no cadastro da frota desta filial:</p>
                    ${novasParaAdicionar.length > 0 ? `<div style="margin-bottom:6px; color:#34d399;"><strong>+ Adicionar (${novasParaAdicionar.length}):</strong> ${novasParaAdicionar.join(', ')}</div>` : ''}
                    ${inativasParaRemover.length > 0 ? `<div style="color:#f87171;"><strong>- Remover inativas/fora do cadastro (${inativasParaRemover.length}):</strong> ${inativasParaRemover.join(', ')}</div>` : ''}
                </div>
            `;

            const { isConfirmed } = await Swal.fire({
                title: `<span style="color:#34d399;">Sincronizar "${nomeFrente}"?</span>`,
                html: resumoHtml,
                icon: 'question',
                showCancelButton: true,
                confirmButtonColor: '#10b981',
                cancelButtonColor: '#334155',
                confirmButtonText: '<i class="fas fa-sync-alt mr-1"></i> Sincronizar Agora',
                cancelButtonText: 'Cancelar',
                background: '#1e293b',
                color: '#f8fafc'
            });

            if (!isConfirmed) return;

            const { error: updErr } = await window.supabaseClient
                .from('config_gruas')
                .update({ codigos: gruasAtivas.join(',') })
                .eq('id', idRow);
            if (updErr) throw updErr;

            for (const g of novasParaAdicionar) {
                await registrarHistoricoMovimentacao({
                    gruaCodigo: g,
                    tipo: 'SINCRONIZACAO',
                    frenteDestinoId: Number(idRow),
                    frenteDestinoNome: nomeFrente,
                    motivo: 'Adicionada via sincronização automática da frota'
                });
            }
            for (const g of inativasParaRemover) {
                await registrarHistoricoMovimentacao({
                    gruaCodigo: g,
                    tipo: 'SAIDA',
                    frenteOrigemId: Number(idRow),
                    frenteOrigemNome: nomeFrente,
                    motivo: 'Removida via sincronização automática (inativa/fora da frota)'
                });
            }

            notificarFrentes(`Frente "${nomeFrente}" sincronizada com ${gruasAtivas.length} grua(s) ativa(s)!`, 'success');
            window.carregarGruas();
            atualizarKpiMovimentacoes30d();
        } catch (err) {
            console.error('Erro ao sincronizar gruas:', err);
            notificarFrentes('Erro ao sincronizar gruas: ' + err.message, 'error');
        }
    };

    // ==================== CRUD DE FRENTES ====================
    window.editarFrente = async function(idRow, nomeAtual, ordemAtual, tipoAtual) {
        if (!podeEditarGruas()) {
            notificarFrentes('Acesso negado: seu perfil não pode editar frentes.', 'error');
            return;
        }

        const { value: formValues, isConfirmed } = await Swal.fire({
            title: '<span style="color: #38bdf8;">Editar Frente</span>',
            html: `
                <div style="display:flex; flex-direction:column; gap:12px; text-align:left;">
                    <div>
                        <label style="font-size:11px; color:#94a3b8; font-weight:700; text-transform:uppercase;">Ordem (Ex: C1)</label>
                        <input id="swal_edit_frente_ordem" type="text" maxlength="5" value="${ordemAtual || ''}" style="width:100%; margin-top:4px; background:#0f172a; border:1px solid #475569; border-radius:6px; padding:8px 10px; color:#f8fafc; text-transform:uppercase;">
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; font-weight:700; text-transform:uppercase;">Nome da Frente</label>
                        <input id="swal_edit_frente_nome" type="text" value="${nomeAtual || ''}" style="width:100%; margin-top:4px; background:#0f172a; border:1px solid #475569; border-radius:6px; padding:8px 10px; color:#f8fafc; text-transform:uppercase;">
                    </div>
                    <div>
                        <label style="font-size:11px; color:#94a3b8; font-weight:700; text-transform:uppercase;">Tipo</label>
                        <select id="swal_edit_frente_tipo" style="width:100%; margin-top:4px; background:#0f172a; border:1px solid #475569; border-radius:6px; padding:8px 10px; color:#f8fafc;">
                            <option value="Propria" ${tipoAtual === 'Propria' ? 'selected' : ''}>Própria</option>
                            <option value="Outros" ${tipoAtual !== 'Propria' ? 'selected' : ''}>Outros</option>
                        </select>
                    </div>
                </div>
            `,
            showCancelButton: true,
            confirmButtonText: '<i class="fas fa-save mr-1"></i> Salvar',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#0284c7',
            cancelButtonColor: '#334155',
            background: '#1e293b',
            color: '#f8fafc',
            preConfirm: () => {
                const nome = (document.getElementById('swal_edit_frente_nome')?.value || '').trim().toUpperCase();
                const ordem = (document.getElementById('swal_edit_frente_ordem')?.value || '').trim().toUpperCase();
                const tipo = document.getElementById('swal_edit_frente_tipo')?.value || 'Outros';
                if (!nome) {
                    Swal.showValidationMessage('O nome da frente é obrigatório.');
                    return false;
                }
                return { nome, ordem, tipo };
            }
        });

        if (!isConfirmed || !formValues) return;

        try {
            const payloadUpdate = {
                frente: formValues.nome,
                ordem: formValues.ordem,
                tipo_frente: formValues.tipo
            };

            if (formValues.tipo === 'Propria' && tipoAtual !== 'Propria') {
                const { data: atual } = await window.supabaseClient.from('config_gruas').select('codigos').eq('id', idRow).single();
                if (!atual || !atual.codigos || !atual.codigos.trim()) {
                    const gruasAtivas = await buscarGruasAtivasDaFrota();
                    if (gruasAtivas.length > 0) {
                        payloadUpdate.codigos = gruasAtivas.join(',');
                    }
                }
            }

            const { error } = await window.supabaseClient
                .from('config_gruas')
                .update(payloadUpdate)
                .eq('id', idRow);

            if (error) throw error;

            notificarFrentes(`Frente "${formValues.nome}" atualizada!`, 'success');
            window.carregarGruas();
            if (typeof window.carregarDropdownFrentes === 'function') window.carregarDropdownFrentes();
        } catch (err) {
            console.error("Erro ao editar frente:", err);
            notificarFrentes("Erro ao atualizar frente: " + err.message, 'error');
        }
    };

    window.alternarStatusFrente = async function(idRow, nomeFrente, ativoAtual) {
        if (!podeEditarGruas()) {
            notificarFrentes('Acesso negado: seu perfil não pode alterar status de frentes.', 'error');
            return;
        }

        const novoStatus = !ativoAtual;
        const acaoTexto = novoStatus ? 'reativar' : 'ocultar (inativar)';

        const { isConfirmed } = await Swal.fire({
            title: novoStatus ? 'Reativar Frente?' : 'Ocultar Frente?',
            text: `Deseja ${acaoTexto} a frente "${nomeFrente}"?`,
            icon: 'question',
            showCancelButton: true,
            confirmButtonColor: novoStatus ? '#10b981' : '#d97706',
            cancelButtonColor: '#334155',
            confirmButtonText: 'Confirmar',
            cancelButtonText: 'Cancelar',
            background: '#1e293b',
            color: '#f8fafc'
        });

        if (!isConfirmed) return;

        try {
            const { error } = await window.supabaseClient
                .from('config_gruas')
                .update({ ativo: novoStatus })
                .eq('id', idRow);

            if (error) throw error;

            notificarFrentes(`Frente "${nomeFrente}" ${novoStatus ? 'reativada' : 'ocultada'}.`, 'success');
            window.carregarGruas();
            if (typeof window.carregarDropdownFrentes === 'function') window.carregarDropdownFrentes();
        } catch (err) {
            console.error("Erro ao alterar status da frente:", err);
            notificarFrentes("Erro ao atualizar status: " + err.message, 'error');
        }
    };

    window.criarFrente = async function() {
        if (!podeEditarGruas()) {
            notificarFrentes('Acesso negado: seu perfil não pode criar frentes.', 'error');
            return;
        }

        const inputOrdem = document.getElementById('nova_frente_ordem');
        const inputNome = document.getElementById('nova_frente_nome');
        const selectTipo = document.getElementById('nova_frente_tipo');
        if (!inputNome || !selectTipo) return;

        const ordem = inputOrdem ? inputOrdem.value.trim().toUpperCase() : '';
        const nome = inputNome.value.trim().toUpperCase();
        const tipo = selectTipo.value;

        if (!nome) {
            notificarFrentes('Digite um nome para a frente.', 'warning');
            return;
        }

        try {
            let query = window.supabaseClient.from('config_gruas').select('*').eq('frente', nome);
            query = aplicarFiltroLocal(query);
            const { data, error: errBusca } = await query;
            if (errBusca) throw errBusca;

            if (data && data.length > 0) {
                notificarFrentes(`A frente "${nome}" já existe para esta filial!`, 'warning');
                return;
            }

            let codigosIniciais = '';
            let qtdPuxadas = 0;
            if (tipo === 'Propria') {
                const gruasAtivas = await buscarGruasAtivasDaFrota();
                codigosIniciais = gruasAtivas.join(',');
                qtdPuxadas = gruasAtivas.length;
            }

            const payload = {
                frente: nome,
                tipo_frente: tipo,
                ordem: ordem,
                codigos: codigosIniciais,
                ativo: true,
                filial_id: window.currentUser ? window.currentUser.filial_id : null
            };

            const { error: insErr } = await window.supabaseClient.from('config_gruas').insert([payload]);
            if (insErr) throw insErr;

            if (inputOrdem) inputOrdem.value = '';
            inputNome.value = '';

            const msg = (tipo === 'Propria' && qtdPuxadas > 0)
                ? `Frente "${nome}" criada com ${qtdPuxadas} grua(s) ativa(s) puxadas automaticamente!`
                : `Frente "${nome}" criada com sucesso!`;
            notificarFrentes(msg, 'success');

            window.carregarGruas();
            if (typeof window.carregarDropdownFrentes === 'function') window.carregarDropdownFrentes();
        } catch (err) {
            console.error("Erro ao criar frente:", err);
            notificarFrentes("Erro ao salvar no banco: " + err.message, 'error');
        }
    };

    window.deletarFrente = async function(idRow, nomeFrente) {
        if (!podeExcluirGruas()) {
            notificarFrentes('Acesso negado: seu perfil não pode excluir frentes.', 'error');
            return;
        }

        const { isConfirmed } = await Swal.fire({
            title: 'Excluir Frente Inteira?',
            text: `Deseja realmente excluir "${nomeFrente}" e todas as suas gruas?`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            confirmButtonText: '<i class="fas fa-trash mr-1"></i> Sim, Excluir',
            cancelButtonText: 'Cancelar',
            background: '#1e293b',
            color: '#f8fafc'
        });

        if (!isConfirmed) return;

        try {
            const { error } = await window.supabaseClient.from('config_gruas').delete().eq('id', idRow);
            if (error) throw error;
            notificarFrentes(`Frente "${nomeFrente}" excluída.`, 'success');
            window.carregarGruas();
            if (typeof window.carregarDropdownFrentes === 'function') window.carregarDropdownFrentes();
        } catch (err) {
            console.error("Erro ao deletar frente:", err);
            notificarFrentes("Erro ao excluir: " + err.message, 'error');
        }
    };

    window.adicionarGruaNaFrente = async function(idRow, inputId) {
        if (!podeEditarGruas()) {
            notificarFrentes('Acesso negado: seu perfil não pode adicionar gruas.', 'error');
            return;
        }

        const input = document.getElementById(inputId);
        if (!input) return;

        const codigo = input.value.trim().toUpperCase();
        if (!codigo) {
            notificarFrentes('Selecione ou digite uma grua para adicionar.', 'warning');
            return;
        }

        try {
            input.disabled = true;

            const { data, error } = await window.supabaseClient.from('config_gruas').select('*').eq('id', idRow).single();
            if (error) throw error;

            let listaCodigos = data.codigos ? data.codigos.split(',').map(c => c.trim().toUpperCase()).filter(Boolean) : [];

            if (listaCodigos.includes(codigo)) {
                notificarFrentes('Esta grua já está cadastrada nesta frente!', 'warning');
                input.disabled = false;
                return;
            }

            listaCodigos.push(codigo);
            const { error: updErr } = await window.supabaseClient
                .from('config_gruas')
                .update({ codigos: listaCodigos.join(',') })
                .eq('id', idRow);

            if (updErr) throw updErr;

            await registrarHistoricoMovimentacao({
                gruaCodigo: codigo,
                tipo: 'ENTRADA',
                frenteDestinoId: Number(idRow),
                frenteDestinoNome: data.frente,
                motivo: `Alocada diretamente na frente ${data.frente}`
            });

            input.value = '';
            input.disabled = false;
            notificarFrentes(`Grua ${codigo} adicionada!`, 'success');
            window.carregarGruas();
            atualizarKpiMovimentacoes30d();
        } catch (err) {
            input.disabled = false;
            console.error("Erro ao adicionar grua:", err);
            notificarFrentes("Erro ao salvar grua: " + err.message, 'error');
        }
    };

    window.removerGruaDaFrente = async function(idRow, codigo, nomeFrente) {
        if (!podeEditarGruas()) {
            notificarFrentes('Acesso negado: seu perfil não pode remover gruas.', 'error');
            return;
        }

        const { value: motivo, isConfirmed } = await Swal.fire({
            title: 'Remover Grua da Frente?',
            html: `<p style="font-size:0.88rem; color:#cbd5e1; margin-bottom:10px;">Deseja remover a grua <strong>${codigo}</strong> da frente <strong>${nomeFrente}</strong>?</p>`,
            input: 'text',
            inputPlaceholder: 'Motivo da remoção (opcional)...',
            icon: 'question',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            confirmButtonText: 'Remover',
            cancelButtonText: 'Cancelar',
            background: '#1e293b',
            color: '#f8fafc'
        });

        if (!isConfirmed) return;

        try {
            const { data, error } = await window.supabaseClient.from('config_gruas').select('*').eq('id', idRow).single();
            if (error) throw error;

            let listaCodigos = data.codigos ? data.codigos.split(',').map(c => c.trim().toUpperCase()).filter(Boolean) : [];
            listaCodigos = listaCodigos.filter(c => c !== codigo.toUpperCase());

            const { error: updErr } = await window.supabaseClient
                .from('config_gruas')
                .update({ codigos: listaCodigos.join(',') })
                .eq('id', idRow);

            if (updErr) throw updErr;

            await registrarHistoricoMovimentacao({
                gruaCodigo: codigo,
                tipo: 'SAIDA',
                frenteOrigemId: Number(idRow),
                frenteOrigemNome: nomeFrente,
                motivo: motivo || `Removida da frente ${nomeFrente}`
            });

            notificarFrentes(`Grua ${codigo} removida.`, 'success');
            window.carregarGruas();
            atualizarKpiMovimentacoes30d();
        } catch (err) {
            console.error("Erro ao remover grua:", err);
            notificarFrentes("Erro ao remover grua: " + err.message, 'error');
        }
    };
})();