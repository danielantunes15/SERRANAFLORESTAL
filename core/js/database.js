// Configuração do Supabase
const supabaseUrl = 'https://eufqcuyzfvomnoaplhgj.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV1ZnFjdXl6ZnZvbW5vYXBsaGdqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMzOTA2NzMsImV4cCI6MjA5ODk2NjY3M30.VyJkfzTIru5GS0bkQowWHUGoglBGipTRcXGDCTH8jxk';
const supabaseClient = window.supabase.createClient(supabaseUrl, supabaseKey);
window.supabaseClient = supabaseClient;

// ================= LÓGICA SAAS (MULTI-FILIAL) =================
function aplicarFiltroFilial(query) {
    if (!window.currentUser) return query; 
    
    if (window.currentUser.filial_id === null && (window.currentUser.role === 'SuperAdmin' || window.currentUser.role === 'Admin')) {
        return query; 
    }
    
    if (window.currentUser.filial_id === undefined || window.currentUser.filial_id === null) {
        return query.is('filial_id', null); 
    }
    
    return query.eq('filial_id', window.currentUser.filial_id);
}

function injetarFilial(obj) {
    if (!window.currentUser) return obj; 
    if (obj.filial_id !== undefined) return obj; 
    if (window.currentUser.filial_id === null) return obj; 
    return { ...obj, filial_id: window.currentUser.filial_id };
}

window.aplicarFiltroFilial = aplicarFiltroFilial;
window.injetarFilial = injetarFilial;
// ===============================================================

const db = {
    // --- GESTÃO DE FILIAIS ---
    async getFiliais() {
        try {
            const { data, error } = await supabaseClient.from('filiais').select('*').eq('status', 'Ativa').order('nome', { ascending: true });
            if (error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getFiliais:", e); return []; }
    },
    async getTodasFiliaisAdmin() {
        try {
            const { data, error } = await supabaseClient.from('filiais').select('*').order('nome', { ascending: true });
            if (error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getTodasFiliaisAdmin:", e); return []; }
    },
    async addFilial(filial) {
        await supabaseClient.from('filiais').insert([filial]);
    },
    async updateFilialStatus(id, status) {
        await supabaseClient.from('filiais').update({ status }).eq('id', id);
    },
    async updateFilialDados(id, dados) {
        await supabaseClient.from('filiais').update(dados).eq('id', id);
    },

    // --- LOGIN E USUÁRIOS ---
    ultimoErroUsuario: null,
    async getUsuarioByUsername(username) {
        this.ultimoErroUsuario = null;
        try {
            let { data, error } = await supabaseClient
                .from('usuarios')
                .select('*, filiais!usuarios_filial_id_fkey(nome)')
                .eq('username', username)
                .maybeSingle();

            if (error) {
                console.warn("Fallback getUsuarioByUsername (sem embed de filiais):", error.message || error);
                const resSimples = await supabaseClient
                    .from('usuarios')
                    .select('*')
                    .eq('username', username)
                    .maybeSingle();
                if (resSimples.error) throw resSimples.error;
                data = resSimples.data;
            }
            return data;
        } catch(e) {
            this.ultimoErroUsuario = e;
            console.error("Erro getUsuarioByUsername:", e);
            return null;
        }
    },
    async updateUsuarioSenha(id, senha_hash) {
        await supabaseClient.from('usuarios').update({ senha_hash: senha_hash, primeiro_acesso: false }).eq('id', id);
    },
    async getUsuarios(filialId = 'TODAS') {
        try {
            const montarQuery = (selectStr) => {
                let query = supabaseClient.from('usuarios').select(selectStr).order('id', { ascending: true });
                if (window.currentUser && ['SuperAdmin', 'Admin'].includes(window.currentUser.role)) {
                    if (filialId && filialId !== 'TODAS') {
                        if (filialId === null || filialId === 'NULL' || filialId === 'CENTRAL') query = query.is('filial_id', null);
                        else query = query.eq('filial_id', filialId);
                    }
                } else {
                    query = aplicarFiltroFilial(query);
                }
                return query;
            };

            let { data, error } = await montarQuery('*, filiais!usuarios_filial_id_fkey(nome)');
            if (error) {
                console.warn("Fallback getUsuarios (sem embed de filiais):", error.message || error);
                const resSimples = await montarQuery('*');
                if (resSimples.error) throw resSimples.error;
                data = resSimples.data;
            }
            return data || [];
        } catch(e) { console.error("Erro getUsuarios:", e); return []; }
    },
    async addUsuario(usuario) {
        const { data, error } = await supabaseClient.from('usuarios').insert([injetarFilial(usuario)]).select().maybeSingle();
        if (error) throw error;
        return data;
    },
    async updateUsuarioSenhaEReset(id, senha_hash) {
        const { error } = await supabaseClient.from('usuarios').update({ senha_hash: senha_hash, primeiro_acesso: true }).eq('id', id);
        if (error) throw error;
        try {
            await supabaseClient.from('usuarios').update({ tentativas_login_falhas: 0, bloqueado_ate: null }).eq('id', id);
        } catch(e) {}
    },
    async deleteUsuario(id) {
        const { error } = await supabaseClient.from('usuarios').delete().eq('id', id);
        if (error) throw error;
    },
    async updateUsuarioStatus(id, status) {
        const { error } = await supabaseClient.from('usuarios').update({ status: status }).eq('id', id);
        if (error) throw error;
    },
    async updateUsuarioDadosSeguranca(id, updates) {
        try {
            const { error } = await supabaseClient.from('usuarios').update(updates).eq('id', id);
            if (error) throw error;
        } catch(e) {
            console.warn("Aviso updateUsuarioDadosSeguranca:", e.message || e);
        }
    },
    async getUsuariosFiliaisMap() {
        try {
            const { data, error } = await supabaseClient.from('usuarios_filiais').select('usuario_id, filial_id');
            if (error || !data) return null;
            const mapa = {};
            data.forEach(row => {
                const key = String(row.usuario_id);
                if (!mapa[key]) mapa[key] = [];
                const fId = parseInt(row.filial_id, 10);
                if (!isNaN(fId) && !mapa[key].includes(fId)) mapa[key].push(fId);
            });
            return mapa;
        } catch(e) {
            return null;
        }
    },
    async getFiliaisExtrasUsuario(userId) {
        try {
            if (!userId) return null;
            const { data, error } = await supabaseClient
                .from('usuarios_filiais')
                .select('filial_id')
                .eq('usuario_id', userId);
            if (error || !data) return null;
            return data.map(r => parseInt(r.filial_id, 10)).filter(n => !isNaN(n) && n > 0);
        } catch(e) {
            return null;
        }
    },
    async setFiliaisExtrasUsuario(userId, filiaisIds) {
        const idsLimpos = [...new Set((filiaisIds || []).map(v => parseInt(v, 10)).filter(n => !isNaN(n) && n > 0))];
        const { error: delErr } = await supabaseClient.from('usuarios_filiais').delete().eq('usuario_id', userId);
        if (delErr) throw delErr;
        if (idsLimpos.length > 0) {
            const rows = idsLimpos.map(filial_id => ({ usuario_id: userId, filial_id }));
            const { error: insErr } = await supabaseClient.from('usuarios_filiais').insert(rows);
            if (insErr) throw insErr;
        }
    },

    // --- LOGS DE SEGURANÇA E AUDITORIA ---
    async getLogs() {
        try {
            const query = supabaseClient.from('logs_exclusao')
                .select('id, data_hora, usuario, acao, detalhes, severidade, ip_address, filial_id')
                .order('data_hora', { ascending: false })
                .limit(50);
            const { data, error } = await aplicarFiltroFilial(query);
            if(error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getLogs:", e); return []; }
    },
    async getLogsPaginados(page = 1, limit = 30, filtros = {}) {
        try {
            const start = (page - 1) * limit;
            const end = start + limit - 1;

            let query = supabaseClient.from('logs_exclusao')
                .select('id, data_hora, usuario, acao, detalhes, severidade, ip_address, tabela_afetada, registro_id, filial_id, filiais(nome)', { count: 'exact' })
                .order('data_hora', { ascending: false })
                .range(start, end);
            
            const filialId = filtros.filialId || 'TODAS';
            if (window.currentUser && ['SuperAdmin', 'Admin'].includes(window.currentUser.role)) {
                if (filialId !== 'TODAS') {
                    if (filialId === null || filialId === 'NULL') query = query.is('filial_id', null);
                    else query = query.eq('filial_id', filialId);
                }
            } else {
                query = aplicarFiltroFilial(query);
            }

            if (filtros.modulo && filtros.modulo !== 'TODOS') {
                let chaves = '';
                switch(filtros.modulo) {
                    case 'Logistica': chaves = 'acao.ilike.%motorista%,acao.ilike.%conjunto%,acao.ilike.%escala%,acao.ilike.%frota%,acao.ilike.%documento%,acao.ilike.%recado%,detalhes.ilike.%motorista%,detalhes.ilike.%escala%'; break;
                    case 'Manutencao': chaves = 'acao.ilike.%os%,acao.ilike.%ordem%,acao.ilike.%serviço%,acao.ilike.%peça%,acao.ilike.%almoxarifado%,detalhes.ilike.%os%,detalhes.ilike.%ordem%'; break;
                    case 'Indicadores': chaves = 'acao.ilike.%indicador%,acao.ilike.%relatório%,detalhes.ilike.%painel%'; break;
                    case 'Configuracoes': chaves = 'acao.ilike.%usuário%,acao.ilike.%filial%,acao.ilike.%permiss%,detalhes.ilike.%usuário%'; break;
                }
                if (chaves !== '') query = query.or(chaves);
            }

            if (filtros.usuario && filtros.usuario !== 'TODOS') query = query.eq('usuario', filtros.usuario);
            if (filtros.dataInicio) query = query.gte('data_hora', `${filtros.dataInicio}T00:00:00`);
            if (filtros.dataFim) query = query.lte('data_hora', `${filtros.dataFim}T23:59:59`);
            
            const { data, count, error } = await query;
            if (error) throw error;
            return { data: data || [], total: count || 0 };
        } catch(e) { console.error("Erro getLogsPaginados:", e); return { data: [], total: 0 }; }
    },
    async addLog(acao, detalhes) {
        try {
            if (!window.currentUser) return;
            await supabaseClient.from('logs_exclusao').insert([injetarFilial({ usuario: window.currentUser.username, acao, detalhes })]);
        } catch(e) { console.error("Erro addLog", e); }
    },

    // --- CONJUNTOS / TRINCAS ---
    async getConjuntos() {
        try {
            const query = supabaseClient.from('conjuntos').select('*').order('id', { ascending: true });
            const { data, error } = await aplicarFiltroFilial(query);
            if(error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getConjuntos:", e); return []; }
    },
    async addConjunto(conjunto) {
        await supabaseClient.from('conjuntos').insert([injetarFilial(conjunto)]);
    },
    async deleteConjunto(id) {
        await supabaseClient.from('conjuntos').delete().eq('id', id);
    },
    async updateConjunto(id, caminhoes) {
        await supabaseClient.from('conjuntos').update({ caminhoes }).eq('id', id);
    },

    // --- MOTORISTAS / COLABORADORES DA ALOCAÇÃO ---
    async getMotoristas() {
        try {
            const query = supabaseClient.from('rh_colaboradores')
                .select('*')
                .ilike('funcao', '%MOTORISTA%')
                .ilike('funcao', '%TRITREM%')
                .neq('status', 'Inativo')
                .neq('status', 'Desligado');
                
            const { data, error } = await aplicarFiltroFilial(query);
            if(error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getMotoristas:", e); return []; }
    },
    async addMotorista(motorista) {
        await supabaseClient.from('rh_colaboradores').insert([injetarFilial(motorista)]);
    },
    async updateMotorista(id, updates) {
        Object.keys(updates).forEach(k => updates[k] === undefined && delete updates[k]);
        await supabaseClient.from('rh_colaboradores').update(updates).eq('id', String(id)).select();
    },
    async deleteMotorista(id) {
        await supabaseClient.from('rh_colaboradores').delete().eq('id', String(id));
    },

    // --- EXCEÇÕES DA ESCALA ---
    async getEscalas() {
        try {
            const query = supabaseClient.from('escalas').select('*');
            const { data, error } = await aplicarFiltroFilial(query);
            if(error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getEscalas:", e); return []; }
    },
    async upsertEscala(escala) {
        await supabaseClient.from('escalas').upsert([injetarFilial(escala)]);
    },
    async deleteEscalaDia(id) {
        await supabaseClient.from('escalas').delete().eq('id', id);
    },
    async deleteEscalasPorMotorista(motorista_id) {
        await supabaseClient.from('escalas').delete().eq('motorista_id', String(motorista_id));
    },
    async limparApenasEscalas() {
        const query = supabaseClient.from('escalas').delete().neq('id', '0');
        await aplicarFiltroFilial(query);
    },

    // --- PERMISSÕES DE ACESSO ---
    async getPermissoesDB() {
        try {
            const { data, error } = await supabaseClient.from('permissoes_perfis').select('*');
            if (error || !data) return {};
            const permissoesObj = {};
            data.forEach(item => { permissoesObj[item.perfil] = item.menus; });
            return permissoesObj;
        } catch(e) { console.error("Erro getPermissoesDB:", e); return {}; }
    },
    async updatePermissoesDB(perfil, menus) {
        await supabaseClient.from('permissoes_perfis').upsert([{ perfil: perfil, menus: menus }]);
    },
    async getPermissoesAcoesDoAlvo(alvoTipo, alvoId) {
        try {
            if (!alvoTipo || !alvoId) return {};
            const { data, error } = await supabaseClient
                .from('permissoes_acoes')
                .select('modulo_id, pode_ver, pode_criar, pode_editar, pode_excluir, pode_aprovar, pode_assinar')
                .eq('alvo_tipo', String(alvoTipo))
                .eq('alvo_id', String(alvoId));
            if (error || !data) return {};
            const mapa = {};
            data.forEach(row => {
                mapa[row.modulo_id] = {
                    ver: !!row.pode_ver,
                    criar: !!row.pode_criar,
                    editar: !!row.pode_editar,
                    excluir: !!row.pode_excluir,
                    aprovar: !!row.pode_aprovar,
                    assinar: !!row.pode_assinar
                };
            });
            return mapa;
        } catch(e) {
            console.warn("Aviso getPermissoesAcoesDoAlvo:", e.message || e);
            return {};
        }
    },
    async getTodosUsuariosComExcecaoAcoes() {
        try {
            const { data, error } = await supabaseClient
                .from('permissoes_acoes')
                .select('alvo_id, modulo_id')
                .eq('alvo_tipo', 'usuario')
                .eq('pode_ver', true);
            if (error || !data) return {};
            const mapa = {};
            data.forEach(row => {
                const k = String(row.alvo_id);
                if (!mapa[k]) mapa[k] = [];
                mapa[k].push(row.modulo_id);
            });
            return mapa;
        } catch(e) {
            return {};
        }
    },
    async salvarPermissoesAcoesAlvo(alvoTipo, alvoId, mapaModulos, atualizadoPor = null) {
        const tipo = String(alvoTipo);
        const idStr = String(alvoId);
        const { error: delErr } = await supabaseClient
            .from('permissoes_acoes')
            .delete()
            .eq('alvo_tipo', tipo)
            .eq('alvo_id', idStr);
        if (delErr) throw delErr;

        const linhas = [];
        Object.entries(mapaModulos || {}).forEach(([moduloId, acoes]) => {
            if (!acoes || !acoes.ver) return;
            linhas.push({
                alvo_tipo: tipo,
                alvo_id: idStr,
                modulo_id: String(moduloId),
                pode_ver: true,
                pode_criar: !!acoes.criar,
                pode_editar: !!acoes.editar,
                pode_excluir: !!acoes.excluir,
                pode_aprovar: !!acoes.aprovar,
                pode_assinar: !!acoes.assinar,
                atualizado_por: atualizadoPor || (window.currentUser ? window.currentUser.username : 'SISTEMA')
            });
        });

        if (linhas.length > 0) {
            const { error: insErr } = await supabaseClient
                .from('permissoes_acoes')
                .upsert(linhas, { onConflict: 'alvo_tipo,alvo_id,modulo_id' });
            if (insErr) throw insErr;
        }
    },
    async limparPermissoesAcoesAlvo(alvoTipo, alvoId) {
        try {
            const { error } = await supabaseClient
                .from('permissoes_acoes')
                .delete()
                .eq('alvo_tipo', String(alvoTipo))
                .eq('alvo_id', String(alvoId));
            if (error) throw error;
        } catch(e) {
            console.warn("Aviso limparPermissoesAcoesAlvo:", e.message || e);
        }
    },

    // --- ALMOXARIFADO E DOCUMENTOS ---
    async getPecas() {
        try {
            const query = supabaseClient.from('almoxarifado_pecas').select('*').order('nome', { ascending: true });
            const { data, error } = await aplicarFiltroFilial(query);
            if(error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getPecas:", e); return []; }
    },
    async upsertPeca(peca) {
        await supabaseClient.from('almoxarifado_pecas').upsert([injetarFilial(peca)]);
    },
    async deletePeca(id) {
        await supabaseClient.from('almoxarifado_pecas').delete().eq('id', id);
    },
    
    async getMovimentacoesEstoque(limite = 150) {
        try {
            const query = supabaseClient.from('almoxarifado_movimentacoes')
                .select('*')
                .order('data_movimentacao', { ascending: false })
                .limit(limite);
            
            const { data, error } = await aplicarFiltroFilial(query);
            if(error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getMovimentacoesEstoque:", e); return []; }
    },
    async addMovimentacao(movimentacao) {
        await supabaseClient.from('almoxarifado_movimentacoes').insert([injetarFilial(movimentacao)]);
        const { data: peca } = await supabaseClient.from('almoxarifado_pecas').select('quantidade').eq('id', movimentacao.peca_id).single();
        if (peca) {
            const novaQtd = movimentacao.tipo === 'entrada' ? peca.quantidade + parseFloat(movimentacao.quantidade) : peca.quantidade - parseFloat(movimentacao.quantidade);
            await supabaseClient.from('almoxarifado_pecas').update({ quantidade: novaQtd }).eq('id', movimentacao.peca_id);
        }
    },
    
    async processarEntradaLote(itens, nf, fornecedor) {
        let queryCatalogo = supabaseClient.from('almoxarifado_pecas').select('*');
        queryCatalogo = aplicarFiltroFilial(queryCatalogo);
        let { data: pecasBusca } = await queryCatalogo;
        
        if (!pecasBusca) pecasBusca = [];

        for (let item of itens) {
            let valorUnitarioItem = parseFloat(item.valor_unitario) || 0;
            let qtdItem = parseFloat(item.quantidade) || 0;
            let validadeItem = item.data_validade ? item.data_validade : null;

            let pecaDB = pecasBusca.find(p => 
                p.codigo && item.codigo && p.codigo.toUpperCase() === item.codigo.toUpperCase() &&
                parseFloat(p.preco_medio || 0).toFixed(2) === valorUnitarioItem.toFixed(2)
            );
            
            if (!pecaDB) {
                pecaDB = pecasBusca.find(p => 
                    p.nome.toUpperCase() === item.nome.toUpperCase() &&
                    parseFloat(p.preco_medio || 0).toFixed(2) === valorUnitarioItem.toFixed(2)
                );
            }

            let pecaId;

            if (pecaDB) {
                pecaId = pecaDB.id;
                const novaQtd = parseFloat(pecaDB.quantidade || 0) + qtdItem;
                
                await supabaseClient.from('almoxarifado_pecas').update({
                    quantidade: novaQtd,
                    preco_medio: valorUnitarioItem > 0 ? valorUnitarioItem : pecaDB.preco_medio,
                    data_validade: validadeItem ? validadeItem : pecaDB.data_validade
                }).eq('id', pecaId);
                
                pecaDB.quantidade = novaQtd;
                if (valorUnitarioItem > 0) pecaDB.preco_medio = valorUnitarioItem;
                if (validadeItem) pecaDB.data_validade = validadeItem;
            } else {
                const novaPeca = injetarFilial({
                    codigo: item.codigo || '',
                    nome: item.nome || 'Produto Desconhecido',
                    unidade: item.unidade || 'UN',
                    quantidade: qtdItem,
                    preco_medio: valorUnitarioItem,
                    estoque_minimo: item.estoque_minimo || 2,
                    localizacao: 'Entrada NF',
                    data_validade: validadeItem
                });
                
                const { data: insertData, error } = await supabaseClient
                    .from('almoxarifado_pecas')
                    .insert([novaPeca])
                    .select();
                    
                if (error) throw error;
                if (insertData && insertData.length > 0) {
                    pecaId = insertData[0].id;
                    pecasBusca.push(insertData[0]);
                }
            }

            if (pecaId) {
                const mov = injetarFilial({
                    peca_id: pecaId,
                    tipo: 'entrada',
                    quantidade: qtdItem,
                    valor_unitario: valorUnitarioItem,
                    nota_fiscal: nf,
                    fornecedor: fornecedor,
                    usuario: item.usuario || (window.currentUser ? window.currentUser.username : 'Sistema'),
                    data_movimentacao: new Date().toISOString()
                });
                await supabaseClient.from('almoxarifado_movimentacoes').insert([mov]);
            }
        }
    },

    async getDocumentosFrota(identificadores) {
        try {
            const query = supabaseClient.from('documentos_frota').select('*').in('identificador', identificadores);
            const { data, error } = await aplicarFiltroFilial(query);
            if(error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getDocumentosFrota:", e); return []; }
    },
    async uploadArquivoFrota(file, path) {
        const { data, error } = await supabaseClient.storage.from('documentos_frota').upload(path, file, { upsert: true });
        if (error) throw error;
        return supabaseClient.storage.from('documentos_frota').getPublicUrl(path).data.publicUrl;
    },
    async addDocumentoFrota(doc) {
        const queryDel = supabaseClient.from('documentos_frota').delete().eq('identificador', doc.identificador).eq('tipo_documento', doc.tipo_documento);
        await aplicarFiltroFilial(queryDel);
        await supabaseClient.from('documentos_frota').insert([injetarFilial(doc)]);
    },
    async deleteDocumentoFrota(identificador, tipo_documento, path) {
        await supabaseClient.storage.from('documentos_frota').remove([path]);
        const queryDel = supabaseClient.from('documentos_frota').delete().eq('identificador', identificador).eq('tipo_documento', tipo_documento);
        await aplicarFiltroFilial(queryDel);
    },

    // --- CONTROLADORES DE TRÁFEGO ---
    async getControladoresTrafego() {
        try {
            const query = supabaseClient.from('controladores_trafego').select('*').eq('status', 'Ativo').order('nome', { ascending: true });
            const { data, error } = await aplicarFiltroFilial(query);
            if(error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getControladoresTrafego:", e); return []; }
    },
    async addControladorTrafego(controlador) {
        await supabaseClient.from('controladores_trafego').insert([injetarFilial(controlador)]);
    },
    async deleteControladorTrafego(id) {
        await supabaseClient.from('controladores_trafego').update({ status: 'Inativo' }).eq('id', id);
    },

    // --- TURNOS OPERACIONAIS ---
    async getTurnosOperacionais() {
        try {
            const query = supabaseClient.from('turnos_operacionais').select('*').eq('status', 'Ativo').order('nome', { ascending: true });
            const { data, error } = await aplicarFiltroFilial(query);
            if(error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getTurnosOperacionais:", e); return []; }
    },
    async addTurnoOperacional(turno) {
        await supabaseClient.from('turnos_operacionais').insert([injetarFilial(turno)]);
    },
    async deleteTurnoOperacional(id) {
        await supabaseClient.from('turnos_operacionais').update({ status: 'Inativo' }).eq('id', id);
    },

    // --- RH COLABORADORES ---
    async getColaboradores() {
        try {
            const query = supabaseClient.from('rh_colaboradores').select('*').order('nome', { ascending: true });
            const { data, error } = await aplicarFiltroFilial(query);
            if(error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getColaboradores:", e); return []; }
    },
    async addColaborador(colaborador) {
        await supabaseClient.from('rh_colaboradores').insert([injetarFilial(colaborador)]);
    },
    async updateColaborador(id, updates) {
        await supabaseClient.from('rh_colaboradores').update(updates).eq('id', String(id));
    },
    async deleteColaborador(id) {
        await supabaseClient.from('rh_colaboradores').delete().eq('id', String(id));
    },

    // --- RH ABSENTEÍSMO ---
    async getAbsenteismo() {
        try {
            const query = supabaseClient.from('rh_absenteismo')
                .select('*, rh_colaboradores(nome, cod_funcionario)')
                .order('data_inicio', { ascending: false });
            
            const { data, error } = await aplicarFiltroFilial(query);
            if(error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getAbsenteismo:", e); return []; }
    },
    async addAbsenteismo(registro) {
        const { error } = await supabaseClient.from('rh_absenteismo').insert([injetarFilial(registro)]);
        if (error) throw error;
    },
    async deleteAbsenteismo(id) {
        const { error } = await supabaseClient.from('rh_absenteismo').delete().eq('id', id);
        if (error) throw error;
    },
    
    // --- RH CONFIGURAÇÕES ---
    async getRHConfiguracoes() {
        try {
            const query = supabaseClient.from('rh_configuracoes').select('*');
            const { data, error } = await aplicarFiltroFilial(query);
            if(error) throw error;
            return { data: data || [] };
        } catch(e) { console.error("Erro getRHConfiguracoes:", e); return { data: [] }; }
    },
    async upsertRHConfiguracoes(dados) {
        const { error } = await supabaseClient.from('rh_configuracoes').upsert([injetarFilial(dados)]);
        if (error) throw error;
    },

    // --- CLASSIFICAÇÕES DE O.S. (GLOBAL — TODAS AS FILIAIS) ---
    async getClassificacoesOS(incluirInativos = false) {
        try {
            let query = supabaseClient.from('os_classificacoes').select('*').order('nome', { ascending: true });
            if (!incluirInativos) {
                query = query.eq('status', 'Ativo');
            }
            const { data, error } = await query;
            if(error) throw error;
            return data || [];
        } catch(e) { console.error("Erro getClassificacoesOS:", e); return []; }
    },
    async addClassificacaoOS(obj) {
        const { error } = await supabaseClient.from('os_classificacoes').insert([{ ...obj, filial_id: null }]);
        if(error) throw error;
    },
    async updateClassificacaoOS(id, obj) {
        const { error } = await supabaseClient.from('os_classificacoes').update(obj).eq('id', id);
        if(error) throw error;
    },
    async deleteClassificacaoOS(id) {
        const { error } = await supabaseClient.from('os_classificacoes').update({ status: 'Inativo' }).eq('id', id);
        if(error) throw error;
    },

    // =========================================================
    // --- GESTÃO DE FROTAS: CADASTROS E DOCUMENTOS (CRLV) ---
    // =========================================================
    async getFrotasDocumentos() {
        try {
            const query = supabaseClient
                .from('frotas_documentos')
                .select('*, filiais(nome)')
                .order('atualizado_em', { ascending: false });
            const { data, error } = await aplicarFiltroFilial(query);
            if (error) throw error;
            return data || [];
        } catch (e) {
            console.error("Erro getFrotasDocumentos:", e);
            return [];
        }
    },

    async getFrotasManutencaoAtivas() {
        try {
            const normPlaca = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
            const normTexto = (v) => String(v || '').trim().toUpperCase();
            const semAcento = (v) => normTexto(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            const mapCategoria = (tipoVeiculo) => {
                const t = semAcento(tipoVeiculo);
                if (!t) return 'OUTROS';
                if (t.includes('CAVALO')) return 'CAVALO';
                if (t.includes('GRUA')) return 'GRUA';
                if (t.includes('PRANCHA')) return 'PRANCHA';
                if (t.includes('COMBOIO')) return 'COMBOIO';
                if (t.includes('SEMI') || t.includes('REBOQUE') || t.includes('CARRETA') || t.includes('TRITREM') || t.includes('BITREM') || t.includes('RODOTREM')) {
                    return 'SEMIRREBOQUE';
                }
                return normTexto(tipoVeiculo);
            };

            const qDocs = aplicarFiltroFilial(supabaseClient.from('frotas_documentos').select('*'));
            const qEngates = aplicarFiltroFilial(supabaseClient.from('frota_engates').select('*').eq('status', 'ENGATADO'));
            const qUnificadas = aplicarFiltroFilial(supabaseClient.from('frota_carretas_unificadas').select('*'));

            const [resDocs, resEngates, resUnificadas] = await Promise.all([qDocs, qEngates, qUnificadas]);
            if (resDocs.error) throw resDocs.error;
            if (resEngates.error) throw resEngates.error;
            if (resUnificadas.error) throw resUnificadas.error;

            const docs = resDocs.data || [];
            const engates = resEngates.data || [];
            const unificadas = resUnificadas.data || [];

            const mapaEngatesPorPlaca = new Map();
            const unificadasEngatadasSet = new Set();
            const gosEngatadosSet = new Set();

            engates.forEach(eng => {
                const p = normPlaca(eng.cavalo_placa);
                if (p) mapaEngatesPorPlaca.set(p, eng);
                if (eng.carreta_unificada_id) unificadasEngatadasSet.add(String(eng.carreta_unificada_id));
                const goNorm = normTexto(eng.numero_go);
                if (goNorm) gosEngatadosSet.add(goNorm);
            });

            const lista = [];

            docs.forEach(doc => {
                if (doc.ativo === false) return;
                const stOp = normTexto(doc.status_operacional || 'ATIVO');
                if (stOp === 'INATIVO') return;

                const cat = mapCategoria(doc.tipo_veiculo);
                if (cat === 'SEMIRREBOQUE') return;

                const identPrincipal = normPlaca(doc.placa) || normTexto(doc.numero_go) || normTexto(doc.apelido);
                if (!identPrincipal) return;

                const statusFmt = stOp === 'RESERVA' ? 'Reserva' : 'Ativo';
                const numFrota = normTexto(doc.apelido || doc.numero_go) || identPrincipal;

                if (cat === 'CAVALO') {
                    const eng = mapaEngatesPorPlaca.get(identPrincipal) || null;
                    lista.push({
                        id: doc.id,
                        cavalo: identPrincipal,
                        carreta1: eng && eng.compartimento_1 ? normPlaca(eng.compartimento_1) : '',
                        carreta2: eng && eng.compartimento_2 ? normPlaca(eng.compartimento_2) : '',
                        carreta3: eng && eng.compartimento_3 ? normPlaca(eng.compartimento_3) : '',
                        go: eng && eng.numero_go ? normTexto(eng.numero_go) : '',
                        frota: numFrota,
                        numero_frota: numFrota,
                        filial_id: doc.filial_id,
                        status: statusFmt,
                        categoria: 'TRITREM',
                        descricao: doc.marca_modelo || ''
                    });
                    return;
                }

                if (cat === 'GRUA' || cat === 'PRANCHA' || cat === 'COMBOIO') {
                    const identGo = normTexto(doc.numero_go || doc.apelido);
                    lista.push({
                        id: doc.id,
                        cavalo: identPrincipal,
                        carreta1: '',
                        carreta2: '',
                        carreta3: '',
                        go: (cat === 'GRUA' || cat === 'PRANCHA') ? identGo : '',
                        frota: numFrota,
                        numero_frota: numFrota,
                        filial_id: doc.filial_id,
                        status: statusFmt,
                        categoria: cat,
                        descricao: doc.marca_modelo || ''
                    });
                }
            });

            unificadas.forEach(u => {
                if (u.ativo === false) return;
                const stOp = normTexto(u.status_operacional || 'ATIVO');
                if (stOp === 'INATIVO') return;

                const numGo = normTexto(u.numero_go);
                if (!numGo) return;
                if (unificadasEngatadasSet.has(String(u.id)) || gosEngatadosSet.has(numGo)) return;

                lista.push({
                    id: `UNIF_${u.id}`,
                    cavalo: numGo,
                    carreta1: u.placa_1 ? normPlaca(u.placa_1) : '',
                    carreta2: u.placa_2 ? normPlaca(u.placa_2) : '',
                    carreta3: u.placa_3 ? normPlaca(u.placa_3) : '',
                    go: numGo,
                    frota: numGo,
                    numero_frota: numGo,
                    filial_id: u.filial_id,
                    status: stOp === 'RESERVA' ? 'Reserva' : 'Ativo',
                    categoria: 'CARRETA',
                    descricao: ''
                });
            });

            return lista;
        } catch (e) {
            console.error("Erro getFrotasManutencaoAtivas:", e);
            return [];
        }
    },

    async upsertFrotaDocumento(doc) {
        const payload = injetarFilial({
            placa: (doc.placa || '').toUpperCase().replace(/[^A-Z0-9]/g, ''),
            renavam: doc.renavam || null,
            exercicio: doc.exercicio || null,
            ano_fabricacao: doc.anoFabricacao || null,
            ano_modelo: doc.anoModelo || null,
            numero_crv: doc.numeroCRV || null,
            marca_modelo: doc.marcaModelo || null,
            especie_tipo: doc.especieTipo || null,
            chassi: doc.chassi || null,
            cor: doc.cor || null,
            combustivel: doc.combustivel || null,
            potencia: doc.potencia || null,
            peso_bruto: doc.pesoBruto || null,
            proprietario_nome: doc.nome || null,
            cpf_cnpj: doc.cpfCnpj || null,
            local_registro: doc.local || null,
            uf: doc.uf || 'BA',
            data_emissao: doc.data || null,
            tipo_veiculo: doc.tipoVeiculo || null,
            apelido: doc.apelido || null,
            numero_go: doc.numeroGO || null
        });

        delete payload.data;
        delete payload.nome;
        delete payload.local;

        if (doc.pdf_url !== undefined) payload.pdf_url = doc.pdf_url;
        if (doc.pdf_path !== undefined) payload.pdf_path = doc.pdf_path;

        const { data, error } = await supabaseClient
            .from('frotas_documentos')
            .upsert([payload], { onConflict: 'placa,filial_id' })
            .select();
        if (error) throw error;
        return data;
    },

    async deleteFrotaDocumento(placa, filialId) {
        if (filialId === undefined && window.currentUser) {
            filialId = window.currentUser.filial_id;
        }

        try {
            let qBusca = supabaseClient.from('frotas_documentos').select('pdf_path, filial_id').eq('placa', placa);
            if (filialId !== null && filialId !== undefined) {
                qBusca = qBusca.eq('filial_id', filialId);
            }
            const { data: registros } = await qBusca;

            if (registros && registros.length > 0) {
                const paths = registros.map(r => r.pdf_path).filter(Boolean);
                if (paths.length > 0) {
                    await supabaseClient.storage.from('frotas-crlv').remove(paths);
                }
            }
        } catch (e) {
            console.warn("Erro ao apagar PDF do storage:", e);
        }

        let query = supabaseClient.from('frotas_documentos').delete().eq('placa', placa);
        if (filialId !== null && filialId !== undefined) {
            query = query.eq('filial_id', filialId);
        }
        const { error } = await query;
        if (error) throw error;
    },

    async uploadPdfCRLV(file, placa) {
        if (!file || !placa) throw new Error("Arquivo ou placa não informados.");
        
        const placaLimpa = String(placa).toUpperCase().replace(/[^A-Z0-9]/g, '');
        const timestamp = Date.now();
        const path = `${placaLimpa}/crlv-${timestamp}.pdf`;

        const { error: errUpload } = await supabaseClient.storage.from('frotas-crlv').upload(path, file, { cacheControl: '3600', upsert: true, contentType: 'application/pdf' });
        if (errUpload) throw errUpload;

        const { data: publicUrlData } = supabaseClient.storage.from('frotas-crlv').getPublicUrl(path);

        return { path: path, url: publicUrlData.publicUrl };
    },

    async deletePdfCRLV(path) {
        if (!path) return;
        const { error } = await supabaseClient.storage.from('frotas-crlv').remove([path]);
        if (error) console.warn("Erro ao apagar PDF:", error);
    },

    // =====================================================
    // LÓGICA DE AET (TABELAS PLANIFICADAS RELACIONAIS)
    // =====================================================
    async getAets() {
        try {
            const query = supabaseClient.from('aet_licencas').select('*, filiais(nome)');
            const { data, error } = await aplicarFiltroFilial(query);
            if (error) throw error;
            return data || [];
        } catch (e) {
            console.error("Erro getAets:", e);
            throw e;
        }
    },

    async upsertAet(payload) {
        const payloadFilial = injetarFilial(payload);
        const { data, error } = await supabaseClient.from('aet_licencas').upsert([payloadFilial], { 
            onConflict: 'numero_aet, tipo, filial_id' 
        });
        if (error) throw error;
        return data;
    },

    async uploadPdfAet(file, numeroAet, tipo) {
        const pasta = tipo === 'FEDERAL' ? 'federal' : 'estadual';
        const numeroLimpo = numeroAet.replace(/[^a-zA-Z0-9]/g, '');
        const filePath = `${pasta}/${numeroLimpo}_${Date.now()}.pdf`;
        
        const { data, error } = await supabaseClient.storage.from('frotas-aet').upload(filePath, file);
        if (error) throw error;
        
        const { data: publicData } = supabaseClient.storage.from('frotas-aet').getPublicUrl(filePath);
        return { path: filePath, url: publicData.publicUrl };
    },

    async deleteAet(numero, tipo, filialId) {
        let matchData = { numero_aet: numero, tipo: tipo };
        if (filialId !== undefined && filialId !== null) matchData.filial_id = filialId;
        
        const { error } = await supabaseClient.from('aet_licencas').delete().match(matchData);
        if (error) throw error;
    },

    // =====================================================
    // COMBINAÇÕES AET (PRINCIPAL + COMPLEMENTARES)
    // =====================================================
    async getCombinacoesAET() {
        try {
            const query = supabaseClient
                .from('frotas_combinacoes_aet')
                .select('*')
                .order('numero_frota', { ascending: true });
            const { data, error } = await aplicarFiltroFilial(query);
            if (error) throw error;
            return data || [];
        } catch (e) {
            console.error("Erro getCombinacoesAET:", e);
            return [];
        }
    },

    async upsertCombinacaoAET(payload) {
        const registro = injetarFilial({
            ...payload,
            updated_at: new Date().toISOString()
        });
        const { data, error } = await supabaseClient
            .from('frotas_combinacoes_aet')
            .upsert([registro], { onConflict: 'filial_id,cavalo_placa' })
            .select();
        if (error) throw error;
        return data;
    },

    async deleteCombinacaoAET(id) {
        const { error } = await supabaseClient
            .from('frotas_combinacoes_aet')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },

    // =====================================================
    // COMBINAÇÕES AET — RASCUNHO / SIMULADOR (TABELA ISOLADA)
    // =====================================================
    async getCombinacoesAETRascunho() {
        try {
            const query = supabaseClient
                .from('frotas_combinacoes_aet_rascunho')
                .select('*')
                .order('numero_frota', { ascending: true });
            const { data, error } = await aplicarFiltroFilial(query);
            if (error) throw error;
            return data || [];
        } catch (e) {
            console.error("Erro getCombinacoesAETRascunho:", e);
            return [];
        }
    },

    async upsertCombinacoesAETRascunhoLote(lista) {
        const registros = (lista || []).map(item => injetarFilial({
            ...item,
            updated_at: new Date().toISOString()
        }));
        if (registros.length === 0) return [];
        const { data, error } = await supabaseClient
            .from('frotas_combinacoes_aet_rascunho')
            .upsert(registros, { onConflict: 'filial_id,cavalo_placa' })
            .select();
        if (error) throw error;
        return data || [];
    },

    async deleteCombinacaoAETRascunho(id) {
        const { error } = await supabaseClient
            .from('frotas_combinacoes_aet_rascunho')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },

    async limparRascunhosAETFilial(filialId) {
        let query = supabaseClient.from('frotas_combinacoes_aet_rascunho').delete().neq('id', 0);
        if (filialId && filialId !== 'TODAS') {
            query = query.eq('filial_id', filialId);
        } else {
            query = aplicarFiltroFilial(query);
        }
        const { error } = await query;
        if (error) throw error;
    }
};

window.db = db;