// ==================== modules/rh/admissao/admissao.js ====================

window.__rhAdmissaoState = {
    lista: [],
    filtrada: [],
    setores: [],
    cargos: [],
    docsSalvos: [],
    docsPendentes: {},
    filtroEtapaRapido: ''
};

const ADM_CHECKLIST = [
    {
        categoria: 'DOCUMENTOS DO CANDIDATO',
        icone: 'fa-id-card',
        cor: '#60a5fa',
        itens: [
            { key: 'foto_3x4', titulo: 'FOTO DIGITAL EM FORMATO 3X4' },
            { key: 'titulo_eleitor', titulo: 'TÍTULO DE ELEITOR' },
            { key: 'rg_cpf', titulo: 'RG E CPF (FRENTE E VERSO)' },
            { key: 'comprovante_residencia', titulo: 'COMPROVANTE DE RESIDÊNCIA ATUALIZADO' },
            { key: 'historico_escolar', titulo: 'HISTÓRICO ESCOLAR OU DIPLOMA' },
            { key: 'pix_dados_bancarios', titulo: 'DADOS BANCÁRIOS / PIX' },
            { key: 'cartao_sus', titulo: 'CARTÃO DO SUS' },
            { key: 'pis_nit', titulo: 'PIS / NIT (ATUAL)' },
            { key: 'cnh', titulo: 'CARTEIRA DE HABILITAÇÃO (SE APLICÁVEL)' },
            { key: 'carteira_digital', titulo: 'CARTEIRA DE TRABALHO DIGITAL' },
            { key: 'cartao_vacina', titulo: 'CARTÃO DE VACINA ATUALIZADO' },
            { key: 'certificado_mopp_dir_defensiva', titulo: 'CERTIFICADO MOPP / DIREÇÃO DEFENSIVA (MOTORISTAS)' }
        ]
    },
    {
        categoria: 'CÔNJUGE / FILHOS (SE APLICÁVEL)',
        icone: 'fa-users',
        cor: '#c084fc',
        itens: [
            { key: 'certidao_casamento_uniao', titulo: 'CERTIDÃO DE CASAMENTO OU UNIÃO ESTÁVEL' },
            { key: 'rg_cpf_conjuge', titulo: 'RG E CPF DO CÔNJUGE' },
            { key: 'certidao_cpf_filhos_menor14', titulo: 'CERTIDÃO E CPF DOS FILHOS' },
            { key: 'vacinacao_filhos_menor7', titulo: 'VACINAÇÃO DOS FILHOS (< 7 ANOS)' },
            { key: 'declaracao_escolar_filhos', titulo: 'DECLARAÇÃO ESCOLAR (7 A 14 ANOS)' }
        ]
    }
];

function admGetSupabase() {
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (typeof db !== 'undefined' && db.supabase) return db.supabase;
    return null;
}

function admGetFilialAtual() {
    if (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') {
        return parseInt(window.currentUser.filial_id, 10);
    }
    return null;
}

function admGetUsuarioNome() {
    if (window.currentUser) {
        return window.currentUser.nome || window.currentUser.nome_completo || window.currentUser.username || 'RH';
    }
    return 'RH';
}

function admNormalizarTexto(txt) {
    if (!txt) return '';
    return String(txt).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function admGerarPastaStorage(nome) {
    if (!nome) return 'sem_nome';
    return admNormalizarTexto(nome).replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '_');
}

function admFormatarDataBR(iso) {
    if (!iso) return '-';
    const [a, m, d] = String(iso).split('T')[0].split('-');
    return a && m && d ? `${d}/${m}/${a}` : iso;
}

function admExtrairChaveDoc(url) {
    if (!url || typeof url !== 'string') return null;
    const m = url.match(/#doc_key=([a-zA-Z0-9_-]+)/);
    return m ? m[1] : null;
}

function admNotificar(icone, titulo, texto) {
    if (typeof Swal !== 'undefined') {
        return Swal.fire({
            icon: icone,
            title: titulo,
            text: texto,
            background: '#0f172a',
            color: '#f8fafc',
            confirmButtonColor: '#2563eb'
        });
    }
    alert(`${titulo}\n${texto}`);
}

// ==================== MÁSCARAS E VALIDAÇÃO ====================
window.admMascaraCPF = function(campo) {
    let v = campo.value.replace(/\D/g, '').substring(0, 11);
    if (v.length > 9) v = v.replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4');
    else if (v.length > 6) v = v.replace(/(\d{3})(\d{3})(\d{1,3})/, '$1.$2.$3');
    else if (v.length > 3) v = v.replace(/(\d{3})(\d{1,3})/, '$1.$2');
    campo.value = v;
};

window.admValidarCPF = function(cpf) {
    if (!cpf) return true;
    const str = cpf.replace(/[^\d]+/g, '');
    if (str.length !== 11 || /^(\d)\1{10}$/.test(str)) return false;
    let soma = 0, resto;
    for (let i = 1; i <= 9; i++) soma += parseInt(str.substring(i - 1, i), 10) * (11 - i);
    resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    if (resto !== parseInt(str.substring(9, 10), 10)) return false;
    soma = 0;
    for (let i = 1; i <= 10; i++) soma += parseInt(str.substring(i - 1, i), 10) * (12 - i);
    resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    return resto === parseInt(str.substring(10, 11), 10);
};

window.admMascaraTelefone = function(campo) {
    let v = campo.value.replace(/\D/g, '').substring(0, 11);
    if (v.length > 10) v = v.replace(/^(\d{2})(\d{5})(\d{4}).*/, '($1) $2-$3');
    else if (v.length > 5) v = v.replace(/^(\d{2})(\d{4})(\d{0,4}).*/, '($1) $2-$3');
    else if (v.length > 2) v = v.replace(/^(\d{2})(\d{0,5})/, '($1) $2');
    campo.value = v;
};

window.admMascaraCEP = function(campo) {
    let v = campo.value.replace(/\D/g, '').substring(0, 8);
    v = v.replace(/^(\d{5})(\d)/, '$1-$2');
    campo.value = v;
};

window.admBuscarCep = async function(cep) {
    const limpo = cep.replace(/\D/g, '');
    if (limpo.length !== 8) return;
    try {
        const res = await fetch(`https://viacep.com.br/ws/${limpo}/json/`);
        const data = await res.json();
        if (!data.erro) {
            document.getElementById('admEndereco').value = `${data.logradouro}, , ${data.bairro}, ${data.localidade} - ${data.uf}`;
        }
    } catch (e) {}
};

window.admMascaraMoeda = function(campo) {
    let v = campo.value.replace(/\D/g, '');
    if (!v) { campo.value = ''; return; }
    v = (parseInt(v, 10) / 100).toFixed(2).replace('.', ',');
    v = v.replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1.');
    campo.value = 'R$ ' + v;
};

function admParseMoeda(str) {
    if (!str) return 0;
    if (typeof str === 'number') return str;
    return parseFloat(String(str).replace('R$', '').replace(/\./g, '').replace(',', '.').trim()) || 0;
}

// ==================== INICIALIZAÇÃO ====================
window.initRHAdmissao = async function() {
    if (!document.getElementById('modulo-admissao-rh')) return;
    document.getElementById('viewListagemAdmissao').style.display = 'block';
    document.getElementById('viewFichaAdmissao').style.display = 'none';

    await carregarBaseSetoresCargosAdmRH();
    await window.carregarListaAdmissoesRH();

    if (typeof window.carregarVagasRH === 'function') {
        await window.carregarVagasRH();
    }
};

async function carregarBaseSetoresCargosAdmRH() {
    const client = admGetSupabase();
    if (!client) return;
    const filialId = admGetFilialAtual();

    let qSet = client.from('setores').select('id, nome, filial_id').eq('status', 'Ativo').order('nome');
    if (filialId !== null) qSet = qSet.eq('filial_id', filialId);
    const { data: sets } = await qSet;
    window.__rhAdmissaoState.setores = sets || [];

    let qCar = client.from('cargos').select('id, nome, setor_id, filial_id').eq('status', 'Ativo').order('nome');
    if (filialId !== null) qCar = qCar.eq('filial_id', filialId);
    const { data: cars } = await qCar;
    window.__rhAdmissaoState.cargos = cars || [];

    const optsSet = '<option value="">Todos os Setores</option>' +
        window.__rhAdmissaoState.setores.map(s => `<option value="${s.id}">${s.nome}</option>`).join('');
    const elFiltroSet = document.getElementById('admFiltroSetor');
    if (elFiltroSet) elFiltroSet.innerHTML = optsSet;

    const elSetForm = document.getElementById('admSetorId');
    if (elSetForm) {
        elSetForm.innerHTML = '<option value="">Selecione um setor...</option>' +
            window.__rhAdmissaoState.setores.map(s => `<option value="${s.id}">${s.nome}</option>`).join('');
    }

    window.admFiltrarCargosPorSetor('');
}

window.admFiltrarCargosPorSetor = function(setorId) {
    const sel = document.getElementById('admFuncao');
    if (!sel) return;
    const atual = sel.value;
    let lista = window.__rhAdmissaoState.cargos || [];
    if (setorId) lista = lista.filter(c => String(c.setor_id) === String(setorId));
    sel.innerHTML = '<option value="">Selecione um cargo...</option>' +
        lista.map(c => `<option value="${c.nome}">${c.nome}</option>`).join('');
    if (atual && lista.some(c => c.nome === atual)) sel.value = atual;
};

window.admAtualizarRegraMotorista = function(funcao) {
    const ehMot = admNormalizarTexto(funcao).includes('motorista');
    const lbl = document.getElementById('admLblTox');
    const selTox = document.getElementById('admToxStatus');
    if (lbl) lbl.innerText = ehMot ? 'Status Toxicológico * (Obrigatório Motorista)' : 'Status Toxicológico';
    if (selTox && ehMot && selTox.value === 'Não se aplica') {
        selTox.value = 'Pendente';
    }
};

// ==================== LISTAGEM E KPIS ====================
window.carregarListaAdmissoesRH = async function() {
    const client = admGetSupabase();
    const tbody = document.getElementById('tbListaAdmissoesRH');
    if (!client || !tbody) return;

    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 25px; color: #94a3b8;"><i class="fas fa-spinner fa-spin"></i> Carregando...</td></tr>';

    try {
        const filialId = admGetFilialAtual();
        let q = client.from('rh_admissoes').select('*').order('created_at', { ascending: false });
        if (filialId !== null) q = q.eq('filial_id', filialId);

        const { data, error } = await q;
        if (error) throw error;

        window.__rhAdmissaoState.lista = data || [];
        atualizarKPIsAdmissaoRH();
        window.filtrarListaAdmissoesRH();
    } catch (e) {
        console.error('[RH Admissão] Erro ao carregar:', e);
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding: 25px; color: #f87171;">Erro ao carregar processos. Verifique se a tabela <b>rh_admissoes</b> foi criada no Supabase.</td></tr>`;
    }
};

function atualizarKPIsAdmissaoRH() {
    const lista = window.__rhAdmissaoState.lista || [];
    const emProcesso = lista.filter(x => !['EFETIVADO', 'CANCELADO'].includes(x.etapa)).length;
    const doc = lista.filter(x => x.etapa === 'DOCUMENTACAO').length;
    const exames = lista.filter(x => x.etapa === 'EXAMES').length;
    const prontos = lista.filter(x => x.etapa === 'PRONTO').length;
    const efetivados = lista.filter(x => x.etapa === 'EFETIVADO').length;

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };
    setTxt('admKpiTotal', emProcesso);
    setTxt('admKpiDoc', doc);
    setTxt('admKpiExames', exames);
    setTxt('admKpiProntos', prontos);
    setTxt('admKpiEfetivados', efetivados);
}

window.filtrarEtapaAdmissaoRH = function(etapa) {
    const sel = document.getElementById('admFiltroEtapa');
    if (sel) sel.value = etapa;
    document.querySelectorAll('.adm-kpi-card').forEach(c => c.classList.remove('ativo'));
    const card = document.getElementById(`admKpiCard_${etapa || 'TODOS'}`);
    if (card) card.classList.add('ativo');
    window.filtrarListaAdmissoesRH();
};

window.filtrarListaAdmissoesRH = function() {
    const busca = (document.getElementById('admFiltroBusca')?.value || '').trim().toLowerCase();
    const etapa = document.getElementById('admFiltroEtapa')?.value || '';
    const setor = document.getElementById('admFiltroSetor')?.value || '';

    window.__rhAdmissaoState.filtrada = (window.__rhAdmissaoState.lista || []).filter(item => {
        if (etapa && item.etapa !== etapa) return false;
        if (setor && String(item.setor_id) !== String(setor)) return false;
        if (busca) {
            const match = (item.nome || '').toLowerCase().includes(busca) ||
                          (item.cpf || '').toLowerCase().includes(busca) ||
                          (item.funcao || '').toLowerCase().includes(busca);
            if (!match) return false;
        }
        return true;
    });

    renderizarTabelaAdmissoesRH();
};

function admBadgeEtapa(etapa) {
    const mapa = {
        PRE_CADASTRO: '<span class="adm-badge adm-badge-slate">Pré-Cadastro</span>',
        DOCUMENTACAO: '<span class="adm-badge adm-badge-blue">Documentação</span>',
        EXAMES:       '<span class="adm-badge adm-badge-amber">Exames / ASO</span>',
        PRONTO:       '<span class="adm-badge adm-badge-green"><i class="fas fa-check-circle"></i> Pronto p/ Efetivar</span>',
        EFETIVADO:    '<span class="adm-badge adm-badge-purple"><i class="fas fa-id-badge"></i> Efetivado</span>',
        CANCELADO:    '<span class="adm-badge adm-badge-red">Cancelado</span>'
    };
    return mapa[etapa] || `<span class="adm-badge adm-badge-slate">${etapa}</span>`;
}

function renderizarTabelaAdmissoesRH() {
    const tbody = document.getElementById('tbListaAdmissoesRH');
    if (!tbody) return;

    const lista = window.__rhAdmissaoState.filtrada || [];
    if (lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 26px; color: #94a3b8;">Nenhum processo de admissão encontrado.</td></tr>';
        return;
    }

    const totalItensCheck = ADM_CHECKLIST.reduce((acc, c) => acc + c.itens.length, 0);

    tbody.innerHTML = lista.map(item => {
        const setorObj = (window.__rhAdmissaoState.setores || []).find(s => String(s.id) === String(item.setor_id));
        const nomeSetor = setorObj ? setorObj.nome : 'Sem Setor';
        const docs = Array.isArray(item.documentos_urls) ? item.documentos_urls : [];
        const chavesUnicas = new Set(docs.map(admExtrairChaveDoc).filter(Boolean));
        const pct = Math.min(100, Math.round((chavesUnicas.size / totalItensCheck) * 100));

        const asoCor = item.aso_status === 'Apto' ? '#4ade80' : (item.aso_status === 'Inapto' ? '#f87171' : '#fbbf24');
        const intCor = item.integracao_status === 'Concluída' ? '#4ade80' : (item.integracao_status === 'Agendada' ? '#38bdf8' : '#94a3b8');

        const btnEfetivar = (!['EFETIVADO', 'CANCELADO'].includes(item.etapa))
            ? `<button class="btn-primary-green" style="padding: 5px 10px; font-size: 0.75rem;" onclick="window.abrirFichaAdmissaoRH(${item.id})" title="Abrir / Efetivar"><i class="fas fa-folder-open"></i> Gerenciar</button>`
            : `<button class="btn-secondary-dark" style="padding: 5px 10px; font-size: 0.75rem;" onclick="window.abrirFichaAdmissaoRH(${item.id})"><i class="fas fa-eye"></i> Ver</button>`;

        const dataIntHtml = item.data_integracao_ssma
            ? `<div style="font-size:0.74rem; color:#38bdf8; margin-top:2px;"><i class="fas fa-hard-hat"></i> SSMA: ${admFormatarDataBR(item.data_integracao_ssma)}</div>`
            : '';

        return `
            <tr>
                <td style="text-align:left;">
                    <strong style="color:#fff;">${item.nome}</strong>
                    <div style="font-size:0.75rem; color:#94a3b8;">CPF: ${item.cpf || '-'} • ${item.telefone || '-'}</div>
                </td>
                <td style="text-align:left;">
                    <div style="color:#e2e8f0; font-weight:600;">${item.funcao || '-'}</div>
                    <div style="font-size:0.75rem; color:#94a3b8;">${nomeSetor} • ${item.tipo_contrato || 'CLT'}</div>
                </td>
                <td>
                    <div>${admFormatarDataBR(item.data_prevista_inicio)}</div>
                    ${dataIntHtml}
                </td>
                <td>${admBadgeEtapa(item.etapa)}</td>
                <td style="text-align:left; font-size:0.78rem;">
                    <div>ASO: <strong style="color:${asoCor};">${item.aso_status || 'Pendente'}</strong></div>
                    <div>Integração: <strong style="color:${intCor};">${item.integracao_status || 'Pendente'}</strong></div>
                </td>
                <td>
                    <div style="font-size:0.76rem; color:#cbd5e1;">${chavesUnicas.size}/${totalItensCheck} (${pct}%)</div>
                    <div class="adm-progress-mini"><div class="adm-progress-mini-fill" style="width:${pct}%;"></div></div>
                </td>
                <td style="text-align:right; white-space:nowrap;">${btnEfetivar}</td>
            </tr>
        `;
    }).join('');
}

// ==================== FICHA DO CANDIDATO ====================
window.mudarAbaAdmissaoRH = function(abaId, btnEl) {
    document.querySelectorAll('.adm-tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.adm-tab-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(abaId)?.classList.add('active');
    if (btnEl) btnEl.classList.add('active');
};

window.voltarParaListaAdmissaoRH = function() {
    document.getElementById('viewFichaAdmissao').style.display = 'none';
    document.getElementById('viewListagemAdmissao').style.display = 'block';
};

window.verificarDuplicidadeCandidatoRH = async function(nomeVal) {
    const box = document.getElementById('admAlertaDup');
    const txt = document.getElementById('admTxtAlertaDup');
    if (!box || !txt) return;

    const norm = admNormalizarTexto(nomeVal);
    if (norm.length < 4) { box.style.display = 'none'; return; }

    const client = admGetSupabase();
    if (!client) return;

    try {
        const { data } = await client.from('colaboradores').select('id, nome, status').ilike('nome', nomeVal.trim()).limit(1);
        if (data && data.length > 0) {
            txt.innerText = `Atenção: "${data[0].nome}" já existe em Colaboradores (Status: ${data[0].status || 'Ativo'}).`;
            box.style.display = 'flex';
            return;
        }
        box.style.display = 'none';
    } catch (e) {
        box.style.display = 'none';
    }
};

window.abrirFichaAdmissaoRH = function(id = null) {
    document.getElementById('viewListagemAdmissao').style.display = 'none';
    document.getElementById('viewFichaAdmissao').style.display = 'block';

    const firstTabBtn = document.querySelector('#viewFichaAdmissao .adm-tab-btn');
    window.mudarAbaAdmissaoRH('admTabDados', firstTabBtn);

    if (typeof window.popularSelectVagasNoPreCadastro === 'function') {
        window.popularSelectVagasNoPreCadastro();
    }

    window.__rhAdmissaoState.docsSalvos = [];
    window.__rhAdmissaoState.docsPendentes = {};
    document.getElementById('admAlertaDup').style.display = 'none';
    document.getElementById('admFoto').value = '';
    document.getElementById('admAsoArquivo').value = '';
    document.getElementById('admLinkFotoAtual').innerHTML = '';
    document.getElementById('admLinkAsoAtual').innerHTML = '';

    const setVal = (elId, val) => { const el = document.getElementById(elId); if (el) el.value = val ?? ''; };

    if (id) {
        const item = (window.__rhAdmissaoState.lista || []).find(x => String(x.id) === String(id));
        if (!item) return;

        setVal('admId', item.id);
        setVal('admVagaId', item.vaga_id || '');
        setVal('admNome', item.nome);
        setVal('admCpf', item.cpf);
        setVal('admRg', item.rg);
        setVal('admNascimento', item.data_nascimento);
        setVal('admTelefone', item.telefone);
        setVal('admEmail', item.email_pessoal);
        setVal('admCep', item.cep);
        setVal('admEndereco', item.endereco);
        setVal('admSetorId', item.setor_id || '');
        window.admFiltrarCargosPorSetor(item.setor_id || '');
        setVal('admFuncao', item.funcao || '');
        window.admAtualizarRegraMotorista(item.funcao || '');
        setVal('admTipoContrato', item.tipo_contrato || 'Temporário');
        if (item.salario_base) {
            const elSal = document.getElementById('admSalario');
            elSal.value = (parseFloat(item.salario_base) * 100).toFixed(0);
            window.admMascaraMoeda(elSal);
        } else {
            setVal('admSalario', '');
        }
        setVal('admDataPrevista', item.data_prevista_inicio);
        setVal('admEtapa', ['EFETIVADO', 'CANCELADO'].includes(item.etapa) ? 'PRONTO' : (item.etapa || 'PRE_CADASTRO'));
        setVal('admObservacoes', item.observacoes);
        setVal('admAsoStatus', item.aso_status || 'Pendente');
        setVal('admAsoVencimento', item.aso_vencimento);
        setVal('admToxStatus', item.toxicologico_status || 'Não se aplica');
        setVal('admToxVencimento', item.toxicologico_vencimento);
        setVal('admIntegracaoStatus', item.integracao_status || 'Pendente');
        setVal('admDataIntegracao', item.data_integracao_ssma || '');
        setVal('admCamisa', item.tamanho_camisa);
        setVal('admCalca', item.tamanho_calca);
        setVal('admCalcado', item.tamanho_calcado);

        if (item.foto_url) {
            document.getElementById('admLinkFotoAtual').innerHTML = `<a href="${item.foto_url}" target="_blank" class="adm-badge adm-badge-green"><i class="fas fa-image"></i> Ver Foto Anexada</a>`;
        }
        if (item.aso_arquivo_url) {
            document.getElementById('admLinkAsoAtual').innerHTML = `<a href="${item.aso_arquivo_url}" target="_blank" class="adm-badge adm-badge-green"><i class="fas fa-file-medical"></i> Ver ASO Anexado</a>`;
        }

        window.__rhAdmissaoState.docsSalvos = Array.isArray(item.documentos_urls) ? [...item.documentos_urls] : [];
        document.getElementById('admTituloFicha').innerText = item.nome;
        document.getElementById('admBadgeEtapaHeader').innerHTML = admBadgeEtapa(item.etapa);

        const bloqueado = ['EFETIVADO', 'CANCELADO'].includes(item.etapa);
        document.getElementById('btnEfetivarAdmissao').style.display = bloqueado ? 'none' : 'inline-flex';
        document.getElementById('btnCancelarProcessoAdm').style.display = bloqueado ? 'none' : 'inline-flex';
        document.getElementById('btnSalvarAdmissao').style.display = bloqueado ? 'none' : 'inline-flex';
    } else {
        setVal('admId', '');
        setVal('admVagaId', '');
        ['admNome', 'admCpf', 'admRg', 'admNascimento', 'admTelefone', 'admEmail', 'admCep', 'admEndereco', 'admSalario', 'admDataPrevista', 'admDataIntegracao', 'admObservacoes', 'admAsoVencimento', 'admToxVencimento', 'admCamisa', 'admCalca', 'admCalcado'].forEach(k => setVal(k, ''));
        setVal('admSetorId', '');
        window.admFiltrarCargosPorSetor('');
        setVal('admFuncao', '');
        setVal('admTipoContrato', 'Temporário');
        setVal('admEtapa', 'PRE_CADASTRO');
        setVal('admAsoStatus', 'Pendente');
        setVal('admToxStatus', 'Não se aplica');
        setVal('admIntegracaoStatus', 'Pendente');

        document.getElementById('admTituloFicha').innerText = 'Novo Pré-Cadastro de Candidato';
        document.getElementById('admBadgeEtapaHeader').innerHTML = admBadgeEtapa('PRE_CADASTRO');
        document.getElementById('btnEfetivarAdmissao').style.display = 'none';
        document.getElementById('btnCancelarProcessoAdm').style.display = 'none';
        document.getElementById('btnSalvarAdmissao').style.display = 'inline-flex';
    }

    renderizarChecklistAdmissaoRH();
};

// ==================== CHECKLIST DE DOCUMENTOS ====================
window.admSelecionarDocChecklist = function(docKey, input) {
    if (!input || !input.files || input.files.length === 0) return;
    if (!window.__rhAdmissaoState.docsPendentes[docKey]) window.__rhAdmissaoState.docsPendentes[docKey] = [];
    Array.from(input.files).forEach(f => window.__rhAdmissaoState.docsPendentes[docKey].push(f));
    input.value = '';
    renderizarChecklistAdmissaoRH();
};

window.admRemoverDocPendente = function(docKey, idx) {
    window.__rhAdmissaoState.docsPendentes[docKey]?.splice(idx, 1);
    renderizarChecklistAdmissaoRH();
};

window.admRemoverDocSalvo = async function(url) {
    let confirmado = true;
    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            icon: 'warning',
            title: 'Remover documento?',
            text: 'O documento será removido deste pré-cadastro ao salvar.',
            showCancelButton: true,
            confirmButtonText: 'Sim, remover',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            background: '#0f172a',
            color: '#f8fafc'
        });
        confirmado = res.isConfirmed;
    } else {
        confirmado = confirm('Remover este documento do pré-cadastro?');
    }
    if (!confirmado) return;
    window.__rhAdmissaoState.docsSalvos = window.__rhAdmissaoState.docsSalvos.filter(u => u !== url);
    renderizarChecklistAdmissaoRH();
};

function renderizarChecklistAdmissaoRH() {
    const container = document.getElementById('admContainerChecklist');
    if (!container) return;

    const salvosPorKey = {};
    (window.__rhAdmissaoState.docsSalvos || []).forEach(url => {
        const k = admExtrairChaveDoc(url);
        if (k) {
            if (!salvosPorKey[k]) salvosPorKey[k] = [];
            salvosPorKey[k].push(url);
        }
    });

    container.innerHTML = ADM_CHECKLIST.map(cat => {
        let preenchidos = 0;
        const rows = cat.itens.map(item => {
            const salvos = salvosPorKey[item.key] || [];
            const pends = window.__rhAdmissaoState.docsPendentes[item.key] || [];
            const ok = salvos.length > 0 || pends.length > 0;
            if (ok) preenchidos++;

            const chipsSalvos = salvos.map((u, idx) => `
                <span class="adm-file-chip">
                    <a href="${u}" target="_blank"><i class="fas fa-file-alt"></i> Ver ${salvos.length > 1 ? idx + 1 : ''}</a>
                    <button type="button" onclick="window.admRemoverDocSalvo('${u.replace(/'/g, "\\'")}')">&times;</button>
                </span>
            `).join('');

            const chipsPends = pends.map((f, idx) => `
                <span class="adm-file-chip pendente">
                    <i class="fas fa-cloud-upload-alt"></i> ${f.name.substring(0, 20)}
                    <button type="button" onclick="window.admRemoverDocPendente('${item.key}', ${idx})">&times;</button>
                </span>
            `).join('');

            return `
                <div class="adm-check-row ${ok ? 'ok' : ''}">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <i class="${ok ? 'fas fa-check-circle' : 'far fa-circle'}" style="color:${ok ? '#10b981' : '#64748b'};"></i>
                        <span style="color:#fff; font-weight:600; font-size:0.86rem;">${item.titulo}</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        ${chipsSalvos}${chipsPends}
                        <label class="adm-btn-upload">
                            <i class="fas fa-upload"></i> Anexar
                            <input type="file" accept=".pdf,image/*" multiple onchange="window.admSelecionarDocChecklist('${item.key}', this)">
                        </label>
                    </div>
                </div>
            `;
        }).join('');

        return `
            <div class="adm-check-card">
                <div class="adm-check-header">
                    <strong style="color:#fff; font-size:0.9rem;"><i class="fas ${cat.icone}" style="color:${cat.cor}; margin-right:8px;"></i>${cat.categoria}</strong>
                    <span class="adm-badge ${preenchidos === cat.itens.length ? 'adm-badge-green' : 'adm-badge-blue'}">${preenchidos} / ${cat.itens.length}</span>
                </div>
                ${rows}
            </div>
        `;
    }).join('');
}

// ==================== SALVAR PRÉ-CADASTRO ====================
window.salvarAdmissaoRH = async function() {
    const client = admGetSupabase();
    if (!client) return;

    const id = document.getElementById('admId').value;
    const nome = (document.getElementById('admNome').value || '').trim();
    const cpf = (document.getElementById('admCpf').value || '').trim();
    const telefone = (document.getElementById('admTelefone').value || '').trim();
    const setorId = document.getElementById('admSetorId').value;
    const funcao = document.getElementById('admFuncao').value;
    const vagaIdVal = document.getElementById('admVagaId')?.value || '';

    if (!nome || !cpf || !telefone || !setorId || !funcao) {
        admNotificar('warning', 'Campos obrigatórios', 'Preencha Nome, CPF, Telefone, Setor e Função.');
        return;
    }
    if (!window.admValidarCPF(cpf)) {
        admNotificar('error', 'CPF inválido', 'Corrija o CPF informado antes de salvar.');
        return;
    }

    const btn = document.getElementById('btnSalvarAdmissao');
    const txtOrig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...'; }

    try {
        const pasta = admGerarPastaStorage(nome);
        const ts = Date.now();
        let fotoUrl = null;
        let asoUrl = null;
        const docsFinais = [...(window.__rhAdmissaoState.docsSalvos || [])];

        const inpFoto = document.getElementById('admFoto');
        if (inpFoto && inpFoto.files.length > 0) {
            const f = inpFoto.files[0];
            const path = `${pasta}/foto_perfil_${ts}.${f.name.split('.').pop()}`;
            const { error } = await client.storage.from('rh_arquivos').upload(path, f, { upsert: true });
            if (!error) fotoUrl = client.storage.from('rh_arquivos').getPublicUrl(path).data.publicUrl;
        }

        const inpAso = document.getElementById('admAsoArquivo');
        if (inpAso && inpAso.files.length > 0) {
            const f = inpAso.files[0];
            const path = `${pasta}/aso_${ts}.${f.name.split('.').pop()}`;
            const { error } = await client.storage.from('rh_arquivos').upload(path, f, { upsert: true });
            if (!error) asoUrl = client.storage.from('rh_arquivos').getPublicUrl(path).data.publicUrl;
        }

        for (const [docKey, arquivos] of Object.entries(window.__rhAdmissaoState.docsPendentes || {})) {
            for (let i = 0; i < arquivos.length; i++) {
                const f = arquivos[i];
                const path = `${pasta}/${docKey}_${ts}_${i}.${f.name.split('.').pop()}`;
                const { error } = await client.storage.from('rh_arquivos').upload(path, f, { upsert: true });
                if (!error) {
                    const url = client.storage.from('rh_arquivos').getPublicUrl(path).data.publicUrl;
                    docsFinais.push(`${url}#doc_key=${docKey}`);
                }
            }
        }

        const dataIntegracao = document.getElementById('admDataIntegracao')?.value || null;
        let integracaoStatus = document.getElementById('admIntegracaoStatus').value;
        if (dataIntegracao && integracaoStatus === 'Pendente') {
            integracaoStatus = 'Agendada';
        }

        // Busca centro_custo_id da vaga vinculada (se houver)
        let centroCustoId = null;
        if (vagaIdVal && window.__rhVagasState && Array.isArray(window.__rhVagasState.vagas)) {
            const vagaObj = window.__rhVagasState.vagas.find(v => String(v.id) === String(vagaIdVal));
            if (vagaObj && vagaObj.centro_custo_id) centroCustoId = vagaObj.centro_custo_id;
        }

        const payload = {
            filial_id: admGetFilialAtual(),
            vaga_id: vagaIdVal ? parseInt(vagaIdVal, 10) : null,
            centro_custo_id: centroCustoId,
            nome,
            cpf,
            rg: document.getElementById('admRg').value.trim() || null,
            data_nascimento: document.getElementById('admNascimento').value || null,
            telefone,
            email_pessoal: document.getElementById('admEmail').value.trim() || null,
            cep: document.getElementById('admCep').value.trim() || null,
            endereco: document.getElementById('admEndereco').value.trim() || null,
            setor_id: parseInt(setorId, 10),
            funcao,
            tipo_contrato: document.getElementById('admTipoContrato').value,
            salario_base: admParseMoeda(document.getElementById('admSalario').value),
            data_prevista_inicio: document.getElementById('admDataPrevista').value || null,
            etapa: document.getElementById('admEtapa').value,
            aso_status: document.getElementById('admAsoStatus').value,
            aso_vencimento: document.getElementById('admAsoVencimento').value || null,
            toxicologico_status: document.getElementById('admToxStatus').value,
            toxicologico_vencimento: document.getElementById('admToxVencimento').value || null,
            integracao_status: integracaoStatus,
            data_integracao_ssma: dataIntegracao,
            tamanho_camisa: document.getElementById('admCamisa').value || null,
            tamanho_calca: document.getElementById('admCalca').value || null,
            tamanho_calcado: document.getElementById('admCalcado').value || null,
            documentos_urls: docsFinais,
            observacoes: document.getElementById('admObservacoes').value.trim() || null,
            updated_at: new Date().toISOString()
        };

        if (fotoUrl) payload.foto_url = fotoUrl;
        if (asoUrl) payload.aso_arquivo_url = asoUrl;

        if (id) {
            const { error } = await client.from('rh_admissoes').update(payload).eq('id', id);
            if (error) throw error;
        } else {
            payload.criado_por = admGetUsuarioNome();
            const { error } = await client.from('rh_admissoes').insert([payload]);
            if (error) throw error;
        }

        await admNotificar('success', 'Salvo com sucesso!', 'Pré-cadastro atualizado e sincronizado.');
        await window.carregarListaAdmissoesRH();
        window.voltarParaListaAdmissaoRH();
    } catch (e) {
        console.error('[RH Admissão] Erro ao salvar:', e);
        admNotificar('error', 'Erro ao salvar', e.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = txtOrig; }
    }
};

// ==================== EFETIVAR ADMISSÃO (1 CLIQUE -> COLABORADORES + SSMA + VAGA) ====================
window.efetivarAdmissaoColaboradorRH = async function() {
    const client = admGetSupabase();
    const id = document.getElementById('admId').value;
    if (!client || !id) return;

    const item = (window.__rhAdmissaoState.lista || []).find(x => String(x.id) === String(id));
    if (!item) return;

    const dataIntPadrao = document.getElementById('admDataIntegracao')?.value || item.data_integracao_ssma || item.data_prevista_inicio || new Date().toISOString().split('T')[0];

    let dataIntegracaoEscolhida = dataIntPadrao;

    if (typeof Swal !== 'undefined') {
        const { isConfirmed, value } = await Swal.fire({
            title: 'Efetivar Admissão',
            icon: 'question',
            background: '#0f172a',
            color: '#f8fafc',
            html: `
                <p style="font-size:0.9rem; color:#cbd5e1; margin-bottom:14px;">
                    Deseja efetivar <strong style="color:#fff;">${item.nome}</strong>?<br>
                    O sistema criará o cadastro oficial em <strong>Colaboradores</strong>, gerará a matrícula e enviará a integração para o <strong>Painel SSMA</strong>.
                </p>
                <div style="text-align:left; background:rgba(30,41,59,0.8); padding:12px; border-radius:8px; border:1px solid #334155;">
                    <label style="display:block; font-size:0.8rem; color:#38bdf8; font-weight:700; margin-bottom:6px;">
                        <i class="fas fa-hard-hat"></i> Data prevista para Integração no SSMA:
                    </label>
                    <input id="swalDataIntSSMA" type="date" value="${dataIntPadrao}" style="width:100%; padding:8px 10px; border-radius:6px; border:1px solid #475569; background:#020617; color:#fff; font-size:0.9rem;">
                </div>
            `,
            showCancelButton: true,
            confirmButtonText: '<i class="fas fa-check-double"></i> Confirmar Efetivação',
            cancelButtonText: 'Voltar',
            confirmButtonColor: '#10b981',
            cancelButtonColor: '#334155',
            preConfirm: () => document.getElementById('swalDataIntSSMA')?.value || dataIntPadrao
        });
        if (!isConfirmed) return;
        dataIntegracaoEscolhida = value || dataIntPadrao;
    } else {
        if (!confirm(`Confirmar efetivação da admissão de "${item.nome}"?`)) return;
    }

    const btn = document.getElementById('btnEfetivarAdmissao');
    const txtOrig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Efetivando...'; }

    try {
        const { data: existentes } = await client.from('colaboradores').select('cod_funcionario');
        const cods = (existentes || []).map(c => parseInt(c.cod_funcionario, 10)).filter(n => !isNaN(n) && n > 0).sort((a, b) => a - b);
        let proxMat = 1;
        for (let i = 1; i <= cods.length + 1; i++) {
            if (!cods.includes(i)) { proxMat = i; break; }
        }

        const dataAdm = item.data_prevista_inicio || new Date().toISOString().split('T')[0];
        const dtExp = new Date(dataAdm + 'T00:00:00');
        dtExp.setDate(dtExp.getDate() + 90);
        const vencExp = `${dtExp.getFullYear()}-${String(dtExp.getMonth() + 1).padStart(2, '0')}-${String(dtExp.getDate()).padStart(2, '0')}`;

        const novoColab = {
            filial_id: item.filial_id || admGetFilialAtual(),
            cod_funcionario: proxMat,
            status: 'Ativo',
            tipo_contrato: item.tipo_contrato || 'Temporário',
            setor_id: item.setor_id,
            funcao: item.funcao,
            nome: item.nome,
            cpf: item.cpf,
            rg: item.rg,
            data_nascimento: item.data_nascimento,
            data_admissao: dataAdm,
            vencimento_experiencia: vencExp,
            salario_base: item.salario_base || 0,
            telefone: item.telefone,
            email_pessoal: item.email_pessoal,
            cep: item.cep,
            endereco: item.endereco,
            aso_vencimento: item.aso_vencimento,
            aso_arquivo_url: item.aso_arquivo_url,
            toxicologico_vencimento: item.toxicologico_vencimento,
            tamanho_camisa: item.tamanho_camisa,
            tamanho_calca: item.tamanho_calca,
            tamanho_calcado: item.tamanho_calcado,
            foto_url: item.foto_url,
            documentos_urls: item.documentos_urls || [],
            plano_saude: 'Não',
            ativo_sindicato: 'Não',
            observacoes: `[ADMISSÃO EFETIVADA em ${new Date().toLocaleDateString('pt-BR')} por ${admGetUsuarioNome()}]${item.observacoes ? '\n' + item.observacoes : ''}`
        };

        const { data: colabCriado, error: errIns } = await client.from('colaboradores').insert([novoColab]).select().single();
        if (errIns) throw errIns;

        const statusIntAtual = item.integracao_status === 'Concluída' ? 'Concluída' : 'Agendada';

        await client.from('rh_admissoes').update({
            etapa: 'EFETIVADO',
            data_integracao_ssma: dataIntegracaoEscolhida || null,
            integracao_status: statusIntAtual,
            colaborador_id_gerado: colabCriado ? colabCriado.id : null,
            efetivado_por: admGetUsuarioNome(),
            efetivado_em: new Date().toISOString(),
            updated_at: new Date().toISOString()
        }).eq('id', id);

        // Contabiliza preenchimento automático na Vaga vinculada
        const vagaVinculada = item.vaga_id || document.getElementById('admVagaId')?.value;
        if (vagaVinculada && typeof window.contabilizarEfetivacaoNaVagaRH === 'function') {
            await window.contabilizarEfetivacaoNaVagaRH(vagaVinculada);
        }

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('RH', 'Admissão', `Candidato ${item.nome} efetivado (Matrícula ${String(proxMat).padStart(4, '0')}) e enviado para Integração SSMA`, 'Info');
        }

        await admNotificar(
            'success',
            'Admissão Efetivada!',
            `Matrícula gerada: ${String(proxMat).padStart(4, '0')}. Integração SSMA agendada para ${admFormatarDataBR(dataIntegracaoEscolhida)}.`
        );
        await window.carregarListaAdmissoesRH();
        if (typeof window.carregarVagasRH === 'function') await window.carregarVagasRH();
        window.voltarParaListaAdmissaoRH();
    } catch (e) {
        console.error('[RH Admissão] Erro ao efetivar:', e);
        admNotificar('error', 'Erro ao efetivar', e.message);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = txtOrig; }
    }
};

// ==================== CANCELAR PROCESSO (MODAL DARK MODERNO) ====================
window.cancelarProcessoAdmissaoRH = async function() {
    const client = admGetSupabase();
    const id = document.getElementById('admId').value;
    if (!client || !id) return;

    let motivo = '';

    if (typeof Swal !== 'undefined') {
        const { isConfirmed, value } = await Swal.fire({
            title: 'Cancelar Processo de Admissão',
            icon: 'warning',
            background: '#0f172a',
            color: '#f8fafc',
            html: `
                <p style="font-size:0.88rem; color:#94a3b8; margin-bottom:12px;">
                    O candidato será marcado como <strong style="color:#f87171;">Cancelado / Desistiu</strong> e não será criado em Colaboradores.
                </p>
                <textarea id="swalMotivoCancelAdm" rows="3" placeholder="Informe o motivo do cancelamento ou desistência (opcional)..." style="width:100%; padding:10px; border-radius:8px; border:1px solid #334155; background:#1e293b; color:#f8fafc; font-size:0.88rem; resize:vertical;"></textarea>
            `,
            showCancelButton: true,
            confirmButtonText: '<i class="fas fa-ban"></i> Confirmar Cancelamento',
            cancelButtonText: 'Voltar',
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            focusConfirm: false,
            preConfirm: () => (document.getElementById('swalMotivoCancelAdm')?.value || '').trim()
        });
        if (!isConfirmed) return;
        motivo = value || '';
    } else {
        const resp = prompt('Informe o motivo do cancelamento / desistência (opcional):');
        if (resp === null) return;
        motivo = resp.trim();
    }

    try {
        const obsAtual = document.getElementById('admObservacoes').value || '';
        const novaObs = `${obsAtual ? obsAtual + '\n' : ''}[CANCELADO em ${new Date().toLocaleDateString('pt-BR')} por ${admGetUsuarioNome()}]${motivo ? ' Motivo: ' + motivo : ''}`;

        await client.from('rh_admissoes').update({
            etapa: 'CANCELADO',
            observacoes: novaObs,
            updated_at: new Date().toISOString()
        }).eq('id', id);

        await admNotificar('info', 'Processo Cancelado', 'O pré-cadastro foi marcado como Cancelado.');
        await window.carregarListaAdmissoesRH();
        window.voltarParaListaAdmissaoRH();
    } catch (e) {
        admNotificar('error', 'Erro ao cancelar', e.message);
    }
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.initRHAdmissao());
} else {
    setTimeout(() => window.initRHAdmissao(), 50);
}