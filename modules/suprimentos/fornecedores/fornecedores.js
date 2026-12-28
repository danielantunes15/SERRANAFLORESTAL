// ==================== modules/suprimentos/fornecedores/fornecedores.js ====================

let __listaFornecedores = [];
let __paginaAtualForn = 1;
let __totalFiltradosForn = 0;
let __modoExibicaoForn = 'recentes'; // 'aguardando' | 'busca' | 'recentes'
let __timerBuscaForn = null;
let __ordenacaoForn = { campo: 'id', asc: false };
let __fornecedorFichaAtual = null;
let __registroDuplicadoForn = null;
const ITENS_POR_PAGINA_FORN = 50;

let __etapaAtualForn = 1;
const TOTAL_ETAPAS_FORN = 4;

const BANCOS_BR_MAP = [
    { codigo: '001', nome: 'Banco do Brasil' },
    { codigo: '004', nome: 'Banco do Nordeste (BNB)' },
    { codigo: '033', nome: 'Santander' },
    { codigo: '077', nome: 'Banco Inter' },
    { codigo: '104', nome: 'Caixa Econômica Federal' },
    { codigo: '208', nome: 'BTG Pactual' },
    { codigo: '237', nome: 'Bradesco' },
    { codigo: '260', nome: 'Nubank (Nu Pagamentos)' },
    { codigo: '290', nome: 'PagSeguro / PagBank' },
    { codigo: '323', nome: 'Mercado Pago' },
    { codigo: '336', nome: 'Banco C6' },
    { codigo: '341', nome: 'Itaú Unibanco' },
    { codigo: '403', nome: 'Cora SCD' },
    { codigo: '422', nome: 'Banco Safra' },
    { codigo: '748', nome: 'Sicredi' },
    { codigo: '756', nome: 'Sicoob' }
];

function getSupabaseFornecedores() {
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof db !== 'undefined' && db) {
        if (db.supabase) return db.supabase;
        if (db.client) return db.client;
    }
    return null;
}

function usuarioPodeExcluirFornecedor() {
    const user = (typeof currentUser !== 'undefined' && currentUser) ? currentUser : window.currentUser;
    if (!user) return false;
    const nivel = String(user.nivel_acesso || user.role || user.perfil || user.tipo || '').toLowerCase();
    const username = String(user.username || '').toUpperCase();
    if (username === 'DANIEL.RIBEIRO') return true;
    return Boolean(
        user.is_admin ||
        user.superadmin ||
        nivel.includes('superadmin') ||
        nivel.includes('admin') ||
        nivel.includes('diretor') ||
        nivel.includes('gerente')
    );
}

function escaparHtmlForn(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function obterIniciaisEmpresa(nome) {
    const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
    if (partes.length === 0) return '--';
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return (partes[0][0] + partes[1][0]).toUpperCase();
}

function formatarMoedaForn(valor) {
    const num = Number(valor || 0);
    return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarDataCurtaForn(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('pt-BR');
}

function notificarForn(msg, tipo = 'info') {
    if (typeof window.mostrarToast === 'function') {
        window.mostrarToast(msg, tipo);
    } else if (typeof Swal !== 'undefined') {
        Swal.fire({
            toast: true,
            position: 'top-end',
            icon: tipo === 'error' ? 'error' : (tipo === 'success' ? 'success' : 'info'),
            title: msg,
            showConfirmButton: false,
            timer: 3200,
            background: '#0f172a',
            color: '#f8fafc'
        });
    } else {
        alert(msg);
    }
}

window.copiarTextoForn = async function (texto, rotulo = 'Valor') {
    if (!texto) return;
    try {
        await navigator.clipboard.writeText(String(texto));
        notificarForn(`${rotulo} copiado para a área de transferência!`, 'success');
    } catch (e) {
        const ta = document.createElement('textarea');
        ta.value = String(texto);
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        notificarForn(`${rotulo} copiado!`, 'success');
    }
};

// ==================== COMBOBOX CUSTOMIZADO DE BANCOS ====================
function renderizarMenuBancos(filtro = '') {
    const menu = document.getElementById('menuBancosCustom');
    if (!menu) return;

    const termo = String(filtro || '').trim().toLowerCase();
    const filtrados = BANCOS_BR_MAP.filter(b =>
        !termo ||
        b.codigo.includes(termo) ||
        b.nome.toLowerCase().includes(termo)
    );

    if (filtrados.length === 0) {
        menu.innerHTML = `<div class="forn-combo-empty">Nenhum banco encontrado. Você pode digitar livremente.</div>`;
        return;
    }

    menu.innerHTML = filtrados.map(b => `
        <button type="button" class="forn-combo-item" onmousedown="selecionarBancoCustom('${b.codigo}', '${escaparHtmlForn(b.nome).replace(/'/g, "\\'")}')">
            <span class="forn-combo-code">${b.codigo}</span>
            <span>${escaparHtmlForn(b.nome)}</span>
        </button>
    `).join('');
}

window.abrirMenuBancos = function () {
    const input = document.getElementById('fornBancoNome');
    const menu = document.getElementById('menuBancosCustom');
    if (!menu) return;
    renderizarMenuBancos(input ? input.value : '');
    menu.classList.add('aberto');
};

window.fecharMenuBancos = function () {
    document.getElementById('menuBancosCustom')?.classList.remove('aberto');
};

window.filtrarMenuBancos = function (valor) {
    renderizarMenuBancos(valor);
    document.getElementById('menuBancosCustom')?.classList.add('aberto');
    const limpo = String(valor || '').trim().toLowerCase();
    const exato = BANCOS_BR_MAP.find(b => b.nome.toLowerCase() === limpo);
    if (exato) {
        document.getElementById('fornBancoCodigo').value = exato.codigo;
    }
};

window.selecionarBancoCustom = function (codigo, nome) {
    document.getElementById('fornBancoCodigo').value = codigo;
    document.getElementById('fornBancoNome').value = nome;
    window.fecharMenuBancos();
};

window.sincronizarBancoPorCodigo = function (codigo) {
    const limpo = String(codigo || '').trim();
    const banco = BANCOS_BR_MAP.find(b => b.codigo === limpo);
    if (banco) {
        document.getElementById('fornBancoNome').value = banco.nome;
    }
};

// Fecha o dropdown customizado ao clicar fora
document.addEventListener('click', function (e) {
    const wrap = document.getElementById('comboBancoWrap');
    if (wrap && !wrap.contains(e.target)) {
        window.fecharMenuBancos();
    }
});

// ==================== VALIDAÇÃO REAL DE CPF / CNPJ ====================
function validarCPF(cpf) {
    const s = String(cpf || '').replace(/\D/g, '');
    if (s.length !== 11 || /^(\d)\1{10}$/.test(s)) return false;
    let soma = 0;
    for (let i = 0; i < 9; i++) soma += parseInt(s[i], 10) * (10 - i);
    let d1 = 11 - (soma % 11);
    if (d1 >= 10) d1 = 0;
    if (d1 !== parseInt(s[9], 10)) return false;

    soma = 0;
    for (let i = 0; i < 10; i++) soma += parseInt(s[i], 10) * (11 - i);
    let d2 = 11 - (soma % 11);
    if (d2 >= 10) d2 = 0;
    return d2 === parseInt(s[10], 10);
}

function validarCNPJ(cnpj) {
    const s = String(cnpj || '').replace(/\D/g, '');
    if (s.length !== 14 || /^(\d)\1{13}$/.test(s)) return false;

    const calcDigito = (base, pesos) => {
        let soma = 0;
        for (let i = 0; i < pesos.length; i++) soma += parseInt(base[i], 10) * pesos[i];
        const resto = soma % 11;
        return resto < 2 ? 0 : 11 - resto;
    };

    const d1 = calcDigito(s, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    if (d1 !== parseInt(s[12], 10)) return false;
    const d2 = calcDigito(s, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    return d2 === parseInt(s[13], 10);
}

function validarDocumentoCpfCnpj(valor) {
    const limpo = String(valor || '').replace(/\D/g, '');
    if (!limpo) return { valido: true, limpo: '' };
    if (limpo.length === 11) return { valido: validarCPF(limpo), tipo: 'CPF', limpo };
    if (limpo.length === 14) return { valido: validarCNPJ(limpo), tipo: 'CNPJ', limpo };
    return { valido: false, tipo: 'Documento', limpo };
}

// ==================== VERIFICAÇÃO GLOBAL DE DUPLICIDADE (TODAS AS FILIAIS) ====================
function limparAlertaDuplicidade() {
    __registroDuplicadoForn = null;
    const box = document.getElementById('alertaDuplicidadeForn');
    if (box) box.classList.remove('visivel');
}

async function buscarDuplicidadeGlobalCpfCnpj(docFormatado, ignorarId = null) {
    const client = getSupabaseFornecedores();
    if (!client) return null;

    const limpo = String(docFormatado || '').replace(/\D/g, '');
    if (limpo.length !== 11 && limpo.length !== 14) return null;

    const condicoes = [`cpf_cnpj.eq.${docFormatado}`, `cpf_cnpj.eq.${limpo}`];
    const { data, error } = await client
        .from('suprimentos_fornecedores')
        .select('*')
        .or(condicoes.join(','))
        .limit(5);

    if (error || !data || data.length === 0) return null;

    const encontrado = data.find(item => {
        if (ignorarId && Number(item.id) === Number(ignorarId)) return false;
        const itemLimpo = String(item.cpf_cnpj || '').replace(/\D/g, '');
        return itemLimpo === limpo;
    });

    return encontrado || null;
}

window.verificarDuplicidadeCpfCnpj = async function () {
    const campo = document.getElementById('fornCpfCnpj');
    const idAtual = document.getElementById('fornId')?.value || null;
    const valor = (campo?.value || '').trim();

    limparAlertaDuplicidade();
    if (!valor) return null;

    const duplicado = await buscarDuplicidadeGlobalCpfCnpj(valor, idAtual);
    if (duplicado) {
        __registroDuplicadoForn = duplicado;
        const box = document.getElementById('alertaDuplicidadeForn');
        const txt = document.getElementById('textoDuplicidadeForn');
        const btn = document.getElementById('btnAbrirExistenteForn');
        const cod = duplicado.codigo_legado || duplicado.id;

        if (txt) {
            txt.innerHTML = `<i class="fas fa-exclamation-triangle" style="color: #fb7185;"></i> <span>Documento já cadastrado na base unificada: <strong>#${cod} - ${escaparHtmlForn(duplicado.razao_social)}</strong> (${escaparHtmlForn(duplicado.status || 'Ativo')}).</span>`;
        }
        if (btn) {
            btn.onclick = () => {
                window.fecharModalFornecedor();
                window.abrirFichaFornecedorObj(duplicado);
            };
        }
        if (box) box.classList.add('visivel');
    }
    return duplicado;
};

// ==================== CONTROLE DO WIZARD (ETAPAS) ====================
window.irParaEtapaFornecedor = function (etapa) {
    const alvo = Math.max(1, Math.min(TOTAL_ETAPAS_FORN, Number(etapa) || 1));
    __etapaAtualForn = alvo;

    for (let i = 1; i <= TOTAL_ETAPAS_FORN; i++) {
        const panel = document.getElementById(`fornStep${i}`);
        if (panel) panel.style.display = (i === alvo) ? 'flex' : 'none';
    }

    document.querySelectorAll('.forn-step-btn').forEach(btn => {
        const num = Number(btn.dataset.fornStep);
        btn.classList.toggle('ativo', num === alvo);
        btn.classList.toggle('concluido', num < alvo);
    });

    const btnAnt = document.getElementById('btnFornAnterior');
    const btnProx = document.getElementById('btnFornProximo');
    if (btnAnt) btnAnt.style.display = alvo > 1 ? 'inline-flex' : 'none';
    if (btnProx) btnProx.style.display = alvo < TOTAL_ETAPAS_FORN ? 'inline-flex' : 'none';
};

window.proximaEtapaFornecedor = function () {
    if (__etapaAtualForn === 1) {
        const razao = (document.getElementById('fornRazaoSocial')?.value || '').trim();
        if (!razao) {
            notificarForn('Preencha a Razão Social / Nome Completo antes de avançar.', 'error');
            document.getElementById('fornRazaoSocial')?.focus();
            return;
        }
    }
    if (__etapaAtualForn < TOTAL_ETAPAS_FORN) {
        window.irParaEtapaFornecedor(__etapaAtualForn + 1);
    }
};

window.etapaAnteriorFornecedor = function () {
    if (__etapaAtualForn > 1) {
        window.irParaEtapaFornecedor(__etapaAtualForn - 1);
    }
};

// ==================== ATALHOS DO WIZARD ====================
window.atualizarVisibilidadeRntrc = function (forcarAbrir = false) {
    const cbTransp = document.querySelector('input[name="fornModalidade"][value="Transportador"]');
    const bloco = document.getElementById('blocoRntrcCampos');
    const btn = document.getElementById('btnToggleRntrc');
    if (!bloco) return;

    const temDadosRntrc = Boolean(
        document.getElementById('fornRntrc')?.value ||
        document.getElementById('fornTaf')?.value ||
        document.getElementById('fornPisNit')?.value
    );

    const mostrar = forcarAbrir || Boolean(cbTransp?.checked) || temDadosRntrc;
    bloco.style.display = mostrar ? 'flex' : 'none';
    if (btn) btn.textContent = mostrar ? 'Ocultar campos' : 'Mostrar campos';
};

window.alternarSecaoRntrcManual = function () {
    const bloco = document.getElementById('blocoRntrcCampos');
    const btn = document.getElementById('btnToggleRntrc');
    if (!bloco) return;
    const estaOculto = bloco.style.display === 'none';
    bloco.style.display = estaOculto ? 'flex' : 'none';
    if (btn) btn.textContent = estaOculto ? 'Ocultar campos' : 'Mostrar campos';
};

window.usarDocComoPix = function () {
    const doc = (document.getElementById('fornCpfCnpj')?.value || '').trim();
    if (!doc) {
        notificarForn('Preencha o CNPJ/CPF na Etapa 1 primeiro.', 'info');
        return;
    }
    document.getElementById('fornChavePix').value = doc;
    notificarForn('CNPJ/CPF copiado para a Chave PIX.', 'success');
};

window.usarRazaoComoTitular = function () {
    const razao = (document.getElementById('fornRazaoSocial')?.value || '').trim();
    if (!razao) {
        notificarForn('Preencha a Razão Social na Etapa 1 primeiro.', 'info');
        return;
    }
    document.getElementById('fornBancoTitular').value = razao;
    notificarForn('Razão Social copiada para o Titular da Conta.', 'success');
};

// ==================== MÁSCARAS ====================
window.aplicarMascaraCpfCnpj = function (input) {
    let v = input.value.replace(/\D/g, '').slice(0, 14);
    if (v.length <= 11) {
        v = v.replace(/(\d{3})(\d)/, '$1.$2');
        v = v.replace(/(\d{3})(\d)/, '$1.$2');
        v = v.replace(/(\d{3})(\d{1,2})$/, '$1-$2');
    } else {
        v = v.replace(/^(\d{2})(\d)/, '$1.$2');
        v = v.replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3');
        v = v.replace(/\.(\d{3})(\d)/, '.$1/$2');
        v = v.replace(/(\d{4})(\d)/, '$1-$2');
    }
    input.value = v;
};

window.aplicarMascaraTelefone = function (input) {
    let v = input.value.replace(/\D/g, '').slice(0, 11);
    if (v.length > 10) {
        v = v.replace(/^(\d{2})(\d{5})(\d{4}).*/, '($1) $2-$3');
    } else if (v.length > 6) {
        v = v.replace(/^(\d{2})(\d{4})(\d{0,4}).*/, '($1) $2-$3');
    } else if (v.length > 2) {
        v = v.replace(/^(\d{2})(\d{0,5})/, '($1) $2');
    } else if (v.length > 0) {
        v = v.replace(/^(\d*)/, '($1');
    }
    input.value = v;
};

window.aplicarMascaraCep = function (input) {
    let v = input.value.replace(/\D/g, '').slice(0, 8);
    if (v.length > 5) {
        v = v.replace(/^(\d{5})(\d{0,3})/, '$1-$2');
    }
    input.value = v;
};

// ==================== IMPORTAÇÃO DE CARTÃO CNPJ (PDF) ====================
window.abrirImportacaoCartaoCnpj = function () {
    window.abrirModalFornecedor(null);
    const input = document.getElementById('inputImportarCartaoCnpj');
    if (input) {
        input.value = '';
        input.click();
    }
};

async function extrairLinhasPDF(file) {
    if (typeof pdfjsLib === 'undefined') {
        throw new Error('Biblioteca PDF.js não carregada.');
    }
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }

    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const linhas = [];

    for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        const gruposY = new Map();

        content.items.forEach(item => {
            const txt = (item.str || '').trim();
            if (!txt) return;
            const y = Math.round(item.transform[5] / 4) * 4;
            if (!gruposY.has(y)) gruposY.set(y, []);
            gruposY.get(y).push({ x: item.transform[4], str: txt });
        });

        const ysOrdenados = Array.from(gruposY.keys()).sort((a, b) => b - a);
        ysOrdenados.forEach(y => {
            const linha = gruposY.get(y)
                .sort((a, b) => a.x - b.x)
                .map(i => i.str)
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim();
            if (linha) linhas.push(linha);
        });
    }

    return linhas;
}

function parsearCartaoCnpjTexto(linhas) {
    const textoCompleto = linhas.join('\n');
    const resultado = {
        cnpj: '', razao_social: '', nome_fantasia: '', cep: '',
        endereco: '', numero: '', complemento: '', bairro: '',
        cidade_uf: '', email: '', telefone: ''
    };

    const matchCnpj = textoCompleto.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/);
    if (matchCnpj) resultado.cnpj = matchCnpj[0];

    for (let i = 0; i < linhas.length; i++) {
        if (/^NOME EMPRESARIAL\b/i.test(linhas[i])) {
            const prox = linhas[i + 1] || '';
            resultado.razao_social = prox.replace(/\s+(ME|EPP|DEMAIS|MICROEMPRESA)$/i, '').trim();
            break;
        }
    }

    for (let i = 0; i < linhas.length; i++) {
        if (/T[IÍ]TULO DO ESTABELECIMENTO/i.test(linhas[i])) {
            for (let j = i + 1; j <= Math.min(i + 5, linhas.length - 1); j++) {
                const cand = linhas[j].trim();
                if (!cand || /\*{3,}/.test(cand)) continue;
                if (/^(SITUAÇÃO|MOTIVO|ENDEREÇO|DATA|206-|213-|230-|224-|\d{3}-\d)/i.test(cand)) continue;
                if (/^(ATIVA|BAIXADA|INAPTA|SUSPENSA|NULA)$/i.test(cand)) continue;
                if (/^\d{2}\/\d{2}\/\d{4}$/.test(cand)) continue;
                resultado.nome_fantasia = cand;
                break;
            }
            break;
        }
    }

    const linhaEnd = linhas.find(l => /CEP\s+\d{2}\.?\d{3}-?\d{3}/i.test(l));
    if (linhaEnd) {
        const matchCep = linhaEnd.match(/CEP\s+(\d{2}\.?\d{3}-?\d{3})/i);
        if (matchCep) {
            const cepNum = matchCep[1].replace(/\D/g, '');
            resultado.cep = cepNum.replace(/^(\d{5})(\d{3})$/, '$1-$2');
        }

        const antesCep = linhaEnd.split(/,?\s*CEP\s+/i)[0].trim();
        const partesVirgula = antesCep.split(',').map(p => p.trim()).filter(Boolean);

        if (partesVirgula.length >= 1) resultado.endereco = partesVirgula[0];
        if (partesVirgula.length >= 2) {
            const mNum = partesVirgula[1].match(/^(\d+|S\/N)\s*(.*)$/i);
            if (mNum) {
                resultado.numero = mNum[1];
                if (mNum[2]) resultado.complemento = mNum[2].trim();
            } else {
                resultado.numero = partesVirgula[1];
            }
        }
        if (partesVirgula.length >= 3) resultado.bairro = partesVirgula.slice(2).join(', ');

        const depoisCep = linhaEnd.split(/CEP\s+\d{2}\.?\d{3}-?\d{3}[,\s]*/i)[1] || '';
        if (depoisCep && !/^\d+\s*-\s*[A-Z]{2}$/.test(depoisCep.trim())) {
            resultado.cidade_uf = depoisCep.trim();
        }
    }

    const matchEmail = textoCompleto.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    if (matchEmail) resultado.email = matchEmail[0].toLowerCase();

    for (let i = 0; i < linhas.length; i++) {
        if (/TELEFONE/i.test(linhas[i])) {
            const bloco = `${linhas[i]} ${linhas[i + 1] || ''}`;
            const mTel = bloco.match(/(?:\(?\d{2}\)?\s*)?\d{4,5}-?\d{4}/);
            if (mTel) {
                resultado.telefone = mTel[0].replace(/\D/g, '');
                break;
            }
        }
    }

    return resultado;
}

window.importarCartaoCnpjPDF = async function (input) {
    const file = input?.files?.[0];
    if (!file) return;

    const btnModal = document.getElementById('btnImportarPdfModal');
    if (btnModal) {
        btnModal.disabled = true;
        btnModal.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Lendo PDF...';
    }

    try {
        const linhas = await extrairLinhasPDF(file);
        const dados = parsearCartaoCnpjTexto(linhas);

        if (!dados.cnpj && !dados.razao_social) {
            throw new Error('Não foi possível identificar os dados do CNPJ neste PDF.');
        }

        document.getElementById('fornTipoPessoa').value = 'Jurídica';
        if (dados.cnpj) document.getElementById('fornCpfCnpj').value = dados.cnpj;
        if (dados.razao_social) document.getElementById('fornRazaoSocial').value = dados.razao_social;
        if (dados.nome_fantasia) document.getElementById('fornNomeFantasia').value = dados.nome_fantasia;
        if (dados.cep) document.getElementById('fornCep').value = dados.cep;
        if (dados.endereco) document.getElementById('fornEndereco').value = dados.endereco;
        if (dados.numero) document.getElementById('fornNumero').value = dados.numero;
        if (dados.complemento) document.getElementById('fornComplemento').value = dados.complemento;
        if (dados.bairro) document.getElementById('fornBairro').value = dados.bairro;
        if (dados.cidade_uf) document.getElementById('fornCidadeUf').value = dados.cidade_uf;
        if (dados.email) document.getElementById('fornEmail').value = dados.email;
        if (dados.telefone) {
            const elTel = document.getElementById('fornTelefone');
            elTel.value = dados.telefone;
            window.aplicarMascaraTelefone(elTel);
        }

        if (!dados.cidade_uf && dados.cep) {
            try {
                const cepLimpo = dados.cep.replace(/\D/g, '');
                const rCep = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
                if (rCep.ok) {
                    const jCep = await rCep.json();
                    if (!jCep.erro && jCep.localidade && jCep.uf) {
                        document.getElementById('fornCidadeUf').value = `${jCep.localidade} - ${jCep.uf}`;
                    }
                }
            } catch (e) { /* silencioso */ }
        }

        await window.verificarDuplicidadeCpfCnpj();
        notificarForn('Cartão CNPJ importado! Confira os dados nas etapas 1 e 2.', 'success');
    } catch (err) {
        console.error('[Importar Cartão CNPJ] Erro:', err);
        notificarForn(err.message || 'Erro ao ler o PDF do Cartão CNPJ.', 'error');
    } finally {
        if (input) input.value = '';
        if (btnModal) {
            btnModal.disabled = false;
            btnModal.innerHTML = '<i class="fas fa-upload"></i> Selecionar PDF';
        }
    }
};

// ==================== CONSULTAS AUTOMÁTICAS (CNPJ E CEP) ====================
window.consultarCnpjAutomatico = async function () {
    const campo = document.getElementById('fornCpfCnpj');
    const btn = document.getElementById('btnBuscarCnpj');
    const cnpjLimpo = (campo?.value || '').replace(/\D/g, '');

    if (cnpjLimpo.length !== 14) {
        notificarForn('Digite um CNPJ válido com 14 números para consultar.', 'error');
        return;
    }

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';
    }

    try {
        const resp = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpjLimpo}`);
        if (!resp.ok) throw new Error('CNPJ não encontrado na base pública.');
        const dados = await resp.json();

        document.getElementById('fornTipoPessoa').value = 'Jurídica';
        if (dados.razao_social) document.getElementById('fornRazaoSocial').value = dados.razao_social;
        if (dados.nome_fantasia) document.getElementById('fornNomeFantasia').value = dados.nome_fantasia;

        if (dados.cep) {
            const elCep = document.getElementById('fornCep');
            elCep.value = String(dados.cep).replace(/\D/g, '');
            window.aplicarMascaraCep(elCep);
        }
        if (dados.logradouro) {
            const tipoLog = dados.descricao_tipo_de_logradouro ? `${dados.descricao_tipo_de_logradouro} ` : '';
            document.getElementById('fornEndereco').value = `${tipoLog}${dados.logradouro}`.trim();
        }
        if (dados.numero) document.getElementById('fornNumero').value = dados.numero;
        if (dados.complemento) document.getElementById('fornComplemento').value = dados.complemento;
        if (dados.bairro) document.getElementById('fornBairro').value = dados.bairro;
        if (dados.municipio && dados.uf) {
            document.getElementById('fornCidadeUf').value = `${dados.municipio} - ${dados.uf}`;
        }
        if (dados.ddd_telefone_1) {
            const elTel = document.getElementById('fornTelefone');
            elTel.value = dados.ddd_telefone_1;
            window.aplicarMascaraTelefone(elTel);
        }
        if (dados.email) document.getElementById('fornEmail').value = dados.email.toLowerCase();

        await window.verificarDuplicidadeCpfCnpj();
        notificarForn('Dados do CNPJ preenchidos nas etapas 1 e 2!', 'success');
    } catch (err) {
        console.warn('[CNPJ] Erro na consulta:', err);
        notificarForn(err.message || 'Não foi possível consultar o CNPJ.', 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-search"></i> Buscar';
        }
    }
};

window.consultarCepAutomatico = async function () {
    const campo = document.getElementById('fornCep');
    const btn = document.getElementById('btnBuscarCep');
    const cepLimpo = (campo?.value || '').replace(/\D/g, '');

    if (cepLimpo.length !== 8) {
        notificarForn('Digite um CEP válido com 8 números.', 'error');
        return;
    }

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i>';
    }

    try {
        const resp = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
        if (!resp.ok) throw new Error('Erro ao consultar o CEP.');
        const dados = await resp.json();
        if (dados.erro) throw new Error('CEP não encontrado.');

        if (dados.logradouro) document.getElementById('fornEndereco').value = dados.logradouro;
        if (dados.bairro) document.getElementById('fornBairro').value = dados.bairro;
        if (dados.localidade && dados.uf) {
            document.getElementById('fornCidadeUf').value = `${dados.localidade} - ${dados.uf}`;
        }
        if (dados.complemento && !document.getElementById('fornComplemento').value) {
            document.getElementById('fornComplemento').value = dados.complemento;
        }

        notificarForn('Endereço preenchido pelo CEP!', 'success');
    } catch (err) {
        console.warn('[CEP] Erro na consulta:', err);
        notificarForn(err.message || 'Não foi possível consultar o CEP.', 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-search"></i>';
        }
    }
};

// ==================== KPIs REAIS (GLOBAL TODAS AS FILIAIS) ====================
async function carregarKPIsFornecedoresBanco() {
    const client = getSupabaseFornecedores();
    if (!client) return;

    try {
        const [rTotal, rForn, rCli, rTransp] = await Promise.all([
            client.from('suprimentos_fornecedores').select('id', { count: 'exact', head: true }),
            client.from('suprimentos_fornecedores').select('id', { count: 'exact', head: true }).contains('modalidades', ['Fornecedor']),
            client.from('suprimentos_fornecedores').select('id', { count: 'exact', head: true }).contains('modalidades', ['Cliente']),
            client.from('suprimentos_fornecedores').select('id', { count: 'exact', head: true }).overlaps('modalidades', ['Transportador', 'Oficina Terceira', 'Proprietário/Arrendatário'])
        ]);

        const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');
        const elTotal = document.getElementById('kpiFornTotal');
        const elForn = document.getElementById('kpiFornFornecedores');
        const elCli = document.getElementById('kpiFornClientes');
        const elServ = document.getElementById('kpiFornServicos');

        if (elTotal) elTotal.textContent = fmt(rTotal.count);
        if (elForn) elForn.textContent = fmt(rForn.count);
        if (elCli) elCli.textContent = fmt(rCli.count);
        if (elServ) elServ.textContent = fmt(rTransp.count);
    } catch (err) {
        console.warn('[KPIs Fornecedores] Erro ao contar:', err);
    }
}

function atualizarDestaqueKpi(modalidade = '') {
    document.querySelectorAll('.forn-kpi-card').forEach(c => c.classList.remove('ativo'));
    if (modalidade === 'Fornecedor') document.getElementById('kpiCardFornecedor')?.classList.add('ativo');
    else if (modalidade === 'Cliente') document.getElementById('kpiCardCliente')?.classList.add('ativo');
    else if (modalidade === 'Transportador') document.getElementById('kpiCardServicos')?.classList.add('ativo');
    else if (__modoExibicaoForn === 'recentes') document.getElementById('kpiCardTotal')?.classList.add('ativo');
}

window.filtrarPorKpiFornecedor = function (modalidade) {
    const selMod = document.getElementById('filtroFornModalidade');
    if (selMod) selMod.value = modalidade || '';

    if (!modalidade) {
        window.verUltimosFornecedores();
        return;
    }

    __modoExibicaoForn = 'busca';
    atualizarBotaoLimparFiltros();
    atualizarDestaqueKpi(modalidade);
    executarConsultaFornecedores(1);
};

// ==================== ESTADO INICIAL, FILTROS, ORDENAÇÃO & PAGINAÇÃO ====================
function atualizarBotaoLimparFiltros() {
    const termo = (document.getElementById('filtroFornBusca')?.value || '').trim();
    const modalidade = document.getElementById('filtroFornModalidade')?.value || '';
    const categoria = document.getElementById('filtroFornCategoria')?.value || '';
    const status = document.getElementById('filtroFornStatus')?.value || '';
    const btn = document.getElementById('btnLimparFiltrosForn');
    if (!btn) return;

    const temFiltro = Boolean(termo || modalidade || categoria || status);
    btn.classList.toggle('visivel', temFiltro);
}

window.limparFiltrosFornecedores = function () {
    const b = document.getElementById('filtroFornBusca');
    const m = document.getElementById('filtroFornModalidade');
    const c = document.getElementById('filtroFornCategoria');
    const s = document.getElementById('filtroFornStatus');
    if (b) b.value = '';
    if (m) m.value = '';
    if (c) c.value = '';
    if (s) s.value = '';

    atualizarBotaoLimparFiltros();
    window.verUltimosFornecedores();
};

window.ordenarFornecedores = function (campo) {
    if (__ordenacaoForn.campo === campo) {
        __ordenacaoForn.asc = !__ordenacaoForn.asc;
    } else {
        __ordenacaoForn = { campo, asc: true };
    }

    ['id', 'razao_social', 'cidade_uf'].forEach(c => {
        const icon = document.getElementById(`sortIcon_${c}`);
        if (!icon) return;
        if (c === __ordenacaoForn.campo) {
            icon.className = `fas fa-sort-${__ordenacaoForn.asc ? 'up' : 'down'}`;
            icon.style.color = '#38bdf8';
        } else {
            icon.className = 'fas fa-sort';
            icon.style.color = '#475569';
        }
    });

    if (__modoExibicaoForn !== 'aguardando') {
        executarConsultaFornecedores(1);
    }
};

function renderizarEstadoAguardandoBusca() {
    const tbody = document.getElementById('tabelaFornecedoresBody');
    const bar = document.getElementById('paginacaoFornecedoresBar');
    if (bar) bar.style.display = 'none';
    if (!tbody) return;

    __listaFornecedores = [];
    __totalFiltradosForn = 0;

    tbody.innerHTML = `
        <tr>
            <td colspan="8" style="padding: 0;">
                <div class="forn-empty">
                    <div class="forn-empty-icon"><i class="fas fa-search"></i></div>
                    <div class="forn-empty-title">Pesquise ou selecione um atalho para começar</div>
                    <p class="forn-empty-desc">
                        Base unificada entre todas as filiais. Digite razão social, nome fantasia, CNPJ/CPF ou cidade na barra acima, ou utilize um dos atalhos abaixo.
                    </p>
                    <div class="forn-empty-chips">
                        <button type="button" onclick="verUltimosFornecedores()" class="forn-btn forn-btn-outline-sky" style="height: 34px; font-size: 12px;">
                            <i class="fas fa-clock"></i> Últimos 50 cadastrados
                        </button>
                        <button type="button" onclick="filtrarPorKpiFornecedor('Fornecedor')" class="forn-btn forn-btn-ghost" style="height: 34px; font-size: 12px;">
                            <i class="fas fa-truck-loading"></i> Ver Fornecedores
                        </button>
                        <button type="button" onclick="filtrarPorKpiFornecedor('Cliente')" class="forn-btn forn-btn-ghost" style="height: 34px; font-size: 12px;">
                            <i class="fas fa-handshake"></i> Ver Clientes
                        </button>
                    </div>
                </div>
            </td>
        </tr>
    `;
}

function atualizarControlesPaginacao() {
    const bar = document.getElementById('paginacaoFornecedoresBar');
    if (!bar) return;

    if (__totalFiltradosForn === 0) {
        bar.style.display = 'none';
        return;
    }

    const totalPaginas = Math.max(1, Math.ceil(__totalFiltradosForn / ITENS_POR_PAGINA_FORN));
    const inicio = ((__paginaAtualForn - 1) * ITENS_POR_PAGINA_FORN) + 1;
    const fim = Math.min(__paginaAtualForn * ITENS_POR_PAGINA_FORN, __totalFiltradosForn);

    bar.style.display = 'flex';
    const info = document.getElementById('infoPagForn');
    const num = document.getElementById('numPagForn');
    const btnAnt = document.getElementById('btnPagFornAnt');
    const btnProx = document.getElementById('btnPagFornProx');

    if (info) info.textContent = `Exibindo ${inicio.toLocaleString('pt-BR')}–${fim.toLocaleString('pt-BR')} de ${__totalFiltradosForn.toLocaleString('pt-BR')} registros`;
    if (num) num.textContent = `Página ${__paginaAtualForn} de ${totalPaginas}`;
    if (btnAnt) {
        btnAnt.disabled = __paginaAtualForn <= 1;
        btnAnt.style.opacity = __paginaAtualForn <= 1 ? '0.45' : '1';
    }
    if (btnProx) {
        btnProx.disabled = __paginaAtualForn >= totalPaginas;
        btnProx.style.opacity = __paginaAtualForn >= totalPaginas ? '0.45' : '1';
    }
}

window.mudarPaginaFornecedores = function (delta) {
    const totalPaginas = Math.max(1, Math.ceil(__totalFiltradosForn / ITENS_POR_PAGINA_FORN));
    const novaPag = __paginaAtualForn + delta;
    if (novaPag < 1 || novaPag > totalPaginas) return;
    executarConsultaFornecedores(novaPag);
};

// ==================== CONSTRUÇÃO DA QUERY COM FILTROS ATIVOS ====================
function montarQueryFornecedores(client, incluirCount = true) {
    const termo = (document.getElementById('filtroFornBusca')?.value || '').trim();
    const modalidade = document.getElementById('filtroFornModalidade')?.value || '';
    const categoria = document.getElementById('filtroFornCategoria')?.value || '';
    const status = document.getElementById('filtroFornStatus')?.value || '';

    let query = client
        .from('suprimentos_fornecedores')
        .select('*', incluirCount ? { count: 'exact' } : undefined);

    if (termo) {
        const seguro = termo.replace(/[,()]/g, ' ').trim();
        const condicoes = [
            `razao_social.ilike.%${seguro}%`,
            `nome_fantasia.ilike.%${seguro}%`,
            `cpf_cnpj.ilike.%${seguro}%`,
            `cidade_uf.ilike.%${seguro}%`,
            `contato_nome.ilike.%${seguro}%`
        ];
        if (/^\d+$/.test(seguro)) {
            condicoes.push(`id.eq.${seguro}`);
            condicoes.push(`codigo_legado.eq.${seguro}`);
        }
        query = query.or(condicoes.join(','));
    }

    if (modalidade) query = query.contains('modalidades', [modalidade]);
    if (categoria) query = query.eq('categoria', categoria);
    if (status) query = query.eq('status', status);

    query = query.order(__ordenacaoForn.campo, { ascending: __ordenacaoForn.asc });
    return query;
}

// ==================== INICIALIZAÇÃO E CONSULTA GLOBAL ====================
window.initSuprimentosFornecedores = async function () {
    __paginaAtualForn = 1;
    atualizarBotaoLimparFiltros();
    await Promise.all([
        carregarKPIsFornecedoresBanco(),
        window.verUltimosFornecedores()
    ]);
};

window.carregarFornecedores = async function () {
    await carregarKPIsFornecedoresBanco();
    if (__modoExibicaoForn === 'aguardando') {
        await window.verUltimosFornecedores();
    } else {
        await executarConsultaFornecedores(__paginaAtualForn);
    }
};

window.verUltimosFornecedores = async function () {
    __modoExibicaoForn = 'recentes';
    __ordenacaoForn = { campo: 'id', asc: false };
    atualizarDestaqueKpi('');
    await executarConsultaFornecedores(1);
};

window.filtrarFornecedores = function () {
    clearTimeout(__timerBuscaForn);
    atualizarBotaoLimparFiltros();

    __timerBuscaForn = setTimeout(() => {
        const termo = (document.getElementById('filtroFornBusca')?.value || '').trim();
        const modalidade = document.getElementById('filtroFornModalidade')?.value || '';
        const categoria = document.getElementById('filtroFornCategoria')?.value || '';
        const status = document.getElementById('filtroFornStatus')?.value || '';

        atualizarDestaqueKpi(modalidade);

        const temAlgumFiltro = Boolean(termo || modalidade || categoria || status);
        if (!temAlgumFiltro) {
            window.verUltimosFornecedores();
            return;
        }

        __modoExibicaoForn = 'busca';
        executarConsultaFornecedores(1);
    }, 320);
};

async function executarConsultaFornecedores(pagina = 1) {
    const tbody = document.getElementById('tabelaFornecedoresBody');
    const client = getSupabaseFornecedores();
    if (!client) {
        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" style="padding: 36px; text-align: center; color: #fbbf24;">
                        Conexão com o banco de dados não inicializada. Recarregue a página.
                    </td>
                </tr>
            `;
        }
        return;
    }

    __paginaAtualForn = pagina;
    const from = (pagina - 1) * ITENS_POR_PAGINA_FORN;
    const to = from + ITENS_POR_PAGINA_FORN - 1;

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" style="padding: 40px; text-align: center; color: #94a3b8;">
                    <i class="fas fa-circle-notch fa-spin" style="margin-right: 8px; color: #38bdf8;"></i> Buscando na base unificada...
                </td>
            </tr>
        `;
    }

    try {
        const query = montarQueryFornecedores(client, true);
        const { data, count, error } = await query.range(from, to);
        if (error) throw error;

        __listaFornecedores = data || [];
        __totalFiltradosForn = count || 0;

        renderizarTabelaFornecedores(__listaFornecedores);
        atualizarControlesPaginacao();
    } catch (err) {
        console.error('[Clientes/Fornecedores] Erro na busca:', err);
        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" style="padding: 36px; text-align: center; color: #fb7185;">
                        Erro ao buscar dados: ${escaparHtmlForn(err.message)}
                    </td>
                </tr>
            `;
        }
    }
}

function obterModalidadesRegistro(item) {
    if (Array.isArray(item.modalidades) && item.modalidades.length > 0) {
        return item.modalidades;
    }
    return ['Fornecedor'];
}

function renderizarTabelaFornecedores(lista) {
    const tbody = document.getElementById('tabelaFornecedoresBody');
    if (!tbody) return;

    if (!lista || lista.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" style="padding: 40px; text-align: center; color: #64748b;">
                    <i class="fas fa-inbox" style="font-size: 24px; display: block; margin-bottom: 8px; color: #475569;"></i>
                    Nenhum cliente ou fornecedor encontrado para essa busca.
                </td>
            </tr>
        `;
        return;
    }

    const podeExcluir = usuarioPodeExcluirFornecedor();

    tbody.innerHTML = lista.map(f => {
        let stBg = 'rgba(14, 165, 233, 0.14)', stColor = '#38bdf8', stBorder = 'rgba(56, 189, 248, 0.3)';
        if (f.status === 'Inativo') { stBg = 'rgba(100, 116, 139, 0.2)'; stColor = '#cbd5e1'; stBorder = '#475569'; }
        if (f.status === 'Bloqueado') { stBg = 'rgba(244, 63, 94, 0.15)'; stColor = '#fb7185'; stBorder = 'rgba(244, 63, 94, 0.35)'; }

        const modsHtml = obterModalidadesRegistro(f).map(m => {
            let bg = '#1e293b', cor = '#cbd5e1', bd = '#334155';
            if (m === 'Fornecedor') { bg = 'rgba(14, 165, 233, 0.1)'; cor = '#7dd3fc'; bd = 'rgba(56, 189, 248, 0.3)'; }
            if (m === 'Cliente') { bg = 'rgba(99, 102, 241, 0.12)'; cor = '#a5b4fc'; bd = 'rgba(129, 140, 248, 0.3)'; }
            if (m === 'Transportador' || m === 'Proprietário/Arrendatário') { bg = 'rgba(245, 158, 11, 0.12)'; cor = '#fcd34d'; bd = 'rgba(251, 191, 36, 0.3)'; }
            if (m === 'Oficina Terceira') { bg = 'rgba(168, 85, 247, 0.12)'; cor = '#d8b4fe'; bd = 'rgba(192, 132, 252, 0.3)'; }
            return `<span style="display:inline-block; padding:2px 8px; border-radius:6px; font-size:11px; font-weight:600; background:${bg}; color:${cor}; border:1px solid ${bd}; margin:0 4px 4px 0;">${escaparHtmlForn(m)}</span>`;
        }).join('');

        const subNome = f.nome_fantasia
            ? `<div style="font-size:11.5px; color:#94a3b8; margin-top:2px;">${escaparHtmlForn(f.nome_fantasia)}</div>`
            : '';

        const foneExibir = f.celular || f.telefone || '';
        const contatoLinha1 = f.contato_nome ? escaparHtmlForn(f.contato_nome) : (foneExibir ? escaparHtmlForn(foneExibir) : '<span style="color:#475569;">—</span>');
        const contatoLinha2 = (f.contato_nome && foneExibir) ? `<div style="font-size:11.5px; color:#94a3b8; margin-top:2px;">${escaparHtmlForn(foneExibir)}</div>` : '';
        const codExibir = f.codigo_legado ? f.codigo_legado : f.id;
        const isAtivo = f.status === 'Ativo';
        const iniciais = obterIniciaisEmpresa(f.razao_social);

        const btnExcluirHtml = podeExcluir
            ? `<button type="button" onclick="excluirFornecedor(${f.id})" class="forn-action-btn rose" title="Excluir definitivamente (Admin)">
                    <i class="fas fa-trash-alt"></i>
               </button>`
            : '';

        return `
            <tr>
                <td style="font-family: ui-monospace, monospace; font-size: 12px; color: #94a3b8;">#${codExibir}</td>
                <td>
                    <div style="display:flex; align-items:center; gap:10px;">
                        <span class="forn-avatar">${iniciais}</span>
                        <button type="button" onclick="abrirFichaFornecedor(${f.id})" style="background:none; border:none; padding:0; text-align:left; cursor:pointer;">
                            <div style="font-weight:600; color:#f8fafc; font-size:13px;">${escaparHtmlForn(f.razao_social)}</div>
                            ${subNome}
                        </button>
                    </div>
                </td>
                <td style="font-family: ui-monospace, monospace; font-size: 12px; color: #cbd5e1; white-space: nowrap;">
                    ${f.cpf_cnpj ? escaparHtmlForn(f.cpf_cnpj) : '<span style="color:#475569;">—</span>'}
                </td>
                <td>${modsHtml}</td>
                <td>
                    <div>${contatoLinha1}</div>
                    ${contatoLinha2}
                </td>
                <td style="color:#cbd5e1;">
                    ${f.cidade_uf ? escaparHtmlForn(f.cidade_uf) : '<span style="color:#475569;">—</span>'}
                </td>
                <td style="text-align:center;">
                    <span style="display:inline-block; padding:3px 10px; border-radius:999px; font-size:11px; font-weight:700; background:${stBg}; color:${stColor}; border:1px solid ${stBorder};">
                        ${escaparHtmlForn(f.status)}
                    </span>
                </td>
                <td style="text-align:right; white-space:nowrap;">
                    <button type="button" onclick="abrirFichaFornecedor(${f.id})" class="forn-action-btn" title="Visualizar Ficha / Imprimir">
                        <i class="fas fa-eye"></i>
                    </button>
                    <button type="button" onclick="editarFornecedor(${f.id})" class="forn-action-btn sky" title="Editar">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button type="button" onclick="alternarStatusFornecedor(${f.id})" class="forn-action-btn ${isAtivo ? 'amber' : 'sky'}" title="${isAtivo ? 'Inativar cadastro' : 'Reativar cadastro'}">
                        <i class="fas ${isAtivo ? 'fa-ban' : 'fa-check-circle'}"></i>
                    </button>
                    ${btnExcluirHtml}
                </td>
            </tr>
        `;
    }).join('');
}

// ==================== EXPORTAÇÃO COMPLETA EM EXCEL (.XLSX) ====================
async function buscarTodosFiltradosParaExportacao() {
    const client = getSupabaseFornecedores();
    if (!client) return [];

    const todos = [];
    const passo = 1000;
    let inicio = 0;

    while (true) {
        const query = montarQueryFornecedores(client, false);
        const { data, error } = await query.range(inicio, inicio + passo - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;
        todos.push(...data);
        if (data.length < passo || todos.length >= 10000) break;
        inicio += passo;
    }

    return todos;
}

window.exportarFornecedoresExcel = async function () {
    const btn = document.getElementById('btnExportarExcelForn');
    const htmlOriginal = btn ? btn.innerHTML : '';

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-circle-notch fa-spin" style="color: #10b981;"></i> <span>Exportando...</span>';
    }

    try {
        const registros = await buscarTodosFiltradosParaExportacao();
        if (!registros || registros.length === 0) {
            notificarForn('Nenhum registro encontrado para exportar.', 'info');
            return;
        }

        const linhasObj = registros.map(f => ({
            'Código': f.codigo_legado || f.id,
            'Tipo Pessoa': f.tipo_pessoa || '',
            'Razão Social': f.razao_social || '',
            'Nome Fantasia': f.nome_fantasia || '',
            'CPF / CNPJ': f.cpf_cnpj || '',
            'Modalidades': obterModalidadesRegistro(f).join(' / '),
            'Categoria': f.categoria || '',
            'Status': f.status || '',
            'Contato': f.contato_nome || '',
            'Telefone': f.telefone || '',
            'Celular / WhatsApp': f.celular || '',
            'E-mail Principal': f.email || '',
            'E-mail Financeiro': f.email_secundario || '',
            'CEP': f.cep || '',
            'Endereço': f.endereco || '',
            'Número': f.numero || '',
            'Bairro': f.bairro || '',
            'Cidade / UF': f.cidade_uf || '',
            'Inscrição Estadual': f.inscricao_estadual || '',
            'Inscrição Municipal': f.inscricao_municipal || '',
            'RNTRC': f.rntrc || '',
            'Chave PIX': f.chave_pix || '',
            'Banco': [f.banco_codigo, f.banco_nome].filter(Boolean).join(' - '),
            'Agência': f.banco_agencia || '',
            'Conta': f.banco_conta || '',
            'Titular': f.banco_titular || ''
        }));

        const dataArq = new Date().toISOString().slice(0, 10);

        if (typeof XLSX !== 'undefined') {
            const ws = XLSX.utils.json_to_sheet(linhasObj);
            ws['!cols'] = [
                { wch: 10 }, { wch: 12 }, { wch: 36 }, { wch: 24 }, { wch: 20 },
                { wch: 24 }, { wch: 22 }, { wch: 12 }, { wch: 20 }, { wch: 16 },
                { wch: 16 }, { wch: 26 }, { wch: 26 }, { wch: 12 }, { wch: 30 },
                { wch: 10 }, { wch: 18 }, { wch: 22 }, { wch: 16 }, { wch: 16 },
                { wch: 14 }, { wch: 24 }, { wch: 24 }, { wch: 12 }, { wch: 14 }, { wch: 28 }
            ];
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Clientes e Fornecedores');
            XLSX.writeFile(wb, `clientes_fornecedores_${dataArq}.xlsx`);
            notificarForn(`${registros.length.toLocaleString('pt-BR')} registros exportados para Excel (.xlsx)!`, 'success');
        } else {
            // Fallback CSV caso XLSX não esteja carregado
            const cabecalho = Object.keys(linhasObj[0]);
            const escCsv = (val) => `"${String(val || '').replace(/"/g, '""')}"`;
            const linhasCsv = linhasObj.map(row => cabecalho.map(k => escCsv(row[k])).join(';'));
            const csv = '\uFEFF' + [cabecalho.map(escCsv).join(';'), ...linhasCsv].join('\r\n');
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `clientes_fornecedores_${dataArq}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            notificarForn(`${registros.length.toLocaleString('pt-BR')} registros exportados para CSV!`, 'success');
        }
    } catch (err) {
        console.error('[Exportar Fornecedores] Erro:', err);
        notificarForn('Erro ao exportar planilha: ' + err.message, 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = htmlOriginal;
        }
    }
};

// Mantém compatibilidade caso algum botão antigo chame o nome anterior
window.exportarFornecedoresCSV = window.exportarFornecedoresExcel;

// ==================== HISTÓRICO DE ORDENS DE COMPRA NA FICHA ====================
async function carregarHistoricoOCFornecedor(fornecedorId) {
    const container = document.getElementById('fichaFornHistoricoOC');
    if (!container) return;

    const client = getSupabaseFornecedores();
    if (!client || !fornecedorId) {
        container.innerHTML = '<div style="font-size: 12px; color: #64748b;">Não foi possível consultar o histórico de compras.</div>';
        return;
    }

    try {
        const { data, error } = await client
            .from('suprimentos_ordens_compra')
            .select('id, numero_oc, status, valor_total, created_at, data_emissao')
            .eq('fornecedor_id', fornecedorId)
            .order('id', { ascending: false })
            .limit(8);

        if (error) throw error;

        if (!data || data.length === 0) {
            container.innerHTML = '<div style="font-size: 12px; color: #64748b;">Nenhuma Ordem de Compra registrada para este fornecedor.</div>';
            return;
        }

        const totalAcumulado = data.reduce((acc, oc) => acc + Number(oc.valor_total || 0), 0);

        const linhasHtml = data.map(oc => {
            const num = oc.numero_oc || `#${oc.id}`;
            const dt = formatarDataCurtaForn(oc.data_emissao || oc.created_at);
            const st = String(oc.status || 'Pendente');
            let corSt = '#94a3b8';
            if (/aprovad|conclu|finaliz/i.test(st)) corSt = '#34d399';
            else if (/cancel|rejeit|reprov/i.test(st)) corSt = '#fb7185';
            else if (/aguard|pendente|analise/i.test(st)) corSt = '#fbbf24';

            return `
                <tr>
                    <td style="font-family: ui-monospace, monospace; font-weight: 600; color: #38bdf8;">${escaparHtmlForn(num)}</td>
                    <td>${dt}</td>
                    <td><span style="color: ${corSt}; font-weight: 600;">${escaparHtmlForn(st)}</span></td>
                    <td style="text-align: right; font-variant-numeric: tabular-nums; font-weight: 600;">${formatarMoedaForn(oc.valor_total)}</td>
                </tr>
            `;
        }).join('');

        container.innerHTML = `
            <div style="overflow-x: auto; border: 1px solid #1e293b; border-radius: 8px;">
                <table class="forn-oc-table">
                    <thead>
                        <tr>
                            <th>Ordem de Compra</th>
                            <th>Data</th>
                            <th>Status</th>
                            <th style="text-align: right;">Valor Total</th>
                        </tr>
                    </thead>
                    <tbody>${linhasHtml}</tbody>
                </table>
            </div>
            <div style="margin-top: 8px; font-size: 11.5px; color: #94a3b8; display: flex; justify-content: space-between;">
                <span>Exibindo últimas ${data.length} OC(s)</span>
                <span>Subtotal exibido: <strong style="color: #f8fafc;">${formatarMoedaForn(totalAcumulado)}</strong></span>
            </div>
        `;
    } catch (err) {
        console.warn('[Histórico OC Fornecedor] Aviso:', err);
        container.innerHTML = '<div style="font-size: 12px; color: #64748b;">Histórico de Ordens de Compra indisponível no momento.</div>';
    }
}

// ==================== MODAL FICHA DE VISUALIZAÇÃO & IMPRESSÃO (IFRAME) ====================
window.abrirFichaFornecedor = function (id) {
    const forn = __listaFornecedores.find(f => Number(f.id) === Number(id));
    if (forn) window.abrirFichaFornecedorObj(forn);
};

window.abrirFichaFornecedorObj = function (f) {
    if (!f) return;
    __fornecedorFichaAtual = f;

    const modal = document.getElementById('modalFichaFornecedor');
    const titulo = document.getElementById('fichaFornTitulo');
    const subtitulo = document.getElementById('fichaFornSubtitulo');
    const conteudo = document.getElementById('fichaFornecedorConteudo');
    const meta = document.getElementById('fichaFornMeta');
    if (!modal || !conteudo) return;

    const cod = f.codigo_legado || f.id;
    titulo.innerHTML = `<i class="fas fa-id-card" style="color: #38bdf8;"></i> #${cod} — ${escaparHtmlForn(f.razao_social)}`;
    subtitulo.textContent = [f.nome_fantasia, f.cpf_cnpj, f.status].filter(Boolean).join('  •  ');

    const itemHtml = (label, valor, copyLabel = null) => {
        const v = String(valor || '').trim();
        const btnCopy = (v && copyLabel)
            ? `<button type="button" onclick="copiarTextoForn('${escaparHtmlForn(v).replace(/'/g, "\\'")}', '${copyLabel}')" class="forn-copy-btn" title="Copiar ${copyLabel}"><i class="fas fa-copy"></i></button>`
            : '';
        return `
            <div class="forn-ficha-item">
                <span class="forn-ficha-label">${label}</span>
                <div class="forn-ficha-valor">
                    <span>${v ? escaparHtmlForn(v) : '<span style="color:#475569;">—</span>'}</span>
                    ${btnCopy}
                </div>
            </div>
        `;
    };

    const whatsLimpo = String(f.celular || f.telefone || '').replace(/\D/g, '');
    const linkWhats = whatsLimpo.length >= 10
        ? `<a href="https://wa.me/55${whatsLimpo}" target="_blank" rel="noopener" style="padding:2px 8px; border-radius:6px; background:#1e293b; border:1px solid #334155; color:#38bdf8; font-size:11px; font-weight:600; text-decoration:none; display:inline-flex; align-items:center; gap:4px;"><i class="fab fa-whatsapp"></i> WhatsApp</a>`
        : '';

    const enderecoCompleto = [
        f.endereco, f.numero ? `Nº ${f.numero}` : '', f.complemento,
        f.bairro, f.cidade_uf, f.cep ? `CEP ${f.cep}` : ''
    ].filter(Boolean).join(', ');

    const mods = obterModalidadesRegistro(f).join(' • ');
    const bancoResumo = [f.banco_codigo ? `Cód. ${f.banco_codigo}` : '', f.banco_nome].filter(Boolean).join(' - ');
    const agCcResumo = [f.banco_agencia ? `Ag: ${f.banco_agencia}` : '', f.banco_conta ? `Cc: ${f.banco_conta}` : ''].filter(Boolean).join(' / ');

    conteudo.innerHTML = `
        <div class="forn-ficha-secao">
            <div class="forn-ficha-titulo"><span><i class="fas fa-building"></i> Identificação</span></div>
            <div class="forn-grid-3">
                ${itemHtml('Razão Social / Nome', f.razao_social)}
                ${itemHtml('Nome Fantasia', f.nome_fantasia)}
                ${itemHtml('CNPJ / CPF', f.cpf_cnpj, 'CNPJ/CPF')}
                ${itemHtml('Tipo Pessoa', f.tipo_pessoa)}
                ${itemHtml('Modalidades', mods)}
                ${itemHtml('Categoria Principal', f.categoria)}
            </div>
        </div>

        <div class="forn-ficha-secao">
            <div class="forn-ficha-titulo"><span><i class="fas fa-map-marker-alt"></i> Endereço & Contato</span></div>
            <div class="forn-grid-3" style="margin-bottom: 12px;">
                ${itemHtml('Pessoa de Contato', f.contato_nome)}
                ${itemHtml('Telefone Fixo', f.telefone, 'Telefone')}
                <div class="forn-ficha-item">
                    <span class="forn-ficha-label">Celular / WhatsApp</span>
                    <div class="forn-ficha-valor">
                        <span>${f.celular ? escaparHtmlForn(f.celular) : '<span style="color:#475569;">—</span>'}</span>
                        ${linkWhats}
                    </div>
                </div>
            </div>
            <div class="forn-grid-2" style="margin-bottom: 12px;">
                ${itemHtml('E-mail Principal', f.email, 'E-mail')}
                ${itemHtml('E-mail Financeiro / NF-e', f.email_secundario, 'E-mail Financeiro')}
            </div>
            ${itemHtml('Endereço Completo', enderecoCompleto, 'Endereço')}
        </div>

        <div class="forn-ficha-secao">
            <div class="forn-ficha-titulo"><span><i class="fas fa-university"></i> Dados Bancários & Financeiro</span></div>
            <div class="forn-grid-3" style="margin-bottom: 12px;">
                ${itemHtml('Chave PIX', f.chave_pix, 'Chave PIX')}
                ${itemHtml('Banco', bancoResumo)}
                ${itemHtml('Tipo de Conta', f.banco_tipo_conta)}
            </div>
            <div class="forn-grid-3">
                ${itemHtml('Agência / Conta', agCcResumo, 'Agência e Conta')}
                ${itemHtml('Titular da Conta', f.banco_titular)}
                ${itemHtml('Representante Legal', f.representante_legal)}
            </div>
        </div>

        <div class="forn-ficha-secao">
            <div class="forn-ficha-titulo"><span><i class="fas fa-file-invoice"></i> Dados Fiscais & Transporte</span></div>
            <div class="forn-grid-3">
                ${itemHtml('Inscrição Estadual (IE)', f.inscricao_estadual, 'IE')}
                ${itemHtml('Inscrição Municipal (IM)', f.inscricao_municipal)}
                ${itemHtml('Ind. ICMS', f.ind_icms)}
                ${itemHtml('Enquadramento CFOP', f.enquadramento_cfop)}
                ${itemHtml('RNTRC (ANTT)', f.rntrc, 'RNTRC')}
                ${itemHtml('PIS / NIT', f.pis_nit)}
            </div>
        </div>

        <div class="forn-ficha-secao">
            <div class="forn-ficha-titulo"><span><i class="fas fa-shopping-cart"></i> Histórico de Ordens de Compra</span></div>
            <div id="fichaFornHistoricoOC" style="font-size: 12px; color: #94a3b8;">
                <i class="fas fa-circle-notch fa-spin" style="margin-right: 6px; color: #38bdf8;"></i> Buscando histórico de compras...
            </div>
        </div>

        ${f.observacoes ? `
        <div class="forn-ficha-secao">
            <div class="forn-ficha-titulo"><span><i class="fas fa-sticky-note"></i> Observações Gerais</span></div>
            <div style="font-size: 12.5px; color: #cbd5e1; white-space: pre-line; line-height: 1.55;">${escaparHtmlForn(f.observacoes)}</div>
        </div>` : ''}
    `;

    meta.textContent = f.criado_por ? `Cadastrado por: ${f.criado_por}` : 'Base Corporativa Unificada';
    modal.classList.add('aberto');

    carregarHistoricoOCFornecedor(f.id);
};

window.fecharFichaFornecedor = function () {
    document.getElementById('modalFichaFornecedor')?.classList.remove('aberto');
};

window.editarFornecedorDaFicha = function () {
    const f = __fornecedorFichaAtual;
    window.fecharFichaFornecedor();
    if (f) window.abrirModalFornecedor(f);
};

window.imprimirFichaFornecedor = function () {
    const f = __fornecedorFichaAtual;
    if (!f) return;

    const cod = f.codigo_legado || f.id;
    const mods = obterModalidadesRegistro(f).join(' / ');
    const dataEmissao = new Date().toLocaleString('pt-BR');
    const val = (v) => (v && String(v).trim()) ? escaparHtmlForn(v) : '—';
    const end = [f.endereco, f.numero ? `Nº ${f.numero}` : '', f.complemento, f.bairro, f.cidade_uf, f.cep ? `CEP ${f.cep}` : ''].filter(Boolean).join(', ');
    const banco = [f.banco_codigo ? `Cód. ${f.banco_codigo}` : '', f.banco_nome].filter(Boolean).join(' - ');

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>Ficha Cadastral #${cod} - ${escaparHtmlForn(f.razao_social)}</title>
<style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #fff; padding: 24px; font-size: 12px; line-height: 1.45; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
    .header h1 { font-size: 17px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em; }
    .header .sub { font-size: 11px; color: #475569; margin-top: 3px; }
    .header .meta { text-align: right; font-size: 11px; color: #334155; }
    .sec { border: 1px solid #cbd5e1; border-radius: 6px; margin-bottom: 14px; overflow: hidden; page-break-inside: avoid; }
    .sec-title { background: #f1f5f9; border-bottom: 1px solid #cbd5e1; padding: 6px 12px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #0f172a; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px 14px; padding: 10px 12px; }
    .col-full { grid-column: 1 / -1; }
    .lbl { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748b; margin-bottom: 2px; }
    .val { font-size: 12px; color: #0f172a; font-weight: 500; word-break: break-word; }
    .footer { margin-top: 20px; padding-top: 10px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 10px; color: #64748b; }
    @media print { body { padding: 0; } @page { margin: 12mm; } }
</style>
</head>
<body>
    <div class="header">
        <div>
            <h1>Ficha Cadastral de Cliente / Fornecedor</h1>
            <div class="sub">SERRANALOG FLORESTAL LTDA — Base Corporativa Unificada</div>
        </div>
        <div class="meta">
            <div><strong>Código:</strong> #${cod} &nbsp;|&nbsp; <strong>Status:</strong> ${val(f.status)}</div>
            <div>Emitido em: ${dataEmissao}</div>
        </div>
    </div>

    <div class="sec">
        <div class="sec-title">1. Identificação</div>
        <div class="grid">
            <div class="col-full"><div class="lbl">Razão Social / Nome Completo</div><div class="val">${val(f.razao_social)}</div></div>
            <div><div class="lbl">Nome Fantasia</div><div class="val">${val(f.nome_fantasia)}</div></div>
            <div><div class="lbl">CNPJ / CPF</div><div class="val">${val(f.cpf_cnpj)}</div></div>
            <div><div class="lbl">Tipo Pessoa</div><div class="val">${val(f.tipo_pessoa)}</div></div>
            <div><div class="lbl">Modalidades</div><div class="val">${val(mods)}</div></div>
            <div><div class="lbl">Categoria Principal</div><div class="val">${val(f.categoria)}</div></div>
            <div><div class="lbl">Representante Legal</div><div class="val">${val(f.representante_legal)}</div></div>
        </div>
    </div>

    <div class="sec">
        <div class="sec-title">2. Endereço e Contato</div>
        <div class="grid">
            <div class="col-full"><div class="lbl">Endereço Completo</div><div class="val">${val(end)}</div></div>
            <div><div class="lbl">Pessoa de Contato</div><div class="val">${val(f.contato_nome)}</div></div>
            <div><div class="lbl">Telefone Fixo</div><div class="val">${val(f.telefone)}</div></div>
            <div><div class="lbl">Celular / WhatsApp</div><div class="val">${val(f.celular)}</div></div>
            <div><div class="lbl">E-mail Principal</div><div class="val">${val(f.email)}</div></div>
            <div class="col-full"><div class="lbl">E-mail Financeiro / NF-e</div><div class="val">${val(f.email_secundario)}</div></div>
        </div>
    </div>

    <div class="sec">
        <div class="sec-title">3. Dados Fiscais e Transporte</div>
        <div class="grid">
            <div><div class="lbl">Inscrição Estadual (IE)</div><div class="val">${val(f.inscricao_estadual)}</div></div>
            <div><div class="lbl">Inscrição Municipal (IM)</div><div class="val">${val(f.inscricao_municipal)}</div></div>
            <div><div class="lbl">Inscrição SUFRAMA</div><div class="val">${val(f.inscricao_suframa)}</div></div>
            <div><div class="lbl">Ind. ICMS</div><div class="val">${val(f.ind_icms)}</div></div>
            <div><div class="lbl">Enquadramento CFOP</div><div class="val">${val(f.enquadramento_cfop)}</div></div>
            <div><div class="lbl">RNTRC (ANTT)</div><div class="val">${val(f.rntrc)}</div></div>
            <div><div class="lbl">TAF</div><div class="val">${val(f.taf)}</div></div>
            <div><div class="lbl">PIS / NIT</div><div class="val">${val(f.pis_nit)}</div></div>
            <div><div class="lbl">Nº INSS</div><div class="val">${val(f.numero_inss)}</div></div>
        </div>
    </div>

    <div class="sec">
        <div class="sec-title">4. Dados Bancários e Financeiro</div>
        <div class="grid">
            <div><div class="lbl">Chave PIX</div><div class="val">${val(f.chave_pix)}</div></div>
            <div><div class="lbl">Banco</div><div class="val">${val(banco)}</div></div>
            <div><div class="lbl">Tipo de Conta</div><div class="val">${val(f.banco_tipo_conta)}</div></div>
            <div><div class="lbl">Agência</div><div class="val">${val(f.banco_agencia)}</div></div>
            <div><div class="lbl">Conta</div><div class="val">${val(f.banco_conta)}</div></div>
            <div><div class="lbl">Titular da Conta</div><div class="val">${val(f.banco_titular)}</div></div>
        </div>
    </div>

    ${f.observacoes ? `
    <div class="sec">
        <div class="sec-title">5. Observações Gerais</div>
        <div style="padding: 10px 12px; white-space: pre-line;">${escaparHtmlForn(f.observacoes)}</div>
    </div>` : ''}

    <div class="footer">
        <span>Documento gerado eletronicamente pelo SGC — Serranalog Florestal</span>
        <span>Cadastrado por: ${val(f.criado_por)}</span>
    </div>
</body>
</html>`;

    const modalPrint = document.getElementById('modalImpressaoFichaFornecedor');
    const iframe = document.getElementById('iframeImpressaoFichaFornecedor');
    const tituloPrint = document.getElementById('printFornTitulo');

    if (modalPrint && iframe) {
        if (tituloPrint) {
            tituloPrint.innerHTML = `<i class="fas fa-print" style="color: #38bdf8;"></i> Ficha Cadastral #${cod} — ${escaparHtmlForn(f.razao_social)}`;
        }
        iframe.srcdoc = html;
        modalPrint.classList.add('aberto');
    } else {
        notificarForn('Modal de impressão não encontrado.', 'error');
    }
};

window.fecharModalImpressaoFornecedor = function () {
    const modalPrint = document.getElementById('modalImpressaoFichaFornecedor');
    const iframe = document.getElementById('iframeImpressaoFichaFornecedor');
    if (modalPrint) modalPrint.classList.remove('aberto');
    if (iframe) iframe.srcdoc = '';
};

window.acionarImpressaoIframeFornecedor = function () {
    const iframe = document.getElementById('iframeImpressaoFichaFornecedor');
    if (iframe && iframe.contentWindow) {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
    }
};

// ==================== MODAL WIZARD E CRUD ====================
window.abrirModalFornecedor = function (fornecedor = null) {
    const modal = document.getElementById('modalFornecedor');
    const titulo = document.getElementById('modalFornecedorTitulo');
    const form = document.getElementById('formFornecedor');
    if (!modal || !form) return;

    form.reset();
    limparAlertaDuplicidade();
    window.fecharMenuBancos();
    document.getElementById('fornId').value = '';
    window.irParaEtapaFornecedor(1);

    const checkboxes = document.querySelectorAll('input[name="fornModalidade"]');

    if (fornecedor) {
        const cod = fornecedor.codigo_legado || fornecedor.id;
        titulo.innerHTML = `<i class="fas fa-edit" style="color: #38bdf8;"></i> Editar Cadastro #${cod}`;
        document.getElementById('fornId').value = fornecedor.id;
        document.getElementById('fornTipoPessoa').value = fornecedor.tipo_pessoa || 'Jurídica';
        document.getElementById('fornCpfCnpj').value = fornecedor.cpf_cnpj || '';
        document.getElementById('fornStatus').value = fornecedor.status || 'Ativo';
        document.getElementById('fornRazaoSocial').value = fornecedor.razao_social || '';
        document.getElementById('fornNomeFantasia').value = fornecedor.nome_fantasia || '';
        document.getElementById('fornCategoria').value = fornecedor.categoria || 'Peças e Materiais';

        const mods = obterModalidadesRegistro(fornecedor);
        checkboxes.forEach(cb => { cb.checked = mods.includes(cb.value); });

        document.getElementById('fornCep').value = fornecedor.cep || '';
        document.getElementById('fornEndereco').value = fornecedor.endereco || '';
        document.getElementById('fornNumero').value = fornecedor.numero || '';
        document.getElementById('fornBairro').value = fornecedor.bairro || '';
        document.getElementById('fornCidadeUf').value = fornecedor.cidade_uf || '';
        document.getElementById('fornComplemento').value = fornecedor.complemento || '';
        document.getElementById('fornContatoNome').value = fornecedor.contato_nome || '';
        document.getElementById('fornTelefone').value = fornecedor.telefone || '';
        document.getElementById('fornCelular').value = fornecedor.celular || '';
        document.getElementById('fornEmail').value = fornecedor.email || '';
        document.getElementById('fornEmailSecundario').value = fornecedor.email_secundario || '';

        document.getElementById('fornInscricaoEstadual').value = fornecedor.inscricao_estadual || '';
        document.getElementById('fornInscricaoMunicipal').value = fornecedor.inscricao_municipal || '';
        document.getElementById('fornInscricaoSuframa').value = fornecedor.inscricao_suframa || '';
        document.getElementById('fornIndIcms').value = fornecedor.ind_icms || 'Contribuinte do ICMS';
        document.getElementById('fornEnquadramentoCfop').value = fornecedor.enquadramento_cfop || '';

        document.getElementById('fornRntrc').value = fornecedor.rntrc || '';
        document.getElementById('fornRntrcData').value = fornecedor.rntrc_data_inscricao || '';
        document.getElementById('fornTaf').value = fornecedor.taf || '';
        document.getElementById('fornRegistroEstadual').value = fornecedor.registro_estadual || '';
        document.getElementById('fornPisNit').value = fornecedor.pis_nit || '';
        document.getElementById('fornNumeroInss').value = fornecedor.numero_inss || '';

        document.getElementById('fornChavePix').value = fornecedor.chave_pix || '';
        document.getElementById('fornRepresentanteLegal').value = fornecedor.representante_legal || '';
        document.getElementById('fornBancoCodigo').value = fornecedor.banco_codigo || '';
        document.getElementById('fornBancoNome').value = fornecedor.banco_nome || '';
        document.getElementById('fornBancoTipoConta').value = fornecedor.banco_tipo_conta || 'Conta Corrente';
        document.getElementById('fornBancoAgencia').value = fornecedor.banco_agencia || '';
        document.getElementById('fornBancoConta').value = fornecedor.banco_conta || '';
        document.getElementById('fornBancoTitular').value = fornecedor.banco_titular || '';
        document.getElementById('fornObservacoes').value = fornecedor.observacoes || '';
    } else {
        titulo.innerHTML = '<i class="fas fa-address-book" style="color: #38bdf8;"></i> Novo Cliente / Fornecedor';
        document.getElementById('fornTipoPessoa').value = 'Jurídica';
        document.getElementById('fornStatus').value = 'Ativo';
        document.getElementById('fornIndIcms').value = 'Contribuinte do ICMS';
        document.getElementById('fornBancoTipoConta').value = 'Conta Corrente';
        checkboxes.forEach(cb => { cb.checked = (cb.value === 'Fornecedor'); });
    }

    window.atualizarVisibilidadeRntrc();
    modal.classList.add('aberto');
};

window.fecharModalFornecedor = function () {
    window.fecharMenuBancos();
    document.getElementById('modalFornecedor')?.classList.remove('aberto');
};

window.editarFornecedor = function (id) {
    const forn = __listaFornecedores.find(f => Number(f.id) === Number(id));
    if (forn) window.abrirModalFornecedor(forn);
};

window.salvarFornecedor = async function (event) {
    event.preventDefault();
    const client = getSupabaseFornecedores();
    if (!client) {
        notificarForn('Erro: conexão com o Supabase não disponível.', 'error');
        return;
    }

    const razao = document.getElementById('fornRazaoSocial').value.trim();
    if (!razao) {
        window.irParaEtapaFornecedor(1);
        notificarForn('Informe a Razão Social ou Nome Completo.', 'error');
        return;
    }

    const modalidadesMarcadas = Array.from(document.querySelectorAll('input[name="fornModalidade"]:checked')).map(el => el.value);
    if (modalidadesMarcadas.length === 0) {
        window.irParaEtapaFornecedor(1);
        notificarForn('Selecione pelo menos uma modalidade (Fornecedor, Cliente, etc.).', 'error');
        return;
    }

    const cpfCnpj = document.getElementById('fornCpfCnpj').value.trim();
    const checkDoc = validarDocumentoCpfCnpj(cpfCnpj);
    if (!checkDoc.valido) {
        window.irParaEtapaFornecedor(1);
        notificarForn(`${checkDoc.tipo} inválido. Verifique os dígitos informados.`, 'error');
        document.getElementById('fornCpfCnpj')?.focus();
        return;
    }

    const id = document.getElementById('fornId').value;
    if (cpfCnpj) {
        const duplicado = await window.verificarDuplicidadeCpfCnpj();
        if (duplicado) {
            window.irParaEtapaFornecedor(1);
            notificarForn('Cadastro bloqueado: este CPF/CNPJ já existe na base unificada.', 'error');
            return;
        }
    }

    const btn = document.getElementById('btnSalvarFornecedor');

    const bancoCodigo = document.getElementById('fornBancoCodigo').value.trim() || null;
    const bancoNome = document.getElementById('fornBancoNome').value.trim() || null;
    const bancoTipoConta = document.getElementById('fornBancoTipoConta').value || 'Conta Corrente';
    const bancoAgencia = document.getElementById('fornBancoAgencia').value.trim() || null;
    const bancoConta = document.getElementById('fornBancoConta').value.trim() || null;
    const bancoTitular = document.getElementById('fornBancoTitular').value.trim() || null;

    const resumoBanco = [
        bancoCodigo ? `Cód ${bancoCodigo}` : '',
        bancoNome || '',
        bancoAgencia ? `Ag ${bancoAgencia}` : '',
        bancoConta ? `Cc ${bancoConta}` : ''
    ].filter(Boolean).join(' | ') || null;

    const payload = {
        tipo_pessoa: document.getElementById('fornTipoPessoa').value,
        razao_social: razao,
        nome_fantasia: document.getElementById('fornNomeFantasia').value.trim() || null,
        cpf_cnpj: cpfCnpj || null,
        modalidades: modalidadesMarcadas,
        categoria: document.getElementById('fornCategoria').value,
        status: document.getElementById('fornStatus').value,

        cep: document.getElementById('fornCep').value.trim() || null,
        endereco: document.getElementById('fornEndereco').value.trim() || null,
        numero: document.getElementById('fornNumero').value.trim() || null,
        bairro: document.getElementById('fornBairro').value.trim() || null,
        cidade_uf: document.getElementById('fornCidadeUf').value.trim() || null,
        complemento: document.getElementById('fornComplemento').value.trim() || null,

        contato_nome: document.getElementById('fornContatoNome').value.trim() || null,
        telefone: document.getElementById('fornTelefone').value.trim() || null,
        celular: document.getElementById('fornCelular').value.trim() || null,
        email: document.getElementById('fornEmail').value.trim() || null,
        email_secundario: document.getElementById('fornEmailSecundario').value.trim() || null,

        inscricao_estadual: document.getElementById('fornInscricaoEstadual').value.trim() || null,
        inscricao_municipal: document.getElementById('fornInscricaoMunicipal').value.trim() || null,
        inscricao_suframa: document.getElementById('fornInscricaoSuframa').value.trim() || null,
        ind_icms: document.getElementById('fornIndIcms').value || null,
        enquadramento_cfop: document.getElementById('fornEnquadramentoCfop').value.trim() || null,

        rntrc: document.getElementById('fornRntrc').value.trim() || null,
        rntrc_data_inscricao: document.getElementById('fornRntrcData').value || null,
        taf: document.getElementById('fornTaf').value.trim() || null,
        registro_estadual: document.getElementById('fornRegistroEstadual').value.trim() || null,
        pis_nit: document.getElementById('fornPisNit').value.trim() || null,
        numero_inss: document.getElementById('fornNumeroInss').value.trim() || null,

        chave_pix: document.getElementById('fornChavePix').value.trim() || null,
        representante_legal: document.getElementById('fornRepresentanteLegal').value.trim() || null,
        banco_codigo: bancoCodigo,
        banco_nome: bancoNome,
        banco_tipo_conta: bancoTipoConta,
        banco_agencia: bancoAgencia,
        banco_conta: bancoConta,
        banco_titular: bancoTitular,
        dados_bancarios: resumoBanco,
        observacoes: document.getElementById('fornObservacoes').value.trim() || null,
        updated_at: new Date().toISOString()
    };

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Salvando...';
    }

    try {
        if (id) {
            const { error } = await client
                .from('suprimentos_fornecedores')
                .update(payload)
                .eq('id', id);
            if (error) throw error;
            notificarForn('Cadastro atualizado com sucesso!', 'success');
        } else {
            payload.filial_id = (typeof currentUser !== 'undefined' && currentUser && currentUser.filial_id) ? currentUser.filial_id : null;
            payload.criado_por = (typeof currentUser !== 'undefined' && currentUser && currentUser.username) ? currentUser.username : 'Sistema';

            const { error } = await client
                .from('suprimentos_fornecedores')
                .insert([payload]);
            if (error) throw error;
            notificarForn('Cadastro realizado na base unificada!', 'success');
        }

        window.fecharModalFornecedor();
        await carregarKPIsFornecedoresBanco();
        if (__modoExibicaoForn !== 'aguardando') {
            await executarConsultaFornecedores(__paginaAtualForn);
        }
    } catch (err) {
        console.error('[Clientes/Fornecedores] Erro ao salvar:', err);
        notificarForn('Erro ao salvar: ' + err.message, 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-save"></i> Salvar';
        }
    }
};

window.alternarStatusFornecedor = async function (id) {
    const forn = __listaFornecedores.find(f => Number(f.id) === Number(id));
    if (!forn) return;

    const novoStatus = forn.status === 'Ativo' ? 'Inativo' : 'Ativo';
    const client = getSupabaseFornecedores();
    if (!client) return;

    try {
        const { error } = await client
            .from('suprimentos_fornecedores')
            .update({ status: novoStatus, updated_at: new Date().toISOString() })
            .eq('id', id);

        if (error) throw error;

        notificarForn(`Cadastro marcado como ${novoStatus}.`, 'success');
        await executarConsultaFornecedores(__paginaAtualForn);
    } catch (err) {
        console.error('[Clientes/Fornecedores] Erro ao alterar status:', err);
        notificarForn('Erro ao alterar status: ' + err.message, 'error');
    }
};

window.excluirFornecedor = async function (id) {
    if (!usuarioPodeExcluirFornecedor()) {
        notificarForn('Apenas administradores podem excluir cadastros definitivamente. Use a opção Inativar.', 'error');
        return;
    }

    const forn = __listaFornecedores.find(f => Number(f.id) === Number(id));
    if (!forn) return;

    const client = getSupabaseFornecedores();
    if (!client) return;

    // Verifica se há vínculo em Ordens de Compra antes de permitir exclusão
    try {
        const { count, error: errCheck } = await client
            .from('suprimentos_ordens_compra')
            .select('id', { count: 'exact', head: true })
            .eq('fornecedor_id', id);

        if (!errCheck && Number(count || 0) > 0) {
            if (typeof Swal !== 'undefined') {
                await Swal.fire({
                    title: 'Exclusão bloqueada',
                    text: `Este cadastro possui ${count} Ordem(ns) de Compra vinculada(s). Para preservar o histórico fiscal e financeiro, apenas inative o cadastro.`,
                    icon: 'warning',
                    confirmButtonColor: '#0284c7',
                    background: '#0f172a',
                    color: '#f8fafc'
                });
            } else {
                notificarForn(`Exclusão bloqueada: existem ${count} OC(s) vinculadas. Apenas inative o cadastro.`, 'error');
            }
            return;
        }
    } catch (e) {
        console.warn('[Excluir Fornecedor] Verificação de vínculo OC ignorada:', e);
    }

    let confirmado = false;
    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            title: 'Excluir definitivamente?',
            text: `Deseja remover "${forn.razao_social}" de todas as filiais? Para preservar o histórico, prefira apenas inativar o cadastro.`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#e11d48',
            cancelButtonColor: '#334155',
            confirmButtonText: 'Sim, excluir',
            cancelButtonText: 'Cancelar',
            background: '#0f172a',
            color: '#f8fafc'
        });
        confirmado = res.isConfirmed;
    } else {
        confirmado = confirm(`Deseja realmente excluir "${forn.razao_social}" de todas as filiais?`);
    }

    if (!confirmado) return;

    try {
        const { error } = await client
            .from('suprimentos_fornecedores')
            .delete()
            .eq('id', id);

        if (error) throw error;

        notificarForn('Cadastro excluído com sucesso.', 'success');
        await carregarKPIsFornecedoresBanco();
        await executarConsultaFornecedores(__paginaAtualForn);
    } catch (err) {
        console.error('[Clientes/Fornecedores] Erro ao excluir:', err);
        notificarForn('Erro ao excluir: ' + err.message, 'error');
    }
};