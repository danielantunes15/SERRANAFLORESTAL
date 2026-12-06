console.log("Módulo de Absenteísmo e Relatórios carregado com sucesso!");

window.listaAbsenteismo = [];
window.listaRelatorioFiltrada = [];
window.listaParaSelectColaboradores = [];
window.listaConvocadosExtraBH = []; 
window.graficoEvolucaoAbs = null;
window.graficoCidAbs = null;
window.abaAtualAbsenteismo = 'todos';
window.filtroAcompanhamentoRH = 'PENDENTES';
window.filtroINSS = 'ATIVOS';
window.datasMultiplasFalta = [];

window.dicionarioCid = {
    "A09": "Diarreia e gastroenterite", "A90": "Dengue [dengue clássico]",
    "B30": "Infecção por vírus (Geral)", "B34": "Doença por vírus, não especificada (Virose)",
    "B34.2": "Infecção por coronavírus (COVID-19)", "F32": "Episódios depressivos",
    "F33": "Transtorno depressivo recorrente", "F41": "Outros transtornos ansiosos",
    "F43": "Reação ao stress grave e adaptação", "G43": "Enxaqueca",
    "H10": "Conjuntivite", "H11": "Outros transtornos da conjuntiva",
    "J00": "Nasofaringite aguda (Resfriado)", "J01": "Sinusite aguda",
    "J02": "Faringite aguda", "J03": "Amigdalite aguda",
    "J04": "Laringite e traqueíte agudas", "J06": "Infecções agudas das vias aéreas",
    "J11": "Influenza (Gripe)", "J20": "Bronquite aguda",
    "K04": "Doenças da polpa dentária (Odontológico)", "K29": "Gastrite e duodenite",
    "K52": "Gastroenterite e colite", "M54": "Dorsalgia (Dor nas costas)",
    "M54.4": "Lumbago com ciática", "M54.5": "Dor lombar baixa",
    "M65": "Sinovite e tenossinovite", "M75": "Lesões do ombro",
    "M79": "Mialgia / Transtornos dos tecidos moles", "N39": "Outros transtornos do trato urinário",
    "O20": "Hemorragia do início da gravidez", "R10": "Dor abdominal e pélvica",
    "R11": "Náusea e vômitos", "R50": "Febre de origem desconhecida",
    "R51": "Cefaleia (Dor de cabeça)", "R52": "Dor, não classificada em outra parte",
    "S62": "Fratura ao nível do punho e da mão", "S93": "Luxação, entorse e distensão",
    "Z02": "Exame para fins administrativos (Ocupacional)", "Z30": "Exame geral e investigação",
    "Z76": "Acompanhamento de Familiar"
};

window.buscarDescricaoCidAbs = function() {
    const inputCid = document.getElementById('absCid');
    const labelDesc = document.getElementById('absCidDescricao');
    const inputMotivo = document.getElementById('absMotivo');
    
    if (!inputCid || !labelDesc || !inputMotivo) return;
    
    let val = inputCid.value.toUpperCase().trim();
    if (val.length < 3) {
        labelDesc.innerText = '';
        return;
    }

    let descricao = window.dicionarioCid[val] || window.dicionarioCid[val.substring(0,3)];
    if (!descricao) {
        const letra = val.charAt(0);
        const categorias = {
            'A': 'Doenças Infecciosas', 'B': 'Doenças Infecciosas/Virais',
            'C': 'Oncologia', 'D': 'Doenças do Sangue', 'E': 'Doenças Endócrinas',
            'F': 'Transtornos Mentais', 'G': 'Doenças do Sistema Nervoso', 'H': 'Doenças do Olho/Ouvido',
            'I': 'Doenças do Aparelho Circulatório', 'J': 'Doenças do Aparelho Respiratório',
            'K': 'Doenças do Aparelho Digestivo', 'M': 'Doenças do Sistema Osteomuscular',
            'N': 'Doenças Geniturinárias', 'R': 'Sintomas e Achados Anormais', 'S': 'Traumatismos'
        };
        if (categorias[letra]) descricao = categorias[letra] + ' (Especifique o motivo)';
    }

    if (descricao) {
        labelDesc.innerHTML = `<i class="fas fa-check-circle"></i> ${descricao}`;
        if (inputMotivo.value.trim() === '' && !descricao.includes('Especifique')) {
            inputMotivo.value = descricao;
        }
    } else {
        labelDesc.innerHTML = `<span style="color:#f59e0b;"><i class="fas fa-info-circle"></i> CID não mapeado.</span>`;
    }
};

window.initRHAbsenteismo = async function() {
    await window.carregarListaBaseColaboradores();
    await window.carregarAbsenteismo();
    
    window.addEventListener('resize', function() {
        if (window.graficoEvolucaoAbs) window.graficoEvolucaoAbs.resize();
        if (window.graficoCidAbs) window.graficoCidAbs.resize();
    });
};

window.carregarListaBaseColaboradores = async function() {
    try {
        const dados = await db.getColaboradores();
        window.colaboradoresAtivos = dados.filter(c => c.status !== 'Inativo' && c.status !== 'Desligado');
        window.listaParaSelectColaboradores = window.colaboradoresAtivos;
        
        const setoresUnicos = [...new Set(window.colaboradoresAtivos.map(c => c.setor || c.departamento || c.cargo).filter(Boolean))].sort();
        const selSetor = document.getElementById('filtroRapidoSetor');
        
        if (selSetor) {
            let optionsSetor = '<option value="" style="background: #1e293b; color: #fff;">Todos os Setores</option>';
            setoresUnicos.forEach(s => {
                optionsSetor += `<option value="${s}" style="background: #1e293b; color: #fff;">${s}</option>`;
            });
            selSetor.innerHTML = optionsSetor;
        }

        const selRel = document.getElementById('relColaborador');
        const selRapido = document.getElementById('filtroRapidoColab');
        
        let optionsHTML = '<option value="TODOS" style="background: #1e293b; color: #fff;">Todos os Colaboradores</option>';
        let optionsRapidoHTML = '<option value="" style="background: #1e293b; color: #fff;">Todos os Colaboradores</option>';
        
        window.colaboradoresAtivos.forEach(c => {
            const mat = c.cod_funcionario ? String(c.cod_funcionario).padStart(4,'0') : '-';
            optionsHTML += `<option value="${c.id}" style="background: #1e293b; color: #fff;">${c.nome} [${mat}]</option>`;
            optionsRapidoHTML += `<option value="${c.id}" style="background: #1e293b; color: #fff;">${c.nome} [${mat}]</option>`;
        });

        if(selRel) selRel.innerHTML = optionsHTML;
        if(selRapido) selRapido.innerHTML = optionsRapidoHTML;
    } catch(e) {
        console.error("Erro ao puxar colaboradores:", e);
    }
};

window.carregarAbsenteismo = async function() {
    try {
        const tbody = document.getElementById('tbAbsenteismo');
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;"><i class="fas fa-spinner fa-spin"></i> Carregando registros...</td></tr>`;
        
        window.listaAbsenteismo = await db.getAbsenteismo();
        window.listaRelatorioFiltrada = window.listaAbsenteismo;
        
        try {
            const { data } = await window.supabaseClient.from('rh_banco_horas')
                .select('id, data_extra, caminhao_placa, turno, created_at, motorista_id, rh_colaboradores(nome, cod_funcionario)')
                .order('created_at', { ascending: false });
            window.listaConvocadosExtraBH = data || [];
        } catch(errBH) {
            window.listaConvocadosExtraBH = [];
        }
        
        window.renderizarDashboardAbsenteismo();
        window.renderizarPainelINSS();
        window.renderizarPainelAcompanhamentoRH();
        window.renderizarTabelaAbsenteismo();
    } catch (e) {
        console.error(e);
        alert("Erro ao carregar dados de absenteísmo.");
    }
};

// =====================================================
// PAINEL INSS (ATESTADOS >= 15 DIAS) E ACOMPANHAMENTO RH (> 7 DIAS)
// =====================================================
function ehAtestadoINSS(item) {
    return item && item.tipo_registro === 'ATESTADO' && (Number(item.dias_afastamento || 0) >= 15 || item.afastamento_inss === true);
}

function ehAtestadoLongoRH(item) {
    return item && item.tipo_registro === 'ATESTADO' && Number(item.dias_afastamento || 0) > 7;
}

function obterStatusRetornoRH(item) {
    if (!ehAtestadoLongoRH(item)) return null;
    return item.status_retorno_rh || 'Aguardando RH';
}

function gerarBadgeINSS() {
    return `<span style="background: rgba(168, 85, 247, 0.22); color: #d8b4fe; border: 1px solid rgba(168, 85, 247, 0.55); padding: 3px 9px; border-radius: 12px; font-size: 0.72rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-hospital-user"></i> INSS</span>`;
}

function gerarBadgeStatusRetornoRH(status) {
    if (status === 'Autorizado') {
        return `<span style="background: rgba(16, 185, 129, 0.16); color: #4ade80; border: 1px solid rgba(16, 185, 129, 0.45); padding: 3px 9px; border-radius: 12px; font-size: 0.72rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-check-circle"></i> Retorno Autorizado</span>`;
    }
    if (status === 'Em Avaliação Médica') {
        return `<span style="background: rgba(59, 130, 246, 0.18); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.45); padding: 3px 9px; border-radius: 12px; font-size: 0.72rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-stethoscope"></i> Em Avaliação Médica</span>`;
    }
    return `<span style="background: rgba(239, 68, 68, 0.18); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.45); padding: 3px 9px; border-radius: 12px; font-size: 0.72rem; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;"><i class="fas fa-lock"></i> Aguardando RH</span>`;
}

window.mudarFiltroINSS = function(filtro) {
    window.filtroINSS = filtro;
    const btnAtivos = document.getElementById('btnFiltroInssAtivos');
    const btnTodos = document.getElementById('btnFiltroInssTodos');

    if (btnAtivos) btnAtivos.className = filtro === 'ATIVOS' ? 'btn-primary-blue' : 'btn-secondary-dark';
    if (btnTodos) btnTodos.className = filtro === 'TODOS' ? 'btn-primary-blue' : 'btn-secondary-dark';

    window.renderizarPainelINSS();
};

window.renderizarPainelINSS = function(listaBase) {
    const tbody = document.getElementById('tbAcompanhamentoINSS');
    const badgeTotal = document.getElementById('badgeTotalINSS');
    if (!tbody) return;

    const origem = Array.isArray(listaBase) ? listaBase : window.listaAbsenteismo;
    const todosINSS = origem.filter(ehAtestadoINSS);
    const ativosINSS = todosINSS.filter(item => obterStatusRetornoRH(item) !== 'Autorizado');

    if (badgeTotal) {
        badgeTotal.textContent = `${ativosINSS.length} pelo INSS`;
        badgeTotal.style.background = ativosINSS.length > 0 ? 'rgba(168, 85, 247, 0.25)' : 'rgba(16, 185, 129, 0.2)';
        badgeTotal.style.color = ativosINSS.length > 0 ? '#e9d5ff' : '#4ade80';
        badgeTotal.style.borderColor = ativosINSS.length > 0 ? 'rgba(168, 85, 247, 0.55)' : 'rgba(16, 185, 129, 0.45)';
    }

    const listaExibir = window.filtroINSS === 'ATIVOS' ? ativosINSS : todosINSS;

    if (listaExibir.length === 0) {
        const msg = window.filtroINSS === 'ATIVOS'
            ? 'Nenhum colaborador em afastamento pelo INSS (15+ dias) pendente de retorno.'
            : 'Nenhum atestado com 15 dias ou mais registrado.';
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#94a3b8; padding: 18px;">${msg}</td></tr>`;
        return;
    }

    tbody.innerHTML = '';
    listaExibir.forEach(item => {
        const nomeColaborador = item.rh_colaboradores ? item.rh_colaboradores.nome : '<span style="color:#ef4444;">Removido</span>';
        const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario
            ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}]`
            : '';
        const statusRetorno = obterStatusRetornoRH(item);
        const badgeStatus = gerarBadgeStatusRetornoRH(statusRetorno);
        const dataRetornoStr = item.data_retorno ? formatarData(item.data_retorno) : (item.data_fim ? formatarData(item.data_fim) : '-');

        const parecerHtml = item.observacao_retorno_rh
            ? `<div style="color:#e2e8f0; font-size:0.82rem;">${item.observacao_retorno_rh}</div>`
            : `<span style="color:#64748b; font-style:italic; font-size:0.8rem;">Sem parecer registrado</span>`;

        let auditoriaHtml = '';
        if (statusRetorno === 'Autorizado' && item.autorizado_retorno_por) {
            const dtAut = item.autorizado_retorno_em
                ? new Date(item.autorizado_retorno_em).toLocaleDateString('pt-BR') + ' ' + new Date(item.autorizado_retorno_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                : '';
            auditoriaHtml = `<div style="font-size:0.72rem; color:#4ade80; margin-top:3px;">Liberado por ${item.autorizado_retorno_por}${dtAut ? ` em ${dtAut}` : ''}</div>`;
        }

        const btnTexto = statusRetorno === 'Autorizado' ? 'Ver / Alterar' : 'Acompanhar / Liberar';
        const btnClasse = statusRetorno === 'Autorizado' ? 'btn-secondary-dark' : 'btn-primary-green';

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:left;">
                <b><span style="color:var(--text-secondary); font-size:0.8rem;">${mat}</span> ${nomeColaborador}</b>
            </td>
            <td>
                <div>${formatarData(item.data_inicio)} <i class="fas fa-arrow-right" style="font-size:0.7rem;"></i> <strong style="color:#d8b4fe;">${item.dias_afastamento} dias</strong></div>
                <div style="font-size:0.76rem; color:#60a5fa; margin-top:2px;">Retorno previsto: <strong>${dataRetornoStr}</strong></div>
            </td>
            <td style="text-align:left;">
                <strong style="color:var(--ccol-blue-bright);"><i class="fas fa-user-md"></i> ${item.medico_nome || '-'}</strong><br>
                <strong style="color:#f59e0b;">CID: ${item.cid || 'N/A'}</strong> - ${item.motivo || '-'}
            </td>
            <td>
                <div style="display:flex; flex-direction:column; gap:4px; align-items:flex-start;">
                    ${gerarBadgeINSS()}
                    ${badgeStatus}
                </div>
            </td>
            <td style="text-align:left;">
                ${parecerHtml}
                ${auditoriaHtml}
            </td>
            <td style="text-align:right; white-space:nowrap;">
                <button class="${btnClasse}" style="padding: 6px 12px; font-size: 0.76rem;" onclick="window.abrirModalAutorizacaoRetornoRH('${item.id}')">
                    <i class="fas fa-user-check"></i> ${btnTexto}
                </button>
            </td>
        `;
        tbody.appendChild(tr);
    });
};

window.mudarFiltroAcompanhamentoRH = function(filtro) {
    window.filtroAcompanhamentoRH = filtro;
    const btnPend = document.getElementById('btnFiltroAcompPendentes');
    const btnTodos = document.getElementById('btnFiltroAcompTodos');

    if (btnPend) btnPend.className = filtro === 'PENDENTES' ? 'btn-primary-blue' : 'btn-secondary-dark';
    if (btnTodos) btnTodos.className = filtro === 'TODOS' ? 'btn-primary-blue' : 'btn-secondary-dark';

    window.renderizarPainelAcompanhamentoRH();
};

window.renderizarPainelAcompanhamentoRH = function(listaBase) {
    const tbody = document.getElementById('tbAcompanhamentoRH');
    const badgePend = document.getElementById('badgePendentesRetornoRH');
    if (!tbody) return;

    const origem = Array.isArray(listaBase) ? listaBase : window.listaAbsenteismo;
    const todosLongos = origem.filter(ehAtestadoLongoRH);
    const pendentes = todosLongos.filter(item => obterStatusRetornoRH(item) !== 'Autorizado');

    if (badgePend) {
        badgePend.textContent = `${pendentes.length} pendente(s)`;
        badgePend.style.background = pendentes.length > 0 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)';
        badgePend.style.color = pendentes.length > 0 ? '#f87171' : '#4ade80';
        badgePend.style.borderColor = pendentes.length > 0 ? 'rgba(239, 68, 68, 0.45)' : 'rgba(16, 185, 129, 0.45)';
    }

    const listaExibir = window.filtroAcompanhamentoRH === 'PENDENTES' ? pendentes : todosLongos;

    if (listaExibir.length === 0) {
        const msg = window.filtroAcompanhamentoRH === 'PENDENTES'
            ? 'Nenhum colaborador com atestado acima de 7 dias aguardando autorização do RH.'
            : 'Nenhum atestado com mais de 7 dias registrado.';
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#94a3b8; padding: 18px;">${msg}</td></tr>`;
        return;
    }

    tbody.innerHTML = '';
    listaExibir.forEach(item => {
        const nomeColaborador = item.rh_colaboradores ? item.rh_colaboradores.nome : '<span style="color:#ef4444;">Removido</span>';
        const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario
            ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}]`
            : '';
        const statusRetorno = obterStatusRetornoRH(item);
        const badgeStatus = gerarBadgeStatusRetornoRH(statusRetorno);
        const badgeInssHtml = ehAtestadoINSS(item) ? `<div style="margin-bottom:4px;">${gerarBadgeINSS()}</div>` : '';

        const dataRetornoStr = item.data_retorno ? formatarData(item.data_retorno) : (item.data_fim ? formatarData(item.data_fim) : '-');
        const parecerHtml = item.observacao_retorno_rh
            ? `<div style="color:#e2e8f0; font-size:0.82rem;">${item.observacao_retorno_rh}</div>`
            : `<span style="color:#64748b; font-style:italic; font-size:0.8rem;">Sem parecer registrado</span>`;

        let auditoriaHtml = '';
        if (statusRetorno === 'Autorizado' && item.autorizado_retorno_por) {
            const dtAut = item.autorizado_retorno_em
                ? new Date(item.autorizado_retorno_em).toLocaleDateString('pt-BR') + ' ' + new Date(item.autorizado_retorno_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                : '';
            auditoriaHtml = `<div style="font-size:0.72rem; color:#4ade80; margin-top:3px;">Liberado por ${item.autorizado_retorno_por}${dtAut ? ` em ${dtAut}` : ''}</div>`;
        }

        const btnTexto = statusRetorno === 'Autorizado' ? 'Ver / Alterar' : 'Acompanhar / Liberar';
        const btnClasse = statusRetorno === 'Autorizado' ? 'btn-secondary-dark' : 'btn-primary-green';

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:left;">
                <b><span style="color:var(--text-secondary); font-size:0.8rem;">${mat}</span> ${nomeColaborador}</b>
            </td>
            <td>
                <div>${formatarData(item.data_inicio)} <i class="fas fa-arrow-right" style="font-size:0.7rem;"></i> <strong>${item.dias_afastamento} dias</strong></div>
                <div style="font-size:0.76rem; color:#60a5fa; margin-top:2px;">Retorno previsto: <strong>${dataRetornoStr}</strong></div>
            </td>
            <td style="text-align:left;">
                <strong style="color:var(--ccol-blue-bright);"><i class="fas fa-user-md"></i> ${item.medico_nome || '-'}</strong><br>
                <strong style="color:#f59e0b;">CID: ${item.cid || 'N/A'}</strong> - ${item.motivo || '-'}
            </td>
            <td>${badgeInssHtml}${badgeStatus}</td>
            <td style="text-align:left;">
                ${parecerHtml}
                ${auditoriaHtml}
            </td>
            <td style="text-align:right; white-space:nowrap;">
                <button class="${btnClasse}" style="padding: 6px 12px; font-size: 0.76rem;" onclick="window.abrirModalAutorizacaoRetornoRH('${item.id}')">
                    <i class="fas fa-user-check"></i> ${btnTexto}
                </button>
            </td>
        `;
        tbody.appendChild(tr);
    });
};

window.abrirModalAutorizacaoRetornoRH = function(id) {
    const item = window.listaAbsenteismo.find(x => String(x.id) === String(id));
    if (!item) return;

    const nome = item.rh_colaboradores ? item.rh_colaboradores.nome : 'Colaborador';
    const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}] ` : '';
    const dataRet = item.data_retorno ? formatarData(item.data_retorno) : '-';
    const tagInss = ehAtestadoINSS(item) ? ` ${gerarBadgeINSS()}` : '';

    document.getElementById('rhRetornoAbsId').value = item.id;
    document.getElementById('rhRetornoStatus').value = obterStatusRetornoRH(item);
    document.getElementById('rhRetornoObservacao').value = item.observacao_retorno_rh || '';

    const resumoEl = document.getElementById('rhRetornoResumoColab');
    if (resumoEl) {
        resumoEl.innerHTML = `
            <div style="font-size:0.95rem; font-weight:800; color:#fff; margin-bottom:4px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">${mat}${nome}${tagInss}</div>
            <div><strong>Período:</strong> ${formatarData(item.data_inicio)} — <strong>${item.dias_afastamento} dias</strong> (Retorno previsto: ${dataRet})</div>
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

window.mudarAbaAbsenteismo = function(aba) {
    window.abaAtualAbsenteismo = aba;
    
    const abas = ['todos', 'ATESTADO', 'LICENCA', 'FALTA', 'BANCO_HORAS', 'CONVOCADOS_EXTRA', 'relatorio'];
    abas.forEach(a => {
        const btn = document.getElementById('tabBtn_' + a);
        if(btn) {
            btn.className = (a === aba) ? 'btn-primary-blue' : 'btn-secondary-dark';
            if (a === 'relatorio' && aba !== 'relatorio') {
                btn.style.borderColor = 'var(--ccol-rust-bright)';
                btn.style.color = 'var(--ccol-rust-bright)';
                btn.style.background = 'transparent';
            }
            if (a === 'CONVOCADOS_EXTRA' && aba !== 'CONVOCADOS_EXTRA') {
                btn.style.borderColor = '#10b981';
                btn.style.color = '#10b981';
                btn.style.background = 'transparent';
            }
        }
    });

    const painelFiltro = document.getElementById('painelFiltrosRelatorio');
    if (aba === 'relatorio') {
        if(painelFiltro) painelFiltro.style.display = 'flex';
        window.gerarRelatorioAbsenteismo(); 
    } else {
        if(painelFiltro) painelFiltro.style.display = 'none';
        window.renderizarTabelaAbsenteismo();
    }
};

window.gerarRelatorioAbsenteismo = function() {
    const filtroColab = document.getElementById('relColaborador').value;
    const filtroInicio = document.getElementById('relDataInicio').value;
    const filtroFim = document.getElementById('relDataFim').value;
    const filtroTipo = document.getElementById('relTipo').value;

    let filtrados = window.listaAbsenteismo;

    if (filtroColab !== 'TODOS') {
        filtrados = filtrados.filter(x => x.colaborador_id === filtroColab);
    }
    if (filtroTipo !== 'TODOS') {
        filtrados = filtrados.filter(x => x.tipo_registro === filtroTipo);
    }
    if (filtroInicio) {
        const dtIni = new Date(filtroInicio + 'T00:00:00');
        filtrados = filtrados.filter(x => new Date(x.data_inicio + 'T00:00:00') >= dtIni);
    }
    if (filtroFim) {
        const dtFim = new Date(filtroFim + 'T23:59:59');
        filtrados = filtrados.filter(x => new Date(x.data_inicio + 'T00:00:00') <= dtFim);
    }

    window.listaRelatorioFiltrada = filtrados;
    window.renderizarTabelaAbsenteismo();
};

window.imprimirRelatorioAbsenteismo = function() {
    if (typeof window.jspdf === 'undefined') {
        alert("Biblioteca PDF (jsPDF) não carregada. Atualize a página.");
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape');

    doc.setFontSize(16);
    doc.setTextColor(41, 128, 185);
    doc.text("Relatório de Absenteísmo - Histórico Geral", 14, 20);

    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text(`Gerado em: ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR')}`, 14, 28);

    const colabSelect = document.getElementById('relColaborador');
    const nomeFiltro = colabSelect.options[colabSelect.selectedIndex].text;
    doc.text(`Filtro Aplicado: ${nomeFiltro}`, 14, 34);

    const bodyData = [];
    const lista = window.listaRelatorioFiltrada;

    lista.forEach(item => {
        const nome = item.rh_colaboradores ? item.rh_colaboradores.nome : 'Removido';
        const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario ? String(item.rh_colaboradores.cod_funcionario).padStart(4, '0') : '-';
        
        let tipoStr = item.tipo_registro;
        if(tipoStr === 'BANCO_HORAS') tipoStr = 'Banco Horas';
        if(tipoStr === 'LICENCA') tipoStr = 'Licença';
        if(ehAtestadoINSS(item)) tipoStr = 'ATESTADO (INSS)';

        let dataOcorrencia = formatarData(item.data_inicio);
        if ((item.tipo_registro === 'ATESTADO' || item.tipo_registro === 'LICENCA') && (item.data_retorno || item.data_fim)) {
            dataOcorrencia += ' até ' + formatarData(item.data_retorno || item.data_fim);
        }

        let duracao = '';
        if (item.tipo_registro === 'ATESTADO' || item.tipo_registro === 'LICENCA') duracao = `${item.dias_afastamento || 1} dia(s)`;
        else if (item.tipo_registro === 'FALTA') duracao = 'Falta/Ausência';
        else duracao = `${item.quantidade_horas}h`;

        let motivoCid = item.motivo || '-';
        if (item.tipo_registro === 'ATESTADO' && item.cid) {
            motivoCid = `[CID: ${item.cid}] ${motivoCid}`;
        }

        bodyData.push([mat, nome, tipoStr, dataOcorrencia, duracao, motivoCid]);
    });

    doc.autoTable({
        startY: 40,
        head: [['Matrícula', 'Colaborador', 'Tipo', 'Período / Data', 'Duração', 'Motivo / Detalhes']],
        body: bodyData,
        theme: 'grid',
        headStyles: { fillColor: [59, 130, 246] },
        styles: { fontSize: 9 }
    });

    doc.save(`Relatorio_Absenteismo_Serrana_${Date.now()}.pdf`);
};

window.renderizarDashboardAbsenteismo = function() {
    if (typeof echarts === 'undefined') return;

    let totalDiasPerdidos = 0;
    let mesAtualCount = 0;
    
    const hoje = new Date();
    const mesAtualStr = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
    
    const freqCid = {};
    const chavesMeses = [];
    const mesesLabels = [];

    for (let i = 5; i >= 0; i--) {
        const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
        const label = `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        mesesLabels.push(label);
        chavesMeses.push({ key: key, countOcorrencias: 0, countDias: 0 });
    }

    window.listaAbsenteismo.forEach(item => {
        const dias = parseInt(item.quantidade_horas > 0 ? (item.quantidade_horas / 8) : (item.dias_afastamento || 1)) || 1;
        totalDiasPerdidos += dias;

        if (item.data_inicio) {
            const [ano, mes] = item.data_inicio.split('-');
            const key = `${ano}-${mes}`;
            
            if (key === mesAtualStr) {
                mesAtualCount++;
            }

            const targetMes = chavesMeses.find(m => m.key === key);
            if (targetMes) {
                targetMes.countOcorrencias++;
                targetMes.countDias += dias;
            }
        }

        let chaveCid = item.cid ? item.cid.trim().toUpperCase() : (item.motivo ? item.motivo.trim() : 'Outros');
        if (chaveCid === '') chaveCid = 'Outros';
        
        let nomeParaGrafico = window.dicionarioCid[chaveCid] || window.dicionarioCid[chaveCid.substring(0,3)];
        if(nomeParaGrafico) {
            chaveCid = `${chaveCid} - ${nomeParaGrafico.split(' (')[0].substring(0, 20)}...`;
        }
        freqCid[chaveCid] = (freqCid[chaveCid] || 0) + 1;
    });

    const cidArray = Object.keys(freqCid).map(k => ({ name: k, value: freqCid[k] }));
    cidArray.sort((a,b) => b.value - a.value);
    
    const top1Cid = cidArray.length > 0 ? cidArray[0].name : 'Nenhum';
    const top5Cid = cidArray.slice(0, 5);

    if (document.getElementById('kpiTotalAbsenteismo')) document.getElementById('kpiTotalAbsenteismo').innerText = window.listaAbsenteismo.length;
    if (document.getElementById('kpiDiasPerdidos')) document.getElementById('kpiDiasPerdidos').innerText = totalDiasPerdidos;
    if (document.getElementById('kpiAbsenteismoMes')) document.getElementById('kpiAbsenteismoMes').innerText = mesAtualCount;
    if (document.getElementById('kpiTopCid')) {
        document.getElementById('kpiTopCid').innerText = top1Cid;
        document.getElementById('kpiTopCid').title = top1Cid;
    }

    const dataOcorrencias = chavesMeses.map(c => c.countOcorrencias);
    const dataDias = chavesMeses.map(c => c.countDias);

    const domEvolucao = document.getElementById('chartAbsenteismoEvolucao');
    if (domEvolucao) {
        if (window.graficoEvolucaoAbs) window.graficoEvolucaoAbs.dispose();
        window.graficoEvolucaoAbs = echarts.init(domEvolucao);

        window.graficoEvolucaoAbs.setOption({
            tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
            legend: { data: ['Dias Perdidos', 'Ocorrências'], textStyle: { color: '#9ca3af' } },
            grid: { left: '3%', right: '4%', bottom: '3%', top: '15%', containLabel: true },
            xAxis: { type: 'category', data: mesesLabels, axisLabel: { color: '#9ca3af' }, axisLine: { lineStyle: { color: '#374151' } } },
            yAxis: [{ type: 'value', name: 'Dias', axisLabel: { color: '#9ca3af' }, splitLine: { lineStyle: { color: '#374151', type: 'dashed' } } }, { type: 'value', name: 'Qtd', axisLabel: { color: '#9ca3af' }, splitLine: { show: false } }],
            series: [
                { name: 'Dias Perdidos', type: 'bar', barWidth: '40%', data: dataDias, itemStyle: { color: '#ef4444', borderRadius: [4, 4, 0, 0] } },
                { name: 'Ocorrências', type: 'line', yAxisIndex: 1, data: dataOcorrencias, itemStyle: { color: '#60a5fa' }, lineStyle: { width: 3 }, symbolSize: 8 }
            ]
        });
    }

    const domCid = document.getElementById('chartAbsenteismoCid');
    if (domCid) {
        if (window.graficoCidAbs) window.graficoCidAbs.dispose();
        window.graficoCidAbs = echarts.init(domCid);

        window.graficoCidAbs.setOption({
            tooltip: { trigger: 'item', formatter: '{b}: {c} ocorrência(s) ({d}%)' },
            legend: { top: 'bottom', textStyle: { color: '#9ca3af' } },
            color: ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'],
            series: [{
                type: 'pie', radius: ['45%', '75%'], avoidLabelOverlap: false,
                itemStyle: { borderRadius: 8, borderColor: '#1f2937', borderWidth: 3 },
                label: { show: false, position: 'center' },
                emphasis: { label: { show: true, fontSize: 16, fontWeight: 'bold', color: '#fff' } },
                data: top5Cid.length > 0 ? top5Cid : [{ name: 'Sem dados', value: 0 }]
            }]
        });
    }
};

function formatarData(dataIso) {
    if(!dataIso) return '-';
    const [ano, mes, dia] = dataIso.split('-');
    return `${dia}/${mes}/${ano}`;
}

window.alterarStatusRH = async function(id, novoStatus) {
    try {
        await window.supabaseClient.from('rh_absenteismo').update({ status_rh: novoStatus }).eq('id', id);
        
        const idx = window.listaAbsenteismo.findIndex(x => x.id === id);
        if(idx > -1) window.listaAbsenteismo[idx].status_rh = novoStatus;
        
        const idxRel = window.listaRelatorioFiltrada.findIndex(x => x.id === id);
        if(idxRel > -1) window.listaRelatorioFiltrada[idxRel].status_rh = novoStatus;
        
        window.renderizarTabelaAbsenteismo();
        
        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('RH', 'Absenteísmo', `Status da falta/ausência alterado para ${novoStatus}`, 'Info');
        }
    } catch(e) {
        console.error(e);
        alert('Erro ao atualizar o status da ausência.');
    }
};

window.renderizarTabelaAbsenteismo = function() {
    const thead = document.getElementById('headerAbsenteismo');
    const tbody = document.getElementById('tbAbsenteismo');
    if (!thead || !tbody) return; 

    let htmlHead = '';
    
    if(window.abaAtualAbsenteismo === 'todos' || window.abaAtualAbsenteismo === 'relatorio') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Tipo</th><th>Detalhes / Médico / CID</th><th>Período / Horas</th><th>Anexo</th><th>Ações</th>`;
    } else if(window.abaAtualAbsenteismo === 'ATESTADO') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Período / Data Retorno</th><th>Médico e CID</th><th>Motivo</th><th>Anexo</th><th>Ações</th>`;
    } else if(window.abaAtualAbsenteismo === 'LICENCA') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Tipo de Licença</th><th>Período / Retorno</th><th>Dias</th><th>Anexo</th><th>Ações</th>`;
    } else if(window.abaAtualAbsenteismo === 'FALTA') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Data da Falta</th><th>Classificação</th><th>Status RH</th><th>Anexo</th><th>Ações</th>`;
    } else if(window.abaAtualAbsenteismo === 'BANCO_HORAS') {
        htmlHead = `<th>Lançado em</th><th>Colaborador</th><th>Data Referência</th><th>Horas Lançadas</th><th>Motivo Lançamento</th><th>Anexo</th><th>Ações</th>`;
    } else if(window.abaAtualAbsenteismo === 'CONVOCADOS_EXTRA') {
        htmlHead = `<th>Criado em</th><th>Colaborador</th><th>Data da Extra</th><th>Veículo Assumido</th><th>Turno Realizado</th><th>Anexo</th><th style="text-align: right;">Ações</th>`;
    }
    
    thead.innerHTML = htmlHead;
    tbody.innerHTML = '';

    if (window.abaAtualAbsenteismo === 'CONVOCADOS_EXTRA') {
        if (window.listaConvocadosExtraBH.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#9ca3af; padding: 20px;">Nenhum motorista convocado em dia de folga localizado.</td></tr>`;
            return;
        }
        
        window.listaConvocadosExtraBH.forEach(item => {
            let dataCriacao = '-';
            if (item.created_at) {
                const dateObj = new Date(item.created_at);
                dataCriacao = dateObj.toLocaleDateString('pt-BR') + ' às ' + dateObj.toLocaleTimeString('pt-BR', {hour: '2-digit', minute:'2-digit'});
            }
            
            const colabNome = item.rh_colaboradores ? item.rh_colaboradores.nome : '<span style="color:#ef4444;">Removido</span>';
            const mat = item.rh_colaboradores && item.rh_colaboradores.cod_funcionario ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}]` : '';
            const dataExtraFmt = item.data_extra ? item.data_extra.split('-').reverse().join('/') : '-';
            
            const btnAnexoExtra = item.anexo_url 
                ? `<a href="${item.anexo_url}" target="_blank" class="btn-primary-blue" style="padding:4px 8px; font-size:0.75rem; text-decoration:none; border-radius:4px;"><i class="fas fa-paperclip"></i> Ver</a>` 
                : `<button class="btn-secondary-dark" onclick="window.abrirModalAnexoAbs('${item.id}', true)" style="padding:4px 8px; font-size:0.75rem; border-radius:4px;"><i class="fas fa-paperclip"></i> Anexar</button>`;

            tbody.innerHTML += `
                <tr>
                    <td style="font-size: 0.8rem; color: #94a3b8;">${dataCriacao}</td>
                    <td style="text-align:left;"><b><span style="color:var(--text-secondary); font-size:0.8rem;">${mat}</span> ${colabNome}</b></td>
                    <td><span style="background: rgba(16, 185, 129, 0.15); color: #10b981; padding: 3px 8px; border-radius: 12px; font-weight: bold; font-size: 0.85rem;"><i class="fas fa-calendar-day"></i> ${dataExtraFmt}</span></td>
                    <td><strong style="color: var(--ccol-blue-bright); font-size: 1.05rem;">${item.caminhao_placa || '-'}</strong></td>
                    <td><span class="search-input-dark" style="padding: 3px 8px; border-radius: 4px; font-size: 0.8rem; border: 1px solid var(--border-dim);">${item.turno || '-'}</span></td>
                    <td>${btnAnexoExtra}</td>
                    <td style="text-align: right; display:flex; justify-content: flex-end; gap:5px;">
                        <button class="btn-icon-only" onclick="window.editarBancoHorasAbs('${item.id}')" title="Editar Convocação"><i class="fas fa-edit" style="color:#3b82f6;"></i></button>
                        <button class="btn-icon-only" onclick="window.excluirConvocadoExtra('${item.id}', '${item.data_extra}', '${colabNome}')" title="Excluir Convocação"><i class="fas fa-trash" style="color:#ef4444;"></i></button>
                    </td>
                </tr>
            `;
        });
        return;
    }

    let lista = window.listaAbsenteismo;
    if (window.abaAtualAbsenteismo === 'relatorio') {
        lista = window.listaRelatorioFiltrada;
    } else if (window.abaAtualAbsenteismo !== 'todos') {
        lista = lista.filter(item => item.tipo_registro === window.abaAtualAbsenteismo);
    }

    if (lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#94a3b8; padding: 20px;">Nenhum registro encontrado nesta visualização.</td></tr>`;
        return;
    }

    lista.forEach(item => {
        let dataLancamento = '-';
        if(item.created_at) {
            const dateObj = new Date(item.created_at);
            dataLancamento = dateObj.toLocaleDateString('pt-BR') + ' às ' + dateObj.toLocaleTimeString('pt-BR', {hour: '2-digit', minute:'2-digit'});
        }

        const nomeColaborador = item.rh_colaboradores ? item.rh_colaboradores.nome : '<span style="color:#ef4444;">Removido</span>';
        const mat = item.rh_colaboradores ? `[${String(item.rh_colaboradores.cod_funcionario).padStart(4, '0')}]` : '';
        
        const btnAcoes = `
            <div style="display:flex; gap:5px; justify-content: flex-end;">
                ${ehAtestadoLongoRH(item) ? `<button class="btn-icon-only" onclick="window.abrirModalAutorizacaoRetornoRH('${item.id}')" title="Acompanhamento / Autorização RH"><i class="fas fa-user-check" style="color:#fbbf24;"></i></button>` : ''}
                <button class="btn-icon-only" onclick="window.editarAbsenteismo('${item.id}')" title="Editar"><i class="fas fa-edit" style="color:#3b82f6;"></i></button>
                <button class="btn-icon-only" onclick="window.excluirAbsenteismo('${item.id}', '${item.anexo_url}')" title="Excluir"><i class="fas fa-trash" style="color:#ef4444;"></i></button>
            </div>
        `;

        const btnAnexo = item.anexo_url 
            ? `<a href="${item.anexo_url}" target="_blank" class="btn-primary-blue" style="padding:4px 8px; font-size:0.75rem; text-decoration:none; border-radius:4px;"><i class="fas fa-paperclip"></i> Ver</a>` 
            : `<button class="btn-secondary-dark" onclick="window.abrirModalAnexoAbs('${item.id}')" style="padding:4px 8px; font-size:0.75rem; border-radius:4px;"><i class="fas fa-paperclip"></i> Anexar</button>`;

        const badgeInss = ehAtestadoINSS(item)
            ? `<div style="margin-top:4px;">${gerarBadgeINSS()}</div>`
            : '';

        const badgeRetornoLongo = ehAtestadoLongoRH(item)
            ? `<div style="margin-top:4px;">${gerarBadgeStatusRetornoRH(obterStatusRetornoRH(item))}</div>`
            : '';

        let tr = document.createElement('tr');
        if(window.abaAtualAbsenteismo === 'todos' || window.abaAtualAbsenteismo === 'relatorio') {
            let badge = '';
            if(item.tipo_registro === 'ATESTADO') {
                badge = '<span style="background:rgba(96,165,250,0.2); color:var(--ccol-blue-bright); padding:3px 8px; border-radius:12px; font-size:0.75rem; font-weight:bold;">Atestado</span>' + badgeInss + badgeRetornoLongo;
            } else if(item.tipo_registro === 'LICENCA') {
                badge = '<span style="background:rgba(168,85,247,0.22); color:#d8b4fe; border: 1px solid rgba(168,85,247,0.45); padding:3px 8px; border-radius:12px; font-size:0.75rem; font-weight:bold;">Licença</span>';
            } else if(item.tipo_registro === 'FALTA') {
                let statusRh = item.status_rh || 'Pendente';
                let corStatus = statusRh === 'Tratado' ? 'var(--ccol-green-bright)' : (statusRh === 'Pendente' ? '#f59e0b' : '#3b82f6');
                badge = `<span style="background:rgba(239,68,68,0.2); color:#ef4444; padding:3px 8px; border-radius:12px; font-size:0.75rem; font-weight:bold;">Falta/Ausência</span>
                         <span style="border: 1px solid ${corStatus}; color:${corStatus}; padding:2px 6px; border-radius:12px; font-size:0.7rem; font-weight:bold; margin-left: 5px;">${statusRh}</span>`;
            } else {
                badge = '<span style="background:rgba(61,220,132,0.2); color:var(--ccol-green-bright); padding:3px 8px; border-radius:12px; font-size:0.75rem; font-weight:bold;">Banco Horas</span>';
            }

            let detalhesHTML = item.tipo_registro === 'ATESTADO' 
                 ? `<strong style="color:var(--ccol-blue-bright);"><i class="fas fa-user-md"></i> ${item.medico_nome || '-'}</strong><br><strong style="color:#f59e0b;">CID: ${item.cid || 'N/A'}</strong> - ${item.motivo || ''}`
                 : `<span>${item.motivo || '-'}</span>`;
            
            let periodoHTML = (item.tipo_registro === 'ATESTADO' || item.tipo_registro === 'LICENCA')
                ? `${formatarData(item.data_inicio)} <i class="fas fa-arrow-right" style="font-size:0.7rem;"></i> <strong>${item.dias_afastamento || 1} dia(s)</strong>`
                : (item.tipo_registro === 'FALTA' ? `${formatarData(item.data_inicio)}` : `${formatarData(item.data_inicio)} (<strong style="color:var(--ccol-green-bright);">${item.quantidade_horas}h</strong>)`);

            tr.innerHTML = `
                <td style="font-size: 0.8rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b><span style="color:var(--text-secondary); font-size:0.8rem;">${mat}</span> ${nomeColaborador}</b></td>
                <td>${badge}</td>
                <td style="text-align:left;">${detalhesHTML}</td>
                <td>${periodoHTML}</td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        } else if (window.abaAtualAbsenteismo === 'ATESTADO') {
            tr.innerHTML = `
                <td style="font-size: 0.8rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b>${mat} ${nomeColaborador}</b></td>
                <td>
                    ${formatarData(item.data_inicio)} <i class="fas fa-arrow-right" style="font-size:0.7rem;"></i> ${item.data_retorno ? formatarData(item.data_retorno) : (item.data_fim ? formatarData(item.data_fim) : '-')}
                    ${badgeInss}
                    ${badgeRetornoLongo}
                </td>
                <td style="text-align:left;"><strong style="color:#f59e0b;">CID: ${item.cid || 'N/A'}</strong><br>${item.medico_nome || '-'}</td>
                <td>${item.motivo || '-'}</td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        } else if (window.abaAtualAbsenteismo === 'LICENCA') {
            tr.innerHTML = `
                <td style="font-size: 0.8rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b>${mat} ${nomeColaborador}</b></td>
                <td><span style="background:rgba(168,85,247,0.2); color:#d8b4fe; border:1px solid rgba(168,85,247,0.4); padding:3px 8px; border-radius:12px; font-size:0.78rem; font-weight:bold;">${item.motivo || 'Licença'}</span></td>
                <td>${formatarData(item.data_inicio)} <i class="fas fa-arrow-right" style="font-size:0.7rem;"></i> ${item.data_retorno ? formatarData(item.data_retorno) : (item.data_fim ? formatarData(item.data_fim) : '-')}</td>
                <td><strong style="color:#d8b4fe;">${item.dias_afastamento || 1} dia(s)</strong></td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        } else if (window.abaAtualAbsenteismo === 'FALTA') {
            let statusRh = item.status_rh || 'Pendente';
            let corStatus = statusRh === 'Tratado' ? 'var(--ccol-green-bright)' : (statusRh === 'Pendente' ? '#f59e0b' : '#3b82f6');
            let selectStatus = `<select class="dark-select" onchange="window.alterarStatusRH('${item.id}', this.value)" style="background: rgba(0,0,0,0.3); color: ${corStatus}; border: 1px solid ${corStatus}; padding: 4px; border-radius: 4px; font-weight: bold; outline: none;">
                <option value="Pendente" style="background-color: #1e293b; color: #ffffff;" ${statusRh === 'Pendente' ? 'selected' : ''}>Pendente</option>
                <option value="Aprovado" style="background-color: #1e293b; color: #ffffff;" ${statusRh === 'Aprovado' ? 'selected' : ''}>Aprovado</option>
                <option value="Tratado" style="background-color: #1e293b; color: #ffffff;" ${statusRh === 'Tratado' ? 'selected' : ''}>Tratado</option>
            </select>`;

            tr.innerHTML = `
                <td style="font-size: 0.8rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b>${mat} ${nomeColaborador}</b></td>
                <td>${formatarData(item.data_inicio)}</td>
                <td>${item.motivo || '-'}</td>
                <td>${selectStatus}</td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        } else if (window.abaAtualAbsenteismo === 'BANCO_HORAS') {
            tr.innerHTML = `
                <td style="font-size: 0.8rem; color: #94a3b8;">${dataLancamento}</td>
                <td style="text-align:left;"><b>${mat} ${nomeColaborador}</b></td>
                <td>${formatarData(item.data_inicio)}</td>
                <td><span style="color:var(--ccol-green-bright); font-weight:bold;">${item.quantidade_horas} hrs</span></td>
                <td>${item.motivo || '-'}</td>
                <td>${btnAnexo}</td>
                <td>${btnAcoes}</td>
            `;
        }

        tbody.appendChild(tr);
    });
};

window.filtrarAbsenteismo = function() {
    const termo = document.getElementById('buscaAbsenteismo') ? document.getElementById('buscaAbsenteismo').value.toLowerCase() : '';
    const filtroColabId = document.getElementById('filtroRapidoColab') ? document.getElementById('filtroRapidoColab').value : '';
    const filtroSetor = document.getElementById('filtroRapidoSetor') ? document.getElementById('filtroRapidoSetor').value : '';
    
    if (window.abaAtualAbsenteismo === 'relatorio') {
        alert("Na aba de Relatórios, utilize os filtros de Colaborador e Datas acima da tabela.");
        return;
    }

    if (window.abaAtualAbsenteismo === 'CONVOCADOS_EXTRA') {
        const filtradosBH = window.listaConvocadosExtraBH.filter(b => {
            const nome = b.rh_colaboradores ? b.rh_colaboradores.nome.toLowerCase() : '';
            const placa = b.caminhao_placa ? b.caminhao_placa.toLowerCase() : '';
            
            let passaTexto = nome.includes(termo) || placa.includes(termo);
            let passaColab = filtroColabId === '' || String(b.motorista_id) === String(filtroColabId);
            
            const colabInfo = window.colaboradoresAtivos.find(c => String(c.id) === String(b.motorista_id));
            const setorObj = colabInfo ? (colabInfo.setor || colabInfo.departamento || colabInfo.cargo) : '';
            let passaSetor = filtroSetor === '' || setorObj === filtroSetor;
            
            return passaTexto && passaColab && passaSetor;
        });
        const backupBH = window.listaConvocadosExtraBH;
        window.listaConvocadosExtraBH = filtradosBH;
        window.renderizarTabelaAbsenteismo();
        window.listaConvocadosExtraBH = backupBH;
        return;
    }

    const filtrados = window.listaAbsenteismo.filter(a => {
        const nome = a.rh_colaboradores ? a.rh_colaboradores.nome.toLowerCase() : '';
        const cid = a.cid ? a.cid.toLowerCase() : '';
        const motivo = a.motivo ? a.motivo.toLowerCase() : '';
        const medico = a.medico_nome ? a.medico_nome.toLowerCase() : '';
        
        let passaTexto = nome.includes(termo) || cid.includes(termo) || motivo.includes(termo) || medico.includes(termo);
        let passaColab = filtroColabId === '' || String(a.colaborador_id) === String(filtroColabId);
        
        const colabInfo = window.colaboradoresAtivos.find(c => String(c.id) === String(a.colaborador_id));
        const setorObj = colabInfo ? (colabInfo.setor || colabInfo.departamento || colabInfo.cargo) : '';
        let passaSetor = filtroSetor === '' || setorObj === filtroSetor;
        
        return passaTexto && passaColab && passaSetor;
    });
    
    window.renderizarPainelINSS(filtrados);
    window.renderizarPainelAcompanhamentoRH(filtrados);
    const backupLista = window.listaAbsenteismo;
    window.listaAbsenteismo = filtrados;
    window.renderizarTabelaAbsenteismo();
    window.listaAbsenteismo = backupLista;
};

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
};

window.removerDataFalta = function(dataStr) {
    window.datasMultiplasFalta = window.datasMultiplasFalta.filter(d => d !== dataStr);
    window.renderizarMultiDatas();
};

window.renderizarMultiDatas = function() {
    const container = document.getElementById('containerMultiDatas');
    if (!container) return;
    
    container.innerHTML = '';
    window.datasMultiplasFalta.sort().forEach(dataStr => {
        const [ano, mes, dia] = dataStr.split('-');
        const dataFormatada = `${dia}/${mes}/${ano}`;
        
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
        window.listaParaSelectColaboradores.forEach(c => {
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
    setDisplaySafe('alertaAtestadoINSS', 'none');
    setDisplaySafe('alertaAtestadoLongoRH', 'none');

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
    if(!item) return;

    window.abrirModalAbsenteismo(item.tipo_registro); 
    
    const setValueSafe = (elementId, val) => { const el = document.getElementById(elementId); if (el) el.value = val; };
    const setHtmlSafe = (elementId, val) => { const el = document.getElementById(elementId); if (el) el.innerHTML = val; };

    setHtmlSafe('absModalTitulo', '<i class="fas fa-edit" style="color:var(--ccol-blue-bright);"></i> Editar Registro');
    setValueSafe('absEditId', item.id);
    setValueSafe('absColaborador', item.colaborador_id || '');
    setValueSafe('absDataInicio', item.data_inicio || '');
    setValueSafe('absDias', item.dias_afastamento || '');
    setValueSafe('absHoras', item.quantidade_horas || '');
    setValueSafe('absDataRetorno', item.data_retorno || '');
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
                'Licença Casamento', 'Doação de Sangue', 'Alistamento Militar',
                'Licença Não Remunerada'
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
        if(selectClass) {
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
};

window.fecharModalAbsenteismo = function() {
    const modal = document.getElementById('modalAbsenteismo');
    if(modal) {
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

    const dataStr = dataEl.value;
    const dias = parseInt(diasEl.value);
    const ehAtestado = !tipoEl || tipoEl.value === 'ATESTADO';

    if (alertaInss) {
        alertaInss.style.display = (ehAtestado && !isNaN(dias) && dias >= 15) ? 'block' : 'none';
    }
    if (alertaLongo) {
        alertaLongo.style.display = (ehAtestado && !isNaN(dias) && dias > 7 && dias < 15) ? 'block' : 'none';
    }

    if (dataStr && !isNaN(dias) && dias > 0) {
        const [anoStr, mesStr, diaStr] = dataStr.split('-');
        const dataIncial = new Date(anoStr, mesStr - 1, diaStr);
        dataIncial.setDate(dataIncial.getDate() + dias);
        
        const ano = dataIncial.getFullYear();
        const mes = String(dataIncial.getMonth() + 1).padStart(2, '0');
        const dia = String(dataIncial.getDate()).padStart(2, '0');
        
        retEl.value = `${ano}-${mes}-${dia}`;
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
    const dataInputVal = dataIniEl ? dataIniEl.value : '';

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
    if (ehAtestadoOuLicenca) {
        const diasInformados = parseInt(document.getElementById('absDias')?.value);
        if (isNaN(diasInformados) || diasInformados < 1) {
            alert('Por favor, informe a Quantidade de Dias (mínimo 1).');
            return;
        }
    }

    const btnSalvar = document.getElementById('btnSalvarAbsenteismo');
    const txtOriginal = btnSalvar ? btnSalvar.innerHTML : 'Gravar';
    if(btnSalvar) {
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
            if(!el) return isNum || isFloat ? (isFloat ? 0 : null) : null;
            if(isNum) return parseInt(el.value) || null;
            if(isFloat) return parseFloat(el.value) || 0;
            return el.value;
        };

        const diasAfastamento = ehAtestadoOuLicenca ? (getValSafe('absDias', true) || 1) : null;
        const precisaAutorizacaoRH = tipo === 'ATESTADO' && diasAfastamento > 7;
        const ehINSS = tipo === 'ATESTADO' && diasAfastamento >= 15;

        if (editId) {
            const regAntigo = window.listaAbsenteismo.find(x => String(x.id) === String(editId));
            const dadosUpdate = {
                colaborador_id: colaboradorId,
                tipo_registro: tipo,
                data_inicio: dataInputVal,
                dias_afastamento: diasAfastamento,
                data_retorno: ehAtestadoOuLicenca ? getValSafe('absDataRetorno') : null,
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
                    data_inicio: dataOcorrencia,
                    dias_afastamento: diasAfastamento,
                    data_retorno: ehAtestadoOuLicenca ? getValSafe('absDataRetorno') : null,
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
        if(btnSalvar) {
            btnSalvar.innerHTML = txtOriginal;
            btnSalvar.disabled = false;
        }
    }
};

window.abrirModalAnexoAbs = function(id) {
    const inputAnexoId = document.getElementById('absAnexoId');
    const inputAnexoFile = document.getElementById('fileAnexoAbs');
    const modalAnexo = document.getElementById('modalAnexoAbs');

    if (inputAnexoId) inputAnexoId.value = id;
    if (inputAnexoFile) inputAnexoFile.value = '';
    if (modalAnexo) {
        modalAnexo.classList.add('show');
        modalAnexo.style.display = 'flex';
    }
};

window.fecharModalAnexoAbs = function() {
    const modal = document.getElementById('modalAnexoAbs');
    if(modal) {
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
    
    const id = inputId.value;
    const btnSalvar = document.getElementById('btnSalvarAnexoAbs');
    const txtOriginal = btnSalvar ? btnSalvar.innerHTML : 'Salvar Anexo';
    
    if (btnSalvar) {
        btnSalvar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Enviando...';
        btnSalvar.disabled = true;
    }

    try {
        const file = fileInput.files[0];
        const fileExt = file.name.split('.').pop();
        const fileName = `${Date.now()}_abs_${id}.${fileExt}`;
        
        const { error: uploadError } = await window.supabaseClient.storage.from('atestados').upload(fileName, file, { upsert: true });
        if (uploadError) throw uploadError;
        
        const { data: publicUrlData } = window.supabaseClient.storage.from('atestados').getPublicUrl(fileName);
        const anexoUrlFinal = publicUrlData.publicUrl;

        const { error: updateError } = await window.supabaseClient.from('rh_absenteismo').update({ anexo_url: anexoUrlFinal }).eq('id', id);
        if (updateError) throw updateError;

        alert('Anexo salvo com sucesso!');
        window.fecharModalAnexoAbs();
        if (typeof window.carregarAbsenteismo === 'function') {
            await window.carregarAbsenteismo();
        }
    } catch (e) {
        console.error("Erro ao enviar anexo:", e);
        alert('Erro ao enviar o anexo. Tente novamente.');
    } finally {
        if(btnSalvar) {
            btnSalvar.innerHTML = txtOriginal;
            btnSalvar.disabled = false;
        }
    }
};

window.excluirAbsenteismo = async function(id, anexoUrl) {
    if (confirm('Atenção: Deseja realmente excluir este lançamento?')) {
        try {
            if (anexoUrl && anexoUrl !== 'null') {
                try {
                    const urlParts = anexoUrl.split('/');
                    const fileName = urlParts[urlParts.length - 1];
                    await window.supabaseClient.storage.from('atestados').remove([fileName]);
                } catch (errStorage) {
                    console.warn("Erro ao remover anexo do storage:", errStorage);
                }
            }

            await window.supabaseClient.from('rh_absenteismo').delete().eq('id', id);
            
            if (typeof window.registrarLogAuditoria === 'function') window.registrarLogAuditoria('RH', 'Absenteísmo', `Registro de ausência/falta excluído do sistema (ID ${id})`, 'Crítico');
            
            if (typeof window.carregarAbsenteismo === 'function') await window.carregarAbsenteismo();
            if (document.getElementById('escalaContainer') && typeof window.renderizarEscala === 'function') window.renderizarEscala();
            
        } catch (e) {
            console.error(e);
            alert('Erro ao excluir o registro do banco de dados.');
        }
    }
};

window.editarBancoHorasAbs = async function(id) {
    const item = window.listaConvocadosExtraBH.find(x => String(x.id) === String(id));
    if(!item) return;

    if (typeof Swal !== 'undefined') {
        const { value: formValues } = await Swal.fire({
            title: 'Editar Extra (Rapido)',
            background: '#1e293b',
            color: '#fff',
            html:
                `<label style="text-align:left; display:block; margin-top:10px; color:#94a3b8;">Data da Extra:</label>` +
                `<input id="swal-data" type="date" class="swal2-input" style="width: 80%; background:#0f172a; color:#fff;" value="${item.data_extra || ''}">` +
                `<label style="text-align:left; display:block; margin-top:10px; color:#94a3b8;">Veículo / Atividade:</label>` +
                `<input id="swal-ativ" type="text" class="swal2-input" style="width: 80%; background:#0f172a; color:#fff;" placeholder="Veículo/Atividade" value="${item.caminhao_placa || ''}">` +
                `<label style="text-align:left; display:block; margin-top:10px; color:#94a3b8;">Turno Realizado:</label>` +
                `<input id="swal-turno" type="text" class="swal2-input" style="width: 80%; background:#0f172a; color:#fff;" placeholder="Turno" value="${item.turno || ''}">`,
            focusConfirm: false,
            showCancelButton: true,
            confirmButtonText: 'Salvar',
            cancelButtonText: 'Cancelar',
            preConfirm: () => {
                return {
                    data_extra: document.getElementById('swal-data').value,
                    caminhao_placa: document.getElementById('swal-ativ').value,
                    turno: document.getElementById('swal-turno').value
                }
            }
        });

        if (formValues) {
            try {
                await window.supabaseClient.from('rh_banco_horas').update(formValues).eq('id', id);
                await window.carregarAbsenteismo();
                Swal.fire({ icon: 'success', title: 'Atualizado!', text: 'Registro atualizado com sucesso.', background: '#1e293b', color: '#fff', timer: 1500 });
            } catch (e) {
                console.error(e);
                Swal.fire({ icon: 'error', title: 'Erro', text: 'Falha ao atualizar o banco de dados.', background: '#1e293b', color: '#fff' });
            }
        }
    } else {
        alert("Para uma edição completa das Convocações Extras, por favor acesse o menu de Banco de Horas.");
    }
};

window.excluirConvocadoExtra = async function(id, dataBH, colabNome) {
    if (!confirm(`Deseja remover a convocação extra do motorista ${colabNome} no dia ${dataBH.split('-').reverse().join('/')}?`)) return;
    
    try {
        await window.supabaseClient.from('rh_banco_horas').delete().eq('id', id);
        
        if (typeof window.registrarLogAuditoria === 'function') window.registrarLogAuditoria('RH', 'Banco de Horas', `Convocação Extra excluída do sistema para ${colabNome} (ID ${id})`, 'Crítico');
        
        alert('Convocação extra removida com sucesso. Observação: A exclusão na tabela não altera escalas manuais já consolidadas na folha operacional da logística.');
        if (typeof window.carregarAbsenteismo === 'function') await window.carregarAbsenteismo();
    } catch(e) {
        console.error(e);
        alert('Erro ao excluir registro de banco de horas.');
    }
};