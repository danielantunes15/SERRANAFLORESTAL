// ==================== modules/tecnologia/gestao_filiais/gestao_filiais.js ====================

let listaFiliais = [];

function escFilial(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function notificarFilial(msg, tipo = 'info') {
    if (typeof window.mostrarToast === 'function') window.mostrarToast(msg, tipo);
    else if (typeof Swal !== 'undefined') {
        Swal.fire({
            toast: true, position: 'top-end',
            icon: tipo === 'error' ? 'error' : (tipo === 'success' ? 'success' : (tipo === 'warning' ? 'warning' : 'info')),
            title: msg, showConfirmButton: false, timer: 3200,
            background: '#1e293b', color: '#f8fafc'
        });
    } else alert(msg);
}

function obterPermissoesFiliais() {
    const u = window.currentUser || null;
    const isAdmin = !!(u && (u.role === 'SuperAdmin' || u.role === 'Admin'));
    const check = (acao, fallback) => {
        if (isAdmin) return true;
        if (typeof window.podeExecutar === 'function') return window.podeExecutar('gestao_filiais', acao);
        return fallback;
    };
    return {
        criar: check('criar', false),
        editar: check('editar', false),
        excluir: check('excluir', false),
        isAdmin
    };
}

window.formatarCnpjFilial = function(valor) {
    const d = String(valor || '').replace(/\D/g, '').slice(0, 14);
    if (d.length <= 2) return d;
    if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
    if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
    if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
};

function validarCnpjFilial(cnpj) {
    const d = String(cnpj || '').replace(/\D/g, '');
    if (!d) return true; // opcional
    if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;

    const calcDig = (base, pesos) => {
        let soma = 0;
        for (let i = 0; i < pesos.length; i++) soma += Number(base[i]) * pesos[i];
        const resto = soma % 11;
        return resto < 2 ? 0 : 11 - resto;
    };
    const d1 = calcDig(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = calcDig(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    return Number(d[12]) === d1 && Number(d[13]) === d2;
}

window.renderizarGestaoFiliais = async function() {
    const perms = obterPermissoesFiliais();
    const btnNova = document.getElementById('btnNovaFilial');
    if (btnNova) btnNova.style.display = perms.criar ? 'inline-flex' : 'none';
    await carregarFiliais();
};

async function carregarFiliais() {
    const tbody = document.getElementById('tabelaFiliaisBody');
    if (!tbody || !window.supabaseClient) return;

    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:24px; color:#94a3b8;"><i class="fas fa-spinner fa-spin"></i> Carregando filiais e indicadores...</td></tr>';

    try {
        let dados = [];
        const rpcRes = await window.supabaseClient.rpc('sgc_filiais_resumo_indicadores');
        if (!rpcRes.error && rpcRes.data && rpcRes.data.ok && Array.isArray(rpcRes.data.filiais)) {
            dados = rpcRes.data.filiais;
        } else {
            const { data, error } = await window.supabaseClient.from('filiais').select('*').order('id', { ascending: true });
            if (error) throw error;
            dados = data || [];
        }

        listaFiliais = dados;

        const ativas = listaFiliais.filter(f => (f.status || 'Ativa') === 'Ativa').length;
        const totalUsers = listaFiliais.reduce((acc, f) => acc + Number(f.usuarios_ativos || 0), 0);
        const totalFrota = listaFiliais.reduce((acc, f) => acc + Number(f.frota_ativa || 0), 0);

        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = Number(v || 0).toLocaleString('pt-BR'); };
        setTxt('kpiTotalFiliais', listaFiliais.length);
        setTxt('kpiFiliaisAtivas', ativas);
        setTxt('kpiFiliaisUsuarios', totalUsers);
        setTxt('kpiFiliaisFrota', totalFrota);

        window.filtrarTabelaFiliais();
    } catch (e) {
        console.error('Erro ao carregar filiais', e);
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: #ef4444; padding: 20px;">Erro ao carregar filiais: ${escFilial(e.message || e)}</td></tr>`;
    }
}

window.filtrarTabelaFiliais = function() {
    const tbody = document.getElementById('tabelaFiliaisBody');
    const infoEl = document.getElementById('infoFiliaisFiltradas');
    if (!tbody) return;

    const termo = (document.getElementById('filtroFilialBusca')?.value || '').toLowerCase().trim();
    const stFiltro = document.getElementById('filtroFilialStatus')?.value || '';

    const filtradas = listaFiliais.filter(f => {
        const st = f.status || 'Ativa';
        if (stFiltro && st !== stFiltro) return false;
        if (termo) {
            const hay = `${f.nome || ''} ${f.razao_social || ''} ${f.cnpj || ''} ${f.cidade || ''} ${f.uf || ''} ${f.cidade_documentos || ''}`.toLowerCase();
            if (!hay.includes(termo)) return false;
        }
        return true;
    });

    if (infoEl) infoEl.textContent = `${filtradas.length} de ${listaFiliais.length} unidade(s)`;

    if (filtradas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: #94a3b8; padding: 26px;">Nenhuma filial encontrada para os filtros selecionados.</td></tr>';
        return;
    }

    const perms = obterPermissoesFiliais();

    tbody.innerHTML = filtradas.map(f => {
        const ativa = (f.status || 'Ativa') === 'Ativa';
        const statusBadge = ativa
            ? '<span style="background: rgba(16, 185, 129, 0.18); color: #34d399; border: 1px solid rgba(16,185,129,0.35); padding: 3px 9px; border-radius: 999px; font-size: 0.72rem; font-weight: 700;">Ativa</span>'
            : '<span style="background: rgba(239, 68, 68, 0.18); color: #f87171; border: 1px solid rgba(239,68,68,0.35); padding: 3px 9px; border-radius: 999px; font-size: 0.72rem; font-weight: 700;">Inativa</span>';

        let alcadaBadge = '<span style="background:rgba(148,163,184,0.14); color:#cbd5e1; border:1px solid rgba(148,163,184,0.3); padding:2px 8px; border-radius:6px; font-size:0.71rem; font-weight:700;">Automático</span>';
        if (f.exige_coordenador_padrao === true) {
            alcadaBadge = '<span style="background:rgba(99,102,241,0.18); color:#a5b4fc; border:1px solid rgba(129,140,248,0.4); padding:2px 8px; border-radius:6px; font-size:0.71rem; font-weight:700;">Exige Coordenador</span>';
        } else if (f.exige_coordenador_padrao === false) {
            alcadaBadge = '<span style="background:rgba(14,165,233,0.16); color:#7dd3fc; border:1px solid rgba(56,189,248,0.4); padding:2px 8px; border-radius:6px; font-size:0.71rem; font-weight:700;">Sup. → Gerente</span>';
        }

        const pct = Math.round(Number(f.percentual_adesao || 0));
        const corBar = pct >= 80 ? '#34d399' : (pct >= 50 ? '#38bdf8' : '#fbbf24');
        const locLinha = [f.cidade, f.uf].filter(Boolean).join(' / ') || '—';

        return `
            <tr>
                <td style="color: #94a3b8; font-weight: 700; font-family: monospace;">#${Number(f.id)}</td>
                <td>
                    <div style="font-weight: 700; color: #f8fafc; font-size: 0.92rem;">${escFilial(f.nome)}</div>
                    <div style="font-size: 0.75rem; color: #94a3b8; margin-top: 2px;">
                        ${f.razao_social ? escFilial(f.razao_social) + ' • ' : ''}<span style="font-family:monospace;">${escFilial(f.cnpj || 'CNPJ não informado')}</span>
                    </div>
                </td>
                <td>
                    <div style="color: #e2e8f0; font-size: 0.82rem;">${escFilial(locLinha)}</div>
                    <div style="font-size: 0.72rem; color: #94a3b8; margin-top: 2px;">
                        ${f.telefone ? `<i class="fas fa-phone" style="font-size:0.65rem;"></i> ${escFilial(f.telefone)}` : (f.cidade_documentos ? `Docs: ${escFilial(f.cidade_documentos)}` : '—')}
                    </div>
                </td>
                <td style="text-align:center;">${alcadaBadge}</td>
                <td style="text-align:center;">
                    <div style="font-size:0.8rem; font-weight:700; color:#f8fafc;">${Number(f.usuarios_ativos || 0)} ativos <span style="color:${corBar};">(${pct}%)</span></div>
                    <div class="filial-mini-bar" title="${Number(f.usuarios_prontos || 0)} de ${Number(f.usuarios_ativos || 0)} prontos para assinar">
                        <div style="width:${pct}%; background:${corBar};"></div>
                    </div>
                </td>
                <td style="text-align:center; font-weight:700; color:#cbd5e1;">${Number(f.frota_ativa || 0)}</td>
                <td style="text-align:center;">${statusBadge}</td>
                <td style="text-align:right; white-space:nowrap;">
                    ${perms.editar ? `
                        <button type="button" class="btn-action-sm edit" title="Editar Filial" onclick="editarFilial(${Number(f.id)})"><i class="fas fa-pen"></i></button>
                        <button type="button" class="btn-action-sm ${ativa ? 'toggle-off' : 'toggle-on'}" title="${ativa ? 'Inativar Filial' : 'Reativar Filial'}" onclick="alternarStatusFilial(${Number(f.id)})">
                            <i class="fas ${ativa ? 'fa-pause' : 'fa-play'}"></i>
                        </button>` : ''}
                    ${perms.excluir ? `
                        <button type="button" class="btn-action-sm delete" title="Excluir Filial" onclick="excluirFilial(${Number(f.id)})"><i class="fas fa-trash"></i></button>` : ''}
                </td>
            </tr>
        `;
    }).join('');
};

window.abrirModalFilial = function() {
    if (!obterPermissoesFiliais().criar) {
        notificarFilial('Seu perfil não possui permissão para cadastrar filiais.', 'error');
        return;
    }
    document.getElementById('formFilial').reset();
    document.getElementById('filialId').value = '';
    document.getElementById('filialRegraCoordenador').value = 'AUTO';
    document.getElementById('modalFilialTitulo').innerHTML = '<i class="fas fa-building" style="color:#38bdf8;"></i> Cadastrar Nova Filial';
    document.getElementById('modalFilial').style.display = 'flex';
};

window.fecharModalFilial = function() {
    const m = document.getElementById('modalFilial');
    if (m) m.style.display = 'none';
};

window.editarFilial = function(id) {
    if (!obterPermissoesFiliais().editar) {
        notificarFilial('Seu perfil não possui permissão para editar filiais.', 'error');
        return;
    }
    const filial = listaFiliais.find(f => Number(f.id) === Number(id));
    if (!filial) return;

    document.getElementById('filialId').value = filial.id;
    document.getElementById('filialNome').value = filial.nome || '';
    document.getElementById('filialRazaoSocial').value = filial.razao_social || '';
    document.getElementById('filialCnpj').value = filial.cnpj ? window.formatarCnpjFilial(filial.cnpj) : '';
    document.getElementById('filialTelefone').value = filial.telefone || '';
    document.getElementById('filialCidade').value = filial.cidade || '';
    document.getElementById('filialUf').value = filial.uf || '';
    document.getElementById('filialCidadeDocs').value = filial.cidade_documentos || '';
    document.getElementById('filialEndereco').value = filial.endereco || '';
    document.getElementById('filialStatus').value = filial.status || 'Ativa';

    const regra = filial.exige_coordenador_padrao === true ? 'SIM' : (filial.exige_coordenador_padrao === false ? 'NAO' : 'AUTO');
    document.getElementById('filialRegraCoordenador').value = regra;

    document.getElementById('modalFilialTitulo').innerHTML = `<i class="fas fa-pen" style="color:#38bdf8;"></i> Editar Filial #${Number(filial.id)}`;
    document.getElementById('modalFilial').style.display = 'flex';
};

window.salvarFilial = async function(e) {
    e.preventDefault();
    const perms = obterPermissoesFiliais();
    const id = document.getElementById('filialId').value;
    if (!id && !perms.criar) { notificarFilial('Sem permissão para criar filiais.', 'error'); return; }
    if (id && !perms.editar) { notificarFilial('Sem permissão para editar filiais.', 'error'); return; }

    const cnpjRaw = document.getElementById('filialCnpj').value.trim();
    if (cnpjRaw && !validarCnpjFilial(cnpjRaw)) {
        notificarFilial('CNPJ inválido. Confira os dígitos informados.', 'warning');
        return;
    }

    const regraSel = document.getElementById('filialRegraCoordenador').value;
    const exigeCoord = regraSel === 'SIM' ? true : (regraSel === 'NAO' ? false : null);

    const cidade = document.getElementById('filialCidade').value.trim();
    const uf = document.getElementById('filialUf').value.trim();
    const cidadeDocsInp = document.getElementById('filialCidadeDocs').value.trim();

    const filialData = {
        nome: document.getElementById('filialNome').value.trim(),
        razao_social: document.getElementById('filialRazaoSocial').value.trim() || null,
        cnpj: cnpjRaw ? window.formatarCnpjFilial(cnpjRaw) : null,
        telefone: document.getElementById('filialTelefone').value.trim() || null,
        cidade: cidade || null,
        uf: uf || null,
        cidade_documentos: cidadeDocsInp || (cidade && uf ? `${cidade}/${uf}` : null),
        endereco: document.getElementById('filialEndereco').value.trim() || null,
        status: document.getElementById('filialStatus').value || 'Ativa',
        exige_coordenador_padrao: exigeCoord
    };

    const btn = document.getElementById('btnSalvarFilial');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...'; }

    try {
        if (id) {
            const anterior = listaFiliais.find(f => Number(f.id) === Number(id)) || null;
            const { error } = await window.supabaseClient.from('filiais').update(filialData).eq('id', id);
            if (error) throw error;

            if (typeof window.registrarLogAuditoria === 'function') {
                await window.registrarLogAuditoria(
                    'Tecnologia', 'Edição de Filial',
                    `Filial #${id} atualizada: ${filialData.nome}`,
                    'Alerta', anterior, filialData, 'filiais', id
                );
            }
            notificarFilial('Filial atualizada com sucesso!', 'success');
        } else {
            const { data: nova, error } = await window.supabaseClient.from('filiais').insert([filialData]).select('id').single();
            if (error) throw error;

            if (typeof window.registrarLogAuditoria === 'function') {
                await window.registrarLogAuditoria(
                    'Tecnologia', 'Criação de Filial',
                    `Nova filial cadastrada: ${filialData.nome}`,
                    'Info', null, filialData, 'filiais', nova?.id || null
                );
            }
            notificarFilial('Filial cadastrada com sucesso!', 'success');
        }

        window.fecharModalFilial();
        await carregarFiliais();
    } catch (err) {
        console.error(err);
        notificarFilial('Erro ao salvar filial: ' + (err.message || err), 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Salvar Filial'; }
    }
};

window.alternarStatusFilial = async function(id) {
    if (!obterPermissoesFiliais().editar) {
        notificarFilial('Sem permissão para alterar status de filiais.', 'error');
        return;
    }
    const filial = listaFiliais.find(f => Number(f.id) === Number(id));
    if (!filial) return;

    const novoStatus = (filial.status || 'Ativa') === 'Ativa' ? 'Inativa' : 'Ativa';
    const ok = typeof window.confirmarAcaoSGC === 'function'
        ? await window.confirmarAcaoSGC({
            titulo: `${novoStatus === 'Inativa' ? 'Inativar' : 'Reativar'} filial?`,
            texto: `Deseja alterar o status de "${filial.nome}" para ${novoStatus}?`,
            textoConfirmar: novoStatus === 'Inativa' ? 'Sim, inativar' : 'Sim, reativar',
            icone: 'warning',
            corConfirmar: novoStatus === 'Inativa' ? '#d97706' : '#10b981'
        })
        : confirm(`Alterar status de "${filial.nome}" para ${novoStatus}?`);

    if (!ok) return;

    try {
        const { error } = await window.supabaseClient.from('filiais').update({ status: novoStatus }).eq('id', id);
        if (error) throw error;

        if (typeof window.registrarLogAuditoria === 'function') {
            await window.registrarLogAuditoria(
                'Tecnologia', 'Alteração de Status de Filial',
                `Status da filial "${filial.nome}" alterado de ${filial.status || 'Ativa'} para ${novoStatus}.`,
                'Alerta', { status: filial.status || 'Ativa' }, { status: novoStatus }, 'filiais', id
            );
        }
        notificarFilial(`Filial marcada como ${novoStatus}.`, 'success');
        await carregarFiliais();
    } catch (err) {
        notificarFilial('Erro ao alterar status: ' + (err.message || err), 'error');
    }
};

window.excluirFilial = async function(id) {
    if (!obterPermissoesFiliais().excluir) {
        notificarFilial('Seu perfil não possui permissão para excluir filiais.', 'error');
        return;
    }
    const filial = listaFiliais.find(f => Number(f.id) === Number(id));
    if (!filial) return;

    const ok = typeof window.confirmarAcaoSGC === 'function'
        ? await window.confirmarAcaoSGC({
            titulo: 'Excluir filial?',
            texto: `Deseja realmente excluir "${filial.nome}"? Se houver registros vinculados, use Inativar.`,
            textoConfirmar: 'Sim, excluir',
            icone: 'warning',
            corConfirmar: '#ef4444'
        })
        : confirm(`Deseja excluir a filial "${filial.nome}"?`);

    if (!ok) return;

    try {
        const { error } = await window.supabaseClient.from('filiais').delete().eq('id', id);
        if (error) throw error;

        if (typeof window.registrarLogAuditoria === 'function') {
            await window.registrarLogAuditoria(
                'Tecnologia', 'Exclusão de Filial',
                `Filial excluída: ${filial.nome}`,
                'Crítico', filial, null, 'filiais', id
            );
        }
        notificarFilial('Filial removida com sucesso.', 'success');
        await carregarFiliais();
    } catch (err) {
        console.error('Erro ao excluir filial', err);
        if (err.code === '23503' || err.message?.includes('Foreign key violation')) {
            notificarFilial('Não é possível excluir esta filial porque há registros vinculados a ela. Utilize o botão Inativar.', 'warning');
        } else {
            notificarFilial('Erro ao excluir filial: ' + (err.message || err), 'error');
        }
    }
};
