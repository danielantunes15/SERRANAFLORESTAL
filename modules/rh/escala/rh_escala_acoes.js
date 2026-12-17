// ==================== modules/rh/escala/rh_escala_acoes.js ====================

// ==================== INTEGRAÇÃO ESCALA -> ABSENTEÍSMO ====================
async function sincronizarAbsenteismoPelaEscalaRH(colab, dataStr, status, obs) {
    const client = getSupabaseClientRHEscala();
    if (!client || !colab) return;

    const key = `${String(colab.id)}_${dataStr}`;
    const existente = window.__rhEscalaState.absenteismoMap[key];
    const tipoNovo = status === 'AT' ? 'ATESTADO' : 'FALTA';
    const motivoPadrao = obs || (tipoNovo === 'ATESTADO' ? 'Atestado lançado pela Escala RH' : 'Falta lançada pela Escala RH');

    if (existente && existente.id) {
        if (existente.tipo_registro === tipoNovo && existente.data_inicio === dataStr) {
            await client.from('rh_absenteismo').update({ motivo: motivoPadrao }).eq('id', existente.id);
            window.__rhEscalaState.absenteismoMap[key] = { ...existente, motivo: motivoPadrao };
            return;
        }
        if ((existente.dias_afastamento || 1) <= 1 && existente.data_inicio === dataStr) {
            const upd = {
                tipo_registro: tipoNovo,
                dias_afastamento: tipoNovo === 'ATESTADO' ? 1 : null,
                data_retorno: tipoNovo === 'ATESTADO' ? adicionarDiasISORH(dataStr, 1) : null,
                motivo: motivoPadrao,
                status_rh: tipoNovo === 'FALTA' ? 'Pendente' : null
            };
            await client.from('rh_absenteismo').update(upd).eq('id', existente.id);
            window.__rhEscalaState.absenteismoMap[key] = { ...existente, ...upd };
            return;
        }
    }

    const payload = {
        colaborador_id: colab.id,
        tipo_registro: tipoNovo,
        data_inicio: dataStr,
        dias_afastamento: tipoNovo === 'ATESTADO' ? 1 : null,
        data_retorno: tipoNovo === 'ATESTADO' ? adicionarDiasISORH(dataStr, 1) : null,
        quantidade_horas: 0,
        motivo: motivoPadrao,
        status_rh: tipoNovo === 'FALTA' ? 'Pendente' : null,
        observacoes: 'Sincronizado automaticamente via Escala RH',
        filial_id: colab.filial_id || getFilialAtualRHEscala()
    };

    const { data, error } = await client.from('rh_absenteismo').insert([payload]).select().single();
    if (!error && data) {
        window.__rhEscalaState.absenteismoMap[key] = data;
    }
}

async function removerAbsenteismoPelaEscalaRH(colabId, dataStr) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const key = `${String(colabId)}_${dataStr}`;
    const existente = window.__rhEscalaState.absenteismoMap[key];
    if (!existente || !existente.id) return;

    if ((existente.dias_afastamento || 1) <= 1 && existente.data_inicio === dataStr) {
        await client.from('rh_absenteismo').delete().eq('id', existente.id);
        delete window.__rhEscalaState.absenteismoMap[key];
    } else {
        if (typeof Swal !== 'undefined') {
            Swal.fire({
                icon: 'info',
                title: 'Atestado Multi-dias',
                text: 'Este dia faz parte de um atestado de vários dias lançado no módulo Absenteísmo. Para alterá-lo ou excluí-lo, edite no menu RH > Absenteísmo.',
                background: '#1e293b',
                color: '#fff'
            });
        }
    }
}

// ==================== INTEGRAÇÃO ESCALA -> BANCO DE HORAS ====================
async function sincronizarExtraBancoHorasRH(colab, dataStr, turno, atividade) {
    const client = getSupabaseClientRHEscala();
    if (!client || !colab) return;

    const key = `${String(colab.id)}_${dataStr}`;
    const existente = window.__rhEscalaState.extrasBHMap[key];

    const payload = {
        motorista_id: colab.id,
        data_extra: dataStr,
        caminhao_placa: atividade || 'Extra / Feriado (Escala RH)',
        turno: turno || HORARIO_ADM_EC141,
        filial_id: colab.filial_id || getFilialAtualRHEscala()
    };

    if (existente && existente.id) {
        const { data, error } = await client
            .from('rh_banco_horas')
            .update({ caminhao_placa: payload.caminhao_placa, turno: payload.turno })
            .eq('id', existente.id)
            .select()
            .single();
        if (!error) window.__rhEscalaState.extrasBHMap[key] = data || { ...existente, ...payload };
    } else {
        const { data, error } = await client
            .from('rh_banco_horas')
            .insert([payload])
            .select()
            .single();
        if (!error) window.__rhEscalaState.extrasBHMap[key] = data || payload;
    }
}

async function removerExtraBancoHorasRH(colabId, dataStr) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const key = `${String(colabId)}_${dataStr}`;
    const existente = window.__rhEscalaState.extrasBHMap[key];
    if (!existente || !existente.id) return;

    const { error } = await client.from('rh_banco_horas').delete().eq('id', existente.id);
    if (error) throw error;
    delete window.__rhEscalaState.extrasBHMap[key];
}

window.removerExtraDoDiaModalRH = async function() {
    const colabId = document.getElementById('rhEscalaModalColabId').value;
    const dataStr = document.getElementById('rhEscalaModalData').value;
    const colab = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));

    const confirmar = typeof Swal !== 'undefined'
        ? (await Swal.fire({
            title: 'Remover Extra do Banco de Horas?',
            text: 'O lançamento será excluído do Banco de Horas e o dia voltará à escala normal.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Sim, remover',
            cancelButtonText: 'Cancelar'
        })).isConfirmed
        : confirm('Deseja remover esta extra do Banco de Horas?');

    if (!confirmar) return;

    try {
        await removerExtraBancoHorasRH(colabId, dataStr);

        const manual = window.__rhEscalaState.escalasMap[`${String(colabId)}_${dataStr}`];
        const client = getSupabaseClientRHEscala();
        if (manual && manual.status === 'EX' && client) {
            await client.from('rh_escalas').delete().eq('colaborador_id', String(colabId)).eq('data', dataStr);
            delete window.__rhEscalaState.escalasMap[`${String(colabId)}_${dataStr}`];
        }

        if (client) {
            await client.from('rh_escalas_historico').insert([{
                filial_id: colab?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                colaborador_nome: colab?.nome || '',
                funcao: colab?.funcao || '',
                data_escala: dataStr,
                acao: 'REMOCAO_EXTRA_BH',
                status_anterior: 'EX',
                status_novo: 'REMOVIDO',
                observacao: 'Extra removida do Banco de Horas pela Escala',
                alterado_por: getUsuarioLogadoNomeRHEscala(),
                alterado_em: new Date().toISOString()
            }]);
        }

        window.fecharModalDiaEscalaRH();
        atualizarKPIsEscalaRH();
        window.renderizarTabelaEscalaRH();

        if (typeof Swal !== 'undefined') Swal.fire('Removido!', 'Extra removida do Banco de Horas com sucesso.', 'success');
    } catch (err) {
        console.error('[RH Escala] Erro ao remover extra:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao remover extra: ' + err.message, 'error');
    }
};

// ==================== CRUD DE LETRAS / TURMAS BASE ====================
window.aoMudarModeloLetraBaseRH = function() {
    const modelo = document.getElementById('rhLetraModelo')?.value || '4x2';
    const selJornada = document.getElementById('rhLetraJornada');
    if (!selJornada) return;
    selJornada.value = ['4x2', '4x4', '12x36'].includes(modelo) ? '12h' : '8h';
    window.popularHorariosSelectRH('rhLetraJornada', 'rhLetraHorario');
};

window.carregarLetrasRH = async function(silencioso = false) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const filialId = getFilialAtualRHEscala();
    let q = client.from('rh_escalas_letras').select('*').order('letra', { ascending: true });
    if (filialId !== null) q = q.eq('filial_id', filialId);

    const { data, error } = await q;
    if (error) { console.warn('[RH Letras] Aviso:', error.message); return; }

    const map = {};
    (data || []).forEach(l => { map[l.letra] = l; });
    window.__rhEscalaState.letrasMap = map;

    if (!silencioso) renderizarTabelaLetrasRH();
};

function renderizarTabelaLetrasRH() {
    const tbody = document.getElementById('rhLetrasTbody');
    if (!tbody) return;

    const letras = Object.values(window.__rhEscalaState.letrasMap || {});
    if (letras.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-400">Nenhuma letra configurada ainda. Cadastre as letras A, B, C, D, E, F e ADM acima.</td></tr>';
        return;
    }

    const hojeStr = getDataHojeISORHEscala();
    tbody.innerHTML = letras.map(l => {
        const analiseHoje = analisarPosicaoCicloRH(l.modelo_escala, l.data_inicio, hojeStr);
        const badgeHoje = analiseHoje.trabalhando
            ? `<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">${analiseHoje.resumoDia}</span>`
            : `<span class="px-2 py-0.5 rounded bg-slate-700/70 text-slate-200 border border-slate-600 font-bold">${analiseHoje.resumoDia}</span>`;
        const almocoTxt = formatarIntervaloAlmocoRH(l.intervalo_almoco_min);

        return `<tr class="hover:bg-slate-800/40">
            <td class="px-4 py-2.5"><span class="px-2.5 py-1 rounded bg-blue-600/25 border border-blue-500/40 text-blue-200 font-extrabold text-xs">${l.letra}</span></td>
            <td class="px-4 py-2.5 text-slate-200 font-semibold">${l.descricao || '-'}</td>
            <td class="px-4 py-2.5 text-white font-bold">${l.modelo_escala} (${l.jornada_horas})</td>
            <td class="px-4 py-2.5">
                <div class="text-emerald-300 font-semibold">${l.horario}</div>
                <div class="text-[10px] text-amber-300">Almoço: ${almocoTxt}</div>
            </td>
            <td class="px-4 py-2.5 text-white font-bold">${formatarDataBRRHEscala(l.data_inicio)}</td>
            <td class="px-4 py-2.5 text-[11px]">${badgeHoje}</td>
            <td class="px-4 py-2.5 text-right space-x-1">
                <button onclick="editarLetraBaseRH('${l.letra}')" class="px-2.5 py-1 bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 rounded text-xs font-semibold" title="Editar">
                    <i class="fas fa-edit"></i>
                </button>
                <button onclick="excluirLetraBaseRH(${l.id})" class="px-2.5 py-1 bg-red-600/20 hover:bg-red-600/40 text-red-300 rounded text-xs font-semibold" title="Excluir">
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        </tr>`;
    }).join('');
}

window.editarLetraBaseRH = function(letraCod) {
    const l = window.__rhEscalaState.letrasMap[letraCod];
    if (!l) return;
    document.getElementById('rhLetraCodigo').value = l.letra;
    document.getElementById('rhLetraModelo').value = l.modelo_escala;
    document.getElementById('rhLetraJornada').value = l.jornada_horas;
    window.popularHorariosSelectRH('rhLetraJornada', 'rhLetraHorario', l.horario);
    const selAlmoco = document.getElementById('rhLetraAlmoco');
    if (selAlmoco) selAlmoco.value = String((l.intervalo_almoco_min !== null && l.intervalo_almoco_min !== undefined) ? l.intervalo_almoco_min : 60);
    document.getElementById('rhLetraDataInicio').value = l.data_inicio;
    document.getElementById('rhLetraDescricao').value = l.descricao || '';
    document.getElementById('rhLetraRespeitarFeriados').checked = Boolean(l.respeitar_feriados);
};

window.salvarLetraBaseRH = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const letra = document.getElementById('rhLetraCodigo').value;
    const modelo = document.getElementById('rhLetraModelo').value;
    const jornada = document.getElementById('rhLetraJornada').value;
    const horario = document.getElementById('rhLetraHorario').value;
    const almocoMin = parseInt(document.getElementById('rhLetraAlmoco')?.value ?? '60', 10);
    const dataInicio = document.getElementById('rhLetraDataInicio').value;
    const descricao = (document.getElementById('rhLetraDescricao').value || '').trim();
    const respeitarFeriados = document.getElementById('rhLetraRespeitarFeriados').checked;

    if (!letra || !dataInicio) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Informe a Letra e a Data Inicial base.', 'warning');
        return;
    }

    const filialId = getFilialAtualRHEscala();
    const existente = window.__rhEscalaState.letrasMap[letra];
    const payload = {
        filial_id: filialId,
        letra: letra,
        descricao: descricao || `Turma ${letra} (${modelo} - ${horario})`,
        modelo_escala: modelo,
        jornada_horas: jornada,
        horario: horario,
        intervalo_almoco_min: isNaN(almocoMin) ? 60 : almocoMin,
        data_inicio: dataInicio,
        respeitar_feriados: respeitarFeriados,
        updated_by: getUsuarioLogadoNomeRHEscala(),
        updated_at: new Date().toISOString()
    };

    try {
        if (existente && existente.id) {
            const { error } = await client.from('rh_escalas_letras').update(payload).eq('id', existente.id);
            if (error) throw error;
        } else {
            const { error } = await client.from('rh_escalas_letras').insert([payload]);
            if (error) throw error;
        }
        await window.carregarLetrasRH();
        if (typeof Swal !== 'undefined') Swal.fire('Salvo!', `Letra ${letra} configurada com sucesso.`, 'success');
    } catch (err) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar letra: ' + err.message, 'error');
    }
};

window.excluirLetraBaseRH = async function(id) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;
    const confirmar = typeof Swal !== 'undefined'
        ? (await Swal.fire({ title: 'Excluir letra base?', icon: 'warning', showCancelButton: true, confirmButtonText: 'Sim, excluir', cancelButtonText: 'Cancelar' })).isConfirmed
        : confirm('Excluir esta letra base?');
    if (!confirmar) return;

    const { error } = await client.from('rh_escalas_letras').delete().eq('id', id);
    if (error) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', error.message, 'error');
        return;
    }
    await window.carregarLetrasRH();
};

// ==================== CRUD DE FERIADOS DA FILIAL ====================
window.carregarFeriadosRH = async function(silencioso = false) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const filialId = getFilialAtualRHEscala();
    let q = client.from('rh_feriados').select('*').order('data', { ascending: true });
    if (filialId !== null) q = q.or(`filial_id.eq.${filialId},filial_id.is.null`);

    const { data, error } = await q;
    if (error) { console.warn('[RH Feriados] Aviso:', error.message); return; }

    const lista = data || [];
    window.__rhEscalaState.feriadosList = lista;

    const { ano, mes } = window.__rhEscalaState;
    const mesStr = String(mes).padStart(2, '0');
    const feriadosMapMes = {};

    lista.forEach(f => {
        if (!f.data) return;
        const [fAno, fMes, fDia] = f.data.split('-');
        if (f.recorrente && fMes === mesStr) {
            feriadosMapMes[`${ano}-${mesStr}-${fDia}`] = { nome: f.nome, tipo: f.tipo };
        } else if (fAno === String(ano) && fMes === mesStr) {
            feriadosMapMes[f.data] = { nome: f.nome, tipo: f.tipo };
        }
    });
    window.__rhEscalaState.feriadosMapMes = feriadosMapMes;

    if (!silencioso) renderizarTabelaFeriadosRH();
};

function renderizarTabelaFeriadosRH() {
    const tbody = document.getElementById('rhFeriadosTbody');
    if (!tbody) return;
    const lista = window.__rhEscalaState.feriadosList || [];

    if (lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="p-6 text-center text-slate-400">Nenhum feriado cadastrado para esta filial.</td></tr>';
        return;
    }

    tbody.innerHTML = lista.map(f => {
        const dtFmt = formatarDataBRRHEscala(f.data);
        const badgeTipo = f.tipo === 'Nacional'
            ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
            : 'bg-rose-500/20 text-rose-300 border-rose-500/30';

        return `<tr class="hover:bg-slate-800/40">
            <td class="px-4 py-2.5 text-white font-bold whitespace-nowrap">${dtFmt}</td>
            <td class="px-4 py-2.5 text-slate-200 font-semibold">${f.nome}</td>
            <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded border text-[10px] font-bold ${badgeTipo}">${f.tipo}</span></td>
            <td class="px-4 py-2.5 text-slate-300">${f.recorrente ? '<span class="text-emerald-400 font-bold">Sim (Todo Ano)</span>' : 'Não'}</td>
            <td class="px-4 py-2.5 text-slate-400">${f.created_by || '-'}</td>
            <td class="px-4 py-2.5 text-right">
                <button onclick="excluirFeriadoRH(${f.id})" class="px-2.5 py-1 bg-red-600/20 hover:bg-red-600/40 text-red-300 rounded text-xs font-semibold">
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        </tr>`;
    }).join('');
}

window.salvarFeriadoRH = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const data = document.getElementById('rhFeriadoData')?.value;
    const nome = (document.getElementById('rhFeriadoNome')?.value || '').trim();
    const tipo = document.getElementById('rhFeriadoTipo')?.value || 'Municipal';
    const recorrente = document.getElementById('rhFeriadoRecorrente')?.checked || false;

    if (!data || !nome) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Informe a data e o nome do feriado.', 'warning');
        return;
    }

    const payload = {
        filial_id: tipo === 'Nacional' ? null : getFilialAtualRHEscala(),
        data: data,
        nome: nome,
        tipo: tipo,
        recorrente: recorrente,
        created_by: getUsuarioLogadoNomeRHEscala()
    };

    const { error } = await client.from('rh_feriados').insert([payload]);
    if (error) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Erro ao salvar feriado: ' + error.message, 'error');
        return;
    }

    document.getElementById('rhFeriadoData').value = '';
    document.getElementById('rhFeriadoNome').value = '';
    document.getElementById('rhFeriadoRecorrente').checked = false;

    await window.carregarFeriadosRH();
    window.renderizarTabelaEscalaRH();
    if (typeof Swal !== 'undefined') Swal.fire('Salvo!', 'Feriado cadastrado com sucesso.', 'success');
};

window.excluirFeriadoRH = async function(id) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const confirmar = typeof Swal !== 'undefined'
        ? (await Swal.fire({ title: 'Excluir feriado?', icon: 'warning', showCancelButton: true, confirmButtonText: 'Sim, excluir', cancelButtonText: 'Cancelar' })).isConfirmed
        : confirm('Deseja excluir este feriado?');

    if (!confirmar) return;

    const { error } = await client.from('rh_feriados').delete().eq('id', id);
    if (error) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', error.message, 'error');
        return;
    }
    await window.carregarFeriadosRH();
    window.renderizarTabelaEscalaRH();
};

// ==================== MODAL DO DIA: SUB-ABAS, EXTRA E TROCAS ====================
window.mudarSubAbaModalDiaRH = function(aba) {
    const divEd = document.getElementById('subAbaDiaEditar');
    const divTr = document.getElementById('subAbaDiaTrocar');
    const btnEd = document.getElementById('btnSubAbaDiaEditar');
    const btnTr = document.getElementById('btnSubAbaDiaTrocar');

    if (aba === 'editar') {
        divEd?.classList.remove('hidden');
        divTr?.classList.add('hidden');
        if (btnEd) btnEd.className = 'py-1.5 rounded-md text-xs font-bold bg-emerald-600 text-white transition';
        if (btnTr) btnTr.className = 'py-1.5 rounded-md text-xs font-bold text-slate-400 hover:text-white transition';
    } else {
        divEd?.classList.add('hidden');
        divTr?.classList.remove('hidden');
        if (btnTr) btnTr.className = 'py-1.5 rounded-md text-xs font-bold bg-blue-600 text-white transition';
        if (btnEd) btnEd.className = 'py-1.5 rounded-md text-xs font-bold text-slate-400 hover:text-white transition';
    }
};

window.aoMudarTipoTrocaRH = function() {
    const tipo = document.getElementById('rhTrocaTipo')?.value || 'PROPRIO';
    const boxProp = document.getElementById('rhTrocaBoxProprio');
    const boxCol = document.getElementById('rhTrocaBoxColega');
    if (tipo === 'PROPRIO') {
        boxProp?.classList.remove('hidden');
        boxCol?.classList.add('hidden');
    } else {
        boxProp?.classList.add('hidden');
        boxCol?.classList.remove('hidden');
    }
};

window.aoMudarStatusModalDiaRH = function() {
    const st = document.getElementById('rhEscalaModalStatus')?.value;
    const dataStr = document.getElementById('rhEscalaModalData')?.value;
    const fer = window.__rhEscalaState.feriadosMapMes[dataStr];
    const blocoBH = document.getElementById('rhBlocoExtraBHModal');
    const chkBH = document.getElementById('rhEscalaModalGerarExtraBH');
    const inpAtiv = document.getElementById('rhEscalaModalAtividadeBH');

    const isNaoTrabalho = ['F', 'DSR', 'FER', 'FE', 'AT', 'FA', 'LIMPAR'].includes(st);
    if (blocoBH) blocoBH.classList.toggle('hidden', isNaoTrabalho);

    if (st === 'EX') {
        if (chkBH) chkBH.checked = true;
        if (inpAtiv && !inpAtiv.value) {
            inpAtiv.value = fer ? `Feriado Trabalhado (${fer.nome})` : 'Extra / Feriado (Horário Adm)';
        }
    } else if (isNaoTrabalho) {
        if (chkBH) chkBH.checked = false;
    }
};

window.clicarCelulaEscalaRH = async function(colabId, dataStr) {
    const pincel = document.getElementById('rhEscalaPincelRapido')?.value || 'MODAL';
    if (pincel !== 'MODAL') {
        const [st, jornada, turno] = pincel.split('|');
        const fer = window.__rhEscalaState.feriadosMapMes[dataStr];
        const cfg = window.__rhEscalaState.configMap[String(colabId)];
        const almocoPadrao = (cfg && cfg.intervalo_almoco_min !== null && cfg.intervalo_almoco_min !== undefined) ? parseInt(cfg.intervalo_almoco_min, 10) : 60;
        const gerarBH = (st === 'EX');
        const ativBH = fer ? `Feriado Trabalhado (${fer.nome})` : 'Extra / Feriado (Escala RH)';
        await salvarRegistroDiretoEscalaRH(colabId, dataStr, st, jornada || '-', turno || '', 'Edição rápida (Pincel)', gerarBH, ativBH, almocoPadrao);
        return;
    }

    const colab = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    const reg = calcularEscalaDiaAutomaticaRH(colabId, dataStr);
    const fer = window.__rhEscalaState.feriadosMapMes[dataStr];
    const extraBH = window.__rhEscalaState.extrasBHMap[`${String(colabId)}_${dataStr}`];

    window.mudarSubAbaModalDiaRH('editar');
    document.getElementById('rhEscalaModalColabId').value = colabId;
    document.getElementById('rhEscalaModalData').value = dataStr;
    document.getElementById('rhEscalaModalColabNome').textContent = colab ? `${colab.nome} (${colab.funcao || '-'})` : `ID ${colabId}`;

    document.getElementById('rhEscalaModalDataLabel').textContent = `Data: ${formatarDataBRRHEscala(dataStr)}${fer ? ' • FERIADO: ' + fer.nome : ''}`;

    const elUlt = document.getElementById('rhEscalaModalUltimaEdicao');
    if (elUlt) {
        if (reg && reg.origem === 'FERIAS') {
            elUlt.textContent = '★ Registro sincronizado com o módulo RH > Controle de Férias.';
        } else if (reg && reg.origem === 'ABSENTEISMO') {
            elUlt.textContent = '★ Registro sincronizado com o módulo RH > Absenteísmo.';
        } else if (reg && reg.updated_by) {
            elUlt.textContent = `${reg.origem === 'MANUAL' ? 'Ajuste manual' : 'Escala automática'} por ${reg.updated_by}`;
        } else {
            elUlt.textContent = 'Sem escala definida.';
        }
    }

    const statusInicial = reg && reg.status !== 'NAO_ADMITIDO' && reg.status !== 'DESLIGADO' ? reg.status : (fer ? 'FER' : 'D');
    const jornadaAtual = reg && reg.jornada_horas && reg.jornada_horas !== '-'
        ? (['9h', '8h20'].includes(reg.jornada_horas) ? '8h' : reg.jornada_horas)
        : '8h';

    document.getElementById('rhEscalaModalStatus').value = statusInicial;
    document.getElementById('rhEscalaModalJornada').value = jornadaAtual;
    window.popularHorariosSelectRH('rhEscalaModalJornada', 'rhEscalaModalTurno', reg?.turno || '');
    const selAlmoco = document.getElementById('rhEscalaModalAlmoco');
    if (selAlmoco) {
        const cfg = window.__rhEscalaState.configMap[String(colabId)];
        const valAlmoco = (reg && reg.intervalo_almoco_min !== null && reg.intervalo_almoco_min !== undefined && reg.intervalo_almoco_min > 0)
            ? reg.intervalo_almoco_min
            : ((cfg && cfg.intervalo_almoco_min !== null && cfg.intervalo_almoco_min !== undefined) ? cfg.intervalo_almoco_min : 60);
        selAlmoco.value = String(valAlmoco);
    }
    document.getElementById('rhEscalaModalObs').value = reg ? (reg.observacao || '') : '';

    const avisoBH = document.getElementById('rhAvisoExtraExistenteBH');
    const chkBH = document.getElementById('rhEscalaModalGerarExtraBH');
    const inpAtiv = document.getElementById('rhEscalaModalAtividadeBH');
    const blocoBH = document.getElementById('rhBlocoExtraBHModal');

    const isNaoTrabalho = ['F', 'DSR', 'FER', 'FE', 'AT', 'FA', 'LIMPAR'].includes(statusInicial);
    if (blocoBH) blocoBH.classList.toggle('hidden', isNaoTrabalho && !extraBH);
    if (avisoBH) avisoBH.classList.toggle('hidden', !extraBH);
    if (chkBH) chkBH.checked = Boolean(extraBH);
    if (inpAtiv) inpAtiv.value = extraBH ? (extraBH.caminhao_placa || '') : (fer ? `Feriado Trabalhado (${fer.nome})` : '');

    document.getElementById('rhTrocaDataDestino').value = '';
    document.getElementById('rhTrocaObs').value = '';
    document.getElementById('rhTrocaTipo').value = 'PROPRIO';
    window.aoMudarTipoTrocaRH();

    const modal = document.getElementById('modalEditarDiaEscalaRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalDiaEscalaRH = function() {
    const modal = document.getElementById('modalEditarDiaEscalaRH');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.salvarDiaEscalaRH = async function() {
    const colabId = document.getElementById('rhEscalaModalColabId').value;
    const dataStr = document.getElementById('rhEscalaModalData').value;
    const status = document.getElementById('rhEscalaModalStatus').value;
    const jornada = document.getElementById('rhEscalaModalJornada').value;
    const turno = document.getElementById('rhEscalaModalTurno').value;
    const almocoMin = parseInt(document.getElementById('rhEscalaModalAlmoco')?.value ?? '60', 10);
    const obs = document.getElementById('rhEscalaModalObs').value.trim();
    const gerarExtraBH = document.getElementById('rhEscalaModalGerarExtraBH')?.checked || false;
    const atividadeBH = (document.getElementById('rhEscalaModalAtividadeBH')?.value || '').trim();

    await salvarRegistroDiretoEscalaRH(colabId, dataStr, status, jornada, turno, obs, gerarExtraBH, atividadeBH, isNaN(almocoMin) ? 60 : almocoMin);
    window.fecharModalDiaEscalaRH();
};

async function salvarRegistroDiretoEscalaRH(colabId, dataStr, status, jornada, turno, obs, gerarExtraBH = false, atividadeBH = '', almocoMin = 60) {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    try {
        const key = `${String(colabId)}_${dataStr}`;
        const regAnterior = calcularEscalaDiaAutomaticaRH(colabId, dataStr);
        const tinhaExtraBH = Boolean(window.__rhEscalaState.extrasBHMap[key]);
        const tinhaAbs = Boolean(window.__rhEscalaState.absenteismoMap[key]);
        const colab = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
        const usuario = getUsuarioLogadoNomeRHEscala();
        const agora = new Date().toISOString();

        if (status === 'LIMPAR') {
            const { error } = await client.from('rh_escalas').delete().eq('colaborador_id', String(colabId)).eq('data', dataStr);
            if (error) throw error;
            delete window.__rhEscalaState.escalasMap[key];

            if (tinhaExtraBH) await removerExtraBancoHorasRH(colabId, dataStr);
            if (tinhaAbs) await removerAbsenteismoPelaEscalaRH(colabId, dataStr);

            await client.from('rh_escalas_historico').insert([{
                filial_id: colab?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                colaborador_nome: colab?.nome || '',
                funcao: colab?.funcao || '',
                data_escala: dataStr,
                acao: 'EXCLUSAO_EXCECAO',
                status_anterior: regAnterior?.status || null,
                status_novo: 'AUTOMATICO',
                turno_anterior: regAnterior?.turno || null,
                turno_novo: null,
                observacao: obs || 'Exceção removida',
                alterado_por: usuario,
                alterado_em: agora
            }]);
        } else {
            const isFolga = ['F', 'DSR', 'FER', 'FE', 'AT', 'FA'].includes(status);
            const payload = {
                filial_id: colab?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                data: dataStr,
                status: status,
                jornada_horas: isFolga ? '-' : (jornada || '8h'),
                turno: isFolga ? null : (turno || null),
                intervalo_almoco_min: isFolga ? 0 : almocoMin,
                observacao: obs || null,
                updated_by: usuario,
                updated_at: agora
            };

            const { data, error } = await client.from('rh_escalas').upsert(payload, { onConflict: 'colaborador_id,data' }).select().single();
            if (error) throw error;
            window.__rhEscalaState.escalasMap[key] = data || payload;

            if (gerarExtraBH && !isFolga) {
                const fer = window.__rhEscalaState.feriadosMapMes[dataStr];
                const descAtiv = atividadeBH || (fer ? `Feriado Trabalhado (${fer.nome})` : 'Extra / Feriado (Escala RH)');
                await sincronizarExtraBancoHorasRH(colab, dataStr, payload.turno, descAtiv);
            } else if (!gerarExtraBH && tinhaExtraBH) {
                await removerExtraBancoHorasRH(colabId, dataStr);
            }

            if (status === 'AT' || status === 'FA') {
                await sincronizarAbsenteismoPelaEscalaRH(colab, dataStr, status, obs);
            } else if (tinhaAbs) {
                await removerAbsenteismoPelaEscalaRH(colabId, dataStr);
            }

            const mudouHorario = (regAnterior?.turno || '') !== (payload.turno || '');
            let acaoHist = 'AJUSTE_MANUAL';
            if (gerarExtraBH) acaoHist = 'EXTRA_BANCO_HORAS';
            else if (status === 'AT' || status === 'FA') acaoHist = 'ABSENTEISMO_SYNC';
            else if (mudouHorario && regAnterior?.status === status) acaoHist = 'ALTERACAO_HORARIO';

            await client.from('rh_escalas_historico').insert([{
                filial_id: payload.filial_id,
                colaborador_id: String(colabId),
                colaborador_nome: colab?.nome || '',
                funcao: colab?.funcao || '',
                data_escala: dataStr,
                acao: acaoHist,
                status_anterior: regAnterior?.status || null,
                status_novo: status,
                jornada_anterior: regAnterior?.jornada_horas || null,
                jornada_nova: payload.jornada_horas,
                turno_anterior: regAnterior?.turno || null,
                turno_novo: payload.turno,
                observacao: obs || (acaoHist === 'ALTERACAO_HORARIO' ? `Horário alterado de ${regAnterior?.turno || '-'} para ${payload.turno || '-'} (Almoço: ${formatarIntervaloAlmocoRH(almocoMin)})` : (gerarExtraBH ? 'Lançado/Editado no Banco de Horas' : ((status === 'AT' || status === 'FA') ? 'Sincronizado com Absenteísmo' : null))),
                alterado_por: usuario,
                alterado_em: agora
            }]);
        }

        atualizarKPIsEscalaRH();
        window.renderizarTabelaEscalaRH();
    } catch (err) {
        console.error('[RH Escala] Erro ao salvar:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Não foi possível salvar: ' + err.message, 'error');
    }
}

// ==================== EXECUTAR TROCA DE DIA OU COM COLEGA (SEM EXTRA) ====================
window.executarTrocaEscalaRH = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const colabId = document.getElementById('rhEscalaModalColabId').value;
    const dataA = document.getElementById('rhEscalaModalData').value;
    const tipo = document.getElementById('rhTrocaTipo').value;
    const obsTexto = document.getElementById('rhTrocaObs').value.trim();

    const colabA = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    const regA = calcularEscalaDiaAutomaticaRH(colabId, dataA);
    const usuario = getUsuarioLogadoNomeRHEscala();
    const agora = new Date().toISOString();

    if (!regA || regA.status === 'NAO_ADMITIDO' || regA.status === 'DESLIGADO') {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'O colaborador não possui escala ativa neste dia para trocar.', 'warning');
        return;
    }

    try {
        if (tipo === 'PROPRIO') {
            const dataB = document.getElementById('rhTrocaDataDestino').value;
            if (!dataB || dataB === dataA) {
                if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Selecione uma segunda data diferente para realizar a troca.', 'warning');
                return;
            }

            const regB = calcularEscalaDiaAutomaticaRH(colabId, dataB);
            if (!regB || regB.status === 'NAO_ADMITIDO' || regB.status === 'DESLIGADO') {
                if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'O colaborador não possui escala ativa na segunda data selecionada.', 'warning');
                return;
            }

            const fmtA = formatarDataBRRHEscala(dataA);
            const fmtB = formatarDataBRRHEscala(dataB);
            const notaTroca = obsTexto || `Troca de dia (${fmtA} <-> ${fmtB}) - Sem hora extra`;

            const payloadA = {
                filial_id: colabA?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                data: dataA,
                status: regB.status,
                jornada_horas: regB.jornada_horas,
                turno: regB.turno,
                intervalo_almoco_min: regB.intervalo_almoco_min ?? 60,
                observacao: notaTroca,
                updated_by: usuario,
                updated_at: agora
            };
            const payloadB = {
                filial_id: colabA?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                data: dataB,
                status: regA.status,
                jornada_horas: regA.jornada_horas,
                turno: regA.turno,
                intervalo_almoco_min: regA.intervalo_almoco_min ?? 60,
                observacao: notaTroca,
                updated_by: usuario,
                updated_at: agora
            };

            const { error } = await client.from('rh_escalas').upsert([payloadA, payloadB], { onConflict: 'colaborador_id,data' });
            if (error) throw error;

            await client.from('rh_escalas_historico').insert([
                {
                    filial_id: payloadA.filial_id,
                    colaborador_id: String(colabId),
                    colaborador_nome: colabA?.nome || '',
                    funcao: colabA?.funcao || '',
                    data_escala: dataA,
                    acao: 'TROCA_DIA',
                    status_anterior: regA.status,
                    status_novo: regB.status,
                    turno_anterior: regA.turno,
                    turno_novo: regB.turno,
                    observacao: notaTroca,
                    alterado_por: usuario,
                    alterado_em: agora
                },
                {
                    filial_id: payloadB.filial_id,
                    colaborador_id: String(colabId),
                    colaborador_nome: colabA?.nome || '',
                    funcao: colabA?.funcao || '',
                    data_escala: dataB,
                    acao: 'TROCA_DIA',
                    status_anterior: regB.status,
                    status_novo: regA.status,
                    turno_anterior: regB.turno,
                    turno_novo: regA.turno,
                    observacao: notaTroca,
                    alterado_por: usuario,
                    alterado_em: agora
                }
            ]);

            window.fecharModalDiaEscalaRH();
            await window.carregarEscalaRH();
            if (typeof Swal !== 'undefined') Swal.fire('Troca Realizada!', `Dias ${fmtA} e ${fmtB} invertidos sem gerar hora extra.`, 'success');

        } else {
            const outroId = document.getElementById('rhTrocaOutroColab').value;
            if (!outroId || String(outroId) === String(colabId)) {
                if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Selecione um colega diferente para trocar o dia.', 'warning');
                return;
            }

            const colabB = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(outroId));
            const regB = calcularEscalaDiaAutomaticaRH(outroId, dataA);
            if (!regB || regB.status === 'NAO_ADMITIDO' || regB.status === 'DESLIGADO') {
                if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'O colega selecionado não possui escala ativa nesta data.', 'warning');
                return;
            }

            const notaA = obsTexto || `Troca com ${colabB?.nome || 'colega'} - Sem hora extra`;
            const notaB = obsTexto || `Troca com ${colabA?.nome || 'colega'} - Sem hora extra`;

            const payloadA = {
                filial_id: colabA?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(colabId),
                data: dataA,
                status: regB.status,
                jornada_horas: regB.jornada_horas,
                turno: regB.turno,
                intervalo_almoco_min: regB.intervalo_almoco_min ?? 60,
                observacao: notaA,
                updated_by: usuario,
                updated_at: agora
            };
            const payloadB = {
                filial_id: colabB?.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(outroId),
                data: dataA,
                status: regA.status,
                jornada_horas: regA.jornada_horas,
                turno: regA.turno,
                intervalo_almoco_min: regA.intervalo_almoco_min ?? 60,
                observacao: notaB,
                updated_by: usuario,
                updated_at: agora
            };

            const { error } = await client.from('rh_escalas').upsert([payloadA, payloadB], { onConflict: 'colaborador_id,data' });
            if (error) throw error;

            await client.from('rh_escalas_historico').insert([
                {
                    filial_id: payloadA.filial_id,
                    colaborador_id: String(colabId),
                    colaborador_nome: colabA?.nome || '',
                    funcao: colabA?.funcao || '',
                    data_escala: dataA,
                    acao: 'TROCA_COLEGA',
                    status_anterior: regA.status,
                    status_novo: regB.status,
                    turno_anterior: regA.turno,
                    turno_novo: regB.turno,
                    observacao: notaA,
                    alterado_por: usuario,
                    alterado_em: agora
                },
                {
                    filial_id: payloadB.filial_id,
                    colaborador_id: String(outroId),
                    colaborador_nome: colabB?.nome || '',
                    funcao: colabB?.funcao || '',
                    data_escala: dataA,
                    acao: 'TROCA_COLEGA',
                    status_anterior: regB.status,
                    status_novo: regA.status,
                    turno_anterior: regB.turno,
                    turno_novo: regA.turno,
                    observacao: notaB,
                    alterado_por: usuario,
                    alterado_em: agora
                }
            ]);

            window.fecharModalDiaEscalaRH();
            await window.carregarEscalaRH();
            if (typeof Swal !== 'undefined') Swal.fire('Troca Realizada!', `Escala invertida entre ${colabA?.nome} e ${colabB?.nome} sem gerar hora extra.`, 'success');
        }
    } catch (err) {
        console.error('[RH Escala] Erro na troca:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Não foi possível concluir a troca: ' + err.message, 'error');
    }
};

// ==================== CONFIGURAR ESCALA CONTÍNUA (LOTE OU INDIVIDUAL) ====================
window.aoMudarModeloLoteRH = function() {
    const modelo = document.getElementById('rhLoteModelo')?.value || '4x2';
    const selJornada = document.getElementById('rhLoteJornada');
    if (!selJornada) return;

    if (['4x2', '4x4', '12x36'].includes(modelo)) {
        selJornada.value = '12h';
    } else {
        selJornada.value = '8h';
    }
    window.popularHorariosSelectRH('rhLoteJornada', 'rhLoteHorario');
    window.atualizarSimuladorEncaixeLetraRH();
};

window.aoMudarLetraLoteRH = function() {
    const letra = document.getElementById('rhLoteLetra')?.value || '';
    const cfgLetra = window.__rhEscalaState.letrasMap[letra];

    if (cfgLetra) {
        document.getElementById('rhLoteModelo').value = cfgLetra.modelo_escala;
        document.getElementById('rhLoteJornada').value = cfgLetra.jornada_horas;
        window.popularHorariosSelectRH('rhLoteJornada', 'rhLoteHorario', cfgLetra.horario);
        const selAlmoco = document.getElementById('rhLoteAlmoco');
        if (selAlmoco) selAlmoco.value = String((cfgLetra.intervalo_almoco_min !== null && cfgLetra.intervalo_almoco_min !== undefined) ? cfgLetra.intervalo_almoco_min : 60);
        document.getElementById('rhLoteDataInicio').value = cfgLetra.data_inicio;
        document.getElementById('rhLoteRespeitarFeriados').checked = Boolean(cfgLetra.respeitar_feriados);
    }
    window.atualizarSimuladorEncaixeLetraRH();
};

window.atualizarSimuladorEncaixeLetraRH = function() {
    const box = document.getElementById('rhLoteSimuladorEncaixe');
    if (!box) return;

    const letra = document.getElementById('rhLoteLetra')?.value || '';
    const dataEntrada = document.getElementById('rhLoteDataEntrada')?.value || '';
    const modelo = document.getElementById('rhLoteModelo')?.value || '4x2';
    const dataAncora = document.getElementById('rhLoteDataInicio')?.value || '';

    if (!letra || !dataEntrada || !dataAncora) {
        box.classList.add('hidden');
        return;
    }

    const analise = analisarPosicaoCicloRH(modelo, dataAncora, dataEntrada);
    box.classList.remove('hidden');

    if (analise.trabalhando) {
        box.className = 'md:col-span-2 rounded-lg p-3 text-xs space-y-1.5 border bg-emerald-500/10 border-emerald-500/30 text-emerald-100';
    } else {
        box.className = 'md:col-span-2 rounded-lg p-3 text-xs space-y-1.5 border bg-amber-500/10 border-amber-500/30 text-amber-100';
    }

    box.innerHTML = `
        <div class="font-bold flex items-center justify-between">
            <span><i class="fas fa-compass mr-1"></i> Encaixe na Letra ${letra} em ${formatarDataBRRHEscala(dataEntrada)}:</span>
            <span class="px-2 py-0.5 rounded bg-slate-900/70 text-white">${analise.resumoDia}</span>
        </div>
        <p class="leading-relaxed"><strong>Ajuste / Orientação:</strong> ${analise.ajuste}</p>
        <p class="text-[11px] opacity-85">Próximo início de ciclo completo da Letra ${letra}: <strong>${formatarDataBRRHEscala(analise.proximoInicioCiclo)}</strong></p>
    `;
};

window.abrirModalGerarEscalaLoteRH = function() {
    const { ano, mes } = window.__rhEscalaState;
    const titulo = document.getElementById('rhLoteModalTitulo');
    if (titulo) titulo.innerHTML = '<i class="fas fa-magic text-blue-400"></i> Configurar Escala Automática em Lote';

    const selEscopo = document.getElementById('rhLoteEscopo');
    if (selEscopo) selEscopo.value = 'FILTRADOS';

    document.getElementById('rhLoteLetra').value = '';
    document.getElementById('rhLoteDataEntrada').value = getDataHojeISORHEscala();
    const selAlmoco = document.getElementById('rhLoteAlmoco');
    if (selAlmoco) selAlmoco.value = '60';
    const inpInicio = document.getElementById('rhLoteDataInicio');
    if (inpInicio) inpInicio.value = `${ano}-${String(mes).padStart(2, '0')}-01`;

    document.getElementById('rhLoteObs').value = '';
    window.aoMudarModeloLoteRH();

    const modal = document.getElementById('modalGerarLoteEscalaRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.abrirModalConfigIndividualRH = function(colabId) {
    const colab = window.__rhEscalaState.colaboradores.find(c => String(c.id) === String(colabId));
    const cfg = window.__rhEscalaState.configMap[String(colabId)];
    const { ano, mes } = window.__rhEscalaState;

    const titulo = document.getElementById('rhLoteModalTitulo');
    if (titulo) titulo.innerHTML = `<i class="fas fa-user-cog text-emerald-400"></i> Configurar Escala Individual: ${colab ? colab.nome : ''}`;

    const selEscopo = document.getElementById('rhLoteEscopo');
    if (selEscopo) selEscopo.value = String(colabId);

    document.getElementById('rhLoteDataEntrada').value = getDataHojeISORHEscala();

    if (cfg) {
        document.getElementById('rhLoteLetra').value = cfg.letra || '';
        document.getElementById('rhLoteModelo').value = cfg.modelo_escala || '4x2';
        document.getElementById('rhLoteJornada').value = cfg.jornada_horas || '12h';
        window.popularHorariosSelectRH('rhLoteJornada', 'rhLoteHorario', cfg.horario || '');
        const selAlmoco = document.getElementById('rhLoteAlmoco');
        if (selAlmoco) selAlmoco.value = String((cfg.intervalo_almoco_min !== null && cfg.intervalo_almoco_min !== undefined) ? cfg.intervalo_almoco_min : 60);
        document.getElementById('rhLoteDataInicio').value = cfg.data_ancora || `${ano}-${String(mes).padStart(2, '0')}-01`;
        document.getElementById('rhLoteRespeitarFeriados').checked = Boolean(cfg.respeitar_feriados);
    } else {
        document.getElementById('rhLoteLetra').value = '';
        const selAlmoco = document.getElementById('rhLoteAlmoco');
        if (selAlmoco) selAlmoco.value = '60';
        document.getElementById('rhLoteDataInicio').value = `${ano}-${String(mes).padStart(2, '0')}-01`;
        document.getElementById('rhLoteRespeitarFeriados').checked = false;
        window.aoMudarModeloLoteRH();
    }

    document.getElementById('rhLoteObs').value = '';
    window.atualizarSimuladorEncaixeLetraRH();

    const modal = document.getElementById('modalGerarLoteEscalaRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.fecharModalGerarEscalaLoteRH = function() {
    const modal = document.getElementById('modalGerarLoteEscalaRH');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.executarGeracaoLoteEscalaRH = async function() {
    const client = getSupabaseClientRHEscala();
    if (!client) return;

    const escopo = document.getElementById('rhLoteEscopo').value;
    const letra = document.getElementById('rhLoteLetra')?.value || null;
    const modelo = document.getElementById('rhLoteModelo').value;
    const jornada = document.getElementById('rhLoteJornada').value;
    const horario = document.getElementById('rhLoteHorario').value;
    const almocoMin = parseInt(document.getElementById('rhLoteAlmoco')?.value ?? '60', 10);
    const dataAncora = document.getElementById('rhLoteDataInicio').value;
    const dataVigencia = document.getElementById('rhLoteDataEntrada')?.value || getDataHojeISORHEscala();
    const respeitarFeriados = document.getElementById('rhLoteRespeitarFeriados')?.checked || false;
    const obsLote = document.getElementById('rhLoteObs').value.trim();

    if (!dataAncora) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Informe a Data Âncora de início do ciclo.', 'warning');
        return;
    }

    let alvos = [];
    if (escopo === 'FILTRADOS') {
        alvos = getColaboradoresFiltradosRHEscala();
    } else if (escopo.startsWith('FUNCAO::')) {
        const fAlvo = escopo.replace('FUNCAO::', '');
        alvos = window.__rhEscalaState.colaboradores.filter(c => (c.funcao || '') === fAlvo);
    } else {
        alvos = window.__rhEscalaState.colaboradores.filter(c => String(c.id) === String(escopo));
    }

    if (alvos.length === 0) {
        if (typeof Swal !== 'undefined') Swal.fire('Atenção', 'Nenhum colaborador selecionado.', 'warning');
        return;
    }

    const turnoTipo = determinarTipoTurnoPorHorarioRH(modelo, jornada, horario);
    const usuario = getUsuarioLogadoNomeRHEscala();
    const agora = new Date().toISOString();
    const vigFmt = formatarDataBRRHEscala(dataVigencia);
    const almocoVal = isNaN(almocoMin) ? 60 : almocoMin;

    const configs = [];
    const logsLote = [];

    try {
        if (typeof Swal !== 'undefined') {
            Swal.fire({ title: `Salvando escala automática para ${alvos.length} colaborador(es)...`, allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        }

        for (const c of alvos) {
            const cfgAnt = window.__rhEscalaState.configMap[String(c.id)];
            if (cfgAnt) {
                await congelarDiasAntesVigenciaRH(cfgAnt, c, usuario, dataVigencia);
            }

            const soMudouHorario = cfgAnt && cfgAnt.modelo_escala === modelo && (cfgAnt.letra || null) === (letra || null) && (cfgAnt.horario !== horario || (cfgAnt.intervalo_almoco_min ?? 60) !== almocoVal);

            configs.push({
                filial_id: c.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(c.id),
                letra: letra || null,
                modelo_escala: modelo,
                jornada_horas: jornada,
                horario: horario,
                intervalo_almoco_min: almocoVal,
                turno_tipo: turnoTipo,
                data_ancora: dataAncora,
                respeitar_feriados: respeitarFeriados,
                updated_by: usuario,
                updated_at: agora
            });

            let acaoLog = alvos.length === 1 ? 'CONFIG_INDIVIDUAL' : 'CONFIG_ESCALA_CONTINUA';
            if (soMudouHorario) acaoLog = 'ALTERACAO_HORARIO';

            logsLote.push({
                filial_id: c.filial_id || getFilialAtualRHEscala(),
                colaborador_id: String(c.id),
                colaborador_nome: c.nome || '',
                funcao: c.funcao || '',
                data_escala: dataVigencia,
                acao: acaoLog,
                status_anterior: cfgAnt ? `${cfgAnt.letra ? '[' + cfgAnt.letra + '] ' : ''}${cfgAnt.modelo_escala} (${cfgAnt.horario})` : null,
                status_novo: `${letra ? '[' + letra + '] ' : ''}${modelo} (${horario} | Almoço ${formatarIntervaloAlmocoRH(almocoVal)})`,
                jornada_anterior: cfgAnt?.jornada_horas || null,
                jornada_nova: jornada,
                turno_anterior: cfgAnt?.horario || null,
                turno_novo: horario,
                modelo_escala: modelo,
                observacao: `${obsLote || (soMudouHorario ? `Mudança de horário/almoço: ${cfgAnt.horario} -> ${horario} (Almoço ${formatarIntervaloAlmocoRH(almocoVal)})` : `Escala contínua ${letra ? 'Letra ' + letra + ' - ' : ''}${modelo}`)} • Vigente a partir de ${vigFmt}`,
                alterado_por: usuario,
                alterado_em: agora
            });
        }

        const chunkSize = 500;
        for (let i = 0; i < configs.length; i += chunkSize) {
            const { error } = await client.from('rh_escalas_config').upsert(configs.slice(i, i + chunkSize), { onConflict: 'colaborador_id' });
            if (error) throw error;
        }

        for (let i = 0; i < logsLote.length; i += chunkSize) {
            await client.from('rh_escalas_historico').insert(logsLote.slice(i, i + chunkSize));
        }

        window.fecharModalGerarEscalaLoteRH();
        await window.carregarEscalaRH();

        if (typeof Swal !== 'undefined') {
            Swal.fire('Sucesso!', `Escala configurada a partir de ${vigFmt} para ${alvos.length} colaborador(es). Dias anteriores foram preservados!`, 'success');
        }
    } catch (err) {
        console.error('[RH Escala] Erro ao configurar lote:', err);
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Falha ao salvar: ' + err.message, 'error');
    }
};