// The service worker: shows each test notification and records when it came.
// It stands alone on purpose (no imports, nothing from the network).
//
// Safari takes the permission away if a push isn't shown at once, so the
// notification is asked for first, and nothing can stop it: recording the
// time is separate, and a failure there is ignored.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const time = Date.now();
  const shown = self.registration.showNotification("Test notification", {
    body: "You don't need to do anything.",
    icon: "icon-192.png",
  });
  // Only a notification that was really shown is recorded.
  const recorded = shown.then(() => saveArrival(time)).catch(() => {});
  event.waitUntil(Promise.all([shown, recorded]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("./"));
});

// Keep one arrival time (milliseconds), on this phone only. arrivals.js
// reads the same store.
function saveArrival(time) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("push-trial", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("arrivals", { autoIncrement: true });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const change = db.transaction("arrivals", "readwrite");
      change.objectStore("arrivals").add(time);
      change.oncomplete = () => (db.close(), resolve());
      change.onabort = () => (db.close(), reject(change.error));
    };
  });
}
