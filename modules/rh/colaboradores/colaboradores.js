// ==================== js/colaboradores.js ====================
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

// Funções para o Filtro em Cascata de Setor -> Cargo
window.filtrarCargosPorSetorEvent = function() {
    window.filtrarCargosPorSetor(this.value);
};

window.filtrarCargosPorSetor = function(setorId) {
    const selCargo = document.getElementById('colFuncao');
    if (!selCargo) return;

    let cargosFiltrados = window.cargosCadastradosDb || [];
    
    if (setorId) {
        cargosFiltrados = cargosFiltrados.filter(c => String(c.setor_id) === String(setorId));
    }

    const valorAtual = selCargo.value;
    
    selCargo.innerHTML = '<option value="">Selecione um cargo...</option>' + cargosFiltrados.map(c => `<option value="${c.nome}">${c.nome}</option>`).join('');
    
    if (valorAtual && cargosFiltrados.some(c => c.nome === valorAtual)) {
        selCargo.value = valorAtual;
    } else if (valorAtual && !setorId && window.cargosCadastradosDb.some(c => c.nome === valorAtual)) {
        selCargo.innerHTML += `<option value="${valorAtual}">${valorAtual}</option>`;
        selCargo.value = valorAtual;
    }

    window.atualizarObrigatoriedadeToxicologico(selCargo.value);
};

// FUNÇÃO AUXILIAR PARA RESGATAR A FILIAL DO USUÁRIO NO RH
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
    if(elNome) elNome.value = '';
    if(elMat) elMat.value = '';
    if(elStatus) elStatus.value = '';
    
    window.filtroPendenciasAtivo = false;
    window.filtroDuplicadosAtivo = false;
    window.paginaAtualRH = 1;
    
    const selSetor = document.getElementById('colSetorId');
    if(selSetor) {
        selSetor.removeEventListener('change', window.filtrarCargosPorSetorEvent);
        selSetor.addEventListener('change', window.filtrarCargosPorSetorEvent);
    }
    
    await window.carregarFiliaisRH();
    await window.carregarSetoresGlobal(); 
    await window.carregarCursosGlobais();
    await window.carregarCargosControladoria(); 
    
    await window.carregarColaboradoresLista();
};

// ==================== AÇÕES RÁPIDAS, EFETIVAÇÃO E TRANSFERÊNCIA ====================
window.toggleActionMenu = function(id) {
    document.querySelectorAll('.action-dropdown-menu').forEach(m => {
        if (m.id !== `action-menu-${id}`) m.style.display = 'none';
    });
    const menu = document.getElementById(`action-menu-${id}`);
    if (menu) menu.style.display = menu.style.display === 'flex' ? 'none' : 'flex';
};

document.addEventListener('click', function(e) {
    if(!e.target.closest('.action-menu-container')) {
        document.querySelectorAll('.action-dropdown-menu').forEach(m => m.style.display = 'none');
    }
});

window.efetivarColaborador = async function(id, nome) {
    if(confirm(`Deseja realmente efetivar ${nome}?\nO contrato passará de Temporário (Experiência) para CLT e os alertas de encerramento serão removidos.`)) {
        try {
            await db.updateColaborador(id, { tipo_contrato: 'CLT' });
            if (typeof window.registrarLogAuditoria === 'function') {
                window.registrarLogAuditoria('RH', 'Efetivação', `Colaborador efetivado (CLT): ${nome}`, 'Info');
            }
            alert('Colaborador efetivado com sucesso!');
            await window.carregarColaboradoresLista();
        } catch (e) {
            console.error(e);
            alert('Erro ao efetivar o colaborador. Verifique sua conexão.');
        }
    }
};

window.abrirModalTransferenciaAtual = function() {
    const id = document.getElementById('colaboradorId').value;
    if (!id) return;
    window.abrirModalTransferirFilial(id);
};

window.abrirModalTransferirFilial = async function(id) {
    const colab = window.listaColaboradoresDb.find(c => String(c.id) === String(id));
    if (!colab) return alert("Colaborador não encontrado.");

    if (!window.listaFiliaisRH || window.listaFiliaisRH.length === 0) {
        await window.carregarFiliaisRH();
    }

    document.getElementById('transfColabId').value = colab.id;
    document.getElementById('transfColabNome').innerText = colab.nome;
    document.getElementById('transfFilialAtual').innerText = window.obterNomeFilialPorIdRH(colab.filial_id);
    document.getElementById('transfMotivo').value = '';

    const selDestino = document.getElementById('transfFilialDestino');
    const filiaisDisponiveis = (window.listaFiliaisRH || []).filter(f => String(f.id) !== String(colab.filial_id));

    if (filiaisDisponiveis.length === 0) {
        selDestino.innerHTML = '<option value="">Nenhuma outra filial disponível</option>';
    } else {
        selDestino.innerHTML = '<option value="">Selecione a filial de destino...</option>' +
            filiaisDisponiveis.map(f => `<option value="${f.id}">${f.nome}</option>`).join('');
    }

    document.getElementById('modalTransferirFilial').classList.add('show');
};

window.fecharModalTransferirFilial = function() {
    document.getElementById('modalTransferirFilial').classList.remove('show');
};

window.confirmarTransferenciaFilial = async function() {
    const id = document.getElementById('transfColabId').value;
    const novaFilialId = document.getElementById('transfFilialDestino').value;
    const motivo = document.getElementById('transfMotivo').value.trim();

    if (!novaFilialId) {
        alert("Selecione a filial de destino para realizar a transferência.");
        return;
    }

    const colab = window.listaColaboradoresDb.find(c => String(c.id) === String(id));
    if (!colab) return;

    const nomeFilialOrigem = window.obterNomeFilialPorIdRH(colab.filial_id);
    const nomeFilialDestino = window.obterNomeFilialPorIdRH(novaFilialId);

    if (!confirm(`Confirmar transferência de ${colab.nome}?\n\nDe: ${nomeFilialOrigem}\nPara: ${nomeFilialDestino}`)) {
        return;
    }

    const btn = document.getElementById('btnConfirmarTransferencia');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Transferindo...';
    }

    try {
        const dataHora = new Date().toLocaleString('pt-BR');
        const responsavel = (window.currentUser && window.currentUser.nome) ? window.currentUser.nome : 'Sistema';
        const registroHist = `[TRANSFERÊNCIA ${dataHora}] De: ${nomeFilialOrigem} -> Para: ${nomeFilialDestino} (Por: ${responsavel})${motivo ? ' | Motivo: ' + motivo : ''}`;
        const novaObs = colab.observacoes ? `${colab.observacoes}\n${registroHist}` : registroHist;

        await db.updateColaborador(id, {
            filial_id: parseInt(novaFilialId),
            setor_id: null,
            observacoes: novaObs
        });

        if (typeof window.registrarLogAuditoria === 'function') {
            window.registrarLogAuditoria('RH', 'Transferência', `Colaborador ${colab.nome} transferido de ${nomeFilialOrigem} para ${nomeFilialDestino}`, 'Info');
        }

        alert(`Colaborador transferido com sucesso para ${nomeFilialDestino}!`);
        window.fecharModalTransferirFilial();
        await window.carregarColaboradoresLista();
        window.voltarParaListagem();
    } catch (e) {
        console.error(e);
        alert("Erro ao transferir colaborador. Verifique sua conexão ou permissões.");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-check"></i> Confirmar Transferência';
        }
    }
};

// ==================== KPIs, PAGINAÇÃO E FILTROS ====================
window.atualizarKPIsRH = function() {
    const todos = window.listaColaboradoresDb || [];
    const ativos = todos.filter(c => c.status === 'Ativo' || !c.status).length;
    
    let comPendencias = 0;
    let duplicados = 0;

    todos.forEach(c => {
        if (c.status !== 'Inativo' && c.status !== 'Desligado') {
            const f1 = window.verificarPendenciasCadastro(c);
            const f2 = window.analisarVencimentosColaborador(c);
            if (f1.length > 0 || f2.length > 0) comPendencias++;
        }
        if (window.isNomeDuplicadoRH(c.nome)) {
            duplicados++;
        }
    });

    const elTotal = document.getElementById('kpiTotalColab');
    const elAtivos = document.getElementById('kpiAtivosColab');
    const elPend = document.getElementById('kpiPendenciasColab');
    const elDup = document.getElementById('kpiDuplicadosColab');

    if (elTotal) elTotal.innerText = todos.length;
    if (elAtivos) elAtivos.innerText = ativos;
    if (elPend) elPend.innerText = comPendencias;
    if (elDup) elDup.innerText = duplicados;

    const btnDup = document.getElementById('btnFiltroDuplicados');
    if (btnDup && !window.filtroDuplicadosAtivo) {
        btnDup.innerHTML = `<i class="fas fa-clone"></i> Duplicados (${duplicados})`;
    }
};

window.aplicarFiltroStatusRapido = function(status) {
    const elStatus = document.getElementById('filtroStatusLista');
    if (elStatus) {
        elStatus.value = elStatus.value === status ? '' : status;
    }
    window.filtrarColaboradoresLista();
};

window.limparTodosFiltrosRH = function() {
    const elNome = document.getElementById('filtroNome');
    const elMat = document.getElementById('filtroMatricula');
    const elSetor = document.getElementById('filtroSetorLista');
    const elStatus = document.getElementById('filtroStatusLista');

    if (elNome) elNome.value = '';
    if (elMat) elMat.value = '';
    if (elSetor) elSetor.value = '';
    if (elStatus) elStatus.value = '';

    window.filtroPendenciasAtivo = false;
    window.filtroDuplicadosAtivo = false;

    window.atualizarEstiloBotoesFiltroRH();
    window.filtrarColaboradoresLista();
};

window.atualizarEstiloBotoesFiltroRH = function() {
    const btnPend = document.getElementById('btnFiltroPendencias');
    const cardPend = document.getElementById('kpiCardPendencias');
    if (btnPend) {
        if (window.filtroPendenciasAtivo) {
            btnPend.classList.remove('btn-danger-outline');
            btnPend.classList.add('btn-danger-block');
            btnPend.innerHTML = '<i class="fas fa-filter"></i> Filtrando Pendências';
            if (cardPend) cardPend.classList.add('alerta-ativo');
        } else {
            btnPend.classList.remove('btn-danger-block');
            btnPend.classList.add('btn-danger-outline');
            btnPend.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Pendências';
            if (cardPend) cardPend.classList.remove('alerta-ativo');
        }
    }

    const btnDup = document.getElementById('btnFiltroDuplicados');
    const cardDup = document.getElementById('kpiCardDuplicados');
    const qtdDup = (window.listaColaboradoresDb || []).filter(c => window.isNomeDuplicadoRH(c.nome)).length;
    if (btnDup) {
        if (window.filtroDuplicadosAtivo) {
            btnDup.style.background = '#f59e0b';
            btnDup.style.color = '#0f172a';
            btnDup.innerHTML = `<i class="fas fa-filter"></i> Filtrando Duplicados (${qtdDup})`;
            if (cardDup) cardDup.classList.add('dup-ativo');
        } else {
            btnDup.style.background = '';
            btnDup.style.color = '#fbbf24';
            btnDup.innerHTML = `<i class="fas fa-clone"></i> Duplicados (${qtdDup})`;
            if (cardDup) cardDup.classList.remove('dup-ativo');
        }
    }
};

window.carregarColaboradoresLista = async function() {
    try {
        const tbody = document.getElementById('tbListaColaboradores');
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;"><i class="fas fa-spinner fa-spin"></i> Carregando banco de dados...</td></tr>`;
        
        window.listaColaboradoresDb = await db.getColaboradores();
        window.mapearNomesDuplicadosRH();
        window.atualizarKPIsRH();
        window.atualizarEstiloBotoesFiltroRH();
        window.filtrarColaboradoresLista(); 
    } catch (e) {
        console.error(e);
        alert("Erro ao carregar lista de colaboradores.");
    }
};

window.toggleFiltroPendencias = function() {
    window.filtroPendenciasAtivo = !window.filtroPendenciasAtivo;
    window.atualizarEstiloBotoesFiltroRH();
    window.filtrarColaboradoresLista();
};

window.toggleFiltroDuplicados = function() {
    window.filtroDuplicadosAtivo = !window.filtroDuplicadosAtivo;
    window.atualizarEstiloBotoesFiltroRH();
    window.filtrarColaboradoresLista();
};

window.filtrarColaboradoresLista = function() {
    const elNome = document.getElementById('filtroNome');
    const elMat = document.getElementById('filtroMatricula');
    const elSetor = document.getElementById('filtroSetorLista');
    const elStatus = document.getElementById('filtroStatusLista');
    
    if (!elNome || !elMat || !elSetor) return;

    const termoNome = elNome.value.toLowerCase().trim();
    const termoMatricula = elMat.value.toLowerCase().trim();
    const termoSetor = elSetor.value; 
    const termoStatus = elStatus ? elStatus.value : '';
    
    window.colaboradoresFiltradosRH = window.listaColaboradoresDb.filter(c => {
        const nomeMatch = !termoNome || 
            (c.nome && c.nome.toLowerCase().includes(termoNome)) || 
            (c.funcao && c.funcao.toLowerCase().includes(termoNome)) ||
            (c.cpf && c.cpf.toLowerCase().includes(termoNome));
        const matMatch = !termoMatricula || (c.cod_funcionario && String(c.cod_funcionario).includes(termoMatricula));
        const setorMatch = !termoSetor || (String(c.setor_id) === String(termoSetor));
        
        let statusMatch = true;
        if (termoStatus) {
            if (termoStatus === 'Inativo') {
                statusMatch = (c.status === 'Inativo' || c.status === 'Desligado');
            } else {
                statusMatch = ((c.status || 'Ativo') === termoStatus);
            }
        }
        
        let pendenciaMatch = true;
        if (window.filtroPendenciasAtivo) {
            if(c.status === 'Inativo' || c.status === 'Desligado') {
                pendenciaMatch = false;
            } else {
                let f1 = window.verificarPendenciasCadastro(c);
                let f2 = window.analisarVencimentosColaborador(c);
                pendenciaMatch = (f1.length > 0 || f2.length > 0);
            }
        }

        let duplicadoMatch = true;
        if (window.filtroDuplicadosAtivo) {
            duplicadoMatch = window.isNomeDuplicadoRH(c.nome);
        }
        
        return nomeMatch && matMatch && setorMatch && statusMatch && pendenciaMatch && duplicadoMatch;
    });

    if (window.filtroDuplicadosAtivo) {
        window.colaboradoresFiltradosRH.sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
    }
    
    window.paginaAtualRH = 1;
    window.renderizarTabelaPaginadaRH();
};

window.mudarPaginaRH = function(direcao) {
    const totalPaginas = Math.ceil(window.colaboradoresFiltradosRH.length / window.itensPorPaginaRH);
    window.paginaAtualRH += direcao;
    
    if (window.paginaAtualRH < 1) window.paginaAtualRH = 1;
    if (window.paginaAtualRH > totalPaginas) window.paginaAtualRH = totalPaginas;
    
    window.renderizarTabelaPaginadaRH();
};

window.renderizarTabelaPaginadaRH = function() {
    const tbody = document.getElementById('tbListaColaboradores');
    if (!tbody) return;
    tbody.innerHTML = '';
    
    const totalItens = window.colaboradoresFiltradosRH.length;
    
    if (totalItens === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#9ca3af; padding: 20px;">Nenhum colaborador encontrado com os filtros aplicados.</td></tr>`;
        document.getElementById('infoPaginacaoRH').innerText = 'Mostrando 0 a 0 de 0';
        document.getElementById('displayPageRH').innerText = '1';
        document.getElementById('btnPagePrevRH').disabled = true;
        document.getElementById('btnPageNextRH').disabled = true;
        return;
    }
    
    const totalPaginas = Math.ceil(totalItens / window.itensPorPaginaRH);
    if (window.paginaAtualRH > totalPaginas) window.paginaAtualRH = totalPaginas;
    
    const startIndex = (window.paginaAtualRH - 1) * window.itensPorPaginaRH;
    const endIndex = Math.min(startIndex + window.itensPorPaginaRH, totalItens);
    
    const itensPagina = window.colaboradoresFiltradosRH.slice(startIndex, endIndex);
    const fmtDtTabela = (d) => d ? d.split('-').reverse().join('/') : '-';

    itensPagina.forEach(c => {
        let corStatus = 'var(--ccol-green-bright)';
        if(c.status === 'Inativo' || c.status === 'Desligado') corStatus = '#ef4444';
        else if(c.status === 'Férias' || c.status === 'Afastado') corStatus = '#f59e0b';
        
        const matriculaFormatada = c.cod_funcionario ? String(c.cod_funcionario).padStart(4, '0') : 'S/ Matrícula';
        
        const pendencias = window.verificarPendenciasCadastro(c);
        let badgeAlertaFaltando = '';
        if (pendencias.length > 0 && c.status !== 'Inativo' && c.status !== 'Desligado') {
            let desc = pendencias.map(p => p.nome || p.key).join(', ');
            badgeAlertaFaltando = `<span title="Cadastro / Documentação Incompleta (${pendencias.length} pendências):\n${desc}" style="color: #ef4444; margin-right: 8px; font-size: 1.1rem; cursor: help;"><i class="fas fa-exclamation-triangle"></i></span>`;
        }

        let badgeVencimentos = '';
        if (c.status !== 'Inativo' && c.status !== 'Desligado') {
            let vencimentos = window.analisarVencimentosColaborador(c);
            if (vencimentos.length > 0) {
                let msg = vencimentos.map(v => `${v.nome} (${v.status})`).join('\n');
                let corPior = vencimentos.some(v => v.status === 'Vencido' || v.status === 'Efetivar ou Desligar') ? '#ef4444' : '#f59e0b';
                badgeVencimentos = `<span title="Avisos de Vencimento:\n${msg}" style="color: ${corPior}; margin-right: 8px; font-size: 1.1rem; cursor: help;"><i class="fas fa-clock"></i></span>`;
            }
        }
        
        let alertasHTML = (badgeAlertaFaltando || badgeVencimentos) ? (badgeAlertaFaltando + badgeVencimentos) : '<span style="color: #10b981; font-size:0.85rem;"><i class="fas fa-check-circle"></i> Tudo OK</span>';
        
        const imgAvatar = c.foto_url ? `<img src="${c.foto_url}" style="width: 32px; height: 32px; border-radius: 50%; object-fit: cover; border: 2px solid var(--border-dim);">` : `<div style="width: 32px; height: 32px; border-radius: 50%; background: #3b82f6; display: flex; align-items: center; justify-content: center; color: #fff; font-weight: bold; font-size: 0.8rem;">${c.nome ? c.nome.charAt(0) : '?'}</div>`;

        const badgeDuplicado = window.isNomeDuplicadoRH(c.nome)
            ? `<span class="badge-duplicado" title="Existem mais colaboradores cadastrados com este mesmo nome"><i class="fas fa-clone"></i> Duplicado</span>`
            : '';

        let nomeSetor = 'Sem Setor';
        if (c.setor_id) {
            const selectSetor = document.getElementById('filtroSetorLista');
            if (selectSetor) {
                const option = Array.from(selectSetor.options).find(opt => opt.value == c.setor_id);
                if (option) nomeSetor = option.text;
            }
        }

        let funcaoHtml = `
            <div style="text-align: left;">
                <span style="background: rgba(255,255,255,0.05); padding: 4px 10px; border-radius: 4px; border: 1px solid var(--border-dim); font-size: 0.85rem; display: inline-block; margin-bottom: 4px; white-space: nowrap;">${c.funcao || 'Função não informada'}</span>
                <div style="font-size: 0.75rem; color: var(--text-secondary); padding-left: 2px;"><i class="fas fa-sitemap"></i> ${nomeSetor}</div>
            </div>
        `;

        let dtAdmissao = fmtDtTabela(c.data_admissao);
        let expFormatada = '-';
        let expStyle = 'color: var(--text-secondary);';
        
        if (c.status === 'Ativo' && c.tipo_contrato === 'Temporário') {
            let expDate = window.getVencimentoExperiencia(c);
            if (expDate) {
                expFormatada = fmtDtTabela(expDate);
                let diasExp = window.diasParaVencer(expDate);
                if (diasExp < 0) {
                    expStyle = 'color: #ef4444; font-weight: bold;'; 
                } else if (diasExp <= 30) {
                    expStyle = 'color: #f59e0b; font-weight: bold;'; 
                } else {
                    expStyle = 'color: var(--ccol-blue-bright);';
                }
            }
        } else if (c.tipo_contrato === 'CLT') {
            expFormatada = '<i class="fas fa-check-circle"></i> Validado';
            expStyle = 'color: #10b981; font-weight: bold;';
        }

        let infoContratoHtml = `
            <div style="font-size: 0.85rem; line-height: 1.5; text-align: left;">
                <div style="color: #94a3b8;">Admissão: <strong style="color: #fff;">${dtAdmissao}</strong></div>
                <div style="color: #94a3b8;">Exp/Status: <span style="${expStyle}">${expFormatada}</span></div>
            </div>
        `;

        let btnEfetivar = '';
        if (c.status === 'Ativo' && c.tipo_contrato === 'Temporário') {
            btnEfetivar = `<button onclick="window.efetivarColaborador('${c.id}', '${String(c.nome).replace(/'/g, "\\'")}')"><i class="fas fa-check-double" style="color: #10b981; width: 15px;"></i> Efetivar (Mudar p/ CLT)</button>`;
        }

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong style="color: var(--ccol-blue-bright); font-size: 1.1rem;">${matriculaFormatada}</strong></td>
            <td style="text-align: left; font-weight: bold; font-size: 1rem;">
                <div style="display: flex; align-items: center; gap: 12px;">
                    ${imgAvatar}
                    <div>
                        <span>${c.nome}</span>
                        ${badgeDuplicado}
                    </div>
                </div>
            </td>
            <td>${funcaoHtml}</td>
            <td>${infoContratoHtml}</td>
            <td>${alertasHTML}</td>
            <td><span style="color: ${corStatus}; font-weight: bold; font-size: 0.9rem;">${c.status || 'Ativo'}</span></td>
            <td style="text-align: right;">
                <div class="action-menu-container" style="position: relative; display: inline-block; text-align: left;">
                    <button class="btn-secondary-dark" style="padding: 6px 12px; font-size: 0.8rem;" onclick="window.toggleActionMenu('${c.id}')">
                        Ações <i class="fas fa-chevron-down" style="font-size: 0.7rem; margin-left: 5px;"></i>
                    </button>
                    <div id="action-menu-${c.id}" class="action-dropdown-menu">
                        <button onclick="window.abrirFichaCompleta('${c.id}')"><i class="fas fa-folder-open" style="color: var(--ccol-blue-bright); width: 15px;"></i> Abrir Dossiê / Editar</button>
                        <button onclick="window.abrirModalTransferirFilial('${c.id}')"><i class="fas fa-exchange-alt" style="color: #c084fc; width: 15px;"></i> Transferir de Filial</button>
                        ${btnEfetivar}
                        <button onclick="window.imprimirFichaColaborador('${c.id}')"><i class="fas fa-id-card" style="color: #10b981; width: 15px;"></i> Imprimir Ficha RH</button>
                        <button onclick="window.imprimirFichaEPI('${c.id}')"><i class="fas fa-hard-hat" style="color: #f59e0b; width: 15px;"></i> Imprimir Entrega de EPI</button>
                    </div>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
    
    document.getElementById('infoPaginacaoRH').innerText = `Mostrando ${startIndex + 1} a ${endIndex} de ${totalItens}`;
    document.getElementById('displayPageRH').innerText = window.paginaAtualRH;
    document.getElementById('btnPagePrevRH').disabled = window.paginaAtualRH === 1;
    document.getElementById('btnPageNextRH').disabled = window.paginaAtualRH === totalPaginas;
};

// ==================== LÓGICA DE ABAS E HEADER ====================
window.mudarAbaFichaRH = function(abaId) {
    document.querySelectorAll('.rh-tab-content').forEach(el => {
        el.style.display = 'none';
        el.classList.remove('active');
    });
    document.querySelectorAll('.rh-tab-btn').forEach(el => el.classList.remove('active'));
    
    const abaAlvo = document.getElementById(abaId);
    if(abaAlvo) {
        abaAlvo.style.display = 'block';
        abaAlvo.classList.add('active');
    }
    const btnAtivo = document.querySelector(`[onclick="window.mudarAbaFichaRH('${abaId}')"]`);
    if(btnAtivo) btnAtivo.classList.add('active');

    if (abaId === 'tabDocumentos') {
        window.sincronizarFardamentoDossie('operacional');
        window.renderizarChecklistDossie();
    }
    if (abaId === 'tabEscala') {
        window.carregarEscalaDossieColaborador(document.getElementById('colaboradorId').value);
    }
};

window.atualizarBadgeStatusHeader = function() {
    const val = document.getElementById('colStatus').value;
    const badge = document.getElementById('displayStatusHeader');
    if(val === 'Ativo') {
        badge.style.background = 'rgba(16, 185, 129, 0.1)';
        badge.style.color = 'var(--ccol-green-bright)';
        badge.style.borderColor = 'rgba(16, 185, 129, 0.3)';
        badge.innerHTML = '<i class="fas fa-check-circle"></i> Ativo';
    } else if(val === 'Inativo' || val === 'Desligado') {
        badge.style.background = 'rgba(239, 68, 68, 0.1)';
        badge.style.color = '#ef4444';
        badge.style.borderColor = 'rgba(239, 68, 68, 0.3)';
        badge.innerHTML = '<i class="fas fa-times-circle"></i> Desligado';
    } else if(val === 'Férias') {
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
    let strCPF = cpf.replace(/[^\d]+/g,'');
    if (strCPF.length !== 11 || /^(\d)\1{10}$/.test(strCPF)) return false;
    let soma = 0, resto;
    for (let i = 1; i <= 9; i++) soma = soma + parseInt(strCPF.substring(i-1, i)) * (11 - i);
    resto = (soma * 10) % 11;
    if ((resto == 10) || (resto == 11)) resto = 0;
    if (resto != parseInt(strCPF.substring(9, 10))) return false;
    soma = 0;
    for (let i = 1; i <= 10; i++) soma = soma + parseInt(strCPF.substring(i-1, i)) * (12 - i);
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
    if (v.length > 8) v = v.substring(0,8);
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
    if(!dataIso) return null;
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
    hj.setHours(0,0,0,0);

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
    if(dtAdmissao) {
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
    if(!dataIso) return null;
    let d = new Date(dataIso + 'T00:00:00');
    let hj = new Date();
    hj.setHours(0,0,0,0);
    return Math.floor((d.getTime() - hj.getTime()) / (1000 * 3600 * 24));
};

window.analisarVencimentosColaborador = function(c) {
    let alertas = [];
    ['cnh_vencimento', 'aso_vencimento', 'toxicologico_vencimento'].forEach(campo => {
        if(c[campo]) {
            let dias = window.diasParaVencer(c[campo]);
            let nomeDoAviso = campo.split('_')[0].toUpperCase();
            if(dias < 0) alertas.push({ nome: nomeDoAviso, status: 'Vencido', cor: '#ef4444' });
            else if(dias <= 30) alertas.push({ nome: nomeDoAviso, status: `Vence em ${dias}d`, cor: '#f59e0b' });
        }
    });
    
    if(c.status === 'Ativo' && c.tipo_contrato === 'Temporário') {
        let expDate = window.getVencimentoExperiencia(c);
        if(expDate) {
            let dias = window.diasParaVencer(expDate);
            if(dias < 0) alertas.push({ nome: 'EXP. VENCIDA', status: 'Efetivar ou Desligar', cor: '#ef4444' });
            else if(dias <= 30) alertas.push({ nome: 'FIM EXPERIÊNCIA', status: `Vence em ${dias}d`, cor: '#f59e0b' });
        }
    }
    
    if(c.cursos_vencimentos) {
        Object.keys(c.cursos_vencimentos).forEach(curso => {
            if (c.cursos_vencimentos[curso]) {
                let dias = window.diasParaVencer(c.cursos_vencimentos[curso]);
                if(dias < 0) alertas.push({ nome: curso, status: 'Vencido', cor: '#ef4444' });
                else if(dias <= 30) alertas.push({ nome: curso, status: `Vence em ${dias}d`, cor: '#f59e0b' });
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
    } catch(e) { console.error("Erro ao carregar setores:", e); }
};

window.carregarCargosControladoria = async function() {
    try {
        let query = window.supabaseClient.from('cargos').select('id, nome, filial_id, setor_id').eq('status', 'Ativo').order('nome', { ascending: true });
        
        const filialLogada = window.obterFilialUsuarioLogadoRH();
        if (filialLogada !== null) {
            query = query.eq('filial_id', filialLogada);
        }

        const { data, error } = await query;
        if (error) throw error;

        window.cargosCadastradosDb = data || [];
        
        const setorAtual = document.getElementById('colSetorId') ? document.getElementById('colSetorId').value : '';
        window.filtrarCargosPorSetor(setorAtual);

    } catch(e) { console.error("Erro ao carregar cargos:", e); }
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
        
        document.getElementById('btnExcluirFicha').style.display = 'flex';
        const btnTransf = document.getElementById('btnTransferirFicha');
        if (btnTransf) btnTransf.style.display = 'flex';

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
        
        document.getElementById('colFuncao').value = c.funcao || '';
        window.atualizarObrigatoriedadeToxicologico(c.funcao || '');
        
        document.getElementById('colTelefone').value = c.telefone || '';
        if (c.telefone) window.mascaraTelefone(document.getElementById('colTelefone'));
        
        if (c.salario_base !== null && c.salario_base !== undefined && c.salario_base !== "") {
            let elSalario = document.getElementById('colSalario');
            elSalario.value = (parseFloat(c.salario_base) * 100).toFixed(0); 
            window.mascaraMoeda(elSalario);
        } else {
            document.getElementById('colSalario').value = '';
        }
        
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
        
        const pendencias = window.verificarPendenciasCadastro(c);
        if (pendencias.length > 0) {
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
        
        document.getElementById('btnExcluirFicha').style.display = 'none';
        const btnTransf = document.getElementById('btnTransferirFicha');
        if (btnTransf) btnTransf.style.display = 'none';
        
        document.getElementById('colaboradorId').value = '';
        const proximoCod = window.calcularProximaMatriculaFull();
        document.getElementById('colCodFuncionarioDisplay').innerText = String(proximoCod).padStart(4, '0');
        
        const campos = ['colCpf', 'colRg', 'colNome', 'colDataNascimento', 'colDataAdmissao', 
                        'colFuncao', 'colTelefone', 'colSalario', 'colCep', 'colLogradouro', 'colNumero', 'colBairro', 'colCidade', 'colUf', 'colEmailCorp', 'colEmailPessoal',
                        'colContatoEmergenciaNome', 'colContatoEmergenciaTel', 'colBanco', 'colAgencia', 'colConta', 'colChavePix',
                        'colCnhNumero', 'colCnhCategoria', 'colCnhVencimento', 'colExperiencia', 'colAsoVencimento', 'colToxicologico', 'colObservacoes',
                        'colVencimentoExperiencia', 'colDataDesligamento', 'colTipoDesligamento', 'colMotivoDesligamento'];
                        
        campos.forEach(el => document.getElementById(el).value = '');
        
        document.getElementById('colTamanhoCamisa').value = '';
        document.getElementById('colTamanhoCalca').value = '';
        document.getElementById('colTamanhoCalcado').value = '';
        window.sincronizarFardamentoDossie('operacional');
        
        document.getElementById('colStatus').value = 'Ativo';
        document.getElementById('colTipoContrato').value = 'CLT';
        window.atualizarBadgeStatusHeader();
        
        document.getElementById('colSetorId').value = '';
        window.filtrarCargosPorSetor('');
        window.atualizarObrigatoriedadeToxicologico('');

        document.getElementById('colPlanoSaude').value = 'Não';
        document.getElementById('colSindicato').value = 'Não';
        
        window.atualizarLabelsTempo();
        window.montarCamposCursosDinamicosFull({});
        window.renderizarChecklistDossie();
        await window.carregarEscalaDossieColaborador(null);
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
            `Por segurança, não é permitido cadastrar colaboradores com o mesmo nome. Caso ele tenha mudado de unidade, utilize a opção "Transferir de Filial".`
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
        if(valorData) cursosVencimentosObj[nomeCurso] = valorData;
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

    let dados = {
        setor_id: getValue('colSetorId') ? parseInt(getValue('colSetorId')) : null,
        status: getValue('colStatus'),
        tipo_contrato: getValue('colTipoContrato'),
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
        funcao: getValue('colFuncao'),
        telefone: getValue('colTelefone'),
        salario_base: window.parseMoeda(getValue('colSalario')),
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
    } catch(e) { console.error("Erro ao buscar cursos globais:", e); }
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
        
        if(document.getElementById('viewFichaColaborador').style.display === 'block') {
            const vencimentos = {};
            document.querySelectorAll('.input-curso-dinamico').forEach(inp => vencimentos[inp.getAttribute('data-cursonome')] = inp.value);
            window.montarCamposCursosDinamicosFull(vencimentos);
        }
    } catch(e) { alert('Erro ao inserir curso.'); }
};

window.excluirCursoGlobal = async function(id) {
    if (confirm('Remover este curso da lista global?')) {
        try {
            await window.supabaseClient.from('rh_cursos').delete().eq('id', id);
            await window.carregarCursosGlobais();
            window.renderizarListaCursosGlobais();
            
            if(document.getElementById('viewFichaColaborador').style.display === 'block') {
                const vencimentos = {};
                document.querySelectorAll('.input-curso-dinamico').forEach(inp => vencimentos[inp.getAttribute('data-cursonome')] = inp.value);
                window.montarCamposCursosDinamicosFull(vencimentos);
            }
        } catch(e) { alert('Erro ao excluir o curso.'); }
    }
};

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
        if(c.cursos_vencimentos && Object.keys(c.cursos_vencimentos).length > 0) {
            cursosHtml = `<div class="section-title">Cursos e Treinamentos</div>`;
            for(let [curso, data] of Object.entries(c.cursos_vencimentos)) {
                cursosHtml += `<div class="row"><div class="col"><span class="label">${curso} (Vencimento)</span><span class="val">${fmtDt(data)}</span></div></div>`;
            }
        }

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
                <div class="col"><span class="label">Salário Base</span><span class="val">R$ ${c.salario_base || '-'}</span></div>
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

// ==================== EXPORTAÇÃO EXCEL ====================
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