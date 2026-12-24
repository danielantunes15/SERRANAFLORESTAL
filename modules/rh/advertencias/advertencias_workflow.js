// ==================== modules/rh/advertencias/advertencias_workflow.js ====================
// Fluxo de 4 Níveis Hierárquicos + Assinatura Digital Auditável para Advertências & Medidas (RH)
// Níveis: Operacional (Aplicador/Solicitante) -> Supervisor -> Coordenador (opcional por filial)
//         -> Gerente (Aprovação + Confirmação de Assinatura c/ PIN)

import {
    advState,
    getSupabaseClient,
    getFilialAtual,
    getUsuarioLogadoNome,
    formatarDataBR,
    escapeHtml,
    getBadgeNatureza,
    getBadgeNivelAplicacao,
    getBadgeStatusAprovacao
} from './advertencias_core.js?v=4.0.0';

const MODULO_ADV = 'rh_advertencias';
const DOC_TIPO_ADV = 'ADVERTENCIA';

let __advFichaAtual = null;
let __cacheAlcadaAdvFilial = {
    filial_id: undefined,
    filial_tem_coordenador: false,
    supervisores: [],
    coordenadores: [],
    gerentes: []
};

function notificarAdv(msg, tipo = 'info') {
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(msg, tipo);
    } else if (typeof Swal !== 'undefined') {
        Swal.fire({
            toast: true,
            position: 'top-end',
            icon: tipo === 'error' ? 'error' : (tipo === 'success' ? 'success' : (tipo === 'warning' ? 'warning' : 'info')),
            title: msg,
            showConfirmButton: false,
            timer: 3400,
            background: '#0f172a',
            color: '#f8fafc'
        });
    } else {
        alert(msg);
    }
}

function fmtDataHoraAdv(iso) {
    if (!iso) return '—';
    try {
        return new Date(iso).toLocaleString('pt-BR', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    } catch (e) {
        return String(iso);
    }
}

// ==================== CLASSIFICAÇÃO DOS 4 NÍVEIS ====================
export function obterNivelCargoUsuarioAdv(user = null) {
    if (typeof window.obterNivelCargoUsuario === 'function') {
        return window.obterNivelCargoUsuario(user);
    }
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
}

export function obterNiveisAdv() {
    const u = window.currentUser || null;
    const isSuper = !!(u && u.role === 'SuperAdmin');
    const isAdmin = !!(u && (u.role === 'SuperAdmin' || u.role === 'Admin' || u.filial_base_id === null || u.is_global_session === true));
    const nivelCargo = obterNivelCargoUsuarioAdv(u);

    const check = (acao, fallback) => {
        if (isSuper || isAdmin) return true;
        if (typeof window.podeExecutar === 'function') {
            return window.podeExecutar(MODULO_ADV, acao);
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

    return {
        ver,
        criar,
        editar,
        excluir,
        aprovar: ver && (isGerenteNivel || aprovarMatriz),
        assinarSolicitante: ver && (criar || assinarMatriz),
        assinarSupervisor: ver && (isSupervisorNivel || aprovarMatriz || assinarMatriz),
        assinarCoordenador: ver && (isCoordenadorNivel || aprovarMatriz || assinarMatriz),
        assinarGerente: ver && (assinarMatriz || isGerenteNivel),
        nivelCargo,
        isAdmin,
        isSuper
    };
}

export function advUsaCoordenador(reg, assinaturas = []) {
    if (!reg) return false;
    const temAssinCoord = (assinaturas || []).some(a => !a.revogada && a.papel_assinante === 'COORDENADOR');
    return Boolean(
        reg.exige_coordenador
        || reg.coordenador_assinado_em
        || reg.coordenador_assinatura_cod
        || reg.coordenador_destino_id
        || reg.status_aprovacao === 'Aguardando Coordenador'
        || temAssinCoord
    );
}

// ==================== PAYLOAD OFICIAL DETERMINÍSTICO (SHA-256) ====================
export function montarPayloadOficialAdv(reg) {
    return {
        documento_tipo: DOC_TIPO_ADV,
        id: Number(reg.id),
        colaborador_id: String(reg.colaborador_id || '').trim(),
        colaborador_nome: String(reg.colaborador_nome || '').trim(),
        colaborador_cpf: String(reg.colaborador_cpf || '').trim(),
        data_ocorrencia: String(reg.data_ocorrencia || '').slice(0, 10),
        data_aplicacao: String(reg.data_aplicacao || '').slice(0, 10),
        codigo_desvio: String(reg.codigo_desvio || '').trim(),
        natureza_desvio: String(reg.natureza_desvio || '').trim(),
        subnivel_desvio: String(reg.subnivel_desvio || '').trim(),
        descricao_desvio: String(reg.descricao_desvio || '').trim(),
        ocorrencia_numero: Number(reg.ocorrencia_numero || 1),
        nivel_aplicacao: String(reg.nivel_aplicacao || '').trim(),
        dias_suspensao: Number(reg.dias_suspensao || 0),
        data_inicio_suspensao: String(reg.data_inicio_suspensao || '').slice(0, 10),
        data_retorno_suspensao: String(reg.data_retorno_suspensao || '').slice(0, 10),
        placa_equipamento: String(reg.placa_equipamento || '').trim(),
        local_ocorrencia: String(reg.local_ocorrencia || '').trim(),
        relato_detalhado: String(reg.relato_detalhado || '').trim(),
        aplicado_por: String(reg.aplicado_por || reg.created_by || '').trim(),
        cidade_emissao: String(reg.cidade_emissao || 'Mucuri/BA').trim()
    };
}

export function montarResumoAdv(reg) {
    return {
        'Colaborador': reg.colaborador_nome || '—',
        'Código / Desvio': `${reg.codigo_desvio || '—'} (${reg.natureza_desvio || '—'})`,
        'Medida': reg.nivel_aplicacao || '—',
        'Ocorrência': `${reg.ocorrencia_numero || 1}ª`,
        'Data Fato': formatarDataBR(reg.data_ocorrencia)
    };
}

// ==================== ALÇADA DA FILIAL (SUPERVISOR / COORDENADOR / GERENTE) ====================
export async function carregarAlcadaAdv(selecionados = {}) {
    const selSup = document.getElementById('rhAdvSupervisorDestino');
    const selCoord = document.getElementById('rhAdvCoordenadorDestino');
    const selGer = document.getElementById('rhAdvGerenteDestino');
    const boxCoord = document.getElementById('rhAdvCampoCoordenadorWrap');
    const hiddenExige = document.getElementById('rhAdvExigeCoordenador');

    const client = getSupabaseClient();
    if (!client) return __cacheAlcadaAdvFilial;

    const filialAtual = selecionados.filialId !== undefined && selecionados.filialId !== null
        ? parseInt(String(selecionados.filialId), 10)
        : getFilialAtual();

    if (selSup) selSup.innerHTML = '<option value="">Carregando supervisores...</option>';
    if (selCoord) selCoord.innerHTML = '<option value="">Carregando coordenadores...</option>';
    if (selGer) selGer.innerHTML = '<option value="">Carregando gerentes...</option>';

    try {
        const { data, error } = await client.rpc('sgc_listar_alcada_oc', {
            p_modulo_id: MODULO_ADV,
            p_filial_id: isNaN(filialAtual) ? null : filialAtual
        });
        if (error) throw error;

        const supervisores = (data && data.ok && Array.isArray(data.supervisores)) ? data.supervisores : [];
        const coordenadores = (data && data.ok && Array.isArray(data.coordenadores)) ? data.coordenadores : [];
        const gerentes = (data && data.ok && Array.isArray(data.gerentes)) ? data.gerentes : [];
        const filialTemCoord = Boolean(data && data.filial_tem_coordenador);

        __cacheAlcadaAdvFilial = {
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
                html += `<option value="${item.id}" data-nome="${escapeHtml(item.nome_completo)}" ${selected}>${escapeHtml(item.nome_completo)} — ${escapeHtml(item.cargo_nome)}${pinTag}</option>`;
            });
            sel.innerHTML = html;
        };

        preencher(selSup, supervisores, 'Qualquer Supervisor da Filial', selecionados.supervisorId || '');
        preencher(selGer, gerentes, 'Qualquer Gerente / Aprovador', selecionados.gerenteId || '');

        const usarCoord = selecionados.exigeCoordenador !== undefined
            ? Boolean(selecionados.exigeCoordenador)
            : filialTemCoord;

        if (filialTemCoord || usarCoord) {
            if (boxCoord) boxCoord.classList.remove('hidden');
            if (selCoord) {
                let htmlCoord = '<option value="__QUALQUER__">Qualquer Coordenador da Filial</option>';
                htmlCoord += '<option value="__SEM_COORD__">Não exigir Coordenador (Supervisor → Gerente)</option>';
                coordenadores.forEach(item => {
                    const pinTag = item.possui_pin ? '' : ' [PIN pendente]';
                    const selected = selecionados.coordenadorId && String(selecionados.coordenadorId) === String(item.id) ? 'selected' : '';
                    htmlCoord += `<option value="${item.id}" data-nome="${escapeHtml(item.nome_completo)}" ${selected}>${escapeHtml(item.nome_completo)} — ${escapeHtml(item.cargo_nome)}${pinTag}</option>`;
                });
                selCoord.innerHTML = htmlCoord;
                if (!usarCoord) selCoord.value = '__SEM_COORD__';
                else if (selecionados.coordenadorId) selCoord.value = String(selecionados.coordenadorId);
                else selCoord.value = '__QUALQUER__';
            }
            if (hiddenExige) hiddenExige.value = usarCoord ? '1' : '0';
        } else {
            if (boxCoord) boxCoord.classList.add('hidden');
            if (selCoord) selCoord.innerHTML = '<option value="__SEM_COORD__" selected>Sem Coordenador na filial</option>';
            if (hiddenExige) hiddenExige.value = '0';
        }

        atualizarResumoFluxoModalAdv();
        return __cacheAlcadaAdvFilial;
    } catch (e) {
        console.warn('[RH Adv Workflow] Aviso ao carregar alçadas:', e.message || e);
        if (selSup) selSup.innerHTML = '<option value="">Qualquer Supervisor da Filial</option>';
        if (selGer) selGer.innerHTML = '<option value="">Qualquer Gerente / Aprovador</option>';
        if (boxCoord) boxCoord.classList.add('hidden');
        if (hiddenExige) hiddenExige.value = '0';
        atualizarResumoFluxoModalAdv();
        return __cacheAlcadaAdvFilial;
    }
}

export function atualizarResumoFluxoModalAdv() {
    const selCoord = document.getElementById('rhAdvCoordenadorDestino');
    const hiddenExige = document.getElementById('rhAdvExigeCoordenador');
    const aviso = document.getElementById('rhAdvResumoFluxoModal');
    const boxCoord = document.getElementById('rhAdvCampoCoordenadorWrap');

    const coordVisivel = boxCoord && !boxCoord.classList.contains('hidden');
    const exigeCoord = Boolean(coordVisivel && selCoord && selCoord.value !== '__SEM_COORD__');
    if (hiddenExige) hiddenExige.value = exigeCoord ? '1' : '0';

    if (!aviso) return;
    if (exigeCoord) {
        aviso.innerHTML = '<i class="fas fa-shield-alt text-fuchsia-400 mr-1.5"></i><strong>Fluxo (4 Níveis):</strong> 1º Aplicador (PIN) → 2º Supervisor (PIN) → 3º Coordenador (PIN) → 4º Gerente (Aprovação + PIN) → Impressão p/ assinatura do Colaborador.';
    } else {
        const notaFilial = !__cacheAlcadaAdvFilial.filial_tem_coordenador
            ? ' <span class="text-slate-500">(Filial sem Coordenador cadastrado)</span>'
            : '';
        aviso.innerHTML = `<i class="fas fa-shield-alt text-fuchsia-400 mr-1.5"></i><strong>Fluxo da Filial:</strong> 1º Aplicador (PIN) → 2º Supervisor (PIN) → 3º Gerente (Aprovação + PIN) → Impressão p/ assinatura do Colaborador.${notaFilial}`;
    }
}

// ==================== SELOS DE ASSINATURA NA TABELA ====================
export function renderizarSeloAssinaturasTabelaAdv(reg) {
    const st = reg.status_aprovacao || 'Aprovada';
    const temCoord = advUsaCoordenador(reg);
    const solicOk = Boolean(reg.solicitante_assinado_em || reg.solicitante_assinatura_cod);
    const supOk = Boolean(reg.supervisor_assinado_em || reg.supervisor_assinatura_cod);
    const coordOk = Boolean(reg.coordenador_assinado_em || reg.coordenador_assinatura_cod);
    const gerOk = Boolean(reg.gerente_assinado_em || reg.gerente_assinatura_cod);

    // Registro legado já aprovado antes da Fase 5 (sem assinaturas digitais)
    if (st === 'Aprovada' && !solicOk && !supOk && !gerOk) {
        return '<div class="text-[10px] text-slate-500 mt-1">Registro anterior à assinatura digital</div>';
    }

    const chip = (ok, pend, txt, title) => {
        let cls = 'bg-slate-800/80 text-slate-500 border-slate-700';
        let ic = 'fa-clock';
        if (ok) { cls = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'; ic = 'fa-check'; }
        else if (pend) { cls = 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/40'; ic = 'fa-signature'; }
        return `<span title="${escapeHtml(title)}" class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${cls}"><i class="fas ${ic} text-[8.5px]"></i>${txt}</span>`;
    };

    return `
        <div class="flex items-center justify-center gap-1 mt-1.5 flex-wrap">
            ${chip(solicOk, st === 'Rascunho' || st === 'Reprovada', 'Aplic.', solicOk ? `Aplicador assinou (${reg.solicitante_assinatura_cod || 'OK'})` : 'Aguardando assinatura do Aplicador')}
            ${chip(supOk, st === 'Aguardando Supervisor', 'Sup.', supOk ? `Supervisor assinou (${reg.supervisor_assinatura_cod || 'OK'})` : 'Aguardando confirmação do Supervisor')}
            ${temCoord ? chip(coordOk, st === 'Aguardando Coordenador', 'Coord.', coordOk ? `Coordenador assinou (${reg.coordenador_assinatura_cod || 'OK'})` : 'Aguardando confirmação do Coordenador') : ''}
            ${chip(gerOk, st === 'Aguardando Assinatura' || st === 'Aguardando Aprovação', 'Ger.', gerOk ? `Gerente assinou (${reg.gerente_assinatura_cod || 'OK'})` : (st === 'Aguardando Assinatura' ? 'Aprovada — aguardando PIN do Gerente' : 'Aguardando aprovação do Gerente'))}
        </div>`;
}

// ==================== FICHA EXECUTIVA, STEPPER & AÇÕES ====================
export function renderizarPainelWorkflowAdv(reg, assinaturas = []) {
    const niveis = obterNiveisAdv();
    const u = window.currentUser || {};
    const st = reg.status_aprovacao || 'Aprovada';

    const ativas = (assinaturas || []).filter(a => !a.revogada);
    const assSolic = [...ativas].reverse().find(a => a.papel_assinante === 'SOLICITANTE') || null;
    const assSup = [...ativas].reverse().find(a => a.papel_assinante === 'SUPERVISOR')
        || (reg.supervisor_assinatura_cod && reg.supervisor_assinatura_cod === reg.solicitante_assinatura_cod ? assSolic : null);
    const assCoord = [...ativas].reverse().find(a => a.papel_assinante === 'COORDENADOR')
        || (reg.coordenador_assinatura_cod && reg.coordenador_assinatura_cod === reg.solicitante_assinatura_cod ? assSolic : null);
    const assGer = [...ativas].reverse().find(a => a.papel_assinante === 'GERENTE') || null;

    const temCoord = advUsaCoordenador(reg, ativas);

    const solicOk = Boolean(assSolic || reg.solicitante_assinado_em || reg.solicitante_assinatura_cod);
    const supOk = Boolean(assSup || reg.supervisor_assinado_em || reg.supervisor_assinatura_cod);
    const coordOk = Boolean(assCoord || reg.coordenador_assinado_em || reg.coordenador_assinatura_cod);
    const gerAprovOk = Boolean(reg.aprovado_por && reg.data_aprovacao) || Boolean(assGer);
    const gerAssinOk = Boolean(assGer || reg.gerente_assinado_em || reg.gerente_assinatura_cod);

    const isLegadoAprovado = (st === 'Aprovada' && !solicOk && !supOk && !gerAssinOk);
    const isCancelada = st === 'Cancelada';
    const isReprovada = st === 'Reprovada';

    const isDonoOuAdmin = niveis.isAdmin
        || (reg.solicitante_usuario_id && Number(reg.solicitante_usuario_id) === Number(u.id))
        || (reg.solicitante_username && u.username && String(reg.solicitante_username).toUpperCase() === String(u.username).toUpperCase())
        || (!reg.solicitante_usuario_id && niveis.criar);

    let acoesHtml = '';
    if (!isCancelada && !isLegadoAprovado) {
        if (!solicOk || st === 'Rascunho' || isReprovada) {
            if (niveis.assinarSolicitante && isDonoOuAdmin) {
                const rotulo = niveis.nivelCargo === 'SUPERVISOR'
                    ? 'Assinar como Aplicador / Supervisor (PIN)'
                    : 'Assinar como Aplicador (PIN)';
                acoesHtml += `
                    <button type="button" onclick="window.assinarAdvComoSolicitante(${reg.id})" class="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition flex items-center gap-2">
                        <i class="fas fa-signature"></i> ${rotulo}
                    </button>`;
            } else {
                acoesHtml += `<span class="text-xs text-amber-300"><i class="fas fa-clock mr-1"></i>Aguardando assinatura digital do aplicador (${escapeHtml(reg.aplicado_por || reg.created_by || '—')}).</span>`;
            }
        } else if (st === 'Aguardando Supervisor') {
            if (niveis.assinarSupervisor) {
                const prox = temCoord ? 'Coordenador' : 'Gerente';
                acoesHtml += `
                    <button type="button" onclick="window.assinarAdvComoSupervisor(${reg.id})" class="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition flex items-center gap-2">
                        <i class="fas fa-signature"></i> Confirmar e Assinar (Supervisor → ${prox})
                    </button>
                    <button type="button" onclick="window.reprovarAdvWorkflow(${reg.id}, 'SUPERVISOR')" class="px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-bold transition flex items-center gap-1.5">
                        <i class="fas fa-times-circle"></i> Devolver
                    </button>`;
            } else {
                const dest = reg.supervisor_destino_nome ? ` (${escapeHtml(reg.supervisor_destino_nome)})` : '';
                acoesHtml += `<span class="text-xs text-sky-300"><i class="fas fa-user-check mr-1"></i>Assinada pelo aplicador. Aguardando confirmação e assinatura do Supervisor${dest}.</span>`;
            }
        } else if (st === 'Aguardando Coordenador') {
            if (niveis.assinarCoordenador) {
                acoesHtml += `
                    <button type="button" onclick="window.assinarAdvComoCoordenador(${reg.id})" class="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition flex items-center gap-2">
                        <i class="fas fa-signature"></i> Confirmar e Assinar (Coordenador → Gerente)
                    </button>
                    <button type="button" onclick="window.reprovarAdvWorkflow(${reg.id}, 'COORDENADOR')" class="px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-bold transition flex items-center gap-1.5">
                        <i class="fas fa-times-circle"></i> Devolver
                    </button>`;
            } else {
                const dest = reg.coordenador_destino_nome ? ` (${escapeHtml(reg.coordenador_destino_nome)})` : '';
                acoesHtml += `<span class="text-xs text-indigo-300"><i class="fas fa-user-tie mr-1"></i>Validada pelo Supervisor. Aguardando confirmação do Coordenador${dest}.</span>`;
            }
        } else if (st === 'Aguardando Aprovação') {
            if (niveis.aprovar) {
                acoesHtml += `
                    <button type="button" onclick="window.aprovarAdvGerente(${reg.id})" class="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold transition flex items-center gap-2">
                        <i class="fas fa-check-double"></i> Aprovar Medida (Gerente)
                    </button>
                    <button type="button" onclick="window.reprovarAdvWorkflow(${reg.id}, 'GERENTE')" class="px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-bold transition flex items-center gap-1.5">
                        <i class="fas fa-times-circle"></i> Reprovar / Devolver
                    </button>`;
            } else {
                const dest = reg.gerente_destino_nome ? ` (${escapeHtml(reg.gerente_destino_nome)})` : '';
                acoesHtml += `<span class="text-xs text-amber-300"><i class="fas fa-hourglass-half mr-1"></i>Validada pela liderança. Aguardando aprovação do Gerente${dest}.</span>`;
            }
        } else if (st === 'Aguardando Assinatura') {
            if (niveis.assinarGerente) {
                acoesHtml += `
                    <button type="button" onclick="window.assinarAdvComoGerente(${reg.id})" class="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition flex items-center gap-2 shadow-lg shadow-violet-900/40">
                        <i class="fas fa-file-signature"></i> Confirmar e Assinar Medida (Gerente)
                    </button>
                    ${niveis.aprovar ? `
                        <button type="button" onclick="window.reprovarAdvWorkflow(${reg.id}, 'GERENTE')" class="px-3 py-2 rounded-lg bg-slate-800 hover:bg-rose-950 border border-rose-500/40 text-rose-300 text-xs font-bold transition flex items-center gap-1.5">
                            <i class="fas fa-undo"></i> Devolver
                        </button>` : ''}`;
            } else {
                acoesHtml += `<span class="text-xs text-fuchsia-300"><i class="fas fa-signature mr-1"></i>Aprovada por <strong>${escapeHtml(reg.aprovado_por || 'Gerência')}</strong>. Aguardando confirmação de assinatura digital do Gerente.</span>`;
            }
        } else if (st === 'Aprovada' && gerAssinOk) {
            acoesHtml += `<span class="text-xs text-emerald-300 font-semibold"><i class="fas fa-shield-alt mr-1"></i>Medida disciplinar aprovada e assinada digitalmente. Pronta para imprimir e colher ciência do colaborador.</span>`;
        }

        if (isReprovada && (isDonoOuAdmin || niveis.aprovar)) {
            acoesHtml += `
                <button type="button" onclick="window.fecharFichaAdvertenciaRH(); window.abrirModalAdvertenciaRH(${reg.id});" class="px-3 py-2 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-sky-300 text-xs font-bold transition flex items-center gap-1.5">
                    <i class="fas fa-edit"></i> Ajustar Registro
                </button>`;
        }
    }

    if (isLegadoAprovado) {
        return `
            <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-4 text-xs text-slate-300 flex items-center justify-between flex-wrap gap-2">
                <div>
                    <strong class="text-emerald-300"><i class="fas fa-check-circle mr-1"></i> Registro histórico aprovado</strong>
                    <span class="text-slate-400 ml-1">(emitido antes da ativação das assinaturas digitais — impressão e anexo de PDF disponíveis normalmente).</span>
                </div>
            </div>`;
    }

    const stepBox = (idx, titulo, sub, done, active, erro = false) => {
        let boxCls = 'bg-slate-950/60 border-slate-800 opacity-70';
        let numCls = 'bg-slate-800 text-slate-400';
        if (erro) { boxCls = 'bg-rose-500/10 border-rose-500/45 opacity-100'; numCls = 'bg-rose-600 text-white'; }
        else if (done) { boxCls = 'bg-emerald-500/10 border-emerald-500/40 opacity-100'; numCls = 'bg-emerald-600 text-white'; }
        else if (active) { boxCls = 'bg-violet-500/10 border-violet-500/50 opacity-100'; numCls = 'bg-violet-600 text-white'; }

        return `
            <div class="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border ${boxCls}">
                <div class="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold flex-shrink-0 ${numCls}">
                    ${done ? '<i class="fas fa-check"></i>' : idx}
                </div>
                <div class="min-w-0">
                    <div class="text-[11px] font-bold text-white leading-tight">${escapeHtml(titulo)}</div>
                    <div class="text-[10px] text-slate-400 truncate mt-0.5">${escapeHtml(sub)}</div>
                </div>
            </div>`;
    };

    const steps = [
        { titulo: 'Aplicador', sub: solicOk ? (reg.aplicado_por || 'Assinado') : 'Assinatura c/ PIN', done: solicOk && !isReprovada, active: !solicOk && !isCancelada, erro: isReprovada },
        { titulo: 'Supervisor', sub: supOk ? (reg.supervisor_nome || 'Assinado') : (reg.supervisor_destino_nome || 'Confirmação c/ PIN'), done: supOk && !isReprovada, active: st === 'Aguardando Supervisor', erro: false },
        ...(temCoord ? [{ titulo: 'Coordenador', sub: coordOk ? (reg.coordenador_nome || 'Assinado') : (reg.coordenador_destino_nome || 'Confirmação c/ PIN'), done: coordOk && !isReprovada, active: st === 'Aguardando Coordenador', erro: false }] : []),
        { titulo: 'Aprovação Gerente', sub: gerAprovOk ? (reg.aprovado_por || 'Aprovada') : (isReprovada ? 'Reprovada' : (reg.gerente_destino_nome || 'Análise gerencial')), done: gerAprovOk && !isReprovada && !['Rascunho', 'Aguardando Supervisor', 'Aguardando Coordenador'].includes(st), active: st === 'Aguardando Aprovação', erro: isReprovada },
        { titulo: 'Assinatura Gerente', sub: gerAssinOk ? 'Liberada p/ Carta' : (st === 'Aguardando Assinatura' ? 'Aguardando PIN' : 'Pendente'), done: gerAssinOk && !isReprovada, active: st === 'Aguardando Assinatura', erro: isCancelada }
    ];

    const cardAssinatura = (titulo, ass, nomeFallback, codFallback, dataFallback, txtPend) => {
        const tem = Boolean(ass || codFallback || dataFallback);
        if (!tem) {
            return `
                <div class="bg-slate-950/70 border border-dashed border-slate-700 rounded-lg p-3">
                    <div class="flex items-center justify-between gap-2 mb-1.5">
                        <span class="text-[10.5px] font-bold uppercase text-slate-400">${titulo}</span>
                        <span class="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[9.5px] font-bold">Pendente</span>
                    </div>
                    <div class="text-[11.5px] text-slate-400">${escapeHtml(txtPend)}</div>
                </div>`;
        }
        const nome = (ass && ass.nome_assinante) || nomeFallback || '—';
        const cpf = (ass && ass.cpf_mascarado) ? ` • CPF ${ass.cpf_mascarado}` : '';
        const cargo = (ass && ass.cargo_na_data) ? ass.cargo_na_data : '';
        const cod = (ass && ass.codigo_verificacao) || codFallback || '';
        const dt = fmtDataHoraAdv((ass && ass.assinado_em) || dataFallback);
        const rubrica = (ass && ass.rubrica_url)
            ? `<div class="bg-white rounded px-2 py-1 mb-2 inline-flex items-center justify-center min-h-[42px] max-w-[200px]"><img src="${escapeHtml(ass.rubrica_url)}" alt="Rubrica" class="max-h-[38px] max-w-full object-contain"></div>`
            : '';

        return `
            <div class="bg-slate-950/80 border border-emerald-500/35 rounded-lg p-3">
                <div class="flex items-center justify-between gap-2 mb-1.5">
                    <span class="text-[10.5px] font-bold uppercase text-slate-400">${titulo}</span>
                    <span class="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[9.5px] font-bold"><i class="fas fa-check-circle mr-0.5"></i>Assinado</span>
                </div>
                ${rubrica}
                <div class="text-xs font-bold text-white">${escapeHtml(nome)}</div>
                <div class="text-[11px] text-slate-400">${escapeHtml(cargo)}${escapeHtml(cpf)}</div>
                <div class="text-[10.5px] text-slate-400 mt-0.5">Em ${escapeHtml(dt)}</div>
                ${cod ? `<div class="font-mono text-[10.5px] text-sky-400 font-bold mt-1">Cód: ${escapeHtml(cod)}</div>` : ''}
            </div>`;
    };

    const cards = [
        cardAssinatura('1. Aplicador / Emissor', assSolic, reg.aplicado_por || reg.created_by, reg.solicitante_assinatura_cod, reg.solicitante_assinado_em, `Aplicador: ${reg.aplicado_por || reg.created_by || '—'} — aguardando PIN.`),
        cardAssinatura('2. Supervisor', assSup, reg.supervisor_nome || reg.supervisor_destino_nome, reg.supervisor_assinatura_cod, reg.supervisor_assinado_em, st === 'Aguardando Supervisor' ? `Aguardando confirmação e PIN do Supervisor${reg.supervisor_destino_nome ? ` (${reg.supervisor_destino_nome})` : ''}.` : 'Aguardando assinatura do aplicador.'),
        ...(temCoord ? [cardAssinatura('3. Coordenador', assCoord, reg.coordenador_nome || reg.coordenador_destino_nome, reg.coordenador_assinatura_cod, reg.coordenador_assinado_em, st === 'Aguardando Coordenador' ? `Aguardando confirmação e PIN do Coordenador${reg.coordenador_destino_nome ? ` (${reg.coordenador_destino_nome})` : ''}.` : 'Aguardando validação do Supervisor.')] : []),
        cardAssinatura(`${temCoord ? '4' : '3'}. Gerência (Aprovação)`, assGer, reg.aprovado_por || reg.gerente_destino_nome, reg.gerente_assinatura_cod, reg.gerente_assinado_em, st === 'Aguardando Assinatura' ? `Aprovada por ${reg.aprovado_por || 'Gerência'} em ${fmtDataHoraAdv(reg.data_aprovacao)} — aguardando PIN.` : 'Aguardando aprovação gerencial.')
    ];

    const gridStepsCls = temCoord ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';
    const gridCardsCls = temCoord ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1 md:grid-cols-3';

    return `
        <div class="bg-slate-950/75 border border-sky-500/25 rounded-xl p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-xs font-bold uppercase tracking-wider text-sky-400">
                    <i class="fas fa-tasks mr-1.5"></i>Fluxo de Níveis &amp; Assinaturas Digitais
                </span>
                <span class="text-[11px] text-slate-400">
                    ${temCoord ? 'Alçada completa (c/ Coordenador)' : 'Alçada direta (Aplicador → Supervisor → Gerente)'}
                </span>
            </div>

            <div class="grid ${gridStepsCls} gap-2">
                ${steps.map((s, i) => stepBox(i + 1, s.titulo, s.sub, s.done, s.active, s.erro)).join('')}
            </div>

            ${isReprovada && reg.motivo_reprovacao ? `
                <div class="bg-rose-500/15 border border-rose-500/40 rounded-lg p-3 text-xs text-rose-100">
                    <strong class="text-rose-300"><i class="fas fa-ban mr-1"></i>Devolvida / Reprovada por ${escapeHtml(reg.reprovado_por || 'Liderança')}</strong>
                    ${reg.reprovado_em ? `<span class="text-rose-300/80 text-[11px]"> em ${escapeHtml(fmtDataHoraAdv(reg.reprovado_em))}</span>` : ''}
                    <div class="mt-1 text-white">Motivo: ${escapeHtml(reg.motivo_reprovacao)}</div>
                </div>` : ''}

            <div class="grid ${gridCardsCls} gap-3">
                ${cards.join('')}
            </div>

            ${acoesHtml ? `<div class="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-800">${acoesHtml}</div>` : ''}
        </div>`;
}

export async function abrirFichaAdvertenciaRH(id) {
    const client = getSupabaseClient();
    let reg = (advState.advertencias || []).find(a => String(a.id) === String(id)) || null;
    if (client) {
        try {
            const { data: fresh } = await client.from('rh_advertencias').select('*').eq('id', id).maybeSingle();
            if (fresh) reg = fresh;
        } catch (e) {}
    }
    if (!reg) return;
    __advFichaAtual = reg;

    const modal = document.getElementById('modalFichaAdvertenciaRH');
    const titulo = document.getElementById('fichaAdvTitulo');
    const subtitulo = document.getElementById('fichaAdvSubtitulo');
    const conteudo = document.getElementById('fichaAdvConteudo');
    const btnEditar = document.getElementById('btnEditarAdvFicha');
    const btnPdf = document.getElementById('btnPdfAdvFicha');
    if (!modal || !conteudo) return;

    const niveis = obterNiveisAdv();
    const assinaturas = typeof window.obterAssinaturasDocumento === 'function'
        ? await window.obterAssinaturasDocumento(DOC_TIPO_ADV, String(reg.id), false)
        : [];
    const painelWorkflow = renderizarPainelWorkflowAdv(reg, assinaturas);

    if (titulo) {
        titulo.innerHTML = `<i class="fas fa-gavel text-amber-400"></i> Medida #${reg.id} — ${escapeHtml(reg.nivel_aplicacao || 'Advertência')}`;
    }
    if (subtitulo) {
        subtitulo.textContent = `${reg.colaborador_nome || '—'}  •  ${reg.codigo_desvio || '—'} (${reg.natureza_desvio || '—'})  •  Aplicador: ${reg.aplicado_por || reg.created_by || '—'}`;
    }

    const stAprov = reg.status_aprovacao || 'Aprovada';
    if (btnEditar) {
        const bloqueada = !niveis.isAdmin && !niveis.aprovar && ['Aguardando Supervisor', 'Aguardando Coordenador', 'Aguardando Aprovação', 'Aguardando Assinatura', 'Aprovada'].includes(stAprov);
        btnEditar.style.display = (niveis.editar && !bloqueada) ? 'inline-flex' : 'none';
    }
    if (btnPdf) {
        const temPdf = Boolean(reg.arquivo_assinado_url || reg.arquivo_assinado_path);
        btnPdf.innerHTML = temPdf
            ? '<i class="fas fa-file-pdf mr-1"></i> Abrir PDF Assinado'
            : '<i class="fas fa-upload mr-1"></i> Importar PDF Assinado';
        btnPdf.onclick = () => temPdf ? window.visualizarPdfAdvertenciaRH(reg.id) : window.abrirUploadPdfAdvertenciaRH(reg.id);
    }

    const blocoSusp = (reg.nivel_aplicacao && reg.nivel_aplicacao.includes('Suspensão') && reg.dias_suspensao > 0)
        ? `<div class="bg-orange-500/10 border border-orange-500/30 rounded-lg p-3 text-xs text-orange-200">
                <strong><i class="fas fa-ban mr-1"></i>Suspensão Disciplinar:</strong> ${reg.dias_suspensao} dia(s) • Início: ${formatarDataBR(reg.data_inicio_suspensao)} • Retorno: ${formatarDataBR(reg.data_retorno_suspensao)}
           </div>`
        : '';

    conteudo.innerHTML = `
        ${painelWorkflow}

        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-4 text-xs">
            <div>
                <div class="text-[10px] uppercase font-bold text-slate-500">Colaborador</div>
                <div class="text-white font-bold mt-0.5">${escapeHtml(reg.colaborador_nome || '—')}</div>
                <div class="text-[11px] text-slate-400">${reg.colaborador_matricula ? `Mat: ${escapeHtml(reg.colaborador_matricula)} • ` : ''}${escapeHtml(reg.colaborador_funcao || '—')}</div>
            </div>
            <div>
                <div class="text-[10px] uppercase font-bold text-slate-500">Enquadramento</div>
                <div class="text-amber-300 font-mono font-bold mt-0.5">${escapeHtml(reg.codigo_desvio || '—')}</div>
                <div class="mt-0.5">${getBadgeNatureza(reg.natureza_desvio, reg.subnivel_desvio)} • <strong class="text-white">${reg.ocorrencia_numero || 1}ª</strong></div>
            </div>
            <div>
                <div class="text-[10px] uppercase font-bold text-slate-500">Datas / Local</div>
                <div class="text-slate-200 mt-0.5">Fato: <strong>${formatarDataBR(reg.data_ocorrencia)}</strong></div>
                <div class="text-slate-400 text-[11px]">Aplic.: ${formatarDataBR(reg.data_aplicacao)} • ${escapeHtml(reg.cidade_emissao || 'Mucuri/BA')}</div>
            </div>
            <div>
                <div class="text-[10px] uppercase font-bold text-slate-500">Status &amp; Ciência Colab.</div>
                <div class="mt-1">${getBadgeStatusAprovacao(stAprov)}</div>
                <div class="text-[11px] text-slate-400 mt-1">Colab.: <strong class="text-slate-200">${escapeHtml(reg.status_assinatura || 'Pendente Assinatura')}</strong></div>
            </div>
        </div>

        ${blocoSusp}

        <div class="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
            <div class="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                <i class="fas fa-align-left mr-1"></i> Descrição do Desvio &amp; Relato Detalhado
            </div>
            <div class="text-xs text-slate-300 font-semibold">${escapeHtml(reg.descricao_desvio || '—')}</div>
            <div class="text-xs text-slate-200 whitespace-pre-line leading-relaxed bg-slate-900/80 border border-slate-800 rounded-lg p-3">${escapeHtml(reg.relato_detalhado || '—')}</div>
            <div class="grid grid-cols-2 md:grid-cols-4 gap-2 pt-2 text-[11px] text-slate-400">
                <div><strong>Placa/Equip.:</strong> ${escapeHtml(reg.placa_equipamento || '—')}</div>
                <div><strong>Local/Fazenda:</strong> ${escapeHtml(reg.local_ocorrencia || '—')}</div>
                <div><strong>Testemunha 1:</strong> ${escapeHtml(reg.testemunha_1 || '—')}</div>
                <div><strong>Testemunha 2:</strong> ${escapeHtml(reg.testemunha_2 || '—')}</div>
            </div>
            ${reg.observacoes ? `<div class="text-[11px] text-slate-400 pt-1 border-t border-slate-800"><strong>Obs. RH:</strong> ${escapeHtml(reg.observacoes)}</div>` : ''}
        </div>
    `;

    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

export function fecharFichaAdvertenciaRH() {
    const modal = document.getElementById('modalFichaAdvertenciaRH');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
}

export function editarAdvDaFichaRH() {
    const reg = __advFichaAtual;
    fecharFichaAdvertenciaRH();
    if (reg && typeof window.abrirModalAdvertenciaRH === 'function') {
        window.abrirModalAdvertenciaRH(reg.id);
    }
}

export function imprimirAdvDaFichaRH() {
    const reg = __advFichaAtual;
    if (reg && typeof window.imprimirTermoAdvertenciaRH === 'function') {
        window.imprimirTermoAdvertenciaRH(reg.id);
    }
}

async function sincronizarTelaAposAcaoAdv(advId) {
    if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') {
        await window.atualizarIndicadorAssinaturaHeader();
    }
    if (window.__paginaAtualSGC === 'rh_advertencias' && typeof window.carregarAdvertenciasRH === 'function') {
        await window.carregarAdvertenciasRH();
    }
    const modalFicha = document.getElementById('modalFichaAdvertenciaRH');
    if (modalFicha && !modalFicha.classList.contains('hidden')) {
        await abrirFichaAdvertenciaRH(advId);
    }
}

// ==================== AÇÃO 1: ASSINAR COMO APLICADOR / SOLICITANTE ====================
export async function assinarAdvComoSolicitante(advId) {
    const client = getSupabaseClient();
    if (!client) return;

    const { data: reg, error } = await client.from('rh_advertencias').select('*').eq('id', advId).single();
    if (error || !reg) {
        notificarAdv('Registro disciplinar não encontrado.', 'error');
        return;
    }

    if (typeof window.solicitarAssinaturaDigital !== 'function') {
        notificarAdv('Motor de assinatura digital não carregado. Recarregue a página.', 'error');
        return;
    }

    const niveis = obterNiveisAdv();
    const tituloDoc = niveis.nivelCargo === 'SUPERVISOR'
        ? `Medida #${reg.id} (${reg.colaborador_nome}) — Aplicador / Supervisor`
        : `Medida #${reg.id} (${reg.colaborador_nome}) — Assinatura do Aplicador`;

    const assinatura = await window.solicitarAssinaturaDigital({
        moduloId: MODULO_ADV,
        documentoTipo: DOC_TIPO_ADV,
        documentoId: String(reg.id),
        papelAssinante: 'SOLICITANTE',
        tituloDocumento: tituloDoc,
        resumoDados: montarResumoAdv(reg),
        payloadOficial: montarPayloadOficialAdv(reg)
    });

    if (!assinatura || !assinatura.codigo_verificacao) return;

    const { data: pos } = await client.from('rh_advertencias').select('*').eq('id', reg.id).single();
    const stPos = pos?.status_aprovacao || 'Aguardando Supervisor';
    const msgDest = stPos === 'Aguardando Supervisor'
        ? 'encaminhada para confirmação do Supervisor'
        : (stPos === 'Aguardando Coordenador' ? 'encaminhada para confirmação do Coordenador' : 'encaminhada para aprovação do Gerente');

    notificarAdv(`Medida #${reg.id} assinada e ${msgDest}!`, 'success');
    await sincronizarTelaAposAcaoAdv(reg.id);
}

// ==================== AÇÃO 2: CONFIRMAR E ASSINAR COMO SUPERVISOR ====================
export async function assinarAdvComoSupervisor(advId) {
    const niveis = obterNiveisAdv();
    if (!niveis.assinarSupervisor) {
        notificarAdv('Apenas usuários de nível Supervisor (ou superior) podem assinar esta etapa.', 'error');
        return;
    }

    const client = getSupabaseClient();
    if (!client) return;

    const { data: reg, error } = await client.from('rh_advertencias').select('*').eq('id', advId).single();
    if (error || !reg) {
        notificarAdv('Registro disciplinar não encontrado.', 'error');
        return;
    }

    if (!reg.solicitante_assinado_em && !reg.solicitante_assinatura_cod) {
        notificarAdv('Esta medida precisa primeiro da assinatura digital do Aplicador.', 'warning');
        return;
    }

    const assinatura = await window.solicitarAssinaturaDigital({
        moduloId: MODULO_ADV,
        documentoTipo: DOC_TIPO_ADV,
        documentoId: String(reg.id),
        papelAssinante: 'SUPERVISOR',
        tituloDocumento: `Medida #${reg.id} (${reg.colaborador_nome}) — Assinatura do Supervisor`,
        resumoDados: montarResumoAdv(reg),
        payloadOficial: montarPayloadOficialAdv(reg)
    });

    if (!assinatura || !assinatura.codigo_verificacao) return;

    const { data: pos } = await client.from('rh_advertencias').select('status_aprovacao').eq('id', reg.id).single();
    const prox = pos?.status_aprovacao === 'Aguardando Coordenador' ? 'encaminhada ao Coordenador' : 'encaminhada para aprovação do Gerente';

    notificarAdv(`Medida #${reg.id} confirmada pelo Supervisor e ${prox}!`, 'success');
    await sincronizarTelaAposAcaoAdv(reg.id);
}

// ==================== AÇÃO 3: CONFIRMAR E ASSINAR COMO COORDENADOR ====================
export async function assinarAdvComoCoordenador(advId) {
    const niveis = obterNiveisAdv();
    if (!niveis.assinarCoordenador) {
        notificarAdv('Apenas usuários de nível Coordenador (ou superior) podem assinar esta etapa.', 'error');
        return;
    }

    const client = getSupabaseClient();
    if (!client) return;

    const { data: reg, error } = await client.from('rh_advertencias').select('*').eq('id', advId).single();
    if (error || !reg) {
        notificarAdv('Registro disciplinar não encontrado.', 'error');
        return;
    }

    const assinatura = await window.solicitarAssinaturaDigital({
        moduloId: MODULO_ADV,
        documentoTipo: DOC_TIPO_ADV,
        documentoId: String(reg.id),
        papelAssinante: 'COORDENADOR',
        tituloDocumento: `Medida #${reg.id} (${reg.colaborador_nome}) — Assinatura do Coordenador`,
        resumoDados: montarResumoAdv(reg),
        payloadOficial: montarPayloadOficialAdv(reg)
    });

    if (!assinatura || !assinatura.codigo_verificacao) return;

    notificarAdv(`Medida #${reg.id} assinada pelo Coordenador e enviada para aprovação do Gerente!`, 'success');
    await sincronizarTelaAposAcaoAdv(reg.id);
}

// ==================== AÇÃO 4: APROVAÇÃO DO GERENTE -> AGUARDANDO ASSINATURA ====================
export async function aprovarAdvGerente(advId) {
    const niveis = obterNiveisAdv();
    if (!niveis.aprovar) {
        notificarAdv('Seu perfil não possui permissão "Aprovar" (Gerente) em Advertências.', 'error');
        return;
    }

    const client = getSupabaseClient();
    if (!client) return;

    const { data: reg, error } = await client.from('rh_advertencias').select('*').eq('id', advId).single();
    if (error || !reg) {
        notificarAdv('Registro disciplinar não encontrado.', 'error');
        return;
    }

    if (!reg.solicitante_assinado_em && !reg.solicitante_assinatura_cod) {
        notificarAdv('Esta medida ainda precisa da assinatura digital do Aplicador.', 'warning');
        return;
    }
    if (reg.status_aprovacao === 'Aguardando Supervisor') {
        notificarAdv('Esta medida ainda aguarda a confirmação e assinatura do Supervisor.', 'warning');
        return;
    }
    if (reg.status_aprovacao === 'Aguardando Coordenador') {
        notificarAdv('Esta medida ainda aguarda a confirmação e assinatura do Coordenador.', 'warning');
        return;
    }

    let confirmar = true;
    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            title: `Aprovar Medida #${reg.id}?`,
            html: `<div style="text-align:left; font-size:13px; color:#cbd5e1; line-height:1.5;">
                <div><strong>Colaborador:</strong> ${escapeHtml(reg.colaborador_nome)}</div>
                <div><strong>Desvio:</strong> ${escapeHtml(reg.codigo_desvio)} (${escapeHtml(reg.natureza_desvio)}) • ${reg.ocorrencia_numero || 1}ª ocorrência</div>
                <div><strong>Medida:</strong> <span style="color:#fbbf24; font-weight:700;">${escapeHtml(reg.nivel_aplicacao)}</span></div>
                ${reg.supervisor_nome ? `<div><strong>Supervisor:</strong> ${escapeHtml(reg.supervisor_nome)}</div>` : ''}
                ${reg.coordenador_nome ? `<div><strong>Coordenador:</strong> ${escapeHtml(reg.coordenador_nome)}</div>` : ''}
                <hr style="border-color:#334155; margin:10px 0;">
                <div>Ao aprovar, a medida entrará em <strong>Aguardando Assinatura</strong> e ficará na sua caixa de <strong>Pendentes</strong> aguardando sua confirmação com PIN.</div>
            </div>`,
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'Sim, Aprovar Medida',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#0f766e',
            cancelButtonColor: '#334155',
            background: '#0f172a',
            color: '#f8fafc'
        });
        confirmar = res.isConfirmed;
    }

    if (!confirmar) return;

    const nomeGerente = getUsuarioLogadoNome();
    const gerenteId = window.currentUser ? Number(window.currentUser.id) : null;
    const agora = new Date().toISOString();

    try {
        const { error: updErr } = await client
            .from('rh_advertencias')
            .update({
                status_aprovacao: 'Aguardando Assinatura',
                aprovado_por: nomeGerente,
                aprovado_por_id: gerenteId,
                data_aprovacao: agora,
                reprovado_por: null,
                reprovado_em: null,
                motivo_reprovacao: null,
                updated_by: nomeGerente,
                updated_at: agora
            })
            .eq('id', reg.id);
        if (updErr) throw updErr;

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria(
                'RH - Advertências',
                'Aprovação Gerencial (Medida Disciplinar)',
                `Medida #${reg.id} (${reg.nivel_aplicacao} — ${reg.colaborador_nome}) aprovada por ${nomeGerente}; aguardando assinatura digital.`,
                'Info'
            );
        }

        await sincronizarTelaAposAcaoAdv(reg.id);

        if (niveis.assinarGerente && typeof Swal !== 'undefined') {
            const prox = await Swal.fire({
                title: 'Aprovação Gerencial Registrada!',
                text: `A medida #${reg.id} está em "Aguardando Assinatura" na sua caixa de Pendentes. Deseja confirmar sua assinatura digital com PIN agora?`,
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
                await assinarAdvComoGerente(reg.id);
            }
        } else {
            notificarAdv(`Medida #${reg.id} aprovada! Aguardando confirmação de assinatura digital.`, 'success');
        }
    } catch (err) {
        console.error('[RH Adv Workflow] Erro ao aprovar:', err);
        notificarAdv('Erro ao aprovar medida: ' + err.message, 'error');
    }
}

// ==================== AÇÃO 5: CONFIRMAR E ASSINAR COMO GERENTE ====================
export async function assinarAdvComoGerente(advId) {
    const niveis = obterNiveisAdv();
    if (!niveis.assinarGerente) {
        notificarAdv('Seu perfil não possui permissão "Assinar" (Gerente) em Advertências.', 'error');
        return;
    }

    const client = getSupabaseClient();
    if (!client) return;

    const { data: reg, error } = await client.from('rh_advertencias').select('*').eq('id', advId).single();
    if (error || !reg) {
        notificarAdv('Registro disciplinar não encontrado.', 'error');
        return;
    }

    if (reg.status_aprovacao !== 'Aguardando Assinatura' && reg.status_aprovacao !== 'Aguardando Aprovação') {
        notificarAdv(`Esta medida está em "${reg.status_aprovacao}" e não aguarda assinatura gerencial.`, 'warning');
        return;
    }

    const assinatura = await window.solicitarAssinaturaDigital({
        moduloId: MODULO_ADV,
        documentoTipo: DOC_TIPO_ADV,
        documentoId: String(reg.id),
        papelAssinante: 'GERENTE',
        tituloDocumento: `Medida #${reg.id} (${reg.colaborador_nome}) — Confirmação Gerencial`,
        resumoDados: montarResumoAdv(reg),
        payloadOficial: montarPayloadOficialAdv(reg)
    });

    if (!assinatura || !assinatura.codigo_verificacao) return;

    notificarAdv(`Medida #${reg.id} confirmada e assinada digitalmente! Carta liberada para impressão.`, 'success');
    await sincronizarTelaAposAcaoAdv(reg.id);
}

// ==================== AÇÃO 6: DEVOLVER / REPROVAR ====================
export async function reprovarAdvWorkflow(advId, papelOrigem = 'GERENTE') {
    const niveis = obterNiveisAdv();
    const pode =
        (papelOrigem === 'SUPERVISOR' && niveis.assinarSupervisor) ||
        (papelOrigem === 'COORDENADOR' && niveis.assinarCoordenador) ||
        (papelOrigem === 'GERENTE' && niveis.aprovar);

    if (!pode) {
        notificarAdv('Seu perfil não possui permissão para devolver ou reprovar esta etapa.', 'error');
        return;
    }

    const client = getSupabaseClient();
    if (!client) return;

    let motivo = '';
    if (typeof Swal !== 'undefined') {
        const { value } = await Swal.fire({
            title: 'Devolver / Reprovar Medida Disciplinar',
            text: 'Informe o motivo para que o aplicador revise o relato ou enquadramento e reenvie:',
            input: 'textarea',
            inputPlaceholder: 'Ex: Complementar relato com data/horário / ajustar código da Matriz / reavaliar medida...',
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

    const nomeResp = getUsuarioLogadoNome();
    const agora = new Date().toISOString();

    try {
        const { error } = await client
            .from('rh_advertencias')
            .update({
                status_aprovacao: 'Reprovada',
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
                updated_by: nomeResp,
                updated_at: agora
            })
            .eq('id', advId);
        if (error) throw error;

        notificarAdv('Medida disciplinar devolvida para revisão do aplicador.', 'info');
        await sincronizarTelaAposAcaoAdv(advId);
    } catch (err) {
        notificarAdv('Erro ao devolver medida: ' + err.message, 'error');
    }
}

// ==================== BLOCO MONOCROMÁTICO DE ASSINATURAS DA EMPRESA NA CARTA ====================
export function renderizarBlocoAssinaturasEmpresaImpressaoAdv(reg, assinaturas = []) {
    const ativas = (assinaturas || []).filter(a => !a.revogada);
    const temCoord = advUsaCoordenador(reg, ativas);

    const assSolic = [...ativas].reverse().find(a => a.papel_assinante === 'SOLICITANTE') || null;
    const assSup = [...ativas].reverse().find(a => a.papel_assinante === 'SUPERVISOR')
        || (reg.supervisor_assinatura_cod && reg.supervisor_assinatura_cod === reg.solicitante_assinatura_cod ? assSolic : null);
    const assCoord = [...ativas].reverse().find(a => a.papel_assinante === 'COORDENADOR')
        || (reg.coordenador_assinatura_cod && reg.coordenador_assinatura_cod === reg.solicitante_assinatura_cod ? assSolic : null);
    const assGer = [...ativas].reverse().find(a => a.papel_assinante === 'GERENTE') || null;

    const temAlgumaDigital = Boolean(assSolic || assSup || assCoord || assGer);

    // Registro legado sem assinatura digital mantém assinatura física clássica da empresa
    if (!temAlgumaDigital && (reg.status_aprovacao || 'Aprovada') === 'Aprovada') {
        return '';
    }

    const montarCol = (titulo, ass, fallbackNome, txtPend) => {
        if (!ass) {
            return `
                <div class="sig-digital-col">
                    <div class="sig-rubrica-slot"><span class="sig-pending-txt">${escapeHtml(txtPend)}</span></div>
                    <div class="sig-line-sm">${escapeHtml(titulo)}</div>
                    <div class="sig-sub-sm">${escapeHtml(fallbackNome || '—')}</div>
                </div>`;
        }
        const rubricaImg = ass.rubrica_url
            ? `<img src="${escapeHtml(ass.rubrica_url)}" alt="Assinatura" class="sig-rubrica-img">`
            : `<span class="sig-pending-txt">Assinado eletronicamente via PIN</span>`;
        return `
            <div class="sig-digital-col">
                <div class="sig-rubrica-slot">${rubricaImg}</div>
                <div class="sig-line-sm">${escapeHtml(titulo)}</div>
                <div class="sig-sub-sm"><strong>${escapeHtml(ass.nome_assinante)}</strong></div>
                <div class="sig-sub-sm">${escapeHtml(ass.cargo_na_data || '')}${ass.cpf_mascarado ? ` • CPF: ${escapeHtml(ass.cpf_mascarado)}` : ''}</div>
                <div class="sig-sub-sm">Em: ${escapeHtml(fmtDataHoraAdv(ass.assinado_em))}</div>
                <div class="sig-code-sm">Cód: ${escapeHtml(ass.codigo_verificacao)}<br>SHA: ${escapeHtml(String(ass.hash_documento_sha256 || '').slice(0, 18))}...</div>
            </div>`;
    };

    const colunas = [
        montarCol('Aplicador / Emissor', assSolic, reg.aplicado_por || reg.created_by, 'Aguardando assinatura digital'),
        montarCol('Supervisor', assSup, reg.supervisor_nome || reg.supervisor_destino_nome, 'Aguardando confirmação Supervisor')
    ];

    if (temCoord) {
        colunas.push(montarCol('Coordenador', assCoord, reg.coordenador_nome || reg.coordenador_destino_nome, 'Aguardando confirmação Coordenador'));
    }

    colunas.push(
        montarCol('Aprovação / Gerência', assGer, reg.aprovado_por || reg.gerente_destino_nome, reg.status_aprovacao === 'Aguardando Assinatura' ? 'Aprovada — aguardando PIN' : 'Aguardando aprovação gerencial')
    );

    const colsCss = temCoord ? 'repeat(4, 1fr)' : 'repeat(3, 1fr)';

    return `
        <div class="bloco-assinaturas-digitais">
            <div class="bloco-dig-titulo">VALIDAÇÃO E ASSINATURAS DIGITAIS — SERRANALOG FLORESTAL LTDA (CNPJ 64.120.338/0001-60)</div>
            <div class="sigs-digitais-grid" style="grid-template-columns: ${colsCss};">
                ${colunas.join('')}
            </div>
            <div class="bloco-dig-rodape">
                Assinatura eletrônica avançada (Lei nº 14.063/2020). Autenticidade verificável no SGC (Meu Perfil → Validar Documento) mediante código acima.
            </div>
        </div>`;
}
