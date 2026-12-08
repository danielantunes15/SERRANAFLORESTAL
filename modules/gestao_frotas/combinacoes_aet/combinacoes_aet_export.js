/* =========================================================
   MÓDULO: COMBINAÇÕES AET — EXPORTAÇÕES (EXCELJS + JSZIP)
   - Exportação da Relação Oficial e Rascunhos (.xlsx)
   - Exportação do Relatório Inteligente de Pendências AET & Carretas Órfãs (.xlsx)
   - Exportação em lote dos CRLVs do Rascunho (.zip)
   ========================================================= */

(function() {
    async function carregarExcelJS() {
        if (window.ExcelJS) return window.ExcelJS;
        return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
            script.onload = () => resolve(window.ExcelJS);
            script.onerror = () => reject(new Error("Não foi possível carregar o motor ExcelJS."));
            document.head.appendChild(script);
        });
    }

    async function carregarJSZip() {
        if (window.JSZip) return window.JSZip;
        return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";
            script.onload = () => resolve(window.JSZip);
            script.onerror = () => reject(new Error("Não foi possível carregar a biblioteca JSZip."));
            document.head.appendChild(script);
        });
    }

    function baixarBlob(blob, nomeArquivo) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = nomeArquivo;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    async function gerarExcelCombinacoes(lista, nomeArquivo) {
        const A = window.CombAet;
        if (!lista || lista.length === 0) {
            alert("Não há combinações para exportar.");
            return;
        }

        let ExcelJS;
        try { ExcelJS = await carregarExcelJS(); } catch (err) { alert(err.message); return; }

        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet("Relação de Composição", { views: [{ state: "frozen", ySplit: 3 }] });

        const operacaoTitulo = lista.length > 0 ? A.obterNomeOperacaoFilial(lista[0].filial_id) : A.obterNomeOperacaoFilial();

        ws.columns = [
            { width: 11 }, { width: 18 }, { width: 12 }, { width: 22 }, { width: 10 },
            { width: 15 }, { width: 13 },
            { width: 12 }, { width: 21 }, { width: 10 },
            { width: 12 }, { width: 21 }, { width: 10 },
            { width: 12 }, { width: 21 }, { width: 10 }
        ];

        const bordaFina = { style: "thin", color: { argb: "FFCBD5E1" } };
        const bordaMedia = { style: "medium", color: { argb: "FF334155" } };
        const bordaPadrao = { top: bordaFina, left: bordaFina, bottom: bordaFina, right: bordaFina };
        const alignCenter = { horizontal: "center", vertical: "middle", wrapText: true };

        ws.mergeCells("A1:P1");
        const cellTitulo = ws.getCell("A1");
        cellTitulo.value = `RELAÇÃO DE COMPOSIÇÃO AET — OPERAÇÃO ${String(operacaoTitulo).toUpperCase()}`;
        cellTitulo.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
        cellTitulo.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
        cellTitulo.alignment = alignCenter;
        ws.getRow(1).height = 30;

        const row2 = ws.getRow(2);
        row2.height = 24;
        ws.mergeCells("A2:A3"); ws.getCell("A2").value = "Nº Frota";
        ws.mergeCells("B2:B3"); ws.getCell("B2").value = "Operação";
        ws.mergeCells("C2:E2"); ws.getCell("C2").value = "CAVALO";
        ws.mergeCells("F2:G2"); ws.getCell("F2").value = "AET";
        ws.mergeCells("H2:J2"); ws.getCell("H2").value = "1ª CARRETA TRANSTORA";
        ws.mergeCells("K2:M2"); ws.getCell("K2").value = "2ª CARRETA TRANSTORA";
        ws.mergeCells("N2:P2"); ws.getCell("N2").value = "3ª CARRETA TRANSTORA";

        const row3 = ws.getRow(3);
        row3.height = 22;
        const subHeaders = [
            "", "", "PLACA", "Chassi", "Tara (kg)", "Composição", "Comprimento",
            "PLACA", "Chassi", "Tara (kg)", "PLACA", "Chassi", "Tara (kg)", "PLACA", "Chassi", "Tara (kg)"
        ];
        subHeaders.forEach((txt, i) => { if (i >= 2) row3.getCell(i + 1).value = txt; });

        const corGrupo = (col) => col <= 2 ? "FF1E293B" : col <= 5 ? "FF1E3A8A" : col <= 7 ? "FF334155" : "FF065F46";

        for (let c = 1; c <= 16; c++) {
            const cell2 = row2.getCell(c);
            cell2.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
            cell2.fill = { type: "pattern", pattern: "solid", fgColor: { argb: corGrupo(c) } };
            cell2.alignment = alignCenter;
            cell2.border = bordaPadrao;

            const cell3 = row3.getCell(c);
            cell3.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFF8FAFC" } };
            cell3.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c <= 2 ? "FF1E293B" : "FF334155" } };
            cell3.alignment = alignCenter;
            cell3.border = { ...bordaPadrao, bottom: bordaMedia };
        }

        let linhaAtual = 4;
        lista.forEach((c) => {
            const p = c.composicao_principal || {};
            const comps = Array.isArray(c.composicoes_complementares) ? c.composicoes_complementares : [];
            const nomeOp = A.obterNomeOperacaoFilial(c.filial_id);
            const linhaInicioCavalo = linhaAtual;

            const rPrin = ws.getRow(linhaAtual);
            rPrin.height = 22;
            rPrin.values = [
                c.numero_frota || "-", nomeOp, c.cavalo_placa || "-", c.cavalo_chassi || "-",
                c.cavalo_tara !== null && c.cavalo_tara !== "" ? Number(c.cavalo_tara) : "-",
                "Principal", Number(p.comprimento || c.comprimento || 28.20),
                p.carreta1?.placa || "-", p.carreta1?.chassi || "-", p.carreta1?.tara ? Number(p.carreta1.tara) : "-",
                p.carreta2?.placa || "-", p.carreta2?.chassi || "-", p.carreta2?.tara ? Number(p.carreta2.tara) : "-",
                p.carreta3?.placa || "-", p.carreta3?.chassi || "-", p.carreta3?.tara ? Number(p.carreta3.tara) : "-"
            ];

            for (let col = 1; col <= 16; col++) {
                const cell = rPrin.getCell(col);
                cell.alignment = alignCenter;
                cell.border = { ...bordaPadrao, top: bordaMedia };
                cell.font = { name: "Calibri", size: 10, bold: [1, 3, 6, 8, 11, 14].includes(col), color: { argb: col === 6 ? "FF065F46" : "FF0F172A" } };
                cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: col >= 6 ? "FFECFDF5" : "FFFFFFFF" } };
                if (col === 7 && typeof cell.value === "number") cell.numFmt = "0.00";
                if ([5, 10, 13, 16].includes(col) && typeof cell.value === "number") cell.numFmt = "#,##0";
            }
            linhaAtual++;

            const linhaInicioComp = linhaAtual;
            comps.forEach((comp, idx) => {
                const rComp = ws.getRow(linhaAtual);
                rComp.height = 20;
                rComp.values = [
                    "", "", "", "", "", idx === 0 ? "Complementar" : "",
                    Number(comp.comprimento || c.comprimento || 28.20),
                    comp.carreta1?.placa || "-", comp.carreta1?.chassi || "-", comp.carreta1?.tara ? Number(comp.carreta1.tara) : "-",
                    comp.carreta2?.placa || "-", comp.carreta2?.chassi || "-", comp.carreta2?.tara ? Number(comp.carreta2.tara) : "-",
                    comp.carreta3?.placa || "-", comp.carreta3?.chassi || "-", comp.carreta3?.tara ? Number(comp.carreta3.tara) : "-"
                ];
                const bgZebra = idx % 2 === 0 ? "FFFFFFFF" : "FFF8FAFC";
                for (let col = 1; col <= 16; col++) {
                    const cell = rComp.getCell(col);
                    cell.alignment = alignCenter;
                    cell.border = bordaPadrao;
                    cell.font = { name: "Calibri", size: 10, bold: [6, 8, 11, 14].includes(col), color: { argb: col === 6 ? "FF1E3A8A" : "FF1E293B" } };
                    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: col === 6 ? "FFEFF6FF" : bgZebra } };
                    if (col === 7 && typeof cell.value === "number") cell.numFmt = "0.00";
                    if ([10, 13, 16].includes(col) && typeof cell.value === "number") cell.numFmt = "#,##0";
                }
                linhaAtual++;
            });

            const linhaFimCavalo = linhaAtual - 1;
            if (linhaFimCavalo > linhaInicioCavalo) {
                for (let col = 1; col <= 5; col++) ws.mergeCells(linhaInicioCavalo, col, linhaFimCavalo, col);
            }
            if (comps.length > 1) ws.mergeCells(linhaInicioComp, 6, linhaFimCavalo, 6);
            for (let col = 1; col <= 16; col++) {
                const cellFim = ws.getRow(linhaFimCavalo).getCell(col);
                cellFim.border = { ...cellFim.border, bottom: bordaMedia };
            }
        });

        const buffer = await wb.xlsx.writeBuffer();
        baixarBlob(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), nomeArquivo);
    }

    // Exportação Inteligente: Aba 1 (Frotas sem AET / A Solicitar) + Aba 2 (Carretas sem Principal)
    window.exportarDiagnosticoAetExcel = async function() {
        const A = window.CombAet;
        const diag = A.state.ultimoDiagnostico;
        if (!diag || (!diag.cavalos.length && !diag.carretasOrfas.length)) {
            alert("Nenhum dado de diagnóstico disponível para exportar.");
            return;
        }

        let ExcelJS;
        try { ExcelJS = await carregarExcelJS(); } catch (err) { alert(err.message); return; }

        const wb = new ExcelJS.Workbook();
        const borda = { top: { style: "thin", color: { argb: "FFCBD5E1" } }, left: { style: "thin", color: { argb: "FFCBD5E1" } }, bottom: { style: "thin", color: { argb: "FFCBD5E1" } }, right: { style: "thin", color: { argb: "FFCBD5E1" } } };

        // ABA 1: Frotas e AETs a Solicitar
        const ws1 = wb.addWorksheet("AETs a Solicitar", { views: [{ state: "frozen", ySplit: 2 }] });
        ws1.columns = [
            { width: 18 }, { width: 11 }, { width: 13 }, { width: 22 }, { width: 20 },
            { width: 26 }, { width: 40 }, { width: 26 }, { width: 12 }
        ];
        ws1.mergeCells("A1:I1");
        ws1.getCell("A1").value = "DIAGNÓSTICO INTELIGENTE — FROTAS SEM AET E LICENÇAS A SOLICITAR";
        ws1.getCell("A1").font = { name: "Calibri", size: 13, bold: true, color: { argb: "FFFFFFFF" } };
        ws1.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
        ws1.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };
        ws1.getRow(1).height = 28;

        const h1 = ws1.addRow(["Filial", "Nº Frota", "Cavalo", "Chassi", "Situação", "AETs Ativas", "Quais AETs Solicitar / Renovar", "Engate Atual", "CRLV PDF"]);
        h1.height = 22;
        h1.eachCell(c => {
            c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
            c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
            c.alignment = { horizontal: "center", vertical: "middle" };
            c.border = borda;
        });

        diag.cavalos.forEach(c => {
            const sitLabel = c.situacao === "SEM_NENHUMA" ? "SEM AET NENHUMA" : c.situacao === "INCOMPLETA" ? "INCOMPLETA / VENCIDA" : c.situacao === "A_VENCER" ? "A VENCER" : "REGULAR";
            const row = ws1.addRow([
                c.filial_nome, c.numero_frota, c.cavalo_placa, c.chassi || "-", sitLabel,
                c.aetsAtivasBadges.map(b => b.label).join(", ") || "Nenhuma",
                c.solicitacoes.map(s => s.texto).join(" | ") || "Regular",
                c.engate ? `${c.engate.go || "S/GO"} (${[c.engate.carreta1, c.engate.carreta2, c.engate.carreta3].filter(Boolean).join("/")})` : "Desengatado",
                c.temCrlvUrl ? "OK" : "PENDENTE"
            ]);
            row.eachCell((cell, col) => {
                cell.border = borda;
                cell.alignment = { vertical: "middle", horizontal: [2, 3, 5, 9].includes(col) ? "center" : "left", wrapText: true };
                if (col === 5) {
                    const bg = c.situacao === "SEM_NENHUMA" ? "FFFEE2E2" : c.situacao === "REGULAR" ? "FFDCFCE7" : "FFFEF3C7";
                    const fg = c.situacao === "SEM_NENHUMA" ? "FF991B1B" : c.situacao === "REGULAR" ? "FF166534" : "FF92400E";
                    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
                    cell.font = { bold: true, color: { argb: fg }, size: 10 };
                }
            });
        });

        // ABA 2: Carretas sem Principal
        const ws2 = wb.addWorksheet("Carretas Sem Principal", { views: [{ state: "frozen", ySplit: 2 }] });
        ws2.columns = [
            { width: 18 }, { width: 12 }, { width: 13 }, { width: 13 }, { width: 13 },
            { width: 22 }, { width: 26 }, { width: 44 }
        ];
        ws2.mergeCells("A1:H1");
        ws2.getCell("A1").value = "CARRETAS / CONJUNTOS (GO) QUE NÃO ESTÃO COMO PRINCIPAL EM NENHUMA FROTA";
        ws2.getCell("A1").font = { name: "Calibri", size: 13, bold: true, color: { argb: "FFFFFFFF" } };
        ws2.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF831843" } };
        ws2.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };
        ws2.getRow(1).height = 28;

        const h2 = ws2.addRow(["Filial", "Nº GO", "1ª Carreta", "2ª Carreta", "3ª Carreta", "Engate em Campo", "Uso em Complementares", "Sugestão Inteligente"]);
        h2.height = 22;
        h2.eachCell(c => {
            c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
            c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
            c.alignment = { horizontal: "center", vertical: "middle" };
            c.border = borda;
        });

        diag.carretasOrfas.forEach(u => {
            const row = ws2.addRow([
                u.filial_nome, u.go, u.carreta1 || "-", u.carreta2 || "-", u.carreta3 || "-",
                u.engate ? `Cavalo ${u.engate.cavalo_placa}` : "Desengatada",
                u.cavalosComplementares.length ? `${u.cavalosComplementares.length} frota(s): ${u.cavalosComplementares.join(", ")}` : "Nenhuma",
                u.sugestao
            ]);
            row.eachCell((cell, col) => {
                cell.border = borda;
                cell.alignment = { vertical: "middle", horizontal: col <= 5 ? "center" : "left", wrapText: true };
            });
        });

        const hoje = new Date().toISOString().slice(0, 10);
        const buffer = await wb.xlsx.writeBuffer();
        baixarBlob(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `Diagnostico_Pendencias_AET_${hoje}.xlsx`);
    };

    window.exportarTodasCombinacoesExcel = function() {
        const lista = window.CombAet.obterCombinacoesFiltradas();
        const hoje = new Date().toISOString().slice(0, 10);
        gerarExcelCombinacoes(lista, `Relacao_Combinacoes_AET_${hoje}.xlsx`);
    };

    window.exportarCombinacaoUnicaExcel = function(id) {
        const item = window.CombAet.state.combinacoesSalvas.find(c => c.id === id);
        if (!item) return;
        gerarExcelCombinacoes([item], `Combinacao_AET_${item.cavalo_placa}.xlsx`);
    };

    window.exportarRascunhosExcel = function() {
        const filialId = document.getElementById("simFilialSelect")?.value;
        const lista = window.CombAet.state.rascunhosSalvos.filter(r => !filialId || String(r.filial_id) === String(filialId));
        const hoje = new Date().toISOString().slice(0, 10);
        gerarExcelCombinacoes(lista, `Rascunho_Combinacoes_AET_${hoje}.xlsx`);
    };

    function obterUrlDocumentoCRLV(doc) {
        if (!doc) return "";
        return (doc.arquivo_url || doc.url_arquivo || doc.crlv_url || doc.documento_url || doc.url_pdf || doc.pdf_url || doc.url || "").trim();
    }

    function extrairExtensaoArquivo(url, contentType) {
        const urlLimpa = String(url || "").split("?")[0].toLowerCase();
        const match = urlLimpa.match(/\.([a-z0-9]{2,5})$/);
        if (match && ["pdf", "jpg", "jpeg", "png", "webp"].includes(match[1])) return match[1];
        const ct = String(contentType || "").toLowerCase();
        if (ct.includes("pdf")) return "pdf";
        if (ct.includes("jpeg") || ct.includes("jpg")) return "jpg";
        if (ct.includes("png")) return "png";
        if (ct.includes("webp")) return "webp";
        return "pdf";
    }

    window.exportarCrlvRascunhosZip = async function() {
        const A = window.CombAet;
        const st = A.state;
        const filialId = document.getElementById("simFilialSelect")?.value;
        const lista = st.rascunhosSalvos.filter(r => !filialId || String(r.filial_id) === String(filialId));

        if (!lista || lista.length === 0) { alert("Não há rascunhos salvos para exportar os CRLVs."); return; }

        const placasSet = new Set();
        const addPlaca = (p) => { const np = A.normPlaca(p); if (np) placasSet.add(np); };
        lista.forEach(r => {
            addPlaca(r.cavalo_placa);
            const p = r.composicao_principal || {};
            addPlaca(p.carreta1?.placa); addPlaca(p.carreta2?.placa); addPlaca(p.carreta3?.placa);
            (r.composicoes_complementares || []).forEach(c => {
                addPlaca(c.carreta1?.placa); addPlaca(c.carreta2?.placa); addPlaca(c.carreta3?.placa);
            });
        });

        const placasOrdenadas = Array.from(placasSet).sort();
        if (placasOrdenadas.length === 0) { alert("Nenhuma placa encontrada nos rascunhos."); return; }

        const btn = document.getElementById("btnExportarCrlvZipRascunho");
        const htmlOriginal = btn ? btn.innerHTML : "";
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Gerando ZIP...'; }

        try {
            const JSZip = await carregarJSZip();
            const zip = new JSZip();
            const baixados = [], semDocumento = [], errosDownload = [];

            for (const placa of placasOrdenadas) {
                const doc = st.mapaCRLVPorPlaca.get(placa);
                const url = obterUrlDocumentoCRLV(doc);
                if (!url) { semDocumento.push(placa); continue; }

                try {
                    const resp = await fetch(url);
                    if (!resp.ok) { errosDownload.push(`${placa} (HTTP ${resp.status})`); continue; }
                    const blob = await resp.blob();
                    const ext = extrairExtensaoArquivo(url, resp.headers.get("content-type"));
                    zip.file(`CRLV_${placa}.${ext}`, blob);
                    baixados.push(placa);
                } catch (errFetch) {
                    errosDownload.push(`${placa} (Erro de rede/CORS)`);
                }
            }

            if (baixados.length === 0) {
                alert(`Nenhum CRLV pôde ser baixado (${placasOrdenadas.length} placa(s) verificadas).`);
                return;
            }

            const nomeOp = A.obterNomeOperacaoFilial(filialId);
            const hoje = new Date().toISOString().slice(0, 10);
            zip.file("RESUMO_CRLV.txt", [
                `EXPORTAÇÃO DE CRLV - SIMULADOR / RASCUNHO AET`,
                `Operação: ${nomeOp} | Data: ${hoje}`,
                `Total de placas: ${placasOrdenadas.length} | Baixados: ${baixados.length} | Sem CRLV: ${semDocumento.length} | Erros: ${errosDownload.length}`,
                ``, `--- INCLUÍDAS ---`, ...baixados,
                ``, `--- SEM CRLV ---`, ...(semDocumento.length ? semDocumento : ["Nenhuma"]),
                ``, `--- ERROS ---`, ...(errosDownload.length ? errosDownload : ["Nenhum"])
            ].join("\r\n"));

            const zipBlob = await zip.generateAsync({ type: "blob" });
            baixarBlob(zipBlob, `CRLV_Rascunho_AET_${String(nomeOp).replace(/[^a-zA-Z0-9_-]/g, "_")}_${hoje}.zip`);
        } catch (err) {
            console.error("Erro ao exportar CRLVs em ZIP:", err);
            alert("Erro ao gerar arquivo ZIP de CRLVs: " + (err.message || err));
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = htmlOriginal; }
        }
    };
})();
