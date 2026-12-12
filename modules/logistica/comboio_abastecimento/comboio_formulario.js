// ==================== modules/logistica/comboio_abastecimento/comboio_formulario.js ====================

window._mapaComboio = null;
window._marcadorComboio = null;
window._camadaMapaAtual = 'osm';
window._layersComboio = {};

window.gerarInspectionIdComboio = function() {
    const agora = new Date();
    const ymd = `${agora.getFullYear()}${String(agora.getMonth() + 1).padStart(2, '0')}${String(agora.getDate()).padStart(2, '0')}`;
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `CMB-${ymd}-${rand}`;
};

window.popularSelectPessoasComboio = function(selectId, lista, placeholder, valorSelecionado = null) {
    const sel = document.getElementById(selectId);
    if (!sel) return;

    let html = `<option value="">${placeholder}</option>`;
    html += (lista || []).map(p => {
        const nomeSafe = p.nome.replace(/"/g, '&quot;');
        const sufixo = p.funcao ? ` (${p.funcao})` : '';
        return `<option value="${nomeSafe}">${p.nome}${sufixo}</option>`;
    }).join('');

    if (valorSelecionado && !(lista || []).some(p => p.nome === valorSelecionado)) {
        const valSafe = valorSelecionado.replace(/"/g, '&quot;');
        html += `<option value="${valSafe}">${valorSelecionado}</option>`;
    }

    sel.innerHTML = html;
    if (valorSelecionado) sel.value = valorSelecionado;
};

window.abrirModalComboio = async function(categoria = 'GRUA', registro = null) {
    const modal = document.getElementById('modalComboioForm');
    if (!modal) return;

    window.atualizarIndicadorOfflineComboio();

    if (!window.comboioState.frotasGrua.length && !window.comboioState.operadores.length) {
        await window.carregarListasAuxiliaresComboio();
    }

    document.getElementById('formAbastecimentoComboio').reset();
    document.getElementById('cmbEditId').value = registro ? registro.id : '';
    document.getElementById('hintUltimoRegistro').classList.add('hidden');
    document.getElementById('alertaAnomaliaForm').classList.add('hidden');

    const inspId = registro ? registro.inspection_id : window.gerarInspectionIdComboio();
    document.getElementById('cmbInspectionId').value = inspId;
    document.getElementById('comboioInspectionPreview').textContent = `ID: ${inspId}`;
    document.getElementById('modalComboioTitulo').textContent = registro ? 'Editar Abastecimento' : 'Novo Abastecimento';

    const dt = registro && registro.data_hora ? new Date(registro.data_hora) : new Date();
    const localIso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    document.getElementById('cmbDataHora').value = localIso;

    const comboistaPadrao = registro
        ? registro.comboista
        : (typeof currentUser !== 'undefined' && currentUser && currentUser.nome && window.comboioState.comboistas.some(c => c.nome === currentUser.nome) ? currentUser.nome : null);

    window.popularSelectPessoasComboio(
        'cmbComboista',
        window.comboioState.comboistas,
        '-- Selecione o Comboista --',
        comboistaPadrao
    );

    window.alternarCategoriaComboio(
        registro ? registro.categoria : categoria,
        registro ? registro.equipamento : null,
        registro ? registro.operador : null
    );

    if (registro) {
        document.getElementById('cmbHorimetroIni').value = registro.horimetro_inicial ?? '';
        document.getElementById('cmbHorimetroFim').value = registro.horimetro_final ?? '';
        document.getElementById('cmbHodometroIni').value = registro.hodometro_inicial ?? '';
        document.getElementById('cmbHodometroFim').value = registro.hodometro_final ?? '';
        document.getElementById('cmbLitros').value = registro.litros_abastecidos ?? '';
        document.getElementById('cmbLatitude').value = registro.latitude ?? '';
        document.getElementById('cmbLongitude').value = registro.longitude ?? '';
        document.getElementById('cmbLocalizacaoTexto').value = registro.localizacao_texto || '';
        window.recalcularMetricasComboio();
    }

    document.body.style.overflow = 'hidden';
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    setTimeout(() => {
        window.inicializarMapaComboio(registro?.latitude, registro?.longitude);
        if (!registro) window.capturarGPSComboio();
    }, 180);
};

window.editarAbastecimentoComboio = function(id) {
    const reg = window.comboioState.registros.find(r => r.id === id);
    if (reg) window.abrirModalComboio(reg.categoria, reg);
};

window.fecharModalComboio = function() {
    const modal = document.getElementById('modalComboioForm');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
    document.body.style.overflow = '';
};

window.alternarCategoriaComboio = function(cat, valorEquipamento = null, valorOperador = null) {
    document.getElementById('cmbCategoria').value = cat;
    const isGrua = cat === 'GRUA';

    const btnGrua = document.getElementById('btnTabGrua');
    const btnLeve = document.getElementById('btnTabFrotaLeve');

    btnGrua.className = isGrua
        ? 'py-3 md:py-2.5 rounded-lg font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer bg-emerald-600 text-white shadow'
        : 'py-3 md:py-2.5 rounded-lg font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer text-slate-400 hover:text-white';

    btnLeve.className = !isGrua
        ? 'py-3 md:py-2.5 rounded-lg font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer bg-blue-600 text-white shadow'
        : 'py-3 md:py-2.5 rounded-lg font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer text-slate-400 hover:text-white';

    document.getElementById('blocoHorimetro').classList.toggle('hidden', !isGrua);
    document.getElementById('boxKmRodado').classList.toggle('hidden', isGrua);
    document.getElementById('cmbHorimetroIni').required = isGrua;
    document.getElementById('cmbHorimetroFim').required = isGrua;

    document.getElementById('lblCmbEquipamento').textContent = isGrua ? 'Grua Ativa *' : 'Veículo Frota Leve Ativo *';
    document.getElementById('lblCmbHodoIni').textContent = isGrua ? 'Hodômetro Inicial (Bomba) *' : 'Km Inicial *';
    document.getElementById('lblCmbHodoFim').textContent = isGrua ? 'Hodômetro Final (Bomba) *' : 'Km Final *';
    document.getElementById('lblCmbConsumo').textContent = isGrua ? 'LTS / H MAQ (Auto)' : 'KM / L (Auto)';
    document.getElementById('lblCmbOperador').textContent = isGrua ? 'Operador *' : 'Motorista *';

    window.popularSelectPessoasComboio(
        'cmbOperador',
        isGrua ? window.comboioState.operadores : window.comboioState.todosColaboradores,
        isGrua ? '-- Selecione o Operador --' : '-- Selecione o Motorista --',
        valorOperador
    );

    const inpLitros = document.getElementById('cmbLitros');
    const lblLitros = document.getElementById('lblCmbLitros');
    const btnMenos = document.getElementById('btnLitrosMenos');
    const btnMais = document.getElementById('btnLitrosMais');

    if (isGrua) {
        inpLitros.readOnly = true;
        inpLitros.className = 'w-full px-3.5 py-3 md:py-2.5 rounded-xl bg-slate-950 border border-emerald-500/60 text-emerald-400 text-center font-extrabold text-lg md:text-base outline-none';
        lblLitros.textContent = 'Litros Abastecidos (Auto: Hodôm. Fim - Ini) *';
        btnMenos.classList.add('hidden');
        btnMais.classList.add('hidden');
    } else {
        inpLitros.readOnly = false;
        inpLitros.className = 'w-full px-3.5 py-3 md:py-2.5 rounded-xl bg-slate-800 border border-emerald-500/60 text-white text-center font-extrabold text-lg md:text-base focus:border-emerald-400 outline-none';
        lblLitros.textContent = 'Litros Abastecidos *';
        btnMenos.classList.remove('hidden');
        btnMais.classList.remove('hidden');
    }

    const selEquip = document.getElementById('cmbEquipamento');
    const lista = isGrua ? window.comboioState.frotasGrua : window.comboioState.frotasLeve;
    const placeholder = isGrua ? '-- Selecione a Grua Ativa --' : '-- Selecione o Veículo Ativo --';

    let optionsHtml = `<option value="">${placeholder}</option>`;
    optionsHtml += lista.map(item => {
        const valSafe = item.value.replace(/"/g, '&quot;');
        return `<option value="${valSafe}">${item.label}</option>`;
    }).join('');

    if (valorEquipamento && !lista.some(i => i.value === valorEquipamento)) {
        const valSafe = valorEquipamento.replace(/"/g, '&quot;');
        optionsHtml += `<option value="${valSafe}">${valorEquipamento} (Registro anterior)</option>`;
    }

    selEquip.innerHTML = optionsHtml;
    if (valorEquipamento) selEquip.value = valorEquipamento;

    document.getElementById('hintUltimoRegistro').classList.add('hidden');
    window.recalcularMetricasComboio();
};

window.buscarUltimoRegistroEquipamento = async function() {
    if (document.getElementById('cmbEditId').value) return;
    const equip = document.getElementById('cmbEquipamento').value.trim();
    const cat = document.getElementById('cmbCategoria').value;
    const hint = document.getElementById('hintUltimoRegistro');
    if (!equip) {
        hint.classList.add('hidden');
        return;
    }

    // Busca primeiro no cache local / estado carregado (funciona offline)
    let ult = (window.comboioState.registros || []).find(r => !r._offline && r.equipamento === equip && r.categoria === cat);

    const client = window.getComboioDB();
    if (client && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        try {
            const { data } = await client
                .from('logistica_abastecimentos_comboio')
                .select('horimetro_final, hodometro_final, data_hora')
                .eq('equipamento', equip)
                .eq('categoria', cat)
                .order('data_hora', { ascending: false })
                .limit(1);
            if (data && data.length > 0) ult = data[0];
        } catch (_) {}
    }

    if (ult) {
        if (cat === 'GRUA' && ult.horimetro_final !== null && ult.horimetro_final !== undefined) {
            document.getElementById('cmbHorimetroIni').value = ult.horimetro_final;
            hint.innerHTML = `<i class="fas fa-history mr-1"></i> Último horímetro: <strong>${ult.horimetro_final} h</strong> (preenchido)`;
            hint.classList.remove('hidden');
        } else if (cat === 'FROTA_LEVE' && ult.hodometro_final !== null && ult.hodometro_final !== undefined) {
            document.getElementById('cmbHodometroIni').value = ult.hodometro_final;
            hint.innerHTML = `<i class="fas fa-history mr-1"></i> Último Km: <strong>${ult.hodometro_final} km</strong> (preenchido)`;
            hint.classList.remove('hidden');
        } else {
            hint.classList.add('hidden');
        }
        window.recalcularMetricasComboio();
    } else {
        if (cat === 'GRUA') document.getElementById('cmbHorimetroIni').value = '';
        else document.getElementById('cmbHodometroIni').value = '';
        hint.innerHTML = `<i class="fas fa-info-circle mr-1"></i> Primeiro abastecimento deste equipamento.`;
        hint.classList.remove('hidden');
        window.recalcularMetricasComboio();
    }
};

window.ajustarLitrosComboio = function(delta) {
    const inp = document.getElementById('cmbLitros');
    if (inp.readOnly) return;
    const atual = parseFloat(inp.value) || 0;
    inp.value = Math.max(0, atual + delta).toFixed(2);
    window.recalcularMetricasComboio();
};

window.validarAnomaliasFormularioComboio = function() {
    const cat = document.getElementById('cmbCategoria').value;
    const hIni = parseFloat(document.getElementById('cmbHorimetroIni').value);
    const hFim = parseFloat(document.getElementById('cmbHorimetroFim').value);
    const hodoIni = parseFloat(document.getElementById('cmbHodometroIni').value);
    const hodoFim = parseFloat(document.getElementById('cmbHodometroFim').value);
    const litros = parseFloat(document.getElementById('cmbLitros').value);

    const box = document.getElementById('alertaAnomaliaForm');
    const ul = document.getElementById('listaErrosAnomaliaForm');

    const pronto = cat === 'GRUA'
        ? (!isNaN(hIni) && !isNaN(hFim) && !isNaN(hodoIni) && !isNaN(hodoFim))
        : (!isNaN(hodoIni) && !isNaN(hodoFim) && !isNaN(litros));

    if (!pronto) {
        if (box) box.classList.add('hidden');
        return [];
    }

    const horasTotal = (cat === 'GRUA') ? +(hFim - hIni).toFixed(2) : null;
    const kmRodado = (cat === 'FROTA_LEVE') ? +(hodoFim - hodoIni).toFixed(1) : null;

    const erros = window.analisarAnomaliaComboio({
        categoria: cat,
        horimetro_inicial: hIni,
        horimetro_final: hFim,
        horas_total: horasTotal,
        hodometro_inicial: hodoIni,
        hodometro_final: hodoFim,
        km_rodado: kmRodado,
        litros_abastecidos: litros,
        litros_por_hora: (horasTotal > 0 && litros > 0) ? (litros / horasTotal) : 0,
        km_por_litro: (kmRodado > 0 && litros > 0) ? (kmRodado / litros) : 0
    });

    if (box && ul) {
        if (erros.length > 0) {
            ul.innerHTML = erros.map(e => `<li>${e}</li>`).join('');
            box.classList.remove('hidden');
        } else {
            box.classList.add('hidden');
        }
    }
    return erros;
};

window.recalcularMetricasComboio = function() {
    const cat = document.getElementById('cmbCategoria').value;
    const preview = document.getElementById('cmbConsumoPreview');
    const hodoIni = parseFloat(document.getElementById('cmbHodometroIni').value);
    const hodoFim = parseFloat(document.getElementById('cmbHodometroFim').value);

    if (cat === 'GRUA') {
        const litrosCalc = (!isNaN(hodoIni) && !isNaN(hodoFim) && hodoFim >= hodoIni)
            ? +(hodoFim - hodoIni).toFixed(2)
            : 0;
        document.getElementById('cmbLitros').value = litrosCalc > 0 ? litrosCalc.toFixed(2) : '';

        const hIni = parseFloat(document.getElementById('cmbHorimetroIni').value);
        const hFim = parseFloat(document.getElementById('cmbHorimetroFim').value);
        const horas = (!isNaN(hIni) && !isNaN(hFim) && hFim >= hIni) ? +(hFim - hIni).toFixed(2) : 0;
        document.getElementById('cmbHorasTotal').value = horas || '';

        const ltsPorHora = (horas > 0 && litrosCalc > 0) ? (litrosCalc / horas) : 0;
        preview.value = `${ltsPorHora.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L/h`;
    } else {
        const litros = parseFloat(document.getElementById('cmbLitros').value) || 0;
        const kmRodado = (!isNaN(hodoIni) && !isNaN(hodoFim) && hodoFim >= hodoIni) ? +(hodoFim - hodoIni).toFixed(1) : 0;
        document.getElementById('cmbKmRodado').value = kmRodado || '';

        const kmPorLitro = (kmRodado > 0 && litros > 0) ? (kmRodado / litros) : 0;
        preview.value = `${kmPorLitro.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km/L`;
    }

    window.validarAnomaliasFormularioComboio();
};

window.inicializarMapaComboio = function(lat, lng) {
    if (typeof L === 'undefined') return;
    const container = document.getElementById('mapaComboioContainer');
    if (!container) return;

    const latPadrao = lat || -18.011707;
    const lngPadrao = lng || -39.862786;

    if (window._mapaComboio) {
        window._mapaComboio.remove();
        window._mapaComboio = null;
    }

    const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 });
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 });
    window._layersComboio = { osm, sat };
    window._camadaMapaAtual = 'osm';
    document.getElementById('lblTipoMapaComboio').textContent = 'Satélite';

    window._mapaComboio = L.map('mapaComboioContainer', { zoomControl: true, layers: [osm] }).setView([latPadrao, lngPadrao], 15);
    window._marcadorComboio = L.marker([latPadrao, lngPadrao], { draggable: true }).addTo(window._mapaComboio);

    const atualizarCoords = (la, ln) => {
        document.getElementById('cmbLatitude').value = la.toFixed(6);
        document.getElementById('cmbLongitude').value = ln.toFixed(6);
        document.getElementById('cmbLocalizacaoTexto').value = `${la.toFixed(6)}, ${ln.toFixed(6)}`;
    };

    window._marcadorComboio.on('dragend', (e) => {
        const pos = e.target.getLatLng();
        atualizarCoords(pos.lat, pos.lng);
    });

    window._mapaComboio.on('click', (e) => {
        window._marcadorComboio.setLatLng(e.latlng);
        atualizarCoords(e.latlng.lat, e.latlng.lng);
    });
};

window.alternarCamadaMapaComboio = function() {
    if (!window._mapaComboio) return;
    if (window._camadaMapaAtual === 'osm') {
        window._mapaComboio.removeLayer(window._layersComboio.osm);
        window._mapaComboio.addLayer(window._layersComboio.sat);
        window._camadaMapaAtual = 'sat';
        document.getElementById('lblTipoMapaComboio').textContent = 'Mapa';
    } else {
        window._mapaComboio.removeLayer(window._layersComboio.sat);
        window._mapaComboio.addLayer(window._layersComboio.osm);
        window._camadaMapaAtual = 'osm';
        document.getElementById('lblTipoMapaComboio').textContent = 'Satélite';
    }
};

window.capturarGPSComboio = function() {
    const btn = document.getElementById('btnCapturarGPS');
    if (!navigator.geolocation) {
        if (btn) btn.innerHTML = '<i class="fas fa-exclamation-circle mr-1"></i> Sem GPS';
        return;
    }

    if (btn) btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1"></i> Buscando...';

    navigator.geolocation.getCurrentPosition(
        (pos) => {
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            document.getElementById('cmbLatitude').value = lat.toFixed(6);
            document.getElementById('cmbLongitude').value = lng.toFixed(6);
            document.getElementById('cmbLocalizacaoTexto').value = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
            if (window._mapaComboio && window._marcadorComboio) {
                window._mapaComboio.setView([lat, lng], 16);
                window._marcadorComboio.setLatLng([lat, lng]);
            }
            if (btn) btn.innerHTML = '<i class="fas fa-check mr-1"></i> GPS OK';
        },
        (err) => {
            console.warn('[Comboio GPS] Não foi possível capturar localização:', err.message);
            if (btn) btn.innerHTML = '<i class="fas fa-crosshairs mr-1"></i> Tentar GPS';
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 }
    );
};

window.salvarAbastecimentoComboio = async function(event) {
    event.preventDefault();

    const editId = document.getElementById('cmbEditId').value;
    const cat = document.getElementById('cmbCategoria').value;
    const hIni = parseFloat(document.getElementById('cmbHorimetroIni').value);
    const hFim = parseFloat(document.getElementById('cmbHorimetroFim').value);
    const hodoIni = parseFloat(document.getElementById('cmbHodometroIni').value);
    const hodoFim = parseFloat(document.getElementById('cmbHodometroFim').value);

    const litros = cat === 'GRUA'
        ? ((!isNaN(hodoIni) && !isNaN(hodoFim)) ? +(hodoFim - hodoIni).toFixed(2) : 0)
        : (parseFloat(document.getElementById('cmbLitros').value) || 0);

    const horasTotal = (cat === 'GRUA' && !isNaN(hIni) && !isNaN(hFim)) ? +(hFim - hIni).toFixed(2) : null;
    const kmRodado = (cat === 'FROTA_LEVE' && !isNaN(hodoIni) && !isNaN(hodoFim)) ? +(hodoFim - hodoIni).toFixed(1) : null;

    // Bloqueio rigoroso contra dados fora da normalidade
    const errosAnomalia = window.analisarAnomaliaComboio({
        categoria: cat,
        horimetro_inicial: hIni,
        horimetro_final: hFim,
        horas_total: horasTotal,
        hodometro_inicial: hodoIni,
        hodometro_final: hodoFim,
        km_rodado: kmRodado,
        litros_abastecidos: litros,
        litros_por_hora: (horasTotal && horasTotal > 0) ? (litros / horasTotal) : 0,
        km_por_litro: (kmRodado > 0 && litros > 0) ? (kmRodado / litros) : 0
    });

    if (errosAnomalia.length > 0) {
        Swal.fire({
            icon: 'error',
            title: 'Abastecimento Bloqueado!',
            html: `<div style="text-align:left; font-size:0.9rem;">
                <p style="margin-bottom:8px;">Corrija os valores abaixo antes de registrar:</p>
                <ul style="list-style:disc; padding-left:18px; color:#fca5a5;">
                    ${errosAnomalia.map(e => `<li>${e}</li>`).join('')}
                </ul>
            </div>`,
            confirmButtonText: 'Corrigir Valores',
            confirmButtonColor: '#ef4444',
            background: '#1e293b',
            color: '#f8fafc'
        });
        return;
    }

    const payload = {
        inspection_id: document.getElementById('cmbInspectionId').value,
        filial_id: (typeof currentUser !== 'undefined' && currentUser && currentUser.filial_id && currentUser.filial_id !== 'CENTRAL') ? currentUser.filial_id : null,
        categoria: cat,
        equipamento: document.getElementById('cmbEquipamento').value.trim().toUpperCase(),
        data_hora: new Date(document.getElementById('cmbDataHora').value).toISOString(),
        horimetro_inicial: cat === 'GRUA' && !isNaN(hIni) ? hIni : null,
        horimetro_final: cat === 'GRUA' && !isNaN(hFim) ? hFim : null,
        horas_total: horasTotal,
        litros_por_hora: (horasTotal && horasTotal > 0) ? +(litros / horasTotal).toFixed(2) : null,
        hodometro_inicial: !isNaN(hodoIni) ? hodoIni : null,
        hodometro_final: !isNaN(hodoFim) ? hodoFim : null,
        km_rodado: kmRodado,
        km_por_litro: (kmRodado && litros > 0) ? +(kmRodado / litros).toFixed(2) : null,
        litros_abastecidos: litros,
        operador: document.getElementById('cmbOperador').value.trim(),
        comboista: document.getElementById('cmbComboista').value.trim(),
        latitude: parseFloat(document.getElementById('cmbLatitude').value) || null,
        longitude: parseFloat(document.getElementById('cmbLongitude').value) || null,
        localizacao_texto: document.getElementById('cmbLocalizacaoTexto').value.trim() || null,
        criado_por: (typeof currentUser !== 'undefined' && currentUser) ? (currentUser.username || currentUser.nome) : 'sistema',
        updated_at: new Date().toISOString()
    };

    const btn = document.getElementById('btnSalvarComboio');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';

    const semRede = (typeof navigator !== 'undefined' && navigator.onLine === false);
    const client = window.getComboioDB();

    try {
        if (semRede || !client) {
            window.enfileirarOfflineComboio(payload, editId);
            window.fecharModalComboio();
            await window.carregarAbastecimentosComboio();
            Swal.fire({
                icon: 'info',
                title: 'Salvo Offline no Celular!',
                text: 'Sem internet no momento. Será enviado automaticamente assim que o sinal voltar.',
                timer: 2500,
                showConfirmButton: false,
                background: '#1e293b',
                color: '#f8fafc'
            });
            return;
        }

        const res = editId
            ? await client.from('logistica_abastecimentos_comboio').update(payload).eq('id', editId)
            : await client.from('logistica_abastecimentos_comboio').insert([payload]);

        if (res.error) throw res.error;

        window.fecharModalComboio();
        await window.carregarAbastecimentosComboio();

        Swal.fire({
            icon: 'success',
            title: editId ? 'Abastecimento atualizado!' : 'Abastecimento lançado!',
            timer: 1800,
            showConfirmButton: false,
            background: '#1e293b',
            color: '#f8fafc'
        });
    } catch (err) {
        // Falha de rede durante o envio: salva na fila offline sem perder o lançamento
        window.enfileirarOfflineComboio(payload, editId);
        window.fecharModalComboio();
        await window.carregarAbastecimentosComboio();
        Swal.fire({
            icon: 'warning',
            title: 'Conexão Instável — Salvo Offline',
            text: 'Não foi possível alcançar o servidor agora. O lançamento ficou salvo no aparelho para sincronizar.',
            timer: 2600,
            showConfirmButton: false,
            background: '#1e293b',
            color: '#f8fafc'
        });
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-save"></i> Salvar Abastecimento';
    }
};