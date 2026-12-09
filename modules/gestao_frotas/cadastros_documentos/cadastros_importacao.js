/* =========================================================
   SUBMÓDULO: IMPORTAÇÃO DE CRLV (UNITÁRIA / LOTE), PENDÊNCIAS E ATUALIZAÇÃO DE PDF
   ========================================================= */

(function () {
    function bind(ctx) {
        const { P, DATA_ENTRADA_PADRAO } = ctx;

        let itensLoteAnalisados = [];
        let placaEmAtualizacao = null;
        let filialEmAtualizacao = null;
        let veiculoIdEmAtualizacao = null;
        let novoPDFEmAtualizacao = null;
        let novosDadosEmAtualizacao = null;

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

        async function processarImportacaoAutomatica(file) {
            if (typeof Swal !== "undefined") {
                Swal.fire({ title: "Lendo Documento...", text: "Extraindo dados, aguarde.", allowOutsideClick: false, didOpen: () => Swal.showLoading() });
            }
            try {
                if (typeof window.lerTextoPDF !== "function") throw new Error("Módulo leitor de PDF não encontrado.");
                const textoCompleto = await window.lerTextoPDF(file);
                const dados = P.extrairCamposCRLV(textoCompleto);
                if (!dados.placa && !dados.renavam && !dados.chassi) {
                    throw new Error("Não foi possível identificar dados. O PDF pode ser uma imagem escaneada.");
                }
                preencherFormularioCRLV(dados);
                ctx.setPdfBlobPendente(file);
                document.getElementById("textoNomeArquivo").textContent = file.name;
                document.getElementById("nomeArquivoAnexado").style.display = "inline-flex";

                if (typeof Swal !== "undefined") {
                    Swal.fire({ icon: "success", title: "Sucesso!", text: "Dados extraídos com sucesso. Revise e salve.", timer: 1800, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
                }
            } catch (err) {
                if (typeof Swal !== "undefined") Swal.fire({ icon: "error", title: "Erro de Leitura", text: err.message, background: "#1e293b", color: "#f8fafc" });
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
            ctx.atualizarRotuloIdentificacao();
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
                Swal.fire({ title: `Analisando ${files.length} PDF(s)...`, text: "Lendo placas e cruzando com a frota ativa.", allowOutsideClick: false, didOpen: () => Swal.showLoading(), background: "#1e293b", color: "#f8fafc" });
            }

            const mapaManut = montarMapaManutencao(ctx.getListaManutencao());
            const mapaDocs = new Map();
            ctx.getListaVeiculos().filter(d => d.ativo !== false).forEach(d => {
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
                    const docExistente = mapaDocs.get(placa);
                    if (!infoManut && !docExistente) {
                        resultados.push({ file, fileName: file.name, placa, filial_id: null, tipoVeiculo: "-", exercicio: dados.exercicio || "-", aceito: false, badgeClass: "danger", motivo: "Rejeitado: placa não cadastrada na frota ativa" });
                        continue;
                    }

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
                        tipoVeiculo: docExistente?.tipo_veiculo || infoManut?.tipoSugerido || "Cavalo Mecânico",
                        ident: docExistente?.numero_go || docExistente?.apelido || infoManut?.ident || "",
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

            const mapaFiliais = ctx.getMapaFiliais();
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
                Swal.fire({ title: "Importando Documentos...", text: `Processando ${aceitos.length} arquivo(s)...`, allowOutsideClick: false, didOpen: () => Swal.showLoading(), background: "#1e293b", color: "#f8fafc" });
            }

            const sb = ctx.getSupabaseClient();
            let sucessoCount = 0, erroCount = 0;
            for (const item of aceitos) {
                try {
                    const antigo = item.docExistente;
                    const tipoFinal = item.tipoVeiculo || "Cavalo Mecânico";
                    const ehGO = P.tipoUsaGO(tipoFinal);
                    const uploadRes = await db.uploadPdfCRLV(item.file, item.placa);
                    if (antigo?.pdf_path && typeof db.deletePdfCRLV === "function") await db.deletePdfCRLV(antigo.pdf_path);

                    if (antigo?.id && sb) {
                        const { error } = await sb.from("frotas_documentos").update({
                            renavam: item.dadosExtraidos.renavam || antigo.renavam || null,
                            exercicio: item.dadosExtraidos.exercicio ? parseInt(item.dadosExtraidos.exercicio, 10) : antigo.exercicio,
                            ano_fabricacao: item.dadosExtraidos.anoFabricacao ? parseInt(item.dadosExtraidos.anoFabricacao, 10) : antigo.ano_fabricacao,
                            ano_modelo: item.dadosExtraidos.anoModelo ? parseInt(item.dadosExtraidos.anoModelo, 10) : antigo.ano_modelo,
                            chassi: item.dadosExtraidos.chassi || antigo.chassi || null,
                            marca_modelo: item.dadosExtraidos.marcaModelo || antigo.marca_modelo || null,
                            especie_tipo: item.dadosExtraidos.especieTipo || antigo.especie_tipo || null,
                            cor: item.dadosExtraidos.cor || antigo.cor || null,
                            combustivel: item.dadosExtraidos.combustivel || antigo.combustivel || null,
                            numero_crv: item.dadosExtraidos.numeroCRV || antigo.numero_crv || null,
                            potencia: item.dadosExtraidos.potencia || antigo.potencia || null,
                            peso_bruto: item.dadosExtraidos.pesoBruto || antigo.peso_bruto || null,
                            proprietario_nome: item.dadosExtraidos.nome || antigo.proprietario_nome || null,
                            cpf_cnpj: item.dadosExtraidos.cpfCnpj || antigo.cpf_cnpj || null,
                            local_registro: item.dadosExtraidos.local || antigo.local_registro || null,
                            uf: item.dadosExtraidos.uf || antigo.uf || "BA",
                            data_emissao: item.dadosExtraidos.data || antigo.data_emissao || null,
                            pdf_url: uploadRes.url,
                            pdf_path: uploadRes.path,
                            data_entrada: antigo.data_entrada || DATA_ENTRADA_PADRAO,
                            atualizado_em: new Date().toISOString()
                        }).eq("id", antigo.id);
                        if (error) throw error;
                    } else {
                        const dadosFinal = {
                            ...item.dadosExtraidos,
                            placa: item.placa,
                            filial_id: parseInt(item.filial_id, 10),
                            tipoVeiculo: tipoFinal,
                            apelido: ehGO ? "" : (item.ident || ""),
                            numeroGO: ehGO ? (item.ident || "") : "",
                            data_entrada: DATA_ENTRADA_PADRAO,
                            pdf_url: uploadRes.url,
                            pdf_path: uploadRes.path,
                            atualizado_em: new Date().toISOString()
                        };
                        await db.upsertFrotaDocumento(dadosFinal);
                    }
                    sucessoCount++;
                } catch {
                    erroCount++;
                }
            }

            window.fecharModalImportacaoLote();
            await ctx.carregarListaVeiculos();
            if (typeof Swal !== "undefined") {
                Swal.fire({ icon: erroCount === 0 ? "success" : "warning", title: "Importação Concluída!", text: `${sucessoCount} documento(s) importado(s).${erroCount > 0 ? ` ${erroCount} falha(s).` : ""}`, background: "#1e293b", color: "#f8fafc" });
            }
        }

        function calcularPendenciasCRLV(frotasManutencao, docsExistentes) {
            const pendencias = [];
            const processadas = new Set();

            // 1. Verifica veículos ativos já cadastrados em frotas_documentos que ainda estão sem PDF (exceto Gruas)
            (docsExistentes || []).filter(d => d.ativo !== false).forEach(doc => {
                const placa = P.normalizarPlaca(doc.placa);
                if (!placa || placa.length < 7) return;
                if (!doc.pdf_url && !P.isCategoriaIsentaCRLV(doc.tipo_veiculo)) {
                    const chave = `${doc.filial_id || 1}_${placa}`;
                    if (!processadas.has(chave)) {
                        processadas.add(chave);
                        pendencias.push({
                            id: doc.id,
                            placa,
                            tipoSugerido: doc.tipo_veiculo || "Cavalo Mecânico",
                            filial_id: doc.filial_id || 1,
                            ident: doc.numero_go || doc.apelido || "",
                            motivo: "Cadastrado sem PDF anexo",
                            tipoPendencia: "sem_pdf"
                        });
                    }
                }
            });

            // 2. Caso exista lista de manutenção complementar, cruza placas não cadastradas
            if (frotasManutencao && frotasManutencao.length > 0) {
                const mapaDocsGlobal = new Map();
                docsExistentes.filter(d => d.ativo !== false).forEach(d => {
                    const p = P.normalizarPlaca(d.placa);
                    if (p && !mapaDocsGlobal.has(p)) mapaDocsGlobal.set(p, d);
                });

                const verificarPlaca = (placaBruta, tipoSugerido, itemManut) => {
                    const placa = P.normalizarPlaca(placaBruta);
                    if (!placa || placa.length < 7) return;
                    const filialId = itemManut.filial_id || 1;
                    const chave = `${filialId}_${placa}`;
                    if (processadas.has(chave)) return;
                    processadas.add(chave);

                    const doc = mapaDocsGlobal.get(placa);
                    const ident = tipoSugerido === "Cavalo Mecânico" ? (itemManut.numero_frota || itemManut.frota || "") : (itemManut.go || "");
                    if (!doc) {
                        pendencias.push({ placa, tipoSugerido, filial_id: filialId, ident, motivo: "Sem cadastro de CRLV", tipoPendencia: "nao_cadastrado" });
                    }
                };

                frotasManutencao.forEach(item => {
                    verificarPlaca(item.cavalo, "Cavalo Mecânico", item);
                    verificarPlaca(item.carreta1, "Semirreboque", item);
                    verificarPlaca(item.carreta2, "Semirreboque", item);
                    verificarPlaca(item.carreta3, "Semirreboque", item);
                });
            }

            return pendencias;
        }

        function renderizarPainelPendencias(pendencias) {
            const elKpi = document.getElementById("kpiPendentesCRLV");
            const painel = document.getElementById("painelPendenciasCRLV");
            const tbody = document.getElementById("tbodyPendenciasCRLV");

            ctx.setListaPendenciasFiltradas(pendencias);
            if (elKpi) elKpi.textContent = pendencias.length;
            if (!painel || !tbody) return;

            if (pendencias.length === 0) {
                painel.style.display = "none";
                tbody.innerHTML = "";
                return;
            }

            const mapaFiliais = ctx.getMapaFiliais();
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
                    : `<button class="btn-primary-blue" style="padding: 6px 10px; font-size: 0.78rem; white-space: nowrap;" onclick="window.solicitarAtualizacaoCRLV('${p.placa}', ${p.filial_id}, ${p.id || 'null'})"><i class="fas fa-upload"></i> Anexar PDF</button>`;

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
            if (!painel || ctx.getListaPendencias().length === 0) return;
            painel.style.display = painel.style.display === "none" ? "block" : "none";
        };

        window.salvarPendenciaCRLV = async function (idx) {
            const p = ctx.getListaPendenciasFiltradas()[idx];
            if (!p) return;

            const tipoSelecionado = document.getElementById(`pend_tipo_${idx}`)?.value || p.tipoSugerido;
            const identInformada = (document.getElementById(`pend_ident_${idx}`)?.value || "").trim().toUpperCase();
            const ehGO = P.tipoUsaGO(tipoSelecionado);
            const existente = ctx.encontrarVeiculo(p.placa, p.filial_id, p.id);

            try {
                const sb = ctx.getSupabaseClient();
                if (existente?.id && sb) {
                    const { error } = await sb.from("frotas_documentos").update({
                        tipo_veiculo: tipoSelecionado,
                        apelido: ehGO ? null : (identInformada || null),
                        numero_go: ehGO ? (identInformada || null) : null,
                        data_entrada: existente.data_entrada || DATA_ENTRADA_PADRAO,
                        atualizado_em: new Date().toISOString()
                    }).eq("id", existente.id);
                    if (error) throw error;
                } else {
                    const payload = {
                        placa: p.placa,
                        filial_id: parseInt(p.filial_id, 10),
                        tipoVeiculo: tipoSelecionado,
                        apelido: ehGO ? "" : identInformada,
                        numeroGO: ehGO ? identInformada : "",
                        data_entrada: DATA_ENTRADA_PADRAO,
                        uf: "BA",
                        ativo: true,
                        atualizado_em: new Date().toISOString()
                    };
                    await db.upsertFrotaDocumento(payload);
                }

                await ctx.carregarListaVeiculos();
                const msgExtra = P.isCategoriaIsentaCRLV(tipoSelecionado)
                    ? "Grua confirmada e salva no menu (isenta de CRLV)."
                    : "Categoria e Frota/GO/RMT salvos com sucesso.";
                Swal.fire({ icon: "success", title: "Salvo!", text: `${p.placa} — ${msgExtra}`, timer: 1800, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
            } catch (err) {
                Swal.fire({ icon: "error", title: "Erro ao Salvar", text: err.message || String(err), background: "#1e293b", color: "#f8fafc" });
            }
        };

        window.importarCrlvPendentePorIndice = function (idx) {
            const p = ctx.getListaPendenciasFiltradas()[idx];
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
            ctx.atualizarRotuloIdentificacao();
            document.getElementById("inputAutoFillCRLV")?.click();
        };

        window.solicitarAtualizacaoCRLV = function (placa, filialId, veiculoId = null) {
            placaEmAtualizacao = placa;
            filialEmAtualizacao = filialId;
            veiculoIdEmAtualizacao = veiculoId;
            novoPDFEmAtualizacao = null;
            novosDadosEmAtualizacao = null;
            document.getElementById("inputAtualizarArquivoCRLV").click();
        };

        async function onSelecionarArquivoAtualizacao(file) {
            if (!file || !placaEmAtualizacao) return;
            try {
                novoPDFEmAtualizacao = file;
                const texto = await window.lerTextoPDF(file);
                const dados = P.extrairCamposCRLV(texto);
                const antigo = ctx.encontrarVeiculo(placaEmAtualizacao, filialEmAtualizacao, veiculoIdEmAtualizacao);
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
                veiculoIdEmAtualizacao = null;
            }
        }

        async function confirmarAtualizacaoCRLV() {
            if (!placaEmAtualizacao || !novosDadosEmAtualizacao) return;
            const antigo = ctx.encontrarVeiculo(placaEmAtualizacao, filialEmAtualizacao, veiculoIdEmAtualizacao);
            if (!antigo) return (document.getElementById("modalAtualizar").style.display = "none");

            let pdfUrl = antigo.pdf_url || null;
            let pdfPath = antigo.pdf_path || null;

            if (novoPDFEmAtualizacao) {
                if (antigo.pdf_path && typeof db.deletePdfCRLV === "function") await db.deletePdfCRLV(antigo.pdf_path);
                const res = await db.uploadPdfCRLV(novoPDFEmAtualizacao, placaEmAtualizacao);
                pdfUrl = res.url;
                pdfPath = res.path;
            }

            const sb = ctx.getSupabaseClient();
            if (antigo.id && sb) {
                const { error } = await sb.from("frotas_documentos").update({
                    renavam: novosDadosEmAtualizacao.renavam || antigo.renavam || null,
                    exercicio: novosDadosEmAtualizacao.exercicio ? parseInt(novosDadosEmAtualizacao.exercicio, 10) : antigo.exercicio,
                    ano_fabricacao: novosDadosEmAtualizacao.anoFabricacao ? parseInt(novosDadosEmAtualizacao.anoFabricacao, 10) : antigo.ano_fabricacao,
                    ano_modelo: novosDadosEmAtualizacao.anoModelo ? parseInt(novosDadosEmAtualizacao.anoModelo, 10) : antigo.ano_modelo,
                    chassi: novosDadosEmAtualizacao.chassi || antigo.chassi || null,
                    marca_modelo: novosDadosEmAtualizacao.marcaModelo || antigo.marca_modelo || null,
                    especie_tipo: novosDadosEmAtualizacao.especieTipo || antigo.especie_tipo || null,
                    cor: novosDadosEmAtualizacao.cor || antigo.cor || null,
                    combustivel: novosDadosEmAtualizacao.combustivel || antigo.combustivel || null,
                    numero_crv: novosDadosEmAtualizacao.numeroCRV || antigo.numero_crv || null,
                    potencia: novosDadosEmAtualizacao.potencia || antigo.potencia || null,
                    peso_bruto: novosDadosEmAtualizacao.pesoBruto || antigo.peso_bruto || null,
                    proprietario_nome: novosDadosEmAtualizacao.nome || antigo.proprietario_nome || null,
                    cpf_cnpj: novosDadosEmAtualizacao.cpfCnpj || antigo.cpf_cnpj || null,
                    local_registro: novosDadosEmAtualizacao.local || antigo.local_registro || null,
                    uf: novosDadosEmAtualizacao.uf || antigo.uf || "BA",
                    data_emissao: novosDadosEmAtualizacao.data || antigo.data_emissao || null,
                    pdf_url: pdfUrl,
                    pdf_path: pdfPath,
                    atualizado_em: new Date().toISOString()
                }).eq("id", antigo.id);
                if (error) {
                    Swal.fire({ icon: "error", title: "Erro ao atualizar", text: error.message, background: "#1e293b", color: "#f8fafc" });
                    return;
                }
            } else {
                await db.upsertFrotaDocumento({
                    ...novosDadosEmAtualizacao,
                    placa: placaEmAtualizacao,
                    tipoVeiculo: antigo.tipo_veiculo || novosDadosEmAtualizacao.tipoVeiculo || "",
                    apelido: antigo.apelido || "",
                    numeroGO: antigo.numero_go || "",
                    data_entrada: antigo.data_entrada || DATA_ENTRADA_PADRAO,
                    filial_id: antigo.filial_id,
                    atualizado_em: new Date().toISOString(),
                    pdf_url: pdfUrl,
                    pdf_path: pdfPath
                });
            }

            await ctx.registrarHistoricoVeiculo(antigo, "ATUALIZACAO_CRLV", {
                motivo: `CRLV atualizado via PDF (Exercício: ${antigo.exercicio || "-"} → ${novosDadosEmAtualizacao.exercicio || "-"})`
            });

            placaEmAtualizacao = filialEmAtualizacao = veiculoIdEmAtualizacao = novoPDFEmAtualizacao = novosDadosEmAtualizacao = null;
            document.getElementById("modalAtualizar").style.display = "none";
            await ctx.carregarListaVeiculos();
            Swal.fire({ icon: "success", title: "Atualizado!", timer: 1800, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
        }

        return {
            processarImportacaoAutomatica,
            processarArquivosLote,
            confirmarImportacaoLote,
            calcularPendenciasCRLV,
            renderizarPainelPendencias,
            onSelecionarArquivoAtualizacao,
            confirmarAtualizacaoCRLV
        };
    }

    window.FrotaCadastrosImportacao = { bind };
})();