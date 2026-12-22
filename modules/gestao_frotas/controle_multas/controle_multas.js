// ==================== modules/gestao_frotas/controle_multas/controle_multas.js ====================
(function () {
    'use strict';

    const state = {
        multas: [],
        filtradas: [],
        filiais: [],
        mapaFiliais: {},
        veiculos: [],
        motoristas: [],
        abaAtiva: 'todas',
        loteImportacao: [],
        pdfTempUnico: null
    };

    const STATUS_TRATATIVA_CFG = {
        PENDENTE:             { label: 'Pendente',             cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
        EM_ANALISE:           { label: 'Em Análise',           cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
        AGUARDANDO_INDICACAO: { label: 'Aguard. Tráfego',      cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
        EM_RECURSO:           { label: 'Em Recurso',           cls: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
        AGUARDANDO_PAGAMENTO: { label: 'Aguard. Pagamento',    cls: 'bg-orange-500/20 text-orange-300 border-orange-500/40' },
        PAGA:                 { label: 'Paga / Encerrada',     cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
        CANCELADA_DEFERIDA:   { label: 'Cancelada / Deferida', cls: 'bg-slate-600/30 text-slate-300 border-slate-500/40' },
        DESCONSIDERADA_PESO:  { label: 'Excesso de Peso',      cls: 'bg-purple-500/20 text-purple-300 border-purple-500/40' }
    };

    const STATUS_COBRANCA_CFG = {
        NAO_COBRADO:       { label: 'Não Cobrado',       cls: 'text-rose-400' },
        TERMO_ENVIADO:     { label: 'Termo Enviado',     cls: 'text-amber-400' },
        EM_DESCONTO_FOLHA: { label: 'Em Desconto Folha', cls: 'text-sky-400' },
        QUITADO:           { label: 'Quitado',           cls: 'text-emerald-400' },
        ISENTO_EMPRESA:    { label: 'Custo Empresa',     cls: 'text-slate-400' }
    };

    const getP = () => window.MultasParser;
    const getSb = () => window.supabaseClient || null;
    const getFilialUsuario = () => {
        const fid = window.currentUser?.filial_id;
        return (fid && fid !== 'CENTRAL') ? parseInt(fid, 10) : null;
    };
    const getUsuarioNome = () => window.currentUser?.nome || window.currentUser?.username || 'Sistema';
    const isPeso = (m) => Boolean(m?.eh_excesso_peso || m?.status_tratativa === 'DESCONSIDERADA_PESO');
    const isStatusAberto = (m) => !isPeso(m) && m.status_tratativa !== 'PAGA' && m.status_tratativa !== 'CANCELADA_DEFERIDA';
    const isAguardandoGestor = (m) => isStatusAberto(m) && Boolean(m.condutor_nome) && !m.aprovado_gestor_por;

    function setVal(id, val) { const el = document.getElementById(id); if (el) el.value = val ?? ''; }
    function getVal(id) { const el = document.getElementById(id); return el ? el.value.trim() : ''; }

    function normalizarTexto(s) {
        return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').toLowerCase().trim();
    }

    function diasAte(isoDate) {
        if (!isoDate) return null;
        const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
        const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return null;
        return Math.round((new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - hoje) / 86400000);
    }

    function getMenorPrazoDias(m) {
        if (!isStatusAberto(m)) return null;
        const arr = [m.data_vencimento, m.data_limite_recurso, m.data_limite_indicacao].map(diasAte).filter(d => d !== null);
        return arr.length ? Math.min(...arr) : null;
    }

    function notificar(titulo, texto, icone = 'success') {
        if (window.Swal) window.Swal.fire({ title: titulo, text: texto, icon: icone, background: '#0f172a', color: '#f8fafc' });
        else alert(`${titulo}: ${texto}`);
    }

    function encontrarColaboradorRH(nome, cpf = '') {
        const lista = state.motoristas || [];
        const cpfLimpo = String(cpf || '').replace(/\D/g, '');
        if (cpfLimpo.length === 11) {
            const porCpf = lista.find(c => String(c.cpf || '').replace(/\D/g, '') === cpfLimpo);
            if (porCpf) return porCpf;
        }
        const alvo = normalizarTexto(nome);
        if (!alvo) return null;
        const exato = lista.find(c => normalizarTexto(c.nome) === alvo);
        if (exato) return exato;
        if (alvo.length >= 6) {
            return lista.find(c => normalizarTexto(c.nome).includes(alvo) || alvo.includes(normalizarTexto(c.nome))) || null;
        }
        return null;
    }

    function conectarNomePdfComRH(dados) {
        if (!dados || dados.eh_excesso_peso || !dados.condutor_nome) return dados;
        const colab = encontrarColaboradorRH(dados.condutor_nome, dados.condutor_doc);
        if (colab) {
            dados.colaborador_id = colab.id;
            dados.condutor_nome = colab.nome;
            dados.condutor_doc = colab.cpf || dados.condutor_doc || null;
            dados.condutor_rg = colab.rg || dados.condutor_rg || null;
            dados.condutor_cnh = colab.cnh_numero || dados.condutor_cnh || null;
            dados.condutor_identificado = true;
            dados.origem_identificacao = 'PDF_RH';
            dados.status_tratativa = 'EM_ANALISE';
        }
        return dados;
    }

    function filtrarListaMotoristas(termo, limite = 60) {
        const t = normalizarTexto(termo);
        return (state.motoristas || [])
            .filter(c => !t || normalizarTexto(`${c.nome || ''} ${c.cpf || ''} ${c.funcao || ''}`).includes(t))
            .slice(0, limite);
    }

    if (!window.__multasKeyBound) {
        window.__multasKeyBound = true;
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') { fecharModalMulta(); fecharModalImportacao(); }
        });
        document.addEventListener('click', (e) => {
            const dd = document.getElementById('dropdownCondutorForm');
            const inp = document.getElementById('fCondutorNome');
            if (dd && inp && !dd.contains(e.target) && e.target !== inp) dd.classList.add('hidden');
        });
    }

    // ==================== STORAGE PDF ====================
    async function enviarPdfMulta(file, numeroAit) {
        if (!file || !numeroAit) return { url: null, nome: file?.name || null };
        const chave = `multa_${String(numeroAit).toUpperCase().replace(/[^A-Z0-9_-]/g, '')}`;
        const sb = getSb();
        if (sb?.storage) {
            try {
                const path = `${chave}_${Date.now()}.pdf`;
                const { error } = await sb.storage.from('frotas-multas').upload(path, file, { contentType: 'application/pdf', upsert: true });
                if (!error) {
                    const { data: pub } = sb.storage.from('frotas-multas').getPublicUrl(path);
                    if (pub?.publicUrl) return { url: pub.publicUrl, nome: file.name };
                }
            } catch (e) { console.warn('[Multas] Fallback IndexedDB:', e.message); }
        }
        if (typeof window.salvarPDF === 'function') {
            try { await window.salvarPDF(chave, file); return { url: `idb://${chave}`, nome: file.name }; } catch {}
        }
        return { url: null, nome: file.name };
    }

    async function abrirPdfUrl(url) {
        if (!url) return notificar('Sem PDF', 'Esta multa não possui PDF anexado.', 'info');
        if (url.startsWith('idb://') && typeof window.obterPDF === 'function') {
            const reg = await window.obterPDF(url.replace('idb://', ''));
            if (!reg?.blob) return notificar('PDF não encontrado', 'Arquivo local indisponível.', 'warning');
            return window.open(URL.createObjectURL(reg.blob), '_blank');
        }
        window.open(url, '_blank');
    }

    // ==================== CARREGAMENTO (FILIAIS, FROTA, COLABORADORES DO RH) ====================
    async function carregarApoio() {
        const sb = getSb();
        const P = getP();
        if (!sb || !P) return;
        const filialUser = getFilialUsuario();

        try {
            const { data: filiais } = await sb.from('filiais').select('id, nome').order('nome');
            state.filiais = filiais || [];
            state.mapaFiliais = {};
            state.filiais.forEach(f => { state.mapaFiliais[f.id] = f.nome; });

            ['multasFiltroFilial', 'fFilialId', 'multasImportFilialPadrao'].forEach(id => {
                const sel = document.getElementById(id);
                if (!sel) return;
                const firstOpt = sel.options[0] ? sel.options[0].outerHTML : '<option value="">Todas</option>';
                sel.innerHTML = firstOpt + state.filiais.map(f => `<option value="${f.id}">${P.escHtml(f.nome)}</option>`).join('');
                if (filialUser && id !== 'multasFiltroFilial') sel.value = String(filialUser);
            });

            const { data: veics } = await sb.from('frotas_documentos')
                .select('id, placa, tipo_veiculo, filial_id, marca_modelo, data_entrada, data_fim, ultimo_dia_trabalho, ativo, status_situacao');
            state.veiculos = veics || [];

            let colabs = [];
            try {
                if (typeof window.db !== 'undefined' && typeof window.db.getColaboradores === 'function') {
                    colabs = (await window.db.getColaboradores()) || [];
                }
            } catch (eDb) { console.warn('[Multas] Fallback colaboradores direto:', eDb); }

            if (!colabs.length) {
                let qColab = sb.from('colaboradores').select('*').order('nome', { ascending: true });
                if (filialUser) qColab = qColab.eq('filial_id', filialUser);
                const { data } = await qColab;
                colabs = data || [];
            }

            state.motoristas = colabs.sort((a, b) => {
                const aAtivo = (a.status !== 'Inativo' && a.status !== 'Desligado') ? 0 : 1;
                const bAtivo = (b.status !== 'Inativo' && b.status !== 'Desligado') ? 0 : 1;
                if (aAtivo !== bAtivo) return aAtivo - bAtivo;
                return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
            });
        } catch (err) {
            console.warn('[Multas] Aviso ao carregar tabelas de apoio:', err);
        }
    }

    async function carregarDados(forcarToast = false) {
        const sb = getSb();
        const P = getP();
        const tbody = document.getElementById('multasTabelaBody');
        if (!sb || !P) return;

        if (tbody) tbody.innerHTML = `<tr><td colspan="9" class="p-8 text-center text-slate-400"><i class="fas fa-spinner fa-spin mr-2"></i> Carregando multas...</td></tr>`;

        try {
            let query = sb.from('frotas_multas').select('*').neq('pertence_operacao', false).order('created_at', { ascending: false });
            const filialUser = getFilialUsuario();
            if (filialUser) query = query.eq('filial_id', filialUser);

            const { data, error } = await query;
            if (error) throw error;
            state.multas = (data || []).filter(m => m.pertence_operacao !== false);
            aplicarFiltros();
            if (forcarToast && window.Swal) {
                window.Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'Multas atualizadas', showConfirmButton: false, timer: 1500, background: '#0f172a', color: '#f8fafc' });
            }
        } catch (err) {
            if (tbody) tbody.innerHTML = `<tr><td colspan="9" class="p-8 text-center text-rose-400">${P.escHtml(err.message)}</td></tr>`;
        }
    }

    // ==================== DROPDOWN PESQUISÁVEL NO FORMULÁRIO ====================
    function filtrarDropdownCondutorForm() {
        const P = getP();
        const dd = document.getElementById('dropdownCondutorForm');
        const inp = document.getElementById('fCondutorNome');
        if (!dd || !inp || !P) return;

        const lista = filtrarListaMotoristas(inp.value, 50);
        if (!lista.length) {
            dd.innerHTML = `<div class="p-3 text-xs text-slate-400">Nenhum colaborador encontrado.</div>`;
        } else {
            dd.innerHTML = lista.map(c => {
                const nomeAttr = P.escHtml(c.nome).replace(/'/g, "\\'");
                const inat = c.status === 'Inativo' || c.status === 'Desligado';
                const badge = inat
                    ? `<span class="ml-1.5 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px]">${P.escHtml(c.status)}</span>`
                    : `<span class="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px]">Ativo</span>`;
                return `
                    <button type="button" onclick="window.MultasCtrl.selecionarCondutorForm('${nomeAttr}')"
                        class="w-full text-left px-3 py-2 hover:bg-slate-800 flex flex-col cursor-pointer transition">
                        <span class="text-xs font-bold text-white">${P.escHtml(c.nome)}${badge}</span>
                        <span class="text-[10px] text-slate-400">${P.escHtml(c.funcao || 'Sem função')}${c.cpf ? ' • CPF: ' + P.escHtml(c.cpf) : ''}</span>
                    </button>`;
            }).join('');
        }
        dd.classList.remove('hidden');
    }

    function selecionarCondutorForm(nome) {
        setVal('fCondutorNome', nome);
        document.getElementById('dropdownCondutorForm')?.classList.add('hidden');
        const c = encontrarColaboradorRH(nome);
        if (!c) return;
        if (c.cpf) setVal('fCondutorDoc', c.cpf);
        if (c.cnh_numero) setVal('fCondutorCnh', c.cnh_numero);
        const chk = document.getElementById('fCondutorIdentificado');
        if (chk) chk.checked = true;
    }

    // ==================== FILTROS, KPIs E ABAS ====================
    function aplicarFiltros() {
        const busca = getVal('multasFiltroBusca').toUpperCase();
        const filial = getVal('multasFiltroFilial');
        const tipo = getVal('multasFiltroTipo');
        const status = getVal('multasFiltroStatus');
        const cobranca = getVal('multasFiltroCobranca');
        const dtIni = getVal('multasFiltroDataInicio');
        const dtFim = getVal('multasFiltroDataFim');
        const ordem = getVal('multasFiltroOrdem') || 'vencimento_asc';

        const base = state.multas.filter(m => {
            if (m.pertence_operacao === false) return false;
            if (filial && String(m.filial_id || '') !== String(filial)) return false;
            if (tipo && m.tipo_notificacao !== tipo) return false;
            if (status && m.status_tratativa !== status) return false;
            if (cobranca && m.status_cobranca !== cobranca) return false;
            if (dtIni && m.data_infracao && m.data_infracao < dtIni) return false;
            if (dtFim && m.data_infracao && m.data_infracao > dtFim) return false;
            if (busca) {
                const alvo = [
                    m.numero_ait, m.placa, m.marca_modelo, m.condutor_nome, m.sugestao_condutor_nome,
                    m.local_infracao, m.nome_municipio, m.codigo_infracao, m.descricao_infracao, m.orgao_autuador, m.numero_renainf
                ].join(' ').toUpperCase();
                if (!alvo.includes(busca)) return false;
            }
            return true;
        });

        atualizarKPIsEBadges(base);

        const lista = base.filter(m => {
            if (state.abaAtiva === 'peso') return isPeso(m);
            if (state.abaAtiva === 'sugestoes') return !isPeso(m) && !m.condutor_nome && Boolean(m.sugestao_condutor_nome);
            if (state.abaAtiva === 'gestor') return isAguardandoGestor(m);
            if (state.abaAtiva === 'pendentes') return isStatusAberto(m);
            if (state.abaAtiva === 'sem_condutor') return isStatusAberto(m) && !m.condutor_identificado && !m.condutor_nome;
            if (state.abaAtiva === 'prazos') { const d = getMenorPrazoDias(m); return d !== null && d <= 7; }
            if (state.abaAtiva === 'cobranca') return !isPeso(m) && (Boolean(m.aprovado_gestor_por) || m.status_cobranca === 'EM_DESCONTO_FOLHA' || m.status_cobranca === 'TERMO_ENVIADO');
            return !isPeso(m);
        });

        lista.sort((a, b) => {
            if (ordem === 'vencimento_asc') return (a.data_vencimento || a.data_limite_indicacao || '9999-12-31').localeCompare(b.data_vencimento || b.data_limite_indicacao || '9999-12-31');
            if (ordem === 'infracao_desc') return (b.data_infracao || '').localeCompare(a.data_infracao || '');
            if (ordem === 'valor_desc') return Number(b.valor_multa || 0) - Number(a.valor_multa || 0);
            return (b.created_at || '').localeCompare(a.created_at || '');
        });

        state.filtradas = lista;
        if (state.abaAtiva === 'relatorios') renderizarRelatorios(base);
        else if (state.abaAtiva === 'gestor') renderizarPainelGestor(lista);
        else renderizarTabela();
    }

    function atualizarKPIsEBadges(base) {
        const P = getP();
        const operacionais = base.filter(m => !isPeso(m));
        const peso = base.filter(m => isPeso(m));
        const pendentes = operacionais.filter(m => isStatusAberto(m));
        const semCondutor = pendentes.filter(m => !m.condutor_identificado && !m.condutor_nome);
        const sugestoes = operacionais.filter(m => !m.condutor_nome && Boolean(m.sugestao_condutor_nome));
        const gestor = operacionais.filter(m => isAguardandoGestor(m));
        const prazosCriticos = pendentes.filter(m => { const d = getMenorPrazoDias(m); return d !== null && d <= 7; });
        const aprovadasDesconto = operacionais.filter(m =>
            Boolean(m.condutor_nome) &&
            Boolean(m.aprovado_gestor_por) &&
            m.responsavel_pagamento === 'MOTORISTA' &&
            m.status_cobranca !== 'QUITADO' &&
            m.status_cobranca !== 'ISENTO_EMPRESA' &&
            m.status_tratativa !== 'CANCELADA_DEFERIDA'
        );
        const cobranca = operacionais.filter(m =>
            Boolean(m.aprovado_gestor_por) ||
            m.status_cobranca === 'EM_DESCONTO_FOLHA' ||
            m.status_cobranca === 'TERMO_ENVIADO'
        );

        const soma = (arr) => arr.reduce((acc, x) => acc + Number(x.valor_multa || 0), 0);
        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

        setTxt('kpiMultasTotalQtd', operacionais.length);
        setTxt('kpiMultasTotalVal', P.fmtMoeda(soma(operacionais)));
        setTxt('kpiMultasTotalRegistros', `${peso.length} excesso de peso (${P.fmtMoeda(soma(peso))})`);

        setTxt('kpiMultasSemCondutorQtd', semCondutor.length);
        setTxt('kpiMultasSemCondutorVal', P.fmtMoeda(soma(semCondutor)));

        setTxt('kpiMultasGestorQtd', gestor.length);
        setTxt('kpiMultasGestorVal', P.fmtMoeda(soma(gestor)));

        setTxt('kpiMultasAprovadasQtd', aprovadasDesconto.length);
        setTxt('kpiMultasValorADescontar', P.fmtMoeda(soma(aprovadasDesconto)));

        setTxt('badgeAbaTodas', operacionais.length);
        setTxt('badgeAbaPendentes', pendentes.length);
        setTxt('badgeAbaSemCondutor', semCondutor.length);
        setTxt('badgeAbaSugestoes', sugestoes.length);
        setTxt('badgeAbaGestor', gestor.length);
        setTxt('badgeAbaPeso', peso.length);
        setTxt('badgeAbaPrazos', prazosCriticos.length);
        setTxt('badgeAbaCobranca', cobranca.length);
    }

    function mudarAba(aba) {
        state.abaAtiva = aba;
        document.querySelectorAll('.multas-aba-btn').forEach(btn => {
            btn.classList.toggle('cm-tab-active', btn.dataset.aba === aba);
        });
        document.getElementById('multasSecaoTabela')?.classList.toggle('hidden', aba === 'relatorios' || aba === 'gestor');
        document.getElementById('multasSecaoGestor')?.classList.toggle('hidden', aba !== 'gestor');
        document.getElementById('multasSecaoRelatorios')?.classList.toggle('hidden', aba !== 'relatorios');
        aplicarFiltros();
    }

    function limparFiltros() {
        ['multasFiltroBusca', 'multasFiltroFilial', 'multasFiltroTipo', 'multasFiltroStatus', 'multasFiltroCobranca', 'multasFiltroDataInicio', 'multasFiltroDataFim']
            .forEach(id => setVal(id, ''));
        aplicarFiltros();
    }

    // ==================== PAINEL APROVAÇÃO GESTOR (AGRUPADO POR CONDUTOR) ====================
    function renderizarPainelGestor(listaAguardando) {
        const container = document.getElementById('multasGestorLista');
        const P = getP();
        if (!container || !P) return;

        if (!listaAguardando.length) {
            container.innerHTML = `
                <div class="cm-card p-10 text-center text-slate-400">
                    <i class="fas fa-check-circle text-3xl text-emerald-500/60 mb-2 block"></i>
                    <div class="text-sm font-bold text-slate-200">Nenhuma multa validada aguardando aprovação do gestor.</div>
                    <p class="text-xs mt-1">Assim que o Controlador de Tráfego validar o condutor, as multas aparecerão agrupadas aqui por motorista.</p>
                </div>`;
            return;
        }

        const grupos = {};
        listaAguardando.forEach(m => {
            const k = m.condutor_nome || 'SEM NOME';
            if (!grupos[k]) grupos[k] = { nome: k, cpf: m.condutor_doc || '', multas: [], total: 0, pontos: 0 };
            grupos[k].multas.push(m);
            grupos[k].total += Number(m.valor_multa || 0);
            grupos[k].pontos += Number(m.pontos || 0);
        });

        const ordenados = Object.values(grupos).sort((a, b) => b.total - a.total);
        container.innerHTML = ordenados.map(g => {
            const nomeArg = P.escHtml(g.nome).replace(/'/g, "\\'");
            const rows = g.multas.map(m => `
                <tr class="hover:bg-slate-800/40">
                    <td class="py-2 px-3 font-bold text-white">${P.escHtml(m.numero_ait)}</td>
                    <td class="py-2 px-3 font-bold text-amber-300">${P.escHtml(m.placa)}</td>
                    <td class="py-2 px-3 text-slate-300">${P.fmtDataBR(m.data_infracao)} ${P.escHtml(m.hora_infracao || '')}</td>
                    <td class="py-2 px-3 text-slate-300">[${P.escHtml(m.codigo_infracao || '-')}] ${P.escHtml((m.descricao_infracao || '-').slice(0, 60))}</td>
                    <td class="py-2 px-3 text-center text-amber-300 font-bold">${m.pontos || 0}</td>
                    <td class="py-2 px-3 text-right font-extrabold text-white">${P.fmtMoeda(m.valor_multa)}</td>
                </tr>`).join('');

            return `
                <div class="cm-card overflow-hidden">
                    <div class="p-4 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <div class="text-base font-extrabold text-white flex items-center gap-2">
                                <i class="fas fa-user-tie text-emerald-400"></i> ${P.escHtml(g.nome)}
                                <span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[11px] font-bold">${g.multas.length} multa(s)</span>
                            </div>
                            <div class="text-xs text-slate-400 mt-0.5">${g.cpf ? 'CPF: ' + P.escHtml(g.cpf) : 'CPF não informado'} • Total Pontos: <b class="text-amber-300">${g.pontos} pts</b></div>
                        </div>
                        <div class="flex items-center gap-3">
                            <div class="text-right">
                                <div class="text-[10px] uppercase text-slate-400 font-bold">Total Valor Cheio</div>
                                <div class="text-xl font-black text-emerald-400">${P.fmtMoeda(g.total)}</div>
                            </div>
                            <button type="button" onclick="window.MultasCtrl.aprovarLoteCondutorGestor('${nomeArg}')" class="cm-btn cm-btn-green">
                                <i class="fas fa-check-double"></i> Aprovar Todas (${g.multas.length}) & Gerar Termo
                            </button>
                        </div>
                    </div>
                    <div class="cm-table-wrap">
                        <table class="w-full text-left border-collapse text-xs">
                            <thead class="bg-slate-900/70 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                                <tr><th class="py-2 px-3">AIT</th><th class="py-2 px-3">Placa</th><th class="py-2 px-3">Data Ocorrido</th><th class="py-2 px-3">Infração</th><th class="py-2 px-3 text-center">Pts</th><th class="py-2 px-3 text-right">Valor Cheio</th></tr>
                            </thead>
                            <tbody class="divide-y divide-slate-800/70">${rows}</tbody>
                        </table>
                    </div>
                </div>`;
        }).join('');
    }

    async function aprovarLoteCondutorGestor(condutorNome) {
        const P = getP();
        const multasCondutor = state.multas.filter(m => isAguardandoGestor(m) && m.condutor_nome === condutorNome);
        if (!multasCondutor.length || !window.Swal) return;

        const totalCheio = multasCondutor.reduce((acc, x) => acc + Number(x.valor_multa || 0), 0);
        const mesPadrao = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
        const aitsResumo = multasCondutor.map(x => x.numero_ait).join(', ');

        const { value: formVal } = await window.Swal.fire({
            title: `Aprovar Lote — ${condutorNome}`,
            width: 540,
            html: `
                <div style="text-align:left; font-size:13px; color:#cbd5e1;">
                    <div style="background:#020617; border:1px solid #334155; border-radius:8px; padding:10px 12px; margin-bottom:12px;">
                        <div>Quantidade: <b style="color:#fff;">${multasCondutor.length} multa(s)</b> (${P.escHtml(aitsResumo)})</div>
                        <div style="margin-top:4px;">Somatório (Valor Cheio): <b style="color:#34d399; font-size:16px;">${P.fmtMoeda(totalCheio)}</b></div>
                    </div>
                    <label style="display:block; margin-bottom:4px; font-weight:bold;">Forma de Desconto (Parcelas) *</label>
                    <input type="number" id="swLoteParcelas" min="1" max="24" value="1" style="width:100%; padding:9px; border-radius:8px; background:#1e293b; color:#fff; border:1px solid #475569; margin-bottom:6px; box-sizing:border-box;">
                    <div id="swLotePreviewParcela" style="font-size:12px; color:#38bdf8; font-weight:bold; margin-bottom:10px;">1x de ${P.fmtMoeda(totalCheio)} (à vista em folha)</div>
                    <label style="display:block; margin-bottom:4px; font-weight:bold;">Mês/Ano de Início do Desconto *</label>
                    <input type="text" id="swLoteMes" value="${P.escHtml(mesPadrao)}" style="width:100%; padding:9px; border-radius:8px; background:#1e293b; color:#fff; border:1px solid #475569; box-sizing:border-box;">
                </div>`,
            showCancelButton: true, confirmButtonText: 'Aprovar Todas e Imprimir Termo', cancelButtonText: 'Cancelar',
            confirmButtonColor: '#059669', background: '#0f172a', color: '#f8fafc',
            didOpen: () => {
                const inp = document.getElementById('swLoteParcelas');
                const prev = document.getElementById('swLotePreviewParcela');
                inp.addEventListener('input', () => {
                    const p = Math.max(1, parseInt(inp.value || '1', 10));
                    prev.textContent = `${p}x de ${P.fmtMoeda(totalCheio / p)} ${p === 1 ? '(à vista em folha)' : '(parcelado em folha)'}`;
                });
            },
            preConfirm: () => {
                const parcelas = parseInt(document.getElementById('swLoteParcelas')?.value || '1', 10);
                const mes = document.getElementById('swLoteMes')?.value.trim();
                if (!parcelas || parcelas < 1) return window.Swal.showValidationMessage('Informe ao menos 1 parcela.');
                return { parcelas, mes };
            }
        });

        if (!formVal) return;

        const ids = multasCondutor.map(m => m.id);
        const payload = {
            parcelas_cobranca: formVal.parcelas, mes_inicio_desconto: formVal.mes,
            responsavel_pagamento: 'MOTORISTA', status_cobranca: 'TERMO_ENVIADO',
            status_tratativa: 'AGUARDANDO_PAGAMENTO', aprovado_gestor_por: getUsuarioNome(),
            aprovado_gestor_em: new Date().toISOString(), atualizado_por: getUsuarioNome()
        };

        const { error } = await getSb().from('frotas_multas').update(payload).in('id', ids);
        if (error) return notificar('Erro ao aprovar lote', error.message, 'error');

        await carregarDados();
        P.imprimirAutorizacaoLoteCondutor(multasCondutor.map(m => ({ ...m, ...payload })), state.mapaFiliais[multasCondutor[0].filial_id] || '');
    }

    // ==================== SUGESTÕES (INDIVIDUAL E EM LOTE) + TRÁFEGO + GESTOR ====================
    async function rebuscarTodasSugestoes() {
        const P = getP();
        const sb = getSb();
        if (!P || !sb) return;

        const alvos = state.multas.filter(m => isStatusAberto(m) && !m.condutor_nome);
        if (!alvos.length) return notificar('Tudo em dia', 'Não há multas sem condutor para rebuscar.', 'info');

        const btn = document.getElementById('btnRebuscarLote');
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Buscando...'; }

        let encontradas = 0;
        for (const m of alvos) {
            const sug = await P.sugerirCondutorPorHistorico(sb, m, state.veiculos, state.motoristas);
            if (sug && (sug.sugestao_condutor_nome || sug.sugestao_detalhe)) {
                const { error } = await sb.from('frotas_multas').update({
                    sugestao_condutor_nome: sug.sugestao_condutor_nome || null,
                    sugestao_colaborador_id: sug.sugestao_colaborador_id || null,
                    sugestao_origem: sug.sugestao_origem || null,
                    sugestao_detalhe: sug.sugestao_detalhe || null,
                    sugestao_cavalo_placa: sug.sugestao_cavalo_placa || null
                }).eq('id', m.id);
                if (!error && sug.sugestao_condutor_nome) encontradas++;
            }
        }

        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-magic"></i> Rebuscar Sugestões'; }
        await carregarDados();
        notificar('Busca concluída', `${encontradas} sugestão(ões) de condutor localizada(s) em ${alvos.length} multa(s) analisada(s).`, encontradas ? 'success' : 'info');
    }

    async function rebuscarSugestao(id) {
        const m = state.multas.find(x => Number(x.id) === Number(id));
        const P = getP();
        if (!m || !P) return;

        const sug = await P.sugerirCondutorPorHistorico(getSb(), m, state.veiculos, state.motoristas);
        if (!sug || (!sug.sugestao_condutor_nome && !sug.sugestao_detalhe)) {
            return notificar('Sem sugestão encontrada', `Nenhum registro encontrado para ${m.placa} em ${P.fmtDataBR(m.data_infracao)}.`, 'info');
        }

        const { error } = await getSb().from('frotas_multas').update({
            sugestao_condutor_nome: sug.sugestao_condutor_nome || null,
            sugestao_colaborador_id: sug.sugestao_colaborador_id || null,
            sugestao_origem: sug.sugestao_origem || null,
            sugestao_detalhe: sug.sugestao_detalhe || null,
            sugestao_cavalo_placa: sug.sugestao_cavalo_placa || null
        }).eq('id', m.id);

        if (error) return notificar('Erro', error.message, 'error');
        await carregarDados();
        notificar('Sugestão atualizada', sug.sugestao_condutor_nome ? `Sugestão: ${sug.sugestao_condutor_nome}` : sug.sugestao_detalhe, 'success');
    }

    async function confirmarSugestaoRapida(id) {
        const m = state.multas.find(x => Number(x.id) === Number(id));
        if (!m || !m.sugestao_condutor_nome) return validarCondutorTrafego(id);

        const colab = encontrarColaboradorRH(m.sugestao_condutor_nome);
        const { error } = await getSb().from('frotas_multas').update({
            colaborador_id: colab?.id || m.sugestao_colaborador_id || null,
            condutor_nome: colab?.nome || m.sugestao_condutor_nome,
            condutor_doc: colab?.cpf || m.condutor_doc || null,
            condutor_rg: colab?.rg || m.condutor_rg || null,
            condutor_cnh: colab?.cnh_numero || m.condutor_cnh || null,
            condutor_identificado: true,
            origem_identificacao: 'AUTOMATICA',
            validado_trafego_por: getUsuarioNome(),
            validado_trafego_em: new Date().toISOString(),
            status_tratativa: 'EM_ANALISE',
            atualizado_por: getUsuarioNome()
        }).eq('id', m.id);

        if (error) return notificar('Erro', error.message, 'error');
        await carregarDados();
        notificar('Sugestão confirmada', `${colab?.nome || m.sugestao_condutor_nome} validado para o AIT ${m.numero_ait}.`, 'success');
    }

    async function validarCondutorTrafego(id) {
        const m = state.multas.find(x => Number(x.id) === Number(id));
        if (!m || !window.Swal) return abrirModalMulta(id);
        const P = getP();
        if (!state.motoristas.length) await carregarApoio();

        const sugestaoBox = m.sugestao_condutor_nome || m.sugestao_detalhe
            ? `<div style="background:#0c4a6e; border:1px solid #38bdf8; border-radius:8px; padding:8px 10px; margin-bottom:12px; font-size:12px; color:#e0f2fe;">
                   <b><i class="fas fa-magic"></i> Sugestão do Sistema:</b> ${P.escHtml(m.sugestao_condutor_nome || 'Sem motorista')}<br>
                   <span style="color:#bae6fd;">${P.escHtml(m.sugestao_detalhe || '')}</span>
               </div>`
            : '';

        const renderOpcoesLista = (termo) => {
            const lista = filtrarListaMotoristas(termo, 80);
            if (!lista.length) return `<div style="padding:10px; color:#94a3b8; font-size:12px; text-align:center;">Nenhum colaborador encontrado.</div>`;
            return lista.map(c => {
                const inat = c.status === 'Inativo' || c.status === 'Desligado';
                const badgeSt = inat
                    ? `<span style="margin-left:6px; font-size:10px; padding:1px 6px; border-radius:4px; background:rgba(244,63,94,0.2); color:#fda4af;">${P.escHtml(c.status)}</span>`
                    : `<span style="margin-left:6px; font-size:10px; padding:1px 6px; border-radius:4px; background:rgba(16,185,129,0.2); color:#6ee7b7;">Ativo</span>`;
                return `<div class="sw-colab-item" data-nome="${P.escHtml(c.nome)}"
                    style="padding:8px 10px; cursor:pointer; border-bottom:1px solid #1e293b; display:flex; flex-direction:column;"
                    onmouseover="this.style.background='#1e293b'" onmouseout="this.style.background='transparent'">
                    <span style="color:#f8fafc; font-weight:700; font-size:12.5px;">${P.escHtml(c.nome)}${badgeSt}</span>
                    <span style="color:#94a3b8; font-size:11px;">${P.escHtml(c.funcao || 'Sem função')}${c.cpf ? ' • CPF: ' + P.escHtml(c.cpf) : ''}</span>
                </div>`;
            }).join('');
        };

        const { value: formVal } = await window.Swal.fire({
            title: `Validação Tráfego — ${m.numero_ait}`,
            width: 580,
            html: `
                <div style="text-align:left; font-size:13px; color:#cbd5e1;">
                    <p style="margin-bottom:8px;">Placa: <b style="color:#fff;">${P.escHtml(m.placa)}</b> | Ocorrido: <b>${P.fmtDataBR(m.data_infracao)} ${P.escHtml(m.hora_infracao || '')}</b></p>
                    ${sugestaoBox}
                    <label style="display:block; margin-bottom:4px; font-weight:bold;">Selecionar Colaborador / Motorista (${state.motoristas.length} no RH) *</label>
                    <input id="swTrafegoNome" autocomplete="off" value="${P.escHtml(m.condutor_nome || m.sugestao_condutor_nome || '')}" placeholder="Digite para filtrar ou clique na lista abaixo..."
                        style="width:100%; padding:9px 11px; border-radius:8px; background:#1e293b; color:#fff; border:1px solid #475569; margin-bottom:6px; box-sizing:border-box;">
                    <div id="swListaColabsBox" style="max-height:190px; overflow-y:auto; background:#020617; border:1px solid #334155; border-radius:8px; margin-bottom:12px;">
                        ${renderOpcoesLista(m.condutor_nome || m.sugestao_condutor_nome || '')}
                    </div>
                    <label style="display:block; margin-bottom:4px; font-weight:bold;">Observação do Controlador de Tráfego</label>
                    <input id="swTrafegoObs" value="${P.escHtml(m.tratativa_notas || '')}" placeholder="Ex: Confirmado via escala/tacógrafo/portaria"
                        style="width:100%; padding:9px 11px; border-radius:8px; background:#1e293b; color:#fff; border:1px solid #475569; box-sizing:border-box;">
                </div>`,
            showCancelButton: true, confirmButtonText: 'Confirmar Condutor', cancelButtonText: 'Cancelar',
            confirmButtonColor: '#0284c7', background: '#0f172a', color: '#f8fafc',
            didOpen: () => {
                const inp = document.getElementById('swTrafegoNome');
                const box = document.getElementById('swListaColabsBox');
                const bindClicks = () => {
                    box.querySelectorAll('.sw-colab-item').forEach(el => {
                        el.addEventListener('click', () => {
                            inp.value = el.getAttribute('data-nome') || '';
                            box.querySelectorAll('.sw-colab-item').forEach(x => x.style.outline = 'none');
                            el.style.outline = '1px solid #38bdf8';
                        });
                    });
                };
                bindClicks();
                inp.addEventListener('input', () => { box.innerHTML = renderOpcoesLista(inp.value); bindClicks(); });
            },
            preConfirm: () => {
                const nome = document.getElementById('swTrafegoNome')?.value.trim();
                const obs = document.getElementById('swTrafegoObs')?.value.trim();
                if (!nome) return window.Swal.showValidationMessage('Selecione ou digite o nome do colaborador.');
                return { nome, obs };
            }
        });

        if (!formVal) return;

        const colab = encontrarColaboradorRH(formVal.nome);
        const { error } = await getSb().from('frotas_multas').update({
            colaborador_id: colab?.id || null,
            condutor_nome: colab?.nome || formVal.nome,
            condutor_doc: colab?.cpf || m.condutor_doc || null,
            condutor_rg: colab?.rg || m.condutor_rg || null,
            condutor_cnh: colab?.cnh_numero || m.condutor_cnh || null,
            condutor_identificado: true,
            origem_identificacao: 'MANUAL_TRAFEGO',
            validado_trafego_por: getUsuarioNome(),
            validado_trafego_em: new Date().toISOString(),
            status_tratativa: 'EM_ANALISE',
            tratativa_notas: formVal.obs || m.tratativa_notas,
            atualizado_por: getUsuarioNome()
        }).eq('id', m.id);

        if (error) return notificar('Erro', error.message, 'error');
        await carregarDados();
        notificar('Condutor validado', `${colab?.nome || formVal.nome} vinculado à multa ${m.numero_ait}.`, 'success');
    }

    async function aprovarDescontoGestor(id) {
        const m = state.multas.find(x => Number(x.id) === Number(id));
        if (!m || !window.Swal) return abrirModalMulta(id);
        const P = getP();

        if (isPeso(m)) return notificar('Excesso de Peso', 'Multas de excesso de peso são registradas apenas para estatística.', 'info');
        if (!m.condutor_nome) return notificar('Condutor não validado', 'Primeiro valide o condutor pelo Controlador de Tráfego.', 'warning');

        const valorCheio = Number(m.valor_multa || 0);
        const mesPadrao = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
        const { value: formVal } = await window.Swal.fire({
            title: `Aprovar Desconto em Folha — ${m.numero_ait}`,
            html: `
                <div style="text-align:left; font-size:13px; color:#cbd5e1;">
                    <p style="margin-bottom:10px;">Condutor: <b style="color:#fff;">${P.escHtml(m.condutor_nome)}</b><br>
                    Valor Cheio a Descontar: <b style="color:#34d399; font-size:15px;">${P.fmtMoeda(valorCheio)}</b></p>
                    <label style="display:block; margin-bottom:4px; font-weight:bold;">Quantidade de Parcelas *</label>
                    <input type="number" id="swGestorParcelas" min="1" max="12" value="${m.parcelas_cobranca || 1}" style="width:100%; padding:9px; border-radius:8px; background:#1e293b; color:#fff; border:1px solid #475569; margin-bottom:6px; box-sizing:border-box;">
                    <div id="swGestorPreviewParcela" style="font-size:12px; color:#38bdf8; font-weight:bold; margin-bottom:10px;">${m.parcelas_cobranca || 1}x de ${P.fmtMoeda(valorCheio / (m.parcelas_cobranca || 1))}</div>
                    <label style="display:block; margin-bottom:4px; font-weight:bold;">Mês/Ano de Início do Desconto *</label>
                    <input type="text" id="swGestorMes" value="${P.escHtml(m.mes_inicio_desconto || mesPadrao)}" style="width:100%; padding:9px; border-radius:8px; background:#1e293b; color:#fff; border:1px solid #475569; box-sizing:border-box;">
                </div>`,
            showCancelButton: true, confirmButtonText: 'Aprovar e Gerar Termo', cancelButtonText: 'Cancelar',
            confirmButtonColor: '#059669', background: '#0f172a', color: '#f8fafc',
            didOpen: () => {
                const inp = document.getElementById('swGestorParcelas');
                const prev = document.getElementById('swGestorPreviewParcela');
                inp.addEventListener('input', () => {
                    const p = Math.max(1, parseInt(inp.value || '1', 10));
                    prev.textContent = `${p}x de ${P.fmtMoeda(valorCheio / p)}`;
                });
            },
            preConfirm: () => {
                const parcelas = parseInt(document.getElementById('swGestorParcelas')?.value || '1', 10);
                const mes = document.getElementById('swGestorMes')?.value.trim();
                if (!parcelas || parcelas < 1) return window.Swal.showValidationMessage('Informe ao menos 1 parcela.');
                return { parcelas, mes };
            }
        });

        if (!formVal) return;

        const payload = {
            parcelas_cobranca: formVal.parcelas, mes_inicio_desconto: formVal.mes,
            responsavel_pagamento: 'MOTORISTA', status_cobranca: 'TERMO_ENVIADO',
            status_tratativa: 'AGUARDANDO_PAGAMENTO', aprovado_gestor_por: getUsuarioNome(),
            aprovado_gestor_em: new Date().toISOString(), atualizado_por: getUsuarioNome()
        };

        const { error } = await getSb().from('frotas_multas').update(payload).eq('id', m.id);
        if (error) return notificar('Erro', error.message, 'error');

        await carregarDados();
        const atualizada = state.multas.find(x => Number(x.id) === Number(m.id)) || { ...m, ...payload };
        P.imprimirAutorizacaoDescontoFolha(atualizada, state.mapaFiliais[atualizada.filial_id] || '');
    }

    // ==================== RENDERIZAÇÃO TABELA E RELATÓRIOS ====================
    function renderizarBadgePrazo(label, isoDate, aberto) {
        if (!isoDate) return '';
        const P = getP();
        const d = diasAte(isoDate);
        let cor = 'text-slate-300', sufixo = '';
        if (aberto && d !== null) {
            if (d < 0) { cor = 'text-rose-400 font-extrabold'; sufixo = ` (${Math.abs(d)}d atraso)`; }
            else if (d <= 7) { cor = 'text-amber-400 font-bold'; sufixo = ` (${d}d)`; }
            else { cor = 'text-emerald-300'; }
        }
        return `<div class="${cor}"><span class="text-slate-500">${label}:</span> ${P.fmtDataBR(isoDate)}${sufixo}</div>`;
    }

    function renderizarTabela() {
        const tbody = document.getElementById('multasTabelaBody');
        const P = getP();
        if (!tbody || !P) return;

        if (!state.filtradas.length) {
            tbody.innerHTML = `<tr><td colspan="9" class="p-12 text-center text-slate-400"><i class="fas fa-inbox text-2xl mb-2 block text-slate-600"></i>Nenhuma multa encontrada nesta visão.</td></tr>`;
            return;
        }

        tbody.innerHTML = state.filtradas.map(m => {
            const st = STATUS_TRATATIVA_CFG[m.status_tratativa] || STATUS_TRATATIVA_CFG.PENDENTE;
            const cob = STATUS_COBRANCA_CFG[m.status_cobranca] || STATUS_COBRANCA_CFG.NAO_COBRADO;
            const aberto = isStatusAberto(m);
            const peso = isPeso(m);

            const badgeTipo = peso
                ? '<span class="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/40 text-[10px] font-bold">EXCESSO DE PESO</span>'
                : (m.tipo_notificacao === 'AUTUACAO'
                    ? '<span class="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 text-[10px] font-bold">AUTUAÇÃO</span>'
                    : '<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold">PENALIDADE</span>');

            let condutorHtml = '';
            if (peso) {
                condutorHtml = `<span class="text-[11px] text-purple-300 font-semibold"><i class="fas fa-weight-hanging mr-1"></i>Apenas estatística</span>`;
            } else if (m.condutor_nome) {
                condutorHtml = `
                    <div class="font-bold text-white">${P.escHtml(m.condutor_nome)}</div>
                    <div class="text-[10px] text-emerald-400"><i class="fas fa-user-check"></i> ${m.origem_identificacao === 'PDF_RH' ? 'Conectado do PDF (RH)' : ('Validado ' + (m.validado_trafego_por ? 'por ' + P.escHtml(m.validado_trafego_por) : ''))}</div>
                    ${m.aprovado_gestor_por ? `<div class="text-[10px] text-sky-300">Aprovado: ${P.escHtml(m.aprovado_gestor_por)}</div>` : ''}`;
            } else if (m.sugestao_condutor_nome) {
                condutorHtml = `
                    <div class="p-2 rounded-lg bg-sky-500/10 border border-sky-500/40 space-y-1">
                        <div class="text-[10px] font-extrabold text-sky-300 uppercase"><i class="fas fa-magic"></i> Sugestão (Validar)</div>
                        <div class="font-bold text-white text-xs">${P.escHtml(m.sugestao_condutor_nome)}</div>
                        <div class="text-[10px] text-slate-300" title="${P.escHtml(m.sugestao_detalhe || '')}">${P.escHtml((m.sugestao_detalhe || '').slice(0, 48))}</div>
                        <div class="flex gap-1 pt-1">
                            <button type="button" onclick="window.MultasCtrl.confirmarSugestaoRapida(${m.id})" class="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"><i class="fas fa-check"></i> Confirmar</button>
                            <button type="button" onclick="window.MultasCtrl.validarCondutorTrafego(${m.id})" class="px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 text-[10px] font-bold cursor-pointer">Alterar</button>
                        </div>
                    </div>`;
            } else {
                condutorHtml = `
                    <div class="space-y-1">
                        <button type="button" onclick="window.MultasCtrl.validarCondutorTrafego(${m.id})" class="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 font-bold text-[11px] cursor-pointer transition"><i class="fas fa-user-plus"></i> Identificar</button>
                        <div><button type="button" onclick="window.MultasCtrl.rebuscarSugestao(${m.id})" class="text-[10px] text-sky-400 hover:text-sky-300 underline cursor-pointer"><i class="fas fa-search"></i> Buscar no histórico</button></div>
                    </div>`;
            }

            const prazosHtml = [
                renderizarBadgePrazo('Notif', m.data_notificacao, false),
                renderizarBadgePrazo('Indic', m.data_limite_indicacao, aberto && !m.indicacao_enviada),
                renderizarBadgePrazo('Recur', m.data_limite_recurso, aberto),
                renderizarBadgePrazo('Venc', m.data_vencimento, aberto)
            ].filter(Boolean).join('') || '<span class="text-slate-500">Sem prazos</span>';

            const parc = Math.max(1, parseInt(m.parcelas_cobranca || 1, 10));
            const parcInfo = m.aprovado_gestor_por
                ? `<div class="text-[10px] text-sky-300 font-bold">${parc}x de ${P.fmtMoeda(Number(m.valor_multa || 0) / parc)}</div>`
                : '';

            return `
                <tr class="hover:bg-slate-800/50 transition">
                    <td class="p-3 align-top">
                        <div class="font-extrabold text-white text-sm">${P.escHtml(m.numero_ait)}</div>
                        <div class="mt-1">${badgeTipo}</div>
                        <div class="text-[10px] text-slate-400 mt-1">${P.escHtml(m.orgao_autuador || '-')}</div>
                    </td>
                    <td class="p-3 align-top">
                        <div class="inline-block px-2 py-0.5 rounded bg-slate-800 border border-slate-600 font-extrabold text-white">${P.escHtml(m.placa)}</div>
                        ${m.sugestao_cavalo_placa && m.sugestao_cavalo_placa !== m.placa ? `<div class="text-[10px] text-sky-400 mt-0.5">Cavalo: ${P.escHtml(m.sugestao_cavalo_placa)}</div>` : ''}
                        <div class="text-[11px] text-slate-300 mt-1">${P.escHtml(m.marca_modelo || '-')}</div>
                        <div class="text-[10px] text-amber-400/90 mt-0.5">${P.escHtml(state.mapaFiliais[m.filial_id] || 'Sem filial')}</div>
                    </td>
                    <td class="p-3 align-top whitespace-nowrap">
                        <div class="font-extrabold text-amber-300 text-xs">${P.fmtDataBR(m.data_infracao)}</div>
                        <div class="text-[11px] text-slate-400 mt-0.5"><i class="far fa-clock mr-1"></i>${P.escHtml(m.hora_infracao || '-')}</div>
                    </td>
                    <td class="p-3 align-top max-w-xs">
                        <div class="font-bold text-slate-100">[${P.escHtml(m.codigo_infracao || '-')}] ${P.escHtml((m.descricao_infracao || '-').slice(0, 75))}</div>
                        <div class="text-[11px] text-slate-400 mt-1">${P.escHtml(m.local_infracao || '')} ${m.nome_municipio ? `(${P.escHtml(m.nome_municipio)}/${P.escHtml(m.uf_infracao || '')})` : ''}</div>
                    </td>
                    <td class="p-3 align-top">${condutorHtml}</td>
                    <td class="p-3 align-top space-y-0.5 whitespace-nowrap">${prazosHtml}</td>
                    <td class="p-3 align-top text-right whitespace-nowrap">
                        <div class="font-extrabold text-white text-sm">${P.fmtMoeda(m.valor_multa)}</div>
                        ${parcInfo}
                        <div class="text-[11px] font-bold mt-0.5 ${cob.cls}">${cob.label}</div>
                    </td>
                    <td class="p-3 align-top text-center">
                        <span class="inline-block px-2.5 py-1 rounded-full border text-[11px] font-bold ${st.cls}">${st.label}</span>
                    </td>
                    <td class="p-3 align-top text-center whitespace-nowrap">
                        <div class="flex items-center justify-center gap-1">
                            ${!peso ? `<button type="button" onclick="window.MultasCtrl.validarCondutorTrafego(${m.id})" title="Validação Tráfego" class="w-8 h-8 rounded-lg bg-sky-500/20 hover:bg-sky-500 text-sky-300 hover:text-white cursor-pointer"><i class="fas fa-user-check"></i></button>
                            <button type="button" onclick="window.MultasCtrl.aprovarDescontoGestor(${m.id})" title="Aprovar Desconto em Folha (Valor Cheio)" class="w-8 h-8 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-white cursor-pointer"><i class="fas fa-hand-holding-usd"></i></button>` : ''}
                            ${!peso && m.condutor_nome ? `<button type="button" onclick="window.MultasCtrl.imprimirTermoPorId(${m.id})" title="Imprimir Termo de Desconto" class="w-8 h-8 rounded-lg bg-indigo-500/20 hover:bg-indigo-500 text-indigo-300 hover:text-white cursor-pointer"><i class="fas fa-print"></i></button>` : ''}
                            <button type="button" onclick="window.MultasCtrl.abrirModalMulta(${m.id})" title="Editar Todos os Campos" class="w-8 h-8 rounded-lg bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-slate-950 cursor-pointer"><i class="fas fa-edit"></i></button>
                            ${m.pdf_url ? `<button type="button" onclick="window.MultasCtrl.abrirPdfPorId(${m.id})" title="Ver PDF" class="w-8 h-8 rounded-lg bg-slate-700 hover:bg-slate-600 text-white cursor-pointer"><i class="fas fa-file-pdf"></i></button>` : ''}
                            <button type="button" onclick="window.MultasCtrl.excluirMulta(${m.id})" title="Excluir" class="w-8 h-8 rounded-lg bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white cursor-pointer"><i class="fas fa-trash"></i></button>
                        </div>
                    </td>
                </tr>`;
        }).join('');
    }

    function renderizarRelatorios(base) {
        const P = getP();
        const operacionais = base.filter(m => !isPeso(m));
        const agrupar = (arr, chaveFn, extraFn) => {
            const mapa = {};
            arr.forEach(m => {
                const k = chaveFn(m);
                if (!mapa[k]) mapa[k] = { chave: k, qtd: 0, total: 0, totalDesc: 0, pts: 0, extra: extraFn ? extraFn(m) : '' };
                mapa[k].qtd++;
                mapa[k].total += Number(m.valor_multa || 0);
                mapa[k].totalDesc += Number(m.valor_com_desconto || m.valor_multa || 0);
                mapa[k].pts += Number(m.pontos || 0);
            });
            return Object.values(mapa).sort((a, b) => b.total - a.total);
        };
        const fill = (id, rows, cols) => { const el = document.getElementById(id); if (el) el.innerHTML = rows.length ? rows.join('') : `<tr><td colspan="${cols}" class="py-4 text-center text-slate-500">Sem dados</td></tr>`; };

        fill('relRankingMotoristas', agrupar(operacionais, m => m.condutor_nome || 'NÃO IDENTIFICADO').map(r => `<tr><td class="py-2 font-bold ${r.chave === 'NÃO IDENTIFICADO' ? 'text-rose-400' : 'text-white'}">${P.escHtml(r.chave)}</td><td class="py-2 text-center">${r.qtd}</td><td class="py-2 text-center text-amber-300 font-bold">${r.pts}</td><td class="py-2 text-right font-bold text-emerald-400">${P.fmtMoeda(r.total)}</td></tr>`), 4);
        fill('relRankingPlacas', agrupar(base, m => m.placa || 'SEM PLACA', m => m.marca_modelo || '').map(r => `<tr><td class="py-2"><b class="text-white">${P.escHtml(r.chave)}</b> <span class="text-slate-400 text-[11px]">${P.escHtml(r.extra)}</span></td><td class="py-2 text-center">${r.qtd}</td><td class="py-2 text-right font-bold text-sky-400">${P.fmtMoeda(r.total)}</td></tr>`), 3);
        fill('relRankingInfracoes', agrupar(base, m => `${m.codigo_infracao || 'S/C'} - ${(m.descricao_infracao || 'Não informada').slice(0, 55)}`).map(r => `<tr><td class="py-2 text-slate-200">${P.escHtml(r.chave)}</td><td class="py-2 text-center">${r.qtd}</td><td class="py-2 text-right font-bold text-rose-400">${P.fmtMoeda(r.total)}</td></tr>`), 3);
        fill('relResumoCobranca', agrupar(base, m => isPeso(m) ? 'EXCESSO_PESO' : (m.status_cobranca || 'NAO_COBRADO')).map(r => {
            const cfg = r.chave === 'EXCESSO_PESO' ? { label: 'Excesso de Peso (Estatística)', cls: 'text-purple-400' } : (STATUS_COBRANCA_CFG[r.chave] || { label: r.chave, cls: 'text-slate-300' });
            return `<tr><td class="py-2 font-bold ${cfg.cls}">${cfg.label}</td><td class="py-2 text-center">${r.qtd}</td><td class="py-2 text-right text-slate-200">${P.fmtMoeda(r.total)}</td><td class="py-2 text-right font-bold text-emerald-400">${P.fmtMoeda(r.totalDesc)}</td></tr>`;
        }), 4);
    }

    // ==================== IMPORTAÇÃO EM LOTE ====================
    function abrirModalImportacao() {
        const m = document.getElementById('modalImportarMultasLote');
        if (!m) return;
        m.classList.remove('hidden'); m.classList.add('flex');
        const dz = document.getElementById('multasDropzone');
        if (dz && !dz.dataset.bound) {
            dz.dataset.bound = '1';
            ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('border-amber-400', 'bg-slate-800'); }));
            ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('border-amber-400', 'bg-slate-800'); }));
            dz.addEventListener('drop', e => {
                const files = Array.from(e.dataTransfer.files || []).filter(f => f.name.toLowerCase().endsWith('.pdf'));
                if (files.length) processarArquivosPDF(files);
            });
        }
    }

    function fecharModalImportacao() {
        const m = document.getElementById('modalImportarMultasLote');
        if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
    }

    async function processarArquivosPDF(fileList) {
        const P = getP();
        const files = Array.from(fileList || []).filter(f => f.name.toLowerCase().endsWith('.pdf'));
        if (!files.length || typeof window.lerTextoPDF !== 'function') return;

        const progBox = document.getElementById('multasImportProgressoBox');
        progBox?.classList.remove('hidden');

        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const pct = Math.round(((i + 1) / files.length) * 100);
            const t = document.getElementById('multasImportProgressoTexto');
            const p = document.getElementById('multasImportProgressoPct');
            const b = document.getElementById('multasImportProgressoBarra');
            if (t) t.textContent = `Analisando ${i + 1}/${files.length}: ${file.name}`;
            if (p) p.textContent = `${pct}%`;
            if (b) b.style.width = `${pct}%`;

            try {
                const texto = await window.lerTextoPDF(file);
                const dados = conectarNomePdfComRH(P.extrairDadosMultaSENATRAN(texto, file.name, state.veiculos, state.mapaFiliais, getFilialUsuario()));
                let situacao = 'NOVO', existente = null;

                if (!dados.numero_ait) situacao = 'ERRO_AIT';
                else if (!dados.pertence_operacao) situacao = 'IGNORADO_OPERACAO';
                else {
                    if (!dados.eh_excesso_peso && !dados.condutor_nome) {
                        const sug = await P.sugerirCondutorPorHistorico(getSb(), dados, state.veiculos, state.motoristas);
                        if (sug) {
                            dados.sugestao_condutor_nome = sug.sugestao_condutor_nome || null;
                            dados.sugestao_colaborador_id = sug.sugestao_colaborador_id || null;
                            dados.sugestao_origem = sug.sugestao_origem || null;
                            dados.sugestao_detalhe = sug.sugestao_detalhe || null;
                            dados.sugestao_cavalo_placa = sug.sugestao_cavalo_placa || null;
                        }
                    }
                    existente = state.multas.find(m => m.numero_ait === dados.numero_ait);
                    situacao = existente ? 'ATUALIZAR' : 'NOVO';
                }

                const idxDup = state.loteImportacao.findIndex(x => x.dados.numero_ait && x.dados.numero_ait === dados.numero_ait);
                const item = { file, dados, situacao, existente };
                if (idxDup >= 0) state.loteImportacao[idxDup] = item;
                else state.loteImportacao.push(item);
            } catch {
                state.loteImportacao.push({ file, dados: { numero_ait: '', placa: '', valor_multa: 0 }, situacao: 'ERRO_LEITURA' });
            }
        }

        const inp = document.getElementById('multasInputPdfsLote');
        if (inp) inp.value = '';
        setTimeout(() => progBox?.classList.add('hidden'), 500);
        renderizarPreviewLote();
    }

    function renderizarPreviewLote() {
        const P = getP();
        const box = document.getElementById('multasImportPreviewBox');
        const tbody = document.getElementById('multasImportPreviewBody');
        const btn = document.getElementById('btnConfirmarImportacaoLote');
        if (!box || !tbody) return;

        if (!state.loteImportacao.length) {
            box.classList.add('hidden');
            if (btn) btn.disabled = true;
            return;
        }

        box.classList.remove('hidden');
        const validos = state.loteImportacao.filter(x => x.situacao === 'NOVO' || x.situacao === 'ATUALIZAR');
        const pesoQtd = validos.filter(x => x.dados.eh_excesso_peso).length;
        const ignorados = state.loteImportacao.filter(x => x.situacao === 'IGNORADO_OPERACAO');
        if (btn) { btn.disabled = validos.length === 0; btn.innerHTML = `<i class="fas fa-save mr-1.5"></i> Importar ${validos.length} Válida(s)`; }

        const resumo = document.getElementById('multasImportResumoContagem');
        if (resumo) resumo.textContent = `${state.loteImportacao.length} lido(s) — ${validos.length} válida(s) (${pesoQtd} excesso de peso) | ${ignorados.length} desconsiderada(s).`;

        tbody.innerHTML = state.loteImportacao.map((item, idx) => {
            const d = item.dados;
            const ignorada = item.situacao === 'IGNORADO_OPERACAO';
            let badgeOp = `<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold text-[10px]">VÁLIDA (${item.situacao})</span>`;
            if (ignorada) badgeOp = `<span class="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold text-[10px]">DESCONSIDERADA</span>`;
            else if (item.situacao.startsWith('ERRO')) badgeOp = `<span class="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold text-[10px]">ERRO</span>`;
            else if (d.eh_excesso_peso) badgeOp = `<span class="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 font-bold text-[10px]">EXCESSO PESO (REGISTRO)</span>`;

            let sugTxt = `<div class="text-[10px] text-slate-400">Sem sugestão</div>`;
            if (ignorada) sugTxt = `<div class="text-[10px] text-rose-400">Não será salva</div>`;
            else if (d.eh_excesso_peso) sugTxt = `<div class="text-[10px] text-purple-300">Estatística (sem cobrança)</div>`;
            else if (d.condutor_nome) sugTxt = `<div class="text-[10px] text-emerald-300 font-bold"><i class="fas fa-user-check"></i> ${P.escHtml(d.condutor_nome)}</div>`;
            else if (d.sugestao_condutor_nome) sugTxt = `<div class="text-[10px] text-sky-300 font-bold"><i class="fas fa-magic"></i> Sug: ${P.escHtml(d.sugestao_condutor_nome)}</div>`;

            return `<tr class="${ignorada ? 'opacity-50' : ''}">
                <td class="p-2.5">${badgeOp}<div class="text-[10px] text-slate-400 mt-0.5">${P.escHtml(d.motivo_operacao || item.situacao)}</div></td>
                <td class="p-2.5"><b class="text-white">${P.escHtml(d.numero_ait || 'Sem AIT')}</b><div class="text-[10px] text-slate-400">${P.escHtml(d.tipo_notificacao || '-')}</div></td>
                <td class="p-2.5"><b class="text-amber-300">${P.escHtml(d.placa || '-')}</b>${sugTxt}</td>
                <td class="p-2.5 text-[11px]">${P.escHtml((d.orgao_autuador || '').slice(0, 26))}</td>
                <td class="p-2.5 text-[11px]">${P.escHtml(d.codigo_infracao || '-')} | ${P.fmtDataBR(d.data_infracao)}</td>
                <td class="p-2.5 text-[11px] whitespace-nowrap">V: ${P.fmtDataBR(d.data_vencimento || d.data_limite_indicacao)}</td>
                <td class="p-2.5 text-right font-bold text-emerald-400">${P.fmtMoeda(d.valor_multa)}</td>
                <td class="p-2.5 text-center"><button type="button" onclick="window.MultasCtrl.removerItemLote(${idx})" class="text-rose-400 cursor-pointer"><i class="fas fa-times-circle"></i></button></td>
            </tr>`;
        }).join('');
    }

    async function salvarLoteImportacao() {
        const sb = getSb();
        const validos = state.loteImportacao.filter(x => (x.situacao === 'NOVO' || x.situacao === 'ATUALIZAR') && x.dados.pertence_operacao);
        const ignoradosQtd = state.loteImportacao.filter(x => x.situacao === 'IGNORADO_OPERACAO').length;
        if (!sb || !validos.length) return;

        const btn = document.getElementById('btnConfirmarImportacaoLote');
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1.5"></i> Salvando...'; }

        const user = getUsuarioNome();
        let ok = 0, erros = 0;

        for (const item of validos) {
            try {
                const pdfInfo = await enviarPdfMulta(item.file, item.dados.numero_ait);
                const payload = { ...item.dados, pertence_operacao: true, pdf_url: pdfInfo.url || item.existente?.pdf_url || null, pdf_nome_arquivo: pdfInfo.nome || item.dados.pdf_nome_arquivo, atualizado_por: user };
                if (item.situacao === 'ATUALIZAR' && item.existente) {
                    payload.condutor_nome = item.existente.condutor_nome || payload.condutor_nome;
                    payload.condutor_doc = item.existente.condutor_doc || payload.condutor_doc;
                    payload.condutor_rg = item.existente.condutor_rg || payload.condutor_rg;
                    payload.condutor_identificado = item.existente.condutor_identificado || payload.condutor_identificado;
                    payload.status_tratativa = item.existente.status_tratativa;
                    payload.status_cobranca = item.existente.status_cobranca;
                    const { error } = await sb.from('frotas_multas').update(payload).eq('id', item.existente.id);
                    if (error) throw error;
                } else {
                    payload.criado_por = user;
                    const { error } = await sb.from('frotas_multas').insert([payload]);
                    if (error) throw error;
                }
                ok++;
            } catch (err) { erros++; console.error('[Multas] Erro lote:', err); }
        }

        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save mr-1.5"></i> Confirmar e Importar Lote'; }
        state.loteImportacao = [];
        renderizarPreviewLote();
        fecharModalImportacao();
        await carregarDados();
        notificar('Importação concluída', `${ok} multa(s) salva(s).${ignoradosQtd ? ` ${ignoradosQtd} fora da operação foram desconsideradas.` : ''}${erros ? ` ${erros} erro(s).` : ''}`, erros ? 'warning' : 'success');
    }

    // ==================== MODAL FORMULÁRIO COMPLETO ====================
    function abrirModalMulta(id = null) {
        const modal = document.getElementById('modalFormMulta');
        const form = document.getElementById('formMulta');
        if (!modal || !form) return;

        form.reset();
        document.getElementById('dropdownCondutorForm')?.classList.add('hidden');
        state.pdfTempUnico = null;
        setVal('multaId', ''); setVal('multaPdfUrl', ''); setVal('multaPdfNome', '');

        const titulo = document.getElementById('modalFormMultaTitulo');
        if (id) {
            const m = state.multas.find(x => Number(x.id) === Number(id));
            if (!m) return;
            if (titulo) titulo.innerHTML = `<i class="fas fa-edit text-amber-400"></i> Editar Multa — ${getP().escHtml(m.numero_ait)}`;
            preencherCamposFormulario(m);
            document.getElementById('btnMultaImprimirTermoModal')?.classList.toggle('hidden', isPeso(m));
            document.getElementById('btnVerPdfNoModal')?.classList.toggle('hidden', !m.pdf_url);
        } else {
            if (titulo) titulo.innerHTML = `<i class="fas fa-plus-circle text-emerald-400"></i> Nova Multa`;
            setVal('fFilialId', getFilialUsuario() || '');
            setVal('fPais', 'Brasil'); setVal('fDescontoPct', '20'); setVal('fParcelas', '1');
            document.getElementById('btnMultaImprimirTermoModal')?.classList.add('hidden');
            document.getElementById('btnVerPdfNoModal')?.classList.add('hidden');
        }
        form.scrollTop = 0;
        modal.classList.remove('hidden'); modal.classList.add('flex');
    }

    function fecharModalMulta() {
        const m = document.getElementById('modalFormMulta');
        document.getElementById('dropdownCondutorForm')?.classList.add('hidden');
        if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
    }

    function preencherCamposFormulario(m) {
        setVal('multaId', m.id); setVal('multaPdfUrl', m.pdf_url); setVal('multaPdfNome', m.pdf_nome_arquivo);
        setVal('fTipoNotificacao', m.tipo_notificacao || 'PENALIDADE'); setVal('fNumeroAit', m.numero_ait);
        setVal('fCodOrgaoAutuador', m.codigo_orgao_autuador); setVal('fFilialId', m.filial_id);
        setVal('fOrgaoAutuador', m.orgao_autuador); setVal('fCodOrgaoCompetente', m.codigo_orgao_competente);
        setVal('fOrgaoCompetente', m.orgao_competente); setVal('fRenainf', m.numero_renainf);
        setVal('fRenainfOriginal', m.numero_renainf_original); setVal('fEquipamento', m.numero_equipamento);
        setVal('fAgente', m.agente_transito); setVal('fDataNotificacao', m.data_notificacao);
        setVal('fDataLimiteRecurso', m.data_limite_recurso); setVal('fDataVencimento', m.data_vencimento);
        setVal('fDataLimiteIndicacao', m.data_limite_indicacao); setVal('fPlaca', m.placa);
        setVal('fMarcaModelo', m.marca_modelo); setVal('fEspecie', m.especie_veiculo);
        setVal('fPais', m.pais_veiculo || 'Brasil'); setVal('fDataInfracao', m.data_infracao);
        setVal('fHoraInfracao', m.hora_infracao); setVal('fLocalInfracao', m.local_infracao);
        setVal('fCodMunicipio', m.codigo_municipio); setVal('fNomeMunicipio', m.nome_municipio);
        setVal('fUfInfracao', m.uf_infracao); setVal('fCodInfracao', m.codigo_infracao);
        setVal('fDesdobramento', m.desdobramento); setVal('fGravidade', m.gravidade || 'GRAVE');
        setVal('fPontos', m.pontos ?? 5); setVal('fMedicao', m.medicao_realizada);
        setVal('fValorConsiderado', m.valor_considerado); setVal('fLimiteReg', m.limite_regulamentado);
        setVal('fDescricaoInfracao', m.descricao_infracao); setVal('fPropNome', m.proprietario_nome);
        setVal('fPropCpfCnpj', m.proprietario_cpf_cnpj); setVal('fPropCnh', m.proprietario_cnh);
        setVal('fPropUf', m.proprietario_uf); setVal('fEmbNome', m.embarcador_nome);
        setVal('fEmbCpfCnpj', m.embarcador_cpf_cnpj); setVal('fCondutorNome', m.condutor_nome);
        setVal('fCondutorCnh', m.condutor_cnh); setVal('fCondutorDoc', m.condutor_doc);
        setVal('fCondutorUf', m.condutor_uf);
        const chk1 = document.getElementById('fCondutorIdentificado'); if (chk1) chk1.checked = Boolean(m.condutor_identificado);
        const chk2 = document.getElementById('fIndicacaoEnviada'); if (chk2) chk2.checked = Boolean(m.indicacao_enviada);
        setVal('fDataIndicacaoEnviada', m.data_indicacao_enviada);
        setVal('fValorMulta', m.valor_multa); setVal('fDescontoPct', m.desconto_percentual ?? 20);
        setVal('fValorComDesconto', m.valor_com_desconto); setVal('fValorPago', m.valor_pago);
        setVal('fDataPagamento', m.data_pagamento); setVal('fStatusTratativa', m.status_tratativa || 'PENDENTE');
        setVal('fResponsavelPagto', m.responsavel_pagamento || 'MOTORISTA');
        setVal('fStatusCobranca', m.status_cobranca || 'NAO_COBRADO');
        setVal('fParcelas', m.parcelas_cobranca ?? 1); setVal('fObsPdf', m.observacoes_pdf);
        setVal('fTratativaNotas', m.tratativa_notas);
    }

    async function salvarMultaForm(event) {
        event.preventDefault();
        const P = getP();
        const sb = getSb();
        if (!sb || !P) return;

        const id = getVal('multaId');
        const numeroAit = getVal('fNumeroAit').toUpperCase();
        const placa = P.normalizarPlaca(getVal('fPlaca'));
        const dataInfracao = getVal('fDataInfracao') || null;
        const checkOp = P.verificarVeiculoNaOperacao(placa, dataInfracao, state.veiculos, state.mapaFiliais, getFilialUsuario());

        if (!checkOp.pertence) return notificar('Multa fora da operação', `${checkOp.motivo}. Apenas multas ocorridas dentro da operação da filial podem ser salvas.`, 'warning');

        const codInf = getVal('fCodInfracao');
        const descInf = getVal('fDescricaoInfracao');
        const ehPeso = P.isInfracaoExcessoPeso(codInf, descInf);
        const condutorNome = ehPeso ? '' : getVal('fCondutorNome');
        const colab = condutorNome ? encontrarColaboradorRH(condutorNome, getVal('fCondutorDoc')) : null;

        let pdfUrl = getVal('multaPdfUrl') || null;
        let pdfNome = getVal('multaPdfNome') || null;
        if (state.pdfTempUnico) {
            const up = await enviarPdfMulta(state.pdfTempUnico, numeroAit);
            if (up.url) pdfUrl = up.url;
            if (up.nome) pdfNome = up.nome;
        }

        const payload = {
            filial_id: checkOp.filial_id || (getVal('fFilialId') ? parseInt(getVal('fFilialId'), 10) : null),
            pertence_operacao: true, motivo_operacao: checkOp.motivo, eh_excesso_peso: ehPeso,
            tipo_notificacao: getVal('fTipoNotificacao') || 'PENALIDADE', numero_ait: numeroAit,
            codigo_orgao_autuador: getVal('fCodOrgaoAutuador') || null, orgao_autuador: getVal('fOrgaoAutuador') || null,
            codigo_orgao_competente: getVal('fCodOrgaoCompetente') || null, orgao_competente: getVal('fOrgaoCompetente') || null,
            numero_renainf: getVal('fRenainf') || null, numero_renainf_original: getVal('fRenainfOriginal') || null,
            numero_equipamento: getVal('fEquipamento') || null, agente_transito: getVal('fAgente') || null,
            data_notificacao: getVal('fDataNotificacao') || null, data_limite_recurso: getVal('fDataLimiteRecurso') || null,
            data_vencimento: getVal('fDataVencimento') || null, data_limite_indicacao: getVal('fDataLimiteIndicacao') || null,
            placa, marca_modelo: getVal('fMarcaModelo') || null, especie_veiculo: getVal('fEspecie') || null,
            pais_veiculo: getVal('fPais') || 'Brasil', data_infracao: dataInfracao, hora_infracao: getVal('fHoraInfracao') || null,
            local_infracao: getVal('fLocalInfracao') || null, codigo_municipio: getVal('fCodMunicipio') || null,
            nome_municipio: getVal('fNomeMunicipio') || null, uf_infracao: getVal('fUfInfracao').toUpperCase() || null,
            codigo_infracao: codInf || null, desdobramento: getVal('fDesdobramento') || null,
            gravidade: getVal('fGravidade') || 'GRAVE', pontos: ehPeso ? 0 : parseInt(getVal('fPontos') || '0', 10),
            medicao_realizada: getVal('fMedicao') || null, valor_considerado: getVal('fValorConsiderado') || null,
            limite_regulamentado: getVal('fLimiteReg') || null, descricao_infracao: descInf || null,
            proprietario_nome: getVal('fPropNome') || null, proprietario_cpf_cnpj: getVal('fPropCpfCnpj') || null,
            proprietario_cnh: getVal('fPropCnh') || null, proprietario_uf: getVal('fPropUf') || null,
            embarcador_nome: getVal('fEmbNome') || null, embarcador_cpf_cnpj: getVal('fEmbCpfCnpj') || null,
            colaborador_id: colab?.id || null, condutor_nome: colab?.nome || condutorNome || null,
            condutor_rg: colab?.rg || null, condutor_cnh: getVal('fCondutorCnh') || colab?.cnh_numero || null,
            condutor_doc: getVal('fCondutorDoc') || colab?.cpf || null, condutor_uf: getVal('fCondutorUf') || null,
            condutor_identificado: ehPeso ? false : Boolean(document.getElementById('fCondutorIdentificado')?.checked || condutorNome),
            indicacao_enviada: ehPeso ? false : Boolean(document.getElementById('fIndicacaoEnviada')?.checked),
            data_indicacao_enviada: ehPeso ? null : (getVal('fDataIndicacaoEnviada') || null),
            valor_multa: parseFloat(getVal('fValorMulta') || '0'), desconto_percentual: parseInt(getVal('fDescontoPct') || '20', 10),
            valor_com_desconto: getVal('fValorComDesconto') ? parseFloat(getVal('fValorComDesconto')) : null,
            valor_pago: getVal('fValorPago') ? parseFloat(getVal('fValorPago')) : null, data_pagamento: getVal('fDataPagamento') || null,
            status_tratativa: ehPeso ? 'DESCONSIDERADA_PESO' : (getVal('fStatusTratativa') || 'PENDENTE'),
            responsavel_pagamento: ehPeso ? 'EMPRESA' : (getVal('fResponsavelPagto') || 'MOTORISTA'),
            status_cobranca: ehPeso ? 'ISENTO_EMPRESA' : (getVal('fStatusCobranca') || 'NAO_COBRADO'),
            parcelas_cobranca: parseInt(getVal('fParcelas') || '1', 10), observacoes_pdf: getVal('fObsPdf') || null,
            tratativa_notas: getVal('fTratativaNotas') || null, pdf_url: pdfUrl, pdf_nome_arquivo: pdfNome, atualizado_por: getUsuarioNome()
        };

        const res = id
            ? await sb.from('frotas_multas').update(payload).eq('id', id)
            : await sb.from('frotas_multas').insert([{ ...payload, criado_por: getUsuarioNome() }]);

        if (res.error) return notificar('Erro ao salvar', res.error.message, 'error');
        fecharModalMulta();
        await carregarDados();
        notificar('Salvo com sucesso', `Multa ${numeroAit} gravada.`, 'success');
    }

    async function excluirMulta(id) {
        const m = state.multas.find(x => Number(x.id) === Number(id));
        if (!m) return;
        const ok = window.Swal
            ? (await window.Swal.fire({ title: `Excluir ${m.numero_ait}?`, icon: 'warning', showCancelButton: true, confirmButtonColor: '#e11d48', background: '#0f172a', color: '#f8fafc' })).isConfirmed
            : confirm(`Excluir ${m.numero_ait}?`);
        if (!ok) return;
        const { error } = await getSb().from('frotas_multas').delete().eq('id', id);
        if (error) return notificar('Erro', error.message, 'error');
        await carregarDados();
    }

    // ==================== EXPORTAÇÕES ====================
    function exportarExcel() {
        const P = getP();
        if (!window.XLSX || !state.filtradas.length) return notificar('Aviso', 'Sem dados para exportar.', 'info');
        const ws = window.XLSX.utils.json_to_sheet(state.filtradas.map(m => ({
            'AIT': m.numero_ait, 'Excesso de Peso': isPeso(m) ? 'SIM' : 'NÃO',
            'Filial': state.mapaFiliais[m.filial_id] || '', 'Placa': m.placa,
            'Data do Ocorrido': P.fmtDataBR(m.data_infracao), 'Hora': m.hora_infracao || '',
            'Sugestão Sistema': m.sugestao_condutor_nome || '',
            'Condutor Validado': m.condutor_nome || 'NÃO IDENTIFICADO', 'CPF': m.condutor_doc || '',
            'Vencimento': P.fmtDataBR(m.data_vencimento), 'Valor Cheio': Number(m.valor_multa || 0),
            'Parcelas': m.parcelas_cobranca || 1,
            'Cobrança': STATUS_COBRANCA_CFG[m.status_cobranca]?.label || '', 'Tratativa': STATUS_TRATATIVA_CFG[m.status_tratativa]?.label || ''
        })));
        const wb = window.XLSX.utils.book_new();
        window.XLSX.utils.book_append_sheet(wb, ws, 'Multas');
        window.XLSX.writeFile(wb, `Controle_Multas_${new Date().toISOString().slice(0, 10)}.xlsx`);
    }

    function exportarRelatorioPDF() {
        const P = getP();
        const jsPDF = window.jspdf?.jsPDF;
        if (!jsPDF || !state.filtradas.length) return notificar('Aviso', 'Sem dados para gerar PDF.', 'info');
        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        doc.setFontSize(13);
        doc.text('SERRANALOG FLORESTAL — CONTROLE DE MULTAS', 14, 14);
        doc.autoTable({
            startY: 20,
            head: [['AIT', 'Placa', 'Data Ocorrido', 'Infração', 'Condutor', 'Vencimento', 'Valor Cheio', 'Tratativa']],
            body: state.filtradas.map(m => [
                m.numero_ait, m.placa, `${P.fmtDataBR(m.data_infracao)} ${m.hora_infracao || ''}`, m.codigo_infracao || '-',
                isPeso(m) ? 'Excesso de Peso' : (m.condutor_nome || (m.sugestao_condutor_nome ? `Sug: ${m.sugestao_condutor_nome}` : 'Pendente')),
                P.fmtDataBR(m.data_vencimento || m.data_limite_indicacao), P.fmtMoeda(m.valor_multa),
                STATUS_TRATATIVA_CFG[m.status_tratativa]?.label || '-'
            ]),
            styles: { fontSize: 8 }
        });
        doc.save(`Relatorio_Multas_${new Date().toISOString().slice(0, 10)}.pdf`);
    }

    // ==================== API PÚBLICA ====================
    window.MultasCtrl = {
        carregarDados, mudarAba, aplicarFiltros, limparFiltros,
        abrirModalImportacao, fecharModalImportacao, processarArquivosPDF, salvarLoteImportacao,
        removerItemLote: (idx) => { state.loteImportacao.splice(idx, 1); renderizarPreviewLote(); },
        limparLoteImportacao: () => { state.loteImportacao = []; renderizarPreviewLote(); },
        abrirModalMulta, fecharModalMulta, salvarMultaForm, excluirMulta,
        filtrarDropdownCondutorForm, selecionarCondutorForm,
        rebuscarTodasSugestoes, rebuscarSugestao, confirmarSugestaoRapida, validarCondutorTrafego,
        aprovarDescontoGestor, aprovarLoteCondutorGestor,
        exportarExcel, exportarRelatorioPDF,
        preencherFormularioComPDF: async (file) => {
            if (!file || typeof window.lerTextoPDF !== 'function') return;
            const texto = await window.lerTextoPDF(file);
            const dados = conectarNomePdfComRH(getP().extrairDadosMultaSENATRAN(texto, file.name, state.veiculos, state.mapaFiliais, getFilialUsuario()));
            state.pdfTempUnico = file;
            preencherCamposFormulario({ ...dados, id: getVal('multaId') || null });
        },
        vincularVeiculoPorPlaca: (placa) => {
            const check = getP().verificarVeiculoNaOperacao(placa, getVal('fDataInfracao'), state.veiculos, state.mapaFiliais, getFilialUsuario());
            if (check.filial_id && !getVal('fFilialId')) setVal('fFilialId', check.filial_id);
            if (check.veiculo?.marca_modelo && !getVal('fMarcaModelo')) setVal('fMarcaModelo', check.veiculo.marca_modelo);
        },
        autoPontosPorGravidade: () => setVal('fPontos', ({ LEVE: 3, MEDIA: 4, GRAVE: 5, GRAVISSIMA: 7 })[getVal('fGravidade')] ?? 4),
        recalcularDesconto: () => setVal('fValorComDesconto', ((parseFloat(getVal('fValorMulta')) || 0) * (1 - (parseFloat(getVal('fDescontoPct')) || 0) / 100)).toFixed(2)),
        abrirPdfPorId: (id) => abrirPdfUrl(state.multas.find(x => Number(x.id) === Number(id))?.pdf_url),
        abrirPdfAtual: () => abrirPdfUrl(getVal('multaPdfUrl')),
        imprimirTermoPorId: (id) => {
            const m = state.multas.find(x => Number(x.id) === Number(id));
            if (m) getP().imprimirAutorizacaoDescontoFolha(m, state.mapaFiliais[m.filial_id] || '');
        },
        imprimirTermoAtual: () => {
            const m = state.multas.find(x => Number(x.id) === Number(getVal('multaId')));
            if (m) getP().imprimirAutorizacaoDescontoFolha(m, state.mapaFiliais[m.filial_id] || '');
        }
    };

    window.initFrotaControleMultas = async function () {
        await carregarApoio();
        await carregarDados();
    };
})();