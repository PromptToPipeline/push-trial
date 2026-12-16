// Reads the arrival times this phone recorded. sw.js writes them.

export function readArrivals() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("push-trial", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("arrivals", { autoIncrement: true });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const reading = db.transaction("arrivals").objectStore("arrivals").getAll();
      reading.onsuccess = () => (db.close(), resolve(reading.result.sort((a, b) => a - b)));
      reading.onerror = () => (db.close(), reject(reading.error));
    };
  });
}
