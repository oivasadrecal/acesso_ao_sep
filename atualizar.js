// Lógica do formulário de autoatendimento do colaborador (atualizar.html)
// Permite buscar pela matrícula, conferir o nome e atualizar as 5 datas direto no Firebase Firestore.

(function initSelfUpdatePage() {
    let activeRecord = null;

    function normalizeDateInput(dateStr) {
        if (!dateStr) return "";
        const s = String(dateStr).trim();
        if (!s || s === "---") return "";
        if (s.includes("/")) {
            const parts = s.split("/");
            if (parts.length === 3) {
                let [d, m, y] = parts;
                if (y.length === 2) y = "20" + y;
                return `${y.padStart(4, "0")}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
            }
        }
        return s;
    }

    function formatDateDisplay(dateStr) {
        const norm = normalizeDateInput(dateStr);
        if (!norm) return "Não informado";
        const parts = norm.split("-");
        if (parts.length === 3) {
            return `${parts[2]}/${parts[1]}/${parts[0]}`;
        }
        return norm;
    }

    function normalizeSimNao(val, fallback = "NÃO") {
        const s = String(val || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
        if (s === "SIM" || s === "S") return "SIM";
        if (s === "NAO" || s === "N" || s === "---") return "NÃO";
        return fallback;
    }

    function getDaysUntilExpiration(dateStr) {
        const norm = normalizeDateInput(dateStr);
        if (!norm) return null;
        const parts = norm.split("-");
        if (parts.length !== 3) return null;
        const year = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10) - 1;
        const day = parseInt(parts[2], 10);
        if (isNaN(year) || isNaN(month) || isNaN(day)) return null;

        const valDate = new Date(year, month, day);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        valDate.setHours(0, 0, 0, 0);
        return Math.ceil((valDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    }

    function setBadgeStatus(state, text) {
        const badge = document.getElementById("firebase-status-badge");
        if (!badge) return;
        badge.textContent = text;
        badge.className = `firebase-status-badge status-${state}`;
    }

    function setLookupFeedback(type, text) {
        const box = document.getElementById("upd-lookup-feedback");
        if (!box) return;
        if (!text) {
            box.className = "lookup-feedback";
            box.textContent = "";
            return;
        }
        box.className = `lookup-feedback ${type}`;
        box.textContent = text;
    }

    function updateFieldPill(pillId, dateVal) {
        const pill = document.getElementById(pillId);
        if (!pill) return;
        const days = getDaysUntilExpiration(dateVal);
        if (days === null) {
            pill.style.display = "none";
            return;
        }
        pill.style.display = "inline-block";
        if (days < 0) {
            pill.className = "field-exp-pill expired";
            pill.textContent = `Vencido há ${Math.abs(days)} dia(s)`;
        } else if (days === 0) {
            pill.className = "field-exp-pill expired";
            pill.textContent = "Vence hoje";
        } else if (days <= 30) {
            pill.className = "field-exp-pill warning";
            pill.textContent = `Vence em ${days} dia(s)`;
        } else {
            pill.className = "field-exp-pill ok";
            pill.textContent = "Em dia";
        }
    }

    function refreshAllPills() {
        updateFieldPill("pill-nr10", document.getElementById("upd-nr10").value);
        updateFieldPill("pill-nr33", document.getElementById("upd-nr33").value);
        updateFieldPill("pill-nr35", document.getElementById("upd-nr35").value);
        updateFieldPill("pill-ave", document.getElementById("upd-ave").value);
        updateFieldPill("pill-toxicologico", document.getElementById("upd-toxicologico").value);
    }

    async function findCollaboratorByMatricula(matricula) {
        const cleanMatr = String(matricula || "").trim();
        if (!cleanMatr) return null;

        // 1. Buscar direto no Firebase Firestore (fonte principal em tempo real)
        if (window.FirebaseSEP && window.FirebaseSEP.isReady && window.FirebaseSEP.db) {
            const db = window.FirebaseSEP.db;
            const col = window.FirebaseSEP.COLLECTION;
            const docId = window.FirebaseSEP.getDocId(cleanMatr);

            const directDoc = await db.collection(col).doc(docId).get();
            if (directDoc.exists) {
                return directDoc.data();
            }

            // Fallback: consulta por campo matricula caso o docId difira
            const querySnap = await db.collection(col).where("matricula", "==", cleanMatr).limit(1).get();
            if (!querySnap.empty) {
                return querySnap.docs[0].data();
            }
        }

        // 2. Fallback: cache local (caso esteja no mesmo aparelho offline)
        try {
            const saved = localStorage.getItem("sep_excel_history_data");
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed)) {
                    const found = parsed.find(item => String(item.matricula || "").trim() === cleanMatr);
                    if (found) return found;
                }
            }
        } catch (e) {
            console.warn("Aviso ao ler cache local:", e);
        }

        return null;
    }

    function openFormForRecord(record) {
        activeRecord = record;

        const nr33Aut = normalizeSimNao(record.nr33Autorizacao, record.nr33Validade ? "SIM" : "NÃO");
        const nr33Val = nr33Aut === "SIM" ? normalizeDateInput(record.nr33Validade) : "";

        document.getElementById("upd-nome-display").textContent = record.nome || "---";
        document.getElementById("upd-matr-display").textContent = record.matricula || "---";
        document.getElementById("upd-funcao-display").textContent = record.funcao || "Colaborador";

        document.getElementById("upd-nr10").value = normalizeDateInput(record.validadeCartao);
        document.getElementById("upd-nr33").value = nr33Val;
        document.getElementById("upd-nr35").value = normalizeDateInput(record.nr35Validade);
        document.getElementById("upd-ave").value = normalizeDateInput(record.aveValidade);
        document.getElementById("upd-toxicologico").value = normalizeDateInput(record.toxicologicoValidade);

        refreshAllPills();

        document.getElementById("step-lookup").style.display = "none";
        document.getElementById("step-success").style.display = "none";
        document.getElementById("step-form").style.display = "block";
    }

    function resetToLookup() {
        activeRecord = null;
        document.getElementById("step-form").style.display = "none";
        document.getElementById("step-success").style.display = "none";
        document.getElementById("step-lookup").style.display = "block";
        setLookupFeedback("", "");
        const inputMatr = document.getElementById("upd-matricula");
        if (inputMatr) {
            inputMatr.value = "";
            inputMatr.focus();
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        const inputMatr = document.getElementById("upd-matricula");
        const btnBuscar = document.getElementById("btn-upd-buscar");
        const btnTrocar = document.getElementById("btn-trocar-matr");
        const btnClearNr33 = document.getElementById("btn-clear-nr33");
        const btnClearToxicologico = document.getElementById("btn-clear-toxicologico");
        const formUpdate = document.getElementById("form-self-update");
        const btnSalvar = document.getElementById("btn-upd-salvar");
        const btnNova = document.getElementById("btn-nova-atualizacao");

        if (window.FirebaseSEP && window.FirebaseSEP.isReady) {
            setBadgeStatus("online", "☁️ Firebase Online");
        } else {
            setBadgeStatus("offline", "⚠️ Modo Offline");
        }

        const handleSearch = async () => {
            const matr = String(inputMatr.value || "").trim();
            if (!matr) {
                setLookupFeedback("error", "Por favor, digite sua matrícula.");
                inputMatr.focus();
                return;
            }

            btnBuscar.disabled = true;
            btnBuscar.textContent = "⏳ Buscando...";
            setLookupFeedback("info", "Consultando sua matrícula no sistema...");

            try {
                const record = await findCollaboratorByMatricula(matr);
                if (!record) {
                    setLookupFeedback("error", `Matrícula "${matr}" não encontrada. Verifique se digitou corretamente ou procure a gestão.`);
                } else {
                    setLookupFeedback("", "");
                    openFormForRecord(record);
                }
            } catch (err) {
                console.error("Erro ao consultar matrícula:", err);
                setLookupFeedback("error", "Não foi possível consultar o banco de dados agora. Verifique sua conexão com a internet.");
            } finally {
                btnBuscar.disabled = false;
                btnBuscar.textContent = "🔍 Buscar";
            }
        };

        btnBuscar.addEventListener("click", handleSearch);
        inputMatr.addEventListener("keypress", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                handleSearch();
            }
        });

        btnTrocar.addEventListener("click", resetToLookup);
        btnNova.addEventListener("click", resetToLookup);

        btnClearNr33.addEventListener("click", () => {
            document.getElementById("upd-nr33").value = "";
            refreshAllPills();
        });

        if (btnClearToxicologico) {
            btnClearToxicologico.addEventListener("click", () => {
                document.getElementById("upd-toxicologico").value = "";
                refreshAllPills();
            });
        }

        ["upd-nr10", "upd-nr33", "upd-nr35", "upd-ave", "upd-toxicologico"].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener("change", refreshAllPills);
                el.addEventListener("input", refreshAllPills);
            }
        });

        formUpdate.addEventListener("submit", async (e) => {
            e.preventDefault();
            if (!activeRecord || !activeRecord.matricula) return;

            const nr10Val = normalizeDateInput(document.getElementById("upd-nr10").value);
            const nr33Val = normalizeDateInput(document.getElementById("upd-nr33").value);
            const nr35Val = normalizeDateInput(document.getElementById("upd-nr35").value);
            const aveVal = normalizeDateInput(document.getElementById("upd-ave").value);
            const toxVal = normalizeDateInput(document.getElementById("upd-toxicologico").value);

            const now = new Date();
            const formattedDate = `${now.toLocaleDateString("pt-BR")} ${now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} (Colab.)`;

            const updatedPayload = {
                ...activeRecord,
                matricula: String(activeRecord.matricula).trim(),
                validadeCartao: nr10Val,
                nr33Autorizacao: nr33Val ? "SIM" : "NÃO",
                nr33Validade: nr33Val,
                nr35Autorizado: nr35Val ? "SIM" : "NÃO",
                nr35Validade: nr35Val,
                aveValidade: aveVal,
                toxicologicoValidade: toxVal,
                timestamp: formattedDate,
                editedManually: true,
                updatedByCollaborator: true,
                updatedAt: Date.now()
            };

            btnSalvar.disabled = true;
            btnSalvar.innerHTML = "<span>⏳</span> Salvando e sincronizando...";
            setBadgeStatus("saving", "☁️ Salvando...");

            try {
                if (!window.FirebaseSEP || !window.FirebaseSEP.isReady) {
                    throw new Error("Firebase indisponível.");
                }

                await window.FirebaseSEP.saveCollaborator(updatedPayload);

                // Atualizar também o cache local se existir neste aparelho
                try {
                    const saved = localStorage.getItem("sep_excel_history_data");
                    if (saved) {
                        const list = JSON.parse(saved);
                        if (Array.isArray(list)) {
                            const idx = list.findIndex(item => String(item.matricula).trim() === updatedPayload.matricula);
                            if (idx !== -1) {
                                list[idx] = updatedPayload;
                                localStorage.setItem("sep_excel_history_data", JSON.stringify(list));
                            }
                        }
                    }
                } catch (cacheErr) {
                    // Ignorar erro de cache local
                }

                setBadgeStatus("saved", "☁️ Sincronizado");

                const summaryEl = document.getElementById("upd-success-summary");
                summaryEl.innerHTML = `
                    <div><strong>Colaborador:</strong> ${updatedPayload.nome} (Matr.: ${updatedPayload.matricula})</div>
                    <div><strong>NR 10 Val.:</strong> ${formatDateDisplay(nr10Val)}</div>
                    <div><strong>NR 33 Val.:</strong> ${nr33Val ? formatDateDisplay(nr33Val) : "NÃO (Não possui)"}</div>
                    <div><strong>NR 35 Val.:</strong> ${formatDateDisplay(nr35Val)}</div>
                    <div><strong>AVE Val.:</strong> ${formatDateDisplay(aveVal)}</div>
                    <div><strong>Toxicológico Val.:</strong> ${toxVal ? formatDateDisplay(toxVal) : "Não possuo / Não se aplica"}</div>
                `;

                const linkCartao = document.getElementById("btn-ver-meu-cartao");
                if (linkCartao) {
                    linkCartao.href = `colaborador.html?matr=${encodeURIComponent(updatedPayload.matricula)}`;
                }

                document.getElementById("step-form").style.display = "none";
                document.getElementById("step-success").style.display = "block";
            } catch (err) {
                console.error("Erro ao salvar atualização do colaborador:", err);
                setBadgeStatus("error", "⚠️ Erro ao salvar");
                alert("❌ Não foi possível salvar no Firebase agora. Verifique sua internet e tente novamente.");
            } finally {
                btnSalvar.disabled = false;
                btnSalvar.innerHTML = "<span>☁️</span> Salvar e Sincronizar Minhas Datas";
            }
        });

        // Se a URL já vier com ?matr=XXXX, já faz a busca automaticamente
        const params = new URLSearchParams(window.location.search);
        const urlMatr = params.get("matr");
        if (urlMatr) {
            inputMatr.value = urlMatr.trim();
            handleSearch();
        }
    });
})();
