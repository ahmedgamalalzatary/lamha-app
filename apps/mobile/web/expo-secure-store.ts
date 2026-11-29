/**
 * expo-secure-store on web (metro.config.js): it has no web version, so the screenshot build keeps the
 * refresh token in the browser's localStorage. Never used on phones.
 */
export async function getItemAsync(key: string): Promise<string | null> {
  return localStorage.getItem(key);
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  localStorage.setItem(key, value);
}

export async function deleteItemAsync(key: string): Promise<void> {
  localStorage.removeItem(key);
}
