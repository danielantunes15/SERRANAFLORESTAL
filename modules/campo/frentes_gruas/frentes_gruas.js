// ==========================================
// modules/campo/frentes_gruas/frentes_gruas.js
// GERENCIAMENTO DINÂMICO DE FRENTES E GRUAS (MÓDULO CAMPO)
// Integrado com config_gruas e frotas_documentos
// ==========================================

(function() {
    window._mostrarFrentesOcultas = false;
    let cacheGruasAtivasFrota = [];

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

    // ==================== INICIALIZADOR DA TELA (MÓDULO CAMPO) ====================
    window.initCampoFrentesGruas = async function() {
        const allowEdit = podeEditarGruas();

        const badgeLeitura = document.getElementById('badgeModoLeituraFrentes');
        if (badgeLeitura) badgeLeitura.classList.toggle('hidden', allowEdit);

        const formNovaFrente = document.getElementById('formNovaFrenteTorre');
        if (formNovaFrente) formNovaFrente.style.display = allowEdit ? '' : 'none';

        await window.carregarGruas();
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

    window.toggleMostrarFrentesOcultas = function() {
        window._mostrarFrentesOcultas = !window._mostrarFrentesOcultas;
        window.carregarGruas();
    };

    window.carregarGruas = async function() {
        const container = document.getElementById('container_frentes_dinamico');
        if (!container) return;

        container.innerHTML = '<div class="col-span-full text-center py-8"><div class="w-8 h-8 border-4 border-sky-400 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div><span class="text-xs text-slate-500">Buscando frentes e gruas ativas...</span></div>';

        try {
            let query = window.supabaseClient.from('config_gruas').select('*').order('frente', { ascending: true });
            query = aplicarFiltroLocal(query);

            const [resFrentes, gruasAtivas] = await Promise.all([
                query,
                buscarGruasAtivasDaFrota()
            ]);

            if (resFrentes.error) throw resFrentes.error;
            const data = resFrentes.data || [];

            const containerFreshen = document.getElementById('container_frentes_dinamico');
            if (!containerFreshen) return;

            containerFreshen.innerHTML = '';

            const allowEdit = podeEditarGruas();
            const allowDelete = podeExcluirGruas();

            if (data.length > 0) {
                const frentesAtivas = data.filter(item => item.ativo !== false);
                const frentesInativas = data.filter(item => item.ativo === false);
                const listaExibir = window._mostrarFrentesOcultas
                    ? [...frentesAtivas, ...frentesInativas]
                    : frentesAtivas;

                const btnOcultasHtml = frentesInativas.length > 0
                    ? `<button onclick="window.toggleMostrarFrentesOcultas()" class="${window._mostrarFrentesOcultas
                        ? 'bg-amber-600/20 text-amber-300 border-amber-500/40 hover:bg-amber-600/30'
                        : 'bg-slate-800 text-slate-300 border-slate-600 hover:bg-slate-700 hover:text-white'} border text-xs font-bold px-3 py-1.5 rounded-lg transition-colors">
                            ${window._mostrarFrentesOcultas
                                ? `<i class="fas fa-eye-slash mr-1.5"></i> Ocultar Inativas (${frentesInativas.length})`
                                : `<i class="fas fa-eye mr-1.5"></i> Mostrar Inativas (${frentesInativas.length})`}
                       </button>`
                    : '';

                containerFreshen.insertAdjacentHTML('beforeend', `
                    <div class="col-span-full flex flex-wrap justify-between items-center gap-2 bg-slate-800/40 border border-slate-700/60 rounded-xl px-4 py-2.5">
                        <div class="flex flex-wrap items-center gap-3 text-xs text-slate-400 font-medium">
                            <span>Exibindo <strong class="text-white">${frentesAtivas.length}</strong> frente(s) ativa(s)${frentesInativas.length > 0 ? ` • <span class="text-amber-400 font-semibold">${frentesInativas.length} oculta(s)</span>` : ''}</span>
                            <span class="text-slate-600">|</span>
                            <span title="Gruas ativas cadastradas em Cadastros e Documentos (CRLV)">
                                <i class="fas fa-truck-loading text-emerald-400 mr-1"></i>
                                <strong class="text-emerald-300">${gruasAtivas.length}</strong> grua(s) ativa(s) na frota
                            </span>
                        </div>
                        ${btnOcultasHtml}
                    </div>
                `);

                if (listaExibir.length === 0) {
                    containerFreshen.insertAdjacentHTML('beforeend', `
                        <div class="col-span-full text-center py-6 text-slate-500 italic text-sm">
                            Todas as frentes estão ocultas no momento. Clique em "Mostrar Inativas" acima para visualizar ou reativar.
                        </div>
                    `);
                    return;
                }

                listaExibir.forEach(item => {
                    const id = item.id;
                    const nomeFrente = String(item.frente || '').toUpperCase();
                    const nomeEsc = nomeFrente.replace(/'/g, "\\'");
                    const tipoFrente = item.tipo_frente || 'Outros';
                    const ordemFrente = item.ordem ? item.ordem.toUpperCase() : '';
                    const ordemEsc = ordemFrente.replace(/'/g, "\\'");
                    const isAtiva = item.ativo !== false;
                    const codigosArr = (item.codigos || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean);

                    const isPropria = tipoFrente === 'Propria';
                    const cardBorder = !isAtiva
                        ? 'border-slate-600/60 opacity-70'
                        : (isPropria ? 'border-emerald-700/50' : 'border-indigo-700/50');
                    const headerText = !isAtiva
                        ? 'text-slate-400'
                        : (isPropria ? 'text-emerald-400' : 'text-indigo-400');
                    const icon = isPropria ? 'fa-star' : 'fa-leaf';
                    const badgeColor = !isAtiva
                        ? 'bg-slate-700/40 text-slate-400 border-slate-600/50'
                        : (isPropria ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30');
                    const btnColor = isPropria ? 'bg-emerald-600 hover:bg-emerald-500 focus:border-emerald-500' : 'bg-indigo-600 hover:bg-indigo-500 focus:border-indigo-500';

                    const ordemBadge = ordemFrente ? `<span class="absolute top-3 left-3 bg-slate-900 ${headerText} font-bold px-2 py-0.5 rounded text-[10px] border ${cardBorder} shadow-lg">${ordemFrente}</span>` : '';
                    const statusBadge = !isAtiva
                        ? `<span class="inline-block ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">OCULTA</span>`
                        : '';

                    const btnSyncHtml = (allowEdit && isPropria)
                        ? `<button onclick="window.sincronizarGruasFrentePropria('${id}', '${nomeEsc}')" class="text-emerald-400 hover:text-emerald-300 transition-colors text-xs" title="Sincronizar automaticamente com as gruas ativas da frota">
                               <i class="fas fa-sync-alt"></i>
                           </button>`
                        : '';

                    const btnEditarHtml = allowEdit
                        ? `<button onclick="window.editarFrente('${id}', '${nomeEsc}', '${ordemEsc}', '${tipoFrente}')" class="text-slate-400 hover:text-sky-400 transition-colors text-xs" title="Editar Frente (Nome, Ordem e Tipo)">
                               <i class="fas fa-pen"></i>
                           </button>`
                        : '';

                    const btnOcultarHtml = allowEdit
                        ? (isAtiva
                            ? `<button onclick="window.alternarStatusFrente('${id}', '${nomeEsc}', true)" class="text-slate-400 hover:text-amber-400 transition-colors text-xs" title="Ocultar Frente (Inativar)">
                                   <i class="fas fa-eye-slash"></i>
                               </button>`
                            : `<button onclick="window.alternarStatusFrente('${id}', '${nomeEsc}', false)" class="text-emerald-400 hover:text-emerald-300 transition-colors text-xs" title="Reativar Frente">
                                   <i class="fas fa-eye"></i>
                               </button>`)
                        : '';

                    const btnExcluirHtml = allowDelete
                        ? `<button onclick="window.deletarFrente('${id}', '${nomeEsc}')" class="text-slate-500 hover:text-rose-400 transition-colors text-xs" title="Excluir Frente Inteira">
                               <i class="fas fa-trash"></i>
                           </button>`
                        : '';

                    let chipsHtml = codigosArr.map(c => `
                        <div class="${badgeColor} px-2.5 py-1 rounded-lg text-xs font-mono flex items-center gap-1.5 mt-1 mb-1">
                            <span>${c}</span>
                            ${allowEdit ? `
                                <button onclick="window.removerGruaDaFrente('${id}', '${c}', '${nomeEsc}')" class="hover:text-rose-400 transition-colors ml-1 focus:outline-none" title="Remover Grua">
                                    <i class="fas fa-times text-[10px]"></i>
                                </button>` : ''}
                        </div>
                    `).join('');

                    if (chipsHtml === '') {
                        chipsHtml = `<span class="text-[10px] text-slate-500 italic w-full text-center my-2">Nenhuma grua nesta frente</span>`;
                    }

                    // Campo de adição: <select> limpo para frentes Próprias | <input> livre para Outros
                    let inputGruaHtml = '';
                    if (allowEdit) {
                        if (isPropria) {
                            const disponiveis = gruasAtivas.filter(g => !codigosArr.includes(g));
                            const temDisponiveis = disponiveis.length > 0;
                            const placeholderOpt = gruasAtivas.length === 0
                                ? 'Nenhuma grua ativa na frota'
                                : (temDisponiveis ? 'Selecionar grua ativa...' : 'Todas as gruas já vinculadas');

                            const optionsHtml = `<option value="">${placeholderOpt}</option>` +
                                disponiveis.map(g => `<option value="${g}">${g}</option>`).join('');

                            inputGruaHtml = `
                                <div class="flex mt-auto shadow-lg rounded-lg">
                                    <select id="input_grua_${id}" ${!temDisponiveis ? 'disabled' : ''} class="w-full bg-slate-950 border border-slate-600 rounded-l-lg px-3 py-2 text-white outline-none text-xs font-mono uppercase cursor-pointer focus:border-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed">
                                        ${optionsHtml}
                                    </select>
                                    <button onclick="window.adicionarGruaNaFrente('${id}', 'input_grua_${id}')" ${!temDisponiveis ? 'disabled' : ''} class="${btnColor} text-white px-3 py-2 rounded-r-lg font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed" title="Adicionar Grua Selecionada">
                                        <i class="fas fa-plus"></i>
                                    </button>
                                </div>`;
                        } else {
                            inputGruaHtml = `
                                <div class="flex mt-auto shadow-lg rounded-lg">
                                    <input type="text" id="input_grua_${id}" placeholder="Nova Grua" class="w-full bg-slate-950 border border-slate-600 rounded-l-lg px-3 py-2 text-white outline-none text-xs font-mono uppercase focus:border-indigo-500" onkeypress="if(event.key==='Enter') window.adicionarGruaNaFrente('${id}', 'input_grua_${id}')">
                                    <button onclick="window.adicionarGruaNaFrente('${id}', 'input_grua_${id}')" class="${btnColor} text-white px-3 py-2 rounded-r-lg font-bold transition-colors" title="Adicionar Grua">
                                        <i class="fas fa-plus"></i>
                                    </button>
                                </div>`;
                        }
                    }

                    const cardHtml = `
                        <div class="bg-slate-800/60 border ${cardBorder} rounded-xl p-5 flex flex-col h-full shadow-inner relative group animate-fade-in pt-8">
                            ${ordemBadge}
                            <div class="absolute top-3 right-3 flex items-center gap-2.5">
                                ${btnSyncHtml}
                                ${btnEditarHtml}
                                ${btnOcultarHtml}
                                ${btnExcluirHtml}
                            </div>

                            <h4 class="${headerText} font-extrabold uppercase text-xs mb-1 text-center tracking-widest mt-1">
                                <i class="fas ${icon} mr-1"></i> ${nomeFrente} ${statusBadge}
                            </h4>
                            <div class="text-[9px] text-slate-400 text-center border-b border-slate-700/50 pb-3 mb-4 uppercase tracking-widest">
                                ${tipoFrente}${isPropria ? ' • Frota Própria' : ''}
                            </div>

                            <div class="flex flex-wrap gap-2 mb-6 flex-1 content-start">
                                ${chipsHtml}
                            </div>

                            ${inputGruaHtml}
                        </div>
                    `;
                    containerFreshen.insertAdjacentHTML('beforeend', cardHtml);
                });
            } else {
                containerFreshen.innerHTML = `<div class="col-span-full text-center py-6 text-slate-500 italic text-sm">Nenhuma frente cadastrada ainda. Utilize o formulário acima para criar a primeira.</div>`;
            }
        } catch (err) {
            console.error("Erro ao carregar frentes:", err);
            if (container) container.innerHTML = `<div class="col-span-full text-center py-6 text-rose-400 text-sm">Erro ao carregar frentes do banco de dados.</div>`;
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

            notificarFrentes(`Frente "${nomeFrente}" sincronizada com ${gruasAtivas.length} grua(s) ativa(s)!`, 'success');
            window.carregarGruas();
        } catch (err) {
            console.error('Erro ao sincronizar gruas:', err);
            notificarFrentes('Erro ao sincronizar gruas: ' + err.message, 'error');
        }
    };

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

            input.value = '';
            input.disabled = false;
            notificarFrentes(`Grua ${codigo} adicionada!`, 'success');
            window.carregarGruas();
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

        const { isConfirmed } = await Swal.fire({
            title: 'Remover Grua?',
            text: `Deseja remover a grua ${codigo} da frente ${nomeFrente}?`,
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

            notificarFrentes(`Grua ${codigo} removida.`, 'success');
            window.carregarGruas();
        } catch (err) {
            console.error("Erro ao remover grua:", err);
            notificarFrentes("Erro ao remover grua: " + err.message, 'error');
        }
    };
})();