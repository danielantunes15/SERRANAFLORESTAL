// ==================== modules/suprimentos/ordens_compra/ordens_compra_ficha.js ====================
// FICHA EXECUTIVA: Visualização da Ordem, Hospedagem/Alimentação, Serviço de Lavador, Alteração Rápida de Previsão/Status e Impressão / PDF

function lerDadosHospFichaOc(oc) {
    if (typeof obterDadosHospedagemOc === 'function') return obterDadosHospedagemOc(oc);
    if (!oc || !oc.dados_hospedagem) return null;
    if (typeof oc.dados_hospedagem === 'string') {
        try { return JSON.parse(oc.dados_hospedagem); } catch (e) { return null; }
    }
    return typeof oc.dados_hospedagem === 'object' ? oc.dados_hospedagem : null;
}

function lerDadosLavFichaOc(oc) {
    if (typeof obterDadosLavadorOc === 'function') return obterDadosLavadorOc(oc);
    if (!oc || !oc.dados_lavador) return null;
    if (typeof oc.dados_lavador === 'string') {
        try { return JSON.parse(oc.dados_lavador); } catch (e) { return null; }
    }
    return typeof oc.dados_lavador === 'object' ? oc.dados_lavador : null;
}

async function buscarNomeFantasiaParceiroOc(oc) {
    if (!oc) return '';
    if (oc.parceiro_nome_fantasia && String(oc.parceiro_nome_fantasia).trim()) {
        return String(oc.parceiro_nome_fantasia).trim();
    }
    if (!oc.fornecedor_id) return '';
    const client = getSupabaseOc();
    if (!client) return '';
    try {
        const { data } = await client
            .from('suprimentos_fornecedores')
            .select('nome_fantasia')
            .eq('id', oc.fornecedor_id)
            .maybeSingle();
        const fantasia = (data && data.nome_fantasia) ? String(data.nome_fantasia).trim() : '';
        oc.parceiro_nome_fantasia = fantasia;
        return fantasia;
    } catch (e) {
        return '';
    }
}

window.abrirFichaOc = async function (id) {
    const client = getSupabaseOc();
    let oc = (window.__listaOrdensCompra || []).find(o => Number(o.id) === Number(id));
    if (client) {
        try {
            const { data: fresh } = await client.from('suprimentos_ordens_compra').select('*').eq('id', id).maybeSingle();
            if (fresh) oc = fresh;
        } catch (e) {}
    }
    if (!oc) return;

    if (usuarioVeApenasPropriasOc() && !usuarioEhDonoDaOrdemOc(oc)) {
        notificarOc('Acesso restrito: você só pode visualizar as ordens solicitadas por você.', 'error');
        return;
    }

    const nomeFantasia = await buscarNomeFantasiaParceiroOc(oc);
    window.__ordemFichaAtual = oc;

    const modal = document.getElementById('modalFichaOc');
    const titulo = document.getElementById('fichaOcTitulo');
    const subtitulo = document.getElementById('fichaOcSubtitulo');
    const conteudo = document.getElementById('fichaOcConteudo');
    const selStatus = document.getElementById('fichaOcStatusRapido');
    const btnCancelar = document.getElementById('btnCancelarOcFicha');
    const btnEditar = document.getElementById('btnEditarOcFicha');
    if (!modal || !conteudo) return;

    const niveis = typeof window.obterNiveisOc === 'function' ? window.obterNiveisOc() : { editar: true, aprovar: true, isAdmin: true };
    const assinaturas = typeof window.obterAssinaturasDocumento === 'function'
        ? await window.obterAssinaturasDocumento('ORDEM_COMPRA', String(oc.id), false)
        : [];
    const painelWorkflowHtml = typeof window.renderizarPainelWorkflowOc === 'function'
        ? window.renderizarPainelWorkflowOc(oc, assinaturas)
        : '';

    titulo.innerHTML = `<i class="fas fa-file-invoice" style="color: #38bdf8;"></i> ${escaparHtmlOc(oc.numero_ordem)} — ${escaparHtmlOc(oc.tipo_ordem)}`;
    subtitulo.textContent = `${oc.parceiro_nome}${nomeFantasia ? ` (${nomeFantasia})` : ''}  •  Solicitante: ${oc.solicitante || oc.criado_por || '—'}`;

    const jaAprovada = ['Aprovada', 'Em Execução', 'Concluída'].includes(oc.status);
    if (selStatus) {
        if (jaAprovada && (niveis.aprovar || niveis.editar)) {
            selStatus.style.display = 'inline-block';
            selStatus.value = oc.status;
        } else {
            selStatus.style.display = 'none';
        }
    }
    if (btnCancelar) {
        btnCancelar.style.display = (!jaAprovada && oc.status !== 'Cancelada' && (niveis.aprovar || niveis.isAdmin)) ? 'inline-flex' : 'none';
    }
    if (btnEditar) {
        const podeEd = niveis.editar && (niveis.isAdmin || niveis.aprovar || !['Aguardando Supervisor', 'Aguardando Coordenador', 'Aguardando Aprovação', 'Aguardando Assinatura', 'Aprovada', 'Em Execução', 'Concluída'].includes(oc.status));
        btnEditar.style.display = podeEd ? 'inline-flex' : 'none';
    }

    const podeAlterarPrevisao = !['Cancelada', 'Concluída'].includes(oc.status)
        && (niveis.isAdmin || niveis.aprovar || niveis.editar || usuarioEhDonoDaOrdemOc(oc));

    const btnEditarPrevisaoHtml = podeAlterarPrevisao
        ? `<button type="button" onclick="alterarPrevisaoEntregaOc(${oc.id})" class="oc-action-btn sky" style="width:24px; height:24px; font-size:10px; margin-left:6px; vertical-align:middle;" title="Alterar Previsão de Entrega / Execução (sem precisar assinar novamente)">
               <i class="fas fa-pen"></i>
           </button>`
        : '';

    const regime = obterRegimeOc(oc);
    const semValor = regime === 'Garantia / Sem Custo' || regime === 'Valor a Definir';
    const txtSemValor = regime === 'Garantia / Sem Custo' ? 'Sem custo' : 'A definir';

    const itens = Array.isArray(oc.itens) ? oc.itens : [];
    const linhasItens = itens.map((it, idx) => `
        <tr style="${idx % 2 === 1 ? 'background: rgba(15, 23, 42, 0.55);' : ''}">
            <td style="padding:9px 10px; border-bottom:1px solid #1e293b; color:#64748b; text-align:center;">${String(idx + 1).padStart(2, '0')}</td>
            <td style="padding:9px 10px; border-bottom:1px solid #1e293b; color:#f8fafc; font-weight:500;">${escaparHtmlOc(it.descricao)}</td>
            <td style="padding:9px 10px; border-bottom:1px solid #1e293b; text-align:center; color:#cbd5e1;">${escaparHtmlOc(it.unidade)}</td>
            <td style="padding:9px 10px; border-bottom:1px solid #1e293b; text-align:right; font-variant-numeric:tabular-nums;">${Number(it.quantidade || 0).toLocaleString('pt-BR')}</td>
            <td style="padding:9px 10px; border-bottom:1px solid #1e293b; text-align:right; font-variant-numeric:tabular-nums;">${semValor ? txtSemValor : formatarMoedaOc(it.valor_unitario)}</td>
            <td style="padding:9px 10px; border-bottom:1px solid #1e293b; text-align:right; font-weight:700; color:#f8fafc; font-variant-numeric:tabular-nums;">${semValor ? txtSemValor : formatarMoedaOc(it.subtotal)}</td>
        </tr>
    `).join('');

    const h = lerDadosHospFichaOc(oc);
    let blocoHospedagemHtml = '';
    if (h) {
        const periodoHosp = (h.data_checkin || h.data_checkout)
            ? `${formatarDataBrOc(h.data_checkin)} a ${formatarDataBrOc(h.data_checkout)}`
            : '—';
        const diasNum = Number(h.qtd_dias || 0);
        const pessoasNum = Number(h.qtd_pessoas || 0);
        const totalDiarias = h.total_diarias || (diasNum > 0 && pessoasNum > 0 ? diasNum * pessoasNum : 0);

        blocoHospedagemHtml = `
        <div class="oc-section oc-section-hosp">
            <div class="oc-section-title">
                <span><i class="fas fa-hotel" style="margin-right:6px;"></i> Detalhes de Hospedagem &amp; Alimentação (Equipe de Campo)</span>
            </div>
            <div class="oc-grid-4">
                <div><div class="oc-ficha-lbl">Modalidade / Regime</div><div class="oc-ficha-val" style="font-weight:600; color:#34d399;">${escaparHtmlOc(h.modalidade || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Acomodação / Quarto</div><div class="oc-ficha-val">${escaparHtmlOc(h.tipo_quarto || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Frente / Fazenda / Obra</div><div class="oc-ficha-val">${escaparHtmlOc(h.frente_fazenda || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Período (Check-in / Out)</div><div class="oc-ficha-val">${escaparHtmlOc(periodoHosp)}</div></div>
                <div><div class="oc-ficha-lbl">Qtd. de Dias</div><div class="oc-ficha-val" style="font-weight:700;">${diasNum > 0 ? diasNum.toLocaleString('pt-BR') : '—'}</div></div>
                <div><div class="oc-ficha-lbl">Qtd. de Pessoas</div><div class="oc-ficha-val" style="font-weight:700;">${pessoasNum > 0 ? pessoasNum.toLocaleString('pt-BR') : '—'}</div></div>
                <div style="grid-column: span 2;"><div class="oc-ficha-lbl">Total Calculado (Pessoas × Dias)</div><div class="oc-ficha-val" style="font-weight:700; color:#34d399;">${totalDiarias > 0 ? `${totalDiarias.toLocaleString('pt-BR')} diárias/refeições` : '—'}</div></div>
            </div>
            ${h.colaboradores ? `
                <div style="border-top:1px solid rgba(16,185,129,0.22); padding-top:8px;">
                    <div class="oc-ficha-lbl">Relação de Colaboradores / Equipe</div>
                    <div class="oc-ficha-val" style="white-space:pre-line; color:#cbd5e1;">${escaparHtmlOc(h.colaboradores)}</div>
                </div>` : ''}
        </div>`;
    }

    const l = lerDadosLavFichaOc(oc);
    let blocoLavadorHtml = '';
    if (l) {
        const sem = Number(l.qtd_semanas || 1);
        const camSem = Number(l.caminhoes_semana || 0);
        const levSem = Number(l.leves_semana || 0);
        const totCam = Number(l.total_lavagens_caminhoes ?? (camSem * sem));
        const totLev = Number(l.total_lavagens_leves ?? (levSem * sem));

        blocoLavadorHtml = `
        <div class="oc-section oc-section-lavador">
            <div class="oc-section-title">
                <span><i class="fas fa-tint" style="margin-right:6px;"></i> Programação &amp; Orçamento — Serviço de Lavador</span>
            </div>
            <div class="oc-grid-4">
                <div style="grid-column: span 2;"><div class="oc-ficha-lbl">Tipo de Lavagem</div><div class="oc-ficha-val" style="font-weight:600; color:#22d3ee;">${escaparHtmlOc(l.tipo_lavagem || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Periodicidade</div><div class="oc-ficha-val">${escaparHtmlOc(l.periodicidade || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Qtd. de Semanas</div><div class="oc-ficha-val" style="font-weight:700;">${sem}</div></div>
                <div><div class="oc-ficha-lbl">Caminhões / Semana</div><div class="oc-ficha-val" style="font-weight:700;">${camSem} <span style="color:#64748b; font-weight:400;">(${totCam} total)</span></div></div>
                <div><div class="oc-ficha-lbl">Vlr. Unit. Caminhão</div><div class="oc-ficha-val">${formatarMoedaOc(l.valor_unit_caminhao)}</div></div>
                <div><div class="oc-ficha-lbl">Carros Leves / Semana</div><div class="oc-ficha-val" style="font-weight:700;">${levSem} <span style="color:#64748b; font-weight:400;">(${totLev} total)</span></div></div>
                <div><div class="oc-ficha-lbl">Vlr. Unit. Carro Leve</div><div class="oc-ficha-val">${formatarMoedaOc(l.valor_unit_leve)}</div></div>
            </div>
            ${l.descricao_detalhada ? `
                <div style="border-top:1px solid rgba(6,182,212,0.22); padding-top:8px;">
                    <div class="oc-ficha-lbl">Descrição Detalhada / Placas / Dias da Semana</div>
                    <div class="oc-ficha-val" style="white-space:pre-line; color:#cbd5e1;">${escaparHtmlOc(l.descricao_detalhada)}</div>
                </div>` : ''}
        </div>`;
    }

    const blocoAnexosHtml = (oc.anexo_cotacao_url || oc.anexo_nf_url) ? `
        <div class="oc-section">
            <div class="oc-section-title"><span><i class="fas fa-paperclip" style="margin-right:6px;"></i> Documentos Anexados</span></div>
            <div style="display:flex; gap:10px; flex-wrap:wrap;">
                ${oc.anexo_cotacao_url ? `
                    <a href="${escaparHtmlOc(oc.anexo_cotacao_url)}" target="_blank" rel="noopener" class="oc-btn oc-btn-outline-sky" style="height:34px; text-decoration:none; font-size:12px;">
                        <i class="fas fa-file-pdf"></i> Abrir Cotação / Orçamento
                    </a>` : ''}
                ${oc.anexo_nf_url ? `
                    <a href="${escaparHtmlOc(oc.anexo_nf_url)}" target="_blank" rel="noopener" class="oc-btn oc-btn-save" style="height:34px; text-decoration:none; font-size:12px;">
                        <i class="fas fa-receipt"></i> Abrir Nota Fiscal / Comprovante
                    </a>` : ''}
            </div>
        </div>` : '';

    conteudo.innerHTML = `
        ${painelWorkflowHtml}

        <!-- Faixa Executiva -->
        <div class="oc-ficha-hero">
            <div>
                <div class="oc-ficha-lbl">Valor Total da Ordem (${escaparHtmlOc(regime)})</div>
                <div style="font-size: ${semValor ? '16px' : '22px'}; font-weight: 800; color: ${regime === 'Garantia / Sem Custo' ? '#34d399' : (regime === 'Valor a Definir' ? '#fbbf24' : '#38bdf8')}; font-variant-numeric: tabular-nums;">${formatarValorRegimeTextoOc(oc)}</div>
            </div>
            <div>
                <div class="oc-ficha-lbl">Solicitante</div>
                <div class="oc-ficha-val" style="font-weight: 600;">${escaparHtmlOc(oc.solicitante || oc.criado_por || '—')}</div>
            </div>
            <div>
                <div class="oc-ficha-lbl">Emissão / Previsão</div>
                <div class="oc-ficha-val">${formatarDataBrOc(oc.data_emissao)} <span style="color:#64748b;">/</span> ${formatarDataBrOc(oc.data_previsao)}${btnEditarPrevisaoHtml}</div>
            </div>
            <div>
                <div class="oc-ficha-lbl">Status / Prioridade</div>
                <div class="oc-ficha-val" style="font-weight: 600;">${escaparHtmlOc(oc.status)} <span style="color:#64748b;">•</span> ${escaparHtmlOc(oc.prioridade)}</div>
            </div>
        </div>

        <div class="oc-section">
            <div class="oc-section-title"><span><i class="fas fa-building" style="margin-right:6px;"></i> 1. Dados do Parceiro</span></div>
            <div class="oc-grid-4">
                <div><div class="oc-ficha-lbl">Razão Social / Nome</div><div class="oc-ficha-val" style="font-weight:600;">${escaparHtmlOc(oc.parceiro_nome)}</div></div>
                <div><div class="oc-ficha-lbl">Nome Fantasia</div><div class="oc-ficha-val">${escaparHtmlOc(nomeFantasia || '—')}</div></div>
                <div><div class="oc-ficha-lbl">CNPJ / CPF</div><div class="oc-ficha-val" style="font-family:ui-monospace,monospace;">${escaparHtmlOc(oc.parceiro_cpf_cnpj || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Contato</div><div class="oc-ficha-val">${escaparHtmlOc(oc.parceiro_contato || '—')}</div></div>
            </div>
        </div>

        <div class="oc-section">
            <div class="oc-section-title"><span><i class="fas fa-truck" style="margin-right:6px;"></i> 2. Aplicação & Condições Financeiras</span></div>
            <div class="oc-grid-4">
                <div><div class="oc-ficha-lbl">Centro de Custo</div><div class="oc-ficha-val">${escaparHtmlOc(oc.centro_custo || '—')}</div></div>
                <div><div class="oc-ficha-lbl">${h ? 'Placa / Veículo Equipe' : (l ? 'Placas / Frota Atendida' : 'Placa / Equipamento')}</div><div class="oc-ficha-val">${escaparHtmlOc(oc.placa_equipamento || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Nº OS Vinculada</div><div class="oc-ficha-val">${escaparHtmlOc(oc.numero_os || '—')}</div></div>
                <div><div class="oc-ficha-lbl">${h ? 'Cidade / Local Estadia' : (l ? 'Pátio / Local Lavagem' : 'Local Entrega / Execução')}</div><div class="oc-ficha-val">${escaparHtmlOc(oc.local_entrega || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Forma de Pagamento</div><div class="oc-ficha-val">${escaparHtmlOc(oc.forma_pagamento || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Condição / Prazo</div><div class="oc-ficha-val">${escaparHtmlOc(oc.condicao_pagamento || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Nº Nota Fiscal</div><div class="oc-ficha-val">${escaparHtmlOc(oc.numero_nf || '—')}</div></div>
                <div><div class="oc-ficha-lbl">Aprovado Por</div><div class="oc-ficha-val">${escaparHtmlOc(oc.aprovado_por || '—')}</div></div>
            </div>
        </div>

        ${blocoHospedagemHtml}
        ${blocoLavadorHtml}

        <div class="oc-section">
            <div class="oc-section-title"><span><i class="fas fa-list" style="margin-right:6px;"></i> 3. Itens e Serviços (${itens.length})</span></div>
            <div style="overflow-x:auto; border: 1px solid #1e293b; border-radius: 8px;">
                <table style="width:100%; border-collapse:collapse; font-size:12.5px;">
                    <thead>
                        <tr style="background:#070d1a; color:#94a3b8; font-size:10.5px; text-transform:uppercase;">
                            <th style="padding:9px 10px; text-align:center; width:46px;">Item</th>
                            <th style="padding:9px 10px; text-align:left;">Descrição</th>
                            <th style="padding:9px 10px; text-align:center; width:64px;">Unid.</th>
                            <th style="padding:9px 10px; text-align:right; width:76px;">Qtd.</th>
                            <th style="padding:9px 10px; text-align:right; width:115px;">Vlr. Unit.</th>
                            <th style="padding:9px 10px; text-align:right; width:120px;">Subtotal</th>
                        </tr>
                    </thead>
                    <tbody>${linhasItens}</tbody>
                </table>
            </div>
            <div style="display:flex; justify-content:flex-end; padding-top:6px;">
                <div style="min-width: 280px; background:#070d1a; border:1px solid #1e293b; border-radius:9px; padding:10px 14px; display:flex; flex-direction:column; gap:5px; font-size:12.5px;">
                    <div style="display:flex; justify-content:space-between; color:#94a3b8;"><span>Subtotal:</span><strong style="color:#e2e8f0;">${semValor ? txtSemValor : formatarMoedaOc(oc.subtotal)}</strong></div>
                    <div style="display:flex; justify-content:space-between; color:#94a3b8;"><span>Desconto:</span><strong style="color:#fb7185;">${semValor ? '—' : '- ' + formatarMoedaOc(oc.desconto)}</strong></div>
                    <div style="display:flex; justify-content:space-between; color:#94a3b8;"><span>Frete / Despesas:</span><strong style="color:#e2e8f0;">${semValor ? '—' : '+ ' + formatarMoedaOc(oc.frete_despesas)}</strong></div>
                    <div style="display:flex; justify-content:space-between; border-top:1px solid #1e293b; padding-top:6px; margin-top:2px; font-size:14.5px; color:#38bdf8; font-weight:800;"><span>TOTAL GERAL:</span><span>${formatarValorRegimeTextoOc(oc)}</span></div>
                </div>
            </div>
        </div>

        ${blocoAnexosHtml}

        ${oc.observacoes ? `
        <div class="oc-section">
            <div class="oc-section-title"><span><i class="fas fa-sticky-note" style="margin-right:6px;"></i> 4. Observações / Escopo Técnico</span></div>
            <div style="font-size:12.5px; color:#cbd5e1; white-space:pre-line; line-height:1.55;">${escaparHtmlOc(oc.observacoes)}</div>
        </div>` : ''}
    `;

    modal.classList.add('aberto');
};

window.alterarPrevisaoEntregaOc = async function (id) {
    const oc = (window.__ordemFichaAtual && Number(window.__ordemFichaAtual.id) === Number(id))
        ? window.__ordemFichaAtual
        : (window.__listaOrdensCompra || []).find(o => Number(o.id) === Number(id));
    const client = getSupabaseOc();
    if (!oc || !client) return;

    const dataAtual = oc.data_previsao ? String(oc.data_previsao).slice(0, 10) : '';
    let novaData = null;

    if (typeof Swal !== 'undefined') {
        const res = await Swal.fire({
            title: `Previsão de Entrega / Execução`,
            html: `
                <div style="text-align:left; font-size:12.5px; color:#94a3b8; margin-bottom:12px;">
                    Ordem <strong style="color:#38bdf8;">${escaparHtmlOc(oc.numero_ordem)}</strong> — ${escaparHtmlOc(oc.parceiro_nome)}.<br>
                    Alterar a previsão <strong>não invalida</strong> as assinaturas digitais existentes.
                </div>
                <input type="date" id="swalNovaPrevisaoOc" value="${escaparHtmlOc(dataAtual)}" class="oc-input" style="width:100%; height:40px; font-size:14px;">
            `,
            showCancelButton: true,
            confirmButtonText: 'Salvar Previsão',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#0284c7',
            cancelButtonColor: '#334155',
            background: '#0f172a',
            color: '#f8fafc',
            preConfirm: () => document.getElementById('swalNovaPrevisaoOc')?.value || ''
        });
        if (!res.isConfirmed) return;
        novaData = res.value || null;
    } else {
        const val = prompt('Informe a nova data de previsão (AAAA-MM-DD):', dataAtual);
        if (val === null) return;
        novaData = val.trim() || null;
    }

    try {
        const { error } = await client
            .from('suprimentos_ordens_compra')
            .update({
                data_previsao: novaData,
                updated_at: new Date().toISOString()
            })
            .eq('id', oc.id);
        if (error) throw error;

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria(
                'Suprimentos',
                'Alteração de Previsão (OC)',
                `Previsão de entrega/execução da ordem ${oc.numero_ordem} alterada de "${formatarDataBrOc(dataAtual)}" para "${formatarDataBrOc(novaData)}" (assinaturas mantidas).`,
                'Info'
            );
        }

        oc.data_previsao = novaData;
        notificarOc('Previsão de entrega/execução atualizada com sucesso!', 'success');
        await window.carregarOrdensCompra();
        await window.abrirFichaOc(oc.id);
    } catch (err) {
        notificarOc('Erro ao atualizar previsão: ' + err.message, 'error');
    }
};

window.fecharFichaOc = function () {
    document.getElementById('modalFichaOc')?.classList.remove('aberto');
    if (typeof window.garantirBuscaOcLimpa === 'function') window.garantirBuscaOcLimpa();
};

window.editarOrdemDaFicha = function () {
    const oc = window.__ordemFichaAtual;
    window.fecharFichaOc();
    if (oc) window.abrirModalOrdemCompra(oc, false);
};

window.alterarStatusRapidoDaFicha = async function (novoStatus) {
    const oc = window.__ordemFichaAtual;
    const client = getSupabaseOc();
    if (!oc || !client) return;

    const niveis = typeof window.obterNiveisOc === 'function' ? window.obterNiveisOc() : { editar: true, aprovar: true };

    if (novoStatus === 'Aprovada' && !oc.gerente_assinado_em && !oc.gerente_assinatura_cod) {
        notificarOc('A aprovação definitiva exige a confirmação e assinatura digital do Gerente com PIN.', 'warning');
        return;
    }
    if ((novoStatus === 'Em Execução' || novoStatus === 'Concluída') && !['Aprovada', 'Em Execução', 'Concluída'].includes(oc.status)) {
        notificarOc('A ordem só pode entrar em execução após a assinatura digital do Gerente.', 'warning');
        return;
    }
    if (novoStatus === 'Cancelada' && !niveis.aprovar && !niveis.isAdmin) {
        notificarOc('Apenas perfis com permissão de aprovação ou administração podem cancelar ordens.', 'error');
        return;
    }

    const update = { status: novoStatus, updated_at: new Date().toISOString() };

    try {
        const { error } = await client
            .from('suprimentos_ordens_compra')
            .update(update)
            .eq('id', oc.id);
        if (error) throw error;

        if (novoStatus === 'Cancelada') {
            await client
                .from('assinaturas_pendencias')
                .update({ status: 'CANCELADO' })
                .eq('documento_tipo', 'ORDEM_COMPRA')
                .eq('documento_id', String(oc.id))
                .eq('status', 'PENDENTE');
            if (typeof window.atualizarIndicadorAssinaturaHeader === 'function') {
                await window.atualizarIndicadorAssinaturaHeader();
            }
        }

        oc.status = novoStatus;
        notificarOc(`Status alterado para "${novoStatus}".`, 'success');
        await window.carregarOrdensCompra();
        await window.abrirFichaOc(oc.id);
    } catch (err) {
        notificarOc('Erro ao atualizar status: ' + err.message, 'error');
    }
};

window.imprimirFichaOc = async function () {
    const oc = window.__ordemFichaAtual;
    if (!oc) return;

    const nomeFantasia = await buscarNomeFantasiaParceiroOc(oc);
    const assinaturas = typeof window.obterAssinaturasDocumento === 'function'
        ? await window.obterAssinaturasDocumento('ORDEM_COMPRA', String(oc.id), false)
        : [];
    const blocoAssinaturasHtml = typeof window.renderizarBlocoAssinaturasImpressaoOc === 'function'
        ? window.renderizarBlocoAssinaturasImpressaoOc(oc, assinaturas)
        : '';

    const regime = obterRegimeOc(oc);
    const semValor = regime === 'Garantia / Sem Custo' || regime === 'Valor a Definir';
    const txtSemValor = regime === 'Garantia / Sem Custo' ? 'Sem custo' : 'A definir';

    const itens = Array.isArray(oc.itens) ? oc.itens : [];
    const val = (v) => (v && String(v).trim()) ? escaparHtmlOc(v) : '—';
    const dataGeracao = new Date().toLocaleString('pt-BR');
    const logoUrl = new URL('assets/logo.png', window.location.href).href;

    const h = lerDadosHospFichaOc(oc);
    let secaoHospedagemPrintHtml = '';
    if (h) {
        const periodoHosp = (h.data_checkin || h.data_checkout)
            ? `${formatarDataBrOc(h.data_checkin)} a ${formatarDataBrOc(h.data_checkout)}`
            : '—';
        const diasNum = Number(h.qtd_dias || 0);
        const pessoasNum = Number(h.qtd_pessoas || 0);
        const totalDiarias = h.total_diarias || (diasNum > 0 && pessoasNum > 0 ? diasNum * pessoasNum : 0);

        secaoHospedagemPrintHtml = `
        <div class="sec">
            <div class="sec-head">Detalhes de Hospedagem &amp; Alimentação (Equipe de Campo)</div>
            <div class="kv-grid-4">
                <div class="kv-cell">
                    <div class="kv-lbl">Modalidade / Regime</div>
                    <div class="kv-val">${val(h.modalidade)}</div>
                </div>
                <div class="kv-cell">
                    <div class="kv-lbl">Acomodação / Quarto</div>
                    <div class="kv-val">${val(h.tipo_quarto)}</div>
                </div>
                <div class="kv-cell">
                    <div class="kv-lbl">Frente / Fazenda / Obra</div>
                    <div class="kv-val">${val(h.frente_fazenda)}</div>
                </div>
                <div class="kv-cell">
                    <div class="kv-lbl">Período (Check-in / Out)</div>
                    <div class="kv-val">${escaparHtmlOc(periodoHosp)}</div>
                </div>
                <div class="kv-cell" style="${h.colaboradores ? '' : 'border-bottom: none;'}">
                    <div class="kv-lbl">Qtd. de Dias</div>
                    <div class="kv-val">${diasNum > 0 ? diasNum.toLocaleString('pt-BR') : '—'}</div>
                </div>
                <div class="kv-cell" style="${h.colaboradores ? '' : 'border-bottom: none;'}">
                    <div class="kv-lbl">Qtd. de Pessoas</div>
                    <div class="kv-val">${pessoasNum > 0 ? pessoasNum.toLocaleString('pt-BR') : '—'}</div>
                </div>
                <div class="kv-cell" style="grid-column: span 2; ${h.colaboradores ? '' : 'border-bottom: none;'}">
                    <div class="kv-lbl">Total Calculado (Pessoas × Dias)</div>
                    <div class="kv-val">${totalDiarias > 0 ? `${totalDiarias.toLocaleString('pt-BR')} diárias/refeições` : '—'}</div>
                </div>
                ${h.colaboradores ? `
                <div class="kv-cell" style="grid-column: span 4; border-bottom: none;">
                    <div class="kv-lbl">Relação de Colaboradores / Equipe</div>
                    <div class="kv-val" style="white-space: pre-line; font-weight: 500;">${escaparHtmlOc(h.colaboradores)}</div>
                </div>` : ''}
            </div>
        </div>`;
    }

    const l = lerDadosLavFichaOc(oc);
    let secaoLavadorPrintHtml = '';
    if (l) {
        const sem = Number(l.qtd_semanas || 1);
        const camSem = Number(l.caminhoes_semana || 0);
        const levSem = Number(l.leves_semana || 0);
        const totCam = Number(l.total_lavagens_caminhoes ?? (camSem * sem));
        const totLev = Number(l.total_lavagens_leves ?? (levSem * sem));

        secaoLavadorPrintHtml = `
        <div class="sec">
            <div class="sec-head">Programação &amp; Orçamento — Serviço de Lavador</div>
            <div class="kv-grid-4">
                <div class="kv-cell" style="grid-column: span 2;">
                    <div class="kv-lbl">Tipo de Lavagem</div>
                    <div class="kv-val">${val(l.tipo_lavagem)}</div>
                </div>
                <div class="kv-cell">
                    <div class="kv-lbl">Periodicidade</div>
                    <div class="kv-val">${val(l.periodicidade)}</div>
                </div>
                <div class="kv-cell">
                    <div class="kv-lbl">Qtd. de Semanas</div>
                    <div class="kv-val">${sem}</div>
                </div>
                <div class="kv-cell" style="${l.descricao_detalhada ? '' : 'border-bottom: none;'}">
                    <div class="kv-lbl">Caminhões / Semana</div>
                    <div class="kv-val">${camSem} (${totCam} lav. total)</div>
                </div>
                <div class="kv-cell" style="${l.descricao_detalhada ? '' : 'border-bottom: none;'}">
                    <div class="kv-lbl">Vlr. Unit. Caminhão</div>
                    <div class="kv-val">${formatarMoedaOc(l.valor_unit_caminhao)}</div>
                </div>
                <div class="kv-cell" style="${l.descricao_detalhada ? '' : 'border-bottom: none;'}">
                    <div class="kv-lbl">Carros Leves / Semana</div>
                    <div class="kv-val">${levSem} (${totLev} lav. total)</div>
                </div>
                <div class="kv-cell" style="${l.descricao_detalhada ? '' : 'border-bottom: none;'}">
                    <div class="kv-lbl">Vlr. Unit. Carro Leve</div>
                    <div class="kv-val">${formatarMoedaOc(l.valor_unit_leve)}</div>
                </div>
                ${l.descricao_detalhada ? `
                <div class="kv-cell" style="grid-column: span 4; border-bottom: none;">
                    <div class="kv-lbl">Descrição Detalhada / Placas / Dias da Semana</div>
                    <div class="kv-val" style="white-space: pre-line; font-weight: 500;">${escaparHtmlOc(l.descricao_detalhada)}</div>
                </div>` : ''}
            </div>
        </div>`;
    }

    const linhas = itens.map((it, i) => `
        <tr>
            <td class="col-center">${String(i + 1).padStart(2, '0')}</td>
            <td class="col-desc">${escaparHtmlOc(it.descricao)}</td>
            <td class="col-center">${escaparHtmlOc(it.unidade)}</td>
            <td class="col-right">${Number(it.quantidade || 0).toLocaleString('pt-BR')}</td>
            <td class="col-right">${semValor ? txtSemValor : formatarMoedaOc(it.valor_unitario)}</td>
            <td class="col-right col-bold">${semValor ? txtSemValor : formatarMoedaOc(it.subtotal)}</td>
        </tr>
    `).join('');

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>${escaparHtmlOc(oc.numero_ordem)} - ${escaparHtmlOc(oc.parceiro_nome)}</title>
<style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
        font-family: "Segoe UI", Arial, Helvetica, sans-serif;
        color: #0f172a;
        background: #ffffff;
        padding: 12px;
        font-size: 10px;
        line-height: 1.28;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
    }
    .doc-wrap {
        max-width: 820px;
        margin: 0 auto;
    }

    .doc-header {
        display: grid;
        grid-template-columns: 1.35fr 0.95fr;
        border: 1.5px solid #0f172a;
        margin-bottom: 8px;
    }
    .doc-company {
        padding: 8px 10px;
        display: flex;
        align-items: center;
        gap: 10px;
        border-right: 1.5px solid #0f172a;
    }
    .doc-logo {
        max-height: 40px;
        max-width: 96px;
        object-fit: contain;
        filter: grayscale(100%) contrast(1.15);
    }
    .doc-company-name {
        font-size: 13px;
        font-weight: 800;
        letter-spacing: 0.02em;
        text-transform: uppercase;
        color: #0f172a;
    }
    .doc-company-meta {
        font-size: 9px;
        color: #334155;
        margin-top: 1px;
    }
    .doc-order-box {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
    }
    .doc-order-top {
        background: #0f172a;
        color: #ffffff;
        padding: 5px 10px;
        text-align: center;
    }
    .doc-order-type {
        font-size: 8.5px;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        opacity: 0.85;
    }
    .doc-order-num {
        font-size: 13.5px;
        font-weight: 800;
        letter-spacing: 0.04em;
        margin-top: 1px;
    }
    .doc-order-meta {
        display: grid;
        grid-template-columns: 1fr 1fr;
        font-size: 9px;
    }
    .doc-order-meta div {
        padding: 3px 8px;
        border-top: 1px solid #cbd5e1;
    }
    .doc-order-meta div:nth-child(odd) {
        border-right: 1px solid #cbd5e1;
    }

    .sec {
        border: 1px solid #94a3b8;
        margin-bottom: 7px;
        page-break-inside: avoid;
    }
    .sec-head {
        background: #f1f5f9;
        border-bottom: 1px solid #94a3b8;
        padding: 3.5px 8px;
        font-size: 9px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #0f172a;
    }
    .kv-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
    }
    .kv-grid-4 {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
    }
    .kv-cell {
        padding: 4px 8px;
        border-right: 1px solid #e2e8f0;
        border-bottom: 1px solid #e2e8f0;
    }
    .kv-cell:last-child { border-right: none; }
    .kv-lbl {
        font-size: 7.8px;
        font-weight: 700;
        text-transform: uppercase;
        color: #64748b;
        letter-spacing: 0.03em;
    }
    .kv-val {
        font-size: 10px;
        font-weight: 600;
        color: #0f172a;
        margin-top: 1px;
        word-break: break-word;
    }

    .items-table {
        width: 100%;
        border-collapse: collapse;
    }
    .items-table th {
        background: #e2e8f0;
        color: #0f172a;
        font-size: 8.5px;
        font-weight: 800;
        text-transform: uppercase;
        padding: 4.5px 6px;
        border-bottom: 1px solid #94a3b8;
        border-right: 1px solid #cbd5e1;
        text-align: left;
    }
    .items-table th:last-child { border-right: none; }
    .items-table td {
        padding: 4.5px 6px;
        border-bottom: 1px solid #e2e8f0;
        border-right: 1px solid #e2e8f0;
        font-size: 9.5px;
        vertical-align: top;
    }
    .items-table td:last-child { border-right: none; }
    .items-table tbody tr:nth-child(even) { background: #f8fafc; }
    .col-center { text-align: center !important; }
    .col-right { text-align: right !important; font-variant-numeric: tabular-nums; }
    .col-bold { font-weight: 700; }
    .col-desc { font-weight: 500; }

    .summary-row {
        display: grid;
        grid-template-columns: 1.35fr 0.85fr;
        gap: 8px;
        margin-bottom: 8px;
        page-break-inside: avoid;
    }
    .obs-box {
        border: 1px solid #94a3b8;
        display: flex;
        flex-direction: column;
    }
    .obs-body {
        padding: 5px 8px;
        font-size: 9.5px;
        color: #1e293b;
        white-space: pre-line;
        flex: 1;
        min-height: 54px;
    }
    .totals-box {
        border: 1px solid #94a3b8;
    }
    .tot-line {
        display: flex;
        justify-content: space-between;
        padding: 4px 8px;
        border-bottom: 1px solid #e2e8f0;
        font-size: 9.5px;
    }
    .tot-line strong { font-variant-numeric: tabular-nums; }
    .tot-final {
        display: flex;
        justify-content: space-between;
        padding: 5.5px 8px;
        background: #0f172a;
        color: #ffffff;
        font-size: 11px;
        font-weight: 800;
        font-variant-numeric: tabular-nums;
    }

    .sigs {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 12px;
        margin-top: 10px;
        row-gap: 10px !important;
        page-break-inside: avoid;
    }
    .sig-col {
        text-align: center;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
    }
    .sig-rubrica-slot {
        height: 38px;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 2px;
    }
    .sig-rubrica-img {
        max-height: 36px;
        max-width: 100%;
        object-fit: contain;
        filter: grayscale(100%) contrast(125%);
    }
    .sig-pending-txt {
        font-size: 8px;
        color: #64748b;
        font-style: italic;
    }
    .sig-line {
        border-top: 1px solid #0f172a;
        padding-top: 3px;
        font-size: 9px;
        font-weight: 700;
        color: #0f172a;
    }
    .sig-sub {
        font-size: 8px;
        color: #334155;
        margin-top: 1px;
    }
    .sig-code {
        font-family: ui-monospace, Menlo, Consolas, monospace;
        font-size: 7.2px;
        color: #475569;
        margin-top: 2px;
        padding-top: 2px;
        border-top: 1px dashed #cbd5e1;
        line-height: 1.2;
    }
    .doc-footer {
        margin-top: 10px;
        padding-top: 5px;
        border-top: 1px dashed #cbd5e1;
        display: flex;
        justify-content: space-between;
        font-size: 8px;
        color: #64748b;
    }
    @media print {
        body { padding: 0; }
        @page { size: A4 portrait; margin: 7mm 8mm; }
    }
</style>
</head>
<body>
<div class="doc-wrap">
    <div class="doc-header">
        <div class="doc-company">
            <img src="${logoUrl}" alt="Serranalog" class="doc-logo" onerror="this.style.display='none'">
            <div>
                <div class="doc-company-name">Serranalog Florestal LTDA</div>
                <div class="doc-company-meta">CNPJ: 64.120.338/0001-60</div>
                <div class="doc-company-meta">Departamento de Suprimentos & Logística</div>
            </div>
        </div>
        <div class="doc-order-box">
            <div class="doc-order-top">
                <div class="doc-order-type">${escaparHtmlOc(oc.tipo_ordem)}</div>
                <div class="doc-order-num">${escaparHtmlOc(oc.numero_ordem)}</div>
            </div>
            <div class="doc-order-meta">
                <div><strong>Emissão:</strong> ${formatarDataBrOc(oc.data_emissao)}</div>
                <div><strong>Previsão:</strong> ${formatarDataBrOc(oc.data_previsao)}</div>
                <div><strong>Status:</strong> ${val(oc.status)}</div>
                <div><strong>Prioridade:</strong> ${val(oc.prioridade)}</div>
            </div>
        </div>
    </div>

    <div class="sec">
        <div class="sec-head">1. Dados do Fornecedor / Cliente</div>
        <div class="kv-grid-4">
            <div class="kv-cell" style="grid-column: span 2;">
                <div class="kv-lbl">Razão Social / Nome</div>
                <div class="kv-val">${val(oc.parceiro_nome)}</div>
            </div>
            <div class="kv-cell">
                <div class="kv-lbl">Nome Fantasia</div>
                <div class="kv-val">${val(nomeFantasia)}</div>
            </div>
            <div class="kv-cell">
                <div class="kv-lbl">CNPJ / CPF</div>
                <div class="kv-val">${val(oc.parceiro_cpf_cnpj)}</div>
            </div>
            <div class="kv-cell" style="grid-column: span 2; border-bottom: none;">
                <div class="kv-lbl">Contato / Telefone</div>
                <div class="kv-val">${val(oc.parceiro_contato)}</div>
            </div>
            <div class="kv-cell" style="grid-column: span 2; border-bottom: none;">
                <div class="kv-lbl">Solicitante</div>
                <div class="kv-val">${val(oc.solicitante || oc.criado_por)}</div>
            </div>
        </div>
    </div>

    <div class="sec">
        <div class="sec-head">2. Aplicação Operacional e Condições Comerciais</div>
        <div class="kv-grid-4">
            <div class="kv-cell">
                <div class="kv-lbl">Centro de Custo</div>
                <div class="kv-val">${val(oc.centro_custo)}</div>
            </div>
            <div class="kv-cell">
                <div class="kv-lbl">${h ? 'Placa / Veículo Equipe' : (l ? 'Placas / Frota Atendida' : 'Placa / Equipamento')}</div>
                <div class="kv-val">${val(oc.placa_equipamento)}</div>
            </div>
            <div class="kv-cell">
                <div class="kv-lbl">Nº OS Vinculada</div>
                <div class="kv-val">${val(oc.numero_os)}</div>
            </div>
            <div class="kv-cell">
                <div class="kv-lbl">Nº Nota Fiscal</div>
                <div class="kv-val">${val(oc.numero_nf)}</div>
            </div>
            <div class="kv-cell" style="grid-column: span 2; border-bottom: none;">
                <div class="kv-lbl">${h ? 'Cidade / Local da Estadia' : (l ? 'Pátio / Local da Lavagem' : 'Local de Entrega / Execução')}</div>
                <div class="kv-val">${val(oc.local_entrega)}</div>
            </div>
            <div class="kv-cell" style="border-bottom: none;">
                <div class="kv-lbl">Forma de Pagamento</div>
                <div class="kv-val">${val(oc.forma_pagamento)}</div>
            </div>
            <div class="kv-cell" style="border-bottom: none;">
                <div class="kv-lbl">Condição / Prazo</div>
                <div class="kv-val">${val(oc.condicao_pagamento)}</div>
            </div>
        </div>
    </div>

    ${secaoHospedagemPrintHtml}
    ${secaoLavadorPrintHtml}

    <div class="sec">
        <div class="sec-head">3. Discriminação dos Itens / Serviços</div>
        <table class="items-table">
            <thead>
                <tr>
                    <th class="col-center" style="width: 42px;">Item</th>
                    <th>Descrição do Produto / Serviço</th>
                    <th class="col-center" style="width: 54px;">Unid.</th>
                    <th class="col-right" style="width: 66px;">Qtd.</th>
                    <th class="col-right" style="width: 96px;">Vlr. Unitário</th>
                    <th class="col-right" style="width: 104px;">Subtotal</th>
                </tr>
            </thead>
            <tbody>${linhas}</tbody>
        </table>
    </div>

    <div class="summary-row">
        <div class="obs-box">
            <div class="sec-head">4. Observações / Escopo Técnico</div>
            <div class="obs-body">${oc.observacoes ? escaparHtmlOc(oc.observacoes) : 'Sem observações adicionais. Favor mencionar o número desta ordem na Nota Fiscal.'}</div>
        </div>
        <div class="totals-box">
            <div class="sec-head">Resumo Financeiro (${escaparHtmlOc(regime)})</div>
            <div class="tot-line"><span>Subtotal dos Itens</span><strong>${semValor ? txtSemValor : formatarMoedaOc(oc.subtotal)}</strong></div>
            <div class="tot-line"><span>Desconto</span><strong>${semValor ? '—' : '- ' + formatarMoedaOc(oc.desconto)}</strong></div>
            <div class="tot-line"><span>Frete / Despesas</span><strong>${semValor ? '—' : '+ ' + formatarMoedaOc(oc.frete_despesas)}</strong></div>
            <div class="tot-final"><span>TOTAL GERAL</span><span>${formatarValorRegimeTextoOc(oc)}</span></div>
        </div>
    </div>

    ${blocoAssinaturasHtml}

    <div class="doc-footer">
        <span>Documento gerado pelo SGC — Serranalog Florestal LTDA</span>
        <span>Emitido em: ${dataGeracao}</span>
    </div>
</div>
<script>
window.onload = function() {
    setTimeout(function() {
        try {
            var wrap = document.querySelector('.doc-wrap');
            var alturaMaximaA4 = 1045;
            if (wrap && wrap.scrollHeight > alturaMaximaA4) {
                var escala = Math.max(0.70, Math.min(1, alturaMaximaA4 / wrap.scrollHeight));
                wrap.style.zoom = escala.toFixed(3);
            }
        } catch (e) {}
        window.print();
    }, 250);
};
<\/script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=940,height=760');
    if (!win) {
        notificarOc('Permita pop-ups no navegador para imprimir a ordem.', 'error');
        return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
};