/* =========================================================
   MÓDULO AUXILIAR: PARSER DE CRLV, CALENDÁRIOS DETRAN E REGRAS
   ========================================================= */

(function () {
    const TIPOS_COM_GO = ["Semirreboque", "Carreta", "Prancha", "Bitrem", "Tritrem", "Rodotrem", "Reboque"];
    const CATEGORIAS_VEICULO = [
        "Cavalo Mecânico",
        "Semirreboque",
        "Grua",
        "Comboio",
        "Prancha",
        "Frota Leve",
        "Tritrem",
        "Bitrem",
        "Rodotrem",
        "Reboque",
        "Ônibus"
    ];

    const CALENDARIOS = {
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

    window.CALENDARIOS = CALENDARIOS;

    function tipoUsaGO(tipo) {
        return TIPOS_COM_GO.includes(tipo);
    }

    function isCategoriaIsentaCRLV(tipo) {
        return (tipo || "").toUpperCase() === "GRUA";
    }

    function normalizarPlaca(p) {
        return (p || "").toUpperCase().replace(/[^A-Z0-9]/g, "").trim();
    }

    function formatarDataBR(isoDate) {
        if (!isoDate) return "-";
        const partes = String(isoDate).split("T")[0].split("-");
        if (partes.length === 3) return `${partes[2]}/${partes[1]}/${partes[0]}`;
        return isoDate;
    }

    function isVeiculoInativo(veiculo) {
        if (!veiculo) return false;
        if (veiculo.ativo === false) return true;
        if (veiculo.data_fim || veiculo.ultimo_dia_trabalho) return true;
        const sit = (veiculo.status_situacao || "").toUpperCase().trim();
        return sit === "INATIVO" || sit === "TRANSFERIDO" || sit === "DESMOBILIZADO";
    }

    function isVeiculoTransferido(veiculo) {
        if (!isVeiculoInativo(veiculo)) return false;
        const sit = (veiculo.status_situacao || "").toUpperCase().trim();
        if (sit === "TRANSFERIDO") return true;
        return /^TRANSFERID/i.test((veiculo.motivo_inativacao || "").trim());
    }

    function isVeiculoDesmobilizado(veiculo) {
        if (!isVeiculoInativo(veiculo)) return false;
        const sit = (veiculo.status_situacao || "").toUpperCase().trim();
        if (sit === "DESMOBILIZADO") return true;
        return /DESMOBILIZ/i.test((veiculo.motivo_inativacao || "").trim());
    }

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

        const cal = CALENDARIOS[chaveCalendario] || CALENDARIOS.PADRAO;
        const placaLimpa = normalizarPlaca(veiculo.placa);
        if (placaLimpa.length < 7) return null;

        const ultimoDigito = parseInt(placaLimpa[placaLimpa.length - 1], 10);
        if (isNaN(ultimoDigito) || !cal[ultimoDigito]) return null;

        const exercicio = parseInt(veiculo.exercicio, 10);
        if (!exercicio) return null;

        const regra = cal[ultimoDigito];
        return new Date(exercicio + 1, regra.mes - 1, regra.dia);
    }

    function calcularStatus(veiculo) {
        if (isVeiculoInativo(veiculo)) {
            const dataFim = veiculo.data_fim || veiculo.ultimo_dia_trabalho;
            const sufixoData = dataFim ? ` (Fim: ${formatarDataBR(dataFim)})` : "";
            if (isVeiculoTransferido(veiculo)) {
                return { tipo: "transferido", texto: `Transferido${sufixoData}` };
            }
            if (isVeiculoDesmobilizado(veiculo)) {
                return { tipo: "desmobilizado", texto: `Desmobilizado${sufixoData}` };
            }
            return { tipo: "inativo", texto: `Inativo${sufixoData}` };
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
            let m = flat.match(/C[ÓO]DIGO\s*RENAVAM\s*(\d{9,11})/) || flat.match(/\b(\d{11})\b/);
            if (m) renavam = m[1];
        }

        let placa = "", exercicio = "";
        {
            let m = flat.match(/PLACA\s*EXERC[ÍI]CIO\s*([A-Z]{3}\d[A-Z]\d{2})\s*(\d{4})/)
                || flat.match(/PLACA\s+EXERC[ÍI]CIO\s+([A-Z]{3}\d[A-Z]\d{2})\s+(\d{4})/)
                || flat.match(/\b([A-Z]{3}\d[A-Z]\d{2})\s+(20\d{2})\b/);
            if (m) { placa = m[1]; exercicio = m[2]; }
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
            let m = flat.match(/ANO\s*FABRICA[CÇ][ÃA]O\s*ANO\s*MODELO\s*((?:19|20)\d{2})\s*((?:19|20)\d{2})/)
                || flat.match(/\b((?:19|20)\d{2})\s+((?:19|20)\d{2})\b/);
            if (m) { anoFabricacao = m[1]; anoModelo = m[2]; }
        }

        let numeroCRV = "";
        {
            let m = flat.match(/N[ÚU]MERO\s*DO\s*CRV\s*(\d{8,14})/) || flat.match(/\b(\d{12})\b/);
            if (m) numeroCRV = m[1];
        }

        let chassi = "";
        {
            let m = flat.match(/CHASSI\s*([A-HJ-NPR-Z0-9]{17})/) || flat.match(/\b([A-HJ-NPR-Z0-9]{17})\b/);
            if (m) chassi = m[1];
        }

        let marcaModelo = "";
        {
            for (let i = 0; i < linhasLimpa.length; i++) {
                const u = U(i);
                if (/^[A-Z]{3}\d[A-Z]\d{2}/.test(u) || /^[A-HJ-NPR-Z0-9]{17}$/.test(u) || /\d{2}\.\d{3}\.\d{3}/.test(u)) continue;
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
                        if (new RegExp(`^\\s*${c}\\s+${cb}\\s*$`).test(u)) { cor = c; combustivel = cb; break; }
                    }
                    if (cor) break;
                }
                if (cor) break;
            }
            if (!cor) {
                for (let i = 0; i < linhasLimpa.length; i++) {
                    if (CORES.includes(U(i).trim())) { cor = U(i).trim(); break; }
                }
            }
            if (!combustivel) {
                for (let i = 0; i < linhasLimpa.length; i++) {
                    if (COMBS.includes(U(i).trim())) { combustivel = U(i).trim(); break; }
                }
            }
        }

        let potencia = "";
        {
            let m = flat.match(/POT[ÊE]NCIA\s*\/\s*CILINDRADA\s*(\d{2,5}\s*CV[A-Z0-9\/*]*)/) || flat.match(/\b(\d{2,5}\s*CV[A-Z0-9\/*]*)/);
            if (m) potencia = m[1].replace(/\*+$/, "").trim();
        }

        let pesoBruto = "";
        {
            let m = flat.match(/PESO\s*BRUTO\s*TOTAL\s*(\d{1,3}[.,]\d{1,3})/) || flat.match(/\bPBT\b[^\d]*(\d{1,3}[.,]\d{1,3})/) || flat.match(/\b(\d{2}\.\d)\b/);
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
            let m = flat.match(/(\d{2,3}\.\d{3}\.\d{3}\/\d{4}-\d{2})/) || flat.match(/(\d{3}\.\d{3}\.\d{3}-\d{2})/) || flat.match(/\b(\d{14}|\d{11})\b/);
            if (m) cpfCnpj = m[1];
        }

        let local = "", ufDetectada = "", data = "";
        {
            for (let i = 0; i < linhasLimpa.length; i++) {
                const m = U(i).match(/([A-ZÀ-Ú][A-ZÀ-Ú\s]{3,60}?)\s+([A-Z]{2})\s+(\d{2}\/\d{2}\/\d{4})/);
                if (m) { local = m[1].trim() + " - " + m[2]; ufDetectada = m[2]; data = m[3]; break; }
            }
            if (!local) {
                for (let i = 0; i < linhasLimpa.length; i++) {
                    const m = U(i).match(/^([A-ZÀ-Ú][A-ZÀ-Ú\s]{3,60}?)\s+(AC|AL|AM|AP|BA|CE|DF|ES|GO|MA|MG|MS|MT|PA|PB|PE|PI|PR|RJ|RN|RO|RR|RS|SC|SE|SP|TO)\s*$/);
                    if (m) { local = m[1].trim() + " - " + m[2]; ufDetectada = m[2]; break; }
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

        return {
            renavam, placa, exercicio, anoFabricacao, anoModelo, numeroCRV,
            marcaModelo, especieTipo, chassi, cor, combustivel, potencia,
            pesoBruto, nome, cpfCnpj, local, data, uf: ufDetectada || "BA",
            tipoVeiculo: "", apelido: "", numeroGO: ""
        };
    }

    window.FrotaCRLVParser = {
        TIPOS_COM_GO,
        CATEGORIAS_VEICULO,
        CALENDARIOS,
        tipoUsaGO,
        isCategoriaIsentaCRLV,
        isVeiculoInativo,
        isVeiculoTransferido,
        isVeiculoDesmobilizado,
        normalizarPlaca,
        formatarDataBR,
        calcularVencimento,
        calcularStatus,
        extrairCamposCRLV
    };
})();