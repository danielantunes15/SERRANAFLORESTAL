/* =========================================================
   MÓDULO: CADASTROS E DOCUMENTOS (CRLV DIGITAL)
   - Lançamento manual como padrão no Modal.
   - Importação inteligente e Anexo opcional dentro do Modal.
   - Importação em Lote com cruzamento em frotas_manutencao.
   - Edição inline de Categoria e Frota / GO / RMT nas Pendências (com salvamento direto para Grua).
   - Categorias completas incluindo Comboio e Prancha.
   - Listagem agrupada por Tipo de Veículo (Categoria).
   - Edição Rápida de Categoria e Frota / GO / RMT.
   - Transferência de Veículo entre Filiais.
   - Inativação Lógica (Soft Delete) com histórico e último dia de trabalho.
   ========================================================= */

window.initFrotaCadastros = function() {
    let listaVeiculosMemoria = [];
    let listaManutencaoMemoria = [];
    let listaPendenciasMemoria = [];
    let listaPendenciasFiltradasMemoria = [];
    let itensLoteAnalisados = [];
    let mapaFiliais = {};
    let pdfBlobPendente = null; 
    let ultimoTextoBruto = "";
    
    let placaEmAtualizacao = null;
    let filialEmAtualizacao = null;
    let novoPDFEmAtualizacao = null;
    let novosDadosEmAtualizacao = null;

    const TIPOS_COM_GO = ["Semirreboque", "Carreta", "Prancha", "Bitrem", "Tritrem", "Rodotrem", "Reboque"];
    const CATEGORIAS_VEICULO = [
        "Cavalo Mecânico",
        "Semirreboque",
        "Comboio",
        "Prancha",
        "Grua",
        "Tritrem",
        "Bitrem",
        "Rodotrem",
        "Reboque",
        "Frota Leve",
        "Ônibus",
        "Outro"
    ];

    function tipoUsaGO(tipo) {
        return TIPOS_COM_GO.includes(tipo);
    }

    function isCategoriaIsentaCRLV(tipo) {
        return (tipo || "").toUpperCase() === "GRUA";
    }

    function normalizarPlaca(p) {
        return (p || "").toUpperCase().replace(/[^A-Z0-9]/g, "").trim();
    }

    function getSupabaseClient() {
        return window.supabaseClient || (typeof supabase !== "undefined" ? supabase : (typeof db !== "undefined" && db.supabase ? db.supabase : null));
    }

    function getUsuarioAtualNome() {
        if (!window.currentUser) return "Sistema";
        return window.currentUser.nome || window.currentUser.email || window.currentUser.username || "Usuário";
    }

    function formatarDataBR(isoDate) {
        if (!isoDate) return "-";
        const partes = String(isoDate).split("T")[0].split("-");
        if (partes.length === 3) return `${partes[2]}/${partes[1]}/${partes[0]}`;
        return isoDate;
    }

    async function registrarHistoricoVeiculo(veiculo, acao, detalhes = {}) {
        try {
            const sb = getSupabaseClient();
            if (!sb) return;
            await sb.from("frotas_documentos_historico").insert({
                frota_documento_id: veiculo.id || null,
                placa: veiculo.placa,
                filial_id: detalhes.filial_id !== undefined ? detalhes.filial_id : veiculo.filial_id,
                acao: acao,
                ultimo_dia_trabalho: detalhes.ultimo_dia_trabalho || null,
                motivo: detalhes.motivo || null,
                usuario: getUsuarioAtualNome(),
                criado_em: new Date().toISOString()
            });
        } catch (err) {
            console.warn("Aviso: não foi possível gravar em frotas_documentos_historico:", err);
        }
    }

    // =====================================================
    // TABELA NACIONAL DE VENCIMENTO DO CRLV (POR UF E FINAL DE PLACA)
    // Cobertura completa de todos os estados (27 UFs)
    // =====================================================
    window.CALENDARIOS = {
        PADRAO: {
            1: { mes: 9, dia: 30 }, 2: { mes: 9, dia: 30 }, 3: { mes: 10, dia: 31 },
            4: { mes: 10, dia: 31 }, 5: { mes: 10, dia: 31 }, 6: { mes: 11, dia: 30 },
            7: { mes: 11, dia: 30 }, 8: { mes: 11, dia: 30 }, 9: { mes: 12, dia: 31 },
            0: { mes: 12, dia: 31 }
        },
        AC: {
            1: { mes: 8, dia: 31 }, 2: { mes: 8, dia: 31 }, 3: { mes: 9, dia: 30 },
            4: { mes: 9, dia: 30 }, 5: { mes: 10, dia: 31 }, 6: { mes: 10, dia: 31 },
            7: { mes: 11, dia: 30 }, 8: { mes: 11, dia: 30 }, 9: { mes: 12, dia: 31 },
            0: { mes: 12, dia: 31 }
        },
        AL: {
            1: { mes: 8, dia: 31 }, 2: { mes: 8, dia: 31 }, 3: { mes: 9, dia: 30 },
            4: { mes: 9, dia: 30 }, 5: { mes: 10, dia: 31 }, 6: { mes: 10, dia: 31 },
            7: { mes: 11, dia: 30 }, 8: { mes: 11, dia: 30 }, 9: { mes: 12, dia: 31 },
            0: { mes: 12, dia: 31 }
        },
        AM: {
            1: { mes: 5, dia: 31 }, 2: { mes: 6, dia: 30 }, 3: { mes: 7, dia: 31 },
            4: { mes: 8, dia: 31 }, 5: { mes: 9, dia: 30 }, 6: { mes: 10, dia: 31 },
            7: { mes: 11, dia: 30 }, 8: { mes: 11, dia: 30 }, 9: { mes: 12, dia: 31 },
            0: { mes: 12, dia: 31 }
        },
        AP: {
            1: { mes: 8, dia: 31 }, 2: { mes: 8, dia: 31 }, 3: { mes: 9, dia: 30 },
            4: { mes: 9, dia: 30 }, 5: { mes: 10, dia: 31 }, 6: { mes: 10, dia: 31 },
            7: { mes: 11, dia: 30 }, 8: { mes: 11, dia: 30 }, 9: { mes: 12, dia: 31 },
            0: { mes: 12, dia: 31 }
        },
        BA: {
            1: { mes: 7, dia: 31 }, 2: { mes: 7, dia: 31 }, 3: { mes: 8, dia: 31 },
            4: { mes: 8, dia: 31 }, 5: { mes: 9, dia: 30 }, 6: { mes: 9, dia: 30 },
            7: { mes: 10, dia: 31 }, 8: { mes: 10, dia: 31 }, 9: { mes: 11, dia: 30 },
            0: { mes: 11, dia: 30 }
        },
        CE: {
            1: { mes: 3, dia: 10 }, 2: { mes: 4, dia: 10 }, 3: { mes: 5, dia: 10 },
            4: { mes: 6, dia: 10 }, 5: { mes: 7, dia: 10 }, 6: { mes: 8, dia: 10 },
            7: { mes: 9, dia: 10 }, 8: { mes: 10, dia: 10 }, 9: { mes: 11, dia: 10 },
            0: { mes: 12, dia: 10 }
        },
        DF: {
            1: { mes: 9, dia: 30 }, 2: { mes: 9, dia: 30 }, 3: { mes: 10, dia: 31 },
            4: { mes: 10, dia: 31 }, 5: { mes: 10, dia: 31 }, 6: { mes: 11, dia: 30 },
            7: { mes: 11, dia: 30 }, 8: { mes: 11, dia: 30 }, 9: { mes: 12, dia: 31 },
            0: { mes: 12, dia: 31 }
        },
        ES: {
            1: { mes: 9, dia: 30 }, 2: { mes: 9, dia: 30 }, 3: { mes: 9, dia: 30 },
            4: { mes: 9, dia: 30 }, 5: { mes: 9, dia: 30 }, 6: { mes: 10, dia: 31 },
            7: { mes: 10, dia: 31 }, 8: { mes: 10, dia: 31 }, 9: { mes: 11, dia: 30 },
            0: { mes: 11, dia: 30 }
        },
        GO: {
            1: { mes: 9, dia: 30 }, 2: { mes: 9, dia: 30 }, 3: { mes: 10, dia: 31 },
            4: { mes: 10, dia: 31 }, 5: { mes: 10, dia: 31 }, 6: { mes: 11, dia: 30 },
            7: { mes: 11, dia: 30 }, 8: { mes: 11, dia: 30 }, 9: { mes: 12, dia: 31 },
            0: { mes: 12, dia: 31 }
        },
        MA: {
            1: { mes: 3, dia: 31 }, 2: { mes: 3, dia: 31 }, 3: { mes: 4, dia: 30 },
            4: { mes: 4, dia: 30 }, 5: { mes: 5, dia: 31 }, 6: { mes: 5, dia: 31 },
            7: { mes: 6, dia: 30 }, 8: { mes: 6, dia: 30 }, 9: { mes: 7, dia: 31 },
            0: { mes: 7, dia: 31 }
        },
        MG: {
            1: { mes: 8, dia: 31 }, 2: { mes: 8, dia: 31 }, 3: { mes: 8, dia: 31 },
            4: { mes: 9, dia: 30 }, 5: { mes: 9, dia: 30 }, 6: { mes: 9, dia: 30 },
            7: { mes: 10, dia: 31 }, 8: { mes: 10, dia: 31 }, 9: { mes: 10, dia: 31 },
            0: { mes: 10, dia: 31 }
        },
        MS: {
            1: { mes: 4, dia: 30 }, 2: { mes: 4, dia: 30 }, 3: { mes: 5, dia: 31 },
            4: { mes: 5, dia: 31 }, 5: { mes: 6, dia: 30 }, 6: { mes: 6, dia: 30 },
            7: { mes: 7, dia: 31 }, 8: { mes: 7, dia: 31 }, 9: { mes: 8, dia: 31 },
            0: { mes: 8, dia: 31 }
        },
        MT: {
            1: { mes: 3, dia: 31 }, 2: { mes: 3, dia: 31 }, 3: { mes: 3, dia: 31 },
            4: { mes: 4, dia: 30 }, 5: { mes: 4, dia: 30 }, 6: { mes: 4, dia: 30 },
            7: { mes: 5, dia: 31 }, 8: { mes: 5, dia: 31 }, 9: { mes: 5, dia: 31 },
            0: { mes: 6, dia: 30 }
        },
        PA: {
            1: { mes: 3, dia: 31 }, 2: { mes: 4, dia: 30 }, 3: { mes: 4, dia: 30 },
            4: { mes: 5, dia: 31 }, 5: { mes: 6, dia: 30 }, 6: { mes: 7, dia: 31 },
            7: { mes: 8, dia: 31 }, 8: { mes: 9, dia: 30 }, 9: { mes: 10, dia: 31 },
            0: { mes: 11, dia: 30 }
        },
        PB: {
            1: { mes: 3, dia: 31 }, 2: { mes: 4, dia: 30 }, 3: { mes: 5, dia: 31 },
            4: { mes: 6, dia: 30 }, 5: { mes: 7, dia: 31 }, 6: { mes: 8, dia: 31 },
            7: { mes: 9, dia: 30 }, 8: { mes: 10, dia: 31 }, 9: { mes: 11, dia: 30 },
            0: { mes: 12, dia: 31 }
        },
        PE: {
            1: { mes: 9, dia: 30 }, 2: { mes: 9, dia: 30 }, 3: { mes: 10, dia: 31 },
            4: { mes: 10, dia: 31 }, 5: { mes: 10, dia: 31 }, 6: { mes: 11, dia: 30 },
            7: { mes: 11, dia: 30 }, 8: { mes: 11, dia: 30 }, 9: { mes: 12, dia: 31 },
            0: { mes: 12, dia: 31 }
        },
        PI: {
            1: { mes: 3, dia: 31 }, 2: { mes: 3, dia: 31 }, 3: { mes: 3, dia: 31 },
            4: { mes: 3, dia: 31 }, 5: { mes: 3, dia: 31 }, 6: { mes: 3, dia: 31 },
            7: { mes: 3, dia: 31 }, 8: { mes: 3, dia: 31 }, 9: { mes: 3, dia: 31 },
            0: { mes: 3, dia: 31 }
        },
        PR: {
            1: { mes: 8, dia: 31 }, 2: { mes: 8, dia: 31 }, 3: { mes: 9, dia: 30 },
            4: { mes: 9, dia: 30 }, 5: { mes: 9, dia: 30 }, 6: { mes: 10, dia: 31 },
            7: { mes: 10, dia: 31 }, 8: { mes: 10, dia: 31 }, 9: { mes: 11, dia: 30 },
            0: { mes: 11, dia: 30 }
        },
        RJ: {
            0: { mes: 5, dia: 31 }, 1: { mes: 5, dia: 31 }, 2: { mes: 5, dia: 31 },
            3: { mes: 6, dia: 30 }, 4: { mes: 6, dia: 30 }, 5: { mes: 6, dia: 30 },
            6: { mes: 7, dia: 31 }, 7: { mes: 7, dia: 31 }, 8: { mes: 8, dia: 31 },
            9: { mes: 8, dia: 31 }
        },
        RN: {
            1: { mes: 9, dia: 30 }, 2: { mes: 9, dia: 30 }, 3: { mes: 10, dia: 31 },
            4: { mes: 10, dia: 31 }, 5: { mes: 10, dia: 31 }, 6: { mes: 11, dia: 30 },
            7: { mes: 11, dia: 30 }, 8: { mes: 11, dia: 30 }, 9: { mes: 12, dia: 31 },
            0: { mes: 12, dia: 31 }
        },
        RO: {
            1: { mes: 3, dia: 31 }, 2: { mes: 4, dia: 30 }, 3: { mes: 5, dia: 31 },
            4: { mes: 6, dia: 30 }, 5: { mes: 7, dia: 31 }, 6: { mes: 8, dia: 31 },
            7: { mes: 9, dia: 30 }, 8: { mes: 10, dia: 31 }, 9: { mes: 11, dia: 30 },
            0: { mes: 12, dia: 31 }
        },
        RR: {
            1: { mes: 3, dia: 31 }, 2: { mes: 4, dia: 30 }, 3: { mes: 5, dia: 31 },
            4: { mes: 6, dia: 30 }, 5: { mes: 7, dia: 31 }, 6: { mes: 8, dia: 31 },
            7: { mes: 9, dia: 30 }, 8: { mes: 10, dia: 31 }, 9: { mes: 11, dia: 30 },
            0: { mes: 12, dia: 31 }
        },
        RS: {
            1: { mes: 4, dia: 30 }, 2: { mes: 4, dia: 30 }, 3: { mes: 4, dia: 30 },
            4: { mes: 5, dia: 31 }, 5: { mes: 5, dia: 31 }, 6: { mes: 5, dia: 31 },
            7: { mes: 6, dia: 30 }, 8: { mes: 6, dia: 30 }, 9: { mes: 7, dia: 31 },
            0: { mes: 7, dia: 31 }
        },
        SC: {
            1: { mes: 1, dia: 31 }, 2: { mes: 2, dia: 28 }, 3: { mes: 3, dia: 31 },
            4: { mes: 4, dia: 30 }, 5: { mes: 5, dia: 31 }, 6: { mes: 6, dia: 30 },
            7: { mes: 7, dia: 31 }, 8: { mes: 8, dia: 31 }, 9: { mes: 9, dia: 30 },
            0: { mes: 10, dia: 31 }
        },
        SE: {
            1: { mes: 3, dia: 31 }, 2: { mes: 4, dia: 30 }, 3: { mes: 5, dia: 31 },
            4: { mes: 6, dia: 30 }, 5: { mes: 7, dia: 31 }, 6: { mes: 8, dia: 31 },
            7: { mes: 9, dia: 30 }, 8: { mes: 10, dia: 31 }, 9: { mes: 11, dia: 30 },
            0: { mes: 11, dia: 30 }
        },
        SP_LEVE: {
            1: { mes: 7, dia: 31 }, 2: { mes: 7, dia: 31 }, 3: { mes: 8, dia: 31 },
            4: { mes: 8, dia: 31 }, 5: { mes: 9, dia: 30 }, 6: { mes: 9, dia: 30 },
            7: { mes: 10, dia: 31 }, 8: { mes: 10, dia: 31 }, 9: { mes: 11, dia: 30 },
            0: { mes: 12, dia: 31 }
        },
        SP_PESADO: {
            1: { mes: 9, dia: 30 }, 2: { mes: 9, dia: 30 }, 3: { mes: 10, dia: 31 },
            4: { mes: 10, dia: 31 }, 5: { mes: 10, dia: 31 }, 6: { mes: 11, dia: 30 },
            7: { mes: 11, dia: 30 }, 8: { mes: 11, dia: 30 }, 9: { mes: 12, dia: 31 },
            0: { mes: 12, dia: 31 }
        },
        TO: {
            1: { mes: 9, dia: 30 }, 2: { mes: 9, dia: 30 }, 3: { mes: 10, dia: 31 },
            4: { mes: 10, dia: 31 }, 5: { mes: 10, dia: 31 }, 6: { mes: 11, dia: 30 },
            7: { mes: 11, dia: 30 }, 8: { mes: 11, dia: 30 }, 9: { mes: 12, dia: 31 },
            0: { mes: 12, dia: 31 }
        }
    };

    function isUsuarioGlobal() {
        return !!(window.currentUser && (
            window.currentUser.role === 'SuperAdmin' ||
            window.currentUser.filial_id === null ||
            window.currentUser.is_global_session === true
        ));
    }

    function encontrarVeiculo(placa, filialId) {
        return listaVeiculosMemoria.find(x =>
            x.placa === placa &&
            (filialId === null || filialId === undefined || String(x.filial_id) === String(filialId))
        );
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
        if (!selStatus) return;
        if (!selStatus.querySelector('option[value="inativo"]')) {
            const opt = document.createElement("option");
            opt.value = "inativo";
            opt.textContent = "Inativos (Histórico)";
            selStatus.appendChild(opt);
        }
    }

    async function carregarFiliaisSelect() {
        const selectForm = document.getElementById("filialSelectForm");
        const selectFiltro = document.getElementById("filtroFilialTabela");
        if (!selectForm) return;

        const isGlobal = isUsuarioGlobal();
        let filiais = [];
        try {
            if (isGlobal && typeof db.getTodasFiliaisAdmin === "function") {
                filiais = await db.getTodasFiliaisAdmin();
            } else if (typeof db.getFiliais === "function") {
                filiais = await db.getFiliais();
            }
        } catch (e) {
            console.error("Erro ao carregar filiais:", e);
        }

        mapaFiliais = {};
        filiais.forEach(f => {
            mapaFiliais[f.id] = f.nome;
        });

        if (isGlobal) {
            selectForm.innerHTML = '<option value="">-- Selecione a Filial --</option>';
            selectForm.disabled = false;
            filiais.forEach(f => {
                selectForm.innerHTML += `<option value="${f.id}">${f.nome}</option>`;
            });
            if (window.currentUser && window.currentUser.filial_id) {
                selectForm.value = window.currentUser.filial_id;
            }
        } else if (window.currentUser && window.currentUser.filial_id) {
            const minhaFilialId = window.currentUser.filial_id;
            let nomeMinhaFilial = `Filial ${minhaFilialId}`;
            if (filiais.length > 0) {
                const encontrada = filiais.find(f => f.id == minhaFilialId);
                if (encontrada) nomeMinhaFilial = encontrada.nome;
            } else if (window.currentUser.filiais && window.currentUser.filiais.nome) {
                nomeMinhaFilial = window.currentUser.filiais.nome;
            }
            mapaFiliais[minhaFilialId] = nomeMinhaFilial;
            selectForm.innerHTML = `<option value="${minhaFilialId}" selected>${nomeMinhaFilial}</option>`;
            selectForm.disabled = true;
        } else {
            selectForm.innerHTML = '<option value="">-- Sem Filial --</option>';
            selectForm.disabled = true;
        }

        if (selectFiltro) {
            if (isGlobal) {
                selectFiltro.style.display = "inline-block";
                selectFiltro.disabled = false;
                selectFiltro.innerHTML = '<option value="TODAS">Todas as Filiais</option>';
                filiais.forEach(f => {
                    selectFiltro.innerHTML += `<option value="${f.id}">${f.nome}</option>`;
                });
            } else {
                selectFiltro.style.display = "none";
                selectFiltro.innerHTML = '<option value="TODAS">Todas as Filiais</option>';
            }
        }
    }

    function popularSelectUFs() {
        const sel = document.getElementById("ufSelectForm");
        if (!sel) return;
        sel.innerHTML = "";
        const ufs = window.UFS || ["BA", "ES", "MG", "SP", "RJ", "PR", "SC", "RS", "GO", "MT", "MS", "PE", "CE", "AC", "AL", "AM", "AP", "DF", "MA", "PA", "PB", "PI", "RN", "RO", "RR", "SE", "TO"];
        ufs.forEach(uf => {
            const opt = document.createElement("option");
            opt.value = uf;
            opt.textContent = uf;
            sel.appendChild(opt);
        });
    }

    // =====================================================
    // EVENTOS DO MODAL DE CADASTRO, LOTE E AJUDA
    // =====================================================
    window.abrirModalCadastroVeiculo = function() {
        const form = document.getElementById("formCRLVVeiculo");
        if(form) form.reset();
        atualizarRotuloIdentificacao();
        popularSelectUFs();
        if (window.currentUser && window.currentUser.filial_id) {
            document.getElementById("filialSelectForm").value = window.currentUser.filial_id;
        }
        
        pdfBlobPendente = null;
        document.getElementById("nomeArquivoAnexado").style.display = "none";
        document.getElementById("textoNomeArquivo").textContent = "";

        document.getElementById("modalCadastroVeiculo").style.display = "flex";
    };

    window.fecharModalCadastroVeiculo = function() {
        document.getElementById("modalCadastroVeiculo").style.display = "none";
        pdfBlobPendente = null;
    };

    window.abrirModalImportacaoLote = function() {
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

    window.fecharModalImportacaoLote = function() {
        document.getElementById("modalImportacaoLote").style.display = "none";
        itensLoteAnalisados = [];
    };

    window.mostrarAjudaVencimento = function() {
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

        if (selTipo) selTipo.addEventListener("change", atualizarRotuloIdentificacao);
        
        if (form) {
            form.removeEventListener("submit", submeterFormularioCRLV);
            form.addEventListener("submit", submeterFormularioCRLV);
        }

        if (inputAutoFill) {
            inputAutoFill.addEventListener("change", async e => {
                const file = e.target.files[0];
                inputAutoFill.value = ""; 
                if (file) {
                    processarImportacaoAutomatica(file);
                }
            });
        }

        if (inputManualAttach) {
            inputManualAttach.addEventListener("change", e => {
                const file = e.target.files[0];
                inputManualAttach.value = "";
                if (file) {
                    pdfBlobPendente = file;
                    const divNome = document.getElementById("nomeArquivoAnexado");
                    document.getElementById("textoNomeArquivo").textContent = file.name;
                    divNome.style.display = "inline-flex";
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
                    const dados = extrairCamposCRLV(texto);
                    const antigo = encontrarVeiculo(placaEmAtualizacao, filialEmAtualizacao);
                    
                    if (antigo) {
                        dados.tipoVeiculo = antigo.tipo_veiculo || antigo.tipoVeiculo || "";
                        dados.apelido = antigo.apelido || "";
                        dados.numeroGO = antigo.numero_go || antigo.numeroGO || "";
                        dados.filial_id = antigo.filial_id;
                    }
                    if (!dados.placa) dados.placa = placaEmAtualizacao;
                    dados.placa = dados.placa.toUpperCase();
                    
                    novosDadosEmAtualizacao = dados;
                    window.abrirModalAtualizacao(`Atualizar Documento: ${placaEmAtualizacao}`, antigo, dados, "crlv");
                } catch (err) {
                    console.error(err);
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
                if (files.length > 0) {
                    await processarArquivosLote(files);
                }
            });
        }

        if (dropzoneLote) {
            dropzoneLote.addEventListener("dragover", e => {
                e.preventDefault();
                dropzoneLote.classList.add("dragover");
            });
            dropzoneLote.addEventListener("dragleave", () => {
                dropzoneLote.classList.remove("dragover");
            });
            dropzoneLote.addEventListener("drop", async e => {
                e.preventDefault();
                dropzoneLote.classList.remove("dragover");
                const files = Array.from(e.dataTransfer.files || []).filter(f => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"));
                if (files.length > 0) {
                    await processarArquivosLote(files);
                }
            });
        }

        if (btnConfirmarLote) {
            btnConfirmarLote.removeEventListener("click", confirmarImportacaoLote);
            btnConfirmarLote.addEventListener("click", confirmarImportacaoLote);
        }

        const btnConfirmarAtualizacao = document.getElementById("btnConfirmarAtualizacaoCRLV");
        if (btnConfirmarAtualizacao) {
            btnConfirmarAtualizacao.removeEventListener("click", confirmarAtualizacaoCRLV);
            btnConfirmarAtualizacao.addEventListener("click", confirmarAtualizacaoCRLV);
        }

        document.querySelectorAll('.modal-overlay').forEach(modal => {
            modal.addEventListener('click', function(e) {
                if (e.target === this) this.style.display = 'none';
            });
        });
    }

    function atualizarRotuloIdentificacao() {
        const sel = document.getElementById("tipoVeiculoSelect");
        const label = document.getElementById("labelApelidoForm");
        const input = document.getElementById("apelidoInputForm");
        if (!sel || !label || !input) return;

        if (tipoUsaGO(sel.value)) {
            label.innerHTML = 'Número do GO / RMT <span style="color:#ef4444;">*</span>';
            input.placeholder = "Ex: GO-2026-0084 ou RMT-01";
        } else {
            label.innerHTML = "Frota / GO / RMT";
            input.placeholder = "Ex: Frota 105, Comboio 01, GSR0001";
        }
    }

    // =====================================================
    // PROCESSAMENTO INTELIGENTE DE PDF
    // =====================================================
    async function processarImportacaoAutomatica(file) {
        if (typeof Swal !== "undefined") {
            Swal.fire({ title: 'Lendo Documento...', text: 'Extraindo dados, aguarde.', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        }

        try {
            if (typeof window.lerTextoPDF !== "function") throw new Error("Módulo leitor de PDF não encontrado.");
            
            const textoCompleto = await window.lerTextoPDF(file);
            ultimoTextoBruto = textoCompleto;
            const dados = extrairCamposCRLV(textoCompleto);

            if (!dados.placa && !dados.renavam && !dados.chassi) {
                throw new Error("Não foi possível identificar dados. O PDF pode ser uma imagem escaneada.");
            }

            preencherFormularioCRLV(dados);
            
            pdfBlobPendente = file;
            const divNome = document.getElementById("nomeArquivoAnexado");
            document.getElementById("textoNomeArquivo").textContent = file.name;
            divNome.style.display = "inline-flex";

            if (typeof Swal !== "undefined") {
                Swal.fire({ icon: 'success', title: 'Sucesso!', text: 'Dados extraídos com sucesso. Revise e salve.', timer: 2000, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
            }

        } catch (err) {
            console.error(err);
            if (typeof Swal !== "undefined") {
                Swal.fire({ icon: 'error', title: 'Erro de Leitura', text: err.message, background: "#1e293b", color: "#f8fafc" });
            } else {
                alert("Erro ao extrair: " + err.message);
            }
        }
    }

    function extrairCamposCRLV(textoBruto) {
        const flat = textoBruto.replace(/\s+/g, " ").trim().toUpperCase();
        const linhas = textoBruto.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);

        const linhasLimpa = linhas.filter(l => {
            const u = l.toUpperCase();
            if (/^REPÚBLICA FEDERATIVA/.test(u)) return false;
            if (/^MINISTÉRIO DOS TRANSPORTES/.test(u)) return false;
            if (/^SECRETARIA NACIONAL DE TRÂNSITO/.test(u)) return false;
            if (/^DETRAN[-\s]*[A-Z]{2}\s*$/.test(u)) return false;
            if (/^CERTIFICADO DE REGISTRO/.test(u)) return false;
            if (/^Valide este QRCode/i.test(l)) return false;
            if (/^QRCode$/i.test(l)) return false;
            if (/^DADOS DO SEGURO DPVAT$/i.test(u)) return false;
            if (/^INFORMAÇÕES DO SEGURO DPVAT/i.test(u)) return false;
            if (/^CAT\.\s*TARIF/.test(u)) return false;
            if (/^COTA ÚNICA/.test(u)) return false;
            if (/^REPASSE OBRIGATÓRIO/.test(u)) return false;
            if (/^FUNDO NACIONAL DE SAÚDE/.test(u)) return false;
            if (/^DEPARTAMENTO NACIONAL DE/.test(u)) return false;
            if (/^TRÂNSITO \(R\$\)/.test(u)) return false;
            if (/^BILHETE \(R\$\)/.test(u)) return false;
            if (/^DO SEGURO \(R\$\)/.test(u)) return false;
            if (/^CUSTO DO/.test(u)) return false;
            if (/^CUSTO EFETIVO/.test(u)) return false;
            if (/^PELO SEGURADO/.test(u)) return false;
            if (/^VALOR DO IOF/.test(u)) return false;
            if (/^VALOR TOTAL A SER PAGO/.test(u)) return false;
            if (/^Documento emitido por/.test(l)) return false;
            if (/^OBSERVAÇÕES DO VEÍCULO/.test(u)) return false;
            if (/^ALIENA[ÇC][ÃA]O FIDUCI[ÁA]RIA/.test(u)) return false;
            if (/^MENSAGENS SENATRAN/.test(u)) return false;
            if (/^Você Sabia/.test(l)) return false;
            if (/^Na Carteira Digital/.test(l)) return false;
            if (/^ainda ganha desconto/.test(l)) return false;
            if (/^serviços de trânsito/.test(l)) return false;
            if (/^Leia o QR Code/.test(l)) return false;
            if (/^ASSINADO DIGITALMENTE/.test(u)) return false;
            if (/^\*+$/.test(l)) return false;
            if (/^[★*.\s]+$/.test(l)) return false;
            if (/^(CÓDIGO RENAVAM|PLACA|EXERCÍCIO|ANO FABRICAÇÃO|ANO MODELO|NÚMERO DO CRV|MARCA \/ MODELO \/ VERSÃO|PLACA ANTERIOR \/ UF|CHASSI|COR PREDOMINANTE|ESPÉCIE \/ TIPO|COMBUSTÍVEL|CÓDIGO DE SEGURANÇA DO CLA|CAT|NOME|CPF \/ CNPJ|LOCAL|DATA|CATEGORIA|CAPACIDADE|POTÊNCIA\/CILINDRADA|PESO BRUTO TOTAL|CMT|EIXOS|LOTAÇÃO|MOTOR|CARROCERIA|INFORMAÇÕES DO SEGURO DPVAT|OBSERVAÇÕES DO VEÍCULO|MENSAGENS SENATRAN)$/i.test(u)) return false;
            return true;
        });

        const L = (i) => (linhasLimpa[i] !== undefined ? linhasLimpa[i] : "");
        const U = (i) => L(i).toUpperCase();

        let renavam = "";
        {
            let m = flat.match(/C[ÓO]DIGO\s*RENAVAM\s*(\d{9,11})/);
            if (m) renavam = m[1];
            if (!renavam) {
                m = flat.match(/\b(\d{11})\b/);
                if (m) renavam = m[1];
            }
        }

        let placa = "", exercicio = "";
        {
            let m = flat.match(/PLACA\s*EXERC[ÍI]CIO\s*([A-Z]{3}\d[A-Z]\d{2})\s*(\d{4})/);
            if (m) { placa = m[1]; exercicio = m[2]; }
            if (!placa) {
                m = flat.match(/PLACA\s+EXERC[ÍI]CIO\s+([A-Z]{3}\d[A-Z]\d{2})\s+(\d{4})/);
                if (m) { placa = m[1]; exercicio = m[2]; }
            }
            if (!placa) {
                m = flat.match(/\b([A-Z]{3}\d[A-Z]\d{2})\s+(20\d{2})\b/);
                if (m) { placa = m[1]; exercicio = m[2]; }
            }
            if (!placa) {
                m = flat.match(/\b([A-Z]{3}\d[A-Z]\d{2})\b/);
                if (m) placa = m[1];
            }
            if (!exercicio) {
                m = flat.match(/EXERC[ÍI]CIO\s*(\d{4})/) || flat.match(/\b(20\d{2})\b/);
                if (m) exercicio = m[1];
            }
        }

        let anoFabricacao = "", anoModelo = "";
        {
            let m = flat.match(/ANO\s*FABRICA[CÇ][ÃA]O\s*ANO\s*MODELO\s*((?:19|20)\d{2})\s*((?:19|20)\d{2})/);
            if (m) { anoFabricacao = m[1]; anoModelo = m[2]; }
            if (!anoFabricacao) {
                m = flat.match(/\b((?:19|20)\d{2})\s+((?:19|20)\d{2})\b/);
                if (m) { anoFabricacao = m[1]; anoModelo = m[2]; }
            }
        }

        let numeroCRV = "";
        {
            let m = flat.match(/N[ÚU]MERO\s*DO\s*CRV\s*(\d{8,14})/);
            if (m) numeroCRV = m[1];
            if (!numeroCRV) {
                m = flat.match(/\b(\d{12})\b/);
                if (m) numeroCRV = m[1];
            }
        }

        let chassi = "";
        {
            let m = flat.match(/CHASSI\s*([A-HJ-NPR-Z0-9]{17})/);
            if (m) chassi = m[1];
            if (!chassi) {
                m = flat.match(/\b([A-HJ-NPR-Z0-9]{17})\b/);
                if (m) chassi = m[1];
            }
        }

        let marcaModelo = "";
        {
            for (let i = 0; i < linhasLimpa.length; i++) {
                const u = U(i);
                if (/^[A-Z]{3}\d[A-Z]\d{2}/.test(u)) continue;
                if (/^[A-HJ-NPR-Z0-9]{17}$/.test(u)) continue;
                if (/\d{2}\.\d{3}\.\d{3}/.test(u)) continue;
                const m = u.match(/^([A-Z][A-Z0-9\-\/\. ]*\/[A-Z0-9][A-Z0-9\-\/\. ]{2,40})$/);
                if (m && /(VOLVO|SCANIA|MERCEDES|VOLKSWAGEN|VW|FORD|IVECO|DAF|MAN|RANDON|FACCHINI|GUERRA|LIBRELATO|NOMA|CHEVROLET|TOYOTA|FIAT|RENAULT|AGRALE|MARCOPOLO|COMIL|NEOBUS|MASCARELLO)/.test(u)) {
                    marcaModelo = m[1].trim();
                    break;
                }
            }
            if (!marcaModelo) {
                const m = flat.match(/\b([A-Z]{3,}\/[A-Z0-9][A-Z0-9\-\/\. ]{2,30})\b/);
                if (m) marcaModelo = m[1].trim();
            }
        }

        let especieTipo = "";
        {
            for (let i = 0; i < linhasLimpa.length; i++) {
                const u = U(i);
                if (/^[A-ZÀ-Ú\s]{6,60}$/.test(u) &&
                    /(TRACAO|TRAÇÃO|CAMINHAO|CAMINHÃO|TRATOR|AUTOMOVEL|AUTOMÓVEL|MOTOCICLETA|CAMINHONETE|UTILITARIO|UTILITÁRIO|ONIBUS|ÔNIBUS|REBOQUE|ESPECIAL|SEMIRREBOQUE|CARGA)/.test(u)) {
                    especieTipo = u.trim();
                    break;
                }
            }
        }

        let cor = "", combustivel = "";
        {
            const CORES = ["AMARELA","AZUL","BEGE","BRANCA","CINZA","DOURADA","GRENÁ","GRENA",
                "LARANJA","MARROM","PRATA","PRETA","ROSA","ROXA","VERDE","VERMELHA","VINHO","FANTASIA","INDEFINIDA"];
            const COMBS = ["DIESEL","GASOLINA","ETANOL","FLEX","GNV","ÁLCOOL","ALCOOL",
                "ELÉTRICO","ELETRICO","HÍBRIDO","HIBRIDO","GÁS NATURAL","GAS NATURAL"];

            for (let i = 0; i < linhasLimpa.length; i++) {
                const u = U(i);
                for (const c of CORES) {
                    for (const cb of COMBS) {
                        const rx = new RegExp(`^\\s*${c}\\s+${cb}\\s*$`);
                        if (rx.test(u)) { cor = c; combustivel = cb; break; }
                    }
                    if (cor) break;
                }
                if (cor) break;
            }
            if (!cor) {
                for (let i = 0; i < linhasLimpa.length; i++) {
                    const u = U(i).trim();
                    if (CORES.includes(u)) { cor = u; break; }
                }
            }
            if (!combustivel) {
                for (let i = 0; i < linhasLimpa.length; i++) {
                    const u = U(i).trim();
                    if (COMBS.includes(u)) { combustivel = u; break; }
                }
            }
        }

        let potencia = "";
        {
            let m = flat.match(/POT[ÊE]NCIA\s*\/\s*CILINDRADA\s*(\d{2,5}\s*CV[A-Z0-9\/*]*)/);
            if (!m) m = flat.match(/\b(\d{2,5}\s*CV[A-Z0-9\/*]*)/);
            if (m) potencia = m[1].replace(/\*+$/, "").trim();
        }

        let pesoBruto = "";
        {
            let m = flat.match(/PESO\s*BRUTO\s*TOTAL\s*(\d{1,3}[.,]\d{1,3})/);
            if (!m) m = flat.match(/\bPBT\b[^\d]*(\d{1,3}[.,]\d{1,3})/);
            if (!m) m = flat.match(/\b(\d{2}\.\d)\b/);
            if (m) pesoBruto = m[1];
        }

        let nome = "";
        {
            const idxNome = linhasLimpa.findIndex(l => /^NOME$/i.test(l.trim()));
            if (idxNome !== -1) {
                for (let j = idxNome + 1; j < Math.min(idxNome + 4, linhasLimpa.length); j++) {
                    const cand = U(j);
                    if (/^[A-ZÀ-Ú0-9\.\-&\s]{5,80}$/.test(cand) &&
                        !/CPF|CNPJ|LOCAL|DATA|CABINE|ESTENDIDA|CHASSI|PLACA|ASSINADO|MENSAGENS/.test(cand) &&
                        /\s/.test(cand)) {
                        nome = cand.trim();
                        break;
                    }
                }
            }
            if (!nome) {
                for (let i = 0; i < linhasLimpa.length; i++) {
                    const u = U(i);
                    if (/\b(LTDA|S\.?A\.?|EIRELI|ME|EPP)\b/.test(u) && u.length > 8 && u.length < 80) {
                        nome = u.trim();
                        break;
                    }
                }
            }
            if (!nome) {
                const m = flat.match(/NOME\s+([A-ZÀ-Ú0-9\.\-&\s]{5,80}?)\s+(?:CPF|CNPJ|LOCAL|DATA)/);
                if (m) nome = m[1].trim();
            }
        }

        let cpfCnpj = "";
        {
            let m = flat.match(/(\d{2,3}\.\d{3}\.\d{3}\/\d{4}-\d{2})/);
            if (!m) m = flat.match(/(\d{3}\.\d{3}\.\d{3}-\d{2})/);
            if (m) cpfCnpj = m[1];
            if (!cpfCnpj) {
                m = flat.match(/\b(\d{14}|\d{11})\b/);
                if (m) cpfCnpj = m[1];
            }
        }

        let local = "", ufDetectada = "", data = "";
        {
            for (let i = 0; i < linhasLimpa.length; i++) {
                const u = U(i);
                const m = u.match(/([A-ZÀ-Ú][A-ZÀ-Ú\s]{3,60}?)\s+([A-Z]{2})\s+(\d{2}\/\d{2}\/\d{4})/);
                if (m) {
                    local = m[1].trim() + " - " + m[2];
                    ufDetectada = m[2];
                    data = m[3];
                    break;
                }
            }
            if (!local) {
                for (let i = 0; i < linhasLimpa.length; i++) {
                    const u = U(i);
                    const m = u.match(/^([A-ZÀ-Ú][A-ZÀ-Ú\s]{3,60}?)\s+(AC|AL|AM|AP|BA|CE|DF|ES|GO|MA|MG|MS|MT|PA|PB|PE|PI|PR|RJ|RN|RO|RR|RS|SC|SE|SP|TO)\s*$/);
                    if (m) {
                        local = m[1].trim() + " - " + m[2];
                        ufDetectada = m[2];
                        break;
                    }
                }
            }
            if (!data) {
                const m = flat.match(/\b(\d{2}\/\d{2}\/\d{4})\b/);
                if (m) data = m[1];
            }
            if (!ufDetectada) {
                const m = flat.match(/\b(AC|AL|AM|AP|BA|CE|DF|ES|GO|MA|MG|MS|MT|PA|PB|PE|PI|PR|RJ|RN|RO|RR|RS|SC|SE|SP|TO)\b/);
                if (m) ufDetectada = m[1];
            }
        }

        const uf = ufDetectada || "BA";

        return {
            renavam, placa, exercicio, anoFabricacao, anoModelo, numeroCRV,
            marcaModelo, especieTipo, chassi, cor, combustivel, potencia,
            pesoBruto, nome, cpfCnpj, local, data, uf,
            tipoVeiculo: "",
            apelido: "",
            numeroGO: "",
        };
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
            const textoAnalise = `${dados.especieTipo || ""} ${dados.marcaModelo || ""}`.toUpperCase();
            if (/COMBOIO/i.test(textoAnalise)) tipoSel.value = "Comboio";
            else if (/PRANCHA/i.test(textoAnalise)) tipoSel.value = "Prancha";
            else if (/TRATOR|CAVALO|TRACAO|TRAÇÃO/i.test(textoAnalise)) tipoSel.value = "Cavalo Mecânico";
            else if (/TRITREM/i.test(textoAnalise)) tipoSel.value = "Tritrem";
            else if (/BITREM/i.test(textoAnalise)) tipoSel.value = "Bitrem";
            else if (/RODOTREM/i.test(textoAnalise)) tipoSel.value = "Rodotrem";
            else if (/GRUA/i.test(textoAnalise)) tipoSel.value = "Grua";
            else if (/SEMIRREBOQUE|CARRETA/i.test(textoAnalise)) tipoSel.value = "Semirreboque";
            else if (/REBOQUE/i.test(textoAnalise)) tipoSel.value = "Reboque";
            else if (/ONIBUS|ÔNIBUS/i.test(textoAnalise)) tipoSel.value = "Ônibus";
            else if (/CAMINHONETE|AUTOMOVEL|UTILITARIO/i.test(textoAnalise)) tipoSel.value = "Frota Leve";
        }
        atualizarRotuloIdentificacao();
    }

    // =====================================================
    // IMPORTAÇÃO EM LOTE (MÚLTIPLOS PDFS)
    // =====================================================
    function montarMapaManutencao(frotasManutencao) {
        const mapa = new Map();
        const registrar = (placaBruta, tipoSugerido, itemManut) => {
            const placa = normalizarPlaca(placaBruta);
            if (!placa || placa.length < 7) return;
            if (!mapa.has(placa)) {
                const ident = tipoSugerido === "Cavalo Mecânico"
                    ? (itemManut.numero_frota || itemManut.frota || "")
                    : (itemManut.go || "");
                mapa.set(placa, {
                    placa,
                    tipoSugerido,
                    filial_id: itemManut.filial_id || 1,
                    ident
                });
            }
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
        if (typeof window.lerTextoPDF !== "function") {
            alert("Módulo leitor de PDF não encontrado.");
            return;
        }

        if (typeof Swal !== "undefined") {
            Swal.fire({
                title: `Analisando ${files.length} PDF(s)...`,
                text: 'Lendo placas e cruzando com a frota ativa.',
                allowOutsideClick: false,
                didOpen: () => Swal.showLoading(),
                background: "#1e293b",
                color: "#f8fafc"
            });
        }

        const mapaManut = montarMapaManutencao(listaManutencaoMemoria);
        const mapaDocs = new Map();
        listaVeiculosMemoria.forEach(d => {
            const p = normalizarPlaca(d.placa);
            if (p && !mapaDocs.has(p)) mapaDocs.set(p, d);
        });

        const resultados = [];
        const aceitosPorPlaca = new Map();

        for (const file of files) {
            try {
                const texto = await window.lerTextoPDF(file);
                const dados = extrairCamposCRLV(texto);
                const placa = normalizarPlaca(dados.placa);

                if (!placa || placa.length < 7) {
                    resultados.push({
                        file,
                        fileName: file.name,
                        placa: "-",
                        filial_id: null,
                        tipoVeiculo: "-",
                        exercicio: dados.exercicio || "-",
                        aceito: false,
                        badgeClass: "danger",
                        motivo: "Placa não identificada (PDF escaneado ou inválido)"
                    });
                    continue;
                }

                const infoManut = mapaManut.get(placa);
                if (!infoManut) {
                    resultados.push({
                        file,
                        fileName: file.name,
                        placa,
                        filial_id: null,
                        tipoVeiculo: "-",
                        exercicio: dados.exercicio || "-",
                        aceito: false,
                        badgeClass: "danger",
                        motivo: "Rejeitado: placa não cadastrada na frota ativa"
                    });
                    continue;
                }

                const docExistente = mapaDocs.get(placa);
                const exercicioNovo = parseInt(dados.exercicio, 10) || 0;
                const exercicioAtual = docExistente ? (parseInt(docExistente.exercicio, 10) || 0) : 0;

                let acao = "";
                let motivo = "";
                let aceito = false;
                let badgeClass = "ok";

                if (!docExistente) {
                    aceito = true;
                    acao = "novo";
                    motivo = "Aceito: novo cadastro de CRLV";
                } else if (!docExistente.pdf_url) {
                    aceito = true;
                    acao = "anexar_pdf";
                    motivo = "Aceito: anexar PDF pendente";
                } else if (exercicioNovo > exercicioAtual) {
                    aceito = true;
                    acao = "atualizar_ano";
                    motivo = `Aceito: exercício mais recente (${exercicioAtual || "-"} → ${exercicioNovo})`;
                } else {
                    aceito = false;
                    badgeClass = "warn";
                    motivo = `Rejeitado: já possui CRLV (${exercicioAtual || "-"} >= ${exercicioNovo || "-"})`;
                }

                const itemAnalisado = {
                    file,
                    fileName: file.name,
                    placa,
                    filial_id: docExistente ? docExistente.filial_id : infoManut.filial_id,
                    tipoVeiculo: (docExistente && docExistente.tipo_veiculo) ? docExistente.tipo_veiculo : infoManut.tipoSugerido,
                    ident: (docExistente && (docExistente.numero_go || docExistente.apelido)) ? (docExistente.numero_go || docExistente.apelido) : infoManut.ident,
                    exercicio: dados.exercicio || "-",
                    exercicioNum: exercicioNovo,
                    dadosExtraidos: dados,
                    docExistente,
                    aceito,
                    acao,
                    badgeClass,
                    motivo
                };

                if (aceito) {
                    if (aceitosPorPlaca.has(placa)) {
                        const anterior = aceitosPorPlaca.get(placa);
                        if (itemAnalisado.exercicioNum > anterior.exercicioNum) {
                            anterior.aceito = false;
                            anterior.badgeClass = "warn";
                            anterior.motivo = `Rejeitado: duplicado no lote (mantido exercício ${itemAnalisado.exercicio})`;
                            aceitosPorPlaca.set(placa, itemAnalisado);
                        } else {
                            itemAnalisado.aceito = false;
                            itemAnalisado.badgeClass = "warn";
                            itemAnalisado.motivo = `Rejeitado: duplicado no lote (mantido exercício ${anterior.exercicio})`;
                        }
                    } else {
                        aceitosPorPlaca.set(placa, itemAnalisado);
                    }
                }

                resultados.push(itemAnalisado);
            } catch (err) {
                console.error("Erro ao ler PDF no lote:", file.name, err);
                resultados.push({
                    file,
                    fileName: file.name,
                    placa: "-",
                    filial_id: null,
                    tipoVeiculo: "-",
                    exercicio: "-",
                    aceito: false,
                    badgeClass: "danger",
                    motivo: "Erro ao ler arquivo PDF"
                });
            }
        }

        if (typeof Swal !== "undefined") Swal.close();

        itensLoteAnalisados = resultados;
        renderizarPreviewLote(resultados);
    }

    function renderizarPreviewLote(resultados) {
        const resumo = document.getElementById("resumoLoteContainer");
        const tbody = document.getElementById("tbodyPreviewLoteCRLV");
        const elTotal = document.getElementById("loteTotalCount");
        const elAceitos = document.getElementById("loteAceitosCount");
        const elRejeitados = document.getElementById("loteRejeitadosCount");
        const btnConfirmar = document.getElementById("btnConfirmarLoteCRLV");

        if (!resumo || !tbody) return;

        const aceitos = resultados.filter(r => r.aceito);
        const rejeitados = resultados.filter(r => !r.aceito);

        if (elTotal) elTotal.textContent = resultados.length;
        if (elAceitos) elAceitos.textContent = aceitos.length;
        if (elRejeitados) elRejeitados.textContent = rejeitados.length;

        tbody.innerHTML = resultados.map(r => {
            const nomeFilial = r.filial_id ? (mapaFiliais[r.filial_id] || `Filial ${r.filial_id}`) : "-";
            const infoLocal = r.filial_id ? `<span class="badge-filial">${nomeFilial}</span> <span style="color:#94a3b8; font-size:0.8rem;">${r.tipoVeiculo}</span>` : "-";
            return `
                <tr>
                    <td style="max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${r.fileName}">
                        <i class="fas fa-file-pdf" style="color: #60a5fa; margin-right: 6px;"></i>${r.fileName}
                    </td>
                    <td><strong style="color: #fff;">${r.placa}</strong></td>
                    <td>${infoLocal}</td>
                    <td>${r.exercicio}</td>
                    <td><span class="badge-status ${r.badgeClass}">${r.motivo}</span></td>
                </tr>
            `;
        }).join("");

        resumo.style.display = "block";

        if (btnConfirmar) {
            if (aceitos.length > 0) {
                btnConfirmar.disabled = false;
                btnConfirmar.style.opacity = "1";
                btnConfirmar.style.cursor = "pointer";
                btnConfirmar.innerHTML = `<i class="fas fa-check"></i> Confirmar Importação (${aceitos.length})`;
            } else {
                btnConfirmar.disabled = true;
                btnConfirmar.style.opacity = "0.5";
                btnConfirmar.style.cursor = "not-allowed";
                btnConfirmar.innerHTML = `<i class="fas fa-check"></i> Confirmar Importação (0)`;
            }
        }
    }

    async function confirmarImportacaoLote() {
        const aceitos = itensLoteAnalisados.filter(r => r.aceito);
        if (aceitos.length === 0) return;

        const btnConfirmar = document.getElementById("btnConfirmarLoteCRLV");
        if (btnConfirmar) {
            btnConfirmar.disabled = true;
            btnConfirmar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Importando...';
        }

        if (typeof Swal !== "undefined") {
            Swal.fire({
                title: 'Importando Documentos...',
                text: `Processando ${aceitos.length} arquivo(s), aguarde.`,
                allowOutsideClick: false,
                didOpen: () => Swal.showLoading(),
                background: "#1e293b",
                color: "#f8fafc"
            });
        }

        let sucessoCount = 0;
        let erroCount = 0;

        for (const item of aceitos) {
            try {
                const antigo = item.docExistente;
                const tipoFinal = item.tipoVeiculo || "Cavalo Mecânico";
                const ehGO = tipoUsaGO(tipoFinal);

                const dadosFinal = {
                    ...item.dadosExtraidos,
                    placa: item.placa,
                    filial_id: parseInt(item.filial_id, 10),
                    tipoVeiculo: tipoFinal,
                    apelido: ehGO ? "" : (antigo ? (antigo.apelido || item.ident || "") : (item.ident || "")),
                    numeroGO: ehGO ? (antigo ? (antigo.numero_go || item.ident || "") : (item.ident || "")) : "",
                    atualizado_em: new Date().toISOString()
                };

                if (antigo && antigo.pdf_path && typeof db.deletePdfCRLV === "function") {
                    await db.deletePdfCRLV(antigo.pdf_path);
                }

                const uploadRes = await db.uploadPdfCRLV(item.file, item.placa);
                dadosFinal.pdf_url = uploadRes.url;
                dadosFinal.pdf_path = uploadRes.path;

                await db.upsertFrotaDocumento(dadosFinal);
                sucessoCount++;
            } catch (err) {
                console.error("Erro ao importar item do lote:", item.placa, err);
                erroCount++;
            }
        }

        window.fecharModalImportacaoLote();
        await carregarListaVeiculos();

        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: erroCount === 0 ? "success" : "warning",
                title: "Importação Concluída!",
                text: `${sucessoCount} documento(s) importado(s) com sucesso.${erroCount > 0 ? ` ${erroCount} falha(s).` : ""}`,
                background: "#1e293b",
                color: "#f8fafc"
            });
        } else {
            alert(`Importação concluída: ${sucessoCount} sucesso(s), ${erroCount} erro(s).`);
        }
    }

    // =====================================================
    // VENCIMENTO E STATUS
    // =====================================================
    function calcularVencimento(veiculo) {
        const uf = veiculo.uf || "BA";
        let chaveCalendario = uf;

        if (uf === "SP") {
            const tipoUpper = (veiculo.tipo_veiculo || veiculo.tipoVeiculo || "").toUpperCase();
            if (/(CAVALO|CARRETA|TRITREM|BITREM|RODOTREM|PRANCHA|COMBOIO|GRUA|REBOQUE|SEMIRREBOQUE|CAMINHÃO|TRATOR)/.test(tipoUpper)) {
                chaveCalendario = "SP_PESADO";
            } else {
                chaveCalendario = "SP_LEVE";
            }
        }

        const cal = window.CALENDARIOS ? (window.CALENDARIOS[chaveCalendario] || window.CALENDARIOS.PADRAO) : null;
        if (!cal) return null;

        const placaLimpa = (veiculo.placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (placaLimpa.length < 7) return null;
        
        const ultimoDigito = parseInt(placaLimpa[placaLimpa.length - 1], 10);
        if (isNaN(ultimoDigito) || !cal[ultimoDigito]) return null;

        const exercicio = parseInt(veiculo.exercicio, 10);
        if (!exercicio) return null;

        const regra = cal[ultimoDigito];
        return new Date(exercicio + 1, regra.mes - 1, regra.dia);
    }

    function calcularStatus(veiculo) {
        if (veiculo.ativo === false) {
            const ultDia = veiculo.ultimo_dia_trabalho ? ` (Últ. dia: ${formatarDataBR(veiculo.ultimo_dia_trabalho)})` : "";
            return { tipo: "inativo", texto: `Inativo${ultDia}` };
        }
        if (isCategoriaIsentaCRLV(veiculo.tipo_veiculo)) {
            return { tipo: "ok", texto: "Isento CRLV" };
        }
        const venc = calcularVencimento(veiculo);
        if (!venc) return { tipo: "warn", texto: "Sem Exercício" };
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        const diffDias = Math.ceil((venc - hoje) / (1000 * 60 * 60 * 24));
        if (diffDias < 0) return { tipo: "danger", texto: `Vencido (${Math.abs(diffDias)}d)` };
        if (diffDias <= 60) return { tipo: "warn", texto: `Vence em ${diffDias}d` };
        return { tipo: "ok", texto: "Em dia" };
    }

    // =====================================================
    // CRUZAMENTO COM FROTAS_MANUTENCAO (PENDÊNCIAS DE CRLV)
    // =====================================================
    function calcularPendenciasCRLV(frotasManutencao, docsExistentes) {
        const mapaDocsPorFilial = new Map();
        const mapaDocsGlobal = new Map();

        docsExistentes.filter(d => d.ativo !== false).forEach(d => {
            const p = normalizarPlaca(d.placa);
            if (!p) return;
            const fid = d.filial_id || 1;
            mapaDocsPorFilial.set(`${fid}_${p}`, d);
            if (!mapaDocsGlobal.has(p)) mapaDocsGlobal.set(p, d);
        });

        const pendencias = [];
        const placasProcessadas = new Set();

        const verificarPlaca = (placaBruta, tipoSugerido, itemManut) => {
            const placa = normalizarPlaca(placaBruta);
            if (!placa || placa.length < 7) return;

            const filialId = itemManut.filial_id || 1;
            const chave = `${filialId}_${placa}`;
            if (placasProcessadas.has(chave)) return;
            placasProcessadas.add(chave);

            const doc = mapaDocsPorFilial.get(chave) || mapaDocsGlobal.get(placa);
            const ident = tipoSugerido === "Cavalo Mecânico"
                ? (itemManut.numero_frota || itemManut.frota || "")
                : (itemManut.go || "");

            if (!doc) {
                pendencias.push({
                    placa,
                    tipoSugerido,
                    filial_id: filialId,
                    ident,
                    motivo: "Sem cadastro de CRLV",
                    tipoPendencia: "nao_cadastrado"
                });
            } else if (!doc.pdf_url && !isCategoriaIsentaCRLV(doc.tipo_veiculo)) {
                pendencias.push({
                    placa,
                    tipoSugerido: doc.tipo_veiculo || tipoSugerido,
                    filial_id: doc.filial_id || filialId,
                    ident: doc.numero_go || doc.apelido || ident,
                    motivo: "Cadastrado sem PDF anexo",
                    tipoPendencia: "sem_pdf"
                });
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

            const opcoesCategoria = CATEGORIAS_VEICULO.map(cat =>
                `<option value="${cat}" ${cat === p.tipoSugerido ? "selected" : ""}>${cat}</option>`
            ).join("");

            const identSafe = String(p.ident || "").replace(/"/g, "&quot;");

            const btnImportarOuAnexar = p.tipoPendencia === "nao_cadastrado"
                ? `<button class="btn-primary-blue" style="padding: 6px 10px; font-size: 0.78rem;" title="Abrir cadastro e importar CRLV" onclick="window.importarCrlvPendentePorIndice(${idx})">
                       <i class="fas fa-file-import"></i> Importar CRLV
                   </button>`
                : `<button class="btn-primary-blue" style="padding: 6px 10px; font-size: 0.78rem;" title="Anexar PDF do CRLV" onclick="window.solicitarAtualizacaoCRLV('${p.placa}', ${p.filial_id})">
                       <i class="fas fa-upload"></i> Anexar PDF
                   </button>`;

            return `
                <tr>
                    <td><span class="badge-filial">${nomeFilial}</span></td>
                    <td><strong style="color: #fff;">${p.placa}</strong></td>
                    <td>
                        <select id="pend_tipo_${idx}" class="pendencia-select">
                            ${opcoesCategoria}
                        </select>
                    </td>
                    <td>
                        <input type="text" id="pend_ident_${idx}" class="pendencia-input" value="${identSafe}" placeholder="Frota / GO / RMT" />
                    </td>
                    <td>${badgeMotivo}</td>
                    <td style="text-align: right; white-space: nowrap;">
                        <button class="btn-primary-green" style="padding: 6px 10px; font-size: 0.78rem; margin-right: 4px;" title="Salvar Categoria e Frota/GO/RMT (para Grua já conclui sem CRLV)" onclick="window.salvarPendenciaCRLV(${idx})">
                            <i class="fas fa-save"></i> Salvar
                        </button>
                        ${btnImportarOuAnexar}
                    </td>
                </tr>
            `;
        }).join("");
    }

    window.togglePainelPendencias = function() {
        const painel = document.getElementById("painelPendenciasCRLV");
        if (!painel) return;
        if (listaPendenciasMemoria.length === 0) return;
        painel.style.display = painel.style.display === "none" ? "block" : "none";
    };

    window.salvarPendenciaCRLV = async function(idx) {
        const p = listaPendenciasFiltradasMemoria[idx];
        if (!p) return;

        const tipoSelecionado = document.getElementById(`pend_tipo_${idx}`)?.value || p.tipoSugerido;
        const identInformada = (document.getElementById(`pend_ident_${idx}`)?.value || "").trim().toUpperCase();

        const ehGO = tipoUsaGO(tipoSelecionado);
        const existente = encontrarVeiculo(p.placa, p.filial_id);

        const payload = {
            ...(existente || {}),
            placa: p.placa,
            filial_id: parseInt(p.filial_id, 10),
            tipoVeiculo: tipoSelecionado,
            apelido: ehGO ? "" : identInformada,
            numeroGO: ehGO ? identInformada : "",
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
            if (typeof db === "undefined" || typeof db.upsertFrotaDocumento !== "function") {
                throw new Error("Função db.upsertFrotaDocumento indisponível.");
            }
            await db.upsertFrotaDocumento(payload);
            await carregarListaVeiculos();

            const msgExtra = isCategoriaIsentaCRLV(tipoSelecionado)
                ? "Grua confirmada e salva no menu (isenta de CRLV)."
                : "Categoria e Frota/GO/RMT salvos com sucesso.";

            if (typeof Swal !== "undefined") {
                Swal.fire({
                    icon: "success",
                    title: "Salvo!",
                    text: `${p.placa} — ${msgExtra}`,
                    timer: 2000,
                    showConfirmButton: false,
                    background: "#1e293b",
                    color: "#f8fafc"
                });
            }
        } catch (err) {
            console.error("Erro ao salvar pendência:", err);
            if (typeof Swal !== "undefined") {
                Swal.fire({
                    icon: "error",
                    title: "Erro ao Salvar",
                    text: err.message || String(err),
                    background: "#1e293b",
                    color: "#f8fafc"
                });
            } else {
                alert("Erro ao salvar: " + err.message);
            }
        }
    };

    window.importarCrlvPendentePorIndice = function(idx) {
        const p = listaPendenciasFiltradasMemoria[idx];
        if (!p) return;

        const tipoSelecionado = document.getElementById(`pend_tipo_${idx}`)?.value || p.tipoSugerido;
        const identInformada = (document.getElementById(`pend_ident_${idx}`)?.value || "").trim().toUpperCase();

        window.importarCrlvPendente(p.placa, tipoSelecionado, p.filial_id, identInformada);
    };

    window.importarCrlvPendente = function(placa, tipoSugerido, filialId, ident) {
        window.abrirModalCadastroVeiculo();

        const form = document.getElementById("formCRLVVeiculo");
        if (!form) return;

        if (form.elements["filial_id"] && filialId) form.elements["filial_id"].value = filialId;
        if (form.elements["tipoVeiculo"] && tipoSugerido) form.elements["tipoVeiculo"].value = tipoSugerido;
        if (form.elements["placa"]) form.elements["placa"].value = placa;
        if (form.elements["apelido"] && ident) form.elements["apelido"].value = ident;

        atualizarRotuloIdentificacao();

        const inputAutoFill = document.getElementById("inputAutoFillCRLV");
        if (inputAutoFill) inputAutoFill.click();
    };

    // =====================================================
    // SUBMISSÃO DO FORMULÁRIO, EDIÇÃO RÁPIDA E TRANSFERÊNCIA
    // =====================================================
    async function submeterFormularioCRLV(e) {
        e.preventDefault();
        const form = document.getElementById("formCRLVVeiculo");
        const dados = {};
        Array.from(form.elements).forEach(el => {
            if (el.name) dados[el.name] = el.value.trim();
        });

        if (!dados.filial_id) { alert("Atenção: Selecione a Filial de lotação do veículo."); return; }
        if (!dados.placa) { alert("Atenção: A placa é obrigatória."); return; }
        if (!dados.tipoVeiculo) { alert("Atenção: Selecione o tipo de veículo."); return; }

        if (tipoUsaGO(dados.tipoVeiculo)) {
            dados.numeroGO = dados.apelido || "";
            dados.apelido = "";
            if (!dados.numeroGO) {
                alert(`Informe o Número do GO / RMT para o tipo "${dados.tipoVeiculo}".`);
                return;
            }
        } else {
            dados.numeroGO = "";
        }

        dados.placa = dados.placa.toUpperCase().replace(/[^A-Z0-9]/g, "");
        dados.filial_id = parseInt(dados.filial_id, 10);
        dados.atualizado_em = new Date().toISOString();

        const btnSalvar = document.querySelector("#modalCadastroVeiculo .btn-primary-green");
        if(btnSalvar) { btnSalvar.disabled = true; btnSalvar.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...'; }

        if (pdfBlobPendente) {
            try {
                if (typeof db.uploadPdfCRLV !== "function") throw new Error("db.uploadPdfCRLV não existe.");
                const resultado = await db.uploadPdfCRLV(pdfBlobPendente, dados.placa);
                dados.pdf_url = resultado.url;
                dados.pdf_path = resultado.path;
            } catch (err) {
                console.error("Falha ao subir PDF:", err);
                alert("Atenção: não foi possível salvar o PDF no Storage. O cadastro continuará, mas sem PDF anexo.\n\nMotivo: " + err.message);
            }
        }

        let salvou = false;
        let mensagemErro = "";

        if (typeof db !== "undefined" && typeof db.upsertFrotaDocumento === "function") {
            try {
                await db.upsertFrotaDocumento(dados);
                salvou = true;
            } catch (errDb) {
                console.error("Falha ao salvar no Supabase:", errDb);
                mensagemErro = errDb.message || JSON.stringify(errDb);
            }
        } else {
            mensagemErro = "Erro de conexão com o banco.";
        }

        window.fecharModalCadastroVeiculo();
        await carregarListaVeiculos();

        if (salvou) {
            if (typeof Swal !== "undefined") {
                Swal.fire({ icon: "success", title: "Veículo Cadastrado!", text: `A placa ${dados.placa} foi salva.`, timer: 2000, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
            } else {
                alert(`Veículo ${dados.placa} salvo com sucesso!`);
            }
        } else {
            if (typeof Swal !== "undefined") {
                Swal.fire({ icon: "error", title: "Erro ao salvar", html: `<code style="color:#f87171;">${mensagemErro}</code>`, background: "#1e293b", color: "#f8fafc" });
            } else {
                alert(`Erro ao salvar no banco:\n${mensagemErro}`);
            }
        }

        if(btnSalvar) { btnSalvar.disabled = false; btnSalvar.innerHTML = '<i class="fas fa-save"></i> Salvar Veículo'; }
    }

    window.editarApelidoVeiculo = async function(placa, filialId) {
        const v = encontrarVeiculo(placa, filialId);
        if (!v) return;

        const valorAtual = v.numero_go || v.apelido || "";
        const opcoesCategoriaHtml = CATEGORIAS_VEICULO.map(cat =>
            `<option value="${cat}" ${cat === v.tipo_veiculo ? "selected" : ""} style="background-color:#0f172a; color:#f8fafc;">${cat}</option>`
        ).join("");

        const { value: formValues } = await Swal.fire({
            title: '<span style="color:#f8fafc; font-size:1.3rem;">Editar Categoria e Frota / GO / RMT</span>',
            html: `
                <div style="text-align:left; margin-top:10px;">
                    <div style="background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px 14px; margin-bottom:16px;">
                        <div style="font-size:0.85rem; color:#94a3b8;">
                            Placa: <strong style="color:#ffffff; font-size:0.95rem;">${v.placa}</strong>
                        </div>
                    </div>

                    <label for="swalEditCategoria" style="display:block; color:#cbd5e1; font-size:0.85rem; font-weight:600; margin-bottom:6px;">
                        Categoria do Veículo
                    </label>
                    <select id="swalEditCategoria" style="width:100%; padding:10px 12px; background-color:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; font-size:0.95rem; margin-bottom:14px; outline:none;">
                        ${opcoesCategoriaHtml}
                    </select>

                    <label for="swalEditIdent" style="display:block; color:#cbd5e1; font-size:0.85rem; font-weight:600; margin-bottom:6px;">
                        Frota / GO / RMT
                    </label>
                    <input type="text" id="swalEditIdent" value="${String(valorAtual).replace(/"/g, "&quot;")}" placeholder="Ex: Frota 105, GO-01, RMT-02" style="width:100%; padding:10px 12px; background-color:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; font-size:0.95rem; text-transform:uppercase; box-sizing:border-box;" />
                </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'Salvar',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#22c55e',
            cancelButtonColor: '#475569',
            background: "#1e293b",
            color: "#f8fafc",
            focusConfirm: false,
            preConfirm: () => {
                const novaCategoria = document.getElementById('swalEditCategoria')?.value;
                const novaIdent = (document.getElementById('swalEditIdent')?.value || "").trim().toUpperCase();
                if (!novaCategoria) {
                    Swal.showValidationMessage('Selecione a categoria do veículo.');
                    return false;
                }
                return { novaCategoria, novaIdent };
            }
        });

        if (!formValues) return;

        const ehGO = tipoUsaGO(formValues.novaCategoria);
        try {
            const payload = {
                ...v,
                tipoVeiculo: formValues.novaCategoria,
                anoFabricacao: v.ano_fabricacao,
                anoModelo: v.ano_modelo,
                numeroCRV: v.numero_crv,
                marcaModelo: v.marca_modelo,
                especieTipo: v.especie_tipo,
                pesoBruto: v.peso_bruto,
                cpfCnpj: v.cpf_cnpj,
                proprietario_nome: v.proprietario_nome,
                nome: v.proprietario_nome,
                local: v.local_registro || v.municipio_registro,
                data: v.data_emissao,
                apelido: ehGO ? "" : formValues.novaIdent,
                numeroGO: ehGO ? formValues.novaIdent : "",
                atualizado_em: new Date().toISOString()
            };

            await db.upsertFrotaDocumento(payload);
            await carregarListaVeiculos();
            
            Swal.fire({
                icon: 'success',
                title: 'Atualizado!',
                text: `Categoria e Frota/GO/RMT alterados com sucesso.`,
                timer: 1500,
                showConfirmButton: false,
                background: "#1e293b",
                color: "#f8fafc"
            });
        } catch (err) {
            console.error("Erro ao atualizar veículo:", err);
            Swal.fire({
                icon: 'error',
                title: 'Erro',
                text: 'Não foi possível atualizar: ' + err.message,
                background: "#1e293b",
                color: "#f8fafc"
            });
        }
    };

    window.transferirFilialVeiculo = async function(placa, filialId) {
        const v = encontrarVeiculo(placa, filialId);
        if (!v) return;

        if (Object.keys(mapaFiliais).length <= 1) {
            try {
                let filiais = [];
                if (typeof db.getTodasFiliaisAdmin === "function") {
                    filiais = await db.getTodasFiliaisAdmin();
                } else if (typeof db.getFiliais === "function") {
                    filiais = await db.getFiliais();
                }
                filiais.forEach(f => { mapaFiliais[f.id] = f.nome; });
            } catch (e) {
                console.error("Erro ao buscar filiais para transferência:", e);
            }
        }

        const opcoesFiliais = Object.entries(mapaFiliais).filter(
            ([id]) => String(id) !== String(v.filial_id)
        );

        if (opcoesFiliais.length === 0) {
            Swal.fire({
                icon: 'info',
                title: 'Sem filiais disponíveis',
                text: 'Não há outra filial cadastrada para realizar a transferência.',
                background: "#1e293b",
                color: "#f8fafc"
            });
            return;
        }

        const filialAtualNome = mapaFiliais[v.filial_id] || `Filial ${v.filial_id}`;
        const optionsHtml = opcoesFiliais
            .map(([id, nome]) => `<option value="${id}" style="background-color:#0f172a; color:#f8fafc;">${nome}</option>`)
            .join("");

        const { value: novaFilialIdStr } = await Swal.fire({
            title: '<span style="color:#f8fafc; font-size:1.3rem;">Transferir Veículo de Filial</span>',
            html: `
                <div style="text-align:left; margin-top:10px;">
                    <div style="background:#0f172a; border:1px solid #334155; border-radius:8px; padding:12px 15px; margin-bottom:16px;">
                        <div style="font-size:0.85rem; color:#94a3b8; margin-bottom:4px;">
                            Placa: <strong style="color:#ffffff; font-size:0.95rem;">${v.placa}</strong>
                        </div>
                        <div style="font-size:0.85rem; color:#94a3b8;">
                            Filial atual: <strong style="color:#60a5fa;">${filialAtualNome}</strong>
                        </div>
                    </div>

                    <label for="swalSelectFilialDestino" style="display:block; color:#cbd5e1; font-size:0.85rem; font-weight:600; margin-bottom:6px;">
                        Filial de Destino
                    </label>
                    <select id="swalSelectFilialDestino" class="dark-select" style="width:100%; padding:10px 12px; background-color:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; font-size:0.95rem; outline:none;">
                        <option value="" style="background-color:#0f172a; color:#94a3b8;">Selecione a filial de destino...</option>
                        ${optionsHtml}
                    </select>
                </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'Transferir',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#3b82f6',
            cancelButtonColor: '#475569',
            background: "#1e293b",
            color: "#f8fafc",
            focusConfirm: false,
            preConfirm: () => {
                const val = document.getElementById('swalSelectFilialDestino')?.value;
                if (!val) {
                    Swal.showValidationMessage('Selecione a filial de destino.');
                    return false;
                }
                return val;
            }
        });

        if (!novaFilialIdStr) return;

        const novaFilialId = parseInt(novaFilialIdStr, 10);
        const novaFilialNome = mapaFiliais[novaFilialId] || `Filial ${novaFilialId}`;

        try {
            const agora = new Date().toISOString();
            const sb = getSupabaseClient();

            if (sb && v.id) {
                const { error } = await sb
                    .from("frotas_documentos")
                    .update({ filial_id: novaFilialId, atualizado_em: agora })
                    .eq("id", v.id);
                if (error) throw error;
            } else if (sb) {
                const { error } = await sb
                    .from("frotas_documentos")
                    .update({ filial_id: novaFilialId, atualizado_em: agora })
                    .eq("placa", v.placa)
                    .eq("filial_id", v.filial_id);
                if (error) throw error;
            } else {
                const payload = {
                    ...v,
                    filial_id: novaFilialId,
                    tipoVeiculo: v.tipo_veiculo,
                    anoFabricacao: v.ano_fabricacao,
                    anoModelo: v.ano_modelo,
                    numeroCRV: v.numero_crv,
                    marcaModelo: v.marca_modelo,
                    especieTipo: v.especie_tipo,
                    pesoBruto: v.peso_bruto,
                    cpfCnpj: v.cpf_cnpj,
                    proprietario_nome: v.proprietario_nome,
                    nome: v.proprietario_nome,
                    local: v.local_registro || v.municipio_registro,
                    data: v.data_emissao,
                    apelido: v.apelido || "",
                    numeroGO: v.numero_go || "",
                    atualizado_em: agora
                };
                await db.upsertFrotaDocumento(payload);
            }

            await registrarHistoricoVeiculo(v, "TRANSFERENCIA_FILIAL", {
                filial_id: novaFilialId,
                motivo: `Transferido de "${filialAtualNome}" para "${novaFilialNome}"`
            });

            await carregarListaVeiculos();

            Swal.fire({
                icon: 'success',
                title: 'Veículo Transferido!',
                text: `Placa ${v.placa} transferida para ${novaFilialNome}.`,
                timer: 2000,
                showConfirmButton: false,
                background: "#1e293b",
                color: "#f8fafc"
            });
        } catch (err) {
            console.error("Erro ao transferir veículo de filial:", err);
            Swal.fire({
                icon: 'error',
                title: 'Erro na Transferência',
                text: 'Não foi possível transferir o veículo: ' + (err.message || err),
                background: "#1e293b",
                color: "#f8fafc"
            });
        }
    };

    // =====================================================
    // CARREGAMENTO E RENDERIZAÇÃO DA TABELA AGRUPADA E KPIS
    // =====================================================
    async function carregarListaVeiculos() {
        let lista = [];
        let frotasManutencao = [];

        if (typeof db !== "undefined") {
            try {
                const [docs, manut] = await Promise.all([
                    typeof db.getFrotasDocumentos === "function" ? db.getFrotasDocumentos() : Promise.resolve([]),
                    typeof db.getFrotasManutencaoAtivas === "function" ? db.getFrotasManutencaoAtivas() : Promise.resolve([])
                ]);
                lista = docs || [];
                frotasManutencao = manut || [];
            } catch (e) {
                console.error("Erro ao ler do Supabase:", e);
                lista = [];
                frotasManutencao = [];
            }
        }

        listaVeiculosMemoria = lista;
        listaManutencaoMemoria = frotasManutencao;
        listaPendenciasMemoria = calcularPendenciasCRLV(listaManutencaoMemoria, listaVeiculosMemoria);

        atualizarKPIs(listaVeiculosMemoria);
        window.aplicarFiltrosTabelaCRLV();
    }

    function atualizarKPIs(lista) {
        const listaAtiva = lista.filter(v => v.ativo !== false);

        let total = listaAtiva.length;
        let emDia = 0;
        let vencendo = 0;
        let vencidos = 0;

        let countCavalo = 0;
        let countCarreta = 0;
        let countGrua = 0;
        let countFrotaLeve = 0;
        let countOutros = 0;

        listaAtiva.forEach(v => {
            const st = calcularStatus(v);
            if (st.tipo === "ok") emDia++;
            else if (st.tipo === "warn") vencendo++;
            else if (st.tipo === "danger") vencidos++;
            
            const tipo = (v.tipo_veiculo || "").toUpperCase();
            if (tipo === "CAVALO MECÂNICO" || tipo === "CAVALO MECANICO" || tipo === "CAVALO") {
                countCavalo++;
            } else if (tipo === "SEMIRREBOQUE" || tipo === "CARRETA") {
                countCarreta++;
            } else if (tipo === "GRUA") {
                countGrua++;
            } else if (tipo === "FROTA LEVE") {
                countFrotaLeve++;
            } else {
                countOutros++;
            }
        });

        const elCavalo = document.getElementById("kpiCavalo");
        const elCarreta = document.getElementById("kpiCarreta");
        const elGrua = document.getElementById("kpiGrua");
        const elFrotaLeve = document.getElementById("kpiFrotaLeve");
        const elOutros = document.getElementById("kpiOutros");

        if (elCavalo) elCavalo.textContent = countCavalo;
        if (elCarreta) elCarreta.textContent = countCarreta;
        if (elGrua) elGrua.textContent = countGrua;
        if (elFrotaLeve) elFrotaLeve.textContent = countFrotaLeve;
        if (elOutros) elOutros.textContent = countOutros;

        const elTot = document.getElementById("kpiTotalFrotas");
        const elOk = document.getElementById("kpiEmDia");
        const elWarn = document.getElementById("kpiVencendo");
        const elDan = document.getElementById("kpiVencidos");

        if (elTot) elTot.textContent = total;
        if (elOk) elOk.textContent = emDia;
        if (elWarn) elWarn.textContent = vencendo;
        if (elDan) elDan.textContent = vencidos;
    }

    window.aplicarFiltrosTabelaCRLV = function() {
        const isGlobal = isUsuarioGlobal();

        const filtroFilialEl = document.getElementById("filtroFilialTabela");
        let filtroFilial = "TODAS";
        if (isGlobal && filtroFilialEl) {
            filtroFilial = filtroFilialEl.value || "TODAS";
        } else if (window.currentUser && window.currentUser.filial_id) {
            filtroFilial = String(window.currentUser.filial_id);
        }

        const filtroStatus = document.getElementById("filtroStatusTabela")?.value || "TODOS";
        const termoBusca = (document.getElementById("buscaTabelaCRLV")?.value || "").toLowerCase().trim();

        let filtrados = listaVeiculosMemoria.filter(v => {
            if (filtroFilial !== "TODAS" && String(v.filial_id) !== String(filtroFilial)) return false;

            const isInativo = v.ativo === false;
            if (filtroStatus === "inativo") {
                if (!isInativo) return false;
            } else {
                if (isInativo) return false;
                const st = calcularStatus(v);
                if (filtroStatus !== "TODOS" && st.tipo !== filtroStatus) return false;
            }

            if (termoBusca) {
                const buscaTexto = `${v.placa || ""} ${v.marca_modelo || ""} ${v.apelido || ""} ${v.numero_go || ""} ${v.chassi || ""} ${v.motivo_inativacao || ""}`.toLowerCase();
                if (!buscaTexto.includes(termoBusca)) return false;
            }
            return true;
        });

        let pendenciasFiltradas = listaPendenciasMemoria.filter(p => {
            if (filtroFilial !== "TODAS" && String(p.filial_id) !== String(filtroFilial)) return false;
            if (termoBusca) {
                const buscaTexto = `${p.placa || ""} ${p.tipoSugerido || ""} ${p.ident || ""} ${p.motivo || ""}`.toLowerCase();
                if (!buscaTexto.includes(termoBusca)) return false;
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

        const grupos = {};
        lista.forEach(v => {
            const tipo = v.tipo_veiculo || "Sem Categoria";
            if (!grupos[tipo]) grupos[tipo] = [];
            grupos[tipo].push(v);
        });

        const categorias = Object.keys(grupos).sort();

        categorias.forEach(categoria => {
            const veiculos = grupos[categoria];
            
            veiculos.sort((a, b) => {
                const da = calcularVencimento(a);
                const db = calcularVencimento(b);
                if (!da) return 1;
                if (!db) return -1;
                return da - db;
            });

            let linhasHtml = "";
            veiculos.forEach(v => {
                const venc = calcularVencimento(v);
                const status = calcularStatus(v);
                const isInativo = v.ativo === false;
                const nomeFilial = mapaFiliais[v.filial_id] || (v.filiais ? v.filiais.nome : "Filial Padrão");
                
                let ident = "-";
                if (tipoUsaGO(categoria) && v.numero_go) {
                    ident = `<strong style="color:var(--ccol-blue-bright);">GO/RMT:</strong> ${v.numero_go}`;
                } else if (v.apelido) {
                    ident = `<span style="font-style: italic; color: #cbd5e1;">${v.apelido}</span>`;
                } else if (v.numero_go) {
                    ident = `<strong style="color:var(--ccol-blue-bright);">GO/RMT:</strong> ${v.numero_go}`;
                }

                const temPdf = !!v.pdf_url;
                const btnPdfClass = temPdf ? 'btn-pdf' : '';
                const btnPdfStyle = temPdf ? '' : 'opacity: 0.3; cursor: not-allowed;';
                const acaoPdf = temPdf ? `window.visualizarPdfDocumento('${v.placa}', ${v.filial_id})` : `alert('Sem PDF anexado. Clique no botão de upload (setinha) para anexar.')`;

                const badgeHtml = isInativo
                    ? `<span class="badge-status" style="background: rgba(148, 163, 184, 0.15); color: #cbd5e1; border: 1px solid rgba(148, 163, 184, 0.35);"><i class="fas fa-ban"></i> ${status.texto}</span>`
                    : `<span class="badge-status ${status.tipo}">${status.texto}</span>`;

                const btnInativarOuReativar = isInativo
                    ? `<button class="tabela-acoes-btn" style="color: #4ade80; border-color: rgba(34, 197, 94, 0.35);" title="Reativar Veículo" onclick="window.reativarVeiculoCRLV('${v.placa}', ${v.filial_id})">
                           <i class="fas fa-undo"></i>
                       </button>`
                    : `<button class="tabela-acoes-btn btn-trash" title="Inativar Veículo" onclick="window.excluirVeiculoCRLV('${v.placa}', ${v.filial_id})">
                           <i class="fas fa-ban"></i>
                       </button>`;

                linhasHtml += `
                    <tr style="${isInativo ? 'opacity: 0.8;' : ''}">
                        <td><span class="badge-filial">${nomeFilial}</span></td>
                        <td><strong style="color:#fff; font-size: 0.95rem;">${v.placa}</strong></td>
                        <td>${ident}</td>
                        <td>${v.marca_modelo || "-"}</td>
                        <td>${v.exercicio || "-"}</td>
                        <td>${window.formatarData(venc)}</td>
                        <td>${badgeHtml}</td>
                        <td>
                            <button class="tabela-acoes-btn btn-edit" title="Editar Categoria / Frota / GO / RMT" onclick="window.editarApelidoVeiculo('${v.placa}', ${v.filial_id})">
                                <i class="fas fa-edit"></i>
                            </button>
                            <button class="tabela-acoes-btn" style="color: #c084fc; border-color: rgba(192, 132, 252, 0.3);" title="Transferir para outra Filial" onclick="window.transferirFilialVeiculo('${v.placa}', ${v.filial_id})">
                                <i class="fas fa-exchange-alt"></i>
                            </button>
                            <button class="tabela-acoes-btn" title="Ver Detalhes" onclick="window.abrirModalDadosCRLV('${v.placa}', ${v.filial_id})">
                                <i class="fas fa-eye"></i>
                            </button>
                            <button class="tabela-acoes-btn ${btnPdfClass}" style="${btnPdfStyle}" title="Visualizar PDF" onclick="${acaoPdf}">
                                <i class="fas fa-file-pdf"></i>
                            </button>
                            <button class="tabela-acoes-btn btn-upload" title="Anexar / Atualizar Documento" onclick="window.solicitarAtualizacaoCRLV('${v.placa}', ${v.filial_id})">
                                <i class="fas fa-upload"></i>
                            </button>
                            ${btnInativarOuReativar}
                        </td>
                    </tr>
                `;
            });

            const divGrupo = document.createElement("div");
            divGrupo.style.marginBottom = "25px";
            divGrupo.innerHTML = `
                <div class="categoria-header">
                    <i class="fas fa-layer-group" style="color: var(--ccol-blue-bright);"></i>
                    ${categoria.toUpperCase()} 
                    <span style="background: rgba(255,255,255,0.1); padding: 2px 8px; border-radius: 12px; font-size: 0.8rem; margin-left: auto;">${veiculos.length} Veículo(s)</span>
                </div>
                <div class="table-responsive" style="overflow-x: auto;">
                    <table class="data-table-modern categoria-table" style="width: 100%; border-collapse: collapse; min-width: 900px;">
                        <thead>
                            <tr>
                                <th>Filial</th>
                                <th>Placa</th>
                                <th>Frota / GO / RMT</th>
                                <th>Marca / Modelo</th>
                                <th>Exercício</th>
                                <th>Válido até</th>
                                <th>Status</th>
                                <th>Ações</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${linhasHtml}
                        </tbody>
                    </table>
                </div>
            `;
            container.appendChild(divGrupo);
        });
    }

    // =====================================================
    // AÇÕES DA TABELA E MODAIS
    // =====================================================
    window.abrirModalDadosCRLV = function(placa, filialId) {
        const v = encontrarVeiculo(placa, filialId);
        if (!v) return;

        const modal = document.getElementById("modalDados");
        const titulo = document.getElementById("modalDadosTitulo");
        const tbody = document.getElementById("modalDadosTbody");
        if (!modal || !tbody) return;

        const nomeFilial = mapaFiliais[v.filial_id] || (v.filiais ? v.filiais.nome : "Matriz");
        titulo.innerHTML = `<i class="fas fa-truck"></i> Veículo ${v.placa} — ${v.marca_modelo || ""}`;
        
        const tipoV = v.tipo_veiculo;
        const campos = [
            ["Situação", v.ativo === false ? "INATIVO" : "ATIVO"],
            ["Filial / Unidade", nomeFilial],
            ["Tipo de Veículo", tipoV],
            ["Frota / GO / RMT", v.numero_go || v.apelido],
            ["Placa", v.placa],
            ["Renavam", v.renavam],
            ["Exercício", v.exercicio],
            ["Ano Fab. / Modelo", `${v.ano_fabricacao || "-"} / ${v.ano_modelo || "-"}`],
            ["Nº CRV", v.numero_crv],
            ["Marca / Modelo", v.marca_modelo],
            ["Espécie / Tipo", v.especie_tipo],
            ["Chassi", v.chassi],
            ["Cor Predominante", v.cor],
            ["Combustível", v.combustivel],
            ["Potência / Cilindrada", v.potencia],
            ["Peso Bruto Total (PBT)", v.peso_bruto],
            ["Proprietário", v.proprietario_nome],
            ["CPF / CNPJ", v.cpf_cnpj],
            ["Município de Registro", v.local_registro || v.municipio_registro],
            ["UF de Registro", v.uf],
            ["Data de Emissão", v.data_emissao],
            ["Válido até", window.formatarData(calcularVencimento(v))],
            ["Status do Documento", calcularStatus(v).texto]
        ];

        if (v.ativo === false) {
            campos.push(["Último Dia de Trabalho", formatarDataBR(v.ultimo_dia_trabalho)]);
            campos.push(["Motivo da Inativação", v.motivo_inativacao || "-"]);
            campos.push(["Inativado por", v.inativado_por || "-"]);
            campos.push(["Data da Inativação", v.inativado_em ? formatarDataBR(v.inativado_em) : "-"]);
        }

        tbody.innerHTML = campos.map(([label, val]) => `
            <tr>
                <td style="color: var(--text-secondary); font-weight: 600; width: 40%; border-bottom: 1px solid var(--border-dim); padding: 12px;">${label}</td>
                <td style="color: #fff; font-weight: 500; border-bottom: 1px solid var(--border-dim); padding: 12px;">${val || "-"}</td>
            </tr>
        `).join("");

        modal.style.display = "flex";
    };

    window.visualizarPdfDocumento = function(placa, filialId) {
        const v = encontrarVeiculo(placa, filialId);
        if (!v) { alert("Veículo não encontrado."); return; }

        if (!v.pdf_url) {
            alert("Este veículo ainda não possui PDF anexado.");
            return;
        }

        window.open(v.pdf_url, "_blank");
    };

    window.solicitarAtualizacaoCRLV = function(placa, filialId) {
        placaEmAtualizacao = placa;
        filialEmAtualizacao = filialId;
        novoPDFEmAtualizacao = null;
        novosDadosEmAtualizacao = null;
        document.getElementById("inputAtualizarArquivoCRLV").click();
    };

    async function confirmarAtualizacaoCRLV() {
        if (!placaEmAtualizacao || !novosDadosEmAtualizacao) return;

        const antigo = encontrarVeiculo(placaEmAtualizacao, filialEmAtualizacao);
        if (!antigo) {
            alert("Documento não encontrado.");
            document.getElementById("modalAtualizar").style.display = "none";
            return;
        }

        const dadosFinal = {
            ...novosDadosEmAtualizacao,
            placa: placaEmAtualizacao,
            tipoVeiculo: antigo.tipo_veiculo || novosDadosEmAtualizacao.tipoVeiculo || "",
            apelido: antigo.apelido || novosDadosEmAtualizacao.apelido || "",
            numeroGO: antigo.numero_go || novosDadosEmAtualizacao.numeroGO || "",
            filial_id: antigo.filial_id,
            atualizado_em: new Date().toISOString(),
            pdf_url: antigo.pdf_url || null,
            pdf_path: antigo.pdf_path || null
        };

        if (novoPDFEmAtualizacao) {
            try {
                if (antigo.pdf_path && typeof db.deletePdfCRLV === "function") {
                    await db.deletePdfCRLV(antigo.pdf_path);
                }
                const resultado = await db.uploadPdfCRLV(novoPDFEmAtualizacao, placaEmAtualizacao);
                dadosFinal.pdf_url = resultado.url;
                dadosFinal.pdf_path = resultado.path;
            } catch (err) {
                console.error("Erro ao subir novo PDF:", err);
                alert("Dados atualizados, mas houve erro ao salvar o novo PDF: " + err.message);
            }
        }

        let salvou = false;
        let erroMsg = "";
        if (typeof db !== "undefined" && typeof db.upsertFrotaDocumento === "function") {
            try {
                await db.upsertFrotaDocumento(dadosFinal);
                salvou = true;
            } catch (e) {
                console.error(e);
                erroMsg = e.message;
            }
        } else {
            erroMsg = "db.upsertFrotaDocumento não existe.";
        }

        placaEmAtualizacao = null;
        filialEmAtualizacao = null;
        novoPDFEmAtualizacao = null;
        novosDadosEmAtualizacao = null;
        document.getElementById("modalAtualizar").style.display = "none";
        await carregarListaVeiculos();

        if (typeof Swal !== "undefined") {
            Swal.fire({ icon: salvou ? "success" : "error", title: salvou ? "Atualizado!" : "Erro ao atualizar", text: salvou ? "Documento anexado/atualizado com sucesso." : `Erro: ${erroMsg}`, timer: 2200, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
        }
    }

    // =====================================================
    // INATIVAÇÃO LÓGICA (SOFT DELETE) E REATIVAÇÃO
    // =====================================================
    window.excluirVeiculoCRLV = async function(placa, filialId) {
        const v = encontrarVeiculo(placa, filialId);
        if (!v) {
            alert("Veículo não encontrado na lista atual.");
            return;
        }

        const nomeFilial = mapaFiliais[v.filial_id] || `Filial ID ${v.filial_id}`;
        const hojeISO = new Date().toISOString().split("T")[0];

        const { value: formValues } = await Swal.fire({
            title: '<span style="color:#f8fafc; font-size:1.3rem;">Inativar Veículo</span>',
            html: `
                <div style="text-align:left; margin-top:10px;">
                    <div style="background:#0f172a; border:1px solid #334155; border-radius:8px; padding:12px 15px; margin-bottom:16px;">
                        <div style="font-size:0.85rem; color:#94a3b8; margin-bottom:4px;">
                            Placa: <strong style="color:#ffffff; font-size:0.95rem;">${v.placa}</strong>
                        </div>
                        <div style="font-size:0.85rem; color:#94a3b8;">
                            Filial: <strong style="color:#60a5fa;">${nomeFilial}</strong>
                        </div>
                        <div style="font-size:0.8rem; color:#fbbf24; margin-top:8px;">
                            <i class="fas fa-shield-alt"></i> O registro e o PDF serão mantidos no histórico para rastreabilidade.
                        </div>
                    </div>

                    <label for="swalUltimoDiaTrabalho" style="display:block; color:#cbd5e1; font-size:0.85rem; font-weight:600; margin-bottom:6px;">
                        Último Dia de Trabalho <span style="color:#ef4444;">*</span>
                    </label>
                    <input type="date" id="swalUltimoDiaTrabalho" value="${hojeISO}" style="width:100%; padding:10px 12px; background-color:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; font-size:0.95rem; margin-bottom:14px; box-sizing:border-box;" />

                    <label for="swalMotivoInativacao" style="display:block; color:#cbd5e1; font-size:0.85rem; font-weight:600; margin-bottom:6px;">
                        Motivo da Inativação <span style="color:#ef4444;">*</span>
                    </label>
                    <input type="text" id="swalMotivoInativacao" placeholder="Ex: Venda, Fim de contrato, Sinistro, Baixa..." style="width:100%; padding:10px 12px; background-color:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; font-size:0.95rem; box-sizing:border-box;" />
                </div>
            `,
            showCancelButton: true,
            confirmButtonText: 'Confirmar Inativação',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#475569',
            background: "#1e293b",
            color: "#f8fafc",
            focusConfirm: false,
            preConfirm: () => {
                const ultimoDia = document.getElementById('swalUltimoDiaTrabalho')?.value;
                const motivo = document.getElementById('swalMotivoInativacao')?.value.trim();
                if (!ultimoDia) {
                    Swal.showValidationMessage('Informe o último dia de trabalho do veículo.');
                    return false;
                }
                if (!motivo) {
                    Swal.showValidationMessage('Informe o motivo da inativação.');
                    return false;
                }
                return { ultimoDia, motivo };
            }
        });

        if (!formValues) return;

        try {
            const sb = getSupabaseClient();
            if (!sb) throw new Error("Conexão com Supabase indisponível.");

            const agora = new Date().toISOString();
            const usuario = getUsuarioAtualNome();
            const updatePayload = {
                ativo: false,
                ultimo_dia_trabalho: formValues.ultimoDia,
                motivo_inativacao: formValues.motivo,
                inativado_em: agora,
                inativado_por: usuario,
                atualizado_em: agora
            };

            let query = sb.from("frotas_documentos").update(updatePayload);
            query = v.id ? query.eq("id", v.id) : query.eq("placa", v.placa).eq("filial_id", v.filial_id);

            const { error } = await query;
            if (error) throw error;

            await registrarHistoricoVeiculo(v, "INATIVACAO", {
                ultimo_dia_trabalho: formValues.ultimoDia,
                motivo: formValues.motivo
            });

            await carregarListaVeiculos();

            Swal.fire({
                icon: 'success',
                title: 'Veículo Inativado!',
                text: `Placa ${v.placa} inativada com último dia em ${formatarDataBR(formValues.ultimoDia)}.`,
                timer: 2200,
                showConfirmButton: false,
                background: "#1e293b",
                color: "#f8fafc"
            });
        } catch (e) {
            console.error("Erro ao inativar veículo:", e);
            Swal.fire({
                icon: 'error',
                title: 'Erro ao Inativar',
                text: e.message || 'Não foi possível inativar o veículo.',
                background: "#1e293b",
                color: "#f8fafc"
            });
        }
    };

    window.reativarVeiculoCRLV = async function(placa, filialId) {
        const v = encontrarVeiculo(placa, filialId);
        if (!v) return;

        const { isConfirmed } = await Swal.fire({
            title: 'Reativar Veículo?',
            html: `<p style="color:#cbd5e1; font-size:0.95rem;">Deseja reativar a placa <strong style="color:#fff;">${v.placa}</strong> na frota ativa?</p>`,
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'Sim, Reativar',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#22c55e',
            cancelButtonColor: '#475569',
            background: "#1e293b",
            color: "#f8fafc"
        });

        if (!isConfirmed) return;

        try {
            const sb = getSupabaseClient();
            if (!sb) throw new Error("Conexão com Supabase indisponível.");

            const agora = new Date().toISOString();
            const updatePayload = {
                ativo: true,
                atualizado_em: agora
            };

            let query = sb.from("frotas_documentos").update(updatePayload);
            query = v.id ? query.eq("id", v.id) : query.eq("placa", v.placa).eq("filial_id", v.filial_id);

            const { error } = await query;
            if (error) throw error;

            await registrarHistoricoVeiculo(v, "REATIVACAO", {
                motivo: "Veículo reativado manualmente"
            });

            await carregarListaVeiculos();

            Swal.fire({
                icon: 'success',
                title: 'Veículo Reativado!',
                text: `Placa ${v.placa} voltou para a frota ativa.`,
                timer: 2000,
                showConfirmButton: false,
                background: "#1e293b",
                color: "#f8fafc"
            });
        } catch (e) {
            console.error("Erro ao reativar veículo:", e);
            Swal.fire({
                icon: 'error',
                title: 'Erro ao Reativar',
                text: e.message || 'Não foi possível reativar o veículo.',
                background: "#1e293b",
                color: "#f8fafc"
            });
        }
    };

    inicializarModulo();
};