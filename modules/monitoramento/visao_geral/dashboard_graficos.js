// ==========================================
// modules/monitoramento/visao_geral/dashboard_graficos.js
// TABELA COMPARATIVA DE FRENTES E GRÁFICOS CHART.JS
// ==========================================

(function(D) {
    let chartCiclo = null;
    let chartTransp = null;

    const centerTextPlugin = {
        id: 'centerText',
        beforeDraw: function(chart) {
            if (chart.config.type !== 'doughnut') return;
            const ctx = chart.ctx;
            const chartArea = chart.chartArea;
            const centerX = (chartArea.left + chartArea.right) / 2;
            const centerY = (chartArea.top + chartArea.bottom) / 2;

            const total = chart.config.data.datasets[0].data.reduce((a, b) => a + b, 0);
            ctx.restore();
            ctx.font = "bold 28px 'Inter', sans-serif";
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#38bdf8';
            const text = total.toLocaleString('pt-PT');
            ctx.fillText(text, centerX - (ctx.measureText(text).width / 2), centerY - 8);

            ctx.font = "bold 11px 'Inter', sans-serif";
            ctx.fillStyle = '#94a3b8';
            const subText = 'VIAGENS';
            ctx.fillText(subText, centerX - (ctx.measureText(subText).width / 2), centerY + 16);
            ctx.save();
        }
    };

    D.destruirGraficosDashboard = function() {
        if (chartCiclo) { chartCiclo.destroy(); chartCiclo = null; }
        if (chartTransp) { chartTransp.destroy(); chartTransp = null; }
    };

    D.renderizarTabelaComparativo = function(dadosFiltrados) {
        const theadComp = document.getElementById('comparativoHead');
        const tbodyComp = document.getElementById('comparativoBody');
        if (!theadComp || !tbodyComp) return;

        // TABELA EXCLUSIVA FILIAL 6 (VERACEL - BA vs MG)
        if (D.isFilial6Ativa()) {
            const dadosBA = dadosFiltrados.filter(d => d.operacao === 'BA');
            const dadosMG = dadosFiltrados.filter(d => d.operacao === 'MG');
            const cenariosF6 = [
                { nome: 'OPERAÇÃO BA', style: { text: 'text-sky-400', bg: 'bg-sky-900/15' }, icon: 'fa-map-marked-alt', stats: D.calcStats(dadosBA) },
                { nome: 'OPERAÇÃO MG', style: { text: 'text-amber-400', bg: 'bg-amber-900/15' }, icon: 'fa-mountain', stats: D.calcStats(dadosMG) }
            ];
            const stGlobal = D.calcStats(dadosFiltrados);

            let thHtml = `<tr><th class="px-6 py-4 text-slate-300">Indicador de Performance (Veracel)</th>`;
            cenariosF6.forEach(c => {
                thHtml += `<th class="px-6 py-4 text-white ${c.style.bg} text-right whitespace-nowrap"><i class="fas ${c.icon} mr-1.5 ${c.style.text}"></i> ${c.nome}</th>`;
            });
            thHtml += `<th class="px-6 py-4 text-white bg-emerald-900/15 text-right"><i class="fas fa-globe mr-1.5 text-emerald-400"></i> Total (BA + MG)</th></tr>`;
            theadComp.innerHTML = thHtml;

            const rowHtml = (label, icon, renderCell, extraClass = '') => {
                let tr = `<tr class="hover:bg-slate-800/30 transition-colors ${extraClass}"><td class="px-6 py-4 font-bold text-white text-sm">${icon} ${label}</td>`;
                cenariosF6.forEach(c => { tr += `<td class="px-6 py-4 font-mono text-white text-[14px] font-bold text-right">${renderCell(c.stats, c.style.text)}</td>`; });
                tr += `<td class="px-6 py-4 font-mono text-white text-[14px] font-bold text-right">${renderCell(stGlobal, 'text-emerald-400')}</td></tr>`;
                return tr;
            };

            tbodyComp.innerHTML =
                rowHtml('Viagens Realizadas', '<i class="fas fa-route text-slate-400 w-5"></i>', (s, cor) => `<span class="${cor}">${s.viagens.toLocaleString('pt-PT')}</span>`) +
                rowHtml('Mix de Frota (Tri-trem / Bi-trem)', '<i class="fas fa-truck-moving text-sky-400 w-5"></i>', s => `<span class="text-sky-300">Tri: ${s.qtdTritrem}</span> <span class="text-slate-600 mx-1">|</span> <span class="text-amber-300">Bi: ${s.qtdBitrem}</span>`) +
                rowHtml('Volume Total (m³)', '<i class="fas fa-cubes text-cyan-400 w-5"></i>', s => `${s.volTotal.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} m³`) +
                rowHtml('Caixa de Carga Média (m³)', '<i class="fas fa-box-open text-indigo-400 w-5"></i>', s => `${s.medVol.toLocaleString('pt-PT', { maximumFractionDigits: 2 })} m³`) +
                rowHtml('PBTC Médio (t)', '<i class="fas fa-weight-hanging text-cyan-400 w-5"></i>', s => `${s.medPbtcTon.toLocaleString('pt-PT', { maximumFractionDigits: 2 })} t`, 'border-t border-slate-700/50') +
                rowHtml('Peso Líquido Total / Médio (t)', '<i class="fas fa-balance-scale text-emerald-400 w-5"></i>', s => `${s.pesoLiqTotalTon.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} t <span class="text-[11px] text-slate-400 font-normal">(${s.medPesoLiqTon.toLocaleString('pt-PT', { maximumFractionDigits: 2 })} t/vg)</span>`) +
                rowHtml('RPV Médio (kg/m³)', '<i class="fas fa-balance-scale-right text-purple-400 w-5"></i>', s => `${s.medRpv.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} kg/m³`) +
                rowHtml('Cavalos Ativos / Produtividade', '<i class="fas fa-truck text-amber-400 w-5"></i>', s => `${s.cavalosAtivos} <span class="text-[11px] text-slate-400 font-normal">(${s.viagensPorCavalo.toLocaleString('pt-PT', { maximumFractionDigits: 2 })} vg/cav)</span>`, 'border-t border-slate-700/50') +
                rowHtml('Distância Média (Total / Asfalto / Terra)', '<i class="fas fa-road text-slate-400 w-5"></i>', s => `
                    <span class="text-emerald-400">${s.medDistTotal.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km</span><br>
                    <span class="text-[11px] text-sky-300">Asf: ${s.medAsfalto.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    <span class="text-slate-600 mx-1">|</span>
                    <span class="text-[11px] text-amber-400">Ter: ${s.medTerra.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                `, 'border-t border-slate-700');
            return;
        }

        const colorVariants = [
            { text: 'text-indigo-400', bg: 'bg-indigo-900/10' },
            { text: 'text-amber-400', bg: 'bg-amber-900/10' },
            { text: 'text-rose-400', bg: 'bg-rose-900/10' },
            { text: 'text-cyan-400', bg: 'bg-cyan-900/10' },
            { text: 'text-purple-400', bg: 'bg-purple-900/10' }
        ];

        const { metasGlobaisObj, configGruasObj } = D.state;
        const transpPropriaConfig = (metasGlobaisObj && metasGlobaisObj.transp_propria)
            ? metasGlobaisObj.transp_propria.toUpperCase()
            : 'SERRANALOG';
        const filialId = window.currentUser ? parseInt(window.currentUser.filial_id, 10) : null;

        const isTransportadoraPropria = (d) => {
            if (filialId === 5 || filialId === 6) return true;
            const transp = String(d.transportadora || '').trim().toUpperCase();
            return transp.includes(transpPropriaConfig) || transp === transpPropriaConfig;
        };

        let cenarios = [];
        const codesInativas = [];
        const gruasAtivas = (configGruasObj || []).filter(item => item.ativo !== false);
        (configGruasObj || []).filter(item => item.ativo === false).forEach(item => {
            const codes = (item.codigos || '').split(',').map(c => c.trim().toUpperCase().replace(/\s+/g, '')).filter(Boolean);
            codesInativas.push(...codes);
        });

        if (gruasAtivas.length > 0) {
            const cenariosPropria = [];
            const cenariosOutros = [];
            const gruasSorted = [...gruasAtivas].sort((a, b) => (a.ordem || 'ZZZ').localeCompare(b.ordem || 'ZZZ'));

            gruasSorted.forEach((item, index) => {
                const nome = (item.frente || `Frente ${index + 1}`).toUpperCase().trim();
                const tipo = item.tipo_frente || 'Outros';
                const ordemDefinida = item.ordem ? item.ordem.toUpperCase() : `C${index + 1}`;
                const codes = (item.codigos || '').split(',').map(c => c.trim().toUpperCase().replace(/\s+/g, '')).filter(Boolean);
                const isPropria = (tipo === 'Propria' || tipo === 'Própria');

                const dadosCenario = dadosFiltrados.filter(d => {
                    if (!isTransportadoraPropria(d)) return false;
                    if (codes.length > 0) return D.checkLoaderDynamic(d, codes);
                    return String(d.frente || '').trim().toUpperCase() === nome || String(d.regional || '').trim().toUpperCase() === nome;
                });

                const obj = {
                    nome, tipo,
                    style: colorVariants[index % colorVariants.length],
                    icon: isPropria ? 'fa-star' : 'fa-leaf',
                    dados: dadosCenario,
                    stats: D.calcStats(dadosCenario),
                    ordemLabel: ordemDefinida
                };
                if (isPropria) cenariosPropria.push(obj);
                else cenariosOutros.push(obj);
            });

            const codesPropria = [];
            gruasAtivas.forEach(item => {
                if (item.tipo_frente === 'Propria' || item.tipo_frente === 'Própria') {
                    const codes = (item.codigos || '').split(',').map(c => c.trim().toUpperCase().replace(/\s+/g, '')).filter(Boolean);
                    codesPropria.push(...codes);
                }
            });

            const isASN = (d) => (codesPropria.length > 0 && D.checkLoaderDynamic(d, codesPropria)) || String(d.grua || '').trim().toUpperCase().startsWith('GSR');
            const dadosASN = dadosFiltrados.filter(d => !isTransportadoraPropria(d) && isASN(d));

            if (filialId !== 5 && filialId !== 6) {
                cenarios = [
                    ...cenariosPropria,
                    {
                        nome: 'TRANSP. ASN', tipo: 'ASN',
                        style: { text: 'text-purple-400', bg: 'bg-purple-900/10' },
                        icon: 'fa-truck-moving', dados: dadosASN, stats: D.calcStats(dadosASN), ordemLabel: 'ASN'
                    },
                    ...cenariosOutros
                ];
            } else {
                cenarios = [...cenariosPropria, ...cenariosOutros];
            }
        } else if (filialId === 5) {
            const regionaisUnicas = [...new Set(dadosFiltrados.map(d => String(d.regional || 'SEM REGIONAL').toUpperCase().trim()))].sort();
            regionaisUnicas.forEach((reg, index) => {
                const dadosCenario = dadosFiltrados.filter(d => String(d.regional || 'SEM REGIONAL').toUpperCase().trim() === reg);
                cenarios.push({
                    nome: reg, tipo: 'REGIONAL',
                    style: colorVariants[index % colorVariants.length],
                    icon: 'fa-map-marker-alt', dados: dadosCenario, stats: D.calcStats(dadosCenario), ordemLabel: `REG ${index + 1}`
                });
            });
        } else {
            const dadosASN = dadosFiltrados.filter(d => !isTransportadoraPropria(d) && String(d.grua || '').trim().toUpperCase().startsWith('GSR'));
            cenarios = [{
                nome: 'TRANSP. ASN', tipo: 'ASN',
                style: { text: 'text-purple-400', bg: 'bg-purple-900/10' },
                icon: 'fa-truck-moving', dados: dadosASN, stats: D.calcStats(dadosASN), ordemLabel: 'ASN'
            }];
        }

        let todasViagensValidas = [];
        cenarios.forEach(c => { todasViagensValidas = todasViagensValidas.concat(c.dados); });

        const setMapeadas = new Set(todasViagensValidas.map(d => d.id || d.movimento));
        const dadosNaoMapeados = dadosFiltrados.filter(d =>
            !setMapeadas.has(d.id || d.movimento) &&
            isTransportadoraPropria(d) &&
            !D.checkLoaderDynamic(d, codesInativas)
        );

        if (dadosNaoMapeados.length > 0 && (gruasAtivas.length > 0 || filialId !== 6)) {
            cenarios.push({
                nome: 'FRENTES NÃO MAPEADAS (Gruas sem cadastro)', tipo: 'SEM CADASTRO',
                style: { text: 'text-rose-400', bg: 'bg-rose-900/10' },
                icon: 'fa-exclamation-triangle', dados: dadosNaoMapeados, stats: D.calcStats(dadosNaoMapeados), ordemLabel: 'ALERTA'
            });
            todasViagensValidas = todasViagensValidas.concat(dadosNaoMapeados);
        }

        todasViagensValidas = [...new Set(todasViagensValidas)];
        const stGlobal = D.calcStats(todasViagensValidas);

        let thHtml = `<tr><th class="px-6 py-4 text-slate-300">Indicador de Performance</th>`;
        cenarios.forEach(c => {
            thHtml += `<th class="px-6 py-4 text-white ${c.style.bg} text-right whitespace-nowrap"><i class="fas ${c.icon} mr-1 ${c.style.text}"></i> ${c.ordemLabel}: ${c.nome}</th>`;
        });
        thHtml += `<th class="px-6 py-4 text-white bg-sky-900/10 text-right"><i class="fas fa-globe mr-1 text-sky-400"></i> Total (Geral)</th></tr>`;
        theadComp.innerHTML = thHtml;

        const buildRow = (labelHtml, cellFn, globalVal, trClass = '') => {
            let tr = `<tr class="hover:bg-slate-800/30 transition-colors ${trClass}">${labelHtml}`;
            cenarios.forEach(c => { tr += cellFn(c); });
            tr += globalVal + '</tr>';
            return tr;
        };

        tbodyComp.innerHTML =
            buildRow(
                `<td class="px-6 py-4 font-bold text-white text-sm"><i class="fas fa-route text-slate-400 w-5"></i> Viagens Realizadas</td>`,
                c => `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right ${c.style.text}">${c.dados.length}</td>`,
                `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${todasViagensValidas.length}</td>`
            ) +
            buildRow(
                `<td class="px-6 py-4 font-bold text-white text-sm"><i class="fas fa-box-open text-indigo-400 w-5"></i> Caixa de Carga Média</td>`,
                c => `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${c.stats.medVol.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} m³</td>`,
                `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${stGlobal.medVol.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} m³</td>`
            ) +
            buildRow(
                `<td class="px-6 py-4 font-bold text-white text-sm"><i class="fas fa-cubes text-cyan-400 w-5"></i> Volume Total</td>`,
                c => `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${c.stats.volTotal.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} m³</td>`,
                `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${stGlobal.volTotal.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} m³</td>`
            ) +
            buildRow(
                `<td class="px-6 py-4 font-bold text-white text-sm"><i class="fas fa-stopwatch text-blue-400 w-5"></i> Ciclo Médio Total</td>`,
                c => `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${D.formatarHorasMinutos(c.stats.medCiclo)}</td>`,
                `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${D.formatarHorasMinutos(stGlobal.medCiclo)}</td>`
            ) +
            buildRow(
                `<td class="px-6 py-4 font-bold text-slate-300 text-xs uppercase tracking-wider"><i class="fas fa-hourglass-half text-amber-500 w-5"></i> Espera Média no Campo</td>`,
                c => `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${D.formatarHorasMinutos(c.stats.medFilaCpo)}</td>`,
                `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${D.formatarHorasMinutos(stGlobal.medFilaCpo)}</td>`,
                'border-t border-slate-700/50'
            ) +
            buildRow(
                `<td class="px-6 py-4 font-bold text-slate-300 text-xs uppercase tracking-wider"><i class="fas fa-truck-loading text-emerald-500 w-5"></i> Tempo Médio Carregamento</td>`,
                c => `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${D.formatarHorasMinutos(c.stats.medCarreg)}</td>`,
                `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${D.formatarHorasMinutos(stGlobal.medCarreg)}</td>`
            ) +
            buildRow(
                `<td class="px-6 py-4 font-bold text-slate-300 text-xs uppercase tracking-wider"><i class="fas fa-industry text-rose-500 w-5"></i> Espera Média na Fábrica</td>`,
                c => `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${D.formatarHorasMinutos(c.stats.medFilaFab)}</td>`,
                `<td class="px-6 py-4 font-mono text-white text-[15px] font-bold text-right">${D.formatarHorasMinutos(stGlobal.medFilaFab)}</td>`
            ) +
            buildRow(
                `<td class="px-6 py-4 font-bold text-slate-300 text-xs uppercase tracking-wider"><i class="fas fa-road text-slate-400 w-5"></i> Dist. Média (Asfalto / Terra)</td>`,
                c => `<td class="px-6 py-4 font-mono text-white text-[13px] font-bold text-right"><span class="text-sky-300">Asf: ${c.stats.medAsfalto.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span><br><span class="text-amber-400">Ter: ${c.stats.medTerra.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></td>`,
                `<td class="px-6 py-4 font-mono text-white text-[13px] font-bold text-right"><span class="text-sky-300">Asf: ${stGlobal.medAsfalto.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span><br><span class="text-amber-400">Ter: ${stGlobal.medTerra.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></td>`,
                'border-t border-slate-700'
            );
    };

    D.renderizarGraficosDashboard = function(cardsData, filteredData) {
        D.destruirGraficosDashboard();
        const ctxCiclo = document.getElementById('cicloChart');
        const ctxTransp = document.getElementById('transportadorasChart');

        if (D.isFilial6Ativa()) {
            const gruposF6 = [
                { label: 'BA - Tri-trem', data: cardsData.filter(d => d.operacao === 'BA' && d.tipo_conjunto_norm === 'TRI-TREM') },
                { label: 'MG - Tri-trem', data: cardsData.filter(d => d.operacao === 'MG' && d.tipo_conjunto_norm === 'TRI-TREM') },
                { label: 'MG - Bi-trem', data: cardsData.filter(d => d.operacao === 'MG' && d.tipo_conjunto_norm === 'BI-TREM') }
            ];
            if (ctxCiclo) {
                chartCiclo = new Chart(ctxCiclo.getContext('2d'), {
                    type: 'bar',
                    data: {
                        labels: gruposF6.map(g => g.label),
                        datasets: [{
                            label: 'Volume (m³)',
                            data: gruposF6.map(g => Number(g.data.reduce((s, d) => s + (d.volumeReal || 0), 0).toFixed(1))),
                            backgroundColor: ['#0ea5e9', '#f59e0b', '#10b981'],
                            borderRadius: 6,
                            barPercentage: 0.55
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: true,
                        layout: { padding: { top: 30 } },
                        plugins: {
                            legend: { display: false },
                            datalabels: {
                                color: '#f8fafc', anchor: 'end', align: 'top',
                                font: { weight: 'bold', size: 11 },
                                formatter: v => v > 0 ? v.toLocaleString('pt-PT', { maximumFractionDigits: 1 }) + ' m³' : '0'
                            }
                        },
                        scales: { y: { beginAtZero: true }, x: { ticks: { font: { size: 11 } } } }
                    }
                });
            }

            if (ctxTransp) {
                const qtdBA = cardsData.filter(d => d.operacao === 'BA').length;
                const qtdMG = cardsData.filter(d => d.operacao === 'MG').length;
                chartTransp = new Chart(ctxTransp.getContext('2d'), {
                    type: 'doughnut',
                    data: {
                        labels: ['OPERAÇÃO BA', 'OPERAÇÃO MG'],
                        datasets: [{ data: [qtdBA, qtdMG], backgroundColor: ['#0ea5e9', '#f59e0b'], borderWidth: 2, borderColor: '#1e293b' }]
                    },
                    plugins: [centerTextPlugin],
                    options: {
                        responsive: true, maintainAspectRatio: true, cutout: '70%', layout: { padding: 20 },
                        plugins: {
                            legend: { position: 'right', labels: { font: { size: 12, family: "'Inter', sans-serif" } } },
                            datalabels: { color: '#f8fafc', anchor: 'end', align: 'end', offset: 4, font: { weight: 'bold', size: 12 } }
                        }
                    }
                });
            }
            return;
        }

        const transpCount = new Map();
        const transpCicloSum = new Map();
        const transpCicloCount = new Map();

        filteredData.forEach(d => {
            const nome = d.transportadora || 'Outras';
            transpCount.set(nome, (transpCount.get(nome) || 0) + 1);
            if (d.cicloHoras !== null && d.cicloHoras > 0) {
                transpCicloSum.set(nome, (transpCicloSum.get(nome) || 0) + d.cicloHoras);
                transpCicloCount.set(nome, (transpCicloCount.get(nome) || 0) + 1);
            }
        });

        const topParaBarras = Array.from(transpCount.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10);
        const labelsBarras = topParaBarras.map(t => t[0].length > 18 ? t[0].substring(0, 16) + '...' : t[0]);
        const cicloMedioPorTransp = topParaBarras.map(([nome]) => {
            const count = transpCicloCount.get(nome) || 0;
            return count > 0 ? parseFloat((transpCicloSum.get(nome) / count).toFixed(1)) : 0;
        });

        const topParaDonut = Array.from(transpCount.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
        const labelsDonut = topParaDonut.map(t => t[0].length > 18 ? t[0].substring(0, 16) + '...' : t[0]);
        const valoresDonut = topParaDonut.map(t => t[1]);

        if (ctxCiclo) {
            const ctxC = ctxCiclo.getContext('2d');
            const gradientBar = ctxC.createLinearGradient(0, 0, 0, 400);
            gradientBar.addColorStop(0, '#38bdf8');
            gradientBar.addColorStop(1, '#0284c7');

            chartCiclo = new Chart(ctxC, {
                type: 'bar',
                data: { labels: labelsBarras, datasets: [{ label: 'Ciclo (h)', data: cicloMedioPorTransp, backgroundColor: gradientBar, borderRadius: 6, barPercentage: 0.6 }] },
                options: {
                    responsive: true, maintainAspectRatio: true, layout: { padding: { top: 30 } },
                    plugins: {
                        legend: { display: false },
                        datalabels: { color: '#bae6fd', anchor: 'end', align: 'top', font: { weight: 'bold', size: 11 }, formatter: v => v > 0 ? D.formatarHorasMinutos(v) : '-' }
                    },
                    scales: { y: { beginAtZero: true }, x: { ticks: { font: { size: 10 } } } }
                }
            });
        }

        if (ctxTransp) {
            chartTransp = new Chart(ctxTransp.getContext('2d'), {
                type: 'doughnut',
                data: { labels: labelsDonut, datasets: [{ data: valoresDonut, backgroundColor: ['#0ea5e9', '#06b6d4', '#6366f1', '#8b5cf6', '#3b82f6'], borderWidth: 2, borderColor: '#1e293b' }] },
                plugins: [centerTextPlugin],
                options: {
                    responsive: true, maintainAspectRatio: true, cutout: '70%', layout: { padding: 20 },
                    plugins: {
                        legend: { position: 'right', labels: { font: { size: 11, family: "'Inter', sans-serif" } } },
                        datalabels: { color: '#f8fafc', anchor: 'end', align: 'end', offset: 4, font: { weight: 'bold', size: 12 } }
                    }
                }
            });
        }
    };
})(window.DashAnalitico);