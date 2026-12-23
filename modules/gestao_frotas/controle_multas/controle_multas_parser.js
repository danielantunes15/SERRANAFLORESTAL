// ==================== modules/gestao_frotas/controle_multas/controle_multas_parser.js ====================
(function () {
    'use strict';

    const normalizarPlaca = (p) => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const fmtMoeda = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

    function fmtDataBR(iso) {
        if (!iso) return '-';
        const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
        return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
    }

    function dataBRParaISO(br) {
        if (!br) return null;
        const m = String(br).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
    }

    function limparValorMonetario(str) {
        if (typeof str === 'number') return str;
        if (!str) return 0;
        const n = parseFloat(String(str).replace(/R\$/gi, '').replace(/\s+/g, '').replace(/\./g, '').replace(',', '.'));
        return isNaN(n) ? 0 : n;
    }

    function limparCampoPdf(v) {
        if (!v) return '';
        const s = String(v).replace(/\s+/g, ' ').trim();
        return /^(n[aã]o\s+dispon[ií]vel|n[aã]o\s+se\s+aplica|n\/a|-)$/i.test(s) ? '' : s;
    }

    function escHtml(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function normalizarHora(horaStr) {
        const m = String(horaStr || '').match(/(\d{1,2}):(\d{2})/);
        return m ? `${String(m[1]).padStart(2, '0')}:${m[2]}:00` : '12:00:00';
    }

    function isHorarioNoturno(horaStr) {
        const m = String(horaStr || '').match(/(\d{1,2}):(\d{2})/);
        if (!m) return null;
        const h = parseInt(m[1], 10);
        return h >= 18 || h < 6;
    }

    function buscarColaboradorPorNomeOuId(motoristas, id, nome) {
        if (!Array.isArray(motoristas)) return null;
        if (id) {
            const porId = motoristas.find(c => String(c.id) === String(id));
            if (porId) return porId;
        }
        if (nome) {
            const alvo = String(nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
            const exato = motoristas.find(c => String(c.nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase() === alvo);
            if (exato) return exato;
        }
        return null;
    }

    // ==================== DETECÇÃO DE EXCESSO DE PESO ====================
    const CODIGOS_EXCESSO_PESO = new Set([
        '6831', '6832', '6833', '6840', '6858', '6866', '6874',
        '6882', '6890', '6904', '6912', '6920', '6939', '6947'
    ]);

    function isInfracaoExcessoPeso(codigo, descricao) {
        const codLimpo = String(codigo || '').replace(/\D/g, '').slice(0, 4);
        if (codLimpo && CODIGOS_EXCESSO_PESO.has(codLimpo)) return true;
        const descNorm = String(descricao || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
        return /(EXCESSO\s+DE\s+PESO|PESO\s+BRUTO|PESO\s+POR\s+EIXO|PESO\s+DECLARADO|CAPACIDADE\s+MAXIMA\s+DE\s+TRACAO|\bPBT\b|\bPBTC\b|\bCMT\b|BALANCA|PESAGEM)/.test(descNorm);
    }

    // ==================== 1. VALIDAÇÃO DE OPERAÇÃO POR FILIAL E PERÍODO ====================
    function verificarVeiculoNaOperacao(placaBruta, dataInfracaoISO, listaVeiculos, mapaFiliais, filialRestrita = null) {
        const placa = normalizarPlaca(placaBruta);
        if (!placa) return { pertence: false, veiculo: null, filial_id: null, motivo: 'Placa não informada' };

        const todosDaPlaca = (listaVeiculos || []).filter(v => normalizarPlaca(v.placa) === placa);
        if (!todosDaPlaca.length) return { pertence: false, veiculo: null, filial_id: null, motivo: 'Placa não cadastrada em Cadastros/Documentos' };

        const registrosPlaca = filialRestrita
            ? todosDaPlaca.filter(v => String(v.filial_id) === String(filialRestrita))
            : todosDaPlaca;

        if (!registrosPlaca.length) {
            const nomeFilialUser = mapaFiliais[filialRestrita] || `Filial ${filialRestrita}`;
            return { pertence: false, veiculo: null, filial_id: null, motivo: `Placa de outra filial (não pertence à operação de ${nomeFilialUser})` };
        }

        if (!dataInfracaoISO) {
            const ativo = registrosPlaca.find(v => v.ativo !== false) || registrosPlaca[0];
            const nomeFil = mapaFiliais[ativo.filial_id] || `Filial ${ativo.filial_id || '-'}`;
            return { pertence: true, veiculo: ativo, filial_id: ativo.filial_id, motivo: `Cadastrado em ${nomeFil} (sem data da infração)` };
        }

        const dtInf = String(dataInfracaoISO).slice(0, 10);
        const matchPeriodo = registrosPlaca.find(v => {
            const inicio = String(v.data_entrada || '2000-01-01').slice(0, 10);
            const fim = v.data_fim || v.ultimo_dia_trabalho ? String(v.data_fim || v.ultimo_dia_trabalho).slice(0, 10) : '2999-12-31';
            return dtInf >= inicio && dtInf <= fim;
        });

        if (matchPeriodo) {
            const nomeFil = mapaFiliais[matchPeriodo.filial_id] || `Filial ${matchPeriodo.filial_id || '-'}`;
            const iniBR = fmtDataBR(matchPeriodo.data_entrada);
            const fimBR = matchPeriodo.data_fim || matchPeriodo.ultimo_dia_trabalho ? fmtDataBR(matchPeriodo.data_fim || matchPeriodo.ultimo_dia_trabalho) : 'Atual';
            return { pertence: true, veiculo: matchPeriodo, filial_id: matchPeriodo.filial_id, motivo: `Na operação (${nomeFil}: ${iniBR} até ${fimBR})` };
        }

        return { pertence: false, veiculo: null, filial_id: null, motivo: `Fora do período de operação (Infração em ${fmtDataBR(dtInf)} fora das datas cadastradas)` };
    }

    // ==================== 2. RASTREIO HISTÓRICO (FROTA LEVE + CARRETA/ENGATE + ESCALA) ====================
    async function resolverCavaloDaCarreta(sb, placaCarreta, dataHoraISO) {
        try {
            const { data: logs } = await sb
                .from('frota_engates_compartimentos_log')
                .select('cavalo_placa, acao, data_movimentacao, numero_go')
                .eq('placa_compartimento', placaCarreta)
                .lte('data_movimentacao', dataHoraISO)
                .order('data_movimentacao', { ascending: false })
                .limit(1);

            if (logs && logs.length > 0 && logs[0].acao === 'ENGATE' && logs[0].cavalo_placa) {
                return { cavalo: normalizarPlaca(logs[0].cavalo_placa), detalhe: `Carreta ${placaCarreta} engatada no cavalo ${logs[0].cavalo_placa} (GO ${logs[0].numero_go || '-'})` };
            }

            const { data: ativos } = await sb
                .from('frota_engates')
                .select('cavalo_placa, numero_go')
                .eq('status', 'ENGATADO')
                .or(`compartimento_1.eq.${placaCarreta},compartimento_2.eq.${placaCarreta},compartimento_3.eq.${placaCarreta}`)
                .limit(1);

            if (ativos && ativos.length > 0 && ativos[0].cavalo_placa) {
                return { cavalo: normalizarPlaca(ativos[0].cavalo_placa), detalhe: `Carreta ${placaCarreta} vinculada ao cavalo ${ativos[0].cavalo_placa} (GO ${ativos[0].numero_go || '-'})` };
            }
        } catch (e) { console.warn('[MultasParser] Aviso engate:', e.message); }
        return null;
    }

    async function sugerirCondutorFrotaLeve(sb, placa, dataISO, horaStr, motoristas, veiculoDocId = null) {
        const dtAlvo = `${dataISO}T${normalizarHora(horaStr)}`;
        const dtIniDia = `${dataISO}T00:00:00`;
        const dtFimDia = `${dataISO}T23:59:59`;

        // 1) Diário de Bordo / Portaria
        try {
            const { data: movs } = await sb
                .from('frotas_leves_movimentacoes')
                .select('condutor_atual, motorista_fixo, destino, data_saida, data_retorno, tipo_utilizacao, placa')
                .ilike('placa', `%${placa}%`)
                .lte('data_saida', dtFimDia)
                .order('data_saida', { ascending: false })
                .limit(15);

            const movsPlaca = (movs || []).filter(m => normalizarPlaca(m.placa) === placa);
            if (movsPlaca.length) {
                const exato = movsPlaca.find(m => m.data_saida <= dtAlvo && (!m.data_retorno || m.data_retorno >= dtAlvo));
                const doDia = exato || movsPlaca.find(m => String(m.data_saida || '').startsWith(dataISO));
                if (doDia?.condutor_atual) {
                    const colab = buscarColaboradorPorNomeOuId(motoristas, null, doDia.condutor_atual);
                    return {
                        sugestao_condutor_nome: colab?.nome || doDia.condutor_atual,
                        sugestao_colaborador_id: colab?.id || null,
                        sugestao_origem: 'FROTA_LEVE_MOV',
                        sugestao_detalhe: `Diário de Bordo (${doDia.tipo_utilizacao || 'Saída'}): ${doDia.condutor_atual}${doDia.destino ? ' — ' + doDia.destino : ''}`,
                        sugestao_cavalo_placa: null
                    };
                }
            }
        } catch (e) { console.warn('[MultasParser] Aviso frotas_leves_movimentacoes:', e.message); }

        // 2) Checklist do dia
        try {
            const { data: chks } = await sb
                .from('frotas_leves_checklists')
                .select('motorista, data_hora, placa')
                .ilike('placa', `%${placa}%`)
                .gte('data_hora', dtIniDia)
                .lte('data_hora', dtFimDia)
                .order('data_hora', { ascending: false })
                .limit(5);

            const chkValido = (chks || []).find(c => normalizarPlaca(c.placa) === placa && c.motorista);
            if (chkValido) {
                const colab = buscarColaboradorPorNomeOuId(motoristas, null, chkValido.motorista);
                return {
                    sugestao_condutor_nome: colab?.nome || chkValido.motorista,
                    sugestao_colaborador_id: colab?.id || null,
                    sugestao_origem: 'FROTA_LEVE_CHECKLIST',
                    sugestao_detalhe: `Checklist Frota Leve preenchido no dia por ${chkValido.motorista}`,
                    sugestao_cavalo_placa: null
                };
            }
        } catch (e) { console.warn('[MultasParser] Aviso frotas_leves_checklists:', e.message); }

        // 3) Motorista Fixo configurado (busca segura sem maybeSingle)
        try {
            const { data: cfgs } = await sb
                .from('frotas_leves_config')
                .select('frota_documento_id, placa, regime_uso, motorista_fixo, setor_responsavel, atualizado_em')
                .order('atualizado_em', { ascending: false })
                .limit(200);

            const cfg = (cfgs || []).find(c =>
                ((veiculoDocId && String(c.frota_documento_id) === String(veiculoDocId)) || normalizarPlaca(c.placa) === placa) &&
                String(c.regime_uso || '').toUpperCase() === 'FIXO' &&
                String(c.motorista_fixo || '').trim() !== ''
            );

            if (cfg) {
                const colab = buscarColaboradorPorNomeOuId(motoristas, null, cfg.motorista_fixo);
                return {
                    sugestao_condutor_nome: colab?.nome || cfg.motorista_fixo.trim(),
                    sugestao_colaborador_id: colab?.id || null,
                    sugestao_origem: 'FROTA_LEVE_FIXO',
                    sugestao_detalhe: `Motorista Fixo do veículo${cfg.setor_responsavel ? ' (' + cfg.setor_responsavel + ')' : ''}`,
                    sugestao_cavalo_placa: null
                };
            }
        } catch (e) { console.warn('[MultasParser] Aviso frotas_leves_config:', e.message); }

        return null;
    }

    async function sugerirCondutorPesado(sb, placaCavalo, dataISO, horaStr, motoristas, detalheEngate = '') {
        const prefixo = detalheEngate ? `${detalheEngate} → ` : '';
        const noite = isHorarioNoturno(horaStr);

        try {
            const { data: bhs } = await sb.from('rh_banco_horas').select('motorista_id, caminhao_placa, turno').eq('data_extra', dataISO).ilike('caminhao_placa', `%${placaCavalo}%`).limit(5);
            if (bhs && bhs.length) {
                const colab = buscarColaboradorPorNomeOuId(motoristas, bhs[0].motorista_id, null);
                if (colab) return { sugestao_condutor_nome: colab.nome, sugestao_colaborador_id: colab.id, sugestao_origem: 'BANCO_HORAS', sugestao_detalhe: `${prefixo}Alocado em Extra (BH) em ${fmtDataBR(dataISO)}`, sugestao_cavalo_placa: placaCavalo };
            }
        } catch (e) { console.warn('[MultasParser] Aviso rh_banco_horas:', e.message); }

        try {
            const { data: escs } = await sb.from('escalas').select('motorista_id, caminhao, turno').eq('data', dataISO).ilike('caminhao', `%${placaCavalo}%`).limit(5);
            if (escs && escs.length) {
                const colab = buscarColaboradorPorNomeOuId(motoristas, escs[0].motorista_id, null);
                if (colab) return { sugestao_condutor_nome: colab.nome, sugestao_colaborador_id: colab.id, sugestao_origem: 'ESCALA_MANUAL', sugestao_detalhe: `${prefixo}Escalado na Escala CCOL (${escs[0].turno || 'Turno'}) em ${fmtDataBR(dataISO)}`, sugestao_cavalo_placa: placaCavalo };
            }
        } catch (e) { console.warn('[MultasParser] Aviso escalas:', e.message); }

        try {
            const { data: rhEscs } = await sb.from('rh_escalas').select('colaborador_id, status, turno, observacao').eq('data', dataISO).ilike('observacao', `%${placaCavalo}%`).limit(6);
            if (rhEscs && rhEscs.length) {
                let escolhido = rhEscs[0];
                if (noite !== null && rhEscs.length > 1) {
                    const matchTurno = rhEscs.find(r => noite ? r.status === 'N' : r.status === 'D');
                    if (matchTurno) escolhido = matchTurno;
                }
                const colab = buscarColaboradorPorNomeOuId(motoristas, escolhido.colaborador_id, null);
                if (colab) return { sugestao_condutor_nome: colab.nome, sugestao_colaborador_id: colab.id, sugestao_origem: 'RH_ESCALAS', sugestao_detalhe: `${prefixo}Escala RH (${escolhido.status || ''} ${escolhido.turno || ''}) em ${fmtDataBR(dataISO)}`, sugestao_cavalo_placa: placaCavalo };
            }
        } catch (e) { console.warn('[MultasParser] Aviso rh_escalas:', e.message); }

        if (detalheEngate) {
            return { sugestao_condutor_nome: null, sugestao_colaborador_id: null, sugestao_origem: 'ENGATE_SEM_ESCALA', sugestao_detalhe: `${detalheEngate} (sem motorista localizado na escala)`, sugestao_cavalo_placa: placaCavalo };
        }
        return null;
    }

    async function sugerirCondutorPorHistorico(sb, dadosMulta, listaVeiculos, motoristas) {
        const placa = normalizarPlaca(dadosMulta?.placa);
        const dataISO = dadosMulta?.data_infracao ? String(dadosMulta.data_infracao).slice(0, 10) : null;
        if (!sb || !placa || !dataISO) return null;

        const horaStr = dadosMulta?.hora_infracao || '';
        const dtHoraISO = `${dataISO}T${normalizarHora(horaStr)}`;
        const veic = (listaVeiculos || []).find(v => normalizarPlaca(v.placa) === placa);
        const tipoCat = String(veic?.tipo_veiculo || dadosMulta?.especie_veiculo || '').toUpperCase();

        if (tipoCat.includes('LEVE') || tipoCat.includes('PASSAGEIRO')) {
            const sugLeve = await sugerirCondutorFrotaLeve(sb, placa, dataISO, horaStr, motoristas, veic?.id);
            if (sugLeve) return sugLeve;
        }

        if (/SEMI|CARRETA|REBOQUE|TRITREM|BITREM|RODOTREM|PRANCHA/.test(tipoCat)) {
            const eng = await resolverCavaloDaCarreta(sb, placa, dtHoraISO);
            if (eng?.cavalo) return await sugerirCondutorPesado(sb, eng.cavalo, dataISO, horaStr, motoristas, eng.detalhe);
            return null;
        }

        const sugPesado = await sugerirCondutorPesado(sb, placa, dataISO, horaStr, motoristas, '');
        if (sugPesado) return sugPesado;
        return await sugerirCondutorFrotaLeve(sb, placa, dataISO, horaStr, motoristas, veic?.id);
    }

    // ==================== 3. PARSER DE PDF SENATRAN ====================
    function extrairDadosMultaSENATRAN(textoBruto, nomeArquivo = '', listaVeiculos = [], mapaFiliais = {}, filialUsuario = null) {
        const linhas = String(textoBruto || '').split(/\r?\n/).map(l => l.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
        const textoUnico = linhas.join('\n');
        const tipoNotificacao = /NOTIFICA[ÇC][ÃA]O\s+DE\s+AUTUA[ÇC][ÃA]O/i.test(textoUnico) ? 'AUTUACAO' : 'PENALIDADE';

        const rotulos = [
            'CÓDIGO DO ÓRGÃO AUTUADOR', 'ÓRGÃO AUTUADOR', 'CÓDIGO DO ÓRGÃO COMPETENTE', 'ÓRGÃO COMPETENTE',
            'IDENTIFICAÇÃO DO AUTO DE INFRAÇÃO', 'DATA DA NOTIFICAÇÃO', 'DATA LIMITE PARA INTERPOSIÇÃO',
            'DATA DE VENCIMENTO', 'DATA LIMITE PARA IDENTIFICAÇÃO', 'PLACA', 'ESPÉCIE', 'PAÍS',
            'MARCA/MODELO/VERSÃO', 'NOME', 'CNH', 'DOC', 'UF/PAÍS', 'CPF/CNPJ', 'LOCAL DA INFRAÇÃO',
            'DATA', 'HORA', 'CÓDIGO DO MUNICÍPIO', 'NOME DO MUNICÍPIO', 'UF', 'CÓDIGO DA INFRAÇÃO',
            'DESDOBRAMENTO', 'VALOR DA MULTA', 'DESCRIÇÃO DA INFRAÇÃO', 'MEDIÇÃO REALIZADA',
            'VALOR CONSIDERADO', 'LIMITE REGULAMENTADO', 'NÚMERO RENAINF', 'NÚMERO RENAINF MULTA ORIGINAL',
            'NOME DO PROPRIETÁRIO', 'OBSERVAÇÕES', 'EMBARCADOR/TRANSPORTADOR', 'IDENTIFICAÇÃO DO',
            'NÚMERO DO EQUIPAMENTO', 'MENSAGEM SENATRAN', 'REGISTRO FOTOGRÁFICO'
        ];
        const ehRotulo = (linha) => { const u = linha.toUpperCase(); return rotulos.some(r => u === r || u.startsWith(r + ' ') || u.startsWith(r + '(')); };

        const pegarApos = (rx, maxLinhas = 1, ocorrencia = 0) => {
            let count = 0;
            for (let i = 0; i < linhas.length; i++) {
                if (rx.test(linhas[i])) {
                    if (count < ocorrencia) { count++; continue; }
                    const resto = linhas[i].replace(rx, '').replace(/^[:\s-]+/, '').trim();
                    if (resto && !/^\(?N[ÚU]MERO\s+DO\s+AIT\)?$/i.test(resto) && !/DESCONTO\)?$/i.test(resto)) return limparCampoPdf(resto);
                    const partes = [];
                    for (let j = i + 1; j < linhas.length && partes.length < maxLinhas; j++) {
                        if (/^DESCONTO\)$/i.test(linhas[j])) continue;
                        if (ehRotulo(linhas[j])) break;
                        partes.push(linhas[j]);
                    }
                    return limparCampoPdf(partes.join(' '));
                }
            }
            return '';
        };
        const pegarRx = (rx) => { const m = textoUnico.match(rx); return m && m[1] ? limparCampoPdf(m[1]) : ''; };

        let numeroAit = pegarApos(/^IDENTIFICA[ÇC][ÃA]O\s+DO\s+AUTO\s+DE\s+INFRA[ÇC][ÃA]O.*$/i, 1) || pegarRx(/AUTO\s+DE\s+INFRA[ÇC][ÃA]O[^\n]*\n([A-Z0-9\-\/]+)/i);
        if (!numeroAit && nomeArquivo) { const mArq = nomeArquivo.match(/^([A-Z]{2}\d{5,12})/i); if (mArq) numeroAit = mArq[1].toUpperCase(); }

        const placa = normalizarPlaca(pegarApos(/^PLACA$/i, 1) || pegarRx(/\bPLACA[\s\n]+([A-Z]{3}\d[A-Z0-9]\d{2})\b/i));
        const dataInfracao = dataBRParaISO(pegarApos(/^DATA$/i, 1));
        const horaInfracao = pegarApos(/^HORA$/i, 1);
        const valorMulta = limparValorMonetario(pegarApos(/^VALOR\s+DA\s+MULTA$/i, 1) || pegarRx(/VALOR\s+DA\s+MULTA[\s\n]+(R\$\s*[\d\.,]+)/i));
        const codInfracao = pegarApos(/^C[ÓO]DIGO\s+DA\s+INFRA[ÇC][ÃA]O$/i, 1);
        const descricaoInfracao = pegarApos(/^DESCRI[ÇC][ÃA]O\s+DA\s+INFRA[ÇC][ÃA]O$/i, 3);
        const ehExcessoPeso = isInfracaoExcessoPeso(codInfracao, descricaoInfracao);

        let gravidade = 'MEDIA', pontos = 4;
        if (valorMulta >= 290) { gravidade = 'GRAVISSIMA'; pontos = 7; }
        else if (valorMulta >= 190) { gravidade = 'GRAVE'; pontos = 5; }
        else if (valorMulta >= 125) { gravidade = 'MEDIA'; pontos = 4; }
        else if (valorMulta > 0) { gravidade = 'LEVE'; pontos = 3; }

        const checkOp = verificarVeiculoNaOperacao(placa, dataInfracao, listaVeiculos, mapaFiliais, filialUsuario);
        const condutorNome = pegarApos(/^NOME$/i, 1, 0);

        let equipamento = '', agente = '';
        const idxRenOrig = linhas.findIndex(l => /^N[ÚU]MERO\s+RENAINF\s+MULTA\s+ORIGINAL$/i.test(l));
        const idxProp = linhas.findIndex(l => /^NOME\s+DO\s+PROPRIET[ÁA]RIO$/i.test(l));
        if (idxRenOrig !== -1 && idxProp > idxRenOrig + 1) {
            const entre = linhas.slice(idxRenOrig + 2, idxProp).filter(l => !ehRotulo(l));
            if (entre[0]) equipamento = limparCampoPdf(entre[0]);
            if (entre[1]) agente = limparCampoPdf(entre[1]);
        }

        const mObs = textoUnico.match(/A\s+INFRA[ÇC][ÃA]O\s+FOI[\s\S]*?(?=Gerado\s+em|$)/i);

        return {
            tipo_notificacao: tipoNotificacao,
            numero_ait: (numeroAit || '').toUpperCase(),
            codigo_orgao_autuador: pegarApos(/^C[ÓO]DIGO\s+DO\s+[ÓO]RG[ÃA]O\s+AUTUADOR$/i, 1) || pegarRx(/C[ÓO]DIGO\s+DO\s+[ÓO]RG[ÃA]O\s+AUTUADOR[\s\n]+(\d{4,10})/i),
            orgao_autuador: pegarApos(/^[ÓO]RG[ÃA]O\s+AUTUADOR$/i, 2),
            codigo_orgao_competente: pegarApos(/^C[ÓO]DIGO\s+DO\s+[ÓO]RG[ÃA]O\s+COMPETENTE$/i, 1),
            orgao_competente: pegarApos(/^[ÓO]RG[ÃA]O\s+COMPETENTE$/i, 2),
            numero_renainf: pegarApos(/^N[ÚU]MERO\s+RENAINF$/i, 1),
            numero_renainf_original: pegarApos(/^N[ÚU]MERO\s+RENAINF\s+MULTA\s+ORIGINAL$/i, 1),
            data_infracao: dataInfracao,
            hora_infracao: horaInfracao,
            data_notificacao: dataBRParaISO(pegarApos(/^DATA\s+DA\s+NOTIFICA[ÇC][ÃA]O\s+DA\s+(PENALIDADE|AUTUA[ÇC][ÃA]O)$/i, 1)),
            data_limite_recurso: dataBRParaISO(pegarApos(/^DATA\s+LIMITE\s+PARA\s+INTERPOSI[ÇC][ÃA]O\s+DE\s+(RECURSO|DEFESA\s+PR[ÉE]VIA)$/i, 1)),
            data_vencimento: dataBRParaISO(pegarApos(/^DATA\s+DE\s+VENCIMENTO\s+DA\s+PENALIDADE.*$/i, 1)),
            data_limite_indicacao: dataBRParaISO(pegarApos(/^DATA\s+LIMITE\s+PARA\s+IDENTIFICA[ÇC][ÃA]O\s+DO\s+CONDUTOR.*$/i, 1)),
            placa,
            especie_veiculo: pegarApos(/^ESP[ÉE]CIE$/i, 1),
            pais_veiculo: pegarApos(/^PA[ÍI]S$/i, 1) || 'Brasil',
            marca_modelo: pegarApos(/^MARCA\/MODELO\/VERS[ÃA]O$/i, 2) || checkOp.veiculo?.marca_modelo || '',
            veiculo_frota_id: checkOp.veiculo?.id || null,
            filial_id: checkOp.filial_id || null,
            pertence_operacao: checkOp.pertence,
            motivo_operacao: checkOp.motivo,
            eh_excesso_peso: ehExcessoPeso,
            local_infracao: pegarApos(/^LOCAL\s+DA\s+INFRA[ÇC][ÃA]O$/i, 2),
            codigo_municipio: pegarApos(/^C[ÓO]DIGO\s+DO\s+MUNIC[ÍI]PIO$/i, 1),
            nome_municipio: pegarApos(/^NOME\s+DO\s+MUNIC[ÍI]PIO$/i, 1),
            uf_infracao: pegarApos(/^UF$/i, 1),
            codigo_infracao: codInfracao,
            desdobramento: pegarApos(/^DESDOBRAMENTO$/i, 1),
            descricao_infracao: descricaoInfracao,
            gravidade,
            pontos: ehExcessoPeso ? 0 : pontos,
            medicao_realizada: pegarApos(/^MEDI[ÇC][ÃA]O\s+REALIZADA$/i, 1),
            valor_considerado: pegarApos(/^VALOR\s+CONSIDERADO$/i, 1),
            limite_regulamentado: pegarApos(/^LIMITE\s+REGULAMENTADO$/i, 1),
            numero_equipamento: equipamento,
            agente_transito: agente,
            proprietario_nome: pegarApos(/^NOME\s+DO\s+PROPRIET[ÁA]RIO$/i, 2),
            proprietario_cpf_cnpj: pegarApos(/^CPF\/CNPJ$/i, 1, 0),
            proprietario_cnh: pegarApos(/^CNH$/i, 1, 1),
            proprietario_uf: pegarApos(/^UF\/PA[ÍI]S$/i, 1, 1),
            embarcador_nome: pegarApos(/^NOME$/i, 1, 1),
            embarcador_cpf_cnpj: pegarApos(/^CPF\/CNPJ$/i, 1, 1),
            condutor_nome: ehExcessoPeso ? '' : condutorNome,
            condutor_cnh: ehExcessoPeso ? '' : pegarApos(/^CNH$/i, 1, 0),
            condutor_doc: ehExcessoPeso ? '' : pegarApos(/^DOC$/i, 1, 0),
            condutor_uf: ehExcessoPeso ? '' : pegarApos(/^UF\/PA[ÍI]S$/i, 1, 0),
            condutor_identificado: ehExcessoPeso ? false : Boolean(condutorNome),
            origem_identificacao: ehExcessoPeso ? 'DESCONSIDERADA_PESO' : (condutorNome ? 'PDF' : 'PENDENTE'),
            valor_multa: valorMulta,
            desconto_percentual: 20,
            valor_com_desconto: Number((valorMulta * 0.8).toFixed(2)),
            responsavel_pagamento: ehExcessoPeso ? 'EMPRESA' : 'MOTORISTA',
            status_cobranca: ehExcessoPeso ? 'ISENTO_EMPRESA' : 'NAO_COBRADO',
            status_tratativa: ehExcessoPeso ? 'DESCONSIDERADA_PESO' : (condutorNome ? 'PENDENTE' : 'AGUARDANDO_INDICACAO'),
            observacoes_pdf: mObs ? mObs[0].replace(/\s+/g, ' ').trim() : '',
            pdf_nome_arquivo: nomeArquivo
        };
    }

    // ==================== 4. IMPRESSÃO INDIVIDUAL E EM LOTE (VALOR CHEIO + ANEXOS) ====================
    function formatarCpfTermo(cpf) {
        const d = String(cpf || '').replace(/\D/g, '');
        if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
        return cpf || '______________________';
    }

    async function garantirPdfJsParaImpressao() {
        if (window.pdfjsLib) {
            if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
                window.pdfjsLib.GlobalWorkerOptions.workerSrc =
                    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
            }
            return window.pdfjsLib;
        }
        await new Promise((resolve, reject) => {
            const existing = document.querySelector('script[data-pdfjs-multas="1"]');
            if (existing) {
                existing.addEventListener('load', resolve, { once: true });
                existing.addEventListener('error', reject, { once: true });
                return;
            }
            const s = document.createElement('script');
            s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
            s.dataset.pdfjsMultas = '1';
            s.onload = resolve;
            s.onerror = () => reject(new Error('Falha ao carregar biblioteca PDF.js'));
            document.head.appendChild(s);
        });
        if (window.pdfjsLib && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc =
                'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        }
        return window.pdfjsLib;
    }

    async function carregarBlobAnexoMulta(url) {
        if (!url) throw new Error('URL do anexo vazia');
        if (url.startsWith('idb://') && typeof window.obterPDF === 'function') {
            const reg = await window.obterPDF(url.replace('idb://', ''));
            if (!reg?.blob) throw new Error('Arquivo local (IndexedDB) não encontrado');
            return reg.blob;
        }
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`Falha ao baixar anexo (HTTP ${resp.status})`);
        return await resp.blob();
    }

    function blobParaDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }

    async function renderizarPaginasAnexoMulta(multa) {
        const blob = await carregarBlobAnexoMulta(multa.pdf_url);
        const ehImagem = (blob.type && blob.type.startsWith('image/')) ||
            /\.(png|jpe?g|webp)$/i.test(String(multa.pdf_url || '').split('?')[0]);

        if (ehImagem) {
            const dataUrl = await blobParaDataUrl(blob);
            return [{ dataUrl, pagina: 1, totalPaginas: 1 }];
        }

        const pdfjsLib = await garantirPdfJsParaImpressao();
        if (!pdfjsLib) throw new Error('PDF.js indisponível');

        const buffer = await blob.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
        const paginas = [];

        for (let p = 1; p <= pdf.numPages; p++) {
            const page = await pdf.getPage(p);
            const viewport = page.getViewport({ scale: 2.0 });
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d', { alpha: false });
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            await page.render({ canvasContext: ctx, viewport }).promise;
            paginas.push({
                dataUrl: canvas.toDataURL('image/jpeg', 0.92),
                pagina: p,
                totalPaginas: pdf.numPages
            });

            canvas.width = 0;
            canvas.height = 0;
        }

        return paginas;
    }

    async function anexarMultasNaJanelaImpressao(win, multasComPdf) {
        if (!win || win.closed) return;
        const container = win.document.getElementById('anexosContainer');
        const statusEl = win.document.getElementById('anexosStatus');
        const btnsPrint = win.document.querySelectorAll('.btn-print');

        if (!container) return;

        let totalPaginasRenderizadas = 0;
        let erros = 0;

        for (let i = 0; i < multasComPdf.length; i++) {
            if (win.closed) return;
            const m = multasComPdf[i];

            if (statusEl) {
                statusEl.textContent = `Carregando anexo ${i + 1} de ${multasComPdf.length} (AIT ${m.numero_ait || '-'})...`;
            }

            try {
                const paginas = await renderizarPaginasAnexoMulta(m);
                if (win.closed) return;

                paginas.forEach((pg) => {
                    totalPaginasRenderizadas++;
                    const sec = win.document.createElement('div');
                    sec.className = 'sheet anexo-page';
                    sec.innerHTML = `
                        <div class="anexo-header">
                            <span><b>ANEXO ${i + 1}</b> — AIT <b>${escHtml(m.numero_ait || '-')}</b> • Placa <b>${escHtml(m.placa || '-')}</b> • Ocorrido: ${fmtDataBR(m.data_infracao)}</span>
                            <span>Página ${pg.pagina} de ${pg.totalPaginas}</span>
                        </div>
                        <div class="anexo-img-wrap">
                            <img src="${pg.dataUrl}" alt="Anexo AIT ${escHtml(m.numero_ait || '')}" class="anexo-img">
                        </div>
                    `;
                    container.appendChild(sec);
                });
            } catch (err) {
                erros++;
                console.warn(`[MultasParser] Erro ao renderizar anexo da multa ${m.numero_ait}:`, err);
                const aviso = win.document.createElement('div');
                aviso.className = 'sheet anexo-page anexo-erro';
                aviso.innerHTML = `
                    <div class="anexo-header">
                        <span><b>ANEXO ${i + 1}</b> — AIT <b>${escHtml(m.numero_ait || '-')}</b> • Placa <b>${escHtml(m.placa || '-')}</b></span>
                        <span>Não carregado</span>
                    </div>
                    <div style="padding:24px; text-align:center; color:#991b1b; background:#fef2f2; border:1px solid #fecaca; border-radius:8px; margin-top:16px;">
                        <p style="margin:0 0 8px; font-weight:700;">Não foi possível incorporar automaticamente o PDF desta multa.</p>
                        <p style="margin:0 0 12px; font-size:11px; color:#7f1d1d;">${escHtml(err?.message || 'Erro desconhecido')}</p>
                        ${m.pdf_url && !m.pdf_url.startsWith('idb://') ? `<a href="${escHtml(m.pdf_url)}" target="_blank" rel="noopener" class="no-print" style="display:inline-block; padding:6px 14px; background:#0f172a; color:#fff; border-radius:6px; text-decoration:none; font-weight:700;">Abrir PDF Original em Nova Aba</a>` : ''}
                    </div>
                `;
                container.appendChild(aviso);
            }
        }

        if (win.closed) return;

        if (statusEl) {
            if (erros === 0) {
                statusEl.style.color = '#065f46';
                statusEl.style.background = '#ecfdf5';
                statusEl.style.borderColor = '#a7f3d0';
                statusEl.textContent = `Pronto! Termo + ${totalPaginasRenderizadas} página(s) de anexo (${multasComPdf.length} multa${multasComPdf.length > 1 ? 's' : ''}).`;
            } else {
                statusEl.style.color = '#92400e';
                statusEl.style.background = '#fffbeb';
                statusEl.style.borderColor = '#fde68a';
                statusEl.textContent = `Carregado com ${erros} aviso(s): Termo + ${totalPaginasRenderizadas} página(s) de anexo.`;
            }
        }

        btnsPrint.forEach((btn) => {
            btn.disabled = false;
            btn.textContent = 'Imprimir / Salvar Tudo em PDF';
        });
    }

    function imprimirAutorizacaoDescontoFolha(m, nomeFilial = '') {
        if (m) imprimirAutorizacaoLoteCondutor([m], nomeFilial);
    }

    function imprimirAutorizacaoLoteCondutor(multasLista, nomeFilial = '') {
        const lista = Array.isArray(multasLista) ? multasLista.filter(Boolean) : [];
        if (!lista.length) return;
        const win = window.open('', '_blank', 'width=920,height=960');
        if (!win) { alert('Permita pop-ups para imprimir a autorização.'); return; }

        const ref = lista[0];
        const multasComPdf = lista.filter(x => Boolean(x.pdf_url));
        const valorTotalCheio = lista.reduce((acc, x) => acc + Number(x.valor_multa || 0), 0);
        const totalPontos = lista.reduce((acc, x) => acc + Number(x.pontos || 0), 0);
        const parcelas = Math.max(1, parseInt(ref.parcelas_cobranca || 1, 10));
        const valorParcela = valorTotalCheio / parcelas;
        const valorDobroNIC = valorTotalCheio * 2;
        const todosIdentificados = lista.every(x => Boolean(x.condutor_identificado));
        const hojeExtenso = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
        const dataEmissaoCurta = new Date().toLocaleDateString('pt-BR');
        const mesInicio = ref.mes_inicio_desconto || '______/2026';
        const listaAits = lista.map(x => x.numero_ait).join(', ');
        const cpfFormatado = formatarCpfTermo(ref.condutor_doc);
        const rgFormatado = ref.condutor_rg || '__________________';
        const nomeGestor = String(ref.aprovado_gestor_por || 'Gestor do Setor').replace(/\./g, ' ');
        const filialTexto = nomeFilial || 'Mucuri / BA';
        const logoUrl = new URL('assets/logoverde.png', window.location.href).href;

        const linhasTabela = lista.map(x => `
            <tr>
                <td style="font-weight:700; color:#0f172a;">${escHtml(x.numero_ait)}</td>
                <td style="font-weight:700;">${escHtml(x.placa)}</td>
                <td style="white-space:nowrap;">${fmtDataBR(x.data_infracao)}<br><span style="color:#64748b; font-size:10px;">${escHtml(x.hora_infracao || '')}</span></td>
                <td><b>[${escHtml(x.codigo_infracao || '-')}]</b> ${escHtml((x.descricao_infracao || '-').slice(0, 85))}</td>
                <td style="text-align:center; font-weight:700;">${x.pontos || 0}</td>
                <td style="text-align:right; font-weight:700; white-space:nowrap;">${fmtMoeda(x.valor_multa)}</td>
            </tr>`).join('');

        win.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
            <title>Autorização de Desconto em Folha - ${escHtml(ref.condutor_nome || listaAits)}</title>
            <style>
                @page { size: A4 portrait; margin: 12mm 14mm; }
                * { box-sizing: border-box; }
                body {
                    font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
                    color: #1e293b;
                    background: #f1f5f9;
                    margin: 0;
                    padding: 16px 20px 30px;
                    font-size: 12px;
                    line-height: 1.5;
                }
                .top-toolbar {
                    max-width: 794px;
                    margin: 0 auto 14px;
                    background: #ffffff;
                    border: 1px solid #cbd5e1;
                    border-radius: 10px;
                    padding: 10px 14px;
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    position: sticky;
                    top: 10px;
                    z-index: 50;
                    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.08);
                }
                .status-pill {
                    font-size: 11px;
                    font-weight: 700;
                    padding: 5px 10px;
                    border-radius: 999px;
                    background: #eff6ff;
                    color: #1d4ed8;
                    border: 1px solid #bfdbfe;
                }
                .toolbar-right {
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    flex-wrap: wrap;
                }
                .toggle-anexos {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 11.5px;
                    font-weight: 600;
                    color: #334155;
                    cursor: pointer;
                    user-select: none;
                }
                .sheet {
                    max-width: 794px;
                    margin: 0 auto;
                    background: #ffffff;
                    border: 1px solid #cbd5e1;
                    border-radius: 8px;
                    padding: 28px 34px 24px;
                    box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
                }
                .doc-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 16px;
                    border-bottom: 2.5px solid #065f46;
                    padding-bottom: 14px;
                    margin-bottom: 18px;
                }
                .doc-header-left { display: flex; align-items: center; gap: 14px; }
                .doc-logo { height: 46px; width: auto; object-fit: contain; }
                .company-name { font-size: 14px; font-weight: 800; color: #064e3b; letter-spacing: 0.3px; margin: 0; }
                .company-sub { font-size: 10.5px; color: #475569; margin: 2px 0 0; }
                .doc-meta { text-align: right; font-size: 10.5px; color: #475569; }
                .doc-badge {
                    display: inline-block;
                    background: #ecfdf5;
                    color: #065f46;
                    border: 1px solid #a7f3d0;
                    font-weight: 800;
                    font-size: 10px;
                    padding: 3px 9px;
                    border-radius: 999px;
                    text-transform: uppercase;
                    letter-spacing: 0.4px;
                    margin-bottom: 4px;
                }
                .doc-title {
                    text-align: center;
                    font-size: 15px;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0.6px;
                    color: #0f172a;
                    background: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-radius: 6px;
                    padding: 9px 12px;
                    margin: 0 0 16px;
                }
                .section-label {
                    font-size: 10px;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0.6px;
                    color: #065f46;
                    margin: 14px 0 6px;
                }
                .info-grid {
                    display: grid;
                    grid-template-columns: 2fr 1fr 1fr;
                    gap: 8px;
                    background: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-radius: 6px;
                    padding: 10px 12px;
                }
                .info-item small { display: block; font-size: 9.5px; text-transform: uppercase; color: #64748b; font-weight: 700; }
                .info-item strong { font-size: 12px; color: #0f172a; }
                .summary-strip {
                    display: grid;
                    grid-template-columns: repeat(4, 1fr);
                    gap: 8px;
                    margin-top: 10px;
                }
                .sum-box {
                    border: 1px solid #cbd5e1;
                    border-radius: 6px;
                    padding: 8px 10px;
                    background: #fff;
                }
                .sum-box.highlight {
                    background: #ecfdf5;
                    border-color: #6ee7b7;
                }
                .sum-box small { display: block; font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
                .sum-box strong { font-size: 13px; color: #0f172a; }
                .sum-box.highlight strong { color: #065f46; font-size: 14px; }
                .declaration {
                    text-align: justify;
                    margin: 12px 0;
                    font-size: 11.8px;
                    color: #1e293b;
                }
                .check-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 12px;
                    background: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-radius: 6px;
                    padding: 8px 12px;
                    margin: 10px 0;
                    font-size: 11.5px;
                }
                .chk-box {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    font-weight: 700;
                    margin-left: 12px;
                }
                .chk-sq {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    width: 15px;
                    height: 15px;
                    border: 1.5px solid #0f172a;
                    border-radius: 3px;
                    font-size: 11px;
                    font-weight: 900;
                }
                .legal-note {
                    background: #fffbeb;
                    border-left: 3.5px solid #d97706;
                    border-top: 1px solid #fde68a;
                    border-right: 1px solid #fde68a;
                    border-bottom: 1px solid #fde68a;
                    border-radius: 0 6px 6px 0;
                    padding: 8px 12px;
                    font-size: 11px;
                    color: #78350f;
                    text-align: justify;
                    margin: 10px 0 14px;
                }
                table { width: 100%; border-collapse: collapse; margin: 8px 0 14px; font-size: 11px; }
                th {
                    background: #0f172a;
                    color: #ffffff;
                    text-transform: uppercase;
                    font-size: 9.5px;
                    letter-spacing: 0.4px;
                    padding: 7px 8px;
                    text-align: left;
                    border: 1px solid #0f172a;
                }
                td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: top; }
                tbody tr:nth-child(even) { background: #f8fafc; }
                tfoot td {
                    background: #ecfdf5;
                    border: 1px solid #a7f3d0;
                    color: #064e3b;
                    font-weight: 800;
                    padding: 8px;
                }
                .local-data {
                    text-align: right;
                    font-size: 11.5px;
                    color: #334155;
                    margin: 16px 0 38px;
                }
                .assinaturas {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 42px;
                    text-align: center;
                    margin-bottom: 30px;
                }
                .sig-line {
                    border-top: 1.2px solid #334155;
                    padding-top: 6px;
                }
                .sig-name { font-size: 11.5px; font-weight: 800; color: #0f172a; text-transform: uppercase; }
                .sig-role { font-size: 10px; color: #64748b; }
                .testemunhas {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 42px;
                    font-size: 10.5px;
                    color: #475569;
                    border-top: 1px dashed #cbd5e1;
                    padding-top: 14px;
                }
                .test-item div { margin-top: 8px; }
                .doc-footer {
                    margin-top: 18px;
                    padding-top: 8px;
                    border-top: 1px solid #e2e8f0;
                    display: flex;
                    justify-content: space-between;
                    font-size: 9.5px;
                    color: #94a3b8;
                }
                .anexo-page {
                    margin-top: 22px;
                    padding: 18px 22px;
                    page-break-before: always;
                    break-before: page;
                }
                .anexo-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: 10px;
                    font-size: 10px;
                    color: #475569;
                    border-bottom: 1.5px solid #cbd5e1;
                    padding-bottom: 6px;
                    margin-bottom: 10px;
                }
                .anexo-img-wrap {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .anexo-img {
                    max-width: 100%;
                    max-height: 252mm;
                    width: auto;
                    height: auto;
                    object-fit: contain;
                    display: block;
                    margin: 0 auto;
                    border: 1px solid #e2e8f0;
                }
                body.ocultar-anexos #anexosContainer {
                    display: none !important;
                }
                .no-print { text-align: center; margin-top: 18px; }
                .btn-print {
                    background: #065f46;
                    color: #fff;
                    border: none;
                    border-radius: 8px;
                    padding: 9px 18px;
                    font-size: 11.5px;
                    font-weight: 700;
                    cursor: pointer;
                    text-transform: uppercase;
                    letter-spacing: 0.4px;
                }
                .btn-print:hover:not(:disabled) { background: #047857; }
                .btn-print:disabled { opacity: 0.6; cursor: wait; }
                @media print {
                    body { background: #fff; padding: 0; }
                    .sheet { border: none; border-radius: 0; box-shadow: none; padding: 0; max-width: 100%; }
                    .anexo-page { margin-top: 0 !important; padding: 0 !important; }
                    .anexo-img { border: none; max-height: 255mm; }
                    .no-print, .top-toolbar { display: none !important; }
                }
            </style></head><body>

            <div class="top-toolbar no-print">
                <span id="anexosStatus" class="status-pill">
                    ${multasComPdf.length > 0
                        ? `Carregando ${multasComPdf.length} anexo(s) das multas...`
                        : 'Sem PDFs anexados para esta(s) multa(s).'}
                </span>
                <div class="toolbar-right">
                    ${multasComPdf.length > 0 ? `
                    <label class="toggle-anexos">
                        <input type="checkbox" checked onchange="document.body.classList.toggle('ocultar-anexos', !this.checked)">
                        Incluir anexos das multas
                    </label>` : ''}
                    <button class="btn-print" ${multasComPdf.length > 0 ? 'disabled' : ''} onclick="window.print()">
                        ${multasComPdf.length > 0 ? 'Aguarde os anexos...' : 'Imprimir / Salvar em PDF'}
                    </button>
                </div>
            </div>

            <div class="sheet">
                <div class="doc-header">
                    <div class="doc-header-left">
                        <img src="${logoUrl}" alt="Serranalog Florestal" class="doc-logo" onerror="this.style.display='none'">
                        <div>
                            <p class="company-name">SERRANALOG FLORESTAL LTDA</p>
                            <p class="company-sub">CNPJ: 64.120.338/0001-60 • Gestão de Frotas</p>
                            <p class="company-sub">Filial: <b>${escHtml(filialTexto)}</b></p>
                        </div>
                    </div>
                    <div class="doc-meta">
                        <div class="doc-badge">Termo de Desconto</div><br>
                        Emissão: <b>${dataEmissaoCurta}</b><br>
                        Qtd. Autos: <b>${lista.length}</b>
                    </div>
                </div>

                <h1 class="doc-title">Autorização para Desconto em Folha de Pagamento</h1>

                <div class="section-label">1. Identificação do Colaborador</div>
                <div class="info-grid">
                    <div class="info-item"><small>Nome Completo</small><strong>${escHtml(ref.condutor_nome || '________________________________________')}</strong></div>
                    <div class="info-item"><small>CPF</small><strong>${escHtml(cpfFormatado)}</strong></div>
                    <div class="info-item"><small>RG</small><strong>${escHtml(rgFormatado)}</strong></div>
                </div>

                <div class="section-label">2. Condições do Desconto</div>
                <div class="summary-strip">
                    <div class="sum-box highlight"><small>Valor Total (Cheio)</small><strong>${fmtMoeda(valorTotalCheio)}</strong></div>
                    <div class="sum-box"><small>Parcelamento</small><strong>${parcelas}x de ${fmtMoeda(valorParcela)}</strong></div>
                    <div class="sum-box"><small>Início Previsto</small><strong>${escHtml(mesInicio)}</strong></div>
                    <div class="sum-box"><small>Pontuação Total</small><strong>${totalPontos} ponto(s)</strong></div>
                </div>

                <p class="declaration">
                    Eu, <b>${escHtml(ref.condutor_nome || '________________________________________')}</b>, acima qualificado(a),
                    autorizo expressamente a <b>SERRANALOG FLORESTAL LTDA</b> a efetuar o desconto em minha folha de pagamento no valor
                    total integral de <b>${fmtMoeda(valorTotalCheio)}</b>, em <b>${parcelas}</b> parcela(s) igual(is) de <b>${fmtMoeda(valorParcela)}</b>,
                    com início previsto na competência de <b>${escHtml(mesInicio)}</b>, referente ${lista.length > 1 ? `às <b>${lista.length}</b> infrações de trânsito dos autos` : 'à infração de trânsito do auto'}
                    <b>${escHtml(listaAits)}</b>. Autorizo, ainda, o desconto de eventual saldo remanescente em caso de rescisão contratual, respeitados os limites previstos em lei.
                </p>

                <div class="check-row">
                    <span><b>Identificação do condutor infrator realizada na(s) multa(s)?</b></span>
                    <div>
                        <span class="chk-box"><span class="chk-sq">${todosIdentificados ? 'X' : '&nbsp;'}</span> SIM</span>
                        <span class="chk-box"><span class="chk-sq">${!todosIdentificados ? 'X' : '&nbsp;'}</span> NÃO</span>
                    </div>
                </div>

                <div class="legal-note">
                    <b>Ciência Legal (Art. 257, § 8º do CTB — Lei nº 9.503/97):</b> Fica esclarecido que, nos casos de não indicação do condutor infrator dentro do prazo legal,
                    incidirá a penalidade por não identificação do condutor (NIC) em dobro, totalizando <b>${fmtMoeda(valorDobroNIC)}</b>.
                </div>

                <div class="section-label">3. Relação da(s) Infração(ões)</div>
                <table>
                    <thead>
                        <tr>
                            <th>AIT</th>
                            <th>Placa</th>
                            <th>Ocorrido</th>
                            <th>Infração</th>
                            <th style="text-align:center;">Pts</th>
                            <th style="text-align:right;">Valor Cheio</th>
                        </tr>
                    </thead>
                    <tbody>${linhasTabela}</tbody>
                    <tfoot>
                        <tr>
                            <td colspan="5" style="text-align:right;">TOTAL INTEGRAL A DESCONTAR (${parcelas}x de ${fmtMoeda(valorParcela)}):</td>
                            <td style="text-align:right; white-space:nowrap;">${fmtMoeda(valorTotalCheio)}</td>
                        </tr>
                    </tfoot>
                </table>

                <div class="local-data">${escHtml(filialTexto)}, ${hojeExtenso}.</div>

                <div class="assinaturas">
                    <div class="sig-line">
                        <div class="sig-name">${escHtml(ref.condutor_nome || 'Nome do Funcionário')}</div>
                        <div class="sig-role">Funcionário / Condutor • CPF: ${escHtml(cpfFormatado)}</div>
                    </div>
                    <div class="sig-line">
                        <div class="sig-name">${escHtml(nomeGestor)}</div>
                        <div class="sig-role">Gestor do Setor</div>
                    </div>
                </div>

                <div class="testemunhas">
                    <div class="test-item">
                        <b>1ª Testemunha</b>
                        <div>Nome: ____________________________________</div>
                        <div>CPF / RG: _________________________________</div>
                    </div>
                    <div class="test-item">
                        <b>2ª Testemunha</b>
                        <div>Nome: ____________________________________</div>
                        <div>CPF / RG: _________________________________</div>
                    </div>
                </div>

                <div class="doc-footer">
                    <span>SGC — Serranalog Florestal LTDA</span>
                    <span>Documento gerado eletronicamente em ${dataEmissaoCurta}</span>
                </div>
            </div>

            <div id="anexosContainer"></div>

            <div class="no-print">
                <button class="btn-print" ${multasComPdf.length > 0 ? 'disabled' : ''} onclick="window.print()">
                    ${multasComPdf.length > 0 ? 'Aguarde os anexos...' : 'Imprimir / Salvar em PDF'}
                </button>
            </div>
            </body></html>`);
        win.document.close();

        if (multasComPdf.length > 0) {
            anexarMultasNaJanelaImpressao(win, multasComPdf);
        }
    }

    // ==================== 5. VISUALIZADOR INTERNO DE PDF (MODAL COMPARTILHADO) ====================
    let _pdfBlobUrlAtivo = null;

    function garantirModalPdf() {
        let modal = document.getElementById('modalVisualizadorPdfMultas');
        if (modal) return modal;

        const html = `
            <div id="modalVisualizadorPdfMultas" onclick="if(event.target === this) window.MultasParser.fecharVisualizadorPdf()"
                style="position:fixed; inset:0; z-index:99995; background:rgba(2,6,23,0.86); backdrop-filter:blur(4px); display:none; align-items:center; justify-content:center; padding:16px;">
                <div style="background:#0f172a; border:1px solid #334155; border-radius:16px; width:100%; max-width:1100px; height:90vh; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 24px 60px rgba(0,0,0,0.75);">
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 18px; background:#020617; border-bottom:1px solid #1e293b; flex-shrink:0; flex-wrap:wrap;">
                        <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                            <span style="width:32px; height:32px; border-radius:8px; background:rgba(244,63,94,0.16); color:#fb7185; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">
                                <i class="fas fa-file-pdf"></i>
                            </span>
                            <strong id="modalPdfMultasTitulo" style="color:#f8fafc; font-size:0.9rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">Visualizador de PDF</strong>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px;">
                            <a id="modalPdfMultasBaixar" href="#" download style="padding:7px 12px; border-radius:8px; background:#1e293b; color:#6ee7b7; font-size:0.74rem; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; gap:6px;">
                                <i class="fas fa-download"></i> Baixar
                            </a>
                            <a id="modalPdfMultasNovaAba" href="#" target="_blank" rel="noopener" style="padding:7px 12px; border-radius:8px; background:#1e293b; color:#7dd3fc; font-size:0.74rem; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; gap:6px;">
                                <i class="fas fa-external-link-alt"></i> Nova Aba
                            </a>
                            <button type="button" onclick="window.MultasParser.fecharVisualizadorPdf()" title="Fechar (Esc)"
                                style="width:34px; height:34px; border-radius:8px; border:none; background:#1e293b; color:#cbd5e1; cursor:pointer; font-size:0.95rem; display:inline-flex; align-items:center; justify-content:center;">
                                <i class="fas fa-times"></i>
                            </button>
                        </div>
                    </div>
                    <div style="flex:1; background:#1e293b; position:relative; min-height:0;">
                        <iframe id="modalPdfMultasIframe" src="about:blank" style="width:100%; height:100%; border:none; display:block; background:#fff;"></iframe>
                    </div>
                </div>
            </div>`;
        document.body.insertAdjacentHTML('beforeend', html);

        if (!window.__multasPdfEscBound) {
            window.__multasPdfEscBound = true;
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') fecharVisualizadorPdf();
            });
        }
        return document.getElementById('modalVisualizadorPdfMultas');
    }

    function fecharVisualizadorPdf() {
        const modal = document.getElementById('modalVisualizadorPdfMultas');
        const iframe = document.getElementById('modalPdfMultasIframe');
        if (iframe) iframe.src = 'about:blank';
        if (modal) modal.style.display = 'none';
        if (_pdfBlobUrlAtivo) {
            URL.revokeObjectURL(_pdfBlobUrlAtivo);
            _pdfBlobUrlAtivo = null;
        }
    }

    async function abrirVisualizadorPdf(url, titulo = 'Notificação de Multa (PDF)') {
        if (!url) {
            if (window.Swal) window.Swal.fire({ title: 'Sem PDF', text: 'Esta multa não possui PDF anexado.', icon: 'info', background: '#0f172a', color: '#f8fafc' });
            else alert('Esta multa não possui PDF anexado.');
            return;
        }

        let finalUrl = url;
        if (_pdfBlobUrlAtivo) {
            URL.revokeObjectURL(_pdfBlobUrlAtivo);
            _pdfBlobUrlAtivo = null;
        }

        if (url.startsWith('idb://') && typeof window.obterPDF === 'function') {
            const reg = await window.obterPDF(url.replace('idb://', ''));
            if (!reg?.blob) {
                if (window.Swal) window.Swal.fire({ title: 'PDF não encontrado', text: 'Arquivo local indisponível.', icon: 'warning', background: '#0f172a', color: '#f8fafc' });
                else alert('Arquivo local indisponível.');
                return;
            }
            _pdfBlobUrlAtivo = URL.createObjectURL(reg.blob);
            finalUrl = _pdfBlobUrlAtivo;
        }

        const modal = garantirModalPdf();
        const iframe = document.getElementById('modalPdfMultasIframe');
        const elTitulo = document.getElementById('modalPdfMultasTitulo');
        const btnBaixar = document.getElementById('modalPdfMultasBaixar');
        const btnNovaAba = document.getElementById('modalPdfMultasNovaAba');

        if (elTitulo) elTitulo.textContent = titulo;
        if (btnBaixar) {
            btnBaixar.href = finalUrl;
            btnBaixar.setAttribute('download', `${String(titulo).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
        }
        if (btnNovaAba) btnNovaAba.href = finalUrl;
        if (iframe) iframe.src = finalUrl;
        if (modal) modal.style.display = 'flex';
    }

    window.MultasParser = {
        normalizarPlaca, fmtMoeda, fmtDataBR, dataBRParaISO, escHtml,
        isInfracaoExcessoPeso, verificarVeiculoNaOperacao, sugerirCondutorPorHistorico,
        extrairDadosMultaSENATRAN, imprimirAutorizacaoDescontoFolha, imprimirAutorizacaoLoteCondutor,
        abrirVisualizadorPdf, fecharVisualizadorPdf
    };
})();