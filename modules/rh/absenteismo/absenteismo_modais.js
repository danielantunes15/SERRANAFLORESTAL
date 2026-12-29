// ==================== modules/rh/absenteismo/absenteismo_modais.js ====================
// Modais do Módulo de Absenteísmo: Lançamento/Edição com Trava Rígida de Duplicidade,
// Autocomplete e Cadastro de CID (rh_cids), Anexo Inteligente (Unificação),
// Visualizador Embutido de Anexos (PDF/Imagem) e Autorização de Retorno RH

window.__timerBuscaCidAbs = null;
window.__ultimoMotivoAutoCidAbs = '';

// =====================================================
// TRAVA RÍGIDA DE DUPLICIDADE / SOBREPOSIÇÃO NO MODAL
// =====================================================
window.verificarConflitoNoModalAbs = function() {
    const alertaEl = document.getElementById('alertaConflitoModalAbs');
    const btnSalvar = document.getElementById('btnSalvarAbsenteismo');
    if (!alertaEl) return false;

    const colabId = document.getElementById('absColaborador')?.value;
    const tipo = document.getElementById('absTipoRegistro')?.value;
    const editId = document.getElementById('absEditId')?.value || '';
    const dataIni = document.getElementById('absDataInicio')?.value;
    const dias = document.getElementById('absDias')?.value || 1;

    const datas = [];
    if (dataIni) datas.push(dataIni);
    if (tipo === 'FALTA' && !editId && Array.isArray(window.datasMultiplasFalta)) {
        window.datasMultiplasFalta.forEach(d => {
            if (!datas.includes(d)) datas.push(d);
        });
    }

    if (!colabId || datas.length === 0) {
        alertaEl.style.display = 'none';
        alertaEl.innerHTML = '';
        if (btnSalvar) {
            btnSalvar.disabled = false;
            btnSalvar.title = '';
            btnSalvar.style.opacity = '';
            btnSalvar.style.cursor = '';
        }
        return false;
    }

    const conflitos = window.buscarConflitosParaLancamento(colabId, tipo, datas, dias, editId);
    if (conflitos.length === 0) {
        alertaEl.style.display = 'none';
        alertaEl.innerHTML = '';
        if (btnSalvar) {
            btnSalvar.disabled = false;
            btnSalvar.title = '';
            btnSalvar.style.opacity = '';
            btnSalvar.style.cursor = '';
        }
        return false;
    }

    const itensHtml = conflitos.slice(0, 4).map(c => {
        const periodoEx = c.intEx.inicio === c.intEx.fim
            ? window.formatarDataAbs(c.intEx.inicio)
            : `${window.formatarDataAbs(c.intEx.inicio)} a ${window.formatarDataAbs(c.intEx.fim)}`;
        const rotulo = c.exato ? 'DUPLICIDADE EXATA' : 'SOBREPOSIÇÃO DE DATA';
        return `<li style="margin-top:3px;"><strong>[${rotulo}]</strong> ${window.nomeAmigavelTipoAbs(c.existente.tipo_registro)} em <strong>${periodoEx}</strong> (${window.escaparHtmlCidAbs(c.existente.motivo || 'Sem motivo')})</li>`;
    }).join('');

    const extraMsg = conflitos.length > 4
        ? `<div style="margin-top:4px; font-size:0.78rem;">... e mais ${conflitos.length - 4} conflito(s).</div>`
        : '';

    alertaEl.innerHTML = `
        <div style="display:flex; align-items:flex-start; gap:8px;">
            <i class="fas fa-ban" style="color:#f87171; font-size:1.15rem; margin-top:2px;"></i>
            <div>
                <strong style="color:#fff;">Lançamento bloqueado: Duplicidade ou sobreposição detectada!</strong>
                <ul style="margin:4px 0 0 18px; padding:0;">${itensHtml}</ul>
                ${extraMsg}
                <div style="margin-top:6px; font-size:0.76rem; color:#fde68a;">
                    Ajuste a data/quantidade de dias ou edite o lançamento já existente na tabela.
                </div>
            </div>
        </div>
    `;
    alertaEl.style.display = 'block';

    if (btnSalvar) {
        btnSalvar.disabled = true;
        btnSalvar.title = 'Bloqueado por duplicidade/sobreposição de data';
        btnSalvar.style.opacity = '0.5';
        btnSalvar.style.cursor = 'not-allowed';
    }
    return true;
};

// =====================================================
// AUTOCOMPLETE E CADASTRO DE CID (rh_cids)
// =====================================================
window.fecharDropdownCidAbs = function() {
    const dd = document.getElementById('absCidDropdown');
    if (dd) dd.style.display = 'none';
};

window.selecionarSugestaoCidAbs = function(codigo, descricao) {
    const inputCid = document.getElementById('absCid');
    const labelDesc = document.getElementById('absCidDescricao');
    const inputMotivo = document.getElementById('absMotivo');

    const codNorm = String(codigo || '').toUpperCase().trim();
    if (codNorm && descricao) {
        window.dicionarioCid[codNorm] = descricao;
    }

    if (inputCid) inputCid.value = codNorm;
    if (labelDesc) {
        labelDesc.innerHTML = `<i class="fas fa-check-circle"></i> ${window.escaparHtmlCidAbs(descricao)}`;
    }
    if (inputMotivo) {
        const atual = inputMotivo.value.trim();
        if (atual === '' || atual === window.__ultimoMotivoAutoCidAbs) {
            inputMotivo.value = descricao;
            window.__ultimoMotivoAutoCidAbs = descricao;
        }
    }
    window.fecharDropdownCidAbs();
};

window.aoDigitarCidAbs = function() {
    const inputCid = document.getElementById('absCid');
    const dd = document.getElementById('absCidDropdown');
    if (!inputCid) return;

    const termo = inputCid.value.trim();
    clearTimeout(window.__timerBuscaCidAbs);

    if (termo.length < 2) {
        if (dd) dd.style.display = 'none';
        const labelDesc = document.getElementById('absCidDescricao');
        if (labelDesc) labelDesc.innerText = '';
        return;
    }

    window.__timerBuscaCidAbs = setTimeout(async () => {
        await window.buscarSugestoesCidAbs(termo);
        await window.buscarDescricaoCidAbs();
    }, 220);
};

window.buscarSugestoesCidAbs = async function(termoRaw) {
    const dd = document.getElementById('absCidDropdown');
    if (!dd) return;

    const termo = String(termoRaw || '').trim();
    if (termo.length < 2) {
        dd.style.display = 'none';
        return;
    }

    let resultados = [];

    if (window.supabaseClient) {
        try {
            const termoSeguro = termo.replace(/[%_,()]/g, ' ').trim();
            if (termoSeguro.length >= 2) {
                const { data, error } = await window.supabaseClient
                    .from('rh_cids')
                    .select('codigo, descricao')
                    .or(`codigo.ilike.%${termoSeguro}%,descricao.ilike.%${termoSeguro}%`)
                    .order('codigo', { ascending: true })
                    .limit(15);

                if (!error && Array.isArray(data)) {
                    resultados = data;
                    data.forEach(r => {
                        window.dicionarioCid[String(r.codigo).toUpperCase().trim()] = r.descricao;
                    });
                }
            }
        } catch (e) {
            console.warn('[Absenteísmo] Erro ao consultar rh_cids:', e);
        }
    }

    if (resultados.length === 0) {
        const tLower = termo.toLowerCase();
        resultados = Object.entries(window.dicionarioCid)
            .filter(([cod, desc]) => cod.toLowerCase().includes(tLower) || String(desc).toLowerCase().includes(tLower))
            .slice(0, 15)
            .map(([codigo, descricao]) => ({ codigo, descricao }));
    }

    if (resultados.length === 0) {
        const codSugerido = termo.toUpperCase().replace(/[^A-Z0-9.]/g, '').substring(0, 10);
        dd.innerHTML = `
            <div class="abs-cid-empty">
                <span>Nenhum CID encontrado para "<strong>${window.escaparHtmlCidAbs(termo)}</strong>".</span>
                <button type="button" class="btn-primary-blue" style="padding: 4px 9px; font-size: 0.74rem;" onclick="window.abrirModalCadastrarCidAbs('${window.escaparHtmlCidAbs(codSugerido)}')">
                    <i class="fas fa-plus"></i> Cadastrar
                </button>
            </div>
        `;
        dd.style.display = 'block';
        return;
    }

    dd.innerHTML = resultados.map(r => {
        const codEsc = window.escaparHtmlCidAbs(r.codigo);
        const descEsc = window.escaparHtmlCidAbs(r.descricao);
        return `
            <div class="abs-cid-opt" onmousedown="window.selecionarSugestaoCidAbs('${codEsc}', '${descEsc}')">
                <span class="abs-cid-opt-code">${codEsc}</span>
                <span>${descEsc}</span>
            </div>
        `;
    }).join('');
    dd.style.display = 'block';
};

window.buscarDescricaoCidAbs = async function() {
    const inputCid = document.getElementById('absCid');
    const labelDesc = document.getElementById('absCidDescricao');
    const inputMotivo = document.getElementById('absMotivo');

    if (!inputCid || !labelDesc || !inputMotivo) return;

    const val = inputCid.value.toUpperCase().trim();
    if (val.length < 3) {
        labelDesc.innerText = '';
        return;
    }

    let descricao = window.dicionarioCid[val] || window.dicionarioCid[val.substring(0, 3)];

    if (!descricao && window.supabaseClient && /^[A-Z]\d{2}(\.\d)?$/.test(val)) {
        try {
            const candidatos = val.length > 3 ? [val, val.substring(0, 3)] : [val];
            const { data, error } = await window.supabaseClient
                .from('rh_cids')
                .select('codigo, descricao')
                .in('codigo', candidatos);

            if (!error && Array.isArray(data) && data.length > 0) {
                const exato = data.find(r => r.codigo.toUpperCase() === val) || data[0];
                descricao = exato.descricao;
                window.dicionarioCid[exato.codigo.toUpperCase()] = exato.descricao;
            }
        } catch (e) {
            console.warn('[Absenteísmo] Falha na busca exata de CID:', e);
        }
    }

    if (descricao) {
        labelDesc.innerHTML = `<i class="fas fa-check-circle"></i> ${window.escaparHtmlCidAbs(descricao)}`;
        const atual = inputMotivo.value.trim();
        if ((atual === '' || atual === window.__ultimoMotivoAutoCidAbs) && !descricao.includes('Especifique')) {
            inputMotivo.value = descricao;
            window.__ultimoMotivoAutoCidAbs = descricao;
        }
    } else if (/^[A-Z]\d{2}/.test(val)) {
        labelDesc.innerHTML = `<span style="color:#f59e0b;"><i class="fas fa-info-circle"></i> CID não encontrado na base. <a href="javascript:void(0)" onclick="window.abrirModalCadastrarCidAbs('${window.escaparHtmlCidAbs(val)}')" style="color:#60a5fa; text-decoration:underline;">Cadastrar agora</a></span>`;
    } else {
        labelDesc.innerText = '';
    }
};

window.abrirModalCadastrarCidAbs = function(codigoInicial = '') {
    window.fecharDropdownCidAbs();
    const inpCod = document.getElementById('novoCidCodigo');
    const inpDesc = document.getElementById('novoCidDescricao');
    const inpCat = document.getElementById('novoCidCategoria');
    const atualCid = (document.getElementById('absCid')?.value || '').trim().toUpperCase();

    if (inpCod) inpCod.value = codigoInicial || (/^[A-Z]\d{2}/.test(atualCid) ? atualCid : '');
    if (inpDesc) inpDesc.value = '';
    if (inpCat) inpCat.value = '';

    const modal = document.getElementById('modalCadastrarCidAbs');
    if (modal) {
        modal.classList.add('show');
        modal.style.display = 'flex';
    }
    if (inpCod) setTimeout(() => inpCod.focus(), 60);
};

window.fecharModalCadastrarCidAbs = function() {
    const modal = document.getElementById('modalCadastrarCidAbs');
    if (modal) {
        modal.classList.remove('show');
        modal.style.display = 'none';
    }
};

window.salvarNovoCidAbs = async function() {
    const codigo = (document.getElementById('novoCidCodigo')?.value || '').toUpperCase().trim();
    const descricao = (document.getElementById('novoCidDescricao')?.value || '').trim();
    const categoria = (document.getElementById('novoCidCategoria')?.value || '').trim();

    if (!codigo || !descricao) {
        alert('Informe o Código e a Descrição do CID.');
        return;
    }

    const btn = document.getElementById('btnSalvarNovoCidAbs');
    const htmlOrig = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';
    }

    try {
        if (!window.supabaseClient) throw new Error('Conexão com Supabase indisponível.');

        const { error } = await window.supabaseClient
            .from('rh_cids')
            .upsert({
                codigo: codigo,
                descricao: descricao,
                categoria: categoria || null
            }, { onConflict: 'codigo' });

        if (error) throw error;

        window.dicionarioCid[codigo] = descricao;
        window.selecionarSugestaoCidAbs(codigo, descricao);
        window.fecharModalCadastrarCidAbs();

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: 'CID Cadastrado!',
                text: `${codigo} - ${descricao} salvo na base oficial.`,
                timer: 1800,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#fff'
            });
        } else {
            alert(`CID ${codigo} cadastrado com sucesso!`);
        }
    } catch (e) {
        console.error('[Absenteísmo] Erro ao salvar CID:', e);
        alert('Erro ao salvar CID. Verifique se a tabela rh_cids foi criada no Supabase.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = htmlOrig;
        }
    }
};

if (!window.__absCidDocClickBound) {
    window.__absCidDocClickBound = true;
    document.addEventListener('click', function(e) {
        if (!e.target.closest('.abs-cid-autocomplete-wrap')) {
            window.fecharDropdownCidAbs();
        }
    });
}

// =====================================================
// MULTI-DATAS DE FALTA E MODAL UNIFICADO DE LANÇAMENTO / EDIÇÃO
// =====================================================
window.adicionarDataFalta = function() {
    const inputData = document.getElementById('absDataInicio');
    if (!inputData) return;

    const dataVal = inputData.value;
    if (!dataVal) {
        alert('Selecione uma data no calendário antes de clicar no "+".');
        return;
    }

    if (window.datasMultiplasFalta.includes(dataVal)) {
        alert('Esta data já foi adicionada na lista.');
        return;
    }

    window.datasMultiplasFalta.push(dataVal);
    window.renderizarMultiDatas();
    inputData.value = '';
    window.verificarConflitoNoModalAbs();
};

window.removerDataFalta = function(dataStr) {
    window.datasMultiplasFalta = window.datasMultiplasFalta.filter(d => d !== dataStr);
    window.renderizarMultiDatas();
    window.verificarConflitoNoModalAbs();
};

window.renderizarMultiDatas = function() {
    const container = document.getElementById('containerMultiDatas');
    if (!container) return;

    container.innerHTML = '';
    window.datasMultiplasFalta.sort().forEach(dataStr => {
        const dataFormatada = window.formatarDataAbs(dataStr);

        container.innerHTML += `
            <div style="background: rgba(59, 130, 246, 0.2); border: 1px solid var(--ccol-blue-bright); color: #fff; padding: 4px 10px; border-radius: 20px; font-size: 0.8rem; display: flex; align-items: center; gap: 8px;">
                <i class="fas fa-calendar-day" style="color: var(--ccol-blue-bright);"></i> ${dataFormatada}
                <i class="fas fa-times" style="color: #ef4444; cursor: pointer;" onclick="window.removerDataFalta('${dataStr}')" title="Remover"></i>
            </div>
        `;
    });
};

window.abrirModalAbsenteismo = function(tipo) {
    const selectColaborador = document.getElementById('absColaborador');
    if (selectColaborador) {
        selectColaborador.innerHTML = '<option value="" style="background: #1e293b; color: #fff;">Selecione um colaborador...</option>';
        (window.listaParaSelectColaboradores || []).forEach(c => {
            const matricula = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-';
            selectColaborador.innerHTML += `<option value="${c.id}" style="background: #1e293b; color: #fff;">${c.nome} [${matricula}]</option>`;
        });
    }

    const setValueSafe = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    const setDisplaySafe = (id, val) => { const el = document.getElementById(id); if (el) el.style.display = val; };
    const setTextSafe = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };

    setValueSafe('absEditId', '');
    setValueSafe('absTipoRegistro', tipo);
    setValueSafe('absDataInicio', '');
    setValueSafe('absDias', '');
    setValueSafe('absHoras', '');
    setValueSafe('absDataRetorno', '');
    setValueSafe('absCid', '');
    setValueSafe('absMotivo', '');
    setValueSafe('absMedicoNome', '');
    setValueSafe('absMedicoCrm', '');
    setValueSafe('absAnexo', '');
    setValueSafe('absObservacoes', '');
    setTextSafe('absCidDescricao', '');
    window.__ultimoMotivoAutoCidAbs = '';
    window.fecharDropdownCidAbs();
    setDisplaySafe('alertaConflitoModalAbs', 'none');
    setDisplaySafe('alertaAtestadoINSS', 'none');
    setDisplaySafe('alertaAtestadoLongoRH', 'none');

    const btnSalvar = document.getElementById('btnSalvarAbsenteismo');
    if (btnSalvar) {
        btnSalvar.disabled = false;
        btnSalvar.title = '';
        btnSalvar.style.opacity = '';
        btnSalvar.style.cursor = '';
    }

    window.datasMultiplasFalta = [];
    const containerMultiDatas = document.getElementById('containerMultiDatas');
    const btnAddMulti = document.getElementById('btnAdicionarMultiData');
    const labelDataInicio = document.getElementById('labelDataInicio');
    const lblAnexo = document.getElementById('labelAnexoDinamico');

    if (containerMultiDatas) {
        containerMultiDatas.innerHTML = '';
        containerMultiDatas.style.display = tipo === 'FALTA' ? 'flex' : 'none';
    }
    if (btnAddMulti) btnAddMulti.style.display = tipo === 'FALTA' ? 'block' : 'none';

    setDisplaySafe('grupoClassificacao', 'none');
    setDisplaySafe('grupoTipoLicenca', 'none');

    const tituloModal = document.getElementById('absModalTitulo');
    const lblMotivo = document.getElementById('labelMotivoDinamico');

    if (tipo === 'ATESTADO') {
        if (tituloModal) tituloModal.innerHTML = '<i class="fas fa-notes-medical" style="color:var(--ccol-blue-bright);"></i> Lançar Atestado';
        if (labelDataInicio) labelDataInicio.innerText = 'Data de Início *';
        if (lblAnexo) lblAnexo.innerText = 'Anexar Atestado / Documento (PDF ou Imagem)';
        setDisplaySafe('grupoDiasAtestado', 'block');
        setDisplaySafe('grupoHorasAusencia', 'none');
        setDisplaySafe('grupoDataRetorno', 'block');
        setDisplaySafe('grupoMedicoNome', 'block');
        setDisplaySafe('grupoMedicoCrm', 'block');
        setDisplaySafe('grupoCid', 'block');
        setDisplaySafe('grupoAnexo', 'block');
        setDisplaySafe('grupoMotivo', 'block');
        if (lblMotivo) lblMotivo.innerText = 'Motivo / Resumo *';
    } else if (tipo === 'LICENCA') {
        if (tituloModal) tituloModal.innerHTML = '<i class="fas fa-file-signature" style="color:#c084fc;"></i> Lançar Licença';
        if (labelDataInicio) labelDataInicio.innerText = 'Data de Início da Licença *';
        if (lblAnexo) lblAnexo.innerText = 'Anexar Comprovante / Certidão / Documento (PDF ou Imagem)';
        setDisplaySafe('grupoDiasAtestado', 'block');
        setDisplaySafe('grupoHorasAusencia', 'none');
        setDisplaySafe('grupoDataRetorno', 'block');
        setDisplaySafe('grupoMedicoNome', 'none');
        setDisplaySafe('grupoMedicoCrm', 'none');
        setDisplaySafe('grupoCid', 'none');
        setDisplaySafe('grupoAnexo', 'block');

        setDisplaySafe('grupoTipoLicenca', 'block');
        setValueSafe('absTipoLicencaSelect', 'Licença Paternidade');
        window.verificarTipoLicencaOutros();

        if (lblMotivo) lblMotivo.innerText = 'Especifique a Licença *';
    } else if (tipo === 'FALTA') {
        if (tituloModal) tituloModal.innerHTML = '<i class="fas fa-user-times" style="color:#ef4444;"></i> Lançar Falta / Ausência';
        if (labelDataInicio) labelDataInicio.innerText = 'Selecione a(s) Data(s) da Falta *';
        setDisplaySafe('grupoDiasAtestado', 'none');
        setDisplaySafe('grupoHorasAusencia', 'none');
        setDisplaySafe('grupoDataRetorno', 'none');
        setDisplaySafe('grupoMedicoNome', 'none');
        setDisplaySafe('grupoMedicoCrm', 'none');
        setDisplaySafe('grupoCid', 'none');
        setDisplaySafe('grupoAnexo', 'none');

        setDisplaySafe('grupoClassificacao', 'block');
        setValueSafe('absClassificacaoSelect', 'Falta Injustificada');
        window.verificarClassificacaoOutros();

        if (lblMotivo) lblMotivo.innerText = 'Descreva o Motivo *';
    } else if (tipo === 'BANCO_HORAS') {
        if (tituloModal) tituloModal.innerHTML = '<i class="fas fa-business-time" style="color:var(--ccol-green-bright);"></i> Lançar Banco de Horas';
        if (labelDataInicio) labelDataInicio.innerText = 'Data de Ocorrência *';
        setDisplaySafe('grupoDiasAtestado', 'none');
        setDisplaySafe('grupoHorasAusencia', 'block');
        setDisplaySafe('grupoDataRetorno', 'none');
        setDisplaySafe('grupoMedicoNome', 'none');
        setDisplaySafe('grupoMedicoCrm', 'none');
        setDisplaySafe('grupoCid', 'none');
        setDisplaySafe('grupoAnexo', 'none');
        setDisplaySafe('grupoMotivo', 'block');
        if (lblMotivo) lblMotivo.innerText = 'Motivo (Crédito ou Débito) *';
    }

    const modal = document.getElementById('modalAbsenteismo');
    if (modal) {
        modal.classList.add('show');
        modal.style.display = 'flex';
    }
};

window.editarAbsenteismo = function(id) {
    const item = window.listaAbsenteismo.find(x => String(x.id) === String(id));
    if (!item) return;

    window.abrirModalAbsenteismo(item.tipo_registro);

    const setValueSafe = (elementId, val) => { const el = document.getElementById(elementId); if (el) el.value = val; };
    const setHtmlSafe = (elementId, val) => { const el = document.getElementById(elementId); if (el) el.innerHTML = val; };

    setHtmlSafe('absModalTitulo', '<i class="fas fa-edit" style="color:var(--ccol-blue-bright);"></i> Editar Registro');
    setValueSafe('absEditId', item.id);
    setValueSafe('absColaborador', item.colaborador_id || '');
    setValueSafe('absDataInicio', window.normalizarDataIsoAbs(item.data_inicio) || '');
    setValueSafe('absDias', item.dias_afastamento || '');
    setValueSafe('absHoras', item.quantidade_horas || '');
    setValueSafe('absDataRetorno', window.normalizarDataIsoAbs(item.data_retorno) || '');
    setValueSafe('absCid', item.cid || '');
    setValueSafe('absMotivo', item.motivo || '');
    setValueSafe('absMedicoNome', item.medico_nome || '');
    setValueSafe('absMedicoCrm', item.medico_crm || '');
    setValueSafe('absObservacoes', item.observacoes || '');

    if (item.tipo_registro === 'ATESTADO') {
        const qtdDias = Number(item.dias_afastamento || 0);
        const alertaInss = document.getElementById('alertaAtestadoINSS');
        const alertaLongo = document.getElementById('alertaAtestadoLongoRH');
        if (alertaInss) alertaInss.style.display = qtdDias >= 15 ? 'block' : 'none';
        if (alertaLongo) alertaLongo.style.display = (qtdDias > 7 && qtdDias < 15) ? 'block' : 'none';
    }

    if (item.tipo_registro === 'LICENCA') {
        const selectLic = document.getElementById('absTipoLicencaSelect');
        if (selectLic) {
            const licencasPadrao = [
                'Licença Paternidade', 'Licença Maternidade', 'Licença Óbito',
                'Licença Casamento', 'Licença Não Remunerada', 'Licença Remunerada',
                'Doação de Sangue', 'Alistamento Militar'
            ];
            if (licencasPadrao.includes(item.motivo)) {
                selectLic.value = item.motivo;
                const gMot = document.getElementById('grupoMotivo');
                if (gMot) gMot.style.display = 'none';
            } else {
                selectLic.value = 'Outros';
                const gMot = document.getElementById('grupoMotivo');
                if (gMot) gMot.style.display = 'block';
            }
        }
    }

    if (item.tipo_registro === 'FALTA') {
        const selectClass = document.getElementById('absClassificacaoSelect');
        if (selectClass) {
            const motivosPadrao = ['Falta Injustificada', 'Falta Justificada', 'Troca de dia', 'Suspensão Disciplinar'];
            if (motivosPadrao.includes(item.motivo)) {
                selectClass.value = item.motivo;
                const gMot = document.getElementById('grupoMotivo');
                if (gMot) gMot.style.display = 'none';
            } else {
                selectClass.value = 'Outros';
                const gMot = document.getElementById('grupoMotivo');
                if (gMot) gMot.style.display = 'block';
            }
        }
        const btnAdd = document.getElementById('btnAdicionarMultiData');
        if (btnAdd) btnAdd.style.display = 'none';
        const cntMulti = document.getElementById('containerMultiDatas');
        if (cntMulti) cntMulti.style.display = 'none';
    }

    window.buscarDescricaoCidAbs();
    window.verificarConflitoNoModalAbs();
};

window.fecharModalAbsenteismo = function() {
    const modal = document.getElementById('modalAbsenteismo');
    if (modal) {
        modal.classList.remove('show');
        modal.style.display = 'none';
    }
};

window.verificarTipoLicencaOutros = function() {
    const select = document.getElementById('absTipoLicencaSelect');
    const grupoMotivo = document.getElementById('grupoMotivo');
    const inputMotivo = document.getElementById('absMotivo');

    if (!select || !grupoMotivo || !inputMotivo) return;

    if (select.value === 'Outros') {
        grupoMotivo.style.display = 'block';
        inputMotivo.value = '';
    } else {
        grupoMotivo.style.display = 'none';
        inputMotivo.value = select.value;
    }
};

window.verificarClassificacaoOutros = function() {
    const select = document.getElementById('absClassificacaoSelect');
    const grupoMotivo = document.getElementById('grupoMotivo');
    const inputMotivo = document.getElementById('absMotivo');

    if (!select || !grupoMotivo || !inputMotivo) return;

    if (select.value === 'Outros') {
        grupoMotivo.style.display = 'block';
        inputMotivo.value = '';
    } else {
        grupoMotivo.style.display = 'none';
        inputMotivo.value = select.value;
    }
};

window.calcularDataRetornoAbs = function() {
    const dataEl = document.getElementById('absDataInicio');
    const diasEl = document.getElementById('absDias');
    const retEl = document.getElementById('absDataRetorno');
    const tipoEl = document.getElementById('absTipoRegistro');
    const alertaInss = document.getElementById('alertaAtestadoINSS');
    const alertaLongo = document.getElementById('alertaAtestadoLongoRH');

    if (!dataEl || !diasEl || !retEl) return;

    const dataStr = window.normalizarDataIsoAbs(dataEl.value);
    const dias = parseInt(diasEl.value, 10);
    const ehAtestado = !tipoEl || tipoEl.value === 'ATESTADO';

    if (alertaInss) {
        alertaInss.style.display = (ehAtestado && !isNaN(dias) && dias >= 15) ? 'block' : 'none';
    }
    if (alertaLongo) {
        alertaLongo.style.display = (ehAtestado && !isNaN(dias) && dias > 7 && dias < 15) ? 'block' : 'none';
    }

    if (dataStr && !isNaN(dias) && dias > 0) {
        retEl.value = window.somarDiasIsoAbs(dataStr, dias);
    } else {
        retEl.value = '';
    }
};

window.salvarAbsenteismo = async function() {
    const colabEl = document.getElementById('absColaborador');
    const tipoEl = document.getElementById('absTipoRegistro');
    const motivoEl = document.getElementById('absMotivo');

    if (!colabEl || !tipoEl || !motivoEl) {
        alert('Erro: Formulário não carregado corretamente no módulo atual.');
        return;
    }

    const colaboradorId = colabEl.value;
    const tipo = tipoEl.value;
    const motivo = motivoEl.value;

    const editIdEl = document.getElementById('absEditId');
    const editId = editIdEl ? editIdEl.value : '';

    const dataIniEl = document.getElementById('absDataInicio');
    const dataInputVal = dataIniEl ? window.normalizarDataIsoAbs(dataIniEl.value) : '';

    let datasParaSalvar = [];

    if (tipo === 'FALTA' && !editId) {
        if (dataInputVal && !window.datasMultiplasFalta.includes(dataInputVal)) {
            datasParaSalvar.push(dataInputVal);
        }
        datasParaSalvar.push(...window.datasMultiplasFalta);

        if (datasParaSalvar.length === 0) {
            alert('Por favor, informe ao menos uma data de falta ou ausência.');
            return;
        }
    } else {
        if (!dataInputVal) {
            alert('Por favor, informe a Data da Ocorrência.');
            return;
        }
        datasParaSalvar.push(dataInputVal);
    }

    if (!colaboradorId || !motivo) {
        alert('Por favor, preencha o Colaborador e o Motivo.');
        return;
    }

    const ehAtestadoOuLicenca = (tipo === 'ATESTADO' || tipo === 'LICENCA');
    const diasInformados = ehAtestadoOuLicenca ? parseInt(document.getElementById('absDias')?.value, 10) : 1;
    if (ehAtestadoOuLicenca && (isNaN(diasInformados) || diasInformados < 1)) {
        alert('Por favor, informe a Quantidade de Dias (mínimo 1).');
        return;
    }

    // TRAVA RÍGIDA: impede gravar se houver duplicidade exata ou sobreposição de período
    const conflitos = window.buscarConflitosParaLancamento(colaboradorId, tipo, datasParaSalvar, diasInformados, editId);
    if (conflitos.length > 0) {
        const resumoLista = conflitos.slice(0, 5).map(c => {
            const per = c.intEx.inicio === c.intEx.fim
                ? window.formatarDataAbs(c.intEx.inicio)
                : `${window.formatarDataAbs(c.intEx.inicio)} a ${window.formatarDataAbs(c.intEx.fim)}`;
            return `• ${window.nomeAmigavelTipoAbs(c.existente.tipo_registro)} em ${per} (${c.existente.motivo || 'Sem motivo'})`;
        }).join('\n');

        if (typeof Swal !== 'undefined') {
            await Swal.fire({
                icon: 'error',
                title: 'Lançamento Bloqueado (Duplicidade)',
                html: `<div style="text-align:left; font-size:0.9rem; line-height:1.5;">
                    Este colaborador já possui lançamento no mesmo período:<br><br>
                    <pre style="white-space:pre-wrap; font-family:inherit; background:rgba(0,0,0,0.28); padding:10px; border-radius:6px; color:#fecaca; margin:0;">${window.escaparHtmlCidAbs(resumoLista)}</pre>
                    <br>Edite o registro existente ou corrija a data para continuar.
                </div>`,
                confirmButtonText: 'Entendi',
                confirmButtonColor: '#3b82f6',
                background: '#1e293b',
                color: '#fff'
            });
        } else {
            alert(`BLOQUEADO: Já existe lançamento para este colaborador na mesma data/período:\n\n${resumoLista}\n\nEdite o registro existente ou corrija a data.`);
        }
        return;
    }

    const btnSalvar = document.getElementById('btnSalvarAbsenteismo');
    const txtOriginal = btnSalvar ? btnSalvar.innerHTML : 'Gravar';
    if (btnSalvar) {
        btnSalvar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processando...';
        btnSalvar.disabled = true;
    }

    let anexoUrlFinal = null;
    const fileInput = document.getElementById('absAnexo');

    try {
        if (ehAtestadoOuLicenca && fileInput && fileInput.files.length > 0) {
            const file = fileInput.files[0];
            const fileExt = file.name.split('.').pop();
            const prefixo = tipo === 'LICENCA' ? 'licenca' : 'colab';
            const fileName = `${Date.now()}_${prefixo}${colaboradorId}.${fileExt}`;

            const { error } = await window.supabaseClient.storage.from('atestados').upload(fileName, file, { upsert: true });
            if (error) throw error;

            const { data: publicUrlData } = window.supabaseClient.storage.from('atestados').getPublicUrl(fileName);
            anexoUrlFinal = publicUrlData.publicUrl;
        }

        const getValSafe = (id, isNum = false, isFloat = false) => {
            const el = document.getElementById(id);
            if (!el) return isNum || isFloat ? (isFloat ? 0 : null) : null;
            if (isNum) return parseInt(el.value, 10) || null;
            if (isFloat) return parseFloat(el.value) || 0;
            return el.value;
        };

        const diasAfastamento = ehAtestadoOuLicenca ? (getValSafe('absDias', true) || 1) : null;
        const dataRetornoCalculada = ehAtestadoOuLicenca
            ? (window.somarDiasIsoAbs(dataInputVal, diasAfastamento) || window.normalizarDataIsoAbs(getValSafe('absDataRetorno')) || null)
            : null;
        const precisaAutorizacaoRH = tipo === 'ATESTADO' && diasAfastamento > 7;
        const ehINSS = tipo === 'ATESTADO' && diasAfastamento >= 15;

        if (editId) {
            const regAntigo = window.listaAbsenteismo.find(x => String(x.id) === String(editId));
            const dadosUpdate = {
                colaborador_id: colaboradorId,
                tipo_registro: tipo,
                data_inicio: dataInputVal,
                dias_afastamento: diasAfastamento,
                data_retorno: dataRetornoCalculada,
                quantidade_horas: !ehAtestadoOuLicenca ? getValSafe('absHoras', false, true) : 0,
                cid: tipo === 'ATESTADO' ? (getValSafe('absCid') || '').toUpperCase() : null,
                motivo: motivo,
                observacoes: getValSafe('absObservacoes') || '',
                medico_nome: tipo === 'ATESTADO' ? getValSafe('absMedicoNome') : null,
                medico_crm: tipo === 'ATESTADO' ? getValSafe('absMedicoCrm') : null,
                requer_autorizacao_rh: precisaAutorizacaoRH,
                afastamento_inss: ehINSS
            };

            if (precisaAutorizacaoRH) {
                dadosUpdate.status_retorno_rh = (regAntigo && regAntigo.status_retorno_rh) ? regAntigo.status_retorno_rh : 'Aguardando RH';
            } else {
                dadosUpdate.status_retorno_rh = null;
                dadosUpdate.observacao_retorno_rh = null;
                dadosUpdate.autorizado_retorno_por = null;
                dadosUpdate.autorizado_retorno_em = null;
            }

            if (anexoUrlFinal) dadosUpdate.anexo_url = anexoUrlFinal;

            await window.supabaseClient.from('rh_absenteismo').update(dadosUpdate).eq('id', editId);

            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria('RH', 'Absenteísmo', `Edição de registro (ID: ${editId})`, 'Info');
            }
        } else {
            for (const dataOcorrencia of datasParaSalvar) {
                const dados = {
                    colaborador_id: colaboradorId,
                    tipo_registro: tipo,
                    data_inicio: window.normalizarDataIsoAbs(dataOcorrencia),
                    dias_afastamento: diasAfastamento,
                    data_retorno: dataRetornoCalculada,
                    quantidade_horas: !ehAtestadoOuLicenca ? getValSafe('absHoras', false, true) : 0,
                    cid: tipo === 'ATESTADO' ? (getValSafe('absCid') || '').toUpperCase() : null,
                    motivo: motivo,
                    status_rh: tipo === 'FALTA' ? 'Pendente' : null,
                    observacoes: getValSafe('absObservacoes') || '',
                    medico_nome: tipo === 'ATESTADO' ? getValSafe('absMedicoNome') : null,
                    medico_crm: tipo === 'ATESTADO' ? getValSafe('absMedicoCrm') : null,
                    anexo_url: anexoUrlFinal,
                    requer_autorizacao_rh: precisaAutorizacaoRH,
                    status_retorno_rh: precisaAutorizacaoRH ? 'Aguardando RH' : null,
                    afastamento_inss: ehINSS
                };

                await db.addAbsenteismo(dados);
            }

            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria('RH', 'Absenteísmo', `Lançamento de ${tipo} efetuado para ${ehAtestadoOuLicenca ? diasAfastamento : datasParaSalvar.length} dia(s)`, 'Alerta');
            }
        }

        window.fecharModalAbsenteismo();

        if (document.getElementById('tbAbsenteismo')) {
            await window.carregarAbsenteismo();
        } else {
            alert('Registro salvo com sucesso!');
            if (typeof window.renderizarTabelaEscala === 'function') {
                window.renderizarTabelaEscala();
            }
        }
    } catch (e) {
        console.error(e);
        alert('Erro ao salvar registro. Verifique os campos e conexão.');
    } finally {
        if (btnSalvar) {
            btnSalvar.innerHTML = txtOriginal;
            btnSalvar.disabled = false;
        }
    }
};

// =====================================================
// ANEXO INTELIGENTE (PERÍODO CONSECUTIVO + UNIFICAÇÃO)
// =====================================================
window.alternarModoAnexoPeriodoAbs = function() {
    const modo = document.querySelector('input[name="modoAnexoPeriodoAbs"]:checked')?.value || 'ANEXAR_TODOS';
    const camposUnif = document.getElementById('camposUnificarAtestadoAnexo');
    if (camposUnif) {
        camposUnif.style.display = modo === 'UNIFICAR_ATESTADO' ? 'grid' : 'none';
    }
};

window.abrirModalAnexoAbs = function(id) {
    const inputAnexoId = document.getElementById('absAnexoId');
    const inputAnexoFile = document.getElementById('fileAnexoAbs');
    const modalAnexo = document.getElementById('modalAnexoAbs');
    const blocoPeriodo = document.getElementById('blocoPeriodoDetectadoAnexo');
    const listaDiasEl = document.getElementById('listaDiasPeriodoAnexo');
    const tituloPeriodoEl = document.getElementById('tituloPeriodoDetectadoAnexo');
    const camposUnif = document.getElementById('camposUnificarAtestadoAnexo');

    if (inputAnexoId) inputAnexoId.value = id;
    if (inputAnexoFile) inputAnexoFile.value = '';

    const radioPadrao = document.querySelector('input[name="modoAnexoPeriodoAbs"][value="ANEXAR_TODOS"]');
    if (radioPadrao) radioPadrao.checked = true;
    if (camposUnif) camposUnif.style.display = 'none';
    if (document.getElementById('anexoUnifMedico')) document.getElementById('anexoUnifMedico').value = '';
    if (document.getElementById('anexoUnifCid')) document.getElementById('anexoUnifCid').value = '';
    if (document.getElementById('anexoUnifMotivo')) document.getElementById('anexoUnifMotivo').value = '';

    const periodo = window.mapaPeriodosConsecutivosAbs[id];
    if (periodo && periodo.quantidadeRegistros >= 2 && blocoPeriodo && listaDiasEl) {
        const nomeColab = periodo.itens[0]?.rh_colaboradores?.nome || 'Colaborador';
        if (tituloPeriodoEl) {
            tituloPeriodoEl.textContent = `Período consecutivo detectado: ${window.formatarDataAbs(periodo.inicio)} a ${window.formatarDataAbs(periodo.fim)} (${periodo.totalDias} dias)`;
        }

        listaDiasEl.innerHTML = periodo.itens.map(it => {
            const checked = !it.anexo_url || String(it.id) === String(id) ? 'checked' : '';
            const statusAnexo = it.anexo_url
                ? '<span style="color:#4ade80; font-size:0.72rem;"><i class="fas fa-check"></i> Já tem anexo</span>'
                : '<span style="color:#f59e0b; font-size:0.72rem;">Sem anexo</span>';
            return `
                <label class="abs-periodo-item" style="cursor:pointer;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <input type="checkbox" class="chkDiaPeriodoAnexo" value="${it.id}" ${checked}>
                        <span><strong>${window.formatarDataAbs(it.data_inicio)}</strong> (${window.obterDiaSemanaCurtoAbs(it.data_inicio)}) — ${window.nomeAmigavelTipoAbs(it.tipo_registro)}</span>
                    </div>
                    ${statusAnexo}
                </label>
            `;
        }).join('');

        const subEl = document.getElementById('subtituloModalAnexoAbs');
        if (subEl) {
            subEl.innerHTML = `Colaborador: <strong style="color:#fff;">${window.escaparHtmlCidAbs(nomeColab)}</strong>. Envie o arquivo uma única vez para aplicar ao período.`;
        }
        blocoPeriodo.style.display = 'block';
    } else {
        if (blocoPeriodo) blocoPeriodo.style.display = 'none';
        const subEl = document.getElementById('subtituloModalAnexoAbs');
        if (subEl) {
            subEl.textContent = 'Selecione um arquivo (PDF ou Imagem) para anexar a este registro de absenteísmo.';
        }
    }

    if (modalAnexo) {
        modalAnexo.classList.add('show');
        modalAnexo.style.display = 'flex';
    }
};

window.fecharModalAnexoAbs = function() {
    const modal = document.getElementById('modalAnexoAbs');
    if (modal) {
        modal.classList.remove('show');
        modal.style.display = 'none';
    }
};

window.salvarAnexoAbs = async function() {
    const inputId = document.getElementById('absAnexoId');
    const fileInput = document.getElementById('fileAnexoAbs');

    if (!inputId || !fileInput || fileInput.files.length === 0) {
        alert('Selecione um arquivo (PDF ou Imagem) para anexar.');
        return;
    }

    const idPrincipal = inputId.value;
    const blocoPeriodoVisivel = document.getElementById('blocoPeriodoDetectadoAnexo')?.style.display !== 'none';
    let idsSelecionados = [idPrincipal];

    if (blocoPeriodoVisivel) {
        const marcados = Array.from(document.querySelectorAll('.chkDiaPeriodoAnexo:checked')).map(el => el.value);
        if (marcados.length === 0) {
            alert('Marque ao menos um dia do período para aplicar o anexo.');
            return;
        }
        idsSelecionados = marcados;
    }

    const modo = blocoPeriodoVisivel
        ? (document.querySelector('input[name="modoAnexoPeriodoAbs"]:checked')?.value || 'ANEXAR_TODOS')
        : 'ANEXAR_TODOS';

    const btnSalvar = document.getElementById('btnSalvarAnexoAbs');
    const txtOriginal = btnSalvar ? btnSalvar.innerHTML : 'Salvar Anexo';

    if (btnSalvar) {
        btnSalvar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Enviando...';
        btnSalvar.disabled = true;
    }

    try {
        const file = fileInput.files[0];
        const fileExt = file.name.split('.').pop();
        const fileName = `${Date.now()}_abs_${idPrincipal}.${fileExt}`;

        const { error: uploadError } = await window.supabaseClient.storage.from('atestados').upload(fileName, file, { upsert: true });
        if (uploadError) throw uploadError;

        const { data: publicUrlData } = window.supabaseClient.storage.from('atestados').getPublicUrl(fileName);
        const anexoUrlFinal = publicUrlData.publicUrl;

        if (modo === 'UNIFICAR_ATESTADO' && idsSelecionados.length >= 2) {
            const itensSelecionados = (window.listaAbsenteismo || [])
                .filter(it => idsSelecionados.includes(String(it.id)))
                .sort((a, b) => window.normalizarDataIsoAbs(a.data_inicio).localeCompare(window.normalizarDataIsoAbs(b.data_inicio)));

            const primeiro = itensSelecionados[0];
            let maiorFim = window.obterIntervaloRegistroAbs(primeiro).fim;
            itensSelecionados.forEach(it => {
                const iv = window.obterIntervaloRegistroAbs(it);
                if (iv.fim > maiorFim) maiorFim = iv.fim;
            });

            const dataInicioUnif = window.normalizarDataIsoAbs(primeiro.data_inicio);
            const totalDias = Math.max(1, window.diferencaDiasIsoAbs(dataInicioUnif, maiorFim) + 1);
            const dataRetornoUnif = window.somarDiasIsoAbs(maiorFim, 1);
            const precisaAutRH = totalDias > 7;
            const ehINSS = totalDias >= 15;

            const medicoInformado = (document.getElementById('anexoUnifMedico')?.value || '').trim();
            const cidInformado = (document.getElementById('anexoUnifCid')?.value || '').trim().toUpperCase();
            const motivoInformado = (document.getElementById('anexoUnifMotivo')?.value || '').trim();

            const payloadUnificado = {
                tipo_registro: 'ATESTADO',
                data_inicio: dataInicioUnif,
                dias_afastamento: totalDias,
                data_retorno: dataRetornoUnif,
                anexo_url: anexoUrlFinal,
                status_rh: null,
                requer_autorizacao_rh: precisaAutRH,
                status_retorno_rh: precisaAutRH ? (primeiro.status_retorno_rh || 'Aguardando RH') : null,
                afastamento_inss: ehINSS
            };

            if (medicoInformado) payloadUnificado.medico_nome = medicoInformado;
            if (cidInformado) payloadUnificado.cid = cidInformado;
            if (motivoInformado) payloadUnificado.motivo = motivoInformado;

            const { error: errUpdate } = await window.supabaseClient
                .from('rh_absenteismo')
                .update(payloadUnificado)
                .eq('id', primeiro.id);
            if (errUpdate) throw errUpdate;

            const idsParaRemover = itensSelecionados.slice(1).map(it => it.id);
            if (idsParaRemover.length > 0) {
                const { error: errDel } = await window.supabaseClient
                    .from('rh_absenteismo')
                    .delete()
                    .in('id', idsParaRemover);
                if (errDel) throw errDel;
            }

            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria('RH', 'Absenteísmo', `Período de ${totalDias} dias (${window.formatarDataAbs(dataInicioUnif)} a ${window.formatarDataAbs(maiorFim)}) unificado em 1 único Atestado com anexo.`, 'Info');
            }
        } else {
            const { error: updateError } = await window.supabaseClient
                .from('rh_absenteismo')
                .update({ anexo_url: anexoUrlFinal })
                .in('id', idsSelecionados);
            if (updateError) throw updateError;

            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria('RH', 'Absenteísmo', `Anexo aplicado em ${idsSelecionados.length} lançamento(s) do período.`, 'Info');
            }
        }

        window.fecharModalAnexoAbs();
        if (typeof window.carregarAbsenteismo === 'function') {
            await window.carregarAbsenteismo();
        }

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: modo === 'UNIFICAR_ATESTADO' ? 'Período Unificado!' : 'Anexo Salvo!',
                text: modo === 'UNIFICAR_ATESTADO'
                    ? 'Os dias foram consolidados em 1 único Atestado com o anexo.'
                    : `Anexo aplicado com sucesso em ${idsSelecionados.length} registro(s).`,
                timer: 2200,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#fff'
            });
        } else {
            alert('Anexo salvo com sucesso!');
        }
    } catch (e) {
        console.error("Erro ao enviar anexo:", e);
        alert('Erro ao enviar o anexo. Tente novamente.');
    } finally {
        if (btnSalvar) {
            btnSalvar.innerHTML = txtOriginal;
            btnSalvar.disabled = false;
        }
    }
};

// =====================================================
// MODAL VISUALIZADOR DE ANEXO EMBUTIDO (IFRAME PDF / IMAGEM)
// =====================================================
window.abrirModalVisualizarAnexoAbs = function(url, nomeColab = 'Comprovante') {
    if (!url) return;
    const modal = document.getElementById('modalVisualizarAnexoAbs');
    const corpo = document.getElementById('corpoVisualizarAnexoAbs');
    const titulo = document.getElementById('tituloVisualizarAnexoAbs');
    const btnBaixar = document.getElementById('btnBaixarAnexoAbs');

    const urlLimpa = String(url).trim();
    const ehImagem = /\.(png|jpe?g|gif|webp|bmp)(\?|$)/i.test(urlLimpa);

    if (titulo) {
        titulo.innerHTML = `<i class="fas ${ehImagem ? 'fa-image' : 'fa-file-pdf'}" style="color: var(--ccol-blue-bright);"></i> Comprovante — ${window.escaparHtmlCidAbs(nomeColab)}`;
    }
    if (btnBaixar) btnBaixar.href = urlLimpa;

    if (corpo) {
        if (ehImagem) {
            corpo.innerHTML = `<img src="${window.escaparHtmlCidAbs(urlLimpa)}" alt="Comprovante" style="max-width:100%; max-height:100%; object-fit:contain; border-radius:6px; display:block;">`;
        } else {
            corpo.innerHTML = `<iframe src="${window.escaparHtmlCidAbs(urlLimpa)}" style="width:100%; height:100%; border:none; border-radius:6px; background:#fff;" title="Visualizador de Comprovante"></iframe>`;
        }
    }

    if (modal) {
        modal.classList.add('show');
        modal.style.display = 'flex';
    }
};

window.fecharModalVisualizarAnexoAbs = function() {
    const modal = document.getElementById('modalVisualizarAnexoAbs');
    const corpo = document.getElementById('corpoVisualizarAnexoAbs');
    if (corpo) corpo.innerHTML = '';
    if (modal) {
        modal.classList.remove('show');
        modal.style.display = 'none';
    }
};

// =====================================================
// MODAL DE ACOMPANHAMENTO E AUTORIZAÇÃO DE RETORNO (RH)
// =====================================================
window.abrirModalAutorizacaoRetornoRH = function(id) {
    const item = window.listaAbsenteismo.find(x => String(x.id) === String(id));
    if (!item) return;

    const nome = item.rh_colaboradores ? item.rh_colaboradores.nome : 'Colaborador';
    const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}] ` : '';
    const dataRet = item.data_retorno ? window.formatarDataAbs(item.data_retorno) : '-';
    const porSoma60 = window.ehAtestadoINSSPorSoma60(item);
    const infoSoma = window.mapaInss60DiasAbs?.porRegistroId?.[item.id] || null;
    const tagInss = window.ehAtestadoINSS(item) ? ` ${window.gerarBadgeINSS(porSoma60, infoSoma)}` : '';

    document.getElementById('rhRetornoAbsId').value = item.id;
    document.getElementById('rhRetornoStatus').value = window.obterStatusRetornoRH(item);
    document.getElementById('rhRetornoObservacao').value = item.observacao_retorno_rh || '';

    const resumoEl = document.getElementById('rhRetornoResumoColab');
    if (resumoEl) {
        resumoEl.innerHTML = `
            <div style="font-size:0.95rem; font-weight:800; color:#fff; margin-bottom:4px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">${mat}${nome}${tagInss}</div>
            <div><strong>Período:</strong> ${window.formatarDataAbs(item.data_inicio)} — <strong>${item.dias_afastamento} dias</strong> (Retorno previsto: ${dataRet})</div>
            <div><strong>CID / Motivo:</strong> ${item.cid || 'N/A'} — ${item.motivo || '-'}</div>
        `;
    }

    const infoAud = document.getElementById('rhRetornoInfoAuditoria');
    if (infoAud) {
        if (item.autorizado_retorno_por && item.autorizado_retorno_em) {
            const dt = new Date(item.autorizado_retorno_em).toLocaleDateString('pt-BR') + ' às ' + new Date(item.autorizado_retorno_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            infoAud.innerHTML = `<i class="fas fa-shield-alt"></i> Última autorização registrada por <strong>${item.autorizado_retorno_por}</strong> em ${dt}.`;
            infoAud.style.display = 'block';
        } else {
            infoAud.style.display = 'none';
        }
    }

    const modal = document.getElementById('modalAutorizacaoRetornoRH');
    if (modal) {
        modal.classList.add('show');
        modal.style.display = 'flex';
    }
};

window.fecharModalAutorizacaoRetornoRH = function() {
    const modal = document.getElementById('modalAutorizacaoRetornoRH');
    if (modal) {
        modal.classList.remove('show');
        modal.style.display = 'none';
    }
};

window.salvarAutorizacaoRetornoRH = async function() {
    const id = document.getElementById('rhRetornoAbsId')?.value;
    const novoStatus = document.getElementById('rhRetornoStatus')?.value;
    const obs = (document.getElementById('rhRetornoObservacao')?.value || '').trim();

    if (!id || !novoStatus) return;

    const btn = document.getElementById('btnSalvarAutorizacaoRetornoRH');
    const htmlOrig = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';
    }

    try {
        const nomeUsuario = (typeof currentUser !== 'undefined' && currentUser)
            ? (currentUser.nome || currentUser.name || currentUser.email || 'RH')
            : 'RH';

        const payload = {
            requer_autorizacao_rh: true,
            status_retorno_rh: novoStatus,
            observacao_retorno_rh: obs || null
        };

        if (novoStatus === 'Autorizado') {
            payload.autorizado_retorno_por = nomeUsuario;
            payload.autorizado_retorno_em = new Date().toISOString();
        } else {
            payload.autorizado_retorno_por = null;
            payload.autorizado_retorno_em = null;
        }

        const { error } = await window.supabaseClient
            .from('rh_absenteismo')
            .update(payload)
            .eq('id', id);

        if (error) throw error;

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('RH', 'Absenteísmo', `Acompanhamento de retorno (> 7 dias) ID ${id} atualizado para "${novoStatus}"`, novoStatus === 'Autorizado' ? 'Info' : 'Alerta');
        }

        window.fecharModalAutorizacaoRetornoRH();
        await window.carregarAbsenteismo();

        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'success',
                title: novoStatus === 'Autorizado' ? 'Retorno Autorizado!' : 'Acompanhamento Atualizado!',
                text: `Situação registrada como "${novoStatus}".`,
                timer: 2000,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#fff'
            });
        }
    } catch (e) {
        console.error('Erro ao salvar acompanhamento RH:', e);
        alert('Erro ao salvar acompanhamento do RH. Verifique se as colunas foram criadas no Supabase.');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = htmlOrig;
        }
    }
};