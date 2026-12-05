(function (global) {
  const DB_NAME = "snapcart_db_v1";
  const STORE_NAME = "app_state";
  const STATE_KEY = "root";
  const LS_FALLBACK_KEY = "snapcart_state_fallback_v1";

  function openDB() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in global)) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB"));
    });
  }

  async function loadState() {
    try {
      const db = await openDB();
      const data = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(STATE_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      if (data) return data;
    } catch (err) {
      console.warn("IndexedDB load fallback to localStorage:", err);
    }

    try {
      const raw = global.localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) return JSON.parse(raw);
    } catch (err) {
      console.warn("localStorage load failed:", err);
    }
    return null;
  }

  async function saveState(state) {
    let savedToIdb = false;
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(state, STATE_KEY);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      savedToIdb = true;
    } catch (err) {
      console.warn("IndexedDB save failed, trying localStorage:", err);
    }

    if (!savedToIdb) {
      try {
        global.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
      } catch (err) {
        console.error("Failed to persist state:", err);
        throw new Error("Storage quota exceeded. Try exporting a backup and clearing unused items.");
      }
    }
  }

  function estimateStateBytes(state) {
    try {
      return new Blob([JSON.stringify(state)]).size;
    } catch (_) {
      return JSON.stringify(state).length;
    }
  }

  global.SnapCartStorage = {
    loadState,
    saveState,
    estimateStateBytes
  };
})(window);
