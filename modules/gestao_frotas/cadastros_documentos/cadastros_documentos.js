/* =========================================================
   MÓDULO: CADASTROS E DOCUMENTOS (CRLV DIGITAL)
   Depende de: cadastros_crlv_parser.js (window.FrotaCRLVParser)
   Inclui: Data Entrada, Edição Completa com Auditoria e Transferências com Aceite
   ========================================================= */

window.initFrotaCadastros = function () {
    const P = window.FrotaCRLVParser;
    if (!P) {
        console.error("FrotaCRLVParser não carregado. Verifique a importação no index.html.");
        return;
    }

    const DATA_ENTRADA_PADRAO = "2026-04-01";

    let listaVeiculosMemoria = [];
    let listaManutencaoMemoria = [];
    let listaPendenciasMemoria = [];
    let listaPendenciasFiltradasMemoria = [];
    let listaTransferenciasMemoria = [];
    let itensLoteAnalisados = [];
    let mapaFiliais = {};
    let pdfBlobPendente = null;
    let veiculoEmEdicao = null;

    let placaEmAtualizacao = null;
    let filialEmAtualizacao = null;
    let novoPDFEmAtualizacao = null;
    let novosDadosEmAtualizacao = null;

    function getSupabaseClient() {
        return window.supabaseClient || (typeof supabase !== "undefined" ? supabase : (typeof db !== "undefined" && db.supabase ? db.supabase : null));
    }

    function getUsuarioAtualNome() {
        if (!window.currentUser) return "Sistema";
        const nome = window.currentUser.nome || window.currentUser.username || window.currentUser.email || "Usuário";
        if (window.currentUser.nome && window.currentUser.username && window.currentUser.nome !== window.currentUser.username) {
            return `${window.currentUser.nome} (${window.currentUser.username})`;
        }
        return nome;
    }

    function isUsuarioGlobal() {
        return !!(window.currentUser && (
            window.currentUser.role === 'SuperAdmin' ||
            window.currentUser.filial_id === null ||
            window.currentUser.is_global_session === true
        ));
    }

    function formatarDataHoraBR(iso) {
        if (!iso) return "-";
        try {
            return new Date(iso).toLocaleString("pt-BR", {
                day: "2-digit", month: "2-digit", year: "numeric",
                hour: "2-digit", minute: "2-digit"
            });
        } catch {
            return iso;
        }
    }

    function normalizarDataISO(valor) {
        if (!valor) return "";
        return String(valor).split("T")[0].trim();
    }

    function encontrarVeiculo(placa, filialId) {
        return listaVeiculosMemoria.find(x =>
            x.placa === placa &&
            (filialId === null || filialId === undefined || String(x.filial_id) === String(filialId))
        );
    }

    async function registrarHistoricoVeiculo(veiculo, acao, detalhes = {}) {
        try {
            const sb = getSupabaseClient();
            if (!sb) return;
            await sb.from("frotas_documentos_historico").insert({
                frota_documento_id: veiculo.id ? String(veiculo.id) : null,
                placa: veiculo.placa,
                filial_id: detalhes.filial_id !== undefined ? detalhes.filial_id : veiculo.filial_id,
                acao,
                ultimo_dia_trabalho: detalhes.ultimo_dia_trabalho || null,
                motivo: detalhes.motivo || null,
                usuario: getUsuarioAtualNome(),
                criado_em: new Date().toISOString()
            });
        } catch (err) {
            console.warn("Aviso: não foi possível gravar em frotas_documentos_historico:", err);
        }
    }

    function compararAlteracoesVeiculo(antigo, novoPayload) {
        const camposComparacao = [
            { label: "Filial", ant: mapaFiliais[antigo.filial_id] || String(antigo.filial_id || ""), nov: mapaFiliais[novoPayload.filial_id] || String(novoPayload.filial_id || "") },
            { label: "Categoria", ant: antigo.tipo_veiculo || "", nov: novoPayload.tipo_veiculo || "" },
            { label: "Frota / Apelido", ant: antigo.apelido || "", nov: novoPayload.apelido || "" },
            { label: "GO / RMT", ant: antigo.numero_go || "", nov: novoPayload.numero_go || "" },
            { label: "Data Entrada", ant: P.formatarDataBR(antigo.data_entrada), nov: P.formatarDataBR(novoPayload.data_entrada) },
            { label: "Placa", ant: antigo.placa || "", nov: novoPayload.placa || "" },
            { label: "Renavam", ant: antigo.renavam || "", nov: novoPayload.renavam || "" },
            { label: "Exercício", ant: String(antigo.exercicio || ""), nov: String(novoPayload.exercicio || "") },
            { label: "Ano Fabricação", ant: String(antigo.ano_fabricacao || ""), nov: String(novoPayload.ano_fabricacao || "") },
            { label: "Ano Modelo", ant: String(antigo.ano_modelo || ""), nov: String(novoPayload.ano_modelo || "") },
            { label: "Chassi", ant: antigo.chassi || "", nov: novoPayload.chassi || "" },
            { label: "Marca / Modelo", ant: antigo.marca_modelo || "", nov: novoPayload.marca_modelo || "" },
            { label: "Espécie / Tipo", ant: antigo.especie_tipo || "", nov: novoPayload.especie_tipo || "" },
            { label: "Cor", ant: antigo.cor || "", nov: novoPayload.cor || "" },
            { label: "Combustível", ant: antigo.combustivel || "", nov: novoPayload.combustivel || "" },
            { label: "Nº CRV", ant: antigo.numero_crv || "", nov: novoPayload.numero_crv || "" },
            { label: "Potência", ant: antigo.potencia || "", nov: novoPayload.potencia || "" },
            { label: "PBT", ant: antigo.peso_bruto || "", nov: novoPayload.peso_bruto || "" },
            { label: "Proprietário", ant: antigo.proprietario_nome || "", nov: novoPayload.proprietario_nome || "" },
            { label: "CPF / CNPJ", ant: antigo.cpf_cnpj || "", nov: novoPayload.cpf_cnpj || "" },
            { label: "Município", ant: antigo.local_registro || antigo.municipio_registro || "", nov: novoPayload.local_registro || "" },
            { label: "UF", ant: antigo.uf || "", nov: novoPayload.uf || "" },
            { label: "Data Emissão", ant: antigo.data_emissao || "", nov: novoPayload.data_emissao || "" }
        ];

        const alteracoes = [];
        camposComparacao.forEach(c => {
            const vAnt = String(c.ant || "").trim();
            const vNov = String(c.nov || "").trim();
            if (vAnt !== vNov) {
                alteracoes.push(`${c.label}: "${vAnt || "-"}" → "${vNov || "-"}"`);
            }
        });

        if (novoPayload._pdfSubstituido) {
            alteracoes.push(`PDF CRLV: documento atualizado/anexado`);
        }

        return alteracoes;
    }

    // =====================================================
    // INICIALIZAÇÃO
    // =====================================================
    async function inicializarModulo() {
        if (typeof window.configurarModaisBaseFrotas === "function") {
            window.configurarModaisBaseFrotas();
        }
        adicionarOpcaoInativosNoFiltro();
        await carregarFiliaisSelect();
        popularSelectUFs();
        configurarEventosGerais();
        await carregarListaVeiculos();
    }

    function adicionarOpcaoInativosNoFiltro() {
        const selStatus = document.getElementById("filtroStatusTabela");
        if (!selStatus || selStatus.querySelector('option[value="inativo"]')) return;
        const opt = document.createElement("option");
        opt.value = "inativo";
        opt.textContent = "Inativos (Histórico)";
        selStatus.appendChild(opt);
    }

    async function carregarFiliaisSelect() {
        const selectForm = document.getElementById("filialSelectForm");
        const selectFiltro = document.getElementById("filtroFilialTabela");
        if (!selectForm) return;

        const isGlobal = isUsuarioGlobal();
        let filiais = [];
        try {
            if (typeof db.getTodasFiliaisAdmin === "function") filiais = await db.getTodasFiliaisAdmin();
            else if (typeof db.getFiliais === "function") filiais = await db.getFiliais();
        } catch (e) {
            console.error("Erro ao carregar filiais:", e);
        }

        mapaFiliais = {};
        (filiais || []).forEach(f => { mapaFiliais[f.id] = f.nome; });

        if (isGlobal) {
            selectForm.innerHTML = '<option value="">-- Selecione a Filial --</option>' +
                filiais.map(f => `<option value="${f.id}">${f.nome}</option>`).join("");
            selectForm.disabled = false;
            if (window.currentUser?.filial_id) selectForm.value = window.currentUser.filial_id;
        } else if (window.currentUser?.filial_id) {
            const fid = window.currentUser.filial_id;
            const nome = mapaFiliais[fid] || window.currentUser.filiais?.nome || `Filial ${fid}`;
            mapaFiliais[fid] = nome;
            selectForm.innerHTML = `<option value="${fid}" selected>${nome}</option>`;
            selectForm.disabled = true;
        } else {
            selectForm.innerHTML = '<option value="">-- Sem Filial --</option>';
            selectForm.disabled = true;
        }

        if (selectFiltro) {
            if (isGlobal) {
                selectFiltro.style.display = "inline-block";
                selectFiltro.disabled = false;
                selectFiltro.innerHTML = '<option value="TODAS">Todas as Filiais</option>' +
                    filiais.map(f => `<option value="${f.id}">${f.nome}</option>`).join("");
            } else {
                selectFiltro.style.display = "none";
                selectFiltro.innerHTML = '<option value="TODAS">Todas as Filiais</option>';
            }
        }
    }

    function popularSelectUFs() {
        const sel = document.getElementById("ufSelectForm");
        if (!sel) return;
        const ufs = window.UFS || ["BA", "ES", "MG", "SP", "RJ", "PR", "SC", "RS", "GO", "MT", "MS", "PE", "CE", "AC", "AL", "AM", "AP", "DF", "MA", "PA", "PB", "PI", "RN", "RO", "RR", "SE", "TO"];
        sel.innerHTML = ufs.map(uf => `<option value="${uf}">${uf}</option>`).join("");
    }

    // =====================================================
    // EVENTOS E MODAIS
    // =====================================================
    window.abrirModalCadastroVeiculo = function () {
        veiculoEmEdicao = null;
        const form = document.getElementById("formCRLVVeiculo");
        if (form) form.reset();
        popularSelectUFs();
        if (window.currentUser?.filial_id) {
            const selFilial = document.getElementById("filialSelectForm");
            if (selFilial) selFilial.value = window.currentUser.filial_id;
        }
        const inputDataEntrada = document.getElementById("dataEntradaInputForm");
        if (inputDataEntrada) inputDataEntrada.value = DATA_ENTRADA_PADRAO;

        const titulo = document.getElementById("tituloModalCadastroVeiculo");
        if (titulo) titulo.innerHTML = '<i class="fas fa-truck"></i> Cadastrar Veículo';

        const btnSalvar = document.getElementById("btnSalvarCadastroVeiculo");
        if (btnSalvar) btnSalvar.innerHTML = '<i class="fas fa-save"></i> Salvar Veículo';

        const boxAutoFill = document.getElementById("boxAutoFillCRLV");
        if (boxAutoFill) boxAutoFill.style.display = "flex";

        atualizarRotuloIdentificacao();
        pdfBlobPendente = null;
        document.getElementById("nomeArquivoAnexado").style.display = "none";
        document.getElementById("textoNomeArquivo").textContent = "";
        document.getElementById("modalCadastroVeiculo").style.display = "flex";
    };

    window.fecharModalCadastroVeiculo = function () {
        document.getElementById("modalCadastroVeiculo").style.display = "none";
        pdfBlobPendente = null;
        veiculoEmEdicao = null;
    };

    window.abrirModalImportacaoLote = function () {
        itensLoteAnalisados = [];
        const resumo = document.getElementById("resumoLoteContainer");
        const tbody = document.getElementById("tbodyPreviewLoteCRLV");
        const btnConfirmar = document.getElementById("btnConfirmarLoteCRLV");
        const inputLote = document.getElementById("inputLoteCRLV");
        if (resumo) resumo.style.display = "none";
        if (tbody) tbody.innerHTML = "";
        if (inputLote) inputLote.value = "";
        if (btnConfirmar) {
            btnConfirmar.disabled = true;
            btnConfirmar.style.opacity = "0.5";
            btnConfirmar.style.cursor = "not-allowed";
            btnConfirmar.innerHTML = '<i class="fas fa-check"></i> Confirmar Importação (0)';
        }
        document.getElementById("modalImportacaoLote").style.display = "flex";
    };

    window.fecharModalImportacaoLote = function () {
        document.getElementById("modalImportacaoLote").style.display = "none";
        itensLoteAnalisados = [];
    };

    window.mostrarAjudaVencimento = function () {
        document.getElementById("modalAjudaVencimento").style.display = "flex";
    };

    function atualizarRotuloIdentificacao() {
        const sel = document.getElementById("tipoVeiculoSelect");
        const label = document.getElementById("labelApelidoForm");
        const input = document.getElementById("apelidoInputForm");
        if (!sel || !label || !input) return;

        if (P.tipoUsaGO(sel.value)) {
            label.innerHTML = 'Número do GO / RMT <span style="color:#ef4444;">*</span>';
            input.placeholder = "Ex: GO-2026-0084 ou RMT-01";
        } else {
            label.innerHTML = "Frota / GO / RMT";
            input.placeholder = "Ex: Frota 105, Comboio 01, GSR0001";
        }
    }

    function configurarEventosGerais() {
        const selTipo = document.getElementById("tipoVeiculoSelect");
        const form = document.getElementById("formCRLVVeiculo");
        const inputAutoFill = document.getElementById("inputAutoFillCRLV");
        const inputManualAttach = document.getElementById("inputManualAttachCRLV");
        const inputAtualizarTabela = document.getElementById("inputAtualizarArquivoCRLV");
        const inputLote = document.getElementById("inputLoteCRLV");
        const dropzoneLote = document.getElementById("dropzoneLoteCRLV");
        const btnConfirmarLote = document.getElementById("btnConfirmarLoteCRLV");
        const btnConfirmarAtualizacao = document.getElementById("btnConfirmarAtualizacaoCRLV");

        if (selTipo) selTipo.addEventListener("change", atualizarRotuloIdentificacao);
        if (form) {
            form.removeEventListener("submit", submeterFormularioCRLV);
            form.addEventListener("submit", submeterFormularioCRLV);
        }

        if (inputAutoFill) {
            inputAutoFill.addEventListener("change", e => {
                const file = e.target.files[0];
                inputAutoFill.value = "";
                if (file) processarImportacaoAutomatica(file);
            });
        }

        if (inputManualAttach) {
            inputManualAttach.addEventListener("change", e => {
                const file = e.target.files[0];
                inputManualAttach.value = "";
                if (file) {
                    pdfBlobPendente = file;
                    document.getElementById("textoNomeArquivo").textContent = file.name;
                    document.getElementById("nomeArquivoAnexado").style.display = "inline-flex";
                }
            });
        }

        if (inputAtualizarTabela) {
            inputAtualizarTabela.addEventListener("change", async e => {
                const file = e.target.files[0];
                inputAtualizarTabela.value = "";
                if (!file || !placaEmAtualizacao) return;
                try {
                    novoPDFEmAtualizacao = file;
                    const texto = await window.lerTextoPDF(file);
                    const dados = P.extrairCamposCRLV(texto);
                    const antigo = encontrarVeiculo(placaEmAtualizacao, filialEmAtualizacao);
                    if (antigo) {
                        dados.tipoVeiculo = antigo.tipo_veiculo || "";
                        dados.apelido = antigo.apelido || "";
                        dados.numeroGO = antigo.numero_go || "";
                        dados.filial_id = antigo.filial_id;
                    }
                    dados.placa = (dados.placa || placaEmAtualizacao).toUpperCase();
                    novosDadosEmAtualizacao = dados;
                    window.abrirModalAtualizacao(`Atualizar Documento: ${placaEmAtualizacao}`, antigo, dados, "crlv");
                } catch (err) {
                    alert("Erro ao ler PDF selecionado: " + err.message);
                    placaEmAtualizacao = null;
                    filialEmAtualizacao = null;
                }
            });
        }

        if (inputLote) {
            inputLote.addEventListener("change", async e => {
                const files = Array.from(e.target.files || []);
                inputLote.value = "";
                if (files.length > 0) await processarArquivosLote(files);
            });
        }

        if (dropzoneLote) {
            dropzoneLote.addEventListener("dragover", e => { e.preventDefault(); dropzoneLote.classList.add("dragover"); });
            dropzoneLote.addEventListener("dragleave", () => dropzoneLote.classList.remove("dragover"));
            dropzoneLote.addEventListener("drop", async e => {
                e.preventDefault();
                dropzoneLote.classList.remove("dragover");
                const files = Array.from(e.dataTransfer.files || []).filter(f => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"));
                if (files.length > 0) await processarArquivosLote(files);
            });
        }

        if (btnConfirmarLote) {
            btnConfirmarLote.removeEventListener("click", confirmarImportacaoLote);
            btnConfirmarLote.addEventListener("click", confirmarImportacaoLote);
        }

        if (btnConfirmarAtualizacao) {
            btnConfirmarAtualizacao.removeEventListener("click", confirmarAtualizacaoCRLV);
            btnConfirmarAtualizacao.addEventListener("click", confirmarAtualizacaoCRLV);
        }

        document.querySelectorAll('.modal-overlay').forEach(modal => {
            modal.addEventListener('click', function (e) {
                if (e.target === this) this.style.display = 'none';
            });
        });
    }

    // =====================================================
    // TRANSFERÊNCIAS COM ACEITE DA FILIAL DE DESTINO
    // =====================================================
    async function carregarTransferencias() {
        const sb = getSupabaseClient();
        if (!sb) return;
        try {
            const { data, error } = await sb
                .from("frotas_transferencias")
                .select("*")
                .order("data_envio", { ascending: false })
                .limit(200);
            if (error) throw error;
            listaTransferenciasMemoria = data || [];
        } catch (err) {
            console.warn("Tabela frotas_transferencias ainda não disponível:", err.message);
            listaTransferenciasMemoria = [];
        }
        renderizarPainelTransferenciasPendentes();
    }

    function renderizarPainelTransferenciasPendentes() {
        const painel = document.getElementById("painelTransferenciasPendentes");
        const tbody = document.getElementById("tbodyTransferenciasPendentes");
        const badge = document.getElementById("badgeTransferenciasPendentes");
        if (!painel || !tbody) return;

        const isGlobal = isUsuarioGlobal();
        const minhaFilial = window.currentUser?.filial_id ? String(window.currentUser.filial_id) : null;

        const pendentes = listaTransferenciasMemoria.filter(t => {
            if (t.status !== "PENDENTE") return false;
            if (isGlobal) return true;
            return String(t.filial_destino_id) === minhaFilial || String(t.filial_origem_id) === minhaFilial;
        });

        const pendentesParaAceitar = pendentes.filter(t => isGlobal || String(t.filial_destino_id) === minhaFilial);

        if (badge) {
            if (pendentesParaAceitar.length > 0) {
                badge.textContent = pendentesParaAceitar.length;
                badge.style.display = "inline-block";
            } else {
                badge.style.display = "none";
            }
        }

        if (pendentes.length === 0) {
            painel.style.display = "none";
            tbody.innerHTML = "";
            return;
        }

        painel.style.display = "block";
        tbody.innerHTML = pendentes.map(t => {
            const origem = mapaFiliais[t.filial_origem_id] || `Filial ${t.filial_origem_id}`;
            const destino = mapaFiliais[t.filial_destino_id] || `Filial ${t.filial_destino_id}`;
            const podeAceitar = isGlobal || String(t.filial_destino_id) === minhaFilial;
            const podeCancelar = isGlobal || String(t.filial_origem_id) === minhaFilial;

            let botoes = "";
            if (podeAceitar) {
                botoes += `
                    <button class="btn-primary-green" style="padding: 6px 10px; font-size: 0.78rem; white-space: nowrap;" onclick="window.aceitarTransferenciaFrota('${t.id}')">
                        <i class="fas fa-check"></i> Aceitar
                    </button>
                    <button class="btn-secondary-dark" style="padding: 6px 10px; font-size: 0.78rem; color: #f87171; border-color: rgba(239,68,68,0.4); white-space: nowrap;" onclick="window.recusarTransferenciaFrota('${t.id}')">
                        <i class="fas fa-times"></i> Recusar
                    </button>`;
            }
            if (!podeAceitar && podeCancelar) {
                botoes += `
                    <span class="badge-status warn" style="margin-right: 6px;"><i class="fas fa-clock"></i> Aguardando Aceite</span>
                    <button class="btn-secondary-dark" style="padding: 6px 10px; font-size: 0.78rem; color: #f87171;" onclick="window.cancelarTransferenciaFrota('${t.id}')">
                        <i class="fas fa-ban"></i> Cancelar
                    </button>`;
            }

            return `
                <tr>
                    <td>
                        <strong style="color:#fff;">${t.placa}</strong>
                        <div style="font-size: 0.75rem; color: #94a3b8;">${t.tipo_veiculo || "-"}</div>
                    </td>
                    <td>
                        <span class="badge-filial">${origem}</span>
                        <i class="fas fa-arrow-right" style="color: #c084fc; margin: 0 6px; font-size: 0.75rem;"></i>
                        <span class="badge-filial" style="border-color: rgba(168,85,247,0.5); color: #e9d5ff;">${destino}</span>
                    </td>
                    <td><strong style="color: #e2e8f0;">${t.usuario_envio || "-"}</strong></td>
                    <td style="font-size: 0.82rem; color: #cbd5e1;">${formatarDataHoraBR(t.data_envio)}</td>
                    <td style="font-size: 0.82rem; color: #cbd5e1;">${t.motivo_envio || "-"}</td>
                    <td style="text-align: right;"><div class="pendencia-acoes-wrap">${botoes}</div></td>
                </tr>`;
        }).join("");
    }

    window.abrirModalHistoricoTransferencias = function () {
        const tbody = document.getElementById("tbodyHistoricoTransferencias");
        if (!tbody) return;

        const isGlobal = isUsuarioGlobal();
        const minhaFilial = window.currentUser?.filial_id ? String(window.currentUser.filial_id) : null;

        const lista = listaTransferenciasMemoria.filter(t =>
            isGlobal || String(t.filial_origem_id) === minhaFilial || String(t.filial_destino_id) === minhaFilial
        );

        if (lista.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 30px; color: #94a3b8;">Nenhuma transferência registrada.</td></tr>`;
        } else {
            tbody.innerHTML = lista.map(t => {
                const origem = mapaFiliais[t.filial_origem_id] || `Filial ${t.filial_origem_id}`;
                const destino = mapaFiliais[t.filial_destino_id] || `Filial ${t.filial_destino_id}`;
                const badgeMap = {
                    PENDENTE: `<span class="badge-status warn"><i class="fas fa-clock"></i> Pendente</span>`,
                    ACEITA: `<span class="badge-status ok"><i class="fas fa-check-circle"></i> Aceita</span>`,
                    RECUSADA: `<span class="badge-status danger"><i class="fas fa-times-circle"></i> Recusada</span>`,
                    CANCELADA: `<span class="badge-status" style="background: rgba(148,163,184,0.15); color: #cbd5e1;"><i class="fas fa-ban"></i> Cancelada</span>`
                };
                const obs = t.status === "RECUSADA" && t.motivo_recusa
                    ? `<span style="color:#fca5a5;">Recusa: ${t.motivo_recusa}</span>`
                    : (t.motivo_envio || "-");

                return `
                    <tr>
                        <td><strong style="color:#fff;">${t.placa}</strong><div style="font-size:0.75rem;color:#94a3b8;">${t.tipo_veiculo || ""}</div></td>
                        <td><span class="badge-filial">${origem}</span> <i class="fas fa-arrow-right" style="color:#c084fc;margin:0 4px;"></i> <span class="badge-filial">${destino}</span></td>
                        <td>
                            <strong style="color:#e2e8f0;">${t.usuario_envio || "-"}</strong>
                            <div style="font-size:0.74rem;color:#94a3b8;">${formatarDataHoraBR(t.data_envio)}</div>
                        </td>
                        <td>
                            <strong style="color:#e2e8f0;">${t.usuario_aceite || "-"}</strong>
                            <div style="font-size:0.74rem;color:#94a3b8;">${t.data_aceite ? formatarDataHoraBR(t.data_aceite) : "-"}</div>
                        </td>
                        <td>${badgeMap[t.status] || t.status}</td>
                        <td style="font-size:0.82rem; color:#cbd5e1;">${obs}</td>
                    </tr>`;
            }).join("");
        }

        document.getElementById("modalHistoricoTransferencias").style.display = "flex";
    };

    window.transferirFilialVeiculo = async function (placa, filialId) {
        const v = encontrarVeiculo(placa, filialId);
        if (!v) return;

        const jaPendente = listaTransferenciasMemoria.find(t => t.status === "PENDENTE" && P.normalizarPlaca(t.placa) === P.normalizarPlaca(v.placa));
        if (jaPendente) {
            return Swal.fire({
                icon: 'warning',
                title: 'Transferência já pendente',
                text: `A placa ${v.placa} já possui uma solicitação de transferência aguardando aceite.`,
                background: "#1e293b", color: "#f8fafc"
            });
        }

        const opcoes = Object.entries(mapaFiliais).filter(([id]) => String(id) !== String(v.filial_id));
        if (opcoes.length === 0) return Swal.fire({ icon: 'info', title: 'Sem filiais disponíveis', background: "#1e293b", color: "#f8fafc" });

        const filialAtualNome = mapaFiliais[v.filial_id] || `Filial ${v.filial_id}`;
        const { value: formValues } = await Swal.fire({
            title: '<span style="color:#f8fafc; font-size:1.25rem;">Solicitar Transferência de Filial</span>',
            html: `
                <div style="text-align:left; margin-top:10px;">
                    <div style="background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px 14px; margin-bottom:14px;">
                        <div style="font-size:0.85rem; color:#94a3b8;">Placa: <strong style="color:#fff;">${v.placa}</strong></div>
                        <div style="font-size:0.85rem; color:#94a3b8;">Filial atual: <strong style="color:#60a5fa;">${filialAtualNome}</strong></div>
                        <div style="font-size:0.78rem; color:#c084fc; margin-top:6px;"><i class="fas fa-info-circle"></i> A transferência só será efetivada após o aceite da filial de destino.</div>
                    </div>
                    <label style="display:block; color:#cbd5e1; font-size:0.85rem; margin-bottom:6px;">Filial de Destino *</label>
                    <select id="swalSelectFilialDestino" style="width:100%; padding:10px 12px; background-color:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; margin-bottom:12px;">
                        <option value="">Selecione a filial de destino...</option>
                        ${opcoes.map(([id, nome]) => `<option value="${id}">${nome}</option>`).join("")}
                    </select>
                    <label style="display:block; color:#cbd5e1; font-size:0.85rem; margin-bottom:6px;">Motivo / Observação (Opcional)</label>
                    <input type="text" id="swalMotivoTransf" placeholder="Ex: Remanejamento operacional..." style="width:100%; padding:10px 12px; background-color:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; box-sizing:border-box;" />
                </div>`,
            showCancelButton: true,
            confirmButtonText: 'Enviar Solicitação',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#a855f7',
            background: "#1e293b",
            color: "#f8fafc",
            preConfirm: () => {
                const destino = document.getElementById('swalSelectFilialDestino')?.value;
                if (!destino) return Swal.showValidationMessage('Selecione a filial de destino.');
                return { destino: parseInt(destino, 10), motivo: (document.getElementById('swalMotivoTransf')?.value || "").trim() };
            }
        });

        if (!formValues) return;

        try {
            const sb = getSupabaseClient();
            const { error } = await sb.from("frotas_transferencias").insert([{
                frota_documento_id: v.id ? String(v.id) : null,
                placa: v.placa,
                tipo_veiculo: v.tipo_veiculo || "",
                filial_origem_id: parseInt(v.filial_id, 10),
                filial_destino_id: formValues.destino,
                status: "PENDENTE",
                motivo_envio: formValues.motivo || null,
                usuario_envio: getUsuarioAtualNome(),
                data_envio: new Date().toISOString()
            }]);
            if (error) throw error;

            await carregarListaVeiculos();
            const destinoNome = mapaFiliais[formValues.destino] || `Filial ${formValues.destino}`;
            Swal.fire({
                icon: 'success',
                title: 'Solicitação Enviada!',
                text: `${v.placa} aguardando aceite de ${destinoNome}.`,
                timer: 2200, showConfirmButton: false, background: "#1e293b", color: "#f8fafc"
            });
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: err.message, background: "#1e293b", color: "#f8fafc" });
        }
    };

    window.aceitarTransferenciaFrota = async function (transfId) {
        const t = listaTransferenciasMemoria.find(x => String(x.id) === String(transfId));
        if (!t) return;

        const origemNome = mapaFiliais[t.filial_origem_id] || `Filial ${t.filial_origem_id}`;
        const destinoNome = mapaFiliais[t.filial_destino_id] || `Filial ${t.filial_destino_id}`;

        const { isConfirmed } = await Swal.fire({
            title: `Aceitar recebimento de ${t.placa}?`,
            html: `<p style="color:#cbd5e1;">Origem: <strong>${origemNome}</strong><br>Destino: <strong>${destinoNome}</strong><br>Enviado por: <strong>${t.usuario_envio}</strong></p>`,
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'Sim, Aceitar e Receber',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#22c55e',
            background: "#1e293b", color: "#f8fafc"
        });
        if (!isConfirmed) return;

        try {
            const sb = getSupabaseClient();
            const agora = new Date().toISOString();
            const usuarioRecebedor = getUsuarioAtualNome();

            let qDoc = sb.from("frotas_documentos").update({ filial_id: t.filial_destino_id, atualizado_em: agora });
            qDoc = t.frota_documento_id ? qDoc.eq("id", t.frota_documento_id) : qDoc.eq("placa", t.placa).eq("filial_id", t.filial_origem_id);
            const { error: errDoc } = await qDoc;
            if (errDoc) throw errDoc;

            const { error: errTr } = await sb.from("frotas_transferencias").update({
                status: "ACEITA",
                usuario_aceite: usuarioRecebedor,
                data_aceite: agora
            }).eq("id", t.id);
            if (errTr) throw errTr;

            await registrarHistoricoVeiculo({ id: t.frota_documento_id, placa: t.placa, filial_id: t.filial_destino_id }, "TRANSFERENCIA_FILIAL", {
                filial_id: t.filial_destino_id,
                motivo: `De "${origemNome}" para "${destinoNome}" | Enviado por: ${t.usuario_envio} | Aceito por: ${usuarioRecebedor}`
            });

            await carregarListaVeiculos();
            Swal.fire({ icon: 'success', title: 'Recebimento Confirmado!', text: `${t.placa} agora pertence a ${destinoNome}.`, timer: 2000, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro ao Aceitar', text: err.message, background: "#1e293b", color: "#f8fafc" });
        }
    };

    window.recusarTransferenciaFrota = async function (transfId) {
        const t = listaTransferenciasMemoria.find(x => String(x.id) === String(transfId));
        if (!t) return;

        const { value: motivo, isConfirmed } = await Swal.fire({
            title: `Recusar transferência de ${t.placa}?`,
            input: 'text',
            inputPlaceholder: 'Informe o motivo da recusa...',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Confirmar Recusa',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#ef4444',
            background: "#1e293b", color: "#f8fafc",
            inputValidator: v => !v?.trim() ? 'Informe o motivo da recusa.' : null
        });
        if (!isConfirmed) return;

        try {
            const sb = getSupabaseClient();
            const { error } = await sb.from("frotas_transferencias").update({
                status: "RECUSADA",
                motivo_recusa: motivo.trim(),
                usuario_aceite: getUsuarioAtualNome(),
                data_aceite: new Date().toISOString()
            }).eq("id", t.id);
            if (error) throw error;

            await carregarListaVeiculos();
            Swal.fire({ icon: 'info', title: 'Transferência Recusada', text: `${t.placa} permaneceu na filial de origem.`, timer: 1800, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: err.message, background: "#1e293b", color: "#f8fafc" });
        }
    };

    window.cancelarTransferenciaFrota = async function (transfId) {
        const t = listaTransferenciasMemoria.find(x => String(x.id) === String(transfId));
        if (!t) return;

        const { isConfirmed } = await Swal.fire({
            title: `Cancelar envio de ${t.placa}?`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Sim, Cancelar',
            cancelButtonText: 'Voltar',
            confirmButtonColor: '#ef4444',
            background: "#1e293b", color: "#f8fafc"
        });
        if (!isConfirmed) return;

        try {
            const sb = getSupabaseClient();
            const { error } = await sb.from("frotas_transferencias").update({
                status: "CANCELADA",
                usuario_aceite: getUsuarioAtualNome(),
                data_aceite: new Date().toISOString()
            }).eq("id", t.id);
            if (error) throw error;

            await carregarListaVeiculos();
            Swal.fire({ icon: 'success', title: 'Cancelada!', timer: 1400, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: err.message, background: "#1e293b", color: "#f8fafc" });
        }
    };

    // =====================================================
    // IMPORTAÇÃO AUTOMÁTICA E EM LOTE
    // =====================================================
    async function processarImportacaoAutomatica(file) {
        if (typeof Swal !== "undefined") {
            Swal.fire({ title: 'Lendo Documento...', text: 'Extraindo dados, aguarde.', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        }
        try {
            if (typeof window.lerTextoPDF !== "function") throw new Error("Módulo leitor de PDF não encontrado.");
            const textoCompleto = await window.lerTextoPDF(file);
            const dados = P.extrairCamposCRLV(textoCompleto);
            if (!dados.placa && !dados.renavam && !dados.chassi) {
                throw new Error("Não foi possível identificar dados. O PDF pode ser uma imagem escaneada.");
            }
            preencherFormularioCRLV(dados);
            pdfBlobPendente = file;
            document.getElementById("textoNomeArquivo").textContent = file.name;
            document.getElementById("nomeArquivoAnexado").style.display = "inline-flex";

            if (typeof Swal !== "undefined") {
                Swal.fire({ icon: 'success', title: 'Sucesso!', text: 'Dados extraídos com sucesso. Revise e salve.', timer: 1800, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
            }
        } catch (err) {
            if (typeof Swal !== "undefined") Swal.fire({ icon: 'error', title: 'Erro de Leitura', text: err.message, background: "#1e293b", color: "#f8fafc" });
            else alert("Erro ao extrair: " + err.message);
        }
    }

    function preencherFormularioCRLV(dados) {
        const form = document.getElementById("formCRLVVeiculo");
        if (!form) return;
        Object.entries(dados).forEach(([k, v]) => {
            const el = form.elements[k];
            if (el && v) el.value = v;
        });

        const tipoSel = form.elements["tipoVeiculo"];
        if (tipoSel && !tipoSel.value) {
            const txt = `${dados.especieTipo || ""} ${dados.marcaModelo || ""}`.toUpperCase();
            if (/COMBOIO/i.test(txt)) tipoSel.value = "Comboio";
            else if (/PRANCHA/i.test(txt)) tipoSel.value = "Prancha";
            else if (/TRATOR|CAVALO|TRACAO|TRAÇÃO/i.test(txt)) tipoSel.value = "Cavalo Mecânico";
            else if (/TRITREM/i.test(txt)) tipoSel.value = "Tritrem";
            else if (/BITREM/i.test(txt)) tipoSel.value = "Bitrem";
            else if (/RODOTREM/i.test(txt)) tipoSel.value = "Rodotrem";
            else if (/GRUA/i.test(txt)) tipoSel.value = "Grua";
            else if (/SEMIRREBOQUE|CARRETA/i.test(txt)) tipoSel.value = "Semirreboque";
            else if (/REBOQUE/i.test(txt)) tipoSel.value = "Reboque";
            else if (/ONIBUS|ÔNIBUS/i.test(txt)) tipoSel.value = "Ônibus";
            else if (/CAMINHONETE|AUTOMOVEL|UTILITARIO/i.test(txt)) tipoSel.value = "Frota Leve";
        }
        atualizarRotuloIdentificacao();
    }

    function montarMapaManutencao(frotasManutencao) {
        const mapa = new Map();
        const registrar = (placaBruta, tipoSugerido, itemManut) => {
            const placa = P.normalizarPlaca(placaBruta);
            if (!placa || placa.length < 7 || mapa.has(placa)) return;
            const ident = tipoSugerido === "Cavalo Mecânico"
                ? (itemManut.numero_frota || itemManut.frota || "")
                : (itemManut.go || "");
            mapa.set(placa, { placa, tipoSugerido, filial_id: itemManut.filial_id || 1, ident });
        };

        (frotasManutencao || []).forEach(item => {
            registrar(item.cavalo, "Cavalo Mecânico", item);
            registrar(item.carreta1, "Semirreboque", item);
            registrar(item.carreta2, "Semirreboque", item);
            registrar(item.carreta3, "Semirreboque", item);
        });
        return mapa;
    }

    async function processarArquivosLote(files) {
        if (typeof window.lerTextoPDF !== "function") return alert("Módulo leitor de PDF não encontrado.");
        if (typeof Swal !== "undefined") {
            Swal.fire({ title: `Analisando ${files.length} PDF(s)...`, text: 'Lendo placas e cruzando com a frota ativa.', allowOutsideClick: false, didOpen: () => Swal.showLoading(), background: "#1e293b", color: "#f8fafc" });
        }

        const mapaManut = montarMapaManutencao(listaManutencaoMemoria);
        const mapaDocs = new Map();
        listaVeiculosMemoria.forEach(d => {
            const p = P.normalizarPlaca(d.placa);
            if (p && !mapaDocs.has(p)) mapaDocs.set(p, d);
        });

        const resultados = [];
        const aceitosPorPlaca = new Map();

        for (const file of files) {
            try {
                const texto = await window.lerTextoPDF(file);
                const dados = P.extrairCamposCRLV(texto);
                const placa = P.normalizarPlaca(dados.placa);

                if (!placa || placa.length < 7) {
                    resultados.push({ file, fileName: file.name, placa: "-", filial_id: null, tipoVeiculo: "-", exercicio: dados.exercicio || "-", aceito: false, badgeClass: "danger", motivo: "Placa não identificada" });
                    continue;
                }

                const infoManut = mapaManut.get(placa);
                if (!infoManut) {
                    resultados.push({ file, fileName: file.name, placa, filial_id: null, tipoVeiculo: "-", exercicio: dados.exercicio || "-", aceito: false, badgeClass: "danger", motivo: "Rejeitado: placa não cadastrada na frota ativa" });
                    continue;
                }

                const docExistente = mapaDocs.get(placa);
                const exercicioNovo = parseInt(dados.exercicio, 10) || 0;
                const exercicioAtual = docExistente ? (parseInt(docExistente.exercicio, 10) || 0) : 0;

                let aceito = false, badgeClass = "ok", motivo = "";
                if (!docExistente) { aceito = true; motivo = "Aceito: novo cadastro de CRLV"; }
                else if (!docExistente.pdf_url) { aceito = true; motivo = "Aceito: anexar PDF pendente"; }
                else if (exercicioNovo > exercicioAtual) { aceito = true; motivo = `Aceito: exercício mais recente (${exercicioAtual || "-"} → ${exercicioNovo})`; }
                else { aceito = false; badgeClass = "warn"; motivo = `Rejeitado: já possui CRLV (${exercicioAtual || "-"} >= ${exercicioNovo || "-"})`; }

                const itemAnalisado = {
                    file, fileName: file.name, placa,
                    filial_id: docExistente ? docExistente.filial_id : infoManut.filial_id,
                    tipoVeiculo: docExistente?.tipo_veiculo || infoManut.tipoSugerido,
                    ident: docExistente?.numero_go || docExistente?.apelido || infoManut.ident,
                    exercicio: dados.exercicio || "-", exercicioNum: exercicioNovo,
                    dadosExtraidos: dados, docExistente, aceito, badgeClass, motivo
                };

                if (aceito && aceitosPorPlaca.has(placa)) {
                    const ant = aceitosPorPlaca.get(placa);
                    if (itemAnalisado.exercicioNum > ant.exercicioNum) {
                        ant.aceito = false; ant.badgeClass = "warn"; ant.motivo = `Duplicado no lote (mantido ${itemAnalisado.exercicio})`;
                        aceitosPorPlaca.set(placa, itemAnalisado);
                    } else {
                        itemAnalisado.aceito = false; itemAnalisado.badgeClass = "warn"; itemAnalisado.motivo = `Duplicado no lote (mantido ${ant.exercicio})`;
                    }
                } else if (aceito) {
                    aceitosPorPlaca.set(placa, itemAnalisado);
                }

                resultados.push(itemAnalisado);
            } catch {
                resultados.push({ file, fileName: file.name, placa: "-", filial_id: null, tipoVeiculo: "-", exercicio: "-", aceito: false, badgeClass: "danger", motivo: "Erro ao ler arquivo PDF" });
            }
        }

        if (typeof Swal !== "undefined") Swal.close();
        itensLoteAnalisados = resultados;
        renderizarPreviewLote(resultados);
    }

    function renderizarPreviewLote(resultados) {
        const resumo = document.getElementById("resumoLoteContainer");
        const tbody = document.getElementById("tbodyPreviewLoteCRLV");
        const btnConfirmar = document.getElementById("btnConfirmarLoteCRLV");
        if (!resumo || !tbody) return;

        const aceitos = resultados.filter(r => r.aceito);
        document.getElementById("loteTotalCount").textContent = resultados.length;
        document.getElementById("loteAceitosCount").textContent = aceitos.length;
        document.getElementById("loteRejeitadosCount").textContent = resultados.length - aceitos.length;

        tbody.innerHTML = resultados.map(r => {
            const nomeFilial = r.filial_id ? (mapaFiliais[r.filial_id] || `Filial ${r.filial_id}`) : "-";
            const infoLocal = r.filial_id ? `<span class="badge-filial">${nomeFilial}</span> <span style="color:#94a3b8; font-size:0.8rem;">${r.tipoVeiculo}</span>` : "-";
            return `
                <tr>
                    <td style="max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${r.fileName}"><i class="fas fa-file-pdf" style="color: #60a5fa; margin-right: 6px;"></i>${r.fileName}</td>
                    <td><strong style="color: #fff;">${r.placa}</strong></td>
                    <td>${infoLocal}</td>
                    <td>${r.exercicio}</td>
                    <td><span class="badge-status ${r.badgeClass}">${r.motivo}</span></td>
                </tr>`;
        }).join("");

        resumo.style.display = "block";
        if (btnConfirmar) {
            btnConfirmar.disabled = aceitos.length === 0;
            btnConfirmar.style.opacity = aceitos.length > 0 ? "1" : "0.5";
            btnConfirmar.style.cursor = aceitos.length > 0 ? "pointer" : "not-allowed";
            btnConfirmar.innerHTML = `<i class="fas fa-check"></i> Confirmar Importação (${aceitos.length})`;
        }
    }

    async function confirmarImportacaoLote() {
        const aceitos = itensLoteAnalisados.filter(r => r.aceito);
        if (aceitos.length === 0) return;

        if (typeof Swal !== "undefined") {
            Swal.fire({ title: 'Importando Documentos...', text: `Processando ${aceitos.length} arquivo(s)...`, allowOutsideClick: false, didOpen: () => Swal.showLoading(), background: "#1e293b", color: "#f8fafc" });
        }

        const sb = getSupabaseClient();
        let sucessoCount = 0, erroCount = 0;
        for (const item of aceitos) {
            try {
                const antigo = item.docExistente;
                const tipoFinal = item.tipoVeiculo || "Cavalo Mecânico";
                const ehGO = P.tipoUsaGO(tipoFinal);
                const dadosFinal = {
                    ...item.dadosExtraidos,
                    placa: item.placa,
                    filial_id: parseInt(item.filial_id, 10),
                    tipoVeiculo: tipoFinal,
                    apelido: ehGO ? "" : (antigo?.apelido || item.ident || ""),
                    numeroGO: ehGO ? (antigo?.numero_go || item.ident || "") : "",
                    data_entrada: antigo?.data_entrada || DATA_ENTRADA_PADRAO,
                    atualizado_em: new Date().toISOString()
                };
                if (antigo?.pdf_path && typeof db.deletePdfCRLV === "function") await db.deletePdfCRLV(antigo.pdf_path);
                const uploadRes = await db.uploadPdfCRLV(item.file, item.placa);
                dadosFinal.pdf_url = uploadRes.url;
                dadosFinal.pdf_path = uploadRes.path;
                await db.upsertFrotaDocumento(dadosFinal);

                if (sb && !antigo?.data_entrada) {
                    await sb.from("frotas_documentos")
                        .update({ data_entrada: DATA_ENTRADA_PADRAO })
                        .eq("placa", item.placa)
                        .eq("filial_id", parseInt(item.filial_id, 10));
                }
                sucessoCount++;
            } catch {
                erroCount++;
            }
        }

        window.fecharModalImportacaoLote();
        await carregarListaVeiculos();
        if (typeof Swal !== "undefined") {
            Swal.fire({ icon: erroCount === 0 ? "success" : "warning", title: "Importação Concluída!", text: `${sucessoCount} documento(s) importado(s).${erroCount > 0 ? ` ${erroCount} falha(s).` : ""}`, background: "#1e293b", color: "#f8fafc" });
        }
    }

    // =====================================================
    // PENDÊNCIAS DE CRLV (COM EDIÇÃO INLINE E SALVAR GRUA)
    // =====================================================
    function calcularPendenciasCRLV(frotasManutencao, docsExistentes) {
        const mapaDocsPorFilial = new Map();
        const mapaDocsGlobal = new Map();

        docsExistentes.filter(d => d.ativo !== false).forEach(d => {
            const p = P.normalizarPlaca(d.placa);
            if (!p) return;
            mapaDocsPorFilial.set(`${d.filial_id || 1}_${p}`, d);
            if (!mapaDocsGlobal.has(p)) mapaDocsGlobal.set(p, d);
        });

        const pendencias = [];
        const processadas = new Set();

        const verificarPlaca = (placaBruta, tipoSugerido, itemManut) => {
            const placa = P.normalizarPlaca(placaBruta);
            if (!placa || placa.length < 7) return;
            const filialId = itemManut.filial_id || 1;
            const chave = `${filialId}_${placa}`;
            if (processadas.has(chave)) return;
            processadas.add(chave);

            const doc = mapaDocsPorFilial.get(chave) || mapaDocsGlobal.get(placa);
            const ident = tipoSugerido === "Cavalo Mecânico" ? (itemManut.numero_frota || itemManut.frota || "") : (itemManut.go || "");

            if (!doc) {
                pendencias.push({ placa, tipoSugerido, filial_id: filialId, ident, motivo: "Sem cadastro de CRLV", tipoPendencia: "nao_cadastrado" });
            } else if (!doc.pdf_url && !P.isCategoriaIsentaCRLV(doc.tipo_veiculo)) {
                pendencias.push({ placa, tipoSugerido: doc.tipo_veiculo || tipoSugerido, filial_id: doc.filial_id || filialId, ident: doc.numero_go || doc.apelido || ident, motivo: "Cadastrado sem PDF anexo", tipoPendencia: "sem_pdf" });
            }
        };

        frotasManutencao.forEach(item => {
            verificarPlaca(item.cavalo, "Cavalo Mecânico", item);
            verificarPlaca(item.carreta1, "Semirreboque", item);
            verificarPlaca(item.carreta2, "Semirreboque", item);
            verificarPlaca(item.carreta3, "Semirreboque", item);
        });

        return pendencias;
    }

    function renderizarPainelPendencias(pendencias) {
        const elKpi = document.getElementById("kpiPendentesCRLV");
        const painel = document.getElementById("painelPendenciasCRLV");
        const tbody = document.getElementById("tbodyPendenciasCRLV");

        listaPendenciasFiltradasMemoria = pendencias;
        if (elKpi) elKpi.textContent = pendencias.length;
        if (!painel || !tbody) return;

        if (pendencias.length === 0) {
            painel.style.display = "none";
            tbody.innerHTML = "";
            return;
        }

        painel.style.display = "block";
        tbody.innerHTML = pendencias.map((p, idx) => {
            const nomeFilial = mapaFiliais[p.filial_id] || `Filial ${p.filial_id}`;
            const badgeMotivo = p.tipoPendencia === "nao_cadastrado"
                ? `<span class="badge-status danger"><i class="fas fa-times-circle"></i> ${p.motivo}</span>`
                : `<span class="badge-status warn"><i class="fas fa-file-pdf"></i> ${p.motivo}</span>`;

            const opcoesCategoria = P.CATEGORIAS_VEICULO.map(cat =>
                `<option value="${cat}" ${cat === p.tipoSugerido ? "selected" : ""}>${cat}</option>`
            ).join("");

            const identSafe = String(p.ident || "").replace(/"/g, "&quot;");
            const btnSecundario = p.tipoPendencia === "nao_cadastrado"
                ? `<button class="btn-primary-blue" style="padding: 6px 10px; font-size: 0.78rem; white-space: nowrap;" onclick="window.importarCrlvPendentePorIndice(${idx})"><i class="fas fa-file-import"></i> Importar</button>`
                : `<button class="btn-primary-blue" style="padding: 6px 10px; font-size: 0.78rem; white-space: nowrap;" onclick="window.solicitarAtualizacaoCRLV('${p.placa}', ${p.filial_id})"><i class="fas fa-upload"></i> Anexar PDF</button>`;

            return `
                <tr>
                    <td><span class="badge-filial">${nomeFilial}</span></td>
                    <td><strong style="color: #fff;">${p.placa}</strong></td>
                    <td><select id="pend_tipo_${idx}" class="pendencia-select">${opcoesCategoria}</select></td>
                    <td><input type="text" id="pend_ident_${idx}" class="pendencia-input" value="${identSafe}" placeholder="Frota / GO / RMT" /></td>
                    <td>${badgeMotivo}</td>
                    <td style="text-align: right;">
                        <div class="pendencia-acoes-wrap">
                            <button class="btn-primary-green" style="padding: 6px 10px; font-size: 0.78rem; white-space: nowrap;" onclick="window.salvarPendenciaCRLV(${idx})">
                                <i class="fas fa-save"></i> Salvar
                            </button>
                            ${btnSecundario}
                        </div>
                    </td>
                </tr>`;
        }).join("");
    }

    window.togglePainelPendencias = function () {
        const painel = document.getElementById("painelPendenciasCRLV");
        if (!painel || listaPendenciasMemoria.length === 0) return;
        painel.style.display = painel.style.display === "none" ? "block" : "none";
    };

    window.salvarPendenciaCRLV = async function (idx) {
        const p = listaPendenciasFiltradasMemoria[idx];
        if (!p) return;

        const tipoSelecionado = document.getElementById(`pend_tipo_${idx}`)?.value || p.tipoSugerido;
        const identInformada = (document.getElementById(`pend_ident_${idx}`)?.value || "").trim().toUpperCase();
        const ehGO = P.tipoUsaGO(tipoSelecionado);
        const existente = encontrarVeiculo(p.placa, p.filial_id);

        const payload = {
            ...(existente || {}),
            placa: p.placa,
            filial_id: parseInt(p.filial_id, 10),
            tipoVeiculo: tipoSelecionado,
            apelido: ehGO ? "" : identInformada,
            numeroGO: ehGO ? identInformada : "",
            data_entrada: existente?.data_entrada || DATA_ENTRADA_PADRAO,
            anoFabricacao: existente?.ano_fabricacao || "",
            anoModelo: existente?.ano_modelo || "",
            numeroCRV: existente?.numero_crv || "",
            marcaModelo: existente?.marca_modelo || "",
            especieTipo: existente?.especie_tipo || "",
            pesoBruto: existente?.peso_bruto || "",
            cpfCnpj: existente?.cpf_cnpj || "",
            nome: existente?.proprietario_nome || "",
            local: existente?.local_registro || existente?.municipio_registro || "",
            data: existente?.data_emissao || "",
            uf: existente?.uf || "BA",
            ativo: true,
            atualizado_em: new Date().toISOString()
        };

        try {
            await db.upsertFrotaDocumento(payload);
            const sb = getSupabaseClient();
            if (sb && !existente?.data_entrada) {
                await sb.from("frotas_documentos")
                    .update({ data_entrada: DATA_ENTRADA_PADRAO })
                    .eq("placa", p.placa)
                    .eq("filial_id", parseInt(p.filial_id, 10));
            }
            await carregarListaVeiculos();
            const msgExtra = P.isCategoriaIsentaCRLV(tipoSelecionado)
                ? "Grua confirmada e salva no menu (isenta de CRLV)."
                : "Categoria e Frota/GO/RMT salvos com sucesso.";
            Swal.fire({ icon: "success", title: "Salvo!", text: `${p.placa} — ${msgExtra}`, timer: 1800, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
        } catch (err) {
            Swal.fire({ icon: "error", title: "Erro ao Salvar", text: err.message || String(err), background: "#1e293b", color: "#f8fafc" });
        }
    };

    window.importarCrlvPendentePorIndice = function (idx) {
        const p = listaPendenciasFiltradasMemoria[idx];
        if (!p) return;
        const tipo = document.getElementById(`pend_tipo_${idx}`)?.value || p.tipoSugerido;
        const ident = (document.getElementById(`pend_ident_${idx}`)?.value || "").trim().toUpperCase();
        window.importarCrlvPendente(p.placa, tipo, p.filial_id, ident);
    };

    window.importarCrlvPendente = function (placa, tipoSugerido, filialId, ident) {
        window.abrirModalCadastroVeiculo();
        const form = document.getElementById("formCRLVVeiculo");
        if (!form) return;
        if (form.elements["filial_id"] && filialId) form.elements["filial_id"].value = filialId;
        if (form.elements["tipoVeiculo"] && tipoSugerido) form.elements["tipoVeiculo"].value = tipoSugerido;
        if (form.elements["placa"]) form.elements["placa"].value = placa;
        if (form.elements["apelido"] && ident) form.elements["apelido"].value = ident;
        atualizarRotuloIdentificacao();
        document.getElementById("inputAutoFillCRLV")?.click();
    };

    // =====================================================
    // SUBMISSÃO E EDIÇÃO COMPLETA COM AUDITORIA
    // =====================================================
    window.editarVeiculoCompleto = function (placa, filialId) {
        const v = encontrarVeiculo(placa, filialId);
        if (!v) return;

        veiculoEmEdicao = { ...v };
        pdfBlobPendente = null;

        const form = document.getElementById("formCRLVVeiculo");
        if (!form) return;
        form.reset();
        popularSelectUFs();

        const setVal = (name, value) => {
            if (form.elements[name]) form.elements[name].value = value ?? "";
        };

        setVal("filial_id", v.filial_id);
        setVal("tipoVeiculo", v.tipo_veiculo || "");
        setVal("apelido", v.numero_go || v.apelido || "");
        setVal("dataEntrada", normalizarDataISO(v.data_entrada) || DATA_ENTRADA_PADRAO);
        setVal("placa", v.placa || "");
        setVal("renavam", v.renavam || "");
        setVal("exercicio", v.exercicio || "");
        setVal("anoFabricacao", v.ano_fabricacao || "");
        setVal("anoModelo", v.ano_modelo || "");
        setVal("chassi", v.chassi || "");
        setVal("marcaModelo", v.marca_modelo || "");
        setVal("especieTipo", v.especie_tipo || "");
        setVal("cor", v.cor || "");
        setVal("combustivel", v.combustivel || "");
        setVal("numeroCRV", v.numero_crv || "");
        setVal("potencia", v.potencia || "");
        setVal("pesoBruto", v.peso_bruto || "");
        setVal("nome", v.proprietario_nome || "");
        setVal("cpfCnpj", v.cpf_cnpj || "");
        setVal("local", v.local_registro || v.municipio_registro || "");
        setVal("uf", v.uf || "BA");
        setVal("data", v.data_emissao || "");

        atualizarRotuloIdentificacao();

        const titulo = document.getElementById("tituloModalCadastroVeiculo");
        if (titulo) titulo.innerHTML = `<i class="fas fa-edit" style="color:#fbbf24;"></i> Editar Veículo — ${v.placa}`;

        const btnSalvar = document.getElementById("btnSalvarCadastroVeiculo");
        if (btnSalvar) btnSalvar.innerHTML = '<i class="fas fa-save"></i> Salvar Alterações';

        const boxAutoFill = document.getElementById("boxAutoFillCRLV");
        if (boxAutoFill) boxAutoFill.style.display = "flex";

        const badgeArq = document.getElementById("nomeArquivoAnexado");
        const txtArq = document.getElementById("textoNomeArquivo");
        if (v.pdf_url && badgeArq && txtArq) {
            txtArq.textContent = "PDF já anexado (selecione outro apenas se quiser substituir)";
            badgeArq.style.display = "inline-flex";
        } else if (badgeArq) {
            badgeArq.style.display = "none";
        }

        document.getElementById("modalCadastroVeiculo").style.display = "flex";
    };

    // Mantém compatibilidade com qualquer chamada existente
    window.editarApelidoVeiculo = window.editarVeiculoCompleto;

    async function submeterFormularioCRLV(e) {
        e.preventDefault();
        const form = document.getElementById("formCRLVVeiculo");
        const dados = {};
        Array.from(form.elements).forEach(el => { if (el.name) dados[el.name] = el.value.trim(); });

        if (!dados.filial_id || !dados.placa || !dados.tipoVeiculo) {
            return alert("Preencha Filial, Categoria e Placa.");
        }

        if (P.tipoUsaGO(dados.tipoVeiculo)) {
            dados.numeroGO = dados.apelido || "";
            dados.apelido = "";
            if (!dados.numeroGO) return alert(`Informe o Número do GO / RMT para "${dados.tipoVeiculo}".`);
        } else {
            dados.numeroGO = "";
        }

        dados.placa = P.normalizarPlaca(dados.placa);
        dados.filial_id = parseInt(dados.filial_id, 10);
        dados.data_entrada = normalizarDataISO(dados.dataEntrada) || DATA_ENTRADA_PADRAO;
        dados.atualizado_em = new Date().toISOString();

        const btnSalvar = document.getElementById("btnSalvarCadastroVeiculo");
        if (btnSalvar) { btnSalvar.disabled = true; btnSalvar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...'; }

        let pdfSubstituido = false;
        if (pdfBlobPendente) {
            try {
                if (veiculoEmEdicao?.pdf_path && typeof db.deletePdfCRLV === "function") {
                    await db.deletePdfCRLV(veiculoEmEdicao.pdf_path);
                }
                const res = await db.uploadPdfCRLV(pdfBlobPendente, dados.placa);
                dados.pdf_url = res.url;
                dados.pdf_path = res.path;
                pdfSubstituido = true;
            } catch (err) {
                alert("Aviso: erro ao salvar PDF no Storage (" + err.message + "). O cadastro continuará sem alterar o PDF.");
            }
        } else if (veiculoEmEdicao) {
            dados.pdf_url = veiculoEmEdicao.pdf_url || null;
            dados.pdf_path = veiculoEmEdicao.pdf_path || null;
        }

        const sb = getSupabaseClient();

        try {
            if (veiculoEmEdicao) {
                const payloadUpdate = {
                    filial_id: dados.filial_id,
                    tipo_veiculo: dados.tipoVeiculo,
                    apelido: dados.apelido || null,
                    numero_go: dados.numeroGO || null,
                    data_entrada: dados.data_entrada,
                    placa: dados.placa,
                    renavam: dados.renavam || null,
                    exercicio: dados.exercicio ? parseInt(dados.exercicio, 10) : null,
                    ano_fabricacao: dados.anoFabricacao ? parseInt(dados.anoFabricacao, 10) : null,
                    ano_modelo: dados.anoModelo ? parseInt(dados.anoModelo, 10) : null,
                    chassi: dados.chassi || null,
                    marca_modelo: dados.marcaModelo || null,
                    especie_tipo: dados.especieTipo || null,
                    cor: dados.cor || null,
                    combustivel: dados.combustivel || null,
                    numero_crv: dados.numeroCRV || null,
                    potencia: dados.potencia || null,
                    peso_bruto: dados.pesoBruto || null,
                    proprietario_nome: dados.nome || null,
                    cpf_cnpj: dados.cpfCnpj || null,
                    local_registro: dados.local || null,
                    uf: dados.uf || "BA",
                    data_emissao: dados.data || null,
                    pdf_url: dados.pdf_url,
                    pdf_path: dados.pdf_path,
                    atualizado_em: dados.atualizado_em
                };

                const alteracoes = compararAlteracoesVeiculo(veiculoEmEdicao, { ...payloadUpdate, _pdfSubstituido: pdfSubstituido });

                let q = sb.from("frotas_documentos").update(payloadUpdate);
                q = veiculoEmEdicao.id
                    ? q.eq("id", veiculoEmEdicao.id)
                    : q.eq("placa", veiculoEmEdicao.placa).eq("filial_id", veiculoEmEdicao.filial_id);

                const { error } = await q;
                if (error) throw error;

                if (alteracoes.length > 0) {
                    await registrarHistoricoVeiculo(
                        { id: veiculoEmEdicao.id, placa: dados.placa, filial_id: dados.filial_id },
                        "EDICAO",
                        { motivo: alteracoes.join(" | ") }
                    );
                }

                window.fecharModalCadastroVeiculo();
                await carregarListaVeiculos();
                Swal.fire({
                    icon: "success",
                    title: "Alterações Salvas!",
                    text: alteracoes.length > 0
                        ? `${alteracoes.length} campo(s) atualizado(s) e registrado(s) na auditoria.`
                        : "Nenhuma alteração detectada.",
                    timer: 2000,
                    showConfirmButton: false,
                    background: "#1e293b",
                    color: "#f8fafc"
                });
            } else {
                await db.upsertFrotaDocumento(dados);

                if (sb) {
                    await sb.from("frotas_documentos")
                        .update({ data_entrada: dados.data_entrada })
                        .eq("placa", dados.placa)
                        .eq("filial_id", dados.filial_id);
                }

                await registrarHistoricoVeiculo(
                    { id: null, placa: dados.placa, filial_id: dados.filial_id },
                    "CADASTRO",
                    { motivo: `Veículo cadastrado (Data Entrada: ${P.formatarDataBR(dados.data_entrada)})` }
                );

                window.fecharModalCadastroVeiculo();
                await carregarListaVeiculos();
                Swal.fire({ icon: "success", title: "Veículo Cadastrado!", text: `A placa ${dados.placa} foi salva.`, timer: 1800, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
            }
        } catch (err) {
            Swal.fire({ icon: "error", title: "Erro ao salvar", text: err.message, background: "#1e293b", color: "#f8fafc" });
        } finally {
            if (btnSalvar) {
                btnSalvar.disabled = false;
                btnSalvar.innerHTML = veiculoEmEdicao ? '<i class="fas fa-save"></i> Salvar Alterações' : '<i class="fas fa-save"></i> Salvar Veículo';
            }
        }
    }

    // =====================================================
    // CARREGAMENTO, KPIS E TABELA AGRUPADA
    // =====================================================
    async function carregarListaVeiculos() {
        let lista = [], manut = [];
        try {
            const [docs, fManut] = await Promise.all([
                typeof db.getFrotasDocumentos === "function" ? db.getFrotasDocumentos() : Promise.resolve([]),
                typeof db.getFrotasManutencaoAtivas === "function" ? db.getFrotasManutencaoAtivas() : Promise.resolve([])
            ]);
            lista = docs || [];
            manut = fManut || [];
        } catch (e) {
            console.error("Erro ao ler do Supabase:", e);
        }

        listaVeiculosMemoria = lista;
        listaManutencaoMemoria = manut;
        listaPendenciasMemoria = calcularPendenciasCRLV(listaManutencaoMemoria, listaVeiculosMemoria);

        await carregarTransferencias();
        atualizarKPIs(listaVeiculosMemoria);
        window.aplicarFiltrosTabelaCRLV();
    }

    function atualizarKPIs(lista) {
        const ativa = lista.filter(v => v.ativo !== false);
        let emDia = 0, vencendo = 0, vencidos = 0;
        let countCavalo = 0, countCarreta = 0, countGrua = 0, countComboio = 0, countPrancha = 0, countLeve = 0;

        ativa.forEach(v => {
            const st = P.calcularStatus(v);
            if (st.tipo === "ok") emDia++;
            else if (st.tipo === "warn") vencendo++;
            else if (st.tipo === "danger") vencidos++;

            const tipo = (v.tipo_veiculo || "").toUpperCase();
            if (tipo === "CAVALO MECÂNICO" || tipo === "CAVALO MECANICO" || tipo === "CAVALO") countCavalo++;
            else if (tipo === "SEMIRREBOQUE" || tipo === "CARRETA") countCarreta++;
            else if (tipo === "GRUA") countGrua++;
            else if (tipo === "COMBOIO") countComboio++;
            else if (tipo === "PRANCHA") countPrancha++;
            else if (tipo === "FROTA LEVE") countLeve++;
        });

        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        setTxt("kpiCavalo", countCavalo);
        setTxt("kpiCarreta", countCarreta);
        setTxt("kpiGrua", countGrua);
        setTxt("kpiComboio", countComboio);
        setTxt("kpiPrancha", countPrancha);
        setTxt("kpiFrotaLeve", countLeve);

        setTxt("kpiTotalFrotas", ativa.length);
        setTxt("kpiEmDia", emDia);
        setTxt("kpiVencendo", vencendo);
        setTxt("kpiVencidos", vencidos);
    }

    window.aplicarFiltrosTabelaCRLV = function () {
        const isGlobal = isUsuarioGlobal();
        const filtroFilialEl = document.getElementById("filtroFilialTabela");
        const filtroFilial = isGlobal && filtroFilialEl ? (filtroFilialEl.value || "TODAS") : (window.currentUser?.filial_id ? String(window.currentUser.filial_id) : "TODAS");
        const filtroStatus = document.getElementById("filtroStatusTabela")?.value || "TODOS";
        const termo = (document.getElementById("buscaTabelaCRLV")?.value || "").toLowerCase().trim();

        const filtrados = listaVeiculosMemoria.filter(v => {
            if (filtroFilial !== "TODAS" && String(v.filial_id) !== String(filtroFilial)) return false;
            const isInativo = v.ativo === false;
            if (filtroStatus === "inativo") { if (!isInativo) return false; }
            else {
                if (isInativo) return false;
                if (filtroStatus !== "TODOS" && P.calcularStatus(v).tipo !== filtroStatus) return false;
            }
            if (termo) {
                const txt = `${v.placa || ""} ${v.marca_modelo || ""} ${v.apelido || ""} ${v.numero_go || ""} ${v.chassi || ""}`.toLowerCase();
                if (!txt.includes(termo)) return false;
            }
            return true;
        });

        const pendenciasFiltradas = listaPendenciasMemoria.filter(p => {
            if (filtroFilial !== "TODAS" && String(p.filial_id) !== String(filtroFilial)) return false;
            if (termo) {
                const txt = `${p.placa || ""} ${p.tipoSugerido || ""} ${p.ident || ""}`.toLowerCase();
                if (!txt.includes(termo)) return false;
            }
            return true;
        });

        renderizarPainelPendencias(pendenciasFiltradas);
        renderizarTabela(filtrados);
    };

    function renderizarTabela(lista) {
        const container = document.getElementById("corpoTabelasAgrupadas");
        const emptyMsg = document.getElementById("listaVaziaFrotas");
        if (!container) return;

        container.innerHTML = "";
        if (lista.length === 0) {
            if (emptyMsg) emptyMsg.style.display = "block";
            return;
        }
        if (emptyMsg) emptyMsg.style.display = "none";

        const placasEmTransf = new Set(
            listaTransferenciasMemoria.filter(t => t.status === "PENDENTE").map(t => P.normalizarPlaca(t.placa))
        );

        const grupos = {};
        lista.forEach(v => {
            const tipo = v.tipo_veiculo || "Sem Categoria";
            if (!grupos[tipo]) grupos[tipo] = [];
            grupos[tipo].push(v);
        });

        Object.keys(grupos).sort().forEach(categoria => {
            const veiculos = grupos[categoria].sort((a, b) => {
                const da = P.calcularVencimento(a), db = P.calcularVencimento(b);
                if (!da) return 1;
                if (!db) return -1;
                return da - db;
            });

            const linhasHtml = veiculos.map(v => {
                const venc = P.calcularVencimento(v);
                const status = P.calcularStatus(v);
                const isInativo = v.ativo === false;
                const nomeFilial = mapaFiliais[v.filial_id] || v.filiais?.nome || "Filial Padrão";
                const emTransferencia = placasEmTransf.has(P.normalizarPlaca(v.placa));
                const dataEntradaFmt = P.formatarDataBR(v.data_entrada || DATA_ENTRADA_PADRAO);

                let ident = "-";
                if (v.numero_go) ident = `<strong style="color:var(--ccol-blue-bright);">GO/RMT:</strong> ${v.numero_go}`;
                else if (v.apelido) ident = `<span style="color: #e2e8f0; font-weight: 600;">${v.apelido}</span>`;

                const temPdf = !!v.pdf_url;
                const acaoPdf = temPdf ? `window.visualizarPdfDocumento('${v.placa}', ${v.filial_id})` : `alert('Sem PDF anexado.')`;
                const badgeHtml = isInativo
                    ? `<span class="badge-status" style="background: rgba(148,163,184,0.15); color: #cbd5e1; border: 1px solid rgba(148,163,184,0.35);"><i class="fas fa-ban"></i> ${status.texto}</span>`
                    : `<span class="badge-status ${status.tipo}">${status.texto}</span>`;

                const badgeTransf = emTransferencia
                    ? ` <span class="badge-status info" title="Aguardando aceite da filial de destino"><i class="fas fa-exchange-alt"></i> Em Transf.</span>`
                    : "";

                const btnStatus = isInativo
                    ? `<button class="tabela-acoes-btn" style="color: #4ade80;" title="Reativar" onclick="window.reativarVeiculoCRLV('${v.placa}', ${v.filial_id})"><i class="fas fa-undo"></i></button>`
                    : `<button class="tabela-acoes-btn btn-trash" title="Inativar" onclick="window.excluirVeiculoCRLV('${v.placa}', ${v.filial_id})"><i class="fas fa-ban"></i></button>`;

                return `
                    <tr style="${isInativo ? 'opacity: 0.8;' : ''}">
                        <td><span class="badge-filial">${nomeFilial}</span></td>
                        <td><strong style="color:#fff;">${v.placa}</strong>${badgeTransf}</td>
                        <td>${ident}</td>
                        <td style="white-space: nowrap; color: #cbd5e1;">${dataEntradaFmt}</td>
                        <td>${v.marca_modelo || "-"}</td>
                        <td>${v.exercicio || "-"}</td>
                        <td>${window.formatarData(venc)}</td>
                        <td>${badgeHtml}</td>
                        <td style="white-space: nowrap;">
                            <button class="tabela-acoes-btn btn-edit" title="Editar Todos os Campos" onclick="window.editarVeiculoCompleto('${v.placa}', ${v.filial_id})"><i class="fas fa-edit"></i></button>
                            <button class="tabela-acoes-btn" style="color: #c084fc;" title="Solicitar Transferência para outra Filial" onclick="window.transferirFilialVeiculo('${v.placa}', ${v.filial_id})"><i class="fas fa-exchange-alt"></i></button>
                            <button class="tabela-acoes-btn" title="Ver Detalhes e Histórico de Edições" onclick="window.abrirModalDadosCRLV('${v.placa}', ${v.filial_id})"><i class="fas fa-eye"></i></button>
                            <button class="tabela-acoes-btn ${temPdf ? 'btn-pdf' : ''}" style="${temPdf ? '' : 'opacity:0.3;cursor:not-allowed;'}" title="Visualizar PDF" onclick="${acaoPdf}"><i class="fas fa-file-pdf"></i></button>
                            <button class="tabela-acoes-btn btn-upload" title="Anexar / Atualizar CRLV" onclick="window.solicitarAtualizacaoCRLV('${v.placa}', ${v.filial_id})"><i class="fas fa-upload"></i></button>
                            ${btnStatus}
                        </td>
                    </tr>`;
            }).join("");

            const divGrupo = document.createElement("div");
            divGrupo.style.marginBottom = "22px";
            divGrupo.innerHTML = `
                <div class="categoria-header">
                    <i class="fas fa-layer-group" style="color: var(--ccol-blue-bright);"></i>
                    ${categoria.toUpperCase()}
                    <span style="background: rgba(255,255,255,0.1); padding: 2px 10px; border-radius: 12px; font-size: 0.78rem; margin-left: auto;">${veiculos.length} Veículo(s)</span>
                </div>
                <div class="table-responsive" style="overflow-x: auto;">
                    <table class="data-table-modern categoria-table" style="width: 100%; border-collapse: collapse; min-width: 980px;">
                        <thead>
                            <tr>
                                <th>Filial</th>
                                <th>Placa</th>
                                <th>Frota / GO / RMT</th>
                                <th>Data Entrada</th>
                                <th>Marca / Modelo</th>
                                <th>Exercício</th>
                                <th>Válido até</th>
                                <th>Status</th>
                                <th>Ações</th>
                            </tr>
                        </thead>
                        <tbody>${linhasHtml}</tbody>
                    </table>
                </div>`;
            container.appendChild(divGrupo);
        });
    }

    // =====================================================
    // DETALHES (+ HISTÓRICO DE EDIÇÕES), PDF, ATUALIZAÇÃO, INATIVAÇÃO E REATIVAÇÃO
    // =====================================================
    window.abrirModalDadosCRLV = async function (placa, filialId) {
        const v = encontrarVeiculo(placa, filialId);
        if (!v) return;
        const nomeFilial = mapaFiliais[v.filial_id] || v.filiais?.nome || "Matriz";
        document.getElementById("modalDadosTitulo").innerHTML = `<i class="fas fa-truck"></i> Veículo ${v.placa} — ${v.marca_modelo || ""}`;
        const campos = [
            ["Situação", v.ativo === false ? "INATIVO" : "ATIVO"],
            ["Filial", nomeFilial],
            ["Categoria", v.tipo_veiculo],
            ["Frota / GO / RMT", v.numero_go || v.apelido],
            ["Data Entrada (Operação)", P.formatarDataBR(v.data_entrada || DATA_ENTRADA_PADRAO)],
            ["Placa", v.placa],
            ["Renavam", v.renavam],
            ["Exercício", v.exercicio],
            ["Ano Fab. / Modelo", `${v.ano_fabricacao || "-"} / ${v.ano_modelo || "-"}`],
            ["Marca / Modelo", v.marca_modelo],
            ["Espécie / Tipo", v.especie_tipo],
            ["Chassi", v.chassi],
            ["Cor / Combustível", `${v.cor || "-"} / ${v.combustivel || "-"}`],
            ["Nº CRV", v.numero_crv],
            ["Potência / PBT", `${v.potencia || "-"} / ${v.peso_bruto || "-"}`],
            ["Proprietário", v.proprietario_nome],
            ["CPF / CNPJ", v.cpf_cnpj],
            ["Município / UF", `${v.local_registro || v.municipio_registro || "-"} (${v.uf || "-"})`],
            ["Data Emissão", v.data_emissao],
            ["Válido até", window.formatarData(P.calcularVencimento(v))],
            ["Status", P.calcularStatus(v).texto]
        ];
        if (v.ativo === false) {
            campos.push(["Último Dia de Trabalho", P.formatarDataBR(v.ultimo_dia_trabalho)], ["Motivo", v.motivo_inativacao || "-"]);
        }
        document.getElementById("modalDadosTbody").innerHTML = campos.map(([l, val]) => `
            <tr>
                <td style="color: var(--text-secondary); font-weight: 600; width: 38%; border-bottom: 1px solid var(--border-dim); padding: 9px 12px;">${l}</td>
                <td style="color: #fff; border-bottom: 1px solid var(--border-dim); padding: 9px 12px;">${val || "-"}</td>
            </tr>`).join("");

        const histContainer = document.getElementById("modalDadosHistoricoContainer");
        if (histContainer) {
            histContainer.innerHTML = `<span style="color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Carregando histórico...</span>`;
        }

        document.getElementById("modalDados").style.display = "flex";

        if (histContainer) {
            try {
                const sb = getSupabaseClient();
                const { data: logs, error } = await sb
                    .from("frotas_documentos_historico")
                    .select("*")
                    .eq("placa", v.placa)
                    .order("criado_em", { ascending: false })
                    .limit(30);

                if (error) throw error;

                if (!logs || logs.length === 0) {
                    histContainer.innerHTML = `<div style="color:#94a3b8; font-style:italic;">Nenhuma edição ou movimentação registrada para esta placa.</div>`;
                } else {
                    histContainer.innerHTML = logs.map(log => {
                        const corAcao = log.acao === "EDICAO" ? "#fbbf24"
                            : log.acao === "CADASTRO" ? "#4ade80"
                            : log.acao === "TRANSFERENCIA_FILIAL" ? "#c084fc"
                            : log.acao === "INATIVACAO" ? "#f87171" : "#60a5fa";
                        return `
                            <div style="background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px 12px; margin-bottom:8px;">
                                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:4px;">
                                    <span style="font-weight:700; color:${corAcao}; font-size:0.78rem; text-transform:uppercase;">${log.acao}</span>
                                    <span style="color:#94a3b8; font-size:0.75rem;">
                                        <i class="far fa-user"></i> <strong style="color:#e2e8f0;">${log.usuario || "Sistema"}</strong> • ${formatarDataHoraBR(log.criado_em)}
                                    </span>
                                </div>
                                <div style="color:#cbd5e1; font-size:0.82rem; line-height:1.45;">${log.motivo || "-"}</div>
                            </div>`;
                    }).join("");
                }
            } catch (err) {
                histContainer.innerHTML = `<span style="color:#f87171;">Não foi possível carregar o histórico: ${err.message}</span>`;
            }
        }
    };

    window.visualizarPdfDocumento = function (placa, filialId) {
        const v = encontrarVeiculo(placa, filialId);
        if (!v?.pdf_url) return alert("Este veículo ainda não possui PDF anexado.");
        window.open(v.pdf_url, "_blank");
    };

    window.solicitarAtualizacaoCRLV = function (placa, filialId) {
        placaEmAtualizacao = placa;
        filialEmAtualizacao = filialId;
        novoPDFEmAtualizacao = null;
        novosDadosEmAtualizacao = null;
        document.getElementById("inputAtualizarArquivoCRLV").click();
    };

    async function confirmarAtualizacaoCRLV() {
        if (!placaEmAtualizacao || !novosDadosEmAtualizacao) return;
        const antigo = encontrarVeiculo(placaEmAtualizacao, filialEmAtualizacao);
        if (!antigo) return (document.getElementById("modalAtualizar").style.display = "none");

        const dadosFinal = {
            ...novosDadosEmAtualizacao,
            placa: placaEmAtualizacao,
            tipoVeiculo: antigo.tipo_veiculo || novosDadosEmAtualizacao.tipoVeiculo || "",
            apelido: antigo.apelido || "",
            numeroGO: antigo.numero_go || "",
            data_entrada: antigo.data_entrada || DATA_ENTRADA_PADRAO,
            filial_id: antigo.filial_id,
            atualizado_em: new Date().toISOString(),
            pdf_url: antigo.pdf_url || null,
            pdf_path: antigo.pdf_path || null
        };

        if (novoPDFEmAtualizacao) {
            if (antigo.pdf_path && typeof db.deletePdfCRLV === "function") await db.deletePdfCRLV(antigo.pdf_path);
            const res = await db.uploadPdfCRLV(novoPDFEmAtualizacao, placaEmAtualizacao);
            dadosFinal.pdf_url = res.url;
            dadosFinal.pdf_path = res.path;
        }

        await db.upsertFrotaDocumento(dadosFinal);
        await registrarHistoricoVeiculo(antigo, "ATUALIZACAO_CRLV", {
            motivo: `CRLV atualizado via PDF (Exercício: ${antigo.exercicio || "-"} → ${dadosFinal.exercicio || "-"})`
        });

        placaEmAtualizacao = filialEmAtualizacao = novoPDFEmAtualizacao = novosDadosEmAtualizacao = null;
        document.getElementById("modalAtualizar").style.display = "none";
        await carregarListaVeiculos();
        Swal.fire({ icon: "success", title: "Atualizado!", timer: 1800, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
    }

    window.excluirVeiculoCRLV = async function (placa, filialId) {
        const v = encontrarVeiculo(placa, filialId);
        if (!v) return;
        const hojeISO = new Date().toISOString().split("T")[0];

        const { value: formValues } = await Swal.fire({
            title: '<span style="color:#f8fafc; font-size:1.25rem;">Inativar Veículo</span>',
            html: `
                <div style="text-align:left; margin-top:10px;">
                    <label style="display:block; color:#cbd5e1; font-size:0.85rem; margin-bottom:6px;">Último Dia de Trabalho *</label>
                    <input type="date" id="swalUltimoDiaTrabalho" value="${hojeISO}" style="width:100%; padding:10px; background:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; margin-bottom:12px;" />
                    <label style="display:block; color:#cbd5e1; font-size:0.85rem; margin-bottom:6px;">Motivo da Inativação *</label>
                    <input type="text" id="swalMotivoInativacao" placeholder="Ex: Venda, Fim de contrato, Baixa..." style="width:100%; padding:10px; background:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px;" />
                </div>`,
            showCancelButton: true,
            confirmButtonText: 'Confirmar Inativação',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#ef4444',
            background: "#1e293b",
            color: "#f8fafc",
            preConfirm: () => {
                const ultimoDia = document.getElementById('swalUltimoDiaTrabalho')?.value;
                const motivo = document.getElementById('swalMotivoInativacao')?.value.trim();
                if (!ultimoDia || !motivo) return Swal.showValidationMessage('Preencha a data e o motivo.');
                return { ultimoDia, motivo };
            }
        });

        if (!formValues) return;
        try {
            const sb = getSupabaseClient();
            const q = sb.from("frotas_documentos").update({
                ativo: false,
                ultimo_dia_trabalho: formValues.ultimoDia,
                motivo_inativacao: formValues.motivo,
                inativado_em: new Date().toISOString(),
                inativado_por: getUsuarioAtualNome(),
                atualizado_em: new Date().toISOString()
            });
            const { error } = v.id ? await q.eq("id", v.id) : await q.eq("placa", v.placa).eq("filial_id", v.filial_id);
            if (error) throw error;
            await registrarHistoricoVeiculo(v, "INATIVACAO", { ultimo_dia_trabalho: formValues.ultimoDia, motivo: formValues.motivo });
            await carregarListaVeiculos();
            Swal.fire({ icon: 'success', title: 'Veículo Inativado!', timer: 1800, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: err.message, background: "#1e293b", color: "#f8fafc" });
        }
    };

    window.reativarVeiculoCRLV = async function (placa, filialId) {
        const v = encontrarVeiculo(placa, filialId);
        if (!v) return;
        const { isConfirmed } = await Swal.fire({
            title: `Reativar ${v.placa}?`,
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'Sim, Reativar',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#22c55e',
            background: "#1e293b",
            color: "#f8fafc"
        });
        if (!isConfirmed) return;

        try {
            const sb = getSupabaseClient();
            const q = sb.from("frotas_documentos").update({ ativo: true, atualizado_em: new Date().toISOString() });
            const { error } = v.id ? await q.eq("id", v.id) : await q.eq("placa", v.placa).eq("filial_id", v.filial_id);
            if (error) throw error;
            await registrarHistoricoVeiculo(v, "REATIVACAO", { motivo: "Veículo reativado manualmente" });
            await carregarListaVeiculos();
            Swal.fire({ icon: 'success', title: 'Reativado!', timer: 1600, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'Erro', text: err.message, background: "#1e293b", color: "#f8fafc" });
        }
    };

    inicializarModulo();
};