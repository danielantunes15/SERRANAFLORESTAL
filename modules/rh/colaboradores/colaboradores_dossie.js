// ==================== modules/rh/colaboradores/colaboradores_dossie.js ====================

// Estado dos arquivos do Dossiê do colaborador aberto
window.dossieArquivosSalvos = [];
window.dossieArquivosPendentes = {}; // { docKey: [File, ...] }
window.dossieAvulsosPendentes = [];  // [File, ...]

// Checklist pré-definido do Dossiê
window.CHECKLIST_DOSSIE_RH = [
    {
        categoria: 'DOCUMENTOS DO CANDIDATO',
        icone: 'fa-id-card',
        cor: '#60a5fa',
        itens: [
            { key: 'foto_3x4', titulo: 'FOTO DIGITAL EM FORMATO 3X4', desc: '' },
            { key: 'titulo_eleitor', titulo: 'TÍTULO DE ELEITOR', desc: '' },
            { key: 'rg_cpf', titulo: 'RG E CPF (FRENTE E VERSO)', desc: '' },
            { key: 'comprovante_residencia', titulo: 'COMPROVANTE DE RESIDÊNCIA', desc: 'Correspondência em nome do candidato ou pais / esposo(a) / companheiro(a). Se estiver em nome de terceiros, trazer contrato de aluguel ou declaração do proprietário e a conta de água ou luz (atualizado).' },
            { key: 'historico_escolar', titulo: 'HISTÓRICO ESCOLAR OU DIPLOMA', desc: 'Estagiário trazer declaração de matrícula atual e original.' },
            { key: 'pix_dados_bancarios', titulo: 'PIX (INFORMANDO O BANCO, A AGÊNCIA E A CONTA)', desc: '' },
            { key: 'conta_bradesco', titulo: 'CONTA BRADESCO', desc: '' },
            { key: 'cartao_sus', titulo: 'CARTÃO DO SUS', desc: '' },
            { key: 'pis_nit', titulo: 'PIS / NIT (ATUAL)', desc: '' },
            { key: 'cnh', titulo: 'CARTEIRA DE HABILITAÇÃO', desc: 'Somente para Motoristas, Operador, Líder de Campo e Instrutor.' },
            { key: 'carteira_digital', titulo: 'CARTEIRA DIGITAL (DADOS CADASTRAIS)', desc: 'Parte que contém os dados cadastrais.' },
            { key: 'cartao_vacina', titulo: 'CARTÃO DE VACINA ATUALIZADO', desc: 'Com Antitetânica e Covid.' },
            { key: 'certificado_grua_escavadeira', titulo: 'CERTIFICADO DE OPERADOR DE GRUA / ESCAVADEIRA HIDRÁULICA', desc: 'Se solicitado.' },
            { key: 'certificado_mopp_dir_defensiva', titulo: 'CERTIFICADO DE CURSO MOPP E DIREÇÃO DEFENSIVA', desc: 'Somente para Motoristas.' }
        ]
    },
    {
        categoria: 'CASADO / UNIÃO ESTÁVEL',
        icone: 'fa-ring',
        cor: '#c084fc',
        itens: [
            { key: 'certidao_casamento_uniao', titulo: 'CERTIDÃO DE CASAMENTO OU DA UNIÃO ESTÁVEL', desc: 'Instrumento público.' },
            { key: 'certidao_divorcio', titulo: 'CERTIDÃO DE CASAMENTO COM HOMOLOGAÇÃO DO DIVÓRCIO', desc: 'Se for o caso.' },
            { key: 'rg_cpf_conjuge', titulo: 'RG E CPF DO ESPOSO(A) OU COMPANHEIRO(A)', desc: '' },
            { key: 'cartao_sus_conjuge', titulo: 'CARTÃO DO SUS DO ESPOSO(A) OU COMPANHEIRO(A)', desc: '' }
        ]
    },
    {
        categoria: 'FILHOS',
        icone: 'fa-child',
        cor: '#34d399',
        itens: [
            { key: 'certidao_cpf_filhos_menor14', titulo: 'CERTIDÃO DE NASCIMENTO E CPF DOS FILHOS MENORES DE 14 ANOS', desc: '' },
            { key: 'vacinacao_filhos_menor7', titulo: 'CARTEIRA DE VACINAÇÃO DOS FILHOS MENORES DE 7 ANOS', desc: '' },
            { key: 'cpf_filhos_geral', titulo: 'CPF DOS FILHOS', desc: 'Obrigatório independente da idade.' },
            { key: 'declaracao_escolar_filhos', titulo: 'DECLARAÇÃO ESCOLAR (ORIGINAL E ATUAL)', desc: 'Dos filhos acima de 7 anos e menores de 14 anos.' },
            { key: 'cartao_sus_filhos_ate24', titulo: 'CARTÃO DO SUS DOS FILHOS ATÉ 24 ANOS (ESTUDANTES)', desc: '' }
        ]
    }
];

// ==================== CHECKLIST DO DOSSIÊ E PASTA NO STORAGE ====================
window.gerarPastaColaboradorStorage = function(nome) {
    if (!nome) return 'sem_nome';
    return String(nome)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '_');
};

window.extrairChaveDocUrl = function(url) {
    if (!url || typeof url !== 'string') return null;
    const matchHash = url.match(/#doc_key=([a-zA-Z0-9_-]+)/);
    if (matchHash && matchHash[1]) return matchHash[1];
    return null;
};

window.sincronizarFardamentoDossie = function(origem) {
    const mapCampos = [
        { op: 'colTamanhoCamisa', dos: 'dossieTamanhoCamisa' },
        { op: 'colTamanhoCalca', dos: 'dossieTamanhoCalca' },
        { op: 'colTamanhoCalcado', dos: 'dossieTamanhoCalcado' }
    ];

    let preenchidos = 0;
    mapCampos.forEach(pair => {
        const elOp = document.getElementById(pair.op);
        const elDos = document.getElementById(pair.dos);
        if (!elOp || !elDos) return;
        if (origem === 'operacional') {
            elDos.value = elOp.value;
        } else if (origem === 'dossie') {
            elOp.value = elDos.value;
        }
        if (elOp.value) preenchidos++;
    });

    const badge = document.getElementById('badgeStatusFardamentoDossie');
    if (badge) {
        badge.innerText = `${preenchidos} / 3 preenchidos`;
        badge.classList.toggle('completo', preenchidos === 3);
    }
};

window.aoSelecionarArquivoChecklist = function(docKey, input) {
    if (!input || !input.files || input.files.length === 0) return;
    if (!window.dossieArquivosPendentes[docKey]) {
        window.dossieArquivosPendentes[docKey] = [];
    }
    Array.from(input.files).forEach(file => {
        window.dossieArquivosPendentes[docKey].push(file);
    });
    input.value = '';
    window.renderizarChecklistDossie();
};

window.removerArquivoPendenteChecklist = function(docKey, index) {
    if (!window.dossieArquivosPendentes[docKey]) return;
    window.dossieArquivosPendentes[docKey].splice(index, 1);
    if (window.dossieArquivosPendentes[docKey].length === 0) {
        delete window.dossieArquivosPendentes[docKey];
    }
    window.renderizarChecklistDossie();
};

window.removerArquivoSalvoDossie = function(urlAlvo) {
    if (!confirm('Remover este documento do dossiê? (A alteração será efetivada ao clicar em Salvar Dossiê)')) return;
    window.dossieArquivosSalvos = (window.dossieArquivosSalvos || []).filter(u => u !== urlAlvo);
    window.renderizarChecklistDossie();
};

window.aoSelecionarAnexosAvulsos = function(input) {
    if (!input || !input.files || input.files.length === 0) return;
    Array.from(input.files).forEach(file => {
        window.dossieAvulsosPendentes.push(file);
    });
    input.value = '';
    window.renderizarChecklistDossie();
};

window.removerAvulsoPendente = function(index) {
    window.dossieAvulsosPendentes.splice(index, 1);
    window.renderizarChecklistDossie();
};

window.renderizarChecklistDossie = function() {
    const container = document.getElementById('containerChecklistDossie');
    if (!container) return;

    const todasChavesValidas = new Set();
    window.CHECKLIST_DOSSIE_RH.forEach(cat => cat.itens.forEach(it => todasChavesValidas.add(it.key)));

    const salvosPorChave = {};
    const avulsosSalvos = [];

    (window.dossieArquivosSalvos || []).forEach(url => {
        const key = window.extrairChaveDocUrl(url);
        if (key && todasChavesValidas.has(key)) {
            if (!salvosPorChave[key]) salvosPorChave[key] = [];
            salvosPorChave[key].push(url);
        } else {
            avulsosSalvos.push(url);
        }
    });

    let totalItensChecklist = 0;
    let totalItensPreenchidos = 0;
    let html = '';

    window.CHECKLIST_DOSSIE_RH.forEach(cat => {
        let catPreenchidos = 0;
        let itensHtml = '';

        cat.itens.forEach(item => {
            totalItensChecklist++;
            const urlsSalvas = salvosPorChave[item.key] || [];
            const pendentes = window.dossieArquivosPendentes[item.key] || [];
            const temArquivo = urlsSalvas.length > 0 || pendentes.length > 0;

            if (temArquivo) {
                catPreenchidos++;
                totalItensPreenchidos++;
            }

            const iconHtml = temArquivo
                ? `<i class="fas fa-check-circle dossie-item-status-icon" style="color: #10b981;" title="Documento anexado"></i>`
                : `<i class="far fa-circle dossie-item-status-icon" style="color: #64748b;" title="Pendente"></i>`;

            let chipsHtml = '';
            urlsSalvas.forEach((url, idx) => {
                const urlEscapada = String(url).replace(/'/g, "\\'");
                const rotulo = urlsSalvas.length > 1 ? `Ver Anexo ${idx + 1}` : 'Visualizar';
                chipsHtml += `
                    <span class="dossie-file-chip">
                        <a href="${url}" target="_blank" title="Abrir arquivo"><i class="fas fa-file-alt"></i> ${rotulo}</a>
                        <button type="button" onclick="window.removerArquivoSalvoDossie('${urlEscapada}')" title="Remover anexo"><i class="fas fa-times"></i></button>
                    </span>
                `;
            });

            pendentes.forEach((file, idx) => {
                const nomeCurto = file.name.length > 22 ? file.name.substring(0, 19) + '...' : file.name;
                chipsHtml += `
                    <span class="dossie-file-chip pendente-upload" title="Será enviado ao clicar em Salvar Dossiê">
                        <i class="fas fa-cloud-upload-alt"></i> ${nomeCurto}
                        <button type="button" onclick="window.removerArquivoPendenteChecklist('${item.key}', ${idx})" title="Cancelar envio"><i class="fas fa-times"></i></button>
                    </span>
                `;
            });

            itensHtml += `
                <div class="dossie-item-row ${temArquivo ? 'anexado' : ''}">
                    <div class="dossie-item-info">
                        ${iconHtml}
                        <div>
                            <div class="dossie-item-title">${item.titulo}</div>
                            ${item.desc ? `<div class="dossie-item-desc">${item.desc}</div>` : ''}
                        </div>
                    </div>
                    <div class="dossie-item-actions">
                        ${chipsHtml}
                        <label class="btn-anexar-doc" title="Anexar PDF ou Imagem">
                            <i class="fas fa-upload"></i> ${temArquivo ? 'Add' : 'Anexar'}
                            <input type="file" accept=".pdf,image/*" multiple onchange="window.aoSelecionarArquivoChecklist('${item.key}', this)">
                        </label>
                    </div>
                </div>
            `;
        });

        const completoClass = catPreenchidos === cat.itens.length ? 'completo' : '';
        html += `
            <div class="dossie-categoria-card">
                <div class="dossie-categoria-header">
                    <h4><i class="fas ${cat.icone}" style="color: ${cat.cor};"></i> ${cat.categoria}</h4>
                    <span class="dossie-cat-badge ${completoClass}">${catPreenchidos} / ${cat.itens.length} anexados</span>
                </div>
                <div class="dossie-checklist-list">
                    ${itensHtml}
                </div>
            </div>
        `;
    });

    container.innerHTML = html;

    const pct = totalItensChecklist > 0 ? Math.round((totalItensPreenchidos / totalItensChecklist) * 100) : 0;
    const elTexto = document.getElementById('dossieProgressoTexto');
    const elBarra = document.getElementById('dossieProgressoBarra');
    if (elTexto) elTexto.innerText = `${totalItensPreenchidos} / ${totalItensChecklist} itens preenchidos (${pct}%)`;
    if (elBarra) elBarra.style.width = `${pct}%`;

    const containerAvulsos = document.getElementById('containerLinksArquivos');
    if (containerAvulsos) {
        if (avulsosSalvos.length === 0 && window.dossieAvulsosPendentes.length === 0) {
            containerAvulsos.innerHTML = '<p style="color: var(--text-secondary); font-size: 0.85rem; font-style: italic; margin:0;">Nenhum arquivo avulso anexado.</p>';
        } else {
            let avulsosHtml = '';
            avulsosSalvos.forEach((url, i) => {
                const urlEscapada = String(url).replace(/'/g, "\\'");
                avulsosHtml += `
                    <span class="dossie-file-chip">
                        <a href="${url}" target="_blank"><i class="fas fa-file-pdf"></i> Anexo Avulso ${i + 1}</a>
                        <button type="button" onclick="window.removerArquivoSalvoDossie('${urlEscapada}')" title="Remover anexo"><i class="fas fa-times"></i></button>
                    </span>
                `;
            });
            window.dossieAvulsosPendentes.forEach((file, idx) => {
                const nomeCurto = file.name.length > 26 ? file.name.substring(0, 23) + '...' : file.name;
                avulsosHtml += `
                    <span class="dossie-file-chip pendente-upload" title="Será enviado ao clicar em Salvar Dossiê">
                        <i class="fas fa-cloud-upload-alt"></i> ${nomeCurto}
                        <button type="button" onclick="window.removerAvulsoPendente(${idx})" title="Cancelar envio"><i class="fas fa-times"></i></button>
                    </span>
                `;
            });
            containerAvulsos.innerHTML = avulsosHtml;
        }
    }
};

// ==================== ESCALA & HISTÓRICO NO DOSSIÊ ====================
window.gerarOpcoesHorariosDossieRH = function(jornada) {
    const opcoes = [];
    if (jornada === '12h') {
        for (let h = 0; h < 24; h++) {
            const ini = String(h).padStart(2, '0') + ':00';
            const fim = String((h + 12) % 24).padStart(2, '0') + ':00';
            const periodo = (h >= 5 && h < 17) ? 'Dia' : 'Noite';
            opcoes.push({ value: `${ini}-${fim}`, label: `${ini} às ${fim} (12h - ${periodo})` });
        }
    } else if (jornada === '8h') {
        opcoes.push({ value: '07:30-17:18', label: '07:30 às 17:18 (Adm Padrão 8h48)' });
        opcoes.push({ value: '08:00-17:48', label: '08:00 às 17:48 (Adm 8h48)' });
        opcoes.push({ value: '07:00-16:00', label: '07:00 às 16:00 (8h + 1h Int.)' });
        opcoes.push({ value: '08:00-17:00', label: '08:00 às 17:00 (8h + 1h Int.)' });
        for (let h = 0; h < 24; h++) {
            const ini = String(h).padStart(2, '0') + ':00';
            const fim = String((h + 8) % 24).padStart(2, '0') + ':00';
            const periodo = (h >= 5 && h < 13) ? 'Manhã' : (h >= 13 && h < 20 ? 'Tarde' : 'Noite');
            opcoes.push({ value: `${ini}-${fim}`, label: `${ini} às ${fim} (8h - ${periodo})` });
        }
    } else if (jornada === '6h') {
        for (let h = 0; h < 24; h++) {
            const ini = String(h).padStart(2, '0') + ':00';
            const fim = String((h + 6) % 24).padStart(2, '0') + ':00';
            opcoes.push({ value: `${ini}-${fim}`, label: `${ini} às ${fim} (6h)` });
        }
    }
    return opcoes;
};

window.popularHorariosDossieRH = function(valorSelecionado = '') {
    const selJornada = document.getElementById('dossieEscalaJornada');
    const selHorario = document.getElementById('dossieEscalaHorario');
    if (!selJornada || !selHorario) return;

    const jornada = selJornada.value || '12h';
    const opcoes = window.gerarOpcoesHorariosDossieRH(jornada);
    selHorario.innerHTML = opcoes.map(o => `<option value="${o.value}">${o.label}</option>`).join('');

    if (valorSelecionado && opcoes.some(o => o.value === valorSelecionado)) {
        selHorario.value = valorSelecionado;
    } else if (jornada === '12h') {
        selHorario.value = '06:00-18:00';
    } else if (jornada === '8h') {
        selHorario.value = '07:30-17:18';
    }
};

window.aoMudarModeloEscalaDossieRH = function() {
    const modelo = document.getElementById('dossieEscalaModelo')?.value || '';
    const selJornada = document.getElementById('dossieEscalaJornada');
    if (!selJornada || !modelo) return;

    if (['4x2', '4x4', '12x36'].includes(modelo)) {
        selJornada.value = '12h';
    } else {
        selJornada.value = '8h';
    }
    window.popularHorariosDossieRH();
};

window.carregarEscalaDossieColaborador = async function(colabId) {
    const badge = document.getElementById('dossieEscalaStatusBadge');
    const tbody = document.getElementById('tbHistoricoEscalaDossie');
    const btnSalvar = document.getElementById('btnSalvarEscalaDossie');
    const hojeIso = new Date().toISOString().split('T')[0];

    if (!colabId) {
        if (badge) {
            badge.innerText = 'Configure e clique em Salvar Dossiê';
            badge.style.background = 'rgba(59,130,246,0.15)';
            badge.style.color = '#60a5fa';
        }
        if (btnSalvar) btnSalvar.style.display = 'none';
        document.getElementById('dossieEscalaModelo').value = '';
        document.getElementById('dossieEscalaJornada').value = '12h';
        window.popularHorariosDossieRH();
        document.getElementById('dossieEscalaDataAncora').value = hojeIso;
        document.getElementById('dossieEscalaRespeitarFeriados').checked = false;
        document.getElementById('dossieEscalaObs').value = '';
        if (tbody) tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 20px; color: #94a3b8;">Salve o novo colaborador para registrar e acompanhar o histórico de escalas.</td></tr>';
        return;
    }

    if (btnSalvar) btnSalvar.style.display = 'inline-flex';
    if (!window.supabaseClient) return;

    try {
        const { data: cfg } = await window.supabaseClient
            .from('rh_escalas_config')
            .select('*')
            .eq('colaborador_id', String(colabId))
            .maybeSingle();

        if (cfg) {
            document.getElementById('dossieEscalaModelo').value = cfg.modelo_escala || '';
            document.getElementById('dossieEscalaJornada').value = cfg.jornada_horas || '12h';
            window.popularHorariosDossieRH(cfg.horario || '');
            document.getElementById('dossieEscalaDataAncora').value = cfg.data_ancora || hojeIso;
            document.getElementById('dossieEscalaRespeitarFeriados').checked = Boolean(cfg.respeitar_feriados);
            if (badge) {
                badge.innerText = `Ativa: ${cfg.modelo_escala} (${cfg.jornada_horas} | ${cfg.horario})`;
                badge.style.background = 'rgba(16,185,129,0.15)';
                badge.style.color = '#34d399';
            }
        } else {
            document.getElementById('dossieEscalaModelo').value = '';
            document.getElementById('dossieEscalaJornada').value = '12h';
            window.popularHorariosDossieRH();
            document.getElementById('dossieEscalaDataAncora').value = hojeIso;
            document.getElementById('dossieEscalaRespeitarFeriados').checked = false;
            if (badge) {
                badge.innerText = 'Sem escala configurada';
                badge.style.background = 'rgba(148,163,184,0.15)';
                badge.style.color = '#cbd5e1';
            }
        }
        document.getElementById('dossieEscalaObs').value = '';

        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 15px; color: #94a3b8;"><i class="fas fa-spinner fa-spin"></i> Carregando histórico...</td></tr>';
            const { data: hist } = await window.supabaseClient
                .from('rh_escalas_historico')
                .select('*')
                .eq('colaborador_id', String(colabId))
                .order('alterado_em', { ascending: false })
                .limit(80);

            if (!hist || hist.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 20px; color: #94a3b8;">Nenhuma alteração de escala registrada ainda.</td></tr>';
            } else {
                tbody.innerHTML = hist.map(h => {
                    const dtAlt = new Date(h.alterado_em).toLocaleString('pt-BR');
                    const dtEsc = h.data_escala ? h.data_escala.split('-').reverse().join('/') : '-';
                    return `<tr>
                        <td style="white-space:nowrap;">${dtAlt}</td>
                        <td style="font-weight:700; color:#fff;">${h.alterado_por || '-'}</td>
                        <td style="color:#34d399; font-weight:700;">${dtEsc}</td>
                        <td><span style="background:rgba(59,130,246,0.15); color:#60a5fa; padding:2px 8px; border-radius:4px; font-size:0.72rem; font-weight:700;">${h.acao}</span></td>
                        <td>${h.status_anterior || '-'} &rarr; <strong style="color:#fff;">${h.status_novo || 'Removido'}</strong></td>
                        <td style="color:#94a3b8;">${h.observacao || '-'}</td>
                    </tr>`;
                }).join('');
            }
        }
    } catch (e) {
        console.error('Erro ao carregar escala no dossiê:', e);
    }
};

window.salvarEscalaDossieColaborador = async function(colabIdOpcional = null, silencioso = false) {
    const colabId = colabIdOpcional || document.getElementById('colaboradorId').value;
    const modelo = document.getElementById('dossieEscalaModelo')?.value || '';
    const jornada = document.getElementById('dossieEscalaJornada')?.value || '12h';
    const horario = document.getElementById('dossieEscalaHorario')?.value || '06:00-18:00';
    const dataAncora = document.getElementById('dossieEscalaDataAncora')?.value || new Date().toISOString().split('T')[0];
    const respeitarFeriados = document.getElementById('dossieEscalaRespeitarFeriados')?.checked || false;
    const obs = (document.getElementById('dossieEscalaObs')?.value || '').trim() || `Escala definida pelo Dossiê: ${modelo} (${jornada} | ${horario})`;

    if (!modelo) {
        if (!silencioso) alert('Selecione um Modelo / Regime de Escala antes de salvar.');
        return;
    }
    if (!colabId || !window.supabaseClient) return;

    const horaIni = parseInt(String(horario).split(':')[0], 10);
    let turnoTipo = 'D';
    if (modelo === '5x2' || modelo === '6x1') turnoTipo = 'T';
    else if (jornada === '8h') turnoTipo = (horaIni >= 5 && horaIni < 13) ? 'M' : (horaIni >= 13 && horaIni < 20 ? 'TA' : 'N');
    else turnoTipo = (horaIni >= 5 && horaIni < 17) ? 'D' : 'N';

    const usuario = (window.currentUser && (window.currentUser.nome || window.currentUser.username)) ? (window.currentUser.nome || window.currentUser.username) : 'Sistema';
    const agora = new Date().toISOString();
    const colabNome = (document.getElementById('colNome')?.value || '').trim();
    const colabFuncao = document.getElementById('colFuncao')?.value || '';
    const filialId = window.obterFilialUsuarioLogadoRH();

    try {
        const { data: cfgAnt } = await window.supabaseClient
            .from('rh_escalas_config')
            .select('*')
            .eq('colaborador_id', String(colabId))
            .maybeSingle();

        const payload = {
            filial_id: filialId,
            colaborador_id: String(colabId),
            modelo_escala: modelo,
            jornada_horas: jornada,
            horario: horario,
            turno_tipo: turnoTipo,
            data_ancora: dataAncora,
            respeitar_feriados: respeitarFeriados,
            updated_by: usuario,
            updated_at: agora
        };

        const { error } = await window.supabaseClient
            .from('rh_escalas_config')
            .upsert(payload, { onConflict: 'colaborador_id' });
        if (error) throw error;

        await window.supabaseClient.from('rh_escalas_historico').insert([{
            filial_id: filialId,
            colaborador_id: String(colabId),
            colaborador_nome: colabNome,
            funcao: colabFuncao,
            data_escala: dataAncora,
            acao: 'CONFIG_DOSSIE_RH',
            status_anterior: cfgAnt ? `${cfgAnt.modelo_escala} (${cfgAnt.horario})` : null,
            status_novo: `${modelo} (${horario})`,
            jornada_anterior: cfgAnt?.jornada_horas || null,
            jornada_nova: jornada,
            turno_anterior: cfgAnt?.horario || null,
            turno_novo: horario,
            modelo_escala: modelo,
            observacao: obs,
            alterado_por: usuario,
            alterado_em: agora
        }]);

        if (!silencioso) {
            alert('Escala do colaborador salva com sucesso!');
            await window.carregarEscalaDossieColaborador(colabId);
        }
    } catch (e) {
        console.error('Erro ao salvar escala no dossiê:', e);
        if (!silencioso) alert('Erro ao salvar escala: ' + e.message);
    }
};

// ==================== GESTÃO DOS CURSOS GLOBAIS DINÂMICOS ====================
window.montarCamposCursosDinamicosFull = function(vencimentosSalvos = {}) {
    const container = document.getElementById('containerCursosDinamicos');
    if (!container) return;
    container.innerHTML = '';

    if (window.listaCursosAtivos.length === 0) {
        container.innerHTML = `<p style="color:var(--text-secondary); font-size:0.8rem; grid-column:1/-1;">Nenhum curso cadastrado globalmente.</p>`;
        return;
    }

    window.listaCursosAtivos.forEach(curso => {
        const valorData = vencimentosSalvos[curso.nome] || '';
        const inputId = `curso_input_${curso.id || curso.nome.replace(/\s+/g, '_')}`;
        const div = document.createElement('div');
        div.className = 'form-group-dark';
        div.innerHTML = `
            <label>${curso.nome} *</label>
            <input type="date" id="${inputId}" class="input-curso-dinamico" data-cursonome="${curso.nome}" value="${valorData}">
        `;
        container.appendChild(div);
    });
};

window.carregarCursosGlobais = async function() {
    try {
        let query = window.supabaseClient.from('rh_cursos').select('*').order('nome', { ascending: true });

        const filialLogada = window.obterFilialUsuarioLogadoRH();
        if (filialLogada !== null) {
            query = query.eq('filial_id', filialLogada);
        }

        const { data, error } = await query;
        if (error) throw error;
        window.listaCursosAtivos = data || [];
    } catch (e) { console.error("Erro ao buscar cursos globais:", e); }
};

window.abrirModalGerenciarCursos = async function() {
    await window.carregarCursosGlobais();
    document.getElementById('novoCursoNome').value = '';
    window.renderizarListaCursosGlobais();
    document.getElementById('modalGerenciarCursos').classList.add('show');
};

window.fecharModalGerenciarCursos = function() {
    document.getElementById('modalGerenciarCursos').classList.remove('show');
};

window.renderizarListaCursosGlobais = function() {
    const container = document.getElementById('listaCursosGlobais');
    if (!container) return;
    container.innerHTML = '';

    if (window.listaCursosAtivos.length === 0) {
        container.innerHTML = `<p style="color: var(--text-secondary); text-align:center; padding:15px; font-size:0.85rem;">Lista de cursos vazia.</p>`;
        return;
    }

    window.listaCursosAtivos.forEach(curso => {
        container.innerHTML += `
            <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(255,255,255,0.05); padding:8px 12px; border-radius:6px; border:1px solid var(--border-dim);">
                <span style="color:#fff; font-weight:600; font-size:0.9rem;"><i class="fas fa-graduation-cap" style="color:#8b5cf6; margin-right:8px;"></i> ${curso.nome}</span>
                <button class="btn-icon-only" onclick="window.excluirCursoGlobal('${curso.id}')" title="Excluir Curso"><i class="fas fa-times" style="color:#ef4444;"></i></button>
            </div>
        `;
    });
};

window.salvarNovoCursoGlobal = async function() {
    const nome = document.getElementById('novoCursoNome').value.trim();
    if (!nome) return alert('Digite o nome do curso.');

    try {
        let dados = {
            nome: nome,
            filial_id: window.obterFilialUsuarioLogadoRH()
        };

        await window.supabaseClient.from('rh_cursos').insert([dados]);
        document.getElementById('novoCursoNome').value = '';
        await window.carregarCursosGlobais();
        window.renderizarListaCursosGlobais();

        if (document.getElementById('viewFichaColaborador').style.display === 'block') {
            const vencimentos = {};
            document.querySelectorAll('.input-curso-dinamico').forEach(inp => vencimentos[inp.getAttribute('data-cursonome')] = inp.value);
            window.montarCamposCursosDinamicosFull(vencimentos);
        }
    } catch (e) { alert('Erro ao inserir curso.'); }
};

window.excluirCursoGlobal = async function(id) {
    if (confirm('Remover este curso da lista global?')) {
        try {
            await window.supabaseClient.from('rh_cursos').delete().eq('id', id);
            await window.carregarCursosGlobais();
            window.renderizarListaCursosGlobais();

            if (document.getElementById('viewFichaColaborador').style.display === 'block') {
                const vencimentos = {};
                document.querySelectorAll('.input-curso-dinamico').forEach(inp => vencimentos[inp.getAttribute('data-cursonome')] = inp.value);
                window.montarCamposCursosDinamicosFull(vencimentos);
            }
        } catch (e) { alert('Erro ao excluir o curso.'); }
    }
};

// ==================== IMPRESSÃO DE FICHA E EXPORTAÇÃO EXCEL ====================
window.gerarHtmlFichaColaborador = function(colaboradores) {
    let html = `<html><head><title>Ficha Cadastral</title><style>
        body { font-family: Arial, sans-serif; font-size: 13px; color: #000; }
        .page-break { page-break-after: always; }
        .header { text-align: center; margin-bottom: 20px; border-bottom: 2px solid #000; padding-bottom: 10px; }
        .header h2 { margin: 0; font-size: 18px; }
        .header h3 { margin: 5px 0 0 0; font-size: 14px; font-weight: normal; color: #444; }
        .section-title { background: #f0f0f0; padding: 6px; font-weight: bold; border: 1px solid #000; margin-top: 15px; text-transform: uppercase; font-size: 11px; }
        .row { display: flex; border-left: 1px solid #000; border-right: 1px solid #000; border-bottom: 1px solid #000; }
        .row:first-of-type { border-top: 1px solid #000; }
        .col { padding: 8px; border-right: 1px solid #000; flex: 1; }
        .col:last-child { border-right: none; }
        .label { font-size: 10px; color: #555; display: block; text-transform: uppercase; margin-bottom: 2px; }
        .val { font-weight: bold; font-size: 12px; }
    </style></head><body>`;

    const fmtDt = (d) => d ? d.split('-').reverse().join('/') : '-';

    colaboradores.forEach(c => {
        let cursosHtml = '';
        if (c.cursos_vencimentos && Object.keys(c.cursos_vencimentos).length > 0) {
            cursosHtml = `<div class="section-title">Cursos e Treinamentos</div>`;
            for (let [curso, data] of Object.entries(c.cursos_vencimentos)) {
                cursosHtml += `<div class="row"><div class="col"><span class="label">${curso} (Vencimento)</span><span class="val">${fmtDt(data)}</span></div></div>`;
            }
        }

        const ehPJ = typeof window.isContratoPJRH === 'function'
            ? window.isContratoPJRH(c.tipo_contrato)
            : (String(c.tipo_contrato || '').toUpperCase().includes('PJ') || String(c.tipo_contrato || '').toLowerCase().includes('terceirizado'));

        const salarioExibir = ehPJ
            ? 'Negociação externa (PJ)'
            : (c.salario_base !== null && c.salario_base !== undefined && c.salario_base !== ''
                ? Number(c.salario_base).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                : '-');

        html += `
        <div class="page-break">
            <div class="header">
                <h2>SERRANA FLORESTAL</h2>
                <h3>FICHA CADASTRAL DE COLABORADOR</h3>
            </div>
            
            <div class="section-title">Dados Pessoais e Contratuais</div>
            <div class="row">
                <div class="col" style="flex:2"><span class="label">Nome Completo</span><span class="val">${c.nome}</span></div>
                <div class="col"><span class="label">Matrícula</span><span class="val">${c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : '-'}</span></div>
            </div>
            <div class="row">
                <div class="col"><span class="label">CPF</span><span class="val">${c.cpf || '-'}</span></div>
                <div class="col"><span class="label">RG</span><span class="val">${c.rg || '-'}</span></div>
                <div class="col"><span class="label">Data de Nascimento</span><span class="val">${fmtDt(c.data_nascimento)}</span></div>
            </div>
            <div class="row">
                <div class="col"><span class="label">Função / Cargo</span><span class="val">${c.funcao || '-'}</span></div>
                <div class="col"><span class="label">Data de Admissão</span><span class="val">${fmtDt(c.data_admissao)}</span></div>
                <div class="col"><span class="label">Status</span><span class="val">${c.status || 'Ativo'}</span></div>
            </div>
            
            <div class="row">
                <div class="col"><span class="label">Tipo de Contrato</span><span class="val">${c.tipo_contrato || '-'}</span></div>
                <div class="col"><span class="label">Vencimento Experiência</span><span class="val">${fmtDt(c.vencimento_experiencia)}</span></div>
                <div class="col"><span class="label">Data Desligamento</span><span class="val">${fmtDt(c.data_desligamento)}</span></div>
            </div>
            
            <div class="row">
                <div class="col" style="flex:2"><span class="label">Endereço</span><span class="val">${c.endereco || '-'}</span></div>
                <div class="col"><span class="label">Cidade / UF</span><span class="val">${c.cidade || '-'}${c.uf ? ' - ' + c.uf : ''}</span></div>
                <div class="col"><span class="label">CEP</span><span class="val">${c.cep || '-'}</span></div>
            </div>
            <div class="row">
                <div class="col"><span class="label">E-mail Corp</span><span class="val">${c.email_corp || '-'}</span></div>
                <div class="col"><span class="label">Telefone</span><span class="val">${c.telefone || '-'}</span></div>
            </div>
            <div class="row">
                <div class="col"><span class="label">Sindicato</span><span class="val">${c.ativo_sindicato || '-'}</span></div>
                <div class="col"><span class="label">Plano de Saúde</span><span class="val">${c.plano_saude || '-'}</span></div>
                <div class="col"><span class="label">Salário Base</span><span class="val">${salarioExibir}</span></div>
            </div>

            <div class="section-title">Dados Bancários & Contato de Emergência</div>
            <div class="row">
                <div class="col"><span class="label">Banco</span><span class="val">${c.banco || '-'}</span></div>
                <div class="col"><span class="label">Agência</span><span class="val">${c.agencia || '-'}</span></div>
                <div class="col"><span class="label">Conta</span><span class="val">${c.conta || '-'}</span></div>
                <div class="col"><span class="label">Chave PIX</span><span class="val">${c.chave_pix || '-'}</span></div>
            </div>
            <div class="row">
                <div class="col" style="flex:2"><span class="label">Nome (Emergência)</span><span class="val">${c.emergencia_nome || '-'}</span></div>
                <div class="col"><span class="label">Telefone (Emergência)</span><span class="val">${c.emergencia_tel || '-'}</span></div>
            </div>

            <div class="section-title">Habilitação, Saúde e Uniforme</div>
            <div class="row">
                <div class="col"><span class="label">Nº CNH</span><span class="val">${c.cnh_numero || '-'}</span></div>
                <div class="col"><span class="label">Categoria CNH</span><span class="val">${c.cnh_categoria || '-'}</span></div>
                <div class="col"><span class="label">Vencimento CNH</span><span class="val">${fmtDt(c.cnh_vencimento)}</span></div>
            </div>
            <div class="row">
                <div class="col"><span class="label">Vencimento ASO</span><span class="val">${fmtDt(c.aso_vencimento)}</span></div>
                <div class="col"><span class="label">Vencimento Toxicológico</span><span class="val">${fmtDt(c.toxicologico_vencimento)}</span></div>
            </div>
            <div class="row">
                <div class="col"><span class="label">Tamanho Camisa</span><span class="val">${c.tamanho_camisa || '-'}</span></div>
                <div class="col"><span class="label">Tamanho Calça</span><span class="val">${c.tamanho_calca || '-'}</span></div>
                <div class="col"><span class="label">Nº Calçado</span><span class="val">${c.tamanho_calcado || '-'}</span></div>
            </div>

            ${cursosHtml}

            <div class="section-title">Observações</div>
            <div class="row" style="min-height: 80px;">
                <div class="col"><span class="val">${c.observacoes || '-'}</span></div>
            </div>
        </div>`;
    });
    html += `</body></html>`;
    return html;
};

window.imprimirFichaColaborador = function(id) {
    const colab = window.listaColaboradoresDb.find(c => c.id === id);
    if (!colab) return;
    const html = window.gerarHtmlFichaColaborador([colab]);
    const win = window.open('', '_blank');
    win.document.write(html);
    win.document.close();
    setTimeout(() => { win.print(); win.close(); }, 500);
};

window.exportarTodasFichas = function() {
    if (window.listaColaboradoresDb.length === 0) return alert("Nenhum colaborador encontrado.");
    const html = window.gerarHtmlFichaColaborador(window.listaColaboradoresDb);
    const win = window.open('', '_blank');
    win.document.write(html);
    win.document.close();
    setTimeout(() => { win.print(); win.close(); }, 500);
};

window.exportarExcelColaboradores = function(statusExportacao = 'todos') {
    let baseDados = window.colaboradoresFiltradosRH && window.colaboradoresFiltradosRH.length > 0
        ? window.colaboradoresFiltradosRH
        : window.listaColaboradoresDb;

    let colaboradores = baseDados;

    if (statusExportacao === 'ativos') {
        colaboradores = baseDados.filter(c => c.status !== 'Inativo' && c.status !== 'Desligado');
    } else if (statusExportacao === 'inativos') {
        colaboradores = baseDados.filter(c => c.status === 'Inativo' || c.status === 'Desligado');
    }

    if (!colaboradores || colaboradores.length === 0) {
        alert("Não há colaboradores para exportar com o filtro selecionado.");
        return;
    }

    const getNomeSetor = (setor_id) => {
        if (!setor_id) return 'Sem Setor';
        const selectSetor = document.getElementById('filtroSetorLista');
        if (selectSetor) {
            const option = Array.from(selectSetor.options).find(opt => opt.value == setor_id);
            if (option) return option.text;
        }
        return 'Sem Setor';
    };

    const formatarData = (dataIso) => {
        return dataIso ? dataIso.split('-').reverse().join('/') : '-';
    };

    const dadosMapeados = colaboradores.map(c => {
        return {
            "Nome do Colaborador": c.nome || "",
            "Cargo": c.funcao || "Função não informada",
            "Setor": getNomeSetor(c.setor_id),
            "Cidade": c.cidade || "-",
            "Status": c.status || "Ativo",
            "Data de Admissão": formatarData(c.data_admissao),
            "Vencimento ASO": formatarData(c.aso_vencimento),
            "Vencimento Toxicológico": formatarData(c.toxicologico_vencimento)
        };
    });

    let csvContent = "data:text/csv;charset=utf-8,\uFEFF";
    csvContent += "Nome do Colaborador;Cargo;Setor;Cidade;Status;Data de Admissao;Vencimento ASO;Vencimento Toxicologico\n";

    dadosMapeados.forEach(row => {
        const nome = String(row["Nome do Colaborador"]).replace(/;/g, ",");
        const cargo = String(row["Cargo"]).replace(/;/g, ",");
        const setor = String(row["Setor"]).replace(/;/g, ",");
        const cidade = String(row["Cidade"]).replace(/;/g, ",");
        const status = String(row["Status"]).replace(/;/g, ",");
        const admissao = String(row["Data de Admissão"]).replace(/;/g, ",");
        const aso = String(row["Vencimento ASO"]).replace(/;/g, ",");
        const tox = String(row["Vencimento Toxicológico"]).replace(/;/g, ",");

        csvContent += `${nome};${cargo};${setor};${cidade};${status};${admissao};${aso};${tox}\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);

    const dataAtual = new Date().toLocaleDateString('pt-BR').replace(/\//g, '-');
    link.setAttribute("download", `Relatorio_Colaboradores_${statusExportacao}_${dataAtual}.csv`);

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    const menuExport = document.getElementById('action-menu-export-lote');
    if (menuExport) menuExport.style.display = 'none';
};