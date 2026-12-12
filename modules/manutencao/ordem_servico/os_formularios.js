// ==================== js/os_formularios.js ====================

let mapaSOSInstance = null;
let marcadorSOS = null;
window._opcoesDropdownOS = {
    osPlaca: [],
    osMotorista: []
};
window._ultimoHodometroPlacaAtual = null;
window._osAbertasPlacaAtual = [];

// ====== COMBOBOX PESQUISÁVEL (CAIXA ÚNICA PARA PLACA E MOTORISTA) ======
function obterConfigDropdownOS(campoId) {
    if (campoId === 'osPlaca') {
        return {
            hiddenId: 'osPlaca',
            inputId: 'buscaOsPlaca',
            dropdownId: 'dropdownOsPlaca',
            btnLimparId: 'btnLimparPlacaOS'
        };
    }
    return {
        hiddenId: 'osMotorista',
        inputId: 'buscaOsMotorista',
        dropdownId: 'dropdownOsMotorista',
        btnLimparId: 'btnLimparMotoristaOS'
    };
}

window.renderizarListaDropdownOS = function(campoId, termo) {
    const cfg = obterConfigDropdownOS(campoId);
    const dropdown = document.getElementById(cfg.dropdownId);
    const hiddenEl = document.getElementById(cfg.hiddenId);
    if (!dropdown) return;

    const lista = window._opcoesDropdownOS[campoId] || [];
    const busca = (termo || '').trim().toLowerCase();
    const valorSelecionado = hiddenEl ? hiddenEl.value : '';

    const filtrados = busca
        ? lista.filter(item => item.text.toLowerCase().includes(busca) || item.value.toLowerCase().includes(busca))
        : lista;

    if (filtrados.length === 0) {
        dropdown.innerHTML = `<div style="padding: 12px 14px; color: #94a3b8; font-size: 0.85rem; text-align: center;">Nenhum resultado encontrado</div>`;
        return;
    }

    dropdown.innerHTML = filtrados.map(item => {
        const ativo = item.value === valorSelecionado;
        const bg = ativo ? 'background: rgba(56, 189, 248, 0.22); color: #fff; font-weight: bold;' : 'color: #e2e8f0;';
        const safeVal = item.value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const safeText = item.text.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        return `
            <div onmousedown="event.preventDefault(); selecionarItemDropdownOS('${campoId}', '${safeVal}', '${safeText}')"
                onmouseover="this.style.background='rgba(56,189,248,0.16)'"
                onmouseout="this.style.background='${ativo ? 'rgba(56, 189, 248, 0.22)' : 'transparent'}'"
                style="padding: 10px 14px; cursor: pointer; font-size: 0.88rem; border-bottom: 1px solid rgba(255,255,255,0.06); ${bg}">
                ${item.text}
            </div>
        `;
    }).join('');
};

window.abrirDropdownOS = function(campoId) {
    const outroCampo = campoId === 'osPlaca' ? 'osMotorista' : 'osPlaca';
    window.fecharDropdownOS(outroCampo);

    const cfg = obterConfigDropdownOS(campoId);
    const dropdown = document.getElementById(cfg.dropdownId);
    const input = document.getElementById(cfg.inputId);
    if (!dropdown || !input) return;

    // Se já há um item selecionado e o usuário clicou na caixa, exibe a lista completa para facilitar a troca
    const hiddenEl = document.getElementById(cfg.hiddenId);
    const termoFiltro = (hiddenEl && hiddenEl.value && input.dataset.selectedText === input.value) ? '' : input.value;

    window.renderizarListaDropdownOS(campoId, termoFiltro);
    dropdown.style.display = 'block';
};

window.filtrarDropdownOS = function(campoId) {
    const cfg = obterConfigDropdownOS(campoId);
    const input = document.getElementById(cfg.inputId);
    const hiddenEl = document.getElementById(cfg.hiddenId);
    const btnLimpar = document.getElementById(cfg.btnLimparId);
    const dropdown = document.getElementById(cfg.dropdownId);
    if (!input || !dropdown) return;

    if (hiddenEl && input.value !== input.dataset.selectedText) {
        hiddenEl.value = '';
        if (campoId === 'osPlaca') window.aoSelecionarPlacaOS();
    }
    if (btnLimpar) btnLimpar.style.display = input.value ? 'block' : 'none';

    window.renderizarListaDropdownOS(campoId, input.value);
    dropdown.style.display = 'block';
};

window.selecionarItemDropdownOS = function(campoId, valor, texto) {
    const cfg = obterConfigDropdownOS(campoId);
    const hiddenEl = document.getElementById(cfg.hiddenId);
    const input = document.getElementById(cfg.inputId);
    const btnLimpar = document.getElementById(cfg.btnLimparId);

    if (hiddenEl) hiddenEl.value = valor;
    if (input) {
        input.value = texto;
        input.dataset.selectedText = texto;
    }
    if (btnLimpar) btnLimpar.style.display = valor ? 'block' : 'none';

    window.fecharDropdownOS(campoId);

    if (campoId === 'osPlaca') {
        window.aoSelecionarPlacaOS();
    }
};

window.limparSelecaoDropdownOS = function(campoId) {
    const cfg = obterConfigDropdownOS(campoId);
    const hiddenEl = document.getElementById(cfg.hiddenId);
    const input = document.getElementById(cfg.inputId);
    const btnLimpar = document.getElementById(cfg.btnLimparId);

    if (hiddenEl) hiddenEl.value = '';
    if (input) {
        input.value = '';
        input.dataset.selectedText = '';
        input.focus();
    }
    if (btnLimpar) btnLimpar.style.display = 'none';

    if (campoId === 'osPlaca') {
        window.aoSelecionarPlacaOS();
    }
    window.abrirDropdownOS(campoId);
};

window.fecharDropdownOS = function(campoId) {
    const cfg = obterConfigDropdownOS(campoId);
    const dropdown = document.getElementById(cfg.dropdownId);
    if (dropdown) dropdown.style.display = 'none';
};

// Fecha os dropdowns ao clicar fora
if (!window._listenerDropdownOSRegistrado) {
    window._listenerDropdownOSRegistrado = true;
    document.addEventListener('click', function(e) {
        ['osPlaca', 'osMotorista'].forEach(campoId => {
            const cfg = obterConfigDropdownOS(campoId);
            const input = document.getElementById(cfg.inputId);
            const dropdown = document.getElementById(cfg.dropdownId);
            const btnLimpar = document.getElementById(cfg.btnLimparId);
            if (!dropdown || dropdown.style.display === 'none') return;
            if (
                (input && input.contains(e.target)) ||
                dropdown.contains(e.target) ||
                (btnLimpar && btnLimpar.contains(e.target))
            ) {
                return;
            }
            dropdown.style.display = 'none';
        });
    });
}

// ====== PAINEL DE COMPOSIÇÃO TRITREM (FROTA + CAVALO + GO/RMT + CARRETAS 1, 2, 3) ======
window.atualizarPainelComposicaoTritremOS = function(valorSelecionado) {
    const painel = document.getElementById('painelComposicaoTritremOS');
    if (!painel) return;

    const categoria = (document.getElementById('osCategoriaFrota')?.value || '').trim().toUpperCase();
    const tipoRef = document.getElementById('osTipoReferencia')?.value || 'cavalo';

    if (categoria !== 'TRITREM' || !valorSelecionado) {
        painel.style.display = 'none';
        return;
    }

    const chave = valorSelecionado.trim().toUpperCase();
    const lista = typeof frotasManutencao !== 'undefined' && Array.isArray(frotasManutencao) ? frotasManutencao : [];

    const frota = tipoRef === 'go'
        ? lista.find(f => f.go && f.go.trim().toUpperCase() === chave && (f.categoria || '').trim().toUpperCase() === 'TRITREM')
        : lista.find(f => f.cavalo && f.cavalo.trim().toUpperCase() === chave && (f.categoria || '').trim().toUpperCase() === 'TRITREM');

    if (!frota) {
        painel.style.display = 'none';
        return;
    }

    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val || '-';
    };

    setVal('osTritremFrota', frota.numero_frota || 'Sem Nº Frota');
    setVal('osTritremCavalo', frota.cavalo || '-');
    setVal('osTritremGo', frota.go || 'Desengatado');
    setVal('osTritremCarreta1', frota.carreta1 || '-');
    setVal('osTritremCarreta2', frota.carreta2 || '-');
    setVal('osTritremCarreta3', frota.carreta3 || '-');

    const badge = document.getElementById('osTritremModalidadeBadge');
    if (badge) {
        const qtdCarretas = [frota.carreta1, frota.carreta2, frota.carreta3].filter(c => c && c.trim() !== '').length;
        if (!frota.go && qtdCarretas === 0) {
            badge.textContent = 'CAVALO SOLTO';
            badge.style.background = 'rgba(245, 158, 11, 0.15)';
            badge.style.color = '#fbbf24';
            badge.style.borderColor = 'rgba(245, 158, 11, 0.35)';
        } else if (qtdCarretas === 2 || (frota.modalidade || '').toUpperCase() === 'BITREM') {
            badge.textContent = 'BITREM';
            badge.style.background = 'rgba(168, 85, 247, 0.15)';
            badge.style.color = '#c084fc';
            badge.style.borderColor = 'rgba(168, 85, 247, 0.35)';
        } else {
            badge.textContent = 'TRITREM';
            badge.style.background = 'rgba(16, 185, 129, 0.15)';
            badge.style.color = '#34d399';
            badge.style.borderColor = 'rgba(16, 185, 129, 0.35)';
        }
    }

    painel.style.display = 'block';
};

// ====== PREENCHIMENTO DINÂMICO DAS CATEGORIAS DE VEÍCULOS ======
window.preencherSelectCategoriasOS = function() {
    const selectCat = document.getElementById('osCategoriaFrota');
    if (!selectCat) return;

    const valorAtual = (selectCat.value || 'TRITREM').trim().toUpperCase();
    const ordemBase = ['TRITREM', 'PRANCHA', 'COMBOIO', 'GRUA', 'CARRETA', 'FROTA LEVE', 'ÔNIBUS'];
    const labelsBonitas = {
        'TRITREM': 'Tritrem',
        'PRANCHA': 'Prancha',
        'COMBOIO': 'Comboio',
        'GRUA': 'Grua',
        'CARRETA': 'Carreta',
        'FROTA LEVE': 'Frota Leve',
        'ÔNIBUS': 'Ônibus'
    };

    const contagemPorCat = {};
    if (typeof frotasManutencao !== 'undefined' && Array.isArray(frotasManutencao)) {
        frotasManutencao.forEach(f => {
            const cat = (f.categoria || '').trim().toUpperCase();
            if (!cat) return;
            contagemPorCat[cat] = (contagemPorCat[cat] || 0) + 1;
        });
    }

    const extras = Object.keys(contagemPorCat)
        .filter(c => !ordemBase.includes(c))
        .sort((a, b) => a.localeCompare(b));

    const todasCategorias = [
        ...ordemBase.filter(c => contagemPorCat[c] > 0 || ['TRITREM', 'PRANCHA', 'COMBOIO', 'GRUA', 'CARRETA', 'FROTA LEVE'].includes(c)),
        ...extras
    ];

    selectCat.innerHTML = todasCategorias.map(cat => {
        const labelBase = labelsBonitas[cat] || cat;
        const qtd = contagemPorCat[cat] || 0;
        const texto = qtd > 0 ? `${labelBase} (${qtd})` : labelBase;
        return `<option value="${cat}">${texto}</option>`;
    }).join('');

    if (todasCategorias.includes(valorAtual)) {
        selectCat.value = valorAtual;
    } else if (todasCategorias.length > 0) {
        selectCat.value = todasCategorias[0];
    }
};

// ====== VERIFICAÇÃO DE O.S. DUPLICADA E ÚLTIMO HODÔMETRO ======
window.obterUltimoHodometroPlaca = function(placa) {
    if (!placa || typeof ordensServico === 'undefined' || !Array.isArray(ordensServico)) return null;
    const placaNorm = placa.trim().toUpperCase();
    let ultimoRegistro = null;

    ordensServico.forEach(o => {
        if (!o.placa || o.placa.trim().toUpperCase() !== placaNorm) return;
        const km = Number(o.hodometro);
        if (!km || isNaN(km) || km <= 0) return;

        const dataRef = o.data_abertura ? new Date(String(o.data_abertura).replace('Z', '').replace('+00:00', '')).getTime() : 0;
        if (!ultimoRegistro || km > ultimoRegistro.km || (km === ultimoRegistro.km && dataRef > ultimoRegistro.dataMs)) {
            ultimoRegistro = { km: km, dataMs: dataRef, dataStr: o.data_abertura };
        }
    });

    return ultimoRegistro;
};

window.aoSelecionarPlacaOS = function() {
    const selectPlaca = document.getElementById('osPlaca');
    const alertaDiv = document.getElementById('alertaOSDuplicada');
    const infoKmDiv = document.getElementById('infoUltimoHodometro');
    const alertaKmDiv = document.getElementById('alertaHodometroOS');

    const placa = selectPlaca ? selectPlaca.value.trim().toUpperCase() : '';

    window._ultimoHodometroPlacaAtual = null;
    window._osAbertasPlacaAtual = [];

    window.atualizarPainelComposicaoTritremOS(placa);

    if (alertaDiv) {
        alertaDiv.style.display = 'none';
        alertaDiv.innerHTML = '';
    }
    if (infoKmDiv) {
        infoKmDiv.style.display = 'none';
        infoKmDiv.innerHTML = '';
    }
    if (alertaKmDiv) {
        alertaKmDiv.style.display = 'none';
        alertaKmDiv.innerHTML = '';
    }

    if (!placa) return;

    // 1. Checa se já existe O.S. aberta/andamento/sinistrada para esta placa
    if (typeof ordensServico !== 'undefined' && Array.isArray(ordensServico)) {
        const osAbertas = ordensServico.filter(o =>
            o.placa &&
            o.placa.trim().toUpperCase() === placa &&
            o.status !== 'Concluída'
        );

        window._osAbertasPlacaAtual = osAbertas;

        if (osAbertas.length > 0 && alertaDiv) {
            const itensHtml = osAbertas.map(o => {
                const numOS = o.numero_os || o.id;
                const dataAb = typeof formatarDataHoraBrasil === 'function' ? formatarDataHoraBrasil(o.data_abertura) : (o.data_abertura || '-');
                return `
                    <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; background: rgba(0,0,0,0.25); padding: 10px 12px; border-radius: 6px; margin-top: 8px;">
                        <div style="font-size: 0.88rem;">
                            <strong style="color: #fbbf24;">O.S. #${numOS}</strong> •
                            <span>${o.tipo || 'Manutenção'}</span> •
                            <span style="color: #38bdf8; font-weight: bold;">${o.status}</span>
                            <span style="color: #cbd5e1; font-size: 0.8rem;"> (Aberta em ${dataAb})</span>
                        </div>
                        <div style="display: flex; gap: 8px;">
                            <button type="button" class="btn-primary-blue" onclick="abrirModalServicoExtra(${o.id})" style="padding: 6px 12px; font-size: 0.78rem; border-radius: 5px; font-weight: bold;">
                                ➕ Lançar como Serviço Extra
                            </button>
                            <button type="button" class="btn-secondary-dark" onclick="abrirVisualizacaoOS(${o.id})" style="padding: 6px 10px; font-size: 0.78rem; border-radius: 5px;">
                                👁️ Ver O.S.
                            </button>
                        </div>
                    </div>
                `;
            }).join('');

            alertaDiv.innerHTML = `
                <div style="display: flex; align-items: center; gap: 8px; font-weight: bold; font-size: 0.95rem; color: #fbbf24;">
                    <i class="fas fa-exclamation-triangle"></i>
                    Atenção: o veículo ${placa} já possui ${osAbertas.length} O.S. em aberto!
                </div>
                <div style="font-size: 0.83rem; color: #fde68a; margin-top: 4px;">
                    Evite duplicar ordens de serviço. Se for um complemento da manutenção atual, use o botão <strong>Lançar como Serviço Extra</strong>:
                </div>
                ${itensHtml}
            `;
            alertaDiv.style.display = 'block';
        }
    }

    // 2. Busca o último hodômetro registrado para o veículo
    const ultimoKm = window.obterUltimoHodometroPlaca(placa);
    if (ultimoKm && infoKmDiv) {
        window._ultimoHodometroPlacaAtual = ultimoKm.km;
        const kmFormatado = ultimoKm.km.toLocaleString('pt-BR');
        infoKmDiv.innerHTML = `<i class="fas fa-tachometer-alt" style="color: #38bdf8;"></i> Último registrado: <strong style="color: #e2e8f0;">${kmFormatado} km</strong>`;
        infoKmDiv.style.display = 'block';
        window.validarHodometroOS();
    }
};

window.validarHodometroOS = function() {
    const inputKm = document.getElementById('osHodometro');
    const alertaKmDiv = document.getElementById('alertaHodometroOS');
    if (!inputKm || !alertaKmDiv) return;

    alertaKmDiv.style.display = 'none';
    alertaKmDiv.innerHTML = '';

    const val = Number(inputKm.value);
    const ultimoKm = window._ultimoHodometroPlacaAtual;

    if (!inputKm.value || isNaN(val) || !ultimoKm) return;

    if (val < ultimoKm) {
        alertaKmDiv.style.color = '#f87171';
        alertaKmDiv.innerHTML = `⚠️ Valor menor que o último registrado (${ultimoKm.toLocaleString('pt-BR')} km). Verifique a digitação.`;
        alertaKmDiv.style.display = 'block';
    } else if ((val - ultimoKm) > 50000) {
        alertaKmDiv.style.color = '#fbbf24';
        alertaKmDiv.innerHTML = `⚠️ Diferença muito alta (+${(val - ultimoKm).toLocaleString('pt-BR')} km) em relação ao último registro. Confirme o número.`;
        alertaKmDiv.style.display = 'block';
    }
};

// ====== GERADOR DE LINK WHATSAPP PARA S.O.S ======
window.montarUrlWhatsappSOS = function(osObj) {
    const numeroExibicao = osObj.numero_os || osObj.id || '-';
    const inicioStr = typeof formatarDataHoraBrasil === 'function' ? formatarDataHoraBrasil(osObj.data_abertura) : (osObj.data_abertura || '-');

    const placaOS = (osObj.placa || '').trim().toUpperCase();
    const frota = (typeof frotasManutencao !== 'undefined' ? frotasManutencao : []).find(f =>
        (f.cavalo && f.cavalo.trim().toUpperCase() === placaOS) ||
        (f.go && f.go.trim().toUpperCase() === placaOS)
    ) || {};
    const numFrota = frota.numero_frota ? String(frota.numero_frota).trim().toUpperCase() : '';
    const numRmt = frota.go ? String(frota.go).trim().toUpperCase() : '';

    let rmtFrotaZap = '';
    if (numFrota && numRmt && numFrota !== numRmt) {
        rmtFrotaZap = `${numFrota} / ${numRmt}`;
    } else {
        rmtFrotaZap = numFrota || numRmt || '';
    }

    const placaTextoZap = placaOS || 'Não informada';
    const linhaPlacaRmtZap = (rmtFrotaZap && rmtFrotaZap !== placaTextoZap)
        ? `*${placaTextoZap}* | *RMT/Frota: ${rmtFrotaZap}*`
        : `*${placaTextoZap}*`;

    let local = osObj.localizacao_sos || '';
    let linkMapa = '';
    let ref = '';
    if (local.includes('http')) {
        const partes = local.split(' | Ref: ');
        linkMapa = partes[0].trim();
        ref = partes.length > 1 ? partes[1].trim() : '';
    } else {
        ref = local;
    }

    let problemaLimpo = osObj.problema || 'Não detalhado';
    if (problemaLimpo !== 'Não detalhado') {
        problemaLimpo = problemaLimpo.replace(/\[?LINK S\.O\.S MAPS:.*?\]?\n?/gi, '');
        problemaLimpo = problemaLimpo.replace(/https?:\/\/[^\s]+/g, '');
        problemaLimpo = problemaLimpo.replace(/📍\s*Localização GPS:?/gi, '');
        problemaLimpo = problemaLimpo.replace(/📍\s*Abrir Rota no GPS \(Maps\):?/gi, '');
        problemaLimpo = problemaLimpo.replace(/Localização:/gi, '');
        problemaLimpo = problemaLimpo.trim();
    }

    let obsLimpa = (osObj.observacoes || '').trim();

    let mensagemZap = `🚨 *NOVO CHAMADO DE S.O.S* 🚨\n`;
    mensagemZap += `━━━━━━━━━━━━━━━━━━━━━━━\n`;
    mensagemZap += `📄 *O.S. Número:* #${numeroExibicao}\n`;
    mensagemZap += `🚚 *Placa (Conjunto):* ${linhaPlacaRmtZap}\n`;
    mensagemZap += `👤 *Motorista:* ${osObj.motorista || 'Não informado'}\n`;
    mensagemZap += `⏱️ *Horário Abertura:* ${inicioStr}\n`;
    mensagemZap += `⚠️ *Tipo:* ${osObj.tipo || 'S.O.S'}\n`;
    mensagemZap += `🚥 *Status Inicial:* ${osObj.status || 'Aberto'}\n`;
    if (osObj.prioridade) mensagemZap += `🔥 *Prioridade:* ${osObj.prioridade}\n`;
    if (osObj.hodometro) mensagemZap += `🛣️ *Hodômetro/Horímetro:* ${osObj.hodometro}\n`;
    mensagemZap += `━━━━━━━━━━━━━━━━━━━━━━━\n`;
    mensagemZap += `🔧 *Problema Relatado / Descrição do Sinistro:*\n${problemaLimpo || 'Não detalhado'}\n`;
    if (obsLimpa !== '') {
        mensagemZap += `━━━━━━━━━━━━━━━━━━━━━━━\n`;
        mensagemZap += `📝 *Observações da O.S:*\n${obsLimpa}\n`;
    }
    mensagemZap += `━━━━━━━━━━━━━━━━━━━━━━━\n`;
    mensagemZap += ref ? `📌 *Ponto de Referência / Local:*\n${ref}\n\n` : `📌 *Ponto de Referência:*\nNão informado\n\n`;
    mensagemZap += linkMapa ? `📍 *Abrir Rota no GPS (Maps):*\n${linkMapa}` : `📍 *Localização GPS:*\nSem link cadastrado`;

    return 'https://api.whatsapp.com/send?text=' + encodeURIComponent(mensagemZap);
};

window.inicializarMapaSOS = function() {
    if (mapaSOSInstance !== null) {
        mapaSOSInstance.invalidateSize();
        return;
    }

    let latInicial = -17.9754;
    let lngInicial = -39.7336;
    let zoomInicial = 7;
    let usouUltimoLocal = false;

    // TENTA ENCONTRAR O ÚLTIMO S.O.S LANÇADO PARA FOCAR A TELA LÁ
    if (ordensServico && ordensServico.length > 0) {
        const ultimasSOS = ordensServico.filter(o => o.tipo && o.tipo.startsWith('S.O.S') && o.localizacao_sos && o.localizacao_sos.includes('http'));
        
        if (ultimasSOS.length > 0) {
            const ultima = ultimasSOS[0];
            let match = ultima.localizacao_sos.match(/(-?\d+\.\d+),(-?\d+\.\d+)/);
            if (match) {
                latInicial = parseFloat(match[1]);
                lngInicial = parseFloat(match[2]);
                zoomInicial = 12; // Dá um zoom focado na região
                usouUltimoLocal = true;
            }
        }
    }

    mapaSOSInstance = L.map('mapaSOS').setView([latInicial, lngInicial], zoomInicial);

    L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
        attribution: '© Google Maps',
        maxZoom: 20
    }).addTo(mapaSOSInstance);

    // Se não tinha S.O.S anterior, tenta usar o GPS do navegador
    if (!usouUltimoLocal && "geolocation" in navigator) {
        navigator.geolocation.getCurrentPosition(function(position) {
            const lat = position.coords.latitude;
            const lng = position.coords.longitude;
            mapaSOSInstance.setView([lat, lng], 13);
        }, function(error) {
            console.log("Geolocalização não permitida ou indisponível.");
        });
    }

    mapaSOSInstance.on('click', function(e) {
        const lat = e.latlng.lat;
        const lng = e.latlng.lng;

        if (marcadorSOS) {
            mapaSOSInstance.removeLayer(marcadorSOS);
        }

        marcadorSOS = L.marker([lat, lng]).addTo(mapaSOSInstance);
        
        // CONCATENAÇÃO TRADICIONAL PARA EVITAR O BUG DO '$'
        const linkMaps = 'https://www.google.com/maps?q=' + lat + ',' + lng;
        document.getElementById('osLocalizacaoSOS').value = linkMaps;
    });
};

// NOVA FUNÇÃO: Buscar localização ao colar a coordenada do rastreador
window.buscarCoordenadaNoMapaSOS = function() {
    const inputCoordenadas = document.getElementById('inputCoordenadasBuscaSOS').value.trim();
    
    if (!inputCoordenadas) {
        alert("Por favor, cole as coordenadas geradas pelo rastreador no campo.");
        return;
    }

    // Expressão regular para encontrar as latitudes e longitudes
    const regex = /(-?\d+\.\d+)(?:,|\s)+(-?\d+\.\d+)/;
    const match = inputCoordenadas.match(regex);

    if (match) {
        const lat = parseFloat(match[1]);
        const lng = parseFloat(match[2]);

        if (mapaSOSInstance) {
            // Foca o mapa na nova coordenada
            mapaSOSInstance.setView([lat, lng], 15);

            // Remove o marcador antigo se houver, e adiciona o novo
            if (marcadorSOS) {
                mapaSOSInstance.removeLayer(marcadorSOS);
            }
            marcadorSOS = L.marker([lat, lng]).addTo(mapaSOSInstance);
            
            // CONCATENAÇÃO TRADICIONAL PARA EVITAR O BUG DO '$'
            const linkMaps = 'https://www.google.com/maps?q=' + lat + ',' + lng;
            document.getElementById('osLocalizacaoSOS').value = linkMaps;
        }
    } else {
        alert("Formato de coordenada inválido. Certifique-se de usar o formato correto. (Ex: -17.7804821, -39.6039536)");
    }
};

window.tratarCamposDinamicos = function() {
    const tipoSelect = document.getElementById('osTipo');
    const tipo = tipoSelect ? tipoSelect.value : '';
    const camposPneu = document.getElementById('camposPneu');
    const camposSOS = document.getElementById('camposSOS');

    if (tipo && tipo.toUpperCase().includes('BORRACHARIA')) {
        camposPneu.style.display = 'block';
    } else {
        camposPneu.style.display = 'none';
        if(document.getElementById('osPneuPosicao')) document.getElementById('osPneuPosicao').value = '';
        if(document.getElementById('osPneuServico')) document.getElementById('osPneuServico').value = '';
        if(document.getElementById('osPneuMotivo')) document.getElementById('osPneuMotivo').value = '';
    }

    if (tipo && tipo.startsWith('S.O.S')) {
        camposSOS.style.display = 'block';
        setTimeout(() => {
            inicializarMapaSOS();
        }, 300);
    } else {
        camposSOS.style.display = 'none';
        if(document.getElementById('osLocalizacaoSOS')) document.getElementById('osLocalizacaoSOS').value = '';
        if(document.getElementById('osReferenciaSOS')) document.getElementById('osReferenciaSOS').value = '';
        if (document.getElementById('inputCoordenadasBuscaSOS')) {
            document.getElementById('inputCoordenadasBuscaSOS').value = '';
        }
        if (marcadorSOS && mapaSOSInstance) {
            mapaSOSInstance.removeLayer(marcadorSOS);
            marcadorSOS = null;
        }
    }
};

window.mudarModoEntrada = function() {
    const modo = document.getElementById('osModoEntrada').value;
    const label = document.getElementById('labelDataAbertura');
    const input = document.getElementById('osDataAbertura');
    
    if (modo === 'imediata') {
        label.innerText = 'Data e Hora da Entrada no Pátio (Ocorrência)';
        const agora = new Date();
        const fusoAjuste = new Date(agora.getTime() - (agora.getTimezoneOffset() * 60000));
        input.value = fusoAjuste.toISOString().slice(0, 16); 
    } else {
        label.innerText = 'Agendar para (Data e Hora Futura)';
        input.value = '';
    }
};

window.carregarMotoristasSelectOS = async function() {
    const hiddenEl = document.getElementById('osMotorista');
    const inputBusca = document.getElementById('buscaOsMotorista');
    const btnLimpar = document.getElementById('btnLimparMotoristaOS');

    if (!hiddenEl) return;

    if (window._opcoesDropdownOS.osMotorista && window._opcoesDropdownOS.osMotorista.length > 0) {
        return;
    }

    if (inputBusca) inputBusca.placeholder = 'Carregando motoristas...';

    try {
        let query = supabaseClient.from('rh_colaboradores').select('nome').order('nome', { ascending: true });
        
        if (typeof window.aplicarFiltroFilial === 'function') {
            query = window.aplicarFiltroFilial(query);
        }
        
        const { data, error } = await query;
        if (error) throw error;

        window._opcoesDropdownOS.osMotorista = (data || []).map(m => ({
            value: m.nome,
            text: m.nome
        }));

        if (inputBusca) inputBusca.placeholder = 'Clique ou digite o nome do motorista...';
        if (btnLimpar) btnLimpar.style.display = hiddenEl.value ? 'block' : 'none';
    } catch (error) {
        console.error("Erro ao carregar colaboradores para OS:", error);
        if (inputBusca) inputBusca.placeholder = 'Erro ao carregar motoristas';
    }
};

window.mudarTipoReferenciaOS = function() {
    const tipoRef = document.getElementById('osTipoReferencia').value;
    const osCategoriaFrota = document.getElementById('osCategoriaFrota');
    const categoriaSelecionada = osCategoriaFrota ? osCategoriaFrota.value.trim().toUpperCase() : 'TRITREM';
    const hiddenPlaca = document.getElementById('osPlaca');
    const inputPlaca = document.getElementById('buscaOsPlaca');
    const btnLimparPlaca = document.getElementById('btnLimparPlacaOS');
    const labelPlaca = document.getElementById('labelOsPlaca');
    const wrapperMotorista = document.getElementById('wrapperMotorista');
    const wrapperHodometro = document.getElementById('wrapperHodometro');

    if (hiddenPlaca) hiddenPlaca.value = '';
    if (inputPlaca) {
        inputPlaca.value = '';
        inputPlaca.dataset.selectedText = '';
    }
    if (btnLimparPlaca) btnLimparPlaca.style.display = 'none';
    window.fecharDropdownOS('osPlaca');

    if (typeof window.carregarMotoristasSelectOS === 'function') {
        window.carregarMotoristasSelectOS();
    }

    const opcoes = [];

    if (!frotasManutencao || frotasManutencao.length === 0) {
        window._opcoesDropdownOS.osPlaca = [];
        window.aoSelecionarPlacaOS();
        return;
    }

    if (tipoRef === 'cavalo') {
        labelPlaca.innerText = 'Selecione o Veículo Principal (Cavalo / Placa Única)';
        if (inputPlaca) inputPlaca.placeholder = 'Clique ou digite frota, cavalo, GO/RMT ou carreta...';
        if(wrapperMotorista) wrapperMotorista.style.display = 'block';
        if(wrapperHodometro) wrapperHodometro.style.display = 'block';
        
        frotasManutencao.forEach(f => {
            const catDb = (f.categoria || '').trim().toUpperCase();
            if (f.cavalo && catDb === categoriaSelecionada) {
                const placaCavalo = f.cavalo.trim().toUpperCase();
                const numFrota = f.numero_frota ? String(f.numero_frota).trim().toUpperCase() : '';
                const numRmt = f.go ? String(f.go).trim().toUpperCase() : '';
                const carretas = [f.carreta1, f.carreta2, f.carreta3]
                    .filter(c => c && c.trim() !== '')
                    .map(c => c.trim().toUpperCase());

                const partes = [];
                if (numFrota && numFrota !== placaCavalo) partes.push(numFrota);
                partes.push(placaCavalo);
                if (numRmt && numRmt !== placaCavalo && numRmt !== numFrota) partes.push(`GO/RMT: ${numRmt}`);
                if (categoriaSelecionada === 'TRITREM' && carretas.length > 0) {
                    partes.push(`Carretas: ${carretas.join(' / ')}`);
                }

                opcoes.push({
                    value: placaCavalo,
                    text: partes.join(' - ')
                });
            }
        });
    } else if (tipoRef === 'go') {
        labelPlaca.innerText = 'Selecione apenas o Implemento / GO';
        if (inputPlaca) inputPlaca.placeholder = 'Clique ou digite o GO ou carreta...';
        if(wrapperMotorista) wrapperMotorista.style.display = 'none';
        if(wrapperHodometro) wrapperHodometro.style.display = 'none';
        
        const osMotorista = document.getElementById('osMotorista');
        const buscaMotorista = document.getElementById('buscaOsMotorista');
        const osHodometro = document.getElementById('osHodometro');
        if (osMotorista) osMotorista.value = '';
        if (buscaMotorista) { buscaMotorista.value = ''; buscaMotorista.dataset.selectedText = ''; }
        if (osHodometro) osHodometro.value = '';
        
        const gosUnicos = [];
        frotasManutencao.forEach(f => {
            const catDb = (f.categoria || '').trim().toUpperCase();
            if (f.go && f.go.trim() !== '' && catDb === categoriaSelecionada) {
                if (!gosUnicos.find(item => item.go.trim().toUpperCase() === f.go.trim().toUpperCase())) {
                    gosUnicos.push(f);
                }
            }
        });

        gosUnicos.forEach(f => {
            let carretas = [f.carreta1, f.carreta2, f.carreta3].filter(c => c && c.trim() !== '').join(' / ');
            let textoExibicao = `${f.go.trim().toUpperCase()} ${carretas ? '(' + carretas + ')' : ''}`;
            opcoes.push({
                value: f.go.trim().toUpperCase(),
                text: textoExibicao
            });
        });
    }

    window._opcoesDropdownOS.osPlaca = opcoes;
    window.aoSelecionarPlacaOS();
};

window.carregarTiposOS = async function(categoriaSelecionada) {
    const selectTipo = document.getElementById('osTipo');
    if (!selectTipo) return;
    
    selectTipo.innerHTML = '<option value="">Carregando...</option>';
    
    try {
        let classificacoes = [];
        if (typeof db !== 'undefined' && typeof db.getClassificacoesOS === 'function') {
            classificacoes = await db.getClassificacoesOS();
        } else {
            console.warn("db.getClassificacoesOS não encontrado. Verifique o banco.");
        }
        
        let options = '<option value="">Selecione a Classificação do Serviço...</option>';
        
        const catSel = (categoriaSelecionada || '').trim().toUpperCase();
        
        classificacoes.forEach(c => {
            const catDb = (c.categoria_veiculo || 'TODAS').trim().toUpperCase();
            
            if (catDb === 'TODAS' || catDb === catSel) {
                let style = '';
                if (c.nome.toUpperCase().includes('SINISTRO')) {
                    style = 'background-color: #7f1d1d; color: white;';
                }
                options += `<option value="${c.nome}" style="${style}">${c.nome}</option>`;
            }
        });
        
        selectTipo.innerHTML = options;
        tratarCamposDinamicos(); 
    } catch (error) {
        console.error("Erro ao carregar tipos de O.S:", error);
        selectTipo.innerHTML = '<option value="">Erro ao carregar opções</option>';
    }
};

window.carregarSelectCavalosOS = async function() {
    if (typeof window.preencherSelectCategoriasOS === 'function') {
        window.preencherSelectCategoriasOS();
    }

    if (typeof window.mudarTipoReferenciaOS === 'function') {
        window.mudarTipoReferenciaOS();
    }
    
    const osCategoriaFrota = document.getElementById('osCategoriaFrota');
    if (osCategoriaFrota && typeof window.carregarTiposOS === 'function') {
        await window.carregarTiposOS(osCategoriaFrota.value);
    }
};

window.salvarNovaOS = async function() {
    if (window.isSavingOS) return;
    window.isSavingOS = true;

    const btnSalvar = document.querySelector('button[onclick="salvarNovaOS()"]');
    const textoOriginalBtn = btnSalvar ? btnSalvar.innerHTML : '';

    if (btnSalvar) {
        btnSalvar.disabled = true;
        btnSalvar.innerHTML = '<i class="fas fa-spinner fa-spin" style="font-size: 1.4rem;"></i> Salvando...';
    }

    const resetBtnState = () => {
        window.isSavingOS = false;
        if (btnSalvar) {
            btnSalvar.disabled = false;
            btnSalvar.innerHTML = textoOriginalBtn || '<i class="fas fa-paper-plane" style="font-size: 1.4rem;"></i> Salvar e Abrir Ordem de Serviço';
        }
    };

    const tipoRef = document.getElementById('osTipoReferencia').value;
    const placa = document.getElementById('osPlaca').value.trim().toUpperCase();
    let motorista = document.getElementById('osMotorista').value;
    const modoEntrada = document.getElementById('osModoEntrada').value;
    let data_abertura = document.getElementById('osDataAbertura').value;
    const hodometro = document.getElementById('osHodometro').value.trim();
    const prioridade = document.getElementById('osPrioridade').value;
    const tipo = document.getElementById('osTipo').value;
    const problema = document.getElementById('osProblema').value.trim();
    const observacoes = document.getElementById('osObservacoes').value.trim();

    if (!placa || !data_abertura || !tipo) {
        alert("Preencha ao menos a Placa (Cavalo ou GO), Data de Abertura e a Classificação (Tipo de Serviço).");
        resetBtnState();
        return;
    }

    const dataSelecionada = new Date(data_abertura);
    const agora = new Date();
    
    if (modoEntrada === 'imediata' && dataSelecionada > agora) {
        alert("Modo Entrada Imediata selecionado, mas a data/hora colocada está no futuro.");
        resetBtnState();
        return;
    }

    // Confirmação se já houver O.S. aberta para o mesmo veículo
    if (window._osAbertasPlacaAtual && window._osAbertasPlacaAtual.length > 0) {
        const nums = window._osAbertasPlacaAtual.map(o => '#' + (o.numero_os || o.id)).join(', ');
        const prosseguirDuplicada = confirm(`ATENÇÃO: O veículo ${placa} já possui O.S. em aberto (${nums}).\n\nDeseja realmente abrir uma NOVA Ordem de Serviço em vez de lançar como Serviço Extra?`);
        if (!prosseguirDuplicada) {
            resetBtnState();
            return;
        }
    }

    // Confirmação se o hodômetro digitado for menor que o último registrado
    if (hodometro && window._ultimoHodometroPlacaAtual) {
        const kmDigitado = Number(hodometro.replace(/[^0-9]/g, ''));
        if (kmDigitado > 0 && kmDigitado < window._ultimoHodometroPlacaAtual) {
            const prosseguirKm = confirm(`ATENÇÃO: O hodômetro informado (${kmDigitado.toLocaleString('pt-BR')} km) é MENOR que o último registrado para ${placa} (${window._ultimoHodometroPlacaAtual.toLocaleString('pt-BR')} km).\n\nDeseja salvar mesmo assim?`);
            if (!prosseguirKm) {
                resetBtnState();
                return;
            }
        }
    }

    let statusInicial = 'Aguardando Oficina';
    if (modoEntrada === 'agendada') statusInicial = 'Agendada';
    else if (tipo.toUpperCase().includes('SINISTRO')) statusInicial = 'Sinistrado';

    if (tipoRef === 'go' && !motorista) {
        motorista = 'N/A (APENAS GO)'; 
    }
    
    let localizacao_sos = '';
    if (tipo.startsWith('S.O.S')) {
        const coordsLink = document.getElementById('osLocalizacaoSOS').value.trim();
        const referencia = document.getElementById('osReferenciaSOS').value.trim();
        
        if (!coordsLink) {
            alert("Para chamados de S.O.S, é obrigatório clicar no mapa ou inserir a coordenada do veículo.");
            resetBtnState();
            return;
        }
        
        localizacao_sos = coordsLink;
        if (referencia) {
            localizacao_sos += ' | Ref: ' + referencia;
        }
    }

    let pacoteDadosOS = {
        placa: placa,
        data_abertura: data_abertura,
        prioridade: prioridade,
        tipo: tipo,
        status: statusInicial
    };

    // INTEGRAÇÃO: Busca o Nome Completo antes de salvar
    try {
        let nomeAbertura = 'Não Identificado';
        const sessaoSalva = localStorage.getItem('ccol_user_session');
        if (sessaoSalva) {
            const userObj = JSON.parse(sessaoSalva);
            if (userObj.username) {
                const { data: uData } = await window.supabaseClient.from('usuarios').select('nome_completo').eq('username', userObj.username).maybeSingle();
                if (uData && uData.nome_completo && uData.nome_completo.trim() !== '') {
                    nomeAbertura = uData.nome_completo;
                } else {
                    nomeAbertura = userObj.nome_completo || userObj.nome || userObj.username;
                }
            }
        }
        pacoteDadosOS.aberto_por = nomeAbertura;
    } catch (e) {
        console.warn("Não foi possível capturar o usuário logado automaticamente.", e);
    }

    // --- LÓGICA DE SEQUÊNCIA POR FILIAL BASEADA ESTRITAMENTE NA COLUNA numero_os ---
    let maxNum = 0;
    let listaParaNum = (typeof ordensServicoTodas !== 'undefined' && ordensServicoTodas.length > 0) ? ordensServicoTodas : ordensServico;
    if (typeof listaParaNum !== 'undefined' && listaParaNum && listaParaNum.length > 0) {
        listaParaNum.forEach(os => {
            let num = parseInt(os.numero_os);
            if (!isNaN(num) && num > maxNum) {
                maxNum = num;
            }
        });
    }
    const proximoNumeroOS = maxNum > 0 ? maxNum + 1 : 1;
    pacoteDadosOS.numero_os = proximoNumeroOS;
    // --- FIM DA LÓGICA ---

    if (motorista) pacoteDadosOS.motorista = motorista;
    if (observacoes) pacoteDadosOS.observacoes = observacoes;
    if (localizacao_sos) pacoteDadosOS.localizacao_sos = localizacao_sos;

    if (hodometro) {
        let apenasNumeros = hodometro.replace(/[^0-9]/g, '');
        if (apenasNumeros !== '') {
            pacoteDadosOS.hodometro = Number(apenasNumeros);
        }
    }

    let problemaFinal = problema;
    
    if (tipoRef === 'go') {
        const frotaObj = frotasManutencao.find(f => f.go && f.go.trim().toUpperCase() === placa);
        if (frotaObj) {
            let carretas = [frotaObj.carreta1, frotaObj.carreta2, frotaObj.carreta3].filter(c => c && c.trim() !== '').join(' / ');
            if (carretas) {
                problemaFinal = `[MANUTENÇÃO APENAS DO GO] Carretas atreladas: ${carretas}\n${problemaFinal}`;
            } else {
                problemaFinal = `[MANUTENÇÃO APENAS DO GO]\n${problemaFinal}`;
            }
        }
    }
    
    let pneuPosicao = '';
    let pneuServico = '';
    let pneuMotivo = '';
    
    if (tipo.toUpperCase().includes('BORRACHARIA')) {
        pneuPosicao = document.getElementById('osPneuPosicao') ? document.getElementById('osPneuPosicao').value.trim() : '';
        pneuServico = document.getElementById('osPneuServico') ? document.getElementById('osPneuServico').value : '';
        pneuMotivo = document.getElementById('osPneuMotivo') ? document.getElementById('osPneuMotivo').value.trim() : '';
        
        const textoPneu = `[PNEU] Posição: ${pneuPosicao || 'N/I'} | Serviço: ${pneuServico || 'N/I'} | Motivo: ${pneuMotivo || 'N/I'}`;
        problemaFinal = problemaFinal ? textoPneu + "\n" + problemaFinal : textoPneu;
    }

    if (localizacao_sos) {
        problemaFinal = '[LINK S.O.S MAPS: ' + localizacao_sos + ']\n' + problemaFinal;
    }

    if (problemaFinal) pacoteDadosOS.problema = problemaFinal;

    if (typeof window.injetarFilial === 'function') {
        pacoteDadosOS = window.injetarFilial(pacoteDadosOS);
    }

    try {
        const { error } = await supabaseClient.from('ordens_servico').insert([pacoteDadosOS]);
        if (error) {
            alert('Erro na gravação (400).\nDetalhes: ' + error.message);
            resetBtnState();
            return;
        }
        
        // Limpa campos do formulário após salvar
        if (document.getElementById('osProblema')) document.getElementById('osProblema').value = '';
        if (document.getElementById('osObservacoes')) document.getElementById('osObservacoes').value = '';
        if (document.getElementById('osHodometro')) document.getElementById('osHodometro').value = '';

        await carregarDadosOS();
        resetBtnState();

        // Ação imediata para S.O.S: vai direto ao Painel S.O.S e oferece envio imediato no WhatsApp
        if (tipo.startsWith('S.O.S')) {
            await alternarTelaOS('sos');
            const urlZap = window.montarUrlWhatsappSOS(pacoteDadosOS);

            if (typeof Swal !== 'undefined') {
                const resSwal = await Swal.fire({
                    icon: 'success',
                    title: `🚨 S.O.S #${proximoNumeroOS} Registrado!`,
                    html: `O chamado para a placa <strong>${placa}</strong> já está no Painel S.O.S.<br>Deseja disparar o alerta no WhatsApp agora?`,
                    showCancelButton: true,
                    confirmButtonColor: '#22c55e',
                    cancelButtonColor: '#334155',
                    confirmButtonText: '<i class="fab fa-whatsapp"></i> Enviar no WhatsApp agora',
                    cancelButtonText: 'Agora não',
                    background: '#1e293b',
                    color: '#f8fafc'
                });
                if (resSwal.isConfirmed) {
                    window.open(urlZap, '_blank');
                }
            } else {
                if (confirm(`S.O.S #${proximoNumeroOS} registrado com sucesso!\nDeseja enviar no WhatsApp agora?`)) {
                    window.open(urlZap, '_blank');
                }
            }
            return;
        }

        if (tipo.toUpperCase().includes('SINISTRO')) alternarTelaOS('sinistro');
        else if (modoEntrada === 'agendada') alternarTelaOS('historico');
        else alternarTelaOS('lista');
        
    } catch (error) {
        alert("Falha na conexão ao tentar salvar a Ordem de Serviço.");
        resetBtnState();
    }
};

window.excluirOS = async function(id) {
    if(confirm("Excluir esta O.S.?")) {
        const { error } = await supabaseClient.from('ordens_servico').update({ inativa: 1 }).eq('id', id);
        
        if(error) {
            alert("Erro ao inativar O.S: " + error.message);
            return;
        }

        await carregarDadosOS();
        if(typeof renderizarTabelaHistoricoOS === 'function') renderizarTabelaHistoricoOS();
        if(typeof renderizarTabelaOS === 'function') renderizarTabelaOS();
    }
};

window.aceitarOS = async function(id) {
    let nomeMecanico = 'Mecânico Não Identificado';
    try {
        const sessaoSalva = localStorage.getItem('ccol_user_session');
        if (sessaoSalva) {
            const userObj = JSON.parse(sessaoSalva);
            if (userObj.username) {
                const { data: uData } = await window.supabaseClient.from('usuarios').select('nome_completo').eq('username', userObj.username).maybeSingle();
                if (uData && uData.nome_completo && uData.nome_completo.trim() !== '') {
                    nomeMecanico = uData.nome_completo;
                } else {
                    nomeMecanico = userObj.nome_completo || userObj.nome || userObj.username;
                }
            }
        }
    } catch (e) {
        console.warn("Não foi possível capturar o usuário logado.", e);
    }

    if(confirm('Deseja iniciar o serviço e assumir esta O.S como: ' + nomeMecanico + '?')) {
        try {
            const { error } = await supabaseClient
                .from('ordens_servico')
                .update({ 
                    status: 'Em Manutenção',
                    mecanico: nomeMecanico
                })
                .eq('id', id); 

            if (error) throw error;

            await carregarDadosOS();
            if(typeof renderizarTabelaOS === 'function') renderizarTabelaOS();
            alert("O.S. aceita com sucesso! A TV será atualizada no próximo ciclo (15s).");
        } catch (error) {
            alert('Erro ao aceitar a O.S: ' + error.message);
        }
    }
};

window.abrirModalConclusaoOS = function(id) {
    osSelecionadaParaConclusao = id;
    const modal = document.getElementById('modalConclusaoOS');
    const inputHora = document.getElementById('horaConclusaoOS');
    const agora = new Date();
    const fusoAjuste = new Date(agora.getTime() - (agora.getTimezoneOffset() * 60000));
    if (inputHora) inputHora.value = fusoAjuste.toISOString().slice(0, 16);
    if (modal) modal.style.display = 'flex';
};

window.fecharModalConclusaoOS = function() {
    osSelecionadaParaConclusao = null;
    const modal = document.getElementById('modalConclusaoOS');
    if (modal) modal.style.display = 'none';
};

window.salvarConclusaoOS = async function() {
    if (!osSelecionadaParaConclusao) return;
    const inputHora = document.getElementById('horaConclusaoOS').value;
    
    if (!inputHora) {
        alert("Por favor, informe o horário de conclusão.");
        return;
    }

    let nomeConclusao = 'Não Identificado';
    try {
        const sessaoSalva = localStorage.getItem('ccol_user_session');
        if (sessaoSalva) {
            const userObj = JSON.parse(sessaoSalva);
            if (userObj.username) {
                const { data: uData } = await window.supabaseClient
                    .from('usuarios')
                    .select('nome_completo')
                    .eq('username', userObj.username)
                    .maybeSingle();
                if (uData && uData.nome_completo && uData.nome_completo.trim() !== '') {
                    nomeConclusao = uData.nome_completo;
                } else {
                    nomeConclusao = userObj.nome_completo || userObj.nome || userObj.username;
                }
            }
        }
    } catch (e) {
        console.warn("Não foi possível capturar o usuário logado na conclusão.", e);
    }

    try {
        const { error } = await supabaseClient
            .from('ordens_servico')
            .update({
                status: 'Concluída',
                data_conclusao: inputHora,
                usuario_conclusao: nomeConclusao
            })
            .eq('id', osSelecionadaParaConclusao);

        if (error) throw error;

        fecharModalConclusaoOS();
        await carregarDadosOS();
        
        if(typeof renderizarTabelaOS === 'function') renderizarTabelaOS();
        if(typeof renderizarTabelaSOS === 'function') renderizarTabelaSOS();
        if(typeof renderizarTabelaSinistro === 'function') renderizarTabelaSinistro();
        
        alert("Ordem de Serviço concluída com sucesso!");
    } catch (error) {
        alert("Erro ao concluir a O.S.");
    }
};

window.abrirModalServicoExtra = function(id) {
    osSelecionadaParaServicoExtra = id;
    const modal = document.getElementById('modalServicoExtra');
    const inputDesc = document.getElementById('extraServicoDescricao');
    const inputPrev = document.getElementById('extraServicoPrevisao');
    
    if (inputDesc) inputDesc.value = '';
    if (inputPrev) inputPrev.value = '';
    
    if (modal) modal.style.display = 'flex';
};

window.fecharModalServicoExtra = function() {
    osSelecionadaParaServicoExtra = null;
    const modal = document.getElementById('modalServicoExtra');
    if (modal) modal.style.display = 'none';
};

window.salvarServicoExtra = async function() {
    if (!osSelecionadaParaServicoExtra) return;
    
    const descricao = document.getElementById('extraServicoDescricao').value.trim();
    const previsao = document.getElementById('extraServicoPrevisao').value;

    if (!descricao && !previsao) {
        alert("Preencha ao menos a descrição do serviço extra ou a nova previsão.");
        return;
    }

    try {
        const osAtual = ordensServico.find(o => o.id === osSelecionadaParaServicoExtra);
        let novoProblema = osAtual.problema || '';
        
        if (descricao) {
            novoProblema += '\n[SERVIÇO EXTRA]: ' + descricao;
        }

        const updateData = { problema: novoProblema };
        if (previsao) {
            updateData.previsao_entrega = previsao;
        }

        const { error } = await supabaseClient
            .from('ordens_servico')
            .update(updateData)
            .eq('id', osSelecionadaParaServicoExtra);

        if (error) throw error;

        fecharModalServicoExtra();
        await carregarDadosOS();
        
        if(typeof renderizarTabelaOS === 'function') renderizarTabelaOS();
        if(typeof renderizarTabelaSinistro === 'function') renderizarTabelaSinistro();
        
        alert("Atualização salva com sucesso!");
    } catch (error) {
        alert("Erro ao salvar serviço extra.");
    }
};

window.carregarFiltrosSelectHistoricoOS = function() {
    const selectPlaca = document.getElementById('filtroHistPlaca');
    const selectMotorista = document.getElementById('filtroHistMotorista');
    const selectMesAno = document.getElementById('filtroHistMesAno');

    if (selectPlaca && typeof ordensServico !== 'undefined') {
        let optionsPlaca = '<option value="">Todas as Placas</option>';
        const placasUnicas = [...new Set(ordensServico.map(os => os.placa))].filter(Boolean).sort();
        placasUnicas.forEach(p => optionsPlaca += `<option value="${p}">${p}</option>`);
        selectPlaca.innerHTML = optionsPlaca;
    }

    if (selectMotorista && typeof ordensServico !== 'undefined') {
        let optionsMot = '<option value="">Todos os Motoristas</option>';
        const motUnicos = [...new Set(ordensServico.map(os => os.motorista))].filter(Boolean).sort();
        motUnicos.forEach(m => optionsMot += `<option value="${m}">${m}</option>`);
        selectMotorista.innerHTML = optionsMot;
    }

    if (selectMesAno && typeof ordensServico !== 'undefined') {
        let optionsMes = '<option value="">Todos os Meses</option>';
        const mesesUnicos = new Set();
        ordensServico.forEach(os => {
            if (os.data_abertura) {
                const d = new Date(os.data_abertura);
                if(!isNaN(d)) {
                    const mesAno = String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
                    mesesUnicos.add(mesAno);
                }
            }
        });
        [...mesesUnicos].sort((a,b) => {
            const [mA, yA] = a.split('/');
            const [mB, yB] = b.split('/');
            return yB - yA || mB - mA;
        }).forEach(ma => optionsMes += `<option value="${ma}">${ma}</option>`);
        selectMesAno.innerHTML = optionsMes;
    }
};

window.setFiltroMesAtualOS = function() {
    const agora = new Date();
    const primeiroDia = new Date(agora.getFullYear(), agora.getMonth(), 1);
    const ultimoDia = new Date(agora.getFullYear(), agora.getMonth() + 1, 0);

    const formatarData = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const inputInicio = document.getElementById('filtroHistDataInicio');
    const inputFim = document.getElementById('filtroHistDataFim');
    
    if (inputInicio) inputInicio.value = formatarData(primeiroDia);
    if (inputFim) inputFim.value = formatarData(ultimoDia);

    if (typeof renderizarTabelaHistoricoOS === 'function') {
        renderizarTabelaHistoricoOS();
    }
};

window.exportarHistoricoOSExcel = function() {
    const table = document.querySelector('#telaHistoricoOS .data-table-modern');
    if (!table) {
        alert("Nenhuma tabela encontrada para exportar.");
        return;
    }
    let csvContent = "\uFEFF";
    const rows = table.querySelectorAll('tr');
    for (let i = 0; i < rows.length; i++) {
        let row = [], cols = rows[i].querySelectorAll('td, th');
        for (let j = 0; j < cols.length - 1; j++) {
            row.push('"' + cols[j].innerText.replace(/"/g, '""') + '"');
        }
        csvContent += row.join(';') + "\n";
    }
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `Historico_OS_${new Date().getTime()}.csv`;
    link.click();
};

window.exportarHistoricoOSPDF = function() {
    const table = document.querySelector('#telaHistoricoOS .data-table-modern');
    if (!table) return;
    
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
        <html>
        <head>
            <title>Histórico de O.S.</title>
            <style>
                body { font-family: Arial, sans-serif; font-size: 12px; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #000; padding: 5px; text-align: left; }
                th { background-color: #f0f0f0; }
            </style>
        </head>
        <body>
            <h2>Histórico de Ordens de Serviço</h2>
            ${table.outerHTML}
            <script>
                window.onload = function() { window.print(); }
            </script>
        </body>
        </html>
    `);
    printWindow.document.close();
};