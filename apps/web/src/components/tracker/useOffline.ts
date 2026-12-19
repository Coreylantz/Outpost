import { useEffect, useState } from "react";

// Returns whether the browser is offline and a way to check again before retrying.
export function useOffline() {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    function update() {
      setOffline(!navigator.onLine);
    }
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return [offline, () => setOffline(!navigator.onLine)] as const;
}
