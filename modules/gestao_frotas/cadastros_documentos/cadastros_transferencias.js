/* =========================================================
   SUBMÓDULO: TRANSFERÊNCIAS ENTRE FILIAIS COM HISTÓRICO (DATA FIM / DATA ENTRADA)
   - Na origem: inativa o registro com status_situacao = 'TRANSFERIDO', data_fim e ultimo_dia_trabalho
   - No destino: cria um novo registro ativo com data_entrada informada no aceite
   ========================================================= */

(function () {
    function somarUmDiaISO(dataISO) {
        if (!dataISO) return new Date().toISOString().split("T")[0];
        const partes = String(dataISO).split("T")[0].split("-");
        if (partes.length !== 3) return new Date().toISOString().split("T")[0];
        const dt = new Date(parseInt(partes[0], 10), parseInt(partes[1], 10) - 1, parseInt(partes[2], 10));
        dt.setDate(dt.getDate() + 1);
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, "0");
        const d = String(dt.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    function bind(ctx) {
        const { P, DATA_ENTRADA_PADRAO } = ctx;

        async function carregarTransferencias() {
            const sb = ctx.getSupabaseClient();
            if (!sb) return;
            try {
                const { data, error } = await sb
                    .from("frotas_transferencias")
                    .select("*")
                    .order("data_envio", { ascending: false })
                    .limit(200);
                if (error) throw error;
                ctx.setListaTransferencias(data || []);
            } catch (err) {
                console.warn("Tabela frotas_transferencias ainda não disponível:", err.message);
                ctx.setListaTransferencias([]);
            }
            renderizarPainelTransferenciasPendentes();
        }

        function renderizarPainelTransferenciasPendentes() {
            const painel = document.getElementById("painelTransferenciasPendentes");
            const tbody = document.getElementById("tbodyTransferenciasPendentes");
            const badge = document.getElementById("badgeTransferenciasPendentes");
            if (!painel || !tbody) return;

            const mapaFiliais = ctx.getMapaFiliais();
            const listaTransferencias = ctx.getListaTransferencias();
            const isGlobal = ctx.isUsuarioGlobal();
            const minhaFilial = window.currentUser?.filial_id ? String(window.currentUser.filial_id) : null;

            const pendentes = listaTransferencias.filter(t => {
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
                const dataSaidaFmt = t.data_saida_origem ? P.formatarDataBR(t.data_saida_origem) : "-";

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
                        <td style="font-size: 0.82rem; color: #fbbf24; font-weight: 600; white-space: nowrap;">${dataSaidaFmt}</td>
                        <td>
                            <strong style="color: #e2e8f0;">${t.usuario_envio || "-"}</strong>
                            <div style="font-size: 0.74rem; color: #94a3b8;">${ctx.formatarDataHoraBR(t.data_envio)}</div>
                        </td>
                        <td style="font-size: 0.82rem; color: #cbd5e1;">${t.motivo_envio || "-"}</td>
                        <td style="text-align: right;"><div class="pendencia-acoes-wrap">${botoes}</div></td>
                    </tr>`;
            }).join("");
        }

        window.abrirModalHistoricoTransferencias = function () {
            const tbody = document.getElementById("tbodyHistoricoTransferencias");
            if (!tbody) return;

            const mapaFiliais = ctx.getMapaFiliais();
            const isGlobal = ctx.isUsuarioGlobal();
            const minhaFilial = window.currentUser?.filial_id ? String(window.currentUser.filial_id) : null;

            const lista = ctx.getListaTransferencias().filter(t =>
                isGlobal || String(t.filial_origem_id) === minhaFilial || String(t.filial_destino_id) === minhaFilial
            );

            if (lista.length === 0) {
                tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding: 30px; color: #94a3b8;">Nenhuma transferência registrada.</td></tr>`;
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
                    const datasOp = `
                        <div style="font-size:0.78rem; color:#fbbf24;">Saída: <strong>${t.data_saida_origem ? P.formatarDataBR(t.data_saida_origem) : "-"}</strong></div>
                        <div style="font-size:0.78rem; color:#4ade80;">Entrada: <strong>${t.data_chegada_destino ? P.formatarDataBR(t.data_chegada_destino) : "-"}</strong></div>`;

                    return `
                        <tr>
                            <td><strong style="color:#fff;">${t.placa}</strong><div style="font-size:0.75rem;color:#94a3b8;">${t.tipo_veiculo || ""}</div></td>
                            <td><span class="badge-filial">${origem}</span> <i class="fas fa-arrow-right" style="color:#c084fc;margin:0 4px;"></i> <span class="badge-filial">${destino}</span></td>
                            <td style="white-space:nowrap;">${datasOp}</td>
                            <td>
                                <strong style="color:#e2e8f0;">${t.usuario_envio || "-"}</strong>
                                <div style="font-size:0.74rem;color:#94a3b8;">${ctx.formatarDataHoraBR(t.data_envio)}</div>
                            </td>
                            <td>
                                <strong style="color:#e2e8f0;">${t.usuario_aceite || "-"}</strong>
                                <div style="font-size:0.74rem;color:#94a3b8;">${t.data_aceite ? ctx.formatarDataHoraBR(t.data_aceite) : "-"}</div>
                            </td>
                            <td>${badgeMap[t.status] || t.status}</td>
                            <td style="font-size:0.82rem; color:#cbd5e1;">${obs}</td>
                        </tr>`;
                }).join("");
            }

            document.getElementById("modalHistoricoTransferencias").style.display = "flex";
        };

        window.transferirFilialVeiculo = async function (placa, filialId, veiculoId = null) {
            const v = ctx.encontrarVeiculo(placa, filialId, veiculoId);
            if (!v) return;

            if (v.ativo === false) {
                return Swal.fire({
                    icon: "warning",
                    title: "Veículo Inativo",
                    text: "Apenas veículos ativos podem ser transferidos.",
                    background: "#1e293b",
                    color: "#f8fafc"
                });
            }

            const jaPendente = ctx.getListaTransferencias().find(
                t => t.status === "PENDENTE" && P.normalizarPlaca(t.placa) === P.normalizarPlaca(v.placa)
            );
            if (jaPendente) {
                return Swal.fire({
                    icon: "warning",
                    title: "Transferência já pendente",
                    text: `A placa ${v.placa} já possui uma solicitação de transferência aguardando aceite.`,
                    background: "#1e293b",
                    color: "#f8fafc"
                });
            }

            const mapaFiliais = ctx.getMapaFiliais();
            const opcoes = Object.entries(mapaFiliais).filter(([id]) => String(id) !== String(v.filial_id));
            if (opcoes.length === 0) {
                return Swal.fire({ icon: "info", title: "Sem filiais disponíveis", background: "#1e293b", color: "#f8fafc" });
            }

            const filialAtualNome = mapaFiliais[v.filial_id] || `Filial ${v.filial_id}`;
            const hojeISO = new Date().toISOString().split("T")[0];

            const { value: formValues } = await Swal.fire({
                title: '<span style="color:#f8fafc; font-size:1.25rem;">Solicitar Transferência de Filial</span>',
                html: `
                    <div style="text-align:left; margin-top:10px;">
                        <div style="background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px 14px; margin-bottom:14px;">
                            <div style="font-size:0.85rem; color:#94a3b8;">Placa: <strong style="color:#fff;">${v.placa}</strong></div>
                            <div style="font-size:0.85rem; color:#94a3b8;">Filial atual: <strong style="color:#60a5fa;">${filialAtualNome}</strong></div>
                            <div style="font-size:0.78rem; color:#c084fc; margin-top:6px;">
                                <i class="fas fa-info-circle"></i> Ao ser aceita, esta filial manterá o histórico com status <strong>Transferido</strong> (inativo) até a Data Fim informada, e a nova filial receberá um novo cadastro a partir da data de chegada.
                            </div>
                        </div>
                        <label style="display:block; color:#cbd5e1; font-size:0.85rem; margin-bottom:6px;">Filial de Destino <span style="color:#ef4444;">*</span></label>
                        <select id="swalSelectFilialDestino" style="width:100%; padding:10px 12px; background-color:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; margin-bottom:12px;">
                            <option value="">Selecione a filial de destino...</option>
                            ${opcoes.map(([id, nome]) => `<option value="${id}">${nome}</option>`).join("")}
                        </select>
                        <label style="display:block; color:#cbd5e1; font-size:0.85rem; margin-bottom:6px;">Data Fim na Filial Atual (Último dia na operação) <span style="color:#ef4444;">*</span></label>
                        <input type="date" id="swalDataSaidaOrigem" value="${hojeISO}" style="width:100%; padding:10px 12px; background-color:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; margin-bottom:12px; box-sizing:border-box;" />
                        <label style="display:block; color:#cbd5e1; font-size:0.85rem; margin-bottom:6px;">Motivo / Observação (Opcional)</label>
                        <input type="text" id="swalMotivoTransf" placeholder="Ex: Remanejamento operacional..." style="width:100%; padding:10px 12px; background-color:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; box-sizing:border-box;" />
                    </div>`,
                showCancelButton: true,
                confirmButtonText: "Enviar Solicitação",
                cancelButtonText: "Cancelar",
                confirmButtonColor: "#a855f7",
                background: "#1e293b",
                color: "#f8fafc",
                preConfirm: () => {
                    const destino = document.getElementById("swalSelectFilialDestino")?.value;
                    const dataSaida = document.getElementById("swalDataSaidaOrigem")?.value;
                    const motivo = (document.getElementById("swalMotivoTransf")?.value || "").trim();
                    if (!destino) return Swal.showValidationMessage("Selecione a filial de destino.");
                    if (!dataSaida) return Swal.showValidationMessage("Informe a Data Fim na filial atual.");
                    return { destino: parseInt(destino, 10), dataSaida, motivo };
                }
            });

            if (!formValues) return;

            try {
                const sb = ctx.getSupabaseClient();
                const { error } = await sb.from("frotas_transferencias").insert([{
                    frota_documento_id: v.id ? String(v.id) : null,
                    placa: v.placa,
                    tipo_veiculo: v.tipo_veiculo || "",
                    filial_origem_id: parseInt(v.filial_id, 10),
                    filial_destino_id: formValues.destino,
                    status: "PENDENTE",
                    data_saida_origem: formValues.dataSaida,
                    motivo_envio: formValues.motivo || null,
                    usuario_envio: ctx.getUsuarioAtualNome(),
                    data_envio: new Date().toISOString()
                }]);
                if (error) throw error;

                await ctx.carregarListaVeiculos();
                const destinoNome = mapaFiliais[formValues.destino] || `Filial ${formValues.destino}`;
                Swal.fire({
                    icon: "success",
                    title: "Solicitação Enviada!",
                    text: `${v.placa} aguardando aceite de ${destinoNome} (Data Fim origem: ${P.formatarDataBR(formValues.dataSaida)}).`,
                    timer: 2400,
                    showConfirmButton: false,
                    background: "#1e293b",
                    color: "#f8fafc"
                });
            } catch (err) {
                Swal.fire({ icon: "error", title: "Erro", text: err.message, background: "#1e293b", color: "#f8fafc" });
            }
        };

        window.aceitarTransferenciaFrota = async function (transfId) {
            const t = ctx.getListaTransferencias().find(x => String(x.id) === String(transfId));
            if (!t) return;

            const mapaFiliais = ctx.getMapaFiliais();
            const origemNome = mapaFiliais[t.filial_origem_id] || `Filial ${t.filial_origem_id}`;
            const destinoNome = mapaFiliais[t.filial_destino_id] || `Filial ${t.filial_destino_id}`;
            const hojeISO = new Date().toISOString().split("T")[0];
            const dataSaidaPadrao = ctx.normalizarDataISO(t.data_saida_origem) || hojeISO;
            const dataChegadaPadrao = somarUmDiaISO(dataSaidaPadrao);

            const { value: formValues } = await Swal.fire({
                title: `<span style="color:#f8fafc; font-size:1.2rem;">Aceitar Recebimento — ${t.placa}</span>`,
                html: `
                    <div style="text-align:left; margin-top:10px;">
                        <div style="background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px 14px; margin-bottom:14px; font-size:0.85rem; color:#cbd5e1;">
                            <div>Origem: <strong style="color:#60a5fa;">${origemNome}</strong></div>
                            <div>Destino: <strong style="color:#4ade80;">${destinoNome}</strong></div>
                            <div>Enviado por: <strong>${t.usuario_envio || "-"}</strong></div>
                            <div style="font-size:0.78rem; color:#fbbf24; margin-top:6px;">
                                <i class="fas fa-shield-alt"></i> O registro na origem ficará <strong>Inativo (Transferido)</strong> com Data Fim para preservar o histórico, e um novo cadastro será criado nesta filial iniciando na Data de Entrada abaixo.
                            </div>
                        </div>
                        <label style="display:block; color:#cbd5e1; font-size:0.85rem; margin-bottom:6px;">Data Fim na Filial de Origem (último dia na DM de lá) <span style="color:#ef4444;">*</span></label>
                        <input type="date" id="swalAceiteDataSaida" value="${dataSaidaPadrao}" style="width:100%; padding:10px 12px; background-color:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; margin-bottom:12px; box-sizing:border-box;" />

                        <label style="display:block; color:#cbd5e1; font-size:0.85rem; margin-bottom:6px;">Data de Entrada na Operação (chegada em ${destinoNome}) <span style="color:#ef4444;">*</span></label>
                        <input type="date" id="swalAceiteDataChegada" value="${dataChegadaPadrao}" style="width:100%; padding:10px 12px; background-color:#0f172a; color:#f8fafc; border:1px solid #475569; border-radius:8px; box-sizing:border-box;" />
                    </div>`,
                showCancelButton: true,
                confirmButtonText: "Sim, Aceitar e Receber",
                cancelButtonText: "Cancelar",
                confirmButtonColor: "#22c55e",
                background: "#1e293b",
                color: "#f8fafc",
                preConfirm: () => {
                    const dataSaida = document.getElementById("swalAceiteDataSaida")?.value;
                    const dataChegada = document.getElementById("swalAceiteDataChegada")?.value;
                    if (!dataSaida) return Swal.showValidationMessage("Informe a Data Fim na filial de origem.");
                    if (!dataChegada) return Swal.showValidationMessage("Informe a Data de Entrada na operação.");
                    if (dataChegada < dataSaida) {
                        return Swal.showValidationMessage("A Data de Entrada no destino não pode ser anterior à Data Fim na origem.");
                    }
                    return { dataSaida, dataChegada };
                }
            });

            if (!formValues) return;

            try {
                const sb = ctx.getSupabaseClient();
                const agora = new Date().toISOString();
                const usuarioRecebedor = ctx.getUsuarioAtualNome();

                // 1. Busca o registro de origem completo
                let qOrigem = sb.from("frotas_documentos").select("*");
                qOrigem = t.frota_documento_id
                    ? qOrigem.eq("id", t.frota_documento_id)
                    : qOrigem.eq("placa", t.placa).eq("filial_id", t.filial_origem_id).eq("ativo", true);
                const { data: origemList, error: errOrigem } = await qOrigem.limit(1);
                if (errOrigem) throw errOrigem;

                const origemDoc = origemList && origemList[0] ? origemList[0] : null;
                if (!origemDoc) {
                    throw new Error(`Cadastro da placa ${t.placa} não encontrado na filial de origem.`);
                }

                // 2. Encerra o ciclo na filial de origem (preserva histórico, inativa para não contabilizar na DM após data_fim)
                const motivoOrigem = `Transferido para ${destinoNome} (Saída: ${P.formatarDataBR(formValues.dataSaida)} | Entrada destino: ${P.formatarDataBR(formValues.dataChegada)})`;
                const { error: errEncerraOrigem } = await sb
                    .from("frotas_documentos")
                    .update({
                        ativo: false,
                        status_situacao: "TRANSFERIDO",
                        data_fim: formValues.dataSaida,
                        ultimo_dia_trabalho: formValues.dataSaida,
                        motivo_inativacao: motivoOrigem,
                        inativado_em: agora,
                        inativado_por: usuarioRecebedor,
                        atualizado_em: agora
                    })
                    .eq("id", origemDoc.id);
                if (errEncerraOrigem) throw errEncerraOrigem;

                // 3. Monta o novo registro para a filial de destino iniciando na data de chegada
                const novoRegistroDestino = {
                    filial_id: parseInt(t.filial_destino_id, 10),
                    tipo_veiculo: origemDoc.tipo_veiculo || t.tipo_veiculo || null,
                    apelido: origemDoc.apelido || null,
                    numero_go: origemDoc.numero_go || null,
                    data_entrada: formValues.dataChegada,
                    data_fim: null,
                    ultimo_dia_trabalho: null,
                    status_situacao: "ATIVO",
                    ativo: true,
                    motivo_inativacao: null,
                    inativado_em: null,
                    inativado_por: null,
                    placa: origemDoc.placa,
                    renavam: origemDoc.renavam || null,
                    exercicio: origemDoc.exercicio || null,
                    ano_fabricacao: origemDoc.ano_fabricacao || null,
                    ano_modelo: origemDoc.ano_modelo || null,
                    chassi: origemDoc.chassi || null,
                    marca_modelo: origemDoc.marca_modelo || null,
                    especie_tipo: origemDoc.especie_tipo || null,
                    cor: origemDoc.cor || null,
                    combustivel: origemDoc.combustivel || null,
                    numero_crv: origemDoc.numero_crv || null,
                    potencia: origemDoc.potencia || null,
                    peso_bruto: origemDoc.peso_bruto || null,
                    proprietario_nome: origemDoc.proprietario_nome || null,
                    cpf_cnpj: origemDoc.cpf_cnpj || null,
                    local_registro: origemDoc.local_registro || null,
                    uf: origemDoc.uf || "BA",
                    data_emissao: origemDoc.data_emissao || null,
                    pdf_url: origemDoc.pdf_url || null,
                    pdf_path: origemDoc.pdf_path || null,
                    atualizado_em: agora
                };

                let novoIdDestino = null;
                const { data: inserido, error: errInsert } = await sb
                    .from("frotas_documentos")
                    .insert([novoRegistroDestino])
                    .select("id")
                    .single();

                if (errInsert) {
                    // Fallback defensivo caso o índice único antigo (placa, filial_id) ainda não tenha sido migrado para índice parcial
                    if (errInsert.code === "23505") {
                        const { data: existenteDest, error: errBuscaDest } = await sb
                            .from("frotas_documentos")
                            .select("id, pdf_url, pdf_path")
                            .eq("placa", origemDoc.placa)
                            .eq("filial_id", parseInt(t.filial_destino_id, 10))
                            .limit(1);
                        if (errBuscaDest) throw errBuscaDest;

                        if (existenteDest && existenteDest[0]) {
                            const payloadFallback = { ...novoRegistroDestino };
                            if (!payloadFallback.pdf_url && existenteDest[0].pdf_url) {
                                payloadFallback.pdf_url = existenteDest[0].pdf_url;
                                payloadFallback.pdf_path = existenteDest[0].pdf_path;
                            }
                            const { error: errUpdDest } = await sb
                                .from("frotas_documentos")
                                .update(payloadFallback)
                                .eq("id", existenteDest[0].id);
                            if (errUpdDest) throw errUpdDest;
                            novoIdDestino = existenteDest[0].id;
                        } else {
                            throw errInsert;
                        }
                    } else {
                        throw errInsert;
                    }
                } else {
                    novoIdDestino = inserido?.id || null;
                }

                // 4. Finaliza o registro da transferência
                const { error: errTr } = await sb.from("frotas_transferencias").update({
                    status: "ACEITA",
                    data_saida_origem: formValues.dataSaida,
                    data_chegada_destino: formValues.dataChegada,
                    usuario_aceite: usuarioRecebedor,
                    data_aceite: agora
                }).eq("id", t.id);
                if (errTr) throw errTr;

                // 5. Registra auditoria na origem (saída) e no destino (entrada)
                await ctx.registrarHistoricoVeiculo(
                    { id: origemDoc.id, placa: t.placa, filial_id: t.filial_origem_id },
                    "TRANSFERENCIA_SAIDA",
                    {
                        filial_id: t.filial_origem_id,
                        ultimo_dia_trabalho: formValues.dataSaida,
                        motivo: `Transferido de "${origemNome}" para "${destinoNome}" | Data Fim: ${P.formatarDataBR(formValues.dataSaida)} | Enviado por: ${t.usuario_envio} | Aceito por: ${usuarioRecebedor}`
                    }
                );

                await ctx.registrarHistoricoVeiculo(
                    { id: novoIdDestino, placa: t.placa, filial_id: t.filial_destino_id },
                    "TRANSFERENCIA_ENTRADA",
                    {
                        filial_id: t.filial_destino_id,
                        motivo: `Recebido em "${destinoNome}" vindo de "${origemNome}" | Data Entrada: ${P.formatarDataBR(formValues.dataChegada)} | Aceito por: ${usuarioRecebedor}`
                    }
                );

                await ctx.carregarListaVeiculos();
                Swal.fire({
                    icon: "success",
                    title: "Recebimento Confirmado!",
                    text: `${t.placa} encerrada em ${origemNome} (${P.formatarDataBR(formValues.dataSaida)}) e ativa em ${destinoNome} a partir de ${P.formatarDataBR(formValues.dataChegada)}.`,
                    timer: 2600,
                    showConfirmButton: false,
                    background: "#1e293b",
                    color: "#f8fafc"
                });
            } catch (err) {
                Swal.fire({ icon: "error", title: "Erro ao Aceitar", text: err.message, background: "#1e293b", color: "#f8fafc" });
            }
        };

        window.recusarTransferenciaFrota = async function (transfId) {
            const t = ctx.getListaTransferencias().find(x => String(x.id) === String(transfId));
            if (!t) return;

            const { value: motivo, isConfirmed } = await Swal.fire({
                title: `Recusar transferência de ${t.placa}?`,
                input: "text",
                inputPlaceholder: "Informe o motivo da recusa...",
                icon: "warning",
                showCancelButton: true,
                confirmButtonText: "Confirmar Recusa",
                cancelButtonText: "Cancelar",
                confirmButtonColor: "#ef4444",
                background: "#1e293b",
                color: "#f8fafc",
                inputValidator: v => !v?.trim() ? "Informe o motivo da recusa." : null
            });
            if (!isConfirmed) return;

            try {
                const sb = ctx.getSupabaseClient();
                const { error } = await sb.from("frotas_transferencias").update({
                    status: "RECUSADA",
                    motivo_recusa: motivo.trim(),
                    usuario_aceite: ctx.getUsuarioAtualNome(),
                    data_aceite: new Date().toISOString()
                }).eq("id", t.id);
                if (error) throw error;

                await ctx.carregarListaVeiculos();
                Swal.fire({ icon: "info", title: "Transferência Recusada", text: `${t.placa} permaneceu na filial de origem.`, timer: 1800, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
            } catch (err) {
                Swal.fire({ icon: "error", title: "Erro", text: err.message, background: "#1e293b", color: "#f8fafc" });
            }
        };

        window.cancelarTransferenciaFrota = async function (transfId) {
            const t = ctx.getListaTransferencias().find(x => String(x.id) === String(transfId));
            if (!t) return;

            const { isConfirmed } = await Swal.fire({
                title: `Cancelar envio de ${t.placa}?`,
                icon: "warning",
                showCancelButton: true,
                confirmButtonText: "Sim, Cancelar",
                cancelButtonText: "Voltar",
                confirmButtonColor: "#ef4444",
                background: "#1e293b",
                color: "#f8fafc"
            });
            if (!isConfirmed) return;

            try {
                const sb = ctx.getSupabaseClient();
                const { error } = await sb.from("frotas_transferencias").update({
                    status: "CANCELADA",
                    usuario_aceite: ctx.getUsuarioAtualNome(),
                    data_aceite: new Date().toISOString()
                }).eq("id", t.id);
                if (error) throw error;

                await ctx.carregarListaVeiculos();
                Swal.fire({ icon: "success", title: "Cancelada!", timer: 1400, showConfirmButton: false, background: "#1e293b", color: "#f8fafc" });
            } catch (err) {
                Swal.fire({ icon: "error", title: "Erro", text: err.message, background: "#1e293b", color: "#f8fafc" });
            }
        };

        return {
            carregarTransferencias,
            renderizarPainelTransferenciasPendentes
        };
    }

    window.FrotaCadastrosTransferencias = { bind };
})();