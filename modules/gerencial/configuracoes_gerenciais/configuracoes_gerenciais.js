window.initConfiguracoesGerenciais = function() {
    const formMetas = document.getElementById('form-metas-gerenciais');
    
    if (!formMetas) return;

    const inputMetaDiaTransporte = document.getElementById('meta_diaria_transporte');
    const inputMetaDiaCarregamento = document.getElementById('meta_diaria_carregamento');
    const selectTipoTransp = document.getElementById('tipo_periodo_transp');
    const selectTipoCarreg = document.getElementById('tipo_periodo_carreg');
    const inputDiaFechamento1 = document.getElementById('dia_fechamento_1');
    const inputDiaFechamento2 = document.getElementById('dia_fechamento_2');
    const inputDiaFechamentoCarreg1 = document.getElementById('dia_fechamento_carreg_1');
    const inputDiaFechamentoCarreg2 = document.getElementById('dia_fechamento_carreg_2');
    const btnCancelar = document.getElementById('btn-cancelar-metas');
    const alertContainer = document.getElementById('alert-container-metas');
    const labelFilial = document.getElementById('label-filial-atual');

    const filialAtual = (typeof currentUser !== 'undefined' && currentUser.filial_id) ? currentUser.filial_id : 'CENTRAL';
    const isFilial6 = String(filialAtual) === '6';
    const padraoTipo = isFilial6 ? 'mensal' : 'quinzenal';
    const padraoDia1 = isFilial6 ? 25 : 5;
    const padraoDia2 = isFilial6 ? 24 : 20;
    
    if(labelFilial) {
        labelFilial.innerHTML = `<i class="fas fa-map-marker-alt mr-1"></i> Configurando metas para a filial: <span class="text-white font-bold">${filialAtual}</span>`;
    }

    const tituloPeriodo = document.getElementById('titulo-periodo-faturamento');
    const labelDia1 = document.getElementById('label_dia_fechamento_1');
    const labelDia2 = document.getElementById('label_dia_fechamento_2');
    const descDia1 = document.getElementById('desc_dia_fechamento_1');
    const descDia2 = document.getElementById('desc_dia_fechamento_2');

    const tituloPeriodoCarreg = document.getElementById('titulo-periodo-carregamento');
    const labelDiaCarreg1 = document.getElementById('label_dia_fechamento_carreg_1');
    const labelDiaCarreg2 = document.getElementById('label_dia_fechamento_carreg_2');
    const descDiaCarreg1 = document.getElementById('desc_dia_fechamento_carreg_1');
    const descDiaCarreg2 = document.getElementById('desc_dia_fechamento_carreg_2');

    function atualizarRotulosTransporte() {
        const isMensal = selectTipoTransp && selectTipoTransp.value === 'mensal';
        if (isMensal) {
            if (tituloPeriodo) tituloPeriodo.innerText = 'Período de Faturamento - Transporte (Mês Fechado)';
            if (labelDia1) labelDia1.innerText = 'Dia de Início do Ciclo Mensal (Transporte)';
            if (labelDia2) labelDia2.innerText = 'Dia de Fechamento do Ciclo Mensal (Transporte)';
            if (descDia1) descDia1.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Dia em que inicia a medição mensal do transporte (Ex: 1 ou 25).';
            if (descDia2) descDia2.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Dia de encerramento. Use <b>31</b> para pegar o último dia do mês automaticamente (28/29/30/31).';
            if (inputDiaFechamento1) inputDiaFechamento1.placeholder = 'Ex: 1';
            if (inputDiaFechamento2) inputDiaFechamento2.placeholder = 'Ex: 31';
        } else {
            if (tituloPeriodo) tituloPeriodo.innerText = 'Período de Faturamento - Transporte (Quinzenal)';
            if (labelDia1) labelDia1.innerText = '1º Dia de Fechamento - Transporte (Q1)';
            if (labelDia2) labelDia2.innerText = '2º Dia de Fechamento - Transporte (Q2)';
            if (descDia1) descDia1.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Dia que encerra a primeira quinzena do mês (Transporte).';
            if (descDia2) descDia2.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Dia que encerra a segunda quinzena do mês (Transporte).';
            if (inputDiaFechamento1) inputDiaFechamento1.placeholder = 'Ex: 5';
            if (inputDiaFechamento2) inputDiaFechamento2.placeholder = 'Ex: 20';
        }
    }

    function atualizarRotulosCarregamento() {
        const isMensal = selectTipoCarreg && selectTipoCarreg.value === 'mensal';
        if (isMensal) {
            if (tituloPeriodoCarreg) tituloPeriodoCarreg.innerText = 'Período de Faturamento - Carregamento (Mês Fechado)';
            if (labelDiaCarreg1) labelDiaCarreg1.innerText = 'Dia de Início do Ciclo Mensal (Carregamento)';
            if (labelDiaCarreg2) labelDiaCarreg2.innerText = 'Dia de Fechamento do Ciclo Mensal (Carregamento)';
            if (descDiaCarreg1) descDiaCarreg1.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Dia em que inicia a medição mensal do carregamento (Ex: 1 ou 25).';
            if (descDiaCarreg2) descDiaCarreg2.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Dia de encerramento. Use <b>31</b> para pegar o último dia do mês automaticamente (28/29/30/31).';
            if (inputDiaFechamentoCarreg1) inputDiaFechamentoCarreg1.placeholder = 'Ex: 1';
            if (inputDiaFechamentoCarreg2) inputDiaFechamentoCarreg2.placeholder = 'Ex: 31';
        } else {
            if (tituloPeriodoCarreg) tituloPeriodoCarreg.innerText = 'Período de Faturamento - Carregamento (Quinzenal)';
            if (labelDiaCarreg1) labelDiaCarreg1.innerText = '1º Dia de Fechamento - Carregamento (Q1)';
            if (labelDiaCarreg2) labelDiaCarreg2.innerText = '2º Dia de Fechamento - Carregamento (Q2)';
            if (descDiaCarreg1) descDiaCarreg1.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Dia que encerra a primeira quinzena do mês (Carregamento).';
            if (descDiaCarreg2) descDiaCarreg2.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Dia que encerra a segunda quinzena do mês (Carregamento).';
            if (inputDiaFechamentoCarreg1) inputDiaFechamentoCarreg1.placeholder = 'Ex: 5';
            if (inputDiaFechamentoCarreg2) inputDiaFechamentoCarreg2.placeholder = 'Ex: 20';
        }
    }

    if (selectTipoTransp) selectTipoTransp.addEventListener('change', atualizarRotulosTransporte);
    if (selectTipoCarreg) selectTipoCarreg.addEventListener('change', atualizarRotulosCarregamento);

    function getSupabaseClient() {
        if (typeof window.supabaseClient !== 'undefined') return window.supabaseClient;
        if (typeof window.db !== 'undefined' && typeof window.db.from === 'function') return window.db; 
        if (typeof window.db !== 'undefined' && window.db.supabase) return window.db.supabase;
        return null;
    }

    function aplicarMascaraMoeda(inputElement) {
        if (!inputElement) return;

        inputElement.addEventListener('input', function(e) {
            let valor = e.target.value.replace(/\D/g, ''); 
            if (valor === '') {
                e.target.value = '';
                return;
            }
            let floatValor = parseInt(valor, 10) / 100;
            e.target.value = floatValor.toLocaleString('pt-BR', { 
                minimumFractionDigits: 2, 
                maximumFractionDigits: 2 
            });
        });
    }

    aplicarMascaraMoeda(inputMetaDiaTransporte);
    aplicarMascaraMoeda(inputMetaDiaCarregamento);

    function extrairFloatMoeda(valorString) {
        if (!valorString) return 0.00;
        return parseFloat(valorString.replace(/\./g, '').replace(',', '.')) || 0.00;
    }

    carregarMetas();

    formMetas.addEventListener('submit', function(event) {
        event.preventDefault(); 
        
        const tipoT = selectTipoTransp ? selectTipoTransp.value : padraoTipo;
        const tipoC = selectTipoCarreg ? selectTipoCarreg.value : padraoTipo;
        const d1 = parseInt(inputDiaFechamento1.value, 10) || padraoDia1;
        const d2 = parseInt(inputDiaFechamento2.value, 10) || padraoDia2;
        const dc1 = inputDiaFechamentoCarreg1 ? (parseInt(inputDiaFechamentoCarreg1.value, 10) || d1) : d1;
        const dc2 = inputDiaFechamentoCarreg2 ? (parseInt(inputDiaFechamentoCarreg2.value, 10) || d2) : d2;

        const dadosMetas = {
            filial_id: filialAtual,
            meta_diaria_transporte: extrairFloatMoeda(inputMetaDiaTransporte.value).toFixed(2),
            meta_diaria_carregamento: extrairFloatMoeda(inputMetaDiaCarregamento.value).toFixed(2),
            tipo_periodo_transp: tipoT,
            tipo_periodo_carreg: tipoC,
            dia_fechamento_1: d1,
            dia_fechamento_2: d2,
            dia_fechamento_carreg_1: dc1,
            dia_fechamento_carreg_2: dc2
        };

        salvarMetas(dadosMetas);
    });

    btnCancelar.addEventListener('click', function() {
        formMetas.reset();
        carregarMetas(); 
        mostrarAlerta("Alterações desfeitas.", "info");
    });

    async function carregarMetas() {
        try {
            const dbClient = getSupabaseClient();
            
            if (!dbClient) {
                const metasSalvas = JSON.parse(localStorage.getItem(`metas_gerenciais_${filialAtual}`));
                if (metasSalvas) {
                    preencherCampos(
                        metasSalvas.meta_diaria_transporte,
                        metasSalvas.meta_diaria_carregamento,
                        metasSalvas.dia_fechamento_1,
                        metasSalvas.dia_fechamento_2,
                        metasSalvas.dia_fechamento_carreg_1,
                        metasSalvas.dia_fechamento_carreg_2,
                        metasSalvas.tipo_periodo_transp,
                        metasSalvas.tipo_periodo_carreg
                    );
                } else {
                    preencherCampos(0, 0, padraoDia1, padraoDia2, padraoDia1, padraoDia2, padraoTipo, padraoTipo);
                }
                return;
            }

            const { data, error } = await dbClient
                .from('metas_gerenciais')
                .select('*')
                .eq('filial_id', filialAtual)
                .maybeSingle(); 
            
            if (error) {
                throw error;
            }
            
            if (data) {
                preencherCampos(
                    data.meta_diaria_transporte,
                    data.meta_diaria_carregamento,
                    data.dia_fechamento_1,
                    data.dia_fechamento_2,
                    data.dia_fechamento_carreg_1,
                    data.dia_fechamento_carreg_2,
                    data.tipo_periodo_transp,
                    data.tipo_periodo_carreg
                );
            } else {
                preencherCampos(0, 0, padraoDia1, padraoDia2, padraoDia1, padraoDia2, padraoTipo, padraoTipo);
            }
        } catch (error) {
            console.error("Erro ao carregar metas do banco:", error);
            mostrarAlerta("Erro ao carregar as metas atuais do servidor.", "error");
        }
    }

    function preencherCampos(transporte, carregamento, diaFechamento1, diaFechamento2, diaFechamentoCarreg1, diaFechamentoCarreg2, tipoTransp, tipoCarreg) {
        const valTransporte = parseFloat(transporte || 0);
        const valCarregamento = parseFloat(carregamento || 0);
        const valTipoTransp = tipoTransp || padraoTipo;
        const valTipoCarreg = tipoCarreg || padraoTipo;
        const valDiaFechamento1 = parseInt(diaFechamento1 || padraoDia1);
        const valDiaFechamento2 = parseInt(diaFechamento2 || padraoDia2);
        const valDiaFechamentoCarreg1 = parseInt(diaFechamentoCarreg1 || valDiaFechamento1);
        const valDiaFechamentoCarreg2 = parseInt(diaFechamentoCarreg2 || valDiaFechamento2);
        
        inputMetaDiaTransporte.value = valTransporte.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        inputMetaDiaCarregamento.value = valCarregamento.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        if (selectTipoTransp) selectTipoTransp.value = valTipoTransp;
        if (selectTipoCarreg) selectTipoCarreg.value = valTipoCarreg;
        inputDiaFechamento1.value = valDiaFechamento1;
        inputDiaFechamento2.value = valDiaFechamento2;
        if (inputDiaFechamentoCarreg1) inputDiaFechamentoCarreg1.value = valDiaFechamentoCarreg1;
        if (inputDiaFechamentoCarreg2) inputDiaFechamentoCarreg2.value = valDiaFechamentoCarreg2;

        atualizarRotulosTransporte();
        atualizarRotulosCarregamento();
    }

    async function salvarMetas(dados) {
        const btnSalvar = document.getElementById('btn-salvar-metas');
        const textoOriginal = btnSalvar.innerHTML;
        
        try {
            const dbClient = getSupabaseClient();
            
            btnSalvar.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Salvando...';
            btnSalvar.disabled = true;
            btnSalvar.classList.add('opacity-75', 'cursor-not-allowed');

            if (!dbClient) {
                localStorage.setItem(`metas_gerenciais_${filialAtual}`, JSON.stringify(dados));
            } else {
                const { error } = await dbClient
                    .from('metas_gerenciais')
                    .upsert(dados, { onConflict: 'filial_id' });
                
                if (error) throw error;
            }
            
            btnSalvar.innerHTML = textoOriginal;
            btnSalvar.disabled = false;
            btnSalvar.classList.remove('opacity-75', 'cursor-not-allowed');
            
            mostrarAlerta("Metas atualizadas com sucesso para a filial " + filialAtual + "!", "success");

        } catch (error) {
            console.error("Erro ao salvar metas no banco:", error);
            mostrarAlerta("Erro ao salvar as configurações. Verifique o banco de dados.", "error");
            
            btnSalvar.innerHTML = textoOriginal;
            btnSalvar.disabled = false;
            btnSalvar.classList.remove('opacity-75', 'cursor-not-allowed');
        }
    }

    function mostrarAlerta(mensagem, tipo) {
        let bgClass, borderClass, textClass, iconClass;

        if (tipo === 'success') {
            bgClass = 'bg-emerald-500/10'; borderClass = 'border-emerald-500/30'; textClass = 'text-emerald-400'; iconClass = 'fa-check-circle';
        } else if (tipo === 'error') {
            bgClass = 'bg-red-500/10'; borderClass = 'border-red-500/30'; textClass = 'text-red-400'; iconClass = 'fa-exclamation-triangle';
        } else {
            bgClass = 'bg-blue-500/10'; borderClass = 'border-blue-500/30'; textClass = 'text-blue-400'; iconClass = 'fa-info-circle';
        }

        alertContainer.innerHTML = `
            <div class="${bgClass} ${borderClass} border p-4 rounded-xl flex items-center gap-4 shadow-lg transform transition-all duration-300 translate-x-0 opacity-100" style="animation: slideInRight 0.3s ease-out;">
                <div class="${textClass} text-2xl">
                    <i class="fas ${iconClass}"></i>
                </div>
                <div>
                    <h4 class="text-white font-semibold text-sm">Notificação do Sistema</h4>
                    <p class="${textClass} text-sm mt-0.5">${mensagem}</p>
                </div>
            </div>
        `;
        
        setTimeout(() => {
            if(alertContainer.firstElementChild) {
                alertContainer.firstElementChild.style.opacity = '0';
                alertContainer.firstElementChild.style.transform = 'translateY(10px)';
                setTimeout(() => { alertContainer.innerHTML = ''; }, 300);
            }
        }, 4000);
    }
}