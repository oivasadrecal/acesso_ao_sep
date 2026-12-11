// Configuração e camada de acesso ao Firebase Cloud Firestore
// Compatível com execução estática (GitHub Pages, servidor local ou file://)

const firebaseConfig = {
    apiKey: "AIzaSyA-ef8owZ6D7K4EihXOUBpr4_zwKcy1MrU",
    authDomain: "acesso-a-rede-c3d37.firebaseapp.com",
    projectId: "acesso-a-rede-c3d37",
    storageBucket: "acesso-a-rede-c3d37.firebasestorage.app",
    messagingSenderId: "664877357283",
    appId: "1:664877357283:web:c7bd9e9177fc70abb9cdd6"
};

(function initFirebaseSEP() {
    const COLLECTION = "colaboradores";
    const CONFIG_COLLECTION = "configuracoes";
    const CONFIG_DOC = "geral";

    let app = null;
    let db = null;
    let isReady = false;

    try {
        if (typeof firebase !== "undefined" && typeof firebase.initializeApp === "function") {
            app = firebase.apps && firebase.apps.length ? firebase.app() : firebase.initializeApp(firebaseConfig);
            db = firebase.firestore();

            // Ativar persistência offline quando suportado (funciona em HTTP/HTTPS)
            if (location.protocol !== "file:") {
                db.enablePersistence({ synchronizeTabs: true }).catch((err) => {
                    if (err && err.code !== "failed-precondition" && err.code !== "unimplemented") {
                        console.warn("Persistência offline Firestore indisponível:", err.code || err.message);
                    }
                });
            }

            isReady = true;
        } else {
            console.warn("SDK do Firebase não carregado. Operando em modo local (localStorage).");
        }
    } catch (err) {
        console.error("Erro ao inicializar Firebase:", err);
    }

    function getDocId(matricula) {
        return String(matricula || "")
            .trim()
            .replace(/[\/\\#?\[\]]+/g, "_");
    }

    function sanitizeRecordForFirestore(record) {
        const clean = JSON.parse(JSON.stringify(record || {}));
        clean.matricula = String(clean.matricula || "").trim();
        if (!clean.updatedAt) {
            clean.updatedAt = Date.now();
        }
        return clean;
    }

    async function saveCollaborator(record) {
        if (!isReady || !db) return false;
        const docId = getDocId(record && record.matricula);
        if (!docId || docId === "---") return false;
        const payload = sanitizeRecordForFirestore(record);
        await db.collection(COLLECTION).doc(docId).set(payload, { merge: true });
        return true;
    }

    async function saveManyCollaborators(records) {
        if (!isReady || !db || !Array.isArray(records) || records.length === 0) return 0;
        const valid = records.filter(r => {
            const id = getDocId(r && r.matricula);
            return id && id !== "---";
        });
        if (valid.length === 0) return 0;

        // Firestore aceita até 500 operações por batch; usamos 400 por segurança
        const CHUNK_SIZE = 400;
        let savedCount = 0;
        for (let i = 0; i < valid.length; i += CHUNK_SIZE) {
            const chunk = valid.slice(i, i + CHUNK_SIZE);
            const batch = db.batch();
            chunk.forEach((rec) => {
                const docId = getDocId(rec.matricula);
                const ref = db.collection(COLLECTION).doc(docId);
                batch.set(ref, sanitizeRecordForFirestore(rec), { merge: true });
            });
            await batch.commit();
            savedCount += chunk.length;
        }
        return savedCount;
    }

    async function deleteCollaborator(matricula) {
        if (!isReady || !db) return false;
        const docId = getDocId(matricula);
        if (!docId || docId === "---") return false;
        await db.collection(COLLECTION).doc(docId).delete();
        return true;
    }

    async function clearAllCollaborators() {
        if (!isReady || !db) return 0;
        const snapshot = await db.collection(COLLECTION).get();
        if (snapshot.empty) return 0;

        const docs = snapshot.docs;
        const CHUNK_SIZE = 400;
        let deletedCount = 0;
        for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
            const chunk = docs.slice(i, i + CHUNK_SIZE);
            const batch = db.batch();
            chunk.forEach(doc => batch.delete(doc.ref));
            await batch.commit();
            deletedCount += chunk.length;
        }
        return deletedCount;
    }

    async function fetchAllCollaboratorsOnce() {
        if (!isReady || !db) return null;
        const snapshot = await db.collection(COLLECTION).get();
        const records = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            if (data && data.matricula) {
                records.push(data);
            }
        });
        return records;
    }

    function subscribeCollaborators(onData, onError) {
        if (!isReady || !db) return null;
        return db.collection(COLLECTION).onSnapshot(
            (snapshot) => {
                const records = [];
                snapshot.forEach(doc => {
                    const data = doc.data();
                    if (data && data.matricula) {
                        records.push(data);
                    }
                });
                if (typeof onData === "function") {
                    onData(records, snapshot.metadata);
                }
            },
            (err) => {
                console.error("Erro na sincronização em tempo real do Firestore:", err);
                if (typeof onError === "function") {
                    onError(err);
                }
            }
        );
    }

    async function saveConfig(partialConfig) {
        if (!isReady || !db || !partialConfig) return false;
        await db.collection(CONFIG_COLLECTION).doc(CONFIG_DOC).set(
            { ...partialConfig, updatedAt: Date.now() },
            { merge: true }
        );
        return true;
    }

    async function loadConfig() {
        if (!isReady || !db) return null;
        const doc = await db.collection(CONFIG_COLLECTION).doc(CONFIG_DOC).get();
        return doc.exists ? doc.data() : null;
    }

    window.FirebaseSEP = {
        isReady,
        app,
        db,
        COLLECTION,
        getDocId,
        saveCollaborator,
        saveManyCollaborators,
        deleteCollaborator,
        clearAllCollaborators,
        fetchAllCollaboratorsOnce,
        subscribeCollaborators,
        saveConfig,
        loadConfig
    };
})();
