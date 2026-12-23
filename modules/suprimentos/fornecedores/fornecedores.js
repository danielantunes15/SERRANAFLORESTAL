// ==================== modules/suprimentos/fornecedores/fornecedores.js ====================

let __listaFornecedores = [];
let __paginaAtualForn = 1;
let __totalFiltradosForn = 0;
let __modoExibicaoForn = 'aguardando'; // 'aguardando' | 'busca' | 'recentes'
let __timerBuscaForn = null;
const ITENS_POR_PAGINA_FORN = 50;

let __etapaAtualForn = 1;
const TOTAL_ETAPAS_FORN = 4;

function getSupabaseFornecedores() {
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof db !== 'undefined' && db) {
        if (db.supabase) return db.supabase;
        if (db.client) return db.client;
    }
    return null;
}

function escaparHtmlForn(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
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
        cnpj: '',
        razao_social: '',
        nome_fantasia: '',
        cep: '',
        endereco: '',
        numero: '',
        complemento: '',
        bairro: '',
        cidade_uf: '',
        email: '',
        telefone: ''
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
        if (partesVirgula.length >= 3) {
            resultado.bairro = partesVirgula.slice(2).join(', ');
        }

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
        btnModal.innerHTML = '<i class="fas fa-circle-notch fa-spin mr-1"></i> Lendo PDF...';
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

        notificarForn('Cartão CNPJ importado! Confira os dados nas etapas 1 e 2.', 'success');
    } catch (err) {
        console.error('[Importar Cartão CNPJ] Erro:', err);
        notificarForn(err.message || 'Erro ao ler o PDF do Cartão CNPJ.', 'error');
    } finally {
        if (input) input.value = '';
        if (btnModal) {
            btnModal.disabled = false;
            btnModal.innerHTML = '<i class="fas fa-upload mr-1"></i> Selecionar PDF';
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

// ==================== KPIs REAIS (COUNT NO BANCO) ====================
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

// ==================== ESTADO INICIAL LEVE & PAGINAÇÃO ====================
function garantirBarraPaginacaoFornecedores() {
    let bar = document.getElementById('paginacaoFornecedoresBar');
    if (bar) return bar;

    const tbody = document.getElementById('tabelaFornecedoresBody');
    const cardTabela = tbody?.closest('.overflow-x-auto')?.parentElement;
    if (!cardTabela) return null;

    bar = document.createElement('div');
    bar.id = 'paginacaoFornecedoresBar';
    bar.style.cssText = 'display:none; padding:12px 16px; background:#020617; border-top:1px solid #1e293b; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; font-size:13px; color:#94a3b8;';
    bar.innerHTML = `
        <div id="infoPagForn">Exibindo 0 de 0</div>
        <div style="display:flex; align-items:center; gap:8px;">
            <button type="button" id="btnPagFornAnt" onclick="mudarPaginaFornecedores(-1)" style="padding:6px 12px; background:#1e293b; border:1px solid #334155; border-radius:6px; color:#e2e8f0; cursor:pointer; font-size:12px;">
                <i class="fas fa-chevron-left mr-1"></i> Anterior
            </button>
            <span id="numPagForn" style="font-weight:600; color:#e2e8f0; padding:0 6px;">Página 1</span>
            <button type="button" id="btnPagFornProx" onclick="mudarPaginaFornecedores(1)" style="padding:6px 12px; background:#1e293b; border:1px solid #334155; border-radius:6px; color:#e2e8f0; cursor:pointer; font-size:12px;">
                Próxima <i class="fas fa-chevron-right ml-1"></i>
            </button>
        </div>
    `;
    cardTabela.appendChild(bar);
    return bar;
}

function renderizarEstadoAguardandoBusca() {
    const tbody = document.getElementById('tabelaFornecedoresBody');
    const bar = document.getElementById('paginacaoFornecedoresBar');
    if (bar) bar.style.display = 'none';
    if (!tbody) return;

    __listaFornecedores = [];
    __totalFiltradosForn = 0;

    tbody.innerHTML = `
        <tr>
            <td colspan="8" class="py-12 px-4 text-center">
                <div style="max-width: 480px; margin: 0 auto;">
                    <i class="fas fa-search text-3xl text-sky-400/70 mb-3 block"></i>
                    <div class="text-slate-200 font-semibold text-base">Pesquise ou filtre para visualizar os cadastros</div>
                    <p class="text-slate-400 text-xs mt-1.5 leading-relaxed">
                        Para manter o sistema leve e rápido, os registros são carregados sob demanda.
                        Digite um nome, CNPJ/CPF, código ou cidade acima, ou clique abaixo para ver os mais recentes.
                    </p>
                    <button type="button" onclick="verUltimosFornecedores()" class="mt-4 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-sky-400 border border-slate-700 rounded-lg text-xs font-semibold transition inline-flex items-center gap-2">
                        <i class="fas fa-list"></i> Ver últimos 50 cadastrados
                    </button>
                </div>
            </td>
        </tr>
    `;
}

function atualizarControlesPaginacao() {
    const bar = garantirBarraPaginacaoFornecedores();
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

// ==================== INICIALIZAÇÃO E BUSCA NO BANCO ====================
window.initSuprimentosFornecedores = async function () {
    __modoExibicaoForn = 'aguardando';
    __paginaAtualForn = 1;
    renderizarEstadoAguardandoBusca();
    await carregarKPIsFornecedoresBanco();
};

window.carregarFornecedores = async function () {
    await carregarKPIsFornecedoresBanco();
    if (__modoExibicaoForn === 'aguardando') {
        renderizarEstadoAguardandoBusca();
    } else {
        await executarConsultaFornecedores(__paginaAtualForn);
    }
};

window.verUltimosFornecedores = async function () {
    __modoExibicaoForn = 'recentes';
    await executarConsultaFornecedores(1);
};

window.filtrarFornecedores = function () {
    clearTimeout(__timerBuscaForn);
    __timerBuscaForn = setTimeout(() => {
        const termo = (document.getElementById('filtroFornBusca')?.value || '').trim();
        const modalidade = document.getElementById('filtroFornModalidade')?.value || '';
        const categoria = document.getElementById('filtroFornCategoria')?.value || '';
        const status = document.getElementById('filtroFornStatus')?.value || '';

        const temAlgumFiltro = Boolean(termo || modalidade || categoria || status);
        if (!temAlgumFiltro) {
            __modoExibicaoForn = 'aguardando';
            renderizarEstadoAguardandoBusca();
            return;
        }

        __modoExibicaoForn = 'busca';
        executarConsultaFornecedores(1);
    }, 320);
};

async function executarConsultaFornecedores(pagina = 1) {
    const tbody = document.getElementById('tabelaFornecedoresBody');
    const client = getSupabaseFornecedores();
    if (!client) return;

    __paginaAtualForn = pagina;
    const from = (pagina - 1) * ITENS_POR_PAGINA_FORN;
    const to = from + ITENS_POR_PAGINA_FORN - 1;

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="py-10 text-center text-slate-400">
                    <i class="fas fa-circle-notch fa-spin mr-2"></i> Buscando no banco de dados...
                </td>
            </tr>
        `;
    }

    try {
        const termo = (document.getElementById('filtroFornBusca')?.value || '').trim();
        const modalidade = document.getElementById('filtroFornModalidade')?.value || '';
        const categoria = document.getElementById('filtroFornCategoria')?.value || '';
        const status = document.getElementById('filtroFornStatus')?.value || '';

        let query = client
            .from('suprimentos_fornecedores')
            .select('*', { count: 'exact' });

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

        if (modalidade) {
            query = query.contains('modalidades', [modalidade]);
        }
        if (categoria) {
            query = query.eq('categoria', categoria);
        }
        if (status) {
            query = query.eq('status', status);
        }

        if (__modoExibicaoForn === 'recentes' && !termo) {
            query = query.order('id', { ascending: false });
        } else {
            query = query.order('razao_social', { ascending: true });
        }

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
                    <td colspan="8" class="py-8 text-center text-rose-400">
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
                <td colspan="8" class="py-10 text-center text-slate-500">
                    <i class="fas fa-inbox text-2xl mb-2 block text-slate-600"></i>
                    Nenhum cliente ou fornecedor encontrado para essa busca.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = lista.map(f => {
        let badgeStatus = 'bg-sky-500/15 text-sky-300 border-sky-500/30';
        if (f.status === 'Inativo') badgeStatus = 'bg-slate-700/50 text-slate-300 border-slate-600';
        if (f.status === 'Bloqueado') badgeStatus = 'bg-rose-500/15 text-rose-300 border-rose-500/30';

        const modsHtml = obterModalidadesRegistro(f).map(m => {
            let cor = 'bg-slate-800 text-slate-300 border-slate-700';
            if (m === 'Fornecedor') cor = 'bg-sky-500/10 text-sky-300 border-sky-500/30';
            if (m === 'Cliente') cor = 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30';
            if (m === 'Transportador' || m === 'Proprietário/Arrendatário') cor = 'bg-amber-500/10 text-amber-300 border-amber-500/30';
            if (m === 'Oficina Terceira') cor = 'bg-purple-500/10 text-purple-300 border-purple-500/30';
            return `<span class="inline-block px-2 py-0.5 rounded text-[11px] font-medium border ${cor} mr-1 mb-1">${escaparHtmlForn(m)}</span>`;
        }).join('');

        const subNome = f.nome_fantasia
            ? `<div class="text-xs text-slate-400 mt-0.5">${escaparHtmlForn(f.nome_fantasia)}</div>`
            : '';

        const foneExibir = f.celular || f.telefone || '';
        const contatoLinha1 = f.contato_nome ? escaparHtmlForn(f.contato_nome) : (foneExibir ? escaparHtmlForn(foneExibir) : '<span class="text-slate-500">—</span>');
        const contatoLinha2 = (f.contato_nome && foneExibir) ? `<div class="text-xs text-slate-400 mt-0.5">${escaparHtmlForn(foneExibir)}</div>` : '';
        const codExibir = f.codigo_legado ? f.codigo_legado : f.id;

        return `
            <tr class="hover:bg-slate-800/40 transition">
                <td class="py-3 px-4 font-mono text-xs text-slate-400">#${codExibir}</td>
                <td class="py-3 px-4">
                    <div class="font-semibold text-slate-100">${escaparHtmlForn(f.razao_social)}</div>
                    ${subNome}
                </td>
                <td class="py-3 px-4 font-mono text-xs text-slate-300">
                    ${f.cpf_cnpj ? escaparHtmlForn(f.cpf_cnpj) : '<span class="text-slate-500">—</span>'}
                </td>
                <td class="py-3 px-4">${modsHtml}</td>
                <td class="py-3 px-4">
                    <div>${contatoLinha1}</div>
                    ${contatoLinha2}
                </td>
                <td class="py-3 px-4 text-slate-300">
                    ${f.cidade_uf ? escaparHtmlForn(f.cidade_uf) : '<span class="text-slate-500">—</span>'}
                </td>
                <td class="py-3 px-4 text-center">
                    <span class="px-2.5 py-1 rounded-full text-xs font-semibold border ${badgeStatus}">
                        ${escaparHtmlForn(f.status)}
                    </span>
                </td>
                <td class="py-3 px-4 text-right whitespace-nowrap">
                    <button onclick="editarFornecedor(${f.id})" class="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-sky-400 rounded-lg text-xs font-medium transition mr-1" title="Editar">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button onclick="excluirFornecedor(${f.id})" class="px-2.5 py-1.5 bg-slate-800 hover:bg-rose-900/50 text-rose-400 rounded-lg text-xs font-medium transition" title="Excluir">
                        <i class="fas fa-trash-alt"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

// ==================== MODAL E CRUD ====================
window.abrirModalFornecedor = function (fornecedor = null) {
    const modal = document.getElementById('modalFornecedor');
    const titulo = document.getElementById('modalFornecedorTitulo');
    const form = document.getElementById('formFornecedor');
    if (!modal || !form) return;

    form.reset();
    document.getElementById('fornId').value = '';
    window.irParaEtapaFornecedor(1);

    const checkboxes = document.querySelectorAll('input[name="fornModalidade"]');

    if (fornecedor) {
        const cod = fornecedor.codigo_legado || fornecedor.id;
        titulo.innerHTML = `<i class="fas fa-edit text-sky-400"></i> Editar Cadastro #${cod}`;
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
        titulo.innerHTML = '<i class="fas fa-address-book text-sky-400"></i> Novo Cliente / Fornecedor';
        document.getElementById('fornTipoPessoa').value = 'Jurídica';
        document.getElementById('fornStatus').value = 'Ativo';
        document.getElementById('fornIndIcms').value = 'Contribuinte do ICMS';
        document.getElementById('fornBancoTipoConta').value = 'Conta Corrente';
        checkboxes.forEach(cb => { cb.checked = (cb.value === 'Fornecedor'); });
    }

    modal.classList.add('aberto');
};

window.fecharModalFornecedor = function () {
    const modal = document.getElementById('modalFornecedor');
    if (!modal) return;
    modal.classList.remove('aberto');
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

    const btn = document.getElementById('btnSalvarFornecedor');
    const id = document.getElementById('fornId').value;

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
        cpf_cnpj: document.getElementById('fornCpfCnpj').value.trim() || null,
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
            notificarForn('Cadastro realizado com sucesso!', 'success');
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

window.excluirFornecedor = async function (id) {
    const forn = __listaFornecedores.find(f => Number(f.id) === Number(id));
    if (!forn) return;

    let confirmado = false;
    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            title: 'Excluir cadastro?',
            text: `Deseja remover "${forn.razao_social}"?`,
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
        confirmado = confirm(`Deseja realmente excluir "${forn.razao_social}"?`);
    }

    if (!confirmado) return;

    const client = getSupabaseFornecedores();
    if (!client) return;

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