// ==================== modules/rh/advertencias/advertencias_matriz.js ====================

import {
    advState,
    escapeHtml,
    getBadgeNatureza,
    salvarItemMatrizDB,
    excluirItemMatrizDB
} from './advertencias_core.js?v=4.0.0';
import { obterNiveisAdv } from './advertencias_workflow.js?v=4.0.0';

export function renderizarTabelaMatrizRH() {
    const tbody = document.getElementById('rhMatrizTbody');
    const rodape = document.getElementById('rhMatrizResumoRodape');
    if (!tbody) return;

    const busca = (document.getElementById('rhMatrizBusca')?.value || '').trim().toLowerCase();
    const natFiltro = document.getElementById('rhMatrizFiltroNatureza')?.value || '';

    const lista = (advState.matriz || []).filter(m => {
        if (busca) {
            const hay = `${m.codigo || ''} ${m.descricao || ''} ${m.natureza || ''} ${m.subnivel || ''}`.toLowerCase();
            if (!hay.includes(busca)) return false;
        }
        if (natFiltro) {
            if (natFiltro.includes('|')) {
                const [n, sub] = natFiltro.split('|');
                if (m.natureza !== n || m.subnivel !== sub) return false;
            } else if (m.natureza !== natFiltro) {
                return false;
            }
        }
        return true;
    });

    if (rodape) rodape.textContent = `Exibindo ${lista.length} de ${advState.matriz.length} desvios cadastrados na Matriz Serranalog.`;

    if (lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="p-8 text-center text-slate-400">Nenhum desvio encontrado na Matriz para os filtros selecionados.</td></tr>';
        return;
    }

    const celNivel = (val, cls) => val
        ? `<span class="inline-block px-2 py-0.5 rounded font-extrabold text-[11px] ${cls}">${escapeHtml(val)}</span>`
        : '<span class="text-slate-700">-</span>';

    tbody.innerHTML = lista.map(m => `
        <tr class="hover:bg-slate-800/40 transition">
            <td class="px-3 py-2.5 whitespace-nowrap">${getBadgeNatureza(m.natureza, m.subnivel)}</td>
            <td class="px-3 py-2.5 font-mono font-bold text-white whitespace-nowrap">${escapeHtml(m.codigo)}</td>
            <td class="px-3 py-2.5 text-slate-200">${escapeHtml(m.descricao)}</td>
            <td class="px-2 py-2.5 text-center">${celNivel(m.nivel_1_orientacao, 'bg-sky-500/20 text-sky-300 border border-sky-500/30')}</td>
            <td class="px-2 py-2.5 text-center">${celNivel(m.nivel_2_adv_1, 'bg-amber-500/20 text-amber-300 border border-amber-500/30')}</td>
            <td class="px-2 py-2.5 text-center">${celNivel(m.nivel_3_adv_2, 'bg-yellow-500/20 text-yellow-200 border border-yellow-500/30')}</td>
            <td class="px-2 py-2.5 text-center">${celNivel(m.nivel_4_suspensao, 'bg-orange-500/20 text-orange-300 border border-orange-500/30')}</td>
            <td class="px-2 py-2.5 text-center">${celNivel(m.nivel_5_rescisao, 'bg-red-600/25 text-red-300 border border-red-500/40')}</td>
            <td class="px-3 py-2.5 text-right space-x-1 whitespace-nowrap">
                ${obterNiveisAdv().editar ? `<button onclick="abrirModalItemMatrizRH(${m.id})" class="px-2 py-1 bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 rounded text-xs" title="Editar desvio"><i class="fas fa-edit"></i></button>` : ''}
                ${obterNiveisAdv().excluir ? `<button onclick="excluirItemMatrizRH(${m.id})" class="px-2 py-1 bg-red-600/20 hover:bg-red-600/40 text-red-300 rounded text-xs" title="Excluir desvio"><i class="fas fa-trash"></i></button>` : ''}
            </td>
        </tr>
    `).join('');
}

export function aoMudarNaturezaItemMatrizRH() {
    const nat = document.getElementById('rhMatrizItemNatureza')?.value || 'Leve';
    const sub = document.getElementById('rhMatrizItemSubnivel')?.value || '';

    const setVals = (v1, v2, v3, v4, v5) => {
        document.getElementById('rhMatrizN1').value = v1;
        document.getElementById('rhMatrizN2').value = v2;
        document.getElementById('rhMatrizN3').value = v3;
        document.getElementById('rhMatrizN4').value = v4;
        document.getElementById('rhMatrizN5').value = v5;
    };

    if (nat === 'Leve') setVals('1ª', '2ª', '3ª', '4ª', '5ª');
    else if (nat === 'Média') setVals('', '1ª', '2ª', '3ª', '4ª');
    else if (nat === 'Grave') setVals('', '', '1ª', '2ª', '3ª');
    else if (nat === 'Gravíssima' && sub === 'Nível 1') setVals('', '', '', '1ª', '2ª');
    else if (nat === 'Gravíssima') setVals('', '', '', '', '1ª');
}

export function abrirModalItemMatrizRH(id = null) {
    const form = document.getElementById('formItemMatrizRH');
    if (form) form.reset();
    document.getElementById('rhMatrizItemId').value = '';

    const titulo = document.getElementById('rhMatrizModalTitulo');

    if (id) {
        const m = advState.matriz.find(x => String(x.id) === String(id));
        if (m) {
            if (titulo) titulo.innerHTML = `<i class="fas fa-edit text-blue-400"></i> Editar Desvio ${escapeHtml(m.codigo)}`;
            document.getElementById('rhMatrizItemId').value = m.id;
            document.getElementById('rhMatrizItemCodigo').value = m.codigo || '';
            document.getElementById('rhMatrizItemNatureza').value = m.natureza || 'Leve';
            document.getElementById('rhMatrizItemSubnivel').value = m.subnivel || '';
            document.getElementById('rhMatrizItemDescricao').value = m.descricao || '';
            document.getElementById('rhMatrizN1').value = m.nivel_1_orientacao || '';
            document.getElementById('rhMatrizN2').value = m.nivel_2_adv_1 || '';
            document.getElementById('rhMatrizN3').value = m.nivel_3_adv_2 || '';
            document.getElementById('rhMatrizN4').value = m.nivel_4_suspensao || '';
            document.getElementById('rhMatrizN5').value = m.nivel_5_rescisao || '';
        }
    } else {
        if (titulo) titulo.innerHTML = '<i class="fas fa-balance-scale text-emerald-400"></i> Novo Desvio na Matriz';
        aoMudarNaturezaItemMatrizRH();
    }

    const modal = document.getElementById('modalItemMatrizRH');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

export function fecharModalItemMatrizRH() {
    const modal = document.getElementById('modalItemMatrizRH');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

export async function salvarItemMatrizRH(event) {
    event.preventDefault();

    const id = document.getElementById('rhMatrizItemId').value;
    const payload = {
        codigo: (document.getElementById('rhMatrizItemCodigo').value || '').trim().toUpperCase(),
        natureza: document.getElementById('rhMatrizItemNatureza').value,
        subnivel: document.getElementById('rhMatrizItemSubnivel').value || null,
        descricao: (document.getElementById('rhMatrizItemDescricao').value || '').trim(),
        nivel_1_orientacao: (document.getElementById('rhMatrizN1').value || '').trim() || null,
        nivel_2_adv_1: (document.getElementById('rhMatrizN2').value || '').trim() || null,
        nivel_3_adv_2: (document.getElementById('rhMatrizN3').value || '').trim() || null,
        nivel_4_suspensao: (document.getElementById('rhMatrizN4').value || '').trim() || null,
        nivel_5_rescisao: (document.getElementById('rhMatrizN5').value || '').trim() || null,
        updated_at: new Date().toISOString()
    };

    try {
        await salvarItemMatrizDB(id, payload);
        fecharModalItemMatrizRH();
        await window.carregarAdvertenciasRH?.();
        if (typeof Swal !== 'undefined') Swal.fire('Salvo!', 'Item da Matriz de Consequências salvo com sucesso.', 'success');
    } catch (err) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', 'Erro ao salvar item da matriz: ' + err.message, 'error');
    }
}

export async function excluirItemMatrizRH(id) {
    const confirmar = typeof Swal !== 'undefined'
        ? (await Swal.fire({
            title: 'Remover desvio da Matriz?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Sim, remover',
            cancelButtonText: 'Cancelar'
        })).isConfirmed
        : confirm('Deseja remover este desvio da Matriz?');

    if (!confirmar) return;

    try {
        await excluirItemMatrizDB(id);
        await window.carregarAdvertenciasRH?.();
    } catch (err) {
        if (typeof Swal !== 'undefined') Swal.fire('Erro', err.message, 'error');
    }
}