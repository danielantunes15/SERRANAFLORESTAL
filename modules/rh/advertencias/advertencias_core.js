// ==================== modules/rh/advertencias/advertencias_core.js ====================

export const RH_ADV_STORAGE_BUCKET = 'advertencias';

export const advState = {
    advertencias: [],
    matriz: [],
    colaboradores: [],
    uploadTargetId: null
};

// -------------------- CLIENTE & CONTEXTO --------------------
export function getSupabaseClient() {
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
    if (typeof db !== 'undefined' && db.supabase) return db.supabase;
    return null;
}

export function getFilialAtual() {
    if (window.currentUser && window.currentUser.filial_id && window.currentUser.filial_id !== 'CENTRAL') {
        return parseInt(window.currentUser.filial_id, 10);
    }
    return null;
}

export function getUsuarioLogadoNome() {
    if (window.currentUser) {
        const n = window.currentUser.nome_completo || window.currentUser.nome || window.currentUser.username || window.currentUser.email;
        if (n && String(n).trim() !== '') return String(n).trim();
    }
    try {
        const sessaoStr = localStorage.getItem('ccol_user_session');
        if (sessaoStr) {
            const u = JSON.parse(sessaoStr);
            const n = u.nome_completo || u.nome || u.username || u.email;
            if (n && String(n).trim() !== '') return String(n).trim();
        }
    } catch (e) {}
    return 'Sistema';
}

// -------------------- FORMATADORES & HELPERS --------------------
export function getDataHojeISO() {
    const h = new Date();
    return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
}

export function formatarDataBR(iso) {
    if (!iso) return '-';
    const [y, m, d] = String(iso).slice(0, 10).split('-');
    return y ? `${d}/${m}/${y}` : iso;
}

export function dataPorExtenso(iso) {
    if (!iso) return '-';
    const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
    if (!y || !m || !d) return iso;
    const meses = [
        'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
        'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
    ];
    return `${String(d).padStart(2, '0')} de ${meses[m - 1]} de ${y}`;
}

export function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function sanitizarSlugStorage(str) {
    return String(str || 'SEM_NOME')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .toUpperCase() || 'SEM_NOME';
}

// -------------------- BADGES & FILTROS --------------------
export function getBadgeNatureza(natureza, subnivel) {
    const nat = String(natureza || '');
    if (nat === 'Leve') return '<span class="inline-flex items-center justify-center px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-bold text-[10px] whitespace-nowrap">Leve</span>';
    if (nat === 'Média') return '<span class="inline-flex items-center justify-center px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35 font-bold text-[10px] whitespace-nowrap">Média</span>';
    if (nat === 'Grave') return '<span class="inline-flex items-center justify-center px-2 py-0.5 rounded bg-orange-500/15 text-orange-300 border border-orange-500/35 font-bold text-[10px] whitespace-nowrap">Grave</span>';
    if (nat.startsWith('Gravíssima')) {
        const sub = subnivel ? ` (${escapeHtml(subnivel)})` : '';
        return `<span class="inline-flex items-center justify-center px-2 py-0.5 rounded bg-red-600/20 text-red-300 border border-red-500/40 font-bold text-[10px] whitespace-nowrap">Gravíssima${sub}</span>`;
    }
    return `<span class="inline-flex items-center justify-center px-2 py-0.5 rounded bg-slate-700 text-slate-300 text-[10px] whitespace-nowrap">${escapeHtml(nat || '-')}</span>`;
}

export function getBadgeNivelAplicacao(nivel) {
    const n = String(nivel || '');
    if (n.includes('Orientação')) return `<span class="inline-flex items-center px-2.5 py-1 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/35 font-bold text-[10.5px] leading-tight">Orientação Educativa</span>`;
    if (n.includes('Advertência')) return `<span class="inline-flex items-center px-2.5 py-1 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/35 font-bold text-[10.5px] leading-tight">${escapeHtml(n)}</span>`;
    if (n.includes('Suspensão')) return `<span class="inline-flex items-center px-2.5 py-1 rounded-md bg-orange-500/15 text-orange-300 border border-orange-500/35 font-bold text-[10.5px] leading-tight">Suspensão Temporária</span>`;
    if (n.includes('Rescisão')) return `<span class="inline-flex items-center px-2.5 py-1 rounded-md bg-red-600/25 text-red-200 border border-red-500/50 font-extrabold text-[10.5px] leading-tight">Rescisão Contratual</span>`;
    return `<span class="inline-flex items-center text-slate-200 font-semibold text-[10.5px]">${escapeHtml(n)}</span>`;
}

export function getBadgeStatusAprovacao(status) {
    const st = String(status || 'Aprovada');
    if (st === 'Rascunho') return '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-700/70 text-slate-300 border border-slate-600 font-bold text-[10px] whitespace-nowrap">Rascunho</span>';
    if (st === 'Aguardando Supervisor') return '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/40 font-bold text-[10px] whitespace-nowrap">Aguard. Supervisor</span>';
    if (st === 'Aguardando Coordenador') return '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/40 font-bold text-[10px] whitespace-nowrap">Aguard. Coordenador</span>';
    if (st === 'Aguardando Aprovação') return '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/40 font-bold text-[10px] whitespace-nowrap">Aguard. Gerente</span>';
    if (st === 'Aguardando Assinatura') return '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/45 font-bold text-[10px] whitespace-nowrap">Aguard. PIN Gerente</span>';
    if (st === 'Aprovada') return '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-bold text-[10px] whitespace-nowrap">Aprovada</span>';
    if (st === 'Reprovada') return '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/40 font-bold text-[10px] whitespace-nowrap">Devolvida</span>';
    if (st === 'Cancelada') return '<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/40 font-bold text-[10px] whitespace-nowrap">Cancelada</span>';
    return `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-700 text-slate-300 text-[10px] font-bold whitespace-nowrap">${escapeHtml(st)}</span>`;
}

export function getAdvertenciasFiltradas() {
    const busca = (document.getElementById('rhAdvBusca')?.value || '').trim().toLowerCase();
    const nat = document.getElementById('rhAdvFiltroNatureza')?.value || '';
    const nivel = document.getElementById('rhAdvFiltroNivel')?.value || '';
    const aprov = document.getElementById('rhAdvFiltroAprovacao')?.value || '';
    const ass = document.getElementById('rhAdvFiltroAssinatura')?.value || '';
    const mes = document.getElementById('rhAdvFiltroMes')?.value || '';

    return (advState.advertencias || []).filter(a => {
        if (busca) {
            const hay = `${a.colaborador_nome || ''} ${a.colaborador_matricula || ''} ${a.codigo_desvio || ''} ${a.descricao_desvio || ''} ${a.placa_equipamento || ''} ${a.aplicado_por || ''}`.toLowerCase();
            if (!hay.includes(busca)) return false;
        }
        if (nat && a.natureza_desvio !== nat) return false;
        if (nivel && a.nivel_aplicacao !== nivel) return false;
        if (aprov && (a.status_aprovacao || 'Aprovada') !== aprov) return false;
        if (ass && a.status_assinatura !== ass) return false;
        if (mes && !String(a.data_ocorrencia || '').startsWith(mes)) return false;
        return true;
    });
}

// -------------------- SERVIÇOS SUPABASE (DB + STORAGE) --------------------
export async function carregarDadosIniciaisDB() {
    const client = getSupabaseClient();
    if (!client) throw new Error('Cliente Supabase não inicializado.');

    const filialId = getFilialAtual();

    let colabs = [];
    if (typeof db !== 'undefined' && typeof db.getColaboradores === 'function') {
        colabs = await db.getColaboradores();
    } else {
        let qCol = client
            .from('colaboradores')
            .select('id, nome, cod_funcionario, funcao, status, ativo, data_desligamento, filial_id, cpf')
            .order('nome', { ascending: true });
        if (filialId !== null) qCol = qCol.eq('filial_id', filialId);
        const { data } = await qCol;
        colabs = data || [];
    }

    const colaboradoresAtivos = (colabs || [])
        .filter(c =>
            c.ativo !== false &&
            !c.data_desligamento &&
            !String(c.status || 'ATIVO').toUpperCase().includes('INATIVO') &&
            !String(c.status || 'ATIVO').toUpperCase().includes('DESLIGADO')
        )
        .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

    let qAdv = client
        .from('rh_advertencias')
        .select('*')
        .order('data_ocorrencia', { ascending: false })
        .order('id', { ascending: false });
    if (filialId !== null) qAdv = qAdv.eq('filial_id', filialId);

    const [resMat, resAdv] = await Promise.all([
        client.from('rh_matriz_consequencias').select('*').eq('ativo', true).order('codigo', { ascending: true }),
        qAdv
    ]);

    if (resMat.error) throw resMat.error;
    if (resAdv.error) throw resAdv.error;

    return {
        colaboradores: colaboradoresAtivos,
        matriz: resMat.data || [],
        advertencias: resAdv.data || []
    };
}

export async function salvarAdvertenciaDB(id, payload) {
    const client = getSupabaseClient();
    if (!client) throw new Error('Cliente Supabase não inicializado.');

    if (id) {
        const { error } = await client.from('rh_advertencias').update(payload).eq('id', id);
        if (error) throw error;
        return Number(id);
    }

    const { data, error } = await client
        .from('rh_advertencias')
        .insert([payload])
        .select('id')
        .single();
    if (error) throw error;
    return data?.id || null;
}

export async function excluirAdvertenciaDB(id, arquivoPath = null) {
    const client = getSupabaseClient();
    if (!client) throw new Error('Cliente Supabase não inicializado.');

    if (arquivoPath) {
        await client.storage.from(RH_ADV_STORAGE_BUCKET).remove([arquivoPath]).catch(() => {});
    }
    const { error } = await client.from('rh_advertencias').delete().eq('id', id);
    if (error) throw error;
}

export async function uploadPdfAssinadoDB(reg, file) {
    const client = getSupabaseClient();
    if (!client) throw new Error('Cliente Supabase não inicializado.');

    const pastaColab = sanitizarSlugStorage(reg.colaborador_nome);
    const codLimpo = sanitizarSlugStorage(reg.codigo_desvio || 'MEDIDA');
    const dataRef = String(reg.data_ocorrencia || getDataHojeISO()).slice(0, 10);

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    let ext = 'pdf';
    let contentType = 'application/pdf';
    if (!isPdf) {
        if (file.type === 'image/png' || /\.png$/i.test(file.name)) {
            ext = 'png';
            contentType = 'image/png';
        } else if (file.type === 'image/webp' || /\.webp$/i.test(file.name)) {
            ext = 'webp';
            contentType = 'image/webp';
        } else {
            ext = 'jpg';
            contentType = 'image/jpeg';
        }
    }

    const storagePath = `${pastaColab}/${dataRef}_${codLimpo}_ID${reg.id}_${Date.now()}.${ext}`;

    const { error: uploadError } = await client.storage
        .from(RH_ADV_STORAGE_BUCKET)
        .upload(storagePath, file, {
            contentType,
            upsert: true
        });
    if (uploadError) throw uploadError;

    const { data: pubData } = client.storage
        .from(RH_ADV_STORAGE_BUCKET)
        .getPublicUrl(storagePath);

    const novoStatus = reg.status_assinatura === 'Pendente Assinatura' ? 'Assinado' : reg.status_assinatura;

    const { error: updError } = await client
        .from('rh_advertencias')
        .update({
            arquivo_assinado_url: pubData?.publicUrl || null,
            arquivo_assinado_path: storagePath,
            arquivo_assinado_nome: file.name,
            status_assinatura: novoStatus,
            updated_by: getUsuarioLogadoNome(),
            updated_at: new Date().toISOString()
        })
        .eq('id', reg.id);
    if (updError) throw updError;

    if (reg.arquivo_assinado_path && reg.arquivo_assinado_path !== storagePath) {
        await client.storage.from(RH_ADV_STORAGE_BUCKET).remove([reg.arquivo_assinado_path]).catch(() => {});
    }
}

export async function obterUrlPdfAssinadoDB(reg) {
    const client = getSupabaseClient();
    let url = reg.arquivo_assinado_url || null;

    if (client && reg.arquivo_assinado_path) {
        try {
            const { data, error } = await client.storage
                .from(RH_ADV_STORAGE_BUCKET)
                .createSignedUrl(reg.arquivo_assinado_path, 300);
            if (!error && data?.signedUrl) url = data.signedUrl;
        } catch (e) {}
    }

    return url;
}

export async function salvarItemMatrizDB(id, payload) {
    const client = getSupabaseClient();
    if (!client) throw new Error('Cliente Supabase não inicializado.');

    if (id) {
        const { error } = await client.from('rh_matriz_consequencias').update(payload).eq('id', id);
        if (error) throw error;
    } else {
        const { error } = await client.from('rh_matriz_consequencias').insert([payload]);
        if (error) throw error;
    }
}

export async function excluirItemMatrizDB(id) {
    const client = getSupabaseClient();
    if (!client) throw new Error('Cliente Supabase não inicializado.');

    const { error } = await client.from('rh_matriz_consequencias').delete().eq('id', id);
    if (error) throw error;
}