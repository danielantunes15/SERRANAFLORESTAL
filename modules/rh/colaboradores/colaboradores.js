// ==================== modules/rh/colaboradores/colaboradores.js ====================
window.listaColaboradoresDb = [];
window.colaboradoresFiltradosRH = [];
window.listaCursosAtivos = [];
window.cargosCadastradosDb = [];
window.listaFiliaisRH = [];
window.mapaNomesDuplicadosRH = new Set();

window.filtroPendenciasAtivo = false;
window.filtroDuplicadosAtivo = false;

// Variáveis de Paginação
window.paginaAtualRH = 1;
window.itensPorPaginaRH = 15;

// Campos Base Obrigatórios (RG removido; Toxicológico validado condicionalmente para Motoristas)
window.camposBaseObrigatorios = [
    { key: 'cpf', id: 'colCpf' },
    { key: 'data_nascimento', id: 'colDataNascimento' },
    { key: 'data_admissao', id: 'colDataAdmissao' },
    { key: 'funcao', id: 'colFuncao' },
    { key: 'setor_id', id: 'colSetorId' },
    { key: 'telefone', id: 'colTelefone' },
    { key: 'cidade', id: 'colCidade' },
    { key: 'aso_vencimento', id: 'colAsoVencimento' }
];

// ==================== UTILITÁRIOS DE NORMALIZAÇÃO E DUPLICIDADE ====================
window.normalizarTextoRH = function(texto) {
    if (!texto) return '';
    return String(texto)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
};

window.isFuncaoMotorista = function(funcao) {
    if (!funcao) return false;
    return window.normalizarTextoRH(funcao).includes('motorista');
};

window.isContratoPJRH = function(tipoContrato) {
    const norm = window.normalizarTextoRH(tipoContrato);
    return norm === 'pj' || norm.includes('terceirizado');
};

window.atualizarVisibilidadeSalarioRH = function() {
    const tipo = document.getElementById('colTipoContrato')?.value || '';
    const wrap = document.getElementById('wrapColSalario');
    const input = document.getElementById('colSalario');
    const ehPJ = window.isContratoPJRH(tipo);

    if (wrap) wrap.style.display = ehPJ ? 'none' : '';
    if (ehPJ && input) input.value = '';
};

window.atualizarVisibilidadeSalarioReativarRH = function() {
    const tipo = document.getElementById('reativarTipoContrato')?.value || '';
    const wrap = document.getElementById('wrapReativarSalario');
    const input = document.getElementById('reativarSalario');
    const ehPJ = window.isContratoPJRH(tipo);

    if (wrap) wrap.style.display = ehPJ ? 'none' : '';
    if (ehPJ && input) input.value = '';
};

window.atualizarObrigatoriedadeToxicologico = function(funcao) {
    const lbl = document.getElementById('lblToxicologico');
    const hint = document.getElementById('hintToxicologico');
    const inputTox = document.getElementById('colToxicologico');
    const obrigatorio = window.isFuncaoMotorista(funcao);

    if (lbl) {
        lbl.innerText = obrigatorio ? 'Vencimento Toxicológico *' : 'Vencimento Toxicológico (Opcional)';
    }
    if (hint) {
        hint.innerText = obrigatorio
            ? 'Obrigatório para a função selecionada (Motorista).'
            : 'Obrigatório apenas para funções de Motorista.';
        hint.style.color = obrigatorio ? '#fbbf24' : 'var(--text-secondary)';
    }
    if (!obrigatorio && inputTox) {
        inputTox.classList.remove('campo-pendente');
        if (lbl) lbl.classList.remove('label-pendente');
    }
};

window.aoAlterarFuncaoRH = function(valor) {
    const headerCargo = document.getElementById('displayCargoHeader');
    if (headerCargo) headerCargo.innerText = valor || 'Função a definir';
    window.atualizarObrigatoriedadeToxicologico(valor);

    // Não preenche salário automaticamente quando o contrato for Terceirizado / PJ
    const tipoContrato = document.getElementById('colTipoContrato')?.value || '';
    if (window.isContratoPJRH(tipoContrato)) return;

    // Preenche automaticamente o Salário Base a partir de rh_cargos se o campo estiver vazio ou zerado
    const elSalario = document.getElementById('colSalario');
    if (elSalario && valor) {
        const salarioAtual = window.parseMoeda(elSalario.value);
        if (!salarioAtual || salarioAtual === 0) {
            const cargoObj = (window.cargosCadastradosDb || []).find(c => c.nome === valor);
            if (cargoObj && parseFloat(cargoObj.salario_base) > 0) {
                elSalario.value = (parseFloat(cargoObj.salario_base) * 100).toFixed(0);
                window.mascaraMoeda(elSalario);
            }
        }
    }
};

window.mapearNomesDuplicadosRH = function() {
    const contagem = {};
    window.mapaNomesDuplicadosRH = new Set();

    (window.listaColaboradoresDb || []).forEach(c => {
        const norm = window.normalizarTextoRH(c.nome);
        if (!norm) return;
        contagem[norm] = (contagem[norm] || 0) + 1;
    });

    Object.keys(contagem).forEach(norm => {
        if (contagem[norm] > 1) {
            window.mapaNomesDuplicadosRH.add(norm);
        }
    });
};

window.isNomeDuplicadoRH = function(nome) {
    const norm = window.normalizarTextoRH(nome);
    return norm ? window.mapaNomesDuplicadosRH.has(norm) : false;
};

window.aoDigitarNomeColaborador = function(valor) {
    document.getElementById('tituloFicha').innerText = valor || 'Novo Colaborador';

    const alertaBox = document.getElementById('alertaNomeDuplicadoInline');
    const txtAlerta = document.getElementById('txtAlertaNomeDuplicado');
    const inputNome = document.getElementById('colNome');
    if (!alertaBox || !txtAlerta || !inputNome) return;

    const norm = window.normalizarTextoRH(valor);
    const idAtual = document.getElementById('colaboradorId').value;

    if (!norm || norm.length < 3) {
        alertaBox.style.display = 'none';
        inputNome.classList.remove('campo-pendente');
        return;
    }

    const existente = (window.listaColaboradoresDb || []).find(c =>
        window.normalizarTextoRH(c.nome) === norm && String(c.id) !== String(idAtual)
    );

    if (existente) {
        const mat = existente.cod_funcionario ? String(existente.cod_funcionario).padStart(4, '0') : 'S/N';
        txtAlerta.innerText = `ALERTA DE SEGURANÇA: Já existe um colaborador com este nome (Matrícula: ${mat} | Status: ${existente.status || 'Ativo'}). O sistema não permitirá salvar cadastro duplicado.`;
        alertaBox.style.display = 'flex';
        inputNome.classList.add('campo-pendente');
    } else {
        alertaBox.style.display = 'none';
        inputNome.classList.remove('campo-pendente');
    }
};

// ==================== FILTRO EM CASCATA: SETOR -> CARGO ====================
window.filtrarCargosPorSetorEvent = function() {
    window.filtrarCargosPorSetor(this.value);
};

window.filtrarCargosPorSetor = function(setorId) {
    const selCargo = document.getElementById('colFuncao');
    if (!selCargo) return;

    let cargosFiltrados = window.cargosCadastradosDb || [];

    if (setorId) {
        cargosFiltrados = cargosFiltrados.filter(c => String(c.setor_id) === String(setorId) || !c.setor_id);
    }

    const valorAtual = selCargo.value;

    selCargo.innerHTML = '<option value="">Selecione um cargo...</option>' +
        cargosFiltrados.map(c => `<option value="${c.nome}">${c.nome}</option>`).join('');

    if (valorAtual && cargosFiltrados.some(c => c.nome === valorAtual)) {
        selCargo.value = valorAtual;
    } else if (valorAtual && !setorId && window.cargosCadastradosDb.some(c => c.nome === valorAtual)) {
        selCargo.innerHTML += `<option value="${valorAtual}">${valorAtual}</option>`;
        selCargo.value = valorAtual;
    }

    window.atualizarObrigatoriedadeToxicologico(selCargo.value);
};

// ==================== FILIAL E INICIALIZAÇÃO ====================
window.obterFilialUsuarioLogadoRH = function() {
    return (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL')
        ? parseInt(window.currentUser.filial_id) : null;
};

window.carregarFiliaisRH = async function() {
    try {
        if (!window.supabaseClient) return;
        const { data, error } = await window.supabaseClient
            .from('filiais')
            .select('id, nome')
            .order('nome', { ascending: true });
        if (error) throw error;
        window.listaFiliaisRH = data || [];
    } catch (e) {
        console.error("Erro ao carregar filiais no RH:", e);
        window.listaFiliaisRH = [];
    }
};

window.obterNomeFilialPorIdRH = function(filialId) {
    if (!filialId) return 'Matriz / Sem Filial';
    const f = (window.listaFiliaisRH || []).find(item => String(item.id) === String(filialId));
    return f ? f.nome : `Filial #${filialId}`;
};

window.initRHColaboradores = async function() {
    document.getElementById('viewListagemColaboradores').style.display = 'block';
    document.getElementById('viewFichaColaborador').style.display = 'none';

    const elNome = document.getElementById('filtroNome');
    const elMat = document.getElementById('filtroMatricula');
    const elStatus = document.getElementById('filtroStatusLista');
    if (elNome) elNome.value = '';
    if (elMat) elMat.value = '';
    if (elStatus) elStatus.value = '';

    window.filtroPendenciasAtivo = false;
    window.filtroDuplicadosAtivo = false;
    window.paginaAtualRH = 1;

    const selSetor = document.getElementById('colSetorId');
    if (selSetor) {
        selSetor.removeEventListener('change', window.filtrarCargosPorSetorEvent);
        selSetor.addEventListener('change', window.filtrarCargosPorSetorEvent);
    }

    await window.carregarFiliaisRH();
    await window.carregarSetoresGlobal();
    await window.carregarCursosGlobais();
    await window.carregarCargosControladoria();

    await window.carregarColaboradoresLista();
};

// ==================== LÓGICA DE ABAS E HEADER ====================
window.mudarAbaFichaRH = function(abaId) {
    document.querySelectorAll('.rh-tab-content').forEach(el => {
        el.style.display = 'none';
        el.classList.remove('active');
    });
    document.querySelectorAll('.rh-tab-btn').forEach(el => el.classList.remove('active'));

    const abaAlvo = document.getElementById(abaId);
    if (abaAlvo) {
        abaAlvo.style.display = 'block';
        abaAlvo.classList.add('active');
    }
    const btnAtivo = document.querySelector(`[onclick="window.mudarAbaFichaRH('${abaId}')"]`);
    if (btnAtivo) btnAtivo.classList.add('active');

    if (abaId === 'tabDocumentos') {
        window.sincronizarFardamentoDossie('operacional');
        window.renderizarChecklistDossie();
    }
    if (abaId === 'tabEscala') {
        window.carregarEscalaDossieColaborador(document.getElementById('colaboradorId').value);
    }
    if (abaId === 'tabProfissional') {
        window.atualizarVisibilidadeSalarioRH();
        window.carregarHistoricoVinculosRH(document.getElementById('colaboradorId').value);
    }
};

window.atualizarBotoesAcaoFichaRH = function() {
    const id = document.getElementById('colaboradorId')?.value;
    const status = document.getElementById('colStatus')?.value || 'Ativo';
    const isInativo = (status === 'Inativo' || status === 'Desligado');

    const btnReativar = document.getElementById('btnReativarFicha');
    const btnInativar = document.getElementById('btnExcluirFicha');
    const btnTransferir = document.getElementById('btnTransferirFicha');

    if (!id) {
        if (btnReativar) btnReativar.style.display = 'none';
        if (btnInativar) btnInativar.style.display = 'none';
        if (btnTransferir) btnTransferir.style.display = 'none';
        return;
    }

    if (btnReativar) btnReativar.style.display = isInativo ? 'flex' : 'none';
    if (btnInativar) btnInativar.style.display = isInativo ? 'none' : 'flex';
    if (btnTransferir) btnTransferir.style.display = isInativo ? 'none' : 'flex';
};

window.atualizarBadgeStatusHeader = function() {
    const val = document.getElementById('colStatus').value;
    const badge = document.getElementById('displayStatusHeader');
    if (val === 'Ativo') {
        badge.style.background = 'rgba(16, 185, 129, 0.1)';
        badge.style.color = 'var(--ccol-green-bright)';
        badge.style.borderColor = 'rgba(16, 185, 129, 0.3)';
        badge.innerHTML = '<i class="fas fa-check-circle"></i> Ativo';
    } else if (val === 'Inativo' || val === 'Desligado') {
        badge.style.background = 'rgba(239, 68, 68, 0.1)';
        badge.style.color = '#ef4444';
        badge.style.borderColor = 'rgba(239, 68, 68, 0.3)';
        badge.innerHTML = '<i class="fas fa-times-circle"></i> Desligado';
    } else if (val === 'Férias') {
        badge.style.background = 'rgba(59, 130, 246, 0.1)';
        badge.style.color = 'var(--ccol-blue-bright)';
        badge.style.borderColor = 'rgba(59, 130, 246, 0.3)';
        badge.innerHTML = '<i class="fas fa-umbrella-beach"></i> Férias';
    } else {
        badge.style.background = 'rgba(245, 158, 11, 0.1)';
        badge.style.color = '#f59e0b';
        badge.style.borderColor = 'rgba(245, 158, 11, 0.3)';
        badge.innerHTML = '<i class="fas fa-briefcase-medical"></i> Afastado';
    }
    window.atualizarBotoesAcaoFichaRH();
};

window.previewAvatarRH = function(input) {
    if (input.files && input.files[0]) {
        const reader = new FileReader();
        reader.onload = function(e) {
            document.getElementById('avatarPreviewRH').src = e.target.result;
        };
        reader.readAsDataURL(input.files[0]);
    }
};

// ==================== HISTÓRICO DE VÍNCULOS ANTERIORES ====================
window.carregarHistoricoVinculosRH = async function(colabId) {
    const tbody = document.getElementById('tbHistoricoVinculosRH');
    if (!tbody) return;

    if (!colabId || !window.supabaseClient) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 18px; color: #94a3b8;">Nenhum vínculo anterior registrado.</td></tr>';
        return;
    }

    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 14px; color: #94a3b8;"><i class="fas fa-spinner fa-spin"></i> Carregando vínculos...</td></tr>';

    try {
        const { data, error } = await window.supabaseClient
            .from('rh_colaboradores_vinculos')
            .select('*')
            .eq('colaborador_id', String(colabId))
            .order('created_at', { ascending: false });

        if (error) throw error;

        if (!data || data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 18px; color: #94a3b8;">Nenhum vínculo anterior registrado.</td></tr>';
            return;
        }

        const fmtDt = (d) => d ? String(d).split('-').reverse().join('/') : '-';
        tbody.innerHTML = data.map(v => `
            <tr>
                <td style="white-space:nowrap; color:#e2e8f0; font-weight:600;">${fmtDt(v.data_admissao)}</td>
                <td style="white-space:nowrap; color:#f87171; font-weight:600;">${fmtDt(v.data_desligamento)}</td>
                <td>
                    <strong style="color:#fff;">${v.funcao || '-'}</strong>
                    <div style="font-size:0.74rem; color:#94a3b8;">${v.tipo_contrato || '-'} • ${window.obterNomeFilialPorIdRH(v.filial_id)}</div>
                </td>
                <td style="color:#fbbf24;">${v.motivo_desligamento || v.tipo_desligamento || '-'}</td>
                <td style="color:#94a3b8;">${v.observacao || '-'}</td>
            </tr>
        `).join('');
    } catch (e) {
        console.error('Erro ao carregar histórico de vínculos:', e);
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 14px; color: #f87171;">Não foi possível carregar o histórico de vínculos.</td></tr>';
    }
};

// ==================== MÁSCARAS E VALIDAÇÕES ====================
window.mascaraCPF = function(campo) {
    let v = campo.value.replace(/\D/g, "");
    if (v.length > 11) v = v.substring(0, 11);
    if (v.length > 9) {
        v = v.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, "$1.$2.$3-$4");
    } else if (v.length > 6) {
        v = v.replace(/(\d{3})(\d{3})(\d{1,3})/, "$1.$2.$3");
    } else if (v.length > 3) {
        v = v.replace(/(\d{3})(\d{1,3})/, "$1.$2");
    }
    campo.value = v;
};

window.validarCPF = function(cpf) {
    if (!cpf) return true;
    let strCPF = cpf.replace(/[^\d]+/g, '');
    if (strCPF.length !== 11 || /^(\d)\1{10}$/.test(strCPF)) return false;
    let soma = 0, resto;
    for (let i = 1; i <= 9; i++) soma = soma + parseInt(strCPF.substring(i - 1, i)) * (11 - i);
    resto = (soma * 10) % 11;
    if ((resto == 10) || (resto == 11)) resto = 0;
    if (resto != parseInt(strCPF.substring(9, 10))) return false;
    soma = 0;
    for (let i = 1; i <= 10; i++) soma = soma + parseInt(strCPF.substring(i - 1, i)) * (12 - i);
    resto = (soma * 10) % 11;
    if ((resto == 10) || (resto == 11)) resto = 0;
    if (resto != parseInt(strCPF.substring(10, 11))) return false;
    return true;
};

window.mascaraTelefone = function(campo) {
    let v = campo.value.replace(/\D/g, "");
    if (v.length > 11) v = v.substring(0, 11);
    if (v.length > 10) {
        v = v.replace(/^(\d{2})(\d{5})(\d{4}).*/, "($1) $2-$3");
    } else if (v.length > 5) {
        v = v.replace(/^(\d{2})(\d{4})(\d{0,4}).*/, "($1) $2-$3");
    } else if (v.length > 2) {
        v = v.replace(/^(\d{2})(\d{0,5})/, "($1) $2");
    }
    campo.value = v;
};

window.mascaraMoeda = function(campo) {
    let v = campo.value.replace(/\D/g, "");
    if (v === "") { campo.value = ""; return; }
    v = (parseInt(v, 10) / 100).toFixed(2);
    v = v.replace(".", ",");
    v = v.replace(/(\d)(?=(\d{3})+(?!\d))/g, "$1.");
    campo.value = "R$ " + v;
};

window.parseMoeda = function(valorStr) {
    if (!valorStr) return 0;
    if (typeof valorStr === 'number') return valorStr;
    let str = String(valorStr).replace('R$', '').trim();
    str = str.replace(/\./g, '');
    str = str.replace(',', '.');
    return parseFloat(str) || 0;
};

window.mascaraCEP = function(campo) {
    let v = campo.value.replace(/\D/g, "");
    if (v.length > 8) v = v.substring(0, 8);
    v = v.replace(/^(\d{5})(\d)/, "$1-$2");
    campo.value = v;
};

window.buscarCep = async function(cep) {
    let cepLimpo = cep.replace(/\D/g, '');
    if (cepLimpo.length === 8) {
        try {
            let res = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
            let data = await res.json();
            if (!data.erro) {
                if (data.logradouro) document.getElementById('colLogradouro').value = data.logradouro;
                if (data.bairro) document.getElementById('colBairro').value = data.bairro;
                if (data.localidade) document.getElementById('colCidade').value = data.localidade;
                if (data.uf) document.getElementById('colUf').value = data.uf;
            }
        } catch (e) { console.log('Erro ao buscar CEP', e); }
    }
};

window.calcularDiferencaDatasAnos = function(dataIso) {
    if (!dataIso) return null;
    let dt = new Date(dataIso + 'T00:00:00');
    let hj = new Date();
    let anos = hj.getFullYear() - dt.getFullYear();
    let m = hj.getMonth() - dt.getMonth();
    if (m < 0 || (m === 0 && hj.getDate() < dt.getDate())) anos--;
    return anos;
};

window.calcularTempoDeCasaTexto = function(dataIso) {
    if (!dataIso) return null;
    let dtAdmissao = new Date(dataIso + 'T00:00:00');
    let hj = new Date();
    hj.setHours(0, 0, 0, 0);

    if (dtAdmissao > hj) return "Admissão no futuro";

    let anos = hj.getFullYear() - dtAdmissao.getFullYear();
    let meses = hj.getMonth() - dtAdmissao.getMonth();
    let dias = hj.getDate() - dtAdmissao.getDate();

    if (dias < 0) {
        meses--;
        let ultimoDiaMesAnterior = new Date(hj.getFullYear(), hj.getMonth(), 0).getDate();
        dias += ultimoDiaMesAnterior;
    }

    if (meses < 0) {
        anos--;
        meses += 12;
    }

    let partes = [];
    if (anos > 0) partes.push(anos + (anos === 1 ? " ano" : " anos"));
    if (meses > 0) partes.push(meses + (meses === 1 ? " mês" : " meses"));
    if (dias > 0) partes.push(dias + (dias === 1 ? " dia" : " dias"));

    if (partes.length === 0) return "Iniciou hoje";
    if (partes.length === 1) return `${partes[0]} de empresa`;
    if (partes.length === 2) return `${partes[0]} e ${partes[1]} de empresa`;
    if (partes.length === 3) return `${partes[0]}, ${partes[1]} e ${partes[2]} de empresa`;
};

window.getVencimentoExperiencia = function(c) {
    if (c.vencimento_experiencia) return c.vencimento_experiencia;
    if (c.data_admissao) {
        let dt = new Date(c.data_admissao + 'T00:00:00');
        dt.setDate(dt.getDate() + 90);
        const ano = dt.getFullYear();
        const mes = String(dt.getMonth() + 1).padStart(2, '0');
        const dia = String(dt.getDate()).padStart(2, '0');
        return `${ano}-${mes}-${dia}`;
    }
    return null;
};

window.calcularVencimentoExperiencia = function() {
    const dtAdmissao = document.getElementById('colDataAdmissao').value;
    if (dtAdmissao) {
        let dt = new Date(dtAdmissao + 'T00:00:00');
        dt.setDate(dt.getDate() + 90);
        const ano = dt.getFullYear();
        const mes = String(dt.getMonth() + 1).padStart(2, '0');
        const dia = String(dt.getDate()).padStart(2, '0');
        document.getElementById('colVencimentoExperiencia').value = `${ano}-${mes}-${dia}`;
    }
};

window.atualizarLabelsTempo = function() {
    let dtNascimento = document.getElementById('colDataNascimento').value;
    let dtAdmissao = document.getElementById('colDataAdmissao').value;

    let lblIdade = document.getElementById('lblIdade');
    let lblTempo = document.getElementById('lblTempoCasa');

    if (dtNascimento) {
        let anos = window.calcularDiferencaDatasAnos(dtNascimento);
        lblIdade.innerHTML = anos !== null ? `<i class="fas fa-birthday-cake"></i> Idade: ${anos} anos` : '';
    } else {
        lblIdade.innerHTML = '';
    }

    if (dtAdmissao) {
        let textoTempo = window.calcularTempoDeCasaTexto(dtAdmissao);
        lblTempo.innerHTML = textoTempo ? `<i class="fas fa-clock"></i> ${textoTempo}` : '';
    } else {
        lblTempo.innerHTML = '';
    }
};

window.diasParaVencer = function(dataIso) {
    if (!dataIso) return null;
    let d = new Date(dataIso + 'T00:00:00');
    let hj = new Date();
    hj.setHours(0, 0, 0, 0);
    return Math.floor((d.getTime() - hj.getTime()) / (1000 * 3600 * 24));
};

window.analisarVencimentosColaborador = function(c) {
    let alertas = [];
    ['cnh_vencimento', 'aso_vencimento', 'toxicologico_vencimento'].forEach(campo => {
        if (c[campo]) {
            let dias = window.diasParaVencer(c[campo]);
            let nomeDoAviso = campo.split('_')[0].toUpperCase();
            if (dias < 0) alertas.push({ nome: nomeDoAviso, status: 'Vencido', cor: '#ef4444' });
            else if (dias <= 30) alertas.push({ nome: nomeDoAviso, status: `Vence em ${dias}d`, cor: '#f59e0b' });
        }
    });

    if (c.status === 'Ativo' && c.tipo_contrato === 'Temporário') {
        let expDate = window.getVencimentoExperiencia(c);
        if (expDate) {
            let dias = window.diasParaVencer(expDate);
            if (dias < 0) alertas.push({ nome: 'EXP. VENCIDA', status: 'Efetivar ou Desligar', cor: '#ef4444' });
            else if (dias <= 30) alertas.push({ nome: 'FIM EXPERIÊNCIA', status: `Vence em ${dias}d`, cor: '#f59e0b' });
        }
    }

    if (c.cursos_vencimentos) {
        Object.keys(c.cursos_vencimentos).forEach(curso => {
            if (c.cursos_vencimentos[curso]) {
                let dias = window.diasParaVencer(c.cursos_vencimentos[curso]);
                if (dias < 0) alertas.push({ nome: curso, status: 'Vencido', cor: '#ef4444' });
                else if (dias <= 30) alertas.push({ nome: curso, status: `Vence em ${dias}d`, cor: '#f59e0b' });
            }
        });
    }
    return alertas;
};

// ==================== CARREGAR DADOS BÁSICOS ====================
window.carregarSetoresGlobal = async function() {
    try {
        let query = window.supabaseClient.from('setores').select('id, nome, filial_id').eq('status', 'Ativo');

        const filialLogada = window.obterFilialUsuarioLogadoRH();
        if (filialLogada !== null) {
            query = query.eq('filial_id', filialLogada);
        }

        const { data, error } = await query;
        if (error) throw error;

        const selSetor = document.getElementById('colSetorId');
        if (selSetor) selSetor.innerHTML = '<option value="">Selecione um setor...</option>' + data.map(s => `<option value="${s.id}">${s.nome}</option>`).join('');

        const selFiltroSetor = document.getElementById('filtroSetorLista');
        if (selFiltroSetor) selFiltroSetor.innerHTML = '<option value="">Todos os Setores</option>' + data.map(s => `<option value="${s.id}">${s.nome}</option>`).join('');
    } catch (e) { console.error("Erro ao carregar setores:", e); }
};

window.carregarCargosControladoria = async function() {
    try {
        let query = window.supabaseClient
            .from('rh_cargos')
            .select('id, nome, filial_id, setor_id, salario_base')
            .eq('status', 'Ativo')
            .order('nome', { ascending: true });

        const filialLogada = window.obterFilialUsuarioLogadoRH();
        if (filialLogada !== null) {
            query = query.or(`filial_id.eq.${filialLogada},filial_id.is.null`);
        }

        const { data, error } = await query;
        if (error) throw error;

        window.cargosCadastradosDb = data || [];

        const setorAtual = document.getElementById('colSetorId') ? document.getElementById('colSetorId').value : '';
        window.filtrarCargosPorSetor(setorAtual);
    } catch (e) { console.error("Erro ao carregar cargos do RH:", e); }
};

window.verificarPendenciasCadastro = function(colaborador) {
    let camposFaltando = [];

    window.camposBaseObrigatorios.forEach(campo => {
        if (!colaborador[campo.key] || String(colaborador[campo.key]).trim() === '') {
            camposFaltando.push({
                key: campo.key,
                id: campo.id,
                nome: campo.key.replace('_', ' ').toUpperCase()
            });
        }
    });

    if (window.isFuncaoMotorista(colaborador.funcao)) {
        if (!colaborador.toxicologico_vencimento || String(colaborador.toxicologico_vencimento).trim() === '') {
            camposFaltando.push({
                key: 'toxicologico_vencimento',
                id: 'colToxicologico',
                nome: 'TOXICOLÓGICO VENCIMENTO'
            });
        }
    }

    if (colaborador.cpf && !window.validarCPF(colaborador.cpf)) {
        camposFaltando.push({ key: 'cpf', id: 'colCpf', nome: 'CPF Inválido' });
    }

    if (window.listaCursosAtivos && window.listaCursosAtivos.length > 0) {
        const cursosSalvos = colaborador.cursos_vencimentos || {};
        window.listaCursosAtivos.forEach(curso => {
            const dataCurso = cursosSalvos[curso.nome];
            if (!dataCurso || String(dataCurso).trim() === '') {
                const inputId = `curso_input_${curso.id || curso.nome.replace(/\s+/g, '_')}`;
                camposFaltando.push({
                    key: `curso_${curso.nome}`,
                    id: inputId,
                    nome: `Curso Pendente: ${curso.nome}`,
                    tipo: 'curso'
                });
            }
        });
    }

    return camposFaltando;
};

window.limparValidacaoVisualFicha = function() {
    document.getElementById('alertaCamposPendentes').style.display = 'none';
    const alertaDup = document.getElementById('alertaNomeDuplicadoInline');
    if (alertaDup) alertaDup.style.display = 'none';
    const inputNome = document.getElementById('colNome');
    if (inputNome) inputNome.classList.remove('campo-pendente');

    const idsParaLimpar = [
        ...window.camposBaseObrigatorios.map(c => c.id),
        'colRg',
        'colToxicologico',
        'colLogradouro',
        'colCidade'
    ];

    idsParaLimpar.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.classList.remove('campo-pendente');
            if (el.previousElementSibling && el.previousElementSibling.tagName === 'LABEL') {
                el.previousElementSibling.classList.remove('label-pendente');
            }
        }
    });

    document.querySelectorAll('.input-curso-dinamico').forEach(el => {
        el.classList.remove('campo-pendente');
        if (el.previousElementSibling && el.previousElementSibling.tagName === 'LABEL') {
            el.previousElementSibling.classList.remove('label-pendente');
        }
    });
};

// ==================== TRANSIÇÃO E LÓGICA DA FICHA COMPLETA ====================
window.voltarParaListagem = function() {
    document.getElementById('viewFichaColaborador').style.display = 'none';
    document.getElementById('viewListagemColaboradores').style.display = 'block';
};

window.calcularProximaMatriculaFull = function() {
    let novoCod = 1;
    if (window.listaColaboradoresDb.length > 0) {
        const codigos = window.listaColaboradoresDb.map(c => parseInt(c.cod_funcionario)).filter(n => !isNaN(n) && n > 0).sort((a, b) => a - b);
        for (let i = 1; i <= codigos.length + 1; i++) {
            if (!codigos.includes(i)) { novoCod = i; break; }
        }
    }
    return novoCod;
};

window.abrirFichaCompleta = async function(id = null) {
    document.getElementById('viewListagemColaboradores').style.display = 'none';
    document.getElementById('viewFichaColaborador').style.display = 'block';

    window.mudarAbaFichaRH('tabPessoais');
    window.limparValidacaoVisualFicha();
    await window.carregarSetoresGlobal();
    await window.carregarCargosControladoria();

    document.getElementById('colFoto').value = '';
    const elAnexosAvulsos = document.getElementById('colAnexos');
    if (elAnexosAvulsos) elAnexosAvulsos.value = '';
    const inputAsoArq = document.getElementById('colAsoArquivo');
    if (inputAsoArq) inputAsoArq.value = '';
    const containerLinkAso = document.getElementById('containerLinkAsoAtual');
    if (containerLinkAso) containerLinkAso.innerHTML = '';
    const containerLinkFoto = document.getElementById('containerLinkFotoAtual');
    if (containerLinkFoto) containerLinkFoto.innerHTML = '';

    window.dossieArquivosSalvos = [];
    window.dossieArquivosPendentes = {};
    window.dossieAvulsosPendentes = [];

    if (id) {
        const c = window.listaColaboradoresDb.find(x => x.id === id);
        if (!c) return;

        document.getElementById('tituloFicha').innerText = c.nome;
        document.getElementById('displayCargoHeader').innerText = c.funcao || 'Cargo não informado';
        document.getElementById('colCodFuncionarioDisplay').innerText = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : 'N/A';
        document.getElementById('avatarPreviewRH').src = c.foto_url ? c.foto_url : `https://ui-avatars.com/api/?name=${encodeURIComponent(c.nome)}&background=1e293b&color=60a5fa&size=150`;

        document.getElementById('colaboradorId').value = c.id;

        document.getElementById('colStatus').value = c.status || 'Ativo';
        window.atualizarBadgeStatusHeader();

        document.getElementById('colTipoContrato').value = c.tipo_contrato || 'CLT';
        document.getElementById('colSetorId').value = c.setor_id || '';

        window.filtrarCargosPorSetor(c.setor_id);

        document.getElementById('colPlanoSaude').value = c.plano_saude || 'Não';
        document.getElementById('colSindicato').value = c.ativo_sindicato || 'Não';

        document.getElementById('colCpf').value = c.cpf || '';
        if (c.cpf) window.mascaraCPF(document.getElementById('colCpf'));

        document.getElementById('colRg').value = c.rg || '';
        document.getElementById('colNome').value = c.nome || '';

        document.getElementById('colDataNascimento').value = c.data_nascimento || '';
        document.getElementById('colDataAdmissao').value = c.data_admissao || '';
        document.getElementById('colVencimentoExperiencia').value = c.vencimento_experiencia || '';
        document.getElementById('colDataDesligamento').value = c.data_desligamento || '';
        const elTipoDesl = document.getElementById('colTipoDesligamento');
        if (elTipoDesl) elTipoDesl.value = c.tipo_desligamento || '';
        const elMotivoDesl = document.getElementById('colMotivoDesligamento');
        if (elMotivoDesl) elMotivoDesl.value = c.motivo_desligamento || '';
        window.atualizarLabelsTempo();

        const selFuncao = document.getElementById('colFuncao');
        if (selFuncao) {
            const funcaoAtual = c.funcao || '';
            if (funcaoAtual && !Array.from(selFuncao.options).some(opt => opt.value === funcaoAtual)) {
                const optLegado = document.createElement('option');
                optLegado.value = funcaoAtual;
                optLegado.textContent = funcaoAtual;
                selFuncao.appendChild(optLegado);
            }
            selFuncao.value = funcaoAtual;
        }
        window.atualizarObrigatoriedadeToxicologico(c.funcao || '');

        document.getElementById('colTelefone').value = c.telefone || '';
        if (c.telefone) window.mascaraTelefone(document.getElementById('colTelefone'));

        if (!window.isContratoPJRH(c.tipo_contrato) && c.salario_base !== null && c.salario_base !== undefined && c.salario_base !== "") {
            let elSalario = document.getElementById('colSalario');
            elSalario.value = (parseFloat(c.salario_base) * 100).toFixed(0);
            window.mascaraMoeda(elSalario);
        } else {
            document.getElementById('colSalario').value = '';
        }
        window.atualizarVisibilidadeSalarioRH();

        document.getElementById('colCep').value = c.cep || '';
        if (c.cep) window.mascaraCEP(document.getElementById('colCep'));
        document.getElementById('colLogradouro').value = c.logradouro || c.endereco || '';
        document.getElementById('colNumero').value = c.numero || '';
        document.getElementById('colBairro').value = c.bairro || '';
        document.getElementById('colCidade').value = c.cidade || '';
        document.getElementById('colUf').value = c.uf || '';

        document.getElementById('colEmailCorp').value = c.email_corp || '';
        document.getElementById('colEmailPessoal').value = c.email_pessoal || '';

        document.getElementById('colContatoEmergenciaNome').value = c.emergencia_nome || '';
        document.getElementById('colContatoEmergenciaTel').value = c.emergencia_tel || '';
        if (c.emergencia_tel) window.mascaraTelefone(document.getElementById('colContatoEmergenciaTel'));

        document.getElementById('colBanco').value = c.banco || '';
        document.getElementById('colAgencia').value = c.agencia || '';
        document.getElementById('colConta').value = c.conta || '';
        document.getElementById('colChavePix').value = c.chave_pix || '';

        document.getElementById('colTamanhoCamisa').value = c.tamanho_camisa || '';
        document.getElementById('colTamanhoCalca').value = c.tamanho_calca || '';
        document.getElementById('colTamanhoCalcado').value = c.tamanho_calcado || '';
        window.sincronizarFardamentoDossie('operacional');

        document.getElementById('colCnhNumero').value = c.cnh_numero || '';
        document.getElementById('colCnhCategoria').value = c.cnh_categoria || '';
        document.getElementById('colCnhVencimento').value = c.cnh_vencimento || '';
        document.getElementById('colExperiencia').value = c.experiencia_texto || '';

        document.getElementById('colAsoVencimento').value = c.aso_vencimento || '';
        document.getElementById('colToxicologico').value = c.toxicologico_vencimento || '';
        document.getElementById('colObservacoes').value = c.observacoes || '';

        if (c.aso_arquivo_url && containerLinkAso) {
            containerLinkAso.innerHTML = `<a href="${c.aso_arquivo_url}" target="_blank" class="btn-primary-green" style="display:inline-flex; align-items:center; gap:6px; padding: 6px 12px; font-size: 0.8rem; text-decoration: none;"><i class="fas fa-file-medical"></i> Visualizar ASO Anexado</a>`;
        }

        if (c.foto_url && containerLinkFoto) {
            containerLinkFoto.innerHTML = `<a href="${c.foto_url}" target="_blank" class="btn-primary-green" style="display:inline-flex; align-items:center; gap:6px; padding: 6px 12px; font-size: 0.8rem; text-decoration: none;"><i class="fas fa-image"></i> Ver Foto Atual</a>`;
        }

        window.montarCamposCursosDinamicosFull(c.cursos_vencimentos || {});

        if (c.documentos_urls && Array.isArray(c.documentos_urls)) {
            window.dossieArquivosSalvos = [...c.documentos_urls];
        }
        window.renderizarChecklistDossie();
        await window.carregarEscalaDossieColaborador(c.id);
        await window.carregarHistoricoVinculosRH(c.id);

        const pendencias = window.verificarPendenciasCadastro(c);
        if (pendencias.length > 0 && c.status !== 'Inativo' && c.status !== 'Desligado') {
            document.getElementById('alertaCamposPendentes').style.display = 'flex';
            pendencias.forEach(p => {
                if (p.id) {
                    const el = document.getElementById(p.id);
                    if (el) {
                        el.classList.add('campo-pendente');
                        if (el.previousElementSibling && el.previousElementSibling.tagName === 'LABEL') {
                            el.previousElementSibling.classList.add('label-pendente');
                        }
                    }
                }
            });
        }

        window.aoDigitarNomeColaborador(c.nome);
    } else {
        document.getElementById('tituloFicha').innerText = 'Novo Colaborador';
        document.getElementById('displayCargoHeader').innerText = 'Função a definir';
        document.getElementById('avatarPreviewRH').src = 'https://ui-avatars.com/api/?name=Colaborador&background=1e293b&color=60a5fa&size=150';

        document.getElementById('colaboradorId').value = '';
        const proximoCod = window.calcularProximaMatriculaFull();
        document.getElementById('colCodFuncionarioDisplay').innerText = String(proximoCod).padStart(4, '0');

        const campos = [
            'colCpf', 'colRg', 'colNome', 'colDataNascimento', 'colDataAdmissao',
            'colFuncao', 'colTelefone', 'colSalario', 'colCep', 'colLogradouro', 'colNumero', 'colBairro', 'colCidade', 'colUf', 'colEmailCorp', 'colEmailPessoal',
            'colContatoEmergenciaNome', 'colContatoEmergenciaTel', 'colBanco', 'colAgencia', 'colConta', 'colChavePix',
            'colCnhNumero', 'colCnhCategoria', 'colCnhVencimento', 'colExperiencia', 'colAsoVencimento', 'colToxicologico', 'colObservacoes',
            'colVencimentoExperiencia', 'colDataDesligamento', 'colTipoDesligamento', 'colMotivoDesligamento'
        ];

        campos.forEach(el => document.getElementById(el).value = '');

        document.getElementById('colTamanhoCamisa').value = '';
        document.getElementById('colTamanhoCalca').value = '';
        document.getElementById('colTamanhoCalcado').value = '';
        window.sincronizarFardamentoDossie('operacional');

        document.getElementById('colStatus').value = 'Ativo';
        document.getElementById('colTipoContrato').value = 'CLT';
        window.atualizarBadgeStatusHeader();
        window.atualizarVisibilidadeSalarioRH();

        document.getElementById('colSetorId').value = '';
        window.filtrarCargosPorSetor('');
        window.atualizarObrigatoriedadeToxicologico('');

        document.getElementById('colPlanoSaude').value = 'Não';
        document.getElementById('colSindicato').value = 'Não';

        window.atualizarLabelsTempo();
        window.montarCamposCursosDinamicosFull({});
        window.renderizarChecklistDossie();
        await window.carregarEscalaDossieColaborador(null);
        await window.carregarHistoricoVinculosRH(null);
    }
};

window.salvarColaboradorFicha = async function() {
    const id = document.getElementById('colaboradorId').value;

    const getValue = (elId) => document.getElementById(elId).value;
    const getDateValue = (elId) => { const val = document.getElementById(elId).value; return val ? val : null; };

    const nomeLimpo = getValue('colNome').trim();
    if (!nomeLimpo) {
        alert('O Nome Completo é obrigatório para salvar a ficha.');
        window.mudarAbaFichaRH('tabPessoais');
        document.getElementById('colNome').focus();
        return;
    }

    // ==================== BLOQUEIO DE SEGURANÇA: NOME DUPLICADO ====================
    const nomeNormalizado = window.normalizarTextoRH(nomeLimpo);
    let duplicadoEncontrado = (window.listaColaboradoresDb || []).find(c =>
        window.normalizarTextoRH(c.nome) === nomeNormalizado && String(c.id) !== String(id)
    );

    if (!duplicadoEncontrado && window.supabaseClient) {
        try {
            const { data: todosNomes } = await window.supabaseClient
                .from('rh_colaboradores')
                .select('id, nome, cod_funcionario, filial_id, status');
            if (todosNomes && Array.isArray(todosNomes)) {
                duplicadoEncontrado = todosNomes.find(c =>
                    window.normalizarTextoRH(c.nome) === nomeNormalizado && String(c.id) !== String(id)
                );
            }
        } catch (errCheck) {
            console.warn("Não foi possível verificar duplicidade global:", errCheck);
        }
    }

    if (duplicadoEncontrado) {
        const filialNome = window.obterNomeFilialPorIdRH(duplicadoEncontrado.filial_id);
        const matDup = duplicadoEncontrado.cod_funcionario ? String(duplicadoEncontrado.cod_funcionario).padStart(4, '0') : 'S/N';
        alert(
            `BLOQUEIO DE SEGURANÇA - CADASTRO DUPLICADO!\n\n` +
            `Já existe um colaborador cadastrado com o nome "${duplicadoEncontrado.nome}".\n` +
            `• Matrícula: ${matDup}\n` +
            `• Filial: ${filialNome}\n` +
            `• Status: ${duplicadoEncontrado.status || 'Ativo'}\n\n` +
            `Por segurança, não é permitido cadastrar colaboradores com o mesmo nome. Caso ele tenha mudado de unidade, utilize a opção "Transferir de Filial" ou "Reativar / Readmitir".`
        );
        window.mudarAbaFichaRH('tabPessoais');
        document.getElementById('colNome').focus();
        return;
    }

    let cpfInput = getValue('colCpf');
    if (cpfInput && !window.validarCPF(cpfInput)) {
        alert("O CPF inserido é inválido. Por favor, corrija antes de salvar.");
        window.mudarAbaFichaRH('tabPessoais');
        document.getElementById('colCpf').focus();
        return;
    }

    const cursosVencimentosObj = {};
    document.querySelectorAll('.input-curso-dinamico').forEach(input => {
        const nomeCurso = input.getAttribute('data-cursonome');
        const valorData = input.value;
        if (valorData) cursosVencimentosObj[nomeCurso] = valorData;
    });

    const logradouroVal = getValue('colLogradouro').trim();
    const numeroVal = getValue('colNumero').trim();
    const bairroVal = getValue('colBairro').trim();
    const cidadeVal = getValue('colCidade').trim();
    const ufVal = getValue('colUf').trim();

    const enderecoMontado = [
        logradouroVal,
        numeroVal ? `nº ${numeroVal}` : '',
        bairroVal,
        cidadeVal && ufVal ? `${cidadeVal} - ${ufVal}` : (cidadeVal || ufVal)
    ].filter(Boolean).join(', ');

    const tipoContratoVal = getValue('colTipoContrato');
    const funcaoSelecionada = getValue('colFuncao');
    const cargoEncontrado = (window.cargosCadastradosDb || []).find(c => c.nome === funcaoSelecionada);

    let dados = {
        setor_id: getValue('colSetorId') ? parseInt(getValue('colSetorId')) : null,
        cargo_id: cargoEncontrado ? cargoEncontrado.id : null,
        status: getValue('colStatus'),
        tipo_contrato: tipoContratoVal,
        plano_saude: getValue('colPlanoSaude'),
        ativo_sindicato: getValue('colSindicato'),
        nome: nomeLimpo,
        cpf: cpfInput,
        rg: getValue('colRg'),
        data_nascimento: getDateValue('colDataNascimento'),
        data_admissao: getDateValue('colDataAdmissao'),
        vencimento_experiencia: getDateValue('colVencimentoExperiencia'),
        data_desligamento: getDateValue('colDataDesligamento'),
        tipo_desligamento: document.getElementById('colTipoDesligamento') ? (document.getElementById('colTipoDesligamento').value || null) : null,
        motivo_desligamento: document.getElementById('colMotivoDesligamento') ? (document.getElementById('colMotivoDesligamento').value || null) : null,
        funcao: funcaoSelecionada,
        telefone: getValue('colTelefone'),
        salario_base: window.isContratoPJRH(tipoContratoVal) ? null : window.parseMoeda(getValue('colSalario')),
        cep: getValue('colCep'),
        logradouro: logradouroVal || null,
        numero: numeroVal || null,
        bairro: bairroVal || null,
        cidade: cidadeVal || null,
        uf: ufVal || null,
        endereco: enderecoMontado || null,

        email_corp: getValue('colEmailCorp'),
        email_pessoal: getValue('colEmailPessoal'),

        emergencia_nome: getValue('colContatoEmergenciaNome'),
        emergencia_tel: getValue('colContatoEmergenciaTel'),

        banco: getValue('colBanco'),
        agencia: getValue('colAgencia'),
        conta: getValue('colConta'),
        chave_pix: getValue('colChavePix'),

        tamanho_camisa: getValue('colTamanhoCamisa'),
        tamanho_calca: getValue('colTamanhoCalca'),
        tamanho_calcado: getValue('colTamanhoCalcado'),

        cnh_numero: getValue('colCnhNumero'),
        cnh_categoria: getValue('colCnhCategoria'),
        cnh_vencimento: getDateValue('colCnhVencimento'),
        experiencia_texto: getValue('colExperiencia'),

        aso_vencimento: getDateValue('colAsoVencimento'),
        toxicologico_vencimento: getDateValue('colToxicologico'),

        cursos_vencimentos: cursosVencimentosObj,
        observacoes: getValue('colObservacoes')
    };

    if (!id) dados.cod_funcionario = window.calcularProximaMatriculaFull();

    try {
        const inputFoto = document.getElementById('colFoto');
        const inputAsoArquivo = document.getElementById('colAsoArquivo');

        const temFoto = inputFoto && inputFoto.files.length > 0;
        const temAsoArquivo = inputAsoArquivo && inputAsoArquivo.files.length > 0;
        const chavesChecklistPendentes = Object.keys(window.dossieArquivosPendentes || {});
        const temChecklistPendente = chavesChecklistPendentes.length > 0;
        const temAvulsosPendentes = (window.dossieAvulsosPendentes || []).length > 0;

        let docUrlsFinais = [...(window.dossieArquivosSalvos || [])];

        if (window.supabaseClient && (temFoto || temAsoArquivo || temChecklistPendente || temAvulsosPendentes)) {
            const pastaColab = window.gerarPastaColaboradorStorage(nomeLimpo);
            const timestamp = Date.now();

            if (temFoto) {
                const file = inputFoto.files[0];
                const fileExt = file.name.split('.').pop();
                const fileName = `${pastaColab}/foto_perfil_${timestamp}.${fileExt}`;
                const { error } = await window.supabaseClient.storage.from('rh_arquivos').upload(fileName, file, { upsert: true });
                if (!error) {
                    const { data: publicUrlData } = window.supabaseClient.storage.from('rh_arquivos').getPublicUrl(fileName);
                    dados.foto_url = publicUrlData.publicUrl;
                }
            }

            if (temAsoArquivo) {
                const file = inputAsoArquivo.files[0];
                const fileExt = file.name.split('.').pop();
                const fileName = `${pastaColab}/aso_${timestamp}.${fileExt}`;
                const { error } = await window.supabaseClient.storage.from('rh_arquivos').upload(fileName, file, { upsert: true });
                if (!error) {
                    const { data: publicUrlData } = window.supabaseClient.storage.from('rh_arquivos').getPublicUrl(fileName);
                    dados.aso_arquivo_url = publicUrlData.publicUrl;
                }
            }

            for (const docKey of chavesChecklistPendentes) {
                const arquivos = window.dossieArquivosPendentes[docKey] || [];
                for (let i = 0; i < arquivos.length; i++) {
                    const file = arquivos[i];
                    const fileExt = file.name.split('.').pop();
                    const fileName = `${pastaColab}/${docKey}_${timestamp}_${i}.${fileExt}`;
                    const { error } = await window.supabaseClient.storage.from('rh_arquivos').upload(fileName, file, { upsert: true });
                    if (!error) {
                        const { data: publicUrlData } = window.supabaseClient.storage.from('rh_arquivos').getPublicUrl(fileName);
                        docUrlsFinais.push(`${publicUrlData.publicUrl}#doc_key=${docKey}`);
                    }
                }
            }

            for (let i = 0; i < (window.dossieAvulsosPendentes || []).length; i++) {
                const file = window.dossieAvulsosPendentes[i];
                const fileExt = file.name.split('.').pop();
                const fileName = `${pastaColab}/avulso_${timestamp}_${i}.${fileExt}`;
                const { error } = await window.supabaseClient.storage.from('rh_arquivos').upload(fileName, file, { upsert: true });
                if (!error) {
                    const { data: publicUrlData } = window.supabaseClient.storage.from('rh_arquivos').getPublicUrl(fileName);
                    docUrlsFinais.push(publicUrlData.publicUrl);
                }
            }
        }

        dados.documentos_urls = docUrlsFinais;

        if (!id) {
            dados.filial_id = window.obterFilialUsuarioLogadoRH();
        }

        const modeloEscalaEscolhido = document.getElementById('dossieEscalaModelo')?.value || '';

        if (id) {
            await db.updateColaborador(id, dados);
            if (modeloEscalaEscolhido) {
                await window.salvarEscalaDossieColaborador(id, true);
            }
            if (typeof window.registrarLogAuditoria === 'function') window.registrarLogAuditoria('RH', 'Edição', `Ficha atualizada: ${dados.nome}`, 'Info');
            alert('Ficha atualizada com sucesso!');
        } else {
            await db.addColaborador(dados);
            if (modeloEscalaEscolhido && window.supabaseClient) {
                const { data: recemCriado } = await window.supabaseClient
                    .from('rh_colaboradores')
                    .select('id')
                    .eq('nome', dados.nome)
                    .order('id', { ascending: false })
                    .limit(1)
                    .maybeSingle();
                if (recemCriado && recemCriado.id) {
                    await window.salvarEscalaDossieColaborador(recemCriado.id, true);
                }
            }
            if (typeof window.registrarLogAuditoria === 'function') window.registrarLogAuditoria('RH', 'Criação', `Novo colaborador: ${dados.nome}`, 'Info');
            alert('Novo colaborador cadastrado com sucesso!');
        }

        await window.carregarColaboradoresLista();
        window.filtrarColaboradoresLista();
        window.voltarParaListagem();
    } catch (e) {
        console.error(e);
        alert('Erro ao salvar no banco de dados. Verifique a conexão ou se o bucket foi criado.');
    }
};

// ==================== REATIVAÇÃO / READMISSÃO DE COLABORADOR ====================
window.abrirModalReativarAtual = function() {
    const id = document.getElementById('colaboradorId')?.value;
    if (!id) return;
    window.abrirModalReativarColaborador(id);
};

window.abrirModalReativarColaborador = async function(id) {
    const colab = window.listaColaboradoresDb.find(c => String(c.id) === String(id));
    if (!colab) return alert('Colaborador não encontrado.');

    if (!window.listaFiliaisRH || window.listaFiliaisRH.length === 0) {
        await window.carregarFiliaisRH();
    }
    if (!window.cargosCadastradosDb || window.cargosCadastradosDb.length === 0) {
        await window.carregarCargosControladoria();
    }

    document.getElementById('reativarColabId').value = colab.id;
    document.getElementById('reativarColabNome').innerText = colab.nome;

    const admAnt = colab.data_admissao ? colab.data_admissao.split('-').reverse().join('/') : '-';
    const deslAnt = colab.data_desligamento ? colab.data_desligamento.split('-').reverse().join('/') : '-';
    document.getElementById('reativarUltimoVinculo').innerText =
        `Último vínculo: ${colab.funcao || 'Sem função'} (${admAnt} até ${deslAnt}) • ${colab.motivo_desligamento || 'Sem motivo registrado'}`;

    document.getElementById('reativarDataAdmissao').value = new Date().toISOString().split('T')[0];
    document.getElementById('reativarTipoContrato').value = colab.tipo_contrato || 'CLT';
    document.getElementById('reativarObservacao').value = '';

    const selFilial = document.getElementById('reativarFilialId');
    const filialLogada = window.obterFilialUsuarioLogadoRH();
    const filiaisOpts = (window.listaFiliaisRH || []).filter(f => filialLogada === null || Number(f.id) === filialLogada);
    selFilial.innerHTML = filiaisOpts.map(f => `<option value="${f.id}">${f.nome}</option>`).join('');
    if (colab.filial_id && filiaisOpts.some(f => String(f.id) === String(colab.filial_id))) {
        selFilial.value = String(colab.filial_id);
    }

    await window.aoMudarFilialReativacaoRH(colab.setor_id, colab.funcao);

    const elSalario = document.getElementById('reativarSalario');
    if (!window.isContratoPJRH(colab.tipo_contrato) && colab.salario_base && parseFloat(colab.salario_base) > 0) {
        elSalario.value = (parseFloat(colab.salario_base) * 100).toFixed(0);
        window.mascaraMoeda(elSalario);
    } else {
        elSalario.value = '';
    }
    window.atualizarVisibilidadeSalarioReativarRH();

    document.getElementById('modalReativarColaborador').classList.add('show');
};

window.fecharModalReativarColaborador = function() {
    document.getElementById('modalReativarColaborador').classList.remove('show');
};

window.aoMudarFilialReativacaoRH = async function(setorPreSelecionado = null, funcaoPreSelecionada = null) {
    const filialId = parseInt(document.getElementById('reativarFilialId')?.value, 10);
    const selSetor = document.getElementById('reativarSetorId');
    if (!selSetor || !window.supabaseClient) return;

    let qSet = window.supabaseClient.from('setores').select('id, nome').eq('status', 'Ativo').order('nome');
    if (!isNaN(filialId)) qSet = qSet.eq('filial_id', filialId);
    const { data: setores } = await qSet;

    selSetor.innerHTML = '<option value="">Selecione um setor...</option>' +
        (setores || []).map(s => `<option value="${s.id}">${s.nome}</option>`).join('');
    if (setorPreSelecionado) selSetor.value = String(setorPreSelecionado);

    window.aoMudarSetorReativacaoRH(funcaoPreSelecionada);
};

window.aoMudarSetorReativacaoRH = function(funcaoPreSelecionada = null) {
    const setorId = document.getElementById('reativarSetorId')?.value || '';
    const selFuncao = document.getElementById('reativarFuncao');
    if (!selFuncao) return;

    let lista = window.cargosCadastradosDb || [];
    if (setorId) {
        lista = lista.filter(c => String(c.setor_id) === String(setorId) || !c.setor_id);
    }

    selFuncao.innerHTML = '<option value="">Selecione um cargo...</option>' +
        lista.map(c => `<option value="${c.nome}">${c.nome}</option>`).join('');

    if (funcaoPreSelecionada) {
        if (!Array.from(selFuncao.options).some(o => o.value === funcaoPreSelecionada)) {
            const opt = document.createElement('option');
            opt.value = funcaoPreSelecionada;
            opt.textContent = funcaoPreSelecionada;
            selFuncao.appendChild(opt);
        }
        selFuncao.value = funcaoPreSelecionada;
    }
};

window.aoMudarFuncaoReativacaoRH = function() {
    const tipoContrato = document.getElementById('reativarTipoContrato')?.value || '';
    if (window.isContratoPJRH(tipoContrato)) return;

    const funcao = document.getElementById('reativarFuncao')?.value || '';
    const elSalario = document.getElementById('reativarSalario');
    if (!elSalario || !funcao) return;

    const atual = window.parseMoeda(elSalario.value);
    if (!atual || atual === 0) {
        const cargoObj = (window.cargosCadastradosDb || []).find(c => c.nome === funcao);
        if (cargoObj && parseFloat(cargoObj.salario_base) > 0) {
            elSalario.value = (parseFloat(cargoObj.salario_base) * 100).toFixed(0);
            window.mascaraMoeda(elSalario);
        }
    }
};

window.confirmarReativacaoColaborador = async function() {
    const id = document.getElementById('reativarColabId').value;
    const novaAdmissao = document.getElementById('reativarDataAdmissao').value;
    const tipoContrato = document.getElementById('reativarTipoContrato').value || 'CLT';
    const novaFilialId = parseInt(document.getElementById('reativarFilialId').value, 10);
    const novoSetorId = document.getElementById('reativarSetorId').value ? parseInt(document.getElementById('reativarSetorId').value, 10) : null;
    const novaFuncao = document.getElementById('reativarFuncao').value || '';
    const ehPJ = window.isContratoPJRH(tipoContrato);
    const novoSalario = ehPJ ? null : window.parseMoeda(document.getElementById('reativarSalario').value);
    const obsReadm = document.getElementById('reativarObservacao').value.trim();

    if (!id) return;
    if (!novaAdmissao) {
        alert('Informe a Nova Data de Admissão para reativar o colaborador.');
        return;
    }

    const colab = window.listaColaboradoresDb.find(c => String(c.id) === String(id));
    if (!colab) return;

    const btn = document.getElementById('btnConfirmarReativacao');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Reativando...';
    }

    try {
        const responsavel = (window.currentUser && (window.currentUser.nome || window.currentUser.username))
            ? (window.currentUser.nome || window.currentUser.username)
            : 'Sistema';

        // 1. Arquiva o vínculo anterior na tabela de histórico
        if (window.supabaseClient) {
            const { error: errHist } = await window.supabaseClient
                .from('rh_colaboradores_vinculos')
                .insert([{
                    colaborador_id: colab.id,
                    filial_id: colab.filial_id || null,
                    setor_id: colab.setor_id || null,
                    cargo_id: colab.cargo_id || null,
                    funcao: colab.funcao || null,
                    tipo_contrato: colab.tipo_contrato || null,
                    salario_base: parseFloat(colab.salario_base) || 0,
                    data_admissao: colab.data_admissao || null,
                    data_desligamento: colab.data_desligamento || null,
                    tipo_desligamento: colab.tipo_desligamento || null,
                    motivo_desligamento: colab.motivo_desligamento || null,
                    observacao: obsReadm || 'Arquivado automaticamente na readmissão',
                    registrado_por: responsavel
                }]);
            if (errHist) console.warn('Aviso ao arquivar vínculo anterior:', errHist);
        }

        // 2. Calcula vencimento de experiência se Temporário (+90 dias)
        let novoVencExp = null;
        if (tipoContrato === 'Temporário') {
            const dt = new Date(novaAdmissao + 'T00:00:00');
            dt.setDate(dt.getDate() + 90);
            novoVencExp = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        }

        const cargoObj = (window.cargosCadastradosDb || []).find(c => c.nome === novaFuncao);
        const dtFmt = novaAdmissao.split('-').reverse().join('/');
        const registroObs = `[READMISSÃO ${new Date().toLocaleString('pt-BR')}] Nova Admissão: ${dtFmt} | Contrato: ${tipoContrato} | Cargo: ${novaFuncao || '-'} (Por: ${responsavel})${obsReadm ? ' | Obs: ' + obsReadm : ''}`;
        const novaObs = colab.observacoes ? `${colab.observacoes}\n${registroObs}` : registroObs;

        await db.updateColaborador(id, {
            status: 'Ativo',
            filial_id: isNaN(novaFilialId) ? colab.filial_id : novaFilialId,
            setor_id: novoSetorId,
            cargo_id: cargoObj ? cargoObj.id : null,
            funcao: novaFuncao || colab.funcao,
            tipo_contrato: tipoContrato,
            salario_base: ehPJ ? null : (novoSalario > 0 ? novoSalario : (parseFloat(colab.salario_base) || 0)),
            data_admissao: novaAdmissao,
            vencimento_experiencia: novoVencExp,
            data_desligamento: null,
            tipo_desligamento: null,
            motivo_desligamento: null,
            observacoes: novaObs
        });

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('RH', 'Readmissão', `Colaborador reativado: ${colab.nome} (Nova admissão: ${dtFmt})`, 'Info');
        }

        alert(`Colaborador ${colab.nome} reativado com sucesso! O vínculo anterior foi salvo no histórico.`);
        window.fecharModalReativarColaborador();
        await window.carregarColaboradoresLista();
        window.filtrarColaboradoresLista();
        window.voltarParaListagem();
    } catch (e) {
        console.error('Erro ao reativar colaborador:', e);
        alert('Erro ao reativar colaborador. Verifique sua conexão ou permissões.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-check-circle"></i> Confirmar Readmissão';
        }
    }
};

// ==================== INATIVAÇÃO / DESLIGAMENTO (BLOQUEIO DE EXCLUSÃO) ====================
window.abrirModalInativarColaborador = function() {
    const id = document.getElementById('colaboradorId').value;
    if (!id) return;
    const nome = document.getElementById('colNome').value || '-';

    document.getElementById('inativarColabId').value = id;
    document.getElementById('inativarColabNome').innerText = nome;
    document.getElementById('inativarDataDesligamento').value = document.getElementById('colDataDesligamento').value || new Date().toISOString().split('T')[0];
    const elInatTipo = document.getElementById('inativarTipoDesligamento');
    if (elInatTipo) elInatTipo.value = document.getElementById('colTipoDesligamento')?.value || 'Involuntário';
    const elInatMotivo = document.getElementById('inativarMotivoDesligamento');
    if (elInatMotivo) elInatMotivo.value = document.getElementById('colMotivoDesligamento')?.value || 'Sem Justa Causa';
    document.getElementById('inativarMotivo').value = '';

    document.getElementById('modalInativarColaborador').classList.add('show');
};

window.fecharModalInativarColaborador = function() {
    document.getElementById('modalInativarColaborador').classList.remove('show');
};

window.confirmarInativacaoColaborador = async function() {
    const id = document.getElementById('inativarColabId').value;
    const dataDesligamento = document.getElementById('inativarDataDesligamento').value;
    const tipoDesligamento = document.getElementById('inativarTipoDesligamento')?.value || 'Involuntário';
    const motivoDesligamento = document.getElementById('inativarMotivoDesligamento')?.value || 'Outros';
    const motivo = document.getElementById('inativarMotivo').value.trim();

    if (!id) return;
    if (!dataDesligamento) {
        alert('Informe a Data de Inativação / Desligamento.');
        return;
    }

    const colab = window.listaColaboradoresDb.find(c => String(c.id) === String(id));
    const nome = colab ? colab.nome : (document.getElementById('colNome').value || '');

    const btn = document.getElementById('btnConfirmarInativacao');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Inativando...';
    }

    try {
        const dtFmt = dataDesligamento.split('-').reverse().join('/');
        const responsavel = (window.currentUser && (window.currentUser.nome || window.currentUser.username)) ? (window.currentUser.nome || window.currentUser.username) : 'Sistema';
        const registroHist = `[INATIVAÇÃO ${new Date().toLocaleString('pt-BR')}] Data Desligamento: ${dtFmt} | Tipo: ${tipoDesligamento} | Motivo: ${motivoDesligamento} (Por: ${responsavel})${motivo ? ' | Obs: ' + motivo : ''}`;
        const obsAtual = (colab && colab.observacoes) ? colab.observacoes : (document.getElementById('colObservacoes').value || '');
        const novaObs = obsAtual ? `${obsAtual}\n${registroHist}` : registroHist;

        await db.updateColaborador(id, {
            status: 'Inativo',
            data_desligamento: dataDesligamento,
            tipo_desligamento: tipoDesligamento,
            motivo_desligamento: motivoDesligamento,
            observacoes: novaObs
        });

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('RH', 'Inativação', `Colaborador inativado: ${nome} (Data: ${dtFmt})`, 'Crítico');
        }

        alert(`Colaborador ${nome} inativado com sucesso! O histórico foi preservado.`);
        window.fecharModalInativarColaborador();
        await window.carregarColaboradoresLista();
        window.filtrarColaboradoresLista();
        window.voltarParaListagem();
    } catch (e) {
        console.error(e);
        alert('Erro ao inativar colaborador.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-user-slash"></i> Confirmar Inativação';
        }
    }
};

// Mantém compatibilidade caso algum botão antigo chame excluirColaboradorAtual
window.excluirColaboradorAtual = window.abrirModalInativarColaborador;