// ==================== modules/suprimentos/ordens_compra/ordens_compra_workflow.js ====================
// Controle Modular dos 4 Níveis Hierárquicos + Assinatura Digital em Ordens de Compra
// Níveis: Operacional (Solicitante) -> Supervisor -> Coordenador (opcional por filial) -> Gerente (Aprovação + PIN)

(function () {
    const MODULO_OC = 'suprimentos_ordens';
    const DOC_TIPO_OC = 'ORDEM_COMPRA';

    let __cacheAlcadaFilialAtual = {
        filial_id: undefined,
        filial_tem_coordenador: false,
        supervisores: [],
        coordenadores: [],
        gerentes: []
    };

    function esc(str) {
        return typeof escaparHtmlOc === 'function'
            ? escaparHtmlOc(str)
            : String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function moeda(v) {
        return typeof formatarMoedaOc === 'function'
            ? formatarMoedaOc(v)
            : Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }

    function fmtDataHora(iso) {
        if (!iso) return '—';
        try {
            return new Date(iso).toLocaleString('pt-BR', {
                day: '2-digit', month: '2-digit', year: 'numeric',
                hour: '2-digit', minute: '2-digit'
            });
        } catch (e) { return String(iso); }
    }

    function getClient() {
        return typeof getSupabaseOc === 'function' ? getSupabaseOc() : window.supabaseClient;
    }

    function notificar(msg, tipo = 'info') {
        if (typeof notificarOc === 'function') notificarOc(msg, tipo);
        else if (typeof window.mostrarToast === 'function') window.mostrarToast(msg, tipo);
        else alert(msg);
    }

    // ==================== CLASSIFICAÇÃO DOS 4 NÍVEIS HIERÁRQUICOS ====================
    window.obterNivelCargoUsuario = function (user = null) {
        const u = user || window.currentUser || null;
        if (!u) return 'OPERACIONAL';
        if (u.role === 'SuperAdmin' || u.role === 'Admin') return 'ADMIN';

        const texto = `${u.cargo_nome || ''} ${u.role || ''} ${u.cargo_nivel_hierarquico || ''}`
            .toUpperCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');

        if (/(GERENTE|DIRETOR|SUPERINTENDENTE|GERENCIA|DIRETORIA)/.test(texto)) return 'GERENTE';
        if (/(COORDENADOR|COORDENACAO)/.test(texto)) return 'COORDENADOR';
        if (/(SUPERVISOR|ENCARREGADO|SUPERVISAO|LIDER)/.test(texto)) return 'SUPERVISOR';
        return 'OPERACIONAL';
    };

    window.obterNiveisOc = function () {
        const u = window.currentUser || null;
        const isSuper = !!(u && u.role === 'SuperAdmin');
        const isAdmin = !!(u && (u.role === 'SuperAdmin' || u.role === 'Admin' || u.filial_base_id === null || u.is_global_session === true));
        const nivelCargo = window.obterNivelCargoUsuario(u);

        const check = (acao, fallback) => {
            if (isSuper || isAdmin) return true;
            if (typeof window.podeExecutar === 'function') {
                return window.podeExecutar(MODULO_OC, acao);
            }
            return fallback;
        };

        const ver = check('ver', true);
        const criar = check('criar', true);
        const editar = check('editar', true);
        const excluir = check('excluir', false);
        const aprovarMatriz = check('aprovar', false);
        const assinarMatriz = check('assinar', false);

        const isGerenteNivel = isAdmin || nivelCargo === 'GERENTE';
        const isCoordenadorNivel = isGerenteNivel || nivelCargo === 'COORDENADOR';
        const isSupervisorNivel = isCoordenadorNivel || nivelCargo === 'SUPERVISOR';

        const assinarSolicitante = ver && (criar || assinarMatriz);
        const assinarSupervisor = ver && (isSupervisorNivel || aprovarMatriz || assinarMatriz);
        const assinarCoordenador = ver && (isCoordenadorNivel || aprovarMatriz || assinarMatriz);
        const aprovar = ver && (isGerenteNivel || aprovarMatriz);
        const assinarGerente = ver && (assinarMatriz || isGerenteNivel);

        return {
            ver,
            criar,
            editar,
            excluir,
            aprovar,
            assinarSolicitante,
            assinarSupervisor,
            assinarCoordenador,
            assinarGerente,
            nivelCargo,
            isAdmin,
            isSuper
        };
    };

    window.obterNomeSolicitanteLogadoOc = function () {
        const u = window.currentUser || null;
        if (!u) return '';
        return String(u.nome_completo || u.nome || u.username || '').trim();
    };

    window.ordemUsaCoordenadorOc = function (oc, assinaturas = []) {
        if (!oc) return false;
        const temAssinCoord = (assinaturas || []).some(a => !a.revogada && a.papel_assinante === 'COORDENADOR');
        return Boolean(
            oc.exige_coordenador
            || oc.coordenador_assinado_em
            || oc.coordenador_assinatura_cod
            || oc.coordenador_destino_id
            || oc.status === 'Aguardando Coordenador'
            || temAssinCoord
        );
    };

    // ==================== PAYLOAD OFICIAL DETERMINÍSTICO (SHA-256) ====================
    window.montarPayloadOficialOc = function (oc) {
        const itensNorm = (Array.isArray(oc.itens) ? oc.itens : []).map(it => ({
            descricao: String(it.descricao || '').trim(),
            unidade: String(it.unidade || 'UN').trim(),
            quantidade: Number(it.quantidade || 0),
            valor_unitario: Number(it.valor_unitario || 0),
            subtotal: Number(it.subtotal || 0)
        }));

        return {
            documento_tipo: DOC_TIPO_OC,
            id: Number(oc.id),
            numero_ordem: String(oc.numero_ordem || '').trim(),
            tipo_ordem: String(oc.tipo_ordem || '').trim(),
            parceiro_nome: String(oc.parceiro_nome || '').trim(),
            parceiro_cpf_cnpj: String(oc.parceiro_cpf_cnpj || '').trim(),
            solicitante: String(oc.solicitante || oc.criado_por || '').trim(),
            data_emissao: String(oc.data_emissao || '').slice(0, 10),
            centro_custo: String(oc.centro_custo || '').trim(),
            placa_equipamento: String(oc.placa_equipamento || '').trim(),
            numero_os: String(oc.numero_os || '').trim(),
            itens: itensNorm,
            subtotal: Number(oc.subtotal || 0),
            desconto: Number(oc.desconto || 0),
            frete_despesas: Number(oc.frete_despesas || 0),
            valor_total: Number(oc.valor_total || 0),
            forma_pagamento: String(oc.forma_pagamento || '').trim(),
            condicao_pagamento: String(oc.condicao_pagamento || '').trim(),
            observacoes: String(oc.observacoes || '').trim()
        };
    };

    window.montarResumoOc = function (oc) {
        return {
            'Nº Ordem': oc.numero_ordem || `#${oc.id}`,
            'Tipo': oc.tipo_ordem || 'Ordem de Compra',
            'Fornecedor / Cliente': oc.parceiro_nome || '—',
            'Solicitante': oc.solicitante || oc.criado_por || '—',
            'Valor Total': moeda(oc.valor_total)
        };
    };

    // ==================== ALÇADA DA FILIAL (SUPERVISOR / COORDENADOR / GERENTE) ====================
    window.carregarAlcadaOc = async function (selecionados = {}) {
        const selSup = document.getElementById('ocSupervisorDestino');
        const selCoord = document.getElementById('ocCoordenadorDestino');
        const selGer = document.getElementById('ocGerenteDestino');
        const boxCoord = document.getElementById('ocCampoCoordenadorWrap');
        const hiddenExigeCoord = document.getElementById('ocExigeCoordenador');
        const avisoFluxo = document.getElementById('ocResumoFluxoModal');

        const client = getClient();
        if (!client) return __cacheAlcadaFilialAtual;

        const filialAtual = (window.currentUser && window.currentUser.filial_id !== null && window.currentUser.filial_id !== undefined)
            ? parseInt(window.currentUser.filial_id, 10)
            : null;

        if (selSup) selSup.innerHTML = '<option value="">Carregando supervisores...</option>';
        if (selCoord) selCoord.innerHTML = '<option value="">Carregando coordenadores...</option>';
        if (selGer) selGer.innerHTML = '<option value="">Carregando gerentes...</option>';

        try {
            const { data, error } = await client.rpc('sgc_listar_alcada_oc', {
                p_modulo_id: MODULO_OC,
                p_filial_id: isNaN(filialAtual) ? null : filialAtual
            });

            if (error) throw error;

            const supervisores = (data && data.ok && Array.isArray(data.supervisores)) ? data.supervisores : [];
            const coordenadores = (data && data.ok && Array.isArray(data.coordenadores)) ? data.coordenadores : [];
            const gerentes = (data && data.ok && Array.isArray(data.gerentes)) ? data.gerentes : [];
            const filialTemCoord = Boolean(data && data.filial_tem_coordenador);

            __cacheAlcadaFilialAtual = {
                filial_id: filialAtual,
                filial_tem_coordenador: filialTemCoord,
                supervisores,
                coordenadores,
                gerentes
            };

            const preencher = (sel, lista, placeholder, valSel) => {
                if (!sel) return;
                let html = `<option value="">${placeholder}</option>`;
                lista.forEach(item => {
                    const pinTag = item.possui_pin ? '' : ' [PIN pendente]';
                    const selected = valSel && String(valSel) === String(item.id) ? 'selected' : '';
                    html += `<option value="${item.id}" data-nome="${esc(item.nome_completo)}" ${selected}>${esc(item.nome_completo)} — ${esc(item.cargo_nome)}${pinTag}</option>`;
                });
                sel.innerHTML = html;
            };

            preencher(selSup, supervisores, 'Qualquer Supervisor da Filial', selecionados.supervisorId || '');
            preencher(selGer, gerentes, 'Qualquer Gerente / Aprovador', selecionados.gerenteId || '');

            const usarCoord = selecionados.exigeCoordenador !== undefined
                ? Boolean(selecionados.exigeCoordenador)
                : filialTemCoord;

            if (filialTemCoord || usarCoord) {
                if (boxCoord) boxCoord.style.display = 'block';
                if (selCoord) {
                    let htmlCoord = '<option value="__QUALQUER__">Qualquer Coordenador da Filial</option>';
                    htmlCoord += '<option value="__SEM_COORD__">Não exigir Coordenador (Supervisor → Gerente)</option>';
                    coordenadores.forEach(item => {
                        const pinTag = item.possui_pin ? '' : ' [PIN pendente]';
                        const selected = selecionados.coordenadorId && String(selecionados.coordenadorId) === String(item.id) ? 'selected' : '';
                        htmlCoord += `<option value="${item.id}" data-nome="${esc(item.nome_completo)}" ${selected}>${esc(item.nome_completo)} — ${esc(item.cargo_nome)}${pinTag}</option>`;
                    });
                    selCoord.innerHTML = htmlCoord;
                    if (!usarCoord) selCoord.value = '__SEM_COORD__';
                    else if (selecionados.coordenadorId) selCoord.value = String(selecionados.coordenadorId);
                    else selCoord.value = '__QUALQUER__';
                }
                if (hiddenExigeCoord) hiddenExigeCoord.value = usarCoord ? '1' : '0';
            } else {
                // Filial não possui Coordenador: oculta o campo e segue direto Supervisor -> Gerente
                if (boxCoord) boxCoord.style.display = 'none';
                if (selCoord) selCoord.innerHTML = '<option value="__SEM_COORD__" selected>Sem Coordenador na filial</option>';
                if (hiddenExigeCoord) hiddenExigeCoord.value = '0';
            }

            window.atualizarResumoFluxoModalOc();
            return __cacheAlcadaFilialAtual;
        } catch (e) {
            console.warn('[OC Workflow] Aviso ao carregar alçadas:', e.message || e);
            if (selSup) selSup.innerHTML = '<option value="">Qualquer Supervisor da Filial</option>';
            if (selGer) selGer.innerHTML = '<option value="">Qualquer Gerente / Aprovador</option>';
            if (boxCoord) boxCoord.style.display = 'none';
            if (hiddenExigeCoord) hiddenExigeCoord.value = '0';
            if (avisoFluxo) {
                avisoFluxo.innerHTML = '<i class="fas fa-shield-alt" style="color:#c084fc; margin-right:5px;"></i><strong>Fluxo:</strong> Solicitante → Supervisor → Gerente (Aprovação + PIN).';
            }
            return __cacheAlcadaFilialAtual;
        }
    };

    window.atualizarResumoFluxoModalOc = function () {
        const selCoord = document.getElementById('ocCoordenadorDestino');
        const hiddenExigeCoord = document.getElementById('ocExigeCoordenador');
        const avisoFluxo = document.getElementById('ocResumoFluxoModal');
        const boxCoord = document.getElementById('ocCampoCoordenadorWrap');

        const coordVisivel = boxCoord && boxCoord.style.display !== 'none';
        const exigeCoord = Boolean(coordVisivel && selCoord && selCoord.value !== '__SEM_COORD__');
        if (hiddenExigeCoord) hiddenExigeCoord.value = exigeCoord ? '1' : '0';

        if (!avisoFluxo) return;
        if (exigeCoord) {
            avisoFluxo.innerHTML = '<i class="fas fa-shield-alt" style="color:#c084fc; margin-right:5px;"></i><strong>Fluxo (4 Níveis):</strong> 1º Solicitante (PIN) → 2º Supervisor (PIN) → 3º Coordenador (PIN) → 4º Gerente (Aprovação + PIN).';
        } else {
            const notaFilial = !__cacheAlcadaFilialAtual.filial_tem_coordenador
                ? ' <span style="color:#64748b;">(Filial sem Coordenador cadastrado)</span>'
                : '';
            avisoFluxo.innerHTML = `<i class="fas fa-shield-alt" style="color:#c084fc; margin-right:5px;"></i><strong>Fluxo da Filial:</strong> 1º Solicitante (PIN) → 2º Supervisor (PIN) → 3º Gerente (Aprovação + PIN).${notaFilial}`;
        }
    };

    // ==================== SELOS DE ASSINATURA NA TABELA ====================
    window.renderizarSeloAssinaturasTabelaOc = function (oc) {
        const temCoord = window.ordemUsaCoordenadorOc(oc);
        const solicOk = Boolean(oc.solicitante_assinado_em || oc.solicitante_assinatura_cod);
        const supOk = Boolean(oc.supervisor_assinado_em || oc.supervisor_assinatura_cod);
        const coordOk = Boolean(oc.coordenador_assinado_em || oc.coordenador_assinatura_cod);
        const gerAssinOk = Boolean(oc.gerente_assinado_em || oc.gerente_assinatura_cod);

        const chip = (ok, pend, txt, title) => {
            let bg = 'rgba(148,163,184,0.12)', cor = '#64748b', bd = 'rgba(148,163,184,0.25)', ic = 'fa-clock';
            if (ok) { bg = 'rgba(16,185,129,0.14)'; cor = '#34d399'; bd = 'rgba(16,185,129,0.35)'; ic = 'fa-check'; }
            else if (pend) { bg = 'rgba(168,85,247,0.16)'; cor = '#c084fc'; bd = 'rgba(168,85,247,0.4)'; ic = 'fa-signature'; }
            return `<span title="${esc(title)}" style="display:inline-flex; align-items:center; gap:3px; padding:1px 6px; border-radius:4px; font-size:9.5px; font-weight:700; background:${bg}; color:${cor}; border:1px solid ${bd};"><i class="fas ${ic}" style="font-size:8.5px;"></i> ${txt}</span>`;
        };

        return `
            <div style="display:flex; justify-content:center; gap:4px; margin-top:4px; flex-wrap:wrap;">
                ${chip(solicOk, oc.status === 'Rascunho' || oc.status === 'Reprovada', 'Solic.', solicOk ? `Solicitante assinou (${oc.solicitante_assinatura_cod || 'OK'})` : 'Aguardando assinatura do solicitante')}
                ${chip(supOk, oc.status === 'Aguardando Supervisor', 'Sup.', supOk ? `Supervisor assinou (${oc.supervisor_assinatura_cod || 'OK'})` : 'Aguardando confirmação/assinatura do Supervisor')}
                ${temCoord ? chip(coordOk, oc.status === 'Aguardando Coordenador', 'Coord.', coordOk ? `Coordenador assinou (${oc.coordenador_assinatura_cod || 'OK'})` : 'Aguardando confirmação/assinatura do Coordenador') : ''}
                ${chip(gerAssinOk, oc.status === 'Aguardando Assinatura' || oc.status === 'Aguardando Aprovação', 'Ger.', gerAssinOk ? `Gerente assinou (${oc.gerente_assinatura_cod || 'OK'})` : (oc.status === 'Aguardando Assinatura' ? 'Aprovada — aguardando assinatura PIN do Gerente' : 'Aguardando aprovação do Gerente'))}
            </div>`;
    };

    // ==================== PAINEL STEPPER & AÇÕES NA FICHA ====================
    window.renderizarPainelWorkflowOc = function (oc, assinaturas = []) {
        const niveis = window.obterNiveisOc();
        const u = window.currentUser || {};

        const listaAtivas = (assinaturas || []).filter(a => !a.revogada);
        const assSolic = [...listaAtivas].reverse().find(a => a.papel_assinante === 'SOLICITANTE') || null;
        const assSup = [...listaAtivas].reverse().find(a => a.papel_assinante === 'SUPERVISOR') || null;
        const assCoord = [...listaAtivas].reverse().find(a => a.papel_assinante === 'COORDENADOR') || null;
        const assGer = [...listaAtivas].reverse().find(a => a.papel_assinante === 'GERENTE') || null;

        const temCoord = window.ordemUsaCoordenadorOc(oc, listaAtivas);

        const solicAssinado = Boolean(assSolic || oc.solicitante_assinado_em || oc.solicitante_assinatura_cod);
        const supAssinado = Boolean(assSup || oc.supervisor_assinado_em || oc.supervisor_assinatura_cod);
        const coordAssinado = Boolean(assCoord || oc.coordenador_assinado_em || oc.coordenador_assinatura_cod);
        const gerAprovado = Boolean(oc.aprovado_por && oc.data_aprovacao) || Boolean(assGer);
        const gerAssinado = Boolean(assGer || oc.gerente_assinado_em || oc.gerente_assinatura_cod);

        const isCancelada = oc.status === 'Cancelada';
        const isReprovada = oc.status === 'Reprovada';
        const isDonoOuAdmin = niveis.isAdmin
            || (oc.solicitante_usuario_id && Number(oc.solicitante_usuario_id) === Number(u.id))
            || (oc.criado_por && u.username && String(oc.criado_por).toUpperCase() === String(u.username).toUpperCase())
            || (!oc.solicitante_usuario_id && niveis.criar);

        const stepClass = (done, active, erro = false) => {
            if (erro) return 'oc-step erro';
            if (done) return 'oc-step done';
            if (active) return 'oc-step active';
            return 'oc-step';
        };

        const step1Done = solicAssinado && !isReprovada;
        const stepSupDone = supAssinado && !isReprovada;
        const stepCoordDone = coordAssinado && !isReprovada;
        const stepGerAprovDone = gerAprovado && !isReprovada && !['Rascunho', 'Aguardando Supervisor', 'Aguardando Coordenador'].includes(oc.status);
        const stepGerAssinDone = gerAssinado && !isReprovada;

        let acoesHtml = '';
        if (!isCancelada) {
            // ETAPA 1: Solicitante
            if (!solicAssinado || oc.status === 'Rascunho' || isReprovada) {
                if (niveis.assinarSolicitante && isDonoOuAdmin) {
                    const rotuloSolic = niveis.nivelCargo === 'SUPERVISOR'
                        ? 'Assinar como Solicitante / Supervisor (PIN)'
                        : 'Assinar como Solicitante (PIN)';
                    acoesHtml += `
                        <button type="button" onclick="window.assinarOcComoSolicitante(${oc.id})" class="oc-btn" style="background:#7c3aed; border-color:#8b5cf6; color:#fff; height:36px;">
                            <i class="fas fa-signature"></i> ${rotuloSolic}
                        </button>`;
                } else {
                    acoesHtml += `<span style="font-size:12px; color:#fbbf24;"><i class="fas fa-clock"></i> Aguardando assinatura do solicitante (${esc(oc.solicitante || oc.criado_por || '—')}).</span>`;
                }
            }
            // ETAPA 2: Supervisor
            else if (oc.status === 'Aguardando Supervisor') {
                if (niveis.assinarSupervisor) {
                    const proxLabel = temCoord ? 'Coordenador' : 'Gerente';
                    acoesHtml += `
                        <button type="button" onclick="window.assinarOcComoSupervisor(${oc.id})" class="oc-btn" style="background:#0284c7; border-color:#38bdf8; color:#fff; height:36px;">
                            <i class="fas fa-signature"></i> Confirmar e Assinar (Supervisor → ${proxLabel})
                        </button>
                        <button type="button" onclick="window.reprovarOcWorkflow(${oc.id}, 'SUPERVISOR')" class="oc-btn" style="background:rgba(244,63,94,0.14); border-color:rgba(244,63,94,0.45); color:#fb7185; height:36px;">
                            <i class="fas fa-times-circle"></i> Devolver ao Solicitante
                        </button>`;
                } else {
                    const supDest = oc.supervisor_destino_nome ? ` (${esc(oc.supervisor_destino_nome)})` : '';
                    acoesHtml += `<span style="font-size:12px; color:#38bdf8;"><i class="fas fa-user-check"></i> Assinada pelo solicitante. Aguardando confirmação e assinatura do Supervisor${supDest}.</span>`;
                }
            }
            // ETAPA 3 (Opcional): Coordenador
            else if (oc.status === 'Aguardando Coordenador') {
                if (niveis.assinarCoordenador) {
                    acoesHtml += `
                        <button type="button" onclick="window.assinarOcComoCoordenador(${oc.id})" class="oc-btn" style="background:#4f46e5; border-color:#818cf8; color:#fff; height:36px;">
                            <i class="fas fa-signature"></i> Confirmar e Assinar (Coordenador → Gerente)
                        </button>
                        <button type="button" onclick="window.reprovarOcWorkflow(${oc.id}, 'COORDENADOR')" class="oc-btn" style="background:rgba(244,63,94,0.14); border-color:rgba(244,63,94,0.45); color:#fb7185; height:36px;">
                            <i class="fas fa-times-circle"></i> Devolver
                        </button>`;
                } else {
                    const cDest = oc.coordenador_destino_nome ? ` (${esc(oc.coordenador_destino_nome)})` : '';
                    acoesHtml += `<span style="font-size:12px; color:#a5b4fc;"><i class="fas fa-user-tie"></i> Validada pelo Supervisor. Aguardando confirmação e assinatura do Coordenador${cDest}.</span>`;
                }
            }
            // ETAPA 4: Aprovação do Gerente
            else if (oc.status === 'Aguardando Aprovação') {
                if (niveis.aprovar) {
                    acoesHtml += `
                        <button type="button" onclick="window.aprovarOcGerente(${oc.id})" class="oc-btn" style="background:#0f766e; border-color:#14b8a6; color:#fff; height:36px;">
                            <i class="fas fa-check-double"></i> Aprovar Ordem (Gerente)
                        </button>
                        <button type="button" onclick="window.reprovarOcWorkflow(${oc.id}, 'GERENTE')" class="oc-btn" style="background:rgba(244,63,94,0.14); border-color:rgba(244,63,94,0.45); color:#fb7185; height:36px;">
                            <i class="fas fa-times-circle"></i> Reprovar / Devolver
                        </button>`;
                } else {
                    const gDest = oc.gerente_destino_nome ? ` (${esc(oc.gerente_destino_nome)})` : '';
                    acoesHtml += `<span style="font-size:12px; color:#fbbf24;"><i class="fas fa-hourglass-half"></i> Validada pela liderança. Aguardando aprovação do Gerente${gDest}.</span>`;
                }
            }
            // ETAPA 5: Confirmação e Assinatura do Gerente
            else if (oc.status === 'Aguardando Assinatura') {
                if (niveis.assinarGerente) {
                    acoesHtml += `
                        <button type="button" onclick="window.assinarOcComoGerente(${oc.id})" class="oc-btn" style="background:#7c3aed; border-color:#a855f7; color:#fff; height:36px; box-shadow:0 0 14px rgba(168,85,247,0.35);">
                            <i class="fas fa-file-signature"></i> Confirmar e Assinar Ordem (Gerente)
                        </button>
                        ${niveis.aprovar ? `
                        <button type="button" onclick="window.reprovarOcWorkflow(${oc.id}, 'GERENTE')" class="oc-btn oc-btn-ghost" style="height:36px; border-color:rgba(244,63,94,0.4); color:#fb7185;">
                            <i class="fas fa-undo"></i> Devolver
                        </button>` : ''}`;
                } else {
                    acoesHtml += `<span style="font-size:12px; color:#c084fc;"><i class="fas fa-signature"></i> Aprovada por <strong>${esc(oc.aprovado_por || 'Gerência')}</strong>. Aguardando confirmação de assinatura digital do Gerente.</span>`;
                }
            }
            // ETAPA FINAL: Liberada
            else if (['Aprovada', 'Em Execução', 'Concluída'].includes(oc.status) && stepGerAssinDone) {
                acoesHtml += `<span style="font-size:12px; color:#34d399; font-weight:600;"><i class="fas fa-shield-alt"></i> Ordem validada com todas as assinaturas digitais obrigatórias.</span>`;
                if (niveis.aprovar && oc.status === 'Aprovada') {
                    acoesHtml += `
                        <button type="button" onclick="window.alterarStatusRapidoDaFicha('Em Execução')" class="oc-btn oc-btn-outline-sky" style="height:34px; font-size:12px;">
                            <i class="fas fa-play"></i> Iniciar Execução
                        </button>`;
                }
                if ((niveis.aprovar || niveis.editar) && oc.status === 'Em Execução') {
                    acoesHtml += `
                        <button type="button" onclick="window.alterarStatusRapidoDaFicha('Concluída')" class="oc-btn oc-btn-save" style="height:34px; font-size:12px;">
                            <i class="fas fa-check"></i> Concluir Ordem
                        </button>`;
                }
            }

            if (isReprovada && (isDonoOuAdmin || niveis.aprovar)) {
                acoesHtml += `
                    <button type="button" onclick="editarOrdemDaFicha()" class="oc-btn oc-btn-outline-sky" style="height:36px;">
                        <i class="fas fa-edit"></i> Ajustar Ordem
                    </button>`;
            }
        }

        const cardAssinatura = (titulo, ass, nomeFallback, codFallback, dataFallback, textoPendente) => {
            const tem = Boolean(ass || codFallback || dataFallback);
            if (!tem) {
                return `
                    <div class="oc-sig-box pendente">
                        <div class="oc-sig-box-head">
                            <span>${titulo}</span>
                            <span class="oc-sig-pill pend">Pendente</span>
                        </div>
                        <div style="font-size:12px; color:#94a3b8; margin-top:4px;">${esc(textoPendente)}</div>
                    </div>`;
            }
            const nome = (ass && ass.nome_assinante) || nomeFallback || '—';
            const cpf = (ass && ass.cpf_mascarado) ? ` • CPF ${ass.cpf_mascarado}` : '';
            const cargo = (ass && ass.cargo_na_data) ? ass.cargo_na_data : '';
            const cod = (ass && ass.codigo_verificacao) || codFallback || '';
            const dt = fmtDataHora((ass && ass.assinado_em) || dataFallback);
            const rubrica = (ass && ass.rubrica_url)
                ? `<div class="oc-sig-rubrica-mini"><img src="${esc(ass.rubrica_url)}" alt="Rubrica"></div>`
                : '';

            return `
                <div class="oc-sig-box assinado">
                    <div class="oc-sig-box-head">
                        <span>${titulo}</span>
                        <span class="oc-sig-pill ok"><i class="fas fa-check-circle"></i> Assinado</span>
                    </div>
                    ${rubrica}
                    <div style="font-size:12.5px; font-weight:700; color:#f8fafc;">${esc(nome)}</div>
                    <div style="font-size:11px; color:#94a3b8;">${esc(cargo)}${esc(cpf)}</div>
                    <div style="font-size:11px; color:#94a3b8; margin-top:2px;">Em ${esc(dt)}</div>
                    ${cod ? `<div style="font-family:ui-monospace,monospace; font-size:11px; color:#38bdf8; margin-top:4px; font-weight:700;">Cód: ${esc(cod)}</div>` : ''}
                </div>`;
        };

        // Monta o Stepper dinamicamente (4 etapas sem Coordenador / 5 etapas com Coordenador)
        const steps = [
            {
                done: step1Done,
                active: !step1Done && !isCancelada,
                erro: isReprovada,
                titulo: 'Solicitante',
                sub: step1Done ? (oc.solicitante || 'Assinado') : 'Assinatura c/ PIN'
            },
            {
                done: stepSupDone,
                active: oc.status === 'Aguardando Supervisor',
                erro: false,
                titulo: 'Supervisor',
                sub: stepSupDone ? (oc.supervisor_nome || 'Assinado') : (oc.supervisor_destino_nome || 'Confirmação c/ PIN')
            }
        ];

        if (temCoord) {
            steps.push({
                done: stepCoordDone,
                active: oc.status === 'Aguardando Coordenador',
                erro: false,
                titulo: 'Coordenador',
                sub: stepCoordDone ? (oc.coordenador_nome || 'Assinado') : (oc.coordenador_destino_nome || 'Confirmação c/ PIN')
            });
        }

        steps.push(
            {
                done: stepGerAprovDone,
                active: oc.status === 'Aguardando Aprovação',
                erro: isReprovada,
                titulo: 'Aprovação Gerente',
                sub: stepGerAprovDone ? (oc.aprovado_por || 'Aprovada') : (isReprovada ? 'Reprovada' : (oc.gerente_destino_nome || 'Análise gerencial'))
            },
            {
                done: stepGerAssinDone,
                active: oc.status === 'Aguardando Assinatura',
                erro: isCancelada,
                titulo: 'Assinatura Gerente',
                sub: stepGerAssinDone ? 'Ordem Liberada' : (oc.status === 'Aguardando Assinatura' ? 'Aguardando PIN' : 'Pendente')
            }
        );

        const stepperHtml = steps.map((st, idx) => `
            <div class="${stepClass(st.done, st.active, st.erro)}">
                <div class="oc-step-num">${st.done ? '<i class="fas fa-check"></i>' : (idx + 1)}</div>
                <div class="oc-step-info">
                    <strong>${esc(st.titulo)}</strong>
                    <span>${esc(st.sub)}</span>
                </div>
            </div>
        `).join('');

        // Cards de Assinatura (omite Coordenador quando a ordem/filial não usa Coordenador)
        const cardsHtml = [
            cardAssinatura(
                '1. Solicitante',
                assSolic,
                oc.solicitante || oc.criado_por,
                oc.solicitante_assinatura_cod,
                oc.solicitante_assinado_em,
                `Solicitante: ${oc.solicitante || oc.criado_por || '—'} — aguardando confirmação com PIN.`
            ),
            cardAssinatura(
                '2. Supervisor',
                assSup || (oc.supervisor_assinatura_cod && oc.supervisor_assinatura_cod === oc.solicitante_assinatura_cod ? assSolic : null),
                oc.supervisor_nome || oc.supervisor_destino_nome,
                oc.supervisor_assinatura_cod,
                oc.supervisor_assinado_em,
                oc.status === 'Aguardando Supervisor'
                    ? `Aguardando confirmação e assinatura digital do Supervisor${oc.supervisor_destino_nome ? ` (${oc.supervisor_destino_nome})` : ''}.`
                    : 'Aguardando assinatura do solicitante.'
            ),
            ...(temCoord ? [
                cardAssinatura(
                    '3. Coordenador',
                    assCoord || (oc.coordenador_assinatura_cod && oc.coordenador_assinatura_cod === oc.solicitante_assinatura_cod ? assSolic : null),
                    oc.coordenador_nome || oc.coordenador_destino_nome,
                    oc.coordenador_assinatura_cod,
                    oc.coordenador_assinado_em,
                    oc.status === 'Aguardando Coordenador'
                        ? `Aguardando confirmação e assinatura digital do Coordenador${oc.coordenador_destino_nome ? ` (${oc.coordenador_destino_nome})` : ''}.`
                        : 'Aguardando validação do Supervisor.'
                )
            ] : []),
            cardAssinatura(
                `${temCoord ? '4' : '3'}. Gerência (Aprovação)`,
                assGer,
                oc.aprovado_por || oc.gerente_destino_nome,
                oc.gerente_assinatura_cod,
                oc.gerente_assinado_em,
                oc.status === 'Aguardando Assinatura'
                    ? `Aprovada por ${oc.aprovado_por || 'Gerência'} em ${fmtDataHora(oc.data_aprovacao)} — aguardando confirmação de assinatura digital com PIN.`
                    : 'Aguardando aprovação gerencial para liberação de assinatura.'
            )
        ].join('');

        return `
            <div class="oc-section oc-workflow-section">
                <div class="oc-section-title">
                    <span><i class="fas fa-tasks" style="margin-right:6px;"></i> Fluxo de Níveis &amp; Assinaturas Digitais</span>
                    <span style="font-size:11px; color:#94a3b8; text-transform:none; font-weight:500;">
                        ${temCoord ? 'Alçada completa (c/ Coordenador)' : 'Alçada direta (Solicitante → Supervisor → Gerente)'}
                    </span>
                </div>

                <div class="oc-stepper ${temCoord ? 'oc-stepper-5' : 'oc-stepper-4'}">
                    ${stepperHtml}
                </div>

                ${isReprovada && oc.motivo_reprovacao ? `
                    <div style="background:rgba(244,63,94,0.12); border:1px solid rgba(244,63,94,0.4); border-radius:9px; padding:10px 12px; font-size:12.5px; color:#fecdd3;">
                        <strong style="color:#fb7185;"><i class="fas fa-ban"></i> Devolvida / Reprovada por ${esc(oc.reprovado_por || 'Liderança')}</strong>
                        ${oc.reprovado_em ? `<span style="color:#fda4af; font-size:11px;"> em ${esc(fmtDataHora(oc.reprovado_em))}</span>` : ''}
                        <div style="margin-top:4px; color:#f8fafc;">Motivo: ${esc(oc.motivo_reprovacao)}</div>
                    </div>
                ` : ''}

                <div class="oc-sig-grid-dynamic ${temCoord ? 'cols-4' : 'cols-3'}">
                    ${cardsHtml}
                </div>

                ${acoesHtml ? `<div class="oc-workflow-actions">${acoesHtml}</div>` : ''}
            </div>`;
    };

    // ==================== AÇÃO 1: ASSINAR COMO SOLICITANTE ====================
    window.assinarOcComoSolicitante = async function (ocId) {
        const client = getClient();
        if (!client) return;

        const { data: oc, error } = await client
            .from('suprimentos_ordens_compra')
            .select('*')
            .eq('id', ocId)
            .single();

        if (error || !oc) {
            notificar('Ordem de compra não encontrada.', 'error');
            return;
        }

        if (typeof window.solicitarAssinaturaDigital !== 'function') {
            notificar('Motor de assinatura digital não carregado. Recarregue a página.', 'error');
            return;
        }

        const niveis = window.obterNiveisOc();
        const tituloDoc = niveis.nivelCargo === 'SUPERVISOR'
            ? `${oc.numero_ordem} — Assinatura (Solicitante / Supervisor)`
            : `${oc.numero_ordem} — Assinatura do Solicitante`;

        const assinatura = await window.solicitarAssinaturaDigital({
            moduloId: MODULO_OC,
            documentoTipo: DOC_TIPO_OC,
            documentoId: String(oc.id),
            papelAssinante: 'SOLICITANTE',
            tituloDocumento: tituloDoc,
            resumoDados: window.montarResumoOc(oc),
            payloadOficial: window.montarPayloadOficialOc(oc)
        });

        if (!assinatura || !assinatura.codigo_verificacao) return;

        // Lê o registro já atualizado pela trigger do banco
        const { data: ocAtualizada } = await client
            .from('suprimentos_ordens_compra')
            .select('*')
            .eq('id', oc.id)
            .single();

        const ocPos = ocAtualizada || oc;

        // Encaminha automaticamente para a caixa "Pendentes" do próximo nível direcionado
        if (typeof window.criarPendenciaAssinatura === 'function') {
            if (ocPos.status === 'Aguardando Supervisor' && ocPos.supervisor_destino_id) {
                await window.criarPendenciaAssinatura({
                    usuarioId: Number(ocPos.supervisor_destino_id),
                    filialId: ocPos.filial_id ?? (window.currentUser ? window.currentUser.filial_id : null),
                    moduloId: MODULO_OC,
                    documentoTipo: DOC_TIPO_OC,
                    documentoId: String(ocPos.id),
                    papelAssinante: 'SUPERVISOR',
                    tituloDocumento: `${ocPos.numero_ordem} — Validação Supervisor (${ocPos.parceiro_nome})`,
                    resumoDados: window.montarResumoOc(ocPos),
                    payloadOficial: window.montarPayloadOficialOc(ocPos)
                });
            } else if (ocPos.status === 'Aguardando Coordenador' && ocPos.coordenador_destino_id) {
                await window.criarPendenciaAssinatura({
                    usuarioId: Number(ocPos.coordenador_destino_id),
                    filialId: ocPos.filial_id ?? (window.currentUser ? window.currentUser.filial_id : null),
                    moduloId: MODULO_OC,
                    documentoTipo: DOC_TIPO_OC,
                    documentoId: String(ocPos.id),
                    papelAssinante: 'COORDENADOR',
                    tituloDocumento: `${ocPos.numero_ordem} — Validação Coordenador (${ocPos.parceiro_nome})`,
                    resumoDados: window.montarResumoOc(ocPos),
                    payloadOficial: window.montarPayloadOficialOc(ocPos)
                });
            }
        }

        const msgDestino = ocPos.status === 'Aguardando Supervisor'
            ? 'encaminhada para confirmação do Supervisor'
            : (ocPos.status === 'Aguardando Coordenador'
                ? 'encaminhada para confirmação do Coordenador'
                : 'encaminhada para aprovação do Gerente');

        notificar(`Ordem ${oc.numero_ordem} assinada e ${msgDestino}!`, 'success');
        if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') await window.atualizarIndicadorAssinaturaHeader();
        if (window.__paginaAtualSGC === 'suprimentos_ordens' && typeof window.carregarOrdensCompra === 'function') await window.carregarOrdensCompra();
        if (document.getElementById('modalFichaOc')?.classList.contains('aberto')) {
            await window.abrirFichaOc(oc.id);
        }
    };

    // ==================== AÇÃO 2: CONFIRMAR E ASSINAR COMO SUPERVISOR ====================
    window.assinarOcComoSupervisor = async function (ocId) {
        const niveis = window.obterNiveisOc();
        if (!niveis.assinarSupervisor) {
            notificar('Apenas usuários de nível Supervisor (ou superior) podem assinar esta etapa.', 'error');
            return;
        }

        const client = getClient();
        if (!client) return;

        const { data: oc, error } = await client
            .from('suprimentos_ordens_compra')
            .select('*')
            .eq('id', ocId)
            .single();

        if (error || !oc) {
            notificar('Ordem não encontrada.', 'error');
            return;
        }

        if (!oc.solicitante_assinado_em && !oc.solicitante_assinatura_cod) {
            notificar('A ordem precisa primeiro da assinatura digital do Solicitante.', 'warning');
            return;
        }

        const assinatura = await window.solicitarAssinaturaDigital({
            moduloId: MODULO_OC,
            documentoTipo: DOC_TIPO_OC,
            documentoId: String(oc.id),
            papelAssinante: 'SUPERVISOR',
            tituloDocumento: `${oc.numero_ordem} — Confirmação e Assinatura do Supervisor`,
            resumoDados: window.montarResumoOc(oc),
            payloadOficial: window.montarPayloadOficialOc(oc)
        });

        if (!assinatura || !assinatura.codigo_verificacao) return;

        const { data: ocAtualizada } = await client
            .from('suprimentos_ordens_compra')
            .select('*')
            .eq('id', oc.id)
            .single();

        const ocPos = ocAtualizada || oc;

        // Se exigir Coordenador e houver um direcionado, envia para a caixa Pendentes dele
        if (ocPos.status === 'Aguardando Coordenador' && ocPos.coordenador_destino_id && typeof window.criarPendenciaAssinatura === 'function') {
            await window.criarPendenciaAssinatura({
                usuarioId: Number(ocPos.coordenador_destino_id),
                filialId: ocPos.filial_id ?? (window.currentUser ? window.currentUser.filial_id : null),
                moduloId: MODULO_OC,
                documentoTipo: DOC_TIPO_OC,
                documentoId: String(ocPos.id),
                papelAssinante: 'COORDENADOR',
                tituloDocumento: `${ocPos.numero_ordem} — Validação Coordenador (${ocPos.parceiro_nome})`,
                resumoDados: window.montarResumoOc(ocPos),
                payloadOficial: window.montarPayloadOficialOc(ocPos)
            });
        }

        const proxTxt = ocPos.status === 'Aguardando Coordenador'
            ? 'encaminhada ao Coordenador'
            : 'encaminhada para aprovação do Gerente';

        notificar(`Ordem ${oc.numero_ordem} assinada pelo Supervisor e ${proxTxt}!`, 'success');
        if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') await window.atualizarIndicadorAssinaturaHeader();
        if (window.__paginaAtualSGC === 'suprimentos_ordens' && typeof window.carregarOrdensCompra === 'function') await window.carregarOrdensCompra();
        if (document.getElementById('modalFichaOc')?.classList.contains('aberto')) {
            await window.abrirFichaOc(oc.id);
        }
    };

    // ==================== AÇÃO 3: CONFIRMAR E ASSINAR COMO COORDENADOR ====================
    window.assinarOcComoCoordenador = async function (ocId) {
        const niveis = window.obterNiveisOc();
        if (!niveis.assinarCoordenador) {
            notificar('Apenas usuários de nível Coordenador (ou superior) podem assinar esta etapa.', 'error');
            return;
        }

        const client = getClient();
        if (!client) return;

        const { data: oc, error } = await client
            .from('suprimentos_ordens_compra')
            .select('*')
            .eq('id', ocId)
            .single();

        if (error || !oc) {
            notificar('Ordem não encontrada.', 'error');
            return;
        }

        const assinatura = await window.solicitarAssinaturaDigital({
            moduloId: MODULO_OC,
            documentoTipo: DOC_TIPO_OC,
            documentoId: String(oc.id),
            papelAssinante: 'COORDENADOR',
            tituloDocumento: `${oc.numero_ordem} — Confirmação e Assinatura do Coordenador`,
            resumoDados: window.montarResumoOc(oc),
            payloadOficial: window.montarPayloadOficialOc(oc)
        });

        if (!assinatura || !assinatura.codigo_verificacao) return;

        notificar(`Ordem ${oc.numero_ordem} assinada pelo Coordenador e enviada para aprovação do Gerente!`, 'success');
        if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') await window.atualizarIndicadorAssinaturaHeader();
        if (window.__paginaAtualSGC === 'suprimentos_ordens' && typeof window.carregarOrdensCompra === 'function') await window.carregarOrdensCompra();
        if (document.getElementById('modalFichaOc')?.classList.contains('aberto')) {
            await window.abrirFichaOc(oc.id);
        }
    };

    // ==================== AÇÃO 4: APROVAÇÃO DO GERENTE -> AGUARDANDO ASSINATURA ====================
    window.aprovarOcGerente = async function (ocId) {
        const niveis = window.obterNiveisOc();
        if (!niveis.aprovar) {
            notificar('Seu perfil não possui permissão "Aprovar" (Gerente) em Ordens de Compra.', 'error');
            return;
        }

        const client = getClient();
        if (!client) return;

        const { data: oc, error } = await client
            .from('suprimentos_ordens_compra')
            .select('*')
            .eq('id', ocId)
            .single();

        if (error || !oc) {
            notificar('Ordem não encontrada.', 'error');
            return;
        }

        if (!oc.solicitante_assinado_em && !oc.solicitante_assinatura_cod) {
            notificar('Esta ordem ainda precisa da assinatura digital do Solicitante.', 'warning');
            return;
        }
        if (oc.status === 'Aguardando Supervisor') {
            notificar('Esta ordem ainda aguarda a confirmação e assinatura do Supervisor.', 'warning');
            return;
        }
        if (oc.status === 'Aguardando Coordenador') {
            notificar('Esta ordem ainda aguarda a confirmação e assinatura do Coordenador.', 'warning');
            return;
        }

        let confirmar = true;
        if (typeof Swal !== 'undefined') {
            const res = await Swal.fire({
                title: `Aprovar ${oc.numero_ordem}?`,
                html: `<div style="text-align:left; font-size:13px; color:#cbd5e1; line-height:1.5;">
                    <div><strong>Fornecedor:</strong> ${esc(oc.parceiro_nome)}</div>
                    <div><strong>Solicitante:</strong> ${esc(oc.solicitante || oc.criado_por || '—')}</div>
                    ${oc.supervisor_nome ? `<div><strong>Supervisor:</strong> ${esc(oc.supervisor_nome)}</div>` : ''}
                    ${oc.coordenador_nome ? `<div><strong>Coordenador:</strong> ${esc(oc.coordenador_nome)}</div>` : ''}
                    <div><strong>Valor Total:</strong> <span style="color:#38bdf8; font-weight:700;">${moeda(oc.valor_total)}</span></div>
                    <hr style="border-color:#334155; margin:10px 0;">
                    <div>Ao aprovar, a ordem entrará em <strong>Aguardando Assinatura</strong> e ficará na sua caixa de <strong>Pendentes</strong> aguardando sua confirmação com PIN.</div>
                </div>`,
                icon: 'question',
                showCancelButton: true,
                confirmButtonText: 'Sim, Aprovar Ordem',
                cancelButtonText: 'Cancelar',
                confirmButtonColor: '#0f766e',
                cancelButtonColor: '#334155',
                background: '#0f172a',
                color: '#f8fafc'
            });
            confirmar = res.isConfirmed;
        }

        if (!confirmar) return;

        const nomeGerente = window.obterNomeSolicitanteLogadoOc();
        const gerenteId = window.currentUser ? Number(window.currentUser.id) : null;
        const agora = new Date().toISOString();

        try {
            const { error: updErr } = await client
                .from('suprimentos_ordens_compra')
                .update({
                    status: 'Aguardando Assinatura',
                    aprovado_por: nomeGerente,
                    aprovado_por_id: gerenteId,
                    data_aprovacao: agora,
                    reprovado_por: null,
                    reprovado_em: null,
                    motivo_reprovacao: null,
                    updated_at: agora
                })
                .eq('id', oc.id);

            if (updErr) throw updErr;

            if (gerenteId && typeof window.criarPendenciaAssinatura === 'function') {
                await window.criarPendenciaAssinatura({
                    usuarioId: gerenteId,
                    filialId: oc.filial_id ?? (window.currentUser ? window.currentUser.filial_id : null),
                    moduloId: MODULO_OC,
                    documentoTipo: DOC_TIPO_OC,
                    documentoId: String(oc.id),
                    papelAssinante: 'GERENTE',
                    tituloDocumento: `${oc.numero_ordem} — ${oc.parceiro_nome} (${moeda(oc.valor_total)})`,
                    resumoDados: window.montarResumoOc(oc),
                    payloadOficial: window.montarPayloadOficialOc(oc)
                });
            }

            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria(
                    'Suprimentos',
                    'Aprovação Gerencial (OC)',
                    `Ordem ${oc.numero_ordem} (${moeda(oc.valor_total)}) aprovada por ${nomeGerente}; aguardando confirmação de assinatura digital.`,
                    'Info'
                );
            }

            if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') {
                await window.atualizarIndicadorAssinaturaHeader();
            }

            if (window.__paginaAtualSGC === 'suprimentos_ordens' && typeof window.carregarOrdensCompra === 'function') {
                await window.carregarOrdensCompra();
            }
            if (document.getElementById('modalFichaOc')?.classList.contains('aberto')) {
                await window.abrirFichaOc(oc.id);
            }

            if (niveis.assinarGerente && typeof Swal !== 'undefined') {
                const prox = await Swal.fire({
                    title: 'Aprovação Gerencial Registrada!',
                    text: `A ordem ${oc.numero_ordem} está em "Aguardando Assinatura" na sua caixa de Pendentes. Deseja confirmar sua assinatura digital com PIN agora?`,
                    icon: 'success',
                    showCancelButton: true,
                    confirmButtonText: 'Assinar Agora com PIN',
                    cancelButtonText: 'Assinar Depois (Pendentes)',
                    confirmButtonColor: '#7c3aed',
                    cancelButtonColor: '#334155',
                    background: '#0f172a',
                    color: '#f8fafc'
                });
                if (prox.isConfirmed) {
                    await window.assinarOcComoGerente(oc.id);
                }
            } else {
                notificar(`Ordem ${oc.numero_ordem} aprovada! Aguardando confirmação de assinatura digital.`, 'success');
            }
        } catch (err) {
            console.error('[OC Workflow] Erro ao aprovar:', err);
            notificar('Erro ao aprovar ordem: ' + err.message, 'error');
        }
    };

    // ==================== AÇÃO 5: CONFIRMAR E ASSINAR COMO GERENTE ====================
    window.assinarOcComoGerente = async function (ocId) {
        const niveis = window.obterNiveisOc();
        if (!niveis.assinarGerente) {
            notificar('Seu perfil não possui permissão "Assinar" (Gerente) em Ordens de Compra.', 'error');
            return;
        }

        const client = getClient();
        if (!client) return;

        const { data: oc, error } = await client
            .from('suprimentos_ordens_compra')
            .select('*')
            .eq('id', ocId)
            .single();

        if (error || !oc) {
            notificar('Ordem não encontrada.', 'error');
            return;
        }

        if (oc.status !== 'Aguardando Assinatura' && oc.status !== 'Aguardando Aprovação') {
            notificar(`A ordem está no status "${oc.status}" e não aguarda assinatura gerencial.`, 'warning');
            return;
        }

        const assinatura = await window.solicitarAssinaturaDigital({
            moduloId: MODULO_OC,
            documentoTipo: DOC_TIPO_OC,
            documentoId: String(oc.id),
            papelAssinante: 'GERENTE',
            tituloDocumento: `${oc.numero_ordem} — Confirmação e Assinatura Gerencial`,
            resumoDados: window.montarResumoOc(oc),
            payloadOficial: window.montarPayloadOficialOc(oc)
        });

        if (!assinatura || !assinatura.codigo_verificacao) return;

        notificar(`Ordem ${oc.numero_ordem} confirmada e assinada digitalmente! Status atualizado para Aprovada.`, 'success');
        if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') await window.atualizarIndicadorAssinaturaHeader();
        if (window.__paginaAtualSGC === 'suprimentos_ordens' && typeof window.carregarOrdensCompra === 'function') await window.carregarOrdensCompra();
        if (document.getElementById('modalFichaOc')?.classList.contains('aberto')) {
            await window.abrirFichaOc(oc.id);
        }
    };

    // ==================== AÇÃO 6: DEVOLVER / REPROVAR (SUPERVISOR / COORDENADOR / GERENTE) ====================
    window.reprovarOcWorkflow = async function (ocId, papelOrigem = 'GERENTE') {
        const niveis = window.obterNiveisOc();
        const podeDevolver =
            (papelOrigem === 'SUPERVISOR' && niveis.assinarSupervisor) ||
            (papelOrigem === 'COORDENADOR' && niveis.assinarCoordenador) ||
            (papelOrigem === 'GERENTE' && niveis.aprovar);

        if (!podeDevolver) {
            notificar('Seu perfil não possui permissão para devolver ou reprovar esta etapa.', 'error');
            return;
        }

        const client = getClient();
        if (!client) return;

        let motivo = '';
        if (typeof Swal !== 'undefined') {
            const { value } = await Swal.fire({
                title: 'Reprovar / Devolver Ordem',
                text: 'Informe o motivo para que o solicitante ajuste e reenvie para nova assinatura:',
                input: 'textarea',
                inputPlaceholder: 'Ex: Valor acima do orçamento / revisar quantidade / cotar outro fornecedor...',
                showCancelButton: true,
                confirmButtonText: 'Confirmar Devolução',
                cancelButtonText: 'Cancelar',
                confirmButtonColor: '#e11d48',
                background: '#0f172a',
                color: '#f8fafc',
                inputValidator: (v) => (!v || v.trim().length < 5) ? 'Informe um motivo com pelo menos 5 caracteres.' : null
            });
            if (!value) return;
            motivo = value.trim();
        } else {
            motivo = prompt('Informe o motivo da devolução/reprovação:');
            if (!motivo || motivo.trim().length < 5) return;
        }

        const nomeResp = window.obterNomeSolicitanteLogadoOc();
        const agora = new Date().toISOString();

        try {
            const { error } = await client
                .from('suprimentos_ordens_compra')
                .update({
                    status: 'Reprovada',
                    reprovado_por: `${nomeResp} (${papelOrigem})`,
                    reprovado_em: agora,
                    motivo_reprovacao: motivo,
                    solicitante_assinado_em: null,
                    solicitante_assinatura_cod: null,
                    supervisor_usuario_id: null,
                    supervisor_nome: null,
                    supervisor_assinado_em: null,
                    supervisor_assinatura_cod: null,
                    coordenador_usuario_id: null,
                    coordenador_nome: null,
                    coordenador_assinado_em: null,
                    coordenador_assinatura_cod: null,
                    aprovado_por: null,
                    aprovado_por_id: null,
                    data_aprovacao: null,
                    gerente_assinado_em: null,
                    gerente_assinatura_cod: null,
                    updated_at: agora
                })
                .eq('id', ocId);
            if (error) throw error;

            await client
                .from('assinaturas_pendencias')
                .update({ status: 'CANCELADO' })
                .eq('documento_tipo', DOC_TIPO_OC)
                .eq('documento_id', String(ocId))
                .eq('status', 'PENDENTE');

            if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') {
                await window.atualizarIndicadorAssinaturaHeader();
            }

            notificar('Ordem devolvida para revisão do solicitante.', 'info');
            await window.carregarOrdensCompra();
            if (document.getElementById('modalFichaOc')?.classList.contains('aberto')) {
                await window.abrirFichaOc(ocId);
            }
        } catch (err) {
            notificar('Erro ao devolver ordem: ' + err.message, 'error');
        }
    };

    window.reprovarOcGerente = (ocId) => window.reprovarOcWorkflow(ocId, 'GERENTE');

    // ==================== IMPRESSÃO / PDF MONOCROMÁTICO (OMITE COORDENADOR QUANDO NÃO HÁ) ====================
    window.renderizarBlocoAssinaturasImpressaoOc = function (oc, assinaturas = []) {
        const ativas = (assinaturas || []).filter(a => !a.revogada);
        const temCoord = window.ordemUsaCoordenadorOc(oc, ativas);

        const assSolic = [...ativas].reverse().find(a => a.papel_assinante === 'SOLICITANTE') || null;
        const assSup = [...ativas].reverse().find(a => a.papel_assinante === 'SUPERVISOR')
            || (oc.supervisor_assinatura_cod && oc.supervisor_assinatura_cod === oc.solicitante_assinatura_cod ? assSolic : null);
        const assCoord = [...ativas].reverse().find(a => a.papel_assinante === 'COORDENADOR')
            || (oc.coordenador_assinatura_cod && oc.coordenador_assinatura_cod === oc.solicitante_assinatura_cod ? assSolic : null);
        const assGer = [...ativas].reverse().find(a => a.papel_assinante === 'GERENTE') || null;

        const montarColunaDigital = (titulo, ass, nomeFallback, textoPendente) => {
            if (!ass) {
                return `
                    <div class="sig-col">
                        <div class="sig-rubrica-slot"><span class="sig-pending-txt">${esc(textoPendente)}</span></div>
                        <div class="sig-line">${esc(titulo)}</div>
                        <div class="sig-sub">${esc(nomeFallback || '—')}</div>
                        <div class="sig-sub">Data: ____/____/________</div>
                    </div>`;
            }

            const rubricaImg = ass.rubrica_url
                ? `<img src="${esc(ass.rubrica_url)}" alt="Assinatura" class="sig-rubrica-img">`
                : `<span class="sig-pending-txt">Assinado eletronicamente via PIN</span>`;

            return `
                <div class="sig-col">
                    <div class="sig-rubrica-slot">${rubricaImg}</div>
                    <div class="sig-line">${esc(titulo)}</div>
                    <div class="sig-sub"><strong>${esc(ass.nome_assinante)}</strong></div>
                    <div class="sig-sub">${esc(ass.cargo_na_data || '')}${ass.cpf_mascarado ? ` • CPF: ${esc(ass.cpf_mascarado)}` : ''}</div>
                    <div class="sig-sub">Em: ${esc(fmtDataHora(ass.assinado_em))}</div>
                    <div class="sig-code">Cód: ${esc(ass.codigo_verificacao)}<br>SHA: ${esc(String(ass.hash_documento_sha256 || '').slice(0, 18))}...</div>
                </div>`;
        };

        const colunas = [
            montarColunaDigital('Solicitante', assSolic, oc.solicitante || oc.criado_por, 'Aguardando assinatura digital'),
            montarColunaDigital('Supervisor', assSup, oc.supervisor_nome || oc.supervisor_destino_nome, 'Aguardando confirmação Supervisor')
        ];

        // Só imprime o campo Coordenador se a ordem/filial realmente possuir Coordenador!
        if (temCoord) {
            colunas.push(
                montarColunaDigital('Coordenador', assCoord, oc.coordenador_nome || oc.coordenador_destino_nome, 'Aguardando confirmação Coordenador')
            );
        }

        colunas.push(
            montarColunaDigital(
                'Aprovação / Gerência',
                assGer,
                oc.aprovado_por || oc.gerente_destino_nome,
                oc.status === 'Aguardando Assinatura' ? 'Aprovada — aguardando assinatura digital' : 'Aguardando aprovação gerencial'
            ),
            `<div class="sig-col">
                <div class="sig-rubrica-slot"></div>
                <div class="sig-line">Fornecedor / Cliente</div>
                <div class="sig-sub">${esc(oc.parceiro_nome || '—')}</div>
                <div class="sig-sub">Data: ____/____/________</div>
            </div>`
        );

        const colsCss = temCoord ? 'repeat(3, 1fr)' : 'repeat(4, 1fr)';

        return `
            <div class="sigs" style="grid-template-columns: ${colsCss}; row-gap: 20px;">
                ${colunas.join('')}
            </div>
            ${(assSolic || assSup || assCoord || assGer) ? `
                <div style="margin-top:10px; font-size:8.5px; color:#475569; text-align:center;">
                    Assinatura eletrônica avançada (Lei nº 14.063/2020). Autenticidade verificável no SGC (Meu Perfil → Validar Documento) mediante o código impresso acima.
                </div>
            ` : ''}`;
    };
})();
