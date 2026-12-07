// ==================== js/os_core.js ====================
// Módulo Principal: Variáveis globais, carregamento de dados e navegação
// Integrado às tabelas reais do novo módulo: frotas_documentos + frota_engates + frota_carretas_unificadas

var ordensServico = [];
var ordensServicoTodas = []; // Guarda a lista completa para o sequenciador de números não se perder
var frotasManutencao = [];
var tvInterval = null;
var osSelecionadaParaConclusao = null;
var osSelecionadaParaServicoExtra = null;
window.dmDataAtualExport = [];

// Variáveis Globais de Almoxarifado para O.S.
var pecasAlmoxarifadoCache = [];

// Torna as variáveis acessíveis globalmente de forma segura
window.ordensServico = ordensServico;
window.ordensServicoTodas = ordensServicoTodas;
window.frotasManutencao = frotasManutencao;
window.pecasAlmoxarifadoCache = pecasAlmoxarifadoCache;

function normalizarPlacaOSCore(valor) {
    return (valor || '').toString().toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
}

function normalizarTextoOSCore(valor) {
    return (valor || '').toString().trim().toUpperCase();
}

function removerAcentosOSCore(valor) {
    return normalizarTextoOSCore(valor).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function mapearStatusDocumentoOSCore(doc) {
    if (!doc) return 'Ativo';
    if (doc.ativo === false) return 'Inativo';
    const st = normalizarTextoOSCore(doc.status_operacional);
    if (st === 'INATIVO') return 'Inativo';
    if (st === 'RESERVA') return 'Reserva';
    return 'Ativo';
}

function mapearCategoriaDocumentoOSCore(tipoVeiculo) {
    const tOriginal = normalizarTextoOSCore(tipoVeiculo);
    const t = removerAcentosOSCore(tipoVeiculo);

    if (!t) return 'OUTROS';
    if (t.includes('CAVALO')) return 'CAVALO';
    if (t.includes('PRANCHA')) return 'PRANCHA';
    if (t.includes('COMBOIO')) return 'COMBOIO';
    if (t.includes('GRUA')) return 'GRUA';
    if (t.includes('FROTA LEVE') || t.includes('LEVE') || t.includes('AUTOMOVEL') || t.includes('CAMINHONETE') || t.includes('PICKUP') || t.includes('UTILITARIO')) {
        return 'FROTA LEVE';
    }
    if (t.includes('ONIBUS')) return 'ÔNIBUS';
    if (
        t.includes('SEMI') ||
        t.includes('REBOQUE') ||
        t.includes('CARRETA') ||
        t.includes('TRITREM') ||
        t.includes('BITREM') ||
        t.includes('RODOTREM')
    ) {
        return 'SEMIRREBOQUE';
    }
    return tOriginal;
}

function montarFrotasAlocadasParaOS(docs, engatesAtivos, carretasUnificadas) {
    const listaFinal = [];
    const mapaDocsPorPlaca = new Map();
    const cavalosEngatadosSet = new Set();
    const unificadasEngatadasSet = new Set();
    const gosEngatadosSet = new Set();

    (docs || []).forEach(d => {
        const placa = normalizarPlacaOSCore(d.placa);
        if (placa) mapaDocsPorPlaca.set(placa, d);
    });

    // 1. Conjuntos atualmente ENGATADOS em frota_engates (Cavalo + Carreta GO/RMT)
    (engatesAtivos || []).forEach(eng => {
        const placaCavalo = normalizarPlacaOSCore(eng.cavalo_placa);
        if (!placaCavalo) return;

        cavalosEngatadosSet.add(placaCavalo);
        if (eng.carreta_unificada_id) unificadasEngatadasSet.add(String(eng.carreta_unificada_id));

        const numGo = normalizarTextoOSCore(eng.numero_go);
        if (numGo) gosEngatadosSet.add(numGo);

        const docCav = mapaDocsPorPlaca.get(placaCavalo) || {};
        const statusCav = mapearStatusDocumentoOSCore(docCav);
        if (statusCav === 'Inativo') return;

        listaFinal.push({
            id: eng.id,
            cavalo: placaCavalo,
            numero_frota: docCav.apelido ? normalizarTextoOSCore(docCav.apelido) : null,
            descricao: docCav.marca_modelo || '',
            cor: docCav.cor || '',
            status: statusCav,
            categoria: 'TRITREM',
            modalidade: eng.modalidade || 'TRITREM',
            go: numGo || null,
            carreta1: eng.compartimento_1 ? normalizarPlacaOSCore(eng.compartimento_1) : null,
            carreta2: eng.compartimento_2 ? normalizarPlacaOSCore(eng.compartimento_2) : null,
            carreta3: eng.compartimento_3 ? normalizarPlacaOSCore(eng.compartimento_3) : null,
            filial_id: eng.filial_id || docCav.filial_id || null,
            data_inicial: docCav.data_entrada || null
        });
    });

    // 2. Cavalos livres (não engatados) e todas as demais categorias de frotas_documentos
    (docs || []).forEach(d => {
        const statusDoc = mapearStatusDocumentoOSCore(d);
        if (statusDoc === 'Inativo') return;

        const catMapeada = mapearCategoriaDocumentoOSCore(d.tipo_veiculo);
        if (catMapeada === 'SEMIRREBOQUE') return; // Semirreboques entram via Carreta Unificada (GO/RMT)

        const identPrincipal = normalizarPlacaOSCore(d.placa)
            || normalizarTextoOSCore(d.numero_go)
            || normalizarTextoOSCore(d.apelido);
        if (!identPrincipal) return;

        if (catMapeada === 'CAVALO') {
            if (cavalosEngatadosSet.has(identPrincipal)) return; // Já incluído no passo 1
            listaFinal.push({
                id: d.id,
                cavalo: identPrincipal,
                numero_frota: d.apelido ? normalizarTextoOSCore(d.apelido) : null,
                descricao: d.marca_modelo || '',
                cor: d.cor || '',
                status: statusDoc,
                categoria: 'TRITREM',
                go: null,
                carreta1: null,
                carreta2: null,
                carreta3: null,
                filial_id: d.filial_id || null,
                data_inicial: d.data_entrada || null
            });
            return;
        }

        // GRUA, PRANCHA, COMBOIO, FROTA LEVE, ÔNIBUS e demais categorias cadastradas
        const identGo = d.numero_go
            ? normalizarTextoOSCore(d.numero_go)
            : (d.apelido ? normalizarTextoOSCore(d.apelido) : null);

        listaFinal.push({
            id: d.id,
            cavalo: identPrincipal,
            numero_frota: d.apelido ? normalizarTextoOSCore(d.apelido) : null,
            descricao: d.marca_modelo || '',
            cor: d.cor || '',
            status: statusDoc,
            categoria: catMapeada,
            go: (catMapeada === 'GRUA' || catMapeada === 'PRANCHA') ? identGo : null,
            carreta1: null,
            carreta2: null,
            carreta3: null,
            filial_id: d.filial_id || null,
            data_inicial: d.data_entrada || null
        });
    });

    // 3. Carretas Unificadas (GO / RMT) livres (não engatadas em nenhum cavalo)
    (carretasUnificadas || []).forEach(u => {
        const statusUnif = mapearStatusDocumentoOSCore(u);
        if (statusUnif === 'Inativo') return;

        const numGo = normalizarTextoOSCore(u.numero_go);
        if (!numGo) return;
        if (unificadasEngatadasSet.has(String(u.id)) || gosEngatadosSet.has(numGo)) return;

        listaFinal.push({
            id: u.id,
            cavalo: numGo,
            numero_frota: null,
            descricao: u.observacao || 'CARRETA UNIFICADA',
            cor: '',
            status: statusUnif,
            categoria: 'CARRETA',
            go: numGo,
            carreta1: u.placa_1 ? normalizarPlacaOSCore(u.placa_1) : null,
            carreta2: u.placa_2 ? normalizarPlacaOSCore(u.placa_2) : null,
            carreta3: u.placa_3 ? normalizarPlacaOSCore(u.placa_3) : null,
            filial_id: u.filial_id || null,
            data_inicial: null
        });
    });

    listaFinal.sort((a, b) => {
        const refA = (a.numero_frota || a.cavalo || a.go || '').toString();
        const refB = (b.numero_frota || b.cavalo || b.go || '').toString();
        return refA.localeCompare(refB, undefined, { numeric: true, sensitivity: 'base' });
    });

    return listaFinal;
}

async function carregarDadosOS() {
    try {
        let todosOsDados = [];
        let inicio = 0;
        const tamanhoLote = 1000;
        let buscarMais = true;

        // Loop para buscar em lotes e ultrapassar a limitação de 1000 registros do Supabase
        while (buscarMais) {
            let queryOS = supabaseClient
                .from('ordens_servico')
                .select('*')
                .order('id', { ascending: false })
                .range(inicio, inicio + tamanhoLote - 1);

            if (typeof window.aplicarFiltroFilial === 'function') {
                queryOS = window.aplicarFiltroFilial(queryOS);
            }

            const { data: lote, error: osError } = await queryOS;

            if (osError) {
                console.error("Erro ao carregar lote de O.S. do Supabase:", osError);
                break;
            }

            if (lote && lote.length > 0) {
                todosOsDados.push(...lote);
                if (lote.length < tamanhoLote) {
                    buscarMais = false;
                } else {
                    inicio += tamanhoLote;
                }
            } else {
                buscarMais = false;
            }
        }

        ordensServicoTodas = todosOsDados;
        // Filtra as inativadas (excluídas logicamente) para sumirem das tabelas e gráficos
        ordensServico = todosOsDados.filter(os => os.inativa !== 1 && os.inativa !== true);

        window.ordensServicoTodas = ordensServicoTodas;
        window.ordensServico = ordensServico;

        // Carrega frotas alocadas diretamente de frotas_documentos + frota_engates + frota_carretas_unificadas
        let queryDocs = supabaseClient.from('frotas_documentos').select('*');
        let queryEngates = supabaseClient.from('frota_engates').select('*').eq('status', 'ENGATADO');
        let queryUnificadas = supabaseClient.from('frota_carretas_unificadas').select('*');

        if (typeof window.aplicarFiltroFilial === 'function') {
            queryDocs = window.aplicarFiltroFilial(queryDocs);
            queryEngates = window.aplicarFiltroFilial(queryEngates);
            queryUnificadas = window.aplicarFiltroFilial(queryUnificadas);
        }

        const [resDocs, resEngates, resUnificadas] = await Promise.all([
            queryDocs,
            queryEngates,
            queryUnificadas
        ]);

        if (resDocs.error) console.error("Erro ao carregar frotas_documentos na O.S.:", resDocs.error);
        if (resEngates.error) console.error("Erro ao carregar frota_engates na O.S.:", resEngates.error);
        if (resUnificadas.error) console.error("Erro ao carregar frota_carretas_unificadas na O.S.:", resUnificadas.error);

        frotasManutencao = montarFrotasAlocadasParaOS(
            resDocs.data || [],
            resEngates.data || [],
            resUnificadas.data || []
        );
        window.frotasManutencao = frotasManutencao;

        // Pré-carrega peças para facilitar vínculo na O.S.
        let queryPecas = supabaseClient.from('almoxarifado_pecas').select('*');
        if (typeof window.aplicarFiltroFilial === 'function') queryPecas = window.aplicarFiltroFilial(queryPecas);
        const { data: pecasData } = await queryPecas;
        if (pecasData) {
            pecasAlmoxarifadoCache = pecasData;
            window.pecasAlmoxarifadoCache = pecasAlmoxarifadoCache;
        }

    } catch (error) {
        console.error("Erro ao carregar dados do Supabase:", error);
    }
}
window.carregarDadosOS = carregarDadosOS;

async function alternarTelaOS(tela) {
    const telaLista = document.getElementById('telaListaOS');
    const telaListaSinistro = document.getElementById('telaListaSinistro');
    const telaListaSOS = document.getElementById('telaListaSOS');
    const telaNova = document.getElementById('telaNovaOS');
    const telaFrota = document.getElementById('telaFrotaOS');
    const telaDisponibilidade = document.getElementById('telaDisponibilidadeOS');

    if (telaLista) telaLista.style.display = 'none';
    if (telaListaSinistro) telaListaSinistro.style.display = 'none';
    if (telaListaSOS) telaListaSOS.style.display = 'none';
    if (telaNova) telaNova.style.display = 'none';
    if (telaFrota) telaFrota.style.display = 'none';
    if (telaDisponibilidade) telaDisponibilidade.style.display = 'none';

    if (typeof sairModoTV === 'function') sairModoTV();

    await carregarDadosOS();

    if (tela === 'lista') {
        telaLista.style.display = 'block';
        if (typeof renderizarTabelaOS === 'function') renderizarTabelaOS();
    } else if (tela === 'sinistro') {
        if (telaListaSinistro) telaListaSinistro.style.display = 'block';
        if (typeof renderizarTabelaSinistro === 'function') renderizarTabelaSinistro();
    } else if (tela === 'sos') {
        if (telaListaSOS) telaListaSOS.style.display = 'block';
        if (typeof renderizarTabelaSOS === 'function') renderizarTabelaSOS();
    } else if (tela === 'nova') {
        telaNova.style.display = 'block';
        if (typeof carregarMotoristasSelectOS === 'function') carregarMotoristasSelectOS();
        if (typeof carregarSelectCavalosOS === 'function') carregarSelectCavalosOS();

        document.getElementById('osModoEntrada').value = 'imediata';
        if (typeof mudarModoEntrada === 'function') mudarModoEntrada();

        if (typeof tratarCamposDinamicos === 'function') tratarCamposDinamicos();
    } else if (tela === 'frota') {
        telaFrota.style.display = 'block';
        if (typeof renderizarTabelaFrotaManutencao === 'function') renderizarTabelaFrotaManutencao();
    } else if (tela === 'disponibilidade') {
        if (telaDisponibilidade) telaDisponibilidade.style.display = 'block';
        if (typeof renderizarDisponibilidadeMecanica === 'function') renderizarDisponibilidadeMecanica();
    } else if (tela === 'painel_tv') {
        if (typeof entrarModoTV === 'function') entrarModoTV();
    }
}
window.alternarTelaOS = alternarTelaOS;

function formatarDataHoraBrasil(dataString) {
    if (!dataString) return '-';
    const partes = dataString.split('T');
    const data = partes[0].split('-').reverse().join('/');
    return partes[1] ? `${data} ${partes[1].substring(0, 5)}` : data;
}
window.formatarDataHoraBrasil = formatarDataHoraBrasil;