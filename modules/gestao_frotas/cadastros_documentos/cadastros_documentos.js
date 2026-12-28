/* =========================================================
   MÓDULO PRINCIPAL: CADASTROS E DOCUMENTOS (CRLV DIGITAL)
   Depende de:
   - cadastros_crlv_parser.js (window.FrotaCRLVParser)
   - cadastros_transferencias.js (window.FrotaCadastrosTransferencias)
   - cadastros_importacao.js (window.FrotaCadastrosImportacao)
   ========================================================= */

window.initFrotaCadastros = function () {
    const P = window.FrotaCRLVParser;
    if (!P) {
        console.error("FrotaCRLVParser não carregado. Verifique a importação no index.html.");
        return;
    }
    if (!window.FrotaCadastrosTransferencias || !window.FrotaCadastrosImportacao) {
        console.error("Submódulos cadastros_transferencias.js ou cadastros_importacao.js não carregados no index.html.");
        return;
    }

    const DATA_ENTRADA_PADRAO = "2026-04-01";

    let listaVeiculosMemoria = [];
    let listaVeiculosFiltradosMemoria = [];
    let listaManutencaoMemoria = [];
    let listaPendenciasMemoria = [];
    let listaPendenciasFiltradasMemoria = [];
    let listaTransferenciasMemoria = [];
    let mapaFiliais = {};
    let pdfBlobPendente = null;
    let veiculoEmEdicao = null;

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
            window.currentUser.role === "SuperAdmin" ||
            window.currentUser.role === "Admin" ||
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

    function normalizarTextoBusca(valor) {
        return String(valor || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .trim();
    }

    function encontrarVeiculo(placa, filialId, veiculoId = null) {
        if (veiculoId !== null && veiculoId !== undefined && veiculoId !== "") {
            const porId = listaVeiculosMemoria.find(x => String(x.id) === String(veiculoId));
            if (porId) return porId;
        }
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
            { label: "Data Fim", ant: P.formatarDataBR(antigo.data_fim || antigo.ultimo_dia_trabalho), nov: P.formatarDataBR(novoPayload.data_fim) },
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
            alteracoes.push("PDF CRLV: documento atualizado/anexado");
        }

        return alteracoes;
    }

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

    // Contexto compartilhado com os submódulos
    const ctx = {
        P,
        DATA_ENTRADA_PADRAO,
        getSupabaseClient,
        getUsuarioAtualNome,
        isUsuarioGlobal,
        formatarDataHoraBR,
        normalizarDataISO,
        encontrarVeiculo,
        registrarHistoricoVeiculo,
        atualizarRotuloIdentificacao,
        carregarListaVeiculos: () => carregarListaVeiculos(),
        setPdfBlobPendente: (file) => { pdfBlobPendente = file; },
        getMapaFiliais: () => mapaFiliais,
        getListaVeiculos: () => listaVeiculosMemoria,
        getListaManutencao: () => listaManutencaoMemoria,
        getListaPendencias: () => listaPendenciasMemoria,
        getListaPendenciasFiltradas: () => listaPendenciasFiltradasMemoria,
        setListaPendenciasFiltradas: (arr) => { listaPendenciasFiltradasMemoria = arr; },
        getListaTransferencias: () => listaTransferenciasMemoria,
        setListaTransferencias: (arr) => { listaTransferenciasMemoria = arr; }
    };

    const modTransferencias = window.FrotaCadastrosTransferencias.bind(ctx);
    const modImportacao = window.FrotaCadastrosImportacao.bind(ctx);

    // =====================================================
    // INICIALIZAÇÃO
    // =====================================================
    async function inicializarModulo() {
        if (typeof window.configurarModaisBaseFrotas === "function") {
            window.configurarModaisBaseFrotas();
        }
        adicionarOpcoesHistoricoNoFiltro();
        await carregarFiliaisSelect();
        popularSelectUFs();
        configurarEventosGerais();
        await carregarListaVeiculos();
    }

    function adicionarOpcoesHistoricoNoFiltro() {
        const selStatus = document.getElementById("filtroStatusTabela");
        if (!selStatus) return;

        const optTodos = selStatus.querySelector('option[value="TODOS"]');
        if (optTodos) {
            optTodos.textContent = "Todos (Ativos e Transferidos)";
        }

        if (!selStatus.querySelector('option[value="ativos"]')) {
            const optAtivos = document.createElement("option");
            optAtivos.value = "ativos";
            optAtivos.textContent = "Apenas Ativos";
            if (optTodos && optTodos.nextSibling) {
                selStatus.insertBefore(optAtivos, optTodos.nextSibling);
            } else {
                selStatus.appendChild(optAtivos);
            }
        }

        if (!selStatus.querySelector('option[value="inativo"]')) {
            const optInat = document.createElement("option");
            optInat.value = "inativo";
            optInat.textContent = "Inativos / Transferidos (Histórico)";
            selStatus.appendChild(optInat);
        }

        if (!selStatus.querySelector('option[value="transferido"]')) {
            const optTransf = document.createElement("option");
            optTransf.value = "transferido";
            optTransf.textContent = "Apenas Transferidos";
            selStatus.appendChild(optTransf);
        }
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
    // EVENTOS E MODAIS DE CADASTRO / EDIÇÃO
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
        const inputDataFim = document.getElementById("dataFimInputForm");
        if (inputDataFim) inputDataFim.value = "";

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

    window.mostrarAjudaVencimento = function () {
        document.getElementById("modalAjudaVencimento").style.display = "flex";
    };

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
                if (file) modImportacao.processarImportacaoAutomatica(file);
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
                if (file) await modImportacao.onSelecionarArquivoAtualizacao(file);
            });
        }

        if (inputLote) {
            inputLote.addEventListener("change", async e => {
                const files = Array.from(e.target.files || []);
                inputLote.value = "";
                if (files.length > 0) await modImportacao.processarArquivosLote(files);
            });
        }

        if (dropzoneLote) {
            dropzoneLote.addEventListener("dragover", e => { e.preventDefault(); dropzoneLote.classList.add("dragover"); });
            dropzoneLote.addEventListener("dragleave", () => dropzoneLote.classList.remove("dragover"));
            dropzoneLote.addEventListener("drop", async e => {
                e.preventDefault();
                dropzoneLote.classList.remove("dragover");
                const files = Array.from(e.dataTransfer.files || []).filter(f => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"));
                if (files.length > 0) await modImportacao.processarArquivosLote(files);
            });
        }

        if (btnConfirmarLote) {
            btnConfirmarLote.onclick = () => modImportacao.confirmarImportacaoLote();
        }

        if (btnConfirmarAtualizacao) {
            btnConfirmarAtualizacao.onclick = () => modImportacao.confirmarAtualizacaoCRLV();
        }

        document.querySelectorAll(".modal-overlay").forEach(modal => {
            modal.addEventListener("click", function (e) {
                if (e.target === this) this.style.display = "none";
            });
        });
    }

    // =====================================================
    // SUBMISSÃO E EDIÇÃO COMPLETA COM AUDITORIA
    // =====================================================
    window.editarVeiculoCompleto = function (placa, filialId, veiculoId = null) {
        const v = encontrarVeiculo(placa, filialId, veiculoId);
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
        setVal("dataFim", normalizarDataISO(v.data_fim || v.ultimo_dia_trabalho));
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
        dados.data_fim = normalizarDataISO(dados.dataFim) || null;
        dados.atualizado_em = new Date().toISOString();

        if (dados.data_fim && dados.data_fim < dados.data_entrada) {
            return Swal.fire({
                icon: "warning",
                title: "Datas inválidas",
                text: "A Data Fim não pode ser anterior à Data de Entrada.",
                background: "#1e293b",
                color: "#f8fafc"
            });
        }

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
                    data_fim: dados.data_fim,
                    ultimo_dia_trabalho: dados.data_fim || veiculoEmEdicao.ultimo_dia_trabalho || null,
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
                const payloadInsert = {
                    filial_id: dados.filial_id,
                    tipo_veiculo: dados.tipoVeiculo,
                    apelido: dados.apelido || null,
                    numero_go: dados.numeroGO || null,
                    data_entrada: dados.data_entrada,
                    data_fim: dados.data_fim,
                    ultimo_dia_trabalho: dados.data_fim,
                    status_situacao: dados.data_fim ? "INATIVO" : "ATIVO",
                    ativo: !dados.data_fim,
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
                    pdf_url: dados.pdf_url || null,
                    pdf_path: dados.pdf_path || null,
                    atualizado_em: dados.atualizado_em
                };

                const { data: inserido, error } = await sb
                    .from("frotas_documentos")
                    .insert([payloadInsert])
                    .select("id")
                    .single();
                if (error) throw error;

                await registrarHistoricoVeiculo(
                    { id: inserido?.id || null, placa: dados.placa, filial_id: dados.filial_id },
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
        let lista = [];
        try {
            const sb = getSupabaseClient();
            if (isUsuarioGlobal() && sb) {
                const { data, error } = await sb
                    .from("frotas_documentos")
                    .select("*, filiais(nome)")
                    .order("atualizado_em", { ascending: false });
                if (error) throw error;
                lista = data || [];
            } else {
                lista = typeof db.getFrotasDocumentos === "function" ? (await db.getFrotasDocumentos()) || [] : [];
            }
        } catch (e) {
            console.error("Erro ao ler do Supabase:", e);
        }

        listaVeiculosMemoria = lista;
        listaManutencaoMemoria = [];
        listaPendenciasMemoria = modImportacao.calcularPendenciasCRLV(listaManutencaoMemoria, listaVeiculosMemoria);

        await modTransferencias.carregarTransferencias();
        window.aplicarFiltrosTabelaCRLV();
    }

    function atualizarKPIs(lista) {
        // KPIs contabilizam apenas veículos ativos (transferidos e inativos ficam de fora)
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
        const filtroCategoria = document.getElementById("filtroCategoriaTabela")?.value || "TODAS";
        const filtroStatus = document.getElementById("filtroStatusTabela")?.value || "TODOS";
        const termoBruto = document.getElementById("buscaTabelaCRLV")?.value || "";
        const termo = normalizarTextoBusca(termoBruto);
        const termoAlfanum = P.normalizarPlaca(termoBruto).toLowerCase();

        const categoriaNormFiltro = normalizarTextoBusca(filtroCategoria);

        const filtrados = listaVeiculosMemoria.filter(v => {
            if (filtroFilial !== "TODAS" && String(v.filial_id) !== String(filtroFilial)) return false;

            if (filtroCategoria !== "TODAS") {
                const catVeiculo = normalizarTextoBusca(v.tipo_veiculo);
                if (catVeiculo !== categoriaNormFiltro) return false;
            }

            const isInativo = v.ativo === false;
            const isTransf = P.isVeiculoTransferido(v);

            if (filtroStatus === "inativo") {
                if (!isInativo) return false;
            } else if (filtroStatus === "transferido") {
                if (!isTransf) return false;
            } else if (filtroStatus === "ativos") {
                if (isInativo) return false;
            } else if (filtroStatus === "TODOS") {
                // Exibe ativos e transferidos (preservando o histórico visível na filial)
                if (isInativo && !isTransf) return false;
            } else {
                if (isInativo) return false;
                if (P.calcularStatus(v).tipo !== filtroStatus) return false;
            }

            if (termo) {
                const camposBusca = normalizarTextoBusca(
                    `${v.placa || ""} ${v.apelido || ""} ${v.numero_go || ""} ${v.tipo_veiculo || ""} ${v.marca_modelo || ""} ${v.chassi || ""} ${v.renavam || ""}`
                );
                const placaLimpa = P.normalizarPlaca(v.placa).toLowerCase();
                const frotaLimpa = P.normalizarPlaca(v.apelido || v.numero_go).toLowerCase();
                const matchTexto = camposBusca.includes(termo);
                const matchAlfanum = termoAlfanum && (placaLimpa.includes(termoAlfanum) || frotaLimpa.includes(termoAlfanum));
                if (!matchTexto && !matchAlfanum) return false;
            }
            return true;
        });

        listaVeiculosFiltradosMemoria = filtrados;

        const baseKpiFilial = (filtroFilial !== "TODAS")
            ? listaVeiculosMemoria.filter(v => String(v.filial_id) === String(filtroFilial))
            : listaVeiculosMemoria;
        atualizarKPIs(baseKpiFilial);

        const pendenciasFiltradas = listaPendenciasMemoria.filter(p => {
            if (filtroFilial !== "TODAS" && String(p.filial_id) !== String(filtroFilial)) return false;
            if (filtroCategoria !== "TODAS") {
                if (normalizarTextoBusca(p.tipoSugerido) !== categoriaNormFiltro) return false;
            }
            if (termo) {
                const txt = normalizarTextoBusca(`${p.placa || ""} ${p.tipoSugerido || ""} ${p.ident || ""}`);
                const placaLimpa = P.normalizarPlaca(p.placa).toLowerCase();
                const identLimpa = P.normalizarPlaca(p.ident).toLowerCase();
                const matchTexto = txt.includes(termo);
                const matchAlfanum = termoAlfanum && (placaLimpa.includes(termoAlfanum) || identLimpa.includes(termoAlfanum));
                if (!matchTexto && !matchAlfanum) return false;
            }
            return true;
        });

        modImportacao.renderizarPainelPendencias(pendenciasFiltradas);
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
                // Ativos primeiro, transferidos/inativos por último
                const aInat = a.ativo === false ? 1 : 0;
                const bInat = b.ativo === false ? 1 : 0;
                if (aInat !== bInat) return aInat - bInat;

                const da = P.calcularVencimento(a), db = P.calcularVencimento(b);
                if (!da) return 1;
                if (!db) return -1;
                return da - db;
            });

            const linhasHtml = veiculos.map(v => {
                const venc = P.calcularVencimento(v);
                const status = P.calcularStatus(v);
                const isInativo = v.ativo === false;
                const isTransferido = status.tipo === "transferido";
                const nomeFilial = mapaFiliais[v.filial_id] || v.filiais?.nome || "Filial Padrão";
                const emTransferencia = !isInativo && placasEmTransf.has(P.normalizarPlaca(v.placa));
                const dataEntradaFmt = P.formatarDataBR(v.data_entrada || DATA_ENTRADA_PADRAO);
                const dataFimBruta = v.data_fim || v.ultimo_dia_trabalho;
                const dataFimFmt = dataFimBruta ? P.formatarDataBR(dataFimBruta) : "-";
                const idArg = v.id !== undefined && v.id !== null ? v.id : "null";

                let ident = "-";
                if (v.numero_go) ident = `<strong style="color:var(--ccol-blue-bright);">GO/RMT:</strong> ${v.numero_go}`;
                else if (v.apelido) ident = `<span style="color: #e2e8f0; font-weight: 600;">${v.apelido}</span>`;

                const temPdf = !!v.pdf_url;
                const acaoPdf = temPdf ? `window.visualizarPdfDocumento('${v.placa}', ${v.filial_id}, ${idArg})` : `alert('Sem PDF anexado.')`;

                let badgeHtml = `<span class="badge-status ${status.tipo}">${status.texto}</span>`;
                if (isTransferido) {
                    badgeHtml = `<span class="badge-status info" title="${(v.motivo_inativacao || "").replace(/"/g, "&quot;")}"><i class="fas fa-exchange-alt"></i> ${status.texto}</span>`;
                } else if (isInativo) {
                    badgeHtml = `<span class="badge-status" style="background: rgba(148,163,184,0.15); color: #cbd5e1; border: 1px solid rgba(148,163,184,0.35);"><i class="fas fa-ban"></i> ${status.texto}</span>`;
                }

                const badgeTransf = emTransferencia
                    ? ` <span class="badge-status info" title="Aguardando aceite da filial de destino"><i class="fas fa-exchange-alt"></i> Em Transf.</span>`
                    : "";

                const btnTransferir = !isInativo
                    ? `<button class="tabela-acoes-btn" style="color: #c084fc;" title="Solicitar Transferência para outra Filial" onclick="window.transferirFilialVeiculo('${v.placa}', ${v.filial_id}, ${idArg})"><i class="fas fa-exchange-alt"></i></button>`
                    : "";

                const btnStatus = isInativo
                    ? (isTransferido
                        ? ""
                        : `<button class="tabela-acoes-btn" style="color: #4ade80;" title="Reativar" onclick="window.reativarVeiculoCRLV('${v.placa}', ${v.filial_id}, ${idArg})"><i class="fas fa-undo"></i></button>`)
                    : `<button class="tabela-acoes-btn btn-trash" title="Inativar" onclick="window.excluirVeiculoCRLV('${v.placa}', ${v.filial_id}, ${idArg})"><i class="fas fa-ban"></i></button>`;

                return `
                    <tr style="${isInativo ? "opacity: 0.78;" : ""}">
                        <td><span class="badge-filial">${nomeFilial}</span></td>
                        <td><strong style="color:#fff;">${v.placa}</strong>${badgeTransf}</td>
                        <td>${ident}</td>
                        <td style="white-space: nowrap; color: #cbd5e1;">${dataEntradaFmt}</td>
                        <td style="white-space: nowrap; color: ${dataFimBruta ? "#fbbf24" : "#64748b"};">${dataFimFmt}</td>
                        <td>${v.marca_modelo || "-"}</td>
                        <td>${v.exercicio || "-"}</td>
                        <td>${window.formatarData(venc)}</td>
                        <td>${badgeHtml}</td>
                        <td style="white-space: nowrap;">
                            <button class="tabela-acoes-btn btn-edit" title="Editar Todos os Campos" onclick="window.editarVeiculoCompleto('${v.placa}', ${v.filial_id}, ${idArg})"><i class="fas fa-edit"></i></button>
                            ${btnTransferir}
                            <button class="tabela-acoes-btn" title="Ver Detalhes e Histórico de Edições" onclick="window.abrirModalDadosCRLV('${v.placa}', ${v.filial_id}, ${idArg})"><i class="fas fa-eye"></i></button>
                            <button class="tabela-acoes-btn ${temPdf ? "btn-pdf" : ""}" style="${temPdf ? "" : "opacity:0.3;cursor:not-allowed;"}" title="Visualizar PDF" onclick="${acaoPdf}"><i class="fas fa-file-pdf"></i></button>
                            <button class="tabela-acoes-btn btn-upload" title="Anexar / Atualizar CRLV" onclick="window.solicitarAtualizacaoCRLV('${v.placa}', ${v.filial_id}, ${idArg})"><i class="fas fa-upload"></i></button>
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
                    <table class="data-table-modern categoria-table" style="width: 100%; border-collapse: collapse; min-width: 1060px;">
                        <thead>
                            <tr>
                                <th>Filial</th>
                                <th>Placa</th>
                                <th>Frota / GO / RMT</th>
                                <th>Data Entrada</th>
                                <th>Data Fim</th>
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
    // EXPORTAÇÃO DE TODOS OS CRLVs EM ZIP (PASTA ÚNICA)
    // =====================================================
    function garantirJSZip() {
        return new Promise((resolve) => {
            if (typeof window.JSZip !== "undefined") return resolve(window.JSZip);
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";
            script.onload = () => resolve(window.JSZip || null);
            script.onerror = () => resolve(null);
            document.head.appendChild(script);
        });
    }

    function sanitizarNomeArquivoZip(texto) {
        return String(texto || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-zA-Z0-9_-]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .toUpperCase();
    }

    window.exportarTodosCRLVZip = async function () {
        if (!listaVeiculosMemoria || listaVeiculosMemoria.length === 0) {
            return Swal.fire({
                icon: "info",
                title: "Sem dados",
                text: "Nenhum veículo cadastrado para exportar.",
                background: "#1e293b",
                color: "#f8fafc"
            });
        }

        const escolha = await Swal.fire({
            title: '<span style="color:#f8fafc; font-size:1.2rem;">Exportar CRLVs em ZIP</span>',
            html: `
                <p style="color:#cbd5e1; font-size:0.9rem; margin:8px 0 0 0;">
                    Todos os PDFs de CRLV serão agrupados em uma única pasta (<strong>CRLVs_Frota/</strong>) dentro do arquivo <strong>.zip</strong>.
                </p>
            `,
            icon: "question",
            showCancelButton: true,
            showDenyButton: true,
            confirmButtonText: '<i class="fas fa-truck"></i> Toda a Frota Ativa',
            denyButtonText: '<i class="fas fa-filter"></i> Apenas Filtro Atual',
            cancelButtonText: "Cancelar",
            confirmButtonColor: "#2563eb",
            denyButtonColor: "#0ea5e9",
            background: "#1e293b",
            color: "#f8fafc"
        });

        if (escolha.isDismissed) return;

        const isGlobal = isUsuarioGlobal();
        const minhaFilial = window.currentUser?.filial_id ? String(window.currentUser.filial_id) : null;

        let baseExport = [];
        if (escolha.isConfirmed) {
            baseExport = listaVeiculosMemoria.filter(v => {
                if (v.ativo === false) return false;
                if (!isGlobal && minhaFilial && String(v.filial_id) !== minhaFilial) return false;
                return true;
            });
        } else {
            baseExport = [...listaVeiculosFiltradosMemoria];
        }

        const comPdf = baseExport.filter(v => !!v.pdf_url);
        const semPdfCount = baseExport.length - comPdf.length;

        if (comPdf.length === 0) {
            return Swal.fire({
                icon: "warning",
                title: "Nenhum CRLV encontrado",
                text: "Nenhum veículo selecionado possui PDF de CRLV anexado.",
                background: "#1e293b",
                color: "#f8fafc"
            });
        }

        Swal.fire({
            title: "Preparando ZIP de CRLVs...",
            html: `<div id="progressoZipCRLV" style="color:#cbd5e1; font-size:0.9rem;">Carregando compactador...</div>`,
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading(),
            background: "#1e293b",
            color: "#f8fafc"
        });

        try {
            const JSZipLib = await garantirJSZip();
            if (!JSZipLib) {
                throw new Error("Não foi possível carregar a biblioteca JSZip. Verifique sua conexão com a internet.");
            }

            const zip = new JSZipLib();
            const pasta = zip.folder("CRLVs_Frota");
            const nomesUsados = new Set();
            const ordenados = ordenarVeiculosParaRelatorio(comPdf);

            let baixados = 0;
            const falhas = [];

            for (let i = 0; i < ordenados.length; i++) {
                const v = ordenados[i];
                const elProg = document.getElementById("progressoZipCRLV");
                if (elProg) {
                    elProg.textContent = `Baixando ${i + 1} de ${ordenados.length} (${v.placa})...`;
                }

                try {
                    const resp = await fetch(v.pdf_url);
                    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                    const blob = await resp.blob();

                    const partesNome = [sanitizarNomeArquivoZip(v.placa || "SEM_PLACA")];
                    const identLimpa = sanitizarNomeArquivoZip(v.numero_go || v.apelido || "");
                    if (identLimpa) partesNome.push(identLimpa);
                    if (v.exercicio) partesNome.push(String(v.exercicio));

                    const baseNome = partesNome.join("_");
                    let nomeFinal = `${baseNome}.pdf`;
                    let contador = 2;
                    while (nomesUsados.has(nomeFinal)) {
                        nomeFinal = `${baseNome}_${contador}.pdf`;
                        contador++;
                    }
                    nomesUsados.add(nomeFinal);

                    pasta.file(nomeFinal, blob);
                    baixados++;
                } catch (errFetch) {
                    console.warn(`Falha ao baixar CRLV da placa ${v.placa}:`, errFetch);
                    falhas.push(v.placa || "Sem Placa");
                }
            }

            if (baixados === 0) {
                throw new Error("Não foi possível baixar nenhum PDF de CRLV. Verifique as permissões de acesso aos arquivos.");
            }

            const elProg = document.getElementById("progressoZipCRLV");
            if (elProg) {
                elProg.textContent = `Compactando ${baixados} arquivo(s) em ZIP...`;
            }

            const zipBlob = await zip.generateAsync({ type: "blob" });
            const dataHojeArquivo = new Date().toISOString().slice(0, 10);
            const nomeZip = `CRLVs_Frota_${dataHojeArquivo}.zip`;

            const url = URL.createObjectURL(zipBlob);
            const a = document.createElement("a");
            a.href = url;
            a.download = nomeZip;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            const detalhes = [];
            if (semPdfCount > 0) detalhes.push(`${semPdfCount} veículo(s) sem PDF anexado foram ignorados.`);
            if (falhas.length > 0) detalhes.push(`Falha ao baixar ${falhas.length} placa(s): ${falhas.slice(0, 10).join(", ")}${falhas.length > 10 ? "..." : ""}.`);

            Swal.fire({
                icon: falhas.length === 0 ? "success" : "warning",
                title: "ZIP Gerado!",
                html: `<p style="margin:0 0 6px 0;"><strong>${baixados}</strong> CRLV(s) exportado(s) em <strong>${nomeZip}</strong>.</p>` +
                    (detalhes.length > 0 ? `<p style="margin:0; font-size:0.85rem; color:#fbbf24;">${detalhes.join("<br>")}</p>` : ""),
                background: "#1e293b",
                color: "#f8fafc"
            });
        } catch (err) {
            console.error("Erro ao exportar CRLVs em ZIP:", err);
            Swal.fire({
                icon: "error",
                title: "Erro ao Exportar ZIP",
                text: err.message || String(err),
                background: "#1e293b",
                color: "#f8fafc"
            });
        }
    };

    // =====================================================
    // EXPORTAÇÃO EXCEL TABULADO, CENTRALIZADO E ORGANIZADO
    // =====================================================
    function garantirExcelJS() {
        return new Promise((resolve) => {
            if (typeof window.ExcelJS !== "undefined") return resolve(window.ExcelJS);
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
            script.onload = () => resolve(window.ExcelJS || null);
            script.onerror = () => resolve(null);
            document.head.appendChild(script);
        });
    }

    function sanitizarNomeAbaExcel(nome) {
        return String(nome || "Outros")
            .replace(/[\\/*?:[\]]/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 31) || "Aba";
    }

    function ordenarVeiculosParaRelatorio(lista) {
        return [...lista].sort((a, b) => {
            const catA = (a.tipo_veiculo || "ZZZ").toUpperCase();
            const catB = (b.tipo_veiculo || "ZZZ").toUpperCase();
            if (catA !== catB) return catA.localeCompare(catB, "pt-BR");

            const refA = (a.apelido || a.numero_go || a.placa || "").toString();
            const refB = (b.apelido || b.numero_go || b.placa || "").toString();
            return refA.localeCompare(refB, "pt-BR", { numeric: true, sensitivity: "base" });
        });
    }

    function montarLinhaExportacao(v) {
        const venc = P.calcularVencimento(v);
        const st = P.calcularStatus(v);
        const nomeFilial = mapaFiliais[v.filial_id] || v.filiais?.nome || "Filial Padrão";
        const situacao = P.isVeiculoTransferido(v) ? "TRANSFERIDO" : (v.ativo === false ? "INATIVO" : "ATIVO");
        const anoFabMod = (v.ano_fabricacao || v.ano_modelo)
            ? `${v.ano_fabricacao || "-"} / ${v.ano_modelo || "-"}`
            : "-";

        return {
            filial: nomeFilial,
            categoria: v.tipo_veiculo || "Sem Categoria",
            ident: v.numero_go || v.apelido || "-",
            placa: v.placa || "-",
            marcaModelo: v.marca_modelo || "-",
            anoFabMod,
            cor: v.cor || "-",
            chassi: v.chassi || "-",
            renavam: v.renavam || "-",
            exercicio: v.exercicio ? String(v.exercicio) : "-",
            validoAte: venc ? window.formatarData(venc) : "-",
            statusCrlv: st.texto || "-",
            statusTipo: st.tipo,
            situacao,
            dataEntrada: P.formatarDataBR(v.data_entrada || DATA_ENTRADA_PADRAO),
            dataFim: (v.data_fim || v.ultimo_dia_trabalho) ? P.formatarDataBR(v.data_fim || v.ultimo_dia_trabalho) : "-",
            proprietario: v.proprietario_nome || "-",
            cpfCnpj: v.cpf_cnpj || "-",
            municipioUf: v.local_registro || v.municipio_registro
                ? `${v.local_registro || v.municipio_registro}${v.uf ? " (" + v.uf + ")" : ""}`
                : (v.uf || "-")
        };
    }

    window.exportarFrotaExcelCRLV = async function () {
        if (!listaVeiculosMemoria || listaVeiculosMemoria.length === 0) {
            return Swal.fire({ icon: "info", title: "Sem dados", text: "Nenhum veículo cadastrado para exportar.", background: "#1e293b", color: "#f8fafc" });
        }

        const escolha = await Swal.fire({
            title: '<span style="color:#f8fafc; font-size:1.2rem;">Exportar Relatório da Frota (Excel)</span>',
            html: `
                <p style="color:#cbd5e1; font-size:0.9rem; margin:8px 0 0 0;">
                    O arquivo será gerado em <strong>.xlsx</strong> tabulado, centralizado e organizado com aba de Resumo, Frota Completa e abas por Categoria.
                </p>
            `,
            icon: "question",
            showCancelButton: true,
            showDenyButton: true,
            confirmButtonText: '<i class="fas fa-truck"></i> Toda a Frota Ativa',
            denyButtonText: '<i class="fas fa-filter"></i> Apenas Filtro Atual',
            cancelButtonText: "Cancelar",
            confirmButtonColor: "#16a34a",
            denyButtonColor: "#2563eb",
            background: "#1e293b",
            color: "#f8fafc"
        });

        if (escolha.isDismissed) return;

        const isGlobal = isUsuarioGlobal();
        const minhaFilial = window.currentUser?.filial_id ? String(window.currentUser.filial_id) : null;

        let baseExport = [];
        let tituloEscopo = "";

        if (escolha.isConfirmed) {
            baseExport = listaVeiculosMemoria.filter(v => {
                if (v.ativo === false) return false;
                if (!isGlobal && minhaFilial && String(v.filial_id) !== minhaFilial) return false;
                return true;
            });
            tituloEscopo = "FROTA ATIVA COMPLETA";
        } else {
            baseExport = [...listaVeiculosFiltradosMemoria];
            tituloEscopo = "FROTA FILTRADA";
        }

        if (baseExport.length === 0) {
            return Swal.fire({ icon: "warning", title: "Lista vazia", text: "Nenhum veículo encontrado para os critérios escolhidos.", background: "#1e293b", color: "#f8fafc" });
        }

        Swal.fire({
            title: "Gerando Excel...",
            text: "Formatando tabelas, colunas e estilos.",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading(),
            background: "#1e293b",
            color: "#f8fafc"
        });

        try {
            const ordenados = ordenarVeiculosParaRelatorio(baseExport);
            const linhas = ordenados.map(montarLinhaExportacao);
            const dataHojeArquivo = new Date().toISOString().slice(0, 10);
            const dataHoraEmissao = formatarDataHoraBR(new Date().toISOString());
            const nomeArquivo = `Relatorio_Frota_${dataHojeArquivo}.xlsx`;

            const ExcelJS = await garantirExcelJS();

            if (ExcelJS) {
                const wb = new ExcelJS.Workbook();
                wb.creator = getUsuarioAtualNome();
                wb.created = new Date();

                const bordaFina = {
                    top: { style: "thin", color: { argb: "FFD1D5DB" } },
                    left: { style: "thin", color: { argb: "FFD1D5DB" } },
                    bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
                    right: { style: "thin", color: { argb: "FFD1D5DB" } }
                };

                const colunasPadrao = [
                    { header: "FILIAL", key: "filial", width: 18 },
                    { header: "CATEGORIA", key: "categoria", width: 18 },
                    { header: "FROTA / GO / RMT", key: "ident", width: 18 },
                    { header: "PLACA", key: "placa", width: 13 },
                    { header: "MARCA / MODELO", key: "marcaModelo", width: 28 },
                    { header: "ANO FAB / MOD", key: "anoFabMod", width: 15 },
                    { header: "COR", key: "cor", width: 13 },
                    { header: "CHASSI", key: "chassi", width: 22 },
                    { header: "RENAVAM", key: "renavam", width: 16 },
                    { header: "EXERCÍCIO", key: "exercicio", width: 12 },
                    { header: "VÁLIDO ATÉ", key: "validoAte", width: 14 },
                    { header: "STATUS CRLV", key: "statusCrlv", width: 18 },
                    { header: "SITUAÇÃO", key: "situacao", width: 14 },
                    { header: "DATA ENTRADA", key: "dataEntrada", width: 14 },
                    { header: "DATA FIM", key: "dataFim", width: 14 },
                    { header: "PROPRIETÁRIO", key: "proprietario", width: 30 },
                    { header: "CPF / CNPJ", key: "cpfCnpj", width: 20 },
                    { header: "MUNICÍPIO / UF", key: "municipioUf", width: 22 }
                ];

                const criarAbaTabela = (nomeAba, tituloSecao, dadosLinhas) => {
                    const ws = wb.addWorksheet(sanitizarNomeAbaExcel(nomeAba), {
                        views: [{ state: "frozen", ySplit: 4 }]
                    });

                    const totalCols = colunasPadrao.length;

                    // Linha 1: Título Principal
                    ws.mergeCells(1, 1, 1, totalCols);
                    const celTitulo = ws.getCell(1, 1);
                    celTitulo.value = `RELATÓRIO DE FROTA — ${tituloSecao}`;
                    celTitulo.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
                    celTitulo.alignment = { horizontal: "center", vertical: "middle" };
                    celTitulo.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
                    ws.getRow(1).height = 28;

                    // Linha 2: Subtítulo com data e total
                    ws.mergeCells(2, 1, 2, totalCols);
                    const celSub = ws.getCell(2, 1);
                    celSub.value = `Gerado em: ${dataHoraEmissao}  |  Total de Veículos: ${dadosLinhas.length}  |  Emitido por: ${getUsuarioAtualNome()}`;
                    celSub.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF334155" } };
                    celSub.alignment = { horizontal: "center", vertical: "middle" };
                    celSub.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
                    ws.getRow(2).height = 20;

                    ws.getRow(3).height = 8;

                    // Linha 4: Cabeçalho da Tabela
                    const headerRow = ws.getRow(4);
                    headerRow.height = 24;
                    colunasPadrao.forEach((col, i) => {
                        const cell = headerRow.getCell(i + 1);
                        cell.value = col.header;
                        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
                        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
                        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
                        cell.border = bordaFina;
                    });

                    // Dados
                    dadosLinhas.forEach((item, idx) => {
                        const row = ws.getRow(5 + idx);
                        row.height = 21;
                        const isZebra = idx % 2 === 1;

                        colunasPadrao.forEach((col, cIdx) => {
                            const cell = row.getCell(cIdx + 1);
                            cell.value = item[col.key];
                            cell.font = {
                                name: "Calibri",
                                size: 10,
                                bold: col.key === "placa" || col.key === "ident",
                                color: { argb: "FF0F172A" }
                            };
                            cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
                            cell.border = bordaFina;

                            if (isZebra) {
                                cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
                            }

                            if (col.key === "statusCrlv") {
                                if (item.statusTipo === "ok") {
                                    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDCFCE7" } };
                                    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF166534" } };
                                } else if (item.statusTipo === "warn") {
                                    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
                                    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF92400E" } };
                                } else if (item.statusTipo === "danger") {
                                    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEE2E2" } };
                                    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF991B1B" } };
                                }
                            }
                        });
                    });

                    // Largura automática das colunas respeitando mínimo padrão
                    colunasPadrao.forEach((col, i) => {
                        let maxLen = col.header.length;
                        dadosLinhas.forEach(item => {
                            const valLen = String(item[col.key] || "").length;
                            if (valLen > maxLen) maxLen = valLen;
                        });
                        ws.getColumn(i + 1).width = Math.min(Math.max(maxLen + 4, col.width), 42);
                    });

                    ws.autoFilter = {
                        from: { row: 4, column: 1 },
                        to: { row: 4 + dadosLinhas.length, column: totalCols }
                    };
                };

                // 1. ABA RESUMO
                const wsResumo = wb.addWorksheet("Resumo");
                wsResumo.mergeCells("A1:E1");
                const rTit = wsResumo.getCell("A1");
                rTit.value = `RESUMO DA FROTA — ${tituloEscopo}`;
                rTit.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
                rTit.alignment = { horizontal: "center", vertical: "middle" };
                rTit.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
                wsResumo.getRow(1).height = 28;

                wsResumo.mergeCells("A2:E2");
                const rSub = wsResumo.getCell("A2");
                rSub.value = `Gerado em: ${dataHoraEmissao}  |  Total: ${linhas.length} veículo(s)`;
                rSub.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF334155" } };
                rSub.alignment = { horizontal: "center", vertical: "middle" };
                rSub.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
                wsResumo.getRow(2).height = 20;

                const cabResumo = ["CATEGORIA", "TOTAL", "EM DIA / ISENTO", "VENCE EM BREVE", "VENCIDOS"];
                const rowCabRes = wsResumo.getRow(4);
                rowCabRes.height = 24;
                cabResumo.forEach((h, i) => {
                    const c = rowCabRes.getCell(i + 1);
                    c.value = h;
                    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
                    c.alignment = { horizontal: "center", vertical: "middle" };
                    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
                    c.border = bordaFina;
                });

                const mapaCat = {};
                linhas.forEach(l => {
                    if (!mapaCat[l.categoria]) mapaCat[l.categoria] = { total: 0, ok: 0, warn: 0, danger: 0 };
                    mapaCat[l.categoria].total++;
                    if (l.statusTipo === "ok") mapaCat[l.categoria].ok++;
                    else if (l.statusTipo === "warn") mapaCat[l.categoria].warn++;
                    else if (l.statusTipo === "danger") mapaCat[l.categoria].danger++;
                });

                let rowIdxRes = 5;
                let totGeral = 0, totOk = 0, totWarn = 0, totDanger = 0;
                Object.keys(mapaCat).sort((a, b) => a.localeCompare(b, "pt-BR")).forEach((cat, idx) => {
                    const info = mapaCat[cat];
                    totGeral += info.total; totOk += info.ok; totWarn += info.warn; totDanger += info.danger;
                    const row = wsResumo.getRow(rowIdxRes++);
                    row.height = 21;
                    [cat, info.total, info.ok, info.warn, info.danger].forEach((val, i) => {
                        const c = row.getCell(i + 1);
                        c.value = val;
                        c.font = { name: "Calibri", size: 10, bold: i === 0, color: { argb: "FF0F172A" } };
                        c.alignment = { horizontal: "center", vertical: "middle" };
                        c.border = bordaFina;
                        if (idx % 2 === 1) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
                    });
                });

                const rowTot = wsResumo.getRow(rowIdxRes);
                rowTot.height = 24;
                ["TOTAL GERAL", totGeral, totOk, totWarn, totDanger].forEach((val, i) => {
                    const c = rowTot.getCell(i + 1);
                    c.value = val;
                    c.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF0F172A" } };
                    c.alignment = { horizontal: "center", vertical: "middle" };
                    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
                    c.border = bordaFina;
                });

                [26, 14, 18, 18, 14].forEach((w, i) => { wsResumo.getColumn(i + 1).width = w; });

                // 2. ABA FROTA COMPLETA
                criarAbaTabela("Frota Completa", tituloEscopo, linhas);

                // 3. ABAS POR CATEGORIA
                const gruposExport = {};
                linhas.forEach(l => {
                    if (!gruposExport[l.categoria]) gruposExport[l.categoria] = [];
                    gruposExport[l.categoria].push(l);
                });
                Object.keys(gruposExport).sort((a, b) => a.localeCompare(b, "pt-BR")).forEach(cat => {
                    criarAbaTabela(cat, cat.toUpperCase(), gruposExport[cat]);
                });

                const buffer = await wb.xlsx.writeBuffer();
                const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = nomeArquivo;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
            } else if (typeof XLSX !== "undefined") {
                const wb = XLSX.utils.book_new();
                const mapearObj = (arr) => arr.map(l => ({
                    "Filial": l.filial,
                    "Categoria": l.categoria,
                    "Frota / GO / RMT": l.ident,
                    "Placa": l.placa,
                    "Marca / Modelo": l.marcaModelo,
                    "Ano Fab / Mod": l.anoFabMod,
                    "Cor": l.cor,
                    "Chassi": l.chassi,
                    "Renavam": l.renavam,
                    "Exercício": l.exercicio,
                    "Válido Até": l.validoAte,
                    "Status CRLV": l.statusCrlv,
                    "Situação": l.situacao,
                    "Data Entrada": l.dataEntrada,
                    "Data Fim": l.dataFim,
                    "Proprietário": l.proprietario,
                    "CPF / CNPJ": l.cpfCnpj,
                    "Município / UF": l.municipioUf
                }));
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(mapearObj(linhas)), "Frota Completa");
                XLSX.writeFile(wb, nomeArquivo);
            } else {
                throw new Error("Nenhuma biblioteca de exportação Excel disponível.");
            }

            Swal.fire({
                icon: "success",
                title: "Excel Gerado!",
                text: `${linhas.length} veículo(s) exportado(s) em "${nomeArquivo}".`,
                timer: 2200,
                showConfirmButton: false,
                background: "#1e293b",
                color: "#f8fafc"
            });
        } catch (err) {
            console.error("Erro ao exportar Excel da frota:", err);
            Swal.fire({ icon: "error", title: "Erro ao Exportar", text: err.message || String(err), background: "#1e293b", color: "#f8fafc" });
        }
    };

    // =====================================================
    // DETALHES (+ HISTÓRICO), PDF, INATIVAÇÃO E REATIVAÇÃO
    // =====================================================
    window.abrirModalDadosCRLV = async function (placa, filialId, veiculoId = null) {
        const v = encontrarVeiculo(placa, filialId, veiculoId);
        if (!v) return;
        const nomeFilial = mapaFiliais[v.filial_id] || v.filiais?.nome || "Matriz";
        const situacaoTexto = P.isVeiculoTransferido(v) ? "INATIVO - TRANSFERIDO" : (v.ativo === false ? "INATIVO" : "ATIVO");

        document.getElementById("modalDadosTitulo").innerHTML = `<i class="fas fa-truck"></i> Veículo ${v.placa} — ${v.marca_modelo || ""}`;
        const campos = [
            ["Situação", situacaoTexto],
            ["Filial", nomeFilial],
            ["Categoria", v.tipo_veiculo],
            ["Frota / GO / RMT", v.numero_go || v.apelido],
            ["Data Entrada (Operação)", P.formatarDataBR(v.data_entrada || DATA_ENTRADA_PADRAO)],
            ["Data Fim (Saída / Encerramento)", P.formatarDataBR(v.data_fim || v.ultimo_dia_trabalho)],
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
            campos.push(["Motivo / Observação", v.motivo_inativacao || "-"]);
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
                            : log.acao === "CADASTRO" || log.acao === "TRANSFERENCIA_ENTRADA" ? "#4ade80"
                            : log.acao === "TRANSFERENCIA_FILIAL" || log.acao === "TRANSFERENCIA_SAIDA" ? "#c084fc"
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

    window.visualizarPdfDocumento = function (placa, filialId, veiculoId = null) {
        const v = encontrarVeiculo(placa, filialId, veiculoId);
        if (!v?.pdf_url) return alert("Este veículo ainda não possui PDF anexado.");
        window.open(v.pdf_url, "_blank");
    };

    window.excluirVeiculoCRLV = async function (placa, filialId, veiculoId = null) {
        const v = encontrarVeiculo(placa, filialId, veiculoId);
        if (!v) return;
        const hojeISO = new Date().toISOString().split("T")[0];

        const { value: formValues } = await Swal.fire({
            title: '<span style="color:#f8fafc; font-size:1.25rem;">Inativar Veículo</span>',
            html: `
                <div style="text-align:left; margin-top:10px;">
                    <label style="display:block; color:#cbd5e1; font-size:0.85rem; margin-bottom:6px;">Data Fim / Último Dia de Trabalho *</label>
                    <input type="date" id="swalUltimoDiaTrabalho" value="${hojeISO}" style="width:100%; padding:10px; background:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; margin-bottom:12px;" />
                    <label style="display:block; color:#cbd5e1; font-size:0.85rem; margin-bottom:6px;">Motivo da Inativação *</label>
                    <input type="text" id="swalMotivoInativacao" placeholder="Ex: Venda, Fim de contrato, Baixa..." style="width:100%; padding:10px; background:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px;" />
                </div>`,
            showCancelButton: true,
            confirmButtonText: "Confirmar Inativação",
            cancelButtonText: "Cancelar",
            confirmButtonColor: "#ef4444",
            background: "#1e293b",
            color: "#f8fafc",
            preConfirm: () => {
                const ultimoDia = document.getElementById("swalUltimoDiaTrabalho")?.value;
                const motivo = document.getElementById("swalMotivoInativacao")?.value.trim();
                if (!ultimoDia || !motivo) return Swal.showValidationMessage("Preencha a data e o motivo.");
                return { ultimoDia, motivo };
            }
        });

        if (!formValues) return;
        try {
            const sb = getSupabaseClient();
            const q = sb.from("frotas_documentos").update({
                ativo: false,
                status_situacao: "INATIVO",
                data_fim: formValues.ultimoDia,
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
            Swal.fire({ icon: "success", title: "Veículo Inativado!", timer: 1800, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
        } catch (err) {
            Swal.fire({ icon: "error", title: "Erro", text: err.message, background: "#1e293b", color: "#f8fafc" });
        }
    };

    window.reativarVeiculoCRLV = async function (placa, filialId, veiculoId = null) {
        const v = encontrarVeiculo(placa, filialId, veiculoId);
        if (!v) return;
        const { isConfirmed } = await Swal.fire({
            title: `Reativar ${v.placa}?`,
            icon: "question",
            showCancelButton: true,
            confirmButtonText: "Sim, Reativar",
            cancelButtonText: "Cancelar",
            confirmButtonColor: "#22c55e",
            background: "#1e293b",
            color: "#f8fafc"
        });
        if (!isConfirmed) return;

        try {
            const sb = getSupabaseClient();
            const q = sb.from("frotas_documentos").update({
                ativo: true,
                status_situacao: "ATIVO",
                data_fim: null,
                ultimo_dia_trabalho: null,
                motivo_inativacao: null,
                atualizado_em: new Date().toISOString()
            });
            const { error } = v.id ? await q.eq("id", v.id) : await q.eq("placa", v.placa).eq("filial_id", v.filial_id);
            if (error) throw error;
            await registrarHistoricoVeiculo(v, "REATIVACAO", { motivo: "Veículo reativado manualmente" });
            await carregarListaVeiculos();
            Swal.fire({ icon: "success", title: "Reativado!", timer: 1600, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
        } catch (err) {
            Swal.fire({ icon: "error", title: "Erro", text: err.message, background: "#1e293b", color: "#f8fafc" });
        }
    };

    inicializarModulo();
};