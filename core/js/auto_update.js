// ==================== core/js/auto_update.js ====================
(function () {
    let versaoLocalAtual = null;
    let avisoJaExibido = false;

    async function verificarAtualizacaoSGC() {
        try {
            const resp = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
            if (!resp.ok) return;
            const dados = await resp.json();
            if (!dados || !dados.versao) return;

            if (!versaoLocalAtual) {
                versaoLocalAtual = dados.versao;
                return;
            }

            if (dados.versao !== versaoLocalAtual && !avisoJaExibido) {
                avisoJaExibido = true;
                if (typeof Swal !== 'undefined') {
                    Swal.fire({
                        title: 'Nova Atualização Disponível!',
                        html: `A versão <b style="color:#10b981;">v${dados.versao}</b> do SGC já está no ar.<br>Clique abaixo para carregar as novidades.`,
                        icon: 'info',
                        confirmButtonText: '<i class="fas fa-sync-alt"></i> Atualizar Agora',
                        confirmButtonColor: '#10b981',
                        allowOutsideClick: false,
                        background: '#1e293b',
                        color: '#f8fafc'
                    }).then((res) => {
                        if (res.isConfirmed) {
                            window.location.reload(true);
                        }
                    });
                } else {
                    window.location.reload(true);
                }
            }
        } catch (e) {
            // Silencioso para não poluir console se estiver offline
        }
    }

    // Verifica 5 segundos após abrir e depois a cada 3 minutos
    setTimeout(verificarAtualizacaoSGC, 5000);
    setInterval(verificarAtualizacaoSGC, 180000);
})();