window.initConfiguracoesGerenciais = function() {
    const formMetas = document.getElementById('form-metas-gerenciais');
    
    if (!formMetas) return;

    const inputMetaDiaTransporte = document.getElementById('meta_diaria_transporte');
    const inputMetaDiaCarregamento = document.getElementById('meta_diaria_carregamento');
    const inputDiaFechamento1 = document.getElementById('dia_fechamento_1'); // Q1 ou Início Mensal (Filial 6)
    const inputDiaFechamento2 = document.getElementById('dia_fechamento_2'); // Q2 ou Fim Mensal (Filial 6)
    const btnCancelar = document.getElementById('btn-cancelar-metas');
    const alertContainer = document.getElementById('alert-container-metas');
    const labelFilial = document.getElementById('label-filial-atual');

    const filialAtual = (typeof currentUser !== 'undefined' && currentUser.filial_id) ? currentUser.filial_id : 'CENTRAL';
    const isFilial6 = String(filialAtual) === '6';
    const padraoDia1 = isFilial6 ? 25 : 5;
    const padraoDia2 = isFilial6 ? 24 : 20;
    
    if(labelFilial) {
        labelFilial.innerHTML = `<i class="fas fa-map-marker-alt mr-1"></i> Configurando metas para a filial: <span class="text-white font-bold">${filialAtual}</span>`;
    }

    // Ajusta rótulos e textos do ciclo de faturamento exclusivamente para a Filial 6 (Eunápolis - Mensal)
    const tituloPeriodo = document.getElementById('titulo-periodo-faturamento');
    const labelDia1 = document.getElementById('label_dia_fechamento_1');
    const labelDia2 = document.getElementById('label_dia_fechamento_2');
    const descDia1 = document.getElementById('desc_dia_fechamento_1');
    const descDia2 = document.getElementById('desc_dia_fechamento_2');

    if (isFilial6) {
        if (tituloPeriodo) tituloPeriodo.innerText = 'Período de Faturamento (Mensal - Eunápolis)';
        if (labelDia1) labelDia1.innerText = 'Dia de Início do Ciclo Mensal';
        if (labelDia2) labelDia2.innerText = 'Dia de Fechamento do Ciclo Mensal';
        if (descDia1) descDia1.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Dia em que inicia a medição mensal (Ex: dia 25).';
        if (descDia2) descDia2.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Dia em que encerra o pagamento mensal (Ex: dia 24).';
        if (inputDiaFechamento1) inputDiaFechamento1.placeholder = 'Ex: 25';
        if (inputDiaFechamento2) inputDiaFechamento2.placeholder = 'Ex: 24';
    } else {
        if (tituloPeriodo) tituloPeriodo.innerText = 'Período de Faturamento (Quinzenal)';
        if (labelDia1) labelDia1.innerText = '1º Dia de Fechamento (Q1)';
        if (labelDia2) labelDia2.innerText = '2º Dia de Fechamento (Q2)';
        if (descDia1) descDia1.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Dia que encerra a primeira quinzena do mês.';
        if (descDia2) descDia2.innerHTML = '<i class="fas fa-info-circle mr-1"></i>Dia que encerra a segunda quinzena do mês.';
        if (inputDiaFechamento1) inputDiaFechamento1.placeholder = 'Ex: 5';
        if (inputDiaFechamento2) inputDiaFechamento2.placeholder = 'Ex: 20';
    }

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
        
        const dadosMetas = {
            filial_id: filialAtual,
            meta_diaria_transporte: extrairFloatMoeda(inputMetaDiaTransporte.value).toFixed(2),
            meta_diaria_carregamento: extrairFloatMoeda(inputMetaDiaCarregamento.value).toFixed(2),
            dia_fechamento_1: parseInt(inputDiaFechamento1.value, 10) || padraoDia1,
            dia_fechamento_2: parseInt(inputDiaFechamento2.value, 10) || padraoDia2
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
                    preencherCampos(metasSalvas.meta_diaria_transporte, metasSalvas.meta_diaria_carregamento, metasSalvas.dia_fechamento_1, metasSalvas.dia_fechamento_2);
                } else if (isFilial6) {
                    preencherCampos(0, 0, padraoDia1, padraoDia2);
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
                preencherCampos(data.meta_diaria_transporte, data.meta_diaria_carregamento, data.dia_fechamento_1, data.dia_fechamento_2);
            } else if (isFilial6) {
                preencherCampos(0, 0, padraoDia1, padraoDia2);
            }
        } catch (error) {
            console.error("Erro ao carregar metas do banco:", error);
            mostrarAlerta("Erro ao carregar as metas atuais do servidor.", "error");
        }
    }

    function preencherCampos(transporte, carregamento, diaFechamento1, diaFechamento2) {
        const valTransporte = parseFloat(transporte || 0);
        const valCarregamento = parseFloat(carregamento || 0);
        const valDiaFechamento1 = parseInt(diaFechamento1 || padraoDia1);
        const valDiaFechamento2 = parseInt(diaFechamento2 || padraoDia2);
        
        inputMetaDiaTransporte.value = valTransporte.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        inputMetaDiaCarregamento.value = valCarregamento.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        inputDiaFechamento1.value = valDiaFechamento1;
        inputDiaFechamento2.value = valDiaFechamento2;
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