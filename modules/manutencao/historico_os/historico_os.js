// ==================== modules/manutencao/historico_os/historico_os.js ====================

let currentPageHistoricoOS = 1;
const itemsPerPageHistoricoOS = 20;

const TIPOS_SERVICO_PADRAO_HIST_OS = [
    'Manutenção Corretiva - P.A Serrana',
    'Manutenção Corretiva - C.M.C Suzano',
    'Manutenção Preventiva - P.A Serrana',
    'Manutenção Preventiva - C.M.C Suzano',
    'Manutenção Externa',
    'Manutenção Externa Volvo',
    'Cavalo Disponível S/ Carreta',
    'Elétrica',
    'Lubrificação / Filtros',
    'Borracharia (PNEU)',
    'S.O.S (Socorro Serrana)',
    'S.O.S (Socorro Suzano)',
    'Inspeção Eletromecânica',
    'Maxtrack',
    'Conferência e Reaperto de Fueiros',
    'ITR ( Inspeção Técnica de Rotina )',
    'Sinistro'
];

// ==================== NOTIFICAÇÕES (TOAST / SWEETALERT2) ====================
function notificarHistoricoOS(mensagem, tipo = 'info') {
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

// ==================== INTEGRAÇÃO COM MATRIZ DE ACESSOS (RBAC) ====================
function obterUsuarioSessaoHistoricoOS() {
    let usuario = window.currentUser || window.usuarioLogado || null;
    if (!usuario) {
        try {
            const salvo = localStorage.getItem('ccol_user_session') || localStorage.getItem('usuarioLogado') || localStorage.getItem('user') || sessionStorage.getItem('usuarioLogado');
            if (salvo) usuario = JSON.parse(salvo);
        } catch (e) {
            usuario = null;
        }
    }
    return usuario;
}

function verificarAcaoRBACHistoricoOS(acao) {
    const usuario = obterUsuarioSessaoHistoricoOS();
    if (!usuario) return false;

    if (usuario.role === 'SuperAdmin' || usuario.is_superadmin === true || usuario.superadmin === true) {
        return true;
    }

    // 1. Verifica via funções globais do motor RBAC (permissoes.js)
    const modulosIds = ['historico_os', 'historico-os'];
    const checarMotorGlobal = (fn) => {
        if (typeof fn !== 'function') return null;
        for (const modId of modulosIds) {
            const res = fn(modId, acao);
            if (typeof res === 'boolean') return res;
        }
        return null;
    };

    const resTemPerm = checarMotorGlobal(window.temPermissaoAcao);
    if (resTemPerm !== null) return resTemPerm;

    const resPodeExec = checarMotorGlobal(window.podeExecutarAcao);
    if (resPodeExec !== null) return resPodeExec;

    const resPodeAcao = checarMotorGlobal(window.usuarioPodeAcao);
    if (resPodeAcao !== null) return resPodeAcao;

    // 2. Verifica diretamente no mapa de ações carregado em memória (se existir)
    const mapaAcoes = window.permissoesAcoesUsuario || window.permissoesAcoesAtuais || usuario.permissoes_acoes || null;
    if (mapaAcoes && typeof mapaAcoes === 'object') {
        for (const modId of modulosIds) {
            if (mapaAcoes[modId] && typeof mapaAcoes[modId][acao] === 'boolean') {
                return !!mapaAcoes[modId][acao];
            }
        }
    }

    // 3. Fallback seguro caso o motor granular ainda não tenha sido carregado
    const campos = [
        usuario.perfil,
        usuario.cargo,
        usuario.role,
        usuario.nivel,
        usuario.tipo,
        usuario.funcao
    ]
        .filter(Boolean)
        .map(v => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim());

    if (acao === 'excluir') {
        return campos.some(v => v.includes('superadmin') || v === 'admin' || v.includes('gerente'));
    }

    if (acao === 'aprovar' || acao === 'editar') {
        return campos.some(v =>
            v.includes('supervisor') ||
            v.includes('coordenador') ||
            v.includes('gerente') ||
            v === 'admin' ||
            v.includes('superadmin') ||
            v.includes('super admin') ||
            v.includes('super_admin')
        );
    }

    return true;
}

window.usuarioPodeReabrirOS = function() {
    return verificarAcaoRBACHistoricoOS('aprovar') || verificarAcaoRBACHistoricoOS('editar');
};

window.usuarioPodeExcluirOS = function() {
    return verificarAcaoRBACHistoricoOS('excluir');
};

window.confirmarExclusaoOSHistorico = function(id) {
    if (!window.usuarioPodeExcluirOS()) {
        notificarHistoricoOS('Acesso negado: seu perfil não possui permissão "Excluir" no Histórico de O.S.', 'error');
        return;
    }
    if (typeof window.excluirOS === 'function') {
        window.excluirOS(id);
    } else {
        notificarHistoricoOS('Função de exclusão de O.S. não encontrada.', 'error');
    }
};

// ==================== HELPERS DE DADOS E CÁLCULO ====================
window.getCategoriaDaOS = function(os) {
    if (os.categoria) return os.categoria.trim().toUpperCase();

    if (os.placa && typeof window.frotasManutencao !== 'undefined') {
        const placaBusca = os.placa.trim().toUpperCase();
        const frota = window.frotasManutencao.find(f =>
            (f.cavalo && f.cavalo.trim().toUpperCase() === placaBusca) ||
            (f.go && f.go.trim().toUpperCase() === placaBusca)
        );
        if (frota && frota.categoria) {
            return frota.categoria.trim().toUpperCase();
        }
    }

    return 'NÃO DEFINIDA';
};

function extrairPrimeiroNomeUsuario(nome) {
    if (!nome) return '-';
    const limpo = String(nome).trim();
    if (!limpo || limpo === '-') return '-';
    return limpo.split(/\s+/)[0];
}

window.getUsuarioAberturaOS = function(os) {
    const nome = os.usuario_abertura || os.aberto_por || '';
    return extrairPrimeiroNomeUsuario(nome);
};

window.getUsuarioConclusaoOS = function(os) {
    const nome = os.usuario_conclusao || os.concluido_por || os.fechado_por || '';
    return extrairPrimeiroNomeUsuario(nome);
};

window.getUsuarioReaberturaOS = function(os) {
    const nome = os.reaberta_por || '';
    return extrairPrimeiroNomeUsuario(nome);
};

function calcularTempoParadaOS(os) {
    if (!os || !os.data_abertura) return { texto: '-', ms: 0 };

    const inicio = new Date(String(os.data_abertura).replace('Z', '').replace('+00:00', ''));
    const fim = os.data_conclusao
        ? new Date(String(os.data_conclusao).replace('Z', '').replace('+00:00', ''))
        : new Date();

    if (isNaN(inicio) || isNaN(fim) || fim < inicio) {
        return { texto: '-', ms: 0 };
    }

    const diffMs = fim - inicio;
    const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
    const diffMin = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return { texto: `${diffHrs}h ${diffMin}m`, ms: diffMs };
}

async function obterNomeUsuarioLogadoHistoricoOS() {
    let nomeUsuario = 'Não Identificado';
    try {
        const userObj = obterUsuarioSessaoHistoricoOS();
        if (userObj) {
            if (userObj.username && window.supabaseClient) {
                const { data: uData } = await window.supabaseClient
                    .from('usuarios')
                    .select('nome_completo')
                    .eq('username', userObj.username)
                    .maybeSingle();
                if (uData && uData.nome_completo && uData.nome_completo.trim() !== '') {
                    return uData.nome_completo.trim();
                }
            }
            nomeUsuario = userObj.nome_completo || userObj.nome || userObj.username || nomeUsuario;
        }
    } catch (e) {
        console.warn('Não foi possível capturar o usuário logado.', e);
    }
    return nomeUsuario;
}

// ==================== REABERTURA DE O.S. ====================
window.abrirModalReabrirOS = function(id) {
    if (!window.usuarioPodeReabrirOS()) {
        notificarHistoricoOS('Acesso negado: seu perfil não tem permissão para reabrir O.S. concluída.', 'error');
        return;
    }

    const os = (window.ordensServico || []).find(o => o.id === id);
    if (!os) return;

    const modal = document.getElementById('modalReabrirOS');
    if (!modal) {
        notificarHistoricoOS('Atualize a página com [CTRL + F5] para carregar a janela de reabertura.', 'warning');
        return;
    }

    const numeroExibicao = os.numero_os || os.id;
    const dataConclusao = os.data_conclusao
        ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_conclusao) : os.data_conclusao)
        : '-';

    document.getElementById('reabrirOSId').value = os.id;
    document.getElementById('reabrirOSNum').innerText = '#' + numeroExibicao;
    document.getElementById('reabrirOSPlaca').innerText = os.placa || '-';
    document.getElementById('reabrirOSConclusao').innerText = dataConclusao;
    document.getElementById('reabrirOSMotivo').value = '';

    modal.style.display = 'flex';
    setTimeout(() => {
        const txt = document.getElementById('reabrirOSMotivo');
        if (txt) txt.focus();
    }, 100);
};

window.fecharModalReabrirOS = function() {
    const modal = document.getElementById('modalReabrirOS');
    if (modal) modal.style.display = 'none';
};

window.confirmarReaberturaOS = async function() {
    if (!window.usuarioPodeReabrirOS()) {
        notificarHistoricoOS('Acesso negado: seu perfil não tem permissão para reabrir O.S. concluída.', 'error');
        return;
    }

    const id = parseInt(document.getElementById('reabrirOSId')?.value, 10);
    const motivo = (document.getElementById('reabrirOSMotivo')?.value || '').trim();

    if (!id) return;
    if (!motivo) {
        notificarHistoricoOS('Informe o motivo da reabertura para registro no histórico.', 'warning');
        document.getElementById('reabrirOSMotivo')?.focus();
        return;
    }

    const os = (window.ordensServico || []).find(o => o.id === id);
    if (!os) return;

    const btnConfirmar = document.getElementById('btnConfirmarReabrirOS');
    const textoOriginal = btnConfirmar ? btnConfirmar.innerHTML : '';
    if (btnConfirmar) {
        btnConfirmar.disabled = true;
        btnConfirmar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Reabrindo...';
    }

    try {
        const nomeUsuario = await obterNomeUsuarioLogadoHistoricoOS();
        const agora = new Date();
        const fusoAjuste = new Date(agora.getTime() - (agora.getTimezoneOffset() * 60000));
        const dataHoraReabertura = fusoAjuste.toISOString().slice(0, 16);
        const novaQtd = (Number(os.qtd_reaberturas) || 0) + 1;

        const { error } = await window.supabaseClient
            .from('ordens_servico')
            .update({
                status: 'Em Manutenção',
                data_conclusao: null,
                usuario_conclusao: null,
                reaberta_por: nomeUsuario,
                data_reabertura: dataHoraReabertura,
                motivo_reabertura: motivo,
                qtd_reaberturas: novaQtd
            })
            .eq('id', id);

        if (error) throw error;

        const numeroExibicao = os.numero_os || os.id;
        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria(
                'Histórico de O.S.',
                'Reabertura de O.S.',
                `O.S. #${numeroExibicao} (Placa: ${os.placa || '-'}) reaberta por ${nomeUsuario}. Motivo: ${motivo}`,
                'Alerta'
            );
        }

        window.fecharModalReabrirOS();

        if (typeof window.carregarDadosOS === 'function') {
            await window.carregarDadosOS();
        } else {
            os.status = 'Em Manutenção';
            os.data_conclusao = null;
            os.usuario_conclusao = null;
            os.reaberta_por = nomeUsuario;
            os.data_reabertura = dataHoraReabertura;
            os.motivo_reabertura = motivo;
            os.qtd_reaberturas = novaQtd;
        }

        window.renderizarTabelaHistoricoOS(false);
        notificarHistoricoOS(`O.S. #${numeroExibicao} reaberta com sucesso por ${extrairPrimeiroNomeUsuario(nomeUsuario)}!`, 'success');
    } catch (e) {
        console.error('Erro ao reabrir O.S.:', e);
        notificarHistoricoOS('Erro ao reabrir a O.S.: ' + (e.message || 'verifique o console.'), 'error');
    } finally {
        if (btnConfirmar) {
            btnConfirmar.disabled = false;
            btnConfirmar.innerHTML = textoOriginal;
        }
    }
};

// ==================== FILTROS E KPIS ====================
function obterOSFiltradas() {
    const num = (document.getElementById('filtroHistOSNum')?.value || '').toLowerCase().trim();
    const categoria = document.getElementById('filtroHistCategoria')?.value || '';
    const placa = document.getElementById('filtroHistPlaca')?.value || '';
    const motorista = document.getElementById('filtroHistMotorista')?.value || '';
    const status = document.getElementById('filtroHistStatus')?.value || '';
    const dataInicio = document.getElementById('filtroHistDataInicio')?.value || '';
    const dataFim = document.getElementById('filtroHistDataFim')?.value || '';
    const tipo = document.getElementById('filtroHistTipo')?.value || '';
    const mesAno = document.getElementById('filtroHistMesAno')?.value || '';

    let filtradas = [...(window.ordensServico || [])];

    if (num) {
        filtradas = filtradas.filter(o =>
            (o.numero_os && o.numero_os.toString().toLowerCase().includes(num)) ||
            o.id.toString().includes(num)
        );
    }

    if (categoria) filtradas = filtradas.filter(o => window.getCategoriaDaOS(o) === categoria.toUpperCase());
    if (placa) filtradas = filtradas.filter(o => o.placa && o.placa.toUpperCase() === placa.toUpperCase());
    if (motorista) filtradas = filtradas.filter(o => o.motorista && o.motorista === motorista);

    if (status) {
        if (status === '_REABERTAS_') {
            filtradas = filtradas.filter(o => Boolean(o.reaberta_por) || (Number(o.qtd_reaberturas) > 0));
        } else {
            filtradas = filtradas.filter(o => o.status === status);
        }
    }

    if (mesAno) {
        const [mesFiltro, anoFiltro] = mesAno.split('/');
        const mesAnoIso = `${anoFiltro}-${mesFiltro}`;

        filtradas = filtradas.filter(o => {
            if (!o.data_abertura) return false;
            return String(o.data_abertura).substring(0, 7) === mesAnoIso;
        });
    }

    if (dataInicio || dataFim) {
        filtradas = filtradas.filter(o => {
            if (!o.data_abertura) return false;
            const dtAbertura = String(o.data_abertura).split('T')[0];
            if (dataInicio && dtAbertura < dataInicio) return false;
            if (dataFim && dtAbertura > dataFim) return false;
            return true;
        });
    }

    if (tipo) {
        if (tipo === '_SUZANO_') {
            filtradas = filtradas.filter(o => o.tipo && o.tipo.toUpperCase().includes('SUZANO'));
        } else {
            filtradas = filtradas.filter(o => o.tipo && o.tipo === tipo);
        }
    }

    filtradas.sort((a, b) => b.id - a.id);

    return filtradas;
}

function atualizarKPIsHistoricoOS(filtradas) {
    const total = filtradas.length;
    const totalGeral = (window.ordensServico || []).length;
    const concluidas = filtradas.filter(o => o.status === 'Concluída').length;
    const abertas = filtradas.filter(o => o.status !== 'Concluída').length;
    const reabertas = filtradas.filter(o => Boolean(o.reaberta_por) || (Number(o.qtd_reaberturas) > 0)).length;

    let somaMs = 0;
    let qtdComTempo = 0;
    filtradas.forEach(o => {
        const tempo = calcularTempoParadaOS(o);
        if (tempo.ms > 0) {
            somaMs += tempo.ms;
            qtdComTempo++;
        }
    });

    let mttrTexto = '0h 0m';
    if (qtdComTempo > 0) {
        const mediaMs = somaMs / qtdComTempo;
        const mediaHrs = Math.floor(mediaMs / (1000 * 60 * 60));
        const mediaMin = Math.floor((mediaMs % (1000 * 60 * 60)) / (1000 * 60));
        mttrTexto = `${mediaHrs}h ${mediaMin}m`;
    }

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
    setTxt('kpiHistOSTotal', total);
    setTxt('kpiHistOSConcluidas', concluidas);
    setTxt('kpiHistOSAbertas', abertas);
    setTxt('kpiHistOSReabertas', reabertas);
    setTxt('kpiHistOSMTTR', mttrTexto);

    const resumoEl = document.getElementById('histOSResumoFiltro');
    if (resumoEl) {
        resumoEl.textContent = total === totalGeral
            ? `Exibindo todas as ${totalGeral} ordens de serviço registradas`
            : `Exibindo ${total} de ${totalGeral} ordens de serviço (filtros ativos)`;
    }
}

window.aoMudarMesEspecificoOS = function() {
    const mesAno = document.getElementById('filtroHistMesAno')?.value;
    if (mesAno) {
        const dtIni = document.getElementById('filtroHistDataInicio');
        const dtFim = document.getElementById('filtroHistDataFim');
        if (dtIni) dtIni.value = '';
        if (dtFim) dtFim.value = '';
    }
    window.renderizarTabelaHistoricoOS(true);
};

window.aoMudarDataIntervaloOS = function() {
    const dtIni = document.getElementById('filtroHistDataInicio')?.value;
    const dtFim = document.getElementById('filtroHistDataFim')?.value;
    if (dtIni || dtFim) {
        const mesAno = document.getElementById('filtroHistMesAno');
        if (mesAno) mesAno.value = '';
    }
    window.renderizarTabelaHistoricoOS(true);
};

window.limparFiltrosHistoricoOS = function() {
    [
        'filtroHistOSNum',
        'filtroHistCategoria',
        'filtroHistPlaca',
        'filtroHistMotorista',
        'filtroHistTipo',
        'filtroHistStatus',
        'filtroHistMesAno',
        'filtroHistDataInicio',
        'filtroHistDataFim'
    ].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    window.renderizarTabelaHistoricoOS(true);
};

// ==================== INICIALIZAÇÃO E RENDERIZAÇÃO ====================
window.initHistoricoOS = async function() {
    if (typeof window.carregarDadosOS === 'function') {
        await window.carregarDadosOS();
    }
    window.carregarFiltrosSelectHistoricoOS();
    window.renderizarTabelaHistoricoOS(true);
};

window.renderizarTabelaHistoricoOS = function(resetPage = true) {
    if (resetPage === true) {
        currentPageHistoricoOS = 1;
    }

    const tbody = document.getElementById('tabelaHistoricoOS');
    if (!tbody) return;

    const filtradas = obterOSFiltradas();
    atualizarKPIsHistoricoOS(filtradas);

    const totalItems = filtradas.length;
    const totalPages = Math.ceil(totalItems / itemsPerPageHistoricoOS) || 1;

    if (currentPageHistoricoOS > totalPages) currentPageHistoricoOS = totalPages;
    if (currentPageHistoricoOS < 1) currentPageHistoricoOS = 1;

    const startIndex = (currentPageHistoricoOS - 1) * itemsPerPageHistoricoOS;
    const paginatedItems = filtradas.slice(startIndex, startIndex + itemsPerPageHistoricoOS);

    const podeReabrir = window.usuarioPodeReabrirOS();
    const podeExcluir = window.usuarioPodeExcluirOS();

    if (paginatedItems.length === 0) {
        tbody.innerHTML = '<tr><td colspan="12" style="text-align: center; padding: 28px; color: #94a3b8;">Nenhuma Ordem de Serviço encontrada para os filtros aplicados.</td></tr>';
        renderizarControlesPaginacaoOS(totalPages);
        return;
    }

    tbody.innerHTML = paginatedItems.map(os => {
        let corStatus = '#f59e0b';
        if (os.status === 'Concluída') corStatus = 'var(--ccol-green-bright)';
        if (os.status === 'Em Manutenção') corStatus = '#3b82f6';
        if (os.status === 'Sinistrado' || os.tipo === 'Sinistro') corStatus = '#ef4444';

        const dataAbertura = window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_abertura) : os.data_abertura;
        const dataConclusao = os.data_conclusao ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_conclusao) : os.data_conclusao) : '-';
        const usuarioAbertura = window.getUsuarioAberturaOS(os);
        const usuarioConclusao = window.getUsuarioConclusaoOS(os);
        const tempoParada = calcularTempoParadaOS(os).texto;

        const numeroExibicao = os.numero_os || os.id;
        const categoriaExibicao = window.getCategoriaDaOS(os);

        let badgeReaberta = '';
        if (os.reaberta_por || (os.qtd_reaberturas && os.qtd_reaberturas > 0)) {
            const quemReabriu = window.getUsuarioReaberturaOS(os);
            const quandoReabriu = os.data_reabertura ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_reabertura) : os.data_reabertura) : '';
            const motivoTitle = (os.motivo_reabertura || 'Sem motivo informado').replace(/"/g, '&quot;');
            badgeReaberta = `<div title="Reaberta por: ${quemReabriu}${quandoReabriu ? ' em ' + quandoReabriu : ''}&#10;Motivo: ${motivoTitle}" style="margin-top: 4px; display: inline-block; background: rgba(245, 158, 11, 0.18); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4); padding: 1px 6px; border-radius: 4px; font-size: 0.7rem; font-weight: bold; cursor: help;"><i class="fas fa-redo-alt"></i> Reaberta (${quemReabriu})</div>`;
        }

        const btnBaseStyle = 'width: 30px; height: 30px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; font-size: 0.82rem; border: 1px solid transparent;';

        const botaoReabrir = (os.status === 'Concluída' && podeReabrir)
            ? `<button onclick="abrirModalReabrirOS(${os.id})" title="Reabrir O.S." style="${btnBaseStyle} background: rgba(245, 158, 11, 0.16); border-color: rgba(245, 158, 11, 0.4); color: #fbbf24;"><i class="fas fa-unlock-alt"></i></button>`
            : '';

        const botaoExcluir = podeExcluir
            ? `<button onclick="confirmarExclusaoOSHistorico(${os.id})" title="Excluir O.S." style="${btnBaseStyle} background: rgba(239, 68, 68, 0.14); border-color: rgba(239, 68, 68, 0.35); color: #f87171;"><i class="fas fa-trash-alt"></i></button>`
            : '';

        return `
            <tr>
                <td><strong>#${numeroExibicao}</strong></td>
                <td><span style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 4px; font-size: 0.82rem;">${categoriaExibicao}</span></td>
                <td>${dataAbertura}</td>
                <td>${usuarioAbertura}</td>
                <td style="${os.status === 'Concluída' ? 'color: var(--ccol-green-bright);' : ''}">${dataConclusao}</td>
                <td style="${os.status === 'Concluída' ? 'color: var(--ccol-green-bright);' : ''}">${usuarioConclusao}</td>
                <td style="font-weight: 600; color: #c084fc; white-space: nowrap;">${tempoParada}</td>
                <td style="color: var(--ccol-blue-bright); font-weight: bold;">${os.placa || '-'}</td>
                <td>${os.motorista || '-'}</td>
                <td>${os.tipo || '-'}</td>
                <td>
                    <span style="color: ${corStatus}; font-weight: bold;">${os.status}</span>
                    ${badgeReaberta}
                </td>
                <td>
                    <div style="display: flex; gap: 5px; justify-content: flex-start;">
                        <button onclick="abrirVisualizacaoOS(${os.id})" title="Visualizar Detalhes" style="${btnBaseStyle} background: rgba(59, 130, 246, 0.16); border-color: rgba(59, 130, 246, 0.4); color: #60a5fa;"><i class="fas fa-eye"></i></button>
                        <button onclick="imprimirOS(${os.id})" title="Imprimir O.S." style="${btnBaseStyle} background: rgba(148, 163, 184, 0.14); border-color: rgba(148, 163, 184, 0.3); color: #cbd5e1;"><i class="fas fa-print"></i></button>
                        ${botaoReabrir}
                        ${botaoExcluir}
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    renderizarControlesPaginacaoOS(totalPages);
};

window.mudarPaginaHistoricoOS = function(novaPagina) {
    currentPageHistoricoOS = novaPagina;
    window.renderizarTabelaHistoricoOS(false);
};

function renderizarControlesPaginacaoOS(totalPages) {
    const container = document.getElementById('paginacaoHistoricoOS');
    if (!container) return;

    let html = '';

    html += `<button class="btn-secondary-dark" onclick="mudarPaginaHistoricoOS(${currentPageHistoricoOS - 1})"
            ${currentPageHistoricoOS === 1 ? 'disabled style="opacity: 0.5; cursor: not-allowed; padding: 6px 15px;"' : 'style="padding: 6px 15px;"'}>
            Anterior
            </button>`;

    html += `<span style="color: #94a3b8; font-size: 0.95rem; font-weight: bold; background: rgba(255,255,255,0.05); padding: 5px 15px; border-radius: 6px;">
             Página ${currentPageHistoricoOS} de ${totalPages}
             </span>`;

    html += `<button class="btn-secondary-dark" onclick="mudarPaginaHistoricoOS(${currentPageHistoricoOS + 1})"
            ${currentPageHistoricoOS === totalPages ? 'disabled style="opacity: 0.5; cursor: not-allowed; padding: 6px 15px;"' : 'style="padding: 6px 15px;"'}>
            Próxima
            </button>`;

    container.innerHTML = html;
}

window.carregarFiltrosSelectHistoricoOS = function() {
    const selectCategoria = document.getElementById('filtroHistCategoria');
    const selectPlaca = document.getElementById('filtroHistPlaca');
    const selectMotorista = document.getElementById('filtroHistMotorista');
    const selectTipo = document.getElementById('filtroHistTipo');
    const selectMesAno = document.getElementById('filtroHistMesAno');

    if (selectCategoria && window.ordensServico) {
        let optionsCat = '<option value="">Todas as Categorias</option>';
        const catUnicas = [...new Set(window.ordensServico.map(os => window.getCategoriaDaOS(os)))].filter(c => c && c !== 'NÃO DEFINIDA').sort();
        catUnicas.forEach(c => optionsCat += `<option value="${c}">${c}</option>`);
        selectCategoria.innerHTML = optionsCat;
    }

    if (selectPlaca && window.ordensServico) {
        let optionsPlaca = '<option value="">Todas as Placas</option>';
        const placasUnicas = [...new Set(window.ordensServico.map(os => os.placa))].filter(Boolean).sort();
        placasUnicas.forEach(p => optionsPlaca += `<option value="${p}">${p}</option>`);
        selectPlaca.innerHTML = optionsPlaca;
    }

    if (selectMotorista && window.ordensServico) {
        let optionsMot = '<option value="">Todos os Motoristas</option>';
        const motUnicos = [...new Set(window.ordensServico.map(os => os.motorista))].filter(Boolean).sort();
        motUnicos.forEach(m => optionsMot += `<option value="${m}">${m}</option>`);
        selectMotorista.innerHTML = optionsMot;
    }

    if (selectTipo) {
        const valorAtualTipo = selectTipo.value;
        const tiposDoBanco = (window.ordensServico || []).map(os => os.tipo).filter(Boolean);
        const tiposUnicos = [...new Set([...TIPOS_SERVICO_PADRAO_HIST_OS, ...tiposDoBanco])].sort((a, b) => a.localeCompare(b));

        let optionsTipo = '<option value="">Todos os Tipos</option>';
        optionsTipo += '<option value="_SUZANO_" style="color: var(--ccol-blue-bright); font-weight: bold;">Todos da Suzano (Preventiva, Corretiva, S.O.S)</option>';
        tiposUnicos.forEach(t => { optionsTipo += `<option value="${t}">${t}</option>`; });
        selectTipo.innerHTML = optionsTipo;
        if (valorAtualTipo) selectTipo.value = valorAtualTipo;
    }

    if (selectMesAno && window.ordensServico) {
        let optionsMes = '<option value="">Todos os Meses</option>';
        const mesesUnicos = new Set();

        window.ordensServico.forEach(os => {
            if (os.data_abertura) {
                const yyyy_mm = String(os.data_abertura).substring(0, 7);
                if (yyyy_mm.length === 7 && yyyy_mm.includes('-')) {
                    const partes = yyyy_mm.split('-');
                    const mesAnoBr = partes[1] + '/' + partes[0];
                    mesesUnicos.add(mesAnoBr);
                }
            }
        });

        [...mesesUnicos].sort((a, b) => {
            const [mA, yA] = a.split('/');
            const [mB, yB] = b.split('/');
            return yB - yA || mB - mA;
        }).forEach(ma => optionsMes += `<option value="${ma}">${ma}</option>`);
        selectMesAno.innerHTML = optionsMes;
    }
};

window.setFiltroMesAtualOS = function() {
    const agora = new Date();
    const primeiroDia = new Date(agora.getFullYear(), agora.getMonth(), 1);
    const ultimoDia = new Date(agora.getFullYear(), agora.getMonth() + 1, 0);

    const formatarData = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const inputInicio = document.getElementById('filtroHistDataInicio');
    const inputFim = document.getElementById('filtroHistDataFim');
    const selectMesAno = document.getElementById('filtroHistMesAno');

    if (selectMesAno) selectMesAno.value = '';
    if (inputInicio) inputInicio.value = formatarData(primeiroDia);
    if (inputFim) inputFim.value = formatarData(ultimoDia);

    if (typeof window.renderizarTabelaHistoricoOS === 'function') {
        window.renderizarTabelaHistoricoOS(true);
    }
};

// ==================== EXPORTAÇÃO EXCEL (CSV) ====================
window.exportarHistoricoOSExcel = function() {
    const filtradas = obterOSFiltradas();

    if (filtradas.length === 0) {
        notificarHistoricoOS('Não há dados para exportar com os filtros atuais.', 'warning');
        return;
    }

    let csvContent = "data:text/csv;charset=utf-8,\uFEFF";
    csvContent += "Nº O.S.;Categoria;Placa (Cavalo);Motorista;Tipo de Serviço;Status;Prioridade;Data Abertura;Aberto por;Data Conclusão;Concluído por;Reaberta por;Data Reabertura;Motivo Reabertura;Tempo Aberta (Horas/Minutos)\n";

    filtradas.forEach(os => {
        const numeroExibicao = os.numero_os || os.id;
        const inicioStr = window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_abertura) : os.data_abertura;
        const conclusaoStr = os.data_conclusao ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_conclusao) : os.data_conclusao) : 'Em Aberto';
        const usuarioAbertura = window.getUsuarioAberturaOS(os);
        const usuarioConclusao = window.getUsuarioConclusaoOS(os);
        const usuarioReabertura = window.getUsuarioReaberturaOS(os);
        const dataReaberturaStr = os.data_reabertura ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_reabertura) : os.data_reabertura) : '-';
        const motivoReaberturaStr = (os.motivo_reabertura || '-').replace(/"/g, '""').replace(/\n/g, ' ');
        const tempoAbertaTexto = calcularTempoParadaOS(os).texto;
        const categoriaExibicao = window.getCategoriaDaOS(os);

        const linha = [
            `"${numeroExibicao}"`,
            `"${categoriaExibicao}"`,
            `"${os.placa || '-'}"`,
            `"${os.motorista || '-'}"`,
            `"${os.tipo || '-'}"`,
            `"${os.status || '-'}"`,
            `"${os.prioridade || 'Normal'}"`,
            `"${inicioStr}"`,
            `"${usuarioAbertura}"`,
            `"${conclusaoStr}"`,
            `"${usuarioConclusao}"`,
            `"${usuarioReabertura}"`,
            `"${dataReaberturaStr}"`,
            `"${motivoReaberturaStr}"`,
            `"${tempoAbertaTexto}"`
        ].join(';');

        csvContent += linha + "\n";
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Historico_Completo_OS_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    notificarHistoricoOS('Exportação Excel/CSV concluída!', 'success');
};

// ==================== EXPORTAÇÃO PDF ====================
function loadScriptPDF(url) {
    return new Promise((resolve, reject) => {
        if (document.querySelector(`script[src="${url}"]`)) {
            resolve();
            return;
        }
        const script = document.createElement('script');
        script.src = url;
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
    });
}

window.exportarHistoricoOSPDF = async function() {
    try {
        await loadScriptPDF('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
        await loadScriptPDF('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
    } catch (e) {
        notificarHistoricoOS('Não foi possível carregar as bibliotecas de exportação PDF. Verifique a conexão.', 'error');
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape');

    const filtradas = obterOSFiltradas();

    if (filtradas.length === 0) {
        notificarHistoricoOS('Não há dados para exportar com os filtros atuais.', 'warning');
        return;
    }

    let temposPorTipo = {};
    let linhasTabela = [];

    filtradas.forEach(os => {
        const numeroExibicao = os.numero_os || os.id;
        const inicioStr = window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_abertura) : os.data_abertura;
        const conclusaoStr = os.data_conclusao ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_conclusao) : os.data_conclusao) : 'Em Aberto';
        const usuarioAbertura = window.getUsuarioAberturaOS(os);
        const usuarioConclusao = window.getUsuarioConclusaoOS(os);
        const tempoInfo = calcularTempoParadaOS(os);

        const tipoDesc = os.tipo || 'Não Informado';
        const categoriaExibicao = window.getCategoriaDaOS(os);

        if (!temposPorTipo[tipoDesc]) {
            temposPorTipo[tipoDesc] = { count: 0, totalMs: 0 };
        }
        temposPorTipo[tipoDesc].count++;
        temposPorTipo[tipoDesc].totalMs += tempoInfo.ms;

        linhasTabela.push([
            `#${numeroExibicao}`,
            categoriaExibicao,
            os.placa || '-',
            tipoDesc,
            os.status || '-',
            inicioStr,
            usuarioAbertura,
            conclusaoStr,
            usuarioConclusao,
            tempoInfo.texto
        ]);
    });

    let linhasResumo = [];
    for (const [tipo, dados] of Object.entries(temposPorTipo)) {
        if (dados.count > 0) {
            const mediaMs = dados.totalMs / dados.count;
            const mediaHrs = Math.floor(mediaMs / (1000 * 60 * 60));
            const mediaMin = Math.floor((mediaMs % (1000 * 60 * 60)) / (1000 * 60));
            linhasResumo.push([tipo, dados.count.toString(), `${mediaHrs}h ${mediaMin}m`]);
        }
    }

    linhasResumo.sort((a, b) => a[0].localeCompare(b[0]));
    linhasTabela.sort((a, b) => a[2].localeCompare(b[2]));

    const logoUrl = 'assets/logoverde.png';
    const img = new Image();

    img.onload = () => {
        try {
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            const dataUrl = canvas.toDataURL('image/png');
            gerarDocumentoPDF(doc, dataUrl, linhasResumo, linhasTabela);
        } catch (e) {
            console.warn("Aviso de segurança ao ler imagem local. Tentando fallback.");
            gerarDocumentoPDF(doc, img, linhasResumo, linhasTabela);
        }
    };
    img.onerror = () => {
        console.warn("Logomarca não encontrada ou bloqueada:", logoUrl);
        gerarDocumentoPDF(doc, null, linhasResumo, linhasTabela);
    };
    img.src = logoUrl;
};

function gerarDocumentoPDF(doc, logoDataUrl, linhasResumo, linhasTabela) {
    const pageWidth = doc.internal.pageSize.getWidth ? doc.internal.pageSize.getWidth() : doc.internal.pageSize.width;

    if (logoDataUrl) {
        try {
            doc.addImage(logoDataUrl, 'PNG', pageWidth - 59, 10, 45, 15);
        } catch (e) {
            console.warn("Aviso: Falha ao desenhar a logomarca no PDF.", e);
        }
    }

    doc.setFontSize(18);
    doc.setTextColor(40);
    doc.text("Relatório Histórico de Ordens de Serviço", 14, 35);

    doc.setFontSize(10);
    doc.text(`Data de Emissão: ${new Date().toLocaleString('pt-BR')}`, 14, 42);

    doc.autoTable({
        startY: 48,
        head: [['Tipo de Serviço', 'Qtd. de O.S.', 'Média de Tempo Parada']],
        body: linhasResumo,
        theme: 'grid',
        headStyles: { fillColor: [4, 120, 87] },
        margin: { top: 10 },
        styles: { fontSize: 10 }
    });

    doc.autoTable({
        startY: doc.lastAutoTable.finalY + 15,
        head: [['Nº O.S.', 'Categoria', 'Cavalo', 'Tipo de Serviço', 'Status', 'Data Abertura', 'Aberto por', 'Data Conclusão', 'Concluído por', 'Tempo Total']],
        body: linhasTabela,
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42] },
        styles: { fontSize: 8 }
    });

    doc.save(`Relatorio_Historico_OS_${new Date().toISOString().split('T')[0]}.pdf`);
}

// ==================== MODAL VISUALIZAÇÃO DE O.S. ====================
window.abrirVisualizacaoOS = async function(id) {
    const os = (window.ordensServico || []).find(o => o.id === id);
    if (!os) return;

    const inputVisOsId = document.getElementById('visOSId');
    if (!inputVisOsId) {
        notificarHistoricoOS('Atualização detectada! Aperte [CTRL + F5] para carregar a versão mais recente.', 'warning');
        return;
    }

    inputVisOsId.value = os.id;
    document.getElementById('visOSNum').innerText = '#' + (os.numero_os || os.id);

    let corStatus = '#f59e0b';
    if (os.status === 'Concluída') corStatus = 'var(--ccol-green-bright)';
    if (os.status === 'Em Manutenção') corStatus = '#3b82f6';
    if (os.status === 'Sinistrado' || os.tipo === 'Sinistro') corStatus = '#ef4444';

    const statusEl = document.getElementById('visOSStatus');
    statusEl.innerText = os.status;
    statusEl.style.color = corStatus;

    const placaOS = (os.placa || '').trim().toUpperCase();
    const frotaVis = (window.frotasManutencao || []).find(f =>
        (f.cavalo && f.cavalo.trim().toUpperCase() === placaOS) ||
        (f.go && f.go.trim().toUpperCase() === placaOS)
    ) || {};
    const numFrotaVis = frotaVis.numero_frota
        ? String(frotaVis.numero_frota).trim().toUpperCase()
        : (frotaVis.go ? String(frotaVis.go).trim().toUpperCase() : '');
    const textoPlacaConjunto = (numFrotaVis && placaOS && numFrotaVis !== placaOS)
        ? `${numFrotaVis} - ${placaOS}`
        : (numFrotaVis || placaOS || '-');

    document.getElementById('visOSPlaca').innerText = textoPlacaConjunto;
    document.getElementById('visOSAbertura').innerText = window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_abertura) : os.data_abertura;
    document.getElementById('visOSConclusao').innerText = os.data_conclusao ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_conclusao) : os.data_conclusao) : 'Em Andamento';

    const elTempoTotal = document.getElementById('visOSTempoTotal');
    if (elTempoTotal) elTempoTotal.innerText = calcularTempoParadaOS(os).texto;

    const reaberturaBox = document.getElementById('visOSReaberturaContainer');
    if (reaberturaBox) {
        if (os.reaberta_por || (os.qtd_reaberturas && os.qtd_reaberturas > 0)) {
            reaberturaBox.style.display = 'block';
            document.getElementById('visOSReabertaPor').innerText = window.getUsuarioReaberturaOS(os);
            document.getElementById('visOSDataReabertura').innerText = os.data_reabertura
                ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_reabertura) : os.data_reabertura)
                : '-';
            document.getElementById('visOSMotivoReabertura').innerText = os.motivo_reabertura || 'Não informado';
            const qtd = Number(os.qtd_reaberturas) || 1;
            document.getElementById('visOSQtdReaberturas').innerText = qtd === 1 ? 'Reaberta 1 vez' : `Reaberta ${qtd} vezes`;
        } else {
            reaberturaBox.style.display = 'none';
        }
    }

    document.getElementById('visOSMotorista').innerText = os.motorista || '-';
    const elMecanico = document.getElementById('visOSMecanico');
    if (elMecanico) elMecanico.innerText = os.mecanico_responsavel || 'Não atribuído';
    document.getElementById('visOSTipo').innerText = os.tipo || '-';

    let prioridadeBadge = `<span style="background: rgba(255,255,255,0.1); padding: 3px 8px; border-radius: 4px; font-size: 0.85rem;">${os.prioridade || 'Normal'}</span>`;
    if (os.prioridade === 'Urgente') prioridadeBadge = `<span style="background: #ef4444; color: white; padding: 3px 8px; border-radius: 4px; font-size: 0.85rem; font-weight: bold;">Urgente</span>`;
    if (os.prioridade === 'Alta') prioridadeBadge = `<span style="background: #f97316; color: white; padding: 3px 8px; border-radius: 4px; font-size: 0.85rem; font-weight: bold;">Alta</span>`;
    document.getElementById('visOSPrioridade').innerHTML = prioridadeBadge;

    document.getElementById('visOSHodometro').innerText = os.hodometro || '-';

    const elAbertoPor = document.getElementById('visOSAbertoPor');
    if (elAbertoPor) elAbertoPor.innerText = window.getUsuarioAberturaOS(os);
    const elConcluidoPor = document.getElementById('visOSConcluidoPor');
    if (elConcluidoPor) elConcluidoPor.innerText = window.getUsuarioConclusaoOS(os);

    let problemaFormatado = os.problema || 'Nenhum problema relatado.';
    problemaFormatado = problemaFormatado.replace(/\n/g, '<br>');
    document.getElementById('visOSProblema').innerHTML = problemaFormatado;

    let obsFormatada = os.observacoes || 'Nenhuma observação extra informada.';
    obsFormatada = obsFormatada.replace(/\n/g, '<br>');
    document.getElementById('visOSObservacoes').innerHTML = obsFormatada;

    document.getElementById('modalVisualizarOS').style.display = 'flex';

    const servicosContainer = document.getElementById('visOSServicosList');
    const pecasContainer = document.getElementById('visOSPecasList');

    servicosContainer.innerHTML = '<div style="text-align: center; color: var(--text-secondary);"><i class="fas fa-spinner fa-spin"></i> Buscando serviços...</div>';
    pecasContainer.innerHTML = '<div style="text-align: center; color: var(--text-secondary);"><i class="fas fa-spinner fa-spin"></i> Buscando peças...</div>';

    try {
        const resServ = await window.supabaseClient.from('os_servicos_executados').select('*').eq('os_id', os.id).order('id');
        if (resServ.data && resServ.data.length > 0) {
            servicosContainer.innerHTML = resServ.data.map(s => `
                <div style="background: rgba(0,0,0,0.2); padding: 10px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.05); font-size: 0.9rem;">
                    <i class="fas fa-check" style="color: var(--ccol-blue-bright); margin-right: 5px;"></i> ${s.descricao}
                </div>
            `).join('');
        } else {
            servicosContainer.innerHTML = '<div style="color: var(--text-secondary); font-size: 0.9rem; text-align: center; padding: 10px;">Nenhum serviço apontado nesta O.S.</div>';
        }

        const resPecas = await window.supabaseClient.from('os_pecas_utilizadas').select('*').eq('os_id', os.id).order('id');
        if (resPecas.data && resPecas.data.length > 0) {
            pecasContainer.innerHTML = resPecas.data.map(p => {
                const pecaDb = (window.pecasAlmoxarifadoCache || []).find(x => x.id == p.peca_id);
                const nomePeca = pecaDb ? pecaDb.nome : 'Peça Indisponível';
                const unidadePeca = pecaDb ? pecaDb.unidade : 'UN';
                const compartimento = p.compartimento || 'GERAL';

                let corStatusPeca = '#f59e0b';
                if (p.status === 'Aprovado') corStatusPeca = '#10b981';
                else if (p.status === 'Recusado') corStatusPeca = '#ef4444';

                return `
                    <div style="background: rgba(0,0,0,0.2); padding: 10px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.05); font-size: 0.9rem; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
                        <div style="flex: 1;">
                            <span style="color: var(--ccol-green-bright); font-weight: bold; font-size: 0.8rem;">[${compartimento}]</span><br>
                            ${nomePeca}
                        </div>
                        <div style="display: flex; flex-direction: column; align-items: flex-end;">
                            <div style="font-weight: bold; font-size: 1.1rem; color: #fff; background: rgba(255,255,255,0.1); padding: 2px 8px; border-radius: 4px;">
                                ${p.quantidade} ${unidadePeca}
                            </div>
                            <span style="font-size: 0.7rem; color: ${corStatusPeca}; font-weight: bold; margin-top: 3px; text-transform: uppercase;">${p.status || 'Pendente'}</span>
                        </div>
                    </div>
                `;
            }).join('');
        } else {
            pecasContainer.innerHTML = '<div style="color: var(--text-secondary); font-size: 0.9rem; text-align: center; padding: 10px;">Nenhuma requisição de peça vinculada.</div>';
        }
    } catch (e) {
        console.error('Erro ao buscar detalhes adicionais da OS:', e);
        servicosContainer.innerHTML = '<div style="color: #ef4444; font-size: 0.9rem;">Erro ao carregar serviços executados.</div>';
        pecasContainer.innerHTML = '<div style="color: #ef4444; font-size: 0.9rem;">Erro ao carregar peças requisitadas.</div>';
    }
};

window.fecharVisualizacaoOS = function() {
    document.getElementById('modalVisualizarOS').style.display = 'none';
};