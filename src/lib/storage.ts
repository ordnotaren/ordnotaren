// Enkel klient-lagring i webbläsarens localStorage. Samma gränssnittsform
// som window.storage i Claude-artefakten ({ key, value } | null) så att
// spelkomponenten kunde porteras med minimala ändringar.
//
// OBS: detta sparar per webbläsare/enhet, inte per konto. Vill du senare ha
// statistik som synkas mellan enheter behöver du byta ut de här två
// funktionerna mot anrop till en riktig backend (se README, avsnittet
// "Nästa steg: riktiga konton").

type StorageResult = { key: string; value: string } | null;

export async function storageGet(key: string): Promise<StorageResult> {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(key);
    if (value === null) return null;
    return { key, value };
  } catch {
    return null;
  }
}

export async function storageSet(key: string, value: string): Promise<StorageResult> {
  if (typeof window === "undefined") return null;
  try {
    window.localStorage.setItem(key, value);
    return { key, value };
  } catch {
    return null;
  }
}

export async function storageDelete(key: string): Promise<{ key: string; deleted: boolean } | null> {
  if (typeof window === "undefined") return null;
  try {
    window.localStorage.removeItem(key);
    return { key, deleted: true };
  } catch {
    return null;
  }
}
