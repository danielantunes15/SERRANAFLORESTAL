// ==================== modules/campo/operacional/operacional.js ====================

(function () {
    const estadoCampoOperacional = {
        inicializado: false,
        carregando: false,
        filialId: null
    };

    function obterFilialAtualOperacional() {
        if (typeof currentUser !== 'undefined' && currentUser) {
            return currentUser.filial_id || (currentUser.filiais && currentUser.filiais.id) || null;
        }
        return null;
    }

    async function carregarDadosCampoOperacional() {
        if (estadoCampoOperacional.carregando) return;
        estadoCampoOperacional.carregando = true;

        try {
            estadoCampoOperacional.filialId = obterFilialAtualOperacional();
            renderizarCampoOperacional();
        } catch (erro) {
            console.error('[Campo Operacional] Erro ao carregar dados:', erro);
            if (typeof window.mostrarToast === 'function') {
                window.mostrarToast('Erro ao inicializar o módulo Operacional.', 'error');
            }
        } finally {
            estadoCampoOperacional.carregando = false;
        }
    }

    function renderizarCampoOperacional() {
        const container = document.getElementById('campoOperacionalConteudo');
        if (!container) return;

        // Área pronta para renderização dinâmica das futuras funcionalidades
    }

    window.initCampoOperacional = async function () {
        estadoCampoOperacional.inicializado = true;
        await carregarDadosCampoOperacional();
    };
})();