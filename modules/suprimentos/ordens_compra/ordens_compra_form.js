// ==================== modules/suprimentos/ordens_compra/ordens_compra_form.js ====================
// FORMULÁRIO: Cadastro/Edição/Duplicação, Combobox de Parceiros, Anexos, Itens, Cálculo e Proteção contra Saída Acidental

let __timerBuscaParceiroOc = null;
let __ocFormSujo = false;
let __ocConfirmandoFechamento = false;

function marcarFormularioOcSujo() {
    __ocFormSujo = true;
}

function vincularMonitorAlteracoesFormOc() {
    const form = document.getElementById('formOrdemCompra');
    if (!form || form.dataset.dirtyBound === '1') return;
    form.dataset.dirtyBound = '1';
    form.addEventListener('input', marcarFormularioOcSujo);
    form.addEventListener('change', marcarFormularioOcSujo);
}

// ==================== COMBOBOX DE PARCEIROS (INTEGRAÇÃO FORNECEDORES) ====================
window.atualizarRotuloParceiroOc = function () {
    const tipo = document.getElementById('ocTipo')?.value || '';
    const lbl = document.getElementById('lblOcParceiro');
    if (!lbl) return;
    if (tipo === 'Serviço Prestado') lbl.textContent = 'Cliente (Tomador do Serviço) *';
    else if (tipo === 'Serviço Contratado') lbl.textContent = 'Prestador / Oficina Terceira *';
    else lbl.textContent = 'Fornecedor *';
};

window.buscarParceirosOc = function (termo) {
    clearTimeout(__timerBuscaParceiroOc);
    const menu = document.getElementById('menuParceirosOc');
    if (!menu) return;

    __timerBuscaParceiroOc = setTimeout(async () => {
        const client = getSupabaseOc();
        if (!client) return;

        menu.innerHTML = `<div style="padding:10px; font-size:12px; color:#94a3b8; text-align:center;"><i class="fas fa-circle-notch fa-spin"></i> Buscando parceiros...</div>`;
        menu.classList.add('aberto');

        try {
            const limpo = String(termo || '').replace(/[,()]/g, ' ').trim();
            let q = client
                .from('suprimentos_fornecedores')
                .select('id, razao_social, nome_fantasia, cpf_cnpj, contato_nome, celular, telefone, modalidades, status')
                .neq('status', 'Bloqueado')
                .order('razao_social', { ascending: true })
                .limit(20);

            if (limpo) {
                q = q.or(`razao_social.ilike.%${limpo}%,nome_fantasia.ilike.%${limpo}%,cpf_cnpj.ilike.%${limpo}%`);
            }

            const { data, error } = await q;
            if (error) throw error;

            if (!data || data.length === 0) {
                menu.innerHTML = `<div style="padding:10px; font-size:12px; color:#64748b; text-align:center;">Nenhum parceiro encontrado na base. Você pode digitar o nome manualmente.</div>`;
                return;
            }

            menu.innerHTML = data.map(p => {
                const contato = [p.contato_nome, p.celular || p.telefone].filter(Boolean).join(' - ');
                const payload = encodeURIComponent(JSON.stringify({
                    id: p.id,
                    nome: p.razao_social,
                    doc: p.cpf_cnpj || '',
                    contato
                }));
                return `
                    <button type="button" class="oc-combo-item" onmousedown="selecionarParceiroOc('${payload}')">
                        <div style="font-size:12.5px; font-weight:600; color:#f8fafc;">${escaparHtmlOc(p.razao_social)}</div>
                        <div style="font-size:11px; color:#94a3b8;">
                            ${p.cpf_cnpj ? escaparHtmlOc(p.cpf_cnpj) : 'Sem doc.'}
                            ${p.nome_fantasia ? ' • ' + escaparHtmlOc(p.nome_fantasia) : ''}
                        </div>
                    </button>
                `;
            }).join('');
        } catch (err) {
            menu.innerHTML = `<div style="padding:10px; font-size:12px; color:#fb7185; text-align:center;">Erro ao buscar parceiros.</div>`;
        }
    }, 220);
};

window.selecionarParceiroOc = function (encoded) {
    try {
        const p = JSON.parse(decodeURIComponent(encoded));
        document.getElementById('ocFornecedorId').value = p.id || '';
        document.getElementById('ocParceiroNome').value = p.nome || '';
        document.getElementById('ocParceiroDoc').value = p.doc || '';
        document.getElementById('ocParceiroContato').value = p.contato || '';
        marcarFormularioOcSujo();
    } catch (e) { /* silencioso */ }
    document.getElementById('menuParceirosOc')?.classList.remove('aberto');
};

document.addEventListener('click', function (e) {
    const wrap = document.getElementById('comboParceiroWrap');
    if (wrap && !wrap.contains(e.target)) {
        document.getElementById('menuParceirosOc')?.classList.remove('aberto');
    }
});

// ==================== UPLOAD DE ANEXOS (SUPABASE STORAGE) ====================
async function enviarAnexoOcStorage(file, pasta, numeroOrdem) {
    if (!file) return null;
    const client = getSupabaseOc();
    if (!client || !client.storage) return null;

    const bucket = window.BUCKET_ANEXOS_OC || 'suprimentos';
    const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '');
    const safeNum = String(numeroOrdem || 'OC').replace(/[^a-zA-Z0-9_-]/g, '_');
    const caminho = `ordens_compra/${pasta}/${safeNum}_${Date.now()}.${ext}`;

    const { error } = await client.storage
        .from(bucket)
        .upload(caminho, file, { upsert: true, contentType: file.type || undefined });

    if (error) {
        console.warn(`[Ordens de Compra] Falha ao enviar anexo (${pasta}):`, error.message);
        notificarOc(`Não foi possível enviar o anexo (${pasta}): verifique se o bucket "${bucket}" existe no Storage.`, 'warning');
        return null;
    }

    const { data } = client.storage.from(bucket).getPublicUrl(caminho);
    return data?.publicUrl || null;
}

// ==================== ITENS DINÂMICOS E CÁLCULO ====================
window.adicionarLinhaItemOc = function (item = null, silencioso = false) {
    const tbody = document.getElementById('ocItensBody');
    if (!tbody) return;

    const desc = item?.descricao || '';
    const unid = item?.unidade || 'UN';
    const qtd = item?.quantidade ?? 1;
    const vlr = item?.valor_unitario ?? 0;

    const tr = document.createElement('tr');
    tr.className = 'oc-item-row';
    tr.innerHTML = `
        <td>
            <input type="text" class="oc-input oc-item-desc" required value="${escaparHtmlOc(desc)}" placeholder="Ex: Filtro de óleo / Mão de obra mecânica...">
        </td>
        <td>
            <select class="oc-select oc-item-unid">
                <option value="UN" ${unid === 'UN' ? 'selected' : ''}>UN</option>
                <option value="SV" ${unid === 'SV' ? 'selected' : ''}>SV</option>
                <option value="H" ${unid === 'H' ? 'selected' : ''}>H</option>
                <option value="L" ${unid === 'L' ? 'selected' : ''}>L</option>
                <option value="KG" ${unid === 'KG' ? 'selected' : ''}>KG</option>
                <option value="M" ${unid === 'M' ? 'selected' : ''}>M</option>
                <option value="CX" ${unid === 'CX' ? 'selected' : ''}>CX</option>
                <option value="PAR" ${unid === 'PAR' ? 'selected' : ''}>PAR</option>
                <option value="JG" ${unid === 'JG' ? 'selected' : ''}>JG</option>
            </select>
        </td>
        <td>
            <input type="number" step="0.01" min="0.01" class="oc-input oc-item-qtd" value="${qtd}" oninput="recalcularTotaisOc()">
        </td>
        <td>
            <input type="number" step="0.01" min="0" class="oc-input oc-item-vlr" value="${vlr}" oninput="recalcularTotaisOc()">
        </td>
        <td style="text-align: right; font-weight: 600; color: #e2e8f0; font-variant-numeric: tabular-nums;" class="oc-item-sub">
            R$ 0,00
        </td>
        <td style="text-align: center;">
            <button type="button" onclick="removerLinhaItemOc(this)" class="oc-action-btn rose" style="margin:0; width:28px; height:28px;" title="Remover item">
                <i class="fas fa-times"></i>
            </button>
        </td>
    `;
    tbody.appendChild(tr);
    if (!silencioso) marcarFormularioOcSujo();
    window.atualizarRegimeFinanceiroOc(false);
};

window.removerLinhaItemOc = function (btn) {
    const tbody = document.getElementById('ocItensBody');
    if (!tbody) return;
    if (tbody.querySelectorAll('.oc-item-row').length <= 1) {
        notificarOc('A ordem precisa ter pelo menos 1 item ou serviço.', 'info');
        return;
    }
    btn.closest('tr')?.remove();
    marcarFormularioOcSujo();
    window.recalcularTotaisOc();
};

window.atualizarRegimeFinanceiroOc = function (alterouManual = false) {
    const regime = document.getElementById('ocRegimeFinanceiro')?.value || 'Com Custo';
    const semValor = regime === 'Garantia / Sem Custo' || regime === 'Valor a Definir';
    const hint = document.getElementById('ocRegimeHint');
    const elDesc = document.getElementById('ocDesconto');
    const elFrete = document.getElementById('ocFrete');
    const elPag = document.getElementById('ocFormaPagamento');

    document.querySelectorAll('#ocItensBody .oc-item-vlr').forEach(inp => {
        if (semValor) {
            inp.value = 0;
            inp.disabled = true;
            inp.style.opacity = '0.45';
        } else {
            inp.disabled = false;
            inp.style.opacity = '1';
        }
    });

    [elDesc, elFrete].forEach(el => {
        if (!el) return;
        if (semValor) {
            el.value = 0;
            el.disabled = true;
            el.style.opacity = '0.45';
        } else {
            el.disabled = false;
            el.style.opacity = '1';
        }
    });

    if (hint) {
        if (regime === 'Garantia / Sem Custo') {
            hint.innerHTML = `<i class="fas fa-shield-alt" style="color: #34d399; margin-right: 5px;"></i><strong style="color:#34d399;">Garantia / Sem Custo:</strong> Os valores ficam zerados e a ordem é emitida sem ônus financeiro.`;
        } else if (regime === 'Valor a Definir') {
            hint.innerHTML = `<i class="fas fa-search-dollar" style="color: #fbbf24; margin-right: 5px;"></i><strong style="color:#fbbf24;">Valor a Definir:</strong> Permite aprovar a saída/envio para análise externa. Ao lançar o orçamento depois, o fluxo de assinaturas será reiniciado.`;
        } else {
            hint.innerHTML = `<i class="fas fa-info-circle" style="color: #38bdf8; margin-right: 5px;"></i>Informe os valores unitários dos itens normalmente.`;
        }
    }

    if (alterouManual && elPag) {
        if (regime === 'Garantia / Sem Custo') elPag.value = 'Sem Custo (Garantia / Cortesia)';
        else if (regime === 'Valor a Definir') elPag.value = 'A Definir (Após Orçamento)';
        else if (elPag.value === 'Sem Custo (Garantia / Cortesia)' || elPag.value === 'A Definir (Após Orçamento)') {
            elPag.value = 'Boleto Bancário';
        }
    }

    window.recalcularTotaisOc();
};

window.recalcularTotaisOc = function () {
    const regime = document.getElementById('ocRegimeFinanceiro')?.value || 'Com Custo';
    const elSub = document.getElementById('ocSubtotalExibir');
    const elTot = document.getElementById('ocValorTotalExibir');

    if (regime === 'Garantia / Sem Custo' || regime === 'Valor a Definir') {
        const rotuloItem = regime === 'Garantia / Sem Custo' ? 'Sem custo' : 'A definir';
        document.querySelectorAll('#ocItensBody .oc-item-sub').forEach(td => {
            td.textContent = rotuloItem;
        });
        if (elSub) elSub.value = regime === 'Garantia / Sem Custo' ? 'Sem custo (Garantia)' : 'Aguardando orçamento';
        if (elTot) elTot.textContent = regime === 'Garantia / Sem Custo' ? 'SEM CUSTO' : 'A DEFINIR';
        return { subtotal: 0, desconto: 0, frete: 0, total: 0 };
    }

    let subtotal = 0;
    document.querySelectorAll('#ocItensBody .oc-item-row').forEach(tr => {
        const qtd = parseFloat(tr.querySelector('.oc-item-qtd')?.value || 0);
        const vlr = parseFloat(tr.querySelector('.oc-item-vlr')?.value || 0);
        const sub = Math.max(0, qtd * vlr);
        subtotal += sub;
        const tdSub = tr.querySelector('.oc-item-sub');
        if (tdSub) tdSub.textContent = formatarMoedaOc(sub);
    });

    const desconto = Math.max(0, parseFloat(document.getElementById('ocDesconto')?.value || 0));
    const frete = Math.max(0, parseFloat(document.getElementById('ocFrete')?.value || 0));
    const total = Math.max(0, subtotal - desconto + frete);

    if (elSub) elSub.value = formatarMoedaOc(subtotal);
    if (elTot) elTot.textContent = formatarMoedaOc(total);

    return { subtotal, desconto, frete, total };
};

// ==================== GERADOR DE NÚMERO DA ORDEM ====================
async function gerarProximoNumeroOc() {
    const ano = new Date().getFullYear();
    const client = getSupabaseOc();
    if (!client) return `OC-${ano}-0001`;

    try {
        const { data } = await client
            .from('suprimentos_ordens_compra')
            .select('id')
            .order('id', { ascending: false })
            .limit(1);

        const prox = ((data && data[0] && Number(data[0].id)) || 0) + 1;
        return `OC-${ano}-${String(prox).padStart(4, '0')}`;
    } catch (e) {
        return `OC-${ano}-${String(Date.now()).slice(-4)}`;
    }
}

// ==================== MODAL CADASTRO / EDIÇÃO / DUPLICAÇÃO ====================
window.abrirModalOrdemCompra = async function (ordem = null, modoDuplicar = false) {
    const niveis = typeof window.obterNiveisOc === 'function' ? window.obterNiveisOc() : { criar: true, editar: true, aprovar: true, isAdmin: true };
    const isNova = !ordem || modoDuplicar;

    if (isNova && !niveis.criar) {
        notificarOc('Seu perfil não possui permissão para criar novas Ordens de Compra.', 'error');
        return;
    }
    if (!isNova) {
        if (!niveis.editar) {
            notificarOc('Seu perfil não possui permissão para editar Ordens de Compra.', 'error');
            return;
        }
        if (!niveis.isAdmin && !niveis.aprovar && ['Aguardando Supervisor', 'Aguardando Coordenador', 'Aguardando Aprovação', 'Aguardando Assinatura', 'Aprovada', 'Em Execução', 'Concluída'].includes(ordem.status)) {
            notificarOc('Ordens já assinadas ou em fluxo de aprovação não podem ser editadas diretamente.', 'warning');
            return;
        }
    }

    const modal = document.getElementById('modalOrdemCompra');
    const form = document.getElementById('formOrdemCompra');
    const titulo = document.getElementById('modalOcTitulo');
    const tbody = document.getElementById('ocItensBody');
    if (!modal || !form || !tbody) return;

    vincularMonitorAlteracoesFormOc();
    __ocFormSujo = false;

    form.reset();
    tbody.innerHTML = '';
    document.getElementById('ocId').value = '';
    document.getElementById('ocFornecedorId').value = '';
    document.getElementById('ocAnexoCotacaoUrl').value = '';
    document.getElementById('ocAnexoNfUrl').value = '';
    document.getElementById('menuParceirosOc')?.classList.remove('aberto');

    const elCotStatus = document.getElementById('ocAnexoCotacaoStatus');
    const elNfStatus = document.getElementById('ocAnexoNfStatus');
    if (elCotStatus) elCotStatus.innerHTML = 'Nenhum arquivo';
    if (elNfStatus) elNfStatus.innerHTML = 'Nenhum arquivo';

    const elSolic = document.getElementById('ocSolicitante');
    const btnAssinSolic = document.getElementById('btnSalvarEAssinarOc');
    const usuarioLogado = typeof window.obterNomeSolicitanteLogadoOc === 'function'
        ? window.obterNomeSolicitanteLogadoOc()
        : ((typeof currentUser !== 'undefined' && currentUser) ? (currentUser.nome_completo || currentUser.nome || currentUser.username || '') : '');

    if (ordem && !modoDuplicar) {
        titulo.innerHTML = `<i class="fas fa-edit" style="color: #38bdf8;"></i> Editar ${escaparHtmlOc(ordem.numero_ordem)}`;
        document.getElementById('ocId').value = ordem.id;
        document.getElementById('ocNumero').value = ordem.numero_ordem || '';
        document.getElementById('ocTipo').value = ordem.tipo_ordem || 'Ordem de Compra';
        document.getElementById('ocPrioridade').value = ordem.prioridade || 'Normal';
        document.getElementById('ocStatus').value = ordem.status || 'Rascunho';

        document.getElementById('ocFornecedorId').value = ordem.fornecedor_id || '';
        document.getElementById('ocParceiroNome').value = ordem.parceiro_nome || '';
        document.getElementById('ocParceiroDoc').value = ordem.parceiro_cpf_cnpj || '';
        document.getElementById('ocParceiroContato').value = ordem.parceiro_contato || '';

        if (elSolic) elSolic.value = ordem.solicitante || ordem.criado_por || '';
        document.getElementById('ocDataEmissao').value = (ordem.data_emissao || '').slice(0, 10);
        document.getElementById('ocDataPrevisao').value = (ordem.data_previsao || '').slice(0, 10);

        document.getElementById('ocCentroCusto').value = ordem.centro_custo || '';
        document.getElementById('ocPlaca').value = ordem.placa_equipamento || '';
        document.getElementById('ocNumeroOs').value = ordem.numero_os || '';
        document.getElementById('ocLocalEntrega').value = ordem.local_entrega || '';

        const elRegEdit = document.getElementById('ocRegimeFinanceiro');
        if (elRegEdit) elRegEdit.value = ordem.regime_financeiro || 'Com Custo';
        document.getElementById('ocDesconto').value = ordem.desconto || 0;
        document.getElementById('ocFrete').value = ordem.frete_despesas || 0;
        document.getElementById('ocFormaPagamento').value = ordem.forma_pagamento || 'Boleto Bancário';
        document.getElementById('ocCondicaoPagamento').value = ordem.condicao_pagamento || '';
        document.getElementById('ocNumeroNf').value = ordem.numero_nf || '';
        document.getElementById('ocObservacoes').value = ordem.observacoes || '';

        if (ordem.anexo_cotacao_url) {
            document.getElementById('ocAnexoCotacaoUrl').value = ordem.anexo_cotacao_url;
            if (elCotStatus) elCotStatus.innerHTML = `<a href="${escaparHtmlOc(ordem.anexo_cotacao_url)}" target="_blank" class="oc-anexo-link"><i class="fas fa-external-link-alt"></i> Ver atual</a>`;
        }
        if (ordem.anexo_nf_url) {
            document.getElementById('ocAnexoNfUrl').value = ordem.anexo_nf_url;
            if (elNfStatus) elNfStatus.innerHTML = `<a href="${escaparHtmlOc(ordem.anexo_nf_url)}" target="_blank" class="oc-anexo-link"><i class="fas fa-external-link-alt"></i> Ver atual</a>`;
        }

        const itens = Array.isArray(ordem.itens) && ordem.itens.length > 0 ? ordem.itens : [null];
        itens.forEach(it => window.adicionarLinhaItemOc(it, true));

        if (typeof window.carregarAlcadaOc === 'function') {
            await window.carregarAlcadaOc({
                supervisorId: ordem.supervisor_destino_id || '',
                coordenadorId: ordem.coordenador_destino_id || '',
                gerenteId: ordem.gerente_destino_id || '',
                exigeCoordenador: Boolean(ordem.exige_coordenador)
            });
        }
        if (btnAssinSolic) {
            const precisaAssinSolic = !ordem.solicitante_assinado_em || ordem.status === 'Rascunho' || ordem.status === 'Reprovada';
            btnAssinSolic.style.display = precisaAssinSolic ? 'inline-flex' : 'none';
        }
    } else if (ordem && modoDuplicar) {
        titulo.innerHTML = `<i class="fas fa-copy" style="color: #fbbf24;"></i> Duplicar ${escaparHtmlOc(ordem.numero_ordem)}`;
        document.getElementById('ocNumero').value = await gerarProximoNumeroOc();
        document.getElementById('ocTipo').value = ordem.tipo_ordem || 'Ordem de Compra';
        document.getElementById('ocPrioridade').value = ordem.prioridade || 'Normal';
        document.getElementById('ocStatus').value = 'Rascunho';

        document.getElementById('ocFornecedorId').value = ordem.fornecedor_id || '';
        document.getElementById('ocParceiroNome').value = ordem.parceiro_nome || '';
        document.getElementById('ocParceiroDoc').value = ordem.parceiro_cpf_cnpj || '';
        document.getElementById('ocParceiroContato').value = ordem.parceiro_contato || '';

        if (elSolic) elSolic.value = usuarioLogado;
        document.getElementById('ocDataEmissao').value = new Date().toISOString().slice(0, 10);
        document.getElementById('ocDataPrevisao').value = '';

        document.getElementById('ocCentroCusto').value = ordem.centro_custo || '';
        document.getElementById('ocPlaca').value = ordem.placa_equipamento || '';
        document.getElementById('ocNumeroOs').value = ordem.numero_os || '';
        document.getElementById('ocLocalEntrega').value = ordem.local_entrega || '';

        const elRegDup = document.getElementById('ocRegimeFinanceiro');
        if (elRegDup) elRegDup.value = ordem.regime_financeiro || 'Com Custo';
        document.getElementById('ocDesconto').value = ordem.desconto || 0;
        document.getElementById('ocFrete').value = ordem.frete_despesas || 0;
        document.getElementById('ocFormaPagamento').value = ordem.forma_pagamento || 'Boleto Bancário';
        document.getElementById('ocCondicaoPagamento').value = ordem.condicao_pagamento || '';
        document.getElementById('ocNumeroNf').value = '';
        document.getElementById('ocObservacoes').value = ordem.observacoes || '';

        const itens = Array.isArray(ordem.itens) && ordem.itens.length > 0 ? ordem.itens : [null];
        itens.forEach(it => window.adicionarLinhaItemOc(it, true));

        if (typeof window.carregarAlcadaOc === 'function') {
            await window.carregarAlcadaOc({
                supervisorId: ordem.supervisor_destino_id || '',
                coordenadorId: ordem.coordenador_destino_id || '',
                gerenteId: ordem.gerente_destino_id || '',
                exigeCoordenador: Boolean(ordem.exige_coordenador)
            });
        }
        if (btnAssinSolic) btnAssinSolic.style.display = 'inline-flex';
        __ocFormSujo = true;
        notificarOc(`Ordem ${ordem.numero_ordem} clonada como novo rascunho. Revise e salve.`, 'info');
    } else {
        titulo.innerHTML = `<i class="fas fa-file-invoice-dollar" style="color: #38bdf8;"></i> Nova Ordem de Compra / Serviço`;
        document.getElementById('ocNumero').value = await gerarProximoNumeroOc();
        document.getElementById('ocStatus').value = 'Rascunho';
        const elRegNovo = document.getElementById('ocRegimeFinanceiro');
        if (elRegNovo) elRegNovo.value = 'Com Custo';
        document.getElementById('ocDataEmissao').value = new Date().toISOString().slice(0, 10);
        if (elSolic) elSolic.value = usuarioLogado;
        window.adicionarLinhaItemOc(null, true);
        if (typeof window.carregarAlcadaOc === 'function') {
            await window.carregarAlcadaOc({});
        }
        if (btnAssinSolic) btnAssinSolic.style.display = 'inline-flex';
    }

    window.atualizarRotuloParceiroOc();
    window.atualizarRegimeFinanceiroOc(false);
    if (!modoDuplicar) __ocFormSujo = false;
    modal.classList.add('aberto');
};

window.fecharModalOrdemCompra = async function (forcar = false) {
    const modal = document.getElementById('modalOrdemCompra');
    if (!modal || !modal.classList.contains('aberto')) return;

    if (!forcar && __ocFormSujo) {
        if (__ocConfirmandoFechamento) return;
        __ocConfirmandoFechamento = true;
        let confirmarSaida = false;

        try {
            if (typeof Swal !== 'undefined') {
                const res = await Swal.fire({
                    title: 'Descartar alterações?',
                    text: 'Você preencheu dados nesta ordem que ainda não foram salvos. Deseja realmente sair e perder o preenchimento?',
                    icon: 'warning',
                    showCancelButton: true,
                    confirmButtonColor: '#e11d48',
                    cancelButtonColor: '#334155',
                    confirmButtonText: 'Sim, sair e descartar',
                    cancelButtonText: 'Continuar preenchendo',
                    reverseButtons: true,
                    background: '#0f172a',
                    color: '#f8fafc'
                });
                confirmarSaida = !!res.isConfirmed;
            } else {
                confirmarSaida = confirm('Você tem dados não salvos nesta ordem. Deseja realmente sair e descartar?');
            }
        } finally {
            __ocConfirmandoFechamento = false;
        }

        if (!confirmarSaida) return;
    }

    __ocFormSujo = false;
    modal.classList.remove('aberto');
    if (typeof window.garantirBuscaOcLimpa === 'function') window.garantirBuscaOcLimpa();
};

window.editarOrdemCompra = function (id) {
    const oc = window.__listaOrdensCompra.find(o => Number(o.id) === Number(id));
    if (oc) window.abrirModalOrdemCompra(oc, false);
};

window.duplicarOrdemCompra = function (id) {
    const oc = window.__listaOrdensCompra.find(o => Number(o.id) === Number(id));
    if (oc) window.abrirModalOrdemCompra(oc, true);
};

window.salvarOrdemCompra = async function (event, assinarAposSalvar = false) {
    if (event) event.preventDefault();
    const formEl = document.getElementById('formOrdemCompra');
    if (formEl && !formEl.reportValidity()) return;

    const client = getSupabaseOc();
    if (!client) {
        notificarOc('Erro: conexão com o Supabase não disponível.', 'error');
        return;
    }

    const niveis = typeof window.obterNiveisOc === 'function' ? window.obterNiveisOc() : { criar: true, editar: true, isAdmin: true };
    const idCheck = document.getElementById('ocId').value;
    if (!idCheck && !niveis.criar) {
        notificarOc('Sem permissão para criar Ordens de Compra.', 'error');
        return;
    }
    if (idCheck && !niveis.editar) {
        notificarOc('Sem permissão para editar Ordens de Compra.', 'error');
        return;
    }

    const parceiroNome = document.getElementById('ocParceiroNome').value.trim();
    if (!parceiroNome) {
        notificarOc('Informe ou selecione o Fornecedor / Cliente.', 'error');
        return;
    }

    const regimeFinanceiro = document.getElementById('ocRegimeFinanceiro')?.value || 'Com Custo';
    const semValorRegime = regimeFinanceiro === 'Garantia / Sem Custo' || regimeFinanceiro === 'Valor a Definir';

    const itens = [];
    document.querySelectorAll('#ocItensBody .oc-item-row').forEach(tr => {
        const descricao = (tr.querySelector('.oc-item-desc')?.value || '').trim();
        const unidade = tr.querySelector('.oc-item-unid')?.value || 'UN';
        const quantidade = parseFloat(tr.querySelector('.oc-item-qtd')?.value || 0);
        const valor_unitario = semValorRegime ? 0 : parseFloat(tr.querySelector('.oc-item-vlr')?.value || 0);
        if (descricao) {
            itens.push({
                descricao,
                unidade,
                quantidade,
                valor_unitario,
                subtotal: semValorRegime ? 0 : Number((quantidade * valor_unitario).toFixed(2))
            });
        }
    });

    if (itens.length === 0) {
        notificarOc('Adicione pelo menos um item ou serviço válido.', 'error');
        return;
    }

    const calc = window.recalcularTotaisOc();
    const id = document.getElementById('ocId').value;
    const fornId = document.getElementById('ocFornecedorId').value;
    const numeroOrdem = document.getElementById('ocNumero').value.trim();
    const ordemAnterior = id ? window.__listaOrdensCompra.find(o => Number(o.id) === Number(id)) : null;

    const selSup = document.getElementById('ocSupervisorDestino');
    const supervisorDestinoId = selSup && selSup.value ? Number(selSup.value) : null;
    const supervisorDestinoNome = (selSup && selSup.selectedIndex > 0)
        ? (selSup.options[selSup.selectedIndex].getAttribute('data-nome') || selSup.options[selSup.selectedIndex].text.split('—')[0].trim())
        : null;

    const exigeCoordenador = document.getElementById('ocExigeCoordenador')?.value === '1';
    const selCoord = document.getElementById('ocCoordenadorDestino');
    const coordVal = selCoord ? selCoord.value : '';
    const coordenadorDestinoId = (exigeCoordenador && coordVal && /^\d+$/.test(coordVal)) ? Number(coordVal) : null;
    const coordenadorDestinoNome = (coordenadorDestinoId && selCoord && selCoord.selectedIndex >= 0)
        ? (selCoord.options[selCoord.selectedIndex].getAttribute('data-nome') || selCoord.options[selCoord.selectedIndex].text.split('—')[0].trim())
        : null;

    const selGerente = document.getElementById('ocGerenteDestino');
    const gerenteDestinoId = selGerente && selGerente.value ? Number(selGerente.value) : null;
    const gerenteDestinoNome = (selGerente && selGerente.selectedIndex > 0)
        ? (selGerente.options[selGerente.selectedIndex].getAttribute('data-nome') || selGerente.options[selGerente.selectedIndex].text.split('—')[0].trim())
        : null;

    const nomeSolicitanteLogado = typeof window.obterNomeSolicitanteLogadoOc === 'function'
        ? window.obterNomeSolicitanteLogadoOc()
        : (document.getElementById('ocSolicitante').value.trim() || null);

    let statusFinal = 'Rascunho';
    let invalidouAssinaturas = false;
    if (ordemAnterior) {
        const valorMudou = Number(ordemAnterior.valor_total || 0).toFixed(2) !== Number(calc.total || 0).toFixed(2);
        const itensMudaram = JSON.stringify(ordemAnterior.itens || []) !== JSON.stringify(itens);
        const parceiroMudou = String(ordemAnterior.parceiro_nome || '').trim() !== parceiroNome;
        const regimeMudou = String(ordemAnterior.regime_financeiro || 'Com Custo') !== regimeFinanceiro;
        const jaTinhaAssinatura = Boolean(ordemAnterior.solicitante_assinado_em || ordemAnterior.supervisor_assinado_em || ordemAnterior.coordenador_assinado_em || ordemAnterior.gerente_assinado_em);

        if (jaTinhaAssinatura && (valorMudou || itensMudaram || parceiroMudou || regimeMudou)) {
            invalidouAssinaturas = true;
            statusFinal = 'Rascunho';
        } else if (ordemAnterior.status === 'Reprovada') {
            statusFinal = 'Rascunho';
        } else {
            statusFinal = ordemAnterior.status || 'Rascunho';
        }
    }

    const btn = document.getElementById('btnSalvarOc');
    const btnAssinar = document.getElementById('btnSalvarEAssinarOc');

    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Salvando...'; }
    if (btnAssinar) btnAssinar.disabled = true;

    try {
        let anexoCotacaoUrl = document.getElementById('ocAnexoCotacaoUrl')?.value || null;
        let anexoNfUrl = document.getElementById('ocAnexoNfUrl')?.value || null;

        const fileCot = document.getElementById('ocAnexoCotacaoFile')?.files?.[0];
        const fileNf = document.getElementById('ocAnexoNfFile')?.files?.[0];

        if (fileCot) {
            const urlUp = await enviarAnexoOcStorage(fileCot, 'cotacoes', numeroOrdem);
            if (urlUp) anexoCotacaoUrl = urlUp;
        }
        if (fileNf) {
            const urlUp = await enviarAnexoOcStorage(fileNf, 'notas_fiscais', numeroOrdem);
            if (urlUp) anexoNfUrl = urlUp;
        }

        const payload = {
            numero_ordem: numeroOrdem,
            tipo_ordem: document.getElementById('ocTipo').value,
            prioridade: document.getElementById('ocPrioridade').value,
            status: statusFinal,

            fornecedor_id: fornId ? Number(fornId) : null,
            parceiro_nome: parceiroNome,
            parceiro_cpf_cnpj: document.getElementById('ocParceiroDoc').value.trim() || null,
            parceiro_contato: document.getElementById('ocParceiroContato').value.trim() || null,

            solicitante: ordemAnterior ? (ordemAnterior.solicitante || nomeSolicitanteLogado) : nomeSolicitanteLogado,
            data_emissao: document.getElementById('ocDataEmissao').value,
            data_previsao: document.getElementById('ocDataPrevisao').value || null,

            centro_custo: document.getElementById('ocCentroCusto').value.trim() || null,
            placa_equipamento: document.getElementById('ocPlaca').value.trim() || null,
            numero_os: document.getElementById('ocNumeroOs').value.trim() || null,
            local_entrega: document.getElementById('ocLocalEntrega').value.trim() || null,

            supervisor_destino_id: supervisorDestinoId,
            supervisor_destino_nome: supervisorDestinoNome,
            exige_coordenador: exigeCoordenador,
            coordenador_destino_id: coordenadorDestinoId,
            coordenador_destino_nome: coordenadorDestinoNome,
            gerente_destino_id: gerenteDestinoId,
            gerente_destino_nome: gerenteDestinoNome,

            regime_financeiro: regimeFinanceiro,
            itens,
            subtotal: Number(calc.subtotal.toFixed(2)),
            desconto: Number(calc.desconto.toFixed(2)),
            frete_despesas: Number(calc.frete.toFixed(2)),
            valor_total: Number(calc.total.toFixed(2)),

            forma_pagamento: document.getElementById('ocFormaPagamento').value || null,
            condicao_pagamento: document.getElementById('ocCondicaoPagamento').value.trim() || null,
            numero_nf: document.getElementById('ocNumeroNf').value.trim() || null,
            anexo_cotacao_url: anexoCotacaoUrl,
            anexo_nf_url: anexoNfUrl,
            observacoes: document.getElementById('ocObservacoes').value.trim() || null,
            updated_at: new Date().toISOString()
        };

        if (invalidouAssinaturas) {
            payload.solicitante_assinado_em = null;
            payload.solicitante_assinatura_cod = null;
            payload.supervisor_usuario_id = null;
            payload.supervisor_nome = null;
            payload.supervisor_assinado_em = null;
            payload.supervisor_assinatura_cod = null;
            payload.coordenador_usuario_id = null;
            payload.coordenador_nome = null;
            payload.coordenador_assinado_em = null;
            payload.coordenador_assinatura_cod = null;
            payload.aprovado_por = null;
            payload.aprovado_por_id = null;
            payload.data_aprovacao = null;
            payload.gerente_assinado_em = null;
            payload.gerente_assinatura_cod = null;
        }

        let ordemSalvaId = id ? Number(id) : null;

        if (id) {
            const { error } = await client
                .from('suprimentos_ordens_compra')
                .update(payload)
                .eq('id', id);
            if (error) throw error;

            if (invalidouAssinaturas) {
                await client
                    .from('assinaturas_pendencias')
                    .update({ status: 'CANCELADO' })
                    .eq('documento_tipo', 'ORDEM_COMPRA')
                    .eq('documento_id', String(id))
                    .eq('status', 'PENDENTE');
                notificarOc('Itens/valores alterados: a ordem voltou para Rascunho e exigirá novas assinaturas digitais.', 'warning');
            } else if (!assinarAposSalvar) {
                notificarOc('Ordem atualizada com sucesso!', 'success');
            }
        } else {
            const u = obterUsuarioLogadoOc();
            payload.filial_id = (u && u.filial_id) ? u.filial_id : null;
            payload.criado_por = (u && u.username) ? u.username : 'Sistema';
            payload.solicitante_usuario_id = (u && u.id) ? Number(u.id) : null;
            payload.solicitante_username = (u && u.username) ? u.username : null;

            const { data: inserida, error } = await client
                .from('suprimentos_ordens_compra')
                .insert([payload])
                .select('id')
                .single();
            if (error) throw error;
            ordemSalvaId = inserida ? Number(inserida.id) : null;
            if (!assinarAposSalvar) notificarOc('Rascunho salvo! Assine como Solicitante para enviar ao Gerente.', 'success');
        }

        await window.fecharModalOrdemCompra(true);
        await window.carregarOrdensCompra();
        if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') {
            window.atualizarIndicadorAssinaturaHeader();
        }

        if (assinarAposSalvar && ordemSalvaId && typeof window.assinarOcComoSolicitante === 'function') {
            await window.assinarOcComoSolicitante(ordemSalvaId);
        }
    } catch (err) {
        console.error('[Ordens de Compra] Erro ao salvar:', err);
        notificarOc('Erro ao salvar ordem: ' + err.message, 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Salvar Rascunho'; }
        if (btnAssinar) btnAssinar.disabled = false;
    }
};