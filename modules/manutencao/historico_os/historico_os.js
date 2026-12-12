// ==================== modules/manutencao/historico_os/historico_os.js ====================

let currentPageHistoricoOS = 1;
const itemsPerPageHistoricoOS = 20;

// FUNÇÃO NOVA: Descobre a categoria cruzando a placa da O.S com o cadastro da frota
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

// FUNÇÃO AUXILIAR: Retorna apenas o primeiro nome do usuário
function extrairPrimeiroNomeUsuario(nome) {
    if (!nome) return '-';
    const limpo = String(nome).trim();
    if (!limpo || limpo === '-') return '-';
    return limpo.split(/\s+/)[0];
}

// FUNÇÃO AUXILIAR: Obtém apenas o primeiro nome do usuário que abriu a O.S.
window.getUsuarioAberturaOS = function(os) {
    const nome = os.usuario_abertura || os.aberto_por || '';
    return extrairPrimeiroNomeUsuario(nome);
};

// FUNÇÃO AUXILIAR: Obtém apenas o primeiro nome do usuário que concluiu/fechou a O.S.
window.getUsuarioConclusaoOS = function(os) {
    const nome = os.usuario_conclusao || os.concluido_por || os.fechado_por || '';
    return extrairPrimeiroNomeUsuario(nome);
};

// FUNÇÃO AUXILIAR: Obtém apenas o primeiro nome do usuário que reabriu a O.S.
window.getUsuarioReaberturaOS = function(os) {
    const nome = os.reaberta_por || '';
    return extrairPrimeiroNomeUsuario(nome);
};

// FUNÇÃO AUXILIAR: Captura o nome completo do usuário logado
async function obterNomeUsuarioLogadoHistoricoOS() {
    let nomeUsuario = 'Não Identificado';
    try {
        const sessaoSalva = localStorage.getItem('ccol_user_session') || localStorage.getItem('usuarioLogado') || localStorage.getItem('user');
        if (sessaoSalva) {
            const userObj = JSON.parse(sessaoSalva);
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

// FUNÇÃO AUXILIAR: Verifica se o usuário logado tem permissão para reabrir O.S. (Supervisor, Gerente ou Superadmin)
window.usuarioPodeReabrirOS = function() {
    let usuario = window.usuarioLogado || window.currentUser || null;

    if (!usuario) {
        try {
            const salvo = localStorage.getItem('ccol_user_session') || localStorage.getItem('usuarioLogado') || localStorage.getItem('user') || sessionStorage.getItem('usuarioLogado');
            if (salvo) usuario = JSON.parse(salvo);
        } catch (e) {
            usuario = null;
        }
    }

    if (!usuario) return false;
    if (usuario.is_superadmin === true || usuario.superadmin === true) return true;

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

    return campos.some(valor =>
        valor.includes('supervisor') ||
        valor.includes('gerente') ||
        valor.includes('superadmin') ||
        valor.includes('super admin') ||
        valor.includes('super_admin')
    );
};

// FUNÇÃO NOVA: Abre o modal central bonito para reabrir a O.S.
window.abrirModalReabrirOS = function(id) {
    if (!window.usuarioPodeReabrirOS()) {
        alert('Acesso negado: apenas Supervisores, Gerentes ou Superadmin podem reabrir uma O.S. concluída.');
        return;
    }

    const os = (window.ordensServico || []).find(o => o.id === id);
    if (!os) return;

    const modal = document.getElementById('modalReabrirOS');
    if (!modal) {
        alert('Atualize a página com [CTRL + F5] para carregar a janela de reabertura.');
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

// FUNÇÃO NOVA: Confirma a reabertura no banco salvando histórico (quem, quando, motivo e quantidade)
window.confirmarReaberturaOS = async function() {
    if (!window.usuarioPodeReabrirOS()) {
        alert('Acesso negado: apenas Supervisores, Gerentes ou Superadmin podem reabrir uma O.S. concluída.');
        return;
    }

    const id = parseInt(document.getElementById('reabrirOSId')?.value);
    const motivo = (document.getElementById('reabrirOSMotivo')?.value || '').trim();

    if (!id) return;
    if (!motivo) {
        alert('Por favor, informe o motivo da reabertura para registro no histórico.');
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

        const numeroExibicao = os.numero_os || os.id;
        alert(`O.S. #${numeroExibicao} reaberta com sucesso por ${extrairPrimeiroNomeUsuario(nomeUsuario)}!`);
    } catch (e) {
        console.error('Erro ao reabrir O.S.:', e);
        alert('Erro ao reabrir a O.S.: ' + (e.message || 'verifique o console.'));
    } finally {
        if (btnConfirmar) {
            btnConfirmar.disabled = false;
            btnConfirmar.innerHTML = textoOriginal;
        }
    }
};

// FUNÇÃO NOVA CENTRALIZADORA: Garante que PDF, Excel e Tabela exibam e filtrem 100% igual.
function obterOSFiltradas() {
    const num = document.getElementById('filtroHistOSNum')?.value.toLowerCase();
    const categoria = document.getElementById('filtroHistCategoria')?.value;
    const placa = document.getElementById('filtroHistPlaca')?.value;
    const motorista = document.getElementById('filtroHistMotorista')?.value;
    const dataInicio = document.getElementById('filtroHistDataInicio')?.value;
    const dataFim = document.getElementById('filtroHistDataFim')?.value;
    const tipo = document.getElementById('filtroHistTipo')?.value;
    const mesAno = document.getElementById('filtroHistMesAno')?.value;

    let filtradas = window.ordensServico || [];

    if (num) {
        // Busca por aproximação no ID/Número para não esconder dados
        filtradas = filtradas.filter(o => 
            (o.numero_os && o.numero_os.toString().includes(num)) || 
            o.id.toString().includes(num)
        );
    }
    
    if (categoria) filtradas = filtradas.filter(o => window.getCategoriaDaOS(o) === categoria.toUpperCase());
    if (placa) filtradas = filtradas.filter(o => o.placa && o.placa.toUpperCase() === placa.toUpperCase());
    if (motorista) filtradas = filtradas.filter(o => o.motorista && o.motorista === motorista);
    
    if (mesAno) {
        // CORREÇÃO: Transforma "MM/YYYY" do select em "YYYY-MM" do banco de dados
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

    // Ordena de forma decrescente para as OS mais novas não ficarem escondidas nas últimas páginas
    filtradas.sort((a, b) => b.id - a.id);

    return filtradas;
}

window.initHistoricoOS = async function() {
    if(typeof window.carregarDadosOS === 'function') {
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

    // Busca centralizada de filtros
    const filtradas = obterOSFiltradas();

    // ========== LÓGICA DE PAGINAÇÃO ==========
    const totalItems = filtradas.length;
    const totalPages = Math.ceil(totalItems / itemsPerPageHistoricoOS) || 1;
    
    if (currentPageHistoricoOS > totalPages) currentPageHistoricoOS = totalPages;
    if (currentPageHistoricoOS < 1) currentPageHistoricoOS = 1;

    const startIndex = (currentPageHistoricoOS - 1) * itemsPerPageHistoricoOS;
    const paginatedItems = filtradas.slice(startIndex, startIndex + itemsPerPageHistoricoOS);
    const podeReabrir = window.usuarioPodeReabrirOS();

    tbody.innerHTML = paginatedItems.map(os => {
        let corStatus = '#f59e0b';
        if (os.status === 'Concluída') corStatus = 'var(--ccol-green-bright)';
        if (os.status === 'Em Manutenção') corStatus = '#3b82f6';
        if (os.status === 'Sinistrado' || os.tipo === 'Sinistro') corStatus = '#ef4444';

        const dataAbertura = window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_abertura) : os.data_abertura;
        const dataConclusao = os.data_conclusao ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_conclusao) : os.data_conclusao) : '-';
        const usuarioAbertura = window.getUsuarioAberturaOS(os);
        const usuarioConclusao = window.getUsuarioConclusaoOS(os);
        
        const numeroExibicao = os.numero_os || os.id;
        const categoriaExibicao = window.getCategoriaDaOS(os);

        let badgeReaberta = '';
        if (os.reaberta_por || (os.qtd_reaberturas && os.qtd_reaberturas > 0)) {
            const quemReabriu = window.getUsuarioReaberturaOS(os);
            const quandoReabriu = os.data_reabertura ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_reabertura) : os.data_reabertura) : '';
            const motivoTitle = (os.motivo_reabertura || 'Sem motivo informado').replace(/"/g, '&quot;');
            badgeReaberta = `<div title="Reaberta por: ${quemReabriu}${quandoReabriu ? ' em ' + quandoReabriu : ''}&#10;Motivo: ${motivoTitle}" style="margin-top: 4px; display: inline-block; background: rgba(245, 158, 11, 0.18); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.4); padding: 1px 6px; border-radius: 4px; font-size: 0.7rem; font-weight: bold; cursor: help;">🔄 Reaberta (${quemReabriu})</div>`;
        }

        const botaoReabrir = (os.status === 'Concluída' && podeReabrir)
            ? `<button onclick="abrirModalReabrirOS(${os.id})" title="Reabrir O.S." style="padding: 4px 8px; font-size: 0.8rem; border-radius: 4px; background: #f59e0b; color: #000; border: none; cursor: pointer; font-weight: bold;">🔓</button>`
            : '';

        return `
            <tr>
                <td><strong>#${numeroExibicao}</strong></td>
                <td><span style="background: rgba(255,255,255,0.1); padding: 3px 8px; border-radius: 4px; font-size: 0.85rem;">${categoriaExibicao}</span></td>
                <td>${dataAbertura}</td>
                <td>${usuarioAbertura}</td>
                <td style="${os.status === 'Concluída' ? 'color: var(--ccol-green-bright);' : ''}">${dataConclusao}</td>
                <td style="${os.status === 'Concluída' ? 'color: var(--ccol-green-bright);' : ''}">${usuarioConclusao}</td>
                <td style="color: var(--ccol-blue-bright); font-weight: bold;">${os.placa || '-'}</td>
                <td>${os.motorista || '-'}</td>
                <td>${os.tipo}</td>
                <td>
                    <span style="color: ${corStatus}; font-weight: bold;">${os.status}</span>
                    ${badgeReaberta}
                </td>
                <td>
                    <div style="display: flex; gap: 5px; justify-content: flex-start;">
                        <button class="btn-primary-blue" onclick="abrirVisualizacaoOS(${os.id})" title="Visualizar Detalhes" style="padding: 4px 8px; font-size: 0.8rem; border-radius: 4px;">👁️</button>
                        <button class="btn-secondary-dark" onclick="imprimirOS(${os.id})" title="Imprimir O.S." style="padding: 4px 8px; font-size: 0.8rem; border-radius: 4px;">🖨️</button>
                        ${botaoReabrir}
                        <button class="btn-danger-outline" onclick="excluirOS(${os.id})" title="Excluir" style="padding: 4px 8px; font-size: 0.8rem; border-radius: 4px;">🗑️</button>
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

    if (selectMesAno && window.ordensServico) {
        let optionsMes = '<option value="">Todos os Meses</option>';
        const mesesUnicos = new Set();
        
        window.ordensServico.forEach(os => {
            if (os.data_abertura) {
                // Extrai o YYYY-MM diretamente da string crua, ignorando fuso horário
                const yyyy_mm = String(os.data_abertura).substring(0, 7); 
                if (yyyy_mm.length === 7 && yyyy_mm.includes('-')) {
                    const partes = yyyy_mm.split('-');
                    const mesAnoBr = partes[1] + '/' + partes[0]; // MM/YYYY
                    mesesUnicos.add(mesAnoBr);
                }
            }
        });
        
        [...mesesUnicos].sort((a,b) => {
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
    
    // Limpa o select de Mês Específico para evitar conflitos visuais
    const selectMesAno = document.getElementById('filtroHistMesAno');
    if(selectMesAno) selectMesAno.value = '';
    
    if (inputInicio) inputInicio.value = formatarData(primeiroDia);
    if (inputFim) inputFim.value = formatarData(ultimoDia);

    if (typeof window.renderizarTabelaHistoricoOS === 'function') {
        window.renderizarTabelaHistoricoOS();
    }
};

window.exportarHistoricoOSExcel = function() {
    const filtradas = obterOSFiltradas();
    
    if (filtradas.length === 0) {
        alert("Não há dados para exportar com os filtros atuais.");
        return;
    }
    
    let csvContent = "data:text/csv;charset=utf-8,\uFEFF";
    csvContent += "Nº O.S.;Categoria;Placa (Cavalo);Motorista;Tipo de Serviço;Status;Prioridade;Data Abertura;Aberto por;Data Conclusão;Concluído por;Reaberta por;Data Reabertura;Motivo Reabertura;Tempo Aberta (Horas/Minutos)\n";
    
    filtradas.forEach(os => {
        const inicioStr = window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_abertura) : os.data_abertura;
        const conclusaoStr = os.data_conclusao ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_conclusao) : os.data_conclusao) : 'Em Aberto';
        const usuarioAbertura = window.getUsuarioAberturaOS(os);
        const usuarioConclusao = window.getUsuarioConclusaoOS(os);
        const usuarioReabertura = window.getUsuarioReaberturaOS(os);
        const dataReaberturaStr = os.data_reabertura ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_reabertura) : os.data_reabertura) : '-';
        const motivoReaberturaStr = (os.motivo_reabertura || '-').replace(/"/g, '""').replace(/\n/g, ' ');
        
        let tempoAbertaTexto = '-';
        if (os.data_abertura) {
            const inicio = new Date(String(os.data_abertura).replace('Z', '').replace('+00:00', ''));
            let fim = new Date();              
            if (os.data_conclusao) {
                fim = new Date(String(os.data_conclusao).replace('Z', '').replace('+00:00', ''));
            }
            
            if (!isNaN(inicio) && !isNaN(fim) && fim >= inicio) {
                const diffMs = fim - inicio;
                const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
                const diffMin = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
                tempoAbertaTexto = `${diffHrs}h ${diffMin}m`; 
            }
        }
        
        const categoriaExibicao = window.getCategoriaDaOS(os);
        
        const linha = [
            `"${os.id}"`,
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
};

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
    } catch(e) {
        alert("Não foi possível carregar as bibliotecas de exportação PDF. Verifique a conexão com a internet.");
        return;
    }
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape');
    
    const filtradas = obterOSFiltradas();
    
    if (filtradas.length === 0) {
        alert("Não há dados para exportar com os filtros atuais.");
        return;
    }
    
    let temposPorTipo = {};
    let linhasTabela = [];
    
    filtradas.forEach(os => {
        const inicioStr = window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_abertura) : os.data_abertura;
        const conclusaoStr = os.data_conclusao ? (window.formatarDataHoraBrasil ? window.formatarDataHoraBrasil(os.data_conclusao) : os.data_conclusao) : 'Em Aberto';
        const usuarioAbertura = window.getUsuarioAberturaOS(os);
        const usuarioConclusao = window.getUsuarioConclusaoOS(os);
        
        let tempoAbertaTexto = '-';
        let tempoMs = 0;
        
        if (os.data_abertura) {
            const inicio = new Date(String(os.data_abertura).replace('Z', '').replace('+00:00', ''));
            let fim = new Date();              
            if (os.data_conclusao) {
                fim = new Date(String(os.data_conclusao).replace('Z', '').replace('+00:00', ''));
            }
            
            if (!isNaN(inicio) && !isNaN(fim) && fim >= inicio) {
                tempoMs = fim - inicio;
                const diffHrs = Math.floor(tempoMs / (1000 * 60 * 60));
                const diffMin = Math.floor((tempoMs % (1000 * 60 * 60)) / (1000 * 60));
                tempoAbertaTexto = `${diffHrs}h ${diffMin}m`; 
            }
        }
        
        const tipoDesc = os.tipo || 'Não Informado';
        const categoriaExibicao = window.getCategoriaDaOS(os);
        
        if (!temposPorTipo[tipoDesc]) {
            temposPorTipo[tipoDesc] = { count: 0, totalMs: 0 };
        }
        temposPorTipo[tipoDesc].count++;
        temposPorTipo[tipoDesc].totalMs += tempoMs;
        
        linhasTabela.push([
            `#${os.id}`,
            categoriaExibicao,
            os.placa || '-',
            tipoDesc,
            os.status || '-',
            inicioStr,
            usuarioAbertura,
            conclusaoStr,
            usuarioConclusao,
            tempoAbertaTexto
        ]);
    });
    
    let linhasResumo = [];
    for (const [tipo, dados] of Object.entries(temposPorTipo)) {
        if(dados.count > 0) {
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
        } catch(e) {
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
        } catch(e) {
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

window.abrirVisualizacaoOS = async function(id) {
    const os = window.ordensServico.find(o => o.id === id);
    if (!os) return;

    const inputVisOsId = document.getElementById('visOSId');
    if (!inputVisOsId) {
        alert("⚠️ ATUALIZAÇÃO DETECTADA!\n\nSeu navegador está utilizando uma versão antiga desta tela.\nPor favor, aperte as teclas [ CTRL + F5 ] simultaneamente para carregar a versão mais recente do sistema.");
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

    // Busca o número da frota na tabela frotas_manutencao para exibir antes da placa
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
    
    // Exibe histórico de reabertura se houver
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
    if(os.prioridade === 'Urgente') prioridadeBadge = `<span style="background: #ef4444; color: white; padding: 3px 8px; border-radius: 4px; font-size: 0.85rem; font-weight: bold;">Urgente</span>`;
    if(os.prioridade === 'Alta') prioridadeBadge = `<span style="background: #f97316; color: white; padding: 3px 8px; border-radius: 4px; font-size: 0.85rem; font-weight: bold;">Alta</span>`;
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
                if(p.status === 'Aprovado') corStatusPeca = '#10b981';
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